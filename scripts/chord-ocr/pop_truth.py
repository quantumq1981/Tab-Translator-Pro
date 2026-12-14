# pop_truth.py <pdf> <outdir> : render every page at 1500 px (gray) and write chords.json — each chord from the
# MoiraChd / MoiraChdAlt text layer (Hal Leonard's "Real Book" hand-copied chord fonts, as in The Real Pop Book's
# PDF) as {page, box (px), label as drawn, codes}. The fonts have no Unicode map: their codes were read off rendered
# examples (2026-12-14) — m7 → "-7", M7 / µ7 → "maj7", s4 → "sus4", ! → "11", 0 → "13", N (alone) → "N.C.", a
# lowercase root is the same root drawn another way. Chords with codes not confirmed that way ((add…, (no3rd),
# stacked diagonal slashes, volta numbers) get label null. Needs PyMuPDF (pip install pymupdf).
import fitz, json, os, sys
pdf, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
d = fitz.open(pdf)
CHD = {**{c: c for c in "ABCDEFG/"}, **{c: c.upper() for c in "abcdefg"}, "?": "#", "m": "-", "7": "7"}
ALT = {"b": "b", "#": "#", "m": "-", "s": "sus", "M": "maj", "µ": "maj", "o": "o", "!": "11", "0": "13",
       **{c: c for c in "2456789"}}
res, skipped = [], 0
for pi, pg in enumerate(d):
    z = 1500 / pg.rect.width
    if not os.path.exists(os.path.join(out, f"p-{pi + 1:03d}.png")):
        pg.get_pixmap(matrix=fitz.Matrix(z, z), colorspace=fitz.csGRAY).save(os.path.join(out, f"p-{pi + 1:03d}.png"))
    chars = []
    for b in pg.get_text("rawdict")["blocks"]:
        for l in b.get("lines", []):
            for s in l["spans"]:
                if "MoiraChd" not in s["font"]: continue
                alt = s["font"].endswith("Alt")
                for ch in s["chars"]:
                    chars.append((ch["bbox"], ch["c"], alt, s["size"]))
    # chords: chars on one line (vertical overlap) that touch (gap < 0.35 × font size); a space splits
    chars.sort(key=lambda c: (round(c[0][3] / 6), c[0][0]))
    groups = []
    for c in chars:
        bb, t, alt, size = c
        if t.strip() == "": groups.append(None); continue
        g = groups[-1] if groups else None
        if g and g[-1][0][2] > bb[0] - 0.35 * size and bb[0] >= g[-1][0][0] - 1 and min(g[-1][0][3], bb[3]) - max(g[-1][0][1], bb[1]) > -0.3 * size:
            g.append(c)
        else: groups.append([c])
    for g in groups:
        if not g: continue
        codes = "".join(("~" if a else "") + t for _, t, a, _ in g)
        lab, ok = "", True
        for _, t, a, _ in g:
            m = (ALT if a else CHD).get(t)
            if m is None: ok = False; break
            lab += m
        if codes == "~N": lab, ok = "N.C.", True
        if not ok or not lab or lab[0] not in "ABCDEFGN" or (lab.count("/") and not lab.split("/")[-1][:1] in "ABCDEFG"):
            skipped += 1; lab = None
        x0 = min(c[0][0] for c in g) * z; y0 = min(c[0][1] for c in g) * z; x1 = max(c[0][2] for c in g) * z; y1 = max(c[0][3] for c in g) * z
        res.append({"page": f"p-{pi + 1:03d}.png", "box": [round(x0), round(y0), round(x1), round(y1)], "label": lab, "codes": codes})
json.dump(res, open(os.path.join(out, "chords.json"), "w"))
print(len(res), "chords,", skipped, "skipped")
