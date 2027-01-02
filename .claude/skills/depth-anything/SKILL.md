---
name: depth-anything
description: Check that a 3D object in the room reads as solid and is lit like the room around it. Use whenever a 3D object is created, edited, moved or relit in the room (Blender models, pets, toys, furniture, anything added to the three.js scene), before calling it done. Also use when asked whether an object looks flat, floats, blends into the background, or looks pasted in.
---

# /depth-anything <object>

Two checks. An object needs both.

| Check | Answers | Does not answer |
|---|---|---|
| `tools/checks/look/depth.mjs` | does it look solid, separate from what is behind it, and standing on its surface? | **anything about light**. Never report a depth result as proof of lighting |
| `tools/checks/measure/light-match.mjs` | is it as bright, as warm and lit from the same side as the room, with a contact shadow, all day? | whether its shape is right |

## Run

```
cd tools/checks
npm ci                                    # once
node lib/serve.mjs 8800                   # leave running
node look/depth.mjs http://localhost:8800/PersonalWebsite/ <object>
node measure/light-match.mjs http://localhost:8800/PersonalWebsite/ <object>
```

One at a time (this PC has 12 GB of memory). About 20 s and 60 s.

`<object>`: `backpack`, `chair`, `mug`, `sneakers`, a pet (`cat`, `dog:puppy:long`, `snake:corn`), any object name in the scene,
or a box in metres `x0,y0,z0,x1,y1,z1`. Things merged into a bigger mesh get a line in `SHORT` in `lib/object.mjs`.
`--from=x,y,z` looks from a given place. `--ref=photo.jpg` (depth) adds a photo of the real thing and the model's estimate of
it: for anything organic, use one in a similar pose and compare the forms by eye.

Then **look at both pictures** (`tmp/depth/<object>-depth.png`, `tmp/light/<object>-light.png`) and **show the numbers and the
pictures in the report**. If one fails, fix the object and run both again.

The model is Depth Anything V2 **Small** (Apache-2.0), run on the processor by `@huggingface/transformers`, kept in the
git-ignored `tmp/depth-anything`. Do not swap in V2 Base, Large or Giant, or Depth Anything 3 Large or Giant: their licence is
non-commercial. Nothing of this ships to visitors. Its numbers are inverse distance with an unknown scale and offset: the script
fits them to the truth first. Never read them as metres.

## What a depth result means

| It says | Usually |
|---|---|
| FLAT (form or relief low) | the shading is too even, or the forms are wrong: more shape, darker creases, light from one side |
| MERGES (outline low) | same brightness as what is behind it, or no contact shadow |
| FLOATS (contact high) | no contact shadow, or a real gap: the script prints the real gap, so check that first |

## Limits, and where they come from

Measured on three objects whose light is baked and right (2 January 2027); the limit is the worst of the three with a little room.

| | Backpack | Desk chair | Desk mug | Limit |
|---|---|---|---|---|
| form (average of 3 angles) | .71 | .94 | .81 | at least .65 |
| relief | .91 | .93 | 1.28 | at least .8 |
| outline | 1.10 | .90 | 1.09 | at least .8 |
| contact step, % | 1.6 | -.6 | -.3 | at most 2.5 |
| real gap, mm | none | none | none | at most 5 |
| ratio, over all hours | .33 to .71 | 1.01 to 1.95 | .19 to .43 | .16 to 2.4 |
| steady (largest / smallest ratio) | 2.2 | 1.9 | 2.3 | at most 2.8 |
| colour | 1.05 to 1.18 | .67 to 1.19 | .84 to 1.04 | .6 to 1.35 |
| angle by day | 17 to 49 | 60 to 63 | 46 to 60 | at most 70 |
| contact shadow | .84 to .93 | .45 to .73 | .49 to .93 | at most .98 |
| blown out, % | 0 | 0 | 0 | at most 1 |
| crushed, % (lamps on / off) | 1 / 5 | 25 / 38 | 0 / 22 | at most 28 / 42 |

The ratio is wide because it depends on what the object stands on (the desk lamp shines straight onto the desk, not onto the
mug's side). For one object, **steady** is the telling number: it should follow the room from hour to hour. At night the angle is
printed but not judged: with the string lights and lamps on, the baked backpack itself is 139 degrees from `lightAt`.

## How to light a new object

The room has **no live lights**. Every still surface is lit by lightmaps baked in Blender, in four layers: `night`, `practical`
(floor lamp, LED strip, string lights), `desklamp` and `day`. **Do not add a three.js light**: nothing in the room reacts to one,
and the object would be the only thing it touches.

- **It stays still:** add it to the Blender scene and bake it with its area, in all four layers, as `tools/room-build/README.md`
  says. Then the things around it get its shadow and its bounced light too.
- **It moves or can be swapped** (a pet, a toy, the sneakers): light it in its own shader from `lightAt(P)` (which way the light
  comes from, its colour, the fill from above and below, whether the sun falls there) and `lightLevel()` (how bright), both in
  `tools/room-site/room/light-at.js`, the way `relight()` in `tools/room-site/play/pets.js` does. Give it a contact shadow that
  leans away from the light.
- **How bright by day:** `DAYL` in `light-at.js` holds the daylight level for two places only, the bed and the desk. Anywhere else
  needs its own value: run `light-match` with a few values and keep the one where the ratio stays steady.
  The sneakers on the rug are the example: `levels` in `tools/room-site/play/sneakers.js`, ratio 1.06 to 1.21, steady 1.1.

On a very dark surface (the navy rug) the numbers come from a second, eight times longer exposure; the script does this itself.
