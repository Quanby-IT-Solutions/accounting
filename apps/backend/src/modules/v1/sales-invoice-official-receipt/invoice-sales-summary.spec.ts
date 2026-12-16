import { inspect } from "node:util"

import {
	calculateInvoiceAmounts,
	type InvoiceCalculationLineInput,
} from "@repo/contracts/invoice-calculation"
import { SalesInvoiceTotalsPreviewSchema } from "@repo/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema"
import { companies, productsServices, taxConfigurations } from "@repo/db/schema"

import { invoiceTotalsPreview } from "./invoice-totals-preview"
import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

/**
 * RON-419: the preview's `salesSummary` is what the web's invoice form shows
 * for the same entries. The real service prices over an in-memory stand-in
 * for its reads; nothing connects to a database.
 */

jest.mock("@repo/db/client", () => ({ createDBClient: () => ({}) }))
jest.mock("@/common/security/company-branch-scope", () => ({
	...jest.requireActual("@/common/security/company-branch-scope"),
	requireCompanyBranchScope: jest.fn(async () => ({ companyId: "synthetic", branchId: 1 })),
}))

const TAXES = [
	{ id: 1, taxType: "vatable", rate: "0.1200" },
	{ id: 2, taxType: "vat_exempt", rate: "0.0000" },
	{ id: 3, taxType: "zero_rated", rate: "0.0000" },
	{ id: 5, taxType: "non_vat", rate: "0.0000" },
] as const

const MEAL = 11

function fakeDb(regime: "vat" | "non_vat") {
	const rows = (table: unknown): unknown[] => {
		if (table === companies)
			return [{ issuingScope: "goods_and_services", businessTaxRegime: regime, regime }]
		if (table === productsServices)
			return [
				{
					id: MEAL,
					companyId: "synthetic",
					name: "Set meal",
					type: "product",
					status: "active",
					description: null,
					cost: "0",
					taxConfigId: 1,
					statutoryDiscountClassification: null,
					salesAccountId: null,
					inventoryAccountId: null,
					cogsAccountId: null,
				},
			]
		if (table === taxConfigurations)
			return TAXES.map(tax => ({ ...tax, companyId: "synthetic", isActive: true }))
		return []
	}
	const db = {
		select: () => ({
			from: (table: unknown) => ({
				where: () =>
					Object.assign(Promise.resolve(rows(table)), {
						limit: async () => rows(table).slice(0, 1),
					}),
			}),
		}),
		execute: async (query: unknown) => {
			const text = inspect(query, { depth: 8, breakLength: Infinity })
			if (text.includes("information_schema")) return { rows: [{ ok: 1 }] }
			if (text.includes("is_food = true")) return { rows: [{ id: MEAL }] }
			return { rows: [] }
		},
		transaction: async <T>(run: (tx: unknown) => Promise<T>): Promise<T> => run(db),
	}
	return db
}

type Line = {
	description: string
	quantity: string
	unitPrice: string
	discountAmount?: string
	taxConfigId: number
	vatInclusive: boolean
	productServiceId?: number
}

async function preview(
	regime: "vat" | "non_vat",
	lineItems: Line[],
	extra: Record<string, unknown> = {}
) {
	const service = Object.create(SalesInvoiceOfficialReceiptService.prototype)
	service.db = fakeDb(regime)
	service.assertCompany = async () => undefined
	service.assertCreateUpdatePreconditions = async () => undefined
	service.assertInvoiceScope = async () => undefined
	const compute = service.computeTotals
	service.computeTotals = async (...args: unknown[]) => {
		// No posting accounts in the stand-in.
		args[3] = false
		return compute.apply(service, args)
	}
	const answer = await service.previewTotals(
		{
			companyId: "synthetic",
			branchId: 1,
			transactionDate: "2026-12-17",
			documentType: "sales_invoice",
			salesType: "cash",
			lineItems,
			...extra,
		},
		"synthetic-actor"
	)
	return SalesInvoiceTotalsPreviewSchema.parse(answer)
}

/** What the web's form works out for the same entries. */
function onTheWeb(lines: Line[], sellerIsNonVat: boolean, withholdingTax = "0") {
	return calculateInvoiceAmounts({
		lines: lines.map(line => {
			const tax = TAXES.find(row => row.id === line.taxConfigId)!
			return {
				quantity: line.quantity,
				unitPrice: line.unitPrice,
				discountAmount: line.discountAmount ?? "0",
				taxType: tax.taxType,
				taxRate: tax.rate,
				vatInclusive: line.vatInclusive,
			} satisfies InvoiceCalculationLineInput
		}),
		sellerIsNonVat,
		withholdingTax,
	})
}

const line = (over: Partial<Line>): Line => ({
	description: "Synthetic line",
	quantity: "1",
	unitPrice: "100.00",
	taxConfigId: 1,
	vatInclusive: true,
	...over,
})

describe("the preview's sales summary (RON-419)", () => {
	it.each([
		[
			"VAT inclusive with a discount",
			[line({ quantity: "3", unitPrice: "33.33", discountAmount: "7.77" })],
		],
		[
			"VAT exclusive with a discount",
			[line({ unitPrice: "99.99", discountAmount: "9.99", vatInclusive: false })],
		],
		[
			"mixed treatments and price bases",
			[
				line({ unitPrice: "112.00", discountAmount: "12.00" }),
				line({ unitPrice: "45.55", vatInclusive: false }),
				line({ unitPrice: "50.00", taxConfigId: 2 }),
				line({ unitPrice: "70.01", taxConfigId: 3, discountAmount: "0.01" }),
			],
		],
	])("matches the web's form: %s", async (_, lines) => {
		const answer = await preview("vat", lines, { withholdingTax: "1.50" })
		const web = onTheWeb(lines, false, "1.50")
		expect(answer.salesSummary).toEqual({
			totalSalesVatInclusive: web.totalSalesVatInclusive,
			lessVat: web.lessVat,
			amountNetOfVat: web.amountNetOfVat,
			discountBase: web.discountBase,
			nonVatSales: web.nonVatSales,
			exemptSales: web.exemptSales,
			amountDueBeforeVat: web.amountDue,
			statutoryBenefit: false,
		})
		expect(answer.amountDue).toBe(web.totalAmountDue)
		expect(answer.outputVatAmount).toBe(web.additionalVat)
	})

	it("splits a non-VAT seller's sales as the web does", async () => {
		const lines = [
			line({ unitPrice: "80.00", taxConfigId: 5, vatInclusive: false }),
			line({ unitPrice: "20.00", taxConfigId: 2, vatInclusive: false, discountAmount: "5.00" }),
		]
		const answer = await preview("non_vat", lines)
		const web = onTheWeb(lines, true)
		expect(answer.salesSummary).toMatchObject({
			nonVatSales: "80.00",
			exemptSales: "15.00",
			totalSalesVatInclusive: web.totalSalesVatInclusive,
			discountBase: "5.00",
			amountDueBeforeVat: "95.00",
		})
	})

	it("puts a shared bill's group figures on its food lines only", async () => {
		const answer = await preview(
			"vat",
			[
				line({ productServiceId: MEAL, quantity: "1", unitPrice: "1120.00" }),
				line({ unitPrice: "112.00" }),
			],
			{
				groupHeadCount: 4,
				groupDiscountMode: "per_person",
				groupBeneficiaries: [
					{ classification: "senior_citizen", name: "Synthetic Senior", idNo: "SC-1" },
				],
			}
		)
		// One of four shares: 280.00 with VAT, 250.00 net, 50.00 discount.
		expect(answer.salesSummary).toEqual({
			totalSalesVatInclusive: "1232.00",
			lessVat: "132.00",
			amountNetOfVat: "1100.00",
			discountBase: "50.00",
			nonVatSales: "0.00",
			exemptSales: "0.00",
			amountDueBeforeVat: "1050.00",
			statutoryBenefit: true,
		})
		expect(answer.amountDue).toBe("1152.00")
	})

	it("names the benefit of each line that has one, and of no other", () => {
		const priced = (lineNo: number) => ({
			lineNo,
			productServiceId: null,
			unit: "",
			description: "Synthetic line",
			quantity: "1.00",
			unitPrice: "112.00",
			discountAmount: "0.00",
			taxConfigId: 1,
			taxType: "vatable" as const,
			vatInclusive: true,
			vatAmount: "0.00",
			netAmount: "80.00",
			grossAmount: "112.00",
		})
		const row = (lineNo: number, discountSource: "statutory" | "regular_promotion") => ({
			lineNo,
			description: "Synthetic line",
			discountRate: "0.20",
			discountBase: "100.00",
			discountAmount: "20.00",
			vatExemptionRate: "0.12",
			vatExemptionAmount: "12.00",
			discountSource,
		})
		const answer = invoiceTotalsPreview(
			{
				sellerVatRegistrationType: "vat",
				grossAmount: "336.00",
				discountAmount: "40.00",
				vatableAmount: "100.00",
				vatExemptAmount: "160.00",
				zeroRatedAmount: "0.00",
				outputVatAmount: "12.00",
				netAmount: "272.00",
				statutoryDiscountBreakdown: [row(1, "statutory"), row(3, "regular_promotion")],
				lines: [priced(1), priced(2), priced(3)],
			} as Parameters<typeof invoiceTotalsPreview>[0],
			"0.00",
			"272.00",
			"2026-12-17"
		)
		const parsed = SalesInvoiceTotalsPreviewSchema.parse(answer)
		expect(parsed.lines.map(each => each.benefit)).toEqual([
			{ vatExemptionAmount: "12.00", discountAmount: "20.00", regularPromotion: false },
			undefined,
			{ vatExemptionAmount: "12.00", discountAmount: "20.00", regularPromotion: true },
		])
		expect(parsed.salesSummary).toBeUndefined()
	})
})
