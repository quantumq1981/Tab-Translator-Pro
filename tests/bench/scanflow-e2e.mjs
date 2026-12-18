/* The scan → chart → Chord Sheet Maker Pro flow in the REAL app (headless Chromium, offline), on a phone-sized window —
 * the owner's 2026-12-18 report, end to end:
 *   node bench/scanflow-e2e.mjs --pdf <a piano/vocal PDF whose ♭ are drawn shapes> [--width 390] [--out dir]
 * Checks: the text layer is read with the drawn ♭ rebuilt (A♭6 · B♭m · E♭7 on the page and in the chart), the review
 * list opens on "To review", "Looks right — approve all" approves (toast, count, the done card), choosing key G moves the
 * chart to G (G6 — never G♯6), ✎ Edit adds a chord on an empty beat and a section at a bar, "Open in Chord Sheet Maker
 * Pro" writes csm:handoff:v1 with the key, the edit and the section, nothing is wider than the window, no console errors.
 * Run with a PDF of your own (the one the report was made on is copyrighted and not in the repo). */
import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { startApp, arg } from "./e2e-app.mjs";
const PDF = arg("pdf"); if (!PDF) { console.error("--pdf <score.pdf> required"); process.exit(2); }
const W = +arg("width", "390");
const OUT = arg("out", fs.mkdtempSync(path.join(os.tmpdir(), "ttp-scanflow-"))); fs.mkdirSync(OUT, { recursive: true });
const app = await startApp({ width: W, height: 844 }); const { page, ok } = app;
// the Pro page: serve a blank page so the same-tab navigation lands and localStorage can be read
await page.context().route(/\/chord-sheet-maker-pro\//, (r) => r.fulfill({ status: 200, headers: { "content-type": "text/html" }, body: "<!doctype html><title>pro</title>" }));
await page.getByRole("tab", { name: "Scan", exact: true }).click().catch(async () => { await page.locator('.tdp-nav button[data-dest="open"]').click(); await page.getByRole("tab", { name: "Scan", exact: true }).click(); });
await page.locator('input[type="file"]').first().setInputFiles(PDF);
const stat = page.getByText(/systems · \d+ bars · \d+ chords/);
await stat.waitFor({ timeout: 120000 });
const line = (await stat.textContent()) || "";
ok("read from the text layer, drawn ♭ / ♯ rebuilt", /text layer/.test(line) && /rebuilt from ♭/.test(line), line.slice(0, 220));
const labels = await page.locator('button[title] > span').evaluateAll((els) => els.map((e) => e.textContent));
for (const c of ["Ab6", "Bbm", "Eb7", "Db"]) ok(`${c} on the page`, labels.includes(c), labels.slice(0, 14));
ok("no flat lost (no bare A / B / E boxes)", !labels.some((x) => /^[ABE]$/.test(x)), labels.filter((x) => /^[ABE]$/.test(x)));
await page.screenshot({ path: path.join(OUT, "1-read.png") });
// review: opens on To review, approve all → toast + done card
ok("the review list opens on To review", await page.getByRole("button", { name: /^To review \(\d+\)$/ }).count() === 1);
const prog0 = await page.locator("[data-review-progress]").textContent();
ok("a progress line counts the review", /Reviewed 0 of \d+/.test(prog0), prog0);
await page.getByRole("button", { name: /Looks right — approve all \d+/ }).click();
await page.waitForTimeout(300);
const toast = await page.getByText(/chords approved/).first().isVisible().catch(() => false);
ok("approving says so (toast)", toast);
ok("every chord approved: the done card", await page.locator("[data-review-done]").isVisible(), await page.locator("[data-review-progress]").textContent());
ok("approved rows left To review", /Nothing left to review/.test((await page.locator("body").textContent()) || ""));
await page.screenshot({ path: path.join(OUT, "2-approved.png") });
// key: choose G → the chart moves to G
const keySel = page.getByRole("combobox", { name: /^Key — choose a key/ }).first();
await keySel.scrollIntoViewIfNeeded();
const opts = await keySel.locator("option").evaluateAll((o) => o.map((x) => x.textContent));
ok("the key control lists keys, the written one marked", opts.some((t) => /Key Ab · as written/.test(t)) && opts.some((t) => /Key G \(−1\)/.test(t)), opts);
await keySel.selectOption({ label: "Key G (−1)" });
await page.waitForTimeout(300);
const chords = await page.locator(".tdp-bar button span").evaluateAll((els) => els.map((e) => e.textContent));
ok("choosing G transposes: G6 first, no G#", chords[0] && chords[0].startsWith("G6") && !chords.some((c) => /G#/.test(c)), chords.slice(0, 10));
await page.screenshot({ path: path.join(OUT, "3-key-G.png") });
// edit: + on an empty beat of bar 1 → Fm7; section Verse at bar 5
await page.getByRole("button", { name: "✎ Edit" }).click();
await page.getByRole("button", { name: "add a chord on beat 3 of bar 1", exact: true }).click();
const field = page.getByRole("textbox", { name: "chord for bar 1 beat 3", exact: true });
await field.fill("Em7"); await field.press("Enter");
await page.waitForTimeout(200);
const bar1 = await page.locator(".tdp-bar").first().textContent();
ok("a chord added on an empty beat (✎)", /Em7✎/.test(bar1), bar1);
await page.locator(".tdp-bar").nth(4).locator("button").first().click();
await page.getByRole("button", { name: "Verse", exact: true }).click();
await page.waitForTimeout(200);
ok("a section set at bar 5", /VERSE|Verse/.test((await page.locator(".tdp-bar").nth(4).textContent()) || ""));
await page.getByRole("button", { name: "✓ Editing" }).click();
await page.screenshot({ path: path.join(OUT, "4-edited.png") });
const wide = await page.evaluate(() => document.documentElement.scrollWidth);
ok(`nothing wider than the ${W}px window`, wide <= W + 1, wide);
// → Chord Sheet Maker Pro
await page.locator("[data-pro-first]").scrollIntoViewIfNeeded();
await page.locator("[data-pro-first]").click();
await page.waitForURL(/chord-sheet-maker-pro/, { timeout: 10000 });
const env = JSON.parse(await page.evaluate(() => localStorage.getItem("csm:handoff:v1")) || "null");
const cs = env && env.formats && env.formats.csmpn || "";
fs.writeFileSync(path.join(OUT, "handoff.csmpn"), cs);
ok("Pro gets the chart in G with the composer", /^Key: G$/m.test(cs) && /JOHNNY MARKS|Composer:/.test(cs), cs.split("\n").slice(0, 8));
ok("Pro gets the added chord and the section", /Em7/.test(cs) && /^- Verse/m.test(cs), cs.split("\n").filter((l) => /^- |Em7/.test(l)).slice(0, 6));
ok("no G# anywhere in the handoff", !/G#/.test(cs));
ok("no console errors", app.errors().length === 0, app.errors());
const failed = app.steps.filter((s) => !s.ok).length;
console.log(`\nscanflow-e2e: ${app.steps.length - failed}/${app.steps.length} · screenshots in ${OUT}`);
await app.close();
process.exit(failed ? 1 : 0);
