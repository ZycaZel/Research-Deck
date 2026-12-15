#!/usr/bin/env bash
# Assembles the static site into _site/ and refreshes prices.
# Used by GitHub Pages (.github/workflows/pages.yml) and Cloudflare Pages
# (build command: bash scripts/build-site.sh, output directory: _site).
set -euo pipefail
rm -rf _site
mkdir -p _site
cp -r index.html lib data reports _site/
node scripts/split-library.mjs _site/data
if [ "${SKIP_PRICES:-}" != "1" ]; then
  node scripts/fetch-prices.mjs _site/data/prices || echo "Price refresh failed; keeping saved prices."
fi
