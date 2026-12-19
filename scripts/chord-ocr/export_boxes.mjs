// Every chord-sized box the page layout finds, cut as the app's reader sees it (30 % padding), for labelling by eye
// and for training. Two modes:
//   node export_boxes.mjs draft <model.onnx> <pagesDir> <outDir> <p-001.png,p-002.png,…>
//       every box engine.chordPageLayout finds (before readChordPage's row filter) → <outDir>/draft.json
//       [{crop, page, box, staff, row, raw, draft, prob}]: the reader's reading as a DRAFT label, to check on contact sheets
//   node export_boxes.mjs labels <labels.json> <pagesDir> <outDir>
//       the boxes of a checked label file (truth/real-pop-vol1-batch2-crops.json: {train:[{page, box, label}], val:[…]})
//       → <outDir>/train.json and <outDir>/val.json ([{crop, label}], what finetune_real.py reads)
// env ORT_WEB (onnxruntime-web 1.23.2 ort.wasm.min.mjs), PNGJS_FROM (a package.json next to pngjs).
// The pages and crops are copies of published books: they stay out of the repo.
import fs from "node:fs"; import path from "node:path"; import { createRequire } from "node:module";
const TTP = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const { loadEngine } = await import(TTP + "/tests/bench/lib.mjs");
const [mode, src, dir, out, list] = process.argv.slice(2);
if (mode !== "draft" && mode !== "labels") { console.error("usage: export_boxes.mjs draft|labels …"); process.exit(2); }
fs.mkdirSync(out, { recursive: true });
const { PNG } = createRequire(path.resolve(process.env.PNGJS_FROM || "package.json"))("pngjs");
const E = await loadEngine();

const pages = new Map();
const page = (file) => {
  if (pages.has(file)) return pages.get(file);
  const png = PNG.sync.read(fs.readFileSync(path.join(dir, file))), ch = png.data.length / (png.width * png.height), g = new Uint8Array(png.width * png.height);
  for (let i = 0; i < g.length; i++) g[i] = ch >= 3 ? Math.round(0.299 * png.data[ch * i] + 0.587 * png.data[ch * i + 1] + 0.114 * png.data[ch * i + 2]) : png.data[ch * i];
  const img = { data: g, width: png.width, height: png.height };
  pages.clear(); pages.set(file, img); return img;
};
const cut = (img, [bx0, by0, bx1, by1], name) => {
  const pad = Math.max(2, Math.round((by1 - by0 + 1) * 0.3));
  const x0 = Math.max(0, bx0 - pad), y0 = Math.max(0, by0 - pad), x1 = Math.min(img.width - 1, bx1 + pad), y1 = Math.min(img.height - 1, by1 + pad);
  const w = x1 - x0 + 1, h = y1 - y0 + 1, op = new PNG({ width: w, height: h }), buf = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = img.data[(y0 + y) * img.width + x0 + x], q = 4 * (y * w + x); buf[q] = buf[q + 1] = buf[q + 2] = v; buf[q + 3] = 255; }
  op.data = buf; fs.writeFileSync(path.join(out, name), PNG.sync.write(op));
};

if (mode === "draft") {
  const ort = (await import(path.resolve(process.env.ORT_WEB || "node_modules/onnxruntime-web/dist/ort.wasm.min.mjs"))).default;
  ort.env.wasm.numThreads = 1; ort.env.logLevel = "error";
  const sess = await ort.InferenceSession.create(new Uint8Array(fs.readFileSync(src)));
  const index = [];
  for (const file of list.split(",")) {
    const img = page(file), L = E.chordPageLayout(img);
    for (let i = 0; i < L.tokens.length; i++) {
      const t = L.tokens[i], inp = E.chordOcrInput(img, t);
      const o = (await sess.run({ image: new ort.Tensor("float32", inp.data, [1, 1, 32, inp.width]) })).logits;
      const r = E.chordOcrRead(o.data, o.dims[1], o.dims[2]);
      const name = `${file.slice(0, -4)}_${String(i).padStart(3, "0")}.png`, box = [t.x0, t.y0, t.x1, t.y1];
      cut(img, box, name);
      index.push({ crop: name, page: file, box, staff: t.staff, row: t.row, raw: r ? r.raw : "", draft: r ? r.name : "", prob: r ? +r.prob.toFixed(3) : 0 });
    }
    process.stderr.write(file + " ");
  }
  fs.writeFileSync(path.join(out, "draft.json"), JSON.stringify(index));
  console.error("\n" + index.length + " boxes");
} else {
  const lab = JSON.parse(fs.readFileSync(src, "utf8"));
  for (const split of ["train", "val"]) {
    const idx = (lab[split] || []).map((e, i) => {
      const name = `${split}_${e.page.slice(0, -4)}_${String(i).padStart(4, "0")}.png`;
      cut(page(e.page), e.box, name); return { crop: name, label: e.label };
    });
    fs.writeFileSync(path.join(out, split + ".json"), JSON.stringify(idx));
    console.error(`${split}: ${idx.length} crops`);
  }
}
