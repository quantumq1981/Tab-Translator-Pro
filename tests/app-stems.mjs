/* The tracks another app of the family left on this device (app-stems.js): what counts as finished, the WAV
 * decoding, and that TTP only ever reads. Runs against a mock of the browser's file storage laid out exactly as
 * Guitar-Piano-Audio-Stem-Extract writes it (device-run/run.json + <stem>.wav, 24-bit, canonical 44-byte header).
 * With that repo checked out beside this one, its own encoder writes the files and its names are compared. */
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, "..");
const A = await import(pathToFileURL(path.join(repo, "app-stems.js")).href);
let pass = 0, fail = 0;
const expect = (ok, msg) => { if (ok) pass++; else { fail++; console.log("  ✗ " + msg); } };
const domErr = (name) => Object.assign(new Error(name), { name });

// ---- a WAV as the other app writes it --------------------------------------------------
const wav = (frames, value, { bits = 24, channels = 2, sampleRate = 44100, claim = frames } = {}) => {
  const bps = bits / 8, data = frames * channels * bps, b = new Uint8Array(44 + data), v = new DataView(b.buffer);
  const tag = (o, t) => { for (let i = 0; i < 4; i++) b[o + i] = t.charCodeAt(i); };
  const cb = claim * channels * bps;
  tag(0, "RIFF"); v.setUint32(4, 36 + cb, true); tag(8, "WAVE"); tag(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, bits === 32 ? 3 : 1, true); v.setUint16(22, channels, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * channels * bps, true); v.setUint16(32, channels * bps, true); v.setUint16(34, bits, true); tag(36, "data"); v.setUint32(40, cb, true);
  for (let i = 0; i < frames; i++) for (let c = 0; c < channels; c++) {
    const x = value(i, c), o = 44 + (i * channels + c) * bps;
    if (bits === 32) v.setFloat32(o, x, true);
    else if (bits === 16) v.setInt16(o, Math.round(x * 32767), true);
    else { const q = Math.max(-8388608, Math.min(8388607, Math.round(x * 8388607))); b[o] = q & 255; b[o + 1] = (q >> 8) & 255; b[o + 2] = (q >> 16) & 255; }
  }
  return b;
};
// ---- mock storage: { "device-run": { name: bytes } } ------------------------------------
const calls = [];
const store = (dirs, opts = {}) => ({
  async getDirectoryHandle(name, o) {
    if (o && o.create) calls.push("create dir");
    if (opts.dirError) throw domErr(opts.dirError);
    if (!(name in dirs)) throw domErr("NotFoundError");
    const files = dirs[name];
    return {
      async getFileHandle(f, o2) {
        if (o2 && o2.create) calls.push("create file");
        if (opts.locked === f) throw domErr("NoModificationAllowedError");
        if (!(f in files)) throw domErr("NotFoundError");
        return { async getFile() { return opts.shrink === f ? new File([files[f].slice(0, 100)], f) : new File([files[f]], f); }, createWritable() { calls.push("write"); throw new Error("must not write"); } };
      },
      async removeEntry() { calls.push("remove"); },
    };
  },
  async removeEntry() { calls.push("remove"); },
});
const enc = (o) => new TextEncoder().encode(JSON.stringify(o));
const N = 5000, sine = (a, f) => (i, c) => a * Math.sin(i * f) * (c ? 0.5 : 1);
const ROLES = ["drums", "bass", "other", "vocals", "guitar", "piano"];
const manifest = (extra = {}) => ({ version: 2, modelId: "m", graphSha256: "0", totalFrames: N, sampleRate: 44100, channels: 2, segmentFrames: 10, overlapRatio: 0.25, sampleFormat: "pcm24", stems: ROLES, source: { name: "My Song.mp3", bytes: 1 }, threads: 1, createdAt: "2026-12-25T00:00:00Z", ...extra });
const run = (over = {}) => ({ "run.json": enc(manifest()), ...Object.fromEntries(ROLES.map((r, k) => [`${r}.wav`, wav(N, sine(0.1 * (k + 1), 0.01 * (k + 1)))])), ...over });
const scan = (dirs, o) => A.scanAppStems({ root: async () => store(dirs, o) });

// ---- scan ----------------------------------------------------------------------------
{
  const s = await scan({ "device-run": run() });
  expect(s.state === "complete" && s.name === "My Song.mp3" && s.frames === N && s.sampleRate === 44100 && s.stems.length === 6, "a finished split is found with its song name");
  expect(s.stems.map((x) => x.role).join() === "vocals,drums,bass,guitar,piano,other", "tracks come in the stems panel's order");
  expect((await scan({})).state === "none", "no run directory → nothing stored");
  expect((await scan({ "device-run": {} })).state === "none", "an empty run directory → nothing stored");
  const part = Object.fromEntries(ROLES.map((r) => [`${r}.wav`, wav(1000, sine(0.1, 0.1), { claim: N })]));
  const half = await scan({ "device-run": run(part) });
  expect(half.state === "unfinished" && half.name === "My Song.mp3" && Math.abs(half.done - 0.2) < 0.01, "tracks still being written → unfinished, with how far it got (the header already claims the whole song)");
  const missing = run(); delete missing["guitar.wav"];
  expect((await scan({ "device-run": missing })).state === "unfinished", "a missing track → unfinished, never a silent 5-track song");
  expect((await scan({ "device-run": run({ "run.json": new TextEncoder().encode("{oops") }) })).state === "unreadable", "a damaged run.json → unreadable");
  expect((await scan({ "device-run": run({ "bass.wav": new Uint8Array(44 + N * 6) }) })).state === "unreadable", "a file that is not a WAV → unreadable");
  expect((await scan({ "device-run": run({ "run.json": enc(manifest({ totalFrames: N + 1 })) }) })).state !== "complete", "tracks of another length than run.json says are not opened");
  expect((await scan({ "device-run": run() }, { locked: "bass.wav" })).state === "busy", "a file another tab holds → busy, never 'nothing stored'");
  expect((await scan({ "device-run": run() }, { dirError: "UnknownError" })).state === "busy", "storage that can't be read right now → busy, never 'nothing stored'");
  expect((await A.scanAppStems({ root: async () => null })).state === "unavailable", "no browser file storage (Private Browsing) → unavailable");
  expect((await A.scanAppStems({ root: async () => { throw domErr("UnknownError"); } })).state === "unavailable", "storage that refuses to open → unavailable, no throw");
  const old = await scan({ "device-run": run({ "run.json": enc(manifest({ version: 1 })) }) });
  expect(old.state === "complete", "a split finished by an older version of the app still opens");
  const quick = ["drums", "bass", "other", "vocals"];
  const q = await scan({ "device-run": Object.fromEntries([["run.json", enc(manifest({ stems: quick }))], ...quick.map((r) => [`${r}.wav`, wav(N, sine(0.2, 0.1))])]) });
  expect(q.state === "complete" && q.stems.length === 4, "a 4-track split opens too");
  const evil = await scan({ "device-run": run({ "run.json": enc(manifest({ stems: ["../secret", "drums"] })) }) });
  expect(evil.state === "unreadable", "a track name with a path in it is refused");
}

// ---- load ----------------------------------------------------------------------------
{
  const dirs = { "device-run": run() };
  const prog = [];
  const t = await A.loadAppStems({ root: async () => store(dirs), blockFrames: 777, onProgress: (d, n) => prog.push(d / n) });
  expect(t.name === "My Song.mp3" && t.sampleRate === 44100 && t.list.length === 6 && t.list.every((x) => x.L instanceof Int16Array && x.L.length === N && x.R.length === N), "every track decodes to 16-bit stereo at the file's own rate");
  const g = t.list.find((x) => x.role === "guitar"), want = sine(0.5, 0.05);
  let worst = 0; for (let i = 0; i < N; i++) worst = Math.max(worst, Math.abs(g.L[i] / 32768 - want(i, 0)), Math.abs(g.R[i] / 32768 - want(i, 1)));
  expect(worst < 5e-5, `samples are right across block edges (worst error ${worst.toExponential(1)})`);
  expect(prog.length > 6 && prog.at(-1) === 1 && prog.every((x, i) => !i || x >= prog[i - 1]), "progress climbs to 1");
  const m = await A.loadAppStems({ root: async () => store(dirs), mono: true });
  const gm = m.list.find((x) => x.role === "guitar");
  expect(gm.L === gm.R && Math.abs(gm.L[40] / 32768 - (want(40, 0) + want(40, 1)) / 2) < 5e-5, "mono (phones): one buffer per track, the mean of left and right");
  const clip = await A.loadAppStems({ root: async () => store({ "device-run": run({ "guitar.wav": wav(N, () => 1) }) }) });
  expect(clip.list.find((x) => x.role === "guitar").L[3] === 32767, "full scale doesn't wrap to negative");
  for (const bits of [16, 32]) {
    const b = await A.loadAppStems({ root: async () => store({ "device-run": Object.fromEntries([["run.json", enc(manifest({ stems: ["guitar"] }))], ["guitar.wav", wav(N, sine(0.5, 0.05), { bits })]]) }) });
    expect(Math.abs(b.list[0].L[123] / 32768 - want(123, 0)) < 1e-4, `${bits}-bit files read too`);
  }
  const mono1 = await A.loadAppStems({ root: async () => store({ "device-run": Object.fromEntries([["run.json", enc(manifest({ stems: ["guitar"] }))], ["guitar.wav", wav(N, sine(0.5, 0.05), { channels: 1 })]]) }) });
  expect(mono1.list[0].L === mono1.list[0].R && Math.abs(mono1.list[0].L[123] / 32768 - want(123, 0)) < 1e-4, "a one-channel file reads as mono");
  const err = async (dirs2, o) => { try { await A.loadAppStems({ root: async () => store(dirs2, o) }); return ""; } catch (e) { return e.message; } };
  expect(/isn't finished/.test(await err({ "device-run": run({ "piano.wav": wav(100, sine(0.1, 0.1), { claim: N }) }) })), "loading an unfinished split says so");
  expect(/no finished split/i.test(await err({})), "loading with nothing stored says so");
  expect((await err({ "device-run": run() }, { shrink: "bass.wav" })).length > 0, "a file that changes under the read is an error, not zeros");
  expect(calls.length === 0, `read-only: nothing is ever created, written or removed (${calls.join()})`);
}

// ---- the two apps agree -----------------------------------------------------------------
{
  const other = process.env.STEMEXTRACT || path.resolve(repo, "..", "Guitar-Piano-Audio-Stem-Extract");
  if (fs.existsSync(path.join(other, "packages/core/src/codec/wav.ts"))) {
    const core = await import(pathToFileURL(path.join(other, "packages/core/src/codec/wav.ts")).href);
    const proto = fs.readFileSync(path.join(other, "apps/web/src/inference/device-run-protocol.ts"), "utf8"), resume = fs.readFileSync(path.join(other, "packages/core/src/separation/resume.ts"), "utf8");
    expect(proto.includes(`DEVICE_RUN_DIRECTORY = '${A.APP_STEMS.dir}'`) && /runStemFile = \(stem: string\): string => `\$\{stem\}\.wav`/.test(proto) && resume.includes(`RUN_MANIFEST_FILE = '${A.APP_STEMS.manifest}'`), "the other app still stores its tracks where this one looks");
    const L = Float32Array.from({ length: N }, (_, i) => 0.4 * Math.sin(i * 0.03)), R = L.map((x) => -x), fmt = { sampleRate: 44100, channels: 2, sampleFormat: "pcm24" };
    const head = core.encodeWavHeader(N, fmt), body = core.encodePcmBlock([L, R], "pcm24"), file = new Uint8Array(head.length + body.length); file.set(head); file.set(body, head.length);
    const t = await A.loadAppStems({ root: async () => store({ "device-run": { "run.json": enc(manifest({ stems: ["guitar"] })), "guitar.wav": file } }) });
    let w = 0; for (let i = 0; i < N; i++) w = Math.max(w, Math.abs(t.list[0].L[i] / 32768 - L[i]), Math.abs(t.list[0].R[i] / 32768 - R[i]));
    expect(w < 5e-5, "a track written by the other app's own encoder decodes to the same samples");
  } else console.log("  (Guitar-Piano-Audio-Stem-Extract not checked out beside this repo: its side of the format wasn't compared)");
}

// ---- page + deploy ----------------------------------------------------------------------
{
  const rd = (f) => fs.readFileSync(path.join(repo, f), "utf8"), ui = rd("TabDecoderPro.tsx"), pages = rd(".github/workflows/pages.yml");
  expect(/<script type="module" async src="\.\/app-stems\.js"><\/script>/.test(rd("index.html")) && /cp app-stems\.js _site\//.test(pages) && /app-stems\.js\?v=\$\{BUILD\}/.test(pages), "index.html loads it, Pages ships and stamps it");
  expect(/\["decode", "handoff", "stems"\]\.includes\(p\.get\("import"\)\)/.test(ui), "?import=stems wins over restoring the last session");
  expect(/\(appStems \|\| !!stemsAsk\) && <button onClick=\{openAppStems\}/.test(ui) && /localStorage\.setItem\(APP_STEMS_KEY, "1"\)/.test(ui), "the button shows only on a device where ?import=stems was opened (the owner's own use, 2026-12-25)");
  expect(/mono: !!window\.TTP_STEM_COMPACT_DEFAULT/.test(ui), "phones keep one buffer per track");
  const src = rd("app-stems.js").replace(/\/\*[\s\S]*?\*\//g, "");
  expect(!/createWritable|createSyncAccessHandle|removeEntry|create:\s*true|fetch\(/.test(src), "the reader has no code that writes, deletes or sends");
}

console.log(`app-stems: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
