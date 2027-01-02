# Charts, editing, exports and hand-offs

> Moved word for word out of `CLAUDE.md` on 2027-01-02. It records what was true when each section was written;
> where it differs from `CLAUDE.md` or the code, those win. File paths are from the top of the repo.

## Shared ChartPanel — editing, transpose, export

Both chart modes feed one `ChartPanel`. Anything that reads/writes a score does so
through the shared shape, so these work identically for Path A and Path C:

**View-layer decoupling (since 2026-06-20 — Roadmap Wave 2 #6).** `ChartPanel` is the
**controller** — it owns all state (`view`/`semis`/`simplify`/`arrange`/`exp`/playback
…), the score-transform memo chain (`simp → base → tscore`), and the export/playback/
handoff handlers. Its *render* is four **pure presentational sub-views** that take props
and return JSX (no engine internals, no own persistent state): **`MelodicNudge`** (the
amber simplify hint), **`LeadSheetView`** (`view==="chart"` — chords on the beat + inline
Edit; takes `musicKey` so the name doesn't clash with React list keys), **`GridView`**
(the compact one-symbol-per-bar cards), and **`ExportPanel`** (the export text / MIDI-byte
summary + copy/download). This is a **pure refactor** (behavior identical; guarded by the
transpile + contract tests) whose point is that the next views (Audio/Practice, Wave 3)
are just **more siblings switched on `view`** — they plug into this seam instead of
bloating the monolith. Lifting `semis`/transpose state out to the parent for persistence
+ off-thread re-parse stays a follow-on (it's the "then persist" half of the roadmap).
- **Simplify** (`simplifyScore(score, useSharp)`): opt-in "1 chord/bar" mode for
  dense transcriptions (melody + harmony), where the per-onset chart is noise. It
  weights each pitch class by the total duration it sounds, keeps the strong ones
  (drops passing tones), takes the bass from the **structural** tones (so a brief
  low melody note can't fake a slash), and runs that chroma through the engine →
  one chord per bar. **AUTO-ENABLED for a melodic chart** (see below), OFF for block
  harmony (Blue Sky / clean charts stay per-onset). Honest
  limits: **rootless** / heavily-altered jazz voicings (e.g. Steely Dan) won't always
  match a lead sheet — Edit + Transpose cover the gaps, and MusicXML import is the
  high-fidelity route. (The common extensions `7♭9`/`7♯9`/`9`/`m9`/`maj9`/`add9`/`6/9`/
  `m(maj7)` ARE now modelled in `QUALITIES` — see Invariant 1.)
  - **Melodic detection + auto-Simplify** (`isMelodicScore`/`melodicFraction` in
    `engine.tsx`, the shared pure test; `melodic` memo in `ChartPanel`): a chart is
    "melodic" when **≥50%** of its events are single-note (`midis.length === 1`, over
    **≥4** events) — an arpeggiated part, a lead line, or a single-note PDF/tab head,
    not block harmony. Such a chart would otherwise export "quartered" (one chord per
    arpeggio note, e.g. `B_Ab_F#_B …`), so **Simplify is turned ON automatically** (the
    `simplify` state lazy-inits from `isMelodicScore(score)` and re-applies on every
    score change — upload / part switch / decode / restore), with the raw per-onset view
    **one toggle away**. Because export / handoff derive from the `simplify` state
    (`simp → base → tscore`), the CSMPN/CSML/handoff a melodic chart sends is the clean
    fakebook. When the user manually toggles Simplify **off** on a melodic chart the
    amber **Turn on Simplify** nudge (gated on `melodic && !simplify`) reappears to offer
    it back. Validated (`npm test`): Blue Sky's block chart reads < 50% single → not
    melodic (Simplify stays off); an all-single-note (arpeggiated) chart reads 100% →
    melodic (auto-on); a 1-event chart is below the `minEvents` gate; a mostly-block
    chart (25% single) is not melodic. No false positives on the validated chord charts.
- **Arrange** (`arrangeScore(score, template)`, Roadmap Wave 2 #8): the inverse of
  Simplify — turns a *harmonic* chart into a rhythmic **arrangement** by stamping a
  comping/strum template across each bar; each hit carries the chord **sounding at
  that position** (so multi-chord bars keep their changes). Pure + deterministic, no
  model — `ARRANGE_TEMPLATES` are fixed per-beat sub-patterns (meter-independent, so
  a 3/4 bar gets 3 hits): **`block`** (keep existing onsets = a clean sustain),
  **`quarters`** (one strum/beat), **`eighths`** (straight eighths),
  **`shuffle`** (swung eighths, long-short, flagged `tuplet:3` so CSMPN/CSML draw the
  triplet bracket), **`sixteenths`** (four/beat) and **`skank`** (reggae/ska off-beat
  — one hit per beat on the "&"). Honest limit: CSMP's `{hybrid}` grid is
  eighth-resolution, so `sixteenths` round-trips *lossily* into the slash-rhythm
  (positions collapse), but the SCORE (qbeat/qdur) is exact so MIDI/ABC/playback render
  all 16ths faithfully. Output is the **same score shape** every parser emits, so it
  flows untouched through the exporters (CSMPN/CSML `{hybrid}` slash-rhythm, MIDI,
  ABC), playback, transpose and key analysis — **zero new plumbing**. Pipeline order
  in `ChartPanel` is **simplify → arrange → transpose** (`simp`/`base`/`tscore`
  memos); the **Arrange…** `<select>` default OFF, unknown template = safe
  passthrough. Validated headlessly (`npm test`): quarters tracks `C C G G` across a
  C·G bar, honours the 3/4 bar (3 hits), eighths = 8 hits, block = the original `C G`,
  shuffle = 8 `tuplet:3` hits emitting `t3` in CSMPN, and the arranged score still
  exports `{hybrid}` + lays 11 timed playback events.
- **Editable chords**: tap-to-relabel in *Edit* mode writes an `overrides` map
  (`"<bar>.<beat>" → symbol`), lifted to the parent so it survives view/transpose
  switches and flows into export. Blank reverts to the detected symbol; edits are
  marked `*`.
- **Transpose** (`transposeScore(score, n, useSharp)`): shifts every event's MIDI
  by `n` and lets the engine **re-name** the chord (spelling follows the ♯/♭
  toggle for free). Frets are dropped (position-specific); readouts fall back to
  the transposed pitches. `n === 0` is a passthrough.
- **Export**: `scoreToChordPro` (grid), `scoreToABC`, and `scoreToMusicXML`. ABC
  emits the actual chord tones as notes **plus** the symbol as a guitar-chord
  annotation, so the output is real, *playable* music (validated by playing it);
  it carries `Q:` tempo, the detected `K:` key, and mid-tune meter via `[M:n/m]`.
  **MusicXML export** writes both a `<harmony>` (chord symbol → MuseScore/Guitar
  Pro show it above the staff) AND the voiced `<note>` pitches, so it re-imports
  as real music *and* **round-trips through `parseMusicXML`** (the notes
  reconstruct the same symbols — that round-trip is a test, incl. the full 165-bar
  Blue Sky score). MusicXML durations and onsets follow `qdur`/`qbeat`, with
  divisions raised for tuplets and `<time-modification>` on tuplet notes; the
  displayed integer `durBeats`/`beat` grid is not accurate enough for this export.
  All exporters honour `overrides` and the current transpose;
  ChordPro/ABC/MusicXML all carry the detected key.
  - **MIDI export** (`scoreToMidi`, Roadmap Wave 2 #9): a 6th exporter — a pure,
    deterministic **Standard MIDI File** (format 0, PPQ 480) returning a
    `Uint8Array`. Same timing model as `scoreEventTimes`/ABC (a "beat" = one
    `1/beatType` note = `4/beatType` quarters; per-bar `timeSig` → time-sig metas;
    tempo from `opts.tempo`). Writes the actual voiced `event.midis` (so the
    caller passes the already-transposed score). Binary, so the export panel
    offers **download only** (no copy) with a byte-count summary. Unit-tested
    headlessly via a minimal SMF walker (note-on count = voiced pitches, C triad
    present, +2 transpose → D triad, deterministic, 480 PPQ, 120 bpm = 500000us).
  - Every export can be **copied** to the clipboard OR **downloaded** as a real
    file from the preview panel (`download()` in `ChartPanel` — per-format
    extension/MIME: `.abc`, `.musicxml` → `application/vnd.recordare.musicxml+xml`,
    `.mid` → `audio/midi`, `.chordpro`, `.csmpn`, `.csml`; filename from the chart
    title via a Blob + anchor).
- **Key + roman numerals** (`analyzeKey`, `analyzeKeyCandidates`, `romanFor`, `keyName`):
  scores all 24 keys by **harmonic FUNCTION** — see "Key detection v2" below for the model
  and the ♭VII defect it fixed — and picks the best; the **key is user-correctable**
  (`KeyPicker` → `parseKeyName`), and the override flows through the same `opts.key`
  every exporter reads. The `I·V·vi` toggle captions each chord with its
  function relative to that key (non-diatonic → absolute symbol); the detected key
  shows in the meta row and flows into export (`K:` line for ABC, `{key:}` for
  ChordPro). Chord class is parsed from the symbol suffix (`_classOf`); minor keys
  accept a major/dominant V (harmonic) and a leading-tone vii°.
- **Playback** (▶ Play, ♩=BPM): in-browser **Web Audio** synth, no deps. Pure
  `scoreEventTimes(score, bpm)` flattens the score into timed chord events in
  **seconds** (a "beat" = one `1/beatType` note → `4/beatType` quarters, same
  conversion as ABC; per-bar timeSig keeps the clock right through meter changes);
  `playScore` schedules triangle-osc voices with a short envelope and lights a
  **playhead** (`onEvent` → highlighted chord). Tempo comes from MusicXML
  (`<sound tempo>` / `<metronome>`), defaulting to **100** (PDF has none). Plays
  the *transposed* score, so what you hear matches what's shown. The scheduler is
  unit-tested; the Web Audio glue itself is browser-only (smoke-test on hardware,
  same category as the PDF.js worker).
- **Reference audio** (🎵 Reference audio / ▶ Play with chart, 2026-06-20): attach a
  real recording (e.g. an isolated-vocal stem) and play it back while the chart's
  **exact** (notated MusicXML/GP or recognised) harmonies **highlight in sync** — the
  "score is ground truth, audio is the reference" idea. Reuses the pure
  `scoreEventTimes(tscore, bpm)` as the beat→seconds map (computed once at play start);
  an rAF loop sets `playKey` to the event active at `ctx.currentTime`, so the existing
  chart highlight follows the recording. Two sync modes: **♩= linear tempo map**, or
  **🎯 Auto-align (DTW)** — see below. Browser-only glue (engine stays pure;
  decode/playback are device-only). Substrate for the personalized vocal-harmony
  training roadmap.
- **DTW auto-sync** (`alignPcmToScore`, 2026-06-20): automatic audio↔score alignment so
  the highlight tracks the recording with **no manual ♩=**, and through tempo drift /
  rubato a linear map can't. Pure + headless-tested: match the audio's chroma sequence
  (`pcmChromaSequence`) against the score's expected chroma (`scoreChromaSequence`, one
  vector per event) via **Dynamic Time Warping** (`_dtw`, cosine distance `_cosDist`) →
  the lowest-cost monotonic path → **sec→event-key segments** the playhead follows. Run
  **off-thread** (`alignPcmToScoreOffThread` via `_engineRPC`, main-thread fallback); the
  UI downsamples the attached audio to 16 kHz for it. Validated (`npm test`): identical
  seqs → zero-cost diagonal, a time-stretched copy aligns end-to-end, and synthesized
  audio played with UNEVEN timing (C 1.0s / G 0.4s / Am 1.4s) maps each region to the
  right chart event. Only the PCM decode is device-only. This is also the labeling step
  for the future on-device personalized-harmony training (aligned audio→notated pairs).
  - **Energy gate (2026-07-05):** a real recording has a silent lead-in / trailing silence
    (count-in, room tone, applause). `pcmToChroma` normalises EVERY frame to unit max, so
    silence becomes a full-magnitude NOISE chroma — and DTW's fixed endpoints (frame 0 →
    event 0, frame N → event M) would force that silence onto the FIRST/LAST chord and
    shift the whole alignment. So `alignPcmToScore` now gates on **RMS energy** (same idea
    the sibling `transcribeChords` already used): `pcmChromaSequence` carries each frame's
    `energy`; the aligner **trims** leading/trailing silence before DTW so the endpoints
    anchor to real music, and nulls any interior silent frame (a mid-song pause → rest →
    no highlight; it also passes a **zero vector** into the DTW so it can't drag the warp
    toward a wrong chord). Silent regions become **null-key segments** (highlight cleared).
    `energyGate` defaults to `0.08·maxEnergy`. Guarded by a `npm test` regression: a synth
    take with a **0.6 s silent lead-in** maps the lead-in to `null` and still resolves C/Am
    to the right events once the music starts.
  - **Accuracy + confidence (2026-07-05):** three additive upgrades so the warp matches real
    recordings better and stays honest. **`alignPcmToScore` now returns `{ segments, confidence }`**
    (was a bare segments array) — callers destructure `.segments`; the UI reverts to the linear
    ♩= map when `confidence` is low.
    - **Duration-weighted score columns** — `scoreChromaSequence` emits **~1 DTW column per beat
      of each event's `qdur`** (was one column per event regardless of length) + **emphasises the
      bass pc (usually the root) and its 5th**, so the warp knows how long a chord should sound
      (the rubato/tempo-drift case) and the chroma looks like a real chord (root loud). This makes
      the returned sequence longer with repeated keys — the segment builder collapses them, so
      downstream is unchanged.
    - **Audio-chroma smoothing** — the aligner averages each frame's chroma over ±`smoothHalf`
      (default 1 = 3-frame window) **non-gated** neighbours before DTW, killing per-frame jitter
      at chord edges (the smoothing `transcribeChords` had, which the raw `pcmChromaSequence`
      lacked). Silence never bleeds in (gated neighbours skipped).
    - **Confidence + auto-fallback** — `confidence` = mean cosine similarity over the matched,
      **non-silent** frames (silence excluded so a lead-out can't tank it). The UI adopts the DTW
      segments only when `confidence ≥ 0.35`, else it keeps the ♩= map and says the match was weak
      — so a wrong stem / wrong chart no longer silently mis-highlights. Measured margins are wide:
      a clean matching take reads **~0.94**, a tritone-disjoint chart **~0.02**.
    - Guarded by `npm test`: a 3-beat event spans 3 columns / 1-beat spans 1, the bass pc outweighs
      the 3rd, the matched take reads high confidence and a pitch-disjoint chart reads `< 0.3`, and
      the existing uneven-timing + silent-lead-in mappings stay byte-identical (smoothing didn't
      shift them).

`_abcPitch`/`abcDur` invariants: middle C (C4 = 60) is ABC `C`, C5 is `c`, and every pitch is
written relative to `K:` (the K:-blind `midiToAbc` is gone; see "ABC notation 2.1 compliance"); ABC
duration is a reduced fraction of `L:1/4` (`durBeats·4/beatType`), so simple
meters stay integers and 6/8-style beats become `/2`.

## Integration — CSMPN export + Chord Sheet Maker Pro handoff (2026-06-11)

Tab Translator Pro is the **front of the pipeline**: it turns a tab/PDF/Guitar
Pro/MusicXML/Power Tab file into a recognised chord chart. **Chord Sheet Maker
Pro** (CSMP) is the **finishing app** — fake-book layout, slash-rhythm rendering,
print/PDF, setlists. This integration lets a recognised chart flow straight from
the decoder into CSMP in CSMP's own native language, with one tap.

### `scoreToCSMPN(score, opts)` — a 4th exporter (sits with the others)

Mirrors `scoreToChordPro` exactly but emits **CSMPN**, CSMP's native fake-book
source (not ChordPro). Output shape:

```
Title: …            ← opts.title
Composer: …         ← opts.composer (omitted if absent)
Key: …              ← keyName(opts.key, useSharp) (omitted if no key)
Time: n/m           ← score.timeSig
Tempo: …            ← opts.tempo (omitted if absent)
Tuning: …           ← score.tuning (Drop D / Standard…; omitted for PDF charts)
Capo: n             ← score.capo (GP3/4/5; omitted when 0)

- Chart                   ← one CSMPN section marker
Bb7 | Bb7_A7_D7 | Eb6 | % ← bars delimited by `|`, `||` at section/chart end; 4/row
```

**`{hybrid}` positions count the METER's unit (fixed 2026-12-01).** CSMP's spec, parser, renderer and
playback read a position in the denominator's unit — eighths in 6/8 · 9/8 · 12/8, halves in 2/2 — but
this exporter wrote quarter positions (`_csmpnHybridPos(cumQ)`), squeezing a 12/8 bar's rhythm into its
first half and writing 2/2 positions 3–4, which CSMP rejects. It now writes `_csmpnHybridPos(cumQ·den/4)`;
4/4 and 3/4 are unchanged. `npm test` pins 12/8 dotted quarters → `1 4 7 10` and 2/2 quarters →
`1 1& 2 2&` (mutation-checked). CSMP's own Guitar Pro importer had the same bug and was fixed with it.

**`{hybrid}` is ONE BLOCK PER SECTION (fixed 2026-12-01, contract gap A).** CSMP's `parseHybridChartFromCSMPN`
maps the k-th `{hybrid}` block to the k-th section and numbers bars within it; this exporter wrote one block
for the whole song (`bar1…barN`), so every bar after the first section lost its rhythm ("[Verse] bar3 does not
exist"). Bars are now grouped exactly as the `- Label` markers are written (bars before the first label are their
own section), each group gets a block numbered from 1, and an empty section keeps an empty block so later blocks
stay with their sections. Found by CSMP's `ttp-csmp-contract` skill: corpus parts with the section warning
82 → 0, parts failing any check 129 → 73 (the rest are gap B meter changes and gap C onset collisions).

**CSMPN grammar — the native chordsheet.com syntax (updated 2026-07-06):** the export
now emits the finishing app's **native chordsheet.com bar syntax** (CSMP Sprint 18) so a
decoded chart reads identically to a chart authored by hand in chordsheet.com's language —
matching CSMP's own GP-importer house style. Bars are delimited by **explicit barline
tokens**: `|` between bars, `||` a double/section-end bar, `|:`/`:|` a repeat, `|]` a final
bar. CSMP's `parseBarStructures` (chord-sheet-maker-pro/chordProcessing.js) **filters every
barline token** (`isBarlineToken`) and takes each whitespace token between them as a bar, so
a multi-chord bar **must still** join its chords with `_` (`Bb7_A7_D7`) — a space would make
them separate bars (that space-vs-`_` distinction was the original real bug; joining with `_`
is what makes `Bb7_A7_D7` one bar regardless of the surrounding `|`). `%` collapses a bar
that repeats the previous one (simile); an empty bar is `N.C.`; `1.`/`2.` prefix an ending
bar. Verified end-to-end through CSMP's actual `parseCSMPN` + `parseBarStructures` with
**zero warnings** — `|: C | G :|` + `1. Am | 2. F ||` → 4 bars `[C,G,Am,F]`, 2 markers,
repeat + 1./2. endings captured; `C | % | N.C. | G_Am |` → `["C","%","N.C.","G_Am","F"]`.

**Family enharmonic default (2026-06-14):** the engine's DEFAULT spelling
(`useSharp=true`, the "Default ♯♭" toggle) is the family-wide table **`C C# D Eb E F
F# G Ab A Bb B`** — ALWAYS `Bb · C# · Eb · F# · Ab`, never `A#/Db/D#/Gb/G#`. This is
`NOTE_SHARP` (renamed in spirit; the constant still drives `symbolOf`/`fretToMidi`);
the "Flats ♭" toggle (`NOTE_FLAT`) remains the explicit all-flats override. Smoke-test
expectations updated accordingly (`Peg` → `… E7 | Ebmaj7`; Anthropology → `Gm7/Bb …`;
Yardbird → `… Ebaug/B …`) — same pitch classes, family-default spelling.

**Invariants (don't regress):** the engine spells notes ASCII (`C#`/`Bb`, see
`NOTE_SHARP`/`NOTE_FLAT`) so tokens are CSMPN-ready with **no** normalisation; the
unrecognised/rest symbol `"—"` maps to CSMPN's no-chord token `N.C.` via
`_csmpnSym`; overrides/transpose/♯♭/key/tempo flow in through the **same `opts`**
the other exporters use (the caller passes the already-transposed `tscore`). It
deliberately does **not** emit ChordPro `{start_of_grid}` directives — CSMPN uses
bare pipe bars. Wired into `doExport` (new `"csmpn"` branch) and the export-button
row (the **CSMPN** button), with a panel hint.

#### `{tab}` + `{hybrid}` fidelity blocks (the two upgrades, 2026-06-11)

`scoreToCSMPN` also emits the data only the decoder has — the **real fingering** and
the **real onset rhythm** — as the same `{tab}`/`{hybrid}` blocks CSMP's GP importer
produces, so Pro renders a TAB staff + chord diagrams + slash-rhythm instead of
generic shapes and even slashes. Both default ON; `opts.tab:false` / `opts.hybrid:false`
suppress them (plain fakebook).

- **`{tab}`** — unique chord voicings from `Event.frets` (`{engIdx→fret}`, 0 = low E …
  5 = high e). `_csmpnVoicing` orders them **high-e (string 1) → low-E (string 6)** and
  mutes absent strings (`x`) — the exact order CSMP's `parseTabVoicings` expects.
  First-seen voicing per chord wins (matches the GP importer). The frets were **read off
  the page**, so the diagram is the actual fingering. Naturally empty after transpose
  (`transposeScore` drops position-specific frets), so a wrong fingering is never sent.
- **`{hybrid}`** — one `barN:` line per bar; each event is `pos:dur(chord)` (rests
  `pos:r dur`). Beat position uses **cumulative-quarter** units via `_csmpnHybridPos`
  (mirrors importGuitarPro's `_cumQToHybridPos`: frac ≥ 0.4 → the `&` off-beat); duration
  is **floor-mapped** by `_csmpnDurLetter` to the largest `w/h/q/e/s` ≤ the gap, because
  CSMP's `parseHybridBarLine` **drops** any event that overlaps the previous one
  (`beat < prevBeat + prevBeats`). Source of timing is the event's true `qbeat`/`qdur`
  (`?? beat`/`?? durBeats` fallback). `cumQ = qbeat·4/beatType`.

Both blocks are **non-destructive**: CSMP's plain `parseCSMPN` renders the pipe bars and
ignores `{hybrid}`; `{tab}`/`{hybrid}` only light up in Pro's Slash-Rhythm View.

#### Tuplet `tN` flags in `{hybrid}` (Phase 1 fidelity, 2026-06-11)

`{hybrid}` events now carry CSMP's `tN` flag (e.g. `1:e(Dm7)t3`) for triplet/N-tuplet
runs, so jazz/shuffle changes round-trip to Pro's triplet brackets instead of being
mis-spaced on the straight grid.

- **Tuplet is captured, not inferred.** Each rhythm parser already reads the tuplet but
  discarded it; now it's threaded onto the event as `e.tuplet` (group size, 0 = none):
  GP3/4/5 via `_gpReadDuration` (side-channel `r._tuplet`, **same bytes** — zero
  alignment risk) → the beat → `_gpBuildScore`'s onset → event; GP6/7/8 via
  `_gpRhythmTuplet` (`PrimaryTuplet num`); MusicXML via `<time-modification>
  <actual-notes>`. `transposeScore` preserves it (object spread). PDF/PowerTab carry 0.
- **Written note value, not sounding.** A triplet-eighth sounds 1/3 quarter but is
  *written* as an eighth; the export recovers the notated value (`sounding × N/normal`,
  `_csmpnTupNormal`: 3→2, 5/6/7→4, 9→8) so it emits `e`, not `s`. CSMP skips its overlap
  check for same-tuplet events, so the contiguous quarter-grid positions are kept.
- **No spurious brackets.** `tN` is emitted only when the event sits in a run of **≥2**
  same-tuplet events — a lone tagged note would draw a bracket over one notehead.
- **Honest limit (the score model is harmonic):** consecutive *identical* chords collapse
  to one event (clean lead-sheet behaviour), so a same-chord triplet *strum* is one event,
  not three — `tN` mainly benefits **distinct-chord** tuplet runs (common in bebop:
  `Dm7 G7 C` triplet). Verified end-to-end: Anthropology.gp5 → 3 events/3 flags,
  blue-sky.gp (GP7/8) → 8/8, non-tuplet files → 0 (no false flags).

### Reverse handoff RECEIVER — "Decode this tab" (Phase 2, 2026-06-11)

The loop is now **bidirectional**. A finishing app (CSMP / chord-sheet-maker, same
GitHub Pages origin → shared localStorage) can hand a raw **GP / MusicXML / Power Tab /
PDF** file BACK here for recognition with this engine (the strongest fret→chord + key
engine in the trio — CSMP's GP importer guesses chords with a weaker inline table).

- **Contract (mirror of the forward one):** opened at `?import=decode`, the file bytes
  ride in `localStorage["ttp:decode:v1"]` as base64: `{ v:1, source, createdAt,
  filename, b64 }`. No format field — `parseGuitarProOrXML` and the `%PDF` magic-byte
  check detect the format from the bytes.
- **Two mount effects** in `TabDecoderPro()`: the first reads + clears the key
  one-shot, base64-decodes into a `decodeRef` and strips the URL param; the second
  processes it — `%PDF` → the PDF pipeline (`extractTokens` + `buildChart`, **gated on
  `pdfReady`** so it waits for PDF.js), else → `parseGuitarProOrXML` → `setMode("xml")`.
  Both lands set the same state the file inputs do (`xmlScore`/`xmlName` or `chart`), so
  it renders through the normal ChartPanel and the part picker works. Wrapped in
  try/catch — a bad payload can never wedge boot.
- Lands on **part 0** by default (same as a normal upload); the user switches parts.
- **Validated end-to-end** (headless round-trip probe): a real `blue-sky.gp` →
  chunked-base64 envelope (217 KB JSON, well inside quota) → `atob` → `Uint8Array`
  (byte-identical) → `parseGuitarProOrXML` → 165-bar score. The CSMP **sender** is the
  `Decode tab → Tab Translator Pro ↗` import-menu item (`fileInputDecode` →
  base64 → `ttp:decode:v1` → `…/Tab-Translator-Pro/?import=decode`).

### Direct handoff → CSMP (`sendToPro`, the **→ Chord Sheet Maker Pro** button)

Both apps deploy to the **same GitHub Pages origin** (`quantumq1981.github.io`), so
they **share `localStorage`**. The handoff reuses CSMP's existing, already-shipped
receiver (`consumeCsmHandoff` in CSMP `index.html`, contract in
`chord-sheet-maker/docs/HANDOFF-CONTRACT.md`) — Tab Translator is now a **third
sender** alongside `chord-sheet-maker`:

1. Build the **v1 envelope** `{ v:1, source:"tab-translator-pro", createdAt,
   title, transposeSemitones, enharmonic, formats:{ csmpn, chordpro, musicxml? } }`.
   CSMPN is preferred; ChordPro/MusicXML ride along as fallbacks. MusicXML is
   **dropped when > 1.5 MB** to stay inside the localStorage quota.
2. `localStorage.setItem("csm:handoff:v1", JSON.stringify(env))`.
3. `window.location.assign(`${location.origin}/chord-sheet-maker-pro/?import=handoff`)`
   — **same-tab** nav (mobile popup-safe). CSMP reads the key once, clears it,
   loads the chart via its own import pipeline, and strips the query param.

Wrapped in try/catch so a failure never wedges the UI. The envelope `source` lets
CSMP credit the import ("Imported from Tab Translator Pro — …").

**Why localStorage, not a URL payload:** charts (esp. with the MusicXML fallback)
exceed the ~2 KB practical URL limit; localStorage has MBs and is shared at the
origin. The contract is versioned (`:v1` + `v:1`) so an old sender + new receiver
can never silently misread a payload.

### `scoreToCSML(score, opts)` — ChordSlashML (a 5th exporter)

ChordSlashML is CSMP's **other** native format (the `window.csml` live editor) — a
**different grammar** from CSMPN fakebook, so it gets its own exporter:
`[Section]` labels (square brackets) and **pipe-delimited measures** whose **beat
slots are space-separated**. Each measure has `_csmlBeats(timeSig)` slots
(`4/4→4`, `12/8→4`, `6/8→2`, `9/8→3`, `3/4→3` — `den===8 && num%3===0 ? num/3 : num`,
mirroring CSMP's `beatsPerMeasure`). A chord sits on its beat slot; a **space-separated**
`_` holds the previous chord; `.` is a leading rest; **`A_B` joined (no spaces)** is a
compound beat (two chords share one slot). Each event's slot = `round(qbeat·pulses/num)`,
so the **per-bar meter is honoured** (a mid-tune 3/4 bar emits 3 slots). Example:
`| C _ G _ | A7 _ _ _ | F _ _ |`. Wired into `doExport` (`"csml"`) + the **ChordSlashML**
export button. No `{tab}`/`{hybrid}` blocks (those are CSMPN-only).

**Validation** (`npm test` + a cross-app probe): the CSMPN test asserts a multi-chord
bar uses `_` (`C_G A7 F`, **not** the old space-joined form), the `Title`/`Time`/`Tempo`/
`Key` headers and `- Chart` marker, and no ChordPro grid directives. The CSML test asserts
`[Chart]` labels and beat-slotted measures with per-bar meter (`| C _ G _ | A7 _ _ _ | F _ _ |`,
the last bar 3/4), and a 12/8 measure mapping to 4 slots (`| Bb7 _ A7 _ |`). The `{tab}`/
`{hybrid}` test (synthetic 2-event bar with frets) asserts the voicings come out
high-e→low-E with muted strings (`G: 3,0,0,0,2,3`, `C: x,1,x,2,3,x`), the rhythm on beats
1 & 3 (`bar1: 1:h(G) 3:h(C)`), the `tab:false`/`hybrid:false` opt-outs, and no `{tab}` after
transpose. **Both formats were round-trip-verified through CSMP's actual `parseCSMPN` +
`parseBarStructures` and `csml.parse`** — correct bar counts, multi-chord `_`, `%` simile,
and compound-meter slots, with **zero CSML parse warnings**.

#### Sections + repeats + endings (structure round-trips, 2026-06-13)

A decoded chart now carries the **section labels, repeat barlines and 1st/2nd endings**
the source files already encode — captured (not inferred), the same way tuplets were:

- **Score model:** each bar gains optional `section` (label that starts at this bar),
  `repeatStart`/`repeatEnd` (bool), and `ending` (`"1"`/`"2"`/… or null).
- **Capture sites (zero alignment risk — read the bytes/elements already present):**
  - **parseGPIF** (GP6/7/8/GPX) — gpif `<Section><Text>`, `<Repeat start/end>`, `<AlternateEndings>`.
  - **parseGP345** (GP3/4) — measure-header flags `0x04` (`|:`, flag only), `0x08`
    (`:|` + count byte), `0x10` (alt-ending bitmask → `_gpEndingLabel`), `0x20` (marker = section).
    Threaded via a parallel `meta[]` array → `tr.measures[m].meta` → `_gpBuildScore` → bar.
  - **parseGP5** — same flags, different byte order (marker before key-sig before alt-ending).
  - **parseMusicXML** — `<rehearsal>` text, `<barline><repeat direction>` (`forward`/`backward`),
    `<ending number type="start">`.
  - PDF/PowerTab carry none. `transposeScore` (object spread) and `simplifyScore`
    (explicit `mk` carry) preserve all four fields.
- **Emit:** `scoreToCSMPN` groups bars into `- Section` blocks and emits `|:`/`:|` barline
  tokens + `1.`/`2.` ending tokens. `scoreToCSML` emits `[Section]` labels, `|:`/`:|` barlines
  (with a token builder that handles abutting repeats), and endings as `[1st Ending]`/
  `[2nd Ending]` labels (CSML's grammar has no inline ending token — matches the user's
  example). A section-less score still falls back to one `- Chart` / `[Chart]` block.
- **Verified on real GP through CSMP's parsers (0 warnings):** *Steely Dan – Black Cow*
  → 5 sections (`-Intro -Verse -Chorus …` / `[Intro] [Verse] …`); *Robben Ford – Revelation*
  → sections + `|:`/`:|` + `1.`/`2.` tokens (CSMPN) and `[1st Ending]`/`[2nd Ending]` (CSML).
  Deterministic unit test covers all three markers in both formats.

### Future integration ideas (analysis — partly built)

See `docs/INTEGRATION-IDEAS.md` for the full write-up. **Shipped:** the `{tab}`
fingering round-trip, the `{hybrid}` rhythm scaffold (above), the reverse **"Decode
this tab"** link **(4)**, and **(3)** the **`Tuning:`/`Capo:` headers** — CSMPN + CSML
now emit the parser-detected tuning (`score.tuning`) and capo (`score.capo`, captured
free from the GP3/4/5 bytes already read; `opts` can override) via the shared
`_csmPerfHeaders` helper, so Pro renders the right TAB/diagrams instead of assuming
standard + no capo (validated: gp3 → `Tuning: Standard`, synthetic Drop D + capo 2,
capo 0 / PDF charts omit the lines). Remaining: **(5)** share the recognition engine
as a zero-dep module across the trio.

### ABC notation 2.1 compliance + the Alembic `.abc` collision (2026-10-13)

**The report:** the ABC download "is being read as Alembic 3D" — the open-source 3D-graphics
interchange format that also uses `.abc`. **Root cause: the extension, not the bytes.** iOS /
iPadOS / macOS resolve a file's type from its extension, and Apple's Model I/O framework
system-declares `.abc` as **Alembic** (`kUTTypeAlembic`), so a downloaded `song.abc` lands in
Files/Finder as a 3D object, Quick Look tries to render geometry, and ABC apps aren't offered.
Audited every ABC writer against the abc standard v2.1 (abcnotation.com; abcnotation.com itself
was DNS-blocked from the dev sandbox, so the rules were taken from the standard's text via
search excerpts + mirrors, and the output was then **verified with abcjs — the parser
abcnotation.com's own tools use — and music21**). Findings + fixes, all three ABC exporters
(`scoreToABC`, `scoreToMultipartABC`, and `scoreToBrassABC` through `scoreToABC`):

- **File header** (`_abcFileHeader`, standard §2): line 1 is the **file identification line
  `%abc-2.1`** (the `%abc` magic is what identifies ABC music notation, and the version makes
  readers apply 2.1 strictly), then **`I:abc-charset utf-8`** (utf-8 is the 2.1 default, but
  titles / part names such as "B♭ Trumpet" or "—" can be non-ASCII and pre-2.1 readers assume
  Latin-1), a `%` comment, and the **empty line** that must separate the file header from the
  first tune's `X:`. No BOM (the standard says readers should ignore one; we don't emit it).
- **Media type**: `ABC_MIME = "text/vnd.abc"` (IANA-registered, the type the standard
  prescribes). The ChartPanel download used to send ABC as `text/plain`.
- **The Alembic collision** (`useAbcExt` / `_isApplePlatform` / `abcMimeFor` /
  `AbcExtToggle` in `TabDecoderPro.tsx`, browser-only glue): the standard itself names `.txt` as
  the fallback where a system restricts file types, so on **Apple platforms** downloads save as
  **`song.abc.txt`** (`text/plain;charset=utf-8` — plain text: previews, shares, opens in any ABC
  app; `.abc` stays visible in the name), elsewhere the standard **`song.abc`**
  (`text/vnd.abc;charset=utf-8`). A one-tap "use .abc / use .abc.txt" toggle sits next to both
  ABC downloads (chart export + vocal score) and is remembered per device (localStorage,
  try/catch — a convenience only). The vocal panel also gained **⧉ Copy ABC** (paste straight
  into abcnotation.com / abcjs / any ABC app — no file type involved at all).
- **Wrong pitches in the single-part ABC (the follow-up flagged in Vocal score v2).**
  `scoreToABC` wrote pitches with the K:-blind `midiToAbc`, so in `K:E` a G♮ written `G` sounded
  G♯, and `^C … C` in one bar sounded C♯ twice. It now spells with `_keySpeller(key)` and writes
  every pitch **relative to K:** via `_abcPitch`.
- **`K:` names disagreed with the notes** in two minor keys: the family-default names `Ebm` /
  `Abm` mean 6/7 **flats** in ABC, while the notes were spelled against D♯m/G♯m's sharps.
  `_abcKeyName(key)` now names K: with the same speller (`D#m`, `G#m`, `Db`, `F#`, …).
- **Accidental carry must survive every reader** (`_abcAccidentalTracker`). ABC readers disagree
  on how far an accidental reaches — the 2.1 `%%propagate-accidentals` directive has three
  settings (not / octave / pitch), abcm2ps historically carried per octave, and **music21 does
  not carry at all** (measured: it read `=B,3/2 … B,/2` as B♭). So the ABC writer prints an
  accidental whenever a note differs from the key signature OR from what an earlier accidental
  in the bar would carry under the pitch-class or same-octave rule; a note equal to all of them
  stays bare. Cost: an occasional courtesy accidental on a repeated chromatic note. MusicXML
  keeps standard engraving (`_accidentalTracker`) because its pitches are absolute.
- **No-chord text**: the engine's `—` placeholder is written as `"N.C."` (`_abcChordName`).

**Measured** (round-trip: every exported pitch parsed back by **abcjs**, `setUpAudio({chordsOff})`,
vs the score's MIDI; old exporter → new): Blue Sky (K:E) 2 → **0** wrong pitches, Peg 8 → **0**,
Anthropology (K:B♭) 32 → **0**, Au Privave (K:F) 8 → **0**, Yardbird 9 → **0**, the same tune
forced into D♯m / G♯m 378 / 380 → **0**. **0 abcjs parse warnings** on every file, including the
multi-voice vocal samples and brass ABC. music21 agrees (0 wrong) everywhere except Blue Sky,
where music21 itself duplicates notes after the inline `[M:4/4]` meter change (the file has
exactly 914 pitches; abcjs reads 914) — a music21 parser limit, not ours. Real browser (headless
Chromium, iPhone UA vs desktop UA): the vocal **and** chart ABC downloads save as
`25or6.abc.txt` on iPhone and `25or6.abc` on Linux, the toggle flips and persists, and the bytes
start with `%abc-2.1`, no BOM. **Device-verified 2026-10-13:** the owner confirmed on a real
iPad that the ABC download now saves and opens as ABC text (no longer as an Alembic 3D file).

**`npm test` guards:** line 1 `%abc-2.1`, `I:abc-charset utf-8`, empty line before `X:`, header
order X: → T: → K:, `ABC_MIME`, multi-voice header, `_abcKeyName` (D#m/G#m/Db/F#/Bb/Am),
K:E `=G` / re-sharpened `^G` / bare `G`, reader-robust carry (`^C ^C =C ^c` in one bar; F major
`B`→`=B`→`=B`→`_B`), `"N.C."`, brass header + `K:D` + `%%MIDI program`, and UI guards (Apple
`.abc.txt` default, `abcMimeFor`/`ABC_MIME`, both download sites carry the toggle). One existing
expectation changed on purpose: the multi-voice F-major test now reads `=B =B _B` (the second
B♮ is restated, so no reader can hear it as B♭).

### `describeScore` — local chart summary (music-skill `describe` analog, 2026-07-24)

The ListenHub **music** skill (docs/reference/listenhub-music-skill.md — the Mureka toolkit: generate / remix /
stem / recognize / **describe**) has one analysis capability the app had no local analog
of: **`describe`** (a description + tags/genres for a file). `describeScore(score, opts)`
is the zero-dep, pure, reads-only local version — it gathers the ingredients the engine
already computes (key via `analyzeKey`/`keyName`, meter, tempo, tuning, capo, the chord
vocabulary with per-symbol counts, section list, melodic flag) into one at-a-glance
summary + human `tags` (`major/minor key`, `waltz (3/4)`, `jazz / extended harmony`,
`triadic`, `slash / inversions`, …) and a `complexity` verdict. **It's metadata ABOUT a
score, never recognition — it cannot touch the validated corpus.** Exported + headless-
tested (fixture → C major / 4 chords / simple; a 9th/♭9 chart → "jazz / extended";
empty score safe). Drop-in ready for a chart "info" readout and a richer CSMP/handoff
header — UI wiring is the device-verify follow-on.

### `scoreToMusicPrompt` — recognize→generate bridge to the ListenHub music CLI (2026-07-24)

The **music** skill runs on `@marswave/listenhub-cli` — a **Node ≥20 shell CLI** (OAuth /
API-key auth, `--json` output, no browser or JS API). It therefore **cannot run inside**
this zero-server / client-side app. The honest bridge is an **export**, not an embed:
`scoreToMusicPrompt(score, opts)` turns a decoded chart into a **ready-to-run
`listenhub music generate` command** the user pastes into THEIR ListenHub environment.
Pure — builds a natural-language `--prompt` from `describeScore` (key / tempo / meter /
harmony tags) + a collapsed chord-progression digest, an **honest `--style`** (only when
the harmony actually signals it, e.g. extended → `jazz`), a `--title`, an opt-in
`--instrumental`, with **shell-safe quoting** (double-quotes in fields are escaped so a
chord/title can't break out). Returns `{ prompt, style, title, instrumental, command,
describe }`. Example: `C G | Am | F` → `listenhub music generate --prompt "A simple chord
progression in C (120 BPM, 4/4 time) — major key, triadic. Follow these chord changes:
C G Am F." --title "Demo Tune"`. Exported + headless-tested (prompt carries key +
progression, flags quoted, jazz style only on extended harmony, quote-escaping, long
progression capped). UI wiring (a "Generate audio ↗" copy button) is the follow-on.

### UI wiring of the three music-skill ideas (2026-07-24, browser-only)

The three ideas from the skill review are now wired into `TabDecoderPro.tsx` (browser-only
glue; the engine cores above stay pure). Guarded by the transpile + import-contract tests;
device smoke-test is the remaining step (React render can't be headless-tested).

1. **Describe readout** — a `describe` memo (`describeScore(tscore, …)`) renders a subtle
   pill row under `ChartPanel`'s meta line: `COMPLEXITY · N chords` + the human tags
   (`major key`, `jazz / extended harmony`, `waltz (3/4)`, …). Recomputes through the
   simplify→arrange→transpose chain, so it always describes what's on screen.
2. **Generate audio ↗** — a new `"music"` branch in `doExport` runs `scoreToMusicPrompt`
   and shows the `listenhub music generate …` command in the existing `ExportPanel` (reuses
   its copy/download plumbing; downloads as `.sh`). A button sits with the "send elsewhere"
   actions next to **→ Chord Sheet Maker Pro**, with a panel hint explaining the CLI runs
   in the user's own terminal (Node + login).
3. **Stem round-trip hint** — the Audio panel intro now points users at a
   `listenhub music stem` split as the ideal isolated-stem input, and frames the existing
   **⚖ A/B clarity** button as the "did the separation actually help?" gate. No new code
   path — the stem drops into the same `transcribeChords`/`extractCenter` pipeline.

### Tab viewer — the AlphaTex tab drawn and played in the app (2026-10-24)

**The ask:** "I saved it as an .alphatex but I don't have anything to read it or render it." The app
wrote a tab it could not show. Now it shows it: **notation + tablature, with playback**, on iPad/iPhone.

- **Renderer: alphaTab 1.8.4 (MPL-2.0), vendored same-origin** in `vendor/alphatab-1.8.4/` (entry +
  core + render worker + audio worklet, the Bravura woff2/woff font, the 977 KB SONiVOX sf3 sound font;
  NOTICE + licences alongside). Same-origin is load-bearing: alphaTab spawns its render **worker** and
  audio **worklet** from its own URL, which a CDN copy can't do cross-origin. Files are the npm
  release's `.min.*` builds **unmodified, renamed** to the names the entry imports (`alphaTab.core.mjs`,
  `alphaTab.worker.mjs`, `alphaTab.worklet.mjs`) — `npm test` checks them byte-for-byte against the
  test dep `@coderline/alphatab@1.8.4`. The **version is in the folder name**, so those files are never
  stamped and a cached copy is always the right one; upgrading = a new folder.
- **Glue: `tab-view.js`** publishes `window.TTP_TAB_VIEW.mount(el, tex, {profile, scale, scrollElement,
  onState, onPlayer})` → `{ setTex, setProfile, playPause, stop, setSpeed, destroy }`. Lazy (nothing at
  boot; the first tab view fetches ~2.4 MB, then HTTP-cached), a failed load resets so a retry retries,
  errors come back through `onState`. `pages.yml` ships it + the folder and stamps `tab-view.js?v=`.
- **UI:** `ChartPanel` gains a **Tab** view next to Chart / Grid (`TabView` component: ▶ Play / ⏸, ■,
  speed 50–125 %, clock, "Notation + tab" / "Tab only", white paper, scrolls itself into view on a
  phone). The Tab view and the **AlphaTex (tab)** export are the SAME memo (`tabTex`), so they can't
  disagree. The 🎸 Guitar → Tab chart opens **on** the Tab view (`defaultView="tab"`). **MusicXML / GP**
  mode also opens a saved `.alphatex` (`alphaTexFromBytes` → `isAlphaTexText`: binary magics rejected
  first, then the first token must be an AlphaTex metadata tag), and the session restores it
  (`kind:"alphatex"`).
- **The tab skips Simplify** (`tabScore`): Simplify replaces a melodic line with one inferred chord per
  bar — right for a chord chart, wrong for a tab (it drew Blue Sky's lead as block chords with empty
  bars). Arrange and transpose still apply; a note under the toolbar says so when Simplify is on.
- **Key signature:** `scoreToAlphaTex(…, { key })` writes `\ks` (`_atexKey`, spelled like ABC's K:).
  **Use the compact form** (`E`, `Db`, `c#minor`): alphaTab 1.8 reads the spaced `(C# minor)` as C#
  MAJOR. All 24 keys read back as `_keyFifths` (tested). No key → no `\ks` (old output unchanged).
- **Measured** (`tests/bench/tab-view-e2e.mjs`, the real app in headless Chromium, iPad and iPhone UAs):
  Blue Sky `.gp` → 165 bars drawn in ~1 s, playback clock advances (0:03 after 4 s); the saved `.alphatex`
  from the guitar run opens (12 bars); only the vendored files load, 0 failed requests, 0 console errors;
  at 390 px the viewer scrolls into view and draws. `guitar-e2e.mjs` now also checks the 🎸 chart's Tab
  view draws (12 bars, E♭ major signature on the E♭ track).
- **Device check remaining:** first view + playback on a real iPad/iPhone (Safari audio unlock, memory on a
  long score). Not built: print/PDF of the tab (alphaTab's `print()` opens a popup — iOS-hostile).

## Chord-voicing modal — guitar diagrams for lead-sheet chords (2026-10-24)

**The ask:** the traditional chord-fingering diagram players expect when reviewing voicings,
as a modal on the lead sheet (reference: the sibling **Parker-songbook-tool**, MIT, same owner),
backed by a chord library big enough for "pretty much every voicing".

- **Trigger:** tap a chord on the lead sheet (non-Edit mode) or a bar in the Grid → `ChordSheet` (was `ChordVoicingModal`; a bottom sheet since 2026-11-27, with the chord's reading above the diagrams)
  (`ChartPanel` state `voicingChoices`; a grid bar with several chords shows chips to switch).
  The old readout still updates underneath. Escape / backdrop / × closes.
- **Engine (pure, `engine.tsx`, headless-tested):** `parseChordSymbolForVoicings` (aliases
  in the shared grammar, `CG_SUFFIX_ALIASES` — `min7/m7/-7→m7`, `maj7/Δ7/Δ/^7/^→maj7`, `m/min/-→m`, `dim/°`, `dim7/°7`,
  `aug/+`, `m7b5/ø/ø7`, plus the engine's own `m7♭5`/`m(maj7)`/`6/9`/`7♭9`; the **slash bass is kept for
  display** (`C7/E`) and the lookup runs on the main chord (`C7`); `6/9` is a suffix, not a slash) →
  `voicingFormula` (an **interval grammar**: any suffix it can read gets a tone list, `required` tones
  and a drop core, so a chord the dictionary lacks still gets voicings) → `chordVoicings(dict, symbol,
  {played})` → groups **In this chart** (the file's own frets, as written) · **Slash bass** · **Library**
  (chords.json) · **Drop 2** · **Drop 3** · **Triads** · **Shells** · **More shapes**, every voicing
  pitch-validated, finger-assigned (`assignChordFingers`: index barre, ≤ 4 fingers or rejected),
  labelled with intervals, deduped across groups. `voicingToSVGuitar` maps a voicing to svguitar's
  payload (string 1 = high e, frets relative to the window). `chordSubstitutions` (ported from
  Parker-songbook-tool) is classified from the TONE SET, so every alias works; tap one → its voicings.
- **Dictionary lookup is by root PITCH CLASS** (`VOICING_DICT_KEYS`), so `Db7`/`C#7`, `Gb`/`F#` reach the
  same entry — the enharmonic-spelling limitation of a name lookup does not apply here. Suffix: exact
  name → rename table → the dictionary suffix with the SAME tone set. chords.json's `alt` is a ♭5 triad,
  NOT a 7alt, so a lead-sheet `alt` never routes there (`_VC_DICT_NAME.alt = null`).
- **`data/chords.json`** (1.2 MB, ~120 KB gzipped) = tombatossals/chords-db (MIT) via
  Parker-songbook-tool, **validated + extended** by `scripts/build_chords_json.mjs` (deterministic,
  imports the engine): every base shape is checked against its chord's formula — **162 of 3,283 were
  dropped** (wrong key, add9 filed as 9, 7♯11 filed as 9♯11, the ♭5 "alt"…); 20 qualities added (7♯11,
  13♭9, maj7♯11, m13, 9sus4, 7♭9♭13 …); every key × quality topped up to **12** shapes from
  `enumerateChordGrips` (`"generated": true`) → **10,447 shapes, 106 suffixes × 12 keys**. Slash entries
  are kept validated but not topped up (the modal generates slash grips live). Regenerate after changing
  the grammar/generator: `node scripts/build_chords_json.mjs`. `npm test` asserts every key × every
  `QUALITIES` suffix has ≥ 12 valid library shapes.
- **Glue (browser-only, `TabDecoderPro.tsx`):** `loadChordDictionary` fetches `data/chords.json` once and
  caches the promise in memory (a failed fetch clears it so the next open retries; the generated groups
  still render with a notice). `loadSVGuitar` injects the **bundled local `./js/svguitar.umd.js`**
  (svguitar 2.5.1, MIT, unmodified, SHA-256 pinned in `js/NOTICE-svguitar.txt` — no CDN at runtime) on
  first open. Fingers / Intervals is remembered per device (`ttp:voicingMode`). Tap a diagram to hear it
  (`playScore`). `pages.yml` ships `js/` and `data/chords.json` + `data/NOTICE`.
- **Gotcha fixed on the way:** `.panel-rise` used `animation-fill-mode: both`, which leaves a
  `transform` on every panel — and a transformed ancestor re-roots `position: fixed`, so the modal drew
  inline inside the panel. It is now `backwards` (same look; no kept transform). Don't put it back.
- **Measured** (`tests/bench/voicings-e2e.mjs`, the real app in headless Chromium at 390×844): Peg →
  `Em7/D` opens with **58 diagrams in ~0.9 s**, Intervals relabel, a substitution opens its own voicings,
  a second chord re-uses the cached dictionary (`/data/chords.json` and `/js/svguitar.umd.js` each fetched
  **once**, no other origin); Blue Sky rhythm part shows the file's `0 2 2 1 0 0` first. Engine: ~20 ms per
  chord. **Device check remaining:** a real iPhone/iPad (tap targets, scroll inside the modal, audio).
- **Honest limits:** standard tuning only; generated grips are playable by a 4-finger/4-fret model, not
  ranked by a guitarist's taste (the dictionary shapes come first for that reason); fingers on generated
  shapes are a heuristic; interval labels on open strings aren't drawn (svguitar has no text for them).

## iOS silent switch + the export/session guard skill (2026-12-01)

- **Every output player now holds the iOS `"playback"` audio session** (Safari's default "auto" is muted by the
  ring/silent switch, so ▶ Play, Check by ear and every recording player were silent with it on). Engine:
  `openPlaybackContext()` (an AudioContext that claims the session and gives it back on `close()`) and
  `claimPlaybackSession()` (for alphaTab's tab view, which owns its own context). A shared count on
  `globalThis.__ttpAudioSession` keeps the session while ANY player sounds and restores the previous type after the
  last, so the microphone tools are never left on "playback". Decode and microphone contexts stay raw.
  **A new output player must use one of the two** — `npm test` and the guard below fail on any other raw `new AC()`
  that isn't a decode or microphone context. Device check: `ios-audio-device-check` (CSMP repo).
- **`.claude/skills/ttp-export-and-session-guard/`** — `node .claude/skills/ttp-export-and-session-guard/scripts/guard.mjs
  [--corpus] [--repo <checkout>] [--update-golden]`: per-section `{hybrid}` blocks and bar numbers, positions inside
  each bar's meter, golden CSMPN for 7 scores (incl. its own 3-section 4/4 → 3/4 → 6/8 fixture), and the session
  behaviour with a fake AudioContext. No known gaps remain (B and C fixed 2026-12-01, below). Against `fc6355b` (before the section and session fixes) it fails 19
  checks; on the fixed build 0. **Run it before merging any change to scoreToCSMPN, the parsers' section/meter
  capture, or anything that plays audio**; a golden diff means a behaviour change (review, then `--update-golden`).
- **Gap C fixed (2026-12-01): one `{hybrid}` event per ½-unit slot.** Onsets that round to the same slot (16ths in
  4/4) were both written and CSMP dropped the later one. `scoreToCSMPN` now merges them: the slot keeps the chord
  that sounds longest in it (a pitched event over a rest), durations add, and every duration is capped at the next
  slot. A run of one tuplet keeps its shared slots (CSMP brackets it). Guard corpus 447 → 0 findings; CSMP contract
  overlap drops 29 parts → 1, and every part still failing the contract changes meter (gap B).
- **Gap B fixed (2026-12-01): meter changes reach Chord Sheet Maker Pro.** `scoreToCSMPN` writes `3:4` (chordsheet.com
  syntax) before the bar where the meter changes — before an ending prefix, which takes the next token as its chord;
  `Time:` stays the opening meter. CSMP's bar model keeps the meter sticky from that bar (`bar.timeSig`, `meterChange`),
  and its player, `{hybrid}` parser, both MusicXML exporters (`<time>` where it changes) and the slash-rhythm view
  (the new meter in the staff) follow it. Contract corpus 52 failing parts → **0 of 217**; each side alone still fails
  the contract's meter-change chart.
- **Song-disjoint bench splits + baselines (2026-12-01, music-eval).** `tests/bench/lib.mjs` `songGroups` / `songSplits` /
  `splitOf`: every track or file of one song sits on one side (title after " - " or the slug's underscored tail, versions
  dropped, matched as a suffix of the other's full name; a song takes the parity of its first entry). Every bench uses it
  (`run`, `sweep`, `calib`, `ambig`, `scorelink`, `formlink`, `rhythm-key`, `fingering`, `tuning`);
  `.claude/skills/music-eval/scripts/audit_split.mjs` checks the audio CORPUS and the Guitar Pro file split (both clean).
  The old index-parity split leaked *Peg* and *Grapevine* (audio) and 12 songs (GP files). `run.mjs --baselines` adds
  **chance** and **majority** rows. Shipped `v2chart`, chart-level truth, 5 conditions, measured on the NEW split (old in
  brackets): test root **73.7** (74.7) · majmin **75.6** (75.9) · sevenths **69.1** (69.5) · pcs **63.6** (65.4) · bass
  **71.6** (72.5) · seg **79.0** (79.5); chance 7.9 / 3.1 / 0.9 / 0.6 / 8.3 / 36.2; majority 14.6 / 10.4 / 7.0 / 6.8 /
  14.4 / 7.1. Quote only new-split numbers. **Fingering:** `FINGER_PRIOR` re-mined on the new dev songs
  (owner's go-ahead, 2026-12-01), `priorWeight` 1.5: GP test 59.7 % (lowest fret 47.5 %), GuitarSet test 71.8 %
  (zero-shot 65.6 %). Clean held-out numbers now.

## ✎ Edit in Chord Sheet Maker — `csm:edit:v1` sender (2026-12-12, family W3 part 3)

Contract: `chord-sheet-maker/docs/HANDOFF-CONTRACT.md` → "Edit in Chord Sheet Maker". The Chart panel's Share group has
**✎ Edit in Chord Sheet Maker** (`sendToEditor` in ChartPanel): the envelope is `buildEditEnvelope({title, alphatex})`
(engine, pure: `{v:1, source:"tab-translator-pro", createdAt, title, alphatex, open:"write"}`; an empty tab throws a
sentence), with `alphatex` = **the same `tabTex` / `makeTex()` text the Tab view draws** (this part, transposed, strings
and techniques; audio-derived charts too — they have no file). `writeEditHandoff` stores it (quota → a message),
then same-tab navigation to `EDIT_HANDOFF_URL` (`/chord-sheet-maker/?import=edit`), where it opens in Write.
Guard: `tests/edit-handoff.mjs` (in `npm test`). The engine must not mention browser storage (path-a-smoke guards it).

## Chord text → chord chart (2026-12-14)

The Lyrics import (paste or a `.cho`/`.crd`/`.pro`/UG text file) now also shows the text's chords as a chart
(`chordTextToScore(text, {title})`, engine, pure): ChordPro inline `[C]` tags and chords-over-lyrics chord lines,
`{title}`, `{soc}`/`{sov}`/`[Verse]`/bare section labels, `{sot}…{eot}` skipped. No `|` in a line = one chord a bar;
`| C G | % |` = chords sharing a bar (beats 1 and 3 in 4/4), `%` repeats the bar (also on a line of its own), `N.C.` = a no-chord bar, `[C Em]` = two bars, `[G_C]` = one;
4/4 assumed. Built on `chordChartScore`, so chords are `written` (Pro keeps them, transpose moves the text) and the
chart has every ChordPanel export + handoff. Plain lyrics → null (no chart). Guard: `tests/chord-text.mjs`.

## ↩ Save to Band Maverick Pro (2026-12-28, contract `blhq:inbox:v1`)

Share → **Save to Band Maverick Pro** (second row, `docs/FAMILY-DESIGN.md` §3) puts the chart on screen into the family's shared inbox;
Band Maverick Pro asks which song it belongs to and Stage Mode shows it. Contract: `chord-sheet-maker/docs/HANDOFF-CONTRACT.md`.
- **`vendor/family-contract.js` + `vendor/family-inbox.js` are generated in chord-sheet-maker** (`node scripts/build-family-contract.mjs`):
  copy them and `src/family/fixtures/*.json` → `tests/fixtures/family-contract/`, never edit them. `index.html` loads them deferred, in
  that order, before the app; `pages.yml` ships them.
- **Engine `hubChart(score, opts)`** (pure): song details + the CSMPN (opens in Pro to edit) + the chord grid as SVG (`role: "stage"`, 600 units
  wide so chords are ≥ 12 px on an iPhone). File names carry the part ("Peg - Bass.csmpn", and its number when two parts share a name): the hub
  treats the same app + song + names as a newer copy. `scoreToGridSVG` now shrinks type when a bar's chords would run into each other (single chords unchanged).
- **Which song:** a file arriving by `ttp:decode:v1` may carry `hub`. `hubTie {hub, name}` ties it to that FILE name; `HubContext.hubFor(name)`
  answers only for it, `ChartPanel from={file}` asks (the whole file name, ending included). Saved in the session / project meta (`meta.hub`), so
  it survives a reload; it rides along to Pro, Chord Sheet Maker and a linked recording. **Every way a player picks a file must call `untieFile(name)`**
  (`hubTieAfterPick`): iPhone photos are often all called "image.jpg", so the same name is not the same file. A restored session hands its meta to the
  Library record it makes (`rememberProject({ meta })`): the meta effect only writes on the next change.
- Tests: `tests/hub-save.mjs` (in `npm test`), `bench/hubtie-e2e.mjs` (real app, 10 s: a scanned page and a score keep their song, also from the Library;
  a later file with the same name doesn't). Round trip song → here → Save → sheet → Stage Mode: Band Maverick Pro `tools/ui-audit/hub-e2e.js`.
