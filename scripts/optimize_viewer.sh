#!/usr/bin/env bash
# Builds lightweight viewer/*.glb assets from the source models.
# Sources stay untouched: exports/mascot_rigged.glb + assets/*.glb.
# Output uses meshopt geometry compression + WebP textures; hero.html loads
# MeshoptDecoder from ./vendor/three/addons/libs/.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GT=(npx -y @gltf-transform/cli@4.5.1)
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

log() { printf '\n▸ %s\n' "$1"; }

# Mascot desktop: keep the full 247k-triangle mesh and the original 2K WebP maps
# (no triangle reduction, no texture recompression); only meshopt packs the buffers.
log "mascot.glb (desktop: full 247k geometry + original 2K maps)"
"${GT[@]}" meshopt "$ROOT/exports/mascot_rigged.glb" "$ROOT/viewer/mascot.glb" --level high

# Mascot phones: 50% triangle simplification (still the sharp original 2K maps),
# visually indistinguishable at phone size with much less vertex work.
log "mascot-mobile.glb (phone: 50% geometry + original 2K maps)"
"${GT[@]}" simplify "$ROOT/exports/mascot_rigged.glb" "$TMP/mascot-mobile-s.glb" --ratio 0.5 --error 0.0003
"${GT[@]}" meshopt "$TMP/mascot-mobile-s.glb" "$ROOT/viewer/mascot-mobile.glb" --level high

# Phone: 84k → ~8k triangles, 512px WebP textures.
log "phone.glb"
"${GT[@]}" simplify "$ROOT/assets/phone.glb" "$TMP/phone-s.glb" --ratio 0.1 --error 0.002
"${GT[@]}" resize "$TMP/phone-s.glb" "$TMP/phone-r.glb" --width 512 --height 512
"${GT[@]}" webp "$TMP/phone-r.glb" "$TMP/phone-w.glb" --quality 80
"${GT[@]}" meshopt "$TMP/phone-w.glb" "$ROOT/viewer/phone.glb" --level high

# Portal: 287k → ~23k triangles, 512px WebP texture.
log "portal.glb"
"${GT[@]}" simplify "$ROOT/assets/portal.glb" "$TMP/portal-s.glb" --ratio 0.08 --error 0.002
"${GT[@]}" webp "$TMP/portal-s.glb" "$TMP/portal-w.glb" --quality 85
"${GT[@]}" meshopt "$TMP/portal-w.glb" "$ROOT/viewer/portal.glb" --level high

# Portal gun: 6k triangles, 512px WebP texture.
log "portal_gun.glb"
"${GT[@]}" resize "$ROOT/assets/portal_gun.glb" "$TMP/gun-r.glb" --width 512 --height 512
"${GT[@]}" webp "$TMP/gun-r.glb" "$TMP/gun-w.glb" --quality 82
"${GT[@]}" meshopt "$TMP/gun-w.glb" "$ROOT/viewer/portal_gun.glb" --level high

# Red button: 512px WebP textures.
log "red_button.glb"
"${GT[@]}" resize "$ROOT/assets/red_button.glb" "$TMP/btn-r.glb" --width 512 --height 512
"${GT[@]}" webp "$TMP/btn-r.glb" "$TMP/btn-w.glb" --quality 82
"${GT[@]}" meshopt "$TMP/btn-w.glb" "$ROOT/viewer/red_button.glb" --level high

# Armchair (idle sofa story): 41k → ~10k triangles.
log "sofa_chair.glb"
"${GT[@]}" simplify "$ROOT/assets/sofa_chair.glb" "$TMP/chair-s.glb" --ratio 0.25 --error 0.002
"${GT[@]}" meshopt "$TMP/chair-s.glb" "$ROOT/viewer/sofa_chair.glb" --level high

# Big couch (restored TV scene): 512px WebP textures.
log "sofa.glb"
"${GT[@]}" resize "$ROOT/assets/sofa.glb" "$TMP/sofa-r.glb" --width 512 --height 512
"${GT[@]}" webp "$TMP/sofa-r.glb" "$TMP/sofa-w.glb" --quality 80
"${GT[@]}" meshopt "$TMP/sofa-w.glb" "$ROOT/viewer/sofa.glb" --level high

# Wall TV: tiny already, still meshopt-compressed.
log "tv.glb"
"${GT[@]}" meshopt "$ROOT/assets/tv.glb" "$ROOT/viewer/tv.glb" --level high

printf '\nReady:\n'
ls -lh "$ROOT"/viewer/*.glb
