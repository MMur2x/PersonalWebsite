"""Model edits: room to reach the record player and the guitar, the phone's screen, the degree frame on the bookshelf, and one
hotspot per card on the projects pinboard. Run inside mayne-room.blend AND mayne-room_bake.blend:
   exec(open(r'<repo>/tools/room-build/edits/room_reach_edits.py', encoding='utf-8').read())
   (headless: blender -b <file> --python room_reach_edits.py -- save)

1. Walkway to the record player and the guitar. The bed's right edge (col_bed x 5.85) was 0.15 m from the record player's
   table, 0.51 m from the amp and 0.58 m from the guitar; walking past needs 2 x BODY = 0.56 m, so that side of the bed was
   closed. The guitar and the amp move along the right wall into the stretch between the bed's foot and the wardrobe, guitar
   nearer the bed (it sticks out less than the amp), amp against the wardrobe's side. Same poses: only y changes. The
   floor lamp (with its bulb and its light), the laundry hamper and the basketball, which stood in that stretch in front of
   the closet, move to the bare front wall west of the room door. Each object moves with its col_* box.
   Neither the floor lamp nor the amp has a cable object (cable_lamp is the desk lamp's), so there is no cable to reroute.
2. The phone on the nightstand: its screen face had UVs projected along the room's axes, but the phone lies turned 15
   degrees, so the lock screen sat tilted and off to one side on the glass (the clock was cut off at the left edge). The
   screen faces get UVs along the phone's own axes, 0..1 over the glass; art.html now draws the lock screen at the glass's
   proportions (600 x 1360) with even margins (art/phone.png, rendered by render_art.mjs).
3. The degree on the bookshelf ('diploma'): rebuilt from a 7 cm-deep box with a flat 3 cm border and the certificate sunk
   inside it into a frame like the two certificates on the wall (f0, f1): a 26 mm face with 2.5 mm bevels, 28 mm deep, a
   white mat 50 mm wide on all four sides, the certificate on the mat, glass over the opening. A matte dark walnut
   ('frame_diploma', roughness .78) instead of the textured black. It leans back 6 degrees against the bookcase's back panel,
   standing on the shelf. 'diploma_glass' and 'spot_diploma' follow it.
4. The pinboard: one empty per card, spot_pin1..spot_pin4 (Homework Tracker, Crypto Investment App, This Portfolio, QR Code
   Generator), at each card's middle, a little out from it. The site uses them as the cards' own hit areas.
5. mayne-room_bake.blend only: the left wall area gets new LM UVs for all its objects (the frame is new geometry) and UVout
   for each; the phone gets a new UVout (its screen's own UV changed).
Safe to run twice: moves go to absolute places, the frame is rebuilt, the spots are set by name."""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix

def log(*a): print('REACH', *a, flush=True)
HERE = os.path.join(os.path.dirname(os.path.dirname(bpy.data.filepath)), 'tools', 'room-build', 'edits')   # this folder; the pipeline helpers are in ../pipeline
ART = os.path.join(os.path.dirname(bpy.data.filepath), 'art')
BAKE = bpy.data.filepath.endswith('_bake.blend')
exec(open(os.path.join(HERE, '..', 'pipeline', 'mr_step5.py'), encoding='utf-8').read())

def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)

def bbox(o):
    ps = [o.matrix_world @ Vector(c) for c in o.bound_box]
    return Vector([min(p[i] for p in ps) for i in range(3)]), Vector([max(p[i] for p in ps) for i in range(3)])

def mid(o):
    a, b = bbox(o); return (a + b) / 2

# ------------------------------------------------------------------ 1. the walkway
# (members, the col_* box whose footprint centre goes to (x, y)). Blender coordinates: x from the left wall, y = minus
# three.js z, so the back wall is y = 0 and the room door's wall is y = -5.8.
MOVES = [
    (['guitar', 'col_guitar'], 'col_guitar', (6.565, -2.93)),                        # col y -3.13 .. -2.73 (was -1.96 .. -1.56)
    (['guitar_amp', 'col_amp'], 'col_amp', (6.53, -3.4225)),                         # col y -3.735 .. -3.11, 15 mm off the wardrobe (was -1.58 .. -0.96)
    (['floor_lamp', 'floor_lamp_bulb', 'L_floor_lamp', 'col_floor_lamp'], 'col_floor_lamp', (4.0, -5.55)),   # front wall, 0.55 m west of the door's casing
    (['hamper', 'hamper_clothes', 'col_hamper'], 'col_hamper', (3.45, -5.52)),       # front wall, beside the lamp
    (['basketball', 'col_basketball'], 'col_basketball', (2.95, -5.62)),             # on the floor beside the hamper
]

def walkway():
    for names, ref, (tx, ty) in MOVES:
        c = mid(bpy.data.objects[ref]); d = Vector((tx - c.x, ty - c.y, 0))
        if d.length < 1e-4: log('in place:', ref); continue
        for n in names:
            o = bpy.data.objects[n]; before = tuple(round(v, 3) for v in mid(o))
            o.location += d
            bpy.context.view_layer.update(); log('moved %-16s %s -> %s' % (n, before, tuple(round(v, 3) for v in mid(o))))
    bpy.context.view_layer.update()
    # the gaps a walker cares about, from the col_* boxes (BODY = .28 in room.src.js: a gap under .56 m cannot be walked)
    B = {n: bbox(bpy.data.objects[n]) for n in ('col_bed', 'col_side_table', 'col_guitar', 'col_amp', 'col_wardrobe', 'col_floor_lamp', 'col_hamper', 'col_basketball')}
    bed = B['col_bed']
    def gap(a, b):   # clear distance between two footprints (x, y)
        dx = max(b[0].x - a[1].x, a[0].x - b[1].x, 0); dy = max(b[0].y - a[1].y, a[0].y - b[1].y, 0); return math.hypot(dx, dy)
    log('walkway: bed to right wall beside it %.3f m (side table %.3f, the destination)' % (6.7 - bed[1].x, gap(bed, B['col_side_table'])))
    for n in ('col_guitar', 'col_amp', 'col_floor_lamp', 'col_hamper', 'col_basketball'): log('gap col_bed - %s %.3f m' % (n, gap(bed, B[n])))
    log('gap col_amp - col_wardrobe %.3f m; guitar front to room: open floor' % gap(B['col_amp'], B['col_wardrobe']))
    # the closet doors: hinge lines at x 6.088, y -3.770 (L) / -4.930 (R), leaves 0.58 m; check every 5 degrees up to 110
    hits = []
    for side, hy, s in (('L', -3.770, 1), ('R', -4.930, -1)):
        for deg in range(0, 111, 5):
            a = math.radians(deg); tip = (6.088 - .58 * math.sin(a), hy - s * .58 * math.cos(a))
            for n, (lo, hi) in B.items():
                if n in ('col_wardrobe', 'col_bed'): continue
                for t in (i / 20 for i in range(21)):
                    x = 6.088 + (tip[0] - 6.088) * t; y = hy + (tip[1] - hy) * t
                    if lo.x - .01 <= x <= hi.x + .01 and lo.y - .01 <= y <= hi.y + .01: hits.append((side, deg, n)); break
    log('closet doors to 110 degrees:', 'clear of every moved box' if not hits else 'HIT %s' % sorted(set(hits))[:6])

# ------------------------------------------------------------------ 2. the phone's screen
def phone():
    o = bpy.data.objects['phone']; me = o.data
    slot = next(i for i, s in enumerate(o.material_slots) if s.material and s.material.name == 'phone_screen')
    name = img_uv_name(o.material_slots[slot].material, me) if BAKE else None
    uvl = me.uv_layers.get(name) if name else None
    uvl = uvl or me.uv_layers.get('UVMap') or me.uv_layers[0]
    faces = [p for p in me.polygons if p.material_index == slot]
    pts = [me.vertices[v].co for p in faces for v in p.vertices]
    x0, x1 = min(v.x for v in pts), max(v.x for v in pts); y0, y1 = min(v.y for v in pts), max(v.y for v in pts)
    for p in faces:   # along the phone's own axes: x across the glass, y along it (the top of the picture at +y, the back wall's side)
        for li in p.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co; uvl.data[li].uv = ((v.x - x0) / (x1 - x0), (v.y - y0) / (y1 - y0))
    me.update()
    im = bpy.data.images.get('phone.png')
    if im: im.reload()
    log('phone: screen UVs along the phone on %s, glass %.1f x %.1f mm, image %s' % (uvl.name, (x1 - x0) * 1000, (y1 - y0) * 1000, im and tuple(im.size)))
    if BAKE: make_uvout(o); log('phone: UVout rebuilt')

# ------------------------------------------------------------------ 3. the degree frame
FACE, DEPTH, BEVEL, MAT = .026, .028, .0025, .050    # like the wall certificates: 26 mm face, 28 mm deep; a 50 mm mat on every side
PAPER_W = .27; PAPER_H = PAPER_W * 1000 / 1060        # art/diploma.png is 1060 x 1000
W = PAPER_W + 2 * (MAT + FACE); H = PAPER_H + 2 * (MAT + FACE)
LEAN = math.radians(6); SHELF_Z = 1.405; BACK_X = .013; MID_Y = -3.025   # the shelf, the back panel's face, the middle between the bookcase side and the books

def diploma():
    o = bpy.data.objects['diploma']; g = bpy.data.objects.get('diploma_glass')
    up = Vector((-math.sin(LEAN), 0, math.cos(LEAN))); n = Vector((math.cos(LEAN), 0, math.sin(LEAN))); across = Vector((0, 1, 0))
    p0 = Vector((BACK_X + H * math.sin(LEAN), MID_Y, SHELF_Z))   # the middle of the back bottom edge: the top back edge then touches the panel
    def P(u, w, t): return p0 + across * u + up * w + n * t
    fm = bpy.data.materials.get('frame_diploma') or bpy.data.materials.new('frame_diploma'); fm.use_nodes = True
    pr = principled(fm); pr.inputs['Base Color'].default_value = (*lin('#3a2e26'), 1); pr.inputs['Roughness'].default_value = .78
    mats = [fm, bpy.data.materials['pillow_white'], bpy.data.materials['diploma_paper']]
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap')
    # the frame: a closed ring, front and back faces, outer and inner sides
    ou, ow, iu, iw0, iw1 = W / 2, H, W / 2 - FACE, FACE, H - FACE
    rect = lambda u, w0, w1: [(-u, w0), (u, w0), (u, w1), (-u, w1)]
    fo = [bm.verts.new(P(u, w, DEPTH)) for u, w in rect(ou, 0, ow)]; fi = [bm.verts.new(P(u, w, DEPTH)) for u, w in rect(iu, iw0, iw1)]
    bo = [bm.verts.new(P(u, w, 0)) for u, w in rect(ou, 0, ow)]; bi = [bm.verts.new(P(u, w, 0)) for u, w in rect(iu, iw0, iw1)]
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((fo[i], fo[j], fi[j], fi[i])); bm.faces.new((bi[i], bi[j], bo[j], bo[i]))      # front, back
        bm.faces.new((bo[i], bo[j], fo[j], fo[i])); bm.faces.new((fi[i], fi[j], bi[j], bi[i]))      # outer side, inner side
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # soften what you see: the face's outer and inner edges and the four outer corners (the back edges stay square)
    soft = [e for e in bm.edges if (e.verts[0] in fo and e.verts[1] in fo) or (e.verts[0] in fi and e.verts[1] in fi)
            or (e.verts[0] in fo and e.verts[1] in bo) or (e.verts[1] in fo and e.verts[0] in bo)]
    bmesh.ops.bevel(bm, geom=soft, offset=BEVEL, segments=2, profile=.5, affect='EDGES', clamp_overlap=True)
    for f in bm.faces: f.material_index = 0; f.smooth = False
    ring = list(bm.faces)
    # the back board (closes the frame), the mat (6 mm behind the frame's face) and the certificate on it
    def plate(u0, u1, w0, w1, t, mi, face_out=True, uvs=None):
        vs = [bm.verts.new(P(u, w, t)) for u, w in ((u0, w0), (u1, w0), (u1, w1), (u0, w1))]
        f = bm.faces.new(vs if face_out else vs[::-1]); f.material_index = mi
        if uvs:
            for l, q in zip(f.loops, uvs): l[uv].uv = q
        return f
    plate(-ou, ou, 0, ow, .0005, 0, face_out=False)
    plate(-iu - .002, iu + .002, iw0 - .002, iw1 + .002, DEPTH - .006, 1)
    pu, pw0 = PAPER_W / 2, FACE + MAT
    plate(-pu, pu, pw0, pw0 + PAPER_H, DEPTH - .0055, 2, uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
    S = 1.5   # box UVs at the scale the other plain frames use (only colour, so the scale only matters to the atlas)
    for f in bm.faces:
        if f.material_index == 2: continue
        ax = max(range(3), key=lambda i: abs(f.normal[i]))
        for l in f.loops:
            co = l.vert.co; a, b = [(co.y, co.z), (co.x, co.z), (co.x, co.y)][ax]; l[uv].uv = (a * S, b * S)
    old = o.data; me = bpy.data.meshes.new('diploma'); bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(m)
    o.data = me; o.matrix_world = Matrix.Identity(4)
    if old.users == 0: bpy.data.meshes.remove(old)
    if g:   # the glass: 2 mm behind the frame's face, over the opening
        gb = bmesh.new(); gv = [gb.verts.new(P(u, w, DEPTH - .002)) for u, w in rect(iu, iw0, iw1)]; gb.faces.new(gv)
        gb.loops.layers.uv.new('UVMap'); gme = bpy.data.meshes.new('diploma_glass')
        for m in g.data.materials: gme.materials.append(m)
        gb.to_mesh(gme); gb.free(); gold = g.data; g.data = gme; g.matrix_world = Matrix.Identity(4)
        if gold.users == 0: bpy.data.meshes.remove(gold)
    sp = bpy.data.objects.get('spot_diploma')
    if sp: sp.location = P(0, H / 2, DEPTH + .012)
    a, b = bbox(o)
    log('diploma: %.0f x %.0f x %.0f mm overall, face %.0f mm, mat %.0f mm, certificate %.0f x %.0f mm; bounds %s %s; spot %s' % (
        W * 1000, H * 1000, DEPTH * 1000, FACE * 1000, MAT * 1000, PAPER_W * 1000, PAPER_H * 1000,
        tuple(round(v, 3) for v in a), tuple(round(v, 3) for v in b), tuple(round(v, 3) for v in sp.location) if sp else None))

# ------------------------------------------------------------------ 4. one spot per pinned card
PINS = [('spot_pin1', -1.31, 1.715), ('spot_pin2', -0.79, 1.712), ('spot_pin3', -1.30, 1.445), ('spot_pin4', -0.80, 1.448)]   # the cards' middles (room_v5_edits.py CARDS)

def pins():
    hs = bpy.data.collections['Hotspots']
    for name, y, z in PINS:
        e = bpy.data.objects.get(name)
        if not e: e = bpy.data.objects.new(name, None); hs.objects.link(e)
        e.location = (.03, y, z); e.empty_display_size = .05
    log('pins:', [(n, (.03, y, z)) for n, y, z in PINS])

walkway(); phone(); diploma(); pins()
if BAKE:
    G = lm_objects(); objs = G['leftwall']
    make_lm(objs, 6 / LM_SIZES.get('leftwall', LM_SIZE))
    for o in objs: make_uvout(o)
    log('left wall: LM + UVout for', len(objs), 'objects')
if '--' in sys.argv and 'save' in sys.argv[sys.argv.index('--') + 1:]:
    bpy.ops.wm.save_mainfile(); log('saved', bpy.data.filepath)
