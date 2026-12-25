/* Splits that survive a locked phone, a call or a closed tab (split-store.js + stem-model-core.js):
 * what is written to the device while a split runs, and that a resumed split is the SAME split, bit for bit,
 * wherever it stopped. Storage is a mock that can die after any single write (mock-opfs.mjs). The same with the real
 * separator: split-resume.mjs. */
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
import { mockStorage, mockLocks, Killed } from "./mock-opfs.mjs";
const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, "..");
const rd = (f) => fs.readFileSync(path.join(repo, f), "utf8");
let pass = 0, fail = 0;
const expect = (ok, msg) => { if (ok) pass++; else { fail++; console.log("  ✗ " + msg); } };
const throws = async (f) => { try { await f(); return null; } catch (e) { return e; } };
const S = await import(pathToFileURL(path.join(repo, "split-store.js")).href);
const STEMS = ["vocals", "drums", "bass", "other"], SR = 44100;

// ---- a made-up split, fast: the store's rules without the separator ----------------------------------------------
const RECIPE = { model: "a".repeat(64), window: 120, segment: 121856, step: 0.5, block: 1000, pad: 100 };
const rng = (seed) => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
const song = (n, seed = 1) => { const r = rng(seed); return Int16Array.from({ length: n }, () => Math.round((r() - 0.5) * 60000)); };
const N = 3450;                                                // 4 blocks: 0-900, -1900, -2900, -3450
// what the "separator" answers for a block: a function of the song read back from the store, so a wrong read shows
const fakeRun = async (store, { blocks = Infinity } = {}) => {
  const ends = S.blockEnds(store.frames, store.recipe.block, store.recipe.pad), ran = [];
  for (let bi = store.next; bi < ends.length && ran.length < blocks; bi++) {
    const a = bi ? ends[bi - 1] : 0, [L, R] = await store.read(a, ends[bi]);
    const c0 = store.carry ? store.carry.w[0] : 0;             // a lost or stale carry changes the numbers
    if (bi > 0 && !store.carry) throw new Error("no carry for block " + bi);
    const seg = Object.fromEntries(STEMS.map((k, s) => [k, [0, 1].map((c) => Int16Array.from(c ? R : L, (v) => Math.round(v * 32768 / (s + 2)) + Math.round(c0 * 10)))]));
    const last = bi === ends.length - 1, len = last ? 0 : Math.min(200, store.frames - ends[bi]);
    const f32 = (x) => new Float32Array(len).fill(x);
    await store.commit(bi, a, seg, last ? null : { w: f32(bi + 1), acc: Object.fromEntries(STEMS.map((k, s) => [k, [f32(s + bi / 7), f32(-s - bi / 7)]])) });
    ran.push(bi);
  }
  return ran;
};
const begin = (st, over = {}) => { const L = song(N), R = song(N, 2); return S.startSplit({ root: st.root, estimate: st.estimate, left: L, right: R, sampleRate: SR, recipe: RECIPE, options: { compact: true }, source: { name: "My Song.mp3", offsetSec: 0 }, sleep: async () => {}, ...over }); };
const again = (st, over = {}) => S.resumeSplit({ root: st.root, recipeFor: async () => RECIPE, sleep: async () => {}, ...over });
const scan = (st, locks = null) => S.scanSplit({ root: st.root, locks });
const same = (a, b) => STEMS.every((k) => [0, 1].every((c) => a.stems[k][c].length === b.stems[k][c].length && a.stems[k][c].every((v, i) => v === b.stems[k][c][i])));

const ref = await (async () => { const st = mockStorage(); const s = await begin(st); await fakeRun(s); return { res: await S.loadSplit({ root: st.root }), ops: st.ops, st }; })();
{
  const s = await scan(ref.st);
  expect(s.state === "complete" && s.name === "My Song.mp3" && s.sec === N / SR, `a finished split is found with its song's name (${s.state})`);
  expect(ref.res.sampleRate === SR && STEMS.every((k) => ref.res.stems[k].length === 2 && ref.res.stems[k][0] instanceof Int16Array && ref.res.stems[k][0].length === N), "its four stereo tracks open as the 16-bit arrays the panel uses");
  expect(Object.keys(ref.st.dirs).join() === S.SPLIT_DIR && S.SPLIT_DIR !== "device-run", "everything goes in TTP's own folder, never the Stem Splitter app's (same origin, same storage)");
  expect(!Object.keys(ref.st.dirs[S.SPLIT_DIR]).some((f) => /song|tail/.test(f)), "once the tracks are complete the saved song and the working file are gone (a fifth of the space)");
  expect(ref.st.openHandles === 0, "no file is left open between writes (an open file locks out the next page load)");
}

// ---- the page dies after ANY single operation ------------------------------------------------------------------------
{
  let none = 0, unfinished = 0, complete = 0, bad = "", redone = "", lost = "";
  for (const torn of [false, true]) for (let k = 1; k <= ref.ops; k++) {
    const st = mockStorage({ killAfter: k, torn });
    let live = null; const err = await throws(async () => fakeRun(live = await begin(st)));
    if (err && !(err instanceof Killed)) { bad = bad || `op ${k}: ${err.message}`; continue; }
    st.revive();
    const s = await scan(st), files = st.dirs[S.SPLIT_DIR] || {};
    if (s.state === "none") { none++; if (S.MANIFEST in files && S.parseManifest(new TextDecoder().decode(files[S.MANIFEST]))) bad = bad || `op ${k}: a stored split reads as nothing`; continue; }
    if (s.state === "complete") complete++;
    else if (s.state !== "unfinished") { bad = bad || `op ${k} torn ${torn}: ${s.state} ${s.reason || ""}`; continue; }
    else {
      unfinished++;
      if (live && s.next < live.next) lost = lost || `op ${k} torn ${torn}: ${live.next} blocks were done, ${s.next} count`;
      const st2 = await again(st);
      expect(st2.next === s.next, `op ${k}: the screen and the resume agree on how much is done`);
      const ran = await fakeRun(st2);
      if (ran[0] !== s.next || ran.length !== s.total - s.next) redone = redone || `op ${k}: ran ${ran}`;
    }
    if (!same(await S.loadSplit({ root: st.root }), ref.res)) bad = bad || `op ${k} torn ${torn}: the resumed split differs`;
  }
  expect(!bad, "a split resumed after the page died at any single write gives the same tracks, bit for bit" + (bad ? " — " + bad : ""));
  expect(!lost, "a finished block still counts wherever the page dies in the next one" + (lost ? " — " + lost : ""));
  expect(!redone, "finished blocks are never computed twice" + (redone ? " — " + redone : ""));
  expect(none > 0 && unfinished > 20 && complete > 0, `the kill test covered before, during and after the split (${none} / ${unfinished} / ${complete})`);
}
{
  // every block's work is kept: after block k's commit, a resume starts at k + 1
  const st = mockStorage(), s = await begin(st), at = [];
  for (let k = 0; k < 4; k++) { const c = await scan(st); at.push(c.state === "complete" ? "end" : c.next); await fakeRun(s, { blocks: 1 }); }
  expect(at.join() === "0,1,2,3", `each finished block counts at once (${at})`);
  const sc = await (async () => { const st2 = mockStorage(); await fakeRun(await begin(st2), { blocks: 2 }); return scan(st2); })();
  expect(sc.state === "unfinished" && sc.next === 2 && sc.total === 4 && sc.name === "My Song.mp3" && sc.bytes > 0, "an unfinished split says how far it got");
}
{
  // a second interruption, then a third
  const st = mockStorage(); await fakeRun(await begin(st), { blocks: 1 }); await fakeRun(await again(st), { blocks: 1 }); await fakeRun(await again(st), { blocks: 1 }); await fakeRun(await again(st));
  expect(same(await S.loadSplit({ root: st.root }), ref.res), "interrupted three times: still the same tracks");
}
{
  // a working file that doesn't belong to this point (or is damaged) must never be blended in: start the audio over
  const st = mockStorage(); await fakeRun(await begin(st), { blocks: 2 });
  for (const f of Object.keys(st.dirs[S.SPLIT_DIR])) if (/tail/.test(f)) st.dirs[S.SPLIT_DIR][f] = st.dirs[S.SPLIT_DIR][f].slice(0, 40);
  const s = await scan(st); expect(s.state === "unfinished" && s.next === 0, "without its working file a split starts over from the saved song instead of leaving a seam");
  await fakeRun(await again(st)); expect(same(await S.loadSplit({ root: st.root }), ref.res), "…and still ends with the right tracks");
}

// ---- the same song again, another song, other settings ---------------------------------------------------------------
{
  const st = mockStorage(); await fakeRun(await begin(st));
  const ops = st.ops, s = await begin(st);
  expect(s.complete && st.ops === ops, "splitting the same song with the same settings opens the saved split: nothing is written, nothing is computed");
  const half = mockStorage(); await fakeRun(await begin(half), { blocks: 2 });
  expect((await begin(half)).next === 2, "splitting the same song again continues where it stopped");
  const writes = half.ops, no = await throws(() => begin(half, { left: song(N, 9) }));
  expect(no && no.code === "replace" && half.ops === writes && (await scan(half)).next === 2, "another song — even one with the same name and length, like a cleaned-up copy — never replaces an unfinished split without being told to");
  const other = await begin(half, { left: song(N, 9), replace: true });
  expect(other.next === 0 && !other.complete, "told to, it starts from the beginning");
  await fakeRun(other); expect(!same(await S.loadSplit({ root: half.root }), ref.res), "…and replaces the old tracks");
  const st3 = mockStorage(); await fakeRun(await begin(st3), { blocks: 2 });
  expect((await throws(() => begin(st3, { recipe: { ...RECIPE, step: 0.75 } }))).code === "replace", "other settings would lose the finished part too: asked as well");
  const st4 = mockStorage(); await begin(st4); expect((await begin(st4, { left: song(N, 9) })).next === 0, "nothing finished yet, or everything: no question"); expect((await throws(() => begin(st, { left: song(N, 9) }))) === null, "…a finished split makes room for the next one");
  expect((await begin(st3, { recipe: { ...RECIPE, step: 0.75 }, replace: true })).next === 0, "the same song with another setting starts from the beginning: two settings are never joined in one track");
}
{
  // the app was updated between the stop and the resume: the song is on the device, so it is split again from there
  const st = mockStorage(); await fakeRun(await begin(st), { blocks: 3 });
  const s = await again(st, { recipeFor: async () => ({ ...RECIPE, model: "b".repeat(64) }) });
  expect(s.next === 0 && s.restarted === true && s.recipe.model[0] === "b", "a split saved by another version of the separator restarts from the saved song, and says so");
  expect((await scan(st)).next === 0, "…and the old version's tracks don't count any more");
  await fakeRun(s); expect(same(await S.loadSplit({ root: st.root }), ref.res), "…to the end");
  let asked = null; await again(await (async () => { const x = mockStorage(); await fakeRun(await begin(x, { options: { compact: false, step: 0.75, blockSec: 10 } }), { blocks: 1 }); return x; })(), { recipeFor: async (o, sr) => { asked = { ...o, sr }; return RECIPE; } });
  expect(asked && asked.compact === false && asked.step === 0.75 && asked.blockSec === 10 && asked.sr === SR, "a resume uses the settings the split was started with, not the panel's current ones");
}
{
  const st = mockStorage(), m = song(N); const s = await begin(st, { left: m, right: m });
  expect(s.mono && Object.keys(st.dirs[S.SPLIT_DIR]).filter((f) => /song/.test(f)).length === 1, "a mono song is stored once");
  const [a, b] = await s.read(10, 20); expect(a === b && a instanceof Float32Array && a.length === 10 && a[0] === m[10] / 32768, "…and read back as the separator's float samples");
}

// ---- room on the device ------------------------------------------------------------------------------------------------
{
  const st = mockStorage(); await fakeRun(await begin(st)); st.faults.quota = (await st.estimate()).usage + 30000;
  const before = JSON.stringify(st.log.length), e = await throws(() => begin(st, { left: song(N * 4), right: song(N * 4, 3) }));
  expect(e && e.code === "space" && JSON.stringify(st.log.length) === before && (await scan(st)).state === "complete", "too little room for a new split: said before anything is written, and the saved split is left alone");
  const need = S.splitBytes(N, 2, RECIPE), tight = mockStorage({ quota: need + 4000 }); await fakeRun(await begin(tight));
  expect((await throws(() => begin(tight, { left: song(N, 5) }))) === null, "the split being replaced counts as free room");
  let peak = 0; { const x = mockStorage(); const s = await begin(x); for (let k = 0; k < 4; k++) { await fakeRun(s, { blocks: 1 }); const u = (await x.estimate()).usage; if (k < 3) peak = Math.max(peak, u); } }
  expect(peak <= need, `splitBytes covers what a split really uses (${peak} ≤ ${need})`);
}
{
  const e = await throws(() => begin(mockStorage({ noSync: true }))); expect(e && e.code === "unsupported", "a browser that can't write files from a worker → 'unsupported', so the split runs without saving");
  const e2 = await throws(() => begin(mockStorage({ rootError: "UnknownError" }))); expect(e2 && e2.code === "unsupported", "Private Browsing (storage refuses to open) → the same");
  const st = mockStorage({ asyncHandles: true }); await fakeRun(await begin(st), { blocks: 2 }); await fakeRun(await again(st));
  expect(same(await S.loadSplit({ root: st.root }), ref.res), "Safari 16's promise-returning file handles work");
  const oldPad = await throws(async () => fakeRun(await begin(mockStorage(), { estimate: () => { throw new TypeError("navigator.storage.estimate is not a function"); } }))); expect(oldPad === null, "Safari 16 can't say how much room there is: the split is saved anyway" + (oldPad ? " — " + oldPad.message : ""));
  const full = mockStorage({ quota: 9000 }), e3 = await throws(() => begin(full, { estimate: null })); expect(e3 && e3.code === "space" && /room/.test(e3.message) && !full.dirs[S.SPLIT_DIR], "a song that doesn't fit after all leaves nothing half-written behind");
  const lk = mockStorage(); await fakeRun(await begin(lk), { blocks: 1 }); lk.faults.locked = { "vocals-L.i16": 3 }; let waits = 0;
  await fakeRun(await again(lk, { sleep: async () => { waits++; } })); expect(waits >= 3 && same(await S.loadSplit({ root: lk.root }), ref.res), "a file the closed page still holds is waited for");
}

// ---- what the screen is told ---------------------------------------------------------------------------------------------
{
  expect((await scan(mockStorage())).state === "none", "nothing stored → none");
  expect((await scan(mockStorage({ rootError: "UnknownError" }))).state === "unavailable", "no storage (Private Browsing) → unavailable");
  expect((await scan(mockStorage({ dirError: "UnknownError" }))).state === "busy", "storage that can't be read right now → busy, NEVER 'nothing saved'");
  const st = mockStorage(); await fakeRun(await begin(st), { blocks: 2 });
  st.faults.getFileError = "bass-L.i16"; expect((await scan(st)).state === "busy", "one unreadable file → busy, never 'nothing saved'"); st.faults.getFileError = null;
  const locks = mockLocks(); locks.hold(S.SPLIT_LOCK); expect((await scan(st, locks)).state === "running", "a split running in another tab is not offered for resuming here");
  locks.free(S.SPLIT_LOCK); expect((await scan(st, locks)).state === "unfinished", "…and is once that tab is gone");
  const d = (f) => { const x = mockStorage(); return (async () => { await fakeRun(await begin(x), { blocks: 2 }); f(x.dirs[S.SPLIT_DIR]); return scan(x); })(); };
  expect((await d((x) => { x[S.MANIFEST] = new TextEncoder().encode("{oops"); })).state === "damaged", "a damaged index → damaged, with Delete as the way out");
  expect((await d((x) => { x["song-R.i16"] = x["song-R.i16"].slice(0, 100); })).state === "damaged", "a cut-off song can't be resumed");
  expect((await d((x) => { x["drums-L.i16"] = new Uint8Array(N * 2 + 2); })).state === "damaged", "a track longer than its song is refused");
  const mf = (over) => d((x) => { const m = JSON.parse(new TextDecoder().decode(x[S.MANIFEST])); x[S.MANIFEST] = new TextEncoder().encode(JSON.stringify({ ...m, ...over(m) })); });
  expect((await mf(() => ({ stems: ["../x", "drums", "bass", "other"] }))).state === "damaged", "a track name with a path in it is refused");
  expect((await mf(() => ({ frames: "3450" }))).state === "damaged" && (await mf((m) => ({ recipe: { ...m.recipe, block: 0 } }))).state === "damaged" && (await mf(() => ({ v: 99 }))).state === "damaged", "an index with impossible numbers, or from a newer app, is refused, not guessed at");
}
{
  const st = mockStorage(); await fakeRun(await begin(st)); st.dirs["device-run"] = { "run.json": new Uint8Array(3) }; const locks = mockLocks();
  locks.hold(S.SPLIT_LOCK); const e = await throws(() => S.removeSplit({ root: st.root, locks, waitMs: 20 })); expect(e && /another tab/i.test(e.message) && (await scan(st)).state === "complete", "Delete refuses while another tab is splitting");
  locks.free(S.SPLIT_LOCK); await S.removeSplit({ root: st.root, locks }); expect((await scan(st)).state === "none" && st.dirs["device-run"], "Delete removes the saved split and nothing else");
  expect((await throws(() => S.removeSplit({ root: st.root, locks }))) === null, "deleting twice is fine");
  await fakeRun(await begin(st, { createdAt: 7 })); await S.removeSplit({ root: st.root, locks, only: 6 }); expect((await scan(st)).state === "complete", "a delete that was on its way (Undo runs for some seconds) never removes a split made since");
  await S.removeSplit({ root: st.root, locks, only: 7 }); expect((await scan(st)).state === "none", "…only the one it was asked for");
  expect(/isn't there|not finished|incomplete/i.test((await throws(() => S.loadSplit({ root: st.root }))).message), "opening a split that isn't there says so");
}
{
  // waiting for storage: hidden pages don't look; an answer that can't be read stays "busy"
  const run = async (answers, { visible = [] } = {}) => { const seen = [], slept = []; let i = 0, shown = 0; const r = await S.settleScan({ scan: async () => { const a = answers[Math.min(i++, answers.length - 1)]; if (a instanceof Error) throw a; return a; }, sleep: async (ms) => { slept.push(ms); }, whenVisible: async () => { shown++; }, isCurrent: () => i < 200, onResult: (x) => seen.push(x.state) }); return { r, seen, slept, shown, n: i }; };
  const a = await run([{ state: "busy" }, new Error("storage hiccup"), { state: "unfinished", next: 1 }]);
  expect(a.r.state === "unfinished" && a.seen.join() === "busy,busy,unfinished" && a.shown === 3, "busy is asked again, a failed look counts as busy, and every look waits for a visible page");
  const b = await run([{ state: "busy" }]); expect(b.r.state === "busy" && b.n > 20 && b.n < 100, `it gives up after a while and still says busy (${b.n} looks)`);
  const c = await run([{ state: "running" }, { state: "complete" }]); expect(c.r.state === "complete", "a split finishing in another tab is picked up");
  const d = await S.settleScan({ scan: async () => ({ state: "none" }), sleep: async () => {}, whenVisible: async () => {}, isCurrent: () => false, onResult: () => { throw new Error("reported after a newer look"); } }); expect(d === null, "a superseded look reports nothing");
}
{
  const locks = mockLocks(), rel = await S.lockSplit(locks, 0);
  expect(typeof rel === "function" && (await S.lockSplit(locks, 0)) === null, "one split at a time across tabs");
  rel(); await new Promise((r) => setTimeout(r, 0)); const r2 = await S.lockSplit(locks, 0); expect(typeof r2 === "function", "…free again when it ends");
  setTimeout(() => r2(), 20); const r3 = await S.lockSplit(locks, 1000); expect(typeof r3 === "function", "a page that just closed is given a moment to let go"); r3();
  expect(typeof (await S.lockSplit(null, 0)) === "function", "browsers without locks (Safari < 15.4) go ahead");
}
{
  const why = (o) => S.stopReason({ t: 1, compact: true, ...o });
  expect(why({ closed: true }) === "closed" && why({ hidden: true }) === "background" && why({}) === "killed" && why({ hidden: true, closed: true }) === "closed", "why the last split stopped: page closed, in the background, or killed while in front (memory)");
}

// ---- the time left on a resumed split -----------------------------------------------------------------------------------------
{
  const eng = await (await import("./bench/lib.mjs")).loadEngine(), E = eng.progressEta;
  expect(E({ done: 6, total: 10, from: 4, t0: 0, tAt: 60000 }, 60000) === 120, "2 blocks a minute, 4 to go → 2 minutes: the part saved last time doesn't count as speed");
  expect(E({ done: 4, total: 10, from: 4, t0: 0, tAt: 60000 }, 60000) === null, "no estimate before this run has finished anything");
}
// ---- shipped, and stamped like the separator that imports it ------------------------------------------------------------------
expect(/cp split-store\.js _site\//.test(rd(".github/workflows/pages.yml")), "Pages ships split-store.js");
expect(/"\.\/split-store\.js" \+ new URL\(import\.meta\.url\)\.search/.test(rd("stem-worker.js")) && /"\.\/split-store\.js" \+ BUILD_QS/.test(rd("stem-model.js")), "…and both importers pass their build stamp on, so a phone never mixes a cached copy with a new separator");
console.log(`split-survive: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
