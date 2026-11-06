import { spawnSync } from "node:child_process"
import { mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { eq } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core"
import { Pool } from "pg"

import {
	ArInvoiceIdSchema,
	ArInvoiceSchema,
	ListArInvoicesSchema,
} from "@repo/contracts/src/modules/v1/accounts-receivable/accounts-receivable.schema"
import { createDBClient } from "@repo/db/client"
import {
	branches,
	customers,
	glJournalEntries,
	refundTransactions,
	salesInvoiceLines,
	salesInvoices,
	salesPayments,
	salesReturns,
	userPageAccess,
	users,
} from "@repo/db/schema"

import {
	parsePhilippineBusinessDate,
	philippineDateOnly,
} from "@/common/dates/philippine-business-date"

import { AccountsReceivableService } from "./accounts-receivable.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/contracts", () => ({
	...jest.requireActual("@repo/contracts/src/app-roles"),
	...jest.requireActual("@repo/contracts/src/app-routes"),
}))

it("requires canonical salesInvoiceId and actual calendar dates rather than legacy AR identity", () => {
	expect(ArInvoiceIdSchema.safeParse({ id: 1 }).success).toBe(false)
	expect(ArInvoiceIdSchema.parse({ salesInvoiceId: 1 })).toEqual({ salesInvoiceId: 1 })
	expect(ListArInvoicesSchema.safeParse({ dateFrom: "2025-02-30" }).success).toBe(false)
})

// Explicit opt-in to a disposable Unix-socket cluster. Never application credentials.
const postgresBin = process.env.CANONICAL_AR_TEST_POSTGRES_BIN
const integration = postgresBin ? describe : describe.skip
const tables = [
	users,
	userPageAccess,
	branches,
	customers,
	salesInvoices,
	salesInvoiceLines,
	salesPayments,
	salesReturns,
	refundTransactions,
	glJournalEntries,
]
const quote = (name: string) => `"${name.replaceAll('"', '""')}"`
integration("canonical receivables with PostgreSQL tenancy and recorded settlement", () => {
	let directory: string,
		pool: Pool,
		db: ReturnType<typeof drizzle>,
		service: AccountsReceivableService
	let started = false
	const run = (command: string, args: string[]) => {
		const result = spawnSync(join(postgresBin!, command), args, { encoding: "utf8" })
		if (result.status !== 0) throw new Error(result.stderr || result.stdout)
	}
	const actor = (
		id: string,
		companyId: string | null,
		isAdmin = true,
		branchId: number | null = null
	) => ({
		id,
		companyId,
		isAdmin,
		branchId,
		name: id,
		email: `${id}@example.test`,
		role: isAdmin ? "super_administrator" : "accountant",
		isSuspended: false,
		lockedAt: null,
		mustChangePassword: false,
	})
	const invoice = async (id = 1, overrides: Record<string, unknown> = {}) => {
		const row = {
			id,
			companyId: "company-a",
			branchId: 1,
			customerId: 1,
			receiptNo: String(id).padStart(6, "0"),
			invoiceNo: String(id).padStart(6, "0"),
			transactionNo: `TXN-${id}`,
			documentType: "service_invoice",
			salesType: "credit",
			recordOrigin: "system_issued",
			evidenceType: null,
			historicalFactsConfirmed: false,
			historicalReceivableConfirmed: false,
			transactionDate: new Date("2025-01-01T16:00:00Z"),
			dueDate: null,
			status: "posted",
			postedAt: new Date("2025-01-02T01:00:00Z"),
			canonicalJournalEntryId: id + 1000,
			netAmount: "100.00",
			amountPaid: "0.00",
			balanceDue: "100.00",
			createdAt: new Date("2025-01-02T01:00:00Z"),
			updatedAt: new Date("2025-01-02T01:00:00Z"),
			...overrides,
		}
		await db.insert(salesInvoices).values(row as never)
		await db.insert(glJournalEntries).values({
			id: id + 1000,
			companyId: row.companyId,
			branchId: row.branchId,
			status: "Posted",
			sourceModule: "sales-invoice",
			sourceDocumentType: "sales_invoice",
			sourceDocumentId: String(id),
		} as never)
		return row
	}
	const line = async (id = 1, invoiceId = 1) =>
		db.insert(salesInvoiceLines).values({
			id,
			salesInvoiceId: invoiceId,
			lineNo: id,
			unit: "PCS",
			description: `Recorded line ${id}`,
			quantity: "1",
			unitPrice: "100.00",
			discountAmount: "0.00",
			outputVatAmount: "0.00",
			grossAmount: "100.00",
			netAmount: "100.00",
			vatInclusive: false,
			taxType: "non_vat",
		} as never)
	const payment = async (id = 1, invoiceId = 1, amount = "100.00", status = "posted") =>
		db.insert(salesPayments).values({
			id,
			salesInvoiceId: invoiceId,
			paymentMethod: "cash",
			amount,
			status,
			referenceNo: `REC-${id}`,
			receivedAt: new Date("2025-01-02T01:00:00Z"),
		} as never)
	const adjustment = async (
		kind: "return" | "refund",
		id: number,
		amount: string,
		overrides: Record<string, unknown> = {}
	) => {
		const common = {
			id,
			salesInvoiceId: 1,
			reason: "Recorded adjustment",
			reversalJournalEntryId: id + 2000,
			...overrides,
		}
		if (kind === "return")
			await db.insert(salesReturns).values({
				...common,
				returnAmount: amount,
				returnedAt: new Date("2025-01-03T00:00:00Z"),
				...overrides,
			} as never)
		else
			await db.insert(refundTransactions).values({
				...common,
				refundAmount: amount,
				refundedAt: new Date("2025-01-03T00:00:00Z"),
				...overrides,
			} as never)
	}
	beforeAll(async () => {
		directory = mkdtempSync(join(realpathSync(tmpdir()), "canonical-ar-"))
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
				`CREATE TABLE ${quote(config.name)} (${config.columns.map(column => `${quote(column.name)} ${column.enumValues ? "text" : column.getSQLType()}${column.primary ? " PRIMARY KEY" : ""}`).join(",")})`
			)
		}
		service = new AccountsReceivableService()
	})
	afterAll(async () => {
		await pool?.end()
		if (started) run("pg_ctl", ["-D", join(directory, "data"), "-m", "immediate", "-w", "stop"])
		if (directory) rmSync(directory, { recursive: true, force: true })
	})
	beforeEach(async () => {
		delete process.env.PLATFORM_ADMIN_USER_IDS
		await pool.query(
			`TRUNCATE ${tables.map(table => quote(getTableConfig(table as PgTable).name)).join(",")} RESTART IDENTITY`
		)
		await db
			.insert(users)
			.values([
				actor("admin-a", "company-a"),
				actor("admin-b", "company-b"),
				actor("accountant-a", "company-a", false, 1),
				actor("unassigned", null),
			] as never)
		await db.insert(branches).values([
			{ id: 1, companyId: "company-a" },
			{ id: 2, companyId: "company-a" },
			{ id: 3, companyId: "company-b" },
		] as never)
		await db.insert(customers).values([
			{
				id: 1,
				companyId: "company-a",
				name: "Current Customer",
				tin: "current-tin",
				address: "Current address",
			},
			{
				id: 2,
				companyId: "company-b",
				name: "Foreign Customer",
				tin: "private-tin",
				address: "Foreign address",
			},
		] as never)
		await db
			.insert(userPageAccess)
			.values({ userId: "accountant-a", routePath: "/accounting/accounts-receivable" } as never)
	})
	it("lists one canonical invoice with multiple lines/collections without legacy tables or duplicate records", async () => {
		await invoice(1, { amountPaid: "30.00", balanceDue: "70.00", status: "partially_paid" })
		await line(1)
		await line(2)
		await payment(1, 1, "10.00")
		await payment(2, 1, "20.00")
		const rows = await service.list({}, "admin-a")
		expect(rows).toHaveLength(1)
		expect(ArInvoiceSchema.parse(rows[0])).toMatchObject({
			id: 1,
			invoiceNo: "000001",
			amountPaid: "30.00",
			balanceDue: "70.00",
			receivableStatus: "Partially Paid",
			transactionDate: "2025-01-02",
		})
		expect(rows[0]?.lineItems).toHaveLength(2)
		expect(rows[0]?.payments).toHaveLength(2)
		expect(
			(await pool.query("SELECT to_regclass('public.ar_invoices') AS legacy")).rows[0].legacy
		).toBeNull()
		expect((service as any).create).toBeUndefined()
		expect((service as any).recordPayment).toBeUndefined()
	})
	it("isolates invoice and child records by fresh company and denies foreign detail/customer/branch filters", async () => {
		await invoice()
		await line()
		await payment()
		await invoice(2, { companyId: "company-b", branchId: 3, customerId: 2 })
		await line(2, 2)
		await payment(2, 2)
		expect((await service.list({}, "admin-a")).map(row => row.id)).toEqual([1])
		expect((await service.list({}, "admin-b")).map(row => row.id)).toEqual([2])
		await expect(service.get(2, "admin-a")).rejects.toThrow("not found")
		await expect(service.get(0, "admin-a")).rejects.toThrow("canonical sales invoice ID")
		await expect(service.list({ customerId: 2 }, "admin-a")).rejects.toThrow("Customer not found")
		await expect(service.list({ branchId: 3 }, "admin-a")).rejects.toThrow("Branch not found")
	})
	it("restricts assigned accountants to their branch and requires the AR page grant", async () => {
		await invoice()
		await invoice(2, { branchId: 2 })
		await invoice(3, { branchId: null })
		expect((await service.list({}, "accountant-a")).map(row => row.id)).toEqual([1])
		await expect(service.list({ branchId: 2 }, "accountant-a")).rejects.toThrow(
			"Branch access denied"
		)
		await db.delete(userPageAccess).where(eq(userPageAccess.userId, "accountant-a"))
		await expect(service.list({}, "accountant-a")).rejects.toThrow("not enabled")
	})
	it.each(["missing", "unassigned", "suspended", "locked", "password"])(
		"denies %s actors before returning company data",
		async kind => {
			await invoice()
			if (kind === "suspended")
				await db.update(users).set({ isSuspended: true }).where(eq(users.id, "admin-a"))
			if (kind === "locked")
				await db.update(users).set({ lockedAt: new Date() }).where(eq(users.id, "admin-a"))
			if (kind === "password")
				await db.update(users).set({ mustChangePassword: true }).where(eq(users.id, "admin-a"))
			const actorId =
				kind === "missing" ? undefined : kind === "unassigned" ? "unassigned" : "admin-a"
			await expect(service.list({}, actorId)).rejects.toThrow()
		}
	)
	it("excludes drafts, unissued statuses, missing/foreign canonical posting and unconfirmed historical facts", async () => {
		const variants: Record<string, unknown>[] = [
			{ status: "draft" },
			{ status: "voided" },
			{ status: "cancelled" },
			{ status: "refunded" },
			{ postedAt: null },
			{ invoiceNo: "", receiptNo: "" },
			{ canonicalJournalEntryId: null },
			{ recordOrigin: "historical", evidenceType: "client_ledger_extract" },
			{
				recordOrigin: "historical",
				evidenceType: "original_invoice",
				historicalFactsConfirmed: true,
				historicalReceivableConfirmed: false,
			},
		]
		for (let index = 0; index < variants.length; index++) await invoice(index + 1, variants[index])
		await invoice(50)
		await db
			.update(glJournalEntries)
			.set({ companyId: "company-b" })
			.where(eq(glJournalEntries.id, 1050))
		await invoice(51)
		await db
			.update(glJournalEntries)
			.set({ sourceDocumentId: "other" })
			.where(eq(glJournalEntries.id, 1051))
		expect(await service.list({}, "admin-a")).toEqual([])
		expect(
			(await service.getAgingReport({}, "admin-a")).every(
				row => row.count === 0 && row.totalOutstanding === "0.00"
			)
		).toBe(true)
	})
	it("uses reviewed historical customer/date facts without filling unknown TIN/address from today's directory", async () => {
		await invoice(1, {
			recordOrigin: "historical",
			evidenceType: "original_invoice",
			historicalFactsConfirmed: true,
			historicalReceivableConfirmed: true,
			sourceCustomerName: "Original Customer",
			sourceCustomerTin: null,
			sourceCustomerAddress: null,
			sourceReference: "original source scan",
		})
		expect(await service.get(1, "admin-a")).toMatchObject({
			customerName: "Original Customer",
			customerTin: null,
			customerAddress: null,
			transactionDate: "2025-01-02",
			sourceReference: "original source scan",
		})
	})
	it("returns recorded VAT and NON-VAT amounts without recalculating today's tax or price basis", async () => {
		await invoice(1, { netAmount: "1120.00", balanceDue: "1120.00" })
		await line()
		await db
			.update(salesInvoiceLines)
			.set({
				taxType: "vatable",
				vatInclusive: false,
				unitPrice: "1000.00",
				grossAmount: "1000.00",
				netAmount: "1000.00",
				outputVatAmount: "120.00",
			})
			.where(eq(salesInvoiceLines.id, 1))
		await invoice(2, { netAmount: "1120.00", balanceDue: "1120.00" })
		await line(2, 2)
		await db
			.update(salesInvoiceLines)
			.set({ unitPrice: "1120.00", grossAmount: "1120.00", netAmount: "1120.00" })
			.where(eq(salesInvoiceLines.id, 2))
		expect(await service.get(1, "admin-a")).toMatchObject({
			netAmount: "1120.00",
			balanceDue: "1120.00",
			lineItems: [
				expect.objectContaining({
					netAmount: "1000.00",
					vatAmount: "120.00",
					taxType: "vatable",
					vatInclusive: false,
				}),
			],
		})
		expect(await service.get(2, "admin-a")).toMatchObject({
			netAmount: "1120.00",
			balanceDue: "1120.00",
			lineItems: [
				expect.objectContaining({ netAmount: "1120.00", vatAmount: "0.00", taxType: "non_vat" }),
			],
		})
	})
	it("counts a posted return and its settlement refund once without recalculating collections from receipt rows", async () => {
		await invoice(1, { status: "paid", amountPaid: "60.00", balanceDue: "0.00" })
		await payment()
		await adjustment("refund", 10, "40.00")
		await adjustment("return", 11, "40.00", { linkedRefundId: 10 })
		expect(await service.get(1, "admin-a")).toMatchObject({
			netAmount: "100.00",
			amountPaid: "60.00",
			adjustmentAmount: "40.00",
			effectiveAmount: "60.00",
			balanceDue: "0.00",
			customerCreditAmount: "0.00",
			paymentStatus: "paid",
		})
		expect((await service.getAgingReport({}, "admin-a")).every(row => row.count === 0)).toBe(true)
	})
	it("retains customer credit after a paid return until its cash settlement is posted", async () => {
		await invoice(1, { status: "paid", amountPaid: "100.00", balanceDue: "0.00" })
		await adjustment("return", 11, "40.00", { linkedRefundId: 10 })
		await adjustment("refund", 10, "40.00", {
			refundedAt: new Date(0),
			reversalJournalEntryId: null,
		})
		expect(await service.get(1, "admin-a")).toMatchObject({
			effectiveAmount: "60.00",
			balanceDue: "0.00",
			customerCreditAmount: "40.00",
		})
	})
	it("counts standalone posted refunds, ignores pending/rejected adjustments, and preserves payment reversal details", async () => {
		await invoice(1, { amountPaid: "80.00", balanceDue: "0.00", status: "paid" })
		await adjustment("refund", 10, "20.00")
		await adjustment("return", 11, "60.00", {
			returnedAt: new Date(0),
			reversalJournalEntryId: null,
		})
		await adjustment("return", 12, "60.00", { reason: "[REJECTED] not applicable" })
		await payment(1)
		await payment(2, 1, "-20.00", "refund")
		expect(await service.get(1, "admin-a")).toMatchObject({
			adjustmentAmount: "20.00",
			effectiveAmount: "80.00",
			amountPaid: "80.00",
			balanceDue: "0.00",
			payments: expect.arrayContaining([
				expect.objectContaining({ amount: "-20.00", status: "refund" }),
			]),
		})
	})
	it("ages only the remaining canonical balance in Manila days and keeps unknown due dates Current", async () => {
		const dueDate = parsePhilippineBusinessDate(
			philippineDateOnly(new Date(Date.now() - 30 * 86_400_000)),
			"Due",
			new Date(),
			true
		)
		await invoice(1, {
			dueDate,
			amountPaid: "20.00",
			balanceDue: "40.00",
			status: "partially_paid",
		})
		await adjustment("return", 11, "40.00")
		await invoice(2)
		const row = await service.get(1, "admin-a")
		expect(row).toMatchObject({
			adjustmentAmount: "40.00",
			balanceDue: "40.00",
			daysOverdue: 30,
			agingBucket: "1-30 Days",
			receivableStatus: "Overdue",
		})
		expect(await service.get(2, "admin-a")).toMatchObject({
			dueDate: null,
			daysOverdue: 0,
			agingBucket: "Current",
		})
		const aging = await service.getAgingReport({ receivableStatus: "Overdue" }, "admin-a")
		expect(aging.find(bucket => bucket.bucket === "1-30 Days")).toMatchObject({
			count: 1,
			totalOutstanding: "40.00",
		})
		expect(
			await service.list(
				{ dateFrom: "2025-01-02", dateTo: "2025-01-02", search: "TXN-1" },
				"admin-a"
			)
		).toHaveLength(1)
		await expect(
			service.list({ dateFrom: "2025-01-03", dateTo: "2025-01-02" }, "admin-a")
		).rejects.toThrow("start date")
	})
	it("preserves exact persisted cents and performs no writes while listing, viewing or aging", async () => {
		await invoice(1, { netAmount: "99999999999999.99", balanceDue: "99999999999999.99" })
		const snapshot = async () =>
			Promise.all(
				tables.map(
					async table =>
						(
							await pool.query(
								`SELECT md5(coalesce(jsonb_agg(to_jsonb(t))::text,'[]')) AS hash FROM ${quote(getTableConfig(table as PgTable).name)} t`
							)
						).rows
				)
			)
		const before = await snapshot()
		expect((await service.get(1, "admin-a")).balanceDue).toBe("99999999999999.99")
		await service.list({}, "admin-a")
		await service.getAgingReport({}, "admin-a")
		expect(await snapshot()).toEqual(before)
	})
})
