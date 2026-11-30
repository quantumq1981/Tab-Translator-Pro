/* FORM-AWARE LINK + SECTION-CONSISTENT CHORDS + CORRECTION LOG suite (2026-11-30):
 *   · linkJumpDTW: a jump at a block start when the recording replays / skips part of the page;
 *     no blocks → the plain DTW; jumpPenalty Infinity → the plain cost;
 *   · linkFormBlocks / linkOrderFromPath: where jumps may happen, the bar order a path plays;
 *   · linkScoreToAudio on synthesized audio: an extra pass and a cut verse are followed; a plain
 *     performance and a score with WRONG bars are not "followed" into a jump (the structural gate);
 *   · the order reaches the chord prior, the tab and the lyrics (linkOrderOpts);
 *   · tieChordEvidence / linkTieKeyAt / sectionTieKeyAt: repeats of one bar decide together;
 *   · correction log: records, transposition-free patterns, the bounded log;
 *   · UI contract (form readout, correction note, records written on commit/delete).
 * Accuracy lives in tests/bench/formlink.mjs — see docs/SCORE-AUDIO-LINK.md. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..");
globalThis.DOMParser = (await import("@xmldom/xmldom")).DOMParser;
const enginePath = path.join(here, ".engine.formlink.mjs");
fs.writeFileSync(enginePath, fs.readFileSync(path.join(repo, "engine.tsx"), "utf8"));
const eng = await import(enginePath + "?t=" + Date.now());
const uiSrc = fs.readFileSync(path.join(repo, "TabDecoderPro.tsx"), "utf8");

let failures = 0, passes = 0;
const expect = (cond, msg) => { if (cond) passes++; else { failures++; console.error("FAIL:", msg); } };
const section = (name) => console.log(`\n— ${name}`);

const CH = { C: [48, 52, 55, 60], Am: [45, 52, 57, 60], F: [41, 53, 57, 60], G: [43, 55, 59, 62], Dm: [50, 53, 57, 62], Em: [40, 52, 55, 59], E7: [40, 56, 59, 62], Bb: [46, 50, 53, 58], D7: [50, 54, 57, 60] };
const ev = (sym, q, d) => ({ symbol: sym, midis: CH[sym], beat: Math.round(q), durBeats: d, qbeat: q, qdur: d, frets: {} });
const makeScore = (prog, opts = {}) => ({ source: "gp", timeSig: [4, 4], tempo: 100, tuningMidi: [40, 45, 50, 55, 59, 64],
  bars: prog.map((b, i) => ({ number: i + 1, timeSig: [4, 4], section: opts.sections ? opts.sections[i] || null : null, repeatStart: false, repeatEnd: false, ending: null, events: [ev(b, 0, 4)] })) });
const SR = 16000;
function render(bars, bpms, leadIn = 1.5) {
  let t = leadIn; const notes = [], barSec = [];
  bars.forEach((bar, bi) => { const spq = 60 / bpms[bi % bpms.length]; barSec.push(t); for (const e of bar.events) notes.push({ t: t + e.qbeat * spq, d: e.qdur * spq, midis: e.midis }); t += 4 * spq; });
  const out = new Float32Array(Math.ceil((t + 1) * SR));
  for (const n of notes) for (const m of n.midis) {
    const f = 440 * Math.pow(2, (m - 69) / 12), s0 = Math.floor(n.t * SR), len = Math.floor(n.d * SR);
    for (let i = 0; i < len && s0 + i < out.length; i++) { const tt = i / SR, env = Math.exp(-tt * 1.2) * Math.min(1, tt * 200) * Math.min(1, (len - i) / 200); let v = 0; for (let h = 1; h <= 5; h++) v += Math.sin(2 * Math.PI * f * h * tt) / (h * h); out[s0 + i] += 0.08 * env * v; }
  }
  return { audio: out, barSec, end: t };
}
// 12 distinct-ish bars, no section marks: jumps may only happen every 4 bars
const PROG = ["C", "Am", "F", "G", "Dm", "Em", "E7", "Am", "Bb", "D7", "G", "C"];
const page = makeScore(PROG);
const BPM = [100, 103, 98, 101, 104, 99, 96, 100, 102, 98, 100, 101];

section("linkJumpDTW / blocks / order");
{
  const unit = (k) => { const v = new Float64Array(24); v[k] = 1; return v; };
  const B = Array.from({ length: 12 }, (_, j) => unit(j));
  const A = [...B, ...B.slice(4, 8)];                     // the page, then beats 5–8 again
  const plain = eng.linkBeatDTW(A, B);
  const j0 = eng.linkJumpDTW(A, B, [0, 4, 8], { jumpPenalty: Infinity });
  expect(Math.abs(j0.cost - plain.cost) < 1e-9 || j0.cost <= plain.cost, `no jumps → the plain recursion (${j0.cost} vs ${plain.cost})`);
  expect(!j0.jumps.length, "jumpPenalty Infinity → no jumps");
  const jr = eng.linkJumpDTW(A, B, [0, 4, 8], { jumpPenalty: 1 });
  expect(jr.jumps.length === 1 && jr.jumps[0].to === 4 && jr.jumps[0].from === 12, `one jump 12 → 4 (got ${JSON.stringify(jr.jumps)})`);
  expect(jr.cost < plain.cost, `the jump path is cheaper (${jr.cost.toFixed(2)} < ${plain.cost.toFixed(2)})`);
  expect(!eng.linkJumpDTW(A, B, [0], { jumpPenalty: 1 }).jumps.length, "a single block (no starts) → no jumps");
  const fwd = eng.linkJumpDTW([...B.slice(0, 4), ...B.slice(8)], B, [0, 4, 8], { jumpPenalty: 1 });
  expect(fwd.jumps.length === 1 && fwd.jumps[0].from === 4 && fwd.jumps[0].to === 8, `a cut: one forward jump 4 → 8 (got ${JSON.stringify(fwd.jumps)})`);
  // blocks
  const bars = Array.from({ length: 12 }, (_, k) => ({ q0: 4 * k, sourceBar: k + 1, srcIdx: k, section: k === 6 ? "Chorus" : null }));
  expect(JSON.stringify(eng.linkFormBlocks(bars)) === JSON.stringify([0, 16, 24, 32]), `few marks → phrases every 4 bars + the section (${eng.linkFormBlocks(bars)})`);
  const marked = bars.map((b, k) => ({ ...b, section: [0, 4, 8].includes(k) && k ? "S" + k : null, repeatStart: k === 6 }));
  expect(JSON.stringify(eng.linkFormBlocks(marked)) === JSON.stringify([0, 16, 24, 32]), `marks: sections + a repeat start (${eng.linkFormBlocks(marked)})`);
  expect(eng.linkFormBlocks(bars, { pageStarts: [7], phraseBars: 0 }).includes(24), "a scan's page start is a block start");
  // a multi-page scan remembers where its pages turn, and a page turn is a jump point
  const pg = (n) => ({ layout: { bars: n, tokens: [], timeSigs: [], sections: [] }, reads: [] });
  const sc2 = eng.chordPageScore([pg(5), pg(6)], { title: "two pages" });
  expect(sc2.bars.length === 11 && sc2.bars[5].pageStart && !sc2.bars.some((b, i) => i !== 5 && b.pageStart), "chordPageScore marks the second page's first bar");
  const pn = eng.scorePartNotes(sc2, { unroll: false });
  expect(eng.linkFormBlocks(pn.bars, { phraseBars: 0 }).includes(20), "… and linkFormBlocks lets the link jump there");
  // order from a path
  const order = eng.linkOrderFromPath(jr.path.map(([i, j]) => [i, j]), Array.from({ length: 3 }, (_, k) => ({ q0: 4 * k, srcIdx: k })));
  expect(JSON.stringify(order) === "[0,1,2,1]", `path → bar order (block bars of 4 beats): ${JSON.stringify(order)}`);
}

section("form-aware link on audio");
{
  const extra = [...page.bars, ...page.bars.slice(4, 8)];          // the page, then bars 5–8 once more
  const rec = render(extra, BPM);
  const lk = eng.linkScoreToAudio(rec.audio, SR, [{ score: page, name: "comp" }], { tempo: 100 });
  expect(lk.ok && lk.form && lk.form.jumps.length === 1, `an extra pass is followed (${JSON.stringify(lk.form && lk.form.jumps)})`);
  expect(lk.form && lk.form.jumps[0].fromBar === 12 && lk.form.jumps[0].toBar === 5 && lk.form.jumps[0].back, "… bar 12 → bar 5, backwards");
  expect(lk.bars.length === 16 && JSON.stringify(lk.bars.map((b) => b.sourceBar)) === JSON.stringify([...Array(12).keys()].map((k) => k + 1).concat([5, 6, 7, 8])), `bars in the recording's order (${lk.bars.map((b) => b.sourceBar)})`);
  const err = lk.bars.map((b, i) => Math.abs(b.sec - rec.barSec[i]));
  expect(Math.max(...err) < 0.2, `every bar within 0.2 s (max ${Math.max(...err).toFixed(3)})`);
  expect(Array.isArray(lk.order) && lk.order.length === 16, "link.order carries the performance");
  // a cut verse
  const cut = [...page.bars.slice(0, 4), ...page.bars.slice(8)];
  const rc = render(cut, BPM);
  const lc = eng.linkScoreToAudio(rc.audio, SR, [{ score: page, name: "comp" }], { tempo: 100 });
  expect(lc.ok && lc.form && lc.form.jumps.length === 1 && !lc.form.jumps[0].back && lc.form.jumps[0].toBar === 9, `a cut verse is followed (${JSON.stringify(lc.form && lc.form.jumps)})`);
  // the plain performance: no jump
  const rp = render(page.bars, BPM);
  const lp = eng.linkScoreToAudio(rp.audio, SR, [{ score: page, name: "comp" }], { tempo: 100 });
  expect(lp.ok && !lp.form && lp.bars.length === 12, "played as written → no form change reported");
  // a score with WRONG bars (the recording plays the page as written): never dodged with a jump
  const wrong = makeScore(PROG.map((s, i) => (i === 5 || i === 9 ? "Bb" : s)));
  const lw = eng.linkScoreToAudio(rp.audio, SR, [{ score: wrong, name: "comp" }], { tempo: 100 });
  expect(lw.ok && !lw.form, `wrong bars on the page are not 'followed' with a jump (${JSON.stringify(lw.form && lw.form.jumps)})`);
  expect(!eng.linkScoreToAudio(rec.audio, SR, [{ score: page, name: "comp" }], { tempo: 100, form: false }).form, "form:false → the plain link");
  // the order reaches the other readers
  const lo = eng.linkOrderOpts(lk, { x: 1 });
  expect(lo.order === lk.order && lo.x === 1, "linkOrderOpts passes link.order");
  expect(eng.scorePartNotes(page, lo).bars.length === 16 && eng.scoreTabNotes(page, lo).bars.length === 16, "score notes and tab notes follow the order");
  // chords on the form, the repeated bars decided together
  const r = eng.analyzeAudioWithScore(rec.audio, SR, [{ score: page, name: "comp" }], { tempo: 100, vocabulary: "chart" });
  const chart = eng.linkedChartScore(r.link, r.events);
  expect(chart.bars.length === 16 && chart.bars[12].sourceBar === 5, "the chart plays the recording's form, with source bars");
  const sym = (b) => (chart.bars[b].events[0] || {}).symbol;
  expect([4, 5, 6, 7].every((k) => sym(k) === sym(k + 8)), `bars 5–8 read the same on both passes (${[4, 5, 6, 7].map((k) => sym(k) + "/" + sym(k + 8))})`);
  expect(typeof eng.linkTieKeyAt(r.link) === "function" && eng.linkTieKeyAt(lp) === null, "tie keys only when a written bar is played twice");
}

section("tied evidence");
{
  const E = [[0, 1, 0.2], [1, 0, 0.2], [0.4, 0.6, 0.2], [0, 0, 1]];
  const segs = E.map((_, t) => ({ t0: t, t1: t + 1 }));
  const key = (t0) => (t0 === 0 || t0 === 1 ? "a" : t0 === 2 ? "b" : null);
  const out = eng.tieChordEvidence(E, segs, null, key, 0.5);
  expect(Math.abs(out[0][0] - 0.25) < 1e-9 && Math.abs(out[1][0] - 0.75) < 1e-9, "two beats of one key move halfway to their mean");
  expect(out[2] === E[2] && out[3] === E[3], "a key heard once / no key → untouched");
  expect(eng.tieChordEvidence(E, segs, null, key, 0) === E, "weight 0 → identity");
  const g = eng.tieChordEvidence(E, segs, [false, true, false, false], key, 1);
  expect(g[0] === E[0] && g[1] === E[1], "a gated (silent) beat neither gives nor takes");
  const tk = eng.sectionTieKeyAt([{ letter: "A", startSec: 0, endSec: 4 }, { letter: "B", startSec: 4, endSec: 8 }, { letter: "A", startSec: 8, endSec: 12 }], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  expect(tk(1, 1.5) === tk(9, 9.5) && tk(1, 1.5) !== tk(2, 2.5) && tk(5, 5.5) === null, "repeats of a detected section share keys beat for beat; a one-off section has none");
  expect(eng.sectionTieKeyAt([{ letter: "A", startSec: 0, endSec: 4 }], [0, 1, 2]) === null, "no repeated section → no tie");
}

section("correction log");
{
  const evs = [{ symbol: "Gmaj7", prob: 0.38, startSec: 1, durSec: 2, alternatives: [{ symbol: "G", prob: 0.42 }, { symbol: "Em", prob: 0.1 }] },
    { symbol: "Ebmaj7", prob: 0.3, alternatives: [{ symbol: "Eb", prob: 0.4 }] }, { symbol: "C", prob: 0.9 }];
  const a = eng.correctionsFromCommit(evs, [{ index: 0, symbol: "G" }, { index: 1, symbol: "Eb" }, { index: 2 }, { index: 0, symbol: "Zz" }], { song: "one", vocabulary: "chart" });
  expect(a.length === 3 && a[0].kind === "pick" && a[0].rank === 1 && a[0].after === "G" && a[2].kind === "confirm", "picks carry the rank chosen; a kept chord is a confirm; a symbol not offered is ignored");
  expect(a[0].alternatives.length === 2 && a[0].prob === 0.38 && a[0].v === eng.CORRECTION_LOG_V, "the decoder's view is kept with the label");
  const b = eng.correctionsFromCommit(evs, [{ index: 0, symbol: "G" }], { song: "two" });
  const d = eng.correctionsFromRemoval(evs, [2], { song: "two" });
  expect(d.length === 1 && d[0].kind === "delete" && d[0].after === null, "a delete is a record");
  const pats = eng.correctionPatterns([...a, ...b, ...d]);
  expect(pats[0].count === 3 && pats[0].songs === 2 && pats[0].systematic && /maj7 → major, same root/.test(pats[0].describe), `Gmaj7→G and Ebmaj7→Eb are one pattern, systematic (${JSON.stringify(pats[0])})`);
  expect(!pats.find((p) => p.kind === "delete").systematic, "a one-off is not systematic");
  const rel = eng.correctionPatterns(eng.correctionsFromCommit([{ symbol: "Am", alternatives: [{ symbol: "C", prob: 0.3 }] }], [{ index: 0, symbol: "C" }]));
  expect(/root a minor 3rd up/.test(rel[0].describe), `relative minor → major is named (${rel[0].describe})`);
  const song = [{ symbol: "Gmaj7", alternatives: [{ symbol: "G" }] }, { symbol: "C" }, { symbol: "Gmaj7", alternatives: [{ symbol: "G" }] }, { symbol: "Gmaj7", alternatives: [{ symbol: "Em" }] }, { symbol: "Gmaj7", reviewed: true, alternatives: [{ symbol: "G" }] }];
  {
    // the toast's Change all after a delete: indices found before the delete now point at another chord
    const before = [{ symbol: "Gmaj7", alternatives: [{ symbol: "G" }] }, { symbol: "Am" }, { symbol: "Am7", alternatives: [{ symbol: "G" }] }, { symbol: "Gmaj7", alternatives: [{ symbol: "G" }] }];
    const stale = eng.sameCorrectionTargets(before, "Gmaj7", "G", [0]);                 // [3]
    const after = eng.removeChordEvents(before, [1]);                                   // the Am deleted while the toast is up
    const wrong = eng.commitChordChoices(after, stale.map((index) => ({ index, symbol: "G" })));
    const fresh = eng.commitChordChoices(after, eng.sameCorrectionTargets(after, "Gmaj7", "G").map((index) => ({ index, symbol: "G" })));
    expect(JSON.stringify(stale) === "[3]" && after.length === 3 && after[2].symbol === "Gmaj7" && wrong[2].symbol === "Gmaj7", `stale indices miss the target after a delete (${wrong.map((e) => e.symbol)})`);
    expect(fresh.filter((e) => e.symbol === "G").length === 2 && fresh.some((e) => e.symbol === "Am7"), `re-found targets change only the remaining Gmaj7s (${fresh.map((e) => e.symbol)})`);
  }
  expect(JSON.stringify(eng.sameCorrectionTargets(song, "Gmaj7", "G", [0])) === "[2]", "change-all: only the same call, offering the chosen chord, not reviewed, not the one just changed");
  const log = eng.appendCorrections(new Array(10).fill({ kind: "confirm" }), a, 11);
  expect(log.length === 11 && log[10] === a[2], "the log keeps the newest records up to its cap");
}

section("UI contract");
{
  expect(/data-link-form/.test(uiSrc) && /lk\.form\.jumps\.map/.test(uiSrc), "the link panel says which jumps it followed");
  expect(/function CorrectionsNote/.test(uiSrc) && /<CorrectionsNote C=\{C\} \/>/.test(uiSrc), "the correction note sits under the review list");
  expect(/corrLog\(correctionsFromCommit\(raw, picks/.test(uiSrc) && /corrLog\(correctionsFromRemoval\(raw, idx/.test(uiSrc), "commits and deletes are logged (outside state updaters)");
  expect(/sameCorrectionTargets\(raw, pr\.from, pr\.to, done\)/.test(uiSrc) && /label: "Change all"/.test(uiSrc), "one correction offers to change every repeat of the same call");
  expect(/const cur = rawRef\.current, now = sameCorrectionTargets\(cur,/.test(uiSrc), "Change all re-finds its targets in the current events when tapped (no stale indices)");
  expect(/ttp:corrections:v1/.test(uiSrc) && /appendCorrections\(corrLoad\(\)/.test(uiSrc), "per-device log, bounded");
  expect(!/window\.(alert|confirm|prompt)\(/.test(uiSrc), "no alert / confirm / prompt");
}

try { fs.unlinkSync(enginePath); } catch (_) {}
console.log(`\nform-link: ${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
