/**
 * DLV-1 (P14, P15): create a buyer link from a native client.
 *
 * The North administrator issues an invoice and creates a buyer link through
 * `einvoiceFunctional.createBuyerLink` (`POST /einvoice/buyer-link`): the
 * answer is the link and its stored date, a hundred years ahead (links do not
 * expire). Only the token's hash is kept (`buyer_invoice_links.token_hash`); no idempotency receipt holds
 * the token, because the app sends this write without an `Idempotency-Key`
 * (write register: not replay-safe, never resent). Two creations make two
 * different links. A draft cannot be shared. Branch staff without the
 * invoice grants (no `invoice.delivery.send`) who force a creation get 403,
 * audited once in `audit_logs` (module `sales-invoice`).
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`);
 * the database is thrown away.
 */
import { createHash } from "node:crypto"
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const ADMIN = "admin@north.demo.quanby.example"
const STAFF = "branch-1@north.demo.quanby.example"
const DAY = 24 * 60 * 60 * 1000

describe("Buyer link creation (DLV-1, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let firstAuditId = 0
	let company = ""
	let invoiceId = 0
	let draftId = 0
	let admin: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let workspace: Record<string, string> = {}

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		firstAuditId = Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)
		await backend.start()
		admin = await backend.signIn(demoAccount(ADMIN))
		company = admin.user.companyId
		const branches = await admin.call("GET", "/branch-workspaces")
		const head = branches.json.branches.find((branch: any) => branch.isHeadOffice)
		workspace = {
			"x-workspace-user-id": admin.user.id,
			"x-workspace-company-id": company,
			"x-workspace-branch-id": String(head.id),
		}
		const [vat] = (
			await db.query<{ id: number }>(
				`SELECT id FROM tax_configurations WHERE company_id = $1 AND code = 'VAT12'`,
				[company]
			)
		).rows
		const [customer] = (
			await db.query<{ id: number }>(
				`SELECT id FROM customers WHERE company_id = $1 AND customer_no = 'DEMO-CUSTOMER'`,
				[company]
			)
		).rows
		const created = await admin.call(
			"POST",
			"/sales-invoice-official-receipt/invoices",
			{
				companyId: company,
				customerId: customer!.id,
				transactionDate: new Date().toISOString().slice(0, 10),
				lineItems: [
					{ description: "DLV1E2E item", quantity: "1", unitPrice: "560.00", taxConfigId: vat!.id },
				],
			},
			workspace
		)
		expect(created.status).toBeLessThan(300)
		invoiceId = created.json.id
		const suffix = Date.now().toString(36)
		draftId = (
			await db.query<{ id: number }>(
				`INSERT INTO sales_invoice (company_id, branch_id, receipt_no, transaction_no, status, transaction_date)
				 VALUES ($1, $2, $3, $4, 'draft', now()) RETURNING id`,
				[company, head.id, `R-DLV1D-${suffix}`, `T-DLV1D-${suffix}`]
			)
		).rows[0]!.id
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	const tokenOf = (url: string) => /\/buyer-invoice\/([^/?#]+)$/.exec(url)?.[1] ?? ""

	it("returns the link and no practical expiry; only the token's hash is kept", async () => {
		const before = Date.now()
		const link = await admin.call("POST", "/einvoice/buyer-link", { id: invoiceId }, workspace)
		expect(link.status).toBe(200)
		expect(Object.keys(link.json).sort()).toEqual([
			"buyerQrUrl",
			"buyerUrl",
			"expiresAt",
			"invoiceNo",
		])
		const token = tokenOf(link.json.buyerUrl)
		expect(token.length).toBeGreaterThan(20)
		const expires = Date.parse(link.json.expiresAt)
		expect(expires - before).toBeGreaterThan(36_525 * DAY - 60_000)
		expect(expires - before).toBeLessThan(36_525 * DAY + 60_000)

		const stored = await db.query<{ token_hash: string }>(
			"SELECT token_hash FROM buyer_invoice_links WHERE sales_invoice_id = $1",
			[invoiceId]
		)
		// The link and its QR each keep one hash.
		const hashes = stored.rows.map(row => row.token_hash)
		expect(hashes).toHaveLength(2)
		expect(hashes.join()).not.toContain(token)
		expect(hashes).toContain(createHash("sha256").update(token).digest("hex"))
		// Sent without an Idempotency-Key: no receipt holds the token.
		const receipts = await db.query(
			"SELECT 1 FROM gam_page_collections WHERE payload::text LIKE $1",
			[`%${token}%`]
		)
		expect(receipts.rows).toHaveLength(0)
	})

	it("is not replay-safe by design: a second creation is a second, different link", async () => {
		const first = await admin.call("POST", "/einvoice/buyer-link", { id: invoiceId }, workspace)
		const second = await admin.call("POST", "/einvoice/buyer-link", { id: invoiceId }, workspace)
		expect(first.status).toBe(200)
		expect(second.status).toBe(200)
		expect(tokenOf(first.json.buyerUrl)).not.toBe(tokenOf(second.json.buyerUrl))
	})

	it("a draft cannot be shared", async () => {
		const refused = await admin.call("POST", "/einvoice/buyer-link", { id: draftId }, workspace)
		expect(refused.status).toBeGreaterThanOrEqual(400)
		expect(refused.status).toBeLessThan(500)
		expect(JSON.stringify(refused.json ?? {})).not.toContain("buyer-invoice/")
	})

	it("without the invoice grants a forced creation is refused with 403, audited once", async () => {
		const staff = (
			await db.query<{ id: string; company_id: string; is_admin: boolean }>(
				`SELECT id, company_id, "isAdmin" AS is_admin FROM users WHERE email = $1`,
				[STAFF]
			)
		).rows[0]!
		expect(staff.is_admin).toBe(false)
		await db.query(
			`DELETE FROM user_page_access WHERE user_id = $1 AND route_path = ANY($2::text[])`,
			[staff.id, ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"]]
		)
		const links = Number(
			(await db.query("SELECT count(*) AS n FROM buyer_invoice_links")).rows[0].n
		)
		const client = await backend.signIn(demoAccount(STAFF))
		const refused = await client.call("POST", "/einvoice/buyer-link", { id: invoiceId })
		expect(refused.status).toBe(403)
		expect(JSON.stringify(refused.json ?? {})).not.toContain("buyer-invoice/")
		expect(
			Number((await db.query("SELECT count(*) AS n FROM buyer_invoice_links")).rows[0].n)
		).toBe(links)

		const rows = (
			await db.query<{ company_id: string; module: string; new_values: Record<string, unknown> }>(
				`SELECT company_id, module, new_values FROM audit_logs
				 WHERE user_id = $1 AND id > $2 AND new_values->>'path' = '/api/v1/einvoice/buyer-link'
				 ORDER BY id`,
				[staff.id, firstAuditId]
			)
		).rows
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({ company_id: staff.company_id, module: "sales-invoice" })
		expect(rows[0]!.new_values).toMatchObject({
			outcome: "denied",
			status: 403,
			method: "POST",
			requiredPages: ["/accounting/sales-invoice"],
		})
	})

	it("logs no errors while running", () => {
		expect(backend.logs.filter(line => /\bERROR\b/.test(line))).toEqual([])
	})
})
