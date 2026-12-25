/* Tune the audio-chord decoder on the DEV half of the real recordings (realpairs.mjs — needs its links and private folder).
 *   node bench/realsweep.mjs --dir <private folder> --sets '{"base":{},"cp":{"changePenalty":0.2}}' [--front '{...nnls opts}'] [--per 1]
 *   --src other | other+bass | other|bass | both   read split stems instead of the mix: <dir>/stems/<i>-<stem>.f32 (16 kHz mono, split-file.mjs);
 *   --src app = the app's own chartsFromStems (a set may name { "role": "other" }; default the band chart).
 *   "+" mixes them, "other|bass" takes the chord tones from `other` and the bass note from `bass`. Beats stay the mix's.
 * Every set is analyzeAudioChords options on top of { vocabulary: "chart" }. The front end (NNLS chroma) and the beats are cached
 * per --front, so a set costs only the decode. Prints the mean per song, the paired difference to the first set with its
 * standard error over songs, how many songs got better / worse, and chord changes a minute against the truth's.
 * There is deliberately no --split: the test half is read by realpairs.mjs, once per frozen configuration. */
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto"; import { execFileSync, spawn } from "node:child_process";
import * as L from "./lib.mjs";
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i < 0 ? d : process.argv[i + 1]; };
const DIR = arg("dir"), CACHE = path.join(DIR, "cache"), PAIRS = JSON.parse(fs.readFileSync(path.join(L.here, "realpairs.json"), "utf8")), SPLIT = L.songSplits(PAIRS.map((p) => p.song));
const sets = JSON.parse(arg("sets", '{"base":{}}')), front = arg("front", "{}"), src = arg("src", "mix"), tag = (src === "mix" || src === "app" ? "" : "-" + src.replace("+", "_plus_").replace("|", "_over_")) + (front === "{}" ? "" : "-" + crypto.createHash("sha1").update(front).digest("hex").slice(0, 8));
const links = PAIRS.map((_, i) => JSON.parse(fs.readFileSync(path.join(CACHE, `link-${i}.json`), "utf8"))), M = ["root", "majmin", "sevenths", "pcs", "bass", "seg"];
const use = PAIRS.map((_, i) => i).filter((i) => SPLIT[i] === "dev" && links[i].ok && links[i].match >= 0.6 && links[i].match - (links[i].other || 0) >= 0.06);
const cutSegs = (segs, a, b) => segs.map((s) => ({ ...s, t0: Math.max(0, s.t0 - a), t1: Math.min(b, s.t1) - a })).filter((s) => s.t1 > s.t0);
if (arg("worker") !== undefined) {
  const [k, n] = arg("worker").split("/").map(Number), own = path.join(CACHE, `s${process.pid}.tsx`);
  fs.copyFileSync(process.env.ENGINE || path.join(L.repo, "engine.tsx"), own); const E = await L.loadEngine(own); fs.unlinkSync(own); fs.unlinkSync(path.join(L.here, `.engine-s${process.pid}.mjs`));
  const out = {}, rootOf = (x) => /^[A-G][#b]?/.exec(x)[0];
  // the shown percentage against how often the root is right: mean gap (ece, 10 bins), share of the time under 40 % (the review list)
  const calOf = (ev, truth, a, b) => {
    const B = Array.from({ length: 10 }, () => [0, 0, 0]); let n = 0, low = 0;
    for (let t = a + 0.1; t < b; t += 0.2) { const g = truth.find((x) => x.t0 <= t && t < x.t1), e = ev.find((x) => x.startSec <= t && t < x.startSec + x.durSec); if (!g || !e || g.label === "N") continue; const c = B[Math.min(9, Math.floor(e.prob * 10))]; c[0]++; c[1] += e.prob; c[2] += rootOf(g.label) === rootOf(e.symbol) ? 1 : 0; n++; if (e.prob < 0.4) low++; }
    return { B, low: n ? low / n : 0 };
  };
  // a set may name { "net": "lv0" } or "lv0+lv1": a chord model's outputs, <dir>/cache/cm/<net>-<i>.npy (frames × 100), averaged as probabilities per head
  const npy = (f) => { const b = fs.readFileSync(f), h = b.readUInt16LE(8), a = b.subarray(10 + h); return new Float32Array(a.buffer.slice(a.byteOffset, a.byteOffset + a.byteLength)); }, nets = new Map();
  const netOf = (name, i) => {
    const key = name + i; if (nets.has(key)) return nets.get(key);
    const ms = name.split("+").map((x) => E.chordModelLogp(npy(path.join(CACHE, "cm", `${x}-${i}.npy`)), 512 / 22050)), m = ms[0];
    if (ms.length > 1) for (let j = 0; j < m.logp.length; j++) m.logp[j] = Math.log(ms.reduce((a, x) => a + Math.exp(x.logp[j]), 0) / ms.length);
    nets.clear(); nets.set(key, m); return m;
  };
  for (let u = k; u < use.length; u += n) {
    const i = use[u], f = path.join(CACHE, `fr-${i}${tag}.json`);
    let c;
    if (fs.existsSync(f)) c = JSON.parse(fs.readFileSync(f, "utf8"));
    else {
      const raw = execFileSync("ffmpeg", ["-v", "error", "-i", path.join(DIR, "audio", PAIRS[i].audio), "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], { maxBuffer: 1 << 30 });
      const pcm = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)), stem = (k) => { const b = fs.readFileSync(path.join(DIR, "stems", `${i}-${k}.f32`)); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); }, read = (x) => E.nnlsChromagram(x, 16000, JSON.parse(front));
      let fr;
      const norm = (v) => { let m = 1e-9; for (const x of v) m = Math.max(m, x); return Array.from(v, (x) => x / m); };
      if (src === "mix") fr = read(pcm);
      else if (src === "both") {                                        // the mix's evidence and the stems' (other|bass), half and half
        const m = read(pcm), a = read(stem("other")), b = read(stem("bass")), add = (x, y) => { const p = norm(x), q = norm(y); return p.map((v, k) => v + q[k]); };
        fr = { ...m, frames: m.frames.map((f, j) => (a.frames[j] ? { ...f, chroma: add(f.chroma, a.frames[j].chroma), bass: add(f.bass, (b.frames[j] || f).bass) } : f)) };
      }
      else if (src.includes("|")) { const [a, b] = src.split("|").map((k) => read(stem(k))); fr = { ...a, frames: a.frames.map((f, j) => ({ ...f, bass: (b.frames[j] || f).bass })) }; }
      else { const xs = src.split("+").map(stem), y = new Float32Array(xs[0].length); for (const x of xs) for (let j = 0; j < y.length; j++) y[j] += x[j] || 0; fr = read(y); }
      const bt = E.detectBeats(pcm, 16000), r6 = (v) => Array.from(v, (x) => +x.toPrecision(5));
      c = { fr: { ...fr, frames: fr.frames.map((x) => ({ t: x.t, chroma: r6(x.chroma), bass: r6(x.bass), level: x.level, energy: x.energy })) }, beats: Array.from(bt.beats), bpm: bt.bpm };
      fs.writeFileSync(f, JSON.stringify(c));
    }
    const l = links[i], a = l.cov.audioFrom, b = Math.min(l.cov.audioTo, l.truth[l.truth.length - 1].t1), gt = cutSegs(l.truth, a, b);
    out[i] = {};
    for (const [name, o] of Object.entries(sets)) {
      const st = (k) => { const b = fs.readFileSync(path.join(DIR, "stems", `${i}-${k}.f32`)); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
      const ev = src === "app" ? E.chartsFromStems({ other: st("other"), bass: st("bass"), vocals: st("vocals") }, 16000, { vocabulary: "chart", ...o, beats: c.beats, bpm: c.bpm, ...(o.net ? { chordModel: netOf(o.net, i) } : {}) }).charts.find((x) => x.role === (o.role || "band")).events
        : E.analyzeAudioChords(new Float32Array(16), 16000, { vocabulary: "chart", ...o, beats: c.beats, bpm: c.bpm, _frames: c.fr, ...(o.net ? { chordModel: netOf(o.net, i) } : {}) }).events;
      const est = cutSegs(ev.map((e) => ({ t0: e.startSec, t1: e.startSec + e.durSec, symbol: e.symbol })), a, b).map((s) => ({ symbol: s.symbol, startSec: s.t0, durSec: s.t1 - s.t0 }));
      out[i][name] = { ...L.score(gt, est, E.QUALITIES, b - a), rate: est.length / (b - a) * 60, ...calOf(ev, l.truth, a, b), truthRate: gt.length / (b - a) * 60 };
    }
  }
  process.stdout.write(JSON.stringify(out)); process.exit(0);
}
const J = +arg("jobs", 4), res = Object.assign({}, ...await Promise.all(Array.from({ length: J }, (_, j) => new Promise((ok, no) => { let s = ""; const c = spawn(process.execPath, [process.argv[1], ...process.argv.slice(2), "--worker", `${j}/${J}`], { stdio: ["ignore", "pipe", "inherit"] }); c.stdout.on("data", (d) => (s += d)); c.on("exit", (e) => (e ? no(new Error("worker failed")) : ok(JSON.parse(s)))); }))));
const songs = [...new Set(use.map((i) => PAIRS[i].song))], of = (n, m) => songs.map((s) => { const v = use.filter((i) => PAIRS[i].song === s).map((i) => res[i][n][m]); return v.reduce((a, b) => a + b, 0) / v.length; }), mean = (v) => v.reduce((a, b) => a + b, 0) / v.length, names = Object.keys(sets);
console.log(`real recordings, DEV: ${use.length} recordings, ${songs.length} songs (truth ${mean(of(names[0], "truthRate")).toFixed(0)} changes/min)\n` + "".padEnd(20) + M.map((m) => m.padStart(9)).join("") + "  chg/min   Δroot ± se   Δmajmin ± se  Δsevenths  better/worse (majmin)   shown%  root right%  gap  <40%");
const cal = (n) => { const T = Array.from({ length: 10 }, () => [0, 0, 0]); for (const i of use) res[i][n].B.forEach((c, k) => c.forEach((v, q) => (T[k][q] += v))); const N = T.reduce((a, c) => a + c[0], 0), s = (q) => T.reduce((a, c) => a + c[q], 0) / N * 100; return `${s(1).toFixed(0)}  ${s(2).toFixed(0)}  ${(100 * T.reduce((a, c) => a + Math.abs(c[1] - c[2]), 0) / N).toFixed(1)}  ${(100 * mean(of(n, "low"))).toFixed(0)}%`; };
for (const n of names) {
  const d = (m) => { const x = of(n, m), y = of(names[0], m), v = x.map((a, i) => 100 * (a - y[i])), mu = mean(v); return [mu, Math.sqrt(mean(v.map((a) => (a - mu) ** 2)) / (v.length - 1)), v]; }, [r, rs] = d("root"), [q, qs, qv] = d("majmin"), f = (x) => (x >= 0 ? "+" : "") + x.toFixed(1);
  console.log(n.padEnd(20) + M.map((m) => (100 * mean(of(n, m))).toFixed(1).padStart(9)).join("") + mean(of(n, "rate")).toFixed(0).padStart(8) + `   ${f(r)} ± ${rs.toFixed(1)}   ${f(q)} ± ${qs.toFixed(1)}   ${f(d("sevenths")[0])}   ${qv.filter((x) => x > 0.5).length}/${qv.filter((x) => x < -0.5).length}   ${cal(n)}`);
}
if (arg("per")) for (const s of songs) console.log(s.slice(0, 28).padEnd(30) + names.map((n) => (100 * of(n, "root")[songs.indexOf(s)]).toFixed(0).padStart(5) + "/" + (100 * of(n, "majmin")[songs.indexOf(s)]).toFixed(0) + "/" + (100 * of(n, "sevenths")[songs.indexOf(s)]).toFixed(0)).join(""));
