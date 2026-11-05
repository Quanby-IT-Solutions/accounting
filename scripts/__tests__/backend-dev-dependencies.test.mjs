import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join, resolve } from "node:path"
import test from "node:test"

const root = resolve(import.meta.dirname, "../..")
const backend = resolve(root, "apps/backend")
const devCommand = JSON.parse(readFileSync(join(backend, "package.json"), "utf8")).scripts.dev

function startDevelopment({ buildStatus = 0, turbo = false } = {}) {
	const directory = mkdtempSync(join(tmpdir(), "accounting-backend-dev-"))
	try {
		const log = join(directory, "calls.jsonl")
		const packageManagerEntry = join(directory, "package-manager.cjs")
		writeFileSync(
			packageManagerEntry,
			`
const { appendFileSync } = require("node:fs")
appendFileSync(process.env.DEV_STARTUP_TEST_LOG, JSON.stringify({ task: "build", args: process.argv.slice(2), cwd: process.cwd() }) + "\\n")
process.exit(Number(process.env.DEV_STARTUP_TEST_BUILD_STATUS))
`
		)
		const nestEntry = join(directory, "nest.cjs")
		writeFileSync(
			nestEntry,
			`
const { appendFileSync } = require("node:fs")
appendFileSync(process.env.DEV_STARTUP_TEST_LOG, JSON.stringify({ task: "nest", args: process.argv.slice(2) }) + "\\n")
`
		)
		if (process.platform === "win32") {
			writeFileSync(join(directory, "nest.cmd"), `@"${process.execPath}" "${nestEntry}" %*\r\n`)
		} else {
			writeFileSync(
				join(directory, "nest"),
				`#!/bin/sh\nexec '${process.execPath.replaceAll("'", "'\\''")}' '${nestEntry.replaceAll("'", "'\\''")}' "$@"\n`,
				{ mode: 0o755 }
			)
		}
		const result = spawnSync(devCommand, {
			cwd: backend,
			shell: true,
			encoding: "utf8",
			env: {
				...process.env,
				PATH: `${directory}${delimiter}${process.env.PATH ?? ""}`,
				npm_execpath: packageManagerEntry,
				TURBO_HASH: turbo ? "startup-test" : "",
				DEV_STARTUP_TEST_LOG: log,
				DEV_STARTUP_TEST_BUILD_STATUS: String(buildStatus),
			},
		})
		const calls = readFileSync(log, "utf8")
			.trim()
			.split("\n")
			.map(line => JSON.parse(line))
		return { result, calls }
	} finally {
		rmSync(directory, { recursive: true, force: true })
	}
}

test("direct backend dev builds workspace dependencies before starting Nest", () => {
	const { result, calls } = startDevelopment()
	assert.equal(result.status, 0, result.stderr)
	assert.deepEqual(calls, [
		{
			task: "build",
			args: ["exec", "turbo", "run", "build", "--filter=@repo/backend^..."],
			cwd: root,
		},
		{ task: "nest", args: ["start", "--watch", "--watchAssets"] },
	])
})

test("a failed dependency build stops backend dev and preserves its exit code", () => {
	const { result, calls } = startDevelopment({ buildStatus: 23 })
	assert.equal(result.status, 23)
	assert.deepEqual(
		calls.map(call => call.task),
		["build"]
	)
})

test("Turbo-launched backend dev skips the duplicate dependency build", () => {
	const { result, calls } = startDevelopment({ turbo: true, buildStatus: 23 })
	assert.equal(result.status, 0, result.stderr)
	assert.deepEqual(calls, [{ task: "nest", args: ["start", "--watch", "--watchAssets"] }])
})
