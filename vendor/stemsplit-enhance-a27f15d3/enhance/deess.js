/**
 * Dynamic de-esser (offline, zero latency).
 *
 * Split: band = RBJ band-pass at `freqHz` (Q 1, ≈ 1.4 octaves), rest = x − band. The pair is
 * complementary, so `out = x − (1 − g)·band` is the input sample for sample wherever g = 1:
 * the stage touches nothing but the sibilant band, and only while sibilance is present.
 *
 * Detector (stereo-linked): the band's power against the full-band power, both smoothed
 * with a zero-phase ±`DETECT_MS` window. A ratio, not a level, so a quiet "s" and a loud
 * one are judged alike, and a bright cymbal under a loud vowel is not. Above `thresholdDb`
 * the band is pulled down by the excess, capped at `maxReductionDb`. The reduction is then
 * shaped like the limiter's gain: extended backwards with a 1 ms attack (look-ahead, free
 * offline) and forwards with a 60 ms release, so it opens before the "s" and closes
 * without pumping. Frames quieter than −60 dBFS are never treated (that is noise, not "s").
 */
import { applyCascade, bandpass } from './biquad.js';

export const DEESS_Q = 1;
/** De-esser defaults; the planner never asks for more than `plannerMaxDb`. */
export const DEESS_DEFAULTS = { freqHz: 6500, thresholdDb: -6, maxReductionDb: 6, plannerMaxDb: 8 }         ;
/**
 * Dynamic sibilance is REPORTED when the band stands within `thresholdDb` of the whole signal
 * for `min`–`max` of the active time: stricter than the treatment's threshold, because finished
 * masters (already de-essed) read 0–3.7 % at −4 dB and 0.2–13 % at −8 dB on the eight songs in
 * the repo root [M]. Above `max` it is a bright mix, not "s" sounds: the tonal finding's job.
 */
export const SIBILANT_SHARE = { thresholdDb: -3, min: 0.01, max: 0.3 }         ;
const DETECT_MS = 2.5;
const ATTACK_MS = 1;
const RELEASE_MS = 60;
const MIN_POWER = 1e-6; // −60 dBFS







/**
 * The detector alone: per sample, how far (dB, ≥ 0) the band's power stands above
 * `thresholdDb` relative to the full-band power, 0 where it does not or the signal is
 * under −60 dBFS. Shared by the renderer and the analyser, so the finding and the
 * treatment read the same thing. `bands` are the band-passed channels. `active` counts the samples over −60 dBFS in
 * [from, to) (default: all of them).
 */
export function sibilantExcess(channels                         , bands                         , sampleRate        , thresholdDb        , from = 0, to = Number.POSITIVE_INFINITY)                                           {
  const n = channels[0]?.length ?? 0;
  const pb = new Float64Array(n);
  const pf = new Float64Array(n);
  for (let k = 0; k < channels.length; k++) {
    const x = channels[k] ;
    const b = bands[k] ;
    for (let i = 0; i < n; i++) {
      const xv = Number.isFinite(x[i] ) ? x[i]  : 0;
      pb[i]  += b[i]  * b[i] ;
      pf[i]  += xv * xv;
    }
  }
  // Zero-phase one-pole smoothing (forward + backward).
  const a = Math.exp(-1 / ((DETECT_MS / 1000) * sampleRate));
  for (const e of [pb, pf]) {
    for (let i = 1; i < n; i++) e[i] = a * e[i - 1]  + (1 - a) * e[i] ;
    for (let i = n - 2; i >= 0; i--) e[i] = a * e[i + 1]  + (1 - a) * e[i] ;
  }
  const excess = new Float32Array(n);
  const thr = Math.pow(10, thresholdDb / 10);
  let active = 0;
  for (let i = 0; i < n; i++) {
    if (!(pf[i]  / channels.length > MIN_POWER) || !(pb[i]  > 0)) continue;
    if (i >= from && i < to) active++;
    if (pb[i]  > pf[i]  * thr) excess[i] = 10 * Math.log10(pb[i]  / pf[i] ) - thresholdDb;
  }
  return { excess, active };
}

export function bandOf(channels                         , freqHz        , sampleRate        )                 {
  const bands = channels.map((c) => {
    const out = new Float32Array(c.length); // a plain loop: Float32Array.from with a map callback is ~10× slower
    for (let i = 0; i < c.length; i++) out[i] = Number.isFinite(c[i] ) ? c[i]  : 0;
    return out;
  });
  applyCascade(bands, [bandpass(freqHz, DEESS_Q, sampleRate)]);
  return bands;
}

/** In place. Returns the largest reduction applied to the band, dB (≥ 0). */
export function deess(channels                         , sampleRate        , p             )         {
  const n = channels[0]?.length ?? 0;
  if (n === 0 || !(p.maxReductionDb > 0)) return 0;
  const bands = bandOf(channels, p.freqHz, sampleRate);
  const { excess } = sibilantExcess(channels, bands, sampleRate, p.thresholdDb);
  // Wanted reduction per sample, dB ≤ 0, then attack backwards and release forwards (only ever deeper).
  const red = new Float32Array(n);
  for (let i = 0; i < n; i++) if (excess[i]  > 0) red[i] = -Math.min(p.maxReductionDb, excess[i] );
  const ka = Math.exp(-1 / ((ATTACK_MS / 1000) * sampleRate));
  const kr = Math.exp(-1 / ((RELEASE_MS / 1000) * sampleRate));
  for (let i = n - 2; i >= 0; i--) red[i] = Math.min(red[i] , red[i + 1]  * ka);
  let maxRed = 0;
  for (let i = 0; i < n; i++) {
    if (i > 0) red[i] = Math.min(red[i] , red[i - 1]  * kr);
    const d = red[i] ;
    if (d >= 0) continue;
    if (-d > maxRed) maxRed = -d;
    const keep = 1 - Math.pow(10, d / 20);
    for (let k = 0; k < channels.length; k++) channels[k] [i]  -= keep * bands[k] [i] ;
  }
  return maxRed;
}

/** `sibilantShare` works through the take in blocks of this length, … */
const SHARE_BLOCK_SEC = 20;
/** … each with this much of its surroundings, 100 times the detector's 2.5 ms memory. */
const SHARE_MARGIN_SEC = 0.25;

/**
 * Share of the active time (signal over −60 dBFS) that the default de-esser would act on, 0–1. In blocks: the detector
 * holds 28 bytes per stereo sample, 280 MB for a 4-minute song at once, which a phone does not have to spare for one finding.
 */
export function sibilantShare(channels                         , sampleRate        , freqHz        , thresholdDb        )         {
  const n = channels[0]?.length ?? 0;
  if (n === 0 || freqHz >= sampleRate * 0.45) return 0;
  const block = Math.round(SHARE_BLOCK_SEC * sampleRate);
  const margin = Math.round(SHARE_MARGIN_SEC * sampleRate);
  let on = 0;
  let active = 0;
  for (let start = 0; start < n; start += block) {
    const lo = Math.max(0, start - margin);
    const part = channels.map((c) => c.subarray(lo, Math.min(n, start + block + margin)));
    const from = start - lo;
    const to = Math.min(n, start + block) - lo;
    const r = sibilantExcess(part, bandOf(part, freqHz, sampleRate), sampleRate, thresholdDb, from, to);
    active += r.active;
    for (let i = from; i < to; i++) if (r.excess[i]  > 0) on++;
  }
  return active === 0 ? 0 : on / active;
}
