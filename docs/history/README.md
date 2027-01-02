# History: how each part was built, measured and decided

These files hold the detail that used to sit in `CLAUDE.md`: how each part works, what was measured, and what was tried and dropped. A comment that says "see CLAUDE.md, Phone memory" means the section with that heading here. Read the file for the area you are about to change.

## [App shell, loading, saving and the audits](app-and-storage.md)

`index.html`, `TabDecoderPro.tsx` navigation and panels, `session-store.js`, workers, the library, load time

- CLAUDE.md — Tab Decoder · TabTranslator Pro
- Load-performance audit 2026-11-26 — read `docs/PERF-AUDIT-2026-11-26.md` (UX review: `docs/UX-REVIEW-2026-11-26.md`)
- Audit 2026-11-18 — fixed (PR #157 + the follow-up); read `docs/AUDIT-2026-11-18.md` for the evidence
- What this is
- Source layout (since 2026-06-20 — Roadmap Wave 1 #1)
- Session persistence (since 2026-06-20 — Roadmap Wave 1 #2)
- Headless transpile guard (test infra, 2026-06-20)
- Parse Web Worker (since 2026-06-20 — Roadmap Wave 1 #2 → #3)
- Workbench — the TTP audit work orders WO-1 … WO-7 + quick wins (2026-11-03 → 04)
- WO-1 — note-level correction (the ScoreEdit layer + Notes view)
- WO-2 — practice
- WO-3 — lyric alignment + chords-over-lyrics sheet
- WO-4 — instruments + arrangement levels
- WO-5 — drum + piano notation, all-parts deliverables
- WO-6 — library, setlists, bundles, print, share
- WO-7 — techniques from audio + tuning / capo
- Quick wins (follow-up PR)
- Honest limits / device checks remaining
- Roadmap (agreed 2026-06-20) — recognition-engine evolution
- FAMILY-DESIGN: W4 Library row (2026-12-12)
- FAMILY-DESIGN: W5 / W6 rows (2026-12-14)
- Dead code out, duplicate song files stay (2026-12-28)

## [Importers: PDF, MusicXML, Guitar Pro, Power Tab, MIDI](file-importers.md)

Any parser in `engine.tsx` (Paths A, C to G), zip and MIDI import, Muscriptor files

- Path A — PDF geometry assumptions (READ before editing the parser)
- estimateSpacing — mode-of-gaps, scale-invariant (2026-07-31 fix)
- Known limit — string anchoring fails when a system never plays the high e
- Score model — chords placed on beats (`buildScore`)
- Path C — MusicXML import (`parseMusicXML`)
- Path D — Guitar Pro 7/8 import (`parseGP` / `parseGPIF` / `gpUnzip`)
- Path E — Guitar Pro 3/4/5 legacy BINARY import (`parseGP345`)
- Path F — Guitar Pro 6 (`.gpx`) import (`parseGPX`)
- Path G — Power Tab (`.ptb`) import (`parsePowerTab`)
- Muscriptor zip + MIDI import, Harmony reading, key spelling (2026-10-25, built)
- The one untested link

## [Charts, editing, exports and hand-offs](charts-and-exports.md)

ChartPanel, Simplify, Arrange, CSMPN, ABC, AlphaTex, chord diagrams, hand-offs, Save to Band Maverick Pro

- Shared ChartPanel — editing, transpose, export
- Integration — CSMPN export + Chord Sheet Maker Pro handoff (2026-06-11)
- `scoreToCSMPN(score, opts)` — a 4th exporter (sits with the others)
- Reverse handoff RECEIVER — "Decode this tab" (Phase 2, 2026-06-11)
- Direct handoff → CSMP (`sendToPro`, the **→ Chord Sheet Maker Pro** button)
- `scoreToCSML(score, opts)` — ChordSlashML (a 5th exporter)
- Future integration ideas (analysis — partly built)
- ABC notation 2.1 compliance + the Alembic `.abc` collision (2026-10-13)
- `describeScore` — local chart summary (music-skill `describe` analog, 2026-07-24)
- `scoreToMusicPrompt` — recognize→generate bridge to the ListenHub music CLI (2026-07-24)
- UI wiring of the three music-skill ideas (2026-07-24, browser-only)
- Tab viewer — the AlphaTex tab drawn and played in the app (2026-10-24)
- Chord-voicing modal — guitar diagrams for lead-sheet chords (2026-10-24)
- iOS silent switch + the export/session guard skill (2026-12-01)
- ✎ Edit in Chord Sheet Maker — `csm:edit:v1` sender (2026-12-12, family W3 part 3)
- Chord text → chord chart (2026-12-14)
- ↩ Save to Band Maverick Pro (2026-12-28, contract `blhq:inbox:v1`)

## [Chords and key from audio](chords-from-audio.md)

Chord decoding, chord names (Pro, Basic, Full, Lite), key detection, the trained chord model, real-record settings

- Wave 3 #10 — chord-quality classifier (Phase 1, 2026-06-20)
- Audio → CHORDS from an isolated stem (2026-06-20)
- Center-channel (vocal) isolation — score sung harmony from a full mix (2026-07-07)
- Beat tracking + beat-synchronous Viterbi decoding (2026-08-02)
- SynHarmonics v2 — isolated-stem chord recognition, now the DEFAULT (2026-10-21)
- Chord vocabulary — Pro / Basic / Full, for every chart (2026-10-25)
- Key detection v2 — harmonic FUNCTION weights, not scale membership (2026-09-10)
- Manual key override — the key is now editable (2026-09-10)
- DSP Hann-window memo (bottleneck cleanup, 2026-07-24)
- Chord reading — full mixes, the song key, chord length, review delete (2026-11-04)
- The chosen chord is the top percentage — `labelBy: "posterior"` (2026-11-18)
- Evaluation protocol skill (2026-12-01)
- Real recordings bench, Django Fakebook, two Scan fixes (2026-12-24)
- Full records decode differently from isolated instruments (2026-12-24)
- A trained chord model reads along (2026-12-25)
- … and with a linked score (2026-12-25)

## [Stem splitting, Clean up and phone memory](stems-cleanup-and-memory.md)

The splitter, its worker and saved blocks, Clean up, ONNX Runtime versions, anything that uses a lot of memory on a phone

- v2.1 — batch review, ⚡ Auto, stems → per-instrument charts, live capture (2026-10-22)
- Phone memory — Adelaide on an iPhone (2026-10-26)
- Splitter compared with Guitar-Piano-Audio-Stem-Extract (2026-12-25)
- Clean up — hum, noise and damage removed before reading (2026-12-25)
- Splits that survive a locked phone or a closed tab (2026-12-25)

## [Voices, lyrics, song structure and the tuner](voices-lyrics-and-structure.md)

Voices (ML), vocal scores, lyrics import and timing, section detection, the tuner, ▶ Play's sound

- Wave 3 #11 — pitch detection → transcription (DSP foundation, 2026-06-20)
- Tuner reference tunings — stretch tuning is the default (2026-11-04)
- StaffView — extracted note lines on a real staff (2026-07-15)
- Lyrics capture — honest status + mic-level meter (2026-07-15, bug fix)
- Lyrics IMPORT — chords-over-lyrics / ChordPro → clean lyrics-only sheet (2026-09-16)
- Lyrics IMPORT → Chord Sheet Maker Pro · Perform Lyrics handoff (2026-09-16)
- Per-voice note transcription — pure-JS ceiling + the ML seam (2026-07-10)
- Voices (ML) on iPhone — off the GPU, in a worker (2026-12-02)
- Voice separation — SATB heuristic on the ML notes (2026-08-22)
- SATB → standard-notation multi-part score export (2026-08-23)
- Vocal score v2 — rehearsal-ready choral score from separated vocals (2026-10-11)
- Song STRUCTURE from audio — sections + an editor (2026-09-10)
- Song structure from LYRICS — `sectionsWithLyrics` (2026-12-06)
- Whisper (speech recognition) for song structure — measured, NOT shipped (2026-12-06)
- Lyric line timing — `alignLyrics` as a segmentation of the sung phrases (2026-12-06)
- Lead sheet — any score → one melody + chords (2026-11-09)
- Synth voice — ▶ Play and 🎧 Check by ear (2026-12-01)

## [Guitar to tab](guitar-to-tab.md)

`guitar-model*.js`, fingering, techniques, tunings and capo

- Audio → TAB engine (2026-10-23)
- P0b — `fingerScore`: string/fret assignment (Stage 3, pure engine)
- P0c — techniques captured from the GP bytes (zero alignment risk)
- P0d — `scoreToAlphaTex`: tab export with string + technique
- P1/P2 — Guitar → TAB: the 🎸 Guitar → Tab (ML) note model, on device
- Guitar → Tab: alternate tunings + capo (2026-10-26)
- Guitar → Tab from a separated track + the Stem Splitter app's tracks (2026-12-25)

## [Beat grid, downbeats and drums](beats-and-drums.md)

`beat-model*.js`, `drum-model*.js`, tempo maps, All parts, the Muscriptor decisions

- Muscriptor v0.4.0 review (2026-10-25) — decisions, do not re-derive
- Beat grid, tempo map, learned downbeats, check by ear, All parts (2026-10-25, built — Muscriptor P1–P5)
- Drum transcription — WPO-ADT-001 Phase 0 (2026-11-09)
- Drum model — Magenta O&F drums in the app (2026-11-09, Phase 1 option 1, owner's choice)
- 🥁 Drums in the Audio panel (2026-11-09) — a drum file is never read as chords

## [A score linked to a recording](score-and-recording.md)

`linkScoreToAudio` and everything that uses a linked score, chord sheet or its lyrics

- Score ↔ recording link — notation and audio read together (2026-11-06)
- Score-informed tab + stems × score parts (2026-11-07, follow-ons 2 and 3)
- Syllable-timed lyrics from a score that has lyrics (2026-11-07, follow-on 1)
- Lyrics from MusicXML and Guitar Pro 6/7/8 + the sung order (2026-11-08)
- A scanned chord chart links like a score (2026-11-30)
- Form-aware link, one reading per repeat, correction log (2026-11-30)
- Real-app tests run offline (2026-11-30)
- Link drift on held chords — fixed (2026-12-18)
- Link at ♩≈40 left the page's first bars empty — fixed (2026-12-19)

## [Scan, chord reading from pictures, score PDFs](scan-and-score-pdfs.md)

`chord-ocr*.js`, the PDF text layer, training the chord readers, the Scan panel

- Scan 📷 — chord symbols from a picture of a lead sheet (Path B, text half, 2026-11-10)
- Digital score PDFs — chords from the TEXT LAYER, not OCR (2026-11-17)
- Scan's hand-copied reader retrained on real pages (2026-12-14)
- Path B (notation) — not built; plan in `docs/OMR-PLAN.md`
- Scan receives pages from Chord Sheet Maker — `ttp:decode:v1` intent "scan" (2026-12-13)
- Scan "Auto" book style — the default (2026-12-13)
- Scan corrections are kept (2026-12-13)
- All-caps chord spelling + a second real hand-style document (2026-12-13)
- Finale jazz-font PDFs read from their text layer (2026-12-14)
- Scan → chart → recording → Pro, fused (2026-12-18, the owner's Rockin' Around the Christmas Tree report)
- Scan: Real Pop Book batch 2 test set + cursive "sus" layout fix (2026-12-19)
- Batch 2 labelled; hand-reader retrain fails the gate, not shipped (2026-12-19)
- Berklee pages labelled; hand-reader run 2 (2026-12-19)
- All Berklee pages labelled; hand reader retrained (2026-12-21)
- Real Pop Book batches 3 and 4 labelled (2026-12-21)
- Hand-copied chord reader retrained on whole books (2026-12-25)
- Printed chord reader retrained; chart PDFs keep a slash bass's accidental (2026-12-25)
- Score PDFs: fixes found by Chord Sheet Maker Pro (2026-12-31)

## [What the tests check](validation.md)

You want to know which test guards a behaviour

- Validation (re-run if you touch the engine or parser)
