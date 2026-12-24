# Pets on the bed: builds each pet in the "Pets" scene of art-source/mayne-room.blend, rigs it, animates it and exports one
# GLB per species and age. Run inside Blender (MCP or the Python console):
#   exec(open(r'<repo>/tools/room-build/pets/pets_build.py', encoding='utf-8').read()); build('cat_adult')
#   build_all(out_dir)  ->  <out_dir>/<name>_raw.glb, then `node pets_compress.mjs` makes assets/models/pets/*.glb
#
# How a pet is made (one recipe for the furry ones, see docs/pets-research.md for the looks):
# - a skeleton graph of joints (position, radius) in the sleeping pose, turned into a smooth body by the Skin modifier and
#   two levels of subdivision; ears, eyes and eyelids are separate pieces joined on afterwards;
# - an armature from the same graph (one bone per edge), named for what it moves (spine_*, head, ear_L, tail_*, lid_*);
# - per-vertex attributes the site's shader reads: _BODY = (s, a, region, side). s runs 0 (nose) to 1 (tail tip) along the
#   body, a is how far round from the back (0) to the belly (1), region tells head/ear/leg/tail/belly apart, side is -1/1;
#   the colours and patterns (stripes, spots, bands, saddles) are drawn from these at runtime, so one mesh serves every colour;
# - ambient occlusion baked into the vertex colour (Cycles), so the curl's creases are shaded at no runtime cost;
# - animations: breathe (loop), ear (twitch), tail (tip flick), lift (head up, the start of waking). Eyelids and where the head
#   looks are set by the site at runtime.
# Units: metres, Blender Z up; the pet's origin is the middle of where it lies on the duvet (z 0 = the duvet's surface).
import bpy, bmesh, math, os
from mathutils import Vector, Matrix, Euler

SCENE = 'Pets'
BED = Vector((4.675, -1.35, 0.598))   # where the pet lies in the room (Blender coords): the middle of the duvet


def pets_scene():
    if bpy.app.background and bpy.context.scene.name != SCENE and not bpy.data.scenes.get(SCENE):
        bpy.context.scene.name = SCENE   # run headless (pets_run.py): the file's own scene is the pets' scene
    sc = bpy.data.scenes.get(SCENE)
    if not sc:
        sc = bpy.data.scenes.new(SCENE)
        sc.unit_settings.system = 'METRIC'
    return sc


def clear(prefix):
    for o in [o for o in bpy.data.objects if o.name.startswith(prefix)]:
        bpy.data.objects.remove(o, do_unlink=True)
    for m in [m for m in bpy.data.meshes if m.users == 0]:
        bpy.data.meshes.remove(m)
    for a in [a for a in bpy.data.armatures if a.users == 0]:
        bpy.data.armatures.remove(a)
    for a in [a for a in bpy.data.actions if a.users == 0]:
        bpy.data.actions.remove(a)


def coll(sc, name):
    c = bpy.data.collections.get(name)
    if not c:
        c = bpy.data.collections.new(name)
    if c.name not in [x.name for x in sc.collection.children]:
        sc.collection.children.link(c)
    return c


def meta_body(name, joints, edges, col, res=0.005, thresh=0.6, stiff=2.0, scale=1.45):
    """A smooth body from a skeleton graph: metaballs along every edge (spaced closely enough to blend into one surface).
    joints: {key: (Vector, radius)}; edges: [(a, b)]."""
    mb = bpy.data.metaballs.new(name + '_mb'); mb.resolution = res; mb.render_resolution = res; mb.threshold = thresh
    ob = bpy.data.objects.new(name + '_mb', mb); col.objects.link(ob)
    for a, b in edges:
        pa, ra = joints[a]; pb, rb = joints[b]
        n = max(2, int((pa - pb).length / (min(ra, rb) * .5)) + 1)
        for i in range(n):
            t = i / (n - 1); p = pa.lerp(pb, t); r = ra + (rb - ra) * t
            e = mb.elements.new(); e.type = 'BALL'; e.co = p; e.radius = r * scale; e.stiffness = stiff
    return ob


def P(theta, r, z):
    t = math.radians(theta); return Vector((r * math.cos(t), r * math.sin(t), z))


def cat_graph(kitten=False):
    """The curled cat ("crescent"), seen from above: the back runs round the outside of a circle, belly and paws inside,
    the head resting on the front paws next to the hind feet, the tail round the open side of the curl to the nose.
    Radii are real radii (metres); meta_body's scale makes them so. Kitten: bigger head, shorter legs, smaller body."""
    k = kitten
    R = .072 if k else .104                     # radius of the spine's circle
    g = .78 if k else 1.0                       # body thickness
    hr = .044 if k else .048                    # head radius: a kitten's head is big for its body (about 1.15x)
    sink = .012
    J = {}
    spine = [(-150, .060), (-120, .066), (-85, .068), (-50, .067), (-15, .064), (20, .061), (50, .056), (72, .047)]
    for i, (th, r) in enumerate(spine):
        r *= g; J['sp%d' % i] = (P(th, R, r - sink), r)
    face = math.radians(100 + 90 + 18)          # the head points on round the curl, a little inward
    fd = Vector((math.cos(face), math.sin(face), 0)); side = fd.cross(Vector((0, 0, 1)))
    hc = P(100 if not k else 104, R + .004, hr + .022)   # the head rests on the front paws, so it sits up off the duvet
    J['head'] = (hc, hr)
    J['cheekL'] = (hc + side * hr * .45 + fd * hr * .25 - Vector((0, 0, hr * .2)), hr * .62)
    J['cheekR'] = (hc - side * hr * .45 + fd * hr * .25 - Vector((0, 0, hr * .2)), hr * .62)
    J['muzzle'] = (hc + fd * hr * .8 - Vector((0, 0, hr * .3)), hr * (.47 if not k else .40))
    J['nose'] = (hc + fd * hr * 1.08 - Vector((0, 0, hr * .22)), hr * .22)
    tail = [(-160, 1.42, .020), (-178, 1.36, .019), (165, 1.32, .018), (145, 1.34, .017), (128, 1.42, .015), (116, 1.52, .013)]
    tl = 1.0 if not k else .8
    for i, (th, f, rad) in enumerate(tail):
        J['t%d' % i] = (P(th, R * f + (.03 if k else 0), rad * g * (1 if i else 1.1) - .002 + (.006 if i == 0 else 0)), rad * g)
    leg = .75 if k else 1.0
    J['fl_up'] = (P(66, R - .035 * g, .026 * g), .025 * g); J['fl_paw'] = (P(66 + 44 * leg, R - .03 * g, .016 * g), .018 * g)
    J['fr_up'] = (P(56, R - .055 * g, .020 * g), .023 * g); J['fr_paw'] = (P(56 + 50 * leg, R - .06 * g, .014 * g), .017 * g)
    J['hl_th'] = (P(-138, R - .03 * g, .062 * g), .055 * g); J['hl_hock'] = (P(-138 + 40 * leg, R - .065 * g, .022 * g), .021 * g)
    J['hl_paw'] = (P(-138 + 75 * leg, R - .07 * g, .015 * g), .017 * g)
    J['belly'] = (Vector((0, 0, .03 * g)), .045 * g)   # the belly fills the middle of the curl
    E = [('sp%d' % i, 'sp%d' % (i + 1)) for i in range(len(spine) - 1)] + [('sp7', 'head'), ('head', 'cheekL'), ('head', 'cheekR'), ('head', 'muzzle'), ('muzzle', 'nose'), ('sp0', 't0')] + [('t%d' % i, 't%d' % (i + 1)) for i in range(len(tail) - 1)]
    E += [('sp6', 'fl_up'), ('fl_up', 'fl_paw'), ('sp5', 'fr_up'), ('fr_up', 'fr_paw'), ('sp1', 'hl_th'), ('hl_th', 'hl_hock'), ('hl_hock', 'hl_paw'), ('sp3', 'belly')]
    return J, E, {'fd': fd, 'side': side, 'hc': hc, 'hr': hr, 'R': R, 'g': g}


def skin_body(name, joints, edges, col, flat=1.0, subdiv=2):
    """joints: {key: (Vector, radius) or (Vector, (rx, ry))}; edges: [(a, b)]. Returns (object, key->vertex index)."""
    keys = list(joints)
    idx = {k: i for i, k in enumerate(keys)}
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(joints[k][0]) for k in keys], [(idx[a], idx[b]) for a, b in edges], [])
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    sk = ob.modifiers.new('skin', 'SKIN')
    sk.use_smooth_shade = True
    sk.branch_smoothing = 1.0
    for k in keys:
        r = joints[k][1]
        rx, ry = (r, r) if not isinstance(r, (tuple, list)) else r
        sv = me.skin_vertices[0].data[idx[k]]
        sv.radius = (rx, ry)
    me.skin_vertices[0].data[idx[keys[0]]].use_root = True
    ss = ob.modifiers.new('sub', 'SUBSURF')
    ss.levels = subdiv
    ss.render_levels = subdiv
    return ob, idx


# ------------------------------------------------------------------------------------------------ the generic pipeline
REG = {'body': 0, 'head': 1, 'muzzle': 2, 'ear': 3, 'leg': 4, 'paw': 5, 'tail': 6, 'belly': 7, 'lid': 8, 'nose': 9,
       'eye': 10, 'inear': 11, 'branch': 12, 'tongue': 13, 'whisker': 14, 'crest': 15}


def seg_dist(p, a, b):
    ab = b - a; L2 = ab.length_squared
    t = 0.0 if L2 == 0 else max(0.0, min(1.0, (p - a).dot(ab) / L2))
    return (p - (a + ab * t)).length, t


def mesh_from(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    return bpy.data.meshes.new_from_object(ob.evaluated_get(dg))


def apply_mod(ob, kind, **kw):
    m = ob.modifiers.new('m', kind)
    for k, v in kw.items(): setattr(m, k, v)
    me = mesh_from(ob); ob.modifiers.remove(m)
    old = ob.data; ob.data = me
    if old.users == 0: bpy.data.meshes.remove(old)


def solid_body(name, J, E, col, voxel=.004, faces=5000, floor=0.0, scale=1.45):
    """metaballs -> mesh, cut flat where it rests on the bed (z < floor), voxel remesh (clean, closed), decimate."""
    mb = meta_body(name, J, E, col, scale=scale)
    me = mesh_from(mb)
    mdata = mb.data; bpy.data.objects.remove(mb, do_unlink=True); bpy.data.metaballs.remove(mdata)
    ob = bpy.data.objects.new(name, me); col.objects.link(ob)
    if floor is not None:
        bm = bmesh.new(); bm.from_mesh(me)
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        r = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, floor), plane_no=(0, 0, 1), clear_inner=True)
        edges = [e for e in r['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
        bmesh.ops.holes_fill(bm, edges=edges, sides=0)
        bm.to_mesh(me); bm.free()
    apply_mod(ob, 'REMESH', mode='VOXEL', voxel_size=voxel)
    n = len(ob.data.polygons)
    if n > faces: apply_mod(ob, 'DECIMATE', decimate_type='COLLAPSE', ratio=faces / n)
    return ob


def piece_cone(base, tip, rad, flat_dir, flat=.45, seg=10, cup=.35):
    """an ear: a cone from base to tip, flattened along flat_dir (front-back), its front face pushed in (the cup).
    Returns (verts, faces, per-vertex inner flag)."""
    ax = (tip - base); h = ax.length; ax.normalize()
    fd = (flat_dir - ax * flat_dir.dot(ax)).normalized(); sd = ax.cross(fd)
    V, F, inner = [], [], []
    rings = [(0.0, 1.0), (.45, .72), (.8, .34)]
    for t, k in rings:
        for i in range(seg):
            a = 2 * math.pi * i / seg; c, s = math.cos(a), math.sin(a)
            front = c > 0
            off = fd * (c * rad * k * flat) + sd * (s * rad * k)
            if front: off -= fd * (c * rad * k * flat * cup * 2)   # the hollow of the ear
            V.append(base + ax * h * t + off); inner.append(front and abs(s) < .8 and t > 0)
    V.append(tip); inner.append(False)
    for r in range(len(rings) - 1):
        for i in range(seg):
            a, b = r * seg + i, r * seg + (i + 1) % seg
            F.append((a, b, b + seg, a + seg))
    top = len(V) - 1; last = (len(rings) - 1) * seg
    for i in range(seg): F.append((last + i, last + (i + 1) % seg, top))
    F.append(tuple(reversed(range(seg))))
    return V, F, inner


def piece_sphere(c, r, fwd, up, seg=14, rings=9, part=None, scale=(1, 1, 1)):
    """a UV sphere whose pole points along fwd. part: None (all), 'upper' / 'lower' (an eyelid: the front of the sphere
    above / below a line a little under the middle). Returns (verts, faces, uv)."""
    fwd = fwd.normalized(); side = fwd.cross(up).normalized(); up2 = side.cross(fwd).normalized()
    V, F, UV, idx = [], [], [], {}
    for j in range(rings + 1):
        th = math.pi * j / rings
        for i in range(seg if 0 < j < rings else 1):
            ph = 2 * math.pi * i / seg
            d = fwd * math.cos(th) + (up2 * math.cos(ph) + side * math.sin(ph)) * math.sin(th)
            idx[(j, i)] = len(V)
            V.append(c + side * (d.dot(side) * scale[0] * r) + up2 * (d.dot(up2) * scale[1] * r) + fwd * (d.dot(fwd) * scale[2] * r))
            UV.append((.5 + d.dot(side) * .5, .5 + d.dot(up2) * .5))
    def vid(j, i): return idx[(j, 0)] if j in (0, rings) else idx[(j, i % seg)]
    for j in range(rings):
        for i in range(seg):
            q = [vid(j, i), vid(j, i + 1), vid(j + 1, i + 1), vid(j + 1, i)]
            q = list(dict.fromkeys(q))[::-1]   # wound outwards (it was inwards: the browser culled every eyeball's and round ear's outside)
            if len(q) >= 3: F.append(tuple(q))
    if part:
        keep = set()
        for f in F:
            pts = [V[k] - c for k in f]; m = sum(pts, Vector()) / len(pts)
            fw = m.dot(fwd) / r; u = m.dot(up2) / r
            if fw > -.25 and ((u > -.12) if part == 'upper' else (u <= -.12)): keep.add(f)
        F = [f for f in F if f in keep]
    return V, F, UV


def add_piece(bm, V, F, layer_vals):
    """adds verts and faces to bmesh; layer_vals: {name: per-vertex list}; returns the new verts"""
    vs = [bm.verts.new(v) for v in V]
    for f in F:
        try: bm.faces.new([vs[i] for i in f])
        except ValueError: pass
    return vs


# ------------------------------------------------------------------------------------------------ rig, attributes, AO
from mathutils import Quaternion
from mathutils.bvhtree import BVHTree


def hemi_dirs(n=24):
    out = []
    for i in range(n):   # cosine-weighted golden spiral over the hemisphere (z up)
        r = math.sqrt((i + .5) / n); ph = i * 2.39996323
        out.append(Vector((r * math.cos(ph), r * math.sin(ph), math.sqrt(max(0, 1 - r * r)))))
    return out


def seat_pieces(spec, me):
    """Eyes on the real skin. The body is metaballs scaled up (meta_body's scale), so its surface lies well outside the joint
    radii the eye positions were worked out from: an eye placed from those sat wholly inside the head, under the fur. Each
    piece with a 'seat' (outward direction, radius, how much shows) is moved along its direction until its front sticks out
    of the finished surface by that fraction of its diameter (eye_out .3: the eyeball's front 60% of a radius stands out of
    the face, an opening nearly the eye's full width, as a cat's or dog's cornea does between its lids); its lids, and any bone whose head is at the same centre (lids, a chameleon's turret), move with it."""
    pcs = [pc for pc in spec.get('pieces', []) if pc.get('seat')]
    if not pcs: return
    bvh = BVHTree.FromPolygons([v.co for v in me.vertices], [tuple(pl.vertices) for pl in me.polygons])
    moves = []
    for pc in pcs:
        c = pc['anchor']; d, r, out = pc['seat']; d = d.normalized()
        hit = bvh.ray_cast(c - d * r * 3, d, r * 3 + .04)   # from well inside the head, outwards: the first surface is the skin there
        if hit[0] is None or (hit[0] - c).length > r * 2.5 + .02: continue   # no skin near (the side pressed into its own body): leave it
        moves.append((c.copy(), hit[0] - d * r * (1 - 2 * out) - c))
        spec.setdefault('_sockets', []).append((hit[0] - d * r * (1 - 2 * out), r, pc.get('socket', 'head')))
    def delta(p):
        for a, m in moves:
            if (a - p).length < 1e-6: return m
        return None
    for pc in spec.get('pieces', []):
        if 'anchor' not in pc: continue
        m = delta(pc['anchor'])
        if m is not None: pc['V'] = [v + m for v in pc['V']]
    out = []
    for bn, h, t, par in spec['bones']:
        m = delta(h)
        out.append((bn, h + m, t + m, par) if m is not None else (bn, h, t, par))
    spec['bones'][:] = out
    print(spec['name'], 'eyes seated, moved (mm):', [round(m.length * 1000, 1) for _, m in moves])


def build(spec, col):
    """spec: name, J, E, path, edge_bone(a,b), edge_region(a,b), dorsal(p, a, b), bones [(name, head, tail, parent)],
    pieces [dict(V, F, UV|None, region|list, bone, mat)], torso (set of bones the breath bone shares), nose (Vector, r),
    faces, floor, anims (callable(arm, spec))"""
    name = spec['name']; J, E = spec['J'], spec['E']
    clear(name)
    body = solid_body(name, J, E, col, voxel=spec.get('voxel', .004), faces=spec.get('faces', 5000), floor=spec.get('floor', 0.0))
    me = body.data
    if spec.get('post'): spec['post'](me)   # e.g. the chameleon's flattened sides
    spec.pop('_sockets', None); seat_pieces(spec, me)
    bm = bmesh.new(); bm.from_mesh(me)
    nb = len(bm.verts)
    info = [None] * nb   # per vertex: None (body) or (region, bone, uv, mat)
    for pc in spec.get('pieces', []):
        V, F = pc['V'], pc['F']; reg = pc['region']
        vs = [bm.verts.new(v) for v in V]
        bm.verts.ensure_lookup_table()
        for f in F:
            try:
                face = bm.faces.new([vs[i] for i in f]); face.material_index = pc.get('mat', 0); face.smooth = True
            except ValueError:
                pass
        for i in range(len(V)):
            info.append(((reg[i] if isinstance(reg, list) else reg), pc['bone'], (pc['UV'][i] if pc.get('UV') else None)))
    for f in bm.faces:
        if f.index < 0 or True: f.smooth = True
    bm.to_mesh(me); bm.free(); me.update()
    verts = me.vertices
    # --- per-vertex: s, u (along and round the body), region, bone weights
    path = [J[k][0] for k in spec['path']]
    cum = [0.0]
    for i in range(1, len(path)): cum.append(cum[-1] + (path[i] - path[i - 1]).length)
    total = cum[-1]
    segs = [(a, b, J[a][0], J[b][0], J[a][1], J[b][1]) for a, b in E]
    body_attr, weights = [], []
    nose_c, nose_r = spec.get('nose', (None, 0))
    for vi, v in enumerate(verts):
        p = v.co.copy()
        best = (1e9, 0, 0)
        for i in range(len(path) - 1):
            d, t = seg_dist(p, path[i], path[i + 1])
            if d < best[0]: best = (d, i, t)
        d, i, t = best
        s_ = (cum[i] + t * (cum[i + 1] - cum[i])) / total
        q = path[i].lerp(path[i + 1], t); tan = (path[i + 1] - path[i]).normalized()
        dv = p - q; dv -= tan * dv.dot(tan)
        dor = spec['dorsal'](q, spec['path'][i], spec['path'][i + 1]); dor -= tan * dor.dot(tan)
        u = 0.0 if dv.length < 1e-6 or dor.length < 1e-6 else dv.normalized().angle(dor.normalized()) / math.pi
        if info[vi] is None:
            fw = {}; regw = {}
            for a, b, pa, pb, ra, rb in segs:
                dd, tt = seg_dist(p, pa, pb); rr = ra + (rb - ra) * tt
                f = (rr / max(dd, 1e-4)) ** 6
                bn = spec['edge_bone'](a, b); fw[bn] = fw.get(bn, 0) + f
                rg = spec['edge_region'](a, b, tt); regw[rg] = regw.get(rg, 0) + f
            reg = max(regw, key=regw.get)
            if reg == REG['body'] and u > .72: reg = REG['belly']
            if nose_c is not None and (p - nose_c).length < nose_r: reg = REG['nose']
            top = sorted(fw.items(), key=lambda x: -x[1])[:3]; sm = sum(w for _, w in top)
            wl = [(bn, w / sm) for bn, w in top if w / sm > .02]
            if wl and wl[0][0] in spec.get('torso', ()):
                k = .45 if reg != REG['belly'] else .6
                wl = [(bn, w * (1 - k)) for bn, w in wl] + [('breath', k)]
            # round each eye the skin moves with the head, as the eye does: weighted partly to the neck, it slid over the
            # eyes whenever the head lifted or turned to look at you. Rigid within 1.6 eye radii, blending out by 3.2.
            for sc, sr, sb in spec.get('_sockets', ()):
                dd = (p - sc).length
                if dd >= sr * 3.2: continue
                t = max(0.0, min(1.0, (dd - sr * 1.6) / (sr * 1.6))); k = 1 - t * t * (3 - 2 * t)
                acc = {}
                for bn, w in wl: acc[bn] = acc.get(bn, 0) + w * (1 - k)
                acc[sb] = acc.get(sb, 0) + k
                wl = [(bn, w) for bn, w in acc.items() if w > .005]
            weights.append(wl)
        else:
            reg = info[vi][0]; weights.append([(info[vi][1], 1.0)])
        body_attr.append((s_, u, float(reg)))
    # --- ambient occlusion from the pet itself and the duvet under it, into the vertex colour
    bvh = BVHTree.FromPolygons([v.co for v in verts], [tuple(pl.vertices) for pl in me.polygons])
    H = hemi_dirs(24); maxd = spec.get('ao_dist', .09); floor = spec.get('floor', 0.0) or 0.0
    ao = []
    for vi, v in enumerate(verts):
        n = v.normal.copy()
        if info[vi] is not None and info[vi][0] == REG['eye']: ao.append(1.0); continue
        tz = n; tx = (Vector((1, 0, 0)) if abs(n.x) < .9 else Vector((0, 1, 0))).cross(tz).normalized(); ty = tz.cross(tx)
        o = v.co + n * .0015; occ = 0
        for h in H:
            d = tx * h.x + ty * h.y + tz * h.z
            if d.z < -1e-4 and (o.z - floor) / -d.z < maxd: occ += 1; continue
            hit = bvh.ray_cast(o, d, maxd)
            if hit[0] is not None: occ += 1 - (hit[3] / maxd) * .5
        ao.append(max(.25, 1 - .9 * occ / len(H)))
    # --- write the attributes, the UVs (along the body x round it, in 8 cm tiles of the coat texture) and the AO
    at = me.attributes.new('_BODY', 'FLOAT_VECTOR', 'POINT')
    at.data.foreach_set('vector', [c for t in body_attr for c in t])
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    for i, a in enumerate(ao): ca.data[i].color = (a, a, a, 1)
    me.color_attributes.active_color = ca
    uvl = me.uv_layers.new(name='UVMap')
    tile = spec.get('tile', .08); circ = spec.get('circ', .2)
    for li, lp in enumerate(me.loops):
        vi = lp.vertex_index
        if info[vi] is not None and info[vi][2] is not None: uvl.data[li].uv = info[vi][2]
        else: uvl.data[li].uv = (body_attr[vi][0] * total / tile, body_attr[vi][1] * circ / tile)
    # --- armature
    ad = bpy.data.armatures.new(name + '_rig'); arm = bpy.data.objects.new(name + '_rig', ad); col.objects.link(arm)
    vl = bpy.context.view_layer
    for o in vl.objects: o.select_set(False)
    vl.objects.active = arm; arm.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for bn, h, t, par in spec['bones']:
        eb = ad.edit_bones.new(bn); eb.head = h; eb.tail = t
        if par: eb.parent = ad.edit_bones[par]; eb.use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')
    for bn in [b[0] for b in spec['bones']]: body.vertex_groups.new(name=bn)
    for vi, wl in enumerate(weights):
        for bn, w in wl: body.vertex_groups[bn].add([vi], w, 'REPLACE')
    body.parent = arm
    mod = body.modifiers.new('rig', 'ARMATURE'); mod.object = arm
    # --- materials (placeholders: the site makes its own from the textures and _BODY)
    for mn in ('pet_coat', 'pet_eye'):
        m = bpy.data.materials.get(mn) or bpy.data.materials.new(mn)
        me.materials.append(m)
    spec.get('anims', lambda a, s: None)(arm, spec)
    print(name, 'verts', len(verts), 'tris', sum(len(p.vertices) - 2 for p in me.polygons), 'path', round(total, 3))
    return body, arm


def qrot(arm, bn, axis, deg):
    M = arm.data.bones[bn].matrix_local.to_3x3()
    return Quaternion((M.inverted() @ axis).normalized(), math.radians(deg))


def clip(arm, cname, keys, fps=30):
    """keys: {bone: [(frame, Quaternion | ('s', scale))]} -> one action, pushed onto its own NLA track (one glTF clip)."""
    arm.animation_data_create()
    act = bpy.data.actions.get(cname)
    if act: bpy.data.actions.remove(act)
    act = bpy.data.actions.new(cname); act.use_fake_user = True
    arm.animation_data.action = act
    for bn, ks in keys.items():
        pb = arm.pose.bones[bn]; pb.rotation_mode = 'QUATERNION'
        for f, v in ks:
            if isinstance(v, tuple) and v[0] == 's':
                pb.scale = (v[1], v[1], v[1]); pb.keyframe_insert('scale', frame=f)
            elif isinstance(v, tuple) and v[0] == 'l':
                pb.location = v[1]; pb.keyframe_insert('location', frame=f)
            else:
                pb.rotation_quaternion = v; pb.keyframe_insert('rotation_quaternion', frame=f)
    for pb in arm.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0); pb.scale = (1, 1, 1); pb.location = (0, 0, 0)
    tr = arm.animation_data.nla_tracks.new(); tr.name = cname
    tr.strips.new(cname, 0, act)
    arm.animation_data.action = None
    return act


# ------------------------------------------------------------------------------------------------ the cat
UP = Vector((0, 0, 1))


def face_pieces(info, ear_h, ear_r, eye_r, ear_up=.62, ear_out=.52, ear_tilt=(.8, .35, .35), eye_fwd=(.78, .42, .2), eye_dir=.35,
                ear_bones=('ear_L', 'ear_R'), droop=None, flap=None, flap_w=.6, flap_t=.22, eye_out=.3):
    """ears, eyes and eyelids on a head (info: fd, side, hc, hr). Returns (pieces, extra bones, eye centres)."""
    fd, side, hc, hr = info['fd'], info['side'], info['hc'], info['hr']
    P_, B_ = [], []
    for sg, eb in ((1, ear_bones[0]), (-1, ear_bones[1])):
        base = hc + UP * hr * ear_up + side * sg * hr * ear_out - fd * hr * .12
        d = (UP * ear_tilt[0] + side * sg * ear_tilt[1] - fd * ear_tilt[2]).normalized()
        if droop: d = droop(sg)
        tip = base + d * ear_h
        if flap:   # a soft flat ear (a dog's drop ear, a hamster's round one): an ellipsoid, thin across flap ('side' or 'fd')
            up = fd if flap == 'side' else side
            V, F, UV = piece_sphere(base + d * ear_h * .5, ear_h * .5, d, up, scale=(flap_t, flap_w, 1))
            P_.append({'V': V, 'F': F, 'region': REG['ear'], 'bone': eb})
        else:
            V, F, inner = piece_cone(base, tip, ear_r, fd)
            P_.append({'V': V, 'F': F, 'region': [REG['inear'] if i else REG['ear'] for i in inner], 'bone': eb})
        B_.append((eb, base, base + d * ear_h * .7, 'head'))
    eyes = []
    for sg, L in ((1, 'L'), (-1, 'R')):
        c = hc + (fd * eye_fwd[0] + side * sg * eye_fwd[1] + UP * eye_fwd[2]) * hr
        ef = (fd + side * sg * eye_dir).normalized()
        V, F, UV = piece_sphere(c, eye_r, ef, UP)
        P_.append({'V': V, 'F': F, 'UV': UV, 'region': REG['eye'], 'bone': 'head', 'mat': 1, 'anchor': c, 'seat': (ef, eye_r, eye_out)})
        for part, bn in (('upper', 'lid_u' + L), ('lower', 'lid_d' + L)):
            V, F, _ = piece_sphere(c, eye_r * 1.14, ef, UP, part=part)
            P_.append({'V': V, 'F': F, 'region': REG['lid'], 'bone': bn, 'anchor': c})
            B_.append((bn, c, c + side * sg * .012, 'head'))
        eyes.append(c)
    return P_, B_, eyes


# cat_spec and the other pets: pets_species.py


# ------------------------------------------------------------------------------------------------ coat textures
# Tileable detail maps, made here (no downloads): the colour map is a grey "how light is this bit of coat" (mean 0.8; the site
# multiplies it into the coat colour), the normal map gives the grain. The UVs run along the body in x, so hairs lie along x.
import numpy as np

TEX_DIR = os.path.join(os.path.dirname(bpy.data.filepath) if bpy.data.filepath else '.', 'pets')


def _blur(a, n, axis):
    """box blur of width n with wrap-around (keeps the tile seamless)"""
    out = np.zeros_like(a)
    for k in range(-(n // 2), n - n // 2): out += np.roll(a, k, axis=axis)
    return out / n


def _norm(a):
    a = a - a.mean(); return a / (a.std() + 1e-9)


def _normal_from(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * .5; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .5
    n = np.stack([-dx * strength, -dy * strength, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * .5 + .5


def fur_maps(size=256, strand=22, seed=1, long=False):
    rng = np.random.default_rng(seed)
    h = np.zeros((size, size))
    for sc, w in ((1, 1.0), (2, .6)):   # fine strands and coarser locks
        n = rng.standard_normal((size, size))
        n = _blur(_blur(n, strand * sc * (2 if long else 1), 1), 1 + sc, 0)
        h += w * _norm(n)
    h = _norm(h)
    tips = _norm(_blur(_blur(rng.standard_normal((size, size)), strand // 2, 1), 1, 0))
    lum = np.clip(.8 + .05 * h + .04 * np.clip(tips - 1.2, 0, None), .6, 1.0)
    return lum, _normal_from(h, .8 if long else .6)


def scale_maps(size=256, cells=11, seed=2, overlap=True):
    """overlapping keeled scales (snake) or small round tubercles (chameleon, overlap=False)"""
    rng = np.random.default_rng(seed)
    pts = []
    for j in range(cells):
        for i in range(cells):
            off = .5 if (j % 2 and overlap) else 0
            pts.append(((i + off + rng.uniform(-.15, .15)) / cells, (j + rng.uniform(-.15, .15)) / cells))
    pts = np.array(pts) * size
    yy, xx = np.mgrid[0:size, 0:size].astype(float)
    d1 = np.full((size, size), 1e9); d2 = np.full((size, size), 1e9); idx = np.zeros((size, size), int)
    for k, (px, py) in enumerate(pts):
        dx = np.abs(xx - px); dx = np.minimum(dx, size - dx); dy = np.abs(yy - py); dy = np.minimum(dy, size - dy)
        if overlap: dx = dx * .8
        d = np.sqrt(dx * dx + dy * dy)
        nearer = d < d1
        d2 = np.where(nearer, d1, np.minimum(d2, d)); idx = np.where(nearer, k, idx); d1 = np.where(nearer, d, d1)
    edge = np.clip((d2 - d1) / (size / cells * .35), 0, 1)   # 0 at the gap between scales, 1 in the middle
    h = np.sqrt(edge)
    shade = rng.uniform(-.05, .05, len(pts))[idx]
    lum = np.clip(.72 + .14 * h + shade, .4, 1.0)
    return lum, _normal_from(h * 3.0, 1.6)


def save_maps(name, lum, nrm):
    os.makedirs(TEX_DIR, exist_ok=True)
    out = []
    for suf, arr in (('col', np.stack([lum, lum, lum, np.ones_like(lum)], -1)), ('nrm', np.concatenate([nrm, np.ones(nrm.shape[:2] + (1,))], -1))):
        nm = 'pet_%s_%s' % (name, suf)
        img = bpy.data.images.get(nm)
        if img: bpy.data.images.remove(img)
        s = arr.shape[0]
        img = bpy.data.images.new(nm, s, s, alpha=False, float_buffer=False)
        if suf == 'nrm': img.colorspace_settings.name = 'Non-Color'
        img.pixels.foreach_set(arr[::-1].astype(np.float32).ravel())
        img.filepath_raw = os.path.join(TEX_DIR, nm + '.png'); img.file_format = 'PNG'; img.save()
        out.append(img)
    return out


def coat_material(mname, col_img, nrm_img, base=(.45, .47, .5)):
    """the material that goes into the GLB: the detail map as base colour, the normal map, the AO in the vertex colour.
    The site swaps in its own colours; base only matters for Blender previews."""
    m = bpy.data.materials.get(mname) or bpy.data.materials.new(mname)
    m.use_nodes = True; nt = m.node_tree
    for n in list(nt.nodes):
        if n.type not in ('BSDF_PRINCIPLED', 'OUTPUT_MATERIAL'): nt.nodes.remove(n)
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = col_img
    tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = nrm_img
    nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = 1.0
    nt.links.new(ti.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    bsdf.inputs['Roughness'].default_value = .85
    return m


def export(body, arm, path, extra=()):
    """exports only the pet: run with the Pets scene as the context scene (the main scene has the room selected)"""
    sc = pets_scene(); vl = sc.view_layers[0]
    for o in vl.objects: o.select_set(False)
    for o in (body, arm) + tuple(extra): o.select_set(True)
    vl.objects.active = arm
    KW = dict(filepath=path, export_format='GLB', use_selection=True, export_apply=False, export_yup=True,
              export_texcoords=True, export_normals=True, export_tangents=False, export_materials='EXPORT',
              export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_attributes=True,
              export_skins=True, export_def_bones=False, export_animations=True, export_animation_mode='NLA_TRACKS',
              export_force_sampling=True, export_frame_step=1, export_optimize_animation_size=True, export_anim_single_armature=True,
              export_morph=False, export_lights=False, export_cameras=False, export_extras=False, export_image_format='AUTO',
              export_reset_pose_bones=True, export_rest_position_armature=True)
    props = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    wins = bpy.context.window_manager.windows
    if wins:
        with bpy.context.temp_override(window=wins[0], scene=sc, view_layer=vl):
            bpy.ops.export_scene.gltf(**{k: v for k, v in KW.items() if k in props})
    else:
        bpy.ops.export_scene.gltf(**{k: v for k, v in KW.items() if k in props})
    return os.path.getsize(path)


# ------------------------------------------------------------------------------------------------ the list (pets_run.py)
SPECS = {}   # filled in by pets_species.py
TEXTURES = {'fur': lambda: fur_maps(256, 22, 1), 'longfur': lambda: fur_maps(256, 30, 3, long=True),
            'scales': lambda: scale_maps(256, 11, 2, True), 'skin': lambda: scale_maps(256, 22, 4, False)}
ALL = list(SPECS)
