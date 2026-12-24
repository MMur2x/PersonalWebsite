"""Room v2 model edits. Run inside mayne-room.blend AND mayne-room_bake.blend (same result in both):
   exec(open(r'<repo>/tools/room-build/edits/room_v2_edits.py').read())
1. one ultrawide monitor -> two 27-inch class 16:9 monitors on a dual arm (screens: art/monitorL.png, art/monitorR.png)
2. the hoodie on the desk chair is removed
3. plant_corner (the potted plant next to the guitar) is removed; a small combo amp fills the spot
Safe to run twice."""
import bpy, bmesh, math, os
from mathutils import Vector, Matrix, Euler

ART = os.path.join(os.path.dirname(bpy.data.filepath), 'art')
LOG = []
def log(*a): LOG.append(' '.join(str(x) for x in a))

def kill(name):
    o = bpy.data.objects.get(name)
    if o: bpy.data.objects.remove(o, do_unlink=True); log('removed', name)

def coll(name): return bpy.data.collections[name]

def box(bm, cx, cy, cz, sx, sy, sz, mat_index, bevel=0.0, segs=2):
    """axis-aligned box in the bmesh, centre (cx,cy,cz), full sizes (sx,sy,sz); returns its faces"""
    r = bmesh.ops.create_cube(bm, size=1.0)
    vs = r['verts']
    for v in vs: v.co = Vector((cx + v.co.x * sx, cy + v.co.y * sy, cz + v.co.z * sz))
    faces = list({f for v in vs for f in v.link_faces})
    for f in faces: f.material_index = mat_index
    if bevel > 0:
        edges = list({e for f in faces for e in f.edges})
        res = bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=segs, profile=.5, affect='EDGES', clamp_overlap=True)
        for f in res.get('faces', []): f.material_index = mat_index
        faces = list({f for v in bm.verts for f in v.link_faces if f.material_index == mat_index})
    return faces

def cyl(bm, cx, cy, cz, r, h, mat_index, axis='Z', segs=20):
    m = Matrix.Translation((cx, cy, cz))
    if axis == 'Y': m = m @ Matrix.Rotation(math.pi / 2, 4, 'X')
    if axis == 'X': m = m @ Matrix.Rotation(math.pi / 2, 4, 'Y')
    res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r, radius2=r, depth=h, matrix=m)
    for f in {f for v in res['verts'] for f in v.link_faces}: f.material_index = mat_index

def new_obj(name, bm, mats, collection, loc=(0, 0, 0)):
    bmesh.ops.dissolve_degenerate(bm, dist=1e-6, edges=bm.edges[:])   # bevel clamping can leave zero-area faces; they break UV packing
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(m)
    o = bpy.data.objects.new(name, me); o.location = loc; coll(collection).objects.link(o)
    for p in me.polygons: p.use_smooth = False
    return o

def smart_uv(o, keep_faces_mat=None):
    """UVMap for the procedural materials (they read the UV through a UV Map node). Faces using keep_faces_mat keep their UVs."""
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

# ------------------------------------------------------------------ 1. two monitors
W, H, DEPTH = 0.615, 0.372, 0.022          # 27-inch class: 59.7 x 33.6 cm picture, thin bezels
SW, SH = 0.597, 0.336                      # picture area
XC, Y0, ZC, TOE = 1.66, -0.30, 1.205, math.radians(10)
img_l = bpy.data.images.load(os.path.join(ART, 'monitorL.png'), check_existing=True)
img_r = bpy.data.images.load(os.path.join(ART, 'monitorR.png'), check_existing=True)
scr_l = bpy.data.materials['screen_monitor']
next(n for n in scr_l.node_tree.nodes if n.type == 'TEX_IMAGE').image = img_l
scr_r = bpy.data.materials.get('screen_monitor2') or scr_l.copy(); scr_r.name = 'screen_monitor2'
next(n for n in scr_r.node_tree.nodes if n.type == 'TEX_IMAGE').image = img_r
M_SHELL, M_ARM, M_VESA, M_SL, M_SR = range(5)
mats = [bpy.data.materials['plastic_black'], bpy.data.materials['powder_black'], bpy.data.materials['alu_spacegrey'], scr_l, scr_r]

def monitor_part(bm, side):
    """one monitor in its own frame: front of the panel at y=0, facing -y, centred on x=0, z=0"""
    sub = bmesh.new()
    box(sub, 0, DEPTH / 2, 0, W, DEPTH, H, M_SHELL, bevel=.004)
    box(sub, 0, DEPTH + .02, -.01, .42, .04, .26, M_SHELL, bevel=.012, segs=3)
    box(sub, 0, DEPTH + .046, -.01, .11, .012, .11, M_VESA, bevel=.002)
    zc = (H / 2 - .009) - SH / 2
    vs = [sub.verts.new((x, -.0008, z)) for x, z in ((-SW / 2, zc - SH / 2), (SW / 2, zc - SH / 2), (SW / 2, zc + SH / 2), (-SW / 2, zc + SH / 2))]
    f = sub.faces.new(vs); f.material_index = M_SL if side < 0 else M_SR
    uv = sub.loops.layers.uv.new('UVMap')
    for l, t in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): l[uv].uv = t
    th = TOE if side < 0 else -TOE
    cx = XC + side * (.004 + W / 2 * math.cos(TOE)); cy = Y0 - W / 2 * math.sin(TOE)
    bmesh.ops.transform(sub, matrix=Matrix.Translation((cx, cy, ZC)) @ Matrix.Rotation(th, 4, 'Z'), verts=sub.verts)
    me = bpy.data.meshes.new('_tmp'); sub.to_mesh(me); sub.free(); bm.from_mesh(me); bpy.data.meshes.remove(me)
    back = Vector((cx, cy, ZC)) + Matrix.Rotation(th, 3, 'Z') @ Vector((0, DEPTH + .052, -.01))
    return Vector((cx, cy, ZC)), th, back

kill('monitor')
bm = bmesh.new(); bm.loops.layers.uv.new('UVMap')
cL, thL, backL = monitor_part(bm, -1)
cR, thR, backR = monitor_part(bm, +1)
# dual arm: desk clamp, pole, two arms out to the mounts
PX, PY = XC, -.19
box(bm, PX, PY, .79, .085, .1, .022, M_ARM, bevel=.004)
cyl(bm, PX, PY, .78 + .29, .019, .56, M_ARM)
cyl(bm, PX, PY, 1.355, .022, .016, M_ARM)
for back in (backL, backR):
    a = Vector((PX, PY, back.z)); d = back - a; L = d.length; ang = math.atan2(d.y, d.x)
    sub = bmesh.new(); box(sub, L / 2, 0, 0, L, .046, .03, M_ARM, bevel=.006)
    bmesh.ops.transform(sub, matrix=Matrix.Translation(a) @ Matrix.Rotation(ang, 4, 'Z'), verts=sub.verts)
    me = bpy.data.meshes.new('_tmp'); sub.to_mesh(me); sub.free(); bm.from_mesh(me); bpy.data.meshes.remove(me)
    cyl(bm, back.x, back.y, back.z, .024, .06, M_ARM)
    cyl(bm, PX, PY, back.z, .026, .05, M_ARM)
mon = new_obj('monitor', bm, mats, 'Desk_Corner')
smart_uv(mon, keep_faces_mat={M_SL, M_SR})
for p in mon.data.polygons:
    p.use_smooth = False
log('monitor: two 27-inch screens, centre x %.2f, %d faces' % (XC, len(mon.data.polygons)))

# the monitor light (baked into the night layer): one soft panel per screen
Lm = bpy.data.objects['L_monitor']
Lm2 = bpy.data.objects.get('L_monitor2')
if not Lm2:
    Lm2 = Lm.copy(); Lm2.data = Lm.data.copy(); Lm2.name = 'L_monitor2'; Lm2.data.name = 'L_monitor2'
    for c in Lm.users_collection: c.objects.link(Lm2)
for L, c, th in ((Lm, cL, thL), (Lm2, cR, thR)):
    n = Matrix.Rotation(th, 3, 'Z') @ Vector((0, -1, 0))
    L.location = c + n * .03; L.rotation_euler = Euler((-math.pi / 2, 0, th)); L.data.size = .6; L.data.size_y = .34; L.data.energy = 4.0
# the sticky note moves onto the left screen's corner
note = bpy.data.objects['note_monitor']
note.location = cL + Matrix.Rotation(thL, 3, 'Z') @ Vector((-.268, -.0016, -.118)); note.rotation_euler = Euler((0, 0.1396, thL))
# cables: the old one now leaves the left screen; a copy leaves the right one
cab = bpy.data.objects['cable_monitor']; sp = cab.data.splines[0]
pts = sp.bezier_points if sp.type == 'BEZIER' else sp.points
def setp(p, v):
    if sp.type == 'BEZIER': p.co = v; p.handle_left_type = p.handle_right_type = 'AUTO'
    else: p.co = (v[0], v[1], v[2], 1)
for p, v in zip(pts, [(backL.x + .03, backL.y + .01, 1.12), (1.52, -.2, .98), (1.6, -.15, .8), (1.4, -.08, .5), (.95, -.12, .06), (.9, -.27, .02)]): setp(p, Vector(v))
cab2 = bpy.data.objects.get('cable_monitor2')
if not cab2:
    cab2 = cab.copy(); cab2.data = cab.data.copy(); cab2.name = 'cable_monitor2'
    for c in cab.users_collection: c.objects.link(cab2)
sp2 = cab2.data.splines[0]; pts2 = sp2.bezier_points if sp2.type == 'BEZIER' else sp2.points
for p, v in zip(pts2, [(backR.x - .03, backR.y + .01, 1.12), (1.8, -.2, .98), (1.7, -.14, .8), (1.55, -.08, .5), (1.0, -.12, .06), (.95, -.25, .02)]):
    if sp2.type == 'BEZIER': p.co = Vector(v); p.handle_left_type = p.handle_right_type = 'AUTO'
    else: p.co = (v[0], v[1], v[2], 1)
# the hotspot dot: on the screens, where they meet
bpy.data.objects['spot_monitor'].location = (XC, Y0 - .03, ZC + .02)
# lighting modes know about the second screen
t = bpy.data.texts.get('mr_mode.py')
if t and 'screen_monitor2' not in t.as_string():
    s = t.as_string().replace("'screen_monitor': 2.2,", "'screen_monitor': 2.2, 'screen_monitor2': 2.2,").replace("{'L_monitor', ", "{'L_monitor', 'L_monitor2', ")
    t.from_string(s); log('mr_mode.py: second screen added')

# ------------------------------------------------------------------ 2. the hoodie
for n in ('hoodie', 'hoodie_aglet_0', 'hoodie_aglet_1', 'hoodie_cord_0', 'hoodie_cord_1', 'hoodie_cuff_L', 'hoodie_cuff_R', 'hoodie_hood', 'hoodie_pocket', 'hoodie_sleeve_L', 'hoodie_sleeve_R'):
    kill(n)

# ------------------------------------------------------------------ 3. plant_corner -> a small combo amp beside the guitar
kill('plant_corner'); kill('col_plant_corner')
def mat_tolex():
    m = bpy.data.materials.get('amp_tolex')
    if m: return m
    m = bpy.data.materials.new('amp_tolex'); m.use_nodes = True; nt = m.node_tree; p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tc = nt.nodes.new('ShaderNodeTexCoord'); nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 900; nz.inputs['Detail'].default_value = 4
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].color = (.018, .017, .016, 1); ramp.color_ramp.elements[1].color = (.045, .042, .04, 1)
    nt.links.new(nz.outputs['Fac'], ramp.inputs['Fac']); nt.links.new(ramp.outputs['Color'], p.inputs['Base Color'])
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .35; bump.inputs['Distance'].default_value = .001
    nt.links.new(nz.outputs['Fac'], bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], p.inputs['Normal'])
    p.inputs['Roughness'].default_value = .62
    return m
def mat_grille():
    m = bpy.data.materials.get('amp_grille')
    if m: return m
    m = bpy.data.materials.new('amp_grille'); m.use_nodes = True; nt = m.node_tree; p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tc = nt.nodes.new('ShaderNodeTexCoord'); ck = nt.nodes.new('ShaderNodeTexChecker'); ck.inputs['Scale'].default_value = 260
    ck.inputs['Color1'].default_value = (.06, .058, .055, 1); ck.inputs['Color2'].default_value = (.11, .1, .09, 1)
    nt.links.new(tc.outputs['Object'], ck.inputs['Vector']); nt.links.new(ck.outputs['Color'], p.inputs['Base Color'])
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .5; bump.inputs['Distance'].default_value = .0008
    nt.links.new(ck.outputs['Fac'], bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], p.inputs['Normal'])
    p.inputs['Roughness'].default_value = .85
    return m
kill('guitar_amp'); kill('col_amp')
AW, AD, AH = .46, .25, .42                # width along the wall, depth, height
bm = bmesh.new()
box(bm, 0, 0, AH / 2, AD, AW, AH, 0, bevel=.012, segs=3)                            # cabinet
box(bm, -AD / 2 - .002, 0, AH * .42, .006, AW - .06, AH * .66, 1, bevel=.003)     # speaker grille cloth
box(bm, -AD / 2 - .003, 0, AH - .045, .008, AW - .06, .05, 2, bevel=.002)        # control panel
for i in range(5): cyl(bm, -AD / 2 - .012, -.15 + i * .065, AH - .045, .011, .018, 3, axis='X')
box(bm, -AD / 2 - .004, .185, AH - .045, .008, .016, .016, 4)                      # pilot light
box(bm, 0, 0, AH + .014, .03, .17, .02, 3, bevel=.006)                             # handle
amp = new_obj('guitar_amp', bm, [mat_tolex(), mat_grille(), bpy.data.materials['brushed_steel'], bpy.data.materials['plastic_black'], bpy.data.materials['guitar_dark'] if 'guitar_dark' in bpy.data.materials else bpy.data.materials['plastic_black']], 'Right_Wall')
amp.location = (6.53, -1.27, 0.0); amp.rotation_euler = (0, 0, math.radians(14))
smart_uv(amp)
col = bpy.data.objects['col_guitar'].copy(); col.data = bpy.data.objects['col_guitar'].data.copy(); col.name = 'col_amp'; col.data.name = 'col_amp'
for c in bpy.data.objects['col_guitar'].users_collection: c.objects.link(col)
col.location = (6.53, -1.27, .5); col.scale = (1, 1, 1)
col.scale = (.32 / col.dimensions.x, .5 / col.dimensions.y, 1.0)
log('guitar_amp placed at', tuple(round(v, 3) for v in amp.location))

# ------------------------------------------------------------------ 4. lighting fixes in the model itself
# The two dark bed pillows were inside-out (negative volume). The bake shot its rays from inside them (black), and the
# site, which draws front faces only, showed their insides. Flip them so the normals point out.
for n in ('pillow', 'pillow.001'):
    o = bpy.data.objects.get(n)
    if not o: continue
    bm = bmesh.new(); bm.from_mesh(o.data)
    if bm.calc_volume(signed=True) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:]); bm.to_mesh(o.data); log('flipped normals', n)
    bm.free(); o.data.update()
# The floor lamp stood 20 cm from the wardrobe's side panel with a 9 cm point light: a harsh hot spot. Move it 20 cm
# clear of the wardrobe (the hamper is still 7 cm away) and give the bulb the size of the shade, so the falloff is soft.
if not bpy.data.objects['L_floor_lamp'].get('v2_moved'):
    for n in ('floor_lamp', 'floor_lamp_bulb', 'L_floor_lamp', 'col_floor_lamp'):
        o = bpy.data.objects.get(n)
        if o: o.location.y += 0.20
    L = bpy.data.objects['L_floor_lamp']; L.data.shadow_soft_size = 0.15; L['v2_moved'] = 1; log('floor lamp moved 20 cm, bulb radius 0.15 m')
print('\n'.join(LOG))
