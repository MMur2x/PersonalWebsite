"""blender -b mayne-room_bake.blend --python detail_dump.py -- <out.bin>
Writes every visible mesh triangle of the room (modifiers applied, world space, in the site's axes: x, z, -y) with the
name of its ORIGINAL material and object, before export_room.py swaps materials for the baked atlases. detail_ids.mjs
reads it to give each vertex of room.glb a detail layer (linen, oak, nylon...) and a per-piece number.
File: 4-byte header length, JSON header {materials, objects, objdims, triangles}, then per triangle 9 float32
(three corners) and two uint16 (material index, object index)."""
import bpy, sys, json, struct, numpy as np
out = sys.argv[sys.argv.index('--') + 1]
dg = bpy.context.evaluated_depsgraph_get()
mats, objs, dims = [], [], []
P, M, O = [], [], []
for o in bpy.context.scene.objects:
    if o.type != 'MESH' or o.name.startswith('col_') or o.hide_render: continue
    e = o.evaluated_get(dg); me = e.to_mesh()
    if not me or not len(me.polygons): e.to_mesh_clear(); continue
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    v = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3)
    mw = np.array(o.matrix_world, np.float32); v = v @ mw[:3, :3].T + mw[:3, 3]
    v = np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)   # Blender Z-up -> the site's Y-up
    tri = np.empty(n * 3, np.int32); me.loop_triangles.foreach_get('vertices', tri)
    mi = np.empty(n, np.int32); me.loop_triangles.foreach_get('material_index', mi)
    slot = [ (s.material.name if s.material else '') for s in o.material_slots ] or ['']
    names = [slot[i] if i < len(slot) else '' for i in range(max(len(slot), 1))]
    for nm in names:
        if nm not in mats: mats.append(nm)
    gidx = np.array([mats.index(nm) for nm in names], np.uint16)
    oi = len(objs); objs.append(o.name)
    bb = v.max(0) - v.min(0); dims.append([round(float(x), 4) for x in bb])
    P.append(v[tri].reshape(-1, 9)); M.append(gidx[np.clip(mi, 0, len(names) - 1)]); O.append(np.full(n, oi, np.uint16))
    e.to_mesh_clear()
P = np.concatenate(P).astype(np.float32); M = np.concatenate(M).astype(np.uint16); O = np.concatenate(O).astype(np.uint16)
hdr = json.dumps({'materials': mats, 'objects': objs, 'objdims': dims, 'triangles': int(len(P))}).encode()
with open(out, 'wb') as f:
    f.write(struct.pack('<I', len(hdr))); f.write(hdr); f.write(P.tobytes()); f.write(M.tobytes()); f.write(O.tobytes())
print('DETAIL_DUMP', len(P), 'triangles', len(mats), 'materials', len(objs), 'objects', flush=True)
