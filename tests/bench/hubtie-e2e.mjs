/* Which Band Maverick Pro song a chart goes back to — the REAL app, headless Chromium. Dev-only.
 *
 *   node bench/hubtie-e2e.mjs
 *
 * A file that arrives from Band Maverick Pro (ttp:decode:v1 with a `hub` reference) keeps its song, as a scanned page and as a
 * score, also when a recording is linked to it. A file the player picks afterwards under the SAME name (every iPhone photo can be
 * "image.jpg") must not inherit that song. Reads the row in Share, then the item in the family's shared inbox. */
import fs from "node:fs"; import path from "node:path"; import http from "node:http";
import { createRequire } from "node:module";
import * as L from "./lib.mjs";
import { routeOffline } from "./offline.mjs";
const argv = process.argv.slice(2), arg = (k, d) => { const i = argv.indexOf("--" + k); return i >= 0 ? argv[i + 1] : d; };
const require = createRequire(import.meta.url);
const { chromium } = require(arg("playwright", "/opt/node-tools/node_modules/playwright"));
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".tsx": "text/plain", ".json": "application/json", ".css": "text/css", ".wasm": "application/wasm" };
const BASE = "/Tab-Translator-Pro/";
const server = http.createServer((req, res) => {
  const p = new URL(req.url, "http://x").pathname;
  if (!p.startsWith(BASE)) { res.setHeader("content-type", "text/html"); res.end("<title>Band Maverick Pro</title>"); return; }
  const rel = decodeURIComponent(p.slice(BASE.length)) || "index.html", f = path.join(L.repo, rel);
  if (!f.startsWith(L.repo)) { res.statusCode = 403; res.end(); return; }
  fs.readFile(f, (e, data) => { if (e) { res.statusCode = 404; res.end(); return; } res.setHeader("content-type", MIME[path.extname(f)] || "application/octet-stream"); res.end(data); });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;
let pass = 0, fail = 0;
const ok = (name, cond, info) => { (cond ? pass++ : fail++); console.log(`${cond ? "PASS" : "FAIL"} ${name}${info !== undefined ? " " + JSON.stringify(info) : ""}`); };
const HUB = { app: "bandleaderhq", bandId: "band_1", songId: "s_9" };
const TIED = /adds this chart to the song it came from/, FREE = /adds this chart to a song in your band/;

const browser = await chromium.launch();
const errors = [];
const open = async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await routeOffline(ctx, { origin, allow: [] });
  const page = await ctx.newPage(); page.on("pageerror", (e) => errors.push(String(e)));
  return { ctx, page };
};
const arrive = async (page, filename, bytes, intent) => {
  await page.goto(origin + "/");
  await page.evaluate(([env]) => localStorage.setItem("ttp:decode:v1", env), [JSON.stringify({ v: 1, source: "bandleaderhq", createdAt: new Date().toISOString(), filename, b64: Buffer.from(bytes).toString("base64"), hub: HUB, ...(intent ? { intent } : {}) })]);
  await page.goto(origin + BASE + "?import=decode");
};
// the Share row says which song the chart goes to
const shareSays = async (page) => {
  const row = page.getByRole("button", { name: /Save to Band Maverick Pro/ });
  if (!(await row.count())) await page.getByRole("button", { name: /Share/ }).last().click();
  await row.last().waitFor({ timeout: 10000 });
  return row.last().innerText();
};
const inbox = (page) => page.evaluate(async () => (await window.FamilyInbox.openFamilyInbox?.()?.list?.()) ?? null).catch(() => null);

const paint = async (page, names) => Buffer.from(await page.evaluate((chords) => {
  const W = 1700, H = 1300, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.fillStyle = "#000"; g.strokeStyle = "#000";
  const sp = 18, x0 = 120, x1 = W - 120;
  for (let s = 0; s < 2; s++) {
    const top = 400 + s * 460;
    g.lineWidth = 2; for (let l = 0; l < 5; l++) { g.beginPath(); g.moveTo(x0, top + l * sp); g.lineTo(x1, top + l * sp); g.stroke(); }
    g.lineWidth = 3; for (let b = 0; b <= 4; b++) { const x = x0 + (b * (x1 - x0)) / 4; g.beginPath(); g.moveTo(x, top); g.lineTo(x, top + 4 * sp); g.stroke(); }
    g.font = "bold 46px Georgia, 'Times New Roman', serif";
    for (let b = 0; b < 4; b++) g.fillText(chords[s * 4 + b], x0 + (b * (x1 - x0)) / 4 + 30, top - 40);
  }
  return c.toDataURL("image/png").split(",")[1];
}, names), "base64");

const scanCase = async () => {
  const { ctx, page } = await open();
  await page.goto(origin + "/");
  const one = await paint(page, ["C", "Am7", "Dm7", "G7", "Cmaj7", "F", "Bb7", "Em7"]), two = await paint(page, ["D", "Bm7", "Em7", "A7", "Dmaj7", "G", "C7", "F#m7"]);
  await arrive(page, "image.png", one, "scan");
  const read = page.getByText(/systems · \d+ bars · \d+ chords/);
  await read.first().waitFor({ timeout: 90000 });
  const a = await shareSays(page);
  ok("a page sent from Band Maverick Pro and read in Scan keeps its song", TIED.test(a), a.replace(/\s+/g, " "));
  await page.locator('input[type="file"]').first().setInputFiles({ name: "image.png", mimeType: "image/png", buffer: two });
  await read.first().waitFor({ state: "detached", timeout: 20000 }).catch(() => {});
  await read.first().waitFor({ timeout: 90000 });
  const b = await shareSays(page);
  ok("another photo with the same name does not", FREE.test(b), b.replace(/\s+/g, " "));
  await ctx.close();
};
const scoreCase = async () => {
  const { ctx, page } = await open();
  const one = fs.readFileSync(path.join(L.repo, "tests/fixtures/sample.musicxml")), two = fs.readFileSync(path.join(L.repo, "tests/fixtures/sample-multipart.musicxml"));
  await arrive(page, "score.musicxml", one);
  await page.getByText(/bars · .*tuning/).first().waitFor({ timeout: 60000 });
  const a = await shareSays(page);
  ok("a score sent from Band Maverick Pro keeps its song", TIED.test(a), a.replace(/\s+/g, " "));
  await page.waitForTimeout(900);                                    // the session's own save
  await page.goto(origin + BASE);
  await page.getByText(/bars · .*tuning/).first().waitFor({ timeout: 60000 });
  const r = await shareSays(page);
  ok("also after a reload", TIED.test(r), r.replace(/\s+/g, " "));
  await page.waitForTimeout(900);                                    // the restored file joins the Library
  await page.goto(origin + BASE); await page.getByText(/bars · .*tuning/).first().waitFor({ timeout: 60000 });   // (nothing edited in between)
  await page.locator('.tdp-nav button[data-dest="library"]').click();
  await page.locator("b", { hasText: /^score$/ }).first().click();
  await page.waitForTimeout(500);
  await page.getByText(/bars · .*tuning/).first().waitFor({ timeout: 60000 });
  await page.waitForTimeout(500);
  const l = await shareSays(page);
  ok("and when it is opened from the Library", TIED.test(l), l.replace(/\s+/g, " "));
  await page.locator('.tdp-nav button[data-dest="open"]').click();
  await page.locator("input[data-open-input]").setInputFiles({ name: "score.musicxml", mimeType: "text/xml", buffer: two });
  await page.getByText(/bars · .*tuning/).first().waitFor({ timeout: 60000 });
  await page.waitForTimeout(400);
  const b = await shareSays(page);
  ok("another score with the same name does not", FREE.test(b), b.replace(/\s+/g, " "));
  await ctx.close();
};
const res = await Promise.allSettled([scanCase(), scoreCase()]);
for (const r of res) if (r.status === "rejected") ok("ran to the end", false, String(r.reason).slice(0, 300));
ok("no page errors", errors.length === 0, errors.slice(0, 3));
await browser.close(); server.close();
console.log(`hubtie-e2e: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
