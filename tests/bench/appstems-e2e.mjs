/* Tracks from the Stem Splitter app (Guitar-Piano-Audio-Stem-Extract), end to end in the REAL TTP page: the
 * browser's file storage is filled exactly as that app fills it, then TTP is opened with ?import=stems.
 *
 *   node bench/appstems-e2e.mjs --good <folder of six stem WAVs> [--extract <that repo's checkout>] [--width 390] [--shot f.png] [--tab 1]
 *
 * With --extract the files are written by that app's own encoder (24-bit). --tab 1 also writes the guitar tab. */
import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import { pathToFileURL } from "node:url";
import { startApp, arg } from "./e2e-app.mjs"; import * as L from "./lib.mjs";
const eng = await L.loadEngine(), W = +arg("width", "390"), EX = arg("extract", path.resolve(L.repo, "..", "Guitar-Piano-Audio-Stem-Extract"));
const core = await import(pathToFileURL(path.join(EX, "packages/core/src/codec/wav.ts")).href), RS = await import(pathToFileURL(path.join(EX, "packages/core/src/separation/resume.ts")).href);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "appstems-")), ORDER = ["drums", "bass", "other", "vocals", "guitar", "piano"];
let frames = 0;
for (const f of fs.readdirSync(arg("good")).filter((x) => /\.wav$/i.test(x))) {
  const b = fs.readFileSync(path.join(arg("good"), f)), n = (b.length - 44) / 4, l = new Float32Array(n), r = new Float32Array(n), role = eng.stemRoleFromName(f); frames = n;
  for (let i = 0; i < n; i++) { l[i] = b.readInt16LE(44 + 4 * i) / 32768; r[i] = b.readInt16LE(46 + 4 * i) / 32768; }
  const fmt = { sampleRate: 44100, channels: 2, sampleFormat: "pcm24" };
  fs.writeFileSync(path.join(dir, role + ".wav"), Buffer.concat([core.encodeWavHeader(n, fmt), core.encodePcmBlock([l, r], "pcm24")]));
}
const man = { version: RS.RUN_MANIFEST_VERSION, modelId: "test", graphSha256: "0".repeat(64), totalFrames: frames, sampleRate: 44100, channels: 2, segmentFrames: 343980, overlapRatio: 0.25, sampleFormat: "pcm24", stems: ORDER, source: { name: "Test Tune (live).mp3", bytes: 1 }, threads: 1, createdAt: new Date().toISOString() };
fs.writeFileSync(path.join(dir, "run.json"), JSON.stringify(man));

const app = await startApp({ width: W, height: W < 600 ? 844 : 1180 }), { page, ok, origin } = app;
const files = [...ORDER.map((r) => r + ".wav"), "run.json"].map((f) => path.join(dir, f));
/* verbatim into OPFS `device-run/`; `cut` = keep only that share of every track (a split still running) */
const seed = async (cut) => {
  await page.evaluate(() => { const i = document.createElement("input"); i.type = "file"; i.multiple = true; i.id = "seed"; document.body.append(i); });
  await page.locator("#seed").setInputFiles(files);
  return page.evaluate(async (share) => {
    const root = await navigator.storage.getDirectory(); await root.removeEntry("device-run", { recursive: true }).catch(() => {});
    const d = await root.getDirectoryHandle("device-run", { create: true });
    for (const f of document.getElementById("seed").files) { const w = await (await d.getFileHandle(f.name, { create: true })).createWritable(); await w.write(f.name.endsWith(".wav") && share ? f.slice(0, 44 + 6 * Math.floor(((f.size - 44) / 6) * share)) : f); await w.close(); }
    document.getElementById("seed").remove();
  }, cut || 0);
};
const snapshot = () => page.evaluate(async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle("device-run"), o = {}; for await (const [k, h] of d.entries()) { const f = await h.getFile(); o[k] = [f.size, f.lastModified]; } return JSON.stringify(Object.entries(o).sort()); });
const panel = () => page.locator("#ttp-stems"), openBtn = () => panel().getByRole("button", { name: "Open Stem Splitter tracks" });

await page.getByRole("tab", { name: "Audio", exact: true }).click({ timeout: 60000 });
await seed();
ok("nothing about the other app until it has been turned on here", (await openBtn().count()) === 0 && !/Stem Splitter/.test(await panel().innerText()));
const before = await snapshot();
await page.goto(origin + "/?import=stems");
await panel().getByText("Test Tune (live).mp3").waitFor({ timeout: 60000 });
ok("?import=stems opens the split with its song name", /from the Stem Splitter app/.test(await panel().innerText()) && !/import=/.test(page.url()));
ok("six tracks with the right instruments", (await panel().locator("select").evaluateAll((s) => s.map((x) => x.value).filter((v) => /^[a-z]+$/.test(v)))).slice(0, 6).join() === "vocals,drums,bass,guitar,piano,other");
ok("the guitar track is picked for the tab", /Auto: Guitar/.test(await panel().locator("[data-stem-tab] select option").first().innerText()));
if (arg("shot")) await page.screenshot({ path: arg("shot") });
const [dl] = await Promise.all([page.waitForEvent("download"), panel().getByRole("button", { name: "⬇ WAV" }).nth(3).click()]);
const got = fs.readFileSync(await dl.path()), src = fs.readFileSync(path.join(dir, "guitar.wav")); let worst = 0;
for (let i = 0; i < frames; i += 97) worst = Math.max(worst, Math.abs(got.readInt16LE(44 + 4 * i) - src.readIntLE(44 + 6 * i, 3) / 256));
ok("the audio is the app's own, sample for sample at 16 bits", worst <= 0.51 && /Test_Tune/.test(dl.suggestedFilename()), [worst, dl.suggestedFilename()]);
ok("the app's files are untouched", (await snapshot()) === before);
if (arg("tab")) {
  await panel().getByRole("button", { name: "🎸 Guitar → Tab (ML)" }).click();
  const h = panel().getByText(/notes from the guitar model/); await h.waitFor({ timeout: 240000 });
  ok("the tab is written from its guitar track", /read from Guitar\b/.test(await h.innerText()), (await h.innerText()).slice(0, 60));
}
await page.goto(origin + "/"); await page.getByRole("tab", { name: "Audio", exact: true }).click({ timeout: 60000 });
ok("the button stays on this device afterwards", (await openBtn().count()) === 1);
await seed(0.4); await openBtn().click(); await panel().getByText(/isn't finished/).waitFor({ timeout: 20000 });
ok("an unfinished split says how far it is", /40 % done/.test(await panel().innerText()));
await page.evaluate(async () => (await navigator.storage.getDirectory()).removeEntry("device-run", { recursive: true }));
await openBtn().click(); await panel().getByText(/No finished split/).waitFor({ timeout: 20000 });
ok("nothing stored says what to do", /open both in Safari/.test(await panel().innerText()));
ok("no sideways scroll", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
ok("no console errors, nothing fetched from outside", !app.errors().length && !app.blocked.length, [...app.errors(), ...app.blocked].slice(0, 4));
await app.close(); fs.rmSync(dir, { recursive: true, force: true });
process.exit(app.steps.every((s) => s.ok) ? 0 : 1);
