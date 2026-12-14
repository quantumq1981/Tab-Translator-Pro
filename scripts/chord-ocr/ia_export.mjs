// node ia_export.mjs <words.json> <model.onnx> <pagesDir> <outDir> [pageFrom pageTo]   (env ORT_WEB, PNGJS_FROM as bench_page.mjs)
// A SCANNED book with a noisy machine-OCR text layer (ia_words.py): every box Scan's page reader finds is cut at
// native resolution (the app's padding, as export_pop.mjs) and sorted by how far the reader and the text layer agree.
//   tier "agree" — the box covers exactly one text-layer word that reads as a chord, and the reader read the same chord
//                  (same normalised name). Label = the text-layer word (as printed). Safe to train on.
//   tier "alt"   — same, but the text-layer chord is only among the reader's alternatives. Probably right; check a
//                  contact sheet before training.
//   tier "text"  — the text layer has a chord there, the reader read something else / nothing. Needs a person.
//   tier "neg"   — the box covers only text-layer words that are NOT chords (lyrics, titles) and the reader read no
//                  chord. Label "" (not a chord).
// Boxes over two text-layer chords, or over nothing in the text layer, are left out (the OCR layer misses many chords,
// so "nothing there" does not mean "not a chord"). Writes <outDir>/index.json: [{crop, label, tier, read, text, page}].
import fs from "node:fs"; import path from "node:path"; import { createRequire } from "node:module";
const TTP = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const { loadEngine } = await import(TTP + "/tests/bench/lib.mjs");
const [wordsF, model, dir, out, from, to] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const ort = (await import(path.resolve(process.env.ORT_WEB || "node_modules/onnxruntime-web/dist/ort.wasm.min.mjs"))).default;
ort.env.wasm.numThreads = 1; ort.env.logLevel = "error";
const { PNG } = createRequire(path.resolve(process.env.PNGJS_FROM || "package.json"))("pngjs");
const E = await loadEngine();
const sess = await ort.InferenceSession.create(new Uint8Array(fs.readFileSync(model)));
const run = async (data, width) => { const o = (await sess.run({ image: new ort.Tensor("float32", data, [1, 1, 32, width]) })).logits; return { logits: o.data, frames: o.dims[1], classes: o.dims[2] }; };

const words = JSON.parse(fs.readFileSync(wordsF, "utf8"));
const byPage = {};
for (const w of words) {
  const t = w.text.replace(/^[(\[]+|[)\],.;:]+$/g, "");            // OCR keeps brackets / punctuation on the word
  const c = /^[A-G]/.test(t) ? E.chordFromWritten(t) : null;
  // a lone "A" is far more often the lyric word than an A chord, so a one-letter word counts only for B–G
  const ok = c && !c.noChord && (t.length > 1 || /^[B-G]$/.test(t));
  // a word that reads as a chord but isn't trusted (the lone "A") is ambiguous: neither a label nor a negative
  (byPage[w.page] ||= []).push({ ...w, chord: ok ? c : null, ambiguous: !!c && !ok, clean: t });
}
const ov = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
const area = (a) => Math.max(1, (a[2] - a[0]) * (a[3] - a[1]));
const pn = (f) => +f.slice(2, 5);
const indexF = path.join(out, "index.json"), doneF = path.join(out, "done.json");   // crops | pages finished (resume)
const index = fs.existsSync(indexF) ? JSON.parse(fs.readFileSync(indexF, "utf8")) : [];
const done = new Set(fs.existsSync(doneF) ? JSON.parse(fs.readFileSync(doneF, "utf8")) : []);
const count = {}; for (const r of index) count[r.tier] = (count[r.tier] || 0) + 1;
for (const file of fs.readdirSync(dir).filter((f) => /^p-\d+\.png$/.test(f)).sort()) {
  if (done.has(file) || (from && pn(file) < +from) || (to && pn(file) > +to)) continue;
  const png = PNG.sync.read(fs.readFileSync(path.join(dir, file))), ch = png.data.length / (png.width * png.height), g = new Uint8Array(png.width * png.height);
  for (let i = 0; i < g.length; i++) g[i] = ch >= 3 ? Math.round(0.299 * png.data[ch * i] + 0.587 * png.data[ch * i + 1] + 0.114 * png.data[ch * i + 2]) : png.data[ch * i];
  const img = { data: g, width: png.width, height: png.height };
  let L, reads; try { ({ layout: L, reads } = await E.readChordPage(img, run, { firstBar: 1 })); } catch (e) { done.add(file); fs.writeFileSync(doneF, JSON.stringify([...done])); continue; }
  const ws = byPage[file] || [];
  L.tokens.forEach((t, i) => {
    const tb = [t.x0, t.y0, t.x1, t.y1];
    const hit = ws.filter((w) => ov(tb, w.box) > 0.4 * Math.min(area(tb), area(w.box)));
    const chords = hit.filter((w) => w.chord), r = reads[i];
    let tier, label;
    if (chords.length === 1 && hit.length <= 2) {
      const want = chords[0].chord.name;
      if (r && r.name === want) tier = "agree";
      else if (r && (r.alternatives || []).includes(want)) tier = "alt";
      else tier = "text";
      label = chords[0].clean;
    } else if (chords.length === 0 && hit.length && !hit.some((w) => w.ambiguous) && !r) { tier = "neg"; label = ""; }
    else return;
    count[tier] = (count[tier] || 0) + 1;
    const bh = t.y1 - t.y0 + 1, pad = Math.max(2, Math.round(bh * 0.3));
    const x0 = Math.max(0, t.x0 - pad), y0 = Math.max(0, t.y0 - pad), x1 = Math.min(img.width - 1, t.x1 + pad), y1 = Math.min(img.height - 1, t.y1 + pad);
    const w = x1 - x0 + 1, h = y1 - y0 + 1, o = new PNG({ width: w, height: h }), buf = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) { const v = g[(y0 + y) * img.width + x0 + xx], q = 4 * (y * w + xx); buf[q] = buf[q + 1] = buf[q + 2] = v; buf[q + 3] = 255; }
    o.data = buf;
    const name = `${file.slice(0, -4)}_${String(i).padStart(3, "0")}.png`;
    fs.writeFileSync(path.join(out, name), PNG.sync.write(o));
    index.push({ crop: name, label, tier, read: r ? r.name : "", text: hit.map((x) => x.text).join(" "), page: file });
  });
  done.add(file);
  fs.writeFileSync(indexF, JSON.stringify(index));                   // after every page: a killed run resumes
  fs.writeFileSync(doneF, JSON.stringify([...done]));
  process.stderr.write(file.slice(2, 5) + " ");
}
console.error("\n" + JSON.stringify(count));
