import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import {
	chmodSync,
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
					"DEPLOYMENT_MODE=cloud",
					"STORAGE_MIRROR_NODE_ID=aws-test",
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
					"-f",
					"docker-compose.hybrid.aws.yml",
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
			assert.equal(services.backend.environment.STORAGE_MIRROR_REQUIRE_LOCAL_COPY, "true")
			assert.equal(services.backend.environment.DEPLOYMENT_MODE, "cloud")
			assert.equal(services.backend.environment.BACKGROUND_JOBS_ENABLED, "true")
			assert.equal(services.backend.environment.HYBRID_SMTP_HOST, "")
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
			const backups = services.backend.volumes.find(v => v.target === "/data/backups")
			assert.equal(backups.type, "bind")
			assert.equal(backups.source, "/data/qcas/backups")
			assert.equal(backups.bind.create_host_path, false)
			assert.equal(services.backend.depends_on?.["local-files"], undefined)
			assert.equal(services["local-files"].ports, undefined)
			assert.equal(services["local-files"].volumes[0].source, "/data/qcas/uploads-browser")
			assert.equal(services["local-files"].volumes[0].bind.create_host_path, false)
			assert.equal(services["local-files"].environment.LOCAL_STORAGE_FORMAT, "readable-v1")
			assert.equal(services["local-files"].environment.LOCAL_STORAGE_READABLE_GID, "1000")
			assert.deepEqual(services["local-files"].group_add, ["1000"])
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
		for (const folder of ["scripts", "bin", "apps/backend", "apps/web", "caller"])
			mkdirSync(join(directory, folder), { recursive: true })
		copyFileSync(
			join(root, "scripts/setup-hybrid-files.sh"),
			join(directory, "scripts/setup-hybrid-files.sh")
		)
		writeFileSync(
			join(directory, "scripts/prepare-data-disk.sh"),
			`#!/bin/sh
printf 'disk-check %s\\n' "$*" >> "$DOCKER_LOG"
test "\${FAIL_DISK:-false}" != true
`
		)
		writeFileSync(join(directory, ".env"), "# synthetic\n")
		writeFileSync(join(directory, "apps/backend/.env"), "PRESERVE=true\n")
		const log = join(directory, "calls")
		const mock = join(directory, "bin/docker")
		writeFileSync(
			mock,
			`#!/bin/sh
printf '%s\\n' "$*" >> "$DOCKER_LOG"
if [ "$1" = ps ] && [ "\${FAIL_INSPECTION:-false}" = true ]; then exit 1; fi
if [ "$1" = ps ] && [ -n "\${LEGACY_SERVICE:-}" ]; then
 case "$*" in *"label=com.docker.compose.project=\${LEGACY_PROJECT:-accounting} "*) ;; *) exit 0 ;; esac
 case "$*" in *"status=\${LEGACY_STATE:-running} "*) ;; *) exit 0 ;; esac
 case "$*" in *"label=com.docker.compose.service=$LEGACY_SERVICE "*)
  case "$LEGACY_SERVICE" in backend) printf '%s\\n' turbo-template-backend ;; web) printf '%s\\n' turbo-template-web ;; gateway) printf '%s\\n' accounting-gateway-1 ;; esac
 esac
 exit 0
fi
case "$*" in
 *"config --images "*) printf '%s\\n' qaccounting-hybrid-backend qaccounting-hybrid-web nginx:stable-alpine ;;
 *"document-archive/schema-command.js --inspect-configured") test "\${FAIL_DOCUMENT_SCHEMA:-false}" != true ;;
 *"schema-command.js") test "\${FAIL_SCHEMA:-false}" != true ;;
 *"--check-ready "*) test "\${FAIL_READY:-false}" != true ;;
 *"up "*" local-files") test "\${FAIL_LOCAL:-false}" != true ;;
 *"up "*" backend web gateway") test "\${FAIL_API:-false}" != true ;;
esac
`
		)
		chmodSync(mock, 0o700)
		const environment = { PATH: `${join(directory, "bin")}:${process.env.PATH}`, DOCKER_LOG: log }
		const run = (extra, args = []) =>
			spawnSync("sh", [join(directory, "scripts/setup-hybrid-files.sh"), "--no-build", ...args], {
				cwd: join(directory, "caller"),
				encoding: "utf8",
				env: { ...environment, ...extra },
			})
		const result = run({})
		assert.equal(result.status, 0, result.stderr)
		const calls = readFileSync(log, "utf8")
		assert.ok(calls.startsWith("disk-check --readable-uploads --check\n"))
		assert.ok(calls.indexOf("disk-check") < calls.indexOf("compose "))
		const inspections = calls.split("\n").filter(call => call.startsWith("ps "))
		assert.equal(inspections.length, 3)
		assert.ok(
			inspections.every(
				call =>
					call.includes("status=running") &&
					call.includes("status=paused") &&
					call.includes("status=restarting") &&
					call.includes("label=com.docker.compose.project=accounting")
			)
		)
		assert.match(inspections[0], /name=\^\/turbo-template-backend\$/)
		assert.match(inspections[1], /name=\^\/turbo-template-web\$/)
		assert.ok(calls.lastIndexOf("ps --all") < calls.indexOf("compose "))
		assert.ok(
			calls
				.trim()
				.split("\n")
				.filter(call => call.startsWith("compose "))
				.every(
					call =>
						call.includes(`--env-file ${join(directory, ".env")} `) &&
						call.includes("-f docker-compose.hybrid.yml -f docker-compose.hybrid.aws.yml")
				)
		)
		assert.doesNotMatch(calls, /--apply|bootstrap|seed|--ensure-models|compose.* build /)
		assert.ok(calls.indexOf("--check-ready") < calls.indexOf("storage-mirror/schema-command.js"))
		assert.ok(
			calls.indexOf("storage-mirror/schema-command.js") <
				calls.indexOf("document-archive/schema-command.js --inspect-configured")
		)
		assert.ok(
			calls.indexOf("document-archive/schema-command.js --inspect-configured") <
				calls.indexOf("up -d")
		)
		assert.ok(
			calls.indexOf("backend web gateway") <
				calls.indexOf(
					"up -d --no-deps --no-build --pull never --wait --wait-timeout 60 local-files"
				)
		)
		assert.equal(readFileSync(join(directory, "apps/backend/.env"), "utf8"), "PRESERVE=true\n")
		writeFileSync(log, "")
		assert.equal(run({ FAIL_DISK: "true" }).status, 1)
		assert.equal(readFileSync(log, "utf8"), "disk-check --readable-uploads --check\n")
		writeFileSync(log, "")
		assert.equal(run({ FAIL_INSPECTION: "true" }).status, 1)
		assert.doesNotMatch(readFileSync(log, "utf8"), /compose |\bup\b|schema-command\.js/)
		for (const service of ["backend", "web", "gateway"]) {
			writeFileSync(log, "")
			const legacy = run({ LEGACY_SERVICE: service })
			assert.equal(legacy.status, 1)
			assert.match(legacy.stderr, /previous accounting deployment is still active/)
			assert.match(
				legacy.stderr,
				/docs\/hybrid-targets\.md#switch-the-public-app-from-the-legacy-stack/
			)
			assert.doesNotMatch(readFileSync(log, "utf8"), /compose |\bstop\b|\bdown\b|\bbuild\b/)
		}
		for (const state of ["paused", "restarting"]) {
			writeFileSync(log, "")
			assert.equal(run({ LEGACY_SERVICE: "backend", LEGACY_STATE: state }).status, 1)
			assert.doesNotMatch(readFileSync(log, "utf8"), /compose |\bup\b|\bdown\b/)
		}
		for (const extra of [{ LEGACY_PROJECT: "unrelated" }, { LEGACY_STATE: "exited" }]) {
			writeFileSync(log, "")
			assert.equal(run({ LEGACY_SERVICE: "backend", ...extra }).status, 0)
			assert.match(readFileSync(log, "utf8"), /backend web gateway/)
		}
		writeFileSync(log, "")
		assert.equal(run({ FAIL_READY: "true" }).status, 1)
		assert.doesNotMatch(readFileSync(log, "utf8"), /\bup\b|schema-command\.js/)
		writeFileSync(log, "")
		const localFailure = run({ FAIL_LOCAL: "true" })
		assert.equal(localFailure.status, 1)
		assert.match(localFailure.stderr, /new mirrored uploads are blocked/)
		assert.match(readFileSync(log, "utf8"), /--wait --wait-timeout 60 local-files/)
		assert.doesNotMatch(readFileSync(log, "utf8"), /up .* ocr-worker$/m)
		writeFileSync(log, "")
		assert.equal(run({ FAIL_SCHEMA: "true" }).status, 1)
		assert.doesNotMatch(readFileSync(log, "utf8"), /\bup\b|document-archive\/schema-command/)
		writeFileSync(log, "")
		assert.equal(run({ FAIL_DOCUMENT_SCHEMA: "true" }).status, 1)
		assert.match(readFileSync(log, "utf8"), /storage-mirror\/schema-command\.js/)
		assert.match(
			readFileSync(log, "utf8"),
			/document-archive\/schema-command\.js --inspect-configured/
		)
		assert.doesNotMatch(readFileSync(log, "utf8"), /\bup\b|--apply/)
		assert.equal(readFileSync(join(directory, ".env"), "utf8"), "# synthetic\n")
		writeFileSync(log, "")
		assert.equal(run({ FAIL_API: "true" }).status, 1)
		assert.doesNotMatch(readFileSync(log, "utf8"), /\blocal-files$/m)
		writeFileSync(log, "")
		writeFileSync(join(directory, "caller", "selected.env"), "# optional separate profile\n")
		assert.equal(run({}, ["--env-file", "selected.env"]).status, 0)
		assert.ok(
			readFileSync(log, "utf8").includes(
				`--env-file ${join(realpathSync(join(directory, "caller")), "selected.env")} `
			)
		)
	} finally {
		rmSync(directory, { recursive: true, force: true })
	}
})

for (const databaseMirror of [false, true])
	test(
		`laptop hybrid ${databaseMirror ? "with a local database target" : "files"} uses project volumes without a Linux data mount`,
		{ skip: docker.status !== 0 },
		() => {
			const directory = mkdtempSync(join(tmpdir(), "qcas-laptop-compose-"))
			try {
				const envFile = join(directory, "synthetic.env")
				writeFileSync(
					envFile,
					[
						"APP_URL=http://localhost:3001",
						"DEPLOYMENT_MODE=onpremise",
						"HYBRID_SMTP_HOST=smtp.gmail.com",
						"HYBRID_SMTP_PORT=465",
						"HYBRID_SMTP_SECURE=true",
						"STORAGE_MIRROR_NODE_ID=laptop-test",
						"GATEWAY_BIND=127.0.0.1",
						"PADDLEOCR_TOKEN=synthetic-ocr-token-at-least-32-characters",
						"LOCAL_STORAGE_TOKEN=synthetic-file-token-at-least-32-characters",
						"HYBRID_DATABASE_URL=postgresql://synthetic:synthetic@remote.example.invalid/accounting",
						"HYBRID_REALTIME_DATABASE_URL=postgresql://synthetic:synthetic@remote.example.invalid/accounting",
						"LOCAL_MIRROR_ADMIN_PASSWORD=synthetic-admin-password-at-least-32-characters",
						"LOCAL_MIRROR_APP_PASSWORD=synthetic-app-password-at-least-32-characters",
					].join("\n")
				)
				const files = [
					"docker-compose.yml",
					"docker-compose.hybrid.yml",
					...(databaseMirror ? ["docker-compose.database-mirror.yml"] : []),
					"docker-compose.hybrid.laptop.yml",
					...(databaseMirror ? ["docker-compose.database-mirror.laptop.yml"] : []),
				]
				const result = spawnSync(
					"docker",
					[
						"compose",
						"-p",
						"qaccounting-hybrid-laptop",
						"--env-file",
						envFile,
						...files.flatMap(file => ["-f", file]),
						"config",
						"--no-env-resolution",
						"--format",
						"json",
					],
					{ cwd: root, encoding: "utf8", env: { PATH: process.env.PATH, HOME: process.env.HOME } }
				)
				assert.equal(result.status, 0, result.stderr)
				const config = JSON.parse(result.stdout)
				const { services } = config
				assert.equal(services.backend.environment.DEPLOYMENT_MODE, "onpremise")
				assert.equal(services.backend.environment.BACKGROUND_JOBS_ENABLED, "false")
				assert.equal(services.backend.environment.STORAGE_MIRROR_REQUIRE_LOCAL_COPY, undefined)
				assert.equal(
					services.backend.volumes.find(v => v.target === "/data/backups"),
					undefined
				)
				assert.equal(services.backend.environment.HYBRID_SMTP_HOST, "smtp.gmail.com")
				assert.equal(services.backend.environment.HYBRID_SMTP_PORT, "465")
				assert.equal(services.backend.environment.HYBRID_SMTP_SECURE, "true")
				const mount = services["local-files"].volumes.find(
					volume => volume.target === "/data/files"
				)
				assert.equal(mount.type, "volume")
				assert.equal(mount.source, "laptop-private-files")
				assert.equal(services.backend.image, "qaccounting-hybrid-laptop-backend")
				assert.equal(services["local-files"].image, services.backend.image)
				assert.equal(services.web.image, "qaccounting-hybrid-laptop-web")
				assert.equal(services.backend.container_name, "qaccounting-hybrid-laptop-backend")
				assert.equal(services.web.build.args.NEXT_PUBLIC_APP_URL, "http://localhost:3001")
				assert.equal(services.web.environment.NEXT_PUBLIC_API_BASE_URL, "http://localhost:3001/api")
				assert.match(
					services.backend.environment.DATABASE_URL,
					/@remote\.example\.invalid\/accounting$/
				)
				assert.equal(services.backend.depends_on?.postgres, undefined)
				assert.ok(services.gateway.ports.every(port => port.host_ip === "127.0.0.1"))
				assert.equal(
					config.volumes["laptop-private-files"].name,
					"qaccounting-hybrid-laptop_laptop-private-files"
				)
				if (databaseMirror) {
					const dbMount = services.postgres.volumes.find(
						volume => volume.target === "/var/lib/postgresql/data"
					)
					assert.equal(dbMount.type, "volume")
					assert.equal(dbMount.source, "laptop-postgres-data")
					assert.equal(services.postgres.ports, undefined)
					assert.equal(services.postgres.environment.POSTGRES_DB, "qaccounting")
				} else assert.equal(services.postgres, undefined)
			} finally {
				rmSync(directory, { recursive: true, force: true })
			}
		}
	)

test("laptop setup selects repository root env, isolated project and optional database volumes", () => {
	const directory = mkdtempSync(join(tmpdir(), "qcas-laptop-setup-"))
	try {
		for (const folder of ["scripts", "bin", "apps/backend", "apps/web", "caller"])
			mkdirSync(join(directory, folder), { recursive: true })
		copyFileSync(
			join(root, "scripts/setup-hybrid-files.sh"),
			join(directory, "scripts/setup-hybrid-files.sh")
		)
		writeFileSync(join(directory, ".env"), "# synthetic\n")
		const log = join(directory, "calls")
		const mock = join(directory, "bin/docker")
		writeFileSync(
			mock,
			`#!/bin/sh
printf '%s\\n' "$*" >> "$DOCKER_LOG"
case "$*" in *"config --images "*) printf '%s\\n' qaccounting-hybrid-laptop-backend qaccounting-hybrid-laptop-web nginx:stable-alpine ;; esac
`
		)
		chmodSync(mock, 0o700)
		const result = spawnSync(
			"sh",
			[
				join(directory, "scripts/setup-hybrid-files.sh"),
				"--target",
				"laptop",
				"--database-mirror",
				"--no-build",
			],
			{
				cwd: join(directory, "caller"),
				encoding: "utf8",
				env: { PATH: `${join(directory, "bin")}:${process.env.PATH}`, DOCKER_LOG: log },
			}
		)
		assert.equal(result.status, 0, result.stderr)
		const calls = readFileSync(log, "utf8").trim().split("\n")
		const composeCalls = calls.filter(call => call.startsWith("compose "))
		assert.ok(composeCalls.every(call => call.includes("--project-name qaccounting-hybrid-laptop")))
		assert.ok(composeCalls.every(call => call.includes(`--env-file ${join(directory, ".env")} `)))
		assert.ok(
			composeCalls.every(call =>
				call.includes(
					"-f docker-compose.database-mirror.yml -f docker-compose.hybrid.laptop.yml -f docker-compose.database-mirror.laptop.yml"
				)
			)
		)
		assert.ok(composeCalls.some(call => /up .* postgres$/.test(call)))
		assert.doesNotMatch(calls.join("\n"), /--apply|bootstrap|seed|--ensure-models|compose.* build /)
		assert.match(result.stdout, /remote writer is unchanged/)
		const invalid = spawnSync("sh", ["scripts/setup-hybrid-files.sh", "--target", "unknown"], {
			cwd: directory,
			encoding: "utf8",
			env: { PATH: `${join(directory, "bin")}:${process.env.PATH}`, DOCKER_LOG: log },
		})
		assert.equal(invalid.status, 2)
	} finally {
		rmSync(directory, { recursive: true, force: true })
	}
})
