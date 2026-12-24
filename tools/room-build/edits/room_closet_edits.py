"""Closet v2: slimmer clothes and three pairs of shoes. Run on mayne-room.blend AND mayne-room_bake.blend (headless:
   blender -b <file> --python room_closet_edits.py -- save). Safe to run again: it removes what it added before.
1. 'closet_interior' loses the blocky garments, the wire hangers, the boxy folded stacks and the sneakers (the walls,
   shelf, rail, cardboard box and orange shoebox stay).
2. New, from closet_parts.py: eight slim velvet hangers (hooks all opening to the back), seven garments draped on them
   (two button-ups, a long-sleeve tee, a crewneck, a hoodie, a bomber, a denim jacket) and chinos over a hanger bar;
   soft folded stacks in the old places; white leather low-tops, basketball high-tops and brown leather boots, heels
   to the back wall. Fabrics and leathers get procedural colour / roughness / bump textures (no image files).
3. The 'closet' lightmap group goes from 512 to 1024 px (atlas and lightmaps; mr_step5.py). In the bake file the
   group's LM / UVout layers are rebuilt, with the shoes' and clothes' islands given more texels than the bare walls."""
import bpy, bmesh, math, os, sys, importlib
from mathutils import Vector

LOG = []
def log(*a): LOG.append(' '.join(str(x) for x in a)); print('CLOSET', *a, flush=True)
HERE = os.path.join(os.path.dirname(os.path.dirname(bpy.data.filepath)), 'tools', 'room-build', 'edits')   # this folder; the pipeline helpers are in ../pipeline
BAKE = bpy.data.filepath.endswith('_bake.blend')
if BAKE:   # the bake file carries its own copy of the helpers (bake_all.py execs it): bring it up to date (closet 1024)
    t = bpy.data.texts.get('mr_step5.py') or bpy.data.texts.new('mr_step5.py')
    t.from_string(open(os.path.join(HERE, '..', 'pipeline', 'mr_step5.py'), encoding='utf-8').read())
exec(open(os.path.join(HERE, '..', 'pipeline', 'mr_step5.py'), encoding='utf-8').read())
sys.path.insert(0, HERE)
import closet_parts as CP; importlib.reload(CP)

OLD = {'shirt_oxford', 'shirt_white', 'tee_olive', 'hoodie_grey', 'jacket_navy_wool', 'jacket_lining_dk', 'flannel_red',
       'flannel_dark', 'folded_cream', 'folded_charcoal', 'folded_denim', 'sneaker_sole', 'sneaker_upper'}
IY0, IY1 = -4.932, -3.768

def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)

# ------------------------------------------------------------------ materials
LOOKS = {   # noise scale (1/m), colour contrast, bump strength; second layer: 'wave' bands (scale, direction)
    'oxford': (700, .05, .10, None), 'twill': (500, .07, .14, ('diag', 260)), 'jersey': (600, .04, .08, None),
    'knit': (260, .07, .18, ('rib', 180)), 'rib': (300, .08, .22, ('rib', 300)), 'heather': (420, .12, .10, None),
    'nylon': (90, .04, .04, None), 'velvet': (150, .05, .05, None), 'leather': (220, .06, .12, ('grain', 400)),
}
def material(key):
    name, hx, rough, metal, look = CP.MATS[key]
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); p = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(p.outputs[0], out.inputs['Surface'])
    base = lin(hx)
    p.inputs['Base Color'].default_value = (*base, 1); p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metal
    if look:
        sc, con, bump, extra = LOOKS[look]
        tc = nt.nodes.new('ShaderNodeTexCoord')
        n1 = nt.nodes.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = sc; n1.inputs['Detail'].default_value = 4
        nt.links.new(tc.outputs['Object'], n1.inputs['Vector'])
        n2 = nt.nodes.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = sc / 9; n2.inputs['Detail'].default_value = 2   # soft mottling
        nt.links.new(tc.outputs['Object'], n2.inputs['Vector'])
        f = nt.nodes.new('ShaderNodeMath'); f.operation = 'MULTIPLY_ADD'; f.inputs[1].default_value = .6
        nt.links.new(n1.outputs['Fac'], f.inputs[0]); nt.links.new(n2.outputs['Fac'], f.inputs[2])   # n1*.6 + n2
        fac = f.outputs[0]
        if extra:
            kind, wsc = extra
            if kind == 'grain':
                w = nt.nodes.new('ShaderNodeTexVoronoi'); w.inputs['Scale'].default_value = wsc; nt.links.new(tc.outputs['Object'], w.inputs['Vector'])
                wo = w.outputs['Distance']
            else:
                w = nt.nodes.new('ShaderNodeTexWave'); w.inputs['Scale'].default_value = wsc
                w.bands_direction = 'DIAGONAL' if kind == 'diag' else 'X'; w.wave_profile = 'SIN'
                w.inputs['Distortion'].default_value = 1.5; nt.links.new(tc.outputs['Object'], w.inputs['Vector']); wo = w.outputs['Fac']
            f2 = nt.nodes.new('ShaderNodeMath'); f2.operation = 'MULTIPLY_ADD'; f2.inputs[1].default_value = .35
            nt.links.new(wo, f2.inputs[0]); nt.links.new(fac, f2.inputs[2]); fac = f2.outputs[0]
        mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = .45; mr.inputs['From Max'].default_value = 1.45
        nt.links.new(fac, mr.inputs['Value'])
        mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'
        mix.inputs[6].default_value = (*(c * (1 - con) for c in base), 1); mix.inputs[7].default_value = (*(min(1, c * (1 + con)) for c in base), 1)
        nt.links.new(mr.outputs['Result'], mix.inputs['Factor']); nt.links.new(mix.outputs[2], p.inputs['Base Color'])
        rr = nt.nodes.new('ShaderNodeMapRange'); rr.inputs['To Min'].default_value = max(0, rough - .08); rr.inputs['To Max'].default_value = min(1, rough + .08)
        nt.links.new(mr.outputs['Result'], rr.inputs['Value']); nt.links.new(rr.outputs['Result'], p.inputs['Roughness'])
        b = nt.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = bump; b.inputs['Distance'].default_value = .0008
        nt.links.new(fac, b.inputs['Height']); nt.links.new(b.outputs['Normal'], p.inputs['Normal'])
    m.diffuse_color = (*base, 1)
    return m

# ------------------------------------------------------------------ 1. strip the old contents
def strip(o):
    bm = bmesh.new(); bm.from_mesh(o.data)
    names = [s.material.name if s.material else '' for s in o.material_slots]
    dead = {f for f in bm.faces if names[f.material_index] in OLD or names[f.material_index].startswith('cl2_')}
    first_run = any(names[f.material_index] in OLD for f in bm.faces)
    # the old wire hangers share the rail's steel: every steel part that is not the rail or one of its end flanges
    if first_run:
        steel = names.index('brushed_steel') if 'brushed_steel' in names else -1
        seen = set()
        for f in bm.faces:
            if f.material_index != steel or f in seen: continue
            part, stack = set(), [f]
            while stack:
                g = stack.pop()
                if g in part: continue
                part.add(g)
                for e in g.edges:
                    for h in e.link_faces:
                        if h not in part and h.material_index == steel: stack.append(h)
            seen |= part
            ys = [v.co.y for g in part for v in g.verts]; xs = [v.co.x for g in part for v in g.verts]
            rail = max(ys) - min(ys) > .5
            flange = (max(ys) - min(ys) < .012 and max(xs) - min(xs) > .05 and (abs(min(ys) - IY0) < .015 or abs(max(ys) - IY1) < .015))
            if not rail and not flange: dead |= part
    n = len(dead)
    bmesh.ops.delete(bm, geom=list(dead), context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    log('removed', n, 'faces (old clothes, hangers, stacks, sneakers)' if first_run else 'faces (the previous run)')
    return bm, names

# ------------------------------------------------------------------ 2. build
o = bpy.data.objects['closet_interior']
bm, names = strip(o)
used = sorted({f.material_index for f in bm.faces})
keep = [o.material_slots[i].material for i in used]
remap = {old: new for new, old in enumerate(used)}
for f in bm.faces: f.material_index = remap[f.material_index]
new_mats = [material(k) for k in CP.MATS]
I = {k: len(keep) + i for i, k in enumerate(CP.MATS)}
items = CP.build_all(bm, I, log)
tot = 0
for name, fs in items:
    t = sum(len(f.verts) - 2 for f in fs if f.is_valid); tot += t; log('  %-38s %5d tris' % (name, t))
log('new geometry', tot, 'triangles')
o.data.materials.clear()
for m in keep + new_mats: o.data.materials.append(m)
bm.normal_update(); bm.to_mesh(o.data); bm.free(); o.data.update()
me = o.data; me.calc_loop_triangles()
log('closet_interior now', len(me.loop_triangles), 'triangles,', len(me.materials), 'material slots')

# ------------------------------------------------------------------ 3. the bake file: LM / UVout with weighted islands
def weight(m):
    n = m.name if m else ''
    if n in ('closet_melamine', 'oak_veneer_pbr'): return .55
    if n in ('cardboard', 'shoebox_orange', 'shoebox_lid', 'brushed_steel'): return .8
    if any(n.startswith(p) for p in ('cl2_low', 'cl2_high', 'cl2_boot', 'cl2_eyelet')): return 2.0
    if n.startswith('cl2_fold'): return 1.1
    if n.startswith('cl2_'): return 1.2
    return 1.0

def make_lm_weighted(objs, margin):
    vl = bpy.context.view_layer
    if bpy.context.object and bpy.context.object.mode != 'OBJECT': bpy.ops.object.mode_set(mode='OBJECT')
    for ob in objs:
        for n in ('LM', 'UVout'):
            if n in ob.data.uv_layers: ob.data.uv_layers.remove(ob.data.uv_layers[n])
        if 'UVMap' not in ob.data.uv_layers: ob.data.uv_layers.new(name='UVMap')
        lm = ob.data.uv_layers.new(name='LM', do_init=False); ob.data.uv_layers.active = lm
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objs: ob.select_set(True)
    vl.objects.active = objs[0]
    bpy.context.scene.tool_settings.use_uv_select_sync = True
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.reveal(); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    scaled = 0
    for ob in objs:
        b = bmesh.new(); b.from_mesh(ob.data); uv = b.loops.layers.uv['LM']; b.faces.ensure_lookup_table()
        par = list(range(len(b.faces)))
        def find(i):
            while par[i] != i: par[i] = par[par[i]]; i = par[i]
            return i
        for e in b.edges:
            ls = e.link_loops
            if len(ls) != 2: continue
            l1, l2 = ls
            if (l1[uv].uv - l2.link_loop_next[uv].uv).length < 1e-6 and (l1.link_loop_next[uv].uv - l2[uv].uv).length < 1e-6:
                a, c = find(l1.face.index), find(l2.face.index)
                if a != c: par[a] = c
        groups = {}
        for f in b.faces: groups.setdefault(find(f.index), []).append(f)
        mats = [s.material for s in ob.material_slots]
        for fs in groups.values():
            k = max(weight(mats[f.material_index] if f.material_index < len(mats) else None) for f in fs)
            if abs(k - 1) < 1e-3: continue
            ls = [l for f in fs for l in f.loops]; c = sum((l[uv].uv for l in ls), Vector((0, 0))) / len(ls)
            for l in ls: l[uv].uv = c + (l[uv].uv - c) * k
            scaled += 1
        b.to_mesh(ob.data); b.free()
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=margin)
    bpy.ops.object.mode_set(mode='OBJECT')
    log('LM islands re-weighted:', scaled)

if BAKE:
    objs = [ob for ob in bpy.data.collections['Closet'].objects if ob.type == 'MESH']
    make_lm_weighted(objs, 4 / LM_SIZES.get('closet', LM_SIZE))
    for ob in objs: make_uvout(ob)
    log('LM + UVout for', [ob.name for ob in objs], 'at', LM_SIZES.get('closet'), 'px')

if '--' in sys.argv and 'save' in sys.argv[sys.argv.index('--') + 1:]:
    bpy.ops.wm.save_mainfile(); log('saved', bpy.data.filepath)
