# Guitar to tab

> Moved word for word out of `CLAUDE.md` on 2027-01-02. It records what was true when each section was written;
> where it differs from `CLAUDE.md` or the code, those win. File paths are from the top of the repo.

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
