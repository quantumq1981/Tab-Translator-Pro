#!/usr/bin/env node
// ttp-export-and-session-guard — checks Tab-Translator-Pro's own side of the hand-off before a change
// crosses the repo boundary:
//   1. sections  — scoreToCSMPN writes one {hybrid} block per section, bars numbered inside it, rhythm
//                  for every bar that has it, and the section markers + bar count of the score;
//   2. meter     — positions fit each bar's meter; a mid-song meter change reaches the CSMPN;
//   3. golden    — the CSMPN of a fixed set of scores is byte-identical to the reviewed golden files;
//   4. session   — every OUTPUT player claims the iOS "playback" audio session and gives it back.
// Runs the REAL engine (engine.tsx) and reads the REAL UI source; nothing is mocked except the browser
// (a fake AudioContext + navigator.audioSession for gate 4).
//
//   node guard.mjs [--repo <TTP root>] [--corpus] [--update-golden] [--json <file>]
//
// Exit 0 = no failure beyond the known gaps; 1 = a failure (or a known gap that now passes — remove it).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const skill = path.resolve(here, '..');
const argv = process.argv.slice(2);
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const repo = path.resolve(opt('--repo') || path.join(skill, '../../..'));
const CORPUS = argv.includes('--corpus'), UPDATE = argv.includes('--update-golden'), JSON_OUT = opt('--json');
for (const f of ['engine.tsx', 'TabDecoderPro.tsx']) if (!fs.existsSync(path.join(repo, f))) { console.error(`not a Tab-Translator-Pro checkout: ${repo} (no ${f})`); process.exit(2); }

/* Known gaps: a check listed here is reported but doesn't fail the run. When a listed check passes
 * everywhere, the run fails and asks for the entry to be removed (so a fixed gap can't come back). */
const KNOWN_GAPS = {
};

// ---------- the engine, as the app runs it ----------
let xmldom = null;
for (const base of [path.join(repo, 'tests'), path.join(skill, '../../../tests')]) { try { xmldom = createRequire(path.join(base, 'package.json'))('@xmldom/xmldom'); break; } catch { /* next */ } }
if (!xmldom) { console.error('@xmldom/xmldom not found: run `npm ci` in Tab-Translator-Pro/tests'); process.exit(2); }
globalThis.DOMParser = xmldom.DOMParser;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ttp-guard-'));
fs.writeFileSync(path.join(tmp, 'engine.mjs'), fs.readFileSync(path.join(repo, 'engine.tsx'), 'utf8'));
const E = await import(pathToFileURL(path.join(tmp, 'engine.mjs')).href);
fs.rmSync(tmp, { recursive: true, force: true });
const uiSrc = fs.readFileSync(path.join(repo, 'TabDecoderPro.tsx'), 'utf8');

const fails = [];          // { gate, check, where, detail }
const fail = (gate, check, where, detail) => fails.push({ gate, check, where, detail });

// ---------- reading TTP's own CSMPN (structure only; CSMP's parser is ttp-csmp-contract's job) ----------
const BARLINE = /^(\|\|?|\|:|:\||:\|:|\|\])$/;
function readCsmpn(text) {
  const lines = text.split('\n'), sections = [], blocks = [];
  let header = {}, cur = null, blk = null;
  for (const ln of lines) {
    if (blk) { if (ln.trim() === '}') { blocks.push(blk); blk = null; } else { const m = ln.match(/^\s*bar(\d+):\s*(.*)$/); if (m) blk.push({ bar: +m[1], toks: m[2].trim().split(/\s+/).filter(Boolean) }); } continue; }
    if (/^\{hybrid\s*$/.test(ln)) { blk = []; continue; }
    if (/^\{/.test(ln)) continue;                                   // {tab …} and other blocks
    const h = ln.match(/^([A-Za-z][A-Za-z ]*):\s+(.*)$/); if (h && !sections.length && !cur) { header[h[1]] = h[2]; continue; }
    const s = ln.match(/^- (.+)$/); if (s) { cur = { label: s[1], bars: 0, meters: [] }; sections.push(cur); continue; }
    if (!ln.includes('|')) continue;
    if (!cur) { cur = { label: null, bars: 0, meters: [] }; sections.push(cur); }
    for (const t of ln.trim().split(/\s+/)) {
      if (BARLINE.test(t) || /^\d+\.$/.test(t)) continue;
      if (/^\d+:\d+$/.test(t)) { cur.meters.push({ at: cur.bars, ts: t }); continue; } // a per-bar meter token
      cur.bars++;
    }
  }
  return { header, sections, blocks };
}
// The section groups the exporter must follow: a new group where bar.section changes (bars before the
// first label are a group of their own).
function groupsOf(score) {
  const has = score.bars.some((b) => b.section), out = [];
  let g = null, label = null;
  score.bars.forEach((b) => { if (!g || (has && b.section && b.section !== label)) { g = []; out.push(g); if (b.section) label = b.section; } g.push(b); });
  return out;
}
const tsOf = (b, score) => b.timeSig || score.timeSig || [4, 4];
const posVal = (p) => { const m = String(p).match(/^(\d+)(&?)$/); return m ? +m[1] + (m[2] ? 0.5 : 0) : NaN; };

function checkScore(label, score, csmpn) {
  const r = readCsmpn(csmpn), groups = groupsOf(score), at = (k) => `${label} · section ${k + 1}${groups[k] && groups[k][0].section ? ` (${groups[k][0].section})` : ''}`;
  // 1. sections
  const labelled = groups.filter((g) => g[0].section).length;
  const markers = r.sections.filter((s) => s.label).length; // a section-less chart gets one "- Chart" marker
  if (labelled ? markers !== labelled : markers > 1) fail('sections', 'section markers', label, `score has ${labelled} labelled sections, CSMPN has ${markers} "- " markers`);
  const total = r.sections.reduce((n, s) => n + s.bars, 0);
  if (total !== score.bars.length) fail('sections', 'bar count', label, `score ${score.bars.length} bars, CSMPN ${total}`);
  const rhythm = score.bars.some((b) => b.events.length);
  if (rhythm && r.blocks.length !== groups.length) fail('sections', 'one {hybrid} block per section', label, `${groups.length} sections, ${r.blocks.length} {hybrid} blocks`);
  if (rhythm) groups.forEach((g, k) => {
    const blk = r.blocks[k] || [];
    const over = blk.filter((l) => l.bar < 1 || l.bar > g.length);
    if (over.length) fail('sections', 'bar numbered inside its section', at(k), `bar${over[0].bar}: but the section has ${g.length} bars`);
    const missing = g.map((b, i) => (b.events.some((e) => e.symbol || e.midis) && !blk.some((l) => l.bar === i + 1) ? i + 1 : 0)).filter(Boolean);
    if (missing.length) fail('sections', 'rhythm for every bar', at(k), `no barN: line for bar(s) ${missing.slice(0, 6).join(', ')}${missing.length > 6 ? '…' : ''} of ${g.length}`);
    // 2. meter: positions inside each bar's meter, on the ½-unit grid; two onsets in one slot.
    blk.forEach((l) => {
      const b = g[l.bar - 1]; if (!b) return;
      const num = tsOf(b, score)[0], seen = new Map();
      for (const t of l.toks) {
        const pos = t.split(':')[0], v = posVal(pos);
        if (!(v >= 1 && v < num + 1)) fail('meter', 'position inside the meter', `${at(k)} bar${l.bar}`, `"${t}" in ${tsOf(b, score).join('/')}`);
        const tup = (t.match(/t(\d+)$/) || [])[1] || '';  // a run of one tuplet shares slots on purpose (CSMP keeps it)
        if (seen.has(pos) && !(tup && seen.get(pos) === tup)) fail('meter', 'two onsets in one slot', `${at(k)} bar${l.bar}`, `position ${pos} written twice: ${l.toks.join(' ')}`);
        seen.set(pos, tup);
      }
      // CSMP drops an event that starts before the previous one ends (a run of one tuplet excepted).
      const ev = l.toks.map((t) => { const m = t.match(/^(\d+&?):r?([whqes])/); return m ? { t, at: posVal(m[1]), q: { w: 4, h: 2, q: 1, e: 0.5, s: 0.25 }[m[2]], tup: (t.match(/t(\d+)$/) || [])[1] || '' } : null; }).filter(Boolean);
      const upq = tsOf(b, score)[1] / 4;
      for (let i = 1; i < ev.length; i++) {
        const p = ev[i - 1], c = ev[i];
        // CSMP measures the SOUNDING length: a tuplet note lasts normal/N of its written value
        const n = +p.tup || 0, sound = n > 1 ? p.q * (2 ** Math.floor(Math.log2(n))) / n : p.q;
        if (!(p.tup && p.tup === c.tup) && c.at > p.at && c.at < p.at + sound * upq - 1e-9) fail('meter', 'event overlaps the next', `${at(k)} bar${l.bar}`, `"${p.t}" still sounds at "${c.t}"`);
      }
    });
  });
  // 2. meter: every change of meter after bar 1 must be written where it happens.
  const changes = score.bars.map((b, i) => (i && tsOf(b, score).join('/') !== tsOf(score.bars[i - 1], score).join('/') ? i : -1)).filter((i) => i > 0);
  if (changes.length) {
    const written = []; let base = 0;
    r.sections.forEach((s) => { s.meters.forEach((m) => written.push({ bar: base + m.at, ts: m.ts.replace(':', '/') })); base += s.bars; });
    const lost = changes.filter((i) => !written.some((w) => w.bar === i && w.ts === tsOf(score.bars[i], score).join('/')));
    if (lost.length) fail('meter', 'meter change lost', label, `${lost.length} change(s), first at bar ${score.bars[lost[0]].number} → ${tsOf(score.bars[lost[0]], score).join('/')}; CSMPN has Time: ${r.header.Time || '—'} only`);
  }
}
const exportOf = (score) => E.scoreToCSMPN(score, { title: 'Guard', tempo: score.tempo || 100, key: E.analyzeKey(score) });

// ---------- gates 1–3 on the fixtures (+ golden files) ----------
const FIXTURES = [
  ['sections-meters', path.join(skill, 'fixtures/sections-meters.musicxml'), 0],
  ['sample', path.join(repo, 'tests/fixtures/sample.musicxml'), 0],
  ['sample-multipart-p1', path.join(repo, 'tests/fixtures/sample-multipart.musicxml'), 1],
  ['house-of-the-rising-sun', path.join(repo, 'tests/fixtures/house-of-the-rising-sun.ptb'), 0],
  ['blue-sky-rhythm', path.join(repo, 'blue-sky.gp'), 1],
  ['revelation', path.join(repo, 'Robben Ford - Revelation.gp'), 0],
  ['anthropology-chords', path.join(repo, 'Charlie Parker - Anthropology.gp5'), 0],
];
const golden = [];
for (const [name, file, part] of FIXTURES) {
  if (!fs.existsSync(file)) { fail('golden', 'fixture present', name, `missing ${path.relative(repo, file)}`); continue; }
  const bytes = new Uint8Array(fs.readFileSync(file));
  let score = await E.parseGuitarProOrXML(bytes, path.basename(file), true, part);
  if (E.isMelodicScore(score)) score = E.simplifyScore(score, true); // as ChartPanel sends a melodic part
  const csmpn = exportOf(score);
  checkScore(name, score, csmpn);
  const gfile = path.join(skill, 'fixtures/golden', `${name}.csmpn`);
  if (UPDATE) { fs.writeFileSync(gfile, csmpn); golden.push({ name, status: 'written' }); continue; }
  if (!fs.existsSync(gfile)) { fail('golden', 'golden file present', name, 'no golden file: run with --update-golden on a reviewed build'); continue; }
  const want = fs.readFileSync(gfile, 'utf8');
  if (want === csmpn) { golden.push({ name, status: 'same' }); continue; }
  const a = want.split('\n'), b = csmpn.split('\n'); let i = 0; while (i < a.length && a[i] === b[i]) i++;
  fail('golden', 'CSMPN unchanged', name, `first difference at line ${i + 1}: golden "${(a[i] ?? '').slice(0, 70)}" · now "${(b[i] ?? '').slice(0, 70)}"`);
  golden.push({ name, status: 'differs' });
}

// ---------- the corpus (optional): gates 1–2 on every score file in the repo root ----------
let corpus = null;
if (CORPUS) {
  corpus = { files: 0, parts: 0, failedParts: 0 };
  const before = fails.length;
  for (const f of fs.readdirSync(repo).filter((f) => /\.(gp|gp3|gp4|gp5|gpx|ptb|xml|musicxml)$/i.test(f)).sort()) {
    const bytes = new Uint8Array(fs.readFileSync(path.join(repo, f)));
    let first; try { first = await E.parseGuitarProOrXML(bytes, f, true, 0); } catch { continue; }
    corpus.files++;
    for (let p = 0; p < Math.min(Math.max(1, (first.parts || []).length), 4); p++) {
      let s; try { s = p ? await E.parseGuitarProOrXML(bytes, f, true, p) : first; } catch { continue; }
      if (!s.bars || !s.bars.length || (s.tuningMidi && E.isPercussionTuning && E.isPercussionTuning(s.tuningMidi))) continue;
      if (E.isMelodicScore(s)) s = E.simplifyScore(s, true);
      const n = fails.length; checkScore(`${f} #${p}`, s, exportOf(s)); corpus.parts++;
      if (fails.length > n) corpus.failedParts++;
    }
  }
  corpus.fails = fails.length - before;
}

// ---------- gate 4: the iOS audio session ----------
{
  const where = 'engine.tsx / TabDecoderPro.tsx';
  if (typeof E.openPlaybackContext !== 'function' || typeof E.claimPlaybackSession !== 'function') {
    fail('session', 'playback session helper', where, 'engine exports no openPlaybackContext / claimPlaybackSession: nothing sets navigator.audioSession, so the silent switch mutes every player');
  } else {
    const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
    const node = () => new Proxy({}, { get: (o, k) => (k in o ? o[k] : ['connect', 'start', 'stop', 'disconnect'].includes(k) ? () => {} : (o[k] = param())) });
    class FakeAC { constructor() { this.currentTime = 0; this.destination = node(); this.state = 'running'; } createGain() { return node(); } createOscillator() { return node(); } createBiquadFilter() { return node(); } createDynamicsCompressor() { return node(); } close() { this.state = 'closed'; return Promise.resolve(); } }
    const session = { type: 'auto' }, nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', { value: { audioSession: session }, configurable: true, writable: true });
    globalThis.window = { AudioContext: FakeAC }; delete globalThis.__ttpAudioSession;
    try {
      const sc = { timeSig: [4, 4], bars: [{ number: 1, timeSig: [4, 4], events: [{ symbol: 'C', midis: [48, 52, 55], beat: 0, durBeats: 4, qbeat: 0, qdur: 4 }] }] };
      const ctl = E.playScore(sc, 120);
      if (session.type !== 'playback') fail('session', '▶ Play claims playback', 'playScore', `audioSession.type is "${session.type}" while playing`);
      if (ctl) ctl.stop();
      if (session.type !== 'auto') fail('session', 'session given back', 'playScore', `after stop the type is "${session.type}", not the previous "auto"`);
      const a = E.openPlaybackContext(), b = E.openPlaybackContext(); a.close();
      if (session.type !== 'playback') fail('session', 'held while any player sounds', 'openPlaybackContext', 'the first player to stop released the session under the second');
      b.close();
      if (session.type !== 'auto') fail('session', 'session given back', 'openPlaybackContext', `after the last close the type is "${session.type}"`);
    } catch (e) { fail('session', 'playback session helper', where, `threw: ${e.message}`); }
    finally { if (nav) Object.defineProperty(globalThis, 'navigator', nav); else delete globalThis.navigator; delete globalThis.window; delete globalThis.__ttpAudioSession; }
  }
  // Every AudioContext the UI creates for OUTPUT goes through openPlaybackContext; raw ones must be decode or microphone contexts.
  const line = (i) => uiSrc.slice(0, i).split('\n').length;
  for (const m of uiSrc.matchAll(/new AC\(\)/g)) {
    const w = uiSrc.slice(Math.max(0, m.index - 900), m.index + 200);
    if (!/getUserMedia|getDisplayMedia|decodeAudioData/.test(w)) fail('session', 'output player bypasses openPlaybackContext', `TabDecoderPro.tsx:${line(m.index)}`, 'a raw AudioContext that is not a decode or microphone context');
  }
  if (!/claimPlaybackSession\(\)/.test(uiSrc)) fail('session', 'tab view claims playback', 'TabDecoderPro.tsx (TabView)', "alphaTab's own player never claims the session");
}

// ---------- report ----------
const known = fails.filter((f) => KNOWN_GAPS[f.check]), real = fails.filter((f) => !KNOWN_GAPS[f.check]);
const fixed = Object.keys(KNOWN_GAPS).filter((c) => !fails.some((f) => f.check === c));
const gates = ['sections', 'meter', 'golden', 'session'];
const out = [`### TTP export & session guard — ${path.basename(repo)} @ ${(() => { try { return execSync('git rev-parse --short HEAD', { cwd: repo }).toString().trim(); } catch { return '?'; } })()}${CORPUS ? ' (+ corpus)' : ''}`, '',
  '| Gate | Result | Failures | Known gaps |', '| :--- | :---: | ---: | ---: |'];
for (const g of gates) { const r = real.filter((f) => f.gate === g).length, k = known.filter((f) => f.gate === g).length; out.push(`| ${g} | ${r ? '❌ FAIL' : '✅ PASS'} | ${r} | ${k} |`); }
out.push('', `Golden files: ${golden.map((g) => `${g.name} ${g.status === 'same' ? '✓' : g.status}`).join(' · ') || '—'}`);
if (corpus) out.push(`Corpus: ${corpus.parts} parts from ${corpus.files} files — ${corpus.failedParts} with any finding.`);
const show = (list, title) => { if (!list.length) return; out.push('', `**${title}**`, ''); const by = {}; list.forEach((f) => (by[f.check] = by[f.check] || []).push(f));
  for (const [c, l] of Object.entries(by)) { out.push(`- **${c}** ×${l.length}${KNOWN_GAPS[c] ? ` — known gap ${KNOWN_GAPS[c]}` : ''}`); l.slice(0, 3).forEach((f) => out.push(`  - ${f.where}: ${f.detail}`)); } };
show(real, 'Failures'); show(known, 'Known gaps (reported, not blocking)');
const stale = fixed;
if (stale.length) out.push('', `✳ No finding for known gap(s): ${stale.join(', ')} — if that is because it was fixed, remove it from KNOWN_GAPS in guard.mjs.`);
out.push('', real.length ? `**${real.length} failure(s) — block the merge.**` : '**No failures beyond the known gaps.**');
console.log(out.join('\n'));
if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify({ fails, golden, corpus }, null, 2) + '\n');
process.exit(real.length || stale.length ? 1 : 0);
