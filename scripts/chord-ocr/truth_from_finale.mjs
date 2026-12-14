// Hand-style truth from a DIGITAL Finale part in a jazz handwriting font (the owner's "Beginnings"-style PDFs):
// the chord names are in the PDF's text layer — root letter, quality and slash bass in the text font ("a" "Maj7",
// "b" "m7/e"), sharps / flats as separate glyphs in the music font beside them. This joins them by position,
// renders each page exactly as bench_page.mjs expects (1500 px wide, grey) and places every chord on its staff and
// bar with the engine's own layout of that render. Output: a truth JSON (bench_page format) + the page PNGs.
//   node truth_from_finale.mjs <part.pdf> <out dir> <truth.json> "<source note>"
// Always look at the pages and spot-check the result: a chord whose glyphs don't join is reported, not guessed.
import fs from "node:fs"; import path from "node:path"; import { execFileSync } from "node:child_process"; import { createRequire } from "node:module";
import { loadEngine } from "../../tests/bench/lib.mjs";
const req = createRequire(path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../tests/package.json"));
const pdfjs = req("pdfjs-dist/legacy/build/pdf.js");
const { PNG } = createRequire(path.resolve(process.env.PNGJS_FROM || "package.json"))("pngjs");
const E = await loadEngine();
const [pdfF, outDir, truthF, note] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(pdfF)), disableFontFace: true }).promise;
const pages = {}, problems = [];
for (let pn = 1; pn <= doc.numPages; pn++) {
  const base = path.join(outDir, `p-${pn}`);
  execFileSync("pdftoppm", ["-gray", "-f", String(pn), "-l", String(pn), "-scale-to-x", "1500", "-scale-to-y", "-1", "-singlefile", "-png", pdfF, base]);
  const png = PNG.sync.read(fs.readFileSync(base + ".png")), ch = png.data.length / (png.width * png.height), g = new Uint8Array(png.width * png.height);
  for (let i = 0; i < g.length; i++) g[i] = png.data[ch * i];
  const L = E.chordPageLayout({ data: g, width: png.width, height: png.height });
  const pg = await doc.getPage(pn), vp = pg.getViewport({ scale: 1 }), s = png.width / vp.width;
  const tc = await pg.getTextContent();
  const items = tc.items.filter((it) => it.str.trim()).map((it) => {
    const size = Math.hypot(it.transform[2], it.transform[3]) * s;
    return { str: it.str.trim(), font: it.fontName, x0: it.transform[4] * s, x1: (it.transform[4] + it.width) * s, y: (vp.height - it.transform[5]) * s, size };
  });
  // the chord font: the one whose items include lone root letters a–g and chord qualities
  const score = {}; for (const it of items) if (/^[a-g]$/.test(it.str) || /^(Maj7|m7|m9|m|7|9|13|sus4?)$/.test(it.str)) score[it.font] = (score[it.font] || 0) + 1;
  const cf = Object.entries(score).sort((a, b) => b[1] - a[1])[0]?.[0];
  const cfItems = items.filter((it) => it.font === cf), acc = items.filter((it) => it.font !== cf && /^[#b]$/.test(it.str));
  // roots first (a lone a–g), then every other chord-font item joins the root on its line just to its left
  // (the quality is smaller and raised, so it can't be read in plain top-to-bottom order)
  const words = cfItems.filter((it) => /^[a-g]$/.test(it.str)).map((it) => ({ parts: [it], x0: it.x0, x1: it.x1, y: it.y, size: it.size }));
  for (const it of cfItems.filter((it) => !/^[a-g]$/.test(it.str)).sort((p, q) => p.x0 - q.x0)) {
    const w = words.filter((w) => Math.abs(w.y - it.y) < 0.5 * w.size && it.x0 >= w.x0 && it.x0 - w.x1 < 0.8 * w.size).sort((p, q) => q.x0 - p.x0)[0];
    if (w) { w.parts.push(it); w.x1 = Math.max(w.x1, it.x1); }
  }
  const found = [];
  for (const w of words) {
    // at most ONE accidental glyph right after the root, and one right after a slash-bass letter (a key signature's
    // sharps sit close by, so anything further away is not the chord's)
    const near = (x, used) => acc.filter((g) => !used.includes(g) && Math.abs(g.y - w.y) < 0.9 * w.size && g.x0 > x - 0.15 * w.size && g.x0 < x + 0.45 * w.size).sort((p, q) => p.x0 - q.x0)[0];
    const used = [], sym = (g) => (g.str === "b" ? "b" : "#");
    const root = w.parts[0], a1 = near(root.x1, used); if (a1) used.push(a1);
    let txt = root.str.toUpperCase() + (a1 ? sym(a1) : "");
    for (const part of w.parts.slice(1)) {
      const m = part.str.match(/^(.*?)\/([a-g])(.*)$/);
      if (m) { const a2 = near(part.x1, used); if (a2) used.push(a2); txt += m[1] + "/" + m[2].toUpperCase() + (a2 ? sym(a2) : "") + m[3]; }
      else {
        // an accidental drawn INSIDE the quality ("7(" "#" "9)"): put it at its place in the text, by x
        let str = part.str; const inside = acc.filter((g) => !used.includes(g) && Math.abs(g.y - w.y) < 0.9 * w.size && g.x0 > part.x0 && g.x0 < part.x1 + 0.3 * w.size);
        for (const g of inside.sort((p, q) => q.x0 - p.x0)) { const k = Math.min(str.length, Math.max(1, Math.round(((g.x0 - part.x0) / Math.max(1, part.x1 - part.x0)) * str.length))); str = str.slice(0, k) + sym(g) + str.slice(k); used.push(g); }
        txt += str;
      }
    }
    txt = txt.replace(/\s+/g, "");
    const parsed = E.chordFromWritten(txt);
    if (!parsed || !parsed.name) { problems.push(`p${pn} "${txt}"`); continue; }
    const cx = (w.x0 + w.x1) / 2, under = L.staves.filter((st) => st.a[0] > w.y && st.a[0] - w.y < 9 * st.s).sort((p, q) => p.a[0] - q.a[0])[0];
    if (!under) { problems.push(`p${pn} off-staff ${txt}`); continue; }
    // bars = the gaps between bar lines, a gap under 4 staff spaces is not a bar (a start-repeat after the key
    // signature); the chord belongs to the bar its text's left part sits in (Finale starts it just before the first note)
    const ed = under.edges.filter((e, i, a) => i === 0 || e - a[i - 1] >= 4 * under.s), ax = w.x0 + 0.6 * w.size;
    const bar = Math.max(1, ed.filter((e) => e <= ax).length);
    found.push({ st: L.staves.indexOf(under), x: cx, bar, name: parsed.name });
  }
  pages[`p-${pn}.png`] = { ys: L.staves.map((st) => Math.round(st.a[0])), systems: L.staves.map((_, k) => found.filter((f) => f.st === k).sort((p, q) => p.x - q.x).map((f) => [f.bar, f.name])) };
}
fs.writeFileSync(truthF, JSON.stringify({ source: note, note: "systems: one list per staff, top to bottom; [bar within the system (1-based), chord]. Built by scripts/chord-ocr/truth_from_finale.mjs from the PDF's text layer (chord font + accidental glyphs), placed with chordPageLayout on the 1500-px grey render (pdftoppm -gray -scale-to-x 1500 -scale-to-y -1), then checked by eye.", pages }, null, 1));
const n = Object.values(pages).reduce((a, p) => a + p.systems.flat().length, 0);
console.log(`${path.basename(pdfF)}: ${doc.numPages} pages, ${n} chords${problems.length ? " · not placed: " + problems.join(", ") : ""}`);
