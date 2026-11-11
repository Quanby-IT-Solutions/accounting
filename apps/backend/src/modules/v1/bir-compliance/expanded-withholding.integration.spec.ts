import "reflect-metadata"

import { Test } from "@nestjs/testing"
import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"
import { apSupplierInvoices, ewtReturns } from "@repo/db/schema"

import { requireCompanyActor } from "@/common/security/actor-policy"
import { REQUIRED_PAGE_ACCESS } from "@/common/security/require-any-page"

import { BirComplianceController } from "./bir-compliance.controller"
import { BirComplianceModule } from "./bir-compliance.module"
import { EwtService } from "./expanded-witholding.service"

jest.mock("./bir-compliance.service", () => ({ BirComplianceService: class {} }))
jest.mock("./final-withholding.service", () => ({ FinalWithholdingService: class {} }))
jest.mock("./quarterly-withholding.service", () => ({ QuarterlyWithholdingService: class {} }))
jest.mock("./creditable-withholding.service", () => ({ CreditableWithholdingService: class {} }))
jest.mock("./annual-withholding.service", () => ({ AnnualWithholdingService: class {} }))

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/security/actor-policy", () => ({ requireCompanyActor: jest.fn() }))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({
	implement: () => ({ handler: (value: unknown) => value }),
	ORPCError: class extends Error {},
}))
jest.mock("@/config/api-versions.config", () => {
	const contract: any = new Proxy({}, { get: () => contract })
	return { v1: contract }
})

const input = { formType: "0619E" as const, taxableYear: 2026, taxablePeriod: "11" }
function fixture(options: { rows?: any[]; invoiceLines?: any[]; failure?: unknown } = {}) {
	const reads: Array<{ table: unknown; sql: string; params: unknown[] }> = []
	const dialect = new PgDialect()
	const db = {
		select: jest.fn(() => {
			let table: unknown, filter: any
			const query: any = {
				from: (value: unknown) => {
					table = value
					return query
				},
				where: (value: unknown) => {
					filter = value
					return query
				},
				leftJoin: () => query,
				orderBy: () => query,
				limit: () => query,
				then: (resolve: (value: any[]) => unknown, reject: (reason: unknown) => unknown) => {
					reads.push({ table, ...dialect.sqlToQuery(filter) })
					if (options.failure) return Promise.reject(options.failure).then(resolve, reject)
					return Promise.resolve(
						table === ewtReturns ? (options.rows ?? []) : (options.invoiceLines ?? [])
					).then(resolve, reject)
				},
			}
			return query
		}),
	}
	jest.mocked(createDBClient).mockReturnValue(db as never)
	jest.mocked(requireCompanyActor).mockResolvedValue({
		id: "actor-a",
		companyId: "company-a",
		isAdmin: false,
		branchId: null,
	} as never)
	return { service: new EwtService(), db, reads }
}

describe("merged expanded withholding integration", () => {
	it("estimates mixed line ATCs on their own recorded pre-VAT bases and preserves legacy header fallback", async () => {
		const header = {
			id: 12,
			supplierId: 3,
			invoiceNo: "AP-0012",
			invoiceDate: new Date("2026-10-31T16:00:00Z"),
			atc: "WC010",
			grossAmount: "1000.00",
			taxAmount: "120.00",
			totalAmount: "1120.00",
		}
		const { service } = fixture({
			invoiceLines: [
				{
					...header,
					lineId: 31,
					lineNo: 1,
					lineAtc: " wi010 ",
					lineTotal: "672.00",
					lineTaxAmount: "72.00",
				},
				{
					...header,
					lineId: 32,
					lineNo: 2,
					lineAtc: null,
					lineTotal: "448.00",
					lineTaxAmount: "48.00",
				},
			],
		})
		const result = await service.preview0619E(input, "actor-a")
		expect(result.details).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					invoiceId: 12,
					atc: "WI010",
					incomeAmount: 600,
					taxWithheld: 30,
				}),
				expect.objectContaining({
					invoiceId: 12,
					atc: "WC010",
					incomeAmount: 400,
					taxWithheld: 40,
				}),
			])
		)
		expect(result.summary).toMatchObject({
			totalInvoices: 1,
			totalIncome: 1000,
			totalTaxWithheld: 70,
			line14_totalTaxWithheld: 70,
		})
		expect(result.warnings).toEqual([])
	})
	it("rounds once per invoice and ATC instead of counting the header or splitting rounded withholding twice", async () => {
		const header = {
			id: 12,
			supplierId: 3,
			invoiceNo: "AP-0012",
			invoiceDate: new Date("2026-11-01T00:00:00Z"),
			atc: "WI010",
			grossAmount: "0.20",
			taxAmount: "0.02",
			totalAmount: "0.22",
		}
		const { service } = fixture({
			invoiceLines: [
				{
					...header,
					lineId: 31,
					lineNo: 1,
					lineAtc: null,
					lineTotal: "0.11",
					lineTaxAmount: "0.01",
				},
				{
					...header,
					lineId: 32,
					lineNo: 2,
					lineAtc: "WI010",
					lineTotal: "0.11",
					lineTaxAmount: "0.01",
				},
			],
		})
		const result = await service.preview0619E(input, "actor-a")
		expect(result.details).toHaveLength(1)
		expect(result.details[0]).toMatchObject({ incomeAmount: 0.2, taxWithheld: 0.01 })
		expect(result.summary.atcBreakdown[0]).toMatchObject({
			invoiceCount: 1,
			incomeAmount: 0.2,
			taxWithheld: 0.01,
		})
	})
	it("warns about an unknown line ATC despite a valid sibling and never replaces it with the known header ATC", async () => {
		const header = {
			id: 12,
			supplierId: 3,
			invoiceNo: "AP-0012",
			invoiceDate: new Date("2026-11-01T00:00:00Z"),
			atc: "WC010",
			grossAmount: "1000.00",
			taxAmount: "120.00",
			totalAmount: "1120.00",
		}
		const { service } = fixture({
			invoiceLines: [
				{
					...header,
					lineId: 31,
					lineNo: 1,
					lineAtc: "WI010",
					lineTotal: "672.00",
					lineTaxAmount: "72.00",
				},
				{
					...header,
					lineId: 32,
					lineNo: 2,
					lineAtc: "ZZ999",
					lineTotal: "448.00",
					lineTaxAmount: "48.00",
				},
			],
		})
		const result = await service.preview0619E(input, "actor-a")
		expect(result.details).toHaveLength(1)
		expect(result.summary).toMatchObject({ totalIncome: 600, totalTaxWithheld: 30 })
		expect(result.warnings).toEqual([
			expect.objectContaining({
				invoiceId: 12,
				atc: "ZZ999",
				reason: "Line 2: ATC code not found in reference table",
			}),
		])
	})
	it.each([
		{ lineId: null, lineNo: null, lineAtc: null, lineTotal: null, lineTaxAmount: null },
		{ lineId: 31, lineNo: 1, lineAtc: "WI010", lineTotal: "1119.99", lineTaxAmount: "120.00" },
	])("fails closed for missing or unreconciled purchase line facts %j", async line => {
		const { service } = fixture({
			invoiceLines: [
				{
					id: 12,
					supplierId: 3,
					invoiceNo: "AP-0012",
					invoiceDate: new Date(),
					atc: "WI010",
					grossAmount: "1000.00",
					taxAmount: "120.00",
					totalAmount: "1120.00",
					...line,
				},
			],
		})
		await expect(service.preview0619E(input, "actor-a")).rejects.toMatchObject({ status: 400 })
	})
	it("registers all controller dependencies so the module can boot, including EWT", async () => {
		const providers = Reflect.getMetadata("providers", BirComplianceModule) as any[]
		expect(providers).toContain(EwtService)
		const builder = Test.createTestingModule({ imports: [BirComplianceModule] })
		for (const provider of providers) builder.overrideProvider(provider).useValue({})
		const module = await builder.compile()
		expect(module.get(BirComplianceController)).toBeInstanceOf(BirComplianceController)
		await module.close()
	})
	it("retains every live Form2307 API and current BIR-form permissions", () => {
		for (const method of [
			"ewtAutofill",
			"ewtBookLines",
			"ewtSources",
			"ewtPrefill",
			"ewtList",
			"ewtGet",
			"ewtSave",
			"ewtStatus",
			"ewtOutput",
		] as const) {
			const handler = BirComplianceController.prototype[method]
			expect(typeof handler).toBe("function")
			expect(Reflect.getMetadata(REQUIRED_PAGE_ACCESS, handler)).toEqual({
				routes: ["/accounting/bir-forms/2307-sales", "/accounting/bir-forms/2307-purchases"],
			})
		}
		for (const method of [
			"generateReport",
			"setReportStatus",
			"reviewReport",
			"finalizeReport",
			"exportReport",
			"recordReportOutput",
		] as const)
			expect(
				Reflect.getMetadata(REQUIRED_PAGE_ACCESS, BirComplianceController.prototype[method])
			).toEqual({ routes: ["/accounting/bir-forms"] })
	})
	it("uses only the authenticated company, posted unreversed invoices and Manila month dates", async () => {
		const { service, reads } = fixture()
		const result = await service.preview0619E(input, "actor-a")
		expect(requireCompanyActor).toHaveBeenCalledWith("actor-a")
		expect(result.periodStart.toISOString()).toBe("2026-10-31T16:00:00.000Z")
		expect(result.periodEnd.toISOString()).toBe("2026-11-30T15:59:59.999Z")
		expect(result).toMatchObject({
			isAmended: false,
			previousFiling: null,
			summary: { line15_taxPaidPreviously: 0 },
		})
		const prior = reads.find(read => read.table === ewtReturns)!
		expect(prior.params).toEqual(expect.arrayContaining(["company-a", "0619E", 2026, "11"]))
		expect(prior.sql).toContain('"filing_date" is not null')
		expect(prior.sql).toContain("'filed', 'submitted', 'paid'")
		const invoices = reads.find(read => read.table === apSupplierInvoices)!
		expect(invoices.params).toEqual(
			expect.arrayContaining([
				"company-a",
				"posted",
				"approved",
				result.periodStart.toISOString(),
				result.periodEnd.toISOString(),
			])
		)
		expect(invoices.sql).toContain('"reversal_journal_entry_id" is null')
		expect(invoices.sql).toContain('"journal_entry_id" is not null')
	})
	it("rejects a branch-restricted company-wide request before querying", async () => {
		const { service, db } = fixture()
		jest
			.mocked(requireCompanyActor)
			.mockResolvedValue({ companyId: "company-a", branchId: 3, isAdmin: false } as never)
		await expect(service.preview0619E(input, "actor-a")).rejects.toThrow("branch restriction")
		expect(db.select).not.toHaveBeenCalled()
	})
	it.each(["42P01", "42703"])(
		"reports missing storage %s clearly without seeding or schema writes",
		async code => {
			const { service } = fixture({ failure: { cause: { code } } })
			await expect(service.preview0619E(input, "actor-a")).rejects.toThrow(
				"storage schema is not installed"
			)
		}
	)
	it("does not turn a prior filed return liability into a tax payment", async () => {
		const { service } = fixture({
			rows: [{ id: 7, status: "Filed", filingDate: new Date(), totalTaxWithheld: "9000" }],
		})
		await expect(service.preview0619E(input, "actor-a")).rejects.toThrow(
			"return liability is not a payment"
		)
	})
	it("formats a Philippine business date without moving its first day to the previous month", () => {
		const { service } = fixture()
		expect((service as any).formatDate(new Date("2026-10-31T16:00:00Z"))).toBe("2026-11-01")
	})
})
