# Voices, lyrics, song structure and the tuner

> Moved word for word out of `CLAUDE.md` on 2027-01-02. It records what was true when each section was written;
> where it differs from `CLAUDE.md` or the code, those win. File paths are from the top of the repo.

## Wave 3 #11 — pitch detection → transcription (DSP foundation, 2026-06-20)

The audio front-end's **pure DSP core**, built iOS-first (zero deps, no WASM). Lives in
`engine.tsx` (React/DOM-free → headless-testable with synthesized tones):

- **`detectPitch(samples, sampleRate, opts)`** — monophonic fundamental-frequency
  detection via the **YIN** algorithm (difference fn → cumulative-mean-normalised
  difference → absolute-threshold pick → parabolic interpolation). Returns
  `{ freq, midi, note, clarity }` or `null`. YIN (not naive autocorrelation) ON PURPOSE:
  it locks the **fundamental**, not a harmonic — verified on a low **E2 (82 Hz) with
  strong overtones** decoding to MIDI 40, the classic octave-error trap.
- **`transcribeMonophonic(samples, sampleRate, opts)`** — slides `detectPitch` over a
  buffer and groups stable same-MIDI frames (above `minClarity`) into note events
  `{ midi, note, startSec, durSec }`. The MVP: one line in → notes out.
- **`freqToMidi` / `midiToFreq` / `midiToNoteName`** — equal-temperament helpers
  (A4=69=440 Hz; note names honour the ♯/♭ table).

**The browser-only seam is mic CAPTURE** (`getUserMedia` + `AudioContext` → Float32
frames), exactly analogous to the PDF.js seam feeding the parser. It is now built as a
**`LiveTuner` component + a "Tuner 🎤" mode** (2026-06-20, browser-only glue in
`TabDecoderPro.tsx`; engine stays pure): a mic stream → `AnalyserNode`
(`getFloatTimeDomainData`, fftSize 2048, byte fallback for old Safari) → the pure
`detectPitch` on an rAF loop (throttled ~70 ms), rendering the live note, a ±50¢ tuning
meter, frequency and clarity. Heavily feature-detected + `try/catch` (mic missing /
permission denied → a clear message), `stop()` on unmount frees the stream + closes the
context. **Device-only verification** (can't headless-test mic) — smoke-test on hardware.
The pure DSP under it is validated (`npm test`: A4/E2/A2/C4/E4/B4 detect to the right
MIDI, silence → `null`, an A4→C5 buffer transcribes to two notes 69 & 72). This is the
shared substrate for **#12 Practice mode** (compare `detectPitch` output against the
chart's expected chord tones).

### Tuner reference tunings — stretch tuning is the default (2026-11-04)

The Live Tuner measures cents against a **per-string target**, not only the A440 ET grid.
`TUNER_PRESETS` (engine, pure) — **`stretch` = `TUNER_DEFAULT`** (owner's values, low → high:
E2 **82.3** · A2 **110.0** · D3 **146.8** · G3 **196.0** · B3 **246.6** · E4 **329.2** Hz), `equal`
(the same six strings at A440 ET) and `chromatic` (no string targets = the old behaviour).
`tunerReading(freq, presetId, useSharp)` → `{ midi, note, target, cents, string }`: the nearest ET
note names the string; cents = `1200·log2(freq/target)`, so each preset frequency reads **0¢**, as if
it were the equal-tempered pitch. Offsets from ET are tiny (E2/E4/B3 ≈ −2.3¢, D3 −0.4¢), so string
identification is unambiguous; a note that isn't an open string of the preset is measured against
ET. UI: a "Tuning" select in `LiveTuner` (per device, `localStorage["ttp:tunerPreset"]` via
`_usePref`), the preset's Hz list, and "String n · target … Hz" under the reading. `npm test` pins
the six targets, 0¢ at each, the ET↔stretch offsets, the fallbacks, a YIN tone end to end, and the
UI wiring (mutation-tested: default → `equal` fails 8 checks). Mic glue stays device-only.

**Z Temperament** (`id: "z"`, added 2026-11-04, selectable, not the default): E2 **81.84** · A2
**109.37** · D3 **146.16** · G3 **195.55** · B3 **246.09** · E4 **329.06** Hz — every string flat of ET,
more toward the bass (−12.0 / −9.9 / −7.9 / −4.0 / −6.0 / −3.0¢), all well inside ±50¢, so string
identification is still unambiguous. Appears in the Tuning select automatically (it lists
`TUNER_PRESETS`); `npm test` pins its six targets at 0¢.

### StaffView — extracted note lines on a real staff (2026-07-15)

The Notes (bass/lead/vocal) results were a flat card list — musically illegible for
"which notes did it hear". Now they render on a **digital staff** first, cards (with
timestamps) second. Split along the usual seam:

- **Engine (pure, headless-tested):** `midiToStaffPos(midi, useSharp)` → `{ letter,
  acc, octave, name, diat }` — the spelling tables already encode the letter each pc
  sits on (C#4 keeps C4's line, Bb3 keeps B3's), so `diat = octave·7 + letter`.
  `staffLayout(midis, useSharp, opts)` → `{ clef, notes:[{midi, step, acc, name}] }`;
  `step` counts from the clef's **bottom line** (treble E4 / bass G2), +1 per
  line-or-space, so staff lines are even steps 0–8 and ledger lines fall out of
  step < 0 / > 8. Clef auto-picks **bass below G3 (median)**, `opts.clef` overrides.
- **UI (`StaffView` in TabDecoderPro.tsx, SVG only, no own math):** even left→right
  spacing (a *reading* view, not a proportional timeline), ♯/♭ accidentals, ledger
  lines, note-name captions, active-playback highlight + auto-scroll-into-view.
  Wired into the Audio panel's Notes view; `noteEvents` now carries `midi`.
- `npm test` covers the layout math (E4=step 0, middle C=−2, F5=8, C#/Db spelling,
  bass-register clef pick, override, empty input). Reuse it for any future melody
  view (ML voices, practice mode).

### Lyrics capture — honest status + mic-level meter (2026-07-15, bug fix)

The reported failure: the panel said "Listening…" while capturing nothing.
`SpeechRecognition` gives **zero feedback about the input signal**, and the old
`onend` auto-restart was `try { rec.start() } catch {}` — Chrome throws
`InvalidStateError` on an immediate re-start, so the session could die silently
behind a live-looking UI. Three rails now (all in `LyricsCapture`, browser-only):

- **Level meter** — a parallel `getUserMedia` + `AnalyserNode` tap (same seam as
  LiveTuner) renders a live RMS bar next to "Listening…". Optional: if it can't
  start, recognition still runs. On an `audio-capture` error the meter stream is
  released so the recognizer can claim the mic.
- **Two distinct diagnostics** — level ≈ 0 for >3 s → "no sound is reaching the
  microphone" (wrong input device / muted); repeated `no-speech` **with** signal →
  "sound arrives but the recognizer can't parse singing" (ASR is built for talking;
  suggest vocal-forward source / isolated stem). This separation is the point of
  the meter — don't collapse the two messages.
- **Restart that can't lie** — `onend` restarts async; on failure it rebuilds a
  fresh recognizer (`makeRec()`); if that fails too it surfaces an error and drops
  the listening state instead of pretending. `onresult` resets the no-speech count.

Device-only (live mic + browser ASR) — smoke-test on hardware; `npm test` covers the
transpile + module-split contracts.

### Lyrics IMPORT — chords-over-lyrics / ChordPro → clean lyrics-only sheet (2026-09-16)

The Lyrics mode is now **two sub-tools** (`LyricsPanel` switches them; default = Import):
the existing **Live capture** (mic ASR), and a new **Import** tool that takes a
**chords-over-lyrics** tab (the ultimate-guitar.com layout) **or** a **ChordPro** file,
**strips every chord**, and re-arranges the WORDS into a printable **lyrics-only** sheet
— centered/underlined section headers, left-aligned stanzas (the hymnal-page look in the
work-order photos). It is the **inverse of an authoring tool**: recognition here is text,
not audio, so it is fully deterministic and on-device.

- **Pure engine core (`parseLyrics` in `engine.tsx`, React/DOM-free, headless-tested).**
  `parseLyrics(text)` → `{ title, subtitle, sections:[{ label, blocks:[[line…]] }], plain }`
  (`blocks` = stanzas split on blank lines; `plain` = the formatted sheet text).
  `lyricsToText(parsed)` renders `plain` (UPPERCASE headers, blank line between stanzas &
  sections). Two dialects auto-detected **line by line** (a file may mix them):
  **ChordPro** — inline `[C]` tags stripped (`stripInlineChords`, closes the gap);
  `{title}`/`{artist}`/`{composer}` → header, `{sov}`/`{soc}`/`{sob}` (+ optional label) →
  sections; `{sot}…{eot}` tab blocks **skipped** (ASCII tab is not lyrics).
  **`{comment}`/`{c:}` is ambiguous and resolved by CONTENT (2026-09-16 fix):** a short
  section keyword (`{c: Chorus}`) is a header, but any other comment is a **lyric line** —
  because a real-world ChordPro export (Billy Joel "…rock 'n' roll to me") stores the whole
  song as chord-only `[bracket]` lines with the **words inside `{comment: …}`**. Treating
  every comment as a header (the original bug) made every lyric an empty section → "0
  sections, 0 lines". A whole-line bracket is dropped when it's chords via **`isChordBracket`**
  (splits on `_`/space, all parts chords) so a compound beat `[G_C]` or a run `[C Em Bb F]`
  is a chord, not a mislabelled section; `[Verse A]` (a real word) is still a label.
  **Chords-over-lyrics** — a monospace chord LINE above each lyric line is **dropped**;
  `[Verse]`-style and bare **Verse/Chorus/Bridge/Intro/Outro…** headers become sections.
- **THE load-bearing decision — chord-vs-word disambiguation.** `_parseSym` is too loose
  (its suffix is `.*`, so it reads the word "Cab" as C+"ab"), so this uses a **strict**
  matcher, `isChordToken` = the shared chord-name grammar in strict mode (root + a **tight suffix
  alphabet** + optional `/bass`). That alphabet is what makes lyric words that
  START with a note letter (Add · Cab · Bad · Fed · Gem · Bee · Ace) fail to parse.
  Classification is then done **at LINE level** (`isChordLine`: EVERY token must be a chord
  or a repeat/barline marker `_CHORD_LINE_MARK` — `x2`/`(x2)`/`|`/`N.C.`/…), so **a single
  ordinary word protects the whole lyric line** ("Am I the only one" stays). This two-stage
  design is the invariant — do NOT relax it to a per-token or fractional test.
- **Documented ambiguity:** a lone `[A]`/`[B]` is BOTH a valid chord and a possible
  sub-section marker (photo 2's A/B). It is resolved toward **chord** (dropped); `[Verse A]`
  (inner is not a chord) is kept as a label. Single-letter sub-sections are the honest limit
  — write them as `[Verse A]` or edit after import. (The UI's panel note says so.)
- **UI (`LyricsImport` in `TabDecoderPro.tsx`, browser-only glue; engine stays pure):** a
  paste `<textarea>` + a file `<input>` with **NO `accept` attribute** (the same iOS UTI
  lesson as the GP/audio uploads — `accept` greys out `.cho`/`.crd`/`.pro`/`.chordpro`;
  `readFileText` reads anything as text). Live `useMemo(parseLyrics)` render of the sheet,
  a "Load example" button, and Copy / Download `.txt` (filename from the detected title).
- **`npm test` guards** (all pure, headless): `isChordToken` accepts real chords (slash /
  extensions / alterations) and rejects the note-letter lyric words; `isChordLine` catches
  chord lines (spacing, slash, repeat markers) and spares lyric/blank lines; a full
  chords-over-lyrics parse yields the right sections with chords gone; the ChordPro dialect
  captures `{title}`/`{artist}`, `{c:}`/`{soc}` sections, inline-chord stripping, and skips
  `{sot}…{eot}`; blank-line stanza splitting; the `[A]`-vs-`[Verse A]` ambiguity; and
  empty/null/all-chords input → no sections, no throw. Plus UI contract guards (imports
  `parseLyrics`, ships `LyricsImport`/`LyricsPanel`, the Lyrics mode renders `LyricsPanel`,
  the file input has no `accept`). React render itself is device-only (smoke-test on hardware).

### Lyrics IMPORT → Chord Sheet Maker Pro · Perform Lyrics handoff (2026-09-16)

Once `LyricsImport` has stripped the chords and extracted the words, a **🎤 Perform on
Chord Sheet Maker Pro** button (in the Copy/Download/Clear action row) sends the clean
lyric sheet straight to CSMP's auto-scrolling **Perform Lyrics** stage view — the two
apps used in tandem (recognize/strip here → perform there). Same GitHub Pages origin →
shared `localStorage`, so this is a **new same-origin handoff channel** alongside the
forward `csm:handoff:v1` (chart) and reverse `ttp:decode:v1` (raw file).

- **Contract `csm:lyrics:v1` + `?import=lyrics`** (mirror of the chart handoff):
  envelope `{ v:1, source:"tab-translator-pro", createdAt, title, artist, lyrics }`.
  `lyrics` is the **section headers + stanzas ONLY** (no title line — the title/artist
  ride as their own fields so CSMP seeds its Song title / Artist inputs, instead of a
  stray leading lyric line). Built in `sendToPerform` (`LyricsImport`, browser-only glue)
  by re-flattening `parsed.sections` (UPPERCASE labels, blank line between stanzas/
  sections — the same shape `lyricsToText` emits minus the title). `title` ←
  `parsed.title || fileName`, `artist` ← `parsed.subtitle`.
- `localStorage.setItem("csm:lyrics:v1", …)` then **same-tab** nav to
  `${origin}/chord-sheet-maker-pro/?import=lyrics` (mobile-popup-safe); try/catch so a
  failure can't wedge the UI. CSMP reads the key once, clears it, strips the param, and
  opens its Perform Lyrics modal pre-seeded (`consumeLyricsHandoff` in CSMP index.html →
  `PerformanceLyrics.openPerformanceLyrics(lyrics, title, artist)`). Because the body is
  plain UPPERCASE-header text, CSMP's `parseLyrics` re-detects the sections cleanly.
- Engine stays pure — this is sender glue only (no test change; the transpile guard
  covers the JSX). Device smoke-test: strip a chords-over-lyrics sheet → 🎤 → CSMP opens
  the stage view with the words + title.

### Per-voice note transcription — pure-JS ceiling + the ML seam (2026-07-10)

**Pure-JS multi-F0/melody transcription of dense vocal harmony was tried and DOES NOT work —
do not re-derive it.** ~7 approaches (harmonic-salience multi-F0 + iterative subtraction +
temporal tracking + note-grouping; predominant/top-voice melody + octave correction) were
prototyped against a real isolated **3-part** vocal stem. Findings (full write-up in
`docs/ML-NOTES.md`): multi-F0 gives clean triads on *some* sustained frames but often
octave-spread pairs / semitone clusters / fragmentation; melody has no single dominant line
on a **balanced** stack (argmax jumps voices, "highest" catches harmonics an octave up,
octave-snap over-corrects down). **Conclusion:** pure-JS recovers pitch *classes* reliably
(hence chords work) but **not octaves or voice separation** — the pure-JS ceiling is the
chord skeleton (Simple mode). Note-level per-voice transcription needs an ML model.

**The ML path (Spotify `basic-pitch`) — WIRED + SHIPPED 2026-08-22.** `basic-pitch` is a
small note model (not a 166 MB separator), so the iOS/Pages bet was winnable. `engine.tsx`
ships the drop-in decode half (pure, headless-tested): **`notesFromActivations`** (onset/
frame activation matrices → note events, faithful basic-pitch note-creation),
**`polyNotesToScore`** (note stacks → the shared `source:"ml"` score, so chart/exporters/
handoff work for free), and **`transcribeWithNoteModel(pcm, sr, model, opts)`**
(orchestrator over a pluggable model). The UI's **🎼 Voices (ML)** button (Audio mode)
calls it with `window.TTP_NOTE_MODEL` when present, else shows a clear "not configured"
message. The device-only seam is now filled by:
- **Vendored model files** at `models/basic-pitch/` (`model.json` ~175 KB + shard ~740 KB
  = ~915 KB total), redistributed verbatim from `spotify/basic-pitch-ts` under Apache 2.0
  + CC-BY 4.0 (NOTICE alongside). Same-origin → no CORS + Service-Worker-cacheable.
- **`note-model.js`** — browser-only glue (plain ES module, no Babel step). Loads
  `@spotify/basic-pitch` + `@tensorflow/tfjs@3.21.0` from esm.sh **lazily on first Voices
  (ML) tap** (deferred + cached; boot never pays for it), loads the vendored model, and
  publishes `window.TTP_NOTE_MODEL(pcm, sr, opts)` → `{ onsets, frames, frameRate:86.13,
  minMidi:21 }` — the exact contract `notesFromActivations` expects. Init errors clear the
  cache so a retry can actually retry. Linear-resamples the 16 kHz analysis buffer to
  basic-pitch's fixed 22050 (safe: all fundamentals up to C8 = 4186 Hz sit well below the
  16 kHz Nyquist). Wired in `index.html`; shipped by `pages.yml` alongside the app files.
- **Why TF.js, not ONNX**: Spotify already ships the browser-ready wrapper
  (`@spotify/basic-pitch`) with its own TF.js graph model + input harmonic-CQT features —
  so we get the exact blessed preprocessing free, skip re-porting ~200 lines of DSP, and
  hit the same iOS/Pages constraints ONNX would (WASM single-thread, no COOP/COEP). ONNX
  would have been more code we own for no functional win.
- **`npm test` guards** (in addition to the decode tests): the vendored files exist +
  `model.json` is a valid TF.js graph manifest referencing its shard, `note-model.js`
  publishes `window.TTP_NOTE_MODEL` as an async function returning the right shape, load
  is lazy + fail-silent + cleared on rejection, `index.html` wires it, and `pages.yml`
  ships it.
- **Device-only** (as always for this class of seam): first-tap load time on iOS Safari
  (~1.5 MB from esm.sh + ~915 KB same-origin), inference quality on real vocal-harmony
  stems, and iOS memory on very long stems — smoke-test on hardware. If quality
  disappoints, the first thing to try is feeding basic-pitch the ORIGINAL sample rate
  from `onFile()` instead of the pre-16k-downsampled buffer (one-line change in
  `voices()`). See `docs/ML-NOTES.md` for the full write-up.

### Voices (ML) on iPhone — off the GPU, in a worker (2026-12-02)

**Report (iPhone):** "Note transcription failed: Failed to link vertex and fragment shaders." That string is
thrown by TF.js's **WebGL backend** (`webgl_util.linkProgram`), which TF.js picked by default — basic-pitch ran on
the page's GPU, on the main thread. On iOS a lost/starved WebGL context (the page had already run isolation,
A/B clarity and the chord decode) fails every shader link. Not reproducible on a real iPhone GPU here; reproduced in
Chromium by forcing `LINK_STATUS` false.
- `note-model.js` (loader, Cancel + stall watch via `model-job.js`) → `note-worker.js` → `note-model-core.js`.
  **WebKit (iPhone / iPad / Safari) → TF.js CPU backend; elsewhere WebGL, and a failed WebGL run is retried once on
  CPU.** Main thread only when no module Worker can be built. Results cross the worker flat (`flattenRows`).
- **Do not re-derive:** tfjs-backend-wasm 3.21.0 fails on basic-pitch's graph ("Unknown dtype undefined", Fill).
  CPU (pure JS, V8): 30 s of audio in ~42 s — a phone is likely slower, hence the % progress + Cancel.
- `pages.yml` ships + stamps `note-model.js?v=`. Guards: `tests/path-a-smoke.mjs`; real browser
  `tests/bench/note-model-e2e.mjs --online esm.sh` (iPhone UA → CPU worker; forced link failure → CPU retry).
  Device check remaining: the iPhone itself (speed on a full song).

### Voice separation — SATB heuristic on the ML notes (2026-08-22)

> **Superseded as the DEFAULT on 2026-10-11** by the voice-leading split — see
> "Vocal score v2" below. The register heuristic described here is still available as
> `splitVoices(notes, { method: "register" })`.

Basic-pitch's output is polyphonic but **unlabeled** — every simultaneous note lands in
one bucket, so a 3-part vocal-harmony stem reads as chords rather than three lines. The
zero-dep half-fix is the standard choral-analysis heuristic: at each time slice, sort
active notes by pitch DESCENDING and assign top→bottom to voice slots 0..V-1 (voice 0 =
highest / soprano). `engine.tsx` **`splitVoices(notes, { voices })`** does exactly that,
purely, headless-tested, composing with `polyNotesToScore` — filter the output by `voice`
and each subset builds its own score, so every existing exporter (MIDI/MusicXML/ABC/CSMPN/
ChordSlashML/handoff) works per-voice with no new plumbing.

**Voice CROSSINGS are handled** — a sustained note whose rank changes mid-way (a new
higher note enters, pushing the held note into the lower slot) is EMITTED AS TWO RUNS
(same MIDI, adjacent time spans, different `voice`) so each per-voice line stays
monophonic. Notes below the requested voice count are dropped (documented as likely
below-the-bass spurious detections). The algorithm is O(N·B) with N notes / B slice
boundaries and uses a `Map<note→index>` (not `indexOf`) so a 4-minute vocal doesn't hit
an accidental O(N²).

**UI (`AudioImport` in `TabDecoderPro.tsx`, browser-only glue; engine stays pure)** —
under the ML score, a "Split: 1 (all) / 2 / 3 / 4" chip row picks the SATB target, and a
"Voice: 1 (high) / 2 / 3 / 4" picker chooses which line renders. Split is derived from
the raw ML notes (kept in state) via `useMemo`, so switching the count or the displayed
voice is **instant — no re-inference, no re-download**. Voice 1 (single) falls back to
the original polyphonic score. Downloads apply to exactly the displayed voice's score.

**HONEST LIMITS (deliberate, of the legacy method):** (1) sort-by-pitch is register-based, so a genuine
crossing (a bass singer briefly above a tenor line) will swap slots — sung harmony rarely
crosses, so this is fine most of the time, and Edit fixes the rest. (2) The "one voice per
slot per slice" model drops notes above/below the outermost voices as spurious. (3) This
is the pure-DSP ceiling; **true voice-from-voice separation** (three clean audio streams
from a single mono vocal stem) would need a Wave-4 ML separator, same iOS/Pages wall as
the Demucs discussion above.

**`npm test` guards:** held triad → 3 voice notes correctly ordered (v0=high); voices:2
drops the lowest; sequential melody → all in v0; voice crossing splits a held note into
two runs assigned to the right voice at the right time; per-voice `polyNotesToScore`
round-trip preserves `source:"ml"` and voices the right pitch; empty/null/voices:0 safe.

### SATB → standard-notation multi-part score export (2026-08-23)

> **Upgraded 2026-10-11** ("Vocal score v2" below): range-based names + clefs, bracket,
> key-aware spelling, metric note values, rehearsal marks, learning-track MIDI. The
> `<words>` staff label described here is now opt-in (`labelStaves`), and ABC uses
> `%%score [1 2 3]`.

The SATB split above produced per-voice SCORES you could display/export **one at a time**,
but not a single readable **multi-staff vocal arrangement**. This adds that — a combined
`score-partwise` MusicXML (+ multi-voice ABC) with the **lead vocal on the top staff** and
backing voices below, sharing key/meter/barlines. **Purely additive**: the single-part
`scoreToMusicXML` (whose byte-output the whole validated corpus + the round-trip test
depend on) is **untouched**; these are new functions.

- **Engine (pure, headless-tested in `engine.tsx`):**
  - **`voicePartNames(n)`** — canonical labels, lead first: 1 voice → `["Lead Vocal"]`;
    otherwise `Soprano/Lead · Alto · Tenor · Bass` (>4 → `Voice N`).
  - **`_keyFifths(key)`** — circle-of-fifths accidental count for the `<key><fifths>` element
    (minor keys resolve via their relative major: Am→0, Cm→−3).
  - **`_clefForScore(score)`** — bass clef below median G3 (midi 55), else treble.
  - **`splitVoicesToScores(notes, opts)`** — composes the existing `splitVoices` +
    `polyNotesToScore` into `[{ voice, name, clef, score }]` in soprano→bass order. A voice
    slot with no notes is dropped (the honest "no backing detected → lead only"); `voices<=1`
    returns the single polyphonic lead. opts: `{ voices, bpm, beatsPerBar, beatType, useSharp }`.
  - **`scoreToMultipartMusicXML(parts, opts)`** — one `<part>`/staff per voice (parts[0] =
    top = lead). Emits `<divisions>` (≥480 per the task), `<key>` (fifths+mode), per-bar
    `<time>`, `<clef>`, a tempo `<direction>` + `<sound>`, and a `<words>` voice label above
    each staff's first measure. Each voice is monophonic: a bar is an optional leading rest +
    notes on their beats + a whole-measure rest for bars the voice doesn't sing — so **every
    part spans the same measure count and barlines align**. Enharmonic spelling follows the
    key when `useSharp` isn't forced (sharp keys→sharps, flat keys→flats).
  - **`scoreToMultipartABC(parts, opts)`** — the same voices as a `%%score`-grouped
    multi-voice ABC (`V:` per voice, lead first; empty bars → whole-measure rest `Z`).
- **UI (`AudioImport` in `TabDecoderPro.tsx`, browser-only glue):** under the Voices (ML)
  split/voice pickers, a **⬇ Vocal score (MusicXML)** + **⬇ ABC** row exports **ALL** voices
  at once (not just the displayed one) via `splitVoicesToScores` → `scoreToMultipart*`; key
  is `analyzeKey(lead)`, tempo/meter from the panel controls.
- **Sensitivity control (2026-08-23) — the load-bearing knob for backing harmony.** basic-pitch's
  default onset/frame thresholds (0.5/0.3) are tuned for a prominent LEAD; a quiet backing stack
  falls under them, so a 3-part stem comes back with the lower voices STARVED. Measured on the
  real "25 or 6 to 4" iso-vocal: **44/14/1** notes per voice at 0.5/0.3 vs **82/49/16** at
  0.4/0.25 vs **136/125/83** at 0.3/0.2. So `voices()` now runs the model ONCE, caches the raw
  onset/frame matrices on `ref.current.mlRaw`, and a **Sensitivity** chip row (Lead 0.5/0.3 ·
  **Balanced 0.4/0.25 = default** · Full 0.3/0.2) re-derives notes via `notesFromActivations`
  **without re-inference** (`applySens`) — instant. `notesFromActivations` already exposed
  `onsetThresh`/`frameThresh` opts; this just surfaces them. Too low (≈0.25/0.15 → 284 notes)
  starts inventing, so Balanced is the honest default.
- **Notation quantiser (16th grid)** — the on-screen chart's integer `beat`/`durBeats` grid
  is quarter-resolution and can collapse a dense bar's onsets to **zero-length** events (fine
  for the chart, invalid for notation — it produced `<duration>0`/ABC `/48` garbage). So the
  notation exporters DON'T use that grid: `splitVoicesToScores` also carries each voice's raw
  **`beatNotes`** (onsets/durations in beats), and `_voiceNotationMeasures(beatNotes, opts)`
  quantises them onto a **16th grid** (`_NOTE_GRID=4` ticks/quarter), enforces monophony
  (clips to the next onset, drops sub-tick micro-notes/re-articulations), splits notes+rests
  at barlines, and decomposes each span into standard **tied** note-values
  (`_noteValuesFromTicks`, greedy whole→16th incl. dotted) — so **every measure sums exactly**
  (what keeps the MusicXML valid + MuseScore-clean) and a held note renders as tied values
  (`<tie>`+`<tied>` in XML, `-` in ABC). `_scoreToBeatNotes` lets a caller pass `{ score }`
  instead of `{ beatNotes }` (tests). Works in quarter-based ticks so it generalises across
  meters.
- **Tempo/meter control in the Voices (ML) panel (2026-08-23).** BPM was only settable in the
  CHORDS panel, so the vocal-score export was stuck at the default. The Voices (ML) panel now
  has its own **♩=BPM (±1) + meter** control that feeds both the on-screen `mlDisplayScore` and
  the vocal-score export (both already read `bpm`/`bpb`). BPM is a property of the PERFORMANCE,
  not the clip — trimming a stem to a shorter excerpt keeps the same tempo — so the user sets
  the song's real BPM regardless of clip length and the bars/note-values quantise to it.
  Measured on the "25 or 6 to 4" stem: the same audio spans **15 bars at ♩=80 vs 26 at ♩=140**
  with different note-value spellings, so the right BPM is what makes the notation meaningful.
- **Honest limits (documented, not bugs):** there's **no tempo/downbeat detection on the vocal
  path** (vocal stems have weak transients, so beat-tracking is unreliable on them) — bpm/meter
  come from the Voices-panel control (default 120/4/4 per the work order). Even at the correct
  BPM the notation stays somewhat *busy* because onsets aren't snapped to a beat PHASE (no
  downbeat detection — CLAUDE.md documents that pure-DSP downbeat detection doesn't work) and
  singers phrase with rubato; clip starting on a downbeat + ✎ Edit clean up the rest. The voice split is register-based (rare genuine crossings show as
  swaps — Edit fixes them). Cross-bar held notes re-articulate on the split pieces only where
  the greedy decomposition needs it (ties added). Beat/downbeat detection to snap onsets is a
  clean future refinement (the engine already has `detectBeats`/`analyzeAudioChords`).
- **Validated on REAL audio (2026-08-23):** ran end-to-end in Node against the user's own
  isolated vocal stems — decode (ffmpeg for `.m4a`/AAC, `mpg123-decoder` for `.mp3`) →
  `basic-pitch` (vendored local model, TF.js cpu) → `notesFromActivations` →
  `splitVoicesToScores(voices:3)` → `scoreToMultipartMusicXML`. On **"25 or 6 to 4" (3-part iso
  vocals)** at Balanced sensitivity: 87 notes (MIDI 55–86), 3 aligned staves (82/49/16 across
  Soprano/Lead · Alto · Tenor), detected key **A minor** (conf 0.87 — the song's actual key), 23
  measures/part, **0 XML parse errors**, tied 16th-grid note-values, no degenerate durations
  (~seconds for a 45 s clip). A separate 3-part backing-vocal chorus decoded the same way.
  Sample committed at `docs/samples/25or6to4-vocal.musicxml` (+ `.abc`).
- **Sample deliverable:** `docs/samples/vocal_score.musicxml` (+ `.abc`) — lead + two backing
  harmony voices, generated from the engine.
- **`npm test` guards:** part labels + key-fifths math; a 3-part vocal → 3 aligned parts,
  well-formed XML (via `@xmldom/xmldom`), lead-first ordering, key/time/clef/tempo/label +
  real notated pitches present, `divisions=480`; an uneven-length voice stays aligned via a
  whole-measure rest; F-major spells midi 70 as B♭; ABC declares one `V:` per voice; a
  single-line stem yields one `Lead Vocal`/`Soprano/Lead` part.

### Vocal score v2 — rehearsal-ready choral score from separated vocals (2026-10-11)

**The ask:** once a vocal stem is split, export a vocal MusicXML score that ACCURATELY shows
each separated part on its own staff, easy to decipher at rehearsal, so every musician has
correct materials before the gig. Audit of the v1 path found four accuracy defects and a set
of engraving gaps; all fixed, every claim below measured on the real stems in the repo
(basic-pitch run headlessly via `@spotify/basic-pitch` + TF.js-cpu on the vendored model,
app-faithful 16 kHz → 22050 Hz path) and rendered with Verovio / validated with music21.

**1. Voice separation was the real accuracy bug — now voice-leading (`splitVoices` default).**
The register heuristic assigns rank r → voice r per slice, so whenever fewer parts sing than
the split count, every note slides into the TOP voice. On "25 or 6 to 4" (3-part iso vocals)
voice 1 spanned MIDI 55–84 with a mean step of 7.6 semitones and 37 leaps > a fifth — not one
singer. The new method (contig/voice-leading separation, after Chew & Wu 2004 / Kilian & Hoos
2002), pure + headless-tested:
- `_voiceSlices` (constant-active-set slices, sweep not O(N·B) scan) → `_voiceCenters` learns
  each voice's register from the FULL-texture slices (exactly V notes sounding).
- **Phase A, polyphonic slices:** an order-preserving DP (O(k·V)) — voices never cross inside a
  chord, a HELD note keeps its slot (cost 0), otherwise distance to the slot's reference pitch
  (last note, decaying to the learned register over `memorySec` 2 s); switching a held note
  costs `switchCost` 6; when k > V the DP drops the worst misfit (an octave ghost above the
  soprano), not the real bass.
- **Phase B, monophonic runs, assigned WHOLE** (contig linking): a run (one note at a time,
  broken by a chord, a silence > `runGapSec` 1 s or a leap > `runLeap` 9) goes to the ONE slot
  it links to best at the neighbouring chords + register fit. Without this a verse sung solo
  before a 3-part chorus was shredded 14/15/9 across staves; with it the lead keeps the verse.
- **Measured (3 voices):** 25 or 6 to 4 — mean step 7.6/7.3/4.7 → **3.9/3.4/3.8**, leaps >5th
  37/17/2 → **2/4/2**, emitted fragments 139 → 104 (86 source notes). Heart of Rock & Roll —
  voice-1 leaps 46 → 10. 6000 dense notes split + export in ~0.3 s.
- `suggestVoiceCount(notes)` = the largest k sounding together for ≥ 0.5 s AND ≥ 5 % of sung
  time; the UI pre-selects it (25 or 6 → 3, Heart of Rock & Roll → 2).
- **Do not** auto-remove octave "ghosts": measured on both stems, the upper note of an exact
  octave pair is as often the LOUDER one, so amplitude can't tell a model harmonic from a real
  octave doubling. The k > V drop handles the clear cases only.

**2. Parts named + clefed by RANGE** (`VOICE_TYPES`, `classifyVoiceTypes`, `_lineStats`):
S C4–A5 · A F3–D5 · T C3–A4 · Bar A2–F4 · B E2–E4. An order-preserving DP over the lines
(high→low; type never rises; repeats allowed → "Soprano 1/Soprano 2/Alto"). Clef follows the
type: S/A treble, **T treble-8vb** (`<clef-octave-change>-1`, ABC `clef=treble-8`), Bar/B bass.
`splitVoicesToScores(…, { naming })`: `"range"` (default) · `"harmony"` (Lead Vocal moved to the
TOP staff + Harmony / High/Low Harmony — how bands name parts; `leadVoice` picks the line) ·
`"numbered"` · `"satb"` (legacy positional). A stem with one detected line is "Lead Vocal".
`vocalRangeReport(parts, {key})` → span, tessitura (p10–p90), notes below/above the type's range.

**3. Key + spelling were wrong in real use.** The UI passed `useSharp:true`, forcing sharps,
so an F-major chart printed A♯ for B♭. Now:
- `keyFromNotes` — Krumhansl–Kessler on duration-weighted pitch classes (the right model for
  sung LINES; `analyzeKey` reasons about chord function). Compared KK / Albrecht–Shanahan /
  Temperley on the real stems: all three agree (25 or 6 → C major — same signature as A minor,
  the excerpt's pitch content really is C/E/G; Heart → E♭). The UI key picker overrides.
- `_keySpeller(key)` spells by SCALE DEGREE: major ♯1 ♭3 ♯4 ♭6 ♭7 (♯1 not ♭2 — V/ii is far
  commoner than the Neapolitan, so E♭ major's E is E♮ not F♭), minor ♭2 ♮3 ♯4 ♮6 ♮7. Double
  accidentals fall out (G♯ minor → F𝄪), octave computed from the letter (B♯3, C♭4).
- MusicXML now carries explicit `<accidental>` with per-bar carry (tied-over notes not
  re-inflected). **ABC was emitting WRONG PITCHES**: `midiToAbc` ignores `K:` and bar state, so
  under `K:F` a written `B` (meant B♮) is read as B♭. The multipart ABC now writes accidentals
  relative to the key with per-bar carry. (The single-part `scoreToABC` had the same latent
  bug — **fixed 2026-10-13**, see "ABC notation 2.1 compliance" below.)

**4. Metric note values** (`_meterLevels`, `_metricOK`, `_metricValues`): the greedy largest-
value fill hid beats (a dotted quarter on beat 2 crossing beat 3). Values are now chosen
greedily-longest-LEGAL against the meter's beat hierarchy (4/4 `[16,8,4,2,1]`, 6/8
`[12,6,2,1]` …): a value may cross a boundary only if it starts on one at least as strong,
except one-level syncopation (8-q-8, q-h-q); rests get no syncopation and no dots in simple
time. Plus `grid` (2 = 8ths, the UI default "readable"; 4 = 16ths) and `legatoBeats` (UI 0.5 —
basic-pitch releases sung notes early, so without it every syllable is "note + 16th rest";
measured −10…−25 % rests). A note between ½ and 1 grid step is kept at one step.

**5. Choral engraving + rehearsal materials** (`scoreToMultipartMusicXML`): part-group
**bracket with `<group-barline>no`** (vocal convention — room for lyrics), `<part-abbreviation>`,
per-part `<midi-instrument>` (Choir Aahs = GM 53, own channel, spread pan) so notation-app
playback is a rehearsal track, `<identification>` (composer/arranger/software), metronome in
the meter's beat unit (6/8 → eighth; `<sound tempo>` stays quarters), detected sections →
**boxed `<rehearsal>` marks** (top staff only) + a double barline before each, final
`light-heavy` barline, `barsPerSystem` → `<print new-system>` (UI: 4). ABC mirrors it
(`%%score [1 2 3]`, `snm=`, `"^Chorus"`, `||`, `|]`). **`scoreToVocalMidi`** — format-1 SMF,
conductor track (tempo/meter/key-sig/title) + one named Choir-Aahs track per part, timed from
the SAME quantised cells as the notation (ties re-joined); `emphasize` makes a **learning
track** (that part 112 vel / vol 127 / centred, others 64 / 72).

**UI (`AudioImport`, browser-only glue):** a "📄 Vocal score" panel under Voices (ML): Parts
naming chips (+ lead-line picker), Key (auto = KK, + all 24), Rhythm 1/8 · 1/16, Legato, the
per-part range check, and ⬇ Vocal score (MusicXML) · ABC · Rehearsal MIDI · Learning track
(displayed part). Voice-picker chips show the part names. Exports pass the detected
`sections` and `bpm`/meter (6/8 → `beatType 8`).

**Verified:** `npm test` (new block "Vocal score v2" — separation incl. the solo-verse case,
ghost drop, register learning, voice count, voice types/naming/clefs, KK key, spelling table,
metric values for 4/4 + 6/8, grid/legato, bracket/abbr/MIDI-instrument/treble-8vb/rehearsal/
double-bar/final-bar/system breaks/accidental carry/6-8 metronome, ABC key-relative pitches,
range report, SMF format-1 walk). **Real browser:** the actual app booted in headless Chromium
(CDNs routed to local React 18.3.1/Babel — the sandbox blocks unpkg/esm.sh), the real stem
decoded, real cached basic-pitch activations injected as `TTP_NOTE_MODEL`, panel rendered at
430 px, and the three downloads validated with music21 (0 malformed measures). Regenerated
samples: `docs/samples/25or6to4-vocal.{musicxml,abc}` + **`25or6to4-vocal-rehearsal.mid`**
(real stem, ♩=86 from the beat tracker) and `vocal_score.{musicxml,abc}` (synthetic lead + two
harmonies, verse-solo → chorus, rehearsal marks, G major with a ♯4).

**Honest limits (unchanged by design):** no lyrics (syllable alignment is a separate problem);
no downbeat detection on vocals (set ♩= and run 🔎 Detect sections); voices can't cross inside a
chord; a part singing alone far outside its learned register can still land on a neighbour —
✎ Edit fixes it; output quality is bounded by basic-pitch on the stem.

### Song STRUCTURE from audio — sections + an editor (2026-09-10)

"Assign intro / verse / chorus / bridge automatically." Built from **the audio itself**
(`detectSections` in `engine.tsx` — pure, zero-dep, worker-safe), with the standard MIR
pipeline and an editor over the top, because structure is subjective and naming is a
heuristic:

```
beats → beat-synchronous features → time-lag embedding → SSM → Foote novelty →
boundaries → repetition clustering → pop-template naming
```

- **Beat-synchronous**, reusing `detectBeats`/`beatSegments` (HPSS chroma, drums suppressed)
  — and the panel passes the beat grid the chord decode already found, so the beat is never
  tracked twice.
- **Chroma AND timbre.** A verse and its chorus very often share the chord loop (all of
  *Can't You See* is D · C · G), so chroma alone cannot separate them; what changes is the
  ARRANGEMENT. `_bandFeatures` adds 8 log-spaced spectral bands, **L2-normalised per beat**
  so it describes brightness/density and not loudness (loudness rides separately as the beat
  energy, and is what the naming step uses to find the hook). Blend `timbreWeight 0.35`.
- **Time-lag embedding** (`embed` = 8 beats, **centred**): a section is a repeated
  *progression*, not a repeated instant. A forward-only stack — the first thing tried —
  shifts every boundary half a phrase early; centring fixed it.
- **Foote checkerboard novelty** with a Gaussian taper. Two details that were each a bug:
  (1) the kernel must be **no wider than the shortest section** accepted, or it straddles
  two boundaries and smears both away; (2) at the edges the kernel is truncated, producing a
  huge artificial spike — left in the mean/σ it **crushed every real boundary below the
  threshold** (measured: real boundaries at z≈0.5 against an edge spike of z≈6.7). The
  statistics are now computed over the interior only and the edges are zeroed.
- **Peak-picking is two-stage**: a local-max test over a *short* window (a boundary is a
  narrow spike), then **greedy strongest-first** selection enforcing the minimum section
  length. Testing "is it the max over ±minSection" instead makes two real boundaries one
  section apart annihilate each other — which is the entire grid of an 8-bars-per-part song.
- **Repetition clustering** on the unembedded segment means, with an **adaptive** cosine cut
  (`median + 0.5·(p95 − median)` of all pairwise similarities) rather than a magic constant:
  how much more alike two instances of the same part are than a typical pair is
  material-dependent.
- **`nameSections`** (pure, separately tested) applies the pop template: a short
  non-recurring opener → **Intro**; the most-repeated recurring part, tie-broken by
  normalised energy → **Chorus**; the next → **Verse**; a one-off in the late half →
  **Bridge**; a short closer → **Outro**; any other one-off → **Instrumental**. Repeats are
  numbered (`Verse 1`, `Verse 2`).
- **`SECTION_SENSITIVITY`** (`coarse`/`balanced`/`fine` → minSectionSec 20/14/8, novelty z
  0.8/0.5/0.3) is shared by engine and UI so the chips and the defaults cannot disagree.
  Measured on the real 4-minute Peg stem: fine → **18 parts** (unusable), balanced → **7**,
  coarse → **5**. `balanced` is the default, and this is a **user** control on purpose.
- **`applySectionsToScore(score, sections, {bpm, beatsPerBar})`** stamps the labels onto
  `bar.section` — the SAME field the Guitar Pro / MusicXML importers fill — so CSMPN
  (`- Chorus`), ChordSlashML (`[Chorus]`) and the Pro handoff carry the structure with
  **zero new plumbing**. Time→bar uses the score's own grid (`b · beatsPerBar · 60/bpm`),
  the grid `audioEventsToScore` already quantised onto, so it is exact, never mutates the
  input, and never puts two labels on one bar (a collision is pushed to the next bar).
- **`scoreToMusicXML` now WRITES `<rehearsal>`** for `bar.section` — `parseMusicXML` already
  read it, so the structure now round-trips (import ↔ export), and MuseScore/Guitar Pro draw
  the boxed "Chorus" above the staff.

**UI — `SectionEditor` (in `TabDecoderPro.tsx`, pure presentational; the controller lives in
`AudioImport`).** `🔎 Detect sections` + the Fewer/Balanced/More chips; one row per section
with **▶ seek** (tapping a row starts the stem AT that second — verifying a boundary is one
tap, not a scrub; `play(offset)` re-starts the BufferSource at the offset and rebases the
clock), an editable name + a preset `▾` (Intro/Verse/Pre-Chorus/Chorus/Bridge/Instrumental/
Solo/Breakdown/Outro), the **bar range** on the chart's own grid, `◀`/`▶|` to nudge the
boundary a bar, `⤒` to merge into the section above, and the repetition letter. `＋ Add at
m:ss` inserts a section at the playhead — which is also **how you enter a structure you
looked up elsewhere**. Every edit runs through one normaliser that re-sorts, makes
boundaries contiguous and clamps to the clip, so no edit can leave a gap or an overlap. The
row containing the playhead highlights, so the list doubles as a map during playback. Runs
**off-thread** (`detectSectionsOffThread`, main-thread fallback — correctness never depends
on the worker).

**HONEST LIMITS (documented, not bugs):**
- Boundaries land on **beats, not downbeats** — pure-DSP downbeat detection does not work
  (measured and written up above), so a boundary can sit a beat or two off. Nudge it.
- The **names are a template**, not song knowledge. A tune that breaks the pop form gets
  labelled oddly. That is what the editor is for.
- On an **isolated stem you get the STEM's structure** — where that instrument plays. The
  Peg vocals-only stem is silent through the sax solo, so its "sections" are the vocal's
  sections, not the song's. Full mixes give song structure.
- **Validated on:** synthesized audio with a known A-B-A-B-C-B form (every detected boundary
  within 1.5 s of a real one — no invented sections — the once-only bridge in its own
  repetition group, repeats clustered together) and the two real stems in the repo (Peg
  4:00 → 7 parts in 3.6 s; a 45 s backing-vocal clip → 4). Section detection on a full
  commercial mix with published structure is the device-side check that remains.

**Why NOT an online structure database** (the alternative the request raised). It was
considered and rejected on evidence, not taste: the app is **zero-server, client-side, on
GitHub Pages**, so any lookup must be CORS-open and unauthenticated from the browser.
MusicBrainz carries no section timings; AcousticBrainz is retired; SALAMI/Isophonics are
research *datasets*, not lookup APIs; and the one commercial API that does return section
boundaries (Spotify's `audio-analysis`) needs an OAuth client **secret** — which cannot be
shipped in a client-side app without leaking it — and was restricted for new applications in
late 2024. It would also add a network dependency and a song-identification step (the input
here is often an untitled stem) to a feature that must work offline on an iPhone. The honest
bridge is the editor: look the structure up wherever you like, then `＋ Add at m:ss` and
type the names — under a minute for a whole song, and it round-trips into every export.

### Song structure from LYRICS — `sectionsWithLyrics` (2026-12-06)

The audio detector above can't name a verse vs a chorus when both use the same chord loop, and its names
are a template guess. Timed lyrics settle exactly that. Engine block "SONG STRUCTURE FROM LYRICS" (pure,
worker-safe); `detectSections(…, { lyrics })` calls it last. Input = any LyricMap (`alignLyrics` from a
pasted sheet, `linkedLyricMap` from a linked score; later a speech model).
- **`lyricStructure`**: lines → pairwise matches (word Dice ≥ `lineSim` 0.5, or one line containing the
  other — a transcription that ran two lines together; one-word lines only when identical) → runs of
  ≥ 2 matching lines that recur (one garbled line forgiven inside a run; **a run never crosses a break**) →
  blocks (cut at breaks = silence > 4 s, a late line, a stanza / blank line, or a new written section
  name) → families. A long single line coming back ≥ 3 times is a refrain, **unless it already sits in a
  run** (an A B A C chorus must not be cut at the A). A lone line between a break and a chorus joins it
  (`joinStray`, default on). Families that only ever appear as an adjacent pair are one unit (a chorus
  whose lines recur as sub-blocks); two complete choruses back to back stay two.
- **`sectionsWithLyrics(audio, map, opts)`**: lyric block starts move the nearest audio boundary (or add
  one, ≥ 0.45 × minSection from the others), snapped to the nearest beat; the end of singing before a
  ≥ 6 s instrumental becomes a boundary; audio-only boundaries inside a sung block go (except inside an
  unrepeated block > 45 s — the lyrics found no structure there). Names: the repeated family filling the
  most time = **Chorus**; another repeated family that precedes it = Pre-Chorus (follows = Post-Chorus,
  else Refrain); unrepeated singing = **Verse**, except the one-off after the first chorus that doesn't
  SOUND like the verses = **Bridge** (cosine of its mean per-beat features to the pre-chorus verses' <
  `bridgeSim` 0.96 and ≥ 8 s; detectSections now returns `beatFeatures` for this; without them the old
  audio-letter rule); unsung = Intro / Instrumental / Outro, neighbouring intros/outros joined, a tail >
  45 s = Instrumental. A sheet that names its sections (≥ 60 % of lines) is used as written, neighbours
  under one name joined only within one stanza. Fewer than 4 lines → the audio result, unchanged.
- **UI** (`AudioImport` + `SectionEditor`): 🔎 Detect sections passes the linked score's lyrics, else the
  lyric sheet aligned in this chart's Lyrics view (`_lyrKey(title, "lyricmap")`; a sheet spread over the
  bars without a recording, source "grid", has no timing evidence and is not used). A "Use lyrics" switch
  and a line saying what named the sections.
- **Measured** (`bench/lyricsections.mjs`; boundary F ±3 s / role accuracy / verse-chorus accuracy; tuned on
  dev seeds 0–23 only; chance 14.3 role, majority (Chorus) 44.0):

  | | synthetic test (frozen) | real 3 songs (frozen) | real (seen, after the fixes below) |
  |---|---|---|---|
  | audio only (shipped) | 27.3 / 50.0 / 56.3 | 9.0 / 20.2 / 30.1 | 9.0 / 20.2 / 30.1 |
  | + plain lyrics | **97.7 / 98.7 / 98.8** | 49.5 / 67.3 / 72.9 | 59.3 / 67.7 / 69.8 |
  | + speech-model-like text | 78.1 / 92.7 / 93.8 | 36.9 / 62.4 / 70.1 | 41.8 / 73.7 / 70.1 |
  | + labelled sheet | 97.7 / 99.2 / 99.6 | 49.5 / 82.4 / 95.5 | 74.2 / 84.5 / 95.5 |

  Synthetic test after those fixes (seen): 97.7 / 98.7 / 98.8 · 77.9 / 92.7 / 93.8 · 97.7 / 99.2 / 99.6.
  Real = Heart-Shaped Box, Black Cow, Hotel California rendered from their GP files (synthetic audio, so
  the audio-only row is pessimistic and every row optimistic; 3 songs). The fixes after the frozen real
  read: one Intro / Outro instead of "Outro 1…7", always-adjacent sub-block families = one chorus, long
  unrepeated blocks keep audio boundaries, bridge ≥ 8 s, same-name merge within a stanza.
- **Do not re-derive:** `lineSim` 0.4 scored +2 role on garbled text but real lyrics share common words
  ("the", "I", "you") the bench's invented words don't — kept 0.5. Moving a garbled EDGE line into its
  chorus (`edgeJoin`) cost 2.2 boundary points on dev for +0.2 role — opt-in only. Pruning audio
  boundaries only inside repeated blocks lost 3 boundary points.
- **Limits:** Black Cow's chorus still splits (its sub-blocks don't always come together); a speech
  model's text that finds no repeats leaves the audio's naming in place; on a full mix the lyric
  ALIGNMENT can start line 1 during the intro (voice activity hears the band), so the Intro is lost —
  a separated vocal stem fixes that. Tests: `tests/lyric-sections.mjs` (in `npm test`, mutation-checked:
  break guard, refrain-in-run guard, bridge threshold); browser: `bench/lyricsections-e2e.mjs` 7/7.

### Whisper (speech recognition) for song structure — measured, NOT shipped (2026-12-06)

Full write-up: `docs/WHISPER-BENCH.md`; bench `tests/bench/whisper/` (transformers.js, not in `npm test`). Do not re-derive:
- small q8 reads sung lyrics well (~249 MB, 1.6 GB peak); base q8 recognisable (~77 MB, ~1 GB); **tiny q8 is unusable**
  (loops / "[Music]"). transformers.js 3.8.1 returns EMPTY output for `.en` models with timestamps — multilingual only.
- **Timing is the problem**: segments are whole seconds holding 2–6 lines; WORD timestamps are worse (30 s off on Heart of
  Rock & Roll). Splitting segments / snapping to sung onsets made sections worse.
- Sections on 2 hand-annotated songs: inconsistent (small: Heart 60 → 78 % roles, Peg 73 → 64 %). Perfect text on Peg
  (placeholder lines): timed by `alignLyrics` boundary F 30–35; **lines spread evenly inside the annotated sections 75**
  (audio only 14) — synthetic times, not an upper bound (no line-level truth exists) — so the lever looks like LINE TIMING
  (`alignLyrics` spread Peg's verse lines into the chorus), not the text source.
- Promising, untested: Whisper as forced alignment for a PASTED sheet (needs real lyric sheets as truth — not in the repo).

### Lyric line timing — `alignLyrics` as a segmentation of the sung phrases (2026-12-06)

The Whisper bench showed line timing, not the text source, limits lyric-aware sections (`alignLyrics` spread Peg's verse
lines into the chorus). Bench: `tests/bench/lyricalign.mjs` — truth = every line's first syllable in the 5 Guitar Pro lyric
files + the Bach chorales, a voice rendered from those notes on a ±5 % drifting tempo, a breath before 85 % of lines and
inside 8 % of long notes; conditions clean / bleed (strums at −16 dB through the gaps) / backing (a harmony + "ooh"s on
repeated lines). Split song-disjoint: GP dev = Hotel California, Schism; GP test = Heart Shaped Box, Black Cow, Power of
Love; chorales even/odd (24 each). `--engine <file>` runs another engine as the previous row.
- **Three causes, three fixes:** (1) `voicedPhrases` bridged gaps < 0.25 s, so most breaths between lines vanished →
  0.12 s; (2) a stem that sings nearly all the time read its own singing as the noise floor → no phrases → the threshold
  is now at most the loudest − 15 dB; (3) the aligner: `_lineSegmentDP` — lines = a monotonic segmentation of the phrases
  (starts on phrase starts or 0.5 s points inside long phrases), costs: sung time vs syllables × rate (log ratio, σ 0.45,
  quadratic then linear — never capped, or the last line swallows the song), silences inside a line (0.03/s, +2.5 over
  4 s), unclaimed singing (0.35/s), a start inside a phrase (1.1), a stanza's first line without a gap before it; rate
  re-estimated ≤ 3 times within 1.5× of sung time ÷ syllables. A line holds ≤ 25 s of SUNG time — first written as 30 s
  of clock time, which made Peg's 35 s solo uncrossable and every line landed after it. `opts.method: "proportional"` =
  the old reading; `opts.alignParams` overrides the costs.
- **Held-out test, read once** (previous = main's engine; lines starting within 1 s of the truth, mean per song):

  | | GP songs clean | GP songs backing | GP songs bleed | chorales clean | chorales bleed |
  |---|---|---|---|---|---|
  | lines spread by syllables over the sung span | 6.3 | 6.3 | 10.2 | 56.2 | 57.8 |
  | previous (main) | 34.4 | 20.2 | **13.5** | 53.5 | 51.4 |
  | **new** | **50.9** | **36.5** | 10.1 | **78.9** | **75.4** |

  Median error GP clean 2.49 → 1.51 s, chorales 2.15 → 0.65 s. Right stanza: GP clean 81.7 → 83.9 %, GP bleed
  **62.9 → 54.0 %** (worse). Dev (tuned on): GP clean 34.5 → 76.6, chorales 46.7 → 77.4. Synthetic voice: deltas are the read.
- **Peg (real vocal stem, section-level truth; seen — used to debug):** lyric-aware sections from perfect placeholder text
  boundary F 30 → **63**, roles 69 → 79 % (audio only 14 · 73 %; lines spread inside the annotated sections 75).
- **Do not re-derive:** σ 0.3 won the chorale-heavy dev mean (+6) but broke Schism (clean 0.73 → 15 s median) — real
  pop lines vary in pace. A lower voice threshold (loudest − 14…20 dB) fixed the synthetic bleed but cost Peg 63 → 35–48
  boundary F; the real stem wins.
- **Bleed fix (2026-12-06, same day):** under leakage every strum in an instrumental passage was a "phrase", so lines
  landed in intros and solos. `voicedPhrases` now drops a phrase shorter than `decayMaxSec` 1 s whose level falls faster
  than `decaySlope` −25 dB/s (least squares over its frames; `decaySlope: null` = off). Measured: every leaked strum on
  the bench falls 27–77 dB/s; real vocal phrases (Peg, Heart of Rock & Roll, the 3-part backing stem) 0–20 dB/s. Test
  (second read of this split; tuned on dev + Peg only), lines within 1 s: GP songs bleed **10.1 → 45.5 %**, right stanza
  54.0 → 94.7 %, median 10.9 → 1.3 s; chorales bleed 75.4 → 74.3 % (≤ 2 s 87.8 → 80.9 — the cost); clean and backing
  identical. Dev GP bleed 30.3 → 60.9 %. Peg (seen) unchanged at 63 · 79 %. No extra run time.
  **Do not re-derive:** a pitch-clarity check (a voice is one clear pitch, a strum a chord) won dev (+27) but real
  vocals read unclear (reverb, harmony: Peg's chorus phrases 6–20 % clear frames) — Peg 63 → 25. Splitting a phrase at a
  ≥ 6–12 dB level dip (breaths under leakage) cost Peg 63 → 33–35. Remaining limit: breaths merged under loud bleed.
- Guard: `tests/workbench.mjs` "alignLyrics puts each line on its phrase across a long solo" (fails on the old reading).

## Lead sheet — any score → one melody + chords (2026-11-09)

`leadSheetFromMusicXML(xml, opts)` (engine block "LEAD SHEET", pure) reduces a full score to the
"lite stage sheet": ONE monophonic melody + chord symbols. Built from the owner's OMR proposal
(`docs/OMR-PLAN.md`) — OMR will emit MusicXML and this is what a fake book wants from it — but
it pays off today for MusicXML / Muscriptor imports. UI wiring is not done yet.
- **Melody part:** a part named like a voice / lead / melody wins, else the pitched non-drum
  part with the most single-note onsets in the highest register (`pickMelodyPart`);
  `opts.melodyPart` overrides. Only staff 1 is read (a piano's right hand), all its voices.
- **Melody line (`_leadSkyline`):** the highest note starting at each onset, unless a higher
  melody note is still held (a held melody over a moving inner voice — the proposal's
  per-measure voice pick broke this and jumped voices at bar lines). Ties joined across bar
  lines, grace notes / rests / slash heads ignored, onsets from the real `<backup>`/`<forward>`
  walk. Split at bar lines into tied pieces.
- **Chords:** written `<harmony>` from ANY part, keeping the file's own spelling (G#, not the
  family Ab) and `<kind text>` (6/9, 7sus4 …); else from the notes — instruments over voices
  (Harmony rule), but a **choir** (a part named soprano/alto/tenor/baritone/choir) reads every
  voice incl. "Bass" and the melody. Names in a vocabulary (default **Pro**), spelled for the
  key (`spellKey`). Rate `chordsPerBar` "auto": one chord per bar when it fits (Jaccard ≥ 0.75),
  else halves, else beats — and a big chord that only fits by absorbing a change (Gm9 = Gm then
  Bb) loses to two simpler halves. 1 / 2 / 4 fix the rate.
- **Exports:** `leadSheetToMusicXML` (one part; 16th grid via `_voiceNotationMeasures` per bar,
  so meter changes work; harmony at its beat with `<offset>`, `<degree>` for 7sus4 / 6/9 / add9 /
  7♭9 / 7♯9; key signature, rehearsal marks, repeats, endings) and `leadSheetToChordScore`
  (→ CSMPN / CSML / handoff). HONEST LIMIT: 32nds / tuplets are rounded to 16ths; `lead.offGrid`
  counts them. `_parseSym` only knows the family table — key-spelled names (G#, D#) must be
  parsed with `_PC_ANY` (`_leadHarmonyXML` does).

## Synth voice — ▶ Play and 🎧 Check by ear (2026-12-01)

Both players used a triangle oscillator. Rendered offline (Chromium OfflineAudioContext, Blue Sky rhythm
part, 16 bars): RMS −25 dBFS, peak −14 dBFS, 70 % of the energy below 300 Hz — ≈ −37 dBFS through a
phone-speaker model (4th-order high-pass at 400 Hz). Now one shared voice in the engine (browser-only
glue next to `playScore`): `synthVoice` = sawtooth → low-pass that closes after the attack (pluck),
`synthVoiceGain(n)` = 0.3/√n, `synthBus` = DynamicsCompressor peak catcher. **The pitches are the score's
own and are never moved** (Check by ear compares them with the recording); only timbre and level changed.
After: RMS −17.8 dBFS, peak −1.8 dBFS, energy above 300 Hz 30 → 55 %, +14.7 dB through the phone model.
`npm test` guards: no triangle voice left, both players use the shared voice. Device check remaining:
an iPhone speaker. (CSMP's ▶ Play was rebuilt the same day — lookahead scheduling, bass line, pulse; see
its CLAUDE.md.)
