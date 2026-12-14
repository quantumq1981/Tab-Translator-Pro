// node export_real.mjs <truth.json> <model.onnx> <pagesDir> <outDir>
// Every chord box the page reader finds on the truth pages, cut at native resolution (the app's padding),
// paired with its hand-read name by aligning each system's boxes (x order) to the truth list (order):
// a pair needs a similar reading (normalised names, edit distance) — boxes that pair with nothing are kept
// as unlabelled ("?") so a contact sheet shows what was left out.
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
const truth = JSON.parse(fs.readFileSync(truthF, "utf8"));
const norm = (s) => { const c = E.chordFromWritten(s); return c ? c.name : s; };
const lev = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
const sim = (a, b) => (a && b ? 1 - lev(a, b) / Math.max(a.length, b.length) : 0);
const index = []; let paired = 0, total = 0;
for (const [file, tp] of Object.entries(truth.pages)) {
  const png = PNG.sync.read(fs.readFileSync(path.join(dir, file))), ch = png.data.length / (png.width * png.height), g = new Uint8Array(png.width * png.height);
  for (let i = 0; i < g.length; i++) g[i] = ch >= 3 ? Math.round(0.299 * png.data[ch * i] + 0.587 * png.data[ch * i + 1] + 0.114 * png.data[ch * i + 2]) : png.data[ch * i];
  const img = { data: g, width: png.width, height: png.height };
  const { layout: L, reads } = await E.readChordPage(img, run, { firstBar: 1 });
  const bySys = tp.systems.map(() => []);
  L.tokens.forEach((t, i) => { const st = L.staves[t.staff], k = tp.ys.findIndex((y) => Math.abs(y - st.a[0]) < 30); if (k >= 0) bySys[k].push({ t, r: reads[i] }); });
  tp.systems.forEach((want, k) => {
    const got = bySys[k].sort((a, b) => a.t.x0 - b.t.x0), W = want.map((w) => norm(w[1])), G = got.map((x) => (x.r ? x.r.name : ""));
    total += want.length;
    // Needleman-Wunsch, gaps free, a pair scores sim − 0.34 (so only similar readings pair)
    const n = G.length, m = W.length, S = Array.from({ length: n + 1 }, () => new Float64Array(m + 1)), B = Array.from({ length: n + 1 }, () => new Int8Array(m + 1));
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
      const p = S[i - 1][j - 1] + sim(G[i - 1], W[j - 1]) - 0.34;
      if (p >= S[i - 1][j] && p >= S[i][j - 1] && sim(G[i - 1], W[j - 1]) > 0.34) { S[i][j] = p; B[i][j] = 0; } else if (S[i - 1][j] >= S[i][j - 1]) { S[i][j] = S[i - 1][j]; B[i][j] = 1; } else { S[i][j] = S[i][j - 1]; B[i][j] = 2; }
    }
    const lab = new Array(n).fill(null);
    for (let i = n, j = m; i > 0 && j > 0;) { if (B[i][j] === 0) { lab[i - 1] = want[j - 1][1]; i--; j--; } else if (B[i][j] === 1) i--; else j--; }
    got.forEach((x, i) => {
      const t = x.t, bh = t.y1 - t.y0 + 1, pad = Math.max(2, Math.round(bh * 0.3));
      const x0 = Math.max(0, t.x0 - pad), y0 = Math.max(0, t.y0 - pad), x1 = Math.min(img.width - 1, t.x1 + pad), y1 = Math.min(img.height - 1, t.y1 + pad);
      const w = x1 - x0 + 1, h = y1 - y0 + 1, o = new PNG({ width: w, height: h, colorType: 0, inputColorType: 0, bitDepth: 8 });
      const buf = Buffer.alloc(w * h * 4);
      for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) { const v = g[(y0 + y) * img.width + x0 + xx], q = 4 * (y * w + xx); buf[q] = buf[q + 1] = buf[q + 2] = v; buf[q + 3] = 255; }
      o.data = buf;
      const name = `${file.slice(0, -4)}_s${k}_${String(i).padStart(2, "0")}.png`;
      fs.writeFileSync(path.join(out, name), PNG.sync.write(o, { colorType: 0 }));
      if (lab[i]) paired++;
      index.push({ crop: name, label: lab[i] || "?", read: G[i], page: file, sys: k });
    });
  });
  process.stderr.write(file + " ");
}
fs.writeFileSync(path.join(out, "index.json"), JSON.stringify(index, null, 0));
console.error(`\n${index.length} boxes, ${paired} paired of ${total} truth chords`);
