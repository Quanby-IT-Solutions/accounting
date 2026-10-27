#!/bin/sh
set -eu

# Run from the deployed checkout. Build and preflight both images before
# replacing application containers. No schema, seed or database-volume commands.
if [ ! -f docker-compose.yml ] || [ ! -f apps/backend/.env ] || [ ! -f apps/web/.env ]; then
  printf '%s\n' "Run this from the deployed project folder with both application environment files present." >&2
  exit 1
fi

printf '%s\n' "Building the backend and web security fixes..."
docker compose build backend
docker compose build web

printf '%s\n' "Checking the new backend image can reach the breached-password screening service..."
docker compose run --rm --no-deps --entrypoint node backend --input-type=module <<'NODE'
try {
  // Fixed public hash prefix; this probe never reads an account or password.
  const response = await fetch("https://api.pwnedpasswords.com/range/00000", {
    headers: { "Add-Padding": "true", "User-Agent": "QAccounting-security-preflight" },
    signal: AbortSignal.timeout(5_000),
    redirect: "error",
  })
  if (!response.ok || !/^[A-F0-9]{35}:[0-9]+$/m.test((await response.text()).replace(/\r/g, ""))) {
    throw new Error()
  }
  console.log("Breached-password screening is reachable.")
} catch {
  console.error("Password screening is unavailable. Application containers have not been replaced.")
  process.exitCode = 1
}
NODE

printf '%s\n' "Replacing only the backend and web containers with the built images..."
docker compose up -d --no-deps --no-build backend web

printf '%s\n' "Checking application health and database connectivity with read-only requests..."
docker compose exec -T backend node --input-type=module <<'NODE'
import { setTimeout as delay } from "node:timers/promises"

const deadline = Date.now() + 45_000
let ready = false
while (Date.now() < deadline) {
  try {
    const signal = AbortSignal.timeout(2_000)
    const [backend, web] = await Promise.all([
      fetch("http://127.0.0.1:3000/api/v1/health", { signal }),
      fetch("http://web:3001/login", { signal, redirect: "manual" }),
    ])
    if (backend.ok && (await backend.json())?.checks?.database?.status === "up" &&
        [200, 302, 303, 307, 308].includes(web.status)) {
      ready = true
      break
    }
  } catch {
    // Startup failures are retried without printing URLs, credentials or bodies.
  }
  if (Date.now() < deadline) await delay(1_000)
}
if (ready) {
  console.log("Web and backend are ready; the database connection is healthy.")
} else {
  console.error("Application health did not pass within 45 seconds. Inspect container logs before continuing.")
  process.exitCode = 1
}
NODE
