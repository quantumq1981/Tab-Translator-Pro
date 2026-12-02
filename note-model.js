/* ==========================================================================
 * note-model.js — publishes window.TTP_NOTE_MODEL(pcm, sampleRate, opts) for 🎼 Voices (ML).
 *
 * Wraps Spotify's basic-pitch (TF.js 3.21 + @spotify/basic-pitch 1.0.1 from esm.sh; weights
 * vendored same-origin at ./models/basic-pitch/). Loaded at boot but does nothing until called.
 *
 * Since 2026-12-02 the model runs in a module Worker (note-worker.js → note-model-core.js),
 * one job at a time with Cancel + a stall watch (model-job.js), on TF.js's CPU backend on
 * WebKit (iPhone / iPad / Safari) and WebGL elsewhere with a CPU retry. Before, it ran on the
 * page's thread on WebGL, and an iPhone got "Failed to link vertex and fragment shaders."
 * (a TF.js WebGL error) — see note-model-core.js. Only a browser that cannot construct a module
 * Worker runs it on the main thread; a failed worker run is never retried there.
 *
 * Contract (engine.tsx notesFromActivations):
 *   → { onsets: T×88, frames: T×88, frameRate: 86.13, minMidi: 21, backend }
 *   opts.onProgress(fraction 0..1), opts.onStall(seconds). Never throws at boot.
 * ========================================================================== */
const BUILD_QS = (() => { try { return new URL(import.meta.url).search; } catch (_) { return ""; } })();
const WORKER_URL = new URL("./note-worker.js" + BUILD_QS, import.meta.url);
const CORE_URL = new URL("./note-model-core.js" + BUILD_QS, import.meta.url).href;
const JOB_URL = new URL("./model-job.js" + BUILD_QS, import.meta.url).href;
let _jobs = null;
const jobs = async () => _jobs || (_jobs = (await import(/* @vite-ignore */ JOB_URL)).createJobRunner("note transcription"));
export function cancelNotes() { return _jobs ? _jobs.cancel() : false; }

async function TTP_NOTE_MODEL(pcm, sampleRate, opts = {}) {
  if (!pcm || !pcm.length) throw new Error("no audio");
  const { onProgress, onStall } = opts || {};
  const copy = Float32Array.from(pcm);                                    // transferred to the worker
  let w = null;
  try { w = new Worker(WORKER_URL, { type: "module" }); } catch (_) { w = null; }
  if (!w) {
    const core = await import(/* @vite-ignore */ CORE_URL);
    return core.transcribeNotesPcm(copy, sampleRate, { onProgress });
  }
  try {
    const core = await import(/* @vite-ignore */ CORE_URL);
    return await (await jobs()).run(w, { id: 1, pcm: copy, sampleRate }, [copy.buffer], {
      onStall,
      onMessage: (m) => {
        if (m.type === "progress") { if (onProgress) { try { onProgress(m.p); } catch (_) {} } return null; }
        if (m.type === "result") {
          return { result: { onsets: core.unflattenRows(m.onsets), frames: core.unflattenRows(m.frames), frameRate: m.frameRate, minMidi: m.minMidi, backend: m.backend } };
        }
        return { error: new Error(m.message || "note transcription failed") };
      },
    });
  } finally {
    try { w.terminate(); } catch (_) { /* gone */ }
  }
}

try {
  if (typeof window !== "undefined") { window.TTP_NOTE_MODEL = TTP_NOTE_MODEL; TTP_NOTE_MODEL.cancel = cancelNotes; }
} catch (_) { /* never wedge boot */ }
