/**
 * RON-421: a saved invoice PDF shows its permits and its approved series.
 *
 * For a head-office invoice and a branch invoice: the draft shows the series it
 * will use and no QR, the posted invoice shows the same series and a QR, and the
 * preview and the buyer's copy name the same series as the saved PDF. A branch
 * never shows the head office's range or loose-leaf permit.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`);
 * the database is thrown away.
 */
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const INVOICES = "/sales-invoice-official-receipt/invoices"
const PAGES = ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"]

describe("Permits and approved series on the saved invoice PDF (RON-421, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		const company = `(SELECT company_id FROM users WHERE email = 'branch-1@north.demo.quanby.example')`
		await db.query(
			`UPDATE companies SET e_invoice_permit_no = 'EI-421', e_invoice_permit_issued_at = '2026-02-03',
				e_invoice_permit_valid_until = '2031-02-02' WHERE id = ${company}`
		)
		await db.query(
			`UPDATE document_series SET loose_leaf_permit_no = 'LL-421', loose_leaf_permit_issued_at = '2026-01-05'
			 WHERE company_id = ${company} AND is_primary`
		)
		await backend.start()
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	const saved = async (id: number, event: string) =>
		(
			await db.query<{ receipt: Record<string, any> }>(
				`SELECT snapshot->'receipt' AS receipt FROM transaction_documents
				 WHERE invoice_id = $1 AND kind = 'invoice' AND event = $2`,
				[id, event]
			)
		).rows[0]!.receipt

	it.each([
		["head office", "head-office@north.demo.quanby.example"],
		["branch", "branch-1@north.demo.quanby.example"],
	])("%s: draft, posted, preview and buyer copy agree", async (office, email) => {
		const account = (
			await db.query<{ id: string; company_id: string; branch_id: number; head: boolean }>(
				`SELECT u.id, u.company_id, u.branch_id, b.is_head_office AS head
				 FROM users u JOIN branches b ON b.id = u.branch_id WHERE u.email = $1`,
				[email]
			)
		).rows[0]!
		expect(account.head).toBe(office === "head office")
		await db.query(
			`INSERT INTO user_page_access (user_id, route_path) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING`,
			[account.id, PAGES]
		)
		const digits = Number(
			(
				await db.query("SELECT invoice_number_digits AS digits FROM companies WHERE id = $1", [
					account.company_id,
				])
			).rows[0].digits
		)
		const series = (
			await db.query<{ prefix: string; start_no: string; end_no: string }>(
				account.head
					? `SELECT '' AS prefix, start_no, end_no FROM document_series
					   WHERE company_id = $1 AND is_primary AND is_active AND status = 'active'
						AND document_type IN ('sales_invoice', 'invoice') AND $2::int IS NOT NULL
					   ORDER BY (document_type = 'sales_invoice') DESC, created_at LIMIT 1`
					: `SELECT s.prefix, s.start_no, s.end_no FROM branch_document_series s
					   JOIN branches b ON b.id = $2 AND b.company_id = s.company_id
					   WHERE s.company_id = $1 AND s.document_type = 'sales_invoice' AND s.is_active
						AND s.branch_code IN (b.series_code, lpad(b.series_code, 5, '0'))`,
				[account.company_id, account.branch_id]
			)
		).rows[0]!
		const show = (serial: string) => `${series.prefix.trim()}${serial.padStart(digits, "0")}`
		const range = `${show(series.start_no)} to ${show(series.end_no)}`
		const footer = {
			approvedInclusiveSeries: range,
			eInvoicePermitNo: "EI-421",
			eInvoicePermitIssuedAt: "2026-02-03",
			eInvoicePermitValidUntil: "2031-02-02",
			looseLeafPermitNo: account.head ? "LL-421" : "",
			looseLeafPermitIssuedAt: account.head ? "2026-01-05" : "",
		}

		const one = async (text: string) =>
			(await db.query<{ id: number }>(text, [account.company_id])).rows[0]!.id
		const api = await backend.signIn(demoAccount(email))
		const draft = await api.call("POST", INVOICES, {
			companyId: account.company_id,
			branchId: account.branch_id,
			customerId: await one(
				"SELECT id FROM customers WHERE company_id = $1 AND customer_no = 'DEMO-CUSTOMER'"
			),
			transactionDate: new Date().toISOString().slice(0, 10),
			salesType: "cash",
			saveAsDraft: true,
			lineItems: [
				{
					description: "RON-421 item",
					quantity: "1",
					unitPrice: "100.00",
					vatInclusive: true,
					taxConfigId: await one(
						"SELECT id FROM tax_configurations WHERE company_id = $1 AND code = 'VAT12'"
					),
				},
			],
		})
		expect(draft.status).toBe(200)
		const id = draft.json.id as number
		const draftCopy = await saved(id, "draft_created")
		expect(draftCopy).toMatchObject({ ...footer, documentNo: "", isDraft: true })
		expect(draftCopy.invoiceQrUrl).toBeUndefined()
		const preview = await api.call("GET", `${INVOICES}/${id}/preview`)
		expect(preview.status).toBe(200)
		expect(preview.json).toMatchObject({
			approvedInclusiveSeries: range,
			eInvoicePermitIssuedAt: "2026-02-03",
			looseLeafPermitNo: footer.looseLeafPermitNo,
		})

		const posted = await api.call("POST", `${INVOICES}/${id}/post`, { id })
		expect(posted.status).toBe(200)
		const issued = await saved(id, "invoice_posted")
		expect(issued).toMatchObject({ ...footer, documentNo: posted.json.invoiceNo, isDraft: false })
		expect(issued.invoiceQrUrl).toMatch(new RegExp(`^${backend.origin}/buyer-invoice/`))
		expect((await api.call("GET", `${INVOICES}/${id}/preview`)).json.approvedInclusiveSeries).toBe(
			range
		)
		// The printed QR opens the invoice without a session, with the same footer.
		const token = issued.invoiceQrUrl.split("/").pop()
		const buyer = await fetch(`${backend.base}/api/v1/einvoice/buyer/${token}`)
		expect(buyer.status).toBe(200)
		const body = await buyer.text()
		expect(body).toContain(range)
		expect(body).toContain("EI-421")
		// The draft's own copy is kept as it was saved.
		expect(await saved(id, "draft_created")).toEqual(draftCopy)
	})
})
