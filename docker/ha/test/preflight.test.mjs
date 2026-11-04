import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import test from "node:test"

const root = resolve(import.meta.dirname, "../../..")
const script = join(root, "docker/ha/check-database.sh")

function fixture() {
	const directory = mkdtempSync(join(tmpdir(), "qcas-ha-preflight-"))
	mkdirSync(join(directory, "bin"))
	const service = join(directory, "private-services")
	writeFileSync(service, "# Synthetic test service; never connects to a database.\n", {
		mode: 0o600,
	})
	writeFileSync(
		join(directory, "bin/psql"),
		'#!/bin/sh\nprintf "%s\\n" "$@" > "$TEST_ARGUMENTS"\nprintf "%s" "$PGOPTIONS" > "$TEST_OPTIONS"\nif [ "${TEST_FAILURE:-false}" = true ]; then printf "%s\\n" "postgres://private-user:synthetic-secret@private-host/database" >&2; exit 1; fi\nprintf "%s\\n" "${TEST_REPORT}"\n',
		{ mode: 0o700 }
	)
	const report = {
		database: "accounting_pos",
		walLevel: "logical",
		automaticFailoverConfigured: false,
	}
	const baseEnvironment = {
		PATH: `${join(directory, "bin")}:${process.env.PATH}`,
		TEST_ARGUMENTS: join(directory, "arguments"),
		TEST_OPTIONS: join(directory, "options"),
		TEST_REPORT: JSON.stringify(report),
		PGOPTIONS: "-c default_transaction_read_only=off",
	}
	return {
		directory,
		report,
		arguments: () => readFileSync(join(directory, "arguments"), "utf8"),
		options: () => readFileSync(join(directory, "options"), "utf8"),
		run(args = [], environment = {}) {
			return spawnSync(
				"sh",
				[
					script,
					"--service",
					"cloud-audit",
					"--database",
					"accounting_pos",
					"--service-file",
					service,
					...args,
				],
				{
					cwd: root,
					env: { ...baseEnvironment, ...environment },
					encoding: "utf8",
				}
			)
		},
		close: () => rmSync(directory, { recursive: true, force: true }),
	}
}

test("preflight uses a named private service, read-only PostgreSQL options and only the reviewed SQL file", () => {
	const f = fixture()
	try {
		const result = f.run()
		assert.equal(result.status, 0, result.stderr)
		assert.deepEqual(JSON.parse(result.stdout), f.report)
		assert.match(f.arguments(), /--no-password/)
		assert.match(f.arguments(), /--dbname=service=cloud-audit/)
		assert.match(f.arguments(), /--set=expected_database=accounting_pos/)
		assert.match(f.arguments(), /--set=application_schema=public/)
		assert.match(f.arguments(), /--file=.*docker\/ha\/preflight\.sql/)
		assert.equal(f.options(), "-c default_transaction_read_only=on -c statement_timeout=5000")
		assert.doesNotMatch(f.arguments(), /postgres:\/\/|password=/)
	} finally {
		f.close()
	}
})

test("connection failures do not expose credentials or private connection diagnostics", () => {
	const f = fixture()
	try {
		const result = f.run([], { TEST_FAILURE: "true" })
		assert.equal(result.status, 1)
		assert.match(result.stderr, /Database preflight failed/)
		assert.doesNotMatch(
			result.stdout + result.stderr,
			/private-user|synthetic-secret|private-host|postgres:\/\//
		)
	} finally {
		f.close()
	}
})

test("invalid service/schema and unknown options fail before invoking PostgreSQL", () => {
	for (const args of [
		["--service", "postgres://bad"],
		["--schema", "public;select 1"],
		["--unexpected"],
		["--database"],
	]) {
		const f = fixture()
		try {
			assert.notEqual(f.run(args).status, 0)
			assert.equal(existsSync(join(f.directory, "arguments")), false)
		} finally {
			f.close()
		}
	}
})

test("readiness SQL is metadata-only, expected-database guarded and does not claim automatic failover", () => {
	const sql = readFileSync(join(root, "docker/ha/preflight.sql"), "utf8")
	assert.match(sql, /BEGIN READ ONLY/)
	assert.match(sql, /current_database\(\) = :'expected_database'/)
	assert.match(sql, /WHERE n\.nspname = :'application_schema'/)
	assert.match(sql, /'automaticFailoverConfigured', false/)
	assert.doesNotMatch(
		sql,
		/\b(?:INSERT|UPDATE|DELETE|ALTER|CREATE|DROP)\b|pg_authid|rolpassword|subconninfo/i
	)
	assert.match(sql, /ROLLBACK;/)
})

test("operator replication templates are disabled by default and preserve existing databases", () => {
	for (const name of ["publisher.sql.example", "subscriber.sql.example"]) {
		const sql = readFileSync(join(root, "docker/ha", name), "utf8")
		assert.match(sql, /\\set apply false/)
		assert.match(sql, /\\if :apply/)
		assert.match(sql, /current_database\(\) = :'expected_database'/)
		assert.doesNotMatch(sql, /\bDROP DATABASE\b|\bCREATE DATABASE\b/i)
	}
	const subscriber = readFileSync(join(root, "docker/ha/subscriber.sql.example"), "utf8")
	assert.match(subscriber, /enabled = false/)
	assert.match(subscriber, /create_slot = false/)
	assert.match(subscriber, /LOCAL_MIRROR_TABLES_NOT_EMPTY/)
	assert.match(subscriber, /\\getenv source_conninfo QCAS_SOURCE_REPLICATION_CONNINFO/)
})

const dockerAvailable =
	spawnSync("docker", ["compose", "version"], { encoding: "utf8" }).status === 0
test(
	"witness configuration is standalone, pinned, private-address bound and mutual-TLS protected",
	{ skip: !dockerAvailable },
	() => {
		const directory = mkdtempSync(join(tmpdir(), "qcas-ha-compose-"))
		try {
			const environment = join(directory, "synthetic.env")
			writeFileSync(
				environment,
				[
					"HA_CLUSTER_TOKEN=synthetic-cluster",
					"HA_MEMBER_NAME=local",
					"HA_MEMBER_IP=192.0.2.11",
					"HA_MEMBER_DNS=local.example.invalid",
					"HA_LOCAL_DNS=local.example.invalid",
					"HA_CLOUD_DNS=cloud.example.invalid",
					"HA_WITNESS_DNS=witness.example.invalid",
					`HA_ETCD_DATA=${directory}/etcd`,
					`HA_TLS_DIRECTORY=${directory}/tls`,
				].join("\n")
			)
			const result = spawnSync(
				"docker",
				[
					"compose",
					"--env-file",
					environment,
					"-f",
					"docker-compose.ha-witness.yml",
					"config",
					"--format",
					"json",
				],
				{
					cwd: root,
					env: { PATH: process.env.PATH, HOME: process.env.HOME },
					encoding: "utf8",
				}
			)
			assert.equal(result.status, 0, result.stderr)
			const config = JSON.parse(result.stdout)
			assert.deepEqual(Object.keys(config.services), ["ha-witness"])
			const witness = config.services["ha-witness"]
			assert.equal(witness.image, "gcr.io/etcd-development/etcd:v3.7.3")
			assert.equal(witness.network_mode, "host")
			assert.ok(witness.command.includes("--listen-client-urls=https://192.0.2.11:2379"))
			assert.ok(witness.command.includes("--client-cert-auth=true"))
			assert.ok(witness.command.includes("--peer-client-cert-auth=true"))
			assert.equal(witness.ports, undefined)
			assert.equal(witness.volumes.find(v => v.target === "/tls").read_only, true)
			assert.ok(witness.volumes.every(v => v.bind.create_host_path === false))
			const gateway = readFileSync(join(root, "docker/ha/write-gateway.disabled.cfg"), "utf8")
			assert.doesNotMatch(gateway, /^\s*(?:listen|frontend|backend)\s/m)
		} finally {
			rmSync(directory, { recursive: true, force: true })
		}
	}
)

test(
	"optional local database target does not replace or block the existing cloud writer",
	{ skip: !dockerAvailable },
	() => {
		const directory = mkdtempSync(join(tmpdir(), "qcas-database-mirror-config-"))
		try {
			const environment = join(directory, "synthetic.env")
			const source = "postgresql://synthetic:fixture-only@cloud.example.invalid/accounting_pos"
			const direct =
				"postgresql://synthetic:fixture-only@cloud-direct.example.invalid/accounting_pos"
			writeFileSync(
				environment,
				[
					"APP_URL=https://qaccounting.example.invalid",
					"STORAGE_MIRROR_NODE_ID=aws-test",
					"PADDLEOCR_TOKEN=synthetic-ocr-token-at-least-32-characters",
					"LOCAL_STORAGE_TOKEN=synthetic-local-token-at-least-32-characters",
					`HYBRID_DATABASE_URL=${source}`,
					`HYBRID_REALTIME_DATABASE_URL=${direct}`,
					"LOCAL_MIRROR_ADMIN_PASSWORD=synthetic-local-admin-0123456789012345",
					"LOCAL_MIRROR_APP_PASSWORD=synthetic-local-app-012345678901234567",
				].join("\n")
			)
			const result = spawnSync(
				"docker",
				[
					"compose",
					"--env-file",
					environment,
					"-f",
					"docker-compose.yml",
					"-f",
					"docker-compose.hybrid.yml",
					"-f",
					"docker-compose.database-mirror.yml",
					"config",
					"--no-env-resolution",
					"--format",
					"json",
				],
				{
					cwd: root,
					env: { PATH: process.env.PATH, HOME: process.env.HOME },
					encoding: "utf8",
				}
			)
			assert.equal(result.status, 0, result.stderr)
			const { services } = JSON.parse(result.stdout)
			assert.equal(services.backend.environment.DATABASE_URL, source)
			assert.equal(services.backend.environment.REALTIME_DATABASE_URL, direct)
			assert.equal(services.backend.environment.STORAGE_MIRROR_DATABASE_URL, direct)
			for (const service of ["backend", "web", "gateway", "local-files", "ocr-worker"]) {
				assert.equal(services[service].depends_on?.postgres, undefined)
			}
			const postgres = services.postgres
			assert.equal(postgres.image, "postgres:16-alpine")
			assert.equal(postgres.ports, undefined)
			assert.equal(postgres.environment.POSTGRES_DB, "qaccounting")
			assert.equal(postgres.environment.POSTGRES_USER, "postgres")
			assert.notEqual(
				postgres.environment.POSTGRES_PASSWORD,
				postgres.environment.ONPREM_DB_PASSWORD
			)
			assert.equal(postgres.command == null, true)
			assert.equal(postgres.entrypoint == null, true)
			const data = postgres.volumes.find(v => v.target === "/var/lib/postgresql/data")
			assert.equal(data.type, "bind")
			assert.equal(data.source, "/data/qcas/postgres")
			assert.equal(data.bind.create_host_path, false)
			assert.equal(
				postgres.volumes.find(v => v.target === "/docker-entrypoint-initdb.d/10-init-app.sh")
					.read_only,
				true
			)
		} finally {
			rmSync(directory, { recursive: true, force: true })
		}
	}
)
