import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

// Turbo's dev dependency graph already builds these packages before this script.
// Direct pnpm dev from apps/backend needs the same finite compilation first.
if (!process.env.TURBO_HASH) {
	const packageManagerEntry = process.env.npm_execpath
	if (!packageManagerEntry) {
		console.error("Run backend development through pnpm dev.")
		process.exit(1)
	}
	// Using the package manager's Node entry point also works on Windows without
	// shell interpretation of the caret in Turbo's dependency-only filter.
	const result = spawnSync(
		process.execPath,
		[packageManagerEntry, "exec", "turbo", "run", "build", "--filter=@repo/backend^..."],
		{
			cwd: fileURLToPath(new URL("../", import.meta.url)),
			stdio: "inherit",
		}
	)
	if (result.error) {
		console.error(`Unable to build backend workspace dependencies: ${result.error.message}`)
	}
	process.exit(result.status ?? 1)
}
