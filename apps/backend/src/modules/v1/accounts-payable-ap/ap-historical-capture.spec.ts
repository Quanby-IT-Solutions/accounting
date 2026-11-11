import { BadRequestException, NotFoundException } from "@nestjs/common"
import { spawnSync } from "node:child_process"
import { mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { eq, SQL } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { getTableConfig, PgDialect, type PgTable } from "drizzle-orm/pg-core"
import { Pool } from "pg"

import { createDBClient } from "@repo/db/client"
import {
	apPurchaseOrders,
	apSupplierInvoiceLines,
	apSupplierInvoices,
	apVouchers,
	auditLogs,
	chartOfAccounts,
	companies,
	glJournalEntries,
	journalBatches,
	looseleafSourceDocuments,
	suppliers,
	users,
} from "@repo/db/schema"

import {
	ApSupplierInvoiceSchema,
	CreateApSupplierInvoiceSchema,
	CreateApVoucherSchema,
} from "../../../../../../packages/contracts/src/modules/v1/accounts-payable-ap/accounts-payable-ap.schema"
import { businessDateKey } from "../sales-controls/business-day"
import { AccountsPayableService } from "./accounts-payable-ap.service"
import { apPaidAt, apSourceDate } from "./ap-source-date"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
const postgresBin = process.env.AP_HISTORY_TEST_POSTGRES_BIN
const integration = postgresBin ? describe : describe.skip
const quote = (text: string) => `"${text.replaceAll('"', '""')}"`
const tables = [
	users,
	companies,
	suppliers,
	apPurchaseOrders,
	apSupplierInvoices,
	apSupplierInvoiceLines,
	apVouchers,
	chartOfAccounts,
	glJournalEntries,
	journalBatches,
	looseleafSourceDocuments,
	auditLogs,
]
const pdf = Buffer.from("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n")
const attachment = {
	attachmentKey: "companies/company-a/supplier-invoices/11111111-1111-4111-8111-111111111111.pdf",
	attachmentFileName: "original.pdf",
	attachmentMimeType: "application/pdf",
	attachmentSize: pdf.length,
}
const source = (overrides = {}) => ({
	supplierId: 1,
	invoiceNo: "000-ORIGINAL-42",
	invoiceDate: "2024-04-28",
	historicalRecord: true,
	lines: [
		{ description: "Verified original service", quantity: 1, unitCost: 1000, taxAmount: 120 },
	],
	...overrides,
})

describe("AP source dates", () => {
	it.each(["2025-02-29", "2024-02-30", "2024-13-01", "2024-04-28T12:00:00", "yesterday", ""])(
		"rejects invalid or ambiguous source date %s",
		value => {
			expect(() => apSourceDate(value, "Source date")).toThrow(BadRequestException)
			expect(CreateApSupplierInvoiceSchema.safeParse(source({ invoiceDate: value })).success).toBe(
				false
			)
		}
	)
	it("preserves date-only Manila business dates, leap dates and explicit zoned timestamps", () => {
		expect(businessDateKey(apSourceDate("2024-02-29", "Source date")!)).toBe("2024-02-29")
		expect(apSourceDate("2024-04-28", "Source date")!.toISOString()).toBe(
			"2024-04-27T16:00:00.000Z"
		)
		expect(apSourceDate("2024-04-28T14:15:00+08:00", "Source date")!.toISOString()).toBe(
			"2024-04-28T06:15:00.000Z"
		)
	})
	it("rejects missing historical dates and unknown source tax rather than defaulting to today or zero", () => {
		expect(
			CreateApSupplierInvoiceSchema.safeParse(source({ invoiceDate: undefined })).success
		).toBe(false)
		expect(
			CreateApSupplierInvoiceSchema.safeParse(
				source({ lines: [{ description: "Unknown tax", quantity: 1, unitCost: 1000 }] })
			).success
		).toBe(false)
	})
	it("rejects future and pre-invoice payments and keeps normal omitted dates at now", () => {
		const invoice = apSourceDate("2024-04-28", "Invoice date")!,
			now = new Date("2024-05-01T08:00:00Z")
		expect(() => apPaidAt("2024-05-02", invoice, now)).toThrow("future")
		expect(() => apPaidAt("2024-04-27", invoice, now)).toThrow("precede")
		expect(apPaidAt(undefined, invoice, now)).toEqual(now)
	})
})

// Private Unix-socket cluster only. Never reads DATABASE_URL or application records.
integration("historical AP draft, confirmation and outgoing payment persistence", () => {
	let directory: string,
		pool: Pool,
		db: ReturnType<typeof drizzle>,
		service: AccountsPayableService,
		started = false
	const canonical = { postWithinTransaction: jest.fn() },
		storage = { getFile: jest.fn() }
	const run = (command: string, args: string[]) => {
		const result = spawnSync(join(postgresBin!, command), args, { encoding: "utf8" })
		if (result.status !== 0) throw new Error(result.stderr || result.stdout)
	}
	const fresh = () => new AccountsPayableService(canonical as never, storage as never)
	const snapshot = async () => {
		const state: Record<string, unknown> = {}
		for (const table of [
			apSupplierInvoices,
			apSupplierInvoiceLines,
			apVouchers,
			glJournalEntries,
			looseleafSourceDocuments,
			auditLogs,
		]) {
			const name = getTableConfig(table).name
			state[name] = (await pool.query(`SELECT * FROM ${quote(name)} ORDER BY id`)).rows
		}
		return state
	}
	beforeAll(async () => {
		directory = mkdtempSync(join(realpathSync(tmpdir()), "ap-history-"))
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
		const dialect = new PgDialect()
		for (const table of tables) {
			const config = getTableConfig(table as PgTable)
			const columns = config.columns.map(column => {
				let defaultSql = ""
				if (column.default !== undefined) {
					if (column.default instanceof SQL) {
						const query = dialect.sqlToQuery(column.default)
						if (query.params.length) throw new Error("Unexpected parameterized fixture default")
						defaultSql = ` DEFAULT ${query.sql}`
					} else
						defaultSql = ` DEFAULT ${typeof column.default === "string" ? `'${column.default.replaceAll("'", "''")}'` : String(column.default)}`
				}
				return `${quote(column.name)} ${column.enumValues ? "text" : column.getSQLType()}${column.primary ? " PRIMARY KEY" : ""}${defaultSql}`
			})
			await pool.query(`CREATE TABLE ${quote(config.name)} (${columns.join(",")})`)
		}
		await pool.query(
			"CREATE UNIQUE INDEX source_identity ON looseleaf_source_documents(company_id,journal_kind,source_module,source_record_id)"
		)
	}, 30000)
	afterAll(async () => {
		await pool?.end()
		if (started) run("pg_ctl", ["-D", join(directory, "data"), "-m", "immediate", "-w", "stop"])
		if (directory) rmSync(directory, { recursive: true, force: true })
	}, 30000)
	beforeEach(async () => {
		jest.clearAllMocks()
		await pool.query(
			`TRUNCATE ${tables.map(table => quote(getTableConfig(table).name)).join(",")} RESTART IDENTITY`
		)
		await db.insert(companies).values([
			{ id: "company-a", businessTaxRegime: "non_vat" },
			{ id: "company-b", businessTaxRegime: "vat" },
		] as never)
		await db.insert(users).values([
			{ id: "actor-a", companyId: "company-a", branchId: null },
			{ id: "actor-b", companyId: "company-b", branchId: null },
		] as never)
		await db.insert(suppliers).values([
			{ id: 1, companyId: "company-a", name: "Source supplier", supplierNo: "SUP-1" },
			{ id: 2, companyId: "company-b", name: "Foreign supplier", supplierNo: "SUP-2" },
		] as never)
		await db.insert(chartOfAccounts).values(
			["5000", "2000", "1310", "1020"].map((accountCode, index) => ({
				id: index + 1,
				companyId: "company-a",
				accountCode,
				isActive: true,
				isPostingAccount: true,
			})) as never
		)
		canonical.postWithinTransaction.mockImplementation(async (tx, input) => {
			const [journal] = await tx
				.insert(glJournalEntries)
				.values({
					...input,
					status: "Posted",
					referenceNo: `JE-${canonical.postWithinTransaction.mock.calls.length}`,
				})
				.returning()
			return { journalEntryId: journal.id }
		})
		storage.getFile.mockResolvedValue(pdf)
		service = fresh()
	})
	const createDraft = async (overrides = {}) =>
		ApSupplierInvoiceSchema.parse(
			await service.createInvoice(CreateApSupplierInvoiceSchema.parse(source(overrides)), "actor-a")
		)
	const confirmation = (id: number, registration = "vat") => ({
		id,
		historicalFactsConfirmed: true as const,
		historicalPayableConfirmed: true as const,
		historicalBuyerVatRegistrationType: registration as "vat" | "non_vat",
		...attachment,
	})
	const postHistorical = async (registration = "vat") => {
		const draft = await createDraft()
		await service.approveInvoice(confirmation(draft.id, registration), "actor-a")
		return service.postInvoice({ id: draft.id }, "actor-a")
	}
	it("saves and reloads exact historical numbers/dates as unconfirmed drafts without attachment, journals, books or payments", async () => {
		const created = await createDraft()
		const reloaded = ApSupplierInvoiceSchema.parse(await fresh().getInvoice(created.id, "actor-a"))
		expect(reloaded).toMatchObject({
			invoiceNo: "000-ORIGINAL-42",
			historicalRecord: true,
			historicalFactsConfirmed: false,
			historicalPayableConfirmed: false,
			historicalBuyerVatRegistrationType: null,
			approvalStatus: "pending",
			postingStatus: "unposted",
			hasReceipt: false,
			attachmentKey: null,
			canonicalJournalEntryId: null,
		})
		expect(businessDateKey(new Date(reloaded.invoiceDate))).toBe("2024-04-28")
		expect(canonical.postWithinTransaction).not.toHaveBeenCalled()
		expect(storage.getFile).not.toHaveBeenCalled()
		expect(await db.select().from(looseleafSourceDocuments)).toHaveLength(0)
		expect(await db.select().from(apVouchers)).toHaveLength(0)
	})
	it("requires explicit source and full outstanding-payable confirmation, original registration and protected original before approval/posting", async () => {
		const draft = await createDraft(),
			before = await snapshot()
		for (const input of [
			{ id: draft.id },
			{ ...confirmation(draft.id), historicalPayableConfirmed: undefined },
			{ ...confirmation(draft.id), historicalBuyerVatRegistrationType: undefined },
			{
				id: draft.id,
				historicalFactsConfirmed: true as const,
				historicalPayableConfirmed: true as const,
				historicalBuyerVatRegistrationType: "vat" as const,
			},
		])
			await expect(service.approveInvoice(input, "actor-a")).rejects.toThrow(BadRequestException)
		await expect(service.postInvoice({ id: draft.id }, "actor-a")).rejects.toThrow(
			BadRequestException
		)
		expect(await snapshot()).toEqual(before)
		expect(canonical.postWithinTransaction).not.toHaveBeenCalled()
	})
	it.each(["vat", "non_vat"])(
		"uses confirmed historical buyer registration %s rather than today's company profile",
		async registration => {
			const posted = await postHistorical(registration)
			expect(posted.postingStatus).toBe("posted")
			const input = canonical.postWithinTransaction.mock.calls[0]![1]
			expect(businessDateKey(input.entryDate)).toBe("2024-04-28")
			expect(input.sourceReference).toBe("000-ORIGINAL-42")
			expect(input.lines).toContainEqual(
				expect.objectContaining({
					primaryAccountId: 1,
					debit: registration === "vat" ? 1000 : 1120,
				})
			)
			expect(input.lines.some((line: any) => line.primaryAccountId === 3)).toBe(
				registration === "vat"
			)
			expect(
				(await db.select().from(auditLogs)).some(row =>
					row.activity.includes("full unpaid payable")
				)
			).toBe(true)
		}
	)
	it("denies foreign company source, attachment and approval with no writes", async () => {
		await expect(createDraft({ supplierId: 2 })).rejects.toThrow(NotFoundException)
		const draft = await createDraft(),
			before = await snapshot()
		await expect(service.approveInvoice(confirmation(draft.id), "actor-b")).rejects.toThrow(
			NotFoundException
		)
		await expect(
			service.approveInvoice(
				{
					...confirmation(draft.id),
					attachmentKey: attachment.attachmentKey.replace("company-a", "company-b"),
				},
				"actor-a"
			)
		).rejects.toThrow()
		expect(await snapshot()).toEqual(before)
		expect(canonical.postWithinTransaction).not.toHaveBeenCalled()
	})
	it("rejects duplicate original supplier numbers and invalid or future historical dates without financial posting", async () => {
		await createDraft()
		const before = await snapshot()
		await expect(createDraft()).rejects.toThrow("Duplicate")
		await expect(
			service.createInvoice(source({ invoiceDate: "2099-04-28" }), "actor-a")
		).rejects.toThrow("future")
		await expect(
			service.createInvoice(source({ invoiceDate: "2024-02-30" }), "actor-a")
		).rejects.toThrow("valid calendar")
		expect(await snapshot()).toEqual(before)
		expect(canonical.postWithinTransaction).not.toHaveBeenCalled()
	})
	it.each([{ unitCost: 1.005 }, { taxAmount: 1.005 }, { quantity: 0.00001 }])(
		"rejects unsupported historical source precision without rounding or writes: %j",
		async values => {
			const input = source({
				lines: [
					{
						description: "Exact original value",
						quantity: 1,
						unitCost: 1000,
						taxAmount: 0,
						...values,
					},
				],
			})
			expect(CreateApSupplierInvoiceSchema.safeParse(input).success).toBe(false)
			const before = await snapshot()
			await expect(service.createInvoice(input, "actor-a")).rejects.toThrow("without rounding")
			expect(await snapshot()).toEqual(before)
			expect(canonical.postWithinTransaction).not.toHaveBeenCalled()
		}
	)
	it("posts and fully pays current purchase invoices atomically while historical captures remain drafts", async () => {
		jest.spyOn(service as any, "postedJournalLines").mockResolvedValue([
			{ accountId: 1, debit: 1120, credit: 0 },
			{ accountId: 2, debit: 0, credit: 1120 },
		])
		const normal = await service.createInvoice(
			CreateApSupplierInvoiceSchema.parse(
				source({
					historicalRecord: false,
					cashDisbursement: { paymentMethod: "bank_transfer" },
					...attachment,
				})
			),
			"actor-a"
		)
		expect(normal).toMatchObject({
			historicalRecord: false,
			approvalStatus: "approved",
			postingStatus: "posted",
			paymentStatus: "paid",
			balanceDue: "0.00",
		})
		expect(canonical.postWithinTransaction).toHaveBeenCalledTimes(2)
	})
	it("saves and reloads a fully paid current invoice without a supplier document", async () => {
		jest.spyOn(service as any, "postedJournalLines").mockResolvedValue([
			{ accountId: 1, debit: 1120, credit: 0 },
			{ accountId: 2, debit: 0, credit: 1120 },
		])
		const normal = await service.createInvoice(
			CreateApSupplierInvoiceSchema.parse(
				source({ historicalRecord: false, cashDisbursement: { paymentMethod: "bank_transfer" } })
			),
			"actor-a"
		)
		expect(normal).toMatchObject({
			hasReceipt: true,
			discrepancyStatus: "none",
			paymentStatus: "paid",
			amountPaid: "1120.00",
			balanceDue: "0.00",
			attachmentKey: null,
			attachmentUrl: null,
			attachmentFileName: null,
			attachmentMimeType: null,
			attachmentSize: null,
		})
		expect(canonical.postWithinTransaction).toHaveBeenCalledTimes(2)
		expect(storage.getFile).not.toHaveBeenCalled()
		const [voucher] = await db.select().from(apVouchers)
		expect(voucher).toMatchObject({
			supplierInvoiceId: normal.id,
			status: "paid",
			amount: "1120.00",
		})
	})
	it("requires the actual historical payment date and preserves it through journal, voucher, cash book and reload", async () => {
		const invoice = await postHistorical("non_vat")
		jest.spyOn(service as any, "postedJournalLines").mockResolvedValue([
			{ accountId: 1, debit: 1120, credit: 0 },
			{ accountId: 2, debit: 0, credit: 1120 },
		])
		const before = await snapshot()
		await expect(
			service.createVoucher(
				{
					supplierInvoiceId: invoice.id,
					amount: 100,
					paymentReference: "ORIGINAL-REF",
					payImmediately: true,
				},
				"actor-a"
			)
		).rejects.toThrow("actual payment date")
		expect(await snapshot()).toEqual(before)
		const voucher = await service.createVoucher(
			CreateApVoucherSchema.parse({
				supplierInvoiceId: invoice.id,
				amount: 100,
				paymentMethod: "bank_transfer",
				paymentReference: "BANK-ORIGINAL-9",
				payImmediately: true,
				paidAt: "2024-05-03",
			}),
			"actor-a"
		)
		expect(businessDateKey(new Date(voucher.paidAt!))).toBe("2024-05-03")
		expect(canonical.postWithinTransaction.mock.calls.at(-1)![1]).toMatchObject({
			sourceDocumentType: "ap_voucher_payment",
			entryDate: apSourceDate("2024-05-03", "Date"),
		})
		const book = (await db.select().from(looseleafSourceDocuments)).find(
			row => row.journalKind === "cash_disbursements"
		)!
		expect(businessDateKey(book.documentDate)).toBe("2024-05-03")
		expect(
			(await fresh().listVouchers({}, "actor-a")).find(row => row.id === voucher.id)?.paidAt
		).toBe(voucher.paidAt)
		const after = await snapshot()
		await expect(
			service.payVoucher({ id: voucher.id, paidAt: "2024-05-04" }, "actor-a")
		).rejects.toThrow("different payment date")
		expect(await snapshot()).toEqual(after)
	})
	it.each(["2024-04-27", "2099-05-03", "2024-02-30"])(
		"rejects invalid actual payment date %s without committing a voucher or cash journal",
		async paidAt => {
			const invoice = await postHistorical("non_vat")
			jest.spyOn(service as any, "postedJournalLines").mockResolvedValue([
				{ accountId: 1, debit: 1120, credit: 0 },
				{ accountId: 2, debit: 0, credit: 1120 },
			])
			const before = await snapshot()
			await expect(
				service.createVoucher(
					{
						supplierInvoiceId: invoice.id,
						amount: 100,
						paymentReference: "ORIGINAL-REF",
						payImmediately: true,
						paidAt,
					},
					"actor-a"
				)
			).rejects.toThrow(BadRequestException)
			expect(await snapshot()).toEqual(before)
		}
	)
	it("requires an original reference for historical create/pay paths without inventing a request reference", async () => {
		const invoice = await postHistorical("non_vat")
		const before = await snapshot()
		await expect(
			service.createVoucher(
				{ supplierInvoiceId: invoice.id, amount: 100, payImmediately: true, paidAt: "2024-05-03" },
				"actor-a"
			)
		).rejects.toThrow("original payment reference")
		expect(await snapshot()).toEqual(before)
		const [voucher] = await db
			.insert(apVouchers)
			.values({
				companyId: "company-a",
				supplierInvoiceId: invoice.id,
				voucherNo: "DV-UNPAID",
				amount: "100.00",
				status: "approved",
				paymentMethod: "bank_transfer",
			} as never)
			.returning()
		const pending = await snapshot()
		await expect(
			service.payVoucher({ id: voucher!.id, paidAt: "2024-05-03" }, "actor-a")
		).rejects.toThrow("original payment reference")
		expect(await snapshot()).toEqual(pending)
	})
})
