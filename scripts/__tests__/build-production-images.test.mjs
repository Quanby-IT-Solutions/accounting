import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { delimiter, resolve } from "node:path"
import test from "node:test"
import { promisify } from "node:util"

const execFileAsync = promisify(execFile)
const repoRoot = resolve(import.meta.dirname, "../..")

test("builds OCR, backend and web images sequentially before starting containers", async t => {
	const fixtureDir = await mkdtemp(resolve(tmpdir(), "quanby-docker-build-"))
	const dockerLog = resolve(fixtureDir, "docker-calls.log")
	const fakeDocker = resolve(fixtureDir, "docker")

	t.after(() => rm(fixtureDir, { force: true, recursive: true }))

	await writeFile(
		fakeDocker,
		`#!/bin/sh
printf '%s\\n' "$*" >> "$DOCKER_CALL_LOG"
case "$*" in
  *module-schema-command.js*) [ "\${FAIL_SCHEMA:-false}" != true ] || exit 17 ;;
esac
`
	)
	await chmod(fakeDocker, 0o755)

	await execFileAsync(process.env.QCAS_TEST_SH ?? "sh", ["scripts/build-production-images.sh"], {
		cwd: repoRoot,
		env: {
			...process.env,
			DOCKER_CALL_LOG: dockerLog,
			PATH: `${fixtureDir}${delimiter}${process.env.PATH}`,
		},
	})

	assert.deepEqual((await readFile(dockerLog, "utf8")).trim().split("\n"), [
		"compose build ocr-worker",
		"compose run --rm --no-deps ocr-worker python -m worker --ensure-models",
		"compose build backend",
		"compose build web",
		"compose run --rm --no-deps --pull never -T --entrypoint node backend packages/db/dist/module-schema-command.js --apply",
		"compose up -d --no-build",
	])
})

test("schema failure stops deployment before replacing the running application", async t => {
	const fixtureDir = await mkdtemp(resolve(tmpdir(), "quanby-schema-build-"))
	const dockerLog = resolve(fixtureDir, "docker-calls.log")
	const fakeDocker = resolve(fixtureDir, "docker")
	t.after(() => rm(fixtureDir, { force: true, recursive: true }))
	await writeFile(
		fakeDocker,
		`#!/bin/sh
printf '%s\\n' "$*" >> "$DOCKER_CALL_LOG"
case "$*" in *module-schema-command.js*) exit 17 ;; esac
`
	)
	await chmod(fakeDocker, 0o755)
	await assert.rejects(
		execFileAsync(process.env.QCAS_TEST_SH ?? "sh", ["scripts/build-production-images.sh"], {
			cwd: repoRoot,
			env: {
				...process.env,
				DOCKER_CALL_LOG: dockerLog,
				PATH: `${fixtureDir}${delimiter}${process.env.PATH}`,
			},
		})
	)
	const log = await readFile(dockerLog, "utf8")
	assert.match(log, /module-schema-command\.js --apply/)
	assert.doesNotMatch(log, /compose up/)
})
