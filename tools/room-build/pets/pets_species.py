# The pets: their shapes, poses and proportions. Run after pets_build.py and pets_sculpt.py, in their globals (pets_run.py does it).
# The numbers and the reference pictures behind them: docs/research/pets.md, "Target proportions".
#
# Every pet lies with its face along +X (the site turns it so the face points at you). In the picker and from the foot of the bed you
# stand about 50 degrees round to its right (-Y), so the curl opens that way: face, both front paws, a hind foot and the tail all show.
X = Vector((1, 0, 0))


def frame(pitch=0.0, yaw=0.0):
    """a head's axes: forward (turned by yaw, tipped down by pitch, degrees), its side, up"""
    p, y = math.radians(pitch), math.radians(yaw); f = Vector((math.cos(y) * math.cos(p), math.sin(y) * math.cos(p), -math.sin(p))); s = f.cross(UP).normalized(); return f, s, s.cross(f).normalized()


def unit(c, ax, hs):
    """head units to metres: (forward, side, up) in head sizes"""
    return lambda x, y, z: c + (ax[0] * x + ax[1] * y + ax[2] * z) * hs


def paw(S, c, d, r, toes=True):
    """a paw at c pointing along d: an oval with four toes, the gaps between them left sharp"""
    d = Vector((d[0], d[1], 0)).normalized(); s = d.cross(UP); c = Vector(c)
    S.ell(c, (r * 1.25, r * .98, r * .74), (d, s, UP), k=r * .5)
    if toes:
        for y, x in ((-.68, .62), (-.24, .98), (.24, .98), (.68, .62)): S.ell(c + d * r * x + s * r * y - UP * r * .12, (r * .5, r * .27, r * .46), ((d + s * y * .35).normalized(), (s - d * y * .35).normalized(), UP), k=r * .07)
    return [[c + d * r * .62 + s * r * y + UP * r * .5, c + d * r * 1.15 + s * r * y * 1.1 + UP * r * .22, c + d * r * 1.42 + s * r * y * 1.15 - UP * r * .25] for y in (-.46, 0, .46)]


def leg_part(name, J, keys, r_toe, s0, voxel, faces, box, top=None, long=0.0, k=.012):
    """a leg of its own: joints keys[0] .. keys[-1] (the paw), returned as a part, with its toe lines"""
    S = Sculpt(box[0], box[1], voxel); P_ = [J[x] for x in keys]; S.chain(P_[:-1], k=k); S.cone(P_[-2][0], P_[-1][0], P_[-2][1], P_[-1][1] * .8, k=k)
    if top: S.ell(*top[:2], top[2], k=.02)
    if long:   # feathering: a fringe along the back of the leg
        for a, b in zip(P_[:-2], P_[1:-1]): S.flap([(a[0] - UP * a[1] * .5, a[1] + long, .006, (0, 1, .2)), (b[0] - UP * b[1] * .4, b[1] + long * .6, .004, (0, 1, .2))], k=.012)
    L = paw(S, P_[-1][0], P_[-1][0] - P_[-2][0], r_toe); S.floor()
    c, r = np.array(P_[-1][0]), r_toe * 2.4; V, F, N = S.mesh(faces, lambda P: (np.linalg.norm(P - c, axis=1) < r) * .8)
    return {'name': name, 'V': V, 'F': F, 'N': N, 'leg': list(keys), 's0': s0, 'edges': list(zip(keys, keys[1:]))}, L


def hind(S, J, keys, r_toe, k):
    """a hind leg that lies against the body: sculpted into it, thigh, hock and foot, with the toe lines returned"""
    P_ = [J[x] for x in keys]; S.cone(P_[0][0], P_[1][0], P_[0][1], P_[1][1], k=k * 1.6); S.cone(P_[1][0], P_[2][0], P_[1][1], P_[2][1], k=k); S.cone(P_[2][0], P_[3][0], P_[2][1], P_[3][1] * .8, k=k * .6)
    return paw(S, P_[3][0], P_[3][0] - P_[2][0], r_toe)


def ear_part(name, bone, pts, voxel, faces, hollow=None, k=.0):
    """an ear: a soft sheet along pts. hollow: (centre, radii, axes) scooped out of its front; the scoop is the inside of the ear"""
    A = np.array([tuple(p[0]) for p in pts]); w = max(p[1] for p in pts) + .006; S = Sculpt(A.min(0) - w, A.max(0) + w, voxel); S.flap(pts, k=.004)
    if hollow: S.ell(*hollow, k=voxel * 1.5, cut=True)
    V, F, N = S.mesh(faces)
    inside = [0.0] * len(V)
    if hollow:   # on the scooped surface, fading out over its edge
        c, r, axs = hollow; inside = [max(0.0, min(1.0, (1.75 - sum(((v - c).dot(x) / q) ** 2 for x, q in zip(axs, r))) / .6)) for v in V]
    return {'name': name, 'V': V, 'F': F, 'N': N, 'W': [[(bone, 1.0)]] * len(V), 'reg': REG['ear'], 'inside': inside, 'edges': [('head', 'muzzle')]}


def curl_spec(name, J, E, hd, parts, tail_keys, eyes, marks, nose, whisk=None, extra_anims=None, ear_lift=-18, **kw):
    """the rig, regions and clips shared by every furry pet: joints sp0 (rump) .. sp7 (withers), head, muzzle, nose, t0 .. (tail), and
    legs named fl* fr* hl* hr*. hd: the head's (centre, axes, size)."""
    c, ax, hs = hd; fd, side, hup = ax; spine = ['sp%d' % i for i in range(8)]; tail = tail_keys
    bones = [('root', Vector((0, 0, 0)), Vector((0, 0, .05)), None)]
    for i in range(7): bones.append(('spine%d' % i, J[spine[i]][0], J[spine[i + 1]][0], 'root' if i == 0 else 'spine%d' % (i - 1)))
    bones += [('neck', J['sp7'][0], J['head'][0], 'spine6'), ('head', J['head'][0], J['nose'][0], 'neck'), ('breath', J['belly'][0], J['belly'][0] + Vector((0, 0, .03)), 'spine3'), ('tail0', J['sp0'][0], J['t0'][0], 'spine0')]
    for i in range(1, len(tail)): bones.append(('tail%d' % i, J[tail[i - 1]][0], J[tail[i]][0], 'tail%d' % (i - 1)))
    for L, b, t in eyes['ears']: bones.append(('ear_' + L, b, t, 'head'))
    pcs, pb = face_pieces(c, ax, hs, eyes['r'], eyes['at'], eyes['turn'], eyes.get('out', .3)); bones += pb
    if whisk:   # whiskers from the pads (and a few over the eyes): thin ribbons, on their own bones
        for sg, L in ((1, 'L'), (-1, 'R')):
            V, F = [], []; u = unit(c, ax, hs)
            for a, b, sag in whisk['lines']:
                v, f = strip(u(a[0], a[1] * sg, a[2]), u(b[0], b[1] * sg, b[2]), whisk['w'], 4, sag * hs); o = len(V); V += v; F += [tuple(i + o for i in q) for q in f]
            pcs.append({'V': V, 'F': F, 'region': REG['whisker'], 'bone': 'whisk_' + L}); base = u(whisk['lines'][0][0][0], whisk['lines'][0][0][1] * sg, whisk['lines'][0][0][2]); bones.append(('whisk_' + L, base, base + side * sg * .01, 'head'))
    HEAD = {'head', 'cheekL', 'cheekR', 'muzzle', 'nose'}; isT = lambda k: k[0] == 't' and k[1:].isdigit()

    def edge_bone(a, b):
        if a.startswith('sp') and b.startswith('sp'): return 'spine%d' % min(int(a[2:]), int(b[2:]))
        if (a, b) == ('sp7', 'head'): return 'neck'
        if a in HEAD and b in HEAD: return 'head'
        if (a, b) == ('sp0', 't0'): return 'tail0'
        if isT(a) and isT(b): return 'tail%d' % int(b[1:])
        if a[0] == 'f' or b[0] == 'f': return 'spine5'
        if (a, b) == ('sp3', 'belly'): return 'spine3'
        return 'spine0'

    def edge_region(a, b, t):
        if a in HEAD and b in HEAD: return REG['muzzle'] if ('muzzle' in (a, b) and t > .5) or 'nose' in (a, b) else REG['head']
        if (a, b) == ('sp7', 'head'): return REG['head'] if t > .7 else REG['body']
        if isT(a) or isT(b): return REG['tail']
        if b.endswith('p') and a[0] in 'fh' and len(a) == 3: return REG['paw'] if t > .55 else REG['leg']
        if len(a) == 3 and a[:2] in ('fl', 'fr', 'hl', 'hr'): return REG['leg']
        return REG['belly'] if b == 'belly' else REG['body']

    def edge_flow(a, b):   # the hair runs from the nose to the tail and down the legs
        return -1 if (a.startswith('sp') and b.startswith('sp')) or (a, b) == ('sp7', 'head') or (a in HEAD and b in ('muzzle', 'nose')) else (0 if 'cheek' in b or b == 'belly' else 1)

    def dorsal(q, a, b): return UP.copy()

    def anims(arm, sp):
        clip(arm, 'breathe', {'breath': [(0, ('s', 1.0)), (38, ('s', 1.06)), (96, ('s', 1.0))]}); k = {}
        clip(arm, 'ear', {'ear_L': [(f, qrot(arm, 'ear_L', fd, a * ear_lift / 18)) for f, a in ((0, 0), (3, 18), (6, 3), (9, 13), (16, 0))]}); n = len(tail)
        for j, a in ((n - 3, 6), (n - 2, 10), (n - 1, 15)):
            if j >= 1: bn = 'tail%d' % j; k[bn] = [(0, qrot(arm, bn, UP, 0)), (7, qrot(arm, bn, UP, -a)), (13, qrot(arm, bn, UP, a * .3)), (22, qrot(arm, bn, UP, 0))]
        clip(arm, 'tail', k)
        clip(arm, 'lift', {'neck': [(0, qrot(arm, 'neck', side, 0)), (14, qrot(arm, 'neck', side, kw.get('lift', 16)))], 'head': [(0, qrot(arm, 'head', side, 0)), (14, qrot(arm, 'head', side, 4))]}); ek = {}
        for L in 'LR':
            ek['lid_u' + L] = [(0, qrot(arm, 'lid_u' + L, side, 0)), (10, qrot(arm, 'lid_u' + L, side, eyes.get('open', 58)))]; ek['lid_d' + L] = [(0, qrot(arm, 'lid_d' + L, side, 0)), (10, qrot(arm, 'lid_d' + L, side, -36))]
        clip(arm, 'eyes', ek)
        if extra_anims: extra_anims(arm, sp)
    return {'name': name, 'J': J, 'E': E, 'path': ['nose', 'muzzle', 'head'] + spine[::-1] + tail, 'edge_bone': edge_bone, 'edge_region': edge_region, 'edge_flow': edge_flow, 'dorsal': dorsal, 'bones': bones, 'pieces': pcs,
            'parts': parts, 'marks': marks, 'torso': {'spine1', 'spine2', 'spine3', 'spine4', 'spine5'}, 'nose': nose, 'anims': anims, 'ao_dist': kw.get('ao_dist', .09)}


def s_at(J, path, key):
    """how far along the path (0 nose .. 1 tail tip) a joint is"""
    L = [(J[a][0] - J[b][0]).length for a, b in zip(path, path[1:])]; return sum(L[:path.index(key)]) / sum(L)


def graph(J, tail, legs):
    E = [('sp%d' % i, 'sp%d' % (i + 1)) for i in range(7)] + [('sp7', 'head'), ('head', 'cheekL'), ('head', 'cheekR'), ('head', 'muzzle'), ('muzzle', 'nose'), ('sp3', 'belly')]; B = list(E); E += [('sp0', tail[0])] + list(zip(tail, tail[1:]))
    for l in legs: E += list(zip(l, l[1:]))
    return E, B, ['nose', 'muzzle', 'head'] + ['sp%d' % i for i in range(7, -1, -1)] + tail


def tail_part(J, tail, path, plume=0.0, seg=12, root=None):
    """the tail, lofted: thick at the base and tapering all the way; plume: long hair hanging from it"""
    pts = [(root or J['sp0'][0], J[tail[0]][1] * 1.15, J[tail[0]][1] * 1.15)] + [(J[t][0], J[t][1], J[t][1]) for t in tail]; n = len(pts)
    if plume: pts = [(p + UP * 0, a + plume * math.sin(math.pi * min(1, (i + .6) / n)) ** .8, b * 1.1) for i, (p, a, b) in enumerate(pts)]
    V, F, at = loft(pts, seg, per=4)
    if plume:   # a ragged edge: locks of hair
        rng = np.random.default_rng(3)
        for i, (v, a) in enumerate(zip(V, at)):
            if .3 < a[1] < .7 and i % seg in (seg // 4, seg - seg // 4): V[i] = v + (v - Vector((v.x, v.y, 0)) * 1) * 0 + Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), 0)) * plume * .28
    V = [Vector((v.x, v.y, max(v.z, .0005))) for v in V]
    return {'name': 'tail', 'V': V, 'F': F, 'at': at, 's0': s_at(J, path, 'sp0'), 's1': 1.0, 'edges': [('sp0', tail[0])] + list(zip(tail, tail[1:])), 'reg': REG['tail']}


# ================================================================================================ the dog
def dog_spec(puppy=False, long=False):
    """Asleep in a loose C, like the reference photos: the chin on crossed front paws, a hind foot tucked up near the muzzle, the tail
    round the front. Adult: a Labrador's head (muzzle as long as the skull, a clear stop). Puppy: a bigger head for its body, the muzzle
    .6 as long, big paws. Long coat: a ruff, feathered ears and legs, a plumed tail."""
    g = .64 if puppy else .92; hs = .050 if puppy else .055; mz = .52 if puppy else 1.0; B = lambda x, y, z: Vector((x, y, z)) * g; J = {}; pw = 1.25 if puppy else 1.0
    fat = 1.27 if puppy else 1.06; fl = .010 * g / .92 if long else 0.0
    for i, (x, y, z, r) in enumerate([(-.150, -.120, .082, .070), (-.190, -.070, .098, .080), (-.200, -.010, .102, .076), (-.172, .045, .104, .076), (-.118, .082, .110, .083), (-.055, .092, .114, .088), (.010, .070, .118, .080), (.068, .035, .128, .062)]): J['sp%d' % i] = (B(x, y, z), r * g * fat)
    ax = frame(7); hc = Vector((.128 * g + hs * .95, 0, (.135 if not puppy else .142) * g)); u = unit(hc, ax, hs); tipx = .78 + 1.72 * mz
    J['head'] = (hc, hs); J['cheekL'] = (u(.1, .5, -.25), hs * .6); J['cheekR'] = (u(.1, -.5, -.25), hs * .6); J['muzzle'] = (u(.8 + .8 * mz, 0, -.3), hs * .42); J['nose'] = (u(tipx - .1, 0, -.1), hs * .2); J['belly'] = (B(-.07, 0, .055), .06 * g)
    tail = ['t%d' % i for i in range(7)]
    for t, (x, y, z, r) in zip(tail, [(-.190, -.175, .050, .030), (-.170, -.222, .030, .0260), (-.105, -.246, .024, .020), (-.030, -.246, .020, .0165), (.045, -.232, .016, .0128), (.110, -.204, .013, .009), (.158, -.168, .010, .0045)]): J[t] = (B(x, y, z), r * g)
    legs = {'fl': [(.045, .100, .085, .040), (.030, .110, .036, .026), (.215, .030, .022, .0165), (.292, -.036, .019, .019)],     # the left one underneath, its paw out to the right
            'fr': [(.060, -.030, .085, .040), (.035, -.062, .036, .026), (.200, -.046, .040, .0165), (.285, .022, .050, .019)],    # the right one over it
            'hl': [(-.120, -.125, .080, .058), (.010, -.128, .066, .034), (-.062, -.180, .024, .0195), (.100, -.140, .020, .0195)]}
    K = {l: [l + x for x in 'aebp'] for l in legs}
    for l, pts in legs.items():
        for k, (x, y, z, r) in zip(K[l], pts): J[k] = (B(x, y, z), r * g * (pw if k[-1] in 'bp' else 1))
    E, bodyE, path = graph(J, tail, K.values()); lo, hi = B(-.33, -.24, 0), Vector((hc.x + hs * 3.1, .21 * g, hc.z + hs * 1.5)); S = Sculpt(lo, hi, .0019 if not puppy else .0014)
    # the body: a deep chest, the waist tucked up, shoulder and hip showing
    S.chain([(p, r + fl) for p, r in spline([J['sp%d' % i] for i in range(8)], 4)], k=.006 * g)
    S.ell(B(.000, .050, .085), (.088 * g, .080 * g, .085 * g), k=.03 * g); S.ell(B(-.085, .005, .05), (.09 * g, .07 * g, .05 * g), k=.03 * g)
    S.ell(B(-.140, -.055, .125), (.040 * g, .060 * g, .058 * g), k=.03 * g); S.ell(B(.045, .002, .145), (.030 * g, .024 * g, .055 * g), (Vector((.8, 0, .6)), Vector((0, 1, 0)), Vector((-.6, 0, .8))), k=.03 * g)   # hip, shoulder blade
    S.ell(B(-.118, -.128, .078), (.076 * g, .046 * g, .066 * g), k=.018 * g)   # the thigh, folded against the flank
    toes = hind(S, J, K['hl'], J['hlp'][1] * 1.12, k=.010 * g)
    # the neck, narrower than the head: the head is a mass of its own
    S.cone(J['sp7'][0], u(-.55, 0, -.1), .062 * g + fl, hs * .88 + fl * .6, k=.02 * g)
    if long: S.ell(B(.070, .012, .082), (.05 * g, .075 * g, .066 * g), k=.03 * g)
    # the head: a broad skull with a flat top, brows, cheeks that widen to the back; a step (the stop) down to a boxy muzzle
    A = ax; E3 = lambda c, r, k, **q: S.ell(u(*c), [x * hs for x in r], A, k=k * hs, **q)
    H = Sculpt(lo, hi, S.v)   # the head first on its own, then onto the neck with a tight join: a crease behind the jaw
    def e(c, r, k, **q): H.ell(u(*c), [x * hs for x in r], A, k=k * hs, **q)
    e((-.08, 0, .02), (.98, .90, .80), 0, box=.25); e((-.30, .46, -.20), (.60, .50, .58), .3); e((-.30, -.46, -.20), (.60, .50, .58), .3)
    for sg in (1, -1): H.cone(u(.66, .20 * sg, .50), u(.50, .56 * sg, .38), .17 * hs, .15 * hs, k=.34 * hs)   # brow ridges, higher on the inside: a gentle look
    H.cone(u(.25, 0, 1.02), u(.9, 0, .66), .05 * hs, .04 * hs, k=.3 * hs, cut=True)   # the shallow furrow between them
    L = tipx - .62; e((.62 + L * .46, 0, -.24), (L * .56, .40 if not puppy else .43, .335), .16, box=.55)   # the muzzle: a box with a flat top
    for sg in (1, -1): e((.70 + L * .58, .25 * sg, -.50), (L * .36, .19, .24), .10); e((tipx - .30, .17 * sg, -.36), (.27, .22, .26), .08)   # the flews hang below the jaw; the front lips
    e((.52 + L * .40, 0, -.64), (L * .48, .24, .17), .08)   # the jaw
    H.cone(u(tipx + .1, 0, -.62), u(tipx - .28, 0, -.50), .035 * hs, .03 * hs, k=.05 * hs, cut=True)
    for sg in (1, -1): H.ell(u(.84, .47 * sg, .14), (.22 * hs, .22 * hs, .17 * hs), A, k=.30 * hs, cut=True)   # eye sockets
    nc = u(tipx - .02, 0, -.06); e((tipx - .06, 0, -.05), (.17, .25, .20), .05, box=.2)   # the nose pad and its nostrils
    for sg in (1, -1): H.ball(u(tipx + .09, .115 * sg, -.07), .062 * hs, k=.02 * hs, cut=True); H.cone(u(tipx + .05, .16 * sg, -.09), u(tipx - .06, .27 * sg, -.13), .03 * hs, .02 * hs, k=.02 * hs, cut=True)
    k = .10 * hs; h = np.maximum(k - np.abs(S.d - H.d), 0) / k; S.d = np.minimum(S.d, H.d) - h * h * k * .25; S.floor()
    hcn = np.array(hc + ax[0] * hs * .9); V, F, N = S.mesh(9000 if not long else 10500, lambda P: np.clip(1.25 - np.linalg.norm(P - hcn, axis=1) / (hs * 2.0), 0, 1))
    parts = [{'name': 'body', 'V': V, 'F': F, 'N': N, 'edges': bodyE + list(zip(K['hl'], K['hl'][1:])), 'span': range(0, 10)}]
    for l, s0, seg in (('fl', 'sp6', 900), ('fr', 'sp6', 1100)):
        pts = np.array([tuple(J[k][0]) for k in K[l]]); box = (pts.min(0) - .07 * g, pts.max(0) + .07 * g); pt, t = leg_part(l, J, K[l], J[K[l][-1]][1] * 1.12, s_at(J, path, s0), .0016 if not puppy else .0012, seg, box, long=.010 * g if long else 0, k=.014 * g); parts.append(pt); toes += t
    parts.append(tail_part(J, tail, path, plume=.020 * g if long else 0, seg=14, root=B(-.165, -.130, .075)))
    ears = []; we = 1.14 if long else 1.0; le = 1.12 if long else 1.0   # drop ears: folded at the top, hanging clear of the cheek to the jaw
    for sg, Ln in ((1, 'L'), (-1, 'R')):
        sd = ax[1] * sg; pts = [(u(-.34, .60 * sg, .62), .26 * hs, .085 * hs, ax[2]), (u(-.26, .96 * sg, .66), .40 * hs, .085 * hs, (ax[2] * .8 + sd * .6)), (u(-.12, 1.20 * sg, .28), .54 * hs * we, .065 * hs, (sd + ax[2] * .25 + ax[0] * .35)), (u(.04, 1.26 * sg, -.28 * le), .40 * hs * we, .055 * hs, sd + ax[0] * .55), (u(.17, 1.20 * sg, -.80 * le), .23 * hs * we, .05 * hs, sd + ax[0] * .7), (u(.22, 1.14 * sg, -1.05 * le), .09 * hs * we, .04 * hs, sd + ax[0] * .7)]
        parts.append(ear_part('ear', 'ear_' + Ln, pts, .0011 if not puppy else .0009, 620)); ears.append((Ln, pts[0][0], pts[2][0]))
    mouth = [[u(tipx + .04, 0, -.20), u(tipx + .01, 0, -.46)]] + [[u(tipx - .02, .03 * sg, -.48), u(tipx - .16, .30 * sg, -.62), u(tipx - .55, .43 * sg, -.70), u(.95, .47 * sg, -.62), u(.72, .50 * sg, -.48)] for sg in (1, -1)]
    eye = [u(.80, .47 * sg, .16) for sg in (1, -1)]

    def marks(P, N, part, reg, su):
        m = np.zeros((len(P), 3), np.float32); q = (P - np.array(hc)) / hs; x, y, z = (q @ np.array(a) for a in ax)
        if part == 'body':
            hd = np.clip((x + .9) * 2, 0, 1); up = np.clip(1 - su[:, 1] * 2.6, 0, 1)
            m[:, 0] = up * (1 - hd) * .9 + hd * np.clip((z - .45) * 1.6, 0, 1) * .35
            m[:, 1] = np.maximum(np.clip((su[:, 1] - .58) * 4, 0, 1) * (1 - hd), hd * np.clip((x - .55) * 1.6, 0, 1) * np.clip(.55 - z * .8, .25, 1))
            m[:, 2] = np.maximum(np.maximum(near_line(P, mouth, .085 * hs), near_line(P, toes, .0042 * g * pw) * .85), np.max([np.clip(1.6 - np.abs(np.linalg.norm(P - np.array(e_), axis=1) / hs - .20) / .05, 0, 1) for e_ in eye], axis=0) * .8)
        elif part == 'ear': m[:, 0] = np.clip(.45 - z * .55, .25, 1)
        elif part == 'tail': m[:, 0] = np.clip(.5 - su[:, 1], 0, 1); m[:, 1] = np.clip(su[:, 1] * 1.6 - .9, 0, 1)
        else: m[:, 1] = .45; m[:, 2] = near_line(P, toes, .0042 * g * pw) * .85
        return m
    s = curl_spec('dog_' + ('puppy' if puppy else 'adult') + ('_long' if long else ''), J, E, (hc, ax, hs), parts, tail, {'r': hs * (.205 if puppy else .165), 'at': (.62, .47, .16), 'turn': .55, 'out': .27, 'ears': ears, 'open': 52}, marks, (nc + ax[0] * hs * .02, hs * .225), ear_lift=10)
    if long: s['hair'] = lambda P, h, part: np.where(h > .15, np.minimum(1, h * 1.5 + .1), h) * (1 - .78 * (part == 'body') * np.clip(((P - np.array(hc)) @ np.array(ax[0]) / hs + .5) * 1.6, 0, 1))   # the face stays short-haired

    return s


# ================================================================================================ the cat
def cat_spec(kitten=False):
    """A round doughnut with a wedge-shaped head on the front paws, which are tucked under the chin; the thick tail comes round to the nose.
    Kitten: the head bigger for the body (about 1 : 2.5), bigger ears and eyes, a shorter muzzle."""
    g = .70 if kitten else 1.0; hs = .0435 if kitten else .0505; B = lambda x, y, z: Vector((x, y, z)) * g; J = {}; mz = .82 if kitten else 1.0; es = 1.18 if kitten else 1.0
    for i, (x, y, z, r) in enumerate([(-.040, -.105, .052, .054), (-.095, -.085, .062, .064), (-.132, -.040, .067, .066), (-.136, .018, .068, .065), (-.102, .070, .070, .066), (-.042, .092, .073, .066), (.020, .075, .074, .060), (.062, .036, .072, .046)]): J['sp%d' % i] = (B(x, y, z), r * g)
    ax = frame(9); hc = Vector((.080 * g + hs * .86, 0, hs * .93 + .029 * g)); u = unit(hc, ax, hs)
    J['head'] = (hc, hs); J['cheekL'] = (u(.2, .48, -.2), hs * .55); J['cheekR'] = (u(.2, -.48, -.2), hs * .55); J['muzzle'] = (u(.85 * mz, 0, -.3), hs * .36); J['nose'] = (u(1.20 * mz, 0, -.14), hs * .15); J['belly'] = (B(-.03, -.005, .04), .06 * g)
    tail = ['t%d' % i for i in range(7)]; tr = .95 if kitten else 1.0
    for t, (x, y, z, r) in zip(tail, [(-.010, -.150, .028, .0185), (.040, -.160, .0195, .0180), (.090, -.149, .0185, .0172), (.132, -.124, .0178, .0164), (.163, -.090, .017, .0155), (.182, -.055, .0162, .0140), (.190, -.026, .0155, .0100)]): J[t] = (B(x, y, z), r * g * tr)
    legs = {'fl': [(.040, .050, .050, .030), (.050, .050, .024, .0185), (.105, .028, .0165, .0140), (.158, .021, .0145, .0155)], 'fr': [(.045, -.020, .045, .028), (.050, -.046, .023, .0185), (.105, -.030, .0165, .0140), (.156, -.023, .0145, .0155)],
            'hl': [(-.045, -.095, .050, .050), (.022, -.092, .046, .030), (-.020, -.128, .017, .0150), (.074, -.098, .0145, .0150)]}
    K = {l: [l + x for x in 'aebp'] for l in legs}
    for l, pts in legs.items():
        for k, (x, y, z, r) in zip(K[l], pts): J[k] = (B(x, y, z) + (Vector((hc.x - .088 * g - .0405 * g, 0, 0)) if l != 'hl' and k[-1] in 'bp' else Vector()), r * g * (1.06 if kitten else 1))
    E, bodyE, path = graph(J, tail, K.values()); lo, hi = B(-.22, -.19, 0), Vector((hc.x + hs * 1.6, .18 * g, hc.z + hs * 1.3)); S = Sculpt(lo, hi, .0015 if not kitten else .0012)
    S.chain(spline([J['sp%d' % i] for i in range(8)], 4), k=.006 * g)
    S.ell(B(-.035, -.005, .040), (.085 * g, .075 * g, .042 * g), k=.03 * g); S.ell(B(-.048, -.092, .052), (.064 * g, .046 * g, .052 * g), k=.014 * g); S.ell(B(.036, .004, .088), (.026 * g, .022 * g, .034 * g), k=.025 * g)   # belly, haunch, shoulder
    toes = hind(S, J, K['hl'], J['hlp'][1] * 1.08, k=.008 * g)
    S.cone(J['sp7'][0], u(-.45, 0, -.10), .050 * g, hs * .88, k=.025 * g)
    H = Sculpt(lo, hi, S.v)
    def e(c, r, k, **q): H.ell(u(*c), [x * hs for x in r], ax, k=k * hs, **q)
    e((0, 0, .04), (.90, .98, .82), 0); e((.14, .56, -.22), (.58, .50, .48), .3); e((.14, -.56, -.22), (.58, .50, .48), .3)   # a wedge: wide at the cheekbones
    e((.68 * mz, 0, -.27), (.42, .40, .33), .28); H.cone(u(.42, 0, .20), u(.98 * mz, 0, -.07), .24 * hs, .13 * hs, k=.2 * hs)   # the short muzzle and the bridge of the nose
    for sg in (1, -1): e((.92 * mz, .185 * sg, -.33), (.22, .225, .19), .06)   # the whisker pads
    e((.86 * mz, 0, -.55), (.20, .20, .13), .06)   # the chin
    for sg in (1, -1): H.ell(u(.80, .41 * sg, .15), (.20 * hs * es, .23 * hs * es, .19 * hs * es), ax, k=.2 * hs, cut=True)
    nc = u(1.10 * mz, 0, -.13); e((1.075 * mz, 0, -.125), (.075, .115, .075), .03)
    for sg in (1, -1): H.ball(u(1.16 * mz, .062 * sg, -.15), .028 * hs, k=.01 * hs, cut=True)
    k = .09 * hs; h = np.maximum(k - np.abs(S.d - H.d), 0) / k; S.d = np.minimum(S.d, H.d) - h * h * k * .25; S.floor()
    hcn = np.array(hc + ax[0] * hs * .6); V, F, N = S.mesh(8000, lambda P: np.clip(1.3 - np.linalg.norm(P - hcn, axis=1) / (hs * 1.35), 0, 1)); parts = [{'name': 'body', 'V': V, 'F': F, 'N': N, 'edges': bodyE + list(zip(K['hl'], K['hl'][1:])), 'span': range(0, 10)}]
    for l, s0, seg in (('fl', 'sp6', 900), ('fr', 'sp6', 900)):
        pts = np.array([tuple(J[k][0]) for k in K[l]]); box = (pts.min(0) - .055 * g, pts.max(0) + .055 * g); pt, t = leg_part(l, J, K[l], J[K[l][-1]][1] * 1.08, s_at(J, path, s0), .0012 if not kitten else .0010, seg, box, k=.012 * g); parts.append(pt); toes += t
    parts.append(tail_part(J, tail, path, seg=14, root=B(-.055, -.125, .045)))
    ears = []; eh = .86 if kitten else .72   # upright triangles, set wide, turned a little outwards, hollow in front
    for sg, Ln in ((1, 'L'), (-1, 'R')):
        nrm = (ax[0] * .85 + ax[1] * sg * .5).normalized(); lat = nrm.cross(ax[2]).normalized(); tip = u(-.22, .86 * sg, .62 + .88 * eh)
        pts = [(u(-.10, .55 * sg, .46), .60 * hs * eh, .14 * hs, nrm), (u(-.14, .62 * sg, .48 + .40 * eh), .42 * hs * eh, .10 * hs, nrm), (u(-.19, .74 * sg, .56 + .70 * eh), .20 * hs * eh, .065 * hs, nrm), (tip, .035 * hs, .035 * hs, nrm)]
        mid = pts[1][0] + nrm * .17 * hs; along = (tip - pts[0][0]).normalized(); parts.append(ear_part('ear', 'ear_' + Ln, pts, .0008, 420, hollow=(mid, (.19 * hs, .36 * hs * eh, .56 * hs * eh), (nrm, along.cross(nrm).normalized(), along)))); ears.append((Ln, pts[0][0], pts[2][0]))
    mouth = [[u(1.13 * mz, 0, -.22), u(1.11 * mz, 0, -.40)]] + [[u(1.11 * mz, 0, -.40), u(1.02 * mz, .15 * sg, -.50), u(.84 * mz, .31 * sg, -.50), u(.70 * mz, .39 * sg, -.43)] for sg in (1, -1)]; eye = [u(.80, .41 * sg, .15) for sg in (1, -1)]

    def marks(P, N, part, reg, su):
        m = np.zeros((len(P), 3), np.float32); q = (P - np.array(hc)) / hs; x, y, z = (q @ np.array(a) for a in ax)
        if part == 'body':
            hd = np.clip((x + .8) * 2, 0, 1); m[:, 0] = np.clip(1 - su[:, 1] * 3, 0, 1) * (1 - hd) * .8 + hd * np.clip((z - .3) * 1.4, 0, 1) * .4
            m[:, 1] = np.maximum(np.clip((su[:, 1] - .58) * 4, 0, 1) * (1 - hd), hd * np.maximum(np.clip((x - .72) * 2.4, 0, 1) * np.clip(-z * 3 + .3, 0, 1), np.clip(-z * 2.5 - .9, 0, 1)))
            m[:, 2] = np.maximum(np.maximum(near_line(P, mouth, .07 * hs) * .9, near_line(P, toes, .0030 * g) * .8), np.max([np.clip(1.5 - np.abs(np.linalg.norm(P - np.array(e_), axis=1) / hs - .235 * es) / .035, 0, 1) for e_ in eye], axis=0) * .4)
        elif part == 'ear': m[:, 1] = 0; m[:, 0] = np.clip((z - .9) * 1.2, 0, .8)
        elif part == 'tail': m[:, 0] = np.clip(.6 - su[:, 1], 0, 1)
        else: m[:, 1] = .35; m[:, 2] = near_line(P, toes, .0030 * g) * .8
        return m
    def tabby(P, part):
        q = (P - np.array(hc)) / hs; L = np.stack([q @ np.array(ax[0]), np.abs(q @ np.array(ax[1])), q @ np.array(ax[2])], 1).astype(np.float32)
        if part == 'ear': return np.zeros(len(P), np.float32)
        return np.clip(near_line(L, [[(.78, .36, .40), (.52, .34, .70), (.20, .36, .86), (-.3, .36, .92)], [(.70, .10, .42), (.50, .07, .66), (.1, .10, .90), (-.4, .12, .95)], [(.70, .10, .42), (.62, .22, .58), (.52, .34, .70)], [(.62, .62, .10), (.35, .88, .02), (-.1, 1.02, .0), (-.6, 1.0, .05)], [(.66, .58, -.22), (.35, .90, -.30), (-.1, 1.05, -.34)]], .085) * 1.25, 0, 1) * (part == 'body')
    W = {'w': .00045, 'lines': [((.94 * mz, .32, -.28 - .06 * i), (1.10 + .1 * i - .25 * (i % 2), 1.60 - .12 * i, .10 - .24 * i), .10) for i in range(5)] + [((.78, .34, .42), (1.05, .62 + .22 * i, 1.02 - .12 * i), .0) for i in range(2)]}
    s = curl_spec('cat_kitten' if kitten else 'cat_adult', J, E, (hc, ax, hs), parts, tail, {'r': hs * .232 * es, 'at': (.62, .41, .14), 'turn': .32, 'out': .12, 'ears': ears}, marks, (nc, hs * .135), whisk=W)
    s['tabby'] = tabby
    return s


# ================================================================================================ the hamster
def hamster_spec():
    """A Syrian hamster resting on its feet: a pear, wide at the rump, with a head of its own, thin round ears, bulging black eyes, a pink
    nose, and small pink feet: the front pair held under the chin."""
    g = 1.15; B = lambda x, y, z: Vector((x * .9, y * 1.06, z * 1.08)) * g; J = {}; hs = .0215 * g
    for i, (x, z, r) in enumerate([(-.052, .024, .020), (-.040, .030, .029), (-.026, .033, .033), (-.012, .033, .033), (.000, .032, .031), (.012, .030, .028), (.022, .029, .025), (.030, .029, .022)]): J['sp%d' % i] = (B(x, 0, z), r * g)
    ax = frame(10); hc = B(.043, 0, .0295); u = unit(hc, ax, hs); J['head'] = (hc, hs); J['cheekL'] = (u(.1, .5, -.25), hs * .55); J['cheekR'] = (u(.1, -.5, -.25), hs * .55); J['muzzle'] = (u(.9, 0, -.25), hs * .38); J['nose'] = (u(1.36, 0, -.16), hs * .12); J['belly'] = (B(-.01, 0, .02), .025 * g)
    tail = ['t0', 't1', 't2']
    for t, (x, z, r) in zip(tail, [(-.070, .016, .0035), (-.076, .013, .0026), (-.081, .011, .0014)]): J[t] = (B(x, 0, z), r * g)
    legs = {}
    for l, sg in (('fl', 1), ('fr', -1)): legs[l] = [(.026, .015 * sg, .018, .0090), (.030, .017 * sg, .0095, .0062), (.050, .0105 * sg, .0065, .0036), (.0605, .0068 * sg, .0062, .0036)]
    for l, sg in (('hl', 1), ('hr', -1)): legs[l] = [(-.022, .024 * sg, .020, .0150), (-.008, .0285 * sg, .0120, .0100), (-.010, .0300 * sg, .0052, .0044), (.0105, .0315 * sg, .0040, .0040)]
    K = {l: [l + x for x in 'aebp'] for l in legs}
    for l, pts in legs.items():
        for k, (x, y, z, r) in zip(K[l], pts): J[k] = (B(x, y, z), r * g)
    E, bodyE, path = graph(J, tail, K.values()); lo, hi = B(-.085, -.045, 0), B(.085, .045, .075); S = Sculpt(lo, hi, .00075)
    S.ell(B(-.027, 0, .0315), (.0370 * g, .0345 * g, .0315 * g), k=0); S.ell(B(.004, 0, .0290), (.0330 * g, .0285 * g, .0285 * g), k=.018 * g); S.ell(B(.026, 0, .0265), (.0230 * g, .0250 * g, .0250 * g), k=.016 * g)
    for sg in (1, -1): S.ell(B(-.022, .0225 * sg, .0200), (.0200 * g, .0120 * g, .0180 * g), k=.007 * g)   # haunches
    H = Sculpt(lo, hi, S.v)
    def e(c, r, k, **q): H.ell(u(*c), [x * hs for x in r], ax, k=k * hs, **q)
    e((0, 0, 0), (1.05, .98, .92), 0); e((.16, .56, -.34), (.64, .50, .48), .3); e((.16, -.56, -.34), (.64, .50, .48), .3); e((.74, 0, -.20), (.60, .52, .46), .4)
    for sg in (1, -1): e((1.10, .14 * sg, -.34), (.24, .19, .19), .06)
    e((.98, 0, -.56), (.26, .17, .12), .06); nc = u(1.37, 0, -.16); e((1.34, 0, -.16), (.08, .11, .09), .03)
    k = .22 * hs; h = np.maximum(k - np.abs(S.d - H.d), 0) / k; S.d = np.minimum(S.d, H.d) - h * h * k * .25; S.rough(.00022 * g, .009 * g, seed=4, where=lambda X: np.clip((hc.x - hs - X[0]) / .01, 0, 1)); S.floor()
    hcn = np.array(hc + ax[0] * hs * .6); V, F, N = S.mesh(6500, lambda P: np.clip(1.3 - np.linalg.norm(P - hcn, axis=1) / (hs * 1.4), 0, 1)); parts = [{'name': 'body', 'V': V, 'F': F, 'N': N, 'edges': bodyE, 'span': range(0, 10)}]; toes = []
    for l in legs:
        pts = np.array([tuple(J[k][0]) for k in K[l]]); box = (pts.min(0) - .012 * g, pts.max(0) + .012 * g); pt, t = leg_part(l, J, K[l], J[K[l][-1]][1] * 1.05, s_at(J, path, 'sp6' if l[0] == 'f' else 'sp1'), .00045, 420, box, k=.003 * g); parts.append(pt); toes += t
    parts.append(tail_part(J, tail, path, seg=8, root=B(-.058, 0, .020))); ears = []
    for sg, Ln in ((1, 'L'), (-1, 'R')):
        nrm = (ax[0] * .8 + ax[1] * sg * .6).normalized(); pts = [(u(-.30, .56 * sg, .62), .22 * hs, .07 * hs, nrm), (u(-.36, .68 * sg, .88), .34 * hs, .05 * hs, nrm), (u(-.40, .76 * sg, 1.10), .30 * hs, .04 * hs, nrm), (u(-.42, .80 * sg, 1.25), .17 * hs, .035 * hs, nrm)]
        mid = pts[1][0] + nrm * .13 * hs + ax[2] * .08 * hs; al = (pts[3][0] - pts[0][0]).normalized(); parts.append(ear_part('ear', 'ear_' + Ln, pts, .00042, 360, hollow=(mid, (.12 * hs, .25 * hs, .32 * hs), (nrm, al.cross(nrm).normalized(), al)))); ears.append((Ln, pts[0][0], pts[2][0]))
    mouth = [[u(1.38, 0, -.24), u(1.34, 0, -.42)]] + [[u(1.34, 0, -.42), u(1.20, .18 * sg, -.50), u(1.02, .28 * sg, -.48)] for sg in (1, -1)]

    def marks(P, N, part, reg, su):
        m = np.zeros((len(P), 3), np.float32); q = (P - np.array(hc)) / hs; x, y, z = (q @ np.array(a) for a in ax); ay = np.abs(y)
        if part == 'body':
            m[:, 0] = np.clip(1 - su[:, 1] * 3.2, 0, 1) * .9; edge = .0215 * g + .004 * g * np.sin(P[:, 0] * 90 / g); belly = np.clip((edge - P[:, 2]) / (.0022 * g), 0, 1); face = np.clip((x + .5) * 3, 0, 1)
            m[:, 1] = np.maximum(belly, face * np.clip((-.32 - z) * 5, 0, 1))
            fl = near_line(np.stack([x, ay, z], 1).astype(np.float32), [[(.30, .95, -.42), (-.25, 1.02, -.30), (-.85, 1.02, -.10), (-1.35, 1.10, .10)]], .36); pale2 = near_line(np.stack([x, ay, z], 1).astype(np.float32), [[(-.30, 1.0, -.72), (-.95, 1.05, -.52), (-1.5, 1.15, -.30)]], .34)   # the cheek flash: a dark stripe to the shoulder over a pale one
            m[:, 1] = np.maximum(m[:, 1], pale2) * (1 - fl); m[:, 0] = np.maximum(m[:, 0], fl * 1.0); m[:, 2] = near_line(P, mouth, .07 * hs) * .6
        elif part == 'ear': m[:, 0] = .45
        elif part != 'tail': m[:, 2] = near_line(P, toes, .0007 * g) * .35
        return m

    def whisk(arm, sp):
        k = {}
        for L in 'LR': bn = 'whisk_' + L; k[bn] = [(f, qrot(arm, bn, UP, a)) for f, a in ((0, 0), (2, 9), (4, -4), (6, 7), (8, -3), (11, 0))]
        k['head'] = [(f, qrot(arm, 'head', ax[1], a)) for f, a in ((0, 0), (2, 1.6), (4, -.6), (6, 1.4), (8, -.4), (11, 0))]   # the nose twitches with them
        clip(arm, 'whisker', k)
    W = {'w': .00022, 'lines': [((1.16, .26, -.28 - .06 * i), (1.30 - .15 * i, 1.55 - .1 * i, .25 - .28 * i), .08) for i in range(5)]}
    return curl_spec('hamster', J, E, (hc, ax, hs), parts, tail, {'r': hs * .225, 'at': (.50, .58, .20), 'turn': 1.25, 'out': .22, 'ears': ears, 'open': 70}, marks, (nc, hs * .135), whisk=W, extra_anims=whisk, ao_dist=.035, lift=10)


# ================================================================================================ the snake
def snake_spec():
    """Coiled in three layers, each resting on the one below, the head lying on top and looking out over the edge. One lofted tube from the
    nose to the tail: thickest in the middle, thin over the last seventh, the neck narrower than the head."""
    n = 76; turns = 3.05; pts = []; rmax = .0228; end = -math.pi / 2
    sm = lambda t: max(0, min(1, t)) ** 2 * (3 - 2 * max(0, min(1, t)))
    for i in range(n + 1):   # from the tail tip up to the neck
        t = i / n; L = t * turns; th = end - (turns - L) * 2 * math.pi; lay = math.floor(L) + sm((L - math.floor(L) - .62) / .38) if L < turns - .05 else 3
        lay = min(lay, 2.15 + .0 * L); r = rmax * (.10 + .90 * sm(t / .20)) * (1 - .30 * sm((t - .80) / .20)); R = (.118 - .0245 * L) * (1 + .05 * math.sin(th * 2 + 1)) + .030 * (1 - sm(t / .09))
        pts.append((Vector((R * 1.08 * math.cos(th), R * .96 * math.sin(th), max(r * .92, lay * rmax * 1.52 + r * .92 - .001))), r, r * .93))
    top = pts[-1][0]; z = top.z; hp = []   # the neck comes off the top coil and the head lies across it
    for dx, dy, dz, w, h in [(.018, -.0015, .004, .0135, .0128), (.036, -.004, .010, .0130, .0122), (.052, -.006, .013, .0140, .0124), (.062, -.0065, .0135, .0172, .0132), (.073, -.0065, .0130, .0182, .0130), (.084, -.006, .0120, .0158, .0115), (.094, -.005, .0108, .0122, .0095), (.1015, -.0045, .0098, .0088, .0072), (.1060, -.004, .0092, .0050, .0045)]: hp.append((top + Vector((dx, dy, dz)), w, h))
    nb = len(pts); pts += hp; V, F, at = loft(pts, 16, per=2); at = [(1 - a, b) for a, b in at]
    J = {'c%d' % i: (p, r) for i, (p, r, _) in enumerate(pts)}; keys = ['c%d' % i for i in range(len(pts))]; hi = nb + 3; hc = J['c%d' % hi][0]; J['head'] = (hc, .017); J['nose'] = (pts[-1][0], .005)
    fd = (J['nose'][0] - hc); fd.z = 0; fd.normalize(); side = fd.cross(UP); seg = 10; per = nb / seg; bones = [('root', Vector((0, 0, 0)), Vector((0, 0, .05)), None)]
    for b in range(seg): bones.append(('body%d' % b, J['c%d' % int(b * per)][0], J['c%d' % min(nb - 1, int((b + 1) * per))][0], 'root' if b == 0 else 'body%d' % (b - 1)))
    bones += [('neck', J['c%d' % (nb - 1)][0], hc, 'body%d' % (seg - 1)), ('head', hc, J['nose'][0], 'neck'), ('breath', Vector((0, 0, .015)), Vector((0, 0, .04)), 'root')]; W = []; rings = (len(V) - 2) // 16
    for i in range(len(V)):
        q = (i // 16 if i < rings * 16 else (0 if i == rings * 16 else rings - 1)) / 2   # its place among the joints
        if q >= hi - .5: W.append([('head', 1.0)])
        elif q >= nb - 2: k = sm((q - nb + 2) / (hi - nb + 1.5)); W.append([('body%d' % (seg - 1), max(0, 1 - 3 * k)), ('neck', min(1, 3 * k) * (1 - sm(3 * k - 2))), ('head', sm(3 * k - 2))])
        else: b = min(seg - 1, int(q / per)); W.append([('body%d' % b, .5), ('breath', .5)])
    W = [[(b, w) for b, w in l if w > .001] for l in W]; pcs = []; eyeP = []
    for sg in (1, -1):   # the eyes: always open (a clear scale covers them), on the sides of the head
        c = hc + fd * .0165 + side * sg * .0100 + UP * .0035; d = (fd * .35 + side * sg).normalized(); eyeP.append(c + side * sg * .005); EV, EF, UV = piece_sphere(c, .0043, d, UP); pcs.append({'V': EV, 'F': EF, 'UV': UV, 'region': REG['eye'], 'bone': 'head', 'mat': 1, 'anchor': c, 'seat': (d, .0043, .10)})
    nose = J['nose'][0]; t0 = nose - fd * .004 - UP * .0015; tl = .030; w = .0011; TV, TF = [], []   # the forked tongue, inside the mouth at rest
    for a, b, wa, wb in ((t0, t0 + fd * tl * .68, w, w), (t0 + fd * tl * .68, t0 + fd * tl + side * .005, w * .8, w * .2), (t0 + fd * tl * .68, t0 + fd * tl - side * .005, w * .8, w * .2)): o = len(TV); TV += [a - side * wa, a + side * wa, b + side * wb, b - side * wb]; TF += [(o, o + 1, o + 2, o + 3), (o + 3, o + 2, o + 1, o)]
    pcs.append({'V': [v - fd * .032 for v in TV], 'F': TF, 'region': REG['tongue'], 'bone': 'tongue'}); bones.append(('tongue', t0 - fd * .032, t0 - fd * .012, 'head'))
    jaw = [[nose + fd * .001 - UP * .0018] + [hc + fd * f + side * sg * s_ + UP * z_ for f, s_, z_ in ((.030, .0118, -.0030), (.020, .0160, -.0040), (.008, .0182, -.0042), (-.004, .0172, -.0030))] for sg in (1, -1)]; nos = [nose - fd * .0035 + side * sg * .0045 + UP * .0022 for sg in (1, -1)]
    E = list(zip(keys, keys[1:]))

    def marks(P, N, part, reg, su):
        m = np.zeros((len(P), 3), np.float32); m[:, 2] = np.maximum(near_line(P, jaw, .0021), np.max([np.clip(1.6 - np.linalg.norm(P - np.array(q), axis=1) / .0018, 0, 1) for q in nos], axis=0)); q = P - np.array(hc); f, s_ = q @ np.array(fd), np.abs(q @ np.array(side)); on = (f > -.03) & (N[:, 2] > .1) & (reg == REG['head'])
        m[:, 0] = on * np.maximum(near_line(np.stack([f, s_, 0 * f], 1).astype(np.float32), [[(.030, 0, 0), (.014, .0085, 0), (-.012, .0115, 0), (-.035, .0105, 0)]], .0062), near_line(np.stack([f, s_, 0 * f], 1).astype(np.float32), [[(.018, .0095, 0), (.002, .0165, 0)]], .0045))   # the spear point on top of the head, the stripe behind the eye
        return m

    def anims(arm, sp):
        clip(arm, 'breathe', {'breath': [(0, ('s', 1.0)), (60, ('s', 1.03)), (150, ('s', 1.0))]}); home = ('l', (0, 0, 0)); out = ('l', (0, .052, 0)); mid = ('l', (0, .044, 0))   # bone-local +Y: out of the mouth
        clip(arm, 'tongue', {'tongue': [(0, home), (3, out), (5, mid), (7, out), (9, mid), (11, out), (15, home)]}); clip(arm, 'lift', {'neck': [(0, qrot(arm, 'neck', side, 0)), (14, qrot(arm, 'neck', side, 12))]})
    edges_head = lambda a, b: int(a[1:]) >= hi - 1
    pt = {'name': 'body', 'V': V, 'F': F, 'at': at, 's0': 0.0, 's1': 1.0, 'W': W}
    return {'name': 'snake', 'J': J, 'E': E, 'path': keys[::-1], 'edge_bone': lambda a, b: 'root', 'edge_region': lambda a, b, t: REG['head'] if edges_head(a, b) else REG['body'], 'edge_flow': lambda a, b: -1,
            'dorsal': lambda q, a, b: UP.copy(), 'bones': bones, 'pieces': pcs, 'parts': [pt], 'marks': marks, 'nose': (None, 0), 'anims': anims, 'ao_dist': .05}


# ================================================================================================ the chameleon
def grow(k, s):
    """the same pet, k times as big"""
    for key, (p, r) in s['J'].items(): s['J'][key] = (p * k, r * k)
    for pt in s['parts']: pt['V'] = [v * k for v in pt['V']]
    for pc in s['pieces']:
        pc['V'] = [v * k for v in pc['V']]
        if 'anchor' in pc: pc['anchor'] = pc['anchor'] * k
        if 'seat' in pc: d, r, o = pc['seat']; pc['seat'] = (d, r * k, o)
    s['bones'] = [(n, a * k, b * k, p) for n, a, b, p in s['bones']]; mk = s['marks']; s['marks'] = lambda P, *a: mk(P / k, *a); s['ao_dist'] *= k; return s


def chameleon_spec():
    """A veiled chameleon on its branch, seen from the side: a tall leaf of a body (a third as wide as it is high), a row of small cones down
    the back and under the chin, the high casque (its own bone: the panther colours shrink it), eyes on cones, legs bent and held off the
    branch, feet like mittens gripping it from both sides, the tail wound into a flat spiral."""
    by = .078; J = {}; yaw = -36; z0 = by + .058
    for i, (x, z, r) in enumerate([(-.078, -.010, .018), (-.045, -.002, .026), (-.008, .002, .030), (.030, .003, .026), (.064, .008, .018)]): J['b%d' % i] = (Vector((x, 0, z0 + z)), r)
    ax = frame(4, yaw); hs = .0285; hc = Vector((.108, -.010, z0 + .030)); u = unit(hc, ax, hs); fd, side, hup = ax; J['head'] = (hc, hs * .8); J['snout'] = (u(.9, 0, -.2), hs * .45); J['nose'] = (u(1.55, 0, -.25), hs * .2); J['casque'] = (u(-.85, 0, 1.6), hs * .4)
    lo, hi = Vector((-.115, -.075, .05)), Vector((.17, .05, z0 + .1)); S = Sculpt(lo, hi, .0013)
    S.ell((-.006, 0, z0 + .002), (.088, .0200, .049), k=0); S.ell((-.010, 0, z0 + .022), (.076, .0115, .050), k=.016); S.ell((-.002, 0, z0 - .018), (.066, .0185, .034), k=.014)   # the leaf: sides, high back, belly
    S.cone((-.070, 0, z0 - .008), (-.112, 0, z0 - .018), .019, .0145, k=.014); S.cone((.060, 0, z0 + .010), u(-.45, 0, -.05), .021, hs * .62, k=.016)
    H = Sculpt(lo, hi, S.v)
    def e(c, r, k, **q): H.ell(u(*c), [x * hs for x in r], ax, k=k * hs, **q)
    e((-.05, 0, 0), (.98, .58, .66), 0); e((.72, 0, -.16), (.86, .40, .42), .25, box=.15); e((-.45, 0, .42), (.52, .30, .55), .25); e((.25, 0, -.45), (.85, .34, .24), .15)
    for sg in (1, -1): H.cone(u(.36, .30 * sg, .14), u(.42, .66 * sg, .16), .40 * hs, .30 * hs, k=.12 * hs); H.cone(u(.55, .36 * sg, .52), u(1.45, .16 * sg, .02), .07 * hs, .05 * hs, k=.16 * hs)   # the turrets' skin, the ridge to the nose
    k = .25 * hs; h = np.maximum(k - np.abs(S.d - H.d), 0) / k; S.d = np.minimum(S.d, H.d) - h * h * k * .25
    bodyE = [('b%d' % i, 'b%d' % (i + 1)) for i in range(4)] + [('b4', 'head'), ('head', 'snout'), ('snout', 'nose')]; hcn = np.array(hc + fd * hs * .4); V, F, N = S.mesh(5500, lambda P: np.clip(1.25 - np.linalg.norm(P - hcn, axis=1) / (hs * 1.8), 0, 1)); parts = [{'name': 'body', 'V': V, 'F': F, 'N': N, 'edges': bodyE, 'span': range(0, 7)}]
    C = Sculpt(u(-.5, 0, .9) - Vector((.06, .05, .06)), u(-.5, 0, .9) + Vector((.06, .05, .06)), .0012); C.flap([(u(-.18, 0, .10), 1.02 * hs, .42 * hs, side), (u(-.34, 0, .55), .98 * hs, .30 * hs, side), (u(-.66, 0, 1.05), .66 * hs, .17 * hs, side), (u(-1.00, 0, 1.50), .27 * hs, .08 * hs, side)]); cv, cf, cn = C.mesh(700)
    parts.append({'name': 'casque', 'V': cv, 'F': cf, 'N': cn, 'W': [[('casque', 1.0)]] * len(cv), 'reg': REG['head'], 'edges': [('head', 'snout')], 'span': range(1, 3)}); tail = []; n = 26; cx, cz = -.166, z0 - .066; R0 = .046   # the tail: back from the hips, then round and round into a flat spiral
    tp = [(Vector((-.094, 0, z0 - .0145)), .0140), (Vector((-.122, 0, z0 - .019)), .0138)]
    for i in range(n): a = math.radians(74 + 690 * i / (n - 1)); rr = R0 * (1 - .84 * (i / (n - 1)) ** .9); tp.append((Vector((cx + math.cos(a) * rr, -.004 * i / n, cz + math.sin(a) * rr)), .0128 * (1 - i / (n - 1)) ** .8 + .0026))
    for i in range(0, len(tp), 2): J['t%d' % (i // 2)] = tp[i]; tail.append('t%d' % (i // 2))
    tail = tail[:12]; path = ['nose', 'snout', 'head', 'b4', 'b3', 'b2', 'b1', 'b0'] + tail; TE = [('b0', 't0')] + list(zip(tail, tail[1:])); tv, tf, tat = loft([(p, r * .8, r) for p, r in tp], 10, up=lambda t: Vector((0, 1, 0)), per=2); tat = [(a, abs(((b * .5 + .25) % 1) - .5) * 2) for a, b in tat]
    parts.append({'name': 'tail', 'V': tv, 'F': tf, 'at': tat, 's0': s_at(J, path, 'b0'), 's1': 1.0, 'edges': TE, 'reg': REG['tail']}); E = bodyE + TE
    for l, x, xf, sg in (('fl', .056, .072, 1), ('fr', .056, .050, -1), ('hl', -.056, -.060, 1), ('hr', -.056, -.082, -1)):
        kn = .030 if l[0] == 'f' else -.018; P4 = [(Vector((x, .012 * sg, z0 - .016)), .0115), (Vector((kn, .040 * sg, z0 - .020)), .0078), (Vector((xf, .016 * sg, by + .016)), .0060), (Vector((xf, 0, by + .010)), .0062)]; ks = [l + q for q in 'aebp']
        for q, v in zip(ks, P4): J[q] = v
        A = np.array([tuple(p) for p, _ in P4]); L_ = Sculpt(A.min(0) - .024, A.max(0) + .024, .0009); L_.chain(P4, k=.005)
        for s2 in (1, -1):   # two bundles of toes, one down each side of the branch, with a groove between the toes
            for o in (-.0032, .0032): L_.chain([(Vector((xf + o, .003 * s2, by + .0125)), .0054), (Vector((xf + o * 1.3, .0140 * s2, by + .004)), .0052), (Vector((xf + o * 1.4, .0130 * s2, by - .0060)), .0042)], k=.0014)
        lv, lf, ln = L_.mesh(620); parts.append({'name': l, 'V': lv, 'F': lf, 'N': ln, 'leg': ks, 's0': s_at(J, path, 'b3' if l[0] == 'f' else 'b0'), 'edges': list(zip(ks, ks[1:]))}); E += list(zip(ks, ks[1:]))
    pcs = []

    def cone(p, d, h, r, bone, n_=5):   # one small cone of a crest
        d = Vector(d).normalized(); a = d.cross(Vector((.3, 1, .2))).normalized(); b = d.cross(a); CV = [p - d * r + (a * math.cos(2 * math.pi * i / n_) + b * math.sin(2 * math.pi * i / n_)) * r for i in range(n_)] + [p + d * h]; pcs.append({'V': CV, 'F': [(i, (i + 1) % n_, n_) for i in range(n_)], 'region': REG['crest'], 'bone': bone})
    def surf(x, y, z, dz):   # the skin straight above (or below) a point inside
        for _ in range(140):
            if S.at(np.array([[x, y, z]], np.float32))[0] > 0: break
            z += dz * .0006
        return z
    for i in range(24): x = -.088 + i * .0066; cone(Vector((x, 0, surf(x, 0, z0, 1))), (-.25, 0, 1), .0078 * (1 - abs(i - 13) / 26), .0028, 'spine%d' % max(0, min(3, int((x + .078) / .036))))
    for i in range(9): q = u(1.18 - i * .20, 0, -.3); cone(Vector((q.x, q.y, surf(q.x, q.y, q.z, -1))), (-.2, 0, -1), .0068 - i * .0003, .0024, 'head')

    def tube(pts, r0, r1, seg=9): return loft([(p, r0 + (r1 - r0) * i / (len(pts) - 1), r0 + (r1 - r0) * i / (len(pts) - 1)) for i, p in enumerate(pts)], seg, per=1)[:2]
    for pts, r0, r1 in (([Vector((-.118 + i * .034, 0, by + .0022 * math.sin(i * 1.7))) for i in range(9)], .0108, .0088), ([Vector((-.092, 0, by)), Vector((-.088, .030, by * .55)), Vector((-.080, .056, .003))], .0075, .0060), ([Vector((-.092, 0, by)), Vector((-.098, -.026, by * .5)), Vector((-.104, -.046, .003))], .0070, .0050),
                        ([Vector((.140, 0, by)), Vector((.146, -.030, by * .5)), Vector((.150, -.054, .003))], .0070, .0052), ([Vector((.140, 0, by)), Vector((.138, .026, by * .5)), Vector((.134, .046, .003))], .0070, .0050)): bv, bf = tube(pts, r0, r1); pcs.append({'V': bv, 'F': bf, 'region': REG['branch'], 'bone': 'root'})
    bones = [('root', Vector((0, 0, 0)), Vector((0, 0, .05)), None)] + [('spine%d' % i, J['b%d' % i][0], J['b%d' % (i + 1)][0], 'root' if i == 0 else 'spine%d' % (i - 1)) for i in range(4)]
    bones += [('neck', J['b4'][0], hc, 'spine3'), ('head', hc, J['nose'][0], 'neck'), ('casque', u(-.45, 0, .55), J['casque'][0], 'head'), ('breath', Vector((-.006, 0, z0 - .01)), Vector((-.006, 0, z0 + .02)), 'spine1'), ('tail0', J['b0'][0], J['t0'][0], 'spine0')]
    for i in range(1, 12): bones.append(('tail%d' % i, J[tail[i - 1]][0], J[tail[i]][0], 'tail%d' % (i - 1)))
    for sg, L in ((1, 'L'), (-1, 'R')):
        c = u(.42, .60 * sg, .16); d = (side * sg + fd * (.30 if sg > 0 else .05) + UP * (.18 if sg > 0 else -.05)).normalized(); EV, EF, UV = piece_sphere(c, .335 * hs, d, UP, seg=18, rings=12); pcs.append({'V': EV, 'F': EF, 'UV': UV, 'region': REG['eye'], 'bone': 'eye_' + L, 'mat': 1, 'anchor': c, 'seat': (d, .335 * hs, .20), 'socket': 'head'}); bones.append(('eye_' + L, c, c + side * sg * .01, 'head'))
    HK = ('head', 'snout', 'nose'); mouth = [[u(1.62, 0, -.34), u(1.25, .28 * sg, -.36), u(.7, .42 * sg, -.38), u(.15, .52 * sg, -.30)] for sg in (1, -1)]

    def edge_bone(a, b):
        if a in HK and b in HK: return 'head'
        if (a, b) == ('b4', 'head'): return 'neck'
        if a[0] == 'b' and b[0] == 'b': return 'spine%d' % min(3, int(a[1:]))
        if (a, b) == ('b0', 't0'): return 'tail0'
        if a[0] == 't' and b[0] == 't': return 'tail%d' % int(b[1:])
        return 'spine3' if a[0] == 'f' else 'spine0'

    def edge_region(a, b, t):
        if a in HK and b in HK: return REG['head']
        if a[0] == 't' or b[0] == 't': return REG['tail']
        if len(a) == 3: return REG['paw'] if b[-1] == 'p' else REG['leg']
        return REG['body']

    def marks(P, N, part, reg, su):
        m = np.zeros((len(P), 3), np.float32)
        if part == 'body': m[:, 2] = near_line(P, mouth, .0022) * .85; m[:, 1] = np.clip(1 - np.abs(P[:, 2] - (z0 - .012)) / .006, 0, 1) * (np.abs(P[:, 0] + .005) < .08)   # the pale stripe along the lower flank
        elif part == 'casque': m[:, 1] = np.clip((P[:, 2] - z0 - .075) / .03, 0, 1) * .5
        return m

    def anims(arm, sp):
        clip(arm, 'breathe', {'breath': [(0, ('s', 1.0)), (45, ('s', 1.04)), (110, ('s', 1.0))]}); k = {}
        for L, a in (('L', 28), ('R', -20)): bn = 'eye_' + L; k[bn] = [(f, qrot(arm, bn, ax_, d)) for f, ax_, d in ((0, UP, 0), (8, UP, a), (30, UP, a), (38, side, 14), (60, side, 14), (70, UP, 0))]
        clip(arm, 'swivel', k); clip(arm, 'lift', {'neck': [(0, qrot(arm, 'neck', side, 0)), (14, qrot(arm, 'neck', side, 6))]})
    return grow(1.5, {'name': 'chameleon', 'J': J, 'E': E, 'path': path, 'edge_bone': edge_bone, 'edge_region': edge_region, 'edge_flow': lambda a, b: 1, 'dorsal': lambda q, a, b: UP.copy(), 'bones': bones, 'pieces': pcs, 'parts': parts, 'marks': marks, 'torso': {'spine1', 'spine2'}, 'nose': (None, 0), 'anims': anims, 'ao_dist': .05, 'floor': None})


SPECS.update({'cat_adult': lambda: cat_spec(False), 'cat_kitten': lambda: cat_spec(True),
              'dog_adult': lambda: dog_spec(False, False), 'dog_adult_long': lambda: dog_spec(False, True),
              'dog_puppy': lambda: dog_spec(True, False), 'dog_puppy_long': lambda: dog_spec(True, True),
              'hamster': hamster_spec, 'snake': snake_spec, 'chameleon': chameleon_spec})
ALL = list(SPECS)


def preview(name, out_png, size=460):
    """quick Workbench pictures of a built pet, for checking shapes (tmp/pets/blender_*.png): the picker's view, the face, from above"""
    sc = pets_scene(); body = bpy.data.objects[name]
    for o in sc.objects: o.hide_render = o.type == 'MESH' and o is not body   # pets are all built at the origin
    cam = bpy.data.objects.get('pv_cam') or bpy.data.objects.new('pv_cam', bpy.data.cameras.new('pv_cam'))
    if cam.name not in sc.collection.objects: sc.collection.objects.link(cam)
    sc.camera = cam; sc.render.engine = 'BLENDER_WORKBENCH'; sh = sc.display.shading; sh.light = 'STUDIO'; sh.color_type = 'VERTEX'; sh.show_cavity = True; sc.render.resolution_x = sc.render.resolution_y = size
    bb = [body.matrix_world @ Vector(c) for c in body.bound_box]; mid = sum(bb, Vector()) / 8; rad = max((p - mid).length for p in bb); hb = bpy.data.objects[name + '_rig'].data.bones['head']; h = hb.head_local.lerp(hb.tail_local, .4); fd = (hb.tail_local - hb.head_local); fd.z = 0; fd.normalize(); R = lambda a: Matrix.Rotation(math.radians(a), 3, 'Z') @ fd; hr = (hb.tail_local - hb.head_local).length
    shots = []
    for i, (at, d, r) in enumerate(((mid, R(-52) + UP * .6, rad), (h, R(-35) + UP * .35, hr * 1.5), (mid, UP + fd * .02, rad))):
        cam.location = at + d.normalized() * r * 3.6; cam.rotation_euler = (at - cam.location).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = 60; cam.data.clip_start = .001; p = out_png.replace('.png', '_%d.png' % i); sc.render.filepath = p; bpy.ops.render.render(write_still=True); shots.append(p)
    return shots
