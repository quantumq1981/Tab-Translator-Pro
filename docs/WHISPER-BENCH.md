# Whisper on isolated vocal stems — does it help song structure? (2026-12-06)

**Question.** `sectionsWithLyrics` (PR #191) names verse / chorus from timed lyric lines. Today those lines come from a
pasted sheet (aligned by `alignLyrics`) or a linked score. Could a speech model (OpenAI Whisper, MIT weights) supply them
straight from the vocal stem?

**Answer: not yet — don't ship it for structure.** Whisper reads sung lyrics surprisingly well (small), but its timing
is too coarse, and the measured section gains are inconsistent. The measurement also showed WHERE the loss is: line
timing, not text. With perfect text whose lines are placed inside the right sections (spread evenly over each
annotated section — not real line timing) the structure step reaches boundary F 75 on Peg (audio only: 14); with perfect
text timed by our own aligner it gets 30–35; Whisper's segments 12–40.

Bench: `tests/bench/whisper/` (README). Runtime: transformers.js 3.8.1 (Apache-2.0) on onnxruntime-node 1.21, CPU, this
4-core container. Models `onnx-community/whisper-{tiny,base,small}` (multilingual, MIT weights), language forced to English.

## Material and truth

Four vocal stems in the repo root: *Peg* (240 s, sung stretches with clear gaps — the informative one), *Heart of Rock &
Roll* (77 s, sung almost throughout), *25 or 6 to 4* (45 s) and a backing-vocal clip that is a near-copy of it (counted once).
Truth (`tests/bench/whisper/truth.json`) = section times **hand-annotated by Claude** from the stems' sung stretches and the
small transcript, ±2 s — Peg and Heart only. Two songs: treat every number as a direction, not an estimate.

## Text

| model | download | reading on sung vocals |
|---|---|---|
| tiny q8 | ~41 MB | **unusable**: "[Music]" for whole songs, or one invented line repeated for 25 s (the q8 decoder loops; fp32 does not) |
| tiny fp32 | ~151 MB (fp32) | rough; misses half of Peg's singing |
| base q8 | ~77 MB | recognisable ("it will come back to you" every chorus), mishears names; 30 s chunking lost most of 25 or 6 to 4 |
| small q8 | ~249 MB | good: Heart of Rock & Roll's city list nearly verbatim, 25 or 6 to 4 exact |

`.en` models return **empty output** with timestamps on (transformers.js 3.8.1) — use the multilingual ones.
Non-lyric tags ("[Music]", "(soft music)", "♪") must be stripped.

## Timing

- Segment timestamps are whole seconds and often hold 2–6 sung lines (one Peg segment ran 81 → 136 s across the solo).
  Segment start → nearest sung-phrase onset: median 0.7–3 s.
- **Word timestamps are worse** (`return_timestamps: "word"`, `whisper-base_timestamped`): Heart of Rock & Roll's opening
  words were placed 30 s late, Peg's chorus split mid-line. Don't use them for singing.
- Cutting segments at sentences / capitals and snapping pieces to sung onsets (`SPLIT`, `SNAP`) made sections WORSE.

## Sections (boundary F ±3 s · chorus/verse/unsung accuracy)

| input to `sectionsWithLyrics` | Heart of Rock & Roll | Peg |
|---|---|---|
| audio only (shipped) | 57 · 60 % | 14 · 73 % |
| Whisper tiny fp32 | 50 · 63 % | 35 · 37 % |
| Whisper base q8 | 57 · 64 % | 30 · 59 % |
| Whisper base fp32 | 33 · 59 % | 40 · 58 % |
| Whisper small q8 | 57 · **78 %** | 12 · 64 % |
| perfect text, timed by `alignLyrics` (plain / [labels]) | — | 30 · 69 % / 35 · 64 % |
| perfect text, timed by the NEW `alignLyrics` (2026-12-06, plain / [labels]; seen — Peg was used to debug it) | — | **63 · 79 %** / 63 · 79 % |
| **perfect text, lines placed inside the right sections** | — | **75** · 71 % |

Perfect text = placeholder lines of unique made-up words with Peg's real line and repeat pattern (no lyrics in the repo).
**The last row is synthetic, not perfect timing and not an upper bound:** `truth.json` has section times only, so each
section's lines are spaced evenly across it with an arbitrary 80 % sung share per line. Those made-up times feed the
boundary moves, pruning and sung coverage in `sectionsWithLyrics`, so the row shows what lines placed in the right
sections give — evidence that section-level line timing matters more than the text source, not a measured ceiling.
Real line timing needs line-level annotation.
Whisper improves boundaries on Peg for tiny/base but loses section names; small helps Heart and hurts Peg. Peg's
failure with small: merged segments make the verses' similar last lines pair up as a "chorus" while the real chorus
lines hide inside multi-line segments. The last row still names the repeated second verse "Refrain" (a naming
limit of `sectionsWithLyrics` on a verse that repeats word for word).

## Cost

| | peak RSS, all threads | native, ONE thread (60 s of Peg) |
|---|---|---|
| base q8 | ~1.0 GB | 0.14 × real time, 809 MB |
| small q8 | 1.6 GB, 13.5 s to load | 0.24 × real time, 1.53 GB |

WebAssembly was not measured (transformers.js's Node build has no WASM device); a phone will be slower than one native
thread. small's 1.5 GB is beyond what the iPhone tab survived for the separator (`CLAUDE.md`, "Phone memory").
transformers.js 3.8.1 bundles onnxruntime-web 1.22-dev, not our pinned 1.23.2 — an app build would run Whisper on our
own session (as the guitar/drum/beat models do).

## What to do instead / next

1. **Line timing is the lever.** Improve `alignLyrics` on real vocals (it spread Peg's 12 verse lines over 16–79 s, into
   the chorus). That helps every source — pasted sheets, linked scores, and any later speech model.
   **Done 2026-12-06** — `alignLyrics` is now a segmentation of the sung phrases; measured on a line-timing bench
   (`tests/bench/lyricalign.mjs`) and on Peg (row above). See CLAUDE.md, "Lyric line timing".
2. **Whisper as forced alignment for a PASTED sheet** (match sheet lines to Whisper's text to time them) is the promising
   use and untested here: scoring it needs real lyric sheets as truth, which can't go in the repo. The owner could keep a
   few locally (path not committed) and run it.
3. **"Transcribe lyrics" as a text feature** (fill the Lyrics sheet for the user to correct) is plausible with small on
   desktop; too heavy for an iPhone today.
