/* Splits that survive — the glue: stem-worker.js (saves, continues, says when it can't) and stem-model.js (the page's side:
 * one job that outlives the panel, tracks loaded from the device after the worker is gone). The real files run here
 * with the browser's Worker / storage / locks mocked; the ONNX session is faked. */
import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
import { mockStorage, mockLocks } from "./mock-opfs.mjs";
const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, "..");
let pass = 0, fail = 0;
const expect = (ok, msg) => { if (ok) pass++; else { fail++; console.log("  ✗ " + msg); } };
const throws = async (f) => { try { await f(); return null; } catch (e) { return e; } };
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
Object.defineProperty(process, "release", { value: { name: "browser-test" }, configurable: true });
const url = (f) => pathToFileURL(path.join(repo, f)).href;
const S = await import(url("split-store.js"));
let st = mockStorage(), locks = mockLocks();
const nav = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1", platform: "iPhone", storage: { getDirectory: () => st.root(), estimate: () => st.estimate() }, get locks() { return locks; } };
Object.defineProperty(globalThis, "navigator", { value: nav, configurable: true });
const fresh = (o) => { st = mockStorage(o); locks = mockLocks(); };
const SR = 44100, n = SR * 2, L = Int16Array.from({ length: n }, (_, i) => 12000 * Math.sin(i * 0.03)), R = Int16Array.from({ length: n }, (_, i) => 9000 * Math.sin(i * 0.05));

// ---- the worker -------------------------------------------------------------------------------------------------------------
{
  const FR = 120; let runs = 0, hook = null;
  const session = async () => ({ inputs: [{ name: "mix_spec", dims: [1, 4, 2049, FR] }], outputs: [{ name: "stems_spec" }], async run(f) { runs++; if (hook) hook(); const x = f.mix_spec.data, y = new Float32Array(4 * x.length); for (let s = 0; s < 4; s++) for (let i = 0; i < x.length; i++) y[s * x.length + i] = x[i] * (s + 1) / 10; return { stems_spec: { data: y, dims: [1, 16, 2049, FR], type: "float32" } }; }, free() {} });
  const out = []; globalThis.self = { postMessage: (m, t) => out.push({ ...m, transfer: t || [] }), onmessage: null };
  await import(url("stem-worker.js"));
  const go = async (m) => { out.length = 0; runs = 0; await globalThis.self.onmessage({ data: { id: 1, sampleRate: SR, ...m, opts: { compact: true, session, output: "int16", ...(m.opts || {}) } } }); return { last: out.at(-1), saving: out.find((x) => x.type === "saving"), all: out.slice(), runs }; };
  const save = { name: "Song.mp3", offsetSec: 30, section: true };
  const a = await go({ left: L, right: R, save });
  expect(a.saving && a.saving.ok === true && a.saving.next === 0 && a.saving.total === 1, "a split says at the start that it is being saved");
  expect(a.last.type === "result" && a.last.stored === true && !a.last.stems, `…and ends with 'stored', not with the tracks in a message (${a.last.type} ${a.last.message || ""})`);
  const s = await S.scanSplit({ root: st.root, locks }); expect(s.state === "complete" && s.name === "Song.mp3" && s.offsetSec === 30 && s.section === true && s.compact === true, "the saved split carries the song's name, the section and the settings");
  expect(!locks.held.size, "the lock is let go at the end");
  const b = await go({ left: L, right: R, save }); expect(b.runs === 0 && b.last.stored === true && b.last.sampleRate === SR, "the same split again is there at once");
  const plain = await go({ left: L, right: R });
  expect(!plain.saving && plain.last.stems && plain.last.stems.vocals[0].length === n && plain.last.transfer.length === 8, "without 'save' the worker does what it always did");
  const loaded = await S.loadSplit({ root: st.root }); expect(loaded.stems.bass[1].every((v, i) => v === plain.last.stems.bass[1][i]), "…with the same tracks");

  fresh({ rootError: "UnknownError" }); const c = await go({ left: L, right: R, save });
  expect(c.saving.ok === false && /Private/.test(c.saving.why) && c.last.type === "result" && c.last.stems, "Private Browsing: the split runs in memory and the page is told it isn't saved");
  fresh({ quota: 100000 }); const d = await go({ left: L, right: R, save }); expect(d.saving.ok === false && /room/.test(d.saving.why) && d.last.stems, "no room: the same");
  fresh(); locks.hold(S.SPLIT_LOCK); setTimeout(() => locks.free(S.SPLIT_LOCK), 60); const e = await go({ left: L, right: R, save }); expect(e.saving.ok === true, "the lock of a page that just closed is waited for");
  fresh(); const f = await go({ resume: true }); expect(f.last.type === "error" && /no saved split/.test(f.last.message), "nothing to continue → a readable error"); expect(!locks.held.size, "…and the lock is let go");

  // stopped half-way, then continued with the settings it was started with
  fresh(); const long = 23 * SR, L2 = Int16Array.from({ length: long }, (_, i) => 9000 * Math.sin(i * 0.031)); let quit = 0; hook = () => { if (++quit === 15) throw new Error("stopped"); };
  await go({ left: L2, right: L2, save, opts: { blockSec: 10, step: 0.75 } }); hook = null;
  const h = await S.scanSplit({ root: st.root, locks }); expect(h.state === "unfinished" && h.next >= 1, `stopped with ${h.next} of ${h.total} blocks done`);
  const r = await go({ resume: true, opts: { step: undefined } });
  expect(r.saving.ok && r.saving.next === h.next && r.last.stored && (await S.scanSplit({ root: st.root, locks })).state === "complete", "resume continues at the first unfinished block and finishes");
  // storage fails half-way: tracks come back in memory and the useless half is not offered for resuming
  fresh(); quit = 0; hook = () => { if (++quit === 8) st.faults.quota = 1; };
  const g = await go({ left: L2, right: L2, save, opts: { blockSec: 10, step: 0.75 } }); hook = null;
  expect(g.last.type === "result" && g.last.stems && g.last.stems.vocals[0].length === long && g.last.saveError, `a device that fills up half-way still ends with the tracks (${g.last.type} ${g.last.message || ""})`);
  expect((await S.scanSplit({ root: st.root, locks })).state === "none", "…and leaves no half split behind");
  const told = g.all.filter((m) => m.type === "saving"), when = g.all.indexOf(told[1]); expect(told.length === 2 && told[0].ok && told[1].ok === false && /room/.test(told[1].why) && g.all.slice(when).some((m) => m.type === "progress"), "…and says so at once, not at the end: until then the page promises that Pause is safe");
  // another song would replace an unfinished split
  fresh(); quit = 0; hook = () => { if (++quit === 15) throw new Error("stopped"); }; await go({ left: L2, right: L2, save, opts: { blockSec: 10, step: 0.75 } }); hook = null;
  const ask = await go({ left: L, right: R, save }); expect(ask.last.type === "error" && ask.last.code === "replace" && !ask.runs && !locks.held.size, "a split that would replace an unfinished one stops and asks, before any work");
  const yes = await go({ left: L, right: R, save: { ...save, replace: true } }), kept = JSON.parse(new TextDecoder().decode(st.dirs[S.SPLIT_DIR][S.MANIFEST])).source;
  expect(yes.last.stored && JSON.stringify(kept) === JSON.stringify({ name: "Song.mp3", offsetSec: 30, section: true }), "…and goes ahead when told to");
  delete globalThis.self;
}

// ---- the page ---------------------------------------------------------------------------------------------------------------
{
  const made = []; globalThis.window = {}; globalThis.document = { visibilityState: "visible", addEventListener() {}, removeEventListener() {} };
  globalThis.Worker = class { constructor() { made.push(this); this.sent = []; this.dead = false; } postMessage(m) { this.sent.push(m); } terminate() { this.dead = true; } say(m) { this.onmessage({ data: { id: this.sent[0].id, ...m } }); } };
  await import(url("stem-model.js"));
  const W = globalThis.window, fl = new Float32Array(n).fill(0.1);
  // a complete split on the device, for the page to load
  const fillStore = async () => { fresh(); const recipe = { model: "a".repeat(64), window: 1, segment: 1, step: 0.5, block: 10 * SR, pad: 100 }; const s = await S.startSplit({ root: st.root, estimate: st.estimate, left: L, right: R, sampleRate: SR, recipe, options: { compact: true }, source: { name: "Song.mp3" } }); await s.commit(0, 0, Object.fromEntries(["vocals", "drums", "bass", "other"].map((k) => [k, [L, R]])), null); };
  await fillStore();
  const seen = []; const cb = (tag, wanted = () => true) => ({ onProgress: (d, t) => seen.push([tag, "p", d, t]), onStage: (x) => seen.push([tag, x]), onSaving: (x) => seen.push([tag, "s", x.ok]), wanted });
  expect(W.TTP_SPLIT && W.TTP_SPLIT.attach(cb("x")) === null, "nothing running: nothing to attach to");
  const p = W.TTP_STEM_MODEL(fl, fl, SR, { ...cb("a"), save: { name: "Song.mp3", offsetSec: 0 } }); await tick();
  const w = made.at(-1); expect(w.sent[0].save && w.sent[0].save.name === "Song.mp3" && w.sent[0].left instanceof Int16Array && w.sent[0].left === w.sent[0].right && w.sent[0].opts.output === "int16", "the song goes to the worker as 16-bit, a mono song once, with its name");
  w.say({ type: "saving", ok: true, next: 0, total: 5 }); w.say({ type: "stage", stage: "separating" }); w.say({ type: "progress", done: 1.5, total: 5 });
  // the user looks at another part of the app: the panel is gone, the split isn't; a new panel picks it up
  const j = W.TTP_SPLIT.attach(cb("b"));
  expect(j && j.info.name === "Song.mp3" && j.snap.done === 1.5 && j.snap.total === 5 && j.snap.stage === "separating" && j.snap.saving.ok, "a new panel sees the running split and how far it is");
  { const again = W.TTP_SPLIT.attach(cb("b")); w.say({ type: "saving", ok: false, why: "no room" }); const now = W.TTP_SPLIT.attach(cb("b")).snap; expect(seen.at(-1).join() === "b,s,false" && now.saving.ok === false && now.done === 1.5 && now.total === 5 && again.info.offsetSec === 0, "a split that can't be saved any more says so without losing its progress"); }
  w.say({ type: "progress", done: 2, total: 5 }); expect(seen.at(-1).join() === "b,p,2,5", "…and gets its progress from then on");
  expect((await W.TTP_SPLIT.scan({ isCurrent: () => true, onResult: () => {} })).state === "mine", "a split running in this page is not offered for resuming");
  w.say({ type: "result", stored: true, sampleRate: SR, device: "wasm", compact: true });
  expect(w.dead, "the worker (and the model's memory) is gone before the tracks are loaded");
  const res = await p; expect(res.saved === true && res.stems.vocals[0].length === n && res.stems.vocals[0][5] === L[5] && (await j.promise) === res && res.sampleRate === SR && res.device === "wasm", "the tracks come from the device");
  expect(W.TTP_SPLIT.attach(cb("c")) === null, "…and the job is over");

  const p2 = W.TTP_STEM_MODEL(fl, fl, SR, { ...cb("d", () => false), save: { name: "Song.mp3" } }); await tick(); made.at(-1).say({ type: "result", stored: true, sampleRate: SR });
  const r2 = await p2; expect(r2.saved === true && r2.stems === null, "nobody is waiting: the tracks stay on the device instead of filling memory");
  const p3 = W.TTP_STEM_MODEL(fl, fl, SR, { ...cb("e", () => false), save: { name: "Song.mp3" } }); await tick(); made.at(-1).say({ type: "saving", ok: false, why: "no room" }); made.at(-1).say({ type: "result", sampleRate: SR, stems: { vocals: [L, R] } }); await p3;
  const late = W.TTP_SPLIT.attach(cb("f")); expect(late && late.snap.saving.ok === false && (await late.promise).stems.vocals[0] === L, "an unsaved split that ended while nobody was looking is kept for the panel that comes back"); expect(W.TTP_SPLIT.attach(cb("g")) === null, "…once");

  const p4 = W.TTP_STEM_MODEL(null, null, 0, { ...cb("h"), resume: true }); await tick(); const w4 = made.at(-1); expect(w4.sent[0].resume === true && !w4.sent[0].left, "resume needs no song");
  expect(W.TTP_STEM_CANCEL() === true && w4.dead, "stopping ends the worker"); const e4 = await throws(() => p4); expect(e4 && e4.cancelled === true && W.TTP_SPLIT.attach(cb("i")) === null, "…and says it was stopped");
  { // the browser takes a moment to release the lock of a worker that was just ended: that is not "another tab"
    locks.hold(S.SPLIT_LOCK); const got = []; const t = setTimeout(() => locks.free(S.SPLIT_LOCK), 300);
    const end = await W.TTP_SPLIT.scan({ isCurrent: () => true, onResult: (r) => got.push(r.state) }); clearTimeout(t); expect(end.state === "complete" && got.join() === "complete", `right after Pause the panel never says another tab is splitting (${got})`);
  }
  const pr = W.TTP_STEM_MODEL(fl, fl, SR, cb("r")); await tick(); made.at(-1).say({ type: "error", message: "x", code: "replace" }); expect((await throws(() => pr)).code === "replace", "the page gets the question as such");
  const p5 = W.TTP_STEM_MODEL(fl, fl, SR, cb("k")); await tick(); made.at(-1).onerror({ message: "boom" }); expect(/boom/.test((await throws(() => p5)).message) && W.TTP_SPLIT.attach(cb("l")) === null, "a crashed worker ends the job with its message");
  expect(/no audio/.test((await throws(() => W.TTP_STEM_MODEL(null, null, SR, {}))).message), "no song and nothing to resume is still refused");
  const o = await W.TTP_SPLIT.open(); expect(o.name === "Song.mp3" && o.stems.other[1][7] === R[7], "a saved split opens without its song"); await W.TTP_SPLIT.remove(); expect((await W.TTP_SPLIT.scan({ isCurrent: () => true, onResult: () => {} })).state === "none", "…and can be deleted");
}

// ---- what watches over a split in the page (TabDecoderPro.tsx, module level): the screen lock and the mark ---------------------
{
  const src = (await import("node:fs")).readFileSync(path.join(repo, "TabDecoderPro.tsx"), "utf8"), a = src.indexOf("const SPLIT_MARK ="), b = src.indexOf("const splitPct =");
  const on = {}, tgt = { addEventListener: (k, f) => { (on[k] = on[k] || new Set()).add(f); }, removeEventListener: (k, f) => { on[k] && on[k].delete(f); } }, fire = (k) => [...(on[k] || [])].forEach((f) => f());
  const doc = { ...tgt, visibilityState: "visible" }, ls = {}, given = new Set(); let screens = 0;
  const N2 = { wakeLock: { request: async () => { const l = { release: async () => { given.delete(l); screens = given.size; } }; given.add(l); screens = given.size; return l; } } };
  const hide = () => { doc.visibilityState = "hidden"; given.clear(); screens = 0; fire("visibilitychange"); };      // the browser takes every screen lock back
  const M = new Function("document", "window", "navigator", "localStorage", src.slice(a, b) + "; return { holdAwake, releaseAwake, SPLIT_MARK };")(doc, tgt, N2, { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = v; } });
  const mark = () => JSON.parse(ls[M.SPLIT_MARK]); ls[M.SPLIT_MARK] = JSON.stringify({ t: 1, compact: true });
  M.holdAwake("tab"); await tick(); M.holdAwake("split"); await tick(); M.releaseAwake("tab"); await tick();
  expect(screens === 1 && on.visibilitychange.size === 1, "a guitar tab that ends during a split leaves the screen lock and the marks to the split");
  hide(); expect(S.stopReason(mark()) === "background", "a phone that locks: 'in the background'");
  doc.visibilityState = "visible"; fire("visibilitychange"); expect(S.stopReason(mark()) === "killed", "…and back in front");
  fire("pagehide"); hide(); expect(S.stopReason(mark()) === "closed", "closing the page (pagehide, THEN hidden) is 'closed', not 'in the background'");
  doc.visibilityState = "visible"; fire("visibilitychange"); expect(S.stopReason(mark()) === "killed", "a page brought back from the back button is not closed any more");
  M.holdAwake("split"); M.releaseAwake("split"); await tick(); expect(screens === 0 && !on.visibilitychange.size && !on.pagehide.size, "after the last job the screen may lock again");
  M.holdAwake("tab"); M.releaseAwake("tab"); await tick(); expect(screens === 0, "a job that is over before the browser grants the lock gives it back");
}
console.log(`split-glue: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
