"""Hats, headband, carts, slingshot and nuts. python gear.py [--look]"""
import sys
from kit import *
from squirrel import EYE_C


def acorn_cap():
    s = Sculpt().add(ell((0, 0, 0.1), (0.485, 0.535, 0.34)), '#8a5a2e', 0)
    s.cut(box((0, 0, -0.3), (1, 1, 0.34)), 0.03)
    s.add(torus((0, 0, 0.07), 0.47, 0.055), '#7a4c24', 0.05)
    s.items[-1] = (lambda P, f=ell((0, 0, 0.07), (0.545, 0.6, 0.085)): f(P), *s.items[-1][1:])
    s.items[-1][0].box = (np.array((-0.6, -0.65, -0.1)), np.array((0.6, 0.65, 0.2)))
    s.add(curve([(0, 0, 0.4), (-0.02, 0, 0.53), (-0.09, 0, 0.62)], (0.06, 0.045, 0.055), 10), '#5a3416', 0.04)

    def scales(P):
        # the overlapping scales of an acorn's cup
        r = np.hypot(P[:, 0] / 0.5, P[:, 1] / 0.55)
        ring = np.clip(np.arctan2(np.maximum(P[:, 2] - 0.02, 0) / 0.42, r) / (math.pi / 2), 0, 1) * 7
        i = np.floor(ring)
        n = np.maximum(26 - i * 3.4, 5).astype(int)
        a = np.arctan2(P[:, 1], P[:, 0]) / (2 * math.pi) * n + (i % 2) * 0.5
        u, v = np.abs(a - np.floor(a) - 0.5) * 2, ring - i
        return np.clip(1 - np.maximum(u * u, 0) - v ** 2 * 0.9, 0, 1), i
    s.relief = lambda P: np.where(P[:, 2] < 0.42, scales(P)[0] * 0.026, 0)
    s.paint.append(lambda P, N, C: np.where((P[:, 2] < 0.42)[:, None], C * (0.62 + 0.62 * scales(P)[0])[:, None], C))
    return s


def leaf_hat():
    s = Sculpt()
    for k, (rz, sc) in enumerate(((0, 1.0), (125, 0.72), (-125, 0.72))):
        R = rot(0, 9, rz)
        c = np.array((0, 0, 0.27 - 0.03 * (k > 0))) + R @ np.array((0.16 if k == 0 else 0.3, 0, 0))
        s.add(ell(c, (0.5 * sc, 0.33 * sc, 0.055), R), ['#6cbf3a', '#5aa830', '#7fce48'][k], 0.02)
        s.add(cone(c + R @ np.array((0.4 * sc, 0, 0)), c + R @ np.array((0.66 * sc, 0, -0.1)), 0.09 * sc, 0.012), ['#6cbf3a', '#5aa830', '#7fce48'][k], 0.09)
    s.add(ell((0, 0, 0.1), (0.46, 0.5, 0.2)), '#5aa830', 0.05)
    s.add(curve([(0, 0, 0.28), (-0.1, 0, 0.46), (-0.05, 0.02, 0.62)], (0.04, 0.03, 0.04), 8), '#4a7a24', 0.04)

    def veins(P):
        a = np.arctan2(P[:, 1], P[:, 0])
        r = np.hypot(P[:, 0], P[:, 1])
        k = np.round(a / math.radians(125)) * math.radians(125)
        q = (a - k) * r
        rib = np.exp(-(q / 0.018) ** 2)
        side = 0.5 + 0.5 * np.cos((r - np.abs(q) * 0.9) * 48)
        return rib, side
    s.relief = lambda P: np.where(P[:, 2] > 0.12, -veins(P)[0] * 0.014 + veins(P)[1] * 0.008, 0)
    s.paint.append(lambda P, N, C: C * (0.82 + 0.28 * veins(P)[1] + 0.55 * veins(P)[0])[:, None])
    return s


def mushroom_hat():
    s = Sculpt().add(ell((0, 0, 0.1), (0.66, 0.7, 0.52)), '#e0402f', 0)
    s.cut(box((0, 0, -0.34), (1, 1, 0.38)), 0.09)
    s.add(ell((0, 0, 0.02), (0.5, 0.54, 0.1)), '#f6e8d0', 0.03)
    spots = [(0.45, 0.2, 0.13), (0.12, -0.42, 0.15), (-0.32, 0.32, 0.14), (-0.02, 0.05, 0.16), (0.42, -0.24, 0.09), (-0.42, -0.16, 0.12), (0.1, 0.52, 0.1), (-0.25, -0.5, 0.08)]
    for x, y, r in spots:
        z = 0.1 + 0.52 * math.sqrt(max(0, 1 - (x / 0.66) ** 2 - (y / 0.7) ** 2))
        n = np.array((x / 0.43, y / 0.49, (z - 0.1) / 0.27))
        n = n / np.linalg.norm(n)
        R = np.array(Vector(n).to_track_quat('Z', 'Y').to_matrix())
        s.add(ell((x, y, z), (r, r, 0.035), R), '#fff6e8', 0.01, edge=0.004)
    return speckle(s, 14, 0.06, 0.003)


def straw_hat():
    s = Sculpt().add(ell((0, 0, 0.03), (0.86, 0.9, 0.06)), '#e8c46a', 0)
    s.add(ell((0, 0, 0.12), (0.46, 0.5, 0.4)), '#e8c46a', 0.06)
    s.cut(ell((0, 0, 0.62), (0.3, 0.2, 0.16)), 0.08)
    s.add(ell((0, 0, 0.13), (0.485, 0.525, 0.075)), '#d8453a', 0.01, edge=0.005)

    def weave(P):
        r = np.hypot(P[:, 0], P[:, 1] * 0.95) + P[:, 2] * 0.7
        a = np.arctan2(P[:, 1], P[:, 0])
        i = np.floor(r * 24)
        return 0.5 + 0.5 * np.sin(a * np.maximum(12, 7 * i) + (i % 2) * math.pi) * np.sin((r * 24 - i) * math.pi)
    band = lambda P: np.abs(P[:, 2] - 0.13) < 0.065
    s.relief = lambda P: np.where(band(P) & (np.hypot(P[:, 0], P[:, 1]) < 0.56), 0, weave(P) * 0.017)
    s.paint.append(lambda P, N, C: np.where((band(P) & (np.hypot(P[:, 0], P[:, 1]) < 0.56))[:, None], C, C * (0.66 + 0.48 * weave(P))[:, None]))
    return s


def pinecone_hat():
    s = Sculpt().add(ell((0, 0, 0.06), (0.5, 0.545, 0.56)), '#7a4a26', 0)
    s.cut(box((0, 0, -0.4), (1, 1, 0.42)), 0.02)

    def scales(P):
        # big woody scales in overlapping rows, each with a pale lip
        r = np.hypot(P[:, 0] / 0.5, P[:, 1] / 0.545)
        ring = np.clip(np.arctan2(np.maximum(P[:, 2], 0) / 0.56, r) / (math.pi / 2), 0, 0.999) * 5
        i = np.floor(ring)
        n = np.maximum(15 - i * 3, 4)
        a = np.arctan2(P[:, 1], P[:, 0]) / (2 * math.pi) * n + (i % 2) * 0.5
        u, v = np.abs(a - np.floor(a) - 0.5) * 2, ring - i
        h = np.clip(1 - u ** 3 - v ** 1.5, 0, 1) * np.clip(1.6 - v, 0, 1)
        return np.clip(h * 1.6, 0, 1), np.clip(1 - np.abs(v - 0.1) * 5, 0, 1) * (h > 0.1)
    s.relief = lambda P: scales(P)[0] * 0.075

    def paint(P, N, C):
        h, lip = scales(P)
        return C * (0.4 + 0.85 * h)[:, None] + hexc('#d8a468') * (lip * 0.4)[:, None]
    s.paint.append(paint)
    return s


def crown():
    s = Sculpt()

    def ring(P):
        r = np.hypot(P[:, 0], P[:, 1] * 0.93)
        a = np.arctan2(P[:, 1] * 0.93, P[:, 0])
        top = 0.2 + 0.2 * np.abs(np.cos(a * 3)) ** 1.5
        q = np.abs(np.stack([r - 0.455 - P[:, 2] * 0.12, P[:, 2] - top / 2], 1)) - np.stack([np.full(len(P), 0.02), top / 2], 1)
        return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - 0.016
    ring.box = (np.array((-0.6, -0.65, -0.05)), np.array((0.6, 0.65, 0.5)))
    s.add(ring, '#f4c02c', 0)
    s.add(torus((0, 0, 0.03), 0.47, 0.035), '#ffd75a', 0.01)
    for k in range(6):
        a = k * math.pi / 3
        t = 0.515
        s.add(ell((t * math.cos(a), t * 1.075 * math.sin(a), 0.45), 0.055), '#ffe488', 0.02)
        a += math.pi / 6
        s.add(ell((0.49 * math.cos(a), 0.49 * 1.075 * math.sin(a), 0.13), (0.055, 0.055, 0.06)), ['#e0284a', '#2f9be8', '#46b04a'][k % 3], 0.004, edge=0.004)
    # the golden acorn in front
    s.add(ell((0.53, 0, 0.2), (0.075, 0.1, 0.12)), '#c8843c', 0.006, edge=0.004)
    s.add(ell((0.53, 0, 0.27), (0.088, 0.118, 0.07)), '#7a4a22', 0.006, edge=0.004)
    s.add(ell((0, 0, 0.12), (0.42, 0.45, 0.24)), '#a02848', 0.0)
    return s


def ribbon_hat():
    s = Sculpt()
    for y in (1, -1):
        R = rot(0, 0, 14 * y) @ rot(-26 * y, 0, 0)
        c = np.array((0.16, 0.24 * y, 0.32))
        s.add(ell(c, (0.1, 0.24, 0.19), R), '#ff6fa8', 0.05)
        s.cut(ell(c + (0.09, 0.05 * y, 0), (0.06, 0.13, 0.09), R), 0.05, '#e04a8a')
        s.add(cone((0.16, 0.05 * y, 0.26), (0.22, 0.2 * y, 0.02), 0.045, 0.075), '#ff86b8', 0.02)
    s.add(ell((0.19, 0, 0.31), (0.1, 0.085, 0.095)), '#ff4a92', 0.015)
    s.add(curve([(0, 0.52, -0.16), (0.02, 0.4, 0.1), (0.04, 0, 0.25), (0.02, -0.4, 0.1), (0, -0.52, -0.16)], (0.04,) * 5, 20), '#ff6fa8', 0.01)
    s.relief = lambda P: 0.008 * np.sin(np.arctan2(P[:, 2] - 0.3, np.abs(P[:, 1])) * 14) * (np.abs(P[:, 1]) > 0.09)
    return s


def headband():
    """The side's colour, tied at the back with two tails. White: the game tints it."""
    s = Sculpt()
    a, b, h = 0.42, 0.475, 0.052

    def strap(P):
        q = P @ rot(0, -7, 0)
        r = np.hypot(q[:, 0] / a, q[:, 1] / b)
        d = (r - 1) * (a + b) / 2
        w = np.abs(np.stack([d, q[:, 2]], 1)) - np.array((0.008, h - 0.012))
        return np.linalg.norm(np.maximum(w, 0), axis=1) + np.minimum(w.max(1), 0) - 0.014
    strap.box = (np.array((-0.55, -0.55, -0.15)), np.array((0.55, 0.55, 0.15)))
    s.add(strap, '#f4f4f4', 0)
    s.add(ell((-0.44, 0, -0.05), (0.07, 0.075, 0.065)), '#ffffff', 0.02)
    for y, z in ((0.14, -0.3), (-0.12, -0.36)):
        s.add(curve([(-0.45, 0, -0.06), (-0.58, y * 0.6, z * 0.4), (-0.6, y, z)], (0.03, 0.05, 0.062), 10, squash=0.4), '#f4f4f4', 0.02)
    s.relief = lambda P: 0.004 * np.sin(P[:, 2] * 160)
    return s


# ---------------------------------------------------------------- the cart
def planks(P, n, half, ax=1, seam=0.012):
    """Grooves between n planks laid across axis ax over [-half, half]."""
    u = (P[:, ax] + half) / (2 * half) * n
    k = np.abs(u - np.round(u)) * 2 * half / n
    return np.exp(-(k / seam) ** 2)


def tub():
    """The cart's box, pale so any paint tints it."""
    base = '#f0dcc0'
    W, D = 0.7, 0.5

    def hull(P):
        z = P[:, 2]
        t = (z + 0.42) / 0.66
        hx, hy = 0.55 + 0.17 * t, 0.4 + 0.1 * t
        q = np.stack([np.abs(P[:, 0]) - hx + 0.05, np.abs(P[:, 1]) - hy + 0.05, np.abs(z + 0.09) - 0.33 + 0.05], 1)
        out = np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - 0.05
        q2 = np.stack([np.abs(P[:, 0]) - hx + 0.13, np.abs(P[:, 1]) - hy + 0.13, -(z + 0.3)], 1)
        inn = np.linalg.norm(np.maximum(q2, 0), axis=1) + np.minimum(q2.max(1), 0) - 0.03
        return np.maximum(out, -inn)
    hull.box = (np.array((-0.8, -0.6, -0.45)), np.array((0.8, 0.6, 0.27)))
    s = Sculpt().add(hull, base, 0)
    g = lambda P: np.where(np.abs(P[:, 1]) / 0.48 > np.abs(P[:, 0]) / 0.7, planks(P, 5, 0.72, 0), planks(P, 3, 0.5, 1))
    woody(s, 2, base, '#a87848', 3, 0.006, 1.0, 0.45)
    r0 = s.relief
    s.relief = lambda P: r0(P) - g(P) * 0.018 + 0.006 * noise3(np.floor(P * 3.5), 1.7, 4)
    s.paint.append(lambda P, N, C: C * (1 - 0.5 * g(P) + 0.1 * noise3(np.floor(P * np.array((3.47, 3, 0)) + 9), 1.7, 6))[:, None])
    return s


def rim():
    s = Sculpt()
    b = '#f6e6cc'
    for y in (1, -1):
        s.add(box((0, 0.505 * y, 0.215), (0.8, 0.062, 0.058), 0.035), b, 0.015)
    for x in (1, -1):
        s.add(box((0.725 * x, 0, 0.215), (0.062, 0.55, 0.056), 0.035), b, 0.015)
        for y in (1, -1):
            s.add(ell((0.725 * x, 0.505 * y, 0.262), (0.034, 0.034, 0.022)), '#5a5a62', 0.004, edge=0.004)
    return woody(s, 0, b, '#b08050', 8, 0.005, 1.0, 0.4)


def chassis():
    s = Sculpt()
    for x in (-0.44, 0.42):
        s.add(cone((x, -0.56, -0.47), (x, 0.56, -0.47), 0.045, 0.045), '#5a3a20', 0.02)
        for y in (1, -1):
            s.add(box((x, 0.36 * y, -0.42), (0.08, 0.05, 0.1), 0.02), '#6b4425', 0.01)
    s.add(box((0, 0, -0.42), (0.6, 0.06, 0.045), 0.02), '#6b4425', 0.01)
    # iron straps round the tub
    return woody(s, 0, '#6b4425', '#3a2210', 4, 0.004)


def wheel():
    """Turns about Y."""
    s = Sculpt()
    R = rot(90, 0, 0)
    s.add(torus((0, 0, 0), 0.235, 0.043, R), '#9a6838', 0.01)
    s.add(torus((0, 0, 0), 0.275, 0.016, R), '#5b5b64', 0.006, edge=0.004)
    for k in range(3):
        a = k * math.pi / 3
        d = np.array((math.cos(a), 0, math.sin(a))) * 0.24
        s.add(cone(-d, d, 0.03, 0.03), '#b07a42', 0.015)
    s.add(cone((0, -0.075, 0), (0, 0.075, 0), 0.068, 0.068), '#7a4e28', 0.012)
    s.add(ell((0, -0.1, 0), (0.045, 0.03, 0.045)), '#e0b040', 0.004, edge=0.004)
    s.add(ell((0, 0.1, 0), (0.045, 0.03, 0.045)), '#e0b040', 0.004, edge=0.004)
    return woody(s, 1, '#9a6838', '#5a3818', 5, 0.004)


def berries():
    s = Sculpt()
    rng = np.random.default_rng(4)
    for side in (1, -1):
        for x, z in ((-0.5, -0.02), (0.02, -0.16), (0.48, 0.0)):
            y = 0.52 * side
            for k in range(3):
                q = np.array((x + rng.uniform(-0.09, 0.09), y + 0.03 * side, z + rng.uniform(-0.06, 0.06)))
                s.add(ell(q, 0.058), '#ff2f55', 0.004, edge=0.004)
            for a in (0.4, 2.4):
                R = rot(90, 0, 0) @ rot(0, 0, math.degrees(a))
                s.add(ell((x + 0.12 * math.cos(a), y + 0.01 * side, z + 0.1), (0.1, 0.05, 0.018), R), '#5cb03a', 0.01)
    s.relief = lambda P: 0.006 * noise3(P, 45, 3)
    return s


def sling():
    """The big fork on the cart's nose. Its prongs open to the two sides (across the lane)."""
    w = '#a8743e'
    s = Sculpt()
    s.add(curve([(0.74, 0, -0.32), (0.79, 0, 0.1), (0.79, 0, 0.5)], (0.085, 0.092, 0.1), 14), w, 0.03)
    for y in (1, -1):
        s.add(curve([(0.79, 0, 0.48), (0.79, 0.24 * y, 0.66), (0.79, 0.36 * y, 0.92), (0.78, 0.36 * y, 1.2)], (0.095, 0.085, 0.07, 0.062), 16), w, 0.06)
        s.add(ell((0.78, 0.36 * y, 1.21), (0.072, 0.072, 0.05)), '#8a5a2c', 0.02)
        for k in range(3):
            s.add(torus((0.78, 0.36 * y, 1.06 + 0.034 * k), 0.066, 0.02), '#c8402a' if k != 1 else '#e8b440', 0.004, edge=0.004)
    for k in range(5):
        s.add(torus((0.79, 0, 0.22 + 0.04 * k), 0.094, 0.022), '#e2c48a', 0.004, edge=0.004)
    s.add(cone((0.8, 0.06, 0.44), (0.88, 0.2, 0.52), 0.05, 0.02), w, 0.04)
    return woody(s, 2, w, '#5e3818', 12, 0.008, 1.0, 0.55)


# ---------------------------------------------------------------- nuts, each with a face toward the camera
def nut_face(s, r, c=(0, 0, 0), size=1.0, angry=1.0, look=(0.62, -0.78, 0.05)):
    f = np.array(look, float)
    f /= np.linalg.norm(f)
    right = np.cross(f, (0, 0, 1))
    right /= np.linalg.norm(right)
    up = np.cross(right, f)
    c = np.array(c, float)

    def at(u, v, out=0.0):
        d = f + right * u + up * v
        d /= np.linalg.norm(d)
        t = np.linspace(0, r * 2.4, 140)
        dist = np.concatenate([s.dist((c + d * k)[None], False) for k in t])
        k = t[np.argmax(dist > 0)]
        return c + d * (k + out)
    M = np.stack([right, up, f], 1)
    spots = [(at(e * 0.33, 0.1), at(e * 0.33 + 0.02, 0.09, 0.03), at(e * 0.33 + 0.06, 0.17, 0.05), at(e * 0.1, 0.43 - 0.08 * angry, 0.12 * r), at(e * 0.66, 0.5 + 0.1 * angry, 0.07 * r)) for e in (1, -1)]
    mo = [at(u, -0.3 - 0.06 * (1 - (u / 0.16) ** 2), 0.004) for u in (-0.16, 0, 0.16)]
    for w, p, g, b0, b1 in spots:
        s.add(ell(w, (0.3 * r * size, 0.33 * r * size, 0.13 * r), M), '#fffdf6', 0.004, edge=0.003)
        s.add(ell(p, (0.155 * r * size, 0.18 * r * size, 0.12 * r), M), '#1a0c08', 0.002, edge=0.002)
        s.add(ell(g, (0.055 * r * size, 0.06 * r * size, 0.07 * r), M), '#ffffff', 0.001, edge=0.0015)
        s.add(cone(b0, b1, 0.1 * r * size, 0.06 * r * size), '#2a1206', 0.004, edge=0.003)
    s.add(cone(mo[0], mo[1], 0.04 * r, 0.045 * r), '#3a0f0a', 0.004, edge=0.003)
    s.add(cone(mo[1], mo[2], 0.045 * r, 0.04 * r), '#3a0f0a', 0.004, edge=0.003)
    return s


def nut_acorn():
    s = Sculpt().add(ell((0.06, 0, 0), (0.42, 0.345, 0.345)), '#c9823a', 0)
    s.add(cone((0.4, 0, 0), (0.52, 0, 0), 0.07, 0.015), '#8a5424', 0.05)
    nut_face(s, 0.36, (0.06, 0, 0), look=(0.55, -0.84, 0.02))
    s.add(ell((-0.13, 0, 0), (0.27, 0.4, 0.4)), '#7a4a22', 0.012, edge=0.006)
    s.add(curve([(-0.36, 0, 0), (-0.5, 0, 0.02), (-0.56, 0, 0.08)], (0.05, 0.035, 0.045), 8), '#5a3416', 0.03)

    def cup(P):
        a = np.arctan2(P[:, 2], P[:, 1])
        r = np.hypot(P[:, 1], P[:, 2])
        ring = np.clip(np.arctan2(np.maximum(-P[:, 0], 0) + 0.02, r) / (math.pi / 2), 0, 1) * 6
        i = np.floor(ring)
        n = np.maximum(20 - i * 3, 5)
        u = a / (2 * math.pi) * n + (i % 2) * 0.5
        return np.clip(1 - (np.abs(u - np.floor(u) - 0.5) * 2) ** 2 - (ring - i) ** 2 * 0.9, 0, 1)
    own = lambda P: ell((-0.13, 0, 0), (0.27, 0.4, 0.4))(P) < 0.012
    s.relief = lambda P: np.where(own(P) & (P[:, 0] > -0.4), cup(P) * 0.02, 0)
    s.paint.append(lambda P, N, C: np.where((own(P) & (P[:, 0] > -0.4))[:, None], C * (0.62 + 0.62 * cup(P))[:, None], C))
    return s


def nut_pine():
    s = Sculpt().add(cone((-0.12, 0, 0), (0.24, 0, 0), 0.265, 0.13), '#ecd0a0', 0)
    s.add(cone((0.24, 0, 0), (0.47, 0, 0), 0.12, 0.012), '#c89a60', 0.08)
    s.add(ell((-0.32, 0, 0), (0.11, 0.2, 0.2)), '#a8743e', 0.03)
    nut_face(s, 0.27, (0.0, 0, 0), 1.1, look=(0.5, -0.86, 0.02))
    s.paint.append(lambda P, N, C: C * (1 - 0.16 * (0.5 + 0.5 * np.sin(np.arctan2(P[:, 2], P[:, 1]) * 9 + noise3(P, 6) * 2)) * (C[:, 0] > 0.3))[:, None])
    return s


def nut_peanut():
    s = Sculpt().add(ell((-0.19, 0, 0), (0.235, 0.24, 0.24)), '#dcb074', 0)
    s.add(ell((0.16, 0, 0), (0.265, 0.275, 0.275)), '#dcb074', 0.13)
    nut_face(s, 0.26, (0.16, 0, 0), 1.05, look=(0.4, -0.9, 0.04))

    def net(P):
        a = np.arctan2(P[:, 2], P[:, 1])
        return np.exp(-(np.sin(a * 5) / 0.3) ** 2) * 0.9 + np.exp(-(np.sin(P[:, 0] * 20) / 0.3) ** 2) * 0.7
    face = lambda P: (P[:, 1] < -0.12) & (P[:, 0] > 0)
    s.relief = lambda P: np.where(face(P), 0, -net(P) * 0.012)
    s.paint.append(lambda P, N, C: np.where(face(P)[:, None], C, C * (1 - 0.32 * np.clip(net(P), 0, 1))[:, None]))
    return s


def nut_burr():
    s = Sculpt().add(ell((0, 0, 0), 0.3), '#7da83c', 0)
    nut_face(s, 0.3, (0, 0, 0), 1.15)
    f = np.array((0.62, -0.78, 0.05))
    n = 120
    for i in range(n):
        z = 1 - 2 * (i + 0.5) / n
        a = i * 2.39996
        d = np.array((math.sqrt(1 - z * z) * math.cos(a), math.sqrt(1 - z * z) * math.sin(a), z))
        if d @ f > 0.7:
            continue
        s.add(cone(d * 0.27, d * (0.45 + 0.04 * math.sin(i * 7)), 0.036, 0.004), '#55802a' if i % 3 else '#a8c850', 0.012)
    return s


def nut_walnut():
    s = Sculpt().add(ell((0, 0, 0), (0.38, 0.37, 0.36)), '#a06f3e', 0)
    s.add(torus((0, 0, 0), 0.365, 0.035), '#8a5a2e', 0.04)
    nut_face(s, 0.37, (0, 0, 0), 1.0)
    face = lambda P: np.clip(((P / np.maximum(np.linalg.norm(P, axis=1, keepdims=True), 1e-6)) @ (np.array((0.62, -0.78, 0.05)) / 0.998) - 0.55) / 0.15, 0, 1)
    wr = lambda P: np.abs(noise3(P + 0.12 * noise3(P, 4, 2)[:, None], 9, 7))
    s.relief = lambda P: (wr(P) - 0.3) * 0.05 * (1 - face(P))
    s.paint.append(lambda P, N, C: C * (1 - (1 - face(P)) * 0.5 * np.clip(1 - wr(P) * 3.4, 0, 1))[:, None])
    return s


def nut_kernel():
    s = Sculpt().add(ell((0, 0, 0), (0.24, 0.19, 0.19)), '#f0cc84', 0)
    s.add(cone((0.18, 0, 0), (0.25, 0, 0), 0.05, 0.02), '#d8a860', 0.04)
    nut_face(s, 0.19, (0, 0, 0), 1.2)
    s.paint.append(lambda P, N, C: C * (1 - 0.22 * np.exp(-(P[:, 2] / 0.012) ** 2) * (P[:, 1] > -0.05))[:, None])
    return s


HATS = {'hat_acorn': acorn_cap, 'hat_leaf': leaf_hat, 'hat_mushroom': mushroom_hat, 'hat_straw': straw_hat, 'hat_pinecone': pinecone_hat, 'hat_crown': crown, 'hat_ribbon': ribbon_hat}
NUTS = {'nut_acorn': nut_acorn, 'nut_pinenut': nut_pine, 'nut_peanut': nut_peanut, 'nut_burr': nut_burr, 'nut_walnut': nut_walnut, 'nut_kernel': nut_kernel}

if __name__ == '__main__':
    which = [a for a in sys.argv[1:] if not a.startswith('-')] or ['hats', 'cart', 'nuts']
    for w in which:
        reset()
        k = Kit(w)
        if w == 'hats':
            for n, f in HATS.items():
                k.add(n, f(), 1700 if 'cone' in n else 900, 0.013)
            k.add('band', headband(), 420, 0.012)
        elif w == 'cart':
            k.add('cart_tub', tub(), 900, 0.013).add('cart_rim', rim(), 420, 0.012).add('cart_base', chassis(), 300, 0.013, 0.7)
            k.add('cart_wheel', wheel(), 620, 0.009, 1.2).add('cart_berries', berries(), 900, 0.01).add('sling', sling(), 1100, 0.011, 1.2)
        else:
            for n, f in NUTS.items():
                k.add(n, f(), 1000 if n != 'nut_burr' else 1700, 0.0075 if n != 'nut_kernel' else 0.005, 1 if n != 'nut_kernel' else 1.5)
        obs = k.make(1024)
        export(os.path.join(RAW, w + '.glb'), obs)
        if '--look' in sys.argv:
            sheet(obs, os.path.join(TMP, w + '.png'), 4, 300)
