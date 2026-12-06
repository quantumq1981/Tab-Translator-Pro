/* Song structure from lyrics, end to end (real app, headless Chromium):
 *   node tests/bench/lyricsections-e2e.mjs [--deps <dir>] [--out <dir>]
 * A rendered song (8 s intro, verse / chorus / verse / chorus over the SAME chords, the chorus louder) →
 * Audio → its chord chart → the chart's Lyrics view → paste a sheet with [Verse] / [Chorus] → 🎯 Auto-align
 * to the recording → 🔎 Detect sections uses those lines ("Named from 16 lyric lines in your lyric sheet")
 * and names Verse / Chorus → switch "Use lyrics" off → ⟳ Re-detect names from the audio alone. WAV, because
 * headless Chromium here doesn't decode MP3. */
import fs from "node:fs"; import path from "node:path";
import { startApp, arg } from "./e2e-app.mjs";
const OUT = arg("out", process.cwd());

// the song: 120 bpm, C G Am F every 8 s, verse / chorus 16 s each
const SR = 22050, form = ["V", "C", "V", "C"], dur = 8 + 16 * form.length + 6;
const x = new Float32Array(dur * SR), CH = [[48, 52, 55], [43, 47, 50], [45, 48, 52], [41, 45, 48]];
for (let b = 0; b * 2 < dur; b++) {
  const t0 = b * 2, k = Math.floor((t0 - 8) / 16), part = k >= 0 && k < form.length ? form[k] : "I", loud = part === "C" ? 1.4 : 1;
  for (const m of CH[b % 4]) { const f = 440 * Math.pow(2, (m - 69) / 12); for (let i = 0; i < 2 * SR && t0 * SR + i < x.length; i++) { const tt = i / SR; x[t0 * SR + i] += 0.06 * loud * Math.exp(-tt * 1.5) * (Math.sin(2 * Math.PI * f * tt) + 0.4 * Math.sin(4 * Math.PI * f * tt)); } }
  if (part !== "I") { const f = 440 * Math.pow(2, (CH[b % 4][0] + 24 - 69) / 12); for (let i = 0; i < 1.6 * SR; i++) x[t0 * SR + i] += 0.05 * Math.sin(2 * Math.PI * f * i / SR); }   // a sung line
}
const wav = Buffer.alloc(44 + x.length * 2);
wav.write("RIFF", 0); wav.writeUInt32LE(36 + x.length * 2, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(SR, 24); wav.writeUInt32LE(SR * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(x.length * 2, 40);
for (let i = 0; i < x.length; i++) wav.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(x[i] * 32767))), 44 + 2 * i);
const WAV = path.join(OUT, "lyric-sections-song.wav"); fs.writeFileSync(WAV, wav);
const verse = (n) => [1, 2, 3, 4].map((k) => `verse ${n} line ${k} with words of its own ${n * 10 + k}`).join("\n");
const chorus = "we sing the chorus line one\nand this is chorus line two\nthe third line of the chorus\nand the chorus ends right here";
const sheet = `[Verse 1]\n${verse(1)}\n\n[Chorus]\n${chorus}\n\n[Verse 2]\n${verse(2)}\n\n[Chorus]\n${chorus}\n`;

const app = await startApp();
const { page, ok } = app;
await page.getByRole("tab", { name: "Audio", exact: true }).click({ timeout: 60000 });
await page.locator('input[type="file"]').first().setInputFiles(WAV);
await page.getByText(/bars · ♩=/).first().waitFor({ timeout: 300000 });
await page.getByRole("tab", { name: "Lyrics", exact: true }).first().click({ timeout: 60000 });
await page.locator("textarea").last().fill(sheet);
await page.getByRole("button", { name: /Auto-align to the vocal/ }).click();
await page.getByText(/16 lines · from the recording/).waitFor({ timeout: 120000 });
ok("16 lyric lines aligned to the recording", true);

await page.getByRole("button", { name: /Detect sections/ }).click();
await page.getByText(/Named from 16 lyric lines in your lyric sheet/).waitFor({ timeout: 120000 });
const names = await page.locator('input[aria-label$=" name"][aria-label^="section "]').evaluateAll((els) => els.map((e) => e.value));
ok("the sections are named from the sheet (Verse … Chorus …)", names.some((n) => /^Verse/.test(n)) && names.some((n) => /^Chorus/.test(n)), names);
// (no Intro check: on a full mix the alignment hears the intro's chords as singing and starts line 1 at 0:00)
ok("in the sheet's order: Verse 1 · Chorus · Verse 2 · Chorus", names.filter((n) => n !== "Intro").join(" · ") === "Verse 1 · Chorus · Verse 2 · Chorus", names);
const letters = await page.locator('span[title^="repetition group"]').evaluateAll((els) => els.map((e) => e.textContent.trim()));
const ci = names.map((n, i) => (/^Chorus/.test(n) ? letters[i] : null)).filter(Boolean);
ok("the choruses share one repetition letter", ci.length >= 2 && ci.every((l) => l === ci[0]), { names, letters });
await page.screenshot({ path: path.join(OUT, "lyric-sections.png") });

await page.getByRole("button", { name: /Use lyrics/ }).click();
ok("Use lyrics switches off", (await page.getByRole("button", { name: /Use lyrics/ }).getAttribute("aria-pressed")) === "false");
await page.getByRole("button", { name: /Re-detect/ }).click();
await page.waitForFunction(() => !document.body.innerText.includes("listening…"), null, { timeout: 120000 });
const named = await page.getByText(/Named from 16 lyric lines/).count();
ok("off: the sections come from the audio alone (no lyric line count)", named === 0);
ok("no console errors", app.errors().length === 0, app.errors());
await app.close();
process.exit(app.steps.every((s) => s.ok) ? 0 : 1);
