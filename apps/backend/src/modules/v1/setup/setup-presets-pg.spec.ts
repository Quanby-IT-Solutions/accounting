import { spawnSync } from "node:child_process"
import { mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { drizzle } from "drizzle-orm/node-postgres"
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core"
import { Pool } from "pg"

import { createDBClient } from "@repo/db/client"
import { auditLogs, chartOfAccounts, companies, taxConfigurations, users } from "@repo/db/schema"

import { SetupService } from "./setup.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))

// Explicit opt-in only. No env files, application URLs, HTTP requests or credentials.
const postgresBin = process.env.SETUP_PRESETS_TEST_POSTGRES_BIN
const integration = postgresBin ? describe : describe.skip
const tables = [companies, users, chartOfAccounts, taxConfigurations, auditLogs]
const quote = (name: string) => `"${name.replaceAll('"', '""')}"`

integration("setup presets persist through actual PostgreSQL transactions", () => {
	let directory: string, writer: Pool, observer: Pool, service: SetupService
	let started = false
	const run = (command: string, args: string[]) => {
		const result = spawnSync(join(postgresBin!, command), args, { encoding: "utf8" })
		if (result.status !== 0) throw new Error(result.stderr || result.stdout)
	}
	const readAccounts = async (company = "company-vat") =>
		(
			await observer.query(
				"SELECT * FROM chart_of_accounts WHERE company_id=$1 ORDER BY account_code",
				[company]
			)
		).rows
	const readTaxes = async (company = "company-vat") =>
		(
			await observer.query("SELECT * FROM tax_configurations WHERE company_id=$1 ORDER BY code", [
				company,
			])
		).rows
	const readCompany = async (company = "company-vat") =>
		(
			await observer.query(
				"SELECT id,accounts_initialized_at,tax_codes_initialized_at FROM companies WHERE id=$1",
				[company]
			)
		).rows[0]
	const customAccount = async (company: string, code: string, active = true) =>
		(
			await writer.query(
				`INSERT INTO chart_of_accounts(company_id,account_code,account_name,account_type,normal_balance,is_posting_account,is_system_required,is_active,status,account_notes,created_at,updated_at)
		 VALUES($1,$2,'Keep custom name','asset','debit',true,false,$3,$4,'Keep custom notes','2025-01-02','2025-01-03') RETURNING id`,
				[company, code, active, active ? "active" : "archived"]
			)
		).rows[0].id as number
	const customTax = async (
		company: string,
		code: string,
		accountId: number,
		active: boolean,
		isDefault: boolean
	) => {
		await writer.query(
			`INSERT INTO tax_configurations(company_id,code,name,tax_type,rate,output_vat_account_id,is_default,is_active,status,effective_from,effective_to,tax_notes,bir_payment_tax_type_code,bir_payment_atc,created_at,updated_at)
		 VALUES($1,$2,'Keep custom tax','vat_exempt',0,$3,$4,$5,$6,'2025-01-02','2030-01-02','Keep tax notes','CUSTOM-TYPE','CUSTOM-ATC','2025-01-02','2025-01-03')`,
			[company, code, accountId, isDefault, active, active ? "active" : "archived"]
		)
	}
	beforeAll(async () => {
		directory = mkdtempSync(join(realpathSync(tmpdir()), "setup-presets-pg-"))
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
		const options = { host: directory, user: "postgres", database: "postgres" }
		writer = new Pool(options)
		observer = new Pool(options) // A different connection must observe committed rows.
		const version = Number(
			(await writer.query("SHOW server_version_num")).rows[0].server_version_num
		)
		expect(Math.floor(version / 10_000)).toBe(17)
		const enums = new Map<string, readonly string[]>()
		for (const table of tables) {
			for (const column of getTableConfig(table as PgTable).columns) {
				if (column.enumValues) enums.set(column.getSQLType(), column.enumValues)
			}
		}
		for (const [name, values] of enums)
			await writer.query(
				`CREATE TYPE ${quote(name)} AS ENUM (${values.map(value => `'${value.replaceAll("'", "''")}'`).join(",")})`
			)
		for (const table of tables) {
			const config = getTableConfig(table as PgTable)
			// Real application column types, with actual required preset column constraints.
			// Company/user fixtures supply only the fields this existing-workspace path reads.
			const strict = table === chartOfAccounts || table === taxConfigurations || table === auditLogs
			await writer.query(
				`CREATE TABLE ${quote(config.name)} (${config.columns.map(column => `${quote(column.name)} ${column.getSQLType()}${column.primary ? " PRIMARY KEY" : strict && column.notNull ? " NOT NULL" : ""}`).join(",")})`
			)
		}
		await writer.query(`
		 CREATE UNIQUE INDEX chart_company_code_idx ON chart_of_accounts(company_id,account_code);
		 CREATE UNIQUE INDEX tax_company_code_idx ON tax_configurations(company_id,code);
		 ALTER TABLE chart_of_accounts ADD FOREIGN KEY(company_id) REFERENCES companies(id);
		 ALTER TABLE tax_configurations ADD FOREIGN KEY(company_id) REFERENCES companies(id);
		 ALTER TABLE tax_configurations ADD FOREIGN KEY(output_vat_account_id) REFERENCES chart_of_accounts(id);
		 ALTER TABLE chart_of_accounts ADD CHECK(status IS NULL OR status IN ('draft','active','for_review','archived'));
		 ALTER TABLE tax_configurations ADD CHECK(status IS NULL OR status IN ('draft','active','for_review','archived'));
		`)
		jest.mocked(createDBClient).mockReturnValue(drizzle({ client: writer }) as never)
		service = new SetupService()
	}, 30_000)
	afterAll(async () => {
		await observer?.end()
		await writer?.end()
		if (started) run("pg_ctl", ["-D", join(directory, "data"), "-m", "immediate", "-w", "stop"])
		if (directory) rmSync(directory, { recursive: true, force: true })
	}, 30_000)
	beforeEach(async () => {
		await writer.query(
			"TRUNCATE audit_logs,tax_configurations,chart_of_accounts,users,companies RESTART IDENTITY"
		)
		await writer.query(
			`INSERT INTO companies(id,business_tax_regime) VALUES ('company-vat','vat'),('company-nonvat','non_vat'),('company-unconfigured','unconfigured'),('company-other','vat')`
		)
		await writer.query(
			`INSERT INTO users(id,company_id,"isAdmin",email) VALUES ('vat-actor','company-vat',true,'vat@example.test'),('nonvat-actor','company-nonvat',true,'nonvat@example.test'),('unconfigured-actor','company-unconfigured',true,'unconfigured@example.test'),('other-actor','company-other',true,'other@example.test')`
		)
	})

	it("persists a tenant-scoped tax rule lifecycle in the audit log", async () => {
		await service.initializeRecords("tax", "vat-actor")
		const vat = (await readTaxes()).find(row => row.code === "VAT12")
		await service.updateRecordStatus("tax", vat.id, "Archived", "vat-actor")
		await service.deleteRecord("tax", vat.id, "vat-actor")
		const { rows } = await observer.query(
			`SELECT company_id, user_id, action, old_values, new_values, created_at FROM audit_logs
			 WHERE entity_name = 'tax_configuration' AND entity_id = $1 ORDER BY id`,
			[String(vat.id)]
		)
		expect(rows).toMatchObject([
			{
				company_id: "company-vat",
				user_id: "vat-actor",
				action: "create",
				old_values: null,
				new_values: { code: "VAT12", rate: "0.1200", status: "active" },
				created_at: expect.any(Date),
			},
			{
				company_id: "company-vat",
				user_id: "vat-actor",
				action: "update",
				old_values: { code: "VAT12", isActive: true },
				new_values: { code: "VAT12", isActive: false },
			},
			{
				company_id: "company-vat",
				user_id: "vat-actor",
				action: "delete",
				old_values: { code: "VAT12", status: "archived" },
				new_values: null,
			},
		])
	})

	it.each(["vat", "nonvat"])(
		"persists the %s tax preset with the right account mapping and invoice rate",
		async regime => {
			await customAccount("company-other", "2100")
			const company = `company-${regime}`
			expect(await service.initializeRecords("tax", `${regime}-actor`)).toEqual({
				ok: true,
				companyId: company,
				added: regime === "vat" ? 5 : 3,
			})
			const records = await readTaxes(company),
				accounts = await readAccounts(company)
			expect(records.map(row => row.code)).toEqual(
				regime === "vat" ? ["NONVAT", "OOS", "VAT12", "VATEX", "ZERO"] : ["NONVAT", "OOS", "VATEX"]
			)
			expect(records.every(row => row.is_active && row.status === "active")).toBe(true)
			expect(records.filter(row => row.is_default).map(row => row.code)).toEqual([
				regime === "vat" ? "VAT12" : "NONVAT",
			])
			if (regime === "vat") {
				expect(accounts).toHaveLength(1)
				expect(accounts[0].account_code).toBe("2100")
				expect(records.every(row => row.output_vat_account_id === accounts[0].id)).toBe(true)
				expect(records.find(row => row.code === "VAT12").rate).toBe("0.1200")
			} else {
				expect(accounts).toEqual([])
				expect(
					records.every(row => row.output_vat_account_id === null && row.rate === "0.0000")
				).toBe(true)
			}
			expect((await readCompany(company)).tax_codes_initialized_at).toBeInstanceOf(Date)
			expect(await service.initializeRecords("tax", `${regime}-actor`)).toMatchObject({ added: 0 })
			expect(await readTaxes(company)).toEqual(records)
			expect(await readTaxes("company-other")).toEqual([])
		}
	)
	it.each(["vat", "nonvat"])(
		"preserves existing %s tax defaults, archived codes, dates, notes and mappings",
		async regime => {
			const company = `company-${regime}`,
				account = await customAccount(company, "CUSTOM")
			await customTax(company, "CUSTOM", account, true, true)
			await customTax(company, "VATEX", account, false, false)
			const before = await readTaxes(company)
			expect(await service.initializeRecords("tax", `${regime}-actor`)).toMatchObject({
				added: regime === "vat" ? 4 : 2,
			})
			expect(await service.initializeRecords("tax", `${regime}-actor`)).toMatchObject({ added: 0 })
			const after = await readTaxes(company)
			for (const record of before) expect(after.find(row => row.id === record.id)).toEqual(record)
			expect(after.filter(row => row.is_default && row.is_active).map(row => row.code)).toEqual([
				"CUSTOM",
			])
		}
	)
	it.each(["tax"])(
		"serializes concurrent %s applications without duplicate records or defaults",
		async module => {
			const results = await Promise.all(
				Array.from({ length: 5 }, () => service.initializeRecords(module, "vat-actor"))
			)
			const expected = 5
			expect(results.map(row => row.added).sort((a, b) => b - a)).toEqual([expected, 0, 0, 0, 0])
			const records = await readTaxes()
			expect(records).toHaveLength(expected)
			if (module === "tax") expect(records.filter(row => row.is_default)).toHaveLength(1)
		}
	)
	it("rolls back the newly required VAT account and prior tax inserts when a later tax insert fails", async () => {
		await writer.query(
			"ALTER TABLE tax_configurations ADD CONSTRAINT synthetic_tax_failure CHECK(code<>'VATEX')"
		)
		try {
			await expect(service.initializeRecords("tax", "vat-actor")).rejects.toMatchObject({
				cause: { code: "23514" },
			})
			expect(await readAccounts()).toEqual([])
			expect(await readTaxes()).toEqual([])
			expect((await readCompany()).tax_codes_initialized_at).toBeNull()
		} finally {
			await writer.query("ALTER TABLE tax_configurations DROP CONSTRAINT synthetic_tax_failure")
		}
	})
	it("rejects an archived VAT mapping account without reactivating it or saving partial tax data", async () => {
		await customAccount("company-vat", "2100", false)
		const before = await readAccounts()
		await expect(service.initializeRecords("tax", "vat-actor")).rejects.toThrow(
			"active posting account"
		)
		expect(await readAccounts()).toEqual(before)
		expect(await readTaxes()).toEqual([])
		expect((await readCompany()).tax_codes_initialized_at).toBeNull()
	})
	it.each(["tax"])(
		"rejects an unconfigured %s preset before saving rows or initialization flags",
		async module => {
			await expect(service.initializeRecords(module, "unconfigured-actor")).rejects.toThrow(
				"Business Tax Registration"
			)
			expect(await readAccounts("company-unconfigured")).toEqual([])
			expect(await readTaxes("company-unconfigured")).toEqual([])
			expect(await readCompany("company-unconfigured")).toEqual({
				id: "company-unconfigured",
				accounts_initialized_at: null,
				tax_codes_initialized_at: null,
			})
		}
	)
})
