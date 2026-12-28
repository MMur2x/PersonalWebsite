"""blender -b <bake .blend> --python lm_convert.py -- <bake_dir> <out_dir> [group,group...]   (groups: only these, the rest of <out_dir> stays)
EXR irradiance -> 8-bit PNG:  png = (L / scale) ^ (1/G),  G = GAMMA (3.0), scale = 99.5th percentile of the brightest channel.
The site decodes with  L = png^G * scale  (G is read from manifest.json "gamma").
Why 3.0 and 99.5 (room v2): with 2.2 and the 99.8th percentile, a lamp's own glowing interior set the scale (desk lamp layer:
scale 169), leaving ~25 levels for everything else, and the dark walls kept the most compression error. A steeper curve puts
more of the 256 levels (and less ETC1S error) into the shadows; the brightest 0.5% (bulbs, shades) clip, which they do anyway on screen.
Writes manifest.json {gamma, groups: {group: {layer: {file, scale, clipped}}}}."""
GAMMA, PCT = 3.0, 99.5
import bpy, sys, os, glob, json, numpy as np
argv = sys.argv[sys.argv.index('--') + 1:]
BAKE, OUT = argv[0], argv[1]; ONLY = set(argv[2].split(',')) if len(argv) > 2 else None
os.makedirs(OUT, exist_ok=True)
man = json.load(open(os.path.join(OUT, 'manifest.json')))['groups'] if ONLY else {}
def read(p):
    im = bpy.data.images.load(p); w, h = im.size
    a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)[..., :3]; bpy.data.images.remove(im)
    return np.nan_to_num(np.clip(a, 0, None))
def blur(a, r):
    for ax in (0, 1):
        k = np.pad(a, [(r + 1, r) if i == ax else (0, 0) for i in range(a.ndim)], mode='edge').cumsum(axis=ax, dtype=np.float64)
        n = a.shape[ax]; a = ((np.take(k, range(2 * r + 1, 2 * r + 1 + n), axis=ax) - np.take(k, range(0, n), axis=ax)) / (2 * r + 1)).astype(np.float32)
    return a
def fit(m, n): return m.repeat(n // m.shape[0], 0).repeat(n // m.shape[0], 1) if m.shape[0] < n else m.reshape(n, m.shape[0] // n, n, m.shape[0] // n).any(axis=(1, 3)) if m.shape[0] > n else m
def buried(g):
    """texels that see neither the window's daylight nor the moon: the bake looked out from inside another object (the duvet
    under the controller) or from between two faces at the same place (the window's post, the door's rails). Filtering spreads
    that black past the object's edge, so it is filled from the light around it. Empty texture space is left alone."""
    ms = []
    for l in ('night', 'day'):
        p = os.path.join(BAKE, '%s_lm_%s.exr' % (g, l))
        if os.path.exists(p): m = read(p).max(axis=2); lit = m[m > 1e-6]; ms.append(m < .002 * (np.median(lit) if lit.size else 1))
    alb = os.path.join(BAKE, g + '_alb.png'); bad = np.logical_and.reduce(ms)
    used = fit(read(alb).max(axis=2) > 0, bad.shape[0]) if os.path.exists(alb) else np.ones_like(bad)
    return bad & used, used
def fill(a, bad, used):
    n = a.shape[0]; bad = fit(bad, n); used = fit(used, n); out = a.copy(); todo = bad.copy()
    for _ in range(5):   # up to 10 texels in, two at a time, a little darker each time
        ok = (used & ~todo).astype(np.float32); w = blur(ok, 2); f = blur(out * ok[..., None], 2); hit = todo & (w > .05)
        out[hit] = f[hit] / w[hit][:, None] * .93; todo &= ~hit
    ok = used & ~bad   # a whole face the bake never lit (the controller's inner grip): a dim even light, not a hole
    if todo.any() and ok.any(): out[todo] = np.median(out[ok], axis=0) * .4
    return out
# cloth whose unwrap is many thin strips: a stray texel shows as a dash and the strips' edges as smudges. Their light is
# averaged over the cloth itself (texels within r metres that face the same way), so it runs smoothly from strip to strip.
CLOTH = {'pillow': .03, 'pillow.001': .03, 'bag': .012}
def texels(o, n):
    """{(row, column): (how far outside its triangle, place, facing)} for every texel an object uses, and the ones beside it"""
    me = o.data; me.calc_loop_triangles(); uvl = me.uv_layers['LM'].data; mw = o.matrix_world; tex = {}
    for t in me.loop_triangles:
        q = np.array([uvl[l].uv for l in t.loops]) * n - .5; P = np.array([mw @ me.vertices[v].co for v in t.vertices])
        (ax, ay), (bx, by), (cx, cy) = q; d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); N = np.cross(P[1] - P[0], P[2] - P[0]); L = np.linalg.norm(N)
        if abs(d) < 1e-9 or L < 1e-12: continue
        for y in range(int(np.floor(q[:, 1].min() - .7)), int(np.ceil(q[:, 1].max() + .7)) + 1):
            for x in range(int(np.floor(q[:, 0].min() - .7)), int(np.ceil(q[:, 0].max() + .7)) + 1):
                u = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / d; v = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / d; ex = max(-u, -v, u + v - 1)
                if ex > .02 + 1.2 / max(np.sqrt(abs(d)), 1) or not (0 <= x < n and 0 <= y < n): continue
                k = (y, x)
                if k not in tex or ex < tex[k][0]: tex[k] = (ex, P[0] + (P[1] - P[0]) * u + (P[2] - P[0]) * v, N / L)
    return tex
def ours(name, g): o = bpy.data.objects.get(name); return o if o and o.users_collection and group_of(o) == g else None
def cloth(g, n):
    import mathutils
    out = []
    for name, r in CLOTH.items():
        o = ours(name, g)
        if not o: continue
        tex = texels(o, n)
        ks = list(tex); kd = mathutils.kdtree.KDTree(len(ks)); NN = np.array([tex[k][2] for k in ks])
        for i, k in enumerate(ks): kd.insert(tex[k][1], i)
        kd.balance(); idx = np.array(ks); near = []
        for i, k in enumerate(ks):
            h = kd.find_range(tex[k][1], r); j = np.array([e[1] for e in h]); w = np.exp(-(np.array([e[2] for e in h]) / (r * .5)) ** 2) * np.clip(NN[j] @ NN[i], 0, 1) ** 4
            near.append((j, w / max(w.sum(), 1e-9)))
        out.append((idx, near))
    return out
def margin(g, n):
    """the empty texels within 5 of the cloth. The bake's own margin there holds light from elsewhere (the pillow's sunny back),
    which compression mixes into the cloth's edge: they take the cloth's own edge light instead."""
    objs = [o for o in (ours(k, g) for k in CLOTH) if o]
    if not objs: return None
    used = np.zeros((n, n), bool); mine = np.zeros((n, n), bool)
    for o in bpy.context.scene.objects:
        if o.type != 'MESH' or not o.data.uv_layers.get('LM') or not o.users_collection or group_of(o) != g: continue
        i = np.array([k for k, t in texels(o, n).items() if t[0] < .02]).reshape(-1, 2); used[i[:, 0], i[:, 1]] = True
        if o in objs: mine[i[:, 0], i[:, 1]] = True
    return used, mine
def spread(a, M):
    used, have = M[0], M[1].copy()
    for _ in range(5):
        k = have.astype(np.float32); w = blur(k, 1); f = blur(a * k[..., None], 1); hit = ~used & ~have & (w > .05)
        a[hit] = f[hit] / w[hit][:, None]; have |= hit
    return a
def smooth(a, C):
    b = a.copy()
    for idx, near in C:
        v = a[idx[:, 0], idx[:, 1]]; med = np.array([np.median(v[j], axis=0) if len(j) else v[i] for i, (j, w) in enumerate(near)])
        v = np.minimum(v, med * 1.6 + 1e-5)   # a stray bright texel
        b[idx[:, 0], idx[:, 1]] = np.array([(v[j] * w[:, None]).sum(0) for j, w in near])
    return b
# white things whose bake has holes that are dim rather than black (so fill() leaves them): never darker than this share of their own well-lit parts (hidden faces are half their texels, so not the middle value)
FLOOR = {'controller': .14, 'door': .75, 'window': .7}
def floors(g, n): return [(np.array(list(texels(o, n))), k) for o, k in ((ours(name, g), k) for name, k in FLOOR.items()) if o]
def lift(a, F):
    for idx, k in F:
        v = a[idx[:, 0], idx[:, 1]]; m = v.max(axis=1); mid = np.percentile(v[m > 1e-6], 70, axis=0) * k if (m > 1e-6).any() else 0
        a[idx[:, 0], idx[:, 1]] = np.maximum(v, mid)
    return a
if 'mr_step5.py' in bpy.data.texts: exec(bpy.data.texts['mr_step5.py'].as_string())   # the scene is open: CLOTH can be found
CL = {}
BAD = {}
for p in sorted(glob.glob(os.path.join(BAKE, '*_lm_*.exr'))):
    name = os.path.basename(p)[:-4]; g, layer = name.split('_lm_')
    if ONLY and g not in ONLY: continue
    if g not in BAD: BAD = {g: buried(g)}
    a = fill(read(p), *BAD[g]); h, w = a.shape[:2]
    if 'group_of' in globals():
        if (g, h) not in CL: CL[g, h] = (cloth(g, h), floors(g, h), margin(g, h))
        a = lift(smooth(a, CL[g, h][0]), CL[g, h][1])
        if CL[g, h][2]: a = spread(a, CL[g, h][2])
    if g == 'outdoor':   # the street: the bake left shaded house fronts and tree crowns black; sky light reaches them all
        m = a.max(axis=2); amb = np.median(m[m > 1e-6]) * .45; a = a + (amb / (1 + 6 * m / max(amb, 1e-6)))[..., None] * np.array([.92, .98, 1.08], np.float32)
    mx = a.max(axis=2); lit = mx[mx > 1e-6]
    scale = float(np.percentile(lit, PCT)) if lit.size else 1.0
    scale = max(scale, 1e-4)
    enc = np.power(np.clip(a / scale, 0, 1), 1 / GAMMA)
    rgba = np.concatenate([enc, np.ones((h, w, 1), np.float32)], axis=2)
    o = bpy.data.images.new(name, w, h, alpha=False); o.colorspace_settings.name = 'Non-Color'
    o.pixels = rgba.ravel(); o.filepath_raw = os.path.join(OUT, name + '.png'); o.file_format = 'PNG'; o.save()
    man.setdefault(g, {})[layer] = {'file': name + '.png', 'scale': round(scale, 6),
                                    'clipped': round(float((mx > scale).mean()), 5), 'size': w}
    bpy.data.images.remove(o)
    print('LM', name, w, 'scale %.5f' % scale, flush=True)
json.dump({'encoding': 'png = (irradiance/scale)^(1/gamma); irradiance = png^gamma * scale', 'gamma': GAMMA, 'groups': man},
          open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)
print('LM_DONE', len(glob.glob(os.path.join(OUT, '*.png'))), flush=True)
