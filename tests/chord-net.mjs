/* CHORD MODEL suite (2026-12-25): the trained chord network as extra evidence for reading chords from a recording.
 *   · chordNetCqt equals librosa's hybrid_cqt (fixture from librosa 0.11.0); windows tile the song;
 *   · chordModelLogp / _chordModelScore: every quality the decoder can name finds its own state;
 *   · analyzeAudioChords({ chordModel }): the evidence decides an unclear passage; without it nothing changes;
 *   · full records and splits take it as measured (tests/bench/realpairs.mjs), a single stem's chart doesn't;
 *   · analyzeAudioWithScore takes it too: a linked sheet's wrong chord is caught, its right ones and its quick changes stay;
 *   · the committed model, on the runtime the app uses, names C – G – Am – F;
 *   · the SHA-256 pin, NOTICE, glue / loader / deploy / UI contracts.
 * Accuracy on real records: tests/bench/realpairs.mjs --variants chart,net (private recordings). */
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto"; import { fileURLToPath } from "node:url";
import * as L from "./bench/lib.mjs";
const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, "..");
const enginePath = path.join(here, ".engine.chordnet.mjs"); fs.writeFileSync(enginePath, fs.readFileSync(path.join(repo, "engine.tsx"), "utf8"));
const eng = await import(enginePath + "?t=" + Date.now()), read = (f) => fs.readFileSync(path.join(repo, f), "utf8");
let failures = 0, passes = 0;
const expect = (cond, msg) => { if (cond) passes++; else { failures++; console.error("FAIL:", msg); } }, section = (n) => console.log(`\n— ${n}`);
const D = eng.CHORD_NET.dim, dt = eng.CHORD_NET.hop / eng.CHORD_NET.sr;

section("front end = librosa hybrid_cqt");
{
  const fx = JSON.parse(read("tests/fixtures/chord-net-cqt.json")), n = fx.samples, y = new Float32Array(n);
  const P = [[55, .3, 0], [110, .2, .4], [220.5, .2, .8], [277.2, .15, 1.2], [329.6, .15, 1.6], [1318.5, .05, 2], [2637, .03, 2.4], [3729, .02, 2.8]];
  for (let i = 0; i < n; i++) { const t = i / fx.sr; let v = 0; for (const [f, a, p] of P) v += a * Math.sin(2 * Math.PI * f * t + p); y[i] = v * (t < 1.5 ? 1 : 0.4); }
  for (const c of fx.cases) {
    const q = eng.chordNetCqt(y, fx.sr, { tuningCents: c.cents }); let worst = 0, peak = 0;
    c.rows.forEach((r, k) => r.forEach((v, b) => { worst = Math.max(worst, Math.abs(v - q.cqt[fx.frames[k] * 252 + b])); peak = Math.max(peak, v); }));
    expect(q.frames === c.T && worst < 0.01 * peak, `tuning ${c.cents} ¢: ${q.frames} frames (librosa ${c.T}), largest difference ${worst.toFixed(4)} of a peak of ${peak.toFixed(2)}`);
  }
  expect(eng.chordNetCqt(new Float32Array(0), 22050).cqt.every((v) => v === 0) && eng.chordNetCqt(new Float32Array(700), 22050).frames === 2, "no audio / a few samples: zeros, no throw");
  const sr = 16000, tone = (c) => Float32Array.from({ length: 12 * sr }, (_, i) => [220, 277.18, 329.63, 440].reduce((a, f) => a + 0.15 * Math.sin((2 * Math.PI * f * Math.pow(2, c / 1200) * i) / sr), 0));
  const flat = eng.chordNetTuning(tone(0), sr), sharp = eng.chordNetTuning(tone(30), sr);
  expect(Math.abs(flat) < 6 && Math.abs(sharp - 30) < 8, `the tuning is read from the recording (0 → ${flat.toFixed(1)}, +30 → ${sharp.toFixed(1)} ¢)`);
}

section("windows");
for (const T of [1, 5, 999, 1000, 1001, 1901, 10336]) {
  const w = eng.chordNetWindows(T); let at = 0, ok = true;
  for (const x of w) { ok = ok && x.a === at && x.b > x.a && x.from <= x.a && x.to >= x.b && x.to - x.from <= 1000 && x.from >= 0 && x.to <= T; at = x.b; }
  expect(ok && at === T, `${T} frames: ${w.length} windows keep every frame once`);
  expect(w.every((x, i) => (i === 0 || x.a - x.from >= Math.min(100, x.a)) && (i === w.length - 1 || x.to - x.b >= 100)), `${T} frames: ~2 s of context at every seam`);
}

section("evidence");
const H = eng.CHORD_MODEL.heads, off = H.map((_, i) => H.slice(0, i).reduce((a, b) => a + b, 0));
const logitsFor = (frames, picks) => { const x = new Float32Array(frames * D); for (let t = 0; t < frames; t++) picks(t).forEach((k, h) => { x[t * D + off[h] + k] = 12; }); return x; };
{
  expect(H.reduce((a, b) => a + b, 0) === D, "the heads fill the network's 100 outputs");
  const m = eng.chordModelLogp(Float32Array.from({ length: 2 * D }, (_, i) => Math.sin(i) * 3), dt);
  expect(H.every((n, h) => { let s = 0; for (let k = 0; k < n; k++) s += Math.exp(m.logp[D + off[h] + k]); return Math.abs(s - 1) < 0.01; }), "each head is a probability");
  const sure = eng.chordModelLogp(logitsFor(1, () => [1, 1, 0, 0, 0, 0]).map((v) => v * 10), dt);
  expect(Math.min(...sure.logp) === eng.CHORD_MODEL.floor, "a certain frame is floored, so it can't veto a chord on its own");
  for (const vocabulary of ["full", "chart", "basic", "lite"]) {
    const states = eng.chordStatesV2({ vocabulary }); let bad = [];
    const quals = [...new Set(states.map((s) => s.quality.suffix))];
    for (const q of quals) {
      const c = eng.CHORD_MODEL.suffix[q]; if (!c) { bad.push(q + " (no class)"); continue; } if (c[0] < 0) continue;
      for (const root of [0, 7]) {
        const e = eng.chordModelLogp(logitsFor(20, () => [1 + c[0] * 12 + root, 1 + root, c[1], c[2], c[3], c[4]]), dt), v = eng._chordModelScore(e, 0, 0.4, states, {}); let bi = 0; for (let k = 1; k < v.length; k++) if (v[k] > v[bi]) bi = k;
        const s = states[bi]; if (!s || s.root !== root || s.quality.suffix !== q || s.bassPc !== root) bad.push(`${q}@${root} → ${s ? s.quality.suffix + "@" + s.root : "N"}`);
      }
    }
    expect(!bad.length, `${vocabulary}: every quality wins on its own evidence (${quals.length}; ${bad.join(", ") || "all"})`);
  }
  const st = eng.chordStatesV2({ vocabulary: "chart" }), none = eng._chordModelScore(eng.chordModelLogp(logitsFor(20, () => [0, 0, 0, 0, 0, 0]), dt), 0, 0.4, st, {});
  expect(none[st.length] === Math.max(...none), "no chord → the no-chord state");
  const inv = eng._chordModelScore(eng.chordModelLogp(logitsFor(20, () => [1, 5, 0, 0, 0, 0]), dt), 0, 0.4, st, {}); let bi = 0; for (let k = 1; k < inv.length; k++) if (inv[k] > inv[bi]) bi = k;
  expect(st[bi].root === 0 && st[bi].bassPc === 4, "C with E in the bass → C/E");
  expect(eng._chordModelScore({ dt, dim: D, logp: new Float32Array(0) }, 0, 1, st, {}) === null, "an empty model says nothing");
}

section("decoding with it");
{
  // a bare fifth C–G for 16 s: major or minor can't be heard; the model says Cm, then C
  const sr = 16000, N = 16 * sr, y = Float32Array.from({ length: N }, (_, i) => { const t = i / sr, u = t % 0.5; return Math.exp(-u * 3) * [130.81, 196, 261.63, 392].reduce((a, f) => a + 0.2 * Math.sin(2 * Math.PI * f * t), 0); });
  const o = { vocabulary: "chart", useSharp: true }, T = Math.ceil(16 / dt), third = (r, x) => { let a = 0, b = 0; for (const e of r.events) { const d = Math.max(0, Math.min(16, e.startSec + e.durSec) - Math.max(8, e.startSec)), c = Math.max(0, Math.min(8, e.startSec + e.durSec) - e.startSec); if (e.symbol === x[0]) a += c; if (e.symbol === x[1]) b += d; } return [a, b]; };
  const model = eng.chordModelLogp(logitsFor(T, (t) => (t * dt < 8 ? [13, 1, 0, 0, 0, 0] : [1, 1, 0, 0, 0, 0])), dt), before = eng.analyzeAudioChords(y, sr, o), copy = Float32Array.from(model.logp), withM = eng.analyzeAudioChords(y, sr, { ...o, chordModel: model }), [cm, c] = third(withM, ["Cm", "C"]);
  expect(cm > 7 && c > 7, `the model's evidence names an unclear passage: Cm for ${cm.toFixed(1)} s, then C for ${c.toFixed(1)} s (${withM.events.map((e) => e.symbol).join(" ")})`);
  expect(JSON.stringify(eng.analyzeAudioChords(y, sr, { ...o, chordModel: null })) === JSON.stringify(before), "chordModel null = no model: byte-identical");
  expect(copy.every((v, i) => v === model.logp[i]), "the evidence isn't changed by a decode (it is kept for the next one)");
  const short = eng.analyzeAudioChords(y, sr, { ...o, chordModel: { ...model, logp: model.logp.slice(0, 100 * D) } });
  expect(short.events.length > 0 && short.events.every((e) => isFinite(e.prob)), "evidence shorter than the recording: read, no NaN");
  expect(withM.events.every((e) => e.prob >= Math.max(0, ...e.alternatives.map((a) => a.prob)) - 1e-9), "the chosen chord is still the top percentage");
  expect(eng.FULL_RECORD.withModel.changePenalty > eng.FULL_RECORD.decode.changePenalty && eng.FULL_RECORD.withModel.temperature > eng.FULL_RECORD.decode.temperature, "a full record read with the model uses its own change price and temperature");
  // a split: the band chart takes the evidence, a single stem's chart doesn't
  const stems = { other: y, bass: Float32Array.from({ length: N }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 65.41 * i) / sr)) }, so = { ...o, beats: Array.from({ length: 33 }, (_, i) => i / 2), bpm: 120 }, A = eng.chartsFromStems(stems, sr, so), B = eng.chartsFromStems(stems, sr, { ...so, chordModel: model }), of = (r, x) => JSON.stringify(r.charts.find((c) => c.role === x).events);
  expect(of(A, "band") !== of(B, "band") && of(A, "other") === of(B, "other"), "Full band chart: read with the model; the guitar / keys chart: as before");
}
{
  const seen = [], run = async (x, n) => { seen.push([x.length, n]); return Float32Array.from({ length: n * D }, (_, i) => (i % D === 1 ? 9 : 0)); }, steps = [];
  const y = new Float32Array(50 * 16000).map((_, i) => 0.1 * Math.sin(i / 9)), m = await eng.chordModelFromAudio(y, 16000, run, { onProgress: (a, b) => { steps.push([a, b]); throw new Error("listener"); } });
  expect(seen.length === 3 && seen.every(([l, n]) => l === n * 252 && n <= 1000), `50 s → ${seen.length} windows of ≤ 1000 frames`);
  expect(m.logp.length / D === Math.floor((50 * 22050) / 512) + 1 && Math.abs(m.dt - 512 / 22050) < 1e-12 && steps.length === 3 && steps[2][0] === 3, "one row per frame, progress to the end, a listener that throws can't stop it");
}

section("with a linked score");
{
  /* 48 bars of band-like audio (bass, chords; ♩=120, 2 s a bar → 96 s: a full record is ≥ 90) */
  const sr = 16000, LOOP = ["C", "Am", "F", "G", "C", "Em", "F", "G"], BARS = 48, prog = Array.from({ length: BARS }, (_, i) => LOOP[i % 8]), sec = 2, N = BARS * sec * sr;
  const tones = (sym) => { const p = eng.parseChordName(sym); return p.pcs.map((pc) => 60 + pc).concat(36 + p.rootPc); };
  const y = new Float32Array(N); prog.forEach((sym, b) => { for (const m of tones(sym)) { const f = 440 * Math.pow(2, (m - 69) / 12), g = m < 50 ? 0.5 : 0.12; for (let i = 0; i < sec * sr; i++) { const t = i / sr, u = t % 0.5; y[b * sec * sr + i] += g * Math.sin(2 * Math.PI * f * t) * Math.exp(-2 * u); } } });
  const chart = (names) => eng.chordChartScore(names.map((c, i) => ({ number: i + 1, timeSig: [4, 4], chords: [].concat(c).map((x, k, a) => ({ x: (k + 0.05) / a.length, symbol: x, midis: eng.chordChartVoicing(x) })) })), { tempo: 120 });
  const pick = (sym) => { const p = eng.parseChordName(sym); return [1 + (/^[A-G][#b]?m/.test(sym) ? 12 : 0) + p.rootPc, 1 + p.rootPc, 0, 0, 0, 0]; }, at = (evs, bar) => evs.find((e) => e.startSec <= bar * sec + 1 && bar * sec + 1 < e.startSec + e.durSec);
  const heard = (names) => eng.chordModelLogp(logitsFor(Math.ceil((BARS * sec) / dt), (t) => pick(names[Math.min(BARS - 1, Math.floor((t * dt) / sec))])), dt), fr = eng.nnlsChromagram(y, sr, {});
  const o = { vocabulary: "chart", tempo: 120, _frames: fr }, link = (names, x = {}) => eng.analyzeAudioWithScore(y, sr, [{ score: chart(names), name: "sheet" }], { ...o, ...x }), full = eng.isFullRecord(fr);
  const model = heard(prog), wrong = prog.map((c, i) => (i === 13 ? "Bb" : c));                  // bar 14 of the sheet says Bb where the record plays Em
  const right = link(prog, { chordModel: model }), bad = link(wrong, { chordModel: model }), e = at(bad.events, 13);
  expect(full && right.fullRecord && right.link.ok, `a whole record linked to a sheet is read with the full-record settings (${full})`);
  expect(prog.every((c, i) => (at(right.events, i) || {}).symbol === c) && right.disagreements === 0, `a right sheet: every chord kept, nothing to review (${right.disagreements})`);
  expect(e && e.symbol === "Em" && e.disagree && e.alternatives[0].symbol === "Bb" && e.alternatives[0].fromScore, `a wrong sheet chord is repaired and listed, the sheet's own first (${e && e.symbol})`);
  const sheet = eng.sheetChordsOnLink(bad.link, chart(wrong), { heard: link(wrong, { chordModel: model, scoreWeight: 0.15 }).events }), rows = sheet.filter((x) => x.disagree);
  expect(rows.length === 1 && rows[0].symbol === "Bb" && rows[0].heardSymbol === "Em", `Sheet mode: exactly the wrong chord is listed (${rows.map((x) => x.symbol + "→" + x.heardSymbol).join(", ")})`);
  expect(JSON.stringify(link(wrong, { chordModel: null }).events) === JSON.stringify(link(wrong).events), "no model (switched off, skipped, failed): the linked reading without it");
  expect(JSON.stringify(link(wrong, { _link: bad.link }).events) === JSON.stringify(link(wrong).events), "a link already made is used as it is");
  // the model at odds with the whole sheet: Score keeps the sheet, Recording lets the evidence through — "Chords follow" still means something
  const contrary = heard(prog.map((c) => ({ C: "Am", Am: "C", F: "F", G: "G", Em: "Em" }[c]))), share = (r) => prog.filter((c, i) => (at(r.events, i) || {}).symbol === c).length / BARS;
  const kept = [0.15, 0.3, 1].map((w) => share(link(prog, { chordModel: contrary, scoreWeight: w })));
  expect(kept[2] === 1 && kept[0] <= kept[1] && kept[1] <= kept[2], `Recording ≤ Balanced ≤ Score in how much of the sheet stays (${kept.map((x) => x.toFixed(2)).join(" ")})`);
  // the recording can't tell C from Am (only their shared C and E sound): the sheet decides — against the model too, and in its quick changes
  const dyad = Float32Array.from({ length: N }, (_, i) => { const t = i / sr; return 0.2 * (Math.sin(2 * Math.PI * 261.63 * t) + Math.sin(2 * Math.PI * 329.63 * t)) * Math.exp(-2 * (t % 0.5)); });
  const asSheet = (names, x) => eng.analyzeAudioWithScore(dyad, sr, [{ score: chart(names), name: "sheet" }], { vocabulary: "chart", tempo: 120, _link: right.link, ...x });
  const cs = prog.map(() => "C"), says = heard(prog.map(() => "Am")), cShare = (r) => r.events.filter((x) => x.symbol === "C").reduce((t, x) => t + x.durSec, 0) / (BARS * sec);
  const twice = cShare(asSheet(cs, { chordModel: says })), once = cShare(asSheet(cs, { chordModel: says, scoreWithModel: 1 }));
  expect(twice > 0.9 && once < 0.1, `Balanced: the sheet weighs double while the model reads along (C kept ${twice.toFixed(2)} of the time; ${once.toFixed(2)} at the plain weight)`);
  const fast = prog.map(() => ["C", "Am", "C", "Am"]), cheap = asSheet(fast, { fullRecord: true }).events.length, dear = asSheet(fast, { fullRecord: true, scoreChangePrice: 0.6 }).events.length;
  expect(cheap > 150 && dear < 20, `a full record keeps the sheet's quick changes (${cheap} chords in 48 bars of four; ${dear} when every change costs the same)`);
}
{
  // where the score changes chord a change is cheap, inside what it holds it is dear
  const states = eng.chordStatesV2({ vocabulary: "chart" }), of = (n) => { const p = eng.parseChordName(n), c = new Float64Array(12), b = new Float64Array(12); p.pcs.forEach((q) => (c[q] = 1)); b[p.rootPc] = 1; return eng._scorePriorBonus({ chroma: c, bass: b }, states, { vocabulary: "chart" }); };
  const price = eng._scoreChangePrices([of("C"), of("C"), of("G"), null, of("G"), of("Am")], states, { changePenalty: 0.6 });
  expect([...price].join() === [0.6, 0.6, 0.05, 0.6, 0.6, 0.05].join(), `C C G · G Am → a change is cheap into G and into Am only (${[...price].join(" ")})`);
  const E = Array.from({ length: 12 }, (_, t) => Float64Array.from({ length: 4 }, (_, k) => (k === (t < 5 ? 0 : t < 7 ? 1 : 0) ? 0.1 : 0))), flat = eng.hmmChordDecode(E, null, { changePenalty: 0.6 }), here = eng.hmmChordDecode(E, null, { changePenalty: 0.6, changePrices: Float64Array.from({ length: 12 }, (_, t) => (t === 5 || t === 7 ? 0.05 : 0.6)) });
  expect(flat.path.join("") === "000000000000" && here.path.join("") === "000001100000", `a quick change the dear price hides comes back where the score has it (${here.path.join("")})`);
  expect(here.post.every((g) => Math.abs(g.reduce((a, b) => a + b, 0) - 1) < 1e-9) && here.post[5][1] > 0.5 && flat.post[5][1] < 0.5, "the percentages follow the same prices");
  const same = eng.hmmChordDecode(E, null, { changePenalty: 0.6, changePrices: new Float64Array(12).fill(0.6) });
  expect(JSON.stringify(same) === JSON.stringify(flat), "one price everywhere = the plain decoder");
  const long = eng.minDurationChordPath(E, null, 2, { changePenalty: 0.6, changePrices: Float64Array.from({ length: 12 }, (_, t) => (t === 5 || t === 7 ? 0.05 : 0.6)) });
  expect(long.join("") === "000001100000" && eng.minDurationChordPath(E, null, 2, { changePenalty: 0.6 }).join("") === "000000000000", "… with a minimum chord length too");
}

section("the committed model on the app's runtime");
{
  const run = await L.chordNetRunner(), sr = 16000, chords = [[48, 60, 64, 67], [43, 59, 62, 67], [45, 60, 64, 69], [41, 57, 60, 65]], y = new Float32Array(16 * sr);
  chords.forEach((c, k) => { for (let i = 0; i < 4 * sr; i++) { const t = i / sr, u = t % 1; let v = 0; for (const n of c) { const f = 440 * Math.pow(2, (n - 69) / 12); for (let h = 1; h <= 5; h++) v += (0.12 / h) * Math.sin(2 * Math.PI * f * h * t); } y[k * 4 * sr + i] = v * Math.exp(-1.5 * u); } });
  const m = await eng.chordModelFromAudio(y, sr, run), names = []; for (let k = 0; k < 4; k++) { const s = new Float64Array(73); for (let t = Math.round((4 * k + 1) / m.dt); t < Math.round((4 * k + 3) / m.dt); t++) for (let q = 0; q < 73; q++) s[q] += m.logp[t * D + q]; let b = 0; for (let q = 1; q < 73; q++) if (s[q] > s[b]) b = q; names.push(b ? "CCDDEFFGGAAB"[(b - 1) % 12] + ["", "m"][Math.floor((b - 1) / 12)] : "N"); }
  expect(names.join(" ") === "C G Am F", `it hears C G Am F (${names.join(" ")})`);
}

section("the shipped file + glue contracts");
{
  const model = fs.readFileSync(path.join(repo, "models/chord-net/chord-net.onnx")), sha = crypto.createHash("sha256").update(model).digest("hex"), core = read("chord-net-core.js"), glue = read("chord-net.js"), worker = read("chord-net-worker.js"), notice = read("models/chord-net/NOTICE");
  expect(core.includes(`sha256: "${sha}"`) && model.length < 2.5e6, `chord-net-core.js pins the committed model (${sha.slice(0, 12)}…, ${(model.length / 1e6).toFixed(1)} MB)`);
  expect(/Permission is hereby granted, free of charge/.test(notice) && /Music X Lab/.test(notice) && notice.includes(sha) && /chord_net_export\.py/.test(notice), "NOTICE: the MIT text and copyright, the file's SHA-256, how it was made");
  expect(/capWasmMemory\(\)/.test(core) && /ORT_WASM_PATHS/.test(core) && /numThreads = 1/.test(core) && /return modelBytes\(model, scope,/.test(core) && /sess\.release\(\)/.test(core), "core: the pinned runtime rails, the shared SHA-checked loader, the session released");
  expect(/window\.TTP_CHORD_MODEL = chordEvidence/.test(glue) && /type: "module"/.test(glue) && /w\.terminate\(\)/.test(glue) && /if \(!w\) return onMainThread/.test(glue) && /chordEvidenceFromPcm/.test(worker) && /type: "progress"/.test(worker), "glue: published, a module worker ended after the job, the main thread only without Workers");
  const html = read("index.html"), pages = read(".github/workflows/pages.yml"), ui = read("TabDecoderPro.tsx");
  expect(/<script type="module" async src="\.\/chord-net\.js"><\/script>/.test(html) && /cp chord-net\.js chord-net-core\.js chord-net-worker\.js _site\//.test(pages) && /models\/chord-net\/chord-net\.onnx models\/chord-net\/NOTICE/.test(pages) && /chord-net\.js\?v=\$\{BUILD\}/.test(pages), "index.html loads it; pages.yml ships glue + model + NOTICE and stamps it");
  expect(/ttp:chordModel/.test(ui) && /kept\.src === ds/.test(ui) && /heardBy\.current\.t === t/.test(ui), "UI: one per-device switch; a re-read of the same recording doesn't listen again");
  const listen = ui.indexOf("const got = await readChordEvidence(ds, sr"), linked = ui.indexOf("await analyzeWithScoreOffThread(ds, sr, lf.file.parts, { ...opts, ...(chordModel ? { chordModel } : {})");
  expect(listen > 0 && linked > listen && /kind === "chords" && <ChordModelToggle/.test(ui) && !/!linkFile && <ChordModelToggle/.test(ui) && /fullRecord: r\.fullRecord && !r\.link/.test(ui), "UI: a linked recording is listened to first and read with the model; its switch stays in reach; the unlinked full-record note stays away");
  expect(/if \(!live\(\)\) return;\s+\/\/ another recording was opened meanwhile/.test(ui) && /this is the built-in reading/.test(ui), "UI: an old recording's reading is dropped; skipped or failed → the built-in reading, and it says so");
  expect(read("engine.txt") === read("engine.tsx") && read("TabDecoderPro.txt") === read("TabDecoderPro.tsx"), ".txt mirrors are current");
}

fs.rmSync(enginePath, { force: true });
console.log(`\nchord model: ${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
