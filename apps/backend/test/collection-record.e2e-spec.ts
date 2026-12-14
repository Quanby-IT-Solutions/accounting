/**
 * COL-1 (RF-3, P02, P04, P08, P09, P15): record a collection on a charge
 * invoice through `payments.create` (`POST /payments`), the scope approved in
 * `docs/collections-scope.md`.
 *
 * The North administrator issues a charge invoice (unpaid) in branch staff's
 * branch. Branch staff, holding only the `/accounting/sales-invoice` grant
 * (the server's rule, which mobile's `collection.payment.record` follows):
 *
 * - record a partial cash collection the way the app does: the
 *   `operation_record` UUID is the `Idempotency-Key`. Cash received, applied
 *   amount, change and withholding come back as separate fields and the
 *   invoice balance drops by exactly the applied amount. The same key and body
 *   give one payment; a changed body is a 409;
 * - more than the balance, a non-cash tender without a reference, or
 *   withholding the invoice does not carry are refused with nothing written;
 * - the "All branches" reporting workspace cannot collect (P04);
 * - without the invoice grants, a forced collection answers 403 and is audited
 *   once (module `payments`, "Collection").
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
	const [whole, fraction = ""] = value.split(".")
	return BigInt(whole!) * 100n + BigInt((fraction + "00").slice(0, 2))
}
const money = (value: bigint) => `${value / 100n}.${String(value % 100n).padStart(2, "0")}`

describe("Record a collection on a charge invoice (COL-1, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let firstAuditId = 0
	let staffId = ""
	let invoiceId = 0
	let allBranches: (method: string, route: string, body?: unknown, key?: string) => Promise<any>
	let staffSession: Awaited<ReturnType<HarnessBackend["signIn"]>> | null = null
	const staff = async () => (staffSession ??= await backend.signIn(demoAccount(STAFF)))
	const collect = async (body: Record<string, unknown>, key: string) =>
		(await staff()).call("POST", "/payments", body, { "Idempotency-Key": key })
	const invoice = async () =>
		(await (await staff()).call("GET", `/sales-invoice-official-receipt/invoices/${invoiceId}`))
			.json
	const paymentsFor = async (id: number) =>
		Number(
			(
				await db.query<{ count: string }>(
					`SELECT count(*) AS count FROM sales_payments WHERE sales_invoice_id = $1`,
					[id]
				)
			).rows[0]!.count
		)
	const setStaffRoutes = async (routes: string[]) => {
		await db.query(
			`DELETE FROM user_page_access WHERE user_id = $1 AND route_path = ANY($2::text[])`,
			[staffId, INVOICE_GRANTS]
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
		}
		allBranches = (method, route, body, key) =>
			admin.call(method, route, body, {
				...workspace,
				"x-workspace-branch-id": "all",
				...(key ? { "Idempotency-Key": key } : {}),
			})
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
		const created = await admin.call(
			"POST",
			"/sales-invoice-official-receipt/invoices",
			{
				companyId: row.company_id,
				customerId: customer!.id,
				salesType: "credit",
				transactionDate: new Date().toISOString().slice(0, 10),
				lineItems: [
					{ description: "COL1E2E item", quantity: "2", unitPrice: "560.00", taxConfigId: vat!.id },
				],
			},
			{ ...workspace, "x-workspace-branch-id": String(row.branch_id) }
		)
		expect(created.status).toBeLessThan(300)
		invoiceId = created.json.id
		await setStaffRoutes(["/accounting/sales-invoice"])
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("AC2: the charge invoice's outstanding amount and history come from the server, unpaid", async () => {
		const before = await invoice()
		expect(before.salesType).toBe("credit")
		expect(cents(before.amountPaid)).toBe(0n)
		expect(cents(before.balanceDue)).toBeGreaterThan(40000n)
		expect(before.payments).toEqual([])
	})

	it("refuses more than the balance, a non-cash tender without a reference, and withholding the invoice does not carry; nothing is written", async () => {
		const balance = cents((await invoice()).balanceDue)
		for (const body of [
			{
				tenderType: "cash",
				amountTendered: money(balance + 100n),
				amountApplied: money(balance + 100n),
			},
			{ tenderType: "bank_transfer", amountTendered: "100.00", amountApplied: "100.00" },
			{
				tenderType: "cash",
				amountTendered: "100.00",
				amountApplied: "99.00",
				withholdingApplied: "1.00",
			},
		]) {
			const refused = await collect({ salesInvoiceId: invoiceId, ...body }, randomUUID())
			expect(refused.status).toBe(400)
		}
		expect(await paymentsFor(invoiceId)).toBe(0)
	})

	it("AC1, AC3: a partial cash collection keeps received, applied, change and withholding apart; the same key and body give one payment; a changed body is a 409", async () => {
		const balance = cents((await invoice()).balanceDue)
		const key = randomUUID()
		const body = {
			salesInvoiceId: invoiceId,
			tenderType: "cash",
			amountTendered: "500.00",
			amountApplied: "400.00",
		}
		const first = await collect(body, key)
		expect(first.status).toBe(200)
		expect(first.json).toMatchObject({
			salesInvoiceId: invoiceId,
			tenderType: "cash",
			amountTendered: "500.00",
			amountApplied: "400.00",
			changeAmount: "100.00",
			withholdingApplied: "0.00",
			balanceDueAfter: money(balance - 40000n),
			status: "posted",
		})
		// The receiver is the session user, never a body field (P02).
		const [stored] = (
			await db.query<{ received_by_id: string }>(
				`SELECT received_by_id FROM sales_payments WHERE id = $1`,
				[first.json.id]
			)
		).rows
		expect(stored!.received_by_id).toBe(staffId)

		const replay = await collect(body, key)
		expect(replay.status).toBe(200)
		expect(replay.json.id).toBe(first.json.id)
		expect((await collect({ ...body, amountApplied: "300.00" }, key)).status).toBe(409)
		expect(await paymentsFor(invoiceId)).toBe(1)

		const after = await invoice()
		expect(cents(after.balanceDue)).toBe(balance - 40000n)
		expect(after.payments).toHaveLength(1)
		expect(after.payments[0]).toMatchObject({ id: first.json.id, amount: "400.00" })
	})

	it("P04: the All branches reporting workspace cannot collect", async () => {
		const key = randomUUID()
		const refused = await allBranches(
			"POST",
			"/payments",
			{ salesInvoiceId: invoiceId, tenderType: "cash", amountTendered: "1.00" },
			key
		)
		expect(refused.status).toBe(403)
		expect(await paymentsFor(invoiceId)).toBe(1)
	})

	it("AC5: without the invoice grants, a forced collection answers 403 and is audited once", async () => {
		await setStaffRoutes([])
		try {
			const denied = await collect(
				{ salesInvoiceId: invoiceId, tenderType: "cash", amountTendered: "10.00" },
				randomUUID()
			)
			expect(denied.status).toBe(403)
			expect(await paymentsFor(invoiceId)).toBe(1)
			const rows = (
				await db.query<{ entity_name: string; new_values: Record<string, unknown> }>(
					`SELECT entity_name, new_values FROM audit_logs
					 WHERE user_id = $1 AND id > $2 AND module = 'payments'
					 AND new_values->>'outcome' = 'denied'
					 ORDER BY id`,
					[staffId, firstAuditId]
				)
			).rows
			expect(rows).toHaveLength(1)
			expect(rows[0]!.entity_name).toBe("Collection")
			expect(rows[0]!.new_values).toMatchObject({
				method: "POST",
				path: "/api/v1/payments",
				status: 403,
				requiredPages: ["/accounting/sales-invoice"],
			})
		} finally {
			await setStaffRoutes(["/accounting/sales-invoice"])
		}
	})
})
