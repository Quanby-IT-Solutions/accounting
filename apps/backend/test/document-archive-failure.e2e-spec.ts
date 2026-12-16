/**
 * RON-422: saved PDFs that fail, on the real backend.
 *
 * Posting prepares the issued copy itself. The draft and payment copies wait for
 * the server that runs background jobs, so a second server on the same database
 * without a working Chromium fails those two while the issued copy is ready.
 * The failure is logged with its step and reason, and stored on the document.
 * Once a healthy server takes the jobs, every copy is ready, and neither the
 * failure nor a retry posts the invoice or records the payment again.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`);
 * the database is thrown away.
 */
import { randomUUID } from "node:crypto"
import path from "node:path"
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const STAFF = "branch-1@north.demo.quanby.example"
const INVOICES = "/sales-invoice-official-receipt/invoices"

describe("Saved PDF failures (RON-422, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const app = new HarnessBackend()
	const jobs = new HarnessBackend()
	const background = (extra: Record<string, string> = {}) =>
		jobs.start(undefined, {
			BACKGROUND_JOBS_ENABLED: "true",
			// Both servers read and write the same file storage.
			LOCAL_STORAGE_PATH: app.storage,
			...extra,
		})
	let api: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let company = ""
	let payload: Record<string, unknown> = {}

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		const user = (
			await db.query<{ id: string; company_id: string; branch_id: number }>(
				"SELECT id, company_id, branch_id FROM users WHERE email = $1",
				[STAFF]
			)
		).rows[0]!
		company = user.company_id
		await db.query(
			`INSERT INTO user_page_access (user_id, route_path) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING`,
			[user.id, ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"]]
		)
		// Documents other suites left behind are not this suite's queue.
		await db.query(
			"UPDATE transaction_documents SET next_attempt_at = now() + interval '1 day' WHERE status <> 'ready'"
		)
		const id = async (text: string) => (await db.query<{ id: number }>(text, [company])).rows[0]!.id
		payload = {
			companyId: company,
			branchId: user.branch_id,
			customerId: await id(
				"SELECT id FROM customers WHERE company_id = $1 AND customer_no = 'DEMO-CUSTOMER'"
			),
			transactionDate: new Date().toISOString().slice(0, 10),
			saveAsDraft: true,
			lineItems: [
				{
					description: "RON-422 item",
					quantity: "1",
					unitPrice: "100.00",
					vatInclusive: true,
					taxConfigId: await id(
						"SELECT id FROM tax_configurations WHERE company_id = $1 AND code = 'VAT12'"
					),
				},
			],
		}
		await app.start()
		api = await app.signIn(demoAccount(STAFF))
	}, 600_000)

	afterAll(async () => {
		await jobs.dispose()
		await app.dispose()
		await db.end()
	})

	const post = async (salesType: "cash" | "credit") => {
		const draft = await api.call("POST", INVOICES, { ...payload, salesType })
		expect(draft.status).toBe(200)
		const posted = await api.call("POST", `${INVOICES}/${draft.json.id}/post`, {
			id: draft.json.id,
		})
		expect(posted.status).toBe(200)
		return draft.json.id as number
	}
	const documents = async (invoice: number) =>
		(
			await db.query<{ id: string; copy: string; status: string; error: string | null }>(
				`SELECT id, kind || ':' || event AS copy, status, last_error_code AS error
				 FROM transaction_documents WHERE invoice_id = $1 ORDER BY copy`,
				[invoice]
			)
		).rows
	/** Everything a repeated posting or payment would change. */
	const books = async (invoice: number) =>
		(
			await db.query(
				`SELECT i.invoice_no, i.status::text, i.net_amount, i.balance_due, i.amount_paid,
					(SELECT count(*) FROM sales_invoice WHERE company_id = i.company_id) AS invoices,
					(SELECT count(*) FROM sales_payments WHERE sales_invoice_id = i.id) AS payments,
					(SELECT count(*) FROM journal_batches WHERE company_id = i.company_id) AS journals
				 FROM sales_invoice i WHERE i.id = $1`,
				[invoice]
			)
		).rows[0]
	const until = async (check: () => Promise<boolean>) => {
		const deadline = Date.now() + 150_000
		while (Date.now() < deadline) {
			if (await check()) return
			await new Promise(resolve => setTimeout(resolve, 1000))
		}
		throw new Error("the saved PDFs did not settle in time")
	}

	it("a second server without Chromium fails the draft and payment copies; a retry is safe", async () => {
		const invoice = await post("cash")
		const before = await books(invoice)
		expect(await documents(invoice)).toEqual([
			expect.objectContaining({ copy: "invoice:draft_created", status: "pending", error: null }),
			expect.objectContaining({ copy: "invoice:invoice_posted", status: "ready" }),
			...(await documents(invoice))
				.filter(row => row.copy.endsWith("payment_recorded"))
				.map(row => expect.objectContaining({ id: row.id, status: "pending", error: null })),
		])

		await background({
			INVOICE_PDF_CHROMIUM_EXECUTABLE_PATH: path.join(app.storage, "no-such-browser"),
		})
		const waiting = async () =>
			(await documents(invoice)).filter(row => row.copy !== "invoice:invoice_posted")
		await until(async () => (await waiting()).every(row => row.error !== null))
		for (const row of await waiting())
			expect(row).toMatchObject({ status: "pending", error: "PDF_BROWSER_UNAVAILABLE" })
		const lines = jobs.logs.filter(line => line.includes("Saved PDF failed"))
		expect(lines.length).toBeGreaterThan(0)
		for (const line of lines) {
			expect(line).toContain("step=render reason=PDF_BROWSER_UNAVAILABLE")
			expect(line).not.toContain(company)
			expect(line).not.toContain(before!.invoice_no)
		}
		expect(jobs.logs.some(line => line.includes("Saved PDF background jobs are on"))).toBe(true)
		expect(app.logs.some(line => line.includes("Saved PDF background jobs are off"))).toBe(true)
		await jobs.stop()

		// The person retries on the healthy server, without waiting for the back-off.
		for (const row of await waiting()) {
			const retried = await api.call(
				"POST",
				`/accounting/documents/${row.id}/retry`,
				{},
				{ "idempotency-key": randomUUID() }
			)
			expect(retried.status).toBe(201)
			expect(retried.json).toEqual({ status: "ready" })
		}
		expect((await documents(invoice)).every(row => row.status === "ready" && !row.error)).toBe(true)
		expect(await books(invoice)).toEqual(before)
	}, 300_000)

	it("posting a cash sale and a charge sale leaves every PDF ready", async () => {
		const earlier = jobs.logs.length
		await background()
		const invoices = [await post("cash"), await post("credit")]
		const before = await Promise.all(invoices.map(books))
		const all = async () => (await Promise.all(invoices.map(documents))).flat()
		await until(async () => (await all()).every(row => row.status === "ready"))
		expect((await all()).filter(row => row.error)).toEqual([])
		expect(jobs.logs.slice(earlier).filter(line => line.includes("Saved PDF failed"))).toEqual([])
		expect(await Promise.all(invoices.map(books))).toEqual(before)
	}, 300_000)
})
