/* Does cleaning a damaged recording help TTP read it? Chord accuracy on band mixes + note F1 of the guitar model on the
 * guitar alone, as recorded / damaged / damaged-then-cleaned, at several damage levels.
 *   STEMCMP=<clips folder, see ../stemcompare/README.md> node reading.mjs [--set gsmix] [--part 0/4] [--only hum-12,…] [--no-tab] [--tag name]
 * Levels are dB against the loud passages (95th percentile of 50 ms frame RMS), as the cleanup engine reports them.
 * Cleans with clean-core.js, exactly as the page does. Writes <clips>/log/reading-<set>-<tag>-<part>.json; --sum prints the table. */
import fs from "node:fs"; import { fileURLToPath } from "node:url"; import { createRequire } from "node:module"; import * as L from "../lib.mjs";
const REPO = fileURLToPath(new URL("../../..", import.meta.url)).replace(/\/$/, ""), S = process.env.STEMCMP, SR = 44100;
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i < 0 ? d : process.argv[i + 1]; };
const SET = arg("set", "gsmix"), TAG = arg("tag", "vendor"), [PART, OF] = arg("part", "0/1").split("/").map(Number), dir = `${S}/${SET}`;
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
if (process.argv.includes("--sum")) {
  const R = {};
  for (const f of fs.readdirSync(S + "/log").filter((f) => f.startsWith(`reading-${SET}-${TAG}-`))) for (const r of JSON.parse(fs.readFileSync(`${S}/log/${f}`))) (R[r.damage] ??= []).push(r);
  console.log("damage".padEnd(14), "clips", " root r→c".padEnd(16), "majmin r→c".padEnd(16), "sevenths r→c".padEnd(16), "tab F1 r→c".padEnd(16), "fixed on the mix (! = offered) | on the guitar");
  for (const [d, rs] of Object.entries(R)) {
    const p = (k) => { const a = rs.map((r) => r[k]).filter((x) => x); return a.length ? `${mean(a.map((x) => x[0])).toFixed(1)} → ${mean(a.map((x) => x[1])).toFixed(1)}` : "—"; };
    const count = (k) => { const st = {}; for (const r of rs) for (const s of r[k] || []) st[s] = (st[s] || 0) + 1; return Object.entries(st).map(([a, n]) => `${a} ${n}`).join(", "); };
    console.log(d.padEnd(14), String(rs.length).padEnd(5), p("root").padEnd(16), p("majmin").padEnd(16), p("sevenths").padEnd(16), p("tab").padEnd(16), count("stages"), "|", count("gstages"));
  }
  process.exit(0);
}
const eng = await L.loadEngine();
const { cleanRecording } = await import("../../../clean-core.js");
const rd = (p) => { const b = fs.readFileSync(p), a = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), n = a.length / 2, l = new Float32Array(n), r = new Float32Array(n); for (let i = 0; i < n; i++) { l[i] = a[2 * i]; r[i] = a[2 * i + 1]; } return [l, r]; };
const m16 = (c) => { const o = new Float32Array(c[0].length); for (let i = 0; i < o.length; i++) o[i] = (c[0][i] + c[1][i]) / 2; return eng.resampleTo(o, SR, 16000); };
const p95 = (c) => { const k = Math.round(SR * 0.05), d = []; for (let s = 0; s + k <= c[0].length; s += k) { let e = 0; for (let i = s; i < s + k; i++) { const v = (c[0][i] + c[1][i]) / 2; e += v * v; } if (e / k > 1e-14) d.push(10 * Math.log10(e / k)); } d.sort((a, b) => a - b); return d[Math.floor(d.length * 0.95)]; };
/* damage: mains buzz (harmonics as a guitar pickup hears them), white hiss, room rumble-noise (−6 dB/oct), clipping */
const BUZZ = [[1, .8], [2, .45], [3, .5], [4, .2], [5, .3], [6, .1], [7, .2], [9, .15], [11, .1], [13, .08], [15, .06]], BP = BUZZ.reduce((s, [, a]) => s + a * a / 2, 0);
const amp = (c, db) => 10 ** ((p95(c) + db) / 20);
const DMG = {
  none: (c) => c,
  hum: (c, db, R, k) => { const f0 = k % 2 ? 50 : 60, g = amp(c, db) / Math.sqrt(BP); const h = Float32Array.from(c[0], (_, i) => { let s = 0; for (const [n, a] of BUZZ) s += a * Math.sin(2 * Math.PI * f0 * n * i / SR + n); return g * s; }); return c.map((x) => x.map((v, i) => v + h[i])); },
  hiss: (c, db, R) => { const g = amp(c, db); return c.map((x) => x.map((v) => v + g * Math.sqrt(-2 * Math.log(R() + 1e-12)) * Math.cos(2 * Math.PI * R()))); },
  room: (c, db, R) => { const g = amp(c, db), a = Math.exp(-2 * Math.PI * 200 / SR), n = c[0].length; const w = new Float32Array(n); let y = 0, e = 0; for (let i = 0; i < n; i++) { y = a * y + (R() * 2 - 1); w[i] = y; e += y * y; } const q = g / Math.sqrt(e / n); return c.map((x) => x.map((v, i) => v + q * w[i])); },
  clip: (c, db) => { const pk = Math.max(...c.map((x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0))), t = pk * 10 ** (db / 20); return c.map((x) => x.map((v) => Math.max(-t, Math.min(t, v)) / t * 0.95)); },
};
const LEVELS = arg("only", "none,hum-6,hum-12,hum-20,hum-30,hiss-10,hiss-20,hiss-30,room-6,room-12,room-20,clip-6,clip-12").split(",");
/* the note model */
let cr = null, ort = null; if (!process.argv.includes("--no-tab")) { ort = createRequire(S + "/ort/x.js")("onnxruntime-node"); cr = await ort.InferenceSession.create(REPO + "/models/guitar-crnn/guitar-gaps.w8.onnx", { intraOpNumThreads: 1 }); }
const H = { onset: "reg_onset_output", offset: "reg_offset_output", frame: "frame_output", velocity: "velocity_output" };
const model = async (seg) => { const r = await cr.run({ [cr.inputNames[0]]: new ort.Tensor("float32", seg, [1, seg.length]) }); return Object.fromEntries(Object.entries(H).map(([k, n]) => [k, Float32Array.from(r[n].data)])); };
const f1 = async (c, ref) => { const { notes } = await eng.transcribeGuitar(m16(c), model), P = []; ref.forEach((r, i) => notes.forEach((n, j) => { const d = Math.abs(r.onset - n.startSec); if (d <= .05 && r.midi === n.midi) P.push([d, i, j]); })); P.sort((x, y) => x[0] - y[0]); const A = new Set(), B = new Set(); for (const [, i, j] of P) if (!A.has(i) && !B.has(j)) { A.add(i); B.add(j); } return 200 * A.size / (ref.length + notes.length); };
const NM = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const sev = (label) => { const m = /^([A-G])([#b]?):?([^/]*)/.exec(label), q = m[3]; return ((NM[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? 11 : 0)) % 12) + ":" + (/^(min7|min9)/.test(q) ? "m7" : /^hdim/.test(q) ? "h" : /^min/.test(q) ? "m" : /^maj(7|9)/.test(q) ? "M7" : /^(7|9|13|11)/.test(q) ? "7" : /^dim/.test(q) ? "d" : ""); };
const lab = (l) => { const s = new Set([...l.pcs].map((p) => (p - l.root + 12) % 12)), mi = s.has(3) && !s.has(4); return l.root + ":" + (mi ? (s.has(6) && !s.has(7) ? (s.has(10) ? "h" : "d") : s.has(10) ? "m7" : "m") : s.has(11) ? "M7" : s.has(10) ? "7" : ""); };
const chords = (c, t) => { const ev = eng.analyzeAudioChords(m16(c), 16000, { vocabulary: "chart" }).events; let n = 0, a = 0, b = 0, s = 0; for (let x = .05; x < t.dur; x += .1) { const g = t.chords.find((q) => q.onset_s <= x && x < q.offset_s); if (!g) continue; n++; const e = ev.find((v) => v.startSec <= x && x < v.startSec + v.durSec), l = e && L.parseLabel(e.symbol, eng.QUALITIES); if (!l || l.root !== g.root) continue; a++; const P = new Set(l.pcs); if (+(P.has((l.root + 3) % 12) && !P.has((l.root + 4) % 12)) === g.minor) b++; if (lab(l) === sev(g.label)) s++; } return [a, b, s].map((v) => 100 * v / n); };
const ids = JSON.parse(fs.readFileSync(dir + "/ids.json")), out = [];
for (let k = PART; k < ids.length; k += OF) {
  const id = ids[k], t = JSON.parse(fs.readFileSync(`${dir}/${id}.json`)), src = { mix: rd(`${dir}/${id}.mix.f32`), gtr: rd(`${dir}/${id}.guitar.f32`) };
  for (const d of LEVELS) {
    const [, kind, db] = /^([a-z]+)(-?\d+)?$/.exec(d), rec = { id, damage: d };
    for (const w of ["mix", "gtr"]) {
      if (w === "gtr" && !cr) continue;
      const c = DMG[kind](src[w], +db, L.rng(9 + k), k), r = cleanRecording(c, SR), cl = r.channels, stages = r.faults.map((f) => f.id + (f.reading ? "!" : ""));
      if (w === "mix") { const a = chords(c, t), b = stages.length ? chords(cl, t) : a; rec.root = [a[0], b[0]]; rec.majmin = [a[1], b[1]]; rec.sevenths = [a[2], b[2]]; rec.stages = stages; }
      else { const a = await f1(c, t.notes); rec.tab = [a, stages.length ? await f1(cl, t.notes) : a]; rec.gstages = stages; }
    }
    out.push(rec);
  }
}
fs.mkdirSync(S + "/log", { recursive: true }); fs.writeFileSync(`${S}/log/reading-${SET}-${TAG}-${PART}.json`, JSON.stringify(out));
