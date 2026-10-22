#!/bin/sh
set -eu
umask 077

env_file=apps/backend/.env
backup=
temporary=

cleanup() {
  status=$?
  if [ -n "$temporary" ]; then rm -f "$temporary"; fi
  if [ "$status" -ne 0 ] && [ -n "$backup" ]; then
    printf '%s\n' "Repair stopped. Original backend environment is saved at: $backup" >&2
    printf '%s\n' "To restore it, copy that backup over apps/backend/.env and recreate only the backend." >&2
  fi
  return "$status"
}
trap cleanup 0
trap 'exit 1' 1 2 15

if [ ! -f "$env_file" ] || [ ! -f scripts/check-production-db.sh ]; then
  printf '%s\n' "Run this from the deployed project folder with apps/backend/.env present." >&2
  exit 1
fi

printf '%s\n' "Building only the backend before changing its environment..."
docker compose build backend

backup=$(mktemp "$env_file.before-login-repair.XXXXXX")
cat "$env_file" > "$backup"
printf '%s\n' "Private environment backup: $backup"

temporary=$(mktemp "$env_file.login-repair.XXXXXX")
awk '
  /^[[:space:]]*(export[[:space:]]+)?DB_SSL_MODE[[:space:]]*=/ { next }
  /^[[:space:]]*(export[[:space:]]+)?DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT[[:space:]]*=/ { next }
  { print }
  END { print "DB_SSL_MODE=no-verify" }
' "$env_file" > "$temporary"
mv "$temporary" "$env_file"
temporary=

printf '%s\n' "PostgreSQL transport stays encrypted; database server identity will not be verified."
printf '%s\n' "Recreating only the backend; existing database records are preserved."
docker compose up -d --no-deps backend

printf '%s\n' "Checking the backend container's database connection..."
sh scripts/check-production-db.sh

printf '%s\n' "Waiting for the running backend to report a healthy database..."
docker compose exec -T backend node --input-type=module <<'NODE'
import { setTimeout as delay } from "node:timers/promises"

const deadline = Date.now() + 45_000
let ready = false
while (Date.now() < deadline) {
  try {
    const response = await fetch("http://127.0.0.1:3000/api/v1/health", {
      signal: AbortSignal.timeout(Math.min(2_000, Math.max(1, deadline - Date.now()))),
    })
    if (response.ok && (await response.json())?.checks?.database?.status === "up") {
      ready = true
      break
    }
  } catch {
    // Startup, network and parsing failures are retried without exposing details.
  }
  const remaining = deadline - Date.now()
  if (remaining > 0) await delay(Math.min(1_000, remaining))
}

if (ready) {
  console.log("Backend is ready and its database connection is healthy.")
} else {
  console.error("Backend health unavailable: no healthy database response within 45 seconds.")
  process.exitCode = 1
}
NODE
