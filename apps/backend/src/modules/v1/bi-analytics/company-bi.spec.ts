import { BadRequestException, ForbiddenException } from "@nestjs/common"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { drizzle } from "drizzle-orm/node-postgres"
import { PgDialect } from "drizzle-orm/pg-core"
import { Pool } from "pg"

import {
	CompanyBiSnapshotSchema,
	createDefaultCompanyBiDefinition,
	type CompanyBiFilters,
} from "@repo/contracts/company-bi"
import { createDBClient } from "@repo/db/client"

import { requireCompanyActor } from "@/common/security/actor-policy"
import { assertActionPageAccess } from "@/common/security/page-access"

import {
	companyBiCollectionCte,
	companyBiLedgerCte,
	companyBiRange,
	companyBiSeries,
} from "./company-bi.model"
import { CompanyBiService } from "./company-bi.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/security/actor-policy", () => ({ requireCompanyActor: jest.fn() }))
jest.mock("@/common/security/page-access", () => ({ assertActionPageAccess: jest.fn() }))

const filters: CompanyBiFilters = {
	dateFrom: "2026-05-01",
	dateTo: "2026-05-31",
	granularity: "month",
}
const sqlText = (query: ReturnType<typeof companyBiLedgerCte>) => new PgDialect().sqlToQuery(query)

describe("company BI query boundaries", () => {
	it("uses inclusive Manila dates and the preceding equal-length period", () => {
		expect(companyBiRange(filters)).toMatchObject({
			from: "2026-04-30T16:00:00.000Z",
			to: "2026-05-31T16:00:00.000Z",
			previousFrom: "2026-03-30T16:00:00.000Z",
			days: 31,
		})
		expect(() => companyBiRange({ ...filters, dateFrom: "2026-02-30" })).toThrow(
			BadRequestException
		)
		expect(() => companyBiRange({ ...filters, dateTo: "2026-04-01" })).toThrow(BadRequestException)
	})
	it("parameterizes company and branch ownership and does not drop reversed or inactive historical accounts", () => {
		const query = sqlText(
			companyBiLedgerCte("company-a", { ...filters, branchId: 1 }, "2026-06-15T12:00:00.000Z")
		)
		expect(query.sql).toContain("e.company_id =")
		expect(query.sql).toContain("e.status IN ('Posted', 'Reversed')")
		expect(query.sql).toContain("LEFT JOIN owned_accounts a ON a.account_code = f.account_code")
		expect(query.sql).not.toContain("is_active")
		expect(query.params).toContain("company-a")
		expect(query.params).toContain(1)
		expect(query.sql).not.toContain("company-a")
	})
	it("collections use receipt dates and signed payment reversals without filtering parent invoice status", () => {
		const query = sqlText(companyBiCollectionCte("company-a", filters))
		expect(query.sql).toContain("pay.status IN ('posted', 'refund')")
		expect(query.sql).toContain("pay.received_at >= p.previous_from")
		expect(query.sql).not.toContain("i.transaction_date")
		expect(query.sql).not.toContain("i.status")
	})
	it("only accepts series defined by the fixed dataset catalog", () => {
		expect(companyBiSeries("profitability-trend")).toBe("profit")
		expect(companyBiSeries("profitability-trend", "expenses")).toBe("expenses")
		expect(() => companyBiSeries("receivables", "revenue")).toThrow(BadRequestException)
	})
})

// This suite creates its own Unix-socket PostgreSQL cluster. It never uses DATABASE_URL.
const postgresBin = process.env.COMPANY_BI_TEST_POSTGRES_BIN
const integration = postgresBin ? describe : describe.skip

integration("company BI with real PostgreSQL aggregation and transactions", () => {
	let directory: string
	let pool: Pool
	let service: CompanyBiService
	let started = false
	const run = (command: string, args: string[]) => {
		const result = spawnSync(join(postgresBin!, command), args, { encoding: "utf8" })
		if (result.status !== 0) throw new Error(result.stderr || result.stdout)
	}
	beforeAll(async () => {
		directory = mkdtempSync(join(tmpdir(), "company-bi-"))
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
		const db = drizzle({ client: pool })
		;(createDBClient as jest.Mock).mockReturnValue(db)
		;(requireCompanyActor as jest.Mock).mockImplementation(async (id: string) => {
			if (id === "denied") throw new ForbiddenException("Company access denied")
			return {
				id,
				companyId: id === "admin-b" ? "company-b" : "company-a",
				isAdmin: id.startsWith("admin"),
				name: id,
			}
		})
		;(assertActionPageAccess as jest.Mock).mockImplementation(
			async (actor: { id: string }, policy: { routes: string[] }) => {
				if (actor.id === "viewer" && !policy.routes.includes("/accounting/bi-analytics"))
					throw new ForbiddenException("Source page is not enabled")
			}
		)
		service = new CompanyBiService()
		await pool.query(`
			CREATE TABLE branches(id integer PRIMARY KEY, company_id text, name text);
			CREATE TABLE chart_of_accounts(company_id text, account_code text, account_name text, account_type text, is_active boolean DEFAULT true);
			CREATE TABLE finance_chart_accounts(id integer PRIMARY KEY, account_code text);
			CREATE TABLE customers(id integer PRIMARY KEY, company_id text, name text);
			CREATE TABLE suppliers(id integer PRIMARY KEY, company_id text, name text);
			CREATE TABLE gl_journal_entries(id integer PRIMARY KEY, company_id text, entry_date timestamp, reference_no text, description text, customer_id integer, supplier_id integer, branch_id integer, status text);
			CREATE TABLE gl_journal_entry_lines(id integer PRIMARY KEY, entry_id integer, account_id integer, debit_amount numeric(16,2), credit_amount numeric(16,2), remarks text);
			CREATE TABLE sales_invoices(id integer PRIMARY KEY, company_id text, customer_id integer, branch_id integer, invoice_no text, receipt_no text, transaction_no text, transaction_date timestamp, status text);
			CREATE TABLE sales_payments(id integer PRIMARY KEY, sales_invoice_id integer, received_at timestamp, amount numeric(16,2), status text, reference_no text, payment_method text);
			CREATE TABLE bi_company_dashboards(company_id text PRIMARY KEY, definition jsonb, revision integer DEFAULT 1, updated_by_id text, created_at timestamp DEFAULT now(), updated_at timestamp DEFAULT now());
			CREATE TABLE audit_logs(company_id text, user_id text, user_name text, action text, module text, entity_name text, entity_id text, activity text, new_values jsonb);
		`)
	}, 30000)
	beforeEach(async () => {
		await pool.query(`
			TRUNCATE branches, chart_of_accounts, finance_chart_accounts, customers, suppliers, gl_journal_entries, gl_journal_entry_lines, sales_invoices, sales_payments, bi_company_dashboards, audit_logs;
			INSERT INTO branches VALUES (1,'company-a','Main'), (2,'company-b','Secret branch'), (3,'company-a','Second');
			INSERT INTO customers VALUES (1,'company-a','Local customer'), (2,'company-b','Secret customer');
			INSERT INTO suppliers VALUES (1,'company-a','Local supplier');
			INSERT INTO finance_chart_accounts VALUES (1,'4000'),(2,'4100'),(3,'5000'),(4,'1100'),(5,'2110'),(6,'1000');
			INSERT INTO chart_of_accounts VALUES
				('company-a','4000','Sales','income',false),('company-a','4100','Returns','contra_income',true),
				('company-a','5000','Cost of sales','expense',true),('company-a','1100','Receivables','asset',true),
				('company-a','2110','Payables','liability',true),('company-a','1000','Cash','asset',true),
				('company-b','4000','Secret sales','income',true);
			INSERT INTO gl_journal_entries VALUES
				(1,'company-a','2026-04-30 16:00','JE-1','First boundary sale',1,null,1,'Posted'),
				(2,'company-a','2026-05-01 00:00','JE-2','Reversed original remains',1,null,1,'Reversed'),
				(3,'company-a','2026-05-03 00:00','JE-3','Partial return',1,null,1,'Posted'),
				(4,'company-a','2026-05-04 00:00','JE-4','Cost of sales',null,1,1,'Posted'),
				(5,'company-a','2026-05-05 00:00','JE-5','Collection',1,null,1,'Posted'),
				(6,'company-a','2026-06-01 00:00','JE-6','Payment after selected period',null,1,1,'Posted'),
				(7,'company-a','2026-05-31 16:00','JE-7','Next Manila month',1,null,1,'Posted'),
				(8,'company-b','2026-05-02 00:00','SECRET','Foreign sale',2,null,2,'Posted'),
				(9,'company-a','2026-04-15 00:00','JE-9','Previous period',1,null,1,'Posted'),
				(10,'company-a','2026-05-20 00:00','JE-10','Draft expense',null,1,1,'Draft'),
				(11,'company-a','2026-05-25 00:00','JE-11','Foreign customer assigned to owned entry',2,null,3,'Posted'),
				(12,'company-a','2026-05-28 00:00','JE-12','Expense reversal',null,1,1,'Posted');
			INSERT INTO gl_journal_entry_lines VALUES
				(1,1,1,0,100,null),(2,1,4,100,0,null),
				(3,2,1,0,200,null),(4,2,4,200,0,null),
				(5,3,2,20,0,null),(6,3,4,0,20,null),
				(7,4,3,350,0,null),(8,4,5,0,350,null),
				(9,5,4,0,40,null),(10,5,6,40,0,null),
				(11,6,5,50,0,null),(12,6,6,0,50,null),
				(13,7,1,0,999,null),(14,7,4,999,0,null),
				(15,8,1,0,10000,null),(16,9,1,0,50,null),(17,9,4,50,0,null),
				(18,10,3,999,0,null),(19,11,1,0,10,null),(20,11,4,10,0,null),
				(21,12,3,0,50,null),(22,12,5,50,0,null);
			INSERT INTO sales_invoices VALUES
				(1,'company-a',1,1,'OLD-1','R-1','T-1','2025-01-01','refunded'),
				(2,'company-b',2,2,'SECRET','SECRET','SECRET','2026-05-01','posted'),
				(3,'company-a',2,3,'OLD-3','R-3','T-3','2025-02-01','voided');
			INSERT INTO sales_payments VALUES
				(1,1,'2026-04-30 16:00',100,'posted','PAY-1','cash'),
				(2,1,'2026-05-05 00:00',-10,'refund','REV-1','cash'),
				(3,1,'2026-04-01 00:00',20,'posted','PREV-1','cash'),
				(4,1,'2026-05-31 16:00',300,'posted','NEXT-1','cash'),
				(5,2,'2026-05-01 00:00',99999,'posted','SECRET','cash'),
				(6,3,'2026-05-06 00:00',5,'posted','PAY-3','cash');
		`)
	})
	afterAll(async () => {
		await pool?.end()
		if (started) run("pg_ctl", ["-D", join(directory, "data"), "-w", "stop"])
		if (directory) rmSync(directory, { recursive: true, force: true })
	}, 30000)
	const metric = (snapshot: Awaited<ReturnType<CompanyBiService["getData"]>>, key: string) =>
		snapshot.datasets.find(dataset => dataset.key === key)!

	it("reconciles SQL financial totals, posted adjustments, reversals, current controls and receipt dates", async () => {
		const snapshot = await service.getData(filters, "admin-a")
		expect(CompanyBiSnapshotSchema.safeParse(snapshot).success).toBe(true)
		expect(Number(metric(snapshot, "revenue").total)).toBe(290)
		expect(Number(metric(snapshot, "expenses").total)).toBe(300)
		expect(Number(metric(snapshot, "profit").total)).toBe(-10)
		expect(Number(metric(snapshot, "receivables").total)).toBe(1299)
		expect(Number(metric(snapshot, "payables").total)).toBe(250)
		expect(Number(metric(snapshot, "collections").total)).toBe(95)
		expect(metric(snapshot, "revenue").comparison).toMatchObject({
			previous: "50.00",
			change: "240.00",
			percent: 480,
		})
		expect(metric(snapshot, "collections").comparison).toMatchObject({
			previous: "20.00",
			change: "75.00",
			percent: 375,
		})
		expect(metric(snapshot, "receivables").comparison).toBeNull()
		expect(metric(snapshot, "revenue-by-customer").rows).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					key: "unassigned",
					label: "Unassigned",
					values: { value: "10.00" },
				}),
			])
		)
		expect(JSON.stringify(snapshot)).not.toContain("Secret")
	})
	it("reconciles canonical and legacy payable accounts in totals and drilldown without foreign entries", async () => {
		await pool.query(`
			INSERT INTO finance_chart_accounts VALUES (7,'2000');
			INSERT INTO chart_of_accounts VALUES
				('company-a','2000','Accounts Payable','liability',true),
				('company-b','2000','Secret payables','liability',true);
			INSERT INTO gl_journal_entries VALUES
				(13,'company-a','2026-05-20','JE-13','Canonical payable',null,1,1,'Posted'),
				(14,'company-b','2026-05-20','SECRET-AP','Foreign payable',null,null,2,'Posted');
			INSERT INTO gl_journal_entry_lines VALUES (23,13,7,0,75,null),(24,14,7,0,99999,null);
		`)
		const snapshot = await service.getData(filters, "admin-a")
		expect(Number(metric(snapshot, "payables").total)).toBe(325)
		const records = await service.getRecords(
			{ ...filters, datasetKey: "payables", page: 1, pageSize: 25 },
			"admin-a"
		)
		expect(Number(records.aggregateTotal)).toBe(325)
		expect(records.rows).toHaveLength(4)
		expect(records.rows.some(row => row.reference === "JE-13")).toBe(true)
		expect(JSON.stringify(records)).not.toContain("SECRET-AP")
	})
	it("recognizes a company configured only with the canonical payable account", async () => {
		await pool.query(`
			UPDATE finance_chart_accounts SET account_code='2000' WHERE account_code='2110';
			UPDATE chart_of_accounts SET account_code='2000' WHERE company_id='company-a' AND account_code='2110';
		`)
		const snapshot = await service.getData(filters, "admin-a")
		expect(metric(snapshot, "payables").status).toBe("ready")
		expect(Number(metric(snapshot, "payables").total)).toBe(250)
	})
	it("applies owned branch filters to current balances too and rejects foreign branches", async () => {
		const snapshot = await service.getData({ ...filters, branchId: 3 }, "admin-a")
		expect(Number(metric(snapshot, "revenue").total)).toBe(10)
		expect(Number(metric(snapshot, "receivables").total)).toBe(10)
		await expect(service.getData({ ...filters, branchId: 2 }, "admin-a")).rejects.toThrow(
			"selected branch"
		)
	})
	it("shows missing mappings as unavailable and true zero activity as empty", async () => {
		await pool.query(
			"DELETE FROM chart_of_accounts WHERE company_id='company-a' AND account_code='5000'"
		)
		let snapshot = await service.getData(filters, "admin-a")
		expect(metric(snapshot, "expenses")).toMatchObject({
			status: "unavailable",
			total: null,
			rows: [],
		})
		expect(metric(snapshot, "profit").status).toBe("unavailable")
		await pool.query(
			"DELETE FROM gl_journal_entry_lines; DELETE FROM gl_journal_entries; INSERT INTO chart_of_accounts VALUES ('company-a','5000','Cost of sales','expense',true)"
		)
		snapshot = await service.getData(filters, "admin-a")
		expect(metric(snapshot, "revenue")).toMatchObject({ status: "empty", total: "0" })
	})
	it("drilldowns reconcile sums, page correctly, and withhold unauthorized source links", async () => {
		const records = await service.getRecords(
			{
				...filters,
				datasetKey: "profitability-trend",
				seriesKey: "profit",
				bucketKey: "2026-05-01",
				page: 1,
				pageSize: 2,
			},
			"admin-a"
		)
		expect(records.total).toBe(6)
		expect(Number(records.aggregateTotal)).toBe(-10)
		expect(records.rows).toHaveLength(2)
		expect(
			records.rows.every(
				row =>
					row.sourceHref ===
					`/accounting/general-journal?search=${encodeURIComponent(row.reference)}`
			)
		).toBe(true)
		const receipts = await service.getRecords(
			{ ...filters, datasetKey: "collections", page: 1, pageSize: 25 },
			"viewer"
		)
		expect(Number(receipts.aggregateTotal)).toBe(95)
		expect(receipts.rows).toHaveLength(3)
		expect(receipts.rows.every(row => row.sourceHref === null)).toBe(true)
		expect(receipts.rows.some(row => Number(row.amount) === -10)).toBe(true)
		await expect(
			service.getRecords(
				{
					...filters,
					datasetKey: "revenue-by-customer",
					bucketKey: "customer:2",
					page: 1,
					pageSize: 25,
				},
				"admin-a"
			)
		).rejects.toThrow("bucket")
	})
	it("preserves negative current balances and handles zero comparison denominators", async () => {
		await pool.query(`
			INSERT INTO gl_journal_entries VALUES (13,'company-a','2026-06-02','JE-13','Credit control balances',null,null,1,'Posted');
			INSERT INTO gl_journal_entry_lines VALUES (23,13,4,0,2000,null),(24,13,5,1000,0,null);
		`)
		const snapshot = await service.getData(
			{ ...filters, dateFrom: "2026-01-01", dateTo: "2026-01-31" },
			"admin-a"
		)
		expect(Number(metric(snapshot, "receivables").total)).toBe(-701)
		expect(Number(metric(snapshot, "payables").total)).toBe(-750)
		const second = await service.getData({ ...filters, branchId: 3 }, "admin-a")
		expect(metric(second, "revenue").comparison).toMatchObject({ previous: "0", percent: null })
	})
	it("groups Manila day and week buckets without including a neighboring period's receipts", async () => {
		const daily = await service.getData({ ...filters, granularity: "day" }, "admin-a")
		expect(metric(daily, "profitability-trend").rows).toHaveLength(31)
		expect(metric(daily, "profitability-trend").rows[0]).toMatchObject({
			key: "2026-05-01",
			values: { revenue: "300.00" },
		})
		expect(metric(daily, "collections-trend").rows.at(-1)).toMatchObject({
			key: "2026-05-31",
			values: { collections: "0" },
		})
		const weekly = await service.getData(
			{ ...filters, dateFrom: "2026-05-05", dateTo: "2026-05-10", granularity: "week" },
			"admin-a"
		)
		expect(metric(weekly, "collections-trend").rows).toEqual([
			{ key: "2026-05-04", label: "2026-05-04", values: { collections: "-5.00" } },
		])
		const records = await service.getRecords(
			{
				...filters,
				dateFrom: "2026-05-05",
				dateTo: "2026-05-10",
				granularity: "week",
				datasetKey: "collections-trend",
				bucketKey: "2026-05-04",
				page: 1,
				pageSize: 25,
			},
			"admin-a"
		)
		expect(Number(records.aggregateTotal)).toBe(-5)
		expect(records.total).toBe(2)
	})
	it("reads a virtual preset without creating state and isolates company definitions", async () => {
		expect(await service.getDefinition("viewer")).toMatchObject({
			revision: 0,
			updatedAt: null,
			canEdit: false,
		})
		expect(
			(await pool.query("SELECT count(*)::int AS count FROM bi_company_dashboards")).rows[0].count
		).toBe(0)
		await expect(
			service.saveDefinition(
				{ definition: createDefaultCompanyBiDefinition(), expectedRevision: 0 },
				"viewer"
			)
		).rejects.toThrow("administrators")
		await service.saveDefinition(
			{ definition: createDefaultCompanyBiDefinition(), expectedRevision: 0 },
			"admin-a"
		)
		expect((await service.getDefinition("admin-b")).revision).toBe(0)
		await expect(service.getData(filters, "denied")).rejects.toThrow("Company access denied")
	})
	it("serializes concurrent first saves, rejects stale revisions and preserves deliberate empty dashboards", async () => {
		const input = { definition: createDefaultCompanyBiDefinition(), expectedRevision: 0 }
		const outcomes = await Promise.allSettled([
			service.saveDefinition(input, "admin-a"),
			service.saveDefinition(input, "admin-a"),
		])
		expect(outcomes.filter(result => result.status === "fulfilled")).toHaveLength(1)
		expect(outcomes.filter(result => result.status === "rejected")).toHaveLength(1)
		expect((await pool.query("SELECT count(*)::int AS count FROM audit_logs")).rows[0].count).toBe(
			1
		)
		await service.saveDefinition(
			{ definition: { widgets: [], layouts: { lg: [] } }, expectedRevision: 1 },
			"admin-a"
		)
		expect(await service.getDefinition("admin-a")).toMatchObject({
			revision: 2,
			definition: { widgets: [], layouts: { lg: [] } },
		})
		await expect(
			service.saveDefinition({ ...input, expectedRevision: 1 }, "admin-a")
		).rejects.toThrow("changed in another session")
	})
	it("exports the company snapshot and exact saved revision with a scoped audit entry", async () => {
		const output = await service.exportDashboard(
			{ ...filters, revision: 0, format: "xlsx" },
			"viewer"
		)
		expect(output.revision).toBe(0)
		expect(Number(metric(output.snapshot, "profit").total)).toBe(-10)
		expect(JSON.stringify(output)).not.toContain("Secret")
		expect((await pool.query("SELECT company_id, action FROM audit_logs")).rows).toEqual([
			{ company_id: "company-a", action: "export" },
		])
		await expect(
			service.exportDashboard({ ...filters, revision: 1, format: "pdf" }, "admin-a")
		).rejects.toThrow("layout changed")
	})
})
