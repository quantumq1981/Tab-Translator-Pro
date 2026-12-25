/* ==========================================================================
 * clean-audio.js — publishes window.TTP_CLEAN for the Audio panel's "Clean up":
 *
 *   check(channels, sampleRate)                          → Promise<{ faults, offer }>
 *   clean(channels, sampleRate, { onProgress, onStall }) → Promise<{ channels, faults, done, changed }>
 *   cancel()                                             → true if a cleanup was stopped (its promise rejects, err.cancelled)
 *
 * Loaded at boot but does nothing until called: the worker and the ~40 KB engine are fetched on first use. The channels are
 * copied, so the page keeps its own; the worker is ended after each job. Only a browser that cannot construct a module Worker
 * runs it on the page (a failed worker run is reported, never retried there). A check never cancels or blocks a cleanup.
 * What is checked, offered and fixed: clean-core.js.
 * ========================================================================== */
const BUILD_QS = (() => { try { return new URL(import.meta.url).search; } catch (_) { return ""; } })();
const at = (f) => new URL(f + BUILD_QS, import.meta.url);
const _jobs = {};
const jobs = async (job) => _jobs[job] || (_jobs[job] = (await import(/* @vite-ignore */ at("./model-job.js").href)).createJobRunner(job === "check" ? "the recording check" : "cleaning up"));

async function run(job, channels, sampleRate, { onProgress, onStall } = {}) {
  if (!channels || !channels.length || !channels[0].length) throw new Error("no audio to clean");
  const copies = channels.map((c) => Float32Array.from(c));
  let w = null;
  try { w = new Worker(at("./clean-worker.js"), { type: "module" }); } catch (_) { w = null; }
  if (!w) {
    const core = await import(/* @vite-ignore */ at("./clean-core.js").href);
    return job === "check" ? core.checkRecording(copies, sampleRate) : core.cleanRecording(copies, sampleRate, onProgress);
  }
  try {
    return await (await jobs(job)).run(w, { id: 1, job, channels: copies, sampleRate }, copies.map((c) => c.buffer), {
      onStall,
      onMessage: (m) => {
        if (m.type === "progress") { if (onProgress) { try { onProgress(m.fraction); } catch (_) { /* UI callback */ } } return null; }
        if (m.type === "result") return { result: m.result };
        return { error: new Error(m.message || "cleaning up failed") };
      },
    });
  } finally {
    try { w.terminate(); } catch (_) { /* gone */ }
  }
}

export const check = (channels, sampleRate) => run("check", channels, sampleRate);
export const clean = (channels, sampleRate, opts) => run("clean", channels, sampleRate, opts);
export const cancel = () => (_jobs.clean ? _jobs.clean.cancel() : false);
try { if (typeof window !== "undefined") window.TTP_CLEAN = { check, clean, cancel }; } catch (_) { /* never wedge boot */ }
