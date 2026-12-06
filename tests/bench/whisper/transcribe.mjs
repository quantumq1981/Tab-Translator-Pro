import { createRequire } from "node:module"; import { pathToFileURL } from "node:url";
const TJ = await import(pathToFileURL(createRequire(process.cwd() + "/").resolve("@huggingface/transformers")).href); const { pipeline, env } = TJ.pipeline ? TJ : TJ.default;   // installed in the work dir (see README)
import fs from "node:fs";
env.cacheDir = "./hfcache";
const [model, dtype = "q8", ...files] = process.argv.slice(2);
function readWav(p) { const b = fs.readFileSync(p); const n = (b.length - 44) / 2; const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = b.readInt16LE(44 + 2 * i) / 32768; return x; }
let peak = 0; setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss); }, 100).unref();
const t0 = Date.now();
const asr = await pipeline("automatic-speech-recognition", model, { dtype, device: "cpu" });
const tLoad = (Date.now() - t0) / 1000;
const out = {};
for (const f of files) {
  const x = readWav(f), t1 = Date.now();
  const r = await asr(x, { return_timestamps: true, chunk_length_s: 30, stride_length_s: 5, language: model.endsWith(".en") ? undefined : "english", task: model.endsWith(".en") ? undefined : "transcribe" });
  const sec = (Date.now() - t1) / 1000;
  out[f] = { sec, dur: x.length / 16000, rtf: sec / (x.length / 16000), chunks: r.chunks, text: r.text };
  console.error(model, dtype, f, "rtf", (sec / (x.length / 16000)).toFixed(3), "chunks", r.chunks.length, "rss MB", Math.round(process.memoryUsage().rss / 1e6));
}
fs.writeFileSync(`out-${model.replace(/\//g, "_")}-${dtype}.json`, JSON.stringify({ model, dtype, tLoad, rssMB: Math.round(peak / 1e6), out }, null, 1));
