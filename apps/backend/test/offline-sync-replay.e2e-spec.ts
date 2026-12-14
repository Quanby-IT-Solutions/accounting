/**
 * OFF-3 (RF-5, P08, P09): syncing an offline draft from a native client is
 * replay-safe.
 *
 * The app sends each draft once as `POST /offline/sync`, with its original
 * `mutationId` (the `offline_draft` UUID), `createdAt`, `offlineReference` and
 * stored payload, plus that UUID as `Idempotency-Key`. A lost acknowledgement
 * leaves the draft unconfirmed, and the same operation is sent again.
 *
 * - The same operation sent again, and two copies at once, give exactly one
 *   server draft (`sales_invoice` with `transaction_no = OFFLINE-<uuid>`) and
 *   the same answer (AC2).
 * - The answer maps the draft to its server record (`recordId`) and reference
 *   (`referenceNo`), still a draft, never posted.
 * - A changed payload under the same `mutationId` answers 409 and writes
 *   nothing more.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`);
 * the database is thrown away.
 */
import { randomUUID } from "node:crypto"
import { Client } from "pg"

import { formatOfflineInvoiceReference } from "@repo/contracts/offline-invoice"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const STAFF = "branch-1@north.demo.quanby.example"

describe("Offline draft sync replay (OFF-3, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let company = ""
	let branch = 0
	let customer = 0
	let session: Awaited<ReturnType<HarnessBackend["signIn"]>> | null = null
	const staff = async () => (session ??= await backend.signIn(demoAccount(STAFF)))

	const operation = (description = "OFF3E2E item") => {
		const mutationId = randomUUID()
		const createdAt = new Date().toISOString()
		return {
			companyId: company,
			mutationId,
			kind: "sales-draft",
			createdAt,
			offlineReference: formatOfflineInvoiceReference(createdAt, mutationId),
			payload: {
				companyId: company,
				branchId: branch,
				customerId: customer,
				transactionDate: createdAt.slice(0, 10),
				salesType: "cash",
				lineItems: [{ description, quantity: "1", unitPrice: "100.00", vatInclusive: true }],
			},
		}
	}
	const sync = async (body: { mutationId: string }) =>
		(await staff()).call("POST", "/offline/sync", body, { "Idempotency-Key": body.mutationId })
	const drafts = async (mutationId: string) =>
		(
			await db.query<{ id: number; status: string; invoice_no: string | null }>(
				`SELECT id, status, invoice_no FROM sales_invoice WHERE transaction_no = $1`,
				[`OFFLINE-${mutationId}`]
			)
		).rows

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		const row = (
			await db.query<{ company_id: string; branch_id: number }>(
				`SELECT company_id, branch_id FROM users WHERE email = $1`,
				[STAFF]
			)
		).rows[0]!
		company = row.company_id
		branch = row.branch_id
		await backend.start()
		const customers = await (await staff()).call("GET", "/workspace-data/customers")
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

	it("the same operation sent again after a lost acknowledgement gives one server draft and the same mapping", async () => {
		const body = operation()
		const first = await sync(body)
		expect(first.status).toBe(200)
		expect(first.json).toMatchObject({
			mutationId: body.mutationId,
			kind: "sales-draft",
			recordId: expect.any(String),
			referenceNo: expect.any(String),
			offlineReference: body.offlineReference,
		})
		// The acknowledgement was "lost": the app sends the same operation.
		const replay = await sync(body)
		expect(replay.status).toBe(200)
		expect(replay.json.recordId).toBe(first.json.recordId)
		expect(replay.json.referenceNo).toBe(first.json.referenceNo)
		const rows = await drafts(body.mutationId)
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({ id: Number(first.json.recordId), status: "draft" })
	})

	it("two copies of the same operation at once still give one server draft", async () => {
		const body = operation()
		const answers = await Promise.all([sync(body), sync(body)])
		const ok = answers.filter(answer => answer.status === 200)
		expect(ok.length).toBeGreaterThanOrEqual(1)
		for (const answer of answers) expect([200, 409]).toContain(answer.status)
		expect(new Set(ok.map(answer => answer.json.recordId)).size).toBe(1)
		expect(await drafts(body.mutationId)).toHaveLength(1)
		// A later replay settles any "could not be confirmed" answer.
		const settled = await sync(body)
		expect(settled.status).toBe(200)
		expect(settled.json.recordId).toBe(ok[0]!.json.recordId)
	})

	it("a changed payload under the same mutationId answers 409 and writes nothing more", async () => {
		const body = operation()
		expect((await sync(body)).status).toBe(200)
		const changed = {
			...body,
			payload: {
				...body.payload,
				lineItems: [{ ...body.payload.lineItems[0]!, description: "changed" }],
			},
		}
		const refused = await (
			await staff()
		).call("POST", "/offline/sync", changed, {
			"Idempotency-Key": randomUUID(),
		})
		expect(refused.status).toBe(409)
		expect(await drafts(body.mutationId)).toHaveLength(1)
	})

	it("without the invoice grant, a sync sent the way the app sends it (with its Idempotency-Key) answers 403, audited once", async () => {
		const staffRow = (
			await db.query<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [STAFF])
		).rows[0]!
		const before = Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)
		await db.query(
			`DELETE FROM user_page_access WHERE user_id = $1 AND route_path = ANY($2::text[])`,
			[staffRow.id, ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"]]
		)
		const body = operation()
		const denied = await sync(body)
		expect(denied.status).toBe(403)
		expect(await drafts(body.mutationId)).toHaveLength(0)
		const rows = (
			await db.query<{ entity_name: string; new_values: Record<string, unknown> }>(
				`SELECT entity_name, new_values FROM audit_logs
				 WHERE user_id = $1 AND id > $2 AND new_values->>'outcome' = 'denied'
				 AND new_values->>'path' = '/api/v1/offline/sync'`,
				[staffRow.id, before]
			)
		).rows
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({ entity_name: "Offline draft sync" })
	})

	it("with the grants removed by an administrator (PATCH /users): the stale workspace is refused first (not audited), then a fresh session's sync answers the page-grant 403, audited once", async () => {
		const staffRow = (
			await db.query<{ id: string; company_id: string; branch_id: number }>(
				`SELECT id, company_id, branch_id FROM users WHERE email = $1`,
				[STAFF]
			)
		).rows[0]!
		// Restore the grants the previous case removed, then remove them the
		// way the device test does.
		for (const route of ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"])
			await db.query(
				`INSERT INTO user_page_access (user_id, route_path) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
				[staffRow.id, route]
			)
		const admin = await backend.signIn(demoAccount("admin@north.demo.quanby.example"))
		const listed = await admin.call("GET", "/users")
		const all = (
			Array.isArray(listed.json)
				? listed.json
				: (listed.json.data ?? listed.json.users ?? listed.json.items)
		) as Array<Record<string, unknown>>
		const routes = (all.find(u => u.id === staffRow.id)!.allowedRoutes as string[]).filter(
			r => !["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"].includes(r)
		)
		expect(
			(await admin.call("PATCH", `/users/${staffRow.id}`, { allowedRoutes: routes })).status
		).toBe(200)
		const before = Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)
		const headers = (key: string) => ({
			"Idempotency-Key": key,
			"x-workspace-user-id": staffRow.id,
			"x-workspace-company-id": staffRow.company_id,
			"x-workspace-branch-id": String(staffRow.branch_id),
		})
		const body = operation()
		// The session's workspace binding is stale: the guard refuses it.
		const stale = await (
			await staff()
		).call("POST", "/offline/sync", body, headers(body.mutationId))
		expect(stale.status).toBe(403)
		expect(JSON.stringify(stale.json)).toContain("Workspace changed")
		// The app resolves its workspace again (a new session here), then syncs.
		const fresh = await backend.signIn(demoAccount(STAFF))
		const denied = await fresh.call("POST", "/offline/sync", body, headers(body.mutationId))
		expect(denied.status).toBe(403)
		expect(await drafts(body.mutationId)).toHaveLength(0)
		const rows = (
			await db.query<{ entity_name: string; path: string }>(
				`SELECT entity_name, new_values->>'path' AS path FROM audit_logs
				 WHERE id > $1 AND new_values->>'outcome' = 'denied' ORDER BY id`,
				[before]
			)
		).rows
		expect(rows).toEqual([{ entity_name: "Offline draft sync", path: "/api/v1/offline/sync" }])
	})
})
