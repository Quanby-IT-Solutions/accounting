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
	productsServices,
	refundTransactions,
	salesInvoiceLines,
	salesInvoices,
	salesReturns,
	userPageAccess,
	users,
} from "@repo/db/schema"

import * as actorPolicy from "@/common/security/actor-policy"
import { createPostedAdjustmentDocument } from "@/modules/v1/adjustment-documents/adjustment-document.factory"

import { SalesReturnsService } from "./sales-returns.service"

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

// LEGACY OPTIONAL SUITE: NOT RUN for QEI-010. Original VAT/cost posting evidence
// fixtures need modernization before this suite can validate the current credit workflow.
// Current QEI-010 coverage uses the DB-free invoice-credit policy and lifecycle tests.
// Explicit opt-in, private Unix socket only. No application connection or records.
const postgresBin = process.env.RETURN_SECURITY_TEST_POSTGRES_BIN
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
	productsServices,
	glJournalEntries,
	adjustmentDocuments,
	looseleafSourceDocuments,
	auditLogs,
	chartOfAccounts,
]
const quote = (value: string) => `"${value.replaceAll('"', '""')}"`

integration("sales return tenant authorization with real PostgreSQL predicates", () => {
	let directory: string
	let pool: Pool
	let db: ReturnType<typeof drizzle>
	let service: SalesReturnsService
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
		canonicalJournalEntryId: 19 + id,
	})
	const salesReturn = (id: number, salesInvoiceId: number, overrides = {}) => ({
		id,
		salesInvoiceId,
		salesInvoiceLineId: salesInvoiceId,
		returnNo: `RET-${id}`,
		reason: "Customer return",
		returnAmount: "20.00",
		outputVatAmount: "0.00",
		quantitySold: "10.0000",
		quantityReturned: "2.0000",
		itemCondition: "good" as const,
		restock: false,
		processedById: "actor-a",
		approvedById: null,
		originalJournalEntryId: null,
		returnedAt: new Date(0),
		createdAt: new Date(),
		reversalJournalEntryId: null,
		...overrides,
	})
	const request = (overrides = {}) => ({
		salesInvoiceId: 1,
		salesInvoiceLineId: 1,
		returnReason: "Customer return",
		returnAmount: 20,
		quantityReturned: 2,
		itemCondition: "good" as const,
		restock: false,
		...overrides,
	})
	const snapshot = async () => {
		const result: Record<string, unknown> = {}
		for (const table of [
			salesReturns,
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
		directory = mkdtempSync(join(realpathSync(tmpdir()), "return-security-"))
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
		service = new SalesReturnsService(canonical as never, archive as never)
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
		await db.insert(salesReturns).values([salesReturn(1, 1), salesReturn(2, 2), salesReturn(3, 3)])
		await db.insert(salesInvoiceLines).values(
			[1, 2, 3].map(id => ({
				id,
				salesInvoiceId: id,
				lineNo: 1,
				description: `Item ${id}`,
				quantity: "10.0000",
				netAmount: "100.00",
				outputVatAmount: "0.00",
				vatInclusive: true,
			})) as never
		)
		await db.insert(glJournalEntries).values(
			[1, 2, 3].map(id => ({
				id: 19 + id,
				companyId: id === 3 ? "company-b" : "company-a",
				branchId: id,
				status: "Posted",
				sourceModule: "sales-invoice",
				sourceDocumentId: String(id),
			})) as never
		)
		await db.insert(looseleafSourceDocuments).values(
			[1, 2, 3].map(id => ({
				id,
				companyId: id === 3 ? "company-b" : "company-a",
				branchId: id,
				journalKind: "sales_book",
				postingStatus: "posted",
				sourceModule: "sales-invoice",
				sourceRecordId: String(id),
				canonicalJournalEntryId: 19 + id,
				partyName: "Original customer",
				invoiceNo: `INV-${id}`,
				vatRate: "0.00",
			})) as never
		)
		await pool.query("SELECT setval('looseleaf_source_documents_id_seq', 10)")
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
				accountCode: "1100",
				isActive: true,
				isPostingAccount: true,
			},
			{
				id: 3,
				companyId: "company-a",
				accountCode: "2100",
				isActive: true,
				isPostingAccount: true,
			},
		] as never)
		canonical.postWithinTransaction.mockImplementation(async (tx, input) => {
			const [journal] = await tx
				.insert(glJournalEntries)
				.values({
					...input,
					id: 100,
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

	it("lists only the assigned company and branch; verified company admins can list both own branches", async () => {
		expect((await service.list({}, "actor-a")).map(row => row.id)).toEqual([1])
		expect((await service.list({}, "admin-a")).map(row => row.id)).toEqual([2, 1])
		await expect(service.list({ salesInvoiceId: 3 }, "actor-a")).rejects.toBeInstanceOf(
			NotFoundException
		)
		await expect(service.get(3, "actor-a")).rejects.toBeInstanceOf(NotFoundException)
	})
	it.each([2, 3])(
		"denies every mutation of inaccessible return %i with zero writes or financial side effects",
		async id => {
			const before = await snapshot()
			for (const operation of [
				() => service.request(request({ salesInvoiceId: id, salesInvoiceLineId: id }), "actor-a"),
				() => service.update({ id, returnReason: "Spoof" }, "actor-a"),
				() => service.approve({ id, approvedById: "actor-b" }, "actor-a"),
				() => service.reject({ id, rejectedById: "actor-b" }, "actor-a"),
				() => service.post({ id, postedById: "actor-b" }, "actor-a"),
			])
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
					["suspended", "locked", "missing"].includes(id)
						? UnauthorizedException
						: ForbiddenException
				)
			expect(await snapshot()).toEqual(before)
			noFinancialSideEffects()
		}
	)
	it("checks page grants and refreshes company assignment inside the transaction", async () => {
		await db.delete(userPageAccess).where(eq(userPageAccess.userId, "actor-a"))
		await expect(service.request(request(), "actor-a")).rejects.toBeInstanceOf(ForbiddenException)
		await expect(service.list({}, "actor-a")).rejects.toBeInstanceOf(ForbiddenException)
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
	it("uses the authenticated actor for request, approval, rejection, posting and evidence", async () => {
		await pool.query("SELECT setval('sales_returns_id_seq', 10)")
		const created = await service.request(request({ requestedById: "actor-b" }), "actor-a")
		expect(created).toMatchObject({ requestedById: "actor-a", approvedById: null })
		await service.approve({ id: 1, approvedById: "actor-b" }, "actor-a")
		await service.reject({ id: created.id, rejectedById: "actor-b" }, "actor-a")
		const posted = await service.post({ id: 1, postedById: "actor-b" }, "actor-a")
		expect(posted).toMatchObject({
			approvalStatus: "posted",
			reversalJournalEntryId: 100,
			approvedById: "actor-a",
		})
		expect(canonical.postWithinTransaction).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({
				companyId: "company-a",
				branchId: 1,
				postedById: "actor-a",
				reversesJournalEntryId: 20,
			})
		)
		expect(archive.captureInvoice).toHaveBeenCalledWith(
			expect.anything(),
			1,
			"sales_return",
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
	it("persists an own-company pending update and reloads it", async () => {
		await service.update(
			{ id: 1, returnReason: "Corrected", returnAmount: 30, quantityReturned: 3 },
			"actor-a"
		)
		expect(await service.get(1, "actor-a")).toMatchObject({
			returnReason: "Corrected",
			returnAmount: "30.00",
			quantityReturned: "3.0000",
			returnableAmount: "70.00",
		})
	})
	it("allows a granted read-only user to read its own branch while rejecting unavailable readers", async () => {
		expect((await service.list({}, "reader")).map(row => row.id)).toEqual([1])
		for (const actorId of ["unassigned", "suspended", "locked", "missing"]) {
			await expect(service.list({}, actorId)).rejects.toBeDefined()
			await expect(service.get(1, actorId)).rejects.toBeDefined()
		}
		noFinancialSideEffects()
	})
	it("does not hydrate another company's customer or another invoice's line", async () => {
		await db
			.insert(customers)
			.values({ id: 9, companyId: "company-b", name: "Private foreign customer" } as never)
		await db.update(salesInvoices).set({ customerId: 9 }).where(eq(salesInvoices.id, 1))
		const listed = await service.list({}, "actor-a")
		expect(listed.map(row => row.id)).toEqual([1])
		expect(listed[0]?.customerName).toBeNull()
		expect(JSON.stringify(listed)).not.toContain("Private foreign customer")
		await db.update(salesInvoices).set({ customerId: null }).where(eq(salesInvoices.id, 1))
		await db.update(salesReturns).set({ salesInvoiceLineId: 3 }).where(eq(salesReturns.id, 1))
		const loaded = await service.get(1, "actor-a")
		expect(loaded.itemName).toBe("Returned item")
		expect(loaded.itemName).not.toBe("Item 3")
		noFinancialSideEffects()
	})
	it("lists a return linked to a refund that still reverses VAT, and still rejects that link on update", async () => {
		await db.insert(refundTransactions).values({
			id: 9,
			salesInvoiceId: 1,
			refundNo: "REFUND-9",
			refundAmount: "20.00",
			outputVatAmount: "2.40",
			reason: "Refund",
			refundedAt: new Date(0),
		} as never)
		await db
			.update(salesReturns)
			.set({ linkedRefundId: 9, outputVatAmount: "2.40" })
			.where(eq(salesReturns.id, 1))
		await db.insert(salesReturns).values(salesReturn(4, 1, { returnNo: "RET-4" }))
		const listed = await service.list({}, "actor-a")
		expect(listed.map(row => row.id)).toEqual([4, 1])
		expect(listed.find(row => row.id === 1)).toMatchObject({
			linkedRefundId: 9,
			linkedRefundRef: "REFUND-9",
			outputVatAmount: "2.40",
		})
		const before = await snapshot()
		await expect(service.update({ id: 1, returnReason: "Edited" }, "actor-a")).rejects.toThrow(
			"without another VAT reversal"
		)
		expect(await snapshot()).toEqual(before)
		noFinancialSideEffects()
	})
	it("rejects a linked refund or line from another invoice before any write", async () => {
		await db
			.insert(refundTransactions)
			.values({ id: 9, salesInvoiceId: 3, refundNo: "B-REFUND" } as never)
		const before = await snapshot()
		await expect(service.request(request({ linkedRefundId: 9 }), "actor-a")).rejects.toBeInstanceOf(
			NotFoundException
		)
		await expect(
			service.request(request({ salesInvoiceLineId: 3 }), "actor-a")
		).rejects.toBeInstanceOf(NotFoundException)
		await expect(service.update({ id: 1, linkedRefundId: 9 }, "actor-a")).rejects.toBeInstanceOf(
			NotFoundException
		)
		expect(await snapshot()).toEqual(before)
		noFinancialSideEffects()
	})
	it.each([
		"invoice-journal",
		"return-journal",
		"customer",
		"branch",
		"terminal",
		"source-book",
		"evidence",
		"line",
		"refund",
		"product",
	])(
		"blocks corrupt foreign %s references before posting, canonical calls or archive",
		async kind => {
			await service.approve({ id: 1 }, "actor-a")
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
						.update(salesReturns)
						.set({ reversalJournalEntryId: 9 })
						.where(eq(salesReturns.id, 1))
			} else if (kind === "customer") {
				await db
					.insert(customers)
					.values({ id: 9, companyId: "company-b", name: "Foreign" } as never)
				await db.update(salesInvoices).set({ customerId: 9 }).where(eq(salesInvoices.id, 1))
			} else if (kind === "branch")
				await db.update(branches).set({ companyId: "company-b" }).where(eq(branches.id, 1))
			else if (kind === "terminal") {
				await db.insert(posTerminals).values({ id: 9, branchId: 3 } as never)
				await db.update(salesInvoices).set({ terminalId: 9 }).where(eq(salesInvoices.id, 1))
			} else if (kind === "source-book")
				await db.insert(looseleafSourceDocuments).values({
					companyId: "company-b",
					branchId: 3,
					sourceModule: "sales-returns",
					sourceRecordId: "1",
				} as never)
			else if (kind === "evidence")
				await db.insert(adjustmentDocuments).values({
					companyId: "company-b",
					branchId: 3,
					sourceModule: "sales-returns",
					sourceRecordId: "1",
					originalSalesInvoiceId: 3,
				} as never)
			else if (kind === "line")
				await db.update(salesReturns).set({ salesInvoiceLineId: 3 }).where(eq(salesReturns.id, 1))
			else if (kind === "refund") {
				await db
					.insert(refundTransactions)
					.values({ id: 9, salesInvoiceId: 3, refundNo: "Foreign" } as never)
				await db.update(salesReturns).set({ linkedRefundId: 9 }).where(eq(salesReturns.id, 1))
			} else {
				await db
					.insert(productsServices)
					.values({ id: 9, companyId: "company-b", cost: "50.00" } as never)
				await db
					.update(salesInvoiceLines)
					.set({ productServiceId: 9 })
					.where(eq(salesInvoiceLines.id, 1))
				await db.update(salesReturns).set({ restock: true }).where(eq(salesReturns.id, 1))
			}
			const before = await snapshot()
			await expect(service.post({ id: 1 }, "actor-a")).rejects.toBeInstanceOf(
				kind === "branch" ? ForbiddenException : NotFoundException
			)
			expect(await snapshot()).toEqual(before)
			noFinancialSideEffects()
		}
	)
	it("rejects a same-company journal for a different invoice before financial effects", async () => {
		await db
			.update(salesInvoices)
			.set({ canonicalJournalEntryId: 21 })
			.where(eq(salesInvoices.id, 1))
		await expect(service.approve({ id: 1 }, "actor-a")).rejects.toBeInstanceOf(NotFoundException)
		noFinancialSideEffects()
	})
	it("counts a partial posted return once when deciding whether an invoice is fully returned", async () => {
		await db
			.update(salesReturns)
			.set({ returnAmount: "60.00", quantityReturned: "6.0000" })
			.where(eq(salesReturns.id, 1))
		await service.approve({ id: 1 }, "actor-a")
		await service.post({ id: 1 }, "actor-a")
		expect((await db.select().from(salesInvoices).where(eq(salesInvoices.id, 1)))[0]?.status).toBe(
			"paid"
		)
	})
	it("rejects an unavailable original Sales Book before canonical posting", async () => {
		await service.approve({ id: 1 }, "actor-a")
		await db
			.update(looseleafSourceDocuments)
			.set({ companyId: "company-b" })
			.where(eq(looseleafSourceDocuments.id, 1))
		const before = await snapshot()
		await expect(service.post({ id: 1 }, "actor-a")).rejects.toThrow(
			"official Sales Book record is missing"
		)
		expect(await snapshot()).toEqual(before)
		noFinancialSideEffects()
	})
	it("rolls back financial changes and audit records if document capture fails", async () => {
		await service.approve({ id: 1 }, "actor-a")
		const before = await snapshot()
		archive.captureInvoice.mockRejectedValueOnce(new Error("archive unavailable"))
		await expect(service.post({ id: 1 }, "actor-a")).rejects.toThrow("archive unavailable")
		expect(await snapshot()).toEqual(before)
	})
	async function clearOwnReturn() {
		await db.delete(salesReturns).where(eq(salesReturns.salesInvoiceId, 1))
		await pool.query("SELECT setval('sales_returns_id_seq', 10)")
	}
	async function taxableLine(exclusive = false) {
		await db
			.update(salesInvoices)
			.set({
				netAmount: "112.00",
				outputVatAmount: "12.00",
				amountPaid: "112.00",
				vatableAmount: "100.00",
			})
			.where(eq(salesInvoices.id, 1))
		await db
			.update(salesInvoiceLines)
			.set({
				netAmount: exclusive ? "100.00" : "112.00",
				vatInclusive: !exclusive,
				outputVatAmount: "12.00",
			})
			.where(eq(salesInvoiceLines.id, 1))
	}
	it.each(["request", "update", "post"])(
		"rejects invented VAT on a zero-VAT invoice during %s",
		async operation => {
			if (operation === "post") {
				await service.approve({ id: 1 }, "actor-a")
				await db.update(salesReturns).set({ outputVatAmount: "1.00" }).where(eq(salesReturns.id, 1))
			}
			const before = await snapshot()
			const promise =
				operation === "request"
					? service.request(request({ outputVatAmount: 1 }), "actor-a")
					: operation === "update"
						? service.update({ id: 1, outputVatAmount: 1 }, "actor-a")
						: service.post({ id: 1 }, "actor-a")
			await expect(promise).rejects.toThrow("remaining recorded VAT")
			expect(await snapshot()).toEqual(before)
			noFinancialSideEffects()
		}
	)
	it("rejects returns above the invoice or selected quantity's recorded monetary value", async () => {
		const before = await snapshot()
		await expect(
			service.request(request({ returnAmount: 1000, quantityReturned: 1 }), "actor-a")
		).rejects.toThrow("remaining value")
		await expect(
			service.request(request({ returnAmount: 20, quantityReturned: 1 }), "actor-a")
		).rejects.toThrow("remaining value")
		await expect(service.update({ id: 1, returnAmount: 1000 }, "actor-a")).rejects.toThrow(
			"remaining value"
		)
		expect(await snapshot()).toEqual(before)
		noFinancialSideEffects()
	})
	it.each([false, true])(
		"allocates VAT from the recorded line for exclusive=%s and rescales amount edits while preserving explicit zero",
		async exclusive => {
			await clearOwnReturn()
			await taxableLine(exclusive)
			const created = await service.request(
				request({ returnAmount: 22.4, quantityReturned: 2 }),
				"actor-a"
			)
			expect(created.outputVatAmount).toBe("2.40")
			await service.update({ id: created.id, returnAmount: 11.2, quantityReturned: 1 }, "actor-a")
			expect((await service.get(created.id, "actor-a")).outputVatAmount).toBe("1.20")
			await service.update({ id: created.id, outputVatAmount: 0 }, "actor-a")
			await service.update({ id: created.id, returnAmount: 22.4, quantityReturned: 2 }, "actor-a")
			expect((await service.get(created.id, "actor-a")).outputVatAmount).toBe("0.00")
		}
	)
	it("caps a selected exempt line at zero VAT even on a mixed invoice", async () => {
		await taxableLine()
		await db
			.update(salesInvoiceLines)
			.set({ outputVatAmount: "0.00", netAmount: "100.00" })
			.where(eq(salesInvoiceLines.id, 1))
		await expect(service.update({ id: 1, outputVatAmount: 1 }, "actor-a")).rejects.toThrow(
			"remaining recorded VAT"
		)
	})
	it("reserves original amount and VAT across returns and standalone refunds", async () => {
		await clearOwnReturn()
		await taxableLine()
		await db.insert(refundTransactions).values({
			id: 9,
			salesInvoiceId: 1,
			refundNo: "REFUND-9",
			refundAmount: "100.80",
			outputVatAmount: "10.80",
			reason: "Reserved",
			refundedAt: new Date(0),
		} as never)
		await expect(
			service.request(request({ returnAmount: 22.4, quantityReturned: 2 }), "actor-a")
		).rejects.toThrow("remaining value")
		await db
			.update(refundTransactions)
			.set({ refundAmount: "1.00", outputVatAmount: "11.00" })
			.where(eq(refundTransactions.id, 9))
		await expect(
			service.request(request({ returnAmount: 22.4, quantityReturned: 2 }), "actor-a")
		).rejects.toThrow("remaining recorded VAT")
		noFinancialSideEffects()
	})
	it("rechecks saved quantities, money and VAT under the posting lock", async () => {
		await service.approve({ id: 1 }, "actor-a")
		await db.update(salesReturns).set({ returnAmount: "1000.00" }).where(eq(salesReturns.id, 1))
		const before = await snapshot()
		await expect(service.post({ id: 1 }, "actor-a")).rejects.toThrow("remaining value")
		expect(await snapshot()).toEqual(before)
		noFinancialSideEffects()
	})
	it("serializes competing return reservations on the same invoice", async () => {
		await clearOwnReturn()
		const results = await Promise.allSettled([
			service.request(request({ returnAmount: 60, quantityReturned: 6 }), "actor-a"),
			service.request(request({ returnAmount: 60, quantityReturned: 6 }), "actor-a"),
		])
		expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1)
		expect(results.filter(result => result.status === "rejected")).toHaveLength(1)
		expect(
			await db.select().from(salesReturns).where(eq(salesReturns.salesInvoiceId, 1))
		).toHaveLength(1)
		noFinancialSideEffects()
	})
	it.each([
		{ paid: "0.00", before: "100.00", after: "60.00", status: "posted" },
		{ paid: "30.00", before: "70.00", after: "30.00", status: "partially_paid" },
		{ paid: "100.00", before: "0.00", after: "0.00", status: "paid" },
	])(
		"updates a $paid paid invoice's balance and evidence without refunding cash",
		async example => {
			await db
				.update(salesInvoices)
				.set({
					amountPaid: example.paid,
					balanceDue: example.before,
					status: example.paid === "0.00" ? "posted" : "paid",
				})
				.where(eq(salesInvoices.id, 1))
			await service.update({ id: 1, returnAmount: 40, quantityReturned: 4 }, "actor-a")
			await service.approve({ id: 1 }, "actor-a")
			await service.post({ id: 1 }, "actor-a")
			expect(
				(await db.select().from(salesInvoices).where(eq(salesInvoices.id, 1)))[0]
			).toMatchObject({
				amountPaid: example.paid,
				balanceDue: example.after,
				status: example.status,
			})
			expect(createPostedAdjustmentDocument).toHaveBeenCalledWith(
				expect.anything(),
				expect.objectContaining({ resultingBalance: example.after })
			)
			expect(canonical.postWithinTransaction).toHaveBeenCalledWith(
				expect.anything(),
				expect.objectContaining({
					lines: expect.arrayContaining([
						expect.objectContaining({ primaryAccountId: 2, credit: 40, debit: 0 }),
					]),
				})
			)
		}
	)
	it("links an unposted refund as a zero-VAT settlement and prevents duplicate return links", async () => {
		await clearOwnReturn()
		await taxableLine()
		await db.insert(refundTransactions).values({
			id: 9,
			salesInvoiceId: 1,
			refundNo: "REFUND-9",
			refundAmount: "22.40",
			outputVatAmount: "2.40",
			reason: "Refund",
			refundedAt: new Date(0),
		} as never)
		const created = await service.request(
			request({ returnAmount: 22.4, quantityReturned: 2, linkedRefundId: 9 }),
			"actor-a"
		)
		expect(created).toMatchObject({ linkedRefundId: 9, outputVatAmount: "2.40" })
		expect(
			(await db.select().from(refundTransactions).where(eq(refundTransactions.id, 9)))[0]
				?.outputVatAmount
		).toBe("0.00")
		await expect(
			service.request(
				request({ returnAmount: 22.4, quantityReturned: 2, linkedRefundId: 9 }),
				"actor-a"
			)
		).rejects.toThrow("already linked")
	})
	it("rejects linking a posted standalone refund to another sale reversal", async () => {
		await db.insert(refundTransactions).values({
			id: 9,
			salesInvoiceId: 1,
			refundNo: "REFUND-9",
			refundAmount: "20.00",
			outputVatAmount: "0.00",
			reason: "Refund",
			refundedAt: new Date(),
			reversalJournalEntryId: 90,
		} as never)
		const before = await snapshot()
		await expect(service.update({ id: 1, linkedRefundId: 9 }, "actor-a")).rejects.toThrow(
			"unposted active refund"
		)
		expect(await snapshot()).toEqual(before)
		noFinancialSideEffects()
	})
	it("rechecks the page policy using current admin flags instead of an earlier admin bypass", async () => {
		await db.delete(userPageAccess).where(eq(userPageAccess.userId, "actor-a"))
		const currentActor = jest
			.spyOn(actorPolicy, "requireCompanyActor")
			.mockResolvedValue(actor("actor-a", "company-a", { isAdmin: true }) as never)
		try {
			await expect(service.request(request(), "actor-a")).rejects.toBeInstanceOf(ForbiddenException)
			noFinancialSideEffects()
		} finally {
			currentActor.mockRestore()
		}
	})
	it("counts a newly unlinked refund in remaining return reservations", async () => {
		await clearOwnReturn()
		await db.insert(refundTransactions).values({
			id: 9,
			salesInvoiceId: 1,
			refundNo: "REFUND-9",
			refundAmount: "60.00",
			outputVatAmount: "0.00",
			reason: "Refund",
			refundedAt: new Date(0),
		} as never)
		const created = await service.request(
			request({ returnAmount: 60, quantityReturned: 6, linkedRefundId: 9 }),
			"actor-a"
		)
		const before = await snapshot()
		await expect(
			service.update({ id: created.id, linkedRefundId: null }, "actor-a")
		).rejects.toThrow("remaining value")
		expect(await snapshot()).toEqual(before)
		noFinancialSideEffects()
	})
	it("rejects an owned refund already linked by a corrupt foreign return before any writes", async () => {
		await db.insert(refundTransactions).values({
			id: 9,
			salesInvoiceId: 1,
			refundNo: "REFUND-9",
			refundAmount: "20.00",
			outputVatAmount: "1.00",
			reason: "Pending refund",
			refundedAt: new Date(0),
		} as never)
		await db.update(salesReturns).set({ linkedRefundId: 9 }).where(eq(salesReturns.id, 3))
		const before = await snapshot()
		await expect(service.request(request({ linkedRefundId: 9 }), "actor-a")).rejects.toThrow(
			"already linked"
		)
		await expect(service.update({ id: 1, linkedRefundId: 9 }, "actor-a")).rejects.toThrow(
			"already linked"
		)
		expect(await snapshot()).toEqual(before)
		noFinancialSideEffects()
	})
})
