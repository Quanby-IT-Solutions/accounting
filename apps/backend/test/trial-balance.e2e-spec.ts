import { spawnSync } from "node:child_process"
import { mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { drizzle } from "drizzle-orm/node-postgres"
import { getTableConfig } from "drizzle-orm/pg-core"
import ExcelJS from "exceljs"
import { Pool } from "pg"

import { createDBClient } from "@repo/db/client"
import {
	auditLogs,
	chartOfAccounts,
	companies,
	financeChartAccounts,
	glJournalEntries,
	glJournalEntryLines,
	glPeriods,
	schema,
	trialBalanceAnnotations,
	trialBalanceRunLedgerLines,
	trialBalanceRunLines,
	trialBalanceRuns,
	users,
} from "@repo/db/schema"

import { TrialBalanceService } from "@/modules/v1/trial-balance/trial-balance.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))

// Never load application .env files or connect to an existing database.
const bin = process.env.TRIAL_BALANCE_TEST_POSTGRES_BIN
const isolated = bin ? describe : describe.skip
isolated("Trial Balance with isolated PostgreSQL", () => {
	let directory: string, pool: Pool, service: TrialBalanceService
	let started = false
	jest.setTimeout(45_000)
	const run = (command: string, args: string[]) => {
		const result = spawnSync(join(bin!, command), args, { encoding: "utf8" })
		if (result.status !== 0) throw new Error(result.stderr || result.stdout)
	}
	const quote = (name: string) => `"${name.replaceAll('"', '""')}"`
	beforeAll(async () => {
		directory = mkdtempSync(join(realpathSync(tmpdir()), "trial-balance-e2e-"))
		const data = join(directory, "data")
		run("initdb", ["-D", data, "-A", "trust", "--no-locale", "-U", "postgres"])
		run("pg_ctl", [
			"-D",
			data,
			"-l",
			join(directory, "postgres.log"),
			"-o",
			`-F -k ${directory} -c listen_addresses=''`,
			"-w",
			"start",
		])
		started = true
		// One connection catches lookups that accidentally escape a locked transaction.
		pool = new Pool({
			host: directory,
			user: "postgres",
			database: "postgres",
			max: 1,
			connectionTimeoutMillis: 2000,
		})
		for (const table of [
			companies,
			users,
			chartOfAccounts,
			financeChartAccounts,
			glJournalEntries,
			glJournalEntryLines,
			glPeriods,
			trialBalanceRuns,
			trialBalanceRunLines,
			trialBalanceRunLedgerLines,
			trialBalanceAnnotations,
			auditLogs,
		]) {
			const config = getTableConfig(table)
			const columns = config.columns.map(
				column =>
					`${quote(column.name)} ${"enumValues" in column && column.enumValues ? "text" : column.getSQLType()}${column.primary ? " PRIMARY KEY" : ""}`
			)
			await pool.query(`CREATE TABLE ${quote(config.name)} (${columns.join(",")})`)
		}
		await pool.query(`
			INSERT INTO companies(id,legal_name) VALUES('company-a','Example Company A'),('company-b','Example Company B');
			INSERT INTO users(id,company_id,name,fullname) VALUES('actor-a','company-a','Accountant A','Accountant A'),('actor-b','company-b','Accountant B','Accountant B');
			INSERT INTO finance_chart_accounts(id,account_code,title,classification,normal_balance) VALUES
			(1,'1000','Global cash','Asset','debit'),(2,'3000','Global equity','Equity','credit'),(3,'5000','Unused expense','Expense','debit');
			INSERT INTO chart_of_accounts(company_id,account_code,account_name,account_type,normal_balance) VALUES
			('company-a','1000','Company cash','asset','debit'),('company-a','3000','Company equity','equity','credit'),('company-a','5000','Unused expense','expense','debit'),('company-b','1000','Other company cash','asset','debit');
			INSERT INTO gl_periods(company_id,fiscal_year,period_no,label,status)
			SELECT 'company-a','2023',n,'2023-'||lpad(n::text,2,'0'),'Closed' FROM generate_series(1,12) n;
			INSERT INTO gl_journal_entries(id,company_id,entry_date,description,reference_no,period,fiscal_year,status,source_module,source_document_type,source_document_id) VALUES
			(1,'company-a','2022-12-31 15:59:59','Opening','OPEN','2022-12','2022','Posted','opening-balance','opening','opening-a'),
			(2,'company-a','2022-12-31 16:00:00','January','JAN','2023-01','2023','Posted','general-journal','manual','2'),
			(3,'company-a','2023-02-01 04:00:00','February','FEB','2023-02','2023','Posted','general-journal','manual','3'),
			(4,'company-a','2023-12-31 16:00:00','Next year','NEXT','2024-01','2024','Posted','general-journal','manual','4'),
			(5,'company-b','2023-02-01 04:00:00','Other tenant','OTHER','2023-02','2023','Posted','general-journal','manual','5'),
			(6,'company-a','2023-06-01 04:00:00','Unposted','DRAFT','2023-06','2023','Draft','general-journal','manual','6');
			INSERT INTO gl_journal_entry_lines(entry_id,line_no,account_id,debit_amount,credit_amount) VALUES
			(1,1,1,100,0),(1,2,2,0,100),(2,1,1,0.10,0),(2,2,2,0,0.10),(3,1,1,0.20,0),(3,2,2,0,0.20),
			(4,1,1,999,0),(4,2,2,0,999),(5,1,1,888,0),(6,1,1,777,0);
		`)
		jest
			.mocked(createDBClient)
			.mockReturnValue(drizzle({ client: pool, schema }) as ReturnType<typeof createDBClient>)
		service = new TrialBalanceService()
	})
	afterAll(async () => {
		await pool?.end()
		if (started) run("pg_ctl", ["-D", join(directory, "data"), "-m", "immediate", "-w", "stop"])
		if (directory) rmSync(directory, { recursive: true, force: true })
	})
	it("generates, reconciles, reviews and exports one company-scoped annual snapshot", async () => {
		const periodId = (
			await pool.query(
				"SELECT id FROM gl_periods WHERE company_id='company-a' AND fiscal_year='2023' AND period_no=2"
			)
		).rows[0].id as number
		const monthly = await service.generate({ periodId, mode: "draft" }, "actor-a")
		expect(monthly).toMatchObject({
			reportScope: "monthly",
			periodId,
			periodStart: "2023-02-01",
			periodEnd: "2023-02-28",
			totalDebit: "100.30",
			sourceLineCount: 2,
		})
		expect(monthly.lines.find(line => line.accountCode === "1000")).toMatchObject({
			beginningBalance: "100.10",
			periodDebit: "0.20",
			endingDebit: "100.30",
		})
		const report = await service.generate(
			{ reportScope: "annual", fiscalYear: "2023", mode: "official" },
			"actor-a"
		)
		expect(report).toMatchObject({
			companyName: "Example Company A",
			reportScope: "annual",
			periodStart: "2023-01-01",
			periodEnd: "2023-12-31",
			ledgerSnapshotAvailable: true,
			isBalanced: true,
			totalDebit: "100.30",
			totalCredit: "100.30",
			sourceLineCount: 4,
		})
		expect(report.lines).toHaveLength(3)
		const cash = report.lines.find(line => line.accountCode === "1000")!
		expect(cash).toMatchObject({
			accountName: "Company cash",
			beginningBalance: "100.00",
			periodDebit: "0.30",
			endingDebit: "100.30",
		})
		expect(report.lines.find(line => line.accountCode === "5000")?.endingDebit).toBe("0.00")
		const ledger = await service.ledger({ runId: report.id, lineId: cash.id }, "actor-a")
		expect(ledger).toMatchObject({
			status: "available",
			openingBalance: "100.00",
			closingBalance: "100.30",
			difference: "0.00",
			isReconciled: true,
		})
		expect(ledger.entries.map(row => row.date)).toEqual(["2023-01-01", "2023-02-01"])
		expect(ledger.months).toHaveLength(12)
		expect(
			await service.ledger({ runId: report.id, lineId: cash.id, month: 2 }, "actor-a")
		).toMatchObject({
			openingBalance: "100.10",
			periodDebit: "0.20",
			closingBalance: "100.30",
			difference: "0.00",
		})
		for (const denied of [
			() => service.get(report.id, "actor-b"),
			() => service.review({ id: report.id }, "actor-b"),
			() => service.createAnnotation({ id: report.id, comment: "Foreign tenant" }, "actor-b"),
			() => service.exportRun({ id: report.id, format: "xlsx" }, "actor-b"),
			() => service.ledger({ runId: report.id, lineId: cash.id }, "actor-b"),
		])
			await expect(denied()).rejects.toThrow(/not found/i)
		await expect(
			service.exportRun({ id: report.id, format: "xlsx", final: true }, "actor-a")
		).rejects.toThrow(/review/i)
		await service.review({ id: report.id, annotation: "Verified" }, "actor-a")
		const xlsx = await service.exportRun({ id: report.id, format: "xlsx", final: true }, "actor-a")
		expect(xlsx.run.status).toBe("final")
		const workbook = new ExcelJS.Workbook()
		await workbook.xlsx.load(Buffer.from(xlsx.content, "base64") as any)
		expect(workbook.worksheets.map(sheet => sheet.name)).toEqual([
			"ANNUAL",
			"ANNUAL ROUNDED",
			"Ledger",
		])
		expect(xlsx.fileName.toLowerCase()).toContain("example-company-a")
		expect(
			(await service.exportRun({ id: report.id, format: "csv" }, "actor-a")).content
		).toContain("100.30")
		const pdf = await service.exportRun({ id: report.id, format: "pdf" }, "actor-a")
		expect(Buffer.from(pdf.content, "base64").subarray(0, 4).toString()).toBe("%PDF")
		await pool.query(
			"UPDATE gl_journal_entry_lines SET debit_amount=0.11 WHERE entry_id=2 AND account_id=1"
		)
		expect(await service.ledger({ runId: report.id, lineId: cash.id }, "actor-a")).toMatchObject({
			status: "stale",
			closingBalance: "100.30",
			isReconciled: true,
		})
		expect((await service.get(report.id, "actor-a")).totalDebit).toBe("100.30")
		await expect(
			service.exportRun({ id: report.id, format: "xlsx", final: true }, "actor-a")
		).rejects.toThrow(/changed|regenerate/i)
	})
})
