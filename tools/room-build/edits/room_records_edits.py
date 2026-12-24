"""records model edits: the record player on the nightstand becomes playable. Run inside mayne-room.blend AND mayne-room_bake.blend:
   exec(open(r'<repo>/tools/room-build/edits/room_records_edits.py', encoding='utf-8').read())
   (headless: blender -b <file> --python room_records_edits.py -- save)
The one 'record_player' mesh is split by its loose parts, keeping every existing UV (so each piece keeps exactly the light and
colour it was baked with; nothing needs re-baking and nothing looks different until something moves):
   - 'record_player'          the walnut plinth with the arm's bearing base, the arm rest, the cue lever, the two front
                              buttons (33 / 45) and the lid hinges (static). There is no dust cover in the model, only hinges.
   - 'record_player_platter'  the steel platter, its rubber mat and the spindle; origin on the spindle axis, at the platter's foot
   - 'record_player_disc'     the vinyl record; origin on the spindle axis, at its underside
   - 'record_player_label'    the paper label (its own object so the site can print each record's art on it); same axis
   - 'record_player_arm'      the tonearm: pivot cap, tube, head shell, cartridge, finger lift, counterweight; origin on the
                              arm's bearing axis, so turning the object about Z swings the arm like a real one
Safe to run twice: an existing split is left alone."""
import bpy, bmesh, sys
from mathutils import Vector

def log(*a): print('RECORDS', *a, flush=True)
SPINDLE = Vector((6.23, -0.40))     # Blender x, y of the spindle axis (from the platter's bounds)
PIVOT = Vector((6.435, -0.262))     # the tonearm's bearing axis (from the bearing base's bounds)

def comps(bm):
    """loose parts: lists of face indices (faces sharing a vertex are one part)"""
    bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
    par = list(range(len(bm.verts)))
    def find(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    for e in bm.edges:
        a, b = find(e.verts[0].index), find(e.verts[1].index)
        if a != b: par[a] = b
    out = {}
    for f in bm.faces: out.setdefault(find(f.verts[0].index), []).append(f.index)
    return list(out.values())

def classify(o, bm, faces):
    mw = o.matrix_world; vs = {v for fi in faces for v in bm.faces[fi].verts}; ws = [mw @ v.co for v in vs]
    mn = Vector((min(w.x for w in ws), min(w.y for w in ws), min(w.z for w in ws))); mx = Vector((max(w.x for w in ws), max(w.y for w in ws), max(w.z for w in ws)))
    c = (mn + mx) / 2; mats = {o.material_slots[bm.faces[fi].material_index].material.name for fi in faces}
    to_axis = (c.xy - SPINDLE).length
    if 'vinyl_label' in mats: return 'label'
    if 'vinyl' in mats: return 'disc'
    if to_axis < .02 or (to_axis < .16 and mn.z > .54 and mx.z < .5615 and mx.x - mn.x > .2): return 'platter'   # spindle; platter and its mat
    lever = abs(c.x - 6.465) < .01 and abs(c.y + .292) < .015                                                   # the cue lever stays put
    if not lever and -.34 < c.y < -.24 and 6.18 < c.x < 6.52 and mn.z > .5605: return 'arm'
    return 'base'

def split():
    if 'record_player_arm' in bpy.data.objects: log('already split'); return
    o = bpy.data.objects['record_player']
    if bpy.context.object and bpy.context.object.mode != 'OBJECT': bpy.ops.object.mode_set(mode='OBJECT')
    bm = bmesh.new(); bm.from_mesh(o.data); parts = comps(bm)
    kind = {}
    for faces in parts:
        k = classify(o, bm, faces)
        for fi in faces: kind[fi] = k
    count = {k: sum(1 for faces in parts if kind[faces[0]] == k) for k in ('base', 'platter', 'disc', 'label', 'arm')}
    log('parts', len(parts), count)
    assert count == {'base': 11, 'platter': 3, 'disc': 1, 'label': 1, 'arm': 13}, count
    bm.free()
    names = {'platter': 'record_player_platter', 'disc': 'record_player_disc', 'label': 'record_player_label', 'arm': 'record_player_arm'}
    origin = {'platter': (SPINDLE.x, SPINDLE.y, .545), 'disc': (SPINDLE.x, SPINDLE.y, .561), 'label': (SPINDLE.x, SPINDLE.y, .562), 'arm': (PIVOT.x, PIVOT.y, .567)}
    for k, name in names.items():
        new = o.copy(); new.data = o.data.copy(); new.name = name; new.data.name = name
        for c in o.users_collection: c.objects.link(new)
        bm = bmesh.new(); bm.from_mesh(new.data); bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if kind[f.index] != k], context='FACES')
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        bm.to_mesh(new.data); bm.free()
        # origin on the axis it turns about (world position unchanged)
        w = Vector(origin[k]); d = new.matrix_world.inverted() @ w
        new.data.transform(__import__('mathutils').Matrix.Translation(-d)); new.location = w
        drop_unused_slots(new)
        log(name, len(new.data.polygons), 'faces, origin', tuple(round(x, 4) for x in new.location))
    bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if kind[f.index] != 'base'], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(o.data); bm.free(); drop_unused_slots(o)
    log('record_player', len(o.data.polygons), 'faces')

def drop_unused_slots(o):
    used = {p.material_index for p in o.data.polygons}
    for i in reversed(range(len(o.material_slots))):
        if i not in used:
            o.active_material_index = i
            with bpy.context.temp_override(object=o): bpy.ops.object.material_slot_remove()

split()
if '--' in sys.argv and 'save' in sys.argv[sys.argv.index('--') + 1:]:
    bpy.ops.wm.save_mainfile(); log('saved', bpy.data.filepath)
