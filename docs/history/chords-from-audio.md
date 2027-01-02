# Chords and key from audio

> Moved word for word out of `CLAUDE.md` on 2027-01-02. It records what was true when each section was written;
> where it differs from `CLAUDE.md` or the code, those win. File paths are from the top of the repo.

## Wave 3 #10 — chord-quality classifier (Phase 1, 2026-06-20)

The "AI second opinion" — built **iOS-first** and **dependency-free**, so it works in
the exact environment this ships into (mobile/tablet Safari on GitHub Pages).

**The contract (load-bearing — do not invert it):** the rule-based engine
(`recognise`/`QUALITIES`) is the **ORACLE** and the test oracle. The classifier is a
**confidence-gated second opinion** that can NEVER override a confident engine. The
arbiter `arbitrateChord(engineResult, chroma, {gate=0.75, minModel=0.8})`: if the
engine's Jaccard confidence ≥ `gate` → engine, full stop; only when the engine is
*unsure* is the classifier consulted, and it's adopted only if its own confidence >
`minModel` AND it differs. Otherwise the oracle stands. Pure + sync; returns
`{ result, source:"engine"|"classifier", secondOpinion }`.

**Why pure-JS matmul instead of `onnxruntime-web` (the iOS "get ahead" decision):**
GitHub Pages can't set `COOP`/`COEP` headers, so WASM threads (`SharedArrayBuffer`)
are unavailable — ORT would be single-threaded anyway. And the model is a single
linear layer (8×12 + bias), so it needs **no runtime at all**: `classifyChromaQuality`
rotates the chroma root-relative, max-normalises, and computes `softmax(W·x + b)`. This
is **identical in interface to an ONNX tensor pass** (`x[12] → {suffix, confidence}`),
so a real `.onnx` swaps in later by replacing ONLY that function's body — the arbiter,
the tests, and the future worker boundary stay unchanged. Weights are **embedded**
(tiny → offline-robust on iOS; the "fetch the .onnx asset" rule is for the heavy
future model).

**The model brain:** `scripts/train_chord_classifier.py` — a **dependency-free**
(stdlib-only, seeded) trainer. (The container it was written in had no numpy/sklearn and
couldn't pip-install, so it's hand-rolled; re-runnable to reproduce `CHORD_CLASSIFIER`. As of
2026-10-23 PyPI IS reachable from the cloud container — see "Audio → TAB engine".) It
synthesises root-relative weighted chromas with **realistic audio-ish augmentation**
(overtone bleed at the 5th/maj-3rd partials + dropped/spurious tones + per-sample gain)
and trains a model over the quality vocabulary. It grew in three steps: linear softmax
(8 classes, 89.5%) → 2-layer MLP over 14 qualities → **(Phase 3, 2026-06-20) a wider
2-layer MLP (tanh hidden 28 → softmax) over the FULL 22 engine qualities**
(`…add9·m(maj7)·6/9·9·m9·maj9·7♭9·7♯9`) → **~85% held-out, 22-of-22 canonical voicings
correct**. The MLP forward pass (`h = tanh(W1·x+b1); softmax(W2·h+b2)`) lives in
`classifyChromaQuality`; **swapping to ORT later means replacing only that body** — the
const shape (`W1/b1/W2/b2`), arbiter, readout and tests are the swap-stable boundary
(proven: these upgrades changed topology + vocab without touching any of them). On iOS
the pure-JS matmul is the *optimal* end state for a model this size — no WASM download,
no COOP/COEP wall, offline-robust — so ORT only earns its weight for a heavy future
(audio) model.

**Where it stands:** built, exported (`CHORD_CLASSIFIER`, `classifyChromaQuality`,
`arbitrateChord`), unit-tested (all 14 canonical qualities classify correctly), and
**wired DISPLAY-ONLY into the readout** (Phase 2 step 1, 2026-06-20): an `arb` memo in
`TabDecoderPro` runs `arbitrateChord(result, chromaVec)` on the live/selected chord and,
**only when `source==="classifier"`** (engine unsure < gate AND the model confidently
disagrees), renders a dashed "🤖 2nd opinion" line under the CONFIDENCE bar. It **never**
rewrites `symbol`/the chart — the displayed symbol stays `symbolOf(result)` — so the
validated corpus is still untouched (the transpile + contract tests pass unchanged). It's
browser-only render, so it wants a **device check** (does the line show on a genuinely
ambiguous voicing, hide on clean ones). Remaining: swap the pure-JS MLP for a real
`.onnx` (same shape) running via ORT in the Wave-1 worker — needs a non-CDN-blocked env
to fetch/test onnxruntime-web. `npm test` guards the engine pieces: each canonical quality classifies
correctly, root-relative works, and the arbiter contract holds (confident engine never
overridden; unsure engine + confident model adopts; `minModel` gate respected;
single/null bypass).

## Audio → CHORDS from an isolated stem (2026-06-20)

"Upload an isolated instrument stem → get a chord/note sketch." The owner's pro workflow
already splits songs into stems (isolated guitar/piano/bass, drums ducked) — and isolation
is exactly what makes audio→chords tractable (a full mix's drums/vocals/bass mud wreck the
chroma). Two regimes, both reusing what we already have:

- **Chordal stem** (rhythm guitar, piano comping) → **`transcribeChords`**: PCM → FFT
  (`_fft`, pure radix-2) → fold the spectrum into a 12-bin **chromagram** (`pcmToChroma`,
  with light octave/5th/maj-3rd **harmonic suppression** so overtones don't fake chord
  tones) → peak-pick (`chordFromChroma`) → the SAME `recognise` engine. `detectChord` is
  one frame; `transcribeChords` slides + collapses to timed `{ symbol, startSec, durSec }`.
  **Noise control (a real rhythm+lead stem flips the chord every frame otherwise):**
  an **energy gate** (low-energy frames → rests, not garbage), a **chroma average over a
  ~`smoothSec` window** before recognising (a strum / passing lead note can't flip the
  chord alone), and a `minDurSec` blip drop. The UI uses `hopSec 0.12 / smoothSec 0.5`.
- **Monophonic stem** (bass, lead) → the existing **`transcribeMonophonic`** (YIN) →
  the note line / root movement.

All pure + headless-tested (synthesized chords: C/Am/G7 detect correctly, a C-major
chroma peaks at C/E/G, a C→G buffer transcribes to both; `_fft` peaks at the right bin).
Tuned defaults: `suppress 0.3`, `pickThreshold 0.4` (0.45 suppression over-damped the real
3rd/5th → power chords). **The only browser-only step is the audio→PCM decode** (Web Audio
`decodeAudioData`, which also extracts the audio track from a **video** container), wired in
the **`AudioImport` component + "Audio 🎵" mode** (`TabDecoderPro.tsx`): the file `<input>`
has **NO `accept` filter** (same iOS lesson as the Guitar Pro upload — `accept` maps to UTIs
and GREYS OUT valid MP3/M4A/WAV on iOS; even `audio/*,video/*` left only video selectable,
so it's dropped and `decodeAudioData` validates instead — MP3/M4A/WAV audio + MP4/MOV video,
audio track extracted); upload → decode → mono + downsample to 16 kHz → analysis run
**off-thread** (`analyzeAudioOffThread` via `_engineRPC`, main-thread fallback) → a chord/
note timeline with playback + a live highlight. **Device-only verification** (decode +
playback can't be headless-tested). HONEST LIMIT: clean isolated stems = good editable
sketch; dense voicings / a full mix mislabel.

**Simple (no-extensions) mode — audio over-labelling fix (2026-07-08).** Polyphonic audio
(esp. **3-part vocal harmony**) lights 4+ pitch classes per frame, so `recognise` reaches for
9ths/6-9/maj9/etc. and a plain **G · Em · F · Am** chorus comes back as **Gadd9 · Em9 · Fmaj9
· Am9** mush (validated on a real isolated-vocal stem of "25 or 6 to 4"). Fix: `recognise`
gained an **opt-in `opts.maxRank`** that skips qualities above a `rank` (basic triads/7ths/6/
sus are ranks ≤14; the jazz extensions add9/m(maj7)/6-9/9/m9/maj9/7♭9/7♯9 are ≥15). **DEFAULT
is undefined → zero filtering, so the tab/PDF/GP/XML oracle stays byte-identical** (the whole
validated corpus is untouched — guarded by a test). It threads `recognise` → `chordFromChroma`
→ `transcribeChords`; the Audio panel's **△ Simple** toggle passed `maxRank:14`, collapsing the
over-labelled soup back to the real skeleton. (**Superseded in the UI on 2026-10-25** by the
Chart / Basic / Full chord-vocabulary picker — see "Chord vocabulary" below; `maxRank` still works.) This is the fast, honest half-fix for vocal
harmony; the real answer is polyphonic per-voice note transcription (a chord *label* still
can't name the 3 sung notes — that's the next build).

### Center-channel (vocal) isolation — score sung harmony from a full mix (2026-07-07)

For scoring **vocal harmony parts** without an external stem splitter: lead + backing
vocals are almost always mixed to the **center** (equal in L and R) while instruments are
panned to the sides, so isolating the center pulls a usable vocal stem — the classic
karaoke/azimuth trick, done right in the spectral domain, **zero deps / no model**.

- **`extractCenter(left, right, sampleRate, opts)`** (pure engine, reuses `_fft` + a new
  **`_ifft`** = conjugation trick): STFT (Hann, 75% overlap) → per-bin **center weight** →
  overlap-add ISTFT back to time. The weight is `coherence · phase^panExp` where
  `coherence = 2|L||R|/(|L|²+|R|²)` (→1 when the channel magnitudes match, →0 when the bin
  is panned to one side) and `phase = max(0, Re(L·conj R)/(|L||R|))` (→1 in-phase/mono,
  →0 out-of-phase); the kept spectrum is that weight × the mid `(L+R)/2`. `opts.minFreq`
  is a mild high-pass to trim centered kick/bass leak.
- **Feeds the SAME `transcribeChords`/`recognise` path** — an isolated vocal chart is just
  the existing Audio-mode pipeline run on the center-extracted signal, so Edit / all 6
  exporters / the Pro handoff work for free. No new plumbing.
- **UI (`AudioImport`, browser-only glue):** the decode path now keeps **both channels**
  (downsampled to 16 kHz) instead of pre-downmixing; a **🎤 Isolate vocals** toggle runs
  `extractCenterOffThread` (via `_engineRPC`, main-thread fallback — pure DSP, DOMParser-free
  so it's worker-safe) → the analysis buffer becomes the isolated center. Toggling re-runs
  without re-decoding (cached L/R). Playback stays the original mix (we only reconstruct the
  16 kHz analysis signal, not a full-rate stem).
- **Validated (`npm test`):** synthesized stereo with a **centered A4** + a **panned-left
  E4** → `extractCenter` keeps A (chroma pc9 > 0.9) and **drops the panned E** (pc4 < 0.15),
  and a purely centered signal reconstructs ~unchanged (energy ratio ~1.0, proves the ISTFT
  normalisation). Decode/playback stay device-only.
- **Edge-burst bug, fixed 2026-10-24.** Frames started at sample 0, so the first/last samples sat
  under only a window's near-zero tip and the overlap-add divided by ~1e-8. With the app's
  `minFreq: 100` high-pass that amplified the masked spectrum's leakage into a burst at the START of
  every isolated file: a 0.4-amplitude 110 Hz tone peaked at **1429** (44.1 kHz) / **41.7** (16 kHz),
  ~3× a guitar recording's whole energy. Frames now start `N−hop` before 0 and run past the end (same
  grid, interior unchanged; every sample gets the full overlap). The old identity test only looked at
  the middle of the signal; the new one checks the edges at 110/220/440 Hz with the high-pass on.
- **Not for Guitar → Tab (measured 2026-10-24, 30 GuitarSet tracks, the shipped int8 CRNN, fixed
  engine):** note F50 raw **83.27** → isolated **82.72** with the guitar centred, **82.72** with it
  panned (L 1 / R 0.35, where isolation also throws away 62 % of the guitar's energy). Meanwhile
  `harmonicClarity` went UP (0.676 → 0.683), so the **A/B clarity number does not predict tab
  accuracy** — it measures chord-shaped chroma, not whether notes survive. In a real mix it is worse
  than this test: isolation keeps the centred vocal/bass/kick and drops a panned guitar. For tab, use
  the raw recording or a separated guitar ("other") stem, with Isolate OFF.
- **HONEST LIMIT:** center extraction is an approximation — **centered non-vocal content
  (kick/snare/bass) leaks in**, and a mono file is a near-passthrough. True separation from
  any mix is an ML model (Demucs/MDX-class) = a Wave-4 bet against the iOS/Pages no-WASM-
  threads wall. This is the zero-dep 80/20 that works today on centered-vocal mixes.

#### A/B clarity — is isolation (or a heavy separator) worth it on THIS file? (2026-07-07)

Before betting on a 166 MB Demucs/MDX ONNX model, **measure whether even the free
center-extraction helps a given file** — that answer gates whether the ML path is worth
pursuing at all. **`harmonicClarity(samples, sampleRate, opts)`** (pure, reuses `pcmToChroma`)
scores how legible a signal's harmony is, 0..1: per energy-gated frame it takes the chroma's
**inverse participation ratio** `pr = (Σc)²/Σc²` (the effective # of lit pitch classes) →
`(12−pr)/11`, meaned over active frames. A clean chord concentrates energy in a few pcs
(high); drums/bleed/reverb spread it flat across 12 (low). It's a **RELATIVE** gauge — a
clean synth triad reads ~0.44 (spectral leakage sets a floor), noise ~0.19 — so the **delta**
between two versions of the same signal is the read, not the absolute.

- **UI (`AudioImport`):** a **⚖ A/B clarity** button (stereo files only) runs
  `harmonicClarityOffThread` on the raw downmix vs. the center-extracted signal and shows
  both + the % delta with a verdict: isolation helps here (worth 🎤, and if it's still not
  clean enough that's the case where a heavy separator might pay off) / isn't improving
  clarity (vocal not centered or already clean — a separator likely wouldn't help either).
- **Validated (`npm test`):** a clean triad reads higher than the same triad + broadband
  noise, noise reads lower than a chord, silence → 0, and the A/B on a **centered triad +
  left-panned noise** confirms `harmonicClarity(extractCenter(L,R)) > harmonicClarity(downmix)`
  — i.e. the metric detects isolation removing the panned mud.
- **Purpose:** this is the decision instrument for the Demucs question — run it on real
  material first; if center-extraction already clears the harmony, the heavy model isn't
  needed; if isolation helps but isn't enough, that's the evidence to justify the ML bet.

**Audio → editable chart + export (2026-06-20).** A chordal stem no longer dead-ends at a
timeline: **`audioEventsToScore(events, { bpm, beatsPerBar })`** (pure, tested) quantises
the timed chord events onto a beat grid → the SAME score shape every parser emits
(`source:"audio"`, carries voiced `midis` from `detectChord`/`recognise`). So the Audio
mode renders the recognised stem through the **full `ChartPanel`** — Edit, transpose,
**all 6 exporters, and the → Chord Sheet Maker Pro handoff** work for free. A **♩=bpm +
time-sig control** re-quantises live (no re-analysis) so the user lines the bars up; no
tempo *detection* yet (beat-tracking is the next DSP step). Tests: events at 120bpm →
`C G | Am` with correct beats, voiced midis carried, exports to CSMPN/MIDI, and the bpm
changes the bar count. Remaining: tempo/beat detection, and optional **two-stem fusion**
(a bass stem for the root + a chordal stem for the quality).

#### Killing the false N.C. bars (2026-08-01)

An audio-decoded chart came back littered with `N.C.` bars. Diagnosed against the real
Peg stem, they were **two unrelated bugs**, neither of them "the audio had no harmony":

**1. A sustain was exported as "no chord" (`audioEventsToScore`).** Bars were keyed off
chord **onsets** only, so every bar inside a multi-bar hold had no event and exported as
`N.C.` — at 160 bpm that was **9 of 14** N.C. bars. A bar with no onset but *covered* by a
sustaining event now carries that event at beat 0, flagged `held`. `scoreToCSMPN` then
collapses it to `%` (simile) via its existing prev-cell rule, and playback/MIDI/ABC
sustain instead of dropping to silence. A bar **no** event covers is still left empty —
genuinely unlabelled must stay honestly N.C. Unconditional (it's a data-loss bug, not a
feature).

**2. `recoverChordGaps`** (new, **opt-in** via `recoverGaps`; the Audio panel passes it) —
a guarded second look at the spans the main pass left unlabelled. Most are not silence:
the chord's 3rd/5th sat under `pickThreshold` (0.4) after harmonic suppression, or the run
lost the sub-`minDurSec` blip filter.

The **design mistake worth not repeating**: v1 averaged the chroma over the *whole* gap.
A gap is often 2–3 s and spans a chord CHANGE, so the average is a blend of two chords —
Peg's five surviving gaps scored **0.33–0.44** confidence, below any honest floor, and
recovered nothing. It now re-labels the gap **frame by frame** with the same smoothed
sliding window the main pass uses, then collapses runs; the constituent runs read
0.55–0.75. Guardrails (each revert-tested — removing it fails a specific test):
- the span must carry real sound (`recoverMinVoiced` of non-gated frames) → a rest stays a rest;
- the smoothing window is **clamped inside the gap**, so a neighbour's chroma can never
  bleed across the boundary and be re-emitted as "recovered";
- each run must clear `recoverMinConfidence` (mean Jaccard, 0.45) **and** last at least
  `minDurSec` — the *same* blip filter the main pass applies, so recovery can never emit a
  label the primary path would have discarded;
- only gaps ≥ `recoverMinGapSec` (1.5 s) are considered. A short gap just leaves the
  previous chord ringing — it never stranded a bar, so filling it buys nothing and costs a
  spurious change. **Without this guard Peg went 227 → 341 chord slots** (bars like
  `Bb7_Bb7_A7_A_E7sus4_Bb7_C7`) to remove five N.C. bars — unusable.

Measured on the real Peg stem (the user's own isolated-instrument split), both fixes:

| bpm | N.C. bars before → after | chord slots before → after |
|-----|--------------------------|----------------------------|
| 100 | 5 → **1**  | 227 → 233 |
| 110 | 6 → **1**  | 228 → 233 |
| 120 | 5 → **3**  | 227 → 232 |
| 140 | 11 → **3** | 233 → 236 |
| 160 | 17 → **5** | 239 → 243 |

~70–80% fewer N.C. bars for ~2% more chord slots, and **zero** remaining N.C. bars are
held-over — every survivor is a span where the chroma genuinely never settles (the label
flips every 0.26 s). **That is the honest floor: naming those would be inventing.** Do not
chase them by lowering the confidence floor or the min-duration — that is exactly the
chord-soup regression measured above.

### Beat tracking + beat-synchronous Viterbi decoding (2026-08-02)

The two things the audio decoder was missing that every serious chord-recognition
system has. Both pure DSP/DP — no model, no deps, iOS-safe.

**1. Beat tracking (`detectBeats`).** There was NO tempo detection: `audioEventsToScore`
quantised onto a grid the user dialled in by hand, so the whole bar structure hung off a
guess — the SAME Peg analysis gave 5 N.C. bars at 120bpm and 17 at 160bpm, identical
audio and chords. Classic Ellis pipeline: spectral-flux `onsetEnvelope` →
`estimateTempo` (autocorrelation × a log-Gaussian tempo prior, which is what stops it
locking to half/double time) → `trackBeats` (DP over onset strength + a log-ratio
tempo-deviation penalty). Reads **117.7bpm on Peg, whose .gp4 says 117** (0.6% error).

  **The load-bearing detail:** the onset envelope is normalised to **unit std**. That is
  not cosmetic — `tightness` trades onset strength against tempo steadiness, so they must
  share a scale. Un-normalised, a loud mix makes onset strength dwarf the penalty and the
  DP packs beats at half the period: Peg *reported* 117bpm while laying **685 beats in
  240s (=171bpm)**. Guarded by a test that asserts beat spacing matches reported tempo.

**2. Beat-synchronous chroma + Viterbi (`transcribeChordsBeatSync`).** The sliding path
labels each window independently and collapses identical neighbours — nothing in it knows
chords LAST, which is why an ambiguous span flips every 0.26s (`Bb7 · C#7 · Bb7 · E7 ·
Edim · Eb7 …`, no run confident). No confidence floor fixes that; the problem isn't the
threshold, it's that there's no continuity model. So: average chroma **between beats**
(`beatSegments`) and decode the whole sequence with **Viterbi** over (root × quality)
states plus a no-chord state (`viterbiChords`). Transition is uniform-except-self, so the
recursion is O(T·S) not O(T·S²). Every chord boundary lands on a beat by construction.

**3. Bass-register chroma for the ROOT.** `beatSegments` computes a SECOND chroma over
40–250Hz with no harmonic suppression. The summed full-spectrum chroma says which pitch
classes sound but not which is the root; the bass says exactly that. Emission = cosine to
the chord template + `bassWeight` × (bass evidence for that root). **Too much hurts** —
the bass walks and plays passing tones; measured optimum 0.15 (0.4 and 0.6 both regress).

**Measured — the honest way.** Ground truth is the real `Steely Dan - Peg.gp4` rhythm
guitar, **time-aligned to the MP3 with the existing DTW aligner** (confidence 0.70, well
above the 0.35 adoption bar), then sampled every 0.1s MIREX-style:

| method | covered | root % | majmin % | events |
|---|---|---|---|---|
| sliding window | 61% | 25.8 | 24.8 | 231 |
| **beat-sync + Viterbi** | **100%** | **38.7** | **35.8** | 226 |
| **+ key prior** | **100%** | **40.2** | **37.4** | 222 |
| **+ HPSS** | **100%** | **53.0** | **51.4** | 132 |

+50% relative root accuracy, +44% majmin, and full coverage. Tuned defaults
`changePenalty 0.08` / `bassWeight 0.15` come from sweeping both against that metric.

**Do not tune against "% of decoded time that is a chord the tune actually uses"** — that
metric *rewards over-smoothing* (one 62-second `Em7` scores brilliantly on it). It's why
the first sweep looked best at `changePenalty 0.28`, which produced 32 events for a
240-second track. Only the time-aligned frame-level metric distinguishes them.

**`analyzeAudioChords`** is the panel entry point: beat-sync with an automatic
sliding-window fallback when no pulse is found, returning `{ events, bpm, beats, method }`
— so **the ♩= control is filled in from the audio** instead of guessed. Runs off-thread
(`analyzeChordsOffThread`, main-thread fallback). ~2s for a 4-minute stem in Node.

**4. Key prior (second pass).** A tune mostly uses chords built from its scale. Decode
once, read the key off THAT with the existing validated `analyzeKey`, then re-decode with
a diatonic bonus scored as the FRACTION of the chord's pitch classes in the key's scale —
no chord-function table, so it handles 7ths/extensions and *tips* rather than bans (a real
secondary dominant still wins if the audio supports it). Skipped when the key reading is
weak (`keyMinConfidence` 0.5), so a modulating tune isn't forced into one key. Peg reads
**E minor, confidence 0.88**; measured gain root **38.7% → 40.2%**, majmin 35.8% → 37.4%
at the tuned `keyWeight` 0.1. Modest but consistent and free — and `analyzeAudioChords`
returns the detected `key` for the UI.

#### Narrow half-diminished bass rule + inversions in the beat-sync path (2026-08-02)

**`m6` vs `m7♭5`.** A minor-6 and the half-diminished 7th a minor-3rd below are the SAME
four pitch classes (`Am6` = A C E F# = `F#m7♭5`), and `m6` (rank 10) out-ranked `m7♭5`
(rank 12) — so the m6 reading always won. The **Tristan chord** (F B D# G#) read
`Abm6/F` instead of `Fø7`, and B D F A read `Dm6/B` instead of `Bø7`.

`recognise` now takes a **deliberately narrow** bass-priority tie-break: when the chord
reads as `m6` AND the bass is exactly root+9 (i.e. it is in root position as a half-
diminished), it is relabelled `m7♭5` on the bass. Only that one pair, only that one bass
relation, so no other quality's ranking moves — verified: major/m7/maj7/7/dim7 and the
long-standing `{C,E,G,A}`/C → `Am7/C` reading are all unchanged, and root-position `Am6`
/`Cm6` stay put. `opts.halfDimBass:false` restores the old behaviour.

This **deliberately changed two pinned corpus expectations** (Yardbird `Am6/F#` →
`F#m7♭5`, `Gm6/E` → `Em7♭5`). Both are the correct jazz reading — the iiø of a minor
ii–V — and `Am6/F#` is what a naive analyser emits.

**Inversions in beat-sync.** The sliding path produced slash chords (via `recognise`'s
bass rule) but `transcribeChordsBeatSync` emitted plain root-position symbols — a real
loss for a fake book. It now names the inversion from the run's dominant bass pitch
class, **only when that pc is a chord tone**, which is what stops a walking/passing bass
inventing a slash. 58 of Peg's 222 events carry an inversion. `opts.slash:false` disables.

**Bass resolution depends on the sample rate — don't test this at 44.1k.** The panel
downsamples to 16k before analysis; a 4096-pt FFT gives 3.9Hz bins there but 10.8Hz at
44.1k, where E2 (82.4Hz) and F2 (87.3Hz) fall in the SAME bin and the bass band cannot
tell them apart. A fixture written at this test file's 44.1k SR reports an E2 bass as F —
a property of the fixture, not the code. The inversion tests pin 16k for that reason.

#### HPSS — drums out of the chroma before recognition (2026-08-02)

The single biggest remaining pure-DSP win. Sustained pitched content forms HORIZONTAL
ridges in a spectrogram; transients form VERTICAL ones. So a median along **time**
estimates the harmonic part, a median along **frequency** the percussive part, and a
soft Wiener mask splits them (Fitzgerald 2010). Drums otherwise dump broadband energy
into every chroma bin — and a kick/snare on the downbeat is exactly where a chord label
is most likely to be read.

`harmonicChromagram` does this and folds straight to chroma — **no resynthesis**, since
we only ever need the chroma. That also makes it *cheaper* than the per-frame path it
replaces, which recomputed an FFT per frame anyway. Default on for beat-sync
(`hpss:false` opts out).

| | root % | majmin % | events |
|---|---|---|---|
| before HPSS | 40.2 | 37.4 | 222 |
| **with HPSS** | **53.0** | **51.4** | 132 |

Note the event count also settles to 132 over 240s = 0.55 changes/s, right at the
one-chord-per-bar rate for a 117bpm 4/4 tune — cleaner chroma lets Viterbi hold.

**Kernel sizes were SWEPT, not guessed, and that mattered enormously.** The naive
defaults (0.4s time kernel / 17 bins) gave 42%; the plateau is **tk ≈ 21–23 frames
(~2.5s) / kf ≈ 9 bins** → 53%. The time kernel is stored in SECONDS (`hpssTimeSec`) so
it adapts to `hopSec`. Swept on ONE file, so treat the exact numbers as a plateau centre,
not a global optimum.

**Performance:** the median is the hot path (~1M calls for a 4-minute track). Insertion
sort into a preallocated buffer instead of `slice()+sort(comparator)` took it from 11.2s
to **3.2s**, byte-identical output — no per-call allocation, no comparator dispatch.

#### HPSS also feeds the Play-Along aligner (2026-08-02)

`pcmChromaSequence` takes an opt-in `hpss`, so the DTW aligner behind Play-Along can use
the same drum-suppressed chroma. Engine default stays **off** (the aligner's behaviour is
pinned by tests); the UI call site passes `hpss:true`.

Measured on the real Peg stem against its `.gp4`:

| chart | plain | HPSS |
|---|---|---|
| correct (rhythm guitar) | 0.697 | **0.753** |
| Electric Piano | 0.656 | 0.696 |
| Bass guitar | 0.522 | 0.568 |
| transposed +6 (wrong) | 0.504 | 0.483 |
| transposed +1 (wrong) | 0.594 | 0.616 |
| **margin (correct − best wrong)** | 0.103 | **0.137** |

The margin widening is the part that matters — raising the true match alone would be
worthless if it raised false matches equally.

**Known limit, pre-existing and NOT introduced by HPSS:** a *near-miss* chart (the same
tune transposed a semitone) scores **0.616**, well above the 0.35 adoption threshold. So
the confidence gate catches a wholly wrong stem but not a near-miss. Raising the gate to
~0.65 would separate them on this file, but that is tuned on one file and risks rejecting
genuine-but-noisier takes — left alone deliberately; revisit with more real material.

#### Viterbi parameters were re-swept after HPSS and did NOT move

Worth recording so it isn't redone: `changePenalty 0.08`, `bassWeight 0.15`, `keyWeight
0.1` are all still at their optima on the cleaner post-HPSS chroma. One number did change
meaning though — **`bassWeight:0` now costs 9 points** (53.0% → 43.8% root), where before
HPSS the bass term was worth ~3. Drum suppression makes the bass band far more
informative, so the two changes compound.

#### Tuning correction was measured and is NOT worth it

Recordings drift from A=440, which would smear chroma bins. Measured deviation via
parabolic-interpolated spectral peaks: Peg **−4.9 cents**, blues **−7.2**, Wagner
**+3.5**. All far inside a semitone (100 cents), so the nearest-semitone binning is
unaffected. Don't build tuning correction for this material.

#### Downbeat detection was tried and DOES NOT work with pure-DSP cues — don't re-derive it

Beat tracking finds the pulse but not where **bar one** is, so barlines can sit a beat or
two off even when the chords are right. Two principled cues were implemented and measured
against real files; **both are near-chance, and the work was reverted rather than shipped.**

1. **Harmonic cue** ("chords change on downbeats"). Measured phase distribution of chord
   changes across the 4 beat positions on the Peg stem:
   - our decoded chords: **26% / 16% / 31% / 27%** (25% = chance)
   - the **time-aligned ground-truth** `.gp4` chords: **22% / 20% / 29% / 30%**

   The premise is simply false for this music — Peg's harmonic rhythm puts changes on
   beat 3 as often as beat 1. Note the ground truth is barely better than our decode, so
   this is NOT a "our chords are too noisy" problem; the cue itself carries no phase.

2. **Percussive cue** (downbeats are louder). Per-beat band energy by phase, same file:
   - kick 40–120 Hz: 73/99/**100**/74 → peak at phase 2
   - low 120–250 Hz: 87/**100**/97/91 → peak at phase 1
   - snare/hat 2–6 kHz: 98/98/91/**100** → peak at phase 3

   Three bands, three different answers. No coherent downbeat.

Across all three real files the resulting confidence was Peg **0.081**, Wagner **0.027**,
blues **0.286** — and the blues "success" is a false positive: its change distribution
(22/19/30/29) is no better than the others, the score just cleared an arbitrary threshold
on the energy term. A confident-but-wrong barline is **worse than none**, because it
shifts every bar in the chart.

**Conclusion:** modern downbeat trackers are learned models (RNN/CNN over spectral flux +
chroma), not DSP heuristics, and that is why. If downbeats are wanted, that is the route —
along the same seam as the `basic-pitch` note model. Do not bolt a phase-guesser onto the
beat tracker.
**Shipped (2026-10-25) as the learned route:** `beat_this` (CPJKU, **MIT code + weights**), the tracker
Muscriptor v0.4.0 uses — the on-demand **🥁 Find bar 1 (ML)** in Tempo & bars. Passed the real-audio gate
on GuitarSet's held-out solos (beat F 46.9 → 75.6, downbeat F 54.1). See "Beat grid, tempo map, …" below.

**Honest limits.** This does not rescue a dense full mix — the Wagner prelude labels 96%
of its duration but the vocabulary histogram still reads like mush being force-named.
Isolated stems remain the sweet spot. And 38.7% root accuracy is well under the 70–80%
published systems reach on pop: the remaining gap is a key/harmony prior, downbeat
detection, and the fact that the ground truth here is one partial rhythm-guitar part.

### SynHarmonics v2 — isolated-stem chord recognition, now the DEFAULT (2026-10-21)

The *SynHarmonics Engine v2.0* spec (an expert critique of a v1.0 proposal) applied to this
app's constraints. **Full write-up, ablations and the spec-by-spec mapping: `docs/SYNHARMONICS-V2.md`.**
`analyzeAudioChords` now routes to **`analyzeAudioChordsV2`** by default; `engine:"v1"` keeps
the HPSS-chroma + Viterbi path described above **byte-identical** (all its tests still pin it).
The legacy sliding-window knobs (`hopSec/smoothSec/recoverGaps`) are v1-only — the UI no
longer sends them.

- **Benchmark first (v2 §8 "falsifiable").** `tests/bench` renders 28 comp/rhythm tracks from
  the repo's GP files as isolated stems (exact-pitch Karplus–Strong guitar, inharmonic piano,
  organ) × 5 conditions (clean / 20 dB noise / RT60 1.4 s room / +40¢ / drum+bass bleed),
  ground truth = the oracle's name for the NOTATED voicing, MIREX-style metrics. **Even indices
  = dev (all tuning), odd = test (reported only).** `npm run bench`, `npm run bench:calib`.
  Held-out result: **root 54→76, majmin 47→76, sevenths 42→70, exact pcs 38→65, bass 43→75,
  seg 72→81**; under +40¢ detune v1 majmin collapses to 42, v2 holds 80. ~1% real-time.
- **Stage A front-end** (`resampleTo`, `logFreqSpectrogram`, `nnlsChromagram`): Kaiser-sinc
  resampling (the UI's old box-average `dsChan` aliased a 15 kHz tone into the chroma band at
  −3…−10 dB) → 3 bins/semitone log-freq spectrogram (0.25 s window) → HPSS in log-freq (0.6 s ×
  13 bins; the v1 2.5 s kernel smeared fast changes) → **global tuning** from parabolic peak
  interpolation as a circular mean, **shrunk by its reliability R** (in-tune instruments R ≈
  0.6–1; vibrato vocals 0.04–0.3 — don't re-centre the grid on a singer's drift) → **NNLS**
  note transcription (s = 0.8, Lawson–Hanson on the Gram matrix) → **bass** = lowest real
  note, with a **sub-octave guard** (energy required at the candidate's own fundamental — NNLS
  activates phantom notes an octave down) → **treble** = NNLS blended 50/50 with raw harmonic
  salience.
- **Stage C** (`chordStatesV2`, `hmmChordDecode`): HMM over root × quality × **bass** — chord-
  tone inversions AND triads over a foreign bass (`F#m/G`, `Bb/C`) are STATES, not a post-hoc
  relabel; Viterbi for the labels, forward–backward for per-beat posteriors; τ = 0.05 fitted on
  dev → **held-out ECE 5.2%** (p ≥ 0.7 → 93% right, p < 0.3 → 22%). Events gain `confidence`
  (`1−H/logK`), `prob`, `alternatives[]` (with voicings), `ambiguous` (prob < 0.4). Beat grid
  subdivided ×2; a **short silence (< 1 s) gets a flat emission** so the chord carries across a
  staccato chop; a long one is N.C. (dB gate vs the 95th-percentile level, not a linear
  fraction of the peak — a strummed chord is still that chord at −30 dB).
- **UI** (browser glue): decode resamples via `resampleOffThread`; the readout shows a
  compensated tuning offset; **`ChordReview`** (v2 §7 progressive disclosure) lists only the
  uncertain chords with ▶ seek + one-tap alternatives (edits the source event → the chart
  re-quantises and every export carries it); `LeadSheetView` fades uncertain chords with a `?`.
  Smoke-tested in headless Chromium (real app, real WAV, +30¢ file read as +28¢).

**Measured findings — do not re-derive:**
- **NNLS alone is NOT the win.** It kills phantom overtones (Bb's 3rd harmonic ≠ F) but explains
  a triad's REAL 5th as its root's 3rd harmonic → loses 7th/extension detail. The treble blend
  beat NNLS-only on held-out by +3.3 majmin / +4.0 sevenths; bass stays NNLS (+6 bass vs salience).
- Biggest single gains (held-out ablation): inversion states (root +11), sub-octave guard
  (bass +18), lowest-note bass (+6), tuning (sevenths +3.4), subdivision (root +2.5), foreign
  slash states (root +1.9), power-chord prior (majmin +1.4 — a guitar voicing doubles root+5th
  and sounds the 3rd once, so raw cosine says "5").
- **Stage D repetition smoothing (`repetition:true`) stays OPT-IN**: ~+1 sevenths but −1.0…−1.3
  seg on BOTH splits; its first, short-context version cost a 12-bar blues 6 points (bars
  sharing a groove but not a chord borrow each other's evidence).
- **Guide-tone template weights do NOT help — measured 2026-10-26** (`opts.toneWeights`, opt-in,
  absent = byte-identical). DEV, root / majmin / sevenths, baseline 77.8 / 79.5 / 73.6: 3rd+7th ×1.2 &
  5th ×0.7 → 67.5 / 69.2 / 63.3; 5th ×0.7 alone → 70.6; 3rd+7th ×1.2 → 75.6; 7th ×1.25 → 76.1 (sevenths
  −3.4); root ×1.2 → 75.6; colour ×0.8 → 77.4. The other direction, 5th ×1.15, won +0.4 root on dev and
  LOST −0.4 on the held-out half (76.3 → 75.9). The perfect 5th is the most robust spectral evidence (the
  root's 3rd harmonic reinforces it) and it is what separates C from Em/Am; the 3rd and 7th are where the
  audio is noisiest. Uniform stays. Re-check only on real recordings (`docs/CALIBRATION-AUDIO.md` S4).
- Chordino's spectral **whitening** cost 6–8 majmin here (default off, `whitenBins`); its
  **phase tuning estimator** had a −11¢ bias from the linear→log fold (replaced); a
  **frame-grid** (beatless) decoder lost ~1 point to the subdivided beat grid; Ellis **TPS2/
  TPS3** tempo scoring moved tempo Acc2 only 18→19–20/28 (not shipped — sustained comping is
  genuinely tempo-ambiguous: bar-rate and 4/3 locks).
- The engine caught two **benchmark** bugs: a Karplus–Strong delay 2 samples long (every
  rendered guitar note flat, read as −12¢) and backwards piano inharmonicity. Both fixed and
  the corpus re-rendered before any reported number. If you touch the synths, re-render
  (`rm -rf tests/bench/.cache`).

**Honest limits:** the bench stems are synthetic (deltas are the read, absolutes optimistic);
real VOCAL stems are flagged mostly uncertain — correctly — the vocal path is still Voices (ML);
heavy bleed is the hardest condition (majmin 73); no learned TCN/re-ranker (no training audio,
iOS/Pages wall) — a learned front-end only has to emit the same `{chroma, bass}` frames;
Stage E fingering DP: built later as `fingerScore` (see "Audio → TAB engine"); audio CHORD charts
carry no `{tab}` yet (their AlphaTex export fingers them on the way out); the 🎸 Guitar → Tab chart is fingered.

### Chord vocabulary — Pro / Basic / Full, for every chart (2026-10-25)

**The report:** "every stem or audio file comes back 6/9, sus2 and slash chords with unfamiliar bass
notes — I want maj7, maj9, m7♭5, 7♭9, dim7, what a professional chart uses." An outside diagnosis
blamed NNLS overtone attribution (the 9th harmonic read as an extension) and proposed raising
thresholds, filtering the voicing modal, and mapping muddy chords to 7♭9/dim7. **Measured before
changing anything, and the diagnosis was wrong:** on the repo's real stems 6/9 was 0–1.3 % of decoded
time; the noise was **slash chords at 21–43 %** (`Em7/B`, `Dmaj7/C#`, `Cmaj7/B`, `Asus4/E` — v2's
inversion STATES let the lowest note, often the 3rd of three singers, name every chord) plus sus2 at
6–7 %. The voicing modal only draws diagrams for a symbol already chosen; it decides nothing.
Posterior normalisation can't change a MAP label. Mapping muddy chords to 7♭9 would invent a dominant.

**What shipped — a vocabulary, defined as data** (`CHORD_VOCABULARIES` + `resolveChordVocabulary` in
`engine.tsx`; opt `vocabulary`, read by `chordStatesV2`, `recognise`, `chordStates`, so v2, v1,
sliding-window and `chartsFromStems` all honour it):
- `qualities` — the names the decoder may choose. A left-out quality is NOT mapped to anything: the
  decoder picks the best-fitting chord that IS allowed (C6/9 over C → `C`; A7♭9 needs its A in the bass,
  otherwise it's the dim7 — the bass decides, no rule needed).
- `inversions` — slashes that are WRITTEN (chart: `C/E`, `C/G`, `C7/E`, `C7/Bb`). **Minor triads are
  never written inverted** (the owner, on `C#m/E` ×11 in a grid: "a voicing would never be written
  like that … that's obviously a minor chord"): a minor triad over its 3rd or 5th is a hidden state,
  so C#-E-G# over E reads `C#m`.
- `hidden` — inversions DECODED but written in root position (`Cmaj7` over B reads `Cmaj7`). **Load-
  bearing:** with inversions simply removed from the state space, a 5th in the bass picked the wrong
  ROOT (`Dsus4/A` → `A7sus4`, −4.9 root on dev). Hidden states let the bass evidence point at the root
  without writing the slash. **Deliberately NOT hidden:** the 3rd of m7/m7♭5 and the 4th of sus4 —
  there the bass is itself the natural root (Am7 over C = **C6**, Bm7♭5 over D = Dm6, Gsus4 over C =
  Csus2), so the chord is read FROM the bass. Verified in the corpus: every such "Am7/C" is a tonic
  I6 (*Cheryl*: `Dm7 G7 "Am7/C" C7`; *Anthropology*: `"Gm7/Bb" G7 Cm7` = B♭6 VI7 ii) — the oracle
  only prefers the m7 name because `m7` out-ranks `6`.
- `foreign` — non-chord-tone basses charts actually write: major over the 2nd (`F/G`, `Bb/C`) and ♭7
  (`D/C`), minor over the ♭7 (`Am/G`).

`chart` (UI label "Pro") = `"" m 7 maj7 m7 m7♭5 dim dim7 sus4 7sus4 9 m9 m11 maj9 7♭9` (no 6/9, sus2, add9, 6, m6, 5, aug,
m(maj7), 7♯9). **6/9 → maj9 convention (owner's precedent, same day):** `writeAs` — qualities DETECTED but
written under another name. Chart detects `6/9` and `6` and writes them `maj9` / `maj7` (the tonic-
major chart convention: C6, C6/9, Cmaj7 are interchangeable tonic chords); Basic writes both `maj7`.
Detection still needs the 6th in the audio, so a plain triad is never promoted (tested; maj7+maj9
time on the corpus 4.6 → 7.7 %, real stems +0–2 points). The written chord carries the written
quality's voicing, so transpose/export agree. `opts.sixNine` = `maj9` (default) | `maj7` | `triad`
(don't detect 6 / 6/9 → plain triad); UI: a "6/9 →" select beside the picker (`useSixNine`,
`localStorage["ttp:sixNine"]`). A-C-E-G over C (the I6 voicing) now reads `Cmaj7`. `dim` stays: removing it cost −0.8 root (a real C° became Ab7/F#); `6`/`m6` measured +0.0
and the owner didn't want them. `basic` = `"" m 7 maj7 m7 m7♭5 dim7 sus4`, never a slash. `full` = all
qualities + every chord-tone inversion = **the engine default, byte-identical to before** (every pinned
test unchanged). **The UI defaults to `chart`**: `ChordVocabPicker` ("Chord names: Chart · Basic ·
Full", `useChordVocab`, `localStorage["ttp:chordVocab"]`, try/catch) replaces △ Simple in the Audio
panel and also sits above the stem-chart tabs; a change re-analyses (stems: re-charts the split stems,
never re-runs the separator). A hidden inversion's event voicing carries no bass note, so transpose
(which re-names from `midis`) can't revive the slash.

**Measured** (`tests/bench`, 28 tracks × 5 conditions; root / majmin / sevenths / pcs / written bass):

| truth named by | split | full | chart |
|---|---|---|---|
| full oracle | dev | 77.8 / 79.8 / 74.2 / 66.9 / 81.8 | 74.4 / 77.0 / 70.9 / 63.6 / 79.2 |
| full oracle | test | 75.6 / 76.5 / 70.6 / 65.8 / 74.5 | 73.4 / 74.8 / 69.9 / 64.5 / 66.2 |
| chart vocabulary | dev | 73.7 / 73.7 / 67.8 / 63.0 / 72.3 | **76.9 / 77.7 / 71.7 / 66.9 / 76.4** |
| chart vocabulary | test | 74.9 / 75.1 / 68.3 / 65.4 / 60.6 | 73.7 / 74.7 / 68.6 / 65.4 / **69.3** |

Against the full oracle chart "loses" 1–3 points, almost all renames to the same notes (`Bsus2` →
`F#sus4`, `Cm6` → `Am7♭5`) or the convention itself (`Am7/C` → `Cmaj7`, `C6/9` → `Cmaj9`). Scored at
the vocabulary level (`--gtvocab chart`, MIREX practice; the truth uses the same writeAs + bass-read
rules) chart beats full on dev by +3.2…+4.0 and is even on held-out (root −1.2, majmin −0.4,
sevenths +0.3), written bass +4 / +9. Versus `sixNine:"triad"` the convention is +1.6…+3.2 on dev and
+0…+0.4 held-out.
The one real held-out loss is a Steely Dan `F#m/G` (a notated foreign slash chart doesn't write; it
reads `Gmaj9`). **Real stems, share of decoded time that is a slash (full → chart → basic):** 25 or 6
to 4 42.6 → 23.8 → 0 %, backing vocals 41.6 → 22.8 → 0, Peg vocals 39.5 → 21.2 → 0, Heart of Rock & Roll
21.1 → 9.9 → 0; sus2 / 6/9 / add9 (up to 8.5 % in full) → 0 in chart and basic. Real app (headless
Chromium, 390 px, `bench/vocab-e2e.mjs`): backing-vocal stem 24 → 13 → 0 slashed chords of 51, choice
survives a reload.

**Rejected from the outside proposal, with reasons:** (1) an NNLS 9th-overtone penalty — 6/9/add9 were
not the noise, and NNLS already attributes overtones; (2) filtering the voicing-modal alias map — it
renders diagrams for a decided symbol; (3) a ">85 % confidence escape hatch" for extensions — Full is
one tap; (4) "if no 7th, write maj7" for EVERY chord — invents a B on plain triads; what shipped instead is
the owner's narrower precedent: only a DETECTED 6/9 / 6 is written maj9 / maj7 (writeAs above); (5) "group muddy slash chords as
7♭9 / dim7" — invents a dominant function the audio doesn't support. Do not re-derive these.

**Every chart, not just audio — `respellScore` (same day, the owner's screenshot).** A grid full
of `E6/9/C#`, `Ab7sus4/C#`, `C#m9`, `C#m/E` — "E6/9/C# should just be C#m11 … it's all over the
place". Pro mode cannot write `E6/9/C#`; it was the **notation oracle**, which names every chart the
audio decoder didn't (PDF / GP / MusicXML / Power Tab imports, Voices (ML), Guitar → Tab, Simplify,
transpose) and had no m11 to choose. Fix, three parts:
- **`m11`** in QUALITIES (Invariant 1 note) and in the `chart` set.
- **`recognise(…, {vocabulary})` rules** (the oracle without a vocabulary is untouched):
  (1) **bass filter** `_vocabBassOK` — a candidate may sound over the bass only as root position,
  a listed written/hidden inversion, or a foreign bass under a TRIAD (written only when listed —
  F#-A-C# over G reads `F#m`, not `A7/G`, which would invent an E); so E6/9 over its 6th (C#) is
  not a candidate and **C#-E-F#-G#-B over C# reads `C#m11`**; (2) equal fits are read **from the
  bass** before rank; (3) once the vocabulary removes the exact name, candidates missing ≥ 2 tones
  are dropped (C-D-G was scoring `C9`/`Cmaj9` — two invented notes); (4) a `writeAs` source must
  be complete (a 6 without its 5th is not renamed maj7); (5) `isSlash` only where the vocabulary
  writes one. `writeAs` also gained **`sus2 → triad`, `add9 → triad`** (the owner's "discard in
  favour of the plain triad"), and Basic reads a minor triad over its 3rd as the triad.
- **`respellScore(score, vocabulary, {sixNine, useSharp})`** (pure, engine): re-recognises every
  event from its own `midis` (lowest note = bass); never mutates; `full` = identity; leaves single
  notes, rests and **`reviewed`** events (a chord the user picked in the review list —
  `audioEventsToScore` now carries the flag) alone. **Idempotent** on Pro-decoded audio charts
  (11,416 / 11,422 events unchanged; the 6 are the same notes named more fully — `G/F` → `G7/F`),
  so no "already named" flag (none could survive `transposeScore`, which re-names from the notes).
- **UI:** `ChartPanel` runs `respellScore` LAST (after transpose — display, exports, key analysis
  and the Pro handoff all read it) with a **"Chord names: Pro · Basic · Full" + "6/9 →"** picker in
  its toolbar; the audio and stem charts hide theirs (`vocabPicker={false}`) since their pickers sit
  above. The choice is ONE live preference (`_usePref` + `_prefListeners`, localStorage-guarded) so
  every picker stays in step. The option is labelled **"Pro"**, not "Chart": the view switch beside it
  is already "Chart · Grid · Tab".

**Measured.** Re-named by Pro across the 78 corpus files: 2,858 of 12,654 chord events (23 %);
slash chords 5,925 → 3,777; 6/9 / sus2 / add9-type names 1,416 → 362. Examples: `E6/9/C#` →
`C#m11`, `G6/9/E` (So What) → `Em11`, `Am7/C` → `Cmaj7`, `Cmaj7/B` → `Cmaj7`, `G6/9/A` → `A7sus4`
(really A9sus4), `D7♯9` → `D7`. Real app (`bench/vocab-e2e.mjs --gp`, Peg): Full 54 slashes + 25
sus2/6/9 names → Pro 0 + 0. The audio decoder gained from the same rules (m11 + sus2/add9 states):
at the vocabulary level Pro dev **79.2 / 79.6 / 73.1 / 68.1** (was 76.9 / 77.7 / 71.7 / 66.9),
held-out **74.8 / 75.7 / 69.7 / 65.9** (was 73.7 / 74.7 / 68.6 / 65.4); vs the full oracle within ±0.4.

**Lite (2026-10-30, the owner on a phone: "a basic mode that gets close without using up the
browser's memory").** `lite` = `"" m 7 maj7 m7`, root position only: no written, hidden or foreign
basses and **no `writeAs`** — `resolveChordVocabulary` adds every writeAs SOURCE to the decoded set,
so a rename map would put those qualities back into the HMM as states. An extension simply decodes to
its nearest core chord (C6/9 → `C`, the owner's example). HMM chord states: **lite 60 · basic 348 ·
chart 504 · full 936** (the forward-backward/Viterbi arrays are T × states). Measured with
`analyzeAudioChordsV2` on a 4-min synthetic C6/9 · Gm7 · Am · Fmaj7 loop (Node, peak RSS of the whole
process incl. the signal): **lite 100 MB / 2.2 s · basic 118 / 2.6 · chart 130 / 2.5 · full 151 / 2.7**;
lite reads `C Gm7 Am Fmaj7`. The front end (log-freq spectrogram, HPSS, NNLS) is unchanged, so Lite
trims the decoder, not the whole analysis — stems and the ML models are separate memory. UI: a "Lite"
chip in `ChordVocabPicker` (the 6/9 → select hides for it). Tests pin the 60 states, the ignored 6/9
setting and the six root-position readings. Not measured on the bench or on a device yet.

**Honest limits:** Pro still writes MAJOR-triad and dominant-7th inversions (C/E, C7/Bb) when the bass
is sustained, which on a vocal stem can be the lowest singer — Basic is the no-slash choice. Synthetic
bench stems (deltas are the read). Re-naming a notated voicing changes the NAME, not the notes:
exports still carry the voicing as written (a `Cmaj7` symbol over C-E-G-A notes). 3-note low-register
clusters from bass tracks (C-C#-F#) get a nearest-fit name — no name is meaningful there.

### Key detection v2 — harmonic FUNCTION weights, not scale membership (2026-09-10)

**The reported defect.** An audio-decoded chart of Marshall Tucker's *Can't You See*
(the chord changes came out right — `D · C · G`) was labelled **E minor**. It is D major.
Same class of bug: a `G · F · C` mixolydian vamp read **C**.

**Root cause, and it was structural, not a threshold.** v1 `analyzeKey` scored each of the
24 keys as *"how much duration is diatonic to it"* (full weight if the chord's root AND
quality fit the scale, `×0.3` otherwise), plus a small cadence bonus. That model is
**degenerate for relative keys** — they share a scale, so only the 0.08/0.04 bonus ever
separated them — and it is **blind to which chord is home**. For `D · C · G`: all three are
diatonic to **E minor** (VII · VI · III), whereas in **D major** the C is a *borrowed* ♭VII
and got the 0.3 haircut. E minor therefore won **a key whose tonic chord never sounds**.

**The fix — three musically-motivated terms** (`_keyChordWeight` + `analyzeKeyCandidates`):

1. **Degree weights by function** — `I 1.00 · V 0.86 · IV 0.80 · ii/vi 0.62 · iii 0.48 ·
   vii° 0.36` (minor: `i 1.00 · V(maj/dom) 0.78 · iv 0.80 · III/VI/VII 0.62 · v 0.72 ·
   ii° 0.36`), so a key wins on the STRENGTH of the functions its chords fill rather than
   on set membership. A dominant on the 5th degree gets +0.06 — it is the clearest key
   signature there is.
2. **A borrowed table** — `♭VII 0.52 · ♭III 0.34 · ♭VI 0.34` in major (mixolydian/aeolian
   mixture is *ubiquitous* in rock; the ♭VII is the whole reason this bug existed), dorian
   ♮6 `0.22` in minor, everything else chromatic `0.06`. A **diatonic root with the wrong
   quality** keeps a fraction of its degree weight — `×0.50` for a dominant (a secondary
   dominant still points at a diatonic target) and `×0.38` otherwise — instead of a flat 0.3.
3. **Tonic presence** — a key whose tonic triad is never stated takes a **×0.80 haircut**,
   and a tonic at a phrase boundary scores `+0.10·total` (last chord) / `+0.06·total`
   (first). That is the "where does it come home" cue, and it is what separates D major
   from **G major** on the very same three chords (D opens and closes every phrase).

**Slash bass as a minority vote** (`_K_BASS = 0.20`). `_parseSym` now also resolves the
inversion's bass pitch class, blended `0.8·w(root) + 0.2·w(bass)` (quality-agnostic — a bass
note has no third), so normalisation is unchanged. The sounding bass is real functional
evidence: `Eb6/9/F` in a B♭ tune is an F13sus by another name, i.e. the dominant. Gotcha the
test pins: **`6/9` is a suffix, not an inversion** — only a trailing *note name* counts
(`Eb6/9/F` → bass F; `C6/9` → none; `Csus4` → none).

**Measured.** Every existing corpus expectation is byte-identical (`npm test` green: Blue Sky
E, the fixture's `I V vi IV` in C, Confirmation F). Newly correct: **`D C G` → D** (E minor
now loses by >20%, and its `tonicShare` is 0), **`G F C` → G**, Peg's chord track `Bm → Em`,
Interstate Love Song's bass line `C#m → E`, Anthropology's *Chords* track `Gm → Bb` (the
bass vote does that one — margin is thin, 0.642 vs 0.638, so it is NOT pinned as a test;
the bass-vote unit tests are). Guards against over-correcting the other way are pinned too:
a real E-minor tune and a minor blues both stay minor.

**Confidence is now clamped to 0..1** and reads `score/totalDuration`. The audio decoder's
key-prior gate (`keyMinConfidence 0.5`) still engages on real material — measured 0.669 on
the Peg stem. An A/B of that prior (none / v2 / true key / the old v1 key) on the real Peg
vocal stem against its time-aligned `.gp4` moved root accuracy by <1.5 points in every
direction, i.e. **the key-model change is neutral for the chord decode** and its effect is
on the *reported key*, which is what was broken. (Note: CLAUDE.md's 53%-root figure was
measured on an isolated *instrument* stem that is not in the repo; the **vocals-only** Peg
mp3 that IS in the repo scores ~10% against the rhythm-guitar chart, so don't use it as the
accuracy benchmark — its DTW alignment confidence does reproduce exactly, 0.697.)

**`analyzeKeyCandidates(score, {limit})`** is the new primitive — all 24 keys ranked with
`{tonic, mode, confidence, score, tonicShare}`; `analyzeKey` is literally its head, so the
two can never drift. The UI's picker lists the runners-up so a user correcting a call can
see what the analysis weighed.

### Manual key override — the key is now editable (2026-09-10)

The analysis is good and still not infallible (modal vamps, a noisy audio decode), and the
key drives the roman numerals AND every exporter's key field — so it needs the same escape
hatch `✎ Edit` gives chords.

- **Engine:** `parseKeyName(name)` (accepts `D` · `Dm` · `F#m` · `Bb minor` · `eb Major`,
  case-insensitively; **rejects chords** — `Dsus4` is not a key) and `KEY_CHOICES` (the 24
  keys, family-default spelling).
- **UI (`KeyPicker` in `TabDecoderPro.tsx`)** — a `<select>` in `ChartPanel`'s toolbar:
  *"Key: auto (D)"*, then an **Analysis ranked** optgroup (the runners-up with their
  scores — the relative-major/minor mix-up is right there, one tap away), then all 24 keys.
  `ChartPanel` takes it **controlled or uncontrolled**: the main app passes
  `keyOverride`/`setKeyOverride` (persisted in the session meta, so a corrected chart
  restores corrected); the Audio/ML panels use the internal state.
- **The override names the key of the UNTRANSPOSED music**, so transposing moves it with the
  chart (`key.tonic + semis`), and the picker un-shifts the ranked list to match.
- It flows through the SAME `opts.key` every exporter already reads — ABC `K:`, ChordPro
  `{key:}`, CSMPN/CSML `Key:`, and the Pro handoff — plus `describeScore` (which now takes
  `opts.key`) so the summary pills can't contradict the header. The meta row shows
  `key D (87%)` when detected and `key D (set)` in green when corrected.

### DSP Hann-window memo (bottleneck cleanup, 2026-07-24)

`pcmToChroma` (called once per hop by `transcribeChords` / `harmonicClarity` /
`pcmChromaSequence` — thousands of frames per song, the substrate under every audio
feature: chroma recognition, center-channel isolation, A/B clarity, DTW auto-sync) used
to recompute an N-point Hann window (N cosines) on **every** call. The window depends
only on N, so it's now memoised (`_hann(N)`, cached per length); `extractCenter` shares
the same helper (was an inline duplicate). **Byte-identical output** (same expression,
same order) — guarded by the existing audio regression tests (C/Am/G7 detection, C-major
chroma peaks, clarity ordering) plus a direct `_hann` formula/cache-identity test. Pure
efficiency win on the mobile-Safari path these features target.

## Chord reading — full mixes, the song key, chord length, review delete (2026-11-04)

**Report (iPad, a Motown full mix the owner says is in G):** the review list held 120–133 "chords",
several per second (0:00, 0:01, 0:01 …); Am7 / A7 / A / Gm / Ab7 / Bbmaj7 everywhere; picking a key or
Simplify changed the labels but not what was decoded; no way to delete a chord. Measured before building
(`tests/bench/rhythm-key.mjs`, `tests/bench/fullmix.mjs`):

- **The bench had no full-mix condition.** `fullmix.mjs` adds one (every pitched GP track + a vibrato lead
  + drums, truth = the comp track). It reproduces the report: root **77 % on a stem → 55 % on a full mix**,
  **74 chord changes/min vs the truth's 48**, 22 % of chords shorter than a beat.
- **Tuning was ruled out:** the same mix +45 ¢ (an old tape running fast) decodes as well (55.3 vs 54.4).
- **Am7 in G is not a bug:** it is ii7 (A C E G, all in G). In G the out-of-key chords are A / A7 (C♯),
  Gm (B♭), A♭7, B♭maj7, E (G♯). Say this plainly when it comes up again.

**What shipped (engine pure + tested; UI glue in AudioImport / ChordReview / StemsPanel):**
- `minDurationChordPath(E, gated, minUnits, opts)` — exact semi-Markov Viterbi: every chord ≥ `minUnits`
  grid units (rests and the two end runs may be shorter); proven optimal against brute force (60 random
  cases in `tests/chord-reading.mjs`). `transcribeChordsV2({ minChordBeats })`; posteriors stay the HMM's.
- **Evidence-adaptive decoding** (`_adaptToEvidence`, default on): if the duration-weighted mean chord
  probability is < `adaptiveBelow` 0.72, re-decode with `changePenalty` 0.3 and ≥ 1 beat per chord. Results
  carry `evidence` + `adapted`; the UI shows a "Weak chord evidence — sounds like a full mix" banner that
  points at the stem split. Off with `adaptive:false` or an explicit `changePenalty` / `minChordBeats`.
  A hard stem-vs-mix classifier was tried first: the decoder's statistics overlap (prob p50 0.80 stems vs
  0.67 mixes, wide tails), so the rule adapts to evidence, not to a guessed source type.
- **The song key** (`opts.key` "G" / {tonic,mode}, `keyLock` "guide" | "strict"; `keyLockPenalties`):
  guide = 0.04 × out-of-key tones; strict = only the key's chords. Mode mixture counts as in key at half
  cost / allowed: major ♭VII ♭VI ♭III iv, minor IV V7 (harmonic/melodic). With a key, `analyzeAudioChordsV2`
  decodes ONCE in it (no auto-key pass) and returns `key.set`.
- `removeChordEvents` / `mergeShortChords` — delete = the chord before rings on (the first chord's time goes
  to the next); same-symbol neighbours rejoin; reviewed chords are never merged away.
- UI: **Song key** select + Prefer key / Only key chords (per device `ttp:keyUse`) + **Chord changes**
  Auto / ≥1 beat / ≥½ bar / ≥1 bar (`ttp:chordChanges`) → any change re-decodes; the audio chart's own key
  picker IS the song key (picking a key there re-reads the chords); ChordReview rows show duration, ✕ per
  row, ✕ Delete selected, ⇤ Merge chords shorter than a beat; the stem charts take the same reading opts
  and re-chart (no re-split) when they change.

**Measured on the held-out half** (Pro names, 7 conditions incl. full mix; before → after):
root 69.2 → 68.5, majmin 70.5 → 70.0, seg 77.6 → 77.6, **changes/min 57.1 → 47.2 (truth 48.5)**, sub-beat
chords **17.7 → 10.2 %**; full mix alone: majmin 56.0 → 56.8, seg 71.2 → 73.2, changes 71.8 → 54.6.
The default is a readability win at ±1 accuracy. ≥½ bar / ≥1 bar cost −6 / −15 root (options, not defaults).

**The song key does NOT make chords more correct — do not re-derive.** With the TRUE key (analyzeKey over the
notated chords): prefer −0.2 root held-out (diatonic songs −0.2), only-key −5.4 (diatonic −1.8); weight 0.09
cost −1.2 on dev; on full mixes it is ±0.3. Real songs, even "diatonic" ones, spend time on chromatic chords
(the corpus: 0–95 % of the true chart outside the key, blues/jazz/soul 37–77 %), and the decoder's own auto-key
prior already tips close calls. What the key DOES do: out-of-key time 33 → 29 % (prefer) / 20 % (only), the
review alternatives obey it, and the chart/exports are named in it. That is why it is opt-in and the tooltip
says "only key chords" is wrong for blues/jazz.

**The real lever for a full mix is separation**: split → the Full band / Guitar / keys chart (chords from the
guitar+keys stem, bass from the bass stem). Measured before (SCNet real run): mix 51.6/54.3 root/majmin →
separated 56.7/58.7 → perfect stems 65.2/64.1. Slow on a phone (Low-memory ≈ 4–6× real time).

Tests: `tests/chord-reading.mjs` (in `npm test`). Benches: `rhythm-key.mjs`, `fullmix.mjs`, `reading-e2e.mjs`
(the real app on a G-major full mix: banner, key re-decode 2 → 0 out-of-key chords, chart key picker → decode,
≥1 bar 49 → 30 chords, delete 8 → 7, merge 7 → 5, no overflow at 390 px). Device check remaining: the owner's
own recording on the iPad.

### The chosen chord is the top percentage — `labelBy: "posterior"` (2026-11-18)

**Report (iPhone, ⚡ Auto on):** rows like `Gmaj7 14 %` chosen next to `G 42 %`. Auto was not the bug: it keeps
the decoder's label. The label came from the **Viterbi path = the best single STATE**, while the review list shows
**posterior mass summed per LABEL**, and one written chord is several states (Pro: "G" = G + Gsus2 + Gadd9 + its
hidden inversions; "Gmaj7" = Gmaj7 + G6). Worse, with a minimum chord length (≥1 beat / ≥½ bar, or the adaptive
full-mix re-decode) the path is the semi-Markov decode while the percentages are the plain HMM's — on seeded
synthetic audio it chose chords at ~0 % next to a 40 %+ alternative.
- **Fix (`transcribeChordsV2`, default):** keep the decoder's SEGMENTATION, name each segment by the label with the
  highest posterior mass over its beats (minimum Bayes risk per segment), join same-name neighbours.
  `opts.labelBy: "path"` = the old behaviour (bench only). All states of one label share `midisOf`, so the voicing is exact.
- **Measured (Pro names, 6 conditions incl. full mix; old → new):** chosen below an alternative **3.4 % of 7,153 chords
  (gap up to 67 pts) → 0**. Held-out: default root 72.3 → 72.5, majmin 73.6 → 74.2, sevenths 67.0 → 67.6, seg ±0.1,
  changes 45.4 → 44.1/min (truth 48.7); ≥1 beat majmin 72.1 → 72.7; **≥½ bar sevenths 55.8 → 58.9**, root 64.4 → 65.4,
  seg 70.4 → 69.2; full mix ±0.2. Run time unchanged (labels precomputed per state).
- Guard: `tests/chord-reading.mjs` "the chosen chord is the top percentage" — the old labels reproduce the mismatch,
  the new ones never choose below an alternative, boundaries ⊆ the path's, same-name neighbours joined, Auto picks
  the top; mutation-tested (fix off → 2 failures). Device check remaining: the owner's recording on the iPhone.
- "Inconsistent results" between two runs of one song = different reading settings (song key, chord changes, the
  adaptive full-mix re-decode); the decode itself is deterministic for one file + one set of settings.

## Evaluation protocol skill (2026-12-01)

`.claude/skills/music-eval/` — dev/test discipline for every bench in `tests/bench`: tune on dev, read test once,
chance + majority + previous-config rows in every table, all chord metrics at a named vocabulary.
`node .claude/skills/music-eval/scripts/audit_split.mjs` checks the audio-chord `CORPUS` split is song-disjoint.
**It is not:** *Peg* (#12 guitar dev / #13 piano test) and *I Heard It Through the Grapevine* (#18 organ dev /
#17 guitar test) sit on both sides, so every held-out chord number so far includes material tuned on. Not
fixed yet (it changes every reported number — owner's call). GuitarSet test players play the dev pieces (quote
the zero-shot row). `run.mjs` doesn't compute the chance/majority rows yet.

## Real recordings bench, Django Fakebook, two Scan fixes (2026-12-24)

From the owner's private Drive / Dropbox (band recordings, band charts, fake books). **Never commit the audio, PDFs, pages,
crops, caches or links to them** — names and scores only.
- **`tests/bench/realpairs.mjs` + `realpairs.json`:** the chord decoder on real records. Truth = the band chart's PDF chords
  placed by the score link; 51 of 57 pairs pass a gate fixed in advance; split by song. Test (read once, Pro names):
  root **60.7** · majmin **48.8** · sevenths **33.1** · pcs 31.5 · bass 61.3 · seg 60.7 (v1 57.2 / 33.9 / 22.6 / 19.8 / 52.6 /
  62.5; chance 8.2 / 2.7 / 1.0; majority 8.9 / 5.1 / 5.1). Synthetic bench: 73.7 / 75.6 / 69.1 — quote both. Nothing
  tuned there; the next section did. Full table + limits: `docs/SYNHARMONICS-V2.md` §10.
- **Scan layout (`_ocrChordRow`):** big lettering over a small staff is kept (letter height limit 5.2 spaces when the
  staff's median letter is ≥ 2.8, else 4), and a big "D"/"G" foot is no longer a tuplet bracket (line ≥ 0.7 × box height).
  Django Fakebook test pages (exact truth, read once): chord right printed 53.7 → **82.4 %**, hand 58.8 → **85.9 %**.
  **Do not** raise the height limit on every page: it moved chords in ordinary scanned books. No reader was retrained.
- **PDF text (`_pdfJazzSplitFonts`):** Finale charts whose jazz font was embedded as two fonts now read from their text;
  7 of 87 band charts newly read, 80 unchanged. Qualities may arrive in pieces, even from a third font ("7(" · ♯ · "9" · ")"). A B / E root never takes a note's sharp; jazz chords skip
  `_pdfRepairChordWords`.
- `scripts/chord-ocr/inkpen_truth.py` + `bench_boxes.mjs`: exact labels from a born-digital fake book (7,992 chords).
- Tests: `tests/pdf-text.mjs` (split font), `tests/chord-ocr.mjs` (big letters); each rule mutation-checked.
- Open: rendered-corpus + Berklee / Real Pop re-run with the new layout, then a retrain (needs those page PDFs again).

## Full records decode differently from isolated instruments (2026-12-24)

Write-up + everything tried: `docs/SYNHARMONICS-V2.md` §11. `analyzeAudioChordsV2` applies `FULL_RECORD.decode` (change price 0.5, repetition
smoothing, a pass leaning on the song's own chords, temperature 0.1) when `isFullRecord(frames)`: ≥ 90 s and ≥ 0.3 of the energy
below B2. Real recordings, held-out songs: root 60.7 → **66.6**, majmin 48.8 → **56.8**, sevenths 33.1 → **37.4**, seg 60.7 → 67.8.
- **Keep it gated:** the same settings cost rendered isolated stems 3–6 points. Stems, clips < 90 s, linked-score decodes and an explicit
  `changePenalty` are byte-identical to before (tested). `fullRecord: true|false` overrides.
- Any new full-record setting: tune with `tests/bench/realsweep.mjs` (dev only; shows calibration too), then one `realpairs.mjs` test read,
  labelled seen.
- UI: "Read as a full record" note in the Audio panel (points at the split's Full band chart). Tests: `tests/chord-reading.mjs`.
- **Split records (§12, 2026-12-25):** stems INSTEAD of the mix gain nothing on real records (guitar / keys alone is worse). `chartsFromStems` on a
  split ≥ 90 s with bass and vocals or drums uses the full-record settings, and the **Full band** chart blends mix + stems (`_blendFrames`). Dev:
  root 57.4 → 67.2, majmin 51.7 → 62.6, sevenths 36.3 → 50.5. **Held-out (read once): 56.6 / 48.4 / 28.8 → 67.6 / 58.2 / 35.7, i.e. level with the unsplit record
  (66.6 / 56.8 / 37.4)** — the dev gain in sevenths did not hold; don't recommend splitting for better chords.

## A trained chord model reads along (2026-12-25)

Read `docs/SYNHARMONICS-V2.md` §13 before touching chord reading from audio. Held-out real records: root 66.6 → **71.5**, majmin 56.8 → **67.7**, sevenths 37.4 → **50.3** (21 songs better, 1 worse; the
same gain without the songs it may have trained on; Full band chart of a split 67.6 / 58.2 → 72.2 / 68.4).
- **`models/chord-net/chord-net.onnx`** (Jiang et al. ISMIR 2019, MIT, 1.9 MB; `scripts/chord_net_export.py`) → `chord-net.js` → `chord-net-worker.js` → `chord-net-core.js` (the drum model's rails) →
  `window.TTP_CHORD_MODEL(pcm, sr)` = `{ dt, dim, logp }` → `analyzeAudioChords({ chordModel })`. It is EVIDENCE added to ours per beat (`CHORD_MODEL.weight` 0.03), never a replacement: beats, HMM, vocabulary,
  key, review list and exports stay the engine's. No `chordModel` → byte-identical to before.
- Engine: `chordNetCqt` (= librosa `hybrid_cqt`, fixture `tests/fixtures/chord-net-cqt.json`), `chordNetWindows` (23 s + 2 s context), `chordNetTuning`, `chordModelLogp`, `_chordModelScore`. A new chord quality needs a row in `CHORD_MODEL.suffix` (the
  test fails without it).
- UI: 🎯 Chord model switch (`ttp:chordModel`, default on; Audio panel + stems). Kept per recording (`ref.current.chordModel.src === ds`, `heardBy`), so re-reads don't listen again. Skipped or failed → the built-in reading, and it says so.
  In `chartsFromStems` only the Full band chart takes it. A linked score: next section.
- Measured and not kept (§13): five-fold average, transposed averaging, BTC, other weights. Where our reading and the model agree, the band's chart agrees 82 % of the time: much of the rest is the chart or its placement. Don't tune on the sevenths column (two songs swing it ±4).
- Legacy `.pt` / `.sdict` pickles: read them as data (the export script's `Reader`), never `torch.load(weights_only=False)`.
- Tests: `tests/chord-net.mjs` (in `npm test`), `bench/chordmodel-e2e.mjs`, `bench/realpairs.mjs --variants chart,net,split,splitNet [--without "Song,…"]`, `bench/realsweep.mjs` sets with `"net":"<name>"`. **Not tested on a real iPhone.**

### … and with a linked score (2026-12-25)

Read `docs/SCORE-AUDIO-LINK.md` (last section) before touching `analyzeAudioWithScore`. Held-out real records against sheets with 22 % wrong chords: Balanced majmin 67.5 → **73.2** (a right sheet 89.8 → **93.2**);
Scan's Sheet mode lists **48 %** of the wrong-chord time (25 before), 91 % of its rows real mistakes.
- Three rules: a linked whole record uses the full-record settings (`isFullRecord`); **a chord change is cheap where the score changes chord** (`_scoreChangePrices`, `opts.changePrices`; a flat dear price ironed out
  dense Guitar Pro scores, Peg 92 → 87); the sheet weighs ×2 while the model listens (`SCORE_LINK.withModel`, no cap: Score must be able to outvote it). No model + a clip or stem → byte-identical to before.
- UI: `run` listens BEFORE it links; the 🎯 switch shows on linked charts; `fullRecord && !r.link` keeps the "Read as a full record" note off them.
- Bench `bench/reallink.mjs` (private folder): never link the undamaged chart and call it accuracy — it is the truth. Tune on dev with both `--kind`s AND the `--wrong 0` row, and check `link-real.mjs --net 1` on a dense GP score.
- Tests: `tests/chord-net.mjs` "with a linked score" (6 deliberate breakages caught), `bench/link-e2e.mjs`, `bench/scanlink-e2e.mjs`.
