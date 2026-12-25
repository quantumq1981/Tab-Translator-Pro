"""Continue training a SHIPPED reader on REAL crops cut from the owner's books (export_real.mjs / export_pop.mjs:
each crop is the box the page reader found, at native resolution, with its chord as drawn), mixed with the
usual synthetic images (synth.py, synth_rb.py, synth_extra.py). A distillation term holds the net to the
shipped reader on the synthetic images, so what it read before stays read (the same rule as finetune_nc.py).
Checkpoints every 250 steps are scored on held-out REAL crops (songs never trained on) and on a fixed set
rendered in the held-out fonts (Kalam, Schoolbell): choose on the real held-out crops, check the fonts set
didn't drop.

Usage: finetune_real.py <steps> <out.pt> <base.pt> <train index.json>[,more] <val index.json>[,more]
  An index is a list of {crop, label} next to its crops; label "" = not a chord (read as nothing).
  env REAL (0.4: share of real crops in a batch), LR (2e-4), DISTILL (0.5), EXTRA (0.2), RB_SHARE (0.3),
      WEIGHTS ("1,..." sampling weight per train index), HOLD_N (600)
Nothing here ships; the crops are copies of published pages and stay out of the repo."""
import copy, json, math, os, random, re, sys, time
import numpy as np, torch, torch.nn as nn
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import synth, synth_rb, synth_extra
from train import Net, IDX, decode
torch.set_num_threads(4)
REAL = float(os.environ.get("REAL", "0.4")); EXTRA = float(os.environ.get("EXTRA", "0.2")); SHARE = float(os.environ.get("RB_SHARE", "0.3"))

def load_index(paths):
    sets = []
    for p in paths.split(","):
        d, items = os.path.dirname(p), []
        for it in json.load(open(p)):
            lab = it["label"]
            if lab is None or lab == "?" or not all(c in IDX for c in lab): continue
            items.append((Image.open(os.path.join(d, it["crop"])).convert("L"), lab))
        sets.append(items)
    return sets

def drop_numbers(real, reader):
    """Take out the crops labelled "not a chord" that the starting reader reads as a bare number. On the synthetic images a
    bar number is labelled with its digits (the app re-anchors bars on them): real crops that call a "7" nothing teach the
    net to stop reading bar numbers (measured 2026-12-25: 92 % → 76 % of them after 500 steps)."""
    out, n = [], 0
    with torch.no_grad():
        for s in real:
            keep = []
            for im, lab in s:
                t = read_one(reader, synth.to_input(im)) if lab == "" else "A"
                if re.fullmatch(r"[^A-G\d]?\d{1,3}\D?", t): n += 1
                else: keep.append((im, lab))
            out.append(keep)
    return out, n

def light(rng, im):
    """A real crop is already a real page: lighter augmentation than the synthetic images (no added staff line)."""
    if rng.random() < 0.5: return im
    return synth.augment(rng, im, line=False)

class Mix(torch.utils.data.IterableDataset):
    def __init__(s, real, weights): s.real, s.w = real, weights
    def __iter__(s):
        wi = torch.utils.data.get_worker_info()
        rng = random.Random(7919 * (wi.id if wi else 0) + int(time.time() * 1000) % 100000)
        fonts = synth.text_fonts(); hand = synth_rb.hand_fonts(fonts)[0]
        while True:
            if rng.random() < REAL:
                im, lab = rng.choice(rng.choices(s.real, s.w)[0])
                yield synth.to_input(light(rng, im)), lab, True
                continue
            if rng.random() < EXTRA: r = synth_extra.render_extra(rng, fonts)
            elif rng.random() < SHARE: r = synth.render_other(rng, hand) if rng.random() < 0.2 else synth_rb.render_rb(rng, fonts)
            else: r = synth.render(rng, fonts)
            if r and all(c in IDX for c in r[1]): yield r[0], r[1], False

def collate(b):
    W = max(x.shape[1] for x, _, _ in b); W = int(math.ceil(W / 4) * 4)
    X = np.zeros((len(b), 1, 32, W), np.float32)
    for i, (x, _, _) in enumerate(b): X[i, 0, :, :x.shape[1]] = 1 - x / 255.0
    labs = [l for _, l, _ in b]
    tg = torch.tensor([IDX[c] for l in labs for c in l], dtype=torch.long); ln = torch.tensor([len(l) for l in labs], dtype=torch.long)
    return torch.from_numpy(X), tg, ln, torch.tensor([0.0 if r else 1.0 for _, _, r in b])

def read_one(net, x):
    """One crop at a time, as the app reads it (a batch pads to its widest crop and reads differently)."""
    X = torch.from_numpy((1 - x / 255.0).astype(np.float32))[None, None]
    return decode(net(X).log_softmax(-1))[0]

def score(net, data):
    net.eval(); ok = 0; bad = []
    with torch.no_grad():
        for x, w in data:
            g = read_one(net, x); ok += g == w
            if g != w and len(bad) < 12: bad.append(f"{w or '∅'}→{g or '∅'}")
    net.train(); return ok / max(1, len(data)), bad

def fonts_set(n, seed=11):
    """Fixed images in the held-out fonts (Kalam, Schoolbell, Liberation Serif)."""
    rng = random.Random(seed); ho = synth.text_fonts(True); out = []
    while len(out) < n:
        r = synth.render(rng, ho)
        if r and all(c in IDX for c in r[1]): out.append((r[0], r[1]))
    return out

def bn_eval(net):
    for m in net.modules():
        if isinstance(m, nn.BatchNorm2d): m.eval()

if __name__ == "__main__":
    steps, out, base, tr, va = int(sys.argv[1]), sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5]
    real = load_index(tr); w = [float(v) for v in os.environ.get("WEIGHTS", ",".join("1" * len(real))).split(",")]
    start = Net(); start.load_state_dict(torch.load(base, map_location="cpu")); start.eval()
    real, dropped = drop_numbers(real, start)
    vals = [[(synth.to_input(im), lab) for im, lab in s] for s in load_index(va)]
    held = fonts_set(int(os.environ.get("HOLD_N", "600")))
    print("train real crops", [len(s) for s in real], f"({dropped} bare numbers left out)", "val", [len(v) for v in vals], "held-out fonts", len(held), flush=True)
    def report(tag):
        rs = [score(net, v) for v in vals]; h, _ = score(net, held); bn_eval(net)
        print(f"{tag}  real val {' / '.join(f'{100*a:.1f}%' for a, _ in rs)}  held-out fonts {100*h:.1f}%  {' '.join(rs[0][1][:8])}", flush=True)
    net = Net(); net.load_state_dict(torch.load(base, map_location="cpu")); net.train(); bn_eval(net)
    teacher = copy.deepcopy(net).eval()
    for p in teacher.parameters(): p.requires_grad_(False)
    report("base")
    dl = torch.utils.data.DataLoader(Mix(real, w), batch_size=48, num_workers=3, collate_fn=collate, prefetch_factor=4)
    lr = float(os.environ.get("LR", "2e-4")); lam = float(os.environ.get("DISTILL", "0.5"))
    opt = torch.optim.AdamW(net.parameters(), lr, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, lr, total_steps=steps, pct_start=0.1)
    ctc = nn.CTCLoss(zero_infinity=True); t0 = time.time(); run = 0
    for step, (X, tg, ln, keep) in enumerate(dl):
        lp = net(X).log_softmax(-1)
        T = torch.full((X.shape[0],), lp.shape[1], dtype=torch.long)
        loss = ctc(lp.transpose(0, 1), tg, T, ln)
        if lam > 0 and keep.sum() > 0:
            with torch.no_grad(): tp = teacher(X).log_softmax(-1)
            kl = (tp.exp() * (tp - lp)).sum(-1).mean(-1)
            loss = loss + lam * (kl * keep).sum() / keep.sum()
        opt.zero_grad(); loss.backward(); nn.utils.clip_grad_norm_(net.parameters(), 5); opt.step(); sched.step()
        run = loss.item() if step == 0 else 0.98 * run + 0.02 * loss.item()
        if (step + 1) % 250 == 0 or step + 1 == steps:
            report(f"step {step+1} loss {run:.3f} {time.time()-t0:.0f}s")
            torch.save(net.state_dict(), out.replace(".pt", f"_{step+1}.pt"))
        if step + 1 >= steps: break
    torch.save(net.state_dict(), out)
