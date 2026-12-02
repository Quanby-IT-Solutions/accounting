import { ForbiddenException, NotFoundException, UnauthorizedException } from "@nestjs/common"
import { spawnSync } from "node:child_process"
import { mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { eq } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core"
import { Pool } from "pg"

import { createDBClient } from "@repo/db/client"
import {
	adjustmentDocuments,
	auditLogs,
	branches,
	chartOfAccounts,
	customers,
	glJournalEntries,
	looseleafSourceDocuments,
	posTerminals,
	refundTransactions,
	salesInvoiceLines,
	salesInvoices,
	salesReturns,
	userPageAccess,
	users,
} from "@repo/db/schema"

import { createPostedAdjustmentDocument } from "@/modules/v1/adjustment-documents/adjustment-document.factory"
import { SalesReturnsService } from "@/modules/v1/sales-returns/sales-returns.service"

import { RefundTransactionsService } from "./refund-transactions.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/contracts", () => ({
	ACCOUNTANT_APP_ROUTE_PATHS: ["/accounting/sales-invoice"],
	COMPANY_ADMIN_APP_ROUTE_PATHS: ["/accounting/sales-invoice"],
	CORE_APP_ROUTE_PATHS: ["/accounting/sales-invoice"],
	isRouteAllowedByUser: (route: string, grants: string[]) => grants.includes(route),
}))
jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
jest.mock("@/modules/v1/adjustment-documents/adjustment-document.factory", () => ({
	createPostedAdjustmentDocument: jest.fn(),
}))

// LEGACY OPTIONAL SUITE: NOT RUN for QEI-010. Standalone-refund success fixtures
// still need modernization with posted linked credit memos and posted tender evidence.
// Use the DB-free invoice-credit/refund settlement tests for current QEI-010 validation.
// Explicit opt-in, private Unix socket only. No application connection or records.
const postgresBin = process.env.REFUND_SECURITY_TEST_POSTGRES_BIN
const integration = postgresBin ? describe : describe.skip
const tables = [
	users,
	userPageAccess,
	salesInvoices,
	refundTransactions,
	salesReturns,
	salesInvoiceLines,
	customers,
	branches,
	posTerminals,
	glJournalEntries,
	adjustmentDocuments,
	looseleafSourceDocuments,
	auditLogs,
	chartOfAccounts,
]
const quote = (value: string) => `"${value.replaceAll('"', '""')}"`

integration("refund tenant authorization with real PostgreSQL predicates", () => {
	let directory: string
	let pool: Pool
	let db: ReturnType<typeof drizzle>
	let service: RefundTransactionsService
	let started = false
	const archive = { captureInvoice: jest.fn() }
	const canonical = { postWithinTransaction: jest.fn() }
	const run = (command: string, args: string[]) => {
		const result = spawnSync(join(postgresBin!, command), args, { encoding: "utf8" })
		if (result.status !== 0) throw new Error(result.stderr || result.stdout)
	}
	const actor = (id: string, companyId: string | null, overrides = {}) => ({
		id,
		companyId,
		branchId: 1,
		name: id,
		email: `${id}@example.test`,
		role: "accountant" as const,
		isAdmin: false,
		isSuspended: false,
		lockedAt: null,
		mustChangePassword: false,
		...overrides,
	})
	const invoice = (id: number, companyId = "company-a", branchId: number | null = 1) => ({
		id,
		companyId,
		branchId,
		terminalId: null,
		customerId: null,
		receiptNo: `INV-${id}`,
		invoiceNo: `INV-${id}`,
		transactionNo: `TX-${id}`,
		status: "paid" as const,
		netAmount: "100.00",
		amountPaid: "100.00",
		balanceDue: "0.00",
		outputVatAmount: "0.00",
		grossAmount: "100.00",
		vatableAmount: "0.00",
		zeroRatedAmount: "0.00",
		vatExemptAmount: "100.00",
		transactionDate: new Date(),
		canonicalJournalEntryId: null,
	})
	const refund = (id: number, salesInvoiceId: number, overrides = {}) => ({
		id,
		salesInvoiceId,
		refundNo: `RF-${id}`,
		refundMethod: "cash" as const,
		reason: "Customer refund",
		refundAmount: "20.00",
		outputVatAmount: "0.00",
		processedById: "actor-a",
		approvedById: null,
		refundedAt: new Date(0),
		createdAt: new Date(),
		reversalJournalEntryId: null,
		...overrides,
	})
	const request = (overrides = {}) => ({
		salesInvoiceId: 1,
		refundReason: "Customer refund",
		refundMethod: "cash" as const,
		refundAmount: 20,
		...overrides,
	})
	const snapshot = async () => {
		const result: Record<string, unknown> = {}
		for (const table of [
			refundTransactions,
			salesInvoices,
			glJournalEntries,
			auditLogs,
			looseleafSourceDocuments,
			adjustmentDocuments,
		]) {
			const name = getTableConfig(table).name
			result[name] = (await pool.query(`SELECT * FROM ${quote(name)} ORDER BY id`)).rows
		}
		return result
	}
	const noFinancialSideEffects = () => {
		expect(canonical.postWithinTransaction).not.toHaveBeenCalled()
		expect(archive.captureInvoice).not.toHaveBeenCalled()
		expect(createPostedAdjustmentDocument).not.toHaveBeenCalled()
	}

	beforeAll(async () => {
		directory = mkdtempSync(join(realpathSync(tmpdir()), "refund-security-"))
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
		// Use the production column names/types. Foreign key graphs and enums are
		// unnecessary here; adversarial legacy links deliberately cross companies.
		for (const table of tables) {
			const config = getTableConfig(table as PgTable)
			const columns = config.columns.map(
				column =>
					`${quote(column.name)} ${column.enumValues ? "text" : column.getSQLType()}${column.primary ? " PRIMARY KEY" : ""}`
			)
			await pool.query(`CREATE TABLE ${quote(config.name)} (${columns.join(",")})`)
		}
		service = new RefundTransactionsService(canonical as never, archive as never)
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
		await db
			.insert(users)
			.values([
				actor("actor-a", "company-a"),
				actor("actor-b", "company-b", { branchId: 3 }),
				actor("admin-a", "company-a", { role: "super_administrator", isAdmin: true }),
				actor("legacy-admin", "company-a", { role: "super_administrator" }),
				actor("reader", "company-a", { role: "cashier" }),
				actor("unassigned", null),
				actor("suspended", "company-a", { isSuspended: true }),
				actor("locked", "company-a", { lockedAt: new Date() }),
			])
		await db.insert(userPageAccess).values(
			["actor-a", "reader", "legacy-admin"].map(userId => ({
				userId,
				routePath: "/accounting/sales-invoice",
			}))
		)
		await db.insert(branches).values([
			{ id: 1, companyId: "company-a", name: "A1" },
			{ id: 2, companyId: "company-a", name: "A2" },
			{ id: 3, companyId: "company-b", name: "B" },
		] as never)
		await db
			.insert(salesInvoices)
			.values([invoice(1), invoice(2, "company-a", 2), invoice(3, "company-b", 3)])
		await db.insert(refundTransactions).values([refund(1, 1), refund(2, 2), refund(3, 3)])
		await db.insert(chartOfAccounts).values([
			{
				id: 1,
				companyId: "company-a",
				accountCode: "4020",
				isActive: true,
				isPostingAccount: true,
			},
			{
				id: 2,
				companyId: "company-a",
				accountCode: "1010",
				isActive: true,
				isPostingAccount: true,
			},
		] as never)
		let nextJournalId = 100
		canonical.postWithinTransaction.mockImplementation(async (tx, input) => {
			const [journal] = await tx
				.insert(glJournalEntries)
				.values({
					...input,
					id: nextJournalId++,
					status: "Posted",
					referenceNo: "JE-100",
					sourceDocumentId: input.sourceDocumentId,
				})
				.returning()
			return { journalEntryId: journal.id }
		})
		archive.captureInvoice.mockResolvedValue(undefined)
		jest.mocked(createPostedAdjustmentDocument).mockResolvedValue({ id: 1, documentNo: "ADJ-1" })
	})

	it("lists only the assigned company and branch; a verified company admin can list both own branches", async () => {
		expect((await service.list({}, "actor-a")).map(row => row.id)).toEqual([1])
		expect((await service.list({}, "admin-a")).map(row => row.id)).toEqual([2, 1])
		await expect(service.list({ salesInvoiceId: 3 }, "actor-a")).rejects.toBeInstanceOf(
			NotFoundException
		)
		await expect(service.get(3, "actor-a")).rejects.toBeInstanceOf(NotFoundException)
	})
	it.each([2, 3])(
		"denies every mutation of inaccessible refund %i before writes, journals or archive intent",
		async id => {
			const before = await snapshot()
			const operations = [
				() => service.request(request({ salesInvoiceId: id }), "actor-a"),
				() => service.update({ id, refundReason: "Spoof" }, "actor-a"),
				() => service.approve({ id, approvedById: "actor-b" }, "actor-a"),
				() => service.reject({ id, rejectedById: "actor-b" }, "actor-a"),
				() => service.post({ id, postedById: "actor-b" }, "actor-a"),
			]
			for (const operation of operations)
				await expect(operation()).rejects.toBeInstanceOf(NotFoundException)
			expect(await snapshot()).toEqual(before)
			noFinancialSideEffects()
		}
	)
	it.each(["unassigned", "suspended", "locked", "reader", "legacy-admin", "missing"])(
		"rejects unavailable or read-only actor %s on every write",
		async id => {
			const before = await snapshot()
			for (const operation of [
				() => service.request(request(), id),
				() => service.update({ id: 1 }, id),
				() => service.approve({ id: 1 }, id),
				() => service.reject({ id: 1 }, id),
				() => service.post({ id: 1 }, id),
			])
				await expect(operation()).rejects.toBeInstanceOf(
					id === "suspended" || id === "locked" || id === "missing"
						? UnauthorizedException
						: ForbiddenException
				)
			expect(await snapshot()).toEqual(before)
			noFinancialSideEffects()
		}
	)
	it("requires the invoice page grant and reevaluates the current company assignment inside transactions", async () => {
		await db.delete(userPageAccess).where(eq(userPageAccess.userId, "actor-a"))
		await expect(service.request(request(), "actor-a")).rejects.toBeInstanceOf(ForbiddenException)
		await db
			.insert(userPageAccess)
			.values({ userId: "actor-a", routePath: "/accounting/sales-invoice" })
		const original = db.transaction.bind(db)
		const transaction = jest.spyOn(db, "transaction").mockImplementationOnce(async operation => {
			await db
				.update(users)
				.set({ companyId: "company-b", branchId: 3 })
				.where(eq(users.id, "actor-a"))
			return original(operation as never)
		})
		await expect(service.post({ id: 1 }, "actor-a")).rejects.toBeInstanceOf(NotFoundException)
		transaction.mockRestore()
		noFinancialSideEffects()
	})
	it("uses authenticated actor IDs for request, approval, rejection, posting and evidence", async () => {
		// ID sequence is advanced because initial rows intentionally use explicit IDs.
		await pool.query("SELECT setval('refund_transactions_id_seq', 10)")
		const created = await service.request(request({ requestedById: "actor-b" }), "actor-a")
		expect(created).toMatchObject({ requestedById: "actor-a", approvedById: "actor-a" })
		await service.approve({ id: 1, approvedById: "actor-b" }, "actor-a")
		await service.reject({ id: created.id, rejectedById: "actor-b" }, "actor-a")
		const posted = await service.post({ id: 1, postedById: "actor-b" }, "actor-a")
		expect(posted).toMatchObject({ approvalStatus: "posted", reversalJournalEntryId: 100 })
		expect(canonical.postWithinTransaction).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({ companyId: "company-a", branchId: 1, postedById: "actor-a" })
		)
		expect(archive.captureInvoice).toHaveBeenCalledWith(
			expect.anything(),
			1,
			"invoice_refunded",
			"actor-a"
		)
		expect(createPostedAdjustmentDocument).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({ issuedById: "actor-a" })
		)
		expect(
			(await db.select().from(auditLogs)).every(
				row => row.userId === "actor-a" && row.companyId === "company-a"
			)
		).toBe(true)
	})
	it("allows an own-company pending update and persists its audit author", async () => {
		await service.update({ id: 1, refundReason: "Corrected", refundAmount: 30 }, "actor-a")
		expect(await service.get(1, "actor-a")).toMatchObject({
			refundReason: "Corrected",
			refundAmount: "30.00",
			refundableBalance: "70.00",
		})
	})
	it("rejects a linked return from another invoice and a return pointing at another invoice's line", async () => {
		await db.insert(salesInvoiceLines).values([{ id: 7, salesInvoiceId: 3 } as never])
		await db.insert(salesReturns).values([
			{ id: 1, salesInvoiceId: 3, returnNo: "B-RETURN" },
			{ id: 2, salesInvoiceId: 1, salesInvoiceLineId: 7, returnNo: "CORRUPT-RETURN" },
		] as never)
		const before = await snapshot()
		await expect(
			service.request(request({ linkedReturnRef: "B-RETURN" }), "actor-a")
		).rejects.toBeInstanceOf(NotFoundException)
		await expect(
			service.update({ id: 1, linkedReturnRef: "CORRUPT-RETURN" }, "actor-a")
		).rejects.toBeInstanceOf(NotFoundException)
		expect(await snapshot()).toEqual(before)
		noFinancialSideEffects()
	})
	it.each([
		"invoice-journal",
		"refund-journal",
		"customer",
		"branch",
		"terminal",
		"source-book",
		"adjustment-evidence",
	])("blocks corrupt foreign %s links before canonical posting or archive", async kind => {
		if (kind.includes("journal")) {
			await db.insert(glJournalEntries).values({
				id: 9,
				companyId: "company-b",
				branchId: 3,
				status: "Posted",
				sourceModule: "sales-invoice",
				sourceDocumentId: "1",
			} as never)
			if (kind === "invoice-journal")
				await db
					.update(salesInvoices)
					.set({ canonicalJournalEntryId: 9 })
					.where(eq(salesInvoices.id, 1))
			else
				await db
					.update(refundTransactions)
					.set({ reversalJournalEntryId: 9 })
					.where(eq(refundTransactions.id, 1))
		} else if (kind === "customer") {
			await db
				.insert(customers)
				.values({ id: 9, companyId: "company-b", name: "Foreign customer" } as never)
			await db.update(salesInvoices).set({ customerId: 9 }).where(eq(salesInvoices.id, 1))
		} else if (kind === "branch") {
			await db.update(branches).set({ companyId: "company-b" }).where(eq(branches.id, 1))
		} else if (kind === "terminal") {
			await db.insert(posTerminals).values({ id: 9, branchId: 3 } as never)
			await db.update(salesInvoices).set({ terminalId: 9 }).where(eq(salesInvoices.id, 1))
		} else if (kind === "adjustment-evidence") {
			await db.insert(adjustmentDocuments).values({
				companyId: "company-b",
				branchId: 3,
				sourceModule: "refund-transactions",
				sourceRecordId: "1",
				originalSalesInvoiceId: 3,
			} as never)
		} else {
			await db.insert(looseleafSourceDocuments).values({
				companyId: "company-b",
				branchId: 3,
				sourceModule: "refund-transactions",
				sourceRecordId: "1",
			} as never)
		}
		const before = await snapshot()
		await expect(service.post({ id: 1 }, "actor-a")).rejects.toBeInstanceOf(NotFoundException)
		expect(await snapshot()).toEqual(before)
		noFinancialSideEffects()
	})
	it("keeps sequential partial refunds within the already reduced payment balance", async () => {
		await db.insert(glJournalEntries).values({
			id: 90,
			companyId: "company-a",
			branchId: 1,
			status: "Posted",
			sourceModule: "refund-transactions",
			sourceDocumentId: "1",
		} as never)
		await db
			.update(refundTransactions)
			.set({ refundedAt: new Date(), reversalJournalEntryId: 90 })
			.where(eq(refundTransactions.id, 1))
		await db.update(salesInvoices).set({ amountPaid: "80.00" }).where(eq(salesInvoices.id, 1))
		await pool.query("SELECT setval('refund_transactions_id_seq', 10)")
		const created = await service.request(request({ refundAmount: 30 }), "actor-a")
		expect(created.refundableBalance).toBe("50.00")
		await expect(service.request(request({ refundAmount: 51 }), "actor-a")).rejects.toThrow(
			"exceeds refundable balance"
		)
		await service.post({ id: created.id }, "actor-a")
		expect(
			(await db.select().from(salesInvoices).where(eq(salesInvoices.id, 1)))[0]?.amountPaid
		).toBe("50.00")
		expect((await service.get(created.id, "actor-a")).refundableBalance).toBe("50.00")
	})
	it("serializes concurrent refund requests under the invoice lock", async () => {
		await pool.query("SELECT setval('refund_transactions_id_seq', 10)")
		const results = await Promise.allSettled([
			service.request(request({ refundAmount: 50 }), "actor-a"),
			service.request(request({ refundAmount: 50 }), "actor-a"),
		])
		expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1)
		expect(results.filter(result => result.status === "rejected")).toHaveLength(1)
		expect((await service.list({}, "actor-a")).map(row => row.refundableBalance)).toEqual([
			"30.00",
			"30.00",
		])
	})

	it.each(["request", "update", "post"])(
		"rejects positive %s VAT on a zero-VAT invoice before writes or posting",
		async method => {
			await db
				.update(salesInvoices)
				.set({ sellerVatRegistrationType: "non_vat" })
				.where(eq(salesInvoices.id, 1))
			if (method === "post")
				await db
					.update(refundTransactions)
					.set({ outputVatAmount: "1.00" })
					.where(eq(refundTransactions.id, 1))
			const before = await snapshot()
			const operation =
				method === "request"
					? service.request(request({ outputVatAmount: 1 }), "actor-a")
					: method === "update"
						? service.update({ id: 1, outputVatAmount: 1 }, "actor-a")
						: service.post({ id: 1 }, "actor-a")
			await expect(operation).rejects.toThrow("remaining recorded VAT")
			expect(await snapshot()).toEqual(before)
			noFinancialSideEffects()
		}
	)
	it("rejects refund VAT greater than the refund value", async () => {
		await db.update(salesInvoices).set({ outputVatAmount: "12.00" }).where(eq(salesInvoices.id, 1))
		await expect(
			service.request(request({ refundAmount: 10, outputVatAmount: 11 }), "actor-a")
		).rejects.toThrow("between zero and the refund amount")
		noFinancialSideEffects()
	})
	it("reserves VAT across unposted requests and frees a rejected reservation", async () => {
		await db.update(salesInvoices).set({ outputVatAmount: "12.00" }).where(eq(salesInvoices.id, 1))
		await db
			.update(refundTransactions)
			.set({ outputVatAmount: "8.00" })
			.where(eq(refundTransactions.id, 1))
		await pool.query("SELECT setval('refund_transactions_id_seq', 10)")
		await expect(service.request(request({ outputVatAmount: 5 }), "actor-a")).rejects.toThrow(
			"remaining recorded VAT"
		)
		await service.reject({ id: 1 }, "actor-a")
		const created = await service.request(request({ outputVatAmount: 5 }), "actor-a")
		expect(created.outputVatAmount).toBe("5.00")
	})
	it("scales the existing VAT allocation when a pending refund amount changes", async () => {
		await db
			.update(salesInvoices)
			.set({ outputVatAmount: "12.00", sellerVatRegistrationType: "vat" })
			.where(eq(salesInvoices.id, 1))
		await db
			.update(refundTransactions)
			.set({ outputVatAmount: "6.00" })
			.where(eq(refundTransactions.id, 1))
		const updated = await service.update({ id: 1, refundAmount: 10 }, "actor-a")
		expect(updated).toMatchObject({ refundAmount: "10.00", outputVatAmount: "3.00" })
		await db.insert(chartOfAccounts).values({
			id: 3,
			companyId: "company-a",
			accountCode: "2100",
			isActive: true,
			isPostingAccount: true,
		} as never)
		await service.post({ id: 1 }, "actor-a")
		expect(canonical.postWithinTransaction).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({
				lines: expect.arrayContaining([
					expect.objectContaining({ debit: 3, credit: 0, memo: "Output VAT reversal" }),
				]),
			})
		)
		expect(createPostedAdjustmentDocument).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({ outputVatAmount: "3.00" })
		)
	})
	it("preserves an explicit zero-VAT allocation when reducing a mixed invoice refund", async () => {
		await db.update(salesInvoices).set({ outputVatAmount: "12.00" }).where(eq(salesInvoices.id, 1))
		const updated = await service.update({ id: 1, refundAmount: 10 }, "actor-a")
		expect(updated.outputVatAmount).toBe("0.00")
	})
	it("rechecks recorded VAT already refunded before posting a stale request", async () => {
		await db
			.update(salesInvoices)
			.set({ outputVatAmount: "12.00", sellerVatRegistrationType: "vat" })
			.where(eq(salesInvoices.id, 1))
		await db
			.update(refundTransactions)
			.set({ outputVatAmount: "6.00" })
			.where(eq(refundTransactions.id, 1))
		await db.insert(refundTransactions).values(
			refund(10, 1, {
				outputVatAmount: "8.00",
				refundedAt: new Date(),
				reversalJournalEntryId: 90,
			})
		)
		const before = await snapshot()
		await expect(service.post({ id: 1 }, "actor-a")).rejects.toThrow("remaining recorded VAT")
		expect(await snapshot()).toEqual(before)
		noFinancialSideEffects()
	})
	it("serializes VAT reservations independently of the available cash refund balance", async () => {
		await db.update(salesInvoices).set({ outputVatAmount: "12.00" }).where(eq(salesInvoices.id, 1))
		await pool.query("SELECT setval('refund_transactions_id_seq', 10)")
		const results = await Promise.allSettled([
			service.request(request({ outputVatAmount: 7 }), "actor-a"),
			service.request(request({ outputVatAmount: 7 }), "actor-a"),
		])
		expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1)
		expect(results.filter(result => result.status === "rejected")).toHaveLength(1)
		expect(
			(
				await db.select().from(refundTransactions).where(eq(refundTransactions.salesInvoiceId, 1))
			).reduce((total, row) => total + Number(row.outputVatAmount), 0)
		).toBe(7)
	})

	async function combinedFixture(amountPaid = 100) {
		await db.delete(refundTransactions).where(eq(refundTransactions.salesInvoiceId, 1))
		await pool.query("SELECT setval('refund_transactions_id_seq', 10)")
		await db
			.insert(userPageAccess)
			.values({ userId: "actor-a", routePath: "/accounting/sales-invoice" })
			.onConflictDoNothing()
		await db.insert(chartOfAccounts).values({
			id: 3,
			companyId: "company-a",
			accountCode: "1100",
			isActive: true,
			isPostingAccount: true,
		} as never)
		await db.insert(salesInvoiceLines).values({
			id: 1,
			salesInvoiceId: 1,
			lineNo: 1,
			quantity: "10.0000",
			netAmount: "100.00",
			grossAmount: "100.00",
			outputVatAmount: "0.00",
			vatInclusive: true,
			description: "Original item",
		} as never)
		await db.insert(glJournalEntries).values({
			id: 20,
			companyId: "company-a",
			branchId: 1,
			status: "Posted",
			sourceModule: "sales-invoice",
			sourceDocumentId: "1",
		} as never)
		await db.insert(looseleafSourceDocuments).values({
			id: 50,
			companyId: "company-a",
			branchId: 1,
			journalKind: "sales_book",
			sourceModule: "sales-invoice",
			sourceRecordId: "1",
			postingStatus: "posted",
			canonicalJournalEntryId: 20,
			partyName: "Original customer",
			taxTreatment: "tax_exempt",
			vatRate: "0.000000",
		} as never)
		await db
			.update(salesInvoices)
			.set({
				canonicalJournalEntryId: 20,
				sellerVatRegistrationType: "non_vat",
				amountPaid: amountPaid.toFixed(2),
				balanceDue: (100 - amountPaid).toFixed(2),
				status: amountPaid === 100 ? "paid" : "partially_paid",
			})
			.where(eq(salesInvoices.id, 1))
		return new SalesReturnsService(canonical as never, archive as never)
	}
	async function postReturn(returns: SalesReturnsService, amount: number, linkedRefundId?: number) {
		const created = await returns.request(
			{
				salesInvoiceId: 1,
				salesInvoiceLineId: 1,
				returnReason: "Return original items",
				quantityReturned: amount / 10,
				returnAmount: amount,
				itemCondition: "good",
				restock: false,
				linkedRefundId,
			},
			"actor-a"
		)
		await returns.approve({ id: created.id }, "actor-a")
		return returns.post({ id: created.id }, "actor-a")
	}
	const postingsByAccount = () => {
		const totals = new Map<number, number>()
		for (const [, input] of canonical.postWithinTransaction.mock.calls) {
			for (const line of input.lines)
				totals.set(
					line.primaryAccountId,
					(totals.get(line.primaryAccountId) ?? 0) + Number(line.debit) - Number(line.credit)
				)
		}
		return totals
	}
	it("reconciles a paid100 sale, return40 and cash refund40 with one sales reversal and zero residual AR", async () => {
		const returns = await combinedFixture()
		const returned = await postReturn(returns, 40)
		const refund = await service.request(
			request({ refundAmount: 40, linkedReturnRef: returned.returnNo }),
			"actor-a"
		)
		expect(refund).toMatchObject({ linkedReturnRef: returned.returnNo, outputVatAmount: "0.00" })
		await service.post({ id: refund.id }, "actor-a")
		const totals = postingsByAccount()
		expect(totals.get(1)).toBe(40) // One revenue reversal.
		expect(totals.get(3)).toBe(0) // Return credit settled through AR.
		expect(totals.get(2)).toBe(-40) // One cash refund.
		expect(await service.get(refund.id, "actor-a")).toMatchObject({
			refundableBalance: "0.00",
			outputVatAmount: "0.00",
			linkedReturnRef: returned.returnNo,
		})
		expect((await db.select().from(salesInvoices).where(eq(salesInvoices.id, 1)))[0]).toMatchObject(
			{ amountPaid: "60.00", balanceDue: "0.00", status: "paid" }
		)
	})
	it("supports a full return linked to a pending refund and settles the full credit once", async () => {
		const returns = await combinedFixture()
		const refund = await service.request(request({ refundAmount: 100 }), "actor-a")
		const returned = await postReturn(returns, 100, refund.id)
		expect((await service.get(refund.id, "actor-a")).linkedReturnRef).toBe(returned.returnNo)
		await service.post({ id: refund.id }, "actor-a")
		expect(postingsByAccount().get(1)).toBe(100)
		expect(postingsByAccount().get(3)).toBe(0)
		expect(postingsByAccount().get(2)).toBe(-100)
		expect((await db.select().from(salesInvoices).where(eq(salesInvoices.id, 1)))[0]).toMatchObject(
			{ amountPaid: "0.00", balanceDue: "0.00", status: "refunded" }
		)
	})
	it("caps paired refunds at actual paid customer credit and keeps an explicit partial remainder", async () => {
		const returns = await combinedFixture(50)
		const returned = await postReturn(returns, 80)
		await expect(
			service.request(request({ refundAmount: 31, linkedReturnRef: returned.returnNo }), "actor-a")
		).rejects.toThrow("exceeds refundable balance")
		await expect(service.request(request({ refundAmount: 10 }), "actor-a")).rejects.toThrow(
			"exceeds refundable balance"
		)
		const refund = await service.request(
			request({ refundAmount: 20, linkedReturnRef: returned.returnNo }),
			"actor-a"
		)
		await service.post({ id: refund.id }, "actor-a")
		expect((await service.get(refund.id, "actor-a")).refundableBalance).toBe("10.00")
		await expect(
			service.request(request({ refundAmount: 10, linkedReturnRef: returned.returnNo }), "actor-a")
		).rejects.toThrow("already has a refund")
		expect((await db.select().from(salesInvoices).where(eq(salesInvoices.id, 1)))[0]).toMatchObject(
			{ amountPaid: "30.00", balanceDue: "0.00" }
		)
	})
	it("does not hydrate an arbitrary unlinked return or settle a pending return", async () => {
		const returns = await combinedFixture()
		const refund = await service.request(request({ refundAmount: 40 }), "actor-a")
		const returned = await returns.request(
			{
				salesInvoiceId: 1,
				salesInvoiceLineId: 1,
				returnReason: "Pending items",
				quantityReturned: 4,
				returnAmount: 40,
				itemCondition: "good",
				restock: false,
			},
			"actor-a"
		)
		expect((await service.get(refund.id, "actor-a")).linkedReturnRef).toBeNull()
		await db
			.update(salesReturns)
			.set({ linkedRefundId: refund.id })
			.where(eq(salesReturns.id, returned.id))
		const before = await snapshot()
		await expect(service.post({ id: refund.id }, "actor-a")).rejects.toThrow(
			"Post the linked sales return"
		)
		expect(await snapshot()).toEqual(before)
		noFinancialSideEffects()
	})

	it("settles a VAT return without a second revenue or VAT reversal", async () => {
		const returns = await combinedFixture()
		await db
			.update(salesInvoices)
			.set({
				netAmount: "112.00",
				amountPaid: "112.00",
				outputVatAmount: "12.00",
				sellerVatRegistrationType: "vat",
				vatableAmount: "100.00",
			})
			.where(eq(salesInvoices.id, 1))
		await db
			.update(salesInvoiceLines)
			.set({ netAmount: "100.00", outputVatAmount: "12.00", vatInclusive: false })
			.where(eq(salesInvoiceLines.id, 1))
		await db.insert(chartOfAccounts).values({
			id: 4,
			companyId: "company-a",
			accountCode: "2100",
			isActive: true,
			isPostingAccount: true,
		} as never)
		const createdReturn = await returns.request(
			{
				salesInvoiceId: 1,
				salesInvoiceLineId: 1,
				returnReason: "VAT items returned",
				quantityReturned: 4,
				returnAmount: 44.8,
				itemCondition: "good",
				restock: false,
			},
			"actor-a"
		)
		await returns.approve({ id: createdReturn.id }, "actor-a")
		const returned = await returns.post({ id: createdReturn.id }, "actor-a")
		expect(returned.outputVatAmount).toBe("4.80")
		const before = await snapshot()
		await expect(
			service.request(
				request({ refundAmount: 44.8, outputVatAmount: 4.8, linkedReturnRef: returned.returnNo }),
				"actor-a"
			)
		).rejects.toThrow("does not reverse VAT again")
		expect(await snapshot()).toEqual(before)
		const refund = await service.request(
			request({ refundAmount: 44.8, linkedReturnRef: returned.returnNo }),
			"actor-a"
		)
		await service.post({ id: refund.id }, "actor-a")
		const totals = postingsByAccount()
		expect(totals.get(1)).toBe(40)
		expect(totals.get(4)).toBe(4.8)
		expect(totals.get(3)).toBe(0)
		expect(totals.get(2)).toBe(-44.8)
	})
	it("denies a corrupt foreign return/refund pairing before any write", async () => {
		await db.insert(salesReturns).values({
			salesInvoiceId: 3,
			returnNo: "FOREIGN-RETURN",
			linkedRefundId: 1,
			reason: "Foreign customer",
		} as never)
		const before = await snapshot()
		await expect(service.post({ id: 1 }, "actor-a")).rejects.toBeInstanceOf(NotFoundException)
		expect(await snapshot()).toEqual(before)
		noFinancialSideEffects()
	})
	it("releases a rejected pending settlement so the same return credit can be requested again", async () => {
		const returns = await combinedFixture()
		const returned = await postReturn(returns, 40)
		const rejected = await service.request(
			request({ refundAmount: 40, linkedReturnRef: returned.returnNo }),
			"actor-a"
		)
		await service.reject({ id: rejected.id }, "actor-a")
		const retried = await service.request(
			request({ refundAmount: 40, linkedReturnRef: returned.returnNo }),
			"actor-a"
		)
		expect(retried.linkedReturnRef).toBe(returned.returnNo)
		expect(retried.id).not.toBe(rejected.id)
	})

	it("rolls back posting and audit changes if archive capture fails", async () => {
		const before = await snapshot()
		archive.captureInvoice.mockRejectedValueOnce(new Error("archive unavailable"))
		await expect(service.post({ id: 1 }, "actor-a")).rejects.toThrow("archive unavailable")
		expect(await snapshot()).toEqual(before)
	})
})
