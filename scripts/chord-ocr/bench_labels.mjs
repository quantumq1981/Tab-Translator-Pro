// node bench_labels.mjs <labels.json> <dev|test> <pagesDir> <model.onnx>[,more] [--bad 1]
//   (env ORT_WEB, PNGJS_FROM as bench_page.mjs)
// The page reader against hand-checked boxes (truth/printed-books-crops.json: page, box, label; "" = not a chord).
// Per model: chord right = the box read as the same chord (root, bass, tone set); precision = right of all it read as a
// chord in the labelled boxes; extras = "not a chord" boxes it read as one. This is the "does it get worse on ordinary
// printed books" check for the printed reader. Boxes that no label covers (parts of chords) are not scored.
import fs from "node:fs"; import path from "node:path"; import { createRequire } from "node:module";
import { loadEngine } from "../../tests/bench/lib.mjs";
const [labelsF, split, dir, models] = process.argv.slice(2), showBad = process.argv.includes("--bad");
const labels = JSON.parse(fs.readFileSync(labelsF, "utf8"))[split];
const E = await loadEngine(process.env.ENGINE || undefined);
const ort = (await import(path.resolve(process.env.ORT_WEB || "node_modules/onnxruntime-web/dist/ort.wasm.min.mjs"))).default; ort.env.wasm.numThreads = 1; ort.env.logLevel = "error";
const { PNG } = createRequire(path.resolve(process.env.PNGJS_FROM || "package.json"))("pngjs");
const sig = (s) => { const w = s && E.chordFromWritten(s); if (w && w.noChord) return "NC"; const p = w && w.parsed; return p ? p.rootPc + "|" + (p.bassPc ?? "") + "|" + p.formula.tones.map((t) => t.semi).sort((a, b) => a - b).join(",") : null; };
const unread = [...new Set(labels.filter((t) => t.label && !sig(t.label)).map((t) => t.label))];
if (unread.length) console.log("not scored, the chord grammar can't read the label:", unread.join(" "));
const byPage = {}; for (const t of labels) if (!t.label || sig(t.label)) (byPage[t.page] ||= []).push(t);
const imgs = Object.keys(byPage).sort().map((f) => { const p = PNG.sync.read(fs.readFileSync(path.join(dir, f))), g = new Uint8Array(p.width * p.height); for (let i = 0; i < g.length; i++) g[i] = p.data[4 * i]; return [f, { data: g, width: p.width, height: p.height }]; });
for (const m of models.split(",")) {
  const sess = await ort.InferenceSession.create(new Uint8Array(fs.readFileSync(m))), run = async (data, width) => { const o = (await sess.run({ image: new ort.Tensor("float32", data, [1, 1, 32, width]) })).logits; return { logits: o.data, frames: o.dims[1], classes: o.dims[2] }; };
  let n = 0, right = 0, reads = 0, extras = 0; const books = {}, bad = [];
  for (const [f, img] of imgs) {
    const r = await E.readChordPage(img, run, { firstBar: 1 }), b = (books[f.split("-")[0]] ||= [0, 0]);
    for (const t of byPage[f]) {
      const i = r.layout.tokens.findIndex((k) => [k.x0, k.y0, k.x1, k.y1].every((v, j) => Math.abs(v - t.box[j]) <= 2)), rd = i < 0 ? null : r.reads[i], got = rd ? sig(rd.raw) || rd.name : null;
      if (got) reads++;
      if (!t.label) { if (got) { extras++; bad.push("∅→" + rd.raw); } continue; }
      n++; b[0]++; if (got === sig(t.label)) { right++; b[1]++; } else bad.push(t.label + "→" + (rd ? rd.raw : "∅"));
    }
  }
  console.log(`${path.basename(m).padEnd(24)} ${split}: ${imgs.length} pages · right ${(100 * right / n).toFixed(1)}% (${right}/${n}) · precision ${(100 * right / reads).toFixed(1)}% · extras ${extras} · ${Object.entries(books).map(([k, [a, c]]) => `${k} ${c}/${a}`).join(" ")}`);
  if (showBad) console.log("   " + bad.join(" · "));
}
