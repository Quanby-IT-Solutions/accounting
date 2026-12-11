import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import test from "node:test"
import vm from "node:vm"
import { PGlite } from "@electric-sql/pglite"
import ts from "typescript"

const backend = new URL("../../apps/backend/", import.meta.url)
const requireBackend = createRequire(new URL("package.json", backend))
const { PgDialect } = requireBackend("drizzle-orm/pg-core")
const source = new URL("src/modules/bir-eis/", backend)
const migrationDir = new URL("../../packages/db/src/migrations/", import.meta.url)

function loadRepository() {
	const module = { exports: {} }
	const code = ts.transpileModule(readFileSync(new URL("eis-repository.ts", source), "utf8"), {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
	}).outputText
	vm.runInNewContext(code, {
		module,
		exports: module.exports,
		Buffer,
		require(name) {
			if (name === "./eis-standalone-policy") return { isStandaloneEisAuthorized: () => true }
			if (name === "./eis-result-messages") return { eisValidationMessage: () => null }
			if (name === "./eis-types") return { EIS_STATUSES: ["accepted"] }
			return requireBackend(name)
		},
	})
	return module.exports.PgEisRepository
}

test("persists first and repeated EIS dispatch preparations with their invoice attempts", async () => {
	const db = await PGlite.create()
	try {
		await db.exec(`CREATE TABLE companies (id text PRIMARY KEY);
			INSERT INTO companies VALUES ('audit-company');
			CREATE TABLE audit_logs (id serial PRIMARY KEY);`)
		for (const migration of [
			"20261128150000_bir_eis_submissions.sql",
			"20261209120000_eis_document_identity.sql",
			"20261209130000_invoice_audit_dispatch.sql",
		]) {
			await db.exec(readFileSync(new URL(migration, migrationDir), "utf8"))
		}
		await db.exec(`INSERT INTO eis_submissions (id,company_id,invoice_id,document_no,snapshot,payload_hash)
			VALUES ('fe521448-6ad3-4ebd-82b1-14653c237c26','audit-company',42,'INV-42','{}',repeat('a',64));`)
		const dialect = new PgDialect()
		const Repository = loadRepository()
		const repo = new Repository({
			execute(statement) {
				const query = dialect.sqlToQuery(statement)
				return db.query(query.sql, query.params)
			},
		})
		const first = await repo.claim("audit-company")
		const submitId = "20000001-20261209-aabbccddeeff"
		const invoiceUid = "20261209200000010000004P"
		assert.equal(await repo.prepareSubmission(first, submitId, [invoiceUid]), true)
		assert.equal(
			await repo.finish(first, {
				status: "retry",
				code: "EIS_REMOTE_E03",
				delayMs: 1000,
				reconcileRequired: false,
				incrementRetry: true,
			}),
			true
		)
		await db.exec("UPDATE eis_submissions SET next_retry_at=now()-interval '1 second'")
		const retry = await repo.claim("audit-company")
		assert.equal(await repo.prepareSubmission(retry, submitId, [invoiceUid]), true)
		assert.equal(
			await repo.finish(retry, {
				status: "accepted",
				code: "EIS_ACCEPTED",
				delayMs: null,
				reconcileRequired: true,
				incrementRetry: false,
				documentResults: [{ invoiceUid, status: "accepted", code: "SUC001" }],
			}),
			true
		)
		const detail = await repo.detail("audit-company", first.id)
		assert.equal(detail.submission.invoiceId, 42)
		assert.equal(detail.submission.submitId, submitId)
		assert.deepEqual(
			Array.from(detail.attempts, row => row.isRetransmission),
			[true, false]
		)
		assert.ok(detail.attempts.every(row => row.preparedAt && row.startedAt <= row.preparedAt))
		assert.equal(await repo.detail("different-company", first.id), null)
		await assert.rejects(db.exec("DELETE FROM eis_dispatch_events"), /append-only/)
		await assert.rejects(db.exec("TRUNCATE audit_logs"), /append-only/)
		await assert.rejects(db.exec("TRUNCATE eis_submission_attempts CASCADE"), /append-only/)
	} finally {
		await db.close()
	}
})
