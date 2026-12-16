/**
 * Create and post a credit memo in one step from the web window, with no
 * separate approval (owner, 2026-12-17).
 *
 * - `GET /invoice-credits/source` answers what the memo will print.
 * - `POST /invoice-credits/issue` answers a posted memo with its number, one
 *   journal entry and one document; the same request ID answers the same memo.
 * - A refused amount leaves no memo behind.
 * - Without the invoice grants both answer 403 and each is audited.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`);
 * the database is thrown away.
 */
import { randomUUID } from "node:crypto"
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const STAFF = "branch-1@north.demo.quanby.example"
const INVOICE_GRANTS = ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"]

describe("Create and post a credit memo in one step (e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let staffId = ""
	let invoiceId = 0
	let lineId = 0
	let firstAuditId = 0
	let staffSession: Awaited<ReturnType<HarnessBackend["signIn"]>> | null = null
	const staff = async () => (staffSession ??= await backend.signIn(demoAccount(STAFF)))
	const setStaffRoutes = async (routes: string[]) => {
		await db.query(
			`DELETE FROM user_page_access WHERE user_id = $1 AND route_path = ANY($2::text[])`,
			[staffId, [...INVOICE_GRANTS, "/accounting/credit-memo"]]
		)
		for (const route of routes)
			await db.query(`INSERT INTO user_page_access (user_id, route_path) VALUES ($1, $2)`, [
				staffId,
				route,
			])
	}
	const body = (requestId: string, returnAmount: number) => ({
		requestId,
		salesInvoiceId: invoiceId,
		salesInvoiceLineId: lineId,
		returnReason: "Agreed price correction",
		itemCondition: "good",
		memoKind: "price_reduction",
		quantityReturned: 0,
		returnAmount,
	})
	const issue = async (requestId: string, returnAmount: number) =>
		(await staff()).call("POST", "/invoice-credits/issue", body(requestId, returnAmount))
	const source = async () =>
		(await staff()).call("GET", `/invoice-credits/source?salesInvoiceId=${invoiceId}`)
	const count = async (sql: string, id: number) =>
		Number((await db.query<{ count: string }>(sql, [String(id)])).rows[0]!.count)
	const memos = () =>
		count(
			`SELECT count(*) AS count FROM sales_returns WHERE sales_invoice_id::text = $1`,
			invoiceId
		)

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		firstAuditId = Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)
		const row = (
			await db.query<{ id: string; company_id: string }>(
				`SELECT id, company_id FROM users WHERE email = $1`,
				[STAFF]
			)
		).rows[0]!
		staffId = row.id
		await backend.start()
		await setStaffRoutes(["/accounting/sales-invoice"])
		const [vat] = (
			await db.query<{ id: number }>(
				`SELECT id FROM tax_configurations WHERE company_id = $1 AND code = 'VAT12'`,
				[row.company_id]
			)
		).rows
		const [customer] = (
			await db.query<{ id: number }>(
				`SELECT id FROM customers WHERE company_id = $1 AND customer_no = 'DEMO-CUSTOMER'`,
				[row.company_id]
			)
		).rows
		const created = await (
			await staff()
		).call("POST", "/sales-invoice-official-receipt/invoices", {
			companyId: row.company_id,
			customerId: customer!.id,
			transactionDate: new Date().toISOString().slice(0, 10),
			lineItems: [
				{ description: "One-step item", quantity: "2", unitPrice: "560.00", taxConfigId: vat!.id },
			],
		})
		expect(created.status).toBeLessThan(300)
		invoiceId = created.json.id
		lineId = created.json.lineItems[0].id
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("answers the printed facts before a memo exists", async () => {
		const answer = await source()
		expect(answer.status).toBe(200)
		expect(answer.json).toMatchObject({
			salesInvoiceId: invoiceId,
			originalDocumentNo: expect.stringMatching(/\S/),
			netAfterCredits: "1120.00",
			seller: { registeredName: expect.stringMatching(/\S/) },
			customer: { name: expect.stringMatching(/\S/) },
		})
	})

	it("creates and posts once, however often the same request is sent", async () => {
		const requestId = randomUUID()
		const first = await issue(requestId, 112)
		expect(first.status).toBe(200)
		expect(first.json).toMatchObject({
			approvalStatus: "posted",
			postingStatus: "posted",
			returnAmount: "112.00",
			outputVatAmount: "12.00",
			adjustmentDocumentNo: expect.stringMatching(/\S/),
		})
		const again = await issue(requestId, 112)
		expect(again.json).toMatchObject({
			id: first.json.id,
			adjustmentDocumentNo: first.json.adjustmentDocumentNo,
		})
		expect(await memos()).toBe(1)
		expect(
			await count(
				`SELECT count(*) AS count FROM gl_journal_entries
				 WHERE source_module = 'sales-returns' AND source_document_id = $1`,
				first.json.id
			)
		).toBe(1)
		expect(
			await count(
				`SELECT count(*) AS count FROM adjustment_documents
				 WHERE source_module = 'sales-returns' AND source_record_id::text = $1`,
				first.json.id
			)
		).toBe(1)
		expect((await source()).json.netAfterCredits).toBe("1008.00")
	})

	it("shows the credited amount in the invoice list and leaves the invoice total alone", async () => {
		const invoices = "/sales-invoice-official-receipt/invoices"
		for (const path of [`${invoices}?limit=100`, invoices]) {
			const list = await (await staff()).call("GET", path)
			expect(list.status).toBe(200)
			const rows = list.json as { id: number; netAmount: string; creditedAmount?: string }[]
			expect(rows.find(row => row.id === invoiceId)).toMatchObject({
				netAmount: "1120.00",
				creditedAmount: "112.00",
			})
			expect(rows.filter(row => row.id !== invoiceId && row.creditedAmount)).toEqual([])
		}
	})

	it("leaves no memo behind when the amount is refused", async () => {
		const before = await memos()
		const refused = await issue(randomUUID(), 5000)
		expect(refused.status).toBe(400)
		expect(await memos()).toBe(before)
	})

	it("answers 403 without the invoice grants, creates nothing and is audited", async () => {
		const before = await memos()
		await setStaffRoutes([])
		try {
			expect((await issue(randomUUID(), 56)).status).toBe(403)
			expect((await source()).status).toBe(403)
			expect(await memos()).toBe(before)
			const denied = await db.query<{ path: string }>(
				`SELECT new_values->>'path' AS path FROM audit_logs
				 WHERE user_id = $1 AND id > $2 AND module = 'invoice-credits'
				 AND new_values->>'outcome' = 'denied' ORDER BY id`,
				[staffId, firstAuditId]
			)
			expect(denied.rows.map(row => row.path.split("?")[0])).toEqual([
				"/api/v1/invoice-credits/issue",
				"/api/v1/invoice-credits/source",
			])
		} finally {
			await setStaffRoutes(["/accounting/sales-invoice"])
		}
	})
})
