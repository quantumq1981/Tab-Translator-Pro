"""Write the train / validation crop lists finetune_real.py reads, from the two exporters' index.json files.

Usage: split_real.py <real_dev dir> <pop_crops dir> [fixes.json]
  <real_dev dir>   export_real.mjs's output (Berklee Real Book dev pages) — writes train.json / val.json there
  <pop_crops dir>  export_pop.mjs's output (Real Pop Book)               — writes train.json / val.json there
  fixes.json       hand corrections to the Berklee pairing (default truth/berklee-real-book-pp40-99-dev-crops.json):
                   "drop" (merged / stacked boxes), "notChord" (words, kept with label ""), "relabel" (as drawn)

The split, by song (the rule the 2026-12-14 retrain used):
  Berklee  — pages p-20 (Bolivia) and p-37 (Ceora) are validation, the other dev pages train; boxes the exporter
             left unpaired ("?") are left out.
  Real Pop — pages p-107 and later are validation; boxes with no chord ("") are left out (they mix page numbers,
             which the reader is taught to read as digits, with words).
Each list is [{crop, label}] next to its crops. Prints the counts (the retrain: 110 / 65 and 2,581 / 569)."""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
BERKLEE_VAL = {"p-20.png", "p-37.png"}
POP_VAL_FROM = "p-107.png"

def write(d, name, items):
    json.dump([{"crop": c, "label": l} for c, l in items], open(os.path.join(d, name), "w"))

def split_berklee(d, fixes):
    drop, neg, relabel = set(fixes.get("drop", [])), set(fixes.get("notChord", [])), fixes.get("relabel", {})
    tr, va = [], []
    for e in json.load(open(os.path.join(d, "index.json"))):
        c = e["crop"]
        if c in drop: continue
        if c in neg: lab = ""
        elif c in relabel: lab = relabel[c]
        elif e["label"] in (None, "?"): continue
        else: lab = e["label"]
        (va if e["page"] in BERKLEE_VAL else tr).append((c, lab))
    write(d, "train.json", tr); write(d, "val.json", va)
    return len(tr), len(va)

def split_pop(d):
    tr, va = [], []
    for e in json.load(open(os.path.join(d, "index.json"))):
        if not e["label"]: continue
        (va if e["page"] >= POP_VAL_FROM else tr).append((e["crop"], e["label"]))
    write(d, "train.json", tr); write(d, "val.json", va)
    return len(tr), len(va)

if __name__ == "__main__":
    real, pop = sys.argv[1], sys.argv[2]
    fx = sys.argv[3] if len(sys.argv) > 3 else os.path.join(HERE, "truth", "berklee-real-book-pp40-99-dev-crops.json")
    b = split_berklee(real, json.load(open(fx)))
    p = split_pop(pop)
    print(f"Berklee train {b[0]} / val {b[1]} · Real Pop Book train {p[0]} / val {p[1]}")
