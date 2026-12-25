/* Splits that survive, in the real app (headless Chromium): pause and resume, leaving the panel, a page that is KILLED
 * mid-split, a reload, a second tab, Delete + Undo, and a browser that can't save.
 *   node bench/splitsurvive-e2e.mjs [--width 390 --height 844] [--shots <dir>] [--real 1]
 * Everything is real — page, worker, separator core and library, 30 s blocks, private file storage, locks — except the AI
 * runtime, replaced at its import by a fast fake (a fixed non-linear mask). --real 1 runs the real runtime and model too (slow). */
import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { startApp, arg } from "./e2e-app.mjs"; import { routeOffline } from "./offline.mjs";
const SHOTS = arg("shots", null), REAL = arg("real", null) === "1", width = +arg("width", 390), height = +arg("height", 844);
const T = REAL ? 900000 : 120000;
// 95 s, stereo, changing all the time: 4 blocks of the low-memory model
const sr = 44100, n = sr * 95, wav = Buffer.alloc(44 + n * 4);
wav.write("RIFF", 0); wav.writeUInt32LE(36 + n * 4, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(2, 22);
wav.writeUInt32LE(sr, 24); wav.writeUInt32LE(sr * 4, 28); wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(n * 4, 40);
const CH = [[196, 247, 294], [165, 196, 247], [131, 165, 196], [147, 185, 220]];
for (let i = 0; i < n; i++) { const t = i / sr, c = CH[Math.floor(t / 2) % 4], e = Math.exp(-(t % 0.5) * 3); let l = 0, r = 0; c.forEach((f, k) => { l += Math.sin(6.28318 * f * t + k) * e; r += Math.sin(6.28318 * f * 2 * t) * e * 0.4; }); wav.writeInt16LE(Math.round(6000 * l), 44 + i * 4); wav.writeInt16LE(Math.round(6000 * (r + l / 3)), 46 + i * 4); }
const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ttp-survive-")), "Night Drive.wav"); fs.writeFileSync(file, wav);

const FAKE_ORT = `globalThis.__runs = 0; class Tensor { constructor(type, data, dims) { Object.assign(this, { type, data, dims }); } }
export default { env: { wasm: {} }, Tensor, InferenceSession: { create: async () => ({ inputNames: ["mix_spec"], outputNames: ["stems_spec"], release() {}, async run(f) { /*crash*/
  await new Promise((r) => setTimeout(r, 70)); const x = f.mix_spec.data, n = x.length, y = new Float32Array(4 * n), W = [0.1, 0.2, 0.3, 0.4];
  for (let s = 0; s < 4; s++) for (let i = 0; i < n; i++) y[s * n + i] = x[i] * W[s] * (1 + 0.3 * Math.tanh(x[i]));
  return { stems_spec: { data: y, dims: [1, 16, 2049, n / 8196], type: "float32" } }; } }) } };`;
const phone = width < 700, view = { viewport: { width, height }, ...(phone ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) };
const app = await startApp({ width, height }); const { ok, origin } = app; const errs = [];
await app.page.close();
const has = async (p, re) => re.test(await p.locator("body").innerText());

/* one visitor with their own storage: several run side by side, and share nothing */
async function visitor(tag, { delay = 70, before = null, crashAt = 0 } = {}) {
  const ctx = await app.browser.newContext(view); await routeOffline(ctx, { origin });
  if (!REAL) await ctx.route(/ort\.wasm\.min\.mjs/, (r) => r.fulfill({ contentType: "text/javascript", body: FAKE_ORT.replace("70", String(delay)).replace("/*crash*/", crashAt ? `if (++globalThis.__runs === ${crashAt}) throw new Error("std::bad_alloc");` : "") }));
  await ctx.addInitScript(() => { try { localStorage.setItem("ttp:stems:compact", "1"); localStorage.setItem("ttp:drumModel", "0"); } catch (_) {} });
  if (before) await before(ctx);
  const v = { ctx, page: null };
  v.open = async () => { const p = await ctx.newPage(); p.setDefaultTimeout(60000); p.on("console", (m) => { if (m.type() === "error" && !/net::|ERR_|\[BABEL\] Note|W:onnxruntime/.test(m.text())) errs.push(`${tag}: ${m.text()}`); }); p.on("pageerror", (e) => errs.push(`${tag}: ${e.message}`)); await p.goto(origin + "/"); return p; };
  v.go = async (dest, mode, p = v.page) => { await p.locator(`.tdp-nav button[data-dest="${dest}"]`).click(); if (mode) await p.getByRole("tab", { name: mode, exact: true }).first().click(); };
  v.audio = (p) => v.go("open", "Audio", p);
  v.text = (p = v.page) => p.locator("#ttp-stems").innerText();
  v.pct = async () => { const m = /Separating stems[^%]*?(\d+)%/.exec((await v.text()).replace(/\n/g, " ")); return m ? +m[1] : null; };
  v.until = async (what, f, ms = T) => { const t0 = Date.now(); for (;;) { const r = await f().catch(() => null); if (r) return r; if (Date.now() - t0 > ms) { console.log(`TIMEOUT (${tag}) waiting for ${what}\n`, (await v.text().catch(() => "(no panel)")).slice(0, 900)); return null; } await new Promise((r2) => setTimeout(r2, 100)); } };
  v.card = (state, p = v.page) => p.locator(`[data-saved-split="${state}"]`);
  v.btn = (name, inside = v.page) => inside.getByRole("button", { name, exact: true });
  v.split = () => v.btn("✂ Split this mix into stems").click();
  v.load = async () => { await v.page.locator("label", { hasText: "Upload audio / video" }).locator("input").setInputFiles(file); await v.until("the song to be read", async () => (await has(v.page, /key [A-G]/)) && !(await has(v.page, /⏳/)), 90000); };
  v.saving = (yes) => v.until(`saving ${yes}`, async () => (await v.page.locator(`[data-split-saving="${yes}"]`).count()) > 0);
  v.wavs = () => v.btn("⬇ WAV").count();
  v.tracksUp = () => v.until("the tracks", async () => (await v.btn("▶ Play stems").count()) > 0 && !/Charting|Separating|Opening/.test(await v.text()));
  v.toast = (t) => v.page.locator("[data-toast]").filter({ hasText: t });
  v.shot = async (name, panel = true) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); if (panel) await v.page.evaluate(() => document.getElementById("ttp-stems")?.scrollIntoView({ block: "start" })); await v.page.waitForTimeout(250); await v.page.screenshot({ path: path.join(SHOTS, `${width}-${name}.png`) }); };
  /* a fingerprint of the saved tracks, straight from the browser's storage */
  v.print = () => v.page.evaluate(async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle("ttp-split"); const out = {}; for await (const k of d.keys()) { const b = await (await (await d.getFileHandle(k)).getFile()).arrayBuffer(); out[k] = b.byteLength + ":" + Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", b)).slice(0, 6), (x) => x.toString(16)).join(""); } return out; });
  v.page = await v.open();
  return v;
}

/* paused, resumed, watched from a second tab, killed, resumed */
async function interrupted() {
  const v = await visitor("interrupted"); await v.audio(); await v.load();
  ok("nothing saved yet: no card", (await v.page.locator("[data-saved-split]").count()) === 0);
  await v.split(); ok("the split says it is being saved", !!(await v.saving("yes"))); await v.shot("1-running");
  await v.until("the first block", async () => (await v.pct()) >= 25);
  await v.btn("Pause").click();
  ok("Pause leaves a card with how far it got, and Resume", !!(await v.until("the card", async () => /Night Drive\.wav is 25 % split/.test(await v.card("unfinished").innerText()), 20000)) && (await v.btn("Resume").count()) === 1);
  ok("pausing is not an error", !/failed|cancelled/i.test(await v.text())); await v.shot("2-paused");
  const box = await v.page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, tall: [...document.querySelectorAll("[data-saved-split] button")].map((b) => Math.round(b.getBoundingClientRect().height)) }));
  ok(`no sideways scroll at ${width} px; the card's buttons are easy to hit`, box.over <= 0 && box.tall.length === 2 && (!phone || box.tall.every((h) => h >= 44)), box);

  await v.btn("Resume").click(); const first = await v.until("progress", () => v.pct()); ok("Resume goes on from the saved part", first >= 25, first);
  await v.go("library"); await v.page.waitForTimeout(400); await v.audio();      // another part of the app and back: the panel is rebuilt
  ok("leaving the panel doesn't stop the split; coming back shows it", !!(await v.until("the running split", async () => (await v.pct()) >= 25)) && !!(await v.saving("yes")), await v.pct());
  const p2 = await v.open(); await v.audio(p2);
  ok("another tab says a split is running instead of offering to resume it", !!(await v.until("the other tab's card", async () => (await v.card("running", p2).count()) > 0, 15000)));
  await p2.waitForTimeout(1200); ok("…and doesn't call it a failed one", !/didn't finish|stopped/.test(await v.text(p2))); await p2.close();
  await v.until("the second block", async () => (await v.pct()) >= 50);

  const cdp = await v.ctx.newCDPSession(v.page), crashed = new Promise((r) => v.page.once("crash", r)); cdp.send("Page.crash").catch(() => {}); await crashed;
  v.page = await v.open(); const t = v.toast("Night Drive.wav");
  ok("after the page was killed, the app says the split stopped and what is saved", !!(await v.until("the toast", async () => /stopped at (50|75) %\. That part is saved/.test(await t.innerText()), 20000)));
  await v.shot("3-after-kill", false); await v.btn("Resume", t).click();
  const back = await v.until("progress after the kill", () => v.pct()); ok("Resume in the toast opens the panel and goes on, without the song being loaded again", back >= 50, back);
  await v.tracksUp();
  ok("the split finishes: four tracks and their charts, named after their song", (await v.wavs()) === 4 && /Night Drive\.wav/.test(await v.text()));
  ok("the panel says the tracks are kept", /saved on this device until you split something else/.test(await v.card("complete").innerText())); await v.shot("4-done");
  const p = await v.print(); ok("only the finished tracks and their index are left on the device", Object.keys(p).length === 9, Object.keys(p));
  await v.ctx.close(); return p;
}
/* never interrupted; ends while the user is elsewhere; reopened, deleted */
async function straight() {
  const v = await visitor("straight", { delay: 20 }); await v.audio(); await v.load(); await v.split(); await v.saving("yes");
  await v.go("library");
  ok("a split that ends while you look at something else says so", !!(await v.until("the ready toast", async () => /tracks of “Night Drive\.wav” are ready/.test(await v.toast("are ready").innerText()))));
  await v.btn("Open", v.toast("are ready")).click(); await v.tracksUp(); ok("…and Open brings its tracks up", (await v.wavs()) === 4);
  const p = await v.print();
  await v.page.reload(); await v.audio();
  ok("after a reload the saved tracks are offered", !!(await v.until("the saved card", async () => (await v.btn("Open", v.card("complete")).count()) === 1))); await v.shot("5-saved");
  await v.btn("Open", v.card("complete")).click(); await v.tracksUp(); ok("…and open with their charts", (await v.wavs()) === 4);
  await v.btn("Delete", v.card("complete")).click(); await v.btn("Undo", v.toast("deleted")).click();
  ok("Delete can be undone", !!(await v.until("the card again", async () => (await v.card("complete").count()) === 1, 10000)) && Object.keys(await v.print()).length === 9);
  await v.load(); await v.split(); await v.page.waitForTimeout(200); ok("splitting the same song again just opens it", !!(await v.until("the saved tracks", async () => /Charting/.test(await v.text()) || (await v.btn("▶ Play stems").count()) > 0, 6000))); await v.tracksUp();
  await v.btn("Delete", v.card("complete")).click(); await v.split(); await v.tracksUp(); await v.page.waitForTimeout(9000);
  ok("a split started right after Delete is not deleted by it", (await v.card("complete").count()) === 1 && Object.keys(await v.print()).length === 9 && !/another tab/.test(await v.page.locator("body").innerText()));
  await v.btn("Delete", v.card("complete")).click();
  ok("…and Delete deletes when it isn't undone", !!(await v.until("the files to go", () => v.page.evaluate(async () => { try { await (await navigator.storage.getDirectory()).getDirectoryHandle("ttp-split"); return false; } catch (e) { return e.name === "NotFoundError"; } }), 15000)));
  await v.ctx.close(); return p;
}
/* Private Browsing: no storage, for the page or its worker — the split still works and says it isn't kept */
async function unsaved() {
  const NO = `navigator.storage.getDirectory = () => Promise.reject(new DOMException("no", "UnknownError"));\n`;
  const v = await visitor("unsaved", { delay: 5, before: async (c) => { await c.route(/stem-worker\.js/, async (r) => r.fulfill({ contentType: "text/javascript", body: NO + (await (await r.fetch()).text()) })); await c.addInitScript(NO); } });
  await v.audio(); await v.load(); await v.btn("30 s").click(); await v.page.locator('#ttp-stems input[inputmode="decimal"]').fill("0:40"); await v.split(); await v.saving("no");
  ok("a browser that can't save says so, and to keep the page open", /isn't being saved.*Private Browsing.*Keep this page open/s.test(await v.page.locator('[data-split-saving="no"]').innerText())); await v.shot("6-private");
  await v.tracksUp(); ok("a section keeps its place in the song, saved or not", /section from 0:40/.test(await v.text())); ok("…and the split still finishes", (await v.wavs()) === 4 && (await v.page.locator("[data-saved-split]").count()) === 0); await v.ctx.close();
}
/* runs out of memory half-way; then another song would replace what was saved */
async function replaced() {
  const v = await visitor("replaced", { delay: 5, before: (c) => c.addInitScript(() => localStorage.setItem("ttp:stems:fast", "0")), crashAt: 30 }); await v.audio(); await v.load(); await v.split();
  ok("a split that runs out of memory keeps its finished part and offers to go on", !!(await v.until("the failure", async () => /Stem separation failed: std::bad_alloc.*What is finished is saved: close other tabs, reload the page and tap Resume/s.test(await v.text()) && /is 25 % split/.test(await v.card("unfinished").innerText()))));
  const short = path.join(path.dirname(file), "Other Song.wav"), m = sr * 12, w2 = Buffer.concat([wav.subarray(0, 44), wav.subarray(44 + 4 * sr, 44 + 4 * (sr + m))]); w2.writeUInt32LE(36 + m * 4, 4); w2.writeUInt32LE(m * 4, 40); fs.writeFileSync(short, w2);
  await v.page.locator("label", { hasText: "Upload audio / video" }).locator("input").setInputFiles(short); await v.until("the other song", async () => (await has(v.page, /Other Song/)) && (await has(v.page, /key [A-G]/)) && !(await has(v.page, /⏳/)), 60000);
  await v.split(); const ask = v.card("unfinished");
  ok("splitting another song asks before it replaces an unfinished split", !!(await v.until("the question", async () => /Night Drive\.wav is 25 % split\. Splitting Other Song\.wav replaces it\./.test(await ask.innerText()), 10000))); await v.shot("7-replace");
  await v.btn("Keep it").click(); ok("Keep it leaves the saved part alone", (await v.btn("Resume").count()) === 1 && Object.keys(await v.print()).length > 9);
  await v.split(); await v.btn("Replace it").click(); await v.tracksUp();
  ok("Replace it splits the new song", (await v.wavs()) === 4 && Object.entries(await v.print()).filter(([k]) => /i16$/.test(k)).every(([, x]) => x.startsWith(`${m * 2}:`))); await v.ctx.close();
}
const only = (o) => JSON.stringify(Object.entries(o || {}).filter(([k]) => /-[LR]\.i16$/.test(k)).sort());
const [a, b] = await Promise.all([interrupted, straight, unsaved, ...(REAL ? [] : [replaced])].map((f) => f().catch((e) => { ok(`${f.name} ran to the end`, false, String(e.message).split("\n")[0]); return null; })));
ok("paused, resumed, killed and resumed = never interrupted, bit for bit", a && only(a).length > 100 && only(a) === only(b), a && only(a) === only(b) ? undefined : [a, b]);
ok("no errors on the page", errs.length === 0, errs.slice(0, 4));
const bad = app.steps.filter((x) => !x.ok).length; await app.close();
console.log(bad ? `\n${bad} CHECKS FAILED` : "\nALL OK"); process.exit(bad ? 1 : 0);
