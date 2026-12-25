/* Both REAL apps on one origin, as on GitHub Pages: the Stem Splitter app (Guitar-Piano-Audio-Stem-Extract, a real
 * build with its real model) splits a clip on an emulated phone, then TTP opens the tracks from the shared storage.
 *
 *   node bench/appstems-real-e2e.mjs --site <folder> --clip <mix.wav, ~10 s>
 *
 * <folder>/Guitar-Piano-Audio-Stem-Extract/ = that repo's dist, built with VITE_BASE=/Guitar-Piano-Audio-Stem-Extract/
 * and VITE_MODEL_MIRROR=/Guitar-Piano-Audio-Stem-Extract/__models, the two model files under __models/<sha256>.onnx(.data). */
import fs from "node:fs"; import path from "node:path"; import http from "node:http"; import { createRequire } from "node:module";
import * as L from "./lib.mjs"; import { routeOffline } from "./offline.mjs";
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const { chromium, devices } = createRequire(import.meta.url)(arg("playwright", "/opt/node-tools/node_modules/playwright"));
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".tsx": "text/plain", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const roots = { "/Guitar-Piano-Audio-Stem-Extract/": path.join(arg("site"), "Guitar-Piano-Audio-Stem-Extract"), "/Tab-Translator-Pro/": L.repo };
const server = http.createServer((q, r) => {
  const p = decodeURIComponent(new URL(q.url, "http://x").pathname), k = Object.keys(roots).find((x) => p.startsWith(x)), f = k && path.join(roots[k], p.slice(k.length) || "index.html");
  if (!f || !f.startsWith(roots[k]) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.statusCode = 404; r.end(); return; }
  r.setHeader("content-type", MIME[path.extname(f)] || "application/octet-stream"); r.setHeader("content-length", fs.statSync(f).size); fs.createReadStream(f).pipe(r);
});
await new Promise((r) => server.listen(0, "localhost", r));
const origin = `http://localhost:${server.address().port}`, t0 = Date.now(); let bad = 0;
const ok = (n, c, x) => { if (!c) bad++; console.log(c ? "OK  " : "FAIL", `[${((Date.now() - t0) / 1000).toFixed(0)} s]`, n, x !== undefined ? JSON.stringify(x).slice(0, 200) : ""); };
const browser = await chromium.launch(), ctx = await browser.newContext({ ...devices["iPhone 15"] });
await routeOffline(ctx, { origin });
const page = await ctx.newPage(), errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(origin + "/Guitar-Piano-Audio-Stem-Extract/"); await page.waitForFunction(() => crossOriginIsolated, null, { timeout: 30000 });
await page.locator(".file-pick input[type=file]").setInputFiles(arg("clip")); await page.locator(".facts").waitFor();
await page.locator("label.choice", { hasText: "6 stems" }).click(); await page.getByRole("button", { name: /^Separate into/ }).click();
await page.waitForFunction(() => /Stems on this device/.test(document.querySelector("main")?.textContent || "") || document.querySelector(".notice--problem"), null, { timeout: 280000, polling: 500 });
ok("the Stem Splitter app split the clip on this device", !(await page.locator(".notice--problem").count()));
await page.goto(origin + "/Tab-Translator-Pro/?import=stems");
const panel = page.locator("#ttp-stems"); await panel.getByText(path.basename(arg("clip"))).waitFor({ timeout: 90000 });
const roles = (await panel.locator("select").evaluateAll((s) => s.map((x) => x.value))).slice(0, 6);
ok("Tab Translator Pro opened its six tracks", roles.join() === "vocals,drums,bass,guitar,piano,other", roles);
await page.waitForFunction(() => { const b = [...document.querySelectorAll("#ttp-stems [data-stem-tab] button")].find((x) => /Guitar → Tab/.test(x.textContent)); return b && !b.disabled; });
await panel.getByRole("button", { name: "🎸 Guitar → Tab (ML)" }).click();
const h = panel.getByText(/notes from the guitar model/); await h.waitFor({ timeout: 240000 });
ok("and wrote the tab from its guitar track", /[1-9]\d* notes.*read from Guitar/.test((await h.innerText()).replace(/\s+/g, " ")), (await h.innerText()).slice(0, 90));
await page.goto(origin + "/Guitar-Piano-Audio-Stem-Extract/");
ok("the split is still there in the Stem Splitter app", await page.getByText(/ready|Stems on this device|stems/i).first().waitFor({ timeout: 30000 }).then(() => page.evaluate(async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle("device-run"); let n = 0; for await (const k of d.keys()) if (k.endsWith(".wav")) n++; return n === 6; })));
ok("no page errors", !errs.length, errs.slice(0, 3));
await browser.close(); server.close(); process.exit(bad ? 1 : 0);
