"""Fort blocks (stretched to size in the game) and the forest's props. python blocks.py [blocks|props] [--look]"""
import sys
from kit import *

DEEP = 0.42  # half the depth of a block


def leaf_shape(P, L, W):
    """Signed-ish distance to a flat pointed leaf lying along +X from the origin."""
    u = np.clip(P[:, 0] / L, 0, 1)
    w = W * np.sin(np.pi * np.clip(u * 0.94 + 0.03, 0, 1)) ** 0.8 * (1 - 0.25 * u)
    d = np.hypot(np.maximum(np.abs(P[:, 1]) - w, 0), np.maximum(-P[:, 0], np.maximum(P[:, 0] - L, 0)))
    return d


def leaf(c, R, L=0.3, W=0.13, bend=0.25, t=0.016):
    c = np.array(c, float)

    def f(P):
        q = (P - c) @ R
        q = q.copy()
        q[:, 2] += bend * (q[:, 0] / L) ** 2 * L + np.abs(q[:, 1]) * -0.25
        return np.hypot(leaf_shape(q, L, W), np.maximum(np.abs(q[:, 2]) - t * 0.4, 0)) - t * 0.6
    f.box = (c - L * 1.1, c + L * 1.1)
    f.local = lambda P: (P - c) @ R
    return f


def rope(s, x, pts, r=0.028, col='#e6cc92'):
    s.add(curve(pts + [pts[0]], (r,) * (len(pts) + 1), 26), col, 0.008, edge=0.005)


def wood_long():
    s = Sculpt()
    ys = (-0.27, 0.0, 0.27)
    for k, y in enumerate(ys):
        s.add(curve([(-0.88, y, 0), (-0.3, y + 0.015, 0.012 * (-1) ** k), (0.3, y - 0.015, -0.01), (0.88, y, 0)], (0.155, 0.162, 0.156, 0.16), 12), ['#b98148', '#a8713a', '#c08a50'][k], 0.012)
        for e in (1, -1):
            s.add(ell((0.885 * e, y, 0), (0.03, 0.118, 0.118)), '#ecca8c', 0.004, edge=0.004)
    s.add(cone((0.34, -0.38, 0.05), (0.42, -0.5, 0.12), 0.05, 0.03), '#a8713a', 0.03)
    for x in (-0.6, 0.6):
        for q in (-0.036, 0.036):
            rope(s, x, [(x + q, -0.44, 0), (x + q, -0.27, 0.172), (x + q, 0.27, 0.172), (x + q, 0.44, 0), (x + q, 0.27, -0.172), (x + q, -0.27, -0.172)])
    woody(s, 0, '#b27a42', '#5e3818', 2, 0.012, 1.0, 0.5)

    def rings(P, N, C):
        m = (np.abs(P[:, 0]) > 0.895)[:, None]
        r = np.min([np.hypot(P[:, 1] - y, P[:, 2]) for y in ys], 0)
        return np.where(m, C * (0.82 + 0.2 * np.sin(r * 130))[:, None], C)
    s.paint.append(rings)
    s.add(leaf((0.42, -0.5, 0.12), rot(0, -30, -70), 0.2, 0.08), '#7cc84a', 0.004, edge=0.004)
    return s


def wood_box():
    s = Sculpt()
    for z in (-0.3, -0.1, 0.1, 0.3):
        s.add(box((0, 0, z), (0.36, DEEP - 0.04, 0.092), 0.022), ['#c08a4e', '#b27a40', '#c8945a', '#b88248'][int(z * 5 + 1.5)], 0.0)
    for e in (1, -1):
        for y in (1, -1):
            s.add(box((0.34 * e, (DEEP - 0.045) * y, 0), (0.062, 0.05, 0.4), 0.022), '#9a6434', 0.006)
        s.add(box((0, 0, 0.36 * e), (0.4, DEEP, 0.045), 0.022), '#9a6434', 0.006)
    for y in (1, -1):
        s.add(box((0, (DEEP - 0.03) * y, 0), (0.44, 0.03, 0.055), 0.018, rot(0, 45, 0)), '#a87040', 0.006)
        for x in (0.34, -0.34):
            for z in (0.36, -0.36):
                s.add(ell((x, DEEP * y, z), (0.026, 0.02, 0.026)), '#6a6a74', 0.002, edge=0.003)
    return woody(s, 0, '#b27a40', '#5e3818', 6, 0.007, 1.0, 0.5)


def stony(s, seed=0, moss=True):
    s.relief = lambda P: fbm(P, 5, seed) * 0.03 + noise3(P, 22, seed) * 0.006 - 0.02 * np.clip(1 - np.abs(noise3(P + 0.1 * noise3(P, 5, 2)[:, None], 3.2, seed + 8)) / 0.035, 0, 1)

    def paint(P, N, C):
        crack = np.clip(1 - np.abs(noise3(P + 0.1 * noise3(P, 5, 2)[:, None], 3.2, seed + 8)) / 0.045, 0, 1)
        C = C * (1 + 0.2 * fbm(P, 6, seed + 1) - 0.4 * crack + 0.05 * noise3(P, 50, seed))[:, None]
        C = C + (0.05 * np.clip(noise3(P, 40, 6) - 0.55, 0, 1) * 4)[:, None]
        if moss:
            m = np.clip((N[:, 2] - 0.35 + 0.7 * fbm(P, 4, seed + 4)) * 3 - 0.5, 0, 1) * np.clip((P[:, 2] - 0.02) * 9, 0, 1)
            C = C * (1 - m[:, None]) + hexc('#7fb845') * (0.85 + 0.3 * noise3(P, 30, 2))[:, None] * m[:, None]
        return C
    s.paint.append(paint)
    return s


def stone_long():
    s = Sculpt()
    for k, (x, w) in enumerate(((-0.6, 0.33), (0.02, 0.33), (0.62, 0.31))):
        s.add(box((x, 0, 0), (w, DEEP, 0.172), 0.075), ['#9aa7b8', '#8a97a8', '#a6b2c0'][k], 0.012)
    return stony(s, 3)


def stone_box():
    return stony(Sculpt().add(box((0, 0, 0), (0.4, DEEP, 0.4), 0.13), '#96a4b6', 0), 7)


def stone_ball():
    return stony(Sculpt().add(ell((0, 0, 0), (0.44, 0.42, 0.44)), '#909eb0', 0), 11)


def leafy(half, n, seed, round_=False, L=0.34):
    """A bundle of big leaves tied with a vine."""
    rng = np.random.default_rng(seed)
    hx, hy, hz = half
    s = Sculpt()
    if round_:
        s.add(ell((0, 0, 0), hx * 0.84), '#4a8a26', 0)
    else:
        s.add(box((0, 0, 0), (hx * 0.9, hy * 0.88, hz * 0.84), 0.07), '#4a8a26', 0)
    cols = ['#6cbf3a', '#5bab2e', '#83d050', '#4f9c2a']
    leaves = []
    for i in range(n):
        if round_:
            z = 1 - 2 * (i + 0.5) / n
            a = i * 2.39996
            d = np.array((math.sqrt(1 - z * z) * math.cos(a), math.sqrt(1 - z * z) * math.sin(a), z))
            p, nn = d * hx * 0.84, d
        else:
            face = rng.choice(6, p=np.array([hy * hz, hy * hz, hx * hz * 1.5, hx * hz * 0.7, hx * hy, hx * hy]) / (2 * hy * hz + 2.2 * hx * hz + 2 * hx * hy))
            u, v = rng.uniform(-0.85, 0.85, 2)
            ax = face // 2
            sg = 1 if face % 2 else -1
            nn = np.zeros(3)
            nn[ax] = sg
            p = np.array([hx * 0.9 * (sg if ax == 0 else u), hy * 0.88 * (sg if ax == 1 else (v if ax == 0 else v)), hz * 0.84 * (sg if ax == 2 else (u if ax == 0 else v))])
        t = np.cross(nn, rng.normal(size=3))
        t /= np.linalg.norm(t)
        R = np.stack([t, np.cross(nn, t), nn], 1)
        LL = L * rng.uniform(0.8, 1.15)
        f = leaf(p - t * LL * 0.45 + nn * 0.022, R, LL, LL * 0.4, 0.12)
        s.add(f, cols[i % 4], 0.004, edge=0.004)
        leaves.append((f, LL))

    def paint(P, N, C):
        for f, LL in leaves:
            q = f.local(P)
            m = np.abs(f(P)) < 0.01
            rib = np.exp(-(q[:, 1] / 0.008) ** 2) + 0.45 * np.exp(-(np.sin((q[:, 0] - np.abs(q[:, 1]) * 0.8) * 60 / (LL / 0.3)) / 0.35) ** 2)
            C = np.where(m[:, None], C * (0.92 + 0.35 * np.clip(rib, 0, 1))[:, None], C)
        return C
    s.paint.append(paint)
    if not round_:
        for x in ((-0.55 * hx, 0.55 * hx) if hx > 0.6 else (0,)):
            rope(s, x, [(x, -hy, 0), (x, -hy * 0.8, hz), (x, hy * 0.8, hz), (x, hy, 0), (x, hy * 0.8, -hz), (x, -hy * 0.8, -hz)], 0.026, '#c8a35a')
    return s


def hive_box():
    s = Sculpt()
    for k, (z, r) in enumerate(((-0.25, 0.3), (-0.12, 0.35), (0.01, 0.35), (0.14, 0.3), (0.25, 0.2))):
        s.add(ell((0, 0, z), (r, r, 0.1)), '#f2b52e' if k % 2 else '#e8a222', 0.03)
    s.add(ell((0, 0, 0.33), (0.07, 0.07, 0.045)), '#a8742a', 0.02)
    s.cut(ell((0.06, -0.35, -0.06), (0.1, 0.12, 0.1)), 0.02, '#4a2606')
    s.add(torus((0.06, -0.335, -0.06), 0.1, 0.022, rot(78, 0, 0)), '#c07f1c', 0.01)
    for x, z in ((-0.2, 0.1), (-0.14, 0.12), (0.22, 0.13)):  # honey running down
        s.add(cone((x, -0.3, z), (x * 1.05, -0.35, z - 0.18), 0.03, 0.042), '#ffd44a', 0.015, edge=0.005)
    s.relief = lambda P: 0.007 * np.sin(np.arctan2(P[:, 1], P[:, 0]) * 26 + np.floor((P[:, 2] + 0.32) / 0.13) * 1.6)
    s.paint.append(lambda P, N, C: C * (1 + 0.12 * np.sin(np.arctan2(P[:, 1], P[:, 0]) * 26 + np.floor((P[:, 2] + 0.32) / 0.13) * 1.6))[:, None])
    # a bee having a look
    s.add(ell((-0.13, -0.41, 0.02), (0.055, 0.04, 0.042)), '#ffd23a', 0.002, edge=0.003)
    s.add(ell((-0.13, -0.41, 0.02), (0.014, 0.044, 0.046)), '#2a1a0a', 0.0, edge=0.002)
    s.add(ell((-0.12, -0.42, 0.075), (0.03, 0.016, 0.034)), '#eef8ff', 0.0, edge=0.003)
    return s


def spots(s, pts, c, r, col='#fff6e8'):
    c, r = np.array(c, float), np.array(r, float)
    for az, el, q in pts:
        a, e = math.radians(az), math.radians(el)
        d = np.array((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))
        p = c + d * r / np.linalg.norm(d / 1.0)
        n = d / r
        n /= np.linalg.norm(n)
        R = np.array(Vector(n).to_track_quat('Z', 'Y').to_matrix())
        s.add(ell(p, (q, q, q * 0.32), R), col, 0.006, edge=0.004)


CAP_SPOTS = [(-90, 32, 0.075), (-50, 18, 0.06), (-135, 20, 0.065), (-10, 38, 0.07), (-175, 42, 0.07), (60, 30, 0.07), (120, 24, 0.06), (0, 80, 0.085), (-100, 62, 0.05), (20, 10, 0.045)]


def mushroom(cap='#e0402f', w=0.36, h=0.7, stem='#f6ecd6', scale=1.0, sit=-0.35):
    s = Sculpt()
    z = sit + h * 0.52
    s.add(cone((0, 0, sit + 0.1), (0, 0, z), w * 0.56, w * 0.42), stem, 0)
    s.add(ell((0, 0, z), (w, w, h * 0.47)), cap, 0.0)
    s.items[-1] = (lambda P, f=ell((0, 0, z), (w, w, h * 0.47)): np.maximum(f(P), z - 0.03 - P[:, 2]), *s.items[-1][1:])
    s.items[-1][0].box = (np.array((-w, -w, sit)), np.array((w, w, sit + h)))
    s.add(ell((0, 0, z - 0.02), (w * 0.9, w * 0.9, 0.035)), '#f0dcc0', 0.01)
    spots(s, [(a, e, r * w / 0.36) for a, e, r in CAP_SPOTS], (0, 0, z), (w, w, h * 0.47))
    s.relief = lambda P: np.where(P[:, 2] < z - 0.02, 0.006 * np.sin(np.arctan2(P[:, 1], P[:, 0]) * 22), 0.004 * noise3(P, 14, 3))
    s.paint.append(lambda P, N, C: C * (1 + 0.1 * fbm(P, 9, 2) + 0.12 * np.clip((P[:, 2] - z) / h, -0.4, 1))[:, None])
    return s


def basket():
    s = Sculpt()

    def tub(P):
        t = (P[:, 2] + 0.3) / 0.42
        r = 0.3 + 0.055 * t
        q = np.stack([np.hypot(P[:, 0], P[:, 1] * 0.95) - r, np.abs(P[:, 2] + 0.09) - 0.21], 1)
        return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - 0.015
    tub.box = (np.array((-0.4, -0.4, -0.32)), np.array((0.4, 0.42, 0.15)))
    s.add(tub, '#c8924e', 0)
    s.add(torus((0, 0, 0.115), 0.35, 0.036), '#a8713a', 0.01)
    s.add(torus((0, 0, -0.27), 0.305, 0.028), '#a8713a', 0.01)

    def weave(P):
        a = np.arctan2(P[:, 1], P[:, 0])
        row = np.floor((P[:, 2] + 0.3) / 0.052)
        return np.abs(np.sin(a * 12 + (row % 2) * math.pi / 2)) * np.abs(np.sin((P[:, 2] + 0.3) / 0.052 * math.pi))
    side = lambda P: (np.abs(P[:, 2] + 0.08) < 0.165) & (np.hypot(P[:, 0], P[:, 1]) > 0.29)
    s.relief = lambda P: np.where(side(P), weave(P) * 0.024, 0)
    s.paint.append(lambda P, N, C: np.where(side(P)[:, None], C * (0.55 + 0.6 * weave(P))[:, None], C))
    rng = np.random.default_rng(3)
    for x, y, z, r in ((0, 0, 0.19, 0.12), (0.17, 0.05, 0.15, 0.11), (-0.17, 0.04, 0.155, 0.11), (0.02, -0.18, 0.15, 0.11), (0.0, 0.19, 0.15, 0.11), (0.17, -0.15, 0.135, 0.09), (-0.16, -0.15, 0.135, 0.09)):
        s.add(ell((x, y, z), (r, r * 0.9, r)), ['#c9823a', '#e8c890', '#9a6a3a'][rng.integers(3)], 0.004, edge=0.004)
    s.add(torus((0, 0, -0.02), 0.345, 0.03), '#e0453a', 0.004, edge=0.004)
    for e in (1, -1):
        s.add(ell((0.07 * e, -0.39, -0.01), (0.075, 0.03, 0.05), rot(0, 20 * e, 0)), '#e0453a', 0.012, edge=0.004)
    s.add(ell((0, -0.4, -0.015), 0.032), '#ff6a58', 0.004, edge=0.004)
    return s


def barky(s, ax, seed=0, col='#7e5632', dark='#3e2412', end='#eccb90', half=None, moss=0.0):
    k = [0, 1, 2]
    k.remove(ax)

    def f(P):
        a = np.arctan2(P[:, k[1]], P[:, k[0]])
        q = np.stack([np.cos(a) * 1.1, np.sin(a) * 1.1, P[:, ax] * 0.45], 1)
        return np.abs(noise3(q + 0.14 * noise3(q, 3, seed)[:, None], 5.5, seed + 2))
    isend = (lambda P: np.abs(P[:, ax]) > half - 0.03) if half else (lambda P: np.zeros(len(P), bool))
    s.relief = lambda P: np.where(isend(P), 0.004 * np.sin(np.hypot(P[:, k[0]], P[:, k[1]]) * 110), (np.clip(f(P) * 3, 0, 1) - 0.6) * 0.035)

    def paint(P, N, C):
        g = np.clip(f(P) * 3, 0, 1)[:, None]
        B = hexc(dark) * (1 - g) + hexc(col) * g
        r = np.hypot(P[:, k[0]], P[:, k[1]])
        E = hexc(end) * (0.8 + 0.2 * np.sin(r * 110 + noise3(P, 6) * 2))[:, None] * (1 - 0.12 * np.clip(noise3(P, 12, 5), 0, 1))[:, None]
        own = (np.linalg.norm(C - hexc(col), axis=1) < 0.05)[:, None]
        R = np.where(isend(P)[:, None], E, B)
        if moss:
            m = np.clip((N[:, 2] * 1.0 - 0.4 + 0.8 * fbm(P, 3.5, seed + 4)) * 3 * moss, 0, 1)[:, None] * ~isend(P)[:, None]
            R = R * (1 - m) + hexc('#78b53e') * (0.8 + 0.35 * noise3(P, 28, 3))[:, None] * m
        return np.where(own, R, C)
    s.paint.append(paint)
    return s


def log_long():
    s = Sculpt().add(lambda P: 0, '#7e5632')
    s.items = []

    def cyl(P):
        q = np.stack([np.hypot(P[:, 1] * 0.72, P[:, 2]) - 0.25, np.abs(P[:, 0]) - 1.05], 1)
        return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - 0.03
    cyl.box = (np.array((-1.1, -0.42, -0.3)), np.array((1.1, 0.42, 0.3)))
    s.add(cyl, '#7e5632', 0)
    s.add(cone((0.45, -0.22, 0.1), (0.52, -0.46, 0.2), 0.08, 0.055), '#7e5632', 0.04)
    return barky(s, 0, 4, half=1.08, moss=0.9)


def log_ball():
    s = Sculpt()

    def cyl(P):
        q = np.stack([np.hypot(P[:, 0], P[:, 2]) - 0.46, np.abs(P[:, 1]) - 0.4], 1)
        return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - 0.03
    cyl.box = (np.array((-0.5, -0.45, -0.5)), np.array((0.5, 0.45, 0.5)))
    s.add(cyl, '#7e5632', 0)
    barky(s, 1, 9, half=0.43)
    s.paint.append(lambda P, N, C: np.where((np.abs(P[:, 1]) > 0.4)[:, None] & (np.hypot(P[:, 0], P[:, 2]) > 0.42)[:, None], hexc('#6a4426'), C))
    return s


# ---------------------------------------------------------------- props
def stump():
    s = Sculpt()

    def cyl(P):
        r = 0.38 + 0.12 * np.clip(0.25 - P[:, 2], 0, 1) ** 1.2 * 2 + 0.03 * np.sin(np.arctan2(P[:, 1], P[:, 0]) * 5)
        q = np.stack([np.hypot(P[:, 0], P[:, 1]) - r, np.abs(P[:, 2] - 0.18) - 0.38], 1)
        return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - 0.03
    cyl.box = (np.array((-0.62, -0.62, -0.25)), np.array((0.62, 0.62, 0.62)))
    s.add(cyl, '#7e5632', 0)
    for a in (20, 95, 170, 250, 310):
        d = np.array((math.cos(math.radians(a)), math.sin(math.radians(a)), 0))
        s.add(cone(d * 0.36 + (0, 0, 0.12), d * 0.72 + (0, 0, -0.08), 0.12, 0.05), '#7e5632', 0.09)
    s.add(cone((0.1, 0.1, 0.5), (0.2, 0.16, 0.78), 0.1, 0.02), '#ecca90', 0.03)
    s.add(cone((-0.08, 0.2, 0.5), (-0.1, 0.24, 0.7), 0.08, 0.015), '#ecca90', 0.03)
    old = barky(s, 2, 3, moss=0.5)
    s.paint.append(lambda P, N, C: np.where((P[:, 2] > 0.555)[:, None], hexc('#ecca90') * (0.78 + 0.22 * np.sin(np.hypot(P[:, 0], P[:, 1]) * 80 + noise3(P, 6) * 2))[:, None], C))
    return old


def drop_box():
    s = wood_box()
    s.items = [(f, c * np.array((1.12, 0.98, 0.8)), k, t, e) for f, c, k, t, e in s.items]
    for ax in (0, 1):
        h = [0.425, DEEP + 0.025, 0.425]
        h[ax] = 0.07
        s.add(box((0, 0, 0), h, 0.02), '#e0453a', 0.0, edge=0.004)
    for y in (1, -1):
        s.add(ell((0.13 * y, 0, 0.5), (0.14, 0.06, 0.09), rot(0, -22 * y, 0)), '#ff5a48', 0.02, edge=0.004)
    s.add(ell((0, 0, 0.47), 0.06), '#ff7a62', 0.004, edge=0.004)
    return s


def parachute():
    s = Sculpt()

    def shell(P):
        a = np.arctan2(P[:, 1], P[:, 0])
        r = 1.42 * (1 + 0.05 * np.cos(a * 6))
        q = np.stack([np.hypot(P[:, 0], P[:, 1]) / r, P[:, 2] / 0.78], 1)
        d = (np.linalg.norm(q, axis=1) - 1) * 0.72
        return np.maximum(np.maximum(d, -(d + 0.05)), -P[:, 2] + 0.02)
    shell.box = (np.array((-1.55, -1.55, 0)), np.array((1.55, 1.55, 0.85)))
    s.add(shell, '#6cbf3a', 0)

    def ribs(P):
        a = np.arctan2(P[:, 1], P[:, 0])
        r = np.hypot(P[:, 0], P[:, 1])
        q = (a - np.round(a / (math.pi / 3)) * math.pi / 3) * r
        return np.exp(-(q / 0.03) ** 2), 0.5 + 0.5 * np.cos((r - np.abs(q) * 0.7) * 26)
    s.relief = lambda P: ribs(P)[0] * 0.025 + ribs(P)[1] * 0.008
    s.paint.append(lambda P, N, C: C * (0.8 + 0.28 * ribs(P)[1] + 0.6 * ribs(P)[0])[:, None])
    s.add(curve([(0, 0, 0.78), (0.05, 0, 0.95), (0.16, 0, 1.05)], (0.06, 0.045, 0.05), 8), '#4a7a24', 0.04)
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        s.add(cone((1.28 * math.cos(a), 1.28 * math.sin(a), 0.1), (0.3 * math.cos(a), 0.3 * math.sin(a), -1.55), 0.016, 0.016), '#e6cc92', 0.01, edge=0.006)
    return s


def boar_body():
    s = Sculpt()
    f = '#7a5442'
    s.add(ell((-0.12, 0, 0.72), (0.78, 0.46, 0.45)), f, 0)
    s.add(ell((0.42, 0, 0.82), (0.5, 0.43, 0.45)), f, 0.1)
    s.add(ell((0.84, 0, 0.72), (0.36, 0.33, 0.32)), f, 0.08)
    s.add(cone((1.0, 0, 0.62), (1.22, 0, 0.58), 0.2, 0.165), '#8e6450', 0.05)
    s.add(ell((1.36, 0, 0.58), (0.06, 0.165, 0.14)), '#eda593', 0.02, edge=0.006)
    for y in (1, -1):
        s.add(ell((1.41, 0.055 * y, 0.59), (0.025, 0.026, 0.04)), '#5a2420', 0.004, edge=0.003)
        s.add(curve([(1.12, 0.16 * y, 0.48), (1.24, 0.27 * y, 0.52), (1.26, 0.29 * y, 0.7)], (0.055, 0.045, 0.01), 8), '#fff4de', 0.01, edge=0.005)
        s.add(ell((0.72, 0.29 * y, 1.08), (0.07, 0.13, 0.17), rot(-28 * y, 10, 0)), f, 0.04)
        s.cut(ell((0.79, 0.3 * y, 1.08), (0.05, 0.08, 0.11), rot(-28 * y, 10, 0)), 0.02, '#d89080')
        s.add(ell((1.04, 0.2 * y, 0.86), (0.075, 0.09, 0.1)), '#fffdf4', 0.006, edge=0.004)
        s.add(ell((1.1, 0.205 * y, 0.85), (0.035, 0.05, 0.058)), '#1a0c08', 0.003, edge=0.003)
        s.add(cone((1.1, 0.06 * y, 0.92), (1.0, 0.31 * y, 1.02), 0.05, 0.03), '#33201a', 0.01, edge=0.004)
        s.add(ell((-0.45, 0.24 * y, 0.45), (0.25, 0.2, 0.26)), f, 0.08)
        s.add(ell((0.45, 0.24 * y, 0.45), (0.22, 0.19, 0.26)), f, 0.08)
    for k in range(9):
        x = 0.78 - k * 0.155
        z = 1.2 - 0.055 * abs(k - 2.5)
        s.add(cone((x, 0, z - 0.1), (x - 0.16, 0, z + 0.17), 0.1, 0.012), '#3e2a24', 0.05)
    s.add(curve([(-0.85, 0, 0.85), (-1.02, 0, 0.95), (-1.05, 0.08, 0.8), (-1.0, 0.1, 0.72)], (0.045, 0.035, 0.03, 0.05), 10), f, 0.03)
    s.relief = lambda P: noise3(P * np.array((0.35, 1, 1)), 26, 4) * 0.008
    s.paint.append(lambda P, N, C: C * (1 + 0.16 * noise3(P * np.array((0.35, 1, 1)), 26, 4) + 0.15 * (P[:, 2] - 0.7))[:, None])
    return s


def boar_leg():
    """Hangs from the hip at the origin."""
    s = Sculpt().add(cone((0, 0, 0.02), (0.02, 0, -0.26), 0.16, 0.105), '#6a4838', 0)
    s.add(cone((0.03, 0, -0.32), (0.06, 0, -0.38), 0.11, 0.1), '#33221c', 0.02)
    return s


def sign():
    s = Sculpt()
    s.add(curve([(0, 0.03, -0.3), (0.01, 0.03, 0.4), (0, 0.03, 1.62)], (0.06, 0.055, 0.045), 10), '#8a5c32', 0.01)
    for k, z in enumerate((0.96, 1.2, 1.44)):
        s.add(box((0.012 * (-1) ** k, -0.04, z), (0.46 - 0.02 * (k == 1), 0.035, 0.112), 0.025, rot(0, 1.5 * (-1) ** k, 0)), ['#d8a868', '#cf9c5a', '#deb074'][k], 0.004)
    for z in (0.96, 1.44):
        for x in (0.05, -0.05):
            s.add(ell((x, -0.08, z), (0.02, 0.016, 0.02)), '#5a5a62', 0.002, edge=0.003)
    s.add(ell((0, 0, 1.62), (0.09, 0.08, 0.05)), '#8a5a2e', 0.01)
    return woody(s, 0, '#d4a262', '#7a4c24', 5, 0.006, 1.0, 0.4)


def dandelion_stem():
    s = Sculpt().add(curve([(0, 0, -0.1), (0.03, 0, 0.5), (0, 0, 1.0)], (0.035, 0.028, 0.03), 14), '#7ab04a', 0)
    s.add(ell((0, 0, 1.0), (0.07, 0.07, 0.05)), '#5a8a34', 0.02)
    for a in range(5):
        s.add(leaf((0, 0, 0.01), rot(0, -28, a * 72 + 20), 0.46, 0.1, 0.5, 0.02), '#5fa63a', 0.02)
    return s


def flagpole():
    s = Sculpt().add(cone((0, 0, 0), (0, 0, 1.75), 0.05, 0.035), '#a8743e', 0)
    s.add(ell((0, 0, 1.8), (0.075, 0.075, 0.09)), '#c9823a', 0.01)
    s.add(ell((0, 0, 1.84), (0.085, 0.085, 0.05)), '#7a4a22', 0.004, edge=0.004)
    return woody(s, 2, '#a8743e', '#5e3818', 3, 0.004)


def lantern():
    s = Sculpt().add(ell((0, 0, 0), (0.15, 0.15, 0.18)), '#ffd98a', 0)
    for z in (0.17, -0.17):
        s.add(ell((0, 0, z), (0.11, 0.11, 0.045)), '#5a3a20', 0.004, edge=0.005)
    for k in range(5):
        a = k * 2 * math.pi / 5
        s.add(curve([(0.09 * math.cos(a), 0.09 * math.sin(a), 0.17), (0.165 * math.cos(a), 0.165 * math.sin(a), 0), (0.09 * math.cos(a), 0.09 * math.sin(a), -0.17)], (0.016,) * 3, 8), '#5a3a20', 0.003, edge=0.005)
    s.add(torus((0, 0, 0.24), 0.045, 0.014, rot(90, 0, 0)), '#5a3a20', 0.004)
    return s


BLOCKS = dict(wood_long=(wood_long, 700), wood_box=(wood_box, 620), stone_long=(stone_long, 420), stone_box=(stone_box, 420), stone_ball=(stone_ball, 420),
              leaf_long=(lambda: leafy((0.95, 0.42, 0.18), 34, 2, L=0.36), 1100), leaf_box=(lambda: leafy((0.36, 0.38, 0.36), 26, 5), 1000), leaf_ball=(lambda: leafy((0.32, 0, 0), 22, 8, True, 0.3), 900),
              hive_box=(hive_box, 900), mush_box=(lambda: mushroom(), 800), crate_box=(basket, 1100), log_long=(log_long, 620), log_ball=(log_ball, 420))
PROPS = dict(bumper=(lambda: mushroom('#e0402f', 0.86, 1.95, sit=0.0), 900), pad=(lambda: mushroom('#ff5a78', 0.84, 0.82, sit=0.0), 900), stump=(stump, 700),
             drop_box=(drop_box, 800), drop_chute=(parachute, 1000), boar_body=(boar_body, 2600), boar_leg=(boar_leg, 160), sign=(sign, 420),
             dandelion=(dandelion_stem, 500), flagpole=(flagpole, 160), lantern=(lantern, 420))

if __name__ == '__main__':
    which = [a for a in sys.argv[1:] if not a.startswith('-')] or ['blocks', 'props']
    for w in which:
        reset()
        k = Kit(w)
        for n, (f, b) in (BLOCKS if w == 'blocks' else PROPS).items():
            big = n in ('drop_chute', 'boar_body', 'bumper', 'pad')
            k.add(n, f(), b, 0.022 if big else 0.0135, 0.5 if big and n != 'boar_body' else 0.85 if big else 1.0)
        obs = k.make(1024 if w == 'props' else 1536, ao=0.75)
        export(os.path.join(RAW, w + '.glb'), obs)
        if '--look' in sys.argv:
            sheet(obs, os.path.join(TMP, w + '.png'), 5, 280)
