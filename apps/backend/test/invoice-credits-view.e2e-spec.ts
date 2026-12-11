/**
 * CRD-1 (P15, M15): browse an invoice's credit memos and refunds from a native
 * client.
 *
 * The North administrator issues an invoice in branch staff's branch, posts
 * one credit memo, leaves a second pending and records a refund for the
 * posted one. Branch staff, holding only the `/accounting/sales-invoice` page
 * grant (no `/accounting/credit-memo` grant: the server checks the invoice
 * grant, which is what mobile's `credit.memo.view` now follows), read both
 * histories, each row with its status and source invoice number. The posted
 * memo's PDF comes from `invoiceCredits.creditMemoPdf`; the pending one has
 * none. Without the invoice grants, all three reads answer 403 and each
 * refusal is audited once in `audit_logs` (module `invoice-credits`, opt-in
 * `@AuditPageDenial` on the three read handlers).
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`);
 * the database is thrown away.
 */
import { randomUUID } from "node:crypto"
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const ADMIN = "admin@north.demo.quanby.example"
const STAFF = "branch-1@north.demo.quanby.example"
const INVOICE_GRANTS = ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"]

describe("Credit memo and refund histories (CRD-1, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let firstAuditId = 0
	let staffId = ""
	let staffCompany = ""
	let invoiceId = 0
	let invoiceNo = ""
	let posted: Record<string, any> = {}
	let pending: Record<string, any> = {}
	let refund: Record<string, any> = {}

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

	const denials = async () =>
		(
			await db.query<{
				company_id: string
				user_id: string
				action: string
				module: string
				new_values: Record<string, unknown>
			}>(
				`SELECT company_id, user_id, action::text AS action, module, new_values FROM audit_logs
				 WHERE module = 'invoice-credits' AND user_id = $1 AND id > $2 ORDER BY id`,
				[staffId, firstAuditId]
			)
		).rows

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		firstAuditId = Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)
		const staff = (
			await db.query<{ id: string; company_id: string; branch_id: number; is_admin: boolean }>(
				`SELECT id, company_id, branch_id, "isAdmin" AS is_admin FROM users WHERE email = $1`,
				[STAFF]
			)
		).rows[0]!
		expect(staff.is_admin).toBe(false)
		staffId = staff.id
		staffCompany = staff.company_id
		await backend.start()

		// The administrator works in the staff member's branch, as the apps do.
		const admin = await backend.signIn(demoAccount(ADMIN))
		const workspace = {
			"x-workspace-user-id": admin.user.id,
			"x-workspace-company-id": staffCompany,
			"x-workspace-branch-id": String(staff.branch_id),
		}
		const call = (method: string, route: string, body?: unknown) =>
			admin.call(method, route, body, workspace)
		const [vat] = (
			await db.query<{ id: number }>(
				`SELECT id FROM tax_configurations WHERE company_id = $1 AND code = 'VAT12'`,
				[staffCompany]
			)
		).rows
		const [customer] = (
			await db.query<{ id: number }>(
				`SELECT id FROM customers WHERE company_id = $1 AND customer_no = 'DEMO-CUSTOMER'`,
				[staffCompany]
			)
		).rows
		const created = await call("POST", "/sales-invoice-official-receipt/invoices", {
			companyId: staffCompany,
			customerId: customer!.id,
			transactionDate: new Date().toISOString().slice(0, 10),
			lineItems: [
				{ description: "CRD1E2E item", quantity: "2", unitPrice: "560.00", taxConfigId: vat!.id },
			],
		})
		expect(created.status).toBeLessThan(300)
		invoiceId = created.json.id
		invoiceNo = created.json.invoiceNo ?? created.json.receiptNo
		const lineId = created.json.lineItems[0].id

		const request = (returnAmount: number) =>
			call("POST", "/invoice-credits", {
				requestId: randomUUID(),
				salesInvoiceId: invoiceId,
				salesInvoiceLineId: lineId,
				returnReason: "CRD-1 browse check",
				itemCondition: "good",
				memoKind: "price_reduction",
				quantityReturned: 0,
				returnAmount,
			})
		const first = await request(112)
		expect(first.status).toBeLessThan(300)
		expect(
			(await call("POST", `/invoice-credits/${first.json.id}/approve`, { id: first.json.id }))
				.status
		).toBeLessThan(300)
		const postedAnswer = await call("POST", `/invoice-credits/${first.json.id}/post`, {
			id: first.json.id,
		})
		expect(postedAnswer.status).toBeLessThan(300)
		posted = postedAnswer.json
		const second = await request(56)
		expect(second.status).toBeLessThan(300)
		pending = second.json
		const refunded = await call("POST", "/invoice-credits/refunds", {
			requestId: randomUUID(),
			salesInvoiceId: invoiceId,
			refundReason: "CRD-1 browse check",
			linkedReturnRef: posted.returnNo,
			refundMethod: "cash",
			refundAmount: 112,
		})
		expect(refunded.status).toBeLessThan(300)
		refund = refunded.json
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("staff with only the invoice grant read both histories, each row with status and source invoice number", async () => {
		await setStaffRoutes(["/accounting/sales-invoice"])
		const staff = await backend.signIn(demoAccount(STAFF))

		const memos = await staff.call("GET", `/invoice-credits?salesInvoiceId=${invoiceId}`)
		expect(memos.status).toBe(200)
		const byId = new Map((memos.json as any[]).map(memo => [memo.id, memo]))
		expect(byId.get(posted.id)).toMatchObject({
			approvalStatus: "posted",
			postingStatus: "posted",
			originalReceiptNo: invoiceNo,
			returnAmount: expect.stringMatching(/^112(\.0+)?$/),
		})
		expect(byId.get(pending.id)).toMatchObject({
			approvalStatus: "pending",
			postingStatus: "unposted",
			originalReceiptNo: invoiceNo,
			adjustmentDocumentId: null,
		})

		const refunds = await staff.call("GET", `/invoice-credits/refunds?salesInvoiceId=${invoiceId}`)
		expect(refunds.status).toBe(200)
		expect((refunds.json as any[]).find(item => item.id === refund.id)).toMatchObject({
			originalReceiptNo: invoiceNo,
			linkedReturnRef: posted.returnNo,
			approvalStatus: expect.any(String),
			postingStatus: expect.any(String),
		})

		expect(await denials()).toHaveLength(0)
	})

	it("a posted memo's PDF comes from creditMemoPdf; an unposted memo has none", async () => {
		const staff = await backend.signIn(demoAccount(STAFF))
		const pdf = await staff.call("GET", `/invoice-credits/${posted.id}/pdf`)
		expect(pdf.status).toBe(200)
		expect(pdf.json.mimeType).toBe("application/pdf")
		expect(Buffer.from(pdf.json.base64, "base64").subarray(0, 5).toString("latin1")).toBe("%PDF-")

		const none = await staff.call("GET", `/invoice-credits/${pending.id}/pdf`)
		expect(none.status).toBe(404)
		expect(none.json?.base64).toBeUndefined()
	})

	it("without the invoice grants every read answers 403, and each refusal is audited once", async () => {
		await setStaffRoutes([])
		const staff = await backend.signIn(demoAccount(STAFF))
		const paths = [
			`/invoice-credits?salesInvoiceId=${invoiceId}`,
			`/invoice-credits/refunds?salesInvoiceId=${invoiceId}`,
			`/invoice-credits/${posted.id}/pdf`,
		]
		for (const path of paths) {
			const refused = await staff.call("GET", path)
			expect(refused.status).toBe(403)
			expect(JSON.stringify(refused.json ?? {})).not.toContain("returnNo")
			expect(refused.json?.base64).toBeUndefined()
		}

		const rows = await denials()
		expect(rows).toHaveLength(3)
		rows.forEach((row, index) => {
			expect(row).toMatchObject({
				company_id: staffCompany,
				user_id: staffId,
				action: "read",
				module: "invoice-credits",
			})
			expect(row.new_values).toMatchObject({
				outcome: "denied",
				status: 403,
				method: "GET",
				path: `/api/v1${paths[index]!.split("?")[0]}`,
				requiredPages: ["/accounting/sales-invoice"],
			})
		})
	})

	it("logs no errors while running", () => {
		expect(backend.logs.filter(line => /\bERROR\b/.test(line))).toEqual([])
	})
})
