#!/bin/sh
set -eu

# Use the deployed backend's existing database and TLS environment. The default
# reports counts; --apply backs up and clears only the known demo address.
if [ "$#" -gt 1 ]; then
  printf '%s\n' "Usage: sh scripts/remove-legacy-addresses.sh [--apply|--help]" >&2
  exit 1
fi
case "${1:-}" in
  ""|--apply|--help) ;;
  *) printf '%s\n' "Usage: sh scripts/remove-legacy-addresses.sh [--apply|--help]" >&2; exit 1 ;;
esac

docker compose exec -T backend node /app/packages/db/dist/repair-legacy-addresses.js "$@"
