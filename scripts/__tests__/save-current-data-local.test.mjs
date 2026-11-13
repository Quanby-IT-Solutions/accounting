import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import {
	copyFileSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import test from "node:test"

const root = resolve(import.meta.dirname, "../..")

function fixture() {
	const directory = mkdtempSync(join(tmpdir(), "qcas-local-export-wrapper-"))
	for (const folder of ["scripts", "bin", "caller"]) mkdirSync(join(directory, folder))
	copyFileSync(
		join(root, "scripts/save-current-data-local.sh"),
		join(directory, "scripts/save-current-data-local.sh")
	)
	writeFileSync(join(directory, ".env"), "# existing private configuration\n")
	const log = join(directory, "calls.jsonl")
	writeFileSync(log, "")
	writeFileSync(
		join(directory, "scripts/prepare-data-disk.sh"),
		`#!/bin/sh
printf '{"diskCheck":"%s"}\\n' "$*" >> "$CALL_LOG"
test "\${FAIL_DISK:-false}" != true
`
	)
	writeFileSync(
		join(directory, "bin/docker"),
		`#!${process.execPath}
const fs = require("node:fs")
const args = process.argv.slice(2)
fs.appendFileSync(process.env.CALL_LOG,JSON.stringify({docker:args})+"\\n")
if (process.env.FAIL_CONFIG === "true" && args.includes("config")) process.exit(1)
`,
		{ mode: 0o700 }
	)
	return {
		directory,
		run(args = [], environment = {}) {
			writeFileSync(log, "")
			return spawnSync("sh", [join(directory, "scripts/save-current-data-local.sh"), ...args], {
				cwd: join(directory, "caller"),
				encoding: "utf8",
				env: {
					PATH: `${join(directory, "bin")}:${process.env.PATH}`,
					CALL_LOG: log,
					...environment,
				},
			})
		},
		calls() {
			return readFileSync(log, "utf8")
				.trim()
				.split("\n")
				.filter(Boolean)
				.map(line => JSON.parse(line))
		},
		close() {
			rmSync(directory, { recursive: true, force: true })
		},
	}
}

test("local export defaults to inspection and uses only the mounted AWS profile", () => {
	const f = fixture()
	try {
		const result = f.run()
		assert.equal(result.status, 0, result.stderr)
		const calls = f.calls()
		assert.deepEqual(calls[0], { diskCheck: "--readable-uploads --check" })
		const dockerCalls = calls.slice(1).map(call => call.docker)
		assert.equal(dockerCalls.length, 2)
		for (const args of dockerCalls) {
			assert.deepEqual(args.slice(0, 11), [
				"compose",
				"--project-name",
				"qaccounting-hybrid",
				"--env-file",
				join(f.directory, ".env"),
				"-f",
				"docker-compose.yml",
				"-f",
				"docker-compose.hybrid.yml",
				"-f",
				"docker-compose.hybrid.aws.yml",
			])
			assert.ok(!args.includes("--execute"))
			assert.ok(!args.includes("--apply"))
			assert.ok(!args.some(arg => /postgres(?:ql)?:\/\//.test(arg)))
		}
		assert.deepEqual(dockerCalls[1].slice(11), [
			"run",
			"--rm",
			"--no-deps",
			"--pull",
			"never",
			"-T",
			"--entrypoint",
			"node",
			"backend",
			"apps/backend/dist/modules/storage-backup/backup-command.js",
			"--output-root",
			"/data/backups",
		])
		assert.equal(
			readFileSync(join(f.directory, ".env"), "utf8"),
			"# existing private configuration\n"
		)
	} finally {
		f.close()
	}
})

test("explicit export/resume arguments and a relative private env path are preserved", () => {
	const f = fixture()
	try {
		writeFileSync(join(f.directory, "caller", "selected.env"), "# selected existing env\n")
		const result = f.run(["--env-file", "selected.env", "--execute", "--resume", "run-20261112"])
		assert.equal(result.status, 0, result.stderr)
		const args = f.calls().at(-1).docker
		assert.equal(args[4], realpathSync(join(f.directory, "caller", "selected.env")))
		assert.deepEqual(args.slice(-4), ["/data/backups", "--execute", "--resume", "run-20261112"])
	} finally {
		f.close()
	}
})

test("missing disk, invalid output location and Compose configuration errors stop before export", () => {
	const f = fixture()
	try {
		let result = f.run(["--execute"], { FAIL_DISK: "true" })
		assert.equal(result.status, 1)
		assert.deepEqual(f.calls(), [{ diskCheck: "--readable-uploads --check" }])
		for (const args of [["--output-root", "/tmp"], ["--output-root=/tmp"]]) {
			result = f.run(args)
			assert.equal(result.status, 2)
			assert.match(result.stderr, /always writes recovery bundles/)
			assert.deepEqual(f.calls(), [])
		}
		result = f.run(["--execute"], { FAIL_CONFIG: "true" })
		assert.equal(result.status, 1)
		assert.equal(f.calls().length, 2)
		assert.ok(!f.calls().some(call => call.docker?.includes("run")))
	} finally {
		f.close()
	}
})

test("database-only bootstrap is forwarded without applying schema or starting services", () => {
	const f = fixture()
	try {
		const result = f.run(["--database-only", "--execute", "--run-id", "before-mirror-20261112"])
		assert.equal(result.status, 0, result.stderr)
		const calls = f.calls()
		assert.deepEqual(calls[0], { diskCheck: "--backups-only --check" })
		const args = calls.at(-1).docker
		assert.deepEqual(args.slice(-4), [
			"--database-only",
			"--execute",
			"--run-id",
			"before-mirror-20261112",
		])
		assert.ok(
			!calls.some(call => call.docker?.some(arg => ["up", "--apply", "build"].includes(arg)))
		)
	} finally {
		f.close()
	}
})
