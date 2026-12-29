"""Trees, home trees, bushes, ground plants, rocks, distant islands. python nature.py [trees|decor|isles] [--look]"""
import sys
from kit import *
from blocks import barky, leaf, mushroom, stony

RNG = np.random.default_rng(12)


# ---------------------------------------------------------------- crowns: leaf cards over a soft core
def crown_mesh(name, blobs, n, size, core=0.8, tiers=False, squash=1.0, seed=1, core_res=0.16, core_tris=260):
    """blobs: [(centre, radius)]. Cards stand on the blobs' joined surface and are lit like it, so the
    crown reads as one soft mass. Vertex colour: r = shade, g = sway phase, b = tone (light / dark leaf)."""
    rng = np.random.default_rng(seed)
    s = Sculpt()
    for c, r in blobs:
        s.add(ell(c, r), '#ffffff', 0.35 * (np.min(r) if hasattr(r, '__len__') else r))
    lo, hi = s.bounds(0.1)
    pts = []
    vol = [np.prod(np.broadcast_to(r, 3)) ** (2 / 3) for _, r in blobs]
    vol = np.array(vol) / sum(vol)
    tries = 0
    while len(pts) < n and tries < 60:
        tries += 1
        m = n * 4
        pick = rng.choice(len(blobs), m, p=vol)
        d = rng.normal(size=(m, 3))
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        P = np.array([blobs[i][0] for i in pick]) + d * np.array([np.broadcast_to(blobs[i][1], 3) for i in pick])
        P = P[s.dist(P) > -0.06 * size]
        for p in P:  # keep them evenly apart
            if len(pts) < n and all(np.sum((p - q) ** 2) > (size * 0.42) ** 2 for q in pts):
                pts.append(p)
    pts = np.array(pts)
    N = s.normals(pts, 0.05)
    zlo, zhi = pts[:, 2].min(), pts[:, 2].max()
    V, F, UV, NR, CO = [], [], [], [], []
    for p, nn in zip(pts, N):
        a = nn + rng.normal(size=3) * 0.42
        a /= np.linalg.norm(a)
        t = np.cross(a, (0, 0, 1) if not tiers else nn + (0.01, 0, 0))
        t /= max(1e-6, np.linalg.norm(t))
        b = np.cross(a, t)
        if tiers:  # needles hang outward and down
            out = np.array((nn[0], nn[1], -0.35))
            out /= max(1e-6, np.linalg.norm(out))
            b = -out
            t = np.cross((0, 0, 1), out)
            t /= max(1e-6, np.linalg.norm(t))
        else:
            r = rng.uniform(0, 6.28)
            t, b = t * math.cos(r) + b * math.sin(r), b * math.cos(r) - t * math.sin(r)
        q = size * rng.uniform(0.8, 1.2) / 2
        i = len(V)
        base = p - nn * q * 0.15
        h = (p[2] - zlo) / (zhi - zlo + 1e-6)
        shade = 0.62 + 0.38 * h
        ph, tone = rng.uniform(), np.clip(0.5 * h + rng.uniform(-0.15, 0.6), 0, 1)
        for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            V.append(base + t * q * u + b * q * v)
            UV.append(((u + 1) / 2, (1 - v) / 2 if tiers else (v + 1) / 2))
            nv = nn * 1.0 + (t * u + b * v) * 0.25
            NR.append(nv / np.linalg.norm(nv))
            CO.append((shade, ph, tone, 1))
        F.append((i, i + 1, i + 2, i + 3))
    # the core, painted from the middle of the leaf picture (solid there)
    c = Sculpt()
    for ce, r in blobs:
        c.add(ell(ce, np.array(np.broadcast_to(r, 3)) * core), '#ffffff', 0.3 * np.min(r))
    v, f = c.mesh(core_res)
    ob = reduce_to(mesh_object('core', v, f), core_tris, 'corelo')
    cn = c.normals(np.array([q.co for q in ob.data.vertices]), 0.05)
    k = len(V)
    for q, nn in zip(ob.data.vertices, cn):
        V.append(np.array(q.co))
        UV.append((0.5, 0.5))
        NR.append(nn)
        h = (q.co.z - zlo) / (zhi - zlo + 1e-6)
        CO.append((0.4 + 0.2 * h, 0.5, 0.0, 1))
    for p in ob.data.polygons:
        F.append(tuple(k + i for i in p.vertices))
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(x) for x in V], [], F)
    uv = me.uv_layers.new(name='UVMap')
    li = np.array([l.vertex_index for l in me.loops])
    uv.data.foreach_set('uv', np.array(UV, np.float32)[li].ravel())
    a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', np.array(CO, np.float32).ravel())
    me.color_attributes.active_color = a
    me.shade_smooth()
    me.normals_split_custom_set_from_vertices([tuple(x) for x in NR])
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    m = bpy.data.materials.get('leaves') or vcol_material('leaves')
    me.materials.append(m)
    for x in ('core', 'corelo'):
        bpy.data.objects.remove(bpy.data.objects[x])
    print(name, len(pts), 'cards', tris(o), 'tris')
    return o


def pine_mesh(name, tiers, tip, budget, res, lobes=9, seed=3):
    """A pine as a toy-maker would cut it: thick skirts of rounded, drooping lobes, one above the other.
    tiers: [(height of the hem, how wide, how tall)]. All solid, so its outline is as smooth as a captain's."""
    rng = np.random.default_rng(seed)
    s, owner = Sculpt(), []
    for k, (z, r, h) in enumerate(tiers):
        n = max(6, round(lobes - k * 0.5))
        s.add(cone((0, 0, z + h * 0.18), (0, 0, z + h), r * 0.5, r * 0.16), '#ffffff', 0.1 * r)
        for i in range(n):
            a = 2 * math.pi * (i + 0.5 * (k % 2) + rng.uniform(-0.1, 0.1)) / n
            q, d = r * rng.uniform(0.9, 1.06), np.array((math.cos(a), math.sin(a), 0))
            fat = 2.1 * r / n
            s.add(cone(tuple(d * q * 0.2 + (0, 0, z + h * 0.62)), tuple(d * (q - fat * 0.7) + (0, 0, z + rng.uniform(-0.05, 0.05) * h)), fat * 0.8, fat * 0.66), "#ffffff", 0.085 * r)
            owner.append((d * q * 0.7 + (0, 0, z + h * 0.2), rng.uniform(0, 1), k))
    s.add(cone((0, 0, tip[0]), (0, 0, tip[1]), tip[2], tip[2] * 0.35), '#ffffff', 0.12)
    v, f = s.mesh(res)
    ob = reduce_to(mesh_object(name + 'hi', v, f), budget, name)
    P = np.array([q.co for q in ob.data.vertices])
    N = s.normals(P, res * 0.6)
    C, T = np.array([o[0] for o in owner]), np.array([o[1] for o in owner])
    near = np.argmin(((P[:, None] - C[None]) ** 2).sum(2), 1)
    zlo, zhi = P[:, 2].min(), P[:, 2].max()
    up, h = np.clip(N[:, 2] * 0.5 + 0.5, 0, 1), (P[:, 2] - zlo) / (zhi - zlo)
    out = np.hypot(P[:, 0], P[:, 1])
    rim = np.clip(out / (np.interp(P[:, 2], [t[0] for t in tiers], [t[1] for t in tiers]) + 1e-6), 0, 1)
    shade = np.clip(0.2 + 0.66 * up ** 1.3 + 0.2 * h + 0.12 * rim, 0, 1)
    tone = np.clip(0.14 + 0.28 * h + 0.24 * T[near] + 0.62 * rim * up, 0, 1)
    me = ob.data
    uv = me.uv_layers.new(name='UVMap')
    uv.data.foreach_set('uv', np.full(len(me.loops) * 2, 0.5, np.float32))
    a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', np.stack([shade, h * 0.6, tone, np.ones(len(P))], 1).astype(np.float32).ravel())
    me.color_attributes.active_color = a
    me.shade_smooth()
    me.normals_split_custom_set_from_vertices([tuple(x) for x in N])
    me.materials.clear()
    me.materials.append(bpy.data.materials.get('leaves') or vcol_material('leaves'))
    if bpy.data.objects.get(name + 'hi'):
        bpy.data.objects.remove(bpy.data.objects[name + 'hi'])
    print(name, len(P), 'points', tris(ob), 'tris')
    return ob


def crowns():
    R = 2.15  # a tree's crown, centred on the origin
    out = []
    round_ = [((0, 0, 0.25), (1.5, 1.4, 1.35)), ((-1.05, 0.1, -0.15), 1.05), ((1.05, -0.15, -0.1), 1.08), ((0.45, 0.75, 0.0), 1.05), ((-0.4, -0.8, 0.05), 1.05), ((0.5, -0.2, 0.95), 1.0), ((-0.55, 0.25, 0.85), 0.95)]
    out.append(crown_mesh('crown_round', round_, 150, 0.95, seed=1))
    tall = [((0, 0, -0.4), (1.45, 1.35, 1.0)), ((0.1, 0, 0.5), (1.2, 1.1, 1.1)), ((-0.1, 0, 1.4), (0.75, 0.7, 0.9)), ((-0.95, 0.3, -0.5), 0.8), ((0.95, -0.3, -0.45), 0.85)]
    out.append(crown_mesh('crown_tall', tall, 150, 0.92, seed=2))
    # pines: from the bottom skirt (z = 0) to the tip
    out.append(pine_mesh('crown_pine', [(0.15 + k * 0.74, 1.62 - k * 0.27, 1.25 - k * 0.09) for k in range(5)], (3.5, 4.3, 0.3), 1300, 0.065, seed=3))
    # the home trees
    home = [((0, 0, 0.6), (2.2, 2.0, 1.7)), ((-1.75, 0.1, -0.05), 1.55), ((1.75, -0.1, 0.05), 1.6), ((0.7, 1.1, 0.1), 1.45), ((-0.7, -1.15, 0.15), 1.45), ((0.85, -0.5, 1.45), 1.4), ((-0.9, 0.4, 1.4), 1.35)]
    out.append(crown_mesh('crown_home', home, 300, 1.2, seed=4, core_res=0.22, core_tris=380))
    out.append(pine_mesh('crown_homepine', [(0.15 + k * 1.08, 2.75 - k * 0.4, 1.9 - k * 0.12) for k in range(6)], (6.2, 7.4, 0.42), 2300, 0.1, lobes=10, seed=5))
    out.append(crown_mesh('bush', [((0, 0, 0.28), (0.5, 0.42, 0.42)), ((-0.42, 0.05, 0.2), 0.34), ((0.42, -0.05, 0.22), 0.36)], 34, 0.52, seed=6, core_res=0.07, core_tris=70))
    return out


# ---------------------------------------------------------------- trunks
def flare(P, r0, r1, h, seed=0):
    """Radius of a trunk at height z: roots spreading at the foot."""
    z = P[:, 2]
    a = np.arctan2(P[:, 1], P[:, 0])
    t = np.clip(z / h, 0, 1)
    return r0 + (r1 - r0) * t + (0.5 + 0.35 * np.sin(a * 5 + seed)) * r0 * np.exp(-np.maximum(z + 0.15, 0) * 2.2 / max(r0, 0.4))


def trunk(h=4.6, r0=0.34, r1=0.2, limbs=True, seed=0):
    s = Sculpt()

    def body(P):
        c = np.stack([0.08 * np.sin(P[:, 2] * 1.1 + seed), 0.06 * np.cos(P[:, 2] * 0.9)], 1)
        return np.maximum(np.hypot(P[:, 0] - c[:, 0], P[:, 1] - c[:, 1]) - flare(P, r0, r1, h, seed), np.maximum(P[:, 2] - h, -0.5 - P[:, 2])) * 0.8
    body.box = (np.array((-1, -1, -0.5)), np.array((1, 1, h)))
    s.add(body, '#7e5632', 0)
    if limbs:
        for a, z, L in ((20, 0.62, 1.3), (150, 0.7, 1.25), (265, 0.78, 1.0), (85, 0.85, 0.9)):
            d = np.array((math.cos(math.radians(a)), math.sin(math.radians(a)), 0))
            p = np.array((0.08 * math.sin(z * h * 1.1 + seed), 0.06 * math.cos(z * h * 0.9), z * h))
            s.add(curve([p, p + d * L * 0.5 + (0, 0, L * 0.35), p + d * L + (0, 0, L * 0.95)], (r1 * 0.75, r1 * 0.55, 0.05), 10), '#7e5632', 0.1)
        # an owl's hole
        s.cut(ell((0.06, -r0 * 1.02, h * 0.42), (0.12, 0.16, 0.17)), 0.05, '#2a170a')
    return barky(s, 2, seed, moss=0.3)


def branch():
    """Reaches along +X from the trunk (the beehive hangs from its tip at 1.5)."""
    s = Sculpt().add(curve([(0, 0, -0.25), (0.7, 0, 0.0), (1.55, 0, 0.0)], (0.12, 0.09, 0.055), 12), '#7e5632', 0)
    s.add(curve([(0.9, 0, 0.0), (1.15, 0.05, 0.2), (1.35, 0.05, 0.42)], (0.05, 0.04, 0.02), 8), '#7e5632', 0.04)
    for (x, y, z, a) in ((1.36, 0.05, 0.42, 40), (1.3, 0.04, 0.36, 150), (1.56, 0, 0.0, 20)):
        s.add(leaf((x, y, z), rot(0, -30, a), 0.3, 0.12, 0.2, 0.02), '#6cbf3a', 0.006, edge=0.006)
    return barky(s, 0, 6)


def home_trunk(pine):
    h = 6.4 if not pine else 7.6
    r0, r1 = (1.12, 0.78) if not pine else (0.98, 0.42)
    s = Sculpt()

    def body(P):
        a = np.arctan2(P[:, 1], P[:, 0])
        r = flare(P, r0, r1, h, 1.2) + 0.05 * np.sin(a * 7 + P[:, 2] * 0.5)
        return np.maximum(np.hypot(P[:, 0], P[:, 1]) - r, np.maximum(P[:, 2] - h, -0.8 - P[:, 2])) * 0.8
    body.box = (np.array((-2.3, -2.3, -0.8)), np.array((2.3, 2.3, h)))
    s.add(body, '#80583a', 0)
    if not pine:
        for a, z, L in ((10, 0.72, 2.3), (170, 0.68, 2.3), (275, 0.84, 1.6), (80, 0.8, 1.7)):
            d = np.array((math.cos(math.radians(a)), math.sin(math.radians(a)), 0))
            s.add(curve([d * 0.2 + (0, 0, z * h), d * L * 0.5 + (0, 0, z * h + 0.7), d * L + (0, 0, z * h + 1.9)], (0.42, 0.3, 0.1), 12), '#80583a', 0.25)
    barky(s, 2, 3 + pine, col='#80583a' if not pine else '#7a5444', moss=0.55)
    # things built onto it face the camera (-Y), turned a little toward the lane (+X)
    F = rot(0, 0, 22)
    R = lambda x, z, out=0.0: F @ np.array((x, -(r0 * 0.98 + (r1 - r0) * z / h + 0.05 + out), z))
    # a round-topped door with a frame, iron straps, a brass knob and a step
    def arch(w, hh, t, y):
        def f(P):
            q = P @ F
            x, z = q[:, 0], q[:, 2]
            yy = q[:, 1] + (r0 + y)
            top = hh - w
            d2 = np.where(z > top, np.hypot(x, z - top) - w, np.abs(x) - w)
            d2 = np.maximum(d2, -z - 0.05)
            return np.hypot(np.maximum(d2 + 0.03, 0), np.maximum(np.abs(yy) - t + 0.03, 0)) - 0.03
        f.box = (np.array((-1.6, -1.9, 0)), np.array((1.6, 0, hh)))
        return f
    s.add(arch(0.58, 1.62, 0.42, -0.02), '#5a3a22', 0.02, edge=0.008)
    s.add(arch(0.46, 1.48, 0.42, 0.07), '#c8915a', 0.004, edge=0.006)
    for z in (0.38, 1.02):
        s.add(box(F @ np.array((-0.08, -(r0 + 0.49), z)), (0.36, 0.02, 0.04), 0.012, F), '#56565e', 0.004, edge=0.004)
    s.add(ell(F @ np.array((0.32, -(r0 + 0.52), 0.72)), 0.055), '#f0c24a', 0.004, edge=0.004)
    s.add(box(F @ np.array((0, -(r0 + 0.6), -0.02)), (0.75, 0.3, 0.09), 0.05, F), '#a8a49a', 0.03)
    # a glowing round window with a cross frame, a little roof, a flower box
    wz = 3.35
    c = R(-0.15, wz, 0.05)
    M = F @ rot(90, 0, 0)
    s.add(torus(c, 0.42, 0.085, M), '#8a5a30', 0.02, edge=0.008)
    s.add(ell(c, (0.4, 0.4, 0.09), M), '#ffd76a', 0.004, edge=0.006)
    s.add(box(c + F @ np.array((0, -0.07, 0)), (0.4, 0.03, 0.03), 0.012, F), '#8a5a30', 0.004, edge=0.005)
    s.add(box(c + F @ np.array((0, -0.07, 0)), (0.03, 0.03, 0.4), 0.012, F), '#8a5a30', 0.004, edge=0.005)
    s.add(box(c + F @ np.array((0, -0.18, -0.58)), (0.44, 0.16, 0.1), 0.03, F), '#a8703c', 0.01, edge=0.008)
    for k in range(6):
        q = c + F @ np.array((-0.36 + k * 0.145, -0.2 + 0.04 * (k % 2), -0.42 + 0.05 * (k % 3)))
        s.add(ell(q, 0.095), ['#ff7aa8', '#ffd24d', '#6cbf3a'][k % 3], 0.01, edge=0.008)
    for e in (1, -1):
        s.add(box(c + F @ np.array((0.3 * e, -0.12, 0.62)), (0.42, 0.28, 0.05), 0.03, F @ rot(0, 34 * e, 0)), '#c8502f' if not pine else '#3f78b0', 0.01, edge=0.008)
    # shelf mushrooms up the side
    for a, z, w in ((-150, 1.9, 0.34), (-162, 2.35, 0.26), (-20, 4.6, 0.3), (-8, 4.95, 0.22)):
        d = np.array((math.cos(math.radians(a)), math.sin(math.radians(a)), 0))
        rr = r0 + (r1 - r0) * z / h
        s.add(ell(d * rr + (0, 0, z), (w, w, w * 0.32)), '#e8a24a', 0.03, edge=0.01)
    s.paint.append(lambda P, N, C: np.where((np.abs(np.sin((P @ F)[:, 0] * 21)) < 0.13)[:, None] & (np.linalg.norm(C - hexc('#c8915a'), axis=1) < 0.05)[:, None], C * 0.5, C))
    return s


def ladder():
    s = Sculpt()
    for x in (-0.26, 0.26):
        s.add(cone((x, 0, 0), (x, 0.0, 3.3), 0.05, 0.045), '#b8834a', 0.01)
    for k in range(9):
        s.add(cone((-0.32, -0.03, 0.25 + k * 0.36), (0.32, -0.03, 0.27 + k * 0.36), 0.04, 0.04), '#c8945a', 0.012)
    return woody(s, 2, '#b8834a', '#6a4020', 4, 0.004)


# ---------------------------------------------------------------- little things on the ground
def flower(petals=6, r=0.12, h=0.42, tulip=False):
    """White petals: the game tints them."""
    s = Sculpt().add(curve([(0, 0, -0.06), (0.02, 0, h * 0.5), (0, 0, h)], (0.018, 0.015, 0.016), 8), '#5fae3a', 0, edge=0.006)
    if tulip:
        for k in range(5):
            a = k * 72
            R = rot(0, -78, a)
            s.add(ell((0.05 * math.cos(math.radians(a)), 0.05 * math.sin(math.radians(a)), h + 0.09), (0.11, 0.055, 0.022), R), '#ffffff', 0.006, edge=0.006)
        s.add(ell((0, 0, h + 0.05), (0.05, 0.05, 0.08)), '#ffe9a0', 0.004, edge=0.006)
    else:
        for k in range(petals):
            a = k * 360 / petals
            s.add(ell((r * math.cos(math.radians(a)), r * math.sin(math.radians(a)), h + 0.03), (r * 0.72, r * 0.46, 0.022), rot(0, -16, a)), '#ffffff', 0.008, edge=0.006)
        s.add(ell((0, 0, h + 0.045), (r * 0.5, r * 0.5, 0.04)), '#ffcf3a', 0.004, edge=0.005)
    for a in (30, 200):
        s.add(leaf((0, 0, 0.02), rot(0, -48, a), 0.24, 0.05, 0.3, 0.016), '#5fae3a', 0.01, edge=0.006)
    return s


def sunflower():
    h = 1.25
    s = Sculpt().add(curve([(0, 0, -0.1), (0.05, 0, h * 0.5), (0, 0, h)], (0.045, 0.036, 0.034), 10), '#5a9e34', 0, edge=0.01)
    F = rot(62, 0, 0)
    c = np.array((0, -0.05, h + 0.06))
    for k in range(14):
        a = math.radians(k * 360 / 14)
        s.add(ell(c + F @ np.array((0.26 * math.cos(a), 0.26 * math.sin(a), 0.01 * (k % 2))), (0.14, 0.055, 0.02), F @ rot(0, -10, math.degrees(a))), '#ffc928' if k % 2 else '#ffb51a', 0.006, edge=0.006)
    s.add(ell(c, (0.18, 0.18, 0.055), F), '#6a3f1c', 0.006, edge=0.006)
    s.relief = lambda P: np.where(np.linalg.norm(P - c, axis=1) < 0.17, 0.006 * np.sin((P @ F)[:, 0] * 90) * np.sin((P @ F)[:, 1] * 90), 0)
    for a, z in ((10, 0.3), (190, 0.5), (100, 0.62), (290, 0.4)):
        s.add(leaf((0.02, 0, z), rot(0, -26, a), 0.4, 0.13, 0.5, 0.018), '#5a9e34', 0.012, edge=0.008)
    return s


def leaf_litter():
    """Four fallen leaves lying about. White: tinted."""
    s = Sculpt()
    for x, y, a, L in ((0, 0, 20, 0.3), (0.26, 0.2, 140, 0.26), (-0.28, 0.12, 250, 0.28), (0.1, -0.28, 320, 0.24)):
        s.add(leaf((x, y, 0.03), rot(6, -4, a), L, L * 0.4, 0.12, 0.014), ['#ffffff', '#f0f0f0', '#e0e0e0'][int(a) % 3], 0.002, edge=0.006)
    return s


def pebbles(seed):
    s = Sculpt()
    rng = np.random.default_rng(seed)
    for k in range(3):
        r = rng.uniform(0.09, 0.2)
        a = k * 2.2 + rng.uniform()
        s.add(ell((0.2 * k * math.cos(a), 0.2 * k * math.sin(a), r * 0.35), (r, r * 0.85, r * 0.62), rot(0, 0, rng.uniform(0, 180))), ['#ffffff', '#e2e2e2', '#d0d0d0'][k], 0.004)
    s.paint.append(lambda P, N, C: C * (0.92 + 0.16 * fbm(P, 9, seed))[:, None])
    s.relief = lambda P: 0.01 * fbm(P, 7, seed)
    return s


def rock(seed, r=(0.5, 0.42, 0.4)):
    """Rough boulders for the cliffs and tops, near white: tinted to the map's stone."""
    s = Sculpt()
    rng = np.random.default_rng(seed)
    s.add(ell((0, 0, 0), r), '#f4f4f4', 0)
    for k in range(9):  # chipped flat faces
        d = rng.normal(size=3)
        d /= np.linalg.norm(d)
        c = d * np.array(r)
        off = (c @ d) * rng.uniform(0.76, 0.92)
        f = lambda P, d=d, off=off: off - P @ d
        s.cut(f, 0.035)
    s.relief = lambda P: 0.018 * fbm(P, 5, seed)
    s.paint.append(lambda P, N, C: C * (0.88 + 0.2 * fbm(P, 5, seed) + 0.12 * N[:, 2])[:, None])
    return s


def tooth(seed, blunt=False):
    """A rock spike hanging from the underside (origin at the top)."""
    s = Sculpt()
    s.add(curve([(0, 0, 0.2), (0.03, 0, -0.2), (0.07, 0.02, -0.62), (0.03, 0, -1.0)], (0.34, 0.26, 0.15, 0.09 if blunt else 0.02), 12), '#f0f0f0', 0)
    s.add(curve([(0.24, 0.1, 0.15), (0.26, 0.1, -0.2), (0.27, 0.12, -0.5)], (0.18, 0.12, 0.05 if blunt else 0.015), 8), '#e2e2e2', 0.05)
    s.relief = lambda P: 0.022 * fbm(P * np.array((1, 1, 0.6)), 6, seed) + 0.01 * np.sin(P[:, 2] * 30 + noise3(P, 4) * 3)
    s.paint.append(lambda P, N, C: C * (0.86 + 0.2 * fbm(P, 5, seed) + 0.1 * np.sin(P[:, 2] * 30 + noise3(P, 4) * 3))[:, None])
    return s


def icicle():
    s = Sculpt()
    for x, y, L, r in ((0, 0, 0.95, 0.085), (0.17, 0.05, 0.55, 0.06), (-0.15, 0.03, 0.7, 0.066), (0.08, -0.12, 0.4, 0.05)):
        s.add(cone((x, y, 0.08), (x + 0.01, y, -L), r, 0.004), '#d8f0ff', 0.04)
    s.relief = lambda P: 0.008 * np.sin(P[:, 2] * 34)
    s.paint.append(lambda P, N, C: C * (0.8 + 0.3 * np.clip(-P[:, 2], 0, 1))[:, None])
    return s


def roots(seed):
    s = Sculpt()
    rng = np.random.default_rng(seed)
    for k in range(3):
        x = (k - 1) * 0.12
        pts = [(x, 0, 0.12)]
        for j in range(4):
            pts.append((pts[-1][0] + rng.uniform(-0.14, 0.14), rng.uniform(-0.1, 0.1), pts[-1][2] - (0.38 if k == 1 else 0.24)))
        s.add(curve(pts, (0.05, 0.045, 0.034, 0.024, 0.01), 14), '#6a4526', 0.03)
    return woody(s, 2, '#6a4526', '#3a2212', seed, 0.004)


def vine(seed):
    s = Sculpt()
    pts = [(0, 0, 0.12), (0.06, 0, -0.3), (-0.05, 0.02, -0.75), (0.04, 0, -1.2), (0.0, 0, -1.5)]
    c = curve(pts, (0.022, 0.02, 0.018, 0.015, 0.01), 18)
    s.add(c, '#4f8f30', 0, edge=0.006)
    for i in range(2, 17):
        a = i * 137.5 + seed
        s.add(leaf(c.pts[i], rot(0, 38, a), 0.2 - i * 0.004, 0.075, 0.2, 0.014), '#62b03c' if i % 2 else '#7cc850', 0.004, edge=0.006)
    return s


def moss():
    s = Sculpt()
    for x, L in ((-0.28, 0.2), (-0.1, 0.42), (0.1, 0.3), (0.28, 0.18), (0.0, 0.2)):
        s.add(cone((x, 0, 0.05), (x * 1.05, 0, -L), 0.13, 0.03), '#ffffff', 0.06)
    s.relief = lambda P: 0.02 * noise3(P * np.array((1, 1, 0.3)), 16, 2)
    s.paint.append(lambda P, N, C: C * (0.85 + 0.25 * noise3(P * np.array((1, 1, 0.3)), 16, 2))[:, None])
    return s


def glowshroom():
    s = mushroom('#eafcff', 0.17, 0.4, '#d8e8f0', sit=0.0)
    f = mushroom('#eafcff', 0.1, 0.24, '#d8e8f0', sit=0.0)
    for fn, c, k, t, e in f.items:
        g = lambda P, fn=fn: fn(P - np.array((0.2, 0.05, 0)))
        g.box = (fn.box[0] + np.array((0.2, 0.05, 0)), fn.box[1] + np.array((0.2, 0.05, 0)))
        s.add(g, c, k, t, e)
    return s


def snow_cap():
    s = Sculpt().add(ell((0, 0, 0), (0.6, 0.45, 0.16)), '#ffffff', 0)
    s.add(ell((0.35, 0.1, 0.02), (0.35, 0.3, 0.14)), '#ffffff', 0.1)
    s.paint.append(lambda P, N, C: C * (0.9 + 0.1 * N[:, 2])[:, None] * np.array((0.94, 0.97, 1.0)))
    return s


# ---------------------------------------------------------------- islands far away
def isle(seed, part):
    rng = np.random.default_rng(seed)
    w = 6.0
    blobs = [(rng.uniform(-3.2, 3.2), rng.uniform(-1.6, 1.6), rng.uniform(1.6, 3.0)) for _ in range(6)]
    top = lambda P: 0.5 * fbm(np.stack([P[:, 0], P[:, 1], 0 * P[:, 0]], 1), 0.22, seed)

    def plan(P):
        d = np.min([np.hypot((P[:, 0] - x), (P[:, 1] - y) * 1.3) - r for x, y, r in blobs], 0)
        return d + 0.5 * noise3(np.stack([P[:, 0], P[:, 1], 0 * P[:, 0]], 1), 0.8, seed)
    s = Sculpt()
    if part == 'rock':
        def f(P):
            z = P[:, 2]
            taper = np.clip(-z, 0, 9) * 0.42
            return np.maximum(plan(P) + taper + 0.5 * noise3(P, 0.9, seed), z - top(P)) * 0.6
        f.box = (np.array((-7, -5, -8.5)), np.array((7, 5, 1)))
        s.add(f, '#ffffff', 0)
        s.relief = lambda P: 0.16 * fbm(P * np.array((1, 1, 0.5)), 1.4, seed)
        s.paint.append(lambda P, N, C: C * (0.78 + 0.25 * fbm(P * np.array((1, 1, 0.35)), 1.1, seed) + 0.12 * np.sin(P[:, 2] * 4 + noise3(P, 0.7) * 3) - 0.03 * np.clip(-P[:, 2], 0, 8))[:, None])
    else:
        def f(P):
            z = P[:, 2] - top(P)
            drip = 0.35 + 0.3 * noise3(P * np.array((1, 1, 0.1)), 2.2, seed)
            return np.maximum(plan(P) - 0.16, np.maximum(z - 0.16, -z - drip * np.clip(1 + plan(P) * 2.0, 0.1, 1))) * 0.6
        f.box = (np.array((-7, -5, -1.4)), np.array((7, 5, 1.2)))
        s.add(f, '#ffffff', 0)
        for k in range(9):
            x, y, r = blobs[k % 6]
            q = np.array((x + rng.uniform(-1, 1), y + rng.uniform(-0.8, 0.8), 0.25))
            q[2] += top(q[None])[0]
            if k < 6:
                R = rng.uniform(0.5, 0.95)
                s.add(ell(q + (0, 0, R * 1.5), (R, R, R * 1.05)), '#d8d8d8', 0.05)
                s.add(ell(q + (R * 0.6, 0.1, R * 1.1), R * 0.7), '#e8e8e8', 0.1)
                s.add(cone(q, q + (0, 0, R), 0.12, 0.1), '#9a8878', 0.05)
            else:
                s.add(ell(q, 0.35), '#d0d0d0', 0.05)
        s.relief = lambda P: 0.06 * fbm(P, 2.6, seed)
        s.paint.append(lambda P, N, C: C * (0.8 + 0.18 * fbm(P, 2.4, seed) + 0.16 * N[:, 2])[:, None])
    return s


DECOR = dict(flower=(lambda: flower(), 260, 1), flower2=(lambda: flower(tulip=True), 200, 1), sunflower=(sunflower, 330, 0.7), litter=(leaf_litter, 72, 0.8),
             shroom=(lambda: mushroom('#ffffff', 0.17, 0.36, sit=0.0), 200, 1), glowshroom=(glowshroom, 200, 1), pebbles=(lambda: pebbles(3), 72, 0.8),
             rock1=(lambda: rock(1), 110, 0.7), rock2=(lambda: rock(5, (0.6, 0.4, 0.3)), 110, 0.7), rock3=(lambda: rock(9, (0.4, 0.42, 0.55)), 110, 0.7),
             tooth1=(lambda: tooth(2), 110, 0.6), tooth2=(lambda: tooth(4, True), 110, 0.6), icicle=(icicle, 96, 0.6), roots=(lambda: roots(2), 150, 0.6), vine=(lambda: vine(3), 260, 0.7),
             moss=(moss, 90, 0.7), snow=(snow_cap, 72, 0.6))

# pale things that the game tints share one picture, coloured plants another: small pieces of white and
# green side by side would bleed into each other when seen from afar
PALE = ('litter', 'pebbles', 'rock1', 'rock2', 'rock3', 'tooth1', 'tooth2', 'icicle', 'moss', 'snow')

if __name__ == '__main__':
    which = [a for a in sys.argv[1:] if not a.startswith('-')] or ['trees', 'plants', 'rocks', 'isles', 'crowns']
    for w in which:
        reset()
        look = dict(cols=5, cell=280)
        if w == 'crowns':
            obs = crowns()
        elif w == 'trees':
            k = Kit(w)
            k.add('trunk_round', trunk(), 620, 0.03, 0.9).add('trunk_pine', trunk(5.2, 0.32, 0.08, False, 2), 300, 0.03, 0.8).add('branch', branch(), 260, 0.018, 0.9)
            k.add('home_oak', home_trunk(False), 3000, 0.035, 0.62).add('home_pine', home_trunk(True), 3000, 0.035, 0.62).add('ladder', ladder(), 480, 0.018, 0.6)
            obs = k.make(1536, ao=0.8, ao_dist=0.8, extrude=0.04)
        elif w == 'isles':
            k = Kit(w)
            for i in range(2):
                k.add(f'isle{i}_rock', isle(3 + i * 4, 'rock'), 520, 0.13, 0.5).add(f'isle{i}_top', isle(3 + i * 4, 'top'), 1100, 0.085, 0.7)
            obs = k.make(1024, ao=0.8, ao_dist=2.5, extrude=0.12, normal=False)
        else:
            k = Kit(w)
            for n, (f, b, d) in DECOR.items():
                if (n in PALE) != (w == 'rocks'):
                    continue
                k.add(n, f(), b, 0.008 if n in ('flower', 'flower2', 'clover', 'litter') else 0.011 if b < 200 else 0.011, d)
            obs = k.make(1024, ao=0.7, ao_dist=0.25, extrude=0.02, normal=False, margin=0.012 if w == 'plants' else 0.006)
        export(os.path.join(RAW, w + '.glb'), obs)
        if '--look' in sys.argv:
            sheet(obs, os.path.join(TMP, w + '.png'), 5, 280, eye=(0.7, -2.9, 0.9) if w in ('trees', 'crowns') else (1.6, -2.4, 1.0))
