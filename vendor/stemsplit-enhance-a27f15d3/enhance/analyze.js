/**
 * Measures one recording and reports only what the measurements support.
 *
 * Signal flow of the analysis (all offline, one pass per measurement):
 *
 *   channels ─┬─ sample/true peak, DC, clipping plateaus, non-finite samples  (per channel)
 *             ├─ BS.1770 integrated loudness + LRA                             (LoudnessMeter)
 *             ├─ 50 ms frame RMS of the mono sum after DC + hum removal → noise floor (p10) / signal (p95)
 *             ├─ long STFT (≈ 5.4 Hz bins) on ≤ 240 frames → tonal profile, hum lines
 *             ├─ 2048-point STFT of the quietest frames → noise profile for the de-noiser
 *             └─ L/R correlation and balance                                    (stereo only)
 *
 * Thresholds are constants below, each with the reason it is where it is. A
 * `heuristic` finding compares against a reference curve (equal energy per octave,
 * i.e. pink) that real recordings legitimately deviate from; the UI says so.
 */
import { FFT } from '../dsp/fft.js';
import { LoudnessMeter, percentile } from '../dsp/loudness.js';
import { TruePeakMeter, toDb } from '../dsp/true-peak.js';
import { applyCascade, highpass, notch } from './biquad.js';
import { DECLIP_BOUNDS_MS, detectLossyClipping, findClipRuns } from './declip.js';
import { HUM, detectHum } from './hum.js';
import { DEESS_DEFAULTS, SIBILANT_SHARE, sibilantShare } from './deess.js';



/** Below this sample peak the recording is treated as silence (−80 dBFS). */
export const SILENCE_PEAK = 1e-4;
/** |mean| above this is a DC offset worth removing (−46 dBFS). */
export const DC_THRESHOLD = 0.005;
// Clip detection lives in declip.ts (`findClipRuns`) so the finding and the repair read the same runs.
/** FFT size of the de-noiser; the noise profile is measured with the same window. */
export const DENOISE_FFT = 2048;
/** Analysis frames are capped so a long file costs the same as a 1-minute one. */
const MAX_SPECTRAL_FRAMES = 240;
const RMS_FRAME_SEC = 0.05;

/** Bands, Hz, and their width in octaves. The reference is 450–2500 Hz. */
const BANDS = {
  rumble: [10, 40],
  low: [40, 120],
  lowMid: [120, 250],
  mud: [180, 450],
  reference: [450, 2500],
  harsh: [2500, 5000],
  sibilance: [5000, 9000],
  air: [9000, 16000],
}                                                             ;

/** Window used for both the noise profile and the de-noiser: √(periodic Hann). */
export function sqrtHann(size        )               {
  const w = new Float64Array(size);
  for (let i = 0; i < size; i++) w[i] = Math.sqrt(0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  return w;
}

const nextPow2 = (n        )         => 2 ** Math.ceil(Math.log2(Math.max(2, n)));
const db10 = (p        )         => (p > 0 ? 10 * Math.log10(p) : Number.NEGATIVE_INFINITY);
const round1 = (v        )         => Math.round(v * 10) / 10;
const m = (label        , value        , unit        )              => ({ label, value: round1(value), unit });

export function validateRecording(rec           )       {
  if (!Number.isFinite(rec.sampleRate) || rec.sampleRate < 8000 || rec.sampleRate > 384000) {
    throw new RangeError(`sampleRate must be 8–384 kHz, got ${rec.sampleRate}`);
  }
  if (rec.channels.length < 1 || rec.channels.length > 2) {
    throw new RangeError(`expected 1 or 2 channels, got ${rec.channels.length}`);
  }
  const len = rec.channels[0] .length;
  if (rec.channels.some((c) => c.length !== len)) throw new RangeError('channels differ in length');
}

/** The renderer's hum notch design (Q 30, below 0.45 fs), shared so analysis and treatment agree. */
export function humNotches(hum             , sampleRate        , q = 30)           {
  const top = Math.min(HUM.maxHarmonic, Math.max(2, ...hum.harmonics));
  const out           = [];
  for (let h = 1; h <= top; h++) if (hum.fundamentalHz * h < sampleRate * 0.45) out.push(notch(hum.fundamentalHz * h, q, sampleRate));
  return out;
}

/** Mono sum (mean of channels), finite-sanitised. */
function monoOf(rec           )               {
  const n = rec.channels[0] .length;
  const out = new Float32Array(n);
  const k = 1 / rec.channels.length;
  for (const ch of rec.channels) {
    for (let i = 0; i < n; i++) {
      const v = ch[i] ;
      if (Number.isFinite(v)) out[i]  += v * k;
    }
  }
  return out;
}





function frameRms(mono              , sampleRate        )             {
  const size = Math.max(1, Math.round(sampleRate * RMS_FRAME_SEC));
  const dbs           = [];
  for (let s = 0; s + size <= mono.length; s += size) {
    let acc = 0;
    for (let i = s; i < s + size; i++) acc += mono[i]  * mono[i] ;
    const ms = acc / size;
    if (ms > 1e-14) dbs.push(db10(ms));
  }
  return { dbs };
}

/** Frame start positions, evenly spread, at most `max`. */
function framePositions(length        , size        , max        )           {
  if (length < size) return [];
  const count = Math.min(max, Math.floor((length - size) / (size / 2)) + 1);
  if (count <= 1) return [0];
  const span = length - size;
  return Array.from({ length: count }, (_, i) => Math.round((i * span) / (count - 1)));
}









function longSpectra(mono              , sampleRate        )          {
  const size = nextPow2(sampleRate * 0.17);
  const fft = new FFT(size);
  const win = sqrtHann(size).map((v) => v * v); // plain Hann
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const frames                 = [];
  const frameRmsDb           = [];
  for (const start of framePositions(mono.length, size, MAX_SPECTRAL_FRAMES)) {
    let acc = 0;
    for (let i = 0; i < size; i++) {
      const v = mono[start + i] ;
      acc += v * v;
      re[i] = v * win[i] ;
      im[i] = 0;
    }
    fft.forward(re, im);
    const p = new Float64Array(size / 2 + 1);
    for (let k = 0; k <= size / 2; k++) p[k] = re[k]  * re[k]  + im[k]  * im[k] ;
    frames.push(p);
    frameRmsDb.push(db10(acc / size));
  }
  return { binHz: sampleRate / size, size, frames, frameRmsDb };
}

/** Sum of power in [lo, hi) Hz of a spectrum. */
function bandPower(p              , binHz        , lo        , hi        )         {
  const k0 = Math.max(1, Math.ceil(lo / binHz));
  const k1 = Math.min(p.length - 1, Math.floor(hi / binHz));
  let s = 0;
  for (let k = k0; k <= k1; k++) s += p[k] ;
  return s;
}

function tonalProfile(sp         , sampleRate        , activeFloorDb        )               {
  const nyq = sampleRate / 2;
  const avg = new Float64Array(sp.size / 2 + 1);
  let used = 0;
  sp.frames.forEach((p, i) => {
    if (sp.frameRmsDb[i]  < activeFloorDb) return;
    for (let k = 0; k < avg.length; k++) avg[k]  += p[k] ;
    used++;
  });
  const none               = { rumble: null, low: null, lowMid: null, mud: null, harsh: null, sibilance: null, air: null };
  if (used === 0) return none;
  const perOctaveDb = ([lo, hi]                           )                => {
    if (hi > nyq * 0.98) return null;
    const pw = bandPower(avg, sp.binHz, lo, hi);
    return pw > 0 ? db10(pw / Math.log2(hi / lo)) : Number.NEGATIVE_INFINITY;
  };
  const ref = perOctaveDb(BANDS.reference);
  if (ref === null || !Number.isFinite(ref)) return none;
  // Balance is judged against the 450–2500 Hz band; if that band holds under 1 % of the
  // audible energy (a bass-only take, a single low tone) every comparison would be noise.
  const total = bandPower(avg, sp.binHz, 20, Math.min(16000, nyq * 0.98));
  if (bandPower(avg, sp.binHz, BANDS.reference[0], BANDS.reference[1]) < 0.01 * total) return none;
  const rel = (band                           )                => {
    const v = perOctaveDb(band);
    if (v === null) return null;
    return Number.isFinite(v) ? v - ref : -120;
  };
  return {
    rumble: rel(BANDS.rumble),
    low: rel(BANDS.low),
    lowMid: rel(BANDS.lowMid),
    mud: rel(BANDS.mud),
    harsh: rel(BANDS.harsh),
    sibilance: rel(BANDS.sibilance),
    air: rel(BANDS.air),
  };
}

function noiseProfileOf(mono              , sampleRate        , quietMaxDb        )                      {
  const size = DENOISE_FFT;
  const hop = size / 2;
  const fft = new FFT(size);
  const win = sqrtHann(size);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const acc = new Float64Array(size / 2 + 1);
  let count = 0;
  for (let s = 0; s + size <= mono.length; s += hop) {
    let e = 0;
    for (let i = 0; i < size; i++) e += mono[s + i]  * mono[s + i] ;
    const d = db10(e / size);
    if (!(d <= quietMaxDb) || e === 0) continue;
    for (let i = 0; i < size; i++) {
      re[i] = mono[s + i]  * win[i] ;
      im[i] = 0;
    }
    fft.forward(re, im);
    for (let k = 0; k <= size / 2; k++) acc[k]  += re[k]  * re[k]  + im[k]  * im[k] ;
    count++;
  }
  if (count < 4) return null;
  const power = new Float32Array(acc.length);
  for (let k = 0; k < acc.length; k++) power[k] = acc[k]  / count;
  return { fftSize: size, sampleRate, power };
}

function correlation(a              , b              )                                                                 {
  let sab = 0, saa = 0, sbb = 0, maxDiff = 0;
  for (let i = 0; i < a.length; i++) {
    const x = Number.isFinite(a[i] ) ? a[i]  : 0;
    const y = Number.isFinite(b[i] ) ? b[i]  : 0;
    sab += x * y;
    saa += x * x;
    sbb += y * y;
    const d = Math.abs(x - y);
    if (d > maxDiff) maxDiff = d;
  }
  const corr = saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : null;
  const balanceDb = saa > 0 && sbb > 0 ? db10(saa / sbb) : saa > 0 ? 120 : sbb > 0 ? -120 : 0;
  return { corr, balanceDb, identical: maxDiff < 1e-6 };
}

/** Peak, DC, clip plateaus (`findClipRuns`, per polarity) and non-finite count for one channel. */
function channelStats(ch              )                                                                                                                   {
  let peak = 0, sum = 0, nonFinite = 0;
  for (let i = 0; i < ch.length; i++) {
    const v = ch[i] ;
    if (!Number.isFinite(v)) {
      nonFinite++;
      continue;
    }
    sum += v;
    const a = Math.abs(v);
    if (a > peak) peak = a;
  }
  // A clipped (or clipped-then-normalised) waveform repeats its exact extreme value.
  const runs = findClipRuns(ch);
  let clippedSamples = 0, longestClip = 0;
  for (const r of runs) {
    clippedSamples += r.length;
    if (r.length > longestClip) longestClip = r.length;
  }
  return { peak, dc: ch.length > 0 ? sum / ch.length : 0, clipEvents: runs.length, clippedSamples, longestClip, nonFinite };
}

/** Full analysis. Pure and deterministic; cost is linear in length with capped spectral work. */
export function analyzeRecording(rec           )                 {
  validateRecording(rec);
  const { sampleRate } = rec;
  const n = rec.channels[0] .length;
  const channelCount = rec.channels.length;
  const durationSec = n / sampleRate;
  const stats = rec.channels.map(channelStats);
  const samplePeak = Math.max(...stats.map((s) => s.peak));
  const nonFinite = stats.reduce((a, s) => a + s.nonFinite, 0);
  const findings            = [];

  if (nonFinite > 0) {
    findings.push({
      id: 'non-finite', severity: 'major', basis: 'measured', treatable: true,
      title: 'Corrupt samples', detail: 'Some samples are not numbers (NaN/Infinity). They are treated as silence.',
      measurements: [m('Corrupt samples', nonFinite, '')],
    });
  }

  const silent = samplePeak < SILENCE_PEAK;
  const base = {
    sampleRate, channelCount, durationSec,
    samplePeakDb: toDb(samplePeak),
    dcOffset: stats.map((s) => s.dc),
    clipEvents: stats.reduce((a, s) => a + s.clipEvents, 0),
    clippedSamples: stats.reduce((a, s) => a + s.clippedSamples, 0),
    longestClipMs: (Math.max(0, ...stats.map((s) => s.longestClip)) / sampleRate) * 1000,
  };
  if (silent) {
    findings.push({
      id: 'silent', severity: 'major', basis: 'measured', treatable: false,
      title: 'The recording is silent',
      detail: 'Nothing rises above −80 dBFS, so there is nothing to analyse or enhance. Check the input device or file.',
      measurements: [m('Peak', toDb(samplePeak), 'dBFS')],
    });
    return {
      ...base, silent: true, truePeakDb: toDb(samplePeak), integratedLufs: null, loudnessRangeLu: null, plrDb: null,
      noiseFloorDb: null, signalLevelDb: null, noiseFloorReliable: false,
      tonal: { rumble: null, low: null, lowMid: null, mud: null, harsh: null, sibilance: null, air: null },
      sibilantShare: 0, lossyClip: null, hum: null, stereoCorrelation: null, channelBalanceDb: null, noiseProfile: null, findings,
    };
  }

  // ── level ──
  const tp = new TruePeakMeter(channelCount);
  tp.push(rec.channels                  , n);
  const truePeakDb = toDb(tp.result().truePeak);
  const lm = new LoudnessMeter(sampleRate, channelCount);
  lm.push(rec.channels                  , n);
  const loud = lm.result();
  const plrDb = loud.integratedLufs === null ? null : truePeakDb - loud.integratedLufs;

  if (durationSec < 1) {
    findings.push({
      id: 'too-short', severity: 'minor', basis: 'measured', treatable: false,
      title: 'Very short recording', detail: 'Under one second: loudness, noise and tonal figures rest on very little audio.',
      measurements: [m('Length', durationSec, 's')],
    });
  }

  // Independent of exact clipping: the detector ignores exact plateaus, so both findings can stand
  // (a decoder that clamps the codec's overshoot leaves exact plateaus over smeared ones).
  const lossyClip = detectLossyClipping(rec.channels);
  if (lossyClip) {
    findings.push({
      id: 'clipping-encoded', severity: lossyClip.prominence > 3 ? 'major' : 'minor', basis: 'heuristic', treatable: false,
      title: 'Clipping, probably before compression',
      detail: 'Too many samples pile up just below one level, the trace clipping leaves after an MP3 or AAC encode smooths its flat tops. Those peaks cannot be rebuilt here, because the encoder no longer left them flat. If you have the original (WAV) or a less clipped version, use that.',
      measurements: [m('Pile-up level', Math.round(toDb(lossyClip.levelRatio) * 10) / 10, 'dB re peak'), m('Pile-up strength', Math.round(lossyClip.prominence * 100) / 100, '×'), m('Samples in it', Math.round(lossyClip.share * 1000) / 10, '%')],
    });
  }

  if (base.clipEvents > 0) {
    const frac = base.clippedSamples / (n * channelCount);
    const repairable = base.longestClipMs <= DECLIP_BOUNDS_MS.max;
    findings.push({
      id: 'clipping', severity: base.clipEvents > 10 || frac > 1e-4 ? 'major' : 'minor', basis: 'measured', treatable: true,
      title: 'Clipping',
      detail: repairable
        ? 'The waveform is flattened at its peak level in places. Short flattened peaks like these can be rebuilt from the waveform around them; the result is an estimate, not the original. If you can, record again with the input gain lower.'
        : `The waveform is flattened at its peak level in places, some for longer than ${DECLIP_BOUNDS_MS.max} ms. Short ones can be rebuilt from the waveform around them; the long ones cannot be restored. If you can, record again with the input gain lower.`,
      measurements: [
        m('Clip events', base.clipEvents, ''),
        m('Clipped samples', base.clippedSamples, ''),
        m('Longest clip', Math.round(base.longestClipMs * 100) / 100, 'ms'),
        m('Sample peak', base.samplePeakDb, 'dBFS'),
      ],
    });
  }

  const maxDc = Math.max(...base.dcOffset.map(Math.abs));
  if (maxDc > DC_THRESHOLD) {
    findings.push({
      id: 'dc-offset', severity: maxDc > 0.05 ? 'major' : 'minor', basis: 'measured', treatable: true,
      title: 'DC offset', detail: 'The waveform is not centred on zero. It wastes headroom and can click at edits; a DC filter removes it safely.',
      measurements: [m('Largest offset', toDb(maxDc), 'dBFS')],
    });
  }

  if (plrDb !== null && plrDb > 20) {
    findings.push({
      id: 'excessive-peaks', severity: 'minor', basis: 'measured', treatable: true,
      title: 'Peaks far above the average level',
      detail: 'Short peaks (plosives, picking, hard hits) sit far above the body of the sound, which limits how loud it can play without clipping.',
      measurements: [m('Peak-to-loudness ratio', plrDb, 'dB')],
    });
  } else if (plrDb !== null && plrDb < 8) {
    findings.push({
      id: 'over-compressed', severity: 'info', basis: 'measured', treatable: false,
      title: 'Already heavily compressed or limited',
      detail: 'Peaks sit close to the average level. More compression would only add distortion, so the plan adds none; any level change is plain gain.',
      measurements: [m('Peak-to-loudness ratio', plrDb, 'dB')],
    });
  }

  if (loud.rangeLu !== null && loud.rangeLu > 15) {
    findings.push({
      id: 'wide-dynamics', severity: 'minor', basis: 'measured', treatable: true,
      title: 'Wide loudness range', detail: 'Quiet and loud passages differ a lot. Gentle compression evens them out; this is a matter of taste, not a fault.',
      measurements: [m('Loudness range', loud.rangeLu, 'LU')],
    });
  }
  if (loud.integratedLufs !== null && loud.integratedLufs < -30) {
    findings.push({
      id: 'quiet', severity: 'minor', basis: 'measured', treatable: true,
      title: 'Low overall level', detail: 'The recording is quiet. The output stage raises it, bounded so noise is not lifted without limit.',
      measurements: [m('Integrated loudness', loud.integratedLufs, 'LUFS')],
    });
  }

  // ── hum (on the raw mix: it is a property of the recording) ──
  const mono = monoOf(rec);
  const sp = longSpectra(mono, sampleRate);
  const lines = detectHum(mono, sampleRate);

  // ── noise floor ──
  // Measured after the corrections the renderer applies BEFORE its de-noiser (DC, hum notches),
  // so the floor is the broadband noise that is left, and the profile matches what the de-noiser sees.
  const residual = mono.slice();
  applyCascade([residual], [highpass(5, Math.SQRT1_2, sampleRate), ...(lines ? humNotches(lines, sampleRate) : [])]);
  const { dbs } = frameRms(residual, sampleRate);
  let noiseFloorDb                = null, signalLevelDb                = null, noiseFloorReliable = false;
  let noiseProfile                      = null;
  const sorted = [...dbs].sort((a, b) => a - b);
  if (sorted.length >= 20) signalLevelDb = percentile(sorted, 0.95);
  // Hum matters by how loud it is against the music, not by how sharp its line is: a clean
  // studio microphone also carries a 60 Hz line, 60 dB down, that nobody can hear.
  const humRe = lines && signalLevelDb !== null ? lines.levelDb - signalLevelDb : null;
  const hum = lines && (humRe === null || humRe >= HUM.audibleDb) ? lines : null;
  if (hum) {
    findings.push({
      id: 'hum', severity: humRe !== null && humRe >= HUM.majorDb ? 'major' : 'minor', basis: 'measured', treatable: true,
      title: `Mains hum (${hum.fundamentalHz} Hz)`,
      detail: `A steady line at ${hum.fundamentalHz} Hz${hum.harmonics.length > 1 ? ' and its harmonics' : ''} runs through ${Math.round(hum.persistence * 100)} % of the recording. Narrow notch filters remove it with little effect on the music.`,
      measurements: [
        m('Hum level', hum.levelDb, 'dBFS'),
        ...(humRe === null ? [] : [m('Against the loud passages', humRe, 'dB')]),
        m('Harmonics found', hum.harmonics.length, ''),
      ],
    });
  }
  if (signalLevelDb !== null) {
    noiseFloorDb = percentile(sorted, 0.1);
    const spread = percentile(sorted, 0.2) - percentile(sorted, 0.05);
    // A floor is a floor only if the quiet frames are steady and clearly below the
    // signal; continuous music has no quiet passages to measure noise in.
    noiseFloorReliable = spread <= 4 && signalLevelDb - noiseFloorDb >= 12;
    const snr = signalLevelDb - noiseFloorDb;
    if (noiseFloorReliable) {
      noiseProfile = noiseProfileOf(residual, sampleRate, percentile(sorted, 0.15) + 1);
      if (noiseFloorDb > -65 && snr < 40) {
        findings.push({
          id: 'noise', severity: snr < 25 ? 'major' : 'minor', basis: 'measured', treatable: noiseProfile !== null,
          title: 'Background noise',
          detail: 'A steady noise floor (hiss, fan, room tone) is audible in the quiet parts. It is estimated from the quietest 10 % of the recording.',
          measurements: [m('Noise floor', noiseFloorDb, 'dBFS'), m('Signal-to-noise', snr, 'dB')],
        });
      }
    } else if (snr < 12) {
      findings.push({
        id: 'noise-unmeasurable', severity: 'info', basis: 'measured', treatable: false,
        title: 'Noise floor not measurable',
        detail: 'There are no quiet passages to measure background noise in, so de-noising is not offered automatically.',
        measurements: [m('Level spread (p95 − p10)', snr, 'dB')],
      });
    }
  }

  // ── tonal balance ──
  const activeFloor = signalLevelDb !== null ? signalLevelDb - 30 : -Infinity;
  const tonal = tonalProfile(sp, sampleRate, activeFloor);
  pushTonalFindings(findings, tonal, noiseFloorReliable && findings.some((f) => f.id === 'noise'));

  // ── stereo ──
  let stereoCorrelation                = null, channelBalanceDb                = null;
  if (channelCount === 2) {
    const c = correlation(rec.channels[0] , rec.channels[1] );
    stereoCorrelation = c.corr;
    channelBalanceDb = c.balanceDb;
    if (c.identical) {
      findings.push({
        id: 'mono-as-stereo', severity: 'info', basis: 'measured', treatable: false,
        title: 'Mono recording in a stereo file', detail: 'Both channels are identical. Nothing to fix; stereo width controls have no effect.',
        measurements: [],
      });
    } else if (Math.abs(c.balanceDb) > 30) {
      findings.push({
        id: 'one-sided', severity: 'major', basis: 'measured', treatable: true,
        title: 'Only one channel has sound',
        detail: `The ${c.balanceDb > 0 ? 'right' : 'left'} channel is (nearly) silent, so it plays on one side only. Copying the good channel to both sides fixes it.`,
        measurements: [m('Left − right level', Math.max(-120, Math.min(120, c.balanceDb)), 'dB')],
      });
    } else {
      if (c.corr !== null && c.corr < -0.3) {
        findings.push({
          id: 'polarity', severity: 'major', basis: 'measured', treatable: true,
          title: 'Channels are out of phase',
          detail: 'Left and right largely cancel when summed to mono (phones, single speakers). Usually one channel is wired with inverted polarity.',
          measurements: [m('L/R correlation', c.corr, '')],
        });
      }
      if (Math.abs(c.balanceDb) > 3) {
        findings.push({
          id: 'channel-imbalance', severity: 'info', basis: 'measured', treatable: false,
          title: 'Left and right differ in level',
          detail: 'One side is louder. This may be the intended placement, so it is reported, not changed.',
          measurements: [m('Left − right level', c.balanceDb, 'dB')],
        });
      }
    }
  }

  // Dynamic sibilance: the de-esser's own detector, so the finding and the treatment read one thing.
  const sibilant = sibilantShare(rec.channels, sampleRate, DEESS_DEFAULTS.freqHz, SIBILANT_SHARE.thresholdDb);
  if (sibilant >= SIBILANT_SHARE.min && sibilant <= SIBILANT_SHARE.max && !findings.some((f) => f.id === 'sibilance')) {
    findings.push({
      id: 'sibilance', severity: sibilant > 0.05 ? 'minor' : 'info', basis: 'measured', treatable: true,
      title: 'Sharp "s" sounds',
      detail: 'Short bursts where the 5–9 kHz band dominates ("s", "t", "sh", hi-hat ticks). A de-esser turns that band down only during them.',
      measurements: [m('Time with sharp "s"', Math.round(sibilant * 1000) / 10, '%')],
    });
  }

  return {
    ...base, silent: false, sibilantShare: sibilant, truePeakDb, integratedLufs: loud.integratedLufs, loudnessRangeLu: loud.rangeLu, plrDb,
    noiseFloorDb, signalLevelDb, noiseFloorReliable, tonal, lossyClip, hum, stereoCorrelation, channelBalanceDb, noiseProfile, findings,
  };
}

/** Thresholds for tonal findings, dB re the 450–2500 Hz per-octave reference. */
export const TONAL_THRESHOLDS = {
  rumble: -12,
  mud: 5,
  harsh: 4,
  sibilance: 4,
  thin: -9,
  dull: -15,
  bandLimited: -45,
}         ;

function pushTonalFindings(findings           , t              , noisy         )       {
  const ref = 'Compared with an equal-energy-per-octave reference; some instruments and styles legitimately differ.';
  if (t.rumble !== null && t.rumble > TONAL_THRESHOLDS.rumble) {
    findings.push({
      id: 'rumble', severity: t.rumble > -3 ? 'major' : 'minor', basis: 'heuristic', treatable: true,
      title: 'Low-frequency rumble',
      detail: `Substantial energy below 40 Hz (handling noise, traffic, wind, stands). Little music lives there; a high-pass filter removes it. ${ref}`,
      measurements: [m('10–40 Hz vs reference', t.rumble, 'dB/oct')],
    });
  }
  if (t.mud !== null && t.mud > TONAL_THRESHOLDS.mud) {
    findings.push({
      id: 'mud', severity: 'minor', basis: 'heuristic', treatable: true,
      title: 'Muddy low-mids', detail: `Build-up around 180–450 Hz can make a recording sound boxy or unclear. ${ref}`,
      measurements: [m('180–450 Hz vs reference', t.mud, 'dB/oct')],
    });
  }
  if (t.harsh !== null && t.harsh > TONAL_THRESHOLDS.harsh) {
    findings.push({
      id: 'harsh', severity: 'minor', basis: 'heuristic', treatable: true,
      title: 'Harsh upper-mids', detail: `Strong 2.5–5 kHz energy can sound harsh or fatiguing. ${ref}`,
      measurements: [m('2.5–5 kHz vs reference', t.harsh, 'dB/oct')],
    });
  }
  if (t.sibilance !== null && t.sibilance > TONAL_THRESHOLDS.sibilance) {
    findings.push({
      id: 'sibilance', severity: 'minor', basis: 'heuristic', treatable: true,
      title: 'Bright / sibilant top', detail: `Strong 5–9 kHz energy ("s" sounds, cymbals, string noise). A de-esser turns that band down only while it dominates, so the rest of the sound keeps its top. ${ref}`,
      measurements: [m('5–9 kHz vs reference', t.sibilance, 'dB/oct')],
    });
  }
  if (t.lowMid !== null && t.lowMid < TONAL_THRESHOLDS.thin) {
    findings.push({
      id: 'thin', severity: 'info', basis: 'heuristic', treatable: true,
      title: 'Thin low end', detail: `Little energy at 120–250 Hz. A small low-shelf lift adds body. ${ref}`,
      measurements: [m('120–250 Hz vs reference', t.lowMid, 'dB/oct')],
    });
  }
  if (t.air !== null && t.air < TONAL_THRESHOLDS.bandLimited) {
    findings.push({
      id: 'band-limited', severity: 'info', basis: 'measured', treatable: false,
      title: 'No content above 9 kHz',
      detail: 'The top octave is essentially empty (a low-quality encode or a band-limited source). EQ cannot bring back what is not there, so no treble boost is applied.',
      measurements: [m('9–16 kHz vs reference', t.air, 'dB/oct')],
    });
  } else if (t.air !== null && t.air < TONAL_THRESHOLDS.dull && !noisy) {
    findings.push({
      id: 'dull', severity: 'info', basis: 'heuristic', treatable: true,
      title: 'Dull top end', detail: `Little energy above 9 kHz. A small high-shelf lift adds air. ${ref}`,
      measurements: [m('9–16 kHz vs reference', t.air, 'dB/oct')],
    });
  }
}
