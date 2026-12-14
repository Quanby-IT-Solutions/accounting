import { BadRequestException } from "@nestjs/common"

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
	netAmount: string
	grossAmount: string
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
	transactionDate: string
) {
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
			netAmount: line.netAmount,
			grossAmount: line.grossAmount,
		})),
	}
}
