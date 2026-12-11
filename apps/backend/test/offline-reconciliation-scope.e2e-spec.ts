/**
 * OFF-6 (M26, G04, P15): offline number history and reconciliation in the
 * caller's branch scope.
 *
 * - Assigned-branch staff read only their branch's reconciliation rows and
 *   notices; another branch's notice PDF is not found.
 * - Administrators see the same company-wide results as before OFF-6.
 * - New reservations stay gated (409), whoever asks.
 * - A user without the page grants gets 403 on each read, audited once.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`);
 * the database is thrown away.
 */
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const ADMIN = "admin@north.demo.quanby.example"
const STAFF = "branch-1@north.demo.quanby.example"
const GRANTS = [
	"/accounting/sales-invoice",
	"/accounting/offline-reconciliation",
	"/accounting/offline-official-numbers",
	"/accounting/manual-invoices",
	"/accounting/reports/invoices-issued-during-downtime",
]

describe("Offline numbers and reconciliation scope (OFF-6, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	const tag = Date.now().toString(36).toUpperCase()
	let admin: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let staff: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let company = ""
	let staffId = ""
	let staffBranch = 0
	let otherBranch = 0
	const invoice: Record<"own" | "other", number> = { own: 0, other: 0 }
	const notice: Record<"own" | "other", number> = { own: 0, other: 0 }

	const adminHeaders = (branch: number | "all") => ({
		"x-workspace-user-id": admin.user.id,
		"x-workspace-company-id": company,
		"x-workspace-branch-id": String(branch),
	})
	const staffHeaders = () => ({
		"x-workspace-user-id": staffId,
		"x-workspace-company-id": company,
		"x-workspace-branch-id": String(staffBranch),
	})
	const maxAuditId = async () =>
		Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)

	async function offlineInvoice(branchId: number, key: string) {
		const id = (
			await db.query<{ id: number }>(
				`INSERT INTO sales_invoice (company_id, branch_id, receipt_no, transaction_no, invoice_no,
				   status, transaction_date, gross_amount, net_amount, offline_idempotency_key,
				   offline_provisional_number, final_number, client_device_id, server_received_at,
				   offline_device_created_at)
				 VALUES ($1, $2, $3, $4, $5, 'draft', now(), '112.00', '112.00', $6, $7, $8, 'device-off6',
				   now(), now() - interval '1 hour') RETURNING id`,
				[
					company,
					branchId,
					`R-${key}`,
					`OFFLINE-${key}`,
					`INV-${key}`,
					key,
					`OFF-${key}`,
					`FN-${key}`,
				]
			)
		).rows[0]!.id
		const noticeId = (
			await db.query<{ id: number }>(
				`INSERT INTO offline_sync_adjustment_notices (company_id, document_no, sales_invoice_id,
				   idempotency_key, provisional_number, final_number, offline_created_at, synced_at, reason,
				   device_id, outcome)
				 VALUES ($1, $2, $3, $4, $5, $6, now() - interval '1 hour', now(), 'renumbered',
				   'device-off6', 'renumbered') RETURNING id`,
				[company, `OSAN-${key}`, id, key, `OFF-${key}`, `FN-${key}`]
			)
		).rows[0]!.id
		return { id, noticeId }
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
		otherBranch = (
			await db.query<{ id: number }>(
				"SELECT id FROM branches WHERE company_id = $1 AND id <> $2 AND is_active ORDER BY id LIMIT 1",
				[company, staffBranch]
			)
		).rows[0]!.id
		const own = await offlineInvoice(staffBranch, `OWN${tag}`)
		const other = await offlineInvoice(otherBranch, `OTH${tag}`)
		invoice.own = own.id
		invoice.other = other.id
		notice.own = own.noticeId
		notice.other = other.noticeId
		staff = await backend.signIn(demoAccount(STAFF))
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("staff see only their branch's mappings and notices; administrators see the company", async () => {
		const mine = await staff.call(
			"GET",
			"/einvoice/offline-reconciliation",
			undefined,
			staffHeaders()
		)
		expect(mine.status).toBe(200)
		const ids = (mine.json.invoices as any[]).map(r => r.id)
		expect(ids).toContain(invoice.own)
		expect(ids).not.toContain(invoice.other)
		const notices = (mine.json.notices as any[]).map(r => r.id)
		expect(notices).toContain(notice.own)
		expect(notices).not.toContain(notice.other)
		// Original serials are returned unchanged.
		expect((mine.json.invoices as any[]).find(r => r.id === invoice.own)).toMatchObject({
			provisionalNumber: `OFF-OWN${tag}`,
			finalNumber: `FN-OWN${tag}`,
		})

		const ownPdf = await staff.call(
			"GET",
			`/einvoice/offline-sync-notices/${notice.own}/pdf`,
			undefined,
			staffHeaders()
		)
		expect(ownPdf.status).toBe(200)
		const otherPdf = await staff.call(
			"GET",
			`/einvoice/offline-sync-notices/${notice.other}/pdf`,
			undefined,
			staffHeaders()
		)
		expect(otherPdf.status).toBe(404)

		for (const branch of ["all", otherBranch] as const) {
			const company = await admin.call(
				"GET",
				"/einvoice/offline-reconciliation",
				undefined,
				adminHeaders(branch)
			)
			expect(company.status).toBe(200)
			const all = (company.json.invoices as any[]).map(r => r.id)
			expect(all).toEqual(expect.arrayContaining([invoice.own, invoice.other]))
			expect((company.json.notices as any[]).map(r => r.id)).toEqual(
				expect.arrayContaining([notice.own, notice.other])
			)
		}
		const blocks = await staff.call("GET", "/einvoice/offline-blocks", undefined, staffHeaders())
		expect(blocks.status).toBe(200)
	})

	it("a new reservation stays gated", async () => {
		const reserve = await admin.call(
			"POST",
			"/einvoice/offline-blocks",
			{ deviceId: `device-${tag}`, branchCode: "00000", documentType: "sales_invoice", size: 10 },
			adminHeaders("all")
		)
		expect(reserve.status).toBe(409)
	})

	it("without the grants each read is 403 and audited once", async () => {
		await db.query(
			`DELETE FROM user_page_access WHERE user_id = $1 AND route_path = ANY($2::text[])`,
			[staffId, GRANTS]
		)
		const before = await maxAuditId()
		const reads = [
			"/einvoice/offline-blocks",
			"/einvoice/offline-reconciliation",
			`/einvoice/offline-sync-notices/${notice.own}/pdf`,
		]
		for (const route of reads) {
			const refused = await staff.call("GET", route, undefined, staffHeaders())
			expect(refused.status).toBe(403)
			expect(JSON.stringify(refused.json ?? {})).not.toContain(`FN-OWN${tag}`)
		}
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
				entity_name: "Offline number blocks",
				path: "/api/v1/einvoice/offline-blocks",
			},
			{
				user_id: staffId,
				module: "offline-reconciliation",
				entity_name: "Offline reconciliation",
				path: "/api/v1/einvoice/offline-reconciliation",
			},
			{
				user_id: staffId,
				module: "offline-reconciliation",
				entity_name: "Offline sync adjustment notice",
				path: `/api/v1/einvoice/offline-sync-notices/${notice.own}/pdf`,
			},
		])
	})
})
