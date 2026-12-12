#!/usr/bin/env bash
#
# BRAND-1. Regenerates every brand asset of the app from the invoices.ph
# brand kit: static fonts, logo files, launcher icons and launch images.
#
#   bash apps/mobile/tool/brand_assets.sh /path/to/invoices-ph-brand-kit
#
# Needs: uvx (fontTools and CairoSVG run through it), sips (macOS) and the
# cairo library (`brew install cairo`). Nothing here runs in CI or at build
# time, and the kit folder itself is never committed.
#
# What it writes is listed in apps/mobile/docs/brand.md. After a run, check
# the pictures by eye and run `flutter test test/brand_theme_test.dart`.

set -euo pipefail

KIT="$(cd "${1:?usage: brand_assets.sh <brand kit folder>}" && pwd)"
MOBILE="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
cd "$MOBILE"

CAIRO_LIB="${CAIRO_LIB:-$(brew --prefix cairo)/lib/libcairo.2.dylib}"

# --- Fonts: static instances. A variable font is never shipped, because
# --- Flutter's FontWeight does not drive the wght axis.
mkdir -p assets/fonts
instance() { # <variable font> <output> <axis limits...>
  local src="$1" out="$2"
  shift 2
  uvx --from fonttools fonttools varLib.instancer "$src" "$@" \
    --update-name-table -o "$out" >/dev/null 2>&1
}
INTER="$KIT/fonts/Inter-VariableFont_opsz,wght.ttf"
# opsz 14 is the axis default.
instance "$INTER" assets/fonts/Inter-Regular.ttf wght=400 opsz=14
instance "$INTER" assets/fonts/Inter-Medium.ttf wght=500 opsz=14
instance "$INTER" assets/fonts/Inter-SemiBold.ttf wght=600 opsz=14
instance "$INTER" assets/fonts/Inter-Bold.ttf wght=700 opsz=14
instance "$KIT/fonts/Parkinsans-VariableFont_wght.ttf" \
  assets/fonts/Parkinsans-Bold.ttf wght=700

# --- SVG to PNG. CairoSVG finds Homebrew's cairo through this shim.
cat >"$WORK/render.py" <<PY
import ctypes.util, sys
_find = ctypes.util.find_library
ctypes.util.find_library = lambda n: '$CAIRO_LIB' if 'cairo' in n else _find(n)
import cairosvg
src, out, size = sys.argv[1], sys.argv[2], int(sys.argv[3])
cairosvg.svg2png(url=src, write_to=out, output_width=size, output_height=size)
PY
render() { uvx --from cairosvg python "$WORK/render.py" "$@"; }
resize() { # <width> <source png> <output png>
  sips -s format png --resampleWidth "$1" "$2" --out "$3" >/dev/null
}

# --- Logo files for BrandLogo: 1x, 2.0x and 3.0x.
LOGOS="$KIT/logos/png-transparent"
for scale in 1 2 3; do
  dir=assets/brand
  [ "$scale" = 1 ] || dir="assets/brand/$scale.0x"
  mkdir -p "$dir"
  for treatment in full reversed; do
    resize $((240 * scale)) "$LOGOS/invoices-ph-horizontal-$treatment.png" \
      "$dir/logo_horizontal_$treatment.png"
    resize $((96 * scale)) "$LOGOS/invoices-ph-icon-$treatment.png" \
      "$dir/logo_icon_$treatment.png"
  done
  # Under 24 px: the simplified drawing of the favicon set.
  render "$KIT/favicons/favicon-16.svg" "$dir/logo_icon_small.png" $((24 * scale))
done

# --- Launcher sources. favicon.svg cuts the peso out with a <mask>, which
# --- CairoSVG drops (the receipt comes out blank). These draw the same
# --- shapes in forest over the mint receipt instead, in the mask's order.
mkdir -p assets/brand/launcher
python3 - "$KIT/favicons/favicon.svg" assets/brand/launcher <<'PY'
import re, sys
src = open(sys.argv[1]).read()
out = sys.argv[2]
FOREST, MINT = '#0b3c2f', '#eafbf1'
group = re.search(r'<g transform="([^"]*)">', src).group(1)
mask = re.search(r'<mask[^>]*>(.*?)</mask>', src, re.S).group(1)
cuts = re.findall(r'<path d="([^"]*)" fill="(#000|#fff)"/>', mask)
receipt = re.search(r'</defs><path d="([^"]*)"', src).group(1)
body = f'<path d="{receipt}" fill="{MINT}"/>' + ''.join(
    f'<path d="{d}" fill="{FOREST if c == "#000" else MINT}"/>' for d, c in cuts)
SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {0} {0}" width="{0}" height="{0}">{1}</svg>'
def tile(rx):
    return SVG.format(64, f'<rect width="64" height="64" rx="{rx}" fill="{FOREST}"/>'
                          f'<g transform="{group}">{body}</g>')
open(f'{out}/tile-rounded.svg', 'w').write(tile('12.80'))  # Android legacy
open(f'{out}/tile-square.svg', 'w').write(tile('0'))       # iOS (no alpha)
# Adaptive foreground on the 108 dp canvas. The receipt (70.84 x 98.24
# units) is 52 dp high: its diagonal, 64.1 dp, fits the 66 dp safe zone.
h = 52.0
s = h / 98.24
w = 70.84 * s
open(f'{out}/foreground.svg', 'w').write(SVG.format(
    108, f'<g transform="translate({(108 - w) / 2:.3f} {(108 - h) / 2:.3f}) scale({s:.5f})">{body}</g>'))
PY

# --- Android: legacy mipmaps, adaptive foreground, launch icon.
RES=android/app/src/main/res
android() { # <density> <legacy px> <foreground px> <launch icon width px>
  mkdir -p "$RES/mipmap-$1" "$RES/drawable-$1" "$RES/drawable-night-$1"
  render assets/brand/launcher/tile-rounded.svg "$RES/mipmap-$1/ic_launcher.png" "$2"
  render assets/brand/launcher/foreground.svg "$RES/mipmap-$1/ic_launcher_foreground.png" "$3"
  resize "$4" "$LOGOS/invoices-ph-icon-full.png" "$RES/drawable-$1/launch_icon.png"
  resize "$4" "$LOGOS/invoices-ph-icon-reversed.png" "$RES/drawable-night-$1/launch_icon.png"
}
android mdpi 48 108 72
android hdpi 72 162 108
android xhdpi 96 216 144
android xxhdpi 144 324 216
android xxxhdpi 192 432 288

# --- iOS: every AppIcon size from the square tile, without alpha.
render assets/brand/launcher/tile-square.svg "$WORK/tile-1024.png" 1024
uvx --from cairosvg python - "$WORK/tile-1024.png" \
  ios/Runner/Assets.xcassets/AppIcon.appiconset <<'PY'
import os, re, sys
from PIL import Image
src = Image.open(sys.argv[1]).convert('RGB')
for name in os.listdir(sys.argv[2]):
    m = re.match(r'Icon-App-([\d.]+)x[\d.]+@(\d)x\.png', name)
    if m:
        px = round(float(m.group(1)) * int(m.group(2)))
        src.resize((px, px), Image.LANCZOS).save(os.path.join(sys.argv[2], name), optimize=True)
PY
LAUNCH=ios/Runner/Assets.xcassets/LaunchImage.imageset
resize 72 "$LOGOS/invoices-ph-icon-full.png" "$LAUNCH/LaunchImage.png"
resize 144 "$LOGOS/invoices-ph-icon-full.png" "$LAUNCH/LaunchImage@2x.png"
resize 216 "$LOGOS/invoices-ph-icon-full.png" "$LAUNCH/LaunchImage@3x.png"

echo "Brand assets regenerated. Look at them, then: flutter test test/brand_theme_test.dart"
