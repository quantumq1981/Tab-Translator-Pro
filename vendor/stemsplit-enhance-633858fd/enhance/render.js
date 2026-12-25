/**
 * Offline renderer of the enhancement chain. Never modifies its input.
 *
 * Signal flow (each stage skipped when disabled):
 *
 *   input ──┬─► declip (rebuild short clipped runs; least-squares AR, see declip.ts)
 *           │   ► DC blocker (2nd-order HP, 5 Hz)
 *           │   ► high-pass (12 or 24 dB/oct Butterworth)
 *           │   ► hum notches (f0 × 1..n, below 0.45 fs)
 *           │   ► spectral de-noise (√Hann STFT 2048/512, floored Wiener-style gain)
 *           │   ► EQ (≤ 6 RBJ bells/shelves)
 *           │   ► de-esser (complementary band split, ratio detector; see deess.ts)
 *           │   ► compressor (stereo-linked peak detector, 6 dB soft knee, no make-up)
 *           │   ► stereo (copy/sum/invert one side, M/S width)
 *           └─► dry/wet mix with the untouched input (sample-aligned: no stage adds latency)
 *               ► output: loudness gain → look-ahead peak limiter → true-peak safety trim
 *
 * Headroom: everything runs in float, so nothing clips between stages; the only
 * place a ceiling is enforced is the end, and it is enforced always — even with the
 * output stage off, a render whose true peak exceeds the ceiling is trimmed down to
 * it. Offline processing means look-ahead is free: the limiter's attack and the
 * de-noiser's STFT are computed over the whole file, so the output is time-aligned
 * with the input sample for sample, which is what makes dry/wet and A/B exact.
 */
import { FFT } from '../dsp/fft.js';
import { LoudnessMeter } from '../dsp/loudness.js';
import { TruePeakMeter, fromDb, toDb } from '../dsp/true-peak.js';
import { applyCascade, highShelf, highpass, lowShelf, notch, peaking } from './biquad.js';

import { DENOISE_FFT, sqrtHann, validateRecording } from './analyze.js';
import { declipChannels, findClipRuns } from './declip.js';
import { deess } from './deess.js';

import { MAX_LIMITING_DB, clampSettings } from './plan.js';




/** Sample-peak target of the limiter, below the true-peak ceiling; the trim covers the rest. */
const LIMITER_MARGIN_DB = 0.3;
const LIMITER_ATTACK_MS = 2;
const LIMITER_RELEASE_MS = 80;

/**
 * Declip is the costliest stage on a badly clipped take (3.4 s for 60 s of stereo with
 * 7 091 runs, Node, one core) and depends only on the recording and `maxRunMs`, while the
 * UI re-renders on every edit. So its result is kept per Recording object, which the
 * worker holds unchanged for the life of a take; the entry goes with the object. Only the
 * clipped samples change, so only they are kept (memory ∝ clipped samples, not a second
 * copy of the audio). Callers must not mutate a Recording's channels between renders.
 */

const declipCache = new WeakMap                        ();

/** Declips `ch` (the sanitised copy of `rec`) in place, from the cache when it holds this limit. */
function declipInPlace(rec           , ch                , maxRunMs        )              {
  const hit = declipCache.get(rec);
  if (hit && hit.maxRunMs === maxRunMs) {
    ch.forEach((c, k) => {
      const pos = hit.positions[k] ;
      const val = hit.values[k] ;
      for (let j = 0; j < pos.length; j++) c[pos[j] ] = val[j] ;
    });
    return hit.stats;
  }
  const positions = ch.map((c) => {
    const at           = [];
    for (const r of findClipRuns(c)) for (let i = r.start; i < r.start + r.length; i++) at.push(i);
    return Int32Array.from(at);
  });
  const stats = declipChannels(ch, rec.sampleRate, maxRunMs);
  const values = ch.map((c, k) => Float32Array.from(positions[k] , (i) => c[i] ));
  declipCache.set(rec, { maxRunMs, positions, values, stats });
  return stats;
}

function copySanitised(ch              )               {
  const out = new Float32Array(ch.length);
  for (let i = 0; i < ch.length; i++) {
    const v = ch[i] ;
    out[i] = Number.isFinite(v) ? v : 0;
  }
  return out;
}

export function highpassSections(freqHz        , order       , sampleRate        )           {
  return order === 4
    ? [highpass(freqHz, 0.5411961, sampleRate), highpass(freqHz, 1.3065630, sampleRate)]
    : [highpass(freqHz, Math.SQRT1_2, sampleRate)];
}

export function humSections(fundamentalHz        , harmonics        , q        , sampleRate        )           {
  const out           = [];
  for (let h = 1; h <= harmonics; h++) {
    const f = fundamentalHz * h;
    if (f < sampleRate * 0.45) out.push(notch(f, q, sampleRate));
  }
  return out;
}

export function eqSections(bands                                , sampleRate        )           {
  return bands
    .filter((b) => b.gainDb !== 0 && b.freqHz < sampleRate * 0.45)
    .map((b) => (b.kind === 'lowshelf' ? lowShelf(b.freqHz, b.gainDb, sampleRate) : b.kind === 'highshelf' ? highShelf(b.freqHz, b.gainDb, sampleRate) : peaking(b.freqHz, b.q, b.gainDb, sampleRate)));
}

/**
 * Spectral de-noise of one channel, in place. Gain per bin is
 * max(floor, √(1 − 2·N/P)), smoothed across 3 bins and with a slow release over
 * time (fast to open, ~35 ms to close), which keeps "musical noise" down. The floor
 * is the reduction limit: noise is lowered by at most `reductionDb`, never removed.
 *
 * Truly in place: a sample is written once every frame that covers it has been added, which
 * is also after the last frame that reads it, so the overlap-add keeps one window (16 KB)
 * instead of two float64 copies of the channel (170 MB for a 4-minute song: too much for a phone).
 */
export function denoiseChannel(x              , profile              , reductionDb        )       {
  const N = profile.fftSize;
  const hop = N / 4;
  const bins = N / 2 + 1;
  const n = x.length;
  const L = n + 2 * N;
  /** Sum of the frames over [s, s + N); positions are offset by N (one window of silence on each side). */
  const overlap = new Float64Array(N);
  const fft = new FFT(N);
  const win = sqrtHann(N);
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const g = new Float64Array(bins);
  const gs = new Float64Array(bins);
  const prev = new Float64Array(bins).fill(1);
  const floor = fromDb(-reductionDb);
  const noise = profile.power;
  const release = 0.5;
  for (let s = 0; s + N <= L; s += hop) {
    for (let i = 0; i < N; i++) {
      re[i] = (x[s + i - N] ?? 0) * win[i] ;
      im[i] = 0;
    }
    fft.forward(re, im);
    for (let k = 0; k < bins; k++) {
      const p = re[k]  * re[k]  + im[k]  * im[k] ;
      const ratio = p > 0 ? noise[k]  / p : Infinity;
      const gp = 1 - 2 * ratio;
      g[k] = gp > 0 ? Math.sqrt(gp) : 0;
    }
    for (let k = 0; k < bins; k++) {
      const smoothed = ((g[k - 1] ?? g[k] ) + 2 * g[k]  + (g[k + 1] ?? g[k] )) / 4;
      const target = Math.max(floor, smoothed);
      const v = target >= prev[k]  ? target : prev[k]  * release + target * (1 - release);
      gs[k] = v;
      prev[k] = v;
    }
    for (let k = 0; k < bins; k++) {
      const v = gs[k] ;
      re[k]  *= v;
      im[k]  *= v;
      if (k > 0 && k < N / 2) {
        re[N - k]  *= v;
        im[N - k]  *= v;
      }
    }
    fft.inverse(re, im);
    for (let i = 0; i < N; i++) overlap[i]  += re[i]  * win[i] ;
    // √Hann × √Hann = Hann; periodic Hann at hop N/4 sums to exactly 2.
    // Only the first hop is final; the window of silence past the end means the last frame's rest is never needed.
    for (let i = 0; i < hop; i++) {
      const at = s + i - N;
      if (at >= 0 && at < n) x[at] = overlap[i]  / 2;
    }
    overlap.copyWithin(0, hop);
    overlap.fill(0, N - hop);
  }
}

/** Feed-forward compressor, stereo-linked. Returns the largest gain reduction, dB (≥ 0). */
export function compress(channels                         , sampleRate        , c                               )         {
  const n = channels[0] .length;
  const a = Math.exp(-1 / ((c.attackMs / 1000) * sampleRate));
  const r = Math.exp(-1 / ((c.releaseMs / 1000) * sampleRate));
  const W = 6;
  const slope = 1 / c.ratio - 1;
  let g = 0;
  let maxGr = 0;
  for (let i = 0; i < n; i++) {
    let level = 0;
    for (const ch of channels) {
      const v = Math.abs(ch[i] );
      if (v > level) level = v;
    }
    const over = 20 * Math.log10(level + 1e-12) - c.thresholdDb;
    const gc = 2 * over < -W ? 0 : 2 * Math.abs(over) <= W ? (slope * (over + W / 2) ** 2) / (2 * W) : slope * over;
    g = gc < g ? a * g + (1 - a) * gc : r * g + (1 - r) * gc;
    if (-g > maxGr) maxGr = -g;
    const lin = Math.pow(10, g / 20);
    for (const ch of channels) ch[i]  *= lin;
  }
  return maxGr;
}

/**
 * Look-ahead peak limiter (offline, zero latency). The required gain per sample is
 * extended backwards with a 2 ms exponential attack and forwards with an 80 ms
 * release; both passes only ever lower it, so every output sample is at or under
 * the target. Returns the largest reduction, dB.
 */
export function limit(channels                         , sampleRate        , ceilingDb        )         {
  const n = channels[0] .length;
  if (n === 0) return 0;
  const ceil = fromDb(ceilingDb);
  const gdb = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let peak = 0;
    for (const ch of channels) {
      const v = Math.abs(ch[i] );
      if (v > peak) peak = v;
    }
    gdb[i] = peak > ceil ? 20 * Math.log10(ceil / peak) : 0;
  }
  const ka = Math.exp(-1 / ((LIMITER_ATTACK_MS / 1000) * sampleRate));
  const kr = Math.exp(-1 / ((LIMITER_RELEASE_MS / 1000) * sampleRate));
  for (let i = n - 2; i >= 0; i--) gdb[i] = Math.min(gdb[i] , gdb[i + 1]  * ka);
  let maxGr = 0;
  for (let i = 0; i < n; i++) {
    if (i > 0) gdb[i] = Math.min(gdb[i] , gdb[i - 1]  * kr);
    const d = gdb[i] ;
    if (d < 0) {
      if (-d > maxGr) maxGr = -d;
      // Float32 rounding of the gain can leave a sample an ulp over; the 0.3 dB margin absorbs it.
      const lin = Math.pow(10, d / 20);
      for (const ch of channels) ch[i]  *= lin;
    }
  }
  return maxGr;
}

function truePeakDb(channels                         )         {
  const m = new TruePeakMeter(channels.length);
  m.push(channels                  , channels[0] .length);
  return toDb(m.result().truePeak);
}

function samplePeak(channels                         )         {
  let p = 0;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) { const v = Math.abs(ch[i] ); if (v > p) p = v; }
  return p;
}

function loudnessOf(channels                         , sampleRate        )                {
  const m = new LoudnessMeter(sampleRate, channels.length);
  m.push(channels                  , channels[0] .length);
  return m.result().integratedLufs;
}

const scale = (channels                         , k        )       => {
  if (k === 1) return;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) ch[i]  *= k;
};

function applyStereo(ch                , s                           )       {
  if (ch.length !== 2) return;
  const [l, r] = ch                                ;
  const n = l.length;
  switch (s.mode) {
    case 'left-to-both': r.set(l); break;
    case 'right-to-both': l.set(r); break;
    case 'mono-sum': for (let i = 0; i < n; i++) { const mm = 0.5 * (l[i]  + r[i] ); l[i] = mm; r[i] = mm; } break;
    case 'invert-right': for (let i = 0; i < n; i++) r[i] = -r[i] ; break;
    case 'keep': break;
  }
  if (s.width !== 1 && s.mode !== 'mono-sum') {
    for (let i = 0; i < n; i++) {
      const mid = 0.5 * (l[i]  + r[i] );
      const side = 0.5 * (l[i]  - r[i] ) * s.width;
      l[i] = mid + side;
      r[i] = mid - side;
    }
  }
}

/**
 * Renders `settings` over `rec`. `noiseProfile` comes from the analysis; the de-noise
 * stage is skipped (and reported as 0 dB) when it is missing or measured at another
 * rate. Settings are clamped first, so out-of-range values cannot reach the DSP.
 */
export function renderEnhancement(rec           , rawSettings                 , noiseProfile                     , onProgress                 )               {
  validateRecording(rec);
  const s = clampSettings(rawSettings);
  const sr = rec.sampleRate;
  const ch = rec.channels.map(copySanitised);
  const report = (f        , st         ) => onProgress?.(f, st);

  report(0.01, 'declip');
  // On the sanitised copy: detection needs the plateaus exactly as recorded, before any filter.
  const declip = s.declip.enabled ? declipInPlace(rec, ch, s.declip.maxRunMs) : { repairedRuns: 0, skippedRuns: 0 };
  report(0.02, 'dc');
  if (s.dc.enabled) applyCascade(ch, [highpass(5, Math.SQRT1_2, sr)]);
  report(0.06, 'highpass');
  if (s.highpass.enabled) applyCascade(ch, highpassSections(s.highpass.freqHz, s.highpass.order, sr));
  report(0.1, 'hum');
  if (s.hum.enabled) applyCascade(ch, humSections(s.hum.fundamentalHz, s.hum.harmonics, s.hum.q, sr));
  report(0.14, 'denoise');
  if (s.denoise.enabled && s.denoise.reductionDb > 0 && noiseProfile && noiseProfile.sampleRate === sr && noiseProfile.fftSize === DENOISE_FFT) {
    ch.forEach((c, i) => {
      denoiseChannel(c, noiseProfile, s.denoise.reductionDb);
      report(0.14 + (0.4 * (i + 1)) / ch.length, 'denoise');
    });
  }
  report(0.56, 'eq');
  if (s.eq.enabled) applyCascade(ch, eqSections(s.eq.bands, sr));
  report(0.6, 'deess');
  const deessMaxReductionDb = s.deess.enabled ? deess(ch, sr, s.deess) : 0;
  report(0.62, 'compressor');
  const compressorMaxReductionDb = s.compressor.enabled && s.compressor.ratio > 1 ? compress(ch, sr, s.compressor) : 0;
  report(0.7, 'stereo');
  if (s.stereo.enabled) applyStereo(ch, s.stereo);

  report(0.74, 'mix');
  if (s.mix.wet < 1) {
    const w = s.mix.wet;
    ch.forEach((c, k) => {
      const dry = rec.channels[k] ;
      for (let i = 0; i < c.length; i++) {
        const d = dry[i] ;
        c[i] = w * c[i]  + (1 - w) * (Number.isFinite(d) ? d : 0);
      }
    });
  }

  report(0.78, 'output');
  const ceiling = s.output.ceilingDbtp;
  let outputGainDb = 0;
  let limiterMaxReductionDb = 0;
  if (s.output.enabled) {
    const lufs = loudnessOf(ch, sr);
    const peakDb = toDb(samplePeak(ch));
    if (lufs !== null && Number.isFinite(peakDb)) {
      let gain = Math.min(s.output.maxGainDb, Math.max(-12, s.output.targetLufs - lufs));
      const limiterTarget = ceiling - LIMITER_MARGIN_DB;
      // Never ask the limiter for more than MAX_LIMITING_DB: past that, give up loudness instead.
      if (peakDb + gain - limiterTarget > MAX_LIMITING_DB) gain = limiterTarget + MAX_LIMITING_DB - peakDb;
      outputGainDb = gain;
      scale(ch, fromDb(gain));
      report(0.86, 'output');
      limiterMaxReductionDb = limit(ch, sr, limiterTarget);
    }
  }

  report(0.94, 'output');
  let tp = truePeakDb(ch);
  let safetyTrimDb = 0;
  if (Number.isFinite(tp) && tp > ceiling) {
    safetyTrimDb = ceiling - tp - 0.01;
    scale(ch, fromDb(safetyTrimDb));
    tp += safetyTrimDb;
  }
  const outputLufs = loudnessOf(ch, sr);
  report(1, 'output');
  return {
    channels: ch,
    report: { declipRepairedRuns: declip.repairedRuns, declipSkippedRuns: declip.skippedRuns, outputLufs, outputTruePeakDb: tp, outputGainDb, limiterMaxReductionDb, safetyTrimDb, compressorMaxReductionDb, deessMaxReductionDb, ceilingDbtp: ceiling },
  };
}

/** Peak per bin across channels, for a waveform overview. 0–1 (clamped). */
export function peakBins(channels                         , bins        )               {
  const out = new Float32Array(Math.max(0, bins));
  const n = channels[0]?.length ?? 0;
  if (n === 0 || bins <= 0) return out;
  for (let b = 0; b < bins; b++) {
    const s = Math.floor((b * n) / bins);
    const e = Math.max(s + 1, Math.floor(((b + 1) * n) / bins));
    let p = 0;
    for (const ch of channels) for (let i = s; i < e && i < n; i++) { const v = Math.abs(ch[i] ); if (Number.isFinite(v) && v > p) p = v; }
    out[b] = Math.min(1, p);
  }
  return out;
}
