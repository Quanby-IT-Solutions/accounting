#!/bin/sh
set -eu

# Run the recovery export on the AWS host. Keep credentials in the existing
# private Compose env files; never pass a database URL on the command line.
usage() {
	printf '%s\n' \
		'Usage: sh scripts/save-current-data-local.sh [--env-file PATH] [backup command options]' \
		'Default: inspect the configured database and file references without copying data.' \
		'Use --execute to save a database dump and verified local file copies.' \
		'Use --database-only --execute for a bootstrap database backup before mirror schema installation.' \
		'Use --execute --resume RUN_ID to resume an existing recovery bundle.'
}

script_directory=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
repository_directory=$(CDPATH= cd -- "$script_directory/.." && pwd)
env_file="$repository_directory/.env"
if [ "${1:-}" = --env-file ]; then
	[ "$#" -ge 2 ] || { usage >&2; exit 2; }
	case "$2" in /*) env_file=$2 ;; *) env_file="$(pwd)/$2" ;; esac
	shift 2
fi
case "${1:-}" in --help|-h) usage; exit 0 ;; esac
for argument do
	case "$argument" in
		--output-root|--output-root=*)
			printf '%s\n' 'This AWS wrapper always writes recovery bundles to /data/qcas/backups on the mounted disk.' >&2
			exit 2
			;;
	esac
done
cd "$repository_directory"
[ -r "$env_file" ] || { printf '%s\n' 'Configure the private AWS root env file before exporting.' >&2; exit 1; }
export QCAS_BROWSE_GID=${QCAS_BROWSE_GID:-1000}
directory_mode=--readable-uploads
for argument do
	[ "$argument" != --database-only ] || directory_mode=--backups-only
done
sh "$script_directory/prepare-data-disk.sh" "$directory_mode" --check
command -v docker >/dev/null 2>&1 || { printf '%s\n' 'Docker Compose is required.' >&2; exit 1; }

compose() {
	docker compose --project-name qaccounting-hybrid --env-file "$env_file" \
		-f docker-compose.yml -f docker-compose.hybrid.yml -f docker-compose.hybrid.aws.yml "$@"
}
compose config --quiet
# Use only the operator's already built image. This never builds/pulls images,
# starts a database, seeds records or applies database schema.
compose run --rm --no-deps --pull never -T --entrypoint node backend \
	apps/backend/dist/modules/storage-backup/backup-command.js --output-root /data/backups "$@"
