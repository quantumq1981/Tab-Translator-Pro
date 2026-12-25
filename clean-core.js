/* ==========================================================================
 * clean-core.js — what "Clean up" checks, offers and does. Pure: arrays in, plain data out.
 *
 * The signal work is the cleanup engine of the family's Stem Splitter app (same owner, MIT),
 * vendored unchanged by scripts/vendor_enhance.mjs. This file decides what of it TTP uses:
 *
 *   - only faults are fixed: mains hum, strong steady noise, clipped peaks, heavy rumble, an
 *     inverted or dead channel, a DC offset. Tone, dynamics and level are never touched
 *     (mastering doesn't help reading: docs/STEM-SPLITTER-COMPARISON-2026-12-25.md);
 *   - the page OFFERS a cleanup by itself only for faults that measurably cost accuracy (`reading`): hum within ~12 dB of the
 *     music costs chords 5–25 points, loud LOW noise (traffic, air conditioning) costs guitar notes 3–50; hum 20 dB down,
 *     hiss and clipping cost nearly nothing (docs/CLEAN-UP.md has the tables);
 *   - strong steady noise is measured here (`steadyNoise`), not by the engine: it needs quiet gaps to learn noise from, and
 *     a guitar take or a song has none;
 *   - "rumble" is only believed when it is strong: a bass guitar's low E sits at 41 Hz, and the
 *     engine's gentler threshold flags every clean band mix.
 *
 * Runs in clean-worker.js; tested headlessly in tests/clean-audio.mjs.
 * ========================================================================== */
import { FFT, analyzeRecording, applyCascade, denoiseChannel, humNotches, planTreatment, renderEnhancement } from "./vendor/stemsplit-enhance-633858fd/index.js";

export const CLEAN = {
  offerHumDb: -15,       // hum at or above this against the loud passages (p95 frame level) is offered
  noiseDb: -15,          // …and so is steady noise in the 60–1000 Hz band, where the notes are
  noiseSpreadDb: 6,      // median over that band of P50/P20 per frequency: steady noise 4.9 in theory, 4.9–5.9 measured; clean recordings ≥ 7.3
  noiseRoughDb: 5,       // …and its spectrum is smooth: 90 % of frequencies within this of their neighbours. Drones and pads are as steady as noise but full of peaks (≥ 7)
  noiseReductionDb: 12,  // 6 / 12 / 20 dB gave guitar-note F1 53 / 64 / 59 under loud room noise (36 untreated)
};

/* Steady noise under music that never pauses, from how each frequency's power is distributed over time: notes come and go,
 * noise stays, and steady noise has a fixed shape there (exponential: P20 = 0.223 × mean, P10 = 0.105 × mean, P50/P20 =
 * 4.9 dB).
 *   spreadDb   P50/P20, median over 60–1000 Hz: tells noise from music that moves
 *   roughDb    how far a frequency's P20 stands from its neighbours', 90th percentile over 60–400 Hz: tells it from music that doesn't (a held organ chord, a pad)
 *   profile    mean noise power per frequency for the engine's de-noiser: P10 / 0.105, and never much above the quieter of the
 *              neighbours, so a held note isn't learned as noise (against P20 alone: 1–8 dB less of the music lost, tests/bench/cleanup)
 *   levelDb    its level in 60–1000 Hz, dBFS
 * → null when the audio is too short or silent. */
export function steadyNoise(x, sampleRate) {
  const size = 2 ** Math.round(Math.log2(sampleRate * 0.046)), bins = size / 2 + 1, step = Math.max(size / 2, Math.floor((x.length - size) / 1200));
  const fft = new FFT(size), win = Float64Array.from({ length: size }, (_, i) => Math.sqrt(0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size))), re = new Float64Array(size), im = new Float64Array(size), frames = [];
  for (let s = 0; s + size <= x.length; s += step) {
    let e = 0; for (let i = 0; i < size; i++) { const v = Number.isFinite(x[s + i]) ? x[s + i] : 0; e += v * v; re[i] = v * win[i]; im[i] = 0; }
    if (e / size < 1e-10) continue;                    // digital silence says nothing about the noise
    fft.forward(re, im); const p = new Float32Array(bins); for (let k = 0; k < bins; k++) p[k] = re[k] * re[k] + im[k] * im[k]; frames.push(p);
  }
  if (frames.length < 60) return null;
  const n = frames.length, col = new Float32Array(n), p10 = new Float32Array(bins), p20 = new Float32Array(bins), p50 = new Float32Array(bins), db = (a, b) => 10 * Math.log10((a + 1e-20) / (b + 1e-20));
  for (let k = 0; k < bins; k++) { for (let i = 0; i < n; i++) col[i] = frames[i][k]; col.sort(); p10[k] = col[Math.floor(0.1 * n)] / 0.105; p20[k] = col[Math.floor(0.2 * n)]; p50[k] = col[Math.floor(0.5 * n)]; }
  const around = (p, k) => p.slice(Math.max(1, k - 3), k + 4).sort(), power = p10.map((v, k) => { const w = around(p10, k); return Math.min(v, 1.26 * w[w.length >> 2]); });
  const k0 = Math.ceil(60 * size / sampleRate), k1 = Math.floor(1000 * size / sampleRate), spreads = [], rough = []; let sum = 0;
  const kr = Math.floor(400 * size / sampleRate);      // roughness below 400 Hz: a pad's fundamentals are there, and hum's upper harmonics (past the notches) are not
  for (let k = k0; k <= k1; k++) { const w = around(p20, k); spreads.push(db(p50[k], p20[k])); if (k <= kr) rough.push(Math.abs(db(p20[k], w[w.length >> 1]))); sum += power[k]; }
  spreads.sort((a, b) => a - b); rough.sort((a, b) => a - b);
  return { spreadDb: spreads[spreads.length >> 1], roughDb: rough[Math.floor(0.9 * rough.length)], levelDb: 10 * Math.log10(4 * sum / (size * size) + 1e-20), profile: { fftSize: size, sampleRate, power } };
}

const monoOf = (channels) => { if (channels.length < 2) return channels[0].slice(); const o = new Float32Array(channels[0].length); for (let i = 0; i < o.length; i++) o[i] = (channels[0][i] + channels[1][i]) / 2; return o; };
/* → dB of strong steady noise against the loud passages, or null when there is none worth treating. Hum is notched out
 * first: its lines are peaks, and would make noise under them look like a held chord. */
function strongNoise(channels, sampleRate, report) {
  if (report.signalLevelDb == null) return null;
  const mono = monoOf(channels); if (report.hum) applyCascade([mono], humNotches(report.hum, sampleRate));
  const n = steadyNoise(mono, sampleRate); if (!n) return null;
  const db = n.levelDb - report.signalLevelDb; return n.spreadDb <= CLEAN.noiseSpreadDb && n.roughDb <= CLEAN.noiseRoughDb && db >= CLEAN.noiseDb ? db : null;
}

const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const under = (db) => (db > -2 ? "about as loud as the music" : `about ${Math.round(-db)} dB under the music`);

/* The analysis (+ strongNoise's dB, or null) → { settings, noise, faults: [{ id, text, done, reading }] }. `text` names the
 * fault, `done` what was done about it, `reading` = it makes chords and notes harder to read (the page offers to fix it by
 * itself). `noise` = our own gap-free de-noise runs, in place of the engine's. */
export function lightPlan(report, noiseDb = null) {
  const plan = planTreatment(report, "pre-separation"), has = (id) => report.findings.find((f) => f.id === id), faults = [];
  const strongRumble = !!has("rumble") && has("rumble").severity === "major";
  const noise = noiseDb != null;
  const settings = { ...plan.settings, denoise: { ...plan.settings.denoise, enabled: plan.settings.denoise.enabled && !noise }, highpass: { ...plan.settings.highpass, enabled: plan.settings.highpass.enabled && strongRumble } };
  if (settings.hum.enabled) {
    const db = report.signalLevelDb == null ? 0 : report.hum.levelDb - report.signalLevelDb;
    faults.push({ id: "hum", text: `mains hum (${report.hum.fundamentalHz} Hz), ${under(db)}`, done: `mains hum removed (${report.hum.fundamentalHz} Hz and its overtones)`, reading: db >= CLEAN.offerHumDb });
  }
  if (settings.stereo.enabled) {
    if (settings.stereo.mode === "invert-right") faults.push({ id: "polarity", text: "the left and right channels cancel each other out", done: "the right channel turned the right way round", reading: true });
    else faults.push({ id: "one-sided", text: "sound on one side only", done: "the good channel copied to both sides", reading: false });
  }
  if (noise) faults.push({ id: "noise", text: `strong background noise, ${under(noiseDb)}`, done: `background noise lowered by up to ${CLEAN.noiseReductionDb} dB`, reading: true });
  else if (settings.denoise.enabled) faults.push({ id: "noise", text: "steady background noise", done: `background noise lowered by up to ${settings.denoise.reductionDb} dB`, reading: false });
  if (settings.declip.enabled) faults.push({ id: "clipping", text: `${plural(report.clipEvents, "clipped peak")}`, done: "clipped peaks rebuilt", reading: false });
  if (settings.highpass.enabled) faults.push({ id: "rumble", text: "heavy low rumble", done: "low rumble removed", reading: false });
  if (settings.dc.enabled) faults.push({ id: "dc", text: "an off-centre signal (DC offset)", done: "the signal re-centred", reading: false });
  return { settings, noise, faults };
}

/* The quick look after a recording was read — on the 16 kHz analysis copy, which still shows hum, noise, rumble and channel
 * faults (clipping only shows in the full-rate audio, so it is found when cleaning). */
export function checkRecording(channels, sampleRate) {
  const report = analyzeRecording({ channels, sampleRate }), { faults } = lightPlan(report, strongNoise(channels, sampleRate, report));
  return { faults, offer: faults.some((f) => f.reading) };
}

/* The cleaned recording, same length and level, sample-aligned with the original. Nothing to fix → `changed` false and the
 * channels exactly as they came in. The input is never modified. */
export function cleanRecording(channels, sampleRate, onProgress) {
  const say = onProgress || (() => {}), rec = { channels, sampleRate }, report = analyzeRecording(rec); say(0.2);
  const { settings, noise, faults } = lightPlan(report, strongNoise(channels, sampleRate, report)); say(0.25);
  if (!faults.length) return { channels, faults, done: [], changed: false };
  const share = noise ? 0.4 : 0.75, others = faults.some((f) => f.id !== "noise") || !noise;
  const out = others ? renderEnhancement(rec, settings, report.noiseProfile, (f) => say(0.25 + share * f)).channels : channels.map((c) => c.map((v) => (Number.isFinite(v) ? v : 0)));
  // each channel by its own noise, measured after hum and the rest are gone, so the profile is what the de-noiser will meet
  if (noise) out.forEach((c, i) => { const n = steadyNoise(c, sampleRate); if (n) denoiseChannel(c, n.profile, CLEAN.noiseReductionDb); say(0.25 + share + (0.75 - share) * (i + 1) / out.length); });
  return { channels: out, faults, done: faults.map((f) => f.done), changed: true };
}
