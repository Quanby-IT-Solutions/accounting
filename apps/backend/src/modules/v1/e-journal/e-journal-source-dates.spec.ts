import { spawnSync } from "node:child_process"
import { mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { drizzle } from "drizzle-orm/node-postgres"
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core"
import { Pool } from "pg"

import { createDBClient } from "@repo/db/client"
import {
	adjustmentDocuments,
	apPurchaseOrders,
	apSupplierInvoices,
	apVouchers,
	auditLogs,
	branches,
	chartOfAccounts,
	companies,
	eJournalExportManifests,
	financeChartAccounts,
	glJournalEntries,
	glJournalEntryLines,
	looseleafSourceDocuments,
	salesDiscounts,
	salesInvoices,
	salesPayments,
	users,
} from "@repo/db/schema"

import { LooseleafBooksService } from "../looseleaf-books/looseleaf-books.service"
import { EJournalService } from "./e-journal.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/contracts", () => ({
	...jest.requireActual(
		"../../../../../../packages/contracts/src/modules/v1/looseleaf-books/looseleaf-books.projection"
	),
	toAppRole: (role: string) => role,
}))
const postgresBin = process.env.EJOURNAL_DATES_TEST_POSTGRES_BIN
const integration = postgresBin ? describe : describe.skip
const tables = [
	users,
	companies,
	branches,
	apPurchaseOrders,
	apSupplierInvoices,
	apVouchers,
	chartOfAccounts,
	financeChartAccounts,
	auditLogs,
	eJournalExportManifests,
	salesInvoices,
	salesPayments,
	looseleafSourceDocuments,
	adjustmentDocuments,
	salesDiscounts,
	glJournalEntries,
	glJournalEntryLines,
]
const quote = (name: string) => `"${name.replaceAll('"', '""')}"`

// Disposable Unix-socket cluster only. Does not inspect application configuration.
integration("e-journal historical source dates with real PostgreSQL", () => {
	let directory: string,
		pool: Pool,
		db: ReturnType<typeof drizzle>,
		service: EJournalService,
		started = false
	const run = (command: string, args: string[]) => {
		const result = spawnSync(join(postgresBin!, command), args, { encoding: "utf8" })
		if (result.status !== 0) throw new Error(result.stderr || result.stdout)
	}
	beforeAll(async () => {
		directory = mkdtempSync(join(realpathSync(tmpdir()), "e-journal-dates-"))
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
		db = drizzle({ client: pool })
		jest.mocked(createDBClient).mockReturnValue(db as never)
		for (const table of tables) {
			const config = getTableConfig(table as PgTable)
			await pool.query(
				`CREATE TABLE ${quote(config.name)} (${config.columns.map(c => `${quote(c.name)} ${c.enumValues ? "text" : c.getSQLType()}${c.primary ? " PRIMARY KEY" : ""}`).join(",")})`
			)
		}
		await pool.query(
			"ALTER TABLE e_journal_export_manifests ALTER COLUMN generated_at SET DEFAULT now()"
		)
		// The shared book query resolves these sales identities in CASE branches;
		// this purchase-only fixture needs only their identity columns.
		await pool.query(
			"CREATE TABLE void_transactions(id integer PRIMARY KEY,sales_invoice_id integer); CREATE TABLE sales_returns(id integer PRIMARY KEY,sales_invoice_id integer); CREATE TABLE refund_transactions(id integer PRIMARY KEY,sales_invoice_id integer)"
		)
		service = new EJournalService()
	}, 30000)
	afterAll(async () => {
		await pool?.end()
		if (started) run("pg_ctl", ["-D", join(directory, "data"), "-m", "immediate", "-w", "stop"])
		if (directory) rmSync(directory, { recursive: true, force: true })
	}, 30000)
	beforeEach(async () => {
		await pool.query(
			`TRUNCATE ${tables.map(t => quote(getTableConfig(t).name)).join(",")} RESTART IDENTITY`
		)
		await db.insert(users).values({
			id: "actor",
			companyId: "company-a",
			branchId: 1,
			role: "accountant",
			name: "Synthetic actor",
		} as never)
		await db
			.insert(companies)
			.values({ id: "company-a", legalName: "Synthetic company", tin: "Test-TIN" } as never)
		await db.insert(branches).values([
			{ id: 1, companyId: "company-a", name: "A1" },
			{ id: 2, companyId: "company-a", name: "A2" },
		] as never)
		await db.insert(salesInvoices).values([
			{
				id: 1,
				companyId: "company-a",
				branchId: 1,
				terminalId: 1,
				invoiceNo: "JAN-ORIGINAL",
				receiptNo: "HIST-JAN",
				transactionNo: "TX-JAN",
				transactionDate: new Date("2024-12-31T16:00:00Z"),
				status: "posted",
				recordOrigin: "historical",
			},
			{
				id: 2,
				companyId: "company-b",
				branchId: 3,
				terminalId: 3,
				invoiceNo: "FOREIGN",
				receiptNo: "B",
				transactionNo: "TX-B",
				transactionDate: new Date("2024-12-31T16:00:00Z"),
				status: "posted",
			},
			{
				id: 3,
				companyId: "company-a",
				branchId: 2,
				terminalId: 2,
				invoiceNo: "OTHER-BRANCH",
				receiptNo: "A2",
				transactionNo: "TX-A2",
				transactionDate: new Date("2024-12-31T16:00:00Z"),
				status: "posted",
			},
			{
				id: 4,
				companyId: "company-a",
				branchId: 1,
				terminalId: 2,
				invoiceNo: "OTHER-TERMINAL",
				receiptNo: "A3",
				transactionNo: "TX-A3",
				transactionDate: new Date("2024-12-31T16:00:00Z"),
				status: "posted",
			},
		] as never)
		await db.insert(salesPayments).values(
			[
				{
					id: 1,
					salesInvoiceId: 1,
					referenceNo: "JUNE-START",
					receivedAt: new Date("2025-05-31T16:00:00Z"),
				},
				{
					id: 2,
					salesInvoiceId: 1,
					referenceNo: "BEFORE-JUNE",
					receivedAt: new Date("2025-05-31T15:59:59.999Z"),
				},
				{
					id: 3,
					salesInvoiceId: 1,
					referenceNo: "AFTER-JUNE",
					receivedAt: new Date("2025-06-30T16:00:00Z"),
				},
				{
					id: 4,
					salesInvoiceId: 1,
					referenceNo: "JUNE-END",
					receivedAt: new Date("2025-06-30T15:59:59.999Z"),
				},
				{
					id: 5,
					salesInvoiceId: 2,
					referenceNo: "FOREIGN",
					receivedAt: new Date("2025-05-31T16:00:00Z"),
				},
				{
					id: 6,
					salesInvoiceId: 3,
					referenceNo: "OTHER-BRANCH",
					receivedAt: new Date("2025-05-31T16:00:00Z"),
				},
				{
					id: 7,
					salesInvoiceId: 4,
					referenceNo: "OTHER-TERMINAL",
					receivedAt: new Date("2025-05-31T16:00:00Z"),
				},
			].map(row => ({
				...row,
				amount: "100.00",
				paymentMethod: "bank_transfer",
				status: "posted",
			})) as never
		)
		await db.insert(looseleafSourceDocuments).values({
			id: 1,
			companyId: "company-a",
			branchId: 1,
			documentDate: new Date("2025-05-31T16:00:00Z"),
			journalKind: "cash_receipts",
			invoiceNo: "JAN-ORIGINAL",
			referenceNo: "BOOK-JUNE",
			canonicalJournalEntryId: 1,
			grossAmount: "100.00",
			taxTreatment: "tax_exempt",
			postingStatus: "posted",
			description: "Actual June collection",
		} as never)
		await db.insert(glJournalEntries).values({
			id: 1,
			companyId: "company-a",
			branchId: 1,
			terminalId: 1,
			entryDate: new Date("2025-05-31T16:00:00Z"),
			status: "Posted",
			referenceNo: "JE-JUNE",
			description: "Actual June collection",
		} as never)
		await db.insert(glJournalEntryLines).values([
			{ id: 1, entryId: 1, lineNo: 1, debitAmount: "100.00", creditAmount: "0.00" },
			{ id: 2, entryId: 1, lineNo: 2, debitAmount: "0.00", creditAmount: "100.00" },
		] as never)
		await db.insert(glJournalEntries).values(
			[
				{
					id: 2,
					companyId: "company-a",
					branchId: 1,
					terminalId: 2,
					status: "Posted",
					referenceNo: "JE-OTHER-TERMINAL",
				},
				{
					id: 3,
					companyId: "company-b",
					branchId: 1,
					terminalId: 1,
					status: "Posted",
					referenceNo: "JE-FOREIGN",
				},
				{
					id: 4,
					companyId: "company-a",
					branchId: 2,
					terminalId: 1,
					status: "Posted",
					referenceNo: "JE-OTHER-BRANCH",
				},
				{
					id: 5,
					companyId: "company-a",
					branchId: 1,
					terminalId: null,
					status: "Posted",
					referenceNo: "JE-UNASSIGNED",
				},
				{
					id: 6,
					companyId: "company-a",
					branchId: 1,
					terminalId: 1,
					status: "Draft",
					referenceNo: "JE-DRAFT",
				},
			].map(entry => ({
				...entry,
				entryDate: new Date("2025-05-31T16:00:00Z"),
				description: entry.referenceNo,
			})) as never
		)
		await db.insert(glJournalEntryLines).values(
			[2, 5].flatMap(entryId => [
				{ id: entryId * 2 + 1, entryId, lineNo: 1, debitAmount: "100.00", creditAmount: "0.00" },
				{ id: entryId * 2 + 2, entryId, lineNo: 2, debitAmount: "0.00", creditAmount: "100.00" },
			]) as never
		)
		await db.insert(looseleafSourceDocuments).values(
			[
				{ id: 2, canonicalJournalEntryId: 2, referenceNo: "BOOK-OTHER-TERMINAL" },
				{ id: 3, canonicalJournalEntryId: null, referenceNo: "BOOK-NO-JOURNAL" },
				{ id: 4, canonicalJournalEntryId: 3, referenceNo: "BOOK-FOREIGN-JOURNAL" },
				{ id: 5, canonicalJournalEntryId: 4, referenceNo: "BOOK-OTHER-BRANCH" },
				{ id: 6, canonicalJournalEntryId: 5, referenceNo: "BOOK-UNASSIGNED-TERMINAL" },
				{ id: 7, canonicalJournalEntryId: 6, referenceNo: "BOOK-DRAFT-JOURNAL" },
			].map(book => ({
				...book,
				companyId: "company-a",
				branchId: 1,
				documentDate: new Date("2025-05-31T16:00:00Z"),
				journalKind: "cash_receipts",
				postingStatus: "posted",
				grossAmount: "100.00",
				taxTreatment: "tax_exempt",
				description: book.referenceNo,
			})) as never
		)
	})
	it("projects scoped linked PO references into Purchases Book reads and fixed-layout TXT export without changing amounts or sources", async () => {
		const date = new Date("2024-12-31T16:00:00Z")
		await db.insert(apPurchaseOrders).values([
			{
				id: 12,
				companyId: "company-a",
				branchId: 1,
				poNo: "PO-2025-12",
				referenceNo: 'Supplier | 訂單\r\n"83"',
				poDate: date,
				status: "draft",
				grossAmount: "1000.00",
				taxAmount: "120.00",
				totalAmount: "1120.00",
				amountPaid: "0.00",
				balanceDue: "1120.00",
				paymentStatus: "for_payment",
			},
			{
				id: 13,
				companyId: "company-b",
				branchId: 1,
				poNo: "FOREIGN-PO",
				referenceNo: "FOREIGN-REFERENCE",
			},
			{
				id: 14,
				companyId: "company-a",
				branchId: 2,
				poNo: "OTHER-BRANCH-PO",
				referenceNo: "OTHER-BRANCH-REFERENCE",
			},
		] as never)
		await db.insert(apSupplierInvoices).values(
			[12, 13, 14].map((purchaseOrderId, index) => ({
				id: 41 + index,
				companyId: "company-a",
				branchId: 1,
				purchaseOrderId,
				invoiceNo: `SUP-${41 + index}`,
				invoiceDate: date,
				approvalStatus: "approved",
				postingStatus: "posted",
				paymentStatus: "paid",
				amountPaid: "1120.00",
				balanceDue: "0.00",
				totalAmount: "1120.00",
				journalEntryId: 101,
			})) as never
		)
		await db.insert(financeChartAccounts).values([
			{ id: 50, accountCode: "5000" },
			{ id: 13, accountCode: "1310" },
			{ id: 21, accountCode: "2000" },
			{ id: 10, accountCode: "1010" },
		] as never)
		await db.insert(chartOfAccounts).values([
			{ id: 50, companyId: "company-a", accountCode: "5000", accountName: "Expense" },
			{ id: 13, companyId: "company-a", accountCode: "1310", accountName: "Input VAT" },
			{ id: 21, companyId: "company-a", accountCode: "2000", accountName: "AP Control" },
			{ id: 10, companyId: "company-a", accountCode: "1010", accountName: "Cash" },
		] as never)
		await db.insert(glJournalEntries).values([
			{
				id: 101,
				companyId: "company-a",
				branchId: 1,
				entryDate: date,
				status: "Posted",
				referenceNo: "JE-PURCHASE",
				description: "Purchase journal",
			},
			{
				id: 102,
				companyId: "company-a",
				branchId: 1,
				entryDate: date,
				status: "Posted",
				referenceNo: "JE-PAID",
				description: "Cash payment journal",
			},
		] as never)
		await db.insert(glJournalEntryLines).values([
			{
				id: 501,
				entryId: 101,
				lineNo: 1,
				accountId: 50,
				debitAmount: "1000.00",
				creditAmount: "0.00",
			},
			{
				id: 502,
				entryId: 101,
				lineNo: 2,
				accountId: 13,
				debitAmount: "120.00",
				creditAmount: "0.00",
			},
			{
				id: 503,
				entryId: 101,
				lineNo: 3,
				accountId: 21,
				debitAmount: "0.00",
				creditAmount: "1120.00",
			},
			{
				id: 504,
				entryId: 102,
				lineNo: 1,
				accountId: 21,
				debitAmount: "1120.00",
				creditAmount: "0.00",
			},
			{
				id: 505,
				entryId: 102,
				lineNo: 2,
				accountId: 10,
				debitAmount: "0.00",
				creditAmount: "1120.00",
			},
		] as never)
		await db.insert(apVouchers).values({
			id: 41,
			companyId: "company-a",
			branchId: 1,
			supplierInvoiceId: 41,
			purchaseOrderId: null,
			voucherNo: "DV-41",
			status: "paid",
			amount: "1120.00",
			paymentJournalEntryId: 102,
		} as never)
		await db.insert(looseleafSourceDocuments).values(
			[
				{ id: 100, sourceRecordId: "41", invoiceNo: "SUP-41", referenceNo: "AP-41" },
				{ id: 101, sourceRecordId: "42", invoiceNo: "SUP-42", referenceNo: "AP-42" },
				{ id: 102, sourceRecordId: "43", invoiceNo: "SUP-43", referenceNo: "AP-43" },
				{
					id: 103,
					sourceRecordId: "broken-reversal-source",
					invoiceNo: "SUP-41",
					referenceNo: "AP-41-REV",
					sourceModule: "accounts-payable-reversal",
					reversalOfId: 100,
					grossAmount: "-1120.00",
				},
				{
					id: 104,
					sourceRecordId: null,
					invoiceNo: "MANUAL",
					referenceNo: "MANUAL-PO-2025-12",
					sourceModule: null,
				},
				{ id: 105, sourceRecordId: "999", invoiceNo: "UNRESOLVED", referenceNo: "AP-999" },
				{
					id: 106,
					sourceRecordId: "41",
					invoiceNo: "SUP-41",
					referenceNo: "AP-41-DV",
					journalKind: "cash_disbursements",
					canonicalJournalEntryId: 102,
				},
			].map(book => ({
				companyId: "company-a",
				branchId: 1,
				documentType: "purchase",
				journalKind: "purchases_book",
				documentDate: date,
				partyName: "Synthetic supplier",
				description: "Purchase recorded",
				taxTreatment: "vatable",
				grossAmount: "1120.00",
				vatRate: "0.120000",
				postingStatus: "posted",
				sourceModule: "accounts-payable",
				canonicalJournalEntryId: 101,
				createdAt: date,
				updatedAt: date,
				...book,
			})) as never
		)
		const looseleaf = new LooseleafBooksService()
		const input = { periodStart: "2025-01-01", periodEnd: "2025-01-01", branchId: 1 }
		const linked = await looseleaf.get(100, "actor")
		expect(linked).toMatchObject({
			purchaseOrderId: 12,
			purchaseOrderNo: "PO-2025-12",
			purchaseOrderReferenceNo: 'Supplier | 訂單\r\n"83"',
			referenceNo: "AP-41",
			grossAmount: "1120.00",
			vatAmount: "120.00",
		})
		expect(await looseleaf.get(103, "actor")).toMatchObject({
			purchaseOrderId: 12,
			purchaseOrderNo: "PO-2025-12",
			grossAmount: "-1120.00",
			vatAmount: "-120.00",
		})
		for (const id of [101, 102, 104, 105, 106])
			expect(await looseleaf.get(id, "actor")).toMatchObject({
				purchaseOrderId: null,
				purchaseOrderNo: null,
				purchaseOrderReferenceNo: null,
			})
		expect(
			(
				await looseleaf.list({ journalKind: "purchases_book", search: "訂單" }, "actor")
			).records.map(row => row.id)
		).toEqual([100, 103])
		expect(
			(await looseleaf.list({ journalKind: "purchases_book", search: "FOREIGN-PO" }, "actor"))
				.records
		).toEqual([])
		const output = await (service as any).assemble(input, "actor")
		expect(output.issues).toEqual([])
		const books = output.rows.filter((row: any) => row.recordType === "BOOK_PURCHASES_BOOK")
		expect(books).toHaveLength(6)
		expect(books.filter((row: any) => row.description.includes("PO No.: PO-2025-12"))).toHaveLength(
			2
		)
		expect(books.find((row: any) => row.journalReference === "AP-41")).toMatchObject({
			sourceDocumentNo: "SUP-41",
			taxableAmount: "1120.00",
			vatAmount: "120.00",
		})
		expect(output.content).not.toMatch(
			/FOREIGN-PO|FOREIGN-REFERENCE|OTHER-BRANCH-PO|OTHER-BRANCH-REFERENCE/
		)
		for (const line of output.content
			.split("\r\n")
			.filter((line: string) => line.startsWith("BOOK_")))
			expect(line.split("|")).toHaveLength(13)
		expect(output.content).toContain('PO Reference: Supplier 訂單 "83"')
		const preview = await service.preview(input, "actor")
		const exported = await service.export(input, "actor")
		expect(preview.layoutVersion).toBe("EJOURNAL-TXT-1.0-DRAFT")
		expect(exported.manifest.checksum).toBe(preview.checksum)
		expect(exported.content).toBe(output.content)
		expect(exported.manifest.sourceCount).toBe(output.rows.length)
	})
	it("includes receipts by their received date even when their original invoice belongs to a prior period", async () => {
		const output = await (service as any).assemble(
			{ periodStart: "2025-06-01", periodEnd: "2025-06-30", branchId: 1, terminalId: 1 },
			"actor"
		)
		expect(output.issues).toEqual([])
		const payments = output.rows.filter((row: any) => row.recordType === "PAYMENT")
		expect(payments.map((row: any) => row.sourceDocumentNo)).toEqual(["JUNE-START", "JUNE-END"])
		expect(payments.map((row: any) => row.originalDocumentNo)).toEqual([
			"JAN-ORIGINAL",
			"JAN-ORIGINAL",
		])
		expect(payments[0].transactionAt).toBe("2025-06-01T00:00:00.000+08:00")
		expect(payments[1].transactionAt).toBe("2025-06-30T23:59:59.999+08:00")
		expect(output.content).toContain("2025-06-01T00:00:00.000+08:00")
		expect(output.content).not.toContain("2025-05-31T16:00:00.000Z")
		expect(output.content).not.toMatch(/BEFORE-JUNE|AFTER-JUNE|FOREIGN|OTHER-BRANCH|OTHER-TERMINAL/)
	})
	it("keeps book and balanced GL source timestamps on the same Philippine business date", async () => {
		const output = await (service as any).assemble(
			{ periodStart: "2025-06-01", periodEnd: "2025-06-01", branchId: 1, terminalId: 1 },
			"actor"
		)
		const rows = output.rows.filter(
			(row: any) => row.recordType === "BOOK_CASH_RECEIPTS" || row.recordType === "GL_LINE"
		)
		expect(rows).toHaveLength(3)
		expect(rows.every((row: any) => row.transactionAt === "2025-06-01T00:00:00.000+08:00")).toBe(
			true
		)
		expect(output.journalLineCount).toBe(2)
	})
	it("restricts terminal book rows to matching canonical company, branch and terminal while retaining the unfiltered branch register", async () => {
		const terminal = await (service as any).assemble(
			{ periodStart: "2025-06-01", periodEnd: "2025-06-01", branchId: 1, terminalId: 1 },
			"actor"
		)
		expect(
			terminal.rows
				.filter((row: any) => row.recordType === "BOOK_CASH_RECEIPTS")
				.map((row: any) => row.journalReference)
		).toEqual(["BOOK-JUNE"])
		const branch = await (service as any).assemble(
			{ periodStart: "2025-06-01", periodEnd: "2025-06-01", branchId: 1 },
			"actor"
		)
		expect(branch.rows.filter((row: any) => row.recordType === "BOOK_CASH_RECEIPTS")).toHaveLength(
			7
		)
		expect(branch.issues).toEqual([])
	})
})
