# Scan, chord reading from pictures, score PDFs

> Moved word for word out of `CLAUDE.md` on 2027-01-02. It records what was true when each section was written;
> where it differs from `CLAUDE.md` or the code, those win. File paths are from the top of the repo.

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

## Score PDFs: fixes found by Chord Sheet Maker Pro (2026-12-31)

Pro now imports Ultimate Guitar PDFs through this engine (`pdfPageVectors` + `pdfChordPages`), so a change to the reader reaches both apps
at Pro's next re-vendor. Its test (`tests/scorePdf.test.mjs` there) runs 15 real files: run it before changing the reader.
- TAB-only pages take their scale from the TAB lines; before, sharps were lost (G#m7 read as Gm7).
- `pdfChordFromText` = the grammar + spellings only UG's text layer prints. Never move those into the shared grammar.
- "X" is a dead note, not a section; the tempo is the first mark in time. Details: `docs/UG-PRO-PDF-CALIBRATION.md` (last section).
