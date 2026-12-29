/* Guards for the scan → chart → recording → Chord Sheet Maker Pro workflow, as reworked on 2026-12-18 after the owner's
 * report on a piano / vocal PDF (Rockin' Around the Christmas Tree, A♭ major):
 *   - the sheet's own chords on the recording's timing (engine sheetChordsOnLink) — the recording only gives WHEN, and
 *     only the places it clearly plays something else are listed; "Sheet" is a scanned chart's default
 *   - ONE key control: choosing a key transposes the chart (KeyTransposeSelect); naming the key without moving anything
 *     is "Written in" in Chart settings
 *   - the chart editor: a chord on an empty beat (insertChordOverrides), the key's chords as suggestions (diatonicChords),
 *     "change every copy", a section by bar (applySectionOverrides), ✎ instead of "*" (which read as a sharp)
 *   - sections detected in audio move onto the bar where the harmony changes (snapSectionsToChanges)
 *   - the Scan review: approving is visible (the row leaves "To review", a toast, a count), the chart marks unchecked chords
 * The text-layer repair (drawn ♭ / ♯, split qualities, grand-staff bar lines) is guarded in pdf-text.mjs. */
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { loadEngine } from "./bench/lib.mjs";
const E = await loadEngine();
const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const ui = fs.readFileSync(path.join(repo, "TabDecoderPro.tsx"), "utf8");
let pass = 0, fail = 0;
const expect = (ok, msg) => { if (ok) pass++; else { fail++; console.log("  ✗ " + msg); } };
const V = (s) => E.chordChartVoicing(s);

// ---- a chord chart (as Scan builds it) and a link (as linkScoreToAudio returns it) -----------------------------------
const chart = E.chordChartScore([
  { number: 1, timeSig: [4, 4], chords: [{ x: 0.05, symbol: "Ab6", midis: V("Ab6") }] },
  { number: 2, timeSig: [4, 4], chords: [{ x: 0.05, symbol: "Eb", midis: V("Eb") }, { x: 0.3, symbol: "Db", midis: V("Db") }, { x: 0.55, symbol: "Cm", midis: V("Cm") }, { x: 0.8, symbol: "Bbm", midis: V("Bbm") }] },
  { number: 3, timeSig: [4, 4], chords: [] },                                              // holds Bbm
]);
expect(JSON.stringify(chart.bars[1].events.map((e) => e.beat)) === "[0,1,2,3]", `four chords in a 4/4 bar are beats 1 2 3 4 (${chart.bars[1].events.map((e) => e.beat)})`);
{ // the old collision: a late first chord pushed the last two onto beat 4
  const c2 = E.chordChartScore([{ number: 1, timeSig: [4, 4], chords: [{ x: 0.45, symbol: "C" }, { x: 0.6, symbol: "D" }, { x: 0.8, symbol: "E" }, { x: 0.95, symbol: "F" }].map((c) => ({ ...c, midis: V(c.symbol) })) }]);
  expect(new Set(c2.bars[0].events.map((e) => e.beat)).size === 4, `chords never share a beat (${c2.bars[0].events.map((e) => e.beat)})`);
}
// 0.5 s per quarter; the recording plays bar 1, bar 2, bar 3, then bar 1 again (a repeat), starting at 1.0 s
const beatTimes = Array.from({ length: 21 }, (_, i) => 1 + 0.5 * i);
const link = { ok: true, transpose: 0, beatTimes, bars: [0, 1, 2, 0].map((src, k) => ({ index: k, srcIdx: src, sourceBar: src + 1, q0: 4 * k, q1: 4 * k + 4, timeSig: [4, 4] })) };
const ev = E.sheetChordsOnLink(link, chart);
const names = ev.map((e) => `${e.symbol}@${e.startSec}`).join(" ");
expect(names === "Ab6@1 Eb@3 Db@3.5 Cm@4 Bbm@4.5 Ab6@7", `the sheet's chords on the recording's timing, in played order, a held chord merged (${names})`);
expect(Math.abs(ev.find((e) => e.symbol === "Bbm").durSec - 2.5) < 1e-6, "a chord held through the next bar lasts until the next chord");
expect(ev.every((e) => e.fromSheet && e.reviewed && e.prob === 1 && !e.ambiguous), "every sheet chord is reviewed and certain (the Pro vocabulary leaves it as written)");
expect(E.sheetChordsOnLink({ ...link, transpose: 2 }, chart)[0].symbol === "Bb6", "a recording 2 semitones up moves the sheet into its key");
expect(E.sheetChordsOnLink(link, chart, { offsetBeats: 1 })[0].startSec === 1.5, "the beat nudge moves every chord");
{ // what the recording plays: only a clear, long, confident difference is listed
  const heard = [
    { symbol: "Ab", startSec: 1, durSec: 2, prob: 0.9 },          // Ab6 heard thinner (same root, major) → agrees
    { symbol: "Gm7", startSec: 3, durSec: 0.5, prob: 0.8 },       // under Eb → differs
    { symbol: "F", startSec: 3.5, durSec: 0.5, prob: 0.3 },       // under Db, unsure → not listed
    { symbol: "Cm", startSec: 4, durSec: 0.5, prob: 0.9 },
    { symbol: "E", startSec: 4.5, durSec: 0.4, prob: 0.9 },        // a moment under the 2.5 s Bbm → not a difference
    { symbol: "Fm7", startSec: 7, durSec: 2, prob: 0.9 },          // the repeat's Ab6 named from F: the same four notes
  ];
  const ev2 = E.sheetChordsOnLink(link, chart, { heard });
  const dis = ev2.filter((e) => e.disagree).map((e) => `${e.symbol}→${e.heardSymbol}`);
  expect(JSON.stringify(dis) === JSON.stringify(["Eb→Gm7"]), `only clear differences are listed (${JSON.stringify(dis)})`);
  const eb = ev2.find((e) => e.disagree);
  expect(eb && eb.symbol === "Eb" && eb.ambiguous && eb.reviewed && eb.alternatives.length === 1 && eb.alternatives[0].heard && eb.alternatives[0].symbol === "Gm7", "a difference keeps the sheet's chord, with what the recording plays one tap away");
  // the sheet's chords are not the user's edits: only a pick that changes one is (else every Sheet re-link — Chords follow,
  // the ◀ beat ▶ nudge — was held behind "removes your N chord edits" with no edit made)
  expect(ev2.every((e) => e.sheetSymbol === e.symbol), "every sheet chord remembers the sheet's own name");
  const ei = ev2.indexOf(eb), picked = E.commitChordChoices(ev2, [{ index: ei, symbol: "Gm7" }]), kept = E.commitChordChoices(ev2, [{ index: ei, symbol: "Eb" }]);
  const edits = (evs) => evs.filter((e) => e && e.reviewed && !(e.fromSheet && e.symbol === e.sheetSymbol)).length;
  expect(edits(ev2) === 0 && edits(kept) === 0 && edits(picked) === 1, `taking the recording's chord is one edit; the sheet as placed, or kept, is none (${edits(ev2)}/${edits(kept)}/${edits(picked)})`);
}
expect(E.sheetChordsOnLink(null, chart).length === 0 && E.sheetChordsOnLink(link, null).length === 0, "no link / no chart → no events");
{ // a no-chord is the STOP of the chord before it: C on beat 1 + N.C. on beat 3 stays two beats of C (Codex on #206)
  const nc = E.chordChartScore([{ number: 1, timeSig: [4, 4], chords: [{ x: 0.05, symbol: "C", midis: V("C") }, { x: 0.55, symbol: "—", midis: [], noChord: true }] }, { number: 2, timeSig: [4, 4], chords: [{ x: 0.05, symbol: "G", midis: V("G") }] }]);
  const lk = { ok: true, transpose: 0, beatTimes: Array.from({ length: 12 }, (_, i) => 1 + 0.5 * i), bars: [0, 1].map((k) => ({ index: k, srcIdx: k, q0: 4 * k, q1: 4 * k + 4, timeSig: [4, 4], sec: 1 + 2 * k, endSec: 3 + 2 * k, bpm: 120 })) };
  const evn = E.sheetChordsOnLink(lk, nc, { heard: [{ symbol: "F", startSec: 2, durSec: 1, prob: 0.9 }] });
  expect(evn.map((e) => e.symbol).join(" ") === "C — G" && !evn[1].disagree, `a no-chord stays an event and is never a review row (${evn.map((e) => e.symbol)})`);
  const lc = E.linkedChartScore(lk, evn, {}), b1 = lc.bars[0].events.map((e) => `${e.symbol}@${e.beat}/${e.durBeats}`).join(" ");
  expect(b1 === "C@0/2 —@2/2", `the linked chart keeps the sheet's stop (${b1})`);
}
// the link chart built from them keeps the sheet's names
{
  const sc = E.linkedChartScore({ ...link, bars: link.bars.map((b) => ({ ...b, sec: 1 + 2 * b.index, endSec: 3 + 2 * b.index, bpm: 120 })) }, ev, { useSharp: true });
  expect(sc && sc.bars[1].events.map((e) => e.symbol).join(" ") === "Eb Db Cm Bbm" && sc.bars[3].events[0].symbol === "Ab6", "the linked chart shows the sheet's chords bar by bar");
}

// ---- the chart editor ------------------------------------------------------------------------------------------------
{
  const s1 = E.insertChordOverrides(chart, { "1.2": "Fm7", "1.0": "G6", "2.1": "Xyz", "3.2": "N.C." });
  const b1 = s1.bars[0].events.map((e) => `${e.symbol}@${e.beat}/${e.durBeats}${e.inserted ? "+" : ""}`).join(" ");
  expect(b1 === "Ab6@0/2 Fm7@2/2+", `a chord typed on an empty beat is inserted, the chord before it now ends there (${b1})`);
  expect(s1.bars[2].events.some((e) => e.inserted && e.symbol === "—"), "N.C. on an empty beat inserts a no-chord");
  expect(s1.bars[1] === chart.bars[1], "a relabel or a name that isn't a chord inserts nothing (the bar is untouched)");
  expect(E.insertChordOverrides(chart, { "2.1": "Gm" }) === chart, "nothing inserted → the same score object");
  expect(chart.bars[0].events.length === 1, "insertChordOverrides never mutates");
  { // the chord added last in a bar carries through the bars that only hold, as the recording link gives it (Codex on #206)
    const hc = E.chordChartScore([{ number: 1, timeSig: [4, 4], chords: [{ x: 0.05, symbol: "C", midis: V("C") }] }, { number: 2, timeSig: [4, 4], chords: [] }, { number: 3, timeSig: [4, 4], chords: [] }, { number: 4, timeSig: [4, 4], chords: [{ x: 0.05, symbol: "F", midis: V("F") }] }]);
    const sh = (sc) => sc.bars.map((b) => b.events.map((e) => e.symbol).join(" ")).join(" | ");
    const a = sh(E.insertChordOverrides(hc, { "1.2": "G" })), b = sh(E.chordChartWithOverrides(hc, { "1.2": "G" }));
    expect(a === "C G | G | G | F" && a === b, `held bars after an added chord hold it — the chart and the link agree (${a} / ${b})`);
    expect(!E.insertChordOverrides(hc, { "1.2": "G" }).bars.some((x) => "_ins" in x), "no working flag leaks into the score");
  }
  const w = E.chordChartWithOverrides(chart, { "1.2": "Fm7" });
  expect(w.bars[0].events.some((e) => e.symbol === "Fm7"), "the Scan chart's edits (linked to a recording) include added chords");
}
expect(E.diatonicChords({ tonic: 8, mode: "major" }).join(" ") === "Ab Bbm Cm Db Eb Fm Gdim Eb7", "the key's chords, spelled for the key (A♭ major)");
expect(E.diatonicChords({ tonic: 9, mode: "minor" }).slice(0, 7).join(" ") === "Am Bdim C Dm Em F G" && E.diatonicChords({ tonic: 9, mode: "minor" }).includes("E7"), "minor keys: natural minor + the harmonic V / V7");
expect(E.diatonicChords(null).length === 0, "no key → no suggestions");

// ---- sections on the chord changes --------------------------------------------------------------------------------
{
  const mk = (rows) => ({ timeSig: [4, 4], bars: rows.map((r, i) => ({ number: i + 1, timeSig: [4, 4], ...(r[1] ? { section: r[1] } : {}), events: r[0] ? [{ symbol: r[0], beat: 0, durBeats: 4, midis: [] }] : [] })) });
  const sc = mk([["Ab6", "Intro"], ["Fm"], ["Db"], ["Eb"], ["Eb", "Verse"], ["Ab6"], ["Ab6"], ["Eb7"], [null], ["Eb7", "Chorus"], ["Ab6"], ["Db", "Bridge"]]);
  const r = E.snapSectionsToChanges(sc), at = r.bars.map((b, i) => (b.section ? `${i + 1}:${b.section}` : "")).filter(Boolean).join(" ");
  expect(at === "1:Intro 6:Verse 11:Chorus 12:Bridge", `a section on a bar holding the chord before moves to where the harmony changes; one already there stays (${at})`);
  expect(E.snapSectionsToChanges(mk([["C"], ["G"]])) !== null, "a chart with no sections passes through");
  const crowd = E.snapSectionsToChanges(mk([["C", "A"], ["C", "B"], ["C"], ["C"]]));
  expect(crowd.bars.filter((b) => b.section).length === 2, "no label is lost when nothing nearby changes");
  const o = E.applySectionOverrides(r, { 2: "Pre", 11: "" }), at2 = o.bars.map((b, i) => (b.section ? `${i + 1}:${b.section}` : "")).filter(Boolean).join(" ");
  expect(at2 === "1:Intro 2:Pre 6:Verse 12:Bridge", `sections set and removed by bar (${at2})`);
  expect(E.applySectionOverrides(r, {}) === r, "no section edits → the same score");
}

// ---- unchecked scan chords show "?" on the chart ---------------------------------------------------------------------
{
  const c = E.chordChartScore([{ number: 1, timeSig: [4, 4], chords: [{ x: 0, symbol: "C", midis: V("C"), prob: 0.6 }, { x: 0.5, symbol: "G", midis: V("G"), prob: 0.95 }] }, { number: 2, timeSig: [4, 4], chords: [] }]);
  expect(c.bars[0].events[0].uncertain && !c.bars[0].events[1].uncertain && !c.bars[1].events[0].uncertain, "a chord read under 0.8 is uncertain on the chart; a sure one and a held bar are not");
}

// ---- UI contracts ------------------------------------------------------------------------------------------------------
const chartPanel = ui.slice(ui.indexOf("function ChartPanel("), ui.indexOf("function KeyTransposeSelect("));
expect(/<KeyTransposeSelect C=\{C\} k=\{key\} semis=\{semis\} setSemis=\{setSemis\} \/>/.test(chartPanel), "the toolbar's key control is KeyTransposeSelect (choosing a key transposes)");
const kts = ui.slice(ui.indexOf("function KeyTransposeSelect("), ui.indexOf("function KeyPicker("));
expect(/onChange=\{\(e\) => setSemis\(\+e\.target\.value\)\}/.test(kts) && /keyNameForKey/.test(kts) && /as written/.test(kts), "each option is a key the chart moves to (named Db / Ab / F#), the written key marked");
const kp = ui.slice(ui.indexOf("function KeyPicker("), ui.indexOf("function MelodicNudge("));
expect(/Written in \$\{auto\} \(detected\)/.test(kp) && /renames only/.test(kp) && !/Key: auto/.test(kp), "Chart settings' key picker is \"Written in\" — it renames, the toolbar transposes");
const lead = ui.slice(ui.indexOf("function LeadSheetView("), ui.indexOf("/* Grid view: the compact"));
expect(!/edited \? "\*"/.test(lead) && /✎<\/sup>/.test(lead), "an edited chord is marked ✎, never \"*\" (it read as a sharp: G6*)");
expect(/data-chart-editor/.test(lead) && /fontSize: 16/.test(lead) && /aria-label=\{`add a chord on beat/.test(lead), "the editor row (16 px field — no iOS zoom) and + on every empty beat");
expect(/all \{copies\} “\{cur\}”/.test(lead) && /No chord/.test(lead) && /suggest\.filter/.test(lead), "change every copy, no chord, one-tap suggestions");
expect(/Section starts at bar \{bar\.number\}/.test(lead) && /SECTION_NAMES\.map/.test(lead), "a section can be set at any bar from the editor");
expect(/Clear all chord edits/.test(chartPanel) && /label: "Undo", fn: \(\) => setOverrides\(before\)/.test(chartPanel), "Chart settings clears every chord edit, with Undo");
expect(/insertChordOverrides\(applyScoreEdits\(/.test(chartPanel) && /applySectionOverrides\(/.test(chartPanel), "added chords and section edits are in the score every view and export reads");
expect(/proFirst && \(/.test(chartPanel) && /if \(proRef\) proRef\.current = sendToPro/.test(chartPanel) && /composer \? \{ composer \}/.test(chartPanel), "a scanned chart offers Open in Chord Sheet Maker Pro first (title, composer, key, edits)");
const audio = ui.slice(ui.indexOf("function AudioImport("));
expect(/_usePref\("ttp:linkFollowChart", "score"/.test(ui) && /isChartLink \? chartFollow : scoreFollow/.test(audio), "a scanned chart links on \"Sheet\" by default; a score file keeps its own setting");
expect(/sheetChordsOnLink\(lr\.link, lf\.file\.parts\[0\]\.score, \{ heard: lr\.events/.test(audio) && /LINK_FOLLOW\[sheet \? "recording" : lf\.follow\]/.test(audio), "Sheet mode places the sheet's chords; the recording is read with the sheet as a light hint only, to find real differences");
expect(/snapSectionsToChanges\(applySectionsToScore\(/.test(audio), "detected sections snap to chord changes on the audio chart");
expect(/const chordEdits = Object\.keys\(overrides \|\| \{\}\)\.length \+ raw\.filter\(\(e\) => e && e\.reviewed && !\(e\.fromSheet && e\.symbol === e\.sheetSymbol\)\)\.length \+ cuts;/.test(audio), "the edit count leaves out the sheet's own chords (a Sheet re-link isn't held for edits never made)");
const panel = ui.slice(ui.indexOf("function ScoreLinkPanel("), ui.indexOf("function AudioImport("));
expect(/isSheet \? "SHEET" : "SCORE"/.test(panel) && /Your sheet's chords/.test(panel) && /Chords early or late\?/.test(panel), "the link panel says \"sheet\" for a scan, explains what Sheet does, and nudges the timing a beat");
const review = ui.slice(ui.indexOf("function ChordReview("), ui.indexOf("/* ---- SECTION EDITOR"));
expect(/<Ico n="page" \/>\{" your sheet"\}/.test(review) && /<Ico n="listen" \/>\{` heard/.test(review) && /sounds different from your sheet/.test(review), "review rows name your sheet's chord and what the recording plays — never a bare \"score\"");
const scan = ui.slice(ui.indexOf("function ScanPanel("), ui.indexOf("function LyricsPanel("));
expect(/applySectionOverrides\(chordChartWithOverrides\(score, ovr\), secOv\)/.test(scan) && /\}, \[score, ovr, secOv\]\)/.test(scan) && /sectionOverrides=\{secOv\} setSectionOverrides=\{setSecOv\}/.test(scan) && /setSectionOverrides \? sectionOverrides/.test(chartPanel), "sections set on Scan's chart are kept by Scan and published with it (they reach a recording link and Pro — Codex on #206)");
expect(/proRef=\{proRef\} proFirst composer=\{doc && doc\.artist\}/.test(scan) && /optional — play this chart with a recording/.test(scan), "Scan's chart goes to Pro first; linking a recording is optional");
const row = ui.slice(ui.indexOf("function ScanReviewRow("), ui.indexOf("function ScanPanel("));
expect(/rebuilt from ♭ \/ ♯ the PDF draws as shapes/.test(scan) && /drawn \{it\.rebuilt/.test(row), "the status line and the rows say which chords were rebuilt from drawn ♭ / ♯");

const pkg = fs.readFileSync(path.join(repo, "tests/package.json"), "utf8");
expect(/node scan-workflow\.mjs/.test(pkg), "this file runs in npm test");
console.log(`scan-workflow: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
