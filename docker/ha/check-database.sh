#!/bin/sh
set -eu

usage() {
  printf '%s\n' 'Usage: sh docker/ha/check-database.sh --service NAME --database NAME [--schema public] [--service-file PATH]' \
    'Reads PostgreSQL metadata only through a privately configured libpq service.'
}
fail() { printf '%s\n' "$1" >&2; exit 1; }
service=
database=
application_schema=public
while [ "$#" -gt 0 ]; do
  case "$1" in
    --service|--database|--schema|--service-file)
      [ "$#" -ge 2 ] || { usage >&2; exit 2; }
      case "$1" in
        --service) service=$2 ;;
        --database) database=$2 ;;
        --schema) application_schema=$2 ;;
        --service-file) PGSERVICEFILE=$2; export PGSERVICEFILE ;;
      esac
      shift 2 ;;
    --help|-h) usage; exit 0 ;;
    *) usage >&2; exit 2 ;;
  esac
done
case "$service" in ''|*[!A-Za-z0-9_-]*) fail 'Use a libpq service name containing only letters, digits, underscores or hyphens.' ;; esac
[ -n "$database" ] || fail 'An expected database name is required.'
case "$application_schema" in ''|*[!a-z0-9_]*) fail 'Use a simple lowercase application schema name.' ;; esac
command -v psql >/dev/null 2>&1 || fail 'Install a PostgreSQL client compatible with the source server first.'
if [ -n "${PGSERVICEFILE:-}" ]; then
  [ -r "$PGSERVICEFILE" ] || fail 'The private libpq service file is unreadable.'
fi
script_directory=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
private_directory=$(umask 077; mktemp -d)
trap 'rm -rf "$private_directory"' EXIT HUP INT TERM
# Do not inherit a caller's PGOPTIONS that could override this read-only guard.
PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=5000'
export PGOPTIONS
if ! psql -X --no-password --quiet --tuples-only --no-align \
  --set=ON_ERROR_STOP=1 --set="expected_database=$database" \
  --set="application_schema=$application_schema" --dbname="service=$service" \
  --file="$script_directory/preflight.sql" > "$private_directory/report" 2> "$private_directory/error"; then
  fail 'Database preflight failed. Check the private service, expected database, connectivity, client version and metadata permissions. No database changes were requested.'
fi
[ -s "$private_directory/report" ] || fail 'Database preflight returned no report.'
cat "$private_directory/report"
