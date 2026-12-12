import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { createRequire } from "node:module"
import test from "node:test"
import { PGlite } from "@electric-sql/pglite"
import ts from "typescript"

const require = createRequire(new URL("../../apps/backend/package.json", import.meta.url))
const { PgDialect } = require("drizzle-orm/pg-core")
const source = await readFile(
	new URL(
		"../../apps/backend/src/modules/v1/operations-report/operations-report.queries.ts",
		import.meta.url
	),
	"utf8"
)
const transpiled = ts.transpileModule(source, {
	compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const exports = {}
new Function("require", "exports", transpiled)(require, exports)
const { operationsReportQuery } = exports

const migration = await readFile(
	new URL(
		"../../packages/db/src/migrations/20261207110000_operations_samples.sql",
		import.meta.url
	),
	"utf8"
)

test("retained operations activity is measured by company and period, with zeros distinct from absent observations", async t => {
	const db = new PGlite()
	t.after(() => db.close())
	await db.exec(`
		CREATE TABLE companies(id text PRIMARY KEY, managing_firm_company_id text,
			workspace_type text DEFAULT 'business', workspace_status text DEFAULT 'active');
		CREATE TABLE transaction_documents(invoice_id integer, company_id text, kind text, event text, created_at timestamptz);
		CREATE TABLE incident_reports(company_id text, classification text, started_at timestamptz, discovered_at timestamptz, ended_at timestamptz, contained_at timestamptz);
		CREATE TABLE support_tickets(company_id text, id bigint, created_at timestamptz);
		CREATE TABLE audit_logs(company_id text, module text, entity_name text, entity_id text, new_values jsonb, created_at timestamp, action text DEFAULT 'update');
		CREATE TABLE eis_submissions(company_id text, environment text, snapshot jsonb, status text, submitted_at timestamptz, accepted_at timestamptz, id text PRIMARY KEY);
		CREATE TABLE eis_submission_attempts(company_id text, submission_id text, status text, acknowledgment_id text,
			started_at timestamptz, acknowledged_at timestamptz, completed_at timestamptz);
		CREATE TABLE company_onboarding_progress(company_id text, finished_at timestamp);
		INSERT INTO companies(id) VALUES ('fixture'), ('foreign'), ('empty');
		INSERT INTO companies(id, managing_firm_company_id, workspace_type, workspace_status) VALUES
			('client','fixture','business','active'), ('archived-client','fixture','business','archived'),
			('unrelated-client','foreign','business','active'), ('deleted-client','fixture','business','deleted');
		INSERT INTO transaction_documents VALUES
			(10,'fixture','invoice','invoice_posted','2026-12-05T16:00:00Z'),
			(10,'fixture','invoice','invoice_posted','2026-12-06T12:00:00Z'),
			(11,'fixture','invoice','draft_created','2026-12-06T06:00:00Z'),
			(12,'fixture','invoice','invoice_posted','2026-12-06T16:00:00Z'),
			(13,'foreign','invoice','invoice_posted','2026-12-06T06:00:00Z'),
			(14,'fixture','invoice','invoice_posted','2026-12-05T15:59:59Z'),
			(14,'fixture','invoice','invoice_posted','2026-12-06T06:00:00Z'),
			(10,'client','invoice','invoice_posted','2026-12-06T06:00:00Z'),
			(10,'archived-client','invoice','invoice_posted','2026-12-06T06:00:00Z'),
			(10,'unrelated-client','invoice','invoice_posted','2026-12-06T06:00:00Z'),
			(10,'deleted-client','invoice','invoice_posted','2026-12-06T06:00:00Z');
		INSERT INTO incident_reports VALUES
			('fixture','security','2026-12-06T05:00:00Z','2026-12-06T05:00:00Z','2026-12-06T06:00:00Z','2026-12-06T05:15:00Z'),
			('fixture',NULL,'2026-12-06T05:00:00Z',NULL,'2026-12-06T07:00:00Z','2026-12-06T06:00:00Z'),
			('fixture','availability','2026-12-06T14:00:00Z','2026-12-06T14:00:00Z','2026-12-06T17:00:00Z','2026-12-06T16:00:00Z'),
			('fixture','availability','2026-12-06T12:00:00Z','2026-12-06T12:00:00Z',NULL,'2026-12-06T11:00:00Z'),
			('foreign','security','2026-12-06T05:00:00Z','2026-12-06T05:00:00Z','2026-12-06T06:00:00Z','2026-12-06T05:00:00Z');
		INSERT INTO support_tickets VALUES ('fixture',1,'2026-12-06T02:00:00Z'),('fixture',2,'2026-12-06T06:00:00Z');
		INSERT INTO audit_logs VALUES
			('foreign','support','Support ticket','1','{"status":"acknowledged"}','2026-12-06 02:01:00'),
			('fixture','support','Support ticket','1','{"status":"acknowledged"}','2026-12-06 01:59:00'),
			('fixture','support','Support ticket','1','{"status":"acknowledged"}','2026-12-06 02:05:00'),
			('fixture','support','Support ticket','1','{"status":"acknowledged"}','2026-12-06 02:09:00'),
			('fixture','support','Support ticket','2','{"status":"acknowledged"}','2026-12-06 17:00:00'),
			('foreign','support','Support ticket','1','{"status":"resolved"}','2026-12-06 02:10:00'),
			('fixture','support','Support ticket','1','{"status":"resolved"}','2026-12-06 02:30:00'),
			('fixture','support','Support ticket','1','{"status":"resolved"}','2026-12-06 03:00:00'),
			('fixture','support','Support ticket','2','{"status":"resolved"}','2026-12-06 17:00:00');
		INSERT INTO audit_logs VALUES
			('fixture','support','Support ticket','1','{"status":"resolved"}','2026-12-06 02:01:00','create'),
			('fixture','support','Support ticket','2','{"status":"acknowledged"}','2026-12-06 06:01:00','create');
		INSERT INTO eis_submissions VALUES
			('fixture','certification','{"profile":"cas-v2.1"}','accepted','2026-12-06T02:00:00Z','2026-12-06T02:01:00Z','legacy-accepted'),
			('fixture','certification','{"profile":"cas-v2.1"}','accepted','2026-12-06T03:00:00Z','2026-12-06T17:00:00Z','legacy-late'),
			('fixture','certification','{"profile":"standalone"}','accepted','2026-12-06T02:00:00Z','2026-12-06T02:01:00Z','other-profile'),
			('fixture','certification','{"profile":"cas-v2.1"}','queued',NULL,NULL,'legacy-queued'),
			('fixture','certification','{"profile":"cas-v2.2"}','accepted','2026-12-06T02:00:00Z','2026-12-06T02:10:00Z','accepted'),
			('fixture','certification','{"profile":"cas-v2.2"}','rejected','2026-12-06T02:20:00Z',NULL,'rejected'),
			('fixture','certification','{"profile":"cas-v2.2"}','awaiting_result','2026-12-06T03:00:00Z',NULL,'pending'),
			('fixture','certification','{"profile":"cas-v2.2"}','accepted','2026-12-06T15:55:00Z','2026-12-06T16:00:00Z','late'),
			('fixture','certification','{"profile":"cas-v2.2"}','queued',NULL,NULL,'queued'),
			('fixture','certification','{"profile":"cas-v2.2"}','accepted','2026-12-05T15:59:59Z','2026-12-06T03:00:00Z','prior'),
			('foreign','certification','{"profile":"cas-v2.2"}','accepted','2026-12-06T02:00:00Z','2026-12-06T02:01:00Z','other-tp'),
			('fixture','other','{"profile":"cas-v2.2"}','accepted','2026-12-06T02:00:00Z','2026-12-06T02:01:00Z','other-env');
		INSERT INTO eis_submission_attempts VALUES
			('fixture','accepted','awaiting_result','BIR-FIRST','2026-12-06T02:00:00Z','2026-12-06T02:01:00Z','2026-12-06T02:01:00Z'),
			('fixture','accepted','awaiting_result','BIR-LATER','2026-12-06T02:01:00Z','2026-12-06T02:02:00Z','2026-12-06T02:02:00Z'),
			('fixture','accepted','accepted','BIR-ACCEPTED','2026-12-06T02:02:00Z','2026-12-06T02:10:00Z','2026-12-06T02:10:00Z'),
			('fixture','rejected','awaiting_result','BIR-SECOND','2026-12-06T02:20:00Z','2026-12-06T02:22:00Z','2026-12-06T02:22:00Z'),
			('fixture','rejected','rejected','BIR-REJECTED','2026-12-06T02:22:00Z','2026-12-06T02:40:00Z','2026-12-06T02:40:00Z'),
			('fixture','pending','awaiting_result','BIR-PREMATURE','2026-12-06T02:59:00Z','2026-12-06T02:59:00Z','2026-12-06T02:59:00Z'),
			('fixture','pending','awaiting_result','BIR-PENDING','2026-12-06T03:00:00Z','2026-12-06T03:03:00Z','2026-12-06T03:03:00Z'),
			('fixture','pending','started',NULL,'2026-12-06T03:05:00Z',NULL,NULL),
			('foreign','pending','accepted','BIR-OTHER','2026-12-06T03:00:00Z','2026-12-06T03:01:00Z','2026-12-06T03:01:00Z'),
			('fixture','late','accepted','BIR-LATE','2026-12-06T15:55:00Z','2026-12-06T16:00:00Z','2026-12-06T16:00:00Z');
		INSERT INTO company_onboarding_progress VALUES ('fixture','2026-12-06 12:00:00'),
			('client','2026-12-06 12:00:00'), ('archived-client','2026-12-05 10:00:00'),
			('unrelated-client','2026-12-06 12:00:00'), ('deleted-client','2026-12-06 12:00:00');
		SET TIME ZONE 'Asia/Manila';
	`)
	await db.exec(migration)
	await db.exec(migration)
	await db.exec(`
		INSERT INTO operations_probe_samples(company_id,request_id,observed_at,database_query_ms,
			database_connections,database_connection_limit,process_memory_bytes,process_uptime_seconds) VALUES
			('fixture','11111111-1111-4111-8111-111111111111','2026-12-06T03:00:00Z',4,10,20,104857600,40),
			('fixture','22222222-2222-4222-8222-222222222222','2026-12-06T04:00:00Z',8,12,30,125829120,80),
			('foreign','22222222-2222-4222-8222-222222222222','2026-12-06T04:00:00Z',200,30,30,209715200,120);
	`)
	const dialect = new PgDialect()
	const report = async (companyId, includeManagedClients = false) => {
		const statement = dialect.sqlToQuery(
			operationsReportQuery(
				companyId,
				"2026-12-05T16:00:00.000Z",
				"2026-12-06T16:00:00.000Z",
				includeManagedClients
			)
		)
		return (await db.query(statement.sql, statement.params)).rows[0]
	}
	const measured = await report("fixture")
	const managed = await report("fixture", true)
	assert.equal(managed.invoiceSnapshots, 1)
	assert.equal(managed.managedClientInvoiceSnapshots, 2)
	assert.equal(managed.managedClientsOnboarded, 1)
	assert.deepEqual(measured, {
		invoiceSnapshots: 1,
		managedClientInvoiceSnapshots: null,
		managedClientsOnboarded: null,
		incidents: 4,
		securityIncidents: 1,
		knownIncidentDiscoveryTimes: 3,
		observedIncidentContainments: 1,
		incidentContainmentSeconds: 900,
		incidentContainmentCoverage: 25,
		observedIncidentResolutions: 1,
		incidentResolutionSeconds: 3600,
		tickets: 2,
		observedTicketFirstResponses: 1,
		firstSupportResponse: 300,
		supportResponseCoverage: 50,
		observedTicketResolutions: 1,
		ticketResolutionSeconds: 1800,
		legacyDispatches: 2,
		legacyAcceptances: 1,
		legacyAcceptancePercent: 50,
		legacyAcknowledgmentSeconds: 60,
		certificationDispatches: 4,
		certificationAccepted: 1,
		certificationRejected: 1,
		certificationUnresolved: 2,
		certificationAcceptancePercent: 25,
		certificationAcknowledgments: 3,
		certificationAcknowledgmentSeconds: 120,
		certificationAcknowledgmentProcessingCount: 2,
		certificationAcknowledgmentProcessingSeconds: 810,
		certificationValidationSeconds: 900,
		workspaceOnboarded: 1,
		probeCount: 2,
		lastProbeAt: new Date("2026-12-06T04:00:00Z"),
		databaseProbeLatency: 6,
		peakProbeConnections: 12,
		peakConnectionUtilization: 50,
		peakProcessMemory: 120,
		maxProcessUptime: 80,
	})
	const absent = await report("empty")
	assert.equal(absent.incidents, 0)
	assert.equal(absent.observedIncidentContainments, 0)
	assert.equal(absent.incidentContainmentSeconds, null)
	assert.equal(absent.incidentContainmentCoverage, null)
	assert.equal(absent.ticketResolutionSeconds, null)
	assert.equal(absent.observedTicketFirstResponses, 0)
	assert.equal(absent.firstSupportResponse, null)
	assert.equal(absent.supportResponseCoverage, null)
	assert.equal(absent.probeCount, 0)
	assert.equal(absent.databaseProbeLatency, null)
	assert.equal(absent.certificationDispatches, 0)
	assert.equal(absent.certificationAcknowledgments, 0)
	assert.equal(absent.certificationAcceptancePercent, null)
	assert.equal(absent.certificationAcknowledgmentSeconds, null)
	assert.equal(absent.certificationAcknowledgmentProcessingCount, 0)
	assert.equal(absent.certificationAcknowledgmentProcessingSeconds, null)
	assert.equal(absent.certificationValidationSeconds, null)
	await db.exec(`
		ALTER TABLE eis_submission_attempts DROP COLUMN acknowledgment_id, DROP COLUMN acknowledged_at;
	`)
	const legacyLayout = await report("fixture")
	assert.equal(legacyLayout.certificationDispatches, 4)
	assert.equal(legacyLayout.certificationAccepted, 1)
	assert.equal(legacyLayout.certificationValidationSeconds, 900)
	assert.equal(legacyLayout.certificationAcknowledgments, 0)
	assert.equal(legacyLayout.certificationAcknowledgmentSeconds, null)
	assert.equal(legacyLayout.certificationAcknowledgmentProcessingCount, 0)
	assert.equal(legacyLayout.certificationAcknowledgmentProcessingSeconds, null)
	await assert.rejects(
		db.exec("UPDATE operations_probe_samples SET database_query_ms = 0;"),
		/operations probe samples are append-only/i
	)
})

test("a first support response is retained once and visible to the requester in the same company", async t => {
	const db = new PGlite()
	t.after(() => db.close())
	await db.exec(`
		CREATE TABLE support_tickets (
			id bigint PRIMARY KEY, company_id text, subject text, body text,
			status text, created_by text, created_at timestamptz
		);
		CREATE TABLE support_settings (id integer, channels text, hours text, escalation text);
		CREATE TABLE audit_logs (
			company_id text, user_id text, user_name text, action text, module text,
			entity_name text, entity_id text, activity text, old_values jsonb, new_values jsonb, created_at timestamp
		);
		INSERT INTO support_tickets VALUES
			(1, 'fixture', 'Request', 'Fixture ticket', 'open', 'requester', '2026-11-28T05:00:00Z'),
			(2, 'foreign', 'Other company', 'Foreign ticket', 'open', 'foreign-user', '2026-11-28T05:00:00Z');
		SET TIME ZONE 'Asia/Manila';
	`)
	const dialect = new PgDialect()
	const client = connection => ({
		execute(statement) {
			const { sql, params } = dialect.sqlToQuery(statement)
			return connection.query(sql, params)
		},
	})
	const requester = { id: "requester", name: "Operator", companyId: "fixture", isAdmin: false }
	const supportUser = { id: "responder", name: "Support", companyId: "fixture", isAdmin: true }
	const foreign = { id: "foreign-user", name: "Other", companyId: "foreign", isAdmin: true }
	const actors = new Map([requester, supportUser, foreign].map(actor => [actor.id, actor]))
	const policy = {
		requireCompanyActor: async id => actors.get(id),
		canWriteCompanyAccounting: () => true,
		isCompanyAdministrator: actor => actor.isAdmin,
		isPlatformAdministrator: () => false,
	}
	const supportSource = await readFile(
		new URL("../../apps/backend/src/modules/v1/support/support.service.ts", import.meta.url),
		"utf8"
	)
	const supportExports = {}
	new Function(
		"require",
		"exports",
		ts.transpileModule(supportSource, {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				experimentalDecorators: true,
			},
		}).outputText
	)(name => {
		if (name === "@/common/security/actor-policy") return policy
		if (name === "@repo/db/client")
			return {
				createDBClient: () => ({
					...client(db),
					transaction: callback => db.transaction(tx => callback(client(tx))),
				}),
			}
		return require(name)
	}, supportExports)

	const service = new supportExports.SupportService()
	const open = (await service.list(requester.id)).tickets[0]
	assert.equal(open.firstResponseAt, null)
	await assert.rejects(service.acknowledge(requester.id, "1"), /administrator access/)
	await assert.rejects(service.acknowledge(foreign.id, "1"), /not found/)
	requester.isAdmin = true
	await assert.rejects(service.acknowledge(requester.id, "1"), /not found/)
	requester.isAdmin = false
	assert.deepEqual(await service.acknowledge(supportUser.id, "1"), { id: "1" })
	assert.deepEqual(await service.acknowledge(supportUser.id, "1"), { id: "1" })
	const acknowledged = (await service.list(requester.id)).tickets[0]
	assert.equal(acknowledged.status, "open")
	assert.ok(Date.parse(acknowledged.firstResponseAt) >= Date.parse(acknowledged.createdAt))
	assert.ok(Date.parse(acknowledged.firstResponseAt) <= Date.now())
	assert.equal((await db.query("SELECT entity_id FROM audit_logs")).rows.length, 1)
	const beforeResolution = Date.now()
	assert.deepEqual(await service.resolve(supportUser.id, "1"), { id: "1" })
	const {
		rows: [resolution],
	} = await db.query(`
		SELECT created_at AT TIME ZONE 'UTC' AS "recordedAt"
		FROM audit_logs WHERE new_values->>'status' = 'resolved'
	`)
	assert.ok(resolution.recordedAt.getTime() >= beforeResolution)
	assert.ok(resolution.recordedAt.getTime() <= Date.now())
})

test("completed exercise records and retries are reflected once in the scoped officer register", async t => {
	const db = new PGlite()
	t.after(() => db.close())
	await db.exec(`
		CREATE TABLE audit_logs (
			id serial PRIMARY KEY, company_id text, branch_id integer, terminal_id integer,
			user_id text, user_name text, action text NOT NULL, module text NOT NULL,
			entity_name text NOT NULL, entity_id text, activity text NOT NULL,
			old_values jsonb, new_values jsonb, ip_address text, user_agent text, created_at timestamp NOT NULL
		);
		SET TIME ZONE 'Asia/Manila';
	`)
	await db.exec(
		await readFile(
			new URL(
				"../../packages/db/src/migrations/20260828160000_lock_audit_logs.sql",
				import.meta.url
			),
			"utf8"
		)
	)

	const { drizzle } = require("drizzle-orm/pglite")
	const client = drizzle({ client: db })
	const load = async (path, dependencies = {}) => {
		const filename = new URL(`../../apps/backend/src/${path}.ts`, import.meta.url)
		const compiled = ts.transpileModule(await readFile(filename, "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				experimentalDecorators: true,
			},
		}).outputText
		const result = {}
		new Function("require", "exports", compiled)(
			name => dependencies[name] ?? require(name),
			result
		)
		return result
	}
	const actors = {
		operator: {
			id: "operator",
			name: "Fixture operator",
			companyId: "fixture",
			role: "accountant",
		},
		foreign: { id: "foreign", name: "Foreign operator", companyId: "foreign", role: "accountant" },
	}
	const audit = await load("common/audit/record-workspace-audit", {
		"@/common/security/workspace-context": { getWorkspaceActor: id => actors[id] },
	})
	const { OperationsReportService } = await load(
		"modules/v1/operations-report/operations-report.service",
		{
			"@repo/db/client": { createDBClient: () => client },
			"@/common/audit/record-workspace-audit": audit,
			"@/common/security/actor-policy": { assertPlatformAdministrator: async id => actors[id] },
			"@/common/dates/philippine-business-date": await load(
				"common/dates/philippine-business-date"
			),
			"./operations-report.queries": { operationsReportQuery },
			"./operations-availability": await load(
				"modules/v1/operations-report/operations-availability"
			),
		}
	)
	const { birMonitoringReportQuery } = await load(
		"modules/v1/bir-monitoring/bir-monitoring.query",
		{
			"./bir-monitoring-issued-invoice": await load(
				"modules/v1/bir-monitoring/bir-monitoring-issued-invoice"
			),
		}
	)

	const service = new OperationsReportService()
	const exercises = [
		["continuity", "pass"],
		["backup", "pass"],
		["failover", "partial"],
		["recovery", "fail"],
		["incident-response", "pass"],
	].map(([exerciseType, result], index) => ({
		companyId: "fixture",
		requestId: `11111111-1111-4111-8111-00000000000${index}`,
		exerciseType,
		performedOn: `2026-01-0${index + 1}`,
		result,
		planVersion: `PLAN-${index + 1}`,
		evidenceReference: `EX-${index + 1}`,
	}))
	const saved = []
	const beforeWrite = Date.now()
	for (const exercise of exercises) saved.push(await service.recordExercise("operator", exercise))
	assert.deepEqual(await service.recordExercise("operator", exercises[0]), saved[0])
	assert.deepEqual(
		await service.recordExercise("operator", {
			...exercises[0],
			requestId: "33333333-3333-4333-8333-333333333333",
		}),
		saved[0]
	)
	await assert.rejects(
		service.recordExercise("operator", { ...exercises[0], result: "fail" }),
		/different exercise details/
	)
	await assert.rejects(service.recordExercise("foreign", exercises[0]), /company access denied/i)
	await service.recordExercise("foreign", {
		...exercises[0],
		companyId: "foreign",
		evidenceReference: "OTHER-COMPANY",
	})
	await service.recordExercise("operator", {
		...exercises[0],
		requestId: "22222222-2222-4222-8222-222222222222",
		performedOn: "2025-12-31",
		evidenceReference: "OTHER-YEAR",
	})

	const report = async (filters = {}) =>
		(
			await client.execute(
				birMonitoringReportQuery({
					companyId: "fixture",
					kind: "continuity",
					year: 2026,
					page: 1,
					...filters,
				})
			)
		).rows
	const rows = await report()
	assert.deepEqual(
		rows.map(row => ({
			id: row.id,
			evidenceReference: row.reference,
			result: row.status,
			exerciseType: row.continuityEvidence.exerciseType,
			performedOn: row.continuityEvidence.performedOn,
			planVersion: row.continuityEvidence.planVersion,
			recordedBy: row.continuityEvidence.recordedBy,
		})),
		exercises
			.map((exercise, index) => ({
				id: `exercise-${saved[index].id}`,
				evidenceReference: exercise.evidenceReference,
				result: exercise.result,
				exerciseType: exercise.exerciseType,
				performedOn: exercise.performedOn,
				planVersion: exercise.planVersion,
				recordedBy: "operator",
			}))
			.reverse()
	)
	assert.ok(
		rows.every(row => {
			const recordedAt = Date.parse(row.continuityEvidence.recordedAt)
			return recordedAt >= beforeWrite && recordedAt <= Date.now()
		})
	)
	assert.deepEqual(
		(await report({ exerciseType: "failover" })).map(row => row.reference),
		["EX-3"]
	)
	await assert.rejects(db.query("DELETE FROM audit_logs WHERE id=$1", [saved[0].id]), /append-only/)
})
