# The pair of sneakers on the rug (tools/room-site/play/sneakers.js). Original low-tops, no logos: cream canvas, a teal heel and
# eyelet strip, an amber pull tab, a gum sole. One right shoe is made here; the site mirrors it for the left.
#   "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup --python tools/room-build/sneakers/sneakers_run.py
#   node tools/room-build/pets/pets_compress.mjs art-source/sneakers/sneaker_raw.glb assets/models/sneaker.glb     (from tools/checks)
# PREVIEW=1 also draws it to tmp/sneakers/. Metres, Blender axes: the toe points to +y, the outer side is +x, the sole is at z 0.
# Every vertex carries its colour (rgb, linear) and how open it is to the room's light (alpha: 0 in a deep crease, 1 in the open).
import bpy, sys, os, json, struct, math
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
HERE = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
g = {'bpy': bpy, 'Vector': Vector, 'pets_scene': lambda: bpy.context.scene}
exec(open(os.path.join(HERE, '..', 'pets', 'pets_sculpt.py'), encoding='utf-8').read(), g)   # the pets' sculpting kit: Sculpt, spline
# what the kit's mesh() needs from pets_build.py
def mesh_from(ob):
    dg = bpy.context.evaluated_depsgraph_get(); dg.update(); return bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
g['mesh_from'] = mesh_from
Sculpt = g['Sculpt']; VOX = .0015
LO, HI = (-.06, -.155, -.002), (.06, .158, .135)

def lin(h): v = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]; return np.array([x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in v], np.float32)
CREAM, TEAL, AMBER, GUM, LINING, LACE, TOE = map(lin, ('#dfd2b8', '#1f6a66', '#d98b34', '#a8713c', '#b9a583', '#f0e8d8', '#eee5d3'))

# the outline of the sole (a right foot), smoothed
OUT = [(0, -.140), (.025, -.134), (.036, -.112), (.036, -.07), (.034, -.03), (.037, .01), (.045, .05), (.048, .08), (.043, .111), (.028, .135), (.006, .146), (-.017, .142), (-.035, .124), (-.043, .095), (-.042, .06), (-.034, .02), (-.029, -.02), (-.031, -.06), (-.034, -.102), (-.024, -.133)]
def smooth_loop(P, per=8):
    n = len(P); out = []
    for i in range(n):
        q = [np.array(P[(i + k - 1) % n]) for k in range(4)]
        for j in range(per): t = j / per; out.append((-.5 * t + t * t - .5 * t ** 3) * q[0] + (1 - 2.5 * t * t + 1.5 * t ** 3) * q[1] + (.5 * t + 2 * t * t - 1.5 * t ** 3) * q[2] + (-.5 * t * t + .5 * t ** 3) * q[3])
    return np.array(out, np.float32)
LOOP = smooth_loop(OUT)
def d2(X, Y):   # signed distance to the outline, in the plane
    d = np.full(X.shape, 9., np.float32); inside = np.zeros(X.shape, bool)
    for a, b in zip(LOOP, np.roll(LOOP, -1, 0)):
        ab = b - a; t = np.clip(((X - a[0]) * ab[0] + (Y - a[1]) * ab[1]) / (ab @ ab), 0, 1); d = np.minimum(d, (X - a[0] - t * ab[0]) ** 2 + (Y - a[1] - t * ab[1]) ** 2)
        c = (a[1] > Y) != (b[1] > Y); inside ^= c & (X < a[0] + (Y - a[1]) / (b[1] - a[1] if b[1] != a[1] else 1e-9) * ab[0])
    return np.where(inside, -1, 1) * np.sqrt(d)
def smax(a, b, k): h = np.maximum(k - np.abs(a - b), 0) / k; return np.maximum(a, b) + h * h * k * .25
def big(*a):
    m = a[0]
    for x in a[1:]: m = np.maximum(m, x)
    return m
def smin(a, b, k): return -smax(-a, -b, k)
Yk = [-.145, -.125, -.095, -.06, -.02, .01, .04, .075, .105, .13, .15]
prof = lambda y, v: np.interp(y, Yk, v).astype(np.float32)
H_ = [.101, .099, .088, .079, .083, .092, .086, .068, .054, .044, .034]   # the top line: heel tab, the dip at the ankle, the tongue's root, down to the toe
CX = lambda y: np.interp(y, [-.14, -.05, .05, .1, .146], [0, .002, .002, .001, -.004])
toe_up = lambda y: .009 * np.clip((y - .085) / .06, 0, 1) ** 2   # the toe lifts off the floor a little

def grid():
    s = Sculpt(LO, HI, VOX); ax = [(np.arange(s.n[i], dtype=np.float32) * s.v + s.lo[i]) for i in range(3)]
    X2, Y2 = np.meshgrid(ax[0], ax[1], indexing='ij'); return s, X2[:, :, None], Y2[:, :, None], ax[2][None, None, :], d2(X2, Y2)[:, :, None]

def sole(part):
    s, X, Y, Z, D = grid(); top = .027 + .005 * np.clip(-Y / .12, 0, 1) + .011 * np.clip((Y - .1) / .046, 0, 1) ** 1.5   # thicker under the heel, a bumper up the toe
    side = D - .0035 + .0015 * np.cos(np.clip((Z - toe_up(Y)) / top, 0, 1) * math.pi * 2)   # a faint waist
    s.d = smax(side, np.maximum(Z - top, toe_up(Y) - Z), .006); cut = toe_up(Y) + .0115; s.d = np.maximum(s.d, Z - cut if part == 'gum' else cut - .0008 - Z)
    if part == 'gum':
     for y in np.arange(-.125, .13, .0105): s._put((slice(None),) * 3, np.maximum(np.abs(Y - y) - .0016, Z - toe_up(Y) - .0028), .001, True)   # the tread's grooves, seen as notches along the edge
    return s

def upper_field(off=0.0):
    s, X, Y, Z, D = grid(); H = prof(Y, H_); z = np.clip((Z - .024) / .08, 0, 1.3); lean = .0025 + .011 * z ** 1.4 * np.clip(1.3 - np.abs(Y) / .2, .5, 1) - .002 * np.sin(np.clip(z, 0, 1) * math.pi)
    k = np.interp(Y, [-.06, .0, .06, .12], [.008, .012, .05, .062]).astype(np.float32)   # a crisp collar, a round toe box
    return s, X, Y, Z, D, H, smax(D + lean + off, Z - H, k)

def upper():
    s, X, Y, Z, D, H, f = upper_field(); u = np.abs(X - CX(Y))
    s.d = np.maximum(f, .020 - Z)
    wall = .0052; inner = smax(D + .0025 + .011 * np.clip((Z - .024) / .08, 0, 1.3) ** 1.4 + wall, .034 - Z, .01)   # the room for the foot
    s.d = smax(s.d, -np.maximum(inner, Y - .012), .005)
    slot = np.interp(Y, [-.01, .012, .072, .082], [.03, .021, .0125, .004]).astype(np.float32)   # the throat, narrowing to the toe
    s.d = smax(s.d, -big(u - slot, H - .0105 - Z, Y - .081, -.02 - Y), .004)
    lean = .0025 + .011 * np.clip((Z - .024) / .08, 0, 1.3) ** 1.4; lip = smax(np.abs(D + lean + .0028) - .0042, np.abs(Z - H + .0045) - .0045, .005); s.d = smin(s.d, np.maximum(lip, Y - .002), .004)   # the padded collar
    return s

def panel(where, lift=.0015, k=.0012):
    """a piece of cloth sewn on the outside: the upper's own surface, a millimetre thick, inside the region where(X, Y, Z, H) < 0"""
    s, X, Y, Z, D, H, f = upper_field(); s.d = smax(np.abs(f) - lift, big(where(X, Y, Z, H), .024 - Z), k); return s
heel_r = lambda X, Y, Z, H: big(Y + .066 - .5 * (Z - .03) + 9 * np.maximum(Z - .06, 0) ** 2 * 4, Z - H + .0125)
toe_r = lambda X, Y, Z, H: .086 - 9 * (X - .001) ** 2 - Y
def eye_r(X, Y, Z, H):   # the strip with the lace holes, round the throat
    u = np.abs(X - CX(Y)); w = np.interp(Y, [-.005, .012, .072, .085], [.037, .034, .0245, .012]).astype(np.float32); slot = np.interp(Y, [-.01, .012, .072, .082], [.03, .021, .0125, .004]).astype(np.float32)
    return big(u - w, slot - .001 - u, Y - .0835, .0005 - Y, H - .034 - Z)

def tongue():
    s = Sculpt(LO, HI, VOX)
    s.flap([((.002, .078, .060), .010, .0028, (0, .35, 1)), ((.002, .05, .0735), .015, .0032, (0, .45, 1)), ((.002, .018, .0855), .0195, .0036, (0, .5, 1)), ((.002, -.006, .101), .021, .0042, (0, .8, .7)), ((.002, -.017, .119), .0185, .0042, (0, 1, .3))], .003); return s

def laces(top):
    s = Sculpt(LO, HI, .0011); r = .0021; rows = [(.0665, .0165), (.0535, .019), (.0405, .0215), (.0275, .024), (.0145, .0265)]
    def over(a, b, lift, n=9):
        pts = []
        for i in range(n):
            t = i / (n - 1); x, y = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t; edge = min(t, 1 - t) * 2
            pts.append(((x, y, max(top(x, y), top(x + .004, y), top(x - .004, y)) + lift * min(1, edge * 5) + .0004), r))
        for (p, ra), (q, rb) in zip(pts, pts[1:]):   # flat laces: two strands side by side
            for o in (-.0016, .0016): s.cone((p[0], p[1] + o, p[2]), (q[0], q[1] + o, q[2]), ra * .82, rb * .82, .002)
    for i, (y, w) in enumerate(rows):
        over((.002 - w, y), (.002 + w, y), .0016)
        if i: py, pw = rows[i - 1]; over((.002 - pw, py), (.002 + w, y), .0032); over((.002 + pw, py), (.002 - w, y), .0042)
    y, w = rows[-1]; c = Vector((.002, y - .003, top(.002, y) + .0075)); s.ell(c, (.0055, .0042, .0036), None, .002)   # the knot and the bow
    for sd in (-1, 1):
        L = [c, c + Vector((sd * .014, .003, .008)), c + Vector((sd * .030, .0075, .004)), c + Vector((sd * .0365, .004, -.008)), c + Vector((sd * .029, -.002, -.009)), c + Vector((sd * .013, -.002, -.001)), c]
        P = g['spline']([(Vector(p), .0021) for p in L], 5); s.chain([(tuple(p), q) for p, q in P], .001)
        E = g['spline']([(Vector(p), .0019) for p in (c, c + Vector((sd * .012, .012, .003)), c + Vector((sd * .0235, .024, -.009)), c + Vector((sd * .0285, .031, -.021)))], 5); s.chain([(tuple(p), q) for p, q in E], .001)
    return s

def tab():
    s = Sculpt(LO, HI, VOX); s.flap([((0, -.1365, .074), .0065, .0016, (0, -1, .1)), ((0, -.1385, .092), .0065, .0018, (0, -1, .1)), ((0, -.1385, .108), .0062, .0018, (0, -1, 0)), ((0, -.131, .1125), .006, .0017, (0, -.2, 1)), ((0, -.1255, .103), .006, .0016, (0, 1, .2))], .002); return s

# ------------------------------------------------------------------ the meshes, their colours, and how open each point is
up = upper(); tg = tongue(); both = np.minimum(up.d, tg.d)
def top(x, y):   # the highest point of the shoe at x, y
    i = int(round((x - up.lo[0]) / up.v)); j = int(round((y - up.lo[1]) / up.v)); c = np.nonzero(both[i, j] < 0)[0]; return float(c[-1] * up.v + up.lo[2]) if len(c) else .05
flat = lambda c: lambda P, N: np.tile(c, (len(P), 1))
class Band:   # the teal line round the sole: a narrow ribbon laid on its side, so its edges stay sharp
    def mesh(self, faces, keep=None):
        P, N, F = [], [], []; L = smooth_loop(OUT, 7); tn = np.roll(L, -1, 0) - np.roll(L, 1, 0); nr = np.stack([tn[:, 1], -tn[:, 0]], 1); nr /= np.linalg.norm(nr, axis=1, keepdims=True); nr *= np.sign((nr * (L - L.mean(0))).sum(1).mean())
        for (x, y), (nx, ny) in zip(L, nr):
            zt = .027 + .005 * min(1, max(0, -y / .12)) + .011 * min(1, max(0, (y - .1) / .046)) ** 1.5 - .0085
            for dz in (-.0016, .0016): P.append((x + nx * .0049, y + ny * .0049, zt + dz)); N.append((nx, ny, 0))
        n = len(L)
        for k in range(n): a, b = 2 * k, 2 * ((k + 1) % n); F += [(a, b, b + 1), (a, b + 1, a + 1)]
        p = np.array(P); t = F[0]; nn = np.cross(p[t[1]] - p[t[0]], p[t[2]] - p[t[0]])
        if nn @ np.array(N[0]) < 0: F = [(a, c, b) for a, b, c in F]
        return P, F, N
def tip():
    s = tongue(); ax = (np.arange(s.n[2], dtype=np.float32) * s.v + s.lo[2])[None, None, :]; s.d = np.maximum(s.d - .0007, .1065 - ax); return s
def c_upper(P, N):   # cream outside, a darker lining inside
    dd = d2(P[:, 0], P[:, 1]); H = prof(P[:, 1], H_); inside = (P[:, 1] < .02) & (dd < -.0062 - .011 * np.clip((P[:, 2] - .024) / .08, 0, 1.3) ** 1.4) & (P[:, 2] < H - .0015); return np.where(inside[:, None], LINING, CREAM)
PARTS = [('gum', sole('gum'), 1900, flat(GUM)), ('sole', sole('top'), 1500, flat(TOE)), ('band', Band(), 0, flat(TEAL)), ('upper', up, 3400, c_upper), ('heel', panel(heel_r), 1000, flat(TEAL)), ('toe', panel(toe_r), 1000, flat(TOE)), ('eyes', panel(eye_r), 1000, flat(TEAL)),
         ('tongue', tg, 600, flat(CREAM)), ('tip', tip(), 260, flat(AMBER)), ('laces', laces(top), 3000, flat(LACE)), ('tab', tab(), 260, flat(AMBER))]
V, T, N, C = [], [], [], []
for name, s, faces, col in PARTS:
    p, t, n = s.mesh(faces); P = np.array(p, np.float32); Nn = np.array(n, np.float32); o = sum(len(x) for x in V); V.append(P); N.append(Nn); C.append(col(P, Nn).astype(np.float32)); T.append(np.array(t, np.int64) + o); print('PART', name, len(P), len(t), flush=True)
V, N, C, T = map(np.concatenate, (V, N, C, T))
tree = BVHTree.FromPolygons(V.tolist() + [(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0)], T.tolist() + [(len(V), len(V) + 1, len(V) + 2), (len(V), len(V) + 2, len(V) + 3)])
rng = np.random.default_rng(3); R = rng.standard_normal((72, 3)); R /= np.linalg.norm(R, axis=1, keepdims=True); ao = np.zeros(len(V), np.float32)
for i in range(len(V)):
    n = Vector(N[i].tolist()); o = Vector(V[i].tolist()) + n * .0012; hit = 0.; tot = 0.
    for r in R:
        d = Vector(r.tolist()); c = d.dot(n)
        if c < 0: d = -d; c = -c
        h = tree.ray_cast(o, d, .11); tot += c
        if h[0] is not None: hit += c * (1 - h[3] / .11) ** .7
    ao[i] = 1 - hit / tot
print('TOTAL', len(V), 'vertices', len(T), 'triangles; light', round(float(ao.min()), 2), round(float(ao.mean()), 2), flush=True)

# a plain GLB: position, normal, colour (rgb) with the openness in alpha; y up, so the toe points to -z
def glb(path):
    q = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1).astype('<f4'); col = np.concatenate([C, ao[:, None]], 1).astype('<f4'); idx = T.astype('<u4').ravel(); bins = [q(V).tobytes(), q(N).tobytes(), col.tobytes(), idx.tobytes()]
    views, off = [], 0
    for k, b in enumerate(bins): views.append({'buffer': 0, 'byteOffset': off, 'byteLength': len(b), 'target': 34963 if k == 3 else 34962}); off += len(b)
    acc = [{'bufferView': 0, 'componentType': 5126, 'count': len(V), 'type': 'VEC3', 'min': q(V).min(0).tolist(), 'max': q(V).max(0).tolist()}, {'bufferView': 1, 'componentType': 5126, 'count': len(V), 'type': 'VEC3'}, {'bufferView': 2, 'componentType': 5126, 'count': len(V), 'type': 'VEC4'}, {'bufferView': 3, 'componentType': 5125, 'count': len(idx), 'type': 'SCALAR'}]
    j = {'asset': {'version': '2.0', 'generator': 'sneakers_run.py'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'name': 'sneaker', 'mesh': 0}], 'meshes': [{'name': 'sneaker', 'primitives': [{'attributes': {'POSITION': 0, 'NORMAL': 1, 'COLOR_0': 2}, 'indices': 3, 'material': 0}]}], 'materials': [{'name': 'sneaker'}], 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': off}]}
    js = json.dumps(j).encode(); js += b' ' * (-len(js) % 4); data = b''.join(bins); os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f: f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(data)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(data), b'BIN\0') + data)
glb(os.path.join(REPO, 'art-source', 'sneakers', 'sneaker_raw.glb'))

if os.environ.get('PREVIEW'):
    me = bpy.data.meshes.new('shoe'); me.from_pydata(V.tolist(), [], T.tolist()); me.update(); me.normals_split_custom_set_from_vertices(N.tolist()); a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([C * (.35 + .65 * ao[:, None]), np.ones((len(C), 1))], 1).astype(np.float32).ravel())
    ob = bpy.data.objects.new('shoe', me); sc = bpy.context.scene; sc.collection.objects.link(ob); m = bpy.data.materials.new('m'); m.use_nodes = True; nt = m.node_tree; bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); at = nt.nodes.new('ShaderNodeVertexColor'); at.layer_name = 'Col'; nt.links.new(at.outputs['Color'], bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = .8; me.materials.append(m)
    for en, sz, loc in ((9, .6, (.5, .5, .8)), (4, .8, (-.6, -.2, .6))): l = bpy.data.lights.new('l', 'AREA'); l.energy = en; l.size = sz; lo = bpy.data.objects.new('l', l); lo.location = loc; lo.rotation_euler = (Vector((0, 0, .04)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(lo)
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND').inputs[0].default_value = (.4, .4, .42, 1)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 60; sc.render.resolution_x = 640; sc.render.resolution_y = 480
    try: sc.render.engine = 'CYCLES'; sc.cycles.samples = 24
    except TypeError: pass
    out = os.path.join(REPO, 'tmp', 'sneakers'); os.makedirs(out, exist_ok=True)
    for nm, loc in (('side', (.62, .1, .2)), ('front', (.3, .5, .32)), ('back', (-.35, -.45, .34)), ('top', (.05, .02, .72))):
        cam.location = loc; cam.rotation_euler = (Vector((0, 0, .045)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); sc.render.filepath = os.path.join(out, nm + '.png'); bpy.ops.render.render(write_still=True)
print('DONE', flush=True)
