---
name: ttp-export-and-session-guard
description: Gate Tab-Translator-Pro's own side of the hand-off before it crosses to Chord Sheet Maker Pro — per-section {hybrid} rhythm and meter in the CSMPN export, golden CSMPN for a fixed set of scores, and the iOS "playback" audio session on every output player. Use before merging any change to scoreToCSMPN or its helpers, section/repeat/meter capture in the parsers, simplifyScore/arrangeScore, or any code that plays audio (playScore, Check by ear, recording/stem players, the tab view).
---

# TTP export & iOS audio-session guard

`ttp-csmp-contract` (in Chord Sheet Maker Pro) runs TTP's export into CSMP's real parser and player. This
skill is the TTP-side check that runs **without** the other repo, so an export or audio-session regression
is caught in the PR that causes it.

```
node .claude/skills/ttp-export-and-session-guard/scripts/guard.mjs            # fixtures + golden + session (~2 s)
node .claude/skills/ttp-export-and-session-guard/scripts/guard.mjs --corpus   # + every score file in the repo root (~30 s)
node .claude/skills/ttp-export-and-session-guard/scripts/guard.mjs --repo <other TTP checkout>   # red/green against another build
node .claude/skills/ttp-export-and-session-guard/scripts/guard.mjs --update-golden               # only after reviewing the diff
```
Needs `npm ci` in `tests/` (for `@xmldom/xmldom`). Exit 0 = no failure beyond the known gaps.

## What the app actually is (read before changing a gate)

- **Export format: CSMPN text**, not JSON. Header lines (`Title:` `Key:` `Time:` `Tempo:` `Tuning:` `Capo:`),
  `- Label` section markers, bar lines (`C_G | Am ||`, `|:` `:|`, `1.`/`2.` endings), then `{tab}` and
  `{hybrid}` blocks. Rhythm lives only in `{hybrid}`: `barN: pos:dur(chord)tN`, positions in the meter's unit
  on a ½-unit grid. There is no per-section "rhythm" or "meter" field — the gates check the CSMPN structure.
- **CSMP's rules the export must follow:** the k-th `{hybrid}` block belongs to the k-th section, bars are
  numbered inside it; `Time:` is the opening meter and a `3:4` token before a bar changes it from there on (sticky).
- **Audio stack: Web Audio in Safari/Chrome** (a static web app, no React Native/Capacitor/Swift). The iOS
  silent switch is controlled by `navigator.audioSession.type` (Safari 16.4+): the default ("auto") is
  muted by the switch, `"playback"` is not. There is no `AVAudioSession` call to make from a web page.
  - `openPlaybackContext()` (engine) = an AudioContext that claims `"playback"` and gives it back when the
    context is closed; `claimPlaybackSession()` = the same for a player that owns no context (alphaTab's
    tab view). A shared count on `globalThis.__ttpAudioSession` keeps the session while ANY player sounds and
    restores the previous type after the last — so the microphone tools are never left on `"playback"`.
  - Decode and microphone contexts are created raw on purpose (`decodeAudioBytes`, Tuner, Live chords,
    lyrics capture, tab capture).

## Gates

| Gate | Checks (TTP's real `parseGuitarProOrXML` → `scoreToCSMPN`, the way ChartPanel sends a chart) |
|---|---|
| **sections** | `- ` markers = the score's labelled sections (a section-less chart gets one `- Chart`); bar count = the score's; one `{hybrid}` block per section group; every `barN` inside its section; a `barN:` line for every bar that has events |
| **meter** | every `{hybrid}` position on the ½ grid and inside its bar's meter; no two onsets in one slot and no event still sounding at the next (CSMP drops it; a run of one tuplet may share slots); a mid-song meter change written where it happens (`3:4` before the bar) |
| **golden** | CSMPN of 7 scores byte-identical to `fixtures/golden/*.csmpn`: `sections-meters` (this skill's own 3-section, 4/4 → 3/4 → 6/8 fixture), `sample`, `sample-multipart` part 2, House of the Rising Sun (6/8 Power Tab), Blue Sky rhythm part (2/4 + meter changes), Revelation (sections, repeats, endings), Anthropology (tuplets) |
| **session** | behaviour with a fake AudioContext + `navigator.audioSession`: ▶ Play sets `"playback"` and restores it on stop; the session is held while a second player sounds and given back after the last; every `new AC()` left in the UI is a decode or microphone context; the tab view claims it |

Gap B (meter changes) was fixed 2026-12-01: 55 corpus parts lost their changes before, 0 after. Gap C (two onsets in one slot) was fixed the same day: on the export before the fix this gate fails 447 checks across the corpus (443 slot collisions, 4 overlaps), after it 0.

Known gaps are listed in `KNOWN_GAPS` at the top of `guard.mjs`. They are reported, not blocking; when one
produces no finding the run fails until its entry is removed, so a fixed gap can't silently return.

No known gaps remain (2026-12-01): A (one block per section), B (meter changes) and C (one event per slot) are fixed. A new one goes in `KNOWN_GAPS` with what breaks and its measured corpus count.

## Red / green (how this skill was validated)

Run against TTP `fc6355b` (before the per-section `{hybrid}` fix and the audio-session fix) it **fails
19 checks**: one `{hybrid}` block for 3 / 4 sections, `bar3:` inside a 2-bar section, no rhythm lines for
later sections, golden diffs, no session helper, 6 output players on raw contexts, tab view unclaimed. On the
fixed build: 0 failures. Do this again when you add a gate: it must fail on the code it guards against.

## Workflow

1. Run it (add `--corpus` when the change touches the exporter or a parser).
2. A **golden** diff is a behaviour change: if intended, review the diff, then `--update-golden` and commit the
   golden files in the same PR, saying why each changed.
3. Changes to the CSMPN contract: also run `ttp-csmp-contract` from a CSMP checkout
   (`node .claude/skills/ttp-csmp-contract/scripts/contract.mjs --ttp <this repo> --corpus`).
4. Audio changes: also hand the PR the `ios-audio-device-check` list (CSMP repo) — a fake audio session
   proves the code asks for `"playback"`, not that the phone obeys.

## Report

```markdown
### TTP export & session guard — <commit> (+ corpus)
| Gate | Result | Failures | Known gaps |
| sections | ✅ PASS / ❌ FAIL | n | n |
| meter | … | | |
| golden | … | | |
| session | … | | |
```
followed by each failure (`where: detail`), the known gaps and the corpus line. The script prints exactly this.

## Guardrails

- Never mock `scoreToCSMPN`, the parsers or the UI source; the only fakes are the browser's AudioContext and
  `navigator.audioSession`.
- Don't regenerate golden files to make a red run green without reading the diff.
- A new output player must open its context with `openPlaybackContext()` (or call `claimPlaybackSession()`
  and release it on stop); the session gate fails on any other raw `new AC()` outside a decode/mic context.
