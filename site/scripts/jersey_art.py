"""Writes the jersey art of the roster page: the back of each Kit, without the numbers, and the number fonts.

    uv run --with shapely --with numpy site/scripts/jersey_art.py

It writes site/src/components/jersey-art.ts. Jersey.astro and JerseyKits.astro draw from that file.

How the art is made:
- jersey_art/template.json has the outline of the drawing (a tall hockey jersey, seen from the back).
- Each Kit has a "cut": the outline of the real jersey, measured on a straightened photo. The design of the Kit is
  given in the units of that photo, and the script maps it onto the template.
- Stripes, numbers, and patches keep their true size against each other. Only the plain areas stretch.
- The colours come from the art files (Logo_IcePak.ai, Jesey_Logos.ai, IcePak_RedBlk.ai).
- jersey_art/logo_*.json has the vector art of the shoulder patches, taken from those files.
- jersey_art/fonts.json has the digits of the three number fonts. Each font has a note on its source.

Units: a cut is in "jersey units" (the body is about 105 units wide at the armpits, x = 100 is the centre line,
y grows downward). The template is 1000 units wide.
"""
import json, math, os
import numpy as np
from shapely.geometry import Polygon, LineString, Point, box
from shapely.ops import unary_union
from shapely import affinity

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "jersey_art")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src", "components", "jersey-art.ts")
BW = 1.0
FONTS = json.load(open(os.path.join(HERE, "fonts.json")))

# ---------------- template: the outline of the drawing, left half, centre line at x = 500 ----------------
TPL = json.load(open(os.path.join(HERE, "template.json")))
COLLAR, SHOULDER, OUTER, CUFF, INNER, SEAM, SIDE, HEM = (
    [tuple(p) for p in TPL[k]] for k in ("COLLAR", "SHOULDER", "OUTER", "CUFF", "INNER", "SEAM", "SIDE", "HEM"))


def _offset(pts, d):
    ln = LineString(pts).offset_curve(d)
    c = list(ln.coords)
    if (c[0][0] - c[-1][0]) * (pts[0][0] - pts[-1][0]) < 0:
        c.reverse()
    return c


_H = HEM[-1][1] - COLLAR[0][1]
COLLAR_LOW = [tuple(p) for p in TPL.get("COLLAR_LOW") or _offset(COLLAR, -0.046 * _H)]
CUFF_BAND = [tuple(p) for p in TPL.get("CUFF_BAND") or _offset(CUFF, -0.017 * _H)]
HEM_BAND = [tuple(p) for p in TPL.get("HEM_BAND") or _offset(HEM, 0.024 * _H)]
COLLAR_X = COLLAR[-1][0]

SH_PT = SHOULDER[-1]
DX = (SH_PT[0] - 500) * (BW - 1)  # sleeves move out by this much


def body_x(p):
    return (500 + (p[0] - 500) * BW, p[1])


def shoulder_x(p):
    # collar edge stays; the shoulder point moves out with the sleeves
    k = (SH_PT[0] + DX - COLLAR_X) / (SH_PT[0] - COLLAR_X)
    return (COLLAR_X + (p[0] - COLLAR_X) * k, p[1])


def sleeve_x(p):
    return (p[0] + DX, p[1])


T_SHOULDER = [shoulder_x(p) for p in SHOULDER]
T_OUTER = [sleeve_x(p) for p in OUTER]
T_CUFF = [sleeve_x(p) for p in CUFF]
T_CUFF_BAND = [sleeve_x(p) for p in CUFF_BAND]
T_INNER = [sleeve_x(p) for p in INNER]
T_SEAM = [sleeve_x(p) for p in SEAM]
T_SIDE = [body_x(p) for p in SIDE]
T_HEM = [body_x(p) for p in HEM]
T_HEM_BAND = [body_x(p) for p in HEM_BAND]
# the torso side meets the moved seam at the armpit
T_SIDE[0] = T_SEAM[0]


def mirror(pts):
    return [(1000 - x, y) for x, y in pts]


# ---------------- curves and Coons patches ----------------
class Curve:
    """Polyline with a piecewise arc-length parameter. marks: list of (index, param) landmarks."""

    def __init__(self, pts, marks=None):
        self.p = np.array(pts, float)
        seg = np.r_[0, np.cumsum(np.hypot(*np.diff(self.p, axis=0).T))]
        marks = marks or [(0, 0.0), (len(pts) - 1, 1.0)]
        self.u = np.zeros(len(pts))
        for (i0, u0), (i1, u1) in zip(marks, marks[1:]):
            s0, s1 = seg[i0], seg[i1]
            self.u[i0:i1 + 1] = u0 + (seg[i0:i1 + 1] - s0) / (s1 - s0) * (u1 - u0)

    def __call__(self, u):
        return np.array([np.interp(u, self.u, self.p[:, 0]), np.interp(u, self.u, self.p[:, 1])])

    def tangent(self, u, h=1e-3):
        a, b = self(max(0, u - h)), self(min(1, u + h))
        d = b - a
        return d / np.linalg.norm(d)


class Coons:
    def __init__(self, top, bottom, left, right):
        # top(u), bottom(u): u 0..1 ; left(v) is u=0, right(v) is u=1 ; v 0 at top
        self.t, self.b, self.l, self.r = top, bottom, left, right
        self.c00, self.c10, self.c01, self.c11 = top(0), top(1), bottom(0), bottom(1)

    def __call__(self, u, v):
        return ((1 - v) * self.t(u) + v * self.b(u) + (1 - u) * self.l(v) + u * self.r(v)
                - ((1 - u) * (1 - v) * self.c00 + u * (1 - v) * self.c10 + (1 - u) * v * self.c01 + u * v * self.c11))

    def inverse(self, p, guess=(0.5, 0.5)):
        u, v = guess
        p = np.array(p, float)
        for _ in range(30):
            f = self(u, v) - p
            h = 1e-4
            ju = (self(u + h, v) - self(u - h, v)) / (2 * h)
            jv = (self(u, v + h) - self(u, v - h)) / (2 * h)
            J = np.array([ju, jv]).T
            try:
                du, dv = np.linalg.solve(J, -f)
            except np.linalg.LinAlgError:
                break
            if not np.isfinite(du + dv):
                break
            u, v = min(max(u + du, 0.0), 1.0), min(max(v + dv, 0.0), 1.0)
            if abs(du) + abs(dv) < 1e-7:
                break
        return u, v


# Template torso, left half: u = 0 at the centre line, 1 at the side; v = 0 at the top, 1 at the hem.
TT_TOP = Curve(COLLAR + T_SHOULDER[1:], [(0, 0), (len(COLLAR) - 1, 0.3), (len(COLLAR) + len(T_SHOULDER) - 2, 1)])
TT_SIDE = Curve(list(reversed(T_SEAM)) + T_SIDE[1:], [(0, 0), (len(T_SEAM) - 1, 0.4), (len(T_SEAM) + len(T_SIDE) - 2, 1)])
TT_HEM = Curve(list(reversed(T_HEM)))
TT_CENTRE = Curve([COLLAR[0], HEM[-1]])
TEMPLATE_TORSO = Coons(TT_TOP, TT_HEM, TT_CENTRE, TT_SIDE)

# Template sleeve (left): s = 0 at the outer edge (the crease), 1 at the inner edge; t = 0 at the shoulder, 1 at the cuff.
TS_TOP = Curve(list(reversed(T_SEAM)))                      # s: shoulder point -> armpit (the armhole seam)
TS_BOTTOM = Curve(T_CUFF)                                   # s: outer cuff corner -> inner cuff corner
TS_OUTER = Curve(T_OUTER)                                   # t
TS_INNER = Curve(list(reversed(T_INNER)))                   # t: armpit -> inner cuff corner
TEMPLATE_SLEEVE = Coons(TS_TOP, TS_BOTTOM, TS_OUTER, TS_INNER)

SX = (500 - T_HEM[0][0]) / 53.0
SY = (HEM[-1][1] - COLLAR[0][1]) / 124.3
SR = math.sqrt(SX * SY)  # scale for rigid items (numbers and logos): real units -> template units


def cut_scale(cut):
    """Template units per real unit for this cut, the same in x and y (numbers and logos keep their shape)."""
    hw = 100 - cut.b(1)[0]
    h = cut.b(0)[1] - cut.t(0)[1]
    return math.sqrt((500 - T_HEM[0][0]) / hw * (HEM[-1][1] - COLLAR[0][1]) / h)





# ---------------- real cuts (flat-lay measurements, jersey units) ----------------
def smooth(pts, n=12):
    """Catmull-Rom curve through the points (the ends are kept)."""
    P = [np.array(p, float) for p in pts]
    P = [2 * P[0] - P[1]] + P + [2 * P[-1] - P[-2]]
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(P[-2])
    return [tuple(p) for p in out]


def real_torso(top, side, hem, smooth_top=None):
    """top: [(d, y)] centre -> shoulder point; side: [(x, y)] shoulder point -> armpit -> hem corner (marks armpit);
    hem: [(d, y)] centre -> corner."""
    top_pts = [(100 - d, y) for d, y in top]
    if smooth_top:
        top_pts = [(float(x), float(y)) for x, y in smooth([(100 - d, y) for d, y in smooth_top], 10)]
    collar_i = max(i for i, (x, _) in enumerate(top_pts) if 100 - x <= 16.5)
    t = Curve(top_pts, [(0, 0), (collar_i, 0.3), (len(top_pts) - 1, 1)])
    s_pts, arm_i = side
    s = Curve(s_pts, [(0, 0), (arm_i, 0.4), (len(s_pts) - 1, 1)])
    h = Curve([(100 - d, y) for d, y in hem])
    c = Curve([top_pts[0], (100 - hem[0][0], hem[0][1])])
    k = Coons(t, h, c, s)
    half = top_pts + s_pts + list(reversed([(100 - d, y) for d, y in hem]))
    k.poly = Polygon(half).buffer(0)
    k.poly = unary_union([k.poly, affinity.scale(k.poly, -1, 1, origin=(100, 0))]).buffer(0.01)
    us, vs = np.meshgrid(np.linspace(0, 1, 41), np.linspace(0, 1, 61))
    k.grid = np.array([[k(u, v) for u, v in zip(ru, rv)] for ru, rv in zip(us, vs)])
    k.gu, k.gv = us, vs
    return k


# Each cut is measured on its own straightened photo, in that photo's units.
# The side runs along the real seams: shoulder point, yoke seam, armhole, armpit, side, hem corner.
HOME_CUT = real_torso(  # measured on cN.png: IMG_1533 straightened with the printed number (Chief font) as the ruler
    [(0, -20.33), (2, -20.55), (5, -21.03), (8, -21.58), (10, -21.83), (12, -21.88), (14, -21.38), (16.5, -20.6), (20, -20.0),
     (25, -20.18), (30, -19.75), (35, -19.45), (40, -19.0), (45, -18.5), (50, -17.93), (55, -16.98), (58, -16.28), (59.7, -16.0)],
    ([(40.3, -16.0), (43, -10.5), (46, -5.8), (48.5, -4.3), (54.5, -4.2), (55.5, 0), (55.3, 5), (54.8, 10), (53.5, 15), (52, 20),
      (50.3, 25), (48.5, 30), (47.5, 33.5), (49.5, 36), (49.8, 40), (50.0, 45), (50.05, 50), (50.6, 60), (50.5, 70), (49.0, 80),
      (47.3, 90), (46.1, 95), (44.6, 100.8)], 12),
    [(0, 119.9), (10, 119.4), (20, 117.4), (30, 114.1), (40, 110.2), (45, 108.1), (50, 106.0), (55.4, 100.8)],
    smooth_top=[(0, -20.8), (20, -20.4), (40, -19.0), (50, -17.9), (59.7, -16.0)])
AWAY_CUT = real_torso(
    [(0, -12.3), (5, -12.4), (10, -12.45), (16.5, -12.5), (20, -11.2), (25, -10.9), (30, -10.4), (35, -9.7), (40, -8.9),
     (45, -8.1), (50, -7.2), (54, -6.3), (57, -5.7)],
    ([(43, -5.7), (46, 6), (50, 9), (56, 11.5), (59.6, 12.6), (58, 19), (55.5, 25), (52, 30.5), (48.5, 33.5), (49.1, 40),
      (50.2, 50), (50.35, 60), (49.9, 70), (48.7, 80), (47.6, 90), (47.1, 95), (47.1, 98.3)], 8),
    [(0, 112.0), (5, 111.9), (10, 111.7), (15, 110.9), (20, 109.9), (25, 108.7), (30, 107.0), (35, 104.9), (40, 102.8),
     (44, 101.2), (48, 99.8), (52, 98.3), (52.9, 98.3)],
    smooth_top=[(0, -12.4), (20, -11.3), (30, -10.4), (40, -8.9), (50, -7.2), (57, -5.7)])
THIRD_CUT = real_torso(
    [(0, -4.6), (2, -4.1), (4, -5.6), (6, -6.8), (8, -7.75), (12, -7.85), (16.5, -7.5), (20, -7.9), (25, -7.4), (30, -7.5),
     (35, -7.8), (40, -8.2), (41.5, -8.2)],
    ([(58.5, -8.2), (58.5, 9.5), (56.5, 18), (53.5, 25), (50.5, 30), (48, 33.5), (48.9, 40), (49.2, 50), (49.05, 60),
      (48.8, 70), (48.4, 80), (47.9, 90), (47.8, 95), (47.8, 97.9)], 5),
    [(0, 108.1), (10, 107.9), (15, 107.7), (20, 107.4), (25, 106.9), (30, 106.15), (35, 105.05), (40, 103.3), (44, 101.55),
     (48, 99.7), (52, 97.95), (52.2, 97.9)],
    smooth_top=[(0, -7.2), (20, -7.6), (35, -7.9), (41.5, -8.2)])
MLS, JOG = AWAY_CUT, THIRD_CUT


def to_template_torso(cut, x, y):
    """Real torso point -> template point (either half)."""
    right = x > 100
    xr = 200 - x if right else x
    d = ((cut.grid - np.array([xr, y])) ** 2).sum(-1)
    i = np.unravel_index(d.argmin(), d.shape)
    u, v = cut.inverse((xr, y), guess=(cut.gu[i], cut.gv[i]))
    u, v = min(max(u, -0.2), 1.2), min(max(v, -0.2), 1.2)
    # u in the real patch runs centre->side the same way as in the template
    p = TEMPLATE_TORSO(u, v)
    return (1000 - p[0], p[1]) if right else (p[0], p[1])


def map_geom(g, fn, seg=1.0):
    if g.is_empty:
        return g
    polys = [g] if isinstance(g, Polygon) else [p for p in g.geoms if isinstance(p, Polygon)]
    out = []
    for p in polys:
        p = p.segmentize(seg)
        ext = [fn(x, y) for x, y in p.exterior.coords]
        holes = [[fn(x, y) for x, y in h.coords] for h in p.interiors]
        out.append(Polygon(ext, holes).buffer(0))
    return unary_union(out)


def torso_geom(cut, g, seg=1.0):
    g = g.intersection(cut.poly)
    # split at the centre line so each half maps with its own patch
    left = g.intersection(box(-300, -300, 100, 300))
    right = g.intersection(box(100, -300, 400, 300))
    f = lambda x, y: to_template_torso(cut, x, y)
    return unary_union([map_geom(left, f, seg), map_geom(right, f, seg)])


def sleeve_geom(g, side, seg=0.006):
    """g in sleeve coords (s 0..1 crease->underarm, t 0..1 shoulder->cuff); side 'L' or 'R'."""
    def f(s, t):
        p = TEMPLATE_SLEEVE(min(max(s, -0.3), 1.3), min(max(t, -0.1), 1.1))
        return (p[0], p[1]) if side == "L" else (1000 - p[0], p[1])
    return map_geom(g, f, seg)


# ---------------- silhouette pieces ----------------
def poly(pts):
    return Polygon(pts).buffer(0)


SLEEVE_L = poly(T_OUTER + T_CUFF[1:] + T_INNER[1:] + T_SEAM[1:])
SLEEVE_R = affinity.scale(SLEEVE_L, -1, 1, origin=(500, 0))
BODY_HALF = COLLAR + T_SHOULDER[1:] + list(reversed(T_SEAM))[1:] + T_SIDE[1:] + T_HEM[1:]
BODY = poly(BODY_HALF + list(reversed(mirror(BODY_HALF)))[1:-1])
SIL = unary_union([BODY, SLEEVE_L, SLEEVE_R])


def d_of(g, prec=1):
    if g.is_empty:
        return ""
    polys = [g] if isinstance(g, Polygon) else [p for p in g.geoms if isinstance(p, Polygon)]
    out = []
    for p in polys:
        if p.area < 0.3:
            continue
        for r in [p.exterior] + list(p.interiors):
            c = list(r.coords)[:-1]
            out.append("M" + "L".join(f"{x:.{prec}f} {y:.{prec}f}" for x, y in c) + "Z")
    return "".join(out)


def line_d(pts):
    return "M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in pts)


# ---------------- numbers ----------------
def number_geom(font, num, height, gap=None, anchor="centre"):
    f = FONTS[font]
    s = height / f["h"]
    gap = f["gap"] if gap is None else gap
    x, parts, ends = 0.0, [], []
    for ch in str(num):
        g = f["digits"][ch]
        rings = g["rings"]
        polys = []
        # rings: exterior then its holes, as written by rings_of
        cur = None
        for r in rings:
            p = Polygon(r)
            if cur is not None and cur.contains(p.representative_point()):
                cur = cur.difference(p)
            else:
                if cur is not None:
                    polys.append(cur)
                cur = p
        polys.append(cur)
        dg = affinity.translate(unary_union(polys), x, 0)
        parts.append(dg)
        ends.append(x + g["w"])
        x += g["w"] + gap
    w = x - gap
    gm = unary_union(parts)
    gm = affinity.scale(gm, s, s, origin=(0, 0))
    cx = w / 2
    if anchor in ("gap", "gapL", "gapR") and len(str(num)) == 2:
        cx = ends[0] + gap / 2  # the sleeve crease runs through the gap between the digits
        # from the back, each sleeve shows one digit: the last digit on the left sleeve, the first on the right
        if anchor == "gapL":
            gm = affinity.scale(parts[1], s, s, origin=(0, 0))
        elif anchor == "gapR":
            gm = affinity.scale(parts[0], s, s, origin=(0, 0))
    return affinity.translate(gm, -cx * s, -height / 2)


def number_layers(spec, num, at, angle=0.0, height=None, clip=None, anchor="centre"):
    """spec: {font, fill, outlines: [(colour, width)] inner->outer, gap}; at: template point; returns svg."""
    h = (height or spec["h"]) * SR
    g = number_geom(spec["font"], num, h, spec.get("gap"), anchor)
    g = affinity.rotate(g, angle, origin=(0, 0))
    g = affinity.translate(g, at[0], at[1])
    layers = []
    widths = []
    tot = 0
    for col, w in spec.get("outlines", []):
        tot += w * SR
        widths.append((col, tot))
    for col, w in reversed(widths):
        layers.append((g.buffer(w, join_style="round", quad_segs=6), col))
    layers.append((g, spec["fill"]))
    out = []
    for gg, col in layers:
        if clip is not None:
            gg = gg.intersection(clip)
        out.append(f'<path d="{d_of(gg)}" fill="{col}"/>')
    return "".join(out)


# ---------------- logos ----------------
def logo_svg(name, at, width, angle, clip_id=None, extra=""):
    items = json.load(open(os.path.join(HERE, f"logo_{name}.json")))
    x0 = min(i["rect"][0] for i in items); y0 = min(i["rect"][1] for i in items)
    x1 = max(i["rect"][2] for i in items); y1 = max(i["rect"][3] for i in items)
    s = width / (x1 - x0)
    paths = "".join(
        f'<path d="{i["d"]}" fill="{i["fill"] or "none"}" fill-rule="{"evenodd" if i["evenodd"] else "nonzero"}"'
        + (f' stroke="{i["stroke"]}" stroke-width="{i["width"]}"' if i["stroke"] else "") + "/>" for i in items)
    t = f'translate({at[0]:.2f} {at[1]:.2f}) rotate({angle:.2f}) scale({s:.5f}) translate({-(x0 + x1) / 2:.2f} {-(y0 + y1) / 2:.2f})'
    cp = f' clip-path="url(#{clip_id})"' if clip_id else ""
    return f'<g{cp}><g transform="{t}"{extra}>{paths}</g></g>'


# ---------------- helpers for designs ----------------
def mirror_half(half):
    left = [(100 - d, v) for d, v in reversed(half)]
    right = [(100 + d, v) for d, v in half]
    return left + right[1:] if half[0][0] == 0 else left + right


def band_above(pts, d0, d1):
    ln = LineString(pts)
    a = list(ln.offset_curve(-d0, join_style="mitre", mitre_limit=10).coords)
    b = list(ln.offset_curve(-d1, join_style="mitre", mitre_limit=10).coords)
    if a[0][0] > a[-1][0]: a.reverse()
    if b[0][0] > b[-1][0]: b.reverse()
    return Polygon(a + list(reversed(b))).buffer(0)


def rings_geom(polys, keep=lambda p: True):
    gs = [Polygon(p).buffer(0) for p in polys if len(p) >= 3]
    return unary_union([g for g in gs if g.area > 0 and keep(g)])


# ---------------- stripes with true widths ----------------
def _extend(pts, d):
    p = [np.array(q, float) for q in pts]
    a = p[0] - (p[1] - p[0]) / np.linalg.norm(p[1] - p[0]) * d
    b = p[-1] + (p[-1] - p[-2]) / np.linalg.norm(p[-1] - p[-2]) * d
    return [tuple(a)] + [tuple(q) for q in p] + [tuple(b)]


def _offset(ln, d):
    if abs(d) < 1e-9:
        return list(ln.coords)
    o = ln.offset_curve(d, join_style="mitre", mitre_limit=6)
    if o.geom_type != "LineString":
        o = max(o.geoms, key=lambda g: g.length)
    c = list(o.coords)
    if Point(c[0]).distance(Point(ln.coords[0])) > Point(c[-1]).distance(Point(ln.coords[0])):
        c.reverse()
    return c


def stripe_bands(tpl_pts, bands, toward, clip):
    """Bands of true width beside a line. tpl_pts: the line in template units. bands: [(colour, d0, d1)] in jersey
    units, measured from the line toward the point `toward`. Widths use the rigid scale, so they are not stretched."""
    ln = LineString(tpl_pts)
    t = Point(toward)
    sign = 1 if LineString(_offset(ln, 4)).distance(t) < LineString(_offset(ln, -4)).distance(t) else -1
    out = []
    for col, d0, d1 in bands:
        a, b = _offset(ln, sign * d0 * SR), _offset(ln, sign * d1 * SR)
        out.append((Polygon(a + list(reversed(b))).buffer(0).intersection(clip), col))
    return out


def torso_line(cut, pts):
    """A zigzag drawn on the real jersey, as straight segments on the template (left to right).
    Each corner keeps its place across the jersey. The heights use the same scale as the widths, measured up from
    the lowest corner, so the slopes are the real slopes and the template does not make the peaks taller."""
    ln = LineString(pts).intersection(cut.poly.buffer(-0.05))
    if ln.geom_type != "LineString":
        ln = max(ln.geoms, key=lambda g: g.length)
    real = list(ln.coords)
    out = [to_template_torso(cut, x, y) for x, y in real]
    sx = (500 - T_HEM[0][0]) / (100 - cut.b(1)[0])
    low = max(range(len(real)), key=lambda i: real[i][1])
    out = [(p[0], out[low][1] - (real[low][1] - r[1]) * sx) for p, r in zip(out, real)]
    if out[0][0] > out[-1][0]:
        out.reverse()
    return _extend(out, 80)


_OUTER_UP = Curve(list(reversed(T_OUTER)))   # from the cuff up the outer edge (the crease)
_INNER_UP = Curve(T_INNER)                   # from the cuff up the underarm edge
_LEN_OUTER, _LEN_INNER = LineString(T_OUTER).length, LineString(T_INNER).length


def sleeve_at(s_, q, side):
    """A point on the back of the sleeve. s_: across the sleeve (0 at the outer crease, 1 at the underarm).
    q: the distance up from the cuff in jersey units (true to scale)."""
    d = q * SR
    p = (1 - s_) * _OUTER_UP(min(d / _LEN_OUTER, 1)) + s_ * _INNER_UP(min(d / _LEN_INNER, 1))
    return (p[0], p[1]) if side == "L" else (1000 - p[0], p[1])


def sleeve_line(pts, side, n=24):
    """A line on the back of the sleeve, as a line on the template. pts: (s, q), see sleeve_at."""
    out = []
    for (s0, q0), (s1, q1) in zip(pts, pts[1:]):
        out += [sleeve_at(s0 + (s1 - s0) * k / n, q0 + (q1 - q0) * k / n, side) for k in range(n)]
    out.append(sleeve_at(*pts[-1], side))
    return _extend(out, 40)


def sleeve_poly(pts, side, n=10):
    """A shape on the back of the sleeve, given by its corners in (s, q)."""
    out = []
    for (s0, q0), (s1, q1) in zip(pts, pts[1:] + pts[:1]):
        out += [sleeve_at(s0 + (s1 - s0) * k / n, q0 + (q1 - q0) * k / n, side) for k in range(n)]
    return Polygon(out).buffer(0)


# ---------------- kits ----------------
# Colours from the art files: Jesey_Logos.ai (the home sheet, also icepak_dark_jersey.ai on the NAS),
# Logo_IcePak.ai, the NAS number art, and IcePak_RedBlk.ai.
HOME = dict(navy="#1d3160", white="#ffffff", light="#5aa5cf", grey="#9d9fa2")
AWAY = dict(navy="#1d3160", navy_dark="#1d3160", white="#ffffff", light="#5aa5cf", grey="#9d9fa2")
THIRD = dict(red="#ed1c24", black="#000000", white="#ffffff")


def kit_home():
    c = HOME
    # Hem: stacked zigzag bands. Each band is the top line moved straight down (IMG_1533, straightened with the number
    # as the ruler). From the top: light blue, grey, a navy gap, a wide white band, a navy gap, then three white pieces.
    LT = [(40, 80.65), (63.9, 76.0), (75.1, 83.6), (100.4, 72.4), (128.7, 83.7), (165, 74.35)]
    def vband(pts, d0, d1):
        return Polygon([(x, y + d0) for x, y in pts] + [(x, y + d1) for x, y in reversed(pts)])
    hem = [(vband(LT, 0, 1.27), c["light"]), (vband(LT, 1.27, 1.9), c["grey"]),
           (unary_union([
               vband(LT, 4.2, 9.9),
               Polygon([(49.3, 93.6), (62.0, 89.22), (67.3, 92.25)]),
               Polygon([(84.4, 94.65), (99.6, 86.6), (121.4, 94.25), (109.0, 94.25), (100.4, 98.05), (95.1, 92.7)]),
               Polygon([(143.8, 92.7), (165, 86.45), (165, 92.5)]),
           ]), c["white"])]
    # Sleeve, seen from the back with the arm out (IMG_1554). s goes across from the outer crease to the underarm;
    # q is the distance up from the cuff. The top line goes almost straight across from the crease, steps up toward
    # the shoulder in the middle, then goes straight across to the underarm. Below it, the same stack as the hem.
    q0 = 40.0
    T = [(-0.06, q0 - 0.3), (0.0, q0), (0.35, q0 + 1.9), (0.59, q0 + 9.7), (1.06, q0 + 9.6)]
    def sband(d0, d1):
        return [(x, q - d0) for x, q in T] + [(x, q - d1) for x, q in reversed(T)]
    sleeve_art = [
        (sband(0, 1.3), c["light"]), (sband(1.3, 1.8), c["grey"]), (sband(3.8, 8.9), c["white"]),
        ([(-0.06, q0 - 11.2), (0.33, q0 - 9.4), (0.12, q0 - 12.4), (-0.06, q0 - 14.6)], c["white"]),
        ([(0.60, q0 - 2.4), (1.06, q0 - 1.5), (1.06, q0 - 4.8)], c["white"]),
    ]
    return dict(cut=HOME_CUT, base=c["navy"], sleeve=c["navy"], torso=[], sleeves=[], edge="#14181f",
                hem_art=dict(layers=hem, tip=98.05, hem=119.9), sleeve_art=sleeve_art,
                # a plain navy collar with its seam
                collar=dict(width=3.9, bands=[(c["navy"], 0, 1.0)]),
                # the yoke piping: one straight band across the back at the yoke seam, then down each sleeve
                # 4.4 units thick (IMG_1550, 1551, 1553), just above the yoke seam. On the sleeve it swings out toward
                # the crease beside the sleeve number, then back across to the underarm, and gets wider (IMG_1554).
                yoke_piping=dict(top=-8.2, bottom=-3.8, seam_x=47.2, col=c["white"], drop=3.5,
                                 out=(0.47, 0.60), end_frac=0.65, chevron_q=q0 + 9.6, sleeve_width=7.5),
                # The back number is drawn 1.17 times its measured size (40.2), about its centre: the template body is
                # taller and narrower than the real one, so the true size reads as too small.
                back=dict(font="chief", fill=c["white"], outlines=[(c["light"], 1.6)], h=47.0, cx=100, top=4.9),
                # The sleeve number sits level with the piping, outside the band, with a clear gap (IMG_1551, 1556).
                sleeve_num=dict(font="chief", fill=c["white"], outlines=[(c["light"], 0.5)], h=12.6, t=0.155, level=0.333),
                logos=[], shoulder=dict(art="flag", x=58.5, len=22.0, visible=11.0, above_piping=2.0, kind="flag"))


def kit_away():
    c = AWAY
    torso = []
    # The white panel. Its top edge is one subtle arc, highest at the centre, with a tight round corner where it
    # meets each sleeve seam (IMG_1544). The centre is 0.31 of the number height above the number; the ends are
    # 4.2 units lower (IMG_1527). The proof yoke is one piece over both shoulders: its stripes are on the front edge.
    panel = dict(peak=6.0, drop=4.2, half_width=41.0, radius=3.0, col=c["white"])
    # Hem (Away proof, Icepak(white).pdf): the navy mountain line from the proof, with the back number as the ruler (37.5 units high, top at 17.8).
    # The proof piece ends at x = 54 and 148; the line goes on with the slope of its end segments to the template edges.
    N = [(30, 75.3), (53.91, 84.77), (73.93, 92.74), (96.39, 78.78), (116.53, 95.69), (129.06, 85.63), (147.58, 93.66), (170, 103.4)]
    # From the line up: white, grey, light blue. The widths are the proof bands at a slope of 0.4.
    hem = dict(pts=N, below=c["navy"], bands=[(c["white"], 0, 1.92), (c["grey"], 1.92, 2.64), (c["light"], 2.64, 3.94)])
    # Sleeve, seen from the back: the stripe is nearest the cuff on the outer crease, runs up the sleeve to a corner
    # at 0.58 of the width, then goes almost straight across to the underarm (IMG_1546 and IMG_1527). From the shoulder
    # side: light blue, grey, white. The piping of the front seam is not on the back.
    chevron = dict(pts=[(0.0, 46.0), (0.58, 59.8), (1.0, 57.2)],
                   bands=[(c["light"], 0, 1.4), (c["grey"], 1.4, 2.35), (c["white"], 2.35, 4.35)])
    return dict(cut=AWAY_CUT, base=c["navy"], sleeve=c["navy"], torso=torso, sleeves=[], edge="#14181f",
                panel=panel, hem_lines=[hem], sleeve_lines=[chevron],
                # collar (close-up photo): from the neck edge down: dark blue, light blue, a wider dark blue, then the seam
                collar=dict(width=5.0, bands=[(c["navy_dark"], 0, 0.29), (c["light"], 0.29, 0.61), (c["navy_dark"], 0.61, 1.0)]),
                back=dict(font="away_italic", fill=c["navy"], outlines=[(c["white"], 0.74), (c["light"], 0.88)], h=37.5, cx=100, top=17.8),
                sleeve_num=dict(font="away_italic", fill=c["white"], outlines=[(c["light"], 0.55)], h=14.3, t=0.15),
                logos=[], shoulder=None)


def kit_third():
    c = THIRD
    torso = []
    # the black panel is the top of the raglan sleeve: it runs along the seam from the shoulder point
    blk = Polygon([(-0.05, -0.05), (0.42, -0.05), (0.41, 0.0), (0.33, 0.04), (0.25, 0.08), (0.16, 0.12), (0.08, 0.15), (0.0, 0.165), (-0.05, 0.17)])
    return dict(cut=THIRD_CUT, base=c["red"], sleeve=c["red"], torso=torso, sleeves=[(blk, c["black"])], edge="#14181f",
                # collar (close-up): a thin black band at the neck edge, then red, then the seam
                collar=dict(width=4.2, bands=[(c["black"], 0, 0.27), (c["red"], 0.27, 1.0)]),
                # a seam runs across the back from the point of one black block to the other
                yoke_seam=0.42,
                # drawn 1.13 times its measured size (41.7), about its centre, as on the home jersey
                back=dict(font="pro_block", fill=c["black"], outlines=[], h=47.0, cx=100, top=25.85),
                # 15 units tall, 2.5 units below the black block (flat photo, straightened)
                sleeve_num=dict(font="pro_block", fill=c["black"], outlines=[], h=15.0, t=0.245, inset=1.2),
                logos=[], shoulder=dict(art="anniv", x=63.5, len=13.6, visible=8.3, kind="anniv"))


def number_spec(spec, at):
    """What the site needs to draw a number: the font, the size, the colours, and the places."""
    strokes, tot = [], 0.0
    for col, w in spec.get("outlines", []):
        tot += w * SR
        strokes.append([col, round(2 * tot, 2)])
    return dict(font=spec["font"], scale=round(spec["h"] * SR / FONTS[spec["font"]]["h"], 4), fill=spec["fill"],
                strokes=list(reversed(strokes)), at=[[round(a, 2) for a in p] for p in at])


# ---------------- assemble ----------------
def render(kit, num, uid, parts=False):
    global SR
    cut = kit["cut"]
    SR = cut_scale(cut)
    body_clip, sl_clip, sil_clip = f"b{uid}", f"s{uid}", f"o{uid}"
    sleeves_both = unary_union([SLEEVE_L, SLEEVE_R])
    out = []
    spec = {}
    defs = (f'<defs><clipPath id="{body_clip}"><path d="{d_of(BODY)}"/></clipPath>'
               f'<clipPath id="{sl_clip}"><path d="{d_of(sleeves_both)}"/></clipPath>'
               f'<clipPath id="{sil_clip}"><path d="{d_of(SIL)}"/></clipPath>'
               f'<linearGradient id="gl{uid}" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".07"/>'
               f'<stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".26"/></linearGradient>'
               f'<linearGradient id="gr{uid}" x1="1" x2="0" y1="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".07"/>'
               f'<stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".26"/></linearGradient>'
               f'<linearGradient id="gb{uid}" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".18"/>'
               f'<stop offset=".22" stop-color="#000" stop-opacity="0"/><stop offset=".78" stop-color="#000" stop-opacity="0"/>'
               f'<stop offset="1" stop-color="#000" stop-opacity=".18"/></linearGradient>'
               f'<filter id="bl{uid}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="7"/></filter></defs>')
    # body
    b = [f'<path d="{d_of(BODY)}" fill="{kit["base"]}"/>']
    for g, col in kit["torso"]:
        b.append(f'<path d="{d_of(torso_geom(cut, g).intersection(BODY.buffer(2)))}" fill="{col}"/>')
    ha = kit.get("hem_art")
    if ha:
        # The hem art keeps its real shape: one scale for widths and heights (the scale of the jersey width).
        # It sits at its real distance above the bottom of the hem.
        # The template body is narrower than the real one against the numbers. So the scale is between the scale
        # of the jersey width and the scale of the numbers: the art keeps its real slopes, and the outer ends are cut.
        sx = (500 - T_HEM[0][0]) / (100 - cut.b(1)[0])
        sx = sx + ha.get("grow", 0.55) * (SR - sx)
        ya = HEM[-1][1] - (ha["hem"] - ha["tip"]) * sx
        for g, colr in ha["layers"]:
            g = affinity.affine_transform(g, [sx, 0, 0, sx, 500 - 100 * sx, ya - ha["tip"] * sx])
            b.append(f'<path d="{d_of(g.intersection(BODY))}" fill="{colr}"/>')
    pn = kit.get("panel")
    if pn:
        py = to_template_torso(cut, 100, pn["peak"])[1]
        hw = 500 - to_template_torso(cut, 100 - pn["half_width"], pn["peak"] + pn["drop"])[0]
        top = [(x, py + pn["drop"] * SR * ((x - 500) / hw) ** 2) for x in range(-300, 1301, 4)]
        vis = BODY.difference(unary_union([SLEEVE_L, SLEEVE_R]))
        r = pn["radius"] * SR
        w = Polygon(top + [(1300, 3000), (-300, 3000)]).intersection(vis).buffer(-r).buffer(r)
        b.append(f'<path d="{d_of(w)}" fill="{pn["col"]}"/>')
    for hl in kit.get("hem_lines", []):
        line = torso_line(cut, hl["pts"])
        below = Polygon(line + [(line[-1][0], 3000), (line[0][0], 3000)]).buffer(0)
        b.append(f'<path d="{d_of(below.intersection(BODY))}" fill="{hl["below"]}"/>')
        for g, colr in stripe_bands(line, hl["bands"], (500, -5000), BODY):
            b.append(f'<path d="{d_of(g)}" fill="{colr}"/>')
    # collar band
    col = kit["collar"]
    band = poly(COLLAR + list(reversed(COLLAR_LOW)) + [COLLAR[0]])
    band = unary_union([band, affinity.scale(band, -1, 1, origin=(500, 0))])
    if col.get("bands"):
        # a collar of constant width along the neck edge, in bands from the edge down, with its seam
        # The neckline is a very flat U. The collar follows it and runs off under each shoulder edge, as it goes
        # on around the neck to the front.
        neck = _extend(list(reversed(COLLAR)) + mirror(COLLAR)[1:], 40)
        w = col["width"]
        for g, colr in stripe_bands(neck, [(cc, f0 * w, f1 * w) for cc, f0, f1 in col["bands"]], (500, 5000), BODY):
            b.append(f'<path d="{d_of(g)}" fill="{colr}"/>')
        seam = _offset(LineString(neck), w * SR) if LineString(_offset(LineString(neck), 4)).distance(Point(500, 5000)) < LineString(_offset(LineString(neck), -4)).distance(Point(500, 5000)) else _offset(LineString(neck), -w * SR)
        b.append(f'<path d="{line_d(seam)}" fill="none" stroke="#000" stroke-opacity=".4" stroke-width="1.4"/>')
    elif col.get("dip"):
        neck = list(reversed(COLLAR)) + mirror(COLLAR)[1:]
        dip = LineString([(x, y + 0.016 * _H) for x, y in neck]).buffer(0.005 * _H, cap_style="flat")
        b.append(f'<path d="{d_of(dip)}" fill="{col["fill"]}"/>')
    else:
        b.append(f'<path d="{d_of(band)}" fill="{col["fill"]}"/>')
        for f0, f1, sc in col["stripes"]:
            def lerp_curve(f):
                return [(a[0] + (b_[0] - a[0]) * f, a[1] + (b_[1] - a[1]) * f) for a, b_ in zip(COLLAR, COLLAR_LOW)]
            top_, bot_ = lerp_curve(f0), lerp_curve(f1)
            st = poly(top_ + list(reversed(bot_)))
            st = unary_union([st, affinity.scale(st, -1, 1, origin=(500, 0))])
            b.append(f'<path d="{d_of(st)}" fill="{sc}"/>')
        if col["stripes"]:
            seam = list(reversed(COLLAR_LOW)) + mirror(COLLAR_LOW)[1:]
            b.append(f'<path d="{line_d(seam)}" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="1.6"/>')
    # yoke piping: one clean line (straight on the jersey). It meets each seam where the real one does, and carries on
    # down the sleeve. It is drawn level across the drawing; PIPING=arch bends it into one smooth arch instead.
    yp = kit.get("yoke_piping")
    piping = {}
    if yp:
        yc = (yp["top"] + yp["bottom"]) / 2
        w = to_template_torso(cut, 100, yp["bottom"])[1] - to_template_torso(cut, 100, yp["top"])[1]
        end = np.array(to_template_torso(cut, yp["seam_x"], yc))       # on the left seam
        mid = np.array(to_template_torso(cut, 100, yc))
        if yp.get("drop") is not None:
            # one subtle arc, highest at the centre; the ends at the seams are `drop` units lower
            mid = np.array([500.0, end[1] - yp["drop"] * SR])
        else:
            mid = np.array([500.0, end[1]])
        # parabola through the two seam points and the middle
        A_ = (end[1] - mid[1]) / (end[0] - 500) ** 2
        arch = lambda x: mid[1] + A_ * (x - 500) ** 2
        yp["arch"] = arch
        for side in ("L", "R"):
            ex = end[0] if side == "L" else 1000 - end[0]
            xs_ = np.linspace(500, ex, 60)
            back = [np.array([x, arch(x)]) for x in xs_]
            d = back[-1] - back[-2]
            d = d / np.linalg.norm(d)
            # On the sleeve: one smooth curve from the seam out toward the crease, then back across to the underarm.
            q_arm, q_sh = _LEN_INNER / SR, _LEN_OUTER / SR
            q_end = q_arm - yp["end_frac"] * (q_arm - yp["chevron_q"])
            s_out, f_out = yp["out"]
            q_out = q_sh * f_out
            E = np.array(sleeve_at(1.0, q_end, side))
            O = np.array(sleeve_at(s_out, q_out, side))
            down = np.array(sleeve_at(s_out, q_out - 8, side)) - np.array(sleeve_at(s_out, q_out + 8, side))
            down = down / np.linalg.norm(down)
            inward = np.array([1.0, 0.0]) if side == "L" else np.array([-1.0, 0.0])
            e = inward * 0.85 + down * 0.5
            e = e / np.linalg.norm(e)
            def bez(a_, b_, c_, d_, n=24):
                return [(1 - k) ** 3 * a_ + 3 * (1 - k) ** 2 * k * b_ + 3 * (1 - k) * k * k * c_ + k ** 3 * d_ for k in np.linspace(0, 1, n)]
            l1, l2 = np.linalg.norm(O - back[-1]), np.linalg.norm(E - O)
            curve = bez(back[-1], back[-1] + (d * 0.05 + down * 0.95) * 0.55 * l1, O - down * 0.4 * l1, O)[1:] + bez(O, O + down * 0.45 * l2, E - e * 0.4 * l2, E)[1:]
            curve.append(E + e * 30)
            # the band gets wider as it goes down the sleeve
            w1 = yp.get("sleeve_width", 0) * SR or w
            L_, R_ = [], []
            for i, p in enumerate(curve):
                a_, b_ = curve[max(i - 1, 0)], curve[min(i + 1, len(curve) - 1)]
                t_ = (b_ - a_) / np.linalg.norm(b_ - a_)
                nrm = np.array([-t_[1], t_[0]])
                hw = (w + (w1 - w) * min(1.0, i / (len(curve) - 2)) ** 0.8) / 2
                L_.append(tuple(p + nrm * hw)); R_.append(tuple(p - nrm * hw))
            sleeve_band = Polygon(L_ + R_[::-1]).buffer(0)
            # the corner where the band turns from the back onto the sleeve: a full round corner, with no notch
            joint = LineString([tuple(back[-1] - d * 2 * w), tuple(back[-1]), tuple(curve[4])]).buffer(w / 2, cap_style="flat", join_style="round")
            piping[side] = unary_union([LineString(back).buffer(w / 2, cap_style="flat"), joint, sleeve_band])
        band = LineString([(x, arch(x)) for x in np.linspace(end[0] - 60, 1000 - end[0] + 60, 160)]).buffer(w / 2, cap_style="flat")
        b.append(f'<path d="{d_of(band.intersection(BODY))}" fill="{yp["col"]}"/>')
    # logos on the back
    for name, at, w, ang in kit["logos"]:
        p = to_template_torso(cut, *at)
        b.append(logo_svg(name, p, w * SR, ang))
    # back number
    bk = kit["back"]
    cy = bk["top"] + bk["h"] / 2
    bpos = to_template_torso(cut, bk["cx"], cy)
    spec["back"] = number_spec(bk, [[bpos[0], bpos[1], 0.0]])
    back_svg = number_layers(bk, num, bpos) if num is not None else ""
    b.append("\x00")
    # shading on the body: sides darker, soft shadow of the sleeves
    bx0, _, bx1, _ = BODY.bounds
    b.append(f'<rect x="{bx0}" y="{BODY.bounds[1]}" width="{bx1 - bx0}" height="{BODY.bounds[3] - BODY.bounds[1]}" fill="url(#gb{uid})"/>')
    shadow = unary_union([affinity.translate(SLEEVE_L, 9, 6), affinity.translate(SLEEVE_R, -9, 6)])
    b.append(f'<path d="{d_of(shadow)}" fill="#000" opacity=".28" filter="url(#bl{uid})"/>')
    pre, post = "".join(b).split("\x00")
    part_a = f'<g clip-path="url(#{body_clip})">{pre}</g>'
    body_post = f'<g clip-path="url(#{body_clip})">{post}</g>'
    sl_pre, sl_post, sl_num, sl_at = {}, {}, {}, {}
    # sleeves
    for side, sleeve in (("L", SLEEVE_L), ("R", SLEEVE_R)):
        s = [f'<path d="{d_of(sleeve)}" fill="{kit["sleeve"]}"/>']
        for g, colr in kit["sleeves"]:
            s.append(f'<path d="{d_of(sleeve_geom(g, side).intersection(sleeve.buffer(1)))}" fill="{colr}"/>')
        for pts, colr in kit.get("sleeve_art", []):
            s.append(f'<path d="{d_of(sleeve_poly(pts, side).intersection(sleeve))}" fill="{colr}"/>')
        for sl in kit.get("sleeve_lines", []):
            cuff = TEMPLATE_SLEEVE(0.5, 1.0)
            cuff = (cuff[0], cuff[1]) if side == "L" else (1000 - cuff[0], cuff[1])
            for g, colr in stripe_bands(sleeve_line(sl["pts"], side), sl["bands"], cuff, sleeve):
                s.append(f'<path d="{d_of(g)}" fill="{colr}"/>')
        if yp:
            s.append(f'<path d="{d_of(piping[side].intersection(sleeve))}" fill="{yp["col"]}"/>')
        ss = kit.get("sleeve_stripe")
        if ss:
            stripe_t = torso_geom(cut, kit["torso"][0][0])
            seam = LineString(T_SEAM if side == "L" else mirror(T_SEAM))
            hit = stripe_t.buffer(0.5).intersection(seam)
            pts = [np.array(TEMPLATE_SLEEVE(a, b)) for a, b in ss["path"]]
            if side == "R":
                pts = [np.array([1000 - q[0], q[1]]) for q in pts]
            if not hit.is_empty:
                c0 = np.array(hit.centroid.coords[0])
                # leave the seam along the sleeve direction, so the stripe turns onto the sleeve without a kink
                pts = [c0] + pts
            band = LineString(pts).buffer(ss["width"] * SR / 2, cap_style="flat", join_style="round")
            s.append(f'<path d="{d_of(band.intersection(sleeve))}" fill="{ss["col"]}"/>')
        # torso layers that reach under the sleeve (the shoulder yoke) are not drawn on the sleeve
        sn = kit["sleeve_num"]
        if True:
            t = sn["t"]
            if sn.get("level") is not None:
                # put the sleeve number level with a point on the back number (0 = its top, 1 = its bottom)
                y_top = to_template_torso(cut, bk["cx"], bk["top"] + bk["h"] / 2)[1] - bk["h"] * SR / 2
                target = y_top + sn["level"] * bk["h"] * SR
                ts = np.linspace(0.02, 0.9, 400)
                t = float(ts[int(np.argmin([abs(TEMPLATE_SLEEVE(0.0, k)[1] - target) for k in ts]))])
            p = TEMPLATE_SLEEVE(0.0, t)
            tan = TS_OUTER.tangent(t)  # points toward the cuff
            ang = math.degrees(math.atan2(tan[1], tan[0])) - 90  # digit up points toward the shoulder
            if sn.get("inset"):
                # move the number in from the edge a little, so the edge does not cut the digit
                p = (p[0] + abs(tan[1]) * sn["inset"] * SR, p[1] - tan[0] * sn["inset"] * SR * (1 if tan[1] > 0 else -1))
            if side == "R":
                p = (1000 - p[0], p[1]); ang = -ang
            sl_at[side] = [p[0], p[1], ang]
            sl_num[side] = number_layers(sn, num, p, ang, clip=sleeve, anchor="gapL" if side == "L" else "gapR") if num is not None else ""
            s.append("\x00")
        x0, y0, x1, y1 = sleeve.bounds
        s.append(f'<rect x="{x0}" y="{y0}" width="{x1 - x0}" height="{y1 - y0}" fill="url(#g{"l" if side == "L" else "r"}{uid})"/>')
        pre, post = "".join(s).split("\x00")
        sl_pre[side] = f'<g clip-path="url(#{sl_clip})">{pre}</g>'
        sl_post[side] = f'<g clip-path="url(#{sl_clip})">{post}</g>'
    spec["sleeve"] = number_spec(kit["sleeve_num"], [sl_at["L"], sl_at["R"]])
    # shoulder patches: placed by the centre of their lowest edge; the part over the shoulder is cut off
    sh = kit["shoulder"]
    if sh and sh.get("above_piping") is not None:
        # the flag patches sit just above the piping, as on the jersey; the part over the shoulder is cut off
        L = sh["len"] * SR
        w = to_template_torso(cut, 100, kit["yoke_piping"]["bottom"])[1] - to_template_torso(cut, 100, kit["yoke_piping"]["top"])[1]
        for side in ("L", "R"):
            x = to_template_torso(cut, sh["x"], -10)[0]
            x = x if side == "L" else 1000 - x
            # The real patch shows `visible` of its length below the shoulder line. Keep that, but never let it
            # come closer to the piping than the real gap.
            edge = LineString([(x, -500), (x, 1500)]).intersection(BODY).bounds[1]
            bottom = min(edge + sh["visible"] * SR, kit["yoke_piping"]["arch"](x) - w / 2 - sh["above_piping"] * SR)
            out.append(logo_svg("flag", (x, bottom - L / 2), L, 90 if side == "L" else 270, sil_clip))
        sh = None
    if sh:
        for side in ("L", "R"):
            x = sh["x"] if side == "L" else 200 - sh["x"]
            tp = cut.t.p
            xs_ = x if side == "L" else 200 - x
            ytop = float(np.interp(xs_, tp[::-1, 0], tp[::-1, 1]))
            p = np.array(to_template_torso(cut, x, ytop + 0.01))
            pl = p if side == "L" else np.array([1000 - p[0], p[1]])
            u, _ = TEMPLATE_TORSO.inverse(pl)
            tan = TT_TOP.tangent(min(max(u, 0.02), 0.98))  # neck -> shoulder, left half
            right = -tan  # points toward the centre line on the left half
            if side == "R":
                right = np.array([-tan[0], tan[1]])  # points away from the centre line... mirrored
                right = -right
            up = np.array([right[1], -right[0]])  # 90 degrees counter-clockwise on screen (y down)
            if up[1] > 0:
                up = -up
            L = sh["len"] * SR
            if sh["kind"] == "anniv":
                # The patch faces the same way as the sleeve number: you read it from the side, with its top toward
                # the neck. It sits over the shoulder line, so from the back you see its rear part only.
                a0 = math.degrees(math.atan2(tan[1], tan[0])) - 90
                ang = a0 if side == "L" else -a0
                r = np.array([math.cos(math.radians(ang)), math.sin(math.radians(ang))])
                into = r if side == "L" else -r
                c = p + into * (sh["visible"] * SR - L / 2)
                out.append(logo_svg("anniv", c, L, ang, sil_clip))
                continue
            p = p - up * sh["visible"] * SR  # the lowest edge, the visible depth below the top edge
            if sh["kind"] == "flag":
                # the flag lies on its side: its top faces the neck, its long side runs over the shoulder
                aspect = 1504 / 946
                hgt = L
                c = p + up * hgt / 2
                toward_neck = right if side == "L" else -right
                ang = math.degrees(math.atan2(toward_neck[1], toward_neck[0])) + 90
                out.append(logo_svg("flag", c, hgt, ang, sil_clip))
            else:
                aspect = 852 / 1252
                c = p + up * L * aspect / 2
                ang = math.degrees(math.atan2(right[1], right[0])) if side == "L" else math.degrees(math.atan2(-right[1], -right[0]))
                out.append(logo_svg("anniv", c, L, ang, sil_clip))
    # stitching and seams
    st = []
    if kit.get("yoke_seam"):
        a_ = TS_TOP(kit["yoke_seam"])
        seam_pts = [(x, a_[1] - 0.012 * (1 - ((x - 500) / (500 - a_[0])) ** 2) * (500 - a_[0])) for x in np.linspace(a_[0], 1000 - a_[0], 40)]
        st.append(f'<path d="{line_d(seam_pts)}" fill="none" stroke="#000" stroke-opacity=".28" stroke-width="1.3"/>')
    dash = 'fill="none" stroke="#000" stroke-opacity=".32" stroke-width="1" stroke-dasharray="4 3"'
    for pts in ((T_HEM_BAND,) if kit["collar"].get("bands") else (COLLAR_LOW, T_HEM_BAND)):
        st.append(f'<path d="{line_d(pts)}" {dash}/><path d="{line_d(mirror(pts))}" {dash}/>')
    st.append(f'<path d="{line_d(T_CUFF_BAND)}" {dash}/><path d="{line_d(mirror(T_CUFF_BAND))}" {dash}/>')
    seam_off = LineString(T_SEAM).offset_curve(-4)
    st.append(f'<path d="{line_d(seam_off.coords)}" {dash}/><path d="{line_d(mirror(seam_off.coords))}" {dash}/>')
    out.append(f'<g clip-path="url(#{sil_clip})">{"".join(st)}</g>')
    # outlines: silhouette and the sleeve edges over the body
    ol = f'fill="none" stroke="{kit["edge"]}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"'
    inner_edge = T_INNER + T_SEAM[1:]
    out.append(f'<path d="{line_d(inner_edge)}" {ol}/><path d="{line_d(mirror(inner_edge))}" {ol}/>')
    out.append(f'<path d="{d_of(SIL)}" {ol}/>')
    x0, y0, x1, y1 = SIL.bounds
    vb = f"{x0 - 12:.0f} {y0 - 12:.0f} {x1 - x0 + 24:.0f} {y1 - y0 + 24:.0f}"
    part_b = body_post + sl_pre["L"] + sl_pre["R"]
    part_c = sl_post["L"] + sl_post["R"] + "".join(out)
    if parts:
        return dict(viewBox=vb, defs=defs, a=part_a, b=part_b, c=part_c, numbers=spec)
    body = part_a + back_svg + body_post + sl_pre["L"] + sl_num["L"] + sl_post["L"] + sl_pre["R"] + sl_num["R"] + sl_post["R"] + "".join(out)
    return f'<svg viewBox="{vb}" width="{{W}}">{defs}{body}</svg>'


def ring_path(rings):
    return "".join("M" + "L".join(f"{x:g} {y:g}" for x, y in r) + "Z" for r in rings)


if __name__ == "__main__":
    kits, view_box, defs = {}, None, None
    for name, kit in (("home", kit_home()), ("away", kit_away()), ("third", kit_third())):
        p = render(kit, None, "-jersey", parts=True)
        view_box, defs = p["viewBox"], p["defs"]
        for n in p["numbers"].values():
            n["at"] = [[float(v) for v in a] for a in n["at"]]
        kits[name] = {"under": p["a"], "middle": p["b"], "over": p["c"], "back": p["numbers"]["back"], "sleeve": p["numbers"]["sleeve"]}
    used = {k[w]["font"] for k in kits.values() for w in ("back", "sleeve")}
    fonts = {f: {"gap": FONTS[f]["gap"], "digits": {c: {"w": g["w"], "d": ring_path(g["rings"])} for c, g in FONTS[f]["digits"].items()}}
             for f in sorted(used)}
    art = {"viewBox": view_box, "defs": defs, "fonts": fonts, "kits": kits}
    with open(OUT, "w") as f:
        f.write("// Written by site/scripts/jersey_art.py. Edit that script, not this file.\n")
        f.write("export const jerseyArt = " + json.dumps(art, separators=(",", ":")) + ";\n")
    print("wrote", os.path.normpath(OUT), os.path.getsize(OUT), "bytes")
