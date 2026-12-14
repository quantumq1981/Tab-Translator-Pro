# ia_words.py <pdf> <outdir> [first last] : for a SCANNED book that carries an invisible machine-OCR text layer
# (Internet Archive scans: "GlyphLessFont" / "InvisibleOCR"), render each page at 1500 px wide (gray) as
# p-NNN.png and write words.json — every text-layer word as {page, box (px, x0 y0 x1 y1), text}.
# The text layer is NOISY (it reads "Bmaj13" as "Bmajl3"), so these words are NOT labels by themselves:
# ia_export.mjs keeps a chord crop only where this word and Scan's own reader agree. Needs PyMuPDF.
import fitz, json, os, sys
pdf, out = sys.argv[1], sys.argv[2]
first = int(sys.argv[3]) if len(sys.argv) > 3 else 1
d = fitz.open(pdf)
last = int(sys.argv[4]) if len(sys.argv) > 4 else len(d)
os.makedirs(out, exist_ok=True)
words = []
for pi in range(first - 1, last):
    pg = d[pi]
    z = 1500 / pg.rect.width
    name = f"p-{pi + 1:03d}.png"
    if not os.path.exists(os.path.join(out, name)):
        pg.get_pixmap(matrix=fitz.Matrix(z, z), colorspace=fitz.csGRAY).save(os.path.join(out, name))
    for x0, y0, x1, y1, t, *_ in pg.get_text("words"):
        words.append({"page": name, "box": [round(x0 * z), round(y0 * z), round(x1 * z), round(y1 * z)], "text": t})
json.dump(words, open(os.path.join(out, "words.json"), "w"))
print(f"{last - first + 1} pages, {len(words)} words")
