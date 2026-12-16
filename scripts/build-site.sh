#!/usr/bin/env bash
# Assembles the static site into _site/ and refreshes prices.
# Used by GitHub Pages (.github/workflows/pages.yml) and Cloudflare Pages
# (build command: bash scripts/build-site.sh, output directory: _site).
set -euo pipefail
rm -rf _site
mkdir -p _site
cp -r index.html lib data reports icons manifest.webmanifest sw.js _site/
# give each deploy a fresh offline cache
sed -i "s/__BUILD__/$(date -u +%Y%m%d%H%M%S)/" _site/sw.js
node scripts/split-library.mjs _site/data
# Static hosts (Cloudflare, GitHub Pages) have no api/ functions: tell the app not to call them,
# and drop the full library.json (the app loads data/index.json plus data/notes/<id>.json).
sed -i 's#<head>#<head><meta name="static-host" content="1">#' _site/index.html
rm -f _site/data/library.json
if [ "${SKIP_PRICES:-}" != "1" ]; then
  node scripts/fetch-prices.mjs _site/data/prices || echo "Price refresh failed; keeping saved prices."
fi
node scripts/latest-prices.mjs _site/data
