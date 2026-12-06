// Whisper output → timing vs singing (voiced phrases of the isolated stem), repetition structure, sections.
import fs from "node:fs";
import * as L from "../lib.mjs";
const E = await L.loadEngine();
const W = (process.env.WB || "./work") + "/";
const readWav = (p) => { const b = fs.readFileSync(p); const n = (b.length - 44) / 2; const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = b.readInt16LE(44 + 2 * i) / 32768; return x; };
const files = process.argv.slice(2);
const TRUTH = JSON.parse(fs.readFileSync(new URL("./truth.json", import.meta.url)));
const cls = (r) => !r ? "none" : /chorus|refrain/i.test(r) && !/pre|post/i.test(r) ? "chorus" : /verse|bridge|pre|post/i.test(r) ? "verse" : "none";
function score(wav, secs, dur) {
  const T = TRUTH[wav]; if (!T) return "";
  const tb = T.slice(1).map((x) => x[1]), pb = secs.slice(1).map((s) => s.startSec);
  const used = new Set(); let hit = 0; for (const b of tb) { const j = pb.findIndex((p, k) => !used.has(k) && Math.abs(p - b) <= 3); if (j >= 0) { used.add(j); hit++; } }
  const P = pb.length ? hit / pb.length : 0, R = hit / tb.length, F = P + R ? 2 * P * R / (P + R) : 0;
  let n = 0, ok = 0; for (let t = 0.25; t < dur; t += 0.5) { const tr = T.find((x) => t >= x[1] && t < x[2]); const pr = secs.find((s) => t >= s.startSec && t < s.endSec); if (!tr) continue; n++; if (cls(tr[0]) === cls(pr && pr.role)) ok++; }
  return `  [boundary F ${(100 * F).toFixed(0)} · role ${(100 * ok / n).toFixed(0)}%]`;
}
const pcmCache = {}, secCache = {};
const isNoise = (t) => !t.trim() || /^\s*[\[(♪*].*[\])♪*]?\s*$/.test(t.trim()) || /^\s*(♪|\.+)\s*$/.test(t);
for (const f of files) {
  const o = JSON.parse(fs.readFileSync(W + f));
  console.log(`\n### ${o.model} ${o.dtype}  load ${o.tLoad.toFixed(1)} s  peak RSS ${o.rssMB} MB`);
  for (const [wav, r] of Object.entries(o.out)) {
    const pcm = pcmCache[wav] || (pcmCache[wav] = readWav(W + wav));
    const vp = E.voicedPhrases(pcm, 16000, {});
    const voiced = (t) => vp.some((p) => t >= p.startSec && t < p.endSec);
    let lines;
    if (f.startsWith("outw-")) {
      // words → lines: drop tags, keep words inside (or within 0.5 s of) singing, snap a word's start into its phrase,
      // a new line where the singing pauses (> GAP s between words)
      const GAP = +(process.env.GAP || 0.7);
      const words = (r.chunks || []).filter((c) => !isNoise(c.text) && !/[\[\]()♪]/.test(c.text)).map((c) => ({ text: c.text.trim(), s: c.timestamp[0], e: c.timestamp[1] != null ? c.timestamp[1] : c.timestamp[0] + 0.3 }));
      const near = (w) => vp.find((p) => w.e > p.startSec - 0.5 && w.s < p.endSec + 0.5);
      const kept = words.filter((w) => process.env.NOGATE || near(w)).map((w) => { const p = near(w); return { ...w, s: p && w.s < p.startSec ? p.startSec : w.s }; });
      lines = []; let cur = null;
      for (const w of kept) { if (!cur || w.s - cur.endSec > GAP) { cur = { text: w.text, startSec: w.s, endSec: w.e }; lines.push(cur); } else { cur.text += " " + w.text; cur.endSec = Math.max(cur.endSec, w.e); } }
    } else lines = (r.chunks || []).filter((c) => !isNoise(c.text)).map((c) => ({ text: c.text.trim(), startSec: c.timestamp[0], endSec: c.timestamp[1] != null ? c.timestamp[1] : c.timestamp[0] + 3 }));
    if (process.env.SPLIT && !f.startsWith("outw-")) {
      // one segment → its sung lines: cut at . ? ! , and at a capitalised word (Whisper capitalises a new line); drop tags;
      // time by syllable share, then each piece starts at the sung-phrase onset nearest its share (inside the segment)
      const out = [];
      for (const l of lines) {
        const clean = l.text.replace(/\[[^\]]*\]|\([^)]*\)|♪/g, " ").replace(/\s+/g, " ").trim(); if (!clean) continue;
        const parts = clean.split(/(?<=[.?!,])\s+|\s+(?=(?!I\b|I'|I'm\b)[A-Z])/).map((x) => x.trim()).filter((x) => x.split(" ").length >= (process.env.MINW ? +process.env.MINW : 2) || x === clean);
        const merged = []; for (const x of parts) { if (merged.length && x.split(" ").length < 3) merged[merged.length - 1] += " " + x; else merged.push(x); }
        const syl = merged.map((x) => Math.max(1, E.countSyllables(x))), tot = syl.reduce((a, b) => a + b, 0);
        const ons = vp.map((p) => p.startSec).filter((t) => t >= l.startSec - 0.5 && t < l.endSec);
        let acc = 0; const starts = merged.map((x, i) => { const t = l.startSec + (l.endSec - l.startSec) * acc / tot; acc += syl[i]; return t; });
        if (process.env.SNAP && ons.length) for (let i = 0; i < starts.length; i++) { const lo = i ? starts[i - 1] + 0.5 : -1e9; const c = ons.filter((o) => o > lo).sort((a, b) => Math.abs(a - starts[i]) - Math.abs(b - starts[i]))[0]; if (c != null && Math.abs(c - starts[i]) < 3) starts[i] = c; }
        merged.forEach((x, i) => out.push({ text: x, startSec: starts[i], endSec: i + 1 < merged.length ? starts[i + 1] : l.endSec }));
      }
      lines = out;
    }
    // coverage of singing by segments, and segment time with no singing (0.1 s sampling)
    let vt = 0, vc = 0, st = 0, sv = 0;
    for (let t = 0; t < r.dur; t += 0.1) { const v = voiced(t), s = lines.some((l) => t >= l.startSec && t < l.endSec); if (v) { vt++; if (s) vc++; } if (s) { st++; if (v) sv++; } }
    const onsets = vp.filter((p, i) => i === 0 || p.startSec - vp[i - 1].endSec > 0.6).map((p) => p.startSec);
    const startErr = lines.map((l) => Math.min(...onsets.map((o) => Math.abs(o - l.startSec))));
    const med = startErr.length ? startErr.slice().sort((a, b) => a - b)[Math.floor(startErr.length / 2)] : NaN;
    const within1 = startErr.filter((e) => e <= 1).length;
    const ly = E.lyricStructure({ lines });
    const fams = new Set(ly.blocks.filter((b) => b.repeated).map((b) => b.family));
    const inRun = ly.lines.filter((l) => l.inRun).length;
    const key = wav;
    const audio = secCache[key] || (secCache[key] = E.detectSections(pcm, 16000, {}));
    const withLy = E.sectionsWithLyrics(audio, { lines }, { duration: r.dur });
    console.log(`${wav.padEnd(18)} ${r.dur.toFixed(0)} s  RTF ${r.rtf.toFixed(3)}  lines ${lines.length}  singing covered ${(100 * vc / Math.max(1, vt)).toFixed(0)}%  segment time sung ${(100 * sv / Math.max(1, st)).toFixed(0)}%  start→onset median ${med.toFixed(2)} s, ≤1 s ${within1}/${lines.length}  repeated lines ${inRun}  families ${fams.size}`);
    console.log(`   audio : ${audio.sections.map((s) => s.label + "@" + s.startSec.toFixed(0)).join(" · ")}${score(wav, audio.sections, r.dur)}`);
    console.log(`   +ASR  : ${withLy.sections.map((s) => s.label + "@" + s.startSec.toFixed(0)).join(" · ")}${score(wav, withLy.sections, r.dur)}`);
    if (process.env.SHOW) for (const l of lines) console.log(`      ${l.startSec.toFixed(1)}–${l.endSec.toFixed(1)}  ${l.text}`);
  }
}
