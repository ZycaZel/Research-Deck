#!/usr/bin/env bash
# Assembles the static site into _site/ and refreshes prices.
# Used by GitHub Pages (.github/workflows/pages.yml) and Cloudflare Pages
# (build command: bash scripts/build-site.sh, output directory: _site).
set -euo pipefail
rm -rf _site
mkdir -p _site
cp -r index.html lib data reports icons og manifest.webmanifest sw.js _site/
# give each deploy a fresh offline cache
sed -i "s/__BUILD__/$(date -u +%Y%m%d%H%M%S)/" _site/sw.js
node scripts/split-library.mjs _site/data
# "Famous investors" on every stock page: one small file per stock from data/wall and data/dated.json
node scripts/who.mjs _site/data || echo "Famous investors box failed."
# Static hosts (Cloudflare, GitHub Pages) have no api/ functions: tell the app not to call them,
# and drop the full library.json (the app loads data/index.json plus data/notes/<id>.json).
sed -i 's#<head>#<head><meta name="static-host" content="1">#' _site/index.html
# visitor counter on every report page (the app loads it from index.html)
for f in _site/reports/*.html; do sed -i 's#</body>#<script src="../lib/hit.js" defer></script></body>#' "$f"; done
# link-preview tags (pictures from scripts/og-cards.cjs)
node scripts/og-meta.mjs _site || echo "Link previews failed."
rm -f _site/data/library.json
if [ "${SKIP_PRICES:-}" != "1" ]; then
  node scripts/fetch-prices.mjs _site/data/prices || echo "Price refresh failed; keeping saved prices."
fi
node scripts/latest-prices.mjs _site/data
# Trend suite state and signals for every stock (reports/suite.html), from the prices just saved
node scripts/suite-signals.mjs _site/data || echo "Trend suite signals failed; keeping the saved file."
node scripts/desk-signals.mjs _site/data || echo "Desk scan signals failed; keeping the saved file."
node scripts/twins.mjs _site/data || echo "Chart twins failed."
node scripts/showcase2.mjs _site/data || echo "Showcase data (galaxy, crashes, mood, seasons, earnings shocks) failed; keeping the saved files."
node scripts/heartbeat.mjs _site/data || echo "Market heartbeat (RSP/SPY) failed; keeping the saved file."
node scripts/rules.mjs _site/data || echo "Rule scoreboard failed; keeping the saved file."
node scripts/patterns.mjs _site/data || echo "Pattern checker failed; keeping the saved file."
node scripts/insiders.mjs _site/data || echo "Insider data failed; keeping the saved file."
