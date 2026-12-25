/* REAL recordings against the band's own charts: how well the audio-chord decoder reads a real record.
 *
 *   node bench/realpairs.mjs --dir <private folder> --links                 (step 1: place every chart on its recording)
 *   node bench/realpairs.mjs --dir <private folder> --split dev|test        (step 2: score the decoder)
 *     [--variants v1,full,chart] [--gate 0.6,0.06] [--jobs 4] [--per 1]
 *
 * The folder holds audio/ and charts/ (the file names are in realpairs.json). It is the owner's private copy of
 * commercial recordings and arrangements: NEVER commit it, nor its caches. Only the names and the scores are in the repo.
 *
 * Truth = the chords printed on the chart (its PDF text layer, read as the Scan panel reads it), placed in time by the
 * score ↔ recording link and moved to the recording's key. Names are reduced to the Pro ("chart") vocabulary, so this is
 * vocabulary-level truth. Read the numbers with these limits:
 *  - the truth is only as right as the chart (a band's arrangement, not a transcription of the record) and the link;
 *  - the link matches chroma, and the decoder reads the same chroma: songs whose chroma is hard fail the gate and are
 *    left out, so the scores are those of the readable part of the collection;
 *  - only the stretch of the recording the link covers is scored.
 * The gate (match, margin over the best wrong key) is applied to link numbers alone, before any decoder score is read.
 * Split by song (songSplits). Audio decoded with ffmpeg. */
import fs from "node:fs"; import path from "node:path"; import { execFileSync, spawn } from "node:child_process"; import { createRequire } from "node:module";
import * as L from "./lib.mjs";
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i < 0 ? d : process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : true; };
const DIR = arg("dir"); if (!DIR) { console.error("--dir <folder with audio/ and charts/> is required"); process.exit(2); }
const PAIRS = JSON.parse(fs.readFileSync(path.join(L.here, "realpairs.json"), "utf8"));
const SPLIT = L.songSplits(PAIRS.map((p) => p.song)), CACHE = path.join(DIR, "cache"); fs.mkdirSync(CACHE, { recursive: true });
const [GM, GD] = String(arg("gate", "0.6,0.06")).split(",").map(Number);
const VARIANTS = { v1: { engine: "v1" }, full: {}, chart: { vocabulary: "chart" }, chartOld: { vocabulary: "chart", fullRecord: false }, basic: { vocabulary: "basic" },
  net: { vocabulary: "chart" }, splitNet: { vocabulary: "chart" },                       // with the chord network's evidence (models/chord-net), as the app reads it
  split: { vocabulary: "chart" }, splitOld: { vocabulary: "chart", fullRecord: false } };   // the Full band chart of the separated record (stems/<i>-<role>.f32, split-file.mjs)
const names = String(arg("variants", "v1,full,chart")).split(",");
const linkFile = (i) => path.join(CACHE, `link-${i}.json`), decFile = (i, v) => path.join(CACHE, `dec-${v}-${i}.json`), stemFile = (i, r) => path.join(DIR, "stems", `${i}-${r}.f32`);

if (arg("worker") !== undefined) {
  const [k, n] = String(arg("worker")).split("/").map(Number), own = path.join(CACHE, `w${k}.tsx`);   // loadEngine writes one file per source name: a copy per worker, or they race
  fs.copyFileSync(path.join(L.repo, "engine.tsx"), own); const E = await L.loadEngine(own); fs.unlinkSync(path.join(L.here, `.engine-w${k}.mjs`)); fs.unlinkSync(own);
  const pdfjs = createRequire(path.join(L.here, "../package.json"))("pdfjs-dist/legacy/build/pdf.js");
  const pcmOf = (f) => { const raw = execFileSync("ffmpeg", ["-v", "error", "-i", f, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], { maxBuffer: 1 << 30 }); return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)); };
  const readChart = async (f) => {
    const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(f)), verbosity: 0 }).promise, vecs = [];
    for (let p = 1; p <= doc.numPages; p++) { const g = await doc.getPage(p); vecs.push(E.pdfPageVectors(await g.getTextContent(), g.getViewport({ scale: 1 }), await g.getOperatorList(), pdfjs.OPS)); }
    const r = E.pdfChordPages(vecs); if (!r.ok) return null;
    return { score: E.chordPageScore(r.pages, { title: r.title, tempo: r.tempo }), tempo: r.tempo, chords: r.pages.reduce((a, p) => a + p.reads.filter(Boolean).length, 0) };
  };
  const vocabName = (sym) => {                                          // a written chord → its Pro-vocabulary name
    if (!sym || sym === "—") return null;
    const w = E.chordFromWritten(sym); if (!w || !w.parsed) return null;
    const p = w.parsed, pcs = [...new Set([...p.formula.tones.map((t) => (p.rootPc + t.semi) % 12), ...(p.bassPc != null ? [p.bassPc] : [])])].sort((a, b) => a - b);
    const r = E.recognise(pcs, E.makeMask(pcs), p.bassPc != null ? p.bassPc : p.rootPc, { vocabulary: "chart" });
    return r && r.best ? L.relabelForVocabulary(E, E.NOTE_SHARP[r.best.root] + r.best.quality.suffix + (r.isSlash ? "/" + E.NOTE_SHARP[p.bassPc != null ? p.bassPc : p.rootPc] : ""), "chart") : null;
  };
  for (let i = k; i < PAIRS.length; i += n) {
    const P = PAIRS[i], needLink = !fs.existsSync(linkFile(i)), need = arg("links") ? [] : names.filter((v) => !fs.existsSync(decFile(i, v)) && (!v.startsWith("split") || fs.existsSync(stemFile(i, "vocals"))));
    if (!needLink && !need.length) continue;
    const pcm = pcmOf(path.join(DIR, "audio", P.audio)), fr = E.nnlsChromagram(pcm, 16000, {});
    if (needLink) {
      let best = null;                                                  // the part that names the most chords — chosen without the audio
      for (const c of P.charts) { const r = await readChart(path.join(DIR, "charts", c)); if (r && (!best || r.chords > best.chords)) best = { ...r, file: c }; }
      let out = { ok: false, reason: "no chords in the chart" };
      if (best && best.chords) {
        const lk = E.linkScoreToAudio(pcm, 16000, [{ score: best.score, name: "chart", drum: false }], { tempo: best.tempo || undefined, _frames: fr });
        const ev = lk.ok ? E.sheetChordsOnLink(lk, best.score, {}) : [], bt = E.detectBeats(pcm, 16000), fit = E.fitTempo(bt.beats || []);
        out = { ok: !!lk.ok, reason: lk.reason, chart: best.file, chords: best.chords, chartTempo: best.tempo || null, len: pcm.length / 16000, match: lk.confidence, other: lk.runnerUp && lk.runnerUp.confidence, transpose: lk.transpose, tempo: lk.tempo, cov: lk.coverage, residual: fit && fit.residual,
          // a bar that starts without a new chord goes on with the one before it: the truth has no gaps, and only a written N.C. is silence
          truth: ev.map((e, k) => ({ ...e, durSec: k + 1 < ev.length ? ev[k + 1].startSec - e.startSec : e.durSec })).map((e) => ({ t0: e.startSec, t1: e.startSec + e.durSec, label: vocabName(e.symbol) || "N", written: e.symbol })) };
      }
      fs.writeFileSync(linkFile(i), JSON.stringify(out));
    }
    const stem = (r) => { const b = fs.readFileSync(stemFile(i, r)); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
    const chordModel = need.some((v) => /net/i.test(v)) ? await E.chordModelFromAudio(pcm, 16000, await L.chordNetRunner()) : null, net = (v) => (/net/i.test(v) ? { chordModel } : {});
    const read = (v) => v.startsWith("split") ? E.chartsFromStems({ other: stem("other"), bass: stem("bass"), vocals: stem("vocals"), mix: pcm }, 16000, { ...VARIANTS[v], ...net(v) }).charts.find((c) => c.role === "band") : E.analyzeAudioChords(pcm, 16000, { ...VARIANTS[v], ...net(v), _frames: v === "v1" ? undefined : fr });
    for (const v of need) fs.writeFileSync(decFile(i, v), JSON.stringify(read(v).events.map(({ symbol, startSec, durSec, prob }) => ({ symbol, startSec, durSec, prob }))));
  }
  process.exit(0);
}

const jobs = +arg("jobs", 4), pass = process.argv.slice(2);
await Promise.all(Array.from({ length: jobs }, (_, j) => new Promise((ok, no) => spawn(process.execPath, [process.argv[1], ...pass, "--worker", `${j}/${jobs}`], { stdio: ["ignore", "ignore", "inherit"] }).on("exit", (c) => (c ? no(new Error("worker " + j + " failed")) : ok())))));
const links = PAIRS.map((_, i) => JSON.parse(fs.readFileSync(linkFile(i), "utf8")));
const passes = (l) => l.ok && l.match >= GM && l.match - (l.other || 0) >= GD;
if (arg("links")) {
  console.log("song".padEnd(30) + "split match margin key  bpm(chart)  resid cover");
  links.map((l, i) => [l, i]).sort((a, b) => (b[0].match || 0) - (a[0].match || 0)).forEach(([l, i]) => console.log((PAIRS[i].song + (PAIRS.filter((p) => p.song === PAIRS[i].song).length > 1 ? " · " + PAIRS[i].audio.slice(0, 9) : "")).padEnd(30) + SPLIT[i].padEnd(5), l.ok ? `${l.match.toFixed(2)}  ${(l.match - (l.other || 0)).toFixed(2)}  ${String(l.transpose).padStart(3)}  ${String(Math.round(l.tempo)).padStart(3)} (${l.chartTempo || "—"})  ${(l.residual || 0).toFixed(2)}  ${((l.cov.audioTo - l.cov.audioFrom) / l.len * 100).toFixed(0)}%  ${l.chords} chords  ${passes(l) ? "" : "OUT"}` : "OUT: " + l.reason));
  console.log(`\n${links.filter(passes).length} of ${links.length} pass the gate (match ≥ ${GM}, margin ≥ ${GD}): dev ${links.filter((l, i) => passes(l) && SPLIT[i] === "dev").length}, test ${links.filter((l, i) => passes(l) && SPLIT[i] === "test").length}`);
  process.exit(0);
}
const E = await L.loadEngine(), split = arg("split", "dev"), METRICS = ["root", "majmin", "sevenths", "pcs", "bass", "seg"];
const use = links.map((l, i) => i).filter((i) => SPLIT[i] === split && passes(links[i]));
const window_ = (i) => { const c = links[i].cov, t = links[i].truth, a = c.audioFrom, b = Math.min(c.audioTo, t.length ? t[t.length - 1].t1 : c.audioTo); return [a, b]; };
const cut = (segs, a, b) => segs.map((s) => ({ ...s, t0: Math.max(0, s.t0 - a), t1: Math.min(b, s.t1) - a })).filter((s) => s.t1 > s.t0);
const cutE = (ev, a, b) => cut(ev.map((e) => ({ t0: e.startSec, t1: e.startSec + e.durSec, symbol: e.symbol })), a, b).map((s) => ({ symbol: s.symbol, startSec: s.t0, durSec: s.t1 - s.t0 }));
const devLab = {}; links.forEach((l, i) => { if (SPLIT[i] === "dev" && passes(l)) for (const s of l.truth) devLab[s.label] = (devLab[s.label] || 0) + s.t1 - s.t0; });
const major = Object.keys(devLab).sort((a, b) => devLab[b] - devLab[a])[0], V = E.resolveChordVocabulary("chart");
const R = L.rng(7), vocabNames = ["N", ...E.NOTE_SHARP.flatMap((n) => E.QUALITIES.filter((q) => V.allow.has(q.suffix) && !V.writeAs[q.suffix]).map((q) => n + q.suffix))];
const rows = { chance: [], [`majority (${major})`]: [] }; for (const v of names) rows[v] = [];
for (const i of use) {
  const [a, b] = window_(i), gt = cut(links[i].truth, a, b), T = b - a, sc = (est) => L.score(gt, est, E.QUALITIES, T);
  rows.chance.push(sc(Array.from({ length: Math.ceil(T / 0.5) }, (_, j) => ({ symbol: vocabNames[Math.floor(R() * vocabNames.length)], startSec: j / 2, durSec: 0.5 }))));
  rows[`majority (${major})`].push(sc([{ symbol: major, startSec: 0, durSec: T }]));
  for (const v of names) rows[v].push(sc(cutE(JSON.parse(fs.readFileSync(decFile(i, v), "utf8")), a, b)));
}
const mean = (rs, m) => (100 * rs.reduce((s, r) => s + r[m], 0) / rs.length).toFixed(1).padStart(8);
console.log(`real pairs — ${split}: ${use.length} recordings, ${new Set(use.map((i) => PAIRS[i].song)).size} songs · truth at the Pro vocabulary · gate ${GM},${GD}`);
console.log("".padEnd(18) + METRICS.map((m) => m.padStart(8)).join(""));
for (const [n, rs] of Object.entries(rows)) console.log(n.padEnd(18) + METRICS.map((m) => mean(rs, m)).join(""));
// --without "Song A,Song B": the same rows again without those songs (e.g. the ones a trained model is known to have learned from)
if (arg("without")) {
  const out = new Set(String(arg("without")).split(",").map((x) => x.trim())), keep = use.map((i, j) => j).filter((j) => !out.has(PAIRS[use[j]].song));
  console.log(`\nwithout ${[...out].join(", ")}: ${keep.length} recordings`);
  for (const v of names) console.log(v.padEnd(18) + METRICS.map((m) => mean(keep.map((j) => rows[v][j]), m)).join(""));
}
if (names.length > 1) {                                                 // paired per song: last two chart variants, better / worse on majmin by more than a point
  const [a, b] = names, by = (v) => { const o = {}; use.forEach((i, j) => (o[PAIRS[i].song] = o[PAIRS[i].song] || []).push(rows[v][j].majmin)); return o; }, A = by(a), B = by(b), avg = (x) => x.reduce((p, q) => p + q, 0) / x.length, d = Object.keys(A).map((k) => 100 * (avg(B[k]) - avg(A[k])));
  const mu = avg(d); console.log(`\n${b} − ${a}, majmin per song: ${mu.toFixed(1)} ± ${Math.sqrt(avg(d.map((x) => (x - mu) ** 2)) / (d.length - 1)).toFixed(1)} · better ${d.filter((x) => x > 1).length}, worse ${d.filter((x) => x < -1).length}`);
}
if (arg("per")) for (const v of [names[names.length - 1]]) use.forEach((i, j) => console.log(PAIRS[i].song.padEnd(30), METRICS.map((m) => (100 * rows[v][j][m]).toFixed(0).padStart(6)).join(""), links[i].match.toFixed(2)));
