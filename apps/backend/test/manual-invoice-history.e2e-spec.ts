/**
 * OFF-5 (M25, P15): the read-only manual invoice history the phone shows.
 *
 * - A legacy manual row (`sales_invoice.manual_serial`) comes from
 *   `GET /einvoice/manual-invoices`, scoped to the workspace branch.
 * - A paper register row (`downtime_paper_invoices`) comes from the downtime
 *   report (`GET /einvoice/downtime-invoices`) with its `paperRecordId`; the two
 *   kinds keep distinct identities (`manual-paper:` versus `paper:`).
 * - The source-record PDF copy (`GET /einvoice/downtime-paper-invoices/:id/copy`)
 *   answers only in the All branches context; a concrete branch is refused.
 * - A user without the page grants gets 403 on each read, audited once.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`);
 * the database is thrown away.
 */
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const ADMIN = "admin@north.demo.quanby.example"
const REFUSED = "branch-1@north.demo.quanby.example"
const HISTORY_GRANTS = [
	"/accounting/sales-invoice",
	"/accounting/manual-invoices",
	"/accounting/reports/invoices-issued-during-downtime",
]

const manilaToday = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10)

describe("Manual invoice history (OFF-5, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	const tag = Date.now().toString(36).toUpperCase()
	let admin: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let company = ""
	let headOffice = 0
	let legacyId = 0
	let paperId = 0
	let refusedId = ""
	const today = manilaToday()
	const period = `from=${today}&to=${today}`

	const allBranches = () => ({
		"x-workspace-user-id": admin.user.id,
		"x-workspace-company-id": company,
		"x-workspace-branch-id": "all",
	})
	const branch = () => ({ ...allBranches(), "x-workspace-branch-id": String(headOffice) })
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
		const branches = await admin.call("GET", "/branch-workspaces")
		headOffice = branches.json.branches.find((row: any) => row.isHeadOffice).id

		// A legacy manual invoice (paper serial on a sales_invoice row).
		legacyId = (
			await db.query<{ id: number }>(
				`INSERT INTO sales_invoice (company_id, branch_id, receipt_no, transaction_no, invoice_no,
				   status, transaction_date, manual_serial, gross_amount, net_amount)
				 VALUES ($1, $2, $3, $4, $5, 'posted', now(), $6, '112.00', '112.00') RETURNING id`,
				[company, headOffice, `R-OFF5-${tag}`, `T-OFF5-${tag}`, `INV-OFF5-${tag}`, `MS-${tag}`]
			)
		).rows[0]!.id

		// A paper register record, through the server's own write.
		const recorded = await admin.call(
			"POST",
			"/einvoice/downtime-paper-invoices",
			{
				bookletSerial: `PB-${tag}`,
				issuedDate: today,
				customerName: "OFF5 walk-in",
				vatable: "100.00",
				vat: "12.00",
			},
			allBranches()
		)
		expect(recorded.status).toBeLessThan(300)
		paperId = recorded.json.id

		const refused = (
			await db.query<{ id: string }>("SELECT id FROM users WHERE email = $1", [REFUSED])
		).rows[0]!
		refusedId = refused.id
		await db.query(
			`DELETE FROM user_page_access WHERE user_id = $1 AND route_path = ANY($2::text[])`,
			[refusedId, HISTORY_GRANTS]
		)
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("a period shows the legacy row and the paper register row with distinct identities", async () => {
		const legacy = await admin.call(
			"GET",
			`/einvoice/manual-invoices?${period}`,
			undefined,
			branch()
		)
		expect(legacy.status).toBe(200)
		const row = (legacy.json as any[]).find(r => r.id === legacyId)
		expect(row).toMatchObject({
			manualSerial: `MS-${tag}`,
			invoiceNo: `INV-OFF5-${tag}`,
			grossAmount: "112.00",
		})

		const report = await admin.call(
			"GET",
			`/einvoice/downtime-invoices?${period}`,
			undefined,
			allBranches()
		)
		expect(report.status).toBe(200)
		const paper = (report.json.rows as any[]).find(r => r.paperRecordId === paperId)
		expect(paper).toMatchObject({
			id: `paper:${paperId}`,
			source: "paper",
			provisionalNumber: `PB-${tag}`,
			total: "112.00",
			finalNumber: null,
		})
		// The same report lists the legacy row under its own identity, never as a register record.
		const legacyInReport = (report.json.rows as any[]).find(
			r => r.id === `manual-paper:${legacyId}`
		)
		expect(legacyInReport?.paperRecordId).toBeUndefined()
	})

	it("the source-record copy answers only in All branches; a concrete branch is refused", async () => {
		const copy = await admin.call(
			"GET",
			`/einvoice/downtime-paper-invoices/${paperId}/copy`,
			undefined,
			allBranches()
		)
		expect(copy.status).toBe(200)
		expect(copy.json).toBeNull() // a PDF, not JSON

		const refused = await admin.call(
			"GET",
			`/einvoice/downtime-paper-invoices/${paperId}/copy`,
			undefined,
			branch()
		)
		expect(refused.status).toBe(403)
	})

	it("a user without the grants gets 403 on each read, audited once each, and nothing is shown", async () => {
		const user = await backend.signIn(demoAccount(REFUSED))
		const staff = (
			await db.query<{ company_id: string; branch_id: number }>(
				"SELECT company_id, branch_id FROM users WHERE id = $1",
				[refusedId]
			)
		).rows[0]!
		const headers = {
			"x-workspace-user-id": refusedId,
			"x-workspace-company-id": staff.company_id,
			"x-workspace-branch-id": String(staff.branch_id),
		}
		const before = await maxAuditId()
		const reads = [
			`/einvoice/manual-invoices?${period}`,
			`/einvoice/downtime-invoices?${period}`,
			`/einvoice/downtime-paper-invoices/${paperId}/copy`,
		]
		for (const route of reads) {
			const refused = await user.call("GET", route, undefined, headers)
			expect(refused.status).toBe(403)
			expect(JSON.stringify(refused.json ?? {})).not.toContain(`MS-${tag}`)
			expect(JSON.stringify(refused.json ?? {})).not.toContain(`PB-${tag}`)
		}
		const audits = (
			await db.query<{ user_id: string; module: string; entity_name: string; path: string }>(
				`SELECT user_id, module, entity_name, new_values->>'path' AS path
				 FROM audit_logs
				 WHERE id > $1 AND new_values->>'outcome' = 'denied' ORDER BY id`,
				[before]
			)
		).rows
		expect(audits).toEqual([
			{
				user_id: refusedId,
				module: "manual-invoices",
				entity_name: "Manual invoice history",
				path: "/api/v1/einvoice/manual-invoices",
			},
			{
				user_id: refusedId,
				module: "manual-invoices",
				entity_name: "Downtime invoice report",
				path: "/api/v1/einvoice/downtime-invoices",
			},
			{
				user_id: refusedId,
				module: "manual-invoices",
				entity_name: "Paper source record copy",
				path: `/api/v1/einvoice/downtime-paper-invoices/${paperId}/copy`,
			},
		])
	})
})
