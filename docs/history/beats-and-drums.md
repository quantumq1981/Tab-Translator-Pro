# Beat grid, downbeats and drums

> Moved word for word out of `CLAUDE.md` on 2027-01-02. It records what was true when each section was written;
> where it differs from `CLAUDE.md` or the code, those win. File paths are from the top of the repo.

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
