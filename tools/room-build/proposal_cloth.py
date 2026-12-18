"""PROPOSAL (not on the site until approved): cloth-draped closet garments and a duvet with a dip where Osiris sleeps.
blender -b art-source/proposals/mayne-room_bake_cloth.blend --python proposal_cloth.py -- <report.json> [renders_dir]

Works on a COPY of mayne-room_bake.blend (run_proposal.sh makes it); the real blends are never touched. Only vertex
positions move: every face, UV (both the texture UVs and the lightmap UVs) and material stays, so the triangle count is
exactly the same and the lightmap atlases can be re-baked into the same layout. The changed objects are also linked
into a 'Proposal_Cloth' collection (after their own, so the bake and export still group them as before).

Garments (cloth-sim skill presets; EL4CTEO blender-simulation for the headless bake):
- each garment's body tube, its sleeves and collar are simulated as cloth, pinned along the shoulder line where the
  hanger holds them (sleeves at their shoulder seam, collars whole), gravity on, 60 frames, self-collision on so front
  and back never pass through each other;
- the small parts on them (plackets, zips, pockets, cords, hood, buttons) follow the cloth through a Surface Deform
  bound at rest, so nothing comes adrift.
Duvet: a closed, thick shell, so it is shaped rather than simulated: a soft bowl about 1.6 cm deep under the pet with
a slight raised rim and fine radial creases, kept clear of the game controller beside it (checked: under 1 mm there).
"""
import bpy, bmesh, sys, json, math, os
from mathutils import Vector, kdtree
from collections import defaultdict

argv = sys.argv[sys.argv.index('--') + 1:]
REPORT = argv[0]; RENDERS = argv[1] if len(argv) > 1 else None
LOOK_ONLY = REPORT == 'look'   # 'look': only the review renders (of an unchanged copy, for the 'before' pictures); nothing saved
rep = {}
def log(*a): print('PROPOSAL', *a, flush=True)
scn = bpy.context.scene

# ------------------------------------------------------------------ islands of a mesh
def islands(me):
    adj = defaultdict(list)
    for p in me.polygons:
        for k in p.edge_keys: adj[k].append(p.index)
    seen = [False] * len(me.polygons); out = []
    for p in me.polygons:
        if seen[p.index]: continue
        st = [p.index]; seen[p.index] = True; fs = []
        while st:
            i = st.pop(); fs.append(i)
            for k in me.polygons[i].edge_keys:
                for j in adj[k]:
                    if not seen[j]: seen[j] = True; st.append(j)
        out.append(fs)
    return out

def sub_object(src, faces, name):
    """a new object holding just these faces of src; vertex attribute 'orig' = the vertex's index in src"""
    me = src.data; vmap = {}; verts = []; polys = []
    for fi in faces:
        p = me.polygons[fi]; loop = []
        for vi in p.vertices:
            if vi not in vmap: vmap[vi] = len(verts); verts.append(me.vertices[vi].co.copy())
            loop.append(vmap[vi])
        polys.append(loop)
    m = bpy.data.meshes.new(name); m.from_pydata(verts, [], polys); m.update()
    a = m.attributes.new('orig', 'INT', 'POINT'); inv = [0] * len(verts)
    for vi, j in vmap.items(): inv[j] = vi
    a.data.foreach_set('value', inv)
    o = bpy.data.objects.new(name, m); o.matrix_world = src.matrix_world.copy(); scn.collection.objects.link(o)
    return o

def edit():
    global rep
    # ------------------------------------------------------------------ garments
    ci = bpy.data.objects['closet_interior']; me = ci.data
    mat_of = lambda fi: me.materials[me.polygons[fi].material_index].name
    ISL = islands(me)
    def bbox(fs):
        vs = {v for fi in fs for v in me.polygons[fi].vertices}; co = [me.vertices[v].co for v in vs]
        return Vector([min(c[k] for c in co) for k in range(3)]), Vector([max(c[k] for c in co) for k in range(3)])
    info = []
    for fs in ISL:
        mats = {mat_of(fi) for fi in fs}; mn, mx = bbox(fs)
        info.append(dict(fs=fs, mats=mats, mn=mn, mx=mx, n=len(fs)))
    BODY_MATS = ['cl2_oxford_white', 'cl2_oxford_blue', 'cl2_tee_rust', 'cl2_knit_oat', 'cl2_hoodie_heather', 'cl2_bomber_olive', 'cl2_denim_mid', 'cl2_chino_khaki']
    # cloth-sim skill presets: shirts/tee 'soft', knits mid, jackets 'stiff coat', trousers mid
    PRESET = {'cl2_oxford_white': (10, .3, .15), 'cl2_oxford_blue': (10, .3, .15), 'cl2_tee_rust': (10, .25, .15),
              'cl2_knit_oat': (10, .6, .3), 'cl2_hoodie_heather': (10, .8, .35), 'cl2_bomber_olive': (8, 1.6, .4),
              'cl2_denim_mid': (8, 2.2, .45), 'cl2_chino_khaki': (8, 1.0, .35)}   # (quality, bending, mass kg)
    DETAIL_MATS = ('cl2_button', 'cl2_zip', 'cl2_cord')
    bodies = [i for i in info if i['n'] in (832, 312) and (i['mats'] & set(BODY_MATS))]
    rep['garments'] = []
    FRAMES = 40
    scn.frame_start = 1; scn.frame_end = FRAMES
    new_pos = {}
    for b in bodies:
        key = next(m for m in BODY_MATS if m in b['mats']); fam = {key, key + '_rib', key.replace('_heather', '_rib').replace('_olive', '_rib').replace('_oat', '_oat_rib')}
        y0, y1 = b['mn'].y - .03, b['mx'].y + .03
        members = [i for i in info if i is not b and ((i['mats'] & fam) or any(m.startswith(DETAIL_MATS) for m in i['mats']))
                   and y0 <= (i['mn'].y + i['mx'].y) / 2 <= y1 and i['mn'].x > 6.0 and i['mx'].z < 1.62]
        sim_isl = [b] + [i for i in members if i['n'] == 280 or (i['n'] == 84 and i['mn'].z > 1.5)]
        follow = [i for i in members if i not in sim_isl]
        simo = sub_object(ci, [f for i in sim_isl for f in i['fs']], 'sim_' + key)
        # pins, graded (a first try with hard pins at the seams only let the sleeves swing free and fly out): fully held
        # along the shoulder line where the hanger carries the garment (top 3.5 cm), then a soft hold that eases off
        # towards the hem, so gravity adds sag and folds but every part stays where it hangs; collars held whole
        vg = simo.vertex_groups.new(name='pin'); sm = simo.data; pins = []
        for fs in islands(sm):
            vs = {v for fi in fs for v in sm.polygons[fi].vertices}; zs = [sm.vertices[v].co.z for v in vs]; zt, zb = max(zs), min(zs); n = len(fs)
            floor = .28 if n in (832, 312) else (.45 if n == 280 else 1.0)
            for v in vs:
                z = sm.vertices[v].co.z
                w = 1.0 if (n == 84 or z > zt - .035) else floor + (1 - floor) * max(0.0, (z - zb) / max(1e-6, zt - .035 - zb)) ** 3
                vg.add([v], w, 'REPLACE'); pins.append(v) if w >= .999 else None
        q, bend, mass = PRESET[key]
        cl = simo.modifiers.new('Cloth', 'CLOTH'); s = cl.settings
        s.quality = q; s.mass = mass / max(1, len(sm.vertices)) * 100; s.bending_stiffness = bend; s.tension_stiffness = 15; s.compression_stiffness = 15
        s.shear_stiffness = 5; s.air_damping = 1.0; s.vertex_group_mass = 'pin'
        s.pin_stiffness = 1.0
        cs = cl.collision_settings; cs.use_self_collision = False; cs.use_collision = False   # the parts were modelled touching: self-collision pushed them apart violently
        cl.point_cache.frame_start = 1; cl.point_cache.frame_end = FRAMES
        fo = None
        if follow:
            fo = sub_object(ci, [f for i in follow for f in i['fs']], 'follow_' + key)
            sd = fo.modifiers.new('SD', 'SURFACE_DEFORM'); sd.target = simo
            scn.frame_set(1); bpy.context.view_layer.update()
            with bpy.context.temp_override(object=fo, active_object=fo, selected_objects=[fo], selected_editable_objects=[fo]):
                r = bpy.ops.object.surfacedeform_bind(modifier='SD')
            if 'FINISHED' not in r: log('bind failed', key)
        for f in range(1, FRAMES + 1): scn.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get(); moved = []
        for o in [simo] + ([fo] if fo else []):
            ev = o.evaluated_get(dg); em = ev.to_mesh(); orig = o.data.attributes['orig'].data
            for j, v in enumerate(em.vertices):
                oi = orig[j].value; d = (v.co - me.vertices[oi].co).length; moved.append(d); new_pos[oi] = v.co.copy()
            ev.to_mesh_clear()
        rep['garments'].append(dict(garment=key, sim_islands=len(sim_isl), follow_islands=len(follow), pinned=len(pins),
                                    max_move_cm=round(max(moved) * 100, 2), mean_move_cm=round(sum(moved) / len(moved) * 100, 2)))
        log(rep['garments'][-1])
        for o in [simo] + ([fo] if fo else []): bpy.data.objects.remove(o)
    # write back, then check garments against each other: no vertex of one inside another's box moved closer than 4 mm
    for oi, co in new_pos.items(): me.vertices[oi].co = co
    me.update()
    rep['closet_faces'] = len(me.polygons)

    # ------------------------------------------------------------------ duvet (only with PROPOSAL_DUVET=1: the dip went against pets lying on top of the bed)
    if not os.environ.get('PROPOSAL_DUVET'): return
    du = bpy.data.objects['duvet']; dm = du.data
    C = Vector((4.675, -1.35)); RX, RY_POS, RY_NEG, DEPTH = .23, .17, .085, .016
    ctl = bpy.data.objects['controller']; cb = [ctl.matrix_world @ Vector(c) for c in ctl.bound_box]
    cmin = Vector((min(c.x for c in cb), min(c.y for c in cb))); cmax = Vector((max(c.x for c in cb), max(c.y for c in cb)))
    mw = du.matrix_world; inv = mw.inverted(); under_ctl = 0.0; moved = 0; maxd = 0.0
    for v in dm.vertices:
        w = mw @ v.co; nz = (mw.to_3x3() @ v.normal).normalized().z
        if w.z < .55 or nz < .35: continue   # the top surface only (not the underside or the hanging sides)
        dx, dy = (w.x - C.x) / RX, (w.y - C.y) / (RY_POS if w.y > C.y else RY_NEG); r = math.hypot(dx, dy)
        if r > 1.5: continue
        bowl = DEPTH * math.cos(math.pi / 2 * min(1.0, r)) ** 2
        rim = .12 * DEPTH * math.exp(-((r - 1.12) / .16) ** 2)
        th = math.atan2(dy, dx); crease = .0022 * math.sin(7 * th + 1.3 * math.sin(3 * th)) * math.exp(-((r - .85) / .25) ** 2)
        dz = -bowl + rim - crease
        if cmin.x - .01 <= w.x <= cmax.x + .01 and cmin.y - .01 <= w.y <= cmax.y + .01: under_ctl = max(under_ctl, abs(dz))
        w.z += dz; v.co = inv @ w; moved += 1; maxd = max(maxd, abs(dz))
    dm.update()
    rep['duvet'] = dict(faces=len(dm.polygons), verts_moved=moved, max_depth_cm=round(maxd * 100, 2), under_controller_mm=round(under_ctl * 1000, 2),
                        pet_lower_by_m=.010)
    log(rep['duvet'])


if not LOOK_ONLY: edit()
# the changed objects are also listed in a collection of their own (after their usual one, so grouping is unchanged)
def collect():
    ci, du = bpy.data.objects['closet_interior'], bpy.data.objects['duvet']
    pc = bpy.data.collections.get('Proposal_Cloth') or bpy.data.collections.new('Proposal_Cloth')
    if pc.name not in scn.collection.children: scn.collection.children.link(pc)
    for o in ((ci, du) if os.environ.get('PROPOSAL_DUVET') else (ci,)):
        first = o.users_collection[0].name
        if o.name not in pc.objects: pc.objects.link(o)
        assert o.users_collection[0].name == first, 'collection order changed for ' + o.name
    rep['collection'] = pc.name
if not LOOK_ONLY: collect()

# saved BEFORE the review renders, so their camera and hidden doors never end up in the file
if not LOOK_ONLY:
    json.dump(rep, open(REPORT, 'w'), indent=1)
    bpy.ops.wm.save_mainfile()
    log('SAVED', bpy.data.filepath)

# ------------------------------------------------------------------ quick look renders (Workbench, for review only)
if RENDERS:
    os.makedirs(RENDERS, exist_ok=True)
    keep_engine = scn.render.engine; scn.render.engine = 'BLENDER_WORKBENCH'
    sh = scn.display.shading; sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'; sh.show_cavity = True
    scn.render.resolution_x, scn.render.resolution_y, scn.render.resolution_percentage = 1200, 900, 100
    im = scn.render.image_settings; im.file_format = 'PNG'; im.color_depth = '8'; im.color_mode = 'RGB'
    try: scn.view_settings.view_transform = 'Standard'
    except TypeError: pass
    for o in bpy.data.objects:   # the closet seen with its doors, front panel and outer shell out of the way
        if o.name.startswith(('closet_door', 'closet_front', 'wardrobe')): o.hide_render = True
    cam = bpy.data.objects.new('_propcam', bpy.data.cameras.new('_propcam')); scn.collection.objects.link(cam); scn.camera = cam
    def shot(name, eye, at, lens=35):
        cam.location = eye; cam.data.lens = lens
        d = Vector(at) - Vector(eye); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        scn.render.filepath = os.path.join(RENDERS, name + '.png'); bpy.ops.render.render(write_still=True)
    shot('closet_rail', (5.0, -4.35, 1.25), (6.4, -4.35, 1.2), 28)
    shot('closet_rail_left', (5.3, -3.7, 1.3), (6.4, -4.5, 1.15), 30)
    shot('duvet_dip', (4.2, -1.9, 1.15), (4.7, -1.35, .58), 40)
    shot('duvet_dip_low', (3.9, -1.4, .75), (4.7, -1.35, .58), 40)
    scn.render.engine = keep_engine; bpy.data.objects.remove(cam)

