/**
 * The company's taxpayer data export answers the records file and writes its
 * audit row, also on a database without the later tables. Runs only through the harness (`pnpm --filter @repo/e2e-web
 * backend-e2e`); the database is thrown away.
 */
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const ADMIN = "admin@north.demo.quanby.example"

describe("Taxpayer data export (e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start()
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	const audits = async (companyId: string) =>
		(
			await db.query(
				`SELECT 1 FROM audit_logs WHERE company_id = $1 AND module = 'taxpayer-export' AND action = 'export'`,
				[companyId]
			)
		).rowCount

	const exportRecords = async () => {
		const admin = await backend.signIn(demoAccount(ADMIN))
		const answer = await admin.call("POST", "/taxpayer-export?mode=records", undefined, {
			"x-workspace-user-id": admin.user.id,
			"x-workspace-company-id": admin.user.companyId,
			"x-workspace-branch-id": "all",
		})
		expect(answer.status).toBe(200)
		expect(answer.json.manifest).toMatchObject({ companyId: admin.user.companyId, mode: "records" })
		expect(answer.json.data.company).toHaveLength(1)
		return { manifest: answer.json.manifest, data: answer.json.data, company: admin.user.companyId }
	}

	it("exports the invoice records and audits the export", async () => {
		const { manifest, company } = await exportRecords()
		expect(manifest.exclusions.join()).not.toContain("has no table")
		expect(await audits(company)).toBe(1)
	})

	it("exports from a database without the later tables and names the empty sections", async () => {
		const tables = [
			"eis_dispatch_events",
			"downtime_paper_invoices",
			"offline_sync_adjustment_notices",
		]
		// Renamed and put back: the suites share this throwaway database.
		for (const table of tables) await db.query(`ALTER TABLE ${table} RENAME TO ${table}_away`)
		try {
			const { manifest, data, company } = await exportRecords()
			for (const section of [
				"eisDispatchEvents",
				"paperInvoiceRecords",
				"offlineAdjustmentNotices",
			]) {
				expect(data[section]).toEqual([])
				expect(manifest.exclusions.join()).toContain(`Section ${section} is empty`)
			}
			expect(await audits(company)).toBe(2)
		} finally {
			for (const table of tables) await db.query(`ALTER TABLE ${table}_away RENAME TO ${table}`)
		}
	})
})
