import { Client } from "pg"

/**
 * E2E-6: wait until the harness database answers `select 1`. Adapted from the
 * template's `src/testing/db-ready.ts`; kept under test/ so the Nest build is
 * untouched.
 */
export async function waitForDatabase(url: string, timeoutMs = 30_000): Promise<void> {
	const deadline = Date.now() + timeoutMs
	let lastError: unknown
	while (Date.now() < deadline) {
		const client = new Client({ connectionString: url, ssl: false })
		try {
			await client.connect()
			await client.query("select 1")
			return
		} catch (error) {
			lastError = error
			await new Promise(resolve => setTimeout(resolve, 500))
		} finally {
			await client.end().catch(() => undefined)
		}
	}
	throw new Error(`Harness database not ready after ${timeoutMs} ms: ${(lastError as Error)?.message ?? "unknown error"}`)
}
