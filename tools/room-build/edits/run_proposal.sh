#!/bin/bash
# PROPOSAL pipeline (cloth-draped closet garments + the duvet's dip under the pet), beside the real one: nothing here
# touches art-source/mayne-room*.blend, art-source/bake/ or assets/. Blender runs at Idle priority, one job at a time.
#   bash run_proposal.sh edit|bake|export|all
# edit:   copy mayne-room_bake.blend to art-source/proposals/ and run proposal_cloth.py on the copy (review renders in
#         tmp/proposals/renders-{before,after}/)
# bake:   a bake folder of its own (art-source/bake_proposal_cloth/) with every other area's files copied from bake/,
#         then the 'bed' and 'closet' groups baked fresh: surface atlases and all four light layers
# export: export, convert and compress through the normal pipeline into tmp/proposals/export/
B="/c/Program Files/Blender Foundation/Blender 5.3/blender.exe"
A="/c/Users/Owner/Project_s/Code Projects/Portfolio Personal Website/art-source"
H="/c/Users/Owner/Project_s/Code Projects/Portfolio Personal Website/tools/room-build"
# NAME picks the copy, bake folder and export folder (default: cloth); LMGROUPS the light groups baked fresh (default: bed closet)
NAME="${NAME:-cloth}"; LMGROUPS="${LMGROUPS:-bed closet}"
T="/c/Users/Owner/Project_s/Code Projects/Portfolio Personal Website/tmp/proposals${NAME#cloth}"
PB="$A/proposals/mayne-room_${NAME}_bake.blend"   # must end in _bake.blend: export_room.py saves its merged copy as *_export.blend
OUT="C:/Users/Owner/Project_s/Code Projects/Portfolio Personal Website/art-source/bake_proposal_$NAME"
idle() { "$@" & local pid=$!; sleep 2; for c in $(powershell -NoProfile -Command "(Get-Process blender,node -ErrorAction SilentlyContinue).Id"); do powershell -NoProfile -Command "try { (Get-Process -Id $c).PriorityClass='Idle' } catch {}" >/dev/null 2>&1; done; wait $pid; }
step="${1:-all}"
if [ "$step" = edit ] || [ "$step" = all ]; then
  mkdir -p "$A/proposals" "$T/renders-before" "$T/renders-after"
  cp "$A/mayne-room_bake.blend" "$PB"
  idle "$B" -b "$PB" --python "$H/edits/proposal_cloth.py" -- look "$T/renders-before" 2>&1 | grep -E "Error|Traceback"
  idle "$B" -b "$PB" --python "$H/edits/proposal_cloth.py" -- "$T/report.json" "$T/renders-after" 2>&1 | grep -E "PROPOSAL|Error|Traceback"
fi
if [ "$step" = bake ] || [ "$step" = all ]; then
  mkdir -p "$OUT"
  for f in "$A"/bake/*; do b=$(basename "$f"); [ -f "$f" ] || continue; g0=${b%%_*}; case " $LMGROUPS " in *" $g0 "*) continue;; esac; case "$b" in *.txt) ;; *) [ -f "$OUT/$b" ] || cp "$f" "$OUT/";; esac; done
  echo "PROPOSAL_BAKE_START $(date +%H:%M:%S)" >> "$OUT/bake_log.txt"
  for g in $LMGROUPS; do for st in mat night practical desklamp day; do
    idle "$B" -b "$PB" --python "$H/pipeline/bake_all.py" -- "$OUT" $st $g >> "$OUT/blender_stdout.txt" 2>&1 || echo "FAILED $st $g" >> "$OUT/bake_log.txt"
  done; done
  echo "PROPOSAL_BAKE_DONE $(date +%H:%M:%S)" >> "$OUT/bake_log.txt"
fi
if [ "$step" = export ] || [ "$step" = all ]; then
  X="$T/export"; mkdir -p "$X"
  idle "$B" -b "$PB" --python "$H/pipeline/export_room.py" -- "$OUT" "$X/room_raw.glb" > "$X/export_log.txt" 2>&1
  idle "$B" -b --factory-startup --python "$H/pipeline/lm_convert.py" -- "$OUT" "$X/lm_png" > "$X/lm_log.txt" 2>&1
  cd "$H/pipeline" && for t in desktop mobile; do
    g=room.glb; [ $t = mobile ] && g=room-mobile.glb
    rm -rf "$X/lm_$t"
    idle node compress.mjs $t "$X/room_raw.glb" "$X/$g" "$X/lm_png" "$X/lm_$t" > "$X/compress_$t.txt" 2>&1
  done
  ls -la "$X"
fi
