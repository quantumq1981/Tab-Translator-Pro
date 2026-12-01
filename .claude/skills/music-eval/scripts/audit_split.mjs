// Audit the benches' dev/test splits for song-level leakage.
//
//   node .claude/skills/music-eval/scripts/audit_split.mjs [--json]
//
// Two entries of one song (different parts, or two arrangements of one tune) share its chord progression, so
// if they fall on both sides the held-out score has seen those changes during tuning. Songs are matched by
// tests/bench/lib.mjs songGroups() (title after " - " or the slug's underscored tail, versions dropped, matched as
// a suffix of the other's full name). Checked:
//   - the audio-chord CORPUS split the benches use (lib.mjs splitOf / CORPUS_SPLIT);
//   - the file-level split of the Guitar Pro corpus (fingering.mjs, tuning.mjs: lib.mjs songSplits).
// Exit code 1 if any song is on both sides of either split.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const L = await import(pathToFileURL(path.join(root, 'tests/bench/lib.mjs')).href);

function audit(name, files, splits, detail) {
  const groups = L.songGroups(files), songs = new Map();
  files.forEach((f, i) => { if (!songs.has(groups[i])) songs.set(groups[i], []); songs.get(groups[i]).push({ index: i, split: splits[i], file: f, ...(detail ? detail(i) : {}) }); });
  const leaks = [...songs.values()].filter((t) => new Set(t.map((x) => x.split)).size > 1);
  const dev = splits.filter((s) => s === 'dev').length;
  return { name, entries: files.length, songs: songs.size, dev, test: files.length - dev, leaks };
}
const corpus = audit('audio-chord CORPUS (run.mjs, sweep, calib, fullmix, scorelink …)', L.CORPUS.map((c) => c[0]), L.CORPUS.map((_, i) => L.splitOf(i)), (i) => ({ part: L.CORPUS[i][1], kind: L.CORPUS[i][2] }));
const gpFiles = fs.readdirSync(root).filter((f) => /\.(gp|gp3|gp4|gp5|gpx)$/i.test(f)).sort();
const gp = audit('Guitar Pro files (fingering.mjs, tuning.mjs)', gpFiles, L.songSplits(gpFiles));
const results = [corpus, gp];

if (process.argv.includes('--json')) console.log(JSON.stringify(results, null, 2));
else for (const r of results) {
  console.log(`${r.name}: ${r.entries} entries from ${r.songs} songs — dev ${r.dev}, test ${r.test}`);
  if (!r.leaks.length) console.log('  No song is on both sides: the split is song-disjoint.');
  else {
    console.log(`  ${r.leaks.length} song(s) on BOTH sides (held-out numbers include material tuned on):`);
    for (const t of r.leaks) console.log('    ' + t.map((x) => `#${x.index} ${x.split} ${x.file}${x.kind ? ` (part ${x.part}, ${x.kind})` : ''}`).join(', '));
  }
}
process.exit(results.some((r) => r.leaks.length) ? 1 : 0);
