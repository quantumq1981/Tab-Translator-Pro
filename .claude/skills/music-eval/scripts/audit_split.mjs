// Audit the audio-chord benchmark's dev/test split for song-level leakage.
//
//   node .claude/skills/music-eval/scripts/audit_split.mjs [--json]
//
// The split (tests/bench/run.mjs) is by corpus INDEX: even = dev (tuning), odd = test (reported).
// Two corpus entries from the same song (different parts, or two arrangements of one tune) share
// the chord progression, so if they fall on both sides the held-out score has seen those changes
// during tuning. Songs are matched by file and by a normalised title (version marks, numbers,
// "(ver 2)" etc. removed). Exit code 1 if any song is on both sides.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const { CORPUS } = await import(pathToFileURL(path.join(root, 'tests/bench/lib.mjs')).href);

const norm = (f) =>
  f
    .replace(/\.(gp\d?|gpx|ptb|xml|musicxml)$/i, '')
    .replace(/\((?:ver(?:sion)?\.?\s*\d+)\)|\bver\.?\s*\d+(?:\.\d+)?\b|\(\d+\)|\s\d+$/gi, '')
    .replace(/[^a-z]+/gi, ' ')
    .trim()
    .toLowerCase();

const songs = new Map();
CORPUS.forEach(([file, part, kind], i) => {
  const key = norm(file);
  if (!songs.has(key)) songs.set(key, []);
  songs.get(key).push({ index: i, split: i % 2 ? 'test' : 'dev', file, part, kind });
});
const leaks = [...songs.entries()].filter(([, t]) => new Set(t.map((x) => x.split)).size > 1);
const dev = CORPUS.filter((_, i) => i % 2 === 0).length;
const result = { tracks: CORPUS.length, songs: songs.size, dev, test: CORPUS.length - dev, leaks: leaks.map(([song, t]) => ({ song, tracks: t })) };

if (process.argv.includes('--json')) console.log(JSON.stringify(result, null, 2));
else {
  console.log(`${result.tracks} tracks from ${result.songs} songs — dev ${result.dev}, test ${result.test}`);
  if (!leaks.length) console.log('No song is on both sides: the split is song-disjoint.');
  else {
    console.log(`${leaks.length} song(s) on BOTH sides (held-out numbers include material tuned on):`);
    for (const l of result.leaks)
      console.log(`  ${l.song}: ` + l.tracks.map((t) => `#${t.index} ${t.split} (part ${t.part}, ${t.kind})`).join(', '));
  }
}
process.exit(leaks.length ? 1 : 0);
