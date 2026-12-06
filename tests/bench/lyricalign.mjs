/* lyricalign.mjs — how well does alignLyrics time a pasted lyric sheet on a vocal stem? (2026-12-06)
 *
 * Truth: songs whose lyrics are written under the notes — the 5 Guitar Pro files with lyrics and the Bach
 * chorales (MusicXML). Each syllable has its note, so every LINE's start time is known. The vocal stem is
 * rendered from those notes (a voice-like organ tone with vibrato, legato inside a phrase), on a tempo that
 * drifts ±5 % (a singer doesn't follow a click). The sheet = the lines' text with the file's stanza breaks,
 * no section names (what a user pastes). The chart passed to the aligner has the right meter and tempo
 * but no sections (an audio chart's bars).
 *
 * Conditions (all on the same songs):
 *   clean   — the voice alone (a perfect stem)
 *   bleed   — + strummed chords under every bar at −16 dB, also through the gaps (a separated stem's leak)
 *   backing — + a harmony voice a third below on lines that come back (choruses), holding "ooh"s across the
 *             gaps between those lines (what made Peg's chorus one long phrase)
 *
 * Metric: per line, |aligned start − true start|; median, share within 0.5 s / 1 s / 2 s, and the share of
 * lines placed in the right STANZA (the start falls between that stanza's first line and the next stanza's).
 * Baselines: "even" = the lines spread by syllables over the first→last sung second (no evidence used), and
 * the aligner. Mean over songs (each song weighs the same) and pooled over lines, reported separately for the Guitar
 * Pro songs and the chorales (24 short hymns would otherwise outvote the pop songs).
 *
 * Splits (song-disjoint): GP dev = Hotel California, Schism · GP test = Heart Shaped Box, Black Cow, Power of
 * Love. Chorales: even index dev, odd test (24 of each, sorted by file name; a hymn tune can recur under two
 * BWV numbers with different text — not separated).
 *
 *   node tests/bench/lyricalign.mjs --split dev [--conds clean,bleed,backing] [--opts '{…}'] [--show]
 *   node tests/bench/lyricalign.mjs --split test
 *   --engine <file.tsx>  run another engine (e.g. main's, as the previous configuration) */
import fs from "node:fs"; import path from "node:path";
import * as L from "./lib.mjs";
const E = await L.loadEngine(...(process.argv.includes("--engine") ? [process.argv[process.argv.indexOf("--engine") + 1]] : []));
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const SR = 16000, SPLIT = arg("split", "dev"), CONDS = arg("conds", "clean,bleed,backing").split(","), OPTS = JSON.parse(arg("opts", "{}"));
const SHOW = process.argv.includes("--show"), NCH = +arg("chorales", 24);
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const GP = { dev: ["The Eagles - Hotel California.gp5", "Tool - Schism.gp5"], test: ["Nirvana - Heart Shaped Box.gp5", "Steely Dan - Black Cow.gp", "huey-lewis-and-the-news-power_of_love.gp4"] };
const CH_DIR = path.join(L.repo, "tests/fixtures/bach-chorales");

function voice(out, t0, t1, midi, amp, R) {
  const s0 = Math.floor(t0 * SR), n = Math.max(1, Math.floor((t1 - t0) * SR)), f = mtof(midi), rate = 5 + R(), ph0 = R() * 6;
  const parts = [[1, 1], [2, 0.6], [3, 0.4], [4, 0.2], [5, 0.12]], att = Math.floor(0.04 * SR), rel = Math.floor(0.06 * SR);
  let ph = parts.map(() => 0);
  for (let i = 0; i < n + rel && s0 + i < out.length; i++) {
    const tt = i / SR, vib = 1 + 0.006 * Math.sin(2 * Math.PI * rate * tt + ph0) * Math.min(1, tt / 0.3);
    const e = (i < att ? i / att : 1) * (i < n ? 1 : Math.max(0, 1 - (i - n) / rel));
    let v = 0; parts.forEach(([h, a], k) => { ph[k] += (2 * Math.PI * h * f * vib) / SR; v += a * Math.sin(ph[k]); });
    out[s0 + i] += amp * e * v;
  }
}

async function loadSong(file, isChorale) {
  const bytes = new Uint8Array(fs.readFileSync(isChorale ? path.join(CH_DIR, file) : path.join(L.repo, file)));
  const sc = await E.parseGuitarProOrXML(bytes, file, true);
  const syl = E.scoreLyricSyllables(sc);
  if (!syl.length) return null;
  const R = L.rng(file.length * 131 + syl.length);
  const bpm = sc.tempo || (isChorale ? 72 : 100), qs = 60 / bpm;
  // drifting tempo: seconds per quarter × (1 ± 5 %) over ~16 quarters
  const ph = R() * 6, warp = (q) => qs * (q + (0.05 * 16 / (2 * Math.PI)) * (Math.sin((2 * Math.PI * q) / 16 + ph) - Math.sin(ph)));
  const map = E.lyricMapFromSyllables(syl, warp);
  const lines = map.lines.filter((l) => l.text && l.text.trim());
  if (lines.length < 4) return null;
  const qEnd = syl.reduce((a, s) => Math.max(a, s.t + s.d), 0), dur = warp(qEnd) + 3;
  // the sung line: each syllable's note to the next syllable's start when it's close (legato), else its own end
  // a breath before a new line (singers breathe between lines even where the notes run on) — not always (15 %
  // of lines run on), and sometimes inside a line (8 % of syllables on a note ≥ 0.45 s)
  const lineStartT = lines.map((l) => l.startSec);
  const notes = syl.map((s, i) => { const st = warp(s.t), en = warp(s.t + s.d), nx = i + 1 < syl.length ? warp(syl[i + 1].t) : Infinity; const atLine = lineStartT.some((t) => Math.abs(t - nx) < 0.02), u = R(); const brk = atLine ? u > 0.15 : u < 0.08 && nx - st > 0.45; return { st, en: brk ? Math.max(st + 0.08, Math.min(en, nx - 0.3)) : nx - en < 0.25 ? nx - 0.02 : en - 0.03, midi: s.midi != null && !isNaN(s.midi) ? s.midi : 64 }; });
  const voc = new Float32Array(Math.ceil(dur * SR));
  for (const n of notes) if (n.en > n.st + 0.02) voice(voc, n.st, n.en, n.midi, 0.25, R);
  // repeated lines (choruses): text that occurs more than once
  const cnt = new Map(); for (const l of lines) { const k = l.text.toLowerCase().replace(/[^a-z]/g, ""); cnt.set(k, (cnt.get(k) || 0) + 1); }
  const sheet = []; lines.forEach((l, i) => { if (i > 0 && l.stanza !== lines[i - 1].stanza) sheet.push(""); sheet.push(l.text); });
  const name = isChorale ? file.replace(/\.mxl$/, "") : file.replace(/\.gp.*$/, "");
  return { name, chorale: isChorale, sc, bpm, dur, voc, notes, lines, sheet: sheet.join("\n"), repeated: lines.map((l) => cnt.get(l.text.toLowerCase().replace(/[^a-z]/g, "")) > 1), R };
}

function withCond(song, cond) {
  if (cond === "clean") return song.voc;
  const out = Float32Array.from(song.voc), R = L.rng(song.name.length * 7 + (cond === "bleed" ? 1 : 2));
  if (cond === "bleed") {
    // strummed chords on the melody's pitch area, every 2 beats, through the whole song (incl. gaps)
    const qs = 60 / song.bpm, root = 48 + (song.notes[0].midi % 12);
    for (let t = 0; t < song.dur - 1; t += 2 * qs) {
      const r = root + [0, 5, 7, 9][Math.floor(R() * 4)];
      [r, r + 4, r + 7, r + 12].forEach((m, j) => L.pluck(out, SR, Math.floor((t + j * 0.012) * SR), Math.floor(2 * qs * SR * 0.95), mtof(m), 0.05, R, { bright: 0.5, pickPos: 0.12 }));
    }
  } else if (cond === "backing") {
    // a harmony voice a third below on repeated lines, and an "ooh" held over the gap to the next repeated line
    song.lines.forEach((l, i) => {
      if (!song.repeated[i]) return;
      const ns = song.notes.filter((n) => n.st >= l.startSec - 0.01 && n.st < l.endSec + 0.01);
      for (const n of ns) voice(out, n.st, n.en, n.midi - 4, 0.16, R);
      const nx = song.lines[i + 1];
      if (nx && song.repeated[i + 1] && ns.length) { const last = ns[ns.length - 1]; if (nx.startSec - last.en < 6) voice(out, last.en - 0.05, nx.startSec + 0.1, last.midi - 7, 0.12, R); }
    });
  }
  return out;
}

const chorales = fs.readdirSync(CH_DIR).filter((f) => f.endsWith(".mxl")).sort();
const files = [...GP[SPLIT].map((f) => [f, false]), ...chorales.filter((_, i) => i % 2 === (SPLIT === "test" ? 1 : 0)).slice(0, NCH).map((f) => [f, true])];
const songs = []; for (const [f, ch] of files) { const s = await loadSong(f, ch); if (s) songs.push(s); }

const METHODS = ["even", "aligned"];
const acc = {}; for (const set of ["songs", "chorales"]) for (const c of CONDS) for (const m of METHODS) acc[set + "/" + c + "/" + m] = { med: [], w05: [], w1: [], w2: [], st: [], all: [] };
const stanzaOf = (lines) => lines.map((l) => l.stanza);
function score(est, song) {
  const errs = song.lines.map((l, i) => Math.abs(est[i] - l.startSec));
  // right stanza: the start lies in [stanza's first true start − 1 s, next stanza's first true start)
  const sts = stanzaOf(song.lines), first = new Map(); song.lines.forEach((l, i) => { if (!first.has(sts[i])) first.set(sts[i], l.startSec); });
  const order = [...first.keys()];
  const inSt = song.lines.map((l, i) => { const k = order.indexOf(sts[i]), a = first.get(sts[i]) - 1, b = k + 1 < order.length ? first.get(order[k + 1]) : Infinity; return est[i] >= a && est[i] < b; });
  const s = errs.slice().sort((a, b) => a - b);
  return { med: s[s.length >> 1], w05: errs.filter((e) => e <= 0.5).length / errs.length, w1: errs.filter((e) => e <= 1).length / errs.length, w2: errs.filter((e) => e <= 2).length / errs.length, st: inSt.filter(Boolean).length / errs.length, errs };
}
const t0 = Date.now();
for (const song of songs) {
  const score0 = { ...song.sc, tempo: song.bpm, bars: song.sc.bars.map((b) => ({ ...b, section: null })) };
  const parsed = E.parseLyrics(song.sheet);
  const row = [];
  for (const c of CONDS) {
    const x = withCond(song, c);
    const ph = E.voicedPhrases(x, SR, OPTS);
    // even: syllables spread over first→last sung second
    const syl = song.lines.map((l) => E.countSyllables(l.text)), S = syl.reduce((a, b) => a + b, 0);
    const a = ph.length ? ph[0].startSec : 0, b = ph.length ? ph[ph.length - 1].endSec : song.dur; let cum = 0;
    const even = syl.map((n) => { const t = a + ((b - a) * cum) / S; cum += n; return t; });
    const m = E.alignLyrics(parsed, score0, { samples: x, sampleRate: SR }, { ...OPTS, bpm: song.bpm });
    if (m.lines.length !== song.lines.length) { console.log(`  ${song.name}: sheet has ${m.lines.length} lines, truth ${song.lines.length} — skipped`); continue; }
    for (const [meth, est] of [["even", even], ["aligned", m.lines.map((l) => l.startSec)]]) {
      const r = score(est, song), A = acc[(song.chorale ? "chorales" : "songs") + "/" + c + "/" + meth];
      A.med.push(r.med); A.w05.push(r.w05); A.w1.push(r.w1); A.w2.push(r.w2); A.st.push(r.st); A.all.push(...r.errs);
      if (meth === "aligned") row.push(`${c} med ${r.med.toFixed(2)} ≤1s ${(100 * r.w1).toFixed(0)}% st ${(100 * r.st).toFixed(0)}%`);
    }
    if (SHOW) console.log("    phrases " + ph.map((p) => p.startSec.toFixed(1) + "-" + p.endSec.toFixed(1)).join(" "));
    if (SHOW) console.log("    " + c + "\n      true " + song.lines.map((l) => l.startSec.toFixed(1)).join(" ") + "\n      est  " + m.lines.map((l) => l.startSec.toFixed(1)).join(" "));
  }
  console.log(`${song.name.padEnd(36)} ${String(song.lines.length).padStart(3)} lines  ${row.join("  ·  ")}`);
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
console.log(`\n${SPLIT}: ${songs.length} songs (${songs.reduce((a, s) => a + s.lines.length, 0)} lines) · ${((Date.now() - t0) / 1000).toFixed(0)} s · opts ${JSON.stringify(OPTS)}`);
console.log("| set | condition | method | median err s | ≤ 0.5 s | ≤ 1 s | ≤ 2 s | right stanza | pooled ≤ 1 s |\n|---|---|---|---|---|---|---|---|---|");
for (const set of ["songs", "chorales"]) for (const c of CONDS) for (const m of METHODS) { const A = acc[set + "/" + c + "/" + m]; if (!A.med.length) continue; console.log(`| ${set} (${A.med.length}) | ${c} | ${m} | ${mean(A.med).toFixed(2)} | ${(100 * mean(A.w05)).toFixed(1)} | ${(100 * mean(A.w1)).toFixed(1)} | ${(100 * mean(A.w2)).toFixed(1)} | ${(100 * mean(A.st)).toFixed(1)} | ${(100 * A.all.filter((e) => e <= 1).length / A.all.length).toFixed(1)} |`); }
