import { ConflictException, NotFoundException } from "@nestjs/common"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { eq } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core"
import { Pool } from "pg"

import { SalesInvoiceSchema } from "@repo/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema"
import { createDBClient } from "@repo/db/client"
import { adaptInvoiceTableSql } from "@repo/db/invoice-schema"
import {
	apSupplierInvoices,
	branches,
	customers,
	documentSeries,
	journalBatches,
	looseleafSourceDocuments,
	posTerminals,
	salesInvoiceLines,
	salesInvoices,
	salesPayments,
	users,
} from "@repo/db/schema"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/security/page-access", () => ({ assertActionPageAccess: jest.fn() }))
jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))

// Only an explicit, private Unix-socket test cluster. Never application credentials.
const postgresBin = process.env.HISTORICAL_INVOICE_TEST_POSTGRES_BIN
const integration = postgresBin ? describe : describe.skip
const quote = (value: string) => `"${value.replaceAll('"', '""')}"`
const tables = [
	salesInvoices,
	salesInvoiceLines,
	salesPayments,
	users,
	customers,
	branches,
	posTerminals,
	documentSeries,
	apSupplierInvoices,
	journalBatches,
	looseleafSourceDocuments,
]
const addedSales = new Set([
	"record_origin",
	"source_reference",
	"source_customer_name",
	"source_customer_tin",
	"source_customer_address",
	"evidence_type",
	"historical_facts_confirmed",
	"historical_receivable_confirmed",
	"document_number_key",
])

integration("historical invoice capture with real PostgreSQL migration and ownership", () => {
	let directory: string,
		pool: Pool,
		started = false
	let db: ReturnType<typeof drizzle>, service: SalesInvoiceOfficialReceiptService
	let recovery: {
		before: unknown
		after: unknown
		inspection: { status: string; applied: boolean; missing: string[] }
		applied: { status: string; applied: boolean }
		retried: { status: string; applied: boolean }
		legacyList: unknown[]
		emptyList: unknown[]
		failureCode: string | undefined
	}
	const archive = { captureInvoice: jest.fn() },
		canonical = { postWithinTransaction: jest.fn() },
		payments = { createWithinTransaction: jest.fn() }
	const run = (command: string, args: string[]) => {
		const result = spawnSync(join(postgresBin!, command), args, { encoding: "utf8" })
		if (result.status !== 0) throw new Error(result.stderr || result.stdout)
	}
	const capture = (overrides: Record<string, unknown> = {}) => ({
		companyId: "company-a",
		recordOrigin: "historical" as const,
		sourceCustomerName: "Verified Client Legal Name",
		originalInvoiceNo: "0002359",
		transactionDate: "2025-01-02",
		documentType: "service_invoice" as const,
		salesType: "cash" as const,
		sourceReference: "AGTS/January.xlsx · JANUARY ACTUAL EXPENSES · B137:L137",
		evidenceType: "client_ledger_extract" as const,
		historicalSellerVatRegistrationType: "non_vat" as const,
		lineItems: [
			{
				description: "LOA full-payment source fee",
				quantity: "1",
				unitPrice: "20000",
				historicalTaxType: "non_vat" as const,
				recordedVatAmount: "0",
			},
		],
		...overrides,
	})
	// Only the standalone helper; no application env files or configured connections.
	const command = (apply = false, expectFailure = false) => {
		const commandModule = resolve(
			__dirname,
			"../../../../../../packages/db/dist/historical-schema.js"
		)
		const result = spawnSync(
			process.execPath,
			[
				"--input-type=module",
				"-e",
				`
				import pg from ${JSON.stringify(pathToFileURL(require.resolve("pg")).href)};
				import { runHistoricalSchemaCommand } from ${JSON.stringify(pathToFileURL(commandModule).href)};
				try {
					const result = await runHistoricalSchemaCommand(new pg.Client({host:${JSON.stringify(directory)},user:'postgres',database:'postgres'}),{apply:${apply},expectedDatabase:'postgres'});
					console.log(JSON.stringify(result));
				} catch(error) {
					if(!${expectFailure}) throw error;
					console.log(JSON.stringify({error:error.code}));
				}
				`,
			],
			{ encoding: "utf8" }
		)
		if (result.status !== 0) throw new Error(result.stderr || result.stdout)
		return JSON.parse(result.stdout)
	}
	beforeAll(async () => {
		directory = mkdtempSync(join(realpathSync(tmpdir()), "historical-invoices-"))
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
		await pool.query("CREATE TYPE business_tax_regime AS ENUM ('unconfigured','vat','non_vat')")
		for (const table of tables) {
			const config = getTableConfig(table as PgTable)
			const columns = config.columns.filter(
				column =>
					!(table === salesInvoices && addedSales.has(column.name)) &&
					!(table === apSupplierInvoices && column.name.startsWith("historical_"))
			)
			await pool.query(
				`CREATE TABLE ${quote(config.name)} (${columns.map(column => `${quote(column.name)} ${column.enumValues ? "text" : column.getSQLType()}${column.primary ? " PRIMARY KEY" : ""}`).join(",")})`
			)
		}
		// Existing legacy aliases are not rewritten and do not make the additive migration fail.
		await pool.query(
			"INSERT INTO sales_invoice(id,company_id,receipt_no,invoice_no,document_type,transaction_no) VALUES (900,'company-a','legacy-A','DUP','service_invoice','legacy-A'),(901,'company-a','legacy-B','DUP','service_invoice','legacy-B')"
		)
		service = new SalesInvoiceOfficialReceiptService(
			canonical as never,
			payments as never,
			archive as never
		)
		await pool.query(
			"INSERT INTO users(id,company_id,is_suspended) VALUES ('legacy-actor','legacy-company',false),('empty-actor','empty-company',false)"
		)
		await pool.query(`INSERT INTO sales_invoice(id,company_id,receipt_no,invoice_no,document_type,transaction_no,transaction_date,sales_type,status,gross_amount,net_amount,amount_paid,balance_due,created_at,updated_at)
		 VALUES(902,'legacy-company','000007','000007','service_invoice','legacy-007','2025-01-02T00:00:00+08:00','credit','draft',123.45,123.45,0,123.45,'2025-01-02T00:00:00+08:00','2025-01-02T00:00:00+08:00')`)
		let failureCode: string | undefined
		try {
			await service.list({}, "legacy-actor")
		} catch (error) {
			failureCode = (error as { cause?: { code?: string } }).cause?.code
		}
		const before = (await pool.query("SELECT to_jsonb(s) AS row FROM sales_invoice s ORDER BY id"))
			.rows
		const inspection = await command()
		const applied = await command(true)
		const retried = await command(true)
		const after = (
			await pool.query("SELECT to_jsonb(s)-$1::text[] AS row FROM sales_invoice s ORDER BY id", [
				[...addedSales],
			])
		).rows
		recovery = {
			before,
			after,
			inspection,
			applied,
			retried,
			failureCode,
			legacyList: await service.list({}, "legacy-actor"),
			emptyList: await service.list({}, "empty-actor"),
		}
		const legacy = await pool.query(
			"SELECT document_number_key FROM sales_invoice WHERE id IN(900,901)"
		)
		expect(legacy.rows.map(row => row.document_number_key)).toEqual([null, null])
		await pool.query("UPDATE sales_invoice SET invoice_no=invoice_no WHERE id=900")
		service = new SalesInvoiceOfficialReceiptService(
			canonical as never,
			payments as never,
			archive as never
		)
	})
	afterAll(async () => {
		await pool?.end()
		if (started) run("pg_ctl", ["-D", join(directory, "data"), "-m", "immediate", "-w", "stop"])
		if (directory) rmSync(directory, { recursive: true, force: true })
	})
	beforeEach(async () => {
		jest.clearAllMocks()
		await pool.query(
			`TRUNCATE ${tables.map(table => quote(getTableConfig(table as PgTable).name)).join(",")} RESTART IDENTITY`
		)
		await db.insert(users).values([
			{
				id: "actor-a",
				companyId: "company-a",
				role: "accountant",
				isAdmin: false,
				isSuspended: false,
				lockedAt: null,
				mustChangePassword: false,
			},
			{
				id: "actor-b",
				companyId: "company-b",
				role: "accountant",
				isAdmin: false,
				isSuspended: false,
				lockedAt: null,
				mustChangePassword: false,
			},
		] as never)
	})
	it("recovers legacy invoice lists using the exact inspected migration without rewriting transactions or leaking tenants", () => {
		expect(recovery.failureCode).toBe("42703")
		expect(recovery.inspection).toMatchObject({ status: "missing", applied: false })
		expect(recovery.inspection.missing).toContain("sales_invoice.record_origin")
		expect(recovery.applied).toMatchObject({ status: "ready", applied: true })
		expect(recovery.retried).toMatchObject({ status: "ready", applied: false })
		expect(recovery.after).toEqual(recovery.before)
		expect(recovery.emptyList).toEqual([])
		expect(recovery.legacyList).toHaveLength(1)
		expect(SalesInvoiceSchema.parse(recovery.legacyList[0])).toMatchObject({
			companyId: "legacy-company",
			invoiceNo: "000007",
			recordOrigin: "system_issued",
			transactionDate: "2025-01-02",
			netAmount: "123.45",
			status: "draft",
		})
	})
	it("searches the displayed customer name while preserving invoice filters and workspace scope", async () => {
		await pool.query(
			"INSERT INTO customers(id,company_id,name) VALUES (1,'company-a','Northfield Demo Services'),(2,'company-b','Other Workspace Services')"
		)
		await pool.query(`
			INSERT INTO sales_invoice
				(company_id,customer_id,receipt_no,invoice_no,document_type,transaction_no,transaction_date,sales_type,status,created_at,updated_at)
			VALUES
				('company-a',1,'R-101','I-101','service_invoice','T-101','2026-01-01','credit','draft',now(),now()),
				('company-a',1,'R-102','I-102','service_invoice','T-102','2026-01-02','credit','posted',now(),now()),
				('company-a',2,'R-103','I-103','service_invoice','T-103','2026-01-03','credit','draft',now(),now()),
				('company-b',2,'R-104','I-104','service_invoice','T-104','2026-01-04','credit','draft',now(),now())
		`)
		const historical = await service.create(capture(), {}, "actor-a")

		expect(
			(await service.list({ search: "  NORTHFIELD demo  " }, "actor-a")).map(row => row.invoiceNo)
		).toEqual(["I-102", "I-101"])
		expect(
			await service.list({ search: "northfield", customerId: 1, status: "posted" }, "actor-a")
		).toMatchObject([{ invoiceNo: "I-102" }])
		expect(await service.list({ search: "r-101" }, "actor-a")).toMatchObject([
			{ invoiceNo: "I-101" },
		])
		expect(await service.list({ search: "Client Legal Name" }, "actor-a")).toMatchObject([
			{ id: historical.id },
		])
		expect(await service.list({ search: "Other Workspace Services" }, "actor-a")).toEqual([])
		expect(await service.list({ search: "Other Workspace Services" }, "actor-b")).toMatchObject([
			{ invoiceNo: "I-104" },
		])
	})
	it("refuses a stale normalizing function with existing expression-index keys without changing records or schema", async () => {
		await service.create(capture(), {}, "actor-a")
		const snapshot = async () => ({
			records: (await pool.query("SELECT to_jsonb(s) AS row FROM sales_invoice s ORDER BY id"))
				.rows,
			function: (
				await pool.query(
					"SELECT oid,prosrc FROM pg_proc WHERE oid='public.accounting_document_number_key(text)'::regprocedure"
				)
			).rows,
			indexes: (
				await pool.query(
					"SELECT oid,relfilenode FROM pg_class WHERE oid='public.sales_legacy_document_lookup_idx'::regclass"
				)
			).rows,
		})
		try {
			await pool.query(
				"CREATE OR REPLACE FUNCTION public.accounting_document_number_key(value text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT lower(btrim(value)) $$"
			)
			// Build real stale keys: this implementation retains numeric padding.
			await pool.query("REINDEX INDEX public.sales_legacy_document_lookup_idx")
			const before = await snapshot()
			expect(command()).toMatchObject({
				status: "incompatible",
				incompatible: expect.arrayContaining([
					"dependency:stale_number_function_with_existing_lookup_index",
				]),
			})
			expect(command(true, true)).toEqual({
				error: "HISTORICAL_SCHEMA_STALE_NUMBER_FUNCTION_WITH_INDEX",
			})
			expect(await snapshot()).toEqual(before)
		} finally {
			await pool.query(
				adaptInvoiceTableSql(
					readFileSync(
						resolve(
							__dirname,
							"../../../../../../packages/db/src/migrations/20261105140000_historical_transaction_capture.sql"
						),
						"utf8"
					)
				)
			)
			await pool.query("REINDEX INDEX public.sales_legacy_document_lookup_idx")
		}
	})
	it("captures original number/date/name without customer-directory creation, current tax lookup, series use, posting or archive", async () => {
		const created = await service.create(capture(), {}, "actor-a")
		expect(created).toMatchObject({
			invoiceNo: "0002359",
			primaryDocumentNo: "0002359",
			transactionDate: "2025-01-02",
			recordOrigin: "historical",
			status: "draft",
			paymentStatus: "unconfirmed",
			customerId: null,
			sourceCustomerName: "Verified Client Legal Name",
			sourceCustomerTin: null,
			sourceCustomerAddress: null,
			historicalFactsConfirmed: false,
			historicalReceivableConfirmed: false,
			amountPaid: "0.00",
			balanceDue: "0.00",
			netAmount: "20000.00",
			sellerVatRegistrationType: "non_vat",
		})
		expect(await db.select().from(customers)).toHaveLength(0)
		expect(await db.select().from(documentSeries)).toHaveLength(0)
		expect(canonical.postWithinTransaction).not.toHaveBeenCalled()
		expect(payments.createWithinTransaction).not.toHaveBeenCalled()
		expect(archive.captureInvoice).not.toHaveBeenCalled()
		await expect(service.post(created.id, "actor-a")).rejects.toThrow("unconfirmed drafts")
		await expect(service.preview(created.id, "actor-a")).rejects.toThrow("source-review")
		await expect(service.recordPrint({ id: created.id, mode: "pdf" }, "actor-a")).rejects.toThrow(
			"cannot be printed"
		)
	})
	it("keeps a missing official number unknown instead of allocating or displaying an invented invoice", async () => {
		const created = await service.create(capture({ originalInvoiceNo: undefined }), {}, "actor-a")
		expect(created.invoiceNo).toBeNull()
		expect(created.primaryDocumentNo).toBe("Unconfirmed historical reference")
		expect(created.receiptNo).toMatch(/^HIST-/)
	})
	it("preserves historical snapshots while editing and rejects origin changes", async () => {
		const created = await service.create(capture(), {}, "actor-a")
		const updated = await service.update(
			{
				...capture({
					originalInvoiceNo: "0002361",
					transactionDate: "2025-01-06",
					lineItems: [
						{
							description: "December source fee",
							quantity: "1",
							unitPrice: "7000",
							historicalTaxType: "non_vat",
							recordedVatAmount: "0",
						},
					],
				}),
				id: created.id,
			} as never,
			"actor-a"
		)
		expect(updated).toMatchObject({
			invoiceNo: "0002361",
			transactionDate: "2025-01-06",
			netAmount: "7000.00",
			sourceCustomerName: "Verified Client Legal Name",
			status: "draft",
			paymentStatus: "unconfirmed",
		})
		await expect(
			service.update({ ...capture(), id: created.id, recordOrigin: "system_issued" }, "actor-a")
		).rejects.toThrow("origin cannot be changed")
	})
	it("requires separate outstanding-receivable confirmation and never auto-collects a reviewed historical cash invoice", async () => {
		canonical.postWithinTransaction.mockResolvedValue({ journalEntryId: 77 })
		const input = capture({ evidenceType: "original_invoice", historicalFactsConfirmed: true })
		const unconfirmed = await service.create(input, {}, "actor-a")
		await expect(service.post(unconfirmed.id, "actor-a")).rejects.toThrow("outstanding-balance")
		const reviewed = await service.update(
			{ ...input, id: unconfirmed.id, historicalReceivableConfirmed: true },
			"actor-a"
		)
		jest.spyOn(service as any, "assertPostingPreconditions").mockResolvedValue(undefined)
		const aggregates = jest.spyOn(service as any, "buildPostingAggregates").mockResolvedValue([
			{ accountId: 1, debit: 20000, credit: 0 },
			{ accountId: 2, debit: 0, credit: 20000 },
		])
		try {
			const posted = await service.post(reviewed.id, "actor-a")
			expect(posted).toMatchObject({
				status: "posted",
				paymentStatus: "unpaid",
				balanceDue: "20000.00",
				invoiceNo: "0002359",
				sourceCustomerName: "Verified Client Legal Name",
			})
			expect(posted.receiptNo).toMatch(/^HIST-/)
			await service.post(reviewed.id, "actor-a")
			expect(canonical.postWithinTransaction).toHaveBeenCalledTimes(1)
			expect(aggregates).toHaveBeenCalledWith(
				"company-a",
				expect.objectContaining({ sellerVatRegistrationType: "non_vat", netAmount: "20000.00" }),
				"service_invoice"
			)
			expect(payments.createWithinTransaction).not.toHaveBeenCalled()
			expect(archive.captureInvoice).not.toHaveBeenCalled()
		} finally {
			jest.restoreAllMocks()
		}
	})

	it("isolates company ownership on captures, reads and updates", async () => {
		await expect(
			service.create(capture({ companyId: "company-b" }), {}, "actor-a")
		).rejects.toBeInstanceOf(NotFoundException)
		const created = await service.create(capture(), {}, "actor-a")
		await expect(service.get(created.id, "actor-b")).rejects.toBeInstanceOf(NotFoundException)
		await expect(
			service.update({ ...capture(), id: created.id }, "actor-b")
		).rejects.toBeInstanceOf(NotFoundException)
	})
	it("serializes concurrent original-number captures including leading-zero aliases", async () => {
		const results = await Promise.allSettled([
			service.create(capture(), {}, "actor-a"),
			service.create(capture({ originalInvoiceNo: "2359" }), {}, "actor-a"),
		])
		expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1)
		const rejected = results.find(result => result.status === "rejected") as PromiseRejectedResult
		expect(rejected.reason).toBeInstanceOf(ConflictException)
		expect(await db.select().from(salesInvoices)).toHaveLength(1)
	})
	it("serializes a legacy generic-invoice namespace against a sales-invoice capture", async () => {
		const results = await Promise.allSettled([
			pool.query(
				"INSERT INTO sales_invoice(company_id,receipt_no,invoice_no,document_type,transaction_no) VALUES ('company-a','SYS-222','000222','invoice','SYS-222')"
			),
			service.create(
				capture({ originalInvoiceNo: "222", documentType: "sales_invoice" }),
				{},
				"actor-a"
			),
		])
		expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1)
		expect(await db.select().from(salesInvoices)).toHaveLength(1)
	})
	it("rejects an invalid historical due day without normalizing or writing source facts", async () => {
		await expect(service.create(capture({ dueDate: "2025-02-30" }), {}, "actor-a")).rejects.toThrow(
			"actual calendar date"
		)
		expect(await db.select().from(salesInvoices)).toHaveLength(0)
	})

	it("rejects current invoice adjustments that would alter the recorded historical face value", async () => {
		await expect(service.create(capture({ additionalVat: "12" }), {}, "actor-a")).rejects.toThrow(
			"original source line amounts"
		)
		expect(await db.select().from(salesInvoices)).toHaveLength(0)
	})

	it("checks current-system aliases but permits distinct companies, document types and prefixed series", async () => {
		await db.insert(salesInvoices).values({
			companyId: "company-a",
			receiptNo: "000002359",
			invoiceNo: "000002359",
			documentType: "service_invoice",
			transactionNo: "SYSTEM-1",
		})
		await expect(service.create(capture(), {}, "actor-a")).rejects.toBeInstanceOf(ConflictException)
		await service.create(capture({ companyId: "company-b" }), {}, "actor-b")
		await service.create(capture({ documentType: "sales_invoice" }), {}, "actor-a")
		await service.create(capture({ originalInvoiceNo: "SERIES-A-2359" }), {}, "actor-a")
		await service.create(capture({ originalInvoiceNo: "SERIES-B-2359" }), {}, "actor-a")
		expect(await db.select().from(salesInvoices)).toHaveLength(5)
	})
	it("prevents new captures of legacy duplicate original numbers without modifying existing rows", async () => {
		await pool.query("ALTER TABLE sales_invoice DISABLE TRIGGER sales_document_number_guard")
		await pool.query(
			"INSERT INTO sales_invoice(company_id,receipt_no,invoice_no,document_type,transaction_no) VALUES ('company-a','legacy-A','DUP','service_invoice','legacy-A'),('company-a','legacy-B','DUP','service_invoice','legacy-B')"
		)
		await pool.query("ALTER TABLE sales_invoice ENABLE TRIGGER sales_document_number_guard")
		await expect(
			service.create(capture({ originalInvoiceNo: "dup" }), {}, "actor-a")
		).rejects.toBeInstanceOf(ConflictException)
		expect(await db.select().from(salesInvoices)).toHaveLength(2)
	})
})
