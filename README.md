# Tab Translator Pro

Turns what you have into chord charts and tab: tabs typed as text, PDFs, Guitar Pro (3 to 8), Power Tab, MusicXML, MIDI, photos of lead sheets, and recordings.
It runs in your browser and your files stay on your device.

**Open it: [bandmaverickpro.com/tabs](https://bandmaverickpro.com/tabs/)** (also at
[quantumq1981.github.io/Tab-Translator-Pro](https://quantumq1981.github.io/Tab-Translator-Pro/); work saved at one address stays at that address).

It is one of the four Band Maverick Pro apps. Chord Sheet Maker edits scores and tab, Chord Sheet Maker Pro finishes and performs charts, and Band Maverick Pro
holds the songs, set lists and gigs. Charts go straight from here to any of them.

## Development

```bash
cd tests && npm ci && npm test
```

- `engine.tsx` is the recognition engine (plain JavaScript, no interface). `TabDecoderPro.tsx` is the React interface.
- A merge to `main` runs the tests, compiles both files once and publishes to GitHub Pages (`.github/workflows/pages.yml`); bandmaverickpro.com picks it up within
  about an hour. Everything the page needs to start comes from the site itself; the larger models load when you first use them.
- Served straight from the repo, `index.html` compiles the sources in the browser instead. That is slow and meant for development.
- `CLAUDE.md` is the engineering guide, rules first. `docs/history/` holds how each part was built and measured.

## Fix it, practise it, perform it

Every chart — from a PDF, Guitar Pro, MusicXML, MIDI, Power Tab or audio — gets the same tools:

- **Notes** view — correct the transcription note by note: piano roll + tab grid (+ the
  recording's spectrogram), drag pitch / time / length / string, techniques, undo/redo. Chord
  names follow the notes unless you lock them; edits survive a reload.
- **🎯 Practice** — loop bars A–B, slow down to 50 % (or speed up) without changing pitch,
  transpose ±6, metronome + count-in, a click-track WAV, and *Wait for me* (the mic waits until
  you play the next chord). **Live chords** mode names what you play into the mic.
- **Lyrics** view — paste a lyric sheet, auto-align its lines to the recording, nudge any line,
  export LRC / ChordPro / chords-over-lyrics, or send it timed to Chord Sheet Maker Pro.
- **Voicings** for guitar, ukulele, baritone uke, mandolin, 4/5-string bass and piano (keyboard
  diagrams), left-handed, with a capo, stepping through the chart with smooth voice leading.
  **Level**: Beginner (open-chord key + capo hint, triads), Intermediate, Advanced.
- **Drums + piano notation** from stems (full kit, drum tab), a piano grand staff, and an
  **⬇ All parts (zip)** that includes them.
- **Library** — every file you open is kept on the device; search, tags, setlists with per-song
  transpose / capo and *Play set*, portable project bundles. **🖨 Print / PDF** (A4 / Letter),
  **⧉ Image** (the chart as a PNG), share sheet.
- Guitar → Tab marks **bends, slides, hammer-ons, vibrato, palm mutes and ghost notes**, and
  suggests an alternate **tuning** when standard can't reach the notes. Roman numerals have a
  **Nashville** (1·5·6m) setting; chord edits move with the transpose.

## Vocal harmony → rehearsal-ready vocal score

The **Audio 🎵** mode turns an isolated vocal stem into a readable choral score —
one staff per sung part — plus rehearsal MIDI:

1. Upload an isolated vocal stem (a single mixed vocal, or a pre-separated stem).
   Set the song's real **♩=** and, optionally, run **🔎 Detect sections**.
2. Tap **🎼 Voices (ML)** to run the note model (Spotify `basic-pitch`) — the actual
   sung notes, not chord names. **Sensitivity** (Lead / Balanced / Full harmony)
   re-thresholds instantly if quiet backing voices are under-detected.
3. **Split** is pre-set to the number of parts the stem actually sings. Notes are
   assigned to parts by **voice leading** (each singer's line stays continuous;
   a melody sung alone stays on one staff), not just by register.
4. In the **📄 Vocal score** panel choose how parts are named — **Range**
   (Soprano / Alto / Tenor / Baritone / Bass from each line's tessitura), **Lead +
   harmonies** (lead on the top staff), or **Voice 1–N** — the **Key** (auto-detected
   from the notes, overridable) and **Rhythm** (1/8 readable · 1/16 detailed, Legato).
   A range check flags notes outside each part's comfortable range.
5. Download:
   - **⬇ Vocal score (MusicXML)** — a bracketed choir system (barlines broken between
     staves), part names + abbreviations, tenor in treble-8vb / low parts in bass clef,
     key-aware spelling with proper accidentals, beat-aware note values and ties,
     sections as boxed rehearsal marks with double bars, 4 bars per system, final
     barline, a Choir-Aahs playback instrument per part. Opens in **MuseScore /
     Sibelius / Finale / Dorico**; extract individual parts there.
   - **⬇ ABC** / **⧉ Copy ABC** — the same score as multi-voice ABC notation 2.1 (UTF-8,
     `%abc-2.1` header, pitches written against the key signature). iPhone/iPad/Mac treat
     a `.abc` file as the unrelated *Alembic* 3D format, so on Apple devices it saves as
     `.abc.txt` (the ABC standard's own `.txt` fallback); a toggle switches to `.abc`.
   - **⬇ Rehearsal MIDI** — one named track per part; **⬇ Learning track** — every part
     audible with the selected part loud and centred.

Samples: [`docs/samples/vocal_score.musicxml`](docs/samples/vocal_score.musicxml)
(lead + two harmonies, verse → chorus) and, generated end-to-end from a real 3-part
isolated-vocal recording ("25 or 6 to 4"),
[`docs/samples/25or6to4-vocal.musicxml`](docs/samples/25or6to4-vocal.musicxml)
(+ `.abc`, `-rehearsal.mid`).

**Honest limits.** Note detection quality depends on the model + stem isolation;
voices can't cross inside a chord and a part singing alone far outside its usual
register can land on a neighbouring staff (fix with ✎ Edit); no lyrics; no downbeat
detection on vocals — set ♩= / meter and sections. See `docs/ML-NOTES.md`
and `CLAUDE.md`.
