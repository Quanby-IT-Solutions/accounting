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
	auditLogs,
	birFormRecords,
	chartOfAccounts,
	companies,
	financeChartAccounts,
	gamPageCollections,
	glJournalEntries,
	glJournalEntryLines,
	salesInvoices,
	salesPayments,
	taxComputationRecords,
	taxTypes,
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
	birFormRecords,
	taxTypes,
	taxComputationRecords,
	salesInvoices,
	salesPayments,
	gamPageCollections,
	auditLogs,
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
	 (SELECT count(*)::int FROM users) AS users,
	 (SELECT count(*)::int FROM bir_form_records) AS forms,
	 (SELECT count(*)::int FROM audit_logs) AS audits`)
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
			"TRUNCATE gl_journal_entry_lines,gl_journal_entries,finance_chart_accounts,chart_of_accounts,user_page_access,users,companies,bir_form_records,tax_types,tax_computation_records,sales_invoice,sales_payments,gam_page_collections,audit_logs RESTART IDENTITY"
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
		{ ...input, periodStart: "2017-01-01", periodEnd: "2017-12-31" },
	])("rejects branch/report/short/fiscal captures before source queries: %j", async request => {
		await expect(service.prefillForm(request, "actor-a")).rejects.toThrow()
		expect(statements.some(statement => statement.includes("FROM gl_journal_entries e"))).toBe(
			false
		)
	})
	it("inventories actual draft/filed candidates by company and year without claiming filed proofs, elections or credits", async () => {
		await pool.query(`INSERT INTO bir_form_records(company_id,form_type,filing_year,status,form_data,taxpayer_tin) VALUES
		 ('company-a','1701',2025,'draft','{}','123456789'),
		 ('company-a','1701Q',2025,'draft','{"taxpayer":{"tin":"123456789","taxRate":"eight-percent"}}','123456789'),
		 ('company-a','1701Q',2025,'submitted','{"taxpayer":{"tin":"123456789","deductionMethod":"osd"}}','123456789'),
		 ('company-a','1701Q',2025,'submitted','{"taxpayer":{"tin":"999999999","taxRate":"eight-percent"}}','123456789'),
		 ('company-a','1701',2024,'submitted','{"taxpayerTin":"123456789","dateOfBirth":"1990-01-02"}','123456789'),
		 ('company-b','1701Q',2025,'submitted','{}','987654321'),
		 ('company-a','1701Q',2024,'submitted','{}','123456789'),
		 ('company-a','1701',2023,'submitted','{}','123456789')`)
		const result = await prefill()
		const checks = result.sourceReview!.sourceChecks!
		expect(checks.find(check => check.source === "current_annual_returns")).toMatchObject({
			status: "review_required",
			recordCount: 1,
			reason: expect.stringContaining("1 draft"),
		})
		expect(checks.find(check => check.source === "quarterly_1701q_returns")).toMatchObject({
			status: "review_required",
			recordCount: 3,
			reason: expect.stringContaining("1 draft, 0 finalized and 2 submitted"),
		})
		expect(checks.find(check => check.source === "prior_annual_returns")).toMatchObject({
			recordCount: 1,
		})
		expect(checks.find(check => check.source === "annual_elections")).toMatchObject({
			status: "review_required",
			recordCount: 2,
		})
		expect(checks.find(check => check.source === "personal_facts")).toMatchObject({
			recordCount: 1,
		})
		for (const field of ["taxpayerTaxRate", "taxpayerCredits", "dateOfBirth"])
			expect(result.formData).not.toHaveProperty(field)
	})
	it("qualifies income-tax payment candidates without counting vendor withholding, foreign years, tenants or unproved Paid labels", async () => {
		await pool.query(
			`INSERT INTO tax_types(id,code,name) VALUES (1,'IT','Individual Income Tax'),(2,'EWT','Expanded Withholding Tax')`
		)
		await pool.query(`INSERT INTO tax_computation_records(company_id,period,fiscal_year,tax_type_id,status,final_tax,paid_date,payment_reference) VALUES
		 ('company-a','2025-Q1','2025',1,'Draft',50,null,null),
		 ('company-a','2025-Q1','2025',1,'Paid',50,'2025-05-10','ACTUAL-REF'),
		 ('company-a','2025-Q2','2025',1,'Paid',50,'2025-08-10',null),
		 ('company-a','2025-Q3','2025',1,'Paid','NaN','2025-11-10','INVALID-AMOUNT'),
		 ('company-a','2025-Q3',null,1,'Paid',50,'2025-11-10','RECORDED-PERIOD'),
		 ('company-a','2025-Q1','2025',2,'Paid',999,'2025-05-10','VENDOR-EWT'),
		 ('company-a','2024-Q1','2024',1,'Paid',999,'2025-01-01','PRIOR-YEAR'),
		 ('company-b','2025-Q1','2025',1,'Paid',999,'2025-05-10','FOREIGN')`)
		const result = await prefill()
		expect(
			result.sourceReview!.sourceChecks!.find(check => check.source === "income_tax_computations")
		).toMatchObject({ recordCount: 5 })
		expect(
			result.sourceReview!.sourceChecks!.find(
				check => check.source === "recorded_income_tax_payments"
			)
		).toMatchObject({ status: "review_required", recordCount: 2 })
		expect(result.formData).not.toHaveProperty("taxpayerCredits")
	})
	it("reports owned payroll aggregates as unsupported personal-compensation evidence and preserves the ledger-only hash", async () => {
		await entry()
		const before = await prefill()
		await pool.query(`INSERT INTO gam_page_collections(module_key,collection_key,payload) VALUES
		 ('accounting:payroll','company-a','[{"payrollPeriod":"2025","grossPayroll":"1000"},{"payrollPeriod":"2024","grossPayroll":"2000"}]'),
		 ('accounting:payroll','company-b','[{"grossPayroll":"99999"},{"grossPayroll":"99999"},{"grossPayroll":"99999"}]')`)
		const result = await prefill()
		expect(
			result.sourceReview!.sourceChecks!.find(check => check.source === "payroll_records")
		).toMatchObject({ status: "unsupported", recordCount: 2 })
		expect(result.sourceReview!.sourceHash).toBe(before.sourceReview!.sourceHash)
		expect(result.formData).not.toHaveProperty("employers")
		expect(result.formData.taxpayerReconciliation).toEqual({ netIncomePerBooks: "101" })
	})
	it("counts only canonical owned invoices and collections; invoice withholding never becomes certificate credit", async () => {
		const invoiceId = (
			await pool.query(`INSERT INTO sales_invoice(company_id,invoice_no,status,transaction_date,posted_at,record_origin,withholding_tax)
		 VALUES('company-a','REAL-1','paid','2025-06-01','2025-06-01','system_issued',12) RETURNING id`)
		).rows[0].id
		const journalId = await entry()
		await pool.query(
			`UPDATE gl_journal_entries SET source_document_type='sales_invoice',source_document_id=$2 WHERE id=$1`,
			[journalId, String(invoiceId)]
		)
		await pool.query(`UPDATE sales_invoice SET canonical_journal_entry_id=$2 WHERE id=$1`, [
			invoiceId,
			journalId,
		])
		const paymentId = (
			await pool.query(
				`INSERT INTO sales_payments(sales_invoice_id,status,amount,received_at) VALUES($1,'posted',100.50,'2025-06-01') RETURNING id`,
				[invoiceId]
			)
		).rows[0].id
		const receiptJournalId = await entry({
			module: "payments",
			lines: [
				["1010", "100.50", "0"],
				["1100", "0", "100.50"],
			],
		})
		await pool.query(
			`UPDATE gl_journal_entries SET source_document_type='sales_payment',source_document_id=$2 WHERE id=$1`,
			[receiptJournalId, String(paymentId)]
		)
		await pool.query(`UPDATE sales_payments SET canonical_journal_entry_id=$2 WHERE id=$1`, [
			paymentId,
			receiptJournalId,
		])
		await pool.query(
			`INSERT INTO sales_invoice(company_id,invoice_no,status,transaction_date,posted_at,record_origin,withholding_tax) VALUES ('company-b','FOREIGN','paid','2025-06-01','2025-06-01','system_issued',999)`
		)
		const result = await prefill()
		const checks = result.sourceReview!.sourceChecks!
		for (const source of ["issued_invoices", "customer_collections"])
			expect(checks.find(check => check.source === source)).toMatchObject({
				status: "available",
				recordCount: 1,
			})
		expect(checks.find(check => check.source === "invoice_withholding")).toMatchObject({
			status: "review_required",
			recordCount: 1,
		})
		expect(checks.find(check => check.source === "received_2307")?.status).toBe("unsupported")
		expect(result.formData).not.toHaveProperty("taxpayerCredits")
	})
	it("validates stored identity formats, preserves a fitting original contact and never pads missing digits", async () => {
		await pool.query(
			`UPDATE companies SET rdo_code='48',zip_code='12300',registered_email='invalid',registered_phone='098213922' WHERE id='company-a'`
		)
		const result = await prefill()
		expect(result.formData).toMatchObject({
			taxpayerRdoCode: "",
			zipCode: "",
			emailAddress: "",
			taxpayerContactNumber: "098213922",
		})
		expect(
			result.sourceReview!.sourceChecks!.find(check => check.source === "company_profile")?.status
		).toBe("review_required")
		expect(
			result.sourceReview!.sourceChecks!.find(check => check.source === "registered_contact")
				?.reason
		).toContain("not independently verified")
	})
	it.each([
		{ taxpayerTin: "99999999900000" },
		{ taxpayerTin: "invalid123456789" },
		{ systemPrefill: { companyId: "company-b", filingYear: 2025 } },
		{ systemPrefill: { companyId: "company-a", filingYear: 2024 } },
		{ systemPrefill: { companyId: "company-a", filingYear: "2025" } },
	])(
		"rejects a foreign taxpayer/source snapshot through public save before writing any form or audit: %j",
		async fields => {
			const before = await recordCounts()
			await expect(
				service.saveForm(
					{
						formType: "1701",
						filingYear: 2025,
						formNumber: "MUST-NOT-SAVE",
						periodStart: input.periodStart,
						periodEnd: input.periodEnd,
						templatePath: "/bir-forms/1701.pdf",
						formData: { year: "2025", ...fields },
						status: "draft",
					},
					"actor-a"
				)
			).rejects.toThrow()
			expect(await recordCounts()).toEqual(before)
			expect(statements.some(statement => /\b(insert|update|delete)\b/i.test(statement))).toBe(
				false
			)
		}
	)
	it.each(["", "123456789", "123-456-789-00000"])(
		"keeps blank drafts and the company's matching TIN representations saveable: %j",
		async taxpayerTin => {
			const prefilled = await prefill()
			const saved = await service.saveForm(
				{
					formType: "1701",
					filingYear: 2025,
					formNumber: "OWN-TAXPAYER-DRAFT",
					periodStart: input.periodStart,
					periodEnd: input.periodEnd,
					templatePath: "/bir-forms/1701.pdf",
					status: "draft",
					formData: { year: "2025", taxpayerTin, systemPrefill: prefilled.sourceReview },
				},
				"actor-a"
			)
			expect(saved.companyId).toBe("company-a")
			expect(saved.formData.taxpayerTin).toBe(taxpayerTin)
			expect((saved.formData.systemPrefill as Record<string, unknown>).sourceChecks).toHaveLength(
				18
			)
			expect((await pool.query("SELECT company_id FROM bir_form_records")).rows).toEqual([
				{ company_id: "company-a" },
			])
		}
	)
})
