#!/bin/sh
# Refreshes public/wakeboard from a folder holding the combined wakeboard page.
#   sh scripts/sync-wakeboard.sh /path/to/wake-game
# The source has index.html, shell.js, tricks.js, cable/ and boat/. This copies them, then adds what
# the site needs: a noindex tag, the favicon link, and a ?v= stamp so a deploy is not served stale
# (the CloudFront invalidation list does not cover /wakeboard/*).
set -e
SRC="${1:?usage: sync-wakeboard.sh <source folder>}"
DST="$(cd "$(dirname "$0")/.." && pwd)/public/wakeboard"
rm -rf "$DST"
mkdir -p "$DST/cable" "$DST/boat"
cp "$SRC/index.html" "$SRC/shell.js" "$SRC/tricks.js" "$DST/"
for f in index.html game.js physics.js rider-view.js touch.js water-fx.js; do cp "$SRC/cable/$f" "$DST/cable/$f"; done
for f in index.html game.js wake-core.js physics.js rider-view.js touch.js water-fx.js; do cp "$SRC/boat/$f" "$DST/boat/$f"; done

V="$(cd "$DST" && find . -type f | LC_ALL=C sort | xargs cat | sha256sum | cut -c1-8)"
grep -q "const STAMP = '';" "$DST/shell.js" || { echo "shell.js has no empty STAMP line to set" >&2; exit 1; }
sed -i.bak "s/const STAMP = '';/const STAMP = '?v=$V';/" "$DST/shell.js"
sed -i.bak -e "s/src=\"tricks.js\"/src=\"tricks.js?v=$V\"/" -e "s/src=\"shell.js\"/src=\"shell.js?v=$V\"/" "$DST/index.html"
for p in index.html cable/index.html boat/index.html; do
  sed -i.bak -e '/<meta name="claude:search"/d' \
    -e 's|<meta name="viewport"[^>]*>|&\n<meta name="robots" content="noindex">\n<link rel="icon" href="/favicon.svg">|' "$DST/$p"
done
find "$DST" -name '*.bak' -delete
echo "public/wakeboard refreshed, stamp $V"
