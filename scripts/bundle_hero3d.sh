#!/usr/bin/env bash
# Bundles three.js r170 + GLTFLoader + RoomEnvironment + MeshoptDecoder into one
# minified ES module: viewer/vendor/hero3d.js (single request for the hero page).
# Raw files stay in viewer/vendor/three/ for viewer/index.html.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
# Export only the THREE.* symbols hero.html actually uses, so esbuild tree-shakes
# the rest of three.js (keeps the single-file bundle smaller and faster to parse).
NAMES="$(grep -o 'THREE\.[A-Za-z0-9_]*' "$ROOT/viewer/hero.html" | sed 's/^THREE\.//' | sort -u | paste -sd, -)"
{
  printf "export { %s } from 'three';\n" "$NAMES"
  echo "export { GLTFLoader } from '$ROOT/viewer/vendor/three/addons/loaders/GLTFLoader.js';"
  echo "export { RoomEnvironment } from '$ROOT/viewer/vendor/three/addons/environments/RoomEnvironment.js';"
  echo "export { MeshoptDecoder } from '$ROOT/viewer/vendor/three/addons/libs/meshopt_decoder.module.js';"
} > "$TMP/entry.js"
npx -y esbuild@0.25.0 "$TMP/entry.js" \
  --bundle --format=esm --minify --target=es2020 --legal-comments=eof \
  --alias:three="$ROOT/viewer/vendor/three/three.module.min.js" \
  --sourcemap=linked --sources-content=false \
  --outfile="$ROOT/viewer/vendor/hero3d.js"
ls -lh "$ROOT/viewer/vendor/hero3d.js"
