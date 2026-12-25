# Clean up: hum, noise and damage before reading (2026-12-25)

Step 3 of `docs/STEM-SPLITTER-COMPARISON-2026-12-25.md`. In the Audio panel, **Clean up** removes faults from the loaded recording and
reads it again. The page offers it by itself only when a fault is loud enough to spoil the reading; nothing is ever cleaned without a tap.

## What it does

| Fault | Found by | Fixed by | Offered by itself |
|---|---|---|---|
| Mains hum (50 / 60 Hz + overtones) | narrow, exact, never-stopping lines (`detectHum`, engine) | notches | from 15 dB under the music |
| Strong steady noise, no quiet gaps needed | `steadyNoise` (clean-core.js) | the engine's de-noiser, ≤ 12 dB | from 15 dB under the music (60–1000 Hz) |
| Milder noise heard in quiet gaps | engine | ≤ 6 dB | no |
| Left and right cancel out | engine | right channel inverted | yes |
| One dead channel · clipped peaks · heavy rumble · DC offset | engine | copied · rebuilt · high-pass · re-centred | no |

Tone, dynamics and level are never touched. "Heavy rumble" needs the engine's *major* grade: the ordinary one flags every band mix with a bass.

**Flow.** The recording is read first; then `TTP_CLEAN.check` looks at the 16 kHz copy in a worker (~1 s per minute of song). Clean up works on the
full-rate audio, and the result **replaces** the recording for everything (chords, notes, tab, voices, drums, split, playback). The card offers
▶ Cleaned / ▶ Original from the same spot, Use the original, and ⬇ Cleaned WAV. With chord edits on the chart, the re-read asks first. On a phone the
kept original is dropped when a split starts and decoded again from the file if wanted. The library keeps the original file, so reopening a song offers again.

**Files.** `clean-core.js` (what is checked, offered, fixed: pure) · `clean-worker.js` · `clean-audio.js` (`window.TTP_CLEAN`) · `CleanUpCard` + the
CLEAN UP block in `AudioImport` · `vendor/stemsplit-enhance-<id>/` (the Stem Splitter app's cleanup engine, MIT, same owner, types stripped; pinned by commit +
SHA-256 in its NOTICE). To take a newer engine: `node scripts/vendor_enhance.mjs` with that repo beside this one, its files committed.

## Measured

`tests/bench/cleanup/`. Damage is mixed in at a level in dB against the loud passages. Chords on a band mix, majmin; tab = note F1 of the guitar model on the guitar alone.

| Damage | Tuned on (8 clips): chords | tab | **Read once (10 clips, two other players): chords** | **tab** |
|---|---|---|---|---|
| none | 68.0 → 68.0 | 86.9 → 86.9 | 70.5 → 70.5 | 86.4 → 86.4 |
| hum, 6 dB under | 55.5 → 62.0 | 81.4 → 85.7 | **45.6 → 62.0** | 86.0 → 86.9 |
| hum, 12 dB under | 63.1 → 66.9 | 83.8 → 86.1 | **57.4 → 68.8** | 86.3 → 86.8 |
| room noise (low), 6 dB under | 64.8 → 71.3 | 36.0 → 65.2 | 62.3 → 63.7 | **75.2 → 81.8** |
| room noise, 12 dB under | 70.6 → 67.4 | 73.2 → 77.2 | 65.8 → 68.4 | 83.6 → 85.6 |
| hiss, 10 dB under | 68.9 → 68.9 | 83.4 → 83.5 | – | – |
| hard clipping, 12 dB | 67.3 → 67.7 | 84.0 → 86.4 | – | – |

Differences under about 3 points are scatter. The ten new clips are all solos (single notes), which noise hurts less than the strummed ones among the first eight.

A third set (ten takes by one player of the backing-style and solo pieces, scored once on 2026-12-25 after the engine's last change) says the same with one exception:
loud hum 68.0 → 74.4 chords and 82.8 → 84.9 tab, loud room noise 73.8 → 73.7 and 42.3 → 66.4, **moderate hum 76.4 → 75.7 chords (no gain)** and 83.5 → 85.5 tab.

**What it reports on clean recordings** (`detect.mjs`): tuned on 48, then read once on 81 others (60 solo-guitar takes by three other players, 21 band mixes and
Slakh songs): **0 of 81 offered**. Same 81 with damage mixed in: hum at −6 and −12 dB offered on 81/81, at −20 dB on 0 (it costs nothing there); room noise at −6 dB on
80/81, −12 dB on 78/81, −20 dB on 1. One rendered mix reports a faint "hum" 29 dB down (sequenced samples repeat exactly, which makes real lines); it is not offered.

## Found on the way: do not re-derive

- **A recording may only be swapped while nothing reads it** (`reading` in `AudioImport` disables Clean up and Use the original), and **a slow reader belongs to the
  recording it was started on** (`whileLoaded()`; `song` in `useBeatGrid`): without them the old song's tab, voices or bar lines landed on the next one.
- **Surround recordings are folded to stereo once, at decode** (`foldToStereo` in the engine, called by `decodeAudioBytes`): everything here takes the first pair, so a
  guitar in the centre speaker used to be silent to every reader, and the cleaned copy lost it for playback too (Codex, PR #219).
- **The engine's old hum detector called 74 of 80 clean acoustic-guitar takes "50 Hz hum"**: the guitar's body rings near 100 and 200 Hz. Rebuilt in the Stem Splitter
  app (its `docs/ARCHITECTURE.md` §2.6), so both apps gain.
- **Test signals must not be perfectly periodic.** A pattern repeating every 1.6 s is a comb of exact lines, 50 and 60 Hz among them.
- **Steadiness alone doesn't mean noise.** A held organ chord, a detuned pad and a distorted drone are as steady (P50/P20 4–5 dB). Roughness below 400 Hz separates
  them: noise ≤ 3.4 dB, drones ≥ 7.9.
- **P20 over-estimates noise under dense music** by 3–5 dB and takes music with it; P10 limited by its neighbours is better on every clip set.
- De-noise depth on solo guitar under loud room noise: 6 / 12 / 20 dB → note F1 53 / 64 / 59 (36 untreated).

## Cost

A 4-minute stereo song: the check runs in the background, cleaning takes 13 s, and the largest process peaks at 723 MB while cleaning against 775 MB while the song is
first read (development page, headless Chromium, 4-core server). Two of the engine's stages were rewritten for this in the Stem Splitter app, with identical output
(de-noise in place, sibilance in 20 s blocks): the engine's own peak fell from 457 to 247 MB.

## Limits

Eighteen short clips. Damage was simulated (buzz with 11 harmonics, low-passed noise, white hiss, hard clipping); no real hummy or noisy home recording was available. Changing noise (a passing
car, voices, a fan switching on) is not treated. Not tried on a real iPhone or iPad. On a full band mix, moderate noise (−12 dB) costs the chords nothing, and cleaning it
changes them within the scatter.
