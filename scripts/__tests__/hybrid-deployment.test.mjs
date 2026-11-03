import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import {
	chmodSync,
	copyFileSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import test from "node:test"

const root = resolve(import.meta.dirname, "../..")
const docker = spawnSync("docker", ["compose", "version"], { encoding: "utf8" })
test(
	"hybrid Compose isolates disk failures and retains an explicit remote writer",
	{ skip: docker.status !== 0 },
	() => {
		const directory = mkdtempSync(join(tmpdir(), "qcas-hybrid-compose-"))
		try {
			const envFile = join(directory, "synthetic.env")
			writeFileSync(
				envFile,
				[
					"APP_URL=https://example.invalid",
					"PADDLEOCR_TOKEN=synthetic-ocr-token-at-least-32-characters",
					"LOCAL_STORAGE_TOKEN=synthetic-file-token-at-least-32-characters",
					"HYBRID_DATABASE_URL=postgresql://synthetic:synthetic@remote.example.invalid/accounting",
					"HYBRID_REALTIME_DATABASE_URL=postgresql://synthetic:synthetic@remote.example.invalid/accounting",
				].join("\n")
			)
			const result = spawnSync(
				"docker",
				[
					"compose",
					"-p",
					"qaccounting-hybrid",
					"--env-file",
					envFile,
					"-f",
					"docker-compose.yml",
					"-f",
					"docker-compose.hybrid.yml",
					"config",
					"--no-env-resolution",
					"--format",
					"json",
				],
				{ cwd: root, encoding: "utf8", env: { PATH: process.env.PATH, HOME: process.env.HOME } }
			)
			assert.equal(result.status, 0, result.stderr)
			const { services } = JSON.parse(result.stdout)
			assert.equal(services.backend.environment.FILE_STORAGE_MODE, "mirror")
			assert.match(
				services.backend.environment.DATABASE_URL,
				/@remote\.example\.invalid\/accounting$/
			)
			assert.equal(
				services.backend.environment.DATABASE_URL,
				services.backend.environment.REALTIME_DATABASE_URL
			)
			assert.equal(services.backend.environment.LOCAL_STORAGE_URL, "http://local-files:8002")
			assert.equal(services.backend.volumes.find(v => v.target === "/data/files").type, "tmpfs")
			assert.equal(services.backend.depends_on?.["local-files"], undefined)
			assert.equal(services["local-files"].ports, undefined)
			assert.equal(services["local-files"].volumes[0].source, "/data/qcas/uploads")
			assert.equal(services["local-files"].volumes[0].bind.create_host_path, false)
			assert.equal(services["local-files"].image, services.backend.image)
			assert.equal(
				services["local-files"].environment.LOCAL_STORAGE_TOKEN,
				services.backend.environment.LOCAL_STORAGE_TOKEN
			)
			assert.equal(services.postgres, undefined)
		} finally {
			rmSync(directory, { recursive: true, force: true })
		}
	}
)

test("hybrid rollout preflights without schema writes and tolerates only optional service failure", () => {
	const directory = mkdtempSync(join(tmpdir(), "qcas-hybrid-setup-"))
	try {
		for (const folder of ["scripts", "bin", "apps/backend", "apps/web"])
			mkdirSync(join(directory, folder), { recursive: true })
		copyFileSync(
			join(root, "scripts/setup-hybrid-files.sh"),
			join(directory, "scripts/setup-hybrid-files.sh")
		)
		writeFileSync(join(directory, ".env.hybrid"), "# synthetic\n")
		writeFileSync(join(directory, "apps/backend/.env"), "PRESERVE=true\n")
		const log = join(directory, "calls")
		const mock = join(directory, "bin/docker")
		writeFileSync(
			mock,
			`#!/bin/sh
printf '%s\\n' "$*" >> "$DOCKER_LOG"
case "$*" in
 *"config --images "*) printf '%s\\n' qaccounting-hybrid-backend qaccounting-hybrid-web nginx:stable-alpine ;;
 *"schema-command.js") test "\${FAIL_SCHEMA:-false}" != true ;;
 *"up "*" local-files") test "\${FAIL_LOCAL:-false}" != true ;;
 *"up "*" backend web gateway") test "\${FAIL_API:-false}" != true ;;
esac
`
		)
		chmodSync(mock, 0o700)
		const environment = { PATH: `${join(directory, "bin")}:${process.env.PATH}`, DOCKER_LOG: log }
		const run = extra =>
			spawnSync("sh", ["scripts/setup-hybrid-files.sh", "--no-build"], {
				cwd: directory,
				encoding: "utf8",
				env: { ...environment, ...extra },
			})
		const result = run({ FAIL_LOCAL: "true" })
		assert.equal(result.status, 0, result.stderr)
		assert.match(result.stderr, /Cloud writes can continue/)
		const calls = readFileSync(log, "utf8")
		assert.doesNotMatch(calls, /--apply|bootstrap|seed|--ensure-models|compose.* build /)
		assert.ok(calls.indexOf("schema-command.js") < calls.indexOf("up -d"))
		assert.ok(
			calls.indexOf("backend web gateway") <
				calls.indexOf("up -d --no-deps --no-build --pull never local-files")
		)
		assert.equal(readFileSync(join(directory, "apps/backend/.env"), "utf8"), "PRESERVE=true\n")
		writeFileSync(log, "")
		assert.equal(run({ FAIL_SCHEMA: "true" }).status, 1)
		assert.doesNotMatch(readFileSync(log, "utf8"), /\bup\b/)
		writeFileSync(log, "")
		assert.equal(run({ FAIL_API: "true" }).status, 1)
		assert.doesNotMatch(readFileSync(log, "utf8"), /\blocal-files$/m)
	} finally {
		rmSync(directory, { recursive: true, force: true })
	}
})
