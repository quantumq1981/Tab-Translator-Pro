/* ==========================================================================
 * note-model-core.js — basic-pitch inference, shared by note-worker.js (the normal path) and
 * note-model.js's main-thread fallback (only when no module Worker can be built).
 *
 * BACKEND (fixed 2026-12-02 after an iPhone report: "Note transcription failed: Failed to link
 * vertex and fragment shaders."). That message is thrown by TensorFlow.js's WebGL backend
 * (webgl_util.linkProgram) when the GPU refuses a shader program — on iOS this is what a lost or
 * starved WebGL context looks like, and the page there has usually already run several analyses.
 * TF.js chose WebGL by default, so Voices (ML) depended on the GPU. Now:
 *   • WebKit (Safari, every iOS / iPadOS browser) → the CPU backend, no GPU at all.
 *   • elsewhere → WebGL when it starts; any failure during a WebGL run is retried ONCE on CPU.
 * The WASM backend was measured and rejected: tfjs-backend-wasm 3.21.0 throws "Unknown dtype
 * undefined" (Fill kernel) on basic-pitch's graph. CPU in Node (V8): 30 s of audio in ~42 s.
 * ========================================================================== */
export const TFJS_URL = "https://esm.sh/@tensorflow/tfjs@3.21.0";
export const BASIC_PITCH_URL = "https://esm.sh/@spotify/basic-pitch@1.0.1?deps=@tensorflow/tfjs@3.21.0";
export const MODEL_URL = new URL("./models/basic-pitch/model.json", import.meta.url).href;
export const BP_SAMPLE_RATE = 22050;
export const BP_FRAME_RATE = 22050 / 256;                          // 86.1328125
export const BP_MIN_MIDI = 21;

/* Same rule as stem-model-core.js isWebKit (copied: that module is large and loads the separator). */
export function isWebKit(nav = typeof navigator !== "undefined" ? navigator : null) {
  const ua = String((nav && nav.userAgent) || "");
  return /iPhone|iPad|iPod/.test(ua) || (/AppleWebKit\//.test(ua) && /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\/|OPR\/|Firefox\//.test(ua));
}
export function pickTfBackend(nav = typeof navigator !== "undefined" ? navigator : null) {
  return isWebKit(nav) ? "cpu" : "webgl";
}

let _mods = null;
async function mods() {
  if (!_mods) {
    _mods = Promise.all([import(/* @vite-ignore */ TFJS_URL), import(/* @vite-ignore */ BASIC_PITCH_URL)])
      .then(([tf, bp]) => {
        const T = tf && (tf.setBackend ? tf : tf.default);
        if (!T || typeof T.setBackend !== "function") throw new Error("TensorFlow.js did not load");
        if (!bp || typeof bp.BasicPitch !== "function") throw new Error("basic-pitch module did not expose BasicPitch");
        return { tf: T, BasicPitch: bp.BasicPitch };
      })
      .catch((e) => { _mods = null; throw e; });
  }
  return _mods;
}

/* Switch TF.js to `name`; a backend that can't start (no WebGL / OffscreenCanvas) → CPU. */
async function useBackend(tf, name) {
  let ok = false;
  try { ok = await tf.setBackend(name); } catch (_) { ok = false; }
  if (!ok && name !== "cpu") { name = "cpu"; ok = await tf.setBackend("cpu"); }
  if (!ok) throw new Error("no TensorFlow.js backend could start");
  await tf.ready();
  return tf.getBackend();
}

/* Linear resample to 22050 (everything basic-pitch reads is far below the 16 kHz input's Nyquist). */
export function resampleLinear(pcm, srIn, srOut) {
  if (srIn === srOut) return pcm;
  const N = Math.max(1, Math.round((pcm.length * srOut) / srIn));
  const out = new Float32Array(N);
  const ratio = srIn / srOut;
  for (let i = 0; i < N; i++) {
    const src = i * ratio, j = Math.floor(src), frac = src - j;
    out[i] = j + 1 < pcm.length ? pcm[j] * (1 - frac) + pcm[j + 1] * frac : (pcm[j] || 0);
  }
  return out;
}

/* evaluateModel fires onComplete once per ~2 s window: keep every window, in order. */
async function evaluate(BasicPitch, pcm22k, onProgress) {
  const model = new BasicPitch(MODEL_URL);
  const framesAll = [], onsetsAll = [];
  await model.evaluateModel(
    pcm22k,
    (frames, onsets) => {
      if (frames && frames.length) for (const row of frames) framesAll.push(row);
      if (onsets && onsets.length) for (const row of onsets) onsetsAll.push(row);
    },
    (p) => { if (onProgress) { try { onProgress(p); } catch (_) { /* UI callback */ } } },
  );
  if (!framesAll.length || !onsetsAll.length) throw new Error("basic-pitch produced no output");
  return { frames: framesAll, onsets: onsetsAll };
}

/* Rows → one flat Float32Array (transferable) and back. */
export function flattenRows(rows) {
  const T = rows.length, P = T ? rows[0].length : 0, out = new Float32Array(T * P);
  for (let t = 0; t < T; t++) out.set(rows[t], t * P);
  return { data: out, T, P };
}
export function unflattenRows({ data, T, P }) {
  const rows = new Array(T);
  for (let t = 0; t < T; t++) rows[t] = data.subarray(t * P, (t + 1) * P);
  return rows;
}

/* pcm at any rate → { onsets, frames, frameRate, minMidi, backend }. opts.backend overrides the pick. */
export async function transcribeNotesPcm(pcm, sampleRate, opts = {}) {
  if (!pcm || !pcm.length) throw new Error("no audio");
  const { tf, BasicPitch } = await mods();
  const at22k = resampleLinear(pcm, sampleRate, BP_SAMPLE_RATE);
  let backend = await useBackend(tf, opts.backend || pickTfBackend(opts.nav));
  let out;
  try { out = await evaluate(BasicPitch, at22k, opts.onProgress); }
  catch (e) {
    if (backend === "cpu") throw e;
    backend = await useBackend(tf, "cpu");                     // a GPU failure is retried once without the GPU
    out = await evaluate(BasicPitch, at22k, opts.onProgress);
  }
  return { ...out, frameRate: BP_FRAME_RATE, minMidi: BP_MIN_MIDI, backend };
}
