#!/bin/sh
set -eu

usage() {
	printf '%s\n' 'Usage: sh scripts/setup-hybrid-files.sh [--target aws|laptop] [--database-mirror] [--no-build] [--env-file PATH]' \
		'Build and start mirrored file storage using the existing authoritative database.' \
		'Both targets use the repository root .env by default; --env-file selects an optional separate profile.' \
		'Apply the explicit storage-mirror and transaction-document schemas first. This script does not configure database replication or failover.'
}
build_images=true
target=aws
database_mirror=false
env_file=
while [ "$#" -gt 0 ]; do
	case "$1" in
		--target) [ "$#" -ge 2 ] || { usage >&2; exit 2; }; target=$2; shift 2 ;;
		--database-mirror) database_mirror=true; shift ;;
		--no-build) build_images=false; shift ;;
		--env-file) [ "$#" -ge 2 ] || { usage >&2; exit 2; }; env_file=$2; shift 2 ;;
		--help|-h) usage; exit 0 ;;
		*) usage >&2; exit 2 ;;
	esac
done
case "$target" in aws|laptop) ;; *) printf '%s\n' 'Target must be aws or laptop.' >&2; exit 2 ;; esac
script_directory=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
repository_directory=$(CDPATH= cd -- "$script_directory/.." && pwd)
if [ -z "$env_file" ]; then
	env_file="$repository_directory/.env"
else
	case "$env_file" in /*) ;; *) env_file="$(pwd)/$env_file" ;; esac
fi
if [ "$target" = laptop ]; then project_name=qaccounting-hybrid-laptop; else project_name=qaccounting-hybrid; fi
cd "$repository_directory"
[ -r "$env_file" ] || { printf 'Configure the private env file for target %s first: %s\n' "$target" "$env_file" >&2; exit 1; }
if [ "$target" = aws ]; then
	# A pre-existing empty /data directory is not evidence that the data disk is
	# mounted. Refuse the rollout before Docker can fall back to the boot disk.
	export QCAS_BROWSE_GID=${QCAS_BROWSE_GID:-1000}
	sh "$script_directory/prepare-data-disk.sh" --readable-uploads --check
fi
command -v docker >/dev/null 2>&1 || { printf '%s\n' 'Docker Compose is required.' >&2; exit 1; }
if [ "$target" = aws ]; then
	# The original accounting project routes the same public app through a
	# cloud-only backend. Leaving it live can hide this rollout and split file
	# reads/writes across incompatible storage modes. Inspect only this known
	# deployment; never stop containers automatically or block other projects.
	legacy_backend=$(docker ps --all --filter status=running --filter status=paused --filter status=restarting --filter label=com.docker.compose.project=accounting \
		--filter label=com.docker.compose.service=backend --filter 'name=^/turbo-template-backend$' --format '{{.Names}}')
	legacy_web=$(docker ps --all --filter status=running --filter status=paused --filter status=restarting --filter label=com.docker.compose.project=accounting \
		--filter label=com.docker.compose.service=web --filter 'name=^/turbo-template-web$' --format '{{.Names}}')
	legacy_gateway=$(docker ps --all --filter status=running --filter status=paused --filter status=restarting --filter label=com.docker.compose.project=accounting \
		--filter label=com.docker.compose.service=gateway --format '{{.Names}}')
	legacy_names=$(printf '%s\n' "$legacy_backend" "$legacy_web" "$legacy_gateway" | sed '/^$/d')
	if [ -n "$legacy_names" ]; then
		printf '%s\n' 'AWS rollout stopped: the previous accounting deployment is still active:' "$legacy_names" >&2
		printf '%s\n' \
			'Build and verify the hybrid images, then stop these legacy app containers during the maintenance window.' \
			'Rerun this setup command, then force-recreate the hybrid gateway and verify its published ports 3000/3001.' \
			'See docs/hybrid-targets.md#switch-the-public-app-from-the-legacy-stack. Keep database, uploads and Docker volumes for rollback.' >&2
		exit 1
	fi
fi
compose() {
	if [ "$target" = laptop ]; then
		if [ "$database_mirror" = true ]; then
			set -- -f docker-compose.database-mirror.yml -f docker-compose.hybrid.laptop.yml -f docker-compose.database-mirror.laptop.yml "$@"
		else
			set -- -f docker-compose.hybrid.laptop.yml "$@"
		fi
	else
		if [ "$database_mirror" = true ]; then
			set -- -f docker-compose.database-mirror.yml "$@"
		fi
		set -- -f docker-compose.hybrid.aws.yml "$@"
	fi
	docker compose --project-name "$project_name" --env-file "$env_file" -f docker-compose.yml -f docker-compose.hybrid.yml "$@"
}
for application_env in apps/backend/.env apps/web/.env; do
	if [ ! -e "$application_env" ]; then (umask 077; set -C; : > "$application_env"); fi
done
compose config --quiet
pull_policy=missing
if [ "$build_images" = true ]; then
	compose build backend
	compose build web
	compose build ocr-worker
else
	pull_policy=never
	# Prevent Compose run from building a missing image during an offline rollout.
	images=$(compose config --images backend web gateway)
	[ -n "$images" ] || { printf '%s\n' 'Required application images are not configured.' >&2; exit 1; }
	printf '%s\n' "$images" | while IFS= read -r image; do
		if [ -n "$image" ] && ! docker image inspect "$image" >/dev/null 2>&1; then
			printf 'Required preloaded image is missing: %s\n' "$image" >&2; exit 1
		fi
	done
fi
# Only the explicit migration command may mark the readable root ready. An
# existing folder or an earlier one-time browsing export is not a live store.
if [ "$target" = aws ]; then
	docker run --rm --pull never --network none --read-only --cap-drop ALL \
		--security-opt no-new-privileges:true --user 1001:1001 --group-add "$QCAS_BROWSE_GID" \
		--mount type=bind,source=/data/qcas/uploads-browser,target=/readable-files,readonly \
		--entrypoint node qaccounting-hybrid-backend \
		apps/backend/dist/modules/storage-local/migrate-readable-command.js \
		--check-ready --destination-root /readable-files --group-id "$QCAS_BROWSE_GID"
fi
# Read-only schema/connection verification before replacing any application.
# An absent schema requires the separate explicit --apply command in the guide.
compose run --rm --no-deps --pull "$pull_policy" -T --entrypoint node backend apps/backend/dist/modules/storage-mirror/schema-command.js
compose run --rm --no-deps --pull "$pull_policy" -T --entrypoint node backend apps/backend/dist/modules/document-archive/schema-command.js --inspect-configured
compose run --rm --no-deps --pull "$pull_policy" -T --entrypoint node backend packages/db/dist/module-schema-command.js
printf '%s\n' 'Starting the API independently of the local file disk...'
compose up -d --no-deps --no-build --pull "$pull_policy" backend web gateway
if [ "$target" = aws ]; then
	if ! compose up -d --no-deps --no-build --pull "$pull_policy" --wait --wait-timeout 60 local-files; then
		printf '%s\n' 'The required local file service is unavailable or unhealthy. The API may remain online, but new mirrored uploads are blocked until the local disk/service recovers.' >&2
		exit 1
	fi
elif ! compose up -d --no-deps --no-build --pull "$pull_policy" local-files; then
	printf '%s\n' 'Local file service is unavailable. Cloud writes can continue; missing local copies will be retried.' >&2
fi
if [ "$database_mirror" = true ]; then
	if compose up -d --no-deps --no-build --pull "$pull_policy" postgres; then
		printf '%s\n' 'Local PostgreSQL target started. Replication and controlled promotion require the separate database setup; the remote writer is unchanged.'
	else
		printf '%s\n' 'Local PostgreSQL target is unavailable. The existing remote writer is unchanged.' >&2
	fi
fi
if [ "$build_images" = true ]; then
	if ! compose run --rm --no-deps --pull "$pull_policy" -T ocr-worker python -m worker --ensure-models; then
		printf '%s\n' 'OCR models could not be prepared. Scanning remains unavailable until its cache is ready.' >&2
	fi
fi
if ! compose up -d --no-deps --no-build --pull "$pull_policy" ocr-worker; then
	printf '%s\n' 'OCR worker is unavailable; accounting and file storage remain independent.' >&2
fi
