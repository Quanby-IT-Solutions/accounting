/**
 * OFF-8 (M27, F7, P08, P09, P15): recording a paper original in the
 * downtime register.
 *
 * - The record is report-only evidence: no sale, journal, payment, buyer
 *   link or inventory row is created.
 * - Date-only precision is kept: a paper date with no time is stored as a
 *   date and reported as a date.
 * - Replay (mobile write register): the same Idempotency-Key and body return
 *   the same record and one row exists; a changed body with that key is a
 *   409. Under a new key, identical facts return the kept record, changed
 *   facts for the same booklet serial are a 409 and the record is unchanged,
 *   and a serial that already has a legacy manual invoice is a 409.
 * - Without a report grant the write is 403, audited once, and nothing is
 *   recorded.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`);
 * the database is thrown away.
 */
import { randomUUID } from "node:crypto"
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const ADMIN = "admin@north.demo.quanby.example"
const STAFF = "branch-1@north.demo.quanby.example"
const REPORT_GRANTS = [
	"/accounting/sales-invoice",
	"/accounting/manual-invoices",
	"/accounting/reports/invoices-issued-during-downtime",
]
// Tables a paper record must never write to (no sale, VAT journal, payment,
// buyer token or inventory movement).
const UNTOUCHED = [
	"sales_invoice",
	"sales_payments",
	"gl_journal_entries",
	"journal_entries",
	"buyer_invoice_links",
	"product_inventory_counts",
]

const manilaToday = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10)

describe("Downtime paper record (OFF-8, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	const tag = Date.now().toString(36).toUpperCase()
	const today = manilaToday()
	let admin: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let staff: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let company = ""
	let staffId = ""
	let staffBranch = 0

	const adminHeaders = (extra: Record<string, string> = {}) => ({
		"x-workspace-user-id": admin.user.id,
		"x-workspace-company-id": company,
		"x-workspace-branch-id": "all",
		...extra,
	})
	const staffHeaders = () => ({
		"x-workspace-user-id": staffId,
		"x-workspace-company-id": company,
		"x-workspace-branch-id": String(staffBranch),
	})
	const record = (serial: string, extra: Record<string, unknown> = {}) => ({
		bookletSerial: serial,
		issuedDate: today,
		customerName: "OFF8 walk-in",
		vatable: "100.00",
		vat: "12.00",
		...extra,
	})
	const paperRows = async (serial: string) =>
		(
			await db.query<{ id: number; total_amount: string; customer_name: string | null }>(
				`SELECT id, total_amount::text, customer_name FROM downtime_paper_invoices
				 WHERE company_id = $1 AND booklet_serial = $2`,
				[company, serial]
			)
		).rows
	const counts = async () => {
		const out: Record<string, number> = {}
		for (const table of UNTOUCHED) {
			const exists = (await db.query("SELECT to_regclass($1) AS t", [table])).rows[0]?.t
			out[table] = exists
				? Number((await db.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n)
				: -1
		}
		return out
	}
	const maxAuditId = async () =>
		Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start()
		admin = await backend.signIn(demoAccount(ADMIN))
		company = admin.user.companyId
		const row = (
			await db.query<{ id: string; branch_id: number }>(
				"SELECT id, branch_id FROM users WHERE email = $1",
				[STAFF]
			)
		).rows[0]!
		staffId = row.id
		staffBranch = row.branch_id
		staff = await backend.signIn(demoAccount(STAFF))
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("records report-only evidence with date-only precision and creates no sale, journal, payment, buyer link or inventory row", async () => {
		const before = await counts()
		const serial = `PB8-${tag}`
		const saved = await admin.call(
			"POST",
			"/einvoice/downtime-paper-invoices",
			record(serial),
			adminHeaders({ "Idempotency-Key": randomUUID() })
		)
		expect(saved.status).toBeLessThan(300)
		expect(saved.json).toEqual({ id: expect.any(Number), bookletSerial: serial, total: "112.00" })
		expect(await counts()).toEqual(before)

		const report = await admin.call(
			"GET",
			`/einvoice/downtime-invoices?from=${today}&to=${today}`,
			undefined,
			adminHeaders()
		)
		expect(report.status).toBe(200)
		const rows = (report.json.rows as any[]).filter(r => r.provisionalNumber === serial)
		expect(rows).toHaveLength(1)
		// Date-only stays date-only: no time is invented.
		expect(rows[0].offlineCreatedAt).toBe(today)
		expect(rows[0].total).toBe("112.00")
	})

	it("replay: the same key and body give one record; a changed body with that key is a 409", async () => {
		const serial = `PB8R-${tag}`
		const key = randomUUID()
		const first = await admin.call(
			"POST",
			"/einvoice/downtime-paper-invoices",
			record(serial),
			adminHeaders({ "Idempotency-Key": key })
		)
		const again = await admin.call(
			"POST",
			"/einvoice/downtime-paper-invoices",
			record(serial),
			adminHeaders({ "Idempotency-Key": key })
		)
		expect(first.status).toBeLessThan(300)
		expect(again.status).toBeLessThan(300)
		expect(again.json).toEqual(first.json)
		expect(await paperRows(serial)).toHaveLength(1)

		const changed = await admin.call(
			"POST",
			"/einvoice/downtime-paper-invoices",
			record(serial, { customerName: "Someone else" }),
			adminHeaders({ "Idempotency-Key": key })
		)
		expect(changed.status).toBe(409)
		const kept = await paperRows(serial)
		expect(kept).toHaveLength(1)
		expect(kept[0]!.customer_name).toBe("OFF8 walk-in")
	})

	it("under a new key: identical facts return the kept record, changed facts conflict, a legacy serial blocks", async () => {
		const serial = `PB8N-${tag}`
		const first = await admin.call(
			"POST",
			"/einvoice/downtime-paper-invoices",
			record(serial),
			adminHeaders({ "Idempotency-Key": randomUUID() })
		)
		const identical = await admin.call(
			"POST",
			"/einvoice/downtime-paper-invoices",
			record(serial),
			adminHeaders({ "Idempotency-Key": randomUUID() })
		)
		expect(identical.status).toBeLessThan(300)
		expect(identical.json.id).toBe(first.json.id)

		const conflict = await admin.call(
			"POST",
			"/einvoice/downtime-paper-invoices",
			record(serial, { vatable: "200.00", vat: "24.00" }),
			adminHeaders({ "Idempotency-Key": randomUUID() })
		)
		expect(conflict.status).toBe(409)
		expect((await paperRows(serial))[0]!.total_amount).toBe("112.00")

		const legacy = `MS8-${tag}`
		await db.query(
			`INSERT INTO sales_invoice (company_id, branch_id, receipt_no, transaction_no, invoice_no,
			   status, transaction_date, manual_serial, gross_amount, net_amount)
			 VALUES ($1, $2, $3, $4, $5, 'posted', now(), $6, '112.00', '112.00')`,
			[company, staffBranch, `RM8-${tag}`, `TM8-${tag}`, `INVM8-${tag}`, legacy]
		)
		const blocked = await admin.call(
			"POST",
			"/einvoice/downtime-paper-invoices",
			record(legacy),
			adminHeaders({ "Idempotency-Key": randomUUID() })
		)
		expect(blocked.status).toBe(409)
		expect(await paperRows(legacy)).toHaveLength(0)
	})

	it("without a report grant the write is 403 and audited once; nothing is recorded", async () => {
		await db.query(
			`DELETE FROM user_page_access WHERE user_id = $1 AND route_path = ANY($2::text[])`,
			[staffId, REPORT_GRANTS]
		)
		const before = await maxAuditId()
		const serial = `PB8D-${tag}`
		const refused = await staff.call("POST", "/einvoice/downtime-paper-invoices", record(serial), {
			...staffHeaders(),
			"Idempotency-Key": randomUUID(),
		})
		expect(refused.status).toBe(403)
		expect(await paperRows(serial)).toHaveLength(0)
		const audits = (
			await db.query<{ user_id: string; module: string; entity_name: string; path: string }>(
				`SELECT user_id, module, entity_name, new_values->>'path' AS path
				 FROM audit_logs WHERE id > $1 AND new_values->>'outcome' = 'denied' ORDER BY id`,
				[before]
			)
		).rows
		expect(audits).toEqual([
			{
				user_id: staffId,
				module: "manual-invoices",
				entity_name: "Downtime paper record",
				path: "/api/v1/einvoice/downtime-paper-invoices",
			},
		])
	})
})
