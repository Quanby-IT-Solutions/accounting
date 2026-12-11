#!/usr/bin/env bash
#
# Prove no env file, key material or debug symbols ride inside the APK.
#
# MOB-3 (ported from the template's MB-2 check). The unit suite asserts the
# pubspec declares no `.env` asset, which is the cause; this asserts the
# effect on a built APK. It also fails on Dart debug symbols and obfuscation
# maps: `--split-debug-info` must keep them out of the bundle (hand-off P14).
#
# Inspects whatever APKs are already built. Skips with a clear message when
# there are none rather than invoking Gradle, so it stays runnable without the
# Android toolchain; CI that builds an APK gets the real check for free.
#
# Usage:  bash scripts/check-apk-assets.sh [path/to/app.apk ...]

set -euo pipefail

MOBILE_DIR="apps/mobile"

# Anything that would be a packaged secret. `.env` is the finding; the rest are
# the obvious neighbours, so a future "just this once" addition is caught too.
FORBIDDEN='(^|/)(\.env(\..*)?|.*\.pem|.*\.p12|.*\.jks|.*\.keystore|key\.properties|google-services\.json|.*\.symbols|.*\.map\.json)$'

apks=("$@")
if [ ${#apks[@]} -eq 0 ]; then
  while IFS= read -r line; do apks+=("$line"); done < <(
    find "$MOBILE_DIR/build" -name "*.apk" 2>/dev/null || true
  )
fi

if [ ${#apks[@]} -eq 0 ]; then
  echo "SKIP: no APK found under $MOBILE_DIR/build."
  echo "      Build one first, then re-run:"
  echo "        cd $MOBILE_DIR && flutter build apk --debug"
  exit 0
fi

# `unzip -Z1` lists entries without extracting. Fall back to the container when
# unzip is unavailable so this works on a bare machine too.
list_entries() {
  if command -v unzip >/dev/null 2>&1; then
    unzip -Z1 "$1"
  else
    python3 -c "import sys,zipfile;print('\n'.join(zipfile.ZipFile(sys.argv[1]).namelist()))" "$1"
  fi
}

fail=0
for apk in "${apks[@]}"; do
  [ -f "$apk" ] || continue
  echo "==> $apk"

  entries=$(list_entries "$apk")
  offenders=$(printf '%s\n' "$entries" | grep -E "$FORBIDDEN" || true)

  # Guard against a vacuous pass: an unreadable or empty archive must not look
  # like a clean one.
  count=$(printf '%s\n' "$entries" | grep -c . || true)
  if [ "$count" -lt 10 ]; then
    echo "  FAIL could not read the archive (only $count entries)"
    fail=$((fail + 1))
    continue
  fi

  if [ -n "$offenders" ]; then
    echo "  FAIL packaged secret material found:"
    printf '%s\n' "$offenders" | sed 's/^/         /'
    fail=$((fail + 1))
  else
    echo "  ok   no env file, key material or debug symbols among $count entries"
  fi
done

if [ "$fail" -ne 0 ]; then
  echo
  echo "$fail APK(s) carry files that must not ship."
  echo "config belongs in --dart-define, secrets belong on the server."
  echo
  echo "If the APK predates the fix it is simply stale — build/ is gitignored and"
  echo "is not rebuilt automatically. Confirm against a fresh artifact before"
  echo "treating this as a regression:"
  echo "    cd $MOBILE_DIR && flutter clean && flutter build apk --debug"
  exit 1
fi

echo
echo "All inspected APKs are clean."
