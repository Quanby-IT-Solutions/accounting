/**
 * INV-3 (P08, RF-4): retrying a saved invoice PDF from a native client.
 *
 * `POST /accounting/documents/:id/retry` with an `Idempotency-Key`: the same
 * key and body again returns the stored answer and does not process the
 * document a second time (attempt count unchanged); a user without the invoice
 * page grant is refused with 403, and a document that is not there is 404.
 * The harness database is thrown away after the run.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`).
 */
import { randomBytes, randomUUID } from "node:crypto"
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const ADMIN = "admin@south.demo.quanby.example"
const STAFF = "branch-1@north.demo.quanby.example"

describe("Saved invoice document retry (INV-3, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let api: Awaited<ReturnType<HarnessBackend["signIn"]>>
	const failed = randomUUID()
	let invoiceId = 0

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start()
		api = await backend.signIn(demoAccount(ADMIN))
		const suffix = randomBytes(4).toString("hex")
		invoiceId = (
			await db.query<{ id: number }>(
				`INSERT INTO sales_invoice (company_id, branch_id, receipt_no, invoice_no, transaction_no, status, transaction_date)
				 SELECT $1, (SELECT id FROM branches WHERE company_id = $1 ORDER BY id LIMIT 1),
				   $2, $3, $4, 'posted', now()
				 RETURNING id`,
				[api.user.companyId, `R-INV3-${suffix}`, `INV3${suffix}`, `T-INV3-${suffix}`]
			)
		).rows[0]!.id
		await db.query(
			`INSERT INTO transaction_documents (id, company_id, invoice_id, kind, event, document_number, storage_key,
			   snapshot, status, attempts, last_error_code)
			 VALUES ($1, $2, $3, 'invoice', 'invoice_posted', $4, $5, '{}'::jsonb, 'pending', 3, 'RENDER_FAILED')`,
			[
				failed,
				api.user.companyId,
				invoiceId,
				`INV3${suffix}`,
				`documents/${api.user.companyId}/${invoiceId}/invoice/${failed}.pdf`,
			]
		)
	}, 600_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	const attempts = async () =>
		Number(
			(await db.query("SELECT attempts FROM transaction_documents WHERE id = $1", [failed]))
				.rows[0].attempts
		)

	it("a replay with the same key returns the stored answer and does not process again", async () => {
		const headers = { "idempotency-key": randomUUID() }
		const path = `/accounting/documents/${failed}/retry`
		const first = await api.call("POST", path, {}, headers)
		expect(first.status).toBe(201)
		expect(["ready", "pending"]).toContain(first.json.status)
		const afterFirst = await attempts()

		// The answer was lost; the app sends the same intent again.
		const replay = await api.call("POST", path, {}, headers)
		expect(replay.status).toBe(201)
		expect(replay.json).toEqual(first.json)
		expect(await attempts()).toBe(afterFirst)
	})

	it("an unknown document is 404 and a malformed id is 400", async () => {
		const headers = { "idempotency-key": randomUUID() }
		const missing = await api.call("POST", `/accounting/documents/${randomUUID()}/retry`, {}, headers)
		expect(missing.status).toBe(404)
		const bad = await api.call("POST", "/accounting/documents/not-a-uuid/retry", {}, headers)
		expect(bad.status).toBe(400)
	})

	it("a user without the invoice page grant is refused with 403", async () => {
		const staff = await db.query<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [STAFF])
		await db.query(
			`DELETE FROM user_page_access WHERE user_id = $1 AND route_path = ANY($2::text[])`,
			[
				staff.rows[0]!.id,
				["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"],
			]
		)
		const other = await backend.signIn(demoAccount(STAFF))
		const before = await attempts()
		const denied = await other.call(
			"POST",
			`/accounting/documents/${failed}/retry`,
			{},
			{ "idempotency-key": randomUUID() }
		)
		expect(denied.status).toBe(403)
		expect(await attempts()).toBe(before)
	})

	it("logs no errors while running", () => {
		expect(backend.logs.filter(line => /\bERROR\b/.test(line))).toEqual([])
	})
})