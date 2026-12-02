import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { drizzle } from "drizzle-orm/node-postgres"
import { getTableConfig } from "drizzle-orm/pg-core"
import { Pool } from "pg"

import {
	adjustmentDocuments,
	auditLogs,
	branches,
	companies,
	customers,
	glJournalEntries,
	looseleafSourceDocuments,
	posTerminals,
	salesInvoiceLines,
	transactionDocuments,
} from "@repo/db/schema"

import {
	createPostedAdjustmentDocument,
	type PostedAdjustmentDocumentInput,
} from "./adjustment-document.factory"

function input(): PostedAdjustmentDocumentInput {
	return {
		companyId: "company-a",
		branchId: 1,
		terminalId: 1,
		sourceModule: "refund-transactions",
		sourceRecordId: 6,
		documentType: "refund",
		originalInvoice: {
			id: 5,
			companyId: "company-a",
			branchId: 1,
			terminalId: 1,
			customerId: 1,
			invoiceNo: "000005",
			receiptNo: "000005",
			transactionNo: "TXN-5",
			transactionDate: new Date("2026-01-01T00:00:00Z"),
			grossAmount: "100.00",
			discountAmount: "0.00",
			outputVatAmount: "0.00",
			netAmount: "100.00",
		} as PostedAdjustmentDocumentInput["originalInvoice"],
		journalEntryId: 10,
		issuedById: "actor",
		approvedById: "actor",
		reason: "Source-backed adjustment",
		adjustmentAmount: "20.00",
		outputVatAmount: "0.00",
		resultingBalance: "80.00",
	}
}

describe("adjustment evidence workspace identity", () => {
	it.each(["companyId", "branchId", "terminalId"] as const)(
		"rejects mismatched %s before any database work",
		async key => {
			const draft = input()
			Object.assign(draft.originalInvoice, { [key]: key === "companyId" ? "company-b" : 2 })
			const tx = { select: jest.fn(), insert: jest.fn(), update: jest.fn() }
			await expect(createPostedAdjustmentDocument(tx, draft)).rejects.toThrow("workspace")
			expect(tx.select).not.toHaveBeenCalled()
			expect(tx.insert).not.toHaveBeenCalled()
			expect(tx.update).not.toHaveBeenCalled()
		}
	)
})

// A disposable Unix-socket cluster only; the application database is never used.
const postgresBin = process.env.ADJUSTMENT_DOCUMENT_TEST_POSTGRES_BIN
const integration = postgresBin ? describe : describe.skip
integration("adjustment evidence with PostgreSQL tenant predicates", () => {
	let directory: string
	let pool: Pool
	let db: ReturnType<typeof drizzle>
	let started = false
	function run(command: string, args: string[]) {
		const result = spawnSync(join(postgresBin!, command), args, { encoding: "utf8" })
		if (result.status !== 0) throw new Error(result.stderr || result.stdout)
	}
	beforeAll(async () => {
		directory = mkdtempSync(join(tmpdir(), "adjustment-evidence-"))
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
		for (const table of [
			adjustmentDocuments,
			auditLogs,
			branches,
			companies,
			customers,
			glJournalEntries,
			looseleafSourceDocuments,
			posTerminals,
			salesInvoiceLines,
			transactionDocuments,
		]) {
			const config = getTableConfig(table)
			// Use production column types, without external FKs or required unrelated fixture fields.
			const columns = config.columns.map(
				column => `"${column.name}" ${column.enumValues?.length ? "text" : column.getSQLType()}`
			)
			await pool.query(`CREATE TABLE "${config.name}" (${columns.join(",")})`)
		}
	}, 30000)
	beforeEach(async () => {
		await pool.query(`
			TRUNCATE adjustment_documents, audit_logs, branches, companies, customers, gl_journal_entries, looseleaf_source_documents, pos_terminals, sales_invoice_line, transaction_documents RESTART IDENTITY;
			INSERT INTO companies(id,legal_name,trade_name,tin,branch_code,business_address,invoice_number_digits) VALUES ('company-a','Local seller','Local seller','123456789','00000','Local head office',6),('company-b','Foreign seller','Foreign seller','987654321','00000','Secret head office',6);
			INSERT INTO customers(id,company_id,name,tin,address) VALUES (1,'company-a','Local customer','local','Local address'),(2,'company-b','Foreign customer','secret','Secret address');
			INSERT INTO branches(id,company_id,code,name,address) VALUES (1,'company-a','00001','Local branch','Local address'),(2,'company-b','00002','Foreign branch','Secret address'),(3,'company-a','00003','Other branch','Other address');
			INSERT INTO pos_terminals(id,branch_id,terminal_code,machine_identification_no) VALUES (1,1,'A','A'),(2,2,'B','B');
			INSERT INTO gl_journal_entries(id,company_id,branch_id,reference_no,source_reference) VALUES (10,'company-a',1,'JE-10','Owned journal'),(20,'company-b',2,'SECRET-JE','Foreign journal'),(30,'company-a',3,'OTHER-JE','Other branch journal');
			INSERT INTO sales_invoice_line(id,sales_invoice_id,line_no,description,quantity,unit_price,gross_amount,discount_amount,output_vat_amount,net_amount) VALUES (1,5,1,'Local service',1,100,100,0,0,100);
			INSERT INTO looseleaf_source_documents(id,company_id,branch_id,source_module,source_record_id,description) VALUES (1,'company-a',1,'refund-transactions','6','Owned source'),(2,'company-b',2,'refund-transactions','6','Foreign source'),(3,'company-a',3,'refund-transactions','6','Other branch source');
		`)
	})
	afterAll(async () => {
		await pool?.end()
		if (started) run("pg_ctl", ["-D", join(directory, "data"), "-w", "stop"])
		if (directory) rmSync(directory, { recursive: true, force: true })
	}, 30000)
	it("updates only owned journal and book rows with the same source identity", async () => {
		const result = await db.transaction(tx => createPostedAdjustmentDocument(tx, input()))
		const { rows: documents } = await pool.query("SELECT * FROM adjustment_documents")
		expect(documents).toHaveLength(1)
		expect(documents[0].original_snapshot.customer.name).toBe("Local customer")
		expect(JSON.stringify(documents)).not.toContain("Secret")
		const { rows: books } = await pool.query(
			"SELECT description FROM looseleaf_source_documents ORDER BY id"
		)
		expect(books.map(row => row.description)).toEqual([
			`Owned source · ${result.documentNo} adjusts 000005`,
			"Foreign source",
			"Other branch source",
		])
		const { rows: journals } = await pool.query(
			"SELECT source_reference FROM gl_journal_entries ORDER BY id"
		)
		expect(journals[0].source_reference).toContain(result.documentNo)
		expect(journals.slice(1).map(row => row.source_reference)).toEqual([
			"Foreign journal",
			"Other branch journal",
		])
	})
	it.each(["customer", "branch", "terminal", "journal", "journal-branch"])(
		"rejects an unavailable %s before creating evidence or updating source records",
		async kind => {
			const draft = input()
			if (kind === "customer") draft.originalInvoice.customerId = 2
			if (kind === "branch") draft.branchId = draft.originalInvoice.branchId = 2
			if (kind === "terminal") draft.terminalId = draft.originalInvoice.terminalId = 2
			if (kind === "journal") draft.journalEntryId = 20
			if (kind === "journal-branch") draft.journalEntryId = 30
			await expect(db.transaction(tx => createPostedAdjustmentDocument(tx, draft))).rejects.toThrow(
				"workspace record"
			)
			expect((await pool.query("SELECT * FROM adjustment_documents")).rows).toHaveLength(0)
			expect((await pool.query("SELECT * FROM audit_logs")).rows).toHaveLength(0)
			expect(
				(
					await pool.query("SELECT description FROM looseleaf_source_documents ORDER BY id")
				).rows.map(row => row.description)
			).toEqual(["Owned source", "Foreign source", "Other branch source"])
		}
	)
})
