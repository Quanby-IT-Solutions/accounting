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
