import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import test from "node:test"
import { fileURLToPath } from "node:url"
import vm from "node:vm"
import { PGlite } from "@electric-sql/pglite"
import ts from "typescript"

const backend = new URL("../../apps/backend/", import.meta.url)
const migrations = new URL("../../packages/db/src/migrations/", import.meta.url)
const fromBackend = createRequire(new URL("package.json", backend))

test("incident workflow isolates failure signals and records assessment, containment and correction", async () => {
	const database = await PGlite.create()
	try {
		await database.exec(`
			CREATE TABLE public.sales_invoice (id bigint PRIMARY KEY);
			CREATE TABLE public.companies (id text PRIMARY KEY);
			INSERT INTO public.companies VALUES ('synthetic-company'), ('other-company');
		`)
		for (const file of [
			"20261128150000_bir_eis_submissions.sql",
			"20261201120000_bir_technical_checklist.sql",
			"20261207103000_incident_review.sql",
		]) {
			await database.exec(readFileSync(new URL(file, migrations), "utf8"))
		}
		await database.exec(`
			CREATE TABLE public.audit_logs (
				id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, company_id text NOT NULL,
				module text NOT NULL, entity_name text NOT NULL, entity_id text NOT NULL,
				action text NOT NULL, new_values jsonb NOT NULL,
				created_at timestamp NOT NULL DEFAULT TIMESTAMP '2026-11-28 05:00:00'
			);
			CREATE TABLE public.transaction_documents (
				id uuid PRIMARY KEY, company_id text NOT NULL, status text NOT NULL,
				last_error_code text, created_at timestamptz NOT NULL
			);
			CREATE TABLE public.invoice_delivery_events (
				id integer PRIMARY KEY, company_id text NOT NULL, status text NOT NULL,
				occurred_at timestamp NOT NULL
			);
		`)

		const { PgDialect } = fromBackend("drizzle-orm/pg-core")
		const { sql } = fromBackend("drizzle-orm")
		const dialect = new PgDialect()
		const actor = { id: "synthetic-operator", companyId: "synthetic-company" }
		let auditUnavailable = false
		const dbClient = client => ({
			execute(statement) {
				const { sql, params } = dialect.sqlToQuery(statement)
				return client.query(sql, params)
			},
		})
		const services = { exports: {} }
		const file = fileURLToPath(
			new URL("src/modules/v1/incident-reports/incident-reports.service.ts", backend)
		)
		const source = ts.transpileModule(readFileSync(file, "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				experimentalDecorators: true,
			},
		}).outputText
		vm.runInNewContext(
			source,
			{
				exports: services.exports,
				Date,
				require(name) {
					if (name === "@/common/security/actor-policy") {
						return { assertPlatformAdministrator: async () => actor }
					}
					if (name === "@/common/audit/record-workspace-audit") {
						return {
							recordWorkspaceAudit(client, args) {
								if (auditUnavailable) throw new Error("Synthetic audit unavailability")
								return client.execute(sql`
									INSERT INTO public.audit_logs
										(company_id, module, entity_name, entity_id, action, new_values)
									VALUES
										(${args.companyId}, ${args.module}, ${args.entityName}, ${args.entityId},
										 ${args.action}, ${JSON.stringify(args.newValues)}::jsonb)
								`)
							},
						}
					}
					if (name === "@repo/db/client") {
						return {
							createDBClient: () => ({
								...dbClient(database),
								transaction: callback => database.transaction(tx => callback(dbClient(tx))),
							}),
						}
					}
					return fromBackend(name)
				},
			},
			{ filename: file }
		)

		const service = new services.exports.IncidentReportsService()
		const companyId = actor.companyId
		const discoveredAt = "2026-11-28T02:00:00.000Z"
		await database.exec(`
			INSERT INTO public.transaction_documents VALUES
				('bc87d864-9a1f-4632-a21b-f6f3e539a669', 'synthetic-company', 'pending', 'error', '2026-11-28T01:00:00Z'),
				('bc87d864-9a1f-4632-a21b-f6f3e539a670', 'synthetic-company', 'ready', 'error', '2026-11-28T01:00:00Z'),
				('bc87d864-9a1f-4632-a21b-f6f3e539a671', 'other-company', 'pending', 'error', '2026-11-28T01:00:00Z');
			INSERT INTO public.invoice_delivery_events VALUES
				(1, 'synthetic-company', 'failed', '2026-11-28T02:00:00'),
				(2, 'synthetic-company', 'sent', '2026-11-28T02:00:00'),
				(3, 'other-company', 'failed', '2026-11-28T02:00:00');
			INSERT INTO public.eis_submissions
				(id, company_id, invoice_id, document_no, snapshot, payload_hash)
			VALUES
				('55555555-5555-4555-8555-555555555551', 'synthetic-company', 4, 'Fixture document', '{"profile":"cas-v2.1"}', repeat('a',64)),
				('55555555-5555-4555-8555-555555555552', 'other-company', 4, 'Foreign document', '{"profile":"cas-v2.1"}', repeat('a',64)),
				('55555555-5555-4555-8555-555555555553', 'synthetic-company', 5, 'Wrong profile', '{"profile":"other"}', repeat('a',64));
			INSERT INTO public.eis_submission_attempts
				(id, submission_id, company_id, action, attempt_no, status, code, started_at, completed_at)
			SELECT ('77777777-7777-4777-8777-' || LPAD(attempt_no::text,12,'0'))::uuid,
				submission_id::uuid, company_id, 'submit', attempt_no, status,
				CASE WHEN attempt_no = 11 THEN 'EIS_PAYLOAD_HASH_MISMATCH' ELSE 'HIDDEN_CODE' END,
				TIMESTAMPTZ '2026-11-28 02:30:00+00',
				CASE WHEN status <> 'started' THEN TIMESTAMPTZ '2026-11-28 03:00:00+00' END
			FROM (VALUES
				(1, '55555555-5555-4555-8555-555555555551', 'synthetic-company', 'rejected'),
				(2, '55555555-5555-4555-8555-555555555551', 'synthetic-company', 'retry'),
				(3, '55555555-5555-4555-8555-555555555551', 'synthetic-company', 'needs_review'),
				(4, '55555555-5555-4555-8555-555555555551', 'synthetic-company', 'configuration_required'),
				(5, '55555555-5555-4555-8555-555555555551', 'synthetic-company', 'accepted'),
				(6, '55555555-5555-4555-8555-555555555551', 'synthetic-company', 'started'),
				(7, '55555555-5555-4555-8555-555555555551', 'synthetic-company', 'awaiting_result'),
				(8, '55555555-5555-4555-8555-555555555552', 'other-company', 'rejected'),
				(9, '55555555-5555-4555-8555-555555555552', 'synthetic-company', 'rejected'),
				(10, '55555555-5555-4555-8555-555555555553', 'synthetic-company', 'rejected'),
				(11, '55555555-5555-4555-8555-555555555551', 'synthetic-company', 'needs_review')
			) AS sample(attempt_no, submission_id, company_id, status);
		`)
		const signals = await service.signals(actor.id, { companyId })
		const certification = signals.filter(signal => signal.reference.startsWith("EIS-"))
		const deliveryAndArchive = signals.filter(signal => !signal.reference.startsWith("EIS-"))
		assert.deepEqual(
			deliveryAndArchive.map(signal => signal.reference),
			["DELIVERY-1", "PDF-bc87d864-9a1f-4632-a21b-f6f3e539a669"]
		)
		assert.equal(deliveryAndArchive[0].sourceAt, discoveredAt)
		assert.deepEqual(
			certification.map(signal => signal.source),
			[
				"legacy-eis-rejection",
				"legacy-eis-retry",
				"legacy-eis-review",
				"legacy-eis-configuration",
				"legacy-eis-integrity",
			]
		)
		for (const signal of certification) {
			assert.equal(signal.sourceAt, "2026-11-28T03:00:00.000Z")
			assert.deepEqual(Object.keys(signal).sort(), ["reference", "source", "sourceAt"])
		}
		await assert.rejects(
			service.signals(actor.id, { companyId: "other-company" }),
			/Company access denied/
		)
		const input = {
			companyId,
			requestId: "2e0000bd-82d0-4b49-9acc-0a0a4076efaa",
			category: "security",
			nature: "Synthetic vulnerable archive configuration and potentially unauthorized disclosure",
			affectedSystems: "Fixture invoice archive",
			discoveredAt,
		}
		const saved = await service.create(actor.id, input)
		assert.equal((await service.create(actor.id, input)).id, saved.id)
		await assert.rejects(
			service.create(actor.id, { ...input, nature: "Different incident" }),
			/different report/
		)

		const closure = {
			companyId,
			id: saved.id,
			containedAt: "2026-11-28T03:00:00.000Z",
			resolvedAt: "2026-11-28T04:00:00.000Z",
			correctiveAction: "Restored fixture invoice retrieval.",
			prevention: "Added a fixture health alarm.",
		}
		const assessment = {
			id: saved.id,
			companyId,
			entry: {
				stage: "assessment",
				severity: "critical",
				investigationFindings:
					"Traced the synthetic archive failure and identified the fixture configuration.",
				investigationReference: deliveryAndArchive[1].reference,
			},
		}
		const containment = {
			id: saved.id,
			companyId,
			entry: {
				stage: "containment",
				containedAt: closure.containedAt,
				containmentAction: "Isolated the fixture archive worker.",
			},
		}
		actor.companyId = "other-company"
		assert.equal((await service.list(actor.id, { companyId: actor.companyId })).entries.length, 0)
		await assert.rejects(
			service.progress(actor.id, { ...assessment, companyId: actor.companyId }),
			/not found/
		)
		await assert.rejects(
			service.resolve(actor.id, { ...closure, companyId: actor.companyId }),
			/not found/
		)
		actor.companyId = companyId
		assert.equal((await service.progress(actor.id, assessment)).id, saved.id)
		assert.equal((await service.progress(actor.id, assessment)).id, saved.id)
		const criticalReference = `INCIDENT-${saved.id}`
		assert.deepEqual(Object.assign({}, (await service.signals(actor.id, { companyId }))[0]), {
			reference: criticalReference,
			source: "reported-critical-incident",
			sourceAt: "2026-11-28T05:00:00.000Z",
		})
		actor.companyId = "other-company"
		assert.equal(
			(await service.signals(actor.id, { companyId: actor.companyId })).some(
				signal => signal.reference === criticalReference
			),
			false
		)
		actor.companyId = companyId
		const noReference = {
			...assessment,
			entry: { ...assessment.entry, investigationReference: undefined },
		}
		assert.equal((await service.progress(actor.id, noReference)).id, saved.id)
		assert.equal(
			(await service.list(actor.id, { companyId })).entries[0].investigationReference,
			null
		)
		assert.equal((await service.progress(actor.id, assessment)).id, saved.id)
		await assert.rejects(
			service.progress(actor.id, {
				...containment,
				entry: { ...containment.entry, containedAt: "2026-11-28T01:00:00.000Z" },
			}),
			/Containment must follow discovery/
		)
		auditUnavailable = true
		await assert.rejects(service.progress(actor.id, containment), /Synthetic audit unavailability/)
		assert.equal((await service.list(actor.id, { companyId })).entries[0].containedAt, null)
		auditUnavailable = false
		assert.equal((await service.progress(actor.id, containment)).id, saved.id)
		assert.equal((await service.progress(actor.id, containment)).id, saved.id)
		assert.equal((await service.list(actor.id, { companyId })).entries[0].resolvedAt, null)
		assert.equal((await database.query("SELECT id FROM public.audit_logs")).rows.length, 4)
		await assert.rejects(
			service.resolve(actor.id, { ...closure, containedAt: "2026-11-28T03:15:00.000Z" }),
			/Use the recorded containment time/
		)
		assert.equal((await service.resolve(actor.id, closure)).id, saved.id)
		assert.equal((await service.resolve(actor.id, closure)).id, saved.id)
		assert.equal(
			(await service.signals(actor.id, { companyId })).some(
				signal => signal.reference === criticalReference
			),
			false
		)
		await assert.rejects(
			service.progress(actor.id, {
				...assessment,
				entry: { ...assessment.entry, severity: "high" },
			}),
			/already been resolved/
		)
		const { entries } = await service.list(actor.id, { companyId })
		assert.equal(entries.length, 1)
		assert.equal(entries[0].reportingDeadline, "2026-11-29T02:00:00.000Z")
		assert.equal(entries[0].containedAt, closure.containedAt)
		assert.equal(entries[0].resolvedAt, closure.resolvedAt)
		assert.equal(entries[0].category, input.category)
		assert.equal(entries[0].assessmentSeverity, assessment.entry.severity)
		assert.equal(entries[0].investigationFindings, assessment.entry.investigationFindings)
		assert.equal(entries[0].investigationReference, assessment.entry.investigationReference)
		assert.equal(entries[0].containmentAction, containment.entry.containmentAction)
		assert.equal(entries[0].correctiveAction, closure.correctiveAction)
		assert.equal(entries[0].prevention, closure.prevention)
		assert.equal(entries[0].resolvedBy, actor.id)
	} finally {
		await database.close()
	}
})
