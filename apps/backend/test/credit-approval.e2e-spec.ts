/**
 * CRD-3 (RF-7, P08, P09, P15): approve or reject a credit memo from a native
 * client.
 *
 * The North administrator issues an invoice in branch staff's branch and
 * leaves pending credit memos on its line. Branch staff, holding only the
 * `/accounting/sales-invoice` page grant (the server's rule, which mobile's
 * `credit.memo.approve` now follows), decide them the way the app does: one
 * `Idempotency-Key` per tap, with a reason.
 *
 * - Approval moves a `pending` memo to `approved`; its reason is stored (the
 *   approval's audit entry). The same key and body return the stored answer
 *   and approve once; a changed body with that key is a 409.
 * - Rejection with a reason moves it to `rejected`, stores the reason on the
 *   memo and releases its reservation: the value it held can be requested
 *   again. Replays as approval does.
 * - Without the invoice grants, a forced approval or rejection answers 403,
 *   changes nothing and is audited once each (`invoice-credits`).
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

describe("Approve or reject a credit memo (CRD-3, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let firstAuditId = 0
	let staffId = ""
	let invoiceId = 0
	let lineId = 0
	let lineGross = 0n
	let adminCall: (method: string, route: string, body?: unknown) => Promise<any>
	// One session for the whole spec: repeated sign-ins hit the auth rate
	// limit. FreshActorGuard reads the page grants on every request.
	let staffSession: Awaited<ReturnType<HarnessBackend["signIn"]>> | null = null
	const staff = async () => (staffSession ??= await backend.signIn(demoAccount(STAFF)))
	const decide = async (
		action: "approve" | "reject",
		id: number,
		body: Record<string, unknown>,
		key: string
	) =>
		(await staff()).call("POST", `/invoice-credits/${id}/${action}`, body, {
			"Idempotency-Key": key,
		})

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
	const decisions = async (id: number, activity: string) =>
		(
			await db.query<{ note: string | null }>(
				`SELECT new_values->>'note' AS note FROM audit_logs
				 WHERE module = 'sales-returns' AND entity_id = $1 AND activity LIKE $2 AND id > $3
				 ORDER BY id`,
				[String(id), `${activity}%`, firstAuditId]
			)
		).rows
	const pending = async (returnAmount: number) => {
		const created = await adminCall("POST", "/invoice-credits", {
			requestId: randomUUID(),
			salesInvoiceId: invoiceId,
			salesInvoiceLineId: lineId,
			returnReason: "CRD-3 pending memo",
			itemCondition: "good",
			memoKind: "price_reduction",
			quantityReturned: 0,
			returnAmount,
		})
		expect(created.status).toBeLessThan(300)
		return created.json as { id: number; returnAmount: string }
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
		const created = await adminCall("POST", "/sales-invoice-official-receipt/invoices", {
			companyId: row.company_id,
			customerId: customer!.id,
			transactionDate: new Date().toISOString().slice(0, 10),
			lineItems: [
				{ description: "CRD3E2E item", quantity: "2", unitPrice: "560.00", taxConfigId: vat!.id },
			],
		})
		expect(created.status).toBeLessThan(300)
		invoiceId = created.json.id
		const line = created.json.lineItems[0]
		lineId = line.id
		lineGross = cents(line.netAmount) + (line.vatInclusive === false ? cents(line.vatAmount) : 0n)
		await setStaffRoutes(["/accounting/sales-invoice"])
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("approval moves a pending memo to approved and stores its reason; a replay approves once", async () => {
		const memo = await pending(100)
		const key = randomUUID()
		const body = { id: memo.id, notes: "CRD-3 checked the returned goods" }
		const approved = await decide("approve", memo.id, body, key)
		expect(approved.status).toBe(200)
		expect(approved.json).toMatchObject({ id: memo.id, approvalStatus: "approved" })

		const replay = await decide("approve", memo.id, body, key)
		expect(replay.status).toBe(200)
		expect(replay.json).toEqual(approved.json)
		expect((await decide("approve", memo.id, { ...body, notes: "changed" }, key)).status).toBe(409)
		expect(await decisions(memo.id, "Approved")).toEqual([
			{ note: "CRD-3 checked the returned goods" },
		])
	})

	it("rejection with a reason moves it to rejected, stores the reason and releases its reservation", async () => {
		const memos = (
			await (await staff()).call("GET", `/invoice-credits?salesInvoiceId=${invoiceId}`)
		).json as Array<{ returnAmount: string; approvalStatus: string }>
		const reserved = memos
			.filter(memo => memo.approvalStatus !== "rejected")
			.reduce((sum, memo) => sum + cents(memo.returnAmount), 0n)
		const held = 200n * 100n
		const memo = await pending(200)
		const remaining = lineGross - reserved - held
		// While pending, the whole remaining value plus what it holds is refused.
		const tooMuch = await adminCall("POST", "/invoice-credits", {
			requestId: randomUUID(),
			salesInvoiceId: invoiceId,
			salesInvoiceLineId: lineId,
			returnReason: "CRD-3 reservation check",
			itemCondition: "good",
			memoKind: "price_reduction",
			quantityReturned: 0,
			returnAmount: Number(money(remaining + held)),
		})
		expect(tooMuch.status).toBe(400)

		const key = randomUUID()
		const body = { id: memo.id, reason: "CRD-3 duplicate request" }
		const rejected = await decide("reject", memo.id, body, key)
		expect(rejected.status).toBe(200)
		expect(rejected.json).toMatchObject({ id: memo.id, approvalStatus: "rejected" })
		const stored = (
			await db.query<{ reason: string }>(`SELECT reason FROM sales_returns WHERE id = $1`, [
				memo.id,
			])
		).rows[0]!
		expect(stored.reason).toContain("CRD-3 duplicate request")

		const replay = await decide("reject", memo.id, body, key)
		expect(replay.status).toBe(200)
		expect(replay.json).toEqual(rejected.json)
		expect((await decide("reject", memo.id, { ...body, reason: "changed" }, key)).status).toBe(409)
		expect(await decisions(memo.id, "Rejected")).toHaveLength(1)

		// Released: the value it held can be requested now.
		const reused = await adminCall("POST", "/invoice-credits", {
			requestId: randomUUID(),
			salesInvoiceId: invoiceId,
			salesInvoiceLineId: lineId,
			returnReason: "CRD-3 reservation released",
			itemCondition: "good",
			memoKind: "price_reduction",
			quantityReturned: 0,
			// More than remained before the rejection; ₱1.00 is left for the
			// next test's memo.
			returnAmount: Number(money(remaining + held - 100n)),
		})
		expect(reused.status).toBe(200)
	})

	it("without the invoice grants, forced approval and rejection answer 403, change nothing and are audited once each", async () => {
		await setStaffRoutes([])
		const memo = await pending(1)
		try {
			const approve = await decide("approve", memo.id, { id: memo.id, notes: "x" }, randomUUID())
			const reject = await decide("reject", memo.id, { id: memo.id, reason: "x" }, randomUUID())
			expect(approve.status).toBe(403)
			expect(reject.status).toBe(403)
			const state = (
				await db.query<{ approved: boolean; reason: string }>(
					`SELECT original_journal_entry_id IS NOT NULL AS approved, reason FROM sales_returns WHERE id = $1`,
					[memo.id]
				)
			).rows[0]!
			expect(state).toEqual({ approved: false, reason: "CRD-3 pending memo" })
			const rows = (
				await db.query<{
					module: string
					entity_name: string
					new_values: Record<string, unknown>
				}>(
					`SELECT module, entity_name, new_values FROM audit_logs
					 WHERE user_id = $1 AND id > $2 AND new_values->>'outcome' = 'denied'
					 AND new_values->>'path' IN ($3, $4) ORDER BY id`,
					[
						staffId,
						firstAuditId,
						`/api/v1/invoice-credits/${memo.id}/approve`,
						`/api/v1/invoice-credits/${memo.id}/reject`,
					]
				)
			).rows
			expect(rows).toHaveLength(2)
			for (const row of rows)
				expect(row).toMatchObject({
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
