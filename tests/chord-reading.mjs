/* Chord READING suite (2026-11-04) — how the audio decoder reads a recording:
 *   · minimum chord length (minDurationChordPath — the semi-Markov decode), proven EXACT against
 *     brute force on small random instances;
 *   · the user's key (keyLockPenalties + analyzeAudioChordsV2({ key, keyLock }));
 *   · evidence-adaptive decoding (weak evidence → steadier chords);
 *   · deleting / merging chords from the review list (removeChordEvents, mergeShortChords);
 *   · the UI contract (controls, re-decode wiring, chart key picker → decode, stems).
 * Accuracy lives in tests/bench/rhythm-key.mjs (dev/test split, full-mix condition). */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..");
globalThis.DOMParser = (await import("@xmldom/xmldom")).DOMParser;
const enginePath = path.join(here, ".engine.chordreading.mjs");
fs.writeFileSync(enginePath, fs.readFileSync(path.join(repo, "engine.tsx"), "utf8"));
const eng = await import(enginePath + "?t=" + Date.now());
const uiSrc = fs.readFileSync(path.join(repo, "TabDecoderPro.tsx"), "utf8");

let failures = 0, passes = 0;
const expect = (cond, msg) => { if (cond) passes++; else { failures++; console.error("FAIL:", msg); } };
const section = (name) => console.log(`\n— ${name}`);
const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

/* ---------------------------------------------------------------------------- */
section("minimum chord length — semi-Markov decode");
{
  // the score the DP maximises: Σ emission − cp·#label changes, every chord run ≥ D except a
  // run touching either end; the no-chord label (last) may be any length
  const scoreOf = (E, path, cp) => { let s = 0; for (let t = 0; t < E.length; t++) { s += E[t][path[t]]; if (t && path[t] !== path[t - 1]) s -= cp; } return s; };
  const valid = (path, D, NC) => {
    let i = 0;
    while (i < path.length) { let j = i; while (j < path.length && path[j] === path[i]) j++; if (path[i] !== NC && j - i < D && i > 0 && j < path.length) return false; i = j; }
    return true;
  };
  const brute = (E, D, cp) => {
    const T = E.length, K = E[0].length; let best = -Infinity;
    const p = new Array(T).fill(0);
    const rec = (t) => { if (t === T) { if (valid(p, D, K - 1)) best = Math.max(best, scoreOf(E, p, cp)); return; } for (let k = 0; k < K; k++) { p[t] = k; rec(t + 1); } };
    rec(0); return best;
  };
  const R = rng(7);
  let exact = 0, tried = 0, allValid = true;
  for (let n = 0; n < 60; n++) {
    const T = 5 + Math.floor(R() * 4), K = 3, D = 2 + Math.floor(R() * 2), cp = R() * 0.4;
    const E = Array.from({ length: T }, () => Array.from({ length: K }, () => R()));
    const path = eng.minDurationChordPath(E, null, D, { changePenalty: cp });
    tried++;
    if (!valid(path, D, K - 1)) allValid = false;
    if (Math.abs(scoreOf(E, path, cp) - brute(E, D, cp)) < 1e-9) exact++;
  }
  expect(allValid, "every decoded path keeps each chord for at least the minimum (rests and the two end runs excepted)");
  expect(exact === tried, `the decode is EXACT: optimal score on ${exact}/${tried} random instances checked by brute force`);
  expect(eng.minDurationChordPath([[1, 0], [0, 1]], null, 1, {}) === null, "a minimum of one unit leaves the HMM's own Viterbi path in charge (returns null)");
  // flicker: two labels alternating every unit with a small edge → one label held, not 12 changes
  const E = Array.from({ length: 12 }, (_, t) => [t % 2 ? 0.5 : 0.52, t % 2 ? 0.52 : 0.5, 0]);
  const p = eng.minDurationChordPath(E, null, 4, { changePenalty: 0.01 });
  let ch = 0; for (let t = 1; t < p.length; t++) if (p[t] !== p[t - 1]) ch++;
  expect(ch <= 2, `alternating evidence no longer flips every unit (changes: ${ch})`);
  // a forced rest (gated) stays a rest
  const g = new Array(12).fill(false); g[5] = g[6] = true;
  const pg = eng.minDurationChordPath(E, g, 3, {});
  expect(pg[5] === 2 && pg[6] === 2, "a gated (silent) span is decoded as no-chord");
}

/* ---------------------------------------------------------------------------- */
section("the user's key");
{
  const states = eng.chordStatesV2({ vocabulary: "chart" });
  const pick = (root, suffix) => states.findIndex((s) => s.root === root && (s.writeQ || s.quality).suffix === suffix && !s.inversion);
  const G = { tonic: 7, mode: "major" };
  const guide = eng.keyLockPenalties(states, G, {}), strict = eng.keyLockPenalties(states, G, { keyLock: "strict" });
  const at = (pen, r, q) => pen[pick(r, q)];
  // diatonic in G: G C D Em Am7 D7 F#m7♭5 — no penalty
  expect([[7, ""], [0, ""], [2, ""], [4, "m"], [9, "m7"], [2, "7"], [6, "m7♭5"]].every(([r, q]) => at(guide, r, q) === 0 && at(strict, r, q) === 0),
    "every diatonic chord of G major (incl. Am7 = ii7, D7 = V7, F#m7♭5 = vii) is free in both modes");
  expect(at(guide, 9, "7") > 0 && at(guide, 9, "") > 0 && at(guide, 8, "7") > at(guide, 9, ""), "in G, A / A7 / Ab7 cost something, Ab7 (three foreign tones) the most");
  expect(at(strict, 9, "7") >= 1e3 && at(strict, 9, "") >= 1e3 && at(strict, 7, "m") >= 1e3, "'only key chords' removes A7, A and Gm in G");
  expect(at(strict, 5, "") === 0 && at(strict, 0, "m") === 0 && at(strict, 3, "") === 0, "…but keeps the borrowed ♭VII (F), iv (Cm) and ♭VI (Eb)");
  expect(at(guide, 5, "") > 0 && at(guide, 5, "") < at(guide, 9, "7"), "with 'prefer', ♭VII costs less than a secondary dominant");
  const Am = eng.keyLockPenalties(states, "Am", { keyLock: "strict" });
  expect(at(Am, 4, "7") === 0 && at(Am, 2, "") === 0 && at(Am, 4, "m") === 0, "in A minor, E7 (harmonic minor V7), D (dorian IV) and Em are allowed");
  expect(eng.keyLockPenalties(states, null, {}) === null && eng.keyLockPenalties(states, "Dsus4", {}) === null, "no key / not a key → no penalties");

  // decode audio IN a key: an A-major triad heard in a song the user says is in G (strict) is
  // re-read as an in-key chord, and no event or alternative is outside G
  const VSR = 16000;
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const sig = new Float32Array(VSR * 8);
  const tone = (f, t0, t1, a) => { for (let i = Math.floor(t0 * VSR); i < Math.floor(t1 * VSR); i++) { let v = 0; for (let h = 1; h <= 6; h++) v += Math.sin(2 * Math.PI * h * f * i / VSR) / h; sig[i] += a * v; } };
  for (const [t0, t1, ms] of [[0, 2, [55, 59, 62]], [2, 4, [57, 61, 64]], [4, 6, [50, 54, 57]], [6, 8, [55, 59, 62]]]) for (const m of ms) tone(hz(m), t0, t1, 0.12);
  const beats = []; for (let t = 0; t <= 8.0001; t += 0.5) beats.push(+t.toFixed(3));
  const free = eng.analyzeAudioChordsV2(sig, VSR, { vocabulary: "chart", beats, bpm: 120 });
  const inG = eng.analyzeAudioChordsV2(sig, VSR, { vocabulary: "chart", beats, bpm: 120, key: "G", keyLock: "strict" });
  // a chord is "outside G" when a tone (or its bass) is not in the G-major scale and it is not
  // one of the borrowed chords 'only key chords' keeps (F, Cm, Eb, Bb and their 7ths)
  const G_SCALE = new Set([7, 9, 11, 0, 2, 4, 6]), MIX = new Set([3, 8, 10]);
  const outOfG = (sym) => {
    const p = eng.parseChordSymbolForVoicings(sym); if (!p.ok) return false;
    const pcs = p.formula.tones.map((t) => (p.rootPc + t.semi) % 12).concat(p.bassPc != null ? [p.bassPc] : []);
    if (pcs.every((x) => G_SCALE.has(x))) return false;
    const rel = (p.rootPc - 7 + 12) % 12;
    return !([10, 8, 3, 5].includes(rel) && pcs.every((x) => G_SCALE.has(x) || MIX.has((x - 7 + 12) % 12)));
  };
  expect(free.events.some((e) => e.symbol === "A"), `without a key the A-major chord reads A (${free.events.map((e) => e.symbol).join(" ")})`);
  expect(!inG.events.some((e) => outOfG(e.symbol)) && !inG.events.some((e) => (e.alternatives || []).some((a) => outOfG(a.symbol))),
    `in G (only key chords) no event or alternative is A / A7 / C# / Ab / Bb (${inG.events.map((e) => e.symbol).join(" ")})`);
  expect(inG.key && inG.key.tonic === 7 && inG.key.mode === "major" && inG.key.set === true, "the result carries the user's key, marked as set");
  expect(inG.events[0].symbol === "G" && inG.events[inG.events.length - 1].symbol === "G", "the in-key chords still read correctly (G … G)");
}

/* ---------------------------------------------------------------------------- */
section("evidence-adaptive decoding");
{
  const VSR = 16000;
  const sig = new Float32Array(VSR * 6);
  const R = rng(3);
  for (let i = 0; i < sig.length; i++) { const t = i / VSR; sig[i] = 0.1 * (Math.sin(2 * Math.PI * 261.6 * t) + Math.sin(2 * Math.PI * 329.6 * t) + Math.sin(2 * Math.PI * 392 * t)) + 0.02 * (R() * 2 - 1); }
  const beats = []; for (let t = 0; t <= 6.0001; t += 0.5) beats.push(+t.toFixed(3));
  const clean = eng.analyzeAudioChordsV2(sig, VSR, { beats, bpm: 120 });
  expect(clean.evidence > 0.72 && !clean.adapted, `a clear chord is decoded as heard (evidence ${clean.evidence}, not adapted)`);
  const forced = eng.analyzeAudioChordsV2(sig, VSR, { beats, bpm: 120, adaptiveBelow: 1.01 });
  expect(forced.adapted === true && typeof forced.evidence === "number", "below the evidence threshold the decode is re-run steadier and says so (adapted)");
  const off = eng.analyzeAudioChordsV2(sig, VSR, { beats, bpm: 120, adaptiveBelow: 1.01, adaptive: false });
  expect(!off.adapted, "adaptive:false keeps the plain decode");
  const explicit = eng.analyzeAudioChordsV2(sig, VSR, { beats, bpm: 120, adaptiveBelow: 1.01, changePenalty: 0.14 });
  expect(!explicit.adapted, "an explicit changePenalty is never overridden");
  const min = eng.analyzeAudioChordsV2(sig, VSR, { beats, bpm: 120, minChordBeats: 2 });
  expect(min.events.every((e, i) => i === 0 || i === min.events.length - 1 || e.durSec >= 0.999), "minChordBeats: 2 → no inner chord shorter than two beats (1 s at 120 bpm)");
}

/* ---------------------------------------------------------------------------- */
section("full records decode differently from isolated instruments");
{
  // 100 s of C Am F G, two beats each at 120, with a passing chord tone thrown in; once with a bass guitar under it
  const VSR = 16000, sec = 100, hz = (m) => 440 * Math.pow(2, (m - 69) / 12), R = rng(5);
  const make = (withBass, len = sec) => {
    const sig = new Float32Array(VSR * len), prog = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]];
    for (let i = 0; i < sig.length; i++) sig[i] = 0.01 * (R() * 2 - 1);
    const tone = (m, t0, t1, a, H) => { for (let i = Math.floor(t0 * VSR); i < Math.min(sig.length, Math.floor(t1 * VSR)); i++) for (let h = 1; h <= H; h++) sig[i] += (a / h) * Math.sin(2 * Math.PI * h * hz(m) * i / VSR); };
    for (let k = 0; k * 2 < len; k++) { const c = prog[k % 4]; for (const m of c) tone(m, k * 2, k * 2 + 2, 0.06, 4); if (withBass) tone(c[0] - 24, k * 2, k * 2 + 2, 0.4, 2); }
    return sig;
  };
  const beats = []; for (let t = 0; t <= sec; t += 0.5) beats.push(t);
  const o = { vocabulary: "chart", beats, bpm: 120 }, rec = make(true), stem = make(false);
  const a = eng.analyzeAudioChordsV2(rec, VSR, o), b = eng.analyzeAudioChordsV2(stem, VSR, o), b0 = eng.analyzeAudioChordsV2(stem, VSR, { ...o, fullRecord: false });
  expect(a.fullRecord === true, "a whole song with a bass under it is read as a full record");
  expect(a.events.slice(0, 8).map((e) => e.symbol).join(" ") === "C Am F G C Am F G", `…and its chords read right (${a.events.slice(0, 8).map((e) => e.symbol).join(" ")})`);
  expect(b.fullRecord === false && JSON.stringify(b.events) === JSON.stringify(b0.events), "an isolated instrument is not, and decodes exactly as before");
  expect(eng.analyzeAudioChordsV2(make(true, 30), VSR, { ...o, beats: beats.slice(0, 61) }).fullRecord === false, "a 30 s clip is not (nothing to repeat)");
  expect(eng.analyzeAudioChordsV2(rec, VSR, { ...o, changePenalty: 0.14 }).fullRecord === false && eng.analyzeAudioChordsV2(rec, VSR, { ...o, adaptive: false }).fullRecord === false, "an explicit change price, or a decode with a linked score (adaptive off), keeps its own settings");
  expect(a.events.every((e) => !(e.alternatives || []).some((x) => x.prob > e.prob + 1e-6)), "the chosen chord is still the top percentage");
  // a split record: every part with the full-record settings, the band chart from the record and its parts together
  {
    const other = make(false), bass = new Float32Array(other.length), vocals = new Float32Array(other.length), roots = [36, 33, 29, 31];
    for (let k = 0; k * 2 < sec; k++) for (let i = k * 2 * VSR; i < Math.min(bass.length, (k + 1) * 2 * VSR); i++) { bass[i] = 0.4 * Math.sin(2 * Math.PI * hz(roots[k % 4]) * i / VSR); vocals[i] = 0.05 * Math.sin(2 * Math.PI * hz(74) * i / VSR); }
    const cut = (x) => x.slice(0, 30 * VSR), so = { vocabulary: "chart", beats, bpm: 120 };
    const all = { other, bass, vocals }, st = eng.chartsFromStems(all, VSR, so), band = st.charts.find((c) => c.role === "band").events;
    expect(band.slice(0, 8).map((e) => e.symbol).join(" ") === "C Am F G C Am F G", `split record: the band chart reads right (${band.slice(0, 8).map((e) => e.symbol).join(" ")})`);
    expect(JSON.stringify(st.charts.find((c) => c.role === "other").events) === JSON.stringify(eng.analyzeAudioChordsV2(other, VSR, { ...so, fullRecord: true }).events), "split record: the guitar / keys part uses the full-record settings");
    const short = { other: cut(other), bass: cut(bass), vocals: cut(vocals) }, o30 = { ...so, beats: beats.slice(0, 61) };
    expect(JSON.stringify(eng.chartsFromStems(short, VSR, o30).charts.map((c) => c.events)) === JSON.stringify(eng.chartsFromStems(short, VSR, { ...o30, fullRecord: false }).charts.map((c) => c.events)), "a 30 s split is read as before");
    const fr = (g) => ({ frames: [{ t: 0, chroma: Array.from({ length: 12 }, (_, p) => (p === 0 ? 4 : p === 4 ? 2 : 0) * g), bass: Array.from({ length: 12 }, (_, p) => (p === 0 ? g : 0)) }] });
    const b1 = eng._blendFrames(fr(1), [fr(1), fr(1)], [fr(1)]), b2 = eng._blendFrames(fr(1), [fr(1), fr(50)], [fr(50)]);
    expect(JSON.stringify([...b1.frames[0].chroma]) === JSON.stringify([...b2.frames[0].chroma]) && b1.frames[0].chroma[0] === 2 && b1.frames[0].chroma[4] === 1 && b2.frames[0].bass[0] === 1, "blended readings count equally, whatever their loudness");
  }
  const F = eng.FULL_RECORD.decode;
  expect(F.repetition === true && F.changePenalty > 0.14 && F.songPrior > 0 && F.temperature > 0.05, "the full-record settings: repetition, a higher change price, the song's chords, a softer temperature");
  expect(/beatInfo\.fullRecord/.test(uiSrc), "the panel says when it read a full record");
}

/* ---------------------------------------------------------------------------- */
section("the chosen chord is the top percentage (labelBy: posterior)");
{
  /* A real report: Auto showed "Gmaj7 14 %" chosen next to "G 42 %". The Viterbi path names the
   * best single STATE (one written chord is several states — "G" = G + Gsus2 + Gadd9 + hidden
   * inversions) and, with a minimum chord length, comes from the semi-Markov decode, not the model
   * the percentages are read from. Seeded random chord audio (Fisher–Yates, engine-independent). */
  const VSR = 16000, hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const mk = (seed) => {
    const R = rng(seed), sig = new Float32Array(VSR * 8);
    const tone = (f, t0, t1, a) => { for (let i = Math.floor(t0 * VSR); i < Math.floor(t1 * VSR); i++) { let v = 0; for (let h = 1; h <= 6; h++) v += Math.sin(2 * Math.PI * h * f * i / VSR) / h; sig[i] += a * v; } };
    let t = 0;
    while (t < 8) {
      const d = 0.5 + Math.floor(R() * 4) * 0.5, root = 48 + Math.floor(R() * 12), n = 3 + Math.floor(R() * 3);
      const pool = [0, 4, 7, 2, 9, 10, 11, 5, 3];
      for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
      for (const iv of pool.slice(0, n)) tone(hz(root + iv), t, Math.min(8, t + d), 0.08 + 0.06 * R());
      t += d;
    }
    for (let i = 0; i < sig.length; i++) sig[i] += 0.03 * (R() * 2 - 1);
    return sig;
  };
  const beats = []; for (let t = 0; t <= 8.0001; t += 0.5) beats.push(+t.toFixed(3));
  const below = (ev) => ev.filter((e) => (e.alternatives || []).some((a) => a.prob > e.prob + 1e-6));
  let oldBad = 0, newBad = 0, subset = true, joined = true, auto = true, n = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const sig = mk(seed);
    for (const mcb of [0, 2]) {
      const o = { vocabulary: "chart", beats, bpm: 120, ...(mcb ? { minChordBeats: mcb } : {}) };
      const old = eng.transcribeChordsV2(sig, VSR, { ...o, labelBy: "path" }).events;
      const now = eng.transcribeChordsV2(sig, VSR, o).events;
      oldBad += below(old).length; newBad += below(now).length; n += now.length;
      // the decoder's segmentation is kept: every chord still starts where a path chord started
      const starts = new Set(old.map((e) => e.startSec));
      if (!now.every((e) => starts.has(e.startSec))) subset = false;
      for (let i = 1; i < now.length; i++) if (now[i].symbol === now[i - 1].symbol && Math.abs(now[i - 1].startSec + now[i - 1].durSec - now[i].startSec) < 1e-3) joined = false;
      // Auto keeps the decoder's label — which is now the top choice of every row it resolves
      for (const e of eng.autoResolveChords(now)) if (e.autoResolved && (e.alternatives || []).some((a) => a.prob > e.prob + 1e-6)) auto = false;
    }
  }
  expect(oldBad > 0, `the old path labels did choose chords below an alternative (${oldBad} on these seeds) — the case is reproduced`);
  expect(newBad === 0, `no chord is chosen below one of its own alternatives (${newBad} of ${n})`);
  expect(subset, "relabelling keeps the decoder's chord boundaries (every chord starts where a path chord started)");
  expect(joined, "neighbours that end up with the same name are joined into one chord");
  expect(auto, "⚡ Auto resolves every uncertain chord to its highest-probability candidate");
}

/* ---------------------------------------------------------------------------- */
section("review list — delete / merge");
{
  const ev = [
    { symbol: "C", startSec: 0, durSec: 1, prob: 0.9 },
    { symbol: "G", startSec: 1, durSec: 0.2, prob: 0.3 },
    { symbol: "C", startSec: 1.2, durSec: 0.8, prob: 0.8 },
    { symbol: "Am", startSec: 2, durSec: 2, prob: 0.9 },
  ];
  const snap = JSON.stringify(ev);
  const r1 = eng.removeChordEvents(ev, [1]);
  expect(r1.length === 2 && r1[0].symbol === "C" && r1[0].startSec === 0 && Math.abs(r1[0].durSec - 2) < 1e-9 && r1[1].symbol === "Am",
    `deleting the G: the C before rings on and joins the C after (${r1.map((e) => `${e.symbol}@${e.startSec}+${e.durSec}`).join(" ")})`);
  const r0 = eng.removeChordEvents(ev, [0]);
  expect(r0[0].symbol === "G" && r0[0].startSec === 0 && Math.abs(r0[0].durSec - 1.2) < 1e-9, "deleting the FIRST chord gives its time to the next one");
  expect(JSON.stringify(ev) === snap, "the input timeline is never mutated");
  expect(eng.removeChordEvents(ev, []).length === 4 && eng.removeChordEvents(ev, [0, 1, 2, 3]).length === 0 && eng.removeChordEvents(ev, [99]).length === 4, "nothing / everything / out-of-range");
  const m = eng.mergeShortChords(ev, 0.5);
  expect(m.length === 2 && m.map((e) => e.symbol).join(" ") === "C Am", "merging chords shorter than ½ s removes the 0.2 s G");
  const kept = eng.mergeShortChords([ev[0], { ...ev[1], reviewed: true }, ev[2]], 0.5);
  expect(kept.some((e) => e.symbol === "G"), "a chord the user reviewed is never merged away");
}

/* ---------------------------------------------------------------------------- */
section("UI contract");
{
  expect(/function ChordReadingControls/.test(uiSrc) && /function chordReadingOpts/.test(uiSrc), "the chord-reading controls ship");
  expect(/_usePref\("ttp:keyUse", "prefer"/.test(uiSrc) && /_usePref\("ttp:chordChanges", "auto"/.test(uiSrc), "key use (prefer) and chord changes (auto) are per-device preferences");
  expect(/vocabulary: vocab, sixNine, \.\.\.chordReadingOpts\(rd\.songKey, rd\.keyUse, rd\.changes\)/.test(uiSrc), "the chord decode passes the song key, key use and chord-change length");
  expect(/keyOverride=\{songKey\} setKeyOverride=\{\(k\) => setSongKey\(k \|\| ""\)\}/.test(uiSrc), "the audio chart's key picker IS the song key — picking a key there re-reads the chords in it");
  expect(/\[songKey, keyUse, changes\]\);/.test(uiSrc) && /run\(s\.cur, s\.sr, kind\); \}/.test(uiSrc), "changing the song key / key use / chord changes re-decodes");
  expect(/onRemove=\{removeChords\} onMergeShort=\{mergeShort\}/.test(uiSrc) && /removeChordEvents\(evs, idx\)/.test(uiSrc) && /mergeShortChords\(evs,/.test(uiSrc), "the review list can delete chords and merge the short ones");
  expect(/<Ico n="close" \/> Delete selected/.test(uiSrc) && /aria-label=\{`delete chord at/.test(uiSrc), "per-row ✕ and a batch delete in the review list");
  expect(/reading=\{chordReadingOpts\(songKey, keyUse, changes\)\}/.test(uiSrc) && /\.\.\.\(readRefS\.current \|\| \{\}\)/.test(uiSrc) && /readKey\]\);/.test(uiSrc), "the stem charts use (and re-chart on) the same chord reading");
  expect(/beatInfo\.adapted/.test(uiSrc) && !/better sevenths|you can rely on, <button/.test(uiSrc), "a weak-evidence (full mix) decode says so, and no note promises better chords from a split");
  const src = fs.readFileSync(path.join(repo, "engine.tsx"), "utf8");
  expect(/^\s+minDurationChordPath,$/m.test(src) && /^\s+keyLockPenalties,$/m.test(src) && /^\s+removeChordEvents,$/m.test(src) && /^\s+mergeShortChords,$/m.test(src), "the new engine functions are exported");
}

try { fs.unlinkSync(enginePath); } catch (_) {}
console.log(`\nchord-reading: ${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
