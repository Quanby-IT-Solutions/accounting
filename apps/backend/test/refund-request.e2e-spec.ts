/**
 * CRD-5 (RF-3, RF-7, P08, P09, P15): request a refund linked to a posted
 * credit memo from a native client.
 *
 * The North administrator issues two invoices in branch staff's branch: a
 * cash sale (paid at issue) and a charge sale (unpaid). Each gets a posted
 * credit memo of 112.00. Branch staff, holding only the
 * `/accounting/sales-invoice` grant (the server's rule, which mobile's
 * `credit.refund.manage` now follows):
 *
 * - read the refund cap from `invoiceCredits.refundableBalance`: the lesser
 *   of the memo's remaining credit and the recorded refundable tender (CWT
 *   excluded). For the paid invoice it is the credit; for the unpaid one there
 *   is no tender, so 0.00, and the outstanding balance carries the credit;
 * - request a refund the way the app does: the `operation_record` UUID is both
 *   `requestId` and `Idempotency-Key`. The same key and body give one refund;
 *   a changed body is a 409. More than the cap, an unposted memo or a rejected
 *   memo is refused with nothing written;
 * - without the invoice grants, a forced request (and a forced cap read)
 *   answers 403 and is audited once each.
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

const cents = (value: string) => {
	const negative = value.startsWith("-")
	const [whole, fraction = ""] = value.replace("-", "").split(".")
	const out = BigInt(whole!) * 100n + BigInt((fraction + "00").slice(0, 2))
	return negative ? -out : out
}
const money = (value: bigint) => `${value / 100n}.${String(value % 100n).padStart(2, "0")}`

type Memo = { id: number; returnNo: string }

describe("Request a linked refund (CRD-5, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let firstAuditId = 0
	let staffId = ""
	let paid = 0
	let unpaid = 0
	let paidMemo: Memo
	let unpaidMemo: Memo
	let approvedOnly: Memo
	let rejected: Memo
	let adminCall: (method: string, route: string, body?: unknown) => Promise<any>
	let staffSession: Awaited<ReturnType<HarnessBackend["signIn"]>> | null = null
	const staff = async () => (staffSession ??= await backend.signIn(demoAccount(STAFF)))
	const refundable = async (invoiceId: number, memo: Memo) =>
		(await staff()).call(
			"GET",
			`/invoice-credits/refunds/refundable?salesInvoiceId=${invoiceId}&linkedReturnRef=${memo.returnNo}`
		)
	const request = async (body: Record<string, unknown>, key: string) =>
		(await staff()).call("POST", "/invoice-credits/refunds", body, { "Idempotency-Key": key })
	const refundBody = (invoiceId: number, memo: Memo, overrides: Record<string, unknown> = {}) => ({
		requestId: randomUUID(),
		salesInvoiceId: invoiceId,
		linkedReturnRef: memo.returnNo,
		refundMethod: "cash",
		refundAmount: 112,
		refundReason: "CRD-5 returned tender",
		...overrides,
	})
	const refundsFor = async (invoiceId: number) =>
		Number(
			(
				await db.query<{ count: string }>(
					`SELECT count(*) AS count FROM refund_transactions WHERE sales_invoice_id = $1`,
					[invoiceId]
				)
			).rows[0]!.count
		)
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

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		firstAuditId = Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)
		const row = (
			await db.query<{ id: string; company_id: string; branch_id: number }>(
				`SELECT id, company_id, branch_id FROM users WHERE email = $1`,
				[STAFF]
			)
		).rows[0]!
		staffId = row.id
		await backend.start()
		const admin = await backend.signIn(demoAccount(ADMIN))
		const workspace = {
			"x-workspace-user-id": admin.user.id,
			"x-workspace-company-id": row.company_id,
			"x-workspace-branch-id": String(row.branch_id),
		}
		adminCall = (method, route, body) => admin.call(method, route, body, workspace)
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
		const issue = async (extra: Record<string, unknown>) => {
			const created = await adminCall("POST", "/sales-invoice-official-receipt/invoices", {
				companyId: row.company_id,
				customerId: customer!.id,
				transactionDate: new Date().toISOString().slice(0, 10),
				lineItems: [
					{ description: "CRD5E2E item", quantity: "2", unitPrice: "560.00", taxConfigId: vat!.id },
				],
				...extra,
			})
			expect(created.status).toBeLessThan(300)
			return created.json as { id: number; lineItems: Array<{ id: number }> }
		}
		const memo = async (
			invoice: { id: number; lineItems: Array<{ id: number }> },
			returnAmount: number,
			stage: "approved" | "posted" | "rejected"
		): Promise<Memo> => {
			const created = await adminCall("POST", "/invoice-credits", {
				requestId: randomUUID(),
				salesInvoiceId: invoice.id,
				salesInvoiceLineId: invoice.lineItems[0]!.id,
				returnReason: "CRD-5 memo",
				itemCondition: "good",
				memoKind: "price_reduction",
				quantityReturned: 0,
				returnAmount,
			})
			expect(created.status).toBeLessThan(300)
			const id = created.json.id
			if (stage === "rejected") {
				await adminCall("POST", `/invoice-credits/${id}/reject`, { id, reason: "CRD-5" })
			} else {
				await adminCall("POST", `/invoice-credits/${id}/approve`, { id })
				if (stage === "posted") {
					const posted = await adminCall("POST", `/invoice-credits/${id}/post`, { id })
					expect(posted.json.approvalStatus).toBe("posted")
				}
			}
			return { id, returnNo: created.json.returnNo }
		}
		const cash = await issue({})
		const charge = await issue({ salesType: "credit" })
		paid = cash.id
		unpaid = charge.id
		paidMemo = await memo(cash, 112, "posted")
		approvedOnly = await memo(cash, 20, "approved")
		rejected = await memo(cash, 10, "rejected")
		unpaidMemo = await memo(charge, 112, "posted")
		await setStaffRoutes(["/accounting/sales-invoice"])
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("the cap comes from the server: paid invoice, credit-capped; unpaid invoice, no tender and the outstanding balance carries the credit", async () => {
		const paidInvoice = (
			await (await staff()).call("GET", `/sales-invoice-official-receipt/invoices/${paid}`)
		).json
		// Expected from the fixture: recorded tender less the charge left after
		// the posted credit (no withholding), capped by the memo's 112.00.
		const tender = cents(paidInvoice.amountPaid) - (cents(paidInvoice.netAmount) - 11200n)
		const paidCap = await refundable(paid, paidMemo)
		expect(paidCap.status).toBe(200)
		expect(paidCap.json).toEqual({
			salesInvoiceId: paid,
			linkedReturnRef: paidMemo.returnNo,
			creditRemaining: "112.00",
			refundableTender: money(tender > 0n ? tender : 0n),
			maximum: money(tender < 11200n ? (tender > 0n ? tender : 0n) : 11200n),
		})
		expect(cents(paidInvoice.balanceDue)).toBe(0n)

		const unpaidInvoice = (
			await (await staff()).call("GET", `/sales-invoice-official-receipt/invoices/${unpaid}`)
		).json
		const unpaidCap = await refundable(unpaid, unpaidMemo)
		expect(unpaidCap.status).toBe(200)
		expect(unpaidCap.json).toMatchObject({
			creditRemaining: "112.00",
			refundableTender: "0.00",
			maximum: "0.00",
		})
		expect(cents(unpaidInvoice.amountPaid)).toBe(0n)
		expect(cents(unpaidInvoice.balanceDue)).toBe(cents(unpaidInvoice.netAmount) - 11200n)
		// No tender: a refund is refused, nothing written.
		const key = randomUUID()
		const refused = await request(
			refundBody(unpaid, unpaidMemo, { requestId: key, refundAmount: 1 }),
			key
		)
		expect(refused.status).toBe(400)
		expect(await refundsFor(unpaid)).toBe(0)
	})

	it("an unposted or rejected memo has no refund: the cap read and a forced request are refused", async () => {
		for (const memo of [approvedOnly, rejected]) {
			expect((await refundable(paid, memo)).status).toBe(400)
			const key = randomUUID()
			expect(
				(await request(refundBody(paid, memo, { requestId: key, refundAmount: 1 }), key)).status
			).toBe(400)
		}
		expect(await refundsFor(paid)).toBe(0)
	})

	it("over the cap is refused; the same key and body give one refund; a changed body is a 409", async () => {
		const max = cents((await refundable(paid, paidMemo)).json.maximum)
		const overKey = randomUUID()
		const over = await request(
			refundBody(paid, paidMemo, { requestId: overKey, refundAmount: Number(money(max + 1n)) }),
			overKey
		)
		expect(over.status).toBe(400)
		expect(await refundsFor(paid)).toBe(0)

		const key = randomUUID()
		const body = refundBody(paid, paidMemo, { requestId: key, refundAmount: Number(money(max)) })
		const first = await request(body, key)
		expect(first.status).toBe(200)
		expect(first.json).toMatchObject({
			linkedReturnRef: paidMemo.returnNo,
			refundAmount: money(max),
			refundMethod: "cash",
			// Recorded, not posted (CRD-6 posts it); the server may mark a linked
			// refund approved at request time.
			postingStatus: "unposted",
		})
		const replay = await request(body, key)
		expect(replay.status).toBe(200)
		expect(replay.json.id).toBe(first.json.id)
		expect((await request({ ...body, refundReason: "changed" }, key)).status).toBe(409)
		expect(await refundsFor(paid)).toBe(1)
		// One refund per memo: the cap read now refuses it.
		expect((await refundable(paid, paidMemo)).status).toBe(400)
	})

	it("without the invoice grants, a forced request and a forced cap read answer 403 and are audited once each", async () => {
		await setStaffRoutes([])
		try {
			const key = randomUUID()
			const denied = await request(
				refundBody(unpaid, unpaidMemo, { requestId: key, refundAmount: 1 }),
				key
			)
			expect(denied.status).toBe(403)
			expect((await refundable(unpaid, unpaidMemo)).status).toBe(403)
			expect(await refundsFor(unpaid)).toBe(0)
			const rows = (
				await db.query<{ entity_name: string; new_values: Record<string, unknown> }>(
					`SELECT entity_name, new_values FROM audit_logs
					 WHERE user_id = $1 AND id > $2 AND module = 'invoice-credits'
					 AND new_values->>'outcome' = 'denied'
					 AND new_values->>'path' IN ('/api/v1/invoice-credits/refunds', '/api/v1/invoice-credits/refunds/refundable')
					 ORDER BY id`,
					[staffId, firstAuditId]
				)
			).rows
			expect(rows.map(row => [row.new_values.method, row.new_values.path])).toEqual([
				["POST", "/api/v1/invoice-credits/refunds"],
				["GET", "/api/v1/invoice-credits/refunds/refundable"],
			])
			for (const row of rows)
				expect(row.new_values).toMatchObject({
					status: 403,
					requiredPages: ["/accounting/sales-invoice"],
				})
		} finally {
			await setStaffRoutes(["/accounting/sales-invoice"])
		}
	})
})
