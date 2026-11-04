import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import vm from "node:vm"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..")
const require = createRequire(join(root, "apps/backend/package.json"))
const { Pool } = require("pg")
const ts = createRequire(join(root, "package.json"))("typescript")
const postgresBin = process.env.QCAS_TEST_POSTGRES_BIN || "/opt/homebrew/opt/postgresql@17/bin"
const canRun = existsSync(join(postgresBin, "initdb")) && existsSync(join(postgresBin, "pg_ctl"))

function emittedAdapter(filename = "mirror-manifest.ts") {
	const source = readFileSync(
		join(root, "apps/backend/src/modules/storage-mirror", filename),
		"utf8"
	)
	const compiled = ts.transpileModule(source, {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
	}).outputText
	const module = { exports: {} }
	vm.runInNewContext(compiled, {
		module,
		__dirname: join(root, "apps/backend/src/modules/storage-mirror"),
		exports: module.exports,
		Buffer,
		Date,
		require: name => {
			if (name === "@repo/db/client") return {}
			if (name.startsWith("node:") || name === "pg") return require(name)
			throw new Error(`Unexpected import: ${name}`)
		},
	})
	return module.exports
}

// Load only the production storage modules; no application bootstrap or env files.
const storageModules = new Map()
function emittedStorage(relative) {
	const filename = resolve(root, "apps/backend/src/modules", relative)
	if (storageModules.has(filename)) return storageModules.get(filename)
	const module = { exports: {} }
	storageModules.set(filename, module.exports)
	const compiled = ts.transpileModule(readFileSync(filename, "utf8"), {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
			esModuleInterop: true,
		},
	}).outputText
	vm.runInNewContext(compiled, {
		module,
		exports: module.exports,
		Buffer,
		Date,
		AbortController,
		setTimeout,
		clearTimeout,
		process: { platform: process.platform },
		require: name =>
			name.startsWith(".")
				? emittedStorage(resolve(dirname(filename), `${name}.ts`))
				: require(name),
	})
	return module.exports
}

function command(binary, args) {
	const result = spawnSync(join(postgresBin, binary), args, { encoding: "utf8", timeout: 30_000 })
	assert.equal(result.status, 0, `${binary} failed: ${result.stderr || result.error?.message}`)
}

test(
	"real PostgreSQL preserves durable mirror intent, atomic publication, tombstones and retry fences",
	{ skip: !canRun, timeout: 60_000 },
	async () => {
		const temporary = realpathSync(mkdtempSync(join(tmpdir(), "qcas-mirror-pg-")))
		const data = join(temporary, "data")
		const socket = join(temporary, "socket")
		mkdirSync(socket, { mode: 0o700 })
		let started = false
		let pool
		try {
			command("initdb", [
				"-D",
				data,
				"-U",
				"mirror_test",
				"--auth=trust",
				"--no-locale",
				"--encoding=UTF8",
				"--no-instructions",
			])
			// No TCP listener, no host application URLs, no inherited connection credentials.
			command("pg_ctl", [
				"-D",
				data,
				"-l",
				join(temporary, "postgres.log"),
				"-o",
				`-c listen_addresses='' -k ${socket} -p 55439`,
				"-w",
				"start",
			])
			started = true
			pool = new Pool({
				host: socket,
				port: 55439,
				user: "mirror_test",
				database: "postgres",
				connectionTimeoutMillis: 2000,
				max: 5,
			})
			const migration = readFileSync(
				join(root, "packages/db/src/migrations/20261103010000_storage_mirror.sql"),
				"utf8"
			)
			const nodesMigration = readFileSync(
				join(root, "packages/db/src/migrations/20261103020000_storage_mirror_nodes.sql"),
				"utf8"
			)
			const { inspectMirrorSchema, runMirrorSchemaCommand } = emittedAdapter("schema-command.ts")
			assert.equal((await inspectMirrorSchema(pool)).status, "missing")
			const commandPool = () =>
				new Pool({
					host: socket,
					port: 55439,
					user: "mirror_test",
					database: "postgres",
					connectionTimeoutMillis: 2000,
					max: 2,
				})
			const { PostgresStorageMirrorManifest, MirrorManifestBusyError, MirrorManifestStateError } =
				emittedAdapter()
			await pool.query(migration)
			assert.equal((await inspectMirrorSchema(pool)).status, "upgrade-required")
			await assert.rejects(
				new PostgresStorageMirrorManifest(pool, "new-node").current("schema-probe"),
				/version 2 is required/
			)
			// Simulate an existing v1 disk acknowledgement and a published tombstone.
			// Upgrading must preserve all history and pointers, without trusting that disk on a laptop.
			const upgradeKey = "companies/upgrade-probe/profile/11111111-1111-4111-8111-111111111111.png"
			const upgradePut = randomUUID(),
				upgradeDelete = randomUUID()
			await pool.query(
				`INSERT INTO public.storage_mirror_generations
				(generation, logical_key, operation, sha256, byte_size, content_type, status, local_available, cloud_available, acknowledged_at)
				VALUES ($1,$2,'put',$3,8,'image/png','published',true,true,now())`,
				[upgradePut, upgradeKey, "a".repeat(64)]
			)
			await pool.query(
				`INSERT INTO public.storage_mirror_generations
				(generation, logical_key, operation, source_generation, byte_size, status, local_available, cloud_available)
				VALUES ($1,$2,'delete',$3,0,'published',true,true)`,
				[upgradeDelete, upgradeKey, upgradePut]
			)
			await pool.query("INSERT INTO public.storage_mirror_current VALUES ($1,$2)", [
				upgradeKey,
				upgradeDelete,
			])
			const beforeUpgrade = (
				await pool.query("SELECT * FROM public.storage_mirror_generations ORDER BY generation")
			).rows
			const applied = await runMirrorSchemaCommand(
				["--apply"],
				{ DATABASE_URL: "postgresql://synthetic-test-only" },
				{ poolFactory: commandPool }
			)
			assert.equal(applied.status, "applied")
			assert.equal(applied.version, 2)
			assert.equal((await inspectMirrorSchema(pool)).status, "compatible")
			assert.deepEqual(
				(await pool.query("SELECT * FROM public.storage_mirror_generations ORDER BY generation"))
					.rows,
				beforeUpgrade
			)
			const unknownNode = await new PostgresStorageMirrorManifest(pool, "new-node").current(
				upgradeKey
			)
			assert.equal(unknownNode.generation, upgradeDelete)
			assert.equal(unknownNode.operation, "delete")
			assert.equal(unknownNode.cloudAvailable, true)
			assert.equal(
				unknownNode.localAvailable,
				false,
				"a new node never inherits the v1 global disk acknowledgement"
			)
			await pool.query(nodesMigration)
			// Fresh installs use both reviewed migrations, while reruns are catalog-only.
			await pool.query("CREATE DATABASE mirror_fresh")
			const freshPool = () =>
				new Pool({
					host: socket,
					port: 55439,
					user: "mirror_test",
					database: "mirror_fresh",
					max: 2,
				})
			assert.equal(
				(
					await runMirrorSchemaCommand(
						["--apply"],
						{ DATABASE_URL: "postgresql://synthetic-test-only" },
						{ poolFactory: freshPool }
					)
				).version,
				2
			)
			assert.equal(
				(
					await runMirrorSchemaCommand(
						["--apply"],
						{ DATABASE_URL: "postgresql://synthetic-test-only" },
						{ poolFactory: freshPool }
					)
				).status,
				"compatible"
			)
			// Remove only the synthetic upgrade probe after checking its preservation.
			await pool.query("DELETE FROM public.storage_mirror_current WHERE logical_key=$1", [
				upgradeKey,
			])
			await pool.query("DELETE FROM public.storage_mirror_generations WHERE generation=$1", [
				upgradeDelete,
			])
			await pool.query("DELETE FROM public.storage_mirror_generations WHERE generation=$1", [
				upgradePut,
			])
			const manifest = new PostgresStorageMirrorManifest(pool, "aws-test")
			const key = "companies/company-a/profile/11111111-1111-4111-8111-111111111111.png"
			const generation = randomUUID()
			const intent = {
				generation,
				operation: "put",
				sha256: "a".repeat(64),
				size: 8,
				contentType: "image/png",
				metadata: { originalName: "source.png" },
				companyId: "company-a",
			}
			await manifest.withKeyLock(key, async store => {
				await store.begin(intent)
				assert.equal(
					await manifest.current(key),
					null,
					"an unacknowledged intent must not become readable"
				)
				await assert.rejects(store.publish(generation), MirrorManifestStateError)
				await store.acknowledge(generation, "local")
				await store.publish(generation)
			})
			assert.equal((await manifest.current(key)).generation, generation)
			assert.equal((await manifest.dueRepairs(10))[0].generation, generation)
			assert.equal((await manifest.listCurrent("companies/company-a/", 10)).length, 1)
			assert.equal((await manifest.listCurrent("companies/company-b/", 10)).length, 0)
			const reopened = new PostgresStorageMirrorManifest(pool, "aws-test")
			assert.equal(
				(await reopened.current(key)).localAvailable,
				true,
				"acknowledgement must survive a new adapter"
			)
			const laptop = new PostgresStorageMirrorManifest(pool, "laptop-test")
			assert.equal(
				(await laptop.current(key)).localAvailable,
				false,
				"AWS disk acknowledgement is not a laptop copy"
			)
			assert.equal((await laptop.dueRepairs(10))[0].generation, generation)
			await laptop.withKeyLock(key, async store => {
				await store.acknowledge(generation, "local")
				await store.markRepairFailure(generation, "cloud", new Date(Date.now() + 60_000))
			})
			assert.equal((await laptop.current(key)).localAvailable, true)
			assert.equal((await laptop.current(key)).cloudAttempts, 1)
			assert.equal(
				(await reopened.current(key)).cloudAttempts,
				0,
				"laptop retries cannot change AWS retry state"
			)
			await laptop.withKeyLock(key, store => store.markUnavailable(generation, "local"))
			assert.equal((await laptop.current(key)).localAvailable, false)
			assert.equal(
				(await reopened.current(key)).localAvailable,
				true,
				"a laptop disk failure cannot clear the AWS copy"
			)
			const failed = randomUUID()
			await reopened.withKeyLock(key, async store => {
				await store.begin({ ...intent, generation: failed })
				await store.abandon(failed)
			})
			assert.equal(
				(await reopened.current(key)).generation,
				generation,
				"failed replacement preserves the visible prior version"
			)
			assert.deepEqual(
				(await reopened.dueRepairs(10)).map(row => row.generation),
				[generation],
				"abandoned rows never retry"
			)
			await reopened.withKeyLock(key, async store => {
				await assert.rejects(
					manifest.withKeyLock(key, async () => {}),
					MirrorManifestBusyError
				)
				await store.markRepairFailure(generation, "cloud", new Date(Date.now() + 60_000))
			})
			assert.equal(
				(await reopened.dueRepairs(10)).length,
				0,
				"backoff removes a failed repair from the due batch"
			)
			await reopened.withKeyLock(key, async store => {
				await store.acknowledge(generation, "cloud")
				await store.markUnavailable(generation, "local")
			})
			await laptop.withKeyLock(key, store =>
				store.markCloudUnreachable(generation, new Date(Date.now() + 60_000))
			)
			assert.equal(
				(await reopened.current(key)).cloudAvailable,
				true,
				"laptop WAN failure cannot declare the shared S3 object lost"
			)
			assert.equal((await reopened.current(key)).cloudAttempts, 0)
			assert.equal(
				(await laptop.dueRepairs(10)).length,
				0,
				"missing laptop copy respects its own WAN backoff"
			)
			assert.equal(
				(await reopened.dueRepairs(10))[0].localAvailable,
				false,
				"lost acknowledged copies reenter the retry queue"
			)
			await reopened.withKeyLock(key, async store => {
				await store.markUnavailable(generation, "cloud")
			})
			assert.equal((await reopened.current(key)).localAvailable, false)
			assert.equal(
				(await reopened.current(key)).cloudAvailable,
				false,
				"both lost copies remain a published, unavailable object, not legacy fallback"
			)
			const tombstone = randomUUID()
			await reopened.withKeyLock(key, async store => {
				await store.begin({
					generation: tombstone,
					operation: "delete",
					sourceGeneration: generation,
					size: 0,
					companyId: "company-a",
				})
				await store.publish(tombstone)
			})
			const logicalDelete = await reopened.current(key)
			assert.equal(logicalDelete.operation, "delete")
			assert.equal(logicalDelete.localAvailable, false)
			assert.equal(logicalDelete.cloudAvailable, false)
			assert.equal(
				(
					await pool.query(
						"SELECT acknowledged_at FROM public.storage_mirror_generations WHERE generation = $1",
						[tombstone]
					)
				).rows[0].acknowledged_at,
				null,
				"logical deletion must not falsely record a completed provider purge"
			)
			await reopened.withKeyLock(key, async store => {
				await store.markRepairFailure(tombstone, "local", new Date(Date.now() - 1_000))
				await store.markRepairFailure(tombstone, "cloud", new Date(Date.now() - 1_000))
			})
			assert.equal(
				(await reopened.current(key)).operation,
				"delete",
				"both cleanup failures keep the key logically deleted"
			)
			assert.equal((await reopened.listCurrent("companies/", 10)).length, 0)
			assert.deepEqual(
				(await reopened.dueRepairs(10)).map(row => row.generation),
				[tombstone]
			)
			await reopened.withKeyLock(key, async store => {
				await assert.rejects(store.acknowledge(generation, "local"), MirrorManifestStateError)
				await assert.rejects(
					store.markRepairFailure(generation, "cloud", new Date()),
					MirrorManifestStateError
				)
				await assert.rejects(store.markUnavailable(generation, "local"), MirrorManifestStateError)
				await store.acknowledge(tombstone, "local")
				await store.acknowledge(tombstone, "cloud")
			})
			assert.equal(
				(await reopened.dueRepairs(10)).length,
				0,
				"completed tombstones do not continue retrying"
			)
			// Exercise the real engine + real independent disk providers against the
			// shared SQL manifest. The cloud provider is a third disposable disk;
			// the laptop's WAN failure is injected without any external service.
			const { MirrorStorage } = emittedStorage("s3/mirror-storage.ts")
			const { LocalGenerationProvider } = emittedStorage("s3/mirror-provider.ts")
			const awsDisk = new LocalGenerationProvider(join(temporary, "aws-disk"))
			const laptopDisk = new LocalGenerationProvider(join(temporary, "laptop-disk"))
			const sharedCloud = new LocalGenerationProvider(join(temporary, "synthetic-cloud"))
			let laptopOffline = false,
				laptopCloudReads = 0
			const laptopCloud = {
				put: (...args) => {
					if (laptopOffline) throw new Error("synthetic laptop WAN outage")
					return sharedCloud.put(...args)
				},
				get: (...args) => {
					laptopCloudReads++
					if (laptopOffline) throw new Error("synthetic laptop WAN outage")
					return sharedCloud.get(...args)
				},
				delete: (...args) => {
					if (laptopOffline) throw new Error("synthetic laptop WAN outage")
					return sharedCloud.delete(...args)
				},
			}
			const awsStorage = new MirrorStorage(
				reopened,
				{ local: awsDisk, cloud: sharedCloud },
				{ cloudDestinationFingerprint: () => "a".repeat(64) }
			)
			const laptopStorage = new MirrorStorage(
				laptop,
				{ local: laptopDisk, cloud: laptopCloud },
				{ cloudDestinationFingerprint: () => "a".repeat(64) }
			)
			const crossKey = `companies/company-a/profile/${randomUUID()}.png`
			const outageKey = `companies/company-a/profile/${randomUUID()}.png`
			const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1])
			const crossRecord = await awsStorage.put(png, crossKey, "image/png")
			assert.equal((await laptop.current(crossKey)).localAvailable, false)
			await assert.rejects(laptopDisk.get(crossRecord, 100, new AbortController().signal), {
				name: "NotFound",
			})
			await laptopStorage.repairBatch(100)
			assert.equal((await laptop.current(crossKey)).localAvailable, true)
			assert.deepEqual(await laptopDisk.get(crossRecord, 100, new AbortController().signal), png)
			assert.equal((await reopened.current(crossKey)).localAvailable, true)
			laptopOffline = true
			const outageRecord = await awsStorage.put(png, outageKey, "image/png")
			await laptopStorage.repairBatch(100)
			assert.equal((await laptop.current(outageKey)).localAvailable, false)
			assert.equal((await reopened.current(outageKey)).cloudAvailable, true)
			const readsAfterOutage = laptopCloudReads
			await laptopStorage.repairBatch(100)
			assert.equal(
				laptopCloudReads,
				readsAfterOutage,
				"this node's cloud backoff prevents repeated source requests"
			)
			laptopOffline = false
			await pool.query(
				"UPDATE public.storage_mirror_nodes SET local_next_retry_at=now()-interval '1 second',cloud_next_retry_at=now()-interval '1 second' WHERE node_id=$1 AND generation=$2",
				["laptop-test", outageRecord.generation]
			)
			await laptopStorage.repairBatch(100)
			assert.equal((await laptop.current(outageKey)).localAvailable, true)
			assert.deepEqual(await laptopDisk.get(outageRecord, 100, new AbortController().signal), png)
			const wrongManifest = new PostgresStorageMirrorManifest(pool, "wrong-destination-test")
			let wrongDestinationCalls = 0
			const wrongCloud = {
				put: async () => {
					wrongDestinationCalls++
					throw Object.assign(new Error("wrong bucket missing"), { name: "NotFound" })
				},
				get: async () => {
					wrongDestinationCalls++
					throw Object.assign(new Error("wrong bucket missing"), { name: "NotFound" })
				},
				delete: async () => {
					wrongDestinationCalls++
				},
			}
			const wrongStorage = new MirrorStorage(
				wrongManifest,
				{
					local: new LocalGenerationProvider(join(temporary, "wrong-destination-disk")),
					cloud: wrongCloud,
				},
				{ cloudDestinationFingerprint: () => "b".repeat(64) }
			)
			await assert.rejects(wrongStorage.getFile(crossKey, 100), /temporarily unavailable/)
			assert.equal(
				(await reopened.current(crossKey)).cloudAvailable,
				true,
				"a different configured bucket cannot clear shared S3 availability"
			)
			const localOnlyKey = `companies/company-a/profile/${randomUUID()}.png`
			const localOnly = await wrongStorage.put(png, localOnlyKey, "image/png")
			assert.equal(
				localOnly.localAvailable,
				true,
				"cloud mismatch still permits an actual local save"
			)
			assert.equal(localOnly.cloudAvailable, false)
			assert.equal(wrongDestinationCalls, 0, "no operation may reach a mismatched bucket")
			assert.equal(
				(await pool.query("SELECT cloud_destination_fingerprint FROM public.storage_mirror_schema"))
					.rows[0].cloud_destination_fingerprint,
				"a".repeat(64)
			)
			await awsStorage.deleteFile(crossKey)
			await laptopStorage.repairBatch(100)
			await assert.rejects(laptopDisk.get(crossRecord, 100, new AbortController().signal), {
				name: "NotFound",
			})
			await assert.rejects(laptopStorage.getFile(crossKey, 100), { name: "NotFound" })
			const privateKey = "companies/company-b/profile/22222222-2222-4222-8222-222222222222.png"
			await assert.rejects(
				reopened.withKeyLock(privateKey, store =>
					store.begin({
						generation: randomUUID(),
						operation: "delete",
						sourceGeneration: generation,
						size: 0,
						companyId: "company-b",
					})
				),
				/foreign key/i,
				"a delete cannot target another key's generation"
			)
			// Kill the checked-out PostgreSQL backend while storage I/O is awaited.
			// The listener must keep Node alive and prevent publication without its lock.
			const interruptedKey = "companies/company-a/profile/33333333-3333-4333-8333-333333333333.png"
			const interruptedGeneration = randomUUID()
			let reportWaiting
			let finishProvider
			const waiting = new Promise(resolve => {
				reportWaiting = resolve
			})
			const provider = new Promise(resolve => {
				finishProvider = resolve
			})
			const interrupted = reopened.withKeyLock(interruptedKey, async store => {
				await store.begin({ ...intent, generation: interruptedGeneration })
				reportWaiting()
				await provider
				await store.acknowledge(interruptedGeneration, "local")
				await store.publish(interruptedGeneration)
			})
			// Attach the rejection handler before provoking a socket error.
			const rejected = assert.rejects(interrupted)
			await waiting
			const holder = await pool.query(
				"SELECT pid FROM pg_locks WHERE locktype = 'advisory' AND granted"
			)
			assert.equal(holder.rows.length, 1)
			await pool.query("SELECT pg_terminate_backend($1)", [holder.rows[0].pid])
			finishProvider()
			await rejected
			assert.equal(await reopened.current(interruptedKey), null)
			const interruptedState = (
				await pool.query(
					"SELECT status, local_available, cloud_available FROM public.storage_mirror_generations WHERE generation = $1",
					[interruptedGeneration]
				)
			).rows[0]
			assert.equal(interruptedState.status, "staging")
			assert.equal(interruptedState.local_available, false)
			assert.equal(interruptedState.cloud_available, false)
			// Run the installed Kit's real read-only push planner. Its unfiltered
			// plan would drop these raw-SQL tables; our exact exclusions must not.
			const dbRequire = createRequire(join(root, "packages/db/package.json"))
			const { pushSchema } = dbRequire("drizzle-kit/api-postgres")
			const { drizzle } = dbRequire("drizzle-orm/node-postgres")
			const { pgTable, integer } = dbRequire("drizzle-orm/pg-core")
			await pool.query(
				"CREATE TABLE public.storage_mirror_application_probe (id integer PRIMARY KEY); CREATE TABLE public.storage_mirror_current_archive (id integer PRIMARY KEY)"
			)
			const probe = pgTable("storage_mirror_application_probe", { id: integer("id").primaryKey() })
			const database = drizzle({ client: pool, schema: { probe } })
			const configFile = ts.createSourceFile(
				"drizzle.config.ts",
				readFileSync(join(root, "packages/db/drizzle.config.ts"), "utf8"),
				ts.ScriptTarget.Latest,
				true
			)
			let tableFilters
			const visit = node => {
				if (ts.isPropertyAssignment(node) && node.name.getText(configFile) === "tablesFilter") {
					assert.ok(ts.isArrayLiteralExpression(node.initializer))
					tableFilters = node.initializer.elements.map(value => {
						assert.ok(ts.isStringLiteral(value))
						return value.text
					})
				}
				ts.forEachChild(node, visit)
			}
			visit(configFile)
			assert.ok(tableFilters)
			const rawPlan = await pushSchema({ probe }, database, undefined, {
				schemas: ["public"],
				tables: [],
			})
			const filteredPlan = await pushSchema({ probe }, database, undefined, {
				schemas: ["public"],
				tables: tableFilters,
			})
			for (const name of [
				"storage_mirror_schema",
				"storage_mirror_nodes",
				"storage_mirror_generations",
				"storage_mirror_current",
			]) {
				assert.ok(
					rawPlan.sqlStatements.some(statement => statement.includes(`DROP TABLE "${name}"`)),
					`unfiltered planner should reveal deletion risk for ${name}`
				)
				assert.ok(
					filteredPlan.sqlStatements.every(statement => !statement.includes(`"${name}"`)),
					`filtered planner must leave ${name} unmanaged`
				)
			}
			assert.ok(
				filteredPlan.sqlStatements.some(statement =>
					statement.includes('DROP TABLE "storage_mirror_current_archive"')
				),
				"ordinary similarly named tables must remain managed"
			)
			assert.ok(
				filteredPlan.sqlStatements.every(
					statement => !statement.includes('DROP TABLE "storage_mirror_application_probe"')
				)
			)
			assert.equal(
				(
					await pool.query(
						"SELECT generation FROM public.storage_mirror_current WHERE logical_key = $1",
						[key]
					)
				).rows[0].generation,
				tombstone,
				"read-only plans must not apply DDL or discard the retry manifest"
			)
			await pool.query(
				"ALTER TABLE public.storage_mirror_generations ALTER COLUMN byte_size TYPE bigint"
			)
			assert.equal((await inspectMirrorSchema(pool)).status, "incompatible")
			await assert.rejects(
				runMirrorSchemaCommand(
					["--apply"],
					{ DATABASE_URL: "postgresql://synthetic-test-only" },
					{ poolFactory: commandPool, readSql: () => migration }
				),
				/MIRROR_SCHEMA_INCOMPATIBLE/
			)
			await assert.rejects(pool.query(nodesMigration), /Incompatible storage mirror relation shape/)
			await pool.query("ROLLBACK")
			assert.equal(
				(
					await pool.query(
						"SELECT generation FROM public.storage_mirror_current WHERE logical_key = $1",
						[key]
					)
				).rows[0].generation,
				tombstone,
				"shape refusal preserves committed file history"
			)
		} finally {
			if (pool) await pool.end()
			if (started) command("pg_ctl", ["-D", data, "-m", "immediate", "-w", "stop"])
			rmSync(temporary, { recursive: true, force: true })
		}
	}
)
