---
name: music-eval
description: Evaluation hygiene for this repo's chord recognition, key, beat/downbeat, drum and audio→tab benchmarks — dev/test discipline, song-disjoint splits, chance and majority baselines, and honest reporting. Use whenever running a bench in tests/bench, tuning a decoder parameter or threshold, comparing pipelines, or writing accuracy numbers into a PR, CLAUDE.md or docs.
---

# Music-analysis evaluation protocol

Accuracy claims in this repo must be falsifiable (SynHarmonics v2 §8). The benches already exist in
`tests/bench/` (see its README) — **use them; don't write one-off evaluators in a scratch dir**. If a
measurement is missing, add it to the harness and commit it with the change.

## The rules

1. **Tune on dev, report test.** Every parameter search, ablation, error analysis and confusion
   matrix runs on the dev split. A test run is a single read of a frozen configuration.
2. **No tuning after looking at test.** If you change anything after a test run, the next test number
   on that split is labelled **`test (seen)`**, not held-out, until a fresh split exists.
3. **Song-disjoint splits.** Two parts or two arrangements of one song share its chord progression;
   they must sit on the same side. Run `node .claude/skills/music-eval/scripts/audit_split.mjs`
   before trusting a held-out number (exit 1 = a song is on both sides).
4. **Baselines in every table.** Report the candidate next to: the previous shipped configuration (the
   delta is the read — the corpus is synthetic, so absolutes are optimistic), and **chance**
   (1 / vocabulary size) and **majority** (always the most frequent label on dev) for the same metric
   and vocabulary.
5. **All the metrics, at a named vocabulary.** Chord results report root, majmin, sevenths, pcs, bass
   and seg together, and say whether truth is the full oracle or the vocabulary level (`--gtvocab`).
   Never quote one favourable column.
6. **Say what the test set shares with dev.** If the held-out data is not independent (below), say so
   next to the number, every time.

## The splits (song-disjoint since 2026-12-01)

| Bench | Split | Independence |
|---|---|---|
| Audio chords (`run.mjs`, `sweep.mjs`, `calib.mjs`, `scorelink.mjs`, `formlink.mjs`, `rhythm-key.mjs`, `ambig.mjs`) — `CORPUS` in `lib.mjs` | **song-disjoint** since 2026-12-01: `L.splitOf(i)` — every track of one song on one side, a song takes the parity of its first entry (14 dev / 14 test) | independent at the song level. Numbers published BEFORE 2026-12-01 used the index-parity split, which leaked *Peg* and *I Heard It Through the Grapevine* across the line — quote only numbers measured on the new split. |
| Fingering / tuning (`fingering.mjs`, `tuning.mjs`, the Guitar Pro files) | song-disjoint: `L.songSplits(files)` (43 dev / 35 test files, 57 songs) | the old file-parity split put 12 songs (two arrangements of one tune) on both sides |
| Real recordings (`realpairs.mjs`, private audio) | song-disjoint: `L.songSplits` over the song titles | independent at the song level; truth = band charts placed by the score link, so songs with unreadable chroma are gated out. Test read 2026-12-24 — later reads are `test (seen)`. A trained model may know some songs: pass `--without "Brandy,Easy,Make Me Smile"` (test) / `"25 or 6 to 4,Birthday,Chain Of Fools,Come Together"` (dev) for the rows without them |
| Real recordings linked to a sheet (`reallink.mjs`) | the same split | the truth is the band's chart, which is also what is linked: always damage it (`--wrong` 0.2, both `--kind`s) and add the `--wrong 0` row as the do-no-harm check. Test read 2026-12-25 — later reads are `test (seen)`. The four Guitar Pro pairs of `link-real.mjs` are dev |
| GuitarSet (`guitarset.mjs`, `fingering.mjs --gs`) | players 0–2 dev, 3–5 test | **Not independent:** test players perform the same pieces as dev players. Quote the zero-shot row (prior trained without GuitarSet) as the generalisation claim. |
| beat_this gate (`beatthis/`) | GuitarSet **solo** takes | held out from beat_this's training (it trained on comping takes); the comping numbers are training data — don't quote them |
| Drums (`adt.mjs`) | E-GMD validation = dev, E-GMD test = test | E-GMD's own split (performances, not kits) |

## Workflow

1. `audit_split.mjs` (checks the audio-chord CORPUS and the Guitar Pro file split); note the commit (`git rev-parse --short HEAD`) and the exact options.
2. Dev runs: `node tests/bench/run.mjs --split dev …` / `sweep.mjs` — iterate here only.
3. Freeze. One test run: `node tests/bench/run.mjs --split test --variants <old>,<new> --baselines --resample sinc`.
4. Report with the template. If the change was decided after seeing test, label it `test (seen)`.

## Report template

```markdown
### <bench> — <commit>, <options>
Split: dev N / test N tracks (audit: song-disjoint | leaks: <songs>) · vocabulary: <full | chart …> · truth: <oracle | vocab level>

| | root | majmin | sevenths | pcs | bass | seg |
|---|---|---|---|---|---|---|
| chance (1/V) | … | … | … | — | … | — |
| majority (<label>) | … | … | … | … | … | … |
| previous (<commit / variant>) — test | … | … | … | … | … | … |
| **candidate — dev** | … | … | … | … | … | … |
| **candidate — test** | … | … | … | … | … | … |

Synthetic stems: deltas are the read, absolutes are optimistic.
```

## Baselines

`node tests/bench/run.mjs --split test --variants <v> --baselines --gtvocab <vocab> --resample sinc` adds two rows
that need no audio: **chance** (a name drawn uniformly from the truth vocabulary — 12 roots × its written
qualities, + no chord — every 0.5 s, mean of 5 seeds) and **majority** (the most frequent dev-truth label, held for
the whole track; always taken from dev). Same metrics, same truth vocabulary.

## Guardrails

- Asked to "tune until test reaches X": tune on dev, then read test once.
- Asked to fix specific test-set tracks: say it contaminates the split; later numbers on it are
  `test (seen)`.
