# Room build pipeline (Blender → web)

Source files live in `art-source/` (git-ignored). These scripts turn `art-source/mayne-room_bake.blend` into the files in `assets/models/`.

| Folder | What is in it |
|---|---|
| `pipeline/` | the steps below, run from this folder: bake, export, lightmaps, compress, trim, inspect; `render_art.mjs` (artwork drawn in a browser: the phone's screen), `records_audio.py` (the record player's MP3s) |
| `pets/` | the pets: `pets_run.py` builds them in Blender (shapes in `pets_species.py`, the sculpting kit in `pets_sculpt.py`; `PREVIEW=1` writes pictures to `tmp/pets/`, `PETS_NOSAVE=1` leaves `pets.blend` alone), `pets_compress.mjs` makes `assets/models/pets/*.glb` |
| `sneakers/` | the pair of sneakers on the rug: `sneakers_run.py` sculpts one right shoe with the same kit as the pets and writes `art-source/sneakers/sneaker_raw.glb`; then, from `tools/checks`: `node ../room-build/pets/pets_compress.mjs ../../art-source/sneakers/sneaker_raw.glb ../../assets/models/sneaker.glb` (about 100 KB). The page mirrors it for the left |
| `edits/` | the scene edits of past rounds (`room_v2_edits.py` ... `room_reach_edits.py`, the closet, the records) and the bake scripts that went with them, kept as history |

The browser checks, measurements and screenshots are in `tools/checks/` (its own README).

| Step | Command | Output |
|---|---|---|
| Bake | `bash pipeline/run_bake.sh` (one Blender process per piece; skips finished pieces) | `art-source/bake/*_alb/rough/metal/nrm.png`, `*_lm_<layer>.exr`, plant vertex lighting saved in the .blend |
| Export | `blender -b mayne-room_bake.blend --python export_room.py -- <bake_dir> room_raw.glb` | raw GLB (~190 MB) + `mayne-room_export.blend` |
| Lightmaps | `blender -b <bake .blend> --python lm_convert.py -- <bake_dir> <lm_png_dir> [group,group]` | 8-bit PNG lightmaps + `manifest.json`; unlit texels filled, pillow and bag light smoothed |
| Compress | `node compress.mjs desktop\|mobile room_raw.glb <out.glb> <lm_png_dir> <lm_out_dir>` | `room.glb` / `room-mobile.glb`, KTX2 lightmaps |
| Even out | `blender -b <bake .blend> --python atlas_flat.py -- <bake_dir>` | plain-coloured regions of the colour atlases made flat (dark ones compressed into blotches) |
| Detail tiles | `node detail_maps.mjs <src_dir> <out_dir>` | `detail-512.webp` / `detail-256.webp`: 16 greyscale tiles (linen, oak, plaster...) |
| Detail numbers | `detail_dump.py`, then `node detail_ids.mjs dump.bin <in.glb> <out.glb> [--phone]` | the GLB with `_DETAIL` per vertex and the `extras.detail` table (how strong each material is) |
| Install | `node install.mjs <export_dir> <group,group>` | copies the models, tiles and those groups' lightmaps to `assets/models/`; other lightmaps stay untouched |
| Trim | `node trim.mjs <in.glb> <out.glb>` (also run inside compress.mjs) | drops ORM textures the site never reads and the light/camera helper empties, re-encoding nothing else |
| Check | `node inspect.mjs <file.glb>` | draw calls, triangles, texture memory, hotspot names |

## What is in `assets/models/`

- `room.glb`: desktop. 2K colour atlases, 258k triangles, 248k vertices, 101 meshes, 62 materials, 43 textures (85 MB once on the GPU), 8.2 MB (December 2026).
- `room-mobile.glb`: phones. 1K atlases, same geometry, 4.8 MB.
- Both are simplified with meshopt at ratio 0.5, error 0.0005 (`SIMPLIFY="ratio,error"` overrides it for A/B tests). Tested on the Intel Iris Xe: no visible loss in close-ups.
- Both have:
  - 156 draw calls, no live lights, no normal maps, no vertex normals on anything unlit;
  - KTX2 textures (`KHR_texture_basisu`) and meshopt geometry (`EXT_meshopt_compression`).
- `lightmaps/desktop/` (5.3 MB): 1024 px. `lightmaps/mobile/` (2.5 MB): 512 px.
  - 15 areas (bed, books, center, closet, desk, deskwall, floor, frontwall, leftwall, libbooks, outdoor, pinboard, rightwall, walls, window) × 4 lighting layers: `night`, `practical` (floor lamp + LED + fairy lights), `desklamp`, `day`.
  - Outdoor has no practical or desklamp layer.

## Scene edit scripts

- `edits/room_v2_edits.py`, `room_v3_edits.py` and `room_v4_edits.py` are run inside Blender on both `mayne-room.blend` and `mayne-room_bake.blend`: `exec(open(r'<path>', encoding='utf-8').read())`. They can be run again safely.
- Room v3:
  - the navy jacket on an oak hanger and the six-panel cap by the door;
  - 32-inch-class monitors (72 cm wide) on a dual arm, outer edges toed in 12.5°, with their lights, cables and `spot_monitor` moved to match;
  - the chair back reclined to 102° about its hinge, with `col_chair` refit;
  - squared sleeping pillows with an upright accent pillow;
  - warm bedding palette: sand duvet, oat pillowcases, ecru sheet, cognac throw, taupe headboard and a teal accent pillow.
- Room v4:
  - larger monitors: two 86.6 × 48.7 cm pictures (16:9, about 39-inch class, +20% each way), with the arm, lights, cables, note and `spot_monitor` moved to match; the desk lamp moved 17 cm left to clear them;
  - string lights all the way round the room just under the ceiling: one wire from a wall plug by the desk, 42 clips, 114 bulbs in a repeating red, amber, green, blue, pink sequence (`fairy_bulb_*` materials), swagged between clips and running flat over the window;
  - 18 area lights (`fairy_light_00`–`17`, one per wall segment between corners and openings) in the 'practical' layer, so the string tints the upper walls and ceiling at night;
  - the 'practical' layer bakes at 768 samples (`bake_all.py`) so the coloured glow is smooth.
- After running one, re-bake the areas it touched (v3: desk, deskwall, bed, frontwall; v4: 'practical' everywhere, plus every layer of desk, deskwall, walls and floor; run `make_lm` + `make_uvout` for the desk group first). The bake skips any lightmap that already exists, so move the old `*_lm_*.exr` files aside first.

- Play v1 (`room_play_edits.py`, run on both blends and saved; it also refreshes the blend's copy of `mr_step5.py`):
  - the wardrobe split into a carcass, a panel behind the doors (`closet_front`, drawn only while both doors are shut) and two doors, `closet_door_L` / `closet_door_R`, each with its origin on its hinge line (x 6.088, Blender y -3.770 / -4.930), three hinge knuckles and its handle; the back face of each door is its own object (`closet_door_*_in`, same pivot) so it can show only while open;
  - a modelled interior in a new `Closet` collection and lightmap group `closet` (512 px): back and side panels, a shelf at 1.70 m with folded clothes and a cardboard box, a steel rail with eight garments on wire hangers (shirts, tees, a flannel, a hoodie, a jacket), an orange shoebox and a pair of sneakers;
  - closet v2 (`closet_parts.py`, `room_closet_edits.py`, `bash run_closet.sh edit|bake|export`): the clothes rebuilt as seven slim draped garments on matching velvet hangers plus chinos over a bar, softer folded stacks, and three pairs of shoes (white low-tops, high-tops, brown boots); the closet group now bakes at 1024 px (`mr_step5.py`); the research is in `docs/research/closet.md`;
  - `bake_all.py` bakes the `closet` group with the doors hidden and the inside door faces turned open (100°), so the interior is lit as with the doors open; only this group was re-baked (all four layers).
- Reach (`room_reach_edits.py`, run on both blends and saved; one shared bake with `run_bake_reach.sh`, the old EXRs moved to `art-source/bake/bake_before_reach/`):
  - room to reach the record player and the guitar: the guitar (`guitar`, `col_guitar`) moved 1.17 m along the right wall to z 2.93, at the bed's foot, with the same lean; the amp (`guitar_amp`, `col_amp`) beside the wardrobe at z 3.42; the floor lamp (`floor_lamp`, `floor_lamp_bulb`, `L_floor_lamp`, `col_floor_lamp`), the hamper (`hamper`, `hamper_clothes`, `col_hamper`) and the ball (`basketball`, `col_basketball`) from in front of the closet to the front wall beside the room door (lamp x 4.0, hamper x 3.45, ball x 2.95, three.js coordinates). The right-wall walkway is 0.85 m wide from the bed's foot to the record player. Neither the amp nor the floor lamp had a cable to move (`cable_lamp` is the desk lamp's);
  - both closet doors still open to 110° clear: they swing out into the room from the hinge line (x 6.088), and the guitar and amp stand behind it (x 6.36 and up), while the right door stops 7 cm short of the sneaker boxes (`DOOR_MAX` in `tools/room-site/room/use.js`, 105°);
  - the phone's screen UVs along the phone's own axes, with `art-source/art/phone.png` drawn at the glass's proportions (`render_art.mjs phone`);
  - the degree (`diploma`, `diploma_glass`, `spot_diploma`) in a slim walnut frame (`frame_diploma` material) with a white mat, leaning on the shelf;
  - `spot_projects` at the top of the pinboard's frame (y 1.83) and `spot_pin1`–`4` on the four pinned cards.
- Export keeps `rubik`, `guitar`, the doors, their inside faces and `closet_front` as separate nodes (and merges their material slots that share a material). `compress.mjs` gives each of them a parent node at its Blender origin, because quantizing moves a mesh's origin to the middle of its bounds; the renderer rotates and lifts those parents.

## Export notes (room v2)

- Every baked object gets `lm_group` from its collection at export, so objects kept separate (hotspots such as `monitor`) never lose their lightmap.
- **Thin and tiny lightmap islands borrow light.** Islands under 8 texels long, or under 40 long and 2.5 wide (drawer handles, trims), bake badly: the baker shoots rays from texel centres that fall outside such faces, and they leak light (a drawer handle under the desk top saw the desk lamp directly and rendered white). The exporter points those faces at the nearest big face (16+ texels) that doesn't face away, for example the drawer front a handle is mounted on. Books are left alone: their spines are thin by nature and the gaps between them are real shading. The export log prints `BORROWED` counts per area.
- `?pm=512` on the site compares the pre-mix size (desktop default 1024, phones 512).

## Rules for the site code (Step 6)

1. **Loaders.**
   - GLTFLoader + `KTX2Loader` (basis transcoder) + `MeshoptDecoder`.
   - Pick `room-mobile.glb` on phones and low-memory devices.
2. **Which lightmap a mesh uses.**
   - Read `userData.lm_group`. For multi-material objects it sits on the **parent** Group, so walk up the parents.
   - Look up the group in `lightmaps/<profile>/manifest.json` → `groups[group][layer] = {file, scale}`.
3. **Lightmap decode.**
   - The files are linear-flagged KTX2 storing `(irradiance/scale)^(1/gamma)`; `manifest.json` has `gamma` (3.0 since room v2; 2.2 if missing) and each file's `scale` (99.5th percentile).
   - Gamma 3 spends more of the 256 levels, and less ETC1S error, on the shadows; the brightest 0.5% (bulbs, shades) clip.
   - Simplest: set `texture.colorSpace = SRGBColorSpace`, `texture.channel = 1`, `texture.flipY = false`, and `lightMapIntensity = scale * Math.PI`.
   - Exact: decode `pow(texel, gamma) * scale` in the shader.
4. **Mixing layers.** Final irradiance = `night + practical·a + desklamp·b`, with `day` used on its own. Do it in one `onBeforeCompile` shader that samples the layers on UV1.
5. **Plants** (`plant_corner`, `plant_left`, `shelf_succulent`) have no UV lightmap.
   - Their lighting is in vertex attributes `_lm_night/_lm_practical/_lm_desklamp/_lm_day`: normalized uint8, gamma 2.2.
   - The scales are in the GLB root extras, `vertexLightmapScale`.
   - Radiance = albedo × `pow(attr, 2.2)` × scale.
6. **Performance rules** (measured in `check.html`):
   - **No transmission glass:** it re-renders the whole scene every frame.
   - **No real-time lights or shadows:** all lighting is baked.
   - Leaves use alpha cutout (`MASK`), not blending.
   - Cap `renderer.setPixelRatio(Math.min(devicePixelRatio, 2))`, or 1.5 on mobile.
   - Load the `practical`, `desklamp` and `day` lightmaps after the first frame.
7. Cables have no lightmap. Give them a small constant ambient or emissive so they don't render pure black.
8. Hidden collision boxes are `col_*`; hotspot anchors are `spot_<name>` empties.

## The site renderer (Step 6)

Source: `tools/room-site/room.src.js` (three.js 0.170). Build: `cd tools/room-site && npm install && npm run build`. That writes `assets/js/room.js` and copies the KTX2 transcoder into `assets/vendor/basis/`.

What it does to run smoothly. Each item was measured on Intel Iris Xe:

- **Unlit materials.** Every non-glowing material becomes `MeshBasicMaterial` (albedo × baked light). No reflections; the PBR shader doubled the per-pixel cost.
- **Pre-mixed light.** Each area's night layers (night + lamps + desk lamp) are mixed into a 512 px half-float texture, so each pixel reads one lightmap.
  - It is re-mixed only after the lamps stop changing (0.3 s), two areas per frame. While lamps fade, those areas mix the layers per pixel instead (a second compiled shader, `MR_LIVE`).
  - Full day or full night is mixed in too. At dawn and dusk the difference is read straight from the daylight layer, so a moving sky never re-mixes.
  - Before Step 7 every light change re-mixed all 13 areas at once (about 40 ms on Iris Xe), which dropped dawn and dusk to 16 fps.
- **Night fill.** The bake leaves corners away from the lamps very dark. Night light below a reference level is raised along a curve (`?lift=strength,ref,gamma`, default `1,.9,.6`; `?lift=0,1,1` turns it off).
  - The mix pass also smooths each layer with a 4×4 box (`?lmblur=0` turns it off). Without it the fill shows the 4×4 blocks of the ETC1S compression.
- **Draw order.** The outdoor scenery and moon draw last, and the walls and floor after the furniture. The outdoor's 170 m bounds made three.js draw it first, which cost 3 ms a frame.
- **Front faces only** for opaque materials.
- **Low-power GPUs** (Intel, Mali, Adreno, PowerVR):
  - no MSAA, and a pixel ratio of at most 1.0 on laptops or 1.5 on phones;
  - adds `html.low-gpu`, which swaps frosted-glass panels for solid ones;
  - dynamic resolution while moving only, so the frame you stop on is sharp.
- **On-demand rendering.** Nothing draws while the view is still.

Debug switches (URL query):

| Switch | Effect |
|---|---|
| `?debug` | Exposes `window.__room` |
| `?room=mobile\|desktop` | Picks the model profile |
| `?gpu=low\|high` | Overrides the GPU detection |
| `?aa=0\|1` | Turns MSAA off or on |
| `?side=double` | Draws both faces of opaque materials |
| `?combine=0` | Mixes light per pixel instead of pre-mixing |
| `?lift=a,b,c` | Night fill curve |
| `?lmblur=0` | No smoothing in the mix pass |

`Room.bench(seconds)` returns measured frame times.

Things you can use (play v1): the closet doors (click, tap or Enter), the Rubik's cube, the guitar, the record player and the pet, all in walk mode only. Game code loads on first use: `assets/js/play-cube.js` and `play-guitar.js`, built from `tools/room-site/play/` by `npm run build`, which first turns the song transcriptions (`play/songs.src.js`) into chart files (`play/charts/*.json`). Unit tests: `npm test` in `tools/room-site`. In the browser: `node checks/play-check.mjs <url> [shotsDir] [--phone]` (doors, cube and its turn speed, guitar, Esc, the found counter, console errors), `node checks/landing-check.mjs <url> [shotsDir] [--phone]` (the landing page), `node checks/tryme-check.mjs <url> [shotsDir] [--phone]` (the Try me labels), `node measure/daynight.mjs <url>` (dawn and dusk), `node measure/download.mjs <url>` (bytes by kind). With `?debug`, `__room.setClock(h)` runs the sky from hour `h` and `__room.stats()` counts re-mixes.

No-WebGL / no-JavaScript fallback: `assets/images/room-still.webp` and `room-still-portrait.webp` are stills rendered from the live room at night (no interface): 22:30 with the desk lamp on, walk mode standing where the tour's first view stands, 1600 x 900 and 720 x 1599 webp. Re-render them if the room changes: `node look/stills.mjs <site url> <out dir>`. The link-preview picture `assets/images/og-room.jpg` comes from `node look/og-image.mjs http://127.0.0.1:8800/PersonalWebsite/index.html ../../assets/images/og-room.jpg --cam=4.9,1.9,4.95,2.9,0.45,0.2` (from the room door, the desk, window, bed and record player in view).

Lightmaps without mips (skills round): the site samples each lightmap at full size only, so `compress.mjs` writes new
ones without mip levels, and `node lm-strip-mips.mjs <dir> [...]` removes them from files already made (level 0 kept
byte for byte; it also updates the manifest's byte counts; safe to run twice). Bump `MV` in `tools/room-site/room/renderer.js` and the
preloads in `index.html` afterwards.

The cloth-draped closet is on the site since `?v=12` (closet only: `NAME=cloth_closet LMGROUPS=closet bash run_proposal.sh all`;
`NAME` picks the copy `art-source/proposals/mayne-room_<NAME>_bake.blend`, which must end in `_bake.blend`, and `LMGROUPS` the light groups baked fresh;
the duvet dip only with `PROPOSAL_DUVET=1`).
Proposals that are not on the site (skills round): `bash run_proposal.sh edit|bake|export|all` builds a cloth-draped
closet (`proposal_cloth.py`: each garment simulated as cloth with a graded pin along the hanger, its small parts
following through a Surface Deform) and a dip in the duvet under the pet, in `art-source/proposals/` with its own bake
folder `art-source/bake_proposal_cloth/` and export in `tmp/proposals/export/`. Only vertex positions change, so the
triangle counts and both UV layouts stay exactly the same. The real blends, `art-source/bake/` and `assets/` are never
touched; applying it is a copy of the exported files into `assets/models/` once approved.
