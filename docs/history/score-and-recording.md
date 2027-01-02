# A score linked to a recording

> Moved word for word out of `CLAUDE.md` on 2027-01-02. It records what was true when each section was written;
> where it differs from `CLAUDE.md` or the code, those win. File paths are from the top of the repo.

## Score ↔ recording link — notation and audio read together (2026-11-06)

**The ask:** the notation paths (C–G) and the audio tools had no connection; a recording plus an accurate
MusicXML / Guitar Pro file should give a better chart than either. Full write-up + every number:
**`docs/SCORE-AUDIO-LINK.md`**. Engine block "SCORE ↔ RECORDING LINK" (pure, worker-safe); UI
`ScoreLinkPanel` in the Audio panel. Guards: `tests/score-link.mjs` (in `npm test`). Benches:
`bench/scorelink.mjs`, `bench/link-real.mjs`, `bench/link-e2e.mjs`.

- **Link** (`linkScoreToAudio`): every part parsed once (`scoreLinkParts`: drum kits out — parsers now
  flag them: GP7/8 `InstrumentSet` drumKit, GP6 `<Instrument ref="drmkt">`, GP3/4/5 track flag 0x01;
  chordal parts weigh 1, single lines 0.35). **Beat-level semi-global DTW** (`linkBeatDTW`, one beat
  per step — a frame-level DTW drifted to 160 bpm through the Jarreau outro; beat-level reads 78–81).
  Candidate grids: tracker beats rescaled to the score quarter (×½ ⅔ 1 1.5 2, all phases) + a uniform
  grid at the score's ♩; 3 best transpositions; **lowest total path cost wins** (not best similarity —
  a tracker reading 130 for a 124 song matched better per step and drifted two bars). Then
  `_linkRefine` (0.1 s frames, ±1 quarter band) and snap to a tracked beat within 120 ms.
- **Chords** (`analyzeAudioWithScore`): v2 on the score's beats with `opts.scorePrior` →
  `_scorePriorBonus`: the score's chroma per segment (`scoreLinkPriorGrid` — COMPING parts only, a
  lead line's D over Cm7 read Ebmaj7; bass = lowest instrumental note; **let-ring carry** so an
  arpeggio reads its chord) named by the **recognition oracle** (template cosine can't tell B♭m7 from
  D♭6 — the oracle took the score's own reading from 85.6 → 92 % on the first bench), that state +
  `scoreWeight`, others 70 % of their relative match. Disagreements → review list, score's chord first
  (`fromScore`, "📄 score"). Without `scorePrior` the decoder is byte-identical (pinned tests unchanged).
- **Chart** (`linkedChartScore`): the score's bars (`unrollRepeatOrder`: |: :| twice, 1st/2nd endings),
  sections, `audioOffset`, tempo map = fewest bar-line changes within 100 ms, timeline.
- **Weights** (`LINK_FOLLOW`, per device `ttp:linkFollow`): Recording 0.15 · **Balanced 0.3** · Score 1.
  Held-out bench: audio alone 75.3 → exact score 83.0; 20 %-wrong score 80.1 (copied blindly 67.4);
  40 %-wrong 78.7. Real record (Al Jarreau MP3 + GP7) vs its own score: audio alone 60 % root →
  Balanced 92 % → Score 98 %; match 0.75 vs 0.58 wrong key; ♩≈79 vs 80.
- **UI:** Audio panel 📎 Link a score (no `accept`) / "Use <open score>"; MusicXML/GP panel
  **🎧 Link a recording →** (`scoreFile` + `linkAsk` lifted to the parent; `_linkAskSeen` because the
  Audio panel remounts on every mode switch). `analyzeWithScoreOffThread` (worker, main-thread
  fallback). Reverse handoff `ttp:decode:v1` gained optional **`intent: "link"`** (senders: Chord Sheet
  Maker Pro import menu, chord-sheet-maker "Link a recording ↗"); contract in
  `chord-sheet-maker/docs/HANDOFF-CONTRACT.md`.
- **Also:** Harmony (all parts) now works for GP / GPX / Power Tab (`_harmonyOfParts`; the chip shows
  for every multi-part format).
- **Limits:** monotonic alignment (no D.S./extra-chorus jumps); a very wrong ♩ marking relies on the
  tracker grids; bleed still costs ~5 points; beats×beats DTW capped at 6 M cells. Device check: the
  real phone flow (decode + link of a 4-min song ≈ 2–3 s here).

### Score-informed tab + stems × score parts (2026-11-07, follow-ons 2 and 3)

Full write-up + every number: `docs/SCORE-AUDIO-LINK.md` (last two sections). Guards: `tests/score-tab.mjs`
(in `npm test`). Benches: `bench/scoretab.mjs` (GuitarSet), `bench/stemscore.mjs` (rendered stems, spoiled
score bars), `bench/stemscore-real.mjs` + `bench/split-file.mjs` (a real record split by the app's own SCNet
core in Node), `bench/scoretab-e2e.mjs` (real app). Activations: `scripts/guitarset_activations.py`.

- **Guitar → Tab with a linked score** (`scoreInformedTab(notes, link, parts, { follow, out })`): score notes
  placed by the link, then **re-aligned per note** (wide 0.3 s match → local median offset ±2 s); a heard
  note with the same pitch within `tolSec` 0.2 s takes the score's **string + fret** (a pin); missed score
  notes are looked for again in the guitar model's **onset matrix** at 0.05 (the model's own threshold is
  0.3); extras kept (Recording/Balanced) or dropped (Score). Transposed link: up to +7 = capo, down to −3 =
  tuned down. Pins ride `npin` per pitch through `polyNotesToScore` → `audioEventsToScore` → `fingerScore` →
  `fingerSequence` (`_validPins` / `_pinnedShape`); **no pins = byte-identical fingering** (guarded).
  The guitar worker returns the onset matrix on `keepOnset` (transferred, ~8 MB per 4 min).
  **Held-out GuitarSet Tab F1, Balanced**: exact score 62.0 → **86.7** (solos 49.9 → 88.1); 10 % re-fingered
  78.9; 10 % wrong notes 85.9; 30 % wrong 84.1 ("Score" drops to 69.6 there — Balanced stays the default).
  The tab can only be as right as the file's fingering (no string evidence in audio).
- **Stems × score parts** (`compareStemsToScore(charts, sr, link, parts, { audio })`, `scorePartRole`,
  `matchStemsToParts`): bass/vocals = pitch-class timelines; guitar/keys/other = chroma vs the parts (from the
  stem audio, or — in the app, where stems are handed to the worker — the stem's chord chart); drums = kick /
  snare / cymbal F-measure (GP articulations > 90 mapped; kick↔snare confusion = half credit). A bar differs
  below the kind's floor AND the stem's median − 0.15. Rendered stems, 20 % spoiled bars: bass flagged 100 %
  (precision 90 %), guitar/keys 96.7 % (88 %; 93 % / 76 % from the chord chart), **drums ≈ 46 % / 46 % — a
  rough guide, the UI says so**. Real Jarreau: guitar/keys 86 %, bass 72 %, drums 39 %.
- **UI:** `ScoreTabPanel` (part picker, Tab follows, differences by bar → ▶ seek) replaces the tuning/capo
  pickers when linked; `StemsVsScore` above the stem charts; stem tabs show the score part names.
- **Do not re-derive:** the stems bench must pass `unroll: false` (renderer plays bars as written); a
  `meta` prop that grows can break the smoke test's `score={gtrScore}…overrides={gtrOvr}` distance guard —
  keep those props next to `score`.

### Syllable-timed lyrics from a score that has lyrics (2026-11-07, follow-on 1)

Full write-up + every number: `docs/SCORE-AUDIO-LINK.md` (last section). Engine block "LYRICS FROM A SCORE"
(pure). Guards: `tests/score-lyrics.mjs` (in `npm test`). Bench: `bench/lyricsync.mjs`.

- **Capture:** GP4/5 header lyrics (trackChoice + 5 × (start bar, text)) are now KEPT by `parseGP345` /
  `parseGP5` (they were read and dropped). trackChoice is 1-based; 0 → a voice-named track. Note readers
  flag ties (`tie`), beat readers `tied` when every note is tied. `_gpBuildScore(…, lyr)` → `score.lyrics =
  { track, trackName, mode, syllables, beats }` on EVERY part's score; files without lyrics gain no field.
- **Guitar Pro's rule** (verified, Heart-Shaped Box 365 notes = 365 chunks): one syllable per voice-1 note,
  rests and all-tied beats skipped; `x-y` two syllables, `_` holds a note, a lone `-` holds a note AND joins
  the word, `+` joins words, `[..]` comment, newline = line, blank = stanza (`_lyricChunks`).
- **Whole-word files** (Power of Love: 268 words, 329 notes) → `assignLyricText` "phrases" mode: a
  monotonic syllable→note DP (1–4 notes per syllable, unsung notes, dropped syllables, rest breaks rewarded
  at line ends, a pacing term). 85 % within a beat when rests mark phrases, 70 % when they don't.
- **Timing:** `scoreLyricSyllables` (repeats unrolled; each pass of a repeated bar takes the next verse) →
  `lyricMapFromSyllables(syls, toSec, { vocalNotes })` → the WO-3 lyric map + per-line `words` [{text, col,
  startSec, endSec}]. `linkedLyricMap(link, parts)` uses the link's clock; `scoreQToSec` a score alone.
  Refinement: each syllable moves to the nearest same-pitch-class sung onset (0.4 s, after a ±3 s local
  median offset; snap 0.2 s). Vocal notes = the stems panel's vocal chart (`onVocals`), else Voices (ML).
- **Exports:** `_placeChords` puts a chord over the syllable sung at the change; `lyricsToLRC(map,
  {words:true})` = enhanced LRC; the `csm:lyrics:v1` timing lines gain optional `words`.
- **UI:** `LyricsSheetView` "📄 Lyrics from the score" (linked audio charts: `linkLyrics`; opened GP files:
  `xmlLyrics`), "⬇ LRC (word-timed)", the sung syllable underlined during playback.
- **Measured:** synthetic whole songs (1,381 syllables) median 55 ms link-only → **14 ms** refined (≤ 100 ms
  63 → 81 %). Real records vs their separated vocals (distance to a same-pitch-class sung onset; +0.5 s
  control 250–275 ms): Hotel California 100 → 0 ms median, Power of Love 170 → 0 ms; about half the syllables
  find no sung onset nearby and keep the link's time.
- **Fixed on the way:** the tied-note pass could SHRINK a syllable a `_` melisma had extended (now `max`).
  And `scorePartsFromBytes` stripped `lyrics` from the linked score's parts (caught by `bench/scorelyrics-e2e.mjs`);
  it keeps them now (guarded). The sheet shows the file's text as written ("de sert high way" is the file's own spacing).
- **Limits:** the text must match the performance; backing vocals in the stem can pull a syllable. (MusicXML and
  GP6/7/8 lyrics: next section.)

### Lyrics from MusicXML and Guitar Pro 6/7/8 + the sung order (2026-11-08)

Full write-up: `docs/SCORE-AUDIO-LINK.md` (last section). Same `score.lyrics` shape as GP4/5 (syllables gain
`bi` = bar INDEX), on every part's score; files without lyrics gain no field (pinned outputs unchanged).

- **MusicXML** (`_musicXmlLyrics`, from `parseMusicXML`): `<lyric>` is per note, nothing to assign. `number`/`name`
  = verse (ranked by number); `syllabic` begin/middle = inside a word; `elision` joins; `extend` + ties hold the
  syllable; `end-line`/`end-paragraph` break lines/stanzas, else fermatas (≥ 2 on lyric notes), else trailing
  `, . ; : ! ?`. Lyric part = the chosen part if it has lyrics, else the first that does, in its voice with the most
  lyrics. Bars by INDEX: `4` and `4a` both parse to bar 4. An over-full bar advances by its content, not its meter.
- **GP6/7/8 gpif** (`_gpifLyrics`, from `parseGPIF`, so `.gp` and `.gpx`): track `<Lyrics><Line><Text>+<Offset>`
  (**Offset = 0-based bar**, verified on Black Cow) and, when dispatched, syllables under notes
  (`<Beat><Lyrics><Line>`). **Placed syllables win, from any track** (Black Cow: text on "Singers", placed syllables
  on "Saxophone Alto"); word joins + line breaks from the track text matched in order (`_beatLyricSyllables`).
  Text only → the GP4/5 reader (`_assignLyricLines`), skipping grace notes; a grace note can still carry a placed
  syllable (2 in Black Cow).
- **Sung order** (`lyricPassOrder`): repeats unrolled, then the whole song again while a bar still has an unsung verse
  (strophic hymns, all verses under one line). `verseStart` (a verse change) always breaks the line; a further time
  through is a stanza. The opened-score sheet now uses it (it was written order → a repeated section showed verse 1
  only); its map carries `passOrder` and `lyricSheetRows` / `scoreToChordProWithLyrics` time chords on
  `scoreInPassOrder` (numbers kept → chord edits apply). No change on the five GP lyric files.
- **Fixed:** `_lyricChords` timed chords at `score.tempo` → null on a MusicXML file without a tempo → the sheet showed
  NO chords; now `|| 100`, matching `scoreQToSec`.
- **Measured:** MusicXML vs music21 on its whole corpus (`bench/lyricsxml.mjs`, truth from
  `scripts/m21_lyrics_dump.py`): 448 files, 31,749 syllables — position 99.94 %, text 99.86 %, word joins 99.82 %
  (misses: 7 trecento editions). Black Cow placed syllables exact (266, "In" at bar 8 beat 4); its text read without
  them hits the same note only 48/266 — the author cleared 16 syllables off single notes after dispatching. No
  repo `.gpx` has lyrics: the GP6 guard writes text into The Weight's Alto Voice track. Real app
  (`bench/scorelyrics-e2e.mjs --expect`): Black Cow + Bach chorale bwv104.6 (all 7 lines, chords over syllables).
- **Do not re-derive:** a dispatched GP7 file's text does NOT reproduce its placed syllables (author edits); read the
  beats. Don't break MusicXML lines at every comma when fermatas exist (chorale lines are fermata phrases).
- **Bach chorales as permanent fixtures (2026-11-08):** `tests/fixtures/bach-chorales/` = the 338 music21 chorales
  that have lyrics (test-only, NOTICE.md; `tests/` is never deployed) + `truth.json` (music21's reading).
  `tests/bach-lyrics.mjs` (in `npm test`): 18,018 syllables, position / text / word joins **100 %**, 0 invented,
  ~21 ms/file. It caught a sung-order bug: bwv328 (a Te Deum: extra verses only in a few repeated sections) was
  sung 3× through. `lyricPassOrder` now adds a pass only when **most** lyric bars still hold an unsung verse
  (a strophic hymn); guarded, mutation-tested.

### A scanned chord chart links like a score (2026-11-30)

Full write-up + numbers: `docs/SCORE-AUDIO-LINK.md` (last section). Guards: `tests/score-link.mjs` (in `npm test`).
Benches: `bench/scorelink.mjs` (variants `chart`, `chartNoTempo`, `chartScore`, `chartCorrupt20`), `bench/scanlink-e2e.mjs`.
- `chordChartScore(bars, opts)` (pure): chord names only → a voiced one-part score; `chordPageScore` builds through it.
  The link pipeline is unchanged — a chart is a comping part.
- `linkedChartScore` snaps chord changes within ½ beat of a bar line onto it (`snapBeats`; 0 = off).
- `chordChartWithOverrides(score, overrides)` (pure): the chart's ✎ Edit corrections (re-voiced; held bars follow; N.C. = no chord) — ScanPanel publishes the corrected chart, again whenever an edit changes.
- UI: Scan chart **🎧 Link a recording →** (parent `scanChart` + `scanLinkAsk`, `_scanLinkAskSeen` — same remount
  rule as `_linkAskSeen`); Audio score box **Use the scanned chart “…”**; file line "chord chart from Scan".
- Held-out: audio alone 75.4 root → chart with ♩ 81.1 / without ♩ 80.7 (full score 82.9); 20 % wrong bars 78.3.
- Not built: learning from user corrections.

### Form-aware link, one reading per repeat, correction log (2026-11-30)
Write-up + every number: `docs/SCORE-AUDIO-LINK.md` (last section). Guards: `tests/form-link.mjs` (in `npm test`).
Bench: `bench/formlink.mjs` (page played as written / D.S. / extra chorus / cut verse).
- **JumpDTW** (`linkJumpDTW`): the link may leave the page at a block end and re-enter at any block start
  (`jumpPenalty` 4; blocks = sections, repeat starts/ends, unroll seams, **scan page turns** — `chordPageScore` sets
  `bar.pageStart` — else every 4 bars). Adopted when it beats the PLAIN link's own total by `formMinGain` 2 (only a
  jumping path may end mid-page for free). Its bar order → `link.order`; the link is redone monotonically on it, so
  every consumer follows the form. **Any new reader of a linked score must pass `linkOrderOpts(link, opts)`** to
  `scorePartNotes` / `scoreTabNotes` / `scoreLyricSyllables` (all take `opts.order`), or its quarters won't match.
  Held-out: D.S. 81.5 → 85.3 root, extra 81.0 → 84.5, cut 80.9 → 83.1; 0/26 false jumps; wrong-bar scores: no jumps.
- **Tied evidence** (`tieChordEvidence`, `opts.tieKeyAt`): the same written bar played twice decodes together
  (½ own + ½ mean) — default on when linked (`consistent:false` off); passes agree 68–72 → 90–94 %.
  **Do not re-derive:** tying DETECTED sections without a score (`consistent:true`) lost 1.3–2.4 root and lowered
  agreement (beats ≠ downbeats, unequal lengths) — opt-in only, not in the UI. Audio-only gets "Change all" instead
  (`sameCorrectionTargets` → toast after a review-list pick).
- **Correction log** (`correctionsFromCommit/Removal`, `correctionPatterns`, `ttp:corrections:v1`, ⬇ Export):
  transposition-free patterns, "systematic" at ≥ 3 over ≥ 2 songs. Labels for the later learning experiment.
- `bench/scorelink.mjs` now defaults to weight **0.3** (Balanced); at its old default 1.0 a 20 %-wrong score reads
  ~72 and looks like a regression (it isn't). `--form 0` = plain link, `--quick 1` = audio/exact/corrupt only.

### Real-app tests run offline (2026-11-30)
`tests/bench/offline.mjs` `routeOffline(ctx, { origin, deps, allow })` — installed by `e2e-app.mjs` and every standalone
`*-e2e.mjs`: Babel from `tests/node_modules/@babel/standalone` (same SRI-pinned file), Google Fonts stubbed, cdnjs pdf.js 3.11
from `pdfjs-dist`, every other outside request REFUSED and listed (`app.blocked` / `off.blocked`). `--deps` is optional;
`--online host,…` lets named hosts through (scnet-e2e's full model allows the two HF hosts; `--compact 1` needs none).
A new CDN dependency now shows up as a blocked URL, not a silent download.

## Link drift on held chords — fixed (2026-12-18)

Full write-up + held-out numbers: `docs/SCORE-AUDIO-LINK.md` (last section). Guards: `tests/score-link.mjs` (chart block).
- **Root cause:** with NO ♩ marking, `linkScoreToAudio` took the score's pace from page length ÷ recording length (assumes the
  recording plays the whole page). The owner's chart (53 bars) vs a 24-bar take → ♩257 → the beat grid snapped to ×½, and on
  that grid a double-speed path cost less than the right one wherever a chord held (5 bars of E♭7): bars 1–12 exact, 7.5 bars
  off by bar 24. With a ♩, or a take of the whole page, it was exact. **Any page that isn't its recording's length** (a clip,
  an intro, a repeat, an extra chorus) could hit it.
- **Fix 1 (no ♩ only):** candidate grids at every ratio a tracker reads a pulse at (1, ½, 2, 2:3, 3:2) next to the length
  guess, picked by **match − `SCORE_LINK.gridOffWeight` (0.3) × off-diagonal share** of the path — total cost is biased by grid
  density (a coarse grid stretched a short page over a long take). Trials now report `segs`, `off`, `matchedSec`, `bpm`.
  `opts.ratioCandidates:false` = the old grids, `opts.paceBy:"cost"` = the old pick (tests). With a ♩ marking nothing changed.
  A candidate grid past the DTW cap (`maxCells`) is skipped, not fatal — the ×½ grid has twice the segments, and it used to
  refuse links the other grids could make (Codex on #207); the size sentence comes only when no grid fits.
- **Fix 2:** `_linkEvenHolds` — quarters strictly inside a hold (score columns ≥ `holdSim` 0.98 alike, or a rest) are spaced
  evenly in time between the changes on either side, after the fine pass, before the tracked-beat snap (`evenHolds:false` off).
- **Held-out test** (one read): no-♩ pages 0.6× / 1.5× / 2× their recording — median bar error 7.1 / 4.7 / 9.5 s → 0.13 / 0.10 /
  0.12 s, root 71.8 / 75.4 / 71.8 → 77.0 / 80.4 / 76.7; same-length page 104 → 73 ms; with a ♩: unchanged within ±0.3.
  Owner's chart: every bar within 0.03 bar, 1 review row (the real one) instead of 11; real app ♩≈120, match 94 %.
- **Bench:** `scorelink.mjs` trimmed charts to the recording, so the length guess was always right — never reproduced this.
  New `chartPage<F>NoTempo` variants (`--pages`), first-pass scoring of page bars, `--alignDiag` / `--trialDump` / `--barDump`.
- **Do not re-derive:** spacing held quarters along the tracked beats (worse, 266 vs 243 ms — no attacks inside a hold); a dearer
  lead skip to prefer the first of two equal passages (fixes one song, costs elsewhere — open item); total cost OR match alone
  as the no-♩ pick (85 / 110 of 128 right vs 116).
- **Open:** a page with the same progression twice can link to the second copy; held bars stay ~4× worse than chord changes.
- **Also fixed (found by the real-app check):** after a Sheet link every chord arrived `reviewed` and the Audio panel counted
  them as the user's chord edits, so Chords follow and the ◀ beat ▶ nudge were held behind "re-reading removes your N chord
  edits" (none made — Balanced never applied). Sheet events now carry `sheetSymbol`; `chordEdits` counts a sheet chord only
  when a review pick changed it. `bench/scanlink-e2e.mjs` updated to Sheet mode (it still expected "score bars" from before
  #206) + a nudge step: 12/12.

## Link at ♩≈40 left the page's first bars empty — fixed (2026-12-19)

Owner's report: after linking a recording to a scanned sheet the chart started around bar 22. Reproduced with the owner's
PDF + Brenda Lee's record: with no ♩ the link's grid pick (match − 0.3 × off-diagonal) chose a ×2 tracker grid on which the
DTW stretched bars 23–43 over the whole song at ♩≈41 (0.663 vs 0.661 for the right path at ♩≈127), so bars 1–22 fell before
0:00. Fix: a soft pace prior on that pick (`SCORE_LINK.paceRange` [60, 200], `paceWeight` 0.1 per octave outside;
`opts.pacePrior: false` = old). Trials now report `scoreCov` / `audioCov`. Dev bench (`scorelink.mjs`, all chart variants):
identical. Guard: `tests/score-link.mjs` replays the real link from `tests/fixtures/link-rockin-features.json` (chord names +
NNLS chroma/beats, no audio; `scripts/link_features_fixture.mjs`). Write-up: `docs/SCORE-AUDIO-LINK.md` (last section).
