# stemcompare — TTP's splitter vs Guitar-Piano-Audio-Stem-Extract

Dev-only, not in `npm test`. Results: `docs/STEM-SPLITTER-COMPARISON-2026-12-25.md`. Data and models stay out of the repo.

    export STEMCMP=<work folder> STEMEXTRACT=<Guitar-Piano-Audio-Stem-Extract checkout>     # Node >= 22.18

Work folder: `ort/` (`npm i onnxruntime-node@1.23.2`), `log/`, `gsmix/`, `slmix/`, `models/` with the Extractor's
`candidate-memory.onnx` + `.data` and SCNet's `scnet.int8.onnx` (revision and SHA-256 in `models/scnet-compact/NOTICE`), `gs/0000.parquet`
(jhartquist/guitarset), `babyslakh.tgz` (zenodo.org/records/4603870), `spl/model*` (Deezer `5stems.tar.gz`).
Python: numpy scipy soundfile soxr pyarrow pyyaml mido, fluidsynth + FluidR3_GM; TensorFlow for `spleeter5.py`.

| Script | Does |
|---|---|
| `make_gs.py`, `make_slakh.py` | build the band mixes / the Slakh clips |
| `split.mjs <ttp\|ttpc\|ext> <mix dir> [threads]` | split with that app's own engine code |
| `spleeter5.py <mix dir> [source] [tag]` | Spleeter 5 stems; `ttp.other hyb` = the hybrid |
| `sdr.py`, `best.py` | separation scores; TTP's group divided by the Extractor's estimate |
| `score.mjs <mix dir> <0\|1>` | guitar note F1 and chord accuracy (even / odd clips) |
| `source.mjs <mix dir> [threads]` | Guitar → Tab's track choice (`guitarTabSource`): note F1 of the guitar track, the whole group, TTP's "other", and what the rule picks |
| `clean.mjs <from,to>` | damaged recordings before / after the Extractor's cleanup |

A second, unseen set: `OUT=gsmix2 PICK=0,3,5,6,9,10,12,13,15,16 python make_gs.py` and `OUT=slmix2 SKIP=8 MAX=12 python make_slakh.py`.
