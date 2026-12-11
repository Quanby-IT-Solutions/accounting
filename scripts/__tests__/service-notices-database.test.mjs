import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import test from "node:test"
import vm from "node:vm"
import { PGlite } from "@electric-sql/pglite"
import ts from "typescript"

const backend = new URL("../../apps/backend/", import.meta.url)
const migrations = new URL("../../packages/db/src/migrations/", import.meta.url)
const fromBackend = createRequire(new URL("package.json", backend))

test("service notices are published, acknowledged and withdrawn only in the addressed company", async () => {
	const database = await PGlite.create()
	try {
		await database.exec(`
			CREATE TABLE public.sales_invoice (id bigint PRIMARY KEY);
			CREATE TYPE audit_action AS ENUM ('create', 'update', 'delete');
			CREATE TABLE public.audit_logs (
				company_id text, user_id text, user_name text, action audit_action,
				module text, entity_name text, entity_id text, activity text,
				old_values jsonb, new_values jsonb, created_at timestamp
			);
		`)
		await database.exec(
			readFileSync(new URL("20261201120000_bir_technical_checklist.sql", migrations), "utf8")
		)
		await database.exec(
			"INSERT INTO platform_notices (kind,title,body) VALUES ('outage','Legacy','Unscoped legacy row')"
		)
		const migration = readFileSync(
			new URL("20261207105000_company_service_notices.sql", migrations),
			"utf8"
		)
		await database.exec(migration)
		await database.exec(migration)

		const { PgDialect } = fromBackend("drizzle-orm/pg-core")
		const dialect = new PgDialect()
		const actors = {
			publisher: { id: "publisher", name: "Synthetic publisher", companyId: "taxpayer-a" },
			viewerA: { id: "viewerA", companyId: "taxpayer-a", workspaceRole: "viewer" },
			viewerB: { id: "viewerB", companyId: "taxpayer-b", workspaceRole: "viewer" },
		}
		const exports = {}
		const file = new URL("src/modules/v1/service-notices/service-notices.service.ts", backend)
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
				exports,
				require(name) {
					if (name === "@/common/security/actor-policy") {
						return {
							requireCompanyActor: async id => actors[id],
							isPlatformAdministrator: id => id === "publisher",
						}
					}
					if (name === "@repo/db/client") {
						return {
							createDBClient: () => ({
								execute(statement) {
									const { sql, params } = dialect.sqlToQuery(statement)
									return database.query(sql, params)
								},
							}),
						}
					}
					return fromBackend(name)
				},
			},
			{ filename: file.pathname }
		)

		const service = new exports.ServiceNoticesService()
		const input = {
			requestId: "1eea6715-7e4f-45d2-aed9-78a824c5ae03",
			kind: "outage",
			title: "Synthetic service interruption",
			body: "View your invoice archive again after restoration.",
		}
		assert.equal((await service.list("viewerA")).entries.length, 0)
		await assert.rejects(service.publish("viewerA", input), { status: 403 })

		const notice = await service.publish("publisher", input)
		assert.equal((await service.publish("publisher", input)).id, notice.id)
		await assert.rejects(service.publish("publisher", { ...input, title: "Different notice" }), {
			status: 409,
		})
		assert.equal((await service.list("viewerA")).entries[0].title, input.title)
		assert.equal((await service.list("viewerB")).entries.length, 0)
		await assert.rejects(service.acknowledge("viewerB", notice.id), { status: 404 })

		const receipt = await service.acknowledge("viewerA", notice.id)
		assert.equal(
			(await service.acknowledge("viewerA", notice.id)).acknowledgedAt,
			receipt.acknowledgedAt
		)
		const entries = (await service.list("viewerA")).entries
		assert.equal(entries[0].acknowledgedAt, receipt.acknowledgedAt)
		assert.equal(entries[0].receiptCount, null)
		assert.equal((await service.list("publisher")).entries[0].receiptCount, 1)

		await assert.rejects(service.withdraw("viewerA", notice.id), { status: 403 })
		actors.publisher.companyId = "taxpayer-b"
		await assert.rejects(service.withdraw("publisher", notice.id), { status: 404 })
		actors.publisher.companyId = "taxpayer-a"
		assert.equal((await service.withdraw("publisher", notice.id)).id, notice.id)
		assert.equal((await service.withdraw("publisher", notice.id)).id, notice.id)
		assert.equal((await service.list("viewerA")).entries.length, 0)
		assert.equal((await service.list("publisher")).entries[0].active, false)
		await assert.rejects(service.acknowledge("viewerA", notice.id), { status: 404 })

		assert.equal((await database.query("SELECT * FROM service_notice_receipts")).rows.length, 1)
		const { rows: audit } = await database.query(
			"SELECT action, company_id, entity_id FROM audit_logs ORDER BY created_at"
		)
		assert.deepEqual(audit, [
			{ action: "create", company_id: "taxpayer-a", entity_id: notice.id },
			{ action: "update", company_id: "taxpayer-a", entity_id: notice.id },
		])
	} finally {
		await database.close()
	}
})
