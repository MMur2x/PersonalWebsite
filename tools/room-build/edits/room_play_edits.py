"""play-v1 model edits: the wardrobe gets working doors and a lit interior. Run inside mayne-room.blend AND mayne-room_bake.blend:
   exec(open(r'<repo>/tools/room-build/edits/room_play_edits.py', encoding='utf-8').read())
   (headless: blender -b <file> --python room_play_edits.py -- save)
1. The wardrobe mesh is split, keeping every existing UV (so the closed doors keep exactly the light they were baked with):
   - 'wardrobe': the carcass, with an opening cut into its front face;
   - 'closet_front': the piece of the old front face behind the doors (only seen through the gap between them; the site
     hides it while a door is open);
   - 'closet_door_L' / 'closet_door_R': each door with its handle and three hinge knuckles, origin ON the hinge line
     (front outer edge of the door, x = 6.088), so turning the object about Z swings the door like a real one.
     Left/right as seen from the room (looking at the wardrobe, towards +x): L is the floor-lamp end, R the room-door end.
     The doors' inside faces are removed from them: they live in the interior (below), baked open.
2. A new 'Closet' collection (bake group 'closet', exported to its own lazily loaded closet.glb): lined inner walls, a top
   shelf with folded clothes and a storage box, a hanging rail with six garments on hangers (three shirts, a hoodie,
   a jacket, a flannel), a shoebox and a pair of sneakers on the floor, and 'closet_door_L_in' / 'closet_door_R_in',
   the inside faces of the doors (same hinge pivots as the doors).
3. In mayne-room_bake.blend the new objects get their LM (lightmap) and UVout (atlas) layers.
Safe to run twice: an existing split is left alone, the interior is rebuilt."""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix

LOG = []
def log(*a): LOG.append(' '.join(str(x) for x in a)); print('PLAY', *a, flush=True)
HERE = os.path.join(os.path.dirname(os.path.dirname(bpy.data.filepath)), 'tools', 'room-build', 'edits')   # this folder; the pipeline helpers are in ../pipeline
if bpy.data.filepath.endswith('_bake.blend'):   # the bake file carries its own copy of the helpers: bring it up to date (new 'closet' group)
    t = bpy.data.texts.get('mr_step5.py') or bpy.data.texts.new('mr_step5.py')
    t.from_string(open(os.path.join(HERE, '..', 'pipeline', 'mr_step5.py'), encoding='utf-8').read())
exec(open(os.path.join(HERE, '..', 'pipeline', 'mr_step5.py'), encoding='utf-8').read())

# the wardrobe (Blender coordinates: x into the right wall, y = minus three.js z, z up)
X0, X1 = 6.10, 6.70            # carcass front / back (the back stands against the wall)
Y0, Y1 = -4.95, -3.75          # carcass ends (R end, L end)
Z0, Z1 = 0.0, 2.10
T = 0.018                      # panel thickness
OPEN = dict(y0=Y0 + T, y1=Y1 - T, z0=0.05, z1=2.05)   # the opening behind the doors
DX0, DX1 = 6.088, 6.100        # door slab front / back
HINGE = {'L': -3.770, 'R': -4.930}
SPAN = {'L': (-4.345, -3.770), 'R': (-4.930, -4.355)}
OPEN_BAKE = {'L': -math.radians(100), 'R': math.radians(100)}   # the doors' inside faces are baked swung open this far

def coll(name):
    c = bpy.data.collections.get(name)
    if not c:
        c = bpy.data.collections.new(name); bpy.context.scene.collection.children.link(c)
    return c

def mat(name, rgb, rough=.6, metal=0.0):
    m = bpy.data.materials.get(name)
    if not m:
        m = bpy.data.materials.new(name); m.use_nodes = True
    p = principled(m)
    p.inputs['Base Color'].default_value = (*rgb, 1); p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metal
    return m

def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)

# ------------------------------------------------------------------ 1. split the wardrobe
def parts_of(bm):
    seen, out = set(), []
    for f in bm.faces:
        if f.index in seen: continue
        stack, comp = [f], []
        while stack:
            x = stack.pop()
            if x.index in seen: continue
            seen.add(x.index); comp.append(x)
            for e in x.edges:
                for g in e.link_faces:
                    if g.index not in seen: stack.append(g)
        out.append(comp)
    return out

def bbox(faces):
    vs = {v for f in faces for v in f.verts}
    return (Vector((min(v.co.x for v in vs), min(v.co.y for v in vs), min(v.co.z for v in vs))),
            Vector((max(v.co.x for v in vs), max(v.co.y for v in vs), max(v.co.z for v in vs))))

def mesh_from(src_me, bm, name):
    me = bpy.data.meshes.new(name); bm.to_mesh(me)
    for m in src_me.materials: me.materials.append(m)
    return me

def split_wardrobe():
    if bpy.data.objects.get('closet_door_L'):
        log('split already done'); return
    w = bpy.data.objects['wardrobe']; src = w.data; mw = w.matrix_world.copy()
    full = bmesh.new(); full.from_mesh(src); full.transform(mw); full.faces.ensure_lookup_table()
    groups = {'carcass': [], 'L': [], 'R': []}
    for comp in parts_of(full):
        mn, mx = bbox(comp); cy = (mn.y + mx.y) / 2
        if mn.x >= X0 - 1e-3: groups['carcass'] += comp
        else: groups['L' if cy > -4.35 else 'R'] += comp          # door slabs and handles, by which half they sit in
    log('parts', {k: len(v) for k, v in groups.items()})
    full.free()

    def subset(keep_fn):
        bm = bmesh.new(); bm.from_mesh(src); bm.transform(mw); bm.faces.ensure_lookup_table()
        dead = [f for f in bm.faces if not keep_fn(f)]
        bmesh.ops.delete(bm, geom=dead, context='FACES')
        return bm
    # which part each face belongs to, by connected piece (a door's back face lies in the carcass front plane, so position alone is not enough)
    full = bmesh.new(); full.from_mesh(src); full.transform(mw); full.faces.ensure_lookup_table(); part = {}
    for comp in parts_of(full):
        mn, mx = bbox(comp); k = 'carcass' if mn.x >= X0 - 1e-3 else ('L' if (mn.y + mx.y) / 2 > -4.35 else 'R')
        for f in comp: part[f.index] = k
    full.free()
    def side(f): return part[f.index]

    # carcass: cut the opening out of the front face; the cut-out becomes closet_front
    bm = subset(lambda f: side(f) == 'carcass')
    front = [f for f in bm.faces if f.normal.x < -.9 and abs(f.calc_center_median().x - X0) < 2e-3]
    geom = list(set(front) | {e for f in front for e in f.edges} | {v for f in front for v in f.verts})
    for co, no in (((0, OPEN['y0'], 0), (0, 1, 0)), ((0, OPEN['y1'], 0), (0, 1, 0)), ((0, 0, OPEN['z0']), (0, 0, 1)), ((0, 0, OPEN['z1']), (0, 0, 1))):
        r = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=Vector(co), plane_no=Vector(no), dist=1e-5)
        geom = list(set(r['geom']) | set(geom)); geom = [g for g in geom if g.is_valid]
    def inside(f):
        c = f.calc_center_median()
        return f.normal.x < -.9 and abs(c.x - X0) < 2e-3 and OPEN['y0'] < c.y < OPEN['y1'] and OPEN['z0'] < c.z < OPEN['z1']
    cut = [f for f in bm.faces if inside(f)]
    log('front faces cut out', len(cut))
    fb = bm.copy()   # closet_front = only the cut-out faces
    fb.faces.ensure_lookup_table()
    bmesh.ops.delete(fb, geom=[f for f in fb.faces if not inside(f)], context='FACES')
    bmesh.ops.delete(bm, geom=cut, context='FACES')
    me = mesh_from(src, bm, 'wardrobe_carcass'); bm.free()
    fr = bpy.data.objects.new('closet_front', mesh_from(src, fb, 'closet_front')); fb.free()
    for c in w.users_collection: c.objects.link(fr)

    # the doors: slab + handle, minus the inside face, plus hinge knuckles; origin on the hinge line
    steel = next(i for i, s in enumerate(w.material_slots) if s.material and s.material.name == 'brushed_steel')
    for k in ('L', 'R'):
        bm = subset(lambda f, k=k: side(f) == k)
        lm, uo, um = bm.loops.layers.uv.get('LM'), bm.loops.layers.uv.get('UVout'), bm.loops.layers.uv.get('UVMap')
        back = [f for f in bm.faces if f.normal.x > .9 and f.calc_center_median().x > DX1 - 2e-3]
        inside_uv = None
        if back:   # remember the inside face's texture coordinates: the inside face in the interior reuses them
            f = max(back, key=lambda f: f.calc_area()); inside_uv = [(tuple(l.vert.co), tuple(l[um].uv)) for l in f.loops] if um else None
        bmesh.ops.delete(bm, geom=back, context='FACES')
        # light and atlas colour for the knuckles: the door front's light, the handle's steel
        hf = [f for f in bm.faces if f.material_index == steel]; ff = max((f for f in bm.faces if f.normal.x < -.9), key=lambda f: f.calc_area())
        lm_uv = sum((l[lm].uv for l in ff.loops), Vector((0, 0))) / len(ff.loops) if lm else None
        uo_uv = sum((l[uo].uv for f in hf for l in f.loops), Vector((0, 0))) / max(1, sum(len(f.loops) for f in hf)) if uo else None
        new = []
        hy = HINGE[k] + (-.004 if k == 'L' else .004)
        for zc in (.25, 1.05, 1.85):
            m4 = Matrix.Translation((DX0 - .003, hy, zc))
            r = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=10, radius1=.0065, radius2=.0065, depth=.075, matrix=m4)
            new += list({f for v in r['verts'] for f in v.link_faces})
        for f in new:
            f.material_index = steel; f.smooth = True
            for l in f.loops:
                if lm: l[lm].uv = lm_uv
                if uo: l[uo].uv = uo_uv
                if um: l[um].uv = (0, 0)
        piv = Vector((DX0, HINGE[k], 0))
        bmesh.ops.translate(bm, verts=bm.verts[:], vec=-piv)
        o = bpy.data.objects.new('closet_door_' + k, mesh_from(src, bm, 'closet_door_' + k)); bm.free()
        o.location = piv
        for c in w.users_collection: c.objects.link(o)
        o['inside_uv'] = repr(inside_uv)
        log('door', k, 'pivot', tuple(round(v, 3) for v in piv), 'faces', len(o.data.polygons))
    w.data = me; w.matrix_world = Matrix.Identity(4)   # the carcass replaces the old wardrobe mesh last: everything above was cut from it
    if src.users == 0: bpy.data.meshes.remove(src)

# ------------------------------------------------------------------ 2. the interior
def box(bm, x0, y0, z0, x1, y1, z1, mi, bevel=0.0, segs=1, skip=()):
    r = bmesh.ops.create_cube(bm, size=1.0)
    for v in r['verts']: v.co = Vector(((x0 + x1) / 2 + v.co.x * (x1 - x0), (y0 + y1) / 2 + v.co.y * (y1 - y0), (z0 + z1) / 2 + v.co.z * (z1 - z0)))
    faces = list({f for v in r['verts'] for f in v.link_faces})
    for f in faces: f.material_index = mi
    if skip:
        dead = [f for f in faces if any(f.normal.dot(Vector(s)) > .9 for s in skip)]
        bmesh.ops.delete(bm, geom=dead, context='FACES'); faces = [f for f in faces if f.is_valid]
    if bevel > 0:
        edges = list({e for f in faces for e in f.edges})
        res = bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=segs, profile=.5, affect='EDGES', clamp_overlap=True)
        for f in res.get('faces', []): f.material_index = mi
    return faces

def quad(bm, pts, mi):
    vs = [bm.verts.new(p) for p in pts]; f = bm.faces.new(vs); f.material_index = mi; return f

def cyl(bm, c, r, h, mi, axis='Z', segs=12):
    m = Matrix.Translation(c)
    if axis == 'Y': m = m @ Matrix.Rotation(math.pi / 2, 4, 'X')
    if axis == 'X': m = m @ Matrix.Rotation(math.pi / 2, 4, 'Y')
    res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r, radius2=r, depth=h, matrix=m)
    for f in {f for v in res['verts'] for f in v.link_faces}: f.material_index = mi; f.smooth = True

def new_obj(name, bm, mats, smooth=False, loc=(0, 0, 0)):
    bmesh.ops.dissolve_degenerate(bm, dist=1e-6, edges=bm.edges[:])
    old = bpy.data.objects.get(name)
    if old: bpy.data.objects.remove(old, do_unlink=True)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(m)
    for p in me.polygons: p.use_smooth = p.use_smooth or smooth
    o = bpy.data.objects.new(name, me); o.location = loc; coll('Closet').objects.link(o)
    return o

def garment(bm, xc, yc, ztop, kind, mi, mi2=None):
    """a garment hanging from a hanger: its outline lies in the XZ plane (shoulders across the wardrobe's depth),
    thickness along y. Low poly, with rounded edges."""
    w, L, t = {'shirt': (.215, .70, .05), 'tee': (.2, .62, .045), 'flannel': (.22, .72, .06), 'hoodie': (.235, .66, .10), 'jacket': (.235, .82, .09)}[kind]
    # outline: neck, sloping shoulders, sleeves hanging slightly out from the body, hem
    o = [(-.045, 0), (-w * .78, -.035), (-w, -.06), (-w - .015, -.38), (-w + .01, -.40), (-w * .93, -L), (w * .93, -L), (w - .01, -.40), (w + .015, -.38), (w, -.06), (w * .78, -.035), (.045, 0)]
    if kind == 'tee': o = [(-.05, 0), (-w * .8, -.03), (-w - .05, -.07), (-w - .045, -.19), (-w + .01, -.18), (-w * .95, -L), (w * .95, -L), (w - .01, -.18), (w + .045, -.19), (w + .05, -.07), (w * .8, -.03), (.05, 0)]
    vs0 = [bm.verts.new((xc + u, yc - t / 2, ztop + v)) for u, v in o]
    f0 = bm.faces.new(vs0)
    r = bmesh.ops.extrude_face_region(bm, geom=[f0])
    vs1 = [g for g in r['geom'] if isinstance(g, bmesh.types.BMVert)]
    for v in vs1: v.co.y += t
    for v in vs0 + vs1:   # a little fullness in the middle of the body
        k = max(0.0, 1 - abs(v.co.x - xc) / w) * min(1.0, (ztop - v.co.z) / .25)
        v.co.y += (v.co.y - yc) * .35 * k
    faces = list({f for v in vs0 + vs1 for f in v.link_faces})
    for f in faces: f.material_index = mi; f.smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    if kind == 'hoodie':   # the hood, folded down the back
        cyl(bm, (xc + .02, yc + .03, ztop - .07), .085, .05, mi, axis='Y', segs=10)
    if kind in ('jacket', 'flannel') and mi2 is not None:   # a collar / placket strip down the front
        box(bm, xc - .018, yc - t / 2 - .004, ztop - L + .02, xc + .018, yc - t / 2, ztop - .01, mi2)

def hanger(bm, xc, yc, zr, mi):
    """wire hanger over the rail: hook up and over the rail, two arms down to a bar"""
    cyl(bm, (xc, yc, zr + .022), .004, .03, mi, segs=6)                      # hook stem
    cyl(bm, (xc + .012, yc, zr + .034), .004, .026, mi, axis='X', segs=6)    # hook over the rail
    for s in (-1, 1):
        a = math.atan2(.05, .2)
        bmesh_m = Matrix.Translation((xc + s * .1, yc, zr - .005)) @ Matrix.Rotation(s * (math.pi / 2 - a), 4, 'Y')
        r = bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=.0035, radius2=.0035, depth=.21, matrix=bmesh_m)
        for f in {f for v in r['verts'] for f in v.link_faces}: f.material_index = mi
    cyl(bm, (xc, yc, zr - .032), .0035, .41, mi, axis='X', segs=6)            # bottom bar

def build_interior():
    for o in list(coll('Closet').objects): bpy.data.objects.remove(o, do_unlink=True)
    M = {
        'mel': mat('closet_melamine', lin('#d9d0c1'), .55),
        'oak': bpy.data.materials['oak_veneer_pbr'],
        'steel': bpy.data.materials['brushed_steel'],
        'oxford': mat('shirt_oxford', lin('#9fb6d0'), .8), 'white': mat('shirt_white', lin('#ece9e2'), .8),
        'olive': mat('tee_olive', lin('#5d6644'), .85), 'hood': mat('hoodie_grey', lin('#8a8c8f'), .9),
        'navy': mat('jacket_navy_wool', lin('#27324a'), .85), 'lining': mat('jacket_lining_dk', lin('#3a2f2a'), .6),
        'flan': mat('flannel_red', lin('#7a2b26'), .85), 'flan2': mat('flannel_dark', lin('#3b2420'), .85),
        'fold1': mat('folded_cream', lin('#d8cdb6'), .85), 'fold2': mat('folded_charcoal', lin('#3d3d40'), .85), 'fold3': mat('folded_denim', lin('#4a5f7d'), .85),
        'card': mat('cardboard', lin('#a9845a'), .8), 'shoebox': mat('shoebox_orange', lin('#d0602a'), .6), 'shoelid': mat('shoebox_lid', lin('#2a2a2c'), .6),
        'sole': mat('sneaker_sole', lin('#e8e4dc'), .7), 'upper': mat('sneaker_upper', lin('#26282c'), .75),
    }
    K = list(M); I = {k: i for i, k in enumerate(K)}; mats = [M[k] for k in K]
    ix0, ix1, iy0, iy1, iz0, iz1 = X0, X1 - T, OPEN['y0'], OPEN['y1'], OPEN['z0'], OPEN['z1']

    # lined inner walls, facing in (only ever seen from the front)
    bm = bmesh.new(); m = I['mel']
    quad(bm, [(ix0, iy1, iz0), (ix1, iy1, iz0), (ix1, iy1, iz1), (ix0, iy1, iz1)], m)        # L end wall (faces -y)
    quad(bm, [(ix0, iy0, iz1), (ix1, iy0, iz1), (ix1, iy0, iz0), (ix0, iy0, iz0)], m)        # R end wall (faces +y)
    quad(bm, [(ix1, iy0, iz0), (ix1, iy0, iz1), (ix1, iy1, iz1), (ix1, iy1, iz0)], m)        # back (faces -x)
    quad(bm, [(ix0, iy0, iz0), (ix1, iy0, iz0), (ix1, iy1, iz0), (ix0, iy1, iz0)], m)        # floor (faces +z)
    quad(bm, [(ix0, iy1, iz1), (ix1, iy1, iz1), (ix1, iy0, iz1), (ix0, iy0, iz1)], m)        # ceiling (faces -z)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for f in bm.faces:   # point every wall inwards
        c = f.calc_center_median(); mid = Vector(((ix0 + ix1) / 2, (iy0 + iy1) / 2, (iz0 + iz1) / 2))
        if f.normal.dot(mid - c) < 0: f.normal_flip()
    # top shelf with a front lip, and its cleats
    box(bm, ix0 + .015, iy0, 1.70, ix1, iy1, 1.718, m)
    for y in (iy0 + .01, iy1 - .01): box(bm, ix0 + .3, y - .009, 1.68, ix1, y + .009, 1.70, m)
    # hanging rail with end flanges
    cyl(bm, (6.39, (iy0 + iy1) / 2, 1.60), .0125, iy1 - iy0, I['steel'], axis='Y', segs=14)
    for y in (iy0 + .004, iy1 - .004): cyl(bm, (6.39, y, 1.60), .028, .008, I['steel'], axis='Y', segs=14)
    # garments on hangers, irregularly spaced along the rail (y), shoulders across the depth (x)
    for y, kind, a, b in ((-4.85, 'jacket', 'navy', 'lining'), (-4.71, 'hoodie', 'hood', None), (-4.57, 'shirt', 'oxford', None),
                          (-4.45, 'shirt', 'white', None), (-4.31, 'flannel', 'flan', 'flan2'), (-4.16, 'tee', 'olive', None),
                          (-4.04, 'shirt', 'oxford', None), (-3.90, 'tee', 'fold2', None)):
        hanger(bm, 6.39, y, 1.60, I['steel'])
        garment(bm, 6.39 + (.006 if kind == 'shirt' else 0), y, 1.565, kind, I[a], I[b] if b else None)
    # the shelf: folded clothes and a storage box
    zt = 1.718
    for i, (c, h) in enumerate((('fold2', .05), ('fold3', .045), ('fold1', .05))):
        box(bm, 6.27, -4.80, zt, 6.57, -4.52, zt + h, I[c], bevel=.012, segs=2); zt += h
    zt = 1.718
    for c, h in (('fold1', .045), ('fold2', .05)):
        box(bm, 6.29, -4.47, zt, 6.57, -4.22, zt + h, I[c], bevel=.012, segs=2); zt += h
    box(bm, 6.24, -4.12, 1.718, 6.62, -3.80, 1.94, I['card'], bevel=.004)
    box(bm, 6.235, -4.125, 1.90, 6.625, -3.795, 1.945, I['card'], bevel=.004)                  # its lid
    # the floor: a sneaker box and a pair of sneakers
    box(bm, 6.30, -4.88, .05, 6.64, -4.66, .17, I['shoebox'], bevel=.003)
    box(bm, 6.295, -4.885, .15, 6.645, -4.655, .175, I['shoelid'], bevel=.003)
    for dy in (0, .115):
        y = -4.30 + dy
        box(bm, 6.17, y - .048, .05, 6.47, y + .048, .078, I['sole'], bevel=.012, segs=2)          # sole
        box(bm, 6.20, y - .043, .078, 6.45, y + .043, .13, I['upper'], bevel=.025, segs=2)         # upper
        box(bm, 6.37, y - .040, .12, 6.45, y + .040, .165, I['upper'], bevel=.02, segs=2)          # heel collar
    o = new_obj('closet_interior', bm, mats)
    log('interior faces', len(o.data.polygons))

    # the doors' inside faces: same pivot as the doors, so the site turns them together
    for k in ('L', 'R'):
        d = bpy.data.objects['closet_door_' + k]; ys = SPAN[k]; hy = HINGE[k]
        bm = bmesh.new()
        f = quad(bm, [(DX1 - DX0, ys[0] - hy, .05), (DX1 - DX0, ys[1] - hy, .05), (DX1 - DX0, ys[1] - hy, 2.05), (DX1 - DX0, ys[0] - hy, 2.05)], 0)
        if f.normal.x < 0: f.normal_flip()
        uvd = eval(d.get('inside_uv', 'None')) if d.get('inside_uv') else None
        if uvd:   # the veneer runs the same way as on the door's own inside face
            um = bm.loops.layers.uv.new('UVMap')
            for l in f.loops:
                w = l.vert.co + Vector((DX0, hy, 0))
                l[um].uv = min(uvd, key=lambda p: (Vector(p[0]) - w).length)[1]
        o = new_obj('closet_door_%s_in' % k, bm, [M['oak']], loc=(DX0, hy, 0))
    return [o for o in coll('Closet').objects]

# ------------------------------------------------------------------ 3. UVs in the bake file
def uv_for(objs):
    vl = bpy.context.view_layer
    for o in objs:
        me = o.data
        if 'UVMap' not in me.uv_layers or o.name == 'closet_interior':
            if 'UVMap' not in me.uv_layers: me.uv_layers.new(name='UVMap')
            me.uv_layers.active = me.uv_layers['UVMap']
            bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); vl.objects.active = o
            bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
            bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.02)
            bpy.ops.object.mode_set(mode='OBJECT')
    make_lm(objs, 6 / LM_SIZE)
    for o in objs: make_uvout(o)

split_wardrobe()
objs = build_interior()
if bpy.data.filepath.endswith('_bake.blend'):
    uv_for(objs); log('LM + UVout for', [o.name for o in objs])
if '--' in sys.argv and 'save' in sys.argv[sys.argv.index('--') + 1:]:
    bpy.ops.wm.save_mainfile(); log('saved', bpy.data.filepath)
