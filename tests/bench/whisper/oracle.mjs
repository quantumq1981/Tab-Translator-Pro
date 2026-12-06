/* Peg with PERFECT text (no lyrics: placeholder lines of unique made-up words, with Peg's real line
 * and repeat pattern — V1 · V2 · Chorus · solo · V2 · Chorus ×3):
 *   plain / labels — the sheet timed by the app's own aligner (alignLyrics on the vocal stem), with and without [names];
 *   timed          — each section's lines spread evenly over its annotated time (truth.json has section times only), an
 *                    80 % sung share per line: SYNTHETIC times, not perfect timing and not an upper bound.
 *   WB=<work dir> node oracle.mjs        (needs <work dir>/audio/peg.wav — see README) */
import fs from "node:fs"; import * as L from "../lib.mjs"; import { uniq } from "./words.mjs";
const E = await L.loadEngine();
const WB = process.env.WB || "./work";
const b = fs.readFileSync(WB + "/audio/peg.wav"); const n = (b.length - 44) / 2, x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = b.readInt16LE(44 + 2 * i) / 32768; const dur = n / 16000;
const T = JSON.parse(fs.readFileSync(new URL("./truth.json", import.meta.url)))["audio/peg.wav"];
const cls = (r) => !r ? "none" : /chorus|refrain/i.test(r) && !/pre|post/i.test(r) ? "chorus" : /verse|bridge|pre|post/i.test(r) ? "verse" : "none";
const score = (secs) => {
  const tb = T.slice(1).map((t) => t[1]), pb = secs.slice(1).map((s) => s.startSec), u = new Set(); let h = 0;
  for (const q of tb) { const j = pb.findIndex((p, k) => !u.has(k) && Math.abs(p - q) <= 3); if (j >= 0) { u.add(j); h++; } }
  const P = pb.length ? h / pb.length : 0, R = h / tb.length, F = P + R ? 2 * P * R / (P + R) : 0;
  let m = 0, o = 0; for (let t = 0.25; t < dur; t += 0.5) { const tr = T.find((q) => t >= q[1] && t < q[2]), pr = secs.find((s) => t >= s.startSec && t < s.endSec); if (!tr) continue; m++; if (cls(tr[0]) === cls(pr && pr.role)) o++; }
  return `boundary F ${(100 * F).toFixed(0)} · role ${(100 * o / m).toFixed(0)}%   ${secs.map((s) => s.label + "@" + s.startSec.toFixed(0)).join(" · ")}`;
};
const V1 = Array.from({ length: 6 }, uniq), V2 = Array.from({ length: 6 }, uniq), C = Array.from({ length: 5 }, uniq);
const form = [["Verse", V1], ["Verse", V2], ["Chorus", C], ["Verse", V2], ["Chorus", C], ["Chorus", C], ["Chorus", C]];
const audio = E.detectSections(x, 16000, {});
console.log("audio only          ", score(audio.sections));
const bars = Array.from({ length: 130 }, (_, i) => ({ number: i + 1, timeSig: [4, 4], events: [{ symbol: "C", beat: 0, durBeats: 4, qbeat: 0, qdur: 4, midis: [60] }] }));
for (const lab of [false, true]) {
  const sheet = form.map(([h, ls]) => (lab ? `[${h}]\n` : "") + ls.join("\n")).join("\n\n");
  const m = E.alignLyrics(E.parseLyrics(sheet), { timeSig: [4, 4], tempo: 118, bars }, { samples: x, sampleRate: 16000 }, JSON.parse(process.env.OPTS || "{}"));
  console.log(`perfect text ${lab ? "labels" : "plain "} `, score(E.sectionsWithLyrics(audio, m, { duration: dur }).sections));
}
const at = [[16, 42], [42, 66], [66, 85], [118, 156], [156, 175], [175, 194], [194, 213]], lines = [];
form.forEach(([, ls], k) => { const [s, e] = at[k], d = (e - s) / ls.length; ls.forEach((t, i) => lines.push({ text: t, startSec: s + i * d, endSec: s + (i + 0.8) * d })); });
console.log("perfect text, spread in sections", score(E.sectionsWithLyrics(audio, { lines }, { duration: dur }).sections));
