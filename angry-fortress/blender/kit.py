"""Shared Blender tools for the game's 3D models (run headless with the `bpy` package).

Organic models are sculpted as signed-distance shapes: a list of simple volumes that melt into each
other (Sculpt), turned into a dense mesh, then reduced, unwrapped and baked (colour, ambient
occlusion, normals) onto a light mesh with one small texture. Hard things (carts, crates, signs) are
ordinary Blender meshes with bevels, baked the same way.

Blender axes: +X is forward for creatures, +Z is up. The exporter turns that into the game's axes
(+X forward, +Y up, +Z toward the camera), so Blender's -Y is the side the camera sees.
"""
import math, os, sys
import numpy as np
import bpy, bmesh, addon_utils
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'assets', '3d')
TMP = os.environ.get('BLENDER_TMP', '/tmp/dotori-blender')
os.makedirs(OUT, exist_ok=True)
RAW = os.path.join(TMP, 'glb')  # models before pack.mjs shrinks them into OUT
os.makedirs(RAW, exist_ok=True)
addon_utils.enable('cycles')
addon_utils.enable('io_scene_gltf2')


def hexc(h):
    """'#rrggbb' to linear rgb."""
    h = h.lstrip('#')
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon_utils.enable('cycles')
    addon_utils.enable('io_scene_gltf2')
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.render.threads_mode = 'AUTO'
    sc.view_settings.view_transform = 'Standard'
    return sc


# ---------------------------------------------------------------- noise
def _hash3(i, j, k, seed):
    h = (i * 374761393 + j * 668265263 + k * 2147483647 + seed * 1274126177) & 0xffffffff
    h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
    return ((h ^ (h >> 16)) & 0xffffff) / 0xffffff


def noise3(P, freq=1.0, seed=0):
    """Smooth value noise in [-1, 1]."""
    Q = np.asarray(P) * freq
    I = np.floor(Q).astype(np.int64)
    F = Q - I
    F = F * F * (3 - 2 * F)
    r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (F[:, 0] if dx else 1 - F[:, 0]) * (F[:, 1] if dy else 1 - F[:, 1]) * (F[:, 2] if dz else 1 - F[:, 2])
                r = r + w * _hash3(I[:, 0] + dx, I[:, 1] + dy, I[:, 2] + dz, seed)
    return r * 2 - 1


def fbm(P, freq=1.0, seed=0, octaves=3):
    r, a = 0, 1.0
    for o in range(octaves):
        r = r + a * noise3(P, freq * 2 ** o, seed + o * 17)
        a *= 0.5
    return r / 1.75


# ---------------------------------------------------------------- volumes
def rot(rx=0, ry=0, rz=0):
    """Rotation matrix from degrees (applied x, then y, then z)."""
    return np.array(Matrix.Rotation(math.radians(rz), 3, 'Z') @ Matrix.Rotation(math.radians(ry), 3, 'Y') @ Matrix.Rotation(math.radians(rx), 3, 'X'))


def ell(c, r, R=None):
    c, r = np.array(c, float), np.array(r if hasattr(r, '__len__') else (r, r, r), float)

    def f(P):
        q = P - c
        if R is not None:
            q = q @ R
        k0 = np.linalg.norm(q / r, axis=1)
        k1 = np.linalg.norm(q / (r * r), axis=1)
        return np.where(k1 > 1e-9, k0 * (k0 - 1) / np.maximum(k1, 1e-9), -r.min())
    f.box = (c - r.max(), c + r.max())
    return f


def cone(a, b, ra, rb):
    """Round cone: a capsule whose radius changes from ra to rb."""
    a, b = np.array(a, float), np.array(b, float)
    d = b - a
    L2 = max(1e-9, d @ d)

    def f(P):
        t = np.clip(((P - a) @ d) / L2, 0, 1)
        return np.linalg.norm(P - a - t[:, None] * d, axis=1) - (ra + (rb - ra) * t)
    m = max(ra, rb)
    f.box = (np.minimum(a, b) - m, np.maximum(a, b) + m)
    return f


def box(c, h, r=0.02, R=None):
    c, h = np.array(c, float), np.array(h, float)

    def f(P):
        q = P - c
        if R is not None:
            q = q @ R
        q = np.abs(q) - (h - r)
        return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(axis=1), 0) - r
    m = np.linalg.norm(h)
    f.box = (c - m, c + m)
    return f


def torus(c, R0, r, R=None):
    c = np.array(c, float)

    def f(P):
        q = P - c
        if R is not None:
            q = q @ R
        return np.hypot(np.hypot(q[:, 0], q[:, 1]) - R0, q[:, 2]) - r
    f.box = (c - R0 - r, c + R0 + r)
    return f


def curve(pts, radii, n=24, squash=1.0):
    """A tube along a smooth curve through pts, its radius running through radii. f.t holds where
    along it (0..1) the last evaluated points were nearest."""
    pts, radii = np.array(pts, float), np.array(radii, float)
    m = len(pts)
    us = np.linspace(0, m - 1, n)
    C, Rr = [], []
    for u in us:
        i = min(int(u), m - 2)
        t = u - i
        p0, p1, p2, p3 = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, m - 1)]
        C.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
        s = t * t * (3 - 2 * t)
        Rr.append(radii[i] * (1 - s) + radii[i + 1] * s)
    C, Rr = np.array(C), np.array(Rr)

    def f(P, want_t=False):
        best = np.full(len(P), 1e9)
        tt = np.zeros(len(P))
        for i in range(n - 1):
            a, d = C[i], C[i + 1] - C[i]
            t = np.clip(((P - a) @ d) / max(1e-9, d @ d), 0, 1)
            q = P - a - t[:, None] * d
            if squash != 1.0:
                q = q * np.array([1, 1 / squash, 1])
            v = np.linalg.norm(q, axis=1) - (Rr[i] + (Rr[i + 1] - Rr[i]) * t)
            k = v < best
            best[k] = v[k]
            tt[k] = (i + t[k]) / (n - 1)
        return (best, tt) if want_t else best
    f.box = (C.min(0) - Rr.max(), C.max(0) + Rr.max())
    f.pts = C
    return f


def smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


class Sculpt:
    """Volumes melted together: add(volume, colour, k = how softly it joins, tag = body part)."""

    def __init__(self):
        self.items = []
        self.cuts = []
        self.paint = []   # f(P, N, C) -> C, run over the finished colours
        self.relief = None  # f(P) -> height added to the surface

    def add(self, fn, color, k=0.05, tag='body', edge=0.012):
        self.items.append((fn, hexc(color) if isinstance(color, str) else np.array(color), k, tag, edge))
        return self

    def cut(self, fn, k=0.02, color=None):
        self.cuts.append((fn, k, None if color is None else hexc(color)))
        return self

    def dist(self, P, detail=True):
        d = None
        for fn, _, k, _, _ in self.items:
            v = fn(P)
            d = v if d is None else smin(d, v, k)
        for fn, k, _ in self.cuts:
            d = -smin(-d, fn(P), k)
        if detail and self.relief is not None:
            d = d - self.relief(P)
        return d

    def bounds(self, pad=0.08):
        lo = np.min([i[0].box[0] for i in self.items], axis=0) - pad
        hi = np.max([i[0].box[1] for i in self.items], axis=0) + pad
        return lo, hi

    def tags(self, P):
        """How much each body part owns each point (soft): {tag: weight}."""
        W = {}
        for fn, _, _, tag, _ in self.items:
            w = np.exp(-np.clip(fn(P), -0.2, 1) / 0.045)
            W[tag] = np.maximum(W.get(tag, 0), w)
        s = sum(W.values())
        return {t: w / s for t, w in W.items()}

    def color(self, P, N):
        num, den = 0, 0
        for fn, c, _, _, e in self.items:
            w = np.exp(-np.clip(fn(P), -0.05, 1.5) / e)
            num = num + w[:, None] * c
            den = den + w
        C = num / den[:, None]
        for fn, _, c in self.cuts:
            if c is not None:
                w = np.clip(1 - np.abs(fn(P)) / 0.012, 0, 1)[:, None]
                C = C * (1 - w) + c * w
        for f in self.paint:
            C = f(P, N, C)
        return C

    def mesh(self, res=0.02, bounds=None):
        from skimage.measure import marching_cubes
        lo, hi = bounds or self.bounds()
        n = np.ceil((hi - lo) / res).astype(int) + 1
        ax = [lo[i] + np.arange(n[i]) * res for i in range(3)]
        X, Y = np.meshgrid(ax[0], ax[1], indexing='ij')
        vol = np.empty(n, np.float32)
        layer = np.stack([X.ravel(), Y.ravel(), np.zeros(X.size)], 1)
        step = max(1, 400000 // X.size)
        for k in range(0, n[2], step):
            zs = ax[2][k:k + step]
            P = np.concatenate([np.column_stack([layer[:, 0], layer[:, 1], np.full(len(layer), z)]) for z in zs])
            vol[:, :, k:k + step] = np.moveaxis(self.dist(P).reshape(len(zs), n[0], n[1]), 0, 2)
        v, f, _, _ = marching_cubes(vol, 0.0, spacing=(res,) * 3)
        v = v + lo
        return v, f[:, ::-1]

    def normals(self, P, e=0.006, detail=False):
        g = np.stack([self.dist(P + d, detail) - self.dist(P - d, detail) for d in np.eye(3) * e], 1)
        return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)

    def object(self, name, res=0.02):
        v, f = self.mesh(res)
        N = self.normals(v, detail=True)
        C = self.color(v, N)
        return mesh_object(name, v, f, C)


def mesh_object(name, v, f, colors=None, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata(np.asarray(v).tolist(), [], np.asarray(f).tolist() if not isinstance(f, list) else f)
    me.update()
    if smooth:
        me.shade_smooth()
    if colors is not None:
        a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        c = np.concatenate([np.clip(colors, 0, 1), np.ones((len(colors), 1))], 1).astype(np.float32)
        a.data.foreach_set('color', c.ravel())
        me.color_attributes.active_color = a
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    # outward normals, whichever way round the faces came
    bm = bmesh.new()
    bm.from_mesh(me)
    if bm.calc_volume(signed=True) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.to_mesh(me)
    bm.free()
    return ob


# ---------------------------------------------------------------- objects
def active(ob, others=()):
    bpy.ops.object.select_all(action='DESELECT')
    for o in (*others, ob):
        o.select_set(True)
    bpy.context.view_layer.objects.active = ob


def modify(ob, kind, **kw):
    m = ob.modifiers.new(kind.lower(), kind)
    for k, v in kw.items():
        setattr(m, k, v)
    active(ob)
    bpy.ops.object.modifier_apply(modifier=m.name)
    return ob


def tris(ob):
    ob.data.calc_loop_triangles()
    return len(ob.data.loop_triangles)


def join(obs, name=None):
    active(obs[0], obs[1:])
    if len(obs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    if name:
        ob.name = ob.data.name = name
    return ob


def copy(ob, name=None):
    o = ob.copy()
    o.data = ob.data.copy()
    if name:
        o.name = o.data.name = name
    bpy.context.scene.collection.objects.link(o)
    return o


def reduce_to(ob, target, name=None):
    """A light copy of a dense mesh."""
    lo = copy(ob, name or ob.name + '_lo')
    n = tris(lo)
    if n > target:
        modify(lo, 'DECIMATE', ratio=target / n)
    lo.data.shade_smooth()
    return lo


def unwrap(ob, angle=66, margin=0.01):
    active(ob)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=margin, area_weight=0.6)
    bpy.ops.object.mode_set(mode='OBJECT')


def vcol_material(name='vcol', rough=0.75, emit=False):
    """A material that shows the mesh's own vertex colours."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    a = nt.nodes.new('ShaderNodeVertexColor')
    a.layer_name = 'Col'
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    if emit:
        s = nt.nodes.new('ShaderNodeEmission')
        nt.links.new(a.outputs[0], s.inputs[0])
    else:
        s = nt.nodes.new('ShaderNodeBsdfPrincipled')
        s.inputs['Roughness'].default_value = rough
        nt.links.new(a.outputs[0], s.inputs['Base Color'])
        g = nt.nodes.new('ShaderNodeMapRange')
        g.inputs['To Min'].default_value, g.inputs['To Max'].default_value = 0.85, rough
        nt.links.new(a.outputs[1], g.inputs[0])
        nt.links.new(g.outputs[0], s.inputs['Roughness'])
    nt.links.new(s.outputs[0], out.inputs[0])
    return m


def image_material(name, color, normal=None, rough=0.8):
    """What the game gets: one colour picture, and maybe a normal picture."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    bs.inputs['Roughness'].default_value = rough
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = color
    nt.links.new(t.outputs[0], bs.inputs['Base Color'])
    if normal is not None:
        tn = nt.nodes.new('ShaderNodeTexImage')
        tn.image = normal
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(tn.outputs[0], nm.inputs['Color'])
        nt.links.new(nm.outputs[0], bs.inputs['Normal'])
    return m


def img_to_np(im):
    a = np.empty(im.size[0] * im.size[1] * 4, np.float32)
    im.pixels.foreach_get(a)
    return a.reshape(im.size[1], im.size[0], 4)


def np_to_img(name, a, srgb=True):
    im = bpy.data.images.new(name, a.shape[1], a.shape[0], alpha=False, float_buffer=False)
    im.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    if a.shape[2] == 3:
        a = np.concatenate([a, np.ones(a.shape[:2] + (1,), a.dtype)], 2)
    im.pixels.foreach_set(a.astype(np.float32).ravel())
    im.pack()
    return im


def bake(low, highs, size=512, extrude=0.03, ao=0.75, ao_dist=0.6, samples=24, normal=True, name=None, others=()):
    """Bakes the dense meshes' colours, shade between their parts and bumps onto the light mesh and
    gives it a finished material. `others` also cast shade while baking."""
    sc = bpy.context.scene
    name = name or low.name
    if not low.data.uv_layers:
        unwrap(low)
    sc.render.bake.use_selected_to_active = True
    sc.render.bake.cage_extrusion = extrude
    sc.render.bake.max_ray_distance = extrude * 2.5
    sc.render.bake.margin = max(4, size // 64)
    sc.cycles.samples = 1
    emit = vcol_material(name + '_emit', emit=True)
    keep = [list(h.data.materials) for h in highs]
    for h in highs:
        h.data.materials.clear()
        h.data.materials.append(emit)
    bm = bpy.data.materials.new(name + '_bake')
    bm.use_nodes = True
    node = bm.node_tree.nodes.new('ShaderNodeTexImage')
    bm.node_tree.nodes.active = node
    low.data.materials.clear()
    low.data.materials.append(bm)
    hidden = [o for o in sc.objects if o.type == 'MESH' and o not in highs and o is not low and o not in others]
    was = [o.hide_render for o in hidden]
    for o in hidden:
        o.hide_render = True

    def one(kind, samples_=1):
        im = bpy.data.images.new(f'{name}_{kind}', size, size, float_buffer=True)
        im.colorspace_settings.name = 'Non-Color'
        node.image = im
        sc.cycles.samples = samples_
        active(low, highs)
        kw = {'normal_space': 'TANGENT'} if kind == 'NORMAL' else {}
        bpy.ops.object.bake(type=kind, use_clear=True, **kw)
        return img_to_np(im)[:, :, :3].copy()
    col = one('EMIT')
    if ao > 0:
        w = sc.world or bpy.data.worlds.new('w')
        sc.world = w
        w.light_settings.distance = ao_dist
        a = one('AO', samples)[:, :, :1]
        # shade that warms as it darkens, like light bouncing in fur and wood
        k = 1 - ao * (1 - a)
        col = col * np.concatenate([k ** 0.86, k, k ** 1.06], 2)
    cim = np_to_img(name + '_c', to_srgb(col))
    nim = np_to_img(name + '_n', one('NORMAL'), srgb=False) if normal else None
    low.data.materials.clear()
    low.data.materials.append(image_material(name, cim, nim))
    for h, ms in zip(highs, keep):
        h.data.materials.clear()
        for m in ms:
            h.data.materials.append(m)
    for o, h in zip(hidden, was):
        o.hide_render = h
    return low


# ---------------------------------------------------------------- looking and saving
def preview(path, obs=None, eye=(3, -4, 2), at=(0, 0, 0.8), size=(640, 640), lens=50, samples=24, bg='#a9d4f2'):
    sc = bpy.context.scene
    w = sc.world or bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    bgn = next((n for n in w.node_tree.nodes if n.type == 'BACKGROUND'), None)
    if bgn is None:
        bgn = w.node_tree.nodes.new('ShaderNodeBackground')
        o = w.node_tree.nodes.new('ShaderNodeOutputWorld')
        w.node_tree.links.new(bgn.outputs[0], o.inputs[0])
    bgn.inputs[0].default_value = (*hexc(bg), 1)
    bgn.inputs[1].default_value = 0.75
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.4
    sun.data.angle = 0.12
    sun.data.color = (1, 0.93, 0.82)
    sun.rotation_euler = (math.radians(38), math.radians(-8), math.radians(28))
    for o in (cam, sun):
        sc.collection.objects.link(o)
    cam.location = eye
    cam.rotation_euler = (Vector(at) - Vector(eye)).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = lens
    sc.camera = cam
    if obs is not None:
        for o in sc.objects:
            if o.type == 'MESH':
                o.hide_render = o not in obs
    for o in sc.objects:
        if o.type == 'MESH' and not o.data.materials and 'Col' in o.data.color_attributes:
            o.data.materials.append(vcol_material())
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.image_settings.file_format = 'PNG'
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    for o in (cam, sun):
        bpy.data.objects.remove(o)


def export(path, obs, anims=False, normals=True):
    active(obs[0], obs[1:])
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
        export_animations=anims, export_image_format='AUTO', export_materials='EXPORT',
        export_normals=normals, export_tangents=False, export_extras=True, export_skins=True,
        **({'export_animation_mode': 'ACTIONS', 'export_optimize_animation_size': True, 'export_force_sampling': True} if anims else {}))
    print('wrote', path, os.path.getsize(path) // 1024, 'KB')


# ---------------------------------------------------------------- sets: many things, one picture
class Kit:
    """Things baked together onto one picture: add(name, sculpt, budget, detail, res), then make()."""

    def __init__(self, name):
        self.name, self.things = name, []

    def add(self, name, sc, budget=500, res=0.014, detail=1.0, tint=False):
        self.things.append((name, sc, budget, res, detail, tint))
        return self

    def make(self, size=1024, ao=0.8, ao_dist=0.4, samples=24, normal=True, extrude=0.02, margin=0.004):
        his, los, x = [], [], 0.0
        for name, sc, budget, res, detail, _ in self.things:
            v, f = sc.mesh(res)
            N = sc.normals(v, detail=True)
            hi = mesh_object(name + '_hi', v, f, sc.color(v, N))
            lo = reduce_to(hi, budget, name)
            w = v.max(0) - v.min(0)
            at = x - v.min(0)[0]
            x += w[0] + 1.2
            hi.location.x = lo.location.x = at
            los.append((lo, at, detail))
            his.append(hi)
        bpy.context.view_layer.update()
        # unwrap everything together, giving each thing as much of the picture as its detail asks for
        tags = []
        for i, (lo, at, detail) in enumerate(los):
            active(lo)
            bpy.ops.object.transform_apply(location=True)
            g = lo.vertex_groups.new(name=f'k{i}')
            g.add(range(len(lo.data.vertices)), 1, 'REPLACE')
            for v in lo.data.vertices:
                v.co = Vector((at, 0, 0)) + (v.co - Vector((at, 0, 0))) * detail
            tags.append(len(lo.data.vertices))
        one = join([l[0] for l in los], self.name)
        unwrap(one, 62, margin)
        o = 0
        for (lo, at, detail), n in zip(los, tags):
            for v in one.data.vertices[o:o + n]:
                v.co = Vector((at, 0, 0)) + (v.co - Vector((at, 0, 0))) / detail
            o += n
        one.data.update()
        bake(one, his, size, extrude=extrude, ao=ao, ao_dist=ao_dist, samples=samples, normal=normal, name=self.name)
        for h in his:
            bpy.data.objects.remove(h)
        # take them apart again
        out, o = [], 0
        for (name, *_), at, n in zip(self.things, [l[1] for l in los], tags):
            c = copy(one, name)
            bm = bmesh.new()
            bm.from_mesh(c.data)
            bm.verts.ensure_lookup_table()
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if not (o <= v.index < o + n)], context='VERTS')
            bmesh.ops.translate(bm, verts=bm.verts, vec=(-at, 0, 0))
            bm.to_mesh(c.data)
            bm.free()
            c.vertex_groups.clear()
            for a in list(c.data.color_attributes):
                c.data.color_attributes.remove(a)
            o += n
            out.append(c)
        bpy.data.objects.remove(one)
        print(self.name, {c.name: tris(c) for c in out})
        return out


def sheet(obs, path, cols=6, cell=260, eye=(1.6, -2.4, 1.3), samples=8, lens=60):
    """A contact sheet: each object on its own, framed to its size."""
    from PIL import Image
    ims = []
    for i, o in enumerate(obs):
        P = np.array([v.co for v in o.data.vertices])
        c = (P.min(0) + P.max(0)) / 2
        r = np.linalg.norm(P - c, axis=1).max()
        f = os.path.join(TMP, f'_s{os.getpid()}.png')
        d = np.array(eye) / np.linalg.norm(eye)
        preview(f, [o], eye=tuple(c + d * r * lens / 60 * 4.0), at=tuple(c), size=(cell, cell), lens=lens, samples=samples)
        ims.append(Image.open(f).convert('RGB'))
    H = (len(ims) + cols - 1) // cols
    out = Image.new('RGB', (min(cols, len(ims)) * cell, H * cell))
    for i, im in enumerate(ims):
        out.paste(im, (i % cols * cell, i // cols * cell))
    out.save(path)


# ---------------------------------------------------------------- surfaces
def grain(P, ax, seed=0, freq=1.0):
    """Wood figure running along axis ax: returns (lines 0..1, soft variation -1..1)."""
    s = np.ones(3) * freq
    s[ax] *= 0.09
    a = noise3(P * s, 9, seed) * 1.6 + noise3(P * s, 26, seed + 5) * 0.55
    return 0.5 + 0.5 * np.sin(a * 9), noise3(P * s, 5, seed + 9)


def woody(sc, ax, base, dark, seed=0, deep=0.006, freq=1.0, amount=0.5, light=None):
    """Gives a sculpt a carved wood surface."""
    b, d = hexc(base) if isinstance(base, str) else base, hexc(dark) if isinstance(dark, str) else dark

    def relief(P):
        l, _ = grain(P, ax, seed, freq)
        return (l - 0.5) * deep
    sc.relief = relief

    def paint(P, N, C):
        l, v = grain(P, ax, seed, freq)
        k = np.clip((1 - l) * amount + v * 0.15, 0, 1)[:, None]
        m = np.linalg.norm(C - b, axis=1)[:, None] < 0.12
        return np.where(m, C * (1 - k) + d * k, C)
    sc.paint.append(paint)
    return sc


def speckle(sc, freq=20, amount=0.12, bump=0.004, seed=0):
    """Mottled surface: stone, clay, fruit."""
    old = sc.relief
    sc.relief = lambda P: fbm(P, freq * 0.5, seed) * bump * 2 + (old(P) if old else 0)
    sc.paint.append(lambda P, N, C: C * (1 + amount * (fbm(P, freq, seed + 3)))[:, None])
    return sc
