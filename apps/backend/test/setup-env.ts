import { waitForDatabase } from "./db-ready"

/**
 * E2E-6: backend e2e specs only ever run against the harness-owned database
 * (`pnpm --filter @repo/e2e-web backend-e2e`). Refuse otherwise, before any
 * spec can connect: the configured database may be the shared `invoicing`
 * one.
 */
const harness = process.env.E2E_HARNESS_DATABASE_URL
const URL_KEYS = ["DATABASE_URL", "POSTGRES_URL", "POSTGRES_PRISMA_URL", "POSTGRES_URL_NON_POOLING", "SUPABASE_DATABASE_URL", "STORAGE_MIRROR_DATABASE_URL"]

if (!harness) {
	throw new Error("Backend e2e runs only through the harness: pnpm --filter @repo/e2e-web backend-e2e")
}
const host = new URL(harness).hostname
if (!["127.0.0.1", "localhost", "::1"].includes(host)) {
	throw new Error("Backend e2e refuses a non-loopback database")
}
for (const key of URL_KEYS) {
	const value = process.env[key]
	if (key === "DATABASE_URL" ? value !== harness : value !== undefined && value !== "" && value !== harness) {
		throw new Error(`Backend e2e refuses to run: ${key} is not the harness database`)
	}
}

beforeAll(async () => {
	await waitForDatabase(harness)
}, 60_000)
