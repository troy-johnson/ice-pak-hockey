"""Writes the Away number font (away_italic in jersey_art/fonts.json) from the Away proof.

    uv run --with shapely --with pymupdf site/scripts/away_font.py ".orca/drops/Icepak(white).pdf"

The proof (Icepak(white).pdf, the back number "97") shows only a 9 and a 7. Troy asked on 2026-11-20 for the other
digits to be made in the same style:
- The 9 and the 7 are the proof outlines. The 6 is the 9 turned 180 degrees.
- The other digits are built upright from the measures of the proof 9, then given the proof slant.
  The outer corners of a bowl are round, with the radius of a bar. The corners of a counter are square.
  A straight digit (1, 4, 7) has square corners, as the proof 7 has.

Units: the font is 100 units high, y grows downward, as in fonts.json.
"""

import json
import math
import os
import sys

import pymupdf
from shapely import affinity
from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union

FONTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "jersey_art", "fonts.json")
NUMBER_FILL = (0.14, 0.33, 0.49)  # the blue fill of the back number in the proof

# Measures of the proof 9 with the slant taken out.
SLANT = 0.128  # x moves this much to the right for each unit up
W = 53.4  # digit width
V = 16.1  # upright stroke
H = 14.4  # bar
R = 14.4  # radius of a round outer corner
MID = (42.95, 56.91)  # the top and bottom of the middle bar
TAIL = 71.58  # the top of the 9's tail; a terminal is one bar high
GAP = 3.4  # the gap between the 9 and the 7 in the proof


def bezier(p0, p1, p2, p3, n=10):
    return [
        tuple((1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t**3 * d for a, b, c, d in zip(p0, p1, p2, p3))
        for t in (i / n for i in range(1, n + 1))
    ]


def proof_digits(path):
    """The 9 and the 7 of the proof, in font units."""
    page = pymupdf.open(path)[0]
    found = []
    for drawing in page.get_drawings():
        fill = drawing.get("fill")
        if not fill or tuple(round(v, 2) for v in fill) != NUMBER_FILL:
            continue
        rect = drawing["rect"]
        # The yoke and the hem have the same blue. A digit is taller than it is wide.
        if rect.width >= rect.height:
            continue
        scale = 100 / rect.height
        point = lambda q: ((q.x - rect.x0) * scale, (q.y - rect.y0) * scale)
        # A path can have more than one outline: a new one starts where a segment does not continue the last one.
        outlines = []
        for item in drawing["items"]:
            start = point(item[1])
            if not outlines or math.dist(outlines[-1][-1], start) > 0.01:
                outlines.append([start])
            if item[0] == "l":
                outlines[-1].append(point(item[2]))
            else:
                outlines[-1] += bezier(*(point(q) for q in item[1:5]))
        polygons = sorted((Polygon(ring).buffer(0) for ring in outlines), key=lambda each: -each.area)
        shape = polygons[0]
        for hole in polygons[1:]:
            shape = shape.difference(hole)
        found.append((rect, shape))
    # The sleeve pieces are also tall. The two digits of the back number have the same top and the same height,
    # and they are the smallest such pair.
    pairs = {}
    for rect, shape in found:
        pairs.setdefault((round(rect.y0), round(rect.height)), []).append((rect.x0, shape))
    digits = [group for key, group in sorted(pairs.items(), key=lambda each: each[0][1]) if len(group) == 2]
    if not digits:
        sys.exit("The proof has no back number with the expected fill.")
    nine, seven = (shape for _, shape in sorted(digits[0], key=lambda each: each[0]))
    return nine, seven


def slanted(shape):
    """The proof slant: the top leans to the right."""
    return affinity.skew(shape, xs=-math.degrees(math.atan(SLANT)), origin=(0, 100), use_radians=False)


def rounded(x0, y0, x1, y1, corners):
    """A box with round corners. corners is a string of tl, tr, br, bl."""
    shape = box(x0, y0, x1, y1)
    squares = {
        "tl": box(x0, y0, x0 + R, y0 + R),
        "tr": box(x1 - R, y0, x1, y0 + R),
        "br": box(x1 - R, y1 - R, x1, y1),
        "bl": box(x0, y1 - R, x0 + R, y1),
    }
    for name, square in squares.items():
        if name in corners.split():
            centre = Point(*{"tl": (x0 + R, y0 + R), "tr": (x1 - R, y0 + R), "br": (x1 - R, y1 - R), "bl": (x0 + R, y1 - R)}[name])
            shape = shape.difference(square).union(centre.buffer(R, 16).intersection(square))
    return shape


def built():
    top_counter = box(V, H, W - V, MID[0])
    low_counter = box(V, MID[1], W - V, 100 - H)
    terminal = H  # a terminal is one bar high, as the 9's tail
    digits = {}
    digits["0"] = rounded(0, 0, W, 100, "tl tr br bl").difference(box(V, H, W - V, 100 - H))
    digits["8"] = rounded(0, 0, W, 100, "tl tr br bl").difference(top_counter).difference(low_counter)
    three = rounded(0, 0, W, 100, "tl tr br bl").difference(top_counter).difference(low_counter)
    three = three.difference(box(-1, H + terminal, V, 100 - H - terminal)).union(box(V * 0.7, MID[0], W - V, MID[1]))
    digits["3"] = three
    upper = rounded(0, 0, W, MID[1], "tl tr br").difference(top_counter).difference(box(-1, H + terminal, V, MID[1] + 1))
    lower = rounded(0, MID[0], V, 100, "tl").union(box(0, 100 - H, W, 100))
    digits["2"] = upper.union(lower)
    five_bowl = rounded(0, MID[0], W, 100, "tr br bl").difference(low_counter).difference(box(-1, MID[1], V, 100 - H - terminal))
    digits["5"] = unary_union([box(0, 0, W, H), box(0, 0, V, MID[1]), five_bowl])
    cross = (57.5, 57.5 + H)
    digits["4"] = unary_union([box(0, 0, V, cross[1]), box(0, cross[0], W, cross[1]), box(W - V, 0, W, 100)])
    one_w = V + 12.0
    digits["1"] = unary_union([box(one_w - V, 0, one_w, 100), Polygon([(2.0, 0), (one_w, 0), (one_w, H), (0, H)])])
    return {digit: slanted(shape) for digit, shape in digits.items()}


def rings(shape):
    shape = shape.buffer(0)
    if shape.geom_type != "Polygon":
        sys.exit(f"A digit is in more than one piece: {shape.geom_type}")
    shape = affinity.translate(shape, -shape.bounds[0], 0)
    out = [[[round(x, 2), round(y, 2)] for x, y in shape.exterior.coords[:-1]]]
    out += [[[round(x, 2), round(y, 2)] for x, y in hole.coords[:-1]] for hole in shape.interiors]
    return {"w": round(shape.bounds[2], 2), "rings": out}


def main():
    if len(sys.argv) != 2:
        sys.exit("usage: away_font.py <Icepak(white).pdf>")
    nine, seven = proof_digits(sys.argv[1])
    digits = built()
    digits["9"], digits["7"] = nine, seven
    digits["6"] = affinity.rotate(nine, 180, origin="center")
    fonts = json.load(open(FONTS))
    fonts["away_italic"] = {
        "h": 100.0,
        "gap": GAP,
        "source": "The 9 and the 7 are traced from the Away proof (Icepak(white).pdf). The 6 is the 9 turned. "
        "The other digits are built in the same style by site/scripts/away_font.py.",
        "digits": {digit: rings(digits[digit]) for digit in "0123456789"},
    }
    json.dump(fonts, open(FONTS, "w"), separators=(",", ":"))
    print({digit: fonts["away_italic"]["digits"][digit]["w"] for digit in "0123456789"})


if __name__ == "__main__":
    main()
