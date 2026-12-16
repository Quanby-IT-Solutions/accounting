/**
 * RON-364: the general accounting audit trail, read in pages by the mobile app
 * (`GET /accounting-audit-entries`).
 *
 * - Pages come from one window: they never overlap, and their count is the CSV
 *   export's count.
 * - Only the workspace's company, and only its branch when one is selected.
 * - Protected values are masked, and an invoice event names its invoice.
 * - The CSV export and the print record are each written to `audit_logs`.
 * - Without `/accounting/audit-trail` every route answers 403, audited.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`);
 * the database is thrown away.
 */
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const STAFF = "branch-1@north.demo.quanby.example"
const ADMIN = "admin@north.demo.quanby.example"
const PAGE = "/accounting/audit-trail"

describe("Accounting audit pages (RON-364, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let adminId = ""
	let staffId = ""
	let company = ""
	let branch = 0
	let otherBranch = 0
	let otherCompany = ""
	let invoiceId = 0
	let admin: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let staff: Awaited<ReturnType<HarnessBackend["signIn"]>>

	const headers = (userId: string, branchId: number | "all") => ({
		"x-workspace-user-id": userId,
		"x-workspace-company-id": company,
		"x-workspace-branch-id": String(branchId),
	})
	const seed = async (companyId: string, branchId: number, activity: string, entityId: string) =>
		db.query(
			`INSERT INTO audit_logs
			   (company_id, branch_id, user_id, user_name, action, module, entity_name, entity_id,
			    activity, old_values, new_values)
			 VALUES ($1, $2, $3, 'RON-364', 'update', 'sales-invoice', 'sales_invoice', $4, $5,
			    '{"netAmount":"90.00"}', '{"netAmount":"112.00","email":"person@x.test","accessToken":"abc"}')`,
			[companyId, branchId, adminId, entityId, activity]
		)
	const denials = async () =>
		(
			await db.query<{ entity_name: string; path: string }>(
				`SELECT entity_name, new_values->>'path' AS path FROM audit_logs
				 WHERE user_id = $1 AND module = 'accounting_audit' AND new_values->>'outcome' = 'denied'
				 ORDER BY id`,
				[staffId]
			)
		).rows

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		const user = async (email: string) =>
			(
				await db.query<{ id: string; company_id: string; branch_id: number }>(
					`SELECT id, company_id, branch_id FROM users WHERE email = $1`,
					[email]
				)
			).rows[0]!
		const adminRow = await user(ADMIN)
		const staffRow = await user(STAFF)
		adminId = adminRow.id
		staffId = staffRow.id
		company = staffRow.company_id
		branch = staffRow.branch_id
		otherBranch = (
			await db.query<{ id: number }>(
				`SELECT id FROM branches WHERE company_id = $1 AND id <> $2 ORDER BY id LIMIT 1`,
				[company, branch]
			)
		).rows[0]!.id
		const other = (
			await db.query<{ id: number; company_id: string }>(
				`SELECT id, company_id FROM branches WHERE company_id <> $1 ORDER BY id LIMIT 1`,
				[company]
			)
		).rows[0]!
		otherCompany = other.company_id
		invoiceId = Number(
			(
				await db.query<{ id: string }>(
					`SELECT id FROM sales_invoices WHERE company_id = $1 ORDER BY id LIMIT 1`,
					[company]
				)
			).rows[0]?.id ?? 1
		)
		await db.query(`DELETE FROM user_page_access WHERE user_id = $1 AND route_path = $2`, [
			staffId,
			PAGE,
		])
		await seed(company, branch, "RON-364 own branch", String(invoiceId))
		await seed(company, otherBranch, "RON-364 other branch", String(invoiceId))
		await seed(otherCompany, other.id, "RON-364 other company", "1")
		await backend.start()
		admin = await backend.signIn(demoAccount(ADMIN))
		staff = await backend.signIn(demoAccount(STAFF))
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	const read = (branchId: number | "all", query = "") =>
		admin.call("GET", `/accounting-audit-entries${query}`, undefined, headers(adminId, branchId))

	it("lists the company's events, masked, with the invoice they belong to", async () => {
		const answer = await read("all", "?limit=500")
		expect(answer.status).toBe(200)
		const activities = answer.json.rows.map((row: { activity: string }) => row.activity)
		expect(activities).toEqual(
			expect.arrayContaining(["RON-364 own branch", "RON-364 other branch"])
		)
		expect(activities).not.toContain("RON-364 other company")
		const row = answer.json.rows.find(
			(item: { activity: string }) => item.activity === "RON-364 own branch"
		)
		expect(row.sourceInvoiceId).toBe(invoiceId)
		expect(row.oldValues).toEqual({ netAmount: "90.00" })
		expect(row.newValues).toEqual({
			netAmount: "112.00",
			email: "••••••",
			accessToken: "••••••",
		})
	})

	it("a selected branch shows only that branch, for an administrator too", async () => {
		const answer = await read(branch, "?limit=500")
		expect(answer.status).toBe(200)
		expect(
			answer.json.rows.every((row: { branchId: number | null }) => row.branchId === branch)
		).toBe(true)
		const activities = answer.json.rows.map((row: { activity: string }) => row.activity)
		expect(activities).toContain("RON-364 own branch")
		expect(activities).not.toContain("RON-364 other branch")
	})

	it("pages do not overlap, and the export has the same number of events", async () => {
		const first = await read("all", "?limit=2&offset=0")
		const second = await read("all", "?limit=2&offset=2")
		const both = await read("all", "?limit=4&offset=0")
		const ids = (answer: { json: { rows: Array<{ id: number }> } }) =>
			answer.json.rows.map(row => row.id)
		expect([...ids(first), ...ids(second)]).toEqual(ids(both))
		const exported = await admin.call(
			"POST",
			"/accounting-audit/export",
			{ limit: 2_000 },
			headers(adminId, "all")
		)
		expect(exported.status).toBe(200)
		expect(exported.json.recordCount).toBe(both.json.total)
		// The export is itself an audited event.
		expect((await read("all", "?limit=1")).json.total).toBe(both.json.total + 1)
	})

	it("a print is recorded with its count", async () => {
		const answer = await admin.call(
			"POST",
			"/accounting-audit/record-output",
			{ filters: { limit: 500 }, format: "pdf", recordCount: 3 },
			headers(adminId, "all")
		)
		expect(answer.status).toBe(200)
		const row = (
			await db.query<{ action: string; new_values: Record<string, unknown> }>(
				`SELECT action, new_values FROM audit_logs WHERE id = $1`,
				[answer.json.id]
			)
		).rows[0]!
		expect(row.action).toBe("export")
		expect(row.new_values).toMatchObject({ format: "pdf", recordCount: 3 })
	})

	it("refuses a branch or company chosen by the caller", async () => {
		expect((await read("all", `?branchId=${branch}`)).status).toBe(400)
	})

	it("without the page grant every route answers 403, audited", async () => {
		const own = headers(staffId, branch)
		const page = await staff.call("GET", "/accounting-audit-entries", undefined, own)
		const csv = await staff.call("POST", "/accounting-audit/export", { limit: 2_000 }, own)
		const print = await staff.call(
			"POST",
			"/accounting-audit/record-output",
			{ filters: { limit: 500 }, format: "print", recordCount: 1 },
			own
		)
		expect([page.status, csv.status, print.status]).toEqual([403, 403, 403])
		expect(await denials()).toEqual([
			{ entity_name: "Accounting audit trail", path: "/api/v1/accounting-audit-entries" },
			{ entity_name: "Accounting audit output", path: "/api/v1/accounting-audit/export" },
			{ entity_name: "Accounting audit output", path: "/api/v1/accounting-audit/record-output" },
		])
	})

	it("staff with the grant see their branch, not another one", async () => {
		await db.query(`INSERT INTO user_page_access (user_id, route_path) VALUES ($1, $2)`, [
			staffId,
			PAGE,
		])
		const answer = await staff.call(
			"GET",
			"/accounting-audit-entries?limit=500",
			undefined,
			headers(staffId, branch)
		)
		expect(answer.status).toBe(200)
		const activities = answer.json.rows.map((row: { activity: string }) => row.activity)
		expect(activities).toContain("RON-364 own branch")
		expect(activities).not.toContain("RON-364 other branch")
	})
})
