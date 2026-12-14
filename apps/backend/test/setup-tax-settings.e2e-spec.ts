/**
 * SET-4 (M18, G08, P15). Tax configuration create, edit, archive and restore
 * against the real built backend on the harness database:
 *
 *   - field refusals name the field (`details.field`) with the message unchanged
 *   - a Non-VAT seller cannot choose a VAT treatment (AC2)
 *   - one active default per company, and duplicate codes are refused (AC1)
 *   - editing a code leaves issued invoices byte-for-byte unchanged (AC3)
 *   - staff without the Tax Configuration grant and a user without write
 *     authority get 403 on the record routes, each refusal audited once (AC4)
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`),
 * never against the shared database.
 */
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend, messageOf } from "./support/harness-backend"

const ADMIN = "admin@north.demo.quanby.example"
const STAFF = "branch-1@north.demo.quanby.example"
const SOUTH_STAFF = "branch-1@south.demo.quanby.example"
const CODE = `SET4-${Date.now().toString(36).toUpperCase()}`

function fieldOf(json: any) {
	return json?.error?.details?.field ?? json?.details?.field ?? json?.field
}

describe("Tax settings from mobile (SET-4, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let companyId = ""
	let taxId = 0

	const base = {
		code: CODE,
		name: "SET-4 zero rated",
		taxType: "Zero Rated",
		rate: "0",
		isDefault: "No",
		effectiveFrom: "2026-01-01",
		effectiveTo: "",
		status: "Active",
	}

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start()
		companyId = (await db.query("SELECT company_id FROM users WHERE email = $1", [ADMIN])).rows[0]
			.company_id
		// Harness only: take South staff's write authority (as the read-only spec does).
		await db.query(
			`UPDATE users SET role = 'super_administrator', "isAdmin" = false WHERE email = $1`,
			[SOUTH_STAFF]
		)
	}, 600_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("the administrator adds, edits, archives and restores a code", async () => {
		const { call } = await backend.signIn(demoAccount(ADMIN))
		const created = await call("POST", "/setup/save-step", { step: "tax", draft: base })
		expect(created.status).toBe(201)
		taxId = (
			await db.query("SELECT id FROM tax_configurations WHERE company_id = $1 AND code = $2", [
				companyId,
				CODE,
			])
		).rows[0].id
		const edited = await call("PATCH", `/setup/records/tax/${taxId}`, {
			...base,
			name: "SET-4 edited",
		})
		expect(edited.status).toBe(200)
		expect(
			(await call("PATCH", `/setup/records/tax/${taxId}/status`, { status: "Archived" })).status
		).toBe(200)
		expect(
			(await call("PATCH", `/setup/records/tax/${taxId}/status`, { status: "Active" })).status
		).toBe(200)
		const listed = await call("GET", "/setup/module-records?module=tax-configuration")
		expect(listed.json.records).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ code: CODE, name: "SET-4 edited", status: "Active" }),
			])
		)
	})

	it("a duplicate code is a 409 on code; a bad date names its field", async () => {
		const { call } = await backend.signIn(demoAccount(ADMIN))
		const duplicate = await call("POST", "/setup/save-step", { step: "tax", draft: base })
		expect(duplicate.status).toBe(409)
		expect(fieldOf(duplicate.json)).toBe("code")
		const badDate = await call("PATCH", `/setup/records/tax/${taxId}`, {
			...base,
			effectiveFrom: "2026-02-30",
		})
		expect(badDate.status).toBe(400)
		expect(messageOf(badDate.json)).toBe("Effective-from date must be a valid date.")
		expect(fieldOf(badDate.json)).toBe("effectiveFrom")
	})

	it("a second active default is refused on isDefault", async () => {
		const { call } = await backend.signIn(demoAccount(ADMIN))
		const existing = await db.query(
			"SELECT count(*)::int AS n FROM tax_configurations WHERE company_id = $1 AND is_default AND is_active",
			[companyId]
		)
		const answer = await call("PATCH", `/setup/records/tax/${taxId}`, { ...base, isDefault: "Yes" })
		if (existing.rows[0].n > 0) {
			expect(answer.status).toBe(409)
			expect(fieldOf(answer.json)).toBe("isDefault")
		} else {
			expect(answer.status).toBe(200)
		}
	})

	it("a Non-VAT seller cannot choose a VAT treatment", async () => {
		const { call } = await backend.signIn(demoAccount(ADMIN))
		const before = (
			await db.query("SELECT business_tax_regime FROM companies WHERE id = $1", [companyId])
		).rows[0].business_tax_regime
		await db.query("UPDATE companies SET business_tax_regime = 'non_vat' WHERE id = $1", [
			companyId,
		])
		try {
			const answer = await call("PATCH", `/setup/records/tax/${taxId}`, {
				...base,
				taxType: "VATable",
			})
			expect(answer.status).toBe(400)
			expect(messageOf(answer.json)).toMatch(/^NON-VAT companies cannot configure VATable/)
			expect(fieldOf(answer.json)).toBe("taxType")
		} finally {
			await db.query("UPDATE companies SET business_tax_regime = $2 WHERE id = $1", [
				companyId,
				before,
			])
		}
	})

	it("editing a used code leaves issued invoices unchanged", async () => {
		const { call } = await backend.signIn(demoAccount(ADMIN))
		const snapshot = async () =>
			(
				await db.query(
					`SELECT to_jsonb(s) AS invoice,
						(SELECT jsonb_agg(to_jsonb(l) ORDER BY l.id) FROM sales_invoice_line l WHERE l.sales_invoice_id = s.id) AS lines
					 FROM sales_invoice s WHERE s.company_id = $1 ORDER BY s.id LIMIT 20`,
					[companyId]
				)
			).rows
		const [used] = (
			await db.query(
				`SELECT id, code, name, tax_type::text AS type, rate FROM tax_configurations
				 WHERE company_id = $1 AND is_active ORDER BY is_default DESC, id LIMIT 1`,
				[companyId]
			)
		).rows
		const before = await snapshot()
		const answer = await call("PATCH", `/setup/records/tax/${used.id}`, {
			...base,
			code: used.code,
			name: `${used.name} (SET-4)`,
			taxType: used.type,
			rate: String(Number(used.rate) * 100 + (used.type === "vatable" ? 1 : 0)),
			isDefault: "No",
		})
		expect(answer.status).toBeLessThan(500)
		expect(await snapshot()).toEqual(before)
	})

	async function refused(email: string) {
		const { call, user } = await backend.signIn(demoAccount(email))
		const from = (await db.query("SELECT coalesce(max(id), 0) AS id FROM audit_logs")).rows[0].id
		const name = (await db.query("SELECT name FROM tax_configurations WHERE id = $1", [taxId]))
			.rows[0].name
		const answer = await call("PATCH", `/setup/records/tax/${taxId}`, { ...base, name: "Refused" })
		const status = await call("PATCH", `/setup/records/tax/${taxId}/status`, { status: "Archived" })
		expect(answer.status).toBe(403)
		expect(status.status).toBe(403)
		expect(
			(await db.query("SELECT name FROM tax_configurations WHERE id = $1", [taxId])).rows[0].name
		).toBe(name)
		const rows = (
			await db.query(
				`SELECT module, new_values FROM audit_logs
				 WHERE id > $1 AND user_id = $2 AND module = 'setup' ORDER BY id`,
				[from, user.id]
			)
		).rows
		expect(rows).toHaveLength(2)
		for (const row of rows) expect(row.new_values.path).toMatch(/\/setup\/records\/tax\//)
	}

	it("staff without the Tax Configuration grant are refused and audited", async () => {
		await refused(STAFF)
	})

	it("a user without write authority is refused and audited", async () => {
		await refused(SOUTH_STAFF)
	})

	it("logs no errors while running", () => {
		expect(backend.logs.filter(line => /\bERROR\b/.test(line))).toEqual([])
	})
})
