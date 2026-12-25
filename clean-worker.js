/* ==========================================================================
 * clean-worker.js — module Worker behind clean-audio.js: the cleanup runs here, never on the page's thread.
 *
 * Message in : { id, job: "check" | "clean", channels: [Float32Array…] (transferred), sampleRate }
 * Messages out: { id, type: "progress", fraction } … then { id, type: "result", result } or { id, type: "error", message }
 * ========================================================================== */
const CORE_URL = new URL("./clean-core.js" + new URL(import.meta.url).search, import.meta.url).href;
self.onmessage = async (ev) => {
  const { id, job, channels, sampleRate } = ev.data || {};
  try {
    const core = await import(/* @vite-ignore */ CORE_URL);
    let last = 0;
    const progress = (fraction) => { const t = Date.now(); if (t - last > 200) { last = t; self.postMessage({ id, type: "progress", fraction }); } };
    const result = job === "check" ? core.checkRecording(channels, sampleRate) : core.cleanRecording(channels, sampleRate, progress);
    self.postMessage({ id, type: "result", result }, result.channels ? result.channels.map((c) => c.buffer) : []);
  } catch (err) {
    self.postMessage({ id, type: "error", message: String((err && err.message) || err) });
  }
};
