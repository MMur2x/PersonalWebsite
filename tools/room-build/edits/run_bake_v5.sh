#!/bin/bash
# v5: bakes only what room_v5_edits.py touched: the new pinboard (surfaces + four light layers), the window area (the photo
# moved in front of its frame board) and the walls (the board's contact shadow on the left wall). Old EXRs were moved to bake_pre_v5/.
B="/c/Program Files/Blender Foundation/Blender 5.3/blender.exe"
A="/c/Users/Owner/Project_s/Code Projects/Portfolio Personal Website/art-source"
S="/c/Users/Owner/Project_s/Code Projects/Portfolio Personal Website/tools/room-build/pipeline/bake_all.py"
OUT="C:/Users/Owner/Project_s/Code Projects/Portfolio Personal Website/art-source/bake"
run() { "$B" -b "$A/mayne-room_bake.blend" --python "$S" -- "$OUT" "$1" "$2" >> "$A/bake/blender_stdout.txt" 2>&1 || echo "FAILED $1 $2" >> "$A/bake/bake_log.txt"; }
run mat pinboard
for g in pinboard window walls; do
  for L in night day practical desklamp; do
    if [ -f "$A/bake/${g}_lm_${L}.exr" ]; then continue; fi
    run $L $g
  done
done
echo V5_BAKE_DONE >> "$A/bake/bake_log.txt"
