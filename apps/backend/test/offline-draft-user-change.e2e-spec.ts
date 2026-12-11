/**
 * OFF-4 (RF-5, PRD D3, P02, P15): another user forcing a sync of user A's
 * offline drafts.
 *
 * On a shared phone the app never sends A's drafts while B is signed in (the
 * drafts sit in A's own encrypted database). This proves the server's half
 * (AC5): user B, in A's company but without `invoice.draft.write` (no
 * `/accounting/sales-invoice` grant), who sends A's exact operation (A's
 * `mutationId`, reference and payload) gets 403, audited once as
 * "Offline draft sync", and nothing is created. A's own sync of the same
 * operation afterwards still creates its one server draft: B's refused
 * attempt neither consumed nor locked A's operation.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`);
 * the database is thrown away.
 */
import { randomUUID } from "node:crypto"
import { Client } from "pg"

import { formatOfflineInvoiceReference } from "@repo/contracts/offline-invoice"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const USER_A = "branch-1@north.demo.quanby.example"
const USER_B = "head-office@north.demo.quanby.example"
const INVOICE_GRANTS = ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"]

describe("Offline draft sync by another user (OFF-4, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let a = { id: "", company: "", branch: 0 }
	let bId = ""
	let customer = 0

	const user = async (email: string) =>
		(
			await db.query<{ id: string; company_id: string; branch_id: number }>(
				`SELECT id, company_id, branch_id FROM users WHERE email = $1`,
				[email]
			)
		).rows[0]!

	const operationOfA = () => {
		const mutationId = randomUUID()
		const createdAt = new Date().toISOString()
		return {
			companyId: a.company,
			mutationId,
			kind: "sales-draft",
			createdAt,
			offlineReference: formatOfflineInvoiceReference(createdAt, mutationId),
			payload: {
				companyId: a.company,
				branchId: a.branch,
				customerId: customer,
				transactionDate: createdAt.slice(0, 10),
				salesType: "cash",
				lineItems: [
					{ description: "OFF4E2E item", quantity: "1", unitPrice: "100.00", vatInclusive: true },
				],
			},
		}
	}
	const serverDrafts = async (mutationId: string) =>
		(
			await db.query<{ id: number; status: string }>(
				`SELECT id, status FROM sales_invoice WHERE transaction_no = $1`,
				[`OFFLINE-${mutationId}`]
			)
		).rows
	const maxAuditId = async () =>
		Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		const rowA = await user(USER_A)
		a = { id: rowA.id, company: rowA.company_id, branch: rowA.branch_id }
		const rowB = await user(USER_B)
		bId = rowB.id
		expect(rowB.company_id).toBe(a.company)
		// B keeps the company but loses invoice drafting.
		await db.query(
			`DELETE FROM user_page_access WHERE user_id = $1 AND route_path = ANY($2::text[])`,
			[bId, INVOICE_GRANTS]
		)
		await backend.start()
		const customers = await (
			await backend.signIn(demoAccount(USER_A))
		).call("GET", "/workspace-data/customers")
		const records = customers.json.records as Array<Record<string, unknown>>
		const record =
			records.find(r => r.type === "Walk-in" && r.isProtected === "Yes") ??
			records.find(r => r.status === "Active")!
		customer = Number(record.id)
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("user B without invoice.draft.write who forces a sync of A's draft gets 403, audited once, and nothing is created; A's own sync still creates its one draft", async () => {
		const body = operationOfA()
		const before = await maxAuditId()
		const b = await backend.signIn(demoAccount(USER_B))

		const refused = await b.call("POST", "/offline/sync", body, {
			"Idempotency-Key": body.mutationId,
		})
		expect(refused.status).toBe(403)
		expect(await serverDrafts(body.mutationId)).toHaveLength(0)

		const audits = (
			await db.query<{
				user_id: string
				module: string
				entity_name: string
				path: string
				status: string
				method: string
			}>(
				`SELECT user_id, module, entity_name, new_values->>'path' AS path,
				        new_values->>'status' AS status, new_values->>'method' AS method
				 FROM audit_logs
				 WHERE id > $1 AND new_values->>'outcome' = 'denied' ORDER BY id`,
				[before]
			)
		).rows
		expect(audits).toEqual([
			{
				user_id: bId,
				module: "sales-invoice",
				entity_name: "Offline draft sync",
				path: "/api/v1/offline/sync",
				status: "403",
				method: "POST",
			},
		])

		// A, the draft's owner, syncs the same operation: one server draft.
		const owner = await backend.signIn(demoAccount(USER_A))
		const accepted = await owner.call("POST", "/offline/sync", body, {
			"Idempotency-Key": body.mutationId,
		})
		expect(accepted.status).toBe(200)
		const rows = await serverDrafts(body.mutationId)
		expect(rows).toHaveLength(1)
		expect(rows[0]!.status).toBe("draft")
	})

	it("B's refusal is the same when B replays it (no record, a second audit row, still 403)", async () => {
		const body = operationOfA()
		const b = await backend.signIn(demoAccount(USER_B))
		const before = await maxAuditId()
		for (let i = 0; i < 2; i++) {
			const refused = await b.call("POST", "/offline/sync", body, {
				"Idempotency-Key": body.mutationId,
			})
			expect(refused.status).toBe(403)
		}
		expect(await serverDrafts(body.mutationId)).toHaveLength(0)
		const count = (
			await db.query<{ n: string }>(
				`SELECT count(*) AS n FROM audit_logs
				 WHERE id > $1 AND user_id = $2 AND new_values->>'outcome' = 'denied'
				 AND new_values->>'path' = '/api/v1/offline/sync'`,
				[before, bId]
			)
		).rows[0]!.n
		expect(Number(count)).toBe(2)
	})
})
