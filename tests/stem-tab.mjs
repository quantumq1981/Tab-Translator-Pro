/* Guitar → Tab from any separated track: which track(s) the tab reads (engine.guitarTabSource), plus the UI
 * contracts of the shared tab panel. Pure engine, synthetic stems. Accuracy of the rule on real splits is
 * measured by tests/bench/stemcompare/source.mjs — not asserted here. */
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { loadEngine } from "./bench/lib.mjs";
const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, "..");
const E = await loadEngine();
let pass = 0, fail = 0;
const expect = (ok, msg) => { if (ok) pass++; else { fail++; console.log("  ✗ " + msg); } };

const tone = (amp, n = 1600) => Float32Array.from({ length: n }, (_, i) => amp * Math.sin(i * 0.3));
const f32 = (role, amp) => ({ role, L: tone(amp), R: tone(amp) });
const i16 = (role, amp) => { const t = tone(amp), o = new Int16Array(t.length); for (let i = 0; i < t.length; i++) o[i] = Math.round(t[i] * 32767); return { role, L: o, R: o }; };
const src = (list) => E.guitarTabSource(list);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- which tracks -------------------------------------------------------------------
{
  const full = [f32("vocals", 0.5), f32("drums", 0.5), f32("bass", 0.5)];
  let r = src([...full, f32("guitar", 0.4), f32("piano", 0.1), f32("other", 0.05)]);
  expect(r && r.reason === "guitar" && same(r.roles, ["guitar"]) && r.share > 0.9, "a guitar track holding most of the guitar/keys sound is read alone");
  r = src([...full, f32("guitar", 0.05), f32("piano", 0.3), f32("other", 0.2)]);
  expect(r && r.reason === "thin-guitar" && same(r.roles, ["guitar", "piano", "other"]) && r.share < 0.1, "a thin guitar track: the whole guitar/keys group is read together");
  r = src([...full, f32("other", 0.3)]);
  expect(r && r.reason === "group" && same(r.roles, ["other"]) && r.share === null, "a 4-track split: the guitar/keys track");
  r = src([...full, f32("guitar", 0.01)]);
  expect(r && r.reason === "guitar" && same(r.roles, ["guitar"]) && r.share === 1, "a guitar track with no keys/other beside it is read as it is, however quiet");
  r = src([...full, f32("piano", 0.3), f32("other", 0.2)]);
  expect(r && same(r.roles, ["other"]), "keys split off but no guitar track: the guitar can only be in 'other'");
  expect(src(full) === null && src([]) === null && src(null) === null, "nothing a guitar could be in → null (the player picks)");
  expect(src([...full, f32("piano", 0.4)]) === null, "only keys → null, not a guitar tab of a piano");
}

// ---- edges --------------------------------------------------------------------------
{
  let r = src([f32("guitar", 0), f32("piano", 0), f32("other", 0)]);
  expect(r === null, "silent tracks → null (no 0/0 share)");
  r = src([f32("guitar", 0), f32("other", 0.3)]);
  expect(r && r.reason === "thin-guitar" && r.share === 0 && same(r.roles, ["guitar", "other"]), "a silent guitar track falls back to the group");
  const a = src([f32("guitar", 0.3), f32("piano", 0.2), f32("other", 0.1)]), b = src([i16("guitar", 0.3), i16("piano", 0.2), i16("other", 0.1)]), m = src([i16("guitar", 0.3), f32("piano", 0.2), i16("other", 0.1)]);
  expect(Math.abs(a.share - b.share) < 1e-3 && Math.abs(a.share - m.share) < 1e-3, "16-bit and float tracks are weighed on the same scale, also mixed");
  r = src([f32("guitar", 0.2), f32("guitar", 0.2), f32("other", 0.2)]);
  expect(r && r.reason === "guitar" && same(r.roles, ["guitar"]) && Math.abs(r.share - 2 / 3) < 0.01, "two guitar tracks (lead + rhythm) count together");
  r = src([{ role: "guitar", L: tone(0.3) }, { role: "other", L: tone(0.1) }]);
  expect(r && r.reason === "guitar" && r.share > 0.85, "a mono track (no R) is safe");
  const nan = tone(0.3); nan[5] = NaN;
  r = src([{ role: "guitar", L: nan, R: nan }, f32("other", 0.1)]);
  expect(r && Number.isFinite(r.share) && r.share > 0.85, "a NaN sample can't poison the share");
  const list = [f32("guitar", 0.3), f32("other", 0.4)], before = JSON.stringify(list.map((x) => [x.role, x.L[7]]));
  src(list);
  expect(JSON.stringify(list.map((x) => [x.role, x.L[7]])) === before, "the tracks are not changed");
  const long = (amp, n) => Float32Array.from({ length: n }, (_, i) => amp * Math.sin(i * 0.31));
  const q = E.stemEnergy({ L: long(0.3, 3000000) }) / (3000000 * 0.045);
  expect(Math.abs(q - 1) < 0.01, `a whole song is sampled, not summed, and still weighs right (${q.toFixed(4)})`);
  const cut = E.GUITAR_TAB_SOURCE.minShare;
  const at = (g) => { const o = Math.sqrt((1 - g) / g); return src([f32("guitar", 0.2), f32("other", 0.2 * o)]).reason; };
  expect(at(cut + 0.02) === "guitar" && at(cut - 0.02) === "thin-guitar", `the switch is at the measured share (${cut})`);
}

// ---- the tab viewer draws one score at a time (tab-view.js) ------------------------------
{
  const { createTexQueue } = await import("../tab-view.js");
  const drawn = [], timers = []; let bad = false;
  const q = createTexQueue((t) => { drawn.push(t); return !bad; }, { setTimer: (f) => (timers.push(f), timers.length), clearTimer: () => {} });
  q.set("a"); q.set("b"); q.set("c");
  expect(drawn.join() === "a", "a tab that arrives while one is being drawn waits");
  q.done(); expect(drawn.join() === "a,c", "then only the newest is drawn");
  q.done(); q.done(); q.set("d"); expect(drawn.join() === "a,c,d", "an idle viewer draws at once");
  bad = true; q.done(); q.set("x"); bad = false; q.set("e"); expect(drawn.join() === "a,c,d,x,e", "an unreadable tab doesn't block the next one");
  q.set("f"); timers.at(-1)(); expect(drawn.at(-1) === "f", "a drawing that never reports back can't block it for ever");
  q.set("g"); q.close(); q.done(); q.set("h"); expect(drawn.at(-1) === "f", "nothing is drawn after the viewer is closed");
  expect(/postRenderFinished\.on/.test(fs.readFileSync(path.join(repo, "tab-view.js"), "utf8")), "waits for the bar positions, not just the picture");
}

// ---- UI contracts --------------------------------------------------------------------
{
  const ui = fs.readFileSync(path.join(repo, "TabDecoderPro.tsx"), "utf8");
  const panel = ui.slice(ui.indexOf("function StemsPanel("), ui.indexOf("function DrumChartView(")), audio = ui.slice(ui.indexOf("function AudioImport("), ui.indexOf("function StemsVsScore("));
  expect((ui.match(/<GuitarTabPanel /g) || []).length === 2 && /<GuitarTabPanel /.test(panel) && /<GuitarTabPanel /.test(audio) && !/fingerScore\(/.test(panel) && !/fingerScore\(/.test(audio), "one tab panel, used by the Audio panel and the stems panel");
  expect(/guitarTabSource\(tracks\.list\)/.test(panel) && /aria-label="Track to write the tab from"/.test(panel), "the stems panel picks the track with the engine's rule and lets the player choose");
  expect(/if \(!res && !\(await analyse\(tracks\)\)\) return;/.test(panel) && /return charted;/.test(panel), "tracks with no charts yet are charted first, so the tab has the shared beat grid");
  expect(/seq !== takeSeq\.current/.test(panel) && /takeSeq\.current\+\+/.test(panel) && (panel.match(/setTracks\(/g) || []).length === 2, "tracks opened meanwhile discard a tab written from the old ones; every new set goes through takeTracks");
  const chartsBlock = panel.slice(panel.indexOf("{res && (\n        <>"), panel.indexOf("{/* outside the charts block"));
  expect(chartsBlock.length > 0 && !/<GuitarTabPanel/.test(chartsBlock), "re-charting can't unmount the tab panel (its tuning and edits would be lost)");
  expect(/<JobCancel C=\{C\} model=\{window\.TTP_GUITAR_MODEL\}/.test(panel) && /_releaseEngineWorker\(\);/.test(panel.slice(panel.indexOf("const writeTab"))), "the run can be cancelled and frees the idle engine worker first");
}

console.log(`stem-tab: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
