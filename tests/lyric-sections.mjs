/* SONG STRUCTURE FROM LYRICS suite (2026-12-06):
 *   · lyricTokens / lyricLineSimilarity / sectionRole;
 *   · lyricStructure: repeated runs → blocks → families; A B A C choruses stay whole; a garbled edge line
 *     rejoins its chorus; runs never cross a break; back-to-back choruses stay two; stanzas cut blocks;
 *     a sheet that names its sections;
 *   · sectionsWithLyrics on a hand-made audio result: verse vs chorus named from the words when the audio
 *     can't tell them apart, boundaries moved to the first sung word, intro / outro / long tail, the bridge
 *     from the audio features, a written sheet used as written, no mutation, too few lines = unchanged;
 *   · detectSections end to end with opts.lyrics; the UI contract.
 * Accuracy lives in tests/bench/lyricsections.mjs — see CLAUDE.md "Song structure from lyrics". */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..");
globalThis.DOMParser = (await import("@xmldom/xmldom")).DOMParser;
const enginePath = path.join(here, ".engine.lyricsections.mjs");
fs.writeFileSync(enginePath, fs.readFileSync(path.join(repo, "engine.tsx"), "utf8"));
const E = await import(enginePath + "?t=" + Date.now());
const uiSrc = fs.readFileSync(path.join(repo, "TabDecoderPro.tsx"), "utf8");

let failures = 0, passes = 0;
const expect = (cond, msg) => { if (cond) passes++; else { failures++; console.error("FAIL:", msg); } };
const section = (name) => console.log(`\n— ${name}`);

section("tokens, similarity, roles");
expect(E.lyricTokens("I'm Gonna — LOVE you, café!").join(" ") === "im gonna love you cafe", "tokens: lower case, no punctuation or accents");
expect(E.lyricTokens("사랑해 너를 नमस्ते दुनिया").length === 4, `Korean and Hindi words are kept whole (got ${E.lyricTokens("사랑해 너를 नमस्ते दुनिया")})`);
expect(E.lyricTokens("我爱你 愛してる").join(" ") === "我 爱 你 愛 し て る", "Chinese / Japanese: one token per character");
expect(E.lyricLineSimilarity(E.lyricTokens("我爱你我爱你"), E.lyricTokens("我爱你 我爱你")) === 1, "a repeated Chinese line matches itself");
expect(E.lyricLineSimilarity(E.lyricTokens("Я люблю тебя"), E.lyricTokens("я люблю тебя")) === 1 && E.lyricTokens("Я люблю тебя").length === 3, "Cyrillic words are tokens");
expect(E.lyricLineSimilarity(["a", "b", "c", "d"], ["a", "b", "c", "d"]) === 1, "identical lines = 1");
expect(Math.abs(E.lyricLineSimilarity(["a", "b", "c", "d"], ["a", "b", "x", "y"]) - 0.5) < 1e-9, "half the words = 0.5");
expect(E.lyricLineSimilarity([], ["a"]) === 0, "empty line = 0");
const roles = { "Verse 2": "Verse", "1st Verse": "Verse", "CHORUS": "Chorus", "Refrain": "Chorus", "Pre-Chorus": "Pre-Chorus", "Prechorus 2": "Pre-Chorus", "Bridge": "Bridge", "Middle 8": "Bridge", "Intro": "Intro", "Outro": "Outro", "Piano Solo": "Instrumental", "Interlude": "Instrumental", "": null, "Section": null };
for (const [k, v] of Object.entries(roles)) expect(E.sectionRole(k) === v, `sectionRole("${k}") = ${v} (got ${E.sectionRole(k)})`);

/* a song: lines every 4 s; V = new words, C = the chorus words */
const W = "alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima mike november oscar papa quebec romeo sierra tango uniform victor whiskey xray yankee zulu".split(" ");
let wi = 0;
const fresh = () => { const a = []; for (let k = 0; k < 6; k++) a.push(W[wi++ % W.length] + (Math.floor(wi / W.length) || "")); return a.join(" "); };
const CHO = ["we sing the chorus line one", "and this is chorus line two", "the third line of the chorus", "and the chorus ends right here"];
function song(form, opts = {}) {
  const lines = []; let t = opts.start || 8, stanza = 0;
  for (const part of form) {
    if (part === "I") { t += 16; continue; }                       // 16 s of playing
    const txt = part === "C" ? (opts.chorus || CHO) : part === "B" ? [fresh(), fresh(), fresh(), fresh()] : [fresh(), fresh(), fresh(), fresh()];
    txt.forEach((x, k) => lines.push({ text: x, startSec: t + 4 * k, endSec: t + 4 * k + 3.4, ...(opts.stanzas ? { stanza } : {}), ...(opts.labels ? { section: { V: "Verse", C: "Chorus", B: "Bridge" }[part] } : {}) }));
    t += 16; stanza++;
  }
  return { lines };
}

section("lyricStructure");
{
  const ly = E.lyricStructure(song(["V", "C", "V", "C"]));
  const rep = ly.blocks.filter((b) => b.repeated), uni = ly.blocks.filter((b) => !b.repeated);
  expect(rep.length === 2 && rep[0].family === rep[1].family, "the two choruses: repeated, one family");
  expect(uni.length === 2 && uni[0].family !== uni[1].family, "the two verses: unrepeated, each its own family");
  expect(rep[0].startSec === 24 && rep[0].endSec === 39.4, `chorus block 24–39.4 s (got ${rep[0].startSec}–${rep[0].endSec})`);
}
{
  const abac = ["the hook line comes around", "a second line in between", "the hook line comes around", "and a closing line for it"];
  const ly = E.lyricStructure(song(["V", "C", "V", "C", "V", "C"], { chorus: abac }));
  const rep = ly.blocks.filter((b) => b.repeated);
  expect(rep.length === 3 && rep.every((b) => b.lines.length === 4), `an A B A C chorus stays one 4-line block each time (got ${rep.map((b) => b.lines.length)})`);
}
{
  const s = song(["V", "C", "V", "C", "V", "C"]);
  s.lines[4].text = "we zing duh corus lion won";                   // the first chorus's first line, garbled
  const on = E.lyricStructure(s, { edgeJoin: true });
  const first = on.blocks.find((b) => b.startSec >= 23.9 && b.startSec <= 24.1);
  expect(first && first.repeated && first.lines.length === 4, "edgeJoin: a garbled first line rejoins its chorus");
  const off = E.lyricStructure(s);
  expect(!off.blocks.some((b) => b.startSec === 24 && b.lines.length === 4), "…by default it stays with the verse (opt-in rule)");
  // a garbled LONE line between a break and the chorus joins it by default (joinStray)
  const s2 = song(["V", "C", "V", "C", "V", "C"], { stanzas: true });
  s2.lines[4].text = "we zing duh corus lion won"; s2.lines[4].stanza = s2.lines[5].stanza;
  const j = E.lyricStructure(s2).blocks.find((b) => b.startSec >= 23.9 && b.startSec <= 24.1);
  expect(j && j.repeated && j.lines.length === 4, "joinStray: a lone garbled line next to its chorus joins it");
  const jo = E.lyricStructure(s2, { joinStray: false }).blocks.find((b) => b.startSec >= 23.9 && b.startSec <= 24.1);
  expect(!(jo && jo.lines.length === 4), "…and doesn't with joinStray:false");
}
{
  // the bug the bench found: with an instrumental break between choruses, a run that forgives one line
  // could jump from one chorus's end into the next chorus and cut the verse in the wrong place
  const abac = ["the hook line comes around", "a second line in between", "the hook line comes around", "and a closing line for it"];
  const ly = E.lyricStructure(song(["V", "C", "V", "C", "I", "C"], { chorus: abac }), { joinStray: false });   // joinStray would mend the bad cut
  const rep = ly.blocks.filter((b) => b.repeated), uni = ly.blocks.filter((b) => !b.repeated);
  expect(rep.length === 3 && rep.every((b) => b.lines.length === 4) && uni.every((b) => b.lines.length === 4), `runs never cross a break (chorus / verse blocks ${ly.blocks.map((b) => b.lines.length)})`);
}
{
  const ly = E.lyricStructure(song(["V", "C", "C", "V", "C"]));
  const rep = ly.blocks.filter((b) => b.repeated);
  expect(rep.length === 3 && rep.every((b) => b.lines.length === 4), `two choruses back to back stay two blocks (got ${rep.map((b) => b.lines.length)})`);
}
{
  const plain = E.lyricStructure(song(["V", "V", "C", "V", "C"]));
  const st = E.lyricStructure(song(["V", "V", "C", "V", "C"], { stanzas: true }));
  expect(plain.blocks.filter((b) => !b.repeated).length === 2, "two verses in a row with no break: one block");
  expect(st.blocks.filter((b) => !b.repeated).length === 3, "…two blocks when a stanza break separates them");
}
{
  const ly = E.lyricStructure(song(["V", "C", "V", "C"], { labels: true }));
  expect(ly.labelled && ly.blocks.map((b) => b.role).join(" ") === "Verse Chorus Verse Chorus", `a labelled sheet: roles from its names (got ${ly.blocks.map((b) => b.role)})`);
}

/* a hand-made audio result: the audio can't tell verse from chorus (one letter, "Chorus 1…"), boundaries
 * 2–3 s off the true section starts, per-beat features with the bridge sounding different */
function fakeAudio(form, opts = {}) {
  const dur = 8 + form.length * 16 + (opts.tail || 8);
  const beats = []; for (let t = 0; t < dur; t += 0.5) beats.push(+t.toFixed(3));
  const starts = [0]; let t = 8; for (const p of form) { starts.push(t + (opts.off ?? 2.5)); t += 16; } starts.push(t + 1);
  const sections = starts.map((s, i) => ({ index: i, letter: "A", startSec: s, endSec: i + 1 < starts.length ? starts[i + 1] : dur, energy: 1, confidence: 0.5, role: "Chorus", label: `Chorus ${i + 1}` }));
  const featOf = (tt) => { let k = Math.floor((tt - 8) / 16); const p = k >= 0 && k < form.length ? form[k] : "I"; return p === "B" ? [0, 0, 1, 0.2] : [1, 0.1, 0, 0.2]; };
  return { audio: { bpm: 120, beats, boundaries: sections.slice(1).map((s) => s.startSec), sections, novelty: [], beatFeatures: beats.map(featOf) }, dur };
}
const roleAt = (secs, t) => (secs.find((s) => t >= s.startSec && t < s.endSec) || {}).role;

section("sectionsWithLyrics");
{
  const form = ["V", "C", "V", "C", "B", "C"];
  const { audio, dur } = fakeAudio(form);
  const before = JSON.stringify(audio);
  const r = E.sectionsWithLyrics(audio, song(form), { duration: dur });
  expect(JSON.stringify(audio) === before, "the audio result is not mutated");
  const mids = form.map((_, k) => 8 + 16 * k + 8);
  expect(mids.map((m) => roleAt(r.sections, m)).join(" ") === "Verse Chorus Verse Chorus Bridge Chorus", `roles from the words (got ${mids.map((m) => roleAt(r.sections, m)).join(" ")})`);
  expect(roleAt(r.sections, 2) === "Intro", "unsung opening = Intro");
  expect(roleAt(r.sections, dur - 1) === "Outro", "unsung short ending = Outro");
  const starts = r.sections.map((s) => s.startSec);
  expect(form.every((_, k) => starts.some((s) => Math.abs(s - (8 + 16 * k)) < 0.01)), `every section starts on its first sung word (got ${starts.join(", ")})`);
  expect(r.sections.filter((s) => s.role === "Chorus").every((s, _, a) => s.letter === a[0].letter), "the choruses share one letter");
  expect(r.sections.map((s) => s.label).includes("Verse 2") && r.sections.map((s) => s.label).includes("Chorus 3"), "repeats numbered (Verse 2, Chorus 3)");
  expect(r.lyrics && r.lyrics.lines === 24, "the result says how many lyric lines it used");
}
{
  const form = ["V", "C", "V", "C", "V", "C"];
  const { audio, dur } = fakeAudio(form);
  const r = E.sectionsWithLyrics(audio, song(form), { duration: dur });
  expect(!r.sections.some((s) => s.role === "Bridge"), "a verse after a chorus that sounds like the verses is not a bridge");
  const noFeat = E.sectionsWithLyrics({ ...audio, beatFeatures: undefined }, song(["V", "C", "V", "C", "B", "C"]), { duration: dur });
  expect(noFeat.sections.length > 0, "works without beat features (older results)");
}
{
  const form = ["V", "C", "V", "C"];
  const { audio, dur } = fakeAudio(form, { tail: 70 });
  const r = E.sectionsWithLyrics(audio, song(form), { duration: dur });
  const last = r.sections[r.sections.length - 1];
  expect(last.role === "Instrumental" && r.sections.filter((s) => s.startSec > 70).length === 1, `a 70 s unsung tail is one Instrumental section (got ${last.role})`);
}
{
  const form = ["V", "V", "C", "V", "C"];
  const { audio, dur } = fakeAudio(form);
  const r = E.sectionsWithLyrics(audio, song(form, { labels: true, stanzas: true }), { duration: dur });
  const mids = form.map((_, k) => 8 + 16 * k + 8);
  expect(mids.map((m) => roleAt(r.sections, m)).join(" ") === "Verse Verse Chorus Verse Chorus", "a labelled sheet: roles as written");
  expect(r.sections.filter((s) => s.role === "Verse").length === 3, "two [Verse] stanzas in a row stay two sections");
  expect(r.sections.some((s) => s.label === "Verse"), "the sheet's own names are kept (\"Verse\", not \"Verse 1\")");
}
{
  // the same, from a pasted sheet through parseLyrics → alignLyrics: two "[Verse]" headers in a row number their
  // stanzas from 0 each, so the stanza alone can't tell them apart — the section index must ride through the alignment
  const form = ["V", "V", "C", "V", "C"];
  const { audio, dur } = fakeAudio(form);
  const ch = "we sing the chorus line one\nand this is chorus line two\nthe third chorus line is here\nand the chorus ends right here";
  const vs = (n) => [1, 2, 3, 4].map((k) => `verse ${n} line ${k} has words ${n * 10 + k}`).join("\n");
  const sheet = `[Verse]\n${vs(1)}\n\n[Verse]\n${vs(2)}\n\n[Chorus]\n${ch}\n\n[Verse]\n${vs(3)}\n\n[Chorus]\n${ch}\n`;
  const bars = Array.from({ length: 40 }, (_, i) => ({ number: i + 1, timeSig: [4, 4], events: [{ symbol: "C", beat: 0, durBeats: 4, qbeat: 0, qdur: 4, midis: [60, 64, 67] }] }));
  const m = E.alignLyrics(E.parseLyrics(sheet), { timeSig: [4, 4], tempo: 120, bars }, null, {});
  expect(m.lines.length === 20 && m.lines[4].sectionIndex === 1 && m.lines[0].sectionIndex === 0, "alignLyrics keeps each line's section index");
  const timed = { lines: m.lines.map((l, i) => ({ ...l, startSec: 8 + 16 * Math.floor(i / 4) + 4 * (i % 4), endSec: 8 + 16 * Math.floor(i / 4) + 4 * (i % 4) + 3.5 })) };
  const ly = E.lyricStructure(timed);
  expect(ly.blocks[0].lines.length === 4 && ly.blocks[1].lines[0] === 4, `the two [Verse] stanzas are two blocks (got ${ly.blocks.map((b) => b.lines.length)})`);
  const r = E.sectionsWithLyrics(audio, timed, { duration: dur });
  expect(r.sections.filter((s) => s.role === "Verse").length === 3, `pasted sheet: two [Verse] in a row stay two sections (got ${r.sections.map((s) => s.label)})`);
}
{
  const { audio, dur } = fakeAudio(["V", "C"]);
  const few = { lines: song(["V"]).lines.slice(0, 3) };
  expect(E.sectionsWithLyrics(audio, few, { duration: dur }) === audio, "fewer than 4 lyric lines: the audio result, unchanged");
  expect(E.sectionsWithLyrics(audio, null, { duration: dur }) === audio, "no lyrics: unchanged");
}

section("detectSections with opts.lyrics");
{
  // 8 s intro, then V C V C at 120 bpm: same chords (C G Am F) all through, the chorus only a little louder
  const SR = 16000, form = ["V", "C", "V", "C"], dur = 8 + 16 * form.length + 6;
  const x = new Float32Array(dur * SR);
  const CH = [[48, 52, 55], [43, 47, 50], [45, 48, 52], [41, 45, 48]];
  for (let b = 0; b * 2 < dur; b++) {
    const t0 = b * 2, k = Math.floor((t0 - 8) / 16), loud = k >= 0 && k < form.length && form[k] === "C" ? 1.3 : 1;
    for (const m of CH[b % 4]) { const f = 440 * Math.pow(2, (m - 69) / 12); for (let i = 0; i < 2 * SR && (t0 * SR + i) < x.length; i++) { const tt = i / SR; x[t0 * SR + i] += 0.05 * loud * Math.exp(-tt * 1.5) * (Math.sin(2 * Math.PI * f * tt) + 0.4 * Math.sin(4 * Math.PI * f * tt)); } }
  }
  const plain = E.detectSections(x, SR, {});
  expect(Array.isArray(plain.beatFeatures) && plain.beatFeatures.length > 0, "detectSections returns per-beat features");
  const withL = E.detectSections(x, SR, { lyrics: song(form) });
  const mids = form.map((_, k) => 8 + 16 * k + 8);
  expect(mids.map((m) => roleAt(withL.sections, m)).join(" ") === "Verse Chorus Verse Chorus", `end to end: verse / chorus over identical chords (got ${mids.map((m) => roleAt(withL.sections, m)).join(" ")})`);
  expect(JSON.stringify(E.detectSections(x, SR, {}).sections) === JSON.stringify(plain.sections), "no lyrics: sections unchanged (deterministic)");
}

section("UI contract");
expect(/lyrics: lyr\.map/.test(uiSrc) && /detectSectionsOffThread\(s\.cur, s\.sr, opts\)/.test(uiSrc), "the Audio panel passes the lyrics to the section detector");
const sl = uiSrc.slice(uiSrc.indexOf("const secLyrics"), uiSrc.indexOf("const secLyrics") + 900);
expect(/linkLyrics/.test(sl) && /_lyrKey\(name \|\| "Audio stem", "lyricmap"\)/.test(sl), "the lyrics come from the score link, else the chart's aligned lyric sheet");
expect(/source !== "grid"/.test(sl), "a sheet spread over the bars (no timing evidence) is not used");
expect(/m\.lines\.length >= 4/.test(sl), "too few lines: not used");
expect(/onUseLyr=\{setUseLyr\}/.test(uiSrc) && /aria-pressed=\{!!useLyr\}/.test(uiSrc) && /Named from \{lyrInfo\.lines\} lyric lines/.test(uiSrc), "the section editor: a Use-lyrics switch and a line saying what named the sections");

fs.unlinkSync(enginePath);
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
