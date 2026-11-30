/* Offline routing for every real-app test (headless Chromium): the sandbox has no CDN access, and a test
 * must not depend on one anyway. Install it on a Playwright BrowserContext right after newContext():
 *
 *   import { routeOffline } from "./offline.mjs";
 *   const off = await routeOffline(ctx, { origin });          // origin = the local test server
 *   …
 *   off.blocked   // every outside request that was refused (url list) — report it if a test cares
 *
 * What it does:
 *   · Babel standalone (the dev page's in-browser transpiler, unpkg.com) → tests/node_modules/@babel/standalone,
 *     the SAME 7.25.6 file the page pins by SRI hash (sha384-EIcs…QOI), so the integrity check still passes.
 *   · React: the page uses the vendored UMD (vendor/react-18.3.1) — nothing to do. The old esm.sh React URLs are
 *     still answered from --deps/all.mjs when a --deps bundle is given (older recipes), else refused.
 *   · Google Fonts → an empty stylesheet (the page falls back to system fonts, no console error).
 *   · PDF.js 3.11.174 on cdnjs (older benches) → tests/node_modules/pdfjs-dist. The app itself uses the
 *     vendored 4.10.38, same-origin.
 *   · Everything else outside `origin` is REFUSED and recorded in `blocked` (fail-closed: a new CDN dependency
 *     shows up as a blocked URL instead of a silent network call). `allow` (array of hosts) or the
 *     command-line flag `--online host1,host2` lets named hosts through for the benches that measure a real
 *     download (bench/scnet-e2e.mjs: the full SCNet weights on huggingface.co).
 * Playwright: routes registered LATER win, so the catch-all goes first. Docs: bench/README.md "Offline". */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const argOf = (k) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : undefined; };
const readMaybe = (f) => { try { return fs.readFileSync(f); } catch (_) { return null; } };

export const BABEL_URL = "https://unpkg.com/@babel/standalone@7.25.6/babel.min.js";
const BABEL_FILE = require.resolve("@babel/standalone/babel.min.js");

export async function routeOffline(ctx, { origin, deps = argOf("deps"), allow = [] } = {}) {
  const online = new Set([...(allow || []), ...((argOf("online") || "").split(",").filter(Boolean))]);
  const blocked = [];
  const js = (body) => ({ status: 200, contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body });
  const isLocal = (u) => (origin ? u.startsWith(origin) : /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(u)) || /^(data|blob):/.test(u);

  // 1. catch-all (registered first = lowest priority): refuse and record anything outside the test server
  await ctx.route((url) => !isLocal(url.href), (r) => {
    const u = r.request().url();
    let host = ""; try { host = new URL(u).host; } catch (_) {}
    if (online.has(host)) return r.continue();
    blocked.push(u);
    return r.abort("blockedbyclient");
  });

  // 2. the local stand-ins
  const babel = (deps && readMaybe(path.join(deps, "babel.min.js"))) || fs.readFileSync(BABEL_FILE);
  await ctx.route(BABEL_URL, (r) => r.fulfill({ ...js(""), body: babel }));
  await ctx.route(/^https:\/\/fonts\.googleapis\.com\//, (r) => r.fulfill({ status: 200, contentType: "text/css", headers: { "access-control-allow-origin": "*" }, body: "/* offline */" }));
  await ctx.route(/^https:\/\/fonts\.gstatic\.com\//, (r) => r.fulfill({ status: 404, body: "" }));
  let pdfDir = null; try { pdfDir = path.dirname(require.resolve("pdfjs-dist/build/pdf.min.js")); } catch (_) {}
  if (pdfDir) await ctx.route(/^https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/pdf\.js\/3\.11\.174\/(pdf(?:\.worker)?\.min\.js)$/, (r) => {
    const f = r.request().url().match(/(pdf(?:\.worker)?\.min\.js)$/)[1];
    r.fulfill(js(fs.readFileSync(path.join(pdfDir, f))));
  });
  const all = deps && readMaybe(path.join(deps, "all.mjs"));
  if (all) {
    await ctx.route("https://esm.sh/__e2e/all.mjs", (r) => r.fulfill(js(all)));
    await ctx.route(/^https:\/\/esm\.sh\/react@18\.3\.1(\?.*)?$/, (r) => r.fulfill(js('export * from "/__e2e/all.mjs"; export { React as default } from "/__e2e/all.mjs";')));
    await ctx.route(/^https:\/\/esm\.sh\/react-dom@18\.3\.1\/client.*/, (r) => r.fulfill(js('import { createRoot, hydrateRoot } from "/__e2e/all.mjs"; export { createRoot, hydrateRoot }; export default { createRoot, hydrateRoot };')));
  }
  return { blocked, online: [...online] };
}
