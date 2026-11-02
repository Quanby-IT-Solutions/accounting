import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { resolve } from "node:path"
import test from "node:test"
import { promisify } from "node:util"

const execFileAsync = promisify(execFile)
const script = resolve(import.meta.dirname, "../remove-legacy-addresses.sh")

test("deployed cleanup defaults to inspection and forwards only an explicit apply flag", async t => {
	const directory = await mkdtemp(resolve(tmpdir(), "qaccounting-address-cleanup-"))
	t.after(() => rm(directory, { recursive: true, force: true }))
	const docker = resolve(directory, "docker")
	const log = resolve(directory, "docker-calls")
	await writeFile(docker, '#!/bin/sh\nprintf \'%s\\n\' "$*" >> "$CLEANUP_DOCKER_LOG"\n')
	await chmod(docker, 0o755)
	const options = {
		env: { ...process.env, PATH: `${directory}:${process.env.PATH}`, CLEANUP_DOCKER_LOG: log },
	}
	await execFileAsync("sh", [script], options)
	await execFileAsync("sh", [script, "--apply"], options)
	const calls = (await readFile(log, "utf8")).trim().split("\n")
	assert.deepEqual(calls, [
		"compose exec -T backend node /app/packages/db/dist/repair-legacy-addresses.js",
		"compose exec -T backend node /app/packages/db/dist/repair-legacy-addresses.js --apply",
	])
	for (const args of [["--force"], ["--apply", "--apply"], ["--apply", "--help"]]) {
		await assert.rejects(execFileAsync("sh", [script, ...args], options))
	}
	assert.deepEqual((await readFile(log, "utf8")).trim().split("\n"), calls)
})
