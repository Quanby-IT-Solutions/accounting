#!/bin/sh
set -eu

# Explicit host-side maintenance migration. No file is deleted and the original
# private store remains available until the operator retires it separately.
usage() {
	printf '%s\n' \
		'Usage: sh scripts/migrate-readable-uploads.sh' \
		'       sudo sh scripts/migrate-readable-uploads.sh --execute --writers-stopped' \
		'Default: inspect the legacy store without changing files.' \
		'Execute only after stopping all application writers and the local-files service.' \
		'QCAS_BROWSE_GID must be the Ubuntu SFTP user group ID (default 1000).'
}
fail() { printf 'Readable storage migration failed: %s\n' "$*" >&2; exit 1; }
execute=false
writers_stopped=false
while [ "$#" -gt 0 ]; do
	case "$1" in
		--execute) execute=true ;;
		--writers-stopped) writers_stopped=true ;;
		--help|-h) usage; exit 0 ;;
		*) usage >&2; exit 2 ;;
	esac
	shift
done
export QCAS_BROWSE_GID=${QCAS_BROWSE_GID:-1000}
script_directory=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
sh "$script_directory/prepare-data-disk.sh" --cloud-copies --check
command -v docker >/dev/null 2>&1 || fail 'Docker is required; build qaccounting-hybrid-backend from the updated code first.'
source_root=/data/qcas/uploads
destination_root=/data/qcas/uploads-browser
[ ! -L "$destination_root" ] || fail "$destination_root must not be a symlink."
if [ -e "$destination_root" ]; then
	[ -d "$destination_root" ] || fail "$destination_root is not a directory."
	[ "$(stat -c '%d' -- "$destination_root")" = "$(stat -c '%d' -- /data)" ] || fail 'The existing browser folder must be on the /data filesystem.'
fi

run_migration() {
	docker run --rm --pull never --network none --read-only --cap-drop ALL \
		--security-opt no-new-privileges:true --user 1001:1001 --group-add "$QCAS_BROWSE_GID" \
		--mount "type=bind,source=$source_root,target=/legacy-files,readonly" \
		--mount "type=bind,source=$1,target=/readable-files$2" \
		--entrypoint node qaccounting-hybrid-backend \
		apps/backend/dist/modules/storage-local/migrate-readable-command.js \
		--source-root /legacy-files --destination-root /readable-files \
		--group-id "$QCAS_BROWSE_GID" "$3"
}
if [ "$execute" = false ]; then
	# A parent read-only bind lets the CLI inspect a future destination without
	# creating a host directory merely for a dry run.
	docker run --rm --pull never --network none --read-only --cap-drop ALL \
		--security-opt no-new-privileges:true --user 1001:1001 --group-add "$QCAS_BROWSE_GID" \
		--mount "type=bind,source=$source_root,target=/legacy-files,readonly" \
		--mount type=bind,source=/data/qcas,target=/host-data,readonly \
		--entrypoint node qaccounting-hybrid-backend \
		apps/backend/dist/modules/storage-local/migrate-readable-command.js \
		--source-root /legacy-files --destination-root /host-data/.readable-migration-preview \
		--group-id "$QCAS_BROWSE_GID"
	exit 0
fi
[ "$(id -u)" = 0 ] || fail 'Execute requires root to publish the staged folder without changing existing permissions.'
[ "$writers_stopped" = true ] || fail 'Stop every application writer and local-files, then explicitly pass --writers-stopped.'
[ ! -e "$destination_root/.qcas/migration-complete.json" ] || fail 'This folder is already a migrated live store. Do not replace it from a stale legacy source.'
for storage_root in "$source_root" "$destination_root"; do
	active=$(docker ps --quiet --filter "volume=$storage_root")
	[ -z "$active" ] || fail "A running container still mounts $storage_root. Stop it before migration."
done
active=$(docker ps --quiet --filter label=com.docker.compose.project=qaccounting-hybrid --filter label=com.docker.compose.service=backend)
[ -z "$active" ] || fail 'The hybrid backend is still running. Stop all writers before migration.'
active=$(docker ps --quiet --filter 'name=^/turbo-template-backend$')
[ -z "$active" ] || fail 'The previous production backend is still running. Stop it and its background jobs before migration.'
active=$(docker ps --quiet --filter label=com.docker.compose.project=accounting --filter label=com.docker.compose.service=backend)
[ -z "$active" ] || fail 'The accounting project backend is still running. Stop all writers before migration.'
suffix=$(date -u +%Y%m%dT%H%M%SZ)-$$
stage=/data/qcas/.readable-migration-$suffix
snapshot=/data/qcas/uploads-browser.snapshot-$suffix
[ ! -e "$stage" ] && [ ! -L "$stage" ] || fail 'The migration staging path already exists.'
[ ! -e "$snapshot" ] && [ ! -L "$snapshot" ] || fail 'The preservation snapshot path already exists.'
(umask 027; mkdir -m 750 -- "$stage")
chown "1001:$QCAS_BROWSE_GID" "$stage"
printf 'Copying and verifying into %s. Keep every writer stopped.\n' "$stage"
run_migration "$stage" '' --execute
run_migration "$stage" ',readonly' --verify-only
if [ -e "$destination_root" ]; then
	mv -T -n -- "$destination_root" "$snapshot"
	[ ! -e "$destination_root" ] || fail 'Could not preserve the existing browser folder. Verified staging data was retained.'
	printf 'Previous browsing export preserved at %s\n' "$snapshot"
fi
mv -T -n -- "$stage" "$destination_root"
[ ! -e "$stage" ] || fail 'Could not publish the verified folder. Staging and the previous snapshot were retained; do not start the app.'
sh "$script_directory/prepare-data-disk.sh" --readable-uploads --check
printf '%s\n' \
	'Readable storage is ready at /data/qcas/uploads-browser. The original /data/qcas/uploads was preserved.' \
	'Run setup-hybrid-files.sh --target aws --no-build, then test a new upload and download before considering legacy retirement.'
