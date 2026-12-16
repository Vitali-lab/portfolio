#!/usr/bin/env bash
# Bundles three.js r170 + GLTFLoader + RoomEnvironment + MeshoptDecoder into one
# minified ES module: viewer/vendor/hero3d.js (single request for the hero page).
# Raw files stay in viewer/vendor/three/ for viewer/index.html.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cat > "$TMP/entry.js" <<ENTRY
export * from 'three';
export { GLTFLoader } from '$ROOT/viewer/vendor/three/addons/loaders/GLTFLoader.js';
export { RoomEnvironment } from '$ROOT/viewer/vendor/three/addons/environments/RoomEnvironment.js';
export { MeshoptDecoder } from '$ROOT/viewer/vendor/three/addons/libs/meshopt_decoder.module.js';
ENTRY
npx -y esbuild@0.25.0 "$TMP/entry.js" \
  --bundle --format=esm --minify --target=es2020 --legal-comments=eof \
  --alias:three="$ROOT/viewer/vendor/three/three.module.min.js" \
  --outfile="$ROOT/viewer/vendor/hero3d.js"
ls -lh "$ROOT/viewer/vendor/hero3d.js"
