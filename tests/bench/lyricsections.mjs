/* lyricsections.mjs — does knowing the lyrics improve song-structure detection? (2026-12-06)
 *
 * detectSections names sections from the audio alone (repetition + a pop template). sectionsWithLyrics
 * adds a timed lyric: repeated words = chorus, new words over the same music = verse, no singing =
 * intro / instrumental / outro. This bench measures both on songs whose form is known.
 *
 * Two sets:
 *   · SYNTHETIC — rendered songs with a known form (intro / verse / pre-chorus / chorus / bridge /
 *     instrumental / outro), guitar + bass + pad + a sung line (organ voice) + a lead in solos. In half of
 *     them the verse and the chorus use the SAME chord loop (the case the audio can't name), and how much
 *     the chorus arrangement differs from the verse is random. Lyrics are invented words: the chorus sings
 *     the same lines each time (sometimes repeating one inside, A B A C), verses new lines.
 *     dev = seeds 0…23, test = seeds 1000…1023 (independent songs, same generator).
 *   · REAL SCORES (read once, never tuned on) — the Guitar Pro files that carry lyrics AND section
 *     markers (Heart-Shaped Box, Black Cow, Hotel California): every pitched part rendered, the lyric
 *     track as the organ voice, truth = the file's markers, lyrics timed on the score's own clock.
 *
 * Lyric conditions: "words" = the lines' text and times, no section names; "asr" = the same text as a
 * speech model might write it (15 % words substituted, 8 % dropped, 5 % inserted, line times ±0.35 s,
 * 10 % of lines run together); "labels" = a sheet that names its sections ([Verse] / [Chorus]).
 *
 * Metrics (mean over tracks): boundary F at ±3 s (MIREX), role accuracy (every 0.5 s: the section's
 * role vs the truth role among Intro / Verse / Pre-Chorus / Chorus / Bridge / Instrumental / Outro),
 * and verse/chorus accuracy (the same, only where the truth is a verse or a chorus).
 *
 *   node tests/bench/lyricsections.mjs --split dev [--variants audio,words,asr,labels] [--opts '{"lyricPrune":false}']
 *   node tests/bench/lyricsections.mjs --split test
 *   node tests/bench/lyricsections.mjs --split real */
import fs from "node:fs"; import path from "node:path";
import * as L from "./lib.mjs";
const E = await L.loadEngine();
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const SR = 16000;
const SPLIT = arg("split", "dev");
const VARIANTS = arg("variants", "audio,words,asr,labels").split(",");
const OPTS = JSON.parse(arg("opts", "{}"));
const ROLES = ["Intro", "Verse", "Pre-Chorus", "Chorus", "Bridge", "Instrumental", "Outro"];
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

/* ---------------- synthetic songs ---------------- */
const LOOPS = [["I", "V", "vi", "IV"], ["vi", "IV", "I", "V"], ["I", "IV", "V", "IV"], ["ii", "V", "I", "vi"], ["I", "vi", "IV", "V"], ["IV", "I", "V", "vi"], ["I", "iii", "IV", "V"], ["vi", "V", "IV", "V"], ["IV", "V", "iii", "vi"], ["I", "V", "IV", "IV"]];
const DEG = { I: [0, 0], ii: [2, 1], iii: [4, 1], IV: [5, 0], V: [7, 0], vi: [9, 1] };
const FORMS = [
  [["Intro", 4], ["Verse", 8], ["Chorus", 8], ["Verse", 8], ["Chorus", 8], ["Bridge", 8], ["Chorus", 8], ["Outro", 4]],
  [["Intro", 4], ["Verse", 8], ["Pre-Chorus", 4], ["Chorus", 8], ["Verse", 8], ["Pre-Chorus", 4], ["Chorus", 8], ["Instrumental", 8], ["Chorus", 8], ["Outro", 4]],
  [["Verse", 8], ["Chorus", 8], ["Verse", 8], ["Chorus", 8], ["Bridge", 8], ["Chorus", 8], ["Chorus", 8]],
  [["Intro", 4], ["Verse", 8], ["Verse", 8], ["Chorus", 8], ["Verse", 8], ["Chorus", 8], ["Instrumental", 8], ["Chorus", 8], ["Outro", 4]],
];
function synthSong(seed) {
  const R = L.rng(seed + 17);
  const pick = (a) => a[Math.floor(R() * a.length)];
  const key = Math.floor(R() * 12), bpm = 84 + Math.floor(R() * 44), beat = 60 / bpm, bar = 4 * beat;
  const form = pick(FORMS);
  const loops = LOOPS.slice().sort(() => R() - 0.5);
  const same = R() < 0.5, contrast = 0.3 + 0.7 * R();
  const prog = { Verse: loops[0], Chorus: same ? loops[0] : loops[1], "Pre-Chorus": loops[2], Bridge: loops[3] };
  prog.Instrumental = R() < 0.5 ? prog.Verse : prog.Chorus; prog.Intro = prog.Chorus; prog.Outro = prog.Chorus;
  const total = form.reduce((a, [, b]) => a + b, 0) * bar + 2;
  const out = new Float32Array(Math.ceil(total * SR));
  // vocabulary of invented words
  const syl = ["la", "mo", "ri", "ka", "ten", "so", "vi", "dan", "el", "ou", "mar", "ne", "pa", "lu", "sha", "go", "rin", "ta", "be", "fe"];
  const words = []; for (let i = 0; i < 320; i++) { let w = ""; const n = 1 + Math.floor(R() * 3); for (let k = 0; k < n; k++) w += pick(syl); words.push(w); }
  const line = () => { const n = 5 + Math.floor(R() * 4); const a = []; for (let i = 0; i < n; i++) a.push(pick(words)); return a.join(" "); };
  const chorusLines = (() => { const a = line(), b = line(), c = line(), d = line(); return R() < 0.4 ? [a, b, a, c] : [a, b, c, d]; })();
  const preLines = [line(), line()];
  const truth = [], lyric = [];
  let t = 0;
  for (const [role, nb] of form) {
    truth.push({ role, startSec: t, endSec: t + nb * bar });
    const loop = prog[role];
    const sung = !["Intro", "Instrumental", "Outro"].includes(role);
    const lines = role === "Chorus" ? chorusLines : role === "Pre-Chorus" ? preLines : sung ? Array.from({ length: nb / 2 }, line) : [];
    for (let b = 0; b < nb; b++) {
      const [root, minor] = DEG[loop[b % 4]];
      const r = 48 + ((key + root) % 12), third = r + (minor ? 3 : 4), fifth = r + 7;
      const t0 = t + b * bar;
      const lay = { Intro: [0.45, 0, 0, 0], Verse: [0.45, 0.55, 0, 0], "Pre-Chorus": [0.55, 0.6, 0.15, 0], Chorus: [0.45 + 0.35 * contrast, 0.6 + 0.15 * contrast, 0.45 * contrast, 0], Bridge: [0, 0.5, 0.35, 0.55], Instrumental: [0.55, 0.6, 0, 0], Outro: [0.45, 0, 0.3, 0] }[role];
      const eighths = role === "Chorus" && contrast > 0.6;
      const hits = eighths ? 8 : 4;
      for (let h = 0; h < hits; h++) {
        const s0 = Math.floor((t0 + h * (bar / hits)) * SR), len = Math.floor((bar / hits) * SR * 0.95);
        if (lay[0]) [r + 12, third + 12, fifth + 12, r + 24].forEach((m, j) => L.pluck(out, SR, s0 + j * 40, len, mtof(m), (lay[0] * (0.8 + 0.3 * R())) / 3, R, { bright: 0.5, pickPos: 0.12 }));
      }
      if (lay[1]) for (let h = 0; h < 2; h++) L.bassNote(out, SR, Math.floor((t0 + h * 2 * beat) * SR), Math.floor(2 * beat * SR * 0.9), mtof(r - 12), lay[1] * 0.5);
      if (lay[2]) [third + 12, fifth + 12, r + 24].forEach((m) => L.organNote(out, SR, Math.floor(t0 * SR), Math.floor(bar * SR), mtof(m), lay[2] * 0.15));
      if (lay[3]) [r + 12, third + 12, fifth + 12].forEach((m, j) => L.pianoNote(out, SR, Math.floor((t0 + j * beat) * SR), Math.floor(beat * 2 * SR), mtof(m), lay[3] * 0.25));
      if (role === "Instrumental") for (let h = 0; h < 8; h++) L.pluck(out, SR, Math.floor((t0 + h * beat / 2) * SR), Math.floor(beat / 2 * SR), mtof(pick([r, third, fifth]) + 24), 0.25, R, { bright: 0.8, pickPos: 0.1 });
      // the sung line: one chord tone per beat (organ voice), only in sung bars
      if (sung) for (let h = 0; h < 4; h++) if (R() < 0.8) L.organNote(out, SR, Math.floor((t0 + h * beat) * SR), Math.floor(beat * SR * 0.9), mtof(pick([r, third, fifth]) + 12 + (R() < 0.5 ? 12 : 0)), 0.12);
    }
    const stanza = truth.length - 1;   // a pasted sheet has a blank line between sections
    lines.forEach((text, k) => { const st = t + k * 2 * bar + (R() * 0.4 - 0.25); lyric.push({ text, startSec: Math.max(0, st), endSec: st + 2 * bar * 0.85, section: role, stanza }); });
    t += nb * bar;
  }
  let pk = 0; for (const x of out) pk = Math.max(pk, Math.abs(x)); for (let i = 0; i < out.length; i++) out[i] *= 0.8 / (pk || 1);
  return { name: `synth-${seed}${same ? "-same" : ""}`, audio: out, duration: total, truth, lyric, words };
}

/* ---------------- real scores ---------------- */
const REAL = ["Nirvana - Heart Shaped Box.gp5", "Steely Dan - Black Cow.gp", "The Eagles - Hotel California.gp5"];
const roleOfMarker = (m) => { const s = String(m || "").toLowerCase(); if (/pre-?verse/.test(s)) return "Instrumental"; return E.sectionRole(m) || "Instrumental"; };
async function realSong(f) {
  const bytes = new Uint8Array(fs.readFileSync(path.join(L.repo, f)));
  const first = await E.parseGuitarProOrXML(bytes, f, true);
  const ps = []; for (const p of first.parts) ps.push({ score: p.index === first.partIndex ? first : await E.parseGuitarProOrXML(bytes, f, true, p.index), name: p.name, drum: !!p.drum, index: p.index });
  const s0 = first, bt = E.scoreBarTempos(s0, s0.tempo) || s0.bars.map(() => s0.tempo || 100);
  const barSec = [], barQ = []; { let t = 0, q = 0; s0.bars.forEach((b, i) => { barSec.push(t); barQ.push(q); const [n, d] = b.timeSig || s0.timeSig || [4, 4]; t += ((n * 4) / d) * (60 / bt[i]); q += (n * 4) / d; }); barSec.push(t); }
  const trueSec = (q) => { let i = barQ.length - 1; while (i > 0 && barQ[i] > q + 1e-9) i--; return barSec[i] + (q - barQ[i]) * (60 / bt[i]); };
  const LEN = barSec[barSec.length - 1] + 1;
  const mix = new Float32Array(Math.ceil(LEN * SR));
  const lyrTrack = first.lyrics.track;
  for (const p of ps) {
    if (p.drum || E.scorePartRole(p) === "drums") continue;
    const role = E.scorePartRole(p), inst = p.index === lyrTrack ? "organ" : role === "bass" ? "bass" : role === "piano" ? "piano" : "guitar";
    const r = L.renderPart(E, p.score, { sr: SR, instrument: inst, seed: 3 + p.index, fromSec: 0, maxSec: LEN });
    if (!r) continue;
    const g = p.index === lyrTrack ? 1.4 : 0.6;
    for (let i = 0; i < Math.min(r.audio.length, mix.length); i++) mix[i] += g * r.audio[i];
  }
  let pk = 0; for (const x of mix) pk = Math.max(pk, Math.abs(x)); for (let i = 0; i < mix.length; i++) mix[i] *= 0.8 / (pk || 1);
  // truth: each marker opens a section; bars before the first marker are the intro
  const marks = s0.bars.map((b, i) => (b.section ? { i, role: roleOfMarker(b.section) } : null)).filter(Boolean);
  if (!marks.length || marks[0].i > 0) marks.unshift({ i: 0, role: "Intro" });
  const truth = marks.map((m, k) => ({ role: m.role, startSec: barSec[m.i], endSec: k + 1 < marks.length ? barSec[marks[k + 1].i] : LEN }));
  const syl = E.scoreLyricSyllables(first, { unroll: false });
  const map = E.lyricMapFromSyllables(syl, trueSec);
  const words = [...new Set(map.lines.flatMap((l) => E.lyricTokens(l.text)))];
  return { name: f.replace(/\.gp.*$/, ""), audio: mix, duration: LEN, truth, lyric: map.lines.map((l) => ({ text: l.text, startSec: l.startSec, endSec: l.endSec, section: l.section, stanza: l.stanza })), words };
}

/* ---------------- lyric conditions ---------------- */
function lyricFor(song, cond, seed) {
  const R = L.rng(seed * 31 + 7);
  if (cond === "labels") return { lines: song.lyric.map((l) => ({ ...l })) };
  const lines = song.lyric.map((l) => ({ text: l.text, startSec: l.startSec, endSec: l.endSec }));
  // "words" = a pasted sheet: its blank lines (stanzas) are kept; "asr" has none
  if (cond === "words") return { lines: song.lyric.map((l) => ({ text: l.text, startSec: l.startSec, endSec: l.endSec, stanza: l.stanza })) };
  // asr: what a speech model might write
  const out = [];
  for (const l of lines) {
    const w = [];
    for (const t of l.text.split(/\s+/)) {
      const x = R(); if (x < 0.08) continue;
      w.push(x < 0.23 ? song.words[Math.floor(R() * song.words.length)] : t);
      if (R() < 0.05) w.push(song.words[Math.floor(R() * song.words.length)]);
    }
    const j = R() * 0.7 - 0.35;
    out.push({ text: w.join(" "), startSec: Math.max(0, l.startSec + j), endSec: l.endSec + j });
  }
  for (let i = 0; i + 1 < out.length; i++) if (R() < 0.1) { out[i].text += " " + out[i + 1].text; out[i].endSec = out[i + 1].endSec; out.splice(i + 1, 1); }
  return { lines: out };
}

/* ---------------- metrics ---------------- */
function boundaryF(est, truth, tol = 3) {
  const e = est.slice(1).map((s) => s.startSec), g = truth.slice(1).map((s) => s.startSec);
  const used = new Set(); let hit = 0;
  for (const x of e) { let bi = -1, bd = tol + 1e-9; g.forEach((y, i) => { if (!used.has(i) && Math.abs(x - y) <= bd) { bd = Math.abs(x - y); bi = i; } }); if (bi >= 0) { used.add(bi); hit++; } }
  const P = e.length ? hit / e.length : g.length ? 0 : 1, Rc = g.length ? hit / g.length : 1;
  return P + Rc ? (2 * P * Rc) / (P + Rc) : 0;
}
const roleAt = (secs, t) => { for (const s of secs) if (t >= s.startSec && t < s.endSec) return s.role; return null; };
function roleAcc(est, truth, dur, only) {
  let n = 0, ok = 0;
  for (let t = 0.25; t < dur; t += 0.5) { const g = roleAt(truth, t); if (!g || (only && !only.includes(g))) continue; n++; if (roleAt(est, t) === g) ok++; }
  return n ? ok / n : null;
}

/* ---------------- run ---------------- */
const songs = [];
if (SPLIT === "real") { for (const f of REAL) songs.push(await realSong(f)); }
else { const only = arg("seeds"); const seeds = only ? only.split(",").map(Number) : SPLIT === "test" ? Array.from({ length: 24 }, (_, i) => 1000 + i) : Array.from({ length: 24 }, (_, i) => i); for (const s of seeds) songs.push(synthSong(s)); }
const acc = {}; for (const v of VARIANTS) acc[v] = { bf: [], role: [], vc: [] };
const dist = new Map();
const t0 = Date.now();
for (const [k, song] of songs.entries()) {
  // the audio reading doesn't depend on the lyrics: cached per song (bench/.cache, gitignored)
  const cf = path.join(L.here, ".cache", `lyrsec-${SPLIT}-${song.name}.json`);
  let audio = null;
  try { audio = JSON.parse(fs.readFileSync(cf, "utf8")); } catch (_) {}
  if (!audio) { audio = E.detectSections(song.audio, SR, { ...E.SECTION_SENSITIVITY.balanced }); fs.mkdirSync(path.dirname(cf), { recursive: true }); fs.writeFileSync(cf, JSON.stringify(audio)); }
  for (const g of song.truth) dist.set(g.role, (dist.get(g.role) || 0) + (g.endSec - g.startSec));
  const row = [];
  for (const v of VARIANTS) {
    const r = v === "audio" ? audio : E.sectionsWithLyrics(audio, lyricFor(song, v, k), { ...E.SECTION_SENSITIVITY.balanced, duration: song.duration, ...OPTS });
    const bf = boundaryF(r.sections, song.truth), ra = roleAcc(r.sections, song.truth, song.duration), vc = roleAcc(r.sections, song.truth, song.duration, ["Verse", "Chorus"]);
    acc[v].bf.push(bf); acc[v].role.push(ra); if (vc != null) acc[v].vc.push(vc);
    row.push(`${v} ${(100 * bf).toFixed(0)}/${(100 * ra).toFixed(0)}/${vc == null ? "–" : (100 * vc).toFixed(0)}`);
    if (process.argv.includes("--show") && v !== "audio") { console.log("   ", v, r.sections.map((s) => `${s.startSec.toFixed(0)}:${s.label}`).join(" ")); if (r.lyrics) console.log("    blocks", r.lyrics.blocks.map((b) => `${b.startSec.toFixed(0)}-${b.endSec.toFixed(0)}${b.repeated ? "R" + b.family : ""}`).join(" ")); }
  }
  if (process.argv.includes("--show")) console.log("    truth", song.truth.map((s) => `${s.startSec.toFixed(0)}:${s.role}`).join(" "), "\n    audio", audio.sections.map((s) => `${s.startSec.toFixed(0)}:${s.label}`).join(" "));
  console.log(`${song.name.padEnd(30)} ${row.join("  ·  ")}`);
  if (process.argv.includes("--sims")) { const r = E.sectionsWithLyrics(audio, lyricFor(song, "words", k), { duration: song.duration, ...OPTS }); for (const s of r.sections) if (s.verseSim != null) console.log(`      sim ${s.verseSim} est ${s.role} truth ${roleAt(song.truth, (s.startSec + s.endSec) / 2)}`); }
  if (process.argv.includes("--dump")) for (const l of E.lyricStructure(lyricFor(song, VARIANTS[VARIANTS.length - 1], k), OPTS).lines) console.log(`      ${l.startSec.toFixed(1).padStart(6)} ${l.inRun ? "R" : " "}${l.matches} ${l.text}`);
}
const mean = (a) => (a.length ? (100 * a.reduce((x, y) => x + y, 0)) / a.length : NaN);
// majority: the role filling the most time on THIS split's truth for real, dev's for synthetic (same generator)
const total = [...dist.values()].reduce((a, b) => a + b, 0);
const maj = [...dist.entries()].sort((a, b) => b[1] - a[1])[0];
console.log(`\n${SPLIT}: ${songs.length} songs · ${((Date.now() - t0) / 1000).toFixed(0)} s · opts ${JSON.stringify(OPTS)}`);
console.log("| | boundary F ±3 s | role acc | verse/chorus acc |\n|---|---|---|---|");
console.log(`| chance (1/${ROLES.length}) | — | ${(100 / ROLES.length).toFixed(1)} | 50.0 |`);
console.log(`| majority (${maj[0]}) | — | ${(100 * maj[1] / total).toFixed(1)} | — |`);
for (const v of VARIANTS) console.log(`| ${v === "audio" ? "audio only (shipped)" : "+ lyrics: " + v} | ${mean(acc[v].bf).toFixed(1)} | ${mean(acc[v].role).toFixed(1)} | ${mean(acc[v].vc).toFixed(1)} |`);
