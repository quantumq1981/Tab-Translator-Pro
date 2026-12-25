"""The chord model the audio reader uses on whole records: lv-chordia's network → models/chord-net/chord-net.onnx.

  pip download --no-deps -d <dir> lv-chordia==1.1.0 && unzip <dir>/*.whl -d <dir>/x
  python3 -I scripts/chord_net_export.py <dir> models/chord-net/chord-net.onnx

Model: "Large-Vocabulary Chord Transcription via Chord Structure Decomposition" (Jiang, Chen, Li, Xia, ISMIR 2019), the released
fold 0 of 5, MIT (Copyright (c) 2023 Music X Lab). One of the five folds, not their average: on the band's dev recordings the five find
the root equally well and averaging them gained nothing (docs/SYNHARMONICS-V2.md §13).
The checkpoint is a legacy pickle: it is read here as DATA, by an unpickler that knows tensors and nothing else, never torch.load.
The network is written out below and the weights are loaded strictly, so a mismatch fails. Input [1, T, 252] constant-Q magnitudes
(engine.tsx chordNetCqt: 36 bins an octave, bins 18 … 269 above F#0, 512-sample hop at 22.05 kHz); output [1, T, 100] logits
(73 triad · 13 bass · 4 seventh · 4 ninth · 3 eleventh · 3 thirteenth)."""
import collections, glob, hashlib, os, pickle, struct, sys
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
WHEEL = "292241f03e1029e6739ee7a2a91fbe348c25c97b8b3641db76cbef9f9dee0cb0"

DT = {"FloatStorage": np.float32, "LongStorage": np.int64, "DoubleStorage": np.float64, "IntStorage": np.int32}
class Sto:
    def __init__(self, dt): self.dt = dt
class Reader(pickle.Unpickler):
    stor = None
    def find_class(self, m, n):
        if (m, n) == ("collections", "OrderedDict"): return collections.OrderedDict
        if (m, n) == ("torch._utils", "_rebuild_tensor_v2"): return lambda st, off, size, stride, *a: ("T", st, off, tuple(size), tuple(stride))
        if m == "torch" and n in DT: return Sto(DT[n])
        raise pickle.UnpicklingError(f"refused {m}.{n}")
    def persistent_load(self, pid):
        _, ty, key, _, numel, *_ = pid; self.stor.setdefault(key, [ty.dt, numel, None]); return key
def read_checkpoint(path):
    with open(path, "rb") as f:
        assert Reader(f).load() == 0x1950a86a20f9469cfc6c and Reader(f).load() == 1001; Reader(f).load()
        u = Reader(f); u.stor = {}; obj = u.load()
        for k in Reader(f).load():
            n = struct.unpack("<q", f.read(8))[0]; dt, num, _ = u.stor[k]; assert n == num
            u.stor[k][2] = np.frombuffer(f.read(n * np.dtype(dt).itemsize), dtype=dt)
    def tensor(t):
        _, k, off, size, stride = t; a = u.stor[k][2]
        return torch.from_numpy(np.lib.stride_tricks.as_strided(a[off:], size, [s * a.itemsize for s in stride]).copy())
    return {k: tensor(v) for k, v in obj["net"].items()}

class ChordNet(nn.Module):
    def __init__(self):
        super().__init__(); c = [1, 16, 16, 16, 32, 32, 32, 64, 64, 80, 80]; self.names = ["1a", "1b", "1c", "2a", "2b", "2c", "3a", "3b", "4a", "4b"]
        self.conv = nn.ModuleDict({k: nn.Conv2d(c[i], c[i + 1], 3, padding=(1, 0 if k[0] == "4" else 1)) for i, k in enumerate(self.names)})
        self.lstm = nn.LSTM(240, 96, batch_first=True, bidirectional=True); self.fc = nn.Linear(192, 100)
    def load(self, net):
        m = {f"conv.{k}.{w}": net[f"audio_feature_block.conv{k}.{w}"] for k in self.names for w in ("weight", "bias")}
        m.update({"lstm." + k[6:]: v for k, v in net.items() if k.startswith("lstm1.")}); m.update({"fc." + k[10:]: v for k, v in net.items() if k.startswith("final_fc1.")})
        self.load_state_dict(m, strict=True); return self.eval()
    def forward(self, x):
        y = x[:, None]
        for k in self.names:
            y = F.selu(F.instance_norm(self.conv[k](y)))
            if k in ("1c", "2c"): y = F.max_pool2d(y, (1, 3))
            if k == "3b": y = F.max_pool2d(y, (1, 4))
        y = y.transpose(1, 2).reshape(1, -1, 240)
        return self.fc(self.lstm(y)[0])

if __name__ == "__main__":
    src, out = sys.argv[1], sys.argv[2]
    whl = glob.glob(src + "/*.whl")[0]; assert hashlib.sha256(open(whl, "rb").read()).hexdigest() == WHEEL, "not the pinned wheel"
    ck = glob.glob(src + "/x/*.data/data/share/lv-chordia/cache_data/*_s0.best.sdict")[0]
    net = ChordNet().load(read_checkpoint(ck)); print("parameters", sum(p.numel() for p in net.parameters()), "checkpoint", hashlib.sha256(open(ck, "rb").read()).hexdigest())
    torch.manual_seed(0); x = torch.rand(1, 600, 252)
    with torch.no_grad():
        ref = {t: net(x[:, :t]).numpy() for t in (600, 251)}
        torch.onnx.export(net, (x,), out, input_names=["cqt"], output_names=["logits"], dynamic_axes={"cqt": {1: "T"}, "logits": {1: "T"}}, opset_version=17, dynamo=False)
    import onnx, onnxruntime as ort
    m = onnx.load(out); m.producer_version = ""; m.doc_string = ""; onnx.checker.check_model(m); onnx.save(m, out)
    s = ort.InferenceSession(out, providers=["CPUExecutionProvider"])
    for t, r in ref.items(): print(t, "frames: max |onnx - torch| =", float(np.abs(s.run(None, {"cqt": x[:, :t].numpy()})[0] - r).max()))
    print(os.path.getsize(out), "bytes, ops", sorted({n.op_type for n in m.graph.node})); print("sha256", hashlib.sha256(open(out, "rb").read()).hexdigest())
