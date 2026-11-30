export const looseleafBookKinds = [
	"source-documents",
	"sales-book-journal",
	"cash-receipts-journal",
	"purchases-book-journal",
	"cash-disbursements-journal",
] as const

export type LooseleafBookKind = (typeof looseleafBookKinds)[number]
export type LooseleafDocumentType = "sale" | "purchase"
export type LooseleafJournalKind =
	"sales_book" | "cash_receipts" | "purchases_book" | "cash_disbursements"
export type LooseleafTaxTreatment = "vatable" | "tax_exempt" | "zero_rated"

export type LooseleafProjectionInput = {
	documentType: LooseleafDocumentType
	taxTreatment: LooseleafTaxTreatment
	grossAmount: string
	vatRate: string
}

export type LooseleafProjection = {
	vatExclusiveAmount: string
	vatAmount: string
	vatableAmount: string
	taxExemptAmount: string
	zeroRatedAmount: string
}

export type LooseleafBookColumn = {
	key: string
	label: string
	format?: "date" | "currency" | "text"
}

export type LooseleafBookDefinition = {
	kind: LooseleafBookKind
	title: string
	shortTitle: string
	description: string
	documentType?: LooseleafDocumentType
	journalKind?: LooseleafJournalKind
	columns: readonly LooseleafBookColumn[]
}

function asFiniteNumber(value: string) {
	const parsed = Number(value)
	return Number.isFinite(parsed) ? parsed : 0
}

function money(value: number) {
	return ((Math.sign(value) * Math.round((Math.abs(value) + Number.EPSILON) * 100)) / 100).toFixed(
		2
	)
}

function signedCents(value: string) {
	const parsed = Number(value)
	if (!Number.isFinite(parsed)) return 0n
	return BigInt(Math.trunc(Math.round((parsed + Number.EPSILON) * 100)))
}

function centsText(value: bigint) {
	const sign = value < 0n ? "-" : ""
	const absolute = value < 0n ? -value : value
	return `${sign}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`
}

/** Statutory VAT-inclusive split. Recorded net + tax is kept when it equals the inclusive total. */
export function purchaseVatSplit(input: {
	inclusive: string
	taxTreatment: LooseleafTaxTreatment
	recordedNet?: string | null
	recordedTax?: string | null
	recordedTotal?: string | null
}) {
	const inclusive = signedCents(input.inclusive)
	const sign = inclusive < 0n ? -1n : 1n
	const absolute = inclusive < 0n ? -inclusive : inclusive
	const recordedNet =
		input.recordedNet === null || input.recordedNet === undefined
			? null
			: signedCents(input.recordedNet)
	const recordedTax =
		input.recordedTax === null || input.recordedTax === undefined
			? null
			: signedCents(input.recordedTax)
	const recordedTotal =
		input.recordedTotal === null || input.recordedTotal === undefined
			? null
			: signedCents(input.recordedTotal)
	const recordedNetAbs = recordedNet === null ? null : recordedNet < 0n ? -recordedNet : recordedNet
	const recordedTaxAbs = recordedTax === null ? null : recordedTax < 0n ? -recordedTax : recordedTax
	const recordedTotalAbs =
		recordedTotal === null ? null : recordedTotal < 0n ? -recordedTotal : recordedTotal
	if (
		recordedNetAbs !== null &&
		recordedTaxAbs !== null &&
		recordedTotalAbs !== null &&
		recordedNetAbs + recordedTaxAbs === recordedTotalAbs &&
		recordedTotalAbs === absolute
	) {
		return {
			grossAmount: centsText(inclusive),
			vatExclusiveAmount: centsText(recordedNetAbs * sign),
			vatAmount: centsText(recordedTaxAbs * sign),
		}
	}
	if (input.taxTreatment === "vatable") {
		const net = (absolute * 100n + 56n) / 112n
		return {
			grossAmount: centsText(inclusive),
			vatExclusiveAmount: centsText(net * sign),
			vatAmount: centsText((absolute - net) * sign),
		}
	}
	return {
		grossAmount: centsText(inclusive),
		vatExclusiveAmount: centsText(inclusive),
		vatAmount: centsText(0n),
	}
}

export type PurchaseBookInvoice = {
	id: number
	postingStatus: string
	purchaseOrderId: number | null
}

/** Posted and reversed AP bills enter the book. A PO is represented by its bill, never beside it. */
export function purchaseBookInclusions(input: {
	representedInvoiceIds: readonly number[]
	invoices: readonly PurchaseBookInvoice[]
	purchaseOrders: readonly { id: number; status: string }[]
}) {
	const represented = new Set(input.representedInvoiceIds)
	const eligible = input.invoices.filter(
		invoice => invoice.postingStatus === "posted" || invoice.postingStatus === "reversed"
	)
	const missingInvoices = eligible.filter(invoice => !represented.has(invoice.id))
	const billedPurchaseOrderIds = new Set(
		eligible.flatMap(invoice => (invoice.purchaseOrderId ? [invoice.purchaseOrderId] : []))
	)
	return {
		missingInvoices,
		// These orders are already represented by a posted or reversed AP bill and must not be added again.
		purchaseOrdersCoveredByBills: input.purchaseOrders.filter(order =>
			billedPurchaseOrderIds.has(order.id)
		),
	}
}

export function sourceAdjustedBook(input: {
	storedDate: string
	storedGross: string
	storedBranchId: number | null
	sourceDate: string
	sourceGross: string
	sourceBranchId: number | null
	reversal?: boolean
}) {
	const fields: string[] = []
	const sourceGross = centsText(signedCents(input.sourceGross))
	const storedGross = centsText(signedCents(input.storedGross))
	const comparedSource = input.reversal
		? centsText(-signedCents(sourceGross.replace("-", "") || "0"))
		: sourceGross
	if (!input.reversal && input.storedDate !== input.sourceDate) fields.push("date")
	if (storedGross !== (input.reversal ? comparedSource : sourceGross)) fields.push("gross")
	if ((input.storedBranchId ?? null) !== (input.sourceBranchId ?? null)) fields.push("branch")
	const signedSource = input.reversal ? centsText(-signedCents(sourceGross)) : sourceGross
	return {
		adjustedFromSource: fields.length > 0,
		fields,
		documentDate: input.reversal ? input.storedDate : input.sourceDate,
		grossAmount: signedSource,
		branchId: input.sourceBranchId,
	}
}

export function projectLooseleafDocument(document: LooseleafProjectionInput): LooseleafProjection {
	const grossAmount = asFiniteNumber(document.grossAmount)
	const vatRate = Math.max(0, asFiniteNumber(document.vatRate))
	const isVatable = document.taxTreatment === "vatable"
	const vatExclusiveAmount = isVatable ? grossAmount / (1 + vatRate) : grossAmount
	const vatAmount = isVatable ? grossAmount - vatExclusiveAmount : 0

	return {
		vatExclusiveAmount: money(vatExclusiveAmount),
		vatAmount: money(vatAmount),
		vatableAmount: money(isVatable ? grossAmount : 0),
		taxExemptAmount: money(document.taxTreatment === "tax_exempt" ? grossAmount : 0),
		zeroRatedAmount: money(document.taxTreatment === "zero_rated" ? grossAmount : 0),
	}
}

/** Preserve the invoice's separate tax buckets, including signed partial collections/reversals. */
export function projectLooseleafSalesSnapshot(
	grossAmount: string,
	snapshot: {
		vatableAmount: string
		vatExemptAmount: string
		zeroRatedAmount: string
		outputVatAmount: string
	}
): LooseleafProjection | null {
	const base = asFiniteNumber(snapshot.vatableAmount)
	const vat = asFiniteNumber(snapshot.outputVatAmount)
	const exempt = asFiniteNumber(snapshot.vatExemptAmount)
	const zero = asFiniteNumber(snapshot.zeroRatedAmount)
	const total = base + vat + exempt + zero
	if (total <= 0) return null
	const gross = asFiniteNumber(grossAmount)
	const ratio = gross / total
	const taxExemptAmount = money(exempt * ratio)
	const zeroRatedAmount = money(zero * ratio)
	const vatAmount = money(vat * ratio)
	return {
		vatExclusiveAmount: money(gross - Number(vatAmount)),
		vatAmount,
		vatableAmount: money(gross - Number(taxExemptAmount) - Number(zeroRatedAmount)),
		taxExemptAmount,
		zeroRatedAmount,
	}
}

const sourceColumns = [
	{ key: "documentDate", label: "Date", format: "date" },
	{ key: "documentType", label: "Type" },
	{ key: "partyTin", label: "TIN" },
	{ key: "partyName", label: "Customer / Vendor" },
	{ key: "invoiceNo", label: "Invoice No." },
	{ key: "referenceNo", label: "Reference No." },
	{ key: "description", label: "Description" },
	{ key: "taxTreatment", label: "Tax Treatment" },
	{ key: "grossAmount", label: "Gross Amount", format: "currency" },
] as const satisfies readonly LooseleafBookColumn[]

export const LOOSELEAF_BOOK_DEFINITIONS: Record<LooseleafBookKind, LooseleafBookDefinition> = {
	"source-documents": {
		kind: "source-documents",
		title: "Source Documents",
		shortTitle: "Source Documents",
		description: "Maintain the sales and purchase records that feed the looseleaf books.",
		columns: sourceColumns,
	},
	"sales-book-journal": {
		kind: "sales-book-journal",
		title: "Sales Book Journal",
		shortTitle: "Sales Book",
		description: "Review sales by BIR tax treatment using the supplied looseleaf format.",
		documentType: "sale",
		journalKind: "sales_book",
		columns: [
			{ key: "documentDate", label: "DATE", format: "date" },
			{ key: "partyTin", label: "TIN" },
			{ key: "partyName", label: "CUSTOMER NAME" },
			{ key: "partyAddress", label: "CUSTOMER ADDRESS" },
			{ key: "invoiceNo", label: "INVOICE NO." },
			{ key: "referenceNo", label: "REFERENCE NO" },
			{ key: "vatableAmount", label: "VATABLE SALES", format: "currency" },
			{ key: "taxExemptAmount", label: "TAX EXEMPT SALES", format: "currency" },
			{ key: "zeroRatedAmount", label: "ZERO RATED SALES", format: "currency" },
			{ key: "withholdingAmount", label: "WITHHOLDING", format: "currency" },
			{ key: "adjustedFromSource", label: "SOURCE CHECK" },
		],
	},
	"cash-receipts-journal": {
		kind: "cash-receipts-journal",
		title: "Cash Receipts Journal",
		shortTitle: "Cash Receipts",
		description: "Track gross receipts, VAT-exclusive sales, and output VAT.",
		documentType: "sale",
		journalKind: "cash_receipts",
		columns: [
			{ key: "documentDate", label: "DATE", format: "date" },
			{ key: "partyTin", label: "TIN" },
			{ key: "partyName", label: "CUSTOMER NAME" },
			{ key: "partyAddress", label: "CUSTOMER ADDRESS" },
			{ key: "invoiceNo", label: "INVOICE NO." },
			{ key: "referenceNo", label: "REFERENCE NO." },
			{ key: "description", label: "DESCRIPTION" },
			{ key: "vatExclusiveAmount", label: "VAT EXCLUSIVE SALES", format: "currency" },
			{ key: "vatAmount", label: "VAT AMOUNT (OUTPUT VAT)", format: "currency" },
			{ key: "vatableAmount", label: "VATABLE SALES", format: "currency" },
		],
	},
	"purchases-book-journal": {
		kind: "purchases-book-journal",
		title: "Purchases Book Journal",
		shortTitle: "Purchases Book",
		description: "Review purchases by BIR tax treatment using the supplied looseleaf format.",
		documentType: "purchase",
		journalKind: "purchases_book",
		columns: [
			{ key: "documentDate", label: "DATE", format: "date" },
			{ key: "partyTin", label: "TIN" },
			{ key: "partyName", label: "VENDOR NAME" },
			{ key: "partyAddress", label: "VENDOR ADDRESS" },
			{ key: "referenceNo", label: "REFERENCE NO." },
			{ key: "purchaseOrderNo", label: "PO NO." },
			{ key: "purchaseOrderReferenceNo", label: "PO REFERENCE NO." },
			{ key: "description", label: "DESCRIPTION" },
			{ key: "grossAmount", label: "VAT-INCLUSIVE GROSS", format: "currency" },
			{ key: "vatExclusiveAmount", label: "NET OF VAT", format: "currency" },
			{ key: "vatAmount", label: "INPUT VAT", format: "currency" },
			{ key: "withholdingAmount", label: "WITHHOLDING", format: "currency" },
			{ key: "adjustedFromSource", label: "SOURCE CHECK" },
			{ key: "vatableAmount", label: "VATABLE PURCHASES", format: "currency" },
			{ key: "taxExemptAmount", label: "VAT EXEMPT PURCHASES", format: "currency" },
		],
	},
	"cash-disbursements-journal": {
		kind: "cash-disbursements-journal",
		title: "Cash Disbursements Journal",
		shortTitle: "Cash Disbursements",
		description: "Track gross purchases, VAT-exclusive purchases, and input VAT.",
		documentType: "purchase",
		journalKind: "cash_disbursements",
		columns: [
			{ key: "documentDate", label: "DATE", format: "date" },
			{ key: "partyTin", label: "TIN" },
			{ key: "partyName", label: "VENDOR NAME" },
			{ key: "partyAddress", label: "VENDOR ADDRESS" },
			{ key: "referenceNo", label: "REFERENCE NO." },
			{ key: "description", label: "DESCRIPTION" },
			{ key: "vatExclusiveAmount", label: "VAT EXCLUSIVE PURCHASE", format: "currency" },
			{ key: "vatAmount", label: "VAT AMOUNT (INPUT VAT)", format: "currency" },
			{ key: "grossAmount", label: "GROSS PURCHASES", format: "currency" },
		],
	},
}
