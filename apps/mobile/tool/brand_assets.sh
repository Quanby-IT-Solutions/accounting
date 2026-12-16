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
# BRAND-2: a fixed "modified" date in the fonts, so a re-run gives the same
# bytes (1 December 2026, the kit's month).
export SOURCE_DATE_EPOCH=1796083200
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
# BRAND-2: the bowl of the peso starts exactly where the stem ends, and two
# antialiased edges on one line leave a hairline of mint. Start the bowl
# half a unit inside the stem instead; the stem covers the overlap.
bowl = 'M 23.910 15.860 L 39.320 15.860 A 21.910 21.910 0 0 1 39.320 59.680 L 23.910 59.680 Z'
assert cuts[1] == (bowl, '#000'), 'favicon.svg changed: check the peso bowl'
cuts[1] = (bowl.replace('M 23.910 15.860', 'M 23.410 15.930').replace('L 23.910 59.680', 'L 23.410 59.680'), '#000')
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
# BRAND-2. Android 12+ splash icon on its 288 dp canvas. The receipt is
# 140 dp high: its diagonal, 172.6 dp, fits the 192 dp circle the system
# keeps for an icon without a background.
h = 140.0
s = h / 98.24
w = 70.84 * s
open(f'{out}/splash.svg', 'w').write(SVG.format(
    288, f'<g transform="translate({(288 - w) / 2:.3f} {(288 - h) / 2:.3f}) scale({s:.5f})">{body}</g>'))
PY

# --- BRAND-2. One-colour receipt with the peso cut out as transparency
# --- (the themed-icon layer and the splash icon). The two-colour drawing
# --- is rendered, then each pixel's alpha is how mint it is: forest (the
# --- peso) becomes transparent, and the colour becomes the one asked for.
cat >"$WORK/silhouette.py" <<'PY'
import sys
from PIL import Image
src, out, colour = sys.argv[1], sys.argv[2], sys.argv[3]
rgb = tuple(int(colour[i:i + 2], 16) for i in (1, 3, 5))
FOREST_R, MINT_R = 0x0B, 0xEA
im = Image.open(src).convert('RGBA')
px = im.load()
for y in range(im.height):
    for x in range(im.width):
        r, _, _, a = px[x, y]
        t = min(1.0, max(0.0, (r - FOREST_R) / (MINT_R - FOREST_R)))
        px[x, y] = (*rgb, round(a * t))
im.save(out, optimize=True)
PY
silhouette() { # <svg> <output png> <size px> <#rrggbb>
  render "$1" "$WORK/two-colour.png" "$3"
  uvx --from cairosvg python "$WORK/silhouette.py" "$WORK/two-colour.png" "$2" "$4"
}

# --- Android: legacy mipmaps, adaptive foreground, launch icon.
RES=android/app/src/main/res
android() { # <density> <legacy px> <foreground px> <launch icon width px> <splash px>
  mkdir -p "$RES/mipmap-$1" "$RES/drawable-$1" "$RES/drawable-night-$1"
  render assets/brand/launcher/tile-rounded.svg "$RES/mipmap-$1/ic_launcher.png" "$2"
  render assets/brand/launcher/foreground.svg "$RES/mipmap-$1/ic_launcher_foreground.png" "$3"
  # Mint in light and dark: both splashes are black, like the loading screen.
  resize "$4" "$LOGOS/invoices-ph-icon-reversed.png" "$RES/drawable-$1/launch_icon.png"
  resize "$4" "$LOGOS/invoices-ph-icon-reversed.png" "$RES/drawable-night-$1/launch_icon.png"
  # BRAND-2: themed-icon layer (the launcher tints it), and the Android 12+
  # splash icon: mint on black, light and dark.
  silhouette assets/brand/launcher/foreground.svg "$RES/mipmap-$1/ic_launcher_monochrome.png" "$3" "#FFFFFF"
  silhouette assets/brand/launcher/splash.svg "$RES/drawable-$1/splash_icon.png" "$5" "#EAFBF1"
  silhouette assets/brand/launcher/splash.svg "$RES/drawable-night-$1/splash_icon.png" "$5" "#EAFBF1"
}
android mdpi 48 108 72 288
android hdpi 72 162 108 432
android xhdpi 96 216 144 576
android xxhdpi 144 324 216 864
android xxxhdpi 192 432 288 1152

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
# BRAND-2: the reversed icon for the dark launch screen.
resize 72 "$LOGOS/invoices-ph-icon-reversed.png" "$LAUNCH/LaunchImageDark.png"
resize 144 "$LOGOS/invoices-ph-icon-reversed.png" "$LAUNCH/LaunchImageDark@2x.png"
resize 216 "$LOGOS/invoices-ph-icon-reversed.png" "$LAUNCH/LaunchImageDark@3x.png"

echo "Brand assets regenerated. Look at them, then: flutter test test/brand_theme_test.dart"
