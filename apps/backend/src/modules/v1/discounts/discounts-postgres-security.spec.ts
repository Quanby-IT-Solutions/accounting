import { ForbiddenException, NotFoundException } from "@nestjs/common"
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
	auditLogs,
	branches,
	chartOfAccounts,
	customers,
	discountConfigurations,
	glJournalEntries,
	looseleafSourceDocuments,
	posTerminals,
	salesDiscounts,
	salesInvoiceLines,
	salesInvoices,
	taxConfigurations,
	userPageAccess,
	users,
} from "@repo/db/schema"

import { DiscountsService } from "./discounts.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/contracts", () => ({
	ACCOUNTANT_APP_ROUTE_PATHS: ["/accounting/discounts"],
	COMPANY_ADMIN_APP_ROUTE_PATHS: ["/accounting/discounts"],
	CORE_APP_ROUTE_PATHS: ["/accounting/discounts"],
	isRouteAllowedByUser: (route: string, grants: string[]) => grants.includes(route),
}))
jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))

// Explicit opt-in: a new private PostgreSQL cluster, Unix socket only, no .env.
const postgresBin = process.env.DISCOUNT_SECURITY_TEST_POSTGRES_BIN
const integration = postgresBin ? describe : describe.skip
const tables = [
	users,
	userPageAccess,
	branches,
	posTerminals,
	customers,
	salesInvoices,
	salesInvoiceLines,
	salesDiscounts,
	discountConfigurations,
	taxConfigurations,
	glJournalEntries,
	chartOfAccounts,
	looseleafSourceDocuments,
	auditLogs,
]
const quote = (value: string) => `"${value.replaceAll('"', '""')}"`
integration("Discounts with real PostgreSQL ownership predicates and row locks", () => {
	let directory: string,
		pool: Pool,
		db: ReturnType<typeof drizzle>,
		service: DiscountsService,
		started = false
	const canonical = { postWithinTransaction: jest.fn() },
		archive = { captureInvoice: jest.fn() }
	const run = (command: string, args: string[]) => {
		const result = spawnSync(join(postgresBin!, command), args, { encoding: "utf8" })
		if (result.status !== 0) throw new Error(result.stderr || result.stdout)
	}
	const request = {
		salesInvoiceId: 1,
		discountType: "senior_citizen" as const,
		amount: "100",
		beneficiaryIdNo: "SYNTHETIC-ID",
		requestedById: "foreign",
	}
	const invoice = (id: number, companyId: string, branchId: number) => ({
		id,
		companyId,
		branchId,
		terminalId: null,
		customerId: null,
		transactionNo: `INV-${id}`,
		receiptNo: `INV-${id}`,
		status: "draft" as const,
		grossAmount: "10000",
		netAmount: "10000",
		outputVatAmount: "0",
		sellerVatRegistrationType: "non_vat" as const,
		amountPaid: "0",
	})
	const discount = (id: number, salesInvoiceId: number, approvedById: string | null = null) => ({
		id,
		salesInvoiceId,
		approvedById,
		discountType: "senior_citizen" as const,
		discountConfigId: null,
		beneficiaryIdNo: "SYNTHETIC-ID",
		amount: "1500",
		rate: "0.15",
		vatImpactAmount: "0",
		createdAt: new Date(),
	})
	const snapshot = async () => {
		const result: Record<string, unknown> = {}
		for (const table of [
			salesDiscounts,
			salesInvoices,
			glJournalEntries,
			looseleafSourceDocuments,
			auditLogs,
		])
			result[getTableConfig(table).name] = (
				await pool.query(`SELECT * FROM ${quote(getTableConfig(table).name)} ORDER BY id`)
			).rows
		return result
	}
	beforeAll(async () => {
		directory = mkdtempSync(join(realpathSync(tmpdir()), "discount-security-"))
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
		service = new DiscountsService(canonical as never, archive as never)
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
				id: "actor",
				companyId: "own",
				branchId: 1,
				name: "Actor",
				email: "actor@example.test",
				role: "accountant",
				isAdmin: false,
				isSuspended: false,
				lockedAt: null,
				mustChangePassword: false,
			},
			{
				id: "admin",
				companyId: "own",
				branchId: null,
				name: "Admin",
				email: "admin@example.test",
				role: "super_administrator",
				isAdmin: true,
				isSuspended: false,
				lockedAt: null,
				mustChangePassword: false,
			},
		])
		await db.insert(userPageAccess).values({ userId: "actor", routePath: "/accounting/discounts" })
		await db.insert(branches).values([
			{ id: 1, companyId: "own" },
			{ id: 2, companyId: "own" },
			{ id: 3, companyId: "foreign" },
		] as never)
		await db
			.insert(salesInvoices)
			.values([invoice(1, "own", 1), invoice(2, "own", 2), invoice(3, "foreign", 3)])
		await db
			.insert(salesDiscounts)
			.values([discount(1, 1), discount(2, 2), discount(3, 3, "foreign")])
		await db.insert(salesInvoiceLines).values(
			[1, 2, 3].map(id => ({
				id,
				salesInvoiceId: id,
				grossAmount: "10000",
				discountAmount: "0",
				outputVatAmount: "0",
				netAmount: "10000",
				taxType: "non_vat",
			})) as never
		)
		await db.insert(chartOfAccounts).values([
			{ id: 1, companyId: "own", accountCode: "4030", isActive: true, isPostingAccount: true },
			{ id: 2, companyId: "own", accountCode: "1100", isActive: true, isPostingAccount: true },
		] as never)
		await db.insert(looseleafSourceDocuments).values({
			id: 1,
			companyId: "own",
			branchId: 1,
			sourceModule: "sales-invoice",
			journalKind: "sales_book",
			sourceRecordId: "1",
			invoiceNo: "INV-1",
		} as never)
		await pool.query("SELECT setval('sales_discounts_id_seq', 10)")
		await pool.query("SELECT setval('looseleaf_source_documents_id_seq', 10)")
		canonical.postWithinTransaction.mockImplementation(async (tx, input) => {
			const [entry] = await tx
				.insert(glJournalEntries)
				.values({ ...input, status: "Posted", sourceDocumentId: input.sourceDocumentId })
				.returning()
			return { journalEntryId: entry.id }
		})
		archive.captureInvoice.mockResolvedValue(undefined)
	})
	it("filters actual company and branch joins and allows the company administrator's own branches", async () => {
		expect((await service.list({}, "actor")).map(row => row.id)).toEqual([1])
		expect((await service.list({}, "admin")).map(row => row.id)).toEqual([2, 1])
		expect(await service.list({ salesInvoiceId: 3 }, "admin")).toEqual([])
	})
	it.each(["get", "update", "approve", "reject", "reverse"] as const)(
		"denies a foreign %s before any actual database mutation",
		async method => {
			const before = await snapshot()
			await expect(
				method === "get" ? service.get(3, "admin") : (service[method] as any)({ id: 3 }, "admin")
			).rejects.toBeInstanceOf(NotFoundException)
			expect(await snapshot()).toEqual(before)
			expect(canonical.postWithinTransaction).not.toHaveBeenCalled()
			expect(archive.captureInvoice).not.toHaveBeenCalled()
		}
	)
	it("denies cross-company and cross-branch invoice creation under actual row locks", async () => {
		const before = await snapshot()
		await expect(service.create({ ...request, salesInvoiceId: 3 }, "admin")).rejects.toBeInstanceOf(
			NotFoundException
		)
		await expect(service.create({ ...request, salesInvoiceId: 2 }, "actor")).rejects.toBeInstanceOf(
			NotFoundException
		)
		expect(await snapshot()).toEqual(before)
	})
	it("blocks new blanket operations and preserves historical reads and reversals under real locks", async () => {
		const before = await snapshot()
		for (const operation of [
			() => service.create(request, "actor"),
			() => service.update({ id: 1, notes: "New statutory evidence" }, "actor"),
			() => service.approve({ id: 1 }, "actor"),
		])
			await expect(operation()).rejects.toThrow("verified per-item statutory benefit")
		expect(await snapshot()).toEqual(before)
		expect(await service.get(1, "actor")).toMatchObject({ amount: "1500.00", approvedById: null })
		await db.update(salesDiscounts).set({ approvedById: "actor" }).where(eq(salesDiscounts.id, 1))
		const reversal = await service.reverse({ id: 1, reversedById: "foreign" }, "actor")
		expect(reversal).toMatchObject({
			amount: "-1500.00",
			approvedById: "actor",
			vatImpactAmount: "0.00",
		})
		expect((await service.reverse({ id: 1 }, "actor")).id).toBe(reversal.id)
		expect(
			(await db.select().from(auditLogs)).every(
				row => row.userId === "actor" && row.companyId === "own"
			)
		).toBe(true)
	})
	it("rejects a foreign config and an ungranted page without actual side effects", async () => {
		await db.insert(discountConfigurations).values({
			id: 9,
			companyId: "foreign",
			discountType: "senior_citizen",
			isActive: true,
		} as never)
		const before = await snapshot()
		await expect(
			service.create({ ...request, discountConfigId: 9 }, "actor")
		).rejects.toBeInstanceOf(NotFoundException)
		await db.delete(userPageAccess).where(eq(userPageAccess.userId, "actor"))
		await expect(service.create(request, "actor")).rejects.toBeInstanceOf(ForbiddenException)
		expect(await snapshot()).toEqual(before)
	})
	it("rolls back SQL postings, invoice totals and source records if invoice archive fails", async () => {
		await db.update(salesInvoices).set({ status: "posted" }).where(eq(salesInvoices.id, 1))
		await db.update(salesDiscounts).set({ approvedById: "actor" }).where(eq(salesDiscounts.id, 1))
		const before = await snapshot()
		archive.captureInvoice.mockRejectedValueOnce(new Error("Archive unavailable"))
		await expect(service.reverse({ id: 1 }, "actor")).rejects.toThrow("Archive unavailable")
		expect(await snapshot()).toEqual(before)
	})
})
