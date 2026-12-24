#!/bin/bash
# Closet v2 (room_closet_edits.py): edit both blends, then re-bake ONLY the 'closet' group: its surface atlases (mat) and
# all four lighting layers, as bake_all.py does (the interior baked with the doors open). The closet's old atlases and
# EXRs are moved to bake/bake_before_closet/ first, because the bake skips any piece that already exists. Nothing is
# deleted. Blender runs at Idle priority so the desktop stays responsive.
B="/c/Program Files/Blender Foundation/Blender 5.3/blender.exe"
A="/c/Users/Owner/Project_s/Code Projects/Portfolio Personal Website/art-source"
H="/c/Users/Owner/Project_s/Code Projects/Portfolio Personal Website/tools/room-build"
OUT="C:/Users/Owner/Project_s/Code Projects/Portfolio Personal Website/art-source/bake"
OLD="$A/bake/bake_before_closet"
idle() { "$@" & local pid=$!; powershell -NoProfile -Command "try { (Get-Process -Id (Get-CimInstance Win32_Process -Filter 'ParentProcessId=$pid' | Select-Object -First 1).ProcessId).PriorityClass='Idle' } catch {}; try { (Get-Process -Id $pid).PriorityClass='Idle' } catch {}" >/dev/null 2>&1; for c in $(powershell -NoProfile -Command "(Get-Process blender -ErrorAction SilentlyContinue).Id"); do powershell -NoProfile -Command "(Get-Process -Id $c).PriorityClass='Idle'" >/dev/null 2>&1; done; wait $pid; }
step="${1:-all}"
if [ "$step" = edit ] || [ "$step" = all ]; then
  for f in mayne-room.blend mayne-room_bake.blend; do
    idle "$B" -b "$A/$f" --python "$H/edits/room_closet_edits.py" -- save 2>&1 | grep -E "^CLOSET|Error|Traceback|line [0-9]+" | tee -a "$A/bake/closet_edit_log.txt"
  done
fi
if [ "$step" = bake ] || [ "$step" = all ]; then
  mkdir -p "$OLD"
  # the first run keeps the pre-closet files in $OLD; later runs park the previous closet bake in bake_closet_prev/ so the
  # baseline is never overwritten
  P="$OLD"; [ -f "$OLD/closet_lm_night.exr" ] && P="$A/bake/bake_closet_prev" && mkdir -p "$P"
  for k in alb rough metal nrm orm; do [ -f "$A/bake/closet_$k.png" ] && mv -f "$A/bake/closet_$k.png" "$P/"; done
  for L in night practical desklamp day; do [ -f "$A/bake/closet_lm_$L.exr" ] && mv -f "$A/bake/closet_lm_$L.exr" "$P/"; done
  echo "CLOSET_BAKE_START $(date +%H:%M:%S)" >> "$A/bake/bake_log.txt"
  for st in mat night practical desklamp day; do
    idle "$B" -b "$A/mayne-room_bake.blend" --python "$H/pipeline/bake_all.py" -- "$OUT" $st closet >> "$A/bake/blender_stdout.txt" 2>&1 || echo "FAILED $st closet" >> "$A/bake/bake_log.txt"
  done
  echo "CLOSET_BAKE_DONE $(date +%H:%M:%S)" >> "$A/bake/bake_log.txt"
fi
if [ "$step" = export ] || [ "$step" = all ]; then
  # Export, convert and compress through the normal pipeline into tmp/closet/export/ (git-ignored). Copy to assets/ by
  # hand after checking with inspect.mjs and qa/glb-deep.mjs.
  X="$A/../tmp/closet/export"; mkdir -p "$X"
  idle "$B" -b "$A/mayne-room_bake.blend" --python "$H/pipeline/export_room.py" -- "$OUT" "$X/room_raw.glb" > "$X/export_log.txt" 2>&1
  idle "$B" -b --factory-startup --python "$H/pipeline/lm_convert.py" -- "$OUT" "$X/lm_png" > "$X/lm_log.txt" 2>&1
  cd "$H/pipeline" && for t in desktop mobile; do
    g=room.glb; [ $t = mobile ] && g=room-mobile.glb
    rm -rf "$X/lm_$t"   # compress.mjs keeps a lightmap that already exists, so start clean
    idle node compress.mjs $t "$X/room_raw.glb" "$X/$g" "$X/lm_png" "$X/lm_$t" > "$X/compress_$t.txt" 2>&1
  done
  ls -la "$X"
fi
