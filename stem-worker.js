/* ==========================================================================
 * stem-worker.js — module Worker that runs SCNet stem separation off the main
 * thread. Spawned by stem-model.js; never loaded at boot.
 *
 * Why a worker: GitHub Pages can't send COOP/COEP, so ONNX Runtime's WASM runs
 * single-threaded — a 4-minute song is minutes of compute that would freeze the
 * page on the main thread. WebGPU (when the device has it) is used from here too.
 *
 * The core is imported with this worker's own ?v=<build> query (stem-model.js passes
 * the deploy stamp on), so a device never mixes a fresh worker with a cached core.
 *
 * Message in : { id, left, right, sampleRate, opts:{ device, step, blockSec, compact, output }, save?, resume? }
 *               (left/right: Int16Array from stem-model.js — the same array twice for a mono song)
 *               save { name, offsetSec, section, replace }: keep the song and every finished block on the device (split-store.js)
 *               resume: true — continue the saved split; no song needed, and its own settings are used
 * (stage = "library" | "model" | "runtime" | "separating", so a slow device can say what it is doing)
 * Messages out: { id, type:"saving", ok, why?, next, total, restarted } when asked to save (again with ok: false if the device
 *               fills up half-way), then
 *               { id, type:"stage", stage } / { id, type:"progress", done, total } … then
 *               { id, type:"result", sampleRate, stems:{ vocals:[L,R], drums, bass, other } }
 *               or, saved: { id, type:"result", sampleRate, stored:true } — the page loads the tracks from the device
 *               or { id, type:"error", message, code } — code "replace": an unfinished split of something else would be lost;
 *               ask, then send it again with save.replace
 * A split that can't be saved (Private Browsing, no room, another tab) runs in memory exactly as before.
 * ========================================================================== */
const CORE_URL = new URL("./stem-model-core.js" + new URL(import.meta.url).search, import.meta.url).href;
const STORE_URL = new URL("./split-store.js" + new URL(import.meta.url).search, import.meta.url).href;
const LOCK_WAIT_MS = 8000;                         // a page that was just closed or stopped lets go a moment later
let _core = null;
const core = () => _core || (_core = import(/* @vite-ignore */ CORE_URL).catch((e) => { _core = null; throw e; }));
const messageOf = (e) => String((e && e.message) || e);

self.onmessage = async (ev) => {
  let { id, left, right, sampleRate, opts, save, resume } = ev.data || {};
  ev = null;                                       // the event holds the song too; a saved split reads it from the device
  const say = (m, transfer = []) => self.postMessage({ id, ...m }, transfer);
  let release = null, S = null, store = null;
  const root = () => navigator.storage.getDirectory();
  try {
    const { separateInBlocks, recipeFor } = await core();
    const run = {
      ...(opts || {}),
      onProgress: (done, total) => say({ type: "progress", done, total }),
      onStage: (stage) => say({ type: "stage", stage }),
      onSaveError: (why) => say({ type: "saving", ok: false, why }),
    };
    if (save || resume) {
      try {
        S = await import(/* @vite-ignore */ STORE_URL);
        release = await S.lockSplit(navigator.locks, LOCK_WAIT_MS);
        if (!release) throw new Error("another tab is splitting a song");
        store = resume ? await S.resumeSplit({ root, recipeFor }) : await S.startSplit({
          root, estimate: () => navigator.storage.estimate(), left, right, sampleRate, createdAt: Date.now(),
          source: { name: save.name, offsetSec: save.offsetSec, section: save.section }, replace: !!save.replace,
          recipe: await recipeFor(run, sampleRate), options: { compact: !!run.compact, step: run.step, blockSec: run.blockSec },
        });
      } catch (e) {
        if (resume || (e && e.code === "replace")) throw e;
        if (release) { release(); release = null; }
        say({ type: "saving", ok: false, why: messageOf(e) });
      }
    }
    if (store) {
      left = right = null; sampleRate = store.sampleRate;
      Object.assign(run, { step: undefined, blockSec: undefined }, store.options, { store });
      say({ type: "saving", ok: true, next: store.next, total: store.total, restarted: !!store.restarted });
    }
    const res = store && store.complete ? { stored: true, sampleRate, compact: !!store.options.compact } : await separateInBlocks(left, right, sampleRate, run);
    if (release) { release(); release = null; }
    if (res.saveError) try { await S.removeSplit({ root, locks: navigator.locks }); } catch (_) { /* half a split nobody needs: only space */ }
    const transfer = [];
    if (res.stems) for (const k of Object.keys(res.stems)) for (const ch of res.stems[k]) if (!transfer.includes(ch.buffer)) transfer.push(ch.buffer);
    say({ type: "result", sampleRate: res.sampleRate, stems: res.stems, stored: res.stored, saveError: res.saveError, device: res.device, compact: res.compact }, transfer);
  } catch (err) {
    if (release) release();
    say({ type: "error", message: messageOf(err), code: err && err.code });
  }
};
