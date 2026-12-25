# Splits that survive (2026-12-25)

Step 4 of `docs/STEM-SPLITTER-COMPARISON-2026-12-25.md`. A stem split takes minutes, on an old iPad tens of minutes. It used to live only in memory:
a locked phone, a call or a closed tab lost all of it. Now it is saved on the device while it runs, and goes on from there.

## What the player sees

- **While it runs:** "Each finished part is saved on this device." and **Pause**. Looking at another part of the app no longer loses the split; a message says when
  the tracks are ready.
- **After the page was ended** (screen lock, call, out of memory): the app says "The split of “Song” stopped at 50 %. That part is saved." with **Resume**.
  The song does not have to be loaded again.
- **In the stems panel:** a card with **Resume** / **Open** / **Delete** (with Undo). The last split is kept between visits, until something else is split.
- **Splitting the same song with the same settings** goes on with the saved split, or just opens it when it is finished. Another song asks first, but only
  when an unfinished split would be lost.
- **Where it can't be saved** (Private Browsing, no room, another tab is splitting) the split runs in memory as before, and the panel says why and to keep the page open.

## How

One block of the song is 30 s in low-memory mode, 60 s with the full model. After each block, in the worker:

1. the float overlap the next block starts from (`tail-0` / `tail-1`, alternating), then
2. the block's final samples of the four tracks (raw 16-bit, one file per channel). The file sizes say how far the split got.

So wherever the page dies, the smallest track file names the next block and the overlap for exactly that block is on disk: at most the block being computed is lost, and
**the resumed split is bit for bit the uninterrupted one**. The song itself is stored first and read back block by block; `split.json` is written last of all, so
its presence means the song is complete. It names the weights (SHA-256), window, overlap and block size; if an update changes any of them, the split starts over
from the saved song instead of joining two versions in one track.

| File | Role |
|---|---|
| `split-store.js` | every rule: what is written when, where to resume, what "nothing saved" means. Storage is injected |
| `stem-model-core.js` | `opts.store`: reads the song and commits blocks through it. If the device fills up half-way it reads the finished part back and ends in memory |
| `stem-worker.js` | the only writer (Safari < 26 can write these files only from a worker); holds the Web Lock `ttp-split` |
| `stem-model.js` | the page's side: the running job (it outlives the panel), `window.TTP_SPLIT` = scan · open · remove · attach. Loads the tracks after the worker has ended |
| `TabDecoderPro.tsx` | `SavedSplitCard`, `follow` / `runSplit` in `StemsPanel`, the message after a killed page |

## Rules that must hold

- TTP's folder is `ttp-split/`. The Stem Splitter app on the same origin owns `device-run/`: never write there.
- **Storage that can't be read is "busy", never "nothing saved"** (the Stem Splitter app lost sessions to that mistake).
- No file is held open between writes, and the overlap is written before the tracks. A failed save never ends a split.
- Another tab's running split (the lock) is not offered for resuming, and its `ttp:stems:inflight` mark is left alone.
- `Delete` passes the split's `createdAt`, so a delete waiting for its Undo can't remove a newer split.
- Whether a split may replace a saved one is decided by the audio's hash and the settings (`startSplit` → code "replace"), not by the song's name.
- When the device fills up mid-split the panel stops promising that stopping is safe at once (`onSaveError`).
- The screen lock is shared by jobs (`holdAwake("split" | "tab")`): it goes when the last one ends.
- Anything that changes the stems' samples belongs in `recipeFor` (core).
- A phone that only suspends the page needs none of this: the worker goes on when the page is shown again. TTP does not stop a split when the page is hidden.

## Checked

- `tests/split-survive.mjs`: the "page" is killed after **every single write** of a split, cleanly and half-way through the write, then resumed; storage faults, old Safari's
  handles, other tabs. `tests/split-resume.mjs`: the same with the real separator. `tests/split-glue.mjs`: worker and page.
  22 deliberate breaks of these rules were all caught.
- `tests/bench/splitsurvive-e2e.mjs`: the real app at 390 / 820 / 1366 px, with a tab that is really crashed. `--real 1` uses the real runtime and model.
- `tests/bench/deployed-e2e.mjs`: a real 3 s split, saved, on the site as deployed.

**Memory** (largest browser process, 4-minute song, iPhone settings, three runs each from a clean start, WITHOUT the AI model's own ~650 MB, which is the same in both): in the last
quarter of the split 806 → **590 MB**, peak 959 → **823 MB**. The worker no longer holds the song and the tracks; the page loads them after it has ended.

## Limits

- **Not tested on a real iPhone or iPad.** The question there: does a split stopped by a lock or a call offer Resume, and does it finish?
- Files made from a Home Screen app and from Safari are separate. Safari may clear a site's files after about a week without a visit.
- A 4-minute song needs about 210 MB while it is split, 170 MB afterwards.
