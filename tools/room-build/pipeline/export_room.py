"""blender -b mayne-room_bake.blend --python export_room.py -- <bake_dir> <out_glb>
Swaps every atlased material for its group atlas material, keeps artwork / plants / books / glass / glow materials,
orders UVs as [UV0 = surface, UV1 = lightmap], joins static meshes per group, exports a raw GLB (compression is done
afterwards with gltf-transform). Saves the result as mayne-room_export.blend for inspection."""
import bpy, sys, os, numpy as np
argv = sys.argv[sys.argv.index('--') + 1:]
BAKE, OUT_GLB = argv[0], argv[1]
exec(bpy.data.texts['mr_step5.py'].as_string())

# records: the record player's moving parts (room_records_edits.py), each its own node the site can turn
RECORD_PARTS = {'record_player_platter', 'record_player_disc', 'record_player_label', 'record_player_arm'}
HOTSPOTS = {'monitor', 'laptop', 'paper', 'lamp', 'calendar', 'qr', 'books', 'diploma', 'cap', 'frames', 'f0', 'f1', 'f2',
            'f3', 'f4', 'portrait', 'phone', 'window', 'bag', 'projects'}
KEEP_SEPARATE = HOTSPOTS | {'clock', 'clock_hand_hour', 'clock_hand_minute', 'clock_hand_second', 'clock_hub', 'ceiling_fan',
                            'door', 'fairy_bulbs', 'lamp_bulb', 'floor_lamp_bulb', 'led_strip', 'console_light', 'lava_glass',
                            'lava_wax', 'lava_wax.001', 'lava_wax.002', 'lava_wax.003', 'record_player', 'records', 'moon',
                            'ceiling_light', 'library_books_ph',
                            # play-v1 interactables: their own nodes, so the site can move them
                            'rubik', 'guitar', 'closet_door_L', 'closet_door_R', 'closet_door_L_in', 'closet_door_R_in', 'closet_front'} | VLIT | RECORD_PARTS
GLOW = {'lampshade_linen': 1.6, 'lamp_inner': 4.0}

def load(name, color):
    p = os.path.join(BAKE, name)
    im = bpy.data.images.get(name) or bpy.data.images.load(p, check_existing=True)
    im.colorspace_settings.name = color
    return im

def orm_image(g):
    """pack R = 1 (no AO), G = roughness, B = metallic -> one glTF metallicRoughness texture"""
    r = load('%s_rough.png' % g, 'Non-Color'); m = load('%s_metal.png' % g, 'Non-Color')
    w, h = r.size
    R = np.array(r.pixels[:], dtype=np.float32).reshape(-1, 4); M = np.array(m.pixels[:], dtype=np.float32).reshape(-1, 4)
    o = np.ones_like(R); o[:, 1] = R[:, 0]; o[:, 2] = np.where(M[:, 0] > .5, 1.0, M[:, 0])
    im = bpy.data.images.new('%s_orm' % g, w, h, alpha=False); im.colorspace_settings.name = 'Non-Color'
    im.pixels = o.ravel(); im.filepath_raw = os.path.join(BAKE, '%s_orm.png' % g); im.file_format = 'PNG'; im.save()
    return im

def atlas_material(g, glow=0.0):
    name = 'G_%s%s' % (g, '_glow' if glow else '')
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); p = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(p.outputs[0], out.inputs['Surface'])
    uv = nt.nodes.new('ShaderNodeUVMap'); uv.uv_map = 'UV0'
    def tex(im):
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; nt.links.new(uv.outputs[0], t.inputs[0]); return t
    a = tex(load('%s_alb.png' % g, 'sRGB')); nt.links.new(a.outputs['Color'], p.inputs['Base Color'])
    orm = tex(bpy.data.images.get('%s_orm' % g) or orm_image(g))
    sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(orm.outputs['Color'], sep.inputs[0])
    nt.links.new(sep.outputs['Green'], p.inputs['Roughness']); nt.links.new(sep.outputs['Blue'], p.inputs['Metallic'])
    n = tex(load('%s_nrm.png' % g, 'Non-Color')); nm = nt.nodes.new('ShaderNodeNormalMap'); nm.uv_map = 'UV0'
    nt.links.new(n.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs[0], p.inputs['Normal'])
    if glow:
        nt.links.new(a.outputs['Color'], p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value = glow
    m['lm_group'] = g
    return m

def simplify_keep(m):
    """rebuild a keep-material as plain Principled + image nodes the glTF exporter understands"""
    if m.get('_simplified') or not m.use_nodes: return
    nt = m.node_tree; p = principled(m)
    imgs = {}
    for t in [n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image]:
        k = t.image.name.lower()
        role = 'nrm' if ('nor' in k or 'nrm' in k) else 'rough' if 'rough' in k else 'alpha' if 'alpha' in k else 'col'
        imgs.setdefault(role, t.image)
    if not imgs or is_glass(m): m['_simplified'] = 1; return
    emis = p.inputs['Emission Strength'].default_value if p else 0
    rough = p.inputs['Roughness'].default_value if (p and not p.inputs['Roughness'].is_linked) else .6
    screen = m.name.startswith('screen_') or m.name == 'phone_screen'
    ec = p.inputs.get('Emission Color') if p else None   # read before clear(): p is freed with the nodes. Black colour + strength is not a glow
    glows = bool(ec) and emis > 0 and (ec.is_linked or max(ec.default_value[:3]) > 0.001)
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); q = nt.nodes.new('ShaderNodeBsdfPrincipled'); nt.links.new(q.outputs[0], out.inputs['Surface'])
    uv = nt.nodes.new('ShaderNodeUVMap'); uv.uv_map = 'UV0'
    def tex(im, cs):
        im.colorspace_settings.name = cs; t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; nt.links.new(uv.outputs[0], t.inputs[0]); return t
    c = tex(imgs['col'], 'sRGB') if 'col' in imgs else None
    if c: nt.links.new(c.outputs['Color'], q.inputs['Base Color'])
    if 'rough' in imgs: nt.links.new(tex(imgs['rough'], 'Non-Color').outputs['Color'], q.inputs['Roughness'])
    else: q.inputs['Roughness'].default_value = rough
    if 'nrm' in imgs:
        nm = nt.nodes.new('ShaderNodeNormalMap'); nm.uv_map = 'UV0'
        nt.links.new(tex(imgs['nrm'], 'Non-Color').outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs[0], q.inputs['Normal'])
    if 'alpha' in imgs:
        nt.links.new(tex(imgs['alpha'], 'Non-Color').outputs['Color'], q.inputs['Alpha'])
        try: m.surface_render_method = 'DITHERED'
        except Exception: pass
    if c and (screen or glows):
        nt.links.new(c.outputs['Color'], q.inputs['Emission Color']); q.inputs['Emission Strength'].default_value = max(emis, 1.0)
    m['_simplified'] = 1

def set_uvs(o):
    me = o.data
    def grab(name):
        l = me.uv_layers.get(name)
        if not l: return None
        a = np.zeros(len(me.loops) * 2, dtype=np.float32); l.data.foreach_get('uv', a); return a
    uv0 = grab('UVout')
    if uv0 is None:
        first = next((l.name for l in me.uv_layers if l.active_render), None) or (me.uv_layers[0].name if me.uv_layers else None)
        uv0 = grab(first) if first else None
    uv1 = grab('LM')
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    if uv0 is not None: me.uv_layers.new(name='UV0').data.foreach_set('uv', uv0)
    if uv1 is not None: me.uv_layers.new(name='UV1').data.foreach_set('uv', uv1)
    if me.uv_layers: me.uv_layers[0].active_render = True

G = lm_objects()
for g, objs in G.items():   # every baked object carries its group (objects kept separate, e.g. hotspots, need it at runtime)
    for o in objs: o['lm_group'] = g
# 1. materials
for g, objs in G.items():
    for o in objs:
        for s in o.material_slots:
            m = s.material
            if m is None: continue
            if is_keep(m): simplify_keep(m)
            elif g not in ('books', 'libbooks'):
                s.material = atlas_material(g, GLOW.get(base(m.name), 0.0))
for o in bpy.context.scene.objects:   # objects outside the lightmap groups (glass, glow, plants)
    if o.type == 'MESH':
        for s in o.material_slots:
            if s.material and is_keep(s.material): simplify_keep(s.material)
# 1b. tiny or thin lightmap islands (under 8 texels long, or short and under 2.5 wide: drawer handles, thin trims) bake badly: the baker shoots rays from texel centres that fall
#     outside such faces, which leaks light (a drawer handle under the desk top saw the desk lamp directly). Point them at the nearest
#     big face (16+ texels) that doesn't face away (for a handle: the drawer front it is mounted on), so they share its light.
import mathutils, bmesh
def lm_islands(o):
    """per face: (length, mean width) in texels of the LM UV island it belongs to (faces joined by edges whose UVs match)"""
    bm = bmesh.new(); bm.from_mesh(o.data); uvl = bm.loops.layers.uv.get('LM'); bm.faces.ensure_lookup_table()
    par = list(range(len(bm.faces)))
    def find(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    for e in bm.edges:
        lf = e.link_loops
        if len(lf) != 2: continue
        a, b = lf
        # a and b run opposite ways along the edge: a.vert == b.next.vert and a.next.vert == b.vert
        if (a[uvl].uv - b.link_loop_next[uvl].uv).length < 1e-5 and (a.link_loop_next[uvl].uv - b[uvl].uv).length < 1e-5:
            ra, rb = find(a.face.index), find(b.face.index)
            if ra != rb: par[ra] = rb
    box, area = {}, {}
    for f in bm.faces:
        r = find(f.index); bx = box.setdefault(r, [9, 9, -9, -9]); uvs = [l[uvl].uv for l in f.loops]
        for u in uvs: bx[0] = min(bx[0], u.x); bx[1] = min(bx[1], u.y); bx[2] = max(bx[2], u.x); bx[3] = max(bx[3], u.y)
        a = 0.0
        for i in range(1, len(uvs) - 1):
            d1, d2 = uvs[i] - uvs[0], uvs[i + 1] - uvs[0]; a += abs(d1.x * d2.y - d1.y * d2.x) / 2
        area[r] = area.get(r, 0.0) + a * LM_SIZE * LM_SIZE
    out = []
    for f in bm.faces:
        r = find(f.index); bx = box[r]; ext = max(bx[2] - bx[0], bx[3] - bx[1]) * LM_SIZE
        out.append((ext, area[r] / max(ext, 1e-6)))   # (length, mean width) in texels
    bm.free(); return out
def owners(objs, n=1024):
    """where in the room each lightmap texel lies (the middle of its triangle; nan: unused)"""
    own = np.full((n, n, 3), np.nan, dtype=np.float32)
    for oi, o in enumerate(objs):
        uv = o.data.uv_layers.get('LM')
        if not uv: continue
        o.data.calc_loop_triangles()
        for t in o.data.loop_triangles:
            q = np.array([uv.data[l].uv for l in t.loops]) * n - .5; at = o.matrix_world @ t.center; (ax, ay), (bx, by), (cx, cy) = q; d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
            if abs(d) < 1e-9: continue
            x0, y0 = np.maximum(np.floor(q.min(0)).astype(int), 0); x1, y1 = np.minimum(np.ceil(q.max(0)).astype(int) + 1, n)
            Y, X = np.mgrid[y0:y1, x0:x1]; u = ((X - ax) * (cy - ay) - (cx - ax) * (Y - ay)) / d; v = ((bx - ax) * (Y - ay) - (X - ax) * (by - ay)) / d
            own[y0:y1, x0:x1][(u > -.02) & (v > -.02) & (u + v < 1.02)] = at
    return own
CLOTH = {'pillow', 'pillow.001', 'bag'}   # (the same list as lm_convert.py)
def borrow_light(objs, smooth, min_px=8.0, min_w=2.5):
    """smooth (the bed: big soft faces): each corner of a small face takes the light at its own place on the big face, not one value for the whole face: a
    crumpled pillow used to come out in flat blocks. A face of the same object wins over a neighbour's.
    Elsewhere the whole face takes the light at that face's middle: they are a few mm wide, and a point each costs nothing to download."""
    big, small = [], []; own = owners(objs) if smooth else None
    for oi, o in enumerate(objs):
        uv = o.data.uv_layers.get('LM')
        if not uv: continue
        mw = o.matrix_world; nm = mw.to_3x3().inverted().transposed(); ext = lm_islands(o); vs = o.data.vertices
        for p in o.data.polygons:
            L, W = ext[p.index]; c, n = mw @ p.center, (nm @ p.normal).normalized()
            if smooth and o.name in CLOTH:   # beside the light of some other place (within 3 texels, over 12 cm off): compression would mix the two, a bright dash on the pillow
                q = [uv.data[i].uv * 1024 for i in p.loop_indices]; xs, ys = [int(a[0]) for a in q], [int(a[1]) for a in q]
                w = own[max(min(ys) - 3, 0):max(ys) + 4, max(min(xs) - 3, 0):max(xs) + 4]
                if (np.linalg.norm(w - np.array(c), axis=2) > .12).any(): small.append((o, oi, p.index, c, n)); continue
            if L >= 16.0 and W >= 6.0:
                li = list(p.loop_indices)[:3]
                big.append((c, n, oi, [mw @ vs[o.data.loops[i].vertex_index].co for i in li], [uv.data[i].uv.copy() for i in li]))
            elif L < min_px or (W < min_w and L < 40): small.append((o, oi, p.index, c, n))
    if not big or not small: return 0
    kd = mathutils.kdtree.KDTree(len(big))
    for i, r in enumerate(big): kd.insert(r[0], i)
    kd.balance()
    for o, oi, fi, c, n in small:
        hits = kd.find_n(c, 24)
        def cost(h): b = big[h[1]]; return (h[2] + .002) * (1 + 1.5 * (1 - b[1].dot(n))) * (1 if b[2] == oi else 3)
        ok = [h for h in hits if big[h[1]][1].dot(n) > -.3] or hits[:1]
        b = big[min(ok, key=cost)[1]]; P, T = b[3], b[4]
        e1, e2 = P[1] - P[0], P[2] - P[0]; d11, d12, d22 = e1.dot(e1), e1.dot(e2), e2.dot(e2); det = d11 * d22 - d12 * d12
        mid = (T[0] + T[1] + T[2]) / 3; uv = o.data.uv_layers['LM']
        for li in o.data.polygons[fi].loop_indices:
            t = mid
            if smooth and det > 1e-14:
                q = o.matrix_world @ o.data.vertices[o.data.loops[li].vertex_index].co - P[0]; x, y = q.dot(e1), q.dot(e2)
                a, k = (d22 * x - d12 * y) / det, (d11 * y - d12 * x) / det
                t = T[0] + (T[1] - T[0]) * a + (T[2] - T[0]) * k
                far = max((T[i] - mid).length for i in range(3)) + 1.5 / LM_SIZE   # stay on (or just beside) that face
                if (t - mid).length > far: t = mid + (t - mid) * (far / (t - mid).length)
            uv.data[li].uv = t
    return len(small)
# 1c. play-v1: the objects the site moves stay separate nodes; give each one a single slot per material (all their atlas slots
#     point at the same group material, and the glTF exporter would otherwise make one primitive, one draw call, per slot)
PLAY_NODES = {'rubik', 'guitar', 'closet_door_L', 'closet_door_R', 'closet_door_L_in', 'closet_door_R_in', 'closet_front', 'closet_interior', 'record_player'} | RECORD_PARTS
def merge_slots(o):
    me = o.data; first = {}; remap = []
    for i, s in enumerate(o.material_slots):
        k = s.material.name if s.material else None
        remap.append(first.setdefault(k, i))
    if len(first) == len(remap): return 0
    idx = np.zeros(len(me.polygons), dtype=np.int32); me.polygons.foreach_get('material_index', idx)
    idx = np.array(remap, dtype=np.int32)[idx]; keep = sorted(set(remap)); pos = {k: n for n, k in enumerate(keep)}
    me.polygons.foreach_set('material_index', np.array([pos[i] for i in idx], dtype=np.int32)); me.update()
    mats = [o.material_slots[i].material for i in keep]
    me.materials.clear()
    for m in mats: me.materials.append(m)
    return len(remap) - len(keep)
print('MERGED_SLOTS', {o.name: merge_slots(o) for o in bpy.context.scene.objects if o.name in PLAY_NODES and o.type == 'MESH'}, flush=True)
print('BORROWED', {g: borrow_light(objs, g == 'bed') for g, objs in G.items() if g not in ('books', 'libbooks')}, flush=True)   # book spines are thin by nature; their gaps are real shading
# 2. UV order
for o in bpy.context.scene.objects:
    if o.type == 'MESH' and not o.name.startswith('col_'): set_uvs(o)
# 3. join static meshes per group
joined = {}
for g, objs in G.items():
    pool = [o for o in objs if o.name not in KEEP_SEPARATE and not o.children and o.parent is None]
    if len(pool) < 2: continue
    bpy.ops.object.select_all(action='DESELECT')
    for o in pool: o.select_set(True)
    bpy.context.view_layer.objects.active = pool[0]
    bpy.ops.object.join(); j = bpy.context.view_layer.objects.active
    j.name = '%s_static' % g; j['lm_group'] = g; joined[g] = len(pool)
print('JOINED', joined, flush=True)
for o in bpy.context.scene.objects:
    if o.type == 'MESH' and 'lm_group' not in o:
        o['lm_group'] = 'none'
# 4. drop bake helper nodes and unused data
for m in bpy.data.materials:
    if m.use_nodes:
        for n in [n for n in m.node_tree.nodes if n.name in ('_bake_target', '_bake_emit')]: m.node_tree.nodes.remove(n)
for o in bpy.context.scene.objects:
    if o.type == 'MESH':
        for a in [a for a in o.data.attributes if a.name.startswith('_LM_') is False and a.domain == 'CORNER' and a.data_type in ('FLOAT_COLOR', 'BYTE_COLOR')]:
            o.data.attributes.remove(a)
bpy.ops.wm.save_as_mainfile(filepath=bpy.data.filepath.replace('_bake.blend', '_export.blend'))
# 5. export
KW = dict(filepath=OUT_GLB, export_format='GLB', use_visible=False, use_renderable=False,
          export_extras=True, export_cameras=True, export_lights=True, export_apply=True,
          export_attributes=True, export_vertex_color='NONE', export_yup=True,
          export_image_format='AUTO', export_texcoords=True, export_normals=True,
          export_tangents=False, export_materials='EXPORT', export_animations=False)
props = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
print('DROPPED_KW', [k for k in KW if k not in props], flush=True)
bpy.ops.export_scene.gltf(**{k: v for k, v in KW.items() if k in props})
print('EXPORTED', OUT_GLB, os.path.getsize(OUT_GLB) / 1e6, 'MB', flush=True)
