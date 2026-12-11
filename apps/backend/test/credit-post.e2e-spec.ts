/**
 * CRD-4 (RF-3, RF-4, RF-7, P10, P13, P15): post an approved credit memo from a
 * native client and open its PDF.
 *
 * The North administrator issues an invoice in branch staff's branch and
 * leaves approved credit memos on its line. Branch staff, holding only the
 * `/accounting/sales-invoice` page grant (the server's rule, which mobile's
 * `credit.memo.post` now follows), post one the way the app does: the
 * `operation_record` UUID is the `Idempotency-Key`.
 *
 * - The post answers `posted` with its credit memo document number, and the
 *   memo's PDF comes from `invoiceCredits.creditMemoPdf`.
 * - A repeated post (same key, then a new key, as the app's Try again after
 *   a refresh) answers the same posted memo and creates no second journal
 *   entry or adjustment document.
 * - The original invoice's saved facts (number, date, lines, amounts, VAT)
 *   are unchanged (P10); only its balance and status follow the credit.
 * - Without the invoice grants, a forced post answers 403, posts nothing and
 *   is audited once (`invoice-credits`).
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

describe("Post a credit memo and open its PDF (CRD-4, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let firstAuditId = 0
	let staffId = ""
	let invoiceId = 0
	let factsBefore: Record<string, unknown> = {}
	let linesBefore: unknown[] = []
	let toPost = 0
	let toDeny = 0
	let firstAnswer: Record<string, any> = {}
	const postKey = randomUUID()
	// One session for the whole spec: repeated sign-ins hit the auth rate
	// limit. FreshActorGuard reads the page grants on every request.
	let staffSession: Awaited<ReturnType<HarnessBackend["signIn"]>> | null = null
	const staff = async () => (staffSession ??= await backend.signIn(demoAccount(STAFF)))
	const post = async (id: number, key: string) =>
		(await staff()).call("POST", `/invoice-credits/${id}/post`, { id }, { "Idempotency-Key": key })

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
	const count = async (sql: string, id: number) =>
		Number((await db.query<{ count: string }>(sql, [String(id)])).rows[0]!.count)
	const journals = (id: number) =>
		count(
			`SELECT count(*) AS count FROM gl_journal_entries
			 WHERE source_module = 'sales-returns' AND source_document_id = $1`,
			id
		)
	const documents = (id: number) =>
		count(
			`SELECT count(*) AS count FROM adjustment_documents
			 WHERE source_module = 'sales-returns' AND source_record_id::text = $1`,
			id
		)
	const savedLines = async () =>
		(
			await db.query(
				`SELECT id, line_no, description, quantity, unit_price, vat_inclusive, gross_amount,
				        discount_amount, tax_type, output_vat_amount, net_amount, updated_at
				 FROM sales_invoice_line WHERE sales_invoice_id = $1 ORDER BY id`,
				[invoiceId]
			)
		).rows
	const facts = (invoice: Record<string, unknown>) =>
		Object.fromEntries(FACTS.map(key => [key, invoice[key]]))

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
		const call = (method: string, route: string, body?: unknown) =>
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
		const created = await call("POST", "/sales-invoice-official-receipt/invoices", {
			companyId: row.company_id,
			customerId: customer!.id,
			transactionDate: new Date().toISOString().slice(0, 10),
			lineItems: [
				{ description: "CRD4E2E item", quantity: "2", unitPrice: "560.00", taxConfigId: vat!.id },
			],
		})
		expect(created.status).toBeLessThan(300)
		invoiceId = created.json.id
		const lineId = created.json.lineItems[0].id
		const approved = async (returnAmount: number) => {
			const memo = await call("POST", "/invoice-credits", {
				requestId: randomUUID(),
				salesInvoiceId: invoiceId,
				salesInvoiceLineId: lineId,
				returnReason: "CRD-4 memo",
				itemCondition: "good",
				memoKind: "price_reduction",
				quantityReturned: 0,
				returnAmount,
			})
			expect(memo.status).toBeLessThan(300)
			const decided = await call("POST", `/invoice-credits/${memo.json.id}/approve`, {
				id: memo.json.id,
			})
			expect(decided.json.approvalStatus).toBe("approved")
			return memo.json.id as number
		}
		toPost = await approved(112)
		toDeny = await approved(56)
		factsBefore = facts(
			(await call("GET", `/sales-invoice-official-receipt/invoices/${invoiceId}`)).json
		)
		linesBefore = await savedLines()
		await setStaffRoutes(["/accounting/sales-invoice"])
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("an approved memo posts as posted with its number, and its PDF opens", async () => {
		const answer = await post(toPost, postKey)
		expect(answer.status).toBe(200)
		expect(answer.json).toMatchObject({
			id: toPost,
			approvalStatus: "posted",
			postingStatus: "posted",
			adjustmentDocumentId: expect.any(Number),
			adjustmentDocumentNo: expect.stringMatching(/\S/),
		})
		firstAnswer = answer.json
		const pdf = await (await staff()).call("GET", `/invoice-credits/${toPost}/pdf`)
		expect(pdf.status).toBe(200)
		expect(pdf.json.mimeType).toBe("application/pdf")
		expect(Buffer.from(pdf.json.base64, "base64").subarray(0, 5).toString("latin1")).toBe("%PDF-")
	})

	it("a repeated post (same key, then a new key) answers the same memo with no second journal or document", async () => {
		expect(await journals(toPost)).toBe(1)
		expect(await documents(toPost)).toBe(1)
		const replay = await post(toPost, postKey)
		expect(replay.status).toBe(200)
		expect(replay.json).toEqual(firstAnswer)
		const again = await post(toPost, randomUUID())
		expect(again.status).toBe(200)
		expect(again.json).toMatchObject({
			approvalStatus: "posted",
			adjustmentDocumentNo: firstAnswer.adjustmentDocumentNo,
		})
		expect(await journals(toPost)).toBe(1)
		expect(await documents(toPost)).toBe(1)
	})

	it("the original invoice's saved facts are unchanged (P10)", async () => {
		const after = await (
			await staff()
		).call("GET", `/sales-invoice-official-receipt/invoices/${invoiceId}`)
		expect(after.status).toBe(200)
		expect(facts(after.json)).toEqual(factsBefore)
		expect(await savedLines()).toEqual(linesBefore)
	})

	it("without the invoice grants, a forced post answers 403, posts nothing and is audited once", async () => {
		await setStaffRoutes([])
		try {
			const denied = await post(toDeny, randomUUID())
			expect(denied.status).toBe(403)
			expect(await journals(toDeny)).toBe(0)
			expect(await documents(toDeny)).toBe(0)
			const rows = (
				await db.query<{
					module: string
					entity_name: string
					new_values: Record<string, unknown>
				}>(
					`SELECT module, entity_name, new_values FROM audit_logs
					 WHERE user_id = $1 AND id > $2 AND new_values->>'outcome' = 'denied'
					 AND new_values->>'path' = $3 ORDER BY id`,
					[staffId, firstAuditId, `/api/v1/invoice-credits/${toDeny}/post`]
				)
			).rows
			expect(rows).toHaveLength(1)
			expect(rows[0]).toMatchObject({
				module: "invoice-credits",
				entity_name: "Credit memo",
				new_values: expect.objectContaining({
					status: 403,
					method: "POST",
					requiredPages: ["/accounting/sales-invoice"],
				}),
			})
		} finally {
			await setStaffRoutes(["/accounting/sales-invoice"])
		}
	})
})
