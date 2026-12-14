/**
 * COL-2 (P02, P13, P15): a charge invoice's collections and their receipts
 * through `payments.list` and `payments.get`, with the same guards as COL-1
 * (`collection-record.e2e-spec.ts`).
 *
 * The North administrator issues a charge invoice in branch staff's branch;
 * branch staff (only the `/accounting/sales-invoice` grant) collects 400.00
 * and then 300.00:
 *
 * - AC2: the list for the invoice has both, newest first, each with its own
 *   amount and the balance left after it;
 * - AC3: each collection's receipt is in the document archive
 *   (`/accounting/documents?paymentId=`), as a ready or pending document;
 * - AC1: `payments.get` returns one collection; All branches is refused (P04);
 * - AC4: without the invoice grants, a forced list and a forced get answer
 *   403 and are audited once each.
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

describe("Payment history and receipts (COL-2, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let firstAuditId = 0
	let staffId = ""
	let invoiceId = 0
	let balance = 0n
	const paymentIds: number[] = []
	let allBranches: (method: string, route: string) => Promise<any>
	let staffSession: Awaited<ReturnType<HarnessBackend["signIn"]>> | null = null
	const staff = async () => (staffSession ??= await backend.signIn(demoAccount(STAFF)))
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
		allBranches = (method, route) =>
			admin.call(method, route, undefined, { ...workspace, "x-workspace-branch-id": "all" })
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
					{ description: "COL2E2E item", quantity: "2", unitPrice: "560.00", taxConfigId: vat!.id },
				],
			},
			{ ...workspace, "x-workspace-branch-id": String(row.branch_id) }
		)
		expect(created.status).toBeLessThan(300)
		invoiceId = created.json.id
		await setStaffRoutes(["/accounting/sales-invoice"])
		balance = cents(
			(await (await staff()).call("GET", `/sales-invoice-official-receipt/invoices/${invoiceId}`))
				.json.balanceDue
		)
		for (const applied of ["400.00", "300.00"]) {
			const paid = await (
				await staff()
			).call(
				"POST",
				"/payments",
				{
					salesInvoiceId: invoiceId,
					tenderType: "cash",
					amountTendered: applied,
					amountApplied: applied,
				},
				{ "Idempotency-Key": randomUUID() }
			)
			expect(paid.status).toBe(200)
			paymentIds.push(paid.json.id)
		}
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("AC2: the invoice's collections list newest first, each with its own amount and the balance left after it", async () => {
		const list = await (await staff()).call("GET", `/payments?salesInvoiceId=${invoiceId}`)
		expect(list.status).toBe(200)
		expect(list.json.map((p: { id: number }) => p.id)).toEqual([...paymentIds].reverse())
		const [second, first] = list.json
		expect(first).toMatchObject({
			salesInvoiceId: invoiceId,
			amountApplied: "400.00",
			balanceDueAfter: money(balance - 40000n),
			status: "posted",
		})
		expect(second).toMatchObject({
			amountApplied: "300.00",
			balanceDueAfter: money(balance - 70000n),
		})
		for (const payment of list.json) expect(typeof payment.receiptNo).toBe("string")
	})

	it("AC1: payments.get returns one collection; the All branches workspace is refused (P04)", async () => {
		const one = await (await staff()).call("GET", `/payments/${paymentIds[0]}`)
		expect(one.status).toBe(200)
		expect(one.json).toMatchObject({ id: paymentIds[0], amountApplied: "400.00" })
		expect((await allBranches("GET", `/payments/${paymentIds[0]}`)).status).toBe(403)
		expect((await allBranches("GET", `/payments?salesInvoiceId=${invoiceId}`)).status).toBe(403)
	})

	it("AC3: each collection's receipt is in the document archive, ready or pending", async () => {
		for (const id of paymentIds) {
			const listed = await (await staff()).call("GET", `/accounting/documents?paymentId=${id}`)
			expect(listed.status).toBe(200)
			const receipts = listed.json.documents.filter((d: { kind: string }) => d.kind === "payment-receipt")
			expect(receipts.length).toBeGreaterThan(0)
			for (const receipt of receipts) expect(["ready", "pending"]).toContain(receipt.status)
		}
	})

	it("AC4: without the invoice grants, a forced list and a forced get answer 403 and are audited once each", async () => {
		await setStaffRoutes([])
		try {
			expect(
				(await (await staff()).call("GET", `/payments?salesInvoiceId=${invoiceId}`)).status
			).toBe(403)
			expect((await (await staff()).call("GET", `/payments/${paymentIds[0]}`)).status).toBe(403)
			const rows = (
				await db.query<{ entity_name: string; new_values: Record<string, unknown> }>(
					`SELECT entity_name, new_values FROM audit_logs
					 WHERE user_id = $1 AND id > $2 AND module = 'payments'
					 AND new_values->>'outcome' = 'denied'
					 ORDER BY id`,
					[staffId, firstAuditId]
				)
			).rows
			expect(rows.map(r => [r.entity_name, r.new_values.method, r.new_values.path])).toEqual([
				["Collection history", "GET", "/api/v1/payments"],
				["Collection receipt", "GET", `/api/v1/payments/${paymentIds[0]}`],
			])
			for (const r of rows)
				expect(r.new_values).toMatchObject({
					status: 403,
					requiredPages: ["/accounting/sales-invoice"],
				})
		} finally {
			await setStaffRoutes(["/accounting/sales-invoice"])
		}
	})
})
