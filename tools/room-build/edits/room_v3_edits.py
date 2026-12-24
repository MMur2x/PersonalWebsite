"""Room v3 model edits. Run inside mayne-room.blend AND mayne-room_bake.blend (same result in both):
   exec(open(r'<repo>/tools/room-build/edits/room_v3_edits.py').read())
1. the two monitors become 32-inch class (71 cm wide) on a longer dual arm: 2 cm apart, outer edges toed in 12.5 degrees
2. the desk chair's backrest reclines to 102 degrees from the seat, about the hinge where the back post meets the seat
3. the bed: pillows squared against the headboard, accent pillow upright in front; bedding recoloured to the room
4. the jacket by the door is rebuilt: a navy blazer on a wooden hanger hooked on the rack, sleeves hanging straight,
   lapels and collar, closed front, hanging folds; the orange cap is rebuilt and hung from its own hook without clipping
Safe to run twice. Needs room_v2_edits.py's helpers (box, cyl, new_obj, kill, coll, smart_uv), which it defines again here."""
import bpy, bmesh, math, os
import numpy as np
from mathutils import Vector, Matrix, Euler

ART = os.path.join(os.path.dirname(bpy.data.filepath), 'art')
LOG = []
def log(*a): LOG.append(' '.join(str(x) for x in a))

def kill(name):
    o = bpy.data.objects.get(name)
    if o: bpy.data.objects.remove(o, do_unlink=True); log('removed', name)

def coll(name): return bpy.data.collections[name]

def box(bm, cx, cy, cz, sx, sy, sz, mat_index, bevel=0.0, segs=2):
    r = bmesh.ops.create_cube(bm, size=1.0)
    vs = r['verts']
    for v in vs: v.co = Vector((cx + v.co.x * sx, cy + v.co.y * sy, cz + v.co.z * sz))
    faces = list({f for v in vs for f in v.link_faces})
    for f in faces: f.material_index = mat_index
    if bevel > 0:
        edges = list({e for f in faces for e in f.edges})
        res = bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=segs, profile=.5, affect='EDGES', clamp_overlap=True)
        for f in res.get('faces', []): f.material_index = mat_index
    return faces

def cyl(bm, cx, cy, cz, r, h, mat_index, axis='Z', segs=20):
    m = Matrix.Translation((cx, cy, cz))
    if axis == 'Y': m = m @ Matrix.Rotation(math.pi / 2, 4, 'X')
    if axis == 'X': m = m @ Matrix.Rotation(math.pi / 2, 4, 'Y')
    res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r, radius2=r, depth=h, matrix=m)
    for f in {f for v in res['verts'] for f in v.link_faces}: f.material_index = mat_index

def merge_sub(bm, sub, matrix=None):
    if matrix is not None: bmesh.ops.transform(sub, matrix=matrix, verts=sub.verts)
    me = bpy.data.meshes.new('_tmp'); sub.to_mesh(me); sub.free(); bm.from_mesh(me); bpy.data.meshes.remove(me)

def new_obj(name, bm, mats, collection, loc=(0, 0, 0), smooth=False):
    bmesh.ops.dissolve_degenerate(bm, dist=1e-6, edges=bm.edges[:])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(m)
    o = bpy.data.objects.new(name, me); o.location = loc; coll(collection).objects.link(o)
    if smooth is not None:
        for p in me.polygons: p.use_smooth = smooth
    return o

def smart_uv(o, keep_faces_mat=None):
    me = o.data
    if not me.uv_layers: me.uv_layers.new(name='UVMap')
    bm = bmesh.new(); bm.from_mesh(me); uv = bm.loops.layers.uv.active
    saved = {}
    if keep_faces_mat is not None:
        for f in bm.faces:
            if f.material_index in keep_faces_mat: saved[f.index] = [tuple(l[uv].uv) for l in f.loops]
    bm.free()
    vl = bpy.context.view_layer
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); vl.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.02)
    bpy.ops.object.mode_set(mode='OBJECT')
    if saved:
        bm = bmesh.new(); bm.from_mesh(me); uv = bm.loops.layers.uv.active; bm.faces.ensure_lookup_table()
        for i, uvs in saved.items():
            for l, t in zip(bm.faces[i].loops, uvs): l[uv].uv = t
        bm.to_mesh(me); bm.free()

def box_uv(o):
    """box-projected UVs in metres (1 UV unit = 1 m, like the other fabric objects), for the tiling fabric textures"""
    me = o.data
    if 'UVMap' not in me.uv_layers: me.uv_layers.new(name='UVMap')
    bm = bmesh.new(); bm.from_mesh(me); uv = bm.loops.layers.uv['UVMap']
    for f in bm.faces:
        n = f.normal; ax = max(range(3), key=lambda i: abs(n[i]))
        for l in f.loops:
            p = o.matrix_world @ l.vert.co
            l[uv].uv = (p.y, p.z) if ax == 0 else (p.x, p.z) if ax == 1 else (p.x, p.y)
    bm.to_mesh(me); bm.free()

def lin(hexs):
    c = [int(hexs[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c) + (1.0,)

def tint(mat, rgba):
    mix = next(n for n in mat.node_tree.nodes if n.type == 'MIX' and n.data_type == 'RGBA' and n.blend_type == 'MULTIPLY')
    mix.inputs[6].default_value = rgba

def own_copy(o, slot_mat, new_name):
    """give object o its own copy of a shared material (so a recolour does not reach other objects)"""
    m = bpy.data.materials.get(new_name) or bpy.data.materials[slot_mat].copy()
    m.name = new_name
    for s in o.material_slots:
        if s.material and s.material.name == slot_mat: s.material = m
    return m

def world_verts(o):
    dg = bpy.context.evaluated_depsgraph_get(); oe = o.evaluated_get(dg); me = oe.to_mesh()
    P = np.array([o.matrix_world @ v.co for v in me.vertices]); oe.to_mesh_clear(); return P

# ================================================================== 1. two 32-inch monitors on an extended dual arm
W, H, DEPTH = 0.722, 0.425, 0.024          # 32-inch class: 70.8 x 39.8 cm picture
SW, SH = 0.708, 0.398
XC, Y0, ZC, TOE, GAP = 1.76, -0.36, 1.235, math.radians(12.5), 0.02
img_l = bpy.data.images.load(os.path.join(ART, 'monitorL.png'), check_existing=True)
img_r = bpy.data.images.load(os.path.join(ART, 'monitorR.png'), check_existing=True)
scr_l = bpy.data.materials['screen_monitor']
next(n for n in scr_l.node_tree.nodes if n.type == 'TEX_IMAGE').image = img_l
scr_r = bpy.data.materials.get('screen_monitor2') or scr_l.copy(); scr_r.name = 'screen_monitor2'
next(n for n in scr_r.node_tree.nodes if n.type == 'TEX_IMAGE').image = img_r
M_SHELL, M_ARM, M_VESA, M_SL, M_SR = range(5)
mats = [bpy.data.materials['plastic_black'], bpy.data.materials['powder_black'], bpy.data.materials['alu_spacegrey'], scr_l, scr_r]

def monitor_part(bm, side):
    sub = bmesh.new()
    box(sub, 0, DEPTH / 2, 0, W, DEPTH, H, M_SHELL, bevel=.004)
    box(sub, 0, DEPTH + .022, -.012, .48, .044, .29, M_SHELL, bevel=.013, segs=3)
    box(sub, 0, DEPTH + .05, -.012, .11, .012, .11, M_VESA, bevel=.002)
    zc = (H / 2 - .009) - SH / 2
    vs = [sub.verts.new((x, -.0008, z)) for x, z in ((-SW / 2, zc - SH / 2), (SW / 2, zc - SH / 2), (SW / 2, zc + SH / 2), (-SW / 2, zc + SH / 2))]
    f = sub.faces.new(vs); f.material_index = M_SL if side < 0 else M_SR
    uv = sub.loops.layers.uv.new('UVMap')
    for l, t in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): l[uv].uv = t
    th = TOE if side < 0 else -TOE
    cx = XC + side * (GAP / 2 + W / 2 * math.cos(TOE)); cy = Y0 - W / 2 * math.sin(TOE)
    merge_sub(bm, sub, Matrix.Translation((cx, cy, ZC)) @ Matrix.Rotation(th, 4, 'Z'))
    back = Vector((cx, cy, ZC)) + Matrix.Rotation(th, 3, 'Z') @ Vector((0, DEPTH + .056, -.012))
    return Vector((cx, cy, ZC)), th, back

def arm_seg(bm, a, b, w=.05, h=.032):
    d = b - a; L = d.length; ang = math.atan2(d.y, d.x)
    sub = bmesh.new(); box(sub, L / 2, 0, 0, L, w, h, M_ARM, bevel=.007)
    merge_sub(bm, sub, Matrix.Translation(a) @ Matrix.Rotation(ang, 4, 'Z'))

kill('monitor')
bm = bmesh.new(); bm.loops.layers.uv.new('UVMap')
cL, thL, backL = monitor_part(bm, -1)
cR, thR, backR = monitor_part(bm, +1)
PX, PY = XC, -.17
box(bm, PX, PY, .79, .09, .11, .022, M_ARM, bevel=.004)           # desk clamp
cyl(bm, PX, PY, .78 + .29, .021, .56, M_ARM)                       # pole
cyl(bm, PX, PY, 1.355, .024, .016, M_ARM)
for side, back in ((-1, backL), (1, backR)):
    z = back.z
    a = Vector((PX, PY, z)); e = Vector((PX + side * .27, PY - .045, z))      # two-segment arm: pole -> elbow -> mount
    arm_seg(bm, a, e); arm_seg(bm, e, back)
    cyl(bm, e.x, e.y, z, .027, .05, M_ARM)
    cyl(bm, back.x, back.y, z, .025, .062, M_ARM)
    cyl(bm, PX, PY, z, .028, .052, M_ARM)
mon = new_obj('monitor', bm, mats, 'Desk_Corner')
smart_uv(mon, keep_faces_mat={M_SL, M_SR})
log('monitor: two 32-inch screens, centre x %.2f, outer edges x %.3f..%.3f' % (XC, XC - GAP / 2 - W * math.cos(TOE), XC + GAP / 2 + W * math.cos(TOE)))

Lm = bpy.data.objects['L_monitor']
Lm2 = bpy.data.objects.get('L_monitor2')
if not Lm2:
    Lm2 = Lm.copy(); Lm2.data = Lm.data.copy(); Lm2.name = 'L_monitor2'; Lm2.data.name = 'L_monitor2'
    for c in Lm.users_collection: c.objects.link(Lm2)
for L, c, th in ((Lm, cL, thL), (Lm2, cR, thR)):
    n = Matrix.Rotation(th, 3, 'Z') @ Vector((0, -1, 0))
    L.location = c + n * .03; L.rotation_euler = Euler((-math.pi / 2, 0, th)); L.data.size = .7; L.data.size_y = .4
    L.data.energy = 4.0 * (.7 * .4) / (.6 * .34)          # same brightness per square metre as the 27-inch panels
note = bpy.data.objects['note_monitor']
note.location = cL + Matrix.Rotation(thL, 3, 'Z') @ Vector((-(W / 2 - .04), -.0016, -(H / 2 - .068))); note.rotation_euler = Euler((0, 0.1396, thL))
def set_spline(obj, pts_v):
    sp = obj.data.splines[0]; pts = sp.bezier_points if sp.type == 'BEZIER' else sp.points
    for p, v in zip(pts, pts_v):
        if sp.type == 'BEZIER': p.co = Vector(v); p.handle_left_type = p.handle_right_type = 'AUTO'
        else: p.co = (v[0], v[1], v[2], 1)
set_spline(bpy.data.objects['cable_monitor'], [(backL.x + .03, backL.y + .012, ZC - .1), (1.5, -.19, .98), (1.6, -.15, .8), (1.4, -.08, .5), (.95, -.12, .06), (.9, -.27, .02)])
cab2 = bpy.data.objects.get('cable_monitor2')
if not cab2:
    cab = bpy.data.objects['cable_monitor']; cab2 = cab.copy(); cab2.data = cab.data.copy(); cab2.name = 'cable_monitor2'
    for c in cab.users_collection: c.objects.link(cab2)
set_spline(cab2, [(backR.x - .03, backR.y + .012, ZC - .1), (1.9, -.19, .98), (1.8, -.14, .8), (1.6, -.08, .5), (1.0, -.12, .06), (.95, -.25, .02)])
bpy.data.objects['spot_monitor'].location = (XC, Y0 - .03, ZC + .02)

# ================================================================== 2. recline the desk chair to 102 degrees
chair = bpy.data.objects['chair']
if not chair.get('v3_recline'):
    bm = bmesh.new(); bm.from_mesh(chair.data); bm.verts.ensure_lookup_table()
    seen, parts = set(), []
    for v in bm.verts:
        if v.index in seen: continue
        st, comp = [v], []; seen.add(v.index)
        while st:
            x = st.pop(); comp.append(x)
            for e in x.link_edges:
                w = e.other_vert(x)
                if w.index not in seen: seen.add(w.index); st.append(w)
        parts.append(comp)
    # the back = the post behind the seat plus the backrest and its frame: every part whose centre is behind the seat
    # (y < -0.12) and above the seat top (z > 0.53) or the post (y < -0.23, reaching above 0.6)
    back = [p for p in parts if (np.mean([v.co.z for v in p]) > .6 and np.mean([v.co.y for v in p]) < -.08 and min(v.co.y for v in p) < -.12)
            or (max(v.co.z for v in p) > .6 and max(v.co.y for v in p) < -.2)]
    P = np.array([v.co[:] for p in back if np.mean([v.co.z for v in p]) > .7 for v in p])
    c = P.mean(0); u = np.linalg.svd(P - c)[2][0]; u = u if u[2] > 0 else -u
    now = 90 - math.degrees(math.atan2(u[1], u[2]))     # angle between the seat (towards +y) and the back's up direction
    ang = math.radians(102 - now)                        # rotate about +x: the top moves to -y (backwards)
    hinge = Vector((0, -.26, .47))
    M = Matrix.Translation(hinge) @ Matrix.Rotation(ang, 4, 'X') @ Matrix.Translation(-hinge)
    bmesh.ops.transform(bm, matrix=M, verts=[v for p in back for v in p])
    bm.to_mesh(chair.data); bm.free(); chair.data.update(); chair['v3_recline'] = 1
    log('chair back: %d parts, was %.1f deg, rotated %.1f deg about the hinge' % (len(back), now, math.degrees(ang)))
P = world_verts(chair); col = bpy.data.objects['col_chair']
mn, mx = P.min(0), P.max(0)
col.location = ((mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, .6)
col.scale = (1, 1, 1); bpy.context.view_layer.update()
d = col.dimensions; col.scale = ((mx[0] - mn[0]) / d.x, (mx[1] - mn[1]) / d.y, 1.2 / d.z)
log('col_chair footprint x %.3f..%.3f y %.3f..%.3f' % (mn[0], mx[0], mn[1], mx[1]))

# ================================================================== 3. the bed: pillows and colours
MAT_TOP, HB_Y = .549, -.143          # mattress top (with its subdivision), headboard front
def place(o, rot, x, rest_y=None, front_of=None):
    o.rotation_euler = Euler(rot); o.location = (x, 0, 0); bpy.context.view_layer.update()
    P = world_verts(o)
    dz = MAT_TOP - .006 - P[:, 2].min()            # sinks 6 mm into the mattress: the contact flattening below takes it up
    if rest_y is not None: dy = rest_y - P[:, 1].max()
    else: dy = front_of(P + np.array([0, 0, dz]))
    o.location = (x, dy, dz); bpy.context.view_layer.update()

def squash(o, floor_z=MAT_TOP + .002, back_y=None, back_fn=None):
    """flatten the pillow where it meets the mattress (and the headboard / the pillows behind): a soft contact, not an intersection"""
    mw, mi = o.matrix_world, o.matrix_world.inverted()
    for v in o.data.vertices:
        p = mw @ v.co
        if p.z < floor_z: p.z = floor_z + (p.z - floor_z) * .08
        lim = back_y if back_y is not None else (back_fn(p) if back_fn else None)
        if lim is not None and p.y > lim: p.y = lim + (p.y - lim) * .08
        v.co = mi @ p
    o.data.update()

pl, pr, pa = bpy.data.objects['pillow'], bpy.data.objects['pillow.001'], bpy.data.objects['pillow_accent']
for o in (pl, pr, pa):           # reset to the saved shape on a re-run
    if o.get('v3_co') is None: o['v3_co'] = [c for v in o.data.vertices for c in v.co]
    else:
        co = o['v3_co']
        for i, v in enumerate(o.data.vertices): v.co = (co[3 * i], co[3 * i + 1], co[3 * i + 2])
BEDX = 4.675; ALPHA = math.radians(58)                   # sleeping pillows propped at 58 degrees against the headboard
for o in (pl, pr):               # a propped pillow slumps: the middle of its upper half curls forward, the corners stay back
    for v in o.data.vertices:
        u = (v.co.y + .264) / .528; w = max(0, 1 - (v.co.x / .375) ** 2)
        v.co.z += .045 * u * u * w - .012 * (1 - w) * u
        v.co.y -= .02 * u * u * w
for o, x in ((pl, BEDX - .395), (pr, BEDX + .395)):
    place(o, (ALPHA, 0, 0), x, rest_y=HB_Y - .002)
    squash(o, back_y=HB_Y - .006)
# the accent pillow: upright (leaning back 14 degrees), centred, resting against the front of the two sleeping pillows
SP = np.vstack([world_verts(pl), world_verts(pr)])
def front_y_at(z):
    s = SP[(np.abs(SP[:, 2] - z) < .02) & (np.abs(SP[:, 0] - BEDX) < .26)]
    return s[:, 1].min() if len(s) else HB_Y
def front_of(P):
    best = 1e9
    for p in P[::7]:
        best = min(best, front_y_at(p[2]) - .004 - p[1])
    return best
place(pa, (math.radians(90 - 14), 0, 0), BEDX, front_of=front_of)
squash(pa, back_fn=lambda p: front_y_at(p.z) + .004)
for o in (pl, pr, pa): o.data.update()
log('pillows: z min %.3f / %.3f / %.3f' % tuple(world_verts(o)[:, 2].min() for o in (pl, pr, pa)))

# palette: warm neutrals from the curtains, oak and the site's tan, with the walls' teal as the one accent
BED = {'duvet_fab': '#BFA37C',          # sand linen duvet (the site's tan)
       'pillow_fab': '#D2C1A4',         # oat pillowcases
       'throw_fab': '#9B6A3F',          # cognac knit throw (the oak)
       'headboard_fab': '#6F5E4F'}      # taupe linen headboard
for m, h in BED.items(): tint(bpy.data.materials[m], lin(h))
tint(own_copy(bpy.data.objects['mattress'], 'sheet_fab', 'sheet_bed_fab'), lin('#DCCEB5'))      # ecru sheets, like the curtains
tint(own_copy(pa, 'accent_fab', 'accent_pillow_fab'), lin('#2F5B57'))                         # deep teal accent pillow (the walls)
log('bedding recoloured')

# ================================================================== 4. jacket on a hanger, and the cap
HX, HY, PZ = 5.85, -5.738, 1.746          # hook prong at x 5.85; the hanger hangs in the plane y = HY; prong axis height
WALL_Y = -5.8
def fabric_mat(name, src, rgba):
    m = bpy.data.materials.get(name) or bpy.data.materials[src].copy(); m.name = name; tint(m, rgba); return m
m_jk = bpy.data.materials['jacket_fab']
m_lin = fabric_mat('jacket_lining', 'jacket_fab', (0.010, 0.014, 0.030, 1))
m_btn = bpy.data.materials.get('jacket_button')
if not m_btn:
    m_btn = bpy.data.materials.new('jacket_button'); m_btn.use_nodes = True
    p = next(n for n in m_btn.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); p.inputs['Base Color'].default_value = (.028, .02, .016, 1); p.inputs['Roughness'].default_value = .35
m_wood, m_steel = bpy.data.materials['oak_veneer_pbr'], bpy.data.materials['brushed_steel']

def sstep(a, b, x):
    t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t)

# --- hanger: a curved wooden bar and a steel hook that curls over the prong
ZN = 1.688                         # hanger top at the centre (the jacket's neck point)
def hanger_z(x):                   # top line of the hanger's arms
    return ZN - .05 * (abs(x) / .215) ** 1.35
kill('coat_hanger')
bm = bmesh.new()
N = 28
for i in range(N):                 # the bar: a chain of short rounded boxes along the curve
    x0, x1 = -.215 + .43 * i / N, -.215 + .43 * (i + 1) / N
    a, b = Vector((x0, 0, hanger_z(x0) - ZN - .016)), Vector((x1, 0, hanger_z(x1) - ZN - .016))
    d = b - a; sub = bmesh.new(); box(sub, d.length / 2, 0, 0, d.length + .002, .012, .022, 0)
    merge_sub(bm, sub, Matrix.Translation(a) @ Matrix.Rotation(-math.atan2(d.z, d.x), 4, 'Y'))
def wire(bm, pts, r=.0026):
    for a, b in zip(pts, pts[1:]):
        a, b = Vector(a), Vector(b); d = b - a
        rot = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        res = bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=r, radius2=r, depth=d.length + .002, matrix=Matrix.Translation((a + b) / 2) @ rot)
        for f in {f for v in res['verts'] for f in v.link_faces}: f.material_index = 1
R = .0115                          # curl radius: the prong's 8 mm plus the wire
curl = [(R * math.cos(t), 0, PZ - ZN + R * math.sin(t)) for t in np.linspace(0, math.radians(215), 14)]
wire(bm, [(R, 0, -.016), (R, 0, PZ - ZN)] + curl)
hg = new_obj('coat_hanger', bm, [m_wood, m_steel], 'Front_Wall', loc=(HX, HY, ZN))
smart_uv(hg)

# --- the jacket: body, sleeves, collar, lapels, pocket flaps, buttons. Local frame: x across, +y towards the room, z up,
# origin at the hanger's top centre
kill('jacket')
HEM = .945 - ZN                    # hem height (local)
NA, NT = 56, 34
def a_w(t): return .214 + .014 * sstep(0, .2, t) - .008 * sstep(.25, .55, t) + .012 * sstep(.6, 1, t)
def b_f(t): return .006 + .045 * sstep(0, .14, t) + .006 * sstep(.14, .3, t) - .008 * sstep(.4, 1, t)
def b_b(t): return .006 + .027 * sstep(0, .14, t) - .004 * sstep(.4, 1, t)
def top_z(x): return hanger_z(min(abs(x), .215)) - ZN + .006
def fold(x, z, t, front):
    """hanging folds: vertical folds in the lower body, and diagonal drag folds from each shoulder point towards the
    centre, where the cloth hangs between the hanger's ends"""
    s = 0.0
    s += .0055 * sstep(.3, 1, t) * math.sin(x * 34 + (1.3 if front else .4) + 2.0 * t)
    s += .0025 * sstep(.5, 1, t) * math.sin(x * 71 + 3.0 * t)
    dg = abs(x) * 1.0 + (z - top_z(x)) * .55          # lines running down and in from the shoulder points
    s += .0035 * sstep(.03, .12, t) * (1 - sstep(.22, .4, t)) * math.sin(dg * 60)
    return s
bm = bmesh.new()
rows = []
for j in range(NT + 1):
    t = (j / NT) ** 1.15
    row = []
    for i in range(NA):
        th = 2 * math.pi * i / NA
        c, s = math.cos(th), math.sin(th)
        x = a_w(t) * math.copysign(abs(c) ** .62, c)
        front = s > 0
        y = (b_f(t) if front else b_b(t)) * math.copysign(abs(s) ** .62, s)
        z = top_z(x) + (HEM - top_z(x)) * t - .012 * sstep(.85, 1, t) * (1 if front and abs(x) < .1 else 0)
        y += fold(x, z, t, front) * (1 if front else -1) * abs(s) ** .5
        if j == 0: y = (.012 if front else -.012) * abs(s) ** .62
        row.append(bm.verts.new((x, y, z)))
    rows.append(row)
for j in range(NT):
    for i in range(NA):
        f = bm.faces.new((rows[j][i], rows[j + 1][i], rows[j + 1][(i + 1) % NA], rows[j][(i + 1) % NA])); f.material_index = 0
# shoulder seam: the front and back meet along the hanger top (pairs i and NA - i)
r0 = rows[0]
bm.faces.new((r0[0], r0[NA - 1], r0[1]))
for i in range(1, NA // 2 - 1):
    bm.faces.new((r0[i], r0[NA - i], r0[NA - i - 1], r0[i + 1]))
bm.faces.new((r0[NA // 2 - 1], r0[NA // 2 + 1], r0[NA // 2]))
hem = bmesh.ops.contextual_create(bm, geom=rows[-1])['faces']
for f in hem: f.material_index = 1
bmesh.ops.triangulate(bm, faces=hem)
TUBES = [(list(bm.faces), lambda c: Vector((0, 0, c.z + (.05 if c.z < HEM + .015 else 0))))]     # faces + the axis point they face away from
# the V between the lapels shows the lining
VZ = -.27                          # the break point (top button), below the neck
for f in bm.faces:
    if f.material_index: continue
    c = f.calc_center_median()
    if c.y > 0 and VZ < c.z < -.052 and abs(c.x) < np.interp(c.z, [VZ, VZ + .08, -.052 - .08, -.052], [.016, .025, .035, .044]):
        f.material_index = 1

def tube(bm, centre, radius, n_s=26, n_a=16, flat=.8, mat=0, folds=None, cap_end=True):
    """a tube along centre(s), s in [0,1]; radius(s); cross-section flattened in x"""
    rings = []
    for k in range(n_s + 1):
        s = k / n_s; c = Vector(centre(s)); d = (Vector(centre(min(1, s + .01))) - Vector(centre(max(0, s - .01)))).normalized()
        ux = Vector((1, 0, 0)); ux = (ux - d * ux.dot(d)).normalized(); uy = d.cross(ux)
        r = radius(s); ring = []
        for i in range(n_a):
            a = 2 * math.pi * i / n_a
            rr = r * (1 + (folds(s, a) if folds else 0))
            ring.append(bm.verts.new(c + ux * (rr * flat * math.cos(a)) + uy * (rr * math.sin(a))))
        rings.append(ring)
    for k in range(n_s):
        for i in range(n_a):
            f = bm.faces.new((rings[k][i], rings[k][(i + 1) % n_a], rings[k + 1][(i + 1) % n_a], rings[k + 1][i])); f.material_index = mat
    cf = []
    if cap_end:
        cf = bmesh.ops.contextual_create(bm, geom=rings[-1])['faces']
        for f in cf: f.material_index = 1
        cf = bmesh.ops.triangulate(bm, faces=cf)['faces']
    faces = list({f for r in rings for v in r for f in v.link_faces})
    cs = [Vector(centre(k / 60)) for k in range(61)]
    TUBES.append((faces, lambda c, cs=cs: min(cs, key=lambda q: (q - c).length) + (cs[-1] - cs[-2]).normalized() * (-.05 if (c - cs[-1]).length < .02 else 0)))
    return rings

for side in (-1, 1):                 # sleeves: from inside the shoulder, out over the shoulder point, then straight down
    sx = side
    sh = top_z(.2)
    pts = [Vector((sx * .175, .004, sh - .02)), Vector((sx * .222, .01, sh - .055)), Vector((sx * .238, .018, sh - .14)),
           Vector((sx * .241, .026, sh - .36)), Vector((sx * .236, .034, sh - .60))]
    def centre(s, pts=pts):
        # Catmull-Rom through the points
        u = s * (len(pts) - 1); k = min(int(u), len(pts) - 2); f = u - k
        p0, p1, p2, p3 = pts[max(0, k - 1)], pts[k], pts[k + 1], pts[min(len(pts) - 1, k + 2)]
        return .5 * ((2 * p1) + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f ** 3)
    def radius(s): return .062 * (1 - sstep(.0, .06, .06 - s) * .55) - .018 * sstep(.1, 1, s)
    def folds(s, a): return .05 * sstep(.45, .95, s) * math.sin(s * 46 + a * 2) * (.5 + .5 * math.cos(a)) + .03 * sstep(.25, .45, s) * (1 - sstep(.45, .6, s)) * math.sin(s * 60)
    tube(bm, centre, radius, folds=folds)

def front_y(x, z):
    """the jacket's front surface at (x, z), from the body grid"""
    t = min(1, max(0, (z - top_z(x)) / (HEM - top_z(x))))
    c = min(1, abs(x) / a_w(t)); s = (1 - c ** (2 / .62)) ** (.62 / 2) if c < 1 else 0
    return b_f(t) * s ** .62 + fold(x, z, t, True) * s ** .5

def closed_sweep(bm, frames, prof, mat=0):
    """sweep a closed 2D profile (out, up) along frames [(origin, out_vec, up_vec, scale)], capped at both ends"""
    rings = [[bm.verts.new(o + ov * (a * sc) + uv * (b * sc)) for a, b in prof] for o, ov, uv, sc in frames]
    fs = []
    n = len(prof)
    for r0, r1 in zip(rings, rings[1:]):
        for k in range(n):
            f = bm.faces.new((r0[k], r1[k], r1[(k + 1) % n], r0[(k + 1) % n])); f.material_index = mat; fs.append(f)
    for r in (rings[0], rings[-1]):
        f = bm.faces.new(r); f.material_index = mat; fs.append(f)
    bmesh.ops.recalc_face_normals(bm, faces=fs)
    tri = bmesh.ops.triangulate(bm, faces=[f for f in fs if len(f.verts) > 4], ngon_method='EAR_CLIP')
    return fs

# collar: a stand that folds over, around the back of the hanger's neck, and forward to the gorge on each side
GZ = -.052                           # gorge height (where collar meets lapel)
prof = [(0, 0), (0, .024), (.007, .031), (.027, .004), (.024, -.001), (.006, .02), (.004, 0)]   # closed fold, ~4 mm cloth
frames = []
A0, A1, NCOL = math.pi - .62, 2 * math.pi + .62, 40
for i in range(NCOL + 1):
    ang = A0 + (A1 - A0) * i / NCOL
    rx, ry = .062, .05
    o = Vector((rx * math.cos(ang), ry * math.sin(ang) + .004, 0))
    out = Vector((math.cos(ang) / rx, math.sin(ang) / ry, 0)).normalized()
    fr = sstep(0, 1, max(0, math.sin(ang)) / math.sin(.62))      # 0 round the back, 1 at the front ends
    o.z = top_z(o.x) - .002 + (GZ - top_z(o.x)) * fr
    o.y = o.y * (1 - fr) + (front_y(o.x, o.z) + .001) * fr
    up = Vector((0, -.35 * fr, 1)).normalized()
    ov = (out - up * out.dot(up)).normalized()
    frames.append((o, ov, up, 1 - .3 * fr))
for f in closed_sweep(bm, frames, prof):
    if f.is_valid: f.smooth = True

def flap(bm, outline, lift, mat=0):
    """a flat piece lying on the jacket front, `lift` above it; outline (x, z) may be concave: ear-clipped"""
    n = len(outline)
    top_ring = [bm.verts.new((x, front_y(x, z) + lift, z)) for x, z in outline]
    base_ring = [bm.verts.new((x, front_y(x, z) - .002, z)) for x, z in outline]
    f = bm.faces.new(top_ring); f.material_index = mat; f.normal_update()
    if f.normal.y < 0: f.normal_flip()
    tops = bmesh.ops.triangulate(bm, faces=[f], ngon_method='EAR_CLIP')['faces']
    for t in tops:
        t.normal_update()
        if t.normal.y < 0: t.normal_flip()
    cc = Vector((sum(p[0] for p in outline) / n, 0, sum(p[1] for p in outline) / n))
    for i in range(n):
        f = bm.faces.new((base_ring[i], base_ring[(i + 1) % n], top_ring[(i + 1) % n], top_ring[i])); f.material_index = mat
        f.normal_update(); m_ = f.calc_center_median(); d = Vector((m_.x, 0, m_.z)) - cc
        if f.normal.dot(d) < 0: f.normal_flip()
for side in (-1, 1):                 # notch lapels, rolled open down to the top button
    s = side
    outline = [(s * .042, GZ + .004), (s * .060, GZ + .002), (s * .104, GZ - .020), (s * .113, GZ - .045), (s * .096, GZ - .11), (s * .06, VZ + .07),
               (s * .014, VZ), (s * .022, VZ + .08), (s * .032, GZ - .08)]
    flap(bm, outline, .006)
for side in (-1, 1):                 # pocket flaps
    x0 = side * .118
    out = [(x0 - .07, HEM + .2), (x0 + .07, HEM + .2), (x0 + .068, HEM + .155), (x0 - .068, HEM + .155)]
    if side < 0: out = out[::-1]
    flap(bm, out, .003)
for zb in (VZ - .004, VZ - .11):     # buttons
    p = Vector((.0, front_y(0, zb) + .002, zb))
    cyl(bm, p.x, p.y + .002, p.z, .0105, .005, 2, axis='Y', segs=14)
for faces, axis in TUBES:
    for f in faces:
        if not f.is_valid: continue
        f.normal_update(); c = f.calc_center_median(); f.smooth = True
        if f.normal.dot(c - axis(c)) < 0: f.normal_flip()
jk = new_obj('jacket', bm, [m_jk, m_lin, m_btn], 'Front_Wall', loc=(HX, HY, ZN), smooth=None)
# keep it off the wall: anything closer than 6 mm lies flat against it, as cloth does
for v in jk.data.vertices:
    wy = HY + v.co.y
    if wy < WALL_Y + .006: v.co.y = WALL_Y + .006 - HY + (wy - (WALL_Y + .006)) * .05
    if ZN + v.co.z > 1.715 and HY + v.co.y < -5.768: v.co.y = -5.768 - HY      # clear of the rack board's underside
box_uv(jk)
log('jacket: %d faces' % len(jk.data.polygons))

# --- the cap: a six-panel crown and a curved peak, hung by its back strap on the right-hand hook
kill('cap_hanging')
CX = 6.37
bm = bmesh.new()
RX, RY, HC = .094, .104, .102
NL, NP = 36, 12
rings = []
for k in range(NP):
    ph = (math.pi / 2) * k / NP
    ring = []
    for i in range(NL):
        la = 2 * math.pi * i / NL
        seam = -.004 * max(0, math.cos(6 * la)) ** 24 * math.sin(ph * 2) ** .5      # stitched panel seams
        r = math.cos(ph) * (1 + seam)
        z = HC * math.sin(ph) ** .85
        ring.append(bm.verts.new((RX * r * math.cos(la), RY * r * math.sin(la) + .006 * math.sin(ph), z)))
    rings.append(ring)
for k in range(NP - 1):
    for i in range(NL):
        bm.faces.new((rings[k][i], rings[k][(i + 1) % NL], rings[k + 1][(i + 1) % NL], rings[k + 1][i]))
tv = bm.verts.new((0, .006, HC))
for i in range(NL): bm.faces.new((rings[-1][i], rings[-1][(i + 1) % NL], tv))
cyl(bm, 0, .006, HC + .002, .009, .007, 0, segs=12)           # top button
# peak: from the front of the crown rim, curved down at the sides
NU, NV = 16, 5
pk = []
for i in range(NU + 1):
    u = -1 + 2 * i / NU
    la = -math.pi / 2 + u * 1.2
    p0 = Vector((RX * math.cos(la), RY * math.sin(la), .004))
    outd = Vector((math.cos(la) * .6, math.sin(la), 0)).normalized()
    L = .072 * (1 - (abs(u) * .82) ** 2) ** .5 + .004
    col_ = []
    for k in range(NV + 1):
        v = k / NV
        q = p0 + outd * (L * v)
        q.z = .004 - v * L * math.tan(math.radians(12)) - .016 * u * u * v
        col_.append(q)
    pk.append(col_)
top_v = [[bm.verts.new(q) for q in col_] for col_ in pk]
bot_v = [[bm.verts.new(q - Vector((0, 0, .004))) for q in col_] for col_ in pk]
for i in range(NU):
    for k in range(NV):
        bm.faces.new((top_v[i][k], top_v[i + 1][k], top_v[i + 1][k + 1], top_v[i][k + 1]))
        bm.faces.new((bot_v[i][k + 1], bot_v[i + 1][k + 1], bot_v[i + 1][k], bot_v[i][k]))
for i in range(NU):
    bm.faces.new((top_v[i][NV], top_v[i + 1][NV], bot_v[i + 1][NV], bot_v[i][NV]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
cap = new_obj('cap_hanging', bm, [bpy.data.materials['accent_fab']], 'Front_Wall', smooth=True)
sol = cap.modifiers.new('sol', 'SOLIDIFY'); sol.thickness = .003; sol.offset = -1
# apply it: a live Solidify gives the inner shell the same lightmap UVs as the outer one, and the dark inside of the cap
# then overwrites the outside's light in the bake (the cap came out black)
_dg = bpy.context.evaluated_depsgraph_get(); _me = bpy.data.meshes.new_from_object(cap.evaluated_get(_dg))
cap.modifiers.remove(sol); _old = cap.data; cap.data = _me; _me.name = 'cap_hanging'; bpy.data.meshes.remove(_old)
# hang it: crown towards the room, back rim up, resting on the prong; the peak's tip leans against the wall
cap.rotation_mode = 'QUATERNION'
base = Matrix(((-1, 0, 0), (0, 0, 1), (0, 1, 0)))              # local z -> +y (room), local y (back) -> +z (up)
def hang(tilt):
    R_ = Matrix.Rotation(-tilt, 3, 'X') @ base
    cap.rotation_quaternion = R_.to_quaternion()
    rim_back = R_ @ Vector((0, RY, 0))                       # the back rim rests on top of the prong (prong top at PZ + .008)
    cap.location = (CX, -5.745 - rim_back.y, PZ + .008 + .003 - rim_back.z)
    bpy.context.view_layer.update(); return world_verts(cap)
TILT = 0.0
for k in range(0, 41):                                       # the cap swings in until its peak touches the wall
    P = hang(math.radians(k * .5))
    if P[:, 1].min() < WALL_Y + .004: break
    TILT = math.radians(k * .5)
P = hang(TILT)
log('cap tilt %.1f deg' % math.degrees(TILT))
log('cap: y %.3f..%.3f  z %.3f..%.3f' % (P[:, 1].min(), P[:, 1].max(), P[:, 2].min(), P[:, 2].max()))
box_uv(cap)
print('\n'.join(LOG))
