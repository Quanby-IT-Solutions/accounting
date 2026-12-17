/**
 * The created and posted times of an invoice (owner, 2026-12-17). Numbers
 * follow the posting time and an issued number is never changed, so the answer
 * says when the phone captured an offline invoice beside when it was posted.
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

describe("Invoice created and posted times (e2e)", () => {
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
				description: "Times item",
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
	const post = async (id: number | string) => {
		const answer = await (await staff()).call("POST", `${INVOICES}/${id}/post`, { id: Number(id) })
		expect(answer.status).toBe(200)
	}
	const read = async (id: number | string) => {
		const answer = await (await staff()).call("GET", `${INVOICES}/${id}`)
		expect(answer.status).toBe(200)
		return answer.json as {
			createdAt: string
			postedAt: string | null
			offlineCreatedAt: string | null
		}
	}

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

	it("answers the phone's creation time, and an issued number never moves", async () => {
		// A is made offline first; B is made and posted online before A syncs.
		const offline = draft(600)
		const online = await (await staff()).call("POST", INVOICES, payload(new Date().toISOString()))
		expect(online.status).toBe(200)
		const issued = await invoice(online.json.id)

		const synced = await sync(offline)
		const waiting = await read(synced.recordId)
		expect(waiting.offlineCreatedAt).toBe(offline.createdAt)
		expect(Date.parse(waiting.createdAt)).toBeGreaterThan(Date.parse(offline.createdAt))
		expect(waiting.postedAt).toBeNull()

		await post(synced.recordId)
		expect((await read(synced.recordId)).postedAt).not.toBeNull()
		const later = await invoice(synced.recordId)
		expect(BigInt(later.series_number!)).toBe(BigInt(issued.series_number!) + 1n)
		expect(await invoice(online.json.id)).toEqual(issued)
		// Made online: no phone time.
		expect((await read(online.json.id)).offlineCreatedAt).toBeNull()
	}, 120_000)
})
