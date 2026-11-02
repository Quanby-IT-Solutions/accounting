#!/bin/sh
set -eu

# The official PostgreSQL image runs this only when initializing an empty
# data volume. Application schema creation is a separate, explicit operation.
: "${POSTGRES_USER:?POSTGRES_USER must be set}"
: "${POSTGRES_DB:?POSTGRES_DB must be set}"
: "${ONPREM_DB_PASSWORD:?ONPREM_DB_PASSWORD must be set}"

if [ "$POSTGRES_USER" = qaccounting ]; then
	printf '%s\n' "The application role must be separate from the PostgreSQL administrator." >&2
	exit 1
fi

if [ "${#ONPREM_DB_PASSWORD}" -lt 32 ]; then
	printf '%s\n' "ONPREM_DB_PASSWORD must contain at least 32 URL-safe characters." >&2
	exit 1
fi
case "$ONPREM_DB_PASSWORD" in
	*[!A-Za-z0-9._~-]*)
		printf '%s\n' "ONPREM_DB_PASSWORD must use URL-safe characters; generate it with openssl rand -hex 32." >&2
		exit 1
		;;
esac

# psql quotes the password as a SQL literal and the database as an identifier.
# Do not enable shell tracing or echo either password.
psql --no-psqlrc --set=ON_ERROR_STOP=1 \
	--username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
	--set=app_password="$ONPREM_DB_PASSWORD" --set=app_database="$POSTGRES_DB" <<'SQL'
CREATE ROLE qaccounting LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD :'app_password';
ALTER DATABASE :"app_database" OWNER TO qaccounting;
ALTER SCHEMA public OWNER TO qaccounting;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
SQL
