import React, { useEffect, useMemo, useRef, useState, useContext, createContext } from "react";

/* ============================================================================
 *  TAB DECODER · TabTranslator Pro  —  functional prototype  (v0.2)
 *  Single-file React component. Pure-JS recognition engine, zero build step.
 *
 *  Three input modes (one shared recognition engine):
 *   • MANUAL  — paste / pick an ASCII tab slice, analyse one chord block.
 *   • PDF CHART (Path A) — upload a *digital* (alphaTab-rendered) tab PDF; the
 *     parser reconstructs string/column geometry from text positions, runs every
 *     chord column through the SAME engine, and renders a lead-sheet / grid chart
 *     (consecutive identical symbols inside a bar are collapsed). 4/4 + standard
 *     tuning are ASSUMED — the PDF text layer carries no meter/tuning we can read.
 *   • MUSICXML / GP (Path C/D) — upload a MusicXML score or a Guitar Pro 7/8
 *     `.gp` file; meter, tuning and rhythm are read *exactly* from the file (no
 *     geometry guessing), only chord *symbols* are inferred via the same engine.
 *     Guitar Pro 3/4/5/6/7/8 AND Power Tab (.ptb) all import natively in-browser
 *     with zero new deps (`.gp` ZIP+XML, `.gpx` BCFZ filesystem, `.gp3/4/5` and
 *     `.ptb` binary). See Paths C–G below.
 *
 *  Both chart modes share one ChartPanel: lead-sheet / grid views, inline chord
 *  re-labelling (overrides), whole-chart transpose, and ChordPro / ABC export
 *  (ABC emits real playable notes + chord symbols).
 *
 *  Path A is for PDFs whose fret numbers are real text (e.g. anything exported
 *  from chord-sheet-maker-pro / alphaTab). Scanned/photographed tab (raster) is
 *  Path B — out of scope here, needs an OMR/Vision pipeline.
 *
 *  ENGINE INVARIANT: every chord-quality bitmask is DERIVED from an interval
 *  array via makeMask(). Do NOT hardcode binary literals — the source spec's
 *  literals disagreed with their own interval comments (it labelled
 *  0b000010010101 as 0,4,7,10 but that value is actually {0,2,4,7}). Deriving
 *  from intervals is the single source of truth and is verified by unit cases.
 * ==========================================================================*/

/* The recognition engine lives in ./engine.tsx (pure module). The in-browser
 * loader (index.html) transpiles it and rewrites this specifier to a Blob URL;
 * the headless tests import the same file. Import only the names this file uses. */
import {
  CHORD_VOCABULARIES,
  respellScore,
  toBinary12,
  TUNINGS,
  NOTE_SHARP,
  NOTE_FLAT,
  INTERVAL_LABELS,
  PRESETS,
  parseTab,
  fretToMidi,
  normalise,
  recognise,
  arbitrateChord,
  symbolOf,
  buildChart,
  buildScore,
  simplifyScore,
  isMelodicScore,
  parseMusicXML,
  parseGPIF,
  parseGP345,
  parseGPX,
  parsePowerTab,
  parseGuitarProOrXML,
  analyzeKey,
  chartKeyCandidates,
  KEY_CHOICES,
  parseKeyName,
  detectSections,
  applySectionsToScore,
  SECTION_SENSITIVITY,
  romanFor,
  keyName,
  scoreToABC,
  scoreToChordPro,
  scoreToCSMPN,
  scoreToCSML,
  describeScore,
  scoreToMusicPrompt,
  parseLyrics,
  chordTextToScore,
  scoreToMusicXML,
  transposeScore,
  fingerScore,
  GUITAR_TUNINGS,
  guitarTuning,
  scoreToAlphaTex,
  EDIT_HANDOFF_KEY, buildEditEnvelope, hubChart, hubForFile, hubTieAfterPick,
  alphaTexFromBytes,
  arrangeScore,
  scoreToMidi,
  scoreEventTimes,
  playScore,
  openPlaybackContext,
  claimPlaybackSession,
  midiToNoteName,
  TUNER_PRESETS,
  TUNER_DEFAULT,
  tunerPreset,
  tunerReading,
  staffLayout,
  detectPitch,
  transcribeMonophonic,
  pcmToChroma,
  extractCenter,
  harmonicClarity,
  notesFromActivations,
  splitVoices,
  splitVoicesToScores,
  scoreToMultipartMusicXML,
  scoreToMultipartABC,
  ABC_MIME,
  suggestVoiceCount,
  keyFromNotes,
  vocalRangeReport,
  scoreToVocalMidi,
  polyNotesToScore,
  transcribeChords,
  analyzeAudioChords,
  resampleTo,
  foldToStereo,
  audioEventsToScore,
  commitChordChoices,
  correctionsFromCommit,
  correctionsFromRemoval,
  correctionPatterns,
  appendCorrections,
  sameCorrectionTargets,
  autoResolveChords,
  reopenAutoChords,
  removeChordEvents,
  mergeShortChords,
  guitarTabSource,
  stemRoleFromName,
  STEM_ROLE_NAMES,
  chartsFromStems,
  drumPattern,
  drumHitsToMidi,
  encodeWav16,
  progressEta,
  alignPcmToScore,
  chordVoicings,
  voicingToSVGuitar,
  chordSubstitutions,
  HARMONY_PART,
  analyzeAudioWithScore,
  linkedChartScore,
  sheetChordsOnLink,
  snapSectionsToChanges,
  applySectionOverrides,
  scoreInformedTab,
  scorePartRole,
  compareStemsToScore,
  scoreLyricSyllables,
  lyricMapFromSyllables,
  scoreQToSec,
  linkedLyricMap,
  lyricMapToText,
  lyricPassOrder,
  parseMidiFile,
  spellScoreForKey,
  keyNameForKey,
  insertChordOverrides,
  diatonicChords,
  audioBeatTimeline,
  estimateOnsetDelay,
  quantizeStepFor,
  timelineBarAt,
  timelineNudge,
  timelineSecondsAt,
  scoreRecordingTimes,
  timelineBeatsAt,
  partsZip,
  EDIT_PPQ,
  EDIT_SNAPS,
  scoreNoteList,
  snapTicks,
  isScoreEdit,
  editPush,
  editUndo,
  editRedo,
  editCanUndo,
  editCanRedo,
  applyScoreEdits,
  describeScoreEdit,
  noteRollSpectrogram,
  timeStretchChannels,
  loopRegion,
  clickTimes,
  renderClicks,
  clickTrackWav,
  renderScorePcm,
  createLiveChordTracker,
  practiceTargets,
  transposeSymbol,
  alignLyrics,
  lyricLines,
  nudgeLyricLine,
  lyricLineAt,
  lyricsToLRC,
  scoreToLyricsSheet,
  scoreToChordProWithLyrics,
  lyricSheetRows,
  INSTRUMENTS,
  INSTRUMENT_ORDER,
  voicingsForInstrument,
  ARRANGEMENT_LEVELS,
  arrangementLevels,
  drumHitsToMusicXML,
  drumHitsToAsciiTab,
  transcribeDrumEvents,
  drumLikeness,
  drumKitToMidi,
  pianoScoreFromNotes,
  scoreToPianoMusicXML,
  isProjectRecord,
  makeProjectRecord,
  searchProjects,
  projectTags,
  createSetlist,
  setlistAdd,
  setlistRemove,
  setlistMove,
  setlistUpdateItem,
  setlistPrune,
  exportProjectBundle,
  importProjectBundle,
  detectGuitarTechniques,
  detectTuningAndCapo,
  nashvilleFor,
  scoreToGridSVG,
  chordChartWithOverrides, chordPageScore,
  pdfPageVectors,
  pdfChordPages,
  chordFromWritten, chordReaderAuto, scanCorrectionsUpdate, scanCorrectionsFor,
  ocrReviewItems,
  readChord,
  sectionKind,
  waveformPeaks,
  sniffFile,
  classifyPdfText,
  synthVoice,
  synthVoiceGain,
  synthBus,
} from "./engine.tsx";
import { createSessionStore } from "./session-store.js";

/* Type (redesign step 3, 2026-11-27): body text is the SYSTEM UI font — no download, the platform's own legibility and
 * Dynamic Type metrics. Space Mono stays for chord symbols and the logo (CHORD_FONT); pasted tab / lyrics text and
 * export previews keep a system monospace (MONO_FONT) because their columns must line up. IBM Plex Mono is no longer
 * requested by index.html. */
const UI_FONT = "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif";
const MONO_FONT = "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace";
const CHORD_FONT = "'Space Mono', ui-monospace, monospace";
/* Type scale (UX review #11, 2026-11-27): six steps, nothing on screen below 12 px. TYPE.xs is the floor for labels,
 * hints and chips; the print sheet keeps its own smaller paper sizes. Use these for new text instead of raw numbers. */
const TYPE = { xs: 12, sm: 13, md: 15, lg: 18, xl: 24 };
/* Print (R1 fix, 2026-11-27): paper must not use system-ui. Where system-ui is an OpenType-CFF font (Inter, Cantarell …)
 * Chromium embeds it in the PDF as a Type 3 font, glyph by glyph, so a saved PDF's text reads "bl u e - s k y" and can't
 * be searched or copied. PRINT_FONT names TrueType sans faces first (Helvetica on Apple, Arial on Windows, its metric twin
 * Liberation Sans on Linux; Linux fontconfig may alias other names, e.g. 'Helvetica Neue' or 'Roboto', to a CFF font). No UI font has ♩, so the tempo
 * note gets its own stack of fonts that do (PRINT_NOTE_FONT). On paper every inline system-ui text (styles and SVG
 * attributes, see the print CSS) takes PRINT_FONT; monospace / Space Mono text is left as it is. */
const PRINT_FONT = "Helvetica, Arial, 'Liberation Sans', 'DejaVu Sans', sans-serif";
const PRINT_NOTE_FONT = "'Apple Symbols', 'Segoe UI Symbol', 'Noto Music', 'Noto Sans Symbols2', 'DejaVu Sans', FreeSerif, serif";

/* Navigation (redesign step 4, 2026-11-27): four destinations replace the nine equal mode tabs — Open (the ways in),
 * Chart (the panel of what is open), Listen (the microphone tools) and Library. `mode` still names the panel that
 * renders, so every panel, loader and restore path is unchanged; Open / Listen / Library are views over it.
 * Phone and tablet (< 1024 px window): a bottom bar. Wide (≥ 1024 px, iPad landscape): a left rail, and the chord
 * sheet becomes a right-hand inspector. */
const WORK_MODES = ["manual", "pdf", "scan", "xml", "audio", "lyrics"];
const LISTEN_MODES = ["live", "tuner"];
const WAY_ICON = { xml: "chart", audio: "listen", pdf: "page", scan: "search", manual: "write", lyrics: "mic" };
const WAYS_IN = [
  ["xml", "MusicXML / GP", "Guitar Pro, MusicXML, MIDI, Power Tab, AlphaTex or a Muscriptor zip — the exact notes, parts and timing."],
  ["audio", "Audio", "A recording or a stem (MP3, M4A, WAV, video) — chords, notes, drums, tab and stems."],
  ["pdf", "PDF Chart", "A tab PDF from Guitar Pro, alphaTab or Chord Sheet Maker Pro — chords read from the fret numbers."],
  ["scan", "Scan", "A lead sheet as a photo, a scan or a PDF — reads the printed chord symbols."],
  ["manual", "Manual", "Paste ASCII tab and read it one chord at a time."],
  ["lyrics", "Lyrics", "Strip the chords from a chords-over-lyrics sheet, or capture sung lyrics."],
];
const LISTEN_TOOLS = [["live", "Live chords", "Names the chords you play into the microphone."], ["tuner", "Tuner", "Tunes each string; stretch, equal and Z temperaments."]];
const DESTINATIONS = [["open", "Open"], ["chart", "Chart"], ["listen", "Listen"], ["library", "Library"]];
/* The family's stroke icons (docs/FAMILY-DESIGN.md §2): 24 px box, 2 px stroke, round caps. Path data = PATHS in Pro's icons.js, copied
 * verbatim; change both. No emoji in the UI: they look different on every platform (tests/ui-polish.mjs fails on one). */
const ICON_PATHS = {
  open: "M4 7h6l2 2h8v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z",
  chart: "M4 5h16M4 12h16M4 19h16M9 5v14M15 5v14",
  listen: "M3 14v-2a9 9 0 0 1 18 0v2M3 14a2 2 0 0 1 2-2h1v7H5a2 2 0 0 1-2-2zM21 14a2 2 0 0 0-2-2h-1v7h1a2 2 0 0 0 2-2z",
  perform: "M8 18V6l11-2v12M8 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM19 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  library: "M5 4h4v16H5zM11 4h4v16h-4zM17 5l3 1-3 14-3-1z",
  share: "M12 15V3M7 8l5-5 5 5M5 13v7h14v-7",
  settings: "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M18 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM12 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM20 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0z",
  play: "M7 4.5v15l12-7.5z",
  loop: "M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3",
  close: "M6 6l12 12M18 6 6 18",
  write: "M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3",
  stop: "M6 6h12v12H6z",
  pause: "M7 5h3v14H7zM14 5h3v14h-3z",
  undo: "M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3",
  redo: "M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3",
  left: "M15 6l-6 6 6 6",
  right: "M9 6l6 6-6 6",
  print: "M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z",
  mic: "M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3",
  download: "M12 3v12M7 10l5 5 5-5M5 21h14",
  upload: "M12 15V3M7 8l5-5 5 5M5 21h14",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6",
  reset: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5",
  drums: "M4 11c0-2 3.6-3 8-3s8 1 8 3-3.6 3-8 3-8-1-8-3zM4 11v6c0 2 3.6 3 8 3s8-1 8-3v-6M11 8L4 3M13 8l7-5",
  guitar: "M20 4l-7 7M18 2l4 4M13 11c-1.5-1.5-4-1.4-5 .2-.6 1-1.3 1.3-2.4 1.5-3.1.5-3.7 4.200-1.4 6.6s6.1 1.7 6.6-1.4c.2-1.1.5-1.800 1.5-2.4 1.6-1 1.7-3.5.7-4.5zM8.5 15.5h.01",
  split: "M4 12h5l4-7h7M9 12l4 7h7M17 2l3 3-3 3M17 16l3 3-3 3",
  phone: "M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM11 18h2",
  bolt: "M13 2L5 14h6l-1 8 8-12h-6z",
  link: "M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  target: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM12 12h.01",
  page: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  lock: "M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3",
  unlock: "M6 11h12v9H6zM8 11V8a4 4 0 0 1 7.5-2",
  balance: "M12 4v16M8 20h8M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z",
  screen: "M3 4h18v12H3zM8 20h8M12 16v4",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5",
  check: "M5 12l5 5 9-10",
  warn: "M12 4l9 16H3zM12 10v4M12 17h.01",
  wait: "M7 3h10M7 21h10M8 3c0 5 8 6 8 9s-8 4-8 9M16 3c0 5-8 6-8 9s8 4 8 9",
};
/* sized by the text beside it; decorative (the text or an aria-label names the button) */
function Ico({ n, size = "1.2em" }) {
  return <svg className="tdp-ico" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={ICON_PATHS[n]} /></svg>;
}
/* About: the whole suite, in the same order in every app (docs/FAMILY-DESIGN.md §4) */
const FAMILY_LIST = [
  ["bandleaderhq", "Set lists, gigs, players and Stage Mode."],
  ["tab-translator-pro", "Reads chords and tab from recordings, scans, PDFs and Guitar Pro files."],
  ["chord-sheet-maker", "Write and edit scores and tab, and hear them played."],
  ["chord-sheet-maker-pro", "Lays out, plays, prints and performs the chart."],
];
function AboutFamily({ C }) {
  const F = typeof window !== "undefined" && window.FamilyContract;
  return (
    <details data-about>
      <summary style={{ cursor: "pointer", minHeight: 32, display: "flex", alignItems: "center", fontSize: TYPE.sm }}>About</summary>
      <p style={{ margin: "4px 0 10px", fontSize: TYPE.sm }}>Tab Translator Pro, part of Band Maverick Pro. Everything stays on this device.</p>
      {F && <ul style={{ listStyle: "none", margin: 0, padding: 0, borderTop: `1px solid ${C.border}` }}>
        {FAMILY_LIST.map(([app, what]) => {
          const here = app === "tab-translator-pro", name = { display: "block", padding: "4px 0", fontSize: TYPE.md, fontWeight: 700 };
          return (
            <li key={app} style={{ padding: "8px 0", borderBottom: `1px solid ${C.border}` }}>
              {here ? <strong style={{ ...name, color: C.text }}>{F.APP_NAMES[app]}</strong> : <a href={F.appPath(app, window.location.origin)} style={{ ...name, color: C.cyan }}>{F.APP_NAMES[app]}</a>}
              <span style={{ fontSize: TYPE.sm }}>{what}{here ? " You are here." : ""}</span>
            </li>);
        })}
      </ul>}
      <details style={{ marginTop: 10 }}>
        <summary style={{ cursor: "pointer", minHeight: 32, display: "flex", alignItems: "center" }}>For the curious: how the engine names a chord</summary>
        Pure JS · masks derived via makeMask() · rotateRight() for root candidates · ranking score (−0.8·extra, −1.2·missing), Jaccard confidence ·
        PDF.js text-position reconstruction (string / column / measure geometry) → same engine → one chord per bar.
      </details>
    </details>
  );
}
/* window ≥ 1024 px (a size class of the WINDOW, never the device: iPad Split View can be phone-narrow) */
function useWide() {
  const q = "(min-width: 1024px)";
  const get = () => { try { return !!(window.matchMedia && window.matchMedia(q).matches); } catch (_) { return false; } };
  const [wide, setWide] = useState(get);
  useEffect(() => {
    let mq; try { mq = window.matchMedia && window.matchMedia(q); } catch (_) { mq = null; }
    if (!mq) return undefined;
    const on = () => setWide(mq.matches);
    if (mq.addEventListener) mq.addEventListener("change", on); else if (mq.addListener) mq.addListener(on);
    return () => { if (mq.removeEventListener) mq.removeEventListener("change", on); else if (mq.removeListener) mq.removeListener(on); };
  }, []);
  return wide;
}

/* SECURITY (audit 2026-11-18 C1, CVE-2024-4367 / GHSA-wgrm-67xf-hhpq): every PDF this app opens is
 * untrusted (Scan reads PDFs from anywhere), and PDF.js < 4.2.67 with `isEvalSupported` at its default
 * `true` runs script from a crafted font — in the shared quantumq1981.github.io origin. ALL document
 * loads go through this one function, which turns eval off (it only speeds up glyph drawing). Never
 * call pdfjsLib.getDocument directly: `npm test` fails if any call site skips this. */
async function openPdfDocument(data) {
  await loadPdfJs(); // perf audit 2026-11-26: PDF.js is on demand, so a read can start before it has arrived
  return window.pdfjsLib.getDocument({ data, isEvalSupported: false, enableXfa: false }).promise;
}
/* PDF.js 4.10.38 LEGACY build, same-origin (audit 2026-11-18 C1 + M4; see vendor/pdfjs-4.10.38/NOTICE.txt):
 * fixed for CVE-2024-4367, runs on iPadOS 16.7, no CDN. Resolved against the PAGE's URL — this module may be
 * running from a Blob URL (development loader). Loaded once, on first need; a failed load clears the promise
 * so the next attempt retries. */
let _pdfjsLoad = null;
function loadPdfJs() {
  if (typeof window !== "undefined" && window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (!_pdfjsLoad) {
    const base = new URL("./vendor/pdfjs-4.10.38/", window.location.href);
    _pdfjsLoad = import(/* @vite-ignore */ new URL("pdf.min.mjs", base).href).then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = new URL("pdf.worker.min.mjs", base).href;
      window.pdfjsLib = lib;
      return lib;
    }).catch((e) => { _pdfjsLoad = null; throw e; });
  }
  return _pdfjsLoad;
}

async function extractTokens(buf) {
  const pdf = await openPdfDocument(buf);
  const tokens = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    for (const it of tc.items) {
      const s = (it.str || "").trim();
      // alphaTab PDFs can emit this text-layer artifact between note names; it
      // is not tablature data and must not enter downstream chord clustering.
      if (s === "(single)") continue;
      const m = s.match(/\d+/);
      if (!m) continue;
      tokens.push({ x: it.transform[4], y: vp.height - it.transform[5], val: parseInt(m[0], 10), page: p });
    }
  }
  return { tokens, pages: pdf.numPages };
}

/* ==========================================================================
 *  SESSION PERSISTENCE (Roadmap Wave 1 #2) — OPFS → IndexedDB → localStorage
 *
 *  Turns the app from a one-shot decoder into a persistent workspace: the
 *  uploaded file's RAW BYTES are cached (OPFS where the main thread can write it,
 *  else IndexedDB, else base64 localStorage for small files) and a small JSON of
 *  UI state (mode, filename, spelling, part, chord overrides) rides in
 *  localStorage. On re-open we re-run the SAME validated parser paths the file
 *  inputs use (no separate restore path to drift), then re-apply the saved
 *  edits — so closing the tab no longer loses your work.
 *
 *  Why re-parse instead of serialising the score: score objects carry
 *  non-JSON re-parse state (_gpbuf / _gpxbuf / _ptbbuf / id-maps) that the
 *  ♯/♭ + part-switch need. Re-parsing from the cached bytes restores FULL
 *  fidelity for free and reuses code already validated by `npm test`. The
 *  Wave 1 #3 worker will make that re-parse non-blocking.
 *
 *  Everything here is browser-only (OPFS API + base64) — like extractTokens /
 *  playScore it's smoke-tested on hardware; `npm test` statically guards the
 *  contract (feature-detect, try/catch, localStorage fallback, one-shot). */
/* The byte-storage rules (OPFS → IndexedDB → localStorage, the { size, hash } binding between the
 * metadata and the bytes, empty-file handling) live in session-store.js, where tests/session-store.mjs
 * runs them against Safari-18, Safari-26 and failing-OPFS mocks (audit 2026-11-18 C2 / M1). The
 * IndexedDB backend is the library's "files" store (defined further down; called only at run time). */
const _idbFiles = {
  put: (k, v) => _ptx("files", "readwrite", (st) => st.put(v, k)),
  get: (k) => _ptx("files", "readonly", (st) => st.get(k)),
  del: (k) => _ptx("files", "readwrite", (st) => st.delete(k)),
};
const sessionStore = createSessionStore({ files: _idbFiles });
const saveSessionMeta = (meta) => { if (!sessionStore.saveSessionMeta(meta)) console.warn("session meta save skipped"); };
const readSessionMeta = () => sessionStore.readSessionMeta();
const clearSession = () => sessionStore.clearSession();
// once per launch: remove the zero-length files Safari < 26 left in OPFS (they hid the real copies)
let _swept = false;
const sweepEmptyFiles = () => { if (_swept) return; _swept = true; sessionStore.removeEmptyFiles().catch(() => {}); };

/* ==========================================================================
 *  PARSE WEB WORKER (Roadmap Wave 1 #3) — non-blocking binary parsing
 *
 *  Dense binary parsers (parseGP345 / parsePowerTab) are pure-JS byte loops that
 *  can block the main thread for 100s of ms on a large file — noticeable jank,
 *  especially on mobile Safari. We run them off-thread in a module Worker that
 *  imports the SAME transpiled engine the UI uses (published at a Blob URL by the
 *  index.html loader as window.__TTP_ENGINE_URL__) — one engine, no copy, no drift.
 *
 *  HONEST LIMIT: only DOMParser-free parsers can run here. DOMParser is window-
 *  only (absent in Workers), so the XML-based paths (MusicXML, GP6/7/8 gpif) stay
 *  on the main thread — the browser's native XML parser is fast C++ anyway. We
 *  route GP3/4/5 + Power Tab to the worker and everything else stays main-thread.
 *
 *  PROGRESSIVE ENHANCEMENT: every call falls back to the identical main-thread
 *  engine call if the worker is unavailable or errors, so correctness NEVER
 *  depends on the worker (it's pure offloading). This RPC infra is also the home
 *  for the Wave 3 ONNX classifier. Browser-only glue — smoke-test on hardware. */
let _engineWorker = null, _engineWorkerDead = false, _rpcSeq = 0;
const _rpcPending = new Map();
function _getEngineWorker() {
  if (_engineWorker || _engineWorkerDead) return _engineWorker;
  try {
    const engineUrl = typeof window !== "undefined" && window.__TTP_ENGINE_URL__;
    if (!engineUrl || typeof Worker === "undefined") { _engineWorkerDead = true; return null; }
    const code =
      "import * as E from " + JSON.stringify(engineUrl) + ";\n" +
      "self.postMessage({ ready: true });\n" +
      "self.onmessage = async (ev) => {\n" +
      "  const { id, fn, args } = ev.data;\n" +
      "  try { const result = await E[fn](...args); self.postMessage({ id, ok: true, result }, result && ArrayBuffer.isView(result) ? [result.buffer] : []); }\n" +
      "  catch (err) { self.postMessage({ id, ok: false, error: String((err && err.message) || err) }); }\n" +
      "};";
    const w = new Worker(URL.createObjectURL(new Blob([code], { type: "text/javascript" })), { type: "module" });
    w.onmessage = (ev) => {
      if (ev.data && ev.data.ready) { w._ready = true; return; }
      const { id, ok, result, error } = ev.data || {};
      const p = _rpcPending.get(id); if (!p) return;
      _rpcPending.delete(id);
      ok ? p.resolve(result) : p.reject(new Error(error || "worker error"));
    };
    /* audit M3: an error BEFORE the worker said ready = it can't start here (module workers missing, the
     * engine import failed) → switch it off; calls fall back to the main thread. An error AFTER = a crash
     * mid-job (usually out of memory): reported to the caller, never re-run on the page, and the next
     * call starts a fresh worker. */
    w.onerror = (e) => {
      if (e && e.preventDefault) e.preventDefault();
      const started = !!w._ready;
      if (!started) _engineWorkerDead = true;
      if (_engineWorker === w) _engineWorker = null;
      try { w.terminate(); } catch (_) { /* gone */ }
      _rpcPending.forEach((p) => p.reject(started ? _crashedErr() : _unavailableErr("engine worker could not start")));
      _rpcPending.clear();
    };
    _engineWorker = w;
    return w;
  } catch (_) { _engineWorkerDead = true; return null; }
}
/* End the idle engine worker before a heavy model job (🥁 Find bar 1, 🎸 Guitar → Tab, ✂ Split). The
 * worker lives for the whole session, and its heap keeps what the last analysis grew (a worker's memory
 * isn't returned until the worker ends) — on a phone that sat under the model's own peak. The next
 * _engineRPC starts a fresh one. A worker with calls in flight is left alone. */
function _releaseEngineWorker() {
  if (!_engineWorker || _rpcPending.size) return false;
  try { _engineWorker.terminate(); } catch (_) { /* already gone */ }
  _engineWorker = null;
  return true;
}
// transfer: buffers the caller hands over (moved, not copied — a 3½-minute song is ~36 MB per mono channel,
// and on a phone two copies of every stem is what pushed the page over). They are unusable here afterwards.
function _engineRPC(fn, args, transfer) {
  return new Promise((resolve, reject) => {
    const w = _getEngineWorker();
    if (!w) { reject(_unavailableErr("no engine worker")); return; }
    const id = ++_rpcSeq;
    _rpcPending.set(id, { resolve, reject });
    // a postMessage that throws (DataCloneError) never reached the worker: nothing was transferred
    try { w.postMessage({ id, fn, args }, transfer || []); } catch (err) { _rpcPending.delete(id); err.unavailable = true; reject(err); }
  });
}
// a buffer handed to the worker is detached: the main-thread fallback can't use it
const _detached = (a) => !!a && a.buffer && a.buffer.byteLength === 0 && a.length === 0;
function _unavailableErr(msg) { const e = new Error(msg); e.unavailable = true; return e; }
function _crashedErr() { const e = new Error("The background worker stopped (it may have run out of memory). Try a shorter clip, or reload."); e.crashed = true; return e; }
/* --- off-thread call policy (audit 2026-11-18 M3) -----------------------------------------------
 * Run `fn(...args)` in the engine worker. The SAME engine call runs on the main thread ONLY when no
 * worker exists here (none could be made, or it never started) — the progressive-enhancement case.
 * An engine error (bad input) is reported as it is: running it again would only block the page for
 * the same answer. A worker crash (out of memory, mostly on phones) is reported too: re-running minutes
 * of work on the page's own thread is what freezes or kills the tab. Buffers already transferred to a
 * worker can't be re-used, so then there is no fallback either. */
const workerUnavailable = (e) => !!(e && e.unavailable);
async function _offThread(fn, args, onMain, transfer) {
  try { return await _engineRPC(fn, args, transfer); }
  catch (e) {
    const gone = (transfer || []).some((b) => !!b && (b.byteLength === 0 || _detached(b)));
    if (workerUnavailable(e) && !gone) return onMain();
    throw e;
  }
}
/* --- end off-thread call policy ----------------------------------------------------------------- */
// True only for DOMParser-free formats the worker can actually parse.
function _workerableBytes(bytes) {
  try { const head = new TextDecoder("latin1").decode(bytes.subarray(0, 32)); return head.includes("FICHIER GUITAR PRO") || head.startsWith("ptab"); }
  catch (_) { return false; }
}
// bytes -> score, off-thread when possible; ALWAYS falls back to the same engine
// call on the main thread so a missing/broken worker never changes the result.
async function parseScoreOffThread(bytes, filename, sharp, partIndex) {
  if (_workerableBytes(bytes)) {
    return _offThread("parseGuitarProOrXML", [bytes, filename, sharp, partIndex], () => parseGuitarProOrXML(bytes, filename, sharp, partIndex));
  }
  return parseGuitarProOrXML(bytes, filename, sharp, partIndex);
}
/* A file the user just OPENED (upload / decode handoff): a multi-part score lands on Harmony — every pitched part
 * read together — when that really merges two or more parts (UX review 2026-11-26 #4: Peg opened on its first track,
 * "Lead vocal", and bars 1–7 were blank). A single pitched part (guitar + drums) keeps its own part and its written
 * frets. The engine's own default stays part 0, so the validated corpus is unchanged; a restore keeps the saved part. */
async function parseOpenedScore(bytes, filename, sharp) {
  const sc = await parseScoreOffThread(bytes, filename, sharp);
  if (!sc || sc.partIndex === HARMONY_PART || !sc.parts || sc.parts.length < 2) return sc;
  try {
    const h = await parseScoreOffThread(bytes, filename, sharp, HARMONY_PART);
    if (h && h.merged && (h.mergedParts || []).length >= 2 && h.bars && h.bars.length) return h;
  } catch (_) { /* Harmony is a convenience: the first part is still a complete chart */ }
  return sc;
}
/* PCM → song sections (intro/verse/chorus…), off-thread when possible. Pure DSP and
 * DOMParser-free, so the worker can run it; main-thread fallback as always. */
async function detectSectionsOffThread(samples, sr, opts = {}) {
  return _offThread("detectSections", [samples, sr, opts], () => detectSections(samples, sr, opts));
}
/* A drum recording → the §4 drum events (built-in NMF reader), and how drum-like a recording is —
 * off-thread when possible, main-thread fallback as always. */
async function drumEventsOffThread(samples, sr, opts = {}) {
  return _offThread("transcribeDrumEvents", [samples, sr, opts], () => transcribeDrumEvents(samples, sr, opts));
}
async function drumLikenessOffThread(samples, sr) {
  return _offThread("drumLikeness", [samples, sr], () => drumLikeness(samples, sr));
}
/* Read a drum recording: the drum model (drum-model.js) when it is on and loads, else the built-in
 * reader. `pcm` is mono at its own rate (full rate: hi-hats live above 8 kHz). → { hits, method, flags,
 * beats, bpm, note }, hits = [{ t, type, velocity, ghost, prob }] on the recording's clock. */
async function readDrumAudio(pcm, sr, { useModel = true, beats, bpm, onProgress, onStall } = {}) {
  const model = typeof window !== "undefined" ? window.TTP_DRUM_MODEL : null;
  let d = null, note = "";
  if (useModel && typeof model === "function") {
    try { d = await model(Float32Array.from(pcm), sr, { transfer: true, beats, bpm, onProgress, onStall }); }
    catch (e) { if (isCancelled(e)) throw e; note = "The drum model couldn't run here (" + ((e && e.message) || e) + ") — showing the built-in reading."; }
  }
  if (!d) d = await drumEventsOffThread(pcm, sr, beats && beats.length ? { beats, bpm } : {});
  const hits = (d.events || []).map((e) => ({ t: e.t_raw, type: e.piece, velocity: e.velocity, ghost: e.is_ghost, prob: e.confidence }));
  return { hits, method: d.method, flags: d.flags || [], beats: d.beats || [], bpm: d.bpm || 0, note };
}
/* 🎯 The trained chord model's evidence for a recording (chord-net.js) → { model } or { note } when it is off, was skipped or can't
 * run — the built-in reading is then used as it always was, so a chart never depends on the model. */
async function readChordEvidence(pcm, sr, { onProgress, onStall, transfer = false } = {}) {
  const f = typeof window !== "undefined" ? window.TTP_CHORD_MODEL : null;
  if (typeof f !== "function") return { model: null, note: "" };
  try { return { model: await f(pcm, sr, { onProgress, onStall, transfer }), note: "" }; }
  catch (e) { return { model: null, note: isCancelled(e) ? "Chord model skipped — this is the built-in reading." : "The chord model couldn't run here (" + ((e && e.message) || e) + ") — this is the built-in reading." }; }
}
const CHORD_MODEL_TIP = "read the chords with the trained chord model as well as the built-in reader: on real records the chord is right far more often (runs on this device; a 1.9 MB download the first time, then roughly 10–40 seconds a song)";
/* PCM → chord/note events, off-thread when possible (the analysis is a heavy pure-JS
 * FFT/YIN loop that would jank the main thread on a long stem); ALWAYS falls back to
 * the identical main-thread engine call so correctness never depends on the worker. */
async function analyzeAudioOffThread(samples, sr, kind, opts = {}) {
  const fn = kind === "notes" ? "transcribeMonophonic" : "transcribeChords";
  return _offThread(fn, [samples, sr, opts], () => (kind === "notes" ? transcribeMonophonic : transcribeChords)(samples, sr, opts));
}
/* Beat tracking + beat-synchronous Viterbi chord decoding off-thread (heaviest audio
 * path: an onset FFT pass, a beat DP, then a chroma pass), main-thread fallback. */
async function analyzeChordsOffThread(samples, sr, opts = {}) {
  return _offThread("analyzeAudioChords", [samples, sr, opts], () => analyzeAudioChords(samples, sr, opts));
}
/* A recording read WITH its score (link + score-informed chords) off-thread, main-thread
 * fallback. partScores are plain score objects (the parser's re-parse buffers stripped). */
async function analyzeWithScoreOffThread(samples, sr, partScores, opts = {}) {
  return _offThread("analyzeAudioWithScore", [samples, sr, partScores, opts], () => analyzeAudioWithScore(samples, sr, partScores, opts));
}
/* Every part of a score file, parsed once each — what a recording is linked against. MusicXML
 * needs DOMParser (main thread); the engine's one parser handles every format. */
async function scorePartsFromBytes(bytes, name, sharp) {
  const first = await parseScoreOffThread(bytes, name, sharp);
  const strip = (sc) => ({ source: sc.source, timeSig: sc.timeSig, tempo: sc.tempo, tuningMidi: sc.tuningMidi, bars: sc.bars, ...(sc.lyrics ? { lyrics: sc.lyrics } : {}) }); // lyrics: for 📄 Lyrics from the score
  const parts = first.parts && first.parts.length ? first.parts : [{ index: 0, name: name }];
  const out = [];
  for (const p of parts) {
    let sc = first;
    if (first.parts && first.parts.length > 1 && p.index !== first.partIndex) {
      try { sc = await parseGuitarProOrXML(bytes, name, sharp, p.index); } catch (_) { continue; }
    }
    out.push({ score: strip(sc), name: p.name || "", drum: !!p.drum });
  }
  return { parts: out, tempo: first.tempo || null, title: name, bars: first.bars ? first.bars.length : 0 };
}
/* Anti-aliased (Kaiser-windowed sinc) resampling off-thread, main-thread fallback. The
 * decode used to box-average down to the analysis rate, which lets cymbal/hat energy
 * above the new Nyquist fold straight into the chroma band. */
async function resampleOffThread(samples, srIn, srOut, { transfer = false } = {}) {
  return _offThread("resampleTo", [samples, srIn, srOut], () => resampleTo(samples, srIn, srOut), transfer ? [samples.buffer] : undefined);
}
/* Stems → per-instrument charts off-thread (several decodes + YIN + drum NMF), main-thread fallback. */
async function chartsFromStemsOffThread(stems, sr, opts = {}, { transfer = false } = {}) {
  const bufs = [];
  if (transfer) {
    for (const a of [...Object.values(stems), opts.fullRate && opts.fullRate.drums]) if (a && a.buffer && !bufs.includes(a.buffer)) bufs.push(a.buffer);
  }
  return _offThread("chartsFromStems", [stems, sr, opts], () => chartsFromStems(stems, sr, opts), bufs);
}
/* Stems arrive from the separator as 16-bit (Int16Array) channels; imported stems are the decoder's float.
 * These read either. */
const _stemGain = (a) => (a instanceof Int16Array ? 1 / 32768 : 1);
function stemF32(ch) {
  if (!(ch instanceof Int16Array)) return ch;
  const o = new Float32Array(ch.length);
  for (let i = 0; i < ch.length; i++) o[i] = ch[i] / 32768;
  return o;
}
// mono sum of one or more stereo tracks (0.5·(L+R) each), as float
function stemMono(tracks) {
  const n = Math.max(0, ...tracks.map((x) => x.L.length)), mono = new Float32Array(n);
  for (const tr of tracks) {
    const L = tr.L, R = tr.R || tr.L, gl = 0.5 * _stemGain(L), gr = 0.5 * _stemGain(R);
    for (let i = 0; i < L.length; i++) mono[i] += gl * L[i] + gr * (R[i] || 0);
  }
  return mono;
}
/* DTW audio↔score alignment off-thread (heavy: FFTs + DP), main-thread fallback. */
async function alignPcmToScoreOffThread(samples, sr, score, opts = {}) {
  return _offThread("alignPcmToScore", [samples, sr, score, opts], () => alignPcmToScore(samples, sr, score, opts));
}
/* Center-channel (vocal) isolation off-thread (heavy: STFT/ISTFT), main-thread fallback. */
async function extractCenterOffThread(left, right, sr, opts = {}) {
  return _offThread("extractCenter", [left, right, sr, opts], () => extractCenter(left, right, sr, opts));
}
/* Harmonic-clarity metric off-thread (FFT pass), main-thread fallback. */
async function harmonicClarityOffThread(samples, sr, opts = {}) {
  return _offThread("harmonicClarity", [samples, sr, opts], () => harmonicClarity(samples, sr, opts));
}

/* ==========================================================================
 *  TOP-LEVEL ERROR BOUNDARY (audit 2026-11-18 M2.4)
 *  A render-time throw used to unmount the whole app to a blank page, and because the session is
 *  restored on every launch, the same throw came back after every reload. This catches it, shows
 *  what happened, and offers Start fresh (clears this app's saved session — nothing else on the
 *  shared origin) or Reload. Plain React class component: no hooks may run here.
 * ========================================================================== */
class AppErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null, clearing: false }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error("Tab Decoder crashed:", error, info && info.componentStack); }
  render() {
    if (!this.state.error) return this.props.children;
    const msg = String((this.state.error && this.state.error.message) || this.state.error);
    const startFresh = async () => {
      this.setState({ clearing: true });
      try { await sessionStore.clearSession(); } catch (_) { /* best effort */ }
      window.location.replace(window.location.pathname);
    };
    const btn = { font: "inherit", padding: "8px 16px", borderRadius: 12, border: "1px solid #ff6f1a", background: "transparent", color: "#efe9dc", cursor: "pointer" };
    return (
      <div role="alert" style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "#0b0b0f", color: "#efe9dc", font: `14px/1.6 ${UI_FONT}` }}>
        <div style={{ maxWidth: 520, textAlign: "center" }}>
          <div style={{ fontWeight: 700, fontSize: 20, marginBottom: 8 }}>Tab Translator Pro hit an error</div>
          <div style={{ color: "#9aa0a6", marginBottom: 16 }}>Something in the open chart couldn’t be shown. <b>Start fresh</b> closes the saved session (your library is kept); <b>Reload</b> tries again.</div>
          <code style={{ display: "block", color: "#e06c75", wordBreak: "break-word", marginBottom: 20 }}>{msg.slice(0, 300)}</code>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            <button style={btn} disabled={this.state.clearing} onClick={startFresh}>{this.state.clearing ? "Clearing…" : "Start fresh"}</button>
            <button style={btn} onClick={() => window.location.reload()}>Reload</button>
          </div>
        </div>
      </div>
    );
  }
}

export default function TabDecoderPro() {
  return <AppErrorBoundary><TabDecoderProApp /></AppErrorBoundary>;
}

/* ========================================================================== */
/*  UI                                                                        */
/* ========================================================================== */
function TabDecoderProApp() {
  const [mode, setMode] = useState("manual");
  // Redesign step 4: where the user is. First launch lands on Open; any way in (a pick, a restore, a handoff, a
  // library open) sets `mode` and so moves to Chart. `navSwitch` marks a mode change made BY the bar (it isn't a pick);
  // `goOpen` makes the next mode change land on Open (Start fresh).
  const [openView, setOpenView] = useState(true);
  const [workChosen, setWorkChosen] = useState(false);
  const lastWork = useRef("manual"), lastListen = useRef("live"), prevMode = useRef("manual"), navSwitch = useRef(false), goOpen = useRef(false);
  useEffect(() => {
    if (WORK_MODES.includes(mode)) lastWork.current = mode;
    if (LISTEN_MODES.includes(mode)) lastListen.current = mode;
    if (prevMode.current === mode) return;
    prevMode.current = mode;
    const byNav = navSwitch.current; navSwitch.current = false;
    if (goOpen.current) { goOpen.current = false; setOpenView(true); return; }
    setOpenView(false);
    if (!byNav && WORK_MODES.includes(mode)) setWorkChosen(true);
  }, [mode]);
  const dest = openView ? "open" : LISTEN_MODES.includes(mode) ? "listen" : mode === "library" ? "library" : "chart";
  const [tab, setTab] = useState(PRESETS[5].tab);
  const [tuningName, setTuningName] = useState("Standard");
  const [capo, setCapo] = useState(0);
  const [useSharp, setUseSharp] = useState(true);
  const [blockIdx, setBlockIdx] = useState(0);

  const [pdfReady, setPdfReady] = useState(false);
  const [pdfErr, setPdfErr] = useState("");
  /* Load-time (perf audit 2026-11-26): PDF.js (398 KB + its parse) loads ON DEMAND — when the PDF Chart or Scan tab
   * opens, or a decode / restore / library open needs to read a PDF — instead of on every launch. */
  const [pdfWanted, setPdfWanted] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [chart, setChart] = useState(null);
  // Manual per-system string-shift overrides (Wave 2 #7). `topY` anchors to the
  // highest digit row, which is wrong when a system never plays the high e — every
  // note in it then shifts a string, silently. Not auto-fixable (see buildChart);
  // this is the escape hatch. Keyed by global system index.
  const [sysShifts, setSysShifts] = useState({});
  const [selFrets, setSelFrets] = useState(null);
  const [selMidis, setSelMidis] = useState(null);
  const [selKey, setSelKey] = useState("");
  /* Chord edits, "<bar>.<beat>" -> user-edited symbol, kept PER CHART: the PDF chart and the MusicXML / GP chart can
   * both be loaded, and an edit keyed by bar.beat means nothing on the other one (UX review 2026-11-26 #1 — switching
   * tabs used to wipe them). `overrides` / `setOverrides` are the current tab's; loaders clear only their own kind. */
  const [ovStore, setOvStore] = useState({ pdf: {}, xml: {} });
  const ovKindOf = (m) => (m === "pdf" ? "pdf" : "xml");
  const overrides = ovStore[ovKindOf(mode)];
  const setOverridesFor = (k, upd) => setOvStore((st) => ({ ...st, [k]: (typeof upd === "function" ? upd(st[k]) : upd) || {} }));
  const setOverrides = (upd) => setOverridesFor(ovKindOf(mode), upd);
  const [xmlScore, setXmlScore] = useState(null);
  const [xmlErr, setXmlErr] = useState("");
  const [xmlName, setXmlName] = useState("");
  // 📄 a score's own lyrics (Guitar Pro 3–8 / .gpx / MusicXML), every syllable on the score's clock in SUNG order:
  // repeats unrolled (verse 2 on the second pass), further verses sung again; the sheet's chords follow the same order
  const xmlLyrics = useMemo(() => {
    if (!xmlScore || !xmlScore.lyrics) return null;
    try {
      const order = lyricPassOrder(xmlScore), same = order.length === xmlScore.bars.length && order.every((v, i) => v === i);
      const map = { ...lyricMapFromSyllables(scoreLyricSyllables(xmlScore), scoreQToSec(xmlScore)), ...(same ? {} : { passOrder: order }) };
      return map.lines.length ? { map, label: "Lyrics from the score", tip: `the lyrics written in "${xmlScore.lyrics.trackName}", every syllable at the score's tempo${same ? "" : ", in the order they are sung (repeats and verses)"}`, linked: false } : null;
    } catch (_) { return null; }
  }, [xmlScore]);
  /* The score file open in the MusicXML / GP / Power Tab panel ({ name, bytes }), so the Audio panel
   * can LINK a recording to it (📎 Link a score) — notation and audio read together. `linkAsk`
   * counts taps on "🎧 Link a recording" there: it opens the Audio panel ready to link. */
  const [scoreFile, setScoreFile] = useState(null);
  const [linkAsk, setLinkAsk] = useState(0);
  /* The chord chart the Scan panel last read ({ name, score, tempo }), so the Audio panel can link a
   * recording to a scanned lead sheet too (📎 → "Use the scanned chart"). It outlives the Scan panel
   * (which unmounts on a mode switch). `scanLinkAsk` counts taps on the Scan panel's "🎧 Link a
   * recording →". */
  const [scanChart, setScanChart] = useState(null);
  const [scanLinkAsk, setScanLinkAsk] = useState(0);
  const [xmlBusy, setXmlBusy] = useState(false); // parsing GP/MusicXML (may be off-thread)
  const [restored, setRestored] = useState(false); // showing a restored-from-cache session
  const fileRef = useRef(null);
  const xmlRef = useRef(null);
  const pdfSeq = useRef(0), xmlSeq = useRef(0); // latest-request counters for the two upload inputs (m7)

  /* PDF.js (loadPdfJs, above) is fetched when something here needs it — see pdfWanted. */
  useEffect(() => { if (mode === "pdf" || mode === "scan") setPdfWanted(true); }, [mode]);
  useEffect(() => {
    if (window.pdfjsLib) { setPdfReady(true); return; }
    if (!pdfWanted) return;
    let live = true;
    loadPdfJs().then(() => { if (live) setPdfReady(true); })
      .catch(() => { if (live) setPdfErr("Could not load the PDF reader (vendor/pdfjs-4.10.38). Reload to try again."); });
    return () => { live = false; };
  }, [pdfWanted]);

  // clearPick: the tapped chord only. clearSel(kind): also that chart's edits (a new file / a re-read chart).
  const clearPick = () => { setSelFrets(null); setSelMidis(null); setSelKey(""); };
  // the bar / rail: Chart returns to the last way in, Listen to the last microphone tool
  const go = (d) => {
    if (d !== "open") routeSeq.current++;   // leaving Open by hand supersedes a file still being looked at
    if (d === "open") { setOpenView(true); return; }
    setOpenView(false);
    const to = d === "chart" ? (WORK_MODES.includes(mode) ? null : lastWork.current)
      : d === "listen" ? (LISTEN_MODES.includes(mode) ? null : lastListen.current)
      : mode === "library" ? null : "library";
    if (to) { navSwitch.current = true; setMode(to); clearPick(); }
  };
  // leave Open in the SAME update as the pick (not only via the [mode] effect, which runs a frame later: in that gap
  // Open's own file input was still on screen, and a file given to it was lost when it unmounted — open-e2e / polish-e2e)
  const pickWayIn = (m) => { routeSeq.current++; setWorkChosen(true); setOpenView(false); if (m !== mode) { setMode(m); clearPick(); } };
  /* step 5 — one Open: route a dropped / picked file by its BYTES (sniffFile), never its extension, into the panel that
   * reads it. The panels' own loaders run unchanged (onXml / onFile take the same { target: { files } } shape). A PDF is
   * looked inside first: fret numbers → PDF Chart, chord symbols or no text layer → Scan, both / unclear → ask. */
  const goTo = (m) => { setOpenMsg(null); setPdfAsk(null); setWorkChosen(true); setOpenView(false); if (m !== mode) { setMode(m); clearPick(); } };
  const openAsTab = (f) => { goTo("pdf"); onFile({ target: { files: [f], value: "" } }); };
  const openAsScan = (f, sent = false) => { goTo("scan"); setScanIncoming({ file: f, n: Date.now(), sent }); };   // sent = by another app, not picked here
  // only the LATEST file / choice may route: a slow read or PDF look of an earlier file is dropped (review on #167)
  const routeSeq = useRef(0);
  const routeFile = async (f) => {
    if (!f) return;
    const seq = ++routeSeq.current, live = () => seq === routeSeq.current;
    setPdfAsk(null); setOpenMsg({ text: `Reading ${f.name}…` });
    let bytes;
    try { bytes = new Uint8Array(await f.arrayBuffer()); } catch (_) { if (live()) setOpenMsg({ tone: "error", text: `Couldn't read ${f.name}.` }); return; }
    if (!live()) return;
    const kind = sniffFile(bytes, f.name);
    const textOf = () => { try { return new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/, ""); } catch (_) { return ""; } };
    if (kind.kind === "score") { goTo("xml"); onXml({ target: { files: [f], value: "" } }); return; }
    if (kind.kind === "audio") { goTo("audio"); setAudioIncoming({ bytes, name: f.name, n: Date.now(), fresh: true }); return; }
    if (kind.kind === "image") { openAsScan(f); return; }
    if (kind.kind === "tab") { goTo("manual"); setTab(textOf()); setBlockIdx(0); return; }
    if (kind.kind === "lyrics") { goTo("lyrics"); setLyricsIncoming({ text: textOf(), name: f.name, n: Date.now() }); return; }
    if (kind.kind === "pdf") {
      setOpenMsg({ text: `Looking inside ${f.name}…` });
      let c = { route: "ask" };
      try {
        setPdfWanted(true);
        const doc = await openPdfDocument(bytes.slice());
        const strs = [];
        for (let i = 1; i <= Math.min(2, doc.numPages); i++) { const tc = await (await doc.getPage(i)).getTextContent(); for (const it of tc.items) strs.push(it.str); }
        try { doc.destroy(); } catch (_) {}
        c = classifyPdfText(strs);
      } catch (_) {}
      if (!live()) return;
      if (c.route === "tab") openAsTab(f);
      else if (c.route === "chords" || c.route === "scan") openAsScan(f);
      else { setOpenMsg(null); setPdfAsk({ file: f, c }); }
      return;
    }
    setOpenMsg({ tone: "error", text: kind.format === "empty" ? `${f.name} is empty.` : kind.format === "xml" ? `${f.name} is XML but not MusicXML. If it is a chart, choose what it is below.` : `${f.name} doesn't look like a score, a PDF, a photo, a recording or text. If it is one, choose what it is below.` });
  };
  const clearSel = (kind) => { clearPick(); if (kind === "all") setOvStore({ pdf: {}, xml: {} }); else setOverridesFor(kind, {}); };

  const onFile = async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const seq = ++pdfSeq.current; // m7: only the LATEST pick may land
    untieFile(f.name);
    setPdfErr(""); setPdfBusy(true); setChart(null); clearSel("pdf"); setSysShifts({}); setScoreEdit(null);
    try {
      const buf = await f.arrayBuffer();
      const bytes = new Uint8Array(buf.slice(0)); // copy for the session cache (PDF.js may detach buf)
      const { tokens, pages } = await extractTokens(buf);
      if (seq !== pdfSeq.current) return;
      const c = buildChart(tokens);
      if (!c.measures.length) setPdfErr("No tab measures detected. Is this a digital (text) tab PDF rather than a scan?");
      setChart({ ...c, tokens, pages, fileName: f.name });
      setRestored(false);
      persistSession(bytes, f.name); // bytes first; the persist effect writes meta once they are stored
      setPlaySet(null); rememberProject({ kind: "pdf", filename: f.name, bytes, bars: c.measures.length, keyLabel: keyLabelOf(buildScore(c, useSharp)) });
    } catch (err) {
      if (seq === pdfSeq.current) setPdfErr("Parse failed: " + (err && err.message ? err.message : String(err)));
    } finally { if (seq === pdfSeq.current) setPdfBusy(false); }
  };

  /* Apply a manual string shift to ONE system and rebuild. Cheap — the PDF is already
   * parsed, so this re-runs only buildChart over the retained tokens. Clamped to ±2;
   * beyond that every note falls off the neck and the system empties. */
  const bumpSystemShift = (index, delta) => {
    if (!chart || !chart.tokens) return;
    const next = { ...sysShifts, [index]: Math.max(-2, Math.min(2, ((sysShifts[index] | 0) || 0) + delta)) };
    if (!next[index]) delete next[index];
    setSysShifts(next);
    try {
      const c = buildChart(chart.tokens, { systemShifts: next });
      setChart((prev) => ({ ...prev, ...c }));
      clearSel("pdf");
    } catch (_) { /* a bad shift must never wedge the panel */ }
  };

  // Re-run the right parser for a stored score (MusicXML text or gpif XML).
  // Both store their source XML in _xml and produce the same score shape, so the
  // ♯/♭ re-spell and part-switch are identical for Path C and Path D.
  const _reparseScore = (prev, sharp, idx) => {
    if (!prev) return prev;
    let next;
    if (prev._ptbbuf) next = parsePowerTab(prev._ptbbuf, sharp, idx);           // Power Tab .ptb
    else if (prev._gpxbuf) next = parseGPX(prev._gpxbuf, sharp, idx);            // GP6 .gpx
    else if (prev._gpbuf) next = parseGP345(prev._gpbuf, sharp, idx);            // GP3/4/5 binary
    else if (prev._midbuf) next = parseMidiFile(prev._midbuf, sharp, idx);       // Standard MIDI File
    else if (prev._xml) next = prev.source === "gp" ? parseGPIF(prev._xml, sharp, idx) : parseMusicXML(prev._xml, sharp, idx);
    else return prev;
    next._gpbuf = prev._gpbuf; next._xml = prev._xml; next._gpxbuf = prev._gpxbuf; next._ptbbuf = prev._ptbbuf; next._midbuf = prev._midbuf; return next;
  };

  // An uploaded AlphaTex file (`.alphatex`, e.g. one this app exported): shown in the tab viewer.
  const [texDoc, setTexDoc] = useState(null); // null | { name, text }
  const onXml = async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const seq = ++xmlSeq.current; // m7: a slow earlier parse must not replace a later pick
    untieFile(f.name);
    setXmlErr(""); setXmlScore(null); setTexDoc(null); setXmlBusy(true); clearSel("xml"); setScoreEdit(null);
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      if (seq !== xmlSeq.current) return;
      const tex = alphaTexFromBytes(bytes);
      if (tex != null) { // a saved .alphatex: draw it — it's already a tab, not something to recognise
        setTexDoc({ name: f.name, text: tex }); setXmlName(f.name); setRestored(false); persistSession(bytes, f.name);
        setPlaySet(null); rememberProject({ kind: "alphatex", filename: f.name, bytes });
        return;
      }
      const sc = await parseOpenedScore(bytes, f.name, useSharp); // MusicXML / GP3-8 auto-detect (binary GP/PTB off-thread); multi-part → Harmony
      if (seq !== xmlSeq.current) return;
      if (!sc.bars.length) setXmlErr("No measures found. Is this a MusicXML score or a Guitar Pro file?");
      setXmlScore(sc); setXmlName(f.name); setScoreFile({ name: f.name, bytes });
      setRestored(false);
      persistSession(bytes, f.name); // bytes first; the persist effect writes meta once they are stored
      setPlaySet(null); rememberProject({ kind: "xml", filename: f.name, bytes, bars: sc.bars.length, bpm: sc.tempo, keyLabel: keyLabelOf(sc) });
    } catch (err) {
      if (seq === xmlSeq.current) setXmlErr("Parse failed: " + (err && err.message ? err.message : String(err)));
    } finally { if (seq === xmlSeq.current) setXmlBusy(false); }
  };

  // re-recognise symbols when the sharp/flat spelling flips (keep part)
  useEffect(() => {
    setXmlScore((prev) => _reparseScore(prev, useSharp, prev ? prev.partIndex : 0));
  }, [useSharp]);

  /* ---- Reverse handoff RECEIVER — "Decode this tab" from Chord Sheet Maker Pro ----
   * The finishing apps (same GitHub Pages origin → shared localStorage) can hand a
   * raw GP/MusicXML/Power Tab/PDF file BACK here for recognition with this engine.
   * Contract mirrors the forward one: opened at `?import=decode`, the file bytes ride
   * in `ttp:decode:v1` as base64. We decode once on mount into a ref, then process it
   * (PDF waits for PDF.js via pdfReady) through the SAME paths the file inputs use, so
   * it lands on the right mode with a chart. One-shot + try/catch so a bad payload can
   * never wedge boot. See chord-sheet-maker/docs/HANDOFF-CONTRACT.md. */
  /* The Band Maverick Pro song the open file came from ({ hub, name }: the reference and the FILE it belongs to), so every
   * chart made from that file goes back to the same song. Tied to the file name, so no other file inherits it, and a file the
   * player picks under the same name (every iPhone photo can be "image.jpg") ends the tie: untieFile. Saved with the session
   * and the library project (meta.hub). */
  const [hubTie, setHubTie] = useState(null);
  const hubCtx = useMemo(() => ({ hubFor: (name) => hubForFile(hubTie, name) }), [hubTie]);
  const untieFile = (name) => setHubTie((t) => hubTieAfterPick(t, name));
  const decodeRef = useRef(null);
  const [decodeReq, setDecodeReq] = useState(0);
  useEffect(() => {
    try {
      const p = new URLSearchParams(window.location.search);
      if (p.get("import") !== "decode") return;
      const raw = localStorage.getItem("ttp:decode:v1");
      localStorage.removeItem("ttp:decode:v1"); // one-shot
      if (window.history && history.replaceState) history.replaceState(null, "", window.location.pathname);
      if (!raw) return;
      const got = window.FamilyContract.readDecodeEnvelope(raw);
      if (!got.ok) { showToast({ tone: "error", text: got.reason }); return; }
      const env = got.value, bin = atob(env.b64), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const fileName = env.filename || "decoded tab";
      if (env.hub) setHubTie({ hub: env.hub, name: fileName }); else untieFile(fileName);
      // intent "link" (optional, additive): the sender wants a RECORDING linked to this score —
      // open the score, then the Audio panel with it attached (📎 Link a score)
      // intent "scan" (optional, additive, 2026-12-13): a picture or PDF of a chord chart — open it in Scan 📷
      decodeRef.current = { bytes, filename: env.filename || "decoded tab", intent: env.intent === "link" || env.intent === "scan" ? env.intent : null };
      setDecodeReq((n) => n + 1);
    } catch (err) { console.warn("decode handoff skipped:", err); }
  }, []);
  /* ---- Tracks from the Stem Splitter app (?import=stems) ----
   * Opens the Audio panel and its stems panel on the split the family's Stem Splitter app left on this device
   * (app-stems.js reads it from the shared browser storage; no envelope, nothing is copied through localStorage).
   * It also remembers on THIS device that the two are used together, which is what shows the stems panel's
   * "Open Stem Splitter tracks" button: until then nothing in the app mentions it. */
  const [stemsAsk, setStemsAsk] = useState(0);
  // the stems panel, from anywhere: "resume" | "open" the saved split, or just "look" at it
  const [splitAsk, setSplitAsk] = useState(null);
  // (setters only: a toast may call this from a panel, or a render, that is long gone)
  const goSplit = (what) => { setSplitAsk({ n: Date.now(), what }); setWorkChosen(true); setOpenView(false); setMode("audio"); };
  /* A split the phone ended (locked, a call, out of memory) comes back as a reloaded page showing something else:
   * offer to go on from here. The stems panel clears the mark, so this only speaks when the panel hasn't. */
  useEffect(() => {
    const api = typeof window !== "undefined" ? window.TTP_SPLIT : null;
    const mark = () => { try { return JSON.parse(localStorage.getItem(SPLIT_MARK) || "null"); } catch (_) { return null; } };
    if (!api || !mark()) return undefined;
    let on = true;
    api.scan({ isCurrent: () => on, onResult: () => {} }).then((r) => {
      if (!on || !r || r.state !== "unfinished" || !mark()) return;
      const song = r.name ? `“${r.name}”` : "your song";
      showToast({ text: r.next ? `The split of ${song} stopped at ${splitPct(r)} %. That part is saved.` : `The split of ${song} stopped before its first part was finished. The song is saved.`, ms: 20000, action: { label: "Resume", fn: () => goSplit("resume") } });
    }).catch(() => {});
    return () => { on = false; };
  }, []); // eslint-disable-line
  useEffect(() => {
    try {
      if (new URLSearchParams(window.location.search).get("import") !== "stems") return;
      try { localStorage.setItem(APP_STEMS_KEY, "1"); } catch (_) { /* private mode: this visit still works */ }
      if (window.history && history.replaceState) history.replaceState(null, "", window.location.pathname);
      setStemsAsk((n) => n + 1); setMode("audio");
    } catch (err) { console.warn("stems import skipped:", err); }
  }, []);
  useEffect(() => {
    const d = decodeRef.current; if (!d) return;
    // a page to read (intent "scan", or a photo whatever the intent): Scan 📷 reads it — PDFs by their text layer,
    // pictures with the chord reader. No session save: Scan keeps no restorable session.
    if (d.intent === "scan" || sniffFile(d.bytes, d.filename).kind === "image") {
      const pdf = d.bytes[0] === 0x25 && d.bytes[1] === 0x50 && d.bytes[2] === 0x44 && d.bytes[3] === 0x46;
      if (pdf && !pdfReady) { setPdfWanted(true); return; } // Scan reads a PDF with PDF.js: wait for it (this effect re-runs)
      decodeRef.current = null;
      openAsScan(new File([d.bytes], d.filename), true);
      return;
    }
    const isPdf = d.bytes[0] === 0x25 && d.bytes[1] === 0x50 && d.bytes[2] === 0x44 && d.bytes[3] === 0x46; // %PDF
    if (isPdf && !pdfReady) { setPdfWanted(true); return; } // wait for PDF.js to load (asks for it)
    decodeRef.current = null;
    setRestored(false);
    // audit 2026-11-18 M2.2: the bytes become the restorable session only AFTER they parse — a file that
    // hangs or crashes the parser must never be saved for the next launch to open again.
    const keep = () => persistSession(new Uint8Array(d.bytes.slice(0)), d.filename);
    (async () => {
      if (isPdf) {
        setMode("pdf"); setPdfErr(""); setPdfBusy(true); setChart(null); clearSel("pdf"); setSysShifts({});
        try {
          const { tokens, pages } = await extractTokens(d.bytes.buffer);
          const c = buildChart(tokens);
          if (!c.measures.length) setPdfErr("No tab measures detected. Is this a digital (text) tab PDF rather than a scan?");
          setChart({ ...c, tokens, pages, fileName: d.filename });
          keep();
        } catch (err) { setPdfErr("Parse failed: " + (err && err.message ? err.message : String(err))); }
        finally { setPdfBusy(false); }
      } else {
        setMode("xml"); setXmlErr(""); setXmlScore(null); setXmlBusy(true); clearSel("xml");
        try {
          const sc = await parseOpenedScore(d.bytes, d.filename, useSharp);
          if (!sc.bars.length) setXmlErr("No measures found. Is this a MusicXML score or a Guitar Pro file?");
          setXmlScore(sc); setXmlName(d.filename);
          setScoreFile({ name: d.filename, bytes: new Uint8Array(d.bytes.slice(0)) });
          keep();
          if (d.intent === "link" && sc.bars.length) { setLinkAsk((n) => n + 1); setMode("audio"); }
        } catch (err) { setXmlErr("Parse failed: " + (err && err.message ? err.message : String(err))); }
        finally { setXmlBusy(false); }
      }
    })();
  }, [decodeReq, pdfReady]);

  const selectPart = (idx) => {
    setXmlScore((prev) => _reparseScore(prev, useSharp, idx));
    clearSel("xml");
  };

  /* Manual key correction (see ChartPanel's KeyPicker): a key NAME ("" = auto). It
   * rides in the session meta next to the chord `overrides` — a corrected chart must
   * restore corrected, or the correction is worthless on the next visit. */
  const [keyOverride, setKeyOverride] = useState("");
  /* WO-1 note edits (ScoreEdit op list). Scoped to the chart they were made on (`target`), so a
   * PDF chart's edits never replay over a Guitar Pro part. Persisted in the session meta next to
   * `overrides`, re-applied after the restore re-parse (ids are positional and reproduced exactly). */
  const [scoreEdit, setScoreEdit] = useState(null);
  /* WO-6 project library: every opened file becomes a project (record in IndexedDB, bytes in OPFS);
   * its meta (overrides, note edits, key, part) follows the session meta. Opening a project replays
   * the SAME restore path (re-parse the bytes, re-apply the edits). */
  const [projectId, setProjectId] = useState(null);
  const projRef = useRef(null), projTimer = useRef(null);
  const [playSet, setPlaySet] = useState(null);               // { setlist, index } while a set plays
  const [semisReq, setSemisReq] = useState(null);
  const [audioIncoming, setAudioIncoming] = useState(null);   // { bytes, name, n, fresh? } → AudioImport (fresh = a new file, not a library re-open)
  // step 5: files dropped / picked on Open, handed to the panel their CONTENT belongs to
  const [scanIncoming, setScanIncoming] = useState(null);     // { file, n } → ScanPanel
  const [lyricsIncoming, setLyricsIncoming] = useState(null); // { text, name, n } → LyricsImport
  const [openMsg, setOpenMsg] = useState(null);               // { tone?: "error", text } under the drop zone
  const [pdfAsk, setPdfAsk] = useState(null);                 // { file, c } — a PDF that could be read either way
  /* U1: deleting the song that is OPEN must not bring it back — neither the open chart's debounced project save
   * (it re-put the record on the next edit) nor the next launch's restore (it re-added the session file). So the
   * chart is detached: the pending save is dropped, projRef cleared, and the file's hash kept in LIB_DETACHED_KEY,
   * which restore honours. Opening the file again (rememberProject from an upload) re-joins the library. */
  const onProjectDeleted = (rec) => {
    const open = projRef.current && projRef.current.id === rec.id, sess = sessRef.current;
    if (!open && !(rec.hash && sess && sess.hash === rec.hash)) return;
    clearTimeout(projTimer.current);
    if (open) { projRef.current = null; setProjectId(null); }
    const h = rec.hash || (sess && sess.hash);
    if (h) _lsSet(LIB_DETACHED_KEY, h);
  };
  // `meta`: what a restored session already knows (edits, key, part, its Band Maverick Pro song). A new record starts with it, because the
  // meta effect only writes on the next change. A record that is already there keeps its own and takes only the song.
  const rememberProject = async ({ kind, filename, bytes, bars, bpm, keyLabel, duration, meta }) => {
    try {
      if (!bytes || !bytes.length) return;
      const recs = await projectsAll(), hash = await sessionStore.hashOf(bytes);
      if (_lsGet(LIB_DETACHED_KEY) === hash) _lsSet(LIB_DETACHED_KEY, null); // opened again on purpose → back in the library
      // audit m1: the same project = the same CONTENT. Records from before the hash existed are checked
      // by hashing their stored file (only those with this name and length, so it stays cheap).
      let old = recs.find((r) => r.kind === kind && r.hash === hash) || null;
      if (!old) for (const r of recs) {
        if (r.hash || r.kind !== kind || r.filename !== filename || r.bytes !== bytes.length) continue;
        const b = await sessionStore.projectFileGet(r.id);
        if (b && (await sessionStore.hashOf(b)) === hash) { old = r; break; }
      }
      const rec = old ? { ...old, hash, updatedAt: Date.now(), bars: bars || old.bars, bpm: bpm ? Math.round(bpm) : old.bpm, key: keyLabel || old.key, ...(meta && meta.hub ? { meta: { ...old.meta, hub: meta.hub } } : {}) } : makeProjectRecord({ kind, filename, bytes: bytes.length, hash, bars, bpm, key: keyLabel, duration, meta });
      if (!old && !(await projectFilePut(rec.id, bytes))) return; // a record whose bytes weren't stored would open empty
      await projectPut(rec); projRef.current = rec; setProjectId(rec.id);
    } catch (_) { /* the library is a convenience: never block opening a file */ }
  };
  const keyLabelOf = (sc) => { try { const k = sc && analyzeKey(sc); return k ? keyName(k, true) : ""; } catch (_) { return ""; } };
  const editTarget = mode === "pdf" && chart ? `pdf:${chart.fileName}` : mode === "xml" && xmlScore ? `xml:${xmlName}:${xmlScore.partIndex || 0}` : "";
  const editFor = (target) => (scoreEdit && scoreEdit.target === target ? scoreEdit : null);
  const setEditFor = (target) => (upd, opts) => setScoreEdit((prev) => {
    // opts.ifEmpty (the note editor's "Clear edits" Undo): restore only while the shared slot is still empty — if any
    // chart was edited since (this one or another), that newer work wins and the Undo does nothing
    if (opts && opts.ifEmpty && prev) return prev;
    const cur = prev && prev.target === target ? prev : null;
    const next = typeof upd === "function" ? upd(cur) : upd;
    return next && next.ops && next.ops.length + (next.redo ? next.redo.length : 0) ? { ...next, target } : null;
  });

  /* ---- Session persistence (Wave 1 #2; audit 2026-11-18 C2 / M1 / M2.3) -------
   * SAVE: an upload stores the raw bytes FIRST (persistSession → session-store.js), which returns the
   * stored bytes' { size, hash }. Only then may this effect write the small UI-state metadata, and it
   * writes that binding into it — so the metadata always describes the bytes that are stored.
   * RESTORE: on mount (unless an import param is present — an incoming handoff/decode wins) we re-run
   * the SAME parser paths the file inputs use, gated on pdfReady for PDFs, then re-apply saved edits —
   * but only when the bytes match the metadata's binding; otherwise the file opens WITHOUT edits and
   * says so. A marker is held while a restore parses: if the page dies there (a parser hang, a phone
   * running out of memory), the next launch asks instead of opening the same file again. */
  const sessRef = useRef(null), sessGen = useRef(0); // { filename, size, hash } of the stored bytes
  const [sessTick, setSessTick] = useState(0);
  const freshRef = useRef(null);                    // a pending "Start fresh": { snap, gen, timer } (see startFresh)
  const [freshUndo, setFreshUndo] = useState(false);
  const persistSession = async (bytes, filename) => {
    // a new file supersedes a pending Start fresh: its save replaces the old session, so the delayed clear (and the
    // launch-time flag behind it) must go — otherwise a reload inside the Undo window would delete THIS file's session
    if (freshRef.current) { clearTimeout(freshRef.current.timer); freshRef.current = null; setFreshUndo(false); _lsSet(FRESH_PENDING_KEY, null); }
    const gen = ++sessGen.current; sessRef.current = null;
    let r = { where: "none" };
    try { r = await sessionStore.saveSessionFile(bytes); } catch (err) { console.warn("session file save skipped:", err); }
    if (gen !== sessGen.current) return r;                      // a newer file is being saved (m7)
    sessRef.current = r.where === "none" ? null : { filename, size: r.size, hash: r.hash };
    setSessTick((n) => n + 1);
    return r;
  };
  const restoringRef = useRef(false); // suppress transient meta writes mid-restore
  useEffect(() => {
    if (restoringRef.current) return; // the restore effect re-affirms meta itself
    const active = (mode === "pdf" && chart) ? { kind: "pdf", filename: chart.fileName }
                 : (mode === "xml" && xmlScore) ? { kind: "xml", filename: xmlName }
                 : (mode === "xml" && texDoc) ? { kind: "alphatex", filename: texDoc.name } : null;
    if (!active) return;
    const meta = { v: 1, kind: active.kind, filename: active.filename, useSharp, overrides, sysShifts, keyOverride, scoreEdit, partIndex: xmlScore ? (xmlScore.partIndex || 0) : 0, hub: hubCtx.hubFor(active.filename) || undefined };
    const bound = sessRef.current;
    if (bound && bound.filename === active.filename) saveSessionMeta({ ...meta, file: { size: bound.size, hash: bound.hash } });
    // the open project follows the same meta (debounced; IndexedDB writes are async)
    const pr = projRef.current;
    if (pr && pr.filename === active.filename) {
      clearTimeout(projTimer.current);
      projTimer.current = setTimeout(() => { const rec = { ...projRef.current, meta, updatedAt: Date.now(), key: keyOverride || projRef.current.key }; projRef.current = rec; projectPut(rec); }, 600);
    }
  }, [mode, chart, xmlScore, xmlName, texDoc, overrides, useSharp, keyOverride, scoreEdit, sessTick, hubCtx]);

  const restoreRef = useRef(null);           // { meta, bytes? } — bytes given when a library project opens
  const [restoreReq, setRestoreReq] = useState(0);
  const [restoreAsk, setRestoreAsk] = useState(null); // the last restore never finished: { meta, filename }
  useEffect(() => {
    sweepEmptyFiles();
    try {
      // "Start fresh" whose Undo window the page didn't outlive: finish it now instead of restoring that session
      if (_lsGet(FRESH_PENDING_KEY)) { _lsSet(FRESH_PENDING_KEY, null); clearSession().catch(() => {}); sessionStore.clearRestoreMark(); return; }
      const p = new URLSearchParams(window.location.search);
      if (["decode", "handoff", "stems"].includes(p.get("import"))) return; // incoming import wins
      const meta = readSessionMeta();
      if (!meta || (meta.kind !== "pdf" && meta.kind !== "xml" && meta.kind !== "alphatex")) { sessionStore.clearRestoreMark(); return; }
      const mark = sessionStore.restoreMark();
      if (mark) { setRestoreAsk({ meta, filename: mark.filename || meta.filename || "" }); return; } // M2.3: ask, don't loop
      restoreRef.current = { meta };
      setRestoreReq((n) => n + 1);
    } catch (err) { console.warn("session restore skipped:", err); }
  }, []);
  const restoreAnyway = () => { const a = restoreAsk; setRestoreAsk(null); sessionStore.clearRestoreMark(); if (a) { restoreRef.current = { meta: a.meta }; setRestoreReq((n) => n + 1); } };
  useEffect(() => {
    const req = restoreRef.current; if (!req) return;
    const meta0 = req.meta;
    if (meta0.kind === "pdf" && !pdfReady) { setPdfWanted(true); return; } // wait for PDF.js (asks for it)
    restoreRef.current = null;
    restoringRef.current = true;
    (async () => {
      let marked = false;
      try {
        let bytes = req.bytes || null, verified = true;
        if (!bytes) {
          const got = await sessionStore.readSessionFile(meta0.file);
          if (!got) return;                                     // bytes evicted / too big — nothing to restore
          bytes = got.bytes; verified = got.verified !== false;
        }
        if (!bytes || !bytes.length) return;                   // C2: never open (or re-save) an empty file
        // bytes that don't match the metadata (an older build, a tab killed mid-save): open the FILE, drop the edits
        const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
        const meta = verified ? meta0 : { v: 1, kind: isPdf ? "pdf" : alphaTexFromBytes(bytes) != null ? "alphatex" : "xml", filename: "restored file", useSharp: meta0.useSharp };
        if (meta.kind === "pdf" && !pdfReady) { setPdfWanted(true); restoreRef.current = { meta, bytes }; restoringRef.current = false; setRestoreReq((n) => n + 1); return; }
        sessionStore.markRestore(meta.filename); marked = true;
        const sharp = meta.useSharp !== false;
        setUseSharp(sharp);
        if (meta.kind === "pdf") {
          setMode("pdf"); setPdfErr(""); setPdfBusy(true); setChart(null); clearSel("pdf"); setSysShifts({});
          try {
            const { tokens, pages } = await extractTokens(bytes.slice(0).buffer);
            // re-apply saved per-system string shifts so a corrected chart restores corrected
            const sh = meta.sysShifts && typeof meta.sysShifts === "object" ? meta.sysShifts : {};
            setSysShifts(sh);
            const c = buildChart(tokens, { systemShifts: sh });
            setChart({ ...c, tokens, pages, fileName: meta.filename || "restored.pdf" });
          } finally { setPdfBusy(false); }
        } else if (meta.kind === "alphatex") {
          const tex = alphaTexFromBytes(bytes);
          if (tex != null) { setMode("xml"); setXmlScore(null); setXmlErr(""); setTexDoc({ name: meta.filename || "restored.alphatex", text: tex }); setXmlName(meta.filename || ""); }
        } else {
          setMode("xml"); setXmlErr(""); setXmlScore(null); setXmlBusy(true); clearSel("xml");
          try {
            let sc = await parseScoreOffThread(bytes, meta.filename || "restored", sharp);
            if (meta.partIndex != null && meta.partIndex !== sc.partIndex) sc = _reparseScore(sc, sharp, meta.partIndex);
            setXmlScore(sc); setXmlName(meta.filename || "restored");
          } finally { setXmlBusy(false); }
        }
        setOverridesFor(ovKindOf(meta.kind), meta.overrides && Object.keys(meta.overrides).length ? meta.overrides : {});
        setKeyOverride(meta.keyOverride || "");
        if (meta.hub) setHubTie({ hub: meta.hub, name: meta.filename }); else untieFile(meta.filename);
        if (meta.scoreEdit && isScoreEdit(meta.scoreEdit) && typeof meta.scoreEdit.target === "string") setScoreEdit(meta.scoreEdit); else setScoreEdit(null);
        if (!verified) setRestored("mismatch"); else if (!meta.fromLibrary) setRestored(true);
        // one-shot migration: the restored session becomes a library project (dedup by content)
        // re-affirm the restored state in one clean write, bound to the bytes that were opened
        const hash = await sessionStore.hashOf(bytes);
        // (not a file deleted from the library while it was open — U1)
        const { fromLibrary: _fl, file: _f, ...clean } = meta;
        if ((!projRef.current || projRef.current.filename !== meta.filename) && _lsGet(LIB_DETACHED_KEY) !== hash) rememberProject({ kind: meta.kind, filename: meta.filename || "restored", bytes, meta: clean });
        sessRef.current = { filename: meta.filename, size: bytes.length, hash };
        saveSessionMeta({ ...clean, file: { size: bytes.length, hash } });
      } catch (err) { console.warn("session restore failed:", err); }
      finally { if (marked) sessionStore.clearRestoreMark(); restoringRef.current = false; }
    })();
  }, [restoreReq, pdfReady]);

  /* "Start fresh" with Undo (UX review 2026-11-26 #14 — it used to delete the saved session, chart and every edit
   * in one tap). The screen resets at once; the stored session is only cleared when the Undo window ends, so Undo
   * puts everything back exactly. Safety rails: a file opened meanwhile bumps sessGen, and the delayed clear then
   * leaves the new session alone; a sync localStorage flag finishes the clear on the next launch if the page is
   * closed first (an async IndexedDB delete in pagehide can't be relied on). */
  const commitFresh = () => {
    const f = freshRef.current; if (!f) return;
    freshRef.current = null; clearTimeout(f.timer); setFreshUndo(false);
    if (f.gen === sessGen.current) clearSession().catch(() => {}).finally(() => _lsSet(FRESH_PENDING_KEY, null));
    else _lsSet(FRESH_PENDING_KEY, null);
  };
  const startFresh = () => {
    commitFresh();
    const snap = { chart, xmlScore, texDoc, xmlName, mode, ovStore, keyOverride, scoreEdit, projectId, proj: projRef.current,
      playSet, sess: sessRef.current, restored, restoreAsk, sysShifts };
    const gen = ++sessGen.current; sessRef.current = null; setRestoreAsk(null);
    _lsSet(FRESH_PENDING_KEY, "1");
    setChart(null); setXmlScore(null); setTexDoc(null); setXmlName(""); if (mode !== "manual") goOpen.current = true; setOpenView(true); setWorkChosen(false); setMode("manual"); clearSel("all"); setRestored(false); setKeyOverride(""); setScoreEdit(null); setProjectId(null); projRef.current = null; setPlaySet(null);
    freshRef.current = { snap, gen, timer: setTimeout(commitFresh, FRESH_UNDO_MS) };
    setFreshUndo(true);
  };
  const undoFresh = () => {
    const f = freshRef.current; if (!f) return;
    clearTimeout(f.timer); freshRef.current = null; setFreshUndo(false); _lsSet(FRESH_PENDING_KEY, null);
    if (f.gen !== sessGen.current) return;          // another file was opened since: nothing left to put back
    const s0 = f.snap;
    sessRef.current = s0.sess; projRef.current = s0.proj;
    setChart(s0.chart); setXmlScore(s0.xmlScore); setTexDoc(s0.texDoc); setXmlName(s0.xmlName); setMode(s0.mode); setWorkChosen(true); setOpenView(false);
    setOvStore(s0.ovStore); setKeyOverride(s0.keyOverride); setScoreEdit(s0.scoreEdit); setProjectId(s0.projectId);
    setPlaySet(s0.playSet); setRestored(s0.restored); setRestoreAsk(s0.restoreAsk); setSysShifts(s0.sysShifts);
    setSessTick((n) => n + 1);
  };
  useEffect(() => () => { const f = freshRef.current; if (f) clearTimeout(f.timer); }, []);

  /* Open a library project: audio → the Audio panel loads its bytes; a chart → its bytes + meta go
   * through the restore path (same parsers, same edit re-application). opts.setlist starts a set. */
  const openProject = async (rec, opts = {}) => {
    if (!rec) return;
    const bytes = await projectFileGet(rec.id, rec);
    if (!bytes || !bytes.length) { showToast({ tone: "error", text: `“${rec.title}” can’t open: its file is no longer on this device. Open the original file again to add it back.` }); return; }
    projRef.current = rec; setProjectId(rec.id);
    if (opts.setlist) setPlaySet({ setlist: opts.setlist, index: opts.index || 0 });
    const item = opts.setlist ? opts.setlist.items[opts.index || 0] : null;
    setSemisReq({ n: Date.now(), value: item ? item.transpose : 0 });
    if (rec.kind === "audio") { setMode("audio"); setAudioIncoming({ bytes, name: rec.filename || rec.title, n: Date.now() }); return; }
    await persistSession(bytes, rec.filename);
    restoreRef.current = { meta: { ...(rec.meta || {}), v: 1, kind: rec.kind, filename: rec.filename, fromLibrary: true }, bytes };
    setOverridesFor(ovKindOf(rec.kind), {}); setKeyOverride("");
    setRestoreReq((n) => n + 1);
  };
  const stepSet = async (d) => {
    if (!playSet) return;
    const i = playSet.index + d, it = playSet.setlist.items[i]; if (!it) return;
    const recs = await projectsAll(), rec = recs.find((r) => r.id === it.projectId);
    if (rec) openProject(rec, { setlist: playSet.setlist, index: i });
  };
  const pickChord = (key, e) => { setSelKey(key); setSelFrets(e.frets || null); setSelMidis(e.midis || null); };

  const tuningArr = TUNINGS[tuningName];
  const parsed = useMemo(() => parseTab(tab), [tab]);
  const blocks = parsed.blocks;
  const safeIdx = Math.min(blockIdx, Math.max(0, blocks.length - 1));
  const manualBlock = blocks[safeIdx];

  const displayNotes = useMemo(() => {
    const useFrets = mode === "pdf" && selFrets && Object.keys(selFrets).length;
    if (useFrets) {
      const notes = Object.entries(selFrets).map(([si, fret]) => ({ stringIndex: +si, fret }));
      return fretToMidi({ notes }, TUNINGS.Standard, 0, useSharp);
    }
    if (mode !== "manual" && selMidis) {
      const nm = useSharp ? NOTE_SHARP : NOTE_FLAT;
      return [...selMidis].sort((a, b) => a - b).map((m) => ({ midi: m, name: nm[m % 12] }));
    }
    return manualBlock ? fretToMidi(manualBlock, tuningArr, capo, useSharp) : [];
  }, [mode, selFrets, selMidis, manualBlock, tuningArr, capo, useSharp]);

  const norm = useMemo(() => normalise(displayNotes), [displayNotes]);
  const result = useMemo(() => recognise(norm.chroma, norm.chordMask, norm.bassPc), [norm]);
  // Wave 3 #10 — DISPLAY-ONLY second opinion. The engine stays the oracle: arbitrateChord
  // only consults the classifier when the engine is unsure, and we surface its read as a
  // supplementary readout line — we NEVER rewrite `symbol`/the chart (that preserves the
  // validated corpus). chromaVec = the 12-bit absolute mask expanded to a 0/1 vector.
  const arb = useMemo(() => {
    if (!result || result.single || !result.best) return null;
    const chromaVec = Array.from({ length: 12 }, (_, i) => (norm.chordMask >> i) & 1);
    return arbitrateChord(result, chromaVec, {});
  }, [result, norm.chordMask]);

  const scoreView = useMemo(() => (chart ? buildScore(chart, useSharp) : null), [chart, useSharp]);

  const names = useSharp ? NOTE_SHARP : NOTE_FLAT;
  const symbol = symbolOf(result, useSharp);
  const best = result && !result.single ? result.best : null;
  const conf = best ? best.confidence : 0;
  const confColor = conf >= 0.999 ? "#98c379" : conf >= 0.7 ? "#57d1d6" : "#e9a24b";
  const applyPreset = (p) => { setTuningName(p.tuning); setTab(p.tab); setBlockIdx(0); };

  // the open song's name, for the app bar on Chart
  // (from the last way in, so Open still knows the song when it is reached from Listen or Library)
  const workMode = WORK_MODES.includes(mode) ? mode : lastWork.current;
  const songTitle = workMode === "pdf" ? (chart && chart.fileName) || "" : workMode === "xml" ? xmlName || "" : "";

  const C = { bg: "#0b0b0f", panel: "#17171d", raised: "#22222b", border: "#33333d",
    text: "#efe9dc", dim: "#9aa0a6", amber: "#ff6f1a", chord: "#ffd9c7", cyan: "#57d1d6", red: "#e06c75", green: "#98c379" };
    // Family 1 "stage" palette (dark). amber = the brand orange (#ff6f1a) and
    // chord = the warm family chord tone (#ffd9c7). The cyan /
    // red / green and the confidence-scale amber (confColor above, #e9a24b) stay as
    // semantic status colors, not the brand.

  return (
    <HubContext.Provider value={hubCtx}>
    <div className="tdp-app" style={{ background: C.bg, color: C.text, minHeight: "100%", fontFamily: UI_FONT }}>
      <style>{`
        /* web fonts load from index.html's <head> (perf audit 2026-11-26: an @import here was found only after the app rendered) */
        @keyframes glowpulse {0%{transform:scale(.97);opacity:0;}100%{transform:scale(1);opacity:1;}}
        @keyframes rise {from{opacity:0;transform:translateY(8px);}to{opacity:1;transform:translateY(0);}}
        @keyframes pulse {0%,100%{opacity:1;}50%{opacity:.25;}}
        .panel-rise{animation:rise .5s cubic-bezier(.2,.7,.2,1) backwards;}  /* not "both": a kept transform would re-root position:fixed (the voicing modal) */
        .chord-pop{animation:glowpulse .35s ease-out;}
        .led{transition:background .18s ease,box-shadow .18s ease,color .18s ease;}
        .tdp-scroll::-webkit-scrollbar{width:8px;height:8px;}
        .tdp-scroll::-webkit-scrollbar-thumb{background:#33333d;border-radius:8px;}
        textarea::placeholder{color:#5a605d;}
        .meas:hover{border-color:#ff6f1a88!important;}
        /* UX review #11 #12 (2026-11-27): keyboard focus ring; selection never by colour alone (✓ / underline);
           44 px touch targets on touch screens (Apple HIG 44 pt) — min-size only, so inline padding still applies */
        .tdp-app :focus-visible{outline:2px solid #57d1d6;outline-offset:2px;}
        /* step 2: the chart toolbar is pinned while the chart scrolls — from 600 px up. On a phone it wraps to ~4 rows
           (~300 px with 44 px targets), and pinned it would cover half the screen; there it scrolls with the page. */
        @media (max-width:599px){.tdp-app .tdp-chart-toolbar{position:static!important;}}
        /* selected = a thick underline as well as the colour; it takes no width, so narrow toggles don't wrap (a ✓ prefix did) */
        .tdp-app button[aria-pressed="true"],.tdp-app [role="tab"][aria-selected="true"]{text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:4px;}
        .tdp-app [role="tab"][aria-selected="true"]{font-weight:700;}
        .tdp-app button,.tdp-app select,.tdp-app summary{touch-action:manipulation;}
        /* ---- polish kit (redesign step 3) — transform / opacity only (compositor), all off under reduced motion ---- */
        .tdp-app{-webkit-tap-highlight-color:transparent;}
        .tdp-app button,.tdp-app select,.tdp-app input{font-family:inherit;}
        .tdp-app button{transition:transform .09s ease;}
        .tdp-app button:not(:disabled):active{transform:scale(.96);}           /* tactile press */
        .tdp-sheet-backdrop{animation:tdpFade .2s ease-out backwards;}
        .tdp-inspector{animation:tdpSlideIn .26s cubic-bezier(.2,.9,.3,1) backwards;}
        @keyframes tdpSlideIn{from{transform:translateX(100%);}to{transform:translateX(0);}}
        .tdp-sheet{animation:tdpSheetUp .34s cubic-bezier(.2,.9,.3,1.08) backwards;}  /* "backwards": no kept transform after it */
        @keyframes tdpFade{from{opacity:0;}to{opacity:1;}}
        @keyframes tdpSheetUp{from{transform:translateY(100%);}to{transform:translateY(0);}}
        /* playhead glow + chord-change pulse: the class moves to the sounding chord, so both re-run on every change */
        .tdp-now{position:relative;}
        .tdp-now::after{content:"";position:absolute;inset:-3px -4px;border-radius:7px;pointer-events:none;box-shadow:0 0 0 1px rgba(152,195,121,.6),0 0 14px 2px rgba(152,195,121,.4);animation:tdpGlow .45s ease-out backwards;}
        .tdp-now > span:first-child{animation:tdpBeat .3s cubic-bezier(.2,1.5,.4,1) backwards;}
        @keyframes tdpGlow{from{opacity:0;transform:scale(1.15);}to{opacity:1;transform:scale(1);}}
        @keyframes tdpBeat{from{transform:scale(1.14);}to{transform:scale(1);}}
        .tdp-wave-head{transition:transform .08s linear;}
        @media (prefers-reduced-motion:reduce){
          .tdp-app *,.tdp-app *::before,.tdp-app *::after{animation-duration:.001ms!important;animation-delay:0s!important;animation-iteration-count:1!important;transition-duration:.001ms!important;}
          .tdp-app button:not(:disabled):active{transform:none;}
        }
        @media (pointer:coarse){
          .tdp-app button,.tdp-app select,.tdp-app input[type="file"]+button{min-height:44px;}
          .tdp-app button:not([data-tight]){min-width:44px;}
          .tdp-app summary{min-height:44px!important;}
          .tdp-app input[type="checkbox"],.tdp-app input[type="radio"]{width:22px;height:22px;}
        }
        /* ---- shell (redesign step 4): bottom bar < 1024 px, left rail ≥ 1024 px; never covers content ---- */
        /* position only: how the bar looks is family-brand.css (.bmp-nav), the same in every app */
        .tdp-nav{position:fixed;left:0;right:0;bottom:0;z-index:50;box-sizing:border-box;display:flex;justify-content:space-around;align-items:stretch;gap:2px;border-top:1px solid var(--bmp-line);padding:2px 6px calc(2px + env(safe-area-inset-bottom,0px));}
        .tdp-nav button{flex:1 1 0;}
        .tdp-ico{display:inline-block;vertical-align:-.22em;flex:none;}
        .tdp-main{padding-bottom:calc(72px + env(safe-area-inset-bottom,0px));}
        @media (max-width:1023px){.tdp-toasts{bottom:calc(80px + env(safe-area-inset-bottom,0px))!important;}}
        @media (min-width:1024px){
          .tdp-nav{top:0;right:auto;bottom:0;width:84px;flex-direction:column;justify-content:flex-start;gap:8px;padding:18px 6px;border-top:none;border-right:1px solid var(--bmp-line);}
          .tdp-nav button{flex:none;width:72px;}
          .tdp-main{padding-bottom:0;margin-left:84px;}
          html.tdp-inspecting .tdp-main{margin-right:360px;}
        }
        .tdp-cols{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:16px;}
        .tdp-cols.manual{grid-template-columns:minmax(0,1fr) minmax(0,1fr);}
        .tdp-cols.solo{grid-template-columns:minmax(0,1fr);}
        @media (max-width:760px){.tdp-cols,.tdp-cols.manual{grid-template-columns:minmax(0,1fr);}}  /* minmax(0,…): a wide child (the note editor's roll) must scroll inside, not widen the page */
        @media print {
          /* scroll boxes only print their visible slice → everything below the fold
             was being cut off. Expand them so the whole chart prints. */
          .tdp-scroll{max-height:none!important;overflow:visible!important;}
          .tdp-cols,.tdp-cols.manual{grid-template-columns:1fr!important;}
          .no-print{display:none!important;}
          /* keep the styled colours on paper + don't split a bar/card across pages */
          *{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;}
          .meas,.tdp-bar{break-inside:avoid;page-break-inside:avoid;}
          textarea.tdp-scroll{height:auto!important;}
        }
        /* WO-6 print view: only the marked subtree prints (:has keeps its ancestors), on white paper */
        @media screen { .tdp-print{display:none!important;} }
        @media print {
          html:has(body.tdp-printing){color-scheme:light!important;}
          html:has(body.tdp-printing), body.tdp-printing, body.tdp-printing .tdp-app, body.tdp-printing #root{background:#fff!important;color:#111!important;}
          body.tdp-printing .tdp-app *:not(.tdp-print-keep):not(.tdp-print-keep *):not(:has(.tdp-print-keep)){display:none!important;}
          body.tdp-printing .tdp-app *:has(.tdp-print-keep){display:block!important;background:none!important;border-color:transparent!important;box-shadow:none!important;padding:0!important;margin:0!important;max-width:none!important;animation:none!important;}
          body.tdp-printing [data-tab-view] > div:nth-child(1), body.tdp-printing [data-tab-view] > div:nth-child(2){display:none!important;}
          body.tdp-printing .tdp-print-line, body.tdp-printing .tdp-bar{break-inside:avoid;page-break-inside:avoid;}
          .tdp-print, [style*="font-family: system-ui"], [font-family^="system-ui"]{font-family:${PRINT_FONT}!important;}
        }
      `}</style>

      <div className="tdp-main">
      <div style={{ position: "relative", maxWidth: 1100, margin: "0 auto", padding: "20px 16px 40px" }}>
        <header className="panel-rise" style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
          <span className="bmp-title"><span>Tab Translator <span className="bmp-pro">Pro</span></span></span>
          {dest === "chart" && songTitle && <span data-song-title title={songTitle} style={{ flex: "1 1 160px", minWidth: 0, fontSize: 14, fontWeight: 600, color: C.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", textAlign: "right" }}>{songTitle}</span>}
        </header>

        {restoreAsk && (
          <div className="panel-rise" role="alert" style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 14, padding: "8px 12px", background: C.panel, border: `1px solid ${C.amber}`, borderRadius: 12, fontSize: 12, color: C.dim }}>
            <span><Ico n="warn" /> Last time, “{restoreAsk.filename || "your last file"}” didn’t finish opening — the page may have frozen or run out of memory on it.</span>
            <span style={{ display: "flex", gap: 6 }}>
              <button onClick={restoreAnyway} style={{ ...toggle(C), padding: "4px 12px", flex: "none" }}>Restore anyway</button>
              <button onClick={startFresh} style={{ ...toggle(C), padding: "4px 12px", flex: "none" }}>Start fresh</button>
            </span>
          </div>
        )}
        {restored && (
          <div className="panel-rise" style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 14, padding: "8px 12px", background: C.panel, border: `1px solid ${C.border}`, borderRadius: 12, fontSize: 12, color: C.dim }}>
            <span>{restored === "mismatch" ? <><Ico n="reset" />{" Reopened your last file, but its saved edits belonged to a different file, so they were left off. Upload a new file or"}</> : <><Ico n="reset" />{" Restored your last session — your chart and edits are back. Upload a new file or"}</>}</span>
            <button onClick={startFresh} style={{ ...toggle(C), padding: "4px 12px", flex: "none" }}>Start fresh</button>
          </div>
        )}

        {freshUndo && (
          <div className="no-print" role="status" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 14, padding: "8px 12px", background: C.panel, border: `1px solid ${C.border}`, borderRadius: 12, fontSize: 12, color: C.dim }}>
            <span>Started fresh — your last chart and its edits are cleared.</span>
            <button onClick={undoFresh} style={{ ...toggle(C), padding: "4px 12px", flex: "none", ...activeToggle(C) }}>Undo</button>
          </div>
        )}
        {playSet && (
          <div className="no-print" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginBottom: 12, padding: "8px 12px", background: C.panel, border: `1px solid ${C.green}`, borderRadius: 12, fontSize: 12, color: C.dim }}>
            <span style={{ color: C.green }}><Ico n="play" /> {playSet.setlist.name}</span>
            <span>{playSet.index + 1} / {playSet.setlist.items.length}</span>
            {(() => { const it = playSet.setlist.items[playSet.index]; return it ? <span>{it.transpose ? `transposed ${it.transpose > 0 ? "+" : ""}${it.transpose}` : ""}{it.capo ? ` · capo ${it.capo}` : ""}</span> : null; })()}
            <button onClick={() => stepSet(-1)} disabled={playSet.index <= 0} style={{ ...toggle(C), flex: "none", padding: "3px 10px" }}><Ico n="left" /> Prev</button>
            <button onClick={() => stepSet(1)} disabled={playSet.index >= playSet.setlist.items.length - 1} style={{ ...toggle(C), flex: "none", padding: "3px 10px" }}>Next <Ico n="right" /></button>
            <button aria-label="Close the set" onClick={() => setPlaySet(null)} style={{ ...toggle(C), flex: "none", padding: "3px 10px" }}><Ico n="close" /></button>
          </div>
        )}
        {dest === "open" ? <OpenView C={C} mode={workMode} hasWork={workChosen} songTitle={songTitle} onPick={pickWayIn} onContinue={() => go("chart")}
            onFile={routeFile} msg={openMsg} ask={pdfAsk} onAskTab={() => openAsTab(pdfAsk.file)} onAskChords={() => openAsScan(pdfAsk.file)} onAskCancel={() => setPdfAsk(null)} />
        : dest === "chart" && !workChosen ? <ChartEmpty C={C} onOpen={() => go("open")} />
        : <>
        {dest === "listen" && <SubTabs C={C} label="Listen" items={LISTEN_TOOLS} value={mode} onPick={(m) => { if (m !== mode) { setMode(m); clearPick(); } }} />}
        {mode === "library" ? <LibraryPanel C={C} onOpen={openProject} currentId={projectId} onDeleted={onProjectDeleted} /> : mode === "scan" ? <ScanPanel C={C} useSharp={useSharp} pdfReady={pdfReady} incoming={scanIncoming} onPicked={untieFile} onChart={setScanChart} onLinkRecording={() => { setScanLinkAsk((n) => n + 1); setMode("audio"); }} /> : mode === "tuner" ? <LiveTuner C={C} useSharp={useSharp} /> : mode === "live" ? <LiveChords C={C} useSharp={useSharp} /> : mode === "lyrics" ? <LyricsPanel C={C} useSharp={useSharp} incoming={lyricsIncoming} /> : mode === "audio" ? <AudioImport C={C} useSharp={useSharp} incoming={audioIncoming} scoreFile={scoreFile} linkAsk={linkAsk} scanChart={scanChart} scanLinkAsk={scanLinkAsk} stemsAsk={stemsAsk} splitAsk={splitAsk} onSplit={goSplit} onLoaded={(f, bytes, dur) => { if (!audioIncoming || audioIncoming.fresh || audioIncoming.name !== f.name) rememberProject({ kind: "audio", filename: f.name, bytes, duration: dur }); }} /> : (
        <div className={"tdp-cols" + (mode === "manual" ? " manual" : " solo")} style={{ position: "relative" }}>
          <section className="panel-rise" style={{ animationDelay: ".05s", background: C.panel, border: `1px solid ${C.border}`, borderRadius: 16, padding: 16 }}>
            {mode === "manual" ? (
              <>
                <SectionLabel C={C}>PASTE A TAB</SectionLabel>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
                  {PRESETS.map((p) => (
                    <button key={p.label} onClick={() => applyPreset(p)} style={{ ...chip(C), borderColor: tab === p.tab ? C.amber : C.border, color: tab === p.tab ? C.amber : C.dim }}>{p.label}</button>
                  ))}
                </div>
                <textarea value={tab} onChange={(e) => { setTab(e.target.value); setBlockIdx(0); }} spellCheck={false} className="tdp-scroll"
                  placeholder={"e|-0-|\nB|-1-|\nG|-0-|\nD|-2-|\nA|-3-|\nE|-x-|"}
                  style={{ width: "100%", height: 150, resize: "vertical", background: C.bg, color: C.text, border: `1px solid ${C.border}`, borderRadius: 12, padding: 12, fontSize: 14, lineHeight: 1.5, fontFamily: MONO_FONT, outline: "none", boxSizing: "border-box" }} />
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 14 }}>
                  <Control C={C} label="TUNING">
                    <div style={{ display: "flex", gap: 6 }}>
                      {Object.keys(TUNINGS).map((t) => (<button key={t} aria-pressed={tuningName === t} onClick={() => setTuningName(t)} style={{ ...toggle(C), ...(tuningName === t ? activeToggle(C) : inactiveToggle(C)) }}>{t}</button>))}
                    </div>
                  </Control>
                  <Control C={C} label="SPELLING">
                    <div style={{ display: "flex", gap: 6 }}>
                      <button aria-pressed={useSharp} onClick={() => setUseSharp(true)} style={{ ...toggle(C), ...(useSharp ? activeToggle(C) : inactiveToggle(C)) }}>Default ♯♭</button>
                      <button aria-pressed={!useSharp} onClick={() => setUseSharp(false)} style={{ ...toggle(C), ...(!useSharp ? activeToggle(C) : inactiveToggle(C)) }}>Flats ♭</button>
                    </div>
                  </Control>
                  <Control C={C} label={`CAPO · fret ${capo}`}>
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <button onClick={() => setCapo((c) => Math.max(0, c - 1))} style={stepper(C)}>−</button>
                      <div style={{ flex: 1, textAlign: "center", color: capo ? C.amber : C.dim, fontSize: 14 }}>{capo}</div>
                      <button onClick={() => setCapo((c) => Math.min(12, c + 1))} style={stepper(C)}>+</button>
                    </div>
                  </Control>
                  <Control C={C} label={`CHORD BLOCK · ${blocks.length} found`}>
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <button aria-label="Previous chord" disabled={blocks.length < 2} onClick={() => setBlockIdx((i) => Math.max(0, i - 1))} style={stepper(C)}><Ico n="left" /></button>
                      <div style={{ flex: 1, textAlign: "center", fontSize: 13 }}>{blocks.length ? `${safeIdx + 1} / ${blocks.length}` : "—"}</div>
                      <button aria-label="Next chord" disabled={blocks.length < 2} onClick={() => setBlockIdx((i) => Math.min(blocks.length - 1, i + 1))} style={stepper(C)}><Ico n="right" /></button>
                    </div>
                  </Control>
                </div>
                <SectionLabel C={C} style={{ marginTop: 16 }}>PITCH BREAKDOWN</SectionLabel>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {displayNotes.length === 0 && <span style={{ color: C.dim, fontSize: 13 }}>No fretted notes in this block.</span>}
                  {displayNotes.slice().reverse().map((nN, i) => (
                    <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: 13, background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8, padding: "4px 10px" }}>
                      <span style={{ color: C.dim }}>{nN.stringIndex !== undefined ? `str ${nN.stringIndex} · fret ${nN.fret}` : "note"}</span>
                      <span style={{ color: nN.midi === norm.bassMidi ? C.red : C.text }}>{nN.name}{nN.midi === norm.bassMidi ? "  ← bass" : ""} <span style={{ color: C.dim }}>· midi {nN.midi}</span></span>
                    </div>
                  ))}
                </div>
              </>
            ) : mode === "pdf" ? (
              <>
                <SectionLabel C={C}>OPEN A TAB PDF · exported from Guitar Pro, MuseScore or alphaTab</SectionLabel>
                <input ref={fileRef} type="file" accept="application/pdf" onChange={onFile} style={{ display: "none" }} />
                <button onClick={() => fileRef.current && fileRef.current.click()} disabled={!pdfReady || pdfBusy}
                  style={{ width: "100%", background: C.bg, border: `1px dashed ${C.border}`, color: pdfReady ? C.amber : C.dim, borderRadius: 12, padding: scoreView ? "8px 12px" : "22px 12px", fontSize: scoreView ? 12 : 14, cursor: pdfReady ? "pointer" : "default", fontFamily: UI_FONT }}>
                  {!pdfReady ? "loading PDF.js…" : pdfBusy ? "parsing…" : scoreView ? <><Ico n="upload" />{"  Open another tab PDF"}</> : <><Ico n="upload" />{"  Upload a tab PDF  (tap to choose)"}</>}
                </button>
                <HowItWorks C={C} folded={!!scoreView}>
                  For digital tab PDFs (alphaTab / chord-sheet-maker-pro exports). Standard tuning &amp; 4/4 assumed. For exact meter &amp; tuning, use the MusicXML tab.
                </HowItWorks>
                {pdfErr && <div style={{ marginTop: 10, color: C.red, fontSize: 12 }}>{pdfErr}</div>}
                {scoreView && (
                  <ChartPanel score={scoreView} title={chart.fileName} from={chart.fileName}
                    meta={`${scoreView.bars.length} bars · ${chart.systemsFound} systems · ${chart.pages} pp · 4/4 assumed`}
                    C={C} useSharp={useSharp} overrides={overrides} setOverrides={setOverrides} selKey={selKey} onPick={pickChord}
                    keyOverride={keyOverride} setKeyOverride={setKeyOverride}
                    scoreEdit={editFor(editTarget)} setScoreEdit={setEditFor(editTarget)} semisReq={semisReq} />
                )}
                {scoreView && chart.systems && chart.systems.length > 0 && (
                  <StringShiftPanel systems={chart.systems} shifts={sysShifts} onBump={bumpSystemShift} C={C} />
                )}
              </>
            ) : (
              <>
                <SectionLabel C={C}>OPEN A SCORE FILE · Guitar Pro · MusicXML · Power Tab · MIDI</SectionLabel>
                {/* No `accept` filter on purpose: iOS maps `accept` extensions to UTIs, and
                    .gp/.gpx/.gp3/.gp4/.gp5/.ptb have no registered UTI, so iOS greys them out
                    (unselectable). Leaving it unset lets every file be picked on all platforms.
                    Do NOT re-add an extension allowlist here — it breaks GP/Power Tab upload on iOS. */}
                <input ref={xmlRef} type="file" onChange={onXml} style={{ display: "none" }} />
                <button onClick={() => xmlRef.current && xmlRef.current.click()} disabled={xmlBusy}
                  style={{ width: "100%", background: C.bg, border: `1px dashed ${C.border}`, color: C.amber, borderRadius: 12, padding: xmlScore || texDoc ? "8px 12px" : "22px 12px", fontSize: xmlScore || texDoc ? 12 : 14, cursor: xmlBusy ? "default" : "pointer", fontFamily: UI_FONT }}>
                  {xmlBusy ? "parsing…" : xmlScore || texDoc ? <><Ico n="upload" />{"  Open another file"}</> : <><Ico n="upload" />{"  Upload a MusicXML, Guitar Pro, Power Tab, MIDI, zip or AlphaTex file"}</>}
                </button>
                {/* UX review #8: the explanation is for before a file is open; with a chart on screen it folds away */}
                <HowItWorks C={C} folded={!!(xmlScore || texDoc)}>
                  Reads <b>real</b> time signature, tuning &amp; rhythm straight from the file — no geometry guessing. Native: <b>MusicXML</b>, Guitar Pro <b>.gp</b> (7/8) / <b>.gpx</b> (6) / <b>.gp3 / .gp4 / .gp5</b>, Power Tab <b>.ptb</b>, Standard MIDI <b>.mid</b>, and a <b>.zip</b> of a score (e.g. Muscriptor's <i>sheets</i> zip — every instrument is read together as <b>Harmony</b>; pick one part to chart it alone). A saved <b>.alphatex</b> tab (this app's <b>AlphaTex (tab)</b> export) opens straight in the tab viewer.
                </HowItWorks>
                {xmlErr && <div style={{ marginTop: 10, color: C.red, fontSize: 12 }}>{xmlErr}</div>}
                {xmlScore && xmlScore.parts && xmlScore.parts.length > 1 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginTop: 12 }}>
                    <span style={{ fontSize: TYPE.xs, letterSpacing: 2, color: C.dim }}>PART</span>
                    {(
                      <button onClick={() => selectPart(HARMONY_PART)} title={`read every pitched part together (voices and drums left out)${xmlScore.merged && xmlScore.mergedParts ? ": " + xmlScore.mergedParts.join(", ") : ""}`}
                        style={{ ...chip(C), padding: "3px 9px", borderColor: xmlScore.partIndex === HARMONY_PART ? C.amber : C.border, color: xmlScore.partIndex === HARMONY_PART ? C.amber : C.dim }}>Harmony (all pitched parts)</button>
                    )}
                    {xmlScore.parts.map((p) => (
                      <button key={p.index} onClick={() => selectPart(p.index)} title={`chart the "${p.name}" part`}
                        style={{ ...chip(C), padding: "3px 9px", borderColor: xmlScore.partIndex === p.index ? C.amber : C.border, color: xmlScore.partIndex === p.index ? C.amber : C.dim }}>{p.name}</button>
                    ))}
                  </div>
                )}
                {xmlScore && scoreFile && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginTop: 10, fontSize: TYPE.xs, color: C.dim }}>
                    <button onClick={() => { setLinkAsk((n) => n + 1); setMode("audio"); }}
                      title="have a recording of this song? link it to this score: the chords are read from the recording WITH the score as evidence, the bars follow the recording's tempo, and every place they disagree is listed"
                      style={{ ...chip(C), padding: "4px 12px", borderColor: C.cyan, color: C.cyan }}><Ico n="listen" /> Link a recording →</button>
                    <span>score + audio: the recording's timing, the score's harmony, the differences listed</span>
                  </div>
                )}
                {texDoc && !xmlScore && (
                  <div style={{ marginTop: 12 }}>
                    <SectionLabel C={C}>TAB · {texDoc.name}</SectionLabel>
                    <TabView tex={texDoc.text} title={texDoc.name} C={C} />
                  </div>
                )}
                {xmlScore && (
                  <ChartPanel score={xmlScore} title={xmlName} from={xmlName} lyricMap={xmlLyrics}
                    meta={`${xmlScore.bars.length} bars · ${xmlScore.tuning} tuning · ${xmlScore.timeSig.join("/")}`}
                    C={C} useSharp={useSharp} overrides={overrides} setOverrides={setOverrides} selKey={selKey} onPick={pickChord}
                    keyOverride={keyOverride} setKeyOverride={setKeyOverride}
                    scoreEdit={editFor(editTarget)} setScoreEdit={setEditFor(editTarget)} semisReq={semisReq} />
                )}
              </>
            )}
          </section>

          {/* Redesign step 3: the readout column is Manual's result only. On a chart (PDF / MusicXML / GP) a tapped chord
              opens the chord SHEET instead (ChordSheet — notes, match, other readings, diagrams), so the chart has the
              full width and the reading appears where the finger is, not a screen below it. UX review #3 still holds:
              no chart ever shows the Manual tab's chord. */}
          {mode === "manual" && (
          <section className="panel-rise" style={{ animationDelay: ".1s", background: C.panel, border: `1px solid ${C.border}`, borderRadius: 16, padding: 16 }}>
            <SectionLabel C={C}>LIVE READOUT</SectionLabel>
            <>
            <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 12, padding: "22px 16px", textAlign: "center", marginBottom: 14 }}>
              <div key={symbol} className="chord-pop" style={{ fontFamily: "'Space Mono', monospace", fontWeight: 700, fontSize: 54, lineHeight: 1, color: C.chord }}>{symbol}</div>
              {result && result.isSlash && <div style={{ marginTop: 8, fontSize: TYPE.xs, letterSpacing: 2, color: C.red }}>SLASH CHORD · BASS ≠ ROOT</div>}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 14 }}>
              <Field C={C} k="ROOT" v={best ? names[best.root] : "—"} color={C.amber} />
              <Field C={C} k="QUALITY" v={best ? best.quality.name : "—"} />
              <Field C={C} k="BASS" v={norm.bassPc !== null ? names[norm.bassPc] : "—"} color={result && result.isSlash ? C.red : C.text} />
              <Field C={C} k="SUFFIX" v={best ? (best.quality.suffix || "(none)") : "—"} />
            </div>

            <div style={{ marginBottom: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: TYPE.xs, letterSpacing: 2, color: C.dim, marginBottom: 5 }}>
                <span>CONFIDENCE</span><span style={{ color: confColor }}>{best ? `${Math.round(conf * 100)}%` : "—"}{best && best.missing > 0 ? ` · missing ${best.missing}` : ""}{best && best.extra > 0 ? ` · +${best.extra} extra` : ""}</span>
              </div>
              <div style={{ height: 8, background: C.bg, borderRadius: 12, border: `1px solid ${C.border}`, overflow: "hidden" }}>
                <div style={{ width: `${conf * 100}%`, height: "100%", background: confColor, transition: "width .25s ease, background .25s ease" }} />
              </div>
            </div>

            {arb && arb.source === "classifier" && arb.secondOpinion && (
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginBottom: 16, padding: "8px 11px", background: "rgba(87,209,214,0.07)", border: `1px dashed ${C.cyan}`, borderRadius: 12, fontSize: 12 }}>
                <span style={{ color: C.cyan, fontWeight: 600 }}><Ico n="check" /> 2nd opinion</span>
                <span style={{ color: C.text, fontFamily: "'Space Mono', monospace", fontWeight: 700 }}>{names[arb.secondOpinion.root]}{arb.secondOpinion.quality.suffix}</span>
                <span style={{ color: C.dim }}>· {Math.round(arb.secondOpinion.confidence * 100)}% model</span>
                <span style={{ flexBasis: "100%", color: C.dim, fontSize: TYPE.xs, lineHeight: 1.4 }}>engine was unsure ({Math.round(conf * 100)}%); shown for reference — the chart keeps the engine's read.</span>
              </div>
            )}

            {/* UX review #10: bit strings and ranking scores are developer output — the pitch grid and the other
                readings stay; the raw numbers sit behind "Details". */}
            <SectionLabel C={C}>NOTES IN THIS CHORD</SectionLabel>
            <LedRow mask={norm.chordMask} labels={NOTE_SHARP} C={C} litColor={C.cyan} />

            {result && !result.single && result.candidates.length > 1 && (
              <>
                <SectionLabel C={C} style={{ marginTop: 16 }}>COULD ALSO BE</SectionLabel>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {result.candidates.slice(1).map((c, i) => (
                    <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: 13, background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8, padding: "5px 10px" }}>
                      <span style={{ color: C.text }}>{names[c.root]}{c.quality.suffix}  <span style={{ color: C.dim }}>· {c.quality.name}</span></span>
                      <span style={{ color: C.dim }}>{Math.round(c.confidence * 100)}%</span>
                    </div>
                  ))}
                </div>
              </>
            )}

            <details data-readout-details style={{ marginTop: 14, fontSize: 12, color: C.dim }}>
              <summary style={{ cursor: "pointer", minHeight: 32, display: "flex", alignItems: "center" }}>Details: bit masks and ranking scores</summary>
              <div style={{ marginTop: 8 }}>
                <div style={{ marginBottom: 6 }}>pitch classes <span style={{ color: C.text }}>0b{toBinary12(norm.chordMask)}</span> = {norm.chordMask} (MSB B → LSB C)</div>
                {best && (
                  <>
                    <div style={{ marginBottom: 6 }}>root-relative <span style={{ color: C.text }}>0b{toBinary12(best.transposed)}</span> vs DB 0b{toBinary12(best.quality.mask)}</div>
                    <LedRow mask={best.transposed} labels={INTERVAL_LABELS} C={C} litColor={C.amber} dbMask={best.quality.mask} />
                  </>
                )}
                {result && !result.single && result.candidates.map((c, i) => (
                  <div key={i} style={{ marginTop: 4 }}>{names[c.root]}{c.quality.suffix} · score {c.score.toFixed(2)} · {Math.round(c.confidence * 100)}%</div>
                ))}
              </div>
            </details>
            </>
          </section>
          )}
        </div>
        )}
        </>}

        <footer className="no-print" style={{ position: "relative", marginTop: 18, fontSize: TYPE.xs, color: C.dim, lineHeight: 1.6 }}>
          <AboutFamily C={C} />
        </footer>
      </div>
      </div>
      {/* the bar (< 1024 px) / rail (≥ 1024 px): always on screen, so switching never means scrolling back up a chart */}
      <nav className="tdp-nav bmp-nav no-print" aria-label="Main">
        {DESTINATIONS.map(([d, label]) => (
          <button key={d} data-dest={d} aria-current={dest === d ? "page" : undefined} onClick={() => go(d)}>
            <Ico n={d} size={22} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      <ToastHost C={C} />
    </div>
    </HubContext.Provider>
  );
}

/* ---- navigation views (redesign step 4) -------------------------------------
 * OpenView — every way in, one card each, with what it is for (step 5 replaces it with one drop zone routed by the
 * file's bytes). The cards keep the old mode names as their accessible names, so links, docs and tests still find them.
 * SubTabs — the Listen tools. ChartEmpty — Chart before anything is open. */
/* Step 5: ONE drop zone + one picker. The file's bytes decide where it goes (`sniffFile` / `classifyPdfText` in the
 * engine); the cards below stay for what isn't a file (paste tab, live lyrics) and as a manual override.
 * No `accept` on the input: iOS maps it to UTIs and greys out Guitar Pro / Power Tab files (see the iOS upload note). */
function OpenView({ C, mode, hasWork, songTitle, onPick, onContinue, onFile, msg, ask, onAskTab, onAskChords, onAskCancel }) {
  const pick = useRef(null);
  const [over, setOver] = useState(false);
  const take = (files) => { const f = files && files[0]; if (f && onFile) onFile(f); };
  return (
    <section className="panel-rise" aria-labelledby="tdp-open-h" style={{ background: C.panel, border: `1px solid ${C.border}`, borderRadius: 16, padding: 16 }}>
      <h2 id="tdp-open-h" style={{ margin: "0 0 4px", fontSize: 18, fontWeight: 700 }}>Open</h2>
      <div style={{ fontSize: 13, color: C.dim, marginBottom: 14, lineHeight: 1.5 }}>Drop any file — the app works out what it is. Everything stays on this device.</div>
      <div data-drop-zone onDragOver={(e) => { e.preventDefault(); if (!over) setOver(true); }} onDragEnter={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }} onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer && e.dataTransfer.files); }}
        style={{ border: `2px dashed ${over ? C.amber : C.border}`, background: over ? `${C.amber}12` : C.bg, borderRadius: 16, padding: "26px 16px", textAlign: "center", marginBottom: 14, transition: "background .15s, border-color .15s" }}>
        <input ref={pick} type="file" data-open-input onChange={(e) => { take(e.target.files); e.target.value = ""; }} style={{ display: "none" }} />
        <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 10 }}>{over ? "Drop it" : "Drop a file here"}</div>
        <button onClick={() => pick.current && pick.current.click()} style={primary(C)}>Choose a file</button>
        <div style={{ fontSize: 12, color: C.dim, marginTop: 12, lineHeight: 1.5 }}>Guitar Pro · MusicXML · MIDI · Power Tab · a tab or lead-sheet PDF · a photo of a chart · a recording or video · tab or lyrics as text</div>
        <div role="status" aria-live="polite" data-open-msg style={{ minHeight: 18, marginTop: 10, fontSize: 13, color: msg && msg.tone === "error" ? C.red : C.cyan }}>{msg ? msg.text : ""}</div>
      </div>
      {ask && (
        <div data-pdf-ask role="group" aria-label="How should this PDF be read?" style={{ border: `1.5px solid ${C.amber}`, borderRadius: 16, padding: "12px 14px", marginBottom: 14, background: `${C.amber}0d` }}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>How should “{ask.file.name}” be read?</div>
          <div style={{ fontSize: 12.5, color: C.dim, lineHeight: 1.5, marginBottom: 10 }}>
            {ask.c && ask.c.ints >= 40 && ask.c.chords >= 6 ? `It has fret numbers (${ask.c.ints}) and chord symbols (${ask.c.chords}).` : "It doesn't look clearly like either."} Tab reads the chords from the fret numbers; chord symbols reads the printed names.
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button onClick={onAskTab} style={{ ...toggle(C), flex: "none", padding: "8px 14px" }}>Read the tab (fret numbers)</button>
            <button onClick={onAskChords} style={{ ...toggle(C), flex: "none", padding: "8px 14px" }}>Read the chord symbols</button>
            <button onClick={onAskCancel} style={{ ...toggle(C), flex: "none", padding: "8px 14px" }}>Cancel</button>
          </div>
        </div>
      )}
      {hasWork && (
        <button data-continue onClick={onContinue} style={{ ...toggle(C), width: "100%", flex: "none", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "12px 14px", marginBottom: 14, borderColor: C.amber, color: C.text, textAlign: "left" }}>
          <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Back to <b>{songTitle || (WAYS_IN.find((w) => w[0] === mode) || [, "your chart"])[1]}</b></span>
          <span style={{ color: C.amber }}>Chart →</span>
        </button>
      )}
      <div style={{ fontSize: 12, color: C.dim, letterSpacing: 1.5, textTransform: "uppercase", margin: "4px 0 8px" }}>Or choose what it is</div>
      {[["Ways in", WAYS_IN.slice(0, 4)], ["More ways in", WAYS_IN.slice(4)]].map(([group, ways], gi) => <React.Fragment key={group}>
      {gi > 0 && <div style={{ fontSize: 12, color: C.dim, letterSpacing: 1.5, textTransform: "uppercase", margin: "16px 0 8px" }}>{group}</div>}
      <div role="tablist" aria-label={group} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 10 }}>
        {ways.map(([m, label, desc]) => {
          const on = hasWork && mode === m;
          return (
            <button key={m} role="tab" aria-selected={on} aria-label={label} aria-describedby={`tdp-way-${m}`} onClick={() => onPick(m)} data-way={m}
              style={{ textAlign: "left", display: "flex", flexDirection: "column", gap: 4, padding: "14px 14px", borderRadius: 16, cursor: "pointer", background: C.bg, color: C.text, border: `1.5px solid ${on ? C.amber : C.border}`, textDecoration: "none" }}>
              <span style={{ fontSize: 15, fontWeight: 700, color: on ? C.amber : C.text, display: "flex", alignItems: "center", gap: 8 }}><span style={{ color: C.amber, display: "inline-flex" }}><Ico n={WAY_ICON[m]} size={20} /></span>{label}{on ? " · open" : ""}</span>
              <span id={`tdp-way-${m}`} style={{ fontSize: 12.5, color: C.dim, lineHeight: 1.45, fontWeight: 400 }}>{desc}</span>
            </button>
          );
        })}
      </div>
      </React.Fragment>)}
    </section>
  );
}
function SubTabs({ C, label, items, value, onPick }) {
  return (
    <div role="tablist" aria-label={label} style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
      {items.map(([m, lbl, desc]) => (
        <button key={m} role="tab" aria-selected={value === m} title={desc} onClick={() => onPick(m)} style={{ ...toggle(C), padding: "6px 14px", flex: "none", ...(value === m ? activeToggle(C) : inactiveToggle(C)) }}>{lbl}</button>
      ))}
    </div>
  );
}
function ChartEmpty({ C, onOpen }) {
  return (
    <section data-chart-empty className="panel-rise" style={{ background: C.panel, border: `1px dashed ${C.border}`, borderRadius: 16, padding: "40px 16px", textAlign: "center" }}>
      <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 6 }}>Nothing open yet</div>
      <div style={{ fontSize: 13, color: C.dim, marginBottom: 16 }}>Open a file, a recording or a photo of a chart, and it shows here.</div>
      <button onClick={onOpen} style={primary(C)}>Open a file</button>
    </section>
  );
}

/* Which Band Maverick Pro song a chart belongs to, by the name of the file it was made from (see hubTie in TabDecoderPro). */
const HubContext = createContext({ hubFor: () => null });

/* ---- chart panel: lead sheet / grid + inline editing + transpose + export --
 * Shared by the PDF (Path A) and MusicXML (Path C) modes — both pass a score of
 * the same shape, so the renderer, editor and exporters are identical. Edits are
 * lifted to the parent as an `overrides` map ("<bar>.<beat>" -> symbol) so they
 * survive view/transpose changes and feed straight into export. */
function ChartPanel({ score: rawScore, title, meta, C, useSharp, overrides, setOverrides, selKey, onPick, keyOverride, setKeyOverride, autoSimplify = true, defaultView = "chart", vocabPicker = true, lyricMap, scoreEdit: scoreEditProp, setScoreEdit: setScoreEditProp, getAudio, getBuffer, semisReq, proRef, proFirst = false, composer, sectionOverrides, setSectionOverrides, from }) {
  /* WO-1: note-level corrections. The edit is an op list replayed over the parsed score
   * (applyScoreEdits); controlled when the parent persists it (session meta), local otherwise.
   * Everything downstream — simplify, arrange, transpose, respell, every view and export — reads
   * the EDITED score; with no edit it is the parsed score itself (same object). */
  const [localEdit, setLocalEdit] = useState(null);
  const scoreEdit = setScoreEditProp ? scoreEditProp : localEdit;
  const setScoreEdit = setScoreEditProp || setLocalEdit;
  // a chord typed on an EMPTY beat (✎ Edit → +) becomes a real chord in the score, so every view, export and the Pro
  // handoff carries it (insertChordOverrides); a chord typed over an existing one stays a relabel (overrides / symOf)
  // section labels set by hand in the chart editor ("<bar>": name, "" = none) — they reach every export and the Pro handoff
  // controlled when the parent keeps them (Scan: they must reach the chart it publishes to a recording link — Codex on #206)
  const [localSecOv, setLocalSecOv] = useState({});
  const secOv = setSectionOverrides ? sectionOverrides || {} : localSecOv, setSecOv = setSectionOverrides || setLocalSecOv;
  const score = useMemo(() => applySectionOverrides(insertChordOverrides(applyScoreEdits(rawScore, scoreEdit, { useSharp }), overrides), secOv), [rawScore, scoreEdit, useSharp, overrides, secOv]);
  const [view, setView] = useState(defaultView);
  const [voicingChoices, setVoicingChoices] = useState(null);   // chord(s) whose voicing modal is open
  const [editMode, setEditMode] = useState(false);
  const [editKey, setEditKey] = useState("");
  const [draft, setDraft] = useState("");
  const [semis, setSemis] = useState(0);
  const [exp, setExp] = useState(null); // null | { fmt, text }
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [sent, setSent] = useState(false);
  const [bpm, setBpm] = useState(score.tempo || 100);
  const [playing, setPlaying] = useState(false);
  const [playKey, setPlayKey] = useState("");
  const player = useRef(null);
  const [refName, setRefName] = useState("");      // reference-audio (a recording to play along with the chart)
  const [refPlaying, setRefPlaying] = useState(false);
  const [refErr, setRefErr] = useState("");
  const [alignSegs, setAlignSegs] = useState(null); // DTW sec→key segments (null = linear tempo map)
  const [aligning, setAligning] = useState(false);
  const refAudio = useRef({});

  const [showRoman, setShowRoman] = useState(false);
  const [nashville, setNashville] = useState(false);           // the numerals toggle's 2nd state: 1·5·6m
  const [practice, setPractice] = useState(false);                // WO-2 practice player open
  const [panel, setPanel] = useState(null);                       // step 2: null | "settings" | "share" (one open at a time)
  useEffect(() => {                                               // Escape closes the open panel
    if (!panel) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setPanel(null); };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, [panel]);
  const expRef = useRef(null);                                    // an export chosen from the Share menu scrolls into view
  useEffect(() => { if (exp && expRef.current && expRef.current.scrollIntoView) expRef.current.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [exp && exp.fmt]); // eslint-disable-line
  // WO-6: print / PDF (a light copy of the current view; window.print → iOS "Save as PDF")
  const [printing, setPrinting] = useState(false);
  const [paper, setPaperState] = useState(() => { try { return localStorage.getItem(_PAPER_KEY) === "letter" ? "letter" : "a4"; } catch (_) { return "a4"; } });
  const setPaper = (v) => { setPaperState(v); try { localStorage.setItem(_PAPER_KEY, v); } catch (_) {} };
  const [printLib, setPrintLib] = useState(null);
  const [printDict, setPrintDict] = useState(null);
  // "Mostly single notes" → the chart is a melodic line (an arpeggiated part / a
  // single-note PDF/tab head), not block harmony. Simplify (1 chord/bar) duration-weights
  // each bar's notes into one inferred chord — the right tool there — so it's AUTO-ENABLED
  // for a melodic chart (a densely arpeggiated GP part would otherwise export "quartered",
  // a chord per note), with the raw per-onset view one toggle away.
  const melodic = useMemo(() => isMelodicScore(rawScore), [rawScore]);
  // autoSimplify={false}: a chart whose notes ARE the content (the guitar tab) never collapses to
  // one chord per bar on its own — every note, and its string, must reach the export.
  const [simplify, setSimplify] = useState(() => autoSimplify && (isMelodicScore(rawScore) || !!rawScore.merged));
  const [arrange, setArrange] = useState("off"); // off | block | quarters | eighths | shuffle

  // WO-4 arrangement level: a chart at a playing level (Beginner / Intermediate / Advanced), derived
  // from the same engine passes; "" = as written (the simplify / arrange controls below apply)
  const [level, setLevel] = useState("");
  const localKeyOvRef = useRef("");
  const [vocab, setVocab] = useChordVocab();
  const [sixNine, setSixNine] = useSixNine();
  /* The key the chart SHOWS before a level is chosen (chartKeyCandidates, as `keyCands` below, on the
   * chart as written: simplify / arrange applied, chord names in the current vocabulary, untransposed).
   * A level starts from THIS key — or the user's — so its capo hint and the key on screen agree. It
   * used to read analyzeKey on the raw score, which disagreed on 14 of 79 corpus files (Cheryl: shown
   * C, level Am). Only computed while a level is on. */
  const writtenKey = useMemo(() => {
    if (!level) return null;
    const s0 = simplify ? simplifyScore(score, useSharp) : score;
    const b0 = arrange === "off" ? s0 : arrangeScore(s0, arrange);
    const c = chartKeyCandidates(score, respellScore(b0, vocab, { sixNine, useSharp }), { limit: 1 })[0];
    return c ? { tonic: c.tonic, mode: c.mode, confidence: c.confidence } : null;
  }, [level, score, simplify, arrange, vocab, sixNine, useSharp]);
  const lvl = useMemo(() => {
    if (!level) return null;
    const manual = parseKeyName(keyOverride !== undefined ? keyOverride : localKeyOvRef.current);
    return arrangementLevels(score, level, { useSharp, key: manual || writtenKey || undefined });
  }, [level, score, useSharp, keyOverride, writtenKey]); // eslint-disable-line
  const simp = useMemo(() => (lvl ? lvl.score : simplify ? simplifyScore(score, useSharp) : score), [lvl, simplify, score, useSharp]);
  const base = useMemo(() => (lvl || arrange === "off" ? simp : arrangeScore(simp, arrange)), [lvl, simp, arrange]);
  /* Chord NAMES follow the shared Chart / Basic / Full setting for every chart, not just audio
   * decodes: a PDF / Guitar Pro / MusicXML voicing C#-E-F#-G#-B over C# reads C#m11 in Chart
   * (the oracle's literal E6/9/C# in Full). Last in the chain, because transpose re-names from
   * the notes. Key analysis reads nscore; display, exports and the Pro handoff read tscore
   * (nscore spelled for the key, below). */
  const nscore = useMemo(() => respellScore(transposeScore(base, semis, useSharp), lvl ? lvl.vocabulary : vocab, { sixNine, useSharp }), [base, semis, useSharp, vocab, sixNine, lvl]);
  // The TAB (Tab view + AlphaTex export) skips Simplify: Simplify replaces a melodic line with one
  // inferred chord per bar, which is right for a chord chart and wrong for a tab — a tab must show
  // the notes that are actually played. Arrange and transpose still apply.
  /* KEY — detected, but CORRECTABLE. The analysis is very good and still not
   * infallible (a ♭VII rock tune, a modal vamp, an audio decode with a noisy
   * chord list), and the key drives the roman numerals AND every export's key
   * field — so it needs an escape hatch, exactly like ✎ Edit does for chords.
   * Controlled when the parent passes `keyOverride`/`setKeyOverride` (so it can
   * be persisted in the session), uncontrolled otherwise. The override names the
   * key of the UNTRANSPOSED music, so transposing moves it with the chart. */
  const [localKeyOv, setLocalKeyOv] = useState("");
  localKeyOvRef.current = localKeyOv;
  const keyOv = keyOverride !== undefined ? keyOverride : localKeyOv;
  const setKeyOv = setKeyOverride || setLocalKeyOv;
  // a melodic chart's key comes from its notes, not from Simplify's inferred chords (chartKeyCandidates)
  const keyCands = useMemo(() => chartKeyCandidates(lvl ? lvl.score : score, nscore, { limit: 5, shift: semis }), [lvl, score, nscore, semis]);
  // a level moves the chart by lvl.transposedBy (Beginner: to an open-chord key), so a set key and the
  // level's starting key move with it — never re-analysed from the level's simpler chords
  const keyShift = semis + (lvl ? lvl.transposedBy : 0);
  const autoKey = useMemo(() => {
    if (lvl && writtenKey) return { tonic: (((writtenKey.tonic + keyShift) % 12) + 12) % 12, mode: writtenKey.mode, confidence: writtenKey.confidence };
    const c = keyCands[0];
    return c ? { tonic: c.tonic, mode: c.mode, confidence: c.confidence } : null;
  }, [keyCands, keyShift, lvl, writtenKey]);
  const key = useMemo(() => {
    const manual = parseKeyName(keyOv);
    if (manual) return { tonic: (((manual.tonic + keyShift) % 12) + 12) % 12, mode: manual.mode, confidence: 1, manual: true };
    return autoKey;
  }, [keyOv, keyShift, autoKey]);
  /* SPELLING — chord roots and slash basses spelled for the key (Dbmaj7 in F minor, G#m in E),
   * the default; "family" keeps the family table (C# Eb F# Ab Bb). Only on the default ♯♭
   * setting: an explicit Flats ♭ choice stays all-flat. Spelling only — the notes never move,
   * and the key analysis above reads the unspelled names (it works in pitch classes). */
  const [spelling, setSpelling] = useSpellingPref();
  const keySpelled = spelling === "key" && useSharp && !!key;
  const tscore = useMemo(() => (keySpelled ? spellScoreForKey(nscore, key) : nscore), [keySpelled, nscore, key]);
  const kName = (k) => (keySpelled && k ? keyNameForKey(k) : keyName(k, useSharp));
  // The TAB (Tab view + AlphaTex export) skips Simplify: Simplify replaces a melodic line with one
  // inferred chord per bar, which is right for a chord chart and wrong for a tab — a tab must show
  // the notes that are actually played. Arrange and transpose still apply.
  const tabScore = useMemo(() => {
    if (!simplify) return tscore;
    const t = respellScore(transposeScore(arrange === "off" ? score : arrangeScore(score, arrange), semis, useSharp), vocab, { sixNine, useSharp });
    return keySpelled ? spellScoreForKey(t, key) : t;
  }, [simplify, tscore, score, arrange, semis, useSharp, vocab, sixNine, keySpelled, key]);
  // A local, zero-dep analog of the ListenHub music skill's `describe` — a one-glance
  // summary (complexity + human tags) of whatever the chart currently is (post
  // simplify/arrange/transpose). Pure metadata; never touches recognition.
  const describe = useMemo(() => describeScore(tscore, { useSharp, title, key }), [tscore, useSharp, title, key]);
  /* Chord edits (overrides) are stored in the UNTRANSPOSED key and shown / exported transposed — they
   * used to stay in the original key when the chart was transposed (an "A7" edit read A7 at +2). */
  const ovT = useMemo(() => (semis ? Object.fromEntries(Object.entries(overrides || {}).map(([k, v]) => [k, transposeSymbol(v, semis, useSharp)])) : overrides || {}), [overrides, semis, useSharp]);
  const setOverridesT = (upd) => setOverrides((o) => {
    const shown = semis ? Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, transposeSymbol(v, semis, useSharp)])) : o || {};
    const next = typeof upd === "function" ? upd(shown) : upd;
    return semis ? Object.fromEntries(Object.entries(next || {}).map(([k, v]) => [k, transposeSymbol(v, -semis, useSharp)])) : next;
  });
  // the chart's chords in order (repeats collapsed), for the voicing modal's ◀ / ▶
  const chordSeq = useMemo(() => {
    const out = []; for (const b of tscore.bars) for (const e of b.events) { const sym = symOfRaw(b, e); if (!sym || sym === "—" || (out.length && out[out.length - 1].symbol === sym)) continue; out.push({ symbol: sym, frets: e.frets }); }
    return out;
  }, [tscore, ovT]); // eslint-disable-line

  useEffect(() => { setBpm(score.tempo || 100); }, [score.tempo]);
  // Re-apply the melodic auto-default whenever a new score loads (upload / part switch /
  // decode / restore) — a melodic part auto-simplifies, a block-harmony part reverts to
  // per-onset. Mid-session the user's manual toggle stands until the next score change.
  useEffect(() => { setSimplify(autoSimplify && (isMelodicScore(rawScore) || !!rawScore.merged)); }, [rawScore, autoSimplify]);
  const stopPlay = () => { if (player.current) { player.current.stop(); player.current = null; } setPlaying(false); setPlayKey(""); };
  const stopRef = () => { const s = refAudio.current; if (s.raf) cancelAnimationFrame(s.raf); if (s.src) { try { s.src.stop(); } catch (_) {} s.src = null; } if (s.ctx && s.ctx.state !== "closed") { try { s.ctx.close(); } catch (_) {} s.ctx = null; } s.raf = null; setRefPlaying(false); setPlayKey(""); };
  useEffect(() => () => { stopPlay(); stopRef(); }, []); // stop on unmount
  useEffect(() => { stopPlay(); stopRef(); setAlignSegs(null); }, [rawScore, semis]); // music changed → stop + drop the stale alignment
  const togglePlay = () => {
    if (playing) { stopPlay(); return; }
    stopRef();
    const ctl = playScore(tscore, bpm, { onEvent: setPlayKey, onEnd: () => { setPlaying(false); setPlayKey(""); player.current = null; } });
    if (!ctl) return; // no Web Audio
    player.current = ctl; setPlaying(true);
  };
  /* Reference audio: play a real recording (e.g. the isolated-vocal stem) WHILE the
   * chart's exact (notated/recognised) harmonies highlight in sync. The beat→seconds
   * map is the pure scoreEventTimes at the current ♩=bpm — so nudge the tempo until
   * the highlight tracks the recording. Browser-only glue (engine stays pure). */
  const attachRef = async (e) => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    setRefErr(""); setAlignSegs(null); stopRef();
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) { setRefErr("Web Audio isn't available."); return; }
      const buf = await decodeAudioBytes(await f.arrayBuffer());
      // downsampled mono copy for DTW alignment (16k is plenty for chroma)
      const chs = buf.numberOfChannels, n = buf.length, mono = new Float32Array(n);
      for (let c = 0; c < chs; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) mono[i] += d[i] / chs; }
      const factor = Math.max(1, Math.floor(buf.sampleRate / 16000)), dsLen = Math.floor(n / factor), ds = new Float32Array(dsLen);
      for (let i = 0; i < dsLen; i++) { let v = 0; for (let j = 0; j < factor; j++) v += mono[i * factor + j]; ds[i] = v / factor; }
      refAudio.current = { ...refAudio.current, buf, ds, dsr: buf.sampleRate / factor }; setRefName(f.name);
    } catch (_) { setRefErr("Couldn't decode that audio file."); }
  };
  const autoAlign = () => {
    const s = refAudio.current; if (!s.ds) return;
    setAligning(true); setRefErr("");
    setTimeout(async () => {                                   // let "aligning…" paint
      try {
        // hpss: drum-suppressed chroma for the alignment too. Measured on a real stem
        // against its .gp4 — confidence 0.697 -> 0.753, and (what actually matters) the
        // margin over a WRONG chart widens 0.103 -> 0.137, so the low-confidence
        // fallback still catches a mismatched stem.
        const res = await alignPcmToScoreOffThread(s.ds, s.dsr, tscore, { hopSec: 0.25, hpss: true });
        const segs = res && res.segments, conf = res ? res.confidence : 0;
        if (segs && segs.length && conf >= 0.35) setAlignSegs(segs);           // good enough → follow the recording
        else { setAlignSegs(null); setRefErr(segs && segs.length ? `Auto-align match was weak (${Math.round(conf * 100)}%) — nudge ♩= instead.` : "Couldn't auto-align — use ♩= instead."); }
      }
      catch (_) { setRefErr("Auto-align failed — use ♩= instead."); }
      setAligning(false);
    }, 30);
  };
  const toggleRef = () => {
    const s = refAudio.current;
    if (refPlaying) { stopRef(); return; }
    if (!s.buf) return;
    stopPlay(); // don't run the synth at the same time
    try {
      const ctx = openPlaybackContext(); if (!ctx) return;
      const src = ctx.createBufferSource(); src.buffer = s.buf; src.connect(ctx.destination);
      const times = scoreEventTimes(tscore, bpm).events; // linear beat→sec map (fallback / when not auto-aligned)
      const segs = alignSegs;                            // DTW sec→key segments (when auto-aligned)
      src.onended = () => { if (refAudio.current.src === src) stopRef(); };
      src.start(); s.ctx = ctx; s.src = src; s.startedAt = ctx.currentTime; setRefPlaying(true);
      const loop = () => {
        const t = ctx.currentTime - s.startedAt;
        let key = "";
        if (segs) { for (const sg of segs) { if (sg.sec <= t) key = sg.key || ""; else break; } }   // DTW alignment
        else { const tc = t - (isFinite(tscore.audioOffset) ? tscore.audioOffset : 0); for (const ev of times) { if (tc >= ev.start && tc < ev.start + ev.dur) { key = ev.key; break; } } } // linear (an audio chart's bar 1 sits audioOffset s into its recording)
        setPlayKey(key);
        if (t <= s.buf.duration) s.raf = requestAnimationFrame(loop);
      };
      s.raf = requestAnimationFrame(loop);
    } catch (_) { setRefErr("Playback failed."); stopRef(); }
  };
  const bumpBpm = (d) => setBpm((b) => Math.max(40, Math.min(240, b + d)));
  const symOf = (bar, e) => { const v = ovT[`${bar.number}.${e.beat}`]; return v != null ? v : e.symbol; };
  // the chart editor's one-tap suggestions: this chart's own chords (most used first), then the key's chords
  const editSuggest = useMemo(() => {
    if (!editMode) return [];
    const n = new Map();
    for (const b of tscore.bars) for (const e of b.events || []) { const v = symOf(b, e); if (v && v !== "—" && !e.held) n.set(v, (n.get(v) || 0) + 1); }
    const own = [...n].sort((a, c) => c[1] - a[1]).map(([v]) => v).slice(0, 8);
    return [...own, ...diatonicChords(key).filter((d) => !own.includes(d))].slice(0, 14);
  }, [editMode, tscore, ovT, key]); // eslint-disable-line
  function symOfRaw(bar, e) { const v = ovT[`${bar.number}.${e.beat}`]; return v != null ? v : e.symbol; }
  // The tab as AlphaTex: what the Tab view draws AND what the AlphaTex export writes, so the two can
  // never disagree. Computed only while one of them is showing (it fingers every note).
  const wantTex = view === "tab" || (exp && exp.fmt === "alphatex");
  const makeTex = () => {
    try { return { text: scoreToAlphaTex(tabScore, { title, tempo: bpm, trackName: title, key }), error: "" }; }
    catch (e) { return { text: "", error: e && e.message ? e.message : "AlphaTex export failed" }; }
  };
  const tabTex = useMemo(() => (wantTex ? makeTex() : { text: "", error: "" }), [wantTex, tabScore, title, bpm, key]); // eslint-disable-line
  const doExport = (fmt) => {
    const opts = { overrides: ovT, title, key, useSharp, tempo: bpm, spellKey: keySpelled };
    if (fmt === "midi") { setExp({ fmt, bytes: scoreToMidi(tscore, opts) }); setCopied(false); setDownloaded(false); return; } // binary
    const text = fmt === "abc" ? scoreToABC(tscore, opts)
      : fmt === "musicxml" ? scoreToMusicXML(tscore, opts)
      : fmt === "csmpn" ? scoreToCSMPN(tscore, opts)
      : fmt === "csml" ? scoreToCSML(tscore, opts)
      : fmt === "music" ? scoreToMusicPrompt(tscore, opts).command
      // the SAME makeTex the Tab view draws — called here because the tabTex memo only runs while the
      // Tab view is open (exporting from Chart / Grid / Notes used to save an EMPTY .alphatex)
      : fmt === "alphatex" ? ((t) => (t.error ? `${t.error}` : t.text))(view === "tab" ? tabTex : makeTex())
      : scoreToChordPro(tscore, opts);
    setExp({ fmt, text }); setCopied(false); setDownloaded(false);
  };
  const copy = () => { try { navigator.clipboard.writeText(exp.text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch (_) {} };
  // Download the generated export as a real file. Extension/MIME per format so it
  // opens in the right tool (.musicxml → MuseScore/Guitar Pro, .abc → ABC players).
  const _EXPORT_EXT = { abc: "abc", musicxml: "musicxml", chordpro: "chordpro", csmpn: "csmpn", csml: "csml", midi: "mid", music: "sh", alphatex: "alphatex" };
  const _EXPORT_MIME = { musicxml: "application/vnd.recordare.musicxml+xml", midi: "audio/midi" };
  const [abcExt, setAbcExt] = useAbcExt();
  const download = () => {
    try {
      if (!exp) return;
      const ext = exp.fmt === "abc" ? abcExt : (_EXPORT_EXT[exp.fmt] || "txt");
      const mime = exp.fmt === "abc" ? abcMimeFor(abcExt).split(";")[0] : (_EXPORT_MIME[exp.fmt] || "text/plain");
      const base = (title || "chart").replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_").replace(/^_+|_+$/g, "") || "chart";
      const blob = exp.bytes ? new Blob([exp.bytes], { type: mime }) : new Blob([exp.text], { type: mime + ";charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `${base}.${ext}`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      setDownloaded(true); setTimeout(() => setDownloaded(false), 1500);
    } catch (err) { console.warn("download failed:", err); }
  };
  /* ---- Direct handoff → Chord Sheet Maker Pro --------------------------------
   * Both apps are served from the SAME GitHub Pages origin
   * (quantumq1981.github.io), so they share localStorage. We write the chart
   * into the versioned handoff envelope Pro already listens for
   * (`csm:handoff:v1` + `?import=handoff`; see chord-sheet-maker/docs/
   * HANDOFF-CONTRACT.md) and navigate to Pro, which loads it via its own
   * import pipeline. CSMPN is Pro's native source (preferred); ChordPro +
   * MusicXML ride along as fallbacks. MusicXML is dropped when large to stay
   * inside the localStorage quota. Same-tab navigation avoids mobile popup
   * blocking. Wrapped in try/catch so a failure never wedges the UI. */
  // the Band Maverick Pro song this chart belongs to, when it was made from a file that came from there
  const hub = useContext(HubContext).hubFor(from);
  const sendToPro = () => {
    try {
      const opts = { overrides: ovT, title, key, useSharp, tempo: bpm, spellKey: keySpelled, ...(composer ? { composer } : {}) };
      const formats = { csmpn: scoreToCSMPN(tscore, opts), chordpro: scoreToChordPro(tscore, opts) };
      try { const xml = scoreToMusicXML(tscore, opts); if (xml && xml.length < 1500000) formats.musicxml = xml; } catch (_) {}
      const env = {
        v: 1,
        source: "tab-translator-pro",
        createdAt: new Date().toISOString(),
        title: title || "Tab Translator chart",
        transposeSemitones: semis,
        enharmonic: useSharp ? "sharps" : "flats",
        formats,
        ...(hub ? { hub } : {}),
      };
      const w = writeProHandoff(env);
      if (!w.ok) { setSent(false); showToast({ tone: "error", text: w.message, action: { label: "Retry", fn: () => sendToPro() } }); return; }
      setSent(true);
      window.location.assign(familyUrl("chart"));
    } catch (e) { setSent(false); showToast({ tone: "error", text: "Couldn't hand the chart to Chord Sheet Maker Pro: " + ((e && e.message) || e), action: { label: "Retry", fn: () => sendToPro() } }); }
  };
  if (proRef) proRef.current = sendToPro;     // a parent's own "Open in Chord Sheet Maker Pro" (Scan's review card)
  /* ---- Edit in Chord Sheet Maker (csm:edit:v1 + ?import=edit) ----------------
   * Hands the tab the Tab view draws (scoreToAlphaTex: this part, transposed, with strings and
   * techniques) to Chord Sheet Maker's Write place, to be edited by hand. Same origin → shared
   * localStorage; same-tab navigation. Contract: chord-sheet-maker/docs/HANDOFF-CONTRACT.md. */
  const [editSent, setEditSent] = useState(false);
  const sendToEditor = () => {
    try {
      const t = tabTex.text ? tabTex : makeTex();
      if (!t.text) { showToast({ tone: "error", text: "Couldn't make the tab to edit: " + (t.error || "no notes on strings") }); return; }
      const w = writeEditHandoff(buildEditEnvelope({ title, alphatex: t.text, hub }));
      if (!w.ok) { showToast({ tone: "error", text: w.message }); return; }
      setEditSent(true);
      window.location.assign(familyUrl("edit"));
    } catch (e) { setEditSent(false); showToast({ tone: "error", text: "Couldn't hand the tab to Chord Sheet Maker: " + ((e && e.message) || e), action: { label: "Retry", fn: () => sendToEditor() } }); }
  };
  /* ---- Save to Band Maverick Pro (blhq:inbox:v1) ----------------------------------
   * The chart as CSMPN (opens in Chord Sheet Maker Pro to edit) and as the chord grid (what Stage Mode shows) go to the
   * family's shared inbox (vendor/family-inbox.js); Band Maverick Pro asks which song they belong to. If one of its
   * tabs is open the work appears there, otherwise this tab goes there. */
  const [hubBusy, setHubBusy] = useState(false);
  const saveToHub = async () => {
    if (hubBusy) return;
    if (!window.FamilyInbox) { showToast({ tone: "error", text: "Still loading. Try again in a moment." }); return; }
    setHubBusy(true);
    try {
      const chart = hubChart(tscore, { overrides: ovT, title, key, useSharp, tempo: bpm, spellKey: keySpelled, ...(composer ? { composer } : {}) });
      const r = await window.FamilyInbox.sendToHub(chart, { source: "tab-translator-pro", hub });
      if (!r.ok) showToast({ tone: "error", text: r.reason, action: { label: "Retry", fn: () => saveToHub() } });
      else if (r.hubOpen) showToast({ text: "Saved. Switch to your Band Maverick Pro tab to add it to the song." });
      else window.location.assign(r.url);
    } catch (e) { showToast({ tone: "error", text: "Couldn't save to Band Maverick Pro: " + ((e && e.message) || e), action: { label: "Retry", fn: () => saveToHub() } }); }
    setHubBusy(false);
  };
  const bump = (d) => setSemis((s) => Math.max(-11, Math.min(11, s + d)));
  // a setlist item's transpose (WO-6): applied when the item opens
  useEffect(() => { if (semisReq && typeof semisReq.value === "number") setSemis(Math.max(-11, Math.min(11, semisReq.value))); }, [semisReq && semisReq.n]); // eslint-disable-line
  const doPrint = async () => {
    try { const [l, d] = await Promise.all([loadSVGuitar().catch(() => null), loadChordDictionary().catch(() => null)]); setPrintLib(l); setPrintDict(d); } catch (_) { /* diagrams optional */ }
    setPrinting(true);
    setTimeout(() => {
      const st = document.createElement("style"); st.id = "tdp-page-style";
      st.textContent = `@page { size: ${paper === "letter" ? "letter" : "A4"} portrait; margin: 12mm 11mm 14mm; @bottom-right { content: counter(page) " / " counter(pages); font: 9px sans-serif; color: #666; } }`;
      document.head.appendChild(st); document.body.classList.add("tdp-printing");
      // the page MARGINS are painted from the root's background: white paper, restored after
      // (index.html declares color-scheme: dark, which makes the browser paint the page canvas dark)
      const html = document.documentElement, prevBg = html.style.background, prevBodyBg = document.body.style.background, prevCs = html.style.colorScheme;
      html.style.background = "#fff"; document.body.style.background = "#fff"; html.style.colorScheme = "light";
      const done = () => { document.body.classList.remove("tdp-printing"); html.style.background = prevBg; document.body.style.background = prevBodyBg; html.style.colorScheme = prevCs; const x = document.getElementById("tdp-page-style"); if (x) x.remove(); setPrinting(false); window.removeEventListener("afterprint", done); };
      window.addEventListener("afterprint", done);
      try { window.print(); } catch (_) { done(); }
    }, 450);
  };
  const [imgDone, setImgDone] = useState(false);
  const copyImage = async () => {
    try {
      const svg = scoreToGridSVG(tscore, { title: String(title || "Chart").replace(/\.[^.]+$/, ""), subtitle: [key ? `key ${kName(key)}` : "", `♩=${Math.round(bpm)}`, (tscore.timeSig || [4, 4]).join("/")].filter(Boolean).join(" · "), overrides: ovT });
      const img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
      const cv = document.createElement("canvas"); cv.width = img.width * 2; cv.height = img.height * 2;
      const g = cv.getContext("2d"); g.scale(2, 2); g.drawImage(img, 0, 0); URL.revokeObjectURL(url);
      const blob = await new Promise((res) => cv.toBlob(res, "image/png"));
      const base = (title || "chart").replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_") || "chart";
      if (navigator.clipboard && window.ClipboardItem && navigator.clipboard.write) { try { await navigator.clipboard.write([new window.ClipboardItem({ "image/png": blob })]); setImgDone(true); setTimeout(() => setImgDone(false), 1500); return; } catch (_) { /* fall through */ } }
      await shareOrDownload(blob, `${base}.png`, "image/png"); setImgDone(true); setTimeout(() => setImgDone(false), 1500);
    } catch (_) { setImgDone(false); }
  };
  const share = async () => {
    if (!exp) return;
    const ext = exp.fmt === "abc" ? abcExt : (_EXPORT_EXT[exp.fmt] || "txt");
    const mime = exp.fmt === "abc" ? abcMimeFor(abcExt).split(";")[0] : (_EXPORT_MIME[exp.fmt] || "text/plain");
    const base = (title || "chart").replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_").replace(/^_+|_+$/g, "") || "chart";
    await shareOrDownload(exp.bytes || exp.text, `${base}.${ext}`, mime);
  };

  // how many chart settings differ from their defaults — shown on the ⚙ button so a hidden setting is never invisible
  const settingsChanged = [showRoman, !!keyOv, simplify !== !!(autoSimplify && (melodic || rawScore.merged)), !!level, arrange !== "off", practice].filter(Boolean).length;
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, fontSize: TYPE.xs, color: C.dim, margin: "14px 0 6px" }}>
        <span style={{ color: C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 220 }}>{title}</span>
        <span>{meta}{semis ? ` · ${semis > 0 ? "+" : ""}${semis} st` : ""}{simplify && !lvl ? " · 1 chord/bar" : ""}
          {key ? <> · key <b style={{ color: key.manual ? C.green : C.dim }}>{kName(key)}</b>
            {key.manual ? " (set)" : ` (${Math.round(key.confidence * 100)}%)`}</> : null}</span>
      </div>
      {describe && describe.tags.length > 0 && (
        <div className="no-print" title="a local read of this chart (the music skill's `describe`, on-device)"
          style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 5, margin: "0 0 8px", fontSize: TYPE.xs, color: C.dim }}>
          <span style={{ letterSpacing: 1.5, textTransform: "uppercase", color: C.dim }}>{describe.complexity} · {describe.uniqueChords} chord{describe.uniqueChords === 1 ? "" : "s"}</span>
          {describe.tags.map((t, i) => (
            <span key={i} style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 999, padding: "1px 8px", color: C.dim, whiteSpace: "nowrap" }}>{t}</span>
          ))}
        </div>
      )}
      {/* Redesign step 2 (UX review #5 #9, 2026-11-27): four everyday controls stay in one row pinned while the chart
          scrolls — View, Transpose, Play, and the two doors: ⚙ Chart settings (names / arrangement / practice) and
          ⇪ Share (every export, ordered by what it is for). Everything that was in the old 40-control toolbar is still
          one tap away; nothing was removed. */}
      {/* the pinned block holds the toolbar AND its open panel, so a panel opened far down the chart opens on screen
          (Codex on #163); the panel scrolls inside itself so it can't cover the whole screen */}
      {/* the main output first (FAMILY-DESIGN §3): a chart read off a page goes to Chord Sheet Maker Pro in one tap — it
          was only inside ⇪ Share, so the one visible way on was "Link a recording", which isn't needed */}
      {proFirst && (
        <div className="no-print" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <button onClick={sendToPro} data-pro-first style={{ ...chip(C), padding: "8px 16px", borderColor: C.amber, background: C.amber, color: C.bg, fontWeight: 700 }}>{sent ? "Opening Chord Sheet Maker Pro…" : "Open in Chord Sheet Maker Pro →"}</button>
          <span style={{ fontSize: TYPE.xs, color: C.dim }}>the chart as you see it — key, your edits and sections included</span>
        </div>
      )}
      <div className="no-print tdp-chart-toolbar" style={{ position: "sticky", top: 0, zIndex: 6, background: C.bg, marginBottom: 8 }}>
      <div role="toolbar" aria-label="Chart"
        style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, padding: "6px 0", borderBottom: `1px solid ${C.border}` }}>
        <span role="tablist" aria-label="View" style={{ display: "inline-flex", flexWrap: "wrap", gap: 4 }}>
        {[["chart", "Chart"], ["grid", "Grid"], ["tab", "Tab"], ["edit", "Notes"], ["lyrics", "Lyrics"]].map(([v, lbl]) => (
          <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} style={{ ...chip(C), padding: "3px 9px", borderColor: view === v ? C.amber : C.border, color: view === v ? C.amber : C.dim }}>{lbl}</button>
        ))}
        </span>
        {view === "chart" && (
          <button aria-pressed={editMode} onClick={() => { setEditMode((m) => !m); setEditKey(""); }}
            style={{ ...chip(C), padding: "3px 9px", borderColor: editMode ? C.green : C.border, color: editMode ? C.green : C.dim }}>{editMode ? "✓ Editing" : <><Ico n="write" />{" Edit"}</>}</button>
        )}
        <span role="group" aria-label="Transpose" style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
          <button onClick={() => bump(-1)} aria-label="Transpose down" style={{ ...chip(C), padding: "3px 8px" }}>−</button>
          {/* ONE key control (2026-12-18, owner: "why would you change the key but not transpose the chords"): choosing a
              key MOVES the chart to it; − / + step a semitone. Naming the key without moving anything is the rare
              correction in Chart settings → "Written in". */}
          {key ? <KeyTransposeSelect C={C} k={key} semis={semis} setSemis={setSemis} />
            : <button onClick={() => setSemis(0)} disabled={!semis} title={semis ? "back to the written key" : "transpose"} style={{ ...chip(C), padding: "3px 6px", minWidth: 54, border: "none", background: "transparent", color: semis ? C.amber : C.dim }}>{semis ? `${semis > 0 ? "+" : ""}${semis} st` : "key ±0"}</button>}
          <button onClick={() => bump(1)} aria-label="Transpose up" style={{ ...chip(C), padding: "3px 8px" }}>+</button>
        </span>
        <span role="group" aria-label="Playback" style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
          <button onClick={togglePlay} title={playing ? "stop" : "play the chart"}
            style={{ ...chip(C), padding: "3px 12px", borderColor: playing ? C.green : C.amber, color: playing ? C.green : C.amber, fontWeight: 600 }}>{playing ? <><Ico n="stop" />{" Stop"}</> : <><Ico n="play" />{" Play"}</>}</button>
          <button onClick={() => bumpBpm(-5)} aria-label="Slower" style={{ ...chip(C), padding: "3px 8px" }}>−</button>
          <span style={{ fontSize: TYPE.xs, minWidth: 46, textAlign: "center", color: C.dim }} title={score.tempoMap ? "this chart follows the performance's tempo map; ♩= scales it" : undefined}>♩={score.tempoMap ? "~" : ""}{Math.round(bpm * 10) / 10}</span>
          <button onClick={() => bumpBpm(5)} aria-label="Faster" style={{ ...chip(C), padding: "3px 8px" }}>+</button>
        </span>
        <span style={{ marginLeft: "auto", display: "inline-flex", gap: 6 }}>
          <button aria-expanded={panel === "settings"} aria-controls="tdp-chart-settings" onClick={() => setPanel((p) => (p === "settings" ? null : "settings"))}
            style={{ ...chip(C), padding: "3px 10px", borderColor: panel === "settings" ? C.amber : C.border, color: panel === "settings" || settingsChanged ? C.amber : C.dim }}><Ico n="settings" /> Settings{settingsChanged ? ` · ${settingsChanged}` : ""}</button>
          <button aria-expanded={panel === "share"} aria-controls="tdp-chart-share" onClick={() => setPanel((p) => (p === "share" ? null : "share"))}
            style={{ ...chip(C), padding: "3px 12px", borderColor: C.amber, color: panel === "share" ? C.bg : C.amber, background: panel === "share" ? C.amber : C.bg, fontWeight: 600 }}><Ico n="share" /> Share</button>
        </span>
      </div>

      {panel === "settings" && (
        <div id="tdp-chart-settings" className="no-print" role="region" aria-label="Chart settings"
          style={{ background: C.panel, border: `1px solid ${C.border}`, borderTop: "none", borderRadius: "0 0 10px 10px", padding: "10px 12px", display: "grid", gap: 10, maxHeight: "min(60vh, 560px)", overflowY: "auto", overscrollBehavior: "contain" }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: TYPE.xs, letterSpacing: 2, color: C.dim, minWidth: 110 }}>CHORD NAMES</span>
            <button aria-pressed={showRoman} onClick={() => { if (!showRoman) { setShowRoman(true); setNashville(false); } else if (!nashville) setNashville(true); else { setShowRoman(false); setNashville(false); } }} title={key ? `key of ${kName(key)} · tap again for Nashville numbers` : "key analysis"}
              style={{ ...chip(C), padding: "3px 9px", borderColor: showRoman ? C.amber : C.border, color: showRoman ? C.amber : C.dim }}>{showRoman ? (nashville ? "1·5·6m" : "I·V·vi") : "I·V·vi"}</button>
            <KeyPicker C={C} value={keyOv} onChange={setKeyOv} cands={keyCands} autoKey={autoKey} useSharp={useSharp} semis={keyShift} />
            {vocabPicker && <ChordVocabPicker C={C} value={vocab} onChange={setVocab} sixNine={sixNine} onSixNine={setSixNine} />}
            {useSharp && (
              <select value={spelling} onChange={(e) => setSpelling(e.target.value)} aria-label="Spelling" title="for key: Dbmaj7 in F minor, G#m in E · family: always C# Eb F# Ab Bb"
                style={{ ...chip(C), padding: "3px 9px", borderColor: C.border, color: C.dim, background: C.raised, cursor: "pointer" }}>
                <option value="key">Spell for key</option>
                <option value="family">Spell C# Eb F# Ab Bb</option>
              </select>
            )}
          </div>
          {Object.keys(overrides || {}).length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: TYPE.xs, letterSpacing: 2, color: C.dim, minWidth: 110 }}>YOUR EDITS</span>
              <span style={{ fontSize: TYPE.xs, color: C.green }}><Ico n="write" /> {Object.keys(overrides).length} chord{Object.keys(overrides).length === 1 ? "" : "s"} changed by hand</span>
              <button onClick={() => { const before = overrides; setOverrides({}); showToast({ text: `Cleared ${Object.keys(before).length} chord edit${Object.keys(before).length === 1 ? "" : "s"} — back to the chords as read.`, action: { label: "Undo", fn: () => setOverrides(before) } }); }}
                style={{ ...chip(C), padding: "3px 9px" }}>Clear all chord edits</button>
            </div>
          )}
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: TYPE.xs, letterSpacing: 2, color: C.dim, minWidth: 110 }}>ARRANGEMENT</span>
            <button aria-pressed={simplify} onClick={() => setSimplify((s) => !s)} title="aggregate each bar's notes into one chord (for dense transcriptions)"
              style={{ ...chip(C), padding: "3px 9px", borderColor: simplify ? C.green : C.border, color: simplify ? C.green : C.dim }}>{simplify ? "1 chord/bar" : "Simplify"}</button>
            <select value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Playing level" title="a playing level: Beginner = triads, one chord per bar, quarter strums, open-chord key (+ capo) · Intermediate = 7ths + inversions, eighths · Advanced = the full Pro chart"
              style={{ ...chip(C), padding: "3px 9px", borderColor: level ? C.amber : C.border, color: level ? C.amber : C.dim, background: C.raised, cursor: "pointer" }}>
              <option value="">Level: as written</option>
              {ARRANGEMENT_LEVELS.map((l) => <option key={l} value={l}>Level: {l[0].toUpperCase() + l.slice(1)}</option>)}
            </select>
            <select value={arrange} disabled={!!lvl} onChange={(e) => setArrange(e.target.value)} aria-label="Rhythm" title="stamp a strum/comping rhythm across each bar (exports as CSMPN/CSML slash-rhythm)"
              style={{ ...chip(C), padding: "3px 9px", borderColor: arrange !== "off" ? C.amber : C.border, color: arrange !== "off" ? C.amber : C.dim, background: C.raised, cursor: "pointer" }}>
              <option value="off">Arrange…</option>
              <option value="block">↳ Block (sustain)</option>
              <option value="quarters">↳ Quarters</option>
              <option value="eighths">↳ Eighths</option>
              <option value="shuffle">↳ Shuffle</option>
              <option value="sixteenths">↳ Sixteenths</option>
              <option value="skank">↳ Skank (off-beat)</option>
            </select>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: TYPE.xs, letterSpacing: 2, color: C.dim, minWidth: 110 }}>PRACTICE</span>
            <button aria-pressed={practice} onClick={() => { stopPlay(); setPractice((v) => !v); }} title="loop bars, slow down without changing pitch, metronome, count-in, wait-for-me coach"
              style={{ ...chip(C), padding: "4px 10px", borderColor: practice ? C.green : C.border, color: practice ? C.green : C.amber }}><Ico n="target" /> Practice</button>
            <label style={{ ...chip(C), padding: "4px 10px", cursor: "pointer", display: "inline-flex", alignItems: "center" }}>
              <Ico n="perform" /> Reference audio
              <input type="file" onChange={attachRef} style={{ display: "none" }} />
            </label>
            <span style={{ fontSize: TYPE.xs, color: C.dim }}>play a recording with the chart following it</span>
          </div>
        </div>
      )}

      {panel === "share" && (
        <div id="tdp-chart-share" className="no-print" role="region" aria-label="Share"
          style={{ background: C.panel, border: `1px solid ${C.border}`, borderTop: "none", borderRadius: "0 0 10px 10px", padding: "10px 12px", display: "grid", gap: 10, maxHeight: "min(60vh, 560px)", overflowY: "auto", overscrollBehavior: "contain" }}>
          <button onClick={sendToPro} title="Open this chart in Chord Sheet Maker Pro (native CSMPN handoff)"
            style={{ textAlign: "left", display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: 12, border: "none", background: sent ? C.green : C.amber, color: C.bg, cursor: "pointer", fontFamily: "inherit" }}>
            <span aria-hidden style={{ fontSize: 18 }}><Ico n="perform" /></span>
            <span style={{ display: "grid", gap: 2 }}>
              <b style={{ fontSize: TYPE.md }}>{sent ? "Opening Chord Sheet Maker Pro…" : "Open in Chord Sheet Maker Pro"}</b>
              <span style={{ fontSize: TYPE.xs }}>fake-book layout, slash rhythm, setlists — your edits, fingerings and rhythm go with it</span>
            </span>
          </button>
          <button onClick={saveToHub} disabled={hubBusy} title="Add this chart to a song in Band Maverick Pro, for Stage Mode"
            style={{ textAlign: "left", display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: 12, border: `1px solid ${C.border}`, background: C.bg, color: C.text, cursor: "pointer", fontFamily: "inherit" }}>
            <span aria-hidden style={{ fontSize: 18, color: C.cyan }}>↩</span>
            <span style={{ display: "grid", gap: 2 }}>
              <b style={{ fontSize: 13, color: C.text }}>{hubBusy ? "Saving to Band Maverick Pro…" : "Save to Band Maverick Pro"}</b>
              <span style={{ fontSize: TYPE.xs, color: C.dim }}>{hub ? "adds this chart to the song it came from" : "adds this chart to a song in your band"}, ready for Stage Mode</span>
            </span>
          </button>
          <button onClick={sendToEditor} title="Edit this tab by hand in Chord Sheet Maker (Write): frets, lengths, techniques, bars"
            style={{ textAlign: "left", display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: 12, border: `1px solid ${editSent ? C.green : C.border}`, background: C.bg, color: C.text, cursor: "pointer", fontFamily: "inherit" }}>
            <span aria-hidden style={{ fontSize: 18, color: editSent ? C.green : C.cyan }}><Ico n="write" /></span>
            <span style={{ display: "grid", gap: 2 }}>
              <b style={{ fontSize: 13, color: editSent ? C.green : C.text }}>{editSent ? "Opening Chord Sheet Maker…" : "Edit in Chord Sheet Maker"}</b>
              <span style={{ fontSize: TYPE.xs, color: C.dim }}>fix the tab by hand — this part as the Tab view shows it, with its strings and techniques</span>
            </span>
          </button>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            <button onClick={doPrint} title="print this view, or save it as a PDF (iOS: share sheet → Save as PDF): header, the chords used as diagrams, the chart / grid / lyrics / tab"
              style={{ ...chip(C), padding: "4px 12px", borderColor: printing ? C.green : C.border, color: printing ? C.green : C.text }}><Ico n="print" /> Print / PDF</button>
            <select value={paper} onChange={(e) => setPaper(e.target.value)} aria-label="Paper size" style={{ ...chip(C), padding: "3px 6px", background: C.raised, color: C.dim }}>
              <option value="a4">A4</option><option value="letter">Letter</option>
            </select>
            <button onClick={copyImage} title="the chord chart as a PNG — on the clipboard where the browser allows, else the share sheet / a download"
              style={{ ...chip(C), padding: "4px 12px", color: imgDone ? C.green : C.text, borderColor: imgDone ? C.green : C.border }}>{imgDone ? "image ✓" : "⧉ Image"}</button>
          </div>
          {SHARE_GROUPS.map((g) => {
            const rows = g.items.map(([f, lbl, head, desc]) => (
              <button key={f} onClick={() => { doExport(f); setPanel(null); }} aria-label={lbl} title={desc}
                style={{ textAlign: "left", display: "flex", alignItems: "center", gap: 10, padding: "6px 4px", border: "none", borderBottom: `1px solid ${C.raised}`, background: "transparent", color: C.text, cursor: "pointer", fontFamily: "inherit", width: "100%" }}>
                <span style={{ flex: 1, display: "grid", gap: 1 }}>
                  <span style={{ fontSize: 13 }}>{head}</span>
                  <span style={{ fontSize: TYPE.xs, color: C.dim }}>{desc}</span>
                </span>
                <span style={{ fontSize: TYPE.xs, color: exp && exp.fmt === f ? C.amber : C.dim, border: `1px solid ${exp && exp.fmt === f ? C.amber : C.border}`, borderRadius: 8, padding: "2px 7px", whiteSpace: "nowrap" }}>{lbl}</span>
              </button>
            ));
            return g.advanced
              ? <details key={g.title}><summary style={{ cursor: "pointer", fontSize: TYPE.xs, letterSpacing: 2, color: C.dim }}>{g.title}</summary><div style={{ marginTop: 4 }}>{rows}</div></details>
              : <div key={g.title}><div style={{ fontSize: TYPE.xs, letterSpacing: 2, color: C.dim, marginBottom: 2 }}>{g.title}</div>{rows}</div>;
          })}
        </div>
      )}
      </div>

      {(refName || refErr) && (
        <div className="no-print" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginBottom: 10, fontSize: TYPE.xs, color: C.dim }}>
          {refName && <>
            <button onClick={toggleRef} title="play the recording with the chart highlighting in sync"
              style={{ ...chip(C), padding: "4px 12px", borderColor: refPlaying ? C.green : C.border, color: refPlaying ? C.green : C.amber }}>{refPlaying ? <><Ico n="stop" />{" Stop audio"}</> : <><Ico n="play" />{" Play with chart"}</>}</button>
            <button onClick={autoAlign} disabled={aligning} title="automatically align the recording to the chart (DTW) — no ♩= needed"
              style={{ ...chip(C), padding: "4px 12px", borderColor: alignSegs ? C.green : C.border, color: aligning ? C.dim : alignSegs ? C.green : C.cyan }}>{aligning ? "aligning…" : alignSegs ? <><Ico n="target" />{" auto-synced ✓"}</> : <><Ico n="target" />{" Auto-align"}</>}</button>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 160 }}>{refName}</span>
            <span style={{ color: C.dim }}>{alignSegs ? "· following the recording" : "· Auto-align, or nudge ♩="}</span>
          </>}
          {refErr && <span style={{ color: C.red }}>{refErr}</span>}
        </div>
      )}
      {lvl && lvl.capo > 0 && <div className="no-print" style={{ fontSize: TYPE.xs, color: C.amber, marginBottom: 8 }} title="these are the shapes; put a capo here to sound like the record">Capo {lvl.capo} to play along with the record.</div>}

      {practice && <PracticePlayer C={C} score={tscore} getBuffer={getBuffer} bpm={bpm} onPlayKey={setPlayKey} />}

      {autoSimplify && melodic && !simplify && <MelodicNudge C={C} onSimplify={() => setSimplify(true)} />}

      {printing && <PrintSheet score={tscore} title={title} keyLabel={key ? kName(key) : ""} bpm={bpm} view={view === "edit" ? "chart" : view} overrides={ovT} musicKey={key} semis={semis} levelLabel={lvl ? `${level} level` : ""} capo={lvl ? lvl.capo : 0} lib={printLib} dict={printDict} />}
      {view === "lyrics"
        ? <LyricsSheetView C={C} score={tscore} title={title} overrides={ovT} playKey={playKey} getAudio={getAudio} getBuffer={getBuffer} bpm={bpm} exportKey={key} keySpelled={keySpelled} scoreLyrics={lyricMap} />
        : view === "edit"
        ? <NoteEditorView score={score} edit={scoreEdit} setEdit={setScoreEdit} C={C} useSharp={useSharp} playKey={playKey} getAudio={getAudio} bpm={bpm} semis={semis} />
        : view === "tab"
        ? (tabTex.error
            ? <div style={{ fontSize: 12, color: C.dim, padding: "10px 4px" }}>{tabTex.error}</div>
            : <>
                {simplify && <div style={{ fontSize: TYPE.xs, color: C.dim, marginBottom: 6 }}>The tab shows every note as written — <b>1 chord/bar</b> only simplifies the Chart and Grid views.</div>}
                <div className={printing ? "tdp-print-keep" : undefined}><TabView tex={tabTex.text} title={title} C={C} /></div>
              </>)
        : view === "chart"
        ? <LeadSheetView score={tscore} C={C} overrides={ovT} setOverrides={setOverridesT} editMode={editMode}
            editKey={editKey} setEditKey={setEditKey} draft={draft} setDraft={setDraft} selKey={selKey}
            playKey={playKey} showRoman={showRoman} nashville={nashville} musicKey={key} onPick={onPick} symOf={symOf} onVoicings={setVoicingChoices} suggest={editSuggest}
            onSection={(bn, name) => setSecOv((o) => ({ ...o, [String(bn)]: name }))} />
        : <GridView score={tscore} C={C} symOf={symOf} selKey={selKey} onPick={onPick} onVoicings={setVoicingChoices} />}
      {voicingChoices && <ChordSheet key={voicingChoices.map((c) => c.symbol).join("|")} choices={voicingChoices} onClose={() => setVoicingChoices(null)} C={C} useSharp={useSharp} sequence={chordSeq}
        onRename={(k, sym, detected) => setOverridesT((o) => { const n = { ...o }; const v = (sym || "").trim(); if (!v || v === detected) delete n[k]; else n[k] = v; return n; })} />}

      <div ref={expRef} data-export-anchor />
      <ExportPanel exp={exp} setExp={setExp} C={C} bpm={bpm} semis={semis} score={tscore} share={share}
        copy={copy} download={download} copied={copied} downloaded={downloaded} extOf={(f) => (f === "abc" ? abcExt : _EXPORT_EXT[f] || "txt")}
        abcExt={abcExt} setAbcExt={setAbcExt} />
    </>
  );
}

/** Where a family app is, on the address this page is on: bandmaverickpro.com and GitHub's own use different paths. */
const familyUrl = (channel) => window.FamilyContract.channelUrl(channel, window.location.origin);

/* ---- view layer: pure presentational sub-views ----------------------------
 * ChartPanel is the CONTROLLER (state + score transforms + export/playback
 * handlers); these render its output. Splitting them keeps the panel from
 * bloating as new views (Audio/Practice, Wave 3) land — each is just another
 * sibling here, switched on `view`, with no shared-state entanglement. Pure
 * props in, JSX out — no engine internals, no own persistent state. */
/* ---- WO-6 · project library storage (browser glue; the record model is pure, in engine.tsx) ----
 * IndexedDB "ttp-projects": projects (records), setlists, and files (the fallback for source
 * bytes, and for the session's bytes on Safari < 26). Source bytes prefer OPFS (projects/<id>.bin)
 * where the main thread can write it; the rules live in session-store.js. Every call is try/catch'd:
 * a library that can't open (private mode, blocked storage) simply shows empty — it never breaks the app. */
const _PDB = "ttp-projects";
let _pdbP = null;
function _pdb() {
  if (_pdbP) return _pdbP;
  _pdbP = new Promise((res, rej) => {
    try {
      if (typeof indexedDB === "undefined") { rej(new Error("IndexedDB unavailable")); return; }
      const r = indexedDB.open(_PDB, 1);
      r.onupgradeneeded = () => { const db = r.result; for (const [n, k] of [["projects", "id"], ["setlists", "id"]]) if (!db.objectStoreNames.contains(n)) db.createObjectStore(n, { keyPath: k }); if (!db.objectStoreNames.contains("files")) db.createObjectStore("files"); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error("IndexedDB blocked"));
    } catch (e) { rej(e); }
  });
  _pdbP.catch(() => { _pdbP = null; });
  return _pdbP;
}
async function _ptx(store, mode, fn) {
  const db = await _pdb();
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode), r = fn(t.objectStore(store)); let out;
    if (r) r.onsuccess = () => { out = r.result; };
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  });
}
const projectsAll = () => _ptx("projects", "readonly", (s) => s.getAll()).then((a) => (a || []).filter(isProjectRecord)).catch(() => []);
const projectPut = (r) => _ptx("projects", "readwrite", (s) => s.put(r)).catch(() => null);
const projectDel = (id) => _ptx("projects", "readwrite", (s) => s.delete(id)).catch(() => null);
const setlistsAll = () => _ptx("setlists", "readonly", (s) => s.getAll()).then((a) => (a || []).filter((x) => x && Array.isArray(x.items))).catch(() => []);
const setlistPut = (x) => _ptx("setlists", "readwrite", (s) => s.put(x)).catch(() => null);
const setlistDel = (id) => _ptx("setlists", "readwrite", (s) => s.delete(id)).catch(() => null);
// library source bytes: OPFS where the main thread can write it, else IndexedDB (session-store.js)
const projectFilePut = (id, bytes) => sessionStore.projectFilePut(id, bytes);
const projectFileGet = (id, rec) => sessionStore.projectFileGet(id, rec && rec.bytes ? { size: rec.bytes, hash: rec.hash || "" } : undefined);
const projectFileDel = (id) => sessionStore.projectFileDel(id);
/* ✕ Cancel + "may have stalled" note for an ML model job (audit 2026-11-18 m6). `model` is the published
 * loader function (window.TTP_GUITAR_MODEL …); its .cancel() ends the worker and the job's promise
 * rejects with err.cancelled. `stall` is the seconds of silence the loader reported (onStall), or 0. */
function JobCancel({ C, model, stall, label = "this job", verb = "Cancel" }) {
  const can = model && typeof model.cancel === "function";
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginLeft: 8 }}>
      {can && <button onClick={() => { try { model.cancel(); } catch (_) { /* already finished */ } }} style={{ font: "inherit", fontSize: TYPE.xs, padding: "2px 9px", borderRadius: 8, border: `1px solid ${C.red}`, background: "transparent", color: C.red, cursor: "pointer" }}><Ico n="close" /> {verb}</button>}
      {stall > 0 && <span style={{ fontSize: TYPE.xs, color: C.amber }}>No progress for {Math.round(stall / 60)} min — {label} may have stalled (a phone pauses work when the screen locks). Cancel and try a shorter section, or keep waiting.</span>}
    </span>
  );
}
const isCancelled = (e) => !!(e && e.cancelled);
/* Write the csm:edit:v1 envelope. One ~5 MB localStorage quota is shared by the whole origin (WebKit counts
 * ~2 bytes per character); a tab that doesn't fit gets a message instead of a silent failure. */
function writeEditHandoff(env) {
  try { localStorage.setItem(EDIT_HANDOFF_KEY, JSON.stringify(env)); return { ok: true }; }
  catch (e) {
    const quota = e && (e.name === "QuotaExceededError" || e.code === 22 || /quota/i.test(String(e.message)));
    return { ok: false, message: quota ? "This tab is too large for the browser storage this site shares with Chord Sheet Maker. Export AlphaTex and open that file there instead." : "Couldn't hand the tab to Chord Sheet Maker: " + ((e && e.message) || e) };
  }
}
/* Write the csm:handoff:v1 envelope (audit 2026-11-18 m3). localStorage is ONE ~5 MB quota shared by every
 * app on quantumq1981.github.io, and WebKit counts ~2 bytes per character, so a large chart can fail to
 * fit. On a quota error drop what the receiver can live without — the MusicXML fallback, then the extra
 * parts — and retry; if it still doesn't fit, return a message for the user instead of failing silently.
 * → { ok: true, dropped: [...] } | { ok: false, message } */
function writeProHandoff(env) {
  const tries = [env];
  if (env.formats && env.formats.musicxml) tries.push({ ...env, formats: { ...env.formats, musicxml: undefined } });
  if (env.parts) tries.push({ ...tries[tries.length - 1], parts: undefined });
  for (let i = 0; i < tries.length; i++) {
    try {
      localStorage.setItem("csm:handoff:v1", JSON.stringify(tries[i]));
      const dropped = [];
      if (env.formats && env.formats.musicxml && !tries[i].formats.musicxml) dropped.push("the MusicXML copy");
      if (env.parts && !tries[i].parts) dropped.push("the separate parts");
      return { ok: true, dropped };
    } catch (e) {
      const quota = e && (e.name === "QuotaExceededError" || e.code === 22 || /quota/i.test(String(e.message)));
      if (!quota) return { ok: false, message: "Couldn't hand the chart to Chord Sheet Maker Pro: " + ((e && e.message) || e) };
    }
  }
  return { ok: false, message: "This chart is too large for the browser storage this site shares with Chord Sheet Maker Pro. Export CSMPN (or MusicXML) and import that file in Pro instead." };
}
/* Decode audio bytes (one file, or several on one context) and ALWAYS close the AudioContext — iOS caps
 * how many can be open, so a context leaked by a failed decode made every later decode fail until the
 * page was reloaded (audit 2026-11-18 m4). Returns AudioBuffers; they stay usable after the close.
 * Always one or two channels: every reader, player and split here takes the first pair, and in a surround recording the
 * voice or the guitar may be in the centre alone (Codex, PR #219). */
async function decodeAudioBytes(list) {
  const AC = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
  if (!AC) throw new Error("Web Audio isn't available in this browser.");
  const one = !Array.isArray(list), abs = one ? [list] : list, ctx = new AC(), out = [];
  try {
    for (const ab of abs) out.push(await new Promise((res, rej) => { const p = ctx.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); }));
  } finally { try { const c = ctx.close(); if (c && c.catch) c.catch(() => {}); } catch (_) { /* already closed */ } }
  const pair = out.map((b) => {
    if (b.numberOfChannels <= 2) return b;
    const to = new AudioBuffer({ length: b.length, numberOfChannels: 2, sampleRate: b.sampleRate });
    foldToStereo(Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c))).forEach((x, c) => to.copyToChannel(x, c));
    return to;
  });
  return one ? pair[0] : pair;
}
/* Hand a file to the share sheet (iOS / Android / desktop Safari), else download it. */
async function shareOrDownload(data, filename, mime) {
  try {
    if (typeof File !== "undefined" && navigator.share && navigator.canShare) {
      const file = new File([data], filename, { type: mime || "application/octet-stream" });
      if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: filename }); return "shared"; }
    }
  } catch (e) { if (e && e.name === "AbortError") return "cancelled"; }
  try {
    const url = URL.createObjectURL(new Blob([data], { type: mime || "application/octet-stream" })), a = document.createElement("a");
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    return "downloaded";
  } catch (_) { return "failed"; }
}

/* ---- WO-6 · library + setlists ---- */
/* library writes that finish an Undo toast run one after another, each on the stores as they are when it starts */
let _libChain = Promise.resolve();
const _libSerial = (fn) => (_libChain = _libChain.then(() => fn()).catch((e) => console.error(e)));

function LibraryPanel({ C, onOpen, currentId, onDeleted }) {
  const [recs, setRecs] = useState(null);
  const [sets, setSets] = useState([]);
  const [q, setQ] = useState("");
  const [tag, setTag] = useState("");
  const [sort, setSort] = useState("updated");
  const [msg, setMsg] = useState("");
  const bundleRef = useRef(null);
  const refresh = async () => { setRecs(await projectsAll()); setSets(await setlistsAll()); };
  useEffect(() => { refresh(); }, []);
  const list = useMemo(() => (recs ? searchProjects(recs, { q, tags: tag ? [tag] : [], sort }) : []), [recs, q, tag, sort]);
  const tags = useMemo(() => (recs ? projectTags(recs) : []), [recs]);
  const byId = useMemo(() => new Map((recs || []).map((r) => [r.id, r])), [recs]);
  /* UX review #13: rename / tags / new setlist ask in place (InlineField), not with window.prompt */
  const [ask, setAsk] = useState(null);   // { kind: "rename" | "tags" | "setlist", id?, value }
  const editTags = (r) => setAsk({ kind: "tags", id: r.id, value: r.tags.join(", ") });
  const rename = (r) => setAsk({ kind: "rename", id: r.id, value: r.title });
  const saveAsk = async (v) => {
    const a = ask; setAsk(null); if (!a) return;
    if (a.kind === "setlist") { const n = v.trim(); if (n) await setlistPut(createSetlist(n)); refresh(); return; }
    const r = (recs || []).find((x) => x.id === a.id); if (!r) return;
    if (a.kind === "rename") { const t = v.trim(); if (t) await projectPut({ ...r, title: t.slice(0, 200), updatedAt: Date.now() }); }
    else await projectPut(makeProjectRecord({ ...r, tags: v.split(","), createdAt: r.createdAt }));
    refresh();
  };
  const dup = async (r) => { const b = await projectFileGet(r.id, r); const n = makeProjectRecord({ ...r, id: undefined, title: r.title + " (copy)", createdAt: undefined }); if (b) await projectFilePut(n.id, b); await projectPut(n); refresh(); };
  // delete = hide now, really delete when the Undo toast ends (UX review #13; the bytes stay until then)
  const [gone, setGone] = useState(() => new Set());
  const hide = (id, on) => setGone((g) => { const n = new Set(g); on ? n.add(id) : n.delete(id); return n; });
  // commits read the CURRENT stores (never a snapshot from when the toast opened: two deletes, or a setlist edit made
  // inside the Undo window, would be overwritten) and run one at a time (_libSerial)
  const del = (r) => {
    hide(r.id, true);
    showToast({ text: `Deleted “${r.title}”.`, action: { label: "Undo", fn: () => hide(r.id, false) },
      onCommit: () => _libSerial(async () => {
        await projectDel(r.id); await projectFileDel(r.id);
        if (onDeleted) onDeleted(r);
        const alive = (await projectsAll()).map((x) => x.id);
        for (const s of await setlistsAll()) if (s.items.some((it) => it.projectId === r.id)) await setlistPut(setlistPrune(s, alive));
        hide(r.id, false); refresh();
      }) });
  };
  const delSet = (s) => {
    hide(s.id, true);
    showToast({ text: `Deleted the setlist “${s.name}”.`, action: { label: "Undo", fn: () => hide(s.id, false) },
      onCommit: () => _libSerial(async () => { await setlistDel(s.id); hide(s.id, false); refresh(); }) });
  };
  const bundle = async (r) => { const b = await projectFileGet(r.id, r); const zip = exportProjectBundle(r, { source: b }); const how = await shareOrDownload(zip, `${r.title.replace(/[^\w.-]+/g, "_") || "project"}.ttp.zip`, "application/zip"); setMsg(how === "shared" ? "Bundle shared." : how === "downloaded" ? "Bundle saved." : ""); };
  const importBundle = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = ""; if (!f) return;
    try { const { project, source } = await importProjectBundle(new Uint8Array(await f.arrayBuffer())); if (source) await projectFilePut(project.id, source.bytes); await projectPut(project); setMsg(`Imported “${project.title}”.`); refresh(); }
    catch (err) { setMsg(err && err.message ? err.message : "Couldn't import that bundle."); }
  };
  const newSet = () => setAsk({ kind: "setlist", value: "Gig" });
  const addTo = async (setId, r) => { const s = sets.find((x) => x.id === setId); if (!s) return; await setlistPut(setlistAdd(s, r.id)); refresh(); setMsg(`Added to ${s.name}.`); };
  const upd = async (s) => { await setlistPut(s); refresh(); };
  const fmtDate = (t) => { try { return new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" }); } catch (_) { return ""; } };
  const ch = (on, col) => ({ ...chip(C), padding: "3px 9px", borderColor: on ? col || C.amber : C.border, color: on ? col || C.amber : C.dim });
  return (
    <section className="panel-rise" style={{ background: C.panel, border: `1px solid ${C.border}`, borderRadius: 16, padding: 16 }}>
      <SectionLabel C={C}>LIBRARY · every chart you open is kept on this device</SectionLabel>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginBottom: 10 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="search title, artist, key, tag…" aria-label="search"
          style={{ flex: "1 1 180px", minWidth: 0, background: C.bg, color: C.text, border: `1px solid ${C.border}`, borderRadius: 12, padding: "6px 10px", fontSize: 12, fontFamily: "inherit" }} />
        <select value={sort} onChange={(e) => setSort(e.target.value)} style={{ ...chip(C), padding: "4px 6px", background: C.raised, color: C.dim }}>
          <option value="updated">recent</option><option value="title">title</option><option value="key">key</option><option value="bpm">tempo</option><option value="created">added</option>
        </select>
        <button onClick={() => bundleRef.current && bundleRef.current.click()} style={ch(false)}><Ico n="upload" /> Import bundle</button>
        <input ref={bundleRef} type="file" onChange={importBundle} style={{ display: "none" }} />
      </div>
      {tags.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 10 }}>
        <button onClick={() => setTag("")} aria-pressed={!!(!tag)} style={ch(!tag)}>all</button>
        {tags.map((t) => <button key={t.tag} onClick={() => setTag(tag === t.tag ? "" : t.tag)} aria-pressed={!!(tag === t.tag)} style={ch(tag === t.tag, C.amber)}>#{t.tag} {t.count}</button>)}
      </div>}
      {msg && <div style={{ fontSize: TYPE.xs, color: C.cyan, marginBottom: 8 }}>{msg}</div>}
      {recs === null ? <div style={{ fontSize: 12, color: C.dim }}>loading…</div> : !recs.length ? (
        <div style={{ fontSize: 12, color: C.dim, lineHeight: 1.6 }}>Nothing here yet. Open a PDF, Guitar Pro, MusicXML, MIDI or audio file and it's added automatically — with its chord edits, note edits and key.</div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {list.filter((r) => !gone.has(r.id)).map((r) => (
            <div key={r.id} style={{ border: `1px solid ${r.id === currentId ? C.amber : C.border}`, borderRadius: 12, padding: "8px 10px", background: C.bg }}>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: 8 }}>
                <b style={{ color: C.text, fontSize: 13, cursor: "pointer" }} onClick={() => onOpen(r)}>{r.title}</b>
                {r.artist && <span style={{ fontSize: TYPE.xs, color: C.dim }}>{r.artist}</span>}
                <span style={{ fontSize: TYPE.xs, color: C.dim, marginLeft: "auto" }}>{r.kind}{r.key ? ` · ${r.key}` : ""}{r.bpm ? ` · ♩=${r.bpm}` : ""}{r.bars ? ` · ${r.bars} bars` : ""} · {fmtDate(r.updatedAt)}</span>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 6, alignItems: "center" }}>
                <button onClick={() => onOpen(r)} style={ch(true, C.green)}>Open</button>
                <button onClick={() => rename(r)} style={ch(false)}>rename</button>
                <button onClick={() => editTags(r)} style={ch(false)}>#tags{r.tags.length ? `: ${r.tags.join(" ")}` : ""}</button>
                <button onClick={() => dup(r)} style={ch(false)}>duplicate</button>
                <button onClick={() => bundle(r)} title="the file + its edits as one .ttp.zip — share it or move it to another device" style={ch(false)}><Ico n="download" /> bundle</button>
                {sets.length > 0 && <select value="" onChange={(e) => e.target.value && addTo(e.target.value, r)} style={{ ...chip(C), padding: "3px 6px", background: C.raised, color: C.dim }}>
                  <option value="">+ setlist…</option>{sets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>}
                <button onClick={() => del(r)} style={{ ...ch(false), color: C.red }}>delete</button>
              </div>
              {ask && ask.id === r.id && <InlineField key={ask.kind} C={C} label={ask.kind === "rename" ? "Title" : "Tags (comma separated)"} initial={ask.value} onSave={saveAsk} onCancel={() => setAsk(null)} />}
            </div>
          ))}
          {!list.filter((r) => !gone.has(r.id)).length && <div style={{ fontSize: 12, color: C.dim }}>No project matches.</div>}
        </div>
      )}
      <div style={{ marginTop: 18 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <SectionLabel C={C} style={{ margin: 0 }}>SETLISTS</SectionLabel>
          <button onClick={newSet} style={ch(false)}>＋ New setlist</button>
        </div>
        {ask && ask.kind === "setlist" && <InlineField C={C} label="Setlist name" initial={ask.value} saveLabel="Create" onSave={saveAsk} onCancel={() => setAsk(null)} />}
        {sets.filter((s) => !gone.has(s.id)).map((s) => (
          <div key={s.id} style={{ border: `1px solid ${C.border}`, borderRadius: 12, padding: "8px 10px", marginBottom: 8, background: C.bg }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <b style={{ color: C.text, fontSize: 13 }}>{s.name}</b><span style={{ fontSize: TYPE.xs, color: C.dim }}>{s.items.length} songs</span>
              <button onClick={() => s.items.length && onOpen(byId.get(s.items[0].projectId), { setlist: s, index: 0 })} disabled={!s.items.length} style={{ ...ch(true, C.green), marginLeft: "auto" }}><Ico n="play" /> Play set</button>
              <button aria-label={`Delete the setlist ${s.name}`} onClick={() => delSet(s)} style={{ ...ch(false), color: C.red }}><Ico n="close" /></button>
            </div>
            {s.items.map((it, i) => { const r = byId.get(it.projectId); return (
              <div key={i} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 5, marginTop: 6, fontSize: TYPE.xs, color: C.dim }}>
                <span style={{ minWidth: 16 }}>{i + 1}.</span>
                <span style={{ color: r ? C.text : C.red, flex: "1 1 120px" }}>{r ? r.title : "(missing)"}</span>
                <span>transpose</span>
                <button onClick={() => upd(setlistUpdateItem(s, i, { transpose: it.transpose - 1 }))} style={ch(false)}>−</button>
                <b style={{ minWidth: 20, textAlign: "center", color: it.transpose ? C.amber : C.dim }}>{it.transpose > 0 ? "+" : ""}{it.transpose}</b>
                <button onClick={() => upd(setlistUpdateItem(s, i, { transpose: it.transpose + 1 }))} style={ch(false)}>+</button>
                <span>capo</span>
                <button onClick={() => upd(setlistUpdateItem(s, i, { capo: it.capo - 1 }))} style={ch(false)}>−</button>
                <b style={{ minWidth: 12, textAlign: "center", color: it.capo ? C.amber : C.dim }}>{it.capo}</b>
                <button onClick={() => upd(setlistUpdateItem(s, i, { capo: it.capo + 1 }))} style={ch(false)}>+</button>
                <button onClick={() => upd(setlistMove(s, i, i - 1))} disabled={!i} style={ch(false)}>▲</button>
                <button onClick={() => upd(setlistMove(s, i, i + 1))} disabled={i === s.items.length - 1} style={ch(false)}>▼</button>
                <button aria-label="Remove from the setlist" onClick={() => upd(setlistRemove(s, i))} style={{ ...ch(false), color: C.red }}><Ico n="close" /></button>
              </div>); })}
          </div>
        ))}
      </div>
      <div style={{ fontSize: TYPE.xs, color: C.dim, marginTop: 10, lineHeight: 1.5 }}>Everything stays on this device. A bundle (.ttp.zip) carries a project — its file and every edit — to another device.</div>
    </section>
  );
}

/* ---- WO-6 · print / PDF ----
 * A light, paper-friendly copy of the current view (Chart · Grid · Lyrics; the Tab view prints its own
 * alphaTab page) with a header and the chords used as diagrams, printed through window.print() — on
 * iOS that's the share sheet's "Save as PDF". Everything else on the page is hidden by the print CSS
 * (:has() keeps only the marked subtree, so no blank pages). */
const _PAPER_KEY = "ttp:paper";
const _PRINT_C = { bg: "#ffffff", panel: "#ffffff", raised: "#f3f3f3", border: "#bdbdbd", text: "#111111", dim: "#555555", amber: "#a8401a", chord: "#111111", cyan: "#0b6a73", red: "#a40000", green: "#2c6a1f" };
function PrintSheet({ score, title, keyLabel, bpm, view, overrides, musicKey, semis, levelLabel, capo, lib, dict }) {
  const C = _PRINT_C;
  const symOf = (bar, e) => { const v = overrides[`${bar.number}.${e.beat}`]; return v != null ? v : e.symbol; };
  const used = useMemo(() => { const out = []; for (const b of score.bars) for (const e of b.events) { const s = symOf(b, e); if (s && s !== "—" && s !== "N.C." && !out.includes(s)) out.push(s); } return out.slice(0, 24); }, [score, overrides]); // eslint-disable-line
  const instrument = (() => { try { const v = localStorage.getItem("ttp:instrument"); return INSTRUMENTS[v] ? v : "guitar"; } catch (_) { return "guitar"; } })();
  const lyr = useMemo(() => { if (view !== "lyrics") return null; try { const m = JSON.parse(localStorage.getItem(_lyrKey(title, "lyricmap")) || "null"); return m && m.lines ? lyricSheetRows(score, m, { overrides, bpm: score.tempo }) : null; } catch (_) { return null; } }, [view, score, title, overrides]);
  const first = (sym) => { try { const d = instrument === "guitar" && dict ? chordVoicings(dict, sym, {}) : voicingsForInstrument(sym, instrument); return d && d.ok && d.groups[0] && d.groups[0].voicings[0]; } catch (_) { return null; } };
  const mono = { fontFamily: MONO_FONT, whiteSpace: "pre", fontSize: 12, lineHeight: 1.3 };
  return (
    <div className="tdp-print tdp-print-keep" style={{ background: "#fff", color: "#111", padding: 0, fontFamily: PRINT_FONT }}>
      <div style={{ borderBottom: "1.5px solid #111", paddingBottom: 6, marginBottom: 8 }}>
        <div style={{ fontSize: 20, fontWeight: 700 }}>{String(title || "Chart").replace(/\.[^.]+$/, "")}</div>
        <div style={{ fontSize: 10, color: "#444" }}>{[keyLabel && `key ${keyLabel}`, bpm && "\u2669", score.timeSig && score.timeSig.join("/"), semis ? `transposed ${semis > 0 ? "+" : ""}${semis}` : "", capo ? `capo ${capo}` : "", levelLabel].filter(Boolean).flatMap((t, i) => [i ? " · " : "", t === "\u2669" ? <React.Fragment key={i}><span style={{ fontFamily: PRINT_NOTE_FONT }}>♩</span>={Math.round(bpm)}</React.Fragment> : t])}</div>
      </div>
      {used.length > 0 && view !== "tab" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(78px, 1fr))", gap: 6, marginBottom: 10, breakInside: "avoid" }}>
          {used.map((s) => { const v = first(s); return (
            <div key={s} style={{ textAlign: "center", breakInside: "avoid" }}>
              <div style={{ fontSize: 11, fontWeight: 700 }}>{s}</div>
              {v ? (v.frets ? <VoicingDiagram v={v} mode="fingers" lib={lib} C={C} /> : <KeyboardDiagram v={v} mode="notes" C={C} />) : <div style={{ fontSize: 9, color: "#888" }}>—</div>}
            </div>); })}
        </div>
      )}
      {view === "grid" ? <GridView score={score} C={C} symOf={symOf} selKey="" onPick={() => {}} onVoicings={() => {}} />
        : view === "lyrics" ? (lyr ? <div>{lyr.map((r, i) => r.type === "blank" ? <div key={i} style={{ height: 8 }} /> : r.type === "section" ? <div key={i} style={{ fontSize: 10, letterSpacing: 2, fontWeight: 700, textTransform: "uppercase", marginTop: 6, breakAfter: "avoid" }}>{r.text}</div>
            : r.type === "line" ? <div key={i} className="tdp-print-line" style={{ breakInside: "avoid" }}>{r.chordLine && <div style={{ ...mono, fontWeight: 700 }}>{r.chordLine}</div>}<div style={mono}>{r.text}</div></div>
            : <div key={i} style={{ ...mono, fontWeight: r.type === "chords" ? 700 : 400 }}>{r.text}</div>)}</div> : <div style={{ fontSize: 11 }}>Align the lyrics in the Lyrics view first.</div>)
        : view === "tab" ? null
        : <LeadSheetView score={score} C={C} overrides={overrides} setOverrides={() => {}} editMode={false} editKey="" setEditKey={() => {}} draft="" setDraft={() => {}} selKey="" playKey="" showRoman={false} musicKey={musicKey} onPick={() => {}} symOf={symOf} onVoicings={() => {}} />}
      <div style={{ fontSize: 8, color: "#777", marginTop: 10 }}>Tab Translator Pro</div>
    </div>
  );
}

/* ---- WO-3 · lyrics view: timed chords-over-lyrics performance sheet --------------
 * Paste / load a lyric sheet (any chords-over-lyrics tab or ChordPro — parseLyrics strips
 * chords) and 🎯 Auto-align it: to the recording's sung phrases when the chart has audio
 * (alignLyrics, off-thread), else spread over the chart's bars. The view puts the CHART's
 * chords above the words, highlights the line being played, and every line can be nudged
 * a beat. Exports LRC, ChordPro with inline chords, the text sheet, and a TIMED Perform
 * Lyrics handoff to Chord Sheet Maker Pro. Text + timing are remembered per chart title. */
const _lyrKey = (title, k) => `ttp:${k}:${String(title || "chart").slice(0, 120)}`;
const LIB_DETACHED_KEY = "ttp:lib:detached"; // hash of the open file deleted from the library (U1)
const _lsGet = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
const FRESH_PENDING_KEY = "ttp:fresh:pending"; // "Start fresh" chosen, its Undo window not yet over (see startFresh)
const FRESH_UNDO_MS = 10000;
const _lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (_) {} };
function _saveText(name, text, mime) {
  try {
    const url = URL.createObjectURL(new Blob([text], { type: (mime || "text/plain") + ";charset=utf-8" })), a = document.createElement("a");
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  } catch (_) {}
}
function LyricsSheetView({ C, score, title, overrides, playKey, getAudio, getBuffer, bpm, exportKey, keySpelled, scoreLyrics }) {
  const [text, setText] = useState(() => _lsGet(_lyrKey(title, "lyrics")) || "");
  const [map, setMap] = useState(() => { try { const m = JSON.parse(_lsGet(_lyrKey(title, "lyricmap")) || "null"); return m && Array.isArray(m.lines) ? m : null; } catch (_) { return null; } });
  const [editing, setEditing] = useState(() => !_lsGet(_lyrKey(title, "lyrics")));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState(-1);
  const [pos, setPos] = useState(null);                            // own playback position (recording seconds)
  const [sent, setSent] = useState(false);
  const player = useRef({});
  const fileRef = useRef(null);
  const parsed = useMemo(() => { try { return text.trim() ? parseLyrics(text) : null; } catch (_) { return null; } }, [text]);
  const nLines = parsed ? lyricLines(parsed).length : 0;
  useEffect(() => { _lsSet(_lyrKey(title, "lyrics"), text || null); }, [text, title]);
  useEffect(() => { _lsSet(_lyrKey(title, "lyricmap"), map ? JSON.stringify(map) : null); }, [map, title]);
  const stale = map && parsed && map.lines.length !== nLines;
  const audio = getAudio ? getAudio() : null;
  const opts = { overrides, bpm: score.tempo, title: title || "", key: exportKey, spellKey: keySpelled };
  const rows = useMemo(() => (map ? lyricSheetRows(score, map, { overrides, bpm: score.tempo }) : []), [score, map, overrides]);
  // the line being played: the chart's own playback (playKey → its event's time) or ours
  const evTimes = useMemo(() => scoreRecordingTimes(score, score.tempo), [score]);
  const playT = pos != null ? pos : playKey ? ((evTimes.find((e) => e.key === playKey) || {}).start ?? null) : null;
  const cur = map && playT != null ? lyricLineAt(map, playT + 0.05) : -1;
  const curRef = useRef(null);
  useEffect(() => { if (curRef.current && cur >= 0) { try { curRef.current.scrollIntoView({ block: "nearest", behavior: "smooth" }); } catch (_) {} } }, [cur]);
  const stopPlay = () => { const s = player.current; if (s.raf) cancelAnimationFrame(s.raf); if (s.src) { try { s.src.stop(); } catch (_) {} } if (s.ctx && s.ctx.state !== "closed") { try { s.ctx.close(); } catch (_) {} } player.current = {}; setPos(null); };
  useEffect(() => stopPlay, []); // eslint-disable-line
  const playFrom = (sec) => {
    stopPlay();
    const ab = getBuffer && getBuffer(); if (!ab) return;
    try {
      const ctx = openPlaybackContext(); if (!ctx) return; const src = ctx.createBufferSource();
      src.buffer = ab; src.connect(ctx.destination); const t0 = ctx.currentTime; src.start(0, Math.max(0, sec));
      src.onended = () => { if (player.current.src === src) stopPlay(); };
      player.current = { ctx, src };
      const tick = () => { setPos(sec + ctx.currentTime - t0); player.current.raf = requestAnimationFrame(tick); };
      player.current.raf = requestAnimationFrame(tick);
    } catch (_) { stopPlay(); }
  };
  /* 📄 lyrics that came WITH the score (Guitar Pro 3–8 / .gpx / MusicXML): every syllable timed — on the
   * recording's clock when a score is linked, else on the score's own. Fills the text box too. */
  const useScoreLyrics = () => { if (!scoreLyrics || !scoreLyrics.map) return; setText(lyricMapToText(scoreLyrics.map)); setMap(scoreLyrics.map); setEditing(false); setSel(-1); setErr(""); };
  const align = async () => {
    if (!parsed) return;
    setBusy(true); setErr("");
    try {
      const ev = audio && audio.samples ? { samples: audio.samples, sampleRate: audio.sr } : null;
      const args = [parsed, score, ev, { bpm: score.tempo }];
      const m = await _offThread("alignLyrics", args, () => alignLyrics(...args));
      setMap(m); setEditing(false); setSel(-1);
      if (!m.lines.length) setErr("No lyric lines found in that text.");
    } catch (e) { setErr("Alignment failed."); }
    setBusy(false);
  };
  const beatSec = 60 / (score.tempo || bpm || 100);
  const nudge = (d) => { if (map && sel >= 0) setMap(nudgeLyricLine(map, sel, d * beatSec, score, score.tempo)); };
  const onFile = async (e) => { const f = e.target.files && e.target.files[0]; if (!f) return; try { setText(await readFileText(f)); setEditing(true); } catch (_) { setErr("Couldn't read that file."); } e.target.value = ""; };
  const base = (title || "lyrics").replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_").replace(/^_+|_+$/g, "") || "lyrics";
  const sendToPerform = () => {
    if (!map || !parsed) return;
    try {
      const body = []; parsed.sections.forEach((sec, si) => { if (sec.label) body.push(sec.label.toUpperCase()); sec.blocks.forEach((blk, bi) => { if (bi > 0) body.push(""); blk.forEach((l) => body.push(l)); }); if (si < parsed.sections.length - 1) body.push(""); });
      const env = { v: 1, source: "tab-translator-pro", createdAt: new Date().toISOString(), title: parsed.title || base, artist: parsed.subtitle || "", lyrics: body.join("\n"),
        timing: { v: 1, lines: map.lines.map((l) => ({ text: l.text, section: l.section, startSec: l.startSec, endSec: l.endSec, ...(l.words ? { words: l.words.map((w) => ({ text: w.text, col: w.col, startSec: w.startSec })) } : {}) })) } };
      localStorage.setItem("csm:lyrics:v1", JSON.stringify(env)); setSent(true);
      window.location.assign(familyUrl("lyrics"));
    } catch (e) { setSent(false); setErr("Couldn't hand the lyrics to Chord Sheet Maker Pro."); }
  };
  const last = (() => { try { return localStorage.getItem("ttp:lyrics:last") || ""; } catch (_) { return ""; } })();
  const ch = (on, col) => ({ ...chip(C), padding: "3px 9px", borderColor: on ? col || C.amber : C.border, color: on ? col || C.amber : C.dim });
  const mono = { fontFamily: MONO_FONT, whiteSpace: "pre", fontSize: 13, lineHeight: 1.35 };
  return (
    <div>
      <div className="no-print" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, marginBottom: 8, fontSize: TYPE.xs, color: C.dim }}>
        <button onClick={() => setEditing((v) => !v)} aria-pressed={!!(editing)} style={ch(editing, C.green)}>{editing ? "✓ Done" : <><Ico n="write" />{" Lyrics text"}</>}</button>
        <button onClick={() => fileRef.current && fileRef.current.click()} style={ch(false)}><Ico n="upload" /> Load lyrics</button>
        <input ref={fileRef} type="file" onChange={onFile} style={{ display: "none" }} />
        {last && !text && <button onClick={() => setText(last)} style={ch(false)} title="the sheet you last imported in the Lyrics tab">use Lyrics tab sheet</button>}
        {scoreLyrics && scoreLyrics.map && scoreLyrics.map.lines.length > 0 && (
          <button onClick={useScoreLyrics} aria-pressed={!!(map && map.source === "score")} style={ch(map && map.source === "score", C.green)} title={scoreLyrics.tip || "the lyrics written in the score file, every syllable timed"}><Ico n="page" /> {scoreLyrics.label || "Lyrics from the score"}</button>
        )}
        <button onClick={align} disabled={!parsed || busy} style={{ ...ch(!!map && map.source !== "score", C.amber), opacity: parsed ? 1 : 0.4 }}>{busy ? "aligning…" : <><Ico n="target" />{` Auto-align${audio ? " to the vocal" : " to the bars"}`}</>}</button>
        {map && <span>{map.lines.length} lines · {map.source === "score" ? `${map.syllableCount || ""} syllables timed from the score${map.refined ? ` · ${map.refined} on sung onsets` : ""}` : map.source === "vocal" ? "from the recording" : "spread over the bars"}{map.source === "score" ? "" : ` · ${Math.round(map.confidence * 100)}% sure`}</span>}
        {stale && <span style={{ color: C.amber }}>· the text changed — align again</span>}
      </div>
      {editing && (
        <textarea value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} className="tdp-scroll" placeholder={"[Verse 1]\nPaste the lyrics (chords-over-lyrics or ChordPro — the chords are stripped; the chart's chords are placed back over the words)."}
          style={{ width: "100%", height: 160, resize: "vertical", boxSizing: "border-box", background: C.bg, color: C.text, border: `1px solid ${C.border}`, borderRadius: 12, padding: 10, fontSize: 12, lineHeight: 1.5, fontFamily: MONO_FONT, outline: "none", marginBottom: 8 }} />
      )}
      {map && (
        <div className="no-print" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, marginBottom: 8, fontSize: TYPE.xs, color: C.dim }}>
          {sel >= 0 && <>
            <span>line {sel + 1}:</span>
            <button onClick={() => nudge(-1)} style={ch(false)} title="start a beat earlier"><Ico n="left" /> beat</button>
            <button onClick={() => nudge(1)} style={ch(false)} title="start a beat later">beat <Ico n="right" /></button>
            {getBuffer && getBuffer() && <button onClick={() => playFrom(map.lines[sel].startSec - 0.4)} style={ch(false)}><Ico n="play" /> from here</button>}
          </>}
          {pos != null && <button onClick={stopPlay} style={ch(true, C.green)}><Ico n="stop" /> Stop</button>}
          <span style={{ marginLeft: "auto", display: "inline-flex", flexWrap: "wrap", gap: 4 }}>
            <button onClick={() => _saveText(`${base}.lrc`, lyricsToLRC(map, { title: parsed && parsed.title || title, artist: parsed && parsed.subtitle }))} style={ch(false)}><Ico n="download" /> LRC</button>
            {map.lines.some((l) => l.words) && <button onClick={() => _saveText(`${base}.word.lrc`, lyricsToLRC(map, { title: parsed && parsed.title || title, artist: parsed && parsed.subtitle, words: true }))} style={ch(false)} title="enhanced LRC: a time stamp before every syllable (karaoke players)"><Ico n="download" /> LRC (word-timed)</button>}
            <button onClick={() => _saveText(`${base}.chordpro`, scoreToChordProWithLyrics(score, map, opts))} style={ch(false)}><Ico n="download" /> ChordPro + lyrics</button>
            <button onClick={() => _saveText(`${base}.txt`, scoreToLyricsSheet(score, map, opts))} style={ch(false)}><Ico n="download" /> Sheet .txt</button>
            <button onClick={() => { try { navigator.clipboard.writeText(scoreToLyricsSheet(score, map, opts)); } catch (_) {} }} style={ch(false)}>⧉ Copy sheet</button>
            <button onClick={sendToPerform} style={ch(sent, C.green)} title="Chord Sheet Maker Pro's Perform Lyrics stage view, with the line timing">{sent ? "opening Pro ✓" : <><Ico n="mic" />{" Perform on CSMP"}</>}</button>
          </span>
        </div>
      )}
      {err && <div style={{ color: C.red, fontSize: 12, marginBottom: 6 }}>{err}</div>}
      {!map && !editing && <div style={{ fontSize: 12, color: C.dim, padding: 10 }}>Add lyrics, then <Ico n="target" /> Auto-align.</div>}
      {map && (
        <div className="tdp-scroll" style={{ maxHeight: 520, overflow: "auto", background: C.bg, border: `1px solid ${C.border}`, borderRadius: 12, padding: "10px 12px" }}>
          {rows.map((r, i) => {
            if (r.type === "blank") return <div key={i} style={{ height: 10 }} />;
            if (r.type === "title") return <div key={i} style={{ fontSize: 15, fontWeight: 600, color: C.text }}>{r.text}</div>;
            if (r.type === "section") return <div key={i} style={{ fontSize: TYPE.xs, letterSpacing: 2, color: C.amber, textTransform: "uppercase", margin: "4px 0" }}>{r.text}</div>;
            if (r.type === "chords") return <div key={i} style={{ ...mono, color: C.chord, fontWeight: 700 }}>{r.text}</div>;
            const l = map.lines[r.index], on = r.index === cur, picked = r.index === sel;
            return (
              <div key={i} ref={on ? curRef : null} onClick={() => setSel(r.index)} title={`${l.startSec.toFixed(2)} s${l.startBar ? ` · bar ${l.startBar} beat ${l.startBeat}` : ""} · ${Math.round(l.confidence * 100)}% sure`}
                style={{ cursor: "pointer", borderLeft: `3px solid ${on ? C.green : picked ? C.amber : "transparent"}`, background: on ? "rgba(152,195,121,0.10)" : picked ? "rgba(255,111,26,0.08)" : "transparent", padding: "1px 0 1px 6px", borderRadius: 3, overflowX: "auto" }}>
                {r.chordLine && <div style={{ ...mono, color: C.chord, fontWeight: 700 }}>{r.chordLine}</div>}
                {on && l.words && playT != null && r.text === l.text ? (() => {
                  // the syllable being sung, lit (syllable-timed lines only, while playing)
                  let k = -1; l.words.forEach((w, wi) => { if (w.startSec <= playT + 0.05) k = wi; });
                  const a = k >= 0 ? l.words[k].col : 0, b = k >= 0 ? (k + 1 < l.words.length ? l.words[k + 1].col : l.text.length) : 0;
                  return <div style={{ ...mono, color: C.text }}>{l.text.slice(0, a)}<span style={{ color: C.green, textDecoration: "underline" }}>{l.text.slice(a, b)}</span>{l.text.slice(b)}</div>;
                })() : <div style={{ ...mono, color: on ? C.text : C.text, opacity: l.confidence < 0.4 && !l.manual ? 0.75 : 1 }}>{r.text}{l.confidence < 0.4 && !l.manual ? <span style={{ color: C.dim }}>  ≈</span> : null}</div>}
              </div>
            );
          })}
        </div>
      )}
      <div style={{ fontSize: TYPE.xs, color: C.dim, marginTop: 6, lineHeight: 1.5 }}>
        {map && map.source === "score" ? <>Every syllable is timed from the score's lyrics{scoreLyrics && scoreLyrics.linked ? " on the recording's clock (the link)" : " at the score's tempo"}; the chords sit over the syllable sung at each change. </> : null}Auto-align is line-level (words aren't timed individually). With a recording, lines snap to where singing starts; best on an isolated vocal stem (Audio mode → <Ico n="mic" /> Isolate vocals, or a split vocals stem). Lines marked ≈ are guesses — tap one and nudge it a beat.
      </div>
    </div>
  );
}

/* ---- WO-2 · practice player ---------------------------------------------------
 * Loop bars A–B of the recording (or the chart's own synth when there is none) at 50–125 %
 * speed, ±6 semitones, with a metronome and a 1–2 bar count-in. The region is rendered ONCE
 * (WSOLA in the engine worker, main-thread fallback) into an AudioBuffer and looped
 * sample-exactly by Web Audio (loopStart/loopEnd), so the loop never drifts or clicks. The
 * chart's playhead highlight follows through onPlayKey. Never touches the score. */
const _PP_SPEEDS = [50, 60, 70, 75, 80, 90, 100, 110, 125];
function _micStart(fftSize) {
  return (async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error("Microphone access isn't available in this browser."), { user: true });
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { stream.getTracks().forEach((t) => t.stop()); throw Object.assign(new Error("Web Audio isn't available in this browser."), { user: true }); }
    const ctx = new AC(); if (ctx.state === "suspended") { try { await ctx.resume(); } catch (_) {} }
    const analyser = ctx.createAnalyser(); analyser.fftSize = fftSize;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    const read = () => {
      if (analyser.getFloatTimeDomainData) analyser.getFloatTimeDomainData(buf);
      else { const b = new Uint8Array(analyser.fftSize); analyser.getByteTimeDomainData(b); for (let i = 0; i < buf.length; i++) buf[i] = (b[i] - 128) / 128; }
      return buf;
    };
    const stop = () => { stream.getTracks().forEach((t) => { try { t.stop(); } catch (_) {} }); if (ctx.state !== "closed") { try { ctx.close(); } catch (_) {} } };
    return { ctx, analyser, read, stop, sr: ctx.sampleRate };
  })();
}
const _micErr = (e) => (e && e.user ? e.message : e && e.name === "NotAllowedError" ? "Microphone permission was denied — allow it in your browser settings and try again." : "Couldn't start the microphone.");
const _rms = (x) => { let e = 0; for (let i = 0; i < x.length; i++) e += x[i] * x[i]; return Math.sqrt(e / (x.length || 1)); };

function PracticePlayer({ C, score, getBuffer, bpm, onPlayKey }) {
  const nums = score.bars.map((b) => b.number);
  const hasRec = !!(getBuffer && getBuffer());
  const [a, setA] = useState(nums[0]);
  const [b, setB] = useState(nums[Math.min(nums.length - 1, 3)]);
  const [loopOn, setLoopOn] = useState(true);
  const [speed, setSpeed] = useState(100);
  const [pitch, setPitch] = useState(0);
  const [metro, setMetro] = useState(false);
  const [countIn, setCountIn] = useState(1);
  const [src, setSrc] = useState(hasRec ? "rec" : "synth");
  const [playing, setPlaying] = useState(false);
  const [status, setStatus] = useState("");
  const [wait, setWait] = useState(false);
  const ref = useRef({ cache: new Map() });
  useEffect(() => { if (!nums.includes(a)) setA(nums[0]); if (!nums.includes(b)) setB(nums[Math.min(nums.length - 1, 3)]); }, [score]); // eslint-disable-line
  const stop = () => {
    const s = ref.current;
    if (s.raf) cancelAnimationFrame(s.raf);
    if (s.node) { try { s.node.stop(); } catch (_) {} s.node = null; }
    if (s.ctx && s.ctx.state !== "closed") { try { s.ctx.close(); } catch (_) {} s.ctx = null; }
    s.raf = null; setPlaying(false); if (onPlayKey) onPlayKey("");
  };
  useEffect(() => stop, []); // eslint-disable-line
  useEffect(() => { stop(); ref.current.cache = new Map(); }, [score]); // eslint-disable-line
  const useRec = src === "rec" && hasRec;
  const lo = Math.min(a, b), hi = Math.max(a, b);
  const region = useMemo(() => loopRegion(score, { startBar: lo, endBar: hi, bpm: useRec ? undefined : bpm }), [score, lo, hi, useRec, bpm]);

  const render = async () => {
    const key = [useRec ? "rec" : "syn", lo, hi, speed, pitch, metro, countIn, bpm].join("|");
    const hit = ref.current.cache.get(key); if (hit) return hit;
    const rate = speed / 100;
    let sr, chs;
    if (useRec) {
      const ab = getBuffer(); sr = ab.sampleRate;
      const i0 = Math.max(0, Math.floor(region.startSec * sr)), i1 = Math.min(ab.length, Math.ceil(region.endSec * sr));
      chs = []; for (let c = 0; c < Math.min(2, ab.numberOfChannels); c++) chs.push(ab.getChannelData(c).slice(i0, i1));
    } else { sr = 22050; chs = [renderScorePcm(score, { startBar: lo, endBar: hi, bpm, sampleRate: sr })]; }
    if (rate !== 1 || pitch) {
      setStatus(`rendering ${speed}%${pitch ? ` · ${pitch > 0 ? "+" : ""}${pitch} st` : ""}…`);
      const args = [chs, sr, rate, { pitchSemitones: pitch }];
      chs = await _offThread("timeStretchChannels", args, () => timeStretchChannels(...args));
    }
    const first = region.bars[0], lead = countIn ? (countIn * first.beats * first.beatSec) / rate : 0;
    const body = chs[0].length, total = Math.round(lead * sr) + body;
    const clicks = clickTimes(region, { countInBars: countIn }).filter((c) => c.countIn || metro);
    const clickPcm = renderClicks(clicks, sr, total / sr, { offsetSec: lead, timeScale: 1 / rate, gain: 0.45 });
    const out = chs.map((c) => { const o = new Float32Array(total); o.set(c, Math.round(lead * sr)); for (let i = 0; i < total; i++) o[i] += clickPcm[i]; return o; });
    const r = { out, sr, lead, loopLen: body / sr, rate };
    ref.current.cache.set(key, r);
    return r;
  };
  const play = async () => {
    if (playing) { stop(); return; }
    if (!region) return;
    try {
      const r = await render(); setStatus("");
      const ctx = openPlaybackContext(); if (!ctx) { setStatus("Web Audio isn't available."); return; }
      if (ctx.state === "suspended") { try { await ctx.resume(); } catch (_) {} }
      const buf = ctx.createBuffer(r.out.length, r.out[0].length, r.sr);
      r.out.forEach((c, i) => buf.copyToChannel ? buf.copyToChannel(c, i) : buf.getChannelData(i).set(c));
      const node = ctx.createBufferSource(); node.buffer = buf; node.connect(ctx.destination);
      if (loopOn) { node.loop = true; node.loopStart = r.lead; node.loopEnd = r.lead + r.loopLen; }
      node.onended = () => { if (ref.current.node === node) stop(); };
      const evs = scoreRecordingTimes(score, useRec ? score.tempo : bpm);
      const t0 = ctx.currentTime + 0.05; node.start(t0);
      Object.assign(ref.current, { ctx, node });
      setPlaying(true);
      const tick = () => {
        const el = ctx.currentTime - t0;
        if (el >= r.lead) {
          const pos = loopOn ? (el - r.lead) % r.loopLen : el - r.lead;
          const T = region.startSec + pos * r.rate, ev = evs.find((e) => T >= e.start && T < e.start + e.dur);
          if (onPlayKey) onPlayKey(ev ? ev.key : "");
        }
        ref.current.raf = requestAnimationFrame(tick);
      };
      ref.current.raf = requestAnimationFrame(tick);
    } catch (e) { setStatus("Couldn't render the loop."); stop(); }
  };
  useEffect(() => { if (playing) { stop(); } }, [lo, hi, speed, pitch, metro, countIn, loopOn, src]); // eslint-disable-line
  const downloadClicks = () => {
    try {
      const wav = clickTrackWav(score, { bpm: useRec ? undefined : bpm, alignToRecording: useRec, sampleRate: 44100 });
      if (!wav) return;
      const url = URL.createObjectURL(new Blob([wav], { type: "audio/wav" })), el = document.createElement("a");
      el.href = url; el.download = "click-track.wav"; document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (_) {}
  };
  const step = (set, v, d) => set(nums[Math.max(0, Math.min(nums.length - 1, nums.indexOf(v) + d))]);
  const ch = (on, col) => ({ ...chip(C), padding: "3px 9px", borderColor: on ? col || C.amber : C.border, color: on ? col || C.amber : C.dim });
  return (
    <div className="no-print" style={{ border: `1px solid ${C.border}`, borderRadius: 12, padding: 10, marginBottom: 10, background: C.bg, fontSize: TYPE.xs, color: C.dim }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, marginBottom: 8 }}>
        <span style={{ letterSpacing: 2, fontSize: TYPE.xs }}>PRACTICE</span>
        <span>bars</span>
        <button onClick={() => step(setA, a, -1)} style={ch(false)}>−</button><b style={{ color: C.text, minWidth: 18, textAlign: "center" }}>{lo}</b><button onClick={() => step(setA, a, 1)} style={ch(false)}>+</button>
        <span>to</span>
        <button onClick={() => step(setB, b, -1)} style={ch(false)}>−</button><b style={{ color: C.text, minWidth: 18, textAlign: "center" }}>{hi}</b><button onClick={() => step(setB, b, 1)} style={ch(false)}>+</button>
        <button onClick={() => setLoopOn((v) => !v)} aria-pressed={!!(loopOn)} style={ch(loopOn, C.green)}>{loopOn ? "⟲ loop" : "→ once"}</button>
        {region && <span>{(region.endSec - region.startSec).toFixed(1)} s</span>}
        {hasRec && <span style={{ display: "inline-flex", gap: 3 }}>
          <button onClick={() => setSrc("rec")} aria-pressed={!!(src === "rec")} style={ch(src === "rec", C.amber)}>recording</button>
          <button onClick={() => setSrc("synth")} aria-pressed={!!(src === "synth")} style={ch(src === "synth", C.amber)}>chart synth</button>
        </span>}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, marginBottom: 8 }}>
        <span>speed</span>
        <select value={speed} onChange={(e) => setSpeed(+e.target.value)} style={{ ...chip(C), padding: "3px 6px", background: C.raised, color: speed !== 100 ? C.amber : C.dim }}>
          {_PP_SPEEDS.map((v) => <option key={v} value={v}>{v}%</option>)}
        </select>
        <span>pitch</span>
        <button onClick={() => setPitch((p) => Math.max(-6, p - 1))} style={ch(false)}>−</button>
        <b style={{ minWidth: 26, textAlign: "center", color: pitch ? C.amber : C.dim }}>{pitch > 0 ? "+" : ""}{pitch} st</b>
        <button onClick={() => setPitch((p) => Math.min(6, p + 1))} style={ch(false)}>+</button>
        <button onClick={() => setMetro((m) => !m)} aria-pressed={!!(metro)} style={ch(metro, C.green)}>♩ metronome</button>
        <span>count-in</span>
        {[0, 1, 2].map((n) => <button key={n} onClick={() => setCountIn(n)} aria-pressed={!!(countIn === n)} style={ch(countIn === n)}>{n ? `${n} bar${n > 1 ? "s" : ""}` : "off"}</button>)}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
        <button onClick={play} style={{ ...ch(playing, C.green), padding: "5px 14px", fontSize: 12, color: playing ? C.green : C.amber }}>{playing ? <><Ico n="stop" />{" Stop"}</> : <><Ico n="play" />{" Practice"}</>}</button>
        <button onClick={() => { stop(); setWait((w) => !w); }} aria-pressed={!!(wait)} style={ch(wait, C.amber)} title="the player waits at each note/chord until the microphone hears it"><Ico n="target" /> Wait for me</button>
        <button onClick={downloadClicks} style={ch(false)} title={useRec ? "clicks on the recording's tracked beats, from 0:00 — drop it under the recording in a DAW" : "clicks for the whole chart at the chart tempo"}><Ico n="download" /> Click track (WAV)</button>
        {status && <span style={{ color: C.cyan }}>{status}</span>}
      </div>
      {wait && region && <WaitForMe C={C} targets={practiceTargets(score, region, useRec ? score.tempo : bpm)} onTarget={onPlayKey} transpose={pitch} />}
      <div style={{ marginTop: 6, lineHeight: 1.5 }}>
        {useRec ? "Slowing the recording keeps its pitch (WSOLA); pitch shifts keep its speed." : "No recording on this chart — the loop plays the chart's own synth."} The loop is sample-exact; count-in plays once.
      </div>
    </div>
  );
}

/* Wait-for-me coach: shows the next written note/chord of the loop and listens; it moves on
 * only when the microphone hears it (a note: same pitch class, any octave, 3 clear frames; a
 * chord: chroma ≥ 0.8 cosine to its tones, 3 frames). Reports how long each target took. */
function WaitForMe({ C, targets, onTarget, transpose = 0 }) {
  const [idx, setIdx] = useState(0);
  const [heard, setHeard] = useState("");
  const [listening, setListening] = useState(false);
  const [err, setErr] = useState("");
  const [times, setTimes] = useState([]);
  const ref = useRef({});
  const tg = targets.map((t) => ({ ...t, midis: t.midis.map((m) => m + transpose) }));
  const stop = () => { const s = ref.current; if (s.raf) cancelAnimationFrame(s.raf); if (s.mic) s.mic.stop(); ref.current = {}; setListening(false); };
  useEffect(() => stop, []); // eslint-disable-line
  useEffect(() => { if (onTarget && tg[idx]) onTarget(tg[idx].key); }, [idx]); // eslint-disable-line
  const names = NOTE_SHARP;
  const label = (t) => (!t ? "" : t.midis.length === 1 ? midiToNoteName(t.midis[0]) : transpose ? transposeSymbol(t.symbol, transpose) : t.symbol);
  const start = async () => {
    setErr(""); setIdx(0); setTimes([]);
    try {
      const mic = await _micStart(4096);
      ref.current = { mic, ok: 0, shownAt: performance.now(), i: 0 };
      setListening(true);
      const tick = () => {
        const s = ref.current; if (!s.mic) return;
        const now = performance.now();
        if (now - (s.last || 0) > 60) {
          s.last = now;
          const x = s.mic.read(), t = tg[s.i];
          if (!t) { stop(); return; }
          let match = false, h = "";
          if (_rms(x) > 0.004) {
            if (t.midis.length === 1) {
              const p = detectPitch(x, s.mic.sr);
              if (p && p.clarity > 0.75) { h = p.note; match = ((p.midi - t.midis[0]) % 12 + 12) % 12 === 0; }
            } else {
              const c = pcmToChroma(x, s.mic.sr), pcs = [...new Set(t.midis.map((m) => ((m % 12) + 12) % 12))];
              let d = 0, n = 0; for (let i = 0; i < 12; i++) { d += c[i] * (pcs.includes(i) ? 1 : 0); n += c[i] * c[i]; }
              const sim = n > 0 ? d / (Math.sqrt(n) * Math.sqrt(pcs.length)) : 0;
              h = `${Math.round(sim * 100)}% match`; match = sim >= 0.8;
            }
          }
          setHeard(h);
          s.ok = match ? s.ok + 1 : 0;
          if (s.ok >= 3) {
            const took = (now - s.shownAt) / 1000;
            setTimes((ts) => ts.concat([took]));
            s.i += 1; s.ok = 0; s.shownAt = now; setIdx(s.i);
            if (s.i >= tg.length) { stop(); return; }
          }
        }
        s.raf = requestAnimationFrame(tick);
      };
      ref.current.raf = requestAnimationFrame(tick);
    } catch (e) { setErr(_micErr(e)); stop(); }
  };
  const done = idx >= tg.length && times.length;
  const avg = times.length ? times.reduce((p, q) => p + q, 0) / times.length : 0;
  void names;
  return (
    <div style={{ marginTop: 8, padding: 10, border: `1px dashed ${C.cyan}`, borderRadius: 12 }}>
      {!tg.length ? <span>No notes in these bars.</span> : done ? (
        <span style={{ color: C.green }}>✓ All {tg.length} targets · average {avg.toFixed(2)} s each · slowest {Math.max(...times).toFixed(2)} s</span>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
          <span>next</span>
          <b style={{ fontFamily: "'Space Mono', monospace", fontSize: 28, color: C.chord }}>{label(tg[idx])}</b>
          {tg[idx + 1] && <span>then {label(tg[idx + 1])}</span>}
          <span>{idx + 1}/{tg.length}</span>
          {listening && <span style={{ color: C.cyan }}>heard: {heard || "…"}</span>}
          <button onClick={listening ? stop : start} style={{ ...chip(C), padding: "4px 12px", borderColor: listening ? C.green : C.border, color: listening ? C.green : C.amber }}>{listening ? <><Ico n="stop" />{" Stop"}</> : <><Ico n="mic" />{" Start"}</>}</button>
          {!listening && idx > 0 && <button onClick={() => { setIdx(0); setTimes([]); }} style={{ ...chip(C), padding: "4px 10px" }}>restart</button>}
        </div>
      )}
      {err && <div style={{ color: C.red, marginTop: 6 }}>{err}</div>}
    </div>
  );
}

/* ---- WO-2 · Live chords (mic) + chord trainer -----------------------------------
 * The mic through the pure createLiveChordTracker: a median over the last frames and a
 * hysteresis switch (a new chord must win twice, by a margin, after the current one has been
 * held 0.4 s), so a strum can't flicker the readout. Capo shows the SHAPE to play. The trainer
 * shows a target chord and times how long it takes until the tracker hears it, held. */
const _LC_SETS = { open: "C G D A E Am Em Dm F", jazz: "Cmaj7 Dm7 G7 Am7 Fmaj7 Bm7♭5 E7", blues: "A7 D7 E7" };
function LiveChords({ C, useSharp }) {
  const [listening, setListening] = useState(false);
  const [err, setErr] = useState("");
  const [out, setOut] = useState(null);
  const [hist, setHist] = useState([]);
  const [capo, setCapo] = useState(0);
  const [vocab, setVocab] = useState("chart");
  const [trainer, setTrainer] = useState(false);
  const [setName, setSetName] = useState("open");
  const [custom, setCustom] = useState("");
  const [target, setTarget] = useState(null);
  const [stats, setStats] = useState({ n: 0, total: 0, last: null });
  const [level, setLevel] = useState(0);
  const ref = useRef({});
  const pool = (setName === "custom" ? custom : _LC_SETS[setName]).split(/[\s,]+/).filter(Boolean);
  const shape = (sym) => (sym && capo ? transposeSymbol(sym, -capo, useSharp) : sym);
  const stop = () => { const s = ref.current; if (s.raf) cancelAnimationFrame(s.raf); if (s.mic) s.mic.stop(); ref.current = {}; setListening(false); setLevel(0); };
  useEffect(() => stop, []); // eslint-disable-line
  const nextTarget = (prev) => { const c = pool.filter((x) => x !== prev); return c.length ? c[Math.floor(Math.random() * c.length)] : pool[0] || null; };
  const norm = (s) => (s || "").replace("♭", "b").replace("♯", "#");
  const start = async () => {
    setErr(""); setHist([]);
    try {
      const mic = await _micStart(8192);
      const tracker = createLiveChordTracker({ vocabulary: vocab, useSharp });
      const t0 = performance.now();
      ref.current = { mic, tracker, t0 };
      setListening(true);
      if (trainer) { setTarget({ sym: nextTarget(null), at: performance.now() }); setStats({ n: 0, total: 0, last: null }); }
      const tick = () => {
        const s = ref.current; if (!s.mic) return;
        const now = performance.now();
        if (now - (s.last || 0) > 50) {
          s.last = now;
          const x = s.mic.read(), e = _rms(x);
          const r = s.tracker.push(pcmToChroma(x, s.mic.sr, { fftSize: 8192 }), (now - s.t0) / 1000, e);
          setOut(r); setLevel(Math.min(1, e * 8));
          if (r.changed && r.symbol) setHist((h) => h.concat([{ sym: r.symbol, t: (now - s.t0) / 1000 }]).slice(-8));
          s.onFrame && s.onFrame(r, now);
        }
        s.raf = requestAnimationFrame(tick);
      };
      ref.current.raf = requestAnimationFrame(tick);
    } catch (e) { setErr(_micErr(e)); stop(); }
  };
  // trainer: success when the heard SHAPE equals the target, held ≥ 0.4 s
  useEffect(() => {
    if (!trainer || !target || !out || !out.symbol) return;
    if (norm(shape(out.symbol)) === norm(target.sym) && out.stableFor >= 0.4 && !target.hit) {
      const took = (performance.now() - target.at) / 1000;
      setStats((st) => ({ n: st.n + 1, total: st.total + took, last: took }));
      setTarget({ ...target, hit: true });
      setTimeout(() => setTarget((t) => ({ sym: nextTarget(t && t.sym), at: performance.now() })), 700);
    }
  }, [out, trainer, target]); // eslint-disable-line
  const sym = out && out.symbol ? shape(out.symbol) : null;
  return (
    <section className="panel-rise" style={{ position: "relative", background: C.panel, border: `1px solid ${C.border}`, borderRadius: 16, padding: 20, maxWidth: 640, margin: "0 auto" }}>
      <SectionLabel C={C}>LIVE CHORDS</SectionLabel>
      {trainer && target && (
        <div style={{ textAlign: "center", marginBottom: 10, fontSize: 12, color: C.dim }}>
          play <b style={{ fontFamily: "'Space Mono', monospace", fontSize: 30, color: target.hit ? C.green : C.amber }}>{target.sym}</b>{target.hit ? " ✓" : ""}
          <div style={{ marginTop: 4 }}>{stats.n} right · avg {stats.n ? (stats.total / stats.n).toFixed(2) : "—"} s{stats.last != null ? ` · last ${stats.last.toFixed(2)} s` : ""}</div>
        </div>
      )}
      <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 12, padding: "26px 16px", textAlign: "center", marginBottom: 12 }}>
        <div style={{ fontFamily: "'Space Mono', monospace", fontWeight: 700, fontSize: 72, lineHeight: 1, color: sym ? C.chord : C.dim }}>{sym || (listening ? "…" : "—")}</div>
        {capo > 0 && sym && <div style={{ marginTop: 6, fontSize: TYPE.xs, color: C.dim }}>shape with capo {capo} · sounds {out.symbol}</div>}
        {out && out.alternatives && out.alternatives.length > 0 && sym && <div style={{ marginTop: 8, fontSize: TYPE.xs, color: C.dim }}>or {out.alternatives.map((a) => `${shape(a.symbol)} ${Math.round(a.confidence * 100)}%`).join(" · ")}</div>}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: TYPE.xs, letterSpacing: 2, color: C.dim, marginBottom: 4 }}><span>CONFIDENCE</span><span>{out && out.symbol ? `${Math.round(out.confidence * 100)}% · held ${out.stableFor.toFixed(1)} s` : "—"}</span></div>
      <div style={{ height: 8, background: C.bg, borderRadius: 12, border: `1px solid ${C.border}`, overflow: "hidden", marginBottom: 6 }}><div style={{ width: `${(out && out.symbol ? out.confidence : 0) * 100}%`, height: "100%", background: C.cyan, transition: "width .15s" }} /></div>
      <div style={{ height: 4, background: C.bg, borderRadius: 4, overflow: "hidden", marginBottom: 12 }}><div style={{ width: `${level * 100}%`, height: "100%", background: C.green }} /></div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, minHeight: 28, marginBottom: 12 }}>
        {hist.map((h, i) => <span key={i} style={{ ...chip(C), padding: "3px 9px", color: i === hist.length - 1 ? C.chord : C.dim }}>{shape(h.sym)}</span>)}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, justifyContent: "center", fontSize: TYPE.xs, color: C.dim }}>
        <button onClick={listening ? stop : start} style={{ ...toggle(C), flex: "none", padding: "8px 22px", fontSize: 14, borderColor: listening ? C.green : C.border, color: listening ? C.green : C.text }}>{listening ? <><Ico n="stop" />{" Stop"}</> : <><Ico n="mic" />{" Listen"}</>}</button>
        <span>capo</span>
        <button onClick={() => setCapo((c) => Math.max(0, c - 1))} style={{ ...chip(C), padding: "3px 8px" }}>−</button>
        <b style={{ minWidth: 14, textAlign: "center", color: capo ? C.amber : C.dim }}>{capo}</b>
        <button onClick={() => setCapo((c) => Math.min(9, c + 1))} style={{ ...chip(C), padding: "3px 8px" }}>+</button>
        <select value={vocab} disabled={listening} onChange={(e) => setVocab(e.target.value)} style={{ ...chip(C), padding: "3px 6px", background: C.raised, color: C.dim }}>
          <option value="chart">Pro names</option><option value="basic">Basic names</option><option value="lite">Lite names</option>
        </select>
        <button onClick={() => { setTrainer((t) => !t); setTarget(null); }} disabled={listening} style={{ ...chip(C), padding: "3px 9px", borderColor: trainer ? C.amber : C.border, color: trainer ? C.amber : C.dim }}><Ico n="target" /> Chord trainer</button>
        {trainer && <select value={setName} disabled={listening} onChange={(e) => setSetName(e.target.value)} style={{ ...chip(C), padding: "3px 6px", background: C.raised, color: C.dim }}>
          <option value="open">open chords</option><option value="jazz">jazz ii–V</option><option value="blues">blues</option><option value="custom">my chords…</option>
        </select>}
        {trainer && setName === "custom" && <input value={custom} disabled={listening} onChange={(e) => setCustom(e.target.value)} placeholder="C G Am F" style={{ width: 140, background: C.raised, color: C.text, border: `1px solid ${C.border}`, borderRadius: 8, padding: "4px 6px", fontFamily: "inherit", fontSize: TYPE.xs }} />}
      </div>
      {err && <div style={{ marginTop: 12, color: C.red, fontSize: 12, textAlign: "center" }}>{err}</div>}
      <div style={{ marginTop: 14, fontSize: TYPE.xs, color: C.dim, lineHeight: 1.6, textAlign: "center" }}>
        Strum and let it ring — the readout changes only when a new chord wins twice in a row and the last one has held for 0.4 s. Nothing leaves your device. Best with one instrument in a quiet room.
      </div>
    </section>
  );
}

/* ---- WO-1 · note-level correction editor --------------------------------------
 * Three synchronised panes over ONE horizontal scroller: a chord/bar ruler, a piano roll
 * (x = time, y = pitch; drag a note to move it, drag its right edge to change its length)
 * with an optional spectrogram of the recording underneath, and a tab grid (drag a fret
 * number to another string; tap to edit the fret). Every gesture becomes ScoreEdit ops
 * (engine.tsx · applyScoreEdits) — the parsed score is never touched, so undo/redo is a
 * pop of the op stack and the edits persist and re-apply after a re-parse.
 * Rendering is windowed to the visible bars, so a 300-bar score stays light on a phone. */
const _NE_DUR = [["𝅝", 1920, "whole"], ["𝅗𝅥", 960, "half"], ["♩", 480, "quarter"], ["♪", 240, "eighth"], ["𝅘𝅥𝅯", 120, "16th"]];
const _NE_TECH = [["bend", "bend"], ["slide", "slide"], ["hammer", "h/p"], ["vibrato", "vib"], ["palmMute", "P.M."], ["harmonic", "harm"], ["letRing", "let ring"], ["staccato", "stacc"], ["accent", ">"], ["ghost", "ghost"], ["dead", "x"], ["tap", "tap"]];
const _NE_STR = ["E", "A", "D", "G", "B", "e"];
let _neSeq = 0;
const _neId = () => `u${Date.now().toString(36)}${(_neSeq++).toString(36)}`;
function _nePlay(midis) {
  try { playScore({ timeSig: [4, 4], bars: [{ number: 1, timeSig: [4, 4], events: [{ symbol: "", midis, beat: 0, durBeats: 1, qbeat: 0, qdur: 1 }] }] }, 120); } catch (_) {}
}
function _neSpecImage(sp) {
  try {
    const cv = document.createElement("canvas"); cv.width = sp.cols; cv.height = sp.rows;
    const g = cv.getContext("2d"); const img = g.createImageData(sp.cols, sp.rows);
    for (let c = 0; c < sp.cols; c++) for (let r = 0; r < sp.rows; r++) {
      const v = sp.data[c * sp.rows + r], y = sp.rows - 1 - r, o = (y * sp.cols + c) * 4;
      img.data[o] = Math.round(255 * Math.min(1, v * 1.6 - 0.4 > 0 ? v * 1.6 - 0.4 : 0));     // dark → cyan → yellow
      img.data[o + 1] = Math.round(255 * Math.min(1, v * 1.2));
      img.data[o + 2] = Math.round(255 * Math.min(1, 0.25 + v * 0.9) * (1 - v * 0.6));
      img.data[o + 3] = Math.round(255 * Math.min(1, v * 1.3));
    }
    g.putImageData(img, 0, 0);
    return cv.toDataURL("image/png");
  } catch (_) { return null; }
}

function NoteEditorView({ score, edit, setEdit, C, useSharp, playKey, getAudio, bpm, semis }) {
  const L = useMemo(() => scoreNoteList(score), [score]);
  // where the tab would put the notes that have no written string (the same choice the AlphaTex export makes)
  const auto = useMemo(() => {
    const out = new Map();
    if (!L.notes.some((n) => n.string == null)) return out;
    try {
      const fa = fingerScore(score), fb = fingerScore(score, { overwrite: true }), tun = L.tuning;
      for (const n of L.notes) {
        if (n.string != null) continue;
        const ev = score.bars[n.barIndex].events[n.eventIndex];
        const taken = new Set((ev.notes || []).filter((m) => m.string != null).map((m) => String(m.string)));
        for (const src of [(fa.bars[n.barIndex].events[n.eventIndex] || {}).frets || {}, (fb.bars[n.barIndex].events[n.eventIndex] || {}).frets || {}]) {
          const k = Object.keys(src).find((s) => !taken.has(s) && tun[+s] + src[s] === n.midi);
          if (k != null) { out.set(n.id, { string: +k, fret: src[k] }); taken.add(k); break; }
        }
      }
    } catch (_) {}
    return out;
  }, [score, L]);
  const [tool, setTool] = useState("select");                       // select | draw | erase
  const [snap, setSnap] = useState("1/16");
  const [len, setLen] = useState(240);
  const [zoom, setZoom] = useState(1);
  const [sel, setSel] = useState(null);                             // note id
  const [drag, setDrag] = useState(null);                           // live gesture
  const [fretDraft, setFretDraft] = useState("");
  const [spec, setSpec] = useState(null);                           // { url, minMidi, maxMidi, cols, colTicks } | { busy } | { err }
  const [view, setView] = useState({ left: 0, width: 900 });
  const scroller = useRef(null);
  const svgRef = useRef(null);

  const PX = 0.15 * zoom;                                           // px per tick (a 16th ≈ 18 px at 1×)
  const ROW = 10, HEAD = 30, KEYW = 34, TABROW = 16, GAP = 12;
  const pitches = L.notes.map((n) => n.midi);
  const lo0 = pitches.length ? Math.min(...pitches) : 52, hi0 = pitches.length ? Math.max(...pitches) : 76;
  const mid = Math.round((lo0 + hi0) / 2), span = Math.max(24, hi0 - lo0 + 6);
  const lo = Math.max(24, Math.min(lo0 - 3, mid - Math.floor(span / 2))), hi = Math.min(108, Math.max(hi0 + 3, lo + span));
  const rows = hi - lo + 1, rollH = rows * ROW;
  const strings = L.tuning.map((m, k) => (m == null ? -1 : k)).filter((k) => k >= 0);
  const tabTop = HEAD + rollH + GAP, tabH = strings.length * TABROW + 8;
  const H = tabTop + tabH, W = Math.max(320, Math.ceil(L.totalTicks * PX) + 40);
  const yOf = (midi) => HEAD + (hi - midi) * ROW;
  const xOf = (tick) => tick * PX;
  const strY = (k) => tabTop + 8 + (strings.length - 1 - strings.indexOf(k)) * TABROW;
  const names = useSharp ? NOTE_SHARP : NOTE_FLAT;
  const nameOf = (m) => names[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
  const byId = useMemo(() => new Map(L.notes.map((n) => [n.id, n])), [L]);
  const selN = sel ? byId.get(sel) : null;
  const posOf = (n) => (n.string != null ? { string: n.string, fret: n.fret, auto: false } : auto.has(n.id) ? { ...auto.get(n.id), auto: true } : null);
  const playOnsets = useMemo(() => {
    const s = new Set();
    if (!playKey) return s;
    L.onsets.forEach((o, i) => { const e = score.bars[o.barIndex].events[o.eventIndex]; if (`${o.bar}.${e.beat}` === playKey) s.add(i); });
    return s;
  }, [playKey, L, score]);
  const barAt = (abs) => { const bs = L.bars; let lo2 = 0, hi2 = bs.length - 1; while (lo2 < hi2) { const m = (lo2 + hi2 + 1) >> 1; if (bs[m].startTick <= abs) lo2 = m; else hi2 = m - 1; } return bs[lo2]; };
  const push = (ops) => setEdit((prev) => editPush(prev, ops));

  useEffect(() => { if (sel && !byId.has(sel)) setSel(null); }, [byId, sel]);
  useEffect(() => { setFretDraft(selN && posOf(selN) ? String(posOf(selN).fret) : ""); }, [sel, score]); // eslint-disable-line
  useEffect(() => {
    const el = scroller.current; if (!el) return;
    const on = () => setView({ left: el.scrollLeft, width: el.clientWidth });
    on(); el.addEventListener("scroll", on, { passive: true }); window.addEventListener("resize", on);
    return () => { el.removeEventListener("scroll", on); window.removeEventListener("resize", on); };
  }, []);
  // keep the playing onset in view
  useEffect(() => {
    const el = scroller.current; if (!el || !playOnsets.size) return;
    const o = L.onsets[[...playOnsets][0]]; const x = xOf(o.absTick);
    if (x < el.scrollLeft + 40 || x > el.scrollLeft + el.clientWidth - 80) el.scrollTo({ left: Math.max(0, x - 80), behavior: "smooth" });
  }, [playOnsets]); // eslint-disable-line

  /* ---- gestures ---- */
  const svgPt = (e) => { const r = svgRef.current.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const onNoteDown = (e, n, mode) => {
    e.stopPropagation();
    if (tool === "erase") { push({ t: "note.remove", id: n.id }); return; }
    setSel(n.id);
    if (tool !== "select") return;
    const p = svgPt(e);
    try { svgRef.current.setPointerCapture(e.pointerId); } catch (_) {}
    setDrag({ id: n.id, mode, x0: p.x, y0: p.y, dx: 0, dy: 0, moved: false });
  };
  const onBgDown = (e) => {
    if (tool !== "draw") { if (tool === "select") setSel(null); return; }
    const p = svgPt(e); setDrag({ mode: "draw", x0: p.x, y0: p.y, dx: 0, dy: 0, moved: false });
  };
  const onMove = (e) => {
    if (!drag) return;
    const p = svgPt(e), dx = p.x - drag.x0, dy = p.y - drag.y0;
    setDrag((d) => d && { ...d, dx, dy, moved: d.moved || Math.abs(dx) > 5 || Math.abs(dy) > 5 });
  };
  const onUp = () => {
    const d = drag; setDrag(null);
    if (!d) return;
    if (d.mode === "draw") {
      if (d.moved || d.y0 < HEAD || d.y0 > HEAD + rollH) return;
      const abs = Math.max(0, Math.min(L.totalTicks - 1, snapTicks(d.x0 / PX - (EDIT_SNAPS[snap] || 0) / 2, snap)));
      const midi = hi - Math.floor((d.y0 - HEAD) / ROW), bar = barAt(abs), id = _neId();
      push({ t: "note.add", id, bar: bar.number, onsetTicks: abs - bar.startTick, midi, durTicks: len });
      setSel(id); _nePlay([midi]);
      return;
    }
    const n = byId.get(d.id); if (!n || !d.moved) return;
    if (d.mode === "roll") {
      const abs = Math.max(0, Math.min(L.totalTicks - 1, snapTicks(n.absTick + d.dx / PX, snap)));
      const midi = Math.max(0, Math.min(127, n.midi - Math.round(d.dy / ROW)));
      const bar = barAt(abs), op = { t: "note.move", id: n.id };
      if (midi !== n.midi) op.midi = midi;
      if (abs !== n.absTick) { op.bar = bar.number; op.onsetTicks = abs - bar.startTick; }
      if (op.midi != null || op.bar != null) { push(op); if (op.midi != null) _nePlay([midi]); }
    } else if (d.mode === "dur") {
      const durTicks = Math.max(EDIT_SNAPS[snap] || 60, snapTicks(n.durTicks + d.dx / PX, snap));
      if (durTicks !== n.durTicks) push({ t: "note.dur", id: n.id, durTicks });
    } else if (d.mode === "tab") {
      const pos = posOf(n); if (!pos) return;
      const k = strings[Math.max(0, Math.min(strings.length - 1, strings.indexOf(pos.string) - Math.round(d.dy / TABROW)))];
      const fret = n.midi - L.tuning[k];
      if (k !== pos.string && fret >= 0 && fret <= 24) push({ t: "note.string", id: n.id, engIdx: k, fret });
    }
  };

  /* ---- selected-note actions ---- */
  const nudgePitch = (d) => { if (selN) { push({ t: "note.move", id: selN.id, midi: selN.midi + d }); _nePlay([selN.midi + d]); } };
  const nudgeTime = (d) => {
    if (!selN) return;
    const abs = Math.max(0, Math.min(L.totalTicks - 1, snapTicks(selN.absTick + d * (EDIT_SNAPS[snap] || 120), snap))), bar = barAt(abs);
    push({ t: "note.move", id: selN.id, bar: bar.number, onsetTicks: abs - bar.startTick });
  };
  const moveString = (d) => {
    if (!selN) return; const pos = posOf(selN); if (!pos) return;
    let i = strings.indexOf(pos.string) + d;
    while (i >= 0 && i < strings.length) { const k = strings[i], f = selN.midi - L.tuning[k]; if (f >= 0 && f <= 24) { push({ t: "note.string", id: selN.id, engIdx: k, fret: f }); return; } i += d; }
  };
  const setFret = () => {
    if (!selN) return; const pos = posOf(selN), f = parseInt(fretDraft, 10);
    if (!pos || !Number.isInteger(f) || f < 0 || f > 24 || (f === pos.fret && !pos.auto)) return;
    push({ t: "note.string", id: selN.id, engIdx: pos.string, fret: f }); _nePlay([L.tuning[pos.string] + f]);
  };
  const toggleTech = (t) => {
    if (!selN) return; const pos = posOf(selN); if (!pos) return;
    const cur = selN.tech || [], next = cur.includes(t) ? cur.filter((x) => x !== t) : cur.concat([t]);
    const ops = [];
    if (pos.auto) ops.push({ t: "note.string", id: selN.id, engIdx: pos.string, fret: pos.fret });  // a technique belongs to a string
    ops.push({ t: "note.tech", id: selN.id, tech: next }); push(ops);
  };
  const selOnset = selN ? L.onsets.find((o) => o.barIndex === selN.barIndex && o.eventIndex === selN.eventIndex) : null;
  const toggleLock = () => { if (selOnset) push({ t: "symbol.lock", bar: selOnset.bar, onsetTicks: selOnset.onTick, symbol: selOnset.locked ? "" : selOnset.symbol }); };
  const refinger = () => { if (selOnset) push({ t: "chord.refinger", bar: selOnset.bar, onsetTicks: selOnset.onTick }); };
  const onKey = (e) => {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && (e.key === "z" || e.key === "Z")) { e.preventDefault(); setEdit((p) => (e.shiftKey ? editRedo(p) : editUndo(p))); return; }
    if (!selN || (e.target && /input|select|textarea/i.test(e.target.tagName))) return;
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); push({ t: "note.remove", id: selN.id }); }
    else if (e.key === "ArrowUp") { e.preventDefault(); nudgePitch(e.shiftKey ? 12 : 1); }
    else if (e.key === "ArrowDown") { e.preventDefault(); nudgePitch(e.shiftKey ? -12 : -1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); nudgeTime(-1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); nudgeTime(1); }
  };
  const loadSpec = async () => {
    if (spec && spec.url) { setSpec(null); return; }
    const a = getAudio && getAudio(); if (!a || !a.samples) { setSpec({ err: "No recording for this chart." }); return; }
    setSpec({ busy: true });
    try {
      const args = [a.samples, a.sr, score, { bpm, minMidi: lo, maxMidi: hi, colTicks: 60 }];
      let sp; try { sp = await _offThread("noteRollSpectrogram", args, () => noteRollSpectrogram(...args)); } catch (_) { sp = null; }
      const url = _neSpecImage(sp);
      setSpec(url ? { url, ...sp, data: null } : { err: "Couldn't draw the spectrogram." });
    } catch (_) { setSpec({ err: "Couldn't analyse the recording." }); }
  };

  /* ---- windowed render ---- */
  const t0 = Math.max(0, (view.left - 200) / PX), t1 = (view.left + view.width + 200) / PX;
  const vis = (a, b) => b >= t0 && a <= t1;
  const visBars = L.bars.filter((b) => vis(b.startTick, b.startTick + b.lenTicks));
  const visNotes = L.notes.filter((n) => vis(n.absTick, n.absTick + n.durTicks));
  const ghost = drag && drag.moved && drag.id && byId.get(drag.id);
  const chip2 = (on, col) => ({ ...chip(C), padding: "3px 9px", borderColor: on ? (col || C.amber) : C.border, color: on ? (col || C.amber) : C.dim });
  const summary = describeScoreEdit(edit);
  const report = score.editReport;

  return (
    <div onKeyDown={onKey} tabIndex={0} style={{ outline: "none" }}>
      <div className="no-print" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 5, marginBottom: 6, fontSize: TYPE.xs, color: C.dim }}>
        {[["select", "Select"], ["draw", "Draw"], ["erase", "Erase"]].map(([t, l]) => <button key={t} onClick={() => setTool(t)} aria-pressed={!!(tool === t)} style={chip2(tool === t)}>{l}</button>)}
        <select value={snap} onChange={(e) => setSnap(e.target.value)} title="snap" style={{ ...chip(C), padding: "3px 6px", background: C.raised, color: C.dim }}>
          {Object.keys(EDIT_SNAPS).map((k) => <option key={k} value={k}>snap {k}</option>)}
        </select>
        <span style={{ display: "inline-flex", gap: 2 }} title="length for new notes / Set length">
          {_NE_DUR.map(([g, t, nm]) => <button key={t} onClick={() => setLen(t)} title={nm} style={{ ...chip2(len === t), padding: "1px 7px", fontSize: 14 }}>{g}</button>)}
        </span>
        <button onClick={() => setEdit((p) => editUndo(p))} disabled={!editCanUndo(edit)} style={{ ...chip2(false), opacity: editCanUndo(edit) ? 1 : 0.4 }} title="undo (⌘Z)"><Ico n="undo" /> Undo</button>
        <button onClick={() => setEdit((p) => editRedo(p))} disabled={!editCanRedo(edit)} style={{ ...chip2(false), opacity: editCanRedo(edit) ? 1 : 0.4 }} title="redo (⇧⌘Z)"><Ico n="redo" /> Redo</button>
        <button onClick={() => setZoom((z) => Math.max(0.35, z / 1.4))} style={chip2(false)}>−</button>
        <button onClick={() => setZoom((z) => Math.min(4, z * 1.4))} style={chip2(false)}>+</button>
        {getAudio && <button onClick={loadSpec} aria-pressed={!!(spec && spec.url)} style={chip2(spec && spec.url, C.amber)} title="draw the recording's spectrogram under the notes">{spec && spec.busy ? "analysing…" : <><Ico n="chart" />{" Spectrogram"}</>}</button>}
        {editCanUndo(edit) && <button onClick={() => { const prev = edit; setEdit(null); showToast({ text: "Note edits cleared.", action: { label: "Undo", fn: () => setEdit((cur) => cur || prev, { ifEmpty: true }) } }); }} style={chip2(false)}>Clear edits</button>}
      </div>
      <div style={{ fontSize: TYPE.xs, color: C.dim, marginBottom: 6, lineHeight: 1.5 }}>
        {summary ? <span style={{ color: C.green }}>✓ {summary}</span> : "Drag a note to move it (pitch + time), its right edge to change its length; drag a fret number to another string. Draw adds notes, Erase removes them."}
        {report && report.skipped > 0 && <span style={{ color: C.amber }}> · {report.skipped} edit{report.skipped === 1 ? "" : "s"} no longer match this chart (re-timed or re-parsed)</span>}
        {semis ? <span> · notes shown untransposed</span> : null}
        {spec && spec.err && <span style={{ color: C.red }}> · {spec.err}</span>}
      </div>
      {selN && (
        <div className="no-print" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 5, marginBottom: 6, padding: "6px 8px", background: C.bg, border: `1px solid ${C.border}`, borderRadius: 12, fontSize: TYPE.xs, color: C.dim }}>
          <b style={{ color: C.chord, fontFamily: "'Space Mono', monospace" }}>{nameOf(selN.midi)}</b>
          <span>bar {selN.bar} · beat {(selN.onTick / (EDIT_PPQ * 4 / (L.bars[selN.barIndex].timeSig[1])) + 1).toFixed(2).replace(/\.00$/, "")}</span>
          {posOf(selN) && <span>· {_NE_STR[posOf(selN).string] || posOf(selN).string + 1} string fret {posOf(selN).fret}{posOf(selN).auto ? " (auto)" : ""}</span>}
          <span>· chord <b style={{ color: C.text }}>{selN.symbol}</b>{selN.locked ? <>{" "}<Ico n="lock" /></> : ""}</span>
          <span style={{ flexBasis: "100%", height: 0 }} />
          <button aria-label="Hear this note" onClick={() => _nePlay([selN.midi])} style={chip2(false)}><Ico n="play" /></button>
          <button onClick={() => nudgePitch(1)} style={chip2(false)} title="up a semitone (↑, ⇧↑ octave)">▲</button>
          <button onClick={() => nudgePitch(-1)} style={chip2(false)} title="down a semitone (↓)">▼</button>
          <button onClick={() => nudgeTime(-1)} style={chip2(false)} title="earlier by the snap (←)"><Ico n="left" /></button>
          <button onClick={() => nudgeTime(1)} style={chip2(false)} title="later by the snap (→)"><Ico n="right" />|</button>
          <button onClick={() => push({ t: "note.dur", id: selN.id, durTicks: len })} style={chip2(false)} title="set this onset's length to the chosen value">len {(_NE_DUR.find((d) => d[1] === len) || [""])[0]}</button>
          {posOf(selN) && <>
            <button onClick={() => moveString(1)} style={chip2(false)} title="same pitch, next higher string">str ↑</button>
            <button onClick={() => moveString(-1)} style={chip2(false)} title="same pitch, next lower string">str ↓</button>
            <input value={fretDraft} onChange={(e) => setFretDraft(e.target.value.replace(/[^0-9]/g, "").slice(0, 2))} onBlur={setFret} onKeyDown={(e) => { if (e.key === "Enter") setFret(); }}
              inputMode="numeric" aria-label="fret" style={{ width: 34, background: C.raised, color: C.text, border: `1px solid ${C.border}`, borderRadius: 8, padding: "3px 4px", fontSize: TYPE.xs, fontFamily: "inherit" }} />
          </>}
          <button onClick={refinger} style={chip2(false)} title="forget the strings of this chord and let the fingering choose"><Ico n="guitar" /> auto-finger</button>
          <button onClick={toggleLock} aria-pressed={!!(selOnset && selOnset.locked)} style={chip2(selOnset && selOnset.locked, C.green)} title="keep this chord name when its notes change">{selOnset && selOnset.locked ? <><Ico n="lock" />{" locked"}</> : <><Ico n="unlock" />{" lock chord"}</>}</button>
          <button aria-label="Delete this note" onClick={() => push({ t: "note.remove", id: selN.id })} style={{ ...chip2(false), color: C.red }}><Ico n="trash" /></button>
          {posOf(selN) && <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 3 }}>
            {_NE_TECH.map(([t, l]) => <button key={t} onClick={() => toggleTech(t)} style={{ ...chip2((selN.tech || []).includes(t), C.amber), padding: "1px 6px", fontSize: TYPE.xs }}>{l}</button>)}
          </span>}
        </div>
      )}
      <div style={{ display: "flex", border: `1px solid ${C.border}`, borderRadius: 12, overflow: "hidden", background: C.bg, maxWidth: "100%" }}>
        <svg width={KEYW} height={H} style={{ flex: "none", background: C.panel, borderRight: `1px solid ${C.border}` }}>
          {Array.from({ length: rows }, (_, i) => { const m = hi - i, blk = [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12); return (
            <g key={m}><rect x={0} y={HEAD + i * ROW} width={KEYW} height={ROW} fill={blk ? "#15151b" : "#202029"} />
              {m % 12 === 0 && <text x={3} y={HEAD + i * ROW + ROW - 1} fontSize={8} fill={C.dim}>{nameOf(m)}</text>}</g>); })}
          {strings.map((k) => <text key={k} x={6} y={strY(k) + 4} fontSize={10} fill={C.dim}>{nameOf(L.tuning[k]).replace(/-?\d+$/, "")}</text>)}
          <text x={3} y={HEAD - 8} fontSize={8} fill={C.dim}>bar</text>
        </svg>
        <div ref={scroller} className="tdp-scroll" style={{ overflowX: "auto", overflowY: "hidden", flex: 1, minWidth: 0, WebkitOverflowScrolling: "touch" }}>
          <svg ref={svgRef} width={W} height={H} onPointerDown={onBgDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => setDrag(null)}
            style={{ display: "block", touchAction: tool === "draw" ? "none" : "pan-x", userSelect: "none", WebkitUserSelect: "none" }}>
            {Array.from({ length: rows }, (_, i) => { const m = hi - i; return ((m % 12) + 12) % 12 === 0 || [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12)
              ? <rect key={m} x={view.left - 200 < 0 ? 0 : view.left - 200} y={HEAD + i * ROW} width={view.width + 400} height={ROW} fill={((m % 12) + 12) % 12 === 0 ? "#1d1d26" : "#121218"} /> : null; })}
            {spec && spec.url && <image href={spec.url} x={0} y={yOf(spec.maxMidi)} width={spec.cols * spec.colTicks * PX} height={(spec.maxMidi - spec.minMidi + 1) * ROW} preserveAspectRatio="none" opacity={0.85} style={{ imageRendering: "pixelated" }} />}
            {visBars.map((b) => {
              const tpb = EDIT_PPQ * 4 / b.timeSig[1];
              return (<g key={b.number}>
                {Array.from({ length: b.timeSig[0] }, (_, k) => <line key={k} x1={xOf(b.startTick + k * tpb)} x2={xOf(b.startTick + k * tpb)} y1={HEAD} y2={HEAD + rollH} stroke={k ? "#26262f" : "#4a4a57"} />)}
                <line x1={xOf(b.startTick)} x2={xOf(b.startTick)} y1={0} y2={H} stroke="#4a4a57" />
                <text x={xOf(b.startTick) + 3} y={11} fontSize={9} fill={C.dim}>{b.number}{b.section ? ` · ${b.section}` : ""}</text>
              </g>);
            })}
            {L.onsets.filter((o) => vis(o.absTick, o.absTick + o.durTicks)).map((o, i) => (
              <text key={`s${o.barIndex}.${o.eventIndex}`} x={xOf(o.absTick) + 2} y={24} fontSize={10} fontFamily="'Space Mono', monospace" fill={o.locked ? C.green : o.edited ? C.cyan : C.chord}>{o.symbol}{o.locked ? " ✓" : ""}</text>
            ))}
            {strings.map((k) => <line key={k} x1={0} x2={W} y1={strY(k)} y2={strY(k)} stroke="#3a3a45" />)}
            {visNotes.map((n) => {
              const on = n.id === sel, playingN = playOnsets.size && [...playOnsets].some((i) => L.onsets[i].barIndex === n.barIndex && L.onsets[i].eventIndex === n.eventIndex);
              const edited = !!(score.bars[n.barIndex].events[n.eventIndex] || {}).edited;
              const fill = on ? C.amber : playingN ? C.green : edited ? C.cyan : "#c9a27e";
              const pos = posOf(n);
              return (<g key={n.id}>
                <rect x={xOf(n.absTick) + 0.5} y={yOf(n.midi) + 1} width={Math.max(3, xOf(n.durTicks) - 1.5)} height={ROW - 2} rx={2} fill={fill} opacity={on ? 1 : 0.9}
                  stroke={on ? "#fff" : "none"} strokeWidth={on ? 1 : 0} style={{ touchAction: "none", cursor: tool === "erase" ? "not-allowed" : "grab" }}
                  onPointerDown={(e) => onNoteDown(e, n, "roll")} />
                {on && tool === "select" && <rect x={xOf(n.absTick + n.durTicks) - 5} y={yOf(n.midi) - 1} width={9} height={ROW + 2} fill="#fff" opacity={0.75} rx={2}
                  style={{ touchAction: "none", cursor: "ew-resize" }} onPointerDown={(e) => onNoteDown(e, n, "dur")} />}
                {pos && <text x={xOf(n.absTick) + 2} y={strY(pos.string) + 4} fontSize={11} fontWeight={on ? 700 : 500} fill={on ? C.amber : pos.auto ? C.dim : edited ? C.cyan : C.text}
                  style={{ touchAction: "none", cursor: "ns-resize" }} onPointerDown={(e) => onNoteDown(e, n, "tab")}>{pos.fret}{(n.tech || []).length ? "ʼ" : ""}</text>}
              </g>);
            })}
            {ghost && drag.mode === "roll" && <rect x={xOf(snapTicks(ghost.absTick + drag.dx / PX, snap))} y={yOf(ghost.midi - Math.round(drag.dy / ROW)) + 1} width={Math.max(3, xOf(ghost.durTicks) - 1.5)} height={ROW - 2} rx={2} fill="none" stroke={C.amber} strokeDasharray="3 2" />}
            {ghost && drag.mode === "dur" && <rect x={xOf(ghost.absTick)} y={yOf(ghost.midi) + 1} width={Math.max(3, xOf(Math.max(60, snapTicks(ghost.durTicks + drag.dx / PX, snap))))} height={ROW - 2} rx={2} fill="none" stroke={C.amber} strokeDasharray="3 2" />}
            {ghost && drag.mode === "tab" && posOf(ghost) && (() => { const i = Math.max(0, Math.min(strings.length - 1, strings.indexOf(posOf(ghost).string) - Math.round(drag.dy / TABROW))), k = strings[i], f = ghost.midi - L.tuning[k];
              return <text x={xOf(ghost.absTick) + 2} y={strY(k) + 4} fontSize={11} fill={f >= 0 && f <= 24 ? C.amber : C.red}>{f >= 0 && f <= 24 ? f : "✕"}</text>; })()}
          </svg>
        </div>
      </div>
      <div style={{ fontSize: TYPE.xs, color: C.dim, marginTop: 6, lineHeight: 1.5 }}>
        Fret numbers in grey are the automatic fingering (what the tab export will write); white ones are written, cyan ones edited. An edited chord is re-named from its notes unless you <Ico n="lock" /> lock it. Keys: ←→ time · ↑↓ pitch (<Ico n="share" /> octave) · delete · ⌘Z undo.
      </div>
    </div>
  );
}

/* Key picker — "Key: auto (D)" plus the 24 keys. The runners-up the analysis actually
 * weighed are listed first (with their scores) so correcting a call is one tap and the
 * user can see WHY it chose what it chose — the relative major/minor mix-up that made
 * "Can't You See" read E minor is right there at the top of the list. Pure + controlled:
 * the value is a key NAME string ("" = auto), which is what gets persisted. */
/* The toolbar's KEY: the key the chart is in now, and every other key of that mode — choosing one transposes the
 * chart there (the step from the written key in brackets). Spelled the way keys are named (Db, Ab, F#). */
function KeyTransposeSelect({ C, k, semis, setSemis }) {
  const base = (((k.tonic - semis) % 12) + 12) % 12;
  const steps = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6];
  if (!steps.includes(semis)) steps.push(semis);
  steps.sort((a, b) => a - b);
  const nm = (d) => keyNameForKey({ tonic: (((base + d) % 12) + 12) % 12, mode: k.mode });
  return (
    <select value={semis} onChange={(e) => setSemis(+e.target.value)} aria-label="Key — choose a key to move the chart to it"
      title="choose a key: the chords move with it (transpose) · − / + step a semitone"
      style={{ ...chip(C), padding: "3px 8px", minWidth: 92, background: C.raised, color: semis ? C.amber : C.text, borderColor: semis ? C.amber : C.border, cursor: "pointer", fontWeight: 600 }}>
      {steps.map((d) => <option key={d} value={d}>{`Key ${nm(d)}${d ? ` (${d > 0 ? "+" : "−"}${Math.abs(d)})` : " · as written"}`}</option>)}
    </select>
  );
}
function KeyPicker({ C, value, onChange, cands, autoKey, useSharp, semis }) {
  // "auto" names the key the chart uses (autoKey: with a level on, the written key moved by the level),
  // so the label can't disagree with the chart; `semis` is every shift since the written chart
  const autoK = autoKey || (cands && cands[0]);
  const auto = autoK ? keyName(autoK, useSharp) : null;
  const alts = (cands || []).slice(0, 4).map((c) => ({ name: keyName(c, useSharp), pct: Math.round(c.confidence * 100) }));
  // the stored override names the UNTRANSPOSED key, so the list must be un-transposed
  // by the current transpose to stay consistent with what the chart shows.
  const shift = (n) => { const k = parseKeyName(n); return k ? keyName({ tonic: (((k.tonic - semis) % 12) + 12) % 12, mode: k.mode }, useSharp) : n; };
  return (
    <select value={value || ""} onChange={(e) => onChange(e.target.value)}
      title="the key the music is WRITTEN in — only for when the analysis named it wrong. It renames, it doesn't move the chords (roman numerals, spelling, every export's key field). To play the chart in another key use Key in the toolbar."
      style={{ ...chip(C), padding: "3px 9px", borderColor: value ? C.green : C.border, color: value ? C.green : C.dim, background: C.raised, cursor: "pointer", maxWidth: 220 }}>
      <option value="">{auto ? `Written in ${auto} (detected)` : "Written in: detected"}</option>
      {alts.length > 1 && (
        <optgroup label="Analysis ranked">
          {alts.map((a, i) => <option key={"a" + i} value={shift(a.name)}>{a.name} · {a.pct}%</option>)}
        </optgroup>
      )}
      <optgroup label="Written in (renames only — Key in the toolbar moves the chords)">{KEY_CHOICES.filter((k) => k.mode === "major").map((k) => <option key={"M" + k.name} value={k.name}>Written in {k.name} major</option>)}</optgroup>
      <optgroup label="Written in (minor)">{KEY_CHOICES.filter((k) => k.mode === "minor").map((k) => <option key={"m" + k.name} value={k.name}>Written in {k.name.replace(/m$/, "")} minor</option>)}</optgroup>
    </select>
  );
}
function MelodicNudge({ C, onSimplify }) {
  return (
    <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, fontSize: TYPE.xs, color: C.amber, background: "rgba(233,162,75,0.08)", border: `1px solid ${C.amber}`, borderRadius: 12, padding: "7px 10px", marginBottom: 10 }}>
      <span style={{ flex: "1 1 240px" }}>♪ Mostly single notes — this looks like a melodic line, not block chords. <b>Simplify</b> infers one chord per bar from the notes that sound.</span>
      <button onClick={onSimplify} style={{ ...chip(C), padding: "3px 10px", borderColor: C.amber, color: C.amber, fontWeight: 600 }}>Turn on Simplify</button>
    </div>
  );
}
/* Lead-sheet view: chords on their beat, barlines, inline relabel in Edit mode.
 * `musicKey` is the detected key (named to avoid clashing with React list keys). */
/* Section colour bands (redesign step 3): a bar that starts a section carries its label, and every bar until the next
 * section shares its colour on the barline — so verse / chorus / bridge read at a glance. Kinds from the engine's
 * `sectionKind` (numbered repeats share a colour; rehearsal letters map A verse · B chorus · C bridge). */
const SECTION_COLORS = { intro: "#9aa0a6", verse: "#57d1d6", pre: "#c678dd", chorus: "#ff6f1a", bridge: "#98c379", solo: "#e9a24b", outro: "#9aa0a6", other: "#61afef" };
const sectionColor = (label) => { const k = sectionKind(label); return k ? SECTION_COLORS[k] : null; };

const SECTION_NAMES = ["Intro", "Verse", "Pre-Chorus", "Chorus", "Bridge", "Solo", "Outro"];
function LeadSheetView({ score, C, overrides, setOverrides, editMode, editKey, setEditKey, draft, setDraft, selKey, playKey, showRoman, nashville, musicKey, onPick, symOf, onVoicings, suggest = [], onSection }) {
  let prevSig = null, secCol = null;
  const [all, setAll] = useState(false);            // "change every copy of this chord" in the editor
  useEffect(() => { setAll(false); }, [editKey]);
  // every chord by its key, for the editor ("as read" and "change all")
  const byKey = new Map();
  for (const b of score.bars) for (const e of b.events || []) byKey.set(`${b.number}.${e.beat}`, { b, e });
  const curOf = (k) => { const x = byKey.get(k); return x ? symOf(x.b, x.e) : overrides[k] || ""; };
  const sameKeys = (k) => { const v = curOf(k); if (!v) return [k]; const out = []; for (const [kk, x] of byKey) if (!x.e.held && symOf(x.b, x.e) === v) out.push(kk); return out.length ? out : [k]; };
  // write one chord (or every copy of it): blank = back to what was read; the name that was read = no edit
  const commit = (v, keys) => {
    const val = String(v == null ? "" : v).trim();
    setOverrides((o) => {
      const n = { ...o };
      for (const k of keys) { const x = byKey.get(k), read = x ? x.e.symbol : null; if (!val || (x && !x.e.inserted && val === read)) delete n[k]; else n[k] = val; }
      return n;
    });
    setEditKey("");
  };
  const editor = (bar) => {
    if (!editMode || !editKey || !editKey.startsWith(`${bar.number}.`)) return null;
    const beat = +editKey.split(".")[1], x = byKey.get(editKey), cur = curOf(editKey), edited = overrides[editKey] != null;
    const copies = x && !x.e.held ? sameKeys(editKey).length : 1;
    const keys = all && copies > 1 ? sameKeys(editKey) : [editKey];
    const ok = !draft.trim() || /^(n\.?\s*c\.?|—)$/i.test(draft.trim()) || !!chordFromWritten(draft.trim());
    return (
      <div key={`ed${bar.number}`} data-chart-editor style={{ gridColumn: "1 / -1", margin: "2px 0 6px", padding: "8px 10px", border: `1px solid ${C.amber}`, borderRadius: 12, background: C.panel, display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
        <span style={{ fontSize: TYPE.xs, color: C.dim }}>Bar {bar.number} · beat {beat + 1}{x ? "" : " · add a chord"}</span>
        <input autoFocus value={draft} onChange={(ev) => setDraft(ev.target.value)} placeholder={cur || "e.g. Bb7"} aria-label={`chord for bar ${bar.number} beat ${beat + 1}`}
          onKeyDown={(ev) => { if (ev.key === "Enter" && ok) commit(draft, keys); if (ev.key === "Escape") setEditKey(""); }}
          autoCapitalize="off" autoCorrect="off" spellCheck={false}
          style={{ width: 110, background: C.bg, color: C.text, border: `1px solid ${ok ? C.border : C.red}`, borderRadius: 8, padding: "6px 8px", fontSize: 16, fontFamily: "'Space Mono', monospace" }} />
        <button disabled={!ok || !draft.trim()} onClick={() => commit(draft, keys)} style={{ ...chip(C), color: C.green, borderColor: C.green }}>✓ Use</button>
        {copies > 1 && (
          <label style={{ fontSize: TYPE.xs, color: all ? C.amber : C.dim, display: "inline-flex", alignItems: "center", gap: 4 }}>
            <input type="checkbox" checked={all} onChange={(ev) => setAll(ev.target.checked)} style={{ width: 18, height: 18 }} /> all {copies} “{cur}”
          </label>
        )}
        <span style={{ flexBasis: "100%", height: 0 }} />
        {suggest.filter((g) => g !== cur).map((g) => (
          <button key={g} onClick={() => commit(g, keys)} style={{ ...chip(C), padding: "3px 9px", fontFamily: "'Space Mono', monospace", color: C.chord }}>{g}</button>
        ))}
        <button onClick={() => commit("N.C.", keys)} style={chip(C)}>No chord</button>
        {(edited || (x && x.e.inserted)) && <button onClick={() => commit("", keys)} style={chip(C)}><Ico n="reset" /> {x && x.e.inserted ? "Remove" : "As read"}</button>}
        <button onClick={() => setEditKey("")} aria-label="close the editor" style={chip(C)}><Ico n="close" /></button>
        {onSection && (
          <div style={{ flexBasis: "100%", display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", borderTop: `1px solid ${C.border}`, paddingTop: 6 }}>
            <span style={{ fontSize: TYPE.xs, color: C.dim }}>Section starts at bar {bar.number}:</span>
            {SECTION_NAMES.map((nm) => (
              <button key={nm} onClick={() => onSection(bar.number, nm)} aria-pressed={bar.section === nm}
                style={{ ...chip(C), padding: "3px 8px", borderColor: bar.section === nm ? C.amber : C.border, color: bar.section === nm ? C.amber : C.dim }}>{nm}</button>
            ))}
            <input key={bar.section || ""} defaultValue={bar.section && !SECTION_NAMES.includes(bar.section) ? bar.section : ""} placeholder="other name"
              onKeyDown={(ev) => { if (ev.key === "Enter") onSection(bar.number, ev.currentTarget.value.trim()); }} onBlur={(ev) => { const v = ev.currentTarget.value.trim(); if (v && v !== bar.section) onSection(bar.number, v); }}
              aria-label={`section name at bar ${bar.number}`} style={{ width: 110, background: C.bg, color: C.text, border: `1px solid ${C.border}`, borderRadius: 8, padding: "5px 8px", fontSize: 16 }} />
            {bar.section && <button onClick={() => onSection(bar.number, "")} style={chip(C)}>No section here</button>}
          </div>
        )}
      </div>
    );
  };
  return (
    <>
      {/* UX review #15: the chart flows in the page (the toolbar above is pinned) — no inner scroll box to trap the finger */}
      <div className="tdp-scroll" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(146px, 1fr))", gap: "10px 0", paddingRight: 4 }}>
        {score.bars.map((bar) => {
          const sig = bar.timeSig || score.timeSig;
          const sigChanged = !prevSig || prevSig[0] !== sig[0] || prevSig[1] !== sig[1];
          prevSig = sig;
          if (bar.section) secCol = sectionColor(bar.section);
          const starts = new Set(bar.events.map((e) => e.beat));
          return [
            <div key={bar.number} className="tdp-bar" style={{ position: "relative", minWidth: 0, borderLeft: `2px solid ${secCol ? secCol + "b0" : C.border}`, background: secCol ? `${secCol}0d` : "transparent", padding: "16px 8px 6px 10px", minHeight: 44 }}>
              <span style={{ position: "absolute", top: 2, left: 10, fontSize: TYPE.xs, color: C.dim }}>{bar.number}</span>
              {bar.section && <span data-section={sectionKind(bar.section)} title={bar.section} style={{ position: "absolute", top: 2, left: 28, right: 34, fontSize: TYPE.xs, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", color: secCol || C.dim, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{bar.section}</span>}
              {sigChanged && <span style={{ position: "absolute", top: 2, right: 6, fontSize: TYPE.xs, color: C.amber }}>{sig.join("/")}</span>}
              <div style={{ display: "grid", gridTemplateColumns: `repeat(${sig[0]}, minmax(0, 1fr))`, alignItems: "center", columnGap: 2, minHeight: 24 }}>
                {bar.events.map((e, i) => {
                  const k = `${bar.number}.${e.beat}`;
                  const cur = symOf(bar, e);
                  const edited = overrides[k] != null || !!e.inserted;
                  // in Edit mode every chord takes one beat, so the empty beats can each offer "+"
                  const gridCol = editMode ? `${e.beat + 1} / span 1` : `${e.beat + 1} / span ${Math.max(1, e.durBeats)}`;
                  const isSel = selKey === k || (editMode && editKey === k);
                  const isPlaying = playKey === k;
                  const long = cur.length > 5 ? 11 : cur.length > 4 ? 13 : 16;
                  return (
                    <button key={i} className={isPlaying ? "tdp-now" : undefined} onClick={() => (editMode ? (setEditKey(k), setDraft("")) : (onPick(k, e), onVoicings && onVoicings([{ symbol: cur, frets: e.frets, midis: e.midis, key: k, detected: e.symbol }])))} title={editMode ? "tap to change this chord" : `beat ${e.beat + 1} · tap for its notes and guitar voicings`}
                      style={{ gridColumn: gridCol, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", justifySelf: "start", textAlign: "left", background: isPlaying ? `${C.green}22` : editMode && editKey === k ? `${C.amber}22` : "transparent", borderRadius: 4, border: editMode ? `1px dashed ${editKey === k ? C.amber : C.border}` : "none", borderBottom: isSel ? `2px solid ${C.amber}` : editMode ? `1px dashed ${C.border}` : "2px solid transparent", padding: editMode ? "2px 3px" : "0 2px", cursor: "pointer", color: isPlaying ? C.green : edited ? C.green : isSel ? C.amber : C.chord, fontFamily: "'Space Mono', monospace", fontWeight: 700, fontSize: long, lineHeight: 1.2, transition: "background .1s, color .1s, transform .09s" }}>
                      <span style={{ display: "block", opacity: e.uncertain && !edited ? 0.55 : 1, borderBottom: e.uncertain && !edited ? `1px dashed ${C.amber}` : "none" }} title={e.uncertain && !edited ? "uncertain — see the review list" : undefined}>{cur}{edited ? <sup aria-label="edited" title="your edit" style={{ color: C.green, fontSize: TYPE.xs, marginLeft: 1, fontFamily: UI_FONT }}>✎</sup> : null}{e.uncertain && !edited ? <sup style={{ color: C.amber, fontSize: TYPE.xs }}>?</sup> : null}</span>
                      {showRoman && musicKey && <span style={{ display: "block", fontSize: TYPE.xs, fontWeight: 400, color: C.dim, marginTop: 1 }}>{nashville ? nashvilleFor(cur, musicKey) : romanFor(cur, musicKey)}</span>}
                    </button>
                  );
                })}
                {editMode && Array.from({ length: sig[0] }, (_, bt) => bt).filter((bt) => !starts.has(bt)).map((bt) => {
                  const k = `${bar.number}.${bt}`;
                  return (
                    <button key={"add" + bt} onClick={() => { setEditKey(k); setDraft(""); }} aria-label={`add a chord on beat ${bt + 1} of bar ${bar.number}`} title={`add a chord on beat ${bt + 1}`}
                      style={{ gridColumn: `${bt + 1} / span 1`, minWidth: 0, justifySelf: "start", background: editKey === k ? `${C.amber}22` : "transparent", border: `1px dashed ${editKey === k ? C.amber : C.border}`, borderRadius: 4, color: C.dim, fontSize: 14, lineHeight: 1.2, padding: "2px 5px", cursor: "pointer" }}>+</button>
                  );
                })}
              </div>
            </div>,
            editor(bar),
          ];
        })}
      </div>
      <div style={{ fontSize: TYPE.xs, color: C.dim, marginTop: 8 }}>
        {editMode ? "Edit mode · tap a chord to change it, or + on an empty beat to add one. ✎ marks your edits." : "Lead sheet · chords sit on the beat they change. Tap a chord for its notes and voicings."}
      </div>
    </>
  );
}
/* Grid view: the compact one-symbol-per-bar card grid. */
/* StringShiftPanel — the manual escape hatch for a mis-anchored staff system.
 *
 * `topY` (the high-e line) anchors to the highest digit row in a system, which is only
 * correct when that system actually plays the high e. When it doesn't, every note in
 * that system reads a string too high and the chords come out confidently wrong — the
 * worst failure class, because nothing looks broken. It is NOT reliably auto-fixable
 * (a correctly-anchored system and a mis-anchored one can have near-identical geometry),
 * so the honest fix is to let the player — who can see the page — nudge it.
 *
 * Presentational only: takes the systems, the current shifts, and a bump callback. */
function StringShiftPanel({ systems, shifts, onBump, C }) {
  const [open, setOpen] = React.useState(false);
  const nudged = Object.keys(shifts || {}).filter((k) => shifts[k]).length;
  return (
    <div style={{ marginTop: 12, border: `1px solid ${C.border}`, borderRadius: 12, background: C.bg }}>
      <button onClick={() => setOpen(!open)}
        style={{ width: "100%", background: "none", border: "none", color: C.dim, textAlign: "left", padding: "10px 12px", fontSize: TYPE.xs, cursor: "pointer", fontFamily: UI_FONT }}>
        {open ? "▾" : "▸"} Fix string alignment{nudged ? ` · ${nudged} system${nudged > 1 ? "s" : ""} adjusted` : ""}
      </button>
      {open && (
        <div style={{ padding: "0 12px 12px" }}>
          <div style={{ fontSize: TYPE.xs, color: C.dim, lineHeight: 1.6, marginBottom: 10 }}>
            If a run of bars reads as the wrong chords, its staff probably never plays the high E
            string — so every note was read one string too high. Find the bars on the page and nudge
            that system <b>−1</b> (toward the bass). Most systems need no change.
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 260, overflowY: "auto" }}>
            {systems.filter((s) => s.firstMeasure != null).map((s) => {
              const v = (shifts && shifts[s.index]) || 0;
              return (
                <div key={s.index} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
                  <span style={{ color: C.dim, minWidth: 92 }}>bars {s.firstMeasure}–{s.lastMeasure}</span>
                  <button onClick={() => onBump(s.index, -1)} style={{ ...chip(C), padding: "2px 9px" }}>−</button>
                  <span style={{ minWidth: 30, textAlign: "center", color: v ? C.green : C.dim }}>{v > 0 ? `+${v}` : v}</span>
                  <button onClick={() => onBump(s.index, 1)} style={{ ...chip(C), padding: "2px 9px" }}>+</button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* TabView — draws an AlphaTex tab as notation + tablature and plays it (alphaTab, vendored
 * same-origin; see tab-view.js). Browser-only glue: the renderer is window.TTP_TAB_VIEW, loaded
 * on first use (~2.4 MB once, then cached). `tex` changes re-render in place; unmount frees it.
 * The paper is white on purpose — notation is drawn black, and it reads like a printed page. */
function TabView({ tex, title, C }) {
  const host = useRef(null), scroller = useRef(null), ctrl = useRef(null), root = useRef(null);
  const [st, setSt] = useState({ phase: "loading" });
  const [pl, setPl] = useState({ ready: false, playing: false, posSec: 0, endSec: 0 });
  // iOS silent switch: alphaTab plays through its own context, so the tab view claims the "playback"
  // session as ▶ is tapped and gives it back when the player stops or the view goes away.
  const tabSession = useRef(null);
  const dropTabSession = () => { if (tabSession.current) { tabSession.current(); tabSession.current = null; } };
  useEffect(() => { if (!pl.playing) dropTabSession(); }, [pl.playing]); // eslint-disable-line
  useEffect(() => dropTabSession, []); // eslint-disable-line
  const [profile, setProfile] = useState("score-tab");
  const [speed, setSpeed] = useState(1);
  const lib = typeof window !== "undefined" ? window.TTP_TAB_VIEW : null;
  const latest = useRef({ tex, profile, speed });
  latest.current = { tex, profile, speed };
  useEffect(() => {
    if (!lib || !host.current) return undefined;
    let dead = false;
    const first = latest.current;
    lib.mount(host.current, first.tex, {
      profile: first.profile, scale: typeof window !== "undefined" && window.innerWidth < 600 ? 0.8 : 1, scrollElement: scroller.current,
      onState: (x) => { if (!dead) setSt(x); }, onPlayer: (x) => { if (!dead) setPl(x); },
    }).then((c) => {
      if (dead) { c.destroy(); return; }
      ctrl.current = c;
      // anything that changed while the renderer was loading
      const now = latest.current;
      if (now.tex !== first.tex) c.setTex(now.tex);
      if (now.profile !== first.profile) c.setProfile(now.profile);
      if (now.speed !== 1) c.setSpeed(now.speed);
    }).catch(() => { /* reported via onState */ });
    return () => { dead = true; if (ctrl.current) { ctrl.current.destroy(); ctrl.current = null; } };
  }, [lib]);
  // On a phone the viewer often opens below the fold (the chart's toolbar fills the screen): bring it up.
  useEffect(() => {
    try { const r = root.current; if (r && r.getBoundingClientRect().top > window.innerHeight * 0.6) r.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (_) { /* old browser */ }
  }, []);
  useEffect(() => { if (ctrl.current) ctrl.current.setTex(tex); }, [tex]);
  useEffect(() => { if (ctrl.current) ctrl.current.setProfile(profile); }, [profile]);
  useEffect(() => { if (ctrl.current) ctrl.current.setSpeed(speed); }, [speed]);
  if (!lib) return <div style={{ fontSize: 12, color: C.dim, padding: "10px 4px" }}>The tab viewer isn't loaded on this build (tab-view.js). The <b>AlphaTex (tab)</b> export still works.</div>;
  const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  const status = st.phase === "loading" ? "loading the tab renderer…"
    : st.phase === "rendering" ? "drawing the tab…"
    : st.phase === "error" ? st.message || "The tab could not be drawn"
    : `${st.bars || 0} bars drawn`;
  const btn = (on) => ({ ...chip(C), padding: "4px 11px", borderColor: on ? C.amber : C.border, color: on ? C.amber : C.dim });
  return (
    <div ref={root} data-tab-view="" style={{ marginTop: 4 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginBottom: 8 }}>
        <button onClick={() => { if (!ctrl.current) return; if (!pl.playing && !tabSession.current) tabSession.current = claimPlaybackSession(); ctrl.current.playPause(); }} disabled={!pl.ready} title={pl.ready ? "play the tab (tap a note to start there)" : "loading the sound font…"}
          style={{ ...btn(pl.playing), opacity: pl.ready ? 1 : 0.5 }}>{pl.playing ? <><Ico n="pause" />{" Pause"}</> : <><Ico n="play" />{" Play"}</>}</button>
        <button aria-label="Stop" onClick={() => ctrl.current && ctrl.current.stop()} disabled={!pl.ready} style={{ ...btn(false), opacity: pl.ready ? 1 : 0.5 }}><Ico n="stop" /></button>
        <select value={speed} onChange={(e) => setSpeed(+e.target.value)} title="playback speed" style={{ ...chip(C), padding: "3px 6px" }}>
          {[0.5, 0.75, 1, 1.25].map((x) => <option key={x} value={x}>{Math.round(x * 100)}%</option>)}
        </select>
        <span style={{ fontSize: TYPE.xs, color: C.dim }}>{pl.endSec ? `${mmss(pl.posSec)} / ${mmss(pl.endSec)}` : ""}</span>
        <span style={{ flex: 1 }} />
        <button onClick={() => setProfile("score-tab")} style={btn(profile === "score-tab")}>Notation + tab</button>
        <button onClick={() => setProfile("tab")} style={btn(profile === "tab")}>Tab only</button>
      </div>
      <div style={{ fontSize: TYPE.xs, color: st.phase === "error" ? C.red : C.dim, marginBottom: 6 }}>{status}{title ? ` · ${title}` : ""}</div>
      <div ref={scroller} className="tdp-scroll" style={{ background: "#fff", borderRadius: 12, border: `1px solid ${C.border}`, maxHeight: "70vh", overflow: "auto", WebkitOverflowScrolling: "touch" }}>
        <div ref={host} style={{ minHeight: 120 }} />
      </div>
    </div>
  );
}

function GridView({ score, C, symOf, selKey, onPick, onVoicings }) {
  let gridCol = null;
  return (
    <>
      <div className="tdp-scroll" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(74px, 1fr))", gap: 6, paddingRight: 4 }}>
        {score.bars.map((bar) => {
          const collapsed = bar.events.map((e) => symOf(bar, e));
          const k = `${bar.number}`;
          const isSel = selKey === k;
          if (bar.section) gridCol = sectionColor(bar.section);
          return (
            <button key={k} className="meas" onClick={() => { onPick(k, bar.events[0] || {}); if (onVoicings && bar.events.length) onVoicings(bar.events.map((e) => ({ symbol: symOf(bar, e), frets: e.frets, midis: e.midis, key: `${bar.number}.${e.beat}`, detected: e.symbol })).filter((c, i, a) => i === 0 || c.symbol !== a[i - 1].symbol)); }}
              style={{ position: "relative", background: C.bg, border: `1px solid ${isSel ? C.amber : C.border}`, boxShadow: gridCol ? `inset 0 3px 0 ${gridCol}b0` : "none", borderRadius: 12, padding: "10px 4px 8px", cursor: "pointer", minHeight: 56, textAlign: "center" }}>
              <span style={{ position: "absolute", top: 3, left: 6, fontSize: TYPE.xs, color: C.dim }}>{bar.number}</span>
              {bar.section && <span data-section={sectionKind(bar.section)} style={{ position: "absolute", top: 3, right: 6, left: 22, textAlign: "right", fontSize: TYPE.xs, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", color: gridCol || C.dim, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{bar.section}</span>}
              <div style={{ marginTop: 6, fontFamily: "'Space Mono', monospace", fontWeight: 700, fontSize: collapsed.join(" ").length > 6 ? 13 : 17, color: C.chord, lineHeight: 1.15 }}>{collapsed.join(" ")}</div>
            </button>
          );
        })}
      </div>
      <div style={{ fontSize: TYPE.xs, color: C.dim, marginTop: 8 }}>Tap any bar for its notes and voicings.</div>
    </>
  );
}
/* ---- Chord-voicing modal (2026-10-24) ---------------------------------------
 * Tap a chord on the lead sheet (or a bar in the grid) → its guitar chord diagrams:
 * the chart's own fingering, the dictionary shapes, drop 2 / drop 3, triads, shells,
 * slash-bass grips and more, in Fingers or Intervals mode, plus reharmonisation
 * suggestions (tap one to open ITS voicings). Browser-only glue — every voicing decision
 * is the pure engine (chordVoicings / voicingToSVGuitar / chordSubstitutions):
 *   · data/chords.json is fetched ONCE and cached in memory for the session (a failed
 *     fetch clears the cache so the next open retries; the generated groups render
 *     without it, so the modal never comes up empty for a chord the parser can read);
 *   · diagrams are drawn by SVGuitar from the bundled UMD at ./js/svguitar.umd.js —
 *     same-origin, no CDN at runtime — loaded on the first open. */
let _chordDictPromise = null;
function loadChordDictionary() {
  if (!_chordDictPromise) {
    _chordDictPromise = fetch("data/chords.json")
      .then((r) => { if (!r.ok) throw new Error(`data/chords.json: HTTP ${r.status}`); return r.json(); })
      .catch((err) => { _chordDictPromise = null; throw err; });
  }
  return _chordDictPromise;
}
let _svguitarPromise = null;
function loadSVGuitar() {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  if (window.svguitar && window.svguitar.SVGuitarChord) return Promise.resolve(window.svguitar);
  if (!_svguitarPromise) {
    _svguitarPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "./js/svguitar.umd.js";
      s.async = true;
      s.onload = () => (window.svguitar && window.svguitar.SVGuitarChord ? resolve(window.svguitar) : reject(new Error("svguitar.umd.js loaded but exposed no SVGuitarChord")));
      s.onerror = () => { s.remove(); reject(new Error("could not load ./js/svguitar.umd.js")); };
      document.head.appendChild(s);
    }).catch((err) => { _svguitarPromise = null; throw err; });
  }
  return _svguitarPromise;
}
const _VOICING_MODE_KEY = "ttp:voicingMode";
const _VC_DOT = "#f1c40f", _VC_DOT_TEXT = "#0b1220";

/* One diagram. SVGuitar renders into the div; re-drawn when the voicing or mode changes. */
function VoicingDiagram({ v, mode, lib, C, leftHanded }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !lib) return;
    el.innerHTML = "";
    try {
      const p = voicingToSVGuitar(v, mode, { leftHanded });
      new lib.SVGuitarChord(el).configure({
        strings: v.frets.length, frets: p.frets, position: p.position, noPosition: true,   // the tile's badge names the fret
        color: C.text, fingerColor: _VC_DOT, fingerTextColor: _VC_DOT_TEXT, fingerSize: 0.72, fingerTextSize: 24,
        emptyStringIndicatorSize: 0.55, strokeWidth: 2, nutWidth: 9, sidePadding: 0.18, showFretMarkers: false,
        fontFamily: UI_FONT,
      }).chord({ fingers: p.fingers, barres: p.barres }).draw();
      const svg = el.querySelector("svg");
      if (svg) { svg.style.width = "100%"; svg.style.height = "auto"; svg.setAttribute("role", "img"); svg.setAttribute("aria-label", `frets ${v.frets.map((f) => (f < 0 ? "x" : f)).join(" ")}`); }
    } catch (err) {
      el.textContent = "diagram unavailable";
    }
  }, [v, mode, lib, C.text, leftHanded]);
  return <div ref={ref} style={{ minHeight: 120 }} />;
}
/* WO-4 · a piano voicing on a small keyboard: left hand cyan, right hand amber; labels are the
 * chord's intervals (or note names). Pure SVG, no library. */
function KeyboardDiagram({ v, mode, C }) {
  const lo = Math.min(...v.midi), hi = Math.max(...v.midi);
  const start = Math.max(21, lo - ((lo % 12) === 0 ? 0 : (lo % 12)) - (lo % 12 > 4 ? 0 : 0)), first = start - (start % 12 === 1 || start % 12 === 3 || start % 12 === 6 || start % 12 === 8 || start % 12 === 10 ? 1 : 0);
  const last = Math.max(hi + 2, first + 14);
  const black = (m) => [1, 3, 6, 8, 10].includes(m % 12);
  const whites = []; for (let m = first; m <= last; m++) if (!black(m)) whites.push(m);
  const W = 15, H = 62, BW = 9, BH = 38, xOf = (m) => whites.indexOf(m) * W;
  const lh = new Set(v.hands ? v.hands.left : []), names = NOTE_SHARP;
  const lab = (m) => (mode === "intervals" ? v.labels[v.midi.indexOf(m)] : names[m % 12]);
  const dot = (m) => (lh.has(m) ? C.cyan : _VC_DOT);
  return (
    <svg viewBox={`0 0 ${whites.length * W} ${H + 14}`} style={{ width: "100%", height: "auto" }} role="img" aria-label={`keys ${v.midi.join(" ")}`}>
      {whites.map((m) => <rect key={m} x={xOf(m)} y={0} width={W - 1} height={H} rx={2} fill={v.midi.includes(m) ? dot(m) : "#e8e6df"} stroke="#555" strokeWidth={0.6} />)}
      {whites.map((m) => black(m + 1) && m + 1 <= last ? <rect key={"b" + m} x={xOf(m) + W - BW / 2 - 0.5} y={0} width={BW} height={BH} rx={1.5} fill={v.midi.includes(m + 1) ? dot(m + 1) : "#1b1b22"} /> : null)}
      {v.midi.map((m) => { const x = black(m) ? xOf(m - 1) + W - 0.5 : xOf(m) + W / 2 - 0.5; return <text key={"t" + m} x={x} y={H + 11} fontSize={8} textAnchor="middle" fill={C.text}>{lab(m)}</text>; })}
      {whites.filter((m) => m % 12 === 0).map((m) => <text key={"c" + m} x={xOf(m) + 2} y={H - 4} fontSize={6} fill="#555">C{Math.floor(m / 12) - 1}</text>)}
    </svg>
  );
}

const _INST_KEY = "ttp:instrument", _LEFT_KEY = "ttp:leftHanded";
/* The chord sheet's notes: the event's own pitches, else its frets in standard tuning (a PDF chart). */
function _choiceMidis(c) {
  if (!c) return null;
  if (Array.isArray(c.midis) && c.midis.length) return c.midis;
  if (c.frets && Object.keys(c.frets).length) return Object.entries(c.frets).map(([si, f]) => TUNINGS.Standard[+si] + f).filter(Number.isFinite);
  return null;
}
const _reducedMotion = () => { try { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (_) { return false; } };
const _focusables = (root) => root ? [...root.querySelectorAll('button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])')].filter((el) => el.offsetParent !== null || el === document.activeElement) : [];

/* ---- Chord sheet (redesign step 3, 2026-11-27) ------------------------------
 * Tap a chord on the lead sheet or a bar in the grid → a sheet slides up from the bottom: the chord as the chart's
 * NOTES read it (notes with their intervals, bass, match %, other readings, Hear it, Change chord — what the old
 * side "Chord readout" panel showed, which sat a screen below the chart on a phone), then its diagrams (Fingers /
 * Intervals, instruments, substitutions). Drag the handle down, tap outside, × or Escape to close; Tab stays inside
 * while it is open and focus goes back to the chord. A choice is { symbol, frets?, midis?, key?, detected? }. */
function ChordSheet({ choices, start = 0, onClose, onRename, C, useSharp, sequence }) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const sheet = useRef(null), closeBtn = useRef(null), dragRef = useRef(null);
  const [dragY, setDragY] = useState(0), [dragging, setDragging] = useState(false);
  const [renaming, setRenaming] = useState(false), [draftName, setDraftName] = useState("");
  // step 4: on a wide window (≥ 1024 px, iPad landscape) the sheet is a right-hand INSPECTOR beside the chart —
  // not modal: the chart stays usable, no focus trap, no scroll lock; the page makes room for it (html.tdp-inspecting)
  const wide = useWide();
  const wideRef = useRef(wide); wideRef.current = wide;
  useEffect(() => {
    if (!wide) return undefined;
    const h = document.documentElement; h.classList.add("tdp-inspecting");
    return () => h.classList.remove("tdp-inspecting");
  }, [wide]);
  // choices: [{ symbol, frets? }] — the chord(s) tapped (a grid bar can hold several)
  const [idx, setIdx] = useState(start);
  const [stack, setStack] = useState([]);              // substitution taps: symbols opened from this chord
  // WO-4: instrument, left-handed diagrams, capo — remembered per device
  const [instrument, setInstrumentState] = useState(() => { try { const v = localStorage.getItem(_INST_KEY); return INSTRUMENTS[v] ? v : "guitar"; } catch (_) { return "guitar"; } });
  const setInstrument = (v) => { setInstrumentState(v); try { localStorage.setItem(_INST_KEY, v); } catch (_) {} };
  const [leftHanded, setLeftState] = useState(() => { try { return localStorage.getItem(_LEFT_KEY) === "1"; } catch (_) { return false; } });
  const setLeftHanded = (v) => { setLeftState(v); try { localStorage.setItem(_LEFT_KEY, v ? "1" : "0"); } catch (_) {} };
  const [capo, setCapo] = useState(0);
  // the chart's chord sequence: ◀ / ▶ walk it, and the next chord's voicings rank by voice-leading
  const [seqIdx, setSeqIdx] = useState(() => (sequence && choices[0] ? Math.max(0, sequence.findIndex((x) => x.symbol === choices[0].symbol)) : -1));
  const [walked, setWalked] = useState(false);          // true once ◀ / ▶ moved off the tapped chord
  const [prevVoicing, setPrevVoicing] = useState(null);
  const base = walked && sequence && sequence[seqIdx] ? sequence[seqIdx] : choices[Math.min(idx, choices.length - 1)] || { symbol: "" };
  const cur = stack.length ? { symbol: stack[stack.length - 1] } : base;
  const [mode, setModeState] = useState(() => { try { return localStorage.getItem(_VOICING_MODE_KEY) === "intervals" ? "intervals" : "fingers"; } catch (_) { return "fingers"; } });
  const setMode = (m) => { setModeState(m); try { localStorage.setItem(_VOICING_MODE_KEY, m); } catch (_) {} };
  const [dict, setDict] = useState(undefined);         // undefined = loading · null = failed
  const [dictErr, setDictErr] = useState("");
  const [lib, setLib] = useState(null);
  const [libErr, setLibErr] = useState("");
  const [heard, setHeard] = useState("");
  const body = useRef(null);
  const player = useRef(null);

  useEffect(() => {
    let live = true;
    loadChordDictionary().then((d) => { if (live) setDict(d); }).catch((err) => { if (live) { setDict(null); setDictErr(err.message || String(err)); } });
    loadSVGuitar().then((l) => { if (live) setLib(l); }).catch((err) => { if (live) setLibErr(err.message || String(err)); });
    const onKey = (e) => {
      if (e.key === "Escape") { closeRef.current(); return; }
      if (e.key !== "Tab" || !sheet.current || wideRef.current) return;   // focus trap (the modal sheet only): Tab cycles inside
      const f = _focusables(sheet.current); if (!f.length) return;
      const first = f[0], last = f[f.length - 1], at = document.activeElement;
      if (e.shiftKey && (at === first || !sheet.current.contains(at))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (at === last || !sheet.current.contains(at))) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    if (!wideRef.current) document.body.style.overflow = "hidden";
    const returnTo = document.activeElement;
    try { if (closeBtn.current) closeBtn.current.focus({ preventScroll: true }); } catch (_) {}
    return () => {
      live = false; window.removeEventListener("keydown", onKey); document.body.style.overflow = prevOverflow; if (player.current) player.current.stop();
      try { if (returnTo && returnTo.isConnected && returnTo.focus) returnTo.focus({ preventScroll: true }); } catch (_) {}
    };
  }, []);
  useEffect(() => { if (body.current) body.current.scrollTop = 0; }, [cur.symbol]);

  const fretted = INSTRUMENTS[instrument] && INSTRUMENTS[instrument].kind === "fretted";
  const data = useMemo(() => {
    if (instrument === "guitar" && !capo) return dict === undefined ? null : chordVoicings(dict, cur.symbol, { played: cur.frets });
    return voicingsForInstrument(cur.symbol, instrument, { capo: fretted ? capo : 0, previous: prevVoicing || undefined });
  }, [dict, cur.symbol, cur.frets, instrument, capo, prevVoicing, fretted]);
  const step = (d) => {
    if (!sequence || !sequence.length) return;
    const first = data && data.ok && data.groups[0] && data.groups[0].voicings[0];
    setPrevVoicing(first ? first.midi : null);
    setStack([]); setWalked(true); setSeqIdx((i) => Math.max(0, Math.min(sequence.length - 1, (i < 0 ? 0 : i) + d)));
  };
  const subs = useMemo(() => chordSubstitutions(cur.symbol, useSharp), [cur.symbol, useSharp]);
  const title = data && data.ok ? data.parsed.display : cur.symbol;

  const audition = (v) => {
    if (player.current) player.current.stop();
    const midis = v.midi.slice().sort((a, b) => a - b);
    const score = { timeSig: [4, 4], bars: [{ number: 1, events: [{ symbol: title, beat: 0, durBeats: 3, qbeat: 0, qdur: 3, midis }] }] };
    player.current = playScore(score, 100, { onEnd: () => setHeard("") });
    setHeard((v.frets || v.midi).join(","));
  };
  const badge = (v) => (v.baseFret <= 1 ? "open" : `${v.baseFret}fr`);

  // the TAPPED chord's notes (not a substitution or a chord ◀ / ▶ walked to: those have no notes in the chart)
  const tapped = !stack.length && !walked ? choices[Math.min(idx, choices.length - 1)] : null;
  const reading = useMemo(() => (tapped ? readChord(_choiceMidis(tapped), { useSharp }) : null), [tapped, useSharp]);
  const confCol = (c) => (c >= 0.999 ? C.green : c >= 0.7 ? C.cyan : "#e9a24b");
  const hearChart = () => {
    if (!reading) return;
    if (player.current) player.current.stop();
    const score = { timeSig: [4, 4], bars: [{ number: 1, events: [{ symbol: cur.symbol, beat: 0, durBeats: 3, qbeat: 0, qdur: 3, midis: reading.midis }] }] };
    player.current = playScore(score, 100, { onEnd: () => setHeard("") });
    setHeard("chart");
  };
  const canRename = !!(onRename && tapped && tapped.key);
  // Enter in the name box must preventDefault: focus returns to the chord button on close, and the same keystroke's
  // keypress would "click" it and reopen the sheet (caught by bench/sheet-e2e.mjs)
  const rename = (sym) => {
    const v = (sym || "").trim(); if (!canRename || !v || v === tapped.symbol) { setRenaming(false); return; }
    const k = tapped.key, before = tapped.symbol, detected = tapped.detected;
    onRename(k, v, detected);
    showToast({ text: `${before} → ${v}`, action: { label: "Undo", fn: () => onRename(k, before, detected) } });
    closeRef.current();
  };
  // drag the handle down to dismiss (a flick or > 110 px); otherwise it springs back
  const onHandleDown = (e) => { dragRef.current = { y0: e.clientY, t0: performance.now(), dy: 0 }; setDragging(true); try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {} };
  const onHandleMove = (e) => { const d = dragRef.current; if (!d) return; d.dy = Math.max(0, e.clientY - d.y0); setDragY(d.dy); };
  const onHandleUp = () => {
    const d = dragRef.current; dragRef.current = null; setDragging(false); if (!d) return;
    const v = d.dy / Math.max(1, performance.now() - d.t0);
    if (d.dy > 110 || (d.dy > 30 && v > 0.6)) { setDragY(window.innerHeight || 900); setTimeout(() => closeRef.current(), _reducedMotion() ? 0 : 180); }
    else setDragY(0);
  };

  const inner = (
    <>
        {!wide && <div data-sheet-handle aria-hidden="true" onPointerDown={onHandleDown} onPointerMove={onHandleMove} onPointerUp={onHandleUp} onPointerCancel={onHandleUp}
          style={{ flex: "none", height: 26, display: "flex", alignItems: "center", justifyContent: "center", cursor: dragging ? "grabbing" : "grab", touchAction: "none" }}>
          <div style={{ width: 40, height: 5, borderRadius: 3, background: C.border }} />
        </div>}
        {/* ONE scroll area under the handle (review on #165): on a short screen — a phone in landscape — the reading
            and the instrument rows no longer push the diagrams out of reach. The title row with × stays pinned. */}
        <div ref={body} data-sheet-scroll className="tdp-scroll" style={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", WebkitOverflowScrolling: "touch" }}>
        <div data-sheet-title style={{ position: "sticky", top: 0, zIndex: 2, background: C.panel, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "0 16px 8px" }}>
          <span style={{ font: `700 26px ${CHORD_FONT}`, color: C.amber }}>{title}</span>
          {stack.length > 0 && (
            <button onClick={() => setStack((s) => s.slice(0, -1))} style={{ ...chip(C), padding: "2px 9px" }}>← {stack.length > 1 ? stack[stack.length - 2] : base.symbol}</button>
          )}
          <button ref={closeBtn} onClick={onClose} aria-label="close" style={{ marginLeft: "auto", background: C.bg, border: `1px solid ${C.amber}`, color: C.amber, borderRadius: 12, padding: "6px 14px", fontSize: 15, cursor: "pointer" }}>×</button>
        </div>
        <div style={{ padding: "0 16px 12px", borderBottom: `1px solid ${C.border}` }}>
          {reading && (
            <div data-chord-reading style={{ marginTop: 10, background: C.bg, border: `1px solid ${C.border}`, borderRadius: 16, padding: "10px 12px" }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap", fontSize: 12, color: C.dim }}>
                <span style={{ color: C.text, fontWeight: 600 }}>Notes in this chord</span>
                {reading.confidence != null && <span style={{ color: confCol(reading.confidence), fontWeight: 600 }}>{Math.round(reading.confidence * 100)}% match{reading.missing ? ` · missing ${reading.missing}` : ""}{reading.extra ? ` · +${reading.extra} extra` : ""}</span>}
                {reading.symbol !== cur.symbol && <span>· the notes read as <b style={{ color: C.chord, fontFamily: CHORD_FONT }}>{reading.symbol}</b></span>}
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                {reading.notes.map((n) => (
                  <span key={n.pc} style={{ display: "inline-flex", alignItems: "baseline", gap: 4, background: C.raised, border: `1px solid ${n.bass ? C.amber : C.border}`, borderRadius: 999, padding: "3px 10px", fontSize: 13 }}>
                    <b style={{ color: C.text, fontFamily: CHORD_FONT }}>{n.name}</b>
                    {n.interval && <span style={{ color: C.cyan, fontSize: TYPE.xs }}>{n.interval}</span>}
                    {n.bass && <span style={{ color: C.amber, fontSize: TYPE.xs }}>bass</span>}
                  </span>
                ))}
              </div>
              {reading.secondOpinion && (
                <div style={{ fontSize: TYPE.xs, color: C.dim, marginTop: 8, lineHeight: 1.5 }}>
                  <span style={{ color: C.cyan }}>Second opinion:</span> <b style={{ color: C.text, fontFamily: CHORD_FONT }}>{reading.secondOpinion.symbol}</b> ({Math.round(reading.secondOpinion.confidence * 100)}%, model) — the engine was unsure; the chart keeps the engine's read.
                </div>
              )}
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginTop: 10 }}>
                <button onClick={hearChart} style={{ ...chip(C), padding: "4px 12px", color: heard === "chart" ? C.green : C.amber, borderColor: heard === "chart" ? C.green : C.border }}><Ico n="play" /> Hear it</button>
                {canRename && !renaming && <button onClick={() => { setDraftName(tapped.symbol); setRenaming(true); }} style={{ ...chip(C), padding: "4px 12px" }}><Ico n="write" /> Change chord</button>}
                {canRename && renaming && (
                  <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                    <input autoFocus value={draftName} onChange={(e) => setDraftName(e.target.value)} aria-label="new chord name"
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); rename(draftName); } if (e.key === "Escape") { e.stopPropagation(); setRenaming(false); } }}
                      style={{ width: 110, background: C.raised, color: C.amber, border: `1px solid ${C.amber}`, borderRadius: 12, padding: "5px 8px", font: `700 14px ${CHORD_FONT}` }} />
                    <button onClick={() => rename(draftName)} style={{ ...chip(C), padding: "4px 12px", color: C.green, borderColor: C.green }}>Save</button>
                  </span>
                )}
              </div>
              {reading.alternatives.length > 0 && (
                <div style={{ marginTop: 10 }}>
                  <div style={{ fontSize: TYPE.xs, color: C.dim, marginBottom: 6 }}>Could also be{canRename ? " — tap to use that name" : ""}</div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {reading.alternatives.map((a) => (
                      <button key={a.symbol} onClick={() => (canRename ? rename(a.symbol) : setStack((st) => [...st, a.symbol]))} title={a.name}
                        style={{ ...chip(C), padding: "4px 10px", color: C.text }}><b style={{ fontFamily: CHORD_FONT }}>{a.symbol}</b> <span style={{ color: C.dim }}>{Math.round(a.confidence * 100)}%</span></button>
                    ))}
                  </div>
                </div>
              )}
              <details data-readout-details style={{ marginTop: 8, fontSize: TYPE.xs, color: C.dim }}>
                <summary style={{ cursor: "pointer", minHeight: 28, display: "flex", alignItems: "center" }}>Details: bit masks and ranking scores</summary>
                <div style={{ marginTop: 6, lineHeight: 1.6, fontFamily: MONO_FONT }}>
                  <div>pitch classes 0b{toBinary12(reading.masks.chord)} = {reading.masks.chord}</div>
                  {reading.masks.transposed != null && <div>root-relative 0b{toBinary12(reading.masks.transposed)} vs DB 0b{toBinary12(reading.masks.quality)}</div>}
                  {reading.scores.map((c) => <div key={c.symbol}>{c.symbol} · score {c.score.toFixed(2)} · {Math.round(c.confidence * 100)}%</div>)}
                </div>
              </details>
            </div>
          )}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginTop: 8 }}>
            {INSTRUMENT_ORDER.slice(0, 5).map((id) => (
              <button key={id} onClick={() => setInstrument(id)} style={{ ...chip(C), padding: "2px 9px", borderColor: instrument === id ? C.amber : C.border, color: instrument === id ? C.amber : C.dim }}>{INSTRUMENTS[id].name}</button>
            ))}
            {fretted && <>
              <button onClick={() => setLeftHanded(!leftHanded)} title="mirror the diagrams for a left-handed player" style={{ ...chip(C), padding: "2px 9px", borderColor: leftHanded ? C.amber : C.border, color: leftHanded ? C.amber : C.dim }}>{leftHanded ? "left-handed ✓" : "left-handed"}</button>
              <span style={{ fontSize: TYPE.xs, color: C.dim }}>capo</span>
              <button onClick={() => setCapo((c) => Math.max(0, c - 1))} style={{ ...chip(C), padding: "2px 8px" }}>−</button>
              <b style={{ fontSize: 12, color: capo ? C.amber : C.dim, minWidth: 12, textAlign: "center" }}>{capo}</b>
              <button onClick={() => setCapo((c) => Math.min(7, c + 1))} style={{ ...chip(C), padding: "2px 8px" }}>+</button>
            </>}
            {sequence && sequence.length > 1 && <span style={{ marginLeft: "auto", display: "inline-flex", gap: 4, alignItems: "center" }}>
              <button onClick={() => step(-1)} disabled={seqIdx <= 0} style={{ ...chip(C), padding: "2px 9px", opacity: seqIdx <= 0 ? 0.4 : 1 }}><Ico n="left" /> {seqIdx > 0 ? sequence[seqIdx - 1].symbol : ""}</button>
              <button onClick={() => step(1)} disabled={seqIdx >= sequence.length - 1} style={{ ...chip(C), padding: "2px 9px", opacity: seqIdx >= sequence.length - 1 ? 0.4 : 1 }}>next {seqIdx < sequence.length - 1 ? sequence[Math.max(0, seqIdx) + 1].symbol : ""} <Ico n="right" /></button>
            </span>}
          </div>
          {choices.length > 1 && !stack.length && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
              {choices.map((c, i) => (
                <button key={i} onClick={() => { setIdx(i); setWalked(false); setPrevVoicing(null); }} style={{ ...chip(C), padding: "2px 10px", borderColor: i === idx ? C.amber : C.border, color: i === idx ? C.amber : C.dim, fontWeight: 700 }}>{c.symbol}</button>
              ))}
            </div>
          )}
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
            <div style={{ display: "inline-flex", border: `1px solid ${C.border}`, borderRadius: 12, overflow: "hidden" }}>
              {[["fingers", "Fingers"], ["intervals", "Intervals"]].map(([m, label]) => (
                <button key={m} onClick={() => setMode(m)}
                  style={{ border: "none", padding: "7px 14px", cursor: "pointer", font: `600 13px ${UI_FONT}`, background: mode === m ? C.amber : C.bg, color: mode === m ? C.bg : C.dim }}>{label}</button>
              ))}
            </div>
            <span style={{ fontSize: 12, color: C.cyan }}>{data ? `${data.total} voicing${data.total === 1 ? "" : "s"}` : "loading…"}</span>
          </div>
        </div>

        <div style={{ padding: "4px 16px 18px" }}>
          {libErr && <div style={{ fontSize: TYPE.xs, color: C.red, margin: "10px 0" }}>Chord diagrams couldn't load ({libErr}). Reload to retry.</div>}
          {dict === null && <div style={{ fontSize: TYPE.xs, color: C.amber, margin: "10px 0" }}>The chord dictionary couldn't load ({dictErr}) — showing generated voicings only. Close and reopen to retry.</div>}
          {data && !data.ok && (
            <div style={{ fontSize: 13, color: C.dim, margin: "16px 0", lineHeight: 1.6 }}>
              {data.parsed.error === "NO_CHORD" ? "No chord here (N.C. / rest)." : data.parsed.error === "UNKNOWN_QUALITY" ? `"${cur.symbol}" — the quality "${data.parsed.suffix}" isn't one the voicing parser knows.` : `"${cur.symbol}" isn't a chord symbol.`}
            </div>
          )}
          {data && data.ok && data.parsed.bass && (
            <div style={{ fontSize: TYPE.xs, color: C.dim, margin: "10px 0 0", lineHeight: 1.5 }}>
              Voicings for <b style={{ color: C.text }}>{data.parsed.lookup}</b>; grips with <b style={{ color: C.text }}>{data.parsed.bass}</b> in the bass are listed first.
            </div>
          )}
          {data && data.ok && data.groups.map((g) => (
            <section key={g.id} style={{ marginTop: 18 }}>
              <div style={{ font: "700 14px 'Space Mono', monospace", color: C.amber, letterSpacing: 1, textTransform: "uppercase" }}>{g.title}</div>
              <div style={{ fontSize: TYPE.xs, color: C.dim, margin: "2px 0 10px", lineHeight: 1.5 }}>{g.blurb}</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 10 }}>
                {g.voicings.map((v, i) => {
                  const on = heard === (v.frets || v.midi).join(",");
                  return (
                    <button key={g.id + i} onClick={() => audition(v)} title="tap to hear it"
                      style={{ position: "relative", background: C.bg, border: `1.5px solid ${on ? C.green : C.border}`, borderRadius: 16, padding: "10px 8px 6px", cursor: "pointer", textAlign: "center", color: C.text }}>
                      {v.frets && <span style={{ position: "absolute", top: 7, right: 7, background: C.chord, color: C.bg, borderRadius: 12, padding: "1px 7px", font: "700 11px 'Space Mono', monospace" }}>{badge(v)}</span>}
                      <div style={{ fontSize: TYPE.xs, color: C.cyan, minHeight: 28, padding: v.frets ? "0 40px 0 4px" : "0 4px", textAlign: "left", lineHeight: 1.3 }}>{v.title || v.label || ""}{v.rootless ? " · rootless" : ""}{prevVoicing && v.distance != null ? ` · ${v.distance} st move` : ""}</div>
                      {v.frets ? <VoicingDiagram v={v} mode={mode} lib={lib} C={C} leftHanded={leftHanded} /> : <KeyboardDiagram v={v} mode={mode} C={C} />}
                      <div style={{ fontSize: TYPE.xs, color: C.dim, letterSpacing: 1 }}>{v.frets ? (leftHanded ? v.frets.slice().reverse() : v.frets).map((f) => (f < 0 ? "x" : f)).join(" ") + (v.capo ? ` · capo ${v.capo}` : "") : v.hands && v.hands.left.length && v.hands.right.length ? "LH · RH" : v.hands && v.hands.left.length ? "left hand" : "right hand"}</div>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
          {subs.length > 0 && (
            <section style={{ marginTop: 22, border: `1px solid ${C.border}`, borderRadius: 16, padding: "14px 14px 6px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline" }}>
                <span style={{ font: "700 13px 'Space Mono', monospace", color: C.cyan, letterSpacing: 1 }}>SUBSTITUTIONS &amp; REHARMONIZATION</span>
                <span style={{ fontSize: TYPE.xs, color: C.dim }}>tap to explore</span>
              </div>
              {subs.map((s, i) => (
                <button key={i} onClick={() => setStack((st) => [...st, s.symbol])}
                  style={{ display: "block", width: "100%", textAlign: "left", background: C.bg, border: `1px solid ${C.border}`, borderRadius: 12, padding: "10px 12px", margin: "10px 0", cursor: "pointer", color: C.text }}>
                  <span style={{ font: "700 18px 'Space Mono', monospace", color: C.amber, marginRight: 8 }}>{s.symbol}</span>
                  <span style={{ fontSize: TYPE.xs, color: C.bg, background: C.cyan, borderRadius: 999, padding: "2px 8px", textTransform: "uppercase", letterSpacing: 1, verticalAlign: "middle" }}>{s.category}</span>
                  <div style={{ fontSize: 12, color: C.dim, marginTop: 6, lineHeight: 1.5 }}>{s.reason}</div>
                </button>
              ))}
            </section>
          )}
          <div style={{ fontSize: TYPE.xs, color: C.dim, marginTop: 14, lineHeight: 1.5 }}>
            {instrument === "guitar" ? "Standard tuning." : instrument === "piano" ? "Each hand within a 9th; the arrows walk the chart and rank the next chord's voicings by how little the hands move." : `${INSTRUMENTS[instrument].name} in ${INSTRUMENTS[instrument].strings.map((m) => NOTE_SHARP[m % 12]).join(" ")}${capo ? `, capo ${capo} (frets above the capo)` : ""}. Every grip fits the hand (a "stretch" adds one fret).`} Tap a diagram to hear it. Guitar library shapes: tombatossals/chords-db (MIT), checked against each chord's notes; the rest are derived from the chord's intervals.
          </div>
        </div>
        </div>
    </>
  );
  if (wide) return (
    <aside ref={sheet} role="dialog" aria-modal="false" aria-label={`${title} — chord and voicings`} data-chord-sheet data-inspector className="tdp-inspector"
      style={{ position: "fixed", top: 0, right: 0, bottom: 0, width: 360, boxSizing: "border-box", zIndex: 45, display: "flex", flexDirection: "column", background: C.panel, borderLeft: `1px solid ${C.border}`, boxShadow: "-12px 0 32px rgba(0,0,0,0.4)", paddingTop: "max(14px, env(safe-area-inset-top))" }}>
      {inner}
    </aside>
  );
  return (
    <div role="dialog" aria-modal="true" aria-label={`${title} — chord and voicings`} onClick={onClose} className="tdp-sheet-backdrop"
      style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(4,6,12,0.62)", display: "flex", alignItems: "flex-end", justifyContent: "center", paddingTop: "max(12px, env(safe-area-inset-top))" }}>
      <div ref={sheet} data-chord-sheet className="tdp-sheet" onClick={(e) => e.stopPropagation()}
        style={{ width: "100%", maxWidth: 640, maxHeight: "100%", display: "flex", flexDirection: "column", background: C.panel, border: `1px solid ${C.border}`, borderBottom: "none", borderRadius: "18px 18px 0 0", overflow: "hidden", boxShadow: "0 -12px 40px rgba(0,0,0,0.5)", paddingBottom: "env(safe-area-inset-bottom)",
          transform: dragY ? `translateY(${dragY}px)` : undefined, transition: dragging ? "none" : "transform .26s cubic-bezier(.2,.9,.3,1.12)" }}>
        {inner}
      </div>
    </div>
  );
}

/* ---- ABC file naming (Alembic collision) ------------------------------------
 * iOS / iPadOS / macOS resolve a file's TYPE from its extension, and Apple's Model
 * I/O framework system-declares `.abc` as ALEMBIC — the unrelated 3D-graphics
 * interchange format. So a downloaded `song.abc` shows up in Files/Finder as a 3D
 * object, Quick Look tries to render geometry, and ABC apps aren't offered. The
 * content is fine — it's the extension. The abc 2.1 standard itself names `.txt`
 * as the fallback where a system restricts file types, so on Apple platforms we save
 * `song.abc.txt` (plain text: previews, shares and opens in any ABC app; the `.abc`
 * stays visible in the name) and everywhere else the standard `song.abc` with the
 * registered `text/vnd.abc` type. A one-tap toggle switches between them and is
 * remembered per device (localStorage, try/catch — a convenience, never required). */
const _ABC_EXT_KEY = "ttp:abcExt:v1";
function _isApplePlatform() {
  try {
    const ua = (typeof navigator !== "undefined" && navigator.userAgent) || "";
    return /iPad|iPhone|iPod|Macintosh|Mac OS X/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  } catch (_) { return false; }
}
function _abcExtDefault() {
  try { const v = localStorage.getItem(_ABC_EXT_KEY); if (v === "abc" || v === "abc.txt") return v; } catch (_) {}
  return _isApplePlatform() ? "abc.txt" : "abc";
}
function useAbcExt() {
  const [ext, setExt] = useState(_abcExtDefault);
  const set = (v) => { setExt(v); try { localStorage.setItem(_ABC_EXT_KEY, v); } catch (_) {} };
  return [ext, set];
}
/* `.abc` → the IANA type text/vnd.abc; `.abc.txt` → text/plain, so the browser never
 * "corrects" the extension to match the MIME type. Both are UTF-8 (the abc 2.1 default,
 * and declared in the file header by the engine). */
const abcMimeFor = (ext) => (ext === "abc" ? ABC_MIME : "text/plain") + ";charset=utf-8";
function AbcExtToggle({ C, ext, setExt }) {
  return (
    <span style={{ fontSize: TYPE.xs, color: C.dim }}>
      Saves as <b style={{ color: C.text }}>.{ext}</b>{ext === "abc.txt" ? " — Apple devices read .abc as Alembic 3D, so the ABC standard's .txt fallback is used" : " — the standard ABC extension"}{" · "}
      <button onClick={() => setExt(ext === "abc" ? "abc.txt" : "abc")}
        style={{ ...chip(C), padding: "1px 7px", fontSize: TYPE.xs }}>use .{ext === "abc" ? "abc.txt" : "abc"}</button>
    </span>
  );
}
/* Which chord names an AUDIO decode may write (engine CHORD_VOCABULARIES). Chart = the
 * professional lead-sheet set (no 6/9, sus2, add9; slash chords only where charts write them);
 * Basic = triads/7ths/sus4, never a slash; Full = everything the engine knows. Remembered per
 * device; Chart unless the user picked otherwise. Shared by the chord panel and the stems. */
const _VOCAB_KEY = "ttp:chordVocab";
const VOCAB_CHOICES = [
  ["chart", "Pro", "professional chart names: triads, 7ths, maj7, m7, m7♭5, dim7, sus4, 9ths, m11, 7♭9 — a 6/9 is written maj9 (or maj7), sus2/add9 as the triad, a chord is read from its bass (C#m11, not E6/9/C#); slash only for C/E, C/G, C7/B♭, F/G, D/C, Am/G"],
  ["basic", "Basic", "triads, 7ths, maj7, m7, m7♭5, dim7, sus4 — never a slash; for dense vocal harmony"],
  ["lite", "Lite", "for phones: only triads, 7, maj7, m7 in root position — extensions and slashes fall to the nearest plain chord (C6/9 → C); the lightest analysis"],
  ["full", "Full", "every chord the engine knows (6/9, add9, sus2, altered…) and every inversion as a slash"],
];
/* One live, per-device preference shared by every component that reads it — the Audio panel's
 * picker, the stem charts' picker and every ChartPanel stay in step (a change in one re-renders
 * the others). localStorage is a convenience only: every access is guarded. */
const _prefListeners = new Map();
function _usePref(key, fallback, valid) {
  const [v, setV] = useState(() => { try { const x = localStorage.getItem(key); if (valid(x)) return x; } catch (_) {} return fallback; });
  useEffect(() => {
    const subs = _prefListeners.get(key) || new Set();
    _prefListeners.set(key, subs);
    subs.add(setV);
    return () => { subs.delete(setV); };
  }, [key]);
  const set = (x) => {
    try { localStorage.setItem(key, x); } catch (_) {}
    (_prefListeners.get(key) || new Set()).forEach((fn) => fn(x));
    setV(x);
  };
  return [v, set];
}
function useChordVocab() {
  return _usePref(_VOCAB_KEY, "chart", (x) => !!CHORD_VOCABULARIES[x]);
}
/* How a DETECTED 6/9 is written in Chart/Basic (the tonic-major chart convention): maj9 keeps
 * the 9th that really sounds, maj7 is the plainest, triad = don't detect 6 / 6/9 at all. A 6
 * is written maj7 either way; Basic writes maj9 as maj7. Remembered per device. */
const _SIX9_KEY = "ttp:sixNine";
const SIX9_CHOICES = [["maj9", "maj9"], ["maj7", "maj7"], ["triad", "triad"]];
/* Chord spelling: "key" (the default — roots and slash basses spelled for the key) or "family"
 * (C# Eb F# Ab Bb whatever the key). Remembered per device. */
const _SPELL_KEY = "ttp:spelling";
function useSpellingPref() {
  return _usePref(_SPELL_KEY, "key", (x) => x === "key" || x === "family");
}
function useSixNine() {
  return _usePref(_SIX9_KEY, "maj9", (x) => SIX9_CHOICES.some(([k]) => k === x));
}
/* How the AUDIO decoder reads chords (engine analyzeAudioChordsV2 opts), shared by the chord panel
 * and the stem charts. Per device: how strictly a key the user names is used, and how long a chord
 * must last. The key itself belongs to the song, so the caller owns it (not remembered).
 *   key      "" = the decoder reads the key itself; else the decode is re-run IN that key
 *   keyUse   prefer = out-of-key chords need clearer evidence (chromatic chords still allowed)
 *            only   = only the key's chords plus common borrowed ones (♭VII ♭VI ♭III iv in major;
 *                     IV V7 in minor) — for diatonic songs; wrong for blues / jazz
 *   changes  auto = at least a beat when the evidence is weak (full mixes), else as heard;
 *            1 / 2 / 4 = every chord lasts at least that many beats */
const KEY_USE_CHOICES = [["prefer", "Prefer key", "chords outside the key need clearer evidence; a real chromatic chord (secondary dominant, blues 7th) can still win"], ["only", "Only key chords", "only the key's own chords, plus the common borrowed ones (♭VII, ♭VI, ♭III, iv in a major key; IV and V7 in a minor key) — best for simple diatonic songs, wrong for blues / jazz"]];
const CHANGE_CHOICES = [["auto", "Auto", "as heard — but at least a beat per chord when the evidence is weak (a full mix)"], ["1", "≥ 1 beat", "no chord shorter than a beat"], ["2", "≥ ½ bar", "every chord lasts at least two beats"], ["4", "≥ 1 bar", "one chord per bar at most — a coarse sketch; misses quick changes"]];
function useKeyUse() { return _usePref("ttp:keyUse", "prefer", (x) => x === "prefer" || x === "only"); }
function useChordChanges() { return _usePref("ttp:chordChanges", "auto", (x) => CHANGE_CHOICES.some(([k]) => k === x)); }
/* 🎯 read chords with the trained model too — one switch for the Audio panel and the stems' Full band chart, on unless turned off */
function useChordModel() { const [v, set] = _usePref("ttp:chordModel", "1", (x) => x === "0" || x === "1"); return [v === "1", (on) => set(on ? "1" : "0")]; }
function ChordModelToggle({ C, on, onToggle, disabled }) {
  return <button onClick={onToggle} disabled={disabled} aria-pressed={on} title={CHORD_MODEL_TIP} style={{ ...chip(C), padding: "5px 10px", borderColor: on ? C.green : C.border, color: on ? C.green : C.dim }}>{on ? <><Ico n="target" />{" Chord model ✓"}</> : <><Ico n="target" />{" Chord model"}</>}</button>;
}
/* → the engine opts for a decode */
function chordReadingOpts(songKey, keyUse, changes) {
  const o = {};
  if (songKey) { const k = parseKeyName(songKey); if (k) { o.key = { tonic: k.tonic, mode: k.mode }; o.keyLock = keyUse === "only" ? "strict" : "guide"; } }
  if (changes && changes !== "auto") o.minChordBeats = Number(changes);
  return o;
}
function ChordReadingControls({ C, songKey, onSongKey, detectedKey, keyUse, onKeyUse, changes, onChanges, disabled, useSharp }) {
  const det = detectedKey && typeof detectedKey.tonic === "number" ? keyName(detectedKey, useSharp) : null;
  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 4, alignItems: "center", fontSize: TYPE.xs, color: C.dim }}>
      <select value={songKey || ""} onChange={(e) => onSongKey(e.target.value)} disabled={disabled}
        title="the song's key: pick it and the chords are re-read IN that key (and the chart, numerals and exports use it)"
        style={{ ...chip(C), padding: "3px 9px", borderColor: songKey ? C.green : C.border, color: songKey ? C.green : C.dim, background: C.raised, maxWidth: 170 }}>
        <option value="">{det ? `Song key: auto (${det})` : "Song key: auto"}</option>
        <optgroup label="Major">{KEY_CHOICES.filter((k) => k.mode === "major").map((k) => <option key={"M" + k.name} value={k.name}>{k.name} major</option>)}</optgroup>
        <optgroup label="Minor">{KEY_CHOICES.filter((k) => k.mode === "minor").map((k) => <option key={"m" + k.name} value={k.name}>{k.name.replace(/m$/, "")} minor</option>)}</optgroup>
      </select>
      {songKey && KEY_USE_CHOICES.map(([k, lbl, tip]) => (
        <button key={k} onClick={() => keyUse !== k && onKeyUse(k)} disabled={disabled} title={tip}
          style={{ ...chip(C), padding: "4px 9px", borderColor: keyUse === k ? C.green : C.border, color: keyUse === k ? C.green : C.dim }}>{lbl}{keyUse === k ? " ✓" : ""}</button>
      ))}
      <span style={{ marginLeft: 4 }}>Chord changes:</span>
      {CHANGE_CHOICES.map(([k, lbl, tip]) => (
        <button key={k} onClick={() => changes !== k && onChanges(k)} disabled={disabled} title={tip}
          style={{ ...chip(C), padding: "4px 9px", borderColor: changes === k ? C.amber : C.border, color: changes === k ? C.amber : C.dim }}>{lbl}{changes === k ? " ✓" : ""}</button>
      ))}
    </span>
  );
}
function ChordVocabPicker({ C, value, onChange, sixNine, onSixNine, disabled }) {
  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 4, alignItems: "center", fontSize: TYPE.xs, color: C.dim }}>
      Chord names:
      {VOCAB_CHOICES.map(([k, lbl, tip]) => (
        <button key={k} onClick={() => value !== k && onChange(k)} disabled={disabled} title={tip}
          style={{ ...chip(C), padding: "4px 9px", borderColor: value === k ? C.amber : C.border, color: value === k ? C.amber : C.dim }}>{lbl}{value === k ? " ✓" : ""}</button>
      ))}
      {onSixNine && value !== "full" && value !== "lite" && (
        <label title="a heard 6/9 is written as… (a 6 is written maj7) — the tonic-major chart convention; triad = don't detect 6 or 6/9" style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
          6/9 →
          <select value={sixNine} onChange={(ev) => onSixNine(ev.target.value)} disabled={disabled} style={{ ...chip(C), padding: "3px 6px", background: C.raised }}>
            {SIX9_CHOICES.map(([k, lbl]) => <option key={k} value={k}>{value === "basic" && k === "maj9" ? "maj7 (Basic)" : lbl}</option>)}
          </select>
        </label>
      )}
    </span>
  );
}
/* Export preview: the generated text (or MIDI byte summary) + copy/download. */
/* The Share menu (redesign step 2, UX review #9): exports ordered by what they are FOR, each with a one-line
 * description. [format, its name (also the button's accessible name), what it is for]. */
const SHARE_GROUPS = [
  { title: "FOR NOTATION APPS", items: [
    ["musicxml", "MusicXML", "Notation app", "MuseScore, Sibelius, Dorico, Guitar Pro — notes, chord symbols, sections"],
    ["midi", "MIDI", "DAW or keyboard", "the voicings on the chart's tempo"],
    ["alphatex", "AlphaTex (tab)", "Guitar tab", "strings, frets and techniques — opens in alphaTab viewers"],
  ] },
  { title: "AS TEXT", items: [
    ["chordpro", "ChordPro", "Chord chart", "for songbook apps"],
    ["abc", "ABC", "Folk notation", "abcnotation.com, abcjs, EasyABC — playable notes and chords"],
  ] },
  { title: "ADVANCED", advanced: true, items: [
    ["csmpn", "CSMPN", "Chord Sheet Maker Pro text", "its own chart format (the button above sends it for you)"],
    ["csml", "ChordSlashML", "Slash-rhythm text", "Chord Sheet Maker Pro's slash-rhythm editor"],
    ["music", "AI-audio prompt", "AI audio prompt", "a `listenhub music generate` command — needs the ListenHub CLI in your own terminal"],
  ] },
];

function ExportPanel({ exp, setExp, C, bpm, semis, copy, download, copied, downloaded, extOf, abcExt, setAbcExt, score, share }) {
  if (!exp) return null;
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
        <span style={{ fontSize: TYPE.xs, letterSpacing: 2, color: C.dim }}>EXPORT · {exp.fmt === "abc" ? "ABC NOTATION" : exp.fmt === "musicxml" ? "MUSICXML" : exp.fmt === "midi" ? "MIDI FILE" : exp.fmt === "csmpn" ? "CSMPN" : exp.fmt === "csml" ? "CHORDSLASHML" : exp.fmt === "music" ? "LISTENHUB · GENERATE AUDIO" : exp.fmt === "alphatex" ? "ALPHATEX · TAB" : "CHORDPRO"}</span>
        <span style={{ display: "inline-flex", gap: 6 }}>
          {!exp.bytes && <button onClick={copy} style={{ ...chip(C), padding: "3px 9px", borderColor: copied ? C.green : C.border, color: copied ? C.green : C.dim }}>{copied ? "copied ✓" : "copy"}</button>}
          {share && typeof navigator !== "undefined" && navigator.share && <button onClick={share} title="send it with the share sheet (Files, Mail, AirDrop, another app)" style={{ ...chip(C), padding: "3px 9px", color: C.cyan }}>↗ share</button>}
          <button onClick={download} title={`download as .${extOf(exp.fmt)}`} style={{ ...chip(C), padding: "3px 9px", borderColor: downloaded ? C.green : C.border, color: downloaded ? C.green : C.text }}>{downloaded ? "saved ✓" : <><Ico n="download" />{" download"}</>}</button>
          <button onClick={() => setExp(null)} style={{ ...chip(C), padding: "3px 9px" }}>close</button>
        </span>
      </div>
      {exp.bytes ? (
        <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 12, padding: "12px 12px", fontSize: 12, color: C.dim, lineHeight: 1.6 }}>
          <Ico n="perform" /> Standard MIDI File · {exp.bytes.length.toLocaleString()} bytes · ♩={score && score.tempoMap ? "~" : ""}{Math.round(bpm * 10) / 10}{score && score.tempoMap ? ` (${score.tempoMap.length} tempo changes)` : ""}{semis ? ` · transposed ${semis > 0 ? "+" : ""}${semis} st` : ""}. Binary, so there's nothing to copy — hit <b style={{ color: C.cyan }}><Ico n="download" /> download</b> to save the <b>.mid</b> and open it in any DAW or notation app.
        </div>
      ) : (
        <textarea readOnly value={exp.text} spellCheck={false} className="tdp-scroll"
          style={{ width: "100%", height: 120, resize: "vertical", boxSizing: "border-box", background: C.bg, color: C.text, border: `1px solid ${C.border}`, borderRadius: 12, padding: 10, fontSize: 12, lineHeight: 1.5, fontFamily: MONO_FONT, outline: "none" }} />
      )}
      {exp.fmt === "abc" && <div style={{ fontSize: TYPE.xs, color: C.dim, marginTop: 6, lineHeight: 1.6 }}>ABC notation 2.1 (UTF-8, <code>%abc-2.1</code> header) — real, playable notes + chord symbols, pitches written against the key signature. Copy it into any ABC player (e.g. abcjs / the editor at abcnotation.com), or download.<br />{setAbcExt && <AbcExtToggle C={C} ext={abcExt} setExt={setAbcExt} />}</div>}
      {exp.fmt === "musicxml" && <div style={{ fontSize: TYPE.xs, color: C.dim, marginTop: 6 }}>Save as <b>.musicxml</b> and open in MuseScore / Guitar Pro — carries chord symbols + notes + meter. Round-trips back into this app.</div>}
      {exp.fmt === "csmpn" && <div style={{ fontSize: TYPE.xs, color: C.dim, marginTop: 6 }}><b>Chord Sheet Maker Pro</b>'s native fake-book source (one chord = one bar; <code>_</code> splits a bar) — also carries the real fingering (<code>{"{tab}"}</code>) and decoded strum rhythm (<code>{"{hybrid}"}</code>). Paste into Pro's editor, or use <b>→ Chord Sheet Maker Pro</b> to send it straight there.</div>}
      {exp.fmt === "csml" && <div style={{ fontSize: TYPE.xs, color: C.dim, marginTop: 6 }}><b>ChordSlashML</b> — Pro's beat-slotted notation (<code>{"|"}</code> measures, <code>_</code> holds, <code>.</code> rests). Paste into Pro's <b>ChordSlashML</b> live editor.</div>}
      {exp.fmt === "alphatex" && <div style={{ fontSize: TYPE.xs, color: C.dim, marginTop: 6, lineHeight: 1.6 }}><b>AlphaTex</b> — alphaTab's tab text: every note with its <b>string</b> and fret, the tuning, meter, sections, and the techniques the file carried (hammer-ons, slides, bends with their size, vibrato, palm mutes, harmonics…). To see and hear it, use the <b>Tab</b> view above, or upload the saved <b>.alphatex</b> in <b>MusicXML / GP</b> mode; any alphaTab viewer reads it too. Notes without a written tab (audio, ML or a transposed chart) get an <b>inferred</b> fingering — playable, not necessarily the player's.</div>}
      {exp.fmt === "music" && <div style={{ fontSize: TYPE.xs, color: C.dim, marginTop: 6 }}>A ready-to-run <b>ListenHub / Mureka</b> command (<code>@marswave/listenhub-cli</code>, <code>npm i -g</code>, Node ≥ 20) that turns this chart's key / tempo / meter / progression into a prompt for a fresh AI track. The CLI needs Node + login, so it runs in <b>your</b> terminal — <b>copy</b> it, then <code>listenhub auth login</code> once and paste. The <b>recognize → generate</b> half of the pipeline.</div>}
    </div>
  );
}

/* ---- Live tuner (Wave 3 #11 mic seam) ------------------------------------
 * BROWSER-ONLY glue (engine stays pure): getUserMedia + AudioContext → Float32
 * time-domain frames → the engine's pure YIN `detectPitch`, polled on rAF. This
 * is the mic analogue of the PDF.js seam; it can't be headless-tested, so it's
 * heavily feature-detected + try/catch'd and degrades to a clear message. Shows
 * the live note, a ±50¢ tuning meter, frequency and clarity. Monophonic (one
 * note at a time) — the foundation Practice mode (#12) will build on. */
function LiveTuner({ C, useSharp }) {
  const [listening, setListening] = useState(false);
  const [pitch, setPitch] = useState(null);   // { note, freq, cents, clarity, target, string }
  const [err, setErr] = useState("");
  // Reference tuning (per device). Default = the stretch preset (engine TUNER_DEFAULT): each
  // string's preset Hz reads 0¢. Read through a ref so the rAF loop sees a change at once.
  const [presetId, setPresetId] = _usePref("ttp:tunerPreset", TUNER_DEFAULT, (x) => TUNER_PRESETS.some((p) => p.id === x));
  const presetRef = useRef(presetId);
  presetRef.current = presetId;
  const preset = tunerPreset(presetId);
  const ref = useRef({});

  const stop = () => {
    const s = ref.current;
    if (s.raf) cancelAnimationFrame(s.raf);
    if (s.stream) s.stream.getTracks().forEach((t) => { try { t.stop(); } catch (_) {} });
    if (s.ctx && s.ctx.state !== "closed") { try { s.ctx.close(); } catch (_) {} }
    ref.current = {};
    setListening(false);
  };
  useEffect(() => stop, []); // stop on unmount

  const start = async () => {
    setErr("");
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { setErr("Microphone access isn't available in this browser."); return; }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { setErr("Web Audio isn't available in this browser."); stream.getTracks().forEach((t) => t.stop()); return; }
      const ctx = new AC();
      if (ctx.state === "suspended") { try { await ctx.resume(); } catch (_) {} }
      const srcNode = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      srcNode.connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      ref.current = { stream, ctx, analyser, buf };
      setListening(true);
      const tick = () => {
        const s = ref.current; if (!s.analyser) return;
        if (s.analyser.getFloatTimeDomainData) s.analyser.getFloatTimeDomainData(s.buf);
        else { s.byte = s.byte || new Uint8Array(s.analyser.fftSize); s.analyser.getByteTimeDomainData(s.byte); for (let i = 0; i < s.buf.length; i++) s.buf[i] = (s.byte[i] - 128) / 128; }
        const now = (typeof performance !== "undefined" ? performance.now() : Date.now());
        if (now - (s.last || 0) > 70) {                       // throttle UI updates
          s.last = now;
          const p = detectPitch(s.buf, s.ctx.sampleRate, { useSharp });
          const r = p && p.clarity > 0.7 ? tunerReading(p.freq, presetRef.current, useSharp) : null;
          if (r) setPitch({ note: r.note, freq: p.freq, cents: Math.round(r.cents), clarity: p.clarity, target: r.target, string: r.string });
        }
        s.raf = requestAnimationFrame(tick);
      };
      ref.current.raf = requestAnimationFrame(tick);
    } catch (e) {
      setErr(e && e.name === "NotAllowedError" ? "Microphone permission was denied — allow it in your browser settings and try again." : "Couldn't start the microphone.");
      stop();
    }
  };

  const inTune = pitch && Math.abs(pitch.cents) <= 5;
  const centsColor = !pitch ? C.dim : inTune ? C.green : Math.abs(pitch.cents) <= 15 ? C.amber : C.red;
  return (
    <section className="panel-rise" style={{ position: "relative", background: C.panel, border: `1px solid ${C.border}`, borderRadius: 16, padding: 20, maxWidth: 560, margin: "0 auto" }}>
      <SectionLabel C={C}>TUNER</SectionLabel>
      <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 12, padding: "26px 16px", textAlign: "center", marginBottom: 14 }}>
        <div style={{ fontFamily: "'Space Mono', monospace", fontWeight: 700, fontSize: 64, lineHeight: 1, color: pitch ? C.cyan : C.dim }}>
          {pitch ? pitch.note : listening ? "…" : "—"}
        </div>
        {pitch && <div style={{ marginTop: 10, fontSize: 12, color: C.dim }}>{pitch.freq.toFixed(1)} Hz · {pitch.cents > 0 ? "+" : ""}{pitch.cents}¢ · clarity {Math.round(pitch.clarity * 100)}%</div>}
        {pitch && <div style={{ marginTop: 4, fontSize: TYPE.xs, color: C.dim }}>{pitch.string ? `String ${pitch.string} · ` : ""}target {pitch.target.toFixed(1)} Hz</div>}
        {!pitch && listening && <div style={{ marginTop: 10, fontSize: 12, color: C.dim }}>Listening… play a single note.</div>}
      </div>

      {/* ±50¢ tuning meter */}
      <div style={{ position: "relative", height: 14, background: C.bg, border: `1px solid ${C.border}`, borderRadius: 12, marginBottom: 6, overflow: "hidden" }}>
        <div style={{ position: "absolute", left: "50%", top: 0, bottom: 0, width: 2, background: C.border, transform: "translateX(-50%)" }} />
        {pitch && <div style={{ position: "absolute", top: 1, bottom: 1, width: 6, borderRadius: 3, background: centsColor, left: `calc(${50 + Math.max(-50, Math.min(50, pitch.cents))}% - 3px)`, transition: "left .08s linear, background .1s" }} />}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: TYPE.xs, color: C.dim, marginBottom: 18 }}><span>♭ −50¢</span><span style={{ color: inTune ? C.green : C.dim }}>{inTune ? "IN TUNE" : "0"}</span><span>+50¢ ♯</span></div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, marginBottom: 6, fontSize: 12, color: C.dim }}>
        <label htmlFor="ttp-tuner-preset">Tuning</label>
        <select id="ttp-tuner-preset" value={presetId} onChange={(e) => setPresetId(e.target.value)} style={{ background: C.bg, color: C.text, border: `1px solid ${C.border}`, borderRadius: 8, padding: "4px 6px", fontSize: 12 }}>
          {TUNER_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}{p.id === TUNER_DEFAULT ? " — default" : ""}</option>)}
        </select>
      </div>
      {preset.strings.length > 0 && (
        <div style={{ textAlign: "center", fontSize: TYPE.xs, color: C.dim, marginBottom: 14, fontFamily: "'Space Mono', monospace" }}>
          {[...preset.strings].reverse().map((x) => `${midiToNoteName(x.midi, useSharp)} ${x.freq.toFixed(1)}`).join(" · ")} Hz
        </div>
      )}

      <div style={{ textAlign: "center" }}>
        <button onClick={listening ? stop : start} style={{ ...toggle(C), display: "inline-block", flex: "none", padding: "10px 26px", fontSize: 14, ...(listening ? activeToggle(C) : inactiveToggle(C)), borderColor: listening ? C.green : C.border, color: listening ? C.green : C.text }}>
          {listening ? <><Ico n="stop" />{" Stop"}</> : <><Ico n="mic" />{" Listen"}</>}
        </button>
      </div>
      {err && <div style={{ marginTop: 12, color: C.red, fontSize: 12, textAlign: "center" }}>{err}</div>}
      <div style={{ marginTop: 16, fontSize: TYPE.xs, color: C.dim, lineHeight: 1.6, textAlign: "center" }}>
        Pure-JS YIN detection — locks the fundamental, not an overtone. Best with a clean single note (a tuner / melody line), not full chords. Needs mic permission; nothing leaves your device.
      </div>
    </section>
  );
}

/* ---- Lyrics capture (live speech-to-text via the Web Speech API) -----------
 * BROWSER-ONLY glue (engine stays pure — there is NO DSP for words; lyrics are
 * automatic speech recognition, a trained model). We use the browser's built-in
 * `SpeechRecognition`, so there is zero model download and nothing to bundle.
 *
 * HONEST LIMITS (surfaced in the UI, not hidden):
 *  - It listens to the LIVE MICROPHONE, not an uploaded file — the standard Web
 *    Speech API has no file input. Workflow: play the song out loud on any
 *    speaker; this transcribes the vocals the mic hears.
 *  - NOT supported on iOS Safari (the app's primary target) — feature-detected
 *    with a clear message there. Works in Chrome / desktop Safari / Edge.
 *  - On Chrome the audio is sent to Google's servers for recognition (the engine
 *    is the browser's, not ours) — so it is NOT fully on-device. Stated in-panel.
 *  - Accuracy is conversational-speech ASR over sung, music-bedded vocals — a
 *    rough draft you clean up, not a karaoke-perfect transcript.
 * Can't be headless-tested (live mic + browser ASR) — device only. */
function LyricsCapture({ C }) {
  const [listening, setListening] = useState(false);
  const [finalText, setFinalText] = useState("");
  const [interim, setInterim] = useState("");
  const [err, setErr] = useState("");
  const [lang, setLang] = useState("en-US");
  const [copied, setCopied] = useState(false);
  const [level, setLevel] = useState(0);       // live mic RMS (0..~0.5) — proof sound is reaching the mic
  const [quiet, setQuiet] = useState(false);   // level ~0 for several seconds while "listening" → warn
  const [noWords, setNoWords] = useState(false); // sound IS arriving but ASR finds no words → explain
  const ref = useRef({});

  const SR = (typeof window !== "undefined") && (window.SpeechRecognition || window.webkitSpeechRecognition);
  const supported = !!SR;

  /* Level meter: a parallel getUserMedia + AnalyserNode tap (same seam as
   * LiveTuner). SpeechRecognition gives ZERO feedback about the input signal —
   * this is what lets the panel tell "mic is dead / wrong input device" apart
   * from "sound arrives but the recognizer can't parse singing". Optional: if
   * it can't start, recognition still runs without it. */
  const stopMeter = () => {
    const s = ref.current;
    if (s.raf) { cancelAnimationFrame(s.raf); s.raf = null; }
    if (s.stream) { s.stream.getTracks().forEach((t) => { try { t.stop(); } catch (_) {} }); s.stream = null; }
    if (s.ctx && s.ctx.state !== "closed") { try { s.ctx.close(); } catch (_) {} }
    s.ctx = null; s.an = null;
    setLevel(0); setQuiet(false);
  };
  const startMeter = async () => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { stream.getTracks().forEach((t) => { try { t.stop(); } catch (_) {} }); return; }
      const ctx = new AC();
      if (ctx.state === "suspended") { try { await ctx.resume(); } catch (_) {} }
      const an = ctx.createAnalyser(); an.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Float32Array(an.fftSize);
      Object.assign(ref.current, { stream, ctx, an, buf, quietMs: 0, lastT: 0, uiT: 0 });
      const tick = () => {
        const s = ref.current; if (!s.an) return;
        if (s.an.getFloatTimeDomainData) s.an.getFloatTimeDomainData(s.buf);
        else { s.byte = s.byte || new Uint8Array(s.an.fftSize); s.an.getByteTimeDomainData(s.byte); for (let i = 0; i < s.buf.length; i++) s.buf[i] = (s.byte[i] - 128) / 128; }
        let sum = 0; for (let i = 0; i < s.buf.length; i++) sum += s.buf[i] * s.buf[i];
        const rms = Math.sqrt(sum / s.buf.length);
        const now = (typeof performance !== "undefined" ? performance.now() : Date.now());
        const dt = s.lastT ? now - s.lastT : 0; s.lastT = now;
        s.quietMs = rms < 0.01 ? (s.quietMs || 0) + dt : 0;   // ~silence at the mic
        if (now - (s.uiT || 0) > 90) { s.uiT = now; setLevel(rms); setQuiet(s.quietMs > 3000); }
        s.raf = requestAnimationFrame(tick);
      };
      ref.current.raf = requestAnimationFrame(tick);
    } catch (_) {} // meter is a diagnostic extra — recognition runs without it
  };

  const stop = () => {
    const s = ref.current;
    s.wantStop = true;
    if (s.rec) { try { s.rec.stop(); } catch (_) {} }
    stopMeter();
    setListening(false); setInterim(""); setNoWords(false);
  };
  useEffect(() => stop, []); // stop + release the mic on unmount

  /* Build a wired recognizer. Split out so the onend auto-restart can fall back
   * to a FRESH instance — Chrome can throw InvalidStateError on an immediate
   * re-start(), and the old silent `catch {}` left the session dead behind a
   * "Listening…" light (the reported bug). */
  const makeRec = () => {
    const rec = new SR();
    rec.continuous = true;       // keep going across pauses
    rec.interimResults = true;   // show words as they're heard
    rec.lang = lang;
    rec.onresult = (e) => {
      let live = "", done = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) done += r[0].transcript; else live += r[0].transcript;
      }
      if (done.trim() || live.trim()) { ref.current.noSpeech = 0; setNoWords(false); }
      if (done.trim()) setFinalText((t) => (t ? t.replace(/\s+$/, "") + "\n" : "") + done.trim());
      setInterim(live);
    };
    rec.onerror = (ev) => {
      const k = ev && ev.error;
      if (k === "no-speech") {                                          // recognizer heard nothing it calls speech; onend auto-restarts
        const s = ref.current; s.noSpeech = (s.noSpeech || 0) + 1;
        if (s.noSpeech >= 2) setNoWords(true);                          // recurring → tell the user why nothing appears
        return;
      }
      if (k === "aborted") return;                                      // benign; onend auto-restarts
      if (k === "audio-capture") { stopMeter(); return; }               // mic busy — free our meter tap so the recognizer can grab it; onend retries
      if (k === "not-allowed" || k === "service-not-allowed") { setErr("Microphone permission was denied — allow it in your browser settings and try again."); stop(); }
      else setErr("Speech recognition error: " + (k || "unknown") + ".");
    };
    rec.onend = () => {
      const s = ref.current;
      if (s.wantStop || s.rec !== rec) { if (s.wantStop) { setInterim(""); setListening(false); } return; }
      // Web Speech ends on silence — restart to capture a whole song. Restart
      // async, and on failure rebuild the recognizer; if THAT fails, say so
      // instead of leaving a dead session that claims to be listening.
      setTimeout(() => {
        const s2 = ref.current;
        if (s2.wantStop || s2.rec !== rec) return;
        try { rec.start(); }
        catch (_) {
          try { const fresh = makeRec(); s2.rec = fresh; fresh.start(); }
          catch (__) { setErr("Speech recognition stopped and couldn't restart — tap Listen to start again."); setListening(false); setInterim(""); }
        }
      }, 120);
    };
    return rec;
  };

  const start = () => {
    setErr(""); setNoWords(false);
    if (!supported) { setErr("Live lyrics capture isn't supported in this browser (notably iOS Safari). Try Chrome, Edge or desktop Safari."); return; }
    try {
      const rec = makeRec();
      ref.current = { rec, wantStop: false, noSpeech: 0 };
      rec.start();
      setListening(true);
      startMeter();              // fire-and-forget; failure just means no level bar
    } catch (_) { setErr("Couldn't start speech recognition."); stop(); }
  };

  const restart = () => { stop(); setTimeout(start, 120); };               // apply a language change to a live session
  const clear = () => { setFinalText(""); setInterim(""); };
  const copy = () => {
    const txt = finalText.trim(); if (!txt) return;
    try { navigator.clipboard.writeText(txt); setCopied(true); setTimeout(() => setCopied(false), 1200); } catch (_) {}
  };
  const download = () => {
    const txt = finalText.trim(); if (!txt) return;
    try {
      const blob = new Blob([txt + "\n"], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = "lyrics.txt";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (_) {}
  };

  const LANGS = [["en-US", "English (US)"], ["en-GB", "English (UK)"], ["es-ES", "Español"], ["fr-FR", "Français"], ["de-DE", "Deutsch"], ["it-IT", "Italiano"], ["pt-BR", "Português"], ["ja-JP", "日本語"]];

  return (
    <section className="panel-rise" style={{ position: "relative", background: C.panel, border: `1px solid ${C.border}`, borderRadius: 16, padding: 20, maxWidth: 620, margin: "0 auto" }}>
      <SectionLabel C={C}>LISTEN FOR LYRICS (experimental)</SectionLabel>
      <div style={{ fontSize: 12, color: C.dim, lineHeight: 1.6, marginBottom: 14 }}>
        Play the song out loud on any speaker and tap <b>Listen</b> — this transcribes the vocals your mic hears, live. It uses your <b>browser's built-in</b> speech recognition (no model download). Best on clean, vocal-forward audio; treat the result as a draft to tidy.
      </div>

      {!supported ? (
        <div style={{ fontSize: 13, color: C.amber, background: C.bg, border: `1px solid ${C.border}`, borderRadius: 12, padding: 16, lineHeight: 1.6 }}>
          Live lyrics capture isn't available in this browser — the Web Speech API is unsupported here (notably <b>iOS Safari</b>). It works in <b>Chrome</b>, <b>Edge</b> and <b>desktop Safari</b>.
        </div>
      ) : (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 14 }}>
            <button onClick={listening ? stop : start} style={{ ...toggle(C), flex: "none", padding: "9px 22px", fontSize: 14, ...(listening ? activeToggle(C) : inactiveToggle(C)), borderColor: listening ? C.red : C.amber, color: listening ? C.red : C.amber }}>
              {listening ? <><Ico n="stop" />{" Stop"}</> : <><Ico n="mic" />{" Listen"}</>}
            </button>
            <select value={lang} onChange={(e) => { setLang(e.target.value); if (listening) restart(); }} style={{ ...chip(C), padding: "7px 10px", cursor: "pointer" }}>
              {LANGS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            {listening && <span style={{ fontSize: 12, color: C.red, display: "inline-flex", alignItems: "center", gap: 6 }}><span style={{ width: 8, height: 8, borderRadius: "50%", background: C.red, display: "inline-block", animation: "pulse 1s infinite" }} />Listening…</span>}
            {listening && (
              <span title="live microphone input level — if this doesn't move, no sound is reaching the mic" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span style={{ position: "relative", width: 90, height: 8, background: C.bg, border: `1px solid ${C.border}`, borderRadius: 4, overflow: "hidden", display: "inline-block" }}>
                  <span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${Math.min(100, Math.round(level * 400))}%`, background: level > 0.01 ? C.green : C.dim, transition: "width .09s linear" }} />
                </span>
                <span style={{ fontSize: TYPE.xs, color: level > 0.01 ? C.green : C.dim }}>mic</span>
              </span>
            )}
          </div>

          {listening && quiet && (
            <div style={{ fontSize: 12, color: C.amber, background: C.bg, border: `1px solid ${C.amber}`, borderRadius: 12, padding: "8px 12px", marginBottom: 12, lineHeight: 1.6 }}>
              <Ico n="warn" /> <b>No sound is reaching the microphone.</b> The recognizer is running but has nothing to hear — check which input device your browser is using (site mic settings / OS sound input), that the mic isn't muted, and that the song is playing out loud near it.
            </div>
          )}
          {listening && !quiet && noWords && (
            <div style={{ fontSize: 12, color: C.dim, background: C.bg, border: `1px solid ${C.border}`, borderRadius: 12, padding: "8px 12px", marginBottom: 12, lineHeight: 1.6 }}>
              <Ico n="mic" /> Sound is reaching the mic, but the recognizer hasn't caught any <i>words</i> yet — browser speech recognition is built for talking and struggles with singing over instruments. Try a vocal-forward section, turn the vocal up (or use an isolated-vocal stem), and move the speaker closer to the mic.
            </div>
          )}

          <div style={{ minHeight: 140, maxHeight: 300, overflowY: "auto", background: C.bg, border: `1px solid ${C.border}`, borderRadius: 12, padding: 14, fontSize: 14, lineHeight: 1.7, color: C.text, whiteSpace: "pre-wrap", marginBottom: 12 }}>
            {finalText ? finalText : !listening && <span style={{ color: C.dim }}>Transcribed lyrics will appear here…</span>}
            {interim && <span style={{ color: C.dim }}>{finalText ? " " : ""}{interim}</span>}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button onClick={copy} disabled={!finalText.trim()} style={{ ...chip(C), padding: "6px 14px", opacity: finalText.trim() ? 1 : 0.4, color: copied ? C.green : C.text, borderColor: copied ? C.green : C.border }}>{copied ? "✓ Copied" : "Copy"}</button>
            <button onClick={download} disabled={!finalText.trim()} style={{ ...chip(C), padding: "6px 14px", opacity: finalText.trim() ? 1 : 0.4 }}>Download .txt</button>
            <button onClick={clear} disabled={!finalText.trim() && !interim} style={{ ...chip(C), padding: "6px 14px", opacity: (finalText.trim() || interim) ? 1 : 0.4, color: C.dim }}>Clear</button>
          </div>
        </>
      )}

      {err && <div style={{ marginTop: 12, color: C.red, fontSize: 12 }}>{err}</div>}
      <div style={{ marginTop: 16, fontSize: TYPE.xs, color: C.dim, lineHeight: 1.6 }}>
        Note: in Chrome the audio is sent to Google's speech servers for recognition (the recognizer is the browser's, not this app) — so unlike the rest of Tab Translator, lyrics capture isn't fully on-device. Needs mic permission.
      </div>
    </section>
  );
}

/* ---- Lyrics panel wrapper: live speech-to-text OR import chords/ChordPro ----
 * The mode-level "Lyrics" tab now offers two sub-tools, switched here so the top
 * mode row stays uncluttered:
 *   • Live capture — the existing Web Speech mic transcription (LyricsCapture).
 *   • Import — paste/upload a chords-over-lyrics tab or a ChordPro file and get a
 *     clean, lyrics-ONLY sheet back (LyricsImport). */
/* ---- Scan 📷 — chord symbols from a picture or a scanned PDF of a lead sheet ----
 * Path B, text half (docs/OMR-PLAN.md): a fake book's harmony is TEXT above the staff, so no
 * notation model is needed. Each page becomes a grey image here (pdf.js renders a PDF page — the
 * same library Path A loads; an image is drawn to a canvas), then window.TTP_CHORD_OCR reads it
 * in a worker (engine `readChordPage`: staves, bar lines, the chord row, a small CTC recogniser,
 * the chord grammar). Every box is shown on the page, and EVERY chord read is listed for review
 * (ScanReviewRow: a thumbnail of what is written beside what was read) — swipe right to approve,
 * swipe left for "not a chord", tap to edit; or tick rows / "all sure" and approve them in one go,
 * leaving the uncertain ones (filter "To check") to fix. Approve / remove / edit are undoable. Two readers
 * ("Book style": printed — the default — or hand-copied / Real Book), and a one-tap re-read with the other. The chart is `chordPageScore` (4/4 assumed — a picture
 * carries no meter we read) and renders through the normal ChartPanel (edit, transpose, export,
 * → Chord Sheet Maker Pro). The file <input> has NO `accept` (iOS greys out what it can't map).
 * A DIGITAL PDF is read from its TEXT LAYER first (engine pdfChordPages, docs/UG-PRO-PDF-CALIBRATION.md): an exported
 * score — Ultimate Guitar "Pro" tabs are MuseScore engravings — holds every chord symbol, bar number, time signature,
 * section label and tempo as text and every staff / bar line as a path, so it is read exactly, with its own meter
 * and sections, and no reader download. A scan or photo (no text layer) goes to OCR; "↻ Read with OCR instead" and
 * back are one tap. Browser-only glue; not persisted in the session yet. */
// review corrections kept per page file + reading (engine scanCorrectionsUpdate / scanCorrectionsFor), best-effort
const SCAN_FIX_STORE = "ttp:scanFix:v1";
const _scanFixAll = () => { try { return JSON.parse(localStorage.getItem(SCAN_FIX_STORE) || "{}") || {}; } catch (_) { return {}; } };
const _scanFixPut = (key, entry) => { try { localStorage.setItem(SCAN_FIX_STORE, JSON.stringify(scanCorrectionsUpdate(_scanFixAll(), key, entry))); } catch (_) { /* full / private mode: corrections stay for this visit */ } };
async function _scanFileKey(bytes, name) {
  try { const d = await crypto.subtle.digest("SHA-256", bytes); return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join(""); }
  catch (_) { return `${name}:${bytes.length}`; }
}
const SCAN_MAX_PAGES = 12, SCAN_MAX_WIDTH = 1800, CHORD_OCR_SIZE_HINT = "0.6 MB";   // each reader (printed / hand-copied) is 0.6 MB
function _scanGrey(canvas) {
  const ctx = canvas.getContext("2d"), { width, height } = canvas, rgba = ctx.getImageData(0, 0, width, height).data;
  const data = new Uint8Array(width * height);
  for (let i = 0, j = 0; j < data.length; i += 4, j++) data[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
  return { data, width, height, preview: canvas.toDataURL("image/jpeg", 0.82) };
}
async function _scanPdfPages(bytes) {
  const pdf = await openPdfDocument(bytes), out = [], vecs = [];
  for (let i = 1; i <= Math.min(pdf.numPages, SCAN_MAX_PAGES); i++) {
    const pg = await pdf.getPage(i), v1 = pg.getViewport({ scale: 1 });
    const vp = pg.getViewport({ scale: Math.min(4, 1500 / v1.width) });
    const cv = document.createElement("canvas"); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    const ctx = cv.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height);
    await pg.render({ canvasContext: ctx, viewport: vp }).promise;
    out.push(_scanGrey(cv));
    // the vector layer in the SAME viewport, so its token boxes land on the rendered page's pixels; any failure here
    // (an odd PDF, an old pdf.js) only means OCR reads the page
    try {
      const tc = await pg.getTextContent(), ol = await pg.getOperatorList(), fontNames = {};
      // the fonts are loaded once the page is rendered: their real names (Leland, Edwin …) help tell music glyphs from text
      for (const it of tc.items) if (it.fontName && !(it.fontName in fontNames)) { try { fontNames[it.fontName] = (pg.commonObjs.get(it.fontName) || {}).name || ""; } catch (_) { fontNames[it.fontName] = ""; } }
      vecs.push(pdfPageVectors(tc, vp, ol, window.pdfjsLib.OPS, { fontNames }));
    } catch (_) { vecs.push(null); }
  }
  return { imgs: out, vecs: vecs.every(Boolean) ? vecs : null };
}
async function _scanImagePage(file) {
  const bmp = await createImageBitmap(file), k = Math.min(1, SCAN_MAX_WIDTH / bmp.width);
  const cv = document.createElement("canvas"); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
  const ctx = cv.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
  if (bmp.close) bmp.close();
  return { imgs: [_scanGrey(cv)], vecs: null };
}

/* One chord in the scan review list: what is written (a crop of the page) beside what was read.
 * Swipe right = approve, swipe left = not a chord, tap = edit; the checkbox selects it for a bulk
 * approve. Pointer events with touch-action pan-y, so a vertical drag still scrolls the page. */
function ScanReviewRow({ C, it, pg, tok, checked, onCheck, onApprove, onReject, onOpen, onPick, selected, children }) {
  const [dx, setDx] = useState(0);
  const drag = useRef(null);
  const down = (e) => { drag.current = { x: e.clientX, y: e.clientY, moved: false, dx: 0 }; };
  const move = (e) => {
    const d = drag.current; if (!d) return;
    const mx = e.clientX - d.x, my = e.clientY - d.y;
    if (!d.moved && Math.abs(mx) > 10 && Math.abs(mx) > 1.5 * Math.abs(my)) { d.moved = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {} }
    if (d.moved) { d.dx = Math.max(-130, Math.min(130, mx)); setDx(d.dx); }
  };
  const up = () => {
    const d = drag.current; drag.current = null; setDx(0);
    if (!d) return;
    if (!d.moved) onOpen();
    else if (d.dx > 70) onApprove();
    else if (d.dx < -70) onReject();
  };
  const pad = 6, bx0 = Math.max(0, tok.x0 - pad), by0 = Math.max(0, tok.y0 - pad), bw = tok.x1 - tok.x0 + 2 * pad, bh = tok.y1 - tok.y0 + 2 * pad;
  const k = Math.min(36 / bh, 130 / bw);
  const col = it.status === "approved" ? C.green : it.status === "sure" ? C.text : C.amber;
  const badge = it.status === "approved" ? "✓" : it.status === "sure" ? `${Math.round(it.prob * 100)}%` : `${Math.round(it.prob * 100)}% ?`;
  return (
    <div style={{ position: "relative", borderRadius: 12, overflow: "hidden", border: `1px solid ${selected || it.status === "check" ? C.amber : C.border}`, background: dx > 0 ? "rgba(30,142,62,0.25)" : dx < 0 ? "rgba(217,48,37,0.22)" : C.bg }}>
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 14px", fontSize: 12, color: C.text, pointerEvents: "none" }}>
        <span style={{ opacity: dx > 20 ? 1 : 0 }}>✓ approve</span><span style={{ opacity: dx < -20 ? 1 : 0 }}>not a chord <Ico n="close" /></span>
      </div>
      <div onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; setDx(0); }}
        style={{ position: "relative", display: "flex", alignItems: "center", gap: 10, padding: "6px 8px", background: C.panel, transform: `translateX(${dx}px)`, transition: dx ? "none" : "transform 0.15s", touchAction: "pan-y", cursor: "pointer", userSelect: "none" }}>
        <input type="checkbox" checked={checked} onChange={(e) => onCheck(e.target.checked)} onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}
          aria-label={`select bar ${it.bar} ${it.name}`} style={{ width: 18, height: 18, flex: "none" }} />
        <div aria-hidden style={{ flex: "none", width: Math.round(bw * k), height: Math.round(bh * k), borderRadius: 3, background: `#fff url(${pg.preview}) no-repeat`, backgroundSize: `${pg.width * k}px ${pg.height * k}px`, backgroundPosition: `${-bx0 * k}px ${-by0 * k}px` }} />
        <span style={{ fontSize: TYPE.xs, color: C.dim, flex: "none", width: 42 }}>bar {it.bar}</span>
        <span style={{ fontSize: 15, fontWeight: 700, color: col, flex: 1, minWidth: 0, fontFamily: UI_FONT }}>{it.name}{it.rebuilt && it.rebuilt !== "gap" && it.status !== "approved" ? <span title="this PDF draws the ♭ / ♯ as a shape, not text — read from its shape; check it against the page" style={{ fontSize: TYPE.xs, fontWeight: 400, color: C.amber, marginLeft: 6 }}>drawn {it.rebuilt.replace(/b/g, "♭").replace(/#/g, "♯").replace(/[()]/g, "")}</span> : null}</span>
        {it.status === "check" && onPick && it.alternatives.slice(0, 2).map((a) => (
          // the reader's runner-up readings: one tap uses (and approves) it
          <button key={a} onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onPick(a); }}
            title={`use ${a}`} style={{ ...chip(C), flex: "none", padding: "2px 7px", fontSize: TYPE.xs, color: C.text }}>{a}</button>
        ))}
        <span style={{ fontSize: TYPE.xs, color: col, flex: "none" }}>{badge}</span>
      </div>
      {children}
    </div>
  );
}

function ScanPanel({ C, useSharp, pdfReady, incoming, onPicked, onChart, onLinkRecording }) {
  const fileRef = useRef(null);
  const pdfReadyRef = useRef(pdfReady); pdfReadyRef.current = pdfReady;
  const [name, setName] = useState("");
  const [fileName, setFileName] = useState("");    // with its ending: how the chart's song is looked up (HubContext)
  const [busy, setBusy] = useState("");
  const [ocrStall, setOcrStall] = useState(0);    // seconds the chord reader has been silent (m6)
  const [err, setErr] = useState("");
  const [pages, setPages] = useState(null);       // [{ preview, width, height, layout, reads }]
  const [fix, setFix] = useState({});              // "page.box" → chord name, or "" = not a chord
  const [hist, setHist] = useState([]);            // previous `fix` maps, for Undo
  const [sel, setSel] = useState(null);            // "page.box"
  const [draft, setDraft] = useState("");
  const [ovr, setOvr] = useState({});
  const [secOv, setSecOv] = useState({});         // sections set in the chart editor ("<bar>": name) — part of the published chart
  const [filter, setFilter] = useState("todo");    // "todo" (not approved yet) | "approved" | "all" — an approved chord LEAVES "todo"
  const proRef = useRef(null);                     // the chart's "Open in Chord Sheet Maker Pro" (ChartPanel fills it)
  const [picked, setPicked] = useState({});        // "page.box" → true (ticked for a bulk approve)
  const [style, setStyle] = _usePref("ttp:scanStyle", "auto", (x) => x === "auto" || x === "printed" || x === "hand");   // which reader ("auto": engine chordReaderAuto)
  const [readWith, setReadWith] = useState("");    // the reader the shown pages were read with
  const [autoPick, setAutoPick] = useState(null);  // { asked } when Auto chose readWith
  const fileKeyRef = useRef("");                   // SHA-256 of the page file (its corrections are kept under it)
  const fixKeyRef = useRef("");                    // "<file>:<reading>" once its corrections are loaded — saving waits for it
  const [restoredN, setRestoredN] = useState(0);   // corrections brought back from an earlier visit
  // after a reading is shown: bring back what was corrected on this file + reading before; from then on, save
  const restoreFix = (reading) => {
    const k = fileKeyRef.current ? `${fileKeyRef.current}:${reading}` : "";
    const saved = k ? scanCorrectionsFor(_scanFixAll(), k) : null;
    if (saved) { setFix(saved.fix); setOvr(saved.ovr); }
    setRestoredN(saved ? Object.keys(saved.fix).length + Object.keys(saved.ovr).length : 0);
    fixKeyRef.current = k;
  };
  const imgsRef = useRef(null);                    // the prepared page images, kept for a re-read with the other reader
  const textRef = useRef(null);                    // a PDF's text-layer reading (pdfChordPages), when it has one
  const [doc, setDoc] = useState(null);            // { title, artist, tempo, tuning } read from a PDF's text layer

  // read prepared page images with one reader; corrections and approvals start over (the boxes may change)
  const readImages = async (imgs, which) => {
    setErr(""); fixKeyRef.current = ""; setFix({}); setHist([]); setPicked({}); setSel(null); setOvr({}); setSecOv({});
    setBusy("reading chords…");
    try {
      setOcrStall(0);
      const ocr = (w, tag) => window.TTP_CHORD_OCR(imgs.map((p) => ({ data: p.data.slice(), width: p.width, height: p.height })), {
        style: w, onStall: setOcrStall,
        onProgress: (done, total, page) => setBusy(`reading chords${tag}… page ${page + 1}/${imgs.length} · ${done}/${total} boxes`),
      });
      // Auto: the printed reader first; the hand-copied one only when the printed one is unsure (engine chordReaderAuto)
      let res = await ocr(which === "auto" ? "printed" : which, "");
      let pick = null;
      if (which === "auto") {
        pick = chordReaderAuto(res.pages);
        if (pick.secondNeeded) {
          const res2 = await ocr("hand", " (checking with the hand-copied reader)");
          pick = chordReaderAuto(res.pages, res2.pages);
          if (pick.style === "hand") res = { ...res2, style: "hand" };
        }
      }
      setAutoPick(pick ? { asked: pick.secondNeeded } : null);
      const out = res.pages.map((r, i) => ({ preview: imgs[i].preview, width: imgs[i].width, height: imgs[i].height, layout: r.layout, reads: r.reads }));
      if (!out.some((p) => p.layout.staves.length)) setErr("No staves found. Scan Path B reads lead sheets (chord symbols above a staff); a straight, well-lit, flat shot works best.");
      const chosen = res.style || (which === "auto" ? "printed" : which);
      setPages(out); setReadWith(chosen); setDoc(null); restoreFix(chosen);
      setFilter("todo");
    } catch (ex) { setErr(isCancelled(ex) ? "Cancelled." : "Couldn't read it: " + (ex && ex.message ? ex.message : String(ex))); }
    finally { setBusy(""); setOcrStall(0); }
  };
  const onFile = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = "";
    if (!f) return;
    fixKeyRef.current = ""; fileKeyRef.current = ""; setRestoredN(0);
    setErr(""); setPages(null); setFix({}); setHist([]); setPicked({}); setSel(null); setOvr({}); setSecOv({}); setName(f.name.replace(/\.[^.]+$/, "")); setFileName(f.name);
    if (!e.sent && onPicked) onPicked(f.name);
    imgsRef.current = null;
    try {
      if (typeof window.TTP_CHORD_OCR !== "function") throw new Error("the chord reader isn't loaded — reload the page");
      const bytes = new Uint8Array(await f.arrayBuffer());
      fileKeyRef.current = await _scanFileKey(bytes, f.name);
      const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
      // the PDF reader loads on demand: a PDF picked the moment Scan opens waits for it (it used to fail with "try again")
      if (isPdf && !pdfReadyRef.current) {
        setBusy("loading the PDF reader…");
        for (let i = 0; i < 150 && !pdfReadyRef.current; i++) await new Promise((r) => setTimeout(r, 200));
        if (!pdfReadyRef.current) throw new Error("the PDF reader didn't load — check the connection and try again");
      }
      setBusy("preparing the page…");
      const { imgs, vecs } = isPdf ? await _scanPdfPages(bytes) : await _scanImagePage(f);
      imgsRef.current = imgs;
      textRef.current = null;
      if (vecs) { try { const tr = pdfChordPages(vecs); if (tr.ok) textRef.current = tr; } catch (_) { /* unreadable text layer → OCR */ } }
      if (textRef.current) { showText(textRef.current); setBusy(""); }
      else await readImages(imgs, style);
    } catch (ex) { setErr("Couldn't read it: " + (ex && ex.message ? ex.message : String(ex))); setBusy(""); }
  };
  // a PDF read from its text layer: exact chords, bars from its bar lines, its own meter / sections / tempo
  const showText = (tr) => {
    const imgs = imgsRef.current;
    setErr(""); fixKeyRef.current = ""; setFix({}); setHist([]); setPicked({}); setSel(null); setOvr({}); setSecOv({}); setFilter("todo");
    setPages(tr.pages.map((r, i) => ({ preview: imgs[i].preview, width: imgs[i].width, height: imgs[i].height, layout: r.layout, reads: r.reads })));
    setReadWith("text"); setAutoPick(null); setDoc({ title: tr.title, artist: tr.artist, tempo: tr.tempo, tuning: tr.tuning, rebuilt: tr.rebuilt || 0 });
    restoreFix("text");
  };
  // every correction (review list, ✎ Edit on the chart, Undo) is kept for this file + reading
  useEffect(() => { if (fixKeyRef.current) _scanFixPut(fixKeyRef.current, { fix, ovr }); }, [fix, ovr]);
  const other = readWith === "hand" ? "printed" : "hand";
  const reread = () => { if (!imgsRef.current || busy) return; if (readWith === "text") { readImages(imgsRef.current, style); return; } setStyle(other); readImages(imgsRef.current, other); };

  const readsOf = (p, pi) => p.reads.map((r, i) => {
    const k = `${pi}.${i}`;
    if (fix[k] === undefined) return r;
    if (!fix[k]) return null;
    const w = chordFromWritten(fix[k]);
    return w ? { name: w.name, prob: 1, parsed: w.parsed, fixed: true } : r;
  });
  const score = useMemo(() => {
    if (!pages || !pages.some((p) => p.layout.bars)) return null;
    return chordPageScore(pages.map((p, pi) => ({ layout: p.layout, reads: readsOf(p, pi) })), { title: (doc && doc.title) || name, tempo: doc && doc.tempo });
  }, [pages, fix, name, doc]);
  const items = useMemo(() => (pages ? ocrReviewItems(pages, fix) : []), [pages, fix]);
  // the chart, with every correction, is what a recording links to (Audio → 📎 "Use the scanned chart")
  // (the review list's fixes are in `score`; the chart's own ✎ Edit corrections are applied here too)
  useEffect(() => {
    if (!onChart || !score || !score.bars.some((b) => b.events && b.events.length)) return;
    const edited = applySectionOverrides(chordChartWithOverrides(score, ovr), secOv);
    onChart({ name: (doc && doc.title) || name || "Scanned chart", from: fileName, score: edited, tempo: (doc && doc.tempo) || null, bars: edited.bars.length });
  }, [score, ovr, secOv]); // eslint-disable-line
  const n = { check: 0, sure: 0, approved: 0 };
  for (const it of items) n[it.status]++;
  const todo = n.check + n.sure;
  const shown = items.filter((it) => filter === "all" || (filter === "todo" ? it.status !== "approved" : it.status === "approved"));
  const pickedKeys = items.filter((it) => picked[it.key] && it.status !== "approved").map((it) => it.key);

  // every change to the readings goes through here, so it can be undone
  const applyFix = (upd) => { setHist((h) => [...h.slice(-40), fix]); setFix((f) => ({ ...f, ...upd })); };
  // approving says so: the row leaves "To review", a toast confirms it (with Undo), the count goes up, and an unsure
  // chord's "?" leaves the chart
  const approve = (keys) => {
    const upd = {}, names = []; for (const k of keys) { const it = items.find((x) => x.key === k); if (it && it.status !== "approved") { upd[k] = it.name; names.push(it); } }
    if (!names.length) return;
    const before = fix;
    applyFix(upd);
    setPicked((p) => { const q = { ...p }; for (const k of keys) delete q[k]; return q; });
    showToast({ text: names.length === 1 ? `✓ ${names[0].name} approved (bar ${names[0].bar})` : `✓ ${names.length} chords approved`, action: { label: "Undo", fn: () => setFix(before) } });
  };
  const reject = (keys) => {
    const before = fix, upd = {}; for (const k of keys) upd[k] = ""; applyFix(upd); if (keys.includes(sel)) setSel(null); setPicked((p) => { const q = { ...p }; for (const k of keys) delete q[k]; return q; });
    showToast({ text: keys.length === 1 ? "Removed — not a chord" : `${keys.length} boxes removed — not chords`, action: { label: "Undo", fn: () => setFix(before) } });
  };
  const undo = () => { if (!hist.length) return; setFix(hist[hist.length - 1]); setHist((h) => h.slice(0, -1)); };
  const pick = (k) => {
    if (sel === k) { setSel(null); return; }
    setSel(k);
    const [pi, i] = k.split(".").map(Number), p = pages && pages[pi], r = p ? readsOf(p, pi)[i] : null;
    setDraft(r ? r.name : "");
  };
  const save = (val) => { if (!sel) return; applyFix({ [sel]: val }); setSel(null); };
  const draftOk = !draft || !!chordFromWritten(draft);
  const selRead = sel && pages ? (() => { const [pi, i] = sel.split(".").map(Number); return { pi, i, r: pages[pi] ? pages[pi].reads[i] : null, t: pages[pi] ? pages[pi].layout.tokens[i] : null }; })() : null;
  const selItem = sel ? items.find((x) => x.key === sel) : null;
  const editor = selRead && selRead.t && (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", padding: 8, borderTop: `1px solid ${C.amber}`, background: C.panel }}>
      <span style={{ fontSize: TYPE.xs, color: C.dim }}>{selItem ? `bar ${selItem.bar}` : "this box"}</span>
      <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && draftOk) save(draft); }} placeholder="chord, e.g. Bb7"
        style={{ width: 110, background: C.bg, border: `1px solid ${draftOk ? C.border : C.red}`, color: C.text, borderRadius: 8, padding: "4px 8px", fontSize: 13, fontFamily: UI_FONT }} />
      <button disabled={!draftOk} onClick={() => save(draft)} style={{ ...chip(C), color: C.green }}>✓ Use</button>
      {selRead.r && selRead.r.alternatives && selRead.r.alternatives.map((a) => <button key={a} onClick={() => save(a)} style={chip(C)}>{a}</button>)}
      <button onClick={() => save("")} style={chip(C)}>not a chord</button>
      {fix[sel] !== undefined && <button onClick={() => { const { [sel]: _, ...rest } = fix; setHist((h) => [...h.slice(-40), fix]); setFix(rest); setSel(null); }} style={chip(C)}><Ico n="reset" /> as read</button>}
      <button aria-label="Close" onClick={() => setSel(null)} style={chip(C)}><Ico n="close" /></button>
    </div>
  );
  const fbtn = (id, label) => <button onClick={() => setFilter(id)} style={{ ...chip(C), ...(filter === id ? { borderColor: C.amber, color: C.amber } : {}) }}>{label}</button>;

  // step 5: a photo / PDF dropped on Open arrives here (the same path as this panel's own picker)
  const onFileRef = useRef(null); onFileRef.current = onFile;
  useEffect(() => { if (incoming && incoming.file) onFileRef.current({ target: { files: [incoming.file], value: "" }, sent: incoming.sent }); }, [incoming && incoming.n]); // eslint-disable-line

  return (
    <div style={{ maxWidth: 820, margin: "0 auto" }}>
      <SectionLabel C={C}>SCAN A LEAD SHEET · photo or PDF</SectionLabel>
      <input ref={fileRef} type="file" onChange={onFile} style={{ display: "none" }} />
      <button onClick={() => fileRef.current && fileRef.current.click()} disabled={!!busy}
        style={{ width: "100%", background: C.bg, border: `1px dashed ${C.border}`, color: C.amber, borderRadius: 12, padding: "22px 12px", fontSize: 14, cursor: busy ? "default" : "pointer", fontFamily: UI_FONT }}>
        {busy || <><Ico n="upload" />{"  Upload a photo, screenshot or scanned PDF of a lead sheet"}</>}
      </button>
      {/^reading chords/.test(busy) && <div style={{ marginTop: 6 }}><JobCancel C={C} model={window.TTP_CHORD_OCR} stall={ocrStall} label="the chord reader" /></div>}
      {/* UX review #8: one line of purpose; the rest folds away */}
      <div data-purpose style={{ fontSize: 13, color: C.dim, marginTop: 8 }}>Reads the <b>chord symbols</b> above each staff and puts them in their bars.</div>
      <HowItWorks C={C} folded>
        4/4 is assumed. Best on a flat, straight, well-lit page
        or an exported PDF — a digital PDF (Ultimate Guitar Pro, MuseScore, Guitar Pro export) is read exactly from its text layer, with its own time signatures, sections and tempo. Every chord is listed below to review; tap any box on the page to correct it. The notes themselves are not read.
        Runs on this device; the reader downloads once (~{CHORD_OCR_SIZE_HINT}).
      </HowItWorks>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginTop: 8 }}>
        <span style={{ fontSize: TYPE.xs, color: C.dim }}>Book style:</span>
        {[["auto", "Auto"], ["printed", "Printed / engraved"], ["hand", "Hand-copied (Real Book)"]].map(([id, label]) => (
          <button key={id} onClick={() => setStyle(id)} disabled={!!busy}
            style={{ ...chip(C), ...(style === id ? { borderColor: C.amber, color: C.amber } : {}) }}>{label}</button>
        ))}
      </div>
      {err && <div style={{ marginTop: 10, color: C.red, fontSize: 12 }}>{err}</div>}
      {pages && (
        <div style={{ marginTop: 12, fontSize: 12, color: C.dim }}>
          {pages.reduce((a, p) => a + p.layout.staves.length, 0)} systems · {pages.reduce((a, p) => a + p.layout.bars, 0)} bars · {items.length} chords
          {n.approved ? <span style={{ color: C.green }}> · {n.approved} approved</span> : null}
          {n.check ? <span style={{ color: C.amber }}> · {n.check} to check</span> : null}
          {readWith === "text"
            ? <span style={{ color: C.green }}> · read from the PDF's text layer{doc && doc.rebuilt ? <span style={{ color: C.amber }}> — {doc.rebuilt} chord{doc.rebuilt === 1 ? "" : "s"} rebuilt from ♭ / ♯ the PDF draws as shapes (marked below)</span> : " (exact — no OCR)"}{doc && doc.tempo ? ` · ♩=${doc.tempo}` : ""}{doc && doc.tuning ? ` · tuning ${doc.tuning}` : ""} </span>
            : <span> · read as {readWith === "hand" ? "hand-copied" : "printed"}{autoPick ? (autoPick.asked ? " (auto: both readers tried)" : " (auto)") : ""} </span>}
          {restoredN > 0 && <span style={{ color: C.green }}> · {restoredN} earlier correction{restoredN > 1 ? "s" : ""} restored </span>}
          {imgsRef.current && <button onClick={reread} disabled={!!busy} style={{ ...chip(C), marginLeft: 4 }}>{readWith === "text" ? <><Ico n="loop" />{" Read with OCR instead"}</> : <><Ico n="loop" />{` Read again as ${other === "hand" ? "hand-copied (Real Book)" : "printed"}`}</>}</button>}
          {readWith !== "text" && textRef.current && <button onClick={() => showText(textRef.current)} disabled={!!busy} style={{ ...chip(C), marginLeft: 4 }}><Ico n="loop" /> Read the PDF's text</button>}
        </div>
      )}
      {items.length > 0 && (
        <div style={{ marginTop: 10, border: `1px solid ${C.border}`, borderRadius: 12, padding: 8, background: C.bg }}>
          <div data-review-progress style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: todo ? C.text : C.green }}>{todo ? `Reviewed ${n.approved} of ${items.length}` : `✓ All ${items.length} chords approved`}</span>
            <span aria-hidden style={{ flex: 1, height: 6, borderRadius: 3, background: C.border, overflow: "hidden" }}><span style={{ display: "block", height: "100%", width: `${Math.round((100 * n.approved) / Math.max(1, items.length))}%`, background: C.green, transition: "width .2s" }} /></span>
          </div>
          {!todo && (
            <div data-review-done style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", padding: "8px 10px", border: `1px solid ${C.green}`, borderRadius: 12, marginBottom: 8, background: `${C.green}12` }}>
              <span style={{ fontSize: 12, color: C.text, flex: "1 1 200px" }}>The chart below is ready — every chord checked.</span>
              <button onClick={() => proRef.current && proRef.current()} style={{ ...chip(C), padding: "6px 14px", borderColor: C.amber, color: C.amber, fontWeight: 700 }}>Open in Chord Sheet Maker Pro</button>
              {onLinkRecording && <button onClick={onLinkRecording} title="optional: play it with a recording — your chords stay, the recording gives the timing" style={{ ...chip(C), padding: "6px 12px", borderColor: C.cyan, color: C.cyan }}><Ico n="listen" /> Link a recording (optional)</button>}
            </div>
          )}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
            {fbtn("todo", `To review (${todo})`)}{fbtn("approved", `Approved (${n.approved})`)}{fbtn("all", `All (${items.length})`)}
            <span style={{ flex: 1 }} />
            <button onClick={undo} disabled={!hist.length} style={{ ...chip(C), opacity: hist.length ? 1 : 0.4 }}><Ico n="undo" /> Undo</button>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginTop: 8 }}>
            {todo > 0 && n.check === 0 && <button onClick={() => approve(items.filter((x) => x.status !== "approved").map((x) => x.key))} style={{ ...chip(C), color: C.green, borderColor: C.green, fontWeight: 700 }}>✓ Looks right — approve all {todo}</button>}
            {n.check > 0 && n.sure > 0 && <button onClick={() => approve(items.filter((x) => x.status === "sure").map((x) => x.key))} style={{ ...chip(C), color: C.green, borderColor: C.green }}>✓ Approve the {n.sure} sure ones</button>}
            {n.check > 0 && <span style={{ fontSize: TYPE.xs, color: C.amber }}>{n.check} need a look (amber)</span>}
            <button onClick={() => { const q = {}; for (const it of shown) if (it.status !== "approved") q[it.key] = true; setPicked(q); }} style={chip(C)}>Select shown</button>
            {pickedKeys.length > 0 && <>
              <button onClick={() => approve(pickedKeys)} style={{ ...chip(C), color: C.green, borderColor: C.green }}>✓ Approve selected ({pickedKeys.length})</button>
              <button onClick={() => reject(pickedKeys)} style={chip(C)}><Ico n="close" /> Not chords ({pickedKeys.length})</button>
              <button onClick={() => setPicked({})} style={chip(C)}>Clear</button>
            </>}
          </div>
          <div style={{ fontSize: TYPE.xs, color: C.dim, margin: "8px 2px 6px" }}>Swipe a row right to approve it, left if it isn't a chord; tap it to change it.</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {shown.length === 0 && <div style={{ fontSize: 12, color: C.dim, padding: 8 }}>{filter === "todo" ? "✓ Nothing left to review." : "None yet."}</div>}
            {shown.map((it) => (
              <ScanReviewRow key={it.key} C={C} it={it} pg={pages[it.page]} tok={pages[it.page].layout.tokens[it.box]} selected={sel === it.key}
                checked={!!picked[it.key]} onCheck={(v) => setPicked((p) => { const q = { ...p }; if (v) q[it.key] = true; else delete q[it.key]; return q; })}
                onApprove={() => approve([it.key])} onReject={() => reject([it.key])} onOpen={() => pick(it.key)} onPick={(a) => applyFix({ [it.key]: a })}>
                {sel === it.key ? editor : null}
              </ScanReviewRow>
            ))}
          </div>
        </div>
      )}
      {sel && !shown.some((it) => it.key === sel) && editor && <div style={{ marginTop: 8, border: `1px solid ${C.amber}`, borderRadius: 12, overflow: "hidden" }}>{editor}</div>}
      {pages && pages.map((p, pi) => (
        <div key={pi} style={{ position: "relative", marginTop: 12, border: `1px solid ${C.border}`, borderRadius: 8, overflow: "hidden", background: "#fff" }}>
          <img src={p.preview} alt={`page ${pi + 1}`} style={{ width: "100%", display: "block" }} />
          {p.layout.tokens.map((t, i) => {
            const k = `${pi}.${i}`, r = readsOf(p, pi)[i], unsure = r && !r.fixed && r.prob < 0.8;
            const col = !r ? "#9aa0a6" : r.fixed ? "#1e8e3e" : unsure ? "#e8710a" : "#1a73e8";
            return (
              <button key={k} onClick={() => pick(k)} title={r ? `${r.name} (${Math.round(r.prob * 100)}%)` : "not read as a chord — tap to add one"}
                style={{ position: "absolute", left: `${(100 * (t.x0 - 3)) / p.width}%`, top: `${(100 * (t.y0 - 3)) / p.height}%`, width: `${(100 * (t.x1 - t.x0 + 7)) / p.width}%`, height: `${(100 * (t.y1 - t.y0 + 7)) / p.height}%`,
                  border: `${sel === k ? 3 : 1.5}px solid ${col}`, background: r ? "transparent" : "rgba(154,160,166,0.12)", borderRadius: 3, padding: 0, cursor: "pointer" }}>
                {r && <span style={{ position: "absolute", left: 0, top: "100%", fontSize: TYPE.xs, lineHeight: 1.1, color: "#fff", background: col, padding: "0 3px", borderRadius: 2, whiteSpace: "nowrap", fontFamily: UI_FONT }}>{r.name}</span>}
              </button>
            );
          })}
        </div>
      ))}
      {score && (
        <div style={{ marginTop: 14 }}>
          {onLinkRecording && score.bars.some((b) => b.events && b.events.length) && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 10, fontSize: TYPE.xs, color: C.dim }}>
              <button onClick={onLinkRecording}
                title="have a recording of this song? link it to this chart: the chords are read from the recording WITH the chart as evidence, on the recording's timing, and every place they disagree is listed"
                style={{ ...chip(C), padding: "4px 12px", borderColor: C.cyan, color: C.cyan }}><Ico n="listen" /> Link a recording →</button>
              <span>optional — play this chart with a recording: your chords stay, the recording gives the timing</span>
            </div>
          )}
          <ChartPanel score={score} from={fileName} title={(doc && doc.title) || name || "Scanned chart"} meta={`${score.bars.length} bars · read from ${pages.length > 1 ? pages.length + " pages" : "the page"}${readWith === "text" ? ` · the PDF's text layer${doc && doc.artist ? " · " + doc.artist : ""}` : " · 4/4 assumed"}`}
            C={C} useSharp={useSharp} overrides={ovr} setOverrides={setOvr} selKey="" onPick={() => {}} autoSimplify={false} proRef={proRef} proFirst composer={doc && doc.artist} sectionOverrides={secOv} setSectionOverrides={setSecOv} />
        </div>
      )}
    </div>
  );
}

function LyricsPanel({ C, useSharp, incoming }) {
  const [sub, setSub] = useState("import"); // default to the new, deterministic tool
  useEffect(() => { if (incoming) setSub("import"); }, [incoming && incoming.n]); // eslint-disable-line
  return (
    <div style={{ maxWidth: 620, margin: "0 auto" }}>
      <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
        <button role="tab" aria-selected={sub === "import"} onClick={() => setSub("import")} style={{ ...toggle(C), ...(sub === "import" ? activeToggle(C) : inactiveToggle(C)) }}><Ico n="page" /> Import chords / ChordPro</button>
        <button role="tab" aria-selected={sub === "live"} onClick={() => setSub("live")} style={{ ...toggle(C), ...(sub === "live" ? activeToggle(C) : inactiveToggle(C)) }}><Ico n="mic" /> Live capture</button>
      </div>
      {sub === "live" ? <LyricsCapture C={C} /> : <LyricsImport C={C} useSharp={useSharp} incoming={incoming} />}
    </div>
  );
}

/* ---- Lyrics IMPORT — chords-over-lyrics / ChordPro → clean lyrics-only sheet -
 * Paste (or upload) a tab in either dialect — the classic ultimate-guitar.com
 * "chords over lyrics" layout, or a ChordPro file with inline [C] chords and
 * {directives}. The pure engine `parseLyrics` strips every chord, keeps the words
 * and the section structure, and this renders it as a printable lyric sheet:
 * centered/underlined section headers, left-aligned stanzas — a hymnal page.
 *
 * The file <input> deliberately has NO `accept` attribute (the same iOS lesson as
 * the Guitar Pro / audio uploads: `accept` maps to UTIs and greys out .cho/.crd/
 * .pro/.chordpro on iOS). Anything that reads as text is accepted; the engine
 * auto-detects the dialect line by line. Engine stays pure — this is glue only. */
const _LYRICS_EXAMPLE = [
  "[Verse 1]",
  "       C                       G",
  "There's a bright golden haze on the meadow",
  "       C                       G",
  "There's a bright golden haze on the meadow",
  "         F                   C",
  "The corn is as high as an elephant's eye",
  "          G                        C",
  "An' it looks like it's climbing clear up in the sky",
  "",
  "[Chorus]",
  "   C            G",
  "Oh, what a beautiful mornin',",
  "   C            G",
  "Oh, what a beautiful day.",
  "   F              C",
  "I got a beautiful feelin'",
  "      G                 C",
  "Ev'rything's goin' my way.",
].join("\n");

function readFileText(file) {
  // Blob.text() where available (modern Safari incl. iOS 14+), FileReader fallback.
  if (file && typeof file.text === "function") return file.text();
  return new Promise((resolve, reject) => {
    try {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ""));
      fr.onerror = () => reject(fr.error || new Error("read failed"));
      fr.readAsText(file);
    } catch (e) { reject(e); }
  });
}

function LyricsImport({ C, useSharp = true, incoming }) {
  const [raw, setRaw] = useState("");
  const [fileName, setFileName] = useState("");
  // step 5: a sheet dropped on Open arrives here already read
  useEffect(() => { if (incoming && typeof incoming.text === "string") { setRaw(incoming.text); setFileName(incoming.name || ""); } }, [incoming && incoming.n]); // eslint-disable-line
  const [copied, setCopied] = useState(false);
  const [sentPerf, setSentPerf] = useState(false);
  const [err, setErr] = useState("");

  const parsed = useMemo(() => {
    if (!raw.trim()) return null;
    try { return parseLyrics(raw); } catch (_) { return null; }
  }, [raw]);
  // the same text's chords as a chart (one chord a bar unless the text writes bars with |)
  const chartScore = useMemo(() => {
    if (!raw.trim()) return null;
    try { return chordTextToScore(raw, { title: (parsed && parsed.title) || fileName.replace(/\.[^.]+$/, "") }); } catch (_) { return null; }
  }, [raw, parsed, fileName]);
  const [chartOvr, setChartOvr] = useState({});
  useEffect(() => setChartOvr({}), [raw]);
  // remembered so a chart's Lyrics view can pick up the sheet imported here (WO-3)
  useEffect(() => { try { if (raw.trim()) localStorage.setItem("ttp:lyrics:last", raw.slice(0, 200000)); } catch (_) {} }, [raw]);

  const stats = useMemo(() => {
    if (!parsed) return null;
    let lines = 0; parsed.sections.forEach((s) => s.blocks.forEach((b) => (lines += b.length)));
    return { sections: parsed.sections.length, lines };
  }, [parsed]);

  const onFile = (e) => {
    setErr("");
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    setFileName(f.name || "");
    readFileText(f).then((txt) => setRaw(txt || "")).catch(() => setErr("Couldn't read that file as text."));
    e.target.value = ""; // allow re-selecting the same file
  };
  const loadExample = () => { setFileName(""); setErr(""); setRaw(_LYRICS_EXAMPLE); };
  const clear = () => { setRaw(""); setFileName(""); setErr(""); };
  const copy = () => {
    const txt = parsed && parsed.plain.trim(); if (!txt) return;
    try { navigator.clipboard.writeText(txt); setCopied(true); setTimeout(() => setCopied(false), 1200); } catch (_) {}
  };
  const download = () => {
    const txt = parsed && parsed.plain.trim(); if (!txt) return;
    try {
      const base = (parsed.title || fileName.replace(/\.[^.]+$/, "") || "lyrics").replace(/[^\w .'-]+/g, "").trim() || "lyrics";
      const blob = new Blob([parsed.plain], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = base + ".txt";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (_) {}
  };
  /* ---- Handoff → Chord Sheet Maker Pro · Perform Lyrics ----------------------
   * The two apps share the same GitHub Pages origin (quantumq1981.github.io) →
   * shared localStorage. Once the chords are stripped and the lyrics extracted,
   * hand the clean sheet straight to Pro's auto-scrolling PERFORM LYRICS stage
   * view. Its own contract (mirror of csm:handoff:v1): the lyric body rides in
   * localStorage["csm:lyrics:v1"] and we navigate to Pro with ?import=lyrics; Pro
   * reads the key once, clears it, and opens the Perform Lyrics modal pre-seeded.
   *
   * The lyric BODY carries the section headers + stanzas but NOT the title line —
   * the title/artist ride as their own envelope fields so Pro seeds its Song
   * title / Artist inputs with them (a title dropped into the body would re-parse
   * as a stray lyric line). Same-tab nav is mobile-popup-safe; try/catch so a
   * failure can never wedge the UI. */
  const sendToPerform = () => {
    if (!parsed || !parsed.sections.length) return;
    try {
      const bodyLines = [];
      parsed.sections.forEach((sec, si) => {
        if (sec.label) bodyLines.push(sec.label.toUpperCase());
        sec.blocks.forEach((blk, bi) => { if (bi > 0) bodyLines.push(""); blk.forEach((l) => bodyLines.push(l)); });
        if (si < parsed.sections.length - 1) bodyLines.push("");
      });
      const env = {
        v: 1,
        source: "tab-translator-pro",
        createdAt: new Date().toISOString(),
        title: parsed.title || fileName.replace(/\.[^.]+$/, "") || "",
        artist: parsed.subtitle || "",
        lyrics: bodyLines.join("\n"),
      };
      localStorage.setItem("csm:lyrics:v1", JSON.stringify(env));
      setSentPerf(true);
      window.location.assign(familyUrl("lyrics"));
    } catch (e) { setSentPerf(false); console.warn("Perform Lyrics handoff failed:", e); }
  };

  return (
    <section className="panel-rise" style={{ position: "relative", background: C.panel, border: `1px solid ${C.border}`, borderRadius: 16, padding: 20 }}>
      <SectionLabel C={C}>LYRICS ONLY · from a chord sheet or ChordPro</SectionLabel>
      <div style={{ fontSize: 12, color: C.dim, lineHeight: 1.6, marginBottom: 12 }}>
        Paste a song from <b>ultimate-guitar.com</b> (chords-over-lyrics) or drop in a <b>ChordPro</b> file — the chords are stripped and the words are re-arranged into a clean, printable <b>lyrics-only</b> sheet with section headers. Everything stays on your device.
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 10 }}>
        <label style={{ ...chip(C), padding: "6px 14px", cursor: "pointer", color: C.amber, borderColor: C.amber }}>
          <Ico n="upload" /> Upload text / ChordPro
          <input type="file" onChange={onFile} style={{ display: "none" }} />
        </label>
        <button onClick={loadExample} style={{ ...chip(C), padding: "6px 14px" }}>Load example</button>
        {fileName && <span style={{ fontSize: TYPE.xs, color: C.dim }}>{fileName}</span>}
        {stats && <span style={{ fontSize: TYPE.xs, color: C.dim, marginLeft: "auto" }}>{stats.sections} section{stats.sections === 1 ? "" : "s"} · {stats.lines} line{stats.lines === 1 ? "" : "s"}</span>}
      </div>

      <textarea
        value={raw}
        onChange={(e) => setRaw(e.target.value)}
        placeholder={"Paste chords-over-lyrics or ChordPro here…\n\n       C            G\nThere's a bright golden haze on the meadow"}
        spellCheck={false}
        style={{ width: "100%", boxSizing: "border-box", minHeight: 120, resize: "vertical", background: C.bg, border: `1px solid ${C.border}`, borderRadius: 12, padding: 12, fontSize: 12.5, lineHeight: 1.5, color: C.text, fontFamily: MONO_FONT, marginBottom: 14 }}
      />

      {parsed && parsed.sections.length > 0 ? (
        <>
          <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 12, padding: "22px 20px", marginBottom: 12, maxHeight: 460, overflowY: "auto" }}>
            {parsed.title && <div style={{ textAlign: "center", fontWeight: 700, fontSize: 17, color: C.text, marginBottom: 4, textDecoration: "underline" }}>{parsed.title}</div>}
            {parsed.subtitle && <div style={{ textAlign: "center", fontSize: 12, color: C.dim, marginBottom: 10 }}>{parsed.subtitle}</div>}
            {parsed.sections.map((sec, si) => (
              <div key={si} style={{ marginTop: si === 0 ? (parsed.title ? 14 : 0) : 22 }}>
                {sec.label && <div style={{ textAlign: "center", fontWeight: 700, fontSize: 13.5, letterSpacing: 0.5, color: C.text, textDecoration: "underline", textUnderlineOffset: 3, marginBottom: 8 }}>{sec.label.toUpperCase()}</div>}
                {sec.blocks.map((blk, bi) => (
                  <div key={bi} style={{ marginTop: bi === 0 ? 0 : 12 }}>
                    {blk.map((l, li) => <div key={li} style={{ fontSize: 14, lineHeight: 1.55, color: C.text }}>{l}</div>)}
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button onClick={copy} style={{ ...chip(C), padding: "6px 14px", color: copied ? C.green : C.text, borderColor: copied ? C.green : C.border }}>{copied ? "✓ Copied" : "Copy lyrics"}</button>
            <button onClick={download} style={{ ...chip(C), padding: "6px 14px" }}>Download .txt</button>
            <button onClick={sendToPerform} title="Open these lyrics in Chord Sheet Maker Pro's auto-scrolling Perform Lyrics stage view"
              style={{ ...chip(C), padding: "6px 14px", color: sentPerf ? C.green : C.amber, borderColor: sentPerf ? C.green : C.amber, fontWeight: 600 }}>{sentPerf ? "opening Pro ✓" : <><Ico n="mic" />{" Perform on Chord Sheet Maker Pro"}</>}</button>
            <button onClick={clear} style={{ ...chip(C), padding: "6px 14px", color: C.dim }}>Clear</button>
          </div>
        </>
      ) : raw.trim() ? (
        <div style={{ fontSize: 12, color: C.dim, background: C.bg, border: `1px solid ${C.border}`, borderRadius: 12, padding: 16 }}>
          No lyric lines found — this looks like it's all chords, tab or directives. Paste a section that has words under the chords.
        </div>
      ) : (
        <div style={{ fontSize: 12, color: C.dim, background: C.bg, border: `1px solid ${C.border}`, borderRadius: 12, padding: 16 }}>
          The formatted, chords-removed lyric sheet will appear here.
        </div>
      )}

      {chartScore && (
        <div style={{ marginTop: 16 }}>
          <SectionLabel C={C}>CHORD CHART FROM THIS TEXT</SectionLabel>
          <ChartPanel score={chartScore} title={chartScore.title || "Chord chart"} meta={`${chartScore.bars.length} bars · one chord a bar unless the text writes bars with |`} C={C} useSharp={useSharp} overrides={chartOvr} setOverrides={setChartOvr} selKey="" onPick={() => {}} autoSimplify={false} />
        </div>
      )}

      {err && <div style={{ marginTop: 12, color: C.red, fontSize: 12 }}>{err}</div>}
      <div style={{ marginTop: 16, fontSize: TYPE.xs, color: C.dim, lineHeight: 1.6 }}>
        Recognised structure: ChordPro <code>{"{title}"}</code>, <code>{"{soc}"}</code>/<code>{"{sov}"}</code>/<code>{"{sob}: Label}"}</code> and <code>[Verse]</code>/<code>[Chorus]</code>-style headers, plus bare <b>Verse / Chorus / Bridge / Intro / Outro …</b> labels. A <code>{"{comment}"}</code> is treated as a <b>lyric line</b> unless it's a short section name (so files that store the words in comments still work). A lone bracketed chord — even a compound beat like <code>[A]</code> or <code>[G_C]</code> — reads as a chord and is removed; write sub-sections as <code>[Verse A]</code> if you want them kept.
      </div>
    </section>
  );
}

/* ---- StaffView — an extracted note line on a real musical staff ------------
 * Presentational SVG only: all pitch→staff-position math is the engine's pure
 * `staffLayout` (headless-tested); this just draws it. Notes are laid left→right
 * in played order with even spacing — a READING view for the musician (the
 * timeline cards keep the timestamps). Clef is auto-picked from the register
 * (vocal/lead → treble, bass stem → bass); ledger lines and ♯/♭ accidentals
 * follow the family spelling. The active playback note is highlighted and kept
 * scrolled into view. */
function StaffView({ events, activeIdx, C, useSharp }) {
  const boxRef = useRef(null);
  const layout = useMemo(() => staffLayout(events.map((e) => e.midi), useSharp), [events, useSharp]);
  const STEP = 7, DX = 34, LEFT = 56, PAD = 12, LABEL_H = 20;
  const steps = layout.notes.map((n) => n.step);
  const maxStep = (steps.length ? Math.max(8, ...steps) : 8) + 2;
  const minStep = (steps.length ? Math.min(0, ...steps) : 0) - 2;
  const yOf = (s) => PAD + (maxStep - s) * STEP;
  const width = LEFT + events.length * DX + 24;
  const height = yOf(minStep) + LABEL_H;
  useEffect(() => {                                  // follow playback: keep the active note in view
    const el = boxRef.current;
    if (!el || activeIdx < 0) return;
    const x = LEFT + activeIdx * DX;
    if (x < el.scrollLeft + 40 || x > el.scrollLeft + el.clientWidth - 60) el.scrollLeft = Math.max(0, x - el.clientWidth / 2);
  }, [activeIdx]);
  if (!layout.notes.length) return null;
  const ledgers = (step) => {                        // even steps outside the 0..8 staff body
    const out = [];
    for (let s = -2; s >= step; s -= 2) out.push(s);
    for (let s = 10; s <= step; s += 2) out.push(s);
    return out;
  };
  return (
    <div>
      <div style={{ fontSize: TYPE.xs, letterSpacing: 2, color: C.dim, marginBottom: 4 }}>
        STAFF · {layout.clef === "bass" ? "BASS CLEF" : "TREBLE CLEF"} (auto from register)
      </div>
      <div ref={boxRef} className="tdp-scroll" style={{ overflowX: "auto", background: C.bg, border: `1px solid ${C.border}`, borderRadius: 12, marginBottom: 10 }}>
        <svg width={width} height={height} style={{ display: "block" }}>
          {[0, 2, 4, 6, 8].map((s) => <line key={s} x1={6} y1={yOf(s)} x2={width - 6} y2={yOf(s)} stroke={C.border} strokeWidth={1} />)}
          <text x={10} y={layout.clef === "bass" ? yOf(6) + STEP : yOf(2)} fontSize={40} fill={C.dim} dominantBaseline="middle">{layout.clef === "bass" ? "𝄢" : "𝄞"}</text>
          {layout.notes.map((n, i) => {
            const x = LEFT + i * DX, y = yOf(n.step), active = i === activeIdx;
            const color = active ? C.amber : C.cyan;
            const ev = events[i];
            return (
              <g key={i}>
                <title>{`${n.name} · ${ev.startSec.toFixed(2)}s · ${ev.durSec.toFixed(2)}s`}</title>
                {ledgers(n.step).map((s) => <line key={s} x1={x - 10} y1={yOf(s)} x2={x + 10} y2={yOf(s)} stroke={C.border} strokeWidth={1} />)}
                {n.acc && <text x={x - 15} y={y} fontSize={13} fill={color} dominantBaseline="middle" textAnchor="middle">{n.acc === "#" ? "♯" : "♭"}</text>}
                <ellipse cx={x} cy={y} rx={6.4} ry={4.7} fill={color} style={active ? { filter: `drop-shadow(0 0 5px ${C.amber})` } : undefined} />
                <text x={x} y={height - 6} fontSize={9} fill={active ? C.amber : C.dim} textAnchor="middle" fontFamily={UI_FONT}>{n.name}</text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

/* ---- Beat grid for audio charts (Muscriptor v0.4 "Tempo & bars", rebuilt) --------------------
 * Every chart made from one recording (the chord chart, Voices (ML), Guitar → Tab, the stem charts)
 * is laid on ONE beat grid: the tracked beats → engine.audioBeatTimeline (regularised beats, exact
 * least-squares tempo, bar 1 on a downbeat, a tempo map when the performance drifts) with the
 * user's corrections on top. `useBeatGrid` owns that state; `TempoBarsPanel` is its pure view;
 * `findBars` runs the optional learned beat + downbeat tracker (beat-model.js, beat_this). */
const NO_TIMING = Object.freeze({ bpm: null, beatsPerBar: null, firstDownbeat: null, tempoMap: null, beatScale: 1 });
const BEAT_INFLIGHT = "ttp:beat:inflight";
// what the beat model was doing, in words (the progress chip and the crash-rail message)
function beatStageText(p) {
  if (!p) return "";
  if (p.total) return `${p.done}/${p.total} × 30 s`;
  return { spectrogram: "analysing the audio", model: "loading the model", runtime: "starting the AI runtime", tracking: "tracking the first 30 s" }[p.stage] || "loading the model";
}
function useBeatGrid(tracked, firstSound) {
  const [timing, setTiming] = useState(NO_TIMING);
  const [bpb, setBpb] = useState(4);                     // fallback meter (no downbeats → the user's pick)
  const [learned, setLearned] = useState(null);          // { beats, downbeats } from beat_this
  const [useLearned, setUseLearned] = useState(true);
  const [prog, setProg] = useState(null);                // { done, total, stage } while the beat model runs
  const [stall, setStall] = useState(0);                 // seconds the beat model has been silent (m6)
  // Crash rail (as the stem split's): a run marks itself in flight; if iOS ends the page mid-run, the next
  // load finds the mark and says where it stopped, instead of the user just seeing the page reload.
  const [err, setErr] = useState(() => {
    let last = null;
    try { last = JSON.parse(localStorage.getItem(BEAT_INFLIGHT) || "null"); localStorage.removeItem(BEAT_INFLIGHT); } catch (_) { last = null; }
    if (!last || !(Date.now() - (last.t || 0) < 6 * 3600e3)) return "";
    return `Last time, Find bar 1 didn't finish — the page reloaded while ${beatStageText(last)}${last.sec ? ` (${(last.sec / 60).toFixed(1)} min of audio)` : ""}. ` +
      "On an iPhone or iPad that is iOS ending the page for memory. Try it right after loading the song, before Split, A/B clarity or Guitar → Tab — or on a shorter clip.";
  });
  const src = useMemo(() => (learned && useLearned ? learned : tracked && tracked.length ? { beats: tracked, downbeats: null } : null), [learned, useLearned, tracked]);
  // tempo-map tolerance: Muscriptor's 25 ms for beat_this's precise beats, 50 ms for the built-in
  // tracker's jittery ones (halves the spurious tempo changes; see audioBeatTimeline)
  const tolerance = learned && useLearned ? 0.025 : 0.05;
  const grid = useMemo(() => audioBeatTimeline(src && src.beats, timing, { downbeats: src && src.downbeats, beatsPerBar: bpb, firstSound, tolerance })
    || audioBeatTimeline(null, { ...timing, bpm: timing.bpm || 120 }, { beatsPerBar: bpb, firstSound }), [src, timing, bpb, firstSound, tolerance]);
  const song = useRef(0);                              // counts recordings: a tracker still running on the last one is ignored
  const reset = () => { song.current++; setProg(null); setStall(0); setTiming(NO_TIMING); setLearned(null); setUseLearned(true); setErr(""); };
  const setMeter = (n) => { setBpb(n); setTiming((t) => ({ ...t, beatsPerBar: n })); };
  const bumpTempo = (d) => setTiming((t) => ({ ...t, bpm: Math.max(40, Math.min(240, Math.round(grid.bpm) + d)), tempoMap: false }));
  /* The learned tracker on the ORIGINAL-rate mono audio (beat_this wants 22.05 kHz, and its mels run to
   * 11 kHz — the 16 kHz analysis copy would starve its top band). Lazy: 24.1 MB on first use. */
  const findBars = async (mono, sampleRate) => {
    const model = typeof window !== "undefined" ? window.TTP_BEAT_MODEL : null;
    if (typeof model !== "function") { setErr("The beat model (beat-model.js) isn't loaded on this build."); return; }
    if (!mono || !mono.length) { setErr("Load audio first."); return; }
    const mine = song.current, live = () => mine === song.current;
    setErr(""); setProg({ done: 0, total: 0, stage: "start" }); setStall(0);
    _releaseEngineWorker();
    const mark = { t: Date.now(), sec: mono.length / sampleRate, stage: "start", done: 0, total: 0 };
    const save = (o) => { Object.assign(mark, o); try { localStorage.setItem(BEAT_INFLIGHT, JSON.stringify(mark)); } catch (_) { /* private mode */ } };
    save({});
    try {
      // mono is made for this call (monoOf / stemMono), so it is handed over, not copied
      const r = await model(mono, sampleRate, {
        transfer: true,
        onStage: (stage) => { save({ stage }); if (live()) setProg((p) => ({ ...(p || { done: 0, total: 0 }), stage })); },
        onProgress: (done, total) => { save({ done, total }); if (live()) setProg((p) => ({ ...(p || {}), done, total })); },
        onStall: (sec) => { if (live()) setStall(sec); },
      });
      if (!live()) { /* another recording is open now */ }
      else if (!r || !r.beats || r.beats.length < 8) setErr("The beat model found too few beats in this audio.");
      else { setLearned(r); setUseLearned(true); setTiming((t) => ({ ...t, firstDownbeat: null, beatScale: 1, beatsPerBar: null })); }
    } catch (e) { if (live()) setErr(isCancelled(e) ? "" : "Beat tracking failed: " + ((e && e.message) || e)); }
    try { localStorage.removeItem(BEAT_INFLIGHT); } catch (_) { /* private mode */ }
    if (live()) { setProg(null); setStall(0); }
  };
  return { grid, bpm: grid.bpm, meter: grid.beatsPerBar, timing, setTiming, bpb, setMeter, bumpTempo, learned, useLearned, setUseLearned, prog, stall, err, findBars, reset };
}
/** Mono copy of an AudioBuffer at its own rate (for the beat model). */
function monoOf(buf) {
  if (!buf) return null;
  const n = buf.length, ch = buf.numberOfChannels, out = new Float32Array(n);
  for (let c = 0; c < ch; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) out[i] += d[i] / ch; }
  return out;
}
/** The options every note chart from this recording is built with: the shared timeline, the onset
 *  delay measured against the tracked beats (estimateOnsetDelay) and a quantise step on the grid the
 *  notes were measured to sit on (straight / triplet), 16ths otherwise. */
function noteGridOpts(bg, notes, useSharp, extra = {}) {
  const beats = bg.grid.detected && bg.grid.detected.beats;
  const od = beats && notes && notes.length ? estimateOnsetDelay(notes.map((n) => n.startSec), beats) : null;
  return { timeline: bg.grid.timeline, beatsPerBar: bg.meter, useSharp, onsetDelay: od ? od.seconds : 0, quantize: { step: quantizeStepFor(od && od.subdivision) }, ...extra };
}
function TempoBarsPanel({ C, bg, pos, onFindBars, canFindBars, label = "TEMPO & BARS" }) {
  const { grid, timing, setTiming, bumpTempo, setMeter, learned, useLearned, setUseLearned, prog, err } = bg;
  const set = (patch) => setTiming((t) => ({ ...t, ...patch }));
  const scale = (f) => (timing.bpm != null ? set({ bpm: Math.max(20, Math.min(400, timing.bpm * f)) }) : set({ beatScale: Math.max(0.25, Math.min(4, (timing.beatScale || 1) * f)) }));
  const canFollow = !!(grid.detected && grid.detected.beats && grid.detected.beats.length >= 2);
  const fd = grid.firstDownbeat || 0;
  // m:ss.cc; a bar line just before the recording starts reads −0:00.01, not -1:-0.01
  const sec2 = (t) => { const a = Math.abs(t); return `${t < 0 ? "−" : ""}${Math.floor(a / 60)}:${(a % 60).toFixed(2).padStart(5, "0")}`; };
  const changed = JSON.stringify(timing) !== JSON.stringify(NO_TIMING);
  const nMap = grid.tempoMap ? grid.tempoMap.length : 0;
  const seg = (on) => ({ ...chip(C), padding: "3px 9px", borderColor: on ? C.amber : C.border, color: on ? C.amber : C.dim });
  return (
    <div style={{ border: `1px solid ${C.border}`, borderRadius: 12, padding: 10, marginBottom: 10, fontSize: TYPE.xs, color: C.dim }}>
      <div style={{ letterSpacing: 2, marginBottom: 4 }}>{label}</div>
      <div style={{ lineHeight: 1.6, marginBottom: 8 }}>
        {!grid.detected ? <>No beat detected — set <b>♩=</b> so the bars line up.</>
          : grid.follow ? <>The tempo varies (around <b style={{ color: C.amber }}>{Math.round(grid.bpm)} BPM</b>), so the bar lines follow the performance{nMap > 1 ? ` (${nMap} tempo changes, on bar lines)` : ""}.</>
            : <>Detected <b style={{ color: C.green }}>{grid.bpm.toFixed(1)} BPM</b>{learned && useLearned && grid.grid && grid.grid.beatsPerBar ? `, ${grid.grid.beatsPerBar}/4` : ""}. Bars, playback and every export follow this grid.</>}
        {" "}Fix it here if the bar lines are off.
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginBottom: 6 }}>
        {canFollow && <>
          <button onClick={() => set({ tempoMap: true, bpm: null })} title="a tempo change where the music needs one, so bar lines stay on the music when it speeds up or slows down" style={seg(grid.follow)}>Follow the performance</button>
          <button onClick={() => set({ tempoMap: false })} title="one tempo for the whole chart, for apps that ignore tempo changes" style={seg(!grid.follow)}>One fixed tempo</button>
        </>}
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, marginLeft: 4 }}>
          {!grid.follow && <button onClick={() => bumpTempo(-1)} title="−1 BPM" style={{ ...chip(C), padding: "3px 8px" }}>−</button>}
          <span style={{ minWidth: 60, textAlign: "center", color: C.amber }}>♩={grid.follow ? "~" + Math.round(grid.bpm) : +grid.bpm.toFixed(1)}</span>
          {!grid.follow && <button onClick={() => bumpTempo(1)} title="+1 BPM" style={{ ...chip(C), padding: "3px 8px" }}>+</button>}
          <button onClick={() => scale(0.5)} title="half the tempo: the tracker counted every eighth note" style={{ ...chip(C), padding: "3px 8px" }}>÷2</button>
          <button onClick={() => scale(2)} title="double the tempo: the tracker counted every half note" style={{ ...chip(C), padding: "3px 8px" }}>×2</button>
        </span>
        <select value={grid.beatsPerBar} onChange={(e) => setMeter(+e.target.value)} title="beats per bar" style={{ ...chip(C), padding: "3px 8px", background: C.raised, cursor: "pointer" }}>
          {[2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n === 6 ? "6/4 (6/8)" : `${n}/4`}</option>)}
        </select>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
        <span>Bar line at <b style={{ color: C.text }}>{sec2(fd)}</b></span>
        <button onClick={() => set({ firstDownbeat: timelineNudge(grid.timeline, fd, -1) })} title="move the bar lines one beat earlier" style={{ ...chip(C), padding: "3px 8px" }}><Ico n="left" /> beat</button>
        <button onClick={() => set({ firstDownbeat: timelineNudge(grid.timeline, fd, 1) })} title="move the bar lines one beat later" style={{ ...chip(C), padding: "3px 8px" }}>beat <Ico n="right" /></button>
        {pos != null && <button onClick={() => set({ firstDownbeat: pos })} title="pause playback on a downbeat (the “1” of a bar), then tap" style={{ ...chip(C), padding: "3px 9px", color: C.amber }}>Bar 1 here ({sec2(pos)})</button>}
        {learned ? (
          <>
            <button onClick={() => setUseLearned(true)} style={seg(useLearned)} title="beats + downbeats from the beat_this model"><Ico n="drums" /> beat_this</button>
            <button onClick={() => setUseLearned(false)} style={seg(!useLearned)} title="the built-in (no-model) beat tracker">built-in</button>
          </>
        ) : canFindBars && (
          <button onClick={onFindBars} disabled={!!prog} title="learned beat + DOWNBEAT tracker (beat_this, ≈ 22 MB, downloaded once; runs on this device) — finds bar 1 and the meter by itself" style={{ ...chip(C), padding: "3px 10px", color: C.green }}>
            {prog ? <><Ico n="drums" />{` Finding bars… ${beatStageText(prog)}`}</> : <><Ico n="drums" />{" Find bar 1 (ML)"}</>}
          </button>
        )}
        {prog && <JobCancel C={C} model={window.TTP_BEAT_MODEL} stall={bg.stall} label="the beat model" />}
        {changed && <button onClick={() => setTiming(NO_TIMING)} style={{ ...chip(C), padding: "3px 9px" }}><Ico n="reset" /> Back to the detected grid</button>}
      </div>
      {err && <div style={{ color: C.red || C.amber, marginTop: 6 }}>{err}</div>}
    </div>
  );
}

/* 🎧 Check by ear (Muscriptor's stereo split): the original recording hard LEFT, the chart's synth
 * hard RIGHT, so a wrong chord or a bar line in the wrong place is heard at once. "Mix" puts both in
 * the middle with a balance slider instead. The chart is played on the recording's clock
 * (engine.scoreRecordingTimes: the chart's own timing + score.audioOffset), so it follows the tempo
 * map. A stereo source hard-panned sums both channels into one, so it is halved there (as Muscriptor
 * does). Browser-only. */
function CheckByEar({ C, score, getBuffer, onStart }) {
  const [on, setOn] = useState(false), [split, setSplit] = useState(true), [bal, setBal] = useState(0.5);
  const st = useRef({});
  const levels = (s, sp, b) => {
    if (!s.ctx) return;
    const t = s.ctx.currentTime, stereo = s.buf && s.buf.numberOfChannels > 1;
    s.wavG.gain.setTargetAtTime(sp ? (stereo ? 0.5 : 1) : 1 - b, t, 0.01);
    s.synG.gain.setTargetAtTime(sp ? 0.9 : b * 1.8, t, 0.01);
    s.wavP.pan.setTargetAtTime(sp ? -1 : 0, t, 0.01);
    s.synP.pan.setTargetAtTime(sp ? 1 : 0, t, 0.01);
  };
  const stop = () => {
    const s = st.current;
    if (s.timer) clearTimeout(s.timer);
    try { s.src && s.src.stop(); } catch (_) {}
    if (s.ctx && s.ctx.state !== "closed") { try { s.ctx.close(); } catch (_) {} }
    st.current = {}; setOn(false);
  };
  useEffect(() => () => stop(), []);
  useEffect(() => { stop(); }, [score]);
  useEffect(() => { levels(st.current, split, bal); }, [split, bal]);
  const start = () => {
    if (on) { stop(); return; }
    const buf = getBuffer && getBuffer();
    if (!buf || !score) return;
    if (onStart) onStart();
    try {
      const ctx = openPlaybackContext(); if (!ctx) return;
      if (!ctx.createStereoPanner) { try { ctx.close(); } catch (_) {} return; }
      const s = { ctx, buf };
      s.wavG = ctx.createGain(); s.wavP = ctx.createStereoPanner(); s.wavG.connect(s.wavP); s.wavP.connect(ctx.destination);
      s.synG = ctx.createGain(); s.synP = ctx.createStereoPanner(); s.synG.connect(s.synP); s.synP.connect(ctx.destination);
      const synIn = synthBus(ctx, s.synG, 1.2); // the shared voice's peak catcher, ahead of the balance gain
      const t0 = ctx.currentTime + 0.1;
      s.src = ctx.createBufferSource(); s.src.buffer = buf; s.src.connect(s.wavG); s.src.start(t0);
      for (const ev of scoreRecordingTimes(score)) {
        const st0 = t0 + ev.start, en = st0 + ev.dur;
        if (en <= t0 || !ev.midis || !ev.midis.length) continue;
        const vol = synthVoiceGain(ev.midis.length), a = Math.max(t0, st0);
        for (const m of ev.midis) synthVoice(ctx, synIn, m, a, en, vol);
      }
      s.src.onended = () => { if (st.current.src === s.src) stop(); };
      st.current = s; levels(s, split, bal); setOn(true);
    } catch (_) { stop(); }
  };
  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: 6, fontSize: TYPE.xs, color: C.dim }}>
      <button onClick={start} title="the recording in your LEFT ear, the chart in your RIGHT — hear a wrong chord or a bar line in the wrong place at once" style={{ ...chip(C), padding: "4px 12px", borderColor: on ? C.green : C.border, color: on ? C.green : C.cyan }}>{on ? <><Ico n="stop" />{" Stop check"}</> : <><Ico n="listen" />{" Check by ear"}</>}</button>
      <button onClick={() => setSplit(true)} style={{ ...chip(C), padding: "3px 8px", borderColor: split ? C.amber : C.border, color: split ? C.amber : C.dim }} title="recording left, chart right">L | R</button>
      <button onClick={() => setSplit(false)} style={{ ...chip(C), padding: "3px 8px", borderColor: !split ? C.amber : C.border, color: !split ? C.amber : C.dim }} title="both in the middle, with a balance slider">Mix</button>
      {!split && <input type="range" min={0} max={1} step={0.05} value={bal} onChange={(e) => setBal(+e.target.value)} title="recording ↔ chart" style={{ width: 90 }} />}
    </span>
  );
}

/* ---- Audio import (Wave 3/4: chords/notes from an isolated stem) -----------
 * BROWSER-ONLY glue (engine stays pure): upload an audio file → Web Audio
 * `decodeAudioData` (the one step that needs the browser; handles MP3/M4A/WAV) →
 * mono + downsample → the engine's pure analysis (transcribeChords for a chordal
 * stem, transcribeMonophonic for a bass/lead), run OFF-THREAD with main-thread
 * fallback. Plays the file back with a live highlight on the current event.
 * HONEST: works on a CLEAN ISOLATED stem (one instrument) — a full mix won't
 * recognise reliably. Can't be headless-tested (decode + playback) — device only;
 * the analysis engine under it is unit-tested. */
/* How far a LINKED score steers the chords (scoreWeight, see engine SCORE_LINK / _scorePriorBonus).
 * Measured on the corpus bench (tests/bench/scorelink.mjs, docs/SCORE-AUDIO-LINK.md): "balanced"
 * is the default — near the score when the file is right, and it still beats copying the file when
 * a fifth of its bars are wrong; "score" trusts the file (a transcription you know is accurate);
 * "recording" lets the audio overrule more (a live version, a different arrangement). */
const LINK_FOLLOW = {
  recording: { label: "Recording", w: 0.15, tip: "the recording decides; the score only tips close calls — a live take, a different arrangement" },
  balanced: { label: "Balanced", w: 0.3, tip: "the score's harmony unless the recording clearly plays something else (default)" },
  score: { label: "Score", w: 1, tip: "trust the file — an accurate transcription; the recording supplies the timing" },
};
function useLinkFollow() { return _usePref("ttp:linkFollow", "balanced", (x) => !!LINK_FOLLOW[x]); }
/* A CHORD CHART (a scanned sheet) has its own setting, "Sheet" by default (2026-12-18): a sheet the user read and checked
 * keeps its chords — the recording supplies the timing (engine sheetChordsOnLink) and only the places it clearly plays
 * something else are listed. A Guitar Pro / MusicXML score keeps "Balanced". */
function useLinkFollowChart() { return _usePref("ttp:linkFollowChart", "score", (x) => !!LINK_FOLLOW[x]); }
let _linkAskSeen = 0;   // "🎧 Link a recording" taps already acted on (the Audio panel remounts on every mode switch)
let _scanLinkAskSeen = 0;   // the same, from the Scan panel

/* 📎 LINK A SCORE — the bridge between the notation paths (MusicXML · Guitar Pro · Power Tab ·
 * MIDI) and the audio tools. Pure presentational: the controller is AudioImport. */
/* 🎸 + 📎 Guitar → Tab read with the linked score: which part gives the strings, how far the tab
 * follows the score (the same Recording / Balanced / Score as the chords), what agreed, and every
 * place the playing and the file differ — tap a bar to hear it. Presentational; the engine is
 * scoreInformedTab. */
const _NOTE_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
function ScoreTabPanel({ C, r, parts, part, onPart, follow, onFollow, onSeek, fmt }) {
  const s = r.stats, pct = (x) => `${Math.round(100 * (x || 0))}%`;
  const byBar = useMemo(() => {
    const m = new Map();
    for (const d of r.differences) { if (d.bar == null) continue; const e = m.get(d.bar) || { bar: d.bar, sourceBar: d.sourceBar, t: d.startSec, missed: [], extra: [] }; (d.kind === "missed" ? e.missed : e.extra).push(d.midi); m.set(d.bar, e); }
    return [...m.values()].sort((a, b) => a.bar - b.bar);
  }, [r]);
  const nm = (m) => _NOTE_NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
  return (
    <div style={{ fontSize: TYPE.xs, color: C.dim, marginBottom: 8, lineHeight: 1.6, border: `1px solid ${C.cyan}`, borderRadius: 12, padding: "8px 10px" }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
        <span style={{ fontSize: TYPE.xs, letterSpacing: 2 }}>TAB FROM THE SCORE</span>
        {parts.length > 1 && (
          <select value={part} onChange={(e) => onPart(e.target.value)} title="which score part gives the tab its strings and frets"
            style={{ ...chip(C), padding: "3px 9px", background: C.raised, color: C.cyan, borderColor: C.cyan, cursor: "pointer" }}>
            <option value="auto">All guitar parts ({parts.length})</option>
            {parts.map((p) => <option key={p.i} value={String(p.i)}>{p.name || `Part ${p.i + 1}`}</option>)}
          </select>
        )}
        <span>Tab follows:</span>
        {Object.entries(LINK_FOLLOW).map(([k, v]) => (
          <button key={k} onClick={() => onFollow(k)} title={k === "recording" ? "only the notes heard; strings from the score where they agree" : k === "balanced" ? "the notes heard, plus score notes the model missed but faintly heard" : "the score's notes on the recording's timing (extra notes left out)"}
            style={{ ...chip(C), padding: "2px 8px", borderColor: follow === k ? C.amber : C.border, color: follow === k ? C.amber : C.dim }}>{v.label}</button>
        ))}
      </div>
      <div style={{ marginTop: 4 }}>
        <Ico n="guitar" /> <b style={{ color: C.text }}>{r.partNames.join(" + ")}</b>: <b style={{ color: C.green }}>{s.matched}</b> of {s.scoreNotes} score notes heard{s.recovered ? <>, <b style={{ color: C.green }}>{s.recovered}</b> found again in the model's quieter onsets</> : null} ({pct(s.agreement)}) · strings and frets <b>from the score</b> for those · {s.extra} heard note{s.extra === 1 ? "" : "s"} not in the part {follow === "score" ? "left out" : "kept, fingered around them"} · {s.missed} score note{s.missed === 1 ? "" : "s"} not heard{follow === "score" ? " (written in from the score)" : ""}{r.capo ? ` · capo ${r.capo} (the recording is ${r.transpose} semitone${Math.abs(r.transpose) === 1 ? "" : "s"} up)` : r.transpose < 0 ? ` · tuned down ${-r.transpose}` : ""}.
      </div>
      {byBar.length > 0 && (
        <div style={{ marginTop: 6 }}>
          <div style={{ marginBottom: 3 }}>Where the playing and the file differ ({byBar.length} bar{byBar.length === 1 ? "" : "s"}) — tap to listen:</div>
          <div className="tdp-scroll" style={{ display: "flex", flexWrap: "wrap", gap: 4, maxHeight: 110, overflow: "auto" }}>
            {byBar.map((b) => (
              <button key={b.bar} onClick={() => onSeek(b.t)} title={`${b.missed.length ? "not heard: " + b.missed.map(nm).join(" ") : ""}${b.missed.length && b.extra.length ? " · " : ""}${b.extra.length ? "heard, not in the part: " + b.extra.map(nm).join(" ") : ""}`}
                style={{ ...chip(C), padding: "1px 7px", fontSize: TYPE.xs, borderColor: C.amber, color: C.amber }}>
                <Ico n="play" /> {b.bar}{b.sourceBar && b.sourceBar !== b.bar ? ` (${b.sourceBar})` : ""} · {fmt(b.t)}{b.missed.length ? ` −${b.missed.length}` : ""}{b.extra.length ? ` +${b.extra.length}` : ""}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ScoreLinkPanel({ C, file, res, busy, follow, onFollow, onPick, openName, onUseOpen, scanName, onUseScan, onUnlink, onForce, fmt, hasAudio, sheetOffset = 0, onSheetOffset }) {
  const lk = res && res.link;
  // a scanned chart is "your sheet" everywhere on this panel — never "score", which reads as a MusicXML / Guitar Pro file
  const isSheet = !!(file && file.chart), word = isSheet ? "sheet" : "score";
  const followLabel = (k, v) => (isSheet && k === "score" ? "Sheet" : v.label);
  const followTip = (k, v) => (isSheet ? { recording: "the recording decides the chords; your sheet only tips close calls", balanced: "your sheet's chords unless the recording clearly plays something else", score: "your sheet's chords exactly — the recording only gives the timing; places it clearly plays something else are listed (default for a scanned sheet)" }[k] : v.tip);
  const bars = lk && lk.bars ? lk.bars.filter((b) => b.matched) : [];
  const pct = (x) => `${Math.round(100 * (x || 0))}%`;
  return (
    <div style={{ marginBottom: 14, border: `1px solid ${file ? C.cyan : C.border}`, borderRadius: 12, padding: "10px 12px", background: C.raised, fontSize: TYPE.xs, lineHeight: 1.6 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <span style={{ fontSize: TYPE.xs, letterSpacing: 2, color: C.dim }}>{isSheet ? "SHEET" : "SCORE"}</span>
        {/* No `accept` filter — iOS greys out .gp/.gpx/.ptb (no UTI); the engine detects the format from the bytes. */}
        <label style={{ ...chip(C), padding: "4px 12px", cursor: busy ? "default" : "pointer", borderColor: file ? C.border : C.cyan, color: file ? C.dim : C.cyan }}>
          <Ico n="link" /> {file ? "Link another score" : "Link a score"}
          <input type="file" onChange={onPick} disabled={busy} style={{ display: "none" }} />
        </label>
        {openName && (!file || file.name !== openName) && (
          <button onClick={onUseOpen} disabled={busy} title="link the score open in the MusicXML / Guitar Pro / Power Tab panel"
            style={{ ...chip(C), padding: "4px 12px", borderColor: C.cyan, color: C.cyan }}>Use “{openName.length > 28 ? openName.slice(0, 26) + "…" : openName}”</button>
        )}
        {scanName && onUseScan && (!file || !file.chart || file.name !== scanName) && (
          <button onClick={onUseScan} disabled={busy} title="link the chord chart read in Scan (a lead sheet, songbook page or PDF): its chords steer the reading, the recording gives the timing"
            style={{ ...chip(C), padding: "4px 12px", borderColor: C.cyan, color: C.cyan }}>Use the scanned chart “{scanName.length > 24 ? scanName.slice(0, 22) + "…" : scanName}”</button>
        )}
        {file && <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }} title="how far the score steers the chords">
          <span style={{ color: C.dim }}>Chords follow:</span>
          {Object.entries(LINK_FOLLOW).map(([k, v]) => (
            <button key={k} onClick={() => onFollow(k)} disabled={busy} title={followTip(k, v)} aria-pressed={follow === k}
              style={{ ...chip(C), padding: "3px 8px", borderColor: follow === k ? C.amber : C.border, color: follow === k ? C.amber : C.dim }}>{followLabel(k, v)}</button>
          ))}
        </span>}
        {file && <button onClick={onUnlink} disabled={busy} style={{ ...chip(C), padding: "3px 8px", color: C.dim }}><Ico n="close" /> Unlink</button>}
      </div>
      {!file && <div style={{ color: C.dim, marginTop: 6 }}>Have this song as a <b>MusicXML / Guitar Pro / Power Tab / MIDI</b> file? Link it.</div>}
      {!file && <HowItWorks C={C} folded>The chords are read from the recording <b>with the score as evidence</b>, the bars become the score's bars on the recording's own tempo (rubato included), the score's sections come along, and every place the recording plays something else is listed for review.</HowItWorks>}
      {file && !lk && <div style={{ color: C.dim, marginTop: 6 }}><Ico n="page" /> <b style={{ color: C.text }}>{file.name}</b> · {file.chart ? "chord chart from Scan" : `${file.parts.length} part${file.parts.length === 1 ? "" : "s"}`} · {file.bars} bars{file.tempo ? ` · ♩=${file.tempo}` : ""} — {hasAudio ? (busy ? "linking…" : "ready") : "upload the recording above to link it"}.</div>}
      {lk && !lk.ok && <div style={{ color: C.amber, marginTop: 6 }}><Ico n="warn" /> Couldn't link {file ? file.name : "the score"}: {lk.reason}</div>}
      {lk && lk.ok && res.failed && (
        <div style={{ color: C.amber, marginTop: 6 }}><Ico n="warn" /> <b>Weak match</b> ({pct(lk.confidence)}{lk.runnerUp ? `; next best key ${pct(lk.runnerUp.confidence)}` : ""}) — is this the same song and arrangement? The chart below is the <b>recording alone</b>.
          {" "}<button onClick={onForce} style={{ ...chip(C), padding: "1px 8px", borderColor: C.amber, color: C.amber }}>Link anyway</button></div>
      )}
      {lk && lk.ok && !res.failed && (
        <div style={{ marginTop: 6, color: C.dim }}>
          <Ico n="page" /> <b style={{ color: C.text }}>{file && file.name}</b> linked — {word} bars {bars.length ? `${bars[0].index + 1}–${bars[bars.length - 1].index + 1}` : "–"} ↔ {fmt(lk.coverage.audioFrom)}–{fmt(lk.coverage.audioTo)} of the recording · ♩≈<b style={{ color: C.amber }}>{Math.round(lk.tempo)}</b>{lk.scoreTempo ? ` (score says ${lk.scoreTempo})` : ""}
          {" · "}{lk.transpose ? <b style={{ color: C.amber }}>recording is {lk.transpose > 0 ? "+" : ""}{lk.transpose} semitone{Math.abs(lk.transpose) === 1 ? "" : "s"} from the {word} (capo / transposed) — the chart is in the recording's key</b> : "same key"}
          {" · "}match <b style={{ color: C.green }}>{pct(lk.confidence)}</b>{lk.runnerUp ? <span title="similarity at the best WRONG transposition — the gap is how sure the link is"> (next best key {pct(lk.runnerUp.confidence)})</span> : null}
          {lk.form && lk.form.jumps && lk.form.jumps.length > 0 && <>
            <br /><span data-link-form>↩ The recording doesn't play the page front to back — followed it: {lk.form.jumps.map((j, i) => <span key={i}>{i ? ", " : ""}<b style={{ color: C.amber }}>bar {j.fromBar} → bar {j.toBar}</b> at {fmt(j.sec)} ({j.back ? "back — a repeat / D.S. / an extra pass" : "forward — a cut"})</span>)}. The chart plays the bars in that order; bars heard twice are read as one.</span>
          </>}
          {res.sheet ? <>
            <br /><b style={{ color: C.text }}>Your sheet's chords</b>, on the recording's timing. {res.disagreements
              ? <>The recording sounds different in <b style={{ color: C.amber }}>{res.disagreements}</b> place{res.disagreements === 1 ? "" : "s"} — listed below; your chord stays unless you pick what the recording plays.</>
              : <>The recording plays the same chords throughout.</>}
            {onSheetOffset && <span style={{ display: "inline-flex", alignItems: "center", gap: 4, marginLeft: 6 }}>
              Chords early or late?
              <button onClick={() => onSheetOffset(sheetOffset - 1)} disabled={busy} aria-label="move the sheet's chords one beat earlier" style={{ ...chip(C), padding: "1px 8px" }}><Ico n="left" /> beat</button>
              <b style={{ color: sheetOffset ? C.amber : C.dim, minWidth: 26, textAlign: "center" }}>{sheetOffset > 0 ? "+" : ""}{sheetOffset}</b>
              <button onClick={() => onSheetOffset(sheetOffset + 1)} disabled={busy} aria-label="move the sheet's chords one beat later" style={{ ...chip(C), padding: "1px 8px" }}>beat <Ico n="right" /></button>
            </span>}
          </> : res.agreement != null && <>
            <br />The recording agrees with the {word} <b style={{ color: C.green }}>{pct(res.agreement)}</b> of the time{res.disagreements ? <> — <b style={{ color: C.amber }}>{res.disagreements}</b> chord{res.disagreements === 1 ? "" : "s"} differ: they're in the review list with the {word}'s chord one tap away.</> : "."}
          </>}
          <br /><span>Bars, tempo map and sections come from the {word}{isSheet ? "" : " (Guitar → Tab too, with the score's strings)"}; <b>Tempo &amp; bars</b> applies to Voices (ML).</span>
        </div>
      )}
    </div>
  );
}

const NO_OVERRIDES = {};
/* The tab chart of a guitar transcription — shared by the Audio panel (🎸 on the loaded file) and the stems panel
 * (🎸 on a separated track). `gtrNotes` are the guitar model's notes on `getAudio()`'s clock, `bg` the beat grid they
 * are barred on; tuning, capo, techniques and the tab's own chord edits live here. Renders nothing without notes; `hidden` keeps its
 * settings while another chart is shown. `onScore` hands the finished { score, overrides } up (⬇ All parts). */
function GuitarTabPanel({ C, useSharp, gtrNotes, gtrOnset, bg, bpb, sections, name, from, linkedNow, linkParts, linkFollow, setLinkFollow, onSeek, fmt, onStart, getAudio, getBuffer, onScore, hidden = false }) {
  const [gtrTuning, setGtrTuning] = useState("standard"); // the guitar's tuning for Guitar → Tab (GUITAR_TUNINGS id)
  const [gtrCapo, setGtrCapo] = useState(0);          // capo fret: frets are written relative to it (sounding = tuning + capo + fret)
  const [gtrLinkPart, setGtrLinkPart] = useState("auto"); // which score part(s) give the tab its fingering: "auto" = every guitar part
  // the tab's own chord edits (its "bar.beat" keys aren't the chord chart's), dropped with the notes they were made on
  const [ovrFor, setOvrFor] = useState({ notes: null, map: {} });
  const gtrOvr = ovrFor.notes === gtrNotes ? ovrFor.map : NO_OVERRIDES;
  const setGtrOvr = (f) => setOvrFor((o) => { const cur = o.notes === gtrNotes ? o.map : NO_OVERRIDES; return { notes: gtrNotes, map: typeof f === "function" ? f(cur) : f }; });
  /* WO-7: playing techniques read from the audio around each transcribed note (bend, vibrato,
   * slide, hammer-on / pull-off, palm mute, ghost — single-line notes only; off-thread, pure). */
  const [gtrTechOn, setGtrTechOn] = useState(() => { try { return localStorage.getItem("ttp:gtrTech") !== "0"; } catch (_) { return true; } });
  const [gtrTechNotes, setGtrTechNotes] = useState(null);
  useEffect(() => {
    setGtrTechNotes(null);
    const au = gtrTechOn && gtrNotes && gtrNotes.length && getAudio ? getAudio() : null;
    if (!au) return;
    let live = true;
    (async () => {
      const args = [au.samples, au.sr, gtrNotes];
      let out; try { out = await _offThread("detectGuitarTechniques", args, () => detectGuitarTechniques(...args)); } catch (_) { out = null; }
      if (live && out) setGtrTechNotes(out);
    })();
    return () => { live = false; };
  }, [gtrNotes, gtrTechOn]); // eslint-disable-line
  const gtrLine = gtrTechOn && gtrTechNotes ? gtrTechNotes : gtrNotes;
  const gtrTechCount = useMemo(() => { const c = {}; for (const n of gtrTechNotes || []) for (const t of n.tech || []) c[t] = (c[t] || 0) + 1; return c; }, [gtrTechNotes]);
  const gtrPoly = useMemo(() => (gtrLine && gtrLine.length ? polyNotesToScore(gtrLine, noteGridOpts(bg, gtrLine, useSharp)) : null), [gtrLine, bg.grid, useSharp]);
  /* Tuning suggestion from the pitches alone — only when standard can't reach some of them (notes
   * below its low E): on the GP corpus that rule flagged 0 of 192 standard-tuned parts and named the
   * right tuning for 12 of 18 others (tests/bench/tuning.mjs). The rest never go below E2, so the
   * picker is the way. Suggested, never applied. */
  const gtrDetect = useMemo(() => {
    if (!gtrNotes || !gtrNotes.length) return null;
    try { return detectTuningAndCapo(polyNotesToScore(gtrNotes, { bpm: 120 }), { maxEvents: 400 }); } catch (_) { return null; }
  }, [gtrNotes]);
  const gtrSuggest = gtrDetect && gtrDetect.tuning;
  const [gtrUndo, setGtrUndo] = useState(null);                 // { tuning, capo } before an Apply
  /* 📎 Guitar → Tab WITH the linked score (engine.scoreInformedTab): the score's strings and frets for
   * every note the two agree on, missed score notes looked for again in the model's onsets, extra
   * notes kept as heard (Recording / Balanced) or dropped (Score), on the SCORE's bars. GuitarSet:
   * see docs/SCORE-AUDIO-LINK.md. */
  const gtrLinkParts = useMemo(() => {
    const ps = linkParts || [];
    const gtr = ps.map((p, i) => ({ ...p, i })).filter((p) => scorePartRole(p) === "guitar" && scorePartRole(p) !== "drums");
    return gtr;
  }, [linkParts]);
  const gtrLinked = useMemo(() => {
    if (!linkedNow || !gtrLine || !gtrLine.length || !gtrLinkParts.length) return null;
    const pick = gtrLinkPart === "auto" ? gtrLinkParts : gtrLinkParts.filter((p) => String(p.i) === gtrLinkPart);
    if (!pick.length) return null;
    try {
      const lc = linkedChartScore(linkedNow, [], { useSharp });
      const ts = (lc && lc.timeSig) || [4, 4];
      const r = scoreInformedTab(gtrLine, linkedNow, pick, { follow: linkFollow, out: gtrOnset ? { onset: gtrOnset } : null, useSharp, timeline: lc && lc.timeline, beatsPerBar: ts[0], beatType: ts[1] });
      if (r.score && lc) r.score = { ...r.score, bars: r.score.bars.map((b, i) => (lc.bars[i] && lc.bars[i].section ? { ...b, section: lc.bars[i].section } : b)) };
      return { ...r, partNames: pick.map((p) => p.name || "Guitar") };
    } catch (_) { return null; }
  }, [linkedNow, gtrLine, gtrLinkParts, gtrLinkPart, linkFollow, gtrOnset, useSharp]);
  const gtrScore = useMemo(() => {
    if (gtrLinked && gtrLinked.score) return gtrLinked.score;
    if (!gtrPoly) return null;
    // Finger on the chosen tuning (+ capo): on the GP corpus, fingering a non-standard part in its real
    // tuning puts 62.6 % of notes on the written string vs 43.8 % in standard (tests/bench/tuning.mjs).
    const t = guitarTuning(gtrTuning);
    const fingered = fingerScore(gtrPoly, { tuning: t.midi, capo: gtrCapo });
    const base = { ...fingered, tuningMidi: t.midi, tuning: t.name, soundingCapo: gtrCapo, capo: gtrCapo };
    return sections && sections.length ? applySectionsToScore(base, sections, { beatsPerBar: bpb }) : base;
  }, [gtrPoly, gtrTuning, gtrCapo, sections, gtrLinked]);
  useEffect(() => { if (onScore) onScore(gtrScore ? { score: gtrScore, overrides: gtrOvr } : null); }, [gtrScore, gtrOvr]); // eslint-disable-line
  if (!gtrScore || hidden) return null;
  return (
    <div style={{ marginBottom: 14 }}>
      {gtrLinked ? (
        <ScoreTabPanel C={C} r={gtrLinked} parts={gtrLinkParts} part={gtrLinkPart} onPart={setGtrLinkPart} follow={linkFollow} onFollow={setLinkFollow} onSeek={onSeek} fmt={fmt} useSharp={useSharp} />
      ) : (
      <div style={{ fontSize: TYPE.xs, color: C.dim, marginBottom: 6, lineHeight: 1.6 }}>
        <Ico n="guitar" /> <b style={{ color: C.text }}>{gtrNotes.length} notes</b> from the guitar model{from ? <> · read from <b style={{ color: C.text }}>{from}</b></> : null} · strings <b>inferred</b> (fingerScore — playable, not necessarily the player's) · bars come from <b>Tempo &amp; bars</b> above · <b>AlphaTex (tab)</b> exports every note with its string.
        {linkedNow && !gtrLinkParts.length && <> · the linked score has no guitar part to take strings from.</>}
      </div>
      )}
      {!gtrLinked && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 6, fontSize: TYPE.xs, color: C.dim }}>
        <select value={gtrTuning} onChange={(e) => setGtrTuning(e.target.value)} title="the guitar's tuning — the tab is fingered and labelled on it"
          style={{ ...chip(C), padding: "3px 9px", borderColor: gtrTuning !== "standard" ? C.amber : C.border, color: gtrTuning !== "standard" ? C.amber : C.dim, background: C.raised, cursor: "pointer" }}>
          {GUITAR_TUNINGS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
        <span>Capo</span>
        <button onClick={() => setGtrCapo((c) => Math.max(0, c - 1))} disabled={!gtrCapo} style={{ ...chip(C), padding: "2px 9px" }} aria-label="capo down">−</button>
        <span style={{ minWidth: 18, textAlign: "center", color: gtrCapo ? C.amber : C.dim }}>{gtrCapo || "—"}</span>
        <button onClick={() => setGtrCapo((c) => Math.min(12, c + 1))} disabled={gtrCapo >= 12} style={{ ...chip(C), padding: "2px 9px" }} aria-label="capo up">+</button>
        {gtrCapo > 0 && <span>frets relative to the capo</span>}
      </div>}
      {!gtrLinked && gtrSuggest && gtrSuggest.id !== gtrTuning && (
        <div style={{ fontSize: TYPE.xs, color: C.amber, border: `1px dashed ${C.amber}`, borderRadius: 8, padding: "5px 8px", marginBottom: 6, lineHeight: 1.5 }}>
          Detected: <b>{gtrSuggest.label}</b> ({Math.round((gtrSuggest.confidence || 0.6) * 100)}%) — {gtrSuggest.standard.unplayable} note{gtrSuggest.standard.unplayable === 1 ? "" : "s"} sit below standard tuning's low E.{" "}
          <button aria-label={`Use ${gtrSuggest.label}`} onClick={() => { setGtrUndo({ tuning: gtrTuning, capo: gtrCapo }); setGtrTuning(gtrSuggest.id); }} style={{ ...chip(C), padding: "2px 9px", borderColor: C.amber, color: C.amber }}>Apply</button>
          <span style={{ color: C.dim }}> (a full mix's bass can do this too — keep standard if the guitar is in standard)</span>
        </div>
      )}
      {!gtrLinked && gtrDetect && gtrDetect.capo && gtrDetect.capo.capo !== gtrCapo && (
        <div style={{ fontSize: TYPE.xs, color: C.amber, border: `1px dashed ${C.amber}`, borderRadius: 8, padding: "5px 8px", marginBottom: 6, lineHeight: 1.5 }}>
          Sounds like <b>capo {gtrDetect.capo.capo}</b> ({Math.round(gtrDetect.capo.confidence * 100)}%) — {Math.round(gtrDetect.capo.openShare * 100)}% of the notes fall on its open strings (vs {Math.round(gtrDetect.capo.openShare0 * 100)}% without).{" "}
          <button aria-label={`Use capo ${gtrDetect.capo.capo}`} onClick={() => { setGtrUndo({ tuning: gtrTuning, capo: gtrCapo }); setGtrCapo(gtrDetect.capo.capo); }} style={{ ...chip(C), padding: "2px 9px", borderColor: C.amber, color: C.amber }}>Apply</button>
        </div>
      )}
      {gtrUndo && (gtrUndo.tuning !== gtrTuning || gtrUndo.capo !== gtrCapo) && (
        <div style={{ fontSize: TYPE.xs, color: C.dim, marginBottom: 6 }}>Applied — <button onClick={() => { setGtrTuning(gtrUndo.tuning); setGtrCapo(gtrUndo.capo); setGtrUndo(null); }} style={{ ...chip(C), padding: "2px 9px" }}>Undo</button></div>
      )}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginBottom: 6, fontSize: TYPE.xs, color: C.dim }}>
        <button onClick={() => { const v = !gtrTechOn; setGtrTechOn(v); try { localStorage.setItem("ttp:gtrTech", v ? "1" : "0"); } catch (_) {} }}
          title="read bends, vibrato, slides, hammer-ons / pull-offs, palm mutes and ghost notes from the recording (single-line notes)"
          style={{ ...chip(C), padding: "2px 9px", borderColor: gtrTechOn ? C.green : C.border, color: gtrTechOn ? C.green : C.dim }}>{gtrTechOn ? "techniques ✓" : "techniques"}</button>
        {gtrTechOn && !gtrTechNotes && <span>reading techniques…</span>}
        {gtrTechOn && gtrTechNotes && (Object.keys(gtrTechCount).length
          ? Object.entries(gtrTechCount).map(([t, n]) => <span key={t} style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 999, padding: "1px 8px" }}>{n} {t === "palmMute" ? "palm mute" : t === "hammer" ? "hammer/pull" : t}{n === 1 ? "" : "s"}</span>)
          : <span>no techniques heard</span>)}
      </div>
      <div style={{ marginBottom: 6 }}><CheckByEar C={C} score={gtrScore} getBuffer={getBuffer} onStart={onStart} /></div>
      <ChartPanel score={gtrScore} overrides={gtrOvr} setOverrides={setGtrOvr} autoSimplify={false} title={(name || "Guitar") + " · tab"}
        meta={gtrLinked ? `${gtrScore.bars.length} bars (the score's) · ${gtrLinked.notes.length} notes · fingering from the score · ${gtrScore.tuning || "Standard"}${gtrLinked.capo ? ` · capo ${gtrLinked.capo}` : ""}`
          : `${gtrScore.bars.length} bars · ${gtrNotes.length} notes · from the guitar ML model · ${guitarTuning(gtrTuning).name}${gtrCapo ? ` · capo ${gtrCapo}` : ""}`}
        C={C} useSharp={useSharp} selKey="" onPick={() => {}} defaultView="tab"
        getAudio={getAudio} getBuffer={getBuffer} />
    </div>
  );
}

/* Clean up (clean-audio.js → clean-core.js): what was found, the progress, and — once done — compare / undo / save.
 * Presentational; AudioImport owns the state machine: null · offer · work · clean (nothing to fix) · done. `busy` = something
 * is reading the recording (chords, tab, voices …): it can't be swapped under a reader, whose result would land on the other version. */
function CleanUpCard({ C, state, stall, busy, playing, heard, canCompare, onClean, onCancel, onDismiss, onHear, onUndo, onSave }) {
  if (!state) return null;
  const btn = (on, colour) => ({ ...chip(C), padding: "5px 12px", ...(on ? { borderColor: colour || C.amber, color: colour || C.amber } : { borderColor: C.border, color: C.text }) });
  const wait = busy ? { opacity: 0.5, cursor: "default" } : null;
  const list = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
  const box = (colour, children) => <div data-clean-up={state.at} role={state.at === "work" ? undefined : "status" /* not every percent aloud */} style={{ fontSize: 12, color: C.dim, marginBottom: 12, padding: "8px 12px", background: C.raised, border: `1px solid ${colour}`, borderRadius: 12, lineHeight: 1.6 }}>{children}</div>;
  const row = { display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 };
  if (state.at === "offer") return box(C.amber, <>
    <span><b style={{ color: C.text }}>This recording has {list(state.faults.map((f) => f.text))}.</b> That makes chords and notes harder to read. Cleaning up fixes it and reads the recording again; you can compare and undo.</span>
    <div style={row}><button onClick={onClean} disabled={busy} style={{ ...btn(true), ...wait }}>Clean up</button><button onClick={onDismiss} style={btn(false)}>Not now</button></div>
  </>);
  if (state.at === "work") return box(C.amber, <>
    <span style={{ color: C.amber }}>Cleaning up… {Math.round(100 * (state.p || 0))} %</span>{stall ? <span> · quiet for {stall} s, it may be stuck</span> : null}
    <div style={row}><button onClick={onCancel} style={btn(false)}>Cancel</button></div>
  </>);
  if (state.at === "clean") return box(C.border, <>
    <span>Nothing to clean up: no mains hum, strong steady noise or clipped peaks found.</span>
    <div style={row}><button onClick={onDismiss} style={btn(false)}>OK</button></div>
  </>);
  return box(C.green, <>
    <span><b style={{ color: C.green }}>Cleaned up</b> — {list(state.done)}. {state.unread ? "The chart still shows the reading from before." : "Everything here now reads the cleaned recording."}{state.later ? " The tab and voices below were read before; run them again to use it." : ""}</span>
    <div style={row}>
      {canCompare && [["clean", "Cleaned"], ["orig", "Original"]].map(([k, lbl]) => { const on = playing && heard === k; return <button key={k} aria-pressed={on} onClick={() => onHear(k)} style={btn(on, C.green)}>{on ? <Ico n="stop" /> : <Ico n="play" />} {lbl}</button>; })}
      <button onClick={onUndo} disabled={busy} style={{ ...btn(false), ...wait }}>Use the original</button>
      <button onClick={onSave} style={btn(false)}><Ico n="download" /> Cleaned WAV</button>
    </div>
  </>);
}

function AudioImport({ C, useSharp, incoming, scoreFile, linkAsk, scanChart, scanLinkAsk, stemsAsk, splitAsk, onSplit, onLoaded }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [kind, setKind] = useState("chords");        // chords | notes | drums
  /* 🥁 Drums: a drum recording is read by the drum reader (the drum model, else the built-in NMF) —
   * never by the chord decoder. drumLike = the share of percussive energy (engine.drumLikeness): ≥ 0.6
   * suggests the drum reader for a file opened as chords. */
  const [drumRes, setDrumRes] = useState(null);       // { hits, method, flags, beats, bpm, note }
  const [drumProg, setDrumProg] = useState(null);
  const [jobStall, setJobStall] = useState(0); // seconds a guitar / drum model job has been silent (m6)
  const [drumLike, setDrumLike] = useState(null);
  const [drumML, setDrumML] = useState(() => { try { return localStorage.getItem("ttp:drumModel") !== "0"; } catch (_) { return true; } });
  const [chordML, setChordML] = useChordModel();      // 🎯 the trained chord model reads along (default on)
  const chordMLRef = useRef(chordML); chordMLRef.current = chordML;
  const [chordProg, setChordProg] = useState(null);  // { done, total } while it listens
  const [chordNote, setChordNote] = useState("");    // why it wasn't used, when it wasn't
  const [isolate, setIsolate] = useState(false);     // center-channel (vocal) isolation before analysis
  const [ab, setAb] = useState(null);                // { mix, iso } harmonic-clarity A/B, or "busy"
  const [mlNotes, setMlNotes] = useState(null);      // raw ML notes, kept so voice-count/voice-index can re-derive without re-inference
  const [gtrNotes, setGtrNotes] = useState(null);    // guitar CRNN notes (🎸 Guitar → Tab), re-scored on ♩=/meter changes without re-inference
  const [gtrProg, setGtrProg] = useState(null);      // { done, total } windows while the guitar model runs
  const [mlProg, setMlProg] = useState(null);                   // Voices (ML): fraction done, null when idle
  const [stemVocals, setStemVocals] = useState(null);  // the stems panel's vocal line (recording seconds) — refines linked lyrics
  const [gtrOnset, setGtrOnset] = useState(null);    // the guitar model's onset matrix — a linked score looks again in it for missed notes
  const [voiceCount, setVoiceCount] = useState(3);   // SATB split target (1 = no split, 2 = duet, 3 = SAT, 4 = SATB)
  const [voiceIdx, setVoiceIdx] = useState(0);       // which voice slot is displayed (0 = highest / soprano)
  const [sens, setSens] = useState("balanced");      // ML note-detection sensitivity (see SENS): quiet backing vocals need a lower threshold
  const [partNaming, setPartNaming] = useState("range"); // vocal-score staff labels: range (S/A/T/B) | harmony (lead + harmonies) | numbered
  const [leadVoice, setLeadVoice] = useState(0);         // harmony naming: which line (high→low) carries the melody → top staff
  const [vsKey, setVsKey] = useState("");                // vocal-score key override ("" = auto, from the sung notes)
  const [vsGrid, setVsGrid] = useState(2);               // notation grid: 2 = 8ths (default — easiest to sight-read), 4 = 16ths (detailed)
  const [vsLegato, setVsLegato] = useState(true);        // hold each sung note across gaps < ½ beat (the model releases early)
  const [abcExt, setAbcExt] = useAbcExt();               // .abc vs .abc.txt (Apple reads .abc as Alembic 3D — see useAbcExt)
  const [abcCopied, setAbcCopied] = useState(false);
  const [raw, setRaw] = useState([]);                // raw engine events (chords: {symbol,midis,…}; notes: {note,…})
  const rawRef = useRef(raw); rawRef.current = raw;  // the CURRENT events for actions that run later (a toast's Change all)
  /* UX review 2026-11-26 #2: a re-read (other settings, another score link, Chords/Notes/Drums, Isolate) replaces the
   * reading, and with it every chord edit — typed overrides, review-list choices, deleted/merged chords. With edits
   * on the chart nothing re-reads silently: an action asks first; a changed setting waits, and the bar says the chart
   * still shows the previous reading. `cuts` counts deletions/merges (they leave no flag on the events). */
  const [cuts, setCuts] = useState(0);
  const [pendingRead, setPendingRead] = useState(null);   // { label, go, stale }
  const [tracked, setTracked] = useState(null);      // the built-in tracker's beats (from the chord analysis)
  const [beatInfo, setBeatInfo] = useState(null);   // detected tempo readout
  const [sections, setSections] = useState([]);      // song structure (intro/verse/chorus…), editable
  const [secBusy, setSecBusy] = useState(false);
  const [secSens, setSecSens] = useState("balanced");// how finely to cut the song
  const [useLyr, setUseLyr] = useState(true);         // let timed lyrics name the sections (engine sectionsWithLyrics)
  const [secLyrInfo, setSecLyrInfo] = useState(null); // { lines, from } of the last detection that used lyrics
  const [vocab, setVocab] = useChordVocab();          // which chord names the decode may write (Chart by default)
  const [sixNine, setSixNine] = useSixNine();        // how a detected 6/9 is written (maj9 by default)
  /* How the chords are READ: the song's key (the user's — "" = the decoder reads it), how strictly
   * that key is used, and how long a chord must last. Any change re-decodes (see chordReadingOpts). */
  const [songKey, setSongKey] = useState("");
  const [keyUse, setKeyUse] = useKeyUse();
  const [changes, setChanges] = useChordChanges();
  const readRef = useRef({ songKey: "", keyUse, changes });
  readRef.current = { songKey, keyUse, changes };
  // 📎 a linked score: { name, parts:[{score,name,drum}], tempo, bars } and the last link result
  const [linkFile, setLinkFile] = useState(null);
  const [linkRes, setLinkRes] = useState(null);        // { link, agreement, disagreements, failed? }
  const [scoreFollow, setScoreFollow] = useLinkFollow();
  const [chartFollow, setChartFollow] = useLinkFollowChart();
  const [sheetOffset, setSheetOffset] = useState(0);   // beats: nudge the sheet's chords against the recording
  const isChartLink = !!(linkFile && linkFile.chart);
  const linkFollow = isChartLink ? chartFollow : scoreFollow, setLinkFollow = isChartLink ? setChartFollow : setScoreFollow;
  const linkRef = useRef({ file: null, follow: "balanced", force: false });
  linkRef.current = { ...linkRef.current, file: linkFile, follow: linkFollow, offset: sheetOffset };
  // ⚡ Auto: uncertain chords take the decoder's best match with nothing left pending (per device)
  const [autoPick, setAutoPick] = useState(() => { try { return localStorage.getItem("ttp:autoPick") === "1"; } catch (_) { return false; } });
  const autoPickRef = useRef(autoPick);
  const [overrides, setOverrides] = useState({});
  // (declared after `overrides`: reading it earlier is a temporal-dead-zone crash — the e2e caught one)
  // a scanned sheet's chords arrive "reviewed" (they are the sheet's), but they are not edits: only a pick that changed one is —
  // counting them held every Sheet re-link (Chords follow, the ◀ beat ▶ nudge) behind "removes your 35 chord edits"
  const chordEdits = Object.keys(overrides || {}).length + raw.filter((e) => e && e.reviewed && !(e.fromSheet && e.symbol === e.sheetSymbol)).length + cuts;
  /* Clean up: the cleaned recording REPLACES the loaded one (ref.audioBuf) for everything that reads or plays it; the original
   * stays in ref.before for Compare / Use the original. On a phone that copy is dropped when a split starts (memory) and
   * decoded again from ref.file if it is asked for. */
  const [cleanUp, setCleanUp] = useState(null);        // null | { at: "offer"|"work"|"clean"|"done", faults, done, p, later }
  const [cleanStall, setCleanStall] = useState(0);
  const [heard, setHeard] = useState("clean");         // which version ▶ plays: "clean" (= the recording in use) | "orig"
  const [hasBefore, setHasBefore] = useState(false);
  const cleanSeen = useRef(null);                      // the buffer already checked (or produced) — never offered twice
  const guardRead = (label, go) => { if (!chordEdits) { go(); return; } setPendingRead({ label, go, stale: false }); };
  const holdRead = (label, go) => { if (!chordEdits) { go(); return; } setPendingRead({ label, go, stale: true }); };
  const [dur, setDur] = useState(0);
  const [peaks, setPeaks] = useState(null);           // redesign step 3: ~200 peaks of the recording for the scrubber
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const ref = useRef({});                            // { audioBuf, ds, sr, ctx, src, raf, startedAt }
  const TARGET = 16000;
  /* ONE beat grid for every chart from this recording (see useBeatGrid): bar 1 is the bar the first
   * chord/note sounds in, so the chord chart, Voices (ML) and Guitar → Tab share bar numbers. */
  const firstSound = useMemo(() => { const t = (kind === "drums" && drumRes ? drumRes.hits.map((h) => h.t) : (raw || []).map((e) => e.startSec)).filter((x) => isFinite(x)); return t.length ? Math.min(...t) : 0; }, [raw, kind, drumRes]);
  const bg = useBeatGrid(tracked, firstSound);
  const bpm = bg.bpm, bpb = bg.meter, tl = bg.grid.timeline;

  const stopPlay = () => {
    const s = ref.current;
    if (s.raf) cancelAnimationFrame(s.raf);
    if (s.src) { try { s.src.stop(); } catch (_) {} s.src = null; }
    if (s.ctx && s.ctx.state !== "closed") { try { s.ctx.close(); } catch (_) {} s.ctx = null; }
    s.raf = null; setPlaying(false);
  };
  useEffect(() => () => stopPlay(), []);

  /* 🥁 the drum reader on the FULL-rate recording (hi-hats live above the 16 kHz analysis band) */
  const runDrums = async (useModel = drumML) => {
    const b = ref.current.audioBuf; if (!b) return;
    setBusy(true); setErr(""); setDrumRes(null); setRaw([]); setDrumProg(null); setJobStall(0);
    try {
      const r = await readDrumAudio(monoOf(b), b.sampleRate, { useModel, onProgress: (done, total) => setDrumProg({ done, total }), onStall: setJobStall });
      setDrumRes(r);
      setTracked(r.beats && r.beats.length ? r.beats : null);
      ref.current.beats = r.beats && r.beats.length ? r.beats : null; ref.current.beatBpm = r.bpm || 0;
    } catch (e) { setErr(isCancelled(e) ? "Cancelled." : "Reading the drums failed: " + ((e && e.message) || e)); }
    setDrumProg(null); setJobStall(0); setBusy(false);
  };
  const run = (ds, sr, k) => {
    setPendingRead(null); setCuts(0);
    setCleanUp((c) => (c && c.unread ? { ...c, unread: false } : c));
    if (k === "drums") { runDrums(); return; }
    setBusy(true); setErr(""); setChordNote("");
    const live = whileLoaded();
    // recoverGaps: re-read the spans the main pass left unlabelled at a lower threshold
    // (guarded by confidence + gap length) so a chart isn't littered with false N.C. bars.
    // chords: SynHarmonics v2 (the engine default) — NNLS front-end + HMM posteriors; the
    // legacy sliding-window knobs (hopSec/smoothSec/recoverGaps) are v1-only.
    const rd = readRef.current;
    const opts = k === "notes" ? { hop: Math.floor(sr * 0.08) } : { useSharp, vocabulary: vocab, sixNine, ...chordReadingOpts(rd.songKey, rd.keyUse, rd.changes) };
    setTimeout(async () => {                          // let "Analyzing…" paint first
      try {
        if (k === "notes") { setRaw((await analyzeAudioOffThread(ds, sr, k, opts)) || []); }
        else {
          let chordModel = null;
          if (chordMLRef.current) {
            // the evidence belongs to these samples: a new key, vocabulary, chord length, linked score or "Chords follow" re-reads without listening again
            const kept = ref.current.chordModel;
            if (kept && kept.src === ds) chordModel = kept.model;
            else {
              setChordProg({ done: 0, total: 0 }); setJobStall(0);
              const got = await readChordEvidence(ds, sr, { onProgress: live.do((done, total) => setChordProg({ done, total })), onStall: live.do(setJobStall) });
              if (!live()) return;
              setChordProg(null); setJobStall(0); setChordNote(got.note);
              chordModel = got.model; ref.current.chordModel = chordModel ? { src: ds, model: chordModel } : null;
            }
          }
          // Beat-synchronous + Viterbi (with a sliding-window fallback inside), and it
          // hands back the DETECTED tempo — so the bpm control is filled in from the
          // audio instead of dialled in by hand. Measured against a time-aligned .gp4:
          // root accuracy 25.8% -> 38.7%, coverage 61% -> 100%.
          let r = null;
          const lf = linkRef.current;
          if (lf.file) {
            // 📎 read WITH the linked score: the decode runs on the score's beats with its harmony as evidence
            // a scanned sheet on "Sheet": its own chords on the recording's timing; the decode (with the sheet only as a
            // light hint) is kept as what the recording PLAYS, to list the places it clearly differs
            const sheet = !!(lf.file.chart && lf.follow === "score");
            const lr = (await analyzeWithScoreOffThread(ds, sr, lf.file.parts, { ...opts, ...(chordModel ? { chordModel } : {}), tempo: lf.file.tempo, scoreWeight: (LINK_FOLLOW[sheet ? "recording" : lf.follow] || LINK_FOLLOW.balanced).w, force: !!lf.force })) || {};
            if (!live()) return;
            if (lr.events && lr.link && lr.link.ok && sheet) {
              const evs = sheetChordsOnLink(lr.link, lf.file.parts[0].score, { heard: lr.events, offsetBeats: lf.offset || 0, useSharp });
              const differ = evs.filter((e) => e.disagree);
              const tot = evs.reduce((a, e) => a + e.durSec, 0), same = evs.reduce((a, e) => a + (e.disagree ? 0 : e.durSec), 0);
              r = { ...lr, events: evs };
              setLinkRes({ link: lr.link, agreement: tot ? +(same / tot).toFixed(3) : null, disagreements: differ.length, sheet: true });
            } else if (lr.events && lr.link && lr.link.ok) { r = lr; setLinkRes({ link: lr.link, agreement: lr.agreement, disagreements: lr.disagreements || 0 }); }
            else setLinkRes({ link: lr.link || { ok: false, reason: "no result" }, failed: true });
          } else setLinkRes(null);
          if (!r) r = (await analyzeChordsOffThread(ds, sr, chordModel ? { ...opts, chordModel } : opts)) || {};
          if (!live()) return;                            // another recording was opened meanwhile
          setRaw(autoPickRef.current ? autoResolveChords(r.events || []) : (r.events || []));
          // does this sound like a drum recording? (suggests 🥁 Drums — the chord decoder names drums' pitch as chords)
          const mono = ref.current.mono;
          if (mono) drumLikenessOffThread(mono, sr).then((d) => setDrumLike(d ? d.percussive : null)).catch(() => {});
          setTracked(r.beats && r.beats.length ? r.beats : null);
          setBeatInfo(r.bpm || r.tuning != null ? { bpm: r.bpm || 0, method: r.method, tuning: r.tuning, key: r.key, evidence: r.evidence, adapted: r.adapted, fullRecord: r.fullRecord && !r.link, usedModel: !!chordModel } : null);
          // cache the beat grid: the structure pass reuses it instead of tracking twice
          ref.current.beats = r.beats && r.beats.length ? r.beats : null;
          ref.current.beatBpm = r.bpm || 0;
        }
      } catch (_) { if (!live()) return; setChordProg(null); setErr("Analysis failed on this file."); }
      if (live()) setBusy(false);
    }, 30);
  };

  const loadSeq = useRef(0); // m7: each new file/capture supersedes any decode still in flight
  /* A slow reader (Voices, Guitar → Tab) belongs to the recording it was started on: live() turns false once another one is
   * opened, live.do(f) is f until then. Without it the old song's tab landed on the new one. */
  const whileLoaded = () => { const seq = loadSeq.current, live = () => seq === loadSeq.current; live.do = (f) => (...a) => { if (live()) f(...a); }; return live; };
  const resetFor = (label) => { ++loadSeq.current; cancelCleanUp(); setCleanUp(null); setHasBefore(false); setHeard("clean"); setErr(""); setName(label); setLinkRes(null); setSongKey(""); readRef.current = { ...readRef.current, songKey: "" }; setBusy(true); setRaw([]); setTracked(null); bg.reset(); setOverrides({}); setAb(null); setMlNotes(null); setGtrNotes(null); setGtrProg(null); setMlProg(null); setJobStall(0); setDrumRes(null); setDrumLike(null); setVoiceIdx(0); setSections([]); ref.current.mlRaw = null; stopPlay(); };
  const onFile = async (e) => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    resetFor(f.name);
    const seq = loadSeq.current;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { setErr("Web Audio isn't available in this browser."); setBusy(false); return; }
      const ab = await f.arrayBuffer();
      const kept = new Uint8Array(ab.slice(0));                        // decodeAudioData may detach `ab`
      const audioBuf = await decodeAudioBytes(ab);
      if (seq !== loadSeq.current) return;                             // a later file was picked meanwhile
      if (onLoaded) { try { onLoaded(f, kept, audioBuf.duration); } catch (_) {} }
      // a file named like a drum stem ("Song - Drums.mp3", Demucs' "drums.wav") opens in 🥁 Drums
      const asDrums = stemRoleFromName(f.name) === "drums";
      if (asDrums) setKind("drums");
      await loadBuffer(audioBuf, asDrums ? "drums" : null, seq, f);
    } catch (_) { if (seq === loadSeq.current) { setErr("Couldn't decode audio from that file — try an audio file, or a video that has an audio track."); setBusy(false); } }
  };
  // a library project (WO-6) handed in: the same path as a picked file
  useEffect(() => { if (incoming && incoming.bytes && typeof File !== "undefined") onFile({ target: { files: [new File([incoming.bytes], incoming.name || "audio")] } }); }, [incoming && incoming.n]); // eslint-disable-line
  /* Live capture → the SAME pipeline as an uploaded file (see LiveCapture). */
  const onCaptured = async (audioBuf, label) => {
    resetFor(label);
    const seq = loadSeq.current;
    try { await loadBuffer(audioBuf, null, seq); } catch (_) { if (seq === loadSeq.current) { setErr("Couldn't analyse that recording."); setBusy(false); } }
  };
  const loadBuffer = async (audioBuf, kOverride, seq, file) => {
    if (!(await installBuffer(audioBuf, seq, { file: file || null }))) return;
    prepare(isolate, kOverride || kind);
  };
  /* Make `audioBuf` the recording everything reads and plays → true, or false when a newer load took over meanwhile. */
  const installBuffer = async (audioBuf, seq, extra) => {
    const chs = audioBuf.numberOfChannels;
    const factor = Math.max(1, Math.floor(audioBuf.sampleRate / TARGET));
    const sr = audioBuf.sampleRate / factor;
    // Downsample each channel to ~16k (plenty for chroma) so the STFT isolation + the
    // analysis both stay light. Keep L/R so we can center-extract on demand. A real
    // anti-aliasing low-pass (resampleTo), not a box average — see resampleOffThread.
    const l = audioBuf.getChannelData(0);
    const L16 = await resampleOffThread(l, audioBuf.sampleRate, sr);
    const R16 = chs >= 2 ? await resampleOffThread(audioBuf.getChannelData(1), audioBuf.sampleRate, sr) : L16;
    if (seq != null && seq !== loadSeq.current) return false;
    const mono = new Float32Array(L16.length);
    for (let i = 0; i < L16.length; i++) mono[i] = (L16[i] + R16[i]) / 2;
    stopPlay();
    ref.current = { audioBuf, L16, R16, mono, cur: mono, sr, stereo: chs >= 2, ...extra };
    setDur(audioBuf.duration);
    setPeaks(waveformPeaks(mono, 200));
    return true;
  };

  /* ---- CLEAN UP (hum, steady noise, clipped peaks, channel faults) ----
   * After a recording was read, a quick look at its 16 kHz copy; only faults that cost reading accuracy are offered. */
  const cleanApi = () => (typeof window !== "undefined" && window.TTP_CLEAN) || null;
  const cancelCleanUp = () => { try { const a = cleanApi(); if (a) a.cancel(); } catch (_) {} };
  useEffect(() => () => cancelCleanUp(), []);
  useEffect(() => {
    const s = ref.current, a = cleanApi();
    if (busy || !a || !s.audioBuf || !s.cur || kind === "drums" || cleanSeen.current === s.audioBuf) return;
    const buf = s.audioBuf; cleanSeen.current = buf;
    a.check(s.stereo ? [s.L16, s.R16] : [s.L16], s.sr)
      .then((r) => { if (ref.current.audioBuf === buf && r.offer) setCleanUp((c) => c || { at: "offer", faults: r.faults.filter((f) => f.reading) }); })
      .catch(() => { /* a check is a convenience: no offer */ });
  }, [busy, kind]);
  /* The recording changed under the chart: read it again, or — with chord edits on the chart — ask first (holdRead). Through
   * a ref: a cleanup finishes many renders after the tap, and must see the settings and edits as they are then. */
  const rereadRef = useRef(null);
  rereadRef.current = (label) => {
    if (chordEdits) { setCleanUp((c) => (c && c.at === "done" ? { ...c, unread: true } : c)); setCur(isolate, kind).then(() => setBusy(false)); }
    holdRead(label, () => { setOverrides({}); prepare(isolate, kind); });
  };
  const runCleanUp = async () => {
    const s = ref.current, a = cleanApi(); if (!s.audioBuf) return;
    if (!a) { setErr("Clean up isn't loaded yet — try again in a moment."); return; }
    const seq = loadSeq.current, buf = s.audioBuf, chs = buf.numberOfChannels;
    setErr(""); setCleanStall(0); setBusy(true); setCleanUp({ at: "work", p: 0 });
    let read = null;
    try {
      _releaseEngineWorker();                          // its heap isn't held while the cleanup runs
      const r = await a.clean(Array.from({ length: chs }, (_, c) => buf.getChannelData(c)), buf.sampleRate, { onProgress: (p) => { if (seq === loadSeq.current) setCleanUp((c) => (c && c.at === "work" ? { at: "work", p } : c)); }, onStall: setCleanStall });
      if (seq !== loadSeq.current) return;
      if (!r.changed) setCleanUp({ at: "clean" });
      else {
        const out = new AudioBuffer({ length: buf.length, numberOfChannels: chs, sampleRate: buf.sampleRate });
        for (let i = 0; i < chs; i++) { out.copyToChannel(r.channels[i], i); r.channels[i] = null; }   // let each go as it is copied: 20 MB a minute of stereo
        cleanSeen.current = out;
        if (!(await installBuffer(out, seq, { file: s.file, before: buf, beats: s.beats, beatBpm: s.beatBpm, mlRaw: s.mlRaw }))) return;
        setHasBefore(true); setHeard("clean"); setAb(null);
        setCleanUp({ at: "done", done: r.done, later: !!(gtrNotes || mlNotes) });
        read = "The recording was cleaned up";
      }
    } catch (e) {
      if (seq !== loadSeq.current) return;
      setCleanUp(null); if (!isCancelled(e)) setErr("Cleaning up failed: " + ((e && e.message) || e) + ". The recording is unchanged.");
    }
    setCleanStall(0); setBusy(false);
    if (read) rereadRef.current(read);
  };
  const undoCleanUp = async () => {
    const s = ref.current, seq = loadSeq.current; setErr(""); setBusy(true);
    try {
      const orig = s.before || (s.file ? await decodeAudioBytes(await s.file.arrayBuffer()) : null);
      if (seq !== loadSeq.current) return;
      if (!orig) throw new Error("the original is no longer here");
      cleanSeen.current = orig;                        // undone on purpose: don't offer it again
      if (!(await installBuffer(orig, seq, { file: s.file, beats: s.beats, beatBpm: s.beatBpm, mlRaw: s.mlRaw }))) return;
      setHasBefore(false); setHeard("clean"); setAb(null); setCleanUp(null); setBusy(false);
      rereadRef.current("The original recording is back");
    } catch (e) { if (seq === loadSeq.current) { setBusy(false); setErr("Couldn't bring the original back: " + ((e && e.message) || e) + ". Open the file again."); } }
  };
  /* what a split reads; on a phone the kept original makes room for it (it can be decoded again from the file) */
  const sourceForSplit = () => {
    const s = ref.current;
    if (s.before && s.file && typeof window !== "undefined" && window.TTP_STEM_COMPACT_DEFAULT) { if (heard === "orig") stopPlay(); s.before = null; setHasBefore(false); setHeard("clean"); }
    return s.audioBuf || null;
  };
  const saveCleaned = () => {
    const b = ref.current.audioBuf; if (!b) return;
    try {
      const url = URL.createObjectURL(new Blob([encodeWav16(Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c)), b.sampleRate)], { type: "audio/wav" })), el = document.createElement("a");
      el.href = url; el.download = `${(name || "recording").replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_")}-cleaned.wav`;
      document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e) { setErr("Saving failed: " + ((e && e.message) || e)); }
  };

  // Build the analysis buffer (center-extracted vocals when isolate is on + the file is
  // stereo, else the plain mono downmix), cache it, then run the recogniser on it.
  const setCur = async (iso, k) => {
    const s = ref.current; if (!s.mono) return;
    if (iso && s.stereo && k !== "drums") {
      setBusy(true); setErr("");
      try { s.cur = await extractCenterOffThread(s.L16, s.R16, s.sr, { minFreq: 100 }); }
      catch (_) { s.cur = s.mono; }
    } else s.cur = s.mono;
  };
  const prepare = async (iso, k) => {
    const s = ref.current; if (!s.mono) return;
    await setCur(iso, k);
    if (ref.current === s) run(s.cur, s.sr, k);     // (a newer recording is read by its own load)
  };
  /* 📎 Link / unlink a score. Choosing one before the recording is fine — the analysis picks it up. */
  const relink = () => { const s = ref.current; setOverrides({}); if (s.cur && kind === "chords") run(s.cur, s.sr, kind); };
  const linkBytes = async (fname, bytes, from = "") => {   // from = the open file it is, so its song goes along; a score picked here has none
    setErr("");
    try {
      const parsed = await scorePartsFromBytes(bytes, fname, useSharp);
      if (!parsed.parts.length) { setErr("That score has no parts with notes to link."); return; }
      guardRead("Linking this score", () => {
        linkRef.current = { ...linkRef.current, file: { name: fname, from, ...parsed }, force: false };
        setLinkFile({ name: fname, from, ...parsed }); setLinkRes(null);
        relink();
      });
    } catch (e) { setErr("Couldn't read that score: " + (e && e.message ? e.message : "unknown")); }
  };
  const onLinkPick = async (e) => { const f = e.target.files && e.target.files[0]; if (!f) return; e.target.value = ""; await linkBytes(f.name, new Uint8Array(await f.arrayBuffer())); };
  const useOpenScore = () => { if (scoreFile && scoreFile.bytes) linkBytes(scoreFile.name, scoreFile.bytes, scoreFile.name); };
  /* A scanned lead sheet (Scan panel): a CHORD CHART — chord names in their bars, each voiced, no melody
   * or rhythm. It links like a one-part score (the link aligns on its harmony; with "Score" the page's
   * chords win); its ♩ only when the page printed one. docs/SCORE-AUDIO-LINK.md "Linking a scanned chart". */
  const useScanChart = () => {
    const c = scanChart;
    if (!c || !c.score || !c.score.bars) return;
    const sc = c.score;
    const file = { name: c.name, from: c.from, chart: true, tempo: c.tempo || null, title: c.name, bars: sc.bars.length,
      parts: [{ score: { source: sc.source, timeSig: sc.timeSig, tempo: sc.tempo, bars: sc.bars }, name: "Chord chart" }] };
    setErr("");
    guardRead("Linking this chart", () => {
      linkRef.current = { ...linkRef.current, file, force: false, offset: 0 };
      setLinkFile(file); setLinkRes(null); setSheetOffset(0); followRef.current = chartFollow + "|0";
      relink();
    });
  };
  const unlinkScore = () => guardRead("Unlinking the score", () => { linkRef.current = { ...linkRef.current, file: null, force: false }; setLinkFile(null); setLinkRes(null); relink(); });
  const forceLink = () => guardRead("Linking anyway", () => { linkRef.current = { ...linkRef.current, force: true }; relink(); });
  const followRef = useRef(linkFollow + "|" + sheetOffset);
  useEffect(() => { const v = linkFollow + "|" + sheetOffset; if (followRef.current !== v) { followRef.current = v; if (linkFile) holdRead("The score weight changed", relink); } }, [linkFollow, sheetOffset]); // eslint-disable-line
  // "🎧 Link a recording →" in the score panel: link the open score as soon as this panel opens
  useEffect(() => { if (linkAsk && linkAsk !== _linkAskSeen && scoreFile) { _linkAskSeen = linkAsk; useOpenScore(); } }, [linkAsk]); // eslint-disable-line
  // "🎧 Link a recording →" in the Scan panel: link the scanned chart as soon as this panel opens
  useEffect(() => { if (scanLinkAsk && scanLinkAsk !== _scanLinkAskSeen && scanChart) { _scanLinkAskSeen = scanLinkAsk; useScanChart(); } }, [scanLinkAsk]); // eslint-disable-line
  const switchKind = (k) => guardRead(k === "drums" ? "Reading it as drums" : k === "notes" ? "Switching to notes" : "Switching to chords",
    () => { setKind(k); setOverrides({}); const s = ref.current; if (s.cur) run(s.cur, s.sr, k); });
  // Review: batch-commit choices on the SOURCE events (pure engine commitChordChoices), so
  // the chart re-quantises and every export carries them. ⚡ Auto resolves every uncertain
  // chord with the decoder's best match (autoResolveChords); off puts them back in review.
  const corrCtx = () => ({ song: name || null, source: linkRes && linkRes.link && linkRes.link.ok ? "linked" : "audio", vocabulary: vocab });
  const commitChoices = (picks, opts = {}) => {
    corrLog(correctionsFromCommit(raw, picks, corrCtx()));
    setRaw((evs) => commitChordChoices(evs, picks));
    if (opts.noOffer) return;
    // the same call elsewhere (a repeat of the section, read the same wrong way) — one tap fixes them all
    const changed = picks.filter((pk) => raw[pk.index] && pk.symbol != null && pk.symbol !== raw[pk.index].symbol);
    const pairs = [...new Map(changed.map((pk) => [raw[pk.index].symbol + "→" + pk.symbol, { from: raw[pk.index].symbol, to: pk.symbol }])).values()];
    const done = picks.map((pk) => pk.index);
    const more = pairs.flatMap((pr) => sameCorrectionTargets(raw, pr.from, pr.to, done).map((index) => ({ index, symbol: pr.to })));
    /* Change all re-finds its targets in the events as they are WHEN tapped: a delete / merge / review
     * while the toast is up shifts indices, and a stale index could rewrite an unrelated chord. */
    if (more.length && pairs.length === 1) showToast({ text: `${pairs[0].from} → ${pairs[0].to} also fits ${more.length} other place${more.length === 1 ? "" : "s"} the reader called ${pairs[0].from}.`, action: { label: "Change all", fn: () => {
      const cur = rawRef.current, now = sameCorrectionTargets(cur, pairs[0].from, pairs[0].to).map((index) => ({ index, symbol: pairs[0].to }));
      if (!now.length) return;
      corrLog(correctionsFromCommit(cur, now, corrCtx()));
      setRaw((evs) => (evs === cur ? commitChordChoices(evs, now) : commitChordChoices(evs, sameCorrectionTargets(evs, pairs[0].from, pairs[0].to).map((index) => ({ index, symbol: pairs[0].to })))));
    } } });
  };
  const toggleAuto = () => setAutoPick((v) => {
    const n = !v; autoPickRef.current = n;
    try { localStorage.setItem("ttp:autoPick", n ? "1" : "0"); } catch (_) {}
    setRaw((evs) => (n ? autoResolveChords(evs) : reopenAutoChords(evs)));
    return n;
  });
  // Re-analyse when the chord vocabulary / 6/9 convention changes — `run` reads the fresh values.
  const vocabRef = useRef(vocab + "|" + sixNine);
  useEffect(() => { const k = vocab + "|" + sixNine; if (vocabRef.current !== k) { vocabRef.current = k; const s = ref.current; if (s.cur) holdRead("Chord names changed", () => { setOverrides({}); run(s.cur, s.sr, kind); }); } }, [vocab, sixNine]);
  // …or when the 🎯 chord model is switched on / off
  const modelSeen = useRef(chordML);
  useEffect(() => { if (modelSeen.current === chordML) return; modelSeen.current = chordML; const s = ref.current; if (s.cur && kind === "chords") holdRead("Chord model switched " + (chordML ? "on" : "off"), () => { setOverrides({}); run(s.cur, s.sr, kind); }); }, [chordML]);
  // …and when the song key, how it is used, or the chord-change length changes (a key choice
  // re-reads the chords IN that key — the chart, the review list and every export follow)
  const readSeen = useRef("");
  useEffect(() => {
    const k = songKey + "|" + keyUse + "|" + changes;
    if (!readSeen.current) { readSeen.current = k; return; }
    if (readSeen.current !== k) { readSeen.current = k; const s = ref.current; if (s.cur && kind === "chords") holdRead("Reading settings changed", () => { setOverrides({}); run(s.cur, s.sr, kind); }); }
  }, [songKey, keyUse, changes]);
  // Review list: delete chords (the one before rings on) / merge every chord shorter than a beat
  const removeChords = (idx) => { corrLog(correctionsFromRemoval(raw, idx, corrCtx())); setCuts((n) => n + ((idx && idx.length) || 1)); setRaw((evs) => removeChordEvents(evs, idx)); };
  const mergeShort = () => { setCuts((n) => n + 1); setRaw((evs) => mergeShortChords(evs, 60 / Math.max(30, bpm || 120) * 0.95)); };
  const toggleIsolate = () => guardRead(isolate ? "Turning vocal isolation off" : "Isolating the vocals", () => { const v = !isolate; setIsolate(v); setOverrides({}); prepare(v, kind); });
  /* Per-voice ML note transcription (basic-pitch). Pure-JS multi-F0 can't do dense vocal
   * harmony, so this runs a PLUGGABLE, hosted model — `window.TTP_NOTE_MODEL(pcm, sr)` →
   * { onsets, frames, frameRate, minMidi } — then the pure engine decoder turns it into a
   * chart. No model wired yet → a clear message (the model + iOS inference is the device-
   * only, must-be-hosted seam; the decode/score half is done + tested). */
  /* Note-detection sensitivity. basic-pitch's default thresholds are tuned for a
   * prominent LEAD; quiet backing harmonies fall under them, so a 3-part stem can
   * come back with the lower voices starved (measured on a real iso-vocal: 44/14/1
   * notes at 0.5/0.3 → 136/125/83 at 0.3/0.2). "Balanced" is the default for the
   * vocal-harmony use case; "Lead" is cleaner for a single line; "Full" digs
   * deepest (more notes, more spurious). */
  const SENS = {
    lead: { onsetThresh: 0.5, frameThresh: 0.3, label: "Lead" },
    balanced: { onsetThresh: 0.4, frameThresh: 0.25, label: "Balanced" },
    full: { onsetThresh: 0.3, frameThresh: 0.2, label: "Full harmony" },
  };
  /* Re-derive notes from the CACHED model output (no re-inference) at a given
   * sensitivity — cheap, so the sensitivity chips are instant after the first run. */
  const applySens = (sensKey) => {
    const s = ref.current; if (!s.mlRaw) return;
    const th = SENS[sensKey] || SENS.balanced;
    const notes = notesFromActivations(s.mlRaw.onsets, s.mlRaw.frames,
      { frameRate: s.mlRaw.frameRate, minMidi: s.mlRaw.minMidi, onsetThresh: th.onsetThresh, frameThresh: th.frameThresh });
    setMlNotes(notes);
    setVoiceIdx(0); setOverrides({});
    return notes;
  };
  const voices = async () => {
    const s = ref.current; if (!s.cur) { setErr("Upload audio first."); return; }
    const model = typeof window !== "undefined" ? window.TTP_NOTE_MODEL : null;
    if (typeof model !== "function") { setErr("Per-voice note transcription needs an ML note model (basic-pitch) — not configured on this build. See docs/ML-NOTES.md."); return; }
    const live = whileLoaded();
    setBusy(true); setErr(""); setMlNotes(null); setVoiceIdx(0); setMlProg(0); setJobStall(0);
    try {
      // Run the model ONCE and cache its raw onset/frame matrices, so changing
      // sensitivity (a post-model threshold) re-derives notes without re-inference.
      _releaseEngineWorker();                                  // the model runs in its own worker (CPU on iPhone/iPad)
      const out = await model(s.cur, s.sr, { onProgress: live.do(setMlProg), onStall: live.do(setJobStall) });
      if (!live()) return;
      if (!out || !out.frames || !out.onsets) throw new Error("model produced no output");
      s.mlRaw = out;
      const notes = applySens(sens);
      // Start the Split on the number of parts the stem actually has (≥ k notes
      // together for a meaningful share of the sung time) — the user can override.
      if (notes && notes.length) { const sug = suggestVoiceCount(notes); setVoiceCount(Math.max(1, Math.min(4, sug.count))); setLeadVoice(0); }
    }
    catch (e) { if (!live()) return; setErr(isCancelled(e) ? "Cancelled." : "Note transcription failed: " + (e && e.message ? e.message : "unknown")); }
    setMlProg(null); setJobStall(0); setBusy(false);
  };
  /* 🎸 Guitar → Tab: the guitar note CRNN (guitar-model.js → worker → engine.transcribeGuitar,
   * validated note-for-note against the Python reference), then fingerScore assigns every
   * note a string. The model + ONNX Runtime download on first use only (≈ 25 MB, cached). */
  const guitarTab = async () => {
    const s = ref.current; if (!s.cur) { setErr("Upload audio first."); return; }
    const model = typeof window !== "undefined" ? window.TTP_GUITAR_MODEL : null;
    if (typeof model !== "function") { setErr("Guitar → Tab needs the guitar note model (guitar-model.js) — not loaded on this build."); return; }
    const live = whileLoaded();
    setBusy(true); setErr(""); setGtrNotes(null); setGtrOnset(null); setGtrProg({ done: 0, total: 0 }); setJobStall(0);
    try {
      // resample in the engine worker (a whole song used to be resampled on the page), THEN end that
      // worker so its heap isn't held while the guitar model runs
      const pcm = s.sr === 16000 ? s.cur : await resampleOffThread(s.cur, s.sr, 16000);
      _releaseEngineWorker();
      const { notes, onset } = await model(pcm, { keepOnset: true, onProgress: live.do((done, total) => setGtrProg({ done, total })), onStall: live.do(setJobStall) });
      if (!live()) return;
      setGtrNotes(notes || []); setGtrOnset(onset || null);
      if (!notes || !notes.length) setErr("The guitar model found no notes in this audio.");
    } catch (e) { if (!live()) return; setErr(isCancelled(e) ? "Cancelled." : "Guitar transcription failed: " + (e && e.message ? e.message : "unknown")); }
    setGtrProg(null); setJobStall(0); setBusy(false);
  };
  /* Voice split — SATB heuristic (engine.tsx splitVoices) runs on the RAW ML notes,
   * so switching the voice count or the displayed voice is cheap: no re-inference,
   * no re-download. voiceCount === 1 shows the full polyphonic score (no split).
   * voiceCount > 1 filters notes by voice slot; polyNotesToScore builds ONE score
   * per voice, so all existing exporters (MIDI/MusicXML/ABC/CSMPN/…) apply to
   * exactly the displayed voice — download each voice separately if wanted. */
  const mlVoiced = useMemo(() => {
    if (!mlNotes || !mlNotes.length) return null;
    if (voiceCount <= 1) return null;                              // no split — fall back to mlScore
    return splitVoices(mlNotes, { voices: voiceCount });
  }, [mlNotes, voiceCount]);
  // the polyphonic ML score, on the shared beat grid (re-derived when the grid is corrected)
  const mlScore = useMemo(() => (mlNotes && mlNotes.length ? polyNotesToScore(mlNotes, noteGridOpts(bg, mlNotes, useSharp)) : null), [mlNotes, bg.grid, useSharp]);
  const mlDisplayScore = useMemo(() => {
    const base = !mlVoiced ? mlScore                               // 1-voice = original polyphonic score
      : (() => { const forVoice = mlVoiced.filter((n) => n.voice === voiceIdx); return forVoice.length ? polyNotesToScore(forVoice, noteGridOpts(bg, forVoice, useSharp)) : null; })();
    // same audio, same timeline → the detected structure applies to the ML score too
    return base && sections.length ? applySectionsToScore(base, sections, { beatsPerBar: bpb }) : base;
  }, [mlVoiced, voiceIdx, mlScore, bg.grid, useSharp, sections]);
  /* The vocal SCORE — every separated line as a labelled part (range-named S/A/T/B,
   * or lead + harmonies), with its voice type, clef and range. Derived from the raw
   * ML notes, so naming/key/rhythm changes are instant (no re-inference). Shared by
   * the voice picker labels, the range check and every vocal-score export. */
  const vocalParts = useMemo(() => {
    if (!mlNotes || !mlNotes.length) return [];
    // The vocal score is written at one ♩ (the grid's), with bar 1 where the chord chart's bar 1 is.
    const off = timelineSecondsAt(tl, 0);
    const shifted = off ? mlNotes.map((n) => ({ ...n, startSec: Math.max(0, n.startSec - off) })) : mlNotes;
    try { return splitVoicesToScores(shifted, { voices: voiceCount, naming: partNaming, leadVoice, bpm, beatsPerBar: bpb, beatType: bpb === 6 ? 8 : 4, useSharp }); }
    catch (e) { return []; }
  }, [mlNotes, voiceCount, partNaming, leadVoice, bpm, bpb, tl, useSharp]);
  const voiceSuggest = useMemo(() => (mlNotes && mlNotes.length ? suggestVoiceCount(mlNotes) : null), [mlNotes]);
  const autoVocalKey = useMemo(() => (mlNotes && mlNotes.length ? keyFromNotes(mlNotes) : null), [mlNotes]);
  const vocalKey = vsKey ? parseKeyName(vsKey) : autoVocalKey;
  const rangeReport = useMemo(() => vocalRangeReport(vocalParts, { key: vocalKey }), [vocalParts, vocalKey]);
  const voiceLabel = (v) => { const p = vocalParts.find((x) => x.voice === v); return p ? p.name : (v === 0 ? "1 (high)" : String(v + 1)); };
  /* Export ALL voices at once as ONE rehearsal score: a bracketed choral system
   * (lead/top part first), key-aware spelling, beat-aware note values, the detected
   * sections as rehearsal marks, 4 bars per system — plus learning-track MIDI (every
   * part, or the displayed part emphasised). All pure engine (scoreToMultipart* /
   * scoreToVocalMidi); this is only the download glue. */
  const exportVocalScore = (fmt) => {
    try {
      if (!vocalParts.length) { setErr("Run Voices (ML) first."); return; }
      const title = (name || "Vocals").replace(/\.[^.]+$/, "");
      const opts = { key: vocalKey, tempo: bpm, title, beatsPerBar: bpb, beatType: bpb === 6 ? 8 : 4,
        grid: vsGrid, legatoBeats: vsLegato ? 0.5 : 0, barsPerSystem: 4, sections };
      let data, mime, ext, suffix = "";
      if (fmt === "musicxml") { data = scoreToMultipartMusicXML(vocalParts, opts); mime = "application/vnd.recordare.musicxml+xml;charset=utf-8"; ext = "musicxml"; }
      else if (fmt === "abc") { data = scoreToMultipartABC(vocalParts, opts); mime = abcMimeFor(abcExt); ext = abcExt; }
      else if (fmt === "abc-copy") {
        navigator.clipboard.writeText(scoreToMultipartABC(vocalParts, opts)).then(() => { setAbcCopied(true); setTimeout(() => setAbcCopied(false), 1500); }).catch(() => setErr("Copy failed — use ABC instead."));
        return;
      }
      else {
        const emphIdx = fmt === "midi-part" ? vocalParts.findIndex((p) => p.voice === voiceIdx) : -1;
        data = scoreToVocalMidi(vocalParts, { ...opts, emphasize: emphIdx >= 0 ? emphIdx : null });
        mime = "audio/midi"; ext = "mid";
        suffix = emphIdx >= 0 ? "_" + vocalParts[emphIdx].name.replace(/[^\w]+/g, "_") + "_learning" : "_rehearsal";
      }
      const base = (name || "vocal_score").replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_").replace(/^_+|_+$/g, "") || "vocal_score";
      const blob = new Blob([data], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `${base}${suffix}.${ext}`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e) { setErr("Vocal score export failed: " + (e && e.message ? e.message : "unknown")); }
  };
  // A/B: does center-extraction actually clean up THIS file's harmony? Compare the
  // harmonic clarity of the raw downmix vs. the isolated center (the delta is the read).
  const runAB = async () => {
    const s = ref.current; if (!s.mono || !s.stereo) return;
    setAb("busy");
    try {
      const iso = await extractCenterOffThread(s.L16, s.R16, s.sr, { minFreq: 100 });
      const [mix, isoC] = await Promise.all([harmonicClarityOffThread(s.mono, s.sr), harmonicClarityOffThread(iso, s.sr)]);
      setAb({ mix, iso: isoC });
    } catch (_) { setAb(null); }
  };

  /* `offset` is what makes the section list a NAVIGATOR: tapping a section starts the
   * stem at that second, so checking "is this really where the chorus starts" is one
   * tap instead of scrubbing. A BufferSource can't seek, so a seek is a fresh source
   * started at the offset, with the clock rebased by it. */
  const play = (offset, version = "clean") => {
    const s = ref.current; if (!s.audioBuf) return;
    const buf = version === "orig" && s.before ? s.before : s.audioBuf;   // same length, sample-aligned
    setHeard(version);
    const seeking = typeof offset === "number";
    if (playing && !seeking) { stopPlay(); return; }
    if (playing) stopPlay();
    const at = Math.max(0, Math.min(buf.duration - 0.05, seeking ? offset : 0));
    try {
      const ctx = openPlaybackContext(); if (!ctx) return;
      const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination);
      src.onended = () => { if (ref.current.src === src) stopPlay(); };
      src.start(0, at); s.ctx = ctx; s.src = src; s.startedAt = ctx.currentTime - at; setPlaying(true); setPos(at);
      const loop = () => { const t = ctx.currentTime - s.startedAt; setPos(t); if (t <= buf.duration) s.raf = requestAnimationFrame(loop); };
      s.raf = requestAnimationFrame(loop);
    } catch (_) { setErr("Playback failed."); stopPlay(); }
  };

  /* Compare: ▶ Cleaned / ▶ Original from the same spot; tapping the one that plays stops it. */
  const hearVersion = (v) => { if (playing && heard === v) { stopPlay(); return; } play(pos < dur - 0.5 ? pos : 0, v); };

  /* ---- SONG STRUCTURE (sections) ------------------------------------------
   * Detected from the audio (engine `detectSections`: beat-sync chroma + timbre →
   * self-similarity → Foote novelty → repetition clustering → pop-template naming),
   * then EDITABLE here. Structure is subjective and the naming is a heuristic, so the
   * detection is a first draft: every row can be renamed, split, merged or deleted,
   * and rows can be added from scratch (which is also how you enter a structure you
   * looked up somewhere else). The list feeds `applySectionsToScore`, so the labels
   * ride into CSMPN (`- Chorus`), ChordSlashML (`[Chorus]`), MusicXML rehearsal marks
   * and the Chord Sheet Maker Pro handoff with no extra plumbing. */
  const barOf = (sec) => timelineBarAt(tl, sec, bpb);
  /* Timed lyrics for the section detector (engine sectionsWithLyrics: repeated words = chorus, new words over
   * the same music = verse, no singing = intro / instrumental / outro). From the linked score's lyrics, else
   * the lyric sheet aligned in this chart's Lyrics view (LyricsSheetView stores it under the chart title). A
   * sheet spread over the bars without a recording (source "grid") has no timing evidence — not used. */
  const secLyrics = () => {
    if (linkLyrics && linkLyrics.map && linkLyrics.map.lines.length >= 4) return { map: linkLyrics.map, from: "the linked score" };
    try {
      const m = JSON.parse(localStorage.getItem(_lyrKey(name || "Audio stem", "lyricmap")) || "null");
      if (m && Array.isArray(m.lines) && m.lines.length >= 4 && m.source !== "grid") return { map: m, from: "your lyric sheet" };
    } catch (_) { /* storage is a convenience */ }
    return null;
  };
  const detectStructure = async () => {
    const s = ref.current; if (!s.cur) { setErr("Upload audio first."); return; }
    setSecBusy(true); setErr("");
    try {
      const preset = SECTION_SENSITIVITY[secSens] || SECTION_SENSITIVITY.balanced;
      const lyr = useLyr ? secLyrics() : null;
      const opts = { ...preset, ...(s.beats ? { beats: s.beats, bpm: s.beatBpm } : {}), ...(lyr ? { lyrics: lyr.map } : {}) };
      const r = await detectSectionsOffThread(s.cur, s.sr, opts);
      const list = (r && r.sections) || [];
      if (!list.length) setErr("Couldn't find section boundaries in this audio — add them by hand at the playhead.");
      setSecLyrInfo(lyr && r && r.lyrics ? { lines: r.lyrics.lines, from: lyr.from, labelled: !!r.lyrics.labelled } : null);
      setSections(list.map((x) => ({ label: x.label, letter: x.letter, startSec: x.startSec, endSec: x.endSec, confidence: x.confidence })));
    } catch (_) { setErr("Section detection failed on this file."); }
    setSecBusy(false);
  };
  /* All edits go through one normaliser: sort by time, make the boundaries contiguous
   * (a section ends where the next begins) and clamp to the clip. That way no edit can
   * leave a gap or an overlap, and the bar mapping stays sane. */
  const setSecs = (list) => {
    const end = dur || (list.length ? list[list.length - 1].endSec : 0);
    const sorted = list.filter(Boolean).map((s) => ({ ...s, startSec: Math.max(0, Math.min(end, s.startSec)) })).sort((a, b) => a.startSec - b.startSec);
    sorted.forEach((s, i) => { s.endSec = i + 1 < sorted.length ? sorted[i + 1].startSec : end; });
    setSections(sorted.filter((s) => s.endSec - s.startSec > 0.05));
  };
  const renameSection = (i, label) => setSections((ls) => ls.map((s, j) => (j === i ? { ...s, label } : s)));
  const removeSection = (i) => setSecs(sections.filter((_, j) => j !== i));      // merges into the one above
  const nudgeSection = (i, bars) => { if (i === 0) return; setSecs(sections.map((s, j) => (j === i ? { ...s, startSec: timelineNudge(tl, s.startSec, bars * bpb) } : s))); };
  const addSectionAt = (t) => {
    const at = Math.max(0, Math.min(dur - 0.1, t));
    if (sections.some((s) => Math.abs(s.startSec - at) < 0.25)) return;
    const base = sections.length ? sections : [{ label: "Intro", letter: "A", startSec: 0, endSec: dur }];
    setSecs([...base, { label: "Section", letter: "?", startSec: at, endSec: dur, manual: true }]);
  };
  const SECTION_NAMES = ["Intro", "Verse", "Pre-Chorus", "Chorus", "Bridge", "Instrumental", "Solo", "Breakdown", "Outro"];

  // chords → a real score (re-quantised live as bpm / time-sig change); notes → a timeline
  const linked = linkRes && linkRes.link && linkRes.link.ok && !linkRes.failed ? linkRes.link : null;
  /* 📄 the linked score's lyrics on the recording's clock (engine.linkedLyricMap): every syllable timed by the
   * link; a vocal line — the split vocal stem's notes, else Voices (ML) — moves each to its sung onset. */
  const linkLyrics = useMemo(() => {
    if (!linked || !linkFile || !linkFile.parts || !linkFile.parts.some((p) => p.score && p.score.lyrics)) return null;
    try {
      const vocalNotes = stemVocals && stemVocals.length ? stemVocals : mlNotes && mlNotes.length ? mlNotes : null;
      const map = linkedLyricMap(linked, linkFile.parts, vocalNotes ? { vocalNotes } : {});
      return map && map.lines.length ? { map, label: "Lyrics from the score", linked: true, tip: `the lyrics written in "${map.track}", every syllable on the recording's clock${vocalNotes ? " and moved to the sung onsets" : ""}` } : null;
    } catch (_) { return null; }
  }, [linked, linkFile, stemVocals, mlNotes]);
  const audioScore = useMemo(() => {
    if (!(kind === "chords" && raw.length)) return null;
    if (linked) {
      // 📎 linked: the SCORE's bars (sections, meter, repeats as played) on the recording's clock
      const sc = linkedChartScore(linked, raw, { useSharp });
      // detected sections land on seconds; each one that falls on a bar only HOLDING the chord before moves to the
      // nearest bar where the harmony changes (≤ 2 bars), so Chord Sheet Maker Pro's sections start with their chords
      if (sc) return sections.length && !sc.bars.some((b) => b.section) ? snapSectionsToChanges(applySectionsToScore(sc, sections, { beatsPerBar: sc.timeSig[0] })) : sc;
    }
    // chord events sit on the decoder's (half-)beat grid → quantise to half beats on the timeline
    const sc = audioEventsToScore(raw, { timeline: tl, beatsPerBar: bpb, quantize: { step: 0.5 }, useSharp });
    return sections.length ? snapSectionsToChanges(applySectionsToScore(sc, sections, { beatsPerBar: bpb })) : sc;
  }, [kind, raw, bg.grid, useSharp, sections, linked]);
  const noteEvents = kind === "notes" ? raw.map((e) => ({ label: e.note, midi: e.midi, startSec: e.startSec, durSec: e.durSec })) : [];
  const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  const activeIdx = noteEvents.findIndex((e) => pos >= e.startSec && pos < e.startSec + e.durSec);
  const reading = busy || ab === "busy" || secBusy || !!bg.prog;   // anything that is reading the loaded recording right now
  const hasFile = !!name;   // UX review #8: reading settings appear once there is a recording to read

  return (
    <section className="panel-rise" style={{ position: "relative", background: C.panel, border: `1px solid ${C.border}`, borderRadius: 16, padding: 18 }}>
      <SectionLabel C={C}>AUDIO TO CHART (experimental)</SectionLabel>
      {/* UX review #8: one line of purpose, then the ways to bring a recording in; the rest folds away, and the reading
          settings appear once there is a file to read */}
      <div data-purpose style={{ fontSize: 13, color: C.dim, marginBottom: 10 }}>Chords, notes, drums, tab or stems from a recording — best on one isolated instrument.</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 14 }}>
        <label style={{ ...toggle(C), flex: "none", padding: "8px 16px", cursor: "pointer", borderColor: C.amber, color: C.amber }}>
          <Ico n="upload" /> Upload audio / video
          {/* NO accept filter on purpose: iOS maps accept→UTIs and GREYS OUT valid
              audio files (MP3/M4A/WAV), leaving only video selectable. decodeAudioData
              validates the file instead — same lesson as the Guitar Pro upload. */}
          <input type="file" onChange={onFile} style={{ display: "none" }} />
        </label>
        <LiveCapture C={C} onCaptured={onCaptured} disabled={busy} />
        <span style={{ display: "inline-flex", gap: 4 }}>
          {[["chords", "Chords (guitar/piano)"], ["notes", "Notes (bass/lead)"], ["drums", "Drums"]].map(([k, lbl]) => (
            <button key={k} onClick={() => switchKind(k)} disabled={busy} style={{ ...chip(C), padding: "5px 10px", borderColor: kind === k ? C.amber : C.border, color: kind === k ? C.amber : C.dim }}>{lbl}</button>
          ))}
        </span>
        {hasFile && kind !== "drums" && <button onClick={toggleIsolate} disabled={busy} title="isolate the center channel (where vocals usually sit) before analysing — for scoring sung harmony from a full mix"
          style={{ ...chip(C), padding: "5px 10px", borderColor: isolate ? C.green : C.border, color: isolate ? C.green : C.dim }}>{isolate ? <><Ico n="mic" />{" Vocals isolated ✓"}</> : <><Ico n="mic" />{" Isolate vocals"}</>}</button>}
        {hasFile && kind === "chords" && <ChordVocabPicker C={C} value={vocab} onChange={(v) => setVocab(v)} sixNine={sixNine} onSixNine={(v) => setSixNine(v)} disabled={busy} />}
        {hasFile && kind === "chords" && <ChordModelToggle C={C} on={chordML} onToggle={() => setChordML(!chordML)} disabled={busy} />}
        {pendingRead && (
          <div role="alert" data-pending-read style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", margin: "8px 0 12px", padding: "8px 12px", background: C.panel, border: `1px solid ${C.amber}`, borderRadius: 12, fontSize: 12, color: C.dim }}>
            <span>{pendingRead.label}: reading the recording again replaces the chart and removes your {chordEdits} chord edit{chordEdits === 1 ? "" : "s"}.{pendingRead.stale ? " Until then the chart shows the previous reading." : ""}</span>
            <span style={{ display: "flex", gap: 6 }}>
              <button onClick={() => { const g = pendingRead.go; setPendingRead(null); g(); }} style={{ ...toggle(C), padding: "4px 12px", flex: "none" }}>Read again</button>
              <button onClick={() => setPendingRead(null)} style={{ ...toggle(C), padding: "4px 12px", flex: "none", ...activeToggle(C) }}>Keep my edits</button>
            </span>
          </div>
        )}
        {hasFile && kind === "chords" && <ChordReadingControls C={C} songKey={songKey} onSongKey={setSongKey} detectedKey={beatInfo && !songKey ? beatInfo.key : null} keyUse={keyUse} onKeyUse={setKeyUse} changes={changes} onChanges={setChanges} disabled={busy} useSharp={useSharp} />}
        {hasFile && kind === "chords" && <button onClick={voices} disabled={busy} title="per-VOICE note transcription (the actual sung notes, not just a chord) via a pluggable ML model — for dense vocal harmony"
          style={{ ...chip(C), padding: "5px 10px", borderColor: mlScore ? C.green : C.border, color: mlScore ? C.green : C.dim }}><Ico n="chart" /> Voices (ML)</button>}
        {hasFile && kind !== "drums" && <button onClick={guitarTab} disabled={busy} title="guitar (or any plucked-string) stem → every note + the string it's on, as an editable tab chart (ML note model ≈ 25 MB, downloaded once; runs on this device)"
          style={{ ...chip(C), padding: "5px 10px", borderColor: gtrNotes && gtrNotes.length ? C.green : C.border, color: gtrNotes && gtrNotes.length ? C.green : C.dim }}><Ico n="guitar" /> Guitar → Tab (ML)</button>}
        {ref.current.stereo && kind !== "drums" && <button onClick={runAB} disabled={busy || ab === "busy"} title="does isolating the center actually clean up THIS file's harmony? compares chroma clarity of the mix vs. the isolated center"
          style={{ ...chip(C), padding: "5px 10px", borderColor: C.border, color: C.dim }}>{ab === "busy" ? "measuring…" : <><Ico n="balance" />{" A/B clarity"}</>}</button>}
        {hasFile && !(cleanUp && cleanUp.at !== "offer") && <button onClick={runCleanUp} disabled={reading} title="remove mains hum, strong steady noise, clipped peaks and channel faults, then read the recording again — tone and level stay as they are, and you can compare and undo"
          style={{ ...chip(C), padding: "5px 10px", borderColor: C.border, color: C.dim }}>Clean up</button>}
        {name && <span style={{ fontSize: TYPE.xs, color: C.dim, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 180 }}>{name}{dur ? ` · ${fmt(dur)}` : ""}</span>}
      </div>

      <HowItWorks C={C} folded>
        Upload a <b>clean, isolated instrument stem</b> (one guitar / piano / bass) — an <b>audio file</b> (MP3/M4A/WAV) <b>or a video</b> (MP4/MOV; the audio track is extracted). Decoded + analysed entirely on your device; nothing is uploaded. <b>Clean up</b> removes mains hum, strong steady noise and clipped peaks first (offered by itself when hum is loud enough to spoil the reading). Chordal stems → a chord chart (export / send to Pro); a single-note stem (bass/lead) → notes; a <b>drum</b> recording → <b><Ico n="drums" /> Drums</b> (a groove chart + drum MIDI / notation — no chords). For a <b>full stereo mix</b>, tap <b><Ico n="mic" /> Isolate vocals</b> to center-extract the vocal (where lead + backing harmony usually sit) before charting — the zero-download karaoke trick.
        <br />No file? <b><Ico n="screen" /> Capture a tab</b> records a song playing in another browser tab (desktop Chrome/Edge — tick “Share tab audio”), or <b><Ico n="mic" /> Record</b> from the mic. Have a <b>full mix</b>? <b><Ico n="split" /> Split this mix into stems</b> below charts every instrument.
        <br /><span style={{ color: C.dim }}>Already have real stems? A <b>ListenHub / Mureka</b> <code>listenhub music stem --audio song.mp3</code> split (per-instrument stems) drops straight in here — that separated stem is the cleanest possible input. <b><Ico n="balance" /> A/B clarity</b> tells you whether the separation actually helped before you commit to charting it.</span>
      </HowItWorks>
      {busy && !(cleanUp && cleanUp.at === "work") && <div style={{ fontSize: 13, color: C.amber, marginBottom: 12 }}>{kind === "drums" ? <><Ico n="wait" />{` Reading the drums…${drumProg && drumProg.total ? ` ${Math.round((100 * drumProg.done) / drumProg.total)}%` : ""}`}</> : gtrProg ? <><Ico n="wait" />{` Transcribing guitar… ${gtrProg.total ? `${gtrProg.done}/${gtrProg.total} × 10 s` : "loading the model"}`}</> : mlProg != null ? <><Ico n="wait" />{` Reading the notes… ${mlProg > 0 ? `${Math.round(100 * mlProg)}%` : "loading the model"}`}</> : chordProg ? <><Ico n="wait" />{` Listening with the chord model… ${chordProg.total ? `${Math.round((100 * chordProg.done) / chordProg.total)}%` : "loading"}`}</> : <><Ico n="wait" />{" Analyzing… (FFT over the whole stem)"}</>}{kind === "drums" && drumML ? <JobCancel C={C} model={window.TTP_DRUM_MODEL} stall={jobStall} label="the drum model" /> : gtrProg ? <JobCancel C={C} model={window.TTP_GUITAR_MODEL} stall={jobStall} label="the guitar model" /> : mlProg != null ? <JobCancel C={C} model={window.TTP_NOTE_MODEL} stall={jobStall} label="the note model" /> : chordProg ? <JobCancel C={C} model={window.TTP_CHORD_MODEL} stall={jobStall} label="the chord model" verb="Skip" /> : null}</div>}
      {chordNote && kind === "chords" && !busy && <div role="status" style={{ fontSize: 12, color: C.dim, marginBottom: 12 }}>{chordNote}</div>}
      {err && <div style={{ fontSize: 12, color: C.red, marginBottom: 12 }}>{err}</div>}

      <CleanUpCard C={C} state={cleanUp} stall={cleanStall} busy={reading} playing={playing} heard={heard} canCompare={hasBefore}
        onClean={runCleanUp} onCancel={cancelCleanUp} onDismiss={() => setCleanUp(null)} onHear={hearVersion} onUndo={undoCleanUp} onSave={saveCleaned} />

      {/* 🥁 the recording sounds like drums: offer the drum reader (the chord decoder names drums' pitch as chords) */}
      {kind === "chords" && !busy && drumLike != null && drumLike >= 0.6 && (
        <div style={{ fontSize: 12, color: C.text, marginBottom: 12, padding: "8px 12px", background: C.raised, border: `1px solid ${C.amber}`, borderRadius: 12, lineHeight: 1.6 }}>
          <Ico n="drums" /> <b>This sounds like a drum recording</b> ({Math.round(100 * drumLike)} % of its energy is percussive). Chords read from drums are just the drums' pitch, not harmony.{" "}
          <button onClick={() => switchKind("drums")} style={{ ...chip(C), padding: "3px 10px", borderColor: C.amber, color: C.amber }}><Ico n="drums" /> Read it as drums</button>
        </div>
      )}

      {/* 📎 SCORE LINK — notation + recording read together (the bridge to the MusicXML / GP / Power Tab paths) */}
      {kind === "chords" && (
        <ScoreLinkPanel C={C} file={linkFile} res={linkRes} busy={busy} follow={linkFollow} onFollow={setLinkFollow} sheetOffset={sheetOffset} onSheetOffset={setSheetOffset}
          onPick={onLinkPick} openName={scoreFile ? scoreFile.name : ""} onUseOpen={useOpenScore} scanName={scanChart ? scanChart.name : ""} onUseScan={useScanChart} onUnlink={unlinkScore} onForce={forceLink} fmt={fmt} hasAudio={!!ref.current.cur} />
      )}

      {/* A/B clarity readout: is center-extraction worth it on THIS file? */}
      {ab && ab !== "busy" && (() => {
        const helps = ab.iso - ab.mix > 0.02;
        const pct = ab.mix > 0 ? Math.round(((ab.iso - ab.mix) / ab.mix) * 100) : 0;
        return (
          <div style={{ fontSize: 12, color: C.dim, marginBottom: 12, padding: "8px 12px", background: C.raised, border: `1px solid ${helps ? C.green : C.border}`, borderRadius: 12, lineHeight: 1.6 }}>
            <b style={{ color: C.text }}>Harmony clarity</b> — mix <b style={{ color: C.amber }}>{ab.mix.toFixed(3)}</b> · isolated <b style={{ color: helps ? C.green : C.amber }}>{ab.iso.toFixed(3)}</b> ({pct >= 0 ? "+" : ""}{pct}%).{" "}
            {helps
              ? <span style={{ color: C.green }}>Isolation cleans up the harmony here — worth using <Ico n="mic" />. (If it's still not clean enough, that's the case where a heavy ML separator might pay off.)</span>
              : <span>Isolation isn't improving clarity on this file — the vocal may not be centered, or it's already clean. A heavy ML separator likely wouldn't help either.</span>}
          </div>
        );
      })()}

      {/* TEMPO & BARS → the one beat grid every chart below is laid on (Muscriptor's timing panel) */}
      {!!ref.current.cur && (!!raw.length || !!mlNotes || !!gtrNotes || (kind === "drums" && !!drumRes)) && (
        <TempoBarsPanel C={C} bg={bg} pos={pos} canFindBars={!!ref.current.audioBuf}
          onFindBars={() => { const b = ref.current.audioBuf; if (b) bg.findBars(monoOf(b), b.sampleRate); }} />
      )}

      {/* 🥁 DRUMS → the drum reader's groove grid + MIDI / notation / tab (no chords are read in this mode) */}
      {kind === "drums" && drumRes && (
        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: TYPE.xs, letterSpacing: 2, color: C.dim, marginBottom: 6 }}>DRUMS · {drumRes.hits.length} hits{drumRes.flags.length ? ` · ${drumRes.flags.length} low-confidence stretch${drumRes.flags.length > 1 ? "es" : ""} left out` : ""}</div>
          <DrumChartView C={C} hits={drumRes.hits} model={drumRes.method === "oaf-drums"} timeline={tl} bpm={bpm} bpb={bpb} base={(name || "song").replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_") || "song"} note={drumRes.note}>
            <button onClick={() => { const v = !drumML; setDrumML(v); try { localStorage.setItem("ttp:drumModel", v ? "1" : "0"); } catch (_) {} runDrums(v); }} disabled={busy}
              title="read the drums with the drum model (Magenta Onsets & Frames drums, trained on real kits): kick · snare · toms · hi-hat · ride · crash with velocities — a 4.9 MB download the first time"
              style={{ ...chip(C), padding: "4px 12px", borderColor: drumML ? C.green : C.border, color: drumML ? C.green : C.dim }}>{drumML ? <><Ico n="drums" />{" drum model ✓"}</> : <><Ico n="drums" />{" drum model"}</>}</button>
          </DrumChartView>
        </div>
      )}

      {/* VOICES (ML) → per-voice note transcription. Voice count controls the SATB
          split; picker chooses which line is displayed + exported. Split is derived
          from the same raw notes, so switching is instant (no re-inference). */}
      {mlScore && (
        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: TYPE.xs, color: C.green, marginBottom: 6, lineHeight: 1.6 }}>
            <Ico n="chart" /> Per-voice note transcription (ML) — the actual sung notes, editable + exportable like any chart.
            {mlNotes && mlNotes.length > 0 && <> <span style={{ color: C.dim }}>Voices split by pitch register (highest = voice 1). Rare voice crossings show as swaps — use <Ico n="write" /> Edit to fix.</span></>}
          </div>
          {ref.current.mlRaw && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 8, fontSize: TYPE.xs }}>
              <span style={{ color: C.dim }} title="basic-pitch's default threshold is tuned for a prominent lead; quiet backing harmonies need a lower threshold. Re-derived instantly (no re-inference).">Sensitivity:</span>
              {["lead", "balanced", "full"].map((k) => (
                <button key={k} onClick={() => { setSens(k); applySens(k); }}
                  style={{ ...chip(C), padding: "3px 9px", borderColor: sens === k ? C.amber : C.border, color: sens === k ? C.amber : C.dim }}>
                  {SENS[k].label}
                </button>
              ))}
              <span style={{ color: C.dim, marginLeft: 4 }}>· {mlNotes ? mlNotes.length : 0} notes</span>
            </div>
          )}
          {mlNotes && mlNotes.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 8, fontSize: TYPE.xs }}>
              <span style={{ color: C.dim }}>Split:</span>
              {[1, 2, 3, 4].map((n) => (
                <button key={n} onClick={() => { setVoiceCount(n); setVoiceIdx(0); setOverrides({}); }}
                  style={{ ...chip(C), padding: "3px 9px", borderColor: voiceCount === n ? C.green : C.border, color: voiceCount === n ? C.green : C.dim }}>
                  {n === 1 ? "1 (all)" : `${n} voices`}
                </button>
              ))}
              {voiceCount > 1 && (
                <>
                  <span style={{ color: C.dim, marginLeft: 8 }}>Voice:</span>
                  {Array.from({ length: voiceCount }, (_, v) => (
                    <button key={v} onClick={() => { setVoiceIdx(v); setOverrides({}); }}
                      style={{ ...chip(C), padding: "3px 9px", borderColor: voiceIdx === v ? C.amber : C.border, color: voiceIdx === v ? C.amber : C.dim }}>
                      {voiceLabel(v)}
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
          {mlNotes && mlNotes.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 8, fontSize: TYPE.xs }}>
              <span style={{ color: C.dim }}>♩=<b style={{ color: C.amber }}>{bg.grid.follow ? "~" + Math.round(bpm) : +bpm.toFixed(1)}</b> · {bpb}/4 — set in <b>Tempo &amp; bars</b> above; the bars and note values of every chart from this recording follow it.</span>
            </div>
          )}
          {vocalParts.length > 0 && (
            <div style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: 10, marginBottom: 10, fontSize: TYPE.xs }}>
              <div style={{ color: C.cyan, marginBottom: 6 }}>
                <Ico n="page" /> Vocal score — {vocalParts.length} {vocalParts.length === 1 ? "staff" : "staves"}, every part on its own line for rehearsal
                {voiceSuggest && voiceSuggest.count !== voiceCount && <span style={{ color: C.amber }}> · this stem sings up to {voiceSuggest.count} parts together</span>}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 6 }}>
                <span style={{ color: C.dim }} title="Range: S/A/T/B from each line's tessitura (choir). Lead + harmonies: how bands name parts — the lead goes on the top staff.">Parts:</span>
                {[["range", "Range (S·A·T·B)"], ["harmony", "Lead + harmonies"], ["numbered", "Voice 1–N"]].map(([k, lbl]) => (
                  <button key={k} onClick={() => setPartNaming(k)}
                    style={{ ...chip(C), padding: "3px 9px", borderColor: partNaming === k ? C.amber : C.border, color: partNaming === k ? C.amber : C.dim }}>{lbl}</button>
                ))}
                {partNaming === "harmony" && voiceCount > 1 && (
                  <select value={leadVoice} onChange={(e) => setLeadVoice(+e.target.value)} title="which line carries the melody — it moves to the top staff"
                    style={{ ...chip(C), padding: "3px 8px", background: C.raised, cursor: "pointer" }}>
                    {Array.from({ length: voiceCount }, (_, v) => <option key={v} value={v}>Lead = line {v + 1}{v === 0 ? " (highest)" : v === voiceCount - 1 ? " (lowest)" : ""}</option>)}
                  </select>
                )}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 6 }}>
                <span style={{ color: C.dim }}>Key:</span>
                <select value={vsKey} onChange={(e) => setVsKey(e.target.value)} title="key signature + note spelling; auto = Krumhansl–Kessler on the sung notes"
                  style={{ ...chip(C), padding: "3px 8px", background: C.raised, cursor: "pointer" }}>
                  <option value="">auto{autoVocalKey ? ` (${keyName({ tonic: autoVocalKey.tonic, mode: "major" }, true)} ${autoVocalKey.mode})` : ""}</option>
                  <optgroup label="Major">{KEY_CHOICES.filter((k) => k.mode === "major").map((k) => <option key={"M" + k.name} value={k.name}>{k.name} major</option>)}</optgroup>
                  <optgroup label="Minor">{KEY_CHOICES.filter((k) => k.mode === "minor").map((k) => <option key={"m" + k.name} value={k.name}>{k.name.replace(/m$/, "")} minor</option>)}</optgroup>
                </select>
                <span style={{ color: C.dim, marginLeft: 6 }}>Rhythm:</span>
                {[[2, "1/8 (readable)"], [4, "1/16 (detailed)"]].map(([g, lbl]) => (
                  <button key={g} onClick={() => setVsGrid(g)}
                    style={{ ...chip(C), padding: "3px 9px", borderColor: vsGrid === g ? C.green : C.border, color: vsGrid === g ? C.green : C.dim }}>{lbl}</button>
                ))}
                <button onClick={() => setVsLegato((x) => !x)} title="hold each sung note through gaps shorter than half a beat (the model releases notes early)"
                  style={{ ...chip(C), padding: "3px 9px", borderColor: vsLegato ? C.green : C.border, color: vsLegato ? C.green : C.dim }}>{vsLegato ? "✓ " : ""}Legato</button>
              </div>
              <div style={{ margin: "6px 0", lineHeight: 1.7 }}>
                {rangeReport.filter((r) => !r.empty).map((r, i) => (
                  <div key={i}>
                    <span style={{ color: C.text }}>{r.name}</span>
                    <span style={{ color: C.dim }}> · {r.typeName} range · sings {r.lowName}–{r.highName} (mostly {r.tessitura[0]}–{r.tessitura[1]})</span>
                    {r.ok ? <span style={{ color: C.green }}> ✓ within {r.rangeName}</span>
                      : <span style={{ color: C.amber }}> <Ico n="warn" /> {r.above ? `${r.above} above` : ""}{r.above && r.below ? ", " : ""}{r.below ? `${r.below} below` : ""} {r.rangeName}</span>}
                  </div>
                ))}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                <button onClick={() => exportVocalScore("musicxml")}
                  title="ALL parts as ONE bracketed choral score (MusicXML) — opens in MuseScore / Sibelius / Finale / Dorico; sections become rehearsal marks"
                  style={{ ...chip(C), padding: "3px 9px", borderColor: C.border, color: C.text }}><Ico n="download" /> Vocal score (MusicXML)</button>
                <button onClick={() => exportVocalScore("abc")} title={`all parts as one multi-voice ABC notation file (.${abcExt}, UTF-8)`}
                  style={{ ...chip(C), padding: "3px 9px", borderColor: C.border, color: C.dim }}><Ico n="download" /> ABC</button>
                <button onClick={() => exportVocalScore("abc-copy")} title="copy the multi-voice ABC text — paste into abcnotation.com / abcjs / any ABC app"
                  style={{ ...chip(C), padding: "3px 9px", borderColor: abcCopied ? C.green : C.border, color: abcCopied ? C.green : C.dim }}>{abcCopied ? "ABC copied ✓" : "⧉ Copy ABC"}</button>
                <button onClick={() => exportVocalScore("midi")} title="rehearsal MIDI: one named track per part (Choir Aahs), balanced"
                  style={{ ...chip(C), padding: "3px 9px", borderColor: C.border, color: C.dim }}><Ico n="download" /> Rehearsal MIDI</button>
                <button onClick={() => { try { const hands = pianoScoreFromNotes(mlNotes || []); _saveText(`${(name || "piano").replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_")}-piano.musicxml`, scoreToPianoMusicXML(hands, { timeline: bg.grid.timeline, bpm, beatsPerBar: bpb, tempo: bpm, title: name || "Piano" }), "application/vnd.recordare.musicxml+xml"); } catch (_) {} }}
                  title="the ML notes as a PIANO grand staff (treble + bass, hands split at an adaptive hinge) — for a piano / keys stem"
                  style={{ ...chip(C), padding: "3px 9px", borderColor: C.border, color: C.dim }}><Ico n="download" /> Piano grand staff</button>
                {vocalParts.length > 1 && (
                  <button onClick={() => exportVocalScore("midi-part")} title="learning track: every part audible, the displayed part loud + centred"
                    style={{ ...chip(C), padding: "3px 9px", borderColor: C.amber, color: C.amber }}><Ico n="download" /> Learning track: {voiceLabel(voiceIdx)}</button>
                )}
              </div>
              <div style={{ marginTop: 6 }}><AbcExtToggle C={C} ext={abcExt} setExt={setAbcExt} /></div>
              <div style={{ color: C.dim, marginTop: 6 }}>
                Set the song's real ♩= above and run <Ico n="search" /> Detect sections first — bars and rehearsal marks follow them. Parts open as a bracketed choir system; extract individual parts in your notation app.
              </div>
            </div>
          )}
          {mlDisplayScore && <div style={{ marginBottom: 6 }}><CheckByEar C={C} score={mlDisplayScore} getBuffer={() => ref.current.audioBuf} onStart={stopPlay} /></div>}
          {mlDisplayScore
            ? <ChartPanel score={mlDisplayScore}
                title={(name || "Vocals") + (voiceCount > 1 ? ` · voice ${voiceIdx + 1}/${voiceCount}` : " · voices")}
                meta={`${mlDisplayScore.bars.length} bars · from ML notes${voiceCount > 1 ? ` · voice ${voiceIdx + 1} of ${voiceCount}` : ""}`}
                C={C} useSharp={useSharp} overrides={overrides} setOverrides={setOverrides} selKey="" onPick={() => {}}
                getAudio={() => (ref.current.cur ? { samples: ref.current.cur, sr: ref.current.sr } : null)} getBuffer={() => ref.current.audioBuf || null} />
            : <div style={{ fontSize: TYPE.xs, color: C.dim, padding: 8 }}>Voice {voiceIdx + 1} of {voiceCount} — no notes fell into this slot on this stem.</div>}
        </div>
      )}

      {/* GUITAR → TAB: CRNN notes, fingered; AlphaTex export carries the strings */}
      <GuitarTabPanel C={C} useSharp={useSharp} gtrNotes={gtrNotes} gtrOnset={gtrOnset} bg={bg} bpb={bpb} sections={sections} name={name}
        linkedNow={linked} linkParts={linkFile ? linkFile.parts : null} linkFollow={linkFollow} setLinkFollow={setLinkFollow}
        onSeek={(t) => play(Math.max(0, t - 0.5))} fmt={fmt} onStart={stopPlay}
        getAudio={() => (ref.current.mono ? { samples: ref.current.mono, sr: ref.current.sr } : null)} getBuffer={() => ref.current.audioBuf || null} />

      {/* STEMS → split a full mix (or import stems) → a chart per instrument */}
      <StemsPanel C={C} useSharp={useSharp} vocab={vocab} setVocab={setVocab} sixNine={sixNine} setSixNine={setSixNine} reading={chordReadingOpts(songKey, keyUse, changes)} getSource={sourceForSplit} sourceName={name} fmt={fmt} loading={busy}
        link={linked} linkParts={linkFile ? linkFile.parts : null} linkName={linkFile ? linkFile.name : ""} onVocals={setStemVocals} linkFollow={linkFollow} setLinkFollow={setLinkFollow} onSeek={(t) => play(Math.max(0, t - 0.5))} stemsAsk={stemsAsk} splitAsk={splitAsk} onSplit={onSplit} />

      {/* SONG STRUCTURE → detected + editable, applied to the chart below */}
      {!!raw.length && !!ref.current.cur && (
        <SectionEditor C={C} sections={sections} names={SECTION_NAMES} barOf={barOf} pos={pos} dur={dur}
          busy={secBusy} sens={secSens} onSens={(k) => setSecSens(k)} onDetect={detectStructure}
          useLyr={useLyr} onUseLyr={setUseLyr} lyrInfo={secLyrInfo}
          onRename={renameSection} onRemove={removeSection} onNudge={nudgeSection} onAddAt={addSectionAt}
          onSeek={(t) => play(t)} fmt={fmt} />
      )}

      {/* CHORDS → editable chart + export/handoff, with a tempo/meter grid control */}
      {kind === "chords" && audioScore && (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginBottom: 8, fontSize: TYPE.xs, color: C.dim }}>
            <button onClick={() => play()} style={{ ...chip(C), padding: "4px 12px", borderColor: playing ? C.green : C.border, color: playing ? C.green : C.amber }}>{playing ? <><Ico n="stop" />{" Stop stem"}</> : <><Ico n="play" />{" Play stem"}</>}</button>
            <span>{fmt(pos)} / {fmt(dur)}</span>
            <WaveformScrubber peaks={peaks} dur={dur} pos={pos} onSeek={(t) => play(t)} marks={sections.map((x) => x.startSec)} fmt={fmt} C={C} />
            <CheckByEar C={C} score={audioScore} getBuffer={() => ref.current.audioBuf} onStart={stopPlay} />
            <span style={{ color: C.dim }}>
              ♩={bg.grid.follow ? "~" + Math.round(bpm) : +bpm.toFixed(1)} · {bpb}/4 (Tempo &amp; bars above)
              {beatInfo && beatInfo.tuning != null && Math.abs(beatInfo.tuning) >= 5 && <> · tuning <b style={{ color: C.amber }}>{beatInfo.tuning > 0 ? "+" : ""}{Math.round(beatInfo.tuning)}¢</b> (compensated)</>}
            </span>
          </div>
          {beatInfo && beatInfo.fullRecord && (
            <div style={{ fontSize: TYPE.xs, color: C.textDim, border: `1px solid ${C.border}`, borderRadius: 12, padding: "7px 10px", marginBottom: 8, lineHeight: 1.6 }}>
              <b>Read as a full record</b> (bass and drums in the mix): the parts of the song that repeat were read together, with fewer passing changes. On real records the root is right about {beatInfo.usedModel ? "seven times in ten" : "two thirds of the time"}, so check it by ear. Linking a score is the best way to firm up the chords; splitting the mix hardly changes them.
            </div>
          )}
          {beatInfo && beatInfo.adapted && (
            <div style={{ fontSize: TYPE.xs, color: C.amber, background: `${C.amber}12`, border: `1px solid ${C.amber}55`, borderRadius: 12, padding: "7px 10px", marginBottom: 8, lineHeight: 1.6 }}>
              <Ico n="warn" /> <b>Weak chord evidence</b> ({Math.round(100 * (beatInfo.evidence || 0))}% average confidence) — this sounds like a <b>full mix</b> (vocals, drums, bass and horns over the chords), so the chords were read more steadily: at least a beat each, fewer changes.
              {" "}Check it by ear, or link a score. <Ico n="split" /> Splitting the mix (below) gives you each instrument's part, but on real records the chords come out about the same.
              {songKey ? null : <> Knowing the key? Pick <b>Song key</b> above — the chords are re-read in it.</>}
            </div>
          )}
          <ChordReview events={raw} C={C} fmt={fmt} onSeek={(t) => play(t)} onCommit={commitChoices} auto={autoPick} onAuto={toggleAuto} onRemove={removeChords} onMergeShort={mergeShort} beatSec={60 / Math.max(30, bpm || 120)} scoreWord={isChartLink ? "sheet" : "score"} />
          <CorrectionsNote C={C} />
          <ChartPanel score={audioScore} vocabPicker={false} lyricMap={linkLyrics} from={linked && linkFile ? linkFile.from : ""} title={name || "Audio stem"} meta={linked
              ? `${audioScore.bars.length} bars (the score's) · ♩≈${Math.round(linked.tempo)} (follows the recording) · from audio + ${linkFile ? linkFile.name : "score"}${songKey ? ` · read in ${songKey}` : ""}`
              : `${audioScore.bars.length} bars · ♩=${bg.grid.follow ? "~" + Math.round(bpm) + " (follows the performance)" : +bpm.toFixed(1)} · from audio${songKey ? ` · read in ${songKey}` : ""}`} C={C} useSharp={useSharp} overrides={overrides} setOverrides={setOverrides} selKey="" onPick={() => {}}
            keyOverride={songKey} setKeyOverride={(k) => setSongKey(k || "")}
            getAudio={() => (ref.current.cur ? { samples: ref.current.cur, sr: ref.current.sr } : null)} getBuffer={() => ref.current.audioBuf || null} />
          <div style={{ fontSize: TYPE.xs, color: C.dim, marginTop: 10, lineHeight: 1.6 }}>
            Faded chords with a <b style={{ color: C.amber }}>?</b> are the ones to check: fix them in the review list or with <b><Ico n="write" /> Edit</b>, and test the bar lines with <b><Ico n="listen" /> Check by ear</b>. Dense chords, or other instruments bleeding in, can still get the wrong name.
          </div>
        </>
      )}

      {/* NOTES → a simple note timeline */}
      {kind === "notes" && !!noteEvents.length && (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
            <button onClick={() => play()} style={{ ...chip(C), padding: "5px 14px", borderColor: playing ? C.green : C.border, color: playing ? C.green : C.amber }}>{playing ? <><Ico n="stop" />{" Stop"}</> : <><Ico n="play" />{" Play"}</>}</button>
            <span style={{ fontSize: TYPE.xs, color: C.dim }}>{fmt(pos)} / {fmt(dur)} · {noteEvents.length} notes</span>
            <WaveformScrubber peaks={peaks} dur={dur} pos={pos} onSeek={(t) => play(t)} marks={sections.map((x) => x.startSec)} fmt={fmt} C={C} />
          </div>
          <StaffView events={noteEvents} activeIdx={activeIdx} C={C} useSharp={useSharp} />
          <div className="tdp-scroll" style={{ display: "flex", flexWrap: "wrap", gap: 6, maxHeight: 360, overflow: "auto", paddingRight: 4 }}>
            {noteEvents.map((e, i) => (
              <div key={i} title={`${fmt(e.startSec)} · ${e.durSec.toFixed(2)}s`} style={{ minWidth: 54, textAlign: "center", padding: "8px 6px", borderRadius: 12, border: `1px solid ${i === activeIdx ? C.amber : C.border}`, background: i === activeIdx ? `${C.amber}18` : C.bg }}>
                <div style={{ fontFamily: "'Space Mono', monospace", fontWeight: 700, fontSize: 15, color: i === activeIdx ? C.amber : C.chord }}>{e.label}</div>
                <div style={{ fontSize: TYPE.xs, color: C.dim, marginTop: 2 }}>{fmt(e.startSec)}</div>
              </div>
            ))}
          </div>
          <div style={{ fontSize: TYPE.xs, color: C.dim, marginTop: 12, lineHeight: 1.6 }}>The bass/lead line (YIN) on a real staff — clef auto-picked from the register, ♯/♭ per the spelling toggle. For an isolated-vocal stem this traces the (loudest) sung line; for a bass stem, the root movement. The cards above carry the timestamps.</div>
        </>
      )}
    </section>
  );
}

/* LiveCapture — record what the browser is PLAYING (a tab, e.g. a song in a YouTube or
 * streaming tab, via getDisplayMedia with "Share tab audio") or the MICROPHONE, then hand
 * the take to the same analysis as an uploaded file. This is the honest alternative to a
 * "paste a YouTube/Spotify link" downloader: those streams are DRM-protected or barred
 * from download by the service's terms, and a zero-server page cannot fetch them anyway.
 * Capturing playback is what the user's own device is already doing.
 *
 * Raw PCM (no codec) at the context's rate — lossless relative to what plays. Nothing is
 * saved or uploaded; the take lives in memory. Tab capture is desktop Chrome/Edge (Safari
 * and iOS do not share tab audio); the mic works everywhere. Stops itself at 15 min.
 * DRM-protected playback may capture as silence — the panel says so if the take is silent. */
function LiveCapture({ C, onCaptured, disabled }) {
  const [rec, setRec] = useState(null);                  // { kind, t0 } while recording
  const [elapsed, setElapsed] = useState(0), [msg, setMsg] = useState("");
  const st = useRef({});
  const md = typeof navigator !== "undefined" ? navigator.mediaDevices : null;
  const canTab = !!(md && md.getDisplayMedia) && !(typeof navigator !== "undefined" && /iPad|iPhone|iPod/.test(navigator.userAgent || ""));
  const canMic = !!(md && md.getUserMedia);
  const MAX_SEC = 15 * 60;

  const cleanup = () => {
    const s = st.current;
    if (s.timer) clearInterval(s.timer);
    try { s.node && s.node.disconnect(); } catch (_) {}
    try { s.src && s.src.disconnect(); } catch (_) {}
    (s.stream ? s.stream.getTracks() : []).forEach((t) => { try { t.stop(); } catch (_) {} });
    st.current = { chunks: s.chunks, ctx: s.ctx, rate: s.rate, kind: s.kind };
  };
  useEffect(() => () => { cleanup(); try { st.current.ctx && st.current.ctx.close(); } catch (_) {} }, []);

  const start = async (kind) => {
    setMsg("");
    const raw = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    let stream;
    try {
      stream = kind === "tab"
        ? await md.getDisplayMedia({ video: true, audio: raw, systemAudio: "include", selfBrowserSurface: "exclude", preferCurrentTab: false })
        : await md.getUserMedia({ audio: raw });
    } catch (_) { setMsg(kind === "tab" ? "Tab capture was cancelled or isn't allowed." : "Microphone access was denied."); return; }
    stream.getVideoTracks().forEach((t) => t.stop());     // tab capture needs video to start; we only keep audio
    if (!stream.getAudioTracks().length) { stream.getTracks().forEach((t) => t.stop()); setMsg("No audio in that share — pick a TAB and tick “Share tab audio”."); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext, ctx = new AC();
      const src = ctx.createMediaStreamSource(stream);
      const chunks = [[], []];
      // ScriptProcessor: deprecated, but the one raw-PCM tap every browser (incl. iOS Safari) still has
      const node = ctx.createScriptProcessor(4096, 2, 2);
      node.onaudioprocess = (ev) => {
        const b = ev.inputBuffer;
        chunks[0].push(Float32Array.from(b.getChannelData(0)));
        chunks[1].push(Float32Array.from(b.numberOfChannels > 1 ? b.getChannelData(1) : b.getChannelData(0)));
      };
      const mute = ctx.createGain(); mute.gain.value = 0;  // keep the node pulling without echoing the tab back
      src.connect(node); node.connect(mute); mute.connect(ctx.destination);
      stream.getAudioTracks()[0].onended = () => stop();   // "Stop sharing" in the browser bar
      const t0 = Date.now();
      st.current = { stream, ctx, src, node, chunks, rate: ctx.sampleRate, kind, timer: setInterval(() => { const e = (Date.now() - t0) / 1000; setElapsed(e); if (e >= MAX_SEC) stop(); }, 250) };
      setElapsed(0); setRec({ kind, t0 });
    } catch (_) { stream.getTracks().forEach((t) => t.stop()); setMsg("Couldn't start recording in this browser."); }
  };

  const stop = () => {
    const s = st.current; if (!s.chunks) { setRec(null); return; }
    cleanup();
    const { chunks, rate, ctx, kind } = st.current;
    const n = chunks[0].reduce((a, c) => a + c.length, 0);
    setRec(null);
    if (n < rate * 2) { setMsg("That take was under 2 seconds — nothing to analyse."); try { ctx.close(); } catch (_) {} return; }
    const buf = ctx.createBuffer(2, n, rate);
    for (let ch = 0; ch < 2; ch++) { const out = new Float32Array(n); let o = 0; for (const c of chunks[ch]) { out.set(c, o); o += c.length; } buf.copyToChannel(out, ch); }
    let peak = 0; const d0 = buf.getChannelData(0); for (let i = 0; i < n; i += 64) peak = Math.max(peak, Math.abs(d0[i]));
    try { ctx.close(); } catch (_) {}
    st.current = {};
    if (peak < 1e-4) { setMsg("The take is silent — the tab's audio may be DRM-protected (it can't be captured), or the wrong tab was shared."); return; }
    onCaptured(buf, kind === "tab" ? "Captured tab audio" : "Microphone recording");
  };
  const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

  if (!canTab && !canMic) return null;
  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
      {rec ? (
        <button onClick={stop} style={{ ...chip(C), padding: "5px 12px", color: C.red || C.amber, borderColor: C.red || C.amber }}><Ico n="stop" /> Stop &amp; analyse · {mmss(elapsed)}</button>
      ) : (
        <>
          {canTab && <button onClick={() => start("tab")} disabled={disabled} title="Play the song in another browser tab (YouTube, a streaming site…), share that tab with “Share tab audio” ticked, then stop to analyse. Desktop Chrome/Edge." style={{ ...chip(C), padding: "5px 10px" }}><Ico n="screen" /> Capture a tab</button>}
          {canMic && <button onClick={() => start("mic")} disabled={disabled} title="Record from the microphone (e.g. the song playing on a speaker), then stop to analyse." style={{ ...chip(C), padding: "5px 10px" }}><Ico n="mic" /> Record</button>}
        </>
      )}
      {msg && <span style={{ fontSize: TYPE.xs, color: C.amber }}>{msg}</span>}
    </span>
  );
}

/* StemsPanel — full mix → stems → one chart per instrument (the Moises-style workflow,
 * on-device). Two sources:
 *   ✂ Split this mix   window.TTP_STEM_MODEL (stem-model.js: SCNet, MIT weights, lazy
 *                      13 MB download, in a Worker) → vocals · drums · bass · other
 *   📂 Import stems     stems you already have (Moises / Demucs / LALAL exports — Moises
 *                      can also give guitar + piano separately); roles from file names,
 *                      fixable per file
 * Then the pure engine `chartsFromStems` decodes every stem on ONE shared beat grid (the
 * drum stem's pulse), so bar n is the same moment in every chart; all charts quantise with
 * the same ♩= here, so they stay in sync when you nudge it. A mixer solos / mutes stems
 * (sample-aligned, one clock) and every stem downloads as WAV. Browser glue only. */
const STEM_STAGE_TEXT = {
  library: "loading the separator…",
  model: "loading the model (first time ~11–13 MB)…",
  runtime: "starting the AI runtime (older devices: a minute or more)…",
  separating: "separating…",
};
/* 📎 Stems × score parts — one row per stem: its score part(s), how closely it follows them, and the
 * bars that differ (the score's bar numbers). Presentational; the engine is compareStemsToScore. */
const _STEM_KIND_HOW = { notes: "pitch line", chords: "harmony", drums: "kick · snare · cymbals" };
function StemsVsScore({ C, rows, name }) {
  const pct = (x) => `${Math.round(100 * (x || 0))}%`;
  return (
    <div style={{ fontSize: TYPE.xs, color: C.dim, lineHeight: 1.6, border: `1px solid ${C.cyan}`, borderRadius: 12, padding: "8px 10px", marginBottom: 8 }}>
      <div style={{ fontSize: TYPE.xs, letterSpacing: 2, marginBottom: 4 }}>STEMS VS THE SCORE{name ? ` · ${name}` : ""}</div>
      {rows.map((r) => (
        <div key={r.role} style={{ marginBottom: 3 }}>
          <b style={{ color: C.text }}>{STEM_ROLE_NAMES[r.role] || r.role}</b>
          {r.parts.length ? <> ↔ {r.parts.join(" + ")}: <b style={{ color: r.agreement >= 0.75 ? C.green : r.agreement >= 0.5 ? C.amber : C.red }}>{r.agreement != null ? pct(r.agreement) : "—"}</b> ({_STEM_KIND_HOW[r.kind]}{r.from === "chords" ? ", from the stem's chord chart" : ""})
            {r.differs.length ? <> · differs in bar{r.differs.length === 1 ? "" : "s"} <span style={{ color: C.amber }}>{r.differs.slice(0, 24).join(", ")}{r.differs.length > 24 ? " …" : ""}</span></> : <> · no bar stands out</>}
            {r.kind === "drums" && <span> — a rough guide: the drum transcriber confuses kick and snare, listen before trusting a flag</span>}
          </> : <> — {r.note}</>}
        </div>
      ))}
    </div>
  );
}

/* The Stem Splitter app (Guitar-Piano-Audio-Stem-Extract) and TTP share one origin, so its finished tracks can be
 * opened from this device's storage (app-stems.js). Per device and off until ?import=stems is opened once there. */
const APP_STEMS_KEY = "ttp:appStems";
let _stemsAskSeen = 0;                                    // the Audio panel remounts on every mode switch: open an arrival once
/* A split outlives the panel that started it (stem-model.js keeps the job), so what watches over it is not the panel's:
 * the screen wake lock, and the mark that says how a split ended when the page didn't get to say it. */
const SPLIT_MARK = "ttp:stems:inflight";
const _splitWatch = { jobs: new Set(), lock: null, hidden: false, onVis: null, onHide: null, owner: 0, del: 0 };
function markSplit(patch) {
  try { const m = JSON.parse(localStorage.getItem(SPLIT_MARK) || "null"); if (m) localStorage.setItem(SPLIT_MARK, JSON.stringify({ ...m, ...patch })); } catch (_) { /* private mode */ }
}
/* Keep the screen on for the length of a split. iOS suspends a Safari tab when the screen auto-locks (or Safari
 * goes to the background) — on a slow device a split outlasts the auto-lock and pauses, and a saved one may have to be
 * continued by hand. Screen Wake Lock is Safari 16.4+ (so iPadOS 16.7 has it); a lock is dropped whenever the page is
 * hidden, so it is re-requested when the page comes back. Everything is feature-detected; nothing depends on it.
 * `job`: who needs it ("split" | "tab") — a guitar tab that ends must not let the screen lock on a split still running. */
function holdAwake(job) {
  const st = _splitWatch; if (job === "split" && !st.jobs.has(job)) st.hidden = false;
  st.jobs.add(job); if (st.onVis) return;
  const req = () => { try { const wl = typeof navigator !== "undefined" && navigator.wakeLock; if (wl && wl.request) wl.request("screen").then((l) => { if (st.jobs.size) st.lock = l; else l.release().catch(() => {}); }, () => {}); } catch (_) {} };
  st.onVis = () => { const away = document.visibilityState === "hidden"; markSplit(away ? { hidden: true } : { hidden: false, closed: false }); if (away) st.hidden = true; else req(); };   // a page being closed is hidden AFTER pagehide
  st.onHide = () => markSplit({ closed: true });           // closed or left on purpose; a page the phone ends never gets here
  try { document.addEventListener("visibilitychange", st.onVis); window.addEventListener("pagehide", st.onHide); } catch (_) {}
  req();
}
function releaseAwake(job) {
  const st = _splitWatch; st.jobs.delete(job); if (st.jobs.size) return;
  try { if (st.onVis) document.removeEventListener("visibilitychange", st.onVis); if (st.onHide) window.removeEventListener("pagehide", st.onHide); } catch (_) {}
  try { if (st.lock) st.lock.release().catch(() => {}); } catch (_) {}
  st.lock = null; st.onVis = null; st.onHide = null;
}
const splitPct = (x) => Math.round((100 * x.next) / Math.max(1, x.total));
const splitName = (x) => (x.name || "the last song") + (x.section && x.offsetSec != null ? ` (${_clock(x.offsetSec)}–${_clock(x.offsetSec + (x.sec || 0))})` : "");
const _clock = (sec) => { const t = Math.round(sec); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };

/* The split saved on this device (split-store.js): continue it, open it, delete it. Presentational. */
function SavedSplitCard({ C, saved, busy, isOpen, replaceWith, onResume, onOpen, onDelete, onLook, onReplace, onKeep }) {
  const at = saved && saved.state;
  if (!at || at === "none" || at === "unavailable" || at === "mine") return null;
  const btn = (main) => ({ ...chip(C), padding: "5px 12px", borderColor: main ? C.amber : C.border, color: main ? C.amber : C.text, ...(busy ? { opacity: 0.5, cursor: "default" } : null) });
  const size = saved.bytes ? `${Math.max(1, Math.round(saved.bytes / 1e6))} MB` : "";
  const name = <b style={{ color: C.text, overflowWrap: "anywhere" }}>{splitName(saved)}</b>;
  const box = (main, text, row) => (
    <div data-saved-split={at} role="status" style={{ fontSize: TYPE.sm, color: C.dim, lineHeight: 1.5, marginBottom: 8, padding: "8px 12px", background: C.raised, border: `1px solid ${main ? C.amber : C.border}`, borderRadius: 12 }}>
      <div>{text}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>{row}</div>
    </div>
  );
  const del = <button onClick={onDelete} disabled={busy} style={btn(false)}>Delete</button>;
  if (replaceWith && at === "unfinished") return box(true, <>{name} is {splitPct(saved)} % split. {replaceWith === saved.name ? "Its settings or its sound have changed since, so splitting it now starts over." : `Splitting ${replaceWith} replaces it.`}</>, <>
    <button onClick={onReplace} disabled={busy} style={btn(true)}>Replace it</button><button onClick={onKeep} disabled={busy} style={btn(false)}>Keep it</button></>);
  if (at === "unfinished") return box(true, saved.next ? <>{name} is {splitPct(saved)} % split, and that part is saved.</> : <>The split of {name} stopped before its first part was finished. The song is saved.</>, <>
    <button onClick={onResume} disabled={busy} style={btn(true)}>Resume</button>{del}</>);
  if (at === "complete") return isOpen
    ? box(false, <>These tracks are saved on this device until you split something else ({size}).</>, del)
    : box(false, <>The tracks of {name} are saved on this device ({size}).</>, <><button onClick={onOpen} disabled={busy} style={btn(true)}>Open</button>{del}</>);
  if (at === "damaged") return box(false, <>The last split can't be continued: {saved.reason}.</>, del);
  return box(false, at === "running" ? <>Another tab is splitting a song.</> : <>The last split's files can't be read right now. They are still being saved, and nothing is lost.</>, <button onClick={onLook} disabled={busy} style={btn(false)}>Check again</button>);
}

let _splitAskSeen = 0;                                    // like _stemsAskSeen: act on an arrival once
function StemsPanel({ C, useSharp, vocab, setVocab, sixNine, setSixNine, reading, getSource, sourceName, fmt, loading, link: recLink, linkParts, linkName, onVocals, linkFollow, setLinkFollow, onSeek, stemsAsk, splitAsk, onSplit }) {
  const [tracks, setTracks] = useState(null);           // { sampleRate, list:[{ role, name, L, R }] } at FULL rate
  const [busy, setBusy] = useState(""), [prog, setProg] = useState(null), [err, setErr] = useState("");
  const [res, setRes] = useState(null);                 // chartsFromStems result
  const [chordML, setChordML] = useChordModel();         // 🎯 the trained chord model (shared with the Audio panel's switch)
  const heardBy = useRef({ t: null });                  // its evidence for these tracks: { t, model }
  const [modelBusy, setModelBusy] = useState(false), [bandNote, setBandNote] = useState("");
  const [tab, setTab] = useState("band");
  // Low-memory mode: the compact SCNet (2.8 s window). One full-size run needs ~1.3 GB, which iOS
  // won't give a Safari tab — it kills and reloads the page a few % in. Default ON on iPhone/iPad
  // (stem-model.js decides), remembered per device once the user flips it.
  const [compact, setCompactState] = useState(() => {
    try { const v = localStorage.getItem("ttp:stems:compact"); if (v === "1" || v === "0") return v === "1"; } catch (_) {}
    return typeof window !== "undefined" && !!window.TTP_STEM_COMPACT_DEFAULT;
  });
  const setCompact = (v) => { setCompactState(v); try { localStorage.setItem("ttp:stems:compact", v ? "1" : "0"); } catch (_) {} };
  // ⚡ Faster: windows overlap 25 % instead of 50 % (FAST_STEP 0.75 in stem-model-core.js) — 34 % less time for
  // ~0.5–0.9 dB. Default ON on iOS/iPadOS ≤ 16 (stem-model.js decides), remembered per device once flipped.
  const [fast, setFastState] = useState(() => {
    try { const v = localStorage.getItem("ttp:stems:fast"); if (v === "1" || v === "0") return v === "1"; } catch (_) {}
    return typeof window !== "undefined" && !!window.TTP_STEM_FAST_DEFAULT;
  });
  const setFast = (v) => { setFastState(v); try { localStorage.setItem("ttp:stems:fast", v ? "1" : "0"); } catch (_) {} };
  // Split a SECTION instead of the whole song (an older iPad takes tens of minutes for a full song).
  const [sectionSec, setSectionSec] = useState(0);       // 0 = whole song
  const [sectionFrom, setSectionFrom] = useState("0:00");
  const [stage, setStage] = useState("");                // separator stage before/while progress ticks
  // The split saved on this device (split-store.js, docs/SPLITS-SURVIVE.md): { state, name, next, total, … }
  const [saved, setSaved] = useState(null);
  const [saving, setSaving] = useState(null);             // { ok, why } of the running split
  const [replaceAsk, setReplaceAsk] = useState(false);    // another song's unfinished split would be lost: ask first
  const live = useRef(true), lookSeq = useRef(0);
  const splitApi = () => (typeof window !== "undefined" ? window.TTP_SPLIT : null) || null;
  const look = async () => { const api = splitApi(); if (!api) return { state: "unavailable" }; const my = ++lookSeq.current; return api.scan({ isCurrent: () => live.current && my === lookSeq.current, onResult: setSaved }).catch(() => null); };
  // A split that ended without the page being told leaves its mark behind: say what happened instead of a silent reload.
  const [recovered, setRecovered] = useState("");
  useEffect(() => {
    live.current = true;
    const api = splitApi(), w = watchSplit(), job = api ? api.attach(w.cb) : null;
    if (job) { if (job.snap.saving) w.ok = job.snap.saving.ok; follow(job.promise, { ...job.info, wasSaved: () => w.ok }, job.snap); return () => { live.current = false; }; }   // still splitting: pick it up again
    look().then(async (now) => {
      if (!now || now.state === "running" || now.state === "busy") return;          // another tab's split is alive: its mark stays
      let last = null;
      try { last = JSON.parse(localStorage.getItem(SPLIT_MARK) || "null"); localStorage.removeItem(SPLIT_MARK); } catch (_) {}
      if (!last || !(Date.now() - last.t < 6 * 3600e3)) return;
      const why = api ? await api.stopReason(last).catch(() => "killed") : "killed";
      if (!live.current) return;
      const kept = last.saved ? "" : " It wasn't saved, so it has to start over.";
      if (why === "closed") { if (kept) setRecovered("The last split stopped when the page was closed." + kept); return; }
      if (why === "background") { setRecovered("The last split stopped while this page was in the background." + kept); return; }
      if (!last.compact) {
        setCompact(true);
        setRecovered("The last split didn't finish — the browser ran out of memory and reloaded the page. Low-memory mode is now on for new splits." + (last.saved ? " Resume goes on with the full-size model; if it stops again, split the song from the start." : " Try the split again."));
      } else {
        setRecovered(`The last split didn't finish, even in low-memory mode — the browser reloaded the page${last.sec ? ` (${Math.round(last.sec / 60)} min of audio)` : ""}.` + (last.saved ? " Close other tabs before you resume it." : " Try a shorter clip, close other tabs, or import stems from Moises/Demucs."));
      }
    });
    return () => { live.current = false; lookSeq.current++; };
  }, []); // eslint-disable-line
  const [ovr, setOvr] = useState({});                    // role → chord overrides
  // WO-5: name toms / open hat / crash / ride on the drum stem (the 3-piece kick·snare·hat reading otherwise)
  const [fullKit, setFullKit] = useState(() => { try { return localStorage.getItem("ttp:fullKit") === "1"; } catch (_) { return false; } });
  /* WPO-ADT-001: the drum model (Magenta Onsets & Frames drums, E-GMD-trained — drum-model.js) re-reads the
   * drums stem after charting: kick · snare · toms · hi-hat · ride · crash with velocities. On by default;
   * the NMF reading above stays if the model can't run. Measured on real drums: class F 66 → 76. */
  const [drumML, setDrumML] = useState(() => { try { return localStorage.getItem("ttp:drumModel") !== "0"; } catch (_) { return true; } });
  const [drumNote, setDrumNote] = useState("");
  // ONE beat grid for every stem chart (chartsFromStems tracks it on the drum stem) — the same
  // Tempo & bars corrections as the single-file panel, and bar 1 where the band first plays.
  const stemFirst = useMemo(() => { const band = res && res.charts.find((c) => c.kind === "chords" && c.events && c.events.length); return band ? band.events[0].startSec : 0; }, [res]);
  const bg = useBeatGrid(res && res.beats && res.beats.length ? res.beats : null, stemFirst);
  const gridFor = useRef(null);                          // the stems the current corrections belong to
  const bpm = bg.bpm, bpb = bg.meter;
  const [mute, setMute] = useState(() => new Set()), [solo, setSolo] = useState(() => new Set());
  const [playing, setPlaying] = useState(false), [pos, setPos] = useState(0);
  const [, setTick] = useState(0);
  const mix = useRef({});
  // 🎸 Guitar → Tab from a separated track. `gtab` = the last transcription { notes, onset, pcm (16 kHz mono),
  // label, tracks, sampleRate }; it belongs to the tracks it was read from and goes when new ones arrive.
  const [tabFrom, setTabFrom] = useState("auto");        // "auto" (engine.guitarTabSource) or a track's index
  const [gtab, setGtab] = useState(null);
  const [gtabProg, setGtabProg] = useState(null), [gtabStall, setGtabStall] = useState(0);
  const gtabScore = useRef(null);                        // { score, overrides } from the tab panel, for ⬇ All parts
  // a score linked to the loaded recording says nothing about another song's tracks
  const otherSong = !!(tracks && tracks.songName && tracks.songName !== sourceName);
  const link = otherSong ? null : recLink;
  const takeSeq = useRef(0);                             // new tracks supersede a tab still being written from the old ones
  const takeTracks = (t) => { takeSeq.current++; setTracks(t); setTabFrom("auto"); setGtab(null); gtabScore.current = null; };
  // one SCNet chunk is over a minute on WASM: re-render each second so the countdown moves between progress events
  useEffect(() => { if (!prog) return undefined; const id = setInterval(() => setTick((x) => x + 1), 1000); return () => clearInterval(id); }, [!!prog]);
  const ROLES = ["vocals", "drums", "bass", "guitar", "piano", "other"];

  const stop = () => {
    const m = mix.current;
    if (m.raf) cancelAnimationFrame(m.raf);
    (m.srcs || []).forEach((x) => { try { x.stop(); } catch (_) {} });
    if (m.ctx) { try { m.ctx.close(); } catch (_) {} }
    mix.current = {}; setPlaying(false);
  };
  useEffect(() => () => stop(), []);
  const audible = (role, mu = mute, so = solo) => (so.size ? so.has(role) : !mu.has(role));
  useEffect(() => { const m = mix.current; (m.gains || []).forEach(([role, g]) => { g.gain.value = audible(role) ? 1 : 0; }); }, [mute, solo]);

  const analyse = async (t) => {
    let charted = null;                                   // the charts, or null when charting failed
    setBusy("Charting every instrument…"); setErr(""); setRes(null); setProg(null);   // the separator's countdown no longer applies
    try {
      const sr = t.sampleRate, factor = Math.max(1, Math.floor(sr / 16000)), asr = sr / factor;
      // One instrument at a time, each full-rate mono handed to the worker (moved, not copied): a 3½-minute song
      // is ~36 MB per mono stem, and building all of them at once next to the stems is what a phone couldn't hold.
      // Only the drums keep a full-rate copy (hi-hats live above the analysis rate's Nyquist).
      const byRole = {}; let drumsFull = null;
      for (const role of [...new Set(t.list.map((x) => x.role))]) {
        const mono = stemMono(t.list.filter((x) => x.role === role));
        if (role === "drums") drumsFull = mono;
        byRole[role] = await resampleOffThread(mono, sr, asr, { transfer: role !== "drums" });
      }
      // 🎯 the Full band chart is read with the chord model too: it listens to the whole record (the tracks added back up), once per split
      let chordModel = null;
      if (chordML && ["guitar", "piano", "other", "bass"].some((r) => byRole[r])) {
        if (heardBy.current.t === t) chordModel = heardBy.current.model;
        else {
          const all = Object.values(byRole), mix = new Float32Array(Math.max(...all.map((a) => a.length)));
          for (const a of all) for (let i = 0; i < a.length; i++) mix[i] += a[i];
          setBusy("Listening with the chord model…"); setModelBusy(true);
          const got = await readChordEvidence(mix, asr, { transfer: true, onProgress: (done, total) => setBusy(`Listening with the chord model… ${Math.round((100 * done) / total)}%`) });
          setModelBusy(false); setBandNote(got.note);
          chordModel = got.model; heardBy.current = chordModel ? { t, model: chordModel } : { t: null };
          setBusy("Charting every instrument…");
        }
      }
      const r = await chartsFromStemsOffThread(byRole, asr, { useSharp, vocabulary: vocab, sixNine, ...(readRefS.current || {}), kit: fullKit ? "full" : undefined, fullRate: drumsFull ? { drums: drumsFull, sampleRate: sr } : undefined, ...(chordModel ? { chordModel } : {}) }, { transfer: true });
      charted = r; setRes(r); setOvr({});
      // a NEW split/import starts from the detected grid; re-charting the same stems (a chord-
      // vocabulary change) keeps the user's Tempo & bars corrections
      if (gridFor.current !== t) { gridFor.current = t; bg.reset(); }
      setTab((cur) => (cur === "gtab" || r.charts.some((c) => c.role === cur) ? cur : r.charts.length ? r.charts[0].role : "band"));
      setDrumNote("");
      const model = typeof window !== "undefined" ? window.TTP_DRUM_MODEL : null;
      if (drumML && typeof model === "function" && r.charts.some((c) => c.kind === "drums") && t.list.some((x) => x.role === "drums")) {
        setBusy("Reading the drums with the drum model…");
        try {
          const pcm = stemMono(t.list.filter((x) => x.role === "drums"));
          const d = await model(pcm, sr, { transfer: true, beats: r.beats, bpm: r.bpm, onProgress: (done, total) => setBusy(`Reading the drums with the drum model… ${Math.round((100 * done) / total)}%`) });
          const hits = d.events.map((e) => ({ t: e.t_raw, type: e.piece, velocity: e.velocity, ghost: e.is_ghost, prob: e.confidence }));
          setRes((cur) => (cur === r ? { ...r, charts: r.charts.map((c) => (c.kind === "drums" ? { ...c, hits, model: d.method } : c)) } : cur));
          setDrumNote(`Drum model: ${hits.length} hits${d.flags && d.flags.length ? ` · ${d.flags.length} low-confidence stretch${d.flags.length > 1 ? "es" : ""} left out` : ""}.`);
        } catch (e) { setDrumNote("The drum model couldn't run here (" + ((e && e.message) || e) + ") — showing the built-in reading."); }
      }
    } catch (e) { setErr("Charting the stems failed: " + ((e && e.message) || e)); }
    setBusy(""); setProg(null);
    return charted;
  };
  const latest = useRef({}); latest.current.analyse = analyse;        // a split ends minutes later: chart it with the settings of that moment
  // a new chord vocabulary re-charts the stems already split (seconds), never re-runs the separator
  // …and so does a new song key / key use / chord-change length (the panel's "chord reading")
  const readRefS = useRef(reading);
  readRefS.current = reading;
  const readKey = JSON.stringify(reading || {});
  const vocabSeen = useRef(vocab + "|" + sixNine + "|" + fullKit + "|" + drumML + "|" + chordML + "|" + readKey);
  useEffect(() => { const k = vocab + "|" + sixNine + "|" + fullKit + "|" + drumML + "|" + chordML + "|" + readKey; if (vocabSeen.current !== k) { vocabSeen.current = k; if (tracks && res && !busy) analyse(tracks); } }, [vocab, sixNine, fullKit, drumML, chordML, readKey]);

  const cancelSplit = () => { try { if (window.TTP_STEM_CANCEL) window.TTP_STEM_CANCEL(); } catch (_) {} };
  const parseClock = (t) => { const m = String(t || "").trim().match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/); return m ? (+(m[1] || 0)) * 60 + +m[2] : 0; };

  /* what the separator tells this panel; `ok` = the split is being saved */
  const watchSplit = () => {
    const w = { ok: false, cb: {
      wanted: () => live.current,
      onStage: (x) => { setStage(x); setProg((p) => ({ ...(p || { t0: Date.now() }), tAt: Date.now() })); },
      onSaving: (x) => { w.ok = x.ok; setSaving(x); markSplit({ saved: x.ok }); if (x.ok) { setProg((p) => ({ ...(p || {}), done: x.next, from: x.next, total: x.total || 1, t0: Date.now(), tAt: Date.now(), n: 0 })); } },
      onProgress: (done, total) => setProg((p) => ({ ...(p || { t0: Date.now() }), done, total, tAt: Date.now(), n: ((p && p.n) || 0) + 1 })),
    } };
    return w;
  };
  /* Wait for a split — started here, continued, or found running when this panel was opened — and show its tracks.
   * When the panel has gone by then, the newest one handles it, or a toast says it is done. */
  const follow = async (promise, info, snap) => {
    const me = ++_splitWatch.owner, song = info.name || "";
    if (snap) { setSaving(snap.saving); setStage(snap.stage); setProg({ ...snap, total: snap.total || 1 }); }
    setBusy(`Separating stems${info.what || ""}`);
    holdAwake("split");
    const over = () => { if (me !== _splitWatch.owner) return false; releaseAwake("split"); try { localStorage.removeItem(SPLIT_MARK); } catch (_) {} return true; };
    try {
      const out = await promise;
      if (!over()) return;
      if (!live.current) { showToast({ text: `The tracks${song ? ` of “${song}”` : ""} are ready.`, ms: 20000, action: { label: "Open", fn: () => onSplit && onSplit("open") } }); return; }
      setStage(""); setSaving(null);
      const t = splitTracks(out, info); takeTracks(t); look(); await latest.current.analyse(t);
    } catch (e) {
      if (!over()) return;
      if (!live.current) { if (!(e && e.cancelled)) showToast({ text: `The split${song ? ` of “${song}”` : ""} stopped: ${(e && e.message) || e}`, ms: 20000, action: { label: "Show", fn: () => onSplit && onSplit("look") } }); return; }
      setStage("");
      if (e && e.code === "replace") setReplaceAsk(true); else splitFailed(e, info);      // only one split is kept: ask before an unfinished one goes
      setBusy(""); setProg(null); setSaving(null); look();
    }
  };
  /* `info` = what was asked for: tracks that couldn't be saved come back without their place in the song */
  const splitTracks = (out, info) => ({
    sampleRate: out.sampleRate, device: out.device, compact: !!out.compact, fast: out.fast != null ? out.fast : !!info.fast, offsetSec: (out.offsetSec != null ? out.offsetSec : info.offsetSec) || 0, songName: out.name || info.name || "", saved: !!out.saved,
    list: ["vocals", "drums", "bass", "other"].filter((k) => out.stems[k]).map((k) => ({ role: k, name: STEM_ROLE_NAMES[k], L: out.stems[k][0], R: out.stems[k][1] })),
  });
  const splitFailed = (e, info) => {
    const isSaved = info.wasSaved(), low = info.compact != null ? info.compact : compact;
    if (e && e.cancelled) { setErr(""); setRecovered(isSaved ? "" : "Split cancelled."); return; }
    const msg = String((e && e.message) || e);
    // The separator appends "[stems <build> · ORT <ver> <device> · Safari …]" so a screenshot says what ran —
    // classify on the message without it (the label says "wasm", which isn't evidence of anything).
    const raw = msg.replace(/\s*\[stems [^\]]*\]\s*$/, "");
    // ONNX Runtime unable to find its own values ("Could not find OrtValue with name '…'", a different name each
    // try) is Safari's WebAssembly engine mis-running ORT's hash tables (microsoft/onnxruntime#33426) — not memory.
    const engineBug = /Could not find OrtValue|node_index_info|Failed to find args for kernel/i.test(raw);
    // Only blame memory when the error actually looks like memory — otherwise the hint sends the user chasing the wrong cause.
    // ("allocation_planner" is ONNX Runtime refusing a graph, not memory — exclude it.)
    const memLike = !engineBug && /memory|allocat(?!ion_planner)|bad_alloc|RangeError|out of bounds|OOM/i.test(raw + (e && e.name)) && !/Can't create a session/i.test(raw);
    const hint = engineBug
      ? " That is Safari's WebAssembly engine mis-running ONNX Runtime (a known WebKit bug), not a memory problem. Update iOS / Safari (Settings → General → Software Update) and reload, or import stems from Moises/Demucs."
      : memLike && isSaved ? " That is usually a lack of memory. What is finished is saved: close other tabs, reload the page and tap Resume."
      : memLike
      ? (!low ? " Turn on Low-memory mode and try again, or import stems from Moises/Demucs."
        : /backend|wasm/i.test(raw) ? " The browser couldn't set aside memory for the separator. Reload the page, load the song and split it straight away (before Isolate vocals, A/B clarity or other analyses), and close other tabs — or import stems from Moises/Demucs."
        : " Long songs need a lot of memory on a phone — try a shorter clip, or import stems from Moises/Demucs.")
      : /fetch|network|Load failed|NetworkError|huggingface|jsdelivr|HTTP/i.test(raw)
        ? ` The first split downloads the model (~${low ? 11 : 13} MB) — check the connection and try again.`
        : isSaved ? "" : " You can import stems from Moises/Demucs instead.";
    const away = _splitWatch.hidden && !isSaved ? " Safari was in the background or the screen locked during the split, which pauses it — keep this tab open and in front until it finishes." : "";
    setErr("Stem separation failed: " + msg + "." + away + hint);
  };
  /* Start the job and follow it. `info.sec` = the audio's length, for the message after a crash. */
  const runSplit = (args, info) => {
    _releaseEngineWorker(); _splitWatch.del++;               // a delete still waiting for its Undo is off: the split may go on from it
    stop(); setErr(""); setRecovered(""); setRes(null); setStage(""); setSaving(null); setReplaceAsk(false); lookSeq.current++; setSaved(null);
    setProg({ done: 0, total: 1, t0: Date.now(), tAt: Date.now() });
    try { localStorage.setItem(SPLIT_MARK, JSON.stringify({ t: Date.now(), compact: info.compact, sec: info.sec, saved: false })); } catch (_) {}
    const w = watchSplit();
    return follow(window.TTP_STEM_MODEL(args.L, args.R, args.sr, { ...args.opts, ...w.cb }), { ...info, wasSaved: () => w.ok });
  };
  const hasSplitter = () => { if (typeof window !== "undefined" && typeof window.TTP_STEM_MODEL === "function") return true; setErr("The stem separator isn't loaded (it needs a connection the first time) — reload the page and try again."); return false; };

  const split = async (replace) => {
    const src = getSource && getSource();
    // a long song takes a while to decode: say so instead of claiming nothing was uploaded
    if (!src) { setErr(loading && sourceName ? "The song is still loading — try again in a moment." : "Upload a song above first."); return; }
    if (!hasSplitter()) return;
    // a section: [from, from + length) of the song, clamped to it
    const total = src.length, sr0 = src.sampleRate;
    const a = sectionSec ? Math.min(Math.max(0, Math.round(parseClock(sectionFrom) * sr0)), Math.max(0, total - sr0)) : 0;
    const b = sectionSec ? Math.min(total, a + Math.round(sectionSec * sr0)) : total, sec = (b - a) / sr0;
    const L0 = src.getChannelData(0), R0 = src.numberOfChannels > 1 ? src.getChannelData(1) : L0;
    const L = a || b < total ? L0.subarray(a, b) : L0, R = R0 === L0 ? L : a || b < total ? R0.subarray(a, b) : R0;
    await runSplit({ L, R, sr: sr0, opts: {
      compact, step: fast ? 0.75 : undefined,                   // 0.75 = FAST_STEP in stem-model-core.js
      save: { name: sourceName || "", offsetSec: a / sr0, section: !!sectionSec, replace: replace === true },
    } }, { name: sourceName || "", compact, fast, offsetSec: a / sr0, sec, what: `${compact ? " (low-memory)" : ""}${fast ? " · faster" : ""}${sectionSec ? ` · ${fmt(a / sr0)}–${fmt(b / sr0)}` : ""}` });
  };
  /* Continue the saved split: it needs neither its song nor this panel's settings (it goes on with its own). */
  const resumeSplit = async (s) => {
    if (!hasSplitter()) return;
    await runSplit({ L: null, R: null, sr: 0, opts: { resume: true, compact: !!s.compact, name: s.name } }, { name: s.name, compact: !!s.compact, sec: s.sec, what: `${s.name ? ` of “${s.name}”` : ""}${s.compact ? " (low-memory)" : ""}${s.fast ? " · faster" : ""}` });
  };
  const openSaved = async () => {
    stop(); setErr(""); setRecovered(""); setBusy("Opening the saved tracks…");
    const seq = takeSeq.current;
    try {
      const out = await splitApi().open();
      if (live.current && seq === takeSeq.current) { setRes(null); const t = splitTracks(out, out); takeTracks(t); await latest.current.analyse(t); }
    } catch (e) { setErr(`Couldn't open the saved tracks: ${(e && e.message) || e}.`); look(); }
    setBusy("");
  };
  const deleteSaved = () => {
    const gone = saved, mine = ++_splitWatch.del; if (!gone) return;
    lookSeq.current++; setSaved(null);
    showToast({ text: gone.name ? `Saved split of “${gone.name}” deleted.` : "Saved split deleted.", action: { label: "Undo", fn: () => { if (live.current) look(); } },
      onCommit: async () => { if (mine !== _splitWatch.del) return; try { await splitApi().remove(gone.createdAt == null ? null : gone.createdAt); } catch (e) { showToast({ text: (e && e.message) || "Couldn't delete the saved split.", tone: "error" }); } if (live.current) look(); } });
  };
  // sent here by a toast ("Resume", "Open", "Show"): act once the saved split has been looked up
  useEffect(() => {
    if (!splitAsk || _splitAskSeen === splitAsk.n || busy || !saved || saved.state === "busy" || saved.state === "running") return;
    _splitAskSeen = splitAsk.n;
    const el = document.getElementById("ttp-stems"); if (el) el.scrollIntoView({ block: "start" });
    if (splitAsk.what === "resume" && saved.state === "unfinished") resumeSplit(saved);
    else if (splitAsk.what === "open" && saved.state === "complete" && !(tracks && tracks.saved)) openSaved();
  }, [splitAsk, saved, busy]); // eslint-disable-line

  const importStems = async (e) => {
    const files = Array.from((e.target && e.target.files) || []); if (!files.length) return;
    stop(); setErr(""); setRes(null); setBusy("Decoding stems…");
    try {
      const abs = []; for (const f of files) abs.push(await f.arrayBuffer());
      const decoded = (await decodeAudioBytes(abs)).map((buf, i) => ({ f: files[i], buf }));
      const sr = decoded[0].buf.sampleRate;
      const list = [];
      for (const { f, buf } of decoded) {
        let L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
        if (buf.sampleRate !== sr) { L = await resampleOffThread(L, buf.sampleRate, sr); R = R === buf.getChannelData(0) ? L : await resampleOffThread(R, buf.sampleRate, sr); }
        list.push({ role: stemRoleFromName(f.name) || "other", name: f.name, L, R });
      }
      takeTracks({ sampleRate: sr, list, imported: true });
      setBusy("");
    } catch (_) { setErr("Couldn't decode one of those files as audio."); setBusy(""); }
    if (e.target) e.target.value = "";
  };

  /* The finished split the Stem Splitter app left on this device. A phone keeps one 16-bit buffer per track. */
  const [appStems] = useState(() => { try { return localStorage.getItem(APP_STEMS_KEY) === "1"; } catch (_) { return false; } });
  const openAppStems = async () => {
    const api = typeof window !== "undefined" ? window.TTP_APP_STEMS : null;
    if (!api) { setErr("The reader for the Stem Splitter app's tracks hasn't loaded yet. Try again in a moment."); return; }
    stop(); setErr(""); setRecovered(""); setBusy("Opening the Stem Splitter app's tracks…");
    const seq = takeSeq.current;
    try {
      const t = await api.load({ mono: !!window.TTP_STEM_COMPACT_DEFAULT, onProgress: (d, n) => setBusy(`Opening the Stem Splitter app's tracks… ${Math.round((100 * d) / n)}%`) });
      if (seq === takeSeq.current) {                      // else: stems were imported while these were being read
        setRes(null);
        takeTracks({ sampleRate: t.sampleRate, imported: true, songName: t.name || "Stem Splitter tracks", list: t.list.map((x) => { const role = STEM_ROLE_NAMES[x.role] ? x.role : stemRoleFromName(x.role) || "other"; return { ...x, role, name: x.role === "other" ? "Other" : STEM_ROLE_NAMES[x.role] || x.role.charAt(0).toUpperCase() + x.role.slice(1).replace(/_/g, " ") }; }) });
      }
    } catch (e) { setErr((e && e.message) || "Couldn't open the Stem Splitter app's tracks."); }
    setBusy("");
  };
  // arrived with ?import=stems: open them once (the reader is an async module, so wait for it)
  useEffect(() => {
    if (!stemsAsk || _stemsAskSeen === stemsAsk) return undefined;
    let tries = 0, id = 0;
    const go = () => { if (window.TTP_APP_STEMS || ++tries > 40) { _stemsAskSeen = stemsAsk; const el = document.getElementById("ttp-stems"); if (el) el.scrollIntoView({ block: "start" }); openAppStems(); } else id = setTimeout(go, 250); };
    go();
    return () => clearTimeout(id);
  }, [stemsAsk]); // eslint-disable-line
  /* 🎸 Guitar → Tab on a separated track — the guitar note model of the Audio panel, fed the track(s) that hold the
   * guitar (engine.guitarTabSource, or the player's own pick) and barred on the stems' shared beat grid. */
  const tabTracks = useMemo(() => (tracks ? tracks.list.map((tr, i) => ({ ...tr, i })).filter((tr) => tr.role !== "drums") : []), [tracks]);
  const tabAuto = useMemo(() => (tracks ? guitarTabSource(tracks.list) : null), [tracks]);
  const sixStem = tabTracks.some((tr) => tr.role === "guitar");
  const tabRoleName = (role) => (role === "other" ? (sixStem ? "Other" : "Guitar / keys") : STEM_ROLE_NAMES[role] || role);
  const tabPick = (() => {
    if (tabFrom !== "auto") { const tr = tabTracks.find((x) => String(x.i) === tabFrom); return tr ? { label: tr.name || tabRoleName(tr.role), tracks: [tr] } : null; }
    return tabAuto ? { label: tabAuto.roles.map(tabRoleName).join(" + "), tracks: tabTracks.filter((tr) => tabAuto.roles.includes(tr.role)) } : null;
  })();
  const tabWhy = !tabTracks.length ? "" : tabFrom !== "auto" ? "" : !tabAuto
    ? "None of these tracks is a guitar or guitar / keys track. Pick the one to read."
    : tabAuto.reason === "guitar" ? (tabAuto.share < 0.995 ? `The guitar track holds ${Math.round(100 * tabAuto.share)} % of the guitar and keys sound, so the tab reads it alone.` : "")
    : tabAuto.reason === "thin-guitar" ? `The guitar track holds only ${Math.round(100 * tabAuto.share)} % of the guitar and keys sound. Splitters sometimes file a guitar under keys or other, so the tab reads them together.`
    : "This split has no separate guitar track, so the tab reads guitar and keys together and keys notes can show up in it.";
  const writeTab = async () => {
    if (!tracks || busy) return;
    if (!tabPick) { setErr("Pick the track to write the tab from."); return; }
    const model = typeof window !== "undefined" ? window.TTP_GUITAR_MODEL : null;
    if (typeof model !== "function") { setErr("Guitar → Tab needs the guitar note model (guitar-model.js) — not loaded on this build."); return; }
    stop(); setErr("");
    if (!res && !(await analyse(tracks))) return;         // the tab's bars come from the stems' shared beat grid
    const pick = tabPick, sr = tracks.sampleRate, seq = takeSeq.current;
    holdAwake("tab"); setBusy(`Writing the tab from ${pick.label}…`); setGtabProg({ done: 0, total: 0 }); setGtabStall(0);
    try {
      const pcm = await resampleOffThread(stemMono(pick.tracks), sr, 16000, { transfer: true });
      _releaseEngineWorker();                             // its heap isn't held while the guitar model runs
      const { notes, onset } = await model(pcm, { keepOnset: true, onProgress: (done, total) => setGtabProg({ done, total }), onStall: setGtabStall });
      if (seq !== takeSeq.current) { /* other tracks were opened meanwhile: this tab isn't theirs */ }
      else if (notes && notes.length) { setGtab({ notes, onset: onset || null, pcm, label: pick.label, tracks: pick.tracks, sampleRate: sr }); setTab("gtab"); }
      else setErr(`The guitar model found no notes in ${pick.label}. Try another track.`);
    } catch (e) { setErr(isCancelled(e) ? "Cancelled." : "Guitar transcription failed: " + ((e && e.message) || e)); }
    releaseAwake("tab"); setBusy(""); setGtabProg(null); setGtabStall(0);
  };
  // the tab's source as one mono AudioBuffer (Check by ear, practice loop) — built on first use
  const gtabBuffer = () => {
    if (!gtab) return null;
    if (!gtab.buffer) {
      try { const m = stemMono(gtab.tracks); const b = new AudioBuffer({ length: m.length, numberOfChannels: 1, sampleRate: gtab.sampleRate }); b.copyToChannel(m, 0); gtab.buffer = b; }
      catch (_) { return null; }
    }
    return gtab.buffer;
  };

  const play = () => {
    if (playing) { stop(); return; }
    if (!tracks) return;
    try {
      const ctx = openPlaybackContext(); if (!ctx) return;
      const t0 = ctx.currentTime + 0.08, srcs = [], gains = [];
      for (const tr of tracks.list) {
        const b = ctx.createBuffer(2, tr.L.length, tracks.sampleRate);
        b.copyToChannel(stemF32(tr.L), 0); b.copyToChannel(stemF32(tr.R || tr.L), 1);
        const src = ctx.createBufferSource(), g = ctx.createGain();
        src.buffer = b; g.gain.value = audible(tr.role) ? 1 : 0; src.connect(g); g.connect(ctx.destination); src.start(t0);
        srcs.push(src); gains.push([tr.role, g]);
      }
      mix.current = { ctx, srcs, gains, t0 };
      const len = Math.max(...tracks.list.map((x) => x.L.length)) / tracks.sampleRate;
      const loop = () => { const t = ctx.currentTime - t0; setPos(Math.max(0, t)); if (t < len) mix.current.raf = requestAnimationFrame(loop); else stop(); };
      mix.current.raf = requestAnimationFrame(loop); setPlaying(true);
    } catch (_) { setErr("Playback failed."); stop(); }
  };
  const saveBytes = (bytes, filename, mime) => {
    try {
      const url = URL.createObjectURL(new Blob([bytes], { type: mime })), a = document.createElement("a");
      a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (_) { setErr("Download failed."); }
  };
  const base = ((tracks && tracks.songName) || sourceName || "song").replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_") || "song";
  const toggleSet = (set, setter, role) => setter((x) => { const n = new Set(x); n.has(role) ? n.delete(role) : n.add(role); return n; });

  const showTab = tab === "gtab" && !!gtab;
  const chart = res && !showTab && (res.charts.find((c) => c.role === tab) || res.charts[0]);
  /* 📎 each stem against its score part(s) (engine.compareStemsToScore): the stems' chart times are
   * from the split's start, the link's from the recording's — shifted by the section offset. */
  const vsScore = useMemo(() => {
    if (!res || !link || !linkParts || !linkParts.length) return null;
    const off = (tracks && tracks.offsetSec) || 0;
    const charts = res.charts.map((c) => ({ ...c,
      ...(c.notes ? { notes: c.notes.map((n) => ({ ...n, startSec: n.startSec + off })) } : {}),
      ...(c.hits ? { hits: c.hits.map((h) => ({ ...h, t: h.t + off })) } : {}),
      ...(c.events ? { events: c.events.map((e) => ({ ...e, startSec: e.startSec + off })) } : {}) }));
    try { return compareStemsToScore({ charts }, 16000, link, linkParts, {}); } catch (_) { return null; }
  }, [res, link, linkParts, tracks]);
  // the vocal stem's notes, on the recording's clock, to the parent (they refine a linked score's lyrics)
  useEffect(() => {
    if (!onVocals) return;
    const v = res && !otherSong && res.charts.find((c) => c.role === "vocals");
    const off = (tracks && tracks.offsetSec) || 0;
    onVocals(v && v.notes && v.notes.length ? v.notes.map((n) => ({ midi: n.midi, startSec: n.startSec + off, durSec: n.durSec })) : null);
  }, [res, tracks]); // eslint-disable-line
  const partsFor = (role) => { const r = vsScore && vsScore.find((x) => x.role === role); return r && r.parts.length ? r.parts.join(" + ") : ""; };
  const chartScore = useMemo(() => {
    if (!chart) return null;
    if (chart.kind === "chords") return audioEventsToScore(chart.events, { timeline: bg.grid.timeline, beatsPerBar: bpb, quantize: { step: 0.5 }, useSharp });
    // a monophonic line: every note its own event (no 0.12 s onset grouping into "chords")
    if (chart.kind === "notes") { const ns = chart.notes.map((n) => ({ midi: n.midi, startSec: n.startSec, durSec: n.durSec })); return ns.length ? polyNotesToScore(ns, noteGridOpts(bg, ns, useSharp, { onsetGrid: 0.005 })) : null; }
    return null;
  }, [chart, bg.grid, useSharp]);
  /* ⬇ All parts (zip) — every stem chart as files on the shared grid (engine.partsZip: per part
   * .musicxml / .mid / .csmpn, an .alphatex for guitar + bass, full_score.musicxml and a
   * multi-track score.mid with the drums on ch. 10), one STORED zip like Muscriptor's. */
  const stemParts = () => {
    if (!res) return [];
    const tl = bg.grid.timeline, BASS = [null, null, 28, 33, 38, 43];
    return res.charts.map((c) => {
      if (c.kind === "chords" && c.events && c.events.length) return { name: c.name, score: audioEventsToScore(c.events, { timeline: tl, beatsPerBar: bpb, quantize: { step: 0.5 }, useSharp }), overrides: ovr[c.role] || {}, tuning: /^(other|guitar)$/.test(c.role) ? TUNINGS.Standard : null, program: /^(other|guitar)$/.test(c.role) ? 25 : 0 };
      if (c.kind === "notes" && c.notes && c.notes.length) { const ns = c.notes.map((n) => ({ midi: n.midi, startSec: n.startSec, durSec: n.durSec })); return { name: c.name, score: polyNotesToScore(ns, noteGridOpts(bg, ns, useSharp, { onsetGrid: 0.005 })), overrides: ovr[c.role] || {}, tuning: c.role === "bass" ? BASS : null, program: c.role === "bass" ? 33 : c.role === "vocals" ? 53 : 0 }; }
      if (c.kind === "drums" && c.hits && c.hits.length) return { name: c.name, role: c.role, drums: c.hits.map((h) => ({ type: h.type, beat: timelineBeatsAt(tl, h.t) })) };
      return null;
    }).filter(Boolean).map((p, i) => ({ ...p, role: p.role || res.charts[i] && res.charts[i].role }));
  };
  const stemKey = res && res.key && typeof res.key.tonic === "number" ? res.key : null;
  /* → Chord Sheet Maker Pro (all parts): the csm:handoff:v1 envelope with the band chart as its
   * `formats` (what an older receiver loads) + an optional `parts[]` of every pitched part's CSMPN,
   * which the current receiver files in its song library (see chord-sheet-maker-pro handoffParts.js). */
  const sendPartsToPro = () => {
    const parts = stemParts().filter((p) => p.score);
    if (!parts.length) { setErr("No chart to send yet."); return; }
    try {
      const csm = (p) => scoreToCSMPN(p.score, { overrides: p.overrides || {}, title: `${base} — ${p.name}`, tempo: bpm, key: stemKey, useSharp });
      const primary = parts.find((p) => /band/i.test(p.name)) || parts[0];
      const env = {
        v: 1, source: "tab-translator-pro", createdAt: new Date().toISOString(), title: base,
        enharmonic: useSharp ? "sharps" : "flats",
        formats: { csmpn: csm(primary) },
        parts: parts.map((p) => ({ name: p.name, role: p.role || "", formats: { csmpn: csm(p) } })),
      };
      const w = writeProHandoff(env);
      if (!w.ok) { setErr(w.message); return; }
      window.location.assign(familyUrl("chart"));
    } catch (e) { setErr("Sending the parts failed: " + ((e && e.message) || e)); }
  };
  const saveAllParts = () => {
    const parts = stemParts(), gt = gtabScore.current;
    // the guitar tab rides along when it is on the same bars (a tab on a linked score's bars is not)
    if (gt && gt.score.source === "ml+score") showToast({ text: "The guitar tab follows the linked score's bars, so it isn't in the zip. Share it from the tab itself." });
    else if (gt) parts.push({ name: "Guitar tab", role: "guitar", score: gt.score, overrides: gt.overrides, tuning: gt.score.tuningMidi, program: 25 });
    if (!parts.length) { setErr("No chart to save yet."); return; }
    try { saveBytes(partsZip(parts, { title: base, tempo: bpm, key: stemKey, useSharp }), `${base}_parts.zip`, "application/zip"); }
    catch (e) { setErr("Saving the parts failed: " + ((e && e.message) || e)); }
  };

  return (
    <div id="ttp-stems" style={{ border: `1px solid ${C.border}`, borderRadius: 12, padding: 12, marginBottom: 14 }}>
      <div style={{ fontSize: TYPE.xs, color: C.dim, letterSpacing: 2, marginBottom: 6 }}>STEMS → PER-INSTRUMENT CHARTS</div>
      <div style={{ fontSize: TYPE.sm, color: C.dim, marginBottom: 8 }}>Split a <b>full mix</b> into instruments, or import stems you already have.</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 8 }}>
        <button onClick={() => split()} disabled={!!busy} style={{ ...chip(C), padding: "5px 12px", color: C.amber, borderColor: C.amber }}><Ico n="split" /> Split this mix into stems</button>
        <label style={{ ...chip(C), padding: "5px 12px", cursor: "pointer" }}><Ico n="open" /> Import stems
          <input type="file" multiple onChange={importStems} style={{ display: "none" }} />
        </label>
        {(appStems || !!stemsAsk) && <button onClick={openAppStems} disabled={!!busy} title="the last finished split in the Stem Splitter app on this device, read straight from this browser's storage (nothing is uploaded, and the app's own files are left as they are)" style={{ ...chip(C), padding: "5px 12px", color: C.cyan }}>Open Stem Splitter tracks</button>}
        <button onClick={() => setCompact(!compact)} disabled={!!busy} title="A smaller version of the same separator that fits a phone's memory — about 2 dB less separation per stem" style={{ ...chip(C), padding: "5px 12px", color: compact ? C.green || C.cyan : C.dim, borderColor: compact ? C.green || C.cyan : C.border }}><Ico n="phone" /> Low-memory {compact ? "on" : "off"}</button>
        <button onClick={() => setFast(!fast)} disabled={!!busy} title="Overlap the model's windows 25 % instead of 50 %: about a third less time for slightly less separation (~0.5–0.9 dB). On by default on older iPhones/iPads." style={{ ...chip(C), padding: "5px 12px", color: fast ? C.green || C.cyan : C.dim, borderColor: fast ? C.green || C.cyan : C.border }}><Ico n="bolt" /> Faster {fast ? "on" : "off"}</button>
        {busy && <span style={{ fontSize: TYPE.xs, color: C.cyan }}>{busy}{stage && !(prog && prog.done) ? ` · ${STEM_STAGE_TEXT[stage] || stage}` : ""}{prog && prog.total ? ` ${Math.round((100 * prog.done) / prog.total)}%` : ""}{prog && prog.total ? (() => { const eta = progressEta(prog, Date.now()); return eta == null ? " · estimating time left…" : eta < 60 ? " · under a minute left" : ` · ~${Math.round(eta / 60)} min left`; })() : ""}</span>}
        {busy && stage && <button onClick={cancelSplit} title={saving && saving.ok ? "Stops here and keeps what is finished; Resume goes on from there" : undefined} style={{ ...chip(C), padding: "3px 10px", color: C.red || C.amber }}>{saving && saving.ok ? "Pause" : <><Ico n="close" />{" Cancel"}</>}</button>}
        {modelBusy && <JobCancel C={C} model={window.TTP_CHORD_MODEL} stall={0} label="the chord model" verb="Skip" />}
      </div>
      {busy && saving && <div data-split-saving={saving.ok ? "yes" : "no"} style={{ fontSize: TYPE.xs, color: saving.ok ? C.dim : C.amber, marginBottom: 8, lineHeight: 1.5 }}>{saving.ok
        ? <>{saving.restarted ? "The app was updated since this split started, so it starts over from the saved song. " : ""}Each finished part is saved on this device. If the phone locks or the page closes, you can go on from there.</>
        : <>This split isn't being saved: {saving.why}. Keep this page open until it finishes.</>}</div>}
      {!busy && <SavedSplitCard C={C} saved={saved} busy={!!busy} isOpen={!!(tracks && tracks.saved)} replaceWith={replaceAsk ? sourceName || "this song" : ""}
        onResume={() => resumeSplit(saved)} onOpen={openSaved} onDelete={deleteSaved} onLook={look} onReplace={() => split(true)} onKeep={() => setReplaceAsk(false)} />}
      <HowItWorks C={C} folded>Vocals · drums · bass · other (guitar/keys), split on your device. Moises and similar apps can export guitar and piano separately — import those stems instead. Every chart shares one beat grid, so bars line up across instruments. <b><Ico n="guitar" /> Guitar → Tab</b> under the tracks writes the tab from the guitar track instead of the full mix.</HowItWorks>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginBottom: 8, fontSize: TYPE.xs, color: C.dim }}>
        <span>Split:</span>
        {[0, 30, 60, 90].map((sec) => (
          <button key={sec} onClick={() => setSectionSec(sec)} disabled={!!busy} style={{ ...chip(C), padding: "3px 9px", color: sectionSec === sec ? C.amber : C.dim, borderColor: sectionSec === sec ? C.amber : C.border }}>{sec ? `${sec} s` : "Whole song"}</button>
        ))}
        {sectionSec > 0 && <label style={{ display: "flex", alignItems: "center", gap: 4 }}>from <input value={sectionFrom} onChange={(ev) => setSectionFrom(ev.target.value)} disabled={!!busy} inputMode="decimal" style={{ width: 52, background: C.raised, color: C.text || C.cyan, border: `1px solid ${C.border}`, borderRadius: 8, padding: "2px 6px", fontSize: TYPE.xs }} /></label>}
        {sectionSec > 0 && <span>— a section finishes far sooner on an older device; its charts cover just that part.</span>}
      </div>
      {busy && stage && prog && prog.tAt && (() => {
        // stalled = quiet for 3 min, or 4× the device's own measured gap between progress events if that's longer
        const quiet = (Date.now() - prog.tAt) / 1000, gap = prog.n ? (prog.tAt - prog.t0) / 1000 / prog.n : 0;
        const limit = Math.max(180, 4 * gap);
        return quiet > limit ? <div style={{ fontSize: TYPE.xs, color: C.amber, marginBottom: 8 }}>No progress for {Math.round(quiet / 60)} min (stage: {STEM_STAGE_TEXT[stage] || stage}). Older iPads can be very slow — keep this tab in front with the screen on. If it still doesn't move, Cancel and split a 30–60 s section.</div> : null;
      })()}
      {err && <div style={{ fontSize: TYPE.xs, color: C.red || C.amber, marginBottom: 8 }}>{err}</div>}
      {recovered && !busy && <div style={{ fontSize: TYPE.xs, color: C.amber, marginBottom: 8 }}>{recovered}</div>}

      {tracks && (
        <div style={{ display: "grid", gap: 6, marginBottom: 10 }}>
          {tracks.songName && (tracks.imported || otherSong) && <div style={{ fontSize: TYPE.sm, color: C.text, overflowWrap: "anywhere" }}>{tracks.songName}{tracks.imported && <span style={{ color: C.dim }}> · from the Stem Splitter app</span>}</div>}
          {tracks.list.map((tr, i) => (
            <div key={i} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, fontSize: 12 }}>
              <span style={{ minWidth: 120, color: C.cyan }}>{tr.name}</span>
              {tracks.imported ? (
                <select value={tr.role} onChange={(ev) => setTracks((t) => ({ ...t, list: t.list.map((x, j) => (j === i ? { ...x, role: ev.target.value } : x)) }))} style={{ ...chip(C), padding: "2px 6px", background: C.raised }}>
                  {ROLES.map((r) => <option key={r} value={r}>{STEM_ROLE_NAMES[r]}</option>)}
                </select>
              ) : null}
              <button onClick={() => toggleSet(solo, setSolo, tr.role)} style={{ ...chip(C), padding: "2px 8px", color: solo.has(tr.role) ? C.amber : C.dim }}>S</button>
              <button onClick={() => toggleSet(mute, setMute, tr.role)} style={{ ...chip(C), padding: "2px 8px", color: mute.has(tr.role) ? C.red || C.amber : C.dim }}>M</button>
              <button onClick={() => saveBytes(encodeWav16([tr.L, tr.R || tr.L], tracks.sampleRate), `${base}-${tr.role}.wav`, "audio/wav")} style={{ ...chip(C), padding: "2px 8px" }}><Ico n="download" /> WAV</button>
            </div>
          ))}
          <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: TYPE.xs }}>
            <button onClick={play} style={{ ...chip(C), padding: "4px 12px", color: playing ? C.green : C.amber }}>{playing ? <><Ico n="stop" />{" Stop"}</> : <><Ico n="play" />{" Play stems"}</>}</button>
            <span style={{ color: C.dim }}>{fmt(pos)} · S = solo · M = mute (live)</span>
            {tracks.imported && <button onClick={() => analyse(tracks)} disabled={!!busy} style={{ ...chip(C), padding: "4px 12px", color: C.green }}><Ico n="perform" /> Chart these stems</button>}
            {tracks.device && <span style={{ color: C.dim }}>separated on {tracks.device === "webgpu" ? "GPU" : "CPU"}{tracks.compact ? " · low-memory model" : ""}{tracks.fast ? " · faster" : ""}{tracks.offsetSec ? ` · section from ${fmt(tracks.offsetSec)}` : ""}</span>}
          </div>
          {!!tabTracks.length && (
            <div data-stem-tab="" style={{ display: "grid", gap: 4, borderTop: `1px solid ${C.border}`, paddingTop: 8, fontSize: TYPE.xs, color: C.dim }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                <button onClick={writeTab} disabled={!!busy || !tabPick} title="every note + the string it's on, as an editable tab chart, read from one separated track (ML note model ≈ 25 MB, downloaded once; runs on this device)"
                  style={{ ...chip(C), padding: "4px 12px", color: C.green, borderColor: gtab ? C.green : C.border }}><Ico n="guitar" /> Guitar → Tab (ML)</button>
                <label style={{ display: "flex", alignItems: "center", gap: 6 }}>from
                  <select value={tabFrom} onChange={(ev) => setTabFrom(ev.target.value)} disabled={!!busy} aria-label="Track to write the tab from" style={{ ...chip(C), padding: "3px 8px", background: C.raised, maxWidth: 260 }}>
                    <option value="auto">{tabAuto ? `Auto: ${tabAuto.roles.map(tabRoleName).join(" + ")}` : "Pick a track"}</option>
                    {tabTracks.map((tr) => <option key={tr.i} value={String(tr.i)}>{tr.name || tabRoleName(tr.role)}</option>)}
                  </select>
                </label>
                {busy && gtabProg && <span style={{ color: C.cyan }}>{gtabProg.total ? `${gtabProg.done}/${gtabProg.total} × 10 s` : "loading the model"}<JobCancel C={C} model={window.TTP_GUITAR_MODEL} stall={gtabStall} label="the guitar model" /></span>}
              </div>
              {tabWhy && <div style={{ color: tabAuto && tabAuto.reason === "guitar" ? C.dim : C.amber, lineHeight: 1.5 }}>{tabWhy}</div>}
            </div>
          )}
        </div>
      )}

      {res && (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginBottom: 8 }}>
            {gtab && <button onClick={() => setTab("gtab")} style={{ ...chip(C), padding: "4px 10px", borderColor: showTab ? C.amber : C.border, color: showTab ? C.amber : C.dim }}>Guitar tab</button>}
            {res.charts.map((c) => (
              <button key={c.role} onClick={() => setTab(c.role)} title={partsFor(c.role) ? `score part: ${partsFor(c.role)}` : undefined} style={{ ...chip(C), padding: "4px 10px", borderColor: tab === c.role ? C.amber : C.border, color: tab === c.role ? C.amber : C.dim }}>{c.name}{partsFor(c.role) ? <span style={{ color: C.dim }}> · {partsFor(c.role).length > 22 ? partsFor(c.role).slice(0, 20) + "…" : partsFor(c.role)}</span> : null}</button>
            ))}
            {setVocab && <ChordVocabPicker C={C} value={vocab} onChange={setVocab} sixNine={sixNine} onSixNine={setSixNine} disabled={!!busy} />}
            <ChordModelToggle C={C} on={chordML} onToggle={() => setChordML(!chordML)} disabled={!!busy} />
            <button onClick={saveAllParts} disabled={!!busy} title="every chart as files in one zip: MusicXML + MIDI + CSMPN per part, AlphaTex tab for guitar and bass, a full score and a multi-track MIDI" style={{ ...chip(C), padding: "4px 12px", color: C.green }}><Ico n="download" /> All parts (zip)</button>
            <button onClick={sendPartsToPro} disabled={!!busy} title="open the band chart in Chord Sheet Maker Pro and file every instrument's chart in its song library" style={{ ...chip(C), padding: "4px 12px", color: C.cyan }}>→ Chord Sheet Maker Pro (all parts)</button>
          </div>
          {vsScore && <StemsVsScore C={C} rows={vsScore} name={linkName} />}
          <TempoBarsPanel C={C} bg={bg} label="TEMPO & BARS · shared by every stem chart" canFindBars={!!tracks}
            onFindBars={() => { if (!tracks) return; bg.findBars(stemMono(tracks.list), tracks.sampleRate); }} />
          {!res.charts.length && <div style={{ fontSize: TYPE.xs, color: C.dim }}>No instrument produced a chart.</div>}
          {chart && chart.kind === "notes" && (
            chart.notes.length ? <StaffView events={chart.notes.map((n) => ({ label: n.note, midi: n.midi, startSec: n.startSec, durSec: n.durSec }))} activeIdx={-1} C={C} useSharp={useSharp} />
              : <div style={{ fontSize: TYPE.xs, color: C.dim }}>No clear notes in this stem.</div>
          )}
          {bandNote && chart && chart.role === "band" && <div role="status" style={{ fontSize: 12, color: C.dim, marginBottom: 8 }}>{bandNote}</div>}
          {chartScore && (
            <ChartPanel score={chartScore} vocabPicker={false} title={`${base} — ${chart.name}`} meta={`${chartScore.bars.length} bars · ♩=${bg.grid.follow ? "~" + Math.round(bpm) : +bpm.toFixed(1)} · ${chart.name}`}
              C={C} useSharp={useSharp} overrides={ovr[chart.role] || {}} setOverrides={(f) => setOvr((o) => ({ ...o, [chart.role]: typeof f === "function" ? f(o[chart.role] || {}) : f }))} selKey="" onPick={() => {}} />
          )}
          {chart && chart.kind === "drums" && (
            <DrumChartView C={C} hits={chart.hits} model={chart.model} timeline={bg.grid.timeline} bpm={bpm} bpb={bpb} base={base} fullKit={fullKit} note={drumNote}>
                <button onClick={() => { const v = !drumML; setDrumML(v); try { localStorage.setItem("ttp:drumModel", v ? "1" : "0"); } catch (_) {} }} title="read the drums with the drum model (Magenta Onsets & Frames drums, trained on real kits): kick · snare · toms · hi-hat · ride · crash with velocities — a 4.9 MB download the first time"
                style={{ ...chip(C), padding: "4px 12px", borderColor: drumML ? C.green : C.border, color: drumML ? C.green : C.dim }}>{drumML ? <><Ico n="drums" />{" drum model ✓"}</> : <><Ico n="drums" />{" drum model"}</>}</button>
              {!drumML && <button onClick={() => { const v = !fullKit; setFullKit(v); try { localStorage.setItem("ttp:fullKit", v ? "1" : "0"); } catch (_) {} }} title="re-chart the stems to name toms, open hi-hat, crash and ride (else kick · snare · hi-hat)"
                style={{ ...chip(C), padding: "4px 12px", borderColor: fullKit ? C.green : C.border, color: fullKit ? C.green : C.dim }}>{fullKit ? "full kit ✓" : "full kit"}</button>}
            </DrumChartView>
          )}
        </>
      )}
      {/* outside the charts block: re-charting (chord names, song key) must not drop the tab's tuning and edits */}
      {gtab && (
        <GuitarTabPanel C={C} useSharp={useSharp} hidden={!showTab} gtrNotes={gtab.notes} gtrOnset={gtab.onset} bg={bg} bpb={bpb} name={base} from={gtab.label}
          linkedNow={link && !(tracks && tracks.offsetSec) ? link : null} linkParts={linkParts} linkFollow={linkFollow} setLinkFollow={setLinkFollow} onSeek={onSeek} fmt={fmt} onStart={stop}
          getAudio={() => ({ samples: gtab.pcm, sr: 16000 })} getBuffer={gtabBuffer} onScore={(v) => { gtabScore.current = v; }} />
      )}
      {showTab && link && tracks && !!tracks.offsetSec && <div style={{ fontSize: TYPE.xs, color: C.dim, marginBottom: 8 }}>This is a split of one section. Split the whole song to take the strings from the linked score.</div>}
    </div>
  );
}

/* The drum chart — a groove grid on the recording's beat grid + MIDI / MusicXML / tab downloads.
 * Shared by the stems panel (the drums stem) and the Audio panel's 🥁 Drums reading. `hits` are on
 * the recording's clock ([{ t, type, velocity? }]); `timeline` is the shared beat grid, read from its
 * bar 1; `model` = the drum model read them (its velocities go into the MIDI). Toggles come as children. */
/* bytes → a downloaded file (Blob + anchor) */
function _downloadBytes(bytes, filename, mime) {
  try {
    const url = URL.createObjectURL(new Blob([bytes], { type: mime })), a = document.createElement("a");
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  } catch (_) { /* nothing to save to */ }
}
function DrumChartView({ C, hits, model, timeline, bpm, bpb, base, fullKit, note, children }) {
  /* every hit placed on the recording's beat grid (the timeline follows a live take's tempo), from bar 1:
   * the grid, the MIDI, the notation and the tab all read these beats (a fixed ♩ drifted off the music) */
  const placed = useMemo(() => (hits || []).map((h) => ({ ...h, beat: timelineBeatsAt(timeline, h.t) })).filter((h) => isFinite(h.beat) && h.beat > -0.1), [hits, timeline]);
  const groove = useMemo(() => drumPattern(placed, { bpm, beatsPerBar: bpb }), [placed, bpm, bpb]);
  const beatHits = () => placed.map((h) => ({ type: h.type, beat: h.beat }));
  if (!hits || !hits.length) return <div style={{ fontSize: TYPE.xs, color: C.dim }}>No drum hits found in this recording.{note ? " " + note : ""}</div>;
  return (
    <div>
      <div className="tdp-scroll" style={{ display: "grid", gap: 8, maxHeight: 360, overflow: "auto", fontFamily: "'Space Mono', monospace", fontSize: TYPE.xs }}>
        {groove.bars.map((b) => (
          <div key={b.number} style={{ display: "grid", gridTemplateColumns: "28px 1fr", gap: 2 }}>
            <span style={{ color: C.dim, gridRow: "span 9" }}>{b.number}</span>
            {[["C", b.crash], ["R", b.ride], ["O", b.openHat], ["H", b.hat], ["S", b.snare], ["T1", b.tomHigh], ["T2", b.tomMid], ["FT", b.tomLow], ["K", b.kick]].filter(([lab, row]) => row && (/[HSK]/.test(lab[0]) && lab.length === 1 || row.includes("x"))).map(([lab, row]) => (
              <span key={lab} style={{ letterSpacing: 2, color: lab === "K" ? C.amber : lab === "S" ? C.amber : C.dim }}>{lab} {row.replace(/(.{4})/g, "$1 ").trim()}</span>
            ))}
          </div>
        ))}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        <button onClick={() => _downloadBytes(fullKit || model ? drumKitToMidi(placed, { bpm }) : drumHitsToMidi(placed, { bpm }), `${base}-drums.mid`, "audio/midi")} style={{ ...chip(C), padding: "4px 12px" }}><Ico n="download" /> Drums MIDI</button>
        <button onClick={() => _downloadBytes(new TextEncoder().encode(drumHitsToMusicXML(beatHits(), { beatsPerBar: bpb, tempo: bpm, title: `${base} — drums` })), `${base}-drums.musicxml`, "application/vnd.recordare.musicxml+xml")}
          title="a percussion staff: hands stems-up, feet stems-down, GM drum sounds — opens in MuseScore / Sibelius / Dorico" style={{ ...chip(C), padding: "4px 12px" }}><Ico n="download" /> Drum notation (MusicXML)</button>
        <button onClick={() => _downloadBytes(new TextEncoder().encode(drumHitsToAsciiTab(beatHits(), { beatsPerBar: bpb, title: `${base} — drums` })), `${base}-drums.txt`, "text/plain")}
          style={{ ...chip(C), padding: "4px 12px" }}><Ico n="download" /> Drum tab (.txt)</button>
        {children}
      </div>
      <div style={{ fontSize: TYPE.xs, color: C.dim, marginTop: 6 }}>{model
        ? <>C crash · R ride · H hi-hat (open or closed) · S snare · T2 toms (one class) · K kick, sixteenths per beat. Read by the drum model (Magenta Onsets &amp; Frames drums, trained on real kits); the MIDI keeps each hit's velocity. Measured on held-out E-GMD drums: kick, snare, hi-hat ≈ 78 % F1, toms 94 %, cymbals 54 % — soft ghost notes are still often missed.{note ? " " + note : ""}</>
        : <>C crash · R ride · O open hi-hat · H hi-hat · S snare · T1/T2/FT toms · K kick, sixteenths per beat. Soft ghost notes are left out. Full kit names toms / open hat / crash / ride (measured on a rendered kit; on real drums it misreads many snares — the drum model is better).{note ? " " + note : ""}</>}</div>
    </div>
  );
}

/* ChordReview — SynHarmonics v2 §7 "primary tier + on-demand overlay", with BATCH review.
 * The chart shows ONE label per chord (de-emphasised when the decoder is unsure); this strip
 * lists only the uncertain chords (`ambiguous`: calibrated prob < 0.4 — on the benchmark those
 * are right less than half the time), each with ▶ seek-to-listen and its candidates (the
 * detected label + the decoder's ranked alternatives) as a radio choice. Batch controls:
 * Select all / Clear, Commit selected, Commit all — a commit applies each row's chosen
 * candidate via the pure engine `commitChordChoices`. ⚡ Auto commits the decoder's own best
 * choice for every uncertain chord automatically (`autoResolveChords`); those rows stay
 * listed as "auto" so the choice can still be audited or changed. Pure presentational. */
/* CORRECTION LOG (per device). Every review-list choice / confirm / delete is kept as a labelled
 * example (engine correctionsFromCommit / correctionsFromRemoval) under `ttp:corrections:v1`, capped
 * at 3000 records. correctionPatterns turns it into the confusions that RECUR, so a systematic
 * mistake is visible (and exportable for the engine work) instead of being met song after song. */
const CORR_KEY = "ttp:corrections:v1";
const _corrListeners = new Set();
function corrLoad() { try { const v = JSON.parse(localStorage.getItem(CORR_KEY) || "[]"); return Array.isArray(v) ? v : []; } catch (_) { return []; } }
function corrLog(records) {
  if (!records || !records.length) return;
  try { localStorage.setItem(CORR_KEY, JSON.stringify(appendCorrections(corrLoad(), records.map((r) => ({ ...r, ts: Date.now() }))))); } catch (_) {}
  for (const f of _corrListeners) { try { f(); } catch (_) {} }
}
function corrClear() { try { localStorage.removeItem(CORR_KEY); } catch (_) {} for (const f of _corrListeners) { try { f(); } catch (_) {} } }
function CorrectionsNote({ C }) {
  const [log, setLog] = useState(corrLoad);
  useEffect(() => { const f = () => setLog(corrLoad()); _corrListeners.add(f); return () => _corrListeners.delete(f); }, []);
  const changed = log.filter((r) => r.kind !== "confirm");
  if (!changed.length) return null;
  const pats = correctionPatterns(log), sys = pats.filter((p) => p.systematic);
  const top = sys[0] || pats[0];
  const exportLog = () => {
    const blob = new Blob([JSON.stringify({ v: 1, exported: new Date().toISOString(), records: log, patterns: pats }, null, 1)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "chord-corrections.json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  const clear = () => { const keep = corrLoad(); corrClear(); showToast({ text: "Correction log cleared.", action: { label: "Undo", fn: () => { try { localStorage.setItem(CORR_KEY, JSON.stringify(keep)); } catch (_) {} for (const f of _corrListeners) f(); } } }); };
  return (
    <div style={{ fontSize: TYPE.xs, color: C.dim, margin: "4px 0 8px", lineHeight: 1.5 }} data-corrections>
      <Ico n="write" /> Your corrections on this device: <b style={{ color: C.text }}>{changed.length}</b>
      {top && <> · most common: <b style={{ color: sys.length ? C.amber : C.text }}>{top.describe}</b> ({top.count}×{top.songs > 1 ? `, ${top.songs} songs` : ""}{top.examples.length ? `, e.g. ${top.examples.slice(0, 2).join(", ")}` : ""})</>}
      {sys.length ? <> — a pattern the reader keeps getting wrong.</> : null}{" "}
      <button onClick={exportLog} style={{ ...chip(C), padding: "1px 8px" }} aria-label="Export the correction log"><Ico n="download" /> Export</button>{" "}
      <button onClick={clear} style={{ ...chip(C), padding: "1px 8px" }} aria-label="Clear the correction log">Clear</button>
    </div>
  );
}

function ChordReview({ events, C, fmt, onSeek, onCommit, auto, onAuto, onRemove, onMergeShort, beatSec, scoreWord = "score" }) {
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(() => new Set());
  const [choice, setChoice] = useState({});                 // row index → chosen candidate symbol
  useEffect(() => { setSel(new Set()); setChoice({}); }, [events]);
  const rows = (events || []).map((e, i) => ({ e, i })).filter(({ e }) => e && (e.ambiguous || e.autoResolved) && Array.isArray(e.alternatives));
  const scored = (events || []).filter((e) => e && typeof e.prob === "number").length;
  const pct = (p) => `${Math.round(100 * (p || 0))}%`;
  const autoBtn = onAuto ? (
    <button onClick={onAuto} title="Auto: every uncertain chord takes the decoder's best match automatically (still listed here, so you can change it)"
      style={{ ...chip(C), padding: "2px 10px", borderColor: auto ? C.green : C.border, color: auto ? C.green : C.dim }}>{auto ? <><Ico n="bolt" />{" Auto ✓"}</> : <><Ico n="bolt" />{" Auto"}</>}</button>
  ) : null;
  // chords shorter than a beat — almost always a passing note / drum hit read as a chord
  const shortN = beatSec ? (events || []).filter((e) => e && e.durSec < 0.95 * beatSec && !e.reviewed).length : 0;
  const mergeBtn = onMergeShort && shortN ? (
    <button onClick={onMergeShort} title="delete every chord shorter than one beat — the chord before each rings on"
      style={{ ...chip(C), padding: "2px 10px", color: C.amber }}>⇤ Merge {shortN} chord{shortN === 1 ? "" : "s"} shorter than a beat</button>
  ) : null;
  if (!rows.length) {
    return scored ? <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: TYPE.xs, color: C.dim, marginBottom: 8 }}>{autoBtn}<span>✓ All {scored} chords decoded with confidence — none to review.</span>{mergeBtn}</div> : null;
  }
  const pending = rows.filter(({ e }) => e.ambiguous).length, autoN = rows.length - pending;
  // a linked sheet on "Sheet": the rows are the sheet's chords where the recording sounds different
  const sheetRows = rows.length > 0 && rows.every(({ e }) => e.fromSheet);
  const shown = open ? rows : rows.slice(0, 6);
  const allSel = rows.every(({ i }) => sel.has(i));
  const toggle = (i) => setSel((s0) => { const n = new Set(s0); n.has(i) ? n.delete(i) : n.add(i); return n; });
  const pick = (i, sym) => { setChoice((c) => ({ ...c, [i]: sym })); setSel((s0) => new Set(s0).add(i)); };
  const commit = (idx) => onCommit(idx.map((i) => ({ index: i, symbol: choice[i] != null ? choice[i] : events[i].symbol })));
  return (
    <div style={{ border: `1px dashed ${(pending ? C.amber : C.green)}66`, borderRadius: 12, padding: "8px 10px", marginBottom: 10, background: `${pending ? C.amber : C.green}0d` }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, fontSize: TYPE.xs, marginBottom: 6 }}>
        {autoBtn}
        <span style={{ color: pending ? C.amber : C.green }}>
          {pending ? (sheetRows
            ? <><Ico n="listen" /> The recording sounds different from your sheet in <b>{pending}</b> place{pending === 1 ? "" : "s"} — listen; your sheet's chord stays unless you pick the other.</>
            : <><Ico n="warn" /> <b>{pending}</b> of {scored || events.length} chords uncertain — listen, choose, commit.</>) : null}
          {autoN ? <>{pending ? " · " : ""}<Ico n="bolt" /> <b>{autoN}</b> auto-resolved with the best match — change any below.</> : null}
        </span>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
        <button onClick={() => setSel(allSel ? new Set() : new Set(rows.map(({ i }) => i)))} style={{ ...chip(C), padding: "2px 10px" }}>{allSel ? "☐ Clear" : "☑ Select all"}</button>
        <button onClick={() => commit([...sel])} disabled={!sel.size} style={{ ...chip(C), padding: "2px 10px", color: sel.size ? C.amber : C.dim, opacity: sel.size ? 1 : 0.6 }}>✓ Commit selected ({sel.size})</button>
        <button onClick={() => commit(rows.map(({ i }) => i))} style={{ ...chip(C), padding: "2px 10px", color: C.green }}>✓✓ Commit all ({rows.length})</button>
        {onRemove && <button onClick={() => onRemove([...sel])} disabled={!sel.size} title="delete the selected chords — the chord before each one rings on through its time"
          style={{ ...chip(C), padding: "2px 10px", color: sel.size ? C.red : C.dim, opacity: sel.size ? 1 : 0.6 }}><Ico n="close" /> Delete selected ({sel.size})</button>}
        {mergeBtn}
      </div>
      <div style={{ display: "grid", gap: 6 }}>
        {shown.map(({ e, i }) => {
          const cur = choice[i] != null ? choice[i] : e.symbol;
          const cands = [{ symbol: e.symbol, prob: e.prob, sheet: !!e.fromSheet }, ...e.alternatives];
          return (
            <div key={i} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, fontSize: 12 }}>
              <input type="checkbox" checked={sel.has(i)} onChange={() => toggle(i)} aria-label={`select chord at ${fmt(e.startSec)}`} />
              <button onClick={() => onSeek(e.startSec)} title="play from here" style={{ ...chip(C), padding: "2px 8px" }}><Ico n="play" /> {fmt(e.startSec)}</button>
              <span title="how long this chord lasts" style={{ fontSize: TYPE.xs, color: beatSec && e.durSec < 0.95 * beatSec ? C.amber : C.dim, minWidth: 34 }}>{e.durSec < 10 ? e.durSec.toFixed(1) : Math.round(e.durSec)}s</span>
              {e.autoResolved ? <span style={{ fontSize: TYPE.xs, color: C.green }}>auto</span> : null}
              {cands.map((a) => (
                <button key={a.symbol} onClick={() => pick(i, a.symbol)} title={a.symbol === e.symbol ? `keep ${a.symbol}` : `use ${a.symbol}`}
                  style={{ ...chip(C), padding: "2px 8px", fontFamily: "'Space Mono', monospace", fontWeight: a.symbol === cur ? 700 : 400, color: a.symbol === cur ? C.amber : C.dim, borderColor: a.symbol === cur ? C.amber : C.border }}>
                  {a.symbol} <span style={{ fontWeight: 400, color: a.fromScore || a.sheet ? C.cyan : C.dim }}>{a.sheet ? <><Ico n="page" />{" your sheet"}</> : a.fromScore ? <><Ico n="page" />{` ${scoreWord}`}</> : a.heard ? <><Ico n="listen" />{` heard ${pct(a.prob)}`}</> : pct(a.prob)}</span>
                </button>
              ))}
              {onRemove && <button onClick={() => onRemove([i])} title="delete this chord — the chord before it rings on through its time" aria-label={`delete chord at ${fmt(e.startSec)}`}
                style={{ ...chip(C), padding: "2px 8px", color: C.red }}><Ico n="close" /></button>}
            </div>
          );
        })}
      </div>
      {rows.length > 6 ? <button onClick={() => setOpen((v) => !v)} style={{ ...chip(C), padding: "2px 10px", marginTop: 6 }}>{open ? "show fewer" : `show all ${rows.length}`}</button> : null}
    </div>
  );
}
/* ---- SECTION EDITOR — the song's structure, correctable in seconds ---------
 * Pure presentational: rows in, callbacks out. Each row is a section — tap the ▶ to
 * hear where it starts (the whole point: verify a boundary without scrubbing), type
 * over the name, nudge the boundary a bar either way, or merge it into the one above.
 * The bar numbers come from the panel's ♩=/meter, i.e. the same grid the chart uses,
 * so "Chorus @ bar 33" means bar 33 of the chart you're looking at.
 * The playhead row is highlighted, so during playback the list doubles as a map. */
function SectionEditor({ C, sections, names, barOf, pos, dur, busy, sens, onSens, onDetect, onRename, onRemove, onNudge, onAddAt, onSeek, fmt, useLyr, onUseLyr, lyrInfo }) {
  const active = sections.findIndex((s) => pos >= s.startSec && pos < s.endSec);
  return (
    <div style={{ marginBottom: 14, border: `1px solid ${C.border}`, borderRadius: 12, padding: "10px 12px", background: C.raised }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: sections.length ? 8 : 0 }}>
        <span style={{ fontSize: TYPE.xs, letterSpacing: 2, color: C.dim }}>SECTIONS</span>
        <button onClick={onDetect} disabled={busy} title="find the song's structure in the audio (self-similarity + novelty), then correct it here"
          style={{ ...chip(C), padding: "4px 12px", borderColor: sections.length ? C.green : C.amber, color: busy ? C.dim : sections.length ? C.green : C.amber }}>
          {busy ? "listening…" : sections.length ? <><Ico n="loop" />{" Re-detect"}</> : <><Ico n="search" />{" Detect sections"}</>}</button>
        <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
          {["coarse", "balanced", "fine"].map((k) => (
            <button key={k} onClick={() => onSens(k)} disabled={busy} title="how finely to cut the song — structure is subjective, so this is yours to set"
              style={{ ...chip(C), padding: "3px 8px", borderColor: sens === k ? C.amber : C.border, color: sens === k ? C.amber : C.dim }}>{SECTION_SENSITIVITY[k].label}</button>
          ))}
        </span>
        <button onClick={() => onAddAt(pos)} title="start a new section at the playhead (also how you enter a structure you looked up elsewhere)"
          style={{ ...chip(C), padding: "4px 10px" }}>＋ Add at {fmt(pos)}</button>
        {onUseLyr && <button onClick={() => onUseLyr(!useLyr)} aria-pressed={!!useLyr} disabled={busy}
          title="use timed lyrics (a linked score's, or the lyric sheet aligned in the chart's Lyrics view) to name the sections: repeated words = chorus, new words = verse, no singing = intro / instrumental / outro"
          style={{ ...chip(C), padding: "4px 10px", ...(useLyr ? activeToggle(C) : inactiveToggle(C)) }}>{useLyr ? "✓ " : ""}Use lyrics</button>}
      </div>
      {useLyr && lyrInfo && <div style={{ fontSize: TYPE.xs, color: C.dim, marginBottom: 6 }}>
        Named from {lyrInfo.lines} lyric lines in {lyrInfo.from}{lyrInfo.labelled ? " (the sheet's own section names)" : ""} — check the boundaries with <Ico n="play" />.</div>}
      {useLyr && !lyrInfo && sections.length > 0 && <div style={{ fontSize: TYPE.xs, color: C.dim, marginBottom: 6 }}>
        Named from the audio only. Paste the lyrics in the chart's Lyrics view and align them, or link a score with lyrics, then <Ico n="loop" /> Re-detect: repeated words mark the chorus.</div>}
      {sections.length > 0 && (
        <div className="tdp-scroll" style={{ maxHeight: 260, overflow: "auto" }}>
          {sections.map((s, i) => (
            <div key={i} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, padding: "4px 0", borderTop: i ? `1px solid ${C.border}` : "none",
              background: i === active ? `${C.amber}14` : "transparent" }}>
              <button onClick={() => onSeek(s.startSec)} title="play the stem from here"
                style={{ ...chip(C), padding: "2px 8px", color: i === active ? C.amber : C.cyan, borderColor: i === active ? C.amber : C.border }}><Ico n="play" /></button>
              <span style={{ fontFamily: "'Space Mono', monospace", fontSize: TYPE.xs, color: C.dim, minWidth: 42 }}>{fmt(s.startSec)}</span>
              <input value={s.label} onChange={(e) => onRename(i, e.target.value)} aria-label={`section ${i + 1} name`}
                style={{ width: 108, background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, padding: "3px 6px", fontSize: 12, fontFamily: "inherit" }} />
              <select value="" onChange={(e) => { if (e.target.value) onRename(i, e.target.value); }} aria-label="preset name"
                style={{ ...chip(C), padding: "3px 4px", background: C.raised, cursor: "pointer", width: 34 }}>
                <option value="">▾</option>
                {names.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
              <span style={{ fontSize: TYPE.xs, color: C.dim, minWidth: 76 }}>bar {barOf(s.startSec)}–{Math.max(barOf(s.startSec), barOf(s.endSec) - 1)}</span>
              <span style={{ fontSize: TYPE.xs, color: C.dim, minWidth: 30 }}>{Math.round(s.endSec - s.startSec)}s</span>
              {i > 0 && <>
                <button onClick={() => onNudge(i, -1)} title="move this boundary one bar earlier" style={{ ...chip(C), padding: "2px 7px" }}><Ico n="left" /></button>
                <button onClick={() => onNudge(i, 1)} title="move this boundary one bar later" style={{ ...chip(C), padding: "2px 7px" }}><Ico n="right" />|</button>
                <button onClick={() => onRemove(i)} title="merge into the section above" style={{ ...chip(C), padding: "2px 7px", color: C.red }}>⤒</button>
              </>}
              {s.letter && s.letter !== "?" && <span title="repetition group — sections sharing a letter were detected as the same part"
                style={{ fontSize: TYPE.xs, color: C.dim, border: `1px solid ${C.border}`, borderRadius: 999, padding: "0 6px" }}>{s.letter}</span>}
            </div>
          ))}
        </div>
      )}
      <div style={{ fontSize: TYPE.xs, color: C.dim, marginTop: 8, lineHeight: 1.6 }}>
        Boundaries come from the recording (repetition + novelty){useLyr && lyrInfo ? <>, moved to where the lyric lines start; the NAMES come from the words (repeated lines = chorus, new lines = verse, no singing = intro / instrumental / outro)</> : <>; the NAMES are the pop template (most-repeated + loudest = chorus)</>}, so treat them as a first draft. Labels ride into <b>CSMPN</b>/<b>ChordSlashML</b>/<b>MusicXML</b> and the Pro handoff. On an isolated stem you get the STEM's structure — where that instrument plays.
      </div>
    </div>
  );
}

/* ---- presentational helpers ---------------------------------------------- */
/* ---- toasts: inline messages + Undo (UX review #13, 2026-11-27) -----------------------------
 * Replaces window.alert / window.confirm. showToast({ text, tone, action, onCommit, ms }) adds one;
 * ToastHost (mounted once in the app root) shows them. A toast ENDS in one of two ways:
 *  - its action is tapped (e.g. Undo)  → action.fn() runs, onCommit does NOT;
 *  - it times out or is closed (✕)     → onCommit() runs.
 * So a delete is "hide now, really delete in onCommit", and Undo just un-hides. If the page closes
 * before a toast ends, onCommit never runs — the safe direction: nothing is lost. */
const _toastSubs = new Set();
let _toastSeq = 0;
function showToast(t) {
  const toast = { id: ++_toastSeq, tone: "info", ms: t && t.action ? 8000 : 6000, ...t };
  _toastSubs.forEach((f) => f(toast));
  return toast.id;
}
function ToastHost({ C }) {
  const [list, setList] = useState([]);
  const timers = useRef(new Map());
  const live = useRef(new Map());   // id → toast; side effects run from here, never inside a state updater
  const end = (id, how) => {
    const t = live.current.get(id); if (!t) return;
    live.current.delete(id);
    const tm = timers.current.get(id); if (tm) clearTimeout(tm); timers.current.delete(id);
    setList((l) => l.filter((x) => x.id !== id));
    try { const r = how === "action" ? t.action && t.action.fn && t.action.fn() : t.onCommit && t.onCommit(); if (r && r.catch) r.catch((e) => console.error(e)); }
    catch (e) { console.error(e); }
  };
  useEffect(() => {
    const add = (t) => {
      const ids = [...live.current.keys()]; if (ids.length >= 3) end(ids[0], "close");   // at most 3; the oldest ends (commits)
      live.current.set(t.id, t);
      setList((l) => [...l.filter((x) => live.current.has(x.id)), t]);
      if (t.ms > 0) timers.current.set(t.id, setTimeout(() => end(t.id, "timeout"), t.ms));
    };
    _toastSubs.add(add);
    return () => { _toastSubs.delete(add); };
  }, []); // eslint-disable-line
  if (!list.length) return null;
  const col = (tone) => (tone === "error" ? C.red : tone === "ok" ? C.green : C.border);
  return (
    <div className="no-print tdp-toasts" aria-live="polite" style={{ position: "fixed", left: 0, right: 0, bottom: "calc(16px + env(safe-area-inset-bottom, 0px))", zIndex: 60, display: "flex", flexDirection: "column", alignItems: "center", gap: 8, padding: "0 12px", pointerEvents: "none" }}>
      {list.map((t) => (
        <div key={t.id} role={t.tone === "error" ? "alert" : "status"} data-toast={t.tone}
          style={{ pointerEvents: "auto", maxWidth: 520, width: "100%", boxSizing: "border-box", display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", background: C.raised || C.panel, color: C.text, border: `1px solid ${col(t.tone)}`, borderRadius: 16, boxShadow: "0 8px 28px rgba(0,0,0,.45)", fontSize: 13, lineHeight: 1.45 }}>
          <span style={{ flex: 1, minWidth: 0 }}>{t.text}</span>
          {t.action && <button onClick={() => end(t.id, "action")} style={{ ...toggle(C), flex: "none", padding: "6px 14px", ...activeToggle(C) }}>{t.action.label}</button>}
          <button aria-label="Dismiss" onClick={() => end(t.id, "close")} style={{ ...toggle(C), flex: "none", padding: "6px 10px" }}><Ico n="close" /></button>
        </div>
      ))}
    </div>
  );
}

/* UX review #13: a one-line text field asked in place (replaces window.prompt). Focused and selected on open;
 * Enter saves, Escape cancels; Save / Cancel buttons for touch. */
function InlineField({ C, label, initial, onSave, onCancel, saveLabel = "Save" }) {
  const [v, setV] = useState(initial || "");
  const inp = useRef(null);
  useEffect(() => { const el = inp.current; if (el) { try { el.focus(); el.select(); } catch (_) {} } }, []);
  return (
    <form role="group" aria-label={label} onSubmit={(e) => { e.preventDefault(); onSave(v); }}
      style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginTop: 8 }}>
      <label style={{ display: "flex", alignItems: "center", gap: 6, flex: "1 1 220px", fontSize: 12, color: C.dim }}>
        {label}
        <input ref={inp} value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); onCancel(); } }}
          style={{ flex: 1, minWidth: 0, background: C.raised, color: C.text, border: `1px solid ${C.border}`, borderRadius: 8, padding: "6px 8px", fontSize: 14, fontFamily: UI_FONT }} />
      </label>
      <button type="submit" style={{ ...toggle(C), flex: "none", padding: "6px 14px", ...activeToggle(C) }}>{saveLabel}</button>
      <button type="button" onClick={onCancel} style={{ ...toggle(C), flex: "none", padding: "6px 14px" }}>Cancel</button>
    </form>
  );
}

/* UX review #8: a panel's "how this works" prose, shown in full before a file is open and folded once one is */
function HowItWorks({ C, folded, children }) {
  const style = { fontSize: TYPE.xs, color: C.dim, marginTop: 8, lineHeight: 1.6 };
  return folded
    ? <details style={style}><summary style={{ cursor: "pointer" }}>How it works</summary>{children}</details>
    : <div style={style}>{children}</div>;
}

/* Waveform scrubber (redesign step 3): ~200 peaks of the recording drawn once as one SVG path; the played part is the
 * same path clipped, the playhead a 2 px line moved by transform. Tap / click anywhere to play from there; ← / → seek
 * 5 s. Section starts are ticks. Grows to fill its row (flex), so it wraps under the buttons on a phone. */
function WaveformScrubber({ peaks, dur, pos, onSeek, marks, fmt, C }) {
  const n = peaks ? peaks.length : 0;
  const d = useMemo(() => {
    if (!n) return "";
    let out = "";
    for (let i = 0; i < n; i++) { const h = Math.max(0.6, peaks[i] * 18); out += `M${i + 0.5} ${(20 - h).toFixed(2)}V${(20 + h).toFixed(2)}`; }
    return out;
  }, [peaks, n]);
  const wrap = useRef(null);
  const cid = useMemo(() => "tdpwave" + Math.random().toString(36).slice(2, 9), []);
  if (!n || !(dur > 0)) return null;
  const frac = Math.max(0, Math.min(1, (pos || 0) / dur));
  const at = (clientX) => { const r = wrap.current && wrap.current.getBoundingClientRect(); if (!r || !r.width) return; onSeek(Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * dur); };
  const label = fmt ? `${fmt(pos || 0)} of ${fmt(dur)}` : `${Math.round(pos || 0)} of ${Math.round(dur)} s`;
  return (
    <div ref={wrap} data-waveform role="slider" tabIndex={0} aria-label="Play from here (recording position)" aria-valuemin={0} aria-valuemax={Math.round(dur)} aria-valuenow={Math.round(pos || 0)} aria-valuetext={label}
      onClick={(e) => at(e.clientX)}
      onKeyDown={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); onSeek(Math.max(0, Math.min(dur - 0.05, (pos || 0) + (e.key === "ArrowLeft" ? -5 : 5)))); } }}
      style={{ position: "relative", flex: "1 1 220px", minWidth: 160, height: 44, cursor: "pointer", touchAction: "manipulation", borderRadius: 8, background: C.bg, border: `1px solid ${C.border}`, overflow: "hidden" }}>
      <svg viewBox={`0 0 ${n} 40`} preserveAspectRatio="none" width="100%" height="100%" aria-hidden="true" style={{ position: "absolute", inset: 0, display: "block" }}>
        <path d={d} stroke={C.border} strokeWidth="0.62" />
        <clipPath id={cid}><rect x="0" y="0" width={(frac * n).toFixed(2)} height="40" /></clipPath>
        <path d={d} stroke={C.amber} strokeWidth="0.62" clipPath={`url(#${cid})`} />
        {(marks || []).filter((t) => t > 0 && t < dur).map((t, i) => <line key={i} x1={(t / dur) * n} x2={(t / dur) * n} y1="0" y2="40" stroke={C.cyan} strokeWidth="0.4" strokeDasharray="2 2" />)}
      </svg>
      <div className="tdp-wave-head" aria-hidden="true" style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: 2, background: C.text, opacity: 0.85, transform: `translateX(${(frac * ((wrap.current && wrap.current.clientWidth) || 0)).toFixed(1)}px)` }} />
    </div>
  );
}

function SectionLabel({ children, C, style }) { return <div style={{ fontSize: TYPE.xs, letterSpacing: 2.5, color: C.dim, margin: "0 0 8px", ...style }}>{children}</div>; }
function Control({ label, children, C }) { return (<div><div style={{ fontSize: TYPE.xs, letterSpacing: 2, color: C.dim, marginBottom: 5 }}>{label}</div>{children}</div>); }
function Field({ k, v, C, color }) {
  return (<div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 12, padding: "8px 10px" }}>
    <div style={{ fontSize: TYPE.xs, letterSpacing: 2, color: C.dim }}>{k}</div>
    <div style={{ fontSize: 18, color: color || C.text, marginTop: 2 }}>{v}</div></div>);
}
function LedRow({ mask, labels, C, litColor, dbMask }) {
  return (<div style={{ display: "grid", gridTemplateColumns: "repeat(12,1fr)", gap: 4 }}>
    {Array.from({ length: 12 }).map((_, i) => {
      const lit = (mask >> i) & 1;
      const inDb = dbMask !== undefined ? (dbMask >> i) & 1 : null;
      const missing = inDb && !lit, extra = inDb === 0 && lit;
      const bg = lit ? litColor : missing ? "transparent" : C.bg;
      const border = missing ? `1px dashed ${C.red}` : extra ? `1px solid ${C.red}` : `1px solid ${C.border}`;
      return (<div key={i} className="led" style={{ textAlign: "center" }}>
        <div style={{ height: 22, borderRadius: 4, background: bg, border, boxShadow: lit ? `0 0 10px ${litColor}88` : "none" }} />
        <div style={{ fontSize: TYPE.xs, color: lit ? litColor : missing ? C.red : C.dim, marginTop: 3 }}>{labels[i]}</div></div>);
    })}
  </div>);
}

/* ---- inline style atoms --------------------------------------------------- */
const chip = (C) => ({ background: C.bg, border: `1px solid ${C.border}`, color: C.dim, borderRadius: 999, padding: "4px 10px", fontSize: TYPE.xs, cursor: "pointer", fontFamily: UI_FONT });
const toggle = (C) => ({ flex: 1, background: C.bg, border: `1px solid ${C.border}`, color: C.dim, borderRadius: 8, padding: "7px 4px", fontSize: 12, cursor: "pointer", fontFamily: UI_FONT });
/* the one main button on a screen: brand fill, dark text — the landing page's button */
const primary = (C) => ({ background: C.amber, border: `1px solid ${C.amber}`, color: C.bg, borderRadius: 12, padding: "12px 24px", fontSize: TYPE.md, fontWeight: 700, cursor: "pointer", fontFamily: UI_FONT });
const activeToggle = (C) => ({ borderColor: C.amber, color: C.amber, boxShadow: `inset 0 0 12px ${C.amber}22` });
/* the same keys, unselected: React DELETES a style key that disappears, and deleting borderColor under the `border`
 * shorthand drops the colour to the browser's default (white in dark mode) — the "visited tab" look (UX review #16) */
const inactiveToggle = (C) => ({ borderColor: C.border, boxShadow: "none" });
const stepper = (C) => ({ width: 30, background: C.bg, border: `1px solid ${C.border}`, color: C.text, borderRadius: 8, padding: "6px 0", fontSize: 14, cursor: "pointer", fontFamily: UI_FONT });
