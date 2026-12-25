# Chord-symbol OCR — training kit and benches

The "Scan 📷" mode reads the chord symbols off a picture of a lead sheet (docs/OMR-PLAN.md). The page
layout, the model input, CTC decoding, the chord grammar and page → chart are pure engine code
(`engine.tsx`, block "CHORD OCR"; guarded by `tests/chord-ocr.mjs`). This folder makes the one learned
piece, the recogniser (`models/chord-ocr/chord-ocr.onnx`), and measures the whole thing.

Nothing here ships. Python 3.12 + torch 2.x, onnx, onnxruntime, numpy, pillow, fonttools; verovio + cairosvg
for the rendered corpus; Node 22 with `onnxruntime-web@1.23.2` (the app's pinned runtime) for the benches.

## Make the model

```sh
./fetch_fonts.sh fonts                                   # 24 open-licensed fonts (training images only)
CHORD_OCR_FONTS=fonts python train.py 12000 ckpt1.pt     # synthetic chords only (stopped at 5000 here)
# then fine-tune with the negatives (bar numbers → digits, words / tempo marks → empty):
CHORD_OCR_FONTS=fonts LR=1e-3 python train.py 6000 ckpt2.pt ckpt1.pt
python export.py ckpt2.pt chord-ocr.onnx --int8          # prints max |Δ| vs PyTorch and the SHA-256 to pin
```

`train.py` selects its checkpoint on the dev half of the rendered corpus below (`crops/index.json`), so build
that first. Its printed "dev exact" pads a batch to its widest crop and reads lower than the app does (a
narrow crop behind a long blank pad loses its last character through the bidirectional GRU); quote the
benches, which read one box at a time as the app does.

## Fine-tune for hand-copied (Real Book) pages

Both shipped readers are fine-tunes of the first model (2026-11-15): `chord-ocr.onnx` ("printed", the default) and
`chord-ocr-hand.onnx` ("hand-copied (Real Book)"), see docs/OMR-PLAN.md "Real pages" for which run/step each is and
why. The PyTorch weights were never committed, so the start point is recovered from the first model's ONNX, exactly
(BatchNorm is folded into the convolutions there, so it is set to identity and kept frozen):

```sh
python from_onnx.py ../../models/chord-ocr/chord-ocr.onnx base.pt     # prints max |Δ logits| vs the ONNX (3.8e-6)
CHORD_OCR_FONTS=fonts RB_SHARE=0.3 LR=5e-4 python finetune.py 3000 ft.pt base.pt   # ~25 min on 4 CPU cores
python export.py ft.pt chord-ocr.onnx --int8
```

`synth_rb.py` draws the hand-copied Real Book look the original fonts never had: a small suffix raised to the
root's top, the dash minor, and the 7 as a short hook (also hand-drawn 9 and 1, so the three are told apart by
shape) — 30 % of the fine-tune's images; the other 70 % are the original `synth.py` mix, so engraved and photo
accuracy is kept (checked below). A fine-tune on MuseJazz Text alone made it worse (it read the hook-7 as 9 at 90 %).
`RB_NEG` (0.2) adds bar numbers and words, in the hand fonts, to that branch. The real-page result swings a lot between
runs and steps — evaluate every checkpoint (`finetune.py` saves one each 250 steps) and choose on page 2 only.

## N.C. and the guitar-book negatives (2026-11-15)

Both readers gained two output classes, "N" and "." (appended to the charset, so a 43-class reader still decodes),
and were trained further FROM the shipped weights — `from_onnx.py` recovers each int8 ONNX exactly and starts the new
classes silent — on the original mix plus `synth_extra.py`: N.C. (and "N.C.(A7)"), guitar-book text and articulation
marks as negatives (P.M., H, P, sl., 1/2, full, let ring, Gtr. 1, Rhy. Fig. 1, 8va, Ped., tacet, sim., the bend / marcato
hat), crops with rhythm-slash stems, beams or a nut bar under the name, stacked alterations and diagonal slash chords.
A distillation term holds each reader to its shipped self on the original-mix images (the hand reader's Real Book
pages are not in the repo, so its drift there can't be re-measured):

```sh
python from_onnx.py ../../models/chord-ocr/chord-ocr.onnx base-printed.pt            # 43 shipped classes, 45 now
CHORD_OCR_FONTS=fonts python finetune_nc.py 1500 nc-printed.pt base-printed.pt         # run from the corpus folder
python export.py nc-printed_1500.pt chord-ocr.onnx --int8
python synth_extra.py                                                                  # 48 samples → extra_samples/
```

## Real pages with hand-read truth

```sh
node bench_labels.mjs truth/printed-books-crops.json dev <pages dir> chord-ocr.onnx   # printed books: the printed reader's gate
node bench_page.mjs truth/berklee-if-i-aint-got-you.json chord-ocr.onnx <dir with p-1.png p-2.png>
node bench_page.mjs truth/hal-leonard-pvg-gone-till-november.json chord-ocr.onnx <dir with h-01.png … h-04.png>
node bench_page.mjs truth/hal-leonard-guitar-allman-brothers.json chord-ocr.onnx <dir with p-03.png p-05.png p-20.png>
node bench_page.mjs truth/berklee-real-book-everyday-fallin.json chord-ocr.onnx <dir with p-14.png p-15.png>
```

(`ENGINE=<another engine.tsx>` runs any bench on another engine for an A/B; `OCR_OPTS='{"clean":false}'` passes
options to `readChordPage`. A truth chord "N.C." matches a read of N.C.)

The truth files hold only the chord symbols per system (the pages are the owner's copies of published books and
are not in the repo); each file's `source` says how to render the PDF so the staff positions match. Checkpoints were
chosen on the Real Book page 2 only; page 1 is the held-out read.

## Real crops from the owner's books (2026-12-14)

```sh
python pop_truth.py <real-pop-book.pdf> pop_pages                       # pages at 1500 px + chords.json (PyMuPDF)
node export_pop.mjs pop_pages/chords.json ../../models/chord-ocr/chord-ocr-hand.onnx pop_pages pop_crops
node export_real.mjs truth/berklee-real-book-pp40-99-dev.json ../../models/chord-ocr/chord-ocr-hand.onnx <pages> real_dev
python split_real.py real_dev pop_crops     # train.json / val.json by song + the hand corrections
python from_onnx.py ../../models/chord-ocr/chord-ocr-hand.onnx base-hand.pt
CHORD_OCR_FONTS=fonts WEIGHTS=0.35,0.65 python finetune_real.py 2000 hand-real.pt base-hand.pt \
    real_dev/train.json,pop_crops/train.json real_dev/val.json,pop_crops/val.json   # ~11 min, 4 CPU cores
python export.py hand-real_1250.pt chord-ocr-hand.onnx --int8
```
`train.json` / `val.json` are lists of `{crop, label}` (label as drawn, "" = not a chord), split by song by `split_real.py`
(Berklee p-20 + p-37 and Real Pop Book p-107 on = validation), which also applies the hand corrections checked on a
contact sheet (`truth/berklee-real-book-pp40-99-dev-crops.json`: 8 merged boxes dropped, 7 words kept as not-a-chord, 3
relabelled as drawn). It reproduces the 2026-12-14 lists byte for byte (110 / 65, 2,581 / 569). Results and the split: docs/OMR-PLAN.md "Real hand-copied pages for training".

Image-only books (no chord text) are labelled by eye (Real Pop Book batch 2, 2026-12-19):
```sh
pdftoppm -gray -png -scale-to-x 1500 -scale-to-y -1 <book.pdf> pages/p          # as the truth file's source says
node export_boxes.mjs draft ../../models/chord-ocr/chord-ocr-hand.onnx pages drafts p-001.png,p-002.png,…
# → drafts/draft.json; check on contact sheets, write {train:[{page, box, label}], val:[…]} (label as drawn, "" = not a chord)
node export_boxes.mjs labels truth/real-pop-vol1-batch2-crops.json pages batch2   # → batch2/train.json, val.json
```
The 2026-12-19 retrain on batch 2 + the Berklee dev crops failed the gate (docs/OCR-TRAINING-HANDOFF.md "Batch 2 labelled").

## Digital score PDFs (Ultimate Guitar "Pro", MuseScore exports)

`bench_pdf_text.mjs` reads a PDF from its text layer (engine `pdfChordPages`) and scores it against the Guitar Pro file
it was engraved from — the chord names on the GP beats, matched by root / bass / tone set — or, with `-`, against the
text layer itself (verify that by eye first). `--ocr <model>` also renders the pages with poppler at the app's Scan
width and runs the raster reader on them. Numbers and the corrected calibration spec: `docs/UG-PRO-PDF-CALIBRATION.md`.

```sh
node bench_pdf_text.mjs <Revelation.pdf> "../../Robben Ford - Revelation.gp"
PNGJS_FROM=<dir>/package.json ORT_WEB=<dir>/node_modules/onnxruntime-web/dist/ort.wasm.min.mjs \
  node bench_pdf_text.mjs <pdf> <gp|-> --ocr ../../models/chord-ocr/chord-ocr.onnx   # OCR_ENGINE=<older engine.tsx> for an A/B
```

## The rendered corpus (ground truth for free)

```sh
node gen_leads.mjs lead 24          # the repo's 78 Guitar Pro files → lead-sheet MusicXML (first 24 bars),
                                    # chords in the Pro vocabulary; song-disjoint dev/test (lib.mjs songSplits)
python render.py lead pages 1.5     # verovio → page PNG (+ raw grey) + every chord's box (unique colour per
                                    # chord in a second render) + its bar; ♯/♭ drawn from DejaVu Sans
python crops.py pages crops         # chord crops for recognition-only scoring
python photo.py pages photo1 1 1.0  # phone-photo conditions: homography (rotation ±1° / ±3°, perspective),
python photo.py pages photo3 3 3.0  # shadow ramp, paper tone, noise, blur, rescale, JPEG; boxes mapped through
python holdout.py hold              # every truth chord drawn in the HELD-OUT handwriting fonts
```

## Measure

```sh
node bench_e2e.mjs pages chord-ocr.onnx     # the whole engine path (readChordPage) per page vs truth
node bench_e2e.mjs photo3 chord-ocr.onnx
node eval_crops.mjs hold chord-ocr.onnx     # recognition only (python packcrops.py hold first)
node bench_tesseract.mjs crops 7            # the baseline: tesseract.js 5.1.1, eng, single line, whitelist
```

Results and the decisions they drove are in docs/OMR-PLAN.md ("Chord-symbol OCR").

## Auto reader choice (2026-12-13)

```sh
HARM_FONT=Kalam python render.py lead hand 1.5       # chord names in a held-out handwriting font
HARM_FONT=Schoolbell python render.py lead hand2 1.5
node bench_auto.mjs pages,hand,hand2 chord-ocr.onnx chord-ocr-hand.onnx dev   # (needs <dir>/*.raw: grey bytes of each png)
```

## Real hand-style parts (Finale, jazz handwriting font) — truth from their own text layer (2026-12-13)

```sh
node truth_from_finale.mjs <part.pdf> <out dir> truth/finale-<song>.json "<source + split>"   # renders + places chords
AUTO_HAND=chord-ocr-hand.onnx node bench_page.mjs truth/finale-<song>.json chord-ocr.onnx <out dir>   # Scan's Auto
```
The builder joins the text font's root / quality / slash bass with the music font's ♯/♭ glyphs by position; checked
against the hand-read Beginnings key (96 / 96 chords). Split (fixed before any result): dev = Beginnings, Shining
Star, Sweet Thing, Soul Vaccination; test = September, Why Can't We Be Friends, Think (Soul With A Capital S left out:
its D roots are not in the text layer).

## A digital fake book as exact truth: the Django Fakebook (2026-12-24)

Its chords are text in Sibelius' Inkpen2Chords font, so 239 pages give 7,992 exact names + boxes with no hand labelling.
Pages, crops and `chords.json` stay out of the repo (the owner's private copy).
```
python3 inkpen_truth.py <book.pdf> <out dir> [first last]   # PyMuPDF: page PNGs + chords.json
ORT_WEB=… PNGJS_FROM=… node bench_boxes.mjs <chords.json> <pages dir> <printed.onnx>,<hand.onnx> --split train|val|test
```
Split = blocks of 8 pages (every 5th block test, the next validation); pages on a block edge are left out of both, so no
song sits on two sides. `ENGINE=<engine.tsx>` runs another engine as the "before" row.
