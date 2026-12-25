/* Splits that survive, with the REAL separator core (stem-model-core.js) driving the real vendored library; only the ONNX
 * session is faked. A split stopped inside any block and resumed from split-store.js is bit for bit the split that
 * was never stopped. The store's own rules, and a kill after every single write: split-survive.mjs. */
import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
import { mockStorage, Killed, domErr } from "./mock-opfs.mjs";
const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, "..");
let pass = 0, fail = 0;
const expect = (ok, msg) => { if (ok) pass++; else { fail++; console.log("  ✗ " + msg); } };
const throws = async (f) => { try { await f(); return null; } catch (e) { return e; } };
// the vendored library reads process.release.name once, at load, to pick its browser path (see path-a-smoke.mjs)
Object.defineProperty(process, "release", { value: { name: "browser-test" }, configurable: true });
const S = await import(pathToFileURL(path.join(repo, "split-store.js")).href);
const core = await import(pathToFileURL(path.join(repo, "stem-model-core.js")).href);
const STEMS = core.STEM_NAMES, SR = 44100;
const same = (a, b) => STEMS.every((k) => [0, 1].every((c) => a.stems[k][c].length === b.stems[k][c].length && a.stems[k][c].every((v, i) => v === b.stems[k][c][i])));
const scan = (st) => S.scanSplit({ root: st.root });

{
  const W = { drums: 0.1, bass: 0.2, other: 0.3, vocals: 0.4 }, SRC = ["drums", "bass", "other", "vocals"], FR = core.COMPACT_MODEL.frames;
  let runs = 0;
  // not linear, so a block's answer depends on its context: a wrong carry or a wrong read can't cancel out
  const session = async () => ({ inputs: [{ name: "mix_spec", dims: [1, 4, 2049, FR] }], outputs: [{ name: "stems_spec" }], async run(f) { runs++; const x = f.mix_spec.data, len = x.length, o = new Float32Array(4 * len); for (let s = 0; s < 4; s++) for (let i = 0; i < len; i++) o[s * len + i] = x[i] * W[SRC[s]] * (1 + 0.3 * Math.tanh(x[i])); return { stems_spec: { data: o, dims: [1, 16, 2049, FR], type: "float32" } }; }, free() {} });
  const n = Math.round(SR * 21.7), L = new Int16Array(n), R = new Int16Array(n);
  for (let i = 0; i < n; i++) { const t = i / SR, env = 0.4 + 0.3 * Math.sin(t * 0.9); L[i] = 32767 * env * (0.5 * Math.sin(2 * Math.PI * 220 * t) + 0.2 * Math.sin(2 * Math.PI * 1234.5 * t + t * t)); R[i] = 32767 * env * 0.6 * Math.sin(2 * Math.PI * 331 * t + 1); }
  const o = { session, compact: true, blockSec: 10, output: "int16" };
  const recipe = await core.recipeFor(o, SR);
  expect(recipe.model === core.COMPACT_MODEL.sha256 && recipe.block === 441000 && recipe.pad === Math.round(1.5 * SR) && recipe.step === 0.5 && recipe.segment === core.COMPACT_SEGMENT, "the recipe names everything that shapes the output: weights, window, overlap, blocks");
  expect(core.recipeFor && (await core.recipeFor({ ...o, step: 0.75 }, SR)).step === 0.75 && (await core.recipeFor({ compact: true }, SR)).block === 30 * SR, "…and follows the settings");
  const plain = await core.separateInBlocks(L, R, SR, o); const perRun = runs;
  const mk = (st) => S.startSplit({ root: st.root, estimate: st.estimate, left: L, right: R, sampleRate: SR, recipe, options: { compact: true, blockSec: 10 }, source: { name: "x", offsetSec: 0 }, sleep: async () => {} });
  const st = mockStorage(); const prog = [];
  const full = await core.separateInBlocks(null, null, SR, { ...o, store: await mk(st), onProgress: (d, t) => prog.push([d, t]) });
  expect(full.stored === true && !full.stems && full.sampleRate === SR, "a saved split keeps the tracks on the device, not in the worker's memory");
  expect(same({ stems: plain.stems }, await S.loadSplit({ root: st.root })), "saved tracks = the tracks of a split that isn't saved, bit for bit");
  expect(prog[0][0] === 0 && prog.at(-1)[0] === 3 && prog.at(-1)[1] === 3, "progress runs to the end");
  // stopped inside each block, then continued
  let worst = "", more = 0;
  for (const stopRun of [2, Math.round(perRun * 0.6), perRun - 1]) {
    const s2 = mockStorage(); let left = stopRun;
    const dying = async (m) => { const s = await session(m), run = s.run; s.run = async (f) => { if (left-- <= 0) throw new Killed(); return run(f); }; return s; };
    const e = await throws(async () => core.separateInBlocks(null, null, SR, { ...o, session: dying, store: await mk(s2) }));
    if (!e) { worst = "didn't stop"; break; }
    const r2 = await S.resumeSplit({ root: s2.root, recipeFor: core.recipeFor, sleep: async () => {} }), at = r2.next, p2 = [];
    runs = 0; await core.separateInBlocks(null, null, SR, { ...o, store: r2, onProgress: (d) => p2.push(d) });
    if (!same({ stems: plain.stems }, await S.loadSplit({ root: s2.root }))) worst = worst || `stopped at run ${stopRun} (block ${at})`;
    if (p2[0] !== at) worst = worst || `progress restarts at ${p2[0]}, not ${at}`;
    if (at > 0 && runs >= perRun) more++;
  }
  expect(!worst, "the real separator, stopped inside each block and resumed: the same tracks, bit for bit" + (worst ? " — " + worst : ""));
  expect(more === 0, "…and only the unfinished blocks are computed");
  // the device fills up half-way: the split still finishes, in memory
  const s3 = mockStorage(); const store3 = await mk(s3); const commit = store3.commit.bind(store3); let c = 0;
  store3.commit = async (...a) => { if (++c === 2) { throw domErr("QuotaExceededError"); } return commit(...a); };
  const mem = await core.separateInBlocks(null, null, SR, { ...o, store: store3 });
  expect(!mem.stored && mem.stems && same({ stems: plain.stems }, mem) && /Quota/.test(mem.saveError), "storage that fails half-way never ends a split: it finishes in memory with the same tracks, and says it wasn't saved");
  expect((await scan(s3)).state === "unfinished" && (await scan(s3)).next === 1, "…what was saved before that is still there");
  const recipeF = await core.recipeFor({ compact: false, blockSec: 10 }, SR);
  expect(/^[0-9a-f]{64}$/.test(recipeF.model) && recipeF.model !== recipe.model && recipeF.window === 476, "the full-size model has its own recipe");
  // a GPU that dies in the second block: the CPU goes on from the saved first block, and the bar doesn't fall back to zero
  {
    const sL = L.subarray(0, Math.round(SR * 13)), big = 476; let broken = false, sGpu = null;
    const gpu = async () => ({ inputs: [{ name: "mix_spec", dims: [1, 4, 2049, big] }], outputs: [{ name: "stems_spec" }], async run(f) { if (!broken && sGpu.next === 1) { broken = true; throw new Error("device lost"); } const x = f.mix_spec.data, y = new Float32Array(4 * x.length); for (let s = 0; s < 4; s++) for (let i = 0; i < x.length; i++) y[s * x.length + i] = x[i] * W[SRC[s]]; return { stems_spec: { data: y, dims: [1, 16, 2049, big], type: "float32" } }; }, free() {} });
    const sg = mockStorage(), oF = { session: gpu, compact: false, blockSec: 10 }, p3 = [];
    const g = await core.separateInBlocks(null, null, SR, { ...oF, device: "webgpu", store: sGpu = await S.startSplit({ root: sg.root, estimate: sg.estimate, left: sL, right: sL, sampleRate: SR, recipe: recipeF, options: {}, source: { name: "gpu" }, sleep: async () => {} }), onProgress: (d) => p3.push(d) });
    const at = p3.indexOf(1);
    expect(broken && g.stored && g.fellBackFrom === "webgpu" && at > 0 && p3.slice(at).every((d) => d >= 1), `a GPU that dies half-way: the CPU continues from the saved block (${p3.map((d) => d.toFixed(1))})`);
  }
  // block geometry: the store's idea of where blocks end is the core's (commit() refuses anything else, and the split would end in memory)
  let geo = "";
  const fast = { ...o, step: 0.75 }, recipeG = await core.recipeFor(fast, SR);
  for (const sec of [2, 10, 10.0001, 11.4]) {
    const sL = L.subarray(0, Math.round(SR * sec)), sx = mockStorage();
    const s = await S.startSplit({ root: sx.root, estimate: sx.estimate, left: sL, right: sL, sampleRate: SR, recipe: recipeG, options: {}, source: { name: "g" }, sleep: async () => {} });
    const r = await core.separateInBlocks(null, null, SR, { ...fast, store: s });
    if (!r.stored || (await scan(sx)).state !== "complete") geo = geo || `${sec} s: ${r.saveError}`;
    if (sec === 10.0001 && !same(await core.separateInBlocks(sL, sL, SR, fast), await S.loadSplit({ root: sx.root }))) geo = geo || `${sec} s differs`;
  }
  expect(!geo, "any length — shorter than a block, exactly one, a sliver over, a last block shorter than the overlap — is saved as it is split" + (geo ? " — " + geo : ""));
}
console.log(`split-resume: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
