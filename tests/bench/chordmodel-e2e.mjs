/* 🎯 The chord model in the real app (headless Chromium, phone size).
 *   node bench/chordmodel-e2e.mjs --a <record.wav> --b <another.wav> [--stems <folder: "song - other.wav", … bass, … vocals>] [--width 390] [--ua "<UA>"] [--out <dir>]     (≥ 90 s with bass and drums, so both are read as full records)
 * Listens once per recording, switches off and on without listening again, Skip, a file opened while it still listens, a model that can't load. */
import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { startApp, arg } from "./e2e-app.mjs";
const A = arg("a"), B = arg("b"), OUT = arg("out", fs.mkdtempSync(path.join(os.tmpdir(), "ttp-chordmodel-"))); if (!A || !B) { console.error("--a and --b <wav> required"); process.exit(2); }
const ua = arg("ua"), app = await startApp({ width: +arg("width", 390), height: 844, ...(ua ? { context: { userAgent: ua } } : {}) }), { page, ok } = app, net = []; page.on("request", (r) => net.push(r.url()));
const upload = (f) => page.locator('label:has-text("Upload audio") input[type="file"]').first().setInputFiles(f), listening = page.getByText(/Listening with the chord model/), sw = page.getByRole("button", { name: /🎯 Chord model/ }).first();
const chart = async () => (await page.locator('button[title*="guitar voicings"]').allInnerTexts()).map((t) => t.trim().split("\n")[0].replace(/\?$/, "")).join(" "), idle = async () => { await page.waitForFunction(() => !/⏳/.test(document.body.textContent), null, { timeout: 240000 }); await page.waitForTimeout(300); };
const body = () => page.locator("body").textContent();
await page.getByRole("tab", { name: "Audio", exact: true }).click();
const t0 = Date.now(); await upload(A); await listening.waitFor({ timeout: 120000 }); const tl = Date.now();
ok("it says what it is doing, with a Skip button", await page.getByRole("button", { name: "✕ Skip" }).count() === 1);
await page.screenshot({ path: path.join(OUT, "listening.png") });
await idle(); const heard = await chart();
ok("a full record is read with the model", /Read as a full record/.test(await body()) && /seven times in ten/.test(await body()), { secondsToChart: +((Date.now() - t0) / 1000).toFixed(1), listening: +((Date.now() - tl) / 1000).toFixed(1) });
ok("the chart has chords", heard.length > 100, heard.slice(0, 120));
const fetched = () => net.filter((u) => /chord-net\.onnx/.test(u)).length, workers = () => net.filter((u) => /chord-net-worker\.js/.test(u)).length, w1 = workers();
ok("model fetched once, from this site; the runtime is the pinned one", fetched() === 1 && net.some((u) => /onnxruntime-web-1\.23\.2/.test(u)) && net.every((u) => u.startsWith(app.origin) || /^(blob|data):/.test(u) || app.blocked.some((b) => String(b.url || b).includes(u.slice(0, 40)))), { files: [...new Set(net.filter((u) => /chord-net|onnxruntime/.test(u)).map((u) => u.replace(app.origin, "")))] });
ok("the switch is on", await sw.getAttribute("aria-pressed") === "true");
await page.screenshot({ path: path.join(OUT, "chart.png"), fullPage: false });
await sw.click(); await idle(); const builtin = await chart();
ok("switched off: read again with the built-in reader alone", builtin !== heard && /two thirds of the time/.test(await body()) && await sw.getAttribute("aria-pressed") === "false");
let again = false; listening.waitFor({ timeout: 4000 }).then(() => { again = true; }, () => {}); await sw.click(); await idle(); await page.waitForTimeout(4200 - 300);
ok("switched on again: the same chart, without listening again", (await chart()) === heard && !again && workers() === w1);
// a new recording, skipped
await upload(B); await listening.waitFor({ timeout: 120000 }); await page.getByRole("button", { name: "✕ Skip" }).click(); await idle();
ok("Skip gives the built-in reading and says so", /Chord model skipped — this is the built-in reading/.test(await body()) && (await chart()).length > 100);
// a file opened while the model still listens to the last one
await upload(A); await listening.waitFor({ timeout: 120000 }); await upload(B); await page.waitForTimeout(800); await idle(); await idle(); const last = await chart();
ok("another file opened meanwhile: the new one's chart, not the old one's", last !== heard && /song-b|record-b/.test(path.basename(B)) === /song-b|record-b/.test(await body()) && last.length > 100);
if (arg("stems")) {
  const panel = page.locator("#ttp-stems"), ws = workers(), S = arg("stems"), band = async () => (await panel.locator('button[title*="guitar voicings"]').allInnerTexts()).map((t) => t.trim().split("\n")[0]).join(" ");
  const settled = async () => { await panel.getByRole("button", { name: "⬇ All parts (zip)" }).waitFor({ timeout: 240000 }); await page.waitForFunction(() => { const b = [...document.querySelectorAll("#ttp-stems button")].find((x) => /All parts/.test(x.textContent)); return b && !b.disabled; }, null, { timeout: 240000 }); await page.waitForTimeout(400); };
  await panel.locator('input[type="file"]').setInputFiles(fs.readdirSync(S).filter((f) => /\.wav$/i.test(f)).map((f) => path.join(S, f)));
  await panel.getByRole("button", { name: /Chart these stems/ }).click({ timeout: 60000 });
  await panel.getByText(/Listening with the chord model/).waitFor({ timeout: 120000 }); ok("split tracks: the model listens to the record they make up, with Skip", await panel.getByRole("button", { name: "✕ Skip" }).count() === 1);
  await settled(); const on = await band(), other = panel.getByRole("button", { name: /^Guitar \/ keys/ }); await other.click(); await page.waitForTimeout(500); const otherOn = await band(); await panel.getByRole("button", { name: "Full band", exact: true }).click();
  await panel.getByRole("button", { name: /🎯 Chord model/ }).click(); await page.waitForTimeout(800); await settled(); const off = await band(); await other.click(); await page.waitForTimeout(500);
  ok("the switch changes the Full band chart and leaves the instrument's own chart alone", on.length > 60 && on !== off && (await band()) === otherOn, { on: on.slice(0, 60), off: off.slice(0, 60) });
  await panel.getByRole("button", { name: "Full band", exact: true }).click(); await panel.getByRole("button", { name: /🎯 Chord model/ }).click(); await page.waitForTimeout(800); await settled();
  ok("on again: the same chart without listening again", (await band()) === on && workers() === ws + 1);
  await idle();
}
ok("no sideways scroll", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
ok("no console errors", app.errors().length === 0, app.errors());
await app.ctx.route(/chord-net\.onnx/, (r) => r.abort()); await page.evaluate(() => caches.keys().then((k) => Promise.all(k.map((x) => caches.delete(x)))).catch(() => {}));
await page.reload(); await page.waitForTimeout(600); await page.getByRole("tab", { name: "Audio", exact: true }).click().catch(() => {}); await page.waitForTimeout(500);
await upload(B); await page.waitForTimeout(1500); await idle();
ok("the model can't be downloaded: the built-in reading, with the reason", /couldn't run here/.test(await body()) && (await chart()).length > 100);
await app.close(); console.log("screenshots:", OUT); process.exit(app.steps.every((s) => s.ok) ? 0 : 1);
