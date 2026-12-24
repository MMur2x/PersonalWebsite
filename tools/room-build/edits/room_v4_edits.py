"""Room v4 model edits. Run inside mayne-room.blend AND mayne-room_bake.blend (same result in both):
   exec(open(r'<repo>/tools/room-build/edits/room_v4_edits.py', encoding='utf-8').read())
1. the two monitors grow from 32-inch class (70.8 x 39.8 cm picture) to 86.6 x 48.7 cm (39-inch class, +22% each way, 16:9),
   on the same dual arm, raised 6.5 cm; the desk lamp moves 17 cm left to make room. Screen lights, note, cables and
   spot_monitor follow.
2. the string lights: one continuous wire around the whole room just below the ceiling, in swags between small hooks,
   pulled tighter over the window and curtain rod, plugged into the outlet in the back-left corner by a cord down the corner.
   Low-poly bulbs (one template, copied along the wire) in a repeating red / amber / green / blue / pink sequence, plus
   18 coloured strip lights (area lights, about one per 1.3 m of wall) for the broad glow. All in the 'practical' layer.
Safe to run twice."""
import bpy, bmesh, math, os
from mathutils import Vector, Matrix, Euler

ART = os.path.join(os.path.dirname(bpy.data.filepath), 'art')
REPO = r'C:\Users\Owner\Project_s\Code Projects\Portfolio Personal Website'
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

def replace_mesh(o, bm, mats, smooth=False):
    """new geometry for an existing object (the object itself, its name and collection stay)"""
    bmesh.ops.dissolve_degenerate(bm, dist=1e-6, edges=bm.edges[:])
    old = o.data; me = bpy.data.meshes.new(old.name + '_v4'); bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(m)
    for p in me.polygons: p.use_smooth = smooth
    o.data = me; o.location = (0, 0, 0); o.rotation_euler = (0, 0, 0); o.scale = (1, 1, 1)
    if old.users == 0: bpy.data.meshes.remove(old)
    me.name = o.name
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

def lin(hexs):
    c = [int(hexs[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c) + (1.0,)

def set_spline(obj, pts_v):
    sp = obj.data.splines[0]; pts = sp.bezier_points if sp.type == 'BEZIER' else sp.points
    for p, v in zip(pts, pts_v):
        if sp.type == 'BEZIER': p.co = Vector(v); p.handle_left_type = p.handle_right_type = 'AUTO'
        else: p.co = (v[0], v[1], v[2], 1)

# ================================================================== 1. bigger monitors
W, H, DEPTH = 0.880, 0.518, 0.024          # shell; picture 86.6 x 48.7 cm (16:9, 39-inch class)
SW, SH = 0.866, 0.487
XC, Y0, ZC, TOE, GAP = 1.78, -0.36, 1.30, math.radians(12.5), 0.02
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
    box(sub, 0, DEPTH + .022, -.014, .56, .044, .34, M_SHELL, bevel=.013, segs=3)     # rear housing, scaled with the panel
    box(sub, 0, DEPTH + .05, -.014, .11, .012, .11, M_VESA, bevel=.002)
    zc = (H / 2 - .009) - SH / 2
    vs = [sub.verts.new((x, -.0008, z)) for x, z in ((-SW / 2, zc - SH / 2), (SW / 2, zc - SH / 2), (SW / 2, zc + SH / 2), (-SW / 2, zc + SH / 2))]
    f = sub.faces.new(vs); f.material_index = M_SL if side < 0 else M_SR
    uv = sub.loops.layers.uv.new('UVMap')
    for l, t in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): l[uv].uv = t
    th = TOE if side < 0 else -TOE
    cx = XC + side * (GAP / 2 + W / 2 * math.cos(TOE)); cy = Y0 - W / 2 * math.sin(TOE)
    merge_sub(bm, sub, Matrix.Translation((cx, cy, ZC)) @ Matrix.Rotation(th, 4, 'Z'))
    back = Vector((cx, cy, ZC)) + Matrix.Rotation(th, 3, 'Z') @ Vector((0, DEPTH + .056, -.014))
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
cyl(bm, PX, PY, .78 + .31, .021, .60, M_ARM)                       # pole (a little taller for the raised screens)
cyl(bm, PX, PY, 1.395, .024, .016, M_ARM)
for side, back in ((-1, backL), (1, backR)):
    z = back.z
    a = Vector((PX, PY, z)); e = Vector((PX + side * .30, PY - .05, z))      # two-segment arm: pole -> elbow -> mount
    arm_seg(bm, a, e); arm_seg(bm, e, back)
    cyl(bm, e.x, e.y, z, .027, .05, M_ARM)
    cyl(bm, back.x, back.y, z, .025, .062, M_ARM)
    cyl(bm, PX, PY, z, .028, .052, M_ARM)
mon = new_obj('monitor', bm, mats, 'Desk_Corner')
smart_uv(mon, keep_faces_mat={M_SL, M_SR})
outer = GAP / 2 + W * math.cos(TOE)
log('monitor: two %.1f x %.1f cm pictures, centre x %.2f, outer edges x %.3f..%.3f, z %.3f..%.3f' % (SW * 100, SH * 100, XC, XC - outer, XC + outer, ZC - H / 2, ZC + H / 2))

Lm = bpy.data.objects['L_monitor']
Lm2 = bpy.data.objects.get('L_monitor2')
if not Lm2:
    Lm2 = Lm.copy(); Lm2.data = Lm.data.copy(); Lm2.name = 'L_monitor2'; Lm2.data.name = 'L_monitor2'
    for c in Lm.users_collection: c.objects.link(Lm2)
for L, c, th in ((Lm, cL, thL), (Lm2, cR, thR)):
    n = Matrix.Rotation(th, 3, 'Z') @ Vector((0, -1, 0))
    L.location = c + n * .03; L.rotation_euler = Euler((-math.pi / 2, 0, th)); L.data.size = SW; L.data.size_y = SH
    L.data.energy = 4.0 * (SW * SH) / (.6 * .34)          # same brightness per square metre as the original 27-inch panels
note = bpy.data.objects['note_monitor']
note.location = cL + Matrix.Rotation(thL, 3, 'Z') @ Vector((-(W / 2 - .04), -.0016, -(H / 2 - .068))); note.rotation_euler = Euler((0, 0.1396, thL))
set_spline(bpy.data.objects['cable_monitor'], [(backL.x + .03, backL.y + .012, ZC - .1), (1.5, -.19, .98), (1.6, -.15, .8), (1.4, -.08, .5), (.95, -.12, .06), (.9, -.27, .02)])
cab2 = bpy.data.objects.get('cable_monitor2')
if not cab2:
    cab = bpy.data.objects['cable_monitor']; cab2 = cab.copy(); cab2.data = cab.data.copy(); cab2.name = 'cable_monitor2'
    for c in cab.users_collection: c.objects.link(cab2)
set_spline(cab2, [(backR.x - .03, backR.y + .012, ZC - .1), (1.95, -.19, .98), (1.85, -.14, .8), (1.6, -.08, .5), (1.0, -.12, .06), (.95, -.25, .02)])
bpy.data.objects['spot_monitor'].location = (XC, Y0 - .03, ZC + .02)

# the desk lamp moves 17 cm left (its shade would otherwise touch the left screen); everything that belongs to it follows
LAMP_X = 0.92 - 0.17
lamp = bpy.data.objects['lamp']; dx = LAMP_X - lamp.location.x
if abs(dx) > 1e-4:
    for n in ('lamp', 'lamp_bulb', 'L_desk_lamp', 'spot_lamp', 'cable_lamp'):
        o = bpy.data.objects.get(n)
        if o: o.location.x += dx
    log('lamp moved %.3f m in x' % dx)

# ================================================================== 2. string lights around the whole room
ROOM_W, ROOM_D, CEIL = 6.7, 5.8, 2.9
OFF, ZCLIP, SPAN, STEP = .025, 2.82, .6, .22      # wire 2.5 cm off the wall, hooks 8 cm below the ceiling, ~60 cm swags, a bulb every 22 cm
COLORS = [('red', '#ff2a1f'), ('amber', '#ffa41c'), ('green', '#2bd45a'), ('blue', '#2f6bff'), ('pink', '#ff4fc8')]
X0, X1, YB, YF = OFF, ROOM_W - OFF, -OFF, -ROOM_D + OFF
CORNERS = [(X0, YB), (X1, YB), (X1, YF), (X0, YF), (X0, YB)]     # back wall -> right -> front -> left, back to the start

def sag(a, b):
    """over the window and curtain rod (back wall, x 3.3..5.85) the string is pulled almost straight"""
    if a[1] > -.1 and b[1] > -.1 and max(a[0], b[0]) > 3.2 and min(a[0], b[0]) < 5.95: return .012
    return .045

clips, spans = [], []
for i in range(4):
    a, b = Vector(CORNERS[i]), Vector(CORNERS[i + 1]); L = (b - a).length; n = max(1, round(L / SPAN))
    pts = [a + (b - a) * (k / n) for k in range(n + 1)]
    for k in range(n): spans.append((pts[k], pts[k + 1], sag(pts[k], pts[k + 1]), i))
    clips += pts[:-1]

# wire: plug -> along the back wall to the corner -> up the corner -> around the room -> ends at the first hook
PLUG = Vector((.24, -.012, .37))
cord = [PLUG + Vector((-.03, 0, 0)), Vector((.06, -.012, .37)), Vector((.012, -.012, .40)), Vector((.012, -.012, ZCLIP - .06)), Vector((X0, YB, ZCLIP))]
wire_pts = list(cord)
bulbs = []    # (position of the socket top, colour index)
dist_since = STEP / 2; ci = 0
for a, b, s, wall in spans:
    N = 12
    seg = [Vector((a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, ZCLIP - 4 * s * t * (1 - t))) for t in (k / N for k in range(N + 1))]
    wire_pts += seg[1:]
    for p, q in zip(seg, seg[1:]):
        d = (q - p).length; u = 0.0
        while dist_since + (d - u) >= STEP:
            u += STEP - dist_since; dist_since = 0.0
            bulbs.append((p + (q - p) * (u / d), ci % len(COLORS))); ci += 1
        dist_since += d - u
wire = bpy.data.objects['fairy_wire']
cu = wire.data
while cu.splines: cu.splines.remove(cu.splines[0])
sp = cu.splines.new('POLY'); sp.points.add(len(wire_pts) - 1)
for p, v in zip(sp.points, wire_pts): p.co = (v.x, v.y, v.z, 1)
wire.location = (0, 0, 0); wire.rotation_euler = (0, 0, 0); wire.scale = (1, 1, 1)
cu.bevel_depth = .0012; cu.bevel_resolution = 1; cu.resolution_u = 1
log('string: %d hooks, %d bulbs, wire %.1f m around the room + %.1f m cord' % (len(clips), len(bulbs), sum((q - p).length for p, q in zip(wire_pts[4:], wire_pts[5:])), sum((q - p).length for p, q in zip(wire_pts[:5], wire_pts[1:5]))))

# bulb materials: one per colour; glow strengths per layer are in mr_mode.py (NIGHT_EMIT / DAY_EMIT)
wire_mat = wire.material_slots[0].material if wire.material_slots else bpy.data.materials['fairy_wire']
src = bpy.data.materials['fairy_bulb']
bulb_mats = []
for name, hexs in COLORS:
    m = bpy.data.materials.get('fairy_bulb_' + name) or src.copy(); m.name = 'fairy_bulb_' + name
    p = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    c = lin(hexs); p.inputs['Emission Color'].default_value = c
    p.inputs['Base Color'].default_value = tuple(.35 + .65 * x for x in c[:3]) + (1.0,)
    bulb_mats.append(m)

# one low-poly bulb (socket + 6-sided bulb, 42 triangles), copied to every position
def bulb_template():
    t = bmesh.new()
    ring = lambda r, z: [t.verts.new((r * math.cos(k * math.pi / 3), r * math.sin(k * math.pi / 3), z)) for k in range(6)]
    s0, s1 = ring(.0052, -.002), ring(.0052, -.013)
    b1, b2 = ring(.0052, -.013), ring(.0095, -.021)
    b3 = ring(.0072, -.032); tip = t.verts.new((0, 0, -.038))
    def band(r0, r1, mi):
        for k in range(6):
            f = t.faces.new((r0[k], r0[(k + 1) % 6], r1[(k + 1) % 6], r1[k])); f.material_index = mi
    band(s0, s1, 0); band(b1, b2, 1); band(b2, b3, 1)
    for k in range(6):
        f = t.faces.new((b3[k], b3[(k + 1) % 6], tip)); f.material_index = 1
    bmesh.ops.recalc_face_normals(t, faces=t.faces[:])
    return t
tm = bpy.data.meshes.new('_bulb'); tb = bulb_template(); tb.to_mesh(tm); tb.free()
bm = bmesh.new()
for pos, c in bulbs:
    sub = bmesh.new(); sub.from_mesh(tm)
    for f in sub.faces:
        if f.material_index == 1: f.material_index = 1 + c
    merge_sub(bm, sub, Matrix.Translation(pos - Vector((0, 0, .0012))) @ Matrix.Rotation(c * .7, 4, 'Z'))
bpy.data.meshes.remove(tm)
replace_mesh(bpy.data.objects['fairy_bulbs'], bm, [wire_mat] + bulb_mats, smooth=True)

# hooks: the five existing hooks take the first back-wall positions; the rest are new, same shape (a 6 mm pin, 3 cm off the wall)
hooks = sorted([o for o in bpy.data.objects if o.name.startswith('fairy_hook')], key=lambda o: o.name)
hook_mat = hooks[0].material_slots[0].material if hooks and hooks[0].material_slots else wire_mat
def wall_normal(p):
    if p.y > -.1: return Vector((0, -1, 0))
    if p.x > ROOM_W - .1: return Vector((-1, 0, 0))
    if p.y < -ROOM_D + .1: return Vector((0, 1, 0))
    return Vector((1, 0, 0))
def hook_pose(p):
    n = wall_normal(p); wall = Vector((p.x, p.y, 0)) - n * OFF   # point on the wall behind the wire
    return Vector((wall.x, wall.y, ZCLIP + .0042)) + n * .015, n
back_clips = [p for p in clips if p.y > -.1 and .1 < p.x < ROOM_W - .1]
for o, p in zip(hooks, back_clips):
    c, n = hook_pose(p); o.location = c; o.rotation_euler = (0, 0, 0)
    me = o.data; bb = [Vector(v) for v in o.bound_box]; ctr = sum(bb, Vector()) / 8
    o.location = c - ctr        # the hook's mesh centre lands on the pose
used = {(round(p.x, 3), round(p.y, 3)) for p in back_clips[:len(hooks)]}
bm = bmesh.new()
for p in clips:
    if (round(p.x, 3), round(p.y, 3)) in used: continue
    c, n = hook_pose(p)
    sx, sy = (.006, .03) if abs(n.y) > .5 else (.03, .006)
    box(bm, c.x, c.y, c.z, sx, sy, .006, 0)
fc = bpy.data.objects.get('fairy_clips')
if fc: replace_mesh(fc, bm, [hook_mat])
else: new_obj('fairy_clips', bm, [hook_mat], 'Desk_Corner')

# the plug in the back-left outlet
bm = bmesh.new()
box(bm, PLUG.x, -.011, PLUG.z, .028, .022, .036, 0, bevel=.003)
box(bm, PLUG.x - .02, -.012, PLUG.z, .014, .009, .009, 0, bevel=.002)       # strain relief where the cord leaves
pg = bpy.data.objects.get('fairy_plug')
if pg: replace_mesh(pg, bm, [hook_mat])
else: new_obj('fairy_plug', bm, [hook_mat], 'Desk_Corner')

# strip lights: about one per 1.3 m of wall, 10 cm out from the wall just under the string, facing down and 30 degrees into
# the room (a soft wash down the upper wall and light into the room). Colour: the bulb colours in turn, half-blended with the
# string's average so the glow is tinted, not a disco. Names fairy_light_NN: the 'practical' bake picks them up by name.
avg = [sum(lin(h)[k] for _, h in COLORS) / len(COLORS) for k in range(3)]
mx = max(avg); avg = [x / mx for x in avg]
old = sorted([o for o in bpy.data.objects if o.type == 'LIGHT' and o.name.startswith('fairy_light_')], key=lambda o: o.name)
strips = []
for i in range(4):
    a, b = Vector(CORNERS[i]), Vector(CORNERS[i + 1]); L = (b - a).length; n = max(1, round(L / 1.35))
    along = (b - a).normalized(); inward = wall_normal(a + along * .5)
    for k in range(n):
        mid = a + along * (L * (k + .5) / n)
        strips.append((mid, along, inward, L / n * .85))
STRIP_W = 2.2       # watts per strip (night); tuned against the lamps and moonlight
for j, (mid, along, inward, length) in enumerate(strips):
    name = 'fairy_light_%02d' % j
    o = old[j] if j < len(old) else None
    if o is None:
        o = bpy.data.objects.get(name)
    if o is None:
        d = bpy.data.lights.new(name, 'AREA'); o = bpy.data.objects.new(name, d); coll('Lights_Night').objects.link(o)
    if o.data.type != 'AREA':
        d = bpy.data.lights.new(name, 'AREA'); o.data = d
    o.name = name; o.data.name = name
    d = o.data; d.shape = 'RECTANGLE'; d.size = length; d.size_y = .05; d.energy = STRIP_W
    c = lin(COLORS[j % len(COLORS)][1]); col = [.5 * c[k] / max(c[:3]) + .5 * avg[k] for k in range(3)]
    d.color = tuple(x / max(col) for x in col)
    try: d.use_shadow = True
    except Exception: pass
    emit = (Vector((0, 0, -1)) * math.cos(math.radians(30)) + Vector((inward.x, inward.y, 0)) * math.sin(math.radians(30))).normalized()
    zax = -emit; xax = Vector((along.x, along.y, 0)).normalized(); yax = zax.cross(xax)
    rot = Matrix((xax, yax, zax)).transposed()
    pos = Vector((mid.x, mid.y, 2.77)) + Vector((inward.x, inward.y, 0)) * .075
    o.matrix_world = Matrix.Translation(pos) @ rot.to_4x4()
    o['mr_off'] = 0
    if 'mr_off' in o: del o['mr_off']
for o in [o for o in bpy.data.objects if o.type == 'LIGHT' and o.name.startswith('fairy_light_') and int(o.name[12:14]) >= len(strips) and len(o.name) == 14]:
    o['mr_off'] = 1; o.hide_render = True; log('spare light switched off', o.name)
log('strip lights: %d, %.1f W each' % (len(strips), STRIP_W))

# ================================================================== 3. bake helper texts: the new bulb materials glow in the 'practical' layer
BULB_NIGHT, BULB_DAY = 40.0, 3.0
t = bpy.data.texts.get('mr_mode.py'); s = t.as_string() if t else ''
for name, _ in COLORS:
    k = "'fairy_bulb_%s'" % name
    if k not in s:
        s = s.replace("NIGHT_EMIT = {", "NIGHT_EMIT = {%s: %.1f, " % (k, BULB_NIGHT), 1).replace("DAY_EMIT = {", "DAY_EMIT = {%s: %.1f, " % (k, BULB_DAY), 1)
if t: t.from_string(s)
if 'mr_step5.py' in bpy.data.texts:   # only the bake file carries the bake helpers
    bpy.data.texts['mr_step5.py'].from_string(open(os.path.join(REPO, 'tools', 'room-build', 'pipeline', 'mr_step5.py'), encoding='utf-8').read())
print('\n'.join(LOG))
