/* Form-aware link benchmark — the recording plays a DIFFERENT FORM than the page prints.
 *   node bench/formlink.mjs [--split dev|test] [--conds clean,bleed] [--bars 16] [--songs N]
 *
 * For each corpus comp part, a window of `--bars` written bars (starting at a chordal bar) is the
 * "page". The recording plays that page in one of these forms, rendered with the same tempo warp as
 * bench/scorelink.mjs (the score doesn't know it):
 *   plain — as written (the control: the form pass must not invent jumps)
 *   ds    — to the end, then back to bar 5 for 8 bars (a D.S. / a page turned back)
 *   extra — to the end, then the last 8 bars once more (an extra chorus)
 *   cut   — bars 1–4, then straight to bar 9 (a cut verse)
 * Sections and repeat marks are stripped from the page (most scans carry none), so jumps may only
 * happen every 4 bars. The link gets the page and the page's ♩; chords are scored against the
 * rendered truth (Pro names) and bars against their true start time in the recording:
 *   form ok = the link plays the same written bar at the same performance position (±0 bars) and
 *   lands within 0.3 s of the truth. */
import fs from "node:fs"; import path from "node:path";
import * as L from "./lib.mjs";
const args = Object.fromEntries(process.argv.slice(2).map((a, i, all) => a.startsWith("--") ? [a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : "1"] : null).filter(Boolean));
const eng = await L.loadEngine(args.engine ? path.resolve(args.engine) : undefined);
const CONDS = (args.conds || "clean,bleed").split(",");
const NB = +(args.bars || 16);
const FORMS = (args.forms || "plain,ds,extra,cut").split(",");
const SONGS = L.CORPUS.map((c, i) => [...c, i]).filter(([, , , i]) => args.split === "dev" ? i % 2 === 0 : args.split === "test" ? i % 2 === 1 : true).slice(0, +(args.songs || 99));
const orderOf = (f, n) => {
  const a = [...Array(n).keys()];
  if (f === "ds") return [...a, ...a.slice(4, 12)];
  if (f === "extra") return [...a, ...a.slice(n - 8)];
  if (f === "cut") return [...a.slice(0, 4), ...a.slice(8)];
  return a;
};
function warped(score) {
  const base = score.tempo || 100;
  return { ...score, tempoMap: score.bars.map((b, i) => ({ bar: b.number, beat: 0, bpm: +(base * (1 + 0.06 * Math.sin((2 * Math.PI * i) / 12)) * (i % 17 === 9 ? 0.8 : 1)).toFixed(3) })) };
}
const strip = (b) => { const { section, repeatStart, repeatEnd, ending, ...rest } = b; return rest; };
const metrics = ["root", "majmin", "sevenths", "seg"];
const agg = {}, formAgg = {}, consAgg = {};
const add = (k, s) => { agg[k] = agg[k] || { n: 0 }; agg[k].n++; for (const m of metrics) agg[k][m] = (agg[k][m] || 0) + s[m]; };
for (const cond of CONDS) for (const [file, part, inst, ci] of SONGS) {
  const bytes = new Uint8Array(fs.readFileSync(path.join(L.repo, file)));
  const sc = await eng.parseGuitarProOrXML(bytes, file, true, part);
  const chordal = (b) => (b.events || []).some((e) => e.midis && new Set(e.midis.map((m) => m % 12)).size >= 3);
  const firstBar = sc.bars.findIndex(chordal);
  if (firstBar < 0 || sc.bars.length < firstBar + NB) continue;
  const page = { ...sc, bars: sc.bars.slice(firstBar, firstBar + NB).map((b, i) => ({ ...strip(b), number: i + 1 })) };
  if (page.bars.some((b) => (b.timeSig || page.timeSig || [4, 4]).join("/") !== (page.bars[0].timeSig || page.timeSig || [4, 4]).join("/"))) continue;
  for (const f of FORMS) {
    const ord = orderOf(f, NB);
    const perf = warped({ ...page, bars: ord.map((k, i) => ({ ...page.bars[k], number: i + 1 })) });
    const R = L.rng(9000 + ci * 13 + CONDS.indexOf(cond) * 7 + FORMS.indexOf(f));
    const r = L.renderPart(eng, perf, { sr: 44100, instrument: inst, seed: 31 + ci, maxSec: 600, fromSec: 0 });
    if (!r) continue;
    let a = r.audio;
    if (cond === "bleed") a = L.addBleed(a, r.sr, r.bpm, 0.6, R, null);
    if (cond === "noise") a = L.addNoise(a, 20, R);
    let pk = 0; for (let i = 0; i < a.length; i++) pk = Math.max(pk, Math.abs(a[i]));
    const au = new Float32Array(a.length); for (let i = 0; i < a.length; i++) au[i] = (0.8 * a[i]) / (pk || 1);
    const bt = eng.scoreBarTempos(perf, perf.tempo); let t = 0; const barSec = [];
    perf.bars.forEach((b, i) => { barSec.push(t); const [n, d] = b.timeSig || perf.timeSig; t += ((n * 4) / d) * (60 / bt[i]); });
    const total = Math.min(t, r.gt[r.gt.length - 1].t1);
    const sr0 = r.sr / Math.floor(r.sr / 16000), ds = eng.resampleTo(au, r.sr, sr0);
    const gt = r.gt.map((g) => ({ ...g, label: L.relabelForVocabulary(eng, g.label, "chart") }));
    const fr = eng.nnlsChromagram(ds, sr0, {});
    const base = { vocabulary: "chart", _frames: fr, tempo: page.tempo, unroll: false, force: true };
    const go = (k, o) => {
      const res = eng.analyzeAudioWithScore(ds, sr0, [{ score: page, name: "comp" }], { ...base, ...o });
      add(`${k}|${f}`, L.score(gt, res.events || [], eng.QUALITIES, total)); consist(k, res.events || []);
      const lk = res.link; let ok = 0;
      if (lk && lk.ok) ord.forEach((src, i) => { const b = lk.bars[i]; if (b && b.sourceBar === src + 1 && Math.abs(b.sec - barSec[i]) <= 0.3) ok++; });
      const fk = `${k}|${f}`; formAgg[fk] = formAgg[fk] || { ok: 0, n: 0, jumps: 0, runs: 0 };
      formAgg[fk].ok += ok; formAgg[fk].n += ord.length; formAgg[fk].runs++; if (lk && lk.form) formAgg[fk].jumps++;
      return res;
    };
    const VARS = (args.variants || "audio,audioCons,plainLink,formNoTie,formLink").split(",");
    const audioRun = (k, o) => { const res = eng.analyzeAudioChordsV2(ds, sr0, { vocabulary: "chart", _frames: fr, ...o }); add(`${k}|${f}`, L.score(gt, res.events || [], eng.QUALITIES, total)); consist(k, res.events || []); return res; };
    /* consistency: of the bars played twice, how often both passes read the same root at the same beat */
    const consist = (k, evs) => {
      const at = (t) => { for (const e of evs) if (t >= e.startSec && t < e.startSec + e.durSec) return e.symbol; return null; };
      const seenAt = new Map(); ord.forEach((src, i) => { if (!seenAt.has(src)) seenAt.set(src, []); seenAt.get(src).push(i); });
      let same = 0, n = 0;
      for (const idx of seenAt.values()) if (idx.length > 1) for (let q = 0.5; q < 4; q += 1) {
        const a = at(barSec[idx[0]] + (q / 4) * ((barSec[idx[0] + 1] ?? total) - barSec[idx[0]])), b = at(barSec[idx[1]] + (q / 4) * ((barSec[idx[1] + 1] ?? total) - barSec[idx[1]]));
        if (a == null || b == null) continue; n++; if (a === b) same++;
      }
      const ck = `${k}|${f}`; consAgg[ck] = consAgg[ck] || { s: 0, n: 0 }; consAgg[ck].s += same; consAgg[ck].n += n;
    };
    if (VARS.includes("audio")) audioRun("audio", {});
    if (VARS.includes("audioCons")) audioRun("audioCons", { consistent: true });
    if (VARS.includes("plainLink")) go("plainLink", { form: false });
    if (VARS.includes("formNoTie")) go("formNoTie", { consistent: false });
    const fl = go("formLink", {});
    process.stderr.write(`${cond} ${f.padEnd(5)} ${file} [${part}] ${fl.link && fl.link.form ? "jumps " + fl.link.form.jumps.map((j) => `${j.fromBar}→${j.toBar}@${j.sec}s`).join(",") : "no jump"}\n`);
  }
}
const pct = (x) => (100 * x).toFixed(1).padStart(6);
console.log(`\nsplit=${args.split || "all"} songs=${SONGS.length} conds=${CONDS.join(",")} bars=${NB}`);
console.log("variant".padEnd(20) + metrics.map((m) => m.padStart(9)).join("") + "  same@repeat   bars right   jump found");
for (const k of Object.keys(agg)) {
  const a = agg[k], fa = formAgg[k];
  const ca = consAgg[k];
  console.log(k.padEnd(20) + metrics.map((m) => pct(a[m] / a.n).padStart(9)).join("") + "  " + (ca && ca.n ? pct(ca.s / ca.n) + " %" : "     —  ").padStart(9) + (fa ? `   ${pct(fa.ok / fa.n)} %    ${fa.jumps}/${fa.runs}` : ""));
}
