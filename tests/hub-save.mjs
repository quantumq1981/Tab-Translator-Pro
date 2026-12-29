/* Save to Band Maverick Pro (2026-12-28, contract: chord-sheet-maker/docs/HANDOFF-CONTRACT.md, blhq:inbox:v1): the vendored
 * family files, what hubChart sends, the song reference that travels with a file, and the page wiring. The browser round
 * trip over all four apps is Band Maverick Pro's tools/ui-audit/hub-e2e.js. */
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm"; import crypto from "node:crypto"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, "..");
globalThis.DOMParser = (await import("@xmldom/xmldom")).DOMParser;
const enginePath = path.join(here, ".engine.hubsave.mjs");
fs.writeFileSync(enginePath, fs.readFileSync(path.join(repo, "engine.tsx"), "utf8"));
const E = await import(enginePath + "?t=" + Date.now());
const read = (f) => fs.readFileSync(path.join(repo, f), "utf8");
const ui = read("TabDecoderPro.tsx"), index = read("index.html"), pages = read(".github/workflows/pages.yml");
let passes = 0, failures = 0;
const expect = (c, m) => { if (c) passes++; else { failures++; console.log("FAIL:", m); } };

// ---- the vendored files: unedited, one version, usable as browser scripts
const win = { crypto: globalThis.crypto, setTimeout, clearTimeout }; win.self = win; win.window = win; vm.createContext(win);
for (const name of ["family-contract.js", "family-inbox.js"]) {
  const src = read("vendor/" + name), m = src.match(/family-contract-stamp: version=([^;]+); src-sha256=([0-9a-f]{64}); body-sha256=([0-9a-f]{64})/);
  const body = src.slice(src.indexOf("'use strict';\n") + "'use strict';\n".length);
  expect(m && crypto.createHash("sha256").update(body).digest("hex") === m[3], `vendor/${name} was edited by hand: regenerate it in chord-sheet-maker`);
  vm.runInContext(src, win);
  expect(m && m[1] === win.FamilyContract.FAMILY_CONTRACT_VERSION, `vendor/${name} is the contract's version`);
}
const FC = win.FamilyContract;
expect(typeof win.FamilyInbox.sendToHub === "function", "the inbox can send");
const FIX = path.join(here, "fixtures/family-contract");
for (const f of fs.readdirSync(FIX)) {
  const [channel, kind] = f.split("."), r = FC.readEnvelope(channel, fs.readFileSync(path.join(FIX, f), "utf8"));
  expect(r.ok === (kind === "valid"), `golden fixture ${f}: ${r.ok ? "read" : r.reason}`);
}

// ---- what a chart becomes
const gp = new Uint8Array(fs.readFileSync(path.join(repo, "blue-sky.gp")));
const score = await E.parseGuitarProOrXML(gp, "blue-sky.gp", true, 1);
const key = E.analyzeKey(score);
const chart = E.hubChart(score, { title: "Blue Sky.gp", key, tempo: 100.4, overrides: { "3.0": "A7" } });
const json = (x) => JSON.stringify(x);
const partName = score.parts[1].name;
expect(json(chart.song) === json({ title: "Blue Sky", key: "E", bpm: 100, timeSig: "2/4" }), "song details: " + json(chart.song));
expect(chart.artifacts.map((a) => a.format).join() === "csmpn,svg" && chart.artifacts[1].role === "stage" && !chart.artifacts[0].role, "a chart to edit and a grid for the stage");
expect(chart.artifacts.every((a) => a.name.startsWith(`Blue Sky - ${partName}.`)), "file names carry the part: " + chart.artifacts.map((a) => a.name).join(", "));
expect(/^Title: Blue Sky\n/.test(chart.artifacts[0].text) && /\bA7\b/.test(chart.artifacts[0].text), "the CSMPN has the title and the user's chord edit");
expect(/^<svg /.test(chart.artifacts[1].text) && chart.artifacts[1].text.includes(">A7<") && chart.artifacts[1].text.includes("Key E"), "the grid has the edit and the key");
// readable on a phone: chord names at least 12 px tall once the grid is drawn 374 px wide, and never into the next chord
const sizes = (svg) => { const w = +svg.match(/viewBox="0 0 (\d+)/)[1]; return { w, chords: [...svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)" font-size="([\d.]+)" font-weight="700" fill="#111">([^<]+)</g)].filter((m) => m[2] !== "34").map((m) => ({ x: +m[1], y: m[2], fs: +m[3], n: m[4].length })) }; };
const stage = sizes(chart.artifacts[1].text);
expect(stage.chords.filter((c) => c.fs === 20).length > 20 && (20 * 374) / stage.w >= 12, `chords ${(20 * 374 / stage.w).toFixed(1)} px on a phone`);
const packed = E.scoreToGridSVG({ timeSig: [4, 4], bars: [1, 2, 3, 4].map((n) => ({ number: n, timeSig: [4, 4], events: ["Ebmaj7", "F#m7b5", "Bb7sus4", "Abm7/Gb"].slice(0, n).map((symbol, i) => ({ symbol, beat: i })) })) }, { width: stage.w });
const p4 = sizes(packed).chords.sort((a, b) => a.x - b.x);
expect(p4.length === 10 && p4.every((c, i) => !p4[i + 1] || c.x + c.n * c.fs * 0.6 <= p4[i + 1].x + 0.5), "one to four chords in a bar never run into each other");
const other = E.hubChart(await E.parseGuitarProOrXML(gp, "blue-sky.gp", true, 0), { title: "Blue Sky.gp" });
expect(other.artifacts[0].name !== chart.artifacts[0].name, "another part has another name (it must not replace this one)");
expect(!("key" in other.song) && !("bpm" in other.song), "nothing invented: no key or tempo when none is given");

// ---- titles keep their dots; names are safe; odd values left out
const small = { source: "chart", timeSig: [4, 4], bars: [{ number: 1, timeSig: [4, 4], events: [{ symbol: "C", beat: 0, durBeats: 4, midis: [48, 52, 55] }] }] };
expect(E.hubChart(small, { title: "St. Louis Blues" }).song.title === "St. Louis Blues", "a dot in a title is not an extension");
expect(E.hubChart(small, { title: "Mr. P.C.musicxml" }).song.title === "Mr. P.C", "only a known extension goes");
expect(E.hubChart(small, { title: "AC/DC: Live?" }).artifacts[0].name === "AC DC Live.csmpn", "file names are safe: " + E.hubChart(small, { title: "AC/DC: Live?" }).artifacts[0].name);
expect(E.hubChart(small, {}).song.title === "Untitled" && !("artist" in E.hubChart(small, {}).song), "no title → Untitled; no composer → no artist");
expect(E.hubChart(small, { title: "x", composer: " Dickey Betts " }).song.artist === "Dickey Betts", "the composer is the artist");
expect(!("bpm" in E.hubChart(small, { title: "x", tempo: NaN }).song) && !("bpm" in E.hubChart(small, { title: "x", tempo: 9 }).song), "a silly tempo is left out");
let threw = ""; try { E.hubChart({ timeSig: [4, 4], bars: [{ number: 1, events: [] }] }, { title: "x" }); } catch (e) { threw = e.message; }
expect(/no chords/.test(threw), "an empty chart is refused with a sentence");

// two parts with one name (two guitars) must not share file names: Band Maverick Pro would take the second for a newer copy of the first
const twins = (partIndex, names) => ({ ...small, partIndex, parts: names.map((name, index) => ({ index, name })) });
const fileOf = (i, names) => E.hubChart(twins(i, names), { title: "Peg" }).artifacts.map((a) => a.name).join("|");
expect(fileOf(0, ["Guitar", "Guitar", "Bass"]) !== fileOf(1, ["Guitar", "Guitar", "Bass"]), "two parts called Guitar keep separate files: " + fileOf(1, ["Guitar", "Guitar", "Bass"]));
expect(fileOf(0, ["Guitar", "Bass"]) === "Peg - Guitar.csmpn|Peg - Guitar.svg", "a name that is unique stays as it is");
expect(new Set([0, 1, 2, 3].map((i) => fileOf(i, ["Gtr 1/2", "Gtr 1:2", "gtr 1 2", "Gtr"]))).size === 4, "names that only differ in characters a file name can't hold, or in case, too");
expect(new Set([0, 1].map((i) => fileOf(i, ["G".repeat(130) + "a", "G".repeat(130) + "b"]))).size === 2, "and very long ones");
expect(/^Peg - Guitar \(part 2\)\.csmpn/.test(fileOf(1, ["Guitar", "Guitar"])), "the part's number tells them apart");

// ---- the contract takes it, with the song reference, and reads it back
const hub = { app: "bandleaderhq", bandId: "band_1", songId: "s_9" };
const sender = { source: "tab-translator-pro", hub };
const env = FC.buildHubInboxEnvelope(chart, sender);
expect(env.ok, "buildHubInboxEnvelope accepts it: " + (env.reason || "ok"));
const back = FC.readHubInboxEnvelope(env.json);
expect(back.ok && back.value.song.key === "E" && back.value.artifacts.length === 2 && back.value.hub.songId === "s_9", "and reads it back whole: " + (back.reason || ""));

// ---- the two older hand-offs carry the reference too
const editEnv = E.buildEditEnvelope({ title: "Blue Sky", alphatex: "\\title \"x\" .", hub });
expect(FC.readEditEnvelope(json(editEnv)).ok && FC.readEditEnvelope(json(editEnv)).value.hub.songId === "s_9", "csm:edit:v1 with a hub reference passes the contract");

// ---- the UI
const slice = (a, b) => ui.slice(ui.indexOf(a), ui.indexOf(b, ui.indexOf(a)));
const save = slice("const saveToHub", "const bump = (d)");
expect(/hubChart\(tscore, \{ overrides: ovT/.test(save) && /FamilyInbox\.sendToHub\(chart, \{ source: "tab-translator-pro", hub \}\)/.test(save), "saves the chart on screen (transposed, edited) with its song");
expect(/r\.hubOpen/.test(save) && /window\.location\.assign\(r\.url\)/.test(save) && /setHubBusy\(false\)/.test(save), "an open Band Maverick Pro tab gets it, otherwise this tab goes there; the button always comes back");
expect(/<button onClick=\{saveToHub\} disabled=\{hubBusy\}[\s\S]{0,700}?"Save to Band Maverick Pro"/.test(ui), "Share has Save to Band Maverick Pro");
expect(/<HubContext\.Provider value=\{hubCtx\}>/.test(ui) && /useContext\(HubContext\)\.hubFor\(from\)/.test(ui), "a chart asks which song its FILE came from");
const tie = { hub, name: "image.jpg" };
expect(E.hubForFile(tie, "image.jpg") === hub && E.hubForFile(tie, "other.jpg") === null && E.hubForFile(tie, "") === null && E.hubForFile(null, "image.jpg") === null, "only the file that arrived with a song has it");
expect(E.hubTieAfterPick(tie, "image.jpg") === null && E.hubTieAfterPick(tie, "other.jpg") === tie && E.hubTieAfterPick(null, "x") === null, "a file picked under the same name is another file (every iPhone photo can be image.jpg)");
expect((ui.match(/untieFile\(f\.name\)/g) || []).length === 2 && /if \(!e\.sent && onPicked\) onPicked\(f\.name\)/.test(ui) && /onPicked=\{untieFile\}/.test(ui), "every picker (PDF, score, Scan) ends the tie of a file with that name");
expect(/setFileName\(f\.name\)/.test(ui) && /<ChartPanel score=\{score\} from=\{fileName\}/.test(ui) && /onChart\(\{[^}]*from: fileName/.test(ui), "Scan looks its song up by the whole file name, and hands it to a linked recording");
expect((ui.match(/<ChartPanel [^>]*?from=\{/g) || []).length >= 4, "PDF, score, scan and linked charts say which file they came from");
expect(/buildEditEnvelope\(\{ title, alphatex: t\.text, hub \}\)/.test(ui), "Edit in Chord Sheet Maker carries the song");
expect(/readDecodeEnvelope\(/.test(ui), "an arriving file is read through the contract");

// ---- the page and the deploy
const at = (s) => index.indexOf(s);
expect(at("react-dom.production.min.js") > 0 && at('<script defer src="./vendor/family-contract.js">') > at("react-dom.production.min.js") && at('<script defer src="./vendor/family-inbox.js">') > at('./vendor/family-contract.js"></script>') - 1 && at('./vendor/family-inbox.js"') < at("window.__TTP_ENGINE_URL__"), "index.html loads the contract, then the inbox, in order, before the app");
expect(/cp vendor\/family-contract\.js vendor\/family-inbox\.js _site\/vendor\//.test(pages), "the deploy ships both");

fs.rmSync(enginePath, { force: true });
console.log(`hub-save: ${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
