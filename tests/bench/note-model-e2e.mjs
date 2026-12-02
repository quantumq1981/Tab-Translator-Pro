/* Voices (ML) in the real app, headless Chromium (esm.sh allowed for TF.js + basic-pitch):
 *  1. iPhone UA → the worker path runs on TF.js CPU and returns the basic-pitch contract.
 *  2. Desktop UA, WebGL forced to fail shader linking (the iPhone error) on the main thread →
 *     the core retries on CPU and still returns notes.
 * Run: node bench/note-model-e2e.mjs   (≈ 1 min; 4 s of audio) */
import { startApp } from "./e2e-app.mjs";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
const tone = `(() => { const sr = 16000, x = new Float32Array(sr * 4); for (let i = 0; i < x.length; i++) x[i] = 0.3 * Math.sin(2 * Math.PI * 220 * i / sr) + 0.2 * Math.sin(2 * Math.PI * 329.63 * i / sr); return x; })()`;
let fails = 0;
for (const run of ["iphone", "webgl-fail"]) {
  const app = await startApp({ context: run === "iphone" ? { userAgent: IPHONE } : {} });
  const { page, ok } = app;
  await page.waitForFunction(() => typeof window.TTP_NOTE_MODEL === "function", null, { timeout: 30000 });
  const r = await page.evaluate(async ({ run, tone }) => {
    const pcm = eval(tone);
    let prog = 0;
    if (run === "iphone") {
      const out = await window.TTP_NOTE_MODEL(pcm, 16000, { onProgress: (p) => { prog = Math.max(prog, p); } });
      return { backend: out.backend, T: out.frames.length, P: out.frames[0].length, fr: out.frameRate, min: out.minMidi, prog, peak: Math.max(...out.frames.map((r) => Math.max(...r))) };
    }
    const orig = WebGL2RenderingContext.prototype.getProgramParameter;
    let forced = 0;
    WebGL2RenderingContext.prototype.getProgramParameter = function (p, n) { if (n === this.LINK_STATUS) { forced++; return false; } return orig.call(this, p, n); };
    const core = await import("/note-model-core.js");
    const out = await core.transcribeNotesPcm(pcm, 16000, { backend: "webgl" });
    return { backend: out.backend, T: out.frames.length, P: out.frames[0].length, forced, peak: Math.max(...out.frames.map((r) => Math.max(...r))) };
  }, { run, tone });
  if (run === "iphone") ok("iPhone: worker on TF.js CPU, basic-pitch contract", r.backend === "cpu" && r.P === 88 && r.T > 300 && Math.abs(r.fr - 86.13) < 0.01 && r.min === 21 && r.prog > 0 && r.peak > 0.3, r);
  else ok("WebGL link failure → retried on CPU", r.forced > 0 && r.backend === "cpu" && r.P === 88 && r.peak > 0.3, r);
  const errs = app.errors().filter((l) => !/Failed to link|getProgramInfoLog|WebGL/.test(l));
  ok("no console errors", !errs.length, errs);
  fails += app.steps.filter((s) => !s.ok).length;
  await app.close();
}
process.exit(fails ? 1 : 0);
