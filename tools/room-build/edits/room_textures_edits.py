"""Realistic textures round: scene edits for the detail layers (docs/changes). Safe to run again.
  blender -b <blend> --python room_textures_edits.py -- [save]       or, in an open Blender: exec(open(path).read())
Wood grain: every wood piece's texture runs along its own longest side (vertical on the wardrobe doors, along the desk
   top and the drawer fronts), with its own spot on the veneer. Until now it ran across the page of each UV, so it crossed the
   grain of the detail layer (detail_ids.mjs picks the same axis per piece), which read as a crosshatch."""
import bpy, sys, math
WOOD = ('oak_veneer', 'turntable_walnut', 'speaker_walnut', 'guitar_top', 'guitar_side', 'guitar_dark')
def is_wood(m): return bool(m) and m.name.startswith(WOOD)

def pieces(me, co):   # vertices joined by edges, or at the same place (0.5 mm)
    par = list(range(len(me.vertices)))
    def f(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    for e in me.edges:
        a, b = f(e.vertices[0]), f(e.vertices[1])
        if a != b: par[a] = b
    at = {}
    for i, c in enumerate(co):
        j = at.setdefault(tuple(round(x * 2000) for x in c), i)
        if j != i: par[f(i)] = f(j)
    return [f(i) for i in range(len(par))]

def grain(o):
    me = o.data; wood = {i for i, s in enumerate(o.material_slots) if is_wood(s.material)}
    if not wood: return 0
    uvl = next((l for l in me.uv_layers if l.name not in ('LM', 'UVout')), None)
    if not uvl: return 0
    M = o.matrix_world; N = M.to_3x3().inverted().transposed(); co = [M @ v.co for v in me.vertices]; root = pieces(me, co)
    lo, hi = {}, {}
    for i, r in enumerate(root):
        a = lo.setdefault(r, [9e9] * 3); b = hi.setdefault(r, [-9e9] * 3)
        for k in range(3): a[k] = min(a[k], co[i][k]); b[k] = max(b[k], co[i][k])
    n = 0
    for p in me.polygons:
        if p.material_index not in wood: continue
        r = root[p.vertices[0]]; s = [hi[r][k] - lo[r][k] for k in range(3)]
        # ties go the same way as detail_ids.mjs, which compares three.js axes: x, then y (up), then z
        g = 0 if s[0] >= s[2] and s[0] >= s[1] else 2 if s[2] >= s[1] else 1
        nm = (N @ p.normal); ax = max(range(3), key=lambda k: abs(nm[k]))
        if ax == g: a, b = [k for k in range(3) if k != ax]      # the end of a piece: no long direction
        else: a = g; b = next(k for k in range(3) if k != ax and k != g)
        h = math.sin(lo[r][0] * 91.7 + lo[r][1] * 47.3 + lo[r][2] * 23.1) * 437.5; ou = (h % 1) * 3; ov = (h * 7.3 % 1) * 3
        for li in p.loop_indices:
            c = co[me.loops[li].vertex_index]; uvl.data[li].uv = (c[b] + ou, c[a] + ov)   # metres, as before (the materials scale them); the veneer's grain runs along v
        n += 1
    return n

done = {}
for o in bpy.context.scene.objects:
    if o.type == 'MESH' and not o.name.startswith('col_'):
        n = grain(o)
        if n: done[o.name] = n
print('TEXTURES_EDIT wood faces', done, flush=True)
if 'save' in sys.argv: bpy.ops.wm.save_mainfile(); print('TEXTURES_EDIT saved', bpy.data.filepath, flush=True)
