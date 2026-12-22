"""Pictures the game's materials use. python textures.py [leaves|ground|clouds|puffs]
  leaves.webp  4x2 cells, near-white so the map tints them: broad, blossom, maple, ginkgo / pine, grass, fern, fluff
  ground.webp  tiling, packed: r = rock shade, g = stone or soil; grass.webp the grass seen from above
  groundn.webp tiling, packed: rg = rock bumps
  clouds.webp  2x2 cumulus clouds, puffs.webp 4x2 smoke and fire puffs (both with alpha)"""
import sys
from PIL import Image, ImageFilter
from kit import *
from blocks import leaf, leaf_shape


def save(name, a, q=86, alpha=True):
    im = Image.fromarray(np.clip(np.round(a * 255), 0, 255).astype(np.uint8), 'RGBA' if a.shape[2] == 4 else 'RGB')
    p = os.path.join(OUT, name)
    im.save(p, 'WEBP', quality=q, method=6, exact=True)
    im.save(os.path.join(TMP, name.replace('webp', 'png')))
    print(name, os.path.getsize(p) // 1024, 'KB')


def flat_scene(size, span):
    """Straight-down camera over a square of the given width, transparent background."""
    sc = reset()
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    cam.data.type, cam.data.ortho_scale = 'ORTHO', span
    cam.location = (0, 0, 20)
    sc.camera = cam
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = size
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.cycles.samples = 32
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    return sc


def shot(sc, path):
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return np.asarray(Image.open(path).convert('RGBA'), np.float32) / 255


# ---------------------------------------------------------------- leaves
def outline(kind, n=26):
    """Points round one leaf or petal lying along +X, length 1."""
    if kind == 'broad':
        u = np.linspace(0, 1, n)
        w = 0.24 * np.sin(np.pi * u ** 0.8) ** 0.9 * (1 + 0.1 * np.sin(u * 30))
    elif kind == 'petal':
        u = np.linspace(0, 1, n)
        w = 0.34 * np.sin(np.pi * np.clip(u * 0.86, 0, 1) ** 1.35)
        w[-1] = 0
        u = u - 0.1 * np.exp(-((u - 1) / 0.06) ** 2)
    elif kind == 'ginkgo':
        a = np.linspace(-1.05, 1.05, n)
        r = 0.95 + 0.05 * np.cos(a * 11) - 0.32 * np.exp(-(a / 0.09) ** 2)
        P = [(0.0, 0.012), (0.0, -0.012), (0.34, -0.02)] + [(0.3 + 0.68 * r[i] * math.cos(a[i]) * 0.95, 0.68 * r[i] * math.sin(a[i])) for i in range(n)] + [(0.34, 0.02)]
        return np.array(P)
    elif kind == 'maple':
        P = [(0, 0.012), (0, -0.012), (0.3, -0.015)]
        for ang, L in ((-118, 0.28), (-62, 0.5), (0, 0.68), (62, 0.5), (118, 0.28)):
            a = math.radians(ang)
            c, s = math.cos(a), math.sin(a)
            for t, w in ((0.3, -0.12), (0.56, -0.2), (0.62, -0.11), (1.0, 0), (0.62, 0.11), (0.56, 0.2), (0.3, 0.12)):
                P.append((0.32 + L * (t * c - w * s), L * (t * s + w * c)))
        P.append((0.3, 0.015))
        return np.array(P)
    elif kind == 'needle':
        return np.array([(0, 0.03), (0, -0.03), (0.75, -0.026), (1, 0), (0.75, 0.026)])
    elif kind == 'blade':
        u = np.linspace(0, 1, 10)
        w = 0.055 * (1 - u ** 1.6)
    return np.concatenate([np.stack([u, w], 1), np.stack([u, -w], 1)[::-1]])


def leaf_material(name, lo, hi, vein=0.0, freq=0):
    """Unlit: brightness runs from stem to tip, with a rib and side veins."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    a = nt.nodes.new('ShaderNodeVertexColor')
    a.layer_name = 'Col'
    e = nt.nodes.new('ShaderNodeEmission')
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(a.outputs[0], e.inputs[0])
    nt.links.new(e.outputs[0], o.inputs[0])
    return m


def put_leaf(kind, at, ang, L, z, tone, mat, hue=(1, 1, 1), curl=0.0):
    P = outline(kind)
    c = P.mean(0) if kind not in ('needle', 'blade') else np.array((0.5, 0))
    # a fan of rings, so brightness can vary over it
    V, C = [], []
    rings = (1.0, 0.8, 0.45, 0.0)
    for k in rings:
        for p in (P if k > 0 else [c]):
            q = c + (np.array(p) - c) * k
            V.append(q)
    n = len(P)
    F = []
    for r in range(2):
        for i in range(n):
            j = (i + 1) % n
            F.append((r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i))
    for i in range(n):
        F.append((2 * n + i, 2 * n + (i + 1) % n, 3 * n))
    V = np.array(V)
    u, v = V[:, 0], V[:, 1]
    k = 0.72 + 0.34 * u
    if kind in ('broad', 'maple'):
        k = k + 0.22 * np.exp(-(v / 0.02) ** 2) - 0.12 * (np.arange(len(V)) < n)
    elif kind == 'petal':
        k = 0.8 + 0.24 * u
    elif kind == 'ginkgo':
        k = 0.7 + 0.36 * np.clip(u, 0, 1)
    elif kind in ('needle', 'blade'):
        k = 0.55 + 0.5 * u
    k = np.clip(k * tone, 0, 1.05)
    v = v + curl * u ** 2
    ca, sa = math.cos(ang), math.sin(ang)
    W = np.stack([at[0] + L * (u * ca - v * sa), at[1] + L * (u * sa + v * ca), np.full(len(u), z) + 0.05 * u], 1)
    col = np.clip(k, 0, 1)[:, None] ** 2.2 * np.array(hue)
    ob = mesh_object('l', W, F, col, smooth=False)
    ob.data.materials.append(mat)
    return ob


def leaves():
    S = 256
    cells = []
    rng = np.random.default_rng(3)
    for kind in ('broad', 'blossom', 'maple', 'ginkgo', 'pine', 'grass', 'fern', 'fluff'):
        sc = flat_scene(S * 2, 2.0)
        sc.cycles.samples = 16
        m = leaf_material('m', 0, 1)
        z = 0
        if kind in ('broad', 'maple', 'ginkgo'):
            n, L0 = {'broad': (30, 0.62), 'maple': (17, 0.74), 'ginkgo': (20, 0.62)}[kind]
            for i in range(9):  # a dark middle behind, so no sky shows through
                put_leaf('broad', (0, 0), i * 0.7, 0.62, z, 0.6, m)
            for i in range(n):  # back ones first, darker; all fanning out from the middle
                t = i / (n - 1)
                a = i * 2.39996
                r = 0.52 * (1 - t) ** 0.8
                z += 0.1
                L = L0 * rng.uniform(0.85, 1.1)
                put_leaf(kind, (r * math.cos(a) - 0.18 * math.cos(a), r * math.sin(a) - 0.18 * math.sin(a)), a + rng.uniform(-0.5, 0.5), L, z, 0.66 + 0.36 * t + rng.uniform(-0.06, 0.06), m, (1, 1, rng.uniform(0.82, 1)), rng.uniform(-0.12, 0.12))
        elif kind == 'blossom':
            for i in range(17):
                t = i / 16
                a = i * 2.39996
                r = 0.66 * (1 - t) ** 0.7
                c = (r * math.cos(a), r * math.sin(a))
                z += 0.3
                s = rng.uniform(0.27, 0.34)
                for k in range(5):
                    put_leaf('petal', c, a + k * 2 * math.pi / 5, s, z + 0.01 * k, 0.8 + 0.22 * t, m, (1, 0.94, 0.97))
                for k in range(5):
                    put_leaf('needle', c, a + 0.6 + k * 2 * math.pi / 5, s * 0.4, z + 0.15, 0.75, m, (1, 0.6, 0.62))
        elif kind == 'pine':
            for i in range(5):
                z += 0.2
                x0 = (i - 2) * 0.33
                base, lean = np.array((x0 * 0.75, 0.95)), x0 * 0.5
                for k in range(56):
                    t = k / 55
                    p = base + np.array((lean * t, -1.55 * t * (1 - 0.13 * abs(i - 2))))
                    sd = 1 if k % 2 else -1
                    put_leaf('needle', p, -math.pi / 2 + sd * (0.95 - 0.55 * t) + lean * 0.4, 0.42 * (1 - 0.4 * t), z + 0.001 * k, 0.6 + 0.5 * t + rng.uniform(-0.1, 0.1), m, (0.96, 1, 0.94))
        elif kind == 'grass':
            for i in range(26):
                x = rng.uniform(-0.8, 0.8)
                z += 0.05
                put_leaf('blade', (x, -1.02), math.pi / 2 - x * 0.45 + rng.uniform(-0.2, 0.2), rng.uniform(1.1, 1.9) * (1 - 0.3 * abs(x)), z, rng.uniform(0.75, 1.05), m, (1, 1, 0.92), rng.uniform(-0.25, 0.25))
        elif kind == 'fern':
            for i, a0 in enumerate((-0.95, 0.95, -0.5, 0.5, 0.0)):
                z += 0.3
                for k in range(26):
                    t = k / 25
                    L = 1.8 * (1 - 0.14 * abs(a0))
                    ang = math.pi / 2 - a0 * (0.5 + 0.7 * t)
                    p = np.array((math.sin(a0 * (0.5 + 0.35 * t)) * L * t, -0.98 + math.cos(a0 * (0.5 + 0.35 * t)) * L * t))
                    for sd in (1, -1):
                        put_leaf('broad', p, ang + sd * 1.0, 0.34 * (1 - t) ** 0.8 + 0.06, z + 0.002 * k, 0.72 + 0.12 * i / 4 + 0.2 * t, m)
        else:  # a dandelion's fluff
            for i in range(150):
                a = i * 2.39996
                r = 0.95 * math.sqrt(rng.uniform(0.02, 1))
                z += 0.01
                put_leaf('needle', (0, 0), a, r, z, 0.92, m) if i % 2 else None
                for k in range(7):
                    put_leaf('needle', (r * 0.86 * math.cos(a), r * 0.86 * math.sin(a)), a + (k - 3) * 0.42, 0.13, z + 0.004, 1.0, m)
        im = shot(sc, os.path.join(TMP, '_leaf.png'))
        # shrink, and let colour bleed under the clear edge so no dark fringe shows
        a = im[:, :, 3:4]
        rgb = im[:, :, :3] * 1.0
        for _ in range(12):
            b = np.asarray(Image.fromarray((np.concatenate([rgb * a, a], 2) * 255).astype(np.uint8), 'RGBA').filter(ImageFilter.BoxBlur(3)), np.float32) / 255
            w = b[:, :, 3:4]
            rgb = np.where(a > 0.5, rgb, np.where(w > 0.004, b[:, :, :3] / np.maximum(w, 0.004), rgb))
            a = np.maximum(a, (w > 0.004) * 0.51)
        out = np.concatenate([np.clip(rgb, 0, 1), im[:, :, 3:4]], 2)
        cells.append(np.asarray(Image.fromarray((out * 255).astype(np.uint8), 'RGBA').resize((S, S), Image.LANCZOS), np.float32) / 255)
    save('leaves.webp', np.concatenate([np.concatenate(cells[:4], 1), np.concatenate(cells[4:], 1)], 0), 84)


# ---------------------------------------------------------------- tiling ground
def tile_noise(n, f, seed):
    rng = np.random.default_rng(seed)
    g = rng.uniform(-1, 1, (f, f))
    x = np.arange(n) / n * f
    i = np.floor(x).astype(int)
    t = x - i
    t = t * t * (3 - 2 * t)
    a, b = g[np.ix_(i % f, i % f)], g[np.ix_(i % f, (i + 1) % f)]
    c, d = g[np.ix_((i + 1) % f, i % f)], g[np.ix_((i + 1) % f, (i + 1) % f)]
    return (a * (1 - t) + b * t) * (1 - t[:, None]) + (c * (1 - t) + d * t) * t[:, None]


def tile_fbm(n, f, seed, o=4):
    return sum(tile_noise(n, f * 2 ** k, seed + k * 7) * 0.5 ** k for k in range(o)) / 1.8


def blur(a, r):
    """Wrap-around gaussian blur."""
    k = np.fft.fftfreq(a.shape[0])
    g = np.exp(-2 * (math.pi * r) ** 2 * (k[:, None] ** 2 + k[None] ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(a) * g))


def ground():
    n = 512
    yy, xx = np.mgrid[0:n, 0:n] / n
    rng = np.random.default_rng(8)
    wx, wy = tile_fbm(n, 5, 1) * 0.022, tile_fbm(n, 5, 2) * 0.022
    # soil: lumpy, crumbly
    soil = 0.12 * tile_fbm(n, 4, 3) + 0.06 * tile_fbm(n, 16, 4) + 0.03 * tile_fbm(n, 64, 5, 2)
    h, mask, tone = soil.copy(), np.zeros((n, n)), np.zeros((n, n))
    # stones pressed into it, big ones first, each a rounded lump with a chipped outline
    placed = []
    for r0, cnt in ((0.105, 9), (0.062, 26), (0.032, 60), (0.017, 110)):
        for _ in range(cnt * 6):
            if cnt <= 0:
                break
            c = rng.uniform(0, 1, 2)
            r = r0 * rng.uniform(0.8, 1.2)
            if any(np.hypot(*((c - p + 0.5) % 1 - 0.5)) < (r + q) * 0.96 for p, q in placed):
                continue
            placed.append((c, r))
            cnt -= 1
            a, e = rng.uniform(0, 3.14), rng.uniform(0.68, 0.95)
            dx, dy = (xx + wx - c[0] + 0.5) % 1 - 0.5, (yy + wy - c[1] + 0.5) % 1 - 0.5
            u, v = (dx * math.cos(a) + dy * math.sin(a)) / r, (dy * math.cos(a) - dx * math.sin(a)) / (r * e)
            th = np.arctan2(v, u)
            rr = np.hypot(u, v) * (1 + 0.09 * np.sin(th * 3 + a * 5) + 0.05 * np.sin(th * 5 + a * 9))
            d = np.clip(1 - rr ** 3.0, 0, 1) ** 0.5
            H = d * (0.3 + r * 3.2) + 0.03 * tile_fbm(n, 12, 11)
            m = H > h
            h = np.where(m & (rr < 1), H, h)
            k = np.clip((1 - rr) * 14, 0, 1)
            mask = np.maximum(mask, k)
            tone = np.where(rr < 1, rng.uniform(-0.12, 0.12), tone)
    ao = np.clip(1 + (h - blur(h, 9)) * 1.5, 0.35, 1.25) * np.clip(1 + (h - blur(h, 2.5)) * 1.6, 0.5, 1.2)
    shade = np.clip(0.66 * ao * (1 + 0.16 * tile_fbm(n, 8, 21) + tone * mask) + 0.02, 0, 1)
    gx, gy = np.roll(h, -1, 1) - np.roll(h, 1, 1), np.roll(h, -1, 0) - np.roll(h, 1, 0)
    # grass seen from above: strokes of blades over soft clumps
    g = 0.62 + 0.13 * tile_fbm(n, 5, 31) + 0.05 * tile_fbm(n, 12, 33)
    im = Image.new('L', (n * 2, n * 2), 0)
    from PIL import ImageDraw
    acc, cov = np.zeros((n, n)), np.zeros((n, n))
    for k in range(5):
        layer = Image.new('L', (n, n), 0)
        d = ImageDraw.Draw(layer)
        for _ in range(420):
            x, y = rng.uniform(0, n, 2)
            L, a = rng.uniform(9, 20), rng.uniform(-0.7, 0.7)
            ex, ey = x + L * math.sin(a), y - L * math.cos(a)
            c = int(rng.uniform(90, 255))
            for ox in (-n, 0, n):
                for oy in (-n, 0, n):
                    d.polygon([(x - 1.5 + ox, y + oy), (x + 1.5 + ox, y + oy), (ex + ox, ey + oy)], fill=c)
        L_ = np.asarray(layer, np.float32) / 255
        acc = np.where(L_ > 0, L_, acc)
        cov = np.maximum(cov, L_ > 0)
    g = g + (blur(acc, 0.6) - 0.5) * 0.34 * blur(cov.astype(float), 0.6) - 0.08 * (1 - blur(cov.astype(float), 1.5))
    save('ground.webp', np.stack([shade, blur(mask, 0.6), shade], 2), 88)
    g = np.clip(g, 0, 1)
    save('grass.webp', np.stack([g, g, g], 2), 82)  # on its own: packed with the stones it would pick up their outlines
    s = 5.0
    nx, ny = np.clip(0.5 - gx * s, 0, 1), np.clip(0.5 + gy * s, 0, 1)
    save('groundn.webp', np.stack([nx, ny, np.clip(0.5 + h * 0.9, 0, 1)], 2), 88)


# ---------------------------------------------------------------- clouds and puffs, real volumes lit by a sun
def fluffy(seed, kind):
    rng = np.random.default_rng(seed)
    s = Sculpt()
    if kind == 'cloud':
        W = rng.uniform(2.3, 2.9)
        for i in range(17):
            u = rng.uniform(-1, 1)
            top = (1 - u * u) ** 0.7
            r = rng.uniform(0.4, 0.62) * (0.5 + 0.65 * top)
            s.add(ell((u * W, rng.uniform(-0.5, 0.5), 0.3 + rng.uniform(0, 1) ** 0.7 * 1.35 * top), r), '#ffffff', 0.12)
        for i in range(9):
            u = -1 + 2 * (i + 0.5) / 9
            s.add(ell((u * W * 1.02, 0, 0.2), (0.62, 0.5, 0.3)), '#ffffff', 0.2)
        s.relief = lambda P: 0.16 * fbm(P, 2.2, seed, 4) + 0.05 * noise3(P, 9, seed)
    else:
        s.add(ell((0, 0, 0), 0.55), '#ffffff', 0)
        for i in range(9):
            d = rng.normal(size=3)
            d /= np.linalg.norm(d)
            s.add(ell(d * 0.45, rng.uniform(0.25, 0.4)), '#ffffff', 0.1)
        s.relief = lambda P: 0.1 * fbm(P, 3.4, seed, 4) + 0.03 * noise3(P, 12, seed)
    return s


def volume_shot(s, res, size, aspect, span, at, density, samples, path):
    sc = reset()
    v, f = s.mesh(res)
    ob = mesh_object('v', v, f)
    m = bpy.data.materials.new('vol')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    p = nt.nodes.new('ShaderNodeVolumeScatter')
    p.inputs['Density'].default_value = density
    p.inputs['Anisotropy'].default_value = 0.35
    p.inputs['Color'].default_value = (0.99, 0.99, 0.99, 1)
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(p.outputs[0], o.inputs['Volume'])
    ob.data.materials.append(m)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy, sun.data.angle = 5.5, 0.3
    sun.rotation_euler = (math.radians(38), math.radians(-24), 0)
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    b = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    b.inputs[0].default_value, b.inputs[1].default_value = (0.75, 0.86, 1.0, 1), 0.62
    for x in (cam, sun):
        sc.collection.objects.link(x)
    cam.data.type, cam.data.ortho_scale = 'ORTHO', span
    cam.location = (at[0], -20, at[2])
    cam.rotation_euler = (math.radians(90), 0, 0)
    sc.camera = cam
    sc.render.film_transparent = True
    sc.render.resolution_x, sc.render.resolution_y = size, int(size * aspect)
    sc.cycles.samples, sc.cycles.use_denoising = samples, True
    sc.cycles.volume_bounces, sc.cycles.max_bounces = 10, 12
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    return shot(sc, path)


def clouds(part=None):
    ims = []
    for i in range(4):
        im = volume_shot(fluffy(20 + i, 'cloud'), 0.06, 512, 0.5, 7.2, (0, 0, 1.0), 5.5, 40, os.path.join(TMP, f'_cl{i}.png'))
        im[:, :, :3] = np.clip(im[:, :, :3] * 1.04, 0, 1)
        ims.append(im)
    save('clouds.webp', np.concatenate([np.concatenate(ims[:2], 1), np.concatenate(ims[2:], 1)], 0), 84)


def puffs():
    ims = []
    for i in range(8):
        im = volume_shot(fluffy(40 + i, 'puff'), 0.035, 128, 1.0, 2.1, (0, 0, 0), 6 - 0.4 * i, 32, os.path.join(TMP, f'_pf{i}.png'))
        ims.append(im)
    save('puffs.webp', np.concatenate([np.concatenate(ims[:4], 1), np.concatenate(ims[4:], 1)], 0), 84)


if __name__ == '__main__':
    for w in sys.argv[1:] or ['leaves', 'ground', 'clouds', 'puffs']:
        globals()[w]()
