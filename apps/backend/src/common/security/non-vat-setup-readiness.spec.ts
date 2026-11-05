import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { PgDialect } from "drizzle-orm/pg-core"
import { Pool } from "pg"

import { createDBClient } from "@repo/db/client"

import { GET } from "../../modules/v1/workspace-data/checklist"
import { loadSetupCompletionState } from "./setup-completion"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))

// Run only against a private, disposable Unix-socket cluster; never use DATABASE_URL.
const postgresBin = process.env.NON_VAT_SETUP_TEST_POSTGRES_BIN
const integration = postgresBin ? describe : describe.skip

// Exercise the actual generated predicates without recreating their business rules here.
function projection(query: string, previousAlias: string, alias: string) {
	const previous = `AS ${previousAlias},`
	const start = query.indexOf(previous)
	const end = query.indexOf(`AS ${alias}`, start + previous.length)
	if (start < 0 || end < 0) throw new Error(`Missing setup projection ${alias}`)
	return query
		.slice(start + previous.length, end)
		.replace(/--[^\n]*/g, "")
		.trim()
}

integration("NON-VAT setup readiness with real PostgreSQL predicates", () => {
	let directory: string
	let pool: Pool
	let started = false
	let readinessSql: string
	const run = (command: string, args: string[]) => {
		const result = spawnSync(join(postgresBin!, command), args, { encoding: "utf8" })
		if (result.status !== 0) throw new Error(result.stderr || result.stdout)
	}

	beforeAll(async () => {
		const execute = jest.fn().mockResolvedValue([])
		const db = { execute } as unknown as Parameters<typeof loadSetupCompletionState>[0]
		await loadSetupCompletionState(db, { companyId: "company-a" })
		const completionQuery = new PgDialect().sqlToQuery(execute.mock.calls[0]![0]).sql
		execute.mockClear()
		jest.mocked(createDBClient).mockReturnValue(db as ReturnType<typeof createDBClient>)
		expect((await GET({ user: { id: "owner-a" } })).status).toBe(200)
		const checklistQuery = new PgDialect().sqlToQuery(execute.mock.calls[0]![0]).sql
		readinessSql = `SELECT
			${projection(completionQuery, '"chartOfAccounts"', '"taxConfiguration"')} AS setup_tax,
			${projection(checklistQuery, "chart_of_accounts", "tax_configuration")} AS checklist_tax,
			${projection(checklistQuery, "company_profile", "chart_of_accounts")} AS checklist_accounts
			FROM companies c
			CROSS JOIN LATERAL (SELECT c.*) tc
			CROSS JOIN LATERAL (SELECT c.id AS company_id) t
			WHERE c.id = $1`

		directory = mkdtempSync(join(tmpdir(), "non-vat-setup-"))
		run("initdb", ["-D", join(directory, "data"), "-A", "trust", "--no-locale", "-U", "postgres"])
		run("pg_ctl", [
			"-D",
			join(directory, "data"),
			"-l",
			join(directory, "postgres.log"),
			"-o",
			`-F -k ${directory} -c listen_addresses=''`,
			"-w",
			"start",
		])
		started = true
		pool = new Pool({ host: directory, user: "postgres", database: "postgres" })
		await pool.query(`
			CREATE TABLE companies(id text PRIMARY KEY, business_tax_regime text);
			CREATE TABLE tax_configurations(
				company_id text, tax_type text, rate numeric, is_active boolean,
				output_vat_account_id integer
			);
			CREATE TABLE chart_of_accounts(company_id text, account_code text, is_active boolean);
		`)
	}, 30000)

	beforeEach(async () => {
		await pool.query(`
			TRUNCATE companies, tax_configurations, chart_of_accounts;
			INSERT INTO companies VALUES ('company-a', 'non_vat'), ('company-b', 'vat');
		`)
	})

	afterAll(async () => {
		await pool?.end()
		if (started) run("pg_ctl", ["-D", join(directory, "data"), "-w", "stop"])
		if (directory) rmSync(directory, { recursive: true, force: true })
	}, 30000)

	async function readiness() {
		return (
			await pool.query<{
				setup_tax: boolean
				checklist_tax: boolean
				checklist_accounts: boolean
			}>(readinessSql, ["company-a"])
		).rows[0]!
	}

	it.each(["non_vat", "vat_exempt", "out_of_scope"])(
		"accepts an owned active zero-rate %s treatment without an output VAT account",
		async treatment => {
			await pool.query("INSERT INTO tax_configurations VALUES ($1, $2, 0, true, null)", [
				"company-a",
				treatment,
			])
			expect(await readiness()).toMatchObject({ setup_tax: true, checklist_tax: true })
		}
	)

	it.each([
		["another company's code", "company-b", "non_vat", 0, true],
		["inactive code", "company-a", "non_vat", 0, false],
		["percentage-tax rate added to the invoice", "company-a", "non_vat", 0.03, true],
		["VATable code even at zero rate", "company-a", "vatable", 0, true],
		["VAT zero-rated code", "company-a", "zero_rated", 0, true],
	])("rejects %s for NON-VAT setup", async (_label, company, treatment, rate, active) => {
		await pool.query("INSERT INTO tax_configurations VALUES ($1, $2, $3, $4, null)", [
			company,
			treatment,
			rate,
			active,
		])
		expect(await readiness()).toMatchObject({ setup_tax: false, checklist_tax: false })
	})

	it("keeps VAT setup dependent on an owned mapped VATable code and another active treatment", async () => {
		await pool.query("UPDATE companies SET business_tax_regime = 'vat' WHERE id = 'company-a'")
		await pool.query(
			"INSERT INTO tax_configurations VALUES ('company-a', 'vatable', 0.12, true, null)"
		)
		expect(await readiness()).toMatchObject({ setup_tax: false, checklist_tax: false })
		await pool.query("UPDATE tax_configurations SET output_vat_account_id = 1")
		expect(await readiness()).toMatchObject({ setup_tax: false, checklist_tax: false })
		await pool.query(
			"INSERT INTO tax_configurations VALUES ('company-b', 'vat_exempt', 0, true, null)"
		)
		expect(await readiness()).toMatchObject({ setup_tax: false, checklist_tax: false })
		await pool.query(
			"INSERT INTO tax_configurations VALUES ('company-a', 'vat_exempt', 0, false, null)"
		)
		expect(await readiness()).toMatchObject({ setup_tax: false, checklist_tax: false })
		await pool.query(
			"UPDATE tax_configurations SET is_active = true WHERE company_id = 'company-a'"
		)
		expect(await readiness()).toMatchObject({ setup_tax: true, checklist_tax: true })
	})

	it("does not complete tax setup when business registration is unconfigured", async () => {
		await pool.query(
			"UPDATE companies SET business_tax_regime = 'unconfigured' WHERE id = 'company-a'"
		)
		await pool.query(`INSERT INTO tax_configurations VALUES
			('company-a', 'non_vat', 0, true, null), ('company-a', 'vatable', 0.12, true, 1)`)
		expect(await readiness()).toMatchObject({ setup_tax: false, checklist_tax: false })
	})

	const commonAccounts = [
		"1010",
		"1020",
		"1100",
		"1300",
		"2000",
		"3100",
		"4000",
		"4010",
		"4020",
		"4030",
		"5000",
	]
	async function addCommonAccounts() {
		await pool.query(
			`INSERT INTO chart_of_accounts
			SELECT 'company-a', code, true FROM unnest($1::text[]) code`,
			[commonAccounts]
		)
	}

	it("accepts the common eleven accounts for NON-VAT and requires active Output VAT for VAT", async () => {
		await addCommonAccounts()
		expect((await readiness()).checklist_accounts).toBe(true)
		await pool.query("UPDATE companies SET business_tax_regime = 'vat' WHERE id = 'company-a'")
		expect((await readiness()).checklist_accounts).toBe(false)
		await pool.query("INSERT INTO chart_of_accounts VALUES ('company-a', '2100', false)")
		expect((await readiness()).checklist_accounts).toBe(false)
		await pool.query("UPDATE chart_of_accounts SET is_active = true WHERE account_code = '2100'")
		expect((await readiness()).checklist_accounts).toBe(true)
	})

	it("cannot replace a missing common account with a foreign, inactive, duplicate, or unrelated account", async () => {
		await addCommonAccounts()
		await pool.query(`
			UPDATE chart_of_accounts SET is_active = false WHERE account_code = '5000';
			INSERT INTO chart_of_accounts VALUES
				('company-b', '5000', true), ('company-a', '9999', true), ('company-a', '1010', true);
		`)
		expect((await readiness()).checklist_accounts).toBe(false)
	})
})
