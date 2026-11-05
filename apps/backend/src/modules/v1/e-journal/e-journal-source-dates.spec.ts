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
	branches,
	companies,
	glJournalEntries,
	glJournalEntryLines,
	looseleafSourceDocuments,
	salesDiscounts,
	salesInvoices,
	salesPayments,
	users,
} from "@repo/db/schema"

import { EJournalService } from "./e-journal.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/contracts", () => ({ toAppRole: (role: string) => role }))
const postgresBin = process.env.EJOURNAL_DATES_TEST_POSTGRES_BIN
const integration = postgresBin ? describe : describe.skip
const tables = [
	users,
	companies,
	branches,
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
