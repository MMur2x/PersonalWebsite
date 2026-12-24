#!/bin/bash
# The one bake after room_reach_edits.py (the walkway, the phone, the degree frame, the pinboard spots).
#   - the lamps layer ('practical') everywhere and for the plants' vertex light: the floor lamp, one of its lights, moved
#     from beside the closet to the front wall;
#   - every layer of the areas whose objects moved or that they shadowed: the right wall (guitar, amp, lamp, hamper and ball
#     are all in it), floor, walls, front wall, closet, bed (the guitar now stands at its foot), the left wall and the shelf
#     books (the degree frame is new geometry, and the left wall's surfaces are re-baked for its new UVs).
# The old EXRs (and the left wall's surface atlases) are moved to bake/bake_before_reach/ first, because the bake skips any
# piece that already exists. Nothing is deleted.
B="/c/Program Files/Blender Foundation/Blender 5.3/blender.exe"
A="/c/Users/Owner/Project_s/Code Projects/Portfolio Personal Website/art-source"
S="/c/Users/Owner/Project_s/Code Projects/Portfolio Personal Website/tools/room-build/pipeline/bake_all.py"
OUT="C:/Users/Owner/Project_s/Code Projects/Portfolio Personal Website/art-source/bake"
OLD="$A/bake/bake_before_reach"
PRACTICAL="walls floor desk deskwall window bed leftwall rightwall frontwall center books libbooks closet pinboard"
ALL_LAYERS="rightwall floor walls frontwall closet bed leftwall books"
mkdir -p "$OLD"
aside() { [ -f "$A/bake/$1" ] && mv "$A/bake/$1" "$OLD/"; }
for g in $PRACTICAL; do aside "${g}_lm_practical.exr"; done
for g in $ALL_LAYERS; do for L in night day desklamp; do aside "${g}_lm_${L}.exr"; done; done
for k in alb rough metal nrm; do aside "leftwall_${k}.png"; done
run() { "$B" -b "$A/mayne-room_bake.blend" --python "$S" -- "$OUT" "$1" "$2" >> "$A/bake/blender_stdout.txt" 2>&1 || echo "FAILED $1 $2" >> "$A/bake/bake_log.txt"; }
echo "REACH_BAKE_START $(date +%H:%M:%S)" >> "$A/bake/bake_log.txt"
run mat leftwall
for L in night day desklamp; do
  for g in $ALL_LAYERS; do [ -f "$A/bake/${g}_lm_${L}.exr" ] || run $L $g; done
done
for g in $PRACTICAL; do [ -f "$A/bake/${g}_lm_practical.exr" ] || run practical $g; done
run practical vertex
echo "REACH_BAKE_DONE $(date +%H:%M:%S)" >> "$A/bake/bake_log.txt"
