#!/bin/sh
set -eu

# Uses the backend image's configured database and TLS settings. Inspect by
# default; --apply is an explicit operator action. Never prints environment files.
mode=inspect
if [ "${1:-}" = --apply ]; then
	mode=apply
	shift
elif [ "${1:-}" = --inspect ]; then
	shift
fi
if [ "${1:-}" = --help ]; then
	printf '%s\n' 'Usage: sh scripts/upgrade-module-schema.sh [--inspect|--apply] [-- COMPOSE_OPTIONS...]' \
		'Build the backend image first. Defaults to catalog-only inspection.' \
		'--apply installs only reviewed additive adjustment, invoice, product and EIS migrations.'
	exit 0
fi
if [ "$#" -gt 0 ]; then
	[ "$1" = -- ] || { printf '%s\n' 'Put Docker Compose options after --.' >&2; exit 1; }
	shift
fi

if [ "$mode" = apply ]; then
	docker compose "$@" run --rm --no-deps --pull never -T --entrypoint node backend packages/db/dist/module-schema-command.js --apply
else
	docker compose "$@" run --rm --no-deps --pull never -T --entrypoint node backend packages/db/dist/module-schema-command.js
fi
