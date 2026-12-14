/**
 * INV-14: Save Historical Draft from the mobile app (`salesInvoices.create`
 * with `recordOrigin: "historical"`), against the real backend.
 *
 *   - AC1: the source provenance is stored; both confirmation flags stay false.
 *   - AC2: posting the historical draft is refused by the server's guard with
 *     its reason, and nothing is posted.
 *   - AC4: no payment, official number, journal or electronic issue is made.
 *   - Write register: the same key and body return the stored record and one
 *     record exists; a changed body with that key is a 409.
 *   - AC5: a user without write authority is refused with 403, and the
 *     refusal is audited once (module `sales-invoice`, "Sales invoice draft")
 *     with no copy of the body.
 *
 * A new file, not an addition to `mobile-idempotency.e2e-spec.ts`: AGENTS.md
 * keeps existing test files unmodified. Runs only through the harness
 * (`pnpm --filter @repo/e2e-web backend-e2e`).
 */
import { randomUUID } from "node:crypto"
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend, messageOf } from "./support/harness-backend"

const ADMIN = "admin@south.demo.quanby.example"
const SOUTH_STAFF = "branch-1@south.demo.quanby.example"
const INVOICES = "/sales-invoice-official-receipt/invoices"
const INVOICES_PATH = `/api/v1${INVOICES}`

describe("Historical invoice capture from mobile (INV-14, e2e)", () => {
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
		const list = await api.call("GET", INVOICES)
		const seed = (list.json as any[])[0]
		companyId = seed.companyId
		branchId = seed.branchId
		// Harness only: take South staff's write authority (as INV-5's spec does).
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

	// The mobile body (apps/mobile/test/fixtures/historical_save_body.json).
	const body = (sourceReference: string) => ({
		companyId,
		branchId,
		recordOrigin: "historical",
		sourceCustomerName: "Old Buyer Co.",
		sourceCustomerTin: "123-456-789-000",
		sourceCustomerAddress: "12 Rizal St, Cebu City",
		evidenceType: "client_ledger_extract",
		sourceReference,
		originalInvoiceNo: "0002359",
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
	const recordsWithReference = async (reference: string) =>
		(
			await db.query(
				`SELECT id, status::text AS status, record_origin, invoice_no, amount_paid,
				        canonical_journal_entry_id, historical_facts_confirmed,
				        historical_receivable_confirmed, evidence_type, source_reference
				 FROM sales_invoice WHERE source_reference = $1`,
				[reference]
			)
		).rows

	it("saves the provenance as an unconfirmed historical draft; nothing is issued (AC1, AC4)", async () => {
		const reference = `INV14 ledger ${randomUUID()}`
		const saved = await api.call("POST", INVOICES, body(reference), {
			"idempotency-key": randomUUID(),
		})
		expect(saved.status).toBe(200)
		expect(saved.json).toMatchObject({
			status: "draft",
			recordOrigin: "historical",
			sourceReference: reference,
			evidenceType: "client_ledger_extract",
			historicalFactsConfirmed: false,
			historicalReceivableConfirmed: false,
			amountPaid: "0.00",
			paymentStatus: "unconfirmed",
		})
		const [row] = await recordsWithReference(reference)
		expect(row).toMatchObject({
			status: "draft",
			record_origin: "historical",
			historical_facts_confirmed: false,
			historical_receivable_confirmed: false,
			canonical_journal_entry_id: null,
		})
		expect(Number(row.amount_paid)).toBe(0)
		// The original number is kept as recorded; no new official number is allocated.
		expect(row.invoice_no).toBe("0002359")
		const payments = await db.query(
			"SELECT count(*) AS n FROM sales_payments WHERE sales_invoice_id = $1",
			[row.id]
		)
		expect(Number(payments.rows[0].n)).toBe(0)
	})

	it("a replay returns the stored record; a changed body with the key is a 409", async () => {
		const reference = `INV14 replay ${randomUUID()}`
		const headers = { "idempotency-key": randomUUID() }
		const first = await api.call("POST", INVOICES, body(reference), headers)
		expect(first.status).toBe(200)
		const replay = await api.call("POST", INVOICES, body(reference), headers)
		expect(replay.status).toBe(200)
		expect(replay.json.id).toBe(first.json.id)
		const changed = await api.call(
			"POST",
			INVOICES,
			{ ...body(reference), sourceCustomerName: "Someone else" },
			headers
		)
		expect(changed.status).toBe(409)
		expect(await recordsWithReference(reference)).toHaveLength(1)
	})

	it("refuses to post the historical draft without confirmed evidence, with its reason (AC2)", async () => {
		const reference = `INV14 post ${randomUUID()}`
		const saved = await api.call("POST", INVOICES, body(reference))
		const post = await api.call("POST", `${INVOICES}/${saved.json.id}/post`, {})
		expect(post.status).toBe(400)
		expect(messageOf(post.json)).toMatch(/remain unconfirmed drafts/)
		const [row] = await recordsWithReference(reference)
		expect(row.status).toBe("draft")
		expect(row.canonical_journal_entry_id).toBeNull()
	})

	it("refuses a forced historical save without write authority, audited once (AC5)", async () => {
		const reference = `INV14 denied ${randomUUID()}`
		const { call, user } = await backend.signIn(demoAccount(SOUTH_STAFF))
		const answer = await call("POST", INVOICES, body(reference))
		expect(answer.status).toBe(403)
		expect(await recordsWithReference(reference)).toHaveLength(0)
		const rows = (
			await db.query(
				`SELECT module, entity_name, new_values FROM audit_logs
				 WHERE id > $1 AND module = 'sales-invoice' AND user_id = $2 AND new_values->>'path' = $3`,
				[firstAuditId, user.id, INVOICES_PATH]
			)
		).rows
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({ module: "sales-invoice", entity_name: "Sales invoice draft" })
		expect(rows[0].new_values).toMatchObject({ outcome: "denied", status: 403, method: "POST" })
		expect(JSON.stringify(rows[0].new_values)).not.toContain("INV14")
	})

	it("logs no errors while running", () => {
		expect(backend.logs.filter(line => /\bERROR\b/.test(line))).toEqual([])
	})
})
