/**
 * DLV-2 (P08, P09, P14, P15): email an invoice to the buyer from a native
 * client, and read its delivery history.
 *
 * The North administrator issues an invoice and sends it once through
 * `einvoiceFunctional.sendToBuyer` (`POST /einvoice/send`), the way the app
 * does: with the `operation_record` UUID as `Idempotency-Key`. The harness has
 * no SMTP server, so the attempt fails. The server records it anyway, and
 * answers a 4xx whose wording never says the email was sent or delivered.
 *
 * - `buyerDeliveryHistory` (`GET /einvoice/buyer-delivery-history/{id}`)
 *   shows exactly one new attempt: a `pending` event, then the outcome with
 *   the same `attemptId` (AC1). Its status is one of `pending`, `sent`,
 *   `failed` or `unknown`; there is no "delivered" status (AC2).
 * - One send call adds exactly one attempt (AC1, AC3).
 * - A draft cannot be emailed, and adds no attempt.
 * - Branch staff without the invoice grants (no `invoice.delivery.send`) who
 *   force a send, or read the history, get 403, audited once each. No attempt
 *   is added (AC4).
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`);
 * the database is thrown away.
 */
import { randomUUID } from "node:crypto"
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const ADMIN = "admin@north.demo.quanby.example"
const STAFF = "branch-1@north.demo.quanby.example"

type DeliveryEvent = {
	id: number
	status: string
	occurredAt: string
	attemptId: number | null
	channel: string
	recipient: string | null
	messageId: string | null
	errorCategory: string | null
}

describe("Email an invoice and show delivery history (DLV-2, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let firstAuditId = 0
	let company = ""
	let invoiceId = 0
	let draftId = 0
	let admin: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let workspace: Record<string, string> = {}
	const events = async (id: number) =>
		Number(
			(
				await db.query<{ n: string }>(
					"SELECT count(*) AS n FROM invoice_delivery_events WHERE sales_invoice_id = $1",
					[id]
				)
			).rows[0]!.n
		)
	const history = async (id: number) =>
		(await admin.call("GET", `/einvoice/buyer-delivery-history/${id}`, undefined, workspace))
			.json as DeliveryEvent[]

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		firstAuditId = Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)
		await backend.start()
		admin = await backend.signIn(demoAccount(ADMIN))
		company = admin.user.companyId
		const branches = await admin.call("GET", "/branch-workspaces")
		const head = branches.json.branches.find((branch: any) => branch.isHeadOffice)
		workspace = {
			"x-workspace-user-id": admin.user.id,
			"x-workspace-company-id": company,
			"x-workspace-branch-id": String(head.id),
		}
		const [vat] = (
			await db.query<{ id: number }>(
				`SELECT id FROM tax_configurations WHERE company_id = $1 AND code = 'VAT12'`,
				[company]
			)
		).rows
		const [customer] = (
			await db.query<{ id: number }>(
				`SELECT id FROM customers WHERE company_id = $1 AND customer_no = 'DEMO-CUSTOMER'`,
				[company]
			)
		).rows
		const created = await admin.call(
			"POST",
			"/sales-invoice-official-receipt/invoices",
			{
				companyId: company,
				customerId: customer!.id,
				buyerEmail: "buyer@example.test",
				transactionDate: new Date().toISOString().slice(0, 10),
				lineItems: [
					{ description: "DLV2E2E item", quantity: "1", unitPrice: "560.00", taxConfigId: vat!.id },
				],
			},
			workspace
		)
		expect(created.status).toBeLessThan(300)
		invoiceId = created.json.id
		const suffix = Date.now().toString(36)
		draftId = (
			await db.query<{ id: number }>(
				`INSERT INTO sales_invoice (company_id, branch_id, receipt_no, transaction_no, status, transaction_date)
				 VALUES ($1, $2, $3, $4, 'draft', now()) RETURNING id`,
				[company, head.id, `R-DLV2D-${suffix}`, `T-DLV2D-${suffix}`]
			)
		).rows[0]!.id
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("one send records exactly one attempt; the history shows it pending then with its outcome, never 'delivered'", async () => {
		expect(await history(invoiceId)).toEqual([])
		const key = randomUUID()
		const sent = await admin.call(
			"POST",
			"/einvoice/send",
			{ id: invoiceId },
			{
				...workspace,
				"Idempotency-Key": key,
			}
		)
		// No SMTP in the harness: the attempt fails and the server says so.
		expect(sent.status).toBeGreaterThanOrEqual(400)
		expect(sent.status).toBeLessThan(500)
		expect(JSON.stringify(sent.json ?? {})).not.toMatch(/delivered/i)

		const attempts = await history(invoiceId)
		expect(attempts.map(event => event.status)).toEqual(["failed", "pending"])
		const attemptIds = new Set(attempts.map(event => event.attemptId))
		expect(attemptIds.size).toBe(1)
		expect([...attemptIds][0]).toEqual(expect.any(Number))
		for (const event of attempts) {
			expect(["pending", "sent", "failed", "unknown"]).toContain(event.status)
			expect(event.channel).toBe("smtp")
			expect(Number.isNaN(Date.parse(event.occurredAt))).toBe(false)
		}
		expect(attempts[0]!.errorCategory).toEqual(expect.any(String))
		expect(JSON.stringify(attempts)).not.toMatch(/delivered|buyer-invoice\//i)
		expect(await events(invoiceId)).toBe(2)
	})

	it("a draft cannot be emailed and adds no attempt", async () => {
		const refused = await admin.call(
			"POST",
			"/einvoice/send",
			{ id: draftId },
			{
				...workspace,
				"Idempotency-Key": randomUUID(),
			}
		)
		expect(refused.status).toBeGreaterThanOrEqual(400)
		expect(refused.status).toBeLessThan(500)
		expect(await events(draftId)).toBe(0)
	})

	it("without the invoice grants a forced send and a history read answer 403, audited once each, with no attempt", async () => {
		const staff = (
			await db.query<{ id: string; company_id: string }>(
				`SELECT id, company_id FROM users WHERE email = $1`,
				[STAFF]
			)
		).rows[0]!
		await db.query(
			`DELETE FROM user_page_access WHERE user_id = $1 AND route_path = ANY($2::text[])`,
			[staff.id, ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"]]
		)
		const before = await events(invoiceId)
		const client = await backend.signIn(demoAccount(STAFF))
		const send = await client.call(
			"POST",
			"/einvoice/send",
			{ id: invoiceId },
			{ "Idempotency-Key": randomUUID() }
		)
		expect(send.status).toBe(403)
		expect((await client.call("GET", `/einvoice/buyer-delivery-history/${invoiceId}`)).status).toBe(
			403
		)
		expect(await events(invoiceId)).toBe(before)

		const rows = (
			await db.query<{
				company_id: string
				module: string
				entity_name: string
				new_values: Record<string, unknown>
			}>(
				`SELECT company_id, module, entity_name, new_values FROM audit_logs
				 WHERE user_id = $1 AND id > $2 AND new_values->>'outcome' = 'denied'
				 AND (new_values->>'path' = '/api/v1/einvoice/send'
				      OR new_values->>'path' LIKE '/api/v1/einvoice/buyer-delivery-history/%')
				 ORDER BY id`,
				[staff.id, firstAuditId]
			)
		).rows
		expect(rows.map(row => [row.entity_name, row.new_values.method])).toEqual([
			["Buyer invoice email", "POST"],
			["Buyer delivery history", "GET"],
		])
		for (const row of rows) {
			expect(row).toMatchObject({ company_id: staff.company_id, module: "sales-invoice" })
			expect(row.new_values).toMatchObject({
				status: 403,
				requiredPages: ["/accounting/sales-invoice"],
			})
		}
	})
})
