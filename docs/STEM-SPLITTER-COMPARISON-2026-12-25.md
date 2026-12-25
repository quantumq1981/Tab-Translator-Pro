# Stem splitters compared: Tab Translator Pro vs Guitar-Piano-Audio-Stem-Extract (2026-12-25)

Status: comparison done, **nothing built**. The plan at the end waits for the owner's choices (see "Decisions").
Scripts: `tests/bench/stemcompare/`. "TTP" = this app's splitter (SCNet). "Extractor" = the other repo (HT-Demucs 6-stem).

## Verdict

Neither splitter is better overall. They are good at different things.

- **TTP's separation is cleaner** on drums, bass and the guitar + keys group, and its download is about ten times smaller.
- **The Extractor is the only one that separates guitar from piano**, and everything around its model is better: runs are saved
  to disk and resume, you can listen while it works, a synced practice mixer, cleanup, loudness-matched export, a REAPER project.
- **Its model must not move into TTP.** The weights are not MIT (see "Licence").
- So: keep SCNet, take the Extractor's *engineering*, and open its finished stems in TTP. Do not merge the apps.

## Licence: the point that decides the plan

The two repos disagreed. TTP says Demucs weights are research-only; the Extractor's registry (`packages/core/src/models/registry.ts`)
and `docs/REVIEW-STEMDECK-2026-12-04.md` say "MIT, code and weights". Checked at the source:

| Model | What its author says | Usable in a product? |
|---|---|---|
| `htdemucs_6s` (Extractor) | "The model weights are not covered by the MIT license, and are provided only for scientific purposes" — A. Défossez, [demucs#327](https://github.com/facebookresearch/demucs/issues/327) | **No** |
| SCNet (TTP) | Weights are MIT, converted copies may be redistributed — [SCNet#35](https://github.com/starrytong/SCNet/issues/35). Trained on MUSDB18, whose terms are non-commercial; follow-up questions about paid apps are unanswered | Author says yes; the training-data question is open |
| Spleeter 5 stems (has a piano stem) | "source code and pre-trained models … MIT" ([JOSS paper](https://doi.org/10.21105/joss.02154)); trained on Deezer's own catalogue. The README only says "the code" ([#898](https://github.com/deezer/spleeter/issues/898), unanswered) | Probably the cleanest of the three |
| BS-RoFormer-SW (6 stems) | No licence stated for the checkpoint | No |

The Extractor's own code is the owner's and its MIT licence is fine. Only the third-party *model* entry is wrong: the MIT label came
from an ONNX re-upload. That app also serves those weights from its GitHub Pages site today. (Not legal advice.)

## Features

| | TTP | Extractor |
|---|---|---|
| Stems | vocals, drums, bass, other | the same + **guitar, piano**; lead / rhythm guitar is a DSP heuristic, server only |
| Download | 11 MB (phone) / 13 MB | 130 MB |
| Song length on a phone | whole stems held in memory | streamed to disk; 616 MiB heap, flat (measured there on an iPhone) |
| Interrupted split | **lost** | **resumes**, bit-identical |
| Listen while splitting | no | yes, once 10 s of each stem exists |
| Threads | 1 (GitHub Pages sends no isolation headers) | up to 4 (its service worker adds the headers) |
| Older iPads | runs on Safari 16.6+ (ONNX Runtime 1.23.2 pinned for a WebKit bug) | runtime 1.31.1, not verified on old iOS |
| Stem mixer | solo / mute | faders, presets, tempo and key change, count-in, bar loops, click |
| Cleanup / mastering | none | hum, noise, declip, de-ess, EQ, compression, limiter, A/B |
| Exports | WAV stems; every chart format; all parts zip | WAV 16 / 24, mixdown at a loudness target, REAPER project |
| **After the split** | charts, tab, drum chart, bass line, melody, score comparison | nothing |

TTP's `chartsFromStems` already accepts `guitar` and `piano` roles (built for Moises imports), so six stems need no new charting code.
One gap found: **🎸 Guitar → Tab only reads the loaded file, never a stem** in the stems panel.

## Measurements

Each app's own engine code with the weights it ships, native ONNX Runtime. SDR in dB, higher is better.

- **Band mix** (8 clips): real GuitarSet guitar recordings + sampled piano, bass and drums playing the annotated chords.
- **Slakh** (8 clips, 30 s): the official BabySlakh sampler, dense arrangements, 16 kHz mono.

| SDR, mean | Band: TTP | TTP phone | Extractor | Slakh: TTP | TTP phone | Extractor |
|---|---|---|---|---|---|---|
| drums | **15.7** | 14.2 | 13.5 | **11.2** | 9.3 | 10.0 |
| bass | **17.9** | 16.5 | 17.6 | **7.6** | 6.3 | 5.8 |
| guitar + keys + rest, together | **18.4** | 17.4 | 12.1 | **9.6** | 9.3 | 7.3 |
| guitar alone | 1.5 | 1.5 | **10.7** | −2.8 | −3.1 | **0.6** |
| piano alone | −1.5 | −1.5 | **6.3** | −3.3 | −3.6 | **1.3** |

What it does for TTP — note F1 of the shipped Guitar → Tab model on each guitar source:

| | whole mix | TTP "other" | Extractor guitar | TTP group divided by the Extractor's estimate | Spleeter route | perfect stem |
|---|---|---|---|---|---|---|
| Band mix | 44.0 | 57.6 | **80.7** | 79.9 | 57.6 | 86.9 |
| Slakh | 32.6 | **36.1** | 24.7 | — | 35.2 | 70.3 |

- **Large win when the model recognises the guitar, collapse when it doesn't.** On Slakh tracks 4, 6 and 8 the guitar stem lost
  nearly all its notes (F1 3, 11, 0 against TTP's 38, 21, 24): sampled jazz / clean / overdriven electric guitars were filed under
  "other" or "piano". Low bandwidth is not the cause: the band mix at Slakh's bandwidth still scores 72. (Track 2 is unusable:
  the perfect stem scores 0.) On 13 s of seven of the owner's records the guitar share looked plausible on most, but half of the
  solo-guitar passage in "Adelaide" went to "other".
- **Rule for any guitar stem:** use it only when it holds most of the group's energy, else the whole group. With a 55 % cut-off that
  gives 80.7 (band) and 36.5 (Slakh). The cut-off was read off these same clips; unseen clips are at the end of this page.
- **Splitting does not help chords.** Band mix, root / majmin: whole mix 68.9 / 68.0, TTP stems 61.1 / 59.6, Extractor stems
  55.0 / 53.7, perfect stems 60.4 / 59.2. TTP's held-out real-record read (SYNHARMONICS-V2 §12) says the same.
- **Spleeter** separates 8–10 times faster than either, but the hybrid gained nothing in tab notes. Not worth adding for tabs.
- **Speed** is the same class: compute per second of song, one thread, run side by side: TTP phone 1.42, Extractor 1.62, TTP full 1.81.

Cleanup before reading (band mix, 8 clips; chord accuracy majmin, then guitar note F1):

| Recording | as is | light cleanup ("pre-separation" plan) | full mastering plan |
|---|---|---|---|
| clean | 68.0 · 86.9 | 70.1 · 86.7 | 69.9 |
| loud mains hum | 56.8 · 84.5 | **66.8 · 86.2** | 66.5 |
| hiss (10 dB below the music) | 69.1 · 84.9 | 69.8 · 84.9 | 69.1 |
| hard clipping | 67.3 · 84.1 | 69.0 · 86.5 | 67.3 |
| rumble | 65.2 · 86.5 | 66.5 · 86.8 | 67.0 |

The light cleanup is worth having: a big gain on hum, small gains elsewhere, no real harm. Mastering adds nothing to *reading* music;
its value is the sound of the export.

**Limits.** 16 short clips; the band's backing instruments are sampled and Slakh is rendered; no vocals in the mixes; damage was
simulated; speeds are from a 4-core server, not a phone. Treat differences under about 3 points as noise.

## Plan

Each step ships alone. Steps 1–4 use no Demucs weights in TTP.

1. **Guitar → Tab on a stem.** ✅ Built 2026-12-25. Under the tracks in the stems panel: 🎸 Guitar → Tab from "Auto" (the energy rule
   above, with the reason shown) or any track the player picks. Works on TTP's own split, imported stems and step 2's tracks; the tab
   sits on the stems' shared beat grid and goes into ⬇ All parts. Voices (ML) on a stem is not built.
2. **Open the Extractor's stems in TTP.** ✅ Built 2026-12-25, for the owner's own use. `app-stems.js` reads the Extractor's finished run
   from the shared browser storage (`device-run/`: `run.json` + `<stem>.wav`), block by block, read-only. Opening TTP once at
   `?import=stems` loads the tracks and turns on an "Open Stem Splitter tracks" button on that device; nothing else in either app
   mentions it until decision 1 below is made. No envelope is needed: the files are the contract, pinned by `tests/app-stems.mjs` here
   and `apps/web/test/tab-translator-contract.test.ts` there. On iOS an app on the Home Screen has its own storage, so both must be
   opened in Safari.
3. **Clean up before reading.** ✅ Built 2026-12-25: `docs/CLEAN-UP.md`. The Extractor's `enhance` engine is vendored (light plan only) behind a
   **Clean up** button in the Audio panel; the page offers it by itself for loud hum, loud steady noise or cancelling channels, with compare
   and undo, and never cleans without a tap. The engine's hum detector was rebuilt on the way (it heard hum in clean guitars), and noise is now
   measured without quiet gaps. Mastering stays in the Extractor.
4. **Splits that survive.** Save the song and each finished block to disk, resume after a lock, a call or a killed tab, and keep the
   last split between visits. Port `resume.ts`, `stem-wav-sink.ts` and `disk-run.ts` around SCNet. Needs iPhone and old-iPad checks
   (Safari < 26 can only write these files from a worker). *Large; the biggest reliability gain.*
5. **Our own guitar / keys split.** A small model that only divides SCNet's "other" stem, trained on openly licensed data (Slakh2100 and
   GuitarSet are both CC BY 4.0), so TTP gets six stems with no Demucs. Gate before shipping, on songs not used in training: guitar
   note F1 ≥ 75 on the band mix **and** no worse than "other" (36) on Slakh. *A research project with a real chance of failing; needs GPU time.*

Later, only if wanted: multi-threading through a service worker (the isolation headers would block the Voices model, which loads from
esm.sh, until that is hosted here), and the practice mixer (TTP already has loops, speed and pitch).

**Rejected:** swapping SCNet for HT-Demucs (licence, 130 MB, worse drums / bass / group); merging the repos (React 19 + Vite against a
no-build page); mastering before analysis; Spleeter for tabs.

## The track-choice rule on unseen clips (2026-12-25)

`guitarTabSource` with the 55 % cut-off fixed beforehand, on 21 clips not used above (`source.mjs`; note F1 of the guitar model):

| Unseen clips, mean F1 | TTP's own "other" | Extractor guitar track | its whole guitar / keys group | **what the rule picks** | perfect stem |
|---|---|---|---|---|---|
| Band mix (10) | 57.1 | 81.5 | 56.3 | **81.5** | 86.6 |
| Slakh (11) | 38.6 | 30.2 | 35.8 | **34.1** | 76.3 |

It picked the better track, or one within 3 points of it, on 18 of 21 clips. The three misses are all Slakh: Track 12 (the guitar track held
68 % of the energy but was mostly the bass: correlation 0.68 with the true bass, 0.10 with the true guitar; 17.5 against 35.7), Track 15 (23 %, yet the thin guitar track read better: 41.5 against 17.3) and
Track 18 (50 %: 35.8 against 27.5). The misses go both ways, so moving the cut-off would only trade them; the player's own pick is the
fallback. On dense arrangements TTP's own split still reads a little better than the Extractor's tracks. The band clips are the same
guitarist and the same backing recipe as the first eight, with other takes.

## Decisions for the owner

1. The Extractor's model label and its public hosting: correct the label, and either keep that app as a personal / research tool or take
   the weights off the public site until step 5 delivers. This also decides whether step 2 is offered to other people.
2. Order: 1 → 2 → 3 → 4 is recommended. Step 5 only if six stems without Demucs is worth a training project.
