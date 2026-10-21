import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { resolve } from "node:path"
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
`
	)
	await chmod(fakeDocker, 0o755)

	await execFileAsync("sh", ["scripts/build-production-images.sh"], {
		cwd: repoRoot,
		env: {
			...process.env,
			DOCKER_CALL_LOG: dockerLog,
			PATH: `${fixtureDir}:${process.env.PATH}`,
		},
	})

	assert.deepEqual((await readFile(dockerLog, "utf8")).trim().split("\n"), [
		"compose build ocr-worker",
		"compose run --rm --no-deps ocr-worker python -m worker --download-models",
		"compose build backend",
		"compose build web",
		"compose up -d --no-build",
	])
})
