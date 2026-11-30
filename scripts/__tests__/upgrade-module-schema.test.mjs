import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { delimiter, resolve } from "node:path"
import test from "node:test"
import { promisify } from "node:util"

const execFileAsync = promisify(execFile)
const repoRoot = resolve(import.meta.dirname, "../..")

async function run(t, args, expectFailure = false) {
	const dir = await mkdtemp(resolve(tmpdir(), "qcas-module-upgrade-"))
	t.after(() => rm(dir, { recursive: true, force: true }))
	const log = resolve(dir, "docker-calls.log")
	const fakeDocker = resolve(dir, "docker")
	await writeFile(
		fakeDocker,
		`#!/bin/sh
printf '%s\\n' "$*" >> "$DOCKER_CALL_LOG"
`
	)
	await chmod(fakeDocker, 0o755)
	const operation = execFileAsync(
		process.env.QCAS_TEST_SH ?? "sh",
		["scripts/upgrade-module-schema.sh", ...args],
		{
			cwd: repoRoot,
			env: { ...process.env, DOCKER_CALL_LOG: log, PATH: `${dir}${delimiter}${process.env.PATH}` },
		}
	)
	if (expectFailure) {
		await assert.rejects(operation)
		await assert.rejects(readFile(log, "utf8"))
		return ""
	}
	await operation
	return readFile(log, "utf8")
}

test("default manual command only inspects the configured backend database", async t => {
	assert.equal(
		(await run(t, [])).trim(),
		"compose run --rm --no-deps --pull never -T --entrypoint node backend packages/db/dist/module-schema-command.js"
	)
})

test("explicit apply preserves the existing Compose project and files", async t => {
	const log = await run(t, [
		"--apply",
		"--",
		"--project-name",
		"qaccounting-hybrid",
		"-f",
		"docker-compose.yml",
		"-f",
		"docker-compose.hybrid.yml",
	])
	assert.equal(
		log.trim(),
		"compose --project-name qaccounting-hybrid -f docker-compose.yml -f docker-compose.hybrid.yml run --rm --no-deps --pull never -T --entrypoint node backend packages/db/dist/module-schema-command.js --apply"
	)
	assert.doesNotMatch(log, /db:push|seed|fresh|compose up/)
})

test("unknown mode is rejected before invoking Docker", async t => {
	await run(t, ["--force"], true)
})
