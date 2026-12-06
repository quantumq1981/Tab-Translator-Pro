# Whisper benchmark — can speech recognition time lyrics for song structure?

Write-up and numbers: `docs/WHISPER-BENCH.md`. Nothing here runs in `npm test`.

```sh
cd tests/bench/whisper && mkdir -p work/audio && cd work
npm init -y && npm install @huggingface/transformers@3.8.1 --onnxruntime-node-install-cuda=skip
for f in peg:"Peg VOCALS ONLY - CzTvVJ.mp3" heart:Heartofrocknrollisolatedvocalharmony.m4a 25or6:"25 or 6 to 4 Iso-Vocals three parts full track.m4a"; do
  ffmpeg -v error -y -i "../../../../${f#*:}" -ac 1 -ar 16000 "audio/${f%%:*}.wav"; done
export HF_HUB_DISABLE_XET=1
node ../transcribe.mjs onnx-community/whisper-small q8 audio/25or6.wav audio/heart.wav audio/peg.wav   # → out-*.json
cd .. && WB=./work node score.mjs out-onnx-community_whisper-small-q8.json   # SHOW=1 prints the lines
WB=./work node oracle.mjs                                                     # perfect-text conditions (aligner / spread in sections)
cd work && node ../speed.mjs onnx-community/whisper-base q8                   # native ONE thread, 60 s of Peg
```

- `transcribe.mjs <model> <q8|fp32> <wav…>` — transformers.js pipeline, segment timestamps, 30 s chunks; peak RSS.
  Use the multilingual models: transformers.js 3.8.1 returns EMPTY output for the `.en` models with timestamps on.
  An `outw-` file (word timestamps, `return_timestamps: "word"`, the `_timestamped` models) is scored by
  regrouping words on the stem's sung phrases.
- `score.mjs <out-*.json…>` — per stem: share of singing covered, segment time that is sung, segment start → nearest
  sung-phrase onset, lines inside repeated runs; sections audio-only vs `sectionsWithLyrics`, scored against
  `truth.json` (boundary F ±3 s; chorus / verse / unsung per 0.5 s). `SPLIT=1` cuts segments at sentences and
  capitals, `SNAP=1` moves the pieces to sung onsets.
- `truth.json` — section times hand-annotated by Claude from the stems' sung stretches and the small transcript
  (±2 s). Times only, no lyrics. Not the artists' structure; two songs.
- Transcripts are NOT committed (they are the songs' lyrics).
