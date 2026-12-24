# Changes on closet-cloth since `before-closet-cloth`

"Undo change" resets closet-cloth to tag `before-closet-cloth` (the shipped room before this, `?v=11`).

## C1. The closet's clothes hang as cloth

The eight garments on the closet rail (denim jacket, bomber, hoodie, knit, tee, two oxford shirts, chinos) were simulated as
cloth in Blender. Each is pinned along the shoulder line where its hanger holds it, with gravity and self-collision on. Its
small parts (plackets, zips, pockets, cords, buttons) follow the cloth, so nothing comes adrift. Only vertex positions moved:
the faces, both UV layouts and the materials are unchanged. Garments moved at most 4.4 cm (the denim jacket's hem), and
about 1 mm on average. The duvet dip from the skills-round proposal was left out, because pets lie on top of the bed.

Only the `closet` light group was re-baked (all four layers, the same sizes and samples as `bake_all.py`). The other 14 groups
keep the lightmaps that are live now, byte for byte. The new closet light scales are within 5% of the old ones.

| | before (`?v=11`) | after (`?v=12`) |
|---|---|---|
| room.glb / room-mobile.glb | 8.17 MB / 4.80 MB | 8.19 MB / 4.83 MB |
| closet lightmaps, desktop / phone | 524 KB / 211 KB | 525 KB / 210 KB |
| closet_interior triangles | 29,814 | 33,950 (+4,136) |
| doors open, desktop: frame time, draw calls, triangles in view | 16.65 ms, 25, 95,092 | 16.65 ms, 25, 99,228 |
| draw calls in room.glb | 156 | 156 |

The closet still lazy-loads: its lightmaps are not in the first download and load when you walk up to it.

Checks: closet-check 7/7 desktop (before and after) and 7/7 phone, play-check 40/40, pets-check 41/41, exit-check 8/8,
`npm test` 63/63. Screenshots, night and day (the wide view, the rail, the left of the rail, the shelf, the floor and the
shoes), in `tmp/closet-cloth/closet-*-{before,after}-desk.png`.

Pipeline: `NAME=cloth_closet LMGROUPS=closet bash tools/room-build/run_proposal.sh all`. The copy is
`art-source/proposals/mayne-room_cloth_closet_bake.blend`, and its bake folder is `art-source/bake_proposal_cloth_closet/`.
Two fixes in the runner:
- the light-group variable was `GROUPS`, which bash reserves (the group IDs of the user), so it is now `LMGROUPS`;
- the copy's name must end in `_bake.blend`, because `export_room.py` saves its merged copy as `*_export.blend` by replacing
  that ending, and otherwise it wrote over the copy itself.

Only the closet's lightmaps, their manifest entries and the two room models were copied into `assets/models/`. `MV` is now `?v=12`.
