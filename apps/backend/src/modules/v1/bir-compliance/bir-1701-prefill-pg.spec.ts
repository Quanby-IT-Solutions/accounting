import { ForbiddenException } from "@nestjs/common"
import { spawnSync } from "node:child_process"
import { mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { drizzle } from "drizzle-orm/node-postgres"
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core"
import { Pool } from "pg"

import { createDBClient } from "@repo/db/client"
import {
	chartOfAccounts,
	companies,
	financeChartAccounts,
	glJournalEntries,
	glJournalEntryLines,
	userPageAccess,
	users,
} from "@repo/db/schema"

import { validatePersistedBirData } from "./bir-compliance.form-validation"
import { BirComplianceService } from "./bir-compliance.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/contracts", () => ({
	...jest.requireActual("@repo/contracts/src/app-roles"),
	...jest.requireActual("@repo/contracts/src/app-routes"),
}))

// Explicit opt-in; only an isolated local Unix-socket cluster is ever used.
// No application URLs, env files, credentials, HTTP calls, migrations or seeds.
const postgresBin = process.env.BIR_1701_TEST_POSTGRES_BIN
const integration = postgresBin ? describe : describe.skip
const tables = [
	companies,
	users,
	userPageAccess,
	chartOfAccounts,
	financeChartAccounts,
	glJournalEntries,
	glJournalEntryLines,
]
const quote = (name: string) => `"${name.replaceAll('"', '""')}"`
const input = { formType: "1701", periodStart: "2025-01-01", periodEnd: "2025-12-31" }

integration("1701 prefill from actual company-owned annual PostgreSQL books", () => {
	let directory: string, pool: Pool, service: BirComplianceService
	let started = false,
		sequence = 0
	const statements: string[] = []
	const run = (command: string, args: string[]) => {
		const result = spawnSync(join(postgresBin!, command), args, { encoding: "utf8" })
		if (result.status !== 0) throw new Error(result.stderr || result.stdout)
	}
	const entry = async (
		options: {
			company?: string
			at?: string
			status?: string
			module?: string
			lines?: Array<[string | null, string, string]>
		} = {}
	) => {
		const id = (
			await pool.query(
				`INSERT INTO gl_journal_entries(company_id,entry_date,description,reference_no,period,status,fiscal_year,source_module,source_document_type,source_document_id)
			VALUES($1,$2,'Source financial record',$3,'Recorded source period',$4,'2025',$5,'source-document',$6) RETURNING id`,
				[
					options.company ?? "company-a",
					options.at ?? "2025-06-01 00:00:00",
					`JE-${++sequence}`,
					options.status ?? "Posted",
					options.module ?? "sales-invoice",
					String(sequence),
				]
			)
		).rows[0].id as number
		for (const [index, [code, debit, credit]] of (
			options.lines ?? [
				["1100", "100.50", "0.00"],
				["4010", "0.00", "100.50"],
			]
		).entries()) {
			await pool.query(
				`INSERT INTO gl_journal_entry_lines(entry_id,line_no,account_id,debit_amount,credit_amount)
				VALUES($1,$2,(SELECT id FROM finance_chart_accounts WHERE account_code=$3),$4,$5)`,
				[id, index + 1, code, debit, credit]
			)
		}
		return id
	}
	const recordCounts = async () =>
		(
			await pool.query(`SELECT
	 (SELECT count(*)::int FROM gl_journal_entries) AS entries,
	 (SELECT count(*)::int FROM gl_journal_entry_lines) AS lines,
	 (SELECT count(*)::int FROM chart_of_accounts) AS accounts,
	 (SELECT count(*)::int FROM users) AS users`)
		).rows[0]
	const prefill = () => service.prefillForm(input, "actor-a")
	beforeAll(async () => {
		directory = mkdtempSync(join(realpathSync(tmpdir()), "bir1701-pg-"))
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
		expect(
			Math.floor(
				Number((await pool.query("SHOW server_version_num")).rows[0].server_version_num) / 10_000
			)
		).toBe(17)
		const enums = new Map<string, readonly string[]>()
		for (const table of tables)
			for (const column of getTableConfig(table as PgTable).columns)
				if (column.enumValues) enums.set(column.getSQLType(), column.enumValues)
		for (const [name, values] of enums)
			await pool.query(
				`CREATE TYPE ${quote(name)} AS ENUM (${values.map(value => `'${value.replaceAll("'", "''")}'`).join(",")})`
			)
		for (const table of tables) {
			const config = getTableConfig(table as PgTable)
			await pool.query(
				`CREATE TABLE ${quote(config.name)} (${config.columns.map(column => `${quote(column.name)} ${column.getSQLType()}${column.primary ? " PRIMARY KEY" : ""}`).join(",")})`
			)
		}
		await pool.query(`
		 CREATE UNIQUE INDEX chart_company_code_idx ON chart_of_accounts(company_id,account_code);
		 CREATE UNIQUE INDEX finance_code_idx ON finance_chart_accounts(account_code);
		 ALTER TABLE gl_journal_entries ADD FOREIGN KEY(company_id) REFERENCES companies(id);
		 ALTER TABLE gl_journal_entry_lines ADD FOREIGN KEY(entry_id) REFERENCES gl_journal_entries(id);
		`)
		jest
			.mocked(createDBClient)
			.mockReturnValue(
				drizzle({ client: pool, logger: { logQuery: query => statements.push(query) } }) as never
			)
		service = new BirComplianceService()
	}, 30_000)
	afterAll(async () => {
		await pool?.end()
		if (started) run("pg_ctl", ["-D", join(directory, "data"), "-m", "immediate", "-w", "stop"])
		if (directory) rmSync(directory, { recursive: true, force: true })
	}, 30_000)
	beforeEach(async () => {
		sequence = 0
		await pool.query(
			"TRUNCATE gl_journal_entry_lines,gl_journal_entries,finance_chart_accounts,chart_of_accounts,user_page_access,users,companies RESTART IDENTITY"
		)
		await pool.query(`INSERT INTO companies(id,legal_name,tin,branch_code,rdo_code,business_address,zip_code,registered_email,registered_phone,registered_tax_types)
		 VALUES ('company-a','Registered Individual','123456789','00000','045','Recorded registered address','1200','registered@example.test','09171234567','[{"formType":"1701"}]'),
		 ('company-b','Foreign registered identity','987654321','00000','099','Foreign address','9999','foreign@example.test','09999999999','[{"formType":"1701"}]')`)
		await pool.query(`INSERT INTO users(id,company_id,"isAdmin",role,name,email,branch_id,is_suspended,must_change_password)
		 VALUES ('actor-a','company-a',true,'accountant','Login name is not taxpayer','login@example.test',null,false,false),
		 ('actor-b','company-b',true,'accountant','Foreign login','other@example.test',null,false,false)`)
		await pool.query(
			`INSERT INTO finance_chart_accounts(account_code,title) VALUES ('1010','Global title'),('1100','Global title'),('1130','Global title'),('2100','Global title'),('4010','Global title'),('4020','Global title'),('7000','Global title'),('7100','Global title'),('FOREIGN','Foreign account title')`
		)
		await pool.query(`INSERT INTO chart_of_accounts(company_id,account_code,account_name,account_type,is_active,status)
		 VALUES ('company-a','1010','Owned cash','asset',true,'active'),('company-a','1100','Owned receivables','asset',true,'active'),
		 ('company-a','1130','Owned tax advance','asset',true,'active'),('company-a','2100','Owned VAT liability','liability',true,'active'),
		 ('company-a','4010','Owned service revenue','income',true,'active'),('company-a','4020','Owned sales returns','contra_income',true,'active'),
		 ('company-a','7000','Archived custom income','income',false,'archived'),('company-a','7100','Archived custom expense','expense',false,'archived'),
		 ('company-b','4010','Foreign named income','income',true,'active'),('company-b','FOREIGN','Foreign-only financial account','income',true,'active')`)
		statements.length = 0
	})

	it("uses the public prefill service, saved taxpayer identity and exact annual income without counting collections or tax advances twice", async () => {
		await entry()
		await entry({
			module: "payments",
			lines: [
				["1010", "100.50", "0"],
				["1100", "0", "100.50"],
			],
		})
		await entry({
			module: "tax-payments",
			lines: [
				["1130", "10", "0"],
				["1010", "0", "10"],
			],
		})
		const before = await recordCounts()
		const result = await prefill()
		expect(result.formData).toEqual({
			year: "2025",
			taxpayerTin: "12345678900000",
			taxpayerName: "Registered Individual",
			taxpayerRdoCode: "045",
			registeredAddress: "Recorded registered address",
			zipCode: "1200",
			emailAddress: "registered@example.test",
			taxpayerContactNumber: "09171234567",
			taxpayerReconciliation: { netIncomePerBooks: "101" },
		})
		expect(result.sourceReview).toMatchObject({
			status: "available",
			entryCount: 3,
			lineCount: 6,
			bookRevenue: "100.50",
			bookExpenses: "0.00",
			bookNetIncome: "100.50",
		})
		expect(result.reportRun).toBeNull()
		expect(() =>
			validatePersistedBirData("1701", { ...result.formData, systemPrefill: result })
		).not.toThrow()
		expect((await prefill()).sourceReview?.sourceHash).toBe(result.sourceReview?.sourceHash)
		expect(await recordCounts()).toEqual(before)
		expect(statements.some(statement => /begin.*read only/i.test(statement))).toBe(true)
		expect(statements.some(statement => /\b(insert|update|delete)\b/i.test(statement))).toBe(false)
	})
	it("includes return credits and a paired refund settlement exactly once in annual book income", async () => {
		await entry({
			lines: [
				["1100", "100", "0"],
				["4010", "0", "100"],
			],
		})
		await entry({
			module: "payments",
			lines: [
				["1010", "100", "0"],
				["1100", "0", "100"],
			],
		})
		await entry({
			module: "sales-returns",
			lines: [
				["4020", "40", "0"],
				["1100", "0", "40"],
			],
		})
		await entry({
			module: "refund-transactions",
			lines: [
				["1100", "40", "0"],
				["1010", "0", "40"],
			],
		})
		const result = await prefill()
		expect(result.sourceReview).toMatchObject({
			bookRevenue: "100.00",
			bookContraRevenue: "40.00",
			bookNetIncome: "60.00",
		})
	})
	it("retains a legacy reversed original and its posted opposite while excluding unposted drafts/reviews", async () => {
		await entry({ status: "Reversed" })
		await entry({
			module: "reversal",
			lines: [
				["4010", "100.50", "0"],
				["1100", "0", "100.50"],
			],
		})
		await entry({ status: "Draft" })
		await entry({ status: "For Review" })
		expect((await prefill()).sourceReview).toMatchObject({
			status: "available",
			entryCount: 2,
			lineCount: 4,
			bookNetIncome: "0.00",
		})
	})
	it("uses company-owned archived custom mappings without inferring tax-line categories", async () => {
		await entry({
			lines: [
				["1010", "123.45", "0"],
				["7000", "0", "123.45"],
			],
		})
		await entry({
			lines: [
				["7100", "23.45", "0"],
				["1010", "0", "23.45"],
			],
		})
		const result = await prefill()
		expect(result.sourceReview).toMatchObject({
			status: "available",
			bookRevenue: "123.45",
			bookExpenses: "23.45",
			bookNetIncome: "100.00",
		})
		expect(
			result.sourceReview?.accountTotals.some(
				account => account.accountName === "Archived custom income"
			)
		).toBe(true)
		for (const field of [
			"taxpayerGraduated",
			"taxpayerOrdinaryDeductions",
			"taxpayerTaxRate",
			"taxpayerCredits",
			"dateOfBirth",
			"spouseName",
		])
			expect(result.formData).not.toHaveProperty(field)
	})
	it("keeps exact Manila year boundaries and excludes another tenant's income", async () => {
		await entry({ at: "2024-12-31 15:59:59.999" })
		await entry({ at: "2024-12-31 16:00:00" })
		await entry({ at: "2025-12-31 15:59:59.999" })
		await entry({ at: "2025-12-31 16:00:00" })
		await entry({
			company: "company-b",
			lines: [
				["4010", "0", "999.00"],
				["4010", "999.00", "0"],
			],
		})
		const result = await prefill()
		expect(result.sourceReview).toMatchObject({
			companyId: "company-a",
			entryCount: 2,
			bookRevenue: "201.00",
		})
		expect(JSON.stringify(result)).not.toContain("Foreign")
	})
	it.each([
		{
			lines: [
				["1100", "100", "0"],
				["FOREIGN", "0", "100"],
			],
		},
		{
			lines: [
				["1100", "100", "0"],
				["4010", "0", "99"],
			],
		},
		{ lines: [] },
		{
			lines: [
				[null, "100", "0"],
				["4010", "0", "100"],
			],
		},
		{
			lines: [
				["1100", "NaN", "0"],
				["4010", "0", "100"],
			],
		},
	])("blocks financial autofill for invalid posted books: %j", async options => {
		await entry(options as Parameters<typeof entry>[0])
		const result = await prefill()
		expect(result.sourceReview?.status).toBe("blocked")
		expect(result.formData.taxpayerName).toBe("Registered Individual")
		expect(result.formData).not.toHaveProperty("taxpayerReconciliation")
		expect(result.sourceReview?.accountTotals).toEqual([])
	})
	it("keeps an empty year unresolved instead of filling zero income or a nil-return claim", async () => {
		const result = await prefill()
		expect(result.sourceReview?.status).toBe("empty")
		expect(result.formData).not.toHaveProperty("taxpayerReconciliation")
		expect(result.sourceReview?.warnings.join(" ")).toContain("not a verified nil return")
	})
	it("permits an explicitly granted company accountant with no branch restriction", async () => {
		await pool.query(`UPDATE users SET "isAdmin"=false WHERE id='actor-a'`)
		await pool.query(
			`INSERT INTO user_page_access(user_id,route_path) VALUES('actor-a','/accounting/bir-forms')`
		)
		expect((await prefill()).sourceReview?.companyId).toBe("company-a")
	})
	it.each([
		`UPDATE users SET company_id=null WHERE id='actor-a'`,
		`UPDATE users SET is_suspended=true WHERE id='actor-a'`,
		`UPDATE users SET locked_at=now() WHERE id='actor-a'`,
		`UPDATE users SET must_change_password=true WHERE id='actor-a'`,
		`UPDATE users SET "isAdmin"=false,role='super_administrator' WHERE id='actor-a'`,
		`UPDATE users SET "isAdmin"=false WHERE id='actor-a'`,
	])("rejects unavailable/ungranted actors without changing source data: %s", async sql => {
		await pool.query(sql)
		const before = await recordCounts()
		await expect(prefill()).rejects.toThrow()
		expect(await recordCounts()).toEqual(before)
	})
	it("denies company-wide books to a branch-restricted accountant even with the BIR grant", async () => {
		await pool.query(`UPDATE users SET "isAdmin"=false,branch_id=7 WHERE id='actor-a'`)
		await pool.query(
			`INSERT INTO user_page_access(user_id,route_path) VALUES('actor-a','/accounting/bir-forms')`
		)
		await expect(prefill()).rejects.toThrow(ForbiddenException)
	})
	it("honors explicit company administration even when the administrator has an assigned branch", async () => {
		await pool.query(`UPDATE users SET branch_id=7 WHERE id='actor-a'`)
		expect((await prefill()).sourceReview?.companyId).toBe("company-a")
	})
	it("rejects 1701 when the company's registered form list does not include it", async () => {
		await pool.query(
			`UPDATE companies SET registered_tax_types='[{"formType":"1702-RT"}]' WHERE id='company-a'`
		)
		await expect(prefill()).rejects.toThrow("not registered")
	})
	it.each([
		{ ...input, branchId: 7 },
		{ ...input, reportRunId: 99 },
		{ ...input, periodStart: "2025-02-01", periodEnd: "2026-01-31" },
		{ ...input, periodEnd: "2025-03-31" },
	])("rejects branch/report/short/fiscal captures before source queries: %j", async request => {
		await expect(service.prefillForm(request, "actor-a")).rejects.toThrow()
		expect(statements.some(statement => statement.includes("FROM gl_journal_entries e"))).toBe(
			false
		)
	})
})
