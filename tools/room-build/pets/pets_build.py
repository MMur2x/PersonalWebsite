# Pets on the bed: builds each pet in the "Pets" scene of art-source/mayne-room.blend, rigs it, animates it and exports one
# GLB per species and age. Run inside Blender (MCP or the Python console):
#   exec(open(r'<repo>/tools/room-build/pets/pets_build.py', encoding='utf-8').read()); build('cat_adult')
#   build_all(out_dir)  ->  <out_dir>/<name>_raw.glb, then `node pets_compress.mjs` makes assets/models/pets/*.glb
#
# How a pet is made (the shapes and proportions are in pets_species.py and docs/research/pets.md):
# - a skeleton graph of joints (position, radius) in the resting pose: it places the bones, and says which bone moves each point;
# - the shape itself, sculpted in parts from signed distance fields (pets_sculpt.py): the body with the head, each leg, the ears.
#   Tails and the whole snake are lofted along their path. Parts that only touch (a chin on the paws) are separate meshes, so
#   lifting the head does not stretch them; eyes, eyelids, whiskers and crests are small pieces joined on;
# - an armature from the same graph (one bone per edge), named for what it moves (spine_*, head, ear_L, tail_*, lid_*);
# - per-vertex attributes the site's shader reads. _BODY = (s, u, region): s runs 0 (nose) to 1 (tail tip), u is how far round from
#   the back (0) to the belly (1). _MARK = (shade, pale, ink): where the coat is darker (ear tips, the back), lighter (belly,
#   muzzle) and black (lips, eye rims, between the toes). _FLOW: which way the hair lies there. The colours, patterns, hair and
#   scales are all drawn from these at runtime, so one mesh serves every colour and the files carry no textures;
# - ambient occlusion baked into the vertex colour, so the creases are shaded at no runtime cost;
# - animations: breathe (loop), ear (twitch), tail (tip flick), lift (head up, the start of waking). Eyelids and where the head
#   looks are set by the site at runtime.
# Units: metres, Blender Z up; the pet's origin is the middle of where it lies on the duvet (z 0 = the duvet's surface).
import bpy, bmesh, math, os
from mathutils import Vector, Matrix, Euler

import numpy as np

UP = Vector((0, 0, 1))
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


# ------------------------------------------------------------------------------------------------ rig, attributes, AO
from mathutils import Quaternion
from mathutils.bvhtree import BVHTree


def hemi_dirs(n=24):
    out = []
    for i in range(n):   # cosine-weighted golden spiral over the hemisphere (z up)
        r = math.sqrt((i + .5) / n); ph = i * 2.39996323
        out.append(Vector((r * math.cos(ph), r * math.sin(ph), math.sqrt(max(0, 1 - r * r)))))
    return out


def seat_pieces(spec, V, F):
    """Eyes on the real skin: the eye positions are worked out from the head's size, not from its finished surface. Each
    piece with a 'seat' (outward direction, radius, how much shows) is moved along its direction until its front sticks out
    of the finished surface by that fraction of its diameter (eye_out .3: the eyeball's front 60% of a radius stands out of
    the face, an opening nearly the eye's full width, as a cat's or dog's cornea does between its lids); its lids, and any bone whose head is at the same centre (lids, a chameleon's turret), move with it."""
    pcs = [pc for pc in spec.get('pieces', []) if pc.get('seat')]
    if not pcs: return
    bvh = BVHTree.FromPolygons(V, F)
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


def loft(pts, seg=12, up=UP, per=3, tip=True):
    """a tube along pts [(point, half width, half height)], smoothed (Catmull-Rom, `per` rings a span). Returns (V, F, rings):
    rings[k] = (how far along 0..1, u of the vertex round the tube, 0 at the top)"""
    R = []; n = len(pts)
    for i in range(n - 1):
        q = [pts[max(0, i - 1)], pts[i], pts[i + 1], pts[min(n - 1, i + 2)]]
        for j in range(per):
            t = j / per; w = (-.5 * t + t * t - .5 * t ** 3, 1 - 2.5 * t * t + 1.5 * t ** 3, .5 * t + 2 * t * t - 1.5 * t ** 3, -.5 * t * t + .5 * t ** 3)
            p = Vector((0, 0, 0))
            for k in range(4): p += Vector(q[k][0]) * w[k]
            R.append((p, max(1e-4, sum(q[k][1] * w[k] for k in range(4))), max(1e-4, sum(q[k][2] * w[k] for k in range(4)))))
    R.append((Vector(pts[-1][0]), pts[-1][1], pts[-1][2])); L = [0.0]
    for a, b in zip(R, R[1:]): L.append(L[-1] + (b[0] - a[0]).length)
    V, F, at = [], [], []
    for i, (p, rw, rh) in enumerate(R):
        t = (R[min(i + 1, len(R) - 1)][0] - R[max(i - 1, 0)][0]).normalized(); u0 = up(i / (len(R) - 1)) if callable(up) else up
        sd = t.cross(u0).normalized(); u2 = sd.cross(t).normalized()
        for k in range(seg): a = 2 * math.pi * k / seg; V.append(p + u2 * math.cos(a) * rh + sd * math.sin(a) * rw); at.append((L[i] / L[-1], abs(((k / seg + .5) % 1) - .5) * 2))
    for i in range(len(R) - 1):
        for k in range(seg): a, b = i * seg + k, i * seg + (k + 1) % seg; F += [(a, b, b + seg), (a, b + seg, a + seg)]
    for e, i in ((0, 0), (1, len(R) - 1)):   # the ends: a point a little beyond the last ring
        d = (R[1][0] - R[0][0]) if e == 0 else (R[-1][0] - R[-2][0]); o = R[i][0] + d.normalized() * (-1 if e == 0 else 1) * R[i][1] * .6; V.append(o); at.append((float(e), .5)); c = len(V) - 1
        for k in range(seg): a, b = i * seg + k, i * seg + (k + 1) % seg; F.append((b, a, c) if e == 0 else (a, b, c))
    return V, F, at


def build(spec, col):
    """spec: name, J, E, path, edge_bone(a, b), edge_region(a, b, t), edge_flow(a, b), dorsal(p, a, b), bones [(name, head, tail, parent)],
    parts [dict(V, F, N|None, edges: the graph edges it belongs to|None, s0/leg|at: its own s and u, W: its own weights, reg)]: the first is
    the body (the eyes sit on it), pieces [dict(V, F, UV|None, region|list, bone, mat)], marks(P, N, part, reg) -> (n, 3),
    torso (bones the breath bone shares), nose (Vector, r), floor, anims (callable(arm, spec))"""
    name = spec['name']; J, E = spec['J'], spec['E']; clear(name)
    parts = spec['parts']; V, F, N, own, mats, info = [], [], [], [], [], []   # info per vertex: None (a part) or (region, bone, uv)
    for pi, pt in enumerate(parts):
        o = len(V); V += [Vector(v) for v in pt['V']]; F += [tuple(i + o for i in f) for f in pt['F']]; mats += [0] * len(pt['F'])
        N += list(pt['N']) if pt.get('N') else [None] * len(pt['V']); own += [(pi, k) for k in range(len(pt['V']))]; info += [None] * len(pt['V'])
    spec.pop('_sockets', None); seat_pieces(spec, parts[0]['V'], parts[0]['F'])
    for pc in spec.get('pieces', []):
        o = len(V); reg = pc['region']; V += [Vector(v) for v in pc['V']]; F += [tuple(i + o for i in f) for f in pc['F']]; mats += [pc.get('mat', 0)] * len(pc['F'])
        N += [None] * len(pc['V']); own += [(-1, pc)] * len(pc['V'])
        info += [((reg[i] if isinstance(reg, list) else reg), pc['bone'], (pc['UV'][i] if pc.get('UV') else None), (pc['ink'][i] if pc.get('ink') else 0)) for i in range(len(pc['V']))]
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in V], [], F); me.polygons.foreach_set('material_index', mats); me.polygons.foreach_set('use_smooth', [True] * len(F)); me.update()
    body = bpy.data.objects.new(name, me); col.objects.link(body); verts = me.vertices
    N = [(n if n is not None and n.length > .5 else verts[i].normal.copy()) for i, n in enumerate(N)]
    # --- per vertex: s, u (along and round the body), region, bone weights, the way the hair lies
    path = [J[k][0] for k in spec['path']]; cum = [0.0]
    for i in range(1, len(path)): cum.append(cum[-1] + (path[i] - path[i - 1]).length)
    total = cum[-1]; body_attr, weights, flow = [], [], []; nose_c, nose_r = spec.get('nose', (None, 0))
    for vi, p in enumerate(V):
        if info[vi] is not None:
            body_attr.append((.1, .5, float(info[vi][0]))); weights.append([(info[vi][1], 1.0)]); flow.append(Vector((0, 0, -1))); continue
        pi, k = own[vi]; pt = parts[pi]; segs = [(a, b, J[a][0], J[b][0], J[a][1], J[b][1]) for a, b in (pt.get('edges') or E)]
        fw, regw, fl = {}, {}, Vector((0, 0, 0))
        for a, b, pa, pb, ra, rb in segs:
            dd, tt = seg_dist(p, pa, pb); f = ((ra + (rb - ra) * tt) / max(dd, 1e-4)) ** 6
            bn = spec['edge_bone'](a, b); fw[bn] = fw.get(bn, 0) + f; rg = spec['edge_region'](a, b, tt); regw[rg] = regw.get(rg, 0) + f
            fl += (pb - pa).normalized() * f * spec['edge_flow'](a, b)
        reg = pt['reg'] if 'reg' in pt else max(regw, key=regw.get)
        if pt.get('at'): s_, u = pt['at'][k]; s_ = pt['s0'] + (pt['s1'] - pt['s0']) * s_
        elif pt.get('leg'):   # down the leg: s carries on from where it leaves the body
            best = (1e9, 0); run = 0
            for a, b in zip(pt['leg'], pt['leg'][1:]):
                dd, tt = seg_dist(p, J[a][0], J[b][0]); ln = (J[b][0] - J[a][0]).length
                if dd < best[0]: best = (dd, run + tt * ln)
                run += ln
            s_ = pt['s0'] + best[1] / total; u = .35
        else:
            best = (1e9, 0, 0)
            for i in pt.get('span') or range(len(path) - 1):
                d, t = seg_dist(p, path[i], path[i + 1])
                if d < best[0]: best = (d, i, t)
            d, i, t = best; s_ = (cum[i] + t * (cum[i + 1] - cum[i])) / total; q = path[i].lerp(path[i + 1], t); tan = (path[i + 1] - path[i]).normalized()
            dv = p - q; dv -= tan * dv.dot(tan); dor = spec['dorsal'](q, spec['path'][i], spec['path'][i + 1]); dor -= tan * dor.dot(tan)
            u = 0.0 if dv.length < 1e-6 or dor.length < 1e-6 else dv.normalized().angle(dor.normalized()) / math.pi
        if reg == REG['body'] and u > .72 and not pt.get('at'): reg = REG['belly']
        if pt.get('W'): wl = list(pt['W'][k])
        else:
            top = sorted(fw.items(), key=lambda x: -x[1])[:3]; sm = sum(w for _, w in top); wl = [(bn, w / sm) for bn, w in top if w / sm > .02]
            if wl[0][0] in spec.get('torso', ()):
                kb = .45 if reg != REG['belly'] else .6; wl = [(bn, w * (1 - kb)) for bn, w in wl] + [('breath', kb)]
        # round each eye the skin moves with the head, as the eye does: weighted partly to the neck, it slid over the
        # eyes whenever the head lifted or turned to look at you. Rigid within 1.6 eye radii, blending out by 3.2.
        for sc, sr, sb in spec.get('_sockets', ()):
            dd = (p - sc).length
            if dd >= sr * 3.2 or pt.get('W'): continue
            t = max(0.0, min(1.0, (dd - sr * 1.6) / (sr * 1.6))); kk = 1 - t * t * (3 - 2 * t); acc = {}
            for bn, w in wl: acc[bn] = acc.get(bn, 0) + w * (1 - kk)
            acc[sb] = acc.get(sb, 0) + kk; wl = [(bn, w) for bn, w in acc.items() if w > .005]
        weights.append(wl); body_attr.append((s_, u, float(reg)))
        n = N[vi]; fl = (fl.normalized() if fl.length > 1e-9 else Vector((0, 0, -1))) + Vector((0, 0, -.3)); fl -= n * fl.dot(n); flow.append(fl.normalized() if fl.length > 1e-6 else Vector((0, 0, -1)))
    # --- the markings
    mark = np.zeros((len(V), 3), np.float32); PV, NV = np.array([tuple(v) for v in V], np.float32), np.array([tuple(n) for n in N], np.float32); off = 0
    for pi, pt in enumerate(parts):
        n = len(pt['V']); ix = slice(off, off + n); off += n
        if spec.get('marks'): mark[ix] = spec['marks'](PV[ix], NV[ix], pt.get('name', ''), np.array([b[2] for b in body_attr[ix]]), np.array([b[:2] for b in body_attr[ix]]))
    for vi in range(len(V)):
        if info[vi] is not None: mark[vi] = (0, 0, info[vi][3])
    paint = np.zeros((len(V), 2), np.float32); off = 0   # the tabby's painted face lines, and how long the hair is
    LONG = {'body': .62, 'belly': .62, 'head': .24, 'muzzle': .10, 'ear': .22, 'inear': .05, 'leg': .34, 'paw': .12, 'tail': .75}; LONG = {REG[k]: v for k, v in LONG.items()}
    for pt in parts:
        n = len(pt['V']); ix = slice(off, off + n); off += n; paint[ix, 1] = [LONG.get(int(b[2]), 0) for b in body_attr[ix]]
        if spec.get('tabby'): paint[ix, 0] = spec['tabby'](PV[ix], pt.get('name', ''))
        if pt.get('inside'): paint[ix, 0] = pt['inside']; paint[ix, 1] *= 1 - .7 * paint[ix, 0]   # (on an ear, green is its bare inside)
        if spec.get('hair'): paint[ix, 1] = spec['hair'](PV[ix], paint[ix, 1], pt.get('name', ''))
    # --- ambient occlusion from the pet itself and the duvet under it, into the vertex colour
    bvh = BVHTree.FromPolygons(V, F); H = hemi_dirs(32); maxd = spec.get('ao_dist', .09); floor = spec.get('floor', 0.0) or 0.0; ao = []
    for vi, p in enumerate(V):
        if info[vi] is not None and info[vi][0] in (REG['eye'], REG['whisker']): ao.append(1.0); continue
        tz = N[vi]; tx = (Vector((1, 0, 0)) if abs(tz.x) < .9 else Vector((0, 1, 0))).cross(tz).normalized(); ty = tz.cross(tx); o = p + tz * .0015; occ = 0
        for h in H:
            d = tx * h.x + ty * h.y + tz * h.z
            if d.z < -1e-4 and (o.z - floor) / -d.z < maxd: occ += 1; continue
            hit = bvh.ray_cast(o, d, maxd)
            if hit[0] is not None: occ += 1 - (hit[3] / maxd) * .5
        ao.append(max(.7 if info[vi] is not None and info[vi][0] == REG['lid'] else .12, 1 - .95 * occ / len(H)))
    # --- write the attributes (the vectors for the shader in glTF's axes: y up), the UVs (only the eyes use them) and the AO
    def attr(nm, rows): at = me.attributes.new(nm, 'FLOAT_VECTOR', 'POINT'); at.data.foreach_set('vector', [float(c) for t in rows for c in t])
    attr('_BODY', body_attr); attr('_MARK', mark.tolist()); attr('_FLOW', [(f.x, f.z, -f.y) for f in flow])
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    for i, a in enumerate(ao): nz = max(0.0, min(1.0, .5 + (nose_r - (V[i] - nose_c).length) / (nose_r * .3))) if nose_c is not None and info[i] is None and own[i][0] == 0 else 0.0; ca.data[i].color = (a, float(paint[i][0]), float(paint[i][1]) * (1 - nz), nz)   # red: the creases' shade; green: the tabby's face; blue: hair length; alpha: the nose
    me.color_attributes.active_color = ca; uvl = me.uv_layers.new(name='UVMap')
    for li, lp in enumerate(me.loops):
        iv = info[lp.vertex_index]; uvl.data[li].uv = iv[2] if iv is not None and iv[2] is not None else (0, 0)
    me.normals_split_custom_set_from_vertices([tuple(n) for n in N])
    # --- armature
    ad = bpy.data.armatures.new(name + '_rig'); arm = bpy.data.objects.new(name + '_rig', ad); col.objects.link(arm)
    vl = bpy.context.view_layer; vl.update()   # the sculpting made and removed objects: without this the layer still lists them, as None
    for o in vl.objects:
        if o: o.select_set(False)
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
    for mn in ('pet_coat', 'pet_eye'):   # placeholders: the site makes its own materials
        me.materials.append(bpy.data.materials.get(mn) or bpy.data.materials.new(mn))
    spec.get('anims', lambda a, s: None)(arm, spec)
    size = [max(v[i] for v in V) - min(v[i] for v in V) for i in range(3)]
    print('SHAPE', name, 'verts', len(V), 'tris', len(F), 'path', round(total, 3), 'size', [round(x, 3) for x in size])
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


# ------------------------------------------------------------------------------------------------ eyes


def face_pieces(c, ax, hs, eye_r, at, turn, out=.3, lid=1.14):
    """the eyes and their lids on a head (centre c, axes ax = (forward, side, up), size hs). at: the eye in head units; turn: how far
    it faces outwards. The lids' edges carry ink: shut, they meet in a dark curved line. Returns (pieces, bones)"""
    fd, side, up = ax; P_, B_ = [], []
    for sg, L in ((1, 'L'), (-1, 'R')):
        e = c + (fd * at[0] + side * sg * at[1] + up * at[2]) * hs; ef = (fd + side * sg * turn + up * .08).normalized()
        V, F, UV = piece_sphere(e, eye_r, ef, UP, seg=18, rings=12); P_.append({'V': V, 'F': F, 'UV': UV, 'region': REG['eye'], 'bone': 'head', 'mat': 1, 'anchor': e, 'seat': (ef, eye_r, out)})
        for part, bn in (('upper', 'lid_u' + L), ('lower', 'lid_d' + L)):
            V, F, _ = piece_sphere(e, eye_r * lid, ef, UP, seg=18, rings=12, part=part); use = sorted({i for f in F for i in f}); ix = {k: n for n, k in enumerate(use)}; V = [V[k] for k in use]; F = [tuple(ix[i] for i in f) for f in F]
            cnt = {}
            for f in F:
                for a, b in zip(f, f[1:] + f[:1]): cnt[frozenset((a, b))] = cnt.get(frozenset((a, b)), 0) + 1
            rim = {i for k, n in cnt.items() if n == 1 for i in k if (V[i] - e).dot(ef) > 0}
            P_.append({'V': V, 'F': F, 'region': REG['lid'], 'bone': bn, 'anchor': e, 'ink': [1.0 if i in rim else 0.0 for i in range(len(V))]})
            B_.append((bn, e, e + side * sg * .012, 'head'))
    return P_, B_


# the pets themselves: pets_species.py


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
ALL = list(SPECS)
