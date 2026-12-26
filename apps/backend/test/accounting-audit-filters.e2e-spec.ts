import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const adminEmail = "admin@north.demo.quanby.example"
const filters = {
	dateFrom: "2026-12-02",
	dateTo: "2026-12-02",
	buyer: "Audit Filter Buyer",
	invoiceNo: "AUDIT-00042",
	tin: "321456789000",
}

describe("Accounting Audit Trail invoice filters", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let session: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let match: { id: number; branchId: number; companyId: string }
	let otherBranch: number

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		const branches = await db.query<{ id: number; companyId: string }>(
			`
			SELECT branches.id, branches.company_id AS "companyId"
			FROM branches JOIN users ON users.company_id = branches.company_id
			WHERE users.email = $1 ORDER BY branches.id LIMIT 2`,
			[adminEmail]
		)
		const [branch, other] = branches.rows
		otherBranch = other!.id
		const invoice = await db.query<{ id: number }>(
			`
			INSERT INTO sales_invoice (company_id, branch_id, receipt_no, invoice_no, transaction_no,
				status, source_customer_name, source_customer_tin, created_at, posted_at)
			VALUES ($1, $2, $3, $3, 'audit-filter-test', 'posted', $4, '321-456-789-000',
				'2026-12-01T15:59:59', '2026-12-01T16:00:00') RETURNING id`,
			[branch!.companyId, branch!.id, filters.invoiceNo, filters.buyer]
		)
		match = { id: invoice.rows[0]!.id, branchId: branch!.id, companyId: branch!.companyId }
		const delivery = await db.query<{ id: number }>(
			`
			INSERT INTO invoice_delivery_events (company_id, sales_invoice_id, status)
			VALUES ($1, $2, 'sent') RETURNING id`,
			[match.companyId, match.id]
		)
		await db.query(
			`
			INSERT INTO audit_logs (company_id, branch_id, action, module, entity_name, entity_id,
				activity, created_at)
			VALUES ($1, $2, 'export', 'sales-invoice', 'invoice_delivery_events', $3,
				'Audit filter delivery', '2026-12-02T08:00:00')`,
			[match.companyId, match.branchId, String(delivery.rows[0]!.id)]
		)
		await backend.start()
		session = await backend.signIn(demoAccount(adminEmail))
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	const headers = (branchId: number | "all" = match.branchId) => ({
		"x-workspace-user-id": session.user.id,
		"x-workspace-company-id": match.companyId,
		"x-workspace-branch-id": String(branchId),
	})
	const search = (criteria = filters, branchId: number | "all" = match.branchId) =>
		session.call("POST", "/accounting-audit-entries/search", criteria, headers(branchId))

	it("filters recorded and derived results by the same invoice and Manila dates", async () => {
		const page = await search()
		expect(page.status).toBe(200)
		expect(page.json.rows.map((event: { activity: string }) => event.activity)).toEqual([
			"Audit filter delivery",
			"Posted sales invoice AUDIT-00042",
		])
		expect(page.json.total).toBe(2)
		const elsewhere = await search(filters, otherBranch)
		expect(elsewhere.status).toBe(200)
		expect(elsewhere.json.total).toBe(0)
		const wrongTin = await search({ ...filters, tin: "321456789001" }, "all")
		expect(wrongTin.status).toBe(200)
		expect(wrongTin.json.total).toBe(0)
	})

	it("uses those filters for export and omits buyer and TIN from evidence metadata", async () => {
		const csv = await session.call("POST", "/accounting-audit/export", filters, headers())
		expect(csv.status).toBe(200)
		expect(csv.json.recordCount).toBe(2)
		expect(csv.json.content).not.toContain(filters.tin)
		expect(csv.json.content).not.toContain(filters.buyer)
		const output = await session.call(
			"POST",
			"/accounting-audit/record-output",
			{
				filters,
				format: "print",
				recordCount: 2,
			},
			headers()
		)
		expect(output.status).toBe(200)
		const evidence = await db.query<{ new_values: { filters: unknown } }>(
			`SELECT new_values FROM audit_logs WHERE id = $1`,
			[output.json.id]
		)
		expect(evidence.rows[0]!.new_values.filters).toMatchObject({
			invoiceNo: filters.invoiceNo,
			buyer: "[masked]",
			tin: "[masked]",
		})
	})
})
