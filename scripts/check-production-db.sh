#!/bin/sh
set -eu

# Run from the deployed project folder. This starts only a diagnostic Node
# process inside the existing backend container; it does not restart services.
docker compose exec -T backend node --input-type=module <<'NODE'
import { existsSync } from "node:fs"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"

const knownEnvironments = new Set(["production", "development", "test"])
const knownModes = new Set(["require", "verify-ca", "verify-full", "disable", "allow", "prefer", "no-verify"])
let url
try {
  if (process.env.DATABASE_URL) url = new URL(process.env.DATABASE_URL)
} catch {
  // The connection helper supplies the diagnostic error; never print the URL.
}
const rawMode = process.env.DB_SSL_MODE ?? process.env.DRIZZLE_SSL_MODE ?? url?.searchParams.get("sslmode")
const report = {
  status: "down",
  phase: "configuration",
  NODE_ENV: knownEnvironments.has(process.env.NODE_ENV) ? process.env.NODE_ENV : process.env.NODE_ENV ? "unsupported" : "unset",
  effectiveDbSslMode: rawMode ? knownModes.has(rawMode) ? rawMode : "unsupported" : "verify-full (default)",
  caConfigured: Boolean(process.env.DB_SSL_CA_FILE || process.env.DB_SSL_CA || url?.searchParams.get("sslrootcert")),
  developmentTlsCompatibility: process.env.DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT === "true",
  certificateVerification: rawMode === "no-verify" ||
    (process.env.NODE_ENV === "development" && process.env.DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT === "true")
    ? "disabled" : "enabled",
  databaseHostname: url?.hostname ?? null,
  encrypted: null,
  errorCodes: [],
}

function recordCodes(error) {
  const seen = new Set()
  let current = error
  while (current && typeof current === "object" && !seen.has(current) && report.errorCodes.length < 8) {
    seen.add(current)
    const code = typeof current.code === "string" && /^[A-Z0-9_]{1,80}$/.test(current.code)
      ? current.code
      : current.message === "Unverified PostgreSQL TLS is limited to explicit development environments"
        ? "DEVELOPMENT_TLS_FLAG_IN_PRODUCTION"
        : "UNCLASSIFIED_ERROR"
    report.errorCodes.push(code)
    current = current.cause
  }
  if (report.errorCodes.length === 0) report.errorCodes.push("UNCLASSIFIED_ERROR")
}

let pool
let client
let failed = false
try {
  // Passing the runtime URL explicitly prevents development .env-file discovery.
  if (!process.env.DATABASE_URL) throw Object.assign(new Error(), { code: "DATABASE_URL_NOT_SET" })
  if (!url) throw Object.assign(new Error(), { code: "INVALID_DATABASE_URL" })
  report.phase = "loading_client"
  const candidates = [
    resolve(process.cwd(), "packages/db/dist/client.js"),
    resolve(process.cwd(), "../../packages/db/dist/client.js"),
  ]
  const path = candidates.find(candidate => existsSync(candidate))
  if (!path) throw Object.assign(new Error(), { code: "COMPILED_DB_CLIENT_NOT_FOUND" })
  const { createDBClient } = await import(pathToFileURL(path).href)
  report.phase = "configuration"
  pool = createDBClient(process.env.DATABASE_URL).$client
  report.phase = "connecting"
  client = await pool.connect()
  report.encrypted = client.connection?.stream?.encrypted === true
  report.phase = "querying"
  await client.query({ text: "SELECT 1", query_timeout: 5_000 })
  report.phase = "complete"
  report.status = "up"
} catch (error) {
  failed = true
  recordCodes(error)
} finally {
  try {
    if (client) client.release(failed)
  } catch (error) {
    failed = true
    recordCodes(error)
  } finally {
    if (pool) {
      try {
        await pool.end()
      } catch (error) {
        failed = true
        recordCodes(error)
      }
    }
  }
}

if (failed) {
  report.status = "down"
  process.exitCode = 1
}
console.log(JSON.stringify(report))
NODE
