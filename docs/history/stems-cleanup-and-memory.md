# Stem splitting, Clean up and phone memory

> Moved word for word out of `CLAUDE.md` on 2027-01-02. It records what was true when each section was written;
> where it differs from `CLAUDE.md` or the code, those win. File paths are from the top of the repo.

### v2.1 — batch review, ⚡ Auto, stems → per-instrument charts, live capture (2026-10-22)

Full write-up: `docs/SYNHARMONICS-V2.md` §8. All engine pieces pure + headless-tested; the
separator and capture are browser glue (device check remains for the real model).

- **Batch review** (`ChordReview`): per-row checkbox + radio choice among the decoder's own
  candidates; **Select all / Commit selected / Commit all** via the pure `commitChordChoices`
  (only the event's candidates are accepted; the replaced label stays an alternative).
  **⚡ Auto** (`autoResolveChords` / `reopenAutoChords`, `localStorage["ttp:autoPick"]`)
  commits the decoder's MAP choice for every uncertain chord, still listed as "auto".
  Auto is NOT a second model: uncertain chords are ~10–12% of the timeline and a perfect
  re-ranker among the alternatives could add ≤ ~2.5 points (`tests/bench/ambig.mjs`).
- **Noise-floor rests** (`transcribeChordsV2`): a beat is also a rest when ≥ 12 dB under the
  loud passages AND its chroma is flat (normalised entropy ≥ 0.97 — noise 0.99–1.00, real chords
  0.68–0.83). Fixed hiss-in-rests decoding as `Em7` (a 54%-rest pad: 98% clean → 43% noisy).
  Held-out +0.6 majmin / +0.9 sevenths. Now: **root 76.1 · majmin 77.0 · sevenths 70.9**.
- **Measured and NOT shipped — do not re-derive:** a transposition-invariant chord bigram
  LM trained on the repo's GP corpus as the HMM jump weight. Dev "+1.4 majmin" was leakage
  (trained on the dev songs); trained clean it was neutral on dev, **−1.9 root held-out**.
- **`chartsFromStems`** (engine): ONE beat grid tracked on the drum stem (fallback: the harmonic
  stems) shared by every chart + the same ♩= → bars align across instruments. Band chart from
  the harmonic stems; per-stem chord charts; bass + vocal YIN note lines; drums via
  **semi-adaptive NMF** (`transcribeDrums`: kick/snare/hat templates — a per-band detector
  fails physically, every drum reaches every band) → `drumPattern` (16th grid) → `drumHitsToMidi`
  (GM ch.10). `stemRoleFromName` maps Moises/Demucs/LALAL/Spleeter names. `encodeWav16` for stem
  downloads. **Measured** (`bench/stems.mjs`): mix decoded directly 54/58 root/majmin → perfect
  stems 76/76 → −12 dB-leaky stems 65/68: separation is the biggest lever on a full mix.
  **Bass-stem fusion is opt-in** (`bassFusion:true`): ±1 with perfect stems, −2…−3 leaky.
  Drums (rendered kit, full rate): kick F 98 · snare 97 · hat 99 — same synthetic kit for tuning
  and scoring, so optimistic; ghost notes < 0.4 of the local peak are dropped. **Transcribe drums
  from the FULL-rate stem** (`opts.fullRate`) — hats live above the 16 kHz analysis Nyquist.
- **Separator** (`stem-model.js` → `stem-worker.js` → `stem-model-core.js`, `vendor/`):
  `window.TTP_STEM_MODEL(L, R, sr, {onProgress})` → `{ stems:{vocals,drums,bass,other} }` at the
  input rate. SCNet (MIT weights, 13 MB int8, pinned HF revision + **SHA-256 checked** by the
  vendored MIT `@audio/neural-separate@0.7.0` bundle, then Cache-API cached); **every WASM session is
  ours, on ONNX Runtime Web 1.23.2** (pinned on jsDelivr — see "Third on-device failure" below; the
  bundle's own 1.30.0 loader is used only for WebGPU, which is never chosen on Safari/iOS); WebGPU
  else single-thread WASM; module Worker (main-thread fallback);
  60 s blocks with 1.5 s cross-faded context (bounded memory on phones). htdemucs is research-
  only → never shipped. **Only 4 stems** — no openly-licensed model splits guitar from keys;
  Moises stems can be imported for that (`📂 Import stems`, no `accept` filter). "Matches
  Moises" cannot be claimed (proprietary); SCNet is htdemucs-class on MUSDB18.
  The vendor bundle is esbuild output of the npm packages with ORT externalised to jsDelivr —
  rebuild the same way, don't hand-edit it.
  - **First device run failed — fixed 2026-10-22.** iPad Safari: *"undefined is not a function
    (near '...separate...')"*. The core destructured `{ default: separate }`, but the bundle's
    API is the **named** export (`export { REVISIONS, models, separate }`). It shipped because
    the browser e2e stubbed the bundle with a *default* export — the stub agreed with the bug.
    Now `resolveSeparate(mod)` binds the named export (readable error if a rebuild changes
    shape), `ensureCacheUsable()` hides a Cache API whose `open()` rejects (some private modes —
    the library awaits it with no fallback), and the UI only blames memory for memory errors.
    **Guard:** `npm test` drives `separateInBlocks` through the REAL vendored library with only
    the ONNX session faked (the library's `session` hook; a fixed spectral mask, so stems must
    equal mask × input and sum back to the mix — measured ~4e-8, which also proves the 60 s
    block cross-fade). Note the bundle reads `process.release.name` once at load, so the test
    spoofs it before the first import. The fake mirrors the model card's real I/O (`mix_spec`
    [1,4,2049,476] in → `stems_spec` [1,16,2049,476] out, drums/bass/other/vocals × ch × re/im —
    read via the Hugging Face connector, which also confirmed the 12,900,277-byte file and its
    SHA-256 match the pin; the connector can't deliver binaries, so the weights themselves still
    need `huggingface.co` + **`us.aws.cdn.hf.co`** (HF 302-redirects the file to its Xet CDN;
    `cdn-lfs.huggingface.co` is not used) + `cdn.jsdelivr.net` allowed in the environment's
    network). **Lesson: never stub the module whose binding you're testing** — fake below it
    (the session), not at it.
  - **First REAL run — measured 2026-10-22** (`tests/bench/scnet-e2e.mjs`: the actual app in
    headless Chromium, real vendor bundle + worker + pinned weights + ORT 1.30.0, NO stubs; only
    the boot CDNs esm.sh/unpkg served locally). Mix = 3 GP songs × ~33 s (Peg · Black Cow · Kid
    Charlemagne) rendered as comp + bass + drums stems, panned, summed (99.9 s). Single-thread
    WASM (no COOP/COEP on Pages), 4-core Linux container:
    - **Speed: 6.0× real time** — 601 s for 99.9 s of audio, **~6 min per minute of song** (a
      16 s clip: 6.9×, fixed per-chunk overhead). A 4-minute song ≈ 24 min on this CPU; phones
      are likely slower. WebGPU not measured (no GPU in the container).
    - **Memory: peak +1.96 GB** over the page baseline (2.13 GB in one process) for 100 s; a 16 s
      clip already peaks at +1.5 GB. It's the model's working set for its fixed 11 s window
      (`mix_spec` frames = 476), not clip length, and the library already disables ORT's memory
      arena + memory pattern — there is no cheap lever *at this window size*. **The owner's iPhone
      was killed ~5% into the first split** (the page reloads) — fixed by the low-memory model
      below.
    - **SDR** (global / median 1 s frame): drums **16.7 / 20.2 dB**, bass **22.5 / 24.7**, other
      **15.2 / 15.4**; the empty vocals stem holds −51 dB of the mix; stems sum back to the mix
      within −21 dB. Synthetic, clean, unmastered stems — out of MUSDB's distribution in the easy
      direction, so these are NOT comparable to the published 9.4/8.4/6.2 dB; they show the
      pipeline is correct, not how a real record will separate.
    - **Charts from the separated stems** (per song, then averaged — songs differ in tempo):
      all 5 tabs render (band · other · bass · vocals · drums), tempo exact per song (117.7 /
      92.3 / 98.4), bass-line note counts = the perfect-stem ones (15/17, 44/43, 94/94), drums
      F kick 93 · snare 96 · hat 95. Band chart root/majmin/sevenths **56.7 / 58.7 / 45.5**
      vs perfect stems 65.2 / 64.1 / 51.0 vs the mix decoded directly 51.6 / 54.3 / 37.8 —
      separation beats the mix on every metric. The ~5-point gap to perfect is within the
      decoder's sensitivity on 40 s clips: adding ANY −16 dB leak to the perfect comp stem moves a
      song ±10–15 points (bass leak raised Peg 70.8 → 85.5; drums dropped Black Cow 55.6 → 43.2).
      `bassFusion` on separated stems: 58.3 vs 58.7 off — stays off.
    - **Bug found + fixed: the progress/ETA lied.** The library calls `progress({chunk: i+1})`
      BEFORE running chunk i, so the core reported chunks *started* — "4% · ~3 min left" with 10
      min to go — and the ETA only recomputed on a progress event (one chunk ≈ 20–70 s), then
      lingered as "~1 min left" through charting. Now: chunks *completed*, pure `progressEta`
      (rate to the last event minus the time since), a 1 s UI tick, cleared when charting starts.
      Verified in the real run: 20% → "~2 min left" with 100 s to go, 40% → "~1 min" with 77 s.
      `npm test` fails on the old formula (first event "0.25 done after 0 model runs").
    - **Bench bug found (not the app):** the bench's "bass" was the guitar Karplus–Strong pluck an
      octave down — its pick-position comb leaves 2% of the energy below 150 Hz, so SCNet filed it
      under "other" (bass SDR 0.4 dB) and even the perfect stem transcribed badly. `lib.mjs` now
      has a fundamental-dominant `bassNote` voice. A bench bass must have a bass's spectrum.
    - Re-score saved stems without the 10-min browser run: `--reuse <run dir>` (+ `--chart-opts`).
  - **Phones — low-memory SCNet (2026-10-22, #109/#110).** Report: on iPhone the split reaches ~5%
    ("~8 min left") and the page reloads = iOS killing the tab. Native stem apps work because they
    run a phone-sized model on the Neural Engine; a web page can't, so OUR run had to fit.
    - **Root cause, measured:** one run of the shipped graph needs ~1.3 GB of activations (native
      ORT 1.32 GB peak) because its input is a FIXED 11 s window `[1,4,2049,476]`.
    - **The fix is the same network at a 2.8 s window.** The graph's time-axis block is an
      orthonormal rfft/irfft written as MatMuls with FIXED DFT matrices (`_7d/_7e` fwd, `_71/_73`
      inv) plus 22 shape constants baking in 476 frames / 239 bins. `scripts/scnet_reframe.py`
      checks the four matrices reproduce from the formula (< 4e-9), regenerates them for F=120,
      patches the shapes; **every learned weight is untouched**. Deterministic, pinned by SHA-256
      (`3a926ef9…d180`), 11.2 MB, `models/scnet-compact/` + NOTICE (MIT; the weights' author
      allows redistributing converted versions with attribution — starrytong/SCNet#35).
      Don't "just make the time axis dynamic": the Reshape/LSTM-state shapes and the DFT matrices
      all hard-code it — a dim_param edit fails at the first Reshape.
    - **Window sweep** (real library + onnxruntime-web 1.30.0 WASM, 1 thread, first 20 s of the bench
      mix; drums/bass/other SDR, peak RSS): 11 s 13.6/19.4/13.5 dB 1799 MB · 5.5 s 13.0/16.7/12.7
      1244 MB · **2.8 s 11.7/16.6/12.0 922 MB** · 1.4 s 10.6/14.3/11.4 674 MB. step 0.25 recovers ~1 dB
      at 2× compute — not taken. Graph optimisation OFF saves ~200 MB (its weight pre-packing) and is
      not slower here.
    - **Core (`compact: true`):** loads the model same-origin, SHA-256-checked, Cache-API-cached
      (`compactModelBytes` — a corrupt cached copy is evicted); ONE ORT session reused across blocks
      (`compactSession`; the library's per-block `free()` is a no-op, `release()` once at the end);
      no arena / mem-pattern / graph-opt; 30 s blocks; passes `segment = (F−1)·hop` because the
      library's SCNet preset otherwise forces 11 s. On by default on iPhone/iPad (`isAppleMobile`,
      incl. iPadOS's Mac UA + touch); UI **📱 Low-memory** toggle, remembered per device.
    - **The stem worker is ended after each split** — a WASM heap never shrinks, and the page sat
      ~650 MB higher through charting with it alive.
    - **Crash rail:** a split marks itself in flight (`ttp:stems:inflight`); if iOS kills the tab, the
      next load says so and switches Low-memory on (or, if it was already on, suggests a shorter clip /
      Moises stems). A long song still decoding now says "still loading", not "Upload a song first".
    - **Real app, headless Chromium, low-memory** (peak increase over the page; full model in brackets):
      16 s **+652 MB** (+1525) · 100 s **+1107 MB** (+1962) · 220 s **+1002 MB** after the worker fix,
      1392 MB largest process. SDR at 220 s drums 16.0 · bass 19.4 · other 16.2 dB; band chart majmin
      **70.4** vs perfect stems 75.2 vs mix 63.0 — chart quality matches the full model (100 s: 59.4 vs
      58.7). Speed 5.2× real time (full: 6.0×). What's left is mostly full-length arrays (four stereo
      stems ≈ 1.4 MB per second of song) and the page's own copy of the decoded song.
    - **First iPhone run of low-memory mode failed at startup (fixed, #111):** "no available backend
      found. ERR: [wasm] RangeError: Out of memory", ~10 s in, before the model ran. ORT 1.30 ships ONE
      WASM build and it creates `new WebAssembly.Memory({ initial: 256, maximum: 65536, shared: true })`
      — a SHARED memory can't move, so Safari must reserve the whole **4 GiB** maximum of address space
      up front; on an iPhone whose page already holds a decoded song + its analyses (vocal isolation,
      A/B clarity, sections were all run in the report) that reservation fails. The model needs far
      less: measured in onnxruntime-web, the compact graph runs with the maximum capped at 1 GiB, 768,
      512 and **384 MiB** and fails at 256 MiB. `capWasmMemory()` (core, low-memory mode only, installed
      before ORT is imported) caps shared memories that ask for > 1 GiB and steps down 1 GiB → 768 →
      512 MiB if refused; below that the original RangeError surfaces. Everything else passes through.
      Verified: real app + real worker + real ORT under the cap → stems identical to the uncapped run
      (SDR to the hundredth). The OOM hint now says to reload and split straight after loading the song.
      **Don't remove the cap because it "works on desktop"** — desktop never has trouble reserving 4 GiB.
    - **Second on-device failure — ⚠ MIS-ATTRIBUTED, see the third one below.** (#112; reported on an
      iPad. "iPadOS 26" was an assumption, never confirmed.) After the cap, the split died at session
      creation: "Can't create a session … allocation_planner.cc:237 Could not find
      OrtValue with name '_sw'" (`_sw` = a `Pow` output in the graph). iOS/iPadOS 26 Safari has WebGPU, so
      `pickDevice` chose it, and ORT's WebGPU EP cannot build/run the graph with the optimiser OFF
      (which low-memory mode sets to save ~200 MB). Reproduced in headless Chromium on a SwiftShader
      WebGPU adapter: `disabled` fails (there at run time, on an f16 Cast); `basic`/`all` run and
      match WASM to 1e-7. Fix: `deviceFor(compact, picked)` — **low-memory mode always runs on WASM**
      (the measured path); and any WebGPU failure in `separateInBlocks` is retried once on WASM
      (`fellBackFrom: "webgpu"`). The UI no longer blames memory for an `allocation_planner` /
      "Can't create a session" error. WebGPU for the compact model (with the optimiser on) is untested
      on Apple GPUs — measure on a device before enabling it. **What #112 got wrong:** the SwiftShader
      repro failed at *run time* on an f16 Cast; the device failed at *session creation* with a missing
      value name. Those are different failures, and the device report was never reproduced — so the
      WASM-only change could not fix it, and it didn't (the next report, below).
    - **Third on-device failure — the real root cause: JavaScriptCore vs ORT ≥ 1.24 (fixed 2026-10-23).**
      With low-memory mode forced onto WASM (#112), the device still failed at session creation:
      "allocation_planner.cc:237 … Could not find OrtValue with name **'_pc'**" (the report before said
      '_sw'). The name changes on every attempt, and it is the exact signature of
      **microsoft/onnxruntime#33426**: ORT **1.24.1+** ships **Abseil 20250814**, whose `raw_hash_set`
      sign-extends a 16-bit per-table seed; JavaScriptCore's optimising tier on ARM64 drops the mask, so
      once a lookup function tiers up it hashes with a different seed than the inserts used and ORT
      can't find its own values (reporter's standalone repro, no ORT; WebKit bug 271866; reported fixed
      in Safari 17.5 — **so the owner's device is most likely on iOS/iPadOS < 17.5**, which also fits
      `pickDevice` never having had WebGPU there: Safari 17 has no `navigator.gpu`). Evidence gathered,
      not assumed: (1) the path in the device error, `/mnt/azure_nvme_temp/_work/1/s/onnxruntime/…`, is
      byte-for-byte the 1.30.0 WASM build's (1.23.2's says `/mnt/vss/…`); (2) ORT's own
      `cmake/deps.txt`: v1.23.2 → Abseil **20250512**, v1.24.1 and v1.30.0 → **20250814**; (3) both
      failing values feed a `ReduceMean`, but the graph is clean (no duplicate outputs, no subgraphs) and
      creates fine on V8 under every option and under WASM-memory caps down to 64 MiB — memory pressure
      gives a clean `std::bad_alloc` at run time, never this error. **Not reproducible here** (no ARM64
      JavaScriptCore in the container) — the device check remains.
      **Fix:** every WASM session in the app is now OURS, on ONNX Runtime Web **1.23.2's plain build**
      (`ORT_WASM_VERSION`, `wasmSession`, the library's `session` hook): the compact model as before, and
      now the full model too (`fullModelOf` reads the library's own pin — same HF URL, same SHA-256 —
      and `modelBytes` fetches + checks + caches it), so the bundle's 1.30.0 is never loaded for WASM.
      **Measured, `tests/bench/ort-pin.mjs`: 1.23.2 output is bit-identical to 1.30.0** for both models
      (max |Δ| = 0, reproduced twice), peak RSS 644–659 vs 624–651 MB (compact) / 1614–1615 vs 1554–1565 MB
      (full, ~4 % higher), steady-state run time within noise.
      WebGPU is **never chosen on WebKit** (`isWebKit` → `pickDevice` = wasm): ORT's JSEP/asyncify
      builds stall WebKit 26.2's OMG tier (microsoft/onnxruntime#26827; community fix = plain WASM
      build). The plain 1.23.2 build is also the smaller one (11.9 MB vs 14.2 MB; its largest function
      bodies are below the size #26827 found to spiral). `capWasmMemory` stays (1.23.2 also asks for a
      4 GiB shared maximum). If a future ORT release fixes #33426, re-run `ort-pin.mjs` before moving.
    - **Deploy stamp — a fix must actually reach the device (2026-10-23).** `index.html` fetches the UI
      `no-cache`, but the separator (`stem-model.js` → worker → core → vendor) loaded unversioned under
      GitHub Pages' `max-age=600`, so a phone could show the new UI's text while running a cached older
      core — which made it impossible to tell from a screenshot which code failed. `pages.yml` now stamps
      `stem-model.js?v=<commit>` (and fails the deploy if the stamp didn't land); `stem-model.js` passes
      the query to the worker and the core, the worker imports the core with its own query, the core
      stamps the vendor bundle. The model URL is deliberately NOT stamped (its Cache-API key must
      survive deploys). Verified in a real browser: `/stem-model.js?v=… /stem-worker.js?v=…
      /stem-model-core.js?v=… /vendor/neural-separate.mjs?v=…`.
    - **Every separation error now says what ran:** `envLabel` appends
      `[stems <build> · ORT <ver> <device> · Safari <x.y> · iOS <a.b>]` (iOS 26 freezes the UA's OS token
      at 18_6, so the Safari `Version/` — the WebKit release — is the number to read). The UI classifies
      on the message without the label, and gives the engine signature (`Could not find OrtValue` /
      `node_index_info` / `Failed to find args for kernel`) its own hint: a WebKit engine fault, update
      iOS/Safari, or import stems — not memory. `std::bad_alloc` (ORT's real OOM) now counts as memory.
    - **Real app, headless Chromium, iPad user agent, low-memory, 17.9 s Peg mix (2026-10-23):** device
      wasm, ORT fetched = `onnxruntime-web@1.23.2/dist/{ort.wasm.min.mjs, ort-wasm-simd-threaded.mjs,
      ort-wasm-simd-threaded.wasm}` and **zero** 1.30.0 requests; 3.9× real time; peak **+554 MB**;
      SDR drums 11.1 · bass 16.2 · other 11.8 dB; all 5 tabs; band majmin 71.1 (perfect stems 70.8).
      Same mix, desktop UA, Low-memory OFF (the full model, now also on our session): weights from the
      library's pinned HF revision (→ `us.aws.cdn.hf.co` Xet CDN), SHA check passed, ORT 1.23.2 only;
      5.9× real time; peak +1450 MB; SDR drums 13.9 · bass 19.2 · other 13.7 dB.
      (`tests/bench/scnet-e2e.mjs` gained `--ua` and `--stamp`; V8 still runs the WASM, so this checks
      the app's routing and the pinned runtime, not JavaScriptCore.)
    - **Device check that remains:** a real iPhone and iPad (iPadOS reports a Mac UA; `isAppleMobile` catches it via touch points, so low-memory mode is on by default there too). Any failure screenshot now carries
      the `[stems … · Safari … · iOS …]` label — read it before theorising. If "Could not find OrtValue" ever
      appears with `ORT 1.23.2` in the label, the #33426 diagnosis is wrong for that device (update iOS, and
      compare the Safari version against 17.5). Int16 stem storage shipped 2026-10-26 (see "Phone memory" below);
      WebGPU on WebKit stays off until measured on a device (#26827).
    - **Device report after #113 (2026-10-25): iPhone ✅ (slow but works); first-generation iPad Pro ❌ "freezes,
      then times out".** That iPad (A9X, 2015/16) is stuck on **iPadOS 16.7 = Safari 16.6**. Checked, not assumed:
      ORT 1.23.2 is built with **Emscripten 4.0.8** (`build_args.py`), whose `MIN_SAFARI_VERSION` is **15.0**, with no
      tail-call / relaxed-SIMD flags; WebAssembly SIMD is Safari **16.4+**; our JS/the bundle/ORT use nothing newer
      than Safari 15.4 (`Float16Array` is feature-detected). So it CAN run there — the problem is time and the page's
      lifecycle: an A9X core is ~3× slower than a current iPhone's, a song takes tens of minutes, iPadOS suspends a
      Safari tab when the screen auto-locks or Safari is backgrounded, and the loader then **retried a failed worker
      run on the MAIN thread** (any error mentioning "import/module/worker") — minutes of WASM on the page's thread
      freeze it until iOS kills it. Fixes (all also help the iPhone):
      - **No main-thread retry** once a worker exists (only a browser that can't construct a module worker falls back).
      - **Screen Wake Lock** for the split (Safari 16.4+; re-requested on `visibilitychange`, released after); if the
        page was hidden during a failed split the error says the split pauses in the background.
      - **Stages** (`opts.onStage`: library → model → runtime → separating, core → worker → page) shown before the
        first progress tick, a **stall warning** (quiet > max(3 min, 4× the device's own gap between progress
        events), naming the stage) and **✕ Cancel** (`cancelStems` / `TTP_STEM_CANCEL`: ends the worker; the promise
        rejects with `err.cancelled`, shown as "Split cancelled.", not an error).
      - **⚡ Faster** = `FAST_STEP` 0.75 (25 % window overlap), default ON when `isLegacyIOS` (Safari `Version/` < 17,
        or the OS token for other iOS browsers), remembered per device. Measured on the compact model (real library,
        ORT 1.23.2, 17 s mix with known stems): **5.5× → 3.7× real time (−34 %), same peak (922 MB max RSS), SDR
        −0.7 drums / −0.9 bass / −0.5 other dB.** A **1.4 s window (F=60)** was measured and REJECTED: −180 MB (742 MB)
        but −1.4 / −4.6 / −2.3 dB and barely faster — don't ship it unless a 2 GB device proves it necessary.
      - **Split a section** (Whole song / 30 / 60 / 90 s, from m:ss): the charts cover that part; the tracks carry
        `offsetSec`. On an A9X a 60 s section is the practical unit.
      - `opts.segment` overrides the compact segment (needed by any other window size; used by the sweep).
      Verified: `npm test` (stage order before the first progress, injected-session stages, a throwing stage callback
      can't break a split, FAST_STEP needs < 75 % of the runs, `isLegacyIOS` on iPadOS 16.7 mobile + desktop-class UAs /
      iOS 15 Chrome vs iOS 17 / 26 / Mac, cancel no-op, no main-thread retry, stage plumbing, wake-lock + section +
      cancel + stall + Faster UI guards; mutation-tested) and the real app in headless Chromium as an iPadOS 16.6
      Safari (UA + `platform` MacIntel + touch): Low-memory and Faster default on, stage text, Cancel → "Split
      cancelled." with the wake lock released, then a 30 s section split → all charts, wake lock 2 requested / 2
      released. **Device check that remains:** the iPad itself (V8, not JavaScriptCore, ran these). If it still
      stalls, the stall line names the stage — "starting the AI runtime" means JSC is compiling the 11.9 MB WASM.
- **Live capture** (`LiveCapture`): `🖥 Capture a tab` (getDisplayMedia, desktop Chrome/Edge,
  "Share tab audio") + `🎙 Record` (mic), raw PCM (ScriptProcessor — the one raw tap iOS
  still has), 15 min cap, silent-take = DRM message, → the SAME `loadBuffer` path as an upload.
  **Deliberately no YouTube/Spotify link downloader**: Spotify is DRM, YouTube's terms bar
  stream downloading, and a zero-server page can't fetch either. Don't add one.
- **Verified:** `npm test` (engine + contract guards) and a headless-Chromium end-to-end run of
  the real app with a stub separator (worker, progress, tabs, groove grid, MIDI, WAV, mixer,
  stem import roles, batch commit, Auto persistence, fake-mic capture) — 17/17. The real SCNet
  run is the device check that remains (HF is unreachable from the dev sandbox).

## Phone memory — Adelaide on an iPhone (2026-10-26)

**Report:** a 3:24 song ("Adelaide", Joe Robinson: voice + guitar) on an iPhone. The tab was killed twice: once
after running everything (A/B clarity, 🥁 Find bar 1 (ML)), and once at the end of a Low-memory + Faster split,
just before the charts appeared. iOS kills the whole page process, workers included. Headless Chromium also runs
workers inside the renderer, so the **largest process's PSS** is the number to watch.
`tests/bench/split-mem-e2e.mjs` (real app, real mp3, iPhone UA, `--pre ab,beat`, PSS every 250 ms → `mem.json`)
measures it phase by phase; `--repo <checkout>` runs an older commit for before/after.

**1. Stems (#129, merged):** 16-bit stems end to end (page → worker as Int16, the core returns Int16 via
`output: "int16"`, `toI16` = encodeWav16's rounding). Streaming block output: everything before the next block's
start is final, so only the 1.5 s cross-fade tail is carried (no whole-song float accumulators; bit-identical in
float). Charting runs **one instrument at a time**, transferring each resampled stem to the engine worker
(`_engineRPC(fn, args, transfer)`; a detached buffer skips the main-thread fallback). Largest process, old → new:
charting **1070 → 641 MB**, after the charts **999 → 551 MB**.

**2. beat_this (this change):** one 1500-frame window needed **~1 GB** of WASM memory (onnxruntime-web 1.23.2,
Node; arena / mem-pattern / optimiser level all 975–1002 MB, so ORT has no lever). The cause is the model: the
frontend attends over TIME separately for each of 32 / 16 / 8 frequency rows (and the 6 main layers over 16
heads). Each is a 1500 × 1500 score matrix, ~288 MB per frontend block before softmax copies.
`scripts/beatthis_export.py` step 0 (`SlicedAttend`) now computes the same attention one (batch × head) slice at
a time: **peak 1,008 → 502 MB**, same run time, session creation 0.9 → 3.8 s, model 22.5 → 24.1 MB
(SHA-256 `b3288b0e…1892`, rebuilt twice byte-identically). Outputs are **identical**: max |Δ logit| = 0 on a
1500-frame input, and identical beats + downbeats on 50/50 GuitarSet solos (`js-eval.mjs`, RSS 1,082 → 521 MB,
0.44× → 0.40× real time). Real app on Adelaide: the beat_this step's largest process **1,301 → 761 MB**.
- **Rejected — shorter windows.** `trackBeatsWithModel(…, { chunk })` exists for benches (memory 1500 → ~1 GB,
  1000 → 664 MB, 750 → 549 MB), but accuracy drops on the 50 solos: beat F **68.0 / 61.5 / 59.9**, downbeat F
  50.1 / 43.9 / 41.4, Acc1 72 / 66 / 60 %. The app keeps 1500 frames; don't trade accuracy for memory here.
- Don't "fix" the model with a frequency-time split of the frontend: its partial transformers attend over time,
  so the frontend is not time-local and can't be run in time pieces with the same result.

**Where it stands (largest process, MB, Adelaide, iPhone UA, Low-memory + Faster):**

| phase | before #129 | #129 | + sliced beat model |
|---|---|---|---|
| decode + chords | 501 | 484 | 484 |
| A/B clarity | 485 | 464 | 474 |
| 🥁 beat_this | 1213 | 1301 | **761** |
| separating | 1275 | 1216 | 1154 |
| charting | 1070 | 641 | 652 |
| done | 999 | 551 | 552 |

**3. Find bar 1 still killed the page on an iPhone (2026-10-27)** — "a few windows in" after uploading an MP3.
Measured (`split-mem-e2e.mjs --pre beat --no-split 1` now records a phase per beat window; 4-min Peg MP3, iPhone
UA): the peak is the model LOAD + first window, not a per-window climb (831 MB; windows 2–8 flat at ~628). In Node,
the beat worker's own WASM heap is only ~160 MB and window length barely moves it (1500 / 1000 / 750 frames →
162 / 135 / 113 MB), so shorter windows are still not worth their accuracy. With V8's optimising compiler off
(`--liftoff-only`) the worker's RSS falls 473 → 234 MB: about half the worker is the engine COMPILING ORT's WASM,
which Safari's JSC also does (OMG tier-up, after a few windows of warm-up), and the page can't control. What the page
CAN control, now done: (1) `_releaseEngineWorker()` ends the idle engine worker (its heap keeps what the chord
analysis grew) before Find bar 1, Guitar → Tab and Split — −82 MB at the beat peak; it is recreated on the next RPC
and never ended with calls in flight; (2) the fresh mono copy is handed over (`TTP_BEAT_MODEL(…, { transfer: true })`),
not copied again; (3) the worker builds the log-mel first (`beatSpecOf` takes and clears `job.pcm`;
`engine.trackBeatsFromSpec`, = `trackBeatsWithModel` exactly) and only then loads the model, and no variable holds
the weights after the session is made. Together: peak **831 → 679 MB**, windows 628 → 549, page after 344 → 278.
Plus stages in the chip (analysing the audio → loading the model → starting the AI runtime → tracking the first
30 s → k/N) and a crash rail (`ttp:beat:inflight`): if iOS ends the page mid-run, the next load says where it was.
**Device check remaining:** Find bar 1 on the iPhone; if it still dies, the crash-rail message names the stage.

The split is now the peak: the compact SCNet working set (~650 MB) plus the page (decoded song, analysis copies,
the growing 16-bit stems — on the device, not in memory, since 2026-12-25: "Splits that survive", ~215 MB less for a
4-minute song late in the split). Next lever if a phone still dies there: drop the page's own float copy of the decoded
song during the split. **Device check remaining:** re-run Adelaide on the iPhone.

## Splitter compared with Guitar-Piano-Audio-Stem-Extract (2026-12-25)

Read `docs/STEM-SPLITTER-COMPARISON-2026-12-25.md` before touching the splitter; bench `tests/bench/stemcompare/`.
- **Keep SCNet.** It beats htdemucs_6s on drums, bass and the guitar + keys group. The other app's edge is separate guitar / piano stems,
  disk-saved resumable runs and the cleanup engine. **htdemucs weights stay out of TTP**: their author says they are not MIT, "only for
  scientific purposes" (demucs#327); the "MIT" label in the other repo's registry is wrong.
- **Guitar → Tab note F1** on a band mix: TTP "other" 57.6 → htdemucs guitar 80.7 (perfect stem 86.9); on dense Slakh songs it is
  WORSE (36.1 → 24.7: clean electric guitars land in "other" / "piano"). Use a guitar stem only when it holds most of the group's energy.
- Splitting does not improve chords (again). Light cleanup before reading: hum 56.8 → 66.8 majmin, other damage +1–2; mastering adds nothing.
- Spleeter 5 stems (piano, licence looks clean): 8–10× faster, no gain in tab notes. Don't re-derive.
- Same origin = shared OPFS: the other app's stems (`device-run/*.wav`) can be opened here without a copy. Plan steps 1–5 in the doc.

## Clean up — hum, noise and damage removed before reading (2026-12-25)

Step 3 of the splitter plan (owner's go-ahead 2026-12-25). Tables, method, limits: **`docs/CLEAN-UP.md`**. Audio panel only.
- **`clean-core.js`** (pure) decides what is found, offered and fixed; `clean-worker.js` / `clean-audio.js` (`window.TTP_CLEAN`) run it; the engine is the Stem
  Splitter app's, vendored in `vendor/stemsplit-enhance-<id>/`. **Never edit the vendored files**: change them there, commit, run `node scripts/vendor_enhance.mjs`.
- **Offered by itself only for faults that cost accuracy** (hum or steady noise within 15 dB of the music, cancelling channels); never cleaned without a tap. 0 false
  offers on 81 unseen clean recordings. Held-out reading: hum 6 dB under, chords 45.6 → 62.0 majmin; loud room noise, guitar notes 75.2 → 81.8; clean ones unchanged.
- **`steadyNoise` works without quiet gaps** (percentiles over time per frequency). Two conditions, both needed: spread ≤ 6 dB (music moves) AND roughness ≤ 5 dB
  below 400 Hz (a held organ chord or pad is steady too, but peaky). Don't drop either; don't raise the noise estimate back to P20 (it eats music).
- **The cleaned AudioBuffer replaces `ref.current.audioBuf`** through `installBuffer`, so every reader and player uses it; the original waits in `ref.current.before`
  (dropped on a phone when a split starts, decoded again from `ref.current.file`). A finished cleanup calls `rereadRef`: with chord edits on the chart it asks first.
- **Decoded audio is always one or two channels** (`foldToStereo` inside `decodeAudioBytes`, the only decoder). **A slow reader must check `whileLoaded()`** before it writes a
  result, and nothing may swap the recording while `reading` is true (Codex, PR #219).
- Test signals must not be perfectly periodic (a repeating pattern is a comb of exact lines, 50 / 60 Hz among them).
- Memory: a 4-minute song peaks at 723 MB while cleaning, under its own first reading (775; dev page, headless Chromium). No real phone and no real hummy home recording tested yet.
- Tests: `tests/clean-audio.mjs` (in `npm test`), `bench/cleanup-e2e.mjs`, `bench/cleanup/`. `loadEngine` in the benches now writes its copy atomically (parallel runs read half files).

## Splits that survive a locked phone or a closed tab (2026-12-25)

Step 4 of the splitter plan (owner's go-ahead 2026-12-25). Read `docs/SPLITS-SURVIVE.md` before touching the splitter's blocks, worker or panel.
- **`split-store.js`** (pure rules, storage injected) keeps a running split in OPFS `ttp-split/`: the song, then per finished block (30 s low-memory / 60 s) the float overlap
  FIRST, then the tracks. A resumed split is **bit for bit** the uninterrupted one. The other app's `device-run/` is on the same origin: never write there.
- **The worker writes, the page only reads** (Safari < 26). No song or tracks in the worker's memory while saving; the page loads the tracks after the worker has ended. Not possible to save
  (Private Browsing, no room) → in memory as before; a save that fails half-way never ends a split.
- **"Can't be read" is `busy`, never "nothing saved".** One split at a time across tabs (Web Lock `ttp-split`); another tab's lock and its `ttp:stems:inflight` mark are left alone.
- **The job outlives the panel** (`stem-model.js` `_job`, `TTP_SPLIT.attach`; `_splitWatch` = wake lock + mark, module level). `follow` handles its end; it charts through `latest.current` (current settings).
- Anything that changes the stems' samples goes into `recipeFor` (stem-model-core.js); a saved split with another recipe starts over from the saved song.
- Tests: `tests/split-{survive,resume,glue}.mjs` (kill after every write; `mock-opfs.mjs`), `bench/splitsurvive-e2e.mjs` (a really crashed tab; `--real 1`), a real split in `bench/deployed-e2e.mjs`.
  **Not tested on a real iPhone / iPad yet.**
