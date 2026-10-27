import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { resolve } from "node:path"
import test from "node:test"
import { promisify } from "node:util"

const execFileAsync = promisify(execFile)
const script = resolve(import.meta.dirname, "../rollout-vapt-fixes.sh")

async function rolloutFixture(t, failAt = "") {
	const directory = await mkdtemp(resolve(tmpdir(), "quanby-vapt-rollout-"))
	t.after(() => rm(directory, { recursive: true, force: true }))
	await mkdir(resolve(directory, "apps/backend"), { recursive: true })
	await mkdir(resolve(directory, "apps/web"), { recursive: true })
	await writeFile(resolve(directory, "docker-compose.yml"), "services: {}\n")
	await writeFile(resolve(directory, "apps/backend/.env"), "PRIVATE=value\n")
	await writeFile(resolve(directory, "apps/web/.env"), "PRIVATE=value\n")
	const dockerLog = resolve(directory, "docker-calls.log")
	const fakeDocker = resolve(directory, "docker")
	await writeFile(
		fakeDocker,
		`#!/bin/sh
printf '%s\\n' "$*" >> "$DOCKER_CALL_LOG"
if [ "$*" = "$FAIL_AT" ]; then exit 1; fi
case "$*" in
  *--input-type=module*) cat >/dev/null ;;
esac
`
	)
	await chmod(fakeDocker, 0o755)
	const run = () =>
		execFileAsync("sh", [script], {
			cwd: directory,
			env: {
				...process.env,
				PATH: `${directory}:${process.env.PATH}`,
				DOCKER_CALL_LOG: dockerLog,
				FAIL_AT: failAt,
			},
		})
	return {
		run,
		calls: async () => (await readFile(dockerLog, "utf8")).trim().split("\n"),
		directory,
	}
}

test("rollout builds and preflights before replacing only application containers", async t => {
	const fixture = await rolloutFixture(t)
	await fixture.run()
	assert.deepEqual(await fixture.calls(), [
		"compose build backend",
		"compose build web",
		"compose run --rm --no-deps --entrypoint node backend --input-type=module",
		"compose up -d --no-deps --no-build backend web",
		"compose exec -T backend node --input-type=module",
	])
	assert.equal(
		await readFile(resolve(fixture.directory, "apps/backend/.env"), "utf8"),
		"PRIVATE=value\n"
	)
	assert.equal(
		await readFile(resolve(fixture.directory, "apps/web/.env"), "utf8"),
		"PRIVATE=value\n"
	)
})

for (const failedStep of [
	"compose build backend",
	"compose build web",
	"compose run --rm --no-deps --entrypoint node backend --input-type=module",
]) {
	test(`rollout leaves running containers untouched when ${failedStep} fails`, async t => {
		const fixture = await rolloutFixture(t, failedStep)
		await assert.rejects(fixture.run())
		assert.ok(!(await fixture.calls()).some(call => call.startsWith("compose up")))
	})
}
