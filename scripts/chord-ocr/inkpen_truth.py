# inkpen_truth.py <pdf> <outdir> [first last] : pop_truth.py for books set in Sibelius' Inkpen2 hand-copied font (the
# Django Fakebook, a digital PDF). Chord names are text in the font "Inkpen2Chords" with ordinary letters; the drawn
# look is a hand-copied book. → pages at 1500 px + chords.json {page, box, label as drawn, codes}.
# Codes checked against rendered pages (2026-12-24): 0 / º = the raised diminished circle → "o", Ø = half-diminished → "ø",
# "ma7" = maj7 as drawn. Codes not confirmed (% µ å Á and stray letters) get label null. Needs PyMuPDF.
import fitz, json, os, sys
pdf, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
d = fitz.open(pdf)
a, b = (int(sys.argv[3]), int(sys.argv[4])) if len(sys.argv) > 4 else (1, len(d))
MAP = {**{c: c for c in "ABCDEFG/b#-792456813+()sumat"}, "0": "o", "º": "o", "Ø": "ø"}
res, skipped = [], 0
for pi in range(a - 1, min(b, len(d))):
    pg = d[pi]; z = 1500 / pg.rect.width; f = os.path.join(out, f"p-{pi + 1:03d}.png")
    chars = [(c["bbox"], c["c"], s["size"], c["origin"][1]) for bl in pg.get_text("rawdict")["blocks"] for l in bl.get("lines", [])
             for s in l["spans"] if s["font"].endswith("Inkpen2Chords") for c in s["chars"] if c["c"].strip()]
    if not chars: continue
    if not os.path.exists(f): pg.get_pixmap(matrix=fitz.Matrix(z, z), colorspace=fitz.csGRAY).save(f)
    chars.sort(key=lambda c: (round(c[3] / 4), c[0][0]))
    groups = []
    for c in chars:
        g = groups[-1] if groups else None
        if g and abs(g[-1][3] - c[3]) < 0.3 * c[2] and -0.3 * c[2] < c[0][0] - g[-1][0][2] < 0.12 * c[2]: g.append(c)
        else: groups.append([c])
    for g in groups:
        codes = "".join(c[1] for c in g); lab = "".join(MAP.get(c, "?") for c in codes)
        if "?" in lab or lab[0] not in "ABCDEFG" or lab.endswith("/"): lab = None; skipped += 1
        box = [min(c[0][0] for c in g), min(c[0][1] for c in g), max(c[0][2] for c in g), max(c[0][3] for c in g)]
        res.append({"page": os.path.basename(f), "box": [round(v * z) for v in box], "label": lab, "codes": codes})
json.dump(res, open(os.path.join(out, "chords.json"), "w"), ensure_ascii=False)
print(len(res), "chords,", skipped, "skipped, pages", len({r["page"] for r in res}))
