/* ==========================================================================
 * chord-ocr-core.js — runs the chord-symbol recogniser (docs/OMR-PLAN.md).
 * Browser-only glue; page layout, the model input, CTC decoding, the chord grammar
 * and page → chart are the pure engine's (`readChordPage` / `chordPageLayout` /
 * `chordOcrInput` / `chordOcrRead` / `chordPageScore`), validated headlessly
 * (tests/chord-ocr.mjs) and measured on rendered lead sheets (docs/OMR-PLAN.md).
 *
 * Model: our own small CTC recogniser (CNN + bidirectional GRU, ~0.6 M parameters),
 * trained only on synthetic chord images (scripts/chord-ocr/), same-origin, SHA-256
 * pinned, Cache-API cached. Input: [1, 1, 32, W] (ink = 1); output: [1, W/4, classes].
 *
 * Runtime: the SAME pinned ONNX Runtime Web build and iOS rails as the stem separator
 * (imported from stem-model-core.js): plain WASM 1.23.2 (ORT ≥ 1.24 breaks on
 * JavaScriptCore, microsoft/onnxruntime#33426), single thread, the WASM-reservation cap.
 * ========================================================================== */
const BUILD_QS = (() => { try { return new URL(import.meta.url).search; } catch (_) { return ""; } })();
const STEM_CORE_URL = new URL("./stem-model-core.js" + BUILD_QS, import.meta.url).href;
let _stemCore = null;
const stemCore = () => _stemCore || (_stemCore = import(/* @vite-ignore */ STEM_CORE_URL).catch((e) => { _stemCore = null; throw e; }));

/* Two readers, same network: "printed" (the default — engraved, typeset and photographed lead sheets, and
 * already much better on hand-copied pages) and "hand" (tuned further on the hand-copied Real Book look; it
 * reads those pages best but costs a little on engraved ones — it can take a bar number for a letter).
 * The page asks for one with opts.style; only the one used is downloaded. See models/chord-ocr/NOTICE. */
export const CHORD_OCR_MODELS = {
  printed: { url: new URL("./models/chord-ocr/chord-ocr.onnx", import.meta.url).href, sha256: "88aed1b39da2630984ff3fb8da1728b52b3006674c774ae5c3949e93b3a723a7" },
  hand: { url: new URL("./models/chord-ocr/chord-ocr-hand.onnx", import.meta.url).href, sha256: "905a861fa1ead1633097e4700c9705fb2d6243e518bc3d52434d58ff5ac1bdd6" },
};
export const CHORD_OCR_MODEL = CHORD_OCR_MODELS.printed;

/* Weights: Cache API first, else a fetch; the bytes must match the pinned SHA-256 either way
 * (a partial download or a stale file is refused, and a bad cached copy is evicted). */
export async function chordOcrModelBytes(model = CHORD_OCR_MODEL, scope = globalThis) {
  const { modelBytes } = await stemCore();   // the one shared loader (pin-versioned cache key + URL)
  return modelBytes(model, scope, "chord reader model");
}

/* One session for every page. Returns `run(data, width) → { logits, frames, classes }` —
 * exactly the per-box contract the engine's `readChordPage` takes. */
export async function chordOcrSession(bytes, ortImport = (u) => import(/* @vite-ignore */ u)) {
  const { ORT_WASM_PATHS, capWasmMemory } = await stemCore();
  capWasmMemory();
  const mod = await ortImport(ORT_WASM_PATHS + "ort.wasm.min.mjs");
  const ort = mod.default || mod;
  if (ort.env && ort.env.wasm) { ort.env.wasm.wasmPaths = ORT_WASM_PATHS; ort.env.wasm.numThreads = 1; }
  const s = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"], enableCpuMemArena: false, enableMemPattern: false });
  const inName = s.inputNames[0], outName = s.outputNames[0];
  return {
    async run(data, width) {
      const r = await s.run({ [inName]: new ort.Tensor("float32", data, [1, 1, 32, width]) });
      const o = r[outName];
      return { logits: Float32Array.from(o.data), frames: o.dims[1], classes: o.dims[2] };
    },
    release() { try { const p = s.release && s.release(); if (p && p.catch) p.catch(() => {}); } catch (_) { /* already gone */ } },
  };
}

/* The whole job: weights → session → engine.readChordPage per page → { pages: [{ layout, reads }], style }.
 * opts.style: "printed" (default) | "hand". */
export async function readChordPages(pages, engine, opts = {}) {
  if (!pages || !pages.length) throw new Error("no page to read");
  const style = CHORD_OCR_MODELS[opts.style] ? opts.style : "printed";
  const bytes = await chordOcrModelBytes(CHORD_OCR_MODELS[style]);
  const sess = await chordOcrSession(bytes);
  try {
    const out = [];
    let firstBar = 1;                       // the bar each page starts on (a printed number overrides it)
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      const r = await engine.readChordPage({ data: p.data, width: p.width, height: p.height }, (d, w) => sess.run(d, w),
        { firstBar, onProgress: (done, total) => { if (opts.onProgress) opts.onProgress(done, total, i); } });
      out.push(r);
      firstBar = (r.layout.firstNumber != null ? r.layout.firstNumber : firstBar) + r.layout.bars;
    }
    // the chart's own spelling of "major" (all-caps charts: "MA7" = major 7, "M7" = minor 7) — engine chordReadsCaseConvention
    return { pages: engine.chordReadsCaseConvention ? engine.chordReadsCaseConvention(out) : out, style };
  } finally { sess.release(); }
}
