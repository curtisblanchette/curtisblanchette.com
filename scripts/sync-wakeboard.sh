#!/bin/sh
# Refreshes public/wakeboard from a folder holding the combined wakeboard page.
#   sh scripts/sync-wakeboard.sh /path/to/wake-game
# The source has index.html, shell.js, tricks.js, releases.js, editor.js, cable/ and boat/. This copies them, then
# adds what the site needs: a noindex tag, the favicon link, and a ?v= stamp so a deploy is not served
# stale (the CloudFront invalidation list does not cover /wakeboard/*).
#
# Every deployment is a version. releases.js lists them newest first, and the game shows the newest
# entry's notes to a player until they acknowledge them. So before a deployment the first entry in the
# source's releases.js must have a date, and its number must be higher than the one already on the site.
set -e
SRC="${1:?usage: sync-wakeboard.sh <source folder>}"
DST="$(cd "$(dirname "$0")/.." && pwd)/public/wakeboard"
top() { node -e 'const fs=require("fs");const self={};eval(fs.readFileSync(process.argv[1],"utf8"));const r=self.WakeReleases[0];console.log(r.version+" "+(r.date||"-"))' "$1"; }
set -- $(top "$SRC/releases.js"); NEW="$1"; DATE="$2"
OLD="none"; [ -f "$DST/releases.js" ] && { set -- $(top "$DST/releases.js"); OLD="$1"; }
case "$NEW" in [0-9]*.[0-9]*.[0-9]*) ;; *) echo "releases.js: '$NEW' is not a version like 0.3.0" >&2; exit 1;; esac
[ "$DATE" != "-" ] || { echo "releases.js: version $NEW has no date yet. Set it to the day of this deployment." >&2; exit 1; }
if [ "$OLD" != "none" ] && [ "$(printf '%s\n%s\n' "$OLD" "$NEW" | sort -t. -k1,1n -k2,2n -k3,3n | tail -1)" != "$NEW" -o "$OLD" = "$NEW" ]; then
  [ "$OLD" = "$NEW" ] && [ "${SAME_VERSION:-}" = "1" ] || { echo "The site already has version $OLD and the source says $NEW. Add a new entry with a higher number to releases.js (or SAME_VERSION=1 to redo the same version before it is merged)." >&2; exit 1; }
fi
rm -rf "$DST"
mkdir -p "$DST/cable" "$DST/boat"
cp "$SRC/index.html" "$SRC/shell.js" "$SRC/tricks.js" "$SRC/releases.js" "$DST/"
[ -f "$SRC/editor.js" ] && cp "$SRC/editor.js" "$DST/"   # the park editor, loaded by index.html
for f in index.html game.js physics.js rider-view.js touch.js water-fx.js; do cp "$SRC/cable/$f" "$DST/cable/$f"; done
for f in index.html game.js wake-core.js physics.js rider-view.js touch.js water-fx.js; do cp "$SRC/boat/$f" "$DST/boat/$f"; done

V="$(cd "$DST" && find . -type f | LC_ALL=C sort | xargs cat | sha256sum | cut -c1-8)"
grep -q "const STAMP = '';" "$DST/shell.js" || { echo "shell.js has no empty STAMP line to set" >&2; exit 1; }
sed -i.bak "s/const STAMP = '';/const STAMP = '?v=$V';/" "$DST/shell.js"
sed -i.bak -e "s/src=\"tricks.js\"/src=\"tricks.js?v=$V\"/" -e "s/src=\"shell.js\"/src=\"shell.js?v=$V\"/" -e "s/src=\"releases.js\"/src=\"releases.js?v=$V\"/" -e "s/src=\"editor.js\"/src=\"editor.js?v=$V\"/" -e "s|src=\"cable/physics.js\"|src=\"cable/physics.js?v=$V\"|" "$DST/index.html"
for p in index.html cable/index.html boat/index.html; do
  sed -i.bak -e '/<meta name="claude:search"/d' \
    -e 's|<meta name="viewport"[^>]*>|&\n<meta name="robots" content="noindex">\n<link rel="icon" href="/favicon.svg">|' "$DST/$p"
done
find "$DST" -name '*.bak' -delete
echo "public/wakeboard refreshed: version $NEW ($DATE), was $OLD, stamp $V"
