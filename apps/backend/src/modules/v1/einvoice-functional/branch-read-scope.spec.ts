import { PgDialect } from "drizzle-orm/pg-core"

import {
	branchDocumentSeries,
	documentSeries,
	offlineNumberBlocks,
	salesInvoices,
} from "@repo/db/schema"

import { canWriteCompanyAccounting } from "@/common/security/actor-policy"
import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"

import { EinvoiceFunctionalService } from "./einvoice-functional.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("No DB in branch read tests")
	}),
}))
jest.mock("@repo/db/schema-capability", () => ({
	schemaCapability: jest.fn(async () => ({ birFunctional: true, branchSeries: true })),
}))
jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	canWriteCompanyAccounting: jest.fn(() => true),
}))
jest.mock("@/common/security/company-branch-scope", () => ({
	requireCompanyBranchScope: jest.fn(),
}))
jest.mock(
	"@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service",
	() => ({ SalesInvoiceOfficialReceiptService: class {} })
)
jest.mock("@/modules/v1/sales-summary/sales-summary.service", () => ({
	SalesSummaryService: class {},
}))

const dialect = new PgDialect()
function fixture(branchId: number | null = 3, isAdmin = false, code = "001") {
	jest.mocked(requireCompanyBranchScope).mockResolvedValue({
		companyId: "company-a",
		branchId,
		actor: { id: "staff", companyId: "company-a", branchId: 3, isAdmin },
	} as never)
	const predicates: Array<{ table: unknown; sql: string; params: unknown[] }> = []
	const queries: Array<{ sql: string; params: unknown[] }> = []
	const selectedTables: unknown[] = []
	const db = {
		execute: jest.fn(async (query: unknown) => {
			const compiled = dialect.sqlToQuery(query as never)
			queries.push(compiled)
			if (compiled.sql.includes("FROM branches"))
				return [{ id: 3, code, name: "North", address: "North address", isHeadOffice: false }]
			if (compiled.sql.includes('AS "lastIssued"'))
				return [
					{ branchCode: "001", documentType: "sales_invoice", lastIssued: "17" },
					{ branchCode: "00001", documentType: "sales_invoice", lastIssued: "13" },
				]
			if (compiled.sql.includes('AS "atpNo"'))
				return [{ id: 8, atpNo: "PAPER-NORTH", ptuNo: "NORTH-PTU" }]
			return []
		}),
		select: jest.fn(() => ({
			from: (table: unknown) => {
				selectedTables.push(table)
				const rows =
					table === salesInvoices
						? [
								{
									id: 10,
									invoiceNo: "NORTH-1",
									transactionDate: new Date("2026-12-03"),
									status: "posted",
									grossAmount: "112.00",
									netAmount: "112.00",
								},
							]
						: table === offlineNumberBlocks
							? [
									{
										id: 12,
										branchCode: "00001",
										deviceId: "north-device",
										documentType: "sales_invoice",
										startNo: 1,
										endNo: 20,
										nextNo: 2,
									},
								]
							: table === branchDocumentSeries
								? [
										{
											id: 8,
											branchCode: "00001",
											documentType: "sales_invoice",
											prefix: "N-",
											startNo: 1,
											nextNo: 18,
											endNo: 100,
										},
									]
								: table === documentSeries
									? [{ id: 1, documentType: "sales_invoice", startNo: 1, nextNo: 2, endNo: 100 }]
									: []
				const query = {
					where: (predicate: unknown) => {
						predicates.push({ table, ...dialect.sqlToQuery(predicate as never) })
						return query
					},
					orderBy: () => query,
					groupBy: () => query,
					then: (resolve: (result: unknown[]) => unknown) => Promise.resolve(rows).then(resolve),
				}
				return query
			},
		})),
	}
	const service = Object.create(EinvoiceFunctionalService.prototype) as EinvoiceFunctionalService
	Object.defineProperty(service, "db", { value: db })
	return { service, predicates, queries, selectedTables }
}

beforeEach(() => {
	jest.clearAllMocks()
	jest.mocked(canWriteCompanyAccounting).mockReturnValue(true)
})

it("limits manual invoice IDs and amounts to the verified branch before details are loaded", async () => {
	const f = fixture()
	expect(await f.service.manualInvoices({}, "staff")).toMatchObject([
		{ id: 10, netAmount: "112.00" },
	])
	const predicate = f.predicates.find(row => row.table === salesInvoices)!
	expect(predicate.params).toEqual(["company-a", 3])
	expect(predicate.sql).toContain('"sales_invoice"."branch_id"')
	expect(f.queries[0]!.params).toEqual([10])
})

it("retains company-wide manual reads only for the verified All scope", async () => {
	const f = fixture(null, true)
	await f.service.manualInvoices({}, "admin")
	expect(f.predicates[0]!.params).toEqual(["company-a"])
	expect(f.predicates[0]!.sql).not.toContain('"branch_id"')
})

it.each(["001", "00001"])(
	"limits offline device/counter data using both aliases for %s",
	async code => {
		const f = fixture(3, false, code)
		await f.service.offlineBlocks("staff")
		const predicate = f.predicates.find(row => row.table === offlineNumberBlocks)!
		expect(predicate.params).toEqual(["company-a", "001", "00001"])
		expect(f.queries[0]!.params).toEqual(["company-a", 3])
	}
)

it("scopes branch series, permits and issued counters without reading the head-office series", async () => {
	const f = fixture()
	const result = await f.service.branchSeries("staff")
	expect(result).toMatchObject([{ branchCode: "001", lastIssued: 17, atpNo: "PAPER-NORTH" }])
	expect(f.selectedTables).not.toContain(documentSeries)
	expect(f.predicates.find(row => row.table === branchDocumentSeries)!.params).toEqual([
		"company-a",
		true,
		"001",
		"00001",
	])
	expect(f.queries.find(query => query.sql.includes('AS "lastIssued"'))!.params).toEqual([
		"company-a",
		3,
	])
	expect(f.queries.find(query => query.sql.includes('AS "atpNo"'))!.params).toEqual([
		"company-a",
		"001",
		"00001",
	])
})

it.each([
	{ admin: false, selected: 3, canWrite: false },
	{ admin: true, selected: 3, canWrite: true },
	{ admin: true, selected: null, canWrite: true },
])(
	"reports the verified directory context and admin-only configuration capability %j",
	async ({ admin, selected, canWrite }) => {
		const f = fixture(selected, admin)
		const result = await f.service.branchDirectory("user")
		expect(result).toMatchObject({ actorBranchId: selected, canWrite })
		expect(
			f.queries
				.filter(query => query.sql.includes("name, address"))
				.every(
					query =>
						JSON.stringify(query.params) ===
						JSON.stringify(selected === null ? ["company-a"] : ["company-a", 3])
				)
		).toBe(true)
		if (selected === null) expect(f.selectedTables).toContain(documentSeries)
	}
)

it("rejects a missing branch-series identity instead of falling back to company-wide counters", async () => {
	const f = fixture(3, false, "invalid")
	await expect(f.service.offlineBlocks("staff")).rejects.toThrow(/no valid invoice series code/)
	expect(f.selectedTables).toEqual([])
})

it("rejects ambiguous branch-code aliases before reading offline device counters", async () => {
	const f = fixture()
	const database = (f.service as unknown as { db: { execute: jest.Mock } }).db
	database.execute
		.mockResolvedValueOnce([{ id: 3, code: "001", name: "North" }])
		.mockResolvedValueOnce([{ id: 3 }, { id: 4 }])
	await expect(f.service.offlineBlocks("staff")).rejects.toThrow(/series code is ambiguous/)
	expect(f.selectedTables).toEqual([])
})
