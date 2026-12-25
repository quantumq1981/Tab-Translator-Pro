/* "Clean up" (clean-core.js + clean-worker.js + clean-audio.js + the vendored engine): what is found, offered, fixed and left
 * alone; the worker protocol; cancel; the deploy list and the panel's wiring. `node clean-audio.mjs` (part of npm test). */
import fs from "node:fs"; import path from "node:path"; import { createHash } from "node:crypto"; import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = fileURLToPath(new URL("..", import.meta.url)), read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log("  ✗ " + m); } };
const DIR = (read("clean-core.js").match(/vendor\/(stemsplit-enhance-[0-9a-f]{8})\//) || [])[1], url = (f) => pathToFileURL(path.join(ROOT, f)).href;
const { CLEAN, checkRecording, cleanRecording, lightPlan, steadyNoise } = await import(url("clean-core.js"));

/* ---------- the vendored engine is what the NOTICE says, and only one is there ---------- */
{
  const notice = read(`vendor/${DIR}/NOTICE.txt`), pins = [...notice.matchAll(/^ {2}(\S+\.js)\s+([0-9a-f]{64})$/gm)];
  ok(pins.length === 11, "the NOTICE pins every engine file");
  for (const [, f, h] of pins) ok(createHash("sha256").update(read(`vendor/${DIR}/${f}`)).digest("hex") === h, `${f} matches its SHA-256`);
  ok(/commit [0-9a-f]{40}/.test(notice) && /MIT License/.test(notice), "the NOTICE names the source commit and carries the licence");
  ok(fs.readdirSync(path.join(ROOT, "vendor")).filter((d) => d.startsWith("stemsplit-enhance-")).length === 1, "exactly one engine version is vendored");
  const sib = path.join(ROOT, "../Guitar-Piano-Audio-Stem-Extract");
  if (fs.existsSync(path.join(sib, "packages/core/src/enhance/hum.ts"))) {
    const m = await import("../scripts/vendor_enhance.mjs").catch(() => null);
    if (m && process.versions.node >= "22.13") { const b = m.build(sib); console.log(b.id === DIR.slice(-8) ? "  (the app beside this repo has the same engine)" : `  note: the app beside this repo has a newer engine (${b.id}) — run scripts/vendor_enhance.mjs to take it`);
      if (b.id === DIR.slice(-8)) for (const [f, s] of b.files) ok(read(`vendor/${DIR}/${f}`) === s, `${f} is what the script writes`); }
  }
}

/* ---------- signals ---------- */
const SR = 44100, rng = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
/* plucked chords with uneven timing (a perfectly periodic pattern is itself a comb of lines, 60 Hz among them) */
const music = (sec, sr = SR, roots = [130.8, 98, 110, 87.3], seed = 5) => { const x = new Float32Array(Math.round(sec * sr)), r = rng(seed); let k = 0;
  for (let s = 0; s < x.length; s += Math.round(sr * (0.45 + 0.15 * r())), k++) { const root = roots[Math.floor(k / 4) % roots.length], minor = Math.floor(k / 4) % roots.length === 2;
    for (const f of [root, root * 1.5, root * 2, root * (minor ? 2.378 : 2.52)]) { const a = 0.04 * (0.7 + 0.6 * r()); for (let i = s; i < Math.min(x.length, s + 1.2 * sr); i++) { const t = (i - s) / sr; for (let h = 1; h < 5; h++) x[i] += a / h * Math.exp(-2.5 * h * t) * Math.sin(2 * Math.PI * f * h * t); } } }
  for (let i = 0; i < x.length; i++) x[i] += 0.0004 * (r() * 2 - 1); return x; };
const p95 = (x, sr = SR) => { const k = Math.round(sr * 0.05), d = []; for (let s = 0; s + k <= x.length; s += k) { let e = 0; for (let i = s; i < s + k; i++) e += x[i] * x[i]; d.push(10 * Math.log10(e / k + 1e-20)); } d.sort((a, b) => a - b); return d[Math.floor(d.length * 0.95)]; };
const BUZZ = [[1, .8], [2, .45], [3, .5], [5, .3]], BP = BUZZ.reduce((s, [, a]) => s + a * a / 2, 0);
const buzz = (x, db, f0 = 60, sr = SR) => { const g = 10 ** ((p95(x, sr) + db) / 20) / Math.sqrt(BP); return x.map((v, i) => v + g * BUZZ.reduce((s, [h, a]) => s + a * Math.sin(2 * Math.PI * f0 * h * i / sr + h), 0)); };
const line = (x, f, sr = SR) => { let re = 0, im = 0; const a = Math.round(sr), b = x.length - a; for (let i = a; i < b; i++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * (i - a) / (b - a)); re += w * x[i] * Math.cos(2 * Math.PI * f * i / sr); im += w * x[i] * Math.sin(2 * Math.PI * f * i / sr); } return 20 * Math.log10(4 * Math.hypot(re, im) / (b - a) + 1e-12); };
const M = music(24), ids = (r) => r.faults.map((f) => f.id).join();

/* ---------- what is found and what is offered ---------- */
{
  const c = checkRecording([M], SR); ok(!c.offer && !c.faults.length, `a clean recording: nothing found, nothing offered (${ids(c)})`);
  const m16 = music(24, 16000); ok(!checkRecording([m16], 16000).offer, "…nor on the 16 kHz copy the page checks");
  for (const f0 of [50, 60]) { const r = checkRecording([buzz(m16, -8, f0, 16000)], 16000); ok(r.offer && r.faults[0].id === "hum" && r.faults[0].text.includes(`${f0} Hz`), `loud ${f0} Hz hum is offered (${r.faults.map((f) => f.text)})`); }
  const said = checkRecording([buzz(M, -8)], SR).faults[0].text; ok(/about (7|8|9) dB under the music/.test(said), `it says how loud the hum is: "${said}"`);
  ok(/about as loud as the music/.test(checkRecording([buzz(M, 2)], SR).faults[0].text), "…in words when it is as loud as the music");
  const soft = checkRecording([buzz(M, -25)], SR); ok(ids(soft) === "hum" && !soft.offer, "hum too quiet to cost accuracy is fixable but not offered by itself");
  ok(CLEAN.offerHumDb === -15, "the offer threshold is the measured one");
  const low = music(24, SR, [41.2, 55, 49, 43.7]); ok(!ids(checkRecording([low], SR)).includes("rumble"), "a bass guitar's low notes are not rumble");
  const inv = checkRecording([M, M.map((v) => -v)], SR); ok(inv.offer && ids(inv).includes("polarity"), "channels that cancel are offered");
  const one = checkRecording([M, new Float32Array(M.length)], SR); ok(!one.offer && ids(one).includes("one-sided"), "a dead channel is fixable, not offered (reading is unaffected)");
  const e = checkRecording([new Float32Array(SR * 5)], SR); ok(!e.offer && !e.faults.length, "silence: nothing to do"); ok(!checkRecording([M.slice(0, 4000)], SR).offer, "a tenth of a second: nothing to do");
}

/* ---------- strong steady noise, found without quiet gaps; sustained music is not noise ---------- */
const room = (x, db, sr = SR) => { const r = rng(77), a = Math.exp(-2 * Math.PI * 200 / sr), w = new Float32Array(x.length); let y = 0, e = 0; for (let i = 0; i < x.length; i++) { y = a * y + (r() * 2 - 1); w[i] = y; e += y * y; } const g = 10 ** ((p95(x, sr) + db) / 20) / Math.sqrt(e / x.length); return x.map((v, i) => v + g * w[i]); };
{
  const noisy = room(M, -8), c = checkRecording([noisy], SR); ok(c.offer && ids(c).includes("noise") && /strong background noise, about [4-9] dB under/.test(c.faults.find((f) => f.id === "noise").text), `loud room noise under music that never stops is offered (${c.faults.map((f) => f.text)})`);
  const m16 = music(24, 16000); ok(checkRecording([room(m16, -8, 16000)], 16000).offer, "…on the 16 kHz copy too"); ok(!checkRecording([room(M, -25)], SR).offer, "quiet room noise is not");
  const saw = (f, i, ph) => { let v = 0; for (let h = 1; h * f < 6000 && h < 30; h++) v += Math.sin(2 * Math.PI * f * h * i / SR + ph * h) / h; return v; }, syn = (fn) => Float32Array.from({ length: SR * 20 }, (_, i) => fn(i)), chord = [130.8, 164.8, 196];
  const pads = { "a held organ chord": syn((i) => 0.05 * chord.reduce((s, f) => s + Math.sin(2 * Math.PI * f * i / SR) + 0.5 * Math.sin(4 * Math.PI * f * i / SR), 0)), "a detuned synth pad": syn((i) => 0.01 * chord.reduce((s, f) => s + [-.7, 0, .8].reduce((t, k) => t + saw(f * 2 ** (k * 0.01), i, k * 7), 0), 0)), "a distorted power-chord drone": syn((i) => 0.2 * Math.tanh(4 * (saw(82.4, i, 0) + saw(123.6, i, 1)))) };
  for (const [name, x] of Object.entries(pads)) ok(!ids(checkRecording([x], SR)).includes("noise"), `${name} is not noise (spread ${steadyNoise(x, SR).spreadDb.toFixed(1)}, rough ${steadyNoise(x, SR).roughDb.toFixed(1)})`);
  // a picked line: single notes that die away, as on a solo guitar
  const solo = new Float32Array(SR * 24), rs = rng(8); for (let s = 0; s < solo.length; s += Math.round(SR * (0.35 + 0.3 * rs()))) { const f = 110 * 2 ** (Math.floor(25 * rs()) / 12), a = 0.1 * (0.6 + 0.8 * rs()); for (let i = s; i < Math.min(solo.length, s + SR); i++) { const t = (i - s) / SR; for (let h = 1; h < 5; h++) solo[i] += a / h * Math.exp(-5 * h * t) * Math.sin(2 * Math.PI * f * h * t); } }
  const noisySolo = room(solo, -8), err = (a) => 10 * Math.log10(a.reduce((t, v, i) => t + (v - solo[i]) ** 2, 0)), r = cleanRecording([noisySolo, noisySolo], SR); ok(r.done.includes("background noise lowered by up to 12 dB") && err(noisySolo) - err(r.channels[0]) > 4, `noise lowered: ${(err(noisySolo) - err(r.channels[0])).toFixed(1)} dB closer to the clean take`);
  const both = cleanRecording([buzz(noisySolo, -6)], SR); ok(/hum/.test(both.done.join()) && /noise/.test(both.done.join()) && err(both.channels[0]) < err(noisySolo) - 3, `hum and noise together: both treated (${both.done.join("; ")})`);
  const nan = noisy.slice(); nan[5000] = NaN; const q = cleanRecording([nan], SR); ok(q.channels[0].every(Number.isFinite), "a corrupt sample doesn't spread");
  ok(steadyNoise(new Float32Array(SR * 5), SR) === null && steadyNoise(M.slice(0, 3000), SR) === null, "silence and scraps have no noise profile");
}

/* ---------- what cleaning does, and doesn't ---------- */
{
  const src = [buzz(M, -6), buzz(M, -6)], keep = src.map((c) => c.slice()), seen = [];
  const r = cleanRecording(src, SR, (p) => seen.push(p));
  ok(r.changed && r.done.length === 1 && /hum removed \(60 Hz/.test(r.done[0]), `hum: cleaned and said so (${r.done})`);
  ok(r.channels.length === 2 && r.channels[0].length === M.length, "same channels, same length");
  for (const f of [60, 120, 180, 300]) ok(line(r.channels[0], f) < line(src[0], f) - 15, `${f} Hz down ${(line(src[0], f) - line(r.channels[0], f)).toFixed(0)} dB`);
  for (const f of [98, 130.8, 261.6]) ok(Math.abs(line(r.channels[0], f) - line(M, f)) < 0.7, `the note at ${f} Hz is untouched (${(line(r.channels[0], f) - line(M, f)).toFixed(2)} dB)`);
  ok(Math.abs(p95(r.channels[0]) - p95(M)) < 1, "the level is what the music's was");
  ok(seen.length > 3 && seen.every((p, i) => p <= 1 && (!i || p >= seen[i - 1])) && seen[seen.length - 1] === 1, "progress only goes up, to 1");
  ok(src.every((c, k) => c.every((v, i) => v === keep[k][i])), "the input is not modified");
  const none = cleanRecording([M], SR); ok(!none.changed && none.channels[0] === M && !none.done.length, "nothing to fix → the same channels back, nothing claimed");
  const inv = cleanRecording([M, M.map((v) => -v)], SR), sum = inv.channels[0].map((v, i) => (v + inv.channels[1][i]) / 2); ok(Math.abs(p95(sum) - p95(M)) < 0.5, "cancelling channels add up again");
  const tone = Float32Array.from({ length: SR * 4 }, (_, i) => 0.5 * Math.sin(2 * Math.PI * 220 * i / SR) + 0.3 * Math.sin(2 * Math.PI * 331 * i / SR)), clipped = tone.map((v) => Math.max(-0.7, Math.min(0.7, v)));
  const c = cleanRecording([clipped], SR), err = (a) => a.reduce((t, v, i) => t + (v - tone[i]) ** 2, 0); ok(c.done.includes("clipped peaks rebuilt") && err(c.channels[0]) < err(clipped) / 10, `clipped peaks are rebuilt (error ÷ ${(err(clipped) / err(c.channels[0])).toFixed(0)}, ${c.faults.map((f) => f.text)})`);
  const plan = lightPlan({ findings: [{ id: "mud", severity: "minor" }, { id: "harsh", severity: "minor" }, { id: "wide-dynamics" }, { id: "quiet" }], tonal: { rumble: null, mud: 9, harsh: 9, sibilance: 9, lowMid: -20, air: -20 }, dcOffset: [0], hum: null, signalLevelDb: -20, noiseFloorDb: -60, channelCount: 1, integratedLufs: -40, plrDb: 25, loudnessRangeLu: 20, longestClipMs: 0, clipEvents: 0, sampleRate: SR });
  ok(!plan.faults.length && !plan.settings.eq.enabled && !plan.settings.compressor.enabled && !plan.settings.output.enabled && !plan.settings.deess.enabled, "tone, dynamics and level are never touched");
}

/* ---------- the worker and its loader, with a stand-in Worker that runs the real worker file ---------- */
{
  const workers = []; let hold = false;
  class FakeWorker { constructor(u, o) { this.url = String(u); this.type = o && o.type; this.dead = false; workers.push(this); }
    postMessage(data, transfer) { const got = structuredClone(data, { transfer }); if (hold) return;
      (async () => { const self = { postMessage: (m, t) => { const c = structuredClone(m, { transfer: t || [] }); if (!this.dead) this.onmessage({ data: c }); } };
        globalThis.self = self; await import(this.url + (this.url.includes("?") ? "&" : "?") + "w=" + workers.length); await self.onmessage({ data: got }); })(); }
    terminate() { this.dead = true; } }
  globalThis.Worker = FakeWorker; const A = await import(url("clean-audio.js") + "?v=test1");
  const src = buzz(M, -6), copy = src.slice(), seen = [];
  const c = await A.check([src], SR); ok(c.offer && c.faults[0].id === "hum", "check: through the worker");
  const r = await A.clean([src], SR, { onProgress: (p) => seen.push(p) });
  ok(r.changed && r.channels[0].length === src.length && line(r.channels[0], 60) < line(copy, 60) - 15, "clean: through the worker"); ok(seen.length && seen.every((p) => p >= 0 && p <= 1), "progress reaches the page");
  ok(src.length === copy.length && src.every((v, i) => v === copy[i]), "the page's audio is neither moved nor changed");
  ok(workers.length === 2 && workers.every((w) => w.dead && w.type === "module" && w.url.includes("clean-worker.js?v=test1")), "a module worker per job, ended after it, with the deploy stamp");
  hold = true; const p = A.clean([src], SR).then(() => null, (e) => e); while (workers.length < 3) await new Promise((r2) => setTimeout(r2, 5)); await new Promise((r2) => setTimeout(r2, 20));
  const chk = A.check([src], SR).then(() => null, (e) => e); await new Promise((r2) => setTimeout(r2, 20));
  ok(A.cancel() === true, "cancel stops a cleanup"); const e = await p; ok(e && e.cancelled === true && workers[2].dead, "…and its promise says it was cancelled"); ok(A.cancel() === false, "nothing left to cancel (a running check isn't one)"); void chk;
  hold = false; globalThis.Worker = class { constructor() { throw new Error("no module workers"); } };
  ok((await A.check([src], SR)).offer, "no Worker: runs on the page"); let msg = ""; try { await A.clean([], SR); } catch (x) { msg = x.message; } ok(/no audio/.test(msg), "no audio is an error, not a hang");
  delete globalThis.Worker; delete globalThis.self;
}

/* ---------- surround recordings: one fold-down, at decode (Codex, PR #219) ---------- */
{
  const E = await (await import("./bench/lib.mjs")).loadEngine(), lit = (n, k) => E.foldToStereo(Array.from({ length: n }, (_, c) => Float32Array.of(c === k ? 1 : 0))).map((x) => +x[0].toFixed(3)).join(" ");
  const h = 0.707, want = { 3: ["1 0", "0 1", `${h} ${h}`], 4: ["1 0", "0 1", `${h} 0`, `0 ${h}`], 5: ["1 0", "0 1", `${h} ${h}`, `${h} 0`, `0 ${h}`], 6: ["1 0", "0 1", `${h} ${h}`, "0 0", `${h} 0`, `0 ${h}`],
    7: ["1 0", "0 1", `${h} ${h}`, "0 0", `${h} ${h}`, `${h} 0`, `0 ${h}`], 8: ["1 0", "0 1", `${h} ${h}`, "0 0", `${h} 0`, `0 ${h}`, `${h} 0`, `0 ${h}`] };
  for (const [n, rows] of Object.entries(want)) { const got = rows.map((_, k) => lit(+n, k)); ok(got.join("|") === rows.join("|"), `${n} channels fold to left and right`, got); }
  const two = [Float32Array.of(1), Float32Array.of(2)]; ok(E.foldToStereo(two) === two && E.foldToStereo([two[0]]).length === 1, "stereo and mono come back untouched"); ok(E.foldToStereo(null).length === 0, "nothing in, nothing out");
}

/* ---------- the page ---------- */
{
  const ui = read("TabDecoderPro.tsx"), html = read("index.html"), pages = read(".github/workflows/pages.yml");
  ok(/<script type="module" async src="\.\/clean-audio\.js"><\/script>/.test(html), "index.html loads the glue, async");
  ok(/cp clean-audio\.js clean-core\.js clean-worker\.js _site\//.test(pages) && /cp -r vendor\/stemsplit-enhance-\* _site\/vendor\//.test(pages) && /clean-audio\.js\?v=\$\{BUILD\}/.test(pages), "the deploy ships and stamps it");
  ok(ui === read("TabDecoderPro.txt"), "the .txt mirror is current");
  const panel = ui.slice(ui.indexOf("function AudioImport("), ui.indexOf("function StemsPanel("));
  ok(/<CleanUpCard /.test(panel) && /onClick=\{runCleanUp\}/.test(panel), "the Audio panel has Clean up");
  ok(/if \(r\.offer\) setCleanUp|&& r\.offer\) setCleanUp/.test(panel) && !/\.then\([^)]*\)\s*=>[^;]*runCleanUp\(\)/.test(panel), "a check only offers; nothing is cleaned without a tap");
  ok(/const resetFor = \(label\) => \{ \+\+loadSeq\.current; cancelCleanUp\(\); setCleanUp\(null\)/.test(panel), "opening another recording cancels a cleanup and clears its card");
  ok((panel.match(/if \(seq !== loadSeq\.current\) return;/g) || []).length >= 4, "a cleanup or undo that finishes late never lands on another recording");
  ok(/holdRead\(label, \(\) => \{ setOverrides\(\{\}\); prepare\(isolate, kind\); \}\)/.test(panel), "with chord edits on the chart the re-read asks first");
  ok(/foldToStereo\(/.test(ui.slice(ui.indexOf("async function decodeAudioBytes("), ui.indexOf("async function shareOrDownload("))) && (ui.match(/\.decodeAudioData\(/g) || []).length === 1, "every decoded recording is folded to at most two channels, in the one place that decodes");
  ok(/getSource=\{sourceForSplit\}/.test(panel), "a split reads the cleaned recording");
}
console.log(`${bad ? "✗" : "✓"} clean up: ${n - bad}/${n} checks`); process.exit(bad ? 1 : 0);   // (the stand-in check left hanging on purpose keeps a timer)
