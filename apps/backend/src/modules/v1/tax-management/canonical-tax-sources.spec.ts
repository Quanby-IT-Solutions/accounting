import { BadRequestException, ForbiddenException, NotFoundException } from "@nestjs/common"
import { spawnSync } from "node:child_process"
import { mkdtempSync, realpathSync, rmSync } from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { drizzle } from "drizzle-orm/node-postgres"
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core"
import { Pool } from "pg"

import { createDBClient } from "@repo/db/client"
import {
	apSupplierInvoiceLines,
	apSupplierInvoices,
	auditLogs,
	chartOfAccounts,
	companies,
	financeChartAccounts,
	glJournalEntries,
	glJournalEntryLines,
	refundTransactions,
	salesInvoiceLines,
	salesInvoices,
	salesReturns,
	taxComputationRecords,
	taxScheduleTemplates,
	taxTypes,
	users,
} from "@repo/db/schema"

import { requireCompanyActor } from "@/common/security/actor-policy"
import { assertActionPageAccess } from "@/common/security/page-access"

import { canonicalTaxSources } from "./canonical-tax-sources"
import { TaxManagementService } from "./tax-management.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	canWriteCompanyAccounting: (actor: { isAdmin: boolean; role: string }) =>
		actor.isAdmin || actor.role === "accountant",
}))
jest.mock("@/common/security/page-access", () => ({ assertActionPageAccess: jest.fn() }))

const bin = process.env.CANONICAL_TAX_TEST_POSTGRES_BIN
const integration = bin ? describe : describe.skip
const quote = (s: string) => `"${s.replaceAll('"', '""')}"`
integration("canonical tax sources without legacy invoice ledgers", () => {
	let dir: string,
		pool: Pool,
		db: ReturnType<typeof drizzle>,
		service: TaxManagementService,
		started = false
	const run = (cmd: string, args: string[]) => {
		const r = spawnSync(join(bin!, cmd), args, {
			encoding: "utf8",
			stdio: cmd === "pg_ctl" ? "ignore" : undefined,
			timeout: 40_000,
			windowsHide: true,
		})
		if (r.status !== 0) throw new Error(r.error?.message || r.stderr || r.stdout || `${cmd} failed`)
	}
	const period = "2026-03",
		start = new Date("2026-02-28T16:00:00Z"),
		end = new Date("2026-03-31T16:00:00Z")
	const read = (
		companyId = "a",
		branchId: number | null = null,
		applicability: "AP" | "AR" | "All" = "All"
	) => canonicalTaxSources(db as never, { companyId, branchId }, start, end, period, applicability)
	async function sale(id: number, companyId = "a", extra: Record<string, unknown> = {}) {
		await db.insert(glJournalEntries).values({
			id,
			companyId,
			branchId: null,
			status: "Posted",
			sourceModule: "sales-invoice",
			sourceDocumentType: "sales_invoice",
			sourceDocumentId: String(id),
			entryDate: start,
			description: "Sale",
			referenceNo: `JE-${id}`,
			period,
			currencyCode: null,
			fiscalYear: "2026",
		})
		await db.insert(salesInvoices).values({
			id,
			companyId,
			branchId: null,
			receiptNo: `S-${id}`,
			invoiceNo: `S-${id}`,
			transactionNo: `T-${id}`,
			recordOrigin: "system_issued",
			status: "posted",
			canonicalJournalEntryId: id,
			postedAt: start,
			transactionDate: new Date("2026-03-03T01:00:00Z"),
			sellerVatRegistrationType: "non_vat",
			historicalFactsConfirmed: false,
			historicalReceivableConfirmed: false,
			evidenceType: null,
			netAmount: "100",
			amountPaid: "0",
			balanceDue: "100",
			...extra,
		})
		await db.insert(salesInvoiceLines).values({
			id,
			salesInvoiceId: id,
			lineNo: 1,
			description: "Source item",
			netAmount: "100",
			grossAmount: "100",
			discountAmount: "0",
			quantity: "1",
			unitPrice: "100",
			vatInclusive: false,
			outputVatAmount: "0",
			filingAccountCode: null,
			filingTaxTypeId: null,
		})
	}
	async function purchase(
		id: number,
		companyId = "a",
		recoverable = true,
		extra: Record<string, unknown> = {}
	) {
		await db.insert(glJournalEntries).values({
			id: 1000 + id,
			companyId,
			branchId: null,
			status: "Posted",
			sourceModule: "accounts-payable",
			sourceDocumentType: "ap_supplier_invoice",
			sourceDocumentId: String(id),
			entryDate: start,
			description: "Purchase",
			referenceNo: `AP-JE-${id}`,
			period,
			fiscalYear: "2026",
		})
		await db.insert(glJournalEntryLines).values({
			entryId: 1000 + id,
			lineNo: 1,
			accountId: null,
			debitAmount: recoverable ? "12" : "0",
			creditAmount: "0",
			remarks: "Input tax",
		})
		await db.insert(apSupplierInvoices).values({
			id,
			companyId,
			branchId: null,
			invoiceNo: `P-${id}`,
			invoiceDate: new Date("2026-03-04T01:00:00Z"),
			postingStatus: "posted",
			journalEntryId: 1000 + id,
			approvalStatus: "approved",
			historicalRecord: false,
			historicalFactsConfirmed: false,
			historicalPayableConfirmed: false,
			grossAmount: "100",
			taxAmount: "12",
			totalAmount: "112",
			...extra,
		})
		await db.insert(apSupplierInvoiceLines).values({
			id,
			supplierInvoiceId: id,
			lineNo: 1,
			description: "Purchase item",
			quantity: "1",
			unitCost: "100",
			taxAmount: "12",
			lineTotal: "112",
			filingAccountCode: null,
			filingTaxTypeId: null,
		})
	}
	beforeAll(async () => {
		dir = mkdtempSync(join(realpathSync(tmpdir()), "canonical-tax-"))
		run("initdb", ["-D", join(dir, "data"), "-A", "trust", "--no-locale", "-U", "postgres"])
		const reservation = createServer()
		const port = await new Promise<number>((resolve, reject) => {
			reservation.once("error", reject)
			reservation.listen({ host: "127.0.0.1", port: 0 }, () => {
				const address = reservation.address()
				if (!address || typeof address === "string")
					return reject(new Error("Test port unavailable"))
				reservation.close(error => (error ? reject(error) : resolve(address.port)))
			})
		})
		run("pg_ctl", [
			"-D",
			join(dir, "data"),
			"-l",
			join(dir, "postgres.log"),
			"-o",
			`-F -h 127.0.0.1 -p ${port}`,
			"-w",
			"start",
		])
		started = true
		pool = new Pool({ host: "127.0.0.1", port, user: "postgres", database: "postgres" })
		db = drizzle({ client: pool })
		for (const table of [
			companies,
			users,
			chartOfAccounts,
			financeChartAccounts,
			taxTypes,
			taxScheduleTemplates,
			taxComputationRecords,
			salesInvoices,
			salesInvoiceLines,
			apSupplierInvoices,
			apSupplierInvoiceLines,
			glJournalEntries,
			glJournalEntryLines,
			salesReturns,
			refundTransactions,
			auditLogs,
		]) {
			const cfg = getTableConfig(table as PgTable)
			await pool.query(
				`CREATE TABLE ${quote(cfg.name)} (${cfg.columns.map(c => `${quote(c.name)} ${c.enumValues ? "text" : c.getSQLType()}${c.primary ? " PRIMARY KEY" : ""}`).join(",")})`
			)
		}
		jest.mocked(createDBClient).mockReturnValue(db as never)
		jest.mocked(requireCompanyActor).mockImplementation(
			async id =>
				({
					id,
					companyId: id === "owner-b" ? "b" : "a",
					name: id,
					isAdmin: id?.startsWith("owner"),
					role: id === "viewer" ? "member" : "accountant",
				}) as never
		)
		jest.mocked(assertActionPageAccess).mockImplementation(async actor => {
			if (actor.id === "denied") throw new ForbiddenException("Page denied")
		})
		service = new TaxManagementService()
	}, 45_000)
	afterAll(async () => {
		await pool?.end()
		if (started) run("pg_ctl", ["-D", join(dir, "data"), "-m", "immediate", "-w", "stop"])
		if (dir) rmSync(dir, { recursive: true, force: true })
	})
	beforeEach(async () => {
		await pool.query(
			"TRUNCATE sales_invoice,sales_invoice_line,purchase_invoice,purchase_invoice_line,gl_journal_entries,gl_journal_entry_lines,sales_returns,refund_transactions,tax_types,tax_schedule_templates,tax_computation_records,users,chart_of_accounts,audit_logs,companies RESTART IDENTITY"
		)
		await pool.query("INSERT INTO companies(id,business_tax_regime) VALUES('a','vat'),('b','vat')")
		await pool.query(
			`INSERT INTO users(id,company_id,name,role,"isAdmin",is_suspended,must_change_password,branch_id) VALUES('owner-a','a','Owner A','accountant',true,false,false,NULL),('owner-b','b','Owner B','accountant',true,false,false,NULL),('branch-a','a','Branch A','accountant',false,false,false,1),('viewer','a','Viewer','member',false,false,false,NULL),('denied','a','Denied','accountant',false,false,false,NULL)`
		)
		await pool.query(
			"INSERT INTO tax_types(id,code,name,rate,applicability,is_active,created_at,updated_at) VALUES(1,'OPT','Percentage tax',3,'AR',true,now(),now()),(2,'VAT','Recorded purchase VAT',12,'AP',true,now(),now()),(3,'OFF','Inactive',1,'AR',false,now(),now())"
		)
		await pool.query(
			"INSERT INTO chart_of_accounts(id,company_id,account_code,account_name,is_active) VALUES(1,'a','4010','Services',true),(2,'a','5020','Expense',true),(3,'b','9999','Foreign account',true)"
		)
		await pool.query(
			"INSERT INTO tax_schedule_templates(id,name,tax_type_id,applicable_account_codes,is_active) VALUES(1,'Percentage tax',1,ARRAY['4010'],true),(2,'Purchase VAT',2,ARRAY['5020'],true)"
		)
	})
	it("reads canonical tables only and scopes identical invoice numbers to their company", async () => {
		await sale(1)
		await sale(2, "b")
		await purchase(1)
		expect((await read()).map(l => `${l.source}:${l.invoiceId}`)).toEqual(["AP:1", "AR:1"])
		expect(
			(await pool.query("SELECT to_regclass('public.ar_invoices') AS legacy")).rows[0].legacy
		).toBeNull()
	})
	it("resolves vouchers only from the selected tax source, period, company and branch", async () => {
		await sale(1)
		await sale(2, "b")
		await purchase(1)
		const salesLine = { source: "AR", lineId: 1, period } as const
		await expect(service.sourceVoucherJournalId(salesLine, "owner-a")).resolves.toBe(1)
		await expect(
			service.sourceVoucherJournalId({ ...salesLine, source: "AP" }, "owner-a")
		).resolves.toBe(1001)
		await expect(service.sourceVoucherJournalId(salesLine, "branch-a")).rejects.toThrow(
			NotFoundException
		)
		await expect(service.sourceVoucherJournalId(salesLine, "denied")).rejects.toThrow(
			ForbiddenException
		)
		await expect(
			service.sourceVoucherJournalId({ ...salesLine, lineId: 2 }, "owner-a")
		).rejects.toThrow(NotFoundException)
		await expect(
			service.sourceVoucherJournalId({ ...salesLine, period: "2026-04" }, "owner-a")
		).rejects.toThrow(NotFoundException)
	})
	it("exports reconciled invoice amounts, posted journal references and escaped descriptions within scope", async () => {
		await sale(1)
		await sale(2, "b")
		await purchase(1)
		await pool.query("UPDATE sales_invoice_line SET description='=1+1' WHERE id=1")
		const result = await service.exportReconciliation({ period, applicability: "AR" }, "owner-a")
		expect(result).toMatchObject({ filename: "tax-reconciliation-2026-03-ar.csv", rowCount: 1 })
		expect(result.csv).toContain("'" + "=1+1,1,JE-1")
		expect(result.csv).toContain("Missing filing classification")
		expect(result.csv).not.toMatch(/JE-2|AP-JE-1/)
		expect((await service.exportReconciliation({ period }, "branch-a")).rowCount).toBe(0)
		expect(
			(
				await pool.query(
					"SELECT company_id,entity_name FROM audit_logs WHERE entity_name='tax_reconciliation_schedule'"
				)
			).rows
		).toEqual([
			{ company_id: "a", entity_name: "tax_reconciliation_schedule" },
			{ company_id: "a", entity_name: "tax_reconciliation_schedule" },
		])
	})
	it("projects a custom reconciliation layout inside the same company and source scope", async () => {
		await sale(1)
		await sale(2, "b")
		await purchase(1)
		const layout = { title: "March review", columns: ["invoiceNo", "outputVat"] } as const
		const result = await service.exportReconciliation(
			{ period, applicability: "AR", layout: { ...layout, columns: [...layout.columns] } },
			"owner-a"
		)
		expect(result.csv).toBe("March review,\r\nInvoice Number,Output VAT PHP\r\nS-1,0.00")
		expect(result.rowCount).toBe(1)
		expect(
			(
				await pool.query(
					"SELECT new_values FROM audit_logs WHERE entity_name='tax_reconciliation_schedule'"
				)
			).rows[0].new_values
		).toMatchObject({ period, applicability: "AR", layout })
	})
	it("excludes drafts, foreign posting proof and unconfirmed historical source facts", async () => {
		await sale(1, "a", { status: "draft" })
		await sale(2, "a", {
			recordOrigin: "historical",
			historicalFactsConfirmed: true,
			historicalReceivableConfirmed: false,
			evidenceType: "original_invoice",
		})
		await sale(3)
		await pool.query("UPDATE gl_journal_entries SET company_id='b' WHERE id=3")
		await purchase(1, "a", true, {
			historicalRecord: true,
			historicalFactsConfirmed: true,
			historicalPayableConfirmed: false,
		})
		expect(await read()).toEqual([])
	})
	it("accepts original historical invoices only after both confirmations", async () => {
		await sale(1, "a", {
			recordOrigin: "historical",
			historicalFactsConfirmed: true,
			historicalReceivableConfirmed: true,
			evidenceType: "original_invoice",
		})
		await sale(2, "a", {
			recordOrigin: "historical",
			historicalFactsConfirmed: true,
			historicalReceivableConfirmed: true,
			evidenceType: "client_ledger_extract",
		})
		expect((await read()).map(l => l.invoiceId)).toEqual([1])
	})
	it("uses Manila month boundaries independently of database timezone", async () => {
		await sale(1, "a", { transactionDate: start })
		await sale(2, "a", { transactionDate: end })
		await pool.query("SET TIME ZONE 'America/New_York'")
		try {
			const lines = await read()
			expect(lines).toHaveLength(1)
			expect(lines[0]?.documentDate).toBe("2026-03-01")
		} finally {
			await pool.query("SET TIME ZONE 'UTC'")
		}
	})
	it("preserves captured VAT-inclusive bases and legacy recorded output VAT", async () => {
		await sale(1, "a", { sellerVatRegistrationType: null, netAmount: "112" })
		await pool.query(
			"UPDATE sales_invoice_line SET net_amount=112,output_vat_amount=12,vat_inclusive=true WHERE id=1"
		)
		expect((await read())[0]).toMatchObject({
			lineTotal: "100.00",
			outputVat: "12.00",
			validationMessage: null,
		})
	})
	it("preserves input VAT from the posted journal after company registration changes", async () => {
		await purchase(1)
		await purchase(2, "a", false)
		await pool.query("UPDATE companies SET business_tax_regime='non_vat' WHERE id='a'")
		expect((await read()).map(l => l.inputVat)).toEqual(["12.00", "0.00"])
	})
	it("flags partial/contradictory VAT and adjustments instead of filing original gross amounts", async () => {
		await purchase(1)
		await pool.query("UPDATE gl_journal_entry_lines SET debit_amount=6")
		await sale(1, "a", { sellerVatRegistrationType: "non_vat" })
		await pool.query("UPDATE sales_invoice_line SET output_vat_amount=12 WHERE id=1")
		await sale(2)
		await pool.query(
			"INSERT INTO sales_returns(sales_invoice_id,return_no,reversal_journal_entry_id) VALUES(2,'RET-2',2)"
		)
		const lines = await read()
		expect(lines.every(l => Boolean(l.validationMessage))).toBe(true)
	})
	it("classification modifies only canonical filing metadata and appends an owned audit", async () => {
		await sale(1)
		const original = (
			await pool.query(
				"SELECT to_jsonb(t)-ARRAY['filing_tax_type_id','filing_account_code'] AS data FROM sales_invoice_line t"
			)
		).rows
		await service.assignSourceLine(
			{ source: "AR", lineId: 1, accountCode: "4010", taxTypeId: 1 },
			"owner-a"
		)
		expect(
			(
				await pool.query(
					"SELECT to_jsonb(t)-ARRAY['filing_tax_type_id','filing_account_code'] AS data FROM sales_invoice_line t"
				)
			).rows
		).toEqual(original)
		expect((await read())[0]).toMatchObject({ accountCode: "4010", taxTypeId: 1 })
		expect(
			(await pool.query("SELECT company_id,user_id,entity_name FROM audit_logs")).rows
		).toEqual([{ company_id: "a", user_id: "owner-a", entity_name: "sales_invoice_line" }])
	})
	it("rejects foreign line/account, wrong tax applicability, inactive types, denied pages and viewers", async () => {
		await sale(1)
		await sale(2, "b")
		for (const input of [
			{ source: "AR" as const, lineId: 2, accountCode: "4010", taxTypeId: 1 },
			{ source: "AR" as const, lineId: 1, accountCode: "9999", taxTypeId: 1 },
			{ source: "AR" as const, lineId: 1, accountCode: "4010", taxTypeId: 2 },
			{ source: "AR" as const, lineId: 1, accountCode: "4010", taxTypeId: 3 },
		])
			await expect(service.assignSourceLine(input, "owner-a")).rejects.toThrow()
		await expect(
			service.assignSourceLine(
				{ source: "AR", lineId: 1, accountCode: "4010", taxTypeId: 1 },
				"viewer"
			)
		).rejects.toThrow(ForbiddenException)
		await expect(service.listSourceLines({ period }, "denied")).rejects.toThrow(ForbiddenException)
		expect((await pool.query("SELECT count(*)::int AS n FROM audit_logs")).rows[0].n).toBe(0)
	})
	it("does not classify another branch and restricts company filing to company-wide access", async () => {
		await sale(1, "a", { branchId: 2 })
		await pool.query("UPDATE gl_journal_entries SET branch_id=2 WHERE id=1")
		expect((await service.listSourceLines({ period }, "branch-a")).lines).toEqual([])
		await expect(
			service.assignSourceLine(
				{ source: "AR", lineId: 1, accountCode: "4010", taxTypeId: 1 },
				"branch-a"
			)
		).rejects.toThrow(NotFoundException)
		await expect(
			service.createTaxComputation({ period, taxTypeId: 1 }, "branch-a")
		).rejects.toThrow(ForbiddenException)
	})
	it("blocks unclassified source lines without persisting a zero tax draft", async () => {
		await sale(1)
		await expect(service.createTaxComputation({ period, taxTypeId: 1 }, "owner-a")).rejects.toThrow(
			BadRequestException
		)
		expect(
			(await pool.query("SELECT count(*)::int AS n FROM tax_computation_records")).rows[0].n
		).toBe(0)
	})
	it("computes once from classified canonical lines and keeps companies separate", async () => {
		await sale(1)
		await sale(2, "b")
		await service.assignSourceLine(
			{ source: "AR", lineId: 1, accountCode: "4010", taxTypeId: 1 },
			"owner-a"
		)
		const result = await service.createTaxComputation({ period, taxTypeId: 1 }, "owner-a")
		expect(result).toMatchObject({
			matchedLineCount: 1,
			record: {
				companyId: "a",
				taxableAmount: "100.00",
				computedTax: "3.00",
				outputVat: "0.00",
				inputVat: "0.00",
			},
		})
		expect(await service.listTaxComputations({}, "owner-b")).toEqual([])
		await expect(
			service.setTaxComputationStatus({ id: result.record.id, status: "For Review" }, "owner-b")
		).rejects.toThrow(NotFoundException)
	})
	it("requires VAT rate/base to reconcile to recorded recovery", async () => {
		await purchase(1, "a", false)
		await service.assignSourceLine(
			{ source: "AP", lineId: 1, accountCode: "5020", taxTypeId: 2 },
			"owner-a"
		)
		await expect(service.createTaxComputation({ period, taxTypeId: 2 }, "owner-a")).rejects.toThrow(
			/reconcile/
		)
		expect(
			(await pool.query("SELECT count(*)::int AS n FROM tax_computation_records")).rows[0].n
		).toBe(0)
	})
	it("refuses a treasury link without company ownership proof", async () => {
		await sale(1)
		await service.assignSourceLine(
			{ source: "AR", lineId: 1, accountCode: "4010", taxTypeId: 1 },
			"owner-a"
		)
		const { record } = await service.createTaxComputation({ period, taxTypeId: 1 }, "owner-a")
		await pool.query("UPDATE tax_computation_records SET status='Filed' WHERE id=$1", [record.id])
		await expect(
			service.setTaxComputationStatus(
				{ id: record.id, status: "Paid", paymentReference: "REAL-REF", treasuryTransactionId: 999 },
				"owner-a"
			)
		).rejects.toThrow(BadRequestException)
		expect(
			(await pool.query("SELECT status FROM tax_computation_records WHERE id=$1", [record.id]))
				.rows[0].status
		).toBe("Filed")
	})
	it("retains recorded purchase VAT rather than changing it with the company profile", async () => {
		await purchase(1)
		await pool.query("UPDATE companies SET business_tax_regime='non_vat' WHERE id='a'")
		await service.assignSourceLine(
			{ source: "AP", lineId: 1, accountCode: "5020", taxTypeId: 2 },
			"owner-a"
		)
		const result = await service.createTaxComputation({ period, taxTypeId: 2 }, "owner-a")
		expect(result.record).toMatchObject({
			companyId: "a",
			taxableAmount: "100.00",
			computedTax: "12.00",
			inputVat: "12.00",
			outputVat: "0.00",
		})
	})
	it("concurrent computations cannot create duplicate company/period drafts", async () => {
		await sale(1)
		await service.assignSourceLine(
			{ source: "AR", lineId: 1, accountCode: "4010", taxTypeId: 1 },
			"owner-a"
		)
		const outcomes = await Promise.allSettled([
			service.createTaxComputation({ period, taxTypeId: 1 }, "owner-a"),
			service.createTaxComputation({ period, taxTypeId: 1 }, "owner-a"),
		])
		expect(outcomes.some(r => r.status === "fulfilled")).toBe(true)
		expect(
			(await pool.query("SELECT company_id,period,computed_tax FROM tax_computation_records")).rows
		).toEqual([{ company_id: "a", period, computed_tax: "3.00" }])
	})
	it("does not claim ownership of unassigned historical filing records", async () => {
		await pool.query(
			"INSERT INTO tax_computation_records(id,tax_type_id,company_id,period,status) VALUES(20,1,NULL,'2026-03','Filed')"
		)
		expect(await service.listTaxComputations({}, "owner-a")).toEqual([])
		await expect(
			service.setTaxComputationStatus({ id: 20, status: "Archived" }, "owner-a")
		).rejects.toThrow(NotFoundException)
		expect(
			(await pool.query("SELECT company_id,status FROM tax_computation_records WHERE id=20"))
				.rows[0]
		).toEqual({ company_id: null, status: "Filed" })
	})
	it("does not turn a selected tax classification into zero tax when its template has different accounts", async () => {
		await sale(1)
		await service.assignSourceLine(
			{ source: "AR", lineId: 1, accountCode: "4010", taxTypeId: 1 },
			"owner-a"
		)
		await pool.query(
			"UPDATE tax_schedule_templates SET applicable_account_codes=ARRAY['4020'] WHERE id=1"
		)
		await expect(service.createTaxComputation({ period, taxTypeId: 1 }, "owner-a")).rejects.toThrow(
			BadRequestException
		)
		expect(
			(await pool.query("SELECT count(*)::int AS n FROM tax_computation_records")).rows[0].n
		).toBe(0)
	})
})
