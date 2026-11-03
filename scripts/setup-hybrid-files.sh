#!/bin/sh
set -eu

usage() {
	printf '%s\n' 'Usage: sh scripts/setup-hybrid-files.sh [--no-build] [--env-file PATH]' \
		'Build and start mirrored file storage using the existing authoritative database.' \
		'Apply the explicit storage-mirror schema first. This script does not configure database replication or failover.'
}
build_images=true
env_file=.env.hybrid
while [ "$#" -gt 0 ]; do
	case "$1" in
		--no-build) build_images=false; shift ;;
		--env-file) [ "$#" -ge 2 ] || { usage >&2; exit 2; }; env_file=$2; shift 2 ;;
		--help|-h) usage; exit 0 ;;
		*) usage >&2; exit 2 ;;
	esac
done
case "$env_file" in /*) ;; *) env_file="$(pwd)/$env_file" ;; esac
script_directory=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
cd "$script_directory/.."
[ -r "$env_file" ] || { printf '%s\n' 'Configure a private .env.hybrid from .env.hybrid.example first.' >&2; exit 1; }
command -v docker >/dev/null 2>&1 || { printf '%s\n' 'Docker Compose is required.' >&2; exit 1; }
compose() {
	docker compose --project-name qaccounting-hybrid --env-file "$env_file" -f docker-compose.yml -f docker-compose.hybrid.yml "$@"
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
# Read-only schema/connection verification before replacing any application.
# An absent schema requires the separate explicit --apply command in the guide.
compose run --rm --no-deps --pull "$pull_policy" -T --entrypoint node backend apps/backend/dist/modules/storage-mirror/schema-command.js
printf '%s\n' 'Starting the API independently of the local file disk...'
compose up -d --no-deps --no-build --pull "$pull_policy" backend web gateway
if ! compose up -d --no-deps --no-build --pull "$pull_policy" local-files; then
	printf '%s\n' 'Local file service is unavailable. Cloud writes can continue; missing local copies will be retried.' >&2
fi
if [ "$build_images" = true ]; then
	if ! compose run --rm --no-deps --pull "$pull_policy" -T ocr-worker python -m worker --ensure-models; then
		printf '%s\n' 'OCR models could not be prepared. Scanning remains unavailable until its cache is ready.' >&2
	fi
fi
if ! compose up -d --no-deps --no-build --pull "$pull_policy" ocr-worker; then
	printf '%s\n' 'OCR worker is unavailable; accounting and file storage remain independent.' >&2
fi
