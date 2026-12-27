#!/bin/bash
# Realistic textures round: scene -> assets/models. One heavy job at a time; stops at the first failure.
#   bash run_textures.sh bake|export|detail|all
# bake:   colour atlases of the areas with wood, from proposals/mayne-room_textures_bake.blend (room_textures_edits.py already
#         run on it), then the plain regions evened out (atlas_flat.py). The light layers are the ones already baked.
# export: raw GLB, lightmaps, compression, into tmp/textures/export/
# detail: the tiles (detail_maps.mjs) and the per-vertex detail numbers (detail_ids.mjs), into the same folder.
# Then, from pipeline/: node install.mjs ../../../tmp/textures/export bed,window,frontwall,desk,outdoor
set -e -o pipefail
B="/c/Program Files/Blender Foundation/Blender 5.3/blender.exe"
R="C:/Users/Owner/Project_s/Code Projects/Portfolio Personal Website"
S="$R/art-source/proposals/mayne-room_textures_bake.blend"; OUT="$R/art-source/bake_textures"; P="$R/tools/room-build/pipeline"; X="$R/tmp/textures/export"
mkdir -p "$X"; step="${1:-all}"
if [ "$step" = bake ] || [ "$step" = all ]; then
  for g in rightwall desk bed leftwall window pinboard center frontwall deskwall; do rm -f "$OUT/${g}_alb.png"; "$B" -b "$S" --python "$P/bake_all.py" -- "$OUT" mat $g | grep -E "PIECE_DONE|Error"; done
  "$B" -b "$S" --python "$P/atlas_flat.py" -- "$OUT" | grep -E "FLAT|Error"
fi
if [ "$step" = export ] || [ "$step" = all ]; then
  "$B" -b "$S" --python "$P/export_room.py" -- "$OUT" "$X/room_raw.glb" > "$X/export_log.txt" 2>&1; grep -E "BORROWED|EXPORTED|Error" "$X/export_log.txt"
  "$B" -b "$S" --python "$P/lm_convert.py" -- "$OUT" "$X/lm_png" > "$X/lm_log.txt" 2>&1; grep -E "LM_DONE|Error" "$X/lm_log.txt"
  cd "$P"; for t in desktop mobile; do
    g=room_plain.glb; [ $t = mobile ] && g=room-mobile_plain.glb
    rm -rf "$X/lm_$t"; node compress.mjs $t "$X/room_raw.glb" "$X/$g" "$X/lm_png" "$X/lm_$t" > "$X/compress_$t.txt" 2>&1; grep -E "glbMB|LIGHTMAPS" "$X/compress_$t.txt"
  done
fi
if [ "$step" = detail ] || [ "$step" = all ]; then
  cd "$P"
  "$B" -b "$S" --python detail_dump.py -- "$X/dump.bin" | grep -E "DUMP|Error" || true
  node detail_maps.mjs "$R/art-source/detail-src" "$X" | grep KB
  node detail_ids.mjs "$X/dump.bin" "$X/room_plain.glb" "$X/room.glb"
  node detail_ids.mjs "$X/dump.bin" "$X/room-mobile_plain.glb" "$X/room-mobile.glb" --phone
fi
echo RUN_TEXTURES_DONE "$step"
