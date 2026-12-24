# Builds the pets headless and saves art-source/pets.blend:
#   "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup --python tools/room-build/pets/pets_run.py -- cat_adult cat_kitten ...
# (no names: all of them). Raw GLBs go to art-source/pets/<name>_raw.glb; then `node pets_compress.mjs` for each.
import bpy, sys, os, time
HERE = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))   # tools/room-build/pets -> the repo
ART = os.path.join(REPO, 'art-source'); OUT = os.path.join(ART, 'pets'); BLEND = os.path.join(ART, 'pets.blend')
if os.path.exists(BLEND): bpy.ops.wm.open_mainfile(filepath=BLEND)
else:
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
g = {'__file__': os.path.join(HERE, 'pets_build.py')}
exec(open(os.path.join(HERE, 'pets_build.py'), encoding='utf-8').read(), g)
exec(open(os.path.join(HERE, 'pets_species.py'), encoding='utf-8').read(), g)
g['TEX_DIR'] = OUT
names = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
sc = g['pets_scene'](); sc.render.fps = 30
col = g['coll'](sc, 'PetsWork')
for name in names or g['ALL']:
    t = time.time()
    spec = g['SPECS'][name]()
    body, arm = g['build'](spec, col)
    tex = g['TEXTURES'][spec.get('tex', 'fur')]()
    ci, ni = g['save_maps'](spec.get('tex', 'fur'), *tex)
    mat = g['coat_material']('pet_coat_' + spec.get('tex', 'fur'), ci, ni)
    body.data.materials[0] = mat
    extra = tuple(bpy.data.objects[n] for n in spec.get('extra', ()))
    size = g['export'](body, arm, os.path.join(OUT, name + '_raw.glb'), extra)
    print('BUILT', name, size, 'bytes', round(time.time() - t, 1), 's', flush=True)
    if os.environ.get('PREVIEW'): g['preview'](name, os.path.join(REPO, 'tmp', 'pets', 'blender_' + name + '.png'))
bpy.ops.wm.save_as_mainfile(filepath=BLEND)
print('SAVED', BLEND, flush=True)
