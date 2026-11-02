import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import test from "node:test"

const root = resolve(import.meta.dirname, "../..")
const docker = spawnSync("docker", ["compose", "version"], { encoding: "utf8" })
for (const dataDisk of [false, true])
	test(
		`merged on-premise deployment ${dataDisk ? "binds /data/qcas" : "uses named volumes"} and isolates local settings`,
		{ skip: docker.status !== 0 },
		() => {
			const temporary = mkdtempSync(join(tmpdir(), "accounting-compose-check-"))
			try {
				const envFile = join(temporary, "synthetic.env")
				writeFileSync(
					envFile,
					[
						"APP_URL=http://192.0.2.10:3001",
						"PADDLEOCR_TOKEN=synthetic-ocr-token-at-least-32-characters",
						"BETTER_AUTH_SECRET=synthetic-auth-secret-at-least-32-characters",
						"POSTGRES_PASSWORD=synthetic-admin-password-0123456789",
						"ONPREM_DB_PASSWORD=synthetic-app-password-012345678901",
						"SMTP_HOST=mail.lan",
						"EMAIL_USER=accounting@example.invalid",
					].join("\n")
				)
				const result = spawnSync(
					"docker",
					[
						"compose",
						"-p",
						"qaccounting-onprem",
						"--env-file",
						envFile,
						"-f",
						"docker-compose.yml",
						"-f",
						"docker-compose.onprem.yml",
						...(dataDisk ? ["-f", "docker-compose.data-disk.yml"] : []),
						"config",
						"--no-env-resolution",
						"--format",
						"json",
					],
					{ cwd: root, encoding: "utf8", env: { PATH: process.env.PATH, HOME: process.env.HOME } }
				)
				assert.equal(result.status, 0, result.stderr)
				const { services } = JSON.parse(result.stdout)
				const backend = services.backend
				assert.equal(backend.environment.DEPLOYMENT_MODE, "onpremise")
				assert.equal(backend.environment.FRONTEND_URL, "http://192.0.2.10:3001")
				assert.match(backend.environment.DATABASE_URL, /@postgres:5432\/qaccounting$/)
				assert.equal(backend.environment.DATABASE_URL, backend.environment.REALTIME_DATABASE_URL)
				assert.equal(backend.environment.SMTP_HOST, "mail.lan")
				assert.equal(backend.environment.EMAIL_USER, "accounting@example.invalid")
				assert.equal(backend.environment.EMAIL_PASS, "")
				assert.equal(services.postgres.ports, undefined)
				assert.equal(
					backend.volumes.find(v => v.target === "/data/files").source,
					dataDisk ? "/data/qcas/uploads" : "onprem-backend-files"
				)
				if (dataDisk) {
					for (const [service, target, source] of [
						["backend", "/data/files", "/data/qcas/uploads"],
						["postgres", "/var/lib/postgresql/data", "/data/qcas/postgres"],
						["ocr-worker", "/models", "/data/qcas/ocr-models"],
					]) {
						const mounts = services[service].volumes.filter(v => v.target === target)
						assert.equal(mounts.length, 1)
						assert.equal(mounts[0].type, "bind")
						assert.equal(mounts[0].source, source)
						assert.equal(mounts[0].bind.create_host_path, false)
					}
					assert.equal(backend.environment.LOCAL_STORAGE_PATH, "/data/files")
					assert.ok(
						services.postgres.volumes.some(
							v => v.target === "/docker-entrypoint-initdb.d/10-init-app.sh" && v.read_only
						)
					)
				}
				assert.deepEqual(services["ocr-worker"].command, ["python", "-m", "worker"])
				assert.equal(services.web.build.args.NEXT_PUBLIC_APP_URL, "http://192.0.2.10:3001")
			} finally {
				rmSync(temporary, { recursive: true, force: true })
			}
		}
	)
