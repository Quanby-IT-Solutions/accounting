import { BadRequestException } from "@nestjs/common"

import type { VatOnLocalSalesSummary } from "@repo/contracts"
import {
	groupInvoiceFigures,
	type StoredGroupDiscountAllocation,
} from "@repo/contracts/bir-functional"
import { invoiceMoney, parseInvoiceMoneyCents } from "@repo/contracts/invoice-calculation"
import type { StatutoryDiscountBreakdownRow } from "@repo/contracts/receipt-template"

/**
 * INV-5: the totals preview's pure parts, kept apart from the service so they
 * can be tested without a database. The service prices with `computeTotals`;
 * nothing here calculates money.
 */

/** The fields a refused preview can name (`salesInvoicePreviewFields`). */
export type PreviewField =
	| "customerId"
	| "productServiceId"
	| "quantity"
	| "unitPrice"
	| "discountAmount"
	| "taxConfigId"
	| "withholdingTax"
	| "vatOnLocalSalesRemittance"
	| "statutoryBenefitVerification"

/** One reason a preview was refused (`SalesInvoicePreviewFieldErrorSchema`). */
export type PreviewFieldError = {
	/** 1-based, as the editor numbers its lines; `null` for the whole invoice. */
	line: number | null
	field: PreviewField | null
	message: string
}

/**
 * A preview the server refused (400). The controller sends [fieldErrors] as
 * `data.fieldErrors`, so the editor shows each reason by its line and field
 * and keeps what was entered (AC3).
 */
export class InvoicePreviewRefused extends BadRequestException {
	constructor(readonly fieldErrors: PreviewFieldError[]) {
		super(fieldErrors.map(error => error.message).join(" "))
	}
}

/** The line field a line refusal is about, from the server's own wording. */
export function previewLineField(reason: string): PreviewField | null {
	const text = reason.toLowerCase()
	if (text.includes("quantity")) return "quantity"
	if (text.includes("unit price")) return "unitPrice"
	if (text.includes("line discount")) return "discountAmount"
	if (/\b(tax|vat)\b/.test(text)) return "taxConfigId"
	if (text.includes("product/service")) return "productServiceId"
	return null
}

/** The invoice field a whole-invoice refusal is about. */
export function previewInvoiceField(reason: string): PreviewField | null {
	const text = reason.toLowerCase()
	if (text.includes("customer")) return "customerId"
	if (text.includes("withholding")) return "withholdingTax"
	if (text.includes("statutory") || text.includes("beneficiary"))
		return "statutoryBenefitVerification"
	return null
}

/**
 * The refusal of the line at [index] when it was priced on its own: the
 * server said "line 1", the editor shows it as its own number.
 */
export function previewLineError(index: number, message: string): PreviewFieldError {
	const line = index + 1
	const reason = message
		.replace(/^Line \d+:\s*/, "")
		.replace(/\b([Ll])ine 1\b/g, (_, l: string) => `${l}ine ${line}`)
	return { line, field: previewLineField(reason), message: `Line ${line}: ${reason}` }
}

/** A refusal of the whole invoice, or of the line it names. */
export function previewInvoiceError(message: string): PreviewFieldError {
	const named = /^Line (\d+):/.exec(message)
	if (named) {
		const line = Number(named[1])
		const reason = message.replace(/^Line \d+:\s*/, "")
		return { line, field: previewLineField(reason), message }
	}
	return { line: null, field: previewInvoiceField(message), message }
}

/**
 * After a refused invoice, prices each line on its own with the same rules
 * ([price]) and returns the lines that are refused alone. Empty when only the
 * combination was refused.
 */
export async function lineRefusals<L>(
	lines: readonly L[],
	price: (line: L) => Promise<unknown>
): Promise<PreviewFieldError[]> {
	const refused: PreviewFieldError[] = []
	for (const [index, line] of lines.entries()) {
		try {
			await price(line)
		} catch (error) {
			if (!(error instanceof BadRequestException)) throw error
			refused.push(previewLineError(index, error.message))
		}
	}
	return refused
}

type PricedLine = {
	excludeFromStatutoryBenefit?: boolean
	lineNo: number
	productServiceId: number | null
	unit: string
	description: string
	quantity: string
	unitPrice: string
	discountAmount: string
	taxConfigId: number | null
	taxType: "vatable" | "vat_exempt" | "zero_rated" | "non_vat" | "out_of_scope" | null
	vatInclusive: boolean
	vatAmount: string
	localSalesVatAmount?: string
	netAmount: string
	grossAmount: string
}

/**
 * RON-419: the rows the web's invoice form shows between the sales and the
 * amount due, summed from the shared calculation's own line results.
 */
export type SalesSummary = {
	totalSalesVatInclusive: string
	lessVat: string
	amountNetOfVat: string
	discountBase: string
	nonVatSales: string
	exemptSales: string
	/** A line has a statutory benefit, not only an ordinary promotion. */
	statutoryBenefit: boolean
}

type SummaryLine = {
	eisNetBase?: string | null
	eisNetDiscount?: string | null
	grossAmount: string
}

/**
 * [summary] with the food lines of a shared bill ([food], all priced with VAT
 * included) replaced by the group allocation's figures, as the invoice prints
 * them. `undefined` when the lines don't carry their base.
 */
export function groupSalesSummary(
	summary: SalesSummary | undefined,
	food: SummaryLine[],
	allocation: StoredGroupDiscountAllocation,
	foodGross: number
): SalesSummary | undefined {
	const figures = groupInvoiceFigures(allocation, foodGross)
	if (!summary || "error" in figures) return undefined
	let gross = 0n
	let base = 0n
	let discount = 0n
	for (const line of food) {
		const lineGross = parseInvoiceMoneyCents(line.grossAmount)
		const lineBase = parseInvoiceMoneyCents(line.eisNetBase ?? "")
		const lineDiscount = parseInvoiceMoneyCents(line.eisNetDiscount ?? "")
		if (lineGross === null || lineBase === null || lineDiscount === null) return undefined
		gross += lineGross
		base += lineBase
		discount += lineDiscount
	}
	const swap = (total: string, out: bigint, into: string) =>
		invoiceMoney(parseInvoiceMoneyCents(total)! - out + parseInvoiceMoneyCents(into)!)
	return {
		...summary,
		lessVat: swap(summary.lessVat, gross - base, figures.lessVat),
		amountNetOfVat: swap(summary.amountNetOfVat, base, figures.amountNetOfVat),
		discountBase: swap(summary.discountBase, discount, figures.statutoryDiscount),
		statutoryBenefit: true,
	}
}

type PricedTotals = {
	sellerVatRegistrationType: "vat" | "non_vat" | "unconfigured"
	grossAmount: string
	discountAmount: string
	vatableAmount: string
	vatExemptAmount: string
	zeroRatedAmount: string
	outputVatAmount: string
	netAmount: string
	statutoryDiscountAmount?: string
	salesSummary?: SalesSummary
	statutoryDiscountBreakdown?: StatutoryDiscountBreakdownRow[] | null
	lines: PricedLine[]
}

/**
 * The preview answer: the server's figures exactly as computed, labelled
 * `preview`, with each line's posting internals (accounts, cost, COGS) left
 * out.
 */
export function invoiceTotalsPreview(
	totals: PricedTotals,
	withholdingTax: string,
	amountDue: string,
	transactionDate: string,
	vatOnLocalSales?: VatOnLocalSalesSummary
) {
	const benefits = new Map(
		(totals.statutoryDiscountBreakdown ?? []).map(row => [
			row.lineNo,
			{
				vatExemptionAmount: row.vatExemptionAmount,
				discountAmount: row.discountAmount,
				regularPromotion: row.discountSource === "regular_promotion",
			},
		])
	)
	return {
		preview: true as const,
		transactionDate,
		sellerVatRegistrationType: totals.sellerVatRegistrationType,
		grossAmount: totals.grossAmount,
		discountAmount: totals.discountAmount,
		vatableAmount: totals.vatableAmount,
		vatExemptAmount: totals.vatExemptAmount,
		zeroRatedAmount: totals.zeroRatedAmount,
		outputVatAmount: totals.outputVatAmount,
		netAmount: totals.netAmount,
		statutoryDiscountAmount: totals.statutoryDiscountAmount ?? "0.00",
		withholdingTax,
		amountDue,
		...(vatOnLocalSales ? { vatOnLocalSales } : {}),
		...(totals.salesSummary
			? {
					salesSummary: {
						...totals.salesSummary,
						// The total less its VAT and the withholding: the web's "Amount Due".
						amountDueBeforeVat: invoiceMoney(
							parseInvoiceMoneyCents(totals.netAmount)! -
								parseInvoiceMoneyCents(totals.outputVatAmount)! -
								parseInvoiceMoneyCents(withholdingTax)!
						),
					},
				}
			: {}),
		lines: totals.lines.map(line => ({
			...(line.excludeFromStatutoryBenefit === undefined
				? {}
				: { excludeFromStatutoryBenefit: line.excludeFromStatutoryBenefit }),
			lineNo: line.lineNo,
			productServiceId: line.productServiceId,
			unit: line.unit,
			description: line.description,
			quantity: line.quantity,
			unitPrice: line.unitPrice,
			discountAmount: line.discountAmount,
			taxConfigId: line.taxConfigId,
			taxType: line.taxType,
			vatInclusive: line.vatInclusive,
			vatAmount: line.vatAmount,
			...(line.localSalesVatAmount === undefined
				? {}
				: { localSalesVatAmount: line.localSalesVatAmount }),
			netAmount: line.netAmount,
			grossAmount: line.grossAmount,
			...(benefits.has(line.lineNo) ? { benefit: benefits.get(line.lineNo) } : {}),
		})),
	}
}
