#!/bin/sh
# Disabled example. Does not create sources, export a database or install a job.
set -eu
umask 077

if [ "${EINVOICE_BACKUP_ENABLED:-no}" != "yes" ]; then
	printf '%s\n' 'EINVOICE_BACKUP_DISABLED: no backup was performed.' >&2
	exit 78
fi

fail() {
	printf '%s\n' 'EINVOICE_BACKUP_REJECTED: review private configuration and prepared capture.' >&2
	exit 1
}

for required in "${EINVOICE_NODE_BIN:-}" "${EINVOICE_BACKUP_CLI:-}" "${EINVOICE_PREPARED_CAPTURE:-}"; do
	case "$required" in /*) ;; *) fail ;; esac
done
[ -x "$EINVOICE_NODE_BIN" ] || fail
[ -f "$EINVOICE_BACKUP_CLI" ] || fail
[ -d "$EINVOICE_PREPARED_CAPTURE" ] || fail

# Read local metadata only. The wrapper subsequently validates all capture bytes.
# Never stamp an old capture with a new time to pass this freshness check.
"$EINVOICE_NODE_BIN" --input-type=module - "$EINVOICE_PREPARED_CAPTURE" "${EINVOICE_MAX_CAPTURE_AGE_SECONDS:-82800}" <<'NODE'
import { readFileSync } from "node:fs"
import { join } from "node:path"

try {
	const maximumAge = Number(process.argv[3])
	const manifest = JSON.parse(readFileSync(join(process.argv[2], "manifest.json"), "utf8"))
	const capturedAt = typeof manifest.capturedAt === "string" ? Date.parse(manifest.capturedAt) : NaN
	const age = Date.now() - capturedAt
	if (!Number.isSafeInteger(maximumAge) || maximumAge < 1 || maximumAge > 86400 ||
		manifest.version !== 1 || manifest.databaseScope !== "full-shared-database" ||
		!Number.isFinite(capturedAt) || age < 0 || age > maximumAge * 1000) throw new Error()
} catch {
	process.stderr.write("EINVOICE_BACKUP_REJECTED: absent, invalid, future or stale prepared capture.\n")
	process.exit(1)
}
NODE

# No credentials in arguments; no shell tracing, deletion, pruning or success shim.
# Preserve the wrapper's validated JSON receipt and exact nonzero failure status.
exec "$EINVOICE_NODE_BIN" "$EINVOICE_BACKUP_CLI" backup --capture "$EINVOICE_PREPARED_CAPTURE"
