#!/bin/sh
set -eu

usage() {
	printf '%s\n' \
		"Usage: sh scripts/setup-onprem.sh [--no-build] [--data-disk] [--env-file PATH]" \
		"" \
		"Builds images, initializes a fresh local database and administrator, then starts the app." \
		"Use --no-build with preloaded images and OCR models for an offline installation." \
		"Use --data-disk for an already prepared /data/qcas disk on Ubuntu."
}

build_images=true
use_data_disk=false
env_file=.env.onprem
while [ "$#" -gt 0 ]; do
	case "$1" in
		--data-disk)
			use_data_disk=true
			shift
			;;
		--no-build)
			build_images=false
			shift
			;;
		--env-file)
			if [ "$#" -lt 2 ]; then
				printf '%s\n' "--env-file requires a path." >&2
				exit 2
			fi
			env_file=$2
			shift 2
			;;
		-h|--help)
			usage
			exit 0
			;;
		*)
			usage >&2
			exit 2
			;;
	esac
done

# Resolve relative env-file paths from the caller's directory before entering
# the repository, so the command can also be invoked from another directory.
case "$env_file" in
	/*) ;;
	*) env_file="$(pwd)/$env_file" ;;
esac
script_directory=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
cd "$script_directory/.."

if [ ! -r "$env_file" ]; then
	printf '%s\n' "The on-premise env file is missing or unreadable. Copy .env.onprem.example and configure it first." >&2
	exit 1
fi
if ! command -v docker >/dev/null 2>&1; then
	printf '%s\n' "Docker with the Compose plugin is required." >&2
	exit 1
fi

compose() {
	if [ "$use_data_disk" = true ]; then
		docker compose --project-name qaccounting-onprem --env-file "$env_file" -f docker-compose.yml -f docker-compose.onprem.yml -f docker-compose.data-disk.yml "$@"
	else
		docker compose --project-name qaccounting-onprem --env-file "$env_file" -f docker-compose.yml -f docker-compose.onprem.yml "$@"
	fi
}

if [ "$use_data_disk" = true ]; then
	# Refuse before builds or database writes if the disk is absent or unprepared.
	sh scripts/prepare-data-disk.sh --check
fi

# Compose requires these optional application env files to exist. The explicit
# on-premise settings above supply local values; preserve every existing file.
for application_env in apps/backend/.env apps/web/.env; do
	if [ ! -e "$application_env" ]; then
		(umask 077; set -C; : > "$application_env")
	fi
done

# Validate mandatory settings without printing the resolved environment.
compose config --quiet
pull_policy=missing
if [ "$build_images" = true ]; then
	printf '%s\n' "Building the local OCR worker image..."
	compose build ocr-worker
	printf '%s\n' "Preparing OCR models in the local cache..."
	compose run --rm --no-deps ocr-worker python -m worker --ensure-models
	printf '%s\n' "Building the backend image..."
	compose build backend
	printf '%s\n' "Building the web image..."
	compose build web
else
	pull_policy=never
	printf '%s\n' "Using preloaded images and local OCR models without pulling or building."
	# Compose run can build a missing buildable image even with --pull never.
	# Resolve all required image names first and refuse before any container run.
	images=$(compose config --images)
	if [ -z "$images" ]; then
		printf '%s\n' "No preloaded deployment images were found in the Compose configuration." >&2
		exit 1
	fi
	printf '%s\n' "$images" | while IFS= read -r image; do
		if [ -n "$image" ] && ! docker image inspect "$image" >/dev/null 2>&1; then
			printf 'Required preloaded image is missing: %s\n' "$image" >&2
			exit 1
		fi
	done
	printf '%s\n' "Checking the preloaded OCR model cache..."
	compose run --rm --no-deps --pull never -T ocr-worker python -m worker --check-models
fi

printf '%s\n' "Starting the private PostgreSQL database..."
compose up -d --wait --wait-timeout 120 --no-build --pull "$pull_policy" postgres

printf '%s\n' "Initializing the local application schema and administrator..."
# The runtime image contains this package and its dependencies. A package-local
# command works without requiring pnpm or Node.js on the host machine.
compose run --rm --no-deps --pull "$pull_policy" -T backend pnpm --dir packages/db bootstrap:onprem

printf '%s\n' "Starting the on-premise application..."
compose up -d --no-build --pull "$pull_policy"
