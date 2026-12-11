import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import test from "node:test"

// CI-4: a local pre-push hook that runs what CI runs, and a prepare script
// that is a no-op wherever git or husky is missing (Docker builds).
const root = resolve(import.meta.dirname, "../..")
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))
const hook = readFileSync(join(root, ".husky/pre-push"), "utf8")
const commands = hook
	.split("\n")
	.map(line => line.trim())
	.filter(line => line && !line.startsWith("#"))

test("the hook runs CI's typecheck and unit-test commands, in order", () => {
	assert.deepEqual(commands, ["pnpm typecheck", "bash scripts/ci-unit-tests.sh"])
	assert.match(
		readFileSync(join(root, ".github/workflows/ci.yml"), "utf8"),
		/run: bash scripts\/ci-unit-tests\.sh/
	)
})

test("the hook reads no .env file and contacts no database", () => {
	assert.doesNotMatch(commands.join("\n"), /\.env|DATABASE_URL|psql|db:|docker/)
	assert.match(
		readFileSync(join(root, "scripts/ci-unit-tests.sh"), "utf8"),
		/export DATABASE_URL="postgres:\/\/ci:ci@127\.0\.0\.1:1\/ci_unreachable"/
	)
})

test("husky is a root dev dependency and prepare never fails", () => {
	assert.equal(manifest.scripts.prepare, "husky || true")
	assert.ok(manifest.devDependencies.husky)
	assert.equal(manifest.dependencies?.husky, undefined)
})

test("prepare exits 0 with no .git and with no husky installed (Docker build context)", () => {
	const dir = mkdtempSync(join(tmpdir(), "prepare-"))
	const huskyBin = join(root, "node_modules/.bin")
	for (const path of existsSync(join(huskyBin, "husky"))
		? [huskyBin, "/usr/bin:/bin"]
		: ["/usr/bin:/bin"]) {
		const run = spawnSync("sh", ["-c", manifest.scripts.prepare], {
			cwd: dir,
			encoding: "utf8",
			// Node's folder too, so husky itself really runs rather than failing to start.
			env: { PATH: `${path}:${dirname(process.execPath)}:/usr/bin:/bin` },
		})
		assert.equal(run.status, 0, `${path}: ${run.stderr}`)
		assert.equal(existsSync(join(dir, ".husky")), false)
	}
})
