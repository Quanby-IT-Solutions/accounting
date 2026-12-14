/**
 * CRD-6 (RF-3, RF-7, P08, P09, P10, P15): approve, reject and post a refund
 * linked to a posted credit memo from a native client.
 *
 * The North administrator issues cash sales (paid at issue) in branch staff's
 * branch. Each one gets a posted credit memo of 6000.00 and a linked refund of
 * 6000.00. That is above the server's approval threshold, so the refund
 * starts `pending`. Branch staff hold only the `/accounting/sales-invoice`
 * grant (the server's rule, followed by mobile's `credit.refund.manage`), and
 * send each write the way the app does, with an `Idempotency-Key`:
 *
 * - approve, then post. The refund ends `posted`, with one reversal journal
 *   that settles the customer credit against cash. It touches no revenue or
 *   VAT account. The invoice's sales and VAT facts and lines are unchanged,
 *   and no second sales-return journal is written (AC1);
 * - approve and reject replay safely: the same key and body give the same
 *   answer, and a changed body is a 409;
 * - reject with a reason: `rejected`, with the reason kept and the memo freed
 *   (AC2);
 * - a repeated post after a lost answer, with the same key and then a new key
 *   after a refresh, answers the same posted refund. There is no second refund,
 *   journal or document (AC3);
 * - without the invoice grants, forced approve, reject and post each answer
 *   403 and are audited once (AC4).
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
const FACTS = [
	"id",
	"invoiceNo",
	"receiptNo",
	"transactionDate",
	"grossAmount",
	"discountAmount",
	"outputVatAmount",
	"netAmount",
	"withholdingTax",
	"totalAmountDue",
	"lineItems",
] as const

type Fixture = { invoiceId: number; memoId: number; refundId: number }

describe("Approve, reject and post a linked refund (CRD-6, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let firstAuditId = 0
	let staffId = ""
	let toPost: Fixture
	let toReject: Fixture
	let toDeny: Fixture
	let staffSession: Awaited<ReturnType<HarnessBackend["signIn"]>> | null = null
	const staff = async () => (staffSession ??= await backend.signIn(demoAccount(STAFF)))
	const write = async (action: string, id: number, body: Record<string, unknown>, key: string) =>
		(await staff()).call("POST", `/invoice-credits/refunds/${id}/${action}`, body, {
			"Idempotency-Key": key,
		})
	const count = async (sql: string, id: number) =>
		Number((await db.query<{ count: string }>(sql, [String(id)])).rows[0]!.count)
	const refunds = (invoiceId: number) =>
		count(
			`SELECT count(*) AS count FROM refund_transactions WHERE sales_invoice_id::text = $1`,
			invoiceId
		)
	const refundJournals = (refundId: number) =>
		count(
			`SELECT count(*) AS count FROM gl_journal_entries
			 WHERE source_module = 'refund-transactions' AND source_document_id = $1`,
			refundId
		)
	const refundDocuments = (refundId: number) =>
		count(
			`SELECT count(*) AS count FROM adjustment_documents
			 WHERE source_module = 'refund-transactions' AND source_record_id::text = $1`,
			refundId
		)
	const returnJournals = (memoId: number) =>
		count(
			`SELECT count(*) AS count FROM gl_journal_entries
			 WHERE source_module = 'sales-returns' AND source_document_id = $1`,
			memoId
		)
	const invoiceFacts = async (invoiceId: number) => {
		const invoice = (
			await (await staff()).call("GET", `/sales-invoice-official-receipt/invoices/${invoiceId}`)
		).json
		return Object.fromEntries(FACTS.map(key => [key, invoice[key]]))
	}
	const savedLines = async (invoiceId: number) =>
		(
			await db.query(
				`SELECT id, quantity, unit_price, gross_amount, discount_amount, output_vat_amount,
				        net_amount, updated_at
				 FROM sales_invoice_line WHERE sales_invoice_id = $1 ORDER BY id`,
				[invoiceId]
			)
		).rows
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
		const adminCall = (method: string, route: string, body?: unknown) =>
			admin.call(method, route, body, workspace)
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
		const fixture = async (): Promise<Fixture> => {
			const invoice = await adminCall("POST", "/sales-invoice-official-receipt/invoices", {
				companyId: row.company_id,
				customerId: customer!.id,
				transactionDate: new Date().toISOString().slice(0, 10),
				lineItems: [
					{
						description: "CRD6E2E item",
						quantity: "10",
						unitPrice: "1120.00",
						taxConfigId: vat!.id,
					},
				],
			})
			expect(invoice.status).toBeLessThan(300)
			const memo = await adminCall("POST", "/invoice-credits", {
				requestId: randomUUID(),
				salesInvoiceId: invoice.json.id,
				salesInvoiceLineId: invoice.json.lineItems[0].id,
				returnReason: "CRD-6 memo",
				itemCondition: "good",
				memoKind: "price_reduction",
				quantityReturned: 0,
				returnAmount: 6000,
			})
			expect(memo.status).toBeLessThan(300)
			const memoId = memo.json.id
			await adminCall("POST", `/invoice-credits/${memoId}/approve`, { id: memoId })
			const posted = await adminCall("POST", `/invoice-credits/${memoId}/post`, { id: memoId })
			expect(posted.json.approvalStatus).toBe("posted")
			const refund = await adminCall("POST", "/invoice-credits/refunds", {
				requestId: randomUUID(),
				salesInvoiceId: invoice.json.id,
				linkedReturnRef: memo.json.returnNo,
				refundMethod: "cash",
				refundAmount: 6000,
				refundReason: "CRD-6 returned tender",
			})
			expect(refund.status).toBe(200)
			// Above the approval threshold, so it waits for a decision.
			expect(refund.json.approvalStatus).toBe("pending")
			return { invoiceId: invoice.json.id, memoId, refundId: refund.json.id }
		}
		toPost = await fixture()
		toReject = await fixture()
		toDeny = await fixture()
		await setStaffRoutes(["/accounting/sales-invoice"])
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("approve then post: posted, one reversal settling customer credit against cash, and no second sales or VAT reduction", async () => {
		const { invoiceId, memoId, refundId } = toPost
		const factsBefore = await invoiceFacts(invoiceId)
		const linesBefore = await savedLines(invoiceId)
		const returnJournalsBefore = await returnJournals(memoId)

		const approveKey = randomUUID()
		const approveBody = { id: refundId, notes: "CRD-6 approved" }
		const approved = await write("approve", refundId, approveBody, approveKey)
		expect(approved.status).toBe(200)
		expect(approved.json).toMatchObject({ approvalStatus: "approved", postingStatus: "unposted" })
		// Replay-safe: the same key and body give the same answer; a changed body is a 409.
		const replay = await write("approve", refundId, approveBody, approveKey)
		expect(replay.status).toBe(200)
		expect(replay.json).toMatchObject({ id: refundId, approvalStatus: "approved" })
		expect(
			(await write("approve", refundId, { ...approveBody, notes: "changed" }, approveKey)).status
		).toBe(409)

		const posted = await write("post", refundId, { id: refundId }, randomUUID())
		expect(posted.status).toBe(200)
		expect(posted.json).toMatchObject({
			id: refundId,
			approvalStatus: "posted",
			postingStatus: "posted",
			refundAmount: "6000.00",
		})
		expect(await refunds(invoiceId)).toBe(1)
		expect(await refundJournals(refundId)).toBe(1)
		expect(await refundDocuments(refundId)).toBe(1)
		const accounts = (
			await db.query<{ account_code: string; debit: string; credit: string }>(
				`SELECT a.account_code, l.debit_amount AS debit, l.credit_amount AS credit
				 FROM gl_journal_entry_lines l
				 JOIN gl_journal_entries e ON e.id = l.entry_id
				 JOIN finance_chart_accounts a ON a.id = l.account_id
				 WHERE e.source_module = 'refund-transactions' AND e.source_document_id = $1
				 ORDER BY l.line_no`,
				[String(refundId)]
			)
		).rows
		expect(accounts).toEqual([
			{ account_code: "1100", debit: "6000.00", credit: "0.00" },
			{ account_code: "1010", debit: "0.00", credit: "6000.00" },
		])
		// P10: sales and VAT facts and lines are not reduced again.
		expect(await invoiceFacts(invoiceId)).toEqual(factsBefore)
		expect(await savedLines(invoiceId)).toEqual(linesBefore)
		expect(await returnJournals(memoId)).toBe(returnJournalsBefore)
	})

	it("a repeated post after a lost answer (same key, then a new key after refresh) answers the same refund with no second record", async () => {
		const { invoiceId, refundId } = toPost
		const key = randomUUID()
		const first = await write("post", refundId, { id: refundId }, key)
		expect(first.status).toBe(200)
		expect(first.json).toMatchObject({ id: refundId, approvalStatus: "posted" })
		const sameKey = await write("post", refundId, { id: refundId }, key)
		expect(sameKey.json).toEqual(first.json)
		const list = await (
			await staff()
		).call("GET", `/invoice-credits/refunds?salesInvoiceId=${invoiceId}`)
		expect(list.json.find((r: { id: number }) => r.id === refundId).approvalStatus).toBe("posted")
		const newKey = await write("post", refundId, { id: refundId }, randomUUID())
		expect(newKey.status).toBe(200)
		expect(newKey.json).toMatchObject({ id: refundId, approvalStatus: "posted" })
		expect(await refunds(invoiceId)).toBe(1)
		expect(await refundJournals(refundId)).toBe(1)
		expect(await refundDocuments(refundId)).toBe(1)
	})

	it("reject with a reason: rejected, the reason kept, the memo freed; replay-safe; a rejected refund cannot be approved or posted", async () => {
		const { invoiceId, memoId, refundId } = toReject
		const key = randomUUID()
		const body = { id: refundId, reason: "CRD-6 wrong tender" }
		const rejected = await write("reject", refundId, body, key)
		expect(rejected.status).toBe(200)
		expect(rejected.json).toMatchObject({ approvalStatus: "rejected", postingStatus: "unposted" })
		expect(JSON.stringify(rejected.json)).toContain("CRD-6 wrong tender")
		const replay = await write("reject", refundId, body, key)
		expect(replay.status).toBe(200)
		expect(replay.json).toMatchObject({ id: refundId, approvalStatus: "rejected" })
		expect((await write("reject", refundId, { ...body, reason: "changed" }, key)).status).toBe(409)
		const memo = (
			await db.query<{ linked_refund_id: number | null }>(
				`SELECT linked_refund_id FROM sales_returns WHERE id = $1`,
				[memoId]
			)
		).rows[0]!
		expect(memo.linked_refund_id).toBeNull()
		expect((await write("approve", refundId, { id: refundId }, randomUUID())).status).toBe(400)
		expect((await write("post", refundId, { id: refundId }, randomUUID())).status).toBe(400)
		expect(await refundJournals(refundId)).toBe(0)
		expect(await refunds(invoiceId)).toBe(1)
	})

	it("without the invoice grants, forced approve, reject and post answer 403 and are audited once each", async () => {
		const { refundId } = toDeny
		await setStaffRoutes([])
		try {
			for (const action of ["approve", "reject", "post"])
				expect(
					(await write(action, refundId, { id: refundId, reason: "forced" }, randomUUID())).status
				).toBe(403)
			const state = (
				await db.query<{ approved_by_id: string | null; reason: string; refunded_at: Date }>(
					`SELECT approved_by_id, reason, refunded_at FROM refund_transactions WHERE id = $1`,
					[refundId]
				)
			).rows[0]!
			expect(state.approved_by_id).toBeNull()
			expect(state.reason).not.toContain("REJECTED")
			expect(await refundJournals(refundId)).toBe(0)
			const rows = (
				await db.query<{ new_values: Record<string, unknown> }>(
					`SELECT new_values FROM audit_logs
					 WHERE user_id = $1 AND id > $2 AND module = 'invoice-credits'
					 AND new_values->>'outcome' = 'denied'
					 AND new_values->>'path' LIKE $3
					 ORDER BY id`,
					[staffId, firstAuditId, `/api/v1/invoice-credits/refunds/${refundId}/%`]
				)
			).rows
			expect(rows.map(row => row.new_values.path)).toEqual(
				["approve", "reject", "post"].map(
					action => `/api/v1/invoice-credits/refunds/${refundId}/${action}`
				)
			)
			for (const row of rows)
				expect(row.new_values).toMatchObject({
					method: "POST",
					status: 403,
					requiredPages: ["/accounting/sales-invoice"],
				})
		} finally {
			await setStaffRoutes(["/accounting/sales-invoice"])
		}
	})
})
