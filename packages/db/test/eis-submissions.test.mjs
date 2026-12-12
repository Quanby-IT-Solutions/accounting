import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import * as crypto from "node:crypto"
import { existsSync, realpathSync } from "node:fs"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import net from "node:net"
import { tmpdir } from "node:os"
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"
import * as drizzle from "drizzle-orm"
import { PgDialect } from "drizzle-orm/pg-core"
import pg from "pg"
import ts from "typescript"

const prefix = "bir-eis-private-postgres-"
const bin =
	process.platform === "win32" ? "C:/Program Files/PostgreSQL/18/bin" : "/usr/lib/postgresql/18/bin"
const binary = name => join(bin, `${name}${process.platform === "win32" ? ".exe" : ""}`)
const available = ["initdb", "pg_ctl"].every(name => existsSync(binary(name)))

async function loadTypescript(file, dependencies) {
	const source = await readFile(new URL(file, import.meta.url), "utf8")
	const output = ts.transpileModule(source, {
		compilerOptions: {
			target: ts.ScriptTarget.ES2022,
			module: ts.ModuleKind.CommonJS,
			esModuleInterop: true,
		},
	}).outputText
	const module = { exports: {} }
	vm.runInNewContext(
		output,
		{
			module,
			exports: module.exports,
			Buffer,
			Object,
			Array,
			Date,
			Number,
			String,
			Boolean,
			Promise,
			require: name => {
				if (Object.hasOwn(dependencies, name)) return dependencies[name]
				throw new Error(`Unexpected test import: ${name}`)
			},
		},
		{ filename: file }
	)
	return module.exports
}

async function freePort() {
	const server = net.createServer()
	await new Promise((accept, reject) => {
		server.once("error", reject)
		server.listen({ host: "127.0.0.1", port: 0 }, accept)
	})
	const address = server.address()
	assert.ok(address && typeof address !== "string")
	await new Promise((accept, reject) => server.close(error => (error ? reject(error) : accept())))
	return address.port
}

test(
	"EIS durable queue and append-only evidence in private PostgreSQL",
	{ skip: available ? false : "Native PostgreSQL18 unavailable", timeout: 120000 },
	async t => {
		const temporaryRoot = realpathSync(tmpdir())
		const directory = realpathSync(await mkdtemp(join(temporaryRoot, prefix)))
		const data = join(directory, "data"),
			port = await freePort()
		let started = false
		const clients = []
		const run = (name, args) =>
			new Promise((accept, reject) => {
				const child = spawn(binary(name), args, { windowsHide: true, stdio: "ignore" })
				const timer = setTimeout(() => {
					child.kill()
					reject(new Error(`${name} timed out`))
				}, 45000)
				child.once("error", error => {
					clearTimeout(timer)
					reject(error)
				})
				child.once("exit", code => {
					clearTimeout(timer)
					code === 0 ? accept() : reject(new Error(`${name} failed in private cluster`))
				})
			})
		const assertOwned = () => {
			const target = realpathSync(directory),
				inside = relative(temporaryRoot, target)
			assert.equal(target, directory)
			assert.equal(dirname(target), temporaryRoot)
			assert.ok(inside && !isAbsolute(inside) && !inside.startsWith(".."))
			assert.ok(basename(target).startsWith(prefix))
			assert.equal(resolve(data), join(target, "data"))
		}
		t.after(async () => {
			for (const client of clients) await client.end()
			assertOwned()
			if (started || existsSync(join(data, "postmaster.pid")))
				await run("pg_ctl", ["-D", data, "-m", "fast", "-w", "-t", "30", "stop"])
			assert.ok(!existsSync(join(data, "postmaster.pid")))
			assertOwned()
			await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
			assert.ok(!existsSync(directory))
		})
		// No app modules, dotenv, configured DB URLs or network services are loaded.
		await run("initdb", ["-D", data, "-A", "trust", "--no-locale", "-E", "UTF8", "-U", "postgres"])
		await run("pg_ctl", [
			"-D",
			data,
			"-l",
			join(directory, "postgres.log"),
			"-w",
			"-t",
			"30",
			"start",
			"-o",
			`-h 127.0.0.1 -p ${port} -F -c max_connections=8`,
		])
		started = true
		const connect = async () => {
			const client = new pg.Client({
				host: "127.0.0.1",
				port,
				database: "postgres",
				user: "postgres",
				password: "",
				ssl: false,
				options: "-c timezone=UTC",
				application_name: "eis-private-tests",
				connectionTimeoutMillis: 10000,
				query_timeout: 10000,
			})
			await client.connect()
			clients.push(client)
			return client
		}
		const db = await connect()
		const identity = (
			await db.query(
				"SELECT current_setting('data_directory') AS directory,host(inet_server_addr()) AS host,inet_server_port() AS port"
			)
		).rows[0]
		assert.equal(realpathSync(identity.directory), realpathSync(data))
		assert.equal(identity.host, "127.0.0.1")
		assert.equal(identity.port, port)
		await db.query(`CREATE TABLE companies(id text PRIMARY KEY);
		CREATE TABLE sales_invoice(id serial PRIMARY KEY,company_id text NOT NULL,status text NOT NULL DEFAULT 'posted',record_origin text NOT NULL DEFAULT 'system_issued',invoice_no text NOT NULL);
		CREATE TABLE audit_logs(id serial PRIMARY KEY,company_id text,user_id text,action text,module text,entity_name text,entity_id text,activity text,new_values jsonb,created_at timestamptz);
		INSERT INTO companies(id) VALUES ('company-a'),('company-b');`)
		const migration = await readFile(
			new URL("../src/migrations/20261128150000_bir_eis_submissions.sql", import.meta.url),
			"utf8"
		)
		await db.query(migration)
		await db.query(migration)
		const types = await loadTypescript("../../../apps/backend/src/modules/bir-eis/eis-types.ts", {})
		const { PgEisRepository, enqueueEisSubmission, eisPayloadHash } = await loadTypescript(
			"../../../apps/backend/src/modules/bir-eis/eis-repository.ts",
			{ "node:crypto": crypto, "drizzle-orm": drizzle, "./eis-types": types }
		)
		const dialect = new PgDialect()
		const executor = client => ({
			execute: query => {
				const q = dialect.sqlToQuery(query)
				return client.query(q.sql, q.params)
			},
		})
		const repo = new PgEisRepository(executor(db))
		const snapshot = {
			version: 1,
			invoice: { netAmount: "1120.00" },
			eisPayload: [{ EisUniqueId: "synthetic-id" }],
		}
		const newSource = async (
			companyId = "company-a",
			status = "posted",
			recordOrigin = "system_issued"
		) => {
			const documentNo = randomUUID()
			const invoiceId = (
				await db.query(
					"INSERT INTO sales_invoice(company_id,status,record_origin,invoice_no) VALUES($1,$2,$3,$4) RETURNING id",
					[companyId, status, recordOrigin, documentNo]
				)
			).rows[0].id
			return { companyId, invoiceId, documentNo, snapshot }
		}
		const holdOtherJobs = () =>
			db.query(
				"UPDATE eis_submissions SET status='needs_review',lease_token=NULL,lease_until=NULL,next_retry_at=NULL WHERE status IN('queued','retry','awaiting_result','sending')"
			)
		const completion = overrides => ({
			status: "awaiting_result",
			code: "EIS_PROCESSING",
			delayMs: 1000,
			reconcileRequired: true,
			incrementRetry: false,
			...overrides,
		})

		await t.test(
			"deduplicates canonical snapshots, rejects conflicts, and applies migration without rewriting evidence",
			async () => {
				const input = await newSource(),
					id = await enqueueEisSubmission(executor(db), input)
				const reversed = { eisPayload: snapshot.eisPayload, invoice: snapshot.invoice, version: 1 }
				assert.equal(await enqueueEisSubmission(executor(db), { ...input, snapshot: reversed }), id)
				assert.equal(eisPayloadHash(snapshot), eisPayloadHash(reversed))
				await assert.rejects(
					enqueueEisSubmission(executor(db), { ...input, snapshot: { ...snapshot, version: 2 } }),
					/EIS_EXISTING_SNAPSHOT_CONFLICT/
				)
				const before = (
					await db.query(
						"SELECT snapshot,payload_hash,xmin::text,ctid::text FROM eis_submissions WHERE id=$1",
						[id]
					)
				).rows[0]
				await db.query(migration)
				assert.deepEqual(
					(
						await db.query(
							"SELECT snapshot,payload_hash,xmin::text,ctid::text FROM eis_submissions WHERE id=$1",
							[id]
						)
					).rows[0],
					before
				)
				await assert.rejects(
					db.query("UPDATE eis_submissions SET snapshot='{}' WHERE id=$1", [id]),
					/immutable/
				)
				await assert.rejects(
					db.query("DELETE FROM eis_submissions WHERE id=$1", [id]),
					/cannot be deleted/
				)
			}
		)
		await t.test(
			"queues only the matching company-owned official posted source and rolls back with posting",
			async () => {
				const draft = await newSource("company-a", "draft"),
					historical = await newSource("company-a", "posted", "historical"),
					owned = await newSource()
				for (const input of [
					draft,
					historical,
					{ ...owned, companyId: "company-b" },
					{ ...owned, documentNo: "wrong-number" },
				])
					await assert.rejects(
						enqueueEisSubmission(executor(db), input),
						/EIS_POSTED_SOURCE_REQUIRED/
					)
				await db.query("BEGIN")
				await db.query("UPDATE sales_invoice SET status='posted' WHERE id=$1", [draft.invoiceId])
				const id = await enqueueEisSubmission(executor(db), draft)
				await db.query("ROLLBACK")
				assert.equal(
					(await db.query("SELECT id FROM eis_submissions WHERE id=$1", [id])).rowCount,
					0
				)
				assert.equal(
					(await db.query("SELECT status FROM sales_invoice WHERE id=$1", [draft.invoiceId]))
						.rows[0].status,
					"draft"
				)
			}
		)
		await t.test(
			"concurrent claims are distinct and SKIP LOCKED never waits on a busy job",
			async () => {
				await holdOtherJobs()
				const first = await enqueueEisSubmission(executor(db), await newSource()),
					second = await enqueueEisSubmission(executor(db), await newSource())
				const a = await connect(),
					b = await connect()
				await a.query("BEGIN")
				await a.query("SELECT id FROM eis_submissions WHERE id=$1 FOR UPDATE", [first])
				const job = await new PgEisRepository(executor(b)).claim()
				assert.equal(job.id, second)
				await a.query("ROLLBACK")
				const jobs = await Promise.all([
					new PgEisRepository(executor(a)).claim(),
					new PgEisRepository(executor(b)).claim(),
				])
				assert.equal(jobs.filter(Boolean).length, 1)
				assert.equal(jobs.find(Boolean).id, first)
			}
		)
		await t.test(
			"persists dispatch before HTTP, recovers crashed sending as inquiry and fences stale completion",
			async () => {
				await holdOtherJobs()
				const id = await enqueueEisSubmission(executor(db), await newSource())
				const old = await repo.claim(),
					submitId = "20146IT4-20261128-aabbccddeeff"
				assert.equal(old.id, id)
				assert.equal(old.action, "submit")
				assert.equal(await repo.prepareSubmission(old, submitId), true)
				assert.deepEqual(
					(
						await db.query("SELECT submit_id,reconcile_required FROM eis_submissions WHERE id=$1", [
							id,
						])
					).rows[0],
					{ submit_id: submitId, reconcile_required: true }
				)
				await db.query(
					"UPDATE eis_submissions SET lease_until=now()-interval '1 second' WHERE id=$1",
					[id]
				)
				const resumed = await repo.claim()
				assert.equal(resumed.action, "inquiry")
				assert.equal(resumed.submitId, submitId)
				assert.notEqual(resumed.leaseToken, old.leaseToken)
				assert.equal(
					await repo.finish(
						old,
						completion({ status: "accepted", code: "EIS_ACCEPTED", delayMs: null })
					),
					false
				)
				assert.equal(
					await repo.finish(
						resumed,
						completion({ status: "accepted", code: "EIS_ACCEPTED", delayMs: null })
					),
					true
				)
				const detail = await repo.detail("company-a", id)
				assert.equal(detail.submission.status, "accepted")
				assert.ok(detail.submission.acceptedAt)
				assert.equal(detail.attempts.length, 2)
				assert.equal(detail.attempts[0].action, "inquiry")
				assert.equal(detail.attempts[0].status, "accepted")
				assert.equal(await repo.retry("company-a", id, "actor-a"), false)
				await assert.rejects(
					db.query(
						"UPDATE eis_submissions SET submit_id='20146IT4-20261128-000000000000' WHERE id=$1",
						[id]
					),
					/cannot be replaced/
				)
				await assert.rejects(
					db.query("UPDATE eis_submissions SET status='retry' WHERE id=$1", [id]),
					/immutable|check constraint/
				)
				await assert.rejects(
					db.query("UPDATE eis_submission_attempts SET code='CHANGED' WHERE submission_id=$1", [
						id,
					]),
					/append-only/
				)
				await assert.rejects(
					db.query("DELETE FROM eis_submission_attempts WHERE submission_id=$1", [id]),
					/append-only/
				)
			}
		)
		await t.test(
			"keeps same ID for verified-not-found resend and sanitizes attempt evidence",
			async () => {
				await holdOtherJobs()
				const id = await enqueueEisSubmission(executor(db), await newSource()),
					job = await repo.claim()
				const submitId = "20146IT4-20261128-000000000001"
				await repo.prepareSubmission(job, submitId)
				await repo.finish(
					job,
					completion({
						status: "retry",
						code: "Bearer secret customer@example.invalid",
						reconcileRequired: false,
						incrementRetry: true,
						delayMs: 1000,
						httpStatus: 503,
					})
				)
				await db.query("UPDATE eis_submissions SET next_retry_at=now() WHERE id=$1", [id])
				const next = await repo.claim()
				assert.equal(next.action, "submit")
				assert.equal(next.submitId, submitId)
				await repo.prepareSubmission(next, submitId)
				await repo.finish(
					next,
					completion({
						status: "configuration_required",
						code: "EIS_CONFIGURATION_REQUIRED",
						reconcileRequired: true,
						delayMs: null,
					})
				)
				const detail = await repo.detail("company-a", id)
				assert.equal(detail.attempts[1].error, "EIS_TRANSPORT_ERROR")
				assert.ok(!JSON.stringify(detail).includes("secret"))
				assert.equal(await repo.retry("company-b", id, "actor-b"), false)
				assert.equal(await repo.retry("company-a", id, "actor-a"), true)
				const state = (
					await db.query(
						"SELECT status,submit_id,reconcile_required FROM eis_submissions WHERE id=$1",
						[id]
					)
				).rows[0]
				assert.deepEqual(state, {
					status: "awaiting_result",
					submit_id: submitId,
					reconcile_required: true,
				})
				assert.equal(
					(await db.query("SELECT user_id,module FROM audit_logs WHERE entity_id=$1", [id])).rows[0]
						.user_id,
					"actor-a"
				)
			}
		)
		await t.test(
			"projects company-scoped filters before limit and resumes only verified company's held configuration",
			async () => {
				await holdOtherJobs()
				const a = await enqueueEisSubmission(executor(db), await newSource()),
					b = await enqueueEisSubmission(executor(db), await newSource("company-b"))
				await db.query(
					"UPDATE eis_submissions SET status='configuration_required',next_retry_at=NULL WHERE id IN($1,$2)",
					[a, b]
				)
				assert.equal(await repo.resumeConfigured("company-b"), 1)
				assert.equal(
					(await repo.list("company-a", { status: "configuration_required", limit: 1 }))[0].id,
					a
				)
				assert.equal((await repo.list("company-b", { status: "configuration_required" })).length, 0)
				assert.equal(await repo.detail("company-b", a), null)
				assert.equal(
					(
						await repo.list("company-a", {
							invoiceId: (await db.query("SELECT invoice_id FROM eis_submissions WHERE id=$1", [a]))
								.rows[0].invoice_id,
						})
					).length,
					1
				)
			}
		)
		await t.test(
			"filters and pages the sales report by literal invoice text, company, status and Manila month",
			async () => {
				const insertReportRow = async (companyId, documentNo, createdAt, status = "queued") => {
					const source = await newSource(companyId)
					const id = randomUUID()
					await db.query(
						"INSERT INTO eis_submissions(id,company_id,invoice_id,document_no,snapshot,payload_hash,status,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
						[
							id,
							companyId,
							source.invoiceId,
							documentNo,
							snapshot,
							eisPayloadHash(snapshot),
							status,
							createdAt,
						]
					)
					return id
				}
				const older = await insertReportRow(
					"company-a",
					"LRA%_Report-1",
					"2026-02-28T16:00:00.000Z"
				)
				const newer = await insertReportRow(
					"company-a",
					"LRA%_Report-2",
					"2026-03-31T15:59:59.999Z"
				)
				await insertReportRow("company-a", "LRA%_Report-3", "2026-03-31T16:00:00.000Z")
				await insertReportRow("company-a", "LRAZZReport-4", "2026-03-19T00:00:00.000Z")
				await insertReportRow(
					"company-a",
					"LRA%_Report-5",
					"2026-03-19T00:00:00.000Z",
					"configuration_required"
				)
				const foreign = await insertReportRow(
					"company-b",
					"LRA%_Report-6",
					"2026-03-19T00:00:00.000Z"
				)
				const filter = { documentNo: "%_report", status: "queued", period: "2026-03" }
				assert.deepEqual(
					Array.from(await repo.report("company-a", filter, 1), row => row.id),
					[newer]
				)
				assert.deepEqual(
					Array.from(
						await repo.report("company-a", { ...filter, cursor: newer }, 2),
						row => row.id
					),
					[older]
				)
				assert.equal((await repo.report("company-a", { ...filter, cursor: foreign }, 2)).length, 0)
			}
		)
		await t.test(
			"retains per-document partial acceptance and prevents both manual and pre-send batch replay",
			async () => {
				await holdOtherJobs()
				const id = await enqueueEisSubmission(executor(db), await newSource()),
					job = await repo.claim()
				await repo.prepareSubmission(job, "20146IT4-20261128-000000000002")
				const documentResults = [
					{ invoiceUid: "123456789012345678901234", status: "accepted", code: "SUC001" },
					{ invoiceUid: "123456789012345678901235", status: "rejected", code: "ERR001" },
				]
				await repo.finish(
					job,
					completion({
						status: "needs_review",
						code: "EIS_PARTIALLY_ACCEPTED",
						delayMs: null,
						documentResults,
					})
				)
				assert.deepEqual(
					JSON.parse(
						JSON.stringify((await repo.detail("company-a", id)).attempts[0].documentResults)
					),
					documentResults
				)
				assert.equal(await repo.retry("company-a", id, "actor-a"), false)
				// Even a fixture's direct unsafe requeue cannot bypass the pre-HTTP fence.
				await db.query(
					"UPDATE eis_submissions SET status='queued',reconcile_required=false,next_retry_at=now() WHERE id=$1",
					[id]
				)
				const replay = await repo.claim()
				assert.equal(await repo.prepareSubmission(replay, "20146IT4-20261128-000000000002"), false)
				await assert.rejects(
					db.query(
						"INSERT INTO eis_submission_attempts(id,submission_id,company_id,action,attempt_no,status,started_at,completed_at,document_results) VALUES($1,$2,'company-a','inquiry',999,'retry',now(),now(),'{}')",
						[randomUUID(), id]
					)
				)
			}
		)
		await t.test(
			"configured-taxpayer claims exclude older queued and expired foreign leases",
			async () => {
				await holdOtherJobs()
				const a = await enqueueEisSubmission(executor(db), await newSource()),
					b = await enqueueEisSubmission(executor(db), await newSource("company-b"))
				const selected = await repo.claim("company-b")
				assert.equal(selected.id, b)
				assert.equal(
					(await db.query("SELECT status,attempt_count FROM eis_submissions WHERE id=$1", [a]))
						.rows[0].attempt_count,
					0
				)
				await repo.finish(
					selected,
					completion({ status: "configuration_required", reconcileRequired: false, delayMs: null })
				)
				const foreign = await repo.claim("company-a")
				assert.equal(foreign.id, a)
				await db.query(
					"UPDATE eis_submissions SET lease_until=now()-interval '1 second' WHERE id=$1",
					[a]
				)
				const nextB = await enqueueEisSubmission(executor(db), await newSource("company-b"))
				assert.equal((await repo.claim("company-b")).id, nextB)
			}
		)
		await t.test(
			"authorized manual inquiry restarts only the reconciliation window and preserves first dispatch",
			async () => {
				await holdOtherJobs()
				const id = await enqueueEisSubmission(executor(db), await newSource()),
					first = await repo.claim()
				const original = new Date(Date.now() - 8 * 86_400_000)
				await db.query("UPDATE eis_submissions SET submitted_at=$2 WHERE id=$1", [id, original])
				await repo.prepareSubmission(first, "20146IT4-20261120-000000000003")
				await db.query("UPDATE eis_submissions SET reconciliation_started_at=$2 WHERE id=$1", [
					id,
					original,
				])
				await repo.finish(
					first,
					completion({
						status: "needs_review",
						code: "EIS_RECONCILIATION_REVIEW_REQUIRED",
						delayMs: null,
					})
				)
				assert.equal(await repo.retry("company-a", id, "actor-a"), true)
				const resumed = await repo.claim("company-a")
				assert.equal(resumed.action, "inquiry")
				assert.equal(resumed.submittedAt, original.toISOString())
				assert.ok(Date.parse(resumed.reconciliationStartedAt) > original.getTime())
				await assert.rejects(
					db.query("UPDATE eis_submissions SET submitted_at=now() WHERE id=$1", [id]),
					/immutable/
				)
			}
		)
		await t.test(
			"an authorized operational invoice deletion retains the immutable submission snapshot",
			async () => {
				const input = await newSource(),
					id = await enqueueEisSubmission(executor(db), input)
				const before = (
					await db.query(
						"SELECT invoice_id,snapshot,payload_hash FROM eis_submissions WHERE id=$1",
						[id]
					)
				).rows[0]
				await db.query(
					"ALTER TABLE eis_submissions ADD CONSTRAINT legacy_source_invoice_fk FOREIGN KEY(invoice_id) REFERENCES sales_invoice(id)"
				)
				await db.query(migration)
				await db.query("DELETE FROM sales_invoice WHERE id=$1", [input.invoiceId])
				assert.deepEqual(
					(
						await db.query(
							"SELECT invoice_id,snapshot,payload_hash FROM eis_submissions WHERE id=$1",
							[id]
						)
					).rows[0],
					before
				)
				await assert.rejects(
					db.query("DELETE FROM eis_submissions WHERE id=$1", [id]),
					/cannot be deleted/
				)
			}
		)
	}
)
