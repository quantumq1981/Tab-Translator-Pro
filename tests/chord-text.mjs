// Chord text (ChordPro / chords-over-lyrics) → chord chart (chordTextToScore). Run: node chord-text.mjs
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { loadEngine } from "./bench/lib.mjs";
const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, "..");
const E = await loadEngine();
let fail = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const bars = (sc) => sc.bars.map((b) => (b.section ? `[${b.section}] ` : "") + b.events.map((e) => e.symbol).join(" ")).join(" | ");

const cow = `[Verse 1]
C        G
Here comes the sun
Am       F
And I say it's all right

[Chorus]
| C G | % | Am F |
N.C.`;
const a = E.chordTextToScore(cow, { title: "Sun" });
ok(a && bars(a) === "[Verse 1] C | G | Am | F | [Chorus] C G | C G | Am F | —", "chords over lyrics: one chord a bar, | bars, % repeats, N.C. line → " + (a && bars(a)));
ok(a.title === "Sun", "title carried");
ok(a.bars[4].events[1].beat === 2, "two chords in a 4/4 bar → beats 1 and 3");
ok(a.bars.every((b) => b.events.every((e) => e.symbol === "—" || e.midis.length >= 3)), "every chord is voiced");

const cp = `{title: Demo}
{soc}
[C]Here comes the [G]sun
[Am7]And I say [F]it's all right
[G_C]
{eoc}
{sot}
e|---3---|
{eot}`;
const b = E.chordTextToScore(cp);
ok(b && bars(b) === "[Chorus] C | G | Am7 | F | G C", "ChordPro: inline chords, compound beat, tab block skipped → " + (b && bars(b)));
ok(b.title === "Demo", "ChordPro {title} read");

ok(E.chordTextToScore("Add a cab, bad bee\nAce of the gem") === null, "plain lyrics → no chart");
ok(E.chordTextToScore("") === null && E.chordTextToScore(null) === null, "empty input → null");
const c = E.chordTextToScore("C\n| % |\nG\n| N.C. |\nN.C.\n[D Em_A]");
ok(c && bars(c) === "C | C | G | — | — | D | Em A", "a line of only % or N.C. bars, and a spaced bracket run → " + (c && bars(c)));
const tp = E.transposeScore(a, 2, true);
ok(tp.bars[0].events[0].symbol === "D", "chart transposes (written chords move as text)");

const ui = fs.readFileSync(path.join(repo, "TabDecoderPro.tsx"), "utf8");
ok(/chordTextToScore\(raw/.test(ui) && /CHORD CHART FROM THIS TEXT/.test(ui), "Lyrics import shows the chord chart");
if (fail) { console.log(`\n${fail} failed`); process.exit(1); } console.log("\nchord-text: all passed");
