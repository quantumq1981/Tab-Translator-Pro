# CLAUDE.md — Tab Decoder · TabTranslator Pro

Handoff notes for Claude Code. Read this before touching the engine. The rules
below are **invariants** — they were each arrived at by catching a real bug or
validating against a real file. Treat them as load-bearing; do not “simplify”
them away without re-running the validation described at the bottom.

---

## 🎸 The Chord Sheet Maker Pro App Family

These three repositories are **one product family** — a music-chart pipeline that
shares a common GitHub Pages origin (`quantumq1981.github.io`), a versioned
same-origin `localStorage` handoff contract, and **CSMPN** as its lingua franca.
The family is **recognize → write → finish** (was "normalize" until 2026-12-02):

| Repo | Role in the family | Stage |
|------|--------------------|-------|
| **Tab-Translator-Pro** | Recognition front-end — decodes tab / PDF / Guitar Pro (3–8 / GPX) / Power Tab / MusicXML into chord charts; exports CSMPN, CSML, ChordPro, ABC, MusicXML. | **Recognize** |
| **chord-sheet-maker** | The family's **score & tab editor** (since 2026-12-02; was the converter workbench) — opens MusicXML / MXL / Guitar Pro / Power Tab / ChordPro, draws notation + tab with AlphaTab, plays it, edits tab by hand (Write: cursor, fret keypad, lengths, bars, undo), shares Guitar Pro / MIDI / MusicXML / AlphaTex / ChordPro / CSMPN; Write extras and MIDI input next. | **Write** |
| **chord-sheet-maker-pro** | The finishing app — fake-book layout, Slash-Rhythm View, audio playback, print/PDF, setlists; native CSMPN + ChordSlashML authoring. The stage. | **Finish** |

**Shared rails:**
- **CSMPN** (Chord Sheet Maker Pro Notation) is the canonical interchange text; ChordPro / MusicXML / CSML ride alongside.
- **Same-origin localStorage handoff** — forward `csm:handoff:v1` (→ Pro, `?import=handoff`), reverse `ttp:decode:v1` (→ Tab Translator, `?import=decode`, optional `intent: "link"` = open the score ready to link a recording) and edit `csm:edit:v1` (→ Chord Sheet Maker's Write, `?import=edit`). Versioned; any same-origin sender interoperable. Canonical spec: `chord-sheet-maker/docs/HANDOFF-CONTRACT.md` (up to date as of 2026-10-26: `parts[]`, `Tempo Map:`, `csm:lyrics:v1`).
- All three are **client-side, iOS-Safari-first, zero-server** static web apps on GitHub Pages.
- **Shared design rules — `docs/FAMILY-DESIGN.md`** (the same file in all three repos; change all three together). One name per thing (Open · Chart · Listen/Write/Perform · Library, Share, Chart settings, chord sheet, toasts), two themes with one brand orange (Desk `#b8350f` / Stage `#ff6b35`), Share-sheet order, the cross-repo order of work and a checklist for every UI change. Family design canvas: https://claude.ai/artifact/V6cspD2hdxLg4nRr7UEy3Q (private). **Before any UI work in this repo, read it and check the change against the other two apps.**

**This repo is the family's recognition front-end (the "recognize" stage).**

### Load-performance audit 2026-11-26 — read `docs/PERF-AUDIT-2026-11-26.md` (UX review: `docs/UX-REVIEW-2026-11-26.md`)

Boot measured with `tests/bench/load-e2e.mjs` (site assembled as `pages.yml` does, gzip, 4× CPU): first paint
520 → 276 ms, app ready 1666 → 1173 ms, 629 → 349 KB at 170 ms RTT. These rules now hold (`npm test` guards them):
- **Deploy build strips comments + layout whitespace** (`build_app.mjs`: `compact`, `comments:false`, licence
  comments kept; NO mangling — the worker RPC calls engine exports by name). engine.js 303 → 175 KB gz.
- **`modulepreload`** for `build/{engine,app,session-store,react-shim}.js?v=<stamp>`, injected at stamp time.
- **PDF.js is on demand:** `loadPdfJs()` (memoised, retries) — the PDF/Scan tabs, a decode, a restore and a library
  open ask for it (`setPdfWanted(true)`), and `openPdfDocument` awaits it, so no read reaches an unloaded library.
  Don't put it back on mount.
- **`index.html`:** splash CSS before every script, React `defer`, the 5 click-time model-glue modules `async`
  (note/guitar/drum/chord-ocr/beat). `stem-model.js` + `tab-view.js` stay ORDERED: their globals are read during
  render (stem iPhone defaults, `TabView`). A global the UI reads at render time must never come from an async module.
- **Web fonts from `<head>`** (preconnect + `media="print" onload` stylesheet), never an `@import` in app CSS;
  IBM Plex Mono 500 dropped (unused). Next lever (not built): split app.js by mode (`React.lazy`).
- **UX safety fixes (2026-11-27, UX review #1 #2 #3 #4 #14 — `tests/ux-safety.mjs` in `npm test`, real app
  `tests/bench/safety-e2e.mjs` 28/28):** chord edits are PER CHART (`ovStore` `{pdf, xml}`; a tab tap = `clearPick`,
  never the edits; every `clearSel(kind)` names its chart). Audio: with edits nothing re-reads silently —
  `guardRead` (actions ask first) / `holdRead` (setting changes wait; the chart is "the previous reading");
  `chordEdits` counts typed edits + review choices + deletions and must be declared AFTER `overrides` (TDZ crash
  otherwise). Readout empty outside Manual until a chord is tapped. Uploads/decodes of multi-part files open on Harmony
  when it merges ≥ 2 parts (`parseOpenedScore`; engine default unchanged). Start fresh = Undo for 10 s, clear on
  expiry, `ttp:fresh:pending` finishes it on the next launch. Headless Chromium here doesn't decode the repo's MP3s
  (main too) — browser tests feed WAV. Open UX items: #5–#13, #15, #16; shell mock `docs/design/workbench-template.html`.
- **Redesign canvas (2026-11-27, design only, nothing built):** https://claude.ai/artifact/7j9FDiGxFMAkbxWX2kmJHE
  (private claude.ai artifact). Four destinations Open · Chart · Listen · Library replace the 9 mode tabs; one Open drop
  zone routed by magic bytes; chord bottom sheet (replaces the "Live readout" + bitmask panel); intent-grouped Share
  sheet; long-job card (stages, ETA, wake lock, Cancel, skeleton results); iPad left rail + 320 px inspector; polish
  kit limited to compositor-only CSS (playhead glow, section colours, sheet spring, press state, waveform SVG) and
  **system UI font** (keep Space Mono for chord symbols, drop the IBM Plex Mono download). Still-unfinished UI it
  addresses: debug output as product UI (`CHROMA BITMASK`, `PATH C/D/E/F/G`, engine footer), 3 `alert` + 3 `confirm`
  calls, format-named export row, "Generate audio ↗" (a CLI command most users can't run → under Advanced).
- **Step 1 built (2026-11-27):** UX review #10–#13 + #16's cause — see the review's Status. Rules: no
  `window.alert`/`confirm` (use `showToast({ text, tone, action, onCommit })`; side effects run from the host's ref, never
  inside a state updater; a delete hides now and commits in `onCommit`); mode row + view switch are tablists (browser
  tests use `getByRole("tab")`); a toggle that adds `activeToggle(C)` must add `inactiveToggle(C)` when off (React
  deletes a vanished `borderColor` → white border); 44 px targets under `pointer: coarse`. `bench/polish-e2e.mjs`.
- **Step 2 built (2026-11-27):** UX review #5 #8 #9 #15 — see the review's Status. ChartPanel's toolbar is
  `role="toolbar"`: view tabs, Edit, transpose, play, **⚙ Settings** (`panel === "settings"`) and **⇪ Share**
  (`SHARE_GROUPS`: [format, accessible name, heading, what it's for]). New chart controls go in a Settings group or a
  Share group, not the toolbar; count a new setting in `settingsChanged`. Browser tests open the panel first
  (`openChartPanel(scope, "share" | "settings")` in the benches). `bench/toolbar-e2e.mjs`.
- **Step 3 built (2026-11-27):** chord sheet + polish kit — see the review's Status. `ChordSheet` (was
  `ChordVoicingModal`) is a bottom sheet: the tapped chord's reading (`readChord` in the engine — notes + intervals,
  match %, other readings, Details), Hear it, Change chord (`onRename` → `setOverridesT`, Undo toast), then the
  diagrams; drag handle / Escape / × close, focus trapped and returned. Choices carry `{ symbol, frets, midis, key,
  detected }`. Charts have NO readout column (`.tdp-cols.solo`); Manual keeps LIVE READOUT. Polish CSS is
  transform/opacity only and all off under `prefers-reduced-motion` (`.tdp-now` playhead glow + pulse, section bands
  via `sectionKind`, press scale .96, `WaveformScrubber` from `waveformPeaks`). Fonts: `UI_FONT` (system) for text,
  `CHORD_FONT` (Space Mono) for chords/logo, `MONO_FONT` for text whose columns must align — never IBM Plex (no longer
  requested). A keystroke that closes the sheet must `preventDefault` (focus returns to the chord; its keypress would
  click it). `bench/sheet-e2e.mjs`, `tests/ui-polish.mjs`.
- **Step 4 built (2026-11-27):** navigation — see the review's Status. `mode` still names the panel that renders (every
  loader / restore / handoff path is unchanged); the DESTINATION is a view over it:
  `dest = openView ? "open" : LISTEN_MODES ∋ mode ? "listen" : mode === "library" ? "library" : "chart"`. Any mode
  change by a way in leaves Open (the `[mode]` effect); a switch made by the bar sets `navSwitch` so it doesn't count
  as a pick; Start fresh sets `goOpen`. `WAYS_IN` / `LISTEN_TOOLS` keep the old mode names as accessible names (benches
  click them): a bench that switches mid-test must go through the bar first — `.tdp-nav button[data-dest="open"|
  "listen"|"library"]`. The bar's items are BUTTONS with `aria-current="page"` (not tabs: the chart's view tablist has a
  "Chart" tab). Bottom bar < 1024 px window, left rail ≥ 1024 px (`useWide()` for JS); `.tdp-main` pads for it. On a
  wide window `ChordSheet` is a non-modal 360 px inspector (`html.tdp-inspecting` gives the chart its margin).
  `bench/nav-e2e.mjs`, `tests/nav-shell.mjs`.
- **Step 5 built (2026-11-27):** one Open routed by content — see the review's Status. `sniffFile(bytes, name)` (engine)
  decides by magic bytes / text shape; the name only breaks a tie for an unmatched binary. A PDF goes through
  `classifyPdfText` (its first two pages' text): tab → PDF Chart, chords / no text → Scan, both / unclear → ask.
  `routeFile` (TabDecoderPro) hands the File to the panel's OWN loader (`onXml` / `onFile` with `{ target: { files } }`,
  `scanIncoming`, `lyricsIncoming`, `audioIncoming` with `fresh`), so no loader is duplicated. The Open picker must
  keep NO `accept` attribute. A new file kind = a `sniffFile` branch + a `routeFile` branch + an `open-router.mjs` case.
  `bench/open-e2e.mjs`, `tests/open-router.mjs`.
- **Open items after the redesign: `docs/HANDOFF-2026-11-27-open-issues.md`.** R1 FIXED (2026-11-27): paper never uses
  system-ui — a CFF system font (Inter here) is embedded as Type 3, glyph by glyph, so the PDF's text split into letters.
  `PRINT_FONT` (TrueType: Helvetica / Arial / Liberation Sans) on the print sheet + an `@media print` rule for every inline
  system-ui text (styles and SVG attributes); the `♩` in `PRINT_NOTE_FONT`. `library-e2e` 11/11. P1–P3 FIXED (2026-11-27): two were
  bench bugs (instruments: Harmony is the default part now — Anthropology reads G minor, capo 3; note-editor: wrong string
  lines, an open string that can't move up); the tuning/capo suggestion "Apply" buttons gained accessible names `Use Drop D`
  / `Use capo N`. Found, not fixed: the chart's shown key and the Beginner level's key differ on 14 corpus files (see the
  handoff, P1). U1 FIXED (2026-11-27): deleting the OPEN song from the
  Library detaches it (`onProjectDeleted`: pending project save dropped, hash in `ttp:lib:detached`, which restore honours;
  opening the file again re-adds it) — `bench/library-delete-e2e.mjs`. UX #8 #11 #13 #16 FIXED (2026-11-27): no on-screen text below
  12 px (`TYPE` scale; the print sheet and SVG drawings keep their own sizes — use `TYPE.*` for new text); no
  `window.prompt` (`InlineField`: Enter saves, Escape cancels); the way-in names are plain ("Audio", "Scan", "Lyrics",
  "Live chords", "Tuner" — benches match them with `exact: true`); Audio + Scan open with one line of purpose, the rest
  folded under "How it works", and Audio's reading settings appear once a recording is loaded (`hasFile`). Key mismatch FIXED (2026-11-28, handoff P1): one key on screen — a level starts from the shown key (`writtenKey`),
  shows it moved by the level (`keyShift`, picker label too, never re-analysed from the triads), and a MELODIC chart's key
  comes from its notes (`chartKeyCandidates`: `keyFromNotes` when `isMelodicScore`, chord function otherwise — notes 25/33
  vs inferred chords 15/33 on single-line parts; worse on chord charts, so those keep chord function). `bench/level-key.mjs`.
  Nothing from the UX review or the handoff is open.

### Audit 2026-11-18 — fixed (PR #157 + the follow-up); read `docs/AUDIT-2026-11-18.md` for the evidence

The audit at `1c84ce1` found critical risks. All of C1–M4 and m1–m10 are fixed; these rules now hold — don't regress them:
- **PDF.js** is **4.10.38, legacy build, same-origin** (`vendor/pdfjs-4.10.38/`, SHA-256 pinned; CVE-2024-4367 fixed,
  runs on iPadOS 16.7). Every load goes through `openPdfDocument` (`isEvalSupported: false`, `enableXfa: false`);
  `npm test` fails on any other `getDocument(` call. Measured before switching: all 5 repo PDFs give identical text tokens,
  operator-list vectors, Path A chart and Scan text-layer pages under 3.11.174 and 4.10.38.
- **Storage** lives in **`session-store.js`** (plain ES, injected backends, served by the loader like the engine):
  `createWritable` is checked BEFORE a file handle is created; a 0-byte OPFS file counts as absent and is swept once
  per launch; empty bytes are never saved or opened; order OPFS → IndexedDB (`__session__`) → localStorage (≤ 1.2 MB,
  last resort). **Bytes first, then metadata** carrying `{ size, sha256 }`; a new save removes the old metadata and
  the other stores' copies; mismatched bytes reopen WITHOUT their edits ("…edits belonged to a different file").
  Library projects dedupe on `hash`. Tested against Safari-18 / Safari-26 / failing-OPFS / quota / kill-mid-save
  mocks (`tests/session-store.mjs`, which first reproduces both audit failures on the OLD helpers).
- **One bad file can't wedge launches:** `_gpxReadFS` throws on a revisited entry (byte-identical for the 7 corpus
  `.gpx`), `.gpx` size caps 64 MB; the decode handoff keeps bytes only after they parse; `ttp:restore:inflight`
  turns a restore that died into "Restore anyway / Start fresh"; `AppErrorBoundary` wraps the app.
- **Off-thread policy (`_offThread`):** the main-thread fallback runs ONLY when no worker exists. Engine errors and
  worker crashes are reported, never re-run on the page; the engine worker posts `ready` (an error before it =
  can't start → fall back; after = crash → report, restart on the next call). No model loader retries on the page.
- **No third-party host on the boot path:** React 18.3.1 (UMD, `vendor/react-18.3.1/`) via an ESM shim; ONNX Runtime
  1.23.2 (`vendor/onnxruntime-web-1.23.2/`); deploys are **transpiled at deploy time** (`scripts/build_app.mjs` →
  `build/`, `window.__TTP_BUILD__` stamped) so Babel is never downloaded; the dev path loads Babel with SRI. Test deps
  are pinned exactly with a committed lockfile (`npm ci`). Still third-party, lazily, by design: basic-pitch/TF.js
  (esm.sh, Voices (ML) only), the full SCNet weights (Hugging Face, pinned revision + SHA-256), ORT 1.30.0 for WebGPU
  on non-WebKit only, Google Fonts (cosmetic).
- **Model jobs** (guitar / beat / drum / chord reader) run through `model-job.js`: ✕ Cancel and a stall note after
  max(3 min, 4× the longest progress gap). Model weights load through the ONE `modelBytes` (stem-model-core.js),
  keyed and fetched as `?sha=<pin>` (a `#fragment` versioned nothing). Audio decodes close their `AudioContext`;
  uploads carry latest-request counters; the Pro handoff (`writeProHandoff`) trims MusicXML, then `parts[]`, then
  tells the user instead of failing silently.

Measured and clean: random mutation of all 9 parser formats (600 cases) gave no hangs or OOM, and the ChartPanel render
chain ran on 405 parsed scores with 0 throws. **Lesson:** source-regex "contract" tests passed against the broken
persistence code. Browser glue needs behavioural tests with mocks, not presence checks.

---

-----

## What this is

A zero-build React prototype (default export, no repo deps, inline styles) that
turns guitar tablature into chord symbols. Two modes:

- **Manual** — paste an ASCII tab slice → analyse one chord block.
- **PDF Chart (Path A)** — upload a *digital* tab PDF → reconstruct a
  one-chord-per-bar chart.

The recognition engine is shared by both modes. There is exactly one code path
from “frets on strings” → “chord symbol”; keep it that way.

### Source layout (since 2026-06-20 — Roadmap Wave 1 #1)

The app is now **two files**, split along the seam that already existed:

- **`engine.tsx`** — the **pure recognition engine** (everything from `makeMask`
  through `playScore`: chord DB, all parsers Paths A–G, scorers, exporters, key
  analysis, transpose, playback scheduler). **Zero React, zero browser globals.**
  It ends with a single `export { … }` block listing **every** top-level binding,
  so the UI, the headless tests, and the future parse Web Worker all import the
  ONE engine (single source of truth, no copy, no drift).
- **`TabDecoderPro.tsx`** — the **React UI** (`default export`), plus
  `extractTokens` (the only browser-only seam: `window.pdfjsLib`). It does
  `import { … } from "./engine.tsx"` with only the names it uses (129 unused ones
  removed 2026-12-28; the engine still exports every binding for tests and workers).

**`index.html` (loader, two paths since the 2026-11-18 audit):** the DEPLOYED page imports `build/app.js` (transpiled
once by `scripts/build_app.mjs` in `pages.yml`; `window.__TTP_BUILD__` stamped). The DEVELOPMENT page (repo served as is)
fetches the sources, loads Babel (SRI-pinned), Babel-transpiles in-browser, publishes the engine and `session-store.js`
at Blob URLs, and rewrites EVERY `from "./engine.tsx"` / `"./session-store.js"` / `"react"` import (React = the vendored
UMD behind an ESM shim). App **boot** is the
one thing not headlessly testable (same category as the PDF.js worker glue) —
smoke-test on hardware after touching the loader. `npm test` statically guards
the contract boot depends on: every imported name is exported, the engine stays
React-free, the UI doesn't re-define engine internals, and the loader wires the
two files. `.txt` mirrors (`engine.txt`, `TabDecoderPro.txt`) track each source.

**Invariant:** keep `engine.tsx` plain ES (no TS syntax, no JSX, no React/DOM) —
that purity is what lets Node import it verbatim and lets it run in a Worker.

### Session persistence (since 2026-06-20 — Roadmap Wave 1 #2)

The app is a **persistent workspace**: close the tab, reopen, your chart + edits
are back. Lives entirely in `TabDecoderPro.tsx` (browser-only; `engine.tsx` stays
pure — guarded by a test).

> **Since the 2026-11-18 audit** the byte storage is `session-store.js` (see the audit block at the top): OPFS only where
> the main thread can write it, else IndexedDB, else small-file localStorage, and the metadata is bound to the bytes by
> `{ size, sha256 }`. The bullets below describe the original design; where they say "localStorage fallback ≤ 3 MB",
> read that rule instead.

- **What's cached:** the uploaded file's **raw bytes** (OPFS file `session.bin`
  via `navigator.storage.getDirectory()` — quota-free; falls back to a base64
  `localStorage` blob for files ≤ 3 MB when OPFS/`createWritable` is unavailable,
  e.g. older Safari) + a small **meta JSON** in `localStorage["ttp:session:v1"]`
  (`{ v, kind:"pdf"|"xml", filename, useSharp, overrides, partIndex }`).
- **Restore = re-parse, not re-serialise.** On mount (unless an `?import=`
  handoff/decode is present — those win) we re-run the **same validated parser
  paths** the file inputs use (PDF gated on `pdfReady`), then re-apply the saved
  spelling/part/overrides. Score objects carry non-JSON re-parse state
  (`_gpbuf`/`_gpxbuf`/`_ptbbuf`/id-maps) the ♯♭ + part-switch need, so re-parsing
  from bytes restores **full fidelity** for free. The Wave 1 #3 worker will make
  that re-parse non-blocking. (Future: cache the score JSON too for instant paint.)
- **Safety rails (mirror the decode receiver):** OPFS feature-detected; all I/O in
  `try/catch` so a stale/garbage cache can never wedge boot; restore is one-shot
  (`restoreRef`); a `restoringRef` suppresses transient meta writes mid-restore so
  the cleared-then-restored `overrides` can't briefly overwrite the saved copy.
  A **"↺ Restored… / Start fresh"** banner clears the cache + resets state.
- **Not yet persisted:** the Manual-tab textarea, and transpose (lives as local
  `semis` in `ChartPanel`; lift it in Wave 2 #6 view-decoupling, then persist).

### Headless transpile guard (test infra, 2026-06-20)

`npm test` now also **Babel-transpiles `engine.tsx` and `TabDecoderPro.tsx`** with
the exact presets `index.html` uses (`@babel/standalone`, a TEST-only dep) — so a
syntax/JSX error in the otherwise browser-only UI can't ship green. Plus static
contract guards for the module split (every import is exported, engine stays
React-free / persistence-free) and the persistence rails (feature-detect,
try/catch, localStorage fallback, one-shot restore).

### Parse Web Worker (since 2026-06-20 — Roadmap Wave 1 #2 → #3)

Dense binary parsers (`parseGP345`/`parsePowerTab`) are pure-JS byte loops that
can block the main thread for 100s of ms — noticeable jank on mobile Safari. They
now run **off-thread** in a module Worker that imports the **same** transpiled
engine the UI uses (the loader publishes it at a Blob URL, `window.__TTP_ENGINE_URL__`)
— one engine, no copy, no drift. Lives in `TabDecoderPro.tsx` (browser-only glue;
`engine.tsx` stays pure).

- **RPC:** `_engineRPC(fn, args)` posts `{id, fn, args}` to the worker, which does
  `E[fn](...args)` and posts the result back. `parseScoreOffThread(bytes, …)` is
  the entry the upload/decode/restore sites call. The returned score is
  structured-cloneable (plain fields + `_xml` string / `_gpbuf`/`_gpxbuf`/`_ptbbuf`
  Uint8Array — verified no DOM nodes / functions leak onto it).
- **HONEST LIMIT — only DOMParser-free formats run in the worker.** `DOMParser` is
  **window-only** (absent in Workers), so the XML paths (MusicXML, GP6/7/8 gpif)
  stay main-thread; routing (`_workerableBytes`) sends only **GP3/4/5**
  (`FICHIER GUITAR PRO`) and **Power Tab** (`ptab`) off-thread. The browser's native
  XML parser is fast C++, so the main-thread XML paths aren't the jank source. A
  future option is a tiny worker-side XML shim to cover gpif too.
- **PROGRESSIVE ENHANCEMENT:** every off-thread call **falls back to the identical
  main-thread engine call** if the worker is missing/errors, so correctness NEVER
  depends on the worker — it is pure offloading. This RPC infra is also the home
  for the Wave 3 ONNX classifier. Browser-only — smoke-test on hardware. `npm test`
  statically guards the rails (loader publishes the URL; module worker; routing
  gated to binary formats; main-thread fallback present).
- **Not yet off-thread:** `_reparseScore` (♯♭ / part-switch) stays synchronous on
  the main thread to preserve the functional-`setState` updater pattern; route it
  through the worker in a follow-on once view-decoupling (Wave 2 #6) lifts that state.

-----

## Invariant 1 — Chord masks are DERIVED, never hardcoded

Every chord quality is defined by an **interval array**, and its 12-bit
pitch-class bitmask is computed by `makeMask([0,4,7,10])`. Do **not** write
binary literals for chord masks.

Why this is a rule, not a preference: the original spec hardcoded literals that
disagreed with their own interval comments. It labelled `0b000010010101` as
“0,4,7,10” but that value actually decodes to `{0,2,4,7}`. Dom7, m7, maj7 and
sus4 were all wrong. Deriving from intervals makes the interval array the single
source of truth and makes that class of bug impossible.

`QUALITIES` is the chord DB. Each entry: `{ name, suffix, intervals, rank, mask }`
where `mask` is auto-filled via `.map(q => ({...q, mask: makeMask(q.intervals)}))`.

**Expanding `QUALITIES` is additive but touches recognition OUTPUT — the validated
corpus is the guardrail.** The triads/7ths/sus/6 set was extended (2026-06-20) with
the common jazz qualities **`add9 · m(maj7) · 6/9 · 9 · m9 · maj9 · 7♭9 · 7♯9`**, each
at a **high `rank`** (uncommon → never wins a ranking *tie* over a plainer chord; it
only wins when it fits genuinely MORE of the voicing, since `score = inter − 0.8·extra
− 1.2·missing`). The rule for any future addition: **every existing test progression
must stay byte-identical** (Blue Sky/Peg/Anthropology/Yardbird/… all did) AND add a
positive test for the new quality's canonical voicing + a guard that the plainer chord
isn't over-labelled. Note an enharmonic gotcha the tests encode: a major-6 voicing
`{C,E,G,A}` is the same pitch-set as `Am7` and `m7` (rank 3) out-ranks `6` (rank 9), so
it reads as **`Am7/C`** — long-standing, not a bug. **`m11` added 2026-10-25** (`[0,3,5,7,10]`,
the 9th omitted — the "So What" voicing; rank 23, the highest): diffed across all 78 GP/PTB files
in the repo, **0 of 100,179 oracle chord names changed** (it never wins a tie there — `E6/9/C#`
stays the oracle's name); it only wins through a chord vocabulary (see "Chord vocabulary").

## Invariant 2 — String mapping is POSITIONAL, never by label

Tab string indices run **0 = lowest-pitched string** (low E) through
**5 = highest** (high e), matching the tuning arrays in `TUNINGS`.

- **Manual parser**: maps the *top text line* to the highest string by row
  position, NOT by the letter at the start of the line. This is deliberate:
  Drop-D tabs label the bottom row “D”, and letter-mapping would collide with
  the high-E “e” row. Position is unambiguous; letters are not.
- **PDF parser**: assigns each fret digit to a string by its y-coordinate
  within the staff: `stringFromTop = round((y - topY) / spacing)`, then
  `engineIndex = 5 - stringFromTop`. Muted strings simply have no digit at that
  x — the positional approach handles that for free (do not infer strings by
  counting digits; chords legitimately have 4, 5, or 6 notes).

## Invariant 3 — Ranking score ≠ displayed confidence

Two different numbers, on purpose:

- **Ranking** (which chord wins): `score = inter − 0.8·extra − 1.2·missing`.
  Asymmetric weights from the spec — a missing chord tone is penalised harder
  than an extra one. Used only to sort candidates. Ties broken by `rank`
  (lower = more common chord; prefer the common interpretation).
- **Confidence** (shown to the user): Jaccard ratio
  `inter / (inter + extra + missing)`, bounded 0–1. This is the interpretable
  number. Example: Cmaj7 voiced with no 5th reads as 75% confidence “missing 1”
  — correct and informative. Do not display the raw ranking score as confidence;
  it isn’t bounded and reads as nonsense to a user.

## Invariant 4 — Slash detection

`isSlash = (winning root pc) !== (bass pc)`, where bass = pitch class of the
lowest-MIDI note in the voicing (before octave-folding). C/E, D/F# etc. depend
on this. Don’t fold the bass into the chroma set before grabbing it.

## Invariant 5 — Single-note blocks: bare name in the symbol, flag for the UI

A one-pitch-class block (a single note, not a chord) recognises as `{ single:true }`
and `symbolOf` returns the **bare note name** (`"E"`), NOT `"E (single)"`. The
single-note fact rides on the `result.single` **flag** only — the readout panel reads
it to suppress chord-quality details (`best = !result.single ? … : null`).

Why this is a rule: the `" (single)"` text was once baked into the symbol *string*, so
it flowed verbatim into **`e.symbol`** and out through **every** exporter
(`scoreToABC`/`scoreToMusicXML`/`scoreToCSMPN`) and the chart label as spurious noise —
e.g. ABC `"E (single)"[E,,]/2`. It is engine-generated, never a PDF token, so a
filter in `extractTokens` (a prior attempt) could never catch it. Fixing it at the
single source (`symbolOf`) cleans every consumer at once; do **not** re-introduce the
suffix into the string. Guarded by a `npm test` regression (single MIDI → `"E"`; no
`(single)` in any export; Blue Sky symbols unchanged).

-----

## Path A — PDF geometry assumptions (READ before editing the parser)

Path A targets **digital, text-layer tab PDFs**, specifically alphaTab output
(what chord-sheet-maker-pro exports). It was designed and validated against the
real coordinate dump of `Blue_Sky_-_The_Allman_Brothers_Band.pdf`.

Layout facts the parser relies on (verified, A3-scale alphaTab render):

- Fret numbers are real text (`ArialMT`), extractable with positions. **Not** a
  raster scan.
- PDF.js may also surface alphaTab text-layer artifacts such as `(single)`;
  `extractTokens` discards exact `(single)` tokens before integer extraction so
  they cannot be clustered into PDF-derived chord labels.
- Within a staff system the 6 string lines are **evenly spaced in y** (~6.9pt
  on the validation file). Top line = high e.
- Chords are **columns at distinct x** (~41pt apart on that file).
- Muted strings leave a gap (no token) — expected.
- Measure numbers sit on their **own row above each staff**, not on a string
  line. They are separated from the string body by a larger y-gap.

**All thresholds are derived RELATIVE to an estimated string spacing**
(`estimateSpacing`), so the parser is scale-invariant across different export
sizes. The relative factors (`lineGap = spacing·0.5`, `sysGap = spacing·2.2`,
`colGap = spacing·1.3`, `pad = spacing·0.7`) were tuned on real data — if you
change them, re-validate.

Pipeline (`buildChart`):

1. Extract integer text tokens with `(x, top-down y)`.
   (PDF.js gives y-up; we convert via `viewport.height − transform[5]`.)
1. Cluster y → string lines; group lines → staff systems (a run of **≥3 lines** —
   sparse melodic systems may only touch 3 strings; header/measure rows are single
   lines in their own group, so they don't slip through).
1. Per system, assign each note to a string (Invariant 2).
1. Cluster x → chord columns; map each column to a measure via the nearest
   measure-number row above. Spike-removal drops stray tokens (e.g. a tempo
   “100”) that aren’t real measure numbers.
1. Recognise each column (standard tuning assumed); collapse **consecutive
   identical symbols** within a bar → one-chord-per-bar where harmony is static.

Assumptions to keep in mind: **standard tuning** is assumed in PDF mode (alphaTab
tab carries no tuning we read yet — adding tuning detection is a clean future
task). One chord per bar unless the harmony changes mid-bar, in which case the
bar shows the sequence (e.g. `E A`).

### estimateSpacing — mode-of-gaps, scale-invariant (2026-07-31 fix)

**Two real-file bugs, one root cause.** A user's **Van Morrison – Wild Night** PDF read
"No tab measures detected · 0 bars · 0 systems" (it clearly has tab), and a **Confirmation
(UG Pro / Parker)** PDF rendered garbage in the wrong key (`E · Bm/D · B · Bm7/A · F# · D`,
"key Em" — should be F major: `F | Dm7 G7 | Cm7 F7 | Bb7 | …`). Both are 4× Guitar-Pro /
alphaTab exports (page 4209×2976pt) where the **true string-line spacing is ~37.5pt**.

The old `estimateSpacing` took the *median of the smaller half of gaps, capped `<20pt`*.
That cap is an absolute assumption that breaks at scale: Wild Night has **no** gap under
20pt → it fell back to `7` → every threshold ~10× too small → 0 systems. Confirmation had
a few sub-pixel/text-baseline noise gaps (0.6, 3.5) → the smaller-half median chased them
down to `~3.5` → mis-clustering → wrong chords/key.

**Fix:** `estimateSpacing` now returns the **modal gap** — cluster near-equal gaps (within
12%) and take the biggest cluster's median. A staff repeats its line spacing 5×(systems)
times, so it *dominates* the histogram; noise gaps and the large system/page gaps are rare.
Verified on the real files: the modal gap is **37.5 in both** (Wild ×12, Confirmation ×20).
After the fix: Wild Night → **78 bars** detected; Confirmation → the correct **F-major
changes** (`F | Dm7 G7 | Cm7 F7 | Bb7 | Am7 D7 | Gm7 C7 | F | Fmaj7 …`). It is **scale-
invariant** — recovers ~7pt on a 1× export (Blue Sky unchanged, 165 bars) and ~37.5pt at
4×. Guarded by three `npm test` assertions (1× / 4× / 4×-with-noise → the right spacing).

**Still partial (documented honest limits, not this bug):** a dense fingerstyle transcription
like Wild Night yields many chords per bar (Path A names what is *written*, per-bar); and
Confirmation captures ~17 of its systems (sparse/`high-e`-silent systems still hit the string-
anchoring limit below). The *recognition scale* — the reported defect — is now correct.

### Known limit — string anchoring fails when a system never plays the high e

`topY` (the high-e line) is anchored to the **highest digit row** in a system.
That is correct *only when the system actually plays the high-e string*. When a
sparse system leaves the top string(s) silent, `topY` latches onto a lower
string and **every note shifts up by one (or more) strings**, so the chords for
that system come out wrong.

This was investigated exhaustively against the **Kid Charlemagne** Rhythm-Guitar
PDF (2026-06-10 session). Ground truth, read off a high-zoom render of the staff:
bars 26–32 (a system that doesn't play the high e) should be **C7** (`{B♭,E,C}`,
the dominant) but the parser emits **Fm7** — off by exactly one string. It is a
real bug, but it is **not reliably auto-fixable from the PDF layers**, and here is
the concrete proof so nobody re-derives it: the first system (bars 1–7, *correctly*
anchored, shift 0) and the bars 26–32 system (shift 1) have **near-identical
geometric signatures** — notation→digit offsets of 52.6pt vs 53.3pt. Any rule that
shifts the second would also shift the first, turning *correct* chords wrong. The
system-pitch grid has ±5pt residuals (enough to spuriously flip a string), the
notation→tab offset is not constant across systems, and the actual TAB staff
lines (filled rects via `getOperatorList`) extract inconsistently (drawn per
measure, top lines often dropped). The only signal that disambiguates sys0 from
sys5 is **visually counting the rendered staff lines = OMR = Path B (out of
scope)**. Do not bolt an anchor-guesser onto this parser — it risks regressing the
validated Blue Sky output for no reliable gain. The honest fixes are **MusicXML
import** (exact `<string>`/`<staff-tuning>`, no geometry) or in-app **Edit**.

**THE FIX IS MANUAL (shipped 2026-08-02, Roadmap Wave 2 #7).** `buildChart(tokens,
{ systemShifts })` takes a per-system correction keyed by GLOBAL system index; the value
is added to the engine string index (0 = low E … 5 = high e), so **−1 moves that system's
notes toward the bass**. Absent/0 is a strict no-op (Blue Sky is byte-identical with no
opts, `{}`, and explicit zeros). `buildChart` also now returns `systems: [{ index, page,
shift, measures, firstMeasure, lastMeasure }]` so the UI can label a control with the bars
the player can actually find on the page (`StringShiftPanel` in TabDecoderPro.tsx —
"⌥ Fix string alignment"; shifts persist in the session meta and re-apply on restore).

**Validated against real ground truth, which is why this is trustworthy:** the Kid
Charlemagne PDF reads bars 27–28 as `Fm7`; the `.gp3` says `C7`; shift −1 on that one
system recovers `C7`/`C7` exactly, and bar 26 recovers its real `Ebdim/A G Fdim/B Bb`.

**Per-system, not global, is load-bearing** — the measurement proves it: system 5
(bars 26–28) is mis-anchored, but system 6 (bars 29–32) is ALREADY CORRECT at shift 0
(`Am/C`, `Em/B`, `D7sus4/A` all match the `.gp3`) and shift −1 breaks it. A global shift
would trade one broken system for another. (Note this also refines the old "bars 26–32"
claim above: only 26–28 are actually mis-anchored.) Guarded by tests that fail if the
shift is ignored OR made global.

Related: the captured chords for a sparse rhythm-guitar part are inherently
*partial* (e.g. a 3-string strum `5,5,5` on e/B/G reads as `Am/C`) — that is
faithful to what's notated, not a bug. And measures where the part rests carry no
fret tokens, so they are correctly omitted from the chart (the chart shows only
bars where this one instrument plays — it is **not** a full-song chord chart).

## Score model — chords placed on beats (`buildScore`)

`buildChart` is geometry (where chords are on the page). `buildScore(chart,
useSharp)` turns that into a **lead-sheet-shaped score**: per bar, a list of
`{ symbol, beat, durBeats, frets }` events. This is what the in-app **Chart**
view (lead sheet) renders, and the foundation for any future export
(MusicXML / ABC / ChordPro).

How beats are derived (the keystone that makes "place chords over a measure"
work): `buildChart` now also records each bar's **horizontal extent**
(`startX` = its measure-number mark x, `endX` = next mark's x, last bar → system
right edge). `buildScore` collapses consecutive identical symbols to onsets,
then quantises each onset: `beat = round((x − startX) / (endX − startX) ·
beatsPerBar)`. **Invariants:** the bar's first chord is the downbeat (beat 0);
beats are forced strictly increasing so two chords never collide; durations fill
to the next onset and **sum to `beatsPerBar`**. `beatsPerBar` is **4 (4/4
assumed)** — time-signature detection from the PDF is the clean next task, same
flavour as tuning detection. The `startX`/`endX` fields are purely additive; the
existing per-bar recognition path is unchanged.

The PDF panel has a **Chart / Grid / Tab** toggle: *Chart* is the lead sheet (chords on
their beat, barlines, tap a chord to inspect its voicing); *Grid* is the original
compact one-symbol-per-bar card grid; *Tab* (2026-10-24) draws and plays the AlphaTex tab
(see "Tab viewer"). All feed the same engine.

## Path C — MusicXML import (`parseMusicXML`)

**Why this exists / the time-signature story.** PDF time-signature auto-detection
is *not possible* from the alphaTab text layer: the meter (and clef) glyphs are
in a music-notation font whose characters have **no Unicode mapping**, so
`getTextContent()` returns them as empty strings — only the fret/measure digits
are real text. (Verified on the Blue Sky PDF: meter font `g_d0_f4`, ~1677 glyphs,
all empty `.str`.) Reading meter would require OMR on glyph shapes = Path B. The
honest fix is to ingest a format that *states* the meter: **MusicXML**.

`parseMusicXML(xml, useSharp)` reads `<time>` (meter), `<staff-tuning>` (tuning)
and every note's `<duration>`/`<pitch>`/`<string>`+`<fret>` — so **meter, tuning
and beat placement are EXACT**; only the chord *symbol* is inferred, by running
each onset's simultaneous MIDI pitches through the same engine
(`symbolForMidis`). Guitar Pro files aren't parsed natively (binary/zip → would
need alphaTab, a dep we don't take); instead users export GP → MusicXML.

Key parser facts (don't regress):
- Uses the browser's built-in **`DOMParser`** → zero new app deps. Iterate
  `measure.childNodes` **in document order** (not `getElementsByTagName` per tag)
  so note/`<backup>`/`<forward>` timing interleaves correctly.
- Onset model: a note advances `cursor` by its `<duration>`; a `<chord/>` note
  shares the previous note's onset and does **not** advance. `divisions` is
  divisions-per-quarter; `beat = round(onset / (divisions·4/beatType))`.
- MIDI from `<pitch>`: `(octave+1)·12 + step + alter` (E2 = 40, matches `TUNINGS`).
  Fret-only fallback: `<string>` numbering is **1 = highest string** (engIdx =
  `6 − string`), whereas `<staff-tuning line>` is **1 = bottom = lowest string**
  (engIdx = `line − 1`). Two different conventions on purpose — both map to the
  engine's 0 = low E.
- Output is the **same score shape** as `buildScore`
  (`{ timeSig, bars:[{ number, timeSig, events:[{symbol,beat,durBeats,midis,frets}] }] }`),
  but with **per-bar `timeSig`** so a mid-tune meter change renders correctly.
- **Multi-part**: `parseMusicXML(xml, useSharp, partIndex)` reads instrument names
  from `<part-list>` and charts the chosen `<part>` (default 0), returning
  `parts:[{index,id,name}]` + `partIndex`. The XML panel shows a **part picker**
  when `parts.length > 1`; tempo is global (whole-doc), so it's part-independent.

## Path D — Guitar Pro 7/8 import (`parseGP` / `parseGPIF` / `gpUnzip`)

**Why native, and only `.gp`.** A `.gp` (Guitar Pro 7/8) file is a plain **ZIP**
whose `Content/score.gpif` is **XML** — so it parses with **zero new deps**: the
ZIP is inflated by the platform-native `DecompressionStream('deflate-raw')`
(present in the browser *and* Node ≥18, so the headless test runs the exact same
`gpUnzip`), and the XML is read with the same `DOMParser` Path C uses. Older
formats are deliberately **not** parsed here — GP3/4/5 are monolithic binary
(`…FICHIER GUITAR PRO v3/4/5`), GPX (GP6) is a `BCFZ` binary filesystem, and
Power Tab `.ptb` is its own binary — all would need a binary reader or a
dependency (alphaTab). The honest route for those stays **open in TuxGuitar /
MuseScore → export MusicXML** (Path C). The MusicXML/GP upload panel accepts
`.gp` alongside `.xml`/`.musicxml`; `onXml` branches on the extension.

**gpif is a flat id-graph, not nested like MusicXML.** The traversal is
`MasterBar.Bars[trackIndex]` → `Bar.Voices` → `Voice.Beats` → `Beat`
(`{ Rhythm ref, Notes ids }`) → `Note`. `parseGPIF` builds id→element maps
(`_gpById`) for Bar/Voice/Beat/Note/Rhythm and resolves the refs. Key facts:
- A `<Note>` carries a **direct `<Property name="Midi"><Number>`** — so MIDI goes
  straight into `symbolForMidis`, no pitch math (a `ConcertPitch` fallback
  exists). `<String>`/`<Fret>` are also read for the readout: **gpif `String` is
  0-indexed from the low E**, so `eng = String` directly and the **tuning
  `<Pitches>` list is low→high** (no reverse) — verified: String 1 + fret 7 =
  A2+7 = MIDI 52, and the test asserts `fret + standardOpen === midi` for every
  fretted note in Blue Sky.
- Duration comes from the referenced `<Rhythm>` (`NoteValue` Whole…128th, ×1.5/
  ×1.75 per `AugmentationDot count`, × `den/num` per `PrimaryTuplet`), accumulated
  per voice from 0; **all voices in a bar are merged** onto shared onsets (like
  the MusicXML backup/forward handling) so chord voicings across voices combine.
- Per-bar `<Time>` gives **exact meter** (Blue Sky opens **2/4**); tempo is the
  first `<Automation><Type>Tempo</Type>` `Value`; tracks → the **part picker**.
- Output is the **same score shape** as `parseMusicXML` (`source:"gp"`), so the
  chart, exporters, transpose, key analysis, playback and the ♯/♭ re-spell /
  part-switch (`_reparseScore` branches on `score.source`) are all shared.

**Validation** (`npm test`, fixture `blue-sky.gp`): `parseGP` reconstructs the
**same Blue Sky ground truth as the PDF path** straight from the `.gp` — 3 tracks,
165 bars, Standard tuning, tempo 100, bar-1 meter 2/4, the rhythm-guitar track
(#1) verse `E A A E E A A E`, the bar-26 bridge turn `B C#m`, and every fret
reconstructing its MIDI through standard tuning. This is the cleanest cross-check
in the repo: two independent importers (geometry vs. exact file) agree.

## Path E — Guitar Pro 3/4/5 legacy BINARY import (`parseGP345`)

Unlike GP7/8 (Path D = ZIP of XML), **GP3/4/5 are monolithic little-endian
binary**. `parseGP345` is a faithful, **zero-dependency** port of the documented
read order (cross-checked against **PyGuitarPro**, a dev-time oracle only — never
shipped). The hard rule: **every block must be fully consumed to stay aligned**,
even effects/chord-diagrams/mix-tables we don't keep — a single wrong skip
cascades. We keep only each beat's duration and its notes (string+fret → MIDI via
the track tuning), then emit the SAME `source:"gp"` score shape, so chart/export/
transpose/playback/part-switch are shared (the `_reparseScore` helper re-runs
`parseGP345` from a stored `_gpbuf` for the ♯/♭ + part re-parse).

Format facts that bite (all verified against the corpus):
- Read primitives mirror PyGuitarPro's `iobase`: `byteSizeString(n)` = 1 size byte
  then **n** bytes (slice to size); `intByteSizeString` = int count then
  `byteSizeString(count-1)`; version = `byteSizeString(30)`. Strings decode as
  latin1 (names don't affect recognition).
- Song header order: 8 info strings + notice lines, triplet-feel bool, **(GP4+
  only) lyrics** (trackChoice + 5×(int + intString)), tempo, key, **(GP4+) octave
  byte**, 64 MIDI channels (`int instrument + 6 bytes + 2 blank` = 12 each),
  measureCount, trackCount.
- Measure header flags: `0x01/0x02` num/den (else inherit previous — this is how
  meter carries), `0x08` repeat-close byte, `0x10` alt-ending byte, `0x20` marker
  (intByteString + 4-byte colour), `0x40` key-sig 2 bytes.
- Track: flags, `byteSizeString(40)` name, stringCount int, **7** tuning ints
  (first stringCount used, stored **high→low** so `tuning[string-1]` is the open
  pitch, `string 1 = high e`), port, 2 channel ints, fretCount, capo, 4-byte colour.
- Measures are **measure-major then track**; GP3/4 have **one voice** per measure
  (GP5 has two). Beat: flags, optional status byte (`0x40`; 0=empty/2=rest),
  duration (`1<<(i8+2)` → value, `0x01` dotted, `0x20` tuplet int), then chord/
  text/beatEffects/mixTable blocks, then a string-mask byte and a note per set bit
  (`1<<(7-stringNumber)`).
- Note: flags, `0x20` type byte **then later** `0x20` fret byte (both under the
  same flag, read in order), `0x01` 2 bytes, `0x10` dynamic, `0x80` 2 fingering
  bytes, `0x08` note-effects. **Tie** (type 2) → reuse that string's previous fret
  (`state.lastFret`); **dead** (type 3) → no pitch (dropped, like a muted strum).
- Version deltas: GP4 uses 2 effect-flag bytes (vs GP3's 1), a different
  new-chord layout (`u8` roots, 7 frets, 5-barre arrays, 7 fingerings + show),
  a mix-table all-tracks flags byte, and slide/harmonic/trill/tremolo-pick
  note-effects. `_gpReadBeatEffects`/`_gpReadNoteEffects`/`_gpReadChord`/
  `_gpReadMixTableChange` branch on `v`.

**GP5** has its own reader (`parseGP5`) because the container differs materially:
an RSE master effect, page-setup block, 19 jump directions, much wider track
records (RSE instrument, EQ, clef transpose) and **two voices per measure** with a
trailing line-break byte. `gt500` (= v5.10) gates the extra RSE/EQ/hide-tempo/
effect-name fields. Gotchas that cost real debugging: a **blank byte after *all*
tracks** (`skip(1)` v5.10 / `skip(2)` v5.00), and the **final measure's line-break
byte is often absent** — PyGuitarPro reads it with `default=0`, so we read it only
when `pos < length`. GP5 beats reuse the GP4 chord/beat-effect helpers but have
their own note reader (a duration-percent `f64` under `0x01`, an always-present
second flags byte) and a trailing `int16` beat-display flags word.

The dispatcher `parseGuitarProOrXML` routes by file head (`PK`→GP7/8,
`BCFZ`/`BCFS`→GP6 `.gpx`, `FICHIER GUITAR PRO`→GP3/4/5, else MusicXML). Power Tab
still routes through MuseScore/TuxGuitar → MusicXML.

**Validation** (`npm test`): `parseGP345` reproduces the **Blue Sky gp3** verse
`E A A E E A A E`, decodes **Kid Charlemagne**'s Rhythm-Guitar bars 27–28 to the
correct **`C7`** (the very bars the PDF path mis-anchored to `Fm7` — three
importers now agree on the geometry-defeating case), reads **Peg.gp4**'s jazz
changes `Gmaj7 | F#7 | Fmaj7 | E7 | Ebmaj7`, and decodes **GP5** both ways:
**Anthropology** (v5.00) `Chords` track → `Gm7/Bb G7 | Cm7 F7 | …` rhythm changes
and **Au Privave** (v5.10). A dev-time PyGuitarPro cross-check matched **2445/2446
measures** across the GP3/4 files and **4806/4806** across six GP5 files (v5.00 and
v5.10, single- and multi-track) — the lone GP3/4 diff is one passing tone in a
bebop bar, not a byte-alignment error (alignment survives past it).

## Path F — Guitar Pro 6 (`.gpx`) import (`parseGPX`)

A `.gpx` is **GP6's container**: a `BCFZ`-compressed (or raw `BCFS`) **sector
filesystem** whose `Content/score.gpif` is the **same GPIF XML GP7/8 use** — so
once unpacked, **`parseGPIF` does the rest** and the whole chart/export/transpose/
playback/part-picker stack is shared. Zero deps: a bit-reader + the documented
BCFZ LZ scheme + the 0x1000-sector filesystem, ported from alphaTab's
`GpxFileSystem` (`_gpxBitReader`/`_gpxDecompress`/`_gpxReadFS`/`parseGPX`, re-parse
from a stored `_gpxbuf`). Decompress facts: a 1-bit flag selects back-reference
(`readBits(4)` word size, then `readBitsReversed` offset+size, copy `min(offset,
size)` from the end) vs raw (`readBitsReversed(2)` count of literal bytes); bits
are **MSB-first per byte**. The inner `BCFS` header is skipped, sector 0 is the
empty pad, file entries (type `2`) carry a 127-byte name, a size at `+0x8c`, and a
zero-terminated list of absolute sector indices at `+0x94`.

**GP6 note encodings differ from GP7/8**, so `parseGPIF` gained two fallbacks
(additive, harmless to GP7/8): GP6 tab notes carry **only `String`+`Fret`** (no
`<Midi>`), resolved via `tuning[String] + Fret` (String 0 = low E, verified by The
Weight reading clean A-major chords); and GP6 **piano/concert parts** encode pitch
as `Tone(<Step> = chromatic 0–11)` + `Octave(<Number>)` → `octave·12 + step`.

**Validation** (`npm test`): PyGuitarPro **cannot read GPX**, so correctness rests
on the decompressor producing a coherent score (a single bit error in the LZ
back-references cascades into garbage). `parseGPX` decodes **Yardbird Suite**'s
`simple chords` track to `Em7 | Am6/F# Ebaug/B | Em7 | C#aug/A | Dm7 | …`, **The
Weight** to its key-of-A guitar chords (`C#m`/`F#m` in bar 1, via String+Fret), and
**My Favorite Things**' McCoy-Tyner piano part to 48 populated bars (via the
Tone+Octave encoding) — across 5 diverse `.gpx` files (32–736 KB gpif).

## Path G — Power Tab (`.ptb`) import (`parsePowerTab`)

Power Tab Editor's `.ptb` is an **MFC-`CArchive`-style binary serialization**
(Brad Larsen's format) — a different lineage from Guitar Pro. `parsePowerTab` is a
faithful, **zero-dependency** port of the documented `Deserialize` order from the
open-source **powertabeditor** repo (`source/formats/powertab_old/powertabdocument`,
fetched at dev time — never shipped). Nothing is length-prefixed, so the MFC object
layer (`_ptbReader.classInfo`: `0xFFFF`=new class → schema+name; `0x8000` bit =
seen class; else object back-ref) must consume **every** object exactly — even
effects/diagrams/dynamics we discard — or the cursor desyncs. **Clean EOF across
the corpus is the validation** (no PyGuitarPro-style oracle exists; reaching the
file end with zero leftover bytes is the alignment proof — verified on 395/400
random files from a 3056-`.ptb` archive; the 5 misses are corrupt all-zero headers
the parser rejects cleanly).

Layout facts (all from the powertabdocument sources):
- All little-endian. **MFC string** = 1 length byte (`0xFF`→`u16`→`u32` escalation)
  then the chars. **ReadCount** = `u16` (`0xFFFF`→`u32`). **ReadVector** = count +
  per-item `classInfo` + `Deserialize`. **ReadSmallVector** = `u8` count + count·
  `sizeof(elem)` raw bytes (note/position complex-symbol arrays are 4-byte elems).
- File = header → **Guitar Score** + **Bass Score** (each: guitars, chord diagrams,
  floating text, guitar-ins, tempo markers, dynamics, alt endings, **systems**) →
  3 document fonts → spacing/fade. We expose both scores' guitars as the **part
  picker**; `_reparseScore` re-runs `parsePowerTab` from a stored `_ptbbuf`.
- **Note** packs string+fret in ONE byte: **top 3 bits = string (0 = high E),
  bottom 5 = fret**; tuning's `noteArray` is high→low, so `midi = tuning[string] +
  fret` and the engine index is `(stringCount-1) - string`. **Position** duration =
  `(m_data >> 24)` (1=whole…64=64th) with dotted/double-dotted in the low bits.
- A **System** is a staff line holding several measures delimited by **barlines**
  (`startBar` at position 0 + a barline vector); we segment positions by barline
  position into measures. **Time signature** lives on each barline's `m_data`:
  common=4/4, cut=2/2, else `beats=((d>>27)&0x1f)+1`, `beatType=1<<((d>>24)&7)`,
  shown when `d&0x100000` (we inherit the last shown meter otherwise). Tempo is the
  low word of the first tempo marker's `SystemSymbol` data.
- Targets the ubiquitous **v1.7 (=4)** files; the modern object path also covers
  **v1.5 (=3)**. v1.0/1.0.2 (pre-release, effectively nonexistent) use older
  system/barline/chord-name layouts and aren't handled. The dispatcher routes a
  `ptab` file head → `parsePowerTab`; the upload panel accepts `.ptb`.

**Validation** (`npm test`, fixtures `tune.ptb` + `house-of-the-rising-sun.ptb`):
the open-string file reconstructs `E B G D A E` (proves string+fret+tuning), and
**House of the Rising Sun** parses to the recognizable **6/8** Am arpeggio
(`A E A C E C G`) with its Am/C/D/F changes across the opening bars (proves the
barline→measure segmentation and meter).

### iOS upload note (don't re-add an `accept` filter)

The MusicXML/GP/Power Tab `<input type=file>` has **no `accept` attribute on
purpose**. iOS maps `accept` extensions to UTIs, and `.gp/.gpx/.gp3/.gp4/.gp5/.ptb`
have no registered UTI, so iOS **greys them out** (unselectable). Format detection
is by magic bytes in `parseGuitarProOrXML` (`PK`→GP7/8, `BCFZ`/`BCFS`→GP6,
`FICHIER GUITAR PRO`→GP3/4/5, `ptab`→Power Tab, else MusicXML), so the extension
filter is unnecessary — and adding one back breaks Guitar Pro upload on iPhone/iPad.

## Shared ChartPanel — editing, transpose, export

Both chart modes feed one `ChartPanel`. Anything that reads/writes a score does so
through the shared shape, so these work identically for Path A and Path C:

**View-layer decoupling (since 2026-06-20 — Roadmap Wave 2 #6).** `ChartPanel` is the
**controller** — it owns all state (`view`/`semis`/`simplify`/`arrange`/`exp`/playback
…), the score-transform memo chain (`simp → base → tscore`), and the export/playback/
handoff handlers. Its *render* is four **pure presentational sub-views** that take props
and return JSX (no engine internals, no own persistent state): **`MelodicNudge`** (the
amber simplify hint), **`LeadSheetView`** (`view==="chart"` — chords on the beat + inline
Edit; takes `musicKey` so the name doesn't clash with React list keys), **`GridView`**
(the compact one-symbol-per-bar cards), and **`ExportPanel`** (the export text / MIDI-byte
summary + copy/download). This is a **pure refactor** (behavior identical; guarded by the
transpile + contract tests) whose point is that the next views (Audio/Practice, Wave 3)
are just **more siblings switched on `view`** — they plug into this seam instead of
bloating the monolith. Lifting `semis`/transpose state out to the parent for persistence
+ off-thread re-parse stays a follow-on (it's the "then persist" half of the roadmap).
- **Simplify** (`simplifyScore(score, useSharp)`): opt-in "1 chord/bar" mode for
  dense transcriptions (melody + harmony), where the per-onset chart is noise. It
  weights each pitch class by the total duration it sounds, keeps the strong ones
  (drops passing tones), takes the bass from the **structural** tones (so a brief
  low melody note can't fake a slash), and runs that chroma through the engine →
  one chord per bar. **AUTO-ENABLED for a melodic chart** (see below), OFF for block
  harmony (Blue Sky / clean charts stay per-onset). Honest
  limits: **rootless** / heavily-altered jazz voicings (e.g. Steely Dan) won't always
  match a lead sheet — Edit + Transpose cover the gaps, and MusicXML import is the
  high-fidelity route. (The common extensions `7♭9`/`7♯9`/`9`/`m9`/`maj9`/`add9`/`6/9`/
  `m(maj7)` ARE now modelled in `QUALITIES` — see Invariant 1.)
  - **Melodic detection + auto-Simplify** (`isMelodicScore`/`melodicFraction` in
    `engine.tsx`, the shared pure test; `melodic` memo in `ChartPanel`): a chart is
    "melodic" when **≥50%** of its events are single-note (`midis.length === 1`, over
    **≥4** events) — an arpeggiated part, a lead line, or a single-note PDF/tab head,
    not block harmony. Such a chart would otherwise export "quartered" (one chord per
    arpeggio note, e.g. `B_Ab_F#_B …`), so **Simplify is turned ON automatically** (the
    `simplify` state lazy-inits from `isMelodicScore(score)` and re-applies on every
    score change — upload / part switch / decode / restore), with the raw per-onset view
    **one toggle away**. Because export / handoff derive from the `simplify` state
    (`simp → base → tscore`), the CSMPN/CSML/handoff a melodic chart sends is the clean
    fakebook. When the user manually toggles Simplify **off** on a melodic chart the
    amber **Turn on Simplify** nudge (gated on `melodic && !simplify`) reappears to offer
    it back. Validated (`npm test`): Blue Sky's block chart reads < 50% single → not
    melodic (Simplify stays off); an all-single-note (arpeggiated) chart reads 100% →
    melodic (auto-on); a 1-event chart is below the `minEvents` gate; a mostly-block
    chart (25% single) is not melodic. No false positives on the validated chord charts.
- **Arrange** (`arrangeScore(score, template)`, Roadmap Wave 2 #8): the inverse of
  Simplify — turns a *harmonic* chart into a rhythmic **arrangement** by stamping a
  comping/strum template across each bar; each hit carries the chord **sounding at
  that position** (so multi-chord bars keep their changes). Pure + deterministic, no
  model — `ARRANGE_TEMPLATES` are fixed per-beat sub-patterns (meter-independent, so
  a 3/4 bar gets 3 hits): **`block`** (keep existing onsets = a clean sustain),
  **`quarters`** (one strum/beat), **`eighths`** (straight eighths),
  **`shuffle`** (swung eighths, long-short, flagged `tuplet:3` so CSMPN/CSML draw the
  triplet bracket), **`sixteenths`** (four/beat) and **`skank`** (reggae/ska off-beat
  — one hit per beat on the "&"). Honest limit: CSMP's `{hybrid}` grid is
  eighth-resolution, so `sixteenths` round-trips *lossily* into the slash-rhythm
  (positions collapse), but the SCORE (qbeat/qdur) is exact so MIDI/ABC/playback render
  all 16ths faithfully. Output is the **same score shape** every parser emits, so it
  flows untouched through the exporters (CSMPN/CSML `{hybrid}` slash-rhythm, MIDI,
  ABC), playback, transpose and key analysis — **zero new plumbing**. Pipeline order
  in `ChartPanel` is **simplify → arrange → transpose** (`simp`/`base`/`tscore`
  memos); the **Arrange…** `<select>` default OFF, unknown template = safe
  passthrough. Validated headlessly (`npm test`): quarters tracks `C C G G` across a
  C·G bar, honours the 3/4 bar (3 hits), eighths = 8 hits, block = the original `C G`,
  shuffle = 8 `tuplet:3` hits emitting `t3` in CSMPN, and the arranged score still
  exports `{hybrid}` + lays 11 timed playback events.
- **Editable chords**: tap-to-relabel in *Edit* mode writes an `overrides` map
  (`"<bar>.<beat>" → symbol`), lifted to the parent so it survives view/transpose
  switches and flows into export. Blank reverts to the detected symbol; edits are
  marked `*`.
- **Transpose** (`transposeScore(score, n, useSharp)`): shifts every event's MIDI
  by `n` and lets the engine **re-name** the chord (spelling follows the ♯/♭
  toggle for free). Frets are dropped (position-specific); readouts fall back to
  the transposed pitches. `n === 0` is a passthrough.
- **Export**: `scoreToChordPro` (grid), `scoreToABC`, and `scoreToMusicXML`. ABC
  emits the actual chord tones as notes **plus** the symbol as a guitar-chord
  annotation, so the output is real, *playable* music (validated by playing it);
  it carries `Q:` tempo, the detected `K:` key, and mid-tune meter via `[M:n/m]`.
  **MusicXML export** writes both a `<harmony>` (chord symbol → MuseScore/Guitar
  Pro show it above the staff) AND the voiced `<note>` pitches, so it re-imports
  as real music *and* **round-trips through `parseMusicXML`** (the notes
  reconstruct the same symbols — that round-trip is a test, incl. the full 165-bar
  Blue Sky score). MusicXML durations and onsets follow `qdur`/`qbeat`, with
  divisions raised for tuplets and `<time-modification>` on tuplet notes; the
  displayed integer `durBeats`/`beat` grid is not accurate enough for this export.
  All exporters honour `overrides` and the current transpose;
  ChordPro/ABC/MusicXML all carry the detected key.
  - **MIDI export** (`scoreToMidi`, Roadmap Wave 2 #9): a 6th exporter — a pure,
    deterministic **Standard MIDI File** (format 0, PPQ 480) returning a
    `Uint8Array`. Same timing model as `scoreEventTimes`/ABC (a "beat" = one
    `1/beatType` note = `4/beatType` quarters; per-bar `timeSig` → time-sig metas;
    tempo from `opts.tempo`). Writes the actual voiced `event.midis` (so the
    caller passes the already-transposed score). Binary, so the export panel
    offers **download only** (no copy) with a byte-count summary. Unit-tested
    headlessly via a minimal SMF walker (note-on count = voiced pitches, C triad
    present, +2 transpose → D triad, deterministic, 480 PPQ, 120 bpm = 500000us).
  - Every export can be **copied** to the clipboard OR **downloaded** as a real
    file from the preview panel (`download()` in `ChartPanel` — per-format
    extension/MIME: `.abc`, `.musicxml` → `application/vnd.recordare.musicxml+xml`,
    `.mid` → `audio/midi`, `.chordpro`, `.csmpn`, `.csml`; filename from the chart
    title via a Blob + anchor).
- **Key + roman numerals** (`analyzeKey`, `analyzeKeyCandidates`, `romanFor`, `keyName`):
  scores all 24 keys by **harmonic FUNCTION** — see "Key detection v2" below for the model
  and the ♭VII defect it fixed — and picks the best; the **key is user-correctable**
  (`KeyPicker` → `parseKeyName`), and the override flows through the same `opts.key`
  every exporter reads. The `I·V·vi` toggle captions each chord with its
  function relative to that key (non-diatonic → absolute symbol); the detected key
  shows in the meta row and flows into export (`K:` line for ABC, `{key:}` for
  ChordPro). Chord class is parsed from the symbol suffix (`_classOf`); minor keys
  accept a major/dominant V (harmonic) and a leading-tone vii°.
- **Playback** (▶ Play, ♩=BPM): in-browser **Web Audio** synth, no deps. Pure
  `scoreEventTimes(score, bpm)` flattens the score into timed chord events in
  **seconds** (a "beat" = one `1/beatType` note → `4/beatType` quarters, same
  conversion as ABC; per-bar timeSig keeps the clock right through meter changes);
  `playScore` schedules triangle-osc voices with a short envelope and lights a
  **playhead** (`onEvent` → highlighted chord). Tempo comes from MusicXML
  (`<sound tempo>` / `<metronome>`), defaulting to **100** (PDF has none). Plays
  the *transposed* score, so what you hear matches what's shown. The scheduler is
  unit-tested; the Web Audio glue itself is browser-only (smoke-test on hardware,
  same category as the PDF.js worker).
- **Reference audio** (🎵 Reference audio / ▶ Play with chart, 2026-06-20): attach a
  real recording (e.g. an isolated-vocal stem) and play it back while the chart's
  **exact** (notated MusicXML/GP or recognised) harmonies **highlight in sync** — the
  "score is ground truth, audio is the reference" idea. Reuses the pure
  `scoreEventTimes(tscore, bpm)` as the beat→seconds map (computed once at play start);
  an rAF loop sets `playKey` to the event active at `ctx.currentTime`, so the existing
  chart highlight follows the recording. Two sync modes: **♩= linear tempo map**, or
  **🎯 Auto-align (DTW)** — see below. Browser-only glue (engine stays pure;
  decode/playback are device-only). Substrate for the personalized vocal-harmony
  training roadmap.
- **DTW auto-sync** (`alignPcmToScore`, 2026-06-20): automatic audio↔score alignment so
  the highlight tracks the recording with **no manual ♩=**, and through tempo drift /
  rubato a linear map can't. Pure + headless-tested: match the audio's chroma sequence
  (`pcmChromaSequence`) against the score's expected chroma (`scoreChromaSequence`, one
  vector per event) via **Dynamic Time Warping** (`_dtw`, cosine distance `_cosDist`) →
  the lowest-cost monotonic path → **sec→event-key segments** the playhead follows. Run
  **off-thread** (`alignPcmToScoreOffThread` via `_engineRPC`, main-thread fallback); the
  UI downsamples the attached audio to 16 kHz for it. Validated (`npm test`): identical
  seqs → zero-cost diagonal, a time-stretched copy aligns end-to-end, and synthesized
  audio played with UNEVEN timing (C 1.0s / G 0.4s / Am 1.4s) maps each region to the
  right chart event. Only the PCM decode is device-only. This is also the labeling step
  for the future on-device personalized-harmony training (aligned audio→notated pairs).
  - **Energy gate (2026-07-05):** a real recording has a silent lead-in / trailing silence
    (count-in, room tone, applause). `pcmToChroma` normalises EVERY frame to unit max, so
    silence becomes a full-magnitude NOISE chroma — and DTW's fixed endpoints (frame 0 →
    event 0, frame N → event M) would force that silence onto the FIRST/LAST chord and
    shift the whole alignment. So `alignPcmToScore` now gates on **RMS energy** (same idea
    the sibling `transcribeChords` already used): `pcmChromaSequence` carries each frame's
    `energy`; the aligner **trims** leading/trailing silence before DTW so the endpoints
    anchor to real music, and nulls any interior silent frame (a mid-song pause → rest →
    no highlight; it also passes a **zero vector** into the DTW so it can't drag the warp
    toward a wrong chord). Silent regions become **null-key segments** (highlight cleared).
    `energyGate` defaults to `0.08·maxEnergy`. Guarded by a `npm test` regression: a synth
    take with a **0.6 s silent lead-in** maps the lead-in to `null` and still resolves C/Am
    to the right events once the music starts.
  - **Accuracy + confidence (2026-07-05):** three additive upgrades so the warp matches real
    recordings better and stays honest. **`alignPcmToScore` now returns `{ segments, confidence }`**
    (was a bare segments array) — callers destructure `.segments`; the UI reverts to the linear
    ♩= map when `confidence` is low.
    - **Duration-weighted score columns** — `scoreChromaSequence` emits **~1 DTW column per beat
      of each event's `qdur`** (was one column per event regardless of length) + **emphasises the
      bass pc (usually the root) and its 5th**, so the warp knows how long a chord should sound
      (the rubato/tempo-drift case) and the chroma looks like a real chord (root loud). This makes
      the returned sequence longer with repeated keys — the segment builder collapses them, so
      downstream is unchanged.
    - **Audio-chroma smoothing** — the aligner averages each frame's chroma over ±`smoothHalf`
      (default 1 = 3-frame window) **non-gated** neighbours before DTW, killing per-frame jitter
      at chord edges (the smoothing `transcribeChords` had, which the raw `pcmChromaSequence`
      lacked). Silence never bleeds in (gated neighbours skipped).
    - **Confidence + auto-fallback** — `confidence` = mean cosine similarity over the matched,
      **non-silent** frames (silence excluded so a lead-out can't tank it). The UI adopts the DTW
      segments only when `confidence ≥ 0.35`, else it keeps the ♩= map and says the match was weak
      — so a wrong stem / wrong chart no longer silently mis-highlights. Measured margins are wide:
      a clean matching take reads **~0.94**, a tritone-disjoint chart **~0.02**.
    - Guarded by `npm test`: a 3-beat event spans 3 columns / 1-beat spans 1, the bass pc outweighs
      the 3rd, the matched take reads high confidence and a pitch-disjoint chart reads `< 0.3`, and
      the existing uneven-timing + silent-lead-in mappings stay byte-identical (smoothing didn't
      shift them).

`_abcPitch`/`abcDur` invariants: middle C (C4 = 60) is ABC `C`, C5 is `c`, and every pitch is
written relative to `K:` (the K:-blind `midiToAbc` is gone; see "ABC notation 2.1 compliance"); ABC
duration is a reduced fraction of `L:1/4` (`durBeats·4/beatType`), so simple
meters stay integers and 6/8-style beats become `/2`.

### Two duration fields: integer `beat/durBeats` (chart) vs true `qbeat/qdur` (ABC/playback)

Every event carries **both** an integer `beat`/`durBeats` AND a fractional
`qbeat`/`qdur` (`_fillTrueDur`, set in all parsers + `buildScore`). This is
load-bearing, from a real bug: the lead-sheet **Chart view places events with CSS
grid** (`gridColumn: ${beat+1} / span ${durBeats}`), which *requires integers* —
so beats are quantised and clamped to `0..beatsPerBar-1`. But a **dense melodic
line** (e.g. Anthropology's straight-eighth head — ~8 onsets per 4/4 bar) has more
onsets than integer beats, so several round to the same beat and
`durBeats = nextBeat − thisBeat` becomes **0**. Feeding that to `abcDur` emitted a
literal `0` length — **invalid ABC** (Tunebook/abcjs drop the note or fail). So
`qbeat = onset / unitsPerBeat` (unclamped) and `qdur` (gap to the next onset,
always > 0) carry the *true* timing. **`scoreToABC` and `scoreEventTimes` use
`e.qdur ?? e.durBeats` / `e.qbeat ?? e.beat`; the Chart grid keeps the integers.**
`abcDur` additionally scales by 12 (eighths/sixteenths/triplets stay integer) and
floors the numerator at 1, so a 0 can never be emitted. Don't "simplify" the two
fields back into one — the chart and the exporters genuinely need different things.

## Integration — CSMPN export + Chord Sheet Maker Pro handoff (2026-06-11)

Tab Translator Pro is the **front of the pipeline**: it turns a tab/PDF/Guitar
Pro/MusicXML/Power Tab file into a recognised chord chart. **Chord Sheet Maker
Pro** (CSMP) is the **finishing app** — fake-book layout, slash-rhythm rendering,
print/PDF, setlists. This integration lets a recognised chart flow straight from
the decoder into CSMP in CSMP's own native language, with one tap.

### `scoreToCSMPN(score, opts)` — a 4th exporter (sits with the others)

Mirrors `scoreToChordPro` exactly but emits **CSMPN**, CSMP's native fake-book
source (not ChordPro). Output shape:

```
Title: …            ← opts.title
Composer: …         ← opts.composer (omitted if absent)
Key: …              ← keyName(opts.key, useSharp) (omitted if no key)
Time: n/m           ← score.timeSig
Tempo: …            ← opts.tempo (omitted if absent)
Tuning: …           ← score.tuning (Drop D / Standard…; omitted for PDF charts)
Capo: n             ← score.capo (GP3/4/5; omitted when 0)

- Chart                   ← one CSMPN section marker
Bb7 | Bb7_A7_D7 | Eb6 | % ← bars delimited by `|`, `||` at section/chart end; 4/row
```

**`{hybrid}` positions count the METER's unit (fixed 2026-12-01).** CSMP's spec, parser, renderer and
playback read a position in the denominator's unit — eighths in 6/8 · 9/8 · 12/8, halves in 2/2 — but
this exporter wrote quarter positions (`_csmpnHybridPos(cumQ)`), squeezing a 12/8 bar's rhythm into its
first half and writing 2/2 positions 3–4, which CSMP rejects. It now writes `_csmpnHybridPos(cumQ·den/4)`;
4/4 and 3/4 are unchanged. `npm test` pins 12/8 dotted quarters → `1 4 7 10` and 2/2 quarters →
`1 1& 2 2&` (mutation-checked). CSMP's own Guitar Pro importer had the same bug and was fixed with it.

**`{hybrid}` is ONE BLOCK PER SECTION (fixed 2026-12-01, contract gap A).** CSMP's `parseHybridChartFromCSMPN`
maps the k-th `{hybrid}` block to the k-th section and numbers bars within it; this exporter wrote one block
for the whole song (`bar1…barN`), so every bar after the first section lost its rhythm ("[Verse] bar3 does not
exist"). Bars are now grouped exactly as the `- Label` markers are written (bars before the first label are their
own section), each group gets a block numbered from 1, and an empty section keeps an empty block so later blocks
stay with their sections. Found by CSMP's `ttp-csmp-contract` skill: corpus parts with the section warning
82 → 0, parts failing any check 129 → 73 (the rest are gap B meter changes and gap C onset collisions).

**CSMPN grammar — the native chordsheet.com syntax (updated 2026-07-06):** the export
now emits the finishing app's **native chordsheet.com bar syntax** (CSMP Sprint 18) so a
decoded chart reads identically to a chart authored by hand in chordsheet.com's language —
matching CSMP's own GP-importer house style. Bars are delimited by **explicit barline
tokens**: `|` between bars, `||` a double/section-end bar, `|:`/`:|` a repeat, `|]` a final
bar. CSMP's `parseBarStructures` (chord-sheet-maker-pro/chordProcessing.js) **filters every
barline token** (`isBarlineToken`) and takes each whitespace token between them as a bar, so
a multi-chord bar **must still** join its chords with `_` (`Bb7_A7_D7`) — a space would make
them separate bars (that space-vs-`_` distinction was the original real bug; joining with `_`
is what makes `Bb7_A7_D7` one bar regardless of the surrounding `|`). `%` collapses a bar
that repeats the previous one (simile); an empty bar is `N.C.`; `1.`/`2.` prefix an ending
bar. Verified end-to-end through CSMP's actual `parseCSMPN` + `parseBarStructures` with
**zero warnings** — `|: C | G :|` + `1. Am | 2. F ||` → 4 bars `[C,G,Am,F]`, 2 markers,
repeat + 1./2. endings captured; `C | % | N.C. | G_Am |` → `["C","%","N.C.","G_Am","F"]`.

**Family enharmonic default (2026-06-14):** the engine's DEFAULT spelling
(`useSharp=true`, the "Default ♯♭" toggle) is the family-wide table **`C C# D Eb E F
F# G Ab A Bb B`** — ALWAYS `Bb · C# · Eb · F# · Ab`, never `A#/Db/D#/Gb/G#`. This is
`NOTE_SHARP` (renamed in spirit; the constant still drives `symbolOf`/`fretToMidi`);
the "Flats ♭" toggle (`NOTE_FLAT`) remains the explicit all-flats override. Smoke-test
expectations updated accordingly (`Peg` → `… E7 | Ebmaj7`; Anthropology → `Gm7/Bb …`;
Yardbird → `… Ebaug/B …`) — same pitch classes, family-default spelling.

**Invariants (don't regress):** the engine spells notes ASCII (`C#`/`Bb`, see
`NOTE_SHARP`/`NOTE_FLAT`) so tokens are CSMPN-ready with **no** normalisation; the
unrecognised/rest symbol `"—"` maps to CSMPN's no-chord token `N.C.` via
`_csmpnSym`; overrides/transpose/♯♭/key/tempo flow in through the **same `opts`**
the other exporters use (the caller passes the already-transposed `tscore`). It
deliberately does **not** emit ChordPro `{start_of_grid}` directives — CSMPN uses
bare pipe bars. Wired into `doExport` (new `"csmpn"` branch) and the export-button
row (the **CSMPN** button), with a panel hint.

#### `{tab}` + `{hybrid}` fidelity blocks (the two upgrades, 2026-06-11)

`scoreToCSMPN` also emits the data only the decoder has — the **real fingering** and
the **real onset rhythm** — as the same `{tab}`/`{hybrid}` blocks CSMP's GP importer
produces, so Pro renders a TAB staff + chord diagrams + slash-rhythm instead of
generic shapes and even slashes. Both default ON; `opts.tab:false` / `opts.hybrid:false`
suppress them (plain fakebook).

- **`{tab}`** — unique chord voicings from `Event.frets` (`{engIdx→fret}`, 0 = low E …
  5 = high e). `_csmpnVoicing` orders them **high-e (string 1) → low-E (string 6)** and
  mutes absent strings (`x`) — the exact order CSMP's `parseTabVoicings` expects.
  First-seen voicing per chord wins (matches the GP importer). The frets were **read off
  the page**, so the diagram is the actual fingering. Naturally empty after transpose
  (`transposeScore` drops position-specific frets), so a wrong fingering is never sent.
- **`{hybrid}`** — one `barN:` line per bar; each event is `pos:dur(chord)` (rests
  `pos:r dur`). Beat position uses **cumulative-quarter** units via `_csmpnHybridPos`
  (mirrors importGuitarPro's `_cumQToHybridPos`: frac ≥ 0.4 → the `&` off-beat); duration
  is **floor-mapped** by `_csmpnDurLetter` to the largest `w/h/q/e/s` ≤ the gap, because
  CSMP's `parseHybridBarLine` **drops** any event that overlaps the previous one
  (`beat < prevBeat + prevBeats`). Source of timing is the event's true `qbeat`/`qdur`
  (`?? beat`/`?? durBeats` fallback). `cumQ = qbeat·4/beatType`.

Both blocks are **non-destructive**: CSMP's plain `parseCSMPN` renders the pipe bars and
ignores `{hybrid}`; `{tab}`/`{hybrid}` only light up in Pro's Slash-Rhythm View.

#### Tuplet `tN` flags in `{hybrid}` (Phase 1 fidelity, 2026-06-11)

`{hybrid}` events now carry CSMP's `tN` flag (e.g. `1:e(Dm7)t3`) for triplet/N-tuplet
runs, so jazz/shuffle changes round-trip to Pro's triplet brackets instead of being
mis-spaced on the straight grid.

- **Tuplet is captured, not inferred.** Each rhythm parser already reads the tuplet but
  discarded it; now it's threaded onto the event as `e.tuplet` (group size, 0 = none):
  GP3/4/5 via `_gpReadDuration` (side-channel `r._tuplet`, **same bytes** — zero
  alignment risk) → the beat → `_gpBuildScore`'s onset → event; GP6/7/8 via
  `_gpRhythmTuplet` (`PrimaryTuplet num`); MusicXML via `<time-modification>
  <actual-notes>`. `transposeScore` preserves it (object spread). PDF/PowerTab carry 0.
- **Written note value, not sounding.** A triplet-eighth sounds 1/3 quarter but is
  *written* as an eighth; the export recovers the notated value (`sounding × N/normal`,
  `_csmpnTupNormal`: 3→2, 5/6/7→4, 9→8) so it emits `e`, not `s`. CSMP skips its overlap
  check for same-tuplet events, so the contiguous quarter-grid positions are kept.
- **No spurious brackets.** `tN` is emitted only when the event sits in a run of **≥2**
  same-tuplet events — a lone tagged note would draw a bracket over one notehead.
- **Honest limit (the score model is harmonic):** consecutive *identical* chords collapse
  to one event (clean lead-sheet behaviour), so a same-chord triplet *strum* is one event,
  not three — `tN` mainly benefits **distinct-chord** tuplet runs (common in bebop:
  `Dm7 G7 C` triplet). Verified end-to-end: Anthropology.gp5 → 3 events/3 flags,
  blue-sky.gp (GP7/8) → 8/8, non-tuplet files → 0 (no false flags).

### Reverse handoff RECEIVER — "Decode this tab" (Phase 2, 2026-06-11)

The loop is now **bidirectional**. A finishing app (CSMP / chord-sheet-maker, same
GitHub Pages origin → shared localStorage) can hand a raw **GP / MusicXML / Power Tab /
PDF** file BACK here for recognition with this engine (the strongest fret→chord + key
engine in the trio — CSMP's GP importer guesses chords with a weaker inline table).

- **Contract (mirror of the forward one):** opened at `?import=decode`, the file bytes
  ride in `localStorage["ttp:decode:v1"]` as base64: `{ v:1, source, createdAt,
  filename, b64 }`. No format field — `parseGuitarProOrXML` and the `%PDF` magic-byte
  check detect the format from the bytes.
- **Two mount effects** in `TabDecoderPro()`: the first reads + clears the key
  one-shot, base64-decodes into a `decodeRef` and strips the URL param; the second
  processes it — `%PDF` → the PDF pipeline (`extractTokens` + `buildChart`, **gated on
  `pdfReady`** so it waits for PDF.js), else → `parseGuitarProOrXML` → `setMode("xml")`.
  Both lands set the same state the file inputs do (`xmlScore`/`xmlName` or `chart`), so
  it renders through the normal ChartPanel and the part picker works. Wrapped in
  try/catch — a bad payload can never wedge boot.
- Lands on **part 0** by default (same as a normal upload); the user switches parts.
- **Validated end-to-end** (headless round-trip probe): a real `blue-sky.gp` →
  chunked-base64 envelope (217 KB JSON, well inside quota) → `atob` → `Uint8Array`
  (byte-identical) → `parseGuitarProOrXML` → 165-bar score. The CSMP **sender** is the
  `Decode tab → Tab Translator Pro ↗` import-menu item (`fileInputDecode` →
  base64 → `ttp:decode:v1` → `…/Tab-Translator-Pro/?import=decode`).

### Direct handoff → CSMP (`sendToPro`, the **→ Chord Sheet Maker Pro** button)

Both apps deploy to the **same GitHub Pages origin** (`quantumq1981.github.io`), so
they **share `localStorage`**. The handoff reuses CSMP's existing, already-shipped
receiver (`consumeCsmHandoff` in CSMP `index.html`, contract in
`chord-sheet-maker/docs/HANDOFF-CONTRACT.md`) — Tab Translator is now a **third
sender** alongside `chord-sheet-maker`:

1. Build the **v1 envelope** `{ v:1, source:"tab-translator-pro", createdAt,
   title, transposeSemitones, enharmonic, formats:{ csmpn, chordpro, musicxml? } }`.
   CSMPN is preferred; ChordPro/MusicXML ride along as fallbacks. MusicXML is
   **dropped when > 1.5 MB** to stay inside the localStorage quota.
2. `localStorage.setItem("csm:handoff:v1", JSON.stringify(env))`.
3. `window.location.assign(`${location.origin}/chord-sheet-maker-pro/?import=handoff`)`
   — **same-tab** nav (mobile popup-safe). CSMP reads the key once, clears it,
   loads the chart via its own import pipeline, and strips the query param.

Wrapped in try/catch so a failure never wedges the UI. The envelope `source` lets
CSMP credit the import ("Imported from Tab Translator Pro — …").

**Why localStorage, not a URL payload:** charts (esp. with the MusicXML fallback)
exceed the ~2 KB practical URL limit; localStorage has MBs and is shared at the
origin. The contract is versioned (`:v1` + `v:1`) so an old sender + new receiver
can never silently misread a payload.

### `scoreToCSML(score, opts)` — ChordSlashML (a 5th exporter)

ChordSlashML is CSMP's **other** native format (the `window.csml` live editor) — a
**different grammar** from CSMPN fakebook, so it gets its own exporter:
`[Section]` labels (square brackets) and **pipe-delimited measures** whose **beat
slots are space-separated**. Each measure has `_csmlBeats(timeSig)` slots
(`4/4→4`, `12/8→4`, `6/8→2`, `9/8→3`, `3/4→3` — `den===8 && num%3===0 ? num/3 : num`,
mirroring CSMP's `beatsPerMeasure`). A chord sits on its beat slot; a **space-separated**
`_` holds the previous chord; `.` is a leading rest; **`A_B` joined (no spaces)** is a
compound beat (two chords share one slot). Each event's slot = `round(qbeat·pulses/num)`,
so the **per-bar meter is honoured** (a mid-tune 3/4 bar emits 3 slots). Example:
`| C _ G _ | A7 _ _ _ | F _ _ |`. Wired into `doExport` (`"csml"`) + the **ChordSlashML**
export button. No `{tab}`/`{hybrid}` blocks (those are CSMPN-only).

**Validation** (`npm test` + a cross-app probe): the CSMPN test asserts a multi-chord
bar uses `_` (`C_G A7 F`, **not** the old space-joined form), the `Title`/`Time`/`Tempo`/
`Key` headers and `- Chart` marker, and no ChordPro grid directives. The CSML test asserts
`[Chart]` labels and beat-slotted measures with per-bar meter (`| C _ G _ | A7 _ _ _ | F _ _ |`,
the last bar 3/4), and a 12/8 measure mapping to 4 slots (`| Bb7 _ A7 _ |`). The `{tab}`/
`{hybrid}` test (synthetic 2-event bar with frets) asserts the voicings come out
high-e→low-E with muted strings (`G: 3,0,0,0,2,3`, `C: x,1,x,2,3,x`), the rhythm on beats
1 & 3 (`bar1: 1:h(G) 3:h(C)`), the `tab:false`/`hybrid:false` opt-outs, and no `{tab}` after
transpose. **Both formats were round-trip-verified through CSMP's actual `parseCSMPN` +
`parseBarStructures` and `csml.parse`** — correct bar counts, multi-chord `_`, `%` simile,
and compound-meter slots, with **zero CSML parse warnings**.

#### Sections + repeats + endings (structure round-trips, 2026-06-13)

A decoded chart now carries the **section labels, repeat barlines and 1st/2nd endings**
the source files already encode — captured (not inferred), the same way tuplets were:

- **Score model:** each bar gains optional `section` (label that starts at this bar),
  `repeatStart`/`repeatEnd` (bool), and `ending` (`"1"`/`"2"`/… or null).
- **Capture sites (zero alignment risk — read the bytes/elements already present):**
  - **parseGPIF** (GP6/7/8/GPX) — gpif `<Section><Text>`, `<Repeat start/end>`, `<AlternateEndings>`.
  - **parseGP345** (GP3/4) — measure-header flags `0x04` (`|:`, flag only), `0x08`
    (`:|` + count byte), `0x10` (alt-ending bitmask → `_gpEndingLabel`), `0x20` (marker = section).
    Threaded via a parallel `meta[]` array → `tr.measures[m].meta` → `_gpBuildScore` → bar.
  - **parseGP5** — same flags, different byte order (marker before key-sig before alt-ending).
  - **parseMusicXML** — `<rehearsal>` text, `<barline><repeat direction>` (`forward`/`backward`),
    `<ending number type="start">`.
  - PDF/PowerTab carry none. `transposeScore` (object spread) and `simplifyScore`
    (explicit `mk` carry) preserve all four fields.
- **Emit:** `scoreToCSMPN` groups bars into `- Section` blocks and emits `|:`/`:|` barline
  tokens + `1.`/`2.` ending tokens. `scoreToCSML` emits `[Section]` labels, `|:`/`:|` barlines
  (with a token builder that handles abutting repeats), and endings as `[1st Ending]`/
  `[2nd Ending]` labels (CSML's grammar has no inline ending token — matches the user's
  example). A section-less score still falls back to one `- Chart` / `[Chart]` block.
- **Verified on real GP through CSMP's parsers (0 warnings):** *Steely Dan – Black Cow*
  → 5 sections (`-Intro -Verse -Chorus …` / `[Intro] [Verse] …`); *Robben Ford – Revelation*
  → sections + `|:`/`:|` + `1.`/`2.` tokens (CSMPN) and `[1st Ending]`/`[2nd Ending]` (CSML).
  Deterministic unit test covers all three markers in both formats.

### Future integration ideas (analysis — partly built)

See `docs/INTEGRATION-IDEAS.md` for the full write-up. **Shipped:** the `{tab}`
fingering round-trip, the `{hybrid}` rhythm scaffold (above), the reverse **"Decode
this tab"** link **(4)**, and **(3)** the **`Tuning:`/`Capo:` headers** — CSMPN + CSML
now emit the parser-detected tuning (`score.tuning`) and capo (`score.capo`, captured
free from the GP3/4/5 bytes already read; `opts` can override) via the shared
`_csmPerfHeaders` helper, so Pro renders the right TAB/diagrams instead of assuming
standard + no capo (validated: gp3 → `Tuning: Standard`, synthetic Drop D + capo 2,
capo 0 / PDF charts omit the lines). Remaining: **(5)** share the recognition engine
as a zero-dep module across the trio.

## Wave 3 #10 — chord-quality classifier (Phase 1, 2026-06-20)

The "AI second opinion" — built **iOS-first** and **dependency-free**, so it works in
the exact environment this ships into (mobile/tablet Safari on GitHub Pages).

**The contract (load-bearing — do not invert it):** the rule-based engine
(`recognise`/`QUALITIES`) is the **ORACLE** and the test oracle. The classifier is a
**confidence-gated second opinion** that can NEVER override a confident engine. The
arbiter `arbitrateChord(engineResult, chroma, {gate=0.75, minModel=0.8})`: if the
engine's Jaccard confidence ≥ `gate` → engine, full stop; only when the engine is
*unsure* is the classifier consulted, and it's adopted only if its own confidence >
`minModel` AND it differs. Otherwise the oracle stands. Pure + sync; returns
`{ result, source:"engine"|"classifier", secondOpinion }`.

**Why pure-JS matmul instead of `onnxruntime-web` (the iOS "get ahead" decision):**
GitHub Pages can't set `COOP`/`COEP` headers, so WASM threads (`SharedArrayBuffer`)
are unavailable — ORT would be single-threaded anyway. And the model is a single
linear layer (8×12 + bias), so it needs **no runtime at all**: `classifyChromaQuality`
rotates the chroma root-relative, max-normalises, and computes `softmax(W·x + b)`. This
is **identical in interface to an ONNX tensor pass** (`x[12] → {suffix, confidence}`),
so a real `.onnx` swaps in later by replacing ONLY that function's body — the arbiter,
the tests, and the future worker boundary stay unchanged. Weights are **embedded**
(tiny → offline-robust on iOS; the "fetch the .onnx asset" rule is for the heavy
future model).

**The model brain:** `scripts/train_chord_classifier.py` — a **dependency-free**
(stdlib-only, seeded) trainer. (The container it was written in had no numpy/sklearn and
couldn't pip-install, so it's hand-rolled; re-runnable to reproduce `CHORD_CLASSIFIER`. As of
2026-10-23 PyPI IS reachable from the cloud container — see "Audio → TAB engine".) It
synthesises root-relative weighted chromas with **realistic audio-ish augmentation**
(overtone bleed at the 5th/maj-3rd partials + dropped/spurious tones + per-sample gain)
and trains a model over the quality vocabulary. It grew in three steps: linear softmax
(8 classes, 89.5%) → 2-layer MLP over 14 qualities → **(Phase 3, 2026-06-20) a wider
2-layer MLP (tanh hidden 28 → softmax) over the FULL 22 engine qualities**
(`…add9·m(maj7)·6/9·9·m9·maj9·7♭9·7♯9`) → **~85% held-out, 22-of-22 canonical voicings
correct**. The MLP forward pass (`h = tanh(W1·x+b1); softmax(W2·h+b2)`) lives in
`classifyChromaQuality`; **swapping to ORT later means replacing only that body** — the
const shape (`W1/b1/W2/b2`), arbiter, readout and tests are the swap-stable boundary
(proven: these upgrades changed topology + vocab without touching any of them). On iOS
the pure-JS matmul is the *optimal* end state for a model this size — no WASM download,
no COOP/COEP wall, offline-robust — so ORT only earns its weight for a heavy future
(audio) model.

**Where it stands:** built, exported (`CHORD_CLASSIFIER`, `classifyChromaQuality`,
`arbitrateChord`), unit-tested (all 14 canonical qualities classify correctly), and
**wired DISPLAY-ONLY into the readout** (Phase 2 step 1, 2026-06-20): an `arb` memo in
`TabDecoderPro` runs `arbitrateChord(result, chromaVec)` on the live/selected chord and,
**only when `source==="classifier"`** (engine unsure < gate AND the model confidently
disagrees), renders a dashed "🤖 2nd opinion" line under the CONFIDENCE bar. It **never**
rewrites `symbol`/the chart — the displayed symbol stays `symbolOf(result)` — so the
validated corpus is still untouched (the transpile + contract tests pass unchanged). It's
browser-only render, so it wants a **device check** (does the line show on a genuinely
ambiguous voicing, hide on clean ones). Remaining: swap the pure-JS MLP for a real
`.onnx` (same shape) running via ORT in the Wave-1 worker — needs a non-CDN-blocked env
to fetch/test onnxruntime-web. `npm test` guards the engine pieces: each canonical quality classifies
correctly, root-relative works, and the arbiter contract holds (confident engine never
overridden; unsure engine + confident model adopts; `minModel` gate respected;
single/null bypass).

## Wave 3 #11 — pitch detection → transcription (DSP foundation, 2026-06-20)

The audio front-end's **pure DSP core**, built iOS-first (zero deps, no WASM). Lives in
`engine.tsx` (React/DOM-free → headless-testable with synthesized tones):

- **`detectPitch(samples, sampleRate, opts)`** — monophonic fundamental-frequency
  detection via the **YIN** algorithm (difference fn → cumulative-mean-normalised
  difference → absolute-threshold pick → parabolic interpolation). Returns
  `{ freq, midi, note, clarity }` or `null`. YIN (not naive autocorrelation) ON PURPOSE:
  it locks the **fundamental**, not a harmonic — verified on a low **E2 (82 Hz) with
  strong overtones** decoding to MIDI 40, the classic octave-error trap.
- **`transcribeMonophonic(samples, sampleRate, opts)`** — slides `detectPitch` over a
  buffer and groups stable same-MIDI frames (above `minClarity`) into note events
  `{ midi, note, startSec, durSec }`. The MVP: one line in → notes out.
- **`freqToMidi` / `midiToFreq` / `midiToNoteName`** — equal-temperament helpers
  (A4=69=440 Hz; note names honour the ♯/♭ table).

**The browser-only seam is mic CAPTURE** (`getUserMedia` + `AudioContext` → Float32
frames), exactly analogous to the PDF.js seam feeding the parser. It is now built as a
**`LiveTuner` component + a "Tuner 🎤" mode** (2026-06-20, browser-only glue in
`TabDecoderPro.tsx`; engine stays pure): a mic stream → `AnalyserNode`
(`getFloatTimeDomainData`, fftSize 2048, byte fallback for old Safari) → the pure
`detectPitch` on an rAF loop (throttled ~70 ms), rendering the live note, a ±50¢ tuning
meter, frequency and clarity. Heavily feature-detected + `try/catch` (mic missing /
permission denied → a clear message), `stop()` on unmount frees the stream + closes the
context. **Device-only verification** (can't headless-test mic) — smoke-test on hardware.
The pure DSP under it is validated (`npm test`: A4/E2/A2/C4/E4/B4 detect to the right
MIDI, silence → `null`, an A4→C5 buffer transcribes to two notes 69 & 72). This is the
shared substrate for **#12 Practice mode** (compare `detectPitch` output against the
chart's expected chord tones).

### Tuner reference tunings — stretch tuning is the default (2026-11-04)

The Live Tuner measures cents against a **per-string target**, not only the A440 ET grid.
`TUNER_PRESETS` (engine, pure) — **`stretch` = `TUNER_DEFAULT`** (owner's values, low → high:
E2 **82.3** · A2 **110.0** · D3 **146.8** · G3 **196.0** · B3 **246.6** · E4 **329.2** Hz), `equal`
(the same six strings at A440 ET) and `chromatic` (no string targets = the old behaviour).
`tunerReading(freq, presetId, useSharp)` → `{ midi, note, target, cents, string }`: the nearest ET
note names the string; cents = `1200·log2(freq/target)`, so each preset frequency reads **0¢**, as if
it were the equal-tempered pitch. Offsets from ET are tiny (E2/E4/B3 ≈ −2.3¢, D3 −0.4¢), so string
identification is unambiguous; a note that isn't an open string of the preset is measured against
ET. UI: a "Tuning" select in `LiveTuner` (per device, `localStorage["ttp:tunerPreset"]` via
`_usePref`), the preset's Hz list, and "String n · target … Hz" under the reading. `npm test` pins
the six targets, 0¢ at each, the ET↔stretch offsets, the fallbacks, a YIN tone end to end, and the
UI wiring (mutation-tested: default → `equal` fails 8 checks). Mic glue stays device-only.

**Z Temperament** (`id: "z"`, added 2026-11-04, selectable, not the default): E2 **81.84** · A2
**109.37** · D3 **146.16** · G3 **195.55** · B3 **246.09** · E4 **329.06** Hz — every string flat of ET,
more toward the bass (−12.0 / −9.9 / −7.9 / −4.0 / −6.0 / −3.0¢), all well inside ±50¢, so string
identification is still unambiguous. Appears in the Tuning select automatically (it lists
`TUNER_PRESETS`); `npm test` pins its six targets at 0¢.

### StaffView — extracted note lines on a real staff (2026-07-15)

The Notes (bass/lead/vocal) results were a flat card list — musically illegible for
"which notes did it hear". Now they render on a **digital staff** first, cards (with
timestamps) second. Split along the usual seam:

- **Engine (pure, headless-tested):** `midiToStaffPos(midi, useSharp)` → `{ letter,
  acc, octave, name, diat }` — the spelling tables already encode the letter each pc
  sits on (C#4 keeps C4's line, Bb3 keeps B3's), so `diat = octave·7 + letter`.
  `staffLayout(midis, useSharp, opts)` → `{ clef, notes:[{midi, step, acc, name}] }`;
  `step` counts from the clef's **bottom line** (treble E4 / bass G2), +1 per
  line-or-space, so staff lines are even steps 0–8 and ledger lines fall out of
  step < 0 / > 8. Clef auto-picks **bass below G3 (median)**, `opts.clef` overrides.
- **UI (`StaffView` in TabDecoderPro.tsx, SVG only, no own math):** even left→right
  spacing (a *reading* view, not a proportional timeline), ♯/♭ accidentals, ledger
  lines, note-name captions, active-playback highlight + auto-scroll-into-view.
  Wired into the Audio panel's Notes view; `noteEvents` now carries `midi`.
- `npm test` covers the layout math (E4=step 0, middle C=−2, F5=8, C#/Db spelling,
  bass-register clef pick, override, empty input). Reuse it for any future melody
  view (ML voices, practice mode).

### Lyrics capture — honest status + mic-level meter (2026-07-15, bug fix)

The reported failure: the panel said "Listening…" while capturing nothing.
`SpeechRecognition` gives **zero feedback about the input signal**, and the old
`onend` auto-restart was `try { rec.start() } catch {}` — Chrome throws
`InvalidStateError` on an immediate re-start, so the session could die silently
behind a live-looking UI. Three rails now (all in `LyricsCapture`, browser-only):

- **Level meter** — a parallel `getUserMedia` + `AnalyserNode` tap (same seam as
  LiveTuner) renders a live RMS bar next to "Listening…". Optional: if it can't
  start, recognition still runs. On an `audio-capture` error the meter stream is
  released so the recognizer can claim the mic.
- **Two distinct diagnostics** — level ≈ 0 for >3 s → "no sound is reaching the
  microphone" (wrong input device / muted); repeated `no-speech` **with** signal →
  "sound arrives but the recognizer can't parse singing" (ASR is built for talking;
  suggest vocal-forward source / isolated stem). This separation is the point of
  the meter — don't collapse the two messages.
- **Restart that can't lie** — `onend` restarts async; on failure it rebuilds a
  fresh recognizer (`makeRec()`); if that fails too it surfaces an error and drops
  the listening state instead of pretending. `onresult` resets the no-speech count.

Device-only (live mic + browser ASR) — smoke-test on hardware; `npm test` covers the
transpile + module-split contracts.

### Lyrics IMPORT — chords-over-lyrics / ChordPro → clean lyrics-only sheet (2026-09-16)

The Lyrics mode is now **two sub-tools** (`LyricsPanel` switches them; default = Import):
the existing **Live capture** (mic ASR), and a new **Import** tool that takes a
**chords-over-lyrics** tab (the ultimate-guitar.com layout) **or** a **ChordPro** file,
**strips every chord**, and re-arranges the WORDS into a printable **lyrics-only** sheet
— centered/underlined section headers, left-aligned stanzas (the hymnal-page look in the
work-order photos). It is the **inverse of an authoring tool**: recognition here is text,
not audio, so it is fully deterministic and on-device.

- **Pure engine core (`parseLyrics` in `engine.tsx`, React/DOM-free, headless-tested).**
  `parseLyrics(text)` → `{ title, subtitle, sections:[{ label, blocks:[[line…]] }], plain }`
  (`blocks` = stanzas split on blank lines; `plain` = the formatted sheet text).
  `lyricsToText(parsed)` renders `plain` (UPPERCASE headers, blank line between stanzas &
  sections). Two dialects auto-detected **line by line** (a file may mix them):
  **ChordPro** — inline `[C]` tags stripped (`stripInlineChords`, closes the gap);
  `{title}`/`{artist}`/`{composer}` → header, `{sov}`/`{soc}`/`{sob}` (+ optional label) →
  sections; `{sot}…{eot}` tab blocks **skipped** (ASCII tab is not lyrics).
  **`{comment}`/`{c:}` is ambiguous and resolved by CONTENT (2026-09-16 fix):** a short
  section keyword (`{c: Chorus}`) is a header, but any other comment is a **lyric line** —
  because a real-world ChordPro export (Billy Joel "…rock 'n' roll to me") stores the whole
  song as chord-only `[bracket]` lines with the **words inside `{comment: …}`**. Treating
  every comment as a header (the original bug) made every lyric an empty section → "0
  sections, 0 lines". A whole-line bracket is dropped when it's chords via **`isChordBracket`**
  (splits on `_`/space, all parts chords) so a compound beat `[G_C]` or a run `[C Em Bb F]`
  is a chord, not a mislabelled section; `[Verse A]` (a real word) is still a label.
  **Chords-over-lyrics** — a monospace chord LINE above each lyric line is **dropped**;
  `[Verse]`-style and bare **Verse/Chorus/Bridge/Intro/Outro…** headers become sections.
- **THE load-bearing decision — chord-vs-word disambiguation.** `_parseSym` is too loose
  (its suffix is `.*`, so it reads the word "Cab" as C+"ab"), so this uses a **strict**
  matcher, `isChordToken` = the shared chord-name grammar in strict mode (root + a **tight suffix
  alphabet** + optional `/bass`). That alphabet is what makes lyric words that
  START with a note letter (Add · Cab · Bad · Fed · Gem · Bee · Ace) fail to parse.
  Classification is then done **at LINE level** (`isChordLine`: EVERY token must be a chord
  or a repeat/barline marker `_CHORD_LINE_MARK` — `x2`/`(x2)`/`|`/`N.C.`/…), so **a single
  ordinary word protects the whole lyric line** ("Am I the only one" stays). This two-stage
  design is the invariant — do NOT relax it to a per-token or fractional test.
- **Documented ambiguity:** a lone `[A]`/`[B]` is BOTH a valid chord and a possible
  sub-section marker (photo 2's A/B). It is resolved toward **chord** (dropped); `[Verse A]`
  (inner is not a chord) is kept as a label. Single-letter sub-sections are the honest limit
  — write them as `[Verse A]` or edit after import. (The UI's panel note says so.)
- **UI (`LyricsImport` in `TabDecoderPro.tsx`, browser-only glue; engine stays pure):** a
  paste `<textarea>` + a file `<input>` with **NO `accept` attribute** (the same iOS UTI
  lesson as the GP/audio uploads — `accept` greys out `.cho`/`.crd`/`.pro`/`.chordpro`;
  `readFileText` reads anything as text). Live `useMemo(parseLyrics)` render of the sheet,
  a "Load example" button, and Copy / Download `.txt` (filename from the detected title).
- **`npm test` guards** (all pure, headless): `isChordToken` accepts real chords (slash /
  extensions / alterations) and rejects the note-letter lyric words; `isChordLine` catches
  chord lines (spacing, slash, repeat markers) and spares lyric/blank lines; a full
  chords-over-lyrics parse yields the right sections with chords gone; the ChordPro dialect
  captures `{title}`/`{artist}`, `{c:}`/`{soc}` sections, inline-chord stripping, and skips
  `{sot}…{eot}`; blank-line stanza splitting; the `[A]`-vs-`[Verse A]` ambiguity; and
  empty/null/all-chords input → no sections, no throw. Plus UI contract guards (imports
  `parseLyrics`, ships `LyricsImport`/`LyricsPanel`, the Lyrics mode renders `LyricsPanel`,
  the file input has no `accept`). React render itself is device-only (smoke-test on hardware).

### Lyrics IMPORT → Chord Sheet Maker Pro · Perform Lyrics handoff (2026-09-16)

Once `LyricsImport` has stripped the chords and extracted the words, a **🎤 Perform on
Chord Sheet Maker Pro** button (in the Copy/Download/Clear action row) sends the clean
lyric sheet straight to CSMP's auto-scrolling **Perform Lyrics** stage view — the two
apps used in tandem (recognize/strip here → perform there). Same GitHub Pages origin →
shared `localStorage`, so this is a **new same-origin handoff channel** alongside the
forward `csm:handoff:v1` (chart) and reverse `ttp:decode:v1` (raw file).

- **Contract `csm:lyrics:v1` + `?import=lyrics`** (mirror of the chart handoff):
  envelope `{ v:1, source:"tab-translator-pro", createdAt, title, artist, lyrics }`.
  `lyrics` is the **section headers + stanzas ONLY** (no title line — the title/artist
  ride as their own fields so CSMP seeds its Song title / Artist inputs, instead of a
  stray leading lyric line). Built in `sendToPerform` (`LyricsImport`, browser-only glue)
  by re-flattening `parsed.sections` (UPPERCASE labels, blank line between stanzas/
  sections — the same shape `lyricsToText` emits minus the title). `title` ←
  `parsed.title || fileName`, `artist` ← `parsed.subtitle`.
- `localStorage.setItem("csm:lyrics:v1", …)` then **same-tab** nav to
  `${origin}/chord-sheet-maker-pro/?import=lyrics` (mobile-popup-safe); try/catch so a
  failure can't wedge the UI. CSMP reads the key once, clears it, strips the param, and
  opens its Perform Lyrics modal pre-seeded (`consumeLyricsHandoff` in CSMP index.html →
  `PerformanceLyrics.openPerformanceLyrics(lyrics, title, artist)`). Because the body is
  plain UPPERCASE-header text, CSMP's `parseLyrics` re-detects the sections cleanly.
- Engine stays pure — this is sender glue only (no test change; the transpile guard
  covers the JSX). Device smoke-test: strip a chords-over-lyrics sheet → 🎤 → CSMP opens
  the stage view with the words + title.

## Audio → CHORDS from an isolated stem (2026-06-20)

"Upload an isolated instrument stem → get a chord/note sketch." The owner's pro workflow
already splits songs into stems (isolated guitar/piano/bass, drums ducked) — and isolation
is exactly what makes audio→chords tractable (a full mix's drums/vocals/bass mud wreck the
chroma). Two regimes, both reusing what we already have:

- **Chordal stem** (rhythm guitar, piano comping) → **`transcribeChords`**: PCM → FFT
  (`_fft`, pure radix-2) → fold the spectrum into a 12-bin **chromagram** (`pcmToChroma`,
  with light octave/5th/maj-3rd **harmonic suppression** so overtones don't fake chord
  tones) → peak-pick (`chordFromChroma`) → the SAME `recognise` engine. `detectChord` is
  one frame; `transcribeChords` slides + collapses to timed `{ symbol, startSec, durSec }`.
  **Noise control (a real rhythm+lead stem flips the chord every frame otherwise):**
  an **energy gate** (low-energy frames → rests, not garbage), a **chroma average over a
  ~`smoothSec` window** before recognising (a strum / passing lead note can't flip the
  chord alone), and a `minDurSec` blip drop. The UI uses `hopSec 0.12 / smoothSec 0.5`.
- **Monophonic stem** (bass, lead) → the existing **`transcribeMonophonic`** (YIN) →
  the note line / root movement.

All pure + headless-tested (synthesized chords: C/Am/G7 detect correctly, a C-major
chroma peaks at C/E/G, a C→G buffer transcribes to both; `_fft` peaks at the right bin).
Tuned defaults: `suppress 0.3`, `pickThreshold 0.4` (0.45 suppression over-damped the real
3rd/5th → power chords). **The only browser-only step is the audio→PCM decode** (Web Audio
`decodeAudioData`, which also extracts the audio track from a **video** container), wired in
the **`AudioImport` component + "Audio 🎵" mode** (`TabDecoderPro.tsx`): the file `<input>`
has **NO `accept` filter** (same iOS lesson as the Guitar Pro upload — `accept` maps to UTIs
and GREYS OUT valid MP3/M4A/WAV on iOS; even `audio/*,video/*` left only video selectable,
so it's dropped and `decodeAudioData` validates instead — MP3/M4A/WAV audio + MP4/MOV video,
audio track extracted); upload → decode → mono + downsample to 16 kHz → analysis run
**off-thread** (`analyzeAudioOffThread` via `_engineRPC`, main-thread fallback) → a chord/
note timeline with playback + a live highlight. **Device-only verification** (decode +
playback can't be headless-tested). HONEST LIMIT: clean isolated stems = good editable
sketch; dense voicings / a full mix mislabel.

**Simple (no-extensions) mode — audio over-labelling fix (2026-07-08).** Polyphonic audio
(esp. **3-part vocal harmony**) lights 4+ pitch classes per frame, so `recognise` reaches for
9ths/6-9/maj9/etc. and a plain **G · Em · F · Am** chorus comes back as **Gadd9 · Em9 · Fmaj9
· Am9** mush (validated on a real isolated-vocal stem of "25 or 6 to 4"). Fix: `recognise`
gained an **opt-in `opts.maxRank`** that skips qualities above a `rank` (basic triads/7ths/6/
sus are ranks ≤14; the jazz extensions add9/m(maj7)/6-9/9/m9/maj9/7♭9/7♯9 are ≥15). **DEFAULT
is undefined → zero filtering, so the tab/PDF/GP/XML oracle stays byte-identical** (the whole
validated corpus is untouched — guarded by a test). It threads `recognise` → `chordFromChroma`
→ `transcribeChords`; the Audio panel's **△ Simple** toggle passed `maxRank:14`, collapsing the
over-labelled soup back to the real skeleton. (**Superseded in the UI on 2026-10-25** by the
Chart / Basic / Full chord-vocabulary picker — see "Chord vocabulary" below; `maxRank` still works.) This is the fast, honest half-fix for vocal
harmony; the real answer is polyphonic per-voice note transcription (a chord *label* still
can't name the 3 sung notes — that's the next build).

### Per-voice note transcription — pure-JS ceiling + the ML seam (2026-07-10)

**Pure-JS multi-F0/melody transcription of dense vocal harmony was tried and DOES NOT work —
do not re-derive it.** ~7 approaches (harmonic-salience multi-F0 + iterative subtraction +
temporal tracking + note-grouping; predominant/top-voice melody + octave correction) were
prototyped against a real isolated **3-part** vocal stem. Findings (full write-up in
`docs/ML-NOTES.md`): multi-F0 gives clean triads on *some* sustained frames but often
octave-spread pairs / semitone clusters / fragmentation; melody has no single dominant line
on a **balanced** stack (argmax jumps voices, "highest" catches harmonics an octave up,
octave-snap over-corrects down). **Conclusion:** pure-JS recovers pitch *classes* reliably
(hence chords work) but **not octaves or voice separation** — the pure-JS ceiling is the
chord skeleton (Simple mode). Note-level per-voice transcription needs an ML model.

**The ML path (Spotify `basic-pitch`) — WIRED + SHIPPED 2026-08-22.** `basic-pitch` is a
small note model (not a 166 MB separator), so the iOS/Pages bet was winnable. `engine.tsx`
ships the drop-in decode half (pure, headless-tested): **`notesFromActivations`** (onset/
frame activation matrices → note events, faithful basic-pitch note-creation),
**`polyNotesToScore`** (note stacks → the shared `source:"ml"` score, so chart/exporters/
handoff work for free), and **`transcribeWithNoteModel(pcm, sr, model, opts)`**
(orchestrator over a pluggable model). The UI's **🎼 Voices (ML)** button (Audio mode)
calls it with `window.TTP_NOTE_MODEL` when present, else shows a clear "not configured"
message. The device-only seam is now filled by:
- **Vendored model files** at `models/basic-pitch/` (`model.json` ~175 KB + shard ~740 KB
  = ~915 KB total), redistributed verbatim from `spotify/basic-pitch-ts` under Apache 2.0
  + CC-BY 4.0 (NOTICE alongside). Same-origin → no CORS + Service-Worker-cacheable.
- **`note-model.js`** — browser-only glue (plain ES module, no Babel step). Loads
  `@spotify/basic-pitch` + `@tensorflow/tfjs@3.21.0` from esm.sh **lazily on first Voices
  (ML) tap** (deferred + cached; boot never pays for it), loads the vendored model, and
  publishes `window.TTP_NOTE_MODEL(pcm, sr, opts)` → `{ onsets, frames, frameRate:86.13,
  minMidi:21 }` — the exact contract `notesFromActivations` expects. Init errors clear the
  cache so a retry can actually retry. Linear-resamples the 16 kHz analysis buffer to
  basic-pitch's fixed 22050 (safe: all fundamentals up to C8 = 4186 Hz sit well below the
  16 kHz Nyquist). Wired in `index.html`; shipped by `pages.yml` alongside the app files.
- **Why TF.js, not ONNX**: Spotify already ships the browser-ready wrapper
  (`@spotify/basic-pitch`) with its own TF.js graph model + input harmonic-CQT features —
  so we get the exact blessed preprocessing free, skip re-porting ~200 lines of DSP, and
  hit the same iOS/Pages constraints ONNX would (WASM single-thread, no COOP/COEP). ONNX
  would have been more code we own for no functional win.
- **`npm test` guards** (in addition to the decode tests): the vendored files exist +
  `model.json` is a valid TF.js graph manifest referencing its shard, `note-model.js`
  publishes `window.TTP_NOTE_MODEL` as an async function returning the right shape, load
  is lazy + fail-silent + cleared on rejection, `index.html` wires it, and `pages.yml`
  ships it.
- **Device-only** (as always for this class of seam): first-tap load time on iOS Safari
  (~1.5 MB from esm.sh + ~915 KB same-origin), inference quality on real vocal-harmony
  stems, and iOS memory on very long stems — smoke-test on hardware. If quality
  disappoints, the first thing to try is feeding basic-pitch the ORIGINAL sample rate
  from `onFile()` instead of the pre-16k-downsampled buffer (one-line change in
  `voices()`). See `docs/ML-NOTES.md` for the full write-up.

### Voices (ML) on iPhone — off the GPU, in a worker (2026-12-02)

**Report (iPhone):** "Note transcription failed: Failed to link vertex and fragment shaders." That string is
thrown by TF.js's **WebGL backend** (`webgl_util.linkProgram`), which TF.js picked by default — basic-pitch ran on
the page's GPU, on the main thread. On iOS a lost/starved WebGL context (the page had already run isolation,
A/B clarity and the chord decode) fails every shader link. Not reproducible on a real iPhone GPU here; reproduced in
Chromium by forcing `LINK_STATUS` false.
- `note-model.js` (loader, Cancel + stall watch via `model-job.js`) → `note-worker.js` → `note-model-core.js`.
  **WebKit (iPhone / iPad / Safari) → TF.js CPU backend; elsewhere WebGL, and a failed WebGL run is retried once on
  CPU.** Main thread only when no module Worker can be built. Results cross the worker flat (`flattenRows`).
- **Do not re-derive:** tfjs-backend-wasm 3.21.0 fails on basic-pitch's graph ("Unknown dtype undefined", Fill).
  CPU (pure JS, V8): 30 s of audio in ~42 s — a phone is likely slower, hence the % progress + Cancel.
- `pages.yml` ships + stamps `note-model.js?v=`. Guards: `tests/path-a-smoke.mjs`; real browser
  `tests/bench/note-model-e2e.mjs --online esm.sh` (iPhone UA → CPU worker; forced link failure → CPU retry).
  Device check remaining: the iPhone itself (speed on a full song).

### Voice separation — SATB heuristic on the ML notes (2026-08-22)

> **Superseded as the DEFAULT on 2026-10-11** by the voice-leading split — see
> "Vocal score v2" below. The register heuristic described here is still available as
> `splitVoices(notes, { method: "register" })`.

Basic-pitch's output is polyphonic but **unlabeled** — every simultaneous note lands in
one bucket, so a 3-part vocal-harmony stem reads as chords rather than three lines. The
zero-dep half-fix is the standard choral-analysis heuristic: at each time slice, sort
active notes by pitch DESCENDING and assign top→bottom to voice slots 0..V-1 (voice 0 =
highest / soprano). `engine.tsx` **`splitVoices(notes, { voices })`** does exactly that,
purely, headless-tested, composing with `polyNotesToScore` — filter the output by `voice`
and each subset builds its own score, so every existing exporter (MIDI/MusicXML/ABC/CSMPN/
ChordSlashML/handoff) works per-voice with no new plumbing.

**Voice CROSSINGS are handled** — a sustained note whose rank changes mid-way (a new
higher note enters, pushing the held note into the lower slot) is EMITTED AS TWO RUNS
(same MIDI, adjacent time spans, different `voice`) so each per-voice line stays
monophonic. Notes below the requested voice count are dropped (documented as likely
below-the-bass spurious detections). The algorithm is O(N·B) with N notes / B slice
boundaries and uses a `Map<note→index>` (not `indexOf`) so a 4-minute vocal doesn't hit
an accidental O(N²).

**UI (`AudioImport` in `TabDecoderPro.tsx`, browser-only glue; engine stays pure)** —
under the ML score, a "Split: 1 (all) / 2 / 3 / 4" chip row picks the SATB target, and a
"Voice: 1 (high) / 2 / 3 / 4" picker chooses which line renders. Split is derived from
the raw ML notes (kept in state) via `useMemo`, so switching the count or the displayed
voice is **instant — no re-inference, no re-download**. Voice 1 (single) falls back to
the original polyphonic score. Downloads apply to exactly the displayed voice's score.

**HONEST LIMITS (deliberate, of the legacy method):** (1) sort-by-pitch is register-based, so a genuine
crossing (a bass singer briefly above a tenor line) will swap slots — sung harmony rarely
crosses, so this is fine most of the time, and Edit fixes the rest. (2) The "one voice per
slot per slice" model drops notes above/below the outermost voices as spurious. (3) This
is the pure-DSP ceiling; **true voice-from-voice separation** (three clean audio streams
from a single mono vocal stem) would need a Wave-4 ML separator, same iOS/Pages wall as
the Demucs discussion above.

**`npm test` guards:** held triad → 3 voice notes correctly ordered (v0=high); voices:2
drops the lowest; sequential melody → all in v0; voice crossing splits a held note into
two runs assigned to the right voice at the right time; per-voice `polyNotesToScore`
round-trip preserves `source:"ml"` and voices the right pitch; empty/null/voices:0 safe.

### SATB → standard-notation multi-part score export (2026-08-23)

> **Upgraded 2026-10-11** ("Vocal score v2" below): range-based names + clefs, bracket,
> key-aware spelling, metric note values, rehearsal marks, learning-track MIDI. The
> `<words>` staff label described here is now opt-in (`labelStaves`), and ABC uses
> `%%score [1 2 3]`.

The SATB split above produced per-voice SCORES you could display/export **one at a time**,
but not a single readable **multi-staff vocal arrangement**. This adds that — a combined
`score-partwise` MusicXML (+ multi-voice ABC) with the **lead vocal on the top staff** and
backing voices below, sharing key/meter/barlines. **Purely additive**: the single-part
`scoreToMusicXML` (whose byte-output the whole validated corpus + the round-trip test
depend on) is **untouched**; these are new functions.

- **Engine (pure, headless-tested in `engine.tsx`):**
  - **`voicePartNames(n)`** — canonical labels, lead first: 1 voice → `["Lead Vocal"]`;
    otherwise `Soprano/Lead · Alto · Tenor · Bass` (>4 → `Voice N`).
  - **`_keyFifths(key)`** — circle-of-fifths accidental count for the `<key><fifths>` element
    (minor keys resolve via their relative major: Am→0, Cm→−3).
  - **`_clefForScore(score)`** — bass clef below median G3 (midi 55), else treble.
  - **`splitVoicesToScores(notes, opts)`** — composes the existing `splitVoices` +
    `polyNotesToScore` into `[{ voice, name, clef, score }]` in soprano→bass order. A voice
    slot with no notes is dropped (the honest "no backing detected → lead only"); `voices<=1`
    returns the single polyphonic lead. opts: `{ voices, bpm, beatsPerBar, beatType, useSharp }`.
  - **`scoreToMultipartMusicXML(parts, opts)`** — one `<part>`/staff per voice (parts[0] =
    top = lead). Emits `<divisions>` (≥480 per the task), `<key>` (fifths+mode), per-bar
    `<time>`, `<clef>`, a tempo `<direction>` + `<sound>`, and a `<words>` voice label above
    each staff's first measure. Each voice is monophonic: a bar is an optional leading rest +
    notes on their beats + a whole-measure rest for bars the voice doesn't sing — so **every
    part spans the same measure count and barlines align**. Enharmonic spelling follows the
    key when `useSharp` isn't forced (sharp keys→sharps, flat keys→flats).
  - **`scoreToMultipartABC(parts, opts)`** — the same voices as a `%%score`-grouped
    multi-voice ABC (`V:` per voice, lead first; empty bars → whole-measure rest `Z`).
- **UI (`AudioImport` in `TabDecoderPro.tsx`, browser-only glue):** under the Voices (ML)
  split/voice pickers, a **⬇ Vocal score (MusicXML)** + **⬇ ABC** row exports **ALL** voices
  at once (not just the displayed one) via `splitVoicesToScores` → `scoreToMultipart*`; key
  is `analyzeKey(lead)`, tempo/meter from the panel controls.
- **Sensitivity control (2026-08-23) — the load-bearing knob for backing harmony.** basic-pitch's
  default onset/frame thresholds (0.5/0.3) are tuned for a prominent LEAD; a quiet backing stack
  falls under them, so a 3-part stem comes back with the lower voices STARVED. Measured on the
  real "25 or 6 to 4" iso-vocal: **44/14/1** notes per voice at 0.5/0.3 vs **82/49/16** at
  0.4/0.25 vs **136/125/83** at 0.3/0.2. So `voices()` now runs the model ONCE, caches the raw
  onset/frame matrices on `ref.current.mlRaw`, and a **Sensitivity** chip row (Lead 0.5/0.3 ·
  **Balanced 0.4/0.25 = default** · Full 0.3/0.2) re-derives notes via `notesFromActivations`
  **without re-inference** (`applySens`) — instant. `notesFromActivations` already exposed
  `onsetThresh`/`frameThresh` opts; this just surfaces them. Too low (≈0.25/0.15 → 284 notes)
  starts inventing, so Balanced is the honest default.
- **Notation quantiser (16th grid)** — the on-screen chart's integer `beat`/`durBeats` grid
  is quarter-resolution and can collapse a dense bar's onsets to **zero-length** events (fine
  for the chart, invalid for notation — it produced `<duration>0`/ABC `/48` garbage). So the
  notation exporters DON'T use that grid: `splitVoicesToScores` also carries each voice's raw
  **`beatNotes`** (onsets/durations in beats), and `_voiceNotationMeasures(beatNotes, opts)`
  quantises them onto a **16th grid** (`_NOTE_GRID=4` ticks/quarter), enforces monophony
  (clips to the next onset, drops sub-tick micro-notes/re-articulations), splits notes+rests
  at barlines, and decomposes each span into standard **tied** note-values
  (`_noteValuesFromTicks`, greedy whole→16th incl. dotted) — so **every measure sums exactly**
  (what keeps the MusicXML valid + MuseScore-clean) and a held note renders as tied values
  (`<tie>`+`<tied>` in XML, `-` in ABC). `_scoreToBeatNotes` lets a caller pass `{ score }`
  instead of `{ beatNotes }` (tests). Works in quarter-based ticks so it generalises across
  meters.
- **Tempo/meter control in the Voices (ML) panel (2026-08-23).** BPM was only settable in the
  CHORDS panel, so the vocal-score export was stuck at the default. The Voices (ML) panel now
  has its own **♩=BPM (±1) + meter** control that feeds both the on-screen `mlDisplayScore` and
  the vocal-score export (both already read `bpm`/`bpb`). BPM is a property of the PERFORMANCE,
  not the clip — trimming a stem to a shorter excerpt keeps the same tempo — so the user sets
  the song's real BPM regardless of clip length and the bars/note-values quantise to it.
  Measured on the "25 or 6 to 4" stem: the same audio spans **15 bars at ♩=80 vs 26 at ♩=140**
  with different note-value spellings, so the right BPM is what makes the notation meaningful.
- **Honest limits (documented, not bugs):** there's **no tempo/downbeat detection on the vocal
  path** (vocal stems have weak transients, so beat-tracking is unreliable on them) — bpm/meter
  come from the Voices-panel control (default 120/4/4 per the work order). Even at the correct
  BPM the notation stays somewhat *busy* because onsets aren't snapped to a beat PHASE (no
  downbeat detection — CLAUDE.md documents that pure-DSP downbeat detection doesn't work) and
  singers phrase with rubato; clip starting on a downbeat + ✎ Edit clean up the rest. The voice split is register-based (rare genuine crossings show as
  swaps — Edit fixes them). Cross-bar held notes re-articulate on the split pieces only where
  the greedy decomposition needs it (ties added). Beat/downbeat detection to snap onsets is a
  clean future refinement (the engine already has `detectBeats`/`analyzeAudioChords`).
- **Validated on REAL audio (2026-08-23):** ran end-to-end in Node against the user's own
  isolated vocal stems — decode (ffmpeg for `.m4a`/AAC, `mpg123-decoder` for `.mp3`) →
  `basic-pitch` (vendored local model, TF.js cpu) → `notesFromActivations` →
  `splitVoicesToScores(voices:3)` → `scoreToMultipartMusicXML`. On **"25 or 6 to 4" (3-part iso
  vocals)** at Balanced sensitivity: 87 notes (MIDI 55–86), 3 aligned staves (82/49/16 across
  Soprano/Lead · Alto · Tenor), detected key **A minor** (conf 0.87 — the song's actual key), 23
  measures/part, **0 XML parse errors**, tied 16th-grid note-values, no degenerate durations
  (~seconds for a 45 s clip). A separate 3-part backing-vocal chorus decoded the same way.
  Sample committed at `docs/samples/25or6to4-vocal.musicxml` (+ `.abc`).
- **Sample deliverable:** `docs/samples/vocal_score.musicxml` (+ `.abc`) — lead + two backing
  harmony voices, generated from the engine.
- **`npm test` guards:** part labels + key-fifths math; a 3-part vocal → 3 aligned parts,
  well-formed XML (via `@xmldom/xmldom`), lead-first ordering, key/time/clef/tempo/label +
  real notated pitches present, `divisions=480`; an uneven-length voice stays aligned via a
  whole-measure rest; F-major spells midi 70 as B♭; ABC declares one `V:` per voice; a
  single-line stem yields one `Lead Vocal`/`Soprano/Lead` part.

### Vocal score v2 — rehearsal-ready choral score from separated vocals (2026-10-11)

**The ask:** once a vocal stem is split, export a vocal MusicXML score that ACCURATELY shows
each separated part on its own staff, easy to decipher at rehearsal, so every musician has
correct materials before the gig. Audit of the v1 path found four accuracy defects and a set
of engraving gaps; all fixed, every claim below measured on the real stems in the repo
(basic-pitch run headlessly via `@spotify/basic-pitch` + TF.js-cpu on the vendored model,
app-faithful 16 kHz → 22050 Hz path) and rendered with Verovio / validated with music21.

**1. Voice separation was the real accuracy bug — now voice-leading (`splitVoices` default).**
The register heuristic assigns rank r → voice r per slice, so whenever fewer parts sing than
the split count, every note slides into the TOP voice. On "25 or 6 to 4" (3-part iso vocals)
voice 1 spanned MIDI 55–84 with a mean step of 7.6 semitones and 37 leaps > a fifth — not one
singer. The new method (contig/voice-leading separation, after Chew & Wu 2004 / Kilian & Hoos
2002), pure + headless-tested:
- `_voiceSlices` (constant-active-set slices, sweep not O(N·B) scan) → `_voiceCenters` learns
  each voice's register from the FULL-texture slices (exactly V notes sounding).
- **Phase A, polyphonic slices:** an order-preserving DP (O(k·V)) — voices never cross inside a
  chord, a HELD note keeps its slot (cost 0), otherwise distance to the slot's reference pitch
  (last note, decaying to the learned register over `memorySec` 2 s); switching a held note
  costs `switchCost` 6; when k > V the DP drops the worst misfit (an octave ghost above the
  soprano), not the real bass.
- **Phase B, monophonic runs, assigned WHOLE** (contig linking): a run (one note at a time,
  broken by a chord, a silence > `runGapSec` 1 s or a leap > `runLeap` 9) goes to the ONE slot
  it links to best at the neighbouring chords + register fit. Without this a verse sung solo
  before a 3-part chorus was shredded 14/15/9 across staves; with it the lead keeps the verse.
- **Measured (3 voices):** 25 or 6 to 4 — mean step 7.6/7.3/4.7 → **3.9/3.4/3.8**, leaps >5th
  37/17/2 → **2/4/2**, emitted fragments 139 → 104 (86 source notes). Heart of Rock & Roll —
  voice-1 leaps 46 → 10. 6000 dense notes split + export in ~0.3 s.
- `suggestVoiceCount(notes)` = the largest k sounding together for ≥ 0.5 s AND ≥ 5 % of sung
  time; the UI pre-selects it (25 or 6 → 3, Heart of Rock & Roll → 2).
- **Do not** auto-remove octave "ghosts": measured on both stems, the upper note of an exact
  octave pair is as often the LOUDER one, so amplitude can't tell a model harmonic from a real
  octave doubling. The k > V drop handles the clear cases only.

**2. Parts named + clefed by RANGE** (`VOICE_TYPES`, `classifyVoiceTypes`, `_lineStats`):
S C4–A5 · A F3–D5 · T C3–A4 · Bar A2–F4 · B E2–E4. An order-preserving DP over the lines
(high→low; type never rises; repeats allowed → "Soprano 1/Soprano 2/Alto"). Clef follows the
type: S/A treble, **T treble-8vb** (`<clef-octave-change>-1`, ABC `clef=treble-8`), Bar/B bass.
`splitVoicesToScores(…, { naming })`: `"range"` (default) · `"harmony"` (Lead Vocal moved to the
TOP staff + Harmony / High/Low Harmony — how bands name parts; `leadVoice` picks the line) ·
`"numbered"` · `"satb"` (legacy positional). A stem with one detected line is "Lead Vocal".
`vocalRangeReport(parts, {key})` → span, tessitura (p10–p90), notes below/above the type's range.

**3. Key + spelling were wrong in real use.** The UI passed `useSharp:true`, forcing sharps,
so an F-major chart printed A♯ for B♭. Now:
- `keyFromNotes` — Krumhansl–Kessler on duration-weighted pitch classes (the right model for
  sung LINES; `analyzeKey` reasons about chord function). Compared KK / Albrecht–Shanahan /
  Temperley on the real stems: all three agree (25 or 6 → C major — same signature as A minor,
  the excerpt's pitch content really is C/E/G; Heart → E♭). The UI key picker overrides.
- `_keySpeller(key)` spells by SCALE DEGREE: major ♯1 ♭3 ♯4 ♭6 ♭7 (♯1 not ♭2 — V/ii is far
  commoner than the Neapolitan, so E♭ major's E is E♮ not F♭), minor ♭2 ♮3 ♯4 ♮6 ♮7. Double
  accidentals fall out (G♯ minor → F𝄪), octave computed from the letter (B♯3, C♭4).
- MusicXML now carries explicit `<accidental>` with per-bar carry (tied-over notes not
  re-inflected). **ABC was emitting WRONG PITCHES**: `midiToAbc` ignores `K:` and bar state, so
  under `K:F` a written `B` (meant B♮) is read as B♭. The multipart ABC now writes accidentals
  relative to the key with per-bar carry. (The single-part `scoreToABC` had the same latent
  bug — **fixed 2026-10-13**, see "ABC notation 2.1 compliance" below.)

**4. Metric note values** (`_meterLevels`, `_metricOK`, `_metricValues`): the greedy largest-
value fill hid beats (a dotted quarter on beat 2 crossing beat 3). Values are now chosen
greedily-longest-LEGAL against the meter's beat hierarchy (4/4 `[16,8,4,2,1]`, 6/8
`[12,6,2,1]` …): a value may cross a boundary only if it starts on one at least as strong,
except one-level syncopation (8-q-8, q-h-q); rests get no syncopation and no dots in simple
time. Plus `grid` (2 = 8ths, the UI default "readable"; 4 = 16ths) and `legatoBeats` (UI 0.5 —
basic-pitch releases sung notes early, so without it every syllable is "note + 16th rest";
measured −10…−25 % rests). A note between ½ and 1 grid step is kept at one step.

**5. Choral engraving + rehearsal materials** (`scoreToMultipartMusicXML`): part-group
**bracket with `<group-barline>no`** (vocal convention — room for lyrics), `<part-abbreviation>`,
per-part `<midi-instrument>` (Choir Aahs = GM 53, own channel, spread pan) so notation-app
playback is a rehearsal track, `<identification>` (composer/arranger/software), metronome in
the meter's beat unit (6/8 → eighth; `<sound tempo>` stays quarters), detected sections →
**boxed `<rehearsal>` marks** (top staff only) + a double barline before each, final
`light-heavy` barline, `barsPerSystem` → `<print new-system>` (UI: 4). ABC mirrors it
(`%%score [1 2 3]`, `snm=`, `"^Chorus"`, `||`, `|]`). **`scoreToVocalMidi`** — format-1 SMF,
conductor track (tempo/meter/key-sig/title) + one named Choir-Aahs track per part, timed from
the SAME quantised cells as the notation (ties re-joined); `emphasize` makes a **learning
track** (that part 112 vel / vol 127 / centred, others 64 / 72).

**UI (`AudioImport`, browser-only glue):** a "📄 Vocal score" panel under Voices (ML): Parts
naming chips (+ lead-line picker), Key (auto = KK, + all 24), Rhythm 1/8 · 1/16, Legato, the
per-part range check, and ⬇ Vocal score (MusicXML) · ABC · Rehearsal MIDI · Learning track
(displayed part). Voice-picker chips show the part names. Exports pass the detected
`sections` and `bpm`/meter (6/8 → `beatType 8`).

**Verified:** `npm test` (new block "Vocal score v2" — separation incl. the solo-verse case,
ghost drop, register learning, voice count, voice types/naming/clefs, KK key, spelling table,
metric values for 4/4 + 6/8, grid/legato, bracket/abbr/MIDI-instrument/treble-8vb/rehearsal/
double-bar/final-bar/system breaks/accidental carry/6-8 metronome, ABC key-relative pitches,
range report, SMF format-1 walk). **Real browser:** the actual app booted in headless Chromium
(CDNs routed to local React 18.3.1/Babel — the sandbox blocks unpkg/esm.sh), the real stem
decoded, real cached basic-pitch activations injected as `TTP_NOTE_MODEL`, panel rendered at
430 px, and the three downloads validated with music21 (0 malformed measures). Regenerated
samples: `docs/samples/25or6to4-vocal.{musicxml,abc}` + **`25or6to4-vocal-rehearsal.mid`**
(real stem, ♩=86 from the beat tracker) and `vocal_score.{musicxml,abc}` (synthetic lead + two
harmonies, verse-solo → chorus, rehearsal marks, G major with a ♯4).

**Honest limits (unchanged by design):** no lyrics (syllable alignment is a separate problem);
no downbeat detection on vocals (set ♩= and run 🔎 Detect sections); voices can't cross inside a
chord; a part singing alone far outside its learned register can still land on a neighbour —
✎ Edit fixes it; output quality is bounded by basic-pitch on the stem.

### ABC notation 2.1 compliance + the Alembic `.abc` collision (2026-10-13)

**The report:** the ABC download "is being read as Alembic 3D" — the open-source 3D-graphics
interchange format that also uses `.abc`. **Root cause: the extension, not the bytes.** iOS /
iPadOS / macOS resolve a file's type from its extension, and Apple's Model I/O framework
system-declares `.abc` as **Alembic** (`kUTTypeAlembic`), so a downloaded `song.abc` lands in
Files/Finder as a 3D object, Quick Look tries to render geometry, and ABC apps aren't offered.
Audited every ABC writer against the abc standard v2.1 (abcnotation.com; abcnotation.com itself
was DNS-blocked from the dev sandbox, so the rules were taken from the standard's text via
search excerpts + mirrors, and the output was then **verified with abcjs — the parser
abcnotation.com's own tools use — and music21**). Findings + fixes, all three ABC exporters
(`scoreToABC`, `scoreToMultipartABC`, and `scoreToBrassABC` through `scoreToABC`):

- **File header** (`_abcFileHeader`, standard §2): line 1 is the **file identification line
  `%abc-2.1`** (the `%abc` magic is what identifies ABC music notation, and the version makes
  readers apply 2.1 strictly), then **`I:abc-charset utf-8`** (utf-8 is the 2.1 default, but
  titles / part names such as "B♭ Trumpet" or "—" can be non-ASCII and pre-2.1 readers assume
  Latin-1), a `%` comment, and the **empty line** that must separate the file header from the
  first tune's `X:`. No BOM (the standard says readers should ignore one; we don't emit it).
- **Media type**: `ABC_MIME = "text/vnd.abc"` (IANA-registered, the type the standard
  prescribes). The ChartPanel download used to send ABC as `text/plain`.
- **The Alembic collision** (`useAbcExt` / `_isApplePlatform` / `abcMimeFor` /
  `AbcExtToggle` in `TabDecoderPro.tsx`, browser-only glue): the standard itself names `.txt` as
  the fallback where a system restricts file types, so on **Apple platforms** downloads save as
  **`song.abc.txt`** (`text/plain;charset=utf-8` — plain text: previews, shares, opens in any ABC
  app; `.abc` stays visible in the name), elsewhere the standard **`song.abc`**
  (`text/vnd.abc;charset=utf-8`). A one-tap "use .abc / use .abc.txt" toggle sits next to both
  ABC downloads (chart export + vocal score) and is remembered per device (localStorage,
  try/catch — a convenience only). The vocal panel also gained **⧉ Copy ABC** (paste straight
  into abcnotation.com / abcjs / any ABC app — no file type involved at all).
- **Wrong pitches in the single-part ABC (the follow-up flagged in Vocal score v2).**
  `scoreToABC` wrote pitches with the K:-blind `midiToAbc`, so in `K:E` a G♮ written `G` sounded
  G♯, and `^C … C` in one bar sounded C♯ twice. It now spells with `_keySpeller(key)` and writes
  every pitch **relative to K:** via `_abcPitch`.
- **`K:` names disagreed with the notes** in two minor keys: the family-default names `Ebm` /
  `Abm` mean 6/7 **flats** in ABC, while the notes were spelled against D♯m/G♯m's sharps.
  `_abcKeyName(key)` now names K: with the same speller (`D#m`, `G#m`, `Db`, `F#`, …).
- **Accidental carry must survive every reader** (`_abcAccidentalTracker`). ABC readers disagree
  on how far an accidental reaches — the 2.1 `%%propagate-accidentals` directive has three
  settings (not / octave / pitch), abcm2ps historically carried per octave, and **music21 does
  not carry at all** (measured: it read `=B,3/2 … B,/2` as B♭). So the ABC writer prints an
  accidental whenever a note differs from the key signature OR from what an earlier accidental
  in the bar would carry under the pitch-class or same-octave rule; a note equal to all of them
  stays bare. Cost: an occasional courtesy accidental on a repeated chromatic note. MusicXML
  keeps standard engraving (`_accidentalTracker`) because its pitches are absolute.
- **No-chord text**: the engine's `—` placeholder is written as `"N.C."` (`_abcChordName`).

**Measured** (round-trip: every exported pitch parsed back by **abcjs**, `setUpAudio({chordsOff})`,
vs the score's MIDI; old exporter → new): Blue Sky (K:E) 2 → **0** wrong pitches, Peg 8 → **0**,
Anthropology (K:B♭) 32 → **0**, Au Privave (K:F) 8 → **0**, Yardbird 9 → **0**, the same tune
forced into D♯m / G♯m 378 / 380 → **0**. **0 abcjs parse warnings** on every file, including the
multi-voice vocal samples and brass ABC. music21 agrees (0 wrong) everywhere except Blue Sky,
where music21 itself duplicates notes after the inline `[M:4/4]` meter change (the file has
exactly 914 pitches; abcjs reads 914) — a music21 parser limit, not ours. Real browser (headless
Chromium, iPhone UA vs desktop UA): the vocal **and** chart ABC downloads save as
`25or6.abc.txt` on iPhone and `25or6.abc` on Linux, the toggle flips and persists, and the bytes
start with `%abc-2.1`, no BOM. **Device-verified 2026-10-13:** the owner confirmed on a real
iPad that the ABC download now saves and opens as ABC text (no longer as an Alembic 3D file).

**`npm test` guards:** line 1 `%abc-2.1`, `I:abc-charset utf-8`, empty line before `X:`, header
order X: → T: → K:, `ABC_MIME`, multi-voice header, `_abcKeyName` (D#m/G#m/Db/F#/Bb/Am),
K:E `=G` / re-sharpened `^G` / bare `G`, reader-robust carry (`^C ^C =C ^c` in one bar; F major
`B`→`=B`→`=B`→`_B`), `"N.C."`, brass header + `K:D` + `%%MIDI program`, and UI guards (Apple
`.abc.txt` default, `abcMimeFor`/`ABC_MIME`, both download sites carry the toggle). One existing
expectation changed on purpose: the multi-voice F-major test now reads `=B =B _B` (the second
B♮ is restated, so no reader can hear it as B♭).

### Center-channel (vocal) isolation — score sung harmony from a full mix (2026-07-07)

For scoring **vocal harmony parts** without an external stem splitter: lead + backing
vocals are almost always mixed to the **center** (equal in L and R) while instruments are
panned to the sides, so isolating the center pulls a usable vocal stem — the classic
karaoke/azimuth trick, done right in the spectral domain, **zero deps / no model**.

- **`extractCenter(left, right, sampleRate, opts)`** (pure engine, reuses `_fft` + a new
  **`_ifft`** = conjugation trick): STFT (Hann, 75% overlap) → per-bin **center weight** →
  overlap-add ISTFT back to time. The weight is `coherence · phase^panExp` where
  `coherence = 2|L||R|/(|L|²+|R|²)` (→1 when the channel magnitudes match, →0 when the bin
  is panned to one side) and `phase = max(0, Re(L·conj R)/(|L||R|))` (→1 in-phase/mono,
  →0 out-of-phase); the kept spectrum is that weight × the mid `(L+R)/2`. `opts.minFreq`
  is a mild high-pass to trim centered kick/bass leak.
- **Feeds the SAME `transcribeChords`/`recognise` path** — an isolated vocal chart is just
  the existing Audio-mode pipeline run on the center-extracted signal, so Edit / all 6
  exporters / the Pro handoff work for free. No new plumbing.
- **UI (`AudioImport`, browser-only glue):** the decode path now keeps **both channels**
  (downsampled to 16 kHz) instead of pre-downmixing; a **🎤 Isolate vocals** toggle runs
  `extractCenterOffThread` (via `_engineRPC`, main-thread fallback — pure DSP, DOMParser-free
  so it's worker-safe) → the analysis buffer becomes the isolated center. Toggling re-runs
  without re-decoding (cached L/R). Playback stays the original mix (we only reconstruct the
  16 kHz analysis signal, not a full-rate stem).
- **Validated (`npm test`):** synthesized stereo with a **centered A4** + a **panned-left
  E4** → `extractCenter` keeps A (chroma pc9 > 0.9) and **drops the panned E** (pc4 < 0.15),
  and a purely centered signal reconstructs ~unchanged (energy ratio ~1.0, proves the ISTFT
  normalisation). Decode/playback stay device-only.
- **Edge-burst bug, fixed 2026-10-24.** Frames started at sample 0, so the first/last samples sat
  under only a window's near-zero tip and the overlap-add divided by ~1e-8. With the app's
  `minFreq: 100` high-pass that amplified the masked spectrum's leakage into a burst at the START of
  every isolated file: a 0.4-amplitude 110 Hz tone peaked at **1429** (44.1 kHz) / **41.7** (16 kHz),
  ~3× a guitar recording's whole energy. Frames now start `N−hop` before 0 and run past the end (same
  grid, interior unchanged; every sample gets the full overlap). The old identity test only looked at
  the middle of the signal; the new one checks the edges at 110/220/440 Hz with the high-pass on.
- **Not for Guitar → Tab (measured 2026-10-24, 30 GuitarSet tracks, the shipped int8 CRNN, fixed
  engine):** note F50 raw **83.27** → isolated **82.72** with the guitar centred, **82.72** with it
  panned (L 1 / R 0.35, where isolation also throws away 62 % of the guitar's energy). Meanwhile
  `harmonicClarity` went UP (0.676 → 0.683), so the **A/B clarity number does not predict tab
  accuracy** — it measures chord-shaped chroma, not whether notes survive. In a real mix it is worse
  than this test: isolation keeps the centred vocal/bass/kick and drops a panned guitar. For tab, use
  the raw recording or a separated guitar ("other") stem, with Isolate OFF.
- **HONEST LIMIT:** center extraction is an approximation — **centered non-vocal content
  (kick/snare/bass) leaks in**, and a mono file is a near-passthrough. True separation from
  any mix is an ML model (Demucs/MDX-class) = a Wave-4 bet against the iOS/Pages no-WASM-
  threads wall. This is the zero-dep 80/20 that works today on centered-vocal mixes.

#### A/B clarity — is isolation (or a heavy separator) worth it on THIS file? (2026-07-07)

Before betting on a 166 MB Demucs/MDX ONNX model, **measure whether even the free
center-extraction helps a given file** — that answer gates whether the ML path is worth
pursuing at all. **`harmonicClarity(samples, sampleRate, opts)`** (pure, reuses `pcmToChroma`)
scores how legible a signal's harmony is, 0..1: per energy-gated frame it takes the chroma's
**inverse participation ratio** `pr = (Σc)²/Σc²` (the effective # of lit pitch classes) →
`(12−pr)/11`, meaned over active frames. A clean chord concentrates energy in a few pcs
(high); drums/bleed/reverb spread it flat across 12 (low). It's a **RELATIVE** gauge — a
clean synth triad reads ~0.44 (spectral leakage sets a floor), noise ~0.19 — so the **delta**
between two versions of the same signal is the read, not the absolute.

- **UI (`AudioImport`):** a **⚖ A/B clarity** button (stereo files only) runs
  `harmonicClarityOffThread` on the raw downmix vs. the center-extracted signal and shows
  both + the % delta with a verdict: isolation helps here (worth 🎤, and if it's still not
  clean enough that's the case where a heavy separator might pay off) / isn't improving
  clarity (vocal not centered or already clean — a separator likely wouldn't help either).
- **Validated (`npm test`):** a clean triad reads higher than the same triad + broadband
  noise, noise reads lower than a chord, silence → 0, and the A/B on a **centered triad +
  left-panned noise** confirms `harmonicClarity(extractCenter(L,R)) > harmonicClarity(downmix)`
  — i.e. the metric detects isolation removing the panned mud.
- **Purpose:** this is the decision instrument for the Demucs question — run it on real
  material first; if center-extraction already clears the harmony, the heavy model isn't
  needed; if isolation helps but isn't enough, that's the evidence to justify the ML bet.

**Audio → editable chart + export (2026-06-20).** A chordal stem no longer dead-ends at a
timeline: **`audioEventsToScore(events, { bpm, beatsPerBar })`** (pure, tested) quantises
the timed chord events onto a beat grid → the SAME score shape every parser emits
(`source:"audio"`, carries voiced `midis` from `detectChord`/`recognise`). So the Audio
mode renders the recognised stem through the **full `ChartPanel`** — Edit, transpose,
**all 6 exporters, and the → Chord Sheet Maker Pro handoff** work for free. A **♩=bpm +
time-sig control** re-quantises live (no re-analysis) so the user lines the bars up; no
tempo *detection* yet (beat-tracking is the next DSP step). Tests: events at 120bpm →
`C G | Am` with correct beats, voiced midis carried, exports to CSMPN/MIDI, and the bpm
changes the bar count. Remaining: tempo/beat detection, and optional **two-stem fusion**
(a bass stem for the root + a chordal stem for the quality).

#### Killing the false N.C. bars (2026-08-01)

An audio-decoded chart came back littered with `N.C.` bars. Diagnosed against the real
Peg stem, they were **two unrelated bugs**, neither of them "the audio had no harmony":

**1. A sustain was exported as "no chord" (`audioEventsToScore`).** Bars were keyed off
chord **onsets** only, so every bar inside a multi-bar hold had no event and exported as
`N.C.` — at 160 bpm that was **9 of 14** N.C. bars. A bar with no onset but *covered* by a
sustaining event now carries that event at beat 0, flagged `held`. `scoreToCSMPN` then
collapses it to `%` (simile) via its existing prev-cell rule, and playback/MIDI/ABC
sustain instead of dropping to silence. A bar **no** event covers is still left empty —
genuinely unlabelled must stay honestly N.C. Unconditional (it's a data-loss bug, not a
feature).

**2. `recoverChordGaps`** (new, **opt-in** via `recoverGaps`; the Audio panel passes it) —
a guarded second look at the spans the main pass left unlabelled. Most are not silence:
the chord's 3rd/5th sat under `pickThreshold` (0.4) after harmonic suppression, or the run
lost the sub-`minDurSec` blip filter.

The **design mistake worth not repeating**: v1 averaged the chroma over the *whole* gap.
A gap is often 2–3 s and spans a chord CHANGE, so the average is a blend of two chords —
Peg's five surviving gaps scored **0.33–0.44** confidence, below any honest floor, and
recovered nothing. It now re-labels the gap **frame by frame** with the same smoothed
sliding window the main pass uses, then collapses runs; the constituent runs read
0.55–0.75. Guardrails (each revert-tested — removing it fails a specific test):
- the span must carry real sound (`recoverMinVoiced` of non-gated frames) → a rest stays a rest;
- the smoothing window is **clamped inside the gap**, so a neighbour's chroma can never
  bleed across the boundary and be re-emitted as "recovered";
- each run must clear `recoverMinConfidence` (mean Jaccard, 0.45) **and** last at least
  `minDurSec` — the *same* blip filter the main pass applies, so recovery can never emit a
  label the primary path would have discarded;
- only gaps ≥ `recoverMinGapSec` (1.5 s) are considered. A short gap just leaves the
  previous chord ringing — it never stranded a bar, so filling it buys nothing and costs a
  spurious change. **Without this guard Peg went 227 → 341 chord slots** (bars like
  `Bb7_Bb7_A7_A_E7sus4_Bb7_C7`) to remove five N.C. bars — unusable.

Measured on the real Peg stem (the user's own isolated-instrument split), both fixes:

| bpm | N.C. bars before → after | chord slots before → after |
|-----|--------------------------|----------------------------|
| 100 | 5 → **1**  | 227 → 233 |
| 110 | 6 → **1**  | 228 → 233 |
| 120 | 5 → **3**  | 227 → 232 |
| 140 | 11 → **3** | 233 → 236 |
| 160 | 17 → **5** | 239 → 243 |

~70–80% fewer N.C. bars for ~2% more chord slots, and **zero** remaining N.C. bars are
held-over — every survivor is a span where the chroma genuinely never settles (the label
flips every 0.26 s). **That is the honest floor: naming those would be inventing.** Do not
chase them by lowering the confidence floor or the min-duration — that is exactly the
chord-soup regression measured above.

### Beat tracking + beat-synchronous Viterbi decoding (2026-08-02)

The two things the audio decoder was missing that every serious chord-recognition
system has. Both pure DSP/DP — no model, no deps, iOS-safe.

**1. Beat tracking (`detectBeats`).** There was NO tempo detection: `audioEventsToScore`
quantised onto a grid the user dialled in by hand, so the whole bar structure hung off a
guess — the SAME Peg analysis gave 5 N.C. bars at 120bpm and 17 at 160bpm, identical
audio and chords. Classic Ellis pipeline: spectral-flux `onsetEnvelope` →
`estimateTempo` (autocorrelation × a log-Gaussian tempo prior, which is what stops it
locking to half/double time) → `trackBeats` (DP over onset strength + a log-ratio
tempo-deviation penalty). Reads **117.7bpm on Peg, whose .gp4 says 117** (0.6% error).

  **The load-bearing detail:** the onset envelope is normalised to **unit std**. That is
  not cosmetic — `tightness` trades onset strength against tempo steadiness, so they must
  share a scale. Un-normalised, a loud mix makes onset strength dwarf the penalty and the
  DP packs beats at half the period: Peg *reported* 117bpm while laying **685 beats in
  240s (=171bpm)**. Guarded by a test that asserts beat spacing matches reported tempo.

**2. Beat-synchronous chroma + Viterbi (`transcribeChordsBeatSync`).** The sliding path
labels each window independently and collapses identical neighbours — nothing in it knows
chords LAST, which is why an ambiguous span flips every 0.26s (`Bb7 · C#7 · Bb7 · E7 ·
Edim · Eb7 …`, no run confident). No confidence floor fixes that; the problem isn't the
threshold, it's that there's no continuity model. So: average chroma **between beats**
(`beatSegments`) and decode the whole sequence with **Viterbi** over (root × quality)
states plus a no-chord state (`viterbiChords`). Transition is uniform-except-self, so the
recursion is O(T·S) not O(T·S²). Every chord boundary lands on a beat by construction.

**3. Bass-register chroma for the ROOT.** `beatSegments` computes a SECOND chroma over
40–250Hz with no harmonic suppression. The summed full-spectrum chroma says which pitch
classes sound but not which is the root; the bass says exactly that. Emission = cosine to
the chord template + `bassWeight` × (bass evidence for that root). **Too much hurts** —
the bass walks and plays passing tones; measured optimum 0.15 (0.4 and 0.6 both regress).

**Measured — the honest way.** Ground truth is the real `Steely Dan - Peg.gp4` rhythm
guitar, **time-aligned to the MP3 with the existing DTW aligner** (confidence 0.70, well
above the 0.35 adoption bar), then sampled every 0.1s MIREX-style:

| method | covered | root % | majmin % | events |
|---|---|---|---|---|
| sliding window | 61% | 25.8 | 24.8 | 231 |
| **beat-sync + Viterbi** | **100%** | **38.7** | **35.8** | 226 |
| **+ key prior** | **100%** | **40.2** | **37.4** | 222 |
| **+ HPSS** | **100%** | **53.0** | **51.4** | 132 |

+50% relative root accuracy, +44% majmin, and full coverage. Tuned defaults
`changePenalty 0.08` / `bassWeight 0.15` come from sweeping both against that metric.

**Do not tune against "% of decoded time that is a chord the tune actually uses"** — that
metric *rewards over-smoothing* (one 62-second `Em7` scores brilliantly on it). It's why
the first sweep looked best at `changePenalty 0.28`, which produced 32 events for a
240-second track. Only the time-aligned frame-level metric distinguishes them.

**`analyzeAudioChords`** is the panel entry point: beat-sync with an automatic
sliding-window fallback when no pulse is found, returning `{ events, bpm, beats, method }`
— so **the ♩= control is filled in from the audio** instead of guessed. Runs off-thread
(`analyzeChordsOffThread`, main-thread fallback). ~2s for a 4-minute stem in Node.

**4. Key prior (second pass).** A tune mostly uses chords built from its scale. Decode
once, read the key off THAT with the existing validated `analyzeKey`, then re-decode with
a diatonic bonus scored as the FRACTION of the chord's pitch classes in the key's scale —
no chord-function table, so it handles 7ths/extensions and *tips* rather than bans (a real
secondary dominant still wins if the audio supports it). Skipped when the key reading is
weak (`keyMinConfidence` 0.5), so a modulating tune isn't forced into one key. Peg reads
**E minor, confidence 0.88**; measured gain root **38.7% → 40.2%**, majmin 35.8% → 37.4%
at the tuned `keyWeight` 0.1. Modest but consistent and free — and `analyzeAudioChords`
returns the detected `key` for the UI.

#### Narrow half-diminished bass rule + inversions in the beat-sync path (2026-08-02)

**`m6` vs `m7♭5`.** A minor-6 and the half-diminished 7th a minor-3rd below are the SAME
four pitch classes (`Am6` = A C E F# = `F#m7♭5`), and `m6` (rank 10) out-ranked `m7♭5`
(rank 12) — so the m6 reading always won. The **Tristan chord** (F B D# G#) read
`Abm6/F` instead of `Fø7`, and B D F A read `Dm6/B` instead of `Bø7`.

`recognise` now takes a **deliberately narrow** bass-priority tie-break: when the chord
reads as `m6` AND the bass is exactly root+9 (i.e. it is in root position as a half-
diminished), it is relabelled `m7♭5` on the bass. Only that one pair, only that one bass
relation, so no other quality's ranking moves — verified: major/m7/maj7/7/dim7 and the
long-standing `{C,E,G,A}`/C → `Am7/C` reading are all unchanged, and root-position `Am6`
/`Cm6` stay put. `opts.halfDimBass:false` restores the old behaviour.

This **deliberately changed two pinned corpus expectations** (Yardbird `Am6/F#` →
`F#m7♭5`, `Gm6/E` → `Em7♭5`). Both are the correct jazz reading — the iiø of a minor
ii–V — and `Am6/F#` is what a naive analyser emits.

**Inversions in beat-sync.** The sliding path produced slash chords (via `recognise`'s
bass rule) but `transcribeChordsBeatSync` emitted plain root-position symbols — a real
loss for a fake book. It now names the inversion from the run's dominant bass pitch
class, **only when that pc is a chord tone**, which is what stops a walking/passing bass
inventing a slash. 58 of Peg's 222 events carry an inversion. `opts.slash:false` disables.

**Bass resolution depends on the sample rate — don't test this at 44.1k.** The panel
downsamples to 16k before analysis; a 4096-pt FFT gives 3.9Hz bins there but 10.8Hz at
44.1k, where E2 (82.4Hz) and F2 (87.3Hz) fall in the SAME bin and the bass band cannot
tell them apart. A fixture written at this test file's 44.1k SR reports an E2 bass as F —
a property of the fixture, not the code. The inversion tests pin 16k for that reason.

#### HPSS — drums out of the chroma before recognition (2026-08-02)

The single biggest remaining pure-DSP win. Sustained pitched content forms HORIZONTAL
ridges in a spectrogram; transients form VERTICAL ones. So a median along **time**
estimates the harmonic part, a median along **frequency** the percussive part, and a
soft Wiener mask splits them (Fitzgerald 2010). Drums otherwise dump broadband energy
into every chroma bin — and a kick/snare on the downbeat is exactly where a chord label
is most likely to be read.

`harmonicChromagram` does this and folds straight to chroma — **no resynthesis**, since
we only ever need the chroma. That also makes it *cheaper* than the per-frame path it
replaces, which recomputed an FFT per frame anyway. Default on for beat-sync
(`hpss:false` opts out).

| | root % | majmin % | events |
|---|---|---|---|
| before HPSS | 40.2 | 37.4 | 222 |
| **with HPSS** | **53.0** | **51.4** | 132 |

Note the event count also settles to 132 over 240s = 0.55 changes/s, right at the
one-chord-per-bar rate for a 117bpm 4/4 tune — cleaner chroma lets Viterbi hold.

**Kernel sizes were SWEPT, not guessed, and that mattered enormously.** The naive
defaults (0.4s time kernel / 17 bins) gave 42%; the plateau is **tk ≈ 21–23 frames
(~2.5s) / kf ≈ 9 bins** → 53%. The time kernel is stored in SECONDS (`hpssTimeSec`) so
it adapts to `hopSec`. Swept on ONE file, so treat the exact numbers as a plateau centre,
not a global optimum.

**Performance:** the median is the hot path (~1M calls for a 4-minute track). Insertion
sort into a preallocated buffer instead of `slice()+sort(comparator)` took it from 11.2s
to **3.2s**, byte-identical output — no per-call allocation, no comparator dispatch.

#### HPSS also feeds the Play-Along aligner (2026-08-02)

`pcmChromaSequence` takes an opt-in `hpss`, so the DTW aligner behind Play-Along can use
the same drum-suppressed chroma. Engine default stays **off** (the aligner's behaviour is
pinned by tests); the UI call site passes `hpss:true`.

Measured on the real Peg stem against its `.gp4`:

| chart | plain | HPSS |
|---|---|---|
| correct (rhythm guitar) | 0.697 | **0.753** |
| Electric Piano | 0.656 | 0.696 |
| Bass guitar | 0.522 | 0.568 |
| transposed +6 (wrong) | 0.504 | 0.483 |
| transposed +1 (wrong) | 0.594 | 0.616 |
| **margin (correct − best wrong)** | 0.103 | **0.137** |

The margin widening is the part that matters — raising the true match alone would be
worthless if it raised false matches equally.

**Known limit, pre-existing and NOT introduced by HPSS:** a *near-miss* chart (the same
tune transposed a semitone) scores **0.616**, well above the 0.35 adoption threshold. So
the confidence gate catches a wholly wrong stem but not a near-miss. Raising the gate to
~0.65 would separate them on this file, but that is tuned on one file and risks rejecting
genuine-but-noisier takes — left alone deliberately; revisit with more real material.

#### Viterbi parameters were re-swept after HPSS and did NOT move

Worth recording so it isn't redone: `changePenalty 0.08`, `bassWeight 0.15`, `keyWeight
0.1` are all still at their optima on the cleaner post-HPSS chroma. One number did change
meaning though — **`bassWeight:0` now costs 9 points** (53.0% → 43.8% root), where before
HPSS the bass term was worth ~3. Drum suppression makes the bass band far more
informative, so the two changes compound.

#### Tuning correction was measured and is NOT worth it

Recordings drift from A=440, which would smear chroma bins. Measured deviation via
parabolic-interpolated spectral peaks: Peg **−4.9 cents**, blues **−7.2**, Wagner
**+3.5**. All far inside a semitone (100 cents), so the nearest-semitone binning is
unaffected. Don't build tuning correction for this material.

#### Downbeat detection was tried and DOES NOT work with pure-DSP cues — don't re-derive it

Beat tracking finds the pulse but not where **bar one** is, so barlines can sit a beat or
two off even when the chords are right. Two principled cues were implemented and measured
against real files; **both are near-chance, and the work was reverted rather than shipped.**

1. **Harmonic cue** ("chords change on downbeats"). Measured phase distribution of chord
   changes across the 4 beat positions on the Peg stem:
   - our decoded chords: **26% / 16% / 31% / 27%** (25% = chance)
   - the **time-aligned ground-truth** `.gp4` chords: **22% / 20% / 29% / 30%**

   The premise is simply false for this music — Peg's harmonic rhythm puts changes on
   beat 3 as often as beat 1. Note the ground truth is barely better than our decode, so
   this is NOT a "our chords are too noisy" problem; the cue itself carries no phase.

2. **Percussive cue** (downbeats are louder). Per-beat band energy by phase, same file:
   - kick 40–120 Hz: 73/99/**100**/74 → peak at phase 2
   - low 120–250 Hz: 87/**100**/97/91 → peak at phase 1
   - snare/hat 2–6 kHz: 98/98/91/**100** → peak at phase 3

   Three bands, three different answers. No coherent downbeat.

Across all three real files the resulting confidence was Peg **0.081**, Wagner **0.027**,
blues **0.286** — and the blues "success" is a false positive: its change distribution
(22/19/30/29) is no better than the others, the score just cleared an arbitrary threshold
on the energy term. A confident-but-wrong barline is **worse than none**, because it
shifts every bar in the chart.

**Conclusion:** modern downbeat trackers are learned models (RNN/CNN over spectral flux +
chroma), not DSP heuristics, and that is why. If downbeats are wanted, that is the route —
along the same seam as the `basic-pitch` note model. Do not bolt a phase-guesser onto the
beat tracker.
**Shipped (2026-10-25) as the learned route:** `beat_this` (CPJKU, **MIT code + weights**), the tracker
Muscriptor v0.4.0 uses — the on-demand **🥁 Find bar 1 (ML)** in Tempo & bars. Passed the real-audio gate
on GuitarSet's held-out solos (beat F 46.9 → 75.6, downbeat F 54.1). See "Beat grid, tempo map, …" below.

**Honest limits.** This does not rescue a dense full mix — the Wagner prelude labels 96%
of its duration but the vocabulary histogram still reads like mush being force-named.
Isolated stems remain the sweet spot. And 38.7% root accuracy is well under the 70–80%
published systems reach on pop: the remaining gap is a key/harmony prior, downbeat
detection, and the fact that the ground truth here is one partial rhythm-guitar part.

### SynHarmonics v2 — isolated-stem chord recognition, now the DEFAULT (2026-10-21)

The *SynHarmonics Engine v2.0* spec (an expert critique of a v1.0 proposal) applied to this
app's constraints. **Full write-up, ablations and the spec-by-spec mapping: `docs/SYNHARMONICS-V2.md`.**
`analyzeAudioChords` now routes to **`analyzeAudioChordsV2`** by default; `engine:"v1"` keeps
the HPSS-chroma + Viterbi path described above **byte-identical** (all its tests still pin it).
The legacy sliding-window knobs (`hopSec/smoothSec/recoverGaps`) are v1-only — the UI no
longer sends them.

- **Benchmark first (v2 §8 "falsifiable").** `tests/bench` renders 28 comp/rhythm tracks from
  the repo's GP files as isolated stems (exact-pitch Karplus–Strong guitar, inharmonic piano,
  organ) × 5 conditions (clean / 20 dB noise / RT60 1.4 s room / +40¢ / drum+bass bleed),
  ground truth = the oracle's name for the NOTATED voicing, MIREX-style metrics. **Even indices
  = dev (all tuning), odd = test (reported only).** `npm run bench`, `npm run bench:calib`.
  Held-out result: **root 54→76, majmin 47→76, sevenths 42→70, exact pcs 38→65, bass 43→75,
  seg 72→81**; under +40¢ detune v1 majmin collapses to 42, v2 holds 80. ~1% real-time.
- **Stage A front-end** (`resampleTo`, `logFreqSpectrogram`, `nnlsChromagram`): Kaiser-sinc
  resampling (the UI's old box-average `dsChan` aliased a 15 kHz tone into the chroma band at
  −3…−10 dB) → 3 bins/semitone log-freq spectrogram (0.25 s window) → HPSS in log-freq (0.6 s ×
  13 bins; the v1 2.5 s kernel smeared fast changes) → **global tuning** from parabolic peak
  interpolation as a circular mean, **shrunk by its reliability R** (in-tune instruments R ≈
  0.6–1; vibrato vocals 0.04–0.3 — don't re-centre the grid on a singer's drift) → **NNLS**
  note transcription (s = 0.8, Lawson–Hanson on the Gram matrix) → **bass** = lowest real
  note, with a **sub-octave guard** (energy required at the candidate's own fundamental — NNLS
  activates phantom notes an octave down) → **treble** = NNLS blended 50/50 with raw harmonic
  salience.
- **Stage C** (`chordStatesV2`, `hmmChordDecode`): HMM over root × quality × **bass** — chord-
  tone inversions AND triads over a foreign bass (`F#m/G`, `Bb/C`) are STATES, not a post-hoc
  relabel; Viterbi for the labels, forward–backward for per-beat posteriors; τ = 0.05 fitted on
  dev → **held-out ECE 5.2%** (p ≥ 0.7 → 93% right, p < 0.3 → 22%). Events gain `confidence`
  (`1−H/logK`), `prob`, `alternatives[]` (with voicings), `ambiguous` (prob < 0.4). Beat grid
  subdivided ×2; a **short silence (< 1 s) gets a flat emission** so the chord carries across a
  staccato chop; a long one is N.C. (dB gate vs the 95th-percentile level, not a linear
  fraction of the peak — a strummed chord is still that chord at −30 dB).
- **UI** (browser glue): decode resamples via `resampleOffThread`; the readout shows a
  compensated tuning offset; **`ChordReview`** (v2 §7 progressive disclosure) lists only the
  uncertain chords with ▶ seek + one-tap alternatives (edits the source event → the chart
  re-quantises and every export carries it); `LeadSheetView` fades uncertain chords with a `?`.
  Smoke-tested in headless Chromium (real app, real WAV, +30¢ file read as +28¢).

**Measured findings — do not re-derive:**
- **NNLS alone is NOT the win.** It kills phantom overtones (Bb's 3rd harmonic ≠ F) but explains
  a triad's REAL 5th as its root's 3rd harmonic → loses 7th/extension detail. The treble blend
  beat NNLS-only on held-out by +3.3 majmin / +4.0 sevenths; bass stays NNLS (+6 bass vs salience).
- Biggest single gains (held-out ablation): inversion states (root +11), sub-octave guard
  (bass +18), lowest-note bass (+6), tuning (sevenths +3.4), subdivision (root +2.5), foreign
  slash states (root +1.9), power-chord prior (majmin +1.4 — a guitar voicing doubles root+5th
  and sounds the 3rd once, so raw cosine says "5").
- **Stage D repetition smoothing (`repetition:true`) stays OPT-IN**: ~+1 sevenths but −1.0…−1.3
  seg on BOTH splits; its first, short-context version cost a 12-bar blues 6 points (bars
  sharing a groove but not a chord borrow each other's evidence).
- **Guide-tone template weights do NOT help — measured 2026-10-26** (`opts.toneWeights`, opt-in,
  absent = byte-identical). DEV, root / majmin / sevenths, baseline 77.8 / 79.5 / 73.6: 3rd+7th ×1.2 &
  5th ×0.7 → 67.5 / 69.2 / 63.3; 5th ×0.7 alone → 70.6; 3rd+7th ×1.2 → 75.6; 7th ×1.25 → 76.1 (sevenths
  −3.4); root ×1.2 → 75.6; colour ×0.8 → 77.4. The other direction, 5th ×1.15, won +0.4 root on dev and
  LOST −0.4 on the held-out half (76.3 → 75.9). The perfect 5th is the most robust spectral evidence (the
  root's 3rd harmonic reinforces it) and it is what separates C from Em/Am; the 3rd and 7th are where the
  audio is noisiest. Uniform stays. Re-check only on real recordings (`docs/CALIBRATION-AUDIO.md` S4).
- Chordino's spectral **whitening** cost 6–8 majmin here (default off, `whitenBins`); its
  **phase tuning estimator** had a −11¢ bias from the linear→log fold (replaced); a
  **frame-grid** (beatless) decoder lost ~1 point to the subdivided beat grid; Ellis **TPS2/
  TPS3** tempo scoring moved tempo Acc2 only 18→19–20/28 (not shipped — sustained comping is
  genuinely tempo-ambiguous: bar-rate and 4/3 locks).
- The engine caught two **benchmark** bugs: a Karplus–Strong delay 2 samples long (every
  rendered guitar note flat, read as −12¢) and backwards piano inharmonicity. Both fixed and
  the corpus re-rendered before any reported number. If you touch the synths, re-render
  (`rm -rf tests/bench/.cache`).

**Honest limits:** the bench stems are synthetic (deltas are the read, absolutes optimistic);
real VOCAL stems are flagged mostly uncertain — correctly — the vocal path is still Voices (ML);
heavy bleed is the hardest condition (majmin 73); no learned TCN/re-ranker (no training audio,
iOS/Pages wall) — a learned front-end only has to emit the same `{chroma, bass}` frames;
Stage E fingering DP: built later as `fingerScore` (see "Audio → TAB engine"); audio CHORD charts
carry no `{tab}` yet (their AlphaTex export fingers them on the way out); the 🎸 Guitar → Tab chart is fingered.

### v2.1 — batch review, ⚡ Auto, stems → per-instrument charts, live capture (2026-10-22)

Full write-up: `docs/SYNHARMONICS-V2.md` §8. All engine pieces pure + headless-tested; the
separator and capture are browser glue (device check remains for the real model).

- **Batch review** (`ChordReview`): per-row checkbox + radio choice among the decoder's own
  candidates; **Select all / Commit selected / Commit all** via the pure `commitChordChoices`
  (only the event's candidates are accepted; the replaced label stays an alternative).
  **⚡ Auto** (`autoResolveChords` / `reopenAutoChords`, `localStorage["ttp:autoPick"]`)
  commits the decoder's MAP choice for every uncertain chord, still listed as "auto".
  Auto is NOT a second model: uncertain chords are ~10–12% of the timeline and a perfect
  re-ranker among the alternatives could add ≤ ~2.5 points (`tests/bench/ambig.mjs`).
- **Noise-floor rests** (`transcribeChordsV2`): a beat is also a rest when ≥ 12 dB under the
  loud passages AND its chroma is flat (normalised entropy ≥ 0.97 — noise 0.99–1.00, real chords
  0.68–0.83). Fixed hiss-in-rests decoding as `Em7` (a 54%-rest pad: 98% clean → 43% noisy).
  Held-out +0.6 majmin / +0.9 sevenths. Now: **root 76.1 · majmin 77.0 · sevenths 70.9**.
- **Measured and NOT shipped — do not re-derive:** a transposition-invariant chord bigram
  LM trained on the repo's GP corpus as the HMM jump weight. Dev "+1.4 majmin" was leakage
  (trained on the dev songs); trained clean it was neutral on dev, **−1.9 root held-out**.
- **`chartsFromStems`** (engine): ONE beat grid tracked on the drum stem (fallback: the harmonic
  stems) shared by every chart + the same ♩= → bars align across instruments. Band chart from
  the harmonic stems; per-stem chord charts; bass + vocal YIN note lines; drums via
  **semi-adaptive NMF** (`transcribeDrums`: kick/snare/hat templates — a per-band detector
  fails physically, every drum reaches every band) → `drumPattern` (16th grid) → `drumHitsToMidi`
  (GM ch.10). `stemRoleFromName` maps Moises/Demucs/LALAL/Spleeter names. `encodeWav16` for stem
  downloads. **Measured** (`bench/stems.mjs`): mix decoded directly 54/58 root/majmin → perfect
  stems 76/76 → −12 dB-leaky stems 65/68: separation is the biggest lever on a full mix.
  **Bass-stem fusion is opt-in** (`bassFusion:true`): ±1 with perfect stems, −2…−3 leaky.
  Drums (rendered kit, full rate): kick F 98 · snare 97 · hat 99 — same synthetic kit for tuning
  and scoring, so optimistic; ghost notes < 0.4 of the local peak are dropped. **Transcribe drums
  from the FULL-rate stem** (`opts.fullRate`) — hats live above the 16 kHz analysis Nyquist.
- **Separator** (`stem-model.js` → `stem-worker.js` → `stem-model-core.js`, `vendor/`):
  `window.TTP_STEM_MODEL(L, R, sr, {onProgress})` → `{ stems:{vocals,drums,bass,other} }` at the
  input rate. SCNet (MIT weights, 13 MB int8, pinned HF revision + **SHA-256 checked** by the
  vendored MIT `@audio/neural-separate@0.7.0` bundle, then Cache-API cached); **every WASM session is
  ours, on ONNX Runtime Web 1.23.2** (pinned on jsDelivr — see "Third on-device failure" below; the
  bundle's own 1.30.0 loader is used only for WebGPU, which is never chosen on Safari/iOS); WebGPU
  else single-thread WASM; module Worker (main-thread fallback);
  60 s blocks with 1.5 s cross-faded context (bounded memory on phones). htdemucs is research-
  only → never shipped. **Only 4 stems** — no openly-licensed model splits guitar from keys;
  Moises stems can be imported for that (`📂 Import stems`, no `accept` filter). "Matches
  Moises" cannot be claimed (proprietary); SCNet is htdemucs-class on MUSDB18.
  The vendor bundle is esbuild output of the npm packages with ORT externalised to jsDelivr —
  rebuild the same way, don't hand-edit it.
  - **First device run failed — fixed 2026-10-22.** iPad Safari: *"undefined is not a function
    (near '...separate...')"*. The core destructured `{ default: separate }`, but the bundle's
    API is the **named** export (`export { REVISIONS, models, separate }`). It shipped because
    the browser e2e stubbed the bundle with a *default* export — the stub agreed with the bug.
    Now `resolveSeparate(mod)` binds the named export (readable error if a rebuild changes
    shape), `ensureCacheUsable()` hides a Cache API whose `open()` rejects (some private modes —
    the library awaits it with no fallback), and the UI only blames memory for memory errors.
    **Guard:** `npm test` drives `separateInBlocks` through the REAL vendored library with only
    the ONNX session faked (the library's `session` hook; a fixed spectral mask, so stems must
    equal mask × input and sum back to the mix — measured ~4e-8, which also proves the 60 s
    block cross-fade). Note the bundle reads `process.release.name` once at load, so the test
    spoofs it before the first import. The fake mirrors the model card's real I/O (`mix_spec`
    [1,4,2049,476] in → `stems_spec` [1,16,2049,476] out, drums/bass/other/vocals × ch × re/im —
    read via the Hugging Face connector, which also confirmed the 12,900,277-byte file and its
    SHA-256 match the pin; the connector can't deliver binaries, so the weights themselves still
    need `huggingface.co` + **`us.aws.cdn.hf.co`** (HF 302-redirects the file to its Xet CDN;
    `cdn-lfs.huggingface.co` is not used) + `cdn.jsdelivr.net` allowed in the environment's
    network). **Lesson: never stub the module whose binding you're testing** — fake below it
    (the session), not at it.
  - **First REAL run — measured 2026-10-22** (`tests/bench/scnet-e2e.mjs`: the actual app in
    headless Chromium, real vendor bundle + worker + pinned weights + ORT 1.30.0, NO stubs; only
    the boot CDNs esm.sh/unpkg served locally). Mix = 3 GP songs × ~33 s (Peg · Black Cow · Kid
    Charlemagne) rendered as comp + bass + drums stems, panned, summed (99.9 s). Single-thread
    WASM (no COOP/COEP on Pages), 4-core Linux container:
    - **Speed: 6.0× real time** — 601 s for 99.9 s of audio, **~6 min per minute of song** (a
      16 s clip: 6.9×, fixed per-chunk overhead). A 4-minute song ≈ 24 min on this CPU; phones
      are likely slower. WebGPU not measured (no GPU in the container).
    - **Memory: peak +1.96 GB** over the page baseline (2.13 GB in one process) for 100 s; a 16 s
      clip already peaks at +1.5 GB. It's the model's working set for its fixed 11 s window
      (`mix_spec` frames = 476), not clip length, and the library already disables ORT's memory
      arena + memory pattern — there is no cheap lever *at this window size*. **The owner's iPhone
      was killed ~5% into the first split** (the page reloads) — fixed by the low-memory model
      below.
    - **SDR** (global / median 1 s frame): drums **16.7 / 20.2 dB**, bass **22.5 / 24.7**, other
      **15.2 / 15.4**; the empty vocals stem holds −51 dB of the mix; stems sum back to the mix
      within −21 dB. Synthetic, clean, unmastered stems — out of MUSDB's distribution in the easy
      direction, so these are NOT comparable to the published 9.4/8.4/6.2 dB; they show the
      pipeline is correct, not how a real record will separate.
    - **Charts from the separated stems** (per song, then averaged — songs differ in tempo):
      all 5 tabs render (band · other · bass · vocals · drums), tempo exact per song (117.7 /
      92.3 / 98.4), bass-line note counts = the perfect-stem ones (15/17, 44/43, 94/94), drums
      F kick 93 · snare 96 · hat 95. Band chart root/majmin/sevenths **56.7 / 58.7 / 45.5**
      vs perfect stems 65.2 / 64.1 / 51.0 vs the mix decoded directly 51.6 / 54.3 / 37.8 —
      separation beats the mix on every metric. The ~5-point gap to perfect is within the
      decoder's sensitivity on 40 s clips: adding ANY −16 dB leak to the perfect comp stem moves a
      song ±10–15 points (bass leak raised Peg 70.8 → 85.5; drums dropped Black Cow 55.6 → 43.2).
      `bassFusion` on separated stems: 58.3 vs 58.7 off — stays off.
    - **Bug found + fixed: the progress/ETA lied.** The library calls `progress({chunk: i+1})`
      BEFORE running chunk i, so the core reported chunks *started* — "4% · ~3 min left" with 10
      min to go — and the ETA only recomputed on a progress event (one chunk ≈ 20–70 s), then
      lingered as "~1 min left" through charting. Now: chunks *completed*, pure `progressEta`
      (rate to the last event minus the time since), a 1 s UI tick, cleared when charting starts.
      Verified in the real run: 20% → "~2 min left" with 100 s to go, 40% → "~1 min" with 77 s.
      `npm test` fails on the old formula (first event "0.25 done after 0 model runs").
    - **Bench bug found (not the app):** the bench's "bass" was the guitar Karplus–Strong pluck an
      octave down — its pick-position comb leaves 2% of the energy below 150 Hz, so SCNet filed it
      under "other" (bass SDR 0.4 dB) and even the perfect stem transcribed badly. `lib.mjs` now
      has a fundamental-dominant `bassNote` voice. A bench bass must have a bass's spectrum.
    - Re-score saved stems without the 10-min browser run: `--reuse <run dir>` (+ `--chart-opts`).
  - **Phones — low-memory SCNet (2026-10-22, #109/#110).** Report: on iPhone the split reaches ~5%
    ("~8 min left") and the page reloads = iOS killing the tab. Native stem apps work because they
    run a phone-sized model on the Neural Engine; a web page can't, so OUR run had to fit.
    - **Root cause, measured:** one run of the shipped graph needs ~1.3 GB of activations (native
      ORT 1.32 GB peak) because its input is a FIXED 11 s window `[1,4,2049,476]`.
    - **The fix is the same network at a 2.8 s window.** The graph's time-axis block is an
      orthonormal rfft/irfft written as MatMuls with FIXED DFT matrices (`_7d/_7e` fwd, `_71/_73`
      inv) plus 22 shape constants baking in 476 frames / 239 bins. `scripts/scnet_reframe.py`
      checks the four matrices reproduce from the formula (< 4e-9), regenerates them for F=120,
      patches the shapes; **every learned weight is untouched**. Deterministic, pinned by SHA-256
      (`3a926ef9…d180`), 11.2 MB, `models/scnet-compact/` + NOTICE (MIT; the weights' author
      allows redistributing converted versions with attribution — starrytong/SCNet#35).
      Don't "just make the time axis dynamic": the Reshape/LSTM-state shapes and the DFT matrices
      all hard-code it — a dim_param edit fails at the first Reshape.
    - **Window sweep** (real library + onnxruntime-web 1.30.0 WASM, 1 thread, first 20 s of the bench
      mix; drums/bass/other SDR, peak RSS): 11 s 13.6/19.4/13.5 dB 1799 MB · 5.5 s 13.0/16.7/12.7
      1244 MB · **2.8 s 11.7/16.6/12.0 922 MB** · 1.4 s 10.6/14.3/11.4 674 MB. step 0.25 recovers ~1 dB
      at 2× compute — not taken. Graph optimisation OFF saves ~200 MB (its weight pre-packing) and is
      not slower here.
    - **Core (`compact: true`):** loads the model same-origin, SHA-256-checked, Cache-API-cached
      (`compactModelBytes` — a corrupt cached copy is evicted); ONE ORT session reused across blocks
      (`compactSession`; the library's per-block `free()` is a no-op, `release()` once at the end);
      no arena / mem-pattern / graph-opt; 30 s blocks; passes `segment = (F−1)·hop` because the
      library's SCNet preset otherwise forces 11 s. On by default on iPhone/iPad (`isAppleMobile`,
      incl. iPadOS's Mac UA + touch); UI **📱 Low-memory** toggle, remembered per device.
    - **The stem worker is ended after each split** — a WASM heap never shrinks, and the page sat
      ~650 MB higher through charting with it alive.
    - **Crash rail:** a split marks itself in flight (`ttp:stems:inflight`); if iOS kills the tab, the
      next load says so and switches Low-memory on (or, if it was already on, suggests a shorter clip /
      Moises stems). A long song still decoding now says "still loading", not "Upload a song first".
    - **Real app, headless Chromium, low-memory** (peak increase over the page; full model in brackets):
      16 s **+652 MB** (+1525) · 100 s **+1107 MB** (+1962) · 220 s **+1002 MB** after the worker fix,
      1392 MB largest process. SDR at 220 s drums 16.0 · bass 19.4 · other 16.2 dB; band chart majmin
      **70.4** vs perfect stems 75.2 vs mix 63.0 — chart quality matches the full model (100 s: 59.4 vs
      58.7). Speed 5.2× real time (full: 6.0×). What's left is mostly full-length arrays (four stereo
      stems ≈ 1.4 MB per second of song) and the page's own copy of the decoded song.
    - **First iPhone run of low-memory mode failed at startup (fixed, #111):** "no available backend
      found. ERR: [wasm] RangeError: Out of memory", ~10 s in, before the model ran. ORT 1.30 ships ONE
      WASM build and it creates `new WebAssembly.Memory({ initial: 256, maximum: 65536, shared: true })`
      — a SHARED memory can't move, so Safari must reserve the whole **4 GiB** maximum of address space
      up front; on an iPhone whose page already holds a decoded song + its analyses (vocal isolation,
      A/B clarity, sections were all run in the report) that reservation fails. The model needs far
      less: measured in onnxruntime-web, the compact graph runs with the maximum capped at 1 GiB, 768,
      512 and **384 MiB** and fails at 256 MiB. `capWasmMemory()` (core, low-memory mode only, installed
      before ORT is imported) caps shared memories that ask for > 1 GiB and steps down 1 GiB → 768 →
      512 MiB if refused; below that the original RangeError surfaces. Everything else passes through.
      Verified: real app + real worker + real ORT under the cap → stems identical to the uncapped run
      (SDR to the hundredth). The OOM hint now says to reload and split straight after loading the song.
      **Don't remove the cap because it "works on desktop"** — desktop never has trouble reserving 4 GiB.
    - **Second on-device failure — ⚠ MIS-ATTRIBUTED, see the third one below.** (#112; reported on an
      iPad. "iPadOS 26" was an assumption, never confirmed.) After the cap, the split died at session
      creation: "Can't create a session … allocation_planner.cc:237 Could not find
      OrtValue with name '_sw'" (`_sw` = a `Pow` output in the graph). iOS/iPadOS 26 Safari has WebGPU, so
      `pickDevice` chose it, and ORT's WebGPU EP cannot build/run the graph with the optimiser OFF
      (which low-memory mode sets to save ~200 MB). Reproduced in headless Chromium on a SwiftShader
      WebGPU adapter: `disabled` fails (there at run time, on an f16 Cast); `basic`/`all` run and
      match WASM to 1e-7. Fix: `deviceFor(compact, picked)` — **low-memory mode always runs on WASM**
      (the measured path); and any WebGPU failure in `separateInBlocks` is retried once on WASM
      (`fellBackFrom: "webgpu"`). The UI no longer blames memory for an `allocation_planner` /
      "Can't create a session" error. WebGPU for the compact model (with the optimiser on) is untested
      on Apple GPUs — measure on a device before enabling it. **What #112 got wrong:** the SwiftShader
      repro failed at *run time* on an f16 Cast; the device failed at *session creation* with a missing
      value name. Those are different failures, and the device report was never reproduced — so the
      WASM-only change could not fix it, and it didn't (the next report, below).
    - **Third on-device failure — the real root cause: JavaScriptCore vs ORT ≥ 1.24 (fixed 2026-10-23).**
      With low-memory mode forced onto WASM (#112), the device still failed at session creation:
      "allocation_planner.cc:237 … Could not find OrtValue with name **'_pc'**" (the report before said
      '_sw'). The name changes on every attempt, and it is the exact signature of
      **microsoft/onnxruntime#33426**: ORT **1.24.1+** ships **Abseil 20250814**, whose `raw_hash_set`
      sign-extends a 16-bit per-table seed; JavaScriptCore's optimising tier on ARM64 drops the mask, so
      once a lookup function tiers up it hashes with a different seed than the inserts used and ORT
      can't find its own values (reporter's standalone repro, no ORT; WebKit bug 271866; reported fixed
      in Safari 17.5 — **so the owner's device is most likely on iOS/iPadOS < 17.5**, which also fits
      `pickDevice` never having had WebGPU there: Safari 17 has no `navigator.gpu`). Evidence gathered,
      not assumed: (1) the path in the device error, `/mnt/azure_nvme_temp/_work/1/s/onnxruntime/…`, is
      byte-for-byte the 1.30.0 WASM build's (1.23.2's says `/mnt/vss/…`); (2) ORT's own
      `cmake/deps.txt`: v1.23.2 → Abseil **20250512**, v1.24.1 and v1.30.0 → **20250814**; (3) both
      failing values feed a `ReduceMean`, but the graph is clean (no duplicate outputs, no subgraphs) and
      creates fine on V8 under every option and under WASM-memory caps down to 64 MiB — memory pressure
      gives a clean `std::bad_alloc` at run time, never this error. **Not reproducible here** (no ARM64
      JavaScriptCore in the container) — the device check remains.
      **Fix:** every WASM session in the app is now OURS, on ONNX Runtime Web **1.23.2's plain build**
      (`ORT_WASM_VERSION`, `wasmSession`, the library's `session` hook): the compact model as before, and
      now the full model too (`fullModelOf` reads the library's own pin — same HF URL, same SHA-256 —
      and `modelBytes` fetches + checks + caches it), so the bundle's 1.30.0 is never loaded for WASM.
      **Measured, `tests/bench/ort-pin.mjs`: 1.23.2 output is bit-identical to 1.30.0** for both models
      (max |Δ| = 0, reproduced twice), peak RSS 644–659 vs 624–651 MB (compact) / 1614–1615 vs 1554–1565 MB
      (full, ~4 % higher), steady-state run time within noise.
      WebGPU is **never chosen on WebKit** (`isWebKit` → `pickDevice` = wasm): ORT's JSEP/asyncify
      builds stall WebKit 26.2's OMG tier (microsoft/onnxruntime#26827; community fix = plain WASM
      build). The plain 1.23.2 build is also the smaller one (11.9 MB vs 14.2 MB; its largest function
      bodies are below the size #26827 found to spiral). `capWasmMemory` stays (1.23.2 also asks for a
      4 GiB shared maximum). If a future ORT release fixes #33426, re-run `ort-pin.mjs` before moving.
    - **Deploy stamp — a fix must actually reach the device (2026-10-23).** `index.html` fetches the UI
      `no-cache`, but the separator (`stem-model.js` → worker → core → vendor) loaded unversioned under
      GitHub Pages' `max-age=600`, so a phone could show the new UI's text while running a cached older
      core — which made it impossible to tell from a screenshot which code failed. `pages.yml` now stamps
      `stem-model.js?v=<commit>` (and fails the deploy if the stamp didn't land); `stem-model.js` passes
      the query to the worker and the core, the worker imports the core with its own query, the core
      stamps the vendor bundle. The model URL is deliberately NOT stamped (its Cache-API key must
      survive deploys). Verified in a real browser: `/stem-model.js?v=… /stem-worker.js?v=…
      /stem-model-core.js?v=… /vendor/neural-separate.mjs?v=…`.
    - **Every separation error now says what ran:** `envLabel` appends
      `[stems <build> · ORT <ver> <device> · Safari <x.y> · iOS <a.b>]` (iOS 26 freezes the UA's OS token
      at 18_6, so the Safari `Version/` — the WebKit release — is the number to read). The UI classifies
      on the message without the label, and gives the engine signature (`Could not find OrtValue` /
      `node_index_info` / `Failed to find args for kernel`) its own hint: a WebKit engine fault, update
      iOS/Safari, or import stems — not memory. `std::bad_alloc` (ORT's real OOM) now counts as memory.
    - **Real app, headless Chromium, iPad user agent, low-memory, 17.9 s Peg mix (2026-10-23):** device
      wasm, ORT fetched = `onnxruntime-web@1.23.2/dist/{ort.wasm.min.mjs, ort-wasm-simd-threaded.mjs,
      ort-wasm-simd-threaded.wasm}` and **zero** 1.30.0 requests; 3.9× real time; peak **+554 MB**;
      SDR drums 11.1 · bass 16.2 · other 11.8 dB; all 5 tabs; band majmin 71.1 (perfect stems 70.8).
      Same mix, desktop UA, Low-memory OFF (the full model, now also on our session): weights from the
      library's pinned HF revision (→ `us.aws.cdn.hf.co` Xet CDN), SHA check passed, ORT 1.23.2 only;
      5.9× real time; peak +1450 MB; SDR drums 13.9 · bass 19.2 · other 13.7 dB.
      (`tests/bench/scnet-e2e.mjs` gained `--ua` and `--stamp`; V8 still runs the WASM, so this checks
      the app's routing and the pinned runtime, not JavaScriptCore.)
    - **Device check that remains:** a real iPhone and iPad (iPadOS reports a Mac UA; `isAppleMobile` catches it via touch points, so low-memory mode is on by default there too). Any failure screenshot now carries
      the `[stems … · Safari … · iOS …]` label — read it before theorising. If "Could not find OrtValue" ever
      appears with `ORT 1.23.2` in the label, the #33426 diagnosis is wrong for that device (update iOS, and
      compare the Safari version against 17.5). Int16 stem storage shipped 2026-10-26 (see "Phone memory" below);
      WebGPU on WebKit stays off until measured on a device (#26827).
    - **Device report after #113 (2026-10-25): iPhone ✅ (slow but works); first-generation iPad Pro ❌ "freezes,
      then times out".** That iPad (A9X, 2015/16) is stuck on **iPadOS 16.7 = Safari 16.6**. Checked, not assumed:
      ORT 1.23.2 is built with **Emscripten 4.0.8** (`build_args.py`), whose `MIN_SAFARI_VERSION` is **15.0**, with no
      tail-call / relaxed-SIMD flags; WebAssembly SIMD is Safari **16.4+**; our JS/the bundle/ORT use nothing newer
      than Safari 15.4 (`Float16Array` is feature-detected). So it CAN run there — the problem is time and the page's
      lifecycle: an A9X core is ~3× slower than a current iPhone's, a song takes tens of minutes, iPadOS suspends a
      Safari tab when the screen auto-locks or Safari is backgrounded, and the loader then **retried a failed worker
      run on the MAIN thread** (any error mentioning "import/module/worker") — minutes of WASM on the page's thread
      freeze it until iOS kills it. Fixes (all also help the iPhone):
      - **No main-thread retry** once a worker exists (only a browser that can't construct a module worker falls back).
      - **Screen Wake Lock** for the split (Safari 16.4+; re-requested on `visibilitychange`, released after); if the
        page was hidden during a failed split the error says the split pauses in the background.
      - **Stages** (`opts.onStage`: library → model → runtime → separating, core → worker → page) shown before the
        first progress tick, a **stall warning** (quiet > max(3 min, 4× the device's own gap between progress
        events), naming the stage) and **✕ Cancel** (`cancelStems` / `TTP_STEM_CANCEL`: ends the worker; the promise
        rejects with `err.cancelled`, shown as "Split cancelled.", not an error).
      - **⚡ Faster** = `FAST_STEP` 0.75 (25 % window overlap), default ON when `isLegacyIOS` (Safari `Version/` < 17,
        or the OS token for other iOS browsers), remembered per device. Measured on the compact model (real library,
        ORT 1.23.2, 17 s mix with known stems): **5.5× → 3.7× real time (−34 %), same peak (922 MB max RSS), SDR
        −0.7 drums / −0.9 bass / −0.5 other dB.** A **1.4 s window (F=60)** was measured and REJECTED: −180 MB (742 MB)
        but −1.4 / −4.6 / −2.3 dB and barely faster — don't ship it unless a 2 GB device proves it necessary.
      - **Split a section** (Whole song / 30 / 60 / 90 s, from m:ss): the charts cover that part; the tracks carry
        `offsetSec`. On an A9X a 60 s section is the practical unit.
      - `opts.segment` overrides the compact segment (needed by any other window size; used by the sweep).
      Verified: `npm test` (stage order before the first progress, injected-session stages, a throwing stage callback
      can't break a split, FAST_STEP needs < 75 % of the runs, `isLegacyIOS` on iPadOS 16.7 mobile + desktop-class UAs /
      iOS 15 Chrome vs iOS 17 / 26 / Mac, cancel no-op, no main-thread retry, stage plumbing, wake-lock + section +
      cancel + stall + Faster UI guards; mutation-tested) and the real app in headless Chromium as an iPadOS 16.6
      Safari (UA + `platform` MacIntel + touch): Low-memory and Faster default on, stage text, Cancel → "Split
      cancelled." with the wake lock released, then a 30 s section split → all charts, wake lock 2 requested / 2
      released. **Device check that remains:** the iPad itself (V8, not JavaScriptCore, ran these). If it still
      stalls, the stall line names the stage — "starting the AI runtime" means JSC is compiling the 11.9 MB WASM.
- **Live capture** (`LiveCapture`): `🖥 Capture a tab` (getDisplayMedia, desktop Chrome/Edge,
  "Share tab audio") + `🎙 Record` (mic), raw PCM (ScriptProcessor — the one raw tap iOS
  still has), 15 min cap, silent-take = DRM message, → the SAME `loadBuffer` path as an upload.
  **Deliberately no YouTube/Spotify link downloader**: Spotify is DRM, YouTube's terms bar
  stream downloading, and a zero-server page can't fetch either. Don't add one.
- **Verified:** `npm test` (engine + contract guards) and a headless-Chromium end-to-end run of
  the real app with a stub separator (worker, progress, tabs, groove grid, MIDI, WAV, mixer,
  stem import roles, batch commit, Auto persistence, fake-mic capture) — 17/17. The real SCNet
  run is the device check that remains (HF is unreachable from the dev sandbox).

### Chord vocabulary — Pro / Basic / Full, for every chart (2026-10-25)

**The report:** "every stem or audio file comes back 6/9, sus2 and slash chords with unfamiliar bass
notes — I want maj7, maj9, m7♭5, 7♭9, dim7, what a professional chart uses." An outside diagnosis
blamed NNLS overtone attribution (the 9th harmonic read as an extension) and proposed raising
thresholds, filtering the voicing modal, and mapping muddy chords to 7♭9/dim7. **Measured before
changing anything, and the diagnosis was wrong:** on the repo's real stems 6/9 was 0–1.3 % of decoded
time; the noise was **slash chords at 21–43 %** (`Em7/B`, `Dmaj7/C#`, `Cmaj7/B`, `Asus4/E` — v2's
inversion STATES let the lowest note, often the 3rd of three singers, name every chord) plus sus2 at
6–7 %. The voicing modal only draws diagrams for a symbol already chosen; it decides nothing.
Posterior normalisation can't change a MAP label. Mapping muddy chords to 7♭9 would invent a dominant.

**What shipped — a vocabulary, defined as data** (`CHORD_VOCABULARIES` + `resolveChordVocabulary` in
`engine.tsx`; opt `vocabulary`, read by `chordStatesV2`, `recognise`, `chordStates`, so v2, v1,
sliding-window and `chartsFromStems` all honour it):
- `qualities` — the names the decoder may choose. A left-out quality is NOT mapped to anything: the
  decoder picks the best-fitting chord that IS allowed (C6/9 over C → `C`; A7♭9 needs its A in the bass,
  otherwise it's the dim7 — the bass decides, no rule needed).
- `inversions` — slashes that are WRITTEN (chart: `C/E`, `C/G`, `C7/E`, `C7/Bb`). **Minor triads are
  never written inverted** (the owner, on `C#m/E` ×11 in a grid: "a voicing would never be written
  like that … that's obviously a minor chord"): a minor triad over its 3rd or 5th is a hidden state,
  so C#-E-G# over E reads `C#m`.
- `hidden` — inversions DECODED but written in root position (`Cmaj7` over B reads `Cmaj7`). **Load-
  bearing:** with inversions simply removed from the state space, a 5th in the bass picked the wrong
  ROOT (`Dsus4/A` → `A7sus4`, −4.9 root on dev). Hidden states let the bass evidence point at the root
  without writing the slash. **Deliberately NOT hidden:** the 3rd of m7/m7♭5 and the 4th of sus4 —
  there the bass is itself the natural root (Am7 over C = **C6**, Bm7♭5 over D = Dm6, Gsus4 over C =
  Csus2), so the chord is read FROM the bass. Verified in the corpus: every such "Am7/C" is a tonic
  I6 (*Cheryl*: `Dm7 G7 "Am7/C" C7`; *Anthropology*: `"Gm7/Bb" G7 Cm7` = B♭6 VI7 ii) — the oracle
  only prefers the m7 name because `m7` out-ranks `6`.
- `foreign` — non-chord-tone basses charts actually write: major over the 2nd (`F/G`, `Bb/C`) and ♭7
  (`D/C`), minor over the ♭7 (`Am/G`).

`chart` (UI label "Pro") = `"" m 7 maj7 m7 m7♭5 dim dim7 sus4 7sus4 9 m9 m11 maj9 7♭9` (no 6/9, sus2, add9, 6, m6, 5, aug,
m(maj7), 7♯9). **6/9 → maj9 convention (owner's precedent, same day):** `writeAs` — qualities DETECTED but
written under another name. Chart detects `6/9` and `6` and writes them `maj9` / `maj7` (the tonic-
major chart convention: C6, C6/9, Cmaj7 are interchangeable tonic chords); Basic writes both `maj7`.
Detection still needs the 6th in the audio, so a plain triad is never promoted (tested; maj7+maj9
time on the corpus 4.6 → 7.7 %, real stems +0–2 points). The written chord carries the written
quality's voicing, so transpose/export agree. `opts.sixNine` = `maj9` (default) | `maj7` | `triad`
(don't detect 6 / 6/9 → plain triad); UI: a "6/9 →" select beside the picker (`useSixNine`,
`localStorage["ttp:sixNine"]`). A-C-E-G over C (the I6 voicing) now reads `Cmaj7`. `dim` stays: removing it cost −0.8 root (a real C° became Ab7/F#); `6`/`m6` measured +0.0
and the owner didn't want them. `basic` = `"" m 7 maj7 m7 m7♭5 dim7 sus4`, never a slash. `full` = all
qualities + every chord-tone inversion = **the engine default, byte-identical to before** (every pinned
test unchanged). **The UI defaults to `chart`**: `ChordVocabPicker` ("Chord names: Chart · Basic ·
Full", `useChordVocab`, `localStorage["ttp:chordVocab"]`, try/catch) replaces △ Simple in the Audio
panel and also sits above the stem-chart tabs; a change re-analyses (stems: re-charts the split stems,
never re-runs the separator). A hidden inversion's event voicing carries no bass note, so transpose
(which re-names from `midis`) can't revive the slash.

**Measured** (`tests/bench`, 28 tracks × 5 conditions; root / majmin / sevenths / pcs / written bass):

| truth named by | split | full | chart |
|---|---|---|---|
| full oracle | dev | 77.8 / 79.8 / 74.2 / 66.9 / 81.8 | 74.4 / 77.0 / 70.9 / 63.6 / 79.2 |
| full oracle | test | 75.6 / 76.5 / 70.6 / 65.8 / 74.5 | 73.4 / 74.8 / 69.9 / 64.5 / 66.2 |
| chart vocabulary | dev | 73.7 / 73.7 / 67.8 / 63.0 / 72.3 | **76.9 / 77.7 / 71.7 / 66.9 / 76.4** |
| chart vocabulary | test | 74.9 / 75.1 / 68.3 / 65.4 / 60.6 | 73.7 / 74.7 / 68.6 / 65.4 / **69.3** |

Against the full oracle chart "loses" 1–3 points, almost all renames to the same notes (`Bsus2` →
`F#sus4`, `Cm6` → `Am7♭5`) or the convention itself (`Am7/C` → `Cmaj7`, `C6/9` → `Cmaj9`). Scored at
the vocabulary level (`--gtvocab chart`, MIREX practice; the truth uses the same writeAs + bass-read
rules) chart beats full on dev by +3.2…+4.0 and is even on held-out (root −1.2, majmin −0.4,
sevenths +0.3), written bass +4 / +9. Versus `sixNine:"triad"` the convention is +1.6…+3.2 on dev and
+0…+0.4 held-out.
The one real held-out loss is a Steely Dan `F#m/G` (a notated foreign slash chart doesn't write; it
reads `Gmaj9`). **Real stems, share of decoded time that is a slash (full → chart → basic):** 25 or 6
to 4 42.6 → 23.8 → 0 %, backing vocals 41.6 → 22.8 → 0, Peg vocals 39.5 → 21.2 → 0, Heart of Rock & Roll
21.1 → 9.9 → 0; sus2 / 6/9 / add9 (up to 8.5 % in full) → 0 in chart and basic. Real app (headless
Chromium, 390 px, `bench/vocab-e2e.mjs`): backing-vocal stem 24 → 13 → 0 slashed chords of 51, choice
survives a reload.

**Rejected from the outside proposal, with reasons:** (1) an NNLS 9th-overtone penalty — 6/9/add9 were
not the noise, and NNLS already attributes overtones; (2) filtering the voicing-modal alias map — it
renders diagrams for a decided symbol; (3) a ">85 % confidence escape hatch" for extensions — Full is
one tap; (4) "if no 7th, write maj7" for EVERY chord — invents a B on plain triads; what shipped instead is
the owner's narrower precedent: only a DETECTED 6/9 / 6 is written maj9 / maj7 (writeAs above); (5) "group muddy slash chords as
7♭9 / dim7" — invents a dominant function the audio doesn't support. Do not re-derive these.

**Every chart, not just audio — `respellScore` (same day, the owner's screenshot).** A grid full
of `E6/9/C#`, `Ab7sus4/C#`, `C#m9`, `C#m/E` — "E6/9/C# should just be C#m11 … it's all over the
place". Pro mode cannot write `E6/9/C#`; it was the **notation oracle**, which names every chart the
audio decoder didn't (PDF / GP / MusicXML / Power Tab imports, Voices (ML), Guitar → Tab, Simplify,
transpose) and had no m11 to choose. Fix, three parts:
- **`m11`** in QUALITIES (Invariant 1 note) and in the `chart` set.
- **`recognise(…, {vocabulary})` rules** (the oracle without a vocabulary is untouched):
  (1) **bass filter** `_vocabBassOK` — a candidate may sound over the bass only as root position,
  a listed written/hidden inversion, or a foreign bass under a TRIAD (written only when listed —
  F#-A-C# over G reads `F#m`, not `A7/G`, which would invent an E); so E6/9 over its 6th (C#) is
  not a candidate and **C#-E-F#-G#-B over C# reads `C#m11`**; (2) equal fits are read **from the
  bass** before rank; (3) once the vocabulary removes the exact name, candidates missing ≥ 2 tones
  are dropped (C-D-G was scoring `C9`/`Cmaj9` — two invented notes); (4) a `writeAs` source must
  be complete (a 6 without its 5th is not renamed maj7); (5) `isSlash` only where the vocabulary
  writes one. `writeAs` also gained **`sus2 → triad`, `add9 → triad`** (the owner's "discard in
  favour of the plain triad"), and Basic reads a minor triad over its 3rd as the triad.
- **`respellScore(score, vocabulary, {sixNine, useSharp})`** (pure, engine): re-recognises every
  event from its own `midis` (lowest note = bass); never mutates; `full` = identity; leaves single
  notes, rests and **`reviewed`** events (a chord the user picked in the review list —
  `audioEventsToScore` now carries the flag) alone. **Idempotent** on Pro-decoded audio charts
  (11,416 / 11,422 events unchanged; the 6 are the same notes named more fully — `G/F` → `G7/F`),
  so no "already named" flag (none could survive `transposeScore`, which re-names from the notes).
- **UI:** `ChartPanel` runs `respellScore` LAST (after transpose — display, exports, key analysis
  and the Pro handoff all read it) with a **"Chord names: Pro · Basic · Full" + "6/9 →"** picker in
  its toolbar; the audio and stem charts hide theirs (`vocabPicker={false}`) since their pickers sit
  above. The choice is ONE live preference (`_usePref` + `_prefListeners`, localStorage-guarded) so
  every picker stays in step. The option is labelled **"Pro"**, not "Chart": the view switch beside it
  is already "Chart · Grid · Tab".

**Measured.** Re-named by Pro across the 78 corpus files: 2,858 of 12,654 chord events (23 %);
slash chords 5,925 → 3,777; 6/9 / sus2 / add9-type names 1,416 → 362. Examples: `E6/9/C#` →
`C#m11`, `G6/9/E` (So What) → `Em11`, `Am7/C` → `Cmaj7`, `Cmaj7/B` → `Cmaj7`, `G6/9/A` → `A7sus4`
(really A9sus4), `D7♯9` → `D7`. Real app (`bench/vocab-e2e.mjs --gp`, Peg): Full 54 slashes + 25
sus2/6/9 names → Pro 0 + 0. The audio decoder gained from the same rules (m11 + sus2/add9 states):
at the vocabulary level Pro dev **79.2 / 79.6 / 73.1 / 68.1** (was 76.9 / 77.7 / 71.7 / 66.9),
held-out **74.8 / 75.7 / 69.7 / 65.9** (was 73.7 / 74.7 / 68.6 / 65.4); vs the full oracle within ±0.4.

**Lite (2026-10-30, the owner on a phone: "a basic mode that gets close without using up the
browser's memory").** `lite` = `"" m 7 maj7 m7`, root position only: no written, hidden or foreign
basses and **no `writeAs`** — `resolveChordVocabulary` adds every writeAs SOURCE to the decoded set,
so a rename map would put those qualities back into the HMM as states. An extension simply decodes to
its nearest core chord (C6/9 → `C`, the owner's example). HMM chord states: **lite 60 · basic 348 ·
chart 504 · full 936** (the forward-backward/Viterbi arrays are T × states). Measured with
`analyzeAudioChordsV2` on a 4-min synthetic C6/9 · Gm7 · Am · Fmaj7 loop (Node, peak RSS of the whole
process incl. the signal): **lite 100 MB / 2.2 s · basic 118 / 2.6 · chart 130 / 2.5 · full 151 / 2.7**;
lite reads `C Gm7 Am Fmaj7`. The front end (log-freq spectrogram, HPSS, NNLS) is unchanged, so Lite
trims the decoder, not the whole analysis — stems and the ML models are separate memory. UI: a "Lite"
chip in `ChordVocabPicker` (the 6/9 → select hides for it). Tests pin the 60 states, the ignored 6/9
setting and the six root-position readings. Not measured on the bench or on a device yet.

**Honest limits:** Pro still writes MAJOR-triad and dominant-7th inversions (C/E, C7/Bb) when the bass
is sustained, which on a vocal stem can be the lowest singer — Basic is the no-slash choice. Synthetic
bench stems (deltas are the read). Re-naming a notated voicing changes the NAME, not the notes:
exports still carry the voicing as written (a `Cmaj7` symbol over C-E-G-A notes). 3-note low-register
clusters from bass tracks (C-C#-F#) get a nearest-fit name — no name is meaningful there.

### Key detection v2 — harmonic FUNCTION weights, not scale membership (2026-09-10)

**The reported defect.** An audio-decoded chart of Marshall Tucker's *Can't You See*
(the chord changes came out right — `D · C · G`) was labelled **E minor**. It is D major.
Same class of bug: a `G · F · C` mixolydian vamp read **C**.

**Root cause, and it was structural, not a threshold.** v1 `analyzeKey` scored each of the
24 keys as *"how much duration is diatonic to it"* (full weight if the chord's root AND
quality fit the scale, `×0.3` otherwise), plus a small cadence bonus. That model is
**degenerate for relative keys** — they share a scale, so only the 0.08/0.04 bonus ever
separated them — and it is **blind to which chord is home**. For `D · C · G`: all three are
diatonic to **E minor** (VII · VI · III), whereas in **D major** the C is a *borrowed* ♭VII
and got the 0.3 haircut. E minor therefore won **a key whose tonic chord never sounds**.

**The fix — three musically-motivated terms** (`_keyChordWeight` + `analyzeKeyCandidates`):

1. **Degree weights by function** — `I 1.00 · V 0.86 · IV 0.80 · ii/vi 0.62 · iii 0.48 ·
   vii° 0.36` (minor: `i 1.00 · V(maj/dom) 0.78 · iv 0.80 · III/VI/VII 0.62 · v 0.72 ·
   ii° 0.36`), so a key wins on the STRENGTH of the functions its chords fill rather than
   on set membership. A dominant on the 5th degree gets +0.06 — it is the clearest key
   signature there is.
2. **A borrowed table** — `♭VII 0.52 · ♭III 0.34 · ♭VI 0.34` in major (mixolydian/aeolian
   mixture is *ubiquitous* in rock; the ♭VII is the whole reason this bug existed), dorian
   ♮6 `0.22` in minor, everything else chromatic `0.06`. A **diatonic root with the wrong
   quality** keeps a fraction of its degree weight — `×0.50` for a dominant (a secondary
   dominant still points at a diatonic target) and `×0.38` otherwise — instead of a flat 0.3.
3. **Tonic presence** — a key whose tonic triad is never stated takes a **×0.80 haircut**,
   and a tonic at a phrase boundary scores `+0.10·total` (last chord) / `+0.06·total`
   (first). That is the "where does it come home" cue, and it is what separates D major
   from **G major** on the very same three chords (D opens and closes every phrase).

**Slash bass as a minority vote** (`_K_BASS = 0.20`). `_parseSym` now also resolves the
inversion's bass pitch class, blended `0.8·w(root) + 0.2·w(bass)` (quality-agnostic — a bass
note has no third), so normalisation is unchanged. The sounding bass is real functional
evidence: `Eb6/9/F` in a B♭ tune is an F13sus by another name, i.e. the dominant. Gotcha the
test pins: **`6/9` is a suffix, not an inversion** — only a trailing *note name* counts
(`Eb6/9/F` → bass F; `C6/9` → none; `Csus4` → none).

**Measured.** Every existing corpus expectation is byte-identical (`npm test` green: Blue Sky
E, the fixture's `I V vi IV` in C, Confirmation F). Newly correct: **`D C G` → D** (E minor
now loses by >20%, and its `tonicShare` is 0), **`G F C` → G**, Peg's chord track `Bm → Em`,
Interstate Love Song's bass line `C#m → E`, Anthropology's *Chords* track `Gm → Bb` (the
bass vote does that one — margin is thin, 0.642 vs 0.638, so it is NOT pinned as a test;
the bass-vote unit tests are). Guards against over-correcting the other way are pinned too:
a real E-minor tune and a minor blues both stay minor.

**Confidence is now clamped to 0..1** and reads `score/totalDuration`. The audio decoder's
key-prior gate (`keyMinConfidence 0.5`) still engages on real material — measured 0.669 on
the Peg stem. An A/B of that prior (none / v2 / true key / the old v1 key) on the real Peg
vocal stem against its time-aligned `.gp4` moved root accuracy by <1.5 points in every
direction, i.e. **the key-model change is neutral for the chord decode** and its effect is
on the *reported key*, which is what was broken. (Note: CLAUDE.md's 53%-root figure was
measured on an isolated *instrument* stem that is not in the repo; the **vocals-only** Peg
mp3 that IS in the repo scores ~10% against the rhythm-guitar chart, so don't use it as the
accuracy benchmark — its DTW alignment confidence does reproduce exactly, 0.697.)

**`analyzeKeyCandidates(score, {limit})`** is the new primitive — all 24 keys ranked with
`{tonic, mode, confidence, score, tonicShare}`; `analyzeKey` is literally its head, so the
two can never drift. The UI's picker lists the runners-up so a user correcting a call can
see what the analysis weighed.

### Manual key override — the key is now editable (2026-09-10)

The analysis is good and still not infallible (modal vamps, a noisy audio decode), and the
key drives the roman numerals AND every exporter's key field — so it needs the same escape
hatch `✎ Edit` gives chords.

- **Engine:** `parseKeyName(name)` (accepts `D` · `Dm` · `F#m` · `Bb minor` · `eb Major`,
  case-insensitively; **rejects chords** — `Dsus4` is not a key) and `KEY_CHOICES` (the 24
  keys, family-default spelling).
- **UI (`KeyPicker` in `TabDecoderPro.tsx`)** — a `<select>` in `ChartPanel`'s toolbar:
  *"Key: auto (D)"*, then an **Analysis ranked** optgroup (the runners-up with their
  scores — the relative-major/minor mix-up is right there, one tap away), then all 24 keys.
  `ChartPanel` takes it **controlled or uncontrolled**: the main app passes
  `keyOverride`/`setKeyOverride` (persisted in the session meta, so a corrected chart
  restores corrected); the Audio/ML panels use the internal state.
- **The override names the key of the UNTRANSPOSED music**, so transposing moves it with the
  chart (`key.tonic + semis`), and the picker un-shifts the ranked list to match.
- It flows through the SAME `opts.key` every exporter already reads — ABC `K:`, ChordPro
  `{key:}`, CSMPN/CSML `Key:`, and the Pro handoff — plus `describeScore` (which now takes
  `opts.key`) so the summary pills can't contradict the header. The meta row shows
  `key D (87%)` when detected and `key D (set)` in green when corrected.

### Song STRUCTURE from audio — sections + an editor (2026-09-10)

"Assign intro / verse / chorus / bridge automatically." Built from **the audio itself**
(`detectSections` in `engine.tsx` — pure, zero-dep, worker-safe), with the standard MIR
pipeline and an editor over the top, because structure is subjective and naming is a
heuristic:

```
beats → beat-synchronous features → time-lag embedding → SSM → Foote novelty →
boundaries → repetition clustering → pop-template naming
```

- **Beat-synchronous**, reusing `detectBeats`/`beatSegments` (HPSS chroma, drums suppressed)
  — and the panel passes the beat grid the chord decode already found, so the beat is never
  tracked twice.
- **Chroma AND timbre.** A verse and its chorus very often share the chord loop (all of
  *Can't You See* is D · C · G), so chroma alone cannot separate them; what changes is the
  ARRANGEMENT. `_bandFeatures` adds 8 log-spaced spectral bands, **L2-normalised per beat**
  so it describes brightness/density and not loudness (loudness rides separately as the beat
  energy, and is what the naming step uses to find the hook). Blend `timbreWeight 0.35`.
- **Time-lag embedding** (`embed` = 8 beats, **centred**): a section is a repeated
  *progression*, not a repeated instant. A forward-only stack — the first thing tried —
  shifts every boundary half a phrase early; centring fixed it.
- **Foote checkerboard novelty** with a Gaussian taper. Two details that were each a bug:
  (1) the kernel must be **no wider than the shortest section** accepted, or it straddles
  two boundaries and smears both away; (2) at the edges the kernel is truncated, producing a
  huge artificial spike — left in the mean/σ it **crushed every real boundary below the
  threshold** (measured: real boundaries at z≈0.5 against an edge spike of z≈6.7). The
  statistics are now computed over the interior only and the edges are zeroed.
- **Peak-picking is two-stage**: a local-max test over a *short* window (a boundary is a
  narrow spike), then **greedy strongest-first** selection enforcing the minimum section
  length. Testing "is it the max over ±minSection" instead makes two real boundaries one
  section apart annihilate each other — which is the entire grid of an 8-bars-per-part song.
- **Repetition clustering** on the unembedded segment means, with an **adaptive** cosine cut
  (`median + 0.5·(p95 − median)` of all pairwise similarities) rather than a magic constant:
  how much more alike two instances of the same part are than a typical pair is
  material-dependent.
- **`nameSections`** (pure, separately tested) applies the pop template: a short
  non-recurring opener → **Intro**; the most-repeated recurring part, tie-broken by
  normalised energy → **Chorus**; the next → **Verse**; a one-off in the late half →
  **Bridge**; a short closer → **Outro**; any other one-off → **Instrumental**. Repeats are
  numbered (`Verse 1`, `Verse 2`).
- **`SECTION_SENSITIVITY`** (`coarse`/`balanced`/`fine` → minSectionSec 20/14/8, novelty z
  0.8/0.5/0.3) is shared by engine and UI so the chips and the defaults cannot disagree.
  Measured on the real 4-minute Peg stem: fine → **18 parts** (unusable), balanced → **7**,
  coarse → **5**. `balanced` is the default, and this is a **user** control on purpose.
- **`applySectionsToScore(score, sections, {bpm, beatsPerBar})`** stamps the labels onto
  `bar.section` — the SAME field the Guitar Pro / MusicXML importers fill — so CSMPN
  (`- Chorus`), ChordSlashML (`[Chorus]`) and the Pro handoff carry the structure with
  **zero new plumbing**. Time→bar uses the score's own grid (`b · beatsPerBar · 60/bpm`),
  the grid `audioEventsToScore` already quantised onto, so it is exact, never mutates the
  input, and never puts two labels on one bar (a collision is pushed to the next bar).
- **`scoreToMusicXML` now WRITES `<rehearsal>`** for `bar.section` — `parseMusicXML` already
  read it, so the structure now round-trips (import ↔ export), and MuseScore/Guitar Pro draw
  the boxed "Chorus" above the staff.

**UI — `SectionEditor` (in `TabDecoderPro.tsx`, pure presentational; the controller lives in
`AudioImport`).** `🔎 Detect sections` + the Fewer/Balanced/More chips; one row per section
with **▶ seek** (tapping a row starts the stem AT that second — verifying a boundary is one
tap, not a scrub; `play(offset)` re-starts the BufferSource at the offset and rebases the
clock), an editable name + a preset `▾` (Intro/Verse/Pre-Chorus/Chorus/Bridge/Instrumental/
Solo/Breakdown/Outro), the **bar range** on the chart's own grid, `◀`/`▶|` to nudge the
boundary a bar, `⤒` to merge into the section above, and the repetition letter. `＋ Add at
m:ss` inserts a section at the playhead — which is also **how you enter a structure you
looked up elsewhere**. Every edit runs through one normaliser that re-sorts, makes
boundaries contiguous and clamps to the clip, so no edit can leave a gap or an overlap. The
row containing the playhead highlights, so the list doubles as a map during playback. Runs
**off-thread** (`detectSectionsOffThread`, main-thread fallback — correctness never depends
on the worker).

**HONEST LIMITS (documented, not bugs):**
- Boundaries land on **beats, not downbeats** — pure-DSP downbeat detection does not work
  (measured and written up above), so a boundary can sit a beat or two off. Nudge it.
- The **names are a template**, not song knowledge. A tune that breaks the pop form gets
  labelled oddly. That is what the editor is for.
- On an **isolated stem you get the STEM's structure** — where that instrument plays. The
  Peg vocals-only stem is silent through the sax solo, so its "sections" are the vocal's
  sections, not the song's. Full mixes give song structure.
- **Validated on:** synthesized audio with a known A-B-A-B-C-B form (every detected boundary
  within 1.5 s of a real one — no invented sections — the once-only bridge in its own
  repetition group, repeats clustered together) and the two real stems in the repo (Peg
  4:00 → 7 parts in 3.6 s; a 45 s backing-vocal clip → 4). Section detection on a full
  commercial mix with published structure is the device-side check that remains.

**Why NOT an online structure database** (the alternative the request raised). It was
considered and rejected on evidence, not taste: the app is **zero-server, client-side, on
GitHub Pages**, so any lookup must be CORS-open and unauthenticated from the browser.
MusicBrainz carries no section timings; AcousticBrainz is retired; SALAMI/Isophonics are
research *datasets*, not lookup APIs; and the one commercial API that does return section
boundaries (Spotify's `audio-analysis`) needs an OAuth client **secret** — which cannot be
shipped in a client-side app without leaking it — and was restricted for new applications in
late 2024. It would also add a network dependency and a song-identification step (the input
here is often an untitled stem) to a feature that must work offline on an iPhone. The honest
bridge is the editor: look the structure up wherever you like, then `＋ Add at m:ss` and
type the names — under a minute for a whole song, and it round-trips into every export.

### Song structure from LYRICS — `sectionsWithLyrics` (2026-12-06)

The audio detector above can't name a verse vs a chorus when both use the same chord loop, and its names
are a template guess. Timed lyrics settle exactly that. Engine block "SONG STRUCTURE FROM LYRICS" (pure,
worker-safe); `detectSections(…, { lyrics })` calls it last. Input = any LyricMap (`alignLyrics` from a
pasted sheet, `linkedLyricMap` from a linked score; later a speech model).
- **`lyricStructure`**: lines → pairwise matches (word Dice ≥ `lineSim` 0.5, or one line containing the
  other — a transcription that ran two lines together; one-word lines only when identical) → runs of
  ≥ 2 matching lines that recur (one garbled line forgiven inside a run; **a run never crosses a break**) →
  blocks (cut at breaks = silence > 4 s, a late line, a stanza / blank line, or a new written section
  name) → families. A long single line coming back ≥ 3 times is a refrain, **unless it already sits in a
  run** (an A B A C chorus must not be cut at the A). A lone line between a break and a chorus joins it
  (`joinStray`, default on). Families that only ever appear as an adjacent pair are one unit (a chorus
  whose lines recur as sub-blocks); two complete choruses back to back stay two.
- **`sectionsWithLyrics(audio, map, opts)`**: lyric block starts move the nearest audio boundary (or add
  one, ≥ 0.45 × minSection from the others), snapped to the nearest beat; the end of singing before a
  ≥ 6 s instrumental becomes a boundary; audio-only boundaries inside a sung block go (except inside an
  unrepeated block > 45 s — the lyrics found no structure there). Names: the repeated family filling the
  most time = **Chorus**; another repeated family that precedes it = Pre-Chorus (follows = Post-Chorus,
  else Refrain); unrepeated singing = **Verse**, except the one-off after the first chorus that doesn't
  SOUND like the verses = **Bridge** (cosine of its mean per-beat features to the pre-chorus verses' <
  `bridgeSim` 0.96 and ≥ 8 s; detectSections now returns `beatFeatures` for this; without them the old
  audio-letter rule); unsung = Intro / Instrumental / Outro, neighbouring intros/outros joined, a tail >
  45 s = Instrumental. A sheet that names its sections (≥ 60 % of lines) is used as written, neighbours
  under one name joined only within one stanza. Fewer than 4 lines → the audio result, unchanged.
- **UI** (`AudioImport` + `SectionEditor`): 🔎 Detect sections passes the linked score's lyrics, else the
  lyric sheet aligned in this chart's Lyrics view (`_lyrKey(title, "lyricmap")`; a sheet spread over the
  bars without a recording, source "grid", has no timing evidence and is not used). A "Use lyrics" switch
  and a line saying what named the sections.
- **Measured** (`bench/lyricsections.mjs`; boundary F ±3 s / role accuracy / verse-chorus accuracy; tuned on
  dev seeds 0–23 only; chance 14.3 role, majority (Chorus) 44.0):

  | | synthetic test (frozen) | real 3 songs (frozen) | real (seen, after the fixes below) |
  |---|---|---|---|
  | audio only (shipped) | 27.3 / 50.0 / 56.3 | 9.0 / 20.2 / 30.1 | 9.0 / 20.2 / 30.1 |
  | + plain lyrics | **97.7 / 98.7 / 98.8** | 49.5 / 67.3 / 72.9 | 59.3 / 67.7 / 69.8 |
  | + speech-model-like text | 78.1 / 92.7 / 93.8 | 36.9 / 62.4 / 70.1 | 41.8 / 73.7 / 70.1 |
  | + labelled sheet | 97.7 / 99.2 / 99.6 | 49.5 / 82.4 / 95.5 | 74.2 / 84.5 / 95.5 |

  Synthetic test after those fixes (seen): 97.7 / 98.7 / 98.8 · 77.9 / 92.7 / 93.8 · 97.7 / 99.2 / 99.6.
  Real = Heart-Shaped Box, Black Cow, Hotel California rendered from their GP files (synthetic audio, so
  the audio-only row is pessimistic and every row optimistic; 3 songs). The fixes after the frozen real
  read: one Intro / Outro instead of "Outro 1…7", always-adjacent sub-block families = one chorus, long
  unrepeated blocks keep audio boundaries, bridge ≥ 8 s, same-name merge within a stanza.
- **Do not re-derive:** `lineSim` 0.4 scored +2 role on garbled text but real lyrics share common words
  ("the", "I", "you") the bench's invented words don't — kept 0.5. Moving a garbled EDGE line into its
  chorus (`edgeJoin`) cost 2.2 boundary points on dev for +0.2 role — opt-in only. Pruning audio
  boundaries only inside repeated blocks lost 3 boundary points.
- **Limits:** Black Cow's chorus still splits (its sub-blocks don't always come together); a speech
  model's text that finds no repeats leaves the audio's naming in place; on a full mix the lyric
  ALIGNMENT can start line 1 during the intro (voice activity hears the band), so the Intro is lost —
  a separated vocal stem fixes that. Tests: `tests/lyric-sections.mjs` (in `npm test`, mutation-checked:
  break guard, refrain-in-run guard, bridge threshold); browser: `bench/lyricsections-e2e.mjs` 7/7.

### Whisper (speech recognition) for song structure — measured, NOT shipped (2026-12-06)

Full write-up: `docs/WHISPER-BENCH.md`; bench `tests/bench/whisper/` (transformers.js, not in `npm test`). Do not re-derive:
- small q8 reads sung lyrics well (~249 MB, 1.6 GB peak); base q8 recognisable (~77 MB, ~1 GB); **tiny q8 is unusable**
  (loops / "[Music]"). transformers.js 3.8.1 returns EMPTY output for `.en` models with timestamps — multilingual only.
- **Timing is the problem**: segments are whole seconds holding 2–6 lines; WORD timestamps are worse (30 s off on Heart of
  Rock & Roll). Splitting segments / snapping to sung onsets made sections worse.
- Sections on 2 hand-annotated songs: inconsistent (small: Heart 60 → 78 % roles, Peg 73 → 64 %). Perfect text on Peg
  (placeholder lines): timed by `alignLyrics` boundary F 30–35; **lines spread evenly inside the annotated sections 75**
  (audio only 14) — synthetic times, not an upper bound (no line-level truth exists) — so the lever looks like LINE TIMING
  (`alignLyrics` spread Peg's verse lines into the chorus), not the text source.
- Promising, untested: Whisper as forced alignment for a PASTED sheet (needs real lyric sheets as truth — not in the repo).

### Lyric line timing — `alignLyrics` as a segmentation of the sung phrases (2026-12-06)

The Whisper bench showed line timing, not the text source, limits lyric-aware sections (`alignLyrics` spread Peg's verse
lines into the chorus). Bench: `tests/bench/lyricalign.mjs` — truth = every line's first syllable in the 5 Guitar Pro lyric
files + the Bach chorales, a voice rendered from those notes on a ±5 % drifting tempo, a breath before 85 % of lines and
inside 8 % of long notes; conditions clean / bleed (strums at −16 dB through the gaps) / backing (a harmony + "ooh"s on
repeated lines). Split song-disjoint: GP dev = Hotel California, Schism; GP test = Heart Shaped Box, Black Cow, Power of
Love; chorales even/odd (24 each). `--engine <file>` runs another engine as the previous row.
- **Three causes, three fixes:** (1) `voicedPhrases` bridged gaps < 0.25 s, so most breaths between lines vanished →
  0.12 s; (2) a stem that sings nearly all the time read its own singing as the noise floor → no phrases → the threshold
  is now at most the loudest − 15 dB; (3) the aligner: `_lineSegmentDP` — lines = a monotonic segmentation of the phrases
  (starts on phrase starts or 0.5 s points inside long phrases), costs: sung time vs syllables × rate (log ratio, σ 0.45,
  quadratic then linear — never capped, or the last line swallows the song), silences inside a line (0.03/s, +2.5 over
  4 s), unclaimed singing (0.35/s), a start inside a phrase (1.1), a stanza's first line without a gap before it; rate
  re-estimated ≤ 3 times within 1.5× of sung time ÷ syllables. A line holds ≤ 25 s of SUNG time — first written as 30 s
  of clock time, which made Peg's 35 s solo uncrossable and every line landed after it. `opts.method: "proportional"` =
  the old reading; `opts.alignParams` overrides the costs.
- **Held-out test, read once** (previous = main's engine; lines starting within 1 s of the truth, mean per song):

  | | GP songs clean | GP songs backing | GP songs bleed | chorales clean | chorales bleed |
  |---|---|---|---|---|---|
  | lines spread by syllables over the sung span | 6.3 | 6.3 | 10.2 | 56.2 | 57.8 |
  | previous (main) | 34.4 | 20.2 | **13.5** | 53.5 | 51.4 |
  | **new** | **50.9** | **36.5** | 10.1 | **78.9** | **75.4** |

  Median error GP clean 2.49 → 1.51 s, chorales 2.15 → 0.65 s. Right stanza: GP clean 81.7 → 83.9 %, GP bleed
  **62.9 → 54.0 %** (worse). Dev (tuned on): GP clean 34.5 → 76.6, chorales 46.7 → 77.4. Synthetic voice: deltas are the read.
- **Peg (real vocal stem, section-level truth; seen — used to debug):** lyric-aware sections from perfect placeholder text
  boundary F 30 → **63**, roles 69 → 79 % (audio only 14 · 73 %; lines spread inside the annotated sections 75).
- **Do not re-derive:** σ 0.3 won the chorale-heavy dev mean (+6) but broke Schism (clean 0.73 → 15 s median) — real
  pop lines vary in pace. A lower voice threshold (loudest − 14…20 dB) fixed the synthetic bleed but cost Peg 63 → 35–48
  boundary F; the real stem wins.
- **Bleed fix (2026-12-06, same day):** under leakage every strum in an instrumental passage was a "phrase", so lines
  landed in intros and solos. `voicedPhrases` now drops a phrase shorter than `decayMaxSec` 1 s whose level falls faster
  than `decaySlope` −25 dB/s (least squares over its frames; `decaySlope: null` = off). Measured: every leaked strum on
  the bench falls 27–77 dB/s; real vocal phrases (Peg, Heart of Rock & Roll, the 3-part backing stem) 0–20 dB/s. Test
  (second read of this split; tuned on dev + Peg only), lines within 1 s: GP songs bleed **10.1 → 45.5 %**, right stanza
  54.0 → 94.7 %, median 10.9 → 1.3 s; chorales bleed 75.4 → 74.3 % (≤ 2 s 87.8 → 80.9 — the cost); clean and backing
  identical. Dev GP bleed 30.3 → 60.9 %. Peg (seen) unchanged at 63 · 79 %. No extra run time.
  **Do not re-derive:** a pitch-clarity check (a voice is one clear pitch, a strum a chord) won dev (+27) but real
  vocals read unclear (reverb, harmony: Peg's chorus phrases 6–20 % clear frames) — Peg 63 → 25. Splitting a phrase at a
  ≥ 6–12 dB level dip (breaths under leakage) cost Peg 63 → 33–35. Remaining limit: breaths merged under loud bleed.
- Guard: `tests/workbench.mjs` "alignLyrics puts each line on its phrase across a long solo" (fails on the old reading).

### `describeScore` — local chart summary (music-skill `describe` analog, 2026-07-24)

The ListenHub **music** skill (docs/reference/listenhub-music-skill.md — the Mureka toolkit: generate / remix /
stem / recognize / **describe**) has one analysis capability the app had no local analog
of: **`describe`** (a description + tags/genres for a file). `describeScore(score, opts)`
is the zero-dep, pure, reads-only local version — it gathers the ingredients the engine
already computes (key via `analyzeKey`/`keyName`, meter, tempo, tuning, capo, the chord
vocabulary with per-symbol counts, section list, melodic flag) into one at-a-glance
summary + human `tags` (`major/minor key`, `waltz (3/4)`, `jazz / extended harmony`,
`triadic`, `slash / inversions`, …) and a `complexity` verdict. **It's metadata ABOUT a
score, never recognition — it cannot touch the validated corpus.** Exported + headless-
tested (fixture → C major / 4 chords / simple; a 9th/♭9 chart → "jazz / extended";
empty score safe). Drop-in ready for a chart "info" readout and a richer CSMP/handoff
header — UI wiring is the device-verify follow-on.

### `scoreToMusicPrompt` — recognize→generate bridge to the ListenHub music CLI (2026-07-24)

The **music** skill runs on `@marswave/listenhub-cli` — a **Node ≥20 shell CLI** (OAuth /
API-key auth, `--json` output, no browser or JS API). It therefore **cannot run inside**
this zero-server / client-side app. The honest bridge is an **export**, not an embed:
`scoreToMusicPrompt(score, opts)` turns a decoded chart into a **ready-to-run
`listenhub music generate` command** the user pastes into THEIR ListenHub environment.
Pure — builds a natural-language `--prompt` from `describeScore` (key / tempo / meter /
harmony tags) + a collapsed chord-progression digest, an **honest `--style`** (only when
the harmony actually signals it, e.g. extended → `jazz`), a `--title`, an opt-in
`--instrumental`, with **shell-safe quoting** (double-quotes in fields are escaped so a
chord/title can't break out). Returns `{ prompt, style, title, instrumental, command,
describe }`. Example: `C G | Am | F` → `listenhub music generate --prompt "A simple chord
progression in C (120 BPM, 4/4 time) — major key, triadic. Follow these chord changes:
C G Am F." --title "Demo Tune"`. Exported + headless-tested (prompt carries key +
progression, flags quoted, jazz style only on extended harmony, quote-escaping, long
progression capped). UI wiring (a "Generate audio ↗" copy button) is the follow-on.

### UI wiring of the three music-skill ideas (2026-07-24, browser-only)

The three ideas from the skill review are now wired into `TabDecoderPro.tsx` (browser-only
glue; the engine cores above stay pure). Guarded by the transpile + import-contract tests;
device smoke-test is the remaining step (React render can't be headless-tested).

1. **Describe readout** — a `describe` memo (`describeScore(tscore, …)`) renders a subtle
   pill row under `ChartPanel`'s meta line: `COMPLEXITY · N chords` + the human tags
   (`major key`, `jazz / extended harmony`, `waltz (3/4)`, …). Recomputes through the
   simplify→arrange→transpose chain, so it always describes what's on screen.
2. **Generate audio ↗** — a new `"music"` branch in `doExport` runs `scoreToMusicPrompt`
   and shows the `listenhub music generate …` command in the existing `ExportPanel` (reuses
   its copy/download plumbing; downloads as `.sh`). A button sits with the "send elsewhere"
   actions next to **→ Chord Sheet Maker Pro**, with a panel hint explaining the CLI runs
   in the user's own terminal (Node + login).
3. **Stem round-trip hint** — the Audio panel intro now points users at a
   `listenhub music stem` split as the ideal isolated-stem input, and frames the existing
   **⚖ A/B clarity** button as the "did the separation actually help?" gate. No new code
   path — the stem drops into the same `transcribeChords`/`extractCenter` pipeline.

### DSP Hann-window memo (bottleneck cleanup, 2026-07-24)

`pcmToChroma` (called once per hop by `transcribeChords` / `harmonicClarity` /
`pcmChromaSequence` — thousands of frames per song, the substrate under every audio
feature: chroma recognition, center-channel isolation, A/B clarity, DTW auto-sync) used
to recompute an N-point Hann window (N cosines) on **every** call. The window depends
only on N, so it's now memoised (`_hann(N)`, cached per length); `extractCenter` shares
the same helper (was an inline duplicate). **Byte-identical output** (same expression,
same order) — guarded by the existing audio regression tests (C/Am/G7 detection, C-major
chroma peaks, clarity ordering) plus a direct `_hann` formula/cache-identity test. Pure
efficiency win on the mobile-Safari path these features target.

## Audio → TAB engine (2026-10-23)

The "High-Fidelity Audio-to-TAB Engine" proposal (TART / Noise2Fret / Fretting-Transformer
lineage) was reviewed against this repo and its first four phases were BUILT in the same
session. **Decision record, tool choices, measurements and the remaining plan:
`docs/AUDIO-TO-TAB-PLAN.md`.** Summary of the decisions that still bind:

- Cited papers are real (TART arXiv 2609.11904, **no released weights**; Noise2Fret 2608.30854;
  Fretting-Transformer 2506.14223). **GuitarSet is CC-BY 4.0 on HF** (`jhartquist/guitarset`).
- Rejected for the shipped path: a **mandatory cloud** stage (breaks zero-server), **MERT**
  (CC-BY-NC-4.0, and the owner will monetise → no non-commercial licence anywhere, not even as a
  teacher), a MusicXML→AlphaTab normaliser (we emit AlphaTex directly, which carries the string),
  Demucs (research-only; SCNet ships).
- **Owner decisions:** no cloud lane for now (iPad-only dev; a Linux laptop later). `hf` CLI:
  `pip install --user huggingface_hub` → `~/.local/bin/hf`; anonymous downloads of public repos work,
  a token is only for uploads. AudioPod = dev-time oracle only (server, credits, key would leak).

### P0b — `fingerScore`: string/fret assignment (Stage 3, pure engine)

`fingerCandidates` → `fingerShapes` → `fingerSequence(events, tuning, opts)` → `fingerScore(score, opts)`.
A **Viterbi** over per-event fretboard shapes (each pitch on a distinct string). **Hand span is a
HARD constraint** (`maxSpan` 4 frets, open strings excluded — a wider shape is never a state), so
every emitted chord is playable and pitch-valid by construction. Noise2Fret's playability terms are
**costs, not losses**: span, fret height, open-string preference, a hand-window movement model
(cheaper across a rest), string crossing. Plus a learned `FINGER_PRIOR` (−log p of each
string×fret cell and of hand moves of d frets) mined from the DEV halves only. `fingerScore` fills
`frets` on events that lack them (audio / ML charts), sets `fingered:true`, **never mutates its
input**, and keeps written frets unless `overwrite`. It is what gives audio charts a `{tab}` block.

**Measured** (`node tests/bench/fingering.mjs --gs …`; % of notes on the annotated string):

| | GP dev | **GP test** | GS dev | **GS test** |
|---|---|---|---|---|
| lowest fret | 51.3 | 47.5 | — | — |
| cost model only (`--no-prior`) | 55.0 | 52.8 | 71.5 | 65.4 |
| + prior from GP dev only (`--prior-from gp --prior-parts cell,move`, weight 1.5) | 63.6 | 59.7 | 70.4 | **65.6** (zero-shot) |
| **shipped** (prior from GP dev + GS dev, `priorWeight` 1.5) | 62.7 | **59.7** | 75.3 | **71.8** |

Re-measured 2026-12-01 on the song-disjoint split (`lib.mjs songSplits`; the old even/odd file split put
12 songs on both sides). The prior was re-mined on the new dev songs and `priorWeight` 1 → 1.5 chosen on the
dev objective (mean of GP dev and GS dev: w 1 → 68.4, 1.25 → 68.9, 1.5 → 69.0, 2 → 68.85). The old prior,
mined partly from songs now on test, read GP test 59.7 / GS test 72.5 on this split. GP = 569 standard-tuned
tracks; dev 289 tracks / 51,157 notes, test 280 / 43,733. GS = GuitarSet's 360
annotated tracks (players 0–2 dev, 3–5 test). **Read the GS test number honestly:** test players
perform the SAME pieces as dev players, so a GS-trained prior is flattered; the 65.6 zero-shot row
is the claim to quote for unseen material. GP test is low because the corpus mixes jazz heads,
comping and rock — three fingering cultures — not because the DP is broken.

**⚠ Correction to the earlier baseline (PR #114):** that run called
`parseGuitarProOrXML(bytes, true, index)` but the signature is `(bytes, fileName, useSharp,
partIndex)`, so EVERY track was track 0 — its "281 tracks / 151,248 notes / 58.1 % test" are
wrong. The corrected corpus is above.

### P0c — techniques captured from the GP bytes (zero alignment risk)

The GP3/4/5 + GPIF parsers already consumed the effect bytes to stay aligned; they now KEEP them,
tuplet-style. `TECHNIQUES = bend · slide · hammer · harmonic · palmMute · vibrato · letRing ·
staccato · trill · tremolo · grace · ghost · accent · dead · tap`. Events gain **`tech
{engIdx:[tags]}`** and **`bends {engIdx: quarter-tones}`** (GP bend units / 25) **only when
present**, so technique-free events — and every pinned corpus output — stay byte-identical.
`transposeScore` drops `frets`/`tech`/`bends` (position-specific). Gotchas: **structured clone
drops non-index array properties**, so bend size can't ride on the tag array → separate `bends`
map; `_gpBuildScore` keeps the first of consecutive identical chords, so a technique that sits
only on a repeated chord is lost with it (that's the harmonic score model, not a misread).
**Validated** (`tests/bench/techniques.mjs` vs PyGuitarPro, 54 files): 2955 track×technique
presence agreements, **0 false positives**, 21 misses (all repeated-chord merges).

`score.tuningMidi` (new, all parsers): the open-string MIDI keyed like `frets` (0 = low E … 5 =
high e, `null` for an absent string) — a 4-string bass reads `[null,null,28,33,38,43]`, Eb tuning
is exact. `isPercussionTuning` flags a drum track (all-zero tuning).

### P0d — `scoreToAlphaTex`: tab export with string + technique

alphaTab 1.8 syntax (metadata arguments in parentheses; `fret.string{note props}.dur{beat props}`),
one staff per score, tuning from `tuningMidi`, per-bar meter, `_voiceNotationMeasures` for the
rhythm (16th grid, ties, metric note values). Events landing on the **same 16th slot are merged**
into one beat (ML onsets of one strum arrive tens of ms apart; two beats can't share a slot). When written frets don't fit (or none exist) it falls back to `fingerScore(…, {overwrite:true})`.
A drum track THROWS ("This is a drum/percussion track — it has no strings to write as tab.") and the
UI shows the message. **Unplayable pitches are left out and counted (2026-10-24).** A pitch
no string can play (below the lowest open string or above fret 22 — a bass note when Guitar → Tab
hears a full mix, a model's octave-up ghost) is resolved out BEFORE the rhythm is spelled, and the
file opens with `// N notes outside this instrument's range … left out`. Before, it was dropped only
when the cell was written, so its cell became a rest of the NOTE's value — syncopated, dotted rests
mid-bar (a user's tab read `r.2 r.8 r.4 r.8` where the audio had a note) — and `fingerShapes` gave
the WHOLE chord no shape when one of its pitches was unplayable. Now only that pitch goes (corpus
coverage 99.07 → 99.16 %, GP fingering test 57.5 → 57.6 %; on GuitarSet 215 of 60,500 model notes
are out of range). Wired as **AlphaTex (tab)** in `ChartPanel` (`.alphatex`; paste into any
alphaTab viewer, e.g. the alphatab.net playground). **Validated** by parsing every corpus part
with `@coderline/alphatab@1.8.4` (test-only dev dep): **299 parts, 0 parse failures, 0 warnings,
bar counts exact, 99.07 % of notes present**; the 191 pitch differences are all harmonics
(alphaTab sounds a natural harmonic at its harmonic pitch, by design).

### P1/P2 — Guitar → TAB: the 🎸 Guitar → Tab (ML) note model, on device

**Model:** Riley et al.'s guitar retraining (GAPS, ISMIR 2024 — **MIT**) of Kong et al.'s
high-resolution onset/offset-regression CRNN (MIT), HF `xavriley/midi-transcription-models`
`guitar-gaps.pth` @ `b7bec65a…`. Converted by **`scripts/guitar_crnn_export.py`** (pinned
revision + pth SHA-256 + pti commit `7568dc7f…`): fp32 ONNX opset 17 (**matches PyTorch to
1.8e-6**) → **weight-only int8** (per-output-channel scale + `DequantizeLinear`; activations stay
fp32) = **25.0 MB**, `models/guitar-crnn/guitar-gaps.w8.onnx` + NOTICE, SHA-256 `84db798e…f5`.
Input 10 s of 16 kHz mono (log-mel front end is IN the graph); output four `[1001 × 88]` heads.

**Do not re-derive — measured:**
- **ORT's `quantize_dynamic` destroys it** (int8 activations): GuitarSet note F1 **0.55 %**. Weight-
  only int8: **83.3 % vs 83.1 % fp32** (30 tracks).
- **Export the wrapper in eval mode** (`Wrap(m).eval()`): `torch.onnx.export` restores the
  exported module's ORIGINAL mode afterwards, and a fresh `Module` is in training mode → the inner
  CRNN came back with dropout on, and every PyTorch comparison after the export "disagreed" (0.977).
  The ONNX was fine; the reference was not. The script now computes the reference first and asserts.
- Memory in onnxruntime-web (Node): **105 MB RSS int8 vs 269 MB fp32**.
- `HF_HUB_DISABLE_XET=1` is required here: `cas-server.xethub.hf.co` is not on the allowlist.
- pip/PyPI **works** in this container (torch 2.14.1, onnx, onnxruntime, mir_eval, pyguitarpro were
  installed into a scratch venv) — the conversion needed no cloud.

**Engine (pure, headless-tested):** `CRNN` constants, `crnnSegments` (50 %-overlap windows, as the
reference), `crnnDeframe`, `crnnBinarize` (onset/offset peak + regression shift, clamped to ±0.5;
0 when the parabola's denominator is 0), `crnnNotesFromOutputs` (a port of the reference
`RegressionPostProcessor`) and `async transcribeGuitar(pcm, model, opts)` → `{ notes, score }`
(`score = fingerScore(polyNotesToScore(notes))`). The JS port reproduces the Python reference
**414/414 notes** on real GuitarSet audio.

**Glue (browser-only), same rails as the stem separator:** `guitar-model.js` publishes
`window.TTP_GUITAR_MODEL(pcm16k, {onProgress})` → module Worker `guitar-worker.js` (imports the
page's own engine via `__TTP_ENGINE_URL__`; main-thread fallback; terminated after each job) →
`guitar-model-core.js`: Cache-API + SHA-256-checked weights (a bad cached copy is evicted), ONE
session on the **pinned ONNX Runtime Web 1.23.2 plain build** (imported from stem-model-core.js —
#33426), `capWasmMemory()`, single thread, no arena / mem-pattern. Lazy: nothing downloads until
the button is pressed. `pages.yml` ships the glue + model + NOTICE and stamps `guitar-model.js?v=`.
**UI:** Audio mode → **🎸 Guitar → Tab (ML)** → progress per 10 s window → a `ChartPanel` tab
chart (notes re-scored on ♩=/meter changes without re-inference; strings are labelled
"inferred").

**Measured on GuitarSet** (all 360 mic recordings, fp32 ONNX through `scripts/guitarset_infer.py`;
Tab = onset ±50 ms + pitch + STRING, strings from the shipped `fingerScore`):

| | clean | + white noise at 20 dB SNR |
|---|---|---|
| note F50 (mir_eval, per-track mean, offsets ignored) | **86.3 %** (P 87.8 · R 85.3) | **85.8 %** |
| note F1, pooled (bench matcher) — dev / test | 81.5 / 86.0 | 80.7 / 85.7 |
| **Tab F1, shipped fingering** — dev / test | 58.5 / **61.6** | 57.6 / 60.2 |
| Tab F1, GP-only prior (zero-shot strings) — test | **57.8** | 56.8 |
| Tab F1, cost model only — test | 54.9 | — |

**Re-run 2026-12-02 with the re-mined prior** (song-disjoint split, `priorWeight` 1.5). Notes from the SHIPPED int8
model (`models/guitar-crnn/guitar-gaps.w8.onnx` via `transcribeGuitar` in Node, onnxruntime-node 1.23.2; note F1 dev
81.7 / test 86.2), every row scored on the same notes, Tab F1 dev / test: old prior (weight 1) 58.7 / 62.0 · **new prior
58.6 / 61.4** · GP-only prior (zero-shot) 54.8 / 56.2 · no prior 55.3 / 55.2. The 0.6-point test drop matches the
oracle-MIDI drop (72.5 → 71.8): the old prior had learned from songs now on test. Zero-shot strings no longer beat the
cost model on held-out players (56.2 vs 55.2).

For orientation only (metric definitions not verified to match, so not a like-for-like comparison): TART reports 81.35 F50
and 54.08 end-to-end Tab F1 zero-shot. Noise robustness is the model's — −0.5 F50 at 20 dB. The
gap between note F1 (~86) and Tab F1 (~58–62) is all Stage 3: **string choice is now the
bottleneck**, and solos are worst (oracle-MIDI string accuracy comp 81.0 % vs solo 56.1 %).

**Real app end to end** (`tests/bench/guitar-e2e.mjs`, headless Chromium, real worker + model +
ORT 1.23.2 from jsDelivr, no stubs; `00_BN1-129-Eb_comp`, 22.3 s): **117 notes, note F1 87.2 %, Tab F1 86.4 %**, the AlphaTex export
parses in alphaTab with **all 117 notes** in 12 bars (tempo read as 130; GuitarSet says 129); only
the three ORT 1.23.2 files + the four same-origin guitar files load; peak **+595 MB** over the page;
**3.2× real time** (single-thread WASM on this 4-core container — ~70 s per 22 s of audio; a phone
is likely slower). With an iPad Safari UA on a test-player solo (`05_SS3-98-C_solo`, 39.2 s): same
files, +629 MB, 2.5× real time, note F1 96.8 % but **Tab F1 25.8 %** — a solo line fingered in the
wrong position is the typical failure. **Bugs this run caught:** (1) `ChartPanel` auto-Simplified the
tab (a guitar line is "melodic") and exported one chord per bar → `autoSimplify={false}` on the tab
chart (+ its own overrides, it was sharing the chord chart's); (2) the bench itself clicked the
LAST "AlphaTex (tab)" button — the audio chord chart's, which renders after the tab — and read 87
"missing" notes; it now scopes to the tab panel.

**Honest limits:** zero-shot strings are the DP's guess — playable, not necessarily the player's
(no audio string evidence yet = P3). No technique classifier yet (P4): audio tabs carry no `tech`.
GuitarSet is unaccompanied acoustic guitar; a full mix must be separated first (SCNet's "other" stem holds
guitar AND keys — no open model splits them). Device check remaining: first-tap load + memory on a
real iPhone/iPad.

### Tab viewer — the AlphaTex tab drawn and played in the app (2026-10-24)

**The ask:** "I saved it as an .alphatex but I don't have anything to read it or render it." The app
wrote a tab it could not show. Now it shows it: **notation + tablature, with playback**, on iPad/iPhone.

- **Renderer: alphaTab 1.8.4 (MPL-2.0), vendored same-origin** in `vendor/alphatab-1.8.4/` (entry +
  core + render worker + audio worklet, the Bravura woff2/woff font, the 977 KB SONiVOX sf3 sound font;
  NOTICE + licences alongside). Same-origin is load-bearing: alphaTab spawns its render **worker** and
  audio **worklet** from its own URL, which a CDN copy can't do cross-origin. Files are the npm
  release's `.min.*` builds **unmodified, renamed** to the names the entry imports (`alphaTab.core.mjs`,
  `alphaTab.worker.mjs`, `alphaTab.worklet.mjs`) — `npm test` checks them byte-for-byte against the
  test dep `@coderline/alphatab@1.8.4`. The **version is in the folder name**, so those files are never
  stamped and a cached copy is always the right one; upgrading = a new folder.
- **Glue: `tab-view.js`** publishes `window.TTP_TAB_VIEW.mount(el, tex, {profile, scale, scrollElement,
  onState, onPlayer})` → `{ setTex, setProfile, playPause, stop, setSpeed, destroy }`. Lazy (nothing at
  boot; the first tab view fetches ~2.4 MB, then HTTP-cached), a failed load resets so a retry retries,
  errors come back through `onState`. `pages.yml` ships it + the folder and stamps `tab-view.js?v=`.
- **UI:** `ChartPanel` gains a **Tab** view next to Chart / Grid (`TabView` component: ▶ Play / ⏸, ■,
  speed 50–125 %, clock, "Notation + tab" / "Tab only", white paper, scrolls itself into view on a
  phone). The Tab view and the **AlphaTex (tab)** export are the SAME memo (`tabTex`), so they can't
  disagree. The 🎸 Guitar → Tab chart opens **on** the Tab view (`defaultView="tab"`). **MusicXML / GP**
  mode also opens a saved `.alphatex` (`alphaTexFromBytes` → `isAlphaTexText`: binary magics rejected
  first, then the first token must be an AlphaTex metadata tag), and the session restores it
  (`kind:"alphatex"`).
- **The tab skips Simplify** (`tabScore`): Simplify replaces a melodic line with one inferred chord per
  bar — right for a chord chart, wrong for a tab (it drew Blue Sky's lead as block chords with empty
  bars). Arrange and transpose still apply; a note under the toolbar says so when Simplify is on.
- **Key signature:** `scoreToAlphaTex(…, { key })` writes `\ks` (`_atexKey`, spelled like ABC's K:).
  **Use the compact form** (`E`, `Db`, `c#minor`): alphaTab 1.8 reads the spaced `(C# minor)` as C#
  MAJOR. All 24 keys read back as `_keyFifths` (tested). No key → no `\ks` (old output unchanged).
- **Measured** (`tests/bench/tab-view-e2e.mjs`, the real app in headless Chromium, iPad and iPhone UAs):
  Blue Sky `.gp` → 165 bars drawn in ~1 s, playback clock advances (0:03 after 4 s); the saved `.alphatex`
  from the guitar run opens (12 bars); only the vendored files load, 0 failed requests, 0 console errors;
  at 390 px the viewer scrolls into view and draws. `guitar-e2e.mjs` now also checks the 🎸 chart's Tab
  view draws (12 bars, E♭ major signature on the E♭ track).
- **Device check remaining:** first view + playback on a real iPad/iPhone (Safari audio unlock, memory on a
  long score). Not built: print/PDF of the tab (alphaTab's `print()` opens a popup — iOS-hostile).

### Guitar → Tab: alternate tunings + capo (2026-10-26)

From the review of an outside "altered chord matrix" spec (`docs/` not kept; verdict in the PR): its
tuning table was the one idea the tab path lacked. Guitar → Tab used to finger every take in standard
tuning with no capo.

- **Engine (pure, tested):** `GUITAR_TUNINGS` (10 presets: standard, half/whole step down, Drop D/C#/C,
  DADGAD, open G/D/E; ids + labels + open-string MIDI low→high) — kept SEPARATE from `TUNINGS`, which
  names imported files' tunings (`_tuningName`); new names there would rename pinned outputs.
  `capoTuning(t, n)`. `fingerScore(score, { tuning, capo })` fingers on tuning + capo with frets written
  relative to the capo (falls back to `score.soundingCapo`). `scoreToAlphaTex` writes the OPEN tuning +
  `\capo n` and checks frets against tuning + capo — alphaTab's own convention (verified: `\capo 2`,
  fret 0 on low E → realValue 42). **`soundingCapo`** marks a chart whose `midis` are SOUNDING pitches
  (audio tabs); GP imports never get it (their `midi = tuning + fret` ignores `score.capo`, pinned), so
  no GP tab gains a `\capo` line.
- **Detector:** `rankGuitarTunings(score)` = per-note `fingerSequence` cost + a prevalence prior
  (`GUITAR_TUNING_PRIOR`: Drop D over DADGAD) + 40 × the share of notes the tuning can't reach.
  `suggestGuitarTuning` fires ONLY when standard can't reach ≥ 2 notes (≥ 0.5 %). A cost-only rule
  was measured first and flagged 14/199 standard parts (mostly as Open E) — don't go back to it.
- **Measured (`tests/bench/tuning.mjs`, GP corpus):** fingering a non-standard part in its real tuning
  puts **62.6 %** of notes on the written string vs **43.8 %** in standard (18 tracks, 10,559 notes).
  Detector: **0/192** standard parts flagged; **12/18** others named (dev 4/4, test 8/14) — every miss is
  a part that never goes below standard's low E (pitch alone can't see that tuning). 26 ms for 4,000 events.
- **UI (`AudioImport`):** tuning `<select>` + capo −/+ above the 🎸 tab chart; the chart is fingered,
  labelled (`tuning`, `capo` → CSMPN `Tuning:`/`Capo:`, AlphaTex `\tuning`/`\capo`, meta line) on them;
  a dashed suggestion line ("N notes sit below standard's low E — sounds like Drop D · Use Drop D") —
  suggested, never applied (a full mix's bass also sits below E2).
- **Honest limit:** tuning detection from audio (open-string resonance) is not built; recordings for it
  are specified in `docs/CALIBRATION-AUDIO.md` (S3).

## Chord-voicing modal — guitar diagrams for lead-sheet chords (2026-10-24)

**The ask:** the traditional chord-fingering diagram players expect when reviewing voicings,
as a modal on the lead sheet (reference: the sibling **Parker-songbook-tool**, MIT, same owner),
backed by a chord library big enough for "pretty much every voicing".

- **Trigger:** tap a chord on the lead sheet (non-Edit mode) or a bar in the Grid → `ChordSheet` (was `ChordVoicingModal`; a bottom sheet since 2026-11-27, with the chord's reading above the diagrams)
  (`ChartPanel` state `voicingChoices`; a grid bar with several chords shows chips to switch).
  The old readout still updates underneath. Escape / backdrop / × closes.
- **Engine (pure, `engine.tsx`, headless-tested):** `parseChordSymbolForVoicings` (aliases
  in the shared grammar, `CG_SUFFIX_ALIASES` — `min7/m7/-7→m7`, `maj7/Δ7/Δ/^7/^→maj7`, `m/min/-→m`, `dim/°`, `dim7/°7`,
  `aug/+`, `m7b5/ø/ø7`, plus the engine's own `m7♭5`/`m(maj7)`/`6/9`/`7♭9`; the **slash bass is kept for
  display** (`C7/E`) and the lookup runs on the main chord (`C7`); `6/9` is a suffix, not a slash) →
  `voicingFormula` (an **interval grammar**: any suffix it can read gets a tone list, `required` tones
  and a drop core, so a chord the dictionary lacks still gets voicings) → `chordVoicings(dict, symbol,
  {played})` → groups **In this chart** (the file's own frets, as written) · **Slash bass** · **Library**
  (chords.json) · **Drop 2** · **Drop 3** · **Triads** · **Shells** · **More shapes**, every voicing
  pitch-validated, finger-assigned (`assignChordFingers`: index barre, ≤ 4 fingers or rejected),
  labelled with intervals, deduped across groups. `voicingToSVGuitar` maps a voicing to svguitar's
  payload (string 1 = high e, frets relative to the window). `chordSubstitutions` (ported from
  Parker-songbook-tool) is classified from the TONE SET, so every alias works; tap one → its voicings.
- **Dictionary lookup is by root PITCH CLASS** (`VOICING_DICT_KEYS`), so `Db7`/`C#7`, `Gb`/`F#` reach the
  same entry — the enharmonic-spelling limitation of a name lookup does not apply here. Suffix: exact
  name → rename table → the dictionary suffix with the SAME tone set. chords.json's `alt` is a ♭5 triad,
  NOT a 7alt, so a lead-sheet `alt` never routes there (`_VC_DICT_NAME.alt = null`).
- **`data/chords.json`** (1.2 MB, ~120 KB gzipped) = tombatossals/chords-db (MIT) via
  Parker-songbook-tool, **validated + extended** by `scripts/build_chords_json.mjs` (deterministic,
  imports the engine): every base shape is checked against its chord's formula — **162 of 3,283 were
  dropped** (wrong key, add9 filed as 9, 7♯11 filed as 9♯11, the ♭5 "alt"…); 20 qualities added (7♯11,
  13♭9, maj7♯11, m13, 9sus4, 7♭9♭13 …); every key × quality topped up to **12** shapes from
  `enumerateChordGrips` (`"generated": true`) → **10,447 shapes, 106 suffixes × 12 keys**. Slash entries
  are kept validated but not topped up (the modal generates slash grips live). Regenerate after changing
  the grammar/generator: `node scripts/build_chords_json.mjs`. `npm test` asserts every key × every
  `QUALITIES` suffix has ≥ 12 valid library shapes.
- **Glue (browser-only, `TabDecoderPro.tsx`):** `loadChordDictionary` fetches `data/chords.json` once and
  caches the promise in memory (a failed fetch clears it so the next open retries; the generated groups
  still render with a notice). `loadSVGuitar` injects the **bundled local `./js/svguitar.umd.js`**
  (svguitar 2.5.1, MIT, unmodified, SHA-256 pinned in `js/NOTICE-svguitar.txt` — no CDN at runtime) on
  first open. Fingers / Intervals is remembered per device (`ttp:voicingMode`). Tap a diagram to hear it
  (`playScore`). `pages.yml` ships `js/` and `data/chords.json` + `data/NOTICE`.
- **Gotcha fixed on the way:** `.panel-rise` used `animation-fill-mode: both`, which leaves a
  `transform` on every panel — and a transformed ancestor re-roots `position: fixed`, so the modal drew
  inline inside the panel. It is now `backwards` (same look; no kept transform). Don't put it back.
- **Measured** (`tests/bench/voicings-e2e.mjs`, the real app in headless Chromium at 390×844): Peg →
  `Em7/D` opens with **58 diagrams in ~0.9 s**, Intervals relabel, a substitution opens its own voicings,
  a second chord re-uses the cached dictionary (`/data/chords.json` and `/js/svguitar.umd.js` each fetched
  **once**, no other origin); Blue Sky rhythm part shows the file's `0 2 2 1 0 0` first. Engine: ~20 ms per
  chord. **Device check remaining:** a real iPhone/iPad (tap targets, scroll inside the modal, audio).
- **Honest limits:** standard tuning only; generated grips are playable by a 4-finger/4-fret model, not
  ranked by a guitarist's taste (the dictionary shapes come first for that reason); fingers on generated
  shapes are a heuristic; interval labels on open strings aren't drawn (svguitar has no text for them).

## Muscriptor v0.4.0 review (2026-10-25) — decisions, do not re-derive

Full write-up: **`docs/MUSCRIPTOR-REVIEW.md`**. Bench: `tests/bench/beatthis/`.

- **Muscriptor has no stem splitter.** The per-instrument zip (score.mid / score.musicxml / full_score.pdf /
  one PDF per part + `_tab.pdf` per fretted part) comes from a multi-instrument **transcription** model
  (decoder-only transformer, MT3-style tokens, 5 s chunks decoded in order), then **MuseScore 4 CLI**
  engraving on their server.
- **Weights are CC BY-NC 4.0 (gated)** → never shipped, distilled or used as a teacher (the owner's
  rule, as with MERT). They would not fit anyway: small = 103 M params = 412 MB fp32, autoregressive.
  Code is MIT → algorithms may be ported with attribution. Calling muscriptor.kyutai.org from the app
  is rejected (zero-server).
- **What v0.4 adds is post-processing**, all built on `beat_this` beats + downbeats: onset-delay/grid
  detection (circular mean of onset phase over subdivisions 1…24, |R| ≥ 0.5, ≥ 40 onsets, ≤ 40 ms),
  `regularized_beats` (fill missed/drop extra beats), least-squares tempo + steadiness (residual ≤ 5 % of
  a beat), meter only when 90 % of bars agree, a tempo map (Savitzky–Golay 9 + fewest changes within
  25 ms, on bar lines), quantise with strength, fill gaps, trim leading bars, ×2/÷2 beat scale, manual
  first-downbeat. It quantises before MuseScore because MuseScore's own MIDI quantiser is poor.
- **Measured (`tests/bench/beatthis`; 9 GP renders, ±70 ms, native ORT CPU, third-party ONNX exports):**
  beat F with drums ours **0.826** vs final0 0.646 / small0 0.684; without drums ours 0.581 vs final0
  **0.723** / small0 0.624; downbeat F final0 0.46 (drums) / 0.62 (none), which we can't do at all; meter
  right 5/9 with drums. final0 locks half a beat off on 2/9 kit mixes. Synthetic = out-of-distribution,
  so **the gate before shipping is real annotated audio** (GuitarSet beat positions + owner-annotated
  mixes), and iPhone WASM speed/memory is unmeasured (native: final0 0.07× RT / 838 MB; small0 0.05× /
  1495 MB). Official weights host `cloud.cp.jku.at` is blocked here; production must export from the
  official checkpoint, pin SHA-256, int8-weight-quantise and check torch parity.
- **Plan (in order):** P3 manual ×2/÷2 + "bar 1 here" + meter override → P2 port the MIT
  post-processing (auto grid/triplet choice, tempo map in MIDI/MusicXML/playback) → P5 stereo-split
  check-by-ear playback → P4 "⬇ All parts (zip)" from `chartsFromStems` (STORED zip + CRC32, no dep) →
  P1 `beat_this` behind the real-audio gate, as a fallback-safe second tracker → P6 import Muscriptor
  zips + add SMF import (**P6 built 2026-10-25** — next section; **P1–P5 built the same day** — "Beat grid,
  tempo map, …" below).

## Muscriptor zip + MIDI import, Harmony reading, key spelling (2026-10-25, built)

Plan item P6 from the review, plus the owner's go-ahead on key-aware spelling. Fixture: the owner's
real Muscriptor v0.4 output, `tests/fixtures/muscriptor-saddle-up_sheets.zip` (score.mid +
score.musicxml, STORED like Muscriptor; PDFs dropped). E2E: `tests/bench/muscriptor-e2e.mjs`.

- **What a Muscriptor zip holds:** 5 parts (piano, 5-string bass, guitar, drums, voice), 31 bars, ♩=67,
  **no chord symbols**, MusicXML by MuseScore 4.7.4 (key −4), MIDI with named tracks, one tempo, **no
  time-signature or key metas**, a `muscriptor:bar_offset` marker (bar 1 already at tick 0).
- **Zip** (`parseScoreZip`, `_zipEntries`/`_zipRead`): the dispatcher's `PK` branch keeps `gpUnzip`
  for any zip holding `score.gpif`; anything else opens `META-INF/container.xml`'s rootfile (.mxl),
  else `score.musicxml` / any MusicXML, else `score.mid` / any MIDI. Method 0 and 8 (DecompressionStream).
- **MIDI** (`parseMidiFile`, `_readSmf`): one part per track (format 0 split by channel; channel 10 has
  no pitched events), bars cut in TICKS from the meter metas (4/4 when none), first tempo, onsets within
  1/24 beat grouped, a note held across a bar line re-sounds at the next downbeat. `_midbuf` rides on the
  score for ♯♭ / part re-parse.
- **Harmony** (`HARMONY_PART = -1`, `mergePartNotes`, `harmonyPartIndices`): every pitched part except
  voices/drums (`_HARMONY_EXCLUDE`, by name; all pitched parts if that leaves none) read together **from
  the notes' real written lengths** (`_musicXmlPartNotes` for MusicXML). The first version merged the
  score EVENTS, whose `qdur` is only the gap to the part's next onset — a piano chord held under a moving
  melody counted for a 16th, and bars 11–12 read `Fm | C` from MusicXML but `Dbmaj7 | Bb` from MIDI. With
  real lengths the two importers agree on bars 1–16 and 26/31 overall (the rest: MuseScore re-quantised
  the rhythm when it engraved). A zip or MIDI with several parts lands on Harmony; a plain MusicXML still
  lands on part 0 (the pinned multi-part test is unchanged). The UI shows a "Harmony (all pitched parts)"
  chip for MusicXML/MIDI; a merged score auto-Simplifies (one chord per bar).
- **Measured on Saddle Up (Pro names, key spelling):** F minor (0.85), `Fm9 | Bbm9 | Fm7 | Bbm7 | Eb/F |
  Bbm7 | Db | Bb7/Ab | Fm | Bbm9 | Fm | C | Fm | Bbm7 | Dbmaj7 | Bb7 …`. Single parts disagreed (piano bar 2
  `C#maj7`, bass `Bbm9`); CSMP's old whole-bar MIDI import gave `C7b9/Bb` (voice pollution).
- **Key-aware spelling** (`spellScoreForKey`, `keyNoteNames`, `keyNameForKey`, `spellSymbolForKey`):
  roots and slash basses by scale degree via `_keySpeller` (Db in F minor, G# in E, C# leading tone in D
  minor; C major = the family table; a double accidental falls back to the family name). **Default ON** in
  ChartPanel (`useSpellingPref`, `ttp:spelling` = `key` | `family`, select "Spell for key"), only when the
  ♯♭ setting is the family default (Flats ♭ stays all-flat). Chain: `nscore` (named) → key analysis →
  `tscore` = spelled → display, exports, handoff; exporters take `opts.spellKey` so `Key:` / `{key:}` match
  (`_exportKeyName`). **Parsers keep the family table**, so every pinned importer output is unchanged —
  this bends the "always C#" rule only on screen and in exports, by the owner's decision.
- Found, not fixed (pre-existing): at 390 px the mode-tab row (Manual … Tuner) is wider than the screen.

## Beat grid, tempo map, learned downbeats, check by ear, All parts (2026-10-25, built — Muscriptor P1–P5)

Every chart made from one recording (chord chart, Voices (ML), Guitar → Tab, every stem chart) now sits
on ONE beat grid instead of a fixed ♩= laid from t = 0. Engine (pure, headless-tested); UI glue in
`TabDecoderPro.tsx`. Benches: `tests/bench/beatgrid.mjs`, `tests/bench/beatthis/`, `tempo-e2e.mjs`,
`parts-e2e.mjs`.

- **P2 — Muscriptor's grid post-processing, ported** (MIT, `utils/beats.py` + `utils/midi.py`):
  `fitTempo` (least squares), `regularizedBeats`, `smoothedBeats` (Savitzky–Golay quadratic, 9),
  `rescaledBeats` (×2/÷2 keeping the bar phase), `inferBeatsPerBar` (90 % agreement or null),
  `estimateOnsetDelay` (circular mean over subdivisions 1…24 → lag + straight/triplet grid),
  `makeBeatGrid` / `resolveBeatGrid` (the user's corrections), the timeline (`timelineSimplified` = fewest
  tempo changes within the tolerance, on bar lines; `timelineTempoChanges`; `timelineForGrid`),
  `quantizeBeatNotes` (strength), `fillBeatNoteGaps`, `leadingEmptyBeats`. **Equal to Muscriptor's own
  Python to float noise** on 14 seeded cases (`tests/fixtures/beatgrid-parity.json`, written by
  `scripts/beatgrid_parity.py` from v0.4.0's functions).
- **`audioBeatTimeline(beats, timing, { downbeats, beatsPerBar, firstSound, tolerance })`** is the one
  call the UI makes. `audioEventsToScore(events, { timeline, quantize, trimLeadingBars })` and
  `polyNotesToScore(…, { onsetDelay })` lay a score on it; the score carries `timeline`, `tempoMap`
  ([{ bar, beat, bpm }], null when steady), an exact `tempo` and `audioOffset` (recording seconds at bar 1).
  **Without `opts.timeline` the old fixed-♩= placement is unchanged** (pinned by the existing tests).
- **The tempo map reaches everything**: `scoreBarTempos` → `scoreEventTimes` (playback), `scoreToMidi`
  (tempo metas; exact tempo for timeline charts), `scoreToMusicXML` (`<sound tempo>` per change),
  `scoreToABC` (`[Q:]`), `scoreToAlphaTex` (`\tempo`), `scoreToCSMPN` (`Tempo Map: 1=117.6 9=119.2 …`,
  read by Chord Sheet Maker Pro), `applySectionsToScore` (seconds → bars via the timeline). Changes sit on
  bar lines, so a per-bar tempo is exact. ♩= still scales a mapped chart in proportion.
- **Measured (GuitarSet, 200 tracks, ±70 ms; GuitarSet starts every take on a beat, which flatters the old
  t = 0 grid):** beat F fixed ♩= 38.9 → timeline **41.9**, tracker ceiling 42.2; ×2/÷2 recovers up to 58.3
  (our tracker reads ~30 % of tracks at half/double speed). **Tempo-map tolerance:** Muscriptor's 25 ms for
  beat_this; **50 ms for our DSP tracker** (its jitter otherwise becomes 8 tempo changes per 30 s take; 50 ms
  → 4.4 for −0.6 F). One fixed tempo scores 36.6, so "follow" stays the default when not steady.
- **P3 — Tempo & bars panel** (`useBeatGrid` + `TempoBarsPanel`; single-file panel AND stems panel): Follow
  the performance / One fixed tempo, ♩= ±1, ÷2 / ×2, meter 2–7/4, bar line ◀ beat / beat ▶ / **Bar 1 here**
  (at the playhead), back to detected. Bar 1 = the bar the first chord/note sounds in (`firstSound`), shared
  by every chart from that recording, so bar numbers agree. Vocal-score export keeps one ♩ but starts at
  the grid's bar 1.
- **P1 — beat_this (learned beats + DOWNBEATS)**, on demand: `beat-model.js` → `beat-worker.js` →
  `beat-model-core.js`, the guitar CRNN's rails (pinned ORT 1.23.2 plain WASM, `capWasmMemory`, one thread,
  Cache API + SHA-256, worker ended after each job). Model: official `final0.ckpt` (SHA-256 `8c328b45…8331`;
  the official host is blocked, so taken from two byte-identical independent HF re-uploads) →
  `scripts/beatthis_export.py`: fp32 ONNX, **dynamic time axis** (= PyTorch to 2.2e-6 at 1500/1129/64 frames)
  → weight-only int8 **24.1 MB** (548/557 beats within one frame of PyTorch; since 2026-10-26 the time attention
  is sliced, ~half the memory, same logits — see "Phone memory" below). The log-mel is in JS
  (`beatThisLogMel`, = torchaudio to 1.5e-4, `tests/fixtures/beatthis-features.json`); windows /
  aggregation / peaks ported (`beatThisChunks`, `beatThisAggregate`, `beatThisPeaks`,
  `trackBeatsWithModel`). Runs on the ORIGINAL-rate mono audio resampled to 22.05 kHz (its mels reach 11 kHz).
  - **Pad short pieces (default `padShort: true`)**: beat_this was TRAINED with sub-30 s pieces padded to
    30 s, but its own inference runs them as a short window. Padding: solo beat F 69.6 → 75.9, tempo Acc1
    59.5 → 81 % (42 solos) — equal to a padded fp32 reference (76.0). Don't remove it.
  - **Real-audio gate (GuitarSet SOLO takes — beat_this trained only on the comping takes, so solos are held
    out), 44 tracks:** beat F built-in 46.9 → **75.6**, tempo Acc1 75 → **80 %**, downbeat F **54.1** (none
    before). Comping takes read 99.6 but are training data — don't quote them. Meter inference (90 %
    agreement) rarely fires on solos → falls back to the meter picker. Speed: ~0.5× real time single-thread
    WASM (Node, 4-core container; ~2 min per 4-min song); app run: 17 s for a 30 s take.
  - Browser-verified (`tempo-e2e.mjs`): loads only `beat-model.js`, `beat-worker.js`, `beat-model-core.js`, the
    model and ORT 1.23.2's three files.
- **P5 — 🎧 Check by ear** (`CheckByEar`, Muscriptor's stereo split): recording hard left, chart synth hard
  right (stereo source halved, as Muscriptor), or Mix with a balance slider; the chart plays on the
  recording's clock (`scoreRecordingTimes` = chart time + `audioOffset`), so it follows the tempo map. On the
  chord chart, Voices (ML) and Guitar → Tab. ChartPanel's reference-audio highlight now honours `audioOffset`.
- **P4 — ⬇ All parts (zip)** (stems panel; `partsZip`, `zipStore` STORED + `crc32`, `scoresToMultipartMusicXML`,
  `scoresToMidi` format 1): per part `NN_<part>.musicxml / .mid / .csmpn`, `.alphatex` for guitar/other
  (standard) and bass (4-string), plus `full_score.musicxml` and `score.mid` (conductor + named tracks, drums
  ch. 10). Our own zip reader and MusicXML parser read it back (tested). **→ Chord Sheet Maker Pro (all
  parts)**: the `csm:handoff:v1` envelope with the band chart as `formats` + optional `parts[]` (one CSMPN
  per pitched part); CSMP files each part in its library (`handoffParts.js` there). Browser-verified across
  both apps on one origin (`parts-e2e.mjs`).

**Honest limits:** the built-in tracker is the ceiling without the model (~42–47 beat F on real guitar);
beat_this is on demand (24.1 MB) and only downbeat-tested on guitar takes — full mixes with drums were only
measured synthetically (where our tracker won on beats); WebKit speed/memory unmeasured (device check).
The vocal score stays one-tempo. `parts[]` is documented in all three repos (the canonical
`chord-sheet-maker/docs/HANDOFF-CONTRACT.md` since 2026-10-26).

## Phone memory — Adelaide on an iPhone (2026-10-26)

**Report:** a 3:24 song ("Adelaide", Joe Robinson: voice + guitar) on an iPhone. The tab was killed twice: once
after running everything (A/B clarity, 🥁 Find bar 1 (ML)), and once at the end of a Low-memory + Faster split,
just before the charts appeared. iOS kills the whole page process, workers included. Headless Chromium also runs
workers inside the renderer, so the **largest process's PSS** is the number to watch.
`tests/bench/split-mem-e2e.mjs` (real app, real mp3, iPhone UA, `--pre ab,beat`, PSS every 250 ms → `mem.json`)
measures it phase by phase; `--repo <checkout>` runs an older commit for before/after.

**1. Stems (#129, merged):** 16-bit stems end to end (page → worker as Int16, the core returns Int16 via
`output: "int16"`, `toI16` = encodeWav16's rounding). Streaming block output: everything before the next block's
start is final, so only the 1.5 s cross-fade tail is carried (no whole-song float accumulators; bit-identical in
float). Charting runs **one instrument at a time**, transferring each resampled stem to the engine worker
(`_engineRPC(fn, args, transfer)`; a detached buffer skips the main-thread fallback). Largest process, old → new:
charting **1070 → 641 MB**, after the charts **999 → 551 MB**.

**2. beat_this (this change):** one 1500-frame window needed **~1 GB** of WASM memory (onnxruntime-web 1.23.2,
Node; arena / mem-pattern / optimiser level all 975–1002 MB, so ORT has no lever). The cause is the model: the
frontend attends over TIME separately for each of 32 / 16 / 8 frequency rows (and the 6 main layers over 16
heads). Each is a 1500 × 1500 score matrix, ~288 MB per frontend block before softmax copies.
`scripts/beatthis_export.py` step 0 (`SlicedAttend`) now computes the same attention one (batch × head) slice at
a time: **peak 1,008 → 502 MB**, same run time, session creation 0.9 → 3.8 s, model 22.5 → 24.1 MB
(SHA-256 `b3288b0e…1892`, rebuilt twice byte-identically). Outputs are **identical**: max |Δ logit| = 0 on a
1500-frame input, and identical beats + downbeats on 50/50 GuitarSet solos (`js-eval.mjs`, RSS 1,082 → 521 MB,
0.44× → 0.40× real time). Real app on Adelaide: the beat_this step's largest process **1,301 → 761 MB**.
- **Rejected — shorter windows.** `trackBeatsWithModel(…, { chunk })` exists for benches (memory 1500 → ~1 GB,
  1000 → 664 MB, 750 → 549 MB), but accuracy drops on the 50 solos: beat F **68.0 / 61.5 / 59.9**, downbeat F
  50.1 / 43.9 / 41.4, Acc1 72 / 66 / 60 %. The app keeps 1500 frames; don't trade accuracy for memory here.
- Don't "fix" the model with a frequency-time split of the frontend: its partial transformers attend over time,
  so the frontend is not time-local and can't be run in time pieces with the same result.

**Where it stands (largest process, MB, Adelaide, iPhone UA, Low-memory + Faster):**

| phase | before #129 | #129 | + sliced beat model |
|---|---|---|---|
| decode + chords | 501 | 484 | 484 |
| A/B clarity | 485 | 464 | 474 |
| 🥁 beat_this | 1213 | 1301 | **761** |
| separating | 1275 | 1216 | 1154 |
| charting | 1070 | 641 | 652 |
| done | 999 | 551 | 552 |

**3. Find bar 1 still killed the page on an iPhone (2026-10-27)** — "a few windows in" after uploading an MP3.
Measured (`split-mem-e2e.mjs --pre beat --no-split 1` now records a phase per beat window; 4-min Peg MP3, iPhone
UA): the peak is the model LOAD + first window, not a per-window climb (831 MB; windows 2–8 flat at ~628). In Node,
the beat worker's own WASM heap is only ~160 MB and window length barely moves it (1500 / 1000 / 750 frames →
162 / 135 / 113 MB), so shorter windows are still not worth their accuracy. With V8's optimising compiler off
(`--liftoff-only`) the worker's RSS falls 473 → 234 MB: about half the worker is the engine COMPILING ORT's WASM,
which Safari's JSC also does (OMG tier-up, after a few windows of warm-up), and the page can't control. What the page
CAN control, now done: (1) `_releaseEngineWorker()` ends the idle engine worker (its heap keeps what the chord
analysis grew) before Find bar 1, Guitar → Tab and Split — −82 MB at the beat peak; it is recreated on the next RPC
and never ended with calls in flight; (2) the fresh mono copy is handed over (`TTP_BEAT_MODEL(…, { transfer: true })`),
not copied again; (3) the worker builds the log-mel first (`beatSpecOf` takes and clears `job.pcm`;
`engine.trackBeatsFromSpec`, = `trackBeatsWithModel` exactly) and only then loads the model, and no variable holds
the weights after the session is made. Together: peak **831 → 679 MB**, windows 628 → 549, page after 344 → 278.
Plus stages in the chip (analysing the audio → loading the model → starting the AI runtime → tracking the first
30 s → k/N) and a crash rail (`ttp:beat:inflight`): if iOS ends the page mid-run, the next load says where it was.
**Device check remaining:** Find bar 1 on the iPhone; if it still dies, the crash-rail message names the stage.

The split is now the peak: the compact SCNet working set (~650 MB) plus the page (decoded song, analysis copies,
the growing 16-bit stems — on the device, not in memory, since 2026-12-25: "Splits that survive", ~215 MB less for a
4-minute song late in the split). Next lever if a phone still dies there: drop the page's own float copy of the decoded
song during the split. **Device check remaining:** re-run Adelaide on the iPhone.

## Workbench — the TTP audit work orders WO-1 … WO-7 + quick wins (2026-11-03 → 04)

Source of the plan: `docs/TTP Audit & work order roadmap.md`. All seven work orders shipped in order
(PR #134, merged 2026-11-03), the quick wins in the follow-up PR. **Every piece is additive**: with a
feature off or given no input, the engine returns its input / its old output, so the validated corpus
stays byte-identical. Pure logic lives in `engine.tsx` (each WO has a `WORKBENCH · WO-n` header block —
read it before editing); browser glue in `TabDecoderPro.tsx`. **Tests:** `tests/workbench.mjs` (runs
inside `npm test`, 191 checks) + one real-app e2e per WO (`tests/bench/*-e2e.mjs`, recipe in
`tests/bench/README.md`). Keep `engine.txt` / `TabDecoderPro.txt` mirrored.

### WO-1 — note-level correction (the ScoreEdit layer + Notes view)
- **The parsed score is never mutated.** A correction is an op list `{ v:1, ops, groups, redo }`
  (`EDIT_OPS`: `note.add/remove/move/dur/string/tech`, `chord.refinger`, `symbol.lock`) that
  `applyScoreEdits(score, edit)` replays. No edit → the SAME object; untouched bars by reference.
- **Note ids are positional** in the BASE score, `n<bar>.<tick>.<midi>` (+`.<k>` for unisons) at
  `EDIT_PPQ` 480 per quarter — the parsers are deterministic, so a re-parse (restore, ♯♭, part switch)
  reproduces them and the session stores bytes + ops, never the derived score. An edited event carries
  `notes[]` so a moved note keeps its id. Re-applying an edit to its own output changes nothing.
- The score model is harmonic, so `note.dur` is an ONSET edit (a rest opens behind it).
- An edited onset is **re-recognised** by the engine (`symbolForMidis`) unless `symbol.lock`; a locked
  event is `reviewed` (respell skips it) and `transposeScore` moves its TEXT (`transposeSymbol`).
  `transposeScore` drops `notes` (positional ids don't survive a transpose).
- Pure undo/redo (`editPush/Undo/Redo`, `isScoreEdit` guards a restore), `scoreNoteList`, `snapTicks`
  (`EDIT_SNAPS` incl. triplets), `scoreTimeMap` (follows `score.timeline`), `noteRollSpectrogram`.
- UI: **Notes** view (piano roll + tab grid + optional recording spectrogram on one scroller, windowed to
  the visible bars), select/draw/erase, drag pitch/time/length/string, fret entry, techniques, auto-finger,
  lock, shortcuts. Edits persist in the session meta, scoped to the chart they were made on.
- Measured: 60 ops on 400 events ≈ 2 ms (apply + AlphaTex ≈ 10 ms; target < 150 ms).

### WO-2 — practice
- `timeStretchChannels`/`timeStretch`: **WSOLA** (±12 ms tolerance, coarse search on a 4× decimated
  signal + full-rate refine; stereo shares one set of frame positions). Pitch shift = stretch by 2^(s/12)
  + the Kaiser-sinc resampler. 0.6× and +2 st land within 0.1 ¢; 60 s of audio in ~0.8 s.
- `loopRegion` / `clickTimes` / `renderClicks` / `clickTrackWav` on the score's own clock (tempo map +
  recording offset); `renderScorePcm` (additive synth for charts without audio); `practiceCompare`,
  `practiceTargets`.
- `createLiveChordTracker`: template match on the chart vocabulary + median + **hysteresis** (2 frames,
  a margin, ≥ 0.4 s held) + energy/flatness no-chord gate. 16/16 bars right at 100 and 140 bpm.
- UI: ChartPanel **🎯 Practice** (A–B bars loop, 50–125 %, ±6 st, metronome, count-in, sample-exact Web
  Audio loop, click-track WAV, Wait-for-me mic coach) and a **Live chords** mode (mic → tracker, capo
  shapes, trainer). Real app with Chromium's fake mic reads C G Am F in order.

### WO-3 — lyric alignment + chords-over-lyrics sheet
- **Line-level, by design** (syllables aren't separable from a vocal stem without a phoneme model):
  `voicedPhrases` (RMS vs the stem's own floor, hysteresis) → `countSyllables` (Intl.Segmenter, vowel
  groups) → `alignLyrics` (since 2026-12-06 a segmentation of the sung phrases — see "Lyric line timing"; was a
  proportional syllable model snapped to phrase starts, still `method: "proportional"`; section labels as hard anchors, beat snap; no recording → spread over the bars at low
  confidence). Every line carries a confidence and can be nudged (`nudgeLyricLine`).
- Exporters: `lyricsToLRC`, `scoreToChordProWithLyrics` (round-trips through `parseLyrics`),
  `scoreToLyricsSheet` / `lyricSheetRows` (chords over words, collision padding — the later chord wins).
- `csm:lyrics:v1` gains optional `timing.lines` (CSMP Perform Lyrics can scroll on time).
- Measured: synthetic sung stem → median line-start error within one beat; Peg vocal stem, 10 lines in
  0.17 s in the real app.

### WO-4 — instruments + arrangement levels
- `INSTRUMENTS` (guitar, uke GCEA re-entrant, baritone, mandolin GDAE, 4/5-string bass, piano).
  `fretVoicings`: generic N-string grip enumerator, **hand span is a HARD constraint**, capo, required-tone
  shedding on 4 strings (5th, then root → rootless), bass double-stops, a marked one-fret stretch fallback.
  `pianoVoicings`: close + inversions, shells (R–7–3 split across hands when wider than a 9th), rootless
  A/B **only when a 9th is written**, spread, two hands, each hand ≤ a 9th, ranked by
  `voiceLeadingDistance`. `assignChordFingers` / `voicingToSVGuitar` take N strings (6-string output
  unchanged) + left-handed mirroring.
- `arrangementLevels(score, "beginner"|"intermediate"|"advanced")`: beginner = one chord/bar, triads,
  quarters, nearest open-chord key at or below + a capo hint (key read from the ORIGINAL score, not the
  simplified melody); intermediate = 7ths + inversions, eighths; advanced = as written. Non-mutating, stable.
- Coverage: every quality × 3 roots ≥ 6 shapes on uke/mandolin/baritone/bass and piano — **except
  baritone dim7 = 5** (symmetric chord; documented, not a bug).

### WO-5 — drum + piano notation, all-parts deliverables
- `transcribeDrums(…, { kit:"full" })`: the validated 3-NMF still finds the onsets (default path
  unchanged); `_classifyFullKit` then classifies each from the signal around it — body pitch + pitch drop,
  broadband share, high-band decay above the pre-onset level (open-hat vs crash boundary 1.9 dB), ride
  peakiness (> 22) — into kick / snare / closed + open hat / crash / ride / 3 toms, with tom re-trigger and
  stick-click rejection. Rim-shot / clap read as snare (honest limit).
- `drumHitsToMusicXML` (percussion clef, hands up / feet down, GM `<midi-unpitched>`, x / circle-x heads),
  `drumHitsToAsciiTab`, `drumKitToMidi`; `drumPattern` adds rows only for pieces that occur.
- `pianoScoreFromNotes` (2-means hinge pulled toward C4; a too-wide chord spills to the other hand) +
  `scoreToPianoMusicXML` (one part, grand staff).
- `partsZip` adds drum `.musicxml`/`.txt`, a piano `_grand-staff.musicxml`, and merges the drums into
  `full_score.musicxml`; `parseScoreZip` prefers `full_score.musicxml`.
- Measured on a rendered 9-piece kit (4 seeds × 44.1/48 kHz): every class F1 ≥ 0.88 — **synthetic, the
  same kit tuned and scored, so optimistic**. Real-drum calibration is still open.

### WO-6 — library, setlists, bundles, print, share
- Pure: `makeProjectRecord` / `isProjectRecord` (`PROJECT_SCHEMA` 1), `searchProjects` (every word,
  accent-folded, tags; 200 projects ≪ 1 ms), setlist ops, `exportProjectBundle` / `importProjectBundle`
  (STORED zip: `ttp-project.json` + source + `edits.json`).
- Glue: IndexedDB `ttp-projects` (`projects`, `setlists`, `files`) with source bytes in OPFS
  `projects/<id>.bin` (IndexedDB fallback). Every opened file joins the library automatically and follows
  its session meta; opening one replays the validated restore path. Setlists with per-song
  transpose/capo and Play set (Prev / Next).
- **Print / PDF**: a light `PrintSheet` (header, chords used as diagrams, chart / grid / lyrics; the tab
  prints its own alphaTab pages), A4 / Letter, `:has()` print CSS. **Load-bearing:** the page declares
  `color-scheme: dark`, which made the PRINT canvas (margins) dark — printing sets
  `html.style.colorScheme = "light"` + white backgrounds and restores afterwards. Exports can go to the
  share sheet (`navigator.share`, download fallback).

### WO-7 — techniques from audio + tuning / capo
- `pitchTrack`: normalised squared difference over only the lags within ±7 st of each transcribed note
  (cheap on a whole solo). `detectGuitarTechniques` on the guitar model's single-line notes — bend (rises
  ≥ 0.9 st ABOVE the note; a slide's destination is not a bend), vibrato (4–8.5 Hz, ≥ 20 ¢, ≥ 150 ms), slide vs
  hammer/pull (no new attack; glide vs jump), ghost (checked first: < 0.3 of the line's median peak and < 0.25 s),
  palm mute (≥ 0.18 s, centroid < 3.2 × f0, RMS down to < 0.25 within 140 ms). Chords untouched. Harmonics not detected.
- Techniques ride per pitch (`ntech`) through `polyNotesToScore` → `audioEventsToScore`; `fingerScore`
  files them under each pitch's string, so AlphaTex writes them. Absent → scores unchanged.
- `detectTuningAndCapo`: tuning via the validated "standard can't play these" gate; **capo only past
  thresholds measured at ≤ 0.5 % false positives** (`minOpenGain 0.25, minOpenShare 0.35, minCostGain
  1.0`) — and that finds only ~2 % of simulated capo parts: **from pitches a capo is almost
  indistinguishable from a transposition** (open-string share tracks the key). Suggest + Apply/Undo, never
  auto-apply. Don't loosen the thresholds without real capo recordings.
- Measured: rendered phrase with 8 techniques + negatives → 8/8, 0 false at 20 dB SNR; real app with the
  real CRNN → all 17 notes, one extra bend.

### Quick wins (follow-up PR)
- **Chord edits follow the transpose.** `overrides` are stored in the UNTRANSPOSED key; ChartPanel shows,
  exports, prints and hands off `ovT` (transposed via `transposeSymbol`) and writes back through
  `setOverridesT` (transposed back). Before, an `A7` edit still read `A7` at +2. Persisted meta unchanged.
  ⚠ `ovT` is declared ABOVE `chordSeq` — `chordSeq`'s memo calls `symOfRaw` → `ovT`, and a later
  `const` is a temporal-dead-zone crash that blanked every chart. Keep the order.
- **Nashville numbers**: the numerals toggle cycles `I·V·vi` → `1·5·6m` → off; `nashvilleFor(symbol, key)`
  (minor keys count from their own tonic; the suffix is read from the symbol so `6/9` survives).
- **⧉ Image**: `scoreToGridSVG(score, opts)` (pure, light theme, no external fonts) → canvas at 2× → PNG on
  the clipboard (`ClipboardItem`), else the share sheet / a download.
- Already in WO-1: 390 px overflow (`minmax(0,1fr)` + `minWidth:0`, wrapping mode tabs).
- e2e: `bench/quickwins-e2e.mjs` (edit A7 → B7 at +2 → A7 at 0; I·V·vi → Nashville → off; 1760-px PNG on
  the clipboard; no console errors).

### Honest limits / device checks remaining
Mic (Live chords, Wait-for-me), Web Audio practice loop, print-to-PDF on iOS, `navigator.share`,
clipboard images and IndexedDB/OPFS quotas are device-only — smoke-test on a real iPhone/iPad. Drum
classification and technique detection are validated on rendered audio only; lyric alignment is line-level.

## Chord reading — full mixes, the song key, chord length, review delete (2026-11-04)

**Report (iPad, a Motown full mix the owner says is in G):** the review list held 120–133 "chords",
several per second (0:00, 0:01, 0:01 …); Am7 / A7 / A / Gm / Ab7 / Bbmaj7 everywhere; picking a key or
Simplify changed the labels but not what was decoded; no way to delete a chord. Measured before building
(`tests/bench/rhythm-key.mjs`, `tests/bench/fullmix.mjs`):

- **The bench had no full-mix condition.** `fullmix.mjs` adds one (every pitched GP track + a vibrato lead
  + drums, truth = the comp track). It reproduces the report: root **77 % on a stem → 55 % on a full mix**,
  **74 chord changes/min vs the truth's 48**, 22 % of chords shorter than a beat.
- **Tuning was ruled out:** the same mix +45 ¢ (an old tape running fast) decodes as well (55.3 vs 54.4).
- **Am7 in G is not a bug:** it is ii7 (A C E G, all in G). In G the out-of-key chords are A / A7 (C♯),
  Gm (B♭), A♭7, B♭maj7, E (G♯). Say this plainly when it comes up again.

**What shipped (engine pure + tested; UI glue in AudioImport / ChordReview / StemsPanel):**
- `minDurationChordPath(E, gated, minUnits, opts)` — exact semi-Markov Viterbi: every chord ≥ `minUnits`
  grid units (rests and the two end runs may be shorter); proven optimal against brute force (60 random
  cases in `tests/chord-reading.mjs`). `transcribeChordsV2({ minChordBeats })`; posteriors stay the HMM's.
- **Evidence-adaptive decoding** (`_adaptToEvidence`, default on): if the duration-weighted mean chord
  probability is < `adaptiveBelow` 0.72, re-decode with `changePenalty` 0.3 and ≥ 1 beat per chord. Results
  carry `evidence` + `adapted`; the UI shows a "Weak chord evidence — sounds like a full mix" banner that
  points at the stem split. Off with `adaptive:false` or an explicit `changePenalty` / `minChordBeats`.
  A hard stem-vs-mix classifier was tried first: the decoder's statistics overlap (prob p50 0.80 stems vs
  0.67 mixes, wide tails), so the rule adapts to evidence, not to a guessed source type.
- **The song key** (`opts.key` "G" / {tonic,mode}, `keyLock` "guide" | "strict"; `keyLockPenalties`):
  guide = 0.04 × out-of-key tones; strict = only the key's chords. Mode mixture counts as in key at half
  cost / allowed: major ♭VII ♭VI ♭III iv, minor IV V7 (harmonic/melodic). With a key, `analyzeAudioChordsV2`
  decodes ONCE in it (no auto-key pass) and returns `key.set`.
- `removeChordEvents` / `mergeShortChords` — delete = the chord before rings on (the first chord's time goes
  to the next); same-symbol neighbours rejoin; reviewed chords are never merged away.
- UI: **Song key** select + Prefer key / Only key chords (per device `ttp:keyUse`) + **Chord changes**
  Auto / ≥1 beat / ≥½ bar / ≥1 bar (`ttp:chordChanges`) → any change re-decodes; the audio chart's own key
  picker IS the song key (picking a key there re-reads the chords); ChordReview rows show duration, ✕ per
  row, ✕ Delete selected, ⇤ Merge chords shorter than a beat; the stem charts take the same reading opts
  and re-chart (no re-split) when they change.

**Measured on the held-out half** (Pro names, 7 conditions incl. full mix; before → after):
root 69.2 → 68.5, majmin 70.5 → 70.0, seg 77.6 → 77.6, **changes/min 57.1 → 47.2 (truth 48.5)**, sub-beat
chords **17.7 → 10.2 %**; full mix alone: majmin 56.0 → 56.8, seg 71.2 → 73.2, changes 71.8 → 54.6.
The default is a readability win at ±1 accuracy. ≥½ bar / ≥1 bar cost −6 / −15 root (options, not defaults).

**The song key does NOT make chords more correct — do not re-derive.** With the TRUE key (analyzeKey over the
notated chords): prefer −0.2 root held-out (diatonic songs −0.2), only-key −5.4 (diatonic −1.8); weight 0.09
cost −1.2 on dev; on full mixes it is ±0.3. Real songs, even "diatonic" ones, spend time on chromatic chords
(the corpus: 0–95 % of the true chart outside the key, blues/jazz/soul 37–77 %), and the decoder's own auto-key
prior already tips close calls. What the key DOES do: out-of-key time 33 → 29 % (prefer) / 20 % (only), the
review alternatives obey it, and the chart/exports are named in it. That is why it is opt-in and the tooltip
says "only key chords" is wrong for blues/jazz.

**The real lever for a full mix is separation**: split → the Full band / Guitar / keys chart (chords from the
guitar+keys stem, bass from the bass stem). Measured before (SCNet real run): mix 51.6/54.3 root/majmin →
separated 56.7/58.7 → perfect stems 65.2/64.1. Slow on a phone (Low-memory ≈ 4–6× real time).

Tests: `tests/chord-reading.mjs` (in `npm test`). Benches: `rhythm-key.mjs`, `fullmix.mjs`, `reading-e2e.mjs`
(the real app on a G-major full mix: banner, key re-decode 2 → 0 out-of-key chords, chart key picker → decode,
≥1 bar 49 → 30 chords, delete 8 → 7, merge 7 → 5, no overflow at 390 px). Device check remaining: the owner's
own recording on the iPad.

### The chosen chord is the top percentage — `labelBy: "posterior"` (2026-11-18)

**Report (iPhone, ⚡ Auto on):** rows like `Gmaj7 14 %` chosen next to `G 42 %`. Auto was not the bug: it keeps
the decoder's label. The label came from the **Viterbi path = the best single STATE**, while the review list shows
**posterior mass summed per LABEL**, and one written chord is several states (Pro: "G" = G + Gsus2 + Gadd9 + its
hidden inversions; "Gmaj7" = Gmaj7 + G6). Worse, with a minimum chord length (≥1 beat / ≥½ bar, or the adaptive
full-mix re-decode) the path is the semi-Markov decode while the percentages are the plain HMM's — on seeded
synthetic audio it chose chords at ~0 % next to a 40 %+ alternative.
- **Fix (`transcribeChordsV2`, default):** keep the decoder's SEGMENTATION, name each segment by the label with the
  highest posterior mass over its beats (minimum Bayes risk per segment), join same-name neighbours.
  `opts.labelBy: "path"` = the old behaviour (bench only). All states of one label share `midisOf`, so the voicing is exact.
- **Measured (Pro names, 6 conditions incl. full mix; old → new):** chosen below an alternative **3.4 % of 7,153 chords
  (gap up to 67 pts) → 0**. Held-out: default root 72.3 → 72.5, majmin 73.6 → 74.2, sevenths 67.0 → 67.6, seg ±0.1,
  changes 45.4 → 44.1/min (truth 48.7); ≥1 beat majmin 72.1 → 72.7; **≥½ bar sevenths 55.8 → 58.9**, root 64.4 → 65.4,
  seg 70.4 → 69.2; full mix ±0.2. Run time unchanged (labels precomputed per state).
- Guard: `tests/chord-reading.mjs` "the chosen chord is the top percentage" — the old labels reproduce the mismatch,
  the new ones never choose below an alternative, boundaries ⊆ the path's, same-name neighbours joined, Auto picks
  the top; mutation-tested (fix off → 2 failures). Device check remaining: the owner's recording on the iPhone.
- "Inconsistent results" between two runs of one song = different reading settings (song key, chord changes, the
  adaptive full-mix re-decode); the decode itself is deterministic for one file + one set of settings.

## Score ↔ recording link — notation and audio read together (2026-11-06)

**The ask:** the notation paths (C–G) and the audio tools had no connection; a recording plus an accurate
MusicXML / Guitar Pro file should give a better chart than either. Full write-up + every number:
**`docs/SCORE-AUDIO-LINK.md`**. Engine block "SCORE ↔ RECORDING LINK" (pure, worker-safe); UI
`ScoreLinkPanel` in the Audio panel. Guards: `tests/score-link.mjs` (in `npm test`). Benches:
`bench/scorelink.mjs`, `bench/link-real.mjs`, `bench/link-e2e.mjs`.

- **Link** (`linkScoreToAudio`): every part parsed once (`scoreLinkParts`: drum kits out — parsers now
  flag them: GP7/8 `InstrumentSet` drumKit, GP6 `<Instrument ref="drmkt">`, GP3/4/5 track flag 0x01;
  chordal parts weigh 1, single lines 0.35). **Beat-level semi-global DTW** (`linkBeatDTW`, one beat
  per step — a frame-level DTW drifted to 160 bpm through the Jarreau outro; beat-level reads 78–81).
  Candidate grids: tracker beats rescaled to the score quarter (×½ ⅔ 1 1.5 2, all phases) + a uniform
  grid at the score's ♩; 3 best transpositions; **lowest total path cost wins** (not best similarity —
  a tracker reading 130 for a 124 song matched better per step and drifted two bars). Then
  `_linkRefine` (0.1 s frames, ±1 quarter band) and snap to a tracked beat within 120 ms.
- **Chords** (`analyzeAudioWithScore`): v2 on the score's beats with `opts.scorePrior` →
  `_scorePriorBonus`: the score's chroma per segment (`scoreLinkPriorGrid` — COMPING parts only, a
  lead line's D over Cm7 read Ebmaj7; bass = lowest instrumental note; **let-ring carry** so an
  arpeggio reads its chord) named by the **recognition oracle** (template cosine can't tell B♭m7 from
  D♭6 — the oracle took the score's own reading from 85.6 → 92 % on the first bench), that state +
  `scoreWeight`, others 70 % of their relative match. Disagreements → review list, score's chord first
  (`fromScore`, "📄 score"). Without `scorePrior` the decoder is byte-identical (pinned tests unchanged).
- **Chart** (`linkedChartScore`): the score's bars (`unrollRepeatOrder`: |: :| twice, 1st/2nd endings),
  sections, `audioOffset`, tempo map = fewest bar-line changes within 100 ms, timeline.
- **Weights** (`LINK_FOLLOW`, per device `ttp:linkFollow`): Recording 0.15 · **Balanced 0.3** · Score 1.
  Held-out bench: audio alone 75.3 → exact score 83.0; 20 %-wrong score 80.1 (copied blindly 67.4);
  40 %-wrong 78.7. Real record (Al Jarreau MP3 + GP7) vs its own score: audio alone 60 % root →
  Balanced 92 % → Score 98 %; match 0.75 vs 0.58 wrong key; ♩≈79 vs 80.
- **UI:** Audio panel 📎 Link a score (no `accept`) / "Use <open score>"; MusicXML/GP panel
  **🎧 Link a recording →** (`scoreFile` + `linkAsk` lifted to the parent; `_linkAskSeen` because the
  Audio panel remounts on every mode switch). `analyzeWithScoreOffThread` (worker, main-thread
  fallback). Reverse handoff `ttp:decode:v1` gained optional **`intent: "link"`** (senders: Chord Sheet
  Maker Pro import menu, chord-sheet-maker "Link a recording ↗"); contract in
  `chord-sheet-maker/docs/HANDOFF-CONTRACT.md`.
- **Also:** Harmony (all parts) now works for GP / GPX / Power Tab (`_harmonyOfParts`; the chip shows
  for every multi-part format).
- **Limits:** monotonic alignment (no D.S./extra-chorus jumps); a very wrong ♩ marking relies on the
  tracker grids; bleed still costs ~5 points; beats×beats DTW capped at 6 M cells. Device check: the
  real phone flow (decode + link of a 4-min song ≈ 2–3 s here).

### Score-informed tab + stems × score parts (2026-11-07, follow-ons 2 and 3)

Full write-up + every number: `docs/SCORE-AUDIO-LINK.md` (last two sections). Guards: `tests/score-tab.mjs`
(in `npm test`). Benches: `bench/scoretab.mjs` (GuitarSet), `bench/stemscore.mjs` (rendered stems, spoiled
score bars), `bench/stemscore-real.mjs` + `bench/split-file.mjs` (a real record split by the app's own SCNet
core in Node), `bench/scoretab-e2e.mjs` (real app). Activations: `scripts/guitarset_activations.py`.

- **Guitar → Tab with a linked score** (`scoreInformedTab(notes, link, parts, { follow, out })`): score notes
  placed by the link, then **re-aligned per note** (wide 0.3 s match → local median offset ±2 s); a heard
  note with the same pitch within `tolSec` 0.2 s takes the score's **string + fret** (a pin); missed score
  notes are looked for again in the guitar model's **onset matrix** at 0.05 (the model's own threshold is
  0.3); extras kept (Recording/Balanced) or dropped (Score). Transposed link: up to +7 = capo, down to −3 =
  tuned down. Pins ride `npin` per pitch through `polyNotesToScore` → `audioEventsToScore` → `fingerScore` →
  `fingerSequence` (`_validPins` / `_pinnedShape`); **no pins = byte-identical fingering** (guarded).
  The guitar worker returns the onset matrix on `keepOnset` (transferred, ~8 MB per 4 min).
  **Held-out GuitarSet Tab F1, Balanced**: exact score 62.0 → **86.7** (solos 49.9 → 88.1); 10 % re-fingered
  78.9; 10 % wrong notes 85.9; 30 % wrong 84.1 ("Score" drops to 69.6 there — Balanced stays the default).
  The tab can only be as right as the file's fingering (no string evidence in audio).
- **Stems × score parts** (`compareStemsToScore(charts, sr, link, parts, { audio })`, `scorePartRole`,
  `matchStemsToParts`): bass/vocals = pitch-class timelines; guitar/keys/other = chroma vs the parts (from the
  stem audio, or — in the app, where stems are handed to the worker — the stem's chord chart); drums = kick /
  snare / cymbal F-measure (GP articulations > 90 mapped; kick↔snare confusion = half credit). A bar differs
  below the kind's floor AND the stem's median − 0.15. Rendered stems, 20 % spoiled bars: bass flagged 100 %
  (precision 90 %), guitar/keys 96.7 % (88 %; 93 % / 76 % from the chord chart), **drums ≈ 46 % / 46 % — a
  rough guide, the UI says so**. Real Jarreau: guitar/keys 86 %, bass 72 %, drums 39 %.
- **UI:** `ScoreTabPanel` (part picker, Tab follows, differences by bar → ▶ seek) replaces the tuning/capo
  pickers when linked; `StemsVsScore` above the stem charts; stem tabs show the score part names.
- **Do not re-derive:** the stems bench must pass `unroll: false` (renderer plays bars as written); a
  `meta` prop that grows can break the smoke test's `score={gtrScore}…overrides={gtrOvr}` distance guard —
  keep those props next to `score`.

### Syllable-timed lyrics from a score that has lyrics (2026-11-07, follow-on 1)

Full write-up + every number: `docs/SCORE-AUDIO-LINK.md` (last section). Engine block "LYRICS FROM A SCORE"
(pure). Guards: `tests/score-lyrics.mjs` (in `npm test`). Bench: `bench/lyricsync.mjs`.

- **Capture:** GP4/5 header lyrics (trackChoice + 5 × (start bar, text)) are now KEPT by `parseGP345` /
  `parseGP5` (they were read and dropped). trackChoice is 1-based; 0 → a voice-named track. Note readers
  flag ties (`tie`), beat readers `tied` when every note is tied. `_gpBuildScore(…, lyr)` → `score.lyrics =
  { track, trackName, mode, syllables, beats }` on EVERY part's score; files without lyrics gain no field.
- **Guitar Pro's rule** (verified, Heart-Shaped Box 365 notes = 365 chunks): one syllable per voice-1 note,
  rests and all-tied beats skipped; `x-y` two syllables, `_` holds a note, a lone `-` holds a note AND joins
  the word, `+` joins words, `[..]` comment, newline = line, blank = stanza (`_lyricChunks`).
- **Whole-word files** (Power of Love: 268 words, 329 notes) → `assignLyricText` "phrases" mode: a
  monotonic syllable→note DP (1–4 notes per syllable, unsung notes, dropped syllables, rest breaks rewarded
  at line ends, a pacing term). 85 % within a beat when rests mark phrases, 70 % when they don't.
- **Timing:** `scoreLyricSyllables` (repeats unrolled; each pass of a repeated bar takes the next verse) →
  `lyricMapFromSyllables(syls, toSec, { vocalNotes })` → the WO-3 lyric map + per-line `words` [{text, col,
  startSec, endSec}]. `linkedLyricMap(link, parts)` uses the link's clock; `scoreQToSec` a score alone.
  Refinement: each syllable moves to the nearest same-pitch-class sung onset (0.4 s, after a ±3 s local
  median offset; snap 0.2 s). Vocal notes = the stems panel's vocal chart (`onVocals`), else Voices (ML).
- **Exports:** `_placeChords` puts a chord over the syllable sung at the change; `lyricsToLRC(map,
  {words:true})` = enhanced LRC; the `csm:lyrics:v1` timing lines gain optional `words`.
- **UI:** `LyricsSheetView` "📄 Lyrics from the score" (linked audio charts: `linkLyrics`; opened GP files:
  `xmlLyrics`), "⬇ LRC (word-timed)", the sung syllable underlined during playback.
- **Measured:** synthetic whole songs (1,381 syllables) median 55 ms link-only → **14 ms** refined (≤ 100 ms
  63 → 81 %). Real records vs their separated vocals (distance to a same-pitch-class sung onset; +0.5 s
  control 250–275 ms): Hotel California 100 → 0 ms median, Power of Love 170 → 0 ms; about half the syllables
  find no sung onset nearby and keep the link's time.
- **Fixed on the way:** the tied-note pass could SHRINK a syllable a `_` melisma had extended (now `max`).
  And `scorePartsFromBytes` stripped `lyrics` from the linked score's parts (caught by `bench/scorelyrics-e2e.mjs`);
  it keeps them now (guarded). The sheet shows the file's text as written ("de sert high way" is the file's own spacing).
- **Limits:** the text must match the performance; backing vocals in the stem can pull a syllable. (MusicXML and
  GP6/7/8 lyrics: next section.)

### Lyrics from MusicXML and Guitar Pro 6/7/8 + the sung order (2026-11-08)

Full write-up: `docs/SCORE-AUDIO-LINK.md` (last section). Same `score.lyrics` shape as GP4/5 (syllables gain
`bi` = bar INDEX), on every part's score; files without lyrics gain no field (pinned outputs unchanged).

- **MusicXML** (`_musicXmlLyrics`, from `parseMusicXML`): `<lyric>` is per note, nothing to assign. `number`/`name`
  = verse (ranked by number); `syllabic` begin/middle = inside a word; `elision` joins; `extend` + ties hold the
  syllable; `end-line`/`end-paragraph` break lines/stanzas, else fermatas (≥ 2 on lyric notes), else trailing
  `, . ; : ! ?`. Lyric part = the chosen part if it has lyrics, else the first that does, in its voice with the most
  lyrics. Bars by INDEX: `4` and `4a` both parse to bar 4. An over-full bar advances by its content, not its meter.
- **GP6/7/8 gpif** (`_gpifLyrics`, from `parseGPIF`, so `.gp` and `.gpx`): track `<Lyrics><Line><Text>+<Offset>`
  (**Offset = 0-based bar**, verified on Black Cow) and, when dispatched, syllables under notes
  (`<Beat><Lyrics><Line>`). **Placed syllables win, from any track** (Black Cow: text on "Singers", placed syllables
  on "Saxophone Alto"); word joins + line breaks from the track text matched in order (`_beatLyricSyllables`).
  Text only → the GP4/5 reader (`_assignLyricLines`), skipping grace notes; a grace note can still carry a placed
  syllable (2 in Black Cow).
- **Sung order** (`lyricPassOrder`): repeats unrolled, then the whole song again while a bar still has an unsung verse
  (strophic hymns, all verses under one line). `verseStart` (a verse change) always breaks the line; a further time
  through is a stanza. The opened-score sheet now uses it (it was written order → a repeated section showed verse 1
  only); its map carries `passOrder` and `lyricSheetRows` / `scoreToChordProWithLyrics` time chords on
  `scoreInPassOrder` (numbers kept → chord edits apply). No change on the five GP lyric files.
- **Fixed:** `_lyricChords` timed chords at `score.tempo` → null on a MusicXML file without a tempo → the sheet showed
  NO chords; now `|| 100`, matching `scoreQToSec`.
- **Measured:** MusicXML vs music21 on its whole corpus (`bench/lyricsxml.mjs`, truth from
  `scripts/m21_lyrics_dump.py`): 448 files, 31,749 syllables — position 99.94 %, text 99.86 %, word joins 99.82 %
  (misses: 7 trecento editions). Black Cow placed syllables exact (266, "In" at bar 8 beat 4); its text read without
  them hits the same note only 48/266 — the author cleared 16 syllables off single notes after dispatching. No
  repo `.gpx` has lyrics: the GP6 guard writes text into The Weight's Alto Voice track. Real app
  (`bench/scorelyrics-e2e.mjs --expect`): Black Cow + Bach chorale bwv104.6 (all 7 lines, chords over syllables).
- **Do not re-derive:** a dispatched GP7 file's text does NOT reproduce its placed syllables (author edits); read the
  beats. Don't break MusicXML lines at every comma when fermatas exist (chorale lines are fermata phrases).
- **Bach chorales as permanent fixtures (2026-11-08):** `tests/fixtures/bach-chorales/` = the 338 music21 chorales
  that have lyrics (test-only, NOTICE.md; `tests/` is never deployed) + `truth.json` (music21's reading).
  `tests/bach-lyrics.mjs` (in `npm test`): 18,018 syllables, position / text / word joins **100 %**, 0 invented,
  ~21 ms/file. It caught a sung-order bug: bwv328 (a Te Deum: extra verses only in a few repeated sections) was
  sung 3× through. `lyricPassOrder` now adds a pass only when **most** lyric bars still hold an unsung verse
  (a strophic hymn); guarded, mutation-tested.

### A scanned chord chart links like a score (2026-11-30)

Full write-up + numbers: `docs/SCORE-AUDIO-LINK.md` (last section). Guards: `tests/score-link.mjs` (in `npm test`).
Benches: `bench/scorelink.mjs` (variants `chart`, `chartNoTempo`, `chartScore`, `chartCorrupt20`), `bench/scanlink-e2e.mjs`.
- `chordChartScore(bars, opts)` (pure): chord names only → a voiced one-part score; `chordPageScore` builds through it.
  The link pipeline is unchanged — a chart is a comping part.
- `linkedChartScore` snaps chord changes within ½ beat of a bar line onto it (`snapBeats`; 0 = off).
- `chordChartWithOverrides(score, overrides)` (pure): the chart's ✎ Edit corrections (re-voiced; held bars follow; N.C. = no chord) — ScanPanel publishes the corrected chart, again whenever an edit changes.
- UI: Scan chart **🎧 Link a recording →** (parent `scanChart` + `scanLinkAsk`, `_scanLinkAskSeen` — same remount
  rule as `_linkAskSeen`); Audio score box **Use the scanned chart “…”**; file line "chord chart from Scan".
- Held-out: audio alone 75.4 root → chart with ♩ 81.1 / without ♩ 80.7 (full score 82.9); 20 % wrong bars 78.3.
- Not built: learning from user corrections.

### Form-aware link, one reading per repeat, correction log (2026-11-30)
Write-up + every number: `docs/SCORE-AUDIO-LINK.md` (last section). Guards: `tests/form-link.mjs` (in `npm test`).
Bench: `bench/formlink.mjs` (page played as written / D.S. / extra chorus / cut verse).
- **JumpDTW** (`linkJumpDTW`): the link may leave the page at a block end and re-enter at any block start
  (`jumpPenalty` 4; blocks = sections, repeat starts/ends, unroll seams, **scan page turns** — `chordPageScore` sets
  `bar.pageStart` — else every 4 bars). Adopted when it beats the PLAIN link's own total by `formMinGain` 2 (only a
  jumping path may end mid-page for free). Its bar order → `link.order`; the link is redone monotonically on it, so
  every consumer follows the form. **Any new reader of a linked score must pass `linkOrderOpts(link, opts)`** to
  `scorePartNotes` / `scoreTabNotes` / `scoreLyricSyllables` (all take `opts.order`), or its quarters won't match.
  Held-out: D.S. 81.5 → 85.3 root, extra 81.0 → 84.5, cut 80.9 → 83.1; 0/26 false jumps; wrong-bar scores: no jumps.
- **Tied evidence** (`tieChordEvidence`, `opts.tieKeyAt`): the same written bar played twice decodes together
  (½ own + ½ mean) — default on when linked (`consistent:false` off); passes agree 68–72 → 90–94 %.
  **Do not re-derive:** tying DETECTED sections without a score (`consistent:true`) lost 1.3–2.4 root and lowered
  agreement (beats ≠ downbeats, unequal lengths) — opt-in only, not in the UI. Audio-only gets "Change all" instead
  (`sameCorrectionTargets` → toast after a review-list pick).
- **Correction log** (`correctionsFromCommit/Removal`, `correctionPatterns`, `ttp:corrections:v1`, ⬇ Export):
  transposition-free patterns, "systematic" at ≥ 3 over ≥ 2 songs. Labels for the later learning experiment.
- `bench/scorelink.mjs` now defaults to weight **0.3** (Balanced); at its old default 1.0 a 20 %-wrong score reads
  ~72 and looks like a regression (it isn't). `--form 0` = plain link, `--quick 1` = audio/exact/corrupt only.

### Real-app tests run offline (2026-11-30)
`tests/bench/offline.mjs` `routeOffline(ctx, { origin, deps, allow })` — installed by `e2e-app.mjs` and every standalone
`*-e2e.mjs`: Babel from `tests/node_modules/@babel/standalone` (same SRI-pinned file), Google Fonts stubbed, cdnjs pdf.js 3.11
from `pdfjs-dist`, every other outside request REFUSED and listed (`app.blocked` / `off.blocked`). `--deps` is optional;
`--online host,…` lets named hosts through (scnet-e2e's full model allows the two HF hosts; `--compact 1` needs none).
A new CDN dependency now shows up as a blocked URL, not a silent download.

## Drum transcription — WPO-ADT-001 Phase 0 (2026-11-09)

The work order (`DRUM_TRANSCRIPTION_INTEGRATION.md`, an uploaded spec) gates model work on a frozen
interface + an evaluation harness. Both are built; full write-up + numbers: **`docs/DRUM-TRANSCRIPTION.md`**.
Guards: `tests/drum-events.mjs` (in `npm test`). Bench: `tests/bench/adt.mjs` + `adt-metrics.mjs`.

- **Real drums at last: E-GMD** (CC BY 4.0, TD-17 performances rendered through 43 kits, MIDI with
  velocities). `scripts/egmd_subset.py` reads 42 tracks out of the 96 GB zip with HTTP range requests
  (dev = E-GMD validation, 12 tracks; test = E-GMD test, 30; one kit per performance; `--seed 7` is
  reproducible). MDB Drums / ENST / IDMT / **ADTOF are non-commercial** → not used (ADTOF baseline =
  owner decision, doc §5). The harness equals `mir_eval` (`scripts/adt_mireval_check.py`, max Δ 0).
- **Measured, do not re-derive (E-GMD test, 5-class, ±50 ms; class F / kick / snare / hihat / tom / cymbal):**
  NMF default 66.2 / 82.1 / 66.7 / 68.6 / 0 / 0 · **WO-5 full kit 56.2, snare 35.7, toms 9.7, cymbals 9.4
  — its synthetic ≥ 0.88 did NOT transfer; keep it off** · `transcribeDrumEvents` 68.3, snare 74.9 ·
  Magenta Onsets & Frames drums (E-GMD checkpoint, `scripts/oaf_drums_baseline.py`) 76.3 / 78.2 / 78.4 /
  77.6 / 94.3 / 54.3, velocity MAE 8.3. Pure DSP is at its ceiling (no toms/cymbals, velocity MAE 19,
  ghost flag precision 13 %); the §5 targets need a learned model, and some (kick/snare ≥ 85, ghost ≥ 65,
  simultaneous ≥ 70) are missed even by the SOTA-class baseline.
- **`transcribeDrumEvents(samples, sr, opts)`** (pure) → the §4 event schema (`t_raw, t_quantized, bar,
  beat, slot, drum_class, velocity, confidence, is_ghost, grid_confidence` + `piece`), `flags`
  (`low_onset_confidence` over ≥ 2 s of weak onsets, suppressed unless `suppressLow:false`), the grid.
  `DRUM_CLASSES` (kick | snare | hihat | tom | cymbal | crash | ride), `DRUM_NOTATION` (staff line,
  notehead, GM per class). Grid = `opts.beats`/`opts.timeline` or `detectBeats` → `audioBeatTimeline`.
  **`opts.hits` is the model seam** (Phase 1 only emits hits). Velocity = 40·log10 of the NMF rise
  (it works on √magnitudes) vs the piece's p95.
- **`transcribeDrums` gained opt-in `softFloor` / `softTypes`** (ghost candidates between softFloor and
  0.4 of the local peak, flagged `soft`; a soft hit coinciding with a full-strength hit of another piece
  is leakage and dropped). **Without softFloor the output is byte-identical** (tested) — stems charts,
  drum exporters and the workbench suite are untouched. The interface uses 0.15, snare only (applied to
  every piece it cost the kick 10 points on dev).
- Deployment = on-device offline WASM; separate-and-detect is already the pipeline (SCNet drums stem).
  Not built: the symbolic sidecar (belongs in `linkScoreToAudio`), a model of our own (option 2).

### Drum model — Magenta O&F drums in the app (2026-11-09, Phase 1 option 1, owner's choice)

Write-up: `docs/DRUM-TRANSCRIPTION.md` §8. Guards: `tests/drum-model.mjs` (in `npm test`). Benches:
`bench/adt.mjs --variant onnx`, `bench/drum-model-e2e.mjs`.

- **Model:** E-GMD checkpoint of Magenta Onsets & Frames drums (magenta/magenta, **Apache-2.0**; E-GMD CC BY
  4.0), `models/oaf-drums/oaf-drums.onnx` (4.9 MB, fp32, SHA-256 `fe61d7a9…3b6c`, NOTICE). Exported by
  `scripts/oaf_drums_export.py`: onset + velocity heads only, **= TensorFlow to 5e-6**. **Needs
  `disable_control_flow_v2()`**: TF 2.21's TensorList loops don't load in ORT; TF1 loops become `Scan`.
  int8 (1.8 MB) measured and not shipped: −0.3 class F, −2 cymbals.
- **Engine (pure):** `oafDrumLogMel`/`oafDrumInput` (= librosa to 5e-4 dB, fixture `oaf-drums-logmel.json`),
  `oafDrumWindows` (14 s cores, 2 s context: accuracy-neutral), `oafDrumHits` (rising edge > 0.5, peak
  prob, velocity × 127; one tom class → `tomMid`, one hat class → `hat`), `transcribeDrumsWithModel(…, run)`
  → `transcribeDrumEvents({hits})`. Drum MIDI writers carry `h.velocity` (absent = unchanged bytes).
  Ghost accent reference = median of nearby snares (`ghostQuantile` 0.5; the upper quartile flagged 3× more
  accents on E-GMD dev).
- **Glue:** `drum-model.js` → `drum-worker.js` → `drum-model-core.js` — the guitar rails (ORT 1.23.2 plain
  WASM, one thread, capWasmMemory, Cache + SHA-256, worker ended per job). The main thread is used only when
  no Worker can be built (no retry after a failed worker run). Lazy. `pages.yml` ships + stamps it.
- **UI:** the stems panel re-reads the drums stem with the model after charting (**🥁 drum model**, default on,
  `ttp:drumModel`). If the model fails, the built-in reading stays. The full-kit toggle is hidden while the model is on.
- **Measured (E-GMD test):** class F 68.3 → **76.2** (TF 76.3), toms 0 → 94.3, cymbals 0 → 53.8, velocity MAE
  19.1 → 8.2; kick 82.0 → 78.3 (the one regression). 0.052× real time in Node; ~330 MB process growth per
  run, mostly the runtime. Real app: 40 s take in ~5 s, only ORT 1.23.2 + same-origin files, no errors.
  **Device check remaining** (JavaScriptCore).

### 🥁 Drums in the Audio panel (2026-11-09) — a drum file is never read as chords

Report: an isolated drum MP3 uploaded in Audio mode came back as CHORDS, and the drum reader couldn't be
found (it lived only in the stems panel). Write-up: `docs/DRUM-TRANSCRIPTION.md` §9. Guards:
`tests/drum-model.mjs`. e2e: `bench/drum-audio-e2e.mjs` (WAV or MP3).
- **🥁 Drums** next to Chords / Notes (`AudioImport` `kind: "drums"`): `run()` → `runDrums()` →
  `readDrumAudio(monoOf(audioBuf), fullRate, { useModel })` = the drum model, else `transcribeDrumEvents`
  off-thread. **The chord decoder never runs in this mode.** Chord controls, isolate, guitar tab and A/B are hidden.
- **`DrumChartView`** = the one drum chart (groove grid, ⬇ MIDI / MusicXML / tab, toggles as children),
  used by the Audio panel AND the stems panel (keep it between `StemsPanel` and `ChordReview`: a smoke test
  slices that range).
- A file named like a drum stem (`stemRoleFromName`) opens in Drums; any other file gets a "🥁 Read it as
  drums" suggestion when **`drumLikeness` ≥ 0.6** (engine, pure: the percussive share of HPSS energy,
  **always at 16 kHz**, resampled internally; at 22.05/24 kHz without it the same takes read 0.05–0.1
  lower). Measured: 36/42 E-GMD takes ≥ 0.6; real vocal stems ≤ 0.52, rendered guitar/piano ≤ 0.50.
- Tempo & bars' bar-line time printed `-1:-0.01` for a bar line before 0:00; now `−0:00.01`.
- **Hits go on the TIMELINE, not one fixed ♩** (`DrumChartView`: `beat = timelineBeatsAt(timeline, t)`; `drumPattern` /
  `drumHitsToMidi` honour `h.beat`). The owner's live drum take (no click, ~126 BPM drifting) slid the backbeat a 16th
  every couple of bars on a fixed ♩; on the timeline the snares sit on 2 / 4 for all 178 bars. Guarded with an
  accelerating 110 → 130 BPM take. Applies to the stems panel's drum chart too.

## Lead sheet — any score → one melody + chords (2026-11-09)

`leadSheetFromMusicXML(xml, opts)` (engine block "LEAD SHEET", pure) reduces a full score to the
"lite stage sheet": ONE monophonic melody + chord symbols. Built from the owner's OMR proposal
(`docs/OMR-PLAN.md`) — OMR will emit MusicXML and this is what a fake book wants from it — but
it pays off today for MusicXML / Muscriptor imports. UI wiring is not done yet.
- **Melody part:** a part named like a voice / lead / melody wins, else the pitched non-drum
  part with the most single-note onsets in the highest register (`pickMelodyPart`);
  `opts.melodyPart` overrides. Only staff 1 is read (a piano's right hand), all its voices.
- **Melody line (`_leadSkyline`):** the highest note starting at each onset, unless a higher
  melody note is still held (a held melody over a moving inner voice — the proposal's
  per-measure voice pick broke this and jumped voices at bar lines). Ties joined across bar
  lines, grace notes / rests / slash heads ignored, onsets from the real `<backup>`/`<forward>`
  walk. Split at bar lines into tied pieces.
- **Chords:** written `<harmony>` from ANY part, keeping the file's own spelling (G#, not the
  family Ab) and `<kind text>` (6/9, 7sus4 …); else from the notes — instruments over voices
  (Harmony rule), but a **choir** (a part named soprano/alto/tenor/baritone/choir) reads every
  voice incl. "Bass" and the melody. Names in a vocabulary (default **Pro**), spelled for the
  key (`spellKey`). Rate `chordsPerBar` "auto": one chord per bar when it fits (Jaccard ≥ 0.75),
  else halves, else beats — and a big chord that only fits by absorbing a change (Gm9 = Gm then
  Bb) loses to two simpler halves. 1 / 2 / 4 fix the rate.
- **Exports:** `leadSheetToMusicXML` (one part; 16th grid via `_voiceNotationMeasures` per bar,
  so meter changes work; harmony at its beat with `<offset>`, `<degree>` for 7sus4 / 6/9 / add9 /
  7♭9 / 7♯9; key signature, rehearsal marks, repeats, endings) and `leadSheetToChordScore`
  (→ CSMPN / CSML / handoff). HONEST LIMIT: 32nds / tuplets are rounded to 16ths; `lead.offGrid`
  counts them. `_parseSym` only knows the family table — key-spelled names (G#, D#) must be
  parsed with `_PC_ANY` (`_leadHarmonyXML` does).

## Scan 📷 — chord symbols from a picture of a lead sheet (Path B, text half, 2026-11-10)

Full write-up + numbers: `docs/OMR-PLAN.md` ("Chord-symbol OCR"). Engine block "CHORD OCR" (pure);
glue `chord-ocr-model.js` → `chord-ocr-worker.js` → `chord-ocr-core.js` (drum-model rails: pinned ORT 1.23.2
plain WASM, one thread, capWasmMemory, Cache + SHA-256, worker ended per job, no main-thread retry);
UI `ScanPanel` (mode "Scan 📷"). Guards: `tests/chord-ocr.mjs` (in `npm test`). Kit + benches:
`scripts/chord-ocr/` (README). Browser check: `tests/bench/scan-e2e.mjs`.
- **No notation model.** `chordPageLayout`: two adaptive masks (one integral image) → staves as strip
  pieces linked + each line fitted y = a + b·x and refitted on the image (tilt / perspective) → bar lines =
  components that run the full 4 spaces and stay thin after the staff lines are erased (a stem is 3.5) →
  **systems** (`_ocrSystems`) → words above each system's top staff → boxes with bar + x. Layout is plain data
  (it crosses the worker boundary; internal staves carry closures that are stripped). One `layout.staves` entry
  per SYSTEM (`staves` = how many staves it joins).
- **Real pages (2026-11-15, the owner's Berklee Real Book scan + a Hal Leonard piano/vocal book; write-up and
  every number in `docs/OMR-PLAN.md` "Real pages").** Do not re-derive:
  - **Never pick ONE text row per staff.** "Row spread over the most bars" chose the triplet "3"s over the intro's
    chords (the skipped sections). Every row is read; `readChordPage` keeps rows where ≥ 40 % of boxes read as chords
    (`opts.rowMin`). Rows join by core band + similar letter height, NOT transitively (a descender or one tall mark
    fused the chord row with the triplet row and voted it out).
  - Words are grouped in 2-D (x gap + y overlap) so a raised suffix stays with its root, but a smaller mark hanging
    BELOW the root's bottom does not join; then same-line words merge by the old letter gap (engraved "Emaj9").
  - Bar lines up to 0.8 space wide only when SOLID (fill ≥ 0.75): hand-copied books draw them 0.65 thick; without
    the solidity test slanted hairlines became bar lines (−10 points on the corpus). A bar line may run past its
    staff only into the next one (grand staff).
  - Systems = staves joined by a THIN straight line at the left edge (a wide dark mark isn't one). Bars counted once
    per system; chords only above its top staff (lyrics between voice and piano / TAB techniques are never read).
  - The outside spec's fixed chord bands (Real Book 1.0–2.0 spaces) were measured, not adopted: 22 of 58 chords on
    the Real Book page sit outside (0.8–4.0).
  - Search stops 8 spaces above a staff; bar number within 4 spaces of its staff; leading no-bar-line, no-chord
    "staff" = title ruling, dropped after reading; flat dashes and thin long strokes (brackets) are not text; fret
    grids + their open-string circles dropped; a non-reading word is tried split at its gaps ("B-7A-7").
  - **Two readers ship** (`CHORD_OCR_MODELS` in chord-ocr-core.js; the page's "Book style", `ttp:scanStyle`; one-tap
    "↻ Read again as …"): `chord-ocr.onnx` "printed" (default) and `chord-ocr-hand.onnx` "hand-copied (Real Book)".
    Both are fine-tunes (`from_onnx.py` recovers PyTorch weights from the int8 ONNX exactly; `finetune.py`;
    `synth_rb.py` = the hand-copied look — small raised suffix, dash minor, hand-drawn hook 7/9/1 — 30 % of images).
    A pre-set gate (rendered dev P/R ≥ 98.5, held-out-hands dev ≥ 96.5, then best Real Book page-2 F1) chose the
    default; the hand reader is better on the Real Book (53/62 vs 40/62; old 7/62) but fails the gate (bar numbers
    read "G"/"B", −2.4 on held-out hand fonts). **The Real Book reading is brittle across training runs** (page 2
    swings 2–26/30 between runs and steps) — real hand-copied pages are what would stabilise it; don't re-derive
    MuseJazz-only (worse) or weight averaging (linear trade-off). Hal Leonard PVG: 16/16 with both (old: 1/16).
- **Recogniser = ours** (`models/chord-ocr/chord-ocr.onnx`, MIT, 588 k params, int8 0.60 MB, SHA pinned):
  CTC over the chord as drawn; trained only on synthetic images incl. NEGATIVES — bar numbers labelled as
  digits, words / tempo marks labelled empty. `chordOcrRead` keeps the most probable grammar-valid reading
  only if the model gives it ≥ 10 % (else "7" → "D7"). `chordFromWritten` normalises every fake-book spelling
  through `parseChordSymbolForVoicings`.
- **Bar numbers re-anchor systems** (`chordOcrNumber`, `_ocrAnchorBars`): a missed bar line shifts only its
  own system. The page's first bar comes from its printed number or the caller (`opts.firstBar`, carried page
  to page by the core) — never inferred from a later system.
- `chordPageScore`: 4/4 assumed, two chords in a bar → beats 1 and 3, an empty bar holds the last chord.
- **Measured (rendered GP corpus, held-out font):** chord in its right bar P/R clean 98–99 / 98.4–98.7,
  ±1° photo 99 / 98, ±3° photo 95 / 93; chord name 98–100 %; held-out handwriting 97 %; ~250 ms/page.
  tesseract.js baseline 66–70 % (26–30 % with ♯/♭). **Device check remaining:** real fake-book photos.
- UI: no `accept` on the input; PDFs rendered with the pdf.js Path A already loads; every box tappable
  (correct / "not a chord"). **Review list (2026-11-15):** EVERY chord read is a row (`ScanReviewRow`: a crop of the
  page beside the reading, bar, confidence) — swipe right = approve, swipe left = not a chord, tap = edit; tick +
  "Approve selected", "Approve all sure (≥ 80 %)"; filters To check / All / Approved; every change through
  `applyFix` → Undo. Pure helper `ocrReviewItems` (headless-tested). Not persisted in the session yet.

- **Guitar books, N.C. and the chord-lane traps (2026-11-15, the owner's add-ons spec + two reference PDFs; write-up and
  every number in `docs/OMR-PLAN.md` "Guitar books, N.C. …").** New truth: `truth/hal-leonard-guitar-allman-brothers.json`
  (notation + TAB book, 57 chords) and `truth/berklee-real-book-everyday-fallin.json` (42 incl. N.C.); pages not in the repo.
  - **Six-line TAB staves** (`st.n` = 6, a sixth line one space out on ≥ 60 % of the staff) and **TAB = part of the
    system above it** when within 8 spaces (2 × H5; the spec's 1.5 × was too tight — measured 1.45–1.6), so the gap's
    P.M. / full / lyrics are never searched. Bar lines = strict ∪ lenient mask (scanned hairlines); in a multi-staff
    system a bar line must be on 2 staves or on a five-line one (TAB parentheses); a final double bar is one.
    `_ocrLeadBand`: rhythm-slash groups over a system extend the chord search above them.
  - A box centred within a space of the **opening bar line** is read only as a bar number. `chordOcrInput` whitens
    padding rows that are ≥ 50 % ink (nut bar / staff line / beam; `clean` "lines" default, "pad", false).
  - **Grammar:** `chordFromWritten` matches **N.C.** first ("N.C.", "NC", "N.C.(A7)") and rejects suffixes not built like
    a chord name ("G#969", "C77"). `chordPageScore`: N.C. → "—", the bars after it hold silence.
  - **Readers:** charset + "N." (appended: a 43-class reader still decodes); both trained 1,500 more steps FROM the
    shipped weights (`finetune_nc.py`, `synth_extra.py`, distillation 1.0). Guitar book extras 30 → 2 (printed) /
    23 → 4 (hand); Real Book 32 → 33 / 34 → 38 of 42; rendered + held-out hands within 0.3 of before (hand: better).
    **Do not re-derive:** digit-only negatives ("1/2", "(3)", "8va" → EMPTY) cost −1 on held-out hands (it dropped the
    "11" of m11) — the grammar rejects rootless digits anyway. The spec's fixed band (1.5–2.5 spaces) holds 11 of 102
    guitar-book chords (median 5.4 spaces up) — not adopted.
  - Not built: "*"-footnote star glued to a chord ("*Cm/Eb" missed); the new hand reader passes the default's gate, but
    the default stays printed until real hand-copied pages are re-measured.

## Digital score PDFs — chords from the TEXT LAYER, not OCR (2026-11-17)

Full write-up, measurements and the corrected UG calibration spec: **`docs/UG-PRO-PDF-CALIBRATION.md`**. Engine block
"PDF TEXT LAYER" (pure): `pdfPageVectors(textContent, viewport, opList, OPS)` (the only PDF.js-shaped function: plain
arrays in, `{ items, segs }` out, top-down coordinates, y = baseline, h = font size) → `pdfScoreLayout` → `pdfChordPages`
→ the same `{ layout, reads }` pages as the OCR, so `chordPageScore` / `ocrReviewItems` / the review UI are shared.
Guards: `tests/pdf-text.mjs` (in `npm test`, synthetic PDF.js pages, mutation-tested). Bench:
`scripts/chord-ocr/bench_pdf_text.mjs` (vs the `.gp` source). Browser: `tests/bench/scan-pdf-e2e.mjs`.
- **Ultimate Guitar "Pro" PDFs are MuseScore 4 engravings** (Edwin / Leland / BravuraText / Roboto TAB). Native
  export = 2976 × 4209 pt (A4 × 5), an iOS reprint = Letter and **one text item per glyph**. Everything is in staff
  spaces measured from the lines; font names classify nothing (Room 335 prints chords in the tuning line's font).
- **Staves:** horizontal strokes joined along x (bar by bar, TAB lines broken around fret digits, ≤ 3 % gaps), ≥ 60 %
  ink, the SAME x-extent for every line of a staff (a volta / ledger row doesn't share it), 5–6 lines ≤ 1.5 % of the
  page apart; a 6-line run is trimmed to the sub-run its bar lines end on (a dense ledger row drawn end to end).
  TAB = 6 lines or a TAB clef (U+E06D). PDF.js can split ONE path over two `constructPath` ops: the pen persists
  until the path is painted.
- **Bar lines:** vertical strokes that END on the outer staff lines (stems overshoot) and appear on EVERY staff of
  the system (TAB has no stems). An empty first "measure" (clef/key/time before a start-repeat) is not a bar.
- **Chord anchor is learned per document:** 5 of the 6 UG files CENTRE chords (a centred `Bm7#5` starts left of its
  bar line), Room 335 left-aligns. The chord goes to the bar of the note / TAB onset under its anchor.
- Words: glyphs on one baseline that touch (gap ≤ 0.18 × size); SMuFL U+ED60/ED62/E870 → `b` `#` `°`; a word that
  fails the grammar is split at a root letter where both halves parse; non-chord words a space apart are one phrase
  (sections "Solo Continued As Chorus", tempo "= 120"). Rehearsal letter = a single capital boxed or bigger than the
  chords. Tuning line dropped as a line (its letters are valid chords). Time signatures from U+E080–E08B →
  `layout.timeSigs`; sections → `layout.sections`; both honoured by `chordPageScore` (OCR pages: unchanged 4/4).
- **Measured** (vs the GP sources): Revelation 56/56, Pretzel Logic 79/79, Ain't Got Nothin' 165/167 (the 2 are not
  printed), precision 100 %; printed bar numbers agree with the bar-line count 585/585 across the six files; ~30–150
  ms per document. The raster reader on the same pages: 39–82 % (Listen to the Music 15 %) — never OCR a digital PDF.
- **Scan panel:** a PDF's text + paths are taken in the same viewport it is rendered in (token boxes = render pixels);
  `ok` → text reading (status "read from the PDF's text layer", title / tempo / tuning, no model download), else OCR;
  "↻ Read with OCR instead" / "↻ Read the PDF's text". Any text-layer failure falls back to OCR.
- **Also from this work (OCR side):** `chordFromWritten` takes UG / GP spellings (`D7M`, `Dm7M`, `C#m7/5+`, `G7/5-`,
  `F#9-/5+`, `C#9-`, `B9+`, `C7-9`, `E7/9`, `E7dim`, `Fsus2/4`, `(Gm7)`; `C-7` stays minor) — Room 335 raster
  30.6 → 58.6 %; `chordOcrSplitRead` splits a run-together reading (`Bb13Bb9`) at the CTC frame between the chords —
  Ain't Got Nothin' 65.9 → 76.0 %. A "centre past the bar line" placement rule measured 0 gain and was NOT shipped.
- **Written chords are kept as written:** every `chordPageScore` event is `written` — `respellScore` (the Pro
  vocabulary) leaves it and `transposeScore` moves its text. Before, Pro turned Room 335's printed `C#m7#5` into
  `A/C#` and `F#9-/5+` into `F#7b9` on every Scan chart.
- **iOS 27 prints (second batch, 2026-11-17; spec §9):** the music fonts lose their Unicode map — Leland glyphs
  arrive as ASCII (`$ , !`), so a 10-bar rest's "10" became the "title" and the metronome glued onto the tempo. A font
  is musical when most items are SMuFL or notation-sized punctuation or its PDF.js name is a SMuFL font (the Scan glue
  passes `fontNames` from `pg.commonObjs`); its non-SMuFL glyphs are never text. Time signatures are unreadable there
  (4/4 assumed). Multi-bar rests: a printed number far from the count is taken when the next bar's number confirms it.
  An empty first interval is dropped only when narrow or closed by a double/repeat bar line. A smaller glyph that is
  not raised, or that starts with A–G, doesn't join a word (bar numbers / volta "1" against chords — this also
  recovered chords batch 1 had lost: Listen to the Music bar 31, This Masquerade bars 20/24). A lone alteration
  after a chord joins it (`G7` + `#5` — the parentheses are drawn). A label straddling a bar line with its centre on
  it belongs to that bar. Measured: This Masquerade 37/37, Sleepwalk 97/97, Affirmation 52/52, all pages checked.
- Limits / next: beats inside a bar still from the chord's x (the vector layer has every notehead — a rhythm reading
  would place them exactly); for photos of UG pages, re-anchoring raster bars on the printed bar numbers is the next
  step (spec §8); CSMPN carries one `Time:` header (meter changes reach MusicXML / the chart, not CSMPN); a
  multi-bar rest at the very end counts as one bar.

### Scan's hand-copied reader retrained on real pages (2026-12-14)

The owner's Real Pop Book PDF carries its chords as text in Hal Leonard's hand-copied MoiraChd fonts:
`scripts/chord-ocr/pop_truth.py` decodes them and `export_pop.mjs` labels 3,150 real crops by position; 110 more
from hand-read Berklee Real Book pages (`export_real.mjs`, truth `truth/berklee-real-book-pp40-99-{dev,test}.json`,
split by song). `finetune_real.py` (40 % real crops, distillation on the synthetic mix) → `chord-ocr-hand.onnx`
(SHA-256 `f41798a2…7802`). Berklee test pages, read once: chord right 63.9 → **87.6 %**, precision 66.1 → **87.8 %**;
held-out fonts 93.8 → 93.5. The printed reader is unchanged; Auto keeps it on 8 of 10 printed rock-book scans.
Pages stay out of the repo. Not fixed: a raised flat cut as its own box on scanned printed books.
Write-up: docs/OMR-PLAN.md "Real hand-copied pages for training".

## Path B (notation) — not built; plan in `docs/OMR-PLAN.md`

Raster input (a photo or scanned page) needs an OMR model, kept SEPARATE from the Path A parser.
Decisions (2026-11-09): OpenCV.js not adopted (another ~9 MB WASM on phones; plain JS is
enough); homr + Audiveris rejected (AGPL); LEGATO rejected for the client (frozen Llama 3.2 11B
Vision encoder); **SMT** (MIT, 21.4 M params, `**kern` per grand-staff system) **measured in Phase 0
(2026-11-09, `scripts/smt/`, numbers in the plan)**: our own implementation of the Sept-2024
architecture (no √d attention scaling — the weights need it; strict load proves the match), ONNX
encoder + KV-cached one-step decoder (identical tokens to PyTorch), weight-only int8 29.8 MB.
Clean GrandStaff SER **5.4 %**; camera photos median 7.5 % at a 0.7× resize but a long tail (pooled
~17–26 %, 1–2 % runaway decodes) — input SCALE matters, so phone preprocessing = staff-spacing
normalisation, not binarising. onnxruntime-web 1.23.2 one-thread WASM: **5.1 s / system, 320 MB
peak** (int8). Verdict: passes the technical gate for **piano grand-staff only**; no chord
symbols, no lead sheets / tab / choir layouts. Next: chord-symbol OCR for lead sheets + tab photos;
SMT later as an on-demand piano tool (needs a JS system splitter, scale normaliser, `**kern`
reader, runaway guard). Running third-party repo code is blocked by the session classifier —
write the architecture ourselves and load only the weights (data), as done here.

-----

## The one untested link

The recognition engine and the Path A algorithm are both **validated** (see
below). The single piece that could not be unit-tested headlessly was the
**in-browser PDF.js extraction** in `extractTokens` — loading PDF.js from the
CDN and reading the uploaded file in a real browser. The algorithm it feeds is
proven against the real file via the Python reference; the browser glue is the
part to smoke-test first on real hardware. If a real PDF yields odd bars, log
the raw token stream out of `extractTokens` and compare against the reference.

**Update (2026-06-08 session):** the extraction *algorithm and coordinate math*
are now covered headlessly — see `tests/` (`npm test`). The harness reproduces
`extractTokens` with `pdfjs-dist@3.11.174` (the exact version the app loads from
the CDN; `getTextContent` item `.str` + `.transform` is identical across the CDN
and npm builds) and loads the real engine/parser out of `TabDecoderPro.tsx`
(no copy → no drift). Against the committed `Blue Sky` PDF it reconstructs all
**165 bars** with the correct progression (verse `E A A E E A A E`, the `B` at
section turns, `C#m`/`F#m7` bridge), and the tempo-`100` spike token is correctly
dropped. `npm run tokens` dumps the raw stream for the diff above.

What that harness still does **not** reach (genuinely browser-only, smoke-test on
real hardware): loading `pdf.min.js` from cdnjs + setting `workerSrc`; the
`<input type=file>` → `File.arrayBuffer()` read; and the PDF.js **web-worker**
path (the harness runs on the main thread).

Note: the source is now **two files** — `engine.tsx` (pure engine) and
`TabDecoderPro.tsx` (React UI, default export). See "Source layout" near the top.
`.txt` mirrors of each sit in the repo root. (This doc historically said `.jsx`
and "single file"; both are superseded.)

PDF.js is vendored same-origin: `vendor/pdfjs-4.10.38/` (the npm legacy build, imported as an ES module and
published as `window.pdfjsLib`; see the audit block at the top). The headless harness still reads with npm
`pdfjs-dist@3.11.174` as an independent reference; `tests/pdfjs-vendored.mjs` re-reads Blue Sky with the shipped file.

-----

## Validation (re-run if you touch the engine or parser)

- **Engine**: 12 preset voicings pass (C, G, Am, Em, F-barre, C/E, D/F#, Asus4,
  Dm7, G7, Cmaj7-no5 → 75% “missing 1”, D5 in Drop D). The Drop-D case
  specifically guards Invariant 2.
- **Extended qualities** (`npm test`): the additive `add9/m(maj7)/6/9/9/m9/maj9/7♭9/7♯9`
  set recognises each canonical C-rooted voicing (e.g. `{C,E,G,Bb,D}` → `C9`,
  `{C,Eb,G,B}` → `Cm(maj7)`, `{C,E,G,Bb,Db}` → `C7♭9`) AND does **not** over-label the
  plainer chords (triad stays `C`, `maj7` stays `Cmaj7`, `7` stays `C7`, `m7` stays
  `Cm7`; `{C,E,G,A}` stays `Am7/C`). The whole validated corpus above is the regression
  guard that nothing existing shifted.
- **Path A**: the Python reference parser reconstructs **all 165 measures** of
  Blue Sky with the correct progression — verse I–IV (`E | A | A | E …`), the V
  chord (`B`) at section turns, and a bridge with `C#m` / `F#m7`. If a parser
  change drops the bar count or mangles the progression, it regressed. This same
  check now runs headlessly in JS over the real PDF: `cd tests && npm test`
  (asserts the bar count, verse, V chord, and bridge; exits non-zero on
  regression).
- **Score model**: the same `npm test` also asserts `buildScore` over Blue Sky —
  165 scored bars, every bar's first chord on the downbeat, strictly-increasing
  beats, per-bar durations summing to 4, and the bridge turn (bar 126 =
  `B C#m A`) landing as three chords on rising beats. Bar 26 (`B C#m`) places
  `B` on beats 1–2 and `C#m` on beats 3–4.
- **Path C (MusicXML)**: `npm test` parses `tests/fixtures/sample.musicxml` and
  asserts Standard tuning (from `<staff-tuning>`), 3 bars `C G | Am | F`, beats
  (C beat 1 / G beat 3 in 4/4), the **mid-tune 3/4 change** in bar 3, real MIDI
  carried through (`[48,52,55]`), and the pitch-less fret-only note resolving via
  the tuning. The headless harness installs `@xmldom/xmldom` as a **test-only**
  `DOMParser` (the app uses the browser's) so the exact source runs — the app
  stays zero-dependency.
- **Export / transpose**: `npm test` asserts `scoreToChordPro` / `scoreToABC`
  reflect an edit override (`{"2.0":"A7"}`), the ABC header + `[M:3/4]` change +
  `[C,E,G,]` voicing, and `transposeScore(+2)` re-recognising `C G | Am | F` →
  `D A | Bm | G` (and `n=0` passthrough). The ABC was additionally confirmed
  *playable* via the play-sheet-music tool.
- **Playback scheduling**: `npm test` reads the fixture's `<sound tempo="120">`
  and asserts `scoreEventTimes` lays the 4 events at 0/1/2/4 s with durations
  1/1/2/1.5 s (the 3/4 bar 3 starting at 4.0 s), total 5.5 s, MIDI carried
  through. The Web Audio synth (`playScore`) is the browser-only glue on top.
- **Key / roman numerals**: `npm test` asserts `analyzeKey` → **C major** for the
  fixture (`I V vi IV`) and **E major** for Blue Sky (E/A/B = I/IV/V, C#m = vi,
  F#m7 = ii7), and that the key reaches the exporters (`K:C`, `{key: C}`).
- **MusicXML export round-trip**: `npm test` exports the fixture (with `<harmony>`
  + `<sound tempo>`), re-parses it, and asserts identical chords, the 3/4 change
  and tempo survive; an `A7` override surfaces as a `<kind>dominant</kind>`
  harmony; and the **full Blue Sky score** round-trips to 165 bars with the verse
  intact.
- **SynHarmonics v2 (audio chords)**: `npm test` pins the anti-aliased resampler (15 kHz tone
  −40 dB+ vs box decimation), tuning (+35¢ read within 10¢; compensation concentrates chroma on
  the chord tones at +45¢), NNLS overtone attribution (Bb's 3rd harmonic not an F) without
  starving a real 5th, the sub-octave bass guard (B3-E4-G4 → bass B), C G Am F with bounded
  confidence/prob + alternatives, inversion STATES (C/E vs Em), foreign-bass slash (`F#m/G`,
  `Bb/C`, and `D7/C` = the oracle's name), short-gap carry vs long rest, posterior
  normalisation, the v2 default + `engine:"v1"` routing, and the UI glue (resampler, review
  strip, uncertain rendering). Accuracy itself is measured by `tests/bench` (dev/test split).
- **Chord vocabulary + respellScore** (`npm test`): the oracle is unchanged by m11 (`E6/9/C#`,
  `G6/9/E`); respell: C#-E-F#-G#-B over C# → `C#m11` (Full `E6/9/C#`, Basic `C#m7`), So What → `Em11`,
  C6 → `Cmaj7`, Cmaj7/B → `Cmaj7`, `C/E` / `C7/Bb` / `Bb/C` kept, F#m/G → `F#m`, C-D-G → `C`, add9 →
  triad, never a 9th invented on a 3-note voicing; non-mutation, idempotence, Full identity, reviewed /
  single / rest untouched, `reviewed` carried by `audioEventsToScore`; UI guards (ChartPanel respell +
  picker, two hidden pickers, shared live preference). Mutation-tested (bass filter + reviewed skip → 6
  failures). Plus the earlier vocabulary tests: no vocabulary = `full` = an unknown name (engine default unchanged);
  chart reads C6/9-over-C as `Cmaj9` (maj7 / triad settings → `Cmaj7` / `C`; Basic `Cmaj7`), A-C-E-G-
  over-C as `Cmaj7`, a plain triad stays a triad, Cmaj7-over-B as `Cmaj7`, Dsus4-over-A as `Dsus4` (hidden inversion),
  never names A-C-E-G-over-C from an A root, still writes `C/E`, `Bb/C`, `C7/Bb`, has no `F#m/G`; basic
  never writes a slash; vocabulary contents are real chord tones and exclude the bass-is-root inversions;
  hidden inversions carry no bass note; alternatives obey the vocabulary; `recognise` + `chartsFromStems`
  honour it; UI guards (picker, Chart default, both call sites, Simple gone, per-device storage).
  Mutation-tested (re-allowing 6/9 + the m7/♭3 hidden state → 5 failures; dropping hidden → 4).
- **v2.1 batch / stems / capture**: `npm test` pins the noise-floor rest gate (hiss in a rest
  is not a chord; `flatEntropy:1` lets it through), `commitChordChoices` / `autoResolveChords` /
  `reopenAutoChords` semantics (no mutation, candidates only, user commits survive Auto off),
  `stemRoleFromName`, NMF drum F > 0.85 per drum on a rendered kit + the groove grid + GM MIDI,
  `chartsFromStems` end-to-end (one chart per instrument, drum-tracked shared grid, band C → G,
  bass roots, vocal melody), `encodeWav16`, and the separator/capture contracts (pins, SHA-256,
  SCNet-not-htdemucs, worker + fallback, blocks, deploy list, no `accept`, raw capture, no
  stream-ripping code). Plus the separator core run end-to-end through the REAL vendored
  library with a fake session (named-export binding, private-mode cache guard, 3 blocks,
  stems = mask × input, stems sum to the mix), progress that reports work COMPLETED (first event
  0 done after 0 runs, monotone) and `progressEta`. Low-memory mode: the 120-frame contract through
  the real library, the pinned SHA-256 of the committed model, cache/eviction/refusal, lean session
  options, device detection, worker teardown, the WASM-reservation cap (ladder + pass-through +
  genuine Memory objects), the crash rail and the deploy list. Pinned runtime (2026-10-23): full
  AND compact WASM separation through the real library with only ORT faked at the import seam —
  ORT 1.23.2's plain build is the one imported (never 1.30.0), the library's pinned weights are
  loaded once, one session reused and released once, the model's own frame count; WebKit never gets
  WebGPU; errors carry the `[stems …]` label exactly once; the deploy stamp rides worker → core →
  vendor (not the model URL); the UI's engine-bug hint. Real-model numbers:
  `tests/bench/scnet-e2e.mjs` (`--compact 1` for the phone path, `--ua`/`--stamp` to emulate a device
  and a deploy) and `tests/bench/ort-pin.mjs` (1.23.2 vs 1.30.0, bit-for-bit).
- **Key model v2 + manual override**: `npm test` asserts the reported defect is fixed
  (`D · C · G` reads **D major**, and E minor — whose tonic never sounds — loses by >20%),
  the same shape a step round the circle (`G · F · C` → G), that a genuine minor tune and a
  minor blues **stay minor** (the over-correction guard), that Confirmation-shaped changes
  survive their secondary dominants, the slash-bass vote (`Eb6/9/F` bass F, but `C6/9`/
  `Csus4` have none), `parseKeyName`'s accept/reject set, and that a manually set key reaches
  the ABC `K:` and CSMPN `Key:` headers.
- **Song structure**: `npm test` renders a synthetic A-B-A-B-C-B song and asserts
  `detectSections` finds most of the form with **no invented boundaries** (every detected
  one within 1.5 s of a real one), clusters the repeats together, gives the once-only bridge
  its own letter, and returns contiguous sections; `nameSections` is tested on its own
  (short opener → Intro, loudest recurring → Chorus, quieter recurring → Verse, late one-off
  → Bridge); and `applySectionsToScore` maps times to the right bars, never mutates its
  input, pushes a colliding label to the next bar, and reaches CSMPN `- Chorus`, CSML
  `[Chorus]` and a MusicXML `<rehearsal>` that `parseMusicXML` reads back.
- **Multi-part picker**: `npm test` parses `tests/fixtures/sample-multipart.musicxml`
  and asserts two parts (`Guitar`, `Rhythm`), `partIndex 0 → C` and `1 → G`, and
  that the single-part fixture reports exactly one part.
- **Vocal score v2**: `npm test` asserts the voice-leading split keeps a lone low line in the
  bass slot and a solo verse whole on the lead staff (the register method fails both), drops an
  octave ghost not the bass, learns registers from full chords, suggests the right voice count;
  range naming/clefs (S/A/T-8vb/B, SSA repeats, harmony + numbered modes); KK key; scale-degree
  spelling (C♯ in Dm, B♭ in F, E♮ in E♭, F𝄪 in G♯m, B♯3); metric values (4/4, 6/8, no dotted
  rests); choral MusicXML structure; ABC key-relative pitches; range report; format-1 MIDI.
- **ABC 2.1 compliance**: `npm test` asserts the `%abc-2.1` + `I:abc-charset utf-8` file header and
  blank line before `X:`, `text/vnd.abc`, K: names spelled like the notes (D#m/G#m/Db), pitches
  relative to K: with reader-robust accidentals, `"N.C."`, the brass header, and the UI's Apple
  `.abc.txt` fallback (Apple maps `.abc` → Alembic 3D). Externally verified with abcjs (0 wrong
  pitches, 0 warnings across Blue Sky/Peg/Anthropology/Au Privave/Yardbird + vocal/brass ABC).
- **Audio → TAB** (`npm test`): `fingerSequence` keeps every shape inside the hand span and
  beats lowest-fret on corpus excerpts; `fingerScore` fills frets without mutating its input and
  keeps written ones; technique capture (exact tag counts and bend sizes on fixtures, `tuningMidi`
  for bass / Eb / drums); `scoreToAlphaTex` output parsed by alphaTab 1.8.4 (strings, techniques,
  same-slot merge, the drum-track refusal); the CRNN post-processor on synthetic heads (window
  count, regression shift, an E4 note) and `transcribeGuitar` with a fake model; the glue
  contracts (SHA-256 pin = the committed file, ORT 1.23.2 pin, worker + fallback, `pages.yml`
  stamp, UI wiring) and `guitarSession` against a fake ORT. Accuracy is measured by the benches
  (`fingering.mjs`, `guitarset.mjs`, `techniques.mjs`, `guitar-e2e.mjs`), not asserted.
- **Tab viewer** (`npm test`): all 24 `\ks` keys read back as the right signature in alphaTab;
  Blue Sky with a key → 4 sharps, 165 bars, and without one → no `\ks`; `isAlphaTexText` /
  `alphaTexFromBytes` accept AlphaTex (title, comments + BOM, bare metadata) and reject ChordPro, LaTeX,
  MusicXML, GP and empty input; the vendored alphaTab is byte-identical to the 1.8.4 release and imports
  the names it ships under; tab-view.js contracts (same-origin path, lazy import, retry, synth player,
  destroy); index.html + pages.yml wiring; the Tab view and the export share one AlphaTex; the tab skips
  Simplify; the guitar chart opens on it; `.alphatex` upload + restore. Rendering itself: `tab-view-e2e.mjs`.
- **Chord-voicing modal**: `npm test` pins the parser aliases (the specified list + engine spellings),
  slash handling (`C7/E` display vs `C7` lookup; `6/9` not a slash), interval sets + required tones, lookup
  by pitch class (Db = C#), relative→absolute frets, that EVERY voicing in every group of 26 qualities
  sounds only chord tones, has its root (or is flagged rootless), is fingered, labelled, unique and within
  5 frets; drop-2/drop-3 string geometry (Cmaj7: 12 drop-2 shapes incl. x-x-10-12-12-12), the slash-bass,
  triad, shell and as-written groups, finger assignment (F barre, open C, 5-finger rejection), the svguitar
  payload, substitutions (incl. the 6-chord case), the ≥ 12-shapes coverage of chords.json, the pinned
  svguitar file + licences, and the UI/pages wiring. Rendering: `tests/bench/voicings-e2e.mjs`.
- **Beat grid / beat_this / All parts** (`npm test`): the port equals Muscriptor v0.4's Python on 14
  seeded cases; regularise / fit / smooth / ×2÷2 / meter / onset-delay (straight 8ths +20 ms, triplets,
  scattered → null) unit cases; a steady grid puts a bar line on the first beat, an accelerando gives an
  on-bar-line tempo map with every beat within 25 ms; corrections (×2, fixed, typed ♩=, bar line); scores on
  the timeline (chords start their bars, `audioOffset`, lead-in trimmed, old fixed-♩= path unchanged);
  playback within 26 ms of the recording through a tempo map; the map in MIDI / MusicXML / ABC / AlphaTex /
  CSMPN; sections via the timeline; onset delay on ML notes; beat_this log-mel = torchaudio (fixture),
  split_piece starts, window stitching, peaks, short-piece padding; `zipStore` read back + CRC-32;
  `partsZip` file list, a well-formed multi-part `full_score.musicxml` that re-imports, format-1
  `score.mid` with the kick on ch. 10; `scoreRecordingTimes`; the beat model's SHA-256 pin = the committed
  file, NOTICE, glue / worker / loader / pages.yml contracts, and the UI wiring.
- **Workbench WO-1 … WO-7 + quick wins** (`tests/workbench.mjs`, inside `npm test`): edit layer
  (passthrough identity, positional ids, idempotence, re-recognition, lock, undo/redo), WSOLA pitch/
  duration, live-chord hysteresis, lyric alignment + exporters, N-string / piano voicing coverage,
  arrangement levels, full-kit drums + drum/piano MusicXML, project records / setlists / bundles,
  techniques + tuning/capo gates, Nashville + grid SVG, plus UI contract guards. Real-app checks:
  `tests/bench/*-e2e.mjs` (see "Workbench" above).
- **Score-informed tab + stems × score parts** (`tests/score-tab.mjs`, in `npm test`): pins fix a note's
  string/fret, a pin that doesn't sound its pitch is ignored, no pins = unchanged fingering; scoreTabNotes
  (written strings, repeats unrolled); scoreInformedTab matched/extra/missed/recovered semantics per
  follow mode, a steady 0.15 s offset absorbed, +2 semitones → capo 2 with the score's frets, pooled
  parts; stem↔part roles and matching; compareStemsToScore flags a wrong bass bar and a wrong chord bar
  (from the chord chart), passes a written drum groove, names each stem's part; UI/glue contracts
  (keepOnset transferred, the panels shipped, section offset applied).
- **Score lyrics** (`tests/score-lyrics.mjs`, in `npm test`): `_lyricChunks` rules (hyphens, `_`, lone `-`
  joins, `+`, comments, lines/stanzas), direct assignment (ties skipped and extending, melisma), phrases mode
  (each line on its sung phrase), Hotel California 438 syllables on "Vocals (Henley)" on every part, Power of
  Love in phrases mode, Schism "fall away", no `lyrics` field on lyric-less files, repeats → verse 2,
  map lines/columns/times, refinement (and its pitch-class gate), linked times from beat times, text
  round-trip, chord over the syllable, word-timed LRC, UI wiring. Since 2026-11-08 also MusicXML (verses, syllabic,
  elision, tie hold, end-line, fermata lines, `4`/`4a` bars, over-full bar, lyrics from another part, no field
  without lyrics), GP7 placed syllables (Black Cow), gpif text-only reading + grace skip, GP6, the sung order
  (strophic hymn, chorale repeat, chords on the pass order, verse lines, stanzas). Mutation-tested.
- **Bach chorale lyrics** (`tests/bach-lyrics.mjs`, in `npm test`): 338 chorales vs music21 — every syllable's bar,
  position, verse, text and word join (100 %), the lyric part, no invented syllables, every written syllable sung once
  when a repeat carries verse 2 (165 files), and bwv328 not repeated whole.
- **Drum events** (`tests/drum-events.mjs`, in `npm test`): `transcribeDrums` unchanged without
  softFloor; soft hits a flagged superset, softTypes; the §4 schema (exact fields, enum, notation for
  every class, velocity 1–127, slot/beat/bar consistency, t_quantized within half a slot); backbeat on
  slots 4/12, kicks on 0/8; softer snare → lower velocity; ghost taps kept + flagged, accents not; the
  low_onset_confidence flag (≥ 2 s, suppression, suppressLow:false, a silence not flagged); the hits seam;
  matchEvents = maximum matching (brute force); scoreTrack counts (merge, simultaneous, ghost). Real-drum
  accuracy: `bench/adt.mjs` on E-GMD.
- **Drum model** (`tests/drum-model.mjs`, in `npm test`): log-mel = librosa fixture (0.01 dB), top_db floor,
  48 kHz resampled; windows tile [0, T) with ≤ 172 frames of context; hit decoding (rising frame, ×127, peak
  prob, ride + bell merged, non-drum column ignored, threshold); a fake session through the whole pipeline
  (no hits lost at seams, the caller's grid, model velocities, ghosts, confidence, throwing callback); drum
  MIDI velocities (and unchanged without); SHA pin = committed file, NOTICE, glue / loader / pages / UI contracts.
  Since 2026-11-09 also `drumLikeness` (drum loop vs chords, rate-independent, empty input) and the Audio
  panel's 🥁 Drums contracts (no chord decode, full-rate reader, filename auto-pick, the 0.6 suggestion,
  isolation off, one shared `DrumChartView`, the `−0:00.01` bar-line time).
- **PDF text layer** (`tests/pdf-text.mjs`, in `npm test`): UG / GP spellings in the grammar (and what must not change);
  a synthetic two-system notation+TAB page with stems spanning the staff, a strum line through both staves, ledger
  rows (incl. one end to end), a volta, a TAB line broken around digits and one split over two path ops → 2 systems,
  4 bars each, 4/4 then 3/4; a per-glyph tuning line, a centred chord starting left of its bar line, a boxed
  rehearsal letter beside "Pre-Verse", a tuplet "3", per-glyph chords with the small-flat glyph, two touching chords,
  "Verse" + "1", a capitals direction, title / artist / tempo (incl. a split "=" "120"), page 2 continuing the bar
  numbers, written chords kept by Pro and transposed as text, the CSMPN sections, no-text-layer → `ok:false`, the
  raster run-together split, and the Scan panel wiring. Mutation-tested.
- **Chord OCR** (`tests/chord-ocr.mjs`, in `npm test`; since 2026-11-15 also notation + TAB systems, hairline bar
  lines, TAB parentheses, rhythm slashes, the opening-bar-line number, Big-Note letters, N.C., the strict grammar, crop
  cleaning): painted pages (a beam among staff lines, grey
  between-row lines, a stem vs a bar line, a tilted + shaded page; since 2026-11-15 a hand-copied page — thick
  solid bar lines vs a slanted stroke, a raised suffix, a triplet row, 8vb dashes, a tuplet bracket, title rulings,
  a page number, two chords touching — a piano/vocal page — systems, grand-staff bar lines, lyrics between staves,
  a fret grid with open-string circles, a title — a stain bridging two systems, a triplet row under descenders,
  and `ocrReviewItems`), word grouping, bar + position per box,
  plain-data layout; the model input; CTC beam; the written-spelling table + non-chords; grammar-checked and
  probability-gated reads ("7" is bar 7, not D7); bar-number re-anchoring (mutation-tested); page → score →
  CSMPN; the orchestrator with a fake model; SHA pin, NOTICE, glue / pages.yml / index / UI contracts.
- **Lead sheet** (`tests/lead-sheet.mjs`, in `npm test`): the skyline keeps a held melody over an
  inner voice, chord groups → top note, LH ignored; part choice (single-note high line, a
  voice-named part, override); written harmony from another part at its beat; "written" with no
  symbols → no chords; ties across a bar line, grace notes, meter change; choir rule; auto
  chord rate; key spelling; harmony export (degrees, slash, offset) and round trip; the 338 Bach
  chorales (soprano every time, exact round trip on the 336 on a 16th grid, the 2 with 32nds
  flagged `offGrid`). Mutation-tested (held-note rule, choir rule). The export writes added degrees with
  `print-object="no"` (the kind text already spells them; verovio 6.4.1 ignores it and prints "7sus4(b7)").
- **Audit 2026-11-18** (`npm test`): `tests/session-store.mjs` (storage rules vs Safari-18 / Safari-26 / failing-OPFS /
  quota / kill-mid-save mocks, after reproducing both audit failures on the old helpers), `tests/audit-2026-11-18.mjs`
  (looping `.gpx` fails closed + corpus byte-identical, `_offThread` run with fake RPCs, decode save-after-parse, restore
  marker, error boundary, `model-job.js` cancel/stall, `writeProHandoff` under a quota), `tests/pdfjs-vendored.mjs`
  (the shipped PDF.js reads Blue Sky; every vendored file matches its SHA-256; no third-party host on the boot path;
  the deploy build's imports are same-origin). Real browser: `bench/persistence-e2e.mjs`, `bench/deployed-e2e.mjs`
  (the site exactly as `pages.yml` assembles it, every non-site request blocked), `bench/cancel-e2e.mjs`.
- **Lyrics import (`parseLyrics`)**: `npm test` asserts the strict chord matcher accepts
  real chords and rejects note-letter lyric words (Add/Cab/Bad/Fed/Gem/Bee/Ace), the
  line-level `isChordLine` catches chord lines but spares lyric/blank lines, a full
  chords-over-lyrics parse strips chords and keeps the `[Verse 1]`/bare-`Chorus` sections,
  the ChordPro dialect captures `{title}`/`{artist}`/`{c:}`/`{soc}` + inline-chord stripping
  and skips `{sot}…{eot}`, blank lines split stanzas, `[A]` reads as a chord while `[Verse A]`
  is a label, and empty/null/all-chords input yields no sections without throwing. Plus UI
  contract guards (imports `parseLyrics`, ships `LyricsImport`/`LyricsPanel`, Lyrics mode
  renders `LyricsPanel`, file input has no `accept`).

## Session conventions

- Surgical edits over rewrites. Preserve working code; don’t restructure the
  shared engine path to “clean it up” unless a test forces it.
- One engine path (`engine.tsx`), no new app dependencies without a reason.
- Update this CLAUDE.md at the start and end of each working session.

-----

## Roadmap (agreed 2026-06-20) — recognition-engine evolution

The owner approved a sequenced plan to grow this from a "smart tab decoder" into
a persistent, worker-driven, AI-assisted music-cognition tool — **without ever
regressing the validated engine** (every step is additive; `npm test` stays the
contract). Build strictly in this order; each wave depends on the prior.

**Wave 1 — Foundation (no engine *logic* change):**
1. ✅ **Engine module extraction** (`engine.tsx`) — DONE 2026-06-20. The keystone:
   unblocks the Worker, ONNX, audio, and cross-trio engine sharing.
2. ✅ **OPFS persistence** — DONE 2026-06-20. See "Session persistence" below.
   Substrate for step 4.
3. ✅ **Web Worker offloading** — DONE 2026-06-20. See "Parse Web Worker" below.
4. **Memory eviction + OPFS handoff** — `_reparseScore` reads buffers from OPFS
   instead of holding `_gpbuf`/`_gpxbuf` in state; move the CSMP handoff payload to
   `opfs:handoff:v1` to kill the 1.5 MB MusicXML drop.
5. **Service Worker offline** — ⚠️ NOT trivial here: "offline" must cache the
   in-browser transpile *toolchain* (Babel-standalone ~3 MB + esm.sh React + cdnjs
   PDF.js) cross-origin, plus a **versioned cache** so a stale source can't pin
   users to old code. Consider a tiny precompile-at-deploy step only if true
   offline becomes a priority (the one place to relax zero-build).

**Wave 2 — View decoupling + deterministic wins:**
6. ✅ **ChartPanel / view-layer decoupling** — DONE 2026-06-20. ChartPanel is now
   the CONTROLLER; the render is four pure sub-views (`MelodicNudge`,
   `LeadSheetView`, `GridView`, `ExportPanel`). See "Shared ChartPanel" note.
7. **PDF *Edit-tuning* UI** — the **manual** per-system string-shift override only.
   Do **NOT** build the auto-anchor heuristic: CLAUDE.md (Kid Charlemagne, 52.6 vs
   53.3 pt) proves any auto-shift that fixes a sparse system regresses the
   correctly-anchored Blue Sky output. Manual override is the honest escape hatch.
8. ✅ **Procedural arrangement generator** — DONE 2026-06-20. `arrangeScore` +
   `ARRANGE_TEMPLATES` (block/quarters/eighths/shuffle/sixteenths/skank) → same score shape, reuses
   every exporter (CSMPN/CSML `{hybrid}`, MIDI, ABC). See the **Arrange** bullet
   under "Shared ChartPanel".
9. ✅ **MIDI export** — DONE 2026-06-20 (built ahead of order while #4 was blocked).
   `scoreToMidi` → `.mid`; see the MIDI export bullet under "Shared ChartPanel".

**Wave 3 — AI/Audio moat (additive; engine stays oracle + fallback):**
10. **ONNX chord classifier** — a **confidence-gated second opinion**, NEVER a
    replacement for `QUALITIES` (which is also the test oracle). **Phase 1 DONE
    2026-06-20** (see "Wave 3 #10" section): the pure-JS classifier brain +
    `arbitrateChord` contract ship now (no ONNX runtime needed — sidesteps the
    iOS/Pages COOP/COEP thread wall). **Pending:** swap the matmul body for a real
    `.onnx` (runtime-fetched asset, in the Wave-1 worker) + the display-only UI
    wiring.
11. **Shared pitch-detection pipeline → monophonic transcription (MVP)** — **DSP
    foundation DONE 2026-06-20** (see "Wave 3 #11" section): pure-JS YIN
    `detectPitch` + `transcribeMonophonic`, headless-tested with synthesized tones.
    **Pending:** the browser-only mic-capture seam (getUserMedia + AudioContext) +
    a live tuner/listen UI (device-only).
12. **Practice mode** — match mic input against known expected chords (reuses #11).
13. **AI arrangement** — optional upgrade over #8.

**Workbench (2026-11-03/04):** the TTP audit work orders WO-1 … WO-7 + quick wins are built — see
"Workbench" above. Wave 1 #4 (OPFS handoff) / #5 (Service Worker) and Wave 3 #10 ONNX swap remain open.

**Wave 4 — Visionary:** system-audio/polyphonic capture → Path B OMR (keep
SEPARATE from Path A) → WebRTC collab → live Web MIDI / DAW I/O.

## Synth voice — ▶ Play and 🎧 Check by ear (2026-12-01)

Both players used a triangle oscillator. Rendered offline (Chromium OfflineAudioContext, Blue Sky rhythm
part, 16 bars): RMS −25 dBFS, peak −14 dBFS, 70 % of the energy below 300 Hz — ≈ −37 dBFS through a
phone-speaker model (4th-order high-pass at 400 Hz). Now one shared voice in the engine (browser-only
glue next to `playScore`): `synthVoice` = sawtooth → low-pass that closes after the attack (pluck),
`synthVoiceGain(n)` = 0.3/√n, `synthBus` = DynamicsCompressor peak catcher. **The pitches are the score's
own and are never moved** (Check by ear compares them with the recording); only timbre and level changed.
After: RMS −17.8 dBFS, peak −1.8 dBFS, energy above 300 Hz 30 → 55 %, +14.7 dB through the phone model.
`npm test` guards: no triangle voice left, both players use the shared voice. Device check remaining:
an iPhone speaker. (CSMP's ▶ Play was rebuilt the same day — lookahead scheduling, bass line, pulse; see
its CLAUDE.md.)


## Evaluation protocol skill (2026-12-01)

`.claude/skills/music-eval/` — dev/test discipline for every bench in `tests/bench`: tune on dev, read test once,
chance + majority + previous-config rows in every table, all chord metrics at a named vocabulary.
`node .claude/skills/music-eval/scripts/audit_split.mjs` checks the audio-chord `CORPUS` split is song-disjoint.
**It is not:** *Peg* (#12 guitar dev / #13 piano test) and *I Heard It Through the Grapevine* (#18 organ dev /
#17 guitar test) sit on both sides, so every held-out chord number so far includes material tuned on. Not
fixed yet (it changes every reported number — owner's call). GuitarSet test players play the dev pieces (quote
the zero-shot row). `run.mjs` doesn't compute the chance/majority rows yet.

## iOS silent switch + the export/session guard skill (2026-12-01)

- **Every output player now holds the iOS `"playback"` audio session** (Safari's default "auto" is muted by the
  ring/silent switch, so ▶ Play, Check by ear and every recording player were silent with it on). Engine:
  `openPlaybackContext()` (an AudioContext that claims the session and gives it back on `close()`) and
  `claimPlaybackSession()` (for alphaTab's tab view, which owns its own context). A shared count on
  `globalThis.__ttpAudioSession` keeps the session while ANY player sounds and restores the previous type after the
  last, so the microphone tools are never left on "playback". Decode and microphone contexts stay raw.
  **A new output player must use one of the two** — `npm test` and the guard below fail on any other raw `new AC()`
  that isn't a decode or microphone context. Device check: `ios-audio-device-check` (CSMP repo).
- **`.claude/skills/ttp-export-and-session-guard/`** — `node .claude/skills/ttp-export-and-session-guard/scripts/guard.mjs
  [--corpus] [--repo <checkout>] [--update-golden]`: per-section `{hybrid}` blocks and bar numbers, positions inside
  each bar's meter, golden CSMPN for 7 scores (incl. its own 3-section 4/4 → 3/4 → 6/8 fixture), and the session
  behaviour with a fake AudioContext. No known gaps remain (B and C fixed 2026-12-01, below). Against `fc6355b` (before the section and session fixes) it fails 19
  checks; on the fixed build 0. **Run it before merging any change to scoreToCSMPN, the parsers' section/meter
  capture, or anything that plays audio**; a golden diff means a behaviour change (review, then `--update-golden`).
- **Gap C fixed (2026-12-01): one `{hybrid}` event per ½-unit slot.** Onsets that round to the same slot (16ths in
  4/4) were both written and CSMP dropped the later one. `scoreToCSMPN` now merges them: the slot keeps the chord
  that sounds longest in it (a pitched event over a rest), durations add, and every duration is capped at the next
  slot. A run of one tuplet keeps its shared slots (CSMP brackets it). Guard corpus 447 → 0 findings; CSMP contract
  overlap drops 29 parts → 1, and every part still failing the contract changes meter (gap B).
- **Gap B fixed (2026-12-01): meter changes reach Chord Sheet Maker Pro.** `scoreToCSMPN` writes `3:4` (chordsheet.com
  syntax) before the bar where the meter changes — before an ending prefix, which takes the next token as its chord;
  `Time:` stays the opening meter. CSMP's bar model keeps the meter sticky from that bar (`bar.timeSig`, `meterChange`),
  and its player, `{hybrid}` parser, both MusicXML exporters (`<time>` where it changes) and the slash-rhythm view
  (the new meter in the staff) follow it. Contract corpus 52 failing parts → **0 of 217**; each side alone still fails
  the contract's meter-change chart.
- **Song-disjoint bench splits + baselines (2026-12-01, music-eval).** `tests/bench/lib.mjs` `songGroups` / `songSplits` /
  `splitOf`: every track or file of one song sits on one side (title after " - " or the slug's underscored tail, versions
  dropped, matched as a suffix of the other's full name; a song takes the parity of its first entry). Every bench uses it
  (`run`, `sweep`, `calib`, `ambig`, `scorelink`, `formlink`, `rhythm-key`, `fingering`, `tuning`);
  `.claude/skills/music-eval/scripts/audit_split.mjs` checks the audio CORPUS and the Guitar Pro file split (both clean).
  The old index-parity split leaked *Peg* and *Grapevine* (audio) and 12 songs (GP files). `run.mjs --baselines` adds
  **chance** and **majority** rows. Shipped `v2chart`, chart-level truth, 5 conditions, measured on the NEW split (old in
  brackets): test root **73.7** (74.7) · majmin **75.6** (75.9) · sevenths **69.1** (69.5) · pcs **63.6** (65.4) · bass
  **71.6** (72.5) · seg **79.0** (79.5); chance 7.9 / 3.1 / 0.9 / 0.6 / 8.3 / 36.2; majority 14.6 / 10.4 / 7.0 / 6.8 /
  14.4 / 7.1. Quote only new-split numbers. **Fingering:** `FINGER_PRIOR` re-mined on the new dev songs
  (owner's go-ahead, 2026-12-01), `priorWeight` 1.5: GP test 59.7 % (lowest fret 47.5 %), GuitarSet test 71.8 %
  (zero-shot 65.6 %). Clean held-out numbers now.

## One chord-name grammar for the family (2026-12-02)

**Read `docs/CHORD-GRAMMAR.md` (the same file in all three repos: TTP, CSMP, chord-sheet-maker) before touching how a chord NAME is read or written.**
Before this, the apps read names differently: a probe of 142 spellings found 53 disagreements (CSMP played `CM13` as a
minor 9th and `C7#5` / `C7(b9)` / `Cadd11` as plain 7ths and 9ths; TTP rejected `C^`, `Cm6/9`, `C7alt` in its prose
detector; MusicXML export wrote `CM7` as minor-seventh).

- **One block of code**, byte-identical: between `/* >>> CHORD-NAME GRAMMAR v1 >>>` and `/* <<< CHORD-NAME GRAMMAR v1 <<< */`
  in TTP `engine.tsx` (exported) and in CSMP `chordGrammar.js` (generated by `scripts/sync-chord-grammar.mjs --ttp <TTP>`,
  `window.ChordGrammar` / `globalThis.ChordGrammar`, loaded before `chordTheory.js`). SHA-256 of the block and of
  `chord-grammar-cases.json` (167 hand-written cases, also identical in both repos) are pinned in the doc.
- API: `parseChordName` (root, written, canonical `suffix`, bass, `formula {tones, required, requireAny, core4}`,
  `intervals`, `pcs`), `splitChordName`, `chordSuffixFormula`, `canonicalChordSuffix`, `isChordName`
  (`{strict:true}` for prose: A–G roots, no whitespace, no bare `o`), `formatChordName` (`{unicode}`), `sameChordName`.
- **Readers routed through it.** TTP: `parseChordSymbolForVoicings` (= `parseChordName`), `voicingFormula`,
  `isChordToken` (strict), `_parseSym` (key analysis), chord diagrams. CSMP:
  `chordTheory.splitChordToken` / `intervalsForSuffix` / new `soundingIntervalsForSuffix` (a 6+ tone chord sounds its
  required tones: 13 = R 3 b7 13), ▶ Play, ABC voicings, `mxHarmony` / `mxChordKind` (kind from the TONES:
  `mxKindFromIntervals`), `parseChordToken`, `transposeChordSimple`, `isChordLikeToken`, lyric-page detectors (strict).
- **Writers use the family spelling**: CSMP's recognisers now write `m(maj7)`, `6/9`, `7#5` (were `mM7`, `6add9`,
  `aug7`), as TTP does. Fixed on the way: iReal `^` imported as a triad (is maj7); MusicXML `<degree>` dropped on import;
  OCR read `C6-9` as `C6b9`; `13b9` / `13#11` kept the natural 9 / 11 (23 entries of `data/chords.json` regenerated).
- Decisions (table in the doc): `C2` = Cadd9, `C4` = Csus4, `C6-9` = C6/9, `Cmajadd9` = Cadd9, capital M = major,
  `^`/`Δ` = maj7, lowercase root = minor (chordsheet.com rule; strict mode rejects it).
- **Guards:** TTP `tests/chord-grammar.mjs` (pins, cases, every reader, 576 engine-written names round-trip, transpose,
  OCR; checks the sibling checkout when present) · CSMP `tests/chordGrammar.test.mjs` (pins, wrapper, cases, every
  reader on the real page script order, every recogniser name) · the ttp-csmp-contract skill (block / cases / doc
  identity across checkouts, 864 TTP-written names through CSMP's detect / play / MusicXML). Mutation-tested.
- **Third copy — chord-sheet-maker (2026-12-02):** `src/chordGrammar/chordGrammar.js` (ES-module wrapper, types in
  `chordGrammar.d.ts`) generated by its own `scripts/sync-chord-grammar.mjs --ttp <TTP>`; guard
  `src/chordGrammar/__tests__/chordGrammar.test.ts` (pins, wrapper, cases). No reader is routed through it yet; the
  first is Write's chord-symbol editor (W2b). Each repo's grammar test also checks sibling checkouts of the other two
  when present; the contract skill takes `--csm <chord-sheet-maker root>`.
- **Change it** in TTP first, then sync CSMP and chord-sheet-maker, re-pin the doc, copy the doc + cases to both,
  run all three suites and the contract skill with `--csm`.
- Not routed: CSMP's TypeScript React track (`src/`: `chordNormalizer.ts`, `musicXmlExporter.ts`) — test-only/secondary;
  `recognitionEngine.mjs` (vendored older engine) until the next re-vendor; prose detectors keep their own line-level rules.

## ✎ Edit in Chord Sheet Maker — `csm:edit:v1` sender (2026-12-12, family W3 part 3)

Contract: `chord-sheet-maker/docs/HANDOFF-CONTRACT.md` → "Edit in Chord Sheet Maker". The Chart panel's Share group has
**✎ Edit in Chord Sheet Maker** (`sendToEditor` in ChartPanel): the envelope is `buildEditEnvelope({title, alphatex})`
(engine, pure: `{v:1, source:"tab-translator-pro", createdAt, title, alphatex, open:"write"}`; an empty tab throws a
sentence), with `alphatex` = **the same `tabTex` / `makeTex()` text the Tab view draws** (this part, transposed, strings
and techniques; audio-derived charts too — they have no file). `writeEditHandoff` stores it (quota → a message),
then same-tab navigation to `EDIT_HANDOFF_URL` (`/chord-sheet-maker/?import=edit`), where it opens in Write.
Guard: `tests/edit-handoff.mjs` (in `npm test`). The engine must not mention browser storage (path-a-smoke guards it).


## FAMILY-DESIGN: W4 Library row (2026-12-12)

Chord Sheet Maker shipped its **Library** place (W4: every piece of Write work is a song that saves itself, setlists
with Play set, Back up / Restore; opened files don't join). `docs/FAMILY-DESIGN.md` §5 gained the W4 row and §1's
Library line now says Chord Sheet Maker has Backup too — the same file in all three repos. No behaviour change here.

## Scan receives pages from Chord Sheet Maker — `ttp:decode:v1` intent "scan" (2026-12-13)

Chord Sheet Maker's Open sends a photo or a scanned PDF here instead of porting an OMR stack (homr AGPL, OpenCV.js
rejected — `docs/OMR-PLAN.md`). The decode receiver opens `intent === "scan"`, **or any picture** (`sniffFile` kind
image — before this a picture fell into the score parser), in **Scan 📷** via `openAsScan`; a PDF waits for PDF.js
first; the page is not saved as the restorable session. Contract: `chord-sheet-maker/docs/HANDOFF-CONTRACT.md`.
Guard: `tests/chord-ocr.mjs`. Real browser across both apps: `bench/scanhandoff-e2e.mjs --csm <checkout> --online
cdn.jsdelivr.net` (painted lead sheet → 12/12 chords, envelope cleared, no errors).

### Scan "Auto" book style — the default (2026-12-13)

`chordReaderAuto(printed, hand?)` (engine, pure; `CHORD_READER_AUTO` sure 0.8 · minShare 0.85 · minChords 4): the printed
reader reads first; when fewer than 85 % of its chord reads are sure (or < 4 chords) the hand-copied reader also reads,
and its reading is kept when it is sure on MORE chords. Scan's style picker gains **Auto** (new default; Printed / Hand-copied
stay); the status line says "(auto)" / "(auto: both readers tried)". Bench `scripts/chord-ocr/bench_auto.mjs` on rendered
pages (verovio; chord names also in the held-out handwriting fonts Kalam / Schoolbell via `render.py` `HARM_FONT`),
song-disjoint split (`gen_leads.mjs` now uses `songSplits` — was index parity). Held-out test, chord in its bar P / R:
printed pages 100 / 100 for all three, Auto never asked (0 / 35); Kalam pages printed 98.0 / 98.7 → Auto 99.1 / 98.7;
Schoolbell 99.2 / 98.1 → 99.7 / 98.7. **Limit:** rendered handwriting fonts are not real hand-copied books — the Real Book's
gap (hand 53 / 62 vs printed 40 / 62) comes from raised suffixes and hand-drawn 7s; real pages remain the open check.

### Scan corrections are kept (2026-12-13)

Every correction in Scan's review list or on its chart (approve, fix, "not a chord", ✎ Edit, Undo) is saved per page
file + reading: key = the file's SHA-256 + `printed` / `hand` / `text` (box indices only hold for one reading), in
`localStorage["ttp:scanFix:v1"]` (newest 40 files; best-effort). Opening the same page again — from Scan, Open or a
Chord Sheet Maker handoff — brings them back ("N earlier corrections restored"). Engine (pure): `scanCorrectionsUpdate`
(new map, empty entry removed, newest 40 kept), `scanCorrectionsFor` (a damaged entry is filtered, never thrown on).
Nothing is saved until a reading's own corrections are loaded (`fixKeyRef`), so a reset can't wipe them. Guards:
`tests/chord-ocr.mjs`; browser: `bench/scanhandoff-e2e.mjs` (reject a chord, reopen → it stays rejected).
These saved corrections are also the training labels for item 2 (retraining the reader) once real hand-copied pages exist.

### All-caps chord spelling + a second real hand-style document (2026-12-13)

`truth/chicago-beginnings-guitar.json` (owner's PDF "Beginnings 1 - Guitar": Finale + a jazz handwriting font, 2 pages,
96 chords) is the second real hand-style truth after the Real Book. Both readers read its LETTERS right ("BM7/E", "AMA7",
"EM9") but the chart is all capitals: "MA7" = major 7, a bare "M" = minor. `chordReadsCaseConvention(pages)` (engine,
pure, per DOCUMENT; applied by `chord-ocr-core.js`): when some read spells major as upper-case "MA"/"MAJ", a bare
upper-case "M" is re-read as minor — except on a root the chart also writes "MA" (one of the two is a misread: the
printed reader reads "AMA7" as "AM7"). `bench_page.mjs` now applies it (`CASE_RULE=0` = without). Beginnings, right /
precision: printed 68.8 / 84.6 → **79.2 / 97.4**, hand-copied 79.2 / 85.4 → **88.5 / 95.5**. It changed nothing on the 234
rendered pages (printed + Kalam + Schoolbell). **Measured on the document it was built for** — no held-out hand page yet.
**Auto picks the worse reader here:** printed sure on 37 chords vs hand 36 → keeps printed (79.2 % vs 88.5 %). Not retuned
on one document; it needs more real hand-style pages. Of the owner's other uploads, UG Pro PDFs read 100 % from their
text layer; Wild Night and My Old School / Peg are iPhone scans of PRINTED books (no truth yet); Breezin, Kid Charlemagne
and What You Won't Do are tab only (no chord symbols).
**Real hand-style parts measured (2026-12-13, dev split only — test not read yet):** seven more of the owner's Finale
jazz-font parts, truth built from their own text layer (`scripts/chord-ocr/truth_from_finale.mjs`, exact on Beginnings).
Right / precision on dev — Shining Star: printed 62.0 / 67.0, hand 33.3 / 34.0; Sweet Thing: printed 14.1 / 54.5,
hand 38.8 / 73.3; Soul Vaccination: printed 31.4 / 42.1, hand 33.3 / 34.7. Auto followed the hand reader on all three
(right on Sweet Thing, wrong on Shining Star). The case rule changes nothing on them. Real dense hand-style parts read far
worse than the Real Book page suggested; many extras (chords read from non-chord marks). **These files are digital:
their text layer holds every chord exactly** — reading Finale jazz-font text layers in Scan (as UG Pro PDFs are) is the
bigger lever for them than retraining the OCR.

### Finale jazz-font PDFs read from their text layer (2026-12-14)

The owner's charts (29 digital Finale parts: Jazz / JazzText fonts, Acrobat Distiller or Ghostscript) now read in Scan from
the text layer, like UG Pro PDFs, instead of by OCR. Engine (pure): `_pdfJazzChordFont(vecPages)` finds the chord font
(lone LOWERCASE root letters a–g + qualities, ≥ 6 roots and 3× more lowercase than capital; null for MuseScore / UG
pages); `_pdfJazzChordWords` rebuilds each chord from its items (root letter or a whole "g/b" item; the quality items
just right of it on its line; at most one music-font `#`/`b` after the root and one after a slash bass; an accidental
INSIDE the quality placed by x — the truth_from_finale.mjs rules) and replaces the layout words holding them;
`pdfChordPages` then skips every other word as a chord ("Funky", "Ballad"), places a jazz chord by its root's middle
(no SMuFL noteheads to snap to), and reads Finale's system bar number under the staff left of the clef. Two layout fixes
found on these files: staff lines are found stepping from the last line found (300-dpi device rounding made n·d drift
past the tolerance and whole systems vanished — Shining Star 77 → 108 chords, Valdez 9 → 11 systems a page); a bar line
within 2 spaces of a system's end is a final repeat's thin line, not a bar; a first page counting back to bar 0 drops
its leading clef/key interval. **Measured:** Beginnings vs its HAND-READ key 96/96 chords, 96/96 in the right bar
(OCR was 79–89 %); September 113/113 names; printed bar numbers agree on 27 of 29 parts (Soul Vaccination 10/16, Water
Sign 7/13 still drift); UG Pro PDFs unchanged (Ain't Got Nothin' 165/167, Haitian Divorce 112/112). Not read: Soul With
A Capital S (its D roots are not text), The Chicken (piano grand staff: chords between the staves, roots in the music
font), Europa / Cantaloupe Island (capital roots, a lowercase slash bass "Cm7/f" stays unread). Revelation reads 44/56
against all three of its GP files on main too — older than this change, not investigated. Guards: `tests/pdf-text.mjs`
"jazz font" block (synthetic Finale page; 5 mutations, all caught).

## FAMILY-DESIGN: W5 / W6 rows (2026-12-14)

Chord Sheet Maker shipped W5 (Type chords, Ask) and W6 (live mic, recorded audio → tab) on 2026-12-13 and added their
rows to `docs/FAMILY-DESIGN.md` §5; this repo's copy now matches it byte for byte again (Pro's copy still needs the same
two rows — that repo isn't attached to this session). No behaviour change here.

## Chord text → chord chart (2026-12-14)

The Lyrics import (paste or a `.cho`/`.crd`/`.pro`/UG text file) now also shows the text's chords as a chart
(`chordTextToScore(text, {title})`, engine, pure): ChordPro inline `[C]` tags and chords-over-lyrics chord lines,
`{title}`, `{soc}`/`{sov}`/`[Verse]`/bare section labels, `{sot}…{eot}` skipped. No `|` in a line = one chord a bar;
`| C G | % |` = chords sharing a bar (beats 1 and 3 in 4/4), `%` repeats the bar (also on a line of its own), `N.C.` = a no-chord bar, `[C Em]` = two bars, `[G_C]` = one;
4/4 assumed. Built on `chordChartScore`, so chords are `written` (Pro keeps them, transpose moves the text) and the
chart has every ChordPanel export + handoff. Plain lyrics → null (no chart). Guard: `tests/chord-text.mjs`.

## Scan → chart → recording → Pro, fused (2026-12-18, the owner's Rockin' Around the Christmas Tree report)

Owner's report (iPhone): a digital piano / vocal PDF (A♭ major) read A♭6 as "A", B♭m as "B" at 100 %; approving a chord
left it sitting in the list; picking key G showed "G♯6" (and a hand edit "G6*"); linking a recording filled the review list
with "📄 score" chords the sheet never had; sections in Chord Sheet Maker Pro didn't follow the chord changes; the grid was
hard to edit. Owner's direction: fuse the settings so they serve the goal, no extra steps. Guards: `tests/pdf-text.mjs`
(shapes block), `tests/scan-workflow.mjs` (new, in `npm test`, mutation-checked). Real app: `bench/scanflow-e2e.mjs --pdf
<file>` — 20/20 at 390 / 820 / 1366 on the owner's PDF (copyrighted, not in the repo).
- **Drawn ♭ / ♯ in chord symbols** (engine `_pdfRepairChordWords`, `_pdfShapeGlyph`): some engravers (Hal Leonard /
  Sibelius, its iOS reprint) draw a chord's accidental — and parentheses — as FILLED PATHS; the text layer holds "A" … raised
  "6". `pdfPageVectors` now keeps small filled curve/polygon paths as `blobs` (it used to drop every curve). A root letter is
  rebuilt by walking right over the words and shapes on its line (each ≤ 0.8 letter height apart): a shape on the baseline
  of the text BEFORE it = ♭, reaching below it and wide = ♯, narrow = "(" / ")"; a word is taken if it isn't a new chord and is
  the same size or raised (never a smaller unraised one — a bar number). Reads carry `rebuilt` + prob 0.9 (clear) / 0.6
  (unclear, To check, other spellings as alternatives) / 0.95 (a quality joined across a gap). On the owner's PDF: 35/35
  chords (A♭6, B♭m, E♭7, A♭6(♭9), E♭/D♭, E♭7/B♭; before: 13 flats and 8 qualities lost); every UG / Finale PDF in the repo
  reads exactly as before.
- **Piano / vocal bar lines** (`pdfScoreLayout`): noteheads drawn as paths count as bar content (notehead-sized blobs), so the
  first bar isn't dropped as "clef area"; a bar line drawn twice at one x is ONE line (was read as a double bar); one stroke
  through two staves (the piano's grand staff) is a bar line even when the voice staff draws its own. 36 → 53 bars (OCR: 53).
- **Title on two lines** and **"Music and Lyrics by" / name** → title + composer (handed to Pro).
- **Scan review** (ScanPanel): opens on **To review**; an approved row leaves it, a toast confirms (Undo), "Reviewed n of N"
  with a bar; "✓ Looks right — approve all N" when nothing is unsure; when all are approved a card offers **Open in Chord
  Sheet Maker Pro** directly and "Link a recording (optional)". Unchecked chords (< 0.8) show "?" on the chart
  (`chordChartScore` → `uncertain`). Rebuilt chords are tagged "drawn ♭". Picking a PDF before PDF.js loaded now waits (it
  failed with "try again").
- **ONE key control** (`KeyTransposeSelect`, ChartPanel toolbar): "Key A♭ · as written", "Key G (−1)" … — choosing a key
  TRANSPOSES. The old picker is "Written in …" in Chart settings and says it only renames. The ♯1 spelling (G♯ in G) was
  correct for a song in G; the bug was a rename presented as a key change. Edited chords are marked ✎, not "*".
- **Chart editor** (LeadSheetView, ✎ Edit): tap a chord or **+** on an empty beat → a full-width row: 16 px field (no iOS
  zoom), the chart's own chords + the key's chords (`diatonicChords`) one tap away, "all N copies", No chord, As read /
  Remove, and **Section starts at bar n** (Intro … Outro or typed; `applySectionOverrides`). A chord on an empty beat is a
  real chord (`insertChordOverrides`, before transpose — exports and the Pro handoff carry it). Chart settings: "Clear all
  chord edits" (Undo). `chordChartScore` gives four chords in a 4/4 bar beats 1–4 (two used to share beat 4).
- **Linking a scanned sheet** (`sheetChordsOnLink`, AudioImport): a chord chart links on **Sheet** by default (own pref
  `ttp:linkFollowChart`): the sheet's chords placed through the link's bars (played order, `link.transpose`) — the recording
  only gives WHEN. The recording is decoded with the sheet as a light hint (Recording weight) and a sheet chord is listed only
  where the recording CLEARLY plays another one: < 3/4 of the heard notes in the sheet chord (Fm7 under A♭6 = the same notes),
  over ≥ ½ the chord, heard at ≥ 0.5. Rows say "📄 your sheet" / "🎧 heard"; the panel says SHEET; "Chords early or late?
  ◀ beat ▶". A Guitar Pro / MusicXML link is unchanged (Balanced).
- **Sections** (`snapSectionsToChanges`): a detected section on a bar that only HOLDS the chord before moves to the nearest
  bar (≤ 2) where the harmony changes. **Measured and NOT shipped:** naming sections from repeated chord progressions (a phrase
  grid, then a DP over 2–8-bar phrases) — on this chart (5 bars of E♭7, 3 of A♭6) every scoring named "Interlude 1–4". Sections
  are set by bar in the editor instead.
- **ChartPanel `proFirst` / `proRef` / `composer`:** Scan's chart shows "Open in Chord Sheet Maker Pro →" first (FAMILY §3).
- **Link drift on held chords — FIXED the same day** (next section). It was found here: a take rendered from the chart
  linked on Sheet ran ahead from bar 13 (tempo read double, 245), so the rows listed after that were drift, not the music.
- FAMILY-DESIGN §5 row **K** (all three repos, byte-identical again — Pro's copy also gained the W5/W6 rows): one Key control.
- Codex on #206 (both real, fixed): a no-chord inside a bar is kept as a "—" event by `sheetChordsOnLink` (dropped, the linked
  chart filled the chord before it to the bar line); sections set on Scan's chart are held by ScanPanel (ChartPanel
  `sectionOverrides` / `setSectionOverrides`, controlled) and published with the chart, so they reach a recording link and Pro.
  Third: a chord added LAST in a bar now carries through the following bars that only hold (`held`) in `insertChordOverrides`,
  as `chordChartWithOverrides` already gave the link — the chart, the Pro handoff and a link agree.

## Link drift on held chords — fixed (2026-12-18)

Full write-up + held-out numbers: `docs/SCORE-AUDIO-LINK.md` (last section). Guards: `tests/score-link.mjs` (chart block).
- **Root cause:** with NO ♩ marking, `linkScoreToAudio` took the score's pace from page length ÷ recording length (assumes the
  recording plays the whole page). The owner's chart (53 bars) vs a 24-bar take → ♩257 → the beat grid snapped to ×½, and on
  that grid a double-speed path cost less than the right one wherever a chord held (5 bars of E♭7): bars 1–12 exact, 7.5 bars
  off by bar 24. With a ♩, or a take of the whole page, it was exact. **Any page that isn't its recording's length** (a clip,
  an intro, a repeat, an extra chorus) could hit it.
- **Fix 1 (no ♩ only):** candidate grids at every ratio a tracker reads a pulse at (1, ½, 2, 2:3, 3:2) next to the length
  guess, picked by **match − `SCORE_LINK.gridOffWeight` (0.3) × off-diagonal share** of the path — total cost is biased by grid
  density (a coarse grid stretched a short page over a long take). Trials now report `segs`, `off`, `matchedSec`, `bpm`.
  `opts.ratioCandidates:false` = the old grids, `opts.paceBy:"cost"` = the old pick (tests). With a ♩ marking nothing changed.
  A candidate grid past the DTW cap (`maxCells`) is skipped, not fatal — the ×½ grid has twice the segments, and it used to
  refuse links the other grids could make (Codex on #207); the size sentence comes only when no grid fits.
- **Fix 2:** `_linkEvenHolds` — quarters strictly inside a hold (score columns ≥ `holdSim` 0.98 alike, or a rest) are spaced
  evenly in time between the changes on either side, after the fine pass, before the tracked-beat snap (`evenHolds:false` off).
- **Held-out test** (one read): no-♩ pages 0.6× / 1.5× / 2× their recording — median bar error 7.1 / 4.7 / 9.5 s → 0.13 / 0.10 /
  0.12 s, root 71.8 / 75.4 / 71.8 → 77.0 / 80.4 / 76.7; same-length page 104 → 73 ms; with a ♩: unchanged within ±0.3.
  Owner's chart: every bar within 0.03 bar, 1 review row (the real one) instead of 11; real app ♩≈120, match 94 %.
- **Bench:** `scorelink.mjs` trimmed charts to the recording, so the length guess was always right — never reproduced this.
  New `chartPage<F>NoTempo` variants (`--pages`), first-pass scoring of page bars, `--alignDiag` / `--trialDump` / `--barDump`.
- **Do not re-derive:** spacing held quarters along the tracked beats (worse, 266 vs 243 ms — no attacks inside a hold); a dearer
  lead skip to prefer the first of two equal passages (fixes one song, costs elsewhere — open item); total cost OR match alone
  as the no-♩ pick (85 / 110 of 128 right vs 116).
- **Open:** a page with the same progression twice can link to the second copy; held bars stay ~4× worse than chord changes.
- **Also fixed (found by the real-app check):** after a Sheet link every chord arrived `reviewed` and the Audio panel counted
  them as the user's chord edits, so Chords follow and the ◀ beat ▶ nudge were held behind "re-reading removes your N chord
  edits" (none made — Balanced never applied). Sheet events now carry `sheetSymbol`; `chordEdits` counts a sheet chord only
  when a review pick changed it. `bench/scanlink-e2e.mjs` updated to Sheet mode (it still expected "score bars" from before
  #206) + a nudge step: 12/12.


## Link at ♩≈40 left the page's first bars empty — fixed (2026-12-19)

Owner's report: after linking a recording to a scanned sheet the chart started around bar 22. Reproduced with the owner's
PDF + Brenda Lee's record: with no ♩ the link's grid pick (match − 0.3 × off-diagonal) chose a ×2 tracker grid on which the
DTW stretched bars 23–43 over the whole song at ♩≈41 (0.663 vs 0.661 for the right path at ♩≈127), so bars 1–22 fell before
0:00. Fix: a soft pace prior on that pick (`SCORE_LINK.paceRange` [60, 200], `paceWeight` 0.1 per octave outside;
`opts.pacePrior: false` = old). Trials now report `scoreCov` / `audioCov`. Dev bench (`scorelink.mjs`, all chart variants):
identical. Guard: `tests/score-link.mjs` replays the real link from `tests/fixtures/link-rockin-features.json` (chord names +
NNLS chroma/beats, no audio; `scripts/link_features_fixture.mjs`). Write-up: `docs/SCORE-AUDIO-LINK.md` (last section).

## Scan: Real Pop Book batch 2 test set + cursive "sus" layout fix (2026-12-19)

102 more Real Pop Book Vol. 1 pages (iOS print, images only, no chord text). Song-disjoint split (i%5==1 test,
i%5==3 validation); `scripts/chord-ocr/truth/real-pop-vol1-batch2-test.json` = 20 test pages, 569 chords, checked by
hand. `_ocrChordRow` dropped every MoiraChd chord whose "sus"/"maj" is one cursive stroke (`Bsus4`, `A7sus4`,
`Emaj7`) as a tuplet bracket; now only a long stroke reaching the box's edge counts as one. Hand reader on those test
pages 81.9 → **90.2 %** right (test (seen): the bug was found there); on unseen validation pages the fix adds 24
reads, 23 right, 0 lost; rendered pages identical. Guard: `tests/chord-ocr.mjs` (cursive-stroke chord kept, bracket
still dropped; fails on the old engine). Write-up: docs/OMR-PLAN.md "Real Pop Book, second batch".

### Batch 2 labelled; hand-reader retrain fails the gate, not shipped (2026-12-19)
`truth/real-pop-vol1-batch2-crops.json` = 3,090 train/validation boxes of batch 2, checked by eye (label as drawn,
"" = not a chord); `scripts/chord-ocr/export_boxes.mjs` re-cuts them byte for byte (or drafts new pages). A fine-tune
of the hand reader on them + the Berklee dev crops: batch-2 test 90.2 / 90.6 → 91.9 / 96.1 % right / precision (seen),
held-out fonts 95.5 → 96.5 %, but Berklee test (read once) 87.6 → 86.8 % and Auto precision on Schoolbell-rendered
pages −0.8. Not shipped; the shipped readers are unchanged. Next lever: label Berklee-style hand-copied pages
(the owner sent book pp. 120–141 and 172–485). Numbers: docs/OCR-TRAINING-HANDOFF.md "Batch 2 labelled".

### Berklee pages labelled; hand-reader run 2 (2026-12-19)
`truth/berklee-real-book-pp120-141-crops.json` + `pp172-245-crops.json` = 3,830 hand-checked boxes (63 songs) from the
owner's Berklee Real Book prints. A retrain with them + batch 2 + the Berklee dev crops: Berklee test (read once)
87.6 / 87.8 → 87.9 / 89.9 % right / precision, held-out fonts 95.5 → 96.1 %, batch-2 test (seen) 90.2 → 92.3 %, but Auto on
the rendered Kalam test pages P −0.5. Not shipped yet (owner's call). Numbers: docs/OCR-TRAINING-HANDOFF.md "Berklee pages labelled".

### All Berklee pages labelled; hand reader retrained (2026-12-21)
`truth/berklee-real-book-pp246-485-crops.json` (8,503 hand-checked boxes, book pp. 246-485) completes the owner's Berklee PDFs:
12,333 labelled boxes in all. `chord-ocr-hand.onnx` retrained on them (SHA-256 `5850395a…178b`): Berklee test (read once)
87.6 / 87.8 → 88.4 / 88.4 % right / precision, held-out fonts 95.5 → 96.1 %, rendered Auto pages unchanged or better except
one chord of recall on the Kalam test pages. Numbers: docs/OCR-TRAINING-HANDOFF.md "All Berklee pages labelled".


### Real Pop Book batches 3 and 4 labelled (2026-12-21)
`truth/real-pop-vol1-batch3-crops.json` + `batch4-crops.json` = 7,967 hand-checked boxes from two more of the owner's Real Pop
prints (123 songs, none in batch 2; validation = song i%5==3, no test songs). The shipped hand reader already reads 99.5 % of
the kept chord boxes as labelled, so a retrain on them can add only a little on this book. Not retrained yet.
Numbers: docs/OCR-TRAINING-HANDOFF.md "Real Pop Book batches 3 and 4 labelled".

## Real recordings bench, Django Fakebook, two Scan fixes (2026-12-24)

From the owner's private Drive / Dropbox (band recordings, band charts, fake books). **Never commit the audio, PDFs, pages,
crops, caches or links to them** — names and scores only.
- **`tests/bench/realpairs.mjs` + `realpairs.json`:** the chord decoder on real records. Truth = the band chart's PDF chords
  placed by the score link; 51 of 57 pairs pass a gate fixed in advance; split by song. Test (read once, Pro names):
  root **60.7** · majmin **48.8** · sevenths **33.1** · pcs 31.5 · bass 61.3 · seg 60.7 (v1 57.2 / 33.9 / 22.6 / 19.8 / 52.6 /
  62.5; chance 8.2 / 2.7 / 1.0; majority 8.9 / 5.1 / 5.1). Synthetic bench: 73.7 / 75.6 / 69.1 — quote both. Nothing
  tuned there; the next section did. Full table + limits: `docs/SYNHARMONICS-V2.md` §10.
- **Scan layout (`_ocrChordRow`):** big lettering over a small staff is kept (letter height limit 5.2 spaces when the
  staff's median letter is ≥ 2.8, else 4), and a big "D"/"G" foot is no longer a tuplet bracket (line ≥ 0.7 × box height).
  Django Fakebook test pages (exact truth, read once): chord right printed 53.7 → **82.4 %**, hand 58.8 → **85.9 %**.
  **Do not** raise the height limit on every page: it moved chords in ordinary scanned books. No reader was retrained.
- **PDF text (`_pdfJazzSplitFonts`):** Finale charts whose jazz font was embedded as two fonts now read from their text;
  7 of 87 band charts newly read, 80 unchanged. Qualities may arrive in pieces, even from a third font ("7(" · ♯ · "9" · ")"). A B / E root never takes a note's sharp; jazz chords skip
  `_pdfRepairChordWords`.
- `scripts/chord-ocr/inkpen_truth.py` + `bench_boxes.mjs`: exact labels from a born-digital fake book (7,992 chords).
- Tests: `tests/pdf-text.mjs` (split font), `tests/chord-ocr.mjs` (big letters); each rule mutation-checked.
- Open: rendered-corpus + Berklee / Real Pop re-run with the new layout, then a retrain (needs those page PDFs again).

## Full records decode differently from isolated instruments (2026-12-24)

Write-up + everything tried: `docs/SYNHARMONICS-V2.md` §11. `analyzeAudioChordsV2` applies `FULL_RECORD.decode` (change price 0.5, repetition
smoothing, a pass leaning on the song's own chords, temperature 0.1) when `isFullRecord(frames)`: ≥ 90 s and ≥ 0.3 of the energy
below B2. Real recordings, held-out songs: root 60.7 → **66.6**, majmin 48.8 → **56.8**, sevenths 33.1 → **37.4**, seg 60.7 → 67.8.
- **Keep it gated:** the same settings cost rendered isolated stems 3–6 points. Stems, clips < 90 s, linked-score decodes and an explicit
  `changePenalty` are byte-identical to before (tested). `fullRecord: true|false` overrides.
- Any new full-record setting: tune with `tests/bench/realsweep.mjs` (dev only; shows calibration too), then one `realpairs.mjs` test read,
  labelled seen.
- UI: "Read as a full record" note in the Audio panel (points at the split's Full band chart). Tests: `tests/chord-reading.mjs`.
- **Split records (§12, 2026-12-25):** stems INSTEAD of the mix gain nothing on real records (guitar / keys alone is worse). `chartsFromStems` on a
  split ≥ 90 s with bass and vocals or drums uses the full-record settings, and the **Full band** chart blends mix + stems (`_blendFrames`). Dev:
  root 57.4 → 67.2, majmin 51.7 → 62.6, sevenths 36.3 → 50.5. **Held-out (read once): 56.6 / 48.4 / 28.8 → 67.6 / 58.2 / 35.7, i.e. level with the unsplit record
  (66.6 / 56.8 / 37.4)** — the dev gain in sevenths did not hold; don't recommend splitting for better chords.

## Hand-copied chord reader retrained on whole books (2026-12-25)

`chord-ocr-hand.onnx` (SHA-256 `bf03c7f1…51e7`) trained on Berklee boxes + Real Pop Book Vol. II + Django Fakebook text-layer labels. Test pages, chord right:
Berklee 87.6 → **90.9**, Django 85.9 → **91.3**, Pop Vol. II 96.4 → 96.9 %; printed pages unchanged; rendered Kalam Auto precision 96.8 → 96.4. The
printed reader is unchanged. `pop_truth.py` now decodes 98.6 % of the Hal Leonard hand-copied chord fonts. Details, page offsets and
traps: `docs/OCR-TRAINING-HANDOFF.md` (last section). Books stay out of the repo.

### Printed chord reader retrained; chart PDFs keep a slash bass's accidental (2026-12-25)

`chord-ocr.onnx` (SHA-256 `0b1c881f…523b`), Scan's default, trained on real boxes for the first time, printed books included. Test pages, chord right:
printed books 94.2 → **97.3 %**, Real Pop Vol. II 74 → 96, Django 82 → 92, Berklee 53 → 89. Auto slips on Berklee only (90.9 → 89.0: it now trusts the
printed reader there). **Gate for this reader:** `scripts/chord-ocr/bench_labels.mjs` on `truth/printed-books-crops.json` must not drop. Keep printed crops
in any retrain, and lone numbers out (bar numbers are read by the same net). Details: `docs/OCR-TRAINING-HANDOFF.md` (last section).
Also: a Finale slash chord printed as one item ("d/f" + ♯) read as `D/F`, now `D/F#`; the Scan grammar reads `Asus7`, `Bb+7(#9)`, `Cm(Maj7)`, `AMAJ7`.

## Splitter compared with Guitar-Piano-Audio-Stem-Extract (2026-12-25)

Read `docs/STEM-SPLITTER-COMPARISON-2026-12-25.md` before touching the splitter; bench `tests/bench/stemcompare/`.
- **Keep SCNet.** It beats htdemucs_6s on drums, bass and the guitar + keys group. The other app's edge is separate guitar / piano stems,
  disk-saved resumable runs and the cleanup engine. **htdemucs weights stay out of TTP**: their author says they are not MIT, "only for
  scientific purposes" (demucs#327); the "MIT" label in the other repo's registry is wrong.
- **Guitar → Tab note F1** on a band mix: TTP "other" 57.6 → htdemucs guitar 80.7 (perfect stem 86.9); on dense Slakh songs it is
  WORSE (36.1 → 24.7: clean electric guitars land in "other" / "piano"). Use a guitar stem only when it holds most of the group's energy.
- Splitting does not improve chords (again). Light cleanup before reading: hum 56.8 → 66.8 majmin, other damage +1–2; mastering adds nothing.
- Spleeter 5 stems (piano, licence looks clean): 8–10× faster, no gain in tab notes. Don't re-derive.
- Same origin = shared OPFS: the other app's stems (`device-run/*.wav`) can be opened here without a copy. Plan steps 1–5 in the doc.

## Guitar → Tab from a separated track + the Stem Splitter app's tracks (2026-12-25)

Steps 1 and 2 of that plan (owner's go-ahead 2026-12-25). Step 3 is built ("Clean up", below); step 4 too ("Splits that survive", below).
- **`GuitarTabPanel`** (TabDecoderPro.tsx) = the ONE tab chart: tuning, capo, techniques, linked score, Check by ear. Used by the Audio panel
  (loaded file) and `StemsPanel` (a track). It renders outside the stems' charts block so a re-chart can't drop its edits; `hidden` keeps its state.
- **Which track:** `guitarTabSource(stems)` (engine, pure): the guitar track alone when it holds ≥ 55 % of guitar + piano + other energy, else that
  whole group; no guitar track → "other". The player can pick any track. Cut-off fixed before 21 unseen clips (`bench/stemcompare/source.mjs`), note F1: band mix
  TTP "other" 57.1 → rule 81.5 (perfect 86.6); dense Slakh 38.6 → 34.1 (guitar track alone 30.2). 18 of 21 picks right or within 3 points; the misses go both
  ways, so **don't move the cut-off**.
- **`app-stems.js`** reads the other app's finished split from OPFS `device-run/` (read-only; a phone gets one 16-bit buffer per track).
  `?import=stems` opens it and sets `ttp:appStems`, which shows the "Open Stem Splitter tracks" button on THAT device only. **Keep it unadvertised**
  until the owner settles the htdemucs licence label / hosting (they said they will change the licence there themselves).
  "Can't read right now" is `busy`, never "nothing stored". iOS: a Home Screen app has its own storage — both in Safari. Not device-tested yet.
- Another song's tracks (`tracks.songName` ≠ the loaded file) never use the linked score or refine its lyrics (`otherSong`).
- Tests: `tests/stem-tab.mjs`, `tests/app-stems.mjs` (in `npm test`; with the other repo beside this one its own encoder writes the test file).
  Browser: `bench/stemtab-e2e.mjs`, `bench/appstems-e2e.mjs`, and `bench/appstems-real-e2e.mjs` (both real apps on one origin, a real split → tab).
  `bench/deployed-e2e.mjs` repaired (its menu clicks predated the four places).
- **`tab-view.js` draws one score at a time** (`createTexQueue`): alphaTab matches a finished drawing's bar positions to the score held THEN, so a shorter tab
  loaded mid-drawing threw "undefined (reading 'voices')". A new tab waits for `postRenderFinished`; only the newest waits.

## Clean up — hum, noise and damage removed before reading (2026-12-25)

Step 3 of the splitter plan (owner's go-ahead 2026-12-25). Tables, method, limits: **`docs/CLEAN-UP.md`**. Audio panel only.
- **`clean-core.js`** (pure) decides what is found, offered and fixed; `clean-worker.js` / `clean-audio.js` (`window.TTP_CLEAN`) run it; the engine is the Stem
  Splitter app's, vendored in `vendor/stemsplit-enhance-<id>/`. **Never edit the vendored files**: change them there, commit, run `node scripts/vendor_enhance.mjs`.
- **Offered by itself only for faults that cost accuracy** (hum or steady noise within 15 dB of the music, cancelling channels); never cleaned without a tap. 0 false
  offers on 81 unseen clean recordings. Held-out reading: hum 6 dB under, chords 45.6 → 62.0 majmin; loud room noise, guitar notes 75.2 → 81.8; clean ones unchanged.
- **`steadyNoise` works without quiet gaps** (percentiles over time per frequency). Two conditions, both needed: spread ≤ 6 dB (music moves) AND roughness ≤ 5 dB
  below 400 Hz (a held organ chord or pad is steady too, but peaky). Don't drop either; don't raise the noise estimate back to P20 (it eats music).
- **The cleaned AudioBuffer replaces `ref.current.audioBuf`** through `installBuffer`, so every reader and player uses it; the original waits in `ref.current.before`
  (dropped on a phone when a split starts, decoded again from `ref.current.file`). A finished cleanup calls `rereadRef`: with chord edits on the chart it asks first.
- **Decoded audio is always one or two channels** (`foldToStereo` inside `decodeAudioBytes`, the only decoder). **A slow reader must check `whileLoaded()`** before it writes a
  result, and nothing may swap the recording while `reading` is true (Codex, PR #219).
- Test signals must not be perfectly periodic (a repeating pattern is a comb of exact lines, 50 / 60 Hz among them).
- Memory: a 4-minute song peaks at 723 MB while cleaning, under its own first reading (775; dev page, headless Chromium). No real phone and no real hummy home recording tested yet.
- Tests: `tests/clean-audio.mjs` (in `npm test`), `bench/cleanup-e2e.mjs`, `bench/cleanup/`. `loadEngine` in the benches now writes its copy atomically (parallel runs read half files).

## Splits that survive a locked phone or a closed tab (2026-12-25)

Step 4 of the splitter plan (owner's go-ahead 2026-12-25). Read `docs/SPLITS-SURVIVE.md` before touching the splitter's blocks, worker or panel.
- **`split-store.js`** (pure rules, storage injected) keeps a running split in OPFS `ttp-split/`: the song, then per finished block (30 s low-memory / 60 s) the float overlap
  FIRST, then the tracks. A resumed split is **bit for bit** the uninterrupted one. The other app's `device-run/` is on the same origin: never write there.
- **The worker writes, the page only reads** (Safari < 26). No song or tracks in the worker's memory while saving; the page loads the tracks after the worker has ended. Not possible to save
  (Private Browsing, no room) → in memory as before; a save that fails half-way never ends a split.
- **"Can't be read" is `busy`, never "nothing saved".** One split at a time across tabs (Web Lock `ttp-split`); another tab's lock and its `ttp:stems:inflight` mark are left alone.
- **The job outlives the panel** (`stem-model.js` `_job`, `TTP_SPLIT.attach`; `_splitWatch` = wake lock + mark, module level). `follow` handles its end; it charts through `latest.current` (current settings).
- Anything that changes the stems' samples goes into `recipeFor` (stem-model-core.js); a saved split with another recipe starts over from the saved song.
- Tests: `tests/split-{survive,resume,glue}.mjs` (kill after every write; `mock-opfs.mjs`), `bench/splitsurvive-e2e.mjs` (a really crashed tab; `--real 1`), a real split in `bench/deployed-e2e.mjs`.
  **Not tested on a real iPhone / iPad yet.**

## A trained chord model reads along (2026-12-25)

Read `docs/SYNHARMONICS-V2.md` §13 before touching chord reading from audio. Held-out real records: root 66.6 → **71.5**, majmin 56.8 → **67.7**, sevenths 37.4 → **50.3** (21 songs better, 1 worse; the
same gain without the songs it may have trained on; Full band chart of a split 67.6 / 58.2 → 72.2 / 68.4).
- **`models/chord-net/chord-net.onnx`** (Jiang et al. ISMIR 2019, MIT, 1.9 MB; `scripts/chord_net_export.py`) → `chord-net.js` → `chord-net-worker.js` → `chord-net-core.js` (the drum model's rails) →
  `window.TTP_CHORD_MODEL(pcm, sr)` = `{ dt, dim, logp }` → `analyzeAudioChords({ chordModel })`. It is EVIDENCE added to ours per beat (`CHORD_MODEL.weight` 0.03), never a replacement: beats, HMM, vocabulary,
  key, review list and exports stay the engine's. No `chordModel` → byte-identical to before.
- Engine: `chordNetCqt` (= librosa `hybrid_cqt`, fixture `tests/fixtures/chord-net-cqt.json`), `chordNetWindows` (23 s + 2 s context), `chordNetTuning`, `chordModelLogp`, `_chordModelScore`. A new chord quality needs a row in `CHORD_MODEL.suffix` (the
  test fails without it).
- UI: 🎯 Chord model switch (`ttp:chordModel`, default on; Audio panel + stems). Kept per recording (`ref.current.chordModel.src === ds`, `heardBy`), so re-reads don't listen again. Skipped or failed → the built-in reading, and it says so.
  In `chartsFromStems` only the Full band chart takes it. A linked score: next section.
- Measured and not kept (§13): five-fold average, transposed averaging, BTC, other weights. Where our reading and the model agree, the band's chart agrees 82 % of the time: much of the rest is the chart or its placement. Don't tune on the sevenths column (two songs swing it ±4).
- Legacy `.pt` / `.sdict` pickles: read them as data (the export script's `Reader`), never `torch.load(weights_only=False)`.
- Tests: `tests/chord-net.mjs` (in `npm test`), `bench/chordmodel-e2e.mjs`, `bench/realpairs.mjs --variants chart,net,split,splitNet [--without "Song,…"]`, `bench/realsweep.mjs` sets with `"net":"<name>"`. **Not tested on a real iPhone.**

### … and with a linked score (2026-12-25)

Read `docs/SCORE-AUDIO-LINK.md` (last section) before touching `analyzeAudioWithScore`. Held-out real records against sheets with 22 % wrong chords: Balanced majmin 67.5 → **73.2** (a right sheet 89.8 → **93.2**);
Scan's Sheet mode lists **48 %** of the wrong-chord time (25 before), 91 % of its rows real mistakes.
- Three rules: a linked whole record uses the full-record settings (`isFullRecord`); **a chord change is cheap where the score changes chord** (`_scoreChangePrices`, `opts.changePrices`; a flat dear price ironed out
  dense Guitar Pro scores, Peg 92 → 87); the sheet weighs ×2 while the model listens (`SCORE_LINK.withModel`, no cap: Score must be able to outvote it). No model + a clip or stem → byte-identical to before.
- UI: `run` listens BEFORE it links; the 🎯 switch shows on linked charts; `fullRecord && !r.link` keeps the "Read as a full record" note off them.
- Bench `bench/reallink.mjs` (private folder): never link the undamaged chart and call it accuracy — it is the truth. Tune on dev with both `--kind`s AND the `--wrong 0` row, and check `link-real.mjs --net 1` on a dense GP score.
- Tests: `tests/chord-net.mjs` "with a linked score" (6 deliberate breakages caught), `bench/link-e2e.mjs`, `bench/scanlink-e2e.mjs`.

## Dead code out, duplicate song files stay (2026-12-28)

- Removed from the engine: `_CHORD_RE`, `midiToAbc` (with its two tables), `CHORD_SUFFIX_ALIASES`, `_vcClean`, `_vcBuild`, `voicingSignature`.
  `TabDecoderPro.tsx` imports only what it uses.
- **Don't delete the 14 duplicate Guitar Pro files in the root.** `bench/fingering.mjs` and `bench/tuning.mjs` split songs by file ORDER
  (`songSplits`): without them 15 of 64 files change side, 8 of them from dev to test, and `FINGER_PRIOR` would be scored on songs it was mined
  from. They are not deployed. Remove them only together with a new split, a re-mined prior and new numbers.
- CI runs on pull requests; `pages.yml` tests again before it deploys main (not both).

## ↩ Save to Band Maverick Pro (2026-12-28, contract `blhq:inbox:v1`)

Share → **Save to Band Maverick Pro** (second row, `docs/FAMILY-DESIGN.md` §3) puts the chart on screen into the family's shared inbox;
Band Maverick Pro asks which song it belongs to and Stage Mode shows it. Contract: `chord-sheet-maker/docs/HANDOFF-CONTRACT.md`.
- **`vendor/family-contract.js` + `vendor/family-inbox.js` are generated in chord-sheet-maker** (`node scripts/build-family-contract.mjs`):
  copy them and `src/family/fixtures/*.json` → `tests/fixtures/family-contract/`, never edit them. `index.html` loads them deferred, in
  that order, before the app; `pages.yml` ships them.
- **Engine `hubChart(score, opts)`** (pure): song details + the CSMPN (opens in Pro to edit) + the chord grid as SVG (`role: "stage"`, 600 units
  wide so chords are ≥ 12 px on an iPhone). File names carry the part ("Peg - Bass.csmpn", and its number when two parts share a name): the hub
  treats the same app + song + names as a newer copy. `scoreToGridSVG` now shrinks type when a bar's chords would run into each other (single chords unchanged).
- **Which song:** a file arriving by `ttp:decode:v1` may carry `hub`. `hubTie {hub, name}` ties it to that FILE name; `HubContext.hubFor(name)`
  answers only for it, `ChartPanel from={file}` asks (the whole file name, ending included). Saved in the session / project meta (`meta.hub`), so
  it survives a reload; it rides along to Pro, Chord Sheet Maker and a linked recording. **Every way a player picks a file must call `untieFile(name)`**
  (`hubTieAfterPick`): iPhone photos are often all called "image.jpg", so the same name is not the same file. A restored session hands its meta to the
  Library record it makes (`rememberProject({ meta })`): the meta effect only writes on the next change.
- Tests: `tests/hub-save.mjs` (in `npm test`), `bench/hubtie-e2e.mjs` (real app, 10 s: a scanned page and a score keep their song, also from the Library;
  a later file with the same name doesn't). Round trip song → here → Save → sheet → Stage Mode: Band Maverick Pro `tools/ui-audit/hub-e2e.js`.

## Two addresses: bandmaverickpro.com and GitHub's own (2026-12-29)

The family gets its own site from the `bandmaverickpro.com` repo (a home page + `/app/` Band Maverick Pro, `/tabs/` Tab Translator Pro,
`/write/` Chord Sheet Maker, `/charts/` Chord Sheet Maker Pro). The github.io addresses keep working. One build runs at both: contract 1.2.0
`FamilyContract.channelUrl(channel, location.origin)` picks the path from the host. **Never write another app's path by hand**, and never
give an app's repo its own domain or `CNAME`. Browser storage is separate per address.
Here the UI helper is `familyUrl(channel)`; `tests/edit-handoff.mjs` fails on a hand-written path.

## Suite look (2026-12-29)

From the owner's design fix list (checklist: `bandmaverickpro.com/docs/DESIGN-FIX-LIST-2026-12-29.md`; rules: `docs/FAMILY-DESIGN.md` §2, §4, row S).
- **`family-brand.css`**: the same bytes in all three chart apps, SHA-256 pinned in FAMILY-DESIGN.md (`tests/ui-polish.mjs` checks it). Orange `#ff6f1a`,
  app name (`.bmp-title`, `.bmp-pro`), the bar (`.bmp-nav`: looks there, position here). Change it in all three together.
- **No emoji in the UI**: `<Ico n="…" />` from `ICON_PATHS` (same paths as Pro's `icons.js`). A test fails on an emoji. ♩ ♭ ♯ ✓ are text and stay.
- **One name: Tab Translator Pro** ("Tab Decoder" is gone from the UI). About (page foot) lists the suite; the engine text is folded inside it.
- **Colour jobs:** orange = main action / selected, cyan = links and information, green = on / done, amber = unsure, red = error. Chord names use
  `C.chord`. `primary(C)` = the one filled button on a screen. Radii: 16 panels, 12 controls, pills for chips.
- Open: Manual and Lyrics sit under "More ways in" (two tablists now).

## Score PDFs: fixes found by Chord Sheet Maker Pro (2026-12-31)

Pro now imports Ultimate Guitar PDFs through this engine (`pdfPageVectors` + `pdfChordPages`), so a change to the reader reaches both apps
at Pro's next re-vendor. Its test (`tests/scorePdf.test.mjs` there) runs 15 real files: run it before changing the reader.
- TAB-only pages take their scale from the TAB lines; before, sharps were lost (G#m7 read as Gm7).
- `pdfChordFromText` = the grammar + spellings only UG's text layer prints. Never move those into the shared grammar.
- "X" is a dead note, not a section; the tempo is the first mark in time. Details: `docs/UG-PRO-PDF-CALIBRATION.md` (last section).
