/**
 * INV-8: editing a saved draft and posting it from the mobile app
 * (`salesInvoices.update`, `salesInvoices.post`), against the real backend
 * and its global IdempotencyInterceptor.
 *
 *   - AC2: an update keeps the record ID.
 *   - Write register (`invoice.update`): the same key and body return the
 *     stored answer; a changed body with that key is a 409.
 *   - AC5: a user without write authority who forces update or post is
 *     refused with 403, audited once ("Sales invoice draft" for update,
 *     "Sales invoice post" for post), with no copy of the body.
 *
 * System-issued drafts can't be made through the API (create posts a cash
 * invoice in the same transaction), so the drafts here are historical drafts,
 * which use the same update and post routes, markers and interceptor. The
 * post replay itself is INV-6's `invoice-create-idempotency.e2e-spec.ts`.
 *
 * A new file: AGENTS.md keeps existing test files unmodified. Runs only
 * through the harness (`pnpm --filter @repo/e2e-web backend-e2e`).
 */
import { randomUUID } from "node:crypto"
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const ADMIN = "admin@south.demo.quanby.example"
const SOUTH_STAFF = "branch-1@south.demo.quanby.example"
const INVOICES = "/sales-invoice-official-receipt/invoices"

describe("Draft edit and post from mobile (INV-8, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let api: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let companyId = ""
	let branchId = 0
	let firstAuditId = 0

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start()
		api = await backend.signIn(demoAccount(ADMIN))
		const seed = ((await api.call("GET", INVOICES)).json as any[])[0]
		companyId = seed.companyId
		branchId = seed.branchId
		// Harness only: take South staff's write authority (as INV-14's spec does).
		await db.query(
			`UPDATE users SET role = 'super_administrator', "isAdmin" = false WHERE email = $1`,
			[SOUTH_STAFF]
		)
		firstAuditId = Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)
	}, 600_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	const draftBody = (sourceReference: string) => ({
		companyId,
		branchId,
		recordOrigin: "historical",
		sourceCustomerName: "Old Buyer Co.",
		evidenceType: "client_ledger_extract",
		sourceReference,
		originalInvoiceNo: "0002360",
		historicalSellerVatRegistrationType: "vat",
		historicalFactsConfirmed: false,
		historicalReceivableConfirmed: false,
		transactionDate: "2025-01-02",
		documentType: "sales_invoice",
		salesType: "cash",
		lineItems: [
			{
				description: "LOA service fee",
				quantity: "1",
				unitPrice: "1120.00",
				historicalTaxType: "vatable",
				recordedVatAmount: "120.00",
				vatInclusive: true,
			},
		],
	})
	const saveDraft = async (reference: string) => {
		const saved = await api.call("POST", INVOICES, draftBody(reference))
		expect(saved.status).toBe(200)
		expect(saved.json.status).toBe("draft")
		return saved.json.id as number
	}
	const deniedRows = async (userId: string, path: string) =>
		(
			await db.query(
				`SELECT entity_name, new_values FROM audit_logs
				 WHERE id > $1 AND module = 'sales-invoice' AND user_id = $2 AND new_values->>'path' = $3`,
				[firstAuditId, userId, path]
			)
		).rows

	it("an update keeps the record ID; a replay returns the stored answer; a changed body is a 409", async () => {
		const reference = `INV8 edit ${randomUUID()}`
		const id = await saveDraft(reference)
		const headers = { "idempotency-key": randomUUID() }
		const edited = { ...draftBody(reference), id, notes: "edited once" }
		const first = await api.call("PATCH", `${INVOICES}/${id}`, edited, headers)
		expect(first.status).toBe(200)
		expect(first.json).toMatchObject({ id, status: "draft", notes: "edited once" })
		const replay = await api.call("PATCH", `${INVOICES}/${id}`, edited, headers)
		expect(replay.status).toBe(200)
		expect(replay.json.id).toBe(id)
		const changed = await api.call(
			"PATCH",
			`${INVOICES}/${id}`,
			{ ...edited, notes: "edited twice" },
			headers
		)
		expect(changed.status).toBe(409)
		const rows = (
			await db.query("SELECT count(*) AS n FROM sales_invoice WHERE source_reference = $1", [
				reference,
			])
		).rows
		expect(Number(rows[0].n)).toBe(1)
	})

	it("refuses a forced update and post without write authority, each audited once (AC5)", async () => {
		const reference = `INV8 denied ${randomUUID()}`
		const id = await saveDraft(reference)
		const { call, user } = await backend.signIn(demoAccount(SOUTH_STAFF))
		const update = await call("PATCH", `${INVOICES}/${id}`, {
			...draftBody(reference),
			id,
			notes: "INV8 forced",
		})
		expect(update.status).toBe(403)
		const post = await call("POST", `${INVOICES}/${id}/post`, {})
		expect(post.status).toBe(403)
		const updateRows = await deniedRows(user.id, `/api/v1${INVOICES}/${id}`)
		expect(updateRows).toHaveLength(1)
		expect(updateRows[0]).toMatchObject({ entity_name: "Sales invoice draft" })
		expect(updateRows[0].new_values).toMatchObject({ status: 403, method: "PATCH" })
		const postRows = await deniedRows(user.id, `/api/v1${INVOICES}/${id}/post`)
		expect(postRows).toHaveLength(1)
		expect(postRows[0]).toMatchObject({ entity_name: "Sales invoice post" })
		expect(postRows[0].new_values).toMatchObject({ outcome: "denied", status: 403, method: "POST" })
		expect(JSON.stringify([...updateRows, ...postRows])).not.toContain("INV8")
		const [row] = (
			await db.query("SELECT status::text AS status, notes FROM sales_invoice WHERE id = $1", [id])
		).rows
		expect(row.status).toBe("draft")
		expect(row.notes).not.toBe("INV8 forced")
	})

	it("logs no errors while running", () => {
		expect(backend.logs.filter(line => /\bERROR\b/.test(line))).toEqual([])
	})
})
