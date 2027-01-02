# CLAUDE.md: Tab Translator Pro

Last updated: 2027-01-02 (split: what you need every session is here, the detail is in [`docs/history/`](docs/history/README.md)).

Reads tabs, PDFs, Guitar Pro, Power Tab, MusicXML, MIDI, scanned pages and recordings into chord charts and tab. A static web app: no server, iPhone and iPad
Safari first. Live at `https://bandmaverickpro.com/tabs/` and `https://quantumq1981.github.io/Tab-Translator-Pro/`.

## Commands

```bash
cd tests && npm ci && npm test       # the whole suite (33 scripts, one after another)
node tests/chord-ocr.mjs             # or one script; each runs on its own after npm ci
node scripts/build_app.mjs <copy of the site> <stamp>    # what the deploy runs: compiles engine.tsx and TabDecoderPro.tsx
node .claude/skills/ttp-export-and-session-guard/scripts/guard.mjs    # before merging a change to exports, sections, meters or playback
node <chord-sheet-maker-pro>/.claude/skills/ttp-csmp-contract/scripts/contract.mjs --ttp . --csm <chord-sheet-maker>    # across the apps
```

Benches are in `tests/bench/` (`README.md` there). Pull requests run the tests; a merge to `main` tests again and publishes (`.github/workflows/pages.yml`).

## The parts

| Where | What |
|---|---|
| `engine.tsx` | The recognition engine: every parser, decoder and exporter. Plain JavaScript: no React, no DOM, no browser storage, no TypeScript syntax or JSX |
| `TabDecoderPro.tsx` | The React interface |
| `engine.txt`, `TabDecoderPro.txt` | Exact copies of the two above. Update them in the same commit: tests compare them |
| `session-store.js`, `split-store.js` | Saving files, sessions and running splits on the device |
| `*-model.js` → `*-worker.js` → `*-core.js` | One trio per model: loader, worker, the work itself. Weights are in `models/` |
| `vendor/` | Fixed copies of libraries and the generated family files. Never edit them here |
| `data/chords.json` | Chord shapes, built by `scripts/build_chords_json.mjs` |
| `tests/`, `tests/bench/` | Tests and accuracy benches |
| Song files in the root | Test material. 32 scripts name them, and benches split songs by **file order**: don't move, rename or delete one, duplicates included |

The live page is compiled once at deploy time. Served as is, `index.html` compiles the sources in the browser (slow, for development).

## Where the detail is

Code comments and docs name sections of this file ("Phone memory", "Vocal score v2"). Those not below are in `docs/history/` under the same headings;
[its index](docs/history/README.md) lists them all. **Read the file for an area before you change it:** they hold the measurements, and many say "do not re-derive".

| File | Read it before changing |
|---|---|
| [`app-and-storage.md`](docs/history/app-and-storage.md) | `index.html`, `TabDecoderPro.tsx` navigation and panels, `session-store.js`, workers, the library, load time |
| [`file-importers.md`](docs/history/file-importers.md) | Any parser in `engine.tsx` (Paths A, C to G), zip and MIDI import, Muscriptor files |
| [`charts-and-exports.md`](docs/history/charts-and-exports.md) | ChartPanel, Simplify, Arrange, CSMPN, ABC, AlphaTex, chord diagrams, hand-offs, Save to Band Maverick Pro |
| [`chords-from-audio.md`](docs/history/chords-from-audio.md) | Chord decoding, chord names (Pro, Basic, Full, Lite), key detection, the trained chord model, real-record settings |
| [`stems-cleanup-and-memory.md`](docs/history/stems-cleanup-and-memory.md) | The splitter, its worker and saved blocks, Clean up, ONNX Runtime versions, anything that uses a lot of memory on a phone |
| [`voices-lyrics-and-structure.md`](docs/history/voices-lyrics-and-structure.md) | Voices (ML), vocal scores, lyrics import and timing, section detection, the tuner, ▶ Play's sound |
| [`guitar-to-tab.md`](docs/history/guitar-to-tab.md) | `guitar-model*.js`, fingering, techniques, tunings and capo |
| [`beats-and-drums.md`](docs/history/beats-and-drums.md) | `beat-model*.js`, `drum-model*.js`, tempo maps, All parts, the Muscriptor decisions |
| [`score-and-recording.md`](docs/history/score-and-recording.md) | `linkScoreToAudio` and everything that uses a linked score, chord sheet or its lyrics |
| [`scan-and-score-pdfs.md`](docs/history/scan-and-score-pdfs.md) | `chord-ocr*.js`, the PDF text layer, training the chord readers, the Scan panel |
| [`validation.md`](docs/history/validation.md) | You want to know which test guards a behaviour |

**When you finish something:** put the dated note in the matching `docs/history/` file (and its heading in the index). Add to this file only a command, a rule or an open item.

Full write-ups: `docs/SYNHARMONICS-V2.md` (chords), `docs/SCORE-AUDIO-LINK.md`, `docs/OMR-PLAN.md` and `docs/OCR-TRAINING-HANDOFF.md` (Scan), `docs/UG-PRO-PDF-CALIBRATION.md`,
`docs/DRUM-TRANSCRIPTION.md`, `docs/AUDIO-TO-TAB-PLAN.md`, `docs/CLEAN-UP.md`, `docs/SPLITS-SURVIVE.md`. Before UI work: `docs/FAMILY-DESIGN.md`.

## Rules

**Publishing**
- A new file the page loads needs a line in `pages.yml`, or it is missing on the live site.
- No outside host while the app starts. Models load on first use, from this site where possible, and are checked by SHA-256.

**Engine**
- Written chords are kept as written; only recognised chords are renamed. Without options every parser's output stays byte-identical to the pinned tests.
- Chord names are read and written by the shared grammar only. It changes here first, then is copied to the other two repos.
- Never move, guess or drop a note in silence: count it and tell the player.

**Workers, memory and iPhone**
- If a worker fails, report it. Never run the same work again on the page; the page runs it only when no worker can be built.
- ONNX Runtime stays at 1.23.2 (plain WASM, one thread) and never uses WebGPU on Safari: later builds fail there. Keep `capWasmMemory`.
- End a model's worker when its job is done; its memory never shrinks. On a phone the whole tab dies, not just the job.
- A new player of sound uses `openPlaybackContext()` or `claimPlaybackSession()`, or the silent switch mutes it. Microphone and decode contexts stay raw.

**Saving**
- Bytes first, then the details that describe them. "Can't be read right now" is `busy`, never "nothing saved".
- Another app's folders on this address (`device-run/`) are read only.
- Every way a player picks a file calls `untieFile(name)`, so a new file never inherits another song.

**Accuracy work**
- Tune on dev songs, read the test songs once, show chance and majority rows (`.claude/skills/music-eval/`). Say when a number was seen before.
- Never commit the owner's recordings, books, pages or crops. Names and scores only.
- No model or data with a non-commercial licence, not even to train from. The htdemucs weights and the ADTOF drum model stay out.
- No YouTube or Spotify downloader.

**Tried and dropped; the numbers are in `docs/history/`**
- Finding bar 1 with plain signal processing; moving mis-read PDF strings up automatically; per-voice notes without a trained model; chords read from split tracks instead of the mix;
  shorter beat-model windows; guide-tone weights for chords; a chord-sequence model trained on the song files; Whisper for lyric timing.

**Interface**
- No `alert`, `confirm` or `prompt` (toasts with Undo), no emoji (`<Ico>`), no text under 12 px, 44 px touch targets. New chart controls go in Settings or Share.
- Share's hand-offs use `familyUrl(channel)`; never write another app's path by hand.

## Still open

- **Real iPhone and iPad:** splitting a full song after the memory fixes, Find bar 1, Guitar to Tab, the drum and chord models, Clean up, a resumed split, print to PDF,
  the Stem Splitter tracks, photos of real fake-book pages.
- Scan: a raised flat cut off as its own box on scanned printed books. A page with the same progression twice can link to the second copy.
- Held chords still line up worse than chord changes when a sheet is linked to a recording.
- On bandmaverickpro.com the Stem Splitter app's tracks can't be opened (that app isn't there).
- The licence of the Stem Splitter app's htdemucs weights is for the owner to settle; keep `?import=stems` unadvertised until then.
- Not built: reading full notation from a photo; the older hand-off contract in `vendor/` is behind the other apps' copy.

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

### iOS upload note (don't re-add an `accept` filter)

The MusicXML/GP/Power Tab `<input type=file>` has **no `accept` attribute on
purpose**. iOS maps `accept` extensions to UTIs, and `.gp/.gpx/.gp3/.gp4/.gp5/.ptb`
have no registered UTI, so iOS **greys them out** (unselectable). Format detection
is by magic bytes in `parseGuitarProOrXML` (`PK`→GP7/8, `BCFZ`/`BCFS`→GP6,
`FICHIER GUITAR PRO`→GP3/4/5, `ptab`→Power Tab, else MusicXML), so the extension
filter is unnecessary — and adding one back breaks Guitar Pro upload on iPhone/iPad.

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

## Session conventions

- Surgical edits over rewrites. Preserve working code; don’t restructure the
  shared engine path to “clean it up” unless a test forces it.
- One engine path (`engine.tsx`), no new app dependencies without a reason.
- Update this CLAUDE.md at the start and end of each working session.

-----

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
