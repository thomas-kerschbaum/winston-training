#!/bin/bash
# Regenerate all app icons + the in-app profile picture from a source image.
# Usage:  ./build_icons.sh winston-source.png
# Requires macOS `sips` (built in). Produces a centered square crop at each size.
set -e
SRC="${1:-winston-source.png}"
if [ ! -f "$SRC" ]; then
  echo "Source image '$SRC' not found. Save your dog picture here first."
  exit 1
fi

# Determine the smaller side for a centered square crop.
W=$(sips -g pixelWidth "$SRC" | awk '/pixelWidth/{print $2}')
H=$(sips -g pixelHeight "$SRC" | awk '/pixelHeight/{print $2}')
SIDE=$(( W < H ? W : H ))
TMP="_square_tmp.png"
sips -s format png -c "$SIDE" "$SIDE" "$SRC" --out "$TMP" >/dev/null

gen () { sips -z "$1" "$1" "$TMP" --out "$2" >/dev/null && echo "wrote $2 ($1px)"; }

gen 400 winston.png            # in-app profile picture
gen 192 icon-192.png
gen 512 icon-512.png
gen 180 apple-touch-icon.png   # iOS home screen
gen 32  favicon-32.png

rm -f "$TMP"
echo "Done. Reload the app to see the new icons."
