#!/usr/bin/env node
/**
 * Web e2e harness (E2E-2): starts the harness-owned stack (see stack.mjs),
 * runs Playwright against it, then always tears it down.
 *
 * Options (environment): E2E_KEEP=1 keeps the stack running after the tests,
 * for debugging; stop it with Ctrl-C. E2E_SKIP_BUILD=1 reuses existing builds.
 * Arguments are passed to `playwright test`.
 */
import { spawnSync } from "node:child_process"

import { childEnv, PKG, startStack } from "./stack.mjs"

let stack
try {
	stack = await startStack({ skipBuild: process.env.E2E_SKIP_BUILD === "1" })
	const result = spawnSync("pnpm", ["exec", "playwright", "test", ...process.argv.slice(2)], {
		cwd: PKG,
		stdio: "inherit",
		env: childEnv({ E2E_NO_WEBSERVER: "1", E2E_BASE_URL: stack.appOrigin, E2E_BACKEND_URL: stack.backendOrigin }),
	})
	if (process.env.E2E_KEEP === "1") {
		console.log("[e2e] E2E_KEEP=1: stack left running; press Ctrl-C to stop it")
		await new Promise(() => {})
	}
	stack.stop()
	process.exit(result.status ?? 1)
} catch (error) {
	console.error(`[e2e] ${error.message}`)
	stack?.stop()
	process.exit(1)
}
