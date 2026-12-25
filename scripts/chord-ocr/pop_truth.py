# pop_truth.py <pdf> <outdir> : render every page at 1500 px (gray) and write chords.json — each chord from the
# MoiraChd / MoiraChdAlt text layer (Hal Leonard's "Real Book" hand-copied chord fonts, as in The Real Pop Book's
# PDF) as {page, box (px), label as drawn, codes}. The fonts have no Unicode map: their codes were read off rendered
# examples (2026-12-14; add…, volta numbers, 5 / 9 in the main font and the tall diagonal slash "?" added 2026-12-25) — m7 → "-7", M7 / µ7 → "maj7", s4 → "sus4", ! → "11", 0 → "13", N (alone) → "N.C.", a
# lowercase root is the same root drawn another way. Chords with codes not confirmed that way get
# label null. Needs PyMuPDF (pip install pymupdf).
import fitz, json, os, re, sys
pdf, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
d = fitz.open(pdf)
CHD = {**{c: c for c in "ABCDEFG/"}, **{c: c.upper() for c in "abcdefg"}, "?": "#", "m": "-", "7": "7"}
ALT = {"b": "b", "#": "#", "m": "-", "s": "sus", "M": "maj", "µ": "maj", "o": "o", "!": "11", "0": "13",
       **{c: c for c in "2456789"}}
CHD.update({c: c for c in "0123456789()"}); CHD.update(s="sus", b="B", M="maj")
ALT.update({c: c for c in "1ABCDEFG()/"}); ALT.update({"a": "A", "c": "C", "d": "D", "e": "E", "f": "F", "g": "G", "N": "N.C.", "'": "add"})
del CHD["?"]
VOLTA = "≤ø¿£¡™≥.,"                                  # ending-bracket numbers set in the chord font
OK = re.compile(r"^\(?(N\.C\.|[A-G][b#]?(-|o|maj|sus|add|[0-9]|[b#]|\(|\)|/(?=9))*)(/[A-G][b#]?)?\)?$")
glyph = lambda c: (ALT if c[2] else CHD).get(c[1])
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
    # chords: left to right, a glyph joins the chord it touches (gap < 0.35 x font size, overlapping in height); a space
    # ends the chord on its line. (Rows used to be cut by rounded y, which split raised suffixes and lowered basses off.)
    chars.sort(key=lambda c: c[0][0])
    groups, closed = [], set()
    for c in chars:
        bb, t, alt, size = c
        best = None
        for gi in range(len(groups) - 1, max(-1, len(groups) - 40), -1):
            g = groups[gi]
            if gi in closed: continue
            gy0, gy1, gx1 = min(q[0][1] for q in g), max(q[0][3] for q in g), max(q[0][2] for q in g)
            if min(gy1, bb[3]) - max(gy0, bb[1]) > 0.3 * min(gy1 - gy0, bb[3] - bb[1]) and -1.2 * size < bb[0] - gx1 < 0.35 * size:
                best = gi; break
        if t.strip() == "":
            if best is not None: closed.add(best)
            continue
        if best is None: groups.append([c])
        else: groups[best].append(c)
    groups = [[c for c in g if c[2] or c[1] not in VOLTA] for g in groups]                                  # "1." of an ending bracket
    groups = sorted((g for g in groups if g), key=lambda g: g[0][0][0])
    ends = lambda g: (min(c[0][1] for c in g), max(c[0][3] for c in g), max(c[0][2] for c in g))
    for g in [g for g in groups if not (g[0][1] in "ABCDEFGabcdefg" and not g[0][2]) and not (g[0][2] and g[0][1] == "N") and "".join(c[1] for c in g)[:2].upper() not in ("(A", "(B", "(C", "(D", "(E", "(F", "(G")]:
        y0, y1, _ = ends(g); size = g[0][3]                                                                  # "(add9)" after a gap belongs to the root on its left
        left = [h for h in groups if h is not g and h[0][0][0] < g[0][0][0] and min(ends(h)[1], y1) - max(ends(h)[0], y0) > 0 and -0.5 * size < g[0][0][0] - ends(h)[2] < size]
        if left: max(left, key=lambda h: ends(h)[2]).extend(g); groups = [h for h in groups if h is not g]
    for g in groups:
        codes = "".join(("~" if a else "") + t for _, t, a, _ in g)
        slash = [c for c in g if c[1] == "?"]
        if slash:                                                                                            # a tall diagonal slash: the chord above it, the bass below
            my = (slash[0][0][1] + slash[0][0][3]) / 2
            up = [c for c in g if c is not slash[0] and (c[0][1] + c[0][3]) / 2 < my]; dn = [c for c in g if c is not slash[0] and c not in up]
            if not dn: k = g.index(slash[0]); up, dn = g[:k], g[k + 1:]                                     # both on one baseline (the font lowers the bass itself)
            seq = [glyph(c) for c in up] + ["/"] + [glyph(c) for c in dn]
        else: seq = [glyph(c) for c in g]
        lab = None if None in seq else "".join(seq)
        if lab is None or not OK.match(lab): skipped += 1; lab = None
        x0 = min(c[0][0] for c in g) * z; y0 = min(c[0][1] for c in g) * z; x1 = max(c[0][2] for c in g) * z; y1 = max(c[0][3] for c in g) * z
        res.append({"page": f"p-{pi + 1:03d}.png", "box": [round(x0), round(y0), round(x1), round(y1)], "label": lab, "codes": codes})
json.dump(res, open(os.path.join(out, "chords.json"), "w"))
print(len(res), "chords,", skipped, "skipped")
