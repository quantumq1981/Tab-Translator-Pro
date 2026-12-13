// Scan's "Auto" reader choice (engine chordReaderAuto) vs each reader alone, per rendered page set.
//   node bench_auto.mjs <dir>[,<dir>…] <printed.onnx> <hand.onnx> [dev|test]
// Every page is read by both readers; the rule only sees the PRINTED reading (as the app does: the hand
// reader runs only when the rule asks). Score as bench_e2e (chord right in its bar), plus how often the
// rule asked for the second reader and how often it switched.
import fs from "node:fs"; import path from "node:path";
import { loadEngine } from "../../tests/bench/lib.mjs";
const ort = (await import(path.resolve(process.env.ORT_WEB || "node_modules/onnxruntime-web/dist/ort.wasm.min.mjs"))).default;
ort.env.wasm.numThreads = 1; ort.env.logLevel = "error";
const [dirs, mP, mH, splitArg] = process.argv.slice(2);
const E = await loadEngine(process.env.ENGINE || undefined);
const mk = async (m) => { const s = await ort.InferenceSession.create(new Uint8Array(fs.readFileSync(m))); return async (data, width) => { const o = (await s.run({ image: new ort.Tensor("float32", data, [1, 1, 32, width]) })).logits; return { logits: o.data, frames: o.dims[1], classes: o.dims[2] }; }; };
const runP = await mk(mP), runH = await mk(mH);
const sig = (p) => !p ? "NC" : p.rootPc + "|" + (p.bassPc ?? "") + "|" + p.formula.tones.map((t) => t.semi).sort((a, b) => a - b).join(",");
const truth = JSON.parse(fs.readFileSync("lead/truth.json"));
const score = (p, { layout, reads }) => {
  const got = layout.tokens.map((t, i) => ({ t, r: reads[i] })).filter((g) => g.r), used = new Set(); let tp = 0, fn = 0, fp = 0;
  for (const h of p.harms) {
    const want = E.chordFromWritten(h.text).parsed, cx = (h.box[0] + h.box[2]) / 2;
    const k = got.findIndex((g, i) => !used.has(i) && cx >= g.t.x0 - 4 && cx <= g.t.x1 + 4 && Math.abs((h.box[1] + h.box[3]) / 2 - (g.t.y0 + g.t.y1) / 2) < 40);
    if (k < 0) { fn++; continue; }
    used.add(k);
    if (sig(got[k].r.parsed) === sig(want) && got[k].t.bar === h.measure) tp++; else { fn++; fp++; }
  }
  return { tp, fn, fp: fp + got.length - used.size };
};
for (const dir of dirs.split(",")) {
  const pages = JSON.parse(fs.readFileSync(dir + "/boxes.json")), acc = { P: [0, 0, 0], H: [0, 0, 0], A: [0, 0, 0] }; let n = 0, asked = 0, switched = 0;
  const shares = [];
  for (const p of pages) {
    if (splitArg && truth.find((x) => x.id === p.file).split !== splitArg) continue;
    const img = { data: new Uint8Array(fs.readFileSync(dir + "/" + p.png.replace(".png", ".raw"))), width: p.w, height: p.h };
    const rp = await E.readChordPage(img, runP), rh = await E.readChordPage(img, runH);
    const conf = E.chordReadConfidence([rp]); shares.push(conf.share);
    const ask = E.chordReaderAuto([rp]).secondNeeded; if (ask) asked++;
    const pick = ask ? E.chordReaderAuto([rp], [rh]).style : "printed"; if (pick === "hand") switched++;
    const add = (k, s) => { acc[k][0] += s.tp; acc[k][1] += s.fn; acc[k][2] += s.fp; };
    const sp = score(p, rp), sh = score(p, rh); add("P", sp); add("H", sh); add("A", pick === "hand" ? sh : sp); n++;
  }
  const f = ([tp, fn, fp]) => `P ${(100 * tp / (tp + fp)).toFixed(1)} R ${(100 * tp / (tp + fn)).toFixed(1)}`;
  shares.sort((a, b) => a - b);
  console.log(`${dir} ${splitArg || "all"} (${n} pages) printed ${f(acc.P)} | hand ${f(acc.H)} | auto ${f(acc.A)} | asked ${asked}, switched ${switched} | printed sure-share min ${shares[0]?.toFixed(2)} p10 ${shares[Math.floor(n / 10)]?.toFixed(2)}`);
}
