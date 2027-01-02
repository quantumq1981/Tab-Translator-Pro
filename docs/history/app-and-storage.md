# App shell, loading, saving and the audits

> Moved word for word out of `CLAUDE.md` on 2027-01-02. It records what was true when each section was written;
> where it differs from `CLAUDE.md` or the code, those win. File paths are from the top of the repo.

# CLAUDE.md — Tab Decoder · TabTranslator Pro

Handoff notes for Claude Code. Read this before touching the engine. The rules
below are **invariants** — they were each arrived at by catching a real bug or
validating against a real file. Treat them as load-bearing; do not “simplify”
them away without re-running the validation described at the bottom.

---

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

## FAMILY-DESIGN: W4 Library row (2026-12-12)

Chord Sheet Maker shipped its **Library** place (W4: every piece of Write work is a song that saves itself, setlists
with Play set, Back up / Restore; opened files don't join). `docs/FAMILY-DESIGN.md` §5 gained the W4 row and §1's
Library line now says Chord Sheet Maker has Backup too — the same file in all three repos. No behaviour change here.

## FAMILY-DESIGN: W5 / W6 rows (2026-12-14)

Chord Sheet Maker shipped W5 (Type chords, Ask) and W6 (live mic, recorded audio → tab) on 2026-12-13 and added their
rows to `docs/FAMILY-DESIGN.md` §5; this repo's copy now matches it byte for byte again (Pro's copy still needs the same
two rows — that repo isn't attached to this session). No behaviour change here.

## Dead code out, duplicate song files stay (2026-12-28)

- Removed from the engine: `_CHORD_RE`, `midiToAbc` (with its two tables), `CHORD_SUFFIX_ALIASES`, `_vcClean`, `_vcBuild`, `voicingSignature`.
  `TabDecoderPro.tsx` imports only what it uses.
- **Don't delete the 14 duplicate Guitar Pro files in the root.** `bench/fingering.mjs` and `bench/tuning.mjs` split songs by file ORDER
  (`songSplits`): without them 15 of 64 files change side, 8 of them from dev to test, and `FINGER_PRIOR` would be scored on songs it was mined
  from. They are not deployed. Remove them only together with a new split, a re-mined prior and new numbers.
- CI runs on pull requests; `pages.yml` tests again before it deploys main (not both).
