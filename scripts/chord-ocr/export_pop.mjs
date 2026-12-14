// node export_pop.mjs <chords.json> <model.onnx> <pagesDir> <outDir>   (env ORT_WEB, PNGJS_FROM as bench_page.mjs)
// A book whose chord names are TEXT in its PDF (pop_truth.py writes chords.json + the 1500-px pages): every box the
// page reader finds is cut at native resolution (the app's padding) and labelled with the one text-layer chord it
// covers — by position, no guessing. A box over two chords, or over a chord pop_truth.py couldn't decode, is left
// out; a box over no chord is kept with label "" (index.json; finetune_real.py skips it unless asked).
import fs from "node:fs"; import path from "node:path"; import { createRequire } from "node:module";
const TTP = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const { loadEngine } = await import(TTP + "/tests/bench/lib.mjs");
const [truthF, model, dir, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const ort = (await import(path.resolve(process.env.ORT_WEB || "node_modules/onnxruntime-web/dist/ort.wasm.min.mjs"))).default;
ort.env.wasm.numThreads = 1; ort.env.logLevel = "error";
const { PNG } = createRequire(path.resolve(process.env.PNGJS_FROM || "package.json"))("pngjs");
const E = await loadEngine();
const sess = await ort.InferenceSession.create(new Uint8Array(fs.readFileSync(model)));
const run = async (data, width) => { const o = (await sess.run({ image: new ort.Tensor("float32", data, [1, 1, 32, width]) })).logits; return { logits: o.data, frames: o.dims[1], classes: o.dims[2] }; };

const chords = JSON.parse(fs.readFileSync(truthF, "utf8"));
const byPage = {}; for (const c of chords) (byPage[c.page] ||= []).push(c);
const index = []; let pos = 0, neg = 0, amb = 0;
const ov = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
const area = (a) => Math.max(1, (a[2] - a[0]) * (a[3] - a[1]));
const pages = Object.keys(byPage).sort();
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".png")).sort()) {
  const png = PNG.sync.read(fs.readFileSync(path.join(dir, file))), ch = png.data.length / (png.width * png.height), g = new Uint8Array(png.width * png.height);
  for (let i = 0; i < g.length; i++) g[i] = ch >= 3 ? Math.round(0.299 * png.data[ch * i] + 0.587 * png.data[ch * i + 1] + 0.114 * png.data[ch * i + 2]) : png.data[ch * i];
  const img = { data: g, width: png.width, height: png.height };
  let L, reads; try { ({ layout: L, reads } = await E.readChordPage(img, run, { firstBar: 1 })); } catch (e) { continue; }
  const cs = byPage[file] || [];
  L.tokens.forEach((t, i) => {
    const tb = [t.x0, t.y0, t.x1, t.y1], hit = cs.filter((c) => ov(tb, c.box) > 0.3 * Math.min(area(tb), area(c.box)));
    let label;
    if (hit.length === 0) { label = ""; neg++; }
    else if (hit.length === 1 && hit[0].label && ov(tb, hit[0].box) > 0.5 * area(tb)) { label = hit[0].label; pos++; }
    else { amb++; return; }
    const bh = t.y1 - t.y0 + 1, pad = Math.max(2, Math.round(bh * 0.3));
    const x0 = Math.max(0, t.x0 - pad), y0 = Math.max(0, t.y0 - pad), x1 = Math.min(img.width - 1, t.x1 + pad), y1 = Math.min(img.height - 1, t.y1 + pad);
    const w = x1 - x0 + 1, h = y1 - y0 + 1, o = new PNG({ width: w, height: h });
    const buf = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) { const v = g[(y0 + y) * img.width + x0 + xx], q = 4 * (y * w + xx); buf[q] = buf[q + 1] = buf[q + 2] = v; buf[q + 3] = 255; }
    o.data = buf;
    const name = `${file.slice(0, -4)}_${String(i).padStart(3, "0")}.png`;
    fs.writeFileSync(path.join(out, name), PNG.sync.write(o));
    index.push({ crop: name, label, read: reads[i] ? reads[i].name : "", page: file });
  });
  process.stderr.write(file.slice(2, 5) + " ");
}
fs.writeFileSync(path.join(out, "index.json"), JSON.stringify(index, null, 0));
console.error(`\n${pos} labelled, ${neg} with no chord, ${amb} ambiguous`);
