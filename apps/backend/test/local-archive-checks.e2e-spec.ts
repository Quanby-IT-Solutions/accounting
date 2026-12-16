/**
 * RON-365 (G04, P15): issued invoices checked against their saved archives,
 * outside `bir-eis`.
 *
 * - The findings equal the LOCAL_ARCHIVE_* findings of the web's
 *   `GET /bir-eis/reconciliation` for the same invoices, and nothing about a
 *   retained certification record is returned.
 * - Assigned-branch staff read only their branch; an administrator in All
 *   branches reads the company.
 * - Either invoice grant opens it. The reconciliation grant alone is 403,
 *   audited once.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`);
 * the database is thrown away.
 */
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const ADMIN = "admin@north.demo.quanby.example"
const STAFF = "branch-1@north.demo.quanby.example"
const ROUTE = "/einvoice/local-archive-checks"
const INVOICE_GRANTS = ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"]

type Check = { invoiceId: number; invoiceNo: string; invoiceStatus: string; issues: string[] }

describe("Local archive checks (RON-365, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	const tag = Date.now().toString(36).toUpperCase()
	let admin: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let staff: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let company = ""
	let staffId = ""
	let staffBranch = 0
	let own = 0
	let other = 0
	let retained = 0

	const headers = (userId: string, branch: number | "all") => ({
		"x-workspace-user-id": userId,
		"x-workspace-company-id": company,
		"x-workspace-branch-id": String(branch),
	})
	const asStaff = (route: string) =>
		staff.call("GET", route, undefined, headers(staffId, staffBranch))
	const asAdmin = (route: string) =>
		admin.call("GET", route, undefined, headers(admin.user.id, "all"))

	async function issuedInvoice(branchId: number, key: string) {
		return (
			await db.query<{ id: number }>(
				`INSERT INTO sales_invoice (company_id, branch_id, receipt_no, transaction_no, invoice_no,
				   status, transaction_date, gross_amount, net_amount, record_origin)
				 VALUES ($1, $2, $3, $4, $5, 'posted', now(), '112.00', '112.00', 'system_issued')
				 RETURNING id`,
				[company, branchId, `R-${key}`, `T-${key}`, `INV-${key}`]
			)
		).rows[0]!.id
	}

	/** Every page, in the order the server returns them. */
	async function all(call: typeof asAdmin, route: string) {
		const rows: Check[] = []
		let after = ""
		for (let page = 0; page < 200; page++) {
			const answer = await call(`${route}?limit=2${after}`)
			expect(answer.status).toBe(200)
			rows.push(...(answer.json.rows as Check[]))
			if (!answer.json.hasMore) return rows
			after = `&afterInvoiceId=${answer.json.nextAfterInvoiceId}`
		}
		throw new Error("The pages never ended")
	}

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start()
		admin = await backend.signIn(demoAccount(ADMIN))
		company = admin.user.companyId
		const row = (
			await db.query<{ id: string; branch_id: number }>(
				"SELECT id, branch_id FROM users WHERE email = $1",
				[STAFF]
			)
		).rows[0]!
		staffId = row.id
		staffBranch = row.branch_id
		const otherBranch = (
			await db.query<{ id: number }>(
				"SELECT id FROM branches WHERE company_id = $1 AND id <> $2 AND is_active ORDER BY id LIMIT 1",
				[company, staffBranch]
			)
		).rows[0]!.id
		own = await issuedInvoice(staffBranch, `OWN${tag}`)
		other = await issuedInvoice(otherBranch, `OTH${tag}`)
		retained = await issuedInvoice(staffBranch, `RET${tag}`)
		await db.query(
			`INSERT INTO public.eis_submissions (id, company_id, invoice_id, document_no, status,
			   snapshot, payload_hash)
			 VALUES (gen_random_uuid(), $1, $2, $3, 'needs_review', '{}'::jsonb, repeat('a', 64))`,
			[company, retained, `INV-RET${tag}`]
		)
		staff = await backend.signIn(demoAccount(STAFF))
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("returns the web's local findings and no certification evidence", async () => {
		const checks = await all(asAdmin, ROUTE)
		const web = await all(asAdmin, "/bir-eis/reconciliation")
		expect(checks.find(row => row.invoiceId === retained)).toEqual({
			invoiceId: retained,
			invoiceNo: `INV-RET${tag}`,
			invoiceStatus: "posted",
			issues: ["LOCAL_ARCHIVE_MISSING"],
		})
		expect(web.find(row => row.invoiceId === retained)!.issues).toEqual(
			expect.arrayContaining(["LOCAL_ARCHIVE_MISSING", "RETAINED_INCOMPLETE"])
		)
		for (const row of checks)
			expect(row.issues).toEqual(
				web
					.find(candidate => candidate.invoiceId === row.invoiceId)!
					.issues.filter(issue => issue.startsWith("LOCAL_ARCHIVE_"))
			)
		expect(JSON.stringify(checks)).not.toMatch(/RETAINED|LOCAL_INVOICE_MISSING|needs_review/)
	})

	it("staff read only their branch; an administrator reads the company", async () => {
		const mine = (await all(asStaff, ROUTE)).map(row => row.invoiceId)
		expect(mine).toEqual(expect.arrayContaining([own, retained]))
		expect(mine).not.toContain(other)
		const everything = (await all(asAdmin, ROUTE)).map(row => row.invoiceId)
		expect(everything).toEqual(expect.arrayContaining([own, other, retained]))
		expect((await asStaff(`${ROUTE}?limit=51`)).status).toBe(400)
	})

	it("the reconciliation grant alone is refused and audited once", async () => {
		await db.query(
			"DELETE FROM user_page_access WHERE user_id = $1 AND route_path = ANY($2::text[])",
			[staffId, INVOICE_GRANTS]
		)
		await db.query(
			`INSERT INTO user_page_access (user_id, route_path)
			 VALUES ($1, '/accounting/offline-reconciliation') ON CONFLICT DO NOTHING`,
			[staffId]
		)
		const before = Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)
		expect((await asStaff("/einvoice/offline-reconciliation")).status).toBe(200)
		const refused = await asStaff(ROUTE)
		expect(refused.status).toBe(403)
		expect(JSON.stringify(refused.json ?? {})).not.toContain(tag)
		const audits = (
			await db.query<{ user_id: string; module: string; entity_name: string; path: string }>(
				`SELECT user_id, module, entity_name, new_values->>'path' AS path
				 FROM audit_logs WHERE id > $1 AND new_values->>'outcome' = 'denied' ORDER BY id`,
				[before]
			)
		).rows
		expect(audits).toEqual([
			{
				user_id: staffId,
				module: "offline-reconciliation",
				entity_name: "Local archive checks",
				path: `/api/v1${ROUTE}`,
			},
		])
	})
})
