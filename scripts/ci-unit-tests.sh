#!/usr/bin/env bash
# Runs the CI "Unit tests" job locally or in CI (CI-1).
#
# Never connects to a database. DATABASE_URL is forced to an unreachable
# loopback port, because some backend modules build a client at import time
# and only need a URL to be set. Any .env value is ignored.
#
# Tests listed in .github/ci-quarantine.txt already fail on the branch and are
# skipped, so that a red run means something new broke.
set -euo pipefail
cd "$(dirname "$0")/.."

export DATABASE_URL="postgres://ci:ci@127.0.0.1:1/ci_unreachable"
quarantine=".github/ci-quarantine.txt"
listed() { grep -v '^#' "$quarantine" | grep . | grep "^$1" || true; }

status=0

echo "::group::turbo test (db, contracts, auth)"
pnpm turbo run test --filter='!@repo/backend' --continue || status=1
echo "::endgroup::"

echo "::group::backend jest"
ignore=(--testPathIgnorePatterns "/node_modules/")
while IFS= read -r spec; do
	[ -n "$spec" ] && ignore+=("--testPathIgnorePatterns" "${spec#apps/backend/}")
done < <(listed apps/backend/)
pnpm --filter @repo/backend exec jest --ci "${ignore[@]}" || status=1
echo "::endgroup::"

echo "::group::scripts/__tests__"
scripts=()
while IFS= read -r file; do
	scripts+=("$file")
done < <(ls scripts/__tests__/*.test.mjs | grep -vxF -f <(listed scripts/__tests__/))
# Serial: some files rebuild package output that others read.
node --test --test-concurrency=1 "${scripts[@]}" || status=1
echo "::endgroup::"

echo "Quarantined (skipped, see docs/TEMPLATE-SYNC.md):"
listed "" | sed 's/^/  - /'
exit $status
