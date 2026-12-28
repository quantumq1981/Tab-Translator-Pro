/* REAL recordings read WITH a chord sheet that has mistakes in it: does the reading keep the sheet's right chords, repair its wrong
 * ones, and list the wrong ones for review — with and without the trained chord model's evidence?
 *
 *   node bench/reallink.mjs --dir <private folder> [--split dev|test] [--sets '{"now":{},"net":{"net":1}}'] [--follow balanced,recording,score,sheet]
 *     [--wrong 0.2] [--kind shift|misread] [--jobs 4] [--per 1] [--without "Song A,Song B"]
 *
 * realpairs.mjs places every band chart on its recording (run its --links first); that placed chart is the truth here too. Giving the
 * same chart to the linked reading would only measure copying, so a share of its written chords (--wrong, seeded per song; a held bar
 * follows the chord it holds) is made wrong first and the damaged sheet is linked from scratch, as the app would:
 *   shift    moved by 2–10 semitones (a wrong bar, another arrangement)
 *   misread  what a scan gets wrong: the root's accidental lost or gained, minor read as major or the other way
 * Read the numbers with realpairs' limits, and one more: where the RECORD differs from the band's chart, a reading that hears it is
 * counted wrong — so this bench leans toward trusting the sheet, and a gain here is a careful one.
 * --follow is the app's "Chords follow": the decode at that weight; "sheet" = Scan's own mode (the sheet's chords stay, the recording
 * only lists where it clearly plays something else). For every mode: the six chord metrics, then the review list —
 *   caught     share of the time the sheet is wrong that is on the list
 *   true rows  share of the listed rows where the sheet IS wrong
 *   + unsure   rows listed only because the decoder was unsure of a chord the sheet agrees with (and how many of those chords are wrong)
 * A set is analyzeAudioWithScore options; "net" adds the chord model's evidence. Tune on dev; the test half is one read per frozen set. */
import fs from "node:fs"; import path from "node:path"; import { execFileSync, spawn } from "node:child_process";
import * as L from "./lib.mjs";
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i < 0 ? d : process.argv[i + 1]; };
const DIR = arg("dir"); if (!DIR) { console.error("--dir <folder with audio/, charts/ and cache/> is required"); process.exit(2); }
const CACHE = path.join(DIR, "cache"), PAIRS = JSON.parse(fs.readFileSync(path.join(L.here, "realpairs.json"), "utf8")), SPLIT = L.songSplits(PAIRS.map((p) => p.song));
const split = arg("split", "dev"), sets = JSON.parse(arg("sets", '{"now":{},"net":{"net":1}}')), follow = arg("follow", "balanced,sheet").split(","), WRONG = +arg("wrong", 0.2), KIND = arg("kind", "shift");
const W = { recording: 0.15, balanced: 0.3, score: 1, sheet: 0.15 };                  // LINK_FOLLOW in TabDecoderPro.tsx; "sheet" decodes at the Recording weight
const links = PAIRS.map((_, i) => JSON.parse(fs.readFileSync(path.join(CACHE, `link-${i}.json`), "utf8"))), M = ["root", "majmin", "sevenths", "pcs", "bass", "seg"];
const use = PAIRS.map((_, i) => i).filter((i) => SPLIT[i] === split && links[i].ok && links[i].match >= 0.6 && links[i].match - (links[i].other || 0) >= 0.06);
const cutSegs = (segs, a, b) => segs.map((s) => ({ ...s, t0: Math.max(0, s.t0 - a), t1: Math.min(b, s.t1) - a })).filter((s) => s.t1 > s.t0);
/* the sheet with a share of its written chords wrong → { score, wrong } */
function damage(E, score, seed) {
  const R = L.rng(seed), shifts = [2, 3, 4, 5, 7, 8, 9, 10], o = {}; let n = 0, all = 0;
  for (const b of score.bars) for (const e of b.events || []) {
    if (e.held || !e.symbol || e.symbol === "—") continue;
    all++; if (R() >= WRONG) continue;
    let sym = null;
    if (KIND === "misread") {
      const m = /^([A-G])([#b]?)(.*)$/.exec(e.symbol); if (!m) continue;
      const flip = R() < 0.5, body = m[3].replace(/\/[A-G][#b]?$/, ""), bass = m[3].slice(body.length);
      if (flip && /^m(?!aj)/.test(body)) sym = m[1] + m[2] + body.slice(1) + bass;
      else if (flip && (body === "" || /^\d/.test(body))) sym = m[1] + m[2] + "m" + body + bass;
      else sym = m[1] + (m[2] ? "" : /[BEA]/.test(m[1]) ? "b" : "#") + m[3];
    } else sym = E.transposeSymbol(e.symbol, shifts[Math.floor(R() * shifts.length)], true);
    if (!sym || sym === e.symbol || !E.chordChartVoicing(sym)) continue;
    o[`${b.number}.${e.beat}`] = sym; n++;
  }
  return { score: E.chordChartWithOverrides(score, o), wrong: n / (all || 1) };
}
if (arg("worker") !== undefined) {
  const [k, n] = arg("worker").split("/").map(Number), own = path.join(CACHE, `l${process.pid}.tsx`);
  fs.copyFileSync(process.env.ENGINE || path.join(L.repo, "engine.tsx"), own); const E = await L.loadEngine(own); fs.unlinkSync(own); fs.unlinkSync(path.join(L.here, `.engine-l${process.pid}.mjs`));
  const anyNet = Object.values(sets).some((s) => s.net), out = {}; let run = null;
  for (let u = k; u < use.length; u += n) {
    const i = use[u], l = links[i], raw = execFileSync("ffmpeg", ["-v", "error", "-i", path.join(DIR, "audio", PAIRS[i].audio), "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], { maxBuffer: 1 << 30 });
    const pcm = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)), fr = E.nnlsChromagram(pcm, 16000, {});
    const nf = path.join(CACHE, "cm", `app-${i}.f32`); let chordModel = null;          // the model's evidence, exactly as the app computes it; kept, it does not depend on a set
    if (anyNet && fs.existsSync(nf)) { const b = fs.readFileSync(nf); chordModel = { dt: 512 / 22050, dim: 100, logp: new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }; }
    else if (anyNet) { chordModel = await E.chordModelFromAudio(pcm, 16000, (run = run || (await L.chordNetRunner()))); fs.mkdirSync(path.dirname(nf), { recursive: true }); fs.writeFileSync(nf, Buffer.from(chordModel.logp.buffer)); }
    const chart = await L.bandChart(E, path.join(DIR, "charts", l.chart)), bad = damage(E, chart.score, 1000 + i), parts = [{ score: bad.score, name: "chart", drum: false }];
    const a = l.cov.audioFrom, b = Math.min(l.cov.audioTo, l.truth[l.truth.length - 1].t1), gt = cutSegs(l.truth, a, b), truthAt = (t) => { const g = l.truth.find((x) => x.t0 <= t && t < x.t1); return g ? g.label : null; };
    const same = (sym, t) => { const g = truthAt(t), v = L.chartVocabName(E, sym) || "N"; return g != null && (g === v || E._sameChordClass(g, v)); };
    const toEst = (ev) => cutSegs(ev.filter((e) => e.symbol && e.symbol !== "—").map((e) => ({ t0: e.startSec, t1: e.startSec + e.durSec, symbol: L.chartVocabName(E, e.symbol) || e.symbol })), a, b).map((s) => ({ symbol: s.symbol, startSec: s.t0, durSec: s.t1 - s.t0 }));
    const link = E.linkScoreToAudio(pcm, 16000, parts, { tempo: chart.tempo || undefined, _frames: fr });
    out[i] = { wrong: bad.wrong, ok: link.ok, weak: !!link.weak };
    if (!link.ok) continue;
    const review = (rows, sheetAt) => {                                                // rows [{t0,t1}], sheetAt(t) = what the damaged sheet says there
      let bad = 0, hit = 0; for (let t = a + 0.05; t < b; t += 0.1) { const s = sheetAt(t); if (!s || same(s, t)) continue; bad++; if (rows.some((r) => r.t0 <= t && t < r.t1)) hit++; }
      const inside = rows.filter((r) => (r.t0 + r.t1) / 2 >= a && (r.t0 + r.t1) / 2 < b);
      const good = inside.filter((r) => { let w = 0, m = 0; for (let t = r.t0 + 0.05; t < r.t1; t += 0.1) { const s = sheetAt(t); if (!s) continue; m++; if (!same(s, t)) w++; } return m && w >= m / 2; }).length;
      return { badSec: bad, hitSec: hit, rows: inside.length, good };
    };
    const sheetEv = E.sheetChordsOnLink(link, bad.score, {}), sheetAt = (t) => { const e = sheetEv.find((x) => x.startSec <= t && t < x.startSec + x.durSec); return e && e.symbol !== "—" ? e.symbol : null; };
    out[i].blind = L.score(gt, toEst(sheetEv), E.QUALITIES, b - a);
    for (const [name, o] of Object.entries(sets)) for (const f of follow) {
      const { net, ...opts } = o, r = E.analyzeAudioWithScore(pcm, 16000, parts, { vocabulary: "chart", ...opts, tempo: chart.tempo || undefined, scoreWeight: opts.scoreWeight != null ? opts.scoreWeight : W[f], force: true, _frames: fr, _link: link, ...(net ? { chordModel } : {}) });
      const ev = f === "sheet" ? E.sheetChordsOnLink(r.link, bad.score, { heard: r.events }) : r.events;
      const rows = ev.filter((e) => e.disagree).map((e) => ({ t0: e.startSec, t1: e.startSec + e.durSec }));
      const unsure = ev.filter((e) => e.ambiguous && !e.disagree && e.startSec >= a && e.startSec < b), off = unsure.filter((e) => !same(e.symbol, e.startSec + e.durSec / 2)).length;   // the rest of the review list: agrees with the sheet, but read with little confidence
      out[i][name + "|" + f] = { unsure: unsure.length, unsureBad: off, ...L.score(gt, toEst(ev), E.QUALITIES, b - a), ...review(rows, sheetAt) };
    }
  }
  process.stdout.write("\n@@" + JSON.stringify(out), () => process.exit(0));   // pdf.js prints its own warnings to stdout
  await new Promise(() => {});
}
const J = +arg("jobs", 4), res = Object.assign({}, ...await Promise.all(Array.from({ length: J }, (_, j) => new Promise((ok, no) => { let s = ""; const c = spawn(process.execPath, [process.argv[1], ...process.argv.slice(2), "--worker", `${j}/${J}`], { stdio: ["ignore", "pipe", "ignore"] }); c.stdout.on("data", (d) => (s += d)); c.on("exit", (x) => (x ? no(new Error("worker " + j + " failed")) : ok(JSON.parse(s.slice(s.lastIndexOf("\n@@") + 3))))); }))));
const mean = (v) => v.reduce((a, b) => a + b, 0) / (v.length || 1), linked = use.filter((i) => res[i].ok);
function table(ids, head) {
  const songs = [...new Set(ids.map((i) => PAIRS[i].song))], by = (k, m) => songs.map((s) => mean(ids.filter((i) => PAIRS[i].song === s).map((i) => res[i][k][m]))), sum = (k, m) => ids.reduce((a, i) => a + res[i][k][m], 0);
  console.log(`\n${head}: ${ids.length} recordings, ${songs.length} songs · ${(100 * mean(ids.map((i) => res[i].wrong))).toFixed(0)} % of the sheet's chords made wrong (${KIND})\n` + "".padEnd(26) + M.map((m) => m.padStart(9)).join("") + "    caught  true rows  rows/song  + unsure (wrong)   Δmajmin per song (better/worse)");
  console.log("damaged sheet, copied".padEnd(26) + M.map((m) => (100 * mean(by("blind", m))).toFixed(1).padStart(9)).join(""));
  const first = Object.keys(sets)[0];
  for (const f of follow) for (const n of Object.keys(sets)) {
    const k = n + "|" + f, d = by(k, "majmin").map((x, j) => 100 * (x - by(first + "|" + f, "majmin")[j])), mu = mean(d);
    console.log((f + " · " + n).padEnd(26) + M.map((m) => (100 * mean(by(k, m))).toFixed(1).padStart(9)).join("") + `${(100 * sum(k, "hitSec") / (sum(k, "badSec") || 1)).toFixed(0).padStart(9)} %${(100 * sum(k, "good") / (sum(k, "rows") || 1)).toFixed(0).padStart(9)} %${(sum(k, "rows") / ids.length).toFixed(0).padStart(11)}${(sum(k, "unsure") / ids.length).toFixed(0).padStart(9)} (${(100 * sum(k, "unsureBad") / (sum(k, "unsure") || 1)).toFixed(0)} %)`.padEnd(8) + (n === first ? "" : `   ${mu >= 0 ? "+" : ""}${mu.toFixed(1)} ± ${Math.sqrt(mean(d.map((x) => (x - mu) ** 2)) / (d.length - 1)).toFixed(1)}  (${d.filter((x) => x > 0.5).length}/${d.filter((x) => x < -0.5).length})`));
  }
}
table(linked, `real recordings read with a damaged sheet — ${split}`);
if (linked.length < use.length) console.log(`not linked: ${use.filter((i) => !res[i].ok).map((i) => PAIRS[i].song).join(", ")}`);
if (arg("without")) { const no = new Set(arg("without").split(",").map((x) => x.trim())); table(linked.filter((i) => !no.has(PAIRS[i].song)), `without ${[...no].join(", ")}`); }
if (arg("per")) { const ks = follow.flatMap((f) => Object.keys(sets).map((n) => n + "|" + f)); console.log("\n" + "majmin".padEnd(30) + ["copied", ...ks].map((k) => k.slice(0, 15).padStart(16)).join("")); for (const i of linked) console.log(PAIRS[i].song.slice(0, 28).padEnd(30) + ["blind", ...ks].map((k) => (100 * res[i][k].majmin).toFixed(0).padStart(16)).join("")); }
