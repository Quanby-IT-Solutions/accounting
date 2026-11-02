import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { resolve } from "node:path"
import test from "node:test"
import { promisify } from "node:util"

const execFileAsync = promisify(execFile)
const repoRoot = resolve(import.meta.dirname, "../..")
const dockerfile = await readFile(resolve(repoRoot, "apps/ocr-worker/Dockerfile"), "utf8")
const startup = JSON.parse(dockerfile.match(/^CMD (\[.+\])$/m)[1])

for (const exitCode of [0, 23]) {
	test(`OCR container ${exitCode === 0 ? "serves after preparing models" : "stops when model preparation fails"}`, async t => {
		const directory = await mkdtemp(resolve(tmpdir(), "qaccounting-ocr-startup-"))
		t.after(() => rm(directory, { recursive: true, force: true }))
		const python = resolve(directory, "python")
		const log = resolve(directory, "python-calls")
		await writeFile(
			python,
			`#!/bin/sh
printf '%s\\n' "$*" >> "$OCR_STARTUP_LOG"
if [ "$*" = "-m worker --ensure-models" ]; then
  exit "$OCR_PREPARATION_EXIT"
fi
`
		)
		await chmod(python, 0o755)
		const options = {
			cwd: repoRoot,
			env: {
				...process.env,
				PATH: `${directory}:${process.env.PATH}`,
				OCR_STARTUP_LOG: log,
				OCR_PREPARATION_EXIT: String(exitCode),
			},
		}
		if (exitCode === 0) {
			await execFileAsync(startup[0], startup.slice(1), options)
		} else {
			await assert.rejects(execFileAsync(startup[0], startup.slice(1), options), { code: exitCode })
		}
		assert.deepEqual(
			(await readFile(log, "utf8")).trim().split("\n"),
			exitCode === 0 ? ["-m worker --ensure-models", "-m worker"] : ["-m worker --ensure-models"]
		)
	})
}
