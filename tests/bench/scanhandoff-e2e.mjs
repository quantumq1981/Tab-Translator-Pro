/* Read a page in Scan from Chord Sheet Maker (ttp:decode:v1, intent "scan") — the REAL Chord Sheet Maker (built)
 * and the REAL Tab Translator Pro served from one origin, headless Chromium. Dev-only.
 *
 *   node bench/scanhandoff-e2e.mjs --csm <chord-sheet-maker checkout, after `npx vite build`> [--image <page>] [--online cdn.jsdelivr.net]
 *
 * With no --image a lead sheet is painted on a canvas (staves, bar lines, chord names). Picks it with
 * "Read chords from a photo or a scanned page", follows the handoff and waits for Scan's chart. Also checks
 * that a picture dropped on Open's main picker is offered to Scan, and that the envelope key is cleared. */
import fs from "node:fs"; import path from "node:path"; import http from "node:http"; import os from "node:os";
import { createRequire } from "node:module";
import * as L from "./lib.mjs";
import { routeOffline } from "./offline.mjs";
const argv = process.argv.slice(2), arg = (k, d) => { const i = argv.indexOf("--" + k); return i >= 0 ? argv[i + 1] : d; };
const CSM = arg("csm"); if (!CSM) { console.error("--csm <chord-sheet-maker checkout> required"); process.exit(2); }
const DIST = path.join(CSM, "dist");
const require = createRequire(import.meta.url);
const { chromium } = require(arg("playwright", "/opt/node-tools/node_modules/playwright"));
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".tsx": "text/plain", ".json": "application/json", ".css": "text/css", ".onnx": "application/octet-stream", ".woff2": "font/woff2", ".wasm": "application/wasm", ".sf3": "application/octet-stream", ".png": "image/png" };
const server = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  let base = L.repo, p = u.pathname;
  if (p.startsWith("/chord-sheet-maker/")) { base = DIST; p = p.slice("/chord-sheet-maker".length); }
  else if (p.startsWith("/Tab-Translator-Pro/")) p = p.slice("/Tab-Translator-Pro".length);
  const f = path.join(base, decodeURIComponent(p.endsWith("/") ? p + "index.html" : p));
  if (!f.startsWith(base)) { res.statusCode = 403; res.end(); return; }
  fs.readFile(f, (e, data) => { if (e) { res.statusCode = 404; res.end(); return; } res.setHeader("content-type", MIME[path.extname(f)] || "application/octet-stream"); res.end(data); });
});
await new Promise((r) => server.listen(0, r));
const origin = `http://127.0.0.1:${server.address().port}`;
let pass = 0, fail = 0;
const ok = (name, cond, info) => { (cond ? pass++ : fail++); console.log(`${cond ? "PASS" : "FAIL"} ${name}${info !== undefined ? " " + JSON.stringify(info) : ""}`); };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
const off = await routeOffline(ctx, { origin, allow: (arg("online", "") || "").split(",").filter(Boolean) });
const page = await ctx.newPage();
const errors = []; page.on("pageerror", (e) => errors.push(String(e)));

// a lead sheet page: 3 systems × 4 bars, chord names over the bars
const CHORDS = ["C", "Am7", "Dm7", "G7", "Cmaj7", "F", "Bb7", "Em7", "A7", "Dm", "G", "C"];
let IMG = arg("image");
if (!IMG) {
  await page.goto(origin + "/chord-sheet-maker/");
  const b64 = await page.evaluate((chords) => {
    const W = 1700, H = 2200, c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.fillStyle = "#000"; g.strokeStyle = "#000";
    const sp = 18, x0 = 120, x1 = W - 120;
    for (let s = 0; s < 3; s++) {
      const top = 400 + s * 520;
      g.lineWidth = 2; for (let l = 0; l < 5; l++) { g.beginPath(); g.moveTo(x0, top + l * sp); g.lineTo(x1, top + l * sp); g.stroke(); }
      g.lineWidth = 3; for (let b = 0; b <= 4; b++) { const x = x0 + (b * (x1 - x0)) / 4; g.beginPath(); g.moveTo(x, top); g.lineTo(x, top + 4 * sp); g.stroke(); }
      g.font = "bold 46px Georgia, 'Times New Roman', serif";
      for (let b = 0; b < 4; b++) g.fillText(chords[s * 4 + b], x0 + (b * (x1 - x0)) / 4 + 30, top - 40);
    }
    g.font = "bold 60px Georgia, serif"; g.fillText("Handoff Test", W / 2 - 200, 160);
    return c.toDataURL("image/png").split(",")[1];
  }, CHORDS);
  IMG = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "csm-scan-")), "lead-sheet.png");
  fs.writeFileSync(IMG, Buffer.from(b64, "base64"));
}

// 1. a picture on Open's main picker is offered to Scan (not "unsupported")
await page.goto(origin + "/chord-sheet-maker/");
await page.locator(".open-drop input[type=file]").setInputFiles(IMG);
const offer = page.getByRole("button", { name: /^Read .* in Scan →$/ });
await offer.waitFor({ timeout: 20000 });
ok("a picture on Open is offered to Scan", await offer.isVisible(), await page.getByRole("alert").first().textContent());

// 2. the dedicated button hands it over (no accept attribute: iOS)
const input = page.locator(".open-place__scan input[type=file]");
ok("the Scan picker has no accept attribute (iOS)", (await input.getAttribute("accept")) === null);
const t0 = Date.now();
await Promise.all([page.waitForURL(/\/Tab-Translator-Pro\//, { timeout: 30000 }), input.setInputFiles(IMG)]);
ok("Chord Sheet Maker navigates to Tab Translator Pro", true, page.url());
const stat = page.getByText(/systems · \d+ bars · \d+ chords/);
await stat.waitFor({ timeout: 240000 });
const line = await stat.textContent();
ok("Scan reads the page that was sent", /\d+ chords/.test(line), { line, sec: ((Date.now() - t0) / 1000).toFixed(1) });
const labels = await page.locator("button[title] > span").evaluateAll((els) => els.map((e) => e.textContent));
const hit = CHORDS.filter((c, i) => labels.includes(c)).length;
if (!arg("image")) ok(`painted chords read (${hit}/${new Set(CHORDS).size} names seen)`, hit >= 0.75 * CHORDS.length, labels);
ok("the envelope was used once (key cleared, ?import gone)", (await page.evaluate(() => localStorage.getItem("ttp:decode:v1"))) === null && !/import=/.test(page.url()));
// item 5: a correction is kept for this file — swipe the first review row to "not a chord", open the same page again
const rows = page.locator('input[type="checkbox"][aria-label^="select bar"]');
const n0 = await rows.count();
const body = rows.first().locator(".."); await body.scrollIntoViewIfNeeded();
const bb = await body.boundingBox(), y = bb.y + bb.height / 2, x = bb.x + bb.width / 2;
await page.mouse.move(x, y); await page.mouse.down(); for (let k = 1; k <= 8; k++) await page.mouse.move(x - (140 * k) / 8, y); await page.mouse.up();
await page.waitForTimeout(300);
await page.locator('input[type="file"]').first().setInputFiles(IMG);
const back = page.getByText(/1 earlier correction restored/);
await back.waitFor({ timeout: 120000 }).catch(() => {});
ok("a correction made in Scan comes back when the same page is opened again", await back.isVisible(), { rowsBefore: n0, rowsAfter: await rows.count() });
ok("no page errors", errors.length === 0, errors.slice(0, 3));
if (off.blocked && off.blocked.length) console.log("blocked:", [...new Set(off.blocked)].slice(0, 8));
await browser.close(); server.close();
console.log(`scanhandoff-e2e: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
