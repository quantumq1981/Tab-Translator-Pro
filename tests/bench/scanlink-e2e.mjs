/* Scan → 📎 score link end to end: the REAL app in headless Chromium (phone width).
 *   A lead-sheet page is DRAWN here (staves, bar lines, printed chord names — 12 bars) and a recording of the same
 *   changes is rendered with a drifting tempo and a lead-in (additive piano, no ♩ shared with the page). Then:
 *   Scan the page (the real chord reader, ONNX Runtime served same-origin) → "🎧 Link a recording →" → the Audio
 *   panel opens with the chord chart attached → upload the recording → the linked chart (the page's bars on the
 *   recording's clock) → "Chords follow: Sheet" (the default for a chart) keeps a chord the page has and the recording
 *   doesn't and lists it; "Balanced" follows the recording → Unlink →
 *   "Use the scanned chart" links it again.
 *
 *   node bench/scanlink-e2e.mjs --deps <dir> [--out <dir>]
 * --deps = the React + Babel bundle (bench/README.md). Dev-only. Docs: docs/SCORE-AUDIO-LINK.md. */
import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { startApp, arg } from "./e2e-app.mjs";
import * as L from "./lib.mjs";

const OUT = arg("out", fs.mkdtempSync(path.join(os.tmpdir(), "ttp-scanlink-")));
fs.mkdirSync(OUT, { recursive: true });
const eng = await L.loadEngine();

// The page: 12 bars, 4 per system. Bar 6 says Em where the recording plays Am (a page error the
// recording should overrule on Balanced and the page should keep on Score).
const PAGE = ["C", "Am", "F", "G", "C", "Em", "Dm", "G", "C", "Am", "F", "G"];
const PLAYED = PAGE.map((s, i) => (i === 5 ? "Am" : s));

// ---- the recording ----------------------------------------------------------------------------
const SR = 22050;
const voiced = (sym) => {
  const p = eng.parseChordSymbolForVoicings(sym), root = 48 + p.rootPc;
  return [36 + p.rootPc, ...new Set(p.formula.tones.map((x) => root + x.semi))];
};
const BPM = [96, 99, 103, 100, 97, 94, 98, 101, 104, 100, 97, 99];
const LEAD = 2.0;
let t = LEAD; const notes = [], barSec = [];
PLAYED.forEach((sym, i) => {
  const spq = 60 / BPM[i]; barSec.push(t);
  for (let b = 0; b < 4; b++) notes.push({ t: t + b * spq, d: spq * 0.95, midis: voiced(sym) });
  t += 4 * spq;
});
const audio = new Float32Array(Math.ceil((t + 1.5) * SR));
for (const n of notes) for (const m of n.midis) {
  const f = 440 * Math.pow(2, (m - 69) / 12), s0 = Math.floor(n.t * SR), len = Math.floor(n.d * SR);
  for (let i = 0; i < len && s0 + i < audio.length; i++) {
    const tt = i / SR, env = Math.exp(-tt * 1.4) * Math.min(1, tt * 300) * Math.min(1, (len - i) / 300);
    let v = 0; for (let h = 1; h <= 5; h++) v += Math.sin(2 * Math.PI * f * h * tt) / (h * h);
    audio[s0 + i] += 0.07 * env * v;
  }
}
const wavPath = path.join(OUT, "recording.wav");
fs.writeFileSync(wavPath, Buffer.from(eng.encodeWav16([audio], SR)));

// ---- the app ----------------------------------------------------------------------------------
const app = await startApp({ width: +arg("width", 390), height: +arg("height", 844), context: { hasTouch: true } });
const { page, ok } = app;

// draw the lead sheet in the page itself (a canvas → PNG), so the fonts are real
const png = await page.evaluate((chords) => {
  const W = 1600, H = 1100, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.fillStyle = "#000"; g.strokeStyle = "#000";
  g.font = "bold 44px Georgia, serif"; g.textAlign = "center"; g.fillText("Test Song", W / 2, 90);
  const sp = 14, x0 = 110, x1 = W - 90;
  for (let s = 0; s < 3; s++) {
    const top = 250 + s * 280;
    g.lineWidth = 2; for (let l = 0; l < 5; l++) { g.beginPath(); g.moveTo(x0, top + l * sp); g.lineTo(x1, top + l * sp); g.stroke(); }
    const bw = (x1 - x0) / 4;
    g.lineWidth = 3; for (let b = 0; b <= 4; b++) { const x = x0 + b * bw; g.beginPath(); g.moveTo(x, top); g.lineTo(x, top + 4 * sp); g.stroke(); }
    g.font = "bold 40px Georgia, serif"; g.textAlign = "left";
    for (let b = 0; b < 4; b++) g.fillText(chords[s * 4 + b], x0 + b * bw + 22, top - 34);
  }
  return c.toDataURL("image/png").split(",")[1];
}, PAGE);
const pngPath = path.join(OUT, "lead-sheet.png");
fs.writeFileSync(pngPath, Buffer.from(png, "base64"));

const text = () => page.locator("body").innerText();
const waitIdle = async () => { await page.waitForTimeout(400); await page.waitForFunction(() => !/Analyzing…|linking…/.test(document.body.innerText), null, { timeout: 300000 }); await page.waitForTimeout(400); };

// what the chart reads at bar 6, Balanced vs Score
const csmpnOf = async () => {
  const share = page.getByRole("button", { name: "⇪ Share" }).last();
  await share.scrollIntoViewIfNeeded();
  if ((await share.getAttribute("aria-expanded")) !== "true") { await share.click(); await page.waitForTimeout(250); }
  const adv = page.locator("summary", { hasText: "ADVANCED" }).last();
  if (!(await adv.evaluate((el) => el.parentElement.open))) await adv.click();
  const b = page.getByRole("button", { name: "CSMPN", exact: true }).last();
  await b.scrollIntoViewIfNeeded(); await b.click(); await page.waitForTimeout(400);
  return (await page.locator("pre, textarea").filter({ hasText: "Title:" }).last().textContent()) || "";
};
const barsOf = (cs) => cs.split("\n").filter((l) => /\|/.test(l) && !/^\w+:/.test(l)).join(" ").split("|").map((x) => x.trim()).filter((x) => x && !/^[:|\]]+$/.test(x));
await page.getByRole("tab", { name: "Scan", exact: true }).click({ timeout: 60000 });
await page.locator('input[type="file"]').first().setInputFiles(pngPath);
await page.getByText(/systems · \d+ bars · \d+ chords/).waitFor({ timeout: 180000 });
const scanLine = (await page.getByText(/systems · \d+ bars · \d+ chords/).first().textContent()) || "";
ok("Scan reads the page", /12 bars/.test(scanLine), scanLine.slice(0, 160));
const scanText = await csmpnOf();
fs.writeFileSync(path.join(OUT, "scan.csmpn"), scanText);
await page.getByRole("button", { name: /Link a recording/ }).waitFor({ timeout: 60000 });
ok("the Scan chart offers 🎧 Link a recording", true);
await page.getByRole("button", { name: /Link a recording/ }).click();
await page.getByText(/chord chart from Scan/).waitFor({ timeout: 60000 });
ok("the Audio panel opens with the chord chart attached", /upload the recording above to link it/.test(await text()));

await page.locator("label", { hasText: "Upload audio" }).locator('input[type="file"]').setInputFiles(wavPath);
await page.getByText(/linked — sheet bars/).waitFor({ timeout: 300000 });
await waitIdle();
let body = await text();
const readout = (body.match(/linked — sheet bars[^\n]*/) || [""])[0];
ok("linked: the page's bars on the recording", /sheet bars 1–12/.test(readout) && /♩≈\d+/.test(readout), readout);
// a scanned chart links on "Sheet" (since 2026-12-18): its own chords on the recording's timing, differences listed
ok("Chords follow: Sheet is on", (await page.getByRole("button", { name: "Sheet", exact: true }).first().getAttribute("aria-pressed")) === "true");
const diffs = +((body.match(/sounds different[^\d]*(\d+) place/) || [])[1] || 0);
const reviewSheet = await page.getByText("📄 your sheet").count();
ok("the page's Em (bar 6) is listed against the recording's Am — only the real difference", diffs >= 1 && diffs <= 2 && reviewSheet >= 1, { diffs, reviewSheet });
ok("no \"📄 score\" chip for a scanned sheet", !/📄 score/.test(body));
await page.screenshot({ path: path.join(OUT, "scanlink-linked.png") });

const sheetText = await csmpnOf();
fs.writeFileSync(path.join(OUT, "linked-sheet.csmpn"), sheetText);
const sh = barsOf(sheetText);
ok("Sheet: bar 6 keeps the page's Em", /^Em/.test(sh[5] || ""), sh.slice(0, 12).join(" | "));
await page.getByRole("button", { name: "Balanced", exact: true }).first().click();
await waitIdle();
const bal = barsOf(await csmpnOf());
ok("Balanced: bar 6 follows the recording (Am)", /^Am/.test(bal[5] || ""), bal.slice(0, 12).join(" | "));
// back to Sheet, then the beat nudge: re-links at once — the sheet's own chords are not "your chord edits"
await page.getByRole("button", { name: "Sheet", exact: true }).first().click();
await waitIdle();
await page.getByRole("button", { name: "move the sheet's chords one beat later" }).click();
await waitIdle();
body = await text();
ok("the beat nudge re-links with no \"removes your chord edits\" hold", !/removes your \d+ chord edit/.test(body) && /late\?\s*◀ beat\s*\+1\s*beat ▶/.test(body), (body.match(/late\?[\s\S]{0,30}/) || [""])[0]);
await page.getByRole("button", { name: "move the sheet's chords one beat earlier" }).click();
await waitIdle();

// Unlink, then link again from the SCORE box
await page.getByRole("button", { name: /Unlink/ }).first().click();
await waitIdle();
await page.getByRole("button", { name: /Use the scanned chart/ }).click();
await page.getByText(/linked — sheet bars/).waitFor({ timeout: 300000 });
await waitIdle();
ok("Use the scanned chart links it again", /linked — sheet bars/.test(await text()));

const errs = app.errors();
ok("no console errors", !errs.length, errs.slice(0, 5));
await app.close();
const failed = app.steps.filter((s) => !s.ok).length;
console.log(`\nscanlink-e2e: ${app.steps.length - failed}/${app.steps.length} ok · ${OUT}`);
process.exit(failed ? 1 : 0);
