/**
 * Invoice numbers follow posting (owner, 2026-12-17; replaces the RON-355 rule
 * that the earliest-created draft keeps the number).
 *
 * - A draft, synced from a phone or saved online, has no number and leaves the
 *   series untouched.
 * - Posting gives the next number, in posting order, whichever draft was
 *   created first; a posted number never changes.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`);
 * the database is thrown away.
 */
import { randomUUID } from "node:crypto"
import { Client } from "pg"

import { formatOfflineInvoiceReference } from "@repo/contracts/offline-invoice"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const STAFF = "branch-1@north.demo.quanby.example"
const INVOICES = "/sales-invoice-official-receipt/invoices"

describe("Invoice numbers are given at posting (e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let company = ""
	let branch = 0
	let customer = 0
	let vat = 0
	let session: Awaited<ReturnType<HarnessBackend["signIn"]>> | null = null
	const staff = async () => (session ??= await backend.signIn(demoAccount(STAFF)))

	const payload = (createdAt: string) => ({
		companyId: company,
		branchId: branch,
		customerId: customer,
		transactionDate: createdAt.slice(0, 10),
		salesType: "cash",
		lineItems: [
			{
				description: "RON355 item",
				quantity: "1",
				unitPrice: "100.00",
				vatInclusive: true,
				taxConfigId: vat,
			},
		],
	})
	const draft = (secondsAgo: number) => {
		const mutationId = randomUUID()
		const createdAt = new Date(Date.now() - secondsAgo * 1000).toISOString()
		return {
			companyId: company,
			mutationId,
			kind: "sales-draft",
			createdAt,
			offlineReference: formatOfflineInvoiceReference(createdAt, mutationId),
			deviceId: "e2e-phone-1",
			payload: payload(createdAt),
		}
	}
	const sync = async (body: unknown) => {
		const answer = await (await staff()).call("POST", "/offline/sync", body)
		expect(answer.status).toBe(200)
		return answer.json as { recordId: string; referenceNo: string }
	}
	const invoice = async (id: number | string) =>
		(
			await db.query<{
				invoice_no: string | null
				receipt_no: string
				status: string
				series_number: string | null
			}>(
				"SELECT invoice_no, receipt_no, status::text AS status, series_number FROM sales_invoice WHERE id = $1",
				[Number(id)]
			)
		).rows[0]!
	const changes = async () =>
		(
			await db.query<{ entity_id: string; activity: string; new_values: Record<string, any> }>(
				`SELECT entity_id, activity, new_values FROM audit_logs
				 WHERE company_id = $1 AND module = 'sales-invoice' AND entity_name = 'Invoice number change'
				 ORDER BY id`,
				[company]
			)
		).rows
	const post = async (id: number | string) => {
		const answer = await (await staff()).call("POST", `${INVOICES}/${id}/post`, { id: Number(id) })
		expect(answer.status).toBe(200)
		return invoice(id)
	}
	/** The next number of the staff branch's own sales invoice series. */
	const nextNumber = async () =>
		BigInt(
			(
				await db.query<{ next_no: string }>(
					`SELECT s.next_no FROM branch_document_series s JOIN branches b
						ON b.id = $2 AND b.company_id = s.company_id
					 WHERE s.company_id = $1 AND s.document_type = 'sales_invoice' AND s.is_active
						AND s.branch_code IN (b.series_code, lpad(b.series_code, 5, '0'))`,
					[company, branch]
				)
			).rows[0]!.next_no
		)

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
		// The suites share one database, and another one takes this account's invoice pages away.
		await db.query(
			`INSERT INTO user_page_access (user_id, route_path)
			 SELECT id, unnest($2::text[]) FROM users WHERE email = $1 ON CONFLICT DO NOTHING`,
			[STAFF, ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"]]
		)
		await backend.start()
		const id = async (text: string) => (await db.query<{ id: number }>(text, [company])).rows[0]!.id
		customer = await id(
			"SELECT id FROM customers WHERE company_id = $1 AND customer_no = 'DEMO-CUSTOMER'"
		)
		vat = await id("SELECT id FROM tax_configurations WHERE company_id = $1 AND code = 'VAT12'")
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("a synced draft has no number; the one posted first takes the first number", async () => {
		const before = (await changes()).length
		const next = await nextNumber()
		const earlier = await sync(draft(120))
		const later = await sync(draft(60))
		for (const saved of [earlier, later]) {
			expect(saved.referenceNo).toBe(`Draft #${saved.recordId}`)
			expect(await invoice(saved.recordId)).toMatchObject({
				status: "draft",
				invoice_no: null,
				receipt_no: expect.stringMatching(/^DRAFT-/),
				series_number: null,
			})
		}
		expect(await nextNumber()).toBe(next)
		// Posted in the other order: the number follows the posting time.
		const first = await post(later.recordId)
		const second = await post(earlier.recordId)
		expect(BigInt(first.series_number!)).toBe(next)
		expect(BigInt(second.series_number!)).toBe(next + 1n)
		expect(first.invoice_no).toMatch(new RegExp(`${next}$`))
		expect(first.receipt_no).not.toMatch(/^DRAFT-/)
		expect((await changes()).length).toBe(before)
	})

	it("an online draft has no number until it is posted; posting again keeps it", async () => {
		const api = await staff()
		const next = await nextNumber()
		const saved = await api.call("POST", INVOICES, {
			...payload(new Date().toISOString()),
			saveAsDraft: true,
		})
		expect(saved.status).toBe(200)
		expect(saved.json).toMatchObject({
			status: "draft",
			invoiceNo: null,
			primaryDocumentNo: "Draft",
			receiptNo: "Draft",
		})
		const document = (
			await db.query<{ no: string }>(
				`SELECT snapshot->'receipt'->>'documentNo' AS no FROM transaction_documents WHERE invoice_id = $1`,
				[saved.json.id]
			)
		).rows
		expect(document).toEqual([{ no: "" }])
		expect(await nextNumber()).toBe(next)

		// An invoice created and posted afterwards takes the number first.
		const direct = await api.call("POST", INVOICES, payload(new Date().toISOString()))
		expect(direct.status).toBe(200)
		expect(BigInt((await invoice(direct.json.id)).series_number!)).toBe(next)

		const posted = await post(saved.json.id)
		expect(posted.status).not.toBe("draft")
		expect(BigInt(posted.series_number!)).toBe(next + 1n)
		expect((await post(saved.json.id)).invoice_no).toBe(posted.invoice_no)
		expect(await nextNumber()).toBe(next + 2n)
	})

	it("two drafts posted at the same time get two different numbers", async () => {
		const next = await nextNumber()
		const drafts = [await sync(draft(30)), await sync(draft(20))]
		const posted = await Promise.all(drafts.map(saved => post(saved.recordId)))
		expect(posted.map(row => BigInt(row.series_number!)).sort()).toEqual([next, next + 1n])
	})

	it("a number an older draft still holds is hidden, and the next posting uses it", async () => {
		const api = await staff()
		const next = await nextNumber()
		const held = await sync(draft(50))
		// As a draft saved before numbers were given at posting: it took a number.
		const taken = (
			await db.query<{ prefix: string; next_no: string; code: string; digits: number }>(
				`SELECT s.prefix, s.next_no, b.series_code AS code, c.invoice_number_digits AS digits
				 FROM branch_document_series s JOIN branches b ON b.id = $2 AND b.company_id = s.company_id
				 JOIN companies c ON c.id = s.company_id
				 WHERE s.company_id = $1 AND s.document_type = 'sales_invoice' AND s.is_active
					AND s.branch_code IN (b.series_code, lpad(b.series_code, 5, '0'))`,
				[company, branch]
			)
		).rows[0]!
		const number = `${taken.prefix.trim()}${taken.next_no.padStart(taken.digits ?? 12, "0")}`
		await db.query(
			`UPDATE sales_invoice SET invoice_no = $2, receipt_no = $3, series_number = $4 WHERE id = $1`,
			[Number(held.recordId), number, `${taken.code}-${number}`, taken.next_no]
		)
		await db.query(
			`UPDATE branch_document_series s SET next_no = next_no + 1 FROM branches b
			 WHERE b.id = $2 AND s.company_id = $1 AND s.document_type = 'sales_invoice' AND s.is_active
				AND s.branch_code IN (b.series_code, lpad(b.series_code, 5, '0'))`,
			[company, branch]
		)

		const shown = await api.call("GET", `${INVOICES}/${held.recordId}`)
		expect(shown.status).toBe(200)
		expect(shown.json).toMatchObject({ invoiceNo: null, receiptNo: "Draft" })
		const list = `${INVOICES}?companyId=${company}&search=${number}`
		for (const query of [list, `${list}&limit=20&offset=0`]) {
			const found = await api.call("GET", query)
			expect(found.status).toBe(200)
			expect(found.json.map((row: { id: number }) => row.id)).not.toContain(Number(held.recordId))
		}

		// Created later, posted first: no number is skipped.
		const direct = await api.call("POST", INVOICES, payload(new Date().toISOString()))
		expect(direct.status).toBe(200)
		expect(direct.json.invoiceNo).toBe(number)
		const draftAfter = await invoice(held.recordId)
		expect(draftAfter.status).toBe("draft")
		const posted = await post(held.recordId)
		expect(BigInt(posted.series_number!)).toBe(next + 1n)
		expect(await nextNumber()).toBe(next + 2n)
		const audit = await db.query(
			`SELECT 1 FROM audit_logs WHERE company_id = $1 AND entity_name = 'Draft invoice number' AND entity_id = $2`,
			[company, held.recordId]
		)
		expect(audit.rowCount).toBe(1)
	})
})
