/**
 * CRD-2 (RF-3, RF-7, P08, P09, P15): request a credit memo for an issued
 * invoice line from a native client.
 *
 * The North administrator issues an invoice (one line of two items) in branch
 * staff's branch and leaves one pending price reduction on it. Branch staff,
 * holding only the `/accounting/sales-invoice` page grant (the server's rule,
 * which mobile's `credit.memo.request` now follows), request a credit memo the
 * way the app does: the `operation_record` UUID is both the `requestId` and the
 * `Idempotency-Key`.
 *
 * - The history the app nets remaining values from lists every non-rejected
 *   memo with its line, quantity, amount and VAT.
 * - The same key and body answer the same memo; one row exists (replay-safe).
 * - A changed body under that key, or under that `requestId` with a new key,
 *   is refused and no second row exists.
 * - Over-credit, a price reduction with a quantity or a restock, and a request
 *   built from a stale history are refused with nothing written.
 * - Without the invoice grants, a forced request answers 403, writes nothing,
 *   and is audited once (`invoice-credits`, opt-in page-denial audit).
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

describe("Request a credit memo from an issued invoice line (CRD-2, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let firstAuditId = 0
	let staffId = ""
	let invoiceId = 0
	let lineId = 0
	let lineGross = 0n
	let pendingAmount = 0n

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
	const memoCount = async () =>
		Number(
			(
				await db.query<{ count: string }>(
					`SELECT count(*) AS count FROM sales_returns WHERE sales_invoice_id = $1`,
					[invoiceId]
				)
			).rows[0]!.count
		)
	const withRequestId = async (requestId: string) =>
		Number(
			(
				await db.query<{ count: string }>(
					`SELECT count(*) AS count FROM sales_returns WHERE sales_invoice_id = $1 AND notes LIKE $2`,
					[invoiceId, `%${requestId}%`]
				)
			).rows[0]!.count
		)
	const body = (requestId: string, overrides: Record<string, unknown> = {}) => ({
		requestId,
		salesInvoiceId: invoiceId,
		salesInvoiceLineId: lineId,
		memoKind: "quantity_return",
		quantityReturned: 1,
		returnAmount: 100,
		returnReason: "CRD-2 returned item",
		itemCondition: "good",
		restock: true,
		...overrides,
	})
	// One session for the whole spec: repeated sign-ins hit the auth rate
	// limit. FreshActorGuard reads the page grants on every request.
	let staffSession: Awaited<ReturnType<HarnessBackend["signIn"]>> | null = null
	const staffRequest = async (payload: Record<string, unknown>, key?: string) => {
		staffSession ??= await backend.signIn(demoAccount(STAFF))
		return staffSession.call(
			"POST",
			"/invoice-credits",
			payload,
			key ? { "Idempotency-Key": key } : undefined
		)
	}

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		firstAuditId = Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)
		const staff = (
			await db.query<{ id: string; company_id: string; branch_id: number }>(
				`SELECT id, company_id, branch_id FROM users WHERE email = $1`,
				[STAFF]
			)
		).rows[0]!
		staffId = staff.id
		await backend.start()

		const admin = await backend.signIn(demoAccount(ADMIN))
		const workspace = {
			"x-workspace-user-id": admin.user.id,
			"x-workspace-company-id": staff.company_id,
			"x-workspace-branch-id": String(staff.branch_id),
		}
		const call = (method: string, route: string, payload?: unknown) =>
			admin.call(method, route, payload, workspace)
		const [vat] = (
			await db.query<{ id: number }>(
				`SELECT id FROM tax_configurations WHERE company_id = $1 AND code = 'VAT12'`,
				[staff.company_id]
			)
		).rows
		const [customer] = (
			await db.query<{ id: number }>(
				`SELECT id FROM customers WHERE company_id = $1 AND customer_no = 'DEMO-CUSTOMER'`,
				[staff.company_id]
			)
		).rows
		const created = await call("POST", "/sales-invoice-official-receipt/invoices", {
			companyId: staff.company_id,
			customerId: customer!.id,
			transactionDate: new Date().toISOString().slice(0, 10),
			lineItems: [
				{ description: "CRD2E2E item", quantity: "2", unitPrice: "560.00", taxConfigId: vat!.id },
			],
		})
		expect(created.status).toBeLessThan(300)
		invoiceId = created.json.id
		const line = created.json.lineItems[0]
		lineId = line.id
		lineGross = cents(line.netAmount) + (line.vatInclusive === false ? cents(line.vatAmount) : 0n)
		pendingAmount = 56_00n
		const pending = await call("POST", "/invoice-credits", {
			requestId: randomUUID(),
			salesInvoiceId: invoiceId,
			salesInvoiceLineId: lineId,
			returnReason: "CRD-2 pending reservation",
			itemCondition: "good",
			memoKind: "price_reduction",
			quantityReturned: 0,
			returnAmount: 56,
		})
		expect(pending.status).toBeLessThan(300)
		await setStaffRoutes(["/accounting/sales-invoice"])
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("the history lists the pending memo with its line, so remaining values are net of it", async () => {
		staffSession ??= await backend.signIn(demoAccount(STAFF))
		const memos = await staffSession.call("GET", `/invoice-credits?salesInvoiceId=${invoiceId}`)
		expect(memos.status).toBe(200)
		expect(memos.json).toEqual([
			expect.objectContaining({
				salesInvoiceLineId: lineId,
				memoKind: "price_reduction",
				approvalStatus: "pending",
				returnAmount: money(pendingAmount),
				outputVatAmount: expect.stringMatching(/^\d+\.\d{2}$/),
			}),
		])
	})

	it("the same key and body answer the same memo; one row exists", async () => {
		const uuid = randomUUID()
		const first = await staffRequest(body(uuid), uuid)
		expect(first.status).toBe(200)
		expect(first.json).toMatchObject({
			salesInvoiceLineId: lineId,
			memoKind: "quantity_return",
			quantityReturned: expect.stringMatching(/^1(\.0+)?$/),
			returnAmount: "100.00",
			restock: true,
			approvalStatus: "pending",
		})
		const replay = await staffRequest(body(uuid), uuid)
		expect(replay.status).toBe(200)
		expect(replay.json.id).toBe(first.json.id)
		expect(await withRequestId(uuid)).toBe(1)
	})

	it("a modified replay is refused and no second request exists", async () => {
		const uuid = randomUUID()
		expect((await staffRequest(body(uuid, { returnAmount: 50 }), uuid)).status).toBe(200)
		const before = await memoCount()

		// Same key, changed body: the receipt refuses it.
		expect((await staffRequest(body(uuid, { returnAmount: 51 }), uuid)).status).toBe(409)
		// Same requestId under a new key: the server's request hash refuses it.
		const newKey = await staffRequest(body(uuid, { returnAmount: 51 }), randomUUID())
		expect(newKey.status).toBeGreaterThanOrEqual(400)
		expect(newKey.status).toBeLessThan(500)

		expect(await memoCount()).toBe(before)
		expect(await withRequestId(uuid)).toBe(1)
	})

	it("over-credit, an incompatible quantity or restock and a stale history are refused with nothing written", async () => {
		const before = await memoCount()
		const refused = async (payload: Record<string, unknown>) => {
			const uuid = randomUUID()
			const answer = await staffRequest({ ...payload, requestId: uuid }, uuid)
			expect(answer.status).toBeGreaterThanOrEqual(400)
			expect(answer.status).toBeLessThan(500)
			expect(await withRequestId(uuid)).toBe(0)
		}
		// More than the line's remaining value.
		await refused(
			body("", {
				memoKind: "price_reduction",
				quantityReturned: 0,
				restock: false,
				returnAmount: Number(money(lineGross + 100n)),
			})
		)
		// A price reduction with a returned quantity, or with a restock.
		await refused(body("", { memoKind: "price_reduction", quantityReturned: 1, restock: false }))
		await refused(body("", { memoKind: "price_reduction", quantityReturned: 0, restock: true }))
		// More quantity than remains.
		await refused(body("", { quantityReturned: 3 }))
		// Built from a stale history: the line's whole value, ignoring the
		// pending and requested memos that already reserve part of it.
		await refused(
			body("", {
				memoKind: "price_reduction",
				quantityReturned: 0,
				restock: false,
				returnAmount: Number(money(lineGross)),
			})
		)
		expect(await memoCount()).toBe(before)
	})

	it("without the invoice grants, a forced request answers 403, writes nothing and is audited once", async () => {
		await setStaffRoutes([])
		try {
			const before = await memoCount()
			const uuid = randomUUID()
			const denied = await staffRequest(body(uuid), uuid)
			expect(denied.status).toBe(403)
			expect(await memoCount()).toBe(before)
			const rows = (
				await db.query<{
					module: string
					entity_name: string
					new_values: Record<string, unknown>
				}>(
					`SELECT module, entity_name, new_values FROM audit_logs
					 WHERE user_id = $1 AND id > $2 AND new_values->>'path' = '/api/v1/invoice-credits'
					 ORDER BY id`,
					[staffId, firstAuditId]
				)
			).rows
			expect(rows).toHaveLength(1)
			expect(rows[0]).toMatchObject({
				module: "invoice-credits",
				entity_name: "Credit memo",
				new_values: expect.objectContaining({
					outcome: "denied",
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
