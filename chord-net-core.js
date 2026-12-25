/* ==========================================================================
 * chord-net-core.js — runs the trained chord model the Audio panel reads whole records with.
 * Browser-only glue; the constant-Q front end, the windows and how the evidence is used are the
 * pure engine's (`chordModelFromAudio`, `chordNetCqt`, `analyzeAudioChords({ chordModel })`),
 * tested headlessly (tests/chord-net.mjs) and measured on real records (tests/bench/realpairs.mjs).
 *
 * Model: fold 0 of "Large-Vocabulary Chord Transcription via Chord Structure Decomposition" (Jiang, Chen,
 * Li, Xia, ISMIR 2019; MIT). Converted with scripts/chord_net_export.py: fp32 ONNX, equal to PyTorch to
 * 4e-5, 466 k parameters, 1.9 MB, same-origin, SHA-256 pinned, Cache-API cached.
 * Input: [1, T, 252] constant-Q magnitudes; output: [1, T, 100] logits (triad, bass, 7th, 9th, 11th, 13th).
 *
 * Runtime: the SAME pinned ONNX Runtime Web build and iOS rails as the stem separator (imported from
 * stem-model-core.js): plain WASM 1.23.2, single thread, the WASM-reservation cap.
 * ========================================================================== */
const BUILD_QS = (() => { try { return new URL(import.meta.url).search; } catch (_) { return ""; } })();
const STEM_CORE_URL = new URL("./stem-model-core.js" + BUILD_QS, import.meta.url).href;
let _stemCore = null;
const stemCore = () => _stemCore || (_stemCore = import(/* @vite-ignore */ STEM_CORE_URL).catch((e) => { _stemCore = null; throw e; }));

export const CHORD_NET_MODEL = {
  url: new URL("./models/chord-net/chord-net.onnx", import.meta.url).href,
  sha256: "b99801996701391b8f030cc8583505f27731af8f0bd5784f9ecd345e18b47ff9",
  bins: 252,
};

/* Weights: Cache API first, else a fetch; the bytes must match the pinned SHA-256 either way. */
export async function chordNetBytes(model = CHORD_NET_MODEL, scope = globalThis) {
  const { modelBytes } = await stemCore();
  return modelBytes(model, scope, "chord model");
}

/* One session for the whole recording → `run(cqt, frames)`, the contract engine.chordModelFromAudio takes. */
export async function chordNetSession(bytes, ortImport = (u) => import(/* @vite-ignore */ u)) {
  const { ORT_WASM_PATHS, capWasmMemory } = await stemCore();
  capWasmMemory();
  const mod = await ortImport(ORT_WASM_PATHS + "ort.wasm.min.mjs");
  const ort = mod.default || mod;
  if (ort.env && ort.env.wasm) { ort.env.wasm.wasmPaths = ORT_WASM_PATHS; ort.env.wasm.numThreads = 1; }
  const s = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"], enableCpuMemArena: false, enableMemPattern: false });
  const inName = s.inputNames[0], outName = s.outputNames[0];
  return {
    async run(cqt, frames) {
      const r = await s.run({ [inName]: new ort.Tensor("float32", Float32Array.from(cqt), [1, frames, CHORD_NET_MODEL.bins]) });
      return Float32Array.from(r[outName].data);
    },
    release() { try { const p = s.release && s.release(); if (p && p.catch) p.catch(() => {}); } catch (_) { /* already gone */ } },
  };
}

/* The whole job: weights → session → engine.chordModelFromAudio → { dt, dim, logp }, what analyzeAudioChords takes as
 * opts.chordModel. `pcm` is mono at `sampleRate` (the panel's 16 kHz analysis buffer is enough: the model hears up to 4 kHz). */
export async function chordEvidenceFromPcm(pcm, sampleRate, engine, opts = {}) {
  if (!pcm || !pcm.length) throw new Error("no audio to read");
  const sess = await chordNetSession(await chordNetBytes());
  try { return await engine.chordModelFromAudio(pcm, sampleRate, (x, n) => sess.run(x, n), opts); } finally { sess.release(); }
}
