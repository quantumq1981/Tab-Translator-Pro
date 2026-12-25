/* "Clean up" end to end in the REAL app (headless Chromium, real worker and engine): the offer, the cleanup, compare, undo,
 * chord edits, cancel, and another recording opened half-way.
 *   node bench/cleanup-e2e.mjs [--width 390] [--shots <folder>]                (makes its own recordings) */
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { startApp, arg } from "./e2e-app.mjs"; import * as L from "./lib.mjs";
const eng = await L.loadEngine(), W = +arg("width", "390"), SR = 44100, dir = fs.mkdtempSync(path.join(os.tmpdir(), "cleanup-e2e-")), shots = arg("shots");
/* C G Am F, two seconds each, strummed unevenly: the chart should read it either way round */
const song = (sec) => { const x = new Float32Array(SR * sec), R = L.rng(4), ch = [[48, 52, 55, 60, 64], [43, 47, 50, 55, 59], [45, 52, 57, 60, 64], [41, 48, 53, 57, 60]];
  for (let t = 0; t < sec; t += 0.45 + 0.1 * R()) { const c = ch[Math.floor(t / 2) % 4]; c.forEach((m, j) => { const f = 440 * 2 ** ((m - 69) / 12), s0 = Math.round((t + j * 0.008) * SR), a = 0.03 * (0.7 + 0.6 * R()); for (let i = s0; i < Math.min(x.length, s0 + SR); i++) { const u = (i - s0) / SR; for (let h = 1; h < 6; h++) x[i] += a / h * Math.exp(-3 * h * u) * Math.sin(2 * Math.PI * f * h * u); } }); } return x; };
const hum = (x) => x.map((v, i) => v + 0.05 * Math.sin(2 * Math.PI * 60 * i / SR) + 0.03 * Math.sin(2 * Math.PI * 180 * i / SR + 1) + 0.02 * Math.sin(2 * Math.PI * 300 * i / SR + 2));
const wav = (name, x) => { const f = path.join(dir, name); fs.writeFileSync(f, eng.encodeWav16([x, x.map((v) => v * 0.9)], SR)); return f; };
const clean = song(24), F = { clean: wav("clean take.wav", clean), hum: wav("hummy take.wav", hum(clean)), long: wav("long take.wav", hum(song(120))) };
const line = (x, f) => { let re = 0, im = 0; for (let i = SR; i < x.length - SR; i++) { re += x[i] * Math.cos(2 * Math.PI * f * i / SR); im += x[i] * Math.sin(2 * Math.PI * f * i / SR); } return 20 * Math.log10(2 * Math.hypot(re, im) / (x.length - 2 * SR) + 1e-12); };

const app = await startApp({ width: W, height: W < 600 ? 844 : 1180, launchArgs: ["--autoplay-policy=no-user-gesture-required"], context: W < 1024 ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {} }), { page, ok } = app;
await page.getByRole("tab", { name: "Audio", exact: true }).click({ timeout: 60000 });
const upload = page.locator("label", { hasText: "Upload audio / video" }).locator("input"), card = page.locator("[data-clean-up]"), at = () => card.getAttribute("data-clean-up"), chip = page.getByRole("button", { name: "Clean up", exact: true });
const read = () => page.waitForFunction(() => /key [A-G]/.test(document.body.innerText) && !/⏳/.test(document.body.innerText), null, { timeout: 120000 });
const bars = () => page.evaluate(() => [...document.querySelectorAll("[data-chord], .tdp-chord")].map((e) => e.textContent.trim()).filter(Boolean).slice(0, 12).join(" "));

ok("no Clean up before there is a recording", (await chip.count()) === 0);
await upload.setInputFiles(F.clean); await read(); await page.waitForTimeout(4000);
ok("a clean recording: read, and nothing is offered", (await card.count()) === 0 && (await chip.count()) === 1);
await chip.click(); await page.locator('[data-clean-up="clean"]').waitFor({ timeout: 60000 });
ok("asked anyway: it says there is nothing to clean", /Nothing to clean up/.test(await card.innerText()), await card.innerText()); await card.getByRole("button", { name: "OK" }).click(); ok("…and goes away", (await card.count()) === 0);

await upload.setInputFiles(F.hum); await page.locator('[data-clean-up="offer"]').waitFor({ timeout: 120000 });
ok("a hummy recording: read first, then the hum is named and Clean up offered", /mains hum \(60 Hz\)/.test(await card.innerText()), (await card.innerText()).replace(/\s+/g, " "));
if (shots) await page.screenshot({ path: path.join(shots, `cleanup-offer-${W}.png`), fullPage: false });
await card.getByRole("button", { name: "Not now" }).click(); ok("Not now puts it away; the button stays", (await card.count()) === 0 && (await chip.count()) === 1);
await chip.click(); await page.locator('[data-clean-up="done"]').waitFor({ timeout: 120000 }); await read();
ok("cleaned: it says what was done", /Cleaned up — mains hum removed \(60 Hz and its overtones\)\./.test(await card.innerText()), (await card.innerText()).replace(/\s+/g, " ").slice(0, 160));
const tall = await card.getByRole("button").evaluateAll((bs) => bs.map((b) => Math.round(b.getBoundingClientRect().height)));
await card.scrollIntoViewIfNeeded(); if (shots) await page.screenshot({ path: path.join(shots, `cleanup-done-${W}.png`) });
const [dl] = await Promise.all([page.waitForEvent("download"), card.getByRole("button", { name: "⬇ Cleaned WAV" }).click()]);
const b = fs.readFileSync(await dl.path()), i16 = new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + b.length)), out = Float32Array.from({ length: i16.length / 2 }, (_, i) => i16[2 * i] / 32768);
ok("the saved WAV: same rate and length, hum gone, music kept", b.readUInt32LE(24) === SR && out.length === clean.length && line(out, 60) < line(hum(clean), 60) - 20 && Math.abs(line(out, 130.8) - line(clean, 130.8)) < 1 && /hummy_take-cleaned\.wav/.test(dl.suggestedFilename()), { hum: [line(hum(clean), 60).toFixed(0), line(out, 60).toFixed(0)], file: dl.suggestedFilename() });

const A = card.getByRole("button", { name: /Original$/ }).first(), B = card.getByRole("button", { name: /Cleaned$/ });
await A.click(); await page.waitForTimeout(700); ok("▶ Original plays the original", (await A.getAttribute("aria-pressed")) === "true" && (await B.getAttribute("aria-pressed")) === "false");
await B.click(); await page.waitForTimeout(500); ok("▶ Cleaned switches over from the same spot", (await B.getAttribute("aria-pressed")) === "true" && (await A.getAttribute("aria-pressed")) === "false");
await B.click(); await page.waitForTimeout(200); ok("tapping it again stops", (await B.getAttribute("aria-pressed")) === "false");

// a chord edit is never dropped silently
await page.getByRole("button", { name: /Edit/ }).first().click(); let edited = false;
try { await page.getByRole("button", { name: /^add a chord on beat/ }).first().click({ timeout: 8000 }); const box = page.locator('[data-chart-editor] input[aria-label^="chord for bar"]').first(); await box.fill("Dm7"); await box.press("Enter"); edited = true; } catch (e) { console.log("  edit: " + e.message.split("\n")[0]); }
if (edited) {
  await page.waitForTimeout(300); await card.getByRole("button", { name: "Use the original" }).click(); const ask = page.locator("[data-pending-read]"); await ask.waitFor({ timeout: 60000 });
  ok("undo with a chord edit on the chart asks before reading again", /removes your 1 chord edit/.test(await ask.innerText()), (await ask.innerText()).replace(/\s+/g, " ").slice(0, 170));
  await ask.getByRole("button", { name: "Keep my edits" }).click(); ok("the edit is still there", /Dm7/.test(await page.locator("body").innerText()));
} else ok("a chord could be edited", false);
ok("after undo there is no card, and the button is back", (await card.count()) === 0 && (await chip.count()) === 1);

await upload.setInputFiles(F.long); await page.locator('[data-clean-up="offer"]').waitFor({ timeout: 180000 });
await card.getByRole("button", { name: "Clean up", exact: true }).click(); await page.locator('[data-clean-up="work"]').waitFor(); await page.waitForFunction(() => /Cleaning up… [1-9]/.test(document.body.innerText), null, { timeout: 60000 });
ok("progress is shown while it works", true, (await card.innerText()).replace(/\s+/g, " ")); await card.getByRole("button", { name: "Cancel" }).click(); await page.waitForTimeout(400);
ok("Cancel stops it, without an error", (await card.count()) === 0 && !/Cleaning up failed/.test(await page.locator("body").innerText()));
await chip.click(); await page.locator('[data-clean-up="work"]').waitFor(); await upload.setInputFiles(F.clean); await read(); await page.waitForTimeout(5000);
ok("another recording opened half-way: the old cleanup never lands on it", (await card.count()) === 0 && /clean take\.wav · 0:24/.test(await page.locator("body").innerText()));

// a surround recording with the guitar in the centre speaker only: it is read, and cleaning up doesn't lose it (Codex, PR #219)
const wide = hum(clean), z = new Float32Array(wide.length), six = path.join(dir, "surround take.wav"); fs.writeFileSync(six, eng.encodeWav16([z, z, wide, z, z, z], SR));
await upload.setInputFiles(six); await read(); await page.locator('[data-clean-up="offer"]').waitFor({ timeout: 120000 }); ok("5.1 with the guitar in the centre: read, and its hum is heard", true, (await card.innerText()).replace(/\s+/g, " ").slice(0, 70));
await card.getByRole("button", { name: "Clean up", exact: true }).click(); await page.locator('[data-clean-up="done"]').waitFor({ timeout: 120000 }); await read();
{ const [d] = await Promise.all([page.waitForEvent("download"), card.getByRole("button", { name: "⬇ Cleaned WAV" }).click()]), q = fs.readFileSync(await d.path()), v = new Int16Array(q.buffer.slice(q.byteOffset + 44, q.byteOffset + q.length)), left = Float32Array.from({ length: v.length / 2 }, (_, i) => v[2 * i] / 32768);
  ok("…and the cleaned recording still has the guitar", q.readUInt16LE(22) === 2 && Math.abs(line(left, 130.8) - (line(wide, 130.8) - 3)) < 1.5 && line(left, 60) < line(wide, 60) - 20, [line(left, 130.8), line(wide, 130.8)].map((x) => +x.toFixed(1))); }

// a slow reader keeps the recording it was started on: no swap under it, and its result never lands on another recording
await page.evaluate(() => { const held = (out) => { const f = () => new Promise((r) => { window.__let = () => r(out); }); f.cancel = () => false; return f; }, N = 88, T = 200, mat = () => Array.from({ length: T }, (_, t) => Float32Array.from({ length: N }, (_, k) => (k === 40 && t > 20 && t < 90 ? 0.9 : 0)));
  window.TTP_GUITAR_MODEL = held({ notes: [{ midi: 60, startSec: 1, durSec: 1, amplitude: 0.8 }, { midi: 64, startSec: 2, durSec: 1, amplitude: 0.8 }], onset: null }); window.TTP_NOTE_MODEL = held({ onsets: mat(), frames: mat(), frameRate: 86.13, minMidi: 21 });
  window.TTP_BEAT_MODEL = held({ beats: Array.from({ length: 20 }, (_, i) => i * 0.37), downbeats: [0, 1.48, 2.96] }); });
const undo = card.getByRole("button", { name: "Use the original" }), text = () => page.locator("body").innerText(), READERS = [["Guitar → Tab", /Guitar → Tab \(ML\)/], ["Voices", /Voices \(ML\)/], ["Find bar 1", /Find bar 1/]];
for (const [what, btn] of READERS) {
  await upload.setInputFiles(F.hum); await read(); await page.locator('[data-clean-up="offer"]').waitFor({ timeout: 120000 }); await card.getByRole("button", { name: "Clean up", exact: true }).click(); await page.locator('[data-clean-up="done"]').waitFor({ timeout: 120000 }); await read(); await page.waitForTimeout(500);
  const idle = await undo.isEnabled(); await page.evaluate(() => { window.__let = null; }); await page.getByRole("button", { name: btn }).first().click(); await page.waitForFunction(() => !!window.__let, null, { timeout: 30000 });
  ok(`${what} running: the recording can't be swapped under it`, idle && await undo.isDisabled());
  await upload.setInputFiles(F.clean); await read(); await page.waitForTimeout(800); const before = await text(); await page.evaluate(() => window.__let()); await page.waitForTimeout(1500);
  const after = await text(); ok(`${what}: another recording opened meanwhile doesn't get its result`, before === after, before === after ? undefined : after.split("\n").filter((l) => !before.includes(l)).slice(0, 4));
}
ok("no sideways scroll", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)); ok("buttons are tall enough to tap", W >= 1024 || tall.every((h) => h >= 44), tall);
ok("no console errors, nothing fetched from outside", !app.errors().length && !app.blocked.length, [...app.errors(), ...app.blocked].slice(0, 4));
await app.close(); fs.rmSync(dir, { recursive: true, force: true }); for (const l of app.errors()) console.log("  " + l);
process.exit(app.steps.every((s) => s.ok) ? 0 : 1);
