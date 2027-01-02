# What the tests check

> Moved word for word out of `CLAUDE.md` on 2027-01-02. It records what was true when each section was written;
> where it differs from `CLAUDE.md` or the code, those win. File paths are from the top of the repo.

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
