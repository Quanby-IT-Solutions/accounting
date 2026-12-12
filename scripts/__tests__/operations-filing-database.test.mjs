import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { createRequire } from "node:module"
import test from "node:test"
import { PGlite } from "@electric-sql/pglite"
import ts from "typescript"

const require = createRequire(new URL("../../apps/backend/package.json", import.meta.url))
const { drizzle } = require("drizzle-orm/pglite")
const { ForbiddenException } = require("@nestjs/common")
const sqlMigration = await readFile(
	new URL(
		"../../packages/db/src/migrations/20261209140000_operations_report_filings.sql",
		import.meta.url
	),
	"utf8"
)
const sqlDeliveryMigration = await readFile(
	new URL(
		"../../packages/db/src/migrations/20261209150000_operations_report_filing_deliveries.sql",
		import.meta.url
	),
	"utf8"
)

async function load(path, dependencies = {}) {
	const source = await readFile(
		new URL(`../../apps/backend/src/${path}.ts`, import.meta.url),
		"utf8"
	)
	const compiled = ts.transpileModule(source, {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
			experimentalDecorators: true,
		},
	}).outputText
	const exports = {}
	new Function("require", "exports", compiled)(name => dependencies[name] ?? require(name), exports)
	return exports
}

const primary = {
	id: "platform-operator",
	companyId: "fixture",
	role: "super_administrator",
	isAdmin: true,
}
const foreign = { ...primary, id: "foreign-operator", companyId: "foreign" }
const delegated = {
	...primary,
	id: "delegated-operator",
	homeCompanyId: foreign.companyId,
	isClientWorkspace: true,
}
const readOnly = { ...primary, id: "read-only-platform", isAdmin: false }
const period = { companyId: primary.companyId, from: "2026-11-01", to: "2026-11-30" }
const request = {
	...period,
	requestId: "fe11f777-2215-4abc-9629-d723267ab478",
	financialSustainabilityReference: "FIN-NOV",
}

async function fixture(t) {
	const db = new PGlite()
	t.after(() => db.close())
	await db.exec(`
		CREATE TABLE public.companies (id text PRIMARY KEY, workspace_status text NOT NULL DEFAULT 'active');
		INSERT INTO public.companies (id) VALUES ('fixture'), ('foreign');
		CREATE ROLE anon;
		CREATE ROLE authenticated;
		CREATE TABLE public.audit_logs (
			id serial PRIMARY KEY, company_id text, branch_id integer, terminal_id integer,
			user_id text, user_name text, action text NOT NULL, module text NOT NULL,
			entity_name text NOT NULL, entity_id text, activity text NOT NULL,
			old_values jsonb, new_values jsonb, ip_address text, user_agent text, created_at timestamp NOT NULL
		);
		SET TIME ZONE 'Asia/Manila';
	`)
	await db.exec(sqlMigration)
	await db.exec(sqlDeliveryMigration)
	await db.exec(`
		GRANT SELECT ON public.operations_report_filings TO anon;
		GRANT INSERT ON public.operations_report_filing_receipts TO authenticated;
		GRANT SELECT ON public.operations_report_filing_deliveries TO anon;
		GRANT INSERT ON public.operations_report_filing_acknowledgments TO authenticated;
	`)
	await db.exec(sqlMigration)
	await db.exec(sqlDeliveryMigration)

	const actors = Object.fromEntries(
		[primary, foreign, delegated, readOnly].map(actor => [actor.id, actor])
	)
	const sqlClient = drizzle({ client: db })
	const audit = await load("common/audit/record-workspace-audit", {
		"@/common/security/workspace-context": { getWorkspaceActor: id => actors[id] },
	})
	const reports = {
		calls: 0,
		observedCount: 6,
		async report(_actorId, input) {
			this.calls += 1
			return {
				...input,
				generatedAt: new Date().toISOString(),
				lastProbeAt: null,
				metrics: [
					{
						key: "transactions",
						label: "Posted transactions",
						value: this.observedCount,
						unit: "count",
						evidence: "Retained 📄",
					},
				],
			}
		},
	}
	let breakAudit = false
	let companyGrant = false
	const { OperationsFilingService } = await load(
		"modules/v1/operations-report/operations-filing.service",
		{
			"@repo/db/client": { createDBClient: () => sqlClient },
			"@/common/dates/philippine-business-date": await load(
				"common/dates/philippine-business-date"
			),
			"@/common/security/actor-policy": {
				assertPlatformAdministrator: async id => {
					if (!actors[id]) throw new ForbiddenException("Platform administrator required")
					return actors[id]
				},
			},
			"@/common/security/bir-monitoring-access": {
				hasBirMonitoringCompanyGrant: companyId => companyGrant && companyId === primary.companyId,
			},
			"@/common/audit/record-workspace-audit": {
				recordWorkspaceAudit(dbClient, input) {
					if (breakAudit) throw new Error("Audit store unavailable")
					return audit.recordWorkspaceAudit(dbClient, input)
				},
			},
			"./operations-report.service": { OperationsReportService: class {} },
		}
	)
	const { BirMonitoringFilingService } = await load(
		"modules/v1/bir-monitoring/bir-monitoring-filing.service",
		{
			"@repo/db/client": { createDBClient: () => sqlClient },
			"@/common/security/bir-monitoring-access": {
				async requireBirMonitoringAccess(id) {
					if (companyGrant && ["officer-1", "officer-2"].includes(id))
						return { companyIds: [primary.companyId] }
					throw new ForbiddenException("No monitoring officer grant")
				},
			},
			"./bir-monitoring.query": { BIR_MONITORING_MAX_PAGE: 500, BIR_MONITORING_PAGE_SIZE: 25 },
		}
	)
	return {
		db,
		reports,
		service: new OperationsFilingService(reports),
		officer: new BirMonitoringFilingService(),
		setBreakAudit: value => {
			breakAudit = value
		},
		setCompanyGrant: value => {
			companyGrant = value
		},
	}
}

test("freezes UTF-8 package bytes and audit history while scoping reads and idempotent preparation", async t => {
	const { db, reports, service } = await fixture(t)
	await assert.rejects(service.prepareFiling("company-admin", request), /Platform administrator/)
	await assert.rejects(service.prepareFiling(foreign.id, request), /Company access denied/)
	await assert.rejects(service.prepareFiling(delegated.id, request), /Home company administrator/)
	await assert.rejects(
		service.prepareFiling(primary.id, { ...request, from: "2026-02-30" }),
		/actual calendar date/
	)
	assert.equal(reports.calls, 0)
	const [filing, concurrent] = await Promise.all([
		service.prepareFiling(primary.id, request),
		service.prepareFiling(primary.id, request),
	])
	assert.deepEqual(concurrent, filing)
	assert.equal(filing.receipt, null)
	const originalCalls = reports.calls
	reports.observedCount = 99
	assert.deepEqual(await service.prepareFiling(primary.id, request), filing)
	assert.equal(reports.calls, originalCalls)
	await assert.rejects(
		service.prepareFiling(primary.id, {
			...request,
			financialSustainabilityReference: "DIFFERENT",
		}),
		/different filing/
	)
	await assert.rejects(
		service.prepareFiling(primary.id, { ...request, to: "2026-11-29" }),
		/different filing/
	)
	await assert.rejects(
		service.filingPackage(foreign.id, { companyId: foreign.companyId, id: filing.id }),
		/not found/
	)
	await assert.rejects(
		service.filingPackage(delegated.id, { companyId: primary.companyId, id: filing.id }),
		/Home company administrator/
	)
	await assert.rejects(service.filings(readOnly.id, period), /Home company administrator/)
	const downloaded = await service.filingPackage(primary.id, {
		companyId: primary.companyId,
		id: filing.id,
	})
	assert.match(downloaded.filename, /^esp-operational-report-2026-11-01-to-2026-11-30-.*\.json$/)
	assert.equal(createHash("sha256").update(downloaded.payload, "utf8").digest("hex"), filing.sha256)
	assert.equal(downloaded.sha256, filing.sha256)
	const snapshot = JSON.parse(downloaded.payload)
	assert.equal(snapshot.filingId, filing.id)
	assert.equal(snapshot.generatedAt, filing.generatedAt)
	assert.equal(snapshot.financialSustainabilityReference, request.financialSustainabilityReference)
	assert.equal(snapshot.reportingScope, "workspace")
	assert.equal(snapshot.report.metrics[0].value, 6)
	assert.equal(snapshot.report.metrics[0].evidence, "Retained 📄")
	assert.deepEqual(await service.filings(primary.id, period), { filings: [filing] })
	assert.deepEqual(await service.filings(foreign.id, { ...period, companyId: foreign.companyId }), {
		filings: [],
	})
	assert.deepEqual((await db.query("SELECT action, user_id FROM audit_logs ORDER BY id")).rows, [
		{ action: "create", user_id: primary.id },
		{ action: "export", user_id: primary.id },
	])
})

test("records one timestamped external receipt against the same immutable package", async t => {
	const { db, service } = await fixture(t)
	const filing = await service.prepareFiling(primary.id, {
		...request,
		financialSustainabilityReference: undefined,
	})
	const input = {
		companyId: period.companyId,
		id: filing.id,
		channel: "BIR-designated channel",
		receiptReference: "BIR-2026/304",
		evidenceReference: "RECEIPT-304",
		submittedAt: filing.generatedAt,
	}
	await assert.rejects(
		service.recordFilingReceipt(delegated.id, input),
		/Home company administrator/
	)
	await assert.rejects(
		service.recordFilingReceipt(primary.id, { ...input, submittedAt: "2026-11-01T00:00:00Z" }),
		/Submission time/
	)
	await assert.rejects(
		service.recordFilingReceipt(primary.id, {
			...input,
			submittedAt: new Date(Date.now() + 600_000).toISOString(),
		}),
		/Submission time/
	)
	const [registered, retry] = await Promise.all([
		service.recordFilingReceipt(primary.id, input),
		service.recordFilingReceipt(primary.id, input),
	])
	assert.deepEqual(retry, registered)
	assert.equal(registered.receipt.receiptReference, input.receiptReference)
	assert.ok(registered.receipt.recordedAt >= registered.receipt.submittedAt)
	assert.equal(registered.sha256, filing.sha256)
	await assert.rejects(
		service.recordFilingReceipt(primary.id, { ...input, evidenceReference: "OTHER" }),
		/different receipt/
	)
	const { payload } = await service.filingPackage(primary.id, {
		companyId: period.companyId,
		id: filing.id,
	})
	assert.equal(JSON.parse(payload).financialSustainabilityReference, null)
	assert.equal(JSON.parse(payload).receipt, undefined)
	assert.equal(createHash("sha256").update(payload).digest("hex"), filing.sha256)
	assert.deepEqual(await service.filings(primary.id, period), { filings: [registered] })
	assert.equal((await db.query("SELECT id FROM audit_logs WHERE action = 'update'")).rows.length, 1)
	await assert.rejects(
		db.exec("UPDATE public.operations_report_filings SET payload = 'changed'"),
		/append-only/
	)
	await assert.rejects(
		db.exec("DELETE FROM public.operations_report_filing_receipts"),
		/append-only/
	)
	await assert.rejects(db.exec("TRUNCATE public.operations_report_filing_receipts"), /append-only/)
	assert.deepEqual(
		(
			await db.query(`
		SELECT relrowsecurity FROM pg_class WHERE relname IN ('operations_report_filings', 'operations_report_filing_receipts')
	`)
		).rows,
		[{ relrowsecurity: true }, { relrowsecurity: true }]
	)
	assert.deepEqual(
		(
			await db.query(`
		SELECT has_table_privilege('anon', 'public.operations_report_filings', 'SELECT') AS "anonRead",
			has_table_privilege('authenticated', 'public.operations_report_filing_receipts', 'INSERT') AS "authenticatedWrite"
	`)
		).rows,
		[{ anonRead: false, authenticatedWrite: false }]
	)
})

test("rolls back material changes when an audit event cannot be retained", async t => {
	const { service, setBreakAudit } = await fixture(t)
	setBreakAudit(true)
	await assert.rejects(service.prepareFiling(primary.id, request), /Audit store unavailable/)
	assert.deepEqual(await service.filings(primary.id, period), { filings: [] })
	setBreakAudit(false)
	const filing = await service.prepareFiling(primary.id, request)
	setBreakAudit(true)
	await assert.rejects(
		service.recordFilingReceipt(primary.id, {
			companyId: period.companyId,
			id: filing.id,
			channel: "Designated channel",
			receiptReference: "RECEIPT-TEST",
			evidenceReference: "REF-TEST",
			submittedAt: filing.generatedAt,
		}),
		/Audit store unavailable/
	)
	assert.deepEqual(await service.filings(primary.id, period), { filings: [filing] })
})

test("publishes the exact filing once and reflects the scoped officer's acknowledgment in the sender register", async t => {
	const { db, service, officer, setBreakAudit, setCompanyGrant } = await fixture(t)
	const filing = await service.prepareFiling(primary.id, request)
	const input = { companyId: period.companyId, id: filing.id, sha256: filing.sha256 }
	await assert.rejects(service.publishFiling(delegated.id, input), /Home company administrator/)
	await assert.rejects(service.publishFiling(readOnly.id, input), /Home company administrator/)
	await assert.rejects(service.publishFiling(foreign.id, input), /Company access denied/)
	await assert.rejects(
		service.publishFiling(foreign.id, { ...input, companyId: foreign.companyId }),
		/Filing package not found/
	)
	await assert.rejects(
		service.publishFiling(primary.id, input),
		/monitoring officer access is configured/
	)
	setCompanyGrant(true)
	const officerListing = { companyId: input.companyId, year: 2026, page: 1 }
	assert.deepEqual((await officer.list("officer-1", officerListing)).filings, [])
	await assert.rejects(
		officer.download("officer-1", input),
		/shared operational report filing is unavailable/
	)
	await assert.rejects(
		service.publishFiling(primary.id, { ...input, sha256: "f".repeat(64) }),
		/checksum has changed/
	)
	setBreakAudit(true)
	await assert.rejects(service.publishFiling(primary.id, input), /Audit store unavailable/)
	assert.deepEqual(await service.filings(primary.id, period), { filings: [filing] })
	setBreakAudit(false)
	const [published, retry] = await Promise.all([
		service.publishFiling(primary.id, input),
		service.publishFiling(primary.id, input),
	])
	assert.deepEqual(published, retry)
	assert.equal(published.sha256, filing.sha256)
	assert.ok(published.delivery.publishedAt >= published.generatedAt)
	assert.equal(published.delivery.firstAcknowledgedAt, null)
	assert.equal(published.receipt, null)
	assert.equal(
		(
			await db.query(
				"SELECT id FROM audit_logs WHERE activity = 'Shared an operational report filing with BIR Monitoring'"
			)
		).rows.length,
		1
	)
	await assert.rejects(
		officer.list("officer-1", { ...officerListing, companyId: foreign.companyId }),
		/outside your assigned monitoring scope/
	)
	const { filings: shared } = await officer.list("officer-1", officerListing)
	assert.equal(shared[0].id, filing.id)
	assert.equal(shared[0].acknowledgedAt, null)
	const packet = await officer.download("officer-1", input)
	assert.equal(createHash("sha256").update(packet.bytes).digest("hex"), filing.sha256)
	assert.equal(packet.sha256, filing.sha256)
	assert.equal(JSON.parse(packet.bytes.toString("utf8")).report.metrics[0].evidence, "Retained 📄")
	assert.equal(
		packet.bytes.toString("utf8"),
		(await service.filingPackage(primary.id, input)).payload
	)
	await assert.rejects(
		officer.acknowledge("officer-1", { ...input, sha256: "f".repeat(64) }),
		/checksum changed/
	)
	const ack = await officer.acknowledge("officer-1", input)
	assert.deepEqual(await officer.acknowledge("officer-1", input), ack)
	const otherAck = await officer.acknowledge("officer-2", input)
	assert.ok(otherAck.acknowledgedAt >= ack.acknowledgedAt)
	assert.equal(
		(await officer.list("officer-1", officerListing)).filings[0].acknowledgedAt,
		ack.acknowledgedAt
	)
	const firstAcknowledgedAt = ack.acknowledgedAt
	const acknowledged = { ...published, delivery: { ...published.delivery, firstAcknowledgedAt } }
	assert.deepEqual(await service.filings(primary.id, period), { filings: [acknowledged] })
	setCompanyGrant(false)
	assert.deepEqual(await service.publishFiling(primary.id, input), acknowledged)
	await assert.rejects(officer.download("officer-1", input), /No monitoring officer grant/)
	await assert.rejects(
		db.exec("DELETE FROM public.operations_report_filing_deliveries"),
		/append-only/
	)
	await assert.rejects(
		db.exec("TRUNCATE public.operations_report_filing_acknowledgments"),
		/append-only/
	)
	assert.deepEqual(
		(
			await db.query(`
		SELECT has_table_privilege('anon', 'public.operations_report_filing_deliveries', 'SELECT') AS "anonRead",
			has_table_privilege('authenticated', 'public.operations_report_filing_acknowledgments', 'INSERT') AS "authenticatedWrite"
	`)
		).rows,
		[{ anonRead: false, authenticatedWrite: false }]
	)
})
