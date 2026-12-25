/* A mock of the browser's private file storage as a WORKER sees it (sync access handles), for split-survive.mjs.
 * Faults: `killAfter` — the page dies after that many bytes-changing operations: every later call throws and nothing more
 * is stored (a write in progress may land in part: `torn`); `quota` — total bytes allowed; `locked` — file names whose
 * handle is refused `n` times; `noSync` — a browser without createSyncAccessHandle; `asyncHandles` — Safari ≤ 16, where
 * flush / getSize / truncate / close return promises. */
export const domErr = (name, msg = name) => Object.assign(new Error(msg), { name });
export class Killed extends Error { constructor() { super("the page was killed"); this.name = "Killed"; } }

export function mockStorage(opts = {}) {
  const o = { killAfter: Infinity, torn: false, quota: Infinity, locked: {}, noSync: false, asyncHandles: false, getFileError: null, dirError: null, rootError: null, ...opts };
  const dirs = {};                                              // { dirName: { fileName: Uint8Array } }
  const log = [];                                               // every bytes-changing operation, in order
  let ops = 0, open = 0;
  const alive = () => { if (ops >= o.killAfter) throw new Killed(); };
  const change = (what) => { alive(); ops++; log.push(what); };
  const used = () => Object.values(dirs).reduce((s, d) => s + Object.values(d).reduce((a, f) => a + f.length, 0), 0);
  const wrap = (v) => (o.asyncHandles ? Promise.resolve(v) : v);
  const fileHandle = (d, dn, f) => ({
    kind: "file", name: f,
    async getFile() {
      if (o.getFileError && (o.getFileError === true || o.getFileError === f)) throw domErr("UnknownError");
      if (!(f in d)) throw domErr("NotFoundError");
      return new File([d[f].slice()], f);
    },
    ...(o.noSync ? {} : {
      async createSyncAccessHandle() {
        alive();
        if (o.locked[f] > 0) { o.locked[f]--; throw domErr("NoModificationAllowedError"); }
        open++;
        let closed = false;
        return {
          write(buf, { at = 0 } = {}) {
            const src = ArrayBuffer.isView(buf) ? new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) : new Uint8Array(buf);
            if (closed) throw domErr("InvalidStateError");
            const last = ops + 1 >= o.killAfter && o.torn;      // the write the kill lands in: only half of it reaches the disk
            const grow = Math.max(0, at + src.length - d[f].length);
            if (used() + grow > o.quota) throw domErr("QuotaExceededError");
            change(`${dn}/${f} write ${src.length}@${at}`);
            const part = last ? src.subarray(0, src.length >> 1) : src;
            const need = at + part.length;
            if (need > d[f].length) { const n = new Uint8Array(need); n.set(d[f]); d[f] = n; }
            d[f].set(part, at);
            if (last) throw new Killed();
            return src.length;
          },
          truncate(n) { change(`${dn}/${f} truncate ${n}`); const x = new Uint8Array(n); x.set(d[f].subarray(0, Math.min(n, d[f].length))); d[f] = x; return wrap(); },
          getSize() { return wrap(d[f].length); },
          flush() { alive(); return wrap(); },
          close() { if (!closed) { closed = true; open--; } return wrap(); },
        };
      },
    }),
    createWritable() { throw new Error("main-thread writing: Safari < 26 can't"); },
  });
  const root = {
    async getDirectoryHandle(dn, { create } = {}) {
      if (o.dirError) throw domErr(o.dirError);
      if (!(dn in dirs)) { if (!create) throw domErr("NotFoundError"); change(`mkdir ${dn}`); dirs[dn] = {}; }
      const d = dirs[dn];
      return {
        kind: "directory", name: dn,
        async getFileHandle(f, { create: mk } = {}) {
          if (dirs[dn] !== d) throw domErr("NotFoundError");
          if (!(f in d)) { if (!mk) throw domErr("NotFoundError"); change(`${dn}/${f} create`); d[f] = new Uint8Array(0); }
          return fileHandle(d, dn, f);
        },
        async removeEntry(f) { if (!(f in d)) throw domErr("NotFoundError"); change(`${dn}/${f} remove`); delete d[f]; },
        async *keys() { yield* Object.keys(d); },
      };
    },
    async removeEntry(dn) { if (!(dn in dirs)) throw domErr("NotFoundError"); change(`rmdir ${dn}`); delete dirs[dn]; },
  };
  return {
    dirs, log, faults: o,
    get ops() { return ops; }, get openHandles() { return open; },
    root: async () => { if (o.rootError) throw domErr(o.rootError); return root; },
    estimate: async () => ({ quota: o.quota === Infinity ? 1e12 : o.quota, usage: used() }),
    /** the next page load: storage as it was left, no more kill */
    revive() { o.killAfter = Infinity; ops = 0; open = 0; return this; },
  };
}

/** navigator.locks, reduced to exclusive locks; `hold(name)` = another tab has it */
export function mockLocks() {
  const held = new Set(), wait = [];
  const free = (name) => { held.delete(name); const i = wait.findIndex((w) => w.name === name); if (i >= 0) wait.splice(i, 1)[0].go(); };
  return {
    held, hold: (n) => held.add(n), free,
    async query() { return { held: [...held].map((name) => ({ name, mode: "exclusive" })), pending: [] }; },
    async request(name, opt, fn) {
      if (typeof opt === "function") { fn = opt; opt = {}; }
      if (held.has(name)) {
        if (opt.ifAvailable) return fn(null);
        await new Promise((res, rej) => { const w = { name, go: res }; wait.push(w); if (opt.signal) opt.signal.addEventListener("abort", () => { const i = wait.indexOf(w); if (i >= 0) wait.splice(i, 1); rej(domErr("AbortError")); }); });
      }
      held.add(name);
      try { return await fn({ name }); } finally { free(name); }
    },
  };
}
