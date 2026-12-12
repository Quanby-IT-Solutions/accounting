import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { createRequire } from "node:module"
import test from "node:test"
import { PGlite } from "@electric-sql/pglite"
import ts from "typescript"

const require = createRequire(new URL("../../apps/backend/package.json", import.meta.url))
const { drizzle } = require("drizzle-orm/pglite")
const migrations = await Promise.all(
	[
		"20261209140000_operations_report_filings.sql",
		"20261209150000_operations_report_filing_deliveries.sql",
	].map(name =>
		readFile(new URL(`../../packages/db/src/migrations/${name}`, import.meta.url), "utf8")
	)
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

const actor = "officer-1"
const secondActor = "officer-2"
const companyId = "fixture-company"
const otherCompany = "other-company"
const payload = '{"report":"Operational evidence 🧾"}\n'
const sha256 = createHash("sha256").update(payload, "utf8").digest("hex")
const filingId = number => `3a1d8f99-35bd-4555-8cb2-${String(number).padStart(12, "0")}`

async function fixture(t) {
	const db = new PGlite()
	t.after(() => db.close())
	const envKey = "BIR_MONITORING_OFFICER_GRANTS_JSON"
	const savedGrants = process.env[envKey]
	process.env[envKey] = JSON.stringify(
		[actor, secondActor].map(userId => ({ userId, companyIds: [companyId] }))
	)
	t.after(() => {
		if (savedGrants === undefined) delete process.env[envKey]
		else process.env[envKey] = savedGrants
	})
	await db.exec(`
		CREATE TABLE public.companies (id text PRIMARY KEY, workspace_status text NOT NULL);
		INSERT INTO public.companies VALUES ('fixture-company', 'active'), ('other-company', 'active');
		CREATE TABLE public.users (id text PRIMARY KEY, name text, email text, company_id text,
			branch_id int, role text, "isAdmin" bool, is_suspended bool, locked_at timestamp, must_change_password bool);
		INSERT INTO public.users VALUES
			('officer-1', 'Officer One', 'one@example.test', NULL, NULL, 'accountant', false, false, NULL, false),
			('officer-2', 'Officer Two', 'two@example.test', NULL, NULL, 'accountant', false, false, NULL, false);
		CREATE TABLE public.audit_logs (id serial PRIMARY KEY, company_id text, branch_id integer, terminal_id integer,
			user_id text, user_name text, action text NOT NULL, module text NOT NULL, entity_name text NOT NULL,
			entity_id text, activity text NOT NULL, old_values jsonb, new_values jsonb, ip_address text,
			user_agent text, created_at timestamp NOT NULL);
		SET TIME ZONE 'Asia/Manila';
	`)
	for (const migration of migrations) await db.exec(migration)
	const sqlClient = drizzle({ client: db })
	const stubs = { "@repo/db/client": { createDBClient: () => sqlClient } }
	const access = await load("common/security/bir-monitoring-access", {
		...stubs,
		"./actor-policy": { isPlatformAdministrator: () => false },
	})
	const { BirMonitoringFilingService } = await load(
		"modules/v1/bir-monitoring/bir-monitoring-filing.service",
		{
			...stubs,
			"@/common/security/bir-monitoring-access": access,
			"./bir-monitoring.query": {
				BIR_MONITORING_MAX_PAGE: 42_949_672,
				BIR_MONITORING_PAGE_SIZE: 50,
			},
		}
	)
	async function packet(
		number,
		{ company = companyId, published = true, to = "2026-11-30", digest = sha256 } = {}
	) {
		const id = filingId(number)
		await db.query(
			`INSERT INTO public.operations_report_filings
			(company_id, id, request_id, period_from, period_to, generated_at, generated_by, payload, sha256)
			VALUES ($1, $2::uuid, $2::uuid, $3::date - 29, $3::date, now(), 'provider', $4, $5)`,
			[company, id, to, payload, digest]
		)
		if (published)
			await db.query(
				`INSERT INTO public.operations_report_filing_deliveries
			(company_id, filing_id, published_by) VALUES ($1, $2, 'provider')`,
				[company, id]
			)
		return { companyId: company, id }
	}
	return { db, packet, service: new BirMonitoringFilingService(), envKey }
}

test("granted officers see only published packages for the selected company and closing year", async t => {
	const { db, packet, service, envKey } = await fixture(t)
	const published = await packet(1)
	const privateFiling = await packet(2, { published: false })
	const foreign = await packet(3, { company: otherCompany })
	await packet(4, { to: "2027-01-01" })
	const list = await service.list(actor, { companyId, year: 2026, page: 1 })
	assert.deepEqual(
		list.filings.map(filing => filing.id),
		[published.id]
	)
	assert.equal(list.hasMore, false)
	assert.equal(list.filings[0].acknowledgedAt, null)
	assert.equal(list.filings[0].sha256, sha256)
	assert.equal(Object.hasOwn(list.filings[0], "payload"), false)
	await assert.rejects(service.download(actor, privateFiling), { status: 404 })
	await assert.rejects(service.download(actor, foreign), { status: 403 })
	await assert.rejects(service.download(actor, { companyId, id: foreign.id }), { status: 404 })
	await assert.rejects(service.acknowledge(actor, { companyId, id: foreign.id, sha256 }), {
		status: 404,
	})
	await assert.rejects(service.acknowledge(actor, { ...privateFiling, sha256 }), { status: 404 })
	const document = await service.download(actor, published)
	assert.equal(document.bytes.toString("utf8"), payload)
	assert.equal(document.sha256, sha256)
	assert.match(document.fileName, /^esp-operational-report-2026-11-01-to-2026-11-30-.*\.json$/)
	assert.deepEqual((await db.query("SELECT action, user_id FROM audit_logs ORDER BY id")).rows, [
		{ action: "read", user_id: actor },
		{ action: "export", user_id: actor },
	])
	await db.query("UPDATE companies SET workspace_status = 'deleted' WHERE id = $1", [companyId])
	await assert.rejects(service.download(actor, published), { status: 404 })
	await db.query("UPDATE companies SET workspace_status = 'archived' WHERE id = $1", [companyId])
	assert.equal((await service.download(actor, published)).sha256, sha256)
	process.env[envKey] = JSON.stringify([{ userId: actor, companyIds: [otherCompany] }])
	await assert.rejects(service.download(actor, published), { status: 403 })
	await assert.rejects(service.acknowledge(actor, { ...published, sha256 }), { status: 403 })
})

test("retains an immutable checksum-bound acknowledgment per officer and rolls it back if audit fails", async t => {
	const { db, packet, service } = await fixture(t)
	const published = await packet(1)
	const corrupt = await packet(2, { digest: "a".repeat(64) })
	await assert.rejects(service.acknowledge(actor, { ...published, sha256: "a".repeat(64) }), {
		status: 409,
	})
	await assert.rejects(service.download(actor, corrupt), { status: 503 })
	await assert.rejects(service.acknowledge(actor, { ...corrupt, sha256: "a".repeat(64) }), {
		status: 503,
	})
	const input = { ...published, sha256 }
	const first = await service.acknowledge(actor, input)
	assert.deepEqual(await service.acknowledge(actor, input), first)
	assert.ok(
		Date.parse(first.acknowledgedAt) >=
			Date.parse(
				(await service.list(actor, { companyId, year: 2026, page: 1 })).filings.find(
					row => row.id === published.id
				).publishedAt
			)
	)
	assert.equal(
		(await db.query("SELECT count(*)::int AS count FROM audit_logs WHERE action='create'")).rows[0]
			.count,
		1
	)
	const secondPending = await service.list(secondActor, { companyId, year: 2026, page: 1 })
	assert.equal(secondPending.filings.find(row => row.id === published.id).acknowledgedAt, null)
	await db.exec(
		"ALTER TABLE audit_logs ADD CONSTRAINT fixture_break_ack_audit CHECK (action <> 'create' OR user_id <> 'officer-2')"
	)
	await assert.rejects(service.acknowledge(secondActor, input), { status: 503 })
	assert.equal(
		(await db.query("SELECT count(*)::int AS count FROM operations_report_filing_acknowledgments"))
			.rows[0].count,
		1
	)
	await db.exec("ALTER TABLE audit_logs DROP CONSTRAINT fixture_break_ack_audit")
	const second = await service.acknowledge(secondActor, input)
	assert.equal(
		(await service.list(secondActor, { companyId, year: 2026, page: 1 })).filings.find(
			row => row.id === published.id
		).acknowledgedAt,
		second.acknowledgedAt
	)
	assert.equal(
		(await db.query("SELECT count(*)::int AS count FROM operations_report_filing_acknowledgments"))
			.rows[0].count,
		2
	)
	await assert.rejects(
		db.exec("DELETE FROM public.operations_report_filing_acknowledgments"),
		/append-only/
	)
})
