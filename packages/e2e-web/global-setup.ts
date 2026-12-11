import fs from "node:fs"

import { AUTH_DIR, AUTH_FILE, DEMO_ACCOUNTS_FILE } from "./constants"

/**
 * Runs once before any project. Fails early with a clear message when there are
 * no demo credentials, and creates an empty session file so `storageState`
 * doesn't throw ENOENT before the setup project writes the real one.
 */
export default function globalSetup() {
	if (!fs.existsSync(DEMO_ACCOUNTS_FILE)) {
		throw new Error(
			`[e2e] ${DEMO_ACCOUNTS_FILE} is missing. Run \`pnpm --filter @repo/e2e-web e2e\`, which owns its database. See packages/e2e-web/README.md.`
		)
	}
	fs.mkdirSync(AUTH_DIR, { recursive: true, mode: 0o700 })
	fs.writeFileSync(AUTH_FILE, JSON.stringify({ cookies: [], origins: [] }), { mode: 0o600 })
}
