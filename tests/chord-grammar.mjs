/* Family chord-name grammar (docs/CHORD-GRAMMAR.md) — Tab-Translator-Pro side.
 *  1. the block in engine.tsx and chord-grammar-cases.json hash to the pins in the doc
 *     (chord-sheet-maker-pro and chord-sheet-maker check the same pins against their own copies);
 *  2. the grammar reads every conformance case as written there (hand-written intervals);
 *  3. every chord-name reader in this engine agrees with the grammar, and every name the
 *     engine WRITES reads back as the chord it meant;
 *  4. when a sibling chord-sheet-maker-pro or chord-sheet-maker checkout exists, its generated
 *     grammar module holds the same bytes and its cases and doc are identical. */
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto"; import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { loadEngine } from "./bench/lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, "..");
const E = await loadEngine();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const START = "/* >>> CHORD-NAME GRAMMAR v1 >>>", END = "/* <<< CHORD-NAME GRAMMAR v1 <<< */";
const block = (t) => { const a = t.indexOf(START), b = t.indexOf(END); return a < 0 || b < a ? null : t.slice(a, b + END.length); };

/* ---- 1. pins ---- */
const doc = fs.readFileSync(path.join(repo, "docs/CHORD-GRAMMAR.md"), "utf8");
const pins = [...doc.matchAll(/`([0-9a-f]{64})`/g)].map((m) => m[1]);
const engineSrc = fs.readFileSync(path.join(repo, "engine.tsx"), "utf8");
const myBlock = block(engineSrc);
const casesText = fs.readFileSync(path.join(repo, "chord-grammar-cases.json"), "utf8");
ok(myBlock && sha(myBlock) === pins[0], `engine.tsx grammar block sha256 ${myBlock && sha(myBlock)} ≠ pin ${pins[0]} (docs/CHORD-GRAMMAR.md)`);
ok(sha(casesText) === pins[1], `chord-grammar-cases.json sha256 ${sha(casesText)} ≠ pin ${pins[1]}`);
ok(engineSrc.split(START).length === 2, "exactly one grammar block in engine.tsx");
// the block is plain, app-free JS: it must run on its own (as chord-sheet-maker-pro runs it)
const box = {}; vm.createContext(box);
try { vm.runInContext(`(function(){'use strict';\n${myBlock}\nglobalThis.G = CHORD_GRAMMAR;})()`, box); } catch (e) { ok(false, "grammar block runs stand-alone: " + e.message); }
ok(box.G && typeof box.G.parse === "function", "stand-alone block exposes CHORD_GRAMMAR");

/* ---- 2. conformance cases ---- */
const D = JSON.parse(casesText);
const reading = (G, n) => { const p = G.parse(n); if (p.noChord) return "NC"; if (!p.ok) return null;
  return [p.root, [...p.intervals].map((x) => x % 12).sort((a, b) => a - b), p.bassPc != null ? p.bass : null]; };
for (const G of [E.CHORD_GRAMMAR, box.G]) {
  for (const [n, want] of D.cases) ok(JSON.stringify(reading(G, n)) === JSON.stringify(want), `case ${JSON.stringify(n)}: ${JSON.stringify(reading(G, n))} want ${JSON.stringify(want)}`);
  for (const n of D.strict) ok(!G.isChord(n, { strict: true }), `strict mode rejects ${JSON.stringify(n)}`);
  for (const [n, w] of D.format) ok(G.format(n) === w, `format ${n} → ${G.format(n)}, want ${w}`);
  for (const [n, w] of D.formatUnicode) ok(G.format(n, { unicode: true }) === w, `format unicode ${n} → ${G.format(n, { unicode: true })}, want ${w}`);
}
// strict accepts every uppercase, space-free valid case too
for (const [n, want] of D.cases) if (Array.isArray(want) && /^[A-G]/.test(n) && !/\s/.test(n) && !/^[A-G][#b]?o$/.test(n)) ok(E.isChordName(n, { strict: true }), `strict mode accepts ${n}`);

/* ---- 3. this engine's readers agree with the grammar ---- */
const valid = D.cases.filter(([, w]) => Array.isArray(w)).map(([n]) => n);
for (const [n] of D.cases) {
  const g = E.parseChordName(n), v = E.parseChordSymbolForVoicings(n);
  ok(JSON.stringify(g) === JSON.stringify(v), `parseChordSymbolForVoicings(${n}) = the grammar`);
  ok(E.isChordToken(n) === E.isChordName(n, { strict: true }), `isChordToken(${n}) = strict grammar`);
  const s = E._parseSym(n);
  if (g.ok) ok(s.pc === g.rootPc && (s.bassPc ?? null) === g.bassPc, `_parseSym(${n}) root/bass = grammar`);
  else ok(s.pc == null || !g.noChord, `_parseSym(${n}) reads no root for a no-chord`);
}
// what the engine WRITES: every QUALITIES name on every root, with and without a slash bass
const NOTES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
let written = 0;
for (const q of E.QUALITIES) for (let r = 0; r < 12; r++) for (const bass of [null, NOTES[(r + 4) % 12]]) {
  const sym = NOTES[r] + q.suffix + (bass ? "/" + bass : "");
  const p = E.parseChordName(sym); written++;
  // the engine's notes are tones of the chord the name means, and they sound every REQUIRED tone
  // (m11 is written for the So-What voicing without its 9th — the 9th is optional in an 11th chord)
  const inv = new Set(q.intervals);
  ok(p.ok && p.rootPc === r && q.intervals.every((x) => p.intervals.includes(x)) && p.formula.required.every((x) => inv.has(x)),
    `engine name ${sym} reads back as its own chord (${p.ok ? p.intervals.join() + " req " + p.formula.required.join() : p.error} vs ${q.intervals.join()})`);
  ok(E.sameChordName(sym, E.formatChordName(sym)) && E.sameChordName(sym, E.formatChordName(sym, { unicode: true })), `${sym} survives the canonical spelling`);
  ok(E.isChordToken(sym), `isChordToken accepts the engine's own ${sym}`);
  const t = E.transposeSymbol(sym, 5, true), tp = E.parseChordName(t);
  ok(tp.ok && tp.rootPc === (r + 5) % 12 && tp.intervals.join() === p.intervals.join(), `transposeSymbol(${sym}, +5) = ${t} keeps the chord`);
}
// OCR spellings that the grammar ALSO reads: chordFromWritten's name is the same chord
for (const n of valid) { const r = E.chordFromWritten(n); if (r && !r.noChord) ok(E.sameChordName(r.name, n), `chordFromWritten(${n}) = ${r.name}, same chord`); }

/* ---- 4. sibling repos hold the same block ---- */
for (const [name, file] of [
  ["chord-sheet-maker-pro", "chordGrammar.js"],
  ["chord-sheet-maker", "src/chordGrammar/chordGrammar.js"],
]) {
  const sib = path.resolve(repo, "..", name);
  if (!fs.existsSync(path.join(sib, file))) {
    console.log(`(no sibling ${name} checkout — cross-repo identity checked by the ttp-csmp-contract skill)`);
    continue;
  }
  const theirs = block(fs.readFileSync(path.join(sib, file), "utf8"));
  ok(theirs === myBlock, `${name}/${file} holds the same grammar block (run its scripts/sync-chord-grammar.mjs)`);
  const theirCases = path.join(sib, "chord-grammar-cases.json"), theirDoc = path.join(sib, "docs/CHORD-GRAMMAR.md");
  ok(fs.existsSync(theirCases) && fs.readFileSync(theirCases, "utf8") === casesText, `${name} has the same chord-grammar-cases.json`);
  ok(fs.existsSync(theirDoc) && fs.readFileSync(theirDoc, "utf8") === doc, `${name} has the same docs/CHORD-GRAMMAR.md`);
}

console.log(`chord-grammar: ${pass} passed, ${fail} failed (${D.cases.length} cases, ${written} engine-written names)`);
process.exit(fail ? 1 : 0);
