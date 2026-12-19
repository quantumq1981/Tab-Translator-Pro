/* A score-link regression fixture from a real recording WITHOUT shipping the recording: the NNLS chroma frames
 * (12 + 12 bass bins every ~0.1 s, rounded) and the tracked beats the link reads, plus the chart's chord names per bar
 * (read from the page's text layer). linkScoreToAudio(null, sr, parts, { _frames, beats, bpm }) replays the link exactly.
 *   node scripts/link_features_fixture.mjs <chart.pdf> <recording, 16 kHz mono f32le> <out.json> [--note "…"]
 * (ffmpeg -i rec.mp3 -ac 1 -ar 16000 -f f32le rec.f32). Used by tests/score-link.mjs ("a real recording …"). */
import fs from "node:fs"; import { createRequire } from "node:module"; import path from "node:path"; import { fileURLToPath } from "node:url";
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), req = createRequire(path.join(repo, "tests/package.json"));
const pdfjs = req("pdfjs-dist/legacy/build/pdf.js"); globalThis.DOMParser = req("@xmldom/xmldom").DOMParser;
const tmp = path.join(repo, "tests/.engine.linkfixture.mjs"); fs.writeFileSync(tmp, fs.readFileSync(path.join(repo, "engine.tsx"), "utf8"));
const E = await import(tmp); fs.unlinkSync(tmp);
const [pdfF, rawF, outF] = process.argv.slice(2), note = process.argv.includes("--note") ? process.argv[process.argv.indexOf("--note") + 1] : "";
const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(pdfF)), verbosity: 0 }).promise;
const vecs = [];
for (let i = 1; i <= doc.numPages; i++) { const pg = await doc.getPage(i), vp = pg.getViewport({ scale: 1 }); vecs.push(E.pdfPageVectors(await pg.getTextContent(), vp, await pg.getOperatorList(), pdfjs.OPS)); }
const R = E.pdfChordPages(vecs);
if (!R.ok) throw new Error("no text layer");
const chart = E.chordPageScore(R.pages, { title: R.title, tempo: R.tempo });
const bars = chart.bars.map((b) => b.events.filter((e) => !e.held).map((e) => [e.symbol, +e.qbeat.toFixed(2)]));
const buf = fs.readFileSync(rawF), audio = new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4), SR = 16000;
const fr = E.nnlsChromagram(audio, SR, {}), bt = E.detectBeats(audio, SR, {});
const r3 = (v) => Math.round(v * 1000) / 1000;
const frames = fr.frames.map((f) => [r3(f.t), ...Array.from(f.chroma, r3), ...Array.from(f.bass, r3), r3(f.level), r3(f.energy)]);
fs.writeFileSync(outF, JSON.stringify({ note, sampleRate: SR, seconds: +(audio.length / SR).toFixed(2), tempo: R.tempo || 0, timeSig: chart.timeSig, bars,
  beats: bt.beats.map(r3), bpm: bt.bpm, frames }));
console.log(outF, chart.bars.length, "bars", frames.length, "frames", bt.beats.length, "beats", (fs.statSync(outF).size / 1024).toFixed(0) + " KB");
