/* 🎸 Guitar → Tab from a separated track, end to end in the REAL app (headless Chromium, real guitar worker + model).
 *
 *   node bench/stemtab-e2e.mjs --good <folder of stem WAVs> --thin <folder> [--width 390] [--shot <file.png>]
 *
 * `--good`: six stems whose guitar track holds most of the guitar/keys sound; `--thin`: six stems where it doesn't.
 * File names carry the role ("song - guitar.wav"). 10–12 s clips keep the run under a minute. */
import fs from "node:fs"; import path from "node:path";
import { startApp, arg } from "./e2e-app.mjs"; import * as L from "./lib.mjs";
const eng = await L.loadEngine(), W = +arg("width", "390");
const wavs = (d) => fs.readdirSync(d).filter((f) => /\.wav$/i.test(f)).map((f) => path.join(d, f));
const app = await startApp({ width: W, height: W < 600 ? 844 : 1180 }), { page, ok } = app;
await page.getByRole("tab", { name: "Audio", exact: true }).click({ timeout: 60000 });
const panel = page.locator("#ttp-stems"), row = panel.locator("[data-stem-tab]"), pick = row.getByLabel("Track to write the tab from"), btn = row.getByRole("button", { name: "🎸 Guitar → Tab (ML)" });
const load = async (d) => { await panel.locator('input[type="file"]').setInputFiles(wavs(d)); await page.waitForFunction(() => !/Decoding stems/.test(document.body.innerText), null, { timeout: 60000 }); await row.waitFor({ timeout: 60000 }); };
const idle = () => page.waitForFunction(() => { const b = [...document.querySelectorAll("#ttp-stems [data-stem-tab] button")].find((x) => /Guitar → Tab/.test(x.textContent)); return b && !b.disabled; }, null, { timeout: 240000 });

ok("no tab row before there are tracks", (await row.count()) === 0);
if (arg("good")) {
  await load(arg("good"));
  ok("a strong guitar track is read alone", /^Auto: Guitar$/.test(await pick.locator("option").first().innerText()), await row.innerText());
  ok("drums are not offered", !/drum/i.test((await pick.locator("option").allInnerTexts()).join(" ")));
  await btn.click();
  const head = panel.getByText(/notes from the guitar model/); await head.waitFor({ timeout: 240000 }); await idle();
  ok("the tab says which track it was read from", /read from Guitar\b/.test(await head.innerText()), (await head.innerText()).slice(0, 80));
  await panel.locator("[data-tab-view]").getByText(/bars drawn/).waitFor({ timeout: 90000 });
  ok("notation + tab drawn in the stems panel", true, await panel.locator("[data-tab-view]").getByText(/bars drawn/).innerText());
  if (arg("shot")) await page.screenshot({ path: arg("shot"), fullPage: true });
  // the panel keeps its settings while another chart is shown
  const tune = panel.locator('select[title^="the guitar\'s tuning"]'); await tune.selectOption("dropD");
  await panel.getByRole("button", { name: "Bass", exact: true }).click();
  ok("another chart hides the tab", (await head.count()) === 0);
  await panel.getByRole("button", { name: "Guitar tab", exact: true }).click();
  ok("back on the tab, the tuning is still Drop D", (await tune.inputValue()) === "dropD");
  await panel.getByRole("button", { name: "Basic", exact: true }).click(); await page.waitForTimeout(300);
  await page.waitForFunction(() => !/Charting every instrument|Reading the drums/.test(document.querySelector("#ttp-stems").innerText), null, { timeout: 90000 }); await idle();
  ok("changing the chord names re-charts the stems and leaves the tab alone", (await head.count()) === 1 && (await tune.inputValue()) === "dropD");
  const [dl] = await Promise.all([page.waitForEvent("download"), panel.getByRole("button", { name: "⬇ All parts (zip)" }).click()]);
  const names = eng._zipEntries(new Uint8Array(fs.readFileSync(await dl.path()))).map((e) => e.name);
  ok("⬇ All parts carries the tab", names.some((n) => /Guitar_tab\.alphatex$/.test(n)) && names.includes("full_score.musicxml"), names.filter((n) => /tab|full/.test(n)));
  // the player's own pick
  await pick.selectOption({ index: (await pick.locator("option").allInnerTexts()).findIndex((t) => /piano/i.test(t)) });
  await btn.click(); await page.waitForTimeout(300); await idle();
  ok("a picked track is read instead", /read from .*piano/i.test(await panel.locator("text=/read from/").first().innerText().catch(() => "")) || /found no notes in/.test(await panel.innerText()));
}
if (arg("thin")) {
  await load(arg("thin"));
  ok("new tracks drop the old tab", (await panel.getByRole("button", { name: "Guitar tab", exact: true }).count()) === 0 && (await pick.inputValue()) === "auto");
  ok("a thin guitar track falls back to the group and says why", /^Auto: Guitar \+ Keys \+ Other$/.test(await pick.locator("option").first().innerText()) && /holds only \d+ %/.test(await row.innerText()), await row.innerText());
  await btn.click(); await panel.getByText(/notes from the guitar model/).waitFor({ timeout: 240000 }); await idle();
  ok("the tab is read from the group", /read from Guitar \+ Keys \+ Other/.test(await panel.getByText(/notes from the guitar model/).innerText()));
}
ok("no sideways scroll", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
ok("no console errors, nothing fetched from outside", !app.errors().length && !app.blocked.length, [...app.errors(), ...app.blocked].slice(0, 4));
await app.close();
for (const l of app.errors()) console.log("  " + l);
process.exit(app.steps.every((s) => s.ok) ? 0 : 1);
