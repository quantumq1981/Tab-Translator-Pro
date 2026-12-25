# Score ↔ recording link — notation and audio read together

*2026-11-06. Code: `engine.tsx` block "SCORE ↔ RECORDING LINK", `TabDecoderPro.tsx` `ScoreLinkPanel`.
Benches: `tests/bench/scorelink.mjs` (synthetic, known truth), `tests/bench/link-real.mjs` (a real
record + its score), `tests/bench/link-e2e.mjs` (the real app). Guards: `tests/score-link.mjs`.*

## Why

The notation paths (C–G: MusicXML · Guitar Pro 3–8 · GPX · Power Tab · MIDI) know **what** is played —
exact pitches, bars, meter, sections — and nothing about **when** a real recording plays it. The audio
paths know **when**, and can only guess **what**. They were completely separate. With a recording AND
an accurate score, the chart built from the pair is better than either alone:

| | audio alone | score alone | score + recording (linked) |
|---|---|---|---|
| chord names | ~77 % root on clean stems, ~55 % on a full mix | exact (if the file is right) | the score's, unless the recording clearly plays something else |
| bar lines / tempo | beat tracker (bar 1 often guessed) | the score's ♩, nothing about the record | the score's bars on the recording's own tempo map |
| sections | detected (heuristic names) | written | written, at the recording's times |
| wrong bars in the file | — | copied | overruled by clear audio, listed for review |
| a capo / transposed file | — | wrong key | detected and reported (12 transpositions searched) |

## How (pure engine, worker-safe)

1. **`scoreLinkParts`** — every part of the file (one parse each), drum kits out (the parser's new
   `drum` flag: GP7/8 `InstrumentSet` drumKit, GP6 `Instrument ref="drmkt"`, GP3/4/5 track flag 0x01;
   or a drum name / all-zero tuning). A chordal part (≥ 1.8 notes per onset) weighs 1, a single line
   0.35. Voices stay in for the alignment, not for the chord prior.
2. **`linkScoreToAudio`** — recording: NNLS treble + bass chroma (the v2 front-end), beat-synchronous;
   score: sounding notes per quarter. **Semi-global DTW with one BEAT per step** (`linkBeatDTW`):
   unmatched recording beats (intro, outro, fade) and unmatched score beats each cost a fixed skip,
   one-beat-to-two steps a penalty. Candidate grids: the tracker's beats rescaled to the score's
   quarter (×½, ×⅔, ×1, ×1.5, ×2, every phase) **and** a uniform grid at the score's ♩; the 3 best
   transpositions by pitch-class histogram are aligned on each; the **lowest total path cost** wins.
   Then a **fine pass** (`_linkRefine`) at the 0.1 s frame rate inside ±1 quarter of that path, and
   linked quarters **snap** onto a tracked beat within 120 ms (onset precision).
3. **The chord HMM with the score as evidence** (`analyzeAudioWithScore` → `transcribeChordsV2`
   `opts.scorePrior` → `_scorePriorBonus`): the v2 decoder runs on the score's beats; each segment's
   score chroma (comping parts, bass from the lowest instrumental note, **let-ring carry** so an
   arpeggio reads its chord) is named by the **recognition oracle** — the same rules every imported
   chart is named with — and that state gets `scoreWeight`, every other state 70 % of its relative
   template match. Events carry `scoreSymbol` / `agree`; a disagreement goes to the **review list**
   with the score's chord as the first alternative (`fromScore`).
4. **`linkedChartScore`** — the result on the score's bars (performance order: `unrollRepeatOrder`
   plays |: :| twice with 1st/2nd endings), sections from the score, `audioOffset` = bar 1 in the
   record, a tempo map simplified to the fewest bar-line changes within 100 ms, a timeline. Playback,
   🎧 Check by ear, practice loops and every exporter (CSMPN `Tempo Map:`, MusicXML, MIDI, ABC…) follow
   the record; the Chord Sheet Maker Pro handoff carries it.

Also built on the way: **Harmony (all parts) for Guitar Pro / GPX / Power Tab** (`_harmonyOfParts`; it
existed only for MusicXML/MIDI), drum kits flagged by every GP parser.

## Measured

### Synthetic, known truth — `node bench/scorelink.mjs --split dev|test`

Each corpus comp part rendered with a **tempo warp the score does not know** (±6 % sine over 12 bars,
one bar 20 % slower), 60 s from the first chord, under clean / 20 dB noise / drum+bass bleed. The
linker gets the bars the recording plays ±2 bars of slack. Truth = the notated harmony named in the
Pro vocabulary (MIREX-style); synthetic, so deltas are the read.

**Dev split (14 songs × 3 conditions), root / majmin / sevenths %:**

| | root | majmin | sevenths |
|---|---|---|---|
| audio alone (v2, Pro names — the shipped default) | 77.7 | 77.7 | 72.6 |
| linked, exact score, weight 0.3 (Balanced) | **88.1** | **87.4** | **86.3** |
| linked, score with **20 % of bars wrong**, 0.3 | 85.6 | 85.2 | 82.3 |
| linked, score with **40 % of bars wrong**, 0.3 | 81.4 | 80.2 | 76.4 |
| the 20 %-wrong score copied blindly | 72.3 | 72.3 | 71.7 |
| exact score trusted fully (weight 50) | 89.2 | 88.6 | 87.5 |
| exact score written 3 semitones up | 86.2 (transposition found 42/42) | | |

Weights: 0.15 → exact 86.2 / 20 %-wrong 84.4; **0.3 → 88.1 / 85.6**; 0.6 → 88.8 / 80.8 (40 %-wrong
drops to 71.0). 0.3 is the default ("Balanced"): within a point of trusting a right file, and it still
beats copying a file a fifth wrong by 13 points. "Score" (1.0) is for a transcription you know is
right; "Recording" (0.15) for a live take or another arrangement.

**Test split (held out, 14 other songs × 3 conditions) — the number to quote:**

| | root | majmin | sevenths |
|---|---|---|---|
| audio alone | 75.3 | 76.3 | 69.7 |
| linked, exact score, Balanced (0.3) | **83.0** | **82.7** | **80.4** |
| linked, 20 % of bars wrong, 0.3 | 80.1 | 79.6 | 76.6 |
| linked, 40 % of bars wrong, 0.3 | 78.7 | 78.5 | 74.6 |
| the 20 %-wrong score copied blindly | 67.4 | 66.5 | 64.9 |
| exact score trusted fully | 84.4 | 84.2 | 82.0 |

Weights on held-out: 0.15 → 79.5 / 78.7 (exact / 20 %-wrong); 0.3 → 83.0 / 80.1; 0.6 → 84.4 / 77.5.
Same ordering as dev, smaller margins; 0.3 remains the balance. Alignment ≤ 150 ms on 88.1 % of bar
lines (median 35 ms); transposition found 42/42.

Alignment (dev, exact score, bar lines inside the excerpt): median **37 ms**, p90 177 ms, ≤ 70 ms
71 %, ≤ 150 ms **88 %** — before the fine pass / uniform grid / cost selection it was median 41 ms,
p90 592 ms, ≤ 150 ms 69 %. Most of the median is a ~35 ms systematic offset between the tracker's
beat and the notated onset in the renderer.

### A real record — Al Jarreau, "We're in This Love Together" (owner's MP3 + Guitar Pro 7 file)

`node bench/link-real.mjs --score <gp> --audio <mp3>`: 4 tracks (jazz guitar lead, nylon comping,
bass, drums — the kit now flagged and left out), 73 bars at ♩=80, 3:46 of audio.

- Link: same key, match **0.75** vs 0.58 at the best wrong key; ♩ ≈ 79 (score says 80); score bars
  1–73 ↔ 0:00–3:41 of the record (the fade is left outside); the song's modulation from B♭ to C is
  followed; 2.3 s on this container.
- Against the score's own harmony read on the link's clock (root / majmin / exact name):

| | root | majmin | exact |
|---|---|---|---|
| audio alone | 60.4 | 69.3 | 40.6 |
| linked, Recording (0.15) | 84.2 | 83.5 | 71.7 |
| linked, **Balanced (0.3)** | **91.9** | **92.0** | **89.1** — 19 chords to review |
| linked, Score (1.0) | 97.6 | 97.5 | 97.1 |

This "truth" is the score itself, so it says how close the linked chart stays to the file while the
audio still gets a vote, not that the file is right. The 19 review rows are where the record and the
file disagree; tapping 📄 score takes the file's chord.

### The real app — `node bench/link-e2e.mjs --deps <dir> --score <gp> --audio <mp3>`

Headless Chromium, 390 px: MusicXML/GP panel → upload the GP → **🎧 Link a recording →** → the Audio
panel opens with the score attached → upload the MP3 → linked in one pass (28 s for the whole flow on
this container), readout, chart on the score's bars, 📄 score rows in review, one-tap commit, Chords
follow → Score (agreement 94 → 100 %), Unlink back to the recording alone, no overflow, no console
errors — 11/11.

## What this does not do (honest limits)

- **A wrong score is only partly rescued.** With 40 % of bars wrong the linked chart (81 %) still
  beats the audio alone (78 %) and the file (≈ 55 %), but it is not the truth. The review list is where
  that gets fixed.
- ~~**Form changes the score doesn't write** (an extra chorus, a cut verse, D.S. al coda) are not jumps
  the aligner can take — it is monotonic.~~ **Followed since 2026-11-30** (form-aware link, last section):
  jumps at section / repeat / page / 4-bar phrase starts.
- **Very different tempo markings** (a score at 120 for a 98 record) fall back on the tracker grids;
  a ×⅔/×1.5 ratio is handled, an arbitrary one only through DTW steps.
- **Recording-side quality still matters**: drum/bass bleed costs ~5 points even with the score
  (alignment); a full mix links (the Jarreau record is one) but the review list is longer.
- Memory: beat-level DTW is beats × beats (a 6-minute song at 120 bpm ≈ 720² cells) — capped at
  6 M cells with a clear message.

## Follow-ons (not built — in order of value)

1. ~~Lyrics from a score with lyrics~~ — **built 2026-11-07 (Guitar Pro 4/5) and 2026-11-08 (MusicXML,
   Guitar Pro 6/7/8)**, see the last two sections. Still open: MIDI lyric meta events.
2. ~~Guitar → Tab with a linked score~~ — **built 2026-11-07**, see below.
3. ~~Stems × score parts~~ — **built 2026-11-07**, see below.
4. **Play-along on the better aligner**: ChartPanel's 🎯 Auto-align (the older event-level DTW) can
   use `linkScoreToAudio` and get the fine pass + transposition search.
5. **Personal calibration**: every linked pair is labelled training data for the audio decoder on the
   owner's own music (thresholds, template weights) — the honest route past the audio-only ceiling. The
   correction log (2026-11-30) now collects the labels; the experiment waits for real ones.
6. **Family**: Chord Sheet Maker Pro playing the recording with the chart needs the audio to cross
   apps — too big for localStorage; the planned OPFS handoff (Wave 1 #4) is the carrier.

---

## Built 2026-11-07 — stems × score parts

*Code: `engine.tsx` block "STEMS × SCORE PARTS" (`scorePartRole`, `matchStemsToParts`,
`compareStemsToScore`), `TabDecoderPro.tsx` `StemsVsScore` in the stems panel. Bench:
`tests/bench/stemscore.mjs` (rendered parts, known differences), `tests/bench/stemscore-real.mjs`
(a real record split by the app's own separator — `tests/bench/split-file.mjs`). Guards: `tests/score-tab.mjs`.*

A split recording and a linked score both say what each instrument does. Each stem is matched to its
score part(s) — bass ↔ bass, drums ↔ drums, vocals ↔ voices, the separator's "other" stem ↔ every guitar
and keys part (by the parser's drum flag, the part's name, then its tuning) — and compared bar by bar on
the link's clock:

| stem | compared as | agreement |
|---|---|---|
| bass, vocals | pitch-class timelines (50 ms) of the stem's notes vs the part's | time both sound the same pitch class ÷ time either sounds (octave-blind) |
| guitar / keys / other | the stem's chroma vs the parts' duration-weighted chroma per bar (in the app: the stem's own chord chart, since the audio is handed to the worker while charting) | cosine |
| drums | kick / snare / cymbal hits vs the part's General-MIDI notes (Guitar Pro's own articulations above 90 mapped too), ±60 ms after a local re-alignment | mean of the three drums' F-measures; a kick heard as a snare at the right time is half credit |

A bar **differs** when it is below the floor for its kind (lines 0.5, harmony 0.7, drums 0.5) and
clearly below the stem's own typical agreement (median − 0.15), so a leaky stem that reads lower
everywhere doesn't flag every bar. The stem tabs carry the score part names.

**Measured — rendered stems with known differences** (`stemscore.mjs`, 8 songs with comp + bass + drum
parts; the score given to the comparator has 20 % of each part's bars wrong — bass +5 semitones, comp
+3, snares moved to kicks an eighth later — while the "recording" plays the original):

| stem | agreement, correct bars | agreement, wrong bars | wrong bars flagged | precision | false flags |
|---|---|---|---|---|---|
| bass | 0.88 | 0.05 | **100 %** | 90 % | 3.5 % |
| guitar/keys (stem audio) | 0.90 | 0.37 | **96.7 %** | 87.9 % | 3.4 % |
| guitar/keys (stem chord chart — the app's path) | 0.88 | 0.34 | 93.3 % | 75.7 % | 7.6 % |
| drums | 0.74 | 0.37 | 45.9 % | 45.9 % | 17.4 % |

With every stem leaking the others at −12 dB: bass 100 % / 74 %, guitar/keys 96.7 % / 65.9 %, drums
53.8 % / 51.2 % (recall / precision). **Drums are a rough guide only**: the drum transcriber alone
scores 90–100 % on these parts, but it confuses kick and snare often enough that per-bar flags are about
a coin toss — the UI says so ("listen before trusting a flag").

**A real record** (Al Jarreau, the MP3 split by the app's own SCNet — full model, 3:46 in 180 s in Node
— against the Guitar Pro file): bass stem ↔ "Electric Bass (finger)" **72 %**, 3 bars differ; guitar/keys
stem ↔ both guitar parts **86 %**, 5 bars differ; drums ↔ "Drums" 39 %; vocals: no part in the file.
There is no ground truth here — the numbers say how closely each player follows the transcription.

Bench gotcha (recorded so nobody re-derives it): the bench's renderer plays bars **as written** while
the link unrolls repeats; pass `unroll: false` to both (as `scorelink.mjs` does) or every song with
`|: :|` reads as misaligned.

---

## Built 2026-11-07 — Guitar → Tab with a linked score

*Code: `engine.tsx` block "SCORE-INFORMED TAB" (`scoreTabNotes`, `scoreInformedTab`, pins through
`fingerSequence` / `polyNotesToScore` / `fingerScore`), `TabDecoderPro.tsx` `ScoreTabPanel`; the guitar
worker can hand back its onset matrix (`keepOnset`). Bench: `tests/bench/scoretab.mjs` on GuitarSet
(activations from `scripts/guitarset_activations.py`, the shipped int8 model). Real app:
`tests/bench/scoretab-e2e.mjs`. Guards: `tests/score-tab.mjs`.*

The guitar model hears which notes sound and when, but not on which string; a Guitar Pro tab says which
string, not what this player did. Linked, they meet note by note:

1. score notes are placed on the recording by the link, then **re-aligned locally** (match inside a wide
   0.3 s window, move each score note by the median offset of the pairs within ±2 s — the beat-level link
   can sit ~0.1 s off a note: swing, a push);
2. a heard note with the same pitch within `tolSec` (0.2 s) of a score note takes the score's **string
   and fret** — matched;
3. a score note the model missed is looked for again in the model's **onset activations** around where
   the score says it is, at a much lower threshold (0.05 vs the model's 0.3) — recovered;
4. heard notes the score lacks stay (a live variation), fingered around their pinned neighbours; score
   notes with no evidence are listed as differences.

Following (the same control as the chords): **Recording** = only the heard notes, strings from the score
where they agree · **Balanced** (default) = + recovered score notes · **Score** = the score's notes on the
recording's timing, extra notes left out. A transposed link keeps the shapes: up to 7 semitones up is a
capo, up to 3 down is the guitar tuned down. Several guitar parts can be pooled (the separator's "other"
stem holds every guitar). The tab sits on the score's bars with its sections.

**Measured on GuitarSet** (every 3rd track: 60 dev = players 0–2, used for the two tuned values; 60
test = players 3–5, reported). Each track's "score" is written from its own annotation the way a
transcriber would — notes on a 16th grid at the file's tempo, strings as played — then spoiled the ways a
real tab differs from a performance. Tab F1 = onset ±50 ms + pitch + string (the bench/guitarset.mjs
metric). **Held-out test split:**

| score given | shipped Guitar → Tab | Recording | **Balanced** | Score |
|---|---|---|---|---|
| exact transcription | 62.0 | 85.8 | **86.7** | 88.7 |
| 10 % of notes written on another string | 62.0 | 78.0 | **78.9** | 80.1 |
| 10 % wrong notes (dropped / a step off / extra) | 62.0 | 85.0 | **85.9** | 82.0 |
| both | 62.0 | 77.5 | **78.2** | 75.1 |
| 30 % wrong notes | 62.0 | 83.6 | **84.1** | 69.6 |

Solos gain most (exact score: 49.9 → 88.1 Balanced; comping 67.0 → 86.1). Note F1 (string ignored) also
rises a little with Balanced (86.5 → 87.6) — the recovered notes. Re-fingered notes can't be recovered
from audio (no string evidence), so a 10 % re-fingered score caps the tab ~8 points lower: the tab is only
as right as the file's fingering. "Score" wins with an exact file and loses with a wrong one; Balanced is
within 2 points of the best everywhere, so it stays the default.

Dev sweep (exact score, Recording / Balanced / Score): tolerance 0.08 s 79.9 / 78.8 / 79.8 → 0.12 s
80.6 / 81.3 / 81.3 → 0.15 s 80.8 / 81.6 / 83.6 → **0.2 s + recovery 0.05: 81.0 / 82.1 / 85.1**. A wider
window helps because a real performance deviates from the written grid (swing, rubato) and the pitch must
still match. Octave correction of the model's notes: +0.1 (not shipped). Local window 1 s vs 2 s: ±0.1.
The note-level re-alignment, measured on the first 27–29 dev tracks before tuning: median per-track
link error 106 → 56 ms, Balanced tab 78.0 → 80.2.

**A real record** (Jarreau, the guitar model on the separator's "other" stem, full song): the stem also
holds keys, so the model hears 1,847 notes against the jazz-guitar part's 484; Balanced matches 211 and
recovers 43 (53 %) — the tab of a full-band stem is the honest hard case; "Score" gives the file's tab on
the record's timing. In the real app on a 40 s clip: 48 of 197 score notes heard, differences in 19 bars,
the AlphaTex export parses with every note on its string (14 bars, 240 notes).

---

## Built 2026-11-07 — syllable-timed lyrics from a score that has lyrics

*Code: `engine.tsx` block "LYRICS FROM A SCORE" (`_lyricChunks`, `assignLyricText`, `_gpLyrics`,
`scoreLyricSyllables`, `lyricMapFromSyllables`, `linkedLyricMap`, `lyricMapToText`, `scoreQToSec`), the GP4/5
header-lyrics capture in `parseGP345`/`parseGP5`, word timing in `_placeChords` + `lyricsToLRC({words})`.
UI: `LyricsSheetView` "📄 Lyrics from the score", "⬇ LRC (word-timed)", the karaoke highlight; the vocal
stem from the stems panel refines the timing. Guards: `tests/score-lyrics.mjs`. Bench: `tests/bench/lyricsync.mjs`.*

**Why it works.** A Guitar Pro 4/5 file stores up to five lyric lines in its header, each with a start bar,
and names the track they belong to. Guitar Pro's own rule puts one syllable on each voice-1 note of that
track in written order, skipping rests and tied notes: `de-sert` is two syllables, `_` holds a note
(melisma), a lone `-` holds a note and joins the word, `+` joins two words on one note, `[..]` is a
comment. Verified on the repo's files: Heart-Shaped Box has 365 notes and 365 chunks. Once each syllable has
a score position, the link already gives seconds for every score quarter, so each syllable gets a time.

**Whole-word files.** Some files store the words without hyphens (Power of Love: 268 words, 329 untied
notes), so the text doesn't map note-for-note. `assignLyricText` detects this (fewer than 0.9 chunks per
note and no syllable marks) and runs a monotonic syllable → note DP instead:
- words are split into syllables (`_hyphenate`);
- each syllable takes 1–4 notes (a melisma costs 0.35 per extra note);
- an unsung note costs 0.6, a dropped syllable 2;
- a break in the singing (a gap ≥ 0.75 quarter) costs 1.5 inside a word, 0.25 between words, and −0.3 at a
  line end;
- a line end without a break costs 0.6 for the file's own line breaks, 0.15 at punctuation;
- a pacing term (0.01 · distance from the even spread) keeps melismas from piling up at the end.

**Performance order.** Repeats are unrolled (`unrollRepeatOrder`), and each pass through a repeated bar
takes the next lyric line written for it, so verse 2 lands on the second pass. An opened score without a
recording plays in written order (`unroll: false`).

**Refinement from the vocal line.** When sung notes are available (the stems panel's vocal chart, else
Voices (ML)), each syllable moves to the nearest sung onset of the same pitch class within 0.4 s, after a
local median offset (±3 s window); then it snaps to an onset within 0.2 s. With no sung note nearby, the
score time stays.

### Measured

**Reading whole-word text** (`--assign-eval`: the GP files with syllabified lyrics re-read from their
words alone, compared with Guitar Pro's own assignment; words matched by LCS). Syllables within a beat of
the truth:

| | Hotel California | Heart-Shaped Box | Schism | all |
|---|---|---|---|---|
| breaks at rests | 95.4 % | 94.4 % | 49.5 % | **85.2 %** (median 0.25 beat) |
| no break information | | | | 69.8 % |

Schism's vocal line is through-composed with long rests inside phrases, which the break model reads as
line ends.

**Synthetic, known truth** (`--synthetic`: whole songs rendered with a tempo warp, the vocal line sung by
a synth, link + lyric map; 1,381 syllables over 4 songs). Error of each syllable's time:

| | median | ≤ 50 ms | ≤ 100 ms | ≤ 200 ms |
|---|---|---|---|---|
| link only | 55 ms | 25.4 % | 63.4 % | 83.1 % |
| + vocal refinement | **14 ms** | 75.2 % | 81.4 % | 90.4 % |

Per song (link only → refined median): Hotel California 96 → 25 ms, Power of Love 53 → 13, Heart-Shaped
Box 55 → 10, Schism 53 → 14.

**Real records** (owner's MP3s, separated by the app's own SCNet core in Node; no syllable-level truth
exists, so the read is the distance from each syllable to the nearest sung onset of the same pitch class
in the separated vocal, with a +0.5 s shifted control):

| | link | lyrics | link only | refined | control +0.5 s |
|---|---|---|---|---|---|
| Eagles, *Hotel California* (391 s, GP5) | 0.797 (next key 0.533), ♩≈73.6, 120/121 bars | direct, 438 syllables, 39 lines | median 100 ms · 38.8 % ≤ 100 ms | median 0 ms · 53.7 % ≤ 100 ms (252 moved) | 250 ms · 18.0 % |
| Huey Lewis, *The Power of Love* (235 s, GP4) | 0.719 (next key 0.579), ♩≈118.8, 115/115 bars | phrases, 307 syllables, 49 lines | median 170 ms · 20.8 % ≤ 100 ms | median 0 ms · 45.3 % ≤ 100 ms (160 moved) | 275 ms |

Roughly half the syllables don't find a same-pitch-class onset nearby. Some are notes the vocal model
missed. Others are backing vocals in the stem, ad-libs, or a melody sung differently from the file. Those
syllables keep the link's time.

**The real app** (`bench/scorelyrics-e2e.mjs`, headless Chromium at 390 px): open Hotel California's GP5 → Lyrics
→ "📄 Lyrics from the score" fills the sheet and offers the word-timed LRC; link the MP3 → the audio chart's
sheet reads "39 lines · 438 syllables timed from the score"; no overflow, no console errors. This run caught a
real bug: the linked score's parts were stripped of their lyrics before reaching the Audio panel.

### Limits

- ~~Guitar Pro 4/5 header lyrics only~~ — MusicXML and Guitar Pro 6/7/8 are read since 2026-11-08 (next section).
- **The text must match the singing**: a file whose lyric line skips a verse, or whose vocal track was
  written for a different arrangement, places syllables on the wrong notes. Edit the text in the sheet.
- **Whole-word files are a best fit** (85 % within a beat when the rests mark the phrases, 70 % when they
  don't).
- Refinement trusts the vocal stem: backing vocals with the same pitch class can pull a syllable.
- **The text shows as the file writes it.** Many GP authors space a word's syllables instead of
  hyphenating (Hotel California: `de sert high way`), so the sheet reads that way; the timing is per
  syllable either way. Edit the text to rejoin words.

```
node bench/lyricsync.mjs --assign-eval [--breaks file|rest]
node bench/lyricsync.mjs --synthetic [--sec 0]
node bench/lyricsync.mjs --score <gp4/5> --audio <mp3> [--stems <split dir>]
node bench/scorelyrics-e2e.mjs --deps <dir> --score <gp4/5> [--audio <mp3>]   # the real app
```

---

## Built 2026-11-08 — lyrics from MusicXML and Guitar Pro 6/7/8

*Code: `engine.tsx` block "LYRICS FROM A SCORE" — `_musicXmlLyrics` (called by `parseMusicXML`),
`_gpifLyrics` + `_beatLyricSyllables` (called by `parseGPIF`, so `.gp` GP7/8 and `.gpx` GP6 alike),
`_assignLyricLines` / `_extendOverTies` (shared with the GP4/5 reader, behaviour unchanged),
`lyricPassOrder` / `scoreInPassOrder` (the sung order). Guards: `tests/score-lyrics.mjs`. Benches:
`bench/lyricsxml.mjs` (MusicXML vs music21), `bench/scorelyrics-e2e.mjs --expect …` (real app).*

All three formats produce the same `score.lyrics` (`{ track, trackName, mode, syllables, beats }`; each
syllable `{ text, bar, bi, q, qa, end, midi, wordEnd, lineStart, stanza, verse }`), on every part's score,
so linking, refinement, the lyric sheet, the LRC exports and the Perform handoff need nothing new. Files
without lyrics gain no field (every pinned output unchanged).

**MusicXML** writes each syllable under its note, so nothing has to be assigned:
- each `<lyric number>` (or `name`) is a verse, ranked by its number;
- `<syllabic>` begin/middle mark a syllable inside a word; `<elision/>` joins two syllables on one note;
- `<extend/>` and tied notes hold the syllable on;
- `<end-line/>` / `<end-paragraph/>` break lines and stanzas. A file without them breaks lines at
  fermatas (a hymn's phrase ends), else after a word ending in `, . ; : ! ?`;
- the lyric part is the chosen part if it has lyrics, else the first part that does, read in its voice
  with the most lyrics (a piano part opened on its own still gets the voice's words).

**Guitar Pro 6/7/8 (gpif).** Each track may carry `<Lyrics>`: up to five `<Line>`s of `<Text>` + `<Offset>`,
the same lines GP4/5 keep in the header. **`Offset` is the 0-based bar** (Black Cow: Offset 7 → bar 8; bars
7 or 9 reproduce only about 50 of 266 syllables). A "dispatched" file also has each syllable written
under its note (`<Beat><Lyrics><Line>`, one per lyric line). Those placed syllables are what Guitar Pro shows,
so they win, wherever they are: in the Black Cow file the text sits on the "Singers" track and the placed
syllables on the "Saxophone Alto" track (the lead line). The placed beats give the positions; word joins
and line breaks come from the track text, matched in order. A file with text only is read like GP4/5,
skipping grace notes (Guitar Pro puts no syllable on them from the text).

**Sung order.** `lyricPassOrder(score)` unrolls the repeats (verse 2 on the second pass, as before) and,
while most lyric bars still hold a verse no pass reached, sings the whole song again with the next verse. That is
a hymn with several verses under one line of music. A change of verse starts a line (`verseStart`); a
further time through starts a stanza. An opened score's lyric sheet now reads in this order too (it read
written order, so a repeated section showed only verse 1), and its map carries `passOrder`, so
`lyricSheetRows` / `scoreToChordProWithLyrics` time the chords on the same order (`scoreInPassOrder`; bar
numbers kept, so chord edits still apply). The five GP4/5/7 lyric files are unchanged by it.

**Fixed on the way:** the lyric sheet timed its chords at `score.tempo`, which is null for a MusicXML file
without a tempo marking, so such a sheet showed no chords at all; it now uses 100, the same as the lyrics'
`scoreQToSec`. And MusicXML bars numbered `4` and `4a` both read as bar 4, so syllables are now kept per
bar INDEX (`bi`), not per number.

### Measured

**MusicXML vs music21** (`bench/lyricsxml.mjs`): every file with `<lyric>` in the music21 corpus — 448
files (408 Bach chorales plus folk songs, madrigals, trecento pieces), 193 with several verses, 31,749
syllables. Same bar, position and verse: **99.94 %**; same text **99.86 %** (most differences are a leading
space music21 keeps, and Corelli figured bass written as lyrics); word joins **99.82 %**; 31 ms per file.
The 20 syllables not found are all in seven trecento editions.

**Bach chorales in `npm test`** (`tests/bach-lyrics.mjs`, fixtures `tests/fixtures/bach-chorales/`, test-only):
the 338 chorales with lyrics, 18,018 syllables, compared with music21 on every run. Position, text and word
joins are **100 %**, with no invented syllables. In the 165 chorales whose repeat carries verse 2 (and whose
verses all get a pass), every written syllable is sung exactly once. This run found a sung-order bug: bwv328 (a Te
Deum whose extra verses sit only in a few repeated sections) was sung through three times. The rule now
adds a further pass only when most lyric bars still hold an unsung verse, which is what a strophic hymn looks like.

**Guitar Pro 7** (Black Cow): 266 placed syllables read exactly, first "In" at bar 8 beat 4, lines from the
Singers text ("In the cor ner / Of my eye / I saw you in Ru dy's"). Reading the same text with no placed
syllables onto the Sax track: all 266 syllables placed, 256 on a note Guitar Pro also uses, but only 48 on
the same note. The author cleared 16 syllables off single notes after Guitar Pro placed them (nothing in
the file marks those notes), and every one shifts the rest. Text-only files are read by the GP4/5 rule
(438/438 on Hotel California); placed syllables are exact.

**Guitar Pro 6:** no `.gpx` in the repo carries lyrics (the four with voice tracks have empty `<Lyrics>`),
so the guard writes text into The Weight's Alto Voice track and checks the reading (first syllable on its
first note in bar 5, `in-to` two syllables of one word, the newline a new line). The `.gpx` container is the
same XML, read by the same function.

**Real app** (`bench/scorelyrics-e2e.mjs`, 390 px): Black Cow `.gp` → "In the cor ner"; Bach chorale
`bwv104.6.mxl` → all seven lines including the repeated verse ("darum, dass nun und nimmermehr"), chords
over the syllables; no console errors, no overflow.

### Limits

- A GP6/7/8 file with text only can't know about syllables an author cleared off single notes after
  dispatching (it reads every note, as Guitar Pro would before the edit).
- MusicXML lyrics on an unpitched part carry no pitch, so the vocal-stem refinement leaves them alone.
- A linked recording that sings more verses than the score's single pass covers: the link is one pass
  through the score, so the extra verses fall outside the recording's span.

```
python -I scripts/m21_lyrics_dump.py <music21/corpus> <truth.json>   # music21's per-note lyrics (dev-only)
node bench/lyricsxml.mjs --corpus <music21/corpus> --truth <truth.json> [--show N]
node bench/scorelyrics-e2e.mjs --deps <dir> --score <.gp/.gpx/.musicxml/.mxl> --expect "<a lyric line>"
```


## Built 2026-11-30 — linking a scanned chart (Scan 📷 → 📎)

**The ask:** the chord charts the Scan tab reads (a Hal Leonard book, a fake-book page, a UG Pro PDF) should
outrank what the audio recogniser hears, and there was no way to put the two together. Now a Scan chart
links to a recording exactly like a MusicXML / Guitar Pro score.

- **Engine:** `chordChartScore(bars, opts)` (pure) is the common shape for a chart that has chord names and
  no notes — `chordPageScore` (OCR and PDF text layer) now builds through it. Each chord is voiced (root +
  formula tones, slash bass) so `scoreLinkParts` / `linkScoreToAudio` / `analyzeAudioWithScore` treat it as a
  one-part comping score. Nothing else in the link changed.
- **Bar lines:** `linkedChartScore` snaps a chord change that lands within ½ beat of a bar line onto it
  (`opts.snapBeats`, 0 = off). Decoded boundaries sit up to half a beat early, which left a sliver of the
  previous chord at the start of the next bar (`C_Am | Am | F | F_G_C`); with the snap the linked chart reads
  `C | Am | F | G …`.
- **UI:** the Scan chart has **🎧 Link a recording →** (opens Audio with the chart attached); the Audio
  panel's score box offers **Use the scanned chart “…”** while one is open, and names it "chord chart from Scan".
  Set **Chords follow: Score** to keep the page's chords; Balanced lets a clearly-heard chord win and lists
  every disagreement in the review list, the page's chord first ("📄 score").

**Measured** (`bench/scorelink.mjs --split test`, 14 songs × clean / noise / bleed, Balanced unless noted;
root / majmin / sevenths / bass / seg):

| | root | majmin | sevenths | bass | seg |
|---|---|---|---|---|---|
| audio alone | 75.4 | 76.5 | 70.3 | 73.9 | 80.9 |
| full score (notes) | 82.9 | 82.6 | 80.4 | 81.9 | 82.5 |
| **chord chart, with the page's ♩** | **81.1** | **81.2** | **80.1** | **80.5** | **81.6** |
| chord chart, no ♩ (most scans) | 80.7 | 80.8 | 79.0 | 80.1 | 81.0 |
| chord chart, no ♩, Score | 76.8 | 76.9 | 76.0 | 75.9 | 78.8 |
| chord chart, 20 % wrong bars | 78.3 | 78.0 | 74.6 | 78.0 | 79.7 |

A page of chord names gets most of a full score's gain (+5.3 root over audio alone). Bar alignment is
looser without notes (median 65 ms, 85 ms with no ♩, vs 35 ms for the full score) but the bars land.
"Score" scores below Balanced here because the truth is the notated comping, whose voicings a chord name
doesn't fix; on a printed book the page's names ARE the truth, which is what Score is for.

Real app (`bench/scanlink-e2e.mjs`, fully offline): a drawn 12-bar lead sheet + a recording with tempo drift
and a 2 s lead-in → Scan 12 bars → link "score bars 1–12 · ♩≈100 · match 92 %" → agreement 91 % → Balanced bar 6
= the recording's Am, Score bar 6 = the page's Em → Unlink → "Use the scanned chart" links again; 10/10, no
console errors.

**Not built (then):** learning from corrections; a D.S./repeat across pages tripped the monotonic link — both
addressed in the next section.


---

## Built 2026-11-30 — the link follows the recording's form; repeats read the same; corrections are kept

*Code: `engine.tsx` "SCORE ↔ RECORDING LINK" (`linkJumpDTW`, `linkFormBlocks`, `linkOrderFromPath`,
`linkOrderOpts`, `linkTieKeyAt`; the form pass in `linkScoreToAudio`), "SECTION-CONSISTENT CHORDS"
(`tieChordEvidence`, `sectionTieKeyAt`, `_consistentPass`), "CORRECTION LOG" (`correctionsFromCommit`,
`correctionsFromRemoval`, `correctionPatterns`, `sameCorrectionTargets`, `appendCorrections`);
`chordPageScore` marks page turns (`bar.pageStart`). UI: the link panel's "↩" line, `CorrectionsNote`, the
"Change all" toast. Guards: `tests/form-link.mjs`. Bench: `tests/bench/formlink.mjs`.*

### 1. Form-aware link (JumpDTW)

The beat-level DTW now may also **leave the page at the end of a block and enter it at the start of any
other block** (Fremerey, Müller & Clausen 2010), each jump costing `jumpPenalty` (4 beats of mismatch).
Blocks start at section labels, repeat starts, the bar after a repeat end, a seam in the unrolled order, a
**scan's page turns**, and — on a page with fewer marks than that — every 4 bars. The jump path may finish
at a block end for free (after a D.S. the page's end was already played); it is adopted only when it beats
the plain link's own total by `formMinGain` (2). Its bar order then replaces the unrolled order and the
whole link is redone monotonically on it, so the fine pass, the snap, the chord prior, the chart
(`sourceBar` kept), score-informed tab, stems × parts and score lyrics all follow the performed form with no
further change (`link.order`, `linkOrderOpts`). The panel says which jumps it followed ("bar 16 → bar 5 at
0:33, back").

**Measured — `node bench/formlink.mjs --split test`** (14 held-out songs × clean / bleed; a 16-bar page with
its marks stripped, played as written / with a D.S. back to bar 5 for 8 bars / with the last 8 bars again /
with bars 5–8 cut, tempo-warped; root / majmin / sevenths %, "bars right" = the right written bar at the
right performance position within 0.3 s):

| form | plain link | **form-aware** | bars right (plain → form) |
|---|---|---|---|
| as written (control) | 85.2 / 86.0 / 84.2 | 85.2 / 86.0 / 84.2 — no jump in 26/26 | 93.8 → 93.8 % |
| D.S. | 81.5 / 82.2 / 79.5 | **85.3 / 86.2 / 84.4** | 57.4 → 87.8 % |
| extra chorus | 81.0 / 81.7 / 77.9 | **84.5 / 85.3 / 83.1** | 57.7 → 89.4 % |
| cut verse | 80.9 / 81.3 / 77.1 | **83.1 / 84.2 / 81.9** | 5.4 → 78.2 % |

Dev split (tuning): same picture (cut 83.6 → 88.5 root, 3.5 → 84.6 % bars right). On `bench/scorelink.mjs`
(scores with 20 % / 40 % wrong bars) the form pass makes **no** jump and the numbers are identical with it off
(`--form 0`): dodging one wrong bar would take two jumps. Misses: the jump is found in 20–26 of 26 runs; on
a blues (Blues for Alice, Cheryl) the 4-bar phrases are so alike that the D.S. was read as 12 → 1 instead of
16 → 5 — a lookalike phrase, so the bar numbers there are off.

### 2. One reading for every repeat

A section heard again used to be decoded on its own: where two chords were close (G 42 % / Gmaj7 38 %) noise
picked, and the chorus flipped between them. `tieChordEvidence` blends the decoder's evidence across beats
that are **the same moment of the same written bar** (`linkTieKeyAt`: written bar + half beat, on any linked
chart where a bar is played twice — `|: :|`, D.S., an extra pass): E′ = ½·E + ½·mean. One pass that clearly
plays something else still wins on its own half; a coin-flip becomes one call everywhere. Held-out: the two
passes agree **72.4 → 94.3 %** (D.S.) and **68.2 → 90.0 %** (extra) of the time; +0.5 root over the form link
without ties. On by default when linked (`opts.consistent: false` turns it off).

**Without a score it does not work yet — measured, not shipped:** tying the repeats of *detected* sections
(`detectSections`, `opts.consistent: true`) **lost 1.3–2.4 root points** and made the passes agree *less*
(72 → 68 %): detected boundaries sit on beats, not downbeats, and instances differ in length, so the "same
beat" isn't. What ships instead for a recording on its own (stems): **one correction, every repeat** — after
you change Gmaj7 → G in the review list, a toast offers "Change all" for every other chord the reader called
Gmaj7 that had G among its candidates (`sameCorrectionTargets`; only the decoder's own candidates are written,
reviewed chords are left alone). The reliable route to a consistent chart of a stem is still to link a
score or a scanned chart, which knows exactly which bars repeat.

### 3. Correction log — every fix kept as data

Every review-list choice, confirm and delete writes a record (what the reader said, its probability and
candidates, what you chose, the rank of your choice, the song, linked or not) to a per-device log
(`ttp:corrections:v1`, newest 3000, ⬇ Export as JSON). `correctionPatterns` groups them without the key
("maj7 → major, same root", "minor → major, root a minor 3rd up", "major chord deleted") and marks a pattern
**systematic** at ≥ 3 corrections over ≥ 2 songs; the line under the review list names the most common one.
That is how a recurring mistake becomes an engine fix with its examples, instead of being met song after
song. Learning from it (a re-ranker / calibration on the owner's own music) needs the records paired with
their recordings (the Library keeps the files): the next experiment once a few hundred real corrections exist.

### Also found
`bench/scorelink.mjs` defaulted to score weight 1.0 ("Score"), while every number above and in the earlier
sections is at 0.3 (Balanced, the app default) — a 20 %-wrong file trusted fully reads ~72 % root and looked
like a regression. The default is now 0.3.

```
node bench/formlink.mjs --split dev|test [--conds clean,bleed] [--bars 16] [--variants audio,audioCons,plainLink,formNoTie,formLink]
node bench/scorelink.mjs --split dev [--form 0] [--quick 1]
```

## A scanned sheet keeps its chords — "Sheet" (2026-12-18)

A chord chart read and checked in Scan already has the right chords; the recording only needs to say WHEN. Before, the link
decoded the audio again with the sheet as evidence (Balanced), so a correct scan came back with 68 of 96 chords "uncertain"
and "📄 score" chips the sheet never had. Now a chord chart links on **Sheet** (`useLinkFollowChart`, default "score"):
`sheetChordsOnLink(link, chart, { heard, offsetBeats })` places every chart chord through `link.bars` (played order,
`linkQToSec`, `link.transpose`), merges held chords, marks them `reviewed` + `fromSheet`. The decode still runs, at the
Recording weight, only to find where the recording CLEARLY plays something else — < 3/4 of its notes in the sheet chord, over
≥ half of it, heard at ≥ 0.5 — those rows keep the sheet chord with the heard one as the alternative.
Measured on a take rendered from the owner's PDF chart with bar 3 changed (D♭ → B♭m): bars 1–12 place exactly and list only
bar 3. From ~bar 13 the link itself drifted 2–3 bars ahead (held A♭6 / E♭7 bars, tempo read at double time), and the rows
listed there were that drift — **fixed the same day, next section**. Guards: `tests/scan-workflow.mjs`.

## Link drift on held chords — fixed (2026-12-18)

**Root cause (measured, not assumed).** The take rendered from the owner's chart (24 of its 53 bars at ♩120, no ♩ on the
page): bars 1–12 within ¼ bar, then −0.63, −1.27 … −7.47 bars by bar 24 (the link ran ahead), link ♩250. Two things together:
1. **The pace came from the lengths.** With no ♩ marking, `linkScoreToAudio` took the score's tempo as page length ÷
   recording length — it assumes the recording plays the whole page. 212 quarters over 49.8 s = ♩257 against a tracker
   reading 120 → the beat grid snapped to ×½. The same take linked with ♩120 given, or a take of all 53 bars, was exact
   (0.03 bar). So any page that isn't the recording's length (a clip, an intro, a repeat, an extra chorus) could hit it.
2. **On that grid, held chords let the path cheat.** The right path needs a penalised (2,1) step every quarter; a
   double-speed path is all diagonal, costs nothing more while the chord holds (5 bars of E♭7), and pays less for the
   score it never reaches. Where the chord changes every bar the mismatches stop it — hence exact through bar 12.
   Forced grids on the same take: ×1 cost 61 / ×2 80 / ×½ 88, only ×½ drifts.

**Fix 1 — the grid is chosen by evidence (no ♩ marking only).** Every ratio a tracker reads a pulse at is a candidate grid —
its own beat, ×½, ×2, 2:3, 3:2 — next to the length guess. Total cost is biased by grid density (a coarse grid pays less per
second for the audio it leaves out: with the ×2 grid added, a page SHORTER than its recording was stretched over the whole
take, Revelation ♩67 for a 118 song). So without a marking the pick is the best match on the path less 0.3 × the share of its
steps that leave the diagonal (`SCORE_LINK.gridOffWeight`): at the right pace the path walks the grid. Chosen on dev from a
dump of every candidate of 128 page links (`--trialDump`): the path's pace right 116 times, by total cost 85, by match alone
110. With a ♩ marking nothing changes (the marking sets the pace; total cost as before).

**Fix 2 — quarters inside a hold are spaced evenly** (`_linkEvenHolds`, after the fine pass, before the tracked-beat snap).
Inside a held chord or a rest every placement matches equally well; the chord changes on either side are what the audio
fixes. Chart bars on dev: at chord changes median 42 ms off, inside holds 359 ms → 243 ms. Measured and not kept: spacing them
along the tracked beats instead (266 ms — a held bar has no attacks for the tracker to follow).

**The bench** (`bench/scorelink.mjs`) trimmed every chart to the bars the recording plays, so the length guess was always right
and this never showed. New variants `chartPage<F>NoTempo`: the page F × the recording's bars (0.6 = the recording runs past the
page, 1.5, 2). Bar lines are scored on each written bar's first pass (a recording that runs past the page loops back for the
next chorus; those passes are counted, not scored).

**Held-out test** — one read of the frozen configuration, song-disjoint split (14 songs × clean / noise / bleed), chart
vocabulary, truth at the vocabulary level. Synthetic, tempo-warped stems: deltas are the read.

| variant (no ♩ unless noted) | bar error median | p90 | ≤ 150 ms | root | majmin | sevenths | bass | seg |
|---|---|---|---|---|---|---|---|---|
| page 0.6× — previous | 7124 ms | 18.1 s | 22.0 % | 71.8 | 73.4 | 68.7 | 71.6 | 75.2 |
| page 0.6× — **new** | **133 ms** | 15.9 s | **52.5 %** | **77.0** | 77.3 | 73.7 | 76.4 | 78.8 |
| page 1.5× — previous | 4714 ms | 23.7 s | 26.8 % | 75.4 | 75.2 | 70.7 | 75.0 | 77.9 |
| page 1.5× — **new** | **104 ms** | 3.8 s | **56.6 %** | **80.4** | 80.0 | 78.6 | 80.0 | 81.6 |
| page 2× — previous | 9506 ms | 47.5 s | 26.9 % | 71.8 | 71.2 | 66.3 | 70.6 | 73.8 |
| page 2× — **new** | **120 ms** | 1.3 s | **53.9 %** | **76.7** | 75.3 | 73.8 | 75.7 | 79.1 |
| page = recording — previous | 104 ms | 1.21 s | 58.0 % | 80.2 | 80.0 | 78.2 | 80.2 | 80.9 |
| page = recording — **new** | **73 ms** | 0.59 s | **63.1 %** | 80.6 | 80.4 | 79.2 | 80.6 | 81.4 |
| chart with ♩ — previous / new | 76 / 71 ms | 0.55 / 0.54 s | 62.8 / 63.5 % | 80.6 / 80.6 | 80.5 / 80.5 | 79.3 / 79.3 | 80.7 / 80.6 | 81.5 / 81.3 |
| full score with ♩ — previous / new | 36 / 35 ms | 0.17 / 0.17 s | 87.4 / 87.5 % | 82.2 / 82.1 | 81.9 / 81.8 | 79.7 / 79.6 | 81.7 / 81.6 | 82.0 / 81.7 |
| audio alone (no score) | — | — | — | 74.1 | 75.8 | 69.5 | 73.0 | 80.4 |

For orientation, chance / majority on this corpus at the chart vocabulary (`run.mjs --baselines`, test): root 7.9 / 14.6.
Chart bars on test: at chord changes unchanged (median 60 ms); inside holds median 247 → 221 ms, ≤ 150 ms 36.4 → 41.9 %, but
p90 0.80 → 0.90 s (dev: 1.19 → 0.89 s). Owner's chart (seen — the case that started it): every bar within 0.03 bar, ♩120,
one review row (the real one, bar 3) instead of 11; in the real app the panel reads "sheet bars 1–24 ↔ 0:01–0:49 · ♩≈120 ·
match 94%". Guards: `tests/score-link.mjs` (a page twice its recording through held chords; the old behaviour reproduced with
both fixes off; two pages SHORTER than their takes stay on pace, and picking by total cost stretches them; even spacing
between changes; a melody left alone; a ♩ marking adds no grids; a candidate grid past the DTW cap is skipped rather than
refusing the link — the ×½ grid has twice the segments, Codex on #207 — and the size refusal stays for when none fits).
Mutation-checked: no candidate grids, the total-cost pick, holds never ending, an oversized grid refusing the link — each
fails the suite.

**Also fixed — Sheet re-links were held for edits never made.** A Sheet link marks every chord `reviewed` (they are the
sheet's), and the Audio panel counted reviewed chords as the user's edits — so switching Chords follow, or the ◀ beat ▶ nudge,
stopped at "reading the recording again … removes your N chord edits" and nothing changed until confirmed (the real-app check:
Balanced left bar 6 on the page's Em). Sheet chords now carry `sheetSymbol`; only a review pick that changes one counts.
`bench/scanlink-e2e.mjs` (Sheet mode, a nudge step): 12/12.

**Still open.**
- **A page with the same progression twice can link to the second copy** (dev: Clapton at 1.5×, the whole take a chorus late).
  Skipping score before the recording costs the same as after it, so the two copies tie. Measured and NOT shipped: a dearer
  lead skip (+0.1 a beat) — fixes that song (1.5× p90 25.4 → 0.6 s) but costs elsewhere (0.6× ≤150 ms 66.2 → 64.4 %, full
  score 89.8 → 89.4 %, corrupt20 root 86.6 → 86.3). Needs more such pages before choosing.
- The 0.6× tail (p90 15.9 s on test, 0.48 s on dev) is not diagnosed: those are test songs, and looking at them would spend
  the held-out split. Diagnose on dev or on new material.
- Held bars stay ~4× worse than chord-change bars: inside a hold neither chroma nor attacks say where a beat is; a tempo that
  moves inside a long hold can't be followed.

```
node bench/scorelink.mjs --split dev [--pages 0.6,1.5,2] [--alignDiag 1] [--trialDump f.jsonl] [--barDump f.jsonl] [--engine copy.tsx]
```


## A link at ♩≈40 that left the page's first bars empty — fixed (2026-12-19)

**Report (iPhone):** after linking a recording to a scanned sheet, the chart's first half was empty: on the owner's
Rockin' Around the Christmas Tree (53-bar piano/vocal page from its text layer, Brenda Lee's record, 2:02) the first chord
was on beat 4 of bar 22.

**Cause, reproduced with the owner's files:** the page has no ♩, so the link picks among beat-grid candidates by match
less 0.3 × off-diagonal share (the 2026-12-18 rule). The tracker reads the record at ~71 bpm (half time). On its ×2 grid
(two tracker beats per score quarter) the DTW stretched page bars 23–43 over the whole recording at ♩≈41 and skipped the
rest of the page: match 0.700, off 0.125 → 0.663. The page front to back at ♩≈127 (×0.5 grid) scored 0.694 / 0.110 → 0.661.
A 0.002 margin put bars 1–22 before 0:00: in Balanced / Recording they had no decoded chords; in Sheet their chords sat at
negative times.

**Fix:** a soft pace prior on that pick: no cost for a path between ♩60 and ♩200 (`SCORE_LINK.paceRange`), 0.1 per octave
outside it (`paceWeight`; `opts.pacePrior: false` = the old pick). With a ♩ marking nothing changes (that pick is total
cost). Every trial now also reports `scoreCov` / `audioCov` (how much of the page and of the recording its path explains).
- Owner's files: bar 1 at 0.2 s, ♩≈140, page quarters 0–212, sheet agreement 98.7 %, no empty bars (sheet or decoded).
- `bench/scorelink.mjs --split dev --conds clean,noise` (every chart variant, pages 0.6–2×): **identical** to before — no
  synthetic link has a path outside ♩60–200, so the prior only acts on stretches like this one.
- Guard: `tests/score-link.mjs` "a real recording …" replays the real link from `tests/fixtures/link-rockin-features.json`
  (the page's chord names + the record's NNLS chroma frames and tracked beats — derived features, no audio; built by
  `scripts/link_features_fixture.mjs`) and checks the old pick still reproduces the stretch with `pacePrior: false`.

**Still open:** a chart honestly written below ♩60 pays a small cost (0.02 at ♩52); the "What Is Hip" page has no text layer
(Scan reads it by OCR) and no recording of it was supplied, so the owner's other screenshot (first chord at bar 49) is
presumed the same cause, not checked.


## The chord model reads along with a linked score (2026-12-25)

A linked recording was still read with the hand-built evidence alone, and as if it were an isolated instrument. It now gets the trained chord model
(`docs/SYNHARMONICS-V2.md` §13) and the full-record settings, with two rules that the score makes possible.

**What changed** (`analyzeAudioWithScore`; `opts.chordModel` = the model's evidence, absent = switched off, skipped or failed):
1. **A whole record is decoded as one.** `isFullRecord` (≥ 90 s with bass and drums) now counts here too: dearer chord changes, repeated parts read together. Clips and
   isolated instruments keep the old settings and, without the model, the old output byte for byte.
2. **A change is cheap where the score changes chord** (`_scoreChangePrices`, `SCORE_LINK.changePrice` 0.05; `opts.changePrices` in `hmmChordDecode` and `minDurationChordPath`).
   A flat dear price ironed out the quick changes of a dense score: Peg against its own Guitar Pro file, Balanced, majmin 92 → 87. A sheet knows *where* chords change even where
   it names them wrong, so the price is dear only inside what it holds.
3. **The sheet weighs double while the model listens** (`SCORE_LINK.withModel` 2). The model is a stronger witness than our own reading; at the old weight it talked Balanced out of
   right chords (an undamaged sheet: majmin 87 → 83).

The app listens once per recording; "Chords follow", the key, the names and another score re-read without listening again. The 🎯 switch stays in reach on a linked chart.

**How it was measured: `tests/bench/reallink.mjs`.** On real records the band's chart is the truth, so linking that same chart only measures copying. The bench damages the chart first: a
share of its written chords is moved by 2–10 semitones (`shift`), or misread the way a scan misreads (`misread`: the root's ♯ / ♭ lost or gained, minor ↔ major), and that sheet is
linked from scratch. Where the *record* differs from the band's chart, hearing it counts as an error, so the bench leans toward trusting the sheet. Review list: **caught** = share of the
time the sheet is wrong that is listed; **true rows** = share of the listed rows where it is wrong.

**Held-out songs** (26 recordings, 25 songs, Pro names; settings frozen on dev, one read; the split was read before for other settings, so **test (seen)**). chance 8.2 / 2.7 / 1.0 and
majority 8.9 / 5.1 / 5.1 (root / majmin / sevenths); the recording alone with the model 71.5 / 67.7 / 50.3.

| sheet | mode | root | majmin | sevenths | exact notes | bass | seg | caught | true rows | rows a song |
|---|---|---|---|---|---|---|---|---|---|---|
| right | Balanced, before | 90.1 | 89.8 | 89.3 | 87.3 | 91.6 | 90.2 | – | – | 15 |
| right | **Balanced, now** | **93.1** | **93.2** | **93.1** | **91.1** | **93.1** | **93.7** | – | – | **5** |
| 22 % wrong (shift) | the sheet, copied | 61.9 | 61.2 | 60.8 | 60.8 | 61.0 | 79.3 | – | – | – |
| | Balanced, before | 70.5 | 67.5 | 63.7 | 62.5 | 71.7 | 77.0 | 36 % | 78 % | 32 |
| | **Balanced, now** | **74.1** | **73.2** | **68.7** | **67.1** | **75.5** | **80.4** | **40 %** | **92 %** | **16** |
| | Recording, before → now | 69.6 → 76.2 | 65.3 → 73.1 | 58.7 → 67.0 | 57.0 → 64.1 | 70.5 → 78.6 | 70.7 → 77.3 | 61 → 63 % | 64 → 84 % | 62 → 25 |
| | Score, before → now | 65.5 → 65.3 | 63.1 → 64.8 | 61.5 → 62.0 | 60.4 → 60.9 | 66.7 → 66.4 | 80.4 → 81.1 | 0 % | – | 0 |
| | **Sheet (Scan), before → now** | the sheet's own | | | | | | **25 → 48 %** | **86 → 91 %** | 11 → 18 |
| 22 % wrong (misread) | the sheet, copied | 72.5 | 65.0 | 64.4 | 64.3 | 72.5 | 81.0 | – | – | – |
| | Balanced, before → now | 76.5 → 79.5 | 68.7 → 72.5 | 64.8 → 68.5 | 63.5 → 67.0 | 78.2 → 81.5 | 77.8 → 80.3 | 33 → 28 % | 74 → 84 % | 31 → 12 |
| | **Sheet (Scan), before → now** | the sheet's own | | | | | | **20 → 37 %** | **77 → 85 %** | 10 → 14 |
| 43 % wrong (shift) | Balanced, before → now | 58.4 → 64.0 | 53.4 → 61.5 | 45.9 → 52.3 | 44.5 → 50.0 | 59.5 → 67.0 | 65.9 → 70.6 | 45 → 47 % | 91 → 95 % | 49 → 24 |

Balanced, 22 % wrong: majmin per song +5.7 ± 2.0, 23 songs better, 1 worse. Without the songs the model may have learned from (Brandy, Easy, Make Me Smile) the gains are the same
(+5.9 / +3.9 / +8.4). Dev, same rows: Balanced 69.4 → 75.8 (shift), 65.4 → 70.3 (misread), 87.3 → 91.0 (right sheet); Sheet catches 20 → 47 %.

**Dense Guitar Pro scores against their own records** (`link-real.mjs --net 1` vs `--full 0`; Balanced, majmin, the score read on the link's clock as the truth; the change price was
chosen with these four, so they are dev): Peg 92.3 → 95.6 · Ain't Got Nothin' But The Blues 81.0 → 87.6 · Revelation 86.7 → 92.0 · What You Won't Do for Love (a solo-guitar arrangement)
60.9 → 70.5. With 20 % of the bars moved: 84.6 → 90.6 · 76.6 → 82.6 · 77.5 → 80.9 · 44.0 → 57.7.

**Isolated instruments, 60 s** (`scorelink.mjs --split dev [--net 1]`, all conditions, majmin): exact score 88.2 → 89.2, 20 % wrong 86.1 → 87.0, chord chart 85.5 → 86.1, chord chart 20 % wrong
84.3 → 84.5; root −0.9…+0.7. The model neither helps nor hurts much there.

**Measured on dev, not kept:** a flat change price (above) · the cheap price one half-beat to either side as well (more spurious rows) · the sheet's bass note at double weight too (majmin −1.5 on a
damaged sheet) · the doubled weight capped at 1 (Score then argued with a score it was told to trust: What You Won't Do 94 → 82) · model weight 0.05 / 0.08 (sevenths −1…−3) · in Sheet mode, no hint
from the sheet at all (true rows 81 → 73 %).

**Limits.** Sheet mode still misses about half of the wrong chords: a chord sharing three quarters of its notes with what is heard is not listed on purpose, and a wrong bar the record barely
states can't be. The link itself still matches our own chroma. Not tried on a real iPhone.
