/* ==========================================================================
 * note-worker.js — module Worker that runs basic-pitch (Voices (ML)) off the main thread.
 * Spawned by note-model.js per job; ended after it. See note-model-core.js for the backend rule.
 *
 * Message in : { id, pcm, sampleRate }   (pcm = mono Float32Array, transferred)
 * Messages out: { id, type:"progress", p } … then
 *               { id, type:"result", onsets, frames, frameRate, minMidi, backend } (flat, transferred)
 *               or { id, type:"error", message }
 * ========================================================================== */
const CORE_URL = new URL("./note-model-core.js" + new URL(import.meta.url).search, import.meta.url).href;
self.onmessage = async (ev) => {
  const { id, pcm, sampleRate } = ev.data || {};
  try {
    const core = await import(/* @vite-ignore */ CORE_URL);
    const r = await core.transcribeNotesPcm(pcm, sampleRate, { onProgress: (p) => self.postMessage({ id, type: "progress", p }) });
    const onsets = core.flattenRows(r.onsets), frames = core.flattenRows(r.frames);
    self.postMessage({ id, type: "result", onsets, frames, frameRate: r.frameRate, minMidi: r.minMidi, backend: r.backend },
      [onsets.data.buffer, frames.data.buffer]);
  } catch (err) {
    self.postMessage({ id, type: "error", message: String((err && err.message) || err) });
  }
};
