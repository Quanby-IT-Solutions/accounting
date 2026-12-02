import { PgDialect } from "drizzle-orm/pg-core"

import { branchDocumentSeries, branches, companies } from "@repo/db/schema"
import { schemaCapability } from "@repo/db/schema-capability"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@repo/db/schema-capability", () => ({
	schemaCapability: jest.fn(async () => ({ birFunctional: true, branchSeries: true })),
}))
jest.mock("@/modules/v1/accounting-engine/canonical-posting.service", () => ({
	CanonicalPostingService: class {},
}))
jest.mock("@/modules/v1/payments/payments.service", () => ({ PaymentsService: class {} }))

describe("invoice issuing scope", () => {
	it.each([
		["goods_only", "sales_invoice", true],
		["goods_only", "service_invoice", false],
		["services_only", "sales_invoice", false],
		["services_only", "service_invoice", true],
		["goods_and_services", "sales_invoice", true],
		["goods_and_services", "service_invoice", true],
		["goods_and_services", "commercial_invoice", true],
		["goods_only", "commercial_invoice", true],
		["services_only", "commercial_invoice", false],
	])("%s allows %s: %s", async (scope, type, allowed) => {
		const service = new SalesInvoiceOfficialReceiptService(
			{} as never,
			{} as never,
			{ captureInvoice: jest.fn() } as never
		)
		jest.spyOn(service as any, "getCompany").mockResolvedValue({ issuingScope: scope })
		const result = service.assertInvoiceScope("company", type as string)
		if (allowed) await expect(result).resolves.toBeUndefined()
		else await expect(result).rejects.toThrow("Your company issues")
	})
})

describe("invoice branch number allocation", () => {
	function fixture({
		code = "001",
		series = [{ id: 8, branchCode: "00001", prefix: "B-", startNo: 1, nextNo: 7, endNo: 100 }],
		peers = [] as any[],
	} = {}) {
		jest
			.mocked(schemaCapability)
			.mockResolvedValue({ birFunctional: true, branchSeries: true } as never)
		const queries: string[] = [],
			locks: unknown[] = []
		const update = jest.fn()
		const dialect = new PgDialect()
		const tx = {
			execute: jest.fn(async (query: any) => {
				const text = dialect.sqlToQuery(query).sql
				queries.push(text)
				if (text.includes("FROM branches")) return { rows: code ? [{ code }] : [] }
				if (text.includes("FROM document_series")) return { rows: peers }
				throw new Error(`Unexpected allocator query: ${text}`)
			}),
			select: () => {
				let table: unknown
				const query: any = {
					from(value: unknown) {
						table = value
						return query
					},
					where() {
						return query
					},
					orderBy() {
						return query
					},
					limit: async () =>
						table === companies ? [{ digits: 6 }] : table === branches ? [{ code }] : [],
					for: async (mode: string) => {
						locks.push([table, mode])
						return series
					},
				}
				return query
			},
			update: (table: unknown) => ({
				set: (values: unknown) => ({ where: async () => update(table, values) }),
			}),
		}
		const service = new SalesInvoiceOfficialReceiptService({} as never, {} as never, {} as never)
		const allocate = (override?: string) =>
			(service as any).issueBranchSeriesNumber(
				tx,
				{ companyId: "company", branchId: 1, issuingBranchCode: override },
				"sales_invoice",
				new Date("2026-12-02T01:00:00Z"),
				1
			)
		const claim = (override: string) =>
			(service as any).claimReservedOfficialNumber(
				tx,
				{
					companyId: "company",
					branchId: 1,
					deviceId: "device",
					reservedOfficialNumber: 7,
					issuingBranchCode: override,
				},
				"sales_invoice",
				1
			)
		return { tx, queries, locks, update, allocate, claim }
	}

	it("locks the selected branch's series and advances only its cursor", async () => {
		const f = fixture()
		await expect(f.allocate("00001")).resolves.toMatchObject({
			invoiceNo: "B-000007",
			seriesCode: "001",
			seriesNumber: 7,
		})
		expect(f.locks).toEqual([[branchDocumentSeries, "update"]])
		expect(f.update).toHaveBeenCalledWith(
			branchDocumentSeries,
			expect.objectContaining({ nextNo: 8 })
		)
	})

	it("rejects a conflicting override before allocating a number", async () => {
		const f = fixture()
		await expect(f.allocate("00002")).rejects.toThrow("must match the selected branch")
		expect(f.locks).toEqual([])
		expect(f.update).not.toHaveBeenCalled()
	})

	it("refuses ambiguous three/five digit active aliases", async () => {
		const row = { id: 8, branchCode: "001", prefix: "B-", startNo: 1, nextNo: 7, endNo: 100 }
		const f = fixture({ series: [row, { ...row, id: 9, branchCode: "00001" }] })
		await expect(f.allocate()).rejects.toThrow("Multiple active series")
		expect(f.update).not.toHaveBeenCalled()
	})

	it.each(["", "MAIN-UNKNOWN"])(
		"never falls back for an unavailable selected branch code %s",
		async code => {
			const f = fixture({ code })
			await expect(f.allocate()).rejects.toThrow("no valid invoice series code")
			expect(f.update).not.toHaveBeenCalled()
		}
	)

	it("never falls back to the head office when a selected branch series is missing", async () => {
		const f = fixture({ series: [] })
		await expect(f.allocate()).rejects.toThrow("This branch has no invoice series")
		expect(f.update).not.toHaveBeenCalled()
	})

	it("blocks an already configured namespace collision before consuming the cursor", async () => {
		const f = fixture({ peers: [{ prefix: "b-", startNo: "1", endNo: "100" }] })
		await expect(f.allocate()).rejects.toThrow("overlap")
		expect(f.update).not.toHaveBeenCalled()
		expect(f.queries.some(query => query.includes("SELECT '' AS prefix"))).toBe(true)
	})

	it("rejects a reserved block override from another branch before locking or consuming it", async () => {
		const f = fixture()
		await expect(f.claim("00002")).rejects.toThrow(
			"reserved invoice block must match the selected branch"
		)
		expect(f.locks).toEqual([])
		expect(f.update).not.toHaveBeenCalled()
	})
})
