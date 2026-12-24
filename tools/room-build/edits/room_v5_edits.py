"""v5 model edits. Run inside mayne-room.blend AND mayne-room_bake.blend:
   exec(open(r'<repo>/tools/room-build/edits/room_v5_edits.py', encoding='utf-8').read())
   (headless: blender -b <file> --python room_v5_edits.py -- save)
1. The photo on the nightstand ('portrait', material 'portrait_photo') rendered black: its picture face sat 1 mm BEHIND the
   frame's solid front board (a 26 mm slab), facing forward, so the board covered it everywhere (in Blender too). The face is
   moved to 1.5 mm in front of the board, along its own normal (the frame leans back on its easel, so the photo leans with it);
   the frame's glass ('portrait_glass', which stood upright and only touched the photo at the bottom) is laid 1.2 mm over the
   photo. The picture is art/headshot_frame.jpg: assets/images/headshot.jpg cropped to the frame's 4:5 opening, 512 x 640.
2. A cork pinboard ('projects', its own collection 'Projects_Board' = lightmap group 'pinboard') on the bare stretch of the
   left wall beside the desk: oak frame, cork, four index cards (one per project, art/project_cards.png, a 2 x 2 atlas) and
   four coloured push pins. 'spot_projects' is its hotspot marker.
3. In mayne-room_bake.blend the new board gets its UVMap (cards: their quadrant of the card atlas; the rest: a box projection
   at the cork's scale), LM and UVout layers.
Safe to run twice: the photo is moved only if it is still behind the board; the board is rebuilt."""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

def log(*a): print('V5', *a, flush=True)
HERE = os.path.join(os.path.dirname(os.path.dirname(bpy.data.filepath)), 'tools', 'room-build', 'edits')   # this folder; the pipeline helpers are in ../pipeline
ART = os.path.join(os.path.dirname(bpy.data.filepath), 'art')
if bpy.data.filepath.endswith('_bake.blend'):   # the bake file carries its own copy of the helpers: bring it up to date (new 'pinboard' group)
    t = bpy.data.texts.get('mr_step5.py') or bpy.data.texts.new('mr_step5.py')
    t.from_string(open(os.path.join(HERE, '..', 'pipeline', 'mr_step5.py'), encoding='utf-8').read())
exec(open(os.path.join(HERE, '..', 'pipeline', 'mr_step5.py'), encoding='utf-8').read())

def coll(name):
    c = bpy.data.collections.get(name)
    if not c:
        c = bpy.data.collections.new(name); bpy.context.scene.collection.children.link(c)
    return c

def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)

def mat(name, rgb, rough=.6):
    m = bpy.data.materials.get(name)
    if not m:
        m = bpy.data.materials.new(name); m.use_nodes = True
    p = principled(m); p.inputs['Base Color'].default_value = (*rgb, 1); p.inputs['Roughness'].default_value = rough
    return m

def image_mat(name, path, rough=.75):
    """plain Principled + image: exported with its own texture ('keep' material), lit by the lightmap like everything else"""
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); p = nt.nodes.new('ShaderNodeBsdfPrincipled'); t = nt.nodes.new('ShaderNodeTexImage')
    im = bpy.data.images.load(path, check_existing=True); im.reload(); im.colorspace_settings.name = 'sRGB'
    t.image = im; nt.links.new(t.outputs['Color'], p.inputs['Base Color']); nt.links.new(p.outputs[0], out.inputs['Surface'])
    p.inputs['Roughness'].default_value = rough
    return m

# ------------------------------------------------------------------ 1. the photo on the nightstand
def fix_photo():
    o = bpy.data.objects['portrait']; me = o.data; mw = o.matrix_world
    slot = next(i for i, s in enumerate(o.material_slots) if s.material and s.material.name == 'portrait_photo')
    photo = [p for p in me.polygons if p.material_index == slot]
    assert len(photo) == 1, 'expected one photo face'
    pf = photo[0]; n = (mw.to_3x3().inverted().transposed() @ pf.normal).normalized(); c = mw @ pf.center
    # the frame's own faces (everything but the photo), in world space: how far in front of the photo is the board?
    bm = bmesh.new(); bm.from_mesh(me); bm.transform(mw); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index == slot], context='FACES')
    tree = BVHTree.FromBMesh(bm); bm.free()
    # walk forward through every face of the frame in front of the photo (the board's back, then its front): the last one is the front
    far, s = None, c + n * 1e-4
    for _ in range(8):
        hit = tree.ray_cast(s, n, .06)
        if hit[0] is None: break
        far = (hit[0] - c).dot(n); s = hit[0] + n * 1e-4
    if far is None:
        log('photo: already in front of the board'); d = None
    else:
        d = far + .0015
        inv = mw.inverted()
        for vi in pf.vertices:
            w = mw @ me.vertices[vi].co; me.vertices[vi].co = inv @ (w + n * d)
        me.update(); log('photo: moved %.1f mm forward, in front of the frame board' % (d * 1000))
    # the picture: headshot.jpg cropped to the frame's 4:5 opening
    img = bpy.data.images.load(os.path.join(ART, 'headshot_frame.jpg'), check_existing=True); img.reload(); img.colorspace_settings.name = 'sRGB'
    m = o.material_slots[slot].material
    for t in [x for x in m.node_tree.nodes if x.type == 'TEX_IMAGE']: t.image = img
    log('photo: image', img.filepath, tuple(img.size))
    # the glass: over the photo, 1.2 mm in front, leaning with it
    g = bpy.data.objects.get('portrait_glass')
    if g:
        pts = [mw @ me.vertices[vi].co for vi in pf.vertices]
        gi = g.matrix_world.inverted(); gme = g.data
        if len(gme.vertices) == len(pts):
            # match each glass corner to the nearest photo corner (ignoring depth), so the face keeps its winding
            for v in gme.vertices:
                w = g.matrix_world @ v.co
                best = min(pts, key=lambda q: (Vector((q.x - w.x, q.z - w.z))).length)
                v.co = gi @ (best + n * .0012)
            gme.update(); log('glass: laid over the photo')
        else:
            log('glass: unexpected vertex count', len(gme.vertices))

# ------------------------------------------------------------------ 2. the projects pinboard
# Blender coordinates: x into the room from the left wall (x = 0), y = minus three.js z, z up.
BY0, BY1 = -1.55, -0.55      # along the wall (three.js z 0.55 .. 1.55): the bare stretch between the corner and the bookcase
BZ0, BZ1 = 1.27, 1.89        # height
DEPTH, BORDER, CORK = .022, .03, .016   # frame depth, frame width, cork face (recessed 6 mm)
CARD_W, CARD_H = .40, .225
CARDS = [  # (centre y, centre z, tilt degrees, pin colour); reading order as seen from the room: top-left, top-right, bottom-left, bottom-right
    (-1.31, 1.715, -1.2, 'pin_red'), (-0.79, 1.712, 1.0, 'pin_blue'), (-1.30, 1.445, .8, 'pin_amber'), (-0.80, 1.448, -1.4, 'pin_green')]

def box(bm, x0, y0, z0, x1, y1, z1, mi):
    r = bmesh.ops.create_cube(bm, size=1.0)
    for v in r['verts']: v.co = Vector(((x0 + x1) / 2 + v.co.x * (x1 - x0), (y0 + y1) / 2 + v.co.y * (y1 - y0), (z0 + z1) / 2 + v.co.z * (z1 - z0)))
    fs = list({f for v in r['verts'] for f in v.link_faces})
    for f in fs: f.material_index = mi
    dead = [f for f in fs if f.normal.x < -.9]   # the back faces against the wall are never seen
    bmesh.ops.delete(bm, geom=dead, context='FACES')
    return [f for f in fs if f.is_valid]

def build_board():
    for o in list(coll('Projects_Board').objects): bpy.data.objects.remove(o, do_unlink=True)
    M = {'oak': bpy.data.materials['oak_veneer_pbr'], 'cork': bpy.data.materials['cork'],
         'cards': image_mat('project_cards', os.path.join(ART, 'project_cards.png')),
         'pin_red': mat('pin_red', lin('#c8362e'), .35), 'pin_blue': mat('pin_blue', lin('#2f63c4'), .35),
         'pin_amber': mat('pin_amber', lin('#e09a3c'), .35), 'pin_green': mat('pin_green', lin('#2f8a57'), .35),
         'steel': bpy.data.materials['brushed_steel']}
    K = list(M); I = {k: i for i, k in enumerate(K)}
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap')
    b = BORDER
    # frame: four rails, then the cork panel between them
    box(bm, 0, BY0, BZ0, DEPTH, BY1, BZ0 + b, I['oak']); box(bm, 0, BY0, BZ1 - b, DEPTH, BY1, BZ1, I['oak'])
    box(bm, 0, BY0, BZ0 + b, DEPTH, BY0 + b, BZ1 - b, I['oak']); box(bm, 0, BY1 - b, BZ0 + b, DEPTH, BY1, BZ1 - b, I['oak'])
    box(bm, 0, BY0 + b, BZ0 + b, CORK, BY1 - b, BZ1 - b, I['cork'])
    # box projection for everything so far, at the scale of the desk's cork board (about 1.5 UV units a metre)
    S = 1.5
    for f in bm.faces:
        ax = max(range(3), key=lambda i: abs(f.normal[i]))
        for l in f.loops:
            co = l.vert.co; u, v = [(co.y, co.z), (co.x, co.z), (co.x, co.y)][ax]; l[uv].uv = (u * S, v * S)
    # the cards: thin sheets just proud of the cork, each tilted a little, UVs on its quadrant of the 2 x 2 atlas
    for i, (cy, cz, tilt, pin) in enumerate(CARDS):
        col, row = i % 2, i // 2
        rot = Matrix.Rotation(math.radians(tilt), 3, 'X')
        corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]   # (y, z) signs: left-bottom, right-bottom, right-top, left-top as seen from the room
        vs = []
        for sy, sz in corners:
            p = rot @ Vector((0, sy * CARD_W / 2, sz * CARD_H / 2)); vs.append(bm.verts.new((CORK + .0015, cy + p.y, cz + p.z)))
        f = bm.faces.new(vs); f.material_index = I['cards']
        if f.normal.x < 0: f.normal_flip()
        for l in f.loops:
            k = vs.index(l.vert); sy, sz = corners[k]
            l[uv].uv = (col * .5 + (sy + 1) / 4, (1 - row) * .5 + (sz + 1) / 4)
        # the card's edge, so it reads as paper from an angle: a 1 mm rim on the cork
        rim = bmesh.ops.extrude_edge_only(bm, edges=list(f.edges))
        for v in [g for g in rim['geom'] if isinstance(g, bmesh.types.BMVert)]: v.co.x = CORK + .0002
        for g in rim['geom']:
            if isinstance(g, bmesh.types.BMFace): g.material_index = I['cards']
        # the push pin at the top centre: a steel point and a coloured head
        top = Vector((CORK + .0015, cy, cz)) + rot @ Vector((0, 0, CARD_H / 2 - .022))
        r = bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=.0012, radius2=.0012, depth=.012, matrix=Matrix.Translation(top + Vector((.006, 0, 0))) @ Matrix.Rotation(math.pi / 2, 4, 'Y'))
        for g in {f2 for v in r['verts'] for f2 in v.link_faces}: g.material_index = I['steel']
        r = bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=.0075, matrix=Matrix.Translation(top + Vector((.014, 0, 0))) @ Matrix.Diagonal((.75, 1, 1, 1)))
        for g in {f2 for v in r['verts'] for f2 in v.link_faces}: g.material_index = I[pin]; g.smooth = True
    for f in bm.faces:   # pins and rims: box UVs too (their materials are plain colours)
        if f.material_index != I['cards'] and all(abs(l[uv].uv.x) < 1e-9 and abs(l[uv].uv.y) < 1e-9 for l in f.loops):
            ax = max(range(3), key=lambda i: abs(f.normal[i]))
            for l in f.loops:
                co = l.vert.co; u, v = [(co.y, co.z), (co.x, co.z), (co.x, co.y)][ax]; l[uv].uv = (u * S, v * S)
    me = bpy.data.meshes.new('projects'); bm.to_mesh(me); bm.free()
    for k in K: me.materials.append(M[k])
    o = bpy.data.objects.new('projects', me); coll('Projects_Board').objects.link(o)
    # the hotspot marker: the middle of the board, a little out from it
    sp = bpy.data.objects.get('spot_projects')
    if not sp:
        sp = bpy.data.objects.new('spot_projects', None); coll('Hotspots').objects.link(sp)
    sp.location = (.03, (BY0 + BY1) / 2, (BZ0 + BZ1) / 2)
    log('board: faces', len(me.polygons), 'materials', K, 'spot', tuple(sp.location))
    return o

def uv_for(o):
    vl = bpy.context.view_layer
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); vl.objects.active = o
    make_lm([o], 6 / LM_SIZES.get('pinboard', LM_SIZE)); make_uvout(o)

fix_photo()
board = build_board()
if bpy.data.filepath.endswith('_bake.blend'):
    uv_for(board); log('LM + UVout for', board.name, [l.name for l in board.data.uv_layers])
if '--' in sys.argv and 'save' in sys.argv[sys.argv.index('--') + 1:]:
    bpy.ops.wm.save_mainfile(); log('saved', bpy.data.filepath)
