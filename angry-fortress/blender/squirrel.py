"""The three squirrels: sculpt, face, skeleton, moves. python squirrel.py [who ...] [--look]"""
import sys
from kit import *

SPECIES = {
    # fur, dark fur, cream, inner ear, tail, tail dark, tail light, nose, mark
    'tori': dict(fur='#d0602c', furD='#a8441c', cream='#f7dcae', ear='#f4c69a', tail='#d0602c', tailD='#a8441c', tailL='#f5d6a4',
                 nose='#3a1a10', brow='#2a1206', paw='#b24e20', mark='mask', markCol='#5c2a14', girth=1.0, cheek=1.0, earL=1.0),
    'dart': dict(fur='#f0b23a', furD='#d08a1c', cream='#f9e6b8', ear='#eea27a', tail='#f0b23a', tailD='#5a3416', tailL='#f8e2b0',
                 nose='#4a2a14', brow='#3a200c', paw='#5a3416', mark='stripes', markCol='#5a3416', girth=0.9, cheek=0.92, earL=1.18),
    'bambo': dict(fur='#73829a', furD='#58657c', cream='#f5e8ce', ear='#eca383', tail='#5d6a80', tailD='#3a3f4c', tailL='#cdcbc6',
                  nose='#ec8a72', brow='#1c1d24', paw='#58657c', mark='blaze', markCol='#f5e8ce', girth=1.16, cheek=1.14, earL=0.88),
}
HEAD = np.array([0.05, 0, 1.02])
EYE = (0.405, 0.185, 1.075)  # left eye (y > 0); mirrored
TAIL = [(-0.2, 0, 0.2), (-0.52, 0, 0.2), (-0.84, 0, 0.46), (-0.95, 0, 0.92), (-0.86, 0, 1.36), (-0.6, 0, 1.6), (-0.4, 0, 1.5)]
TAIL_R = [0.09, 0.18, 0.29, 0.35, 0.33, 0.25, 0.1]


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def sculpt(who):
    S = SPECIES[who]
    g, ck = S['girth'], S['cheek']
    s = Sculpt()
    fur, cream = S['fur'], S['cream']
    # body: pear-shaped, with a round belly
    s.add(ell((0, 0, 0.4), (0.33 * g, 0.36 * g, 0.4)), fur, 0.05, 'body')
    s.add(ell((0.06, 0, 0.31), (0.33 * g, 0.36 * g, 0.29)), fur, 0.1, 'body')
    # head: wide and low, big cheeks
    s.add(ell(HEAD, (0.44, 0.5, 0.41)), fur, 0.1, 'head')
    for y in (1, -1):
        s.add(ell((0.2, 0.27 * y, 0.87), (0.24 * ck, 0.25 * ck, 0.22 * ck)), fur, 0.12, 'head')
        # ears: cupped, leaning out, a tuft at the tip
        L = S['earL']
        R = rot(-22 * y, -10, 0)
        c = np.array((-0.05, 0.3 * y, 1.42 + 0.05 * (L - 1)))
        s.add(ell(c, (0.1, 0.155, 0.24 * L), R), fur, 0.06, 'ear' + 'LR'[y < 0])
        tip = c + R @ np.array((0, 0, 0.2 * L))
        s.add(cone(tip, tip + np.array((-0.05, 0.05 * y, 0.17 * L)), 0.055, 0.012), S['furD'], 0.05, 'ear' + 'LR'[y < 0])
        s.cut(ell(c + R @ np.array((0.09, 0, 0.0)), (0.07, 0.1, 0.17 * L), R), 0.03)
        # legs and feet
        s.add(ell((0.06, 0.24 * y * g, 0.19), (0.2, 0.14, 0.18)), fur, 0.06, 'leg' + 'LR'[y < 0])
        s.add(ell((0.2, 0.23 * y * g, 0.055), (0.19, 0.105, 0.065)), S['paw'], 0.03, 'leg' + 'LR'[y < 0])
        for q in (-1, 0, 1):
            s.add(ell((0.36, 0.23 * y * g + q * 0.062, 0.05), (0.055, 0.036, 0.042)), S['paw'], 0.012, 'leg' + 'LR'[y < 0])
        # arms: out to the side and a little forward, ready to be posed
        sh, el, ha = np.array((0.05, 0.27 * y * g, 0.62)), np.array((0.1, 0.5 * y * g, 0.5)), np.array((0.2, 0.7 * y * g, 0.42))
        s.add(cone(sh, el, 0.115, 0.092), fur, 0.05, 'arm' + 'LR'[y < 0])
        s.add(cone(el, ha, 0.092, 0.078), fur, 0.03, 'fore' + 'LR'[y < 0])
        s.add(ell(ha + (0.035, 0.035 * y, -0.012), (0.1, 0.095, 0.085)), S['paw'], 0.03, 'fore' + 'LR'[y < 0])
        for q in (-1, 0, 1):
            s.add(ell(ha + (0.105, 0.05 * y + q * 0.045, -0.02), (0.045, 0.032, 0.036)), S['paw'], 0.012, 'fore' + 'LR'[y < 0])
    # muzzle and chin
    s.add(ell((0.4, 0, 0.9), (0.17, 0.2, 0.125)), cream, 0.05, 'head')
    s.add(ell((0.56, 0, 0.965), (0.055, 0.075, 0.048)), S['nose'], 0.012, 'head', edge=0.006)
    # a tuft over the brow, and cheek fluff
    for k, (y, h) in enumerate(((0, 0.2), (0.09, 0.15), (-0.09, 0.15))):
        s.add(cone((0.16, y, 1.38), (0.3, y * 2.0, 1.4 + h), 0.07, 0.012), S['furD'] if k == 0 else fur, 0.05, 'head')
    for y in (1, -1):
        for a in (0, 1):
            s.add(cone((0.08, 0.42 * y * ck, 0.9 - a * 0.1), (-0.06, 0.57 * y * ck, 0.9 - a * 0.15), 0.08, 0.018), fur, 0.06, 'head')
    # tail: a big plume that curls over at the top
    tail = curve(TAIL, TAIL_R, 28, squash=0.86)
    s.add(tail, S['tail'], 0.06, 'tail')
    C = tail.pts
    # locks combed along the tail, overlapping like shingles
    for i in range(4, 25, 3):
        d = C[min(i + 1, 27)] - C[i - 1]
        d = d / np.linalg.norm(d)
        out = np.array((-d[2], 0, d[0]))  # away from the body, in the tail's plane
        r = np.interp(i / 27, np.linspace(0, 1, len(TAIL_R)), TAIL_R)
        for k, a in enumerate((-1.15, -0.4, 0.4, 1.15) if (i // 3) % 2 else (-0.8, 0, 0.8)):
            n = out * math.cos(a) + np.array((0, 1, 0)) * math.sin(a) * 0.9
            q = C[i] + n * r * 0.74
            s.add(cone(q, q + d * r * 0.95 + n * r * 0.16, r * 0.36, r * 0.1), S['tail'], 0.09, 'tail')

    def relief(P):
        # combed fur: fine strands lying along the body, broken into locks
        Q = P * np.array([1, 1, 0.33])
        a = noise3(Q, 34, 3) * 0.0036 + noise3(P * np.array([1, 1, 0.45]), 13, 9) * 0.0025
        _, t = tail(P, True)
        near = np.clip(1 - tail(P) / 0.05, 0, 1)
        th = np.arctan2(P[:, 1], P[:, 0] * 0.6 + P[:, 2] * 0.4)
        strand = np.sin(th * 26 + t * 9 + noise3(P, 5, 4) * 2.2)
        return a * (1 + near) + near * strand * 0.007
    s.relief = relief

    furD, creamC, mk, tl, td = hexc(S['furD']), hexc(cream), hexc(S['markCol']), hexc(S['tailL']), hexc(S['tailD'])
    earC = hexc(S['ear'])

    def paint(P, N, Col):
        x, y, z = P.T
        ay = np.abs(y)
        W = s.tags(P)
        head, body, tw = W.get('head', 0), W.get('body', 0), W.get('tail', 0)
        jag = noise3(P * np.array([1, 1, 0.5]), 22, 5) * 0.022

        def mixin(w, c):
            nonlocal Col
            w = np.clip(w, 0, 1)[:, None]
            Col = Col * (1 - w) + c * w
        # darker back and crown, lighter below
        mixin(0.55 * smooth(-x + 0.4 * (z - 0.9), 0.12, 0.55) * (head + body), furD)
        # cream belly
        e = np.sqrt(((y + jag) / (0.27 * g)) ** 2 + ((z - 0.34) / 0.33) ** 2)
        mixin(smooth(-e, -1.0, -0.9) * (N[:, 0] > 0.1) * (x > 0.1) * np.clip(body * 1.6 + W.get('legL', 0) * 0.0, 0, 1), creamC)
        # cream cheeks and chin
        e = np.minimum(np.hypot((ay - 0.23) / (0.235 * ck), (z - 0.85 + jag) / (0.185 * ck)), np.hypot(y / 0.3, (z - 0.83 + jag) / 0.15))
        mixin(smooth(-e, -1.02, -0.92) * (x > 0.12) * head * 1.5, creamC)
        # soft patch round the eyes
        e = np.hypot((ay - 0.185) / 0.215, (z - 1.09 + jag * 0.7) / 0.2)
        if S['mark'] == 'mask':
            e2 = np.hypot((ay - 0.3) / 0.36, (z - 1.09 + 0.12 * (ay - 0.2) + jag) / 0.17)
            mixin(smooth(-e2, -1.05, -0.92) * (x > 0.02) * head * 1.5, mk)
        elif S['mark'] == 'stripes':
            mixin(smooth(-e, -1.05, -0.92) * (x > 0.1) * head * 1.5, creamC)
            for y0 in (0.0, 0.2):
                w = smooth(-np.abs(ay - y0 - 0.02 + jag * 0.5), -0.052, -0.035) * smooth(z - 0.5 * np.clip(0.3 - x, 0, 1), 1.16, 1.22)
                mixin(w * head * 1.5, mk)
            for y0 in (0.0, 0.17):  # and down the back
                w = smooth(-np.abs(ay - y0 + jag * 0.5), -0.05, -0.035) * (x < -0.02) * smooth(z, 0.12, 0.25)
                mixin(w * body * 1.4, mk)
        else:
            mixin(smooth(-e, -1.05, -0.92) * (x > 0.1) * head * 0.8, furD)
            w = smooth(-np.abs(y + jag * 0.6), -0.085, -0.06) * (x > 0.05) * (z > 0.95)
            mixin(w * head * 1.5, mk)
        # inside of the ears
        for y0 in (1, -1):
            R = rot(-22 * y0, -10, 0)
            q = (P - np.array((-0.05, 0.3 * y0, 1.42 + 0.05 * (S['earL'] - 1)))) @ R
            w = smooth(-np.hypot(q[:, 1] / 0.115, q[:, 2] / (0.19 * S['earL'])), -1, -0.8) * (N @ R[:, 0] > 0.0)
            mixin(w * np.clip(W['ear' + 'LR'[y0 < 0]] * 1.6, 0, 1), earC)
        # tail: a light underside and tip with a darker edge
        _, t = tail(P, True)
        wob = noise3(P * np.array([1, 1, 0.6]), 9, 8) * 0.07
        mixin(tw * smooth(t + wob, 0.8, 0.9), tl)
        c = C[np.clip((t * 27).astype(int), 0, 26)]
        inner = (P[:, 0] - c[:, 0]) * np.gradient(C[:, 2])[np.clip((t * 27).astype(int), 0, 26)] * 30 - (P[:, 2] - c[:, 2]) * np.gradient(C[:, 0])[np.clip((t * 27).astype(int), 0, 26)] * 30
        mixin(tw * 0.75 * smooth(inner + wob * 2, 0.16, 0.42) * smooth(t, 0.16, 0.3) * (1 - smooth(ay, 0.12, 0.2)), tl)
        mixin(tw * 0.6 * smooth(-inner + wob * 2, 0.2, 0.55), td)
        # nose, over everything
        q = (P - np.array((0.56, 0, 0.965))) / np.array((0.07, 0.085, 0.058))
        mixin(smooth(-np.linalg.norm(q, axis=1), -1.0, -0.9), hexc(S['nose']))
        # strands catch the light
        k = 1 + 0.16 * noise3(P * np.array([1, 1, 0.3]), 40, 21) + 0.1 * noise3(P * np.array([1, 1, 0.45]), 15, 9)
        return Col * k[:, None]
    s.paint.append(paint)
    return s



# ---------------------------------------------------------------- the face
EYE_C, EYE_R = np.array((0.318, 0.19, 1.05)), 0.172


def ball(name, c, r, col, seg=20, rings=14, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, radius=r, location=(0, 0, 0))
    o = bpy.context.object
    for v in o.data.vertices:
        v.co = Vector((v.co.x * scale[0] + c[0], v.co.y * scale[1] + c[1], v.co.z * scale[2] + c[2]))
    return dress(o, name, col)


def dress(o, name, col):
    for a in list(o.data.color_attributes):
        o.data.color_attributes.remove(a)
    gloss = 0.0 if name[:3] in ('bro', 'lid') else 1.0
    o.name = o.data.name = name
    o.data.shade_smooth()
    c = hexc(col) if isinstance(col, str) else np.array(col)
    a = o.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', np.tile(np.append(c, gloss), len(o.data.vertices)).astype(np.float32))
    o.data.color_attributes.active_color = a
    for uv in list(o.data.uv_layers):
        o.data.uv_layers.remove(uv)
    return o


def cap(name, c, R, a0, col, seg=20, rings=5, lift=0.004):
    """A round patch on a sphere, facing +X: a pupil or a glint."""
    v, f = [(R + lift * 1.5, 0, 0)], []
    for i in range(1, rings + 1):
        a = a0 * i / rings
        k = R + lift * (1.5 if i < rings else -0.6)
        for j in range(seg):
            b = 2 * math.pi * j / seg
            v.append((k * math.cos(a), k * math.sin(a) * math.cos(b), k * math.sin(a) * math.sin(b)))
    for j in range(seg):
        f.append((0, 1 + j, 1 + (j + 1) % seg))
        for i in range(rings - 1):
            p, q = 1 + i * seg + j, 1 + i * seg + (j + 1) % seg
            f.append((p, p + seg, q + seg, q))
    o = mesh_object(name, np.array(v) + c, f)
    return dress(o, name, col)


def lid(name, c, R, col, upper=True, seg=20, rings=7):
    """Half a shell round the eye that swings over it."""
    v, f = [], []
    for i in range(rings + 1):
        a = math.pi * 0.5 * i / rings
        for j in range(seg + 1):
            b = math.pi * (j / seg) - math.pi / 2  # across, ear to nose
            # a dome whose rim lies in the vertical plane x = 0, bulging back (-X)
            x = -R * math.cos(b) * math.cos(a - math.pi / 2)
            v.append((-R * math.sin(a) * 1.0 * math.cos(b), R * math.sin(b), R * math.cos(a) * math.cos(b)))
    n = seg + 1
    for i in range(rings):
        for j in range(seg):
            f.append((i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j))
    v = np.array(v)
    if not upper:
        v[:, 2] *= -1
    o = mesh_object(name, v + c, f)
    modify(o, 'SOLIDIFY', thickness=0.012, offset=1)
    return dress(o, name, col)


def face(S):
    """[(object, bone)]: eyes, lids, brows, mouth, teeth: small crisp shapes, one glossy material."""
    out = []
    lidc = {'mask': S['markCol'], 'stripes': S['fur'], 'blaze': S['furD']}[S['mark']]
    for y, n in ((1, 'L'), (-1, 'R')):
        c = EYE_C * (1, y, 1)
        out.append((ball('white' + n, c, EYE_R, '#fffdf6'), 'head'))
        look = rot(0, 0, -7 * y)
        pu = cap('pupil' + n, (0, 0, 0), EYE_R, 0.62, '#1a0c08', 24)
        rim = cap('iris' + n, (0, 0, 0), EYE_R, 0.7, {'mask': '#7a3a14', 'stripes': '#8a5a18', 'blaze': '#31507a'}[S['mark']], 24, lift=0.0025)
        for o in (pu, rim):
            for v in o.data.vertices:
                v.co = Vector(look @ np.array(v.co) + c)
            out.append((o, 'eye' + n))
        for (a, b, r) in ((0.32, 0.3, 0.2), (-0.2, -0.26, 0.09)):
            g = cap('glint' + n, (0, 0, 0), EYE_R, r, '#ffffff', 12, 2, lift=0.009)
            R = rot(0, -math.degrees(a), math.degrees(b) * 0.6 - 7 * y)
            for v in g.data.vertices:
                v.co = Vector(R @ np.array(v.co) + c)
            out.append((g, 'head'))
        out.append((lid('lidU' + n, c, EYE_R + 0.012, lidc, True), 'lidU' + n))
        out.append((lid('lidD' + n, c, EYE_R + 0.008, S['cream'], False), 'lidD' + n))
        # brow: a thick tapering stroke
        pts = [(0.49, 0.045 * y, 1.215), (0.475, 0.17 * y, 1.262), (0.4, 0.31 * y, 1.235)]
        b = Sculpt().add(curve(pts, (0.032, 0.045, 0.018), 12), S['brow'], 0)
        v, f = b.mesh(0.011)
        o = mesh_object('brow' + n, v, f, np.tile(hexc(S['brow']), (len(v), 1)))
        o = dress(reduce_to(o, 130, 'brow' + n), 'brow' + n, S['brow'])
        out.append((o, 'brow' + n))
    # mouth: a dark smile that opens, a tongue, two buck teeth on the upper lip
    m = ball('mouth', (0, 0, 0), 1, '#4a0f14', 18, 10)
    for v in m.data.vertices:
        x, y, z = v.co
        z = z * (1 - 0.0 * y) - (0.35 if z < 0 else 0.0) * (1 - y * y) * 0.6
        v.co = Vector((0.475 + x * 0.085 - 0.03 * y * y, y * 0.12, 0.845 + z * 0.075 + 0.028 * y * y))
    out.append((m, 'mouth'))
    t = ball('tongue', (0.5, 0, 0.8), 0.055, '#f07a80', 12, 8, (1.0, 1.15, 0.5))
    out.append((t, 'mouth'))
    for y in (1, -1):
        bpy.ops.mesh.primitive_cube_add(size=1)
        o = bpy.context.object
        for v in o.data.vertices:
            v.co = Vector((v.co.x * 0.03 + 0.553, v.co.y * 0.05 + 0.028 * y, v.co.z * 0.078 + 0.842))
        modify(o, 'BEVEL', width=0.014, segments=3)
        out.append((dress(o, 'tooth', '#fffdf2'), 'head'))
    return out


# ---------------------------------------------------------------- skeleton
def bones(g, earL):
    B = {  # name: (parent, head, tail)
        'root': (None, (0, 0, 0), (0, 0, 0.18)),
        'hips': ('root', (0, 0, 0.18), (0, 0, 0.42)),
        'chest': ('hips', (0, 0, 0.42), (0.02, 0, 0.7)),
        'head': ('chest', (0.02, 0, 0.7), (0.02, 0, 1.4)),
        'hat': ('head', (0.02, 0, 1.3), (0.02, 0, 1.5)),
        'mouth': ('head', (0.5, 0, 0.885), (0.5, 0, 0.985)),
    }
    for y, n in ((1, 'L'), (-1, 'R')):
        e = EYE_C * (1, y, 1)
        for b in ('eye', 'lidU', 'lidD'):
            B[b + n] = ('head', tuple(e), tuple(e + (0, 0, 0.1)))
        B['brow' + n] = ('head', (0.46, 0.17 * y, 1.25), (0.46, 0.17 * y, 1.35))
        B['ear' + n] = ('head', (-0.03, 0.25 * y, 1.28), (-0.08, 0.36 * y, 1.6))
        B['arm' + n] = ('chest', (0.05, 0.27 * y * g, 0.62), (0.1, 0.5 * y * g, 0.5))
        B['fore' + n] = ('arm' + n, (0.1, 0.5 * y * g, 0.5), (0.2, 0.7 * y * g, 0.42))
        B['leg' + n] = ('hips', (0.02, 0.23 * y * g, 0.26), (0.1, 0.23 * y * g, 0.05))
    T = [np.array(p) for p in (TAIL[0], TAIL[1], TAIL[2], TAIL[3], TAIL[4], TAIL[6])]
    for i in range(5):
        B[f'tail{i}'] = (f'tail{i - 1}' if i else 'hips', tuple(T[i]), tuple(T[i + 1]))
    return B


def make_rig(name, B):
    arm = bpy.data.armatures.new(name)
    ob = bpy.data.objects.new(name, arm)
    bpy.context.scene.collection.objects.link(ob)
    active(ob)
    bpy.ops.object.mode_set(mode='EDIT')
    for n, (par, h, t) in B.items():
        b = arm.edit_bones.new(n)
        b.head, b.tail, b.roll = h, t, 0
        if par:
            b.parent = arm.edit_bones[par]
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob


def weigh(ob, sc, tail_t):
    """Vertex weights from which body part each point belongs to."""
    P = np.array([v.co for v in ob.data.vertices])
    W = sc.tags(P)
    out = {}

    def put(b, w):
        out[b] = out.get(b, 0) + w
    z = P[:, 2]
    for t, w in W.items():
        if t == 'body':
            k = smooth(z, 0.3, 0.56)
            nk = smooth(z, 0.62, 0.78)
            put('hips', w * (1 - k))
            put('chest', w * k * (1 - nk))
            put('head', w * k * nk)
        elif t == 'head':
            nk = smooth(z, 0.6, 0.74)
            put('chest', w * (1 - nk) * 0.7)
            put('head', w * (nk + (1 - nk) * 0.3))
        elif t.startswith('ear'):
            k = smooth(z, 1.26, 1.42)
            put(t, w * k)
            put('head', w * (1 - k))
        elif t.startswith('leg'):
            k = smooth(-z, -0.3, -0.12)
            put(t, w * k)
            put('hips', w * (1 - k))
        elif t == 'tail':
            u = np.clip(tail_t(P) * 5.4 - 0.4, 0, 4)
            for i in range(5):
                put(f'tail{i}', w * np.clip(1 - np.abs(u - i), 0, 1))
        else:
            put(t, w)
    names = list(out)
    M = np.stack([np.broadcast_to(out[n], len(P)) for n in names], 1)
    M[M < 0.04] = 0
    keep = np.argsort(-M, 1)[:, :4]
    mask = np.zeros_like(M)
    np.put_along_axis(mask, keep, 1, 1)
    M = M * mask
    M /= M.sum(1, keepdims=True)
    for j, n in enumerate(names):
        g = ob.vertex_groups.new(name=n)
        for i in np.nonzero(M[:, j])[0]:
            g.add([int(i)], float(M[i, j]), 'REPLACE')


# ---------------------------------------------------------------- moves
# A pose is {bone: (rx, ry, rz)} in degrees about the body's own axes (x forward, y left, z up):
# +ry tips forward, +rz turns left. Optional extras: '@bone': (x, y, z) shift, '*bone': (x, y, z) scale.
SYM = {}


def both(name, rx, ry, rz):
    """The same move for left and right."""
    return {name + 'L': (rx, ry, rz), name + 'R': (-rx, ry, -rz)}


OPEN = {**both('lidU', 0, -38, 0), **both('lidD', 0, 30, 0), '*mouth': (1, 1, 0.12)}
SHUT = {**both('lidU', 0, 74, 0), **both('lidD', 0, -10, 0)}
HAPPY = {**both('lidU', 0, 22, 0), **both('lidD', 0, -44, 0)}
WIDE = {**both('lidU', 0, -52, 0), **both('lidD', 0, 44, 0)}
ANGRY = {**both('lidU', 0, 4, 0), **both('brow', 20, 0, 0)}
ARMS = {**both('arm', -38, 6, 20), **both('fore', -20, 0, 40)}   # resting on the tub's rim


def P(*ds, **kw):
    r = {}
    for d in ds:
        r.update(d)
    r.update(kw)
    return r


def moves(S):
    lz = {'mask': 0, 'stripes': 0, 'blaze': 22}[S['mark']]  # 밤보 looks half asleep
    base = P(OPEN, ARMS, both('lidU', 0, -38 + lz, 0), both('brow', {'mask': 10, 'stripes': 5, 'blaze': -4}[S['mark']], 0, 0))

    def tail(a, b, c=None):
        c = b if c is None else c
        return {'tail0': (0, a, 0), 'tail1': (0, b, 0), 'tail2': (0, b, 0), 'tail3': (0, c, 0), 'tail4': (0, c, 0)}
    A = {}
    A['idle'] = (True, [
        (0, P(base, tail(0, 0))),
        (14, P(base, tail(1, 1.5, 3), chest=(0, 1.5, 0), head=(0, -2, 3), **{'*chest': (1.02, 1.03, 1.02)})),
        (30, P(base, tail(-1, -2, -4), chest=(0, 0, 0), head=(2, 0, -3))),
        (34, P(base, SHUT, tail(-1, -2, -4), head=(2, 1, -3))),
        (38, P(base, tail(-1, -2, -3), head=(2, 0, -3), earL=(0, 0, 14))),
        (42, P(base, tail(-1, -1, -1), head=(1, 0, -2))),
        (60, P(base, tail(0, 0))),
    ])
    pull = P(base, ANGRY, tail(-6, -5, -8), hips=(0, -7, 0), chest=(0, -9, -10), head=(0, 12, 8),
             armR=(-6, -10, 120), foreR=(0, 0, 50), armL=(-14, -26, -48), foreL=(0, -6, -26), **both('ear', 12, -16, 0), **{'*mouth': (1, 0.8, 0.12)})
    A['aim'] = (True, [(0, pull), (5, P(pull, chest=(0.8, -9.6, -10), head=(-0.8, 12, 8))), (10, pull), (15, P(pull, chest=(-0.8, -9.3, -10), head=(0.8, 12.4, 8))), (20, pull)])
    shout = {'*mouth': (1.1, 1.15, 1.25)}
    A['fire'] = (False, [
        (0, pull),
        (3, P(base, ANGRY, shout, tail(10, 8, 12), hips=(0, 12, 0), chest=(0, 16, 6), head=(0, -14, 0), armR=(-10, -34, -70), foreR=(0, 0, -10), armL=(-10, -30, -50), foreL=(0, 0, -20))),
        (9, P(base, WIDE, shout, tail(6, 6, 6), hips=(0, 6, 0), chest=(0, 8, 0), head=(0, -10, 0), armR=(-20, -60, -40), foreR=(0, -20, 0), armL=(-20, -40, -30), **both('brow', -10, 0, 0))),
        (22, P(base, tail(0, 0), **{'*mouth': (1, 1, 0.5)})),
        (30, P(base, tail(0, 0))),
    ])
    up = P(base, HAPPY, both('brow', -12, 0, 0), both('arm', 95, 0, 10), both('fore', 30, 0, 0), {'*mouth': (1.1, 1.2, 1.2)})
    A['cheer'] = (True, [
        (0, P(up, tail(-4, -4, -8), hips=(0, 6, 0), **{'@hips': (0, 0, -0.05), '*hips': (1.05, 1.05, 0.92)})),
        (6, P(up, tail(6, 5, 8), both('arm', 112, 0, 0), hips=(0, -4, 6), head=(6, -10, 0), **{'@hips': (0, 0, 0.26), '*hips': (0.97, 0.97, 1.05)}, **both('ear', -10, 10, 0))),
        (12, P(up, tail(-4, -4, -8), hips=(0, 6, 0), **{'@hips': (0, 0, -0.05), '*hips': (1.05, 1.05, 0.92)})),
        (18, P(up, tail(6, 5, 8), both('arm', 112, 0, 0), hips=(0, -4, -6), head=(-6, -10, 0), **{'@hips': (0, 0, 0.26), '*hips': (0.97, 0.97, 1.05)}, **both('ear', -10, 10, 0))),
        (24, P(up, tail(-4, -4, -8), hips=(0, 6, 0), **{'@hips': (0, 0, -0.05), '*hips': (1.05, 1.05, 0.92)})),
    ])
    ow = P(base, SHUT, both('brow', 24, 0, 0), {'*mouth': (1, 1.2, 0.9)}, both('ear', 30, -30, 0))
    A['hit'] = (False, [
        (0, P(base)),
        (3, P(ow, tail(-14, -12, -16), hips=(0, -16, 0), chest=(0, -16, 0), head=(0, -22, 10), **both('arm', 60, 0, -30), **{'*hips': (1.1, 1.1, 0.84)})),
        (8, P(ow, tail(8, 8, 12), hips=(0, 8, 0), chest=(0, 8, 0), head=(12, 12, -10), **both('arm', 20, 0, 10), **{'*hips': (0.96, 0.96, 1.06)})),
        (14, P(ow, tail(-3, -3, -3), chest=(0, -4, 0), head=(-10, 0, 6))),
        (24, P(base, tail(0, 0))),
    ])
    droop = P(base, both('ear', 40, -20, 0), both('brow', -26, 0, 0), both('lidU', 0, 6, 0), tail(24, 16, 6), {'*mouth': (1, 0.7, 0.25)}, both('arm', -52, 10, 10))
    A['sad'] = (True, [
        (0, P(droop, chest=(0, 14, 0), head=(0, 18, 0))),
        (12, P(droop, chest=(0, 17, 0), head=(0, 20, 8), **{'*chest': (0.98, 0.98, 0.96)})),
        (24, P(droop, SHUT, chest=(0, 13, 0), head=(0, 17, 0))),
        (30, P(droop, chest=(0, 14, 0), head=(0, 18, -6))),
        (48, P(droop, chest=(0, 14, 0), head=(0, 18, 0))),
    ])
    eek = P(base, WIDE, both('ear', 34, -24, 0), both('brow', -24, 0, 0), tail(16, 14, 20), {'*mouth': (0.9, 0.75, 0.8)},
            armL=(10, -40, -78), foreL=(0, -60, -60), armR=(-10, -40, 78), foreR=(0, -60, 60), chest=(0, 8, 0), **{'*hips': (1.03, 1.03, 0.95)})
    A['scared'] = (True, [(i * 2, P(eek, head=((-1) ** i * 3, 2, 0), chest=(0, 8, (-1) ** i * 2))) for i in range(9)])
    # driving: leaning into it, bouncing on the springs
    go = P(base, tail(-10, -8, -10), chest=(0, 10, 0), head=(0, -6, 0), **both('ear', 8, -18, 0), **{'*mouth': (1, 1, 0.5)})
    A['drive'] = (True, [(0, go), (4, P(go, tail(-14, -10, -14), chest=(0, 12, 2), **{'@hips': (0, 0, 0.045)})), (8, P(go, chest=(0, 9, 0))), (12, P(go, tail(-13, -10, -13), chest=(0, 12, -2), **{'@hips': (0, 0, 0.045)})), (16, go)])

    def step(l, r, lift, sw):
        return P(base, tail(-12 + sw * 0.4, -8, -8), chest=(0, 16, sw * 0.6), head=(0, -10, -sw * 0.4), legL=(0, l, 0), legR=(0, r, 0),
                 armL=(-40, 0, -sw * 3 + 20), armR=(40, 0, -sw * 3 - 20), foreL=(0, 0, 20), foreR=(0, 0, -20), **both('ear', 8, -20, 0), **{'@hips': (0, 0, lift), '*mouth': (1, 1, 0.5)})
    A['run'] = (True, [(0, step(-48, 40, 0, 12)), (3, step(-10, 8, 0.08, 4)), (6, step(40, -48, 0, -12)), (9, step(8, -10, 0.08, -4)), (12, step(-48, 40, 0, 12))])
    sit = P(base, legL=(0, -62, 18), legR=(0, -62, -18), **{'@hips': (0, 0, -0.1)})
    A['sit'] = (True, [(0, P(sit, tail(0, 0))), (15, P(sit, tail(2, 2, 4), head=(3, -2, 8))), (30, P(sit, tail(0, 0), head=(0, 0, 0))), (33, P(sit, SHUT)), (36, P(sit)), (48, P(sit, tail(-2, -2, -4), head=(-3, 0, -8))), (60, P(sit, tail(0, 0)))])
    sal = P(base, tail(-6, -4, -4), chest=(0, -8, 0), head=(0, -4, 0), armR=(-62, -30, 18), foreR=(-20, -60, 100), armL=(-60, 0, 0), foreL=(0, 0, 0), **both('brow', 12, 0, 0))
    A['salute'] = (False, [(0, base), (5, P(sal, head=(0, -9, 0))), (8, sal), (30, sal), (38, base)])
    fl = P(base, ANGRY, tail(-4, -4, -6), {'*mouth': (1.1, 1.2, 0.7)}, armL=(62, 0, 0), foreL=(88, 0, -20), armR=(-62, 0, 0), foreR=(-88, 0, 20), chest=(0, -6, 0))
    A['flex'] = (True, [(0, fl), (6, P(fl, chest=(0, -10, 0), **{'*chest': (1.06, 1.1, 1.04)}, foreL=(104, 0, -20), foreR=(-104, 0, 20))), (12, fl), (18, P(fl, chest=(0, -10, 0), **{'*chest': (1.06, 1.1, 1.04)}, foreL=(104, 0, -20), foreR=(-104, 0, 20))), (24, fl)])
    dz = P(base, SHUT, both('ear', 30, 10, 0), {'*mouth': (0.9, 0.7, 0.6)}, both('arm', -58, 0, 0), tail(20, 12, 10), both('brow', -14, 0, 0))
    A['dizzy'] = (True, [(0, P(dz, chest=(8, 6, 0), head=(14, 6, 0))), (8, P(dz, chest=(0, 12, 0), head=(0, 18, 0))), (16, P(dz, chest=(-8, 6, 0), head=(-14, 6, 0))), (24, P(dz, chest=(0, 0, 0), head=(0, -8, 0))), (32, P(dz, chest=(8, 6, 0), head=(14, 6, 0)))])
    return A


def animate(rig, S):
    from mathutils import Euler, Quaternion
    rest = {b.name: b.matrix_local.to_3x3() for b in rig.data.bones}
    for pb in rig.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    rig.animation_data_create()
    sc = bpy.context.scene
    sc.render.fps = 30
    for name, (loop, keys) in moves(S).items():
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        rig.animation_data.action = act
        for fr, pose in keys:
            for pb in rig.pose.bones:
                R = rest[pb.name]
                rx, ry, rz = pose.get(pb.name, (0, 0, 0))
                q = (R.inverted() @ Euler([math.radians(a) for a in (rx, ry, rz)]).to_matrix() @ R).to_quaternion()
                pb.rotation_quaternion = q
                sh = pose.get('@' + pb.name, (0, 0, 0))
                pb.location = R.inverted() @ Vector(sh)
                sx = pose.get('*' + pb.name, (1, 1, 1))
                # scale along the bone's own axes: for the upright bones used here, y is up
                a = R.inverted() @ Vector((1, 0, 0))
                sv = [1, 1, 1]
                for ax, k in zip(((1, 0, 0), (0, 1, 0), (0, 0, 1)), sx):
                    w = R.inverted() @ Vector(ax)
                    j = max(range(3), key=lambda i: abs(w[i]))
                    sv[j] = k
                pb.scale = sv
                pb.keyframe_insert('rotation_quaternion', frame=fr)
                if pb.name in ('hips', 'root'):
                    pb.keyframe_insert('location', frame=fr)
                if pb.name in ('hips', 'chest', 'mouth'):
                    pb.keyframe_insert('scale', frame=fr)
    rig.animation_data.action = None
    for pb in rig.pose.bones:
        pb.rotation_quaternion, pb.location, pb.scale = (1, 0, 0, 0), (0, 0, 0), (1, 1, 1)


def build(who, budget=5200, size=1024):
    S = SPECIES[who]
    s = sculpt(who)
    hi = s.object(who + '_hi', 0.0135)
    lo = reduce_to(hi, budget, who)
    unwrap(lo, 62, 0.006)
    bake(lo, [hi], size, extrude=0.02, ao=0.8, ao_dist=0.5, samples=32, name=who)
    bpy.data.objects.remove(hi)
    tail = s.items[[i[3] for i in s.items].index('tail')][0]
    weigh(lo, s, lambda P: tail(P, True)[1])
    parts = face(S)
    m = vcol_material(who + '_face', 0.18)
    for o, b in parts:
        g = o.vertex_groups.new(name=b)
        g.add(range(len(o.data.vertices)), 1.0, 'REPLACE')
        o.data.materials.clear()
        o.data.materials.append(m)
        # how shiny each part is, kept where a picture's coordinates would go (the face has no picture)
        uv = o.data.uv_layers.new(name='UVMap')
        shine = 0.02 if o.name[:3] in ('bro', 'lid') else 0.98
        uv.data.foreach_set('uv', np.full(len(uv.data) * 2, shine, np.float32))
    f = join([o for o, _ in parts], who + '_face')
    f.data.shade_smooth()
    rig = make_rig(who + '_rig', bones(S['girth'], S['earL']))
    for o in (lo, f):
        o.parent = rig
        md = o.modifiers.new('rig', 'ARMATURE')
        md.object = rig
    animate(rig, S)
    print(who, 'body', tris(lo), 'face', tris(f), 'bones', len(rig.data.bones))
    return rig, lo, f


def look_at_moves(who, rig, obs, names, path):
    """A contact sheet of moves."""
    from PIL import Image
    ims = []
    for n in names:
        act = bpy.data.actions[n]
        rig.animation_data.action = act
        if hasattr(rig.animation_data, 'action_slot') and act.slots:
            rig.animation_data.action_slot = act.slots[0]
        a, b = act.frame_range
        bpy.context.scene.frame_set(int(a + (b - a) * 0.25))
        f = os.path.join(TMP, f'_{n}.png')
        preview(f, obs, eye=(3.4, -3.6, 1.7), at=(-0.1, 0, 0.8), size=(340, 340), lens=62, samples=8)
        ims.append(Image.open(f).convert('RGB'))
    W = min(6, len(ims))
    H = (len(ims) + W - 1) // W
    sheet = Image.new('RGB', (W * 340, H * 340))
    for i, im in enumerate(ims):
        sheet.paste(im, (i % W * 340, i // W * 340))
    sheet.save(path)


if __name__ == '__main__':
    args = sys.argv[1:]
    who = [a for a in args if not a.startswith('-')] or list(SPECIES)
    for w in who:
        reset()
        rig, lo, f = build(w)
        if '--look' in args:
            look_at_moves(w, rig, [lo, f], list(bpy.data.actions.keys()), os.path.join(TMP, f'{w}_moves.png'))
            rig.animation_data.action = None
        export(os.path.join(RAW, w + '.glb'), [lo, f, rig], anims=True)
