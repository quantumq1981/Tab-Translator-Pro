# SynHarmonics Engine v2.0 → Tab Translator Pro: isolated-stem chord recognition

**Status:** shipped 2026-10-21 as the default Audio-panel chord decoder (`analyzeAudioChords`,
`engine.tsx`). The legacy decoder is one option away (`engine: "v1"`).

This document maps the *SynHarmonics Engine v2.0* specification (the critical review of the
v1.0 proposal) onto this app's hard constraints and records what was measured. The rule taken
from v2.0 §0.3 / §8 is that **accuracy claims must be falsifiable**. Every stage below was kept
only if it measurably improved a held-out benchmark, and one stage that didn't is shipped
opt-in rather than default.

---

## 1. Constraints that shape the mapping

| v2.0 assumption | This app | Consequence |
|---|---|---|
| VST/standalone, ONNX Runtime CPU, TCN ≤ 5 M params trained on Billboard/RWC | zero-dep, zero-server static site; iOS Safari first; no WASM threads (no COOP/COEP on GitHub Pages); no annotated audio to train on | Stage C uses the **deterministic, published baselines** v2.0 names as its reference (NNLS chroma + HMM), not a learned TCN |
| Streaming, causal + display modes, latency budget | Decodes **files** (stems), off-thread in a Worker | Display mode only. Non-causal (bidirectional) inference is free. |
| Elastic PLL beat grid + downbeats | Ellis DP beat tracker exists; pure-DSP downbeat cues measured near-chance (CLAUDE.md) | Beat grid reused, **subdivided ×2**; no downbeats |
| Guitar/piano fingering DP (Stage E) | The Audio panel recognises chords; fingering is not part of recognition accuracy | Out of scope for this change (see §6) |

## 2. The system contract (v2.0 §0)

`analyzeAudioChords(pcm, sampleRate, opts)` → `{ events, bpm, beats, key, tuning, method }`.

Each event is `{ symbol, midis, startSec, durSec, confidence, prob, alternatives[], ambiguous }`:

- `prob` is the calibrated posterior mass of the label, averaged over the event's beats.
- `confidence` is `1 − H(p)/log K`, the v2.0 §4.3 normalised entropy.
- `alternatives` are the next three labels by posterior, each with a playable voicing.
- `ambiguous` is `prob < 0.4`.

The event shape is a superset of the v1 event shape, so the chart, all six exporters and the
Chord Sheet Maker Pro handoff consume it unchanged.

## 3. What was built, stage by stage

### Stage A: front-end (`resampleTo`, `logFreqSpectrogram`, `nnlsChromagram`)

1. **Anti-aliased resampling.** A Kaiser-windowed sinc (β 8.6, cutoff 0.85 × the lower Nyquist)
   replaces the box-average decimator. That decimator let a 15 kHz tone alias into the chroma
   band at −3 to −10 dB; the sinc suppresses it by more than 40 dB.
2. **Log-frequency spectrogram** at 3 bins per semitone, D1–B7, using a 0.25 s window (nearest
   power of two) and 0.1 s hop. Two real STFT frames are packed into one complex FFT.
3. **HPSS in log-frequency.** Median filters run over 0.6 s in time and 13 bins in frequency.
   This is about 10× cheaper than the linear-frequency version. The legacy 2.5 s time kernel
   smeared fast changes; 0.6 s was swept on the dev split.
4. **Global tuning.**
   - **Estimate:** parabolic-interpolated spectral peaks, combined as a circular mean (±1.5¢
     accuracy across ±48¢).
   - **Reliability:** the circular resultant R. In-tune instruments read 0.6–1.0; vibrato
     vocals read 0.04–0.3.
   - **Shrinking:** the compensation is scaled by that reliability, so a singer's drift doesn't
     move the grid.
   - **Why not the spectral-phase method:** Chordino's phase-of-period-3 estimator was
     implemented first. It had a **−11¢ bias** caused by the linear-to-log fold, so it was
     replaced.
5. **NNLS approximate transcription** (Mauch & Dixon 2010):
   - **Dictionary:** a harmonic-series note dictionary (s = 0.8, 16 partials), solved per frame
     by Lawson–Hanson active-set NNLS on the Gram matrix.
   - **Bass:** the lowest note at ≥ 40 % of the frame's strongest, blended with a register
     profile. A **sub-octave guard** requires spectral energy at the candidate's own
     fundamental, because NNLS can activate a phantom note an octave below.
   - **Treble:** an even blend of NNLS activations and raw harmonic salience (see §4 for why).

### Stage C: harmonic posterior (`chordStatesV2`, `hmmChordDecode`)

- **State space:** root × quality (the 22 engine qualities, or 15 with Simple mode). Two kinds
  of slash chord are states in their own right, not post-hoc relabels:
  - **inversions:** every chord tone in the bass, for triads, 7ths and sus chords;
  - **foreign-bass slash chords:** major or minor triads over any non-chord-tone bass (`D/C`,
    `Bb/C`, `F#m/G`).
- **No-chord state:** reached through a dB gate relative to the 95th-percentile level. A short
  silence (< 1 s, such as a staccato chop) gets a *flat* emission, so the HMM carries the
  surrounding chord across it.
- **Emission:** treble cosine to the template, plus a bass vote, minus three priors (rarity
  `rank`, inversion, foreign slash), minus a power-chord prior, plus an optional diatonic key
  bonus.
- **Decoding:** Viterbi gives the label sequence; forward–backward gives per-beat posteriors.
  The "stay or jump anywhere" transition makes both O(T·S).
- **Calibration:** the temperature τ = 0.05 was fitted on the dev split. Held-out ECE is
  **5.2 %**.

### Stage D: symbolic context (`repetitionSmooth`, opt-in)

Repetition-aware chroma smoothing (Mauch, Noland & Dixon 2009) is v2.0 §5.3's "structural block
conditioning" without a model. Bidirectional context, the other half of §5, comes from
forward–backward. **It is shipped opt-in** because it did not clear the bar on held-out data
(§5).

### Stage B: structural clock

The existing Ellis beat tracker is kept. Ellis's TPS2/TPS3 metrical-level scoring was tried for
tempo-octave errors. Acc2 moved only from 18/28 to 19–20/28, so it was not shipped. Sections
remain in `detectSections` (unchanged).

## 4. Benchmark (`tests/bench`, see its README)

- **Stems:** 28 comp/rhythm tracks from 25 Guitar Pro songs, rendered as isolated stems.
  Guitar parts use exact-pitch Karplus–Strong strings, piano parts an inharmonic additive model,
  organ parts drawbars.
- **Conditions:** five per stem: clean, 20 dB noise, room (RT60 1.4 s), +40¢ detune, and drum +
  bass bleed.
- **Ground truth:** the notated voicing as named by the engine's oracle.
- **Splits:** **even indices = dev** (all tuning), **odd = test** (reported).
- **Metrics:** MIREX-style, at 10 ms frames.

**Held-out test split, all five conditions (70 stem-renders), app resampling chain:**

| decoder | root | majmin | sevenths | exact pcs | bass | seg |
|---|---|---|---|---|---|---|
| v1 (HPSS chroma + Viterbi, shipped before) | 54.3 | 47.0 | 42.0 | 38.3 | 42.5 | 72.0 |
| **v2 (shipped)** | **75.6** | **76.3** | **69.9** | **65.0** | **74.8** | **80.7** |

Dev split: v1 58.2 / 47.7 / 42.9 / 39.4 / 44.3 / 73.6 → v2 76.4 / 77.6 / 72.5 / 65.4 / 81.5 / 82.2.
Under +40¢ detune, v1 majmin falls to 42.1 while v2 holds 79.8.

**Ablation on the held-out split** (each row removes one component from the full default):

| configuration | root | majmin | sevenths | pcs | bass | seg |
|---|---|---|---|---|---|---|
| full v2 | 76.0 | 76.8 | 70.0 | 65.1 | 74.8 | 80.7 |
| treble = NNLS only | 74.0 | 73.5 | 66.0 | 62.5 | 74.9 | 80.2 |
| − NNLS (salience only) | 74.6 | 74.9 | 68.8 | 64.1 | 68.9 | 80.9 |
| − HPSS | 74.6 | 75.5 | 69.4 | 63.9 | 72.8 | 80.3 |
| − tuning compensation | 74.4 | 74.3 | 66.6 | 61.9 | 74.8 | 80.5 |
| − lowest-note bass | 74.7 | 76.7 | 70.0 | 65.1 | 69.0 | 80.9 |
| − sub-octave guard | 75.8 | 76.6 | 69.8 | 64.6 | 57.0 | 81.2 |
| − inversion states | 64.9 | 69.0 | 63.0 | 57.1 | 65.8 | 81.0 |
| − foreign-bass slash states | 74.1 | 74.9 | 68.0 | 63.2 | 74.6 | 80.9 |
| − power-chord prior | 75.9 | 75.4 | 68.5 | 63.8 | 74.8 | 80.5 |
| − beat subdivision | 73.5 | 74.6 | 67.7 | 62.5 | 72.8 | 78.4 |
| − short-gap carry | 75.5 | 76.3 | 69.5 | 64.6 | 74.2 | 79.3 |
| + Stage D repetition | 76.2 | 78.0 | 70.8 | 65.8 | 74.5 | 79.4 |

(This table uses the box decimator; the 75.6 row above uses the shipped sinc resampler.)

## 5. Findings worth not re-deriving

- **NNLS alone is not the win.** NNLS removes phantom overtones: a Bb's 3rd harmonic stops
  reading as F. But it also explains a triad's *real* 5th as its root's 3rd harmonic, which
  costs the 7th/extension detail. Blending the treble with raw salience beat NNLS-only on held
  out by **+3.3 majmin and +4.0 sevenths**. The bass stays pure NNLS, which is worth +6 bass
  accuracy over salience.
- **The largest single gain is modelling inversions as HMM states**: root +11, majmin +8 on held
  out. Next come the sub-octave guard (+18 bass), the lowest-note bass (+6 bass), tuning
  compensation (+3.4 sevenths), beat subdivision (+2.5 root, +2.3 seg), foreign-bass slash
  states (+1.9 root) and the power-chord prior (+1.4 majmin).
- **Stage D is a trade, not a gain.** On both splits it adds about +1 sevenths and costs
  −1.0 to −1.3 segmentation. On the original, shorter-context version, a 12-bar blues lost
  6 points because bars sharing a groove but not a chord borrowed each other's evidence. It
  stays opt-in (`repetition: true`).
- **Frame-grid decoding** (Chordino-style, no beats) was tried to decouple chords from tempo
  errors. The subdivided beat grid still won by about 1 point, even with imperfect beats.
- **Whitening hurt.** Chordino-style spectral whitening cost 6–8 majmin points here, so it is
  off by default (`whitenBins`).
- **Two benchmark bugs were caught by the engine itself.** The tuning estimator read clean
  synthetic guitars at −12¢, which exposed a Karplus–Strong delay-length error in the renderer.
  A separate check found the piano inharmonicity was set backwards (high B in the bass). Both
  were fixed and the whole corpus re-rendered before any number above was taken.

## 6. Not done, and why

- **A learned acoustic model (TCN) and re-ranker (Transformer).** There is no annotated audio to
  train on from this environment, and the iOS/Pages wall applies. The drop-in point exists: a
  learned front-end only has to emit the same `{chroma, bass}` frames, and `hmmChordDecode` is
  model-agnostic.
- **Causal / streaming mode.** The app decodes files.
- **Stage E fingering DP.** This doesn't change recognition accuracy. It is the natural next
  step for giving audio-derived charts a `{tab}` block, since audio events carry no frets today.
- **Downbeats and tempo octave.** Measured limits; see CLAUDE.md.

## 7. Honest limits

- The benchmark stems are synthetic. Absolute numbers are optimistic; the deltas are the read.
- On real **vocal** stems the decoder correctly reports low confidence (half to two thirds of
  events flagged on the repo's three vocal stems). It is not a vocal-harmony transcriber; that remains the basic-pitch "Voices
  (ML)" path.
- Heavy bleed is the hardest condition (majmin 73.0 on held-out). Cleaner stems help most.

---

## 8. v2.1: batch review, Auto, stems, live capture (2026-10-22)

### Batch review + ⚡ Auto
- **`ChordReview`** now gives each uncertain chord a checkbox and a radio-style choice among
  its candidates (the detected label plus up to three ranked alternatives). The toolbar has
  **☑ Select all / ☐ Clear**, **✓ Commit selected (n)** and **✓✓ Commit all (n)**. A commit
  goes through the pure engine helper `commitChordChoices`. It can only choose among the
  decoder's own candidates, swaps in the chosen voicing, and keeps the replaced label one tap
  away.
- **⚡ Auto** (`autoResolveChords`, remembered per device) commits the decoder's own best
  choice for every uncertain chord, so nothing is left pending. Those rows stay listed as
  "auto" and can still be changed. Switching Auto off (`reopenAutoChords`) re-queues them but
  keeps anything the user committed.
- **What Auto can and cannot do, measured:**
  - Uncertain chords are about 10–12 % of the timeline.
  - Their top choice is right 34–40 % of the time; the right answer is among the alternatives
    another ~20 %.
  - So a perfect re-ranker could add at most about +2.5 points overall.
  - "Best match" therefore is the decoder's posterior MAP. Accuracy comes from the front-end,
    not from a second guesser.

### Measured and NOT shipped: a corpus chord language model
- **The model:** a transposition-invariant bigram, P(Δroot, q₂ | q₁), trained on the repo's
  Guitar Pro corpus and used as the HMM's jump weight.
- **Why the dev split looked good:** +1.4 majmin and +2.1 sevenths, but that was leakage. The
  model had been trained on the dev songs' own progressions.
- **Clean test:** retrained on non-benchmark songs only, it was neutral on dev and **−1.9 root
  on held-out**. The corpus (25 songs, jazz-heavy) is too small to generalise across styles,
  so it was reverted.

### Shipped: noise-floor rests
A rest under hiss or bleed is not silent, and its noise chroma was being named. In one
measured case an organ pad resting 54 % of the time scored 98 % clean but 43 % with 20 dB
noise, with every rest read as `Em7`. A beat-segment is now also a rest when it is ≥ 12 dB
under the loud passages **and** its chroma is flat (normalised entropy ≥ 0.97; noise reads
0.99–1.00, real chords 0.68–0.83). Results: dev +1.5 root / +1.7 majmin; held-out +0.3 root /
+0.6 majmin / +0.9 sevenths. Current held-out totals: **root 76.1 · majmin 77.0 · sevenths
70.9 · exact pcs 65.9 · bass 74.7 · seg 80.7**, calibration ECE 5.6 %.

### Stems → per-instrument charts (`chartsFromStems`, engine, pure)
- **One shared beat grid** is tracked on the drum stem (the clearest pulse), with a fallback
  to the harmonic stems. Every chart decodes on it and quantises with the same ♩=, so bar *n*
  is the same moment in every chart.
- **Charts:** Full band (harmonic stems), one chord chart per harmonic stem, the bass line and
  vocal melody (YIN notes), and drums (`transcribeDrums`, then `drumPattern`, giving a 16th
  grid and GM-drum MIDI).
- **Measured** (`tests/bench/stems.mjs`, 9 songs: comp + bass + drums):

  | input | root | majmin | sevenths |
  |---|---|---|---|
  | the mix decoded directly | 54.4 | 58.0 | 48.7 |
  | perfect stems | 76.3 | 76.4 | 69.5 |
  | stems with −12 dB cross-leakage | 65.1 | 67.5 | 60.2 |

  **Separation is the single largest accuracy lever on a full mix.**
- **Bass-stem fusion** (`bassFusion: true`) is opt-in. It was within ±1 point with perfect
  stems and cost 2–3 points with leaky ones, because a walking bass's passing notes pull roots
  off.
- **Drums use semi-adaptive NMF** (kick, snare and hat templates). A band-energy detector was
  tried first and failed for a physical reason: every drum reaches every band (snare precision
  27 %). On the rendered kit, at full rate: **kick F 98.4 · snare 96.9 · hat 98.7**. The same
  synthetic kit was used to tune and to score, so real kits will score lower. Soft ghost notes
  are not drawn. Run it on the full-rate stem; hats live above the 16 kHz analysis Nyquist.

### Separator (`stem-model.js` → `stem-worker.js` → `stem-model-core.js`)
- **Model:** SCNet via the vendored, MIT-licensed `@audio/neural-separate` bundle. Weights are
  13 MB int8 (MIT), from a pinned Hugging Face revision, **SHA-256-checked**, then cached.
  Every WASM session runs ONNX Runtime Web **1.23.2** (plain build, pinned jsDelivr URL); only the
  library's WebGPU path uses its bundled 1.30.0. ORT ≥ 1.24 ships Abseil 20250814, which Safari's
  JavaScriptCore miscompiles ("Could not find OrtValue with name '…'" at session creation,
  microsoft/onnxruntime#33426); 1.23.2 separates bit-identically (`tests/bench/ort-pin.mjs`).
- **Published MUSDB18 SDR:** vocals 9.9 · drums 9.4 · bass 8.4 · other 6.2. That is the
  htdemucs class; htdemucs's own weights are research-only, so they are not used. Moises' models
  are proprietary, so "matches Moises" cannot be claimed or measured here. This is the best
  openly-licensed model of its size.
- **Execution:** WebGPU when available (never on Safari / iOS — ORT's WebGPU builds stall WebKit's
  optimising WASM tier, microsoft/onnxruntime#26827), else single-thread WASM (no COOP/COEP on
  Pages). It runs in a module Worker, in 60 s blocks with 1.5 s cross-faded context to bound memory
  (30 s blocks and a 2.8 s-window model in low-memory mode, the default on iPhone/iPad).
- **4 stems only:** guitar and keys are not split (no openly-licensed model does that). Import
  Moises stems for those.
- **Verification:**
  - Done here: the full browser flow was exercised end-to-end with a stub model (worker,
    progress, tabs, mixer, WAV download, stem import, mic capture).
  - **Not** done here: the model itself, because Hugging Face is unreachable from the dev
    sandbox. It is the device check that remains.

### Live capture instead of link downloading
`🖥 Capture a tab` (getDisplayMedia, desktop Chrome/Edge) and `🎙 Record` (microphone) record
raw PCM of what the device is playing and feed the same pipeline as a file.

A "paste a YouTube/Spotify link" downloader was deliberately **not** built:
- Spotify streams are DRM-encrypted.
- YouTube's terms bar downloading its streams.
- A zero-server page cannot fetch either without a server running stream-extraction tooling.

A DRM-protected tab may capture as silence; the panel says so rather than failing quietly.


## 9. Chord vocabulary: Chart / Basic / Full (2026-10-25)

Owner report: audio decodes read as 6/9, sus2 and slash chords over unfamiliar basses. Measured on the
repo's real stems, 6/9 was 0–1.3 % of decoded time; slash chords were 21–43 % and sus2 6–7 %. The cause
is the Stage C design itself: inversions are states, so the lowest sounding note names the chord, and on
a vocal stem that is often the 3rd or 5th sung by the lowest voice.

`CHORD_VOCABULARIES` (engine) defines, per vocabulary, the allowed qualities, the inversions that are
written, the inversions that are decoded but written in root position (`hidden`), and the allowed
foreign basses. `chart` is the UI default; `full` stays the engine default (unchanged behaviour).

| truth named by | split | full | chart |
|---|---|---|---|
| full oracle | dev | 77.8 / 79.8 / 74.2 / 66.9 / 81.8 | 74.4 / 77.0 / 70.9 / 63.6 / 79.2 |
| full oracle | test | 75.6 / 76.5 / 70.6 / 65.8 / 74.5 | 73.4 / 74.8 / 69.9 / 64.5 / 66.2 |
| chart vocabulary | dev | 73.7 / 73.7 / 67.8 / 63.0 / 72.3 | 76.9 / 77.7 / 71.7 / 66.9 / 76.4 |
| chart vocabulary | test | 74.9 / 75.1 / 68.3 / 65.4 / 60.6 | 73.7 / 74.7 / 68.6 / 65.4 / 69.3 |

(root / majmin / sevenths / pcs / written bass, 28 tracks × 5 conditions.)

Findings that shaped it:
- Removing inversions from the state space cost −4.9 root on dev: a 5th in the bass then picked the
  wrong root (`Dsus4/A` → `A7sus4`). Hidden inversion states fix it (−0.3).
- Hiding EVERY chord-tone inversion is wrong too: a C6/9 over a C bass then read `Am7`, and C–D–G over
  C read `Gsus4`. The 3rd of m7/m7♭5 and the 4th of sus4 are not hidden: the bass is the natural root.
  In the corpus those voicings are tonic I6 chords (Cheryl, Anthropology), so the bench's vocabulary
  truth (`relabelForVocabulary`) reads them from the bass too.
- 6/9 → maj9 (owner's convention): `writeAs` detects `6/9` / `6` and writes `maj9` / `maj7` (setting
  `sixNine`: maj9 | maj7 | triad). Plain triads aren't promoted (maj7+maj9 time 4.6 → 7.7 % on the
  corpus); vs `triad`, +1.6…+3.2 dev, +0…+0.4 held-out at the vocabulary level.
- `dim` stays in chart (−0.8 root without it); `6`/`m6` add nothing measurable; restricting foreign basses
  to F/G, Bb/C, D/C, Am/G costs nothing.

Tools: `bench/vocab.mjs` (decoded-vocabulary histograms, `--real` for the repo's audio),
`bench/vocabdiff.mjs` (where a vocabulary gains/loses root vs full), `run.mjs --gtvocab chart`,
`bench/vocab-e2e.mjs` (the picker in the real app).

### 9.1 Every chart, and m11 (same day)

The owner's screenshot showed `E6/9/C#` "all over the place" — produced not by the audio decoder but
by the notation oracle, which names file imports, Voices (ML), Guitar → Tab and transposed charts. So
the vocabulary is now a naming pass over any chart (`respellScore`, run last in ChartPanel), `m11`
joined QUALITIES (oracle unchanged: 0 of 100,179 corpus names moved), and vocabulary-mode `recognise`
gained a bass filter, a bass-rooted tie-break, a no-invented-notes guard and sus2/add9 → triad.
The audio decoder gained too (vocabulary-level held-out +1.1 root / +1.0 majmin / +1.1 sevenths).
Full detail and numbers: CLAUDE.md, "Chord vocabulary".

## 10. Real records: the band's recordings against its own charts (2026-12-24)

Until now almost every chord number came from synthetic stems. `tests/bench/realpairs.mjs` scores the decoder on 57 real
recordings of songs the owner's band has charts for. The audio and the charts are the owner's private copies: the repo
holds only the file names (`realpairs.json`) and the scores.

**Truth** = the chords in the chart's PDF text, placed on the recording by the score ↔ recording link (Sheet mode) and
reduced to the Pro vocabulary. A pair counts only if the link matches ≥ 0.6 and beats the best wrong key by ≥ 0.06;
that gate was fixed before any decoder score was read. 51 of 57 pass (out: Play That Funky Music, Hella Good, Diggin' On
James Brown, I Feel Good, Cissy Strut, Give It To Me Baby). Split by song: dev 24 songs / 25 recordings, test 25 / 26.

Test, **read once**, mean per song (% of time):

| | root | majmin | sevenths | exact notes | bass | seg |
|---|---|---|---|---|---|---|
| chance | 8.2 | 2.7 | 1.0 | 0.6 | 8.4 | 20.5 |
| majority (Dm7, from dev) | 8.9 | 5.1 | 5.1 | 4.9 | 10.1 | 11.9 |
| v1 (HPSS chroma) | 57.2 | 33.9 | 22.6 | 19.8 | 52.6 | 62.5 |
| v2, Full names | 60.4 | 45.7 | 32.4 | 30.7 | 60.8 | 60.8 |
| **v2, Pro names (shipped)** | **60.7** | **48.8** | **33.1** | **31.5** | **61.3** | **60.7** |
| v2, Basic names | 60.7 | 49.0 | 33.3 | 31.9 | 62.7 | 61.4 |

Dev, same order: chance 8.1 / 3.0 / 1.4 / 0.7 / 8.4 / 16.3 · majority 11.6 / 6.8 / 6.2 / 4.6 / 11.8 / 19.3 · v1 59.5 /
39.7 / 25.0 / 20.6 / 53.3 / 59.1 · Full 60.5 / 51.2 / 37.6 / 33.7 / 58.1 / 56.9 · Pro 61.1 / 52.9 / 38.8 / 34.8 / 61.9 /
57.8 · Basic 61.0 / 53.0 / 38.8 / 34.9 / 62.8 / 58.1. The synthetic bench reads 73.7 / 75.6 / 69.1 for the first three.

**How to read it.**
- v2 beats v1 on real records too: majmin +15, sevenths +10, bass +9 on test. Segmentation is ~2 points lower.
- The big gap to the synthetic bench is in the chord QUALITY (majmin −27, sevenths −36), not only the root (−13). Part of
  that is the truth: a band chart writes Dm7 where the record plays Dm, and a held chord where the record moves.
- Playback files made from the chart itself score best (Unchain My Heart 86 root / 86 majmin, Brandy 76 / 76).
  Sunday Morning (~21 root) is probably a bad link that got past the gate, not a decoder failure; it stays in the mean.
- The link and the decoder both read chroma, so songs with unreadable chroma are gated out: these numbers describe the
  readable part of the collection.
- Nothing was tuned on this set. Dev is free for that; test is now `test (seen)` for any later change.

## 11. Full records decode differently from isolated instruments (2026-12-24)

The §10 bench showed what goes wrong on real records: the band's charts move at ~21 chords a minute, the decoder changed 38
times (one-chord songs worst: Come Together 9 vs 33). Tuned on the dev songs only, with `tests/bench/realsweep.mjs` (cached front
end; paired differences with a standard error over songs; calibration columns; it refuses to touch the test half).

**`FULL_RECORD.decode`** (engine): `changePenalty` 0.5 (was 0.14) · Stage D repetition on, `threshold` 0.75 · `songPrior` 0.1 (one
more pass that leans toward the chords the song already used) · `temperature` 0.1 (percentages only; see below).

| | root | majmin | sevenths | exact notes | bass | seg |
|---|---|---|---|---|---|---|
| dev, before | 61.8 | 53.7 | 39.2 | 35.1 | 63.0 | 58.8 |
| dev, after | 67.8 | 61.7 | 48.6 | 44.5 | 70.1 | 71.4 |
| **test, before** | 60.7 | 48.8 | 33.1 | 31.5 | 61.3 | 60.7 |
| **test, after** | **66.6** | **56.8** | **37.4** | **35.2** | **67.4** | **67.8** |

(dev = mean per song, test = mean per recording; chance and majority rows in §10.) The test songs were used for no choice. They
were read twice for this change: 66.4 / 56.2 / 37.5 with the settings frozen, then again after the temperature was set on dev.
Changes a minute on dev 38 → 22 (truth 21); majmin better on 18 of 24 dev songs, worse on 2.

**Gated, because the same settings hurt an isolated instrument** (rendered dev stems, clean: majmin 81.5 → 76.3; bleed 73.0 → 67.5).
`isFullRecord`: ≥ 90 s long and ≥ 0.3 of the log-frequency spectrogram's energy below B2 (bass guitar + kick): dev records
0.40–0.95 but for one thin master (0.10, read the old way), rendered comping parts ≤ 0.24, isolated vocals ≤ 0.001. Everything
else — stems, clips, a decode with a linked score, an explicit `changePenalty` — is byte-identical to before.
`fullRecord: true | false` overrides it.

**Percentages.** With the higher change price the old temperature said 94 % where the root was right 69 % and emptied the review
list; 0.1 says 81 % (gap 14 points, 15 before this change) with 8 % of the time under 40 %. Still overconfident on real records.

**Measured on dev, not kept:** bass weight up (−2…−6 majmin) or down (±1), key weight up, inversion penalties, minimum chord length on
top (nothing), 2–4 × longer repetition context or more matches (±0.5), per-frame loudness normalisation (0), subtracting a chroma
floor (−2…−6), smoothing over beats (−1), NNLS-only treble (−11), longer HPSS (−1), a stronger or repeated song prior (less).

**Limits.** Sunday Morning (~21 root) is still probably a bad link. Sevenths stay low, partly because charts write Dm7 where the
record plays Dm. Splitting the song first: §12.

## 12. Splitting a real record first: use the mix AND the stems (2026-12-25)

The dev recordings were split with the app's own low-memory SCNet (`tests/bench/split-file.mjs`), then read with `realsweep.mjs --src …`
(Pro names, mean per song, 24 songs):

| read from | settings | root | majmin | sevenths |
|---|---|---|---|---|
| the mix | full record (§11) | 67.9 | 61.8 | 47.7 |
| guitar / keys stem alone | isolated stem | 57.4 | 51.7 | 36.3 |
| guitar / keys stem alone | full record | 62.7 | 58.7 | 43.2 |
| guitar / keys + bass stems, summed | full record | 67.5 | 62.6 | 47.5 |
| chord from guitar / keys, bass note from bass | full record | 66.0 | 63.1 | 49.8 |
| **mix and stems blended** | full record | **67.9** | **63.0** | **52.2** |

- **Stems instead of the mix gain nothing on real records** (§8's gain was on synthetic mixes); the guitar / keys stem alone is worse.
- `chartsFromStems` now treats a **split record** (a harmonic stem, bass, and vocals or drums, ≥ 90 s) that way: every chord chart gets the
  full-record settings, and the **Full band** chart reads the mix and its stems together (`_blendFrames`: each reading scaled to its own
  peak, then added). The app's own band chart on dev: root 57.4 → **67.2**, majmin 51.7 → **62.6**, sevenths 36.3 → **50.5**, chord changes
  42 → 24 a minute (truth 21); majmin better on 19 songs, worse on 4. Shown confidence 82 % vs 69 % right.
- `fullRecord: false`, shorter splits and splits without bass read as before. An isolated upload keeps the bass gate of §11: on 240 s rendered
  stems the full-record settings cost 83.2 → 78.6 majmin.

**Held-out songs, read once** (`realpairs.mjs --split test --variants chartOld,chart,splitOld,split`, 26 recordings; the mix rows are the
§11 numbers again):

| test | root | majmin | sevenths | exact notes | bass | seg |
|---|---|---|---|---|---|---|
| chance | 8.2 | 2.7 | 1.0 | 0.6 | 8.4 | 20.5 |
| majority (Dm7) | 8.9 | 5.1 | 5.1 | 4.9 | 10.1 | 11.9 |
| the mix, full record | 66.6 | 56.8 | **37.4** | 35.2 | 67.4 | 67.8 |
| Full band chart, before | 56.6 | 48.4 | 28.8 | 28.0 | 52.5 | 61.7 |
| **Full band chart, now** | **67.6** | **58.2** | 35.7 | 34.3 | 66.9 | 66.9 |

The repair of the split charts holds (+11 root, +10 majmin, +7 sevenths). **The dev gain over the unsplit record does not**: ±1–2 points either
way, and sevenths are lower, not higher. Splitting is for getting the parts, not for better chords; the Audio panel no longer says otherwise.
(The bench passes the record as `mix`; the app sums the four stems.)

## 13. A trained chord model as a second listener (2026-12-25)

Tuning the hand-built decoder on real records had flattened out (§11, §12). A small published network, run on the device, moved every number.

**The model.** Fold 0 of Jiang, Chen, Li & Xia, *Large-Vocabulary Chord Transcription via Chord Structure Decomposition* (ISMIR 2019; MIT, via the
PyPI package lv-chordia 1.1.0): a CNN + BLSTM, 466 k parameters, **1.9 MB** as fp32 ONNX (`scripts/chord_net_export.py`, equal to PyTorch to 4e-5,
byte-reproducible). Per ~23 ms frame it gives the probability of every triad, bass note, 7th, 9th, 11th and 13th. The checkpoint is a legacy pickle; the
script reads it as data with its own restricted reader, never `torch.load`.

**How it is used** (engine: `chordNetCqt` → `chordModelFromAudio` → `analyzeAudioChords({ chordModel })`): each beat's score for a chord = our own evidence
+ `CHORD_MODEL.weight` 0.03 × the model's mean log-probability of that chord's parts. The beats, HMM, repetition, vocabulary, key and review list stay ours, so
every setting and export works as before. A full record then uses `changePenalty` 0.6 and `temperature` 0.15 (`FULL_RECORD.withModel`). Without `chordModel`
the engine is byte-identical to before. Front end = librosa's `hybrid_cqt` in plain JS (mean difference < 0.01 % on two songs; < 1 s a song); the panel's 16 kHz buffer is enough.

**Held-out songs** (`realpairs.mjs --split test --variants chart,net,split,splitNet`, 26 recordings, 25 songs, Pro names). Settings frozen on dev, this configuration read
once. The split itself was read for §10–§12, so by the repo's rule the row is **test (seen)**; no choice was ever made on it.

| test (seen) | root | majmin | sevenths | exact notes | bass | seg |
|---|---|---|---|---|---|---|
| chance | 8.2 | 2.7 | 1.0 | 0.6 | 8.4 | 20.5 |
| majority (Dm7) | 8.9 | 5.1 | 5.1 | 4.9 | 10.1 | 11.9 |
| the record, before | 66.6 | 56.8 | 37.4 | 35.2 | 67.4 | 67.8 |
| **the record, with the model** | **71.5** | **67.7** | **50.3** | **44.3** | **73.8** | **72.6** |
| Full band chart of a split, before | 67.6 | 58.2 | 35.7 | 34.3 | 66.9 | 66.9 |
| **Full band chart, with the model** | **72.2** | **68.4** | **48.8** | **43.0** | **74.4** | **72.9** |

majmin per song +10.6 ± 2.6: 21 songs better, 1 worse. Dev (tuned on), same rows: record 67.3 / 61.3 / 48.5 → 72.6 / 68.7 / 54.4; split 66.8 / 62.1 / 50.8 → 72.2 / 68.2 / 55.4.

**Songs it may have learned from.** It was trained on 1,217 annotated songs. By title in the public Billboard index, plus the Beatles: 25 or 6 to 4, Birthday, Chain Of Fools, Come
Together (dev); Brandy, Easy, Make Me Smile (test). Its list holds codes, not titles, so there may be more. Without those: test 67.0 / 56.2 / 35.5 → **72.2 / 68.1 / 49.8**, dev
65.2 / 62.2 / 50.5 → 70.8 / 69.9 / 57.4. The gain does not come from them.

**Isolated instruments** (rendered dev stems, `run.mjs --variants v2chart,v2net`, majmin): clean 81.6 → 83.9 · noise 80.7 → 82.8 · room 76.5 → 81.8 · +40 ¢ 83.1 → 85.0 · drum + bass bleed 73.0 → 71.5. Mean
root +1.1, majmin +2.0, bass −1.4. So it is used for every chord reading in the Audio panel, not only full records.

**Percentages.** Dev: 81 % shown where the root is right 75 % (gap 10 points, 14 before).

**What the rest of the error is.** Our reading alone and the model alone name the same root 79 % of the time on dev, and there the chart agrees with them 82 % of the time. Wrong roots are mostly a 4th or 5th
away, i.e. the neighbouring chord. A good part of what is left is therefore the band's chart or its placement (Sunday Morning, one Uptown Funk), not the reader: don't tune against it.

**Measured on dev, not kept:** averaging all five folds (root ±0, majmin −0.4) · averaging three transposed readings (±0.2) · BTC (Park et al. 2019, MIT) instead (root −2.5, sevenths −16) or as well (−1) · any weight 0.02–0.1, 7th / bass /
extension weights 0–1.5 (all within 1 point) · the model alone, without our own evidence (sevenths −3…−7) · 12 s windows (−0.7 majmin). 23 s windows with 2 s of context equal the whole song at once. Sevenths swing ±4 between equal settings because two songs
flip between 7 and plain (Chain Of Fools, Moves Like Jagger): don't choose on that column. ChordMini's weights were left out: what they were trained on is not documented.

**Cost.** Node, app runtime, one thread: ~12 s for a 4–5 min song, ~265 MB for the whole process. Headless Chromium: ~6 s for 110 s. **Not tried on a real iPhone.** The evidence is kept per recording, so changing the key, chord names or chord length
doesn't listen again.

**With a linked score** it reads along too since 2026-12-25: `docs/SCORE-AUDIO-LINK.md`, last section. **Not done:** the link itself (which bar is where) still matches our own chroma.

