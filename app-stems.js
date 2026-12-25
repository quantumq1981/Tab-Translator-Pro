/* ==========================================================================
 * app-stems.js — opens the separated tracks that the family's Stem Splitter app
 * (Guitar-Piano-Audio-Stem-Extract) left on this device.
 *
 * Both apps are served from one origin, so they share the browser's file storage
 * (OPFS). A finished split there is a folder: `device-run/run.json` (song name,
 * track names, length) + one `<track>.wav` per track (24-bit PCM, canonical
 * 44-byte header). This module READS those files: nothing is uploaded, copied to a
 * server, changed or deleted, and no part of that app's model or code is used here.
 *
 * What the scan reports (`state`):
 *   complete     every track is there, whole, and as long as run.json says
 *   unfinished   the split is still running or was stopped (`done` = 0…1). The WAV
 *                headers claim the whole song from the first block, so only the file
 *                SIZE tells
 *   none         no split stored · unreadable  files that aren't a split we know
 *   busy         storage couldn't be read right now (a file is held, a transient iOS
 *                error) — never reported as "nothing stored"
 *   unavailable  this browser gives the page no file storage (Private Browsing)
 *
 * iOS note: a web app added to the Home Screen has its own storage, separate from
 * Safari's. Both apps must be opened the same way (both in Safari) to see each other.
 *
 * Plain ES with an injected storage root, tested in tests/app-stems.mjs.
 * ========================================================================== */
export const APP_STEMS = { dir: "device-run", manifest: "run.json", headerBytes: 44, blockFrames: 1 << 17, order: ["vocals", "drums", "bass", "guitar", "piano", "other"] };

const defaultRoot = async () => (typeof navigator !== "undefined" && navigator.storage && navigator.storage.getDirectory ? navigator.storage.getDirectory() : null);
const missing = (e) => !!e && (e.name === "NotFoundError" || e.name === "TypeMismatchError");

/* The 44-byte header the Stem Splitter writes → { channels, sampleRate, bits, float, frameBytes, frames } or null.
 * `frames` is what the header CLAIMS; compare the file size to know what is really there. */
export function wavHeader(bytes) {
  if (!bytes || bytes.length < APP_STEMS.headerBytes) return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, APP_STEMS.headerBytes), tag = (o) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE" || tag(12) !== "fmt " || tag(36) !== "data" || v.getUint32(16, true) !== 16) return null;
  const code = v.getUint16(20, true), channels = v.getUint16(22, true), sampleRate = v.getUint32(24, true), frameBytes = v.getUint16(32, true), bits = v.getUint16(34, true), data = v.getUint32(40, true);
  const float = code === 3;
  if (!(channels === 1 || channels === 2) || !sampleRate || frameBytes !== (channels * bits) / 8 || data % frameBytes) return null;
  if (!(float ? bits === 32 : code === 1 && (bits === 16 || bits === 24))) return null;
  return { channels, sampleRate, bits, float, frameBytes, frames: data / frameBytes };
}

/* Interleaved PCM bytes → 16-bit channels, written at frame `at`. L === R means mono: the mean of the channels. */
export function decodePcm(bytes, h, L, R, at) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), step = h.bits / 8, frames = Math.floor(bytes.length / h.frameBytes);
  // one sample on the 16-bit scale, not yet rounded
  const read = h.float ? (o) => { const x = v.getFloat32(o, true); return x === x ? x * 32767 : 0; }
    : h.bits === 16 ? (o) => v.getInt16(o, true)
    : (o) => ((bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16)) << 8 >> 8) / 256;
  const q = (x) => Math.max(-32768, Math.min(32767, Math.round(x)));
  for (let i = 0; i < frames; i++) {
    const o = i * h.frameBytes, l = read(o), r = h.channels === 2 ? read(o + step) : l;
    if (L === R) L[at + i] = q((l + r) / 2);
    else { L[at + i] = q(l); R[at + i] = q(r); }
  }
  return frames;
}

const parseManifest = (text) => {
  let m; try { m = JSON.parse(text); } catch (_) { return null; }
  const ok = m && typeof m === "object" && Array.isArray(m.stems) && m.stems.length > 0 && m.stems.length <= 12 && m.stems.every((s) => typeof s === "string" && /^[a-z][a-z0-9_-]{0,30}$/i.test(s)) && Number.isSafeInteger(m.totalFrames) && m.totalFrames > 0;
  return ok ? { stems: [...new Set(m.stems)], totalFrames: m.totalFrames, name: m.source && typeof m.source.name === "string" ? m.source.name : "" } : null;
};

export async function scanAppStems({ root = defaultRoot } = {}) {
  let top = null;
  try { top = await root(); } catch (_) { top = null; }
  if (!top) return { state: "unavailable" };
  try {
    let dir, file;
    try { dir = await top.getDirectoryHandle(APP_STEMS.dir); } catch (e) { if (missing(e)) return { state: "none" }; throw e; }
    try { file = await (await dir.getFileHandle(APP_STEMS.manifest)).getFile(); } catch (e) { if (missing(e)) return { state: "none" }; throw e; }
    const m = parseManifest(await file.text());
    if (!m) return { state: "unreadable" };
    const stems = []; let have = 0, whole = true, sampleRate = 0;
    for (const stem of m.stems) {
      let f; try { f = await (await dir.getFileHandle(stem + ".wav")).getFile(); } catch (e) { if (missing(e)) { whole = false; continue; } throw e; }
      if (f.size < APP_STEMS.headerBytes) { whole = false; continue; }
      const h = wavHeader(new Uint8Array(await f.slice(0, APP_STEMS.headerBytes).arrayBuffer()));
      if (!h || h.frames !== m.totalFrames || (sampleRate && h.sampleRate !== sampleRate)) return { state: "unreadable", name: m.name };
      sampleRate = h.sampleRate;
      const frames = Math.min(h.frames, Math.floor((f.size - APP_STEMS.headerBytes) / h.frameBytes));
      have += frames;
      if (frames < h.frames) whole = false;
      stems.push({ role: stem.toLowerCase(), file: f, header: h });
    }
    if (!whole) return { state: "unfinished", name: m.name, done: have / (m.totalFrames * m.stems.length) };
    const rank = (r) => { const i = APP_STEMS.order.indexOf(r); return i < 0 ? 99 : i; };
    stems.sort((a, b) => rank(a.role) - rank(b.role));
    return { state: "complete", name: m.name, frames: m.totalFrames, sampleRate, stems };
  } catch (_) { return { state: "busy" }; }
}

const WHY = {
  unavailable: () => "This browser gives the page no file storage (Private Browsing does this), so tracks from the Stem Splitter app can't be read here.",
  none: () => "No finished split from the Stem Splitter app on this device. Split a song there first, in this same browser. On iPhone and iPad an app added to the Home Screen keeps its own storage, so open both in Safari.",
  unreadable: () => "The Stem Splitter app's stored tracks aren't in a form this app knows. Save them there and use 📂 Import stems.",
  busy: () => "The Stem Splitter app's tracks can't be read right now. Close it if it's open in another tab, then try again.",
  unfinished: (s) => `${s.name ? `“${s.name}”` : "The song"} isn't finished in the Stem Splitter app (${Math.round(100 * (s.done || 0))} % done). Let it finish there, then open it here.`,
};

/* → { name, sampleRate, list: [{ role, L, R }] } with 16-bit channels; `mono` keeps one buffer per track (phones).
 * Reads block by block, so the 24-bit files are never held whole. Throws an Error with a sentence for the user. */
export async function loadAppStems({ root = defaultRoot, mono = false, onProgress, blockFrames = APP_STEMS.blockFrames } = {}) {
  const s = await scanAppStems({ root });
  if (s.state !== "complete") throw Object.assign(new Error(WHY[s.state](s)), { state: s.state });
  const list = [], total = s.frames * s.stems.length; let done = 0;
  for (const { role, file, header: h } of s.stems) {
    const L = new Int16Array(s.frames), R = mono || h.channels === 1 ? L : new Int16Array(s.frames);
    for (let at = 0; at < s.frames; at += blockFrames) {
      const n = Math.min(blockFrames, s.frames - at), from = APP_STEMS.headerBytes + at * h.frameBytes;
      let bytes; try { bytes = new Uint8Array(await file.slice(from, from + n * h.frameBytes).arrayBuffer()); } catch (_) { bytes = null; }
      if (!bytes || bytes.length !== n * h.frameBytes) throw Object.assign(new Error("The Stem Splitter app's tracks changed while they were being read. Try again once it has finished."), { state: "busy" });
      decodePcm(bytes, h, L, R, at);
      done += n;
      if (onProgress) onProgress(done, total);
    }
    list.push({ role, L, R });
  }
  return { name: s.name, sampleRate: s.sampleRate, list };
}

try {
  if (typeof window !== "undefined") window.TTP_APP_STEMS = { scan: scanAppStems, load: loadAppStems };
} catch (_) { /* never wedge boot */ }
