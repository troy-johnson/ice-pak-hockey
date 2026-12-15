"""Write the art of the Jersey Lab team pack from the art of the site.

    uv run --with fonttools jerseys/make_art.py
    uv run --with fonttools --with pymupdf jerseys/make_art.py --blue-white "/path/to/art"

It writes, in jerseys/:
- crest-third.svg: a copy of site/public/crest-third.svg.
- anniversary-patch.svg: the shoulder patch of the third Kit, from site/scripts/jersey_art/logo_anniv.json.
- third-digits.ttf: the digits 0-9 of the third Kit, from the pro_block outlines in
  site/scripts/jersey_art/fonts.json. Jersey Lab reads a number font as a TTF.
"""

import argparse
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


def patch(source="logo_anniv.json", output="anniversary-patch.svg"):
    items = json.loads((ART / source).read_text())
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
    (OUT / output).write_text(svg)


def crest(source, output, first):
    """Keep only the 29 crest paths. The home sheet also contains sponsor artwork."""
    import pymupdf

    with pymupdf.open(source, filetype="pdf") as doc:
        shapes = doc[0].get_drawings()[first:first + 29]
    if len(shapes) != 29 or any(shape["type"] != "f" for shape in shapes):
        raise ValueError(f"Check the crest layers in {source.name}.")
    bounds = pymupdf.Rect(shapes[0]["rect"])
    paths = []
    for shape in shapes:
        bounds |= shape["rect"]
        commands = []
        last = None
        for kind, start, *points in shape["items"]:
            if kind not in ("l", "c"):
                raise ValueError(f"Unexpected crest path: {kind}")
            if start != last:
                commands.append(f"M{start.x:.3f} {start.y:.3f}")
            commands.append(kind.upper() + " ".join(f"{p.x:.3f} {p.y:.3f}" for p in points))
            last = points[-1]
        colour = "#" + "".join(f"{round(c * 255):02x}" for c in shape["fill"])
        rule = ' fill-rule="evenodd"' if shape["even_odd"] else ""
        paths.append(f'<path fill="{colour}"{rule} d="{"".join(commands)}Z"/>')
    box = f"{bounds.x0:.3f} {bounds.y0:.3f} {bounds.width:.3f} {bounds.height:.3f}"
    (OUT / output).write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}">\n'
                              + "\n".join(paths) + "\n</svg>\n")


def area(ring):
    return sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1])) / 2


def inside(point, ring):
    x, y = point
    hit = False
    for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]):
        if (y0 > y) != (y1 > y) and x < x0 + (y - y0) * (x1 - x0) / (y1 - y0):
            hit = not hit
    return hit


def digits(source="pro_block", kit="third"):
    font = json.loads((ART / "fonts.json").read_text())[source]
    gap = GAP if kit == "third" else font["gap"]
    names = {str(d): name for d, name in enumerate(["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"])}
    order = [".notdef", *names.values()]
    glyphs = {".notdef": TTGlyphPen(None).glyph()}
    metrics = {".notdef": (round((59.2 + GAP) * SCALE), 0)}
    for digit, name in names.items():
        glyph = font["digits"][digit]
        rings = [[((x + gap / 2) * SCALE, (100 - y) * SCALE) for x, y in ring] for ring in glyph["rings"]]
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
        metrics[name] = (round((glyph["w"] + gap) * SCALE), round(gap / 2 * SCALE))
    builder = FontBuilder(1000, isTTF=True)
    builder.setupGlyphOrder(order)
    builder.setupCharacterMap({ord(d): name for d, name in names.items()})
    builder.setupGlyf(glyphs)
    builder.setupHorizontalMetrics(metrics)
    builder.setupHorizontalHeader(ascent=800, descent=-200)
    builder.setupNameTable({"familyName": f"Ice Pak {kit.title()} Digits", "styleName": "Regular"})
    builder.setupOS2(sTypoAscender=800, sTypoDescender=-200, usWinAscent=800, usWinDescent=200, sCapHeight=700, sxHeight=500)
    builder.setupPost()
    builder.save(OUT / f"{kit}-digits.ttf")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--blue-white", type=Path, metavar="ART_DIRECTORY")
    directory = parser.parse_args().blue_white
    if directory:
        crest(directory / "Jesey_Logos.ai", "crest-home.svg", 1)
        crest(directory / "Logo_IcePak.ai", "crest-away.svg", 0)
        patch("logo_flag.json", "flag.svg")
        digits("chief", "home")
        digits("away_italic", "away")
    else:
        shutil.copyfile(ROOT / "site/public/crest-third.svg", OUT / "crest-third.svg")
        patch()
        digits()
    print("wrote", ", ".join(p.name for p in sorted(OUT.glob("*")) if p.suffix in (".svg", ".ttf")))
