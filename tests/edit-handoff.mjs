/* W3 part 3 (2026-12-12): ✎ Edit in Chord Sheet Maker — the csm:edit:v1 envelope (contract:
 * chord-sheet-maker/docs/HANDOFF-CONTRACT.md). Engine builder + UI wiring guards. With a sibling
 * chord-sheet-maker checkout, the real-app round trip is bench/edit-handoff-e2e.mjs. */
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url"; import { createRequire } from "node:module";
const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, "..");
globalThis.DOMParser = (await import("@xmldom/xmldom")).DOMParser;
const enginePath = path.join(here, ".engine.edithandoff.mjs");
fs.writeFileSync(enginePath, fs.readFileSync(path.join(repo, "engine.tsx"), "utf8"));
const E = await import(enginePath + "?t=" + Date.now());
const ui = fs.readFileSync(path.join(repo, "TabDecoderPro.tsx"), "utf8");
let passes = 0, failures = 0;
const expect = (c, m) => { if (c) passes++; else { failures++; console.log("FAIL:", m); } };

// ---- the envelope
expect(E.EDIT_HANDOFF_KEY === "csm:edit:v1", "key is csm:edit:v1");
const FC = createRequire(import.meta.url)("../vendor/family-contract.js");
expect(FC.channelUrl("edit", "https://quantumq1981.github.io") === "https://quantumq1981.github.io/chord-sheet-maker/?import=edit", "opens Chord Sheet Maker with ?import=edit");
expect(FC.channelUrl("chart", "https://bandmaverickpro.com") === "https://bandmaverickpro.com/charts/?import=handoff", "short paths on the family site");
const env = E.buildEditEnvelope({ title: " Blue Sky ", alphatex: "\\title \"x\" .", createdAt: "2026-12-12T00:00:00Z" });
expect(JSON.stringify(env) === JSON.stringify({ v: 1, source: "tab-translator-pro", createdAt: "2026-12-12T00:00:00Z", title: "Blue Sky", alphatex: "\\title \"x\" .", open: "write" }), "envelope shape: " + JSON.stringify(env));
expect(E.buildEditEnvelope({ alphatex: "x", open: "chart" }).open === "chart" && E.buildEditEnvelope({ alphatex: "x", open: "?" }).open === "write", "open: write by default, chart when asked");
expect(E.buildEditEnvelope({ alphatex: "x" }).title === "Tab" && typeof E.buildEditEnvelope({ alphatex: "x" }).createdAt === "string", "title + time defaults");
let threw = ""; try { E.buildEditEnvelope({ alphatex: "  " }); } catch (e) { threw = e.message; }
expect(/no tab to send/.test(threw), "an empty tab is refused with a sentence");

// ---- a real file's tab goes in it (Blue Sky .gp → scoreToAlphaTex, the Tab view's text)
const gp = path.join(repo, "blue-sky.gp");
if (fs.existsSync(gp)) {
  const score = await E.parseGuitarProOrXML(new Uint8Array(fs.readFileSync(gp)), "blue-sky.gp", true, 1);
  const tex = E.scoreToAlphaTex(score, { title: "Blue Sky", tempo: 100 });
  const e2 = E.buildEditEnvelope({ title: "Blue Sky", alphatex: tex });
  expect(e2.alphatex.includes("\\tuning") && JSON.parse(JSON.stringify(e2)).alphatex === tex, "a Guitar Pro part's AlphaTex survives JSON");
} else expect(false, "blue-sky.gp fixture present");

// ---- UI wiring
const send = ui.slice(ui.indexOf("const sendToEditor"), ui.indexOf("const bump = (d)"));
expect(/tabTex\.text \? tabTex : makeTex\(\)/.test(send), "sends the same AlphaTex the Tab view draws");
expect(/writeEditHandoff\(buildEditEnvelope\(/.test(send) && /window\.location\.assign\(familyUrl\("edit"\)\)/.test(send), "writes the envelope, then same-tab navigation");
expect(/onClick=\{sendToEditor\}/.test(ui) && /Edit in Chord Sheet Maker/.test(ui), "Share panel has the Edit in Chord Sheet Maker row");
expect(/const familyUrl = \(channel\) => window\.FamilyContract\.channelUrl\(channel, window\.location\.origin\)/.test(ui)
  && (ui.match(/assign\(familyUrl\("(chart|lyrics|edit)"\)\)/g) || []).length === 5, "all five hand-offs ask the contract for the address");
expect(!/["'`}]\/(chord-sheet-maker|Tab-Translator-Pro|Setlist-Generator)/.test(ui), "no family app's path is written by hand");
const w = ui.slice(ui.indexOf("function writeEditHandoff"), ui.indexOf("function writeProHandoff"));
expect(/localStorage\.setItem\(EDIT_HANDOFF_KEY/.test(w) && /QuotaExceededError/.test(w), "quota errors get a message");

fs.rmSync(enginePath, { force: true });
console.log(`edit-handoff: ${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
