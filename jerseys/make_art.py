"""Write the art of the Jersey Lab team pack from the art of the site.

    uv run --with fonttools jerseys/make_art.py

It writes, in jerseys/:
- crest-third.svg: a copy of site/public/crest-third.svg.
- anniversary-patch.svg: the shoulder patch of the third Kit, from site/scripts/jersey_art/logo_anniv.json.
- third-digits.ttf: the digits 0-9 of the third Kit, from the pro_block outlines in
  site/scripts/jersey_art/fonts.json. Jersey Lab reads a number font as a TTF.
"""

import json
import shutil
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "jerseys"
ART = ROOT / "site/scripts/jersey_art"

# The digits are 100 units tall in fonts.json, with y down. The font has 700-unit capitals.
SCALE = 7
# The JOG approval form puts 1 inch between the 12-inch digits: 1/12 of the height.
GAP = 100 / 12


def patch():
    items = json.loads((ART / "logo_anniv.json").read_text())
    x0 = min(i["rect"][0] for i in items)
    y0 = min(i["rect"][1] for i in items)
    x1 = max(i["rect"][2] for i in items)
    y1 = max(i["rect"][3] for i in items)
    paths = []
    for i in items:
        rule = ' fill-rule="evenodd"' if i["evenodd"] else ""
        paths.append(f'<path d="{i["d"]}" fill="{i["fill"] or "none"}"{rule}/>')
    box = f"{x0:.1f} {y0:.1f} {x1 - x0:.1f} {y1 - y0:.1f}"
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}">\n' + "\n".join(paths) + "\n</svg>\n"
    (OUT / "anniversary-patch.svg").write_text(svg)


def area(ring):
    return sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1])) / 2


def inside(point, ring):
    x, y = point
    hit = False
    for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]):
        if (y0 > y) != (y1 > y) and x < x0 + (y - y0) * (x1 - x0) / (y1 - y0):
            hit = not hit
    return hit


def digits():
    font = json.loads((ART / "fonts.json").read_text())["pro_block"]
    names = {str(d): name for d, name in enumerate("zero one two three four five six seven eight nine".split())}
    order = [".notdef", *names.values()]
    glyphs = {".notdef": TTGlyphPen(None).glyph()}
    metrics = {".notdef": (round((59.2 + GAP) * SCALE), 0)}
    for digit, name in names.items():
        glyph = font["digits"][digit]
        rings = [[((x + GAP / 2) * SCALE, (100 - y) * SCALE) for x, y in ring] for ring in glyph["rings"]]
        pen = TTGlyphPen(None)
        for ring in rings:
            hole = any(other is not ring and inside(ring[0], other) for other in rings)
            # TrueType draws outer contours clockwise and holes counterclockwise.
            if (area(ring) < 0) == hole:
                ring = ring[::-1]
            pen.moveTo(ring[0])
            for point in ring[1:]:
                pen.lineTo(point)
            pen.closePath()
        glyphs[name] = pen.glyph()
        metrics[name] = (round((glyph["w"] + GAP) * SCALE), round(GAP / 2 * SCALE))
    builder = FontBuilder(1000, isTTF=True)
    builder.setupGlyphOrder(order)
    builder.setupCharacterMap({ord(d): name for d, name in names.items()})
    builder.setupGlyf(glyphs)
    builder.setupHorizontalMetrics(metrics)
    builder.setupHorizontalHeader(ascent=800, descent=-200)
    builder.setupNameTable({"familyName": "Ice Pak Third Digits", "styleName": "Regular"})
    builder.setupOS2(sTypoAscender=800, sTypoDescender=-200, usWinAscent=800, usWinDescent=200, sCapHeight=700, sxHeight=500)
    builder.setupPost()
    builder.save(OUT / "third-digits.ttf")


if __name__ == "__main__":
    shutil.copyfile(ROOT / "site/public/crest-third.svg", OUT / "crest-third.svg")
    patch()
    digits()
    print("wrote", ", ".join(p.name for p in sorted(OUT.glob("*")) if p.suffix in (".svg", ".ttf")))
