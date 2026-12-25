// node bench_boxes.mjs <chords.json> <pagesDir> <model.onnx>[,more] [--split dev|test] [--jobs 4] [--every n]
//   (env ORT_WEB, PNGJS_FROM as bench_page.mjs)
// The page reader against a book whose chords are TEXT in its PDF (pop_truth.py / inkpen_truth.py: name + box, exact).
//   --hand <hand.onnx>: also a row "Auto + <model>" = Scan's Auto on one page at a time (chordReaderAuto: <model> reads first)
// Per model: chord right = the printed chords read as the same chord (root, bass, tone set) in the box that covers them;
// precision = of the chords read, how many are right. "found" = a box was cut on the chord at all (the layout's share).
// Split: blocks of 8 pages, every 5th block = test (2 = validation); a book's songs run in order, so only a song that
// crosses a block edge could sit on both sides — the page on each side of an edge is left out of both (edgePage).
import fs from "node:fs"; import path from "node:path"; import { createRequire } from "node:module"; import { spawn } from "node:child_process";
export const blockOf = (p) => Math.floor((p - 1) / 8), splitOfPage = (p) => ({ 1: "test", 2: "val" }[blockOf(p) % 5] || "train");
export const edgePage = (p) => splitOfPage(p - 1) !== splitOfPage(p) || splitOfPage(p + 1) !== splitOfPage(p);
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i < 0 ? d : process.argv[i + 1]; };
if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const [truthF, dir, models] = process.argv.slice(2), hand = arg("hand", ""), rows = models.split(",").flatMap((m) => (hand ? [m, "Auto + " + m] : [m])), split = arg("split", "train"), jobs = +arg("jobs", 4), every = +arg("every", 1);
  const byPage = {}; for (const c of JSON.parse(fs.readFileSync(truthF, "utf8"))) (byPage[c.page] ||= []).push(c);
  const pages = Object.keys(byPage).sort().filter((f) => { const p = +f.match(/\d+/)[0]; return splitOfPage(p) === split && !edgePage(p); }).filter((_, i) => i % every === 0);
  if (arg("worker") === undefined) {
    const outs = await Promise.all(Array.from({ length: jobs }, (_, j) => new Promise((ok, no) => { let s = ""; const c = spawn(process.execPath, [process.argv[1], ...process.argv.slice(2), "--worker", String(j)], { stdio: ["ignore", "pipe", "inherit"] }); c.stdout.on("data", (d) => (s += d)); c.on("exit", (e) => (e ? no(new Error("worker failed")) : ok(JSON.parse(s)))); })));
    for (const m of rows) {
      const t = { n: 0, found: 0, right: 0, reads: 0, bad: {} };
      for (const o of outs) { const r = o[m]; for (const k of ["n", "found", "right", "reads"]) t[k] += r[k]; for (const b in r.bad) t.bad[b] = (t.bad[b] || 0) + r.bad[b]; }
      console.log(`${((m.startsWith("Auto + ") ? "Auto + " : "") + path.basename(m)).padEnd(24)} ${split}: ${pages.length} pages, ${t.n} chords · found ${(100 * t.found / t.n).toFixed(1)}% · right ${(100 * t.right / t.n).toFixed(1)}% · precision ${(100 * t.right / t.reads).toFixed(1)}%`);
      console.log("   " + Object.entries(t.bad).sort((a, b) => b[1] - a[1]).slice(0, +arg("bad", 14)).map(([k, v]) => `${k} ×${v}`).join(" · "));
    }
  } else {
    const { loadEngine } = await import("../../tests/bench/lib.mjs"), own = path.join(dir, `.w${arg("worker")}.tsx`);
    fs.copyFileSync(process.env.ENGINE || new URL("../../engine.tsx", import.meta.url), own); const E = await loadEngine(own); fs.unlinkSync(own); fs.unlinkSync(new URL(`../../tests/bench/.engine-.w${arg("worker")}.mjs`, import.meta.url));
    const ort = (await import(path.resolve(process.env.ORT_WEB || "node_modules/onnxruntime-web/dist/ort.wasm.min.mjs"))).default; ort.env.wasm.numThreads = 1; ort.env.logLevel = "error";
    const { PNG } = createRequire(path.resolve(process.env.PNGJS_FROM || "package.json"))("pngjs"), res = {};
    const ov = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1])), area = (a) => Math.max(1, (a[2] - a[0]) * (a[3] - a[1]));
    const sig = (w) => { const p = w && w.parsed; return p ? p.rootPc + "|" + (p.bassPc ?? "") + "|" + p.formula.tones.map((t) => t.semi).sort((a, b) => a - b).join(",") : null; };
    const mine = pages.filter((_, i) => i % jobs === +arg("worker")), imgs = mine.map((f) => { const p = PNG.sync.read(fs.readFileSync(path.join(dir, f))), g = new Uint8Array(p.width * p.height); for (let i = 0; i < g.length; i++) g[i] = p.data[4 * i]; return { data: g, width: p.width, height: p.height }; });
    const kept = {};   // page readings of the hand-copied reader and of the model being scored, for the Auto row
    for (const m of [...(hand ? [hand] : []), ...rows.filter((r) => r !== hand || !hand)]) {
      const auto = m.startsWith("Auto + "), sess = auto ? null : await ort.InferenceSession.create(new Uint8Array(fs.readFileSync(m))), t = (res[m] = { n: 0, found: 0, right: 0, reads: 0, bad: {} }), mineR = [];
      const run = async (data, width) => { const o = (await sess.run({ image: new ort.Tensor("float32", data, [1, 1, 32, width]) })).logits; return { logits: o.data, frames: o.dims[1], classes: o.dims[2] }; };
      for (let k = 0; k < mine.length; k++) {
        let r; if (auto) r = E.chordReaderAuto([kept.model[k]], [kept.hand[k]]).style === "hand" ? kept.hand[k] : kept.model[k];
        else try { r = await E.readChordPage(imgs[k], run, { firstBar: 1 }); } catch { r = { layout: { tokens: [] }, reads: [] }; }
        mineR.push(r);
        const T = r.layout.tokens.map((x) => [x.x0, x.y0, x.x1, x.y1]), cs = byPage[mine[k]].filter((c) => c.label && sig(E.chordFromWritten(c.label))), skip = byPage[mine[k]].filter((c) => !cs.includes(c));
        t.reads += r.reads.filter((x, i) => x && !skip.some((c) => ov(T[i], c.box) > 0.3 * area(T[i]))).length;
        const used = new Set();   // one box answers for ONE printed chord: two chords merged into a box = one missed
        for (const c of cs) {
          t.n++; const i = T.map((b, j) => [ov(b, c.box), j]).filter(([v, j]) => !used.has(j) && v >= 0.3 * Math.min(area(c.box), area(T[j])) && v > 0).sort((a, b) => b[0] - a[0])[0];
          if (!i) { t.bad[c.label + "→(no box)"] = (t.bad[c.label + "→(no box)"] || 0) + 1; continue; }
          used.add(i[1]); t.found++; const rd = r.reads[i[1]];
          if (rd && sig(rd) === sig(E.chordFromWritten(c.label))) t.right++; else { const b = c.label + "→" + (rd ? rd.raw || rd.name : "∅"); t.bad[b] = (t.bad[b] || 0) + 1; }
        }
      }
      if (m === hand) kept.hand = mineR; if (!auto) kept.model = mineR;
    }
    process.stdout.write(JSON.stringify(res));
  }
}
