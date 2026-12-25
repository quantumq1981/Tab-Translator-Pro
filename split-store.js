/* ==========================================================================
 * split-store.js — keeps a stem split on the device while it runs, so a locked phone, a call or a closed
 * tab costs at most the block being computed (docs/SPLITS-SURVIVE.md). Every rule is here, with storage
 * injected, so tests/split-survive.mjs can kill the "page" after any single write.
 *
 * Plain ES module. The WORKER writes (stem-worker.js: sync access handles exist in every Safari since 15.2,
 * while the page can only write files from Safari 26 on); the PAGE looks, opens and deletes (stem-model.js).
 *
 * TTP's folder in the browser's private storage — the Stem Splitter app on the same origin has its own:
 *   ttp-split/split.json          what is being split: written LAST at the start, so it means "the song is all here"
 *   ttp-split/song-L.i16 (-R)     the song as given to the separator, 16-bit little-endian (mono: L only)
 *   ttp-split/<stem>-L.i16, -R    the finished part of each track; the file SIZE says how far it got
 *   ttp-split/tail-0.f32, tail-1  the float overlap the NEXT block starts from (blocks cross-fade over 2·pad)
 *
 * Why a resumed split is bit-identical: after block k everything before ends[k] is final, and all that block
 * k + 1 inherits is that overlap. The tail for k + 1 is written and flushed BEFORE block k's tracks, into the slot
 * the tail for k doesn't use; so wherever the page dies, the smallest track says which block is next and the
 * tail for exactly that block is on disk.
 * ========================================================================== */
export const SPLIT_DIR = "ttp-split";
export const MANIFEST = "split.json";
export const SPLIT_LOCK = "ttp-split";             // Web Lock held by the worker for the whole split
export const MANIFEST_VERSION = 1;
const STEM_NAME = /^[a-z][a-z0-9_-]{0,31}$/;
const CH = ["L", "R"];
const TAIL_MAGIC = 0x54505354, TAIL_HEAD = 16;
/* A terminated worker's file handles are released some time later (Chromium: asynchronously, measured in the
 * Stem Splitter app). About 6 s in all. */
const LOCK_RETRY_MS = [50, 100, 200, 400, 800, 1600, 3200];

const fault = (code, message) => Object.assign(new Error(message), { code });
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
/* Out of room is the one storage failure a player can act on: say it in words. */
const plain = (e) => (e && e.name === "QuotaExceededError" ? fault("space", "there is no room left on this device") : e);
const isInt = (v) => Number.isSafeInteger(v) && v > 0;

/* Frames that are final after each block — the same arithmetic as separateOn's `fe` (commit() checks it does agree). */
export function blockEnds(frames, block, pad) {
  const out = [];
  for (let s = 0; s < frames; s += block) out.push(s + block < frames ? s + block - pad : frames);
  return out;
}

/* Device storage one split needs at its largest: the song, eight 16-bit channels and the two overlap files. */
export function splitBytes(frames, songChannels, recipe, stems = 4) {
  return frames * 2 * (songChannels + 2 * stems) + 2 * (TAIL_HEAD + (1 + 2 * stems) * 2 * recipe.pad * 4) + 2048;
}

/* The index, or null when it isn't one this version can trust. Nothing is coerced. */
export function parseManifest(text) {
  let m; try { m = JSON.parse(text); } catch (_) { return null; }
  const r = m && m.recipe, s = m && m.source;
  const ok = m && m.v === MANIFEST_VERSION && isInt(m.frames) && isInt(m.sampleRate) && typeof m.mono === "boolean" && typeof m.song === "string"
    && r && /^[0-9a-f]{64}$/.test(r.model) && isInt(r.block) && Number.isSafeInteger(r.pad) && r.pad >= 0 && 2 * r.pad < r.block && typeof r.step === "number"
    && Array.isArray(m.stems) && m.stems.length > 0 && m.stems.every((k) => typeof k === "string" && STEM_NAME.test(k)) && new Set(m.stems).size === m.stems.length
    && s && typeof s.name === "string" && m.options && typeof m.options === "object";
  return ok ? m : null;
}
const sameRecipe = (a, b) => ["model", "window", "segment", "step", "block", "pad"].every((k) => a[k] === b[k]);

/* Where a stored split stands. `size(file)` → bytes or null; `tail(slot)` → the block its overlap is for, or null. */
export function resumePoint(m, size, tail) {
  const ends = blockEnds(m.frames, m.recipe.block, m.recipe.pad), full = m.frames * 2;
  let written = m.frames;
  for (const k of m.stems) for (const c of CH) {
    const b = size(`${k}-${c}.i16`);
    if (b != null && b > full) return { state: "damaged", reason: "a track is longer than its song" };
    written = Math.min(written, Math.floor((b || 0) / 2));
  }
  if (written === m.frames) return { state: "complete", next: ends.length, total: ends.length, keep: m.frames };
  for (const c of m.mono ? ["L"] : CH) if (size(`song-${c}.i16`) !== full) return { state: "damaged", reason: "the saved song is incomplete" };
  let next = 0; while (next < ends.length - 1 && ends[next] <= written) next++;
  if (next > 0 && tail(next % 2) !== next) next = 0;      // never blend in an overlap from another point: a seam would stay in the tracks
  return { state: "unfinished", next, total: ends.length, keep: next ? ends[next - 1] : 0 };
}

// ---- files --------------------------------------------------------------------------------------------------------
/* The folder; null when it doesn't exist. Any other failure is thrown: "couldn't look" must not read as "nothing saved". */
async function folder(root, create = false) {
  try { return await root.getDirectoryHandle(SPLIT_DIR, { create }); } catch (e) { if (!create && e && e.name === "NotFoundError") return null; throw e; }
}
async function fileOf(dir, name) {
  try { return await (await dir.getFileHandle(name)).getFile(); } catch (e) { if (e && e.name === "NotFoundError") return null; throw e; }
}
async function readTail(file, want) {
  if (!file || file.size < TAIL_HEAD) return null;
  const h = new Uint32Array(await file.slice(0, TAIL_HEAD).arrayBuffer()), [magic, next, len, chans] = h;
  if (magic !== TAIL_MAGIC || file.size !== TAIL_HEAD + 4 * len * chans) return null;
  if (want == null) return { next };
  if (next !== want.next || chans !== 1 + 2 * want.stems.length) return null;
  const x = new Float32Array(await file.slice(TAIL_HEAD).arrayBuffer()), at = (i) => x.subarray(i * len, (i + 1) * len);
  return { next, carry: { w: at(0), acc: Object.fromEntries(want.stems.map((k, s) => [k, [at(1 + 2 * s), at(2 + 2 * s)]])) } };
}
/* Everything resumePoint needs, read once. */
async function look(dir) {
  const mf = await fileOf(dir, MANIFEST), text = mf ? await mf.text() : "", m = parseManifest(text);
  const names = m ? [...m.stems.flatMap((k) => CH.map((c) => `${k}-${c}.i16`)), "song-L.i16", "song-R.i16"] : [];
  const files = {}; for (const f of names) files[f] = await fileOf(dir, f);
  const tails = m ? [await fileOf(dir, "tail-0.f32"), await fileOf(dir, "tail-1.f32")] : [];
  const heads = []; for (const t of tails) heads.push(await readTail(t));
  let bytes = 0; for (const f of [mf, ...Object.values(files), ...tails]) if (f) bytes += f.size;
  return { m, text, files, bytes, at: m ? resumePoint(m, (f) => (files[f] ? files[f].size : null), (i) => (heads[i] ? heads[i].next : null)) : null };
}
async function anyTrack(dir) {
  for await (const name of dir.keys()) if (/-[LR]\.i16$/.test(name) && !/^song-/.test(name)) { const f = await fileOf(dir, name); if (f && f.size) return true; }
  return false;
}

/* Opens a file for the length of `fn` only: no handle is held between writes, so a page that dies between blocks
 * leaves nothing locked. Safari ≤ 16 returns promises from everything but write(). */
async function withHandle(dir, name, sleep, fn) {
  const fh = await dir.getFileHandle(name, { create: true });
  if (typeof fh.createSyncAccessHandle !== "function") throw fault("unsupported", "this browser can't save files from a worker");
  let h = null;
  for (let i = 0; !h; i++) {
    try { h = await fh.createSyncAccessHandle(); } catch (e) { if (!e || e.name !== "NoModificationAllowedError" || i >= LOCK_RETRY_MS.length) throw e; await sleep(LOCK_RETRY_MS[i]); }
  }
  try { await fn(h); await h.flush(); } finally { await h.close(); }
}
function put(h, view, at) {
  const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  for (let o = 0; o < bytes.length;) { const w = h.write(bytes.subarray(o), { at: at + o }); if (!(w > 0)) throw fault("space", "the device stopped accepting data"); o += w; }
}
const writeWhole = (dir, name, sleep, views) => withHandle(dir, name, sleep, async (h) => { await h.truncate(0); let at = 0; for (const v of views) { put(h, v, at); at += v.byteLength; } });

// ---- the store a running split writes to -----------------------------------------------------------------------------
function makeStore(dir, m, at, carry, sleep, extra = {}) {
  const ends = blockEnds(m.frames, m.recipe.block, m.recipe.pad);
  const store = {
    frames: m.frames, sampleRate: m.sampleRate, mono: m.mono, recipe: m.recipe, options: m.options, source: m.source,
    next: at.next, total: ends.length, complete: at.state === "complete", carry, ...extra,
    /* song frames [a, b) as the separator's floats: [L, R], the same array twice for a mono song */
    async read(a, b) {
      const out = [];
      for (const c of m.mono ? ["L"] : CH) {
        const f = await fileOf(dir, `song-${c}.i16`), x = f ? new Int16Array(await f.slice(a * 2, b * 2).arrayBuffer()) : [];
        if (x.length !== b - a) throw new Error("the saved song is incomplete");
        const y = new Float32Array(x.length); for (let i = 0; i < y.length; i++) y[i] = x[i] / 32768;
        out.push(y);
      }
      return m.mono ? [out[0], out[0]] : out;
    },
    /* block `bi` is done: its final frames from `from` on, and the overlap the next block starts with */
    async commit(bi, from, seg, tail) {
      const len = seg[m.stems[0]][0].length;
      if (bi !== store.next || from !== (bi ? ends[bi - 1] : 0) || from + len !== ends[bi]) throw new Error(`split block ${bi} doesn't line up with its file (${from}+${len}, expected ${ends[bi]})`);
      const last = bi === ends.length - 1;
      try {
        if (!last) {
          const parts = [tail.w, ...m.stems.flatMap((k) => tail.acc[k])];
          await writeWhole(dir, `tail-${(bi + 1) % 2}.f32`, sleep, [Uint32Array.of(TAIL_MAGIC, bi + 1, tail.w.length, parts.length), ...parts]);
        }
        for (const k of m.stems) for (let c = 0; c < 2; c++) await withHandle(dir, `${k}-${CH[c]}.i16`, sleep, async (h) => put(h, seg[k][c], from * 2));
      } catch (e) { throw plain(e); }
      store.next = bi + 1; store.carry = last ? null : tail;
      if (last) { store.complete = true; for (const f of ["song-L.i16", "song-R.i16", "tail-0.f32", "tail-1.f32"]) try { await dir.removeEntry(f); } catch (_) { /* mono, one block, or in use: only space */ } }
    },
    /* the finished part back into memory (the device filled up: the split goes on without it) */
    async fill(out, frames) {
      for (const k of m.stems) for (let c = 0; c < 2; c++) {
        const f = await fileOf(dir, `${k}-${CH[c]}.i16`), x = frames && f ? new Int16Array(await f.slice(0, frames * 2).arrayBuffer()) : new Int16Array(0);
        if (x.length !== frames) throw new Error("a saved track is incomplete");
        out[k][c].set(x);
      }
    },
  };
  return store;
}
async function openRoot(root) {
  try { const r = await root(); if (r) return r; } catch (_) { /* Private Browsing refuses for good */ }
  throw fault("unsupported", "this browser has no private file storage here (Private Browsing)");
}
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
async function songId(left, right, sampleRate) {
  const d = async (x) => hex(await globalThis.crypto.subtle.digest("SHA-256", new Uint8Array(x.buffer, x.byteOffset, x.byteLength)));
  return `${sampleRate}:${left.length}:${await d(left)}${right === left ? "" : ":" + await d(right)}`;
}

/* Begin a split: `left` / `right` are 16-bit (the same array twice for mono). The same song with the same settings
 * continues (or, finished, just opens) the saved one; anything else replaces it. Throws { code: "unsupported" | "space" }
 * before touching what is saved when this split can't be saved; the caller then runs it in memory. Throws
 * { code: "replace" } when an unfinished split would be lost and `replace` isn't set. The audio's own hash decides, not its name. */
export async function startSplit({ root, estimate, left, right, sampleRate, recipe, options, source, replace = false, stems = ["vocals", "drums", "bass", "other"], sleep = nap, createdAt = 0 }) {
  const top = await openRoot(root), frames = Math.min(left.length, right.length), mono = right === left;
  const song = await songId(left, right, sampleRate);
  let had = null, old = await folder(top);
  if (old) had = await look(old);
  if (had && had.m && had.m.song === song && sameRecipe(had.m.recipe, recipe) && had.at.state !== "damaged") return openStore(old, had, sleep);
  if (!replace && had && had.at && had.at.state === "unfinished" && had.at.next > 0) throw fault("replace", "an unfinished split of something else is saved");
  let est = null; try { est = estimate ? await estimate() : null; } catch (_) { /* Safari < 17 can't say: find out by writing */ }
  const need = splitBytes(frames, mono ? 1 : 2, recipe, stems.length);
  if (est && est.quota > 0 && est.quota - est.usage + (had ? had.bytes : 0) < need) throw fault("space", `there isn't room to save it (needs about ${Math.ceil(need / 1e6)} MB)`);
  if (old) await top.removeEntry(SPLIT_DIR, { recursive: true });
  const dir = await folder(top, true);
  const m = { v: MANIFEST_VERSION, frames, sampleRate, mono, song, recipe, options: options || {}, stems, source: { ...source, name: String((source && source.name) || "") }, createdAt };
  try {
    await writeWhole(dir, "song-L.i16", sleep, [left.subarray(0, frames)]);
    if (!mono) await writeWhole(dir, "song-R.i16", sleep, [right.subarray(0, frames)]);
    await writeWhole(dir, MANIFEST, sleep, [new TextEncoder().encode(JSON.stringify(m))]);
  } catch (e) { try { await top.removeEntry(SPLIT_DIR, { recursive: true }); } catch (_) { /* the next split clears it */ } throw plain(e); }
  return makeStore(dir, m, { state: "unfinished", next: 0 }, null, sleep);
}
async function openStore(dir, l, sleep, extra) {
  let carry = null;
  if (l.at.state === "unfinished" && l.at.next > 0) {
    const t = await readTail(await fileOf(dir, `tail-${l.at.next % 2}.f32`), { next: l.at.next, stems: l.m.stems });
    if (!t) throw new Error("the split's working file changed while it was being opened");
    carry = t.carry;
  }
  return makeStore(dir, l.m, l.at, carry, sleep, extra);
}

/* Continue the saved split with the settings it was started with. `recipeFor(options, sampleRate)` = what this version
 * of the separator would do with them; when that differs from what is on disk, the song is split again from the start. */
export async function resumeSplit({ root, recipeFor, sleep = nap }) {
  const dir = await folder(await openRoot(root)), l = dir ? await look(dir) : null;
  if (!l || !l.m) throw new Error("there is no saved split to continue");
  if (l.at.state === "damaged") throw new Error(`the saved split can't be continued: ${l.at.reason}`);
  if (l.at.state === "complete") return openStore(dir, l, sleep);
  const recipe = await recipeFor(l.m.options, l.m.sampleRate);
  if (sameRecipe(recipe, l.m.recipe)) return openStore(dir, l, sleep);
  for (const k of l.m.stems) for (const c of CH) await withHandle(dir, `${k}-${c}.i16`, sleep, async (h) => { await h.truncate(0); });
  const m = { ...l.m, recipe };
  await writeWhole(dir, MANIFEST, sleep, [new TextEncoder().encode(JSON.stringify(m))]);
  return makeStore(dir, m, { state: "unfinished", next: 0 }, null, sleep, { restarted: true });
}

// ---- the page ----------------------------------------------------------------------------------------------------------
/* What is saved: none · unavailable (no storage here) · busy (can't be read right now) · running (another tab is at it) ·
 * unfinished { next, total } · complete · damaged { reason }. */
export async function scanSplit({ root, locks = null }) {
  let top; try { top = await root(); } catch (_) { top = null; }
  if (!top) return { state: "unavailable" };
  try {
    const dir = await folder(top);
    if (!dir) return { state: "none" };
    if (locks && typeof locks.query === "function") { const q = await locks.query(); if ((q.held || []).some((x) => x.name === SPLIT_LOCK)) return { state: "running" }; }
    const l = await look(dir);
    // no usable index and no finished block: the page died while the song was still being stored
    if (!l.m) return (await anyTrack(dir)) ? { state: "damaged", reason: "its index is damaged", bytes: l.bytes } : { state: "none" };
    const s = l.m.source;
    return { ...l.at, bytes: l.bytes, name: s.name, offsetSec: s.offsetSec || 0, section: !!s.section, sec: l.m.frames / l.m.sampleRate, compact: !!l.m.options.compact, fast: l.m.options.step === 0.75, createdAt: l.m.createdAt };
  } catch (_) { return { state: "busy" }; }
}

/* The finished tracks, as the 16-bit arrays the stems panel plays and charts. */
export async function loadSplit({ root }) {
  const dir = await folder(await openRoot(root)), l = dir ? await look(dir) : null;
  if (!l || !l.m) throw new Error("the saved split isn't there any more");
  if (l.at.state !== "complete") throw new Error("the saved split is not finished");
  const stems = {};
  for (const k of l.m.stems) { stems[k] = []; for (const c of CH) stems[k].push(new Int16Array(await l.files[`${k}-${c}.i16`].arrayBuffer())); }
  return { sampleRate: l.m.sampleRate, stems, name: l.m.source.name, offsetSec: l.m.source.offsetSec || 0, compact: !!l.m.options.compact, fast: l.m.options.step === 0.75 };
}

/* `only`: the createdAt of the split to delete — a newer one is left alone. waitMs: a split that just ended lets go a moment later. */
export async function removeSplit({ root, locks = null, only = null, waitMs = 1500 }) {
  const release = await lockSplit(locks, waitMs);
  if (!release) throw new Error("This split is running in another tab. Stop it there first.");
  try {
    const top = await openRoot(root);
    if (only != null) { const dir = await folder(top), l = dir ? await look(dir) : null; if (l && l.m && l.m.createdAt !== only) return; }
    try { await top.removeEntry(SPLIT_DIR, { recursive: true }); } catch (e) { if (!e || e.name !== "NotFoundError") throw e; }
  } finally { release(); }
}

/* One split at a time across tabs → a function that lets go, or null when another tab has it. The browser lets go by
 * itself when a worker or a page ends, but a moment later: `waitMs` waits for that. */
export function lockSplit(locks, waitMs = 0) {
  if (!locks || typeof locks.request !== "function") return Promise.resolve(() => {});
  return new Promise((resolve) => {
    let timer = null, opt = { ifAvailable: true };
    if (waitMs > 0 && typeof AbortController === "function") { const ac = new AbortController(); timer = setTimeout(() => ac.abort(), waitMs); opt = { signal: ac.signal }; }
    locks.request(SPLIT_LOCK, opt, (lock) => { clearTimeout(timer); if (!lock) { resolve(null); return undefined; } return new Promise((done) => resolve(() => done())); })
      .catch(() => { clearTimeout(timer); resolve(null); });
  });
}

/* Look until there is an answer. A failed look counts as busy; busy never turns into "nothing saved"; nothing is looked at
 * while the page is hidden (iOS may hold the files until it is shown again). About two minutes of a visible page. */
export async function settleScan({ scan, sleep = nap, whenVisible, isCurrent, onResult }) {
  for (let n = 0; ; n++) {
    await whenVisible();
    if (!isCurrent()) return null;
    let r; try { r = await scan(); } catch (_) { r = { state: "busy" }; }
    if (!isCurrent()) return null;
    onResult(r);
    if ((r.state !== "busy" && r.state !== "running") || n >= 70) return r;
    await sleep(n < 10 ? 500 : 2000);
  }
}

/* Why the split marked `ttp:stems:inflight` never ended: the page was closed on purpose, it was in the background when the
 * phone ended it, or it was in front — which is what running out of memory looks like. */
export function stopReason(last) { return last && last.closed ? "closed" : last && last.hidden ? "background" : "killed"; }
