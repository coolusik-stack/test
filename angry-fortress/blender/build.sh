#!/bin/sh
# Rebuilds every 3D model and picture of the game from the scripts in this folder.
#   python3.13 -m venv .venv && .venv/bin/pip install bpy scikit-image pillow      (Blender as a module)
#   npm i --prefix .pack @gltf-transform/core @gltf-transform/functions @gltf-transform/extensions sharp
#   PY=.venv/bin/python PACK=.pack ./build.sh            about 10 minutes on 4 cores
set -e
cd "$(dirname "$0")"
PY=${PY:-python3}; PACK=${PACK:-.pack}; export BLENDER_TMP=${BLENDER_TMP:-/tmp/dotori-blender}
run() { echo "$1" | xargs -P 4 -I{} sh -c "$PY {} > /dev/null"; }
run "squirrel.py tori
squirrel.py dart
squirrel.py bambo
gear.py hats
gear.py cart
gear.py nuts
blocks.py blocks
blocks.py props
nature.py trees
nature.py plants
nature.py rocks
nature.py isles
nature.py crowns
textures.py leaves
textures.py ground
textures.py clouds
textures.py puffs"
cp pack.mjs "$PACK/pack.mjs"
node "$PACK/pack.mjs" ../assets/3d "$BLENDER_TMP"/glb/*.glb
