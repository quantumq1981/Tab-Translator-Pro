# Audio-chord benchmark (SynHarmonics v2 §8 — "accuracy claims must be falsifiable")

Dev-only, Node. Nothing here ships. It scores the Audio panel's chord decoder on
**isolated-stem renders of the repo's own Guitar Pro files**, where every note — and so the
ground-truth harmony — is known exactly.

```sh
cd tests && npm install
npm run bench                 # all songs × 5 conditions, v1 vs v2 (first run renders + caches audio)
node bench/run.mjs --split test --variants v1,v2 --resample sinc   # the held-out half only
npm run bench:calib           # Stage C calibration (ECE) on the held-out half
node bench/sweep.mjs decoder --conds clean,bleed,room,noise        # ablations on the DEV half
node bench/confusion.mjs clean,bleed                               # what the errors are
node bench/inspect.mjs 11 clean                                    # GT vs decode timeline, one stem
node bench/stems.mjs        # mix vs separated stems (+ leakage, bass fusion) and drum F-measure
node bench/ambig.mjs test   # where the right answer sits for uncertain chords (Auto's ceiling)
node bench/vocab.mjs clean --opts '{"vocabulary":"chart"}' --real   # what names a vocabulary writes (corpus + the repo's real audio)
node bench/vocabdiff.mjs '{"vocabulary":"chart"}' clean dev        # where a vocabulary gains/loses root vs full
node bench/run.mjs --split test --variants v2,v2chart --gtvocab chart --resample sinc   # score at the vocabulary level
node bench/vocab-e2e.mjs --audio <wav>                 # the Pro/Basic/Full picker in the real app (audio)
node bench/vocab-e2e.mjs --gp "Steely Dan - Peg.gp4"   # …and the ChartPanel picker re-naming a file import
node bench/fingering.mjs    # Stage 3: re-finger the GP corpus, % of notes on the written string
```

The audio → TAB benches (fingering, GuitarSet, techniques, guitar end-to-end) are described at
the end of this file.

## What is measured

- **Corpus** (`lib.mjs` `CORPUS`): 28 comp/rhythm tracks from 25 songs (jazz heads, Steely
  Dan, soul, rock), first 60 s from the first chordal event.
- **Rendering**: Karplus–Strong plucked strings (exact-pitch fractional delay, pick-position
  comb, register-dependent T60, strummed with 6–18 ms spread) for guitar parts; inharmonic
  additive piano (Fletcher-like B, 1e-4 bass → 1e-3 treble) for piano/e-piano; drawbar organ.
- **Conditions** (v2 §4.2 augmentations): `clean`; `noise` (pink-ish, 20 dB SNR); `room`
  (RT60 1.4 s, 35 % wet); `detune` (+40 ¢); `bleed` (drum kit + the song's own bass part at
  0.6× the stem's RMS — an imperfect separator's leakage).
- **Ground truth**: the engine's `recognise` of the NOTATED voicing (the importer's event
  symbol), held until the next chordal event; a silence ≥ 1.5 s is N.C. — i.e. "what the stem
  actually plays", which is what an audio decoder can recover.
- **Metrics** (mir_eval conventions, 10 ms frames): `root`; `majmin` and `sevenths`
  (reference chords outside the vocabulary excluded); `pcs` (exact pitch-class set);
  `bass` (sounding bass incl. inversions); `seg` = 1 − max(over, under) directional Hamming.
- **Splits**: even corpus indices = DEV (all tuning/ablation), odd = TEST (reported only).
  The app's analysis rate is reproduced (44.1 kHz → 22.05 kHz): `--resample sinc` uses the
  shipped `resampleTo`, default is the old box decimator.

## Honest limits

Synthetic timbres are cleaner than real recordings (no amp distortion, no fret noise, no real
room), so absolute numbers are optimistic; the **deltas** between pipelines are the read. The
repo's real stems are vocal (no harmonic ground truth) — they are used for sanity/run-time only.

## `scnet-e2e.mjs` — the real separator in the real app

Runs the actual app in headless Chromium with the real vendor bundle, stem worker and SCNet
weights (no stubs), on a mix summed from known rendered stems. It reports separator wall time,
peak memory (summed PSS of all Chromium processes), SDR for each stem, and chart accuracy from the
separated stems vs perfect stems vs the mix decoded directly.

The full model's weights are the one thing a test can't fake: `scnet-e2e.mjs` lets `huggingface.co`
**and `us.aws.cdn.hf.co`** (HF's Xet CDN) through. With `--compact 1` (the same-origin phone model) it
needs no network at all. ONNX Runtime 1.23.2 is vendored same-origin.

```sh
node bench/scnet-e2e.mjs --tracks 3 --sec 40              # full model (needs the two HF hosts)
node bench/scnet-e2e.mjs --tracks 3 --sec 40 --compact 1  # phone model, fully offline
```

Device emulation: `--compact 1` starts with Low-memory mode on; `--ua "<user agent>"` makes the page
(and its workers) report a device's user agent, e.g. an iPad's desktop-class Safari UA, so the WebKit
routing runs as it does there (V8 still executes the WASM — this checks the app's choices and the
pinned runtime, not JavaScriptCore); `--stamp <v>` serves `index.html` the way `pages.yml` deploys it
(`stem-model.js?v=<v>`). The run logs which separator files were served (with their stamp) and which
ONNX Runtime files were fetched.

## `ort-pin.mjs` — the pinned ONNX Runtime separates exactly like the bundle's

Every WASM session runs ONNX Runtime Web 1.23.2 (ORT ≥ 1.24's Abseil is miscompiled by Safari's
JavaScriptCore — `stem-model-core.js`, RUNTIME). This checks the pin costs nothing: the same SCNet
session on 1.30.0 and 1.23.2, bit for bit, plus create/run time and peak RSS.

```sh
A=$(mktemp -d) && (cd $A && npm init -y >/dev/null && npm i onnxruntime-web@1.30.0)
B=$(mktemp -d) && (cd $B && npm init -y >/dev/null && npm i onnxruntime-web@1.23.2)
curl -L -o /tmp/scnet.int8.onnx https://huggingface.co/audiojs/scnet/resolve/e71bcdb42bce1d62b7fae25ba90fcbcf90f73f46/scnet.int8.onnx
node bench/ort-pin.mjs --a $A --b $B --full /tmp/scnet.int8.onnx     # exits non-zero unless bit-identical
```

Charts are scored per song (the songs have different tempi). The run directory keeps the separated
and reference stems as WAVs plus `run.json`, so `--reuse <run dir>` re-scores them in seconds without
the ~10-minute browser run; `--chart-opts '{"bassFusion":true}'` passes options to `chartsFromStems`.
The bass stem uses `lib.mjs`'s `bassNote` voice — a guitar pluck an octave down has almost no
fundamental, and a separator correctly calls it "other". Measured results are in CLAUDE.md (v2.1 →
"First REAL run").

## Audio → TAB benches (`docs/AUDIO-TO-TAB-PLAN.md`)

**Splits are the same rule everywhere:** Guitar Pro files by index (even = dev, odd = test) and
GuitarSet by player (0–2 = dev, 3–5 = test). Tune only on dev.

### `fingering.mjs` — Stage 3 against written fingerings

Strips the string/fret from every standard-tuned 6-string GP track (569 tracks, 94,890
fretted notes), re-fingers the pitches with `fingerSequence`, and counts the notes that land on
the written string.

```sh
node bench/fingering.mjs                              # shipped defaults, both splits
node bench/fingering.mjs --gs /tmp/gs_ex              # + GuitarSet (scripts/guitarset_extract.py output)
node bench/fingering.mjs --gs /tmp/gs_ex --no-prior   # cost model only
node bench/fingering.mjs --gs /tmp/gs_ex --with-prior --prior-from gp --prior-parts cell,move   # zero-shot on GuitarSet
node bench/fingering.mjs --gs /tmp/gs_ex --sweep      # coordinate search on the DEV halves
node bench/fingering.mjs --gs /tmp/gs_ex --learn-prior --prior-parts cell,move   # regenerate FINGER_PRIOR
```

### `tuning.mjs` — alternate tunings for Guitar → Tab

Every GP track states its tuning. (1) For the non-standard 6-string guitar tracks, strip the
fingering and re-finger the pitches in the real tuning vs in standard. (2) Run
`suggestGuitarTuning` on every guitar track whose tuning is a `GUITAR_TUNINGS` preset (parts
their own tuning can't play — keyboard/vocal tracks stored with a guitar tuning — are skipped).

```sh
node bench/tuning.mjs            # both questions, dev + test
node bench/tuning.mjs --sweep    # detector margin on DEV
```

2026-10-26: real tuning **62.6 %** of notes on the written string vs **43.8 %** in standard
(18 tracks, 10,559 notes). Detector: **0/192** standard parts flagged; **12/18** non-standard
named correctly (dev 4/4, test 8/14) — every miss is a part that never goes below standard's
low E, which pitch alone can't tell apart.

`tuning-e2e.mjs` drives the real app (headless Chromium, offline — see "Offline") with a stub
guitar model that returns a Drop-D riff: the suggestion appears, "Use Drop D" re-fingers the tab, the
capo stepper writes `\capo`, and alphaTab sounds the riff's exact pitches in every state.

```sh
node bench/tuning-e2e.mjs [--shot tab.png]
```

### `guitarset.mjs` — real recorded guitar, with the string annotated

GuitarSet (CC-BY 4.0, hexaphonic pickup → every note's string). Get it with
`HF_HUB_DISABLE_XET=1 hf download jhartquist/guitarset --repo-type dataset --local-dir /tmp/gs`
(the Xet CAS host is not on this environment's allowlist; the flag falls back to plain HTTP),
then `python scripts/guitarset_extract.py /tmp/gs /tmp/gs_ex`.

```sh
node bench/guitarset.mjs /tmp/gs_ex                       # oracle MIDI → fingering → string accuracy
python scripts/guitarset_infer.py <pti> <model.onnx> /tmp/gs_ex /tmp/pred [--noise-db 20]
node bench/guitarset.mjs /tmp/gs_ex /tmp/pred             # end to end: note F1 + Tab F1 (onset ±50 ms, pitch, string)
```

`guitarset_infer.py` runs the CRNN in onnxruntime with the reference Python post-processor
(`<pti>` = a checkout of xavriley/piano_transcription_inference) and scores note F1 with
mir_eval. Some GuitarSet annotations start a few ms before 0 s; the script clamps them, because
mir_eval rejects negative interval times.

### `techniques.mjs` — technique capture vs PyGuitarPro

```sh
python scripts/pgp_techniques.py .. /tmp/pgp_tech.json    # from tests/, needs pyguitarpro
node bench/techniques.mjs /tmp/pgp_tech.json
```

### `guitar-e2e.mjs` — 🎸 Guitar → Tab in the real app

The actual app in headless Chromium, with the real guitar worker, the 25 MB model and ONNX
Runtime Web 1.23.2 from jsDelivr (no stubs). It uploads a GuitarSet recording, presses the
button, samples peak memory, records which ORT files were fetched, opens the AlphaTex export,
parses it with alphaTab, and scores the notes against the annotation. It runs offline (see "Offline").

```sh
node bench/guitar-e2e.mjs --gs /tmp/gs_ex --track 00_BN1-129-Eb_comp [--ua "<iPad UA>"]
```

### `tab-view-e2e.mjs` — the Tab view in the real app

The real app, the real vendored alphaTab (worker, worklet, font, sound font), no stubs. It opens a
Guitar Pro file in MusicXML / GP mode, switches to the Tab view, waits for the bar count, presses ▶ Play
and checks the clock moves, then uploads a saved `.alphatex` and switches to "Tab only". It saves
screenshots and lists which alphaTab files loaded and any failed requests.

```sh
node bench/tab-view-e2e.mjs [--gp blue-sky.gp] [--tex saved.alphatex] [--ua "<UA>"] [--width 390 --height 844] [--out <dir>]
```

## Offline — every real-app test runs with no network (2026-11-30)

`offline.mjs` (`routeOffline(ctx, { origin, deps, allow })`) is installed on every Playwright context the
real-app tests make (through `e2e-app.mjs` and directly in the standalone benches):

| Request | Served from |
|---|---|
| Babel standalone 7.25.6 (unpkg, the dev page's transpiler) | `tests/node_modules/@babel/standalone` — the same file the page pins by SRI hash |
| React | nothing to do: the page uses the vendored UMD (`vendor/react-18.3.1`) |
| Google Fonts CSS / font files | an empty stylesheet / a 404 (system fonts, no console error) |
| PDF.js 3.11.174 on cdnjs (older benches) | `tests/node_modules/pdfjs-dist`; the app itself uses the vendored 4.10.38 |
| anything else outside the test server | **refused** and recorded in `off.blocked` / `app.blocked` |

Fail-closed on purpose: a new CDN dependency shows up as a blocked URL instead of a silent download.
`--online host1,host2` (or `allow: [...]`) lets named hosts through for a bench that measures a real
download. `--deps <dir>` is no longer needed; when given, its `all.mjs` / `babel.min.js` are still used
(older recipes). Not covered: `bench/load-e2e.mjs` and the other deployed-site benches, which already
block every non-site request themselves.

## Workbench e2e — the work orders in the real app (2026-11-04)

One shared harness, `e2e-app.mjs` (`startApp({ deps, width, height, context })`): it serves the repo,
boots the real app in headless Chromium fully offline (`offline.mjs`, above), and collects console
errors (`app.blocked` lists any outside request it refused). Each script prints `OK`/`FAIL` per step and
exits non-zero on a failure.

```sh
node bench/note-editor-e2e.mjs   # WO-1 Notes view: nudge, drag, re-string, undo/redo, export, reload
node bench/practice-e2e.mjs      # WO-2 loop / speed / metronome, Live chords via Chromium's fake mic
node bench/lyrics-e2e.mjs        # WO-3 Lyrics view: align, nudge, LRC / ChordPro / TXT, timed handoff
node bench/instruments-e2e.mjs   # WO-4 uke / mandolin / bass / piano voicings, left-handed, capo, levels
node bench/drums-e2e.mjs         # WO-5 full-kit drums (rendered kit), drum MusicXML / tab, piano staff
node bench/library-e2e.mjs       # WO-6 library, search, setlists, bundles, print, IndexedDB reload
node bench/techniques-e2e.mjs    # WO-7 techniques on the guitar line, tuning / capo suggestions
node bench/quickwins-e2e.mjs     # edits follow transpose, Nashville numbers, ⧉ Image (clipboard PNG)
```

`drums-e2e.mjs` and `techniques-e2e.mjs` take their rendered audio (`renderKit`, `renderLine`) and
their F1 from `tests/workbench.mjs`, so the browser run and the headless test score the same signal.

## Chord reading — full mixes, the song key, chord length (2026-11-04)

```sh
node bench/run.mjs --resample sinc --variants v2chart --gtvocab chart   # renders the 5 stem conditions (once)
node bench/fullmix.mjs                                                  # adds fullmix + fullmixdet (once)
node bench/rhythm-key.mjs --split test --conds clean,noise,room,detune,bleed,fullmix,fullmixdet --byCond 1
node bench/reading-e2e.mjs                                 # the real app on a G-major full mix
```

- `fullmix.mjs` — every pitched track of the Guitar Pro song (other guitars, keys, bass) + the tune voiced
  as a vibrato lead on top + a drum kit, scored against the comp track's chords. `fullmixdet` = +45 ¢.
- `rhythm-key.mjs` — scores against the vocabulary truth and adds chord changes per minute (vs the
  truth's rate), the share of sub-beat chords, and the share of time outside the song's key. Groups:
  `diaton` (< 20 % of the TRUE chart outside the key), `pop`, `jazz`. "Oracle key" = `analyzeKey` over
  the notated chords — what a player who knows the song would type in.
- `reading-e2e.mjs` — weak-evidence banner, Song key (prefer / only key chords), the chart's key picker
  driving the decode, chord-change length, review-list delete and merge, no overflow at 390 px.

## Score ↔ recording link (2026-11-06)

Notation + audio read together — design and numbers in `docs/SCORE-AUDIO-LINK.md`.

```sh
node bench/scorelink.mjs --split dev|test [--weights 0.15,0.3,0.6] [--conds clean,noise,bleed] [--net 1]   # synthetic, tempo-warped, known truth (--net = with the chord model)
node bench/link-real.mjs --score song.gp --audio song.mp3 [--net 1] [--full 0] [--wrong 0.2]     # a real record vs its own score (ffmpeg decode); with the chord model / without the full-record settings / with that share of the bars moved
node bench/reallink.mjs --dir <private folder> [--split dev|test] [--follow balanced,sheet] [--wrong 0.2] [--kind shift|misread]   # real records linked to a sheet with mistakes in it: chords, and does the review list catch them
node bench/link-e2e.mjs --score song.gp --audio song.mp3                           # the real app: Link a recording → linked chart → review → unlink, + intent "link"
```

`scorelink.mjs` renders each corpus comp part with a tempo warp the score doesn't know (±6 % sine,
one bar 20 % slower), 60 s from the first chord (cached in `bench/.cache-link`), and links the
unwarped score (±2 bars of slack): exact, 20 % / 40 % of bars wrong, a wrong file copied blindly,
the score written 3 semitones up. `--engine <path>` benches a frozen copy of the engine.

Chord-chart variants (2026-12-18): `chart` (the page's ♩), `chartNoTempo` (none), and **`chartPage<F>NoTempo`** —
a page `F` × the recording's bars long with no ♩ (`--pages 0.6,1.5,2`, the default): a scanned page is rarely the
length of its recording, and a length mismatch is what made the link drift through held chords. Bar lines are
scored on each written bar's **first pass** only (a recording that runs past the page loops back to its top for the
next chorus; those later passes are counted, not scored). Diagnostics: `--alignDiag 1` (per song: median / max
bar error, linked vs true ♩, grid, every candidate grid's match / cost), `--trialDump file.jsonl` (every candidate
of every page link), `--barDump file.jsonl` (chart bars: error, held or a chord change).

## Score-informed tab + stems × score parts (2026-11-07)

```
# GuitarSet activations once (shipped int8 guitar model, float16 per track; --every 3 = the 120 benched tracks)
python -I scripts/guitarset_activations.py models/guitar-crnn/guitar-gaps.w8.onnx <gs_ex> <acts> --every 3
node bench/scoretab.mjs --gs <gs_ex> --acts <acts> --every 3 --split dev|test [--flip 0.1] [--wrong 0.1] [--params '{"tolSec":0.2}']
node bench/stemscore.mjs [--wrong 0.2] [--leak 0.25]            # rendered comp/bass/drum stems, spoiled score bars; FROM_CHORDS=1 = the app's chord-chart path
node bench/split-file.mjs --audio <mix> --model <scnet.int8.onnx> --ort <dir with onnxruntime-node> --out <dir>   # the app's separator core in Node
node bench/stemscore-real.mjs --score <gp> --audio <mix> --stems <split dir> [--guitar-model … --ort …]
node bench/scoretab-e2e.mjs --score <gp> --audio <clip> --stems <dir of stem wavs> [--skip-tab 1]
node bench/lyricsync.mjs --assign-eval | --synthetic | --score <gp4/5> --audio <mp3> [--stems <split dir>]   # syllable-timed lyrics from a score (docs/SCORE-AUDIO-LINK.md)
node bench/scorelyrics-e2e.mjs --score <.gp/.gpx/.gp5/.musicxml/.mxl> [--expect <lyric line regex>] [--audio <mp3>]   # lyrics from the score in the real app (score alone, then linked)
node bench/lyricsxml.mjs --corpus <music21/corpus> --truth <truth.json> [--show N]   # MusicXML lyrics vs music21 (448 files)
```

`scoretab.mjs` writes each GuitarSet track's "score" from its own annotation (16th grid at the file's
tempo, strings as played), optionally spoils it (`--flip`: notes on another string; `--wrong`: dropped /
a step off / extra), links it to the recording and scores the shipped Guitar → Tab against
scoreInformedTab (Recording / Balanced / Score) with the guitarset.mjs Tab F1. `stemscore.mjs` renders
the comp, bass and every drum part of 8 songs as stems and spoils 20 % of each part's bars in the score;
a good comparator flags exactly those bars. Results: docs/SCORE-AUDIO-LINK.md.

## Song structure from lyrics (2026-12-06)

```
node bench/lyricsections.mjs --split dev|test|real [--variants audio,words,asr,labels] [--opts '{"lineSim":0.5}'] [--seeds 1,2] [--show] [--dump] [--sims]
node bench/lyricsections-e2e.mjs [--out <dir>]     # 🔎 Detect sections uses the aligned lyric sheet, in the real app
```

`detectSections` (audio only) vs `sectionsWithLyrics` with three kinds of lyric: `words` (the lines'
text and times, stanza breaks kept), `asr` (what a speech model might write: 15 % words substituted,
8 % dropped, 5 % inserted, ±0.35 s, 10 % of lines run together, no stanzas) and `labels` (a sheet that
names its sections). Synthetic songs: dev = seeds 0–23, test = seeds 1000–1023, half of them with the
verse and chorus on the same chord loop. `real` = Heart-Shaped Box, Black Cow, Hotel California
rendered from their Guitar Pro files, truth = the files' markers. Metrics: boundary F ±3 s, role
accuracy every 0.5 s (7 roles), verse/chorus accuracy. Audio results are cached in `bench/.cache`
(delete `lyrsec-*` after changing detectSections). Results: CLAUDE.md "Song structure from lyrics".

## Drum transcription on real drums (WPO-ADT-001)

`adt.mjs` scores drum transcription against **E-GMD** (CC BY 4.0: a human drummer on a Roland
TD-17, rendered through 43 kits, MIDI with velocities). Build the 42-track subset once
(`python3 -I scripts/egmd_subset.py <dir>`, ~100 MB, read out of the 96 GB archive with HTTP
range requests), then:

```sh
node bench/adt.mjs --data <dir> --split test --variant adt     # transcribeDrumEvents (the §4 interface)
node bench/adt.mjs --data <dir> --split test --variant base    # transcribeDrums, 3-class NMF
node bench/adt.mjs --data <dir> --split test --variant full    # + the WO-5 full-kit classifier
node bench/adt.mjs --data <dir> --variant file --est oaf.json  # an external system (scripts/oaf_drums_baseline.py)
python3 ../scripts/adt_mireval_check.py est.json               # (after --dump est.json) harness == mir_eval
```

Metrics, the class map and the baseline table: `docs/DRUM-TRANSCRIPTION.md`. Tune on `dev`; run
`test` once.

The drum model (Magenta O&F drums, `models/oaf-drums/`) in Node on onnxruntime-web 1.23.2 — set up
`npm i onnxruntime-web@1.23.2` in a scratch dir — and in the real app:

```sh
node bench/adt.mjs --data <dir> --split test --variant onnx --ort <dir with onnxruntime-web@1.23.2> [--model m.onnx] [--opts '{"chunk":600}']
node bench/drum-model-e2e.mjs --wav <dir>/drummer7/session2/112_jazz-fusion_96_beat_4-4_28.wav [--ua "<iPad UA>"]
node bench/drum-audio-e2e.mjs --wav take.mp3 [--ua "<iPhone UA>"]   # 🥁 Drums in the Audio panel (a drum file uploaded on its own)
```

## Scan a digital PDF (text layer)

`scan-pdf-e2e.mjs` drives the real app in headless Chromium with a score PDF: PDF.js 3.11.174 is served locally at the
cdnjs URLs the app uses (from `tests/node_modules/pdfjs-dist`). It checks the text-layer status line, that no OCR model
or runtime was fetched, the expected chords on the page and in the review list, the PDF's title / tempo / meter (in the
MusicXML export) / sections (in CSMPN), no console errors, and with `--ocr` the one-tap switch to OCR and back.

```sh
node bench/scan-pdf-e2e.mjs --pdf Room_335.pdf --expect "Dmaj7,C#m7#5,Bm7" --meter 3/4
node bench/scan-pdf-e2e.mjs --pdf Revelation.pdf --section "Pre-Verse" --ocr
```


## Whisper on vocal stems (`whisper/`)

Speech recognition as a source of timed lyric lines for song structure — measured, not shipped. See `whisper/README.md` and `docs/WHISPER-BENCH.md`.

## Lyric line timing (`lyricalign.mjs`)

How well `alignLyrics` times a pasted lyric sheet on a vocal stem. Truth = each line's first syllable in the Guitar Pro
lyric files and the Bach chorales; the stem is rendered from those notes (drifting tempo, breaths between most lines).
Conditions clean / bleed / backing; GP songs and chorales reported separately. See CLAUDE.md, "Lyric line timing".

```sh
node bench/lyricalign.mjs --split dev [--conds clean,bleed,backing] [--opts '{"alignParams":{"sig":0.45}}'] [--show] [--chorales 24]
node bench/lyricalign.mjs --split test --engine /path/to/old/engine.tsx   # the previous configuration
```

`scanflow-e2e.mjs` — the scan → chart → Chord Sheet Maker Pro flow on a phone-sized window (2026-12-18): text layer with
drawn ♭ rebuilt, the review list (To review, approve all, toast, done card), Key G transposes (G6, never G♯6), ✎ Edit adds a
chord on an empty beat and a section at a bar, "Open in Chord Sheet Maker Pro" writes `csm:handoff:v1` with the key, edit
and section, no horizontal overflow, no console errors:
```
node bench/scanflow-e2e.mjs --pdf <piano-vocal.pdf> [--width 390|820|1366] [--out dir]
```

`realpairs.mjs` — the chord decoder on 57 REAL recordings against the band's own charts (2026-12-24; numbers in
`docs/SYNHARMONICS-V2.md` §10). Needs the owner's private folder (`audio/`, `charts/`, names in `realpairs.json`) and
ffmpeg; never commit the folder or its caches. Links first (gate 0.6 / 0.06), then the decoder, 4 processes, cached:
```
node bench/realpairs.mjs --dir <private folder> --links
node bench/realpairs.mjs --dir <private folder> --split dev|test --variants v1,full,chart,basic [--per 1]
node bench/realpairs.mjs --dir <private folder> --split dev|test --variants chart,net,split,splitNet [--without "Song A,Song B"]   # net = with the trained chord model (docs §13); --without = also without songs it may have learned from
```

`realsweep.mjs` — tune decoder options on the DEV half of the same recordings (docs §11); never reads the test half:
```
node bench/realsweep.mjs --dir <private folder> --sets '{"base":{},"cp":{"changePenalty":0.6}}' [--front '{"trebleBlend":1}'] [--per 1]
# a chord model's outputs as evidence: <dir>/cache/cm/<name>-<i>.npy (frames × 100, engine CHORD_MODEL.heads) → sets with "net": "<name>" ("a+b" averages two)
```
`--src mix | other | other+bass | other|bass | both | app` reads the record's separated stems instead (`stems/<i>-<role>.f32`, 16 kHz mono, made with
`split-file.mjs`); `both` = mix and stems blended, `app` = the band chart `chartsFromStems` returns (docs §12).

## Tab from a separated track, tracks from the Stem Splitter app (2026-12-25)

```
node bench/stemtab-e2e.mjs --good <six stem WAVs, strong guitar> --thin <six stem WAVs, weak guitar> [--width 390]
node bench/appstems-e2e.mjs --good <six stem WAVs> [--extract <Guitar-Piano-Audio-Stem-Extract>] [--tab 1]
node bench/appstems-real-e2e.mjs --site <folder with that app's build + model> --clip <~10 s mix.wav>   # both real apps, ~90 s
```

## Clean up (`cleanup/`, `cleanup-e2e.mjs`; results in `docs/CLEAN-UP.md`)

- `cleanup/reading.mjs` — chords and guitar notes as recorded / damaged / damaged-then-cleaned, through `clean-core.js`. Needs the band-mix clips and `ort/` of
  `stemcompare/README.md`: `STEMCMP=<folder> node cleanup/reading.mjs [--part 0/4] [--only none,hum-6,room-6] [--no-tab]`, then `--sum`. ~20 s per clip and damage with tab.
- `cleanup/detect.mjs <folder with list.json>` — what is offered on clean recordings, and what is caught at which level; then `--sum`.
- `cleanup-e2e.mjs [--width 390] [--shots <folder>]` — the whole flow in the real app; makes its own recordings (~1 min).

## Splits that survive (`splitsurvive-e2e.mjs`; rules in `docs/SPLITS-SURVIVE.md`)

- `node bench/splitsurvive-e2e.mjs [--width 390 --height 844] [--shots <folder>]` — pause, resume, another tab, a page that is really crashed, reopen, delete, no storage; four
  visitors side by side, a fast stand-in for the AI runtime, ~75 s. `--real 1` = the real runtime and model (~15 min).
- `split-mem-e2e.mjs --fake 1` — the memory curve without the model's heap, for before / after comparisons (repeat runs: they differ by tens of MB).

`chordmodel-e2e.mjs` — the 🎯 chord model in the real app: listens once per recording, off / on without listening again, Skip, another file
opened meanwhile, split tracks, a model that can't load:

```
node bench/chordmodel-e2e.mjs --a <record.wav> --b <another.wav> [--stems <folder of stem WAVs>] [--width 390]
```
