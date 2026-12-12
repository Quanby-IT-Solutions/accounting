/**
 * OFF-7 (M27, G04, P15): the downtime report and its export in the caller's
 * branch scope.
 *
 * - Assigned-branch staff get only their branch's offline and legacy manual
 *   rows; the paper register has no branch column, so none of its rows.
 * - Administrators see today's company-wide result, in All branches and in a
 *   concrete branch.
 * - Totals come from the server; a date-only paper date stays date-only; a
 *   paper record with its source copy is counted once; the CSV export uses
 *   the same filters and rows as the report.
 * - A user without the report grants gets 403 on the report and the export,
 *   audited once each.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`);
 * the database is thrown away.
 */
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const ADMIN = "admin@north.demo.quanby.example"
const STAFF = "branch-1@north.demo.quanby.example"
const REPORT_GRANTS = [
	"/accounting/sales-invoice",
	"/accounting/manual-invoices",
	"/accounting/reports/invoices-issued-during-downtime",
]

const manilaToday = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10)

describe("Downtime report scope (OFF-7, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	const tag = Date.now().toString(36).toUpperCase()
	const today = manilaToday()
	// Yesterday too: legacy `transaction_date` is a timestamp without time zone,
	// so a row seeded with now() (UTC) can fall on the previous Manila day.
	const yesterday = new Date(Date.parse(today) - 86_400_000).toISOString().slice(0, 10)
	const period = `from=${yesterday}&to=${today}`
	let admin: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let staff: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let company = ""
	let staffId = ""
	let staffBranch = 0
	let otherBranch = 0
	let paperId = 0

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
	const serials = (json: any) => (json.rows as any[]).map(r => r.provisionalNumber as string)
	const maxAuditId = async () =>
		Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)

	async function offlineInvoice(branchId: number, key: string) {
		await db.query(
			`INSERT INTO sales_invoice (company_id, branch_id, receipt_no, transaction_no, invoice_no,
			   status, transaction_date, gross_amount, net_amount, vatable_amount, output_vat_amount,
			   offline_idempotency_key, offline_provisional_number, final_number, client_device_id,
			   server_received_at, offline_device_created_at)
			 VALUES ($1, $2, $3, $4, $5, 'draft', now(), '112.00', '112.00', '100.00', '12.00', $6, $7, $8,
			   'device-off7', now(), now())`,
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
	}
	async function legacyManual(branchId: number, key: string) {
		await db.query(
			`INSERT INTO sales_invoice (company_id, branch_id, receipt_no, transaction_no, invoice_no,
			   status, transaction_date, manual_serial, gross_amount, net_amount)
			 VALUES ($1, $2, $3, $4, $5, 'posted', now(), $6, '224.00', '224.00')`,
			[company, branchId, `RM-${key}`, `TM-${key}`, `INVM-${key}`, `MS-${key}`]
		)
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
		await offlineInvoice(staffBranch, `OWN${tag}`)
		await offlineInvoice(otherBranch, `OTH${tag}`)
		await legacyManual(staffBranch, `OWN${tag}`)
		await legacyManual(otherBranch, `OTH${tag}`)
		const recorded = await admin.call(
			"POST",
			"/einvoice/downtime-paper-invoices",
			{
				bookletSerial: `PB-${tag}`,
				issuedDate: today,
				customerName: "OFF7 walk-in",
				vatable: "100.00",
				vat: "12.00",
			},
			adminHeaders("all")
		)
		expect(recorded.status).toBeLessThan(300)
		paperId = recorded.json.id
		staff = await backend.signIn(demoAccount(STAFF))
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("staff get only their branch's rows in report and export; the export matches the report", async () => {
		const report = await staff.call(
			"GET",
			`/einvoice/downtime-invoices?${period}`,
			undefined,
			staffHeaders()
		)
		expect(report.status).toBe(200)
		const mine = serials(report.json)
		expect(mine).toEqual(expect.arrayContaining([`OFF-OWN${tag}`, `MS-OWN${tag}`]))
		expect(mine).not.toContain(`OFF-OTH${tag}`)
		expect(mine).not.toContain(`MS-OTH${tag}`)
		// The paper register has no branch: never attributed to a branch.
		expect(mine).not.toContain(`PB-${tag}`)
		expect((report.json.rows as any[]).some(r => r.paperRecordId)).toBe(false)
		expect(report.json.totals.count).toBe(report.json.rows.length)

		const csv = await staff.call(
			"GET",
			`/einvoice/downtime-invoices/export?${period}&format=csv`,
			undefined,
			staffHeaders()
		)
		expect(csv.status).toBe(200)
		const text = Buffer.from(csv.json.bodyBase64, "base64").toString("utf8")
		for (const serial of mine) expect(text).toContain(serial)
		expect(text).not.toContain(`OFF-OTH${tag}`)
		expect(text).not.toContain(`PB-${tag}`)
		const dataLines = text.split("\r\n").filter(line => /^(OFF|MS|PB)-/.test(line))
		expect(dataLines).toHaveLength(report.json.rows.length)

		const pdf = await staff.call(
			"GET",
			`/einvoice/downtime-invoices/export?${period}&format=pdf`,
			undefined,
			staffHeaders()
		)
		expect(pdf.status).toBe(200)
		expect(Buffer.from(pdf.json.bodyBase64, "base64").subarray(0, 5).toString()).toBe("%PDF-")
	})

	it("administrators see the company as before; date-only stays date-only; a paper record with its copy counts once", async () => {
		for (const branch of ["all", otherBranch] as const) {
			const report = await admin.call(
				"GET",
				`/einvoice/downtime-invoices?${period}`,
				undefined,
				adminHeaders(branch)
			)
			expect(report.status).toBe(200)
			expect(serials(report.json)).toEqual(
				expect.arrayContaining([
					`OFF-OWN${tag}`,
					`OFF-OTH${tag}`,
					`MS-OWN${tag}`,
					`MS-OTH${tag}`,
					`PB-${tag}`,
				])
			)
		}
		const copy = await admin.call(
			"GET",
			`/einvoice/downtime-paper-invoices/${paperId}/copy`,
			undefined,
			adminHeaders("all")
		)
		expect(copy.status).toBe(200)
		const report = await admin.call(
			"GET",
			`/einvoice/downtime-invoices?${period}`,
			undefined,
			adminHeaders("all")
		)
		const paperRows = (report.json.rows as any[]).filter(r => r.provisionalNumber === `PB-${tag}`)
		expect(paperRows).toHaveLength(1)
		expect(paperRows[0].offlineCreatedAt).toBe(today)
		expect(report.json.totals.count).toBe(report.json.rows.length)
	})

	it("without the report grants the report and export are 403, audited once each", async () => {
		await db.query(
			`DELETE FROM user_page_access WHERE user_id = $1 AND route_path = ANY($2::text[])`,
			[staffId, REPORT_GRANTS]
		)
		const before = await maxAuditId()
		for (const route of [
			`/einvoice/downtime-invoices?${period}`,
			`/einvoice/downtime-invoices/export?${period}&format=csv`,
		]) {
			const refused = await staff.call("GET", route, undefined, staffHeaders())
			expect(refused.status).toBe(403)
			expect(JSON.stringify(refused.json ?? {})).not.toContain(`OFF-OWN${tag}`)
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
				module: "manual-invoices",
				entity_name: "Downtime invoice report",
				path: "/api/v1/einvoice/downtime-invoices",
			},
			{
				user_id: staffId,
				module: "manual-invoices",
				entity_name: "Downtime report export",
				path: "/api/v1/einvoice/downtime-invoices/export",
			},
		])
	})
})
