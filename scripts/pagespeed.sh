#!/usr/bin/env bash
# Local Lighthouse/PageSpeed run for the hero page (mobile + desktop).
# Serves viewer/ with scripts/hero_server.py (gzip + charset) if no server is up.
# Usage: bash scripts/pagespeed.sh [url] [report-prefix]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
URL="${1:-http://localhost:8765/hero.html?nodevtools=1&intro=1&entry=portal}"
PREFIX="${2:-pagespeed}"
OUT_DIR="$ROOT/docs/qa"
mkdir -p "$OUT_DIR"
SERVER_PID=""
cleanup() { if [ -n "$SERVER_PID" ]; then kill "$SERVER_PID" 2>/dev/null || true; fi; }
trap cleanup EXIT
if [[ "$URL" == http://localhost:8765/* || "$URL" == http://127.0.0.1:8765/* ]]; then
  if ! curl -sfI "$URL" >/dev/null 2>&1; then
    python3 "$ROOT/scripts/hero_server.py" >/dev/null 2>&1 &
    SERVER_PID=$!
    for _ in $(seq 1 40); do
      curl -sfI "$URL" >/dev/null 2>&1 && break
      sleep 0.15
    done
  fi
fi
CHROME="${CHROME_PATH:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
FLAGS="--headless=new --no-sandbox --enable-gpu --ignore-gpu-blocklist"
COMMON=(--only-categories=performance,accessibility,best-practices,seo --quiet --chrome-flags="$FLAGS")
if [ -x "$CHROME" ]; then COMMON+=(--chrome-path="$CHROME"); fi
echo "▸ Lighthouse mobile: $URL"
npx -y lighthouse@12.8.2 "$URL" "${COMMON[@]}" --form-factor=mobile \
  --output=json --output-path="$OUT_DIR/${PREFIX}-mobile.json" >/dev/null
echo "▸ Lighthouse desktop: $URL"
npx -y lighthouse@12.8.2 "$URL" "${COMMON[@]}" --preset=desktop \
  --output=json --output-path="$OUT_DIR/${PREFIX}-desktop.json" >/dev/null
node - "$OUT_DIR/${PREFIX}-mobile.json" "$OUT_DIR/${PREFIX}-desktop.json" <<'NODE'
const fs = require('node:fs')
const keys = ['first-contentful-paint', 'largest-contentful-paint', 'total-blocking-time', 'cumulative-layout-shift', 'speed-index', 'interactive']
for (const file of process.argv.slice(2)) {
  const d = JSON.parse(fs.readFileSync(file, 'utf8'))
  const label = file.includes('mobile') ? 'mobile' : 'desktop'
  console.log(`\n${label}: ${file}`)
  console.log('  scores:', Object.entries(d.categories).map(([k, v]) => `${k}=${Math.round(v.score * 100)}`).join('  '))
  console.log('  metrics:', keys.map((k) => `${k}=${d.audits[k]?.displayValue}`).join('  '))
}
NODE
