"""blender -b <bake .blend> --python atlas_flat.py -- <bake_dir> [group ...]
Evens out the colour atlases (<group>_alb.png, in place) where a material is one plain colour: the weave, felt or grain now
comes from the detail layers (detail_maps.mjs), and the faint leftover noise only cost download and broke up in the texture
compression (the desk mat's blue and black blotches). A region (one material on one object) is evened to its mean colour when
its spread is small; wood, floor, prints and anything with a picture keep their pixels."""
import bpy, sys, os, numpy as np
argv = sys.argv[sys.argv.index('--') + 1:]; BAKE, ONLY = argv[0], argv[1:]
exec(bpy.data.texts['mr_step5.py'].as_string())
KEEP = ('oak', 'floor', 'guitar', 'turntable_walnut', 'speaker_walnut', 'skate', 'area_rug', 'round_rug', 'poster', 'frame_art', 'sleeve', 'book', 'tapestry', 'cork', 'hamper', 'basketball', 'foliage')
MAXSTD = 9 / 255
def raster(idm, uv, val):
    n = idm.shape[0]; q = uv * n - .5
    x0, y0 = np.floor(q.min(0)).astype(int); x1, y1 = np.ceil(q.max(0)).astype(int)
    x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, n - 1), min(y1, n - 1)
    if x1 < x0 or y1 < y0: return
    X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1)); (ax, ay), (bx, by), (cx, cy) = q
    d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
    if abs(d) < 1e-9: return
    u = ((X - ax) * (cy - ay) - (cx - ax) * (Y - ay)) / d; v = ((bx - ax) * (Y - ay) - (X - ax) * (by - ay)) / d; e = .02 + 1.0 / max(np.sqrt(abs(d)), 1)
    m = (u >= -e) & (v >= -e) & (u + v <= 1 + e); idm[y0:y1 + 1, x0:x1 + 1][m] = val
for g, objs in lm_objects().items():
    path = os.path.join(BAKE, g + '_alb.png')
    if g in ('books', 'libbooks') or (ONLY and g not in ONLY) or not os.path.exists(path): continue
    im = bpy.data.images.load(path); n = im.size[0]; im.colorspace_settings.name = 'Non-Color'
    a = np.array(im.pixels[:], dtype=np.float32).reshape(n, n, 4); idm = np.zeros((n, n), np.int32); names = ['']
    for o in objs:
        me = o.data
        if 'LM' not in me.uv_layers: continue
        me.calc_loop_triangles(); uv = np.empty(len(me.loops) * 2, 'f'); me.uv_layers['LM'].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); ids = {}
        for t in me.loop_triangles:
            k = t.material_index
            if k not in ids: ids[k] = len(names); names.append(o.material_slots[k].material.name if k < len(o.material_slots) and o.material_slots[k].material else '')
            raster(idm, uv[list(t.loops)], ids[k])
    for _ in range(18):   # out into the gaps, as the bake's own margin
        for ax, s in ((0, 1), (0, -1), (1, 1), (1, -1)):
            r = np.roll(idm, s, ax); m = (idm == 0) & (r > 0); idm[m] = r[m]
    flat = []; order = np.argsort(idm.ravel(), kind='stable'); srt = idm.ravel()[order]; px = a.reshape(-1, 4)
    for i in range(1, len(names)):
        lo, hi = np.searchsorted(srt, [i, i + 1]); idx = order[lo:hi]
        if len(idx) < 4 or names[i].startswith(KEEP): continue
        c = px[idx, :3]; mean = (c ** 2.2).mean(0) ** (1 / 2.2); q = np.percentile(c, [10, 90], axis=0)
        if (q[1] - q[0]).max() > 2.56 * MAXSTD: continue
        px[idx, :3] = mean; flat.append(names[i])
    im.pixels = a.ravel(); im.filepath_raw = path; im.file_format = 'PNG'; im.save(); bpy.data.images.remove(im)
    print('FLAT', g, len(flat), 'of', len(names) - 1, 'regions,', round(os.path.getsize(path) / 1e6, 2), 'MB', flush=True)
