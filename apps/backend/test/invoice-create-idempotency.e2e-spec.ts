/**
 * INV-6 (AC2, AC3): `salesInvoices.create` and `salesInvoices.post` in the
 * mobile write register (apps/mobile/docs/write-operations.md), against the
 * real backend and its global IdempotencyInterceptor.
 *
 *   - Same key, same body: the stored answer comes back and one invoice exists.
 *   - Same key, changed body: 409, and no invoice is added.
 *   - No header: behaves as before (each request is its own create).
 *   - A refused create frees its key.
 *
 * The 403 + audit for a forced create without the grant (AC5) is already
 * covered by INV-4's draft-denial cases (same route, same marker).
 *
 * A new file, not an addition to `mobile-idempotency.e2e-spec.ts`: AGENTS.md
 * keeps existing test files unmodified. Runs only through the harness
 * (`pnpm --filter @repo/e2e-web backend-e2e`).
 */
import { randomUUID } from "node:crypto"
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend, messageOf } from "./support/harness-backend"

const ADMIN = "admin@south.demo.quanby.example"
const INVOICES = "/sales-invoice-official-receipt/invoices"

describe("Invoice create and post in the write register (INV-6, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let api: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let body: Record<string, unknown>

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start()
		api = await backend.signIn(demoAccount(ADMIN))
		const list = await api.call("GET", INVOICES)
		const seed = (list.json as any[]).find(row => row.status === "posted") ?? (list.json as any[])[0]
		const detail = (await api.call("GET", `${INVOICES}/${seed.id}`)).json
		const line = detail.lineItems[0]
		body = {
			companyId: detail.companyId,
			branchId: detail.branchId,
			customerId: detail.customerId,
			transactionDate: new Date().toISOString().slice(0, 10),
			documentType: "sales_invoice",
			salesType: "cash",
			notes: `INV6 ${randomUUID()}`,
			lineItems: [
				{
					productServiceId: line.productServiceId,
					description: line.description,
					quantity: "1",
					unitPrice: "120.00",
					vatInclusive: true,
				},
			],
		}
	}, 600_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	const invoicesWithNotes = async (notes: unknown) =>
		Number(
			(await db.query("SELECT count(*) AS n FROM sales_invoice WHERE notes = $1", [notes])).rows[0].n
		)

	it("salesInvoices.create: a replay returns the stored posted invoice; one record per key", async () => {
		const headers = { "idempotency-key": randomUUID() }
		const first = await api.call("POST", INVOICES, body, headers)
		expect(first.status).toBe(200)
		expect(first.json.status).toBe("posted")
		expect(first.json.invoiceNo ?? first.json.primaryDocumentNo).toEqual(expect.any(String))
		const replay = await api.call("POST", INVOICES, body, headers)
		expect(replay.status).toBe(200)
		expect(replay.json.id).toBe(first.json.id)
		expect(replay.json.invoiceNo).toBe(first.json.invoiceNo)
		expect(await invoicesWithNotes(body.notes)).toBe(1)
	})

	it("salesInvoices.create: the same key with a changed body is refused with 409", async () => {
		const headers = { "idempotency-key": randomUUID() }
		const notes = `INV6 changed ${randomUUID()}`
		const first = await api.call("POST", INVOICES, { ...body, notes }, headers)
		expect(first.status).toBe(200)
		const changed = await api.call(
			"POST",
			INVOICES,
			{ ...body, notes, lineItems: [{ ...(body.lineItems as any[])[0], quantity: "2" }] },
			headers
		)
		expect(changed.status).toBe(409)
		expect(messageOf(changed.json)).toMatch(/different details/)
		expect(await invoicesWithNotes(notes)).toBe(1)
	})

	it("salesInvoices.create: without the header each request is its own create, as before", async () => {
		const notes = `INV6 plain ${randomUUID()}`
		expect((await api.call("POST", INVOICES, { ...body, notes })).status).toBe(200)
		expect((await api.call("POST", INVOICES, { ...body, notes })).status).toBe(200)
		expect(await invoicesWithNotes(notes)).toBe(2)
	})

	it("salesInvoices.create: a refused create frees its key", async () => {
		const headers = { "idempotency-key": randomUUID() }
		const refused = { ...body, lineItems: [{ ...(body.lineItems as any[])[0], quantity: "0" }] }
		expect((await api.call("POST", INVOICES, refused, headers)).status).toBe(400)
		expect((await api.call("POST", INVOICES, refused, headers)).status).toBe(400)
	})

	it("salesInvoices.post: a replay returns the stored answer; a changed body is a 409", async () => {
		const created = await api.call("POST", INVOICES, { ...body, notes: `INV6 post ${randomUUID()}` })
		const headers = { "idempotency-key": randomUUID() }
		const first = await api.call("POST", `${INVOICES}/${created.json.id}/post`, {}, headers)
		expect(first.status).toBe(200)
		const replay = await api.call("POST", `${INVOICES}/${created.json.id}/post`, {}, headers)
		expect(replay.json).toEqual(first.json)
		const other = await api.call("POST", `${INVOICES}/${created.json.id + 1}/post`, {}, headers)
		expect(other.status).toBe(409)
	})

	it("logs no errors while running", () => {
		expect(backend.logs.filter(line => /\bERROR\b/.test(line))).toEqual([])
	})
})
