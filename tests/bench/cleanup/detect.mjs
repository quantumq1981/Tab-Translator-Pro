/* What does Clean up report on clean recordings, and what does it catch once damage is mixed in?
 *   node detect.mjs <folder of mono/stereo f32 clips + list.json: [{ file, sampleRate, channels, set }]> [--part 0/4] | --sum
 * Reads through clean-core.js exactly as the page does (16 kHz copy). Damage levels are dB against the loud passages. */
import fs from "node:fs"; import * as L from "../lib.mjs"; import { checkRecording } from "../../../clean-core.js";
const D = process.argv[2], [PART, OF] = (process.argv.includes("--part") ? process.argv[process.argv.indexOf("--part") + 1] : "0/1").split("/").map(Number), SR = 16000;
if (process.argv.includes("--sum")) {
  const a = fs.readdirSync(D).filter((f) => /^detect-\d+\.json$/.test(f)).flatMap((f) => JSON.parse(fs.readFileSync(`${D}/${f}`)));
  for (const set of [...new Set(a.map((r) => r.set))]) { const r = a.filter((x) => x.set === set); console.log(`${set}: ${r.length} recordings`);
    const c = r.filter((x) => x.none.length); console.log("  clean: offered on", r.filter((x) => x.none.some((f) => f.reading)).length, "· fixable faults on", c.length, c.map((x) => `${x.file.slice(0, 24)}[${x.none.map((f) => f.id)}]`).join(" "));
    for (const d of Object.keys(r[0]).filter((k) => /-\d/.test(k))) { const id = d.startsWith("hum") ? "hum" : "noise"; console.log("  " + d.padEnd(8), "offered on", r.filter((x) => x[d].some((f) => f.id === id && f.reading)).length + "/" + r.length); } }
  process.exit(0);
}
const eng = await L.loadEngine(), list = JSON.parse(fs.readFileSync(D + "/list.json")), out = [];
const p95 = (x) => { const k = SR / 20, d = []; for (let s = 0; s + k <= x.length; s += k) { let e = 0; for (let i = s; i < s + k; i++) e += x[i] * x[i]; if (e / k > 1e-14) d.push(10 * Math.log10(e / k)); } d.sort((a, b) => a - b); return d[Math.floor(d.length * .95)]; };
const BUZZ = [[1, .8], [2, .45], [3, .5], [4, .2], [5, .3], [7, .2], [9, .15]], BP = BUZZ.reduce((s, [, a]) => s + a * a / 2, 0);
const MIX = { hum: (x, db, k) => { const g = 10 ** ((p95(x) + db) / 20) / Math.sqrt(BP), f = k % 2 ? 50 : 60; return Float32Array.from(x, (_, i) => g * BUZZ.reduce((s, [h, a]) => s + a * Math.sin(2 * Math.PI * f * h * i / SR + h), 0)); },
  room: (x, db, k) => { const R = L.rng(k + 3), a = Math.exp(-2 * Math.PI * 200 / SR), w = new Float32Array(x.length); let y = 0, e = 0; for (let i = 0; i < w.length; i++) { y = a * y + (R() * 2 - 1); w[i] = y; e += y * y; } const g = 10 ** ((p95(x) + db) / 20) / Math.sqrt(e / w.length); return w.map((v) => v * g); },
  hiss: (x, db, k) => { const R = L.rng(k + 9), g = 10 ** ((p95(x) + db) / 20) * Math.sqrt(3); return x.map(() => g * (R() * 2 - 1)); } };
for (let k = PART; k < list.length; k += OF) {
  const it = list[k], b = fs.readFileSync(it.file.startsWith("/") ? it.file : `${D}/${it.file}`), a = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + Math.min(b.length, 4 * it.channels * it.sampleRate * 90)));
  const ch = Array.from({ length: it.channels }, (_, c) => eng.resampleTo(Float32Array.from({ length: Math.floor(a.length / it.channels) }, (_, i) => a[i * it.channels + c]), it.sampleRate, SR)), mono = ch.length > 1 ? ch[0].map((v, i) => (v + ch[1][i]) / 2) : ch[0];
  const rec = { file: it.name || it.file, set: it.set, none: checkRecording(ch, SR).faults.map(({ id, reading }) => ({ id, reading })) };
  for (const [kind, levels] of [["hum", [-6, -12, -20]], ["room", [-6, -10, -12, -20]], ["hiss", [-10, -20]]]) for (const db of levels) { const w = MIX[kind](mono, db, k); rec[kind + db] = checkRecording(ch.map((c) => c.map((v, i) => v + w[i])), SR).faults.map(({ id, reading }) => ({ id, reading })); }
  out.push(rec);
}
fs.writeFileSync(`${D}/detect-${PART}.json`, JSON.stringify(out));
