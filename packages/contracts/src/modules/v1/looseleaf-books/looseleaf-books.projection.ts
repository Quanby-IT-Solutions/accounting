export const looseleafBookKinds = [
	"source-documents",
	"sales-book-journal",
	"cash-receipts-journal",
	"purchases-book-journal",
	"cash-disbursements-journal",
] as const

export type LooseleafBookKind = (typeof looseleafBookKinds)[number]
export type LooseleafDocumentType = "sale" | "purchase"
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
	columns: readonly LooseleafBookColumn[]
}

function asFiniteNumber(value: string) {
	const parsed = Number(value)
	return Number.isFinite(parsed) ? parsed : 0
}

function money(value: number) {
	return (Math.round((value + Number.EPSILON) * 100) / 100).toFixed(2)
}

export function projectLooseleafDocument(document: LooseleafProjectionInput): LooseleafProjection {
	const grossAmount = Math.max(0, asFiniteNumber(document.grossAmount))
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
		columns: [
			{ key: "documentDate", label: "Date", format: "date" },
			{ key: "partyTin", label: "TIN" },
			{ key: "partyName", label: "Customer Name" },
			{ key: "partyAddress", label: "Customer Address" },
			{ key: "invoiceNo", label: "Invoice No." },
			{ key: "referenceNo", label: "Reference No." },
			{ key: "vatableAmount", label: "Vatable Sales", format: "currency" },
			{ key: "taxExemptAmount", label: "Tax Exempt Sales", format: "currency" },
			{ key: "zeroRatedAmount", label: "Zero Rated Sales", format: "currency" },
		],
	},
	"cash-receipts-journal": {
		kind: "cash-receipts-journal",
		title: "Cash Receipts Journal",
		shortTitle: "Cash Receipts",
		description: "Track gross receipts, VAT-exclusive sales, and output VAT.",
		documentType: "sale",
		columns: [
			{ key: "documentDate", label: "Date", format: "date" },
			{ key: "partyTin", label: "TIN" },
			{ key: "partyName", label: "Customer Name" },
			{ key: "partyAddress", label: "Customer Address" },
			{ key: "invoiceNo", label: "Invoice No." },
			{ key: "referenceNo", label: "Reference No." },
			{ key: "description", label: "Description" },
			{ key: "vatExclusiveAmount", label: "VAT Exclusive Sales", format: "currency" },
			{ key: "vatAmount", label: "VAT Amount (Output VAT)", format: "currency" },
			{ key: "vatableAmount", label: "Vatable Sales", format: "currency" },
		],
	},
	"purchases-book-journal": {
		kind: "purchases-book-journal",
		title: "Purchases Book Journal",
		shortTitle: "Purchases Book",
		description: "Review purchases by BIR tax treatment using the supplied looseleaf format.",
		documentType: "purchase",
		columns: [
			{ key: "documentDate", label: "Date", format: "date" },
			{ key: "partyTin", label: "TIN" },
			{ key: "partyName", label: "Vendor Name" },
			{ key: "partyAddress", label: "Vendor Address" },
			{ key: "referenceNo", label: "Reference No." },
			{ key: "description", label: "Description" },
			{ key: "vatableAmount", label: "Vatable Purchases", format: "currency" },
			{ key: "taxExemptAmount", label: "VAT Exempt Purchases", format: "currency" },
		],
	},
	"cash-disbursements-journal": {
		kind: "cash-disbursements-journal",
		title: "Cash Disbursements Journal",
		shortTitle: "Cash Disbursements",
		description: "Track gross purchases, VAT-exclusive purchases, and input VAT.",
		documentType: "purchase",
		columns: [
			{ key: "documentDate", label: "Date", format: "date" },
			{ key: "partyTin", label: "TIN" },
			{ key: "partyName", label: "Vendor Name" },
			{ key: "partyAddress", label: "Vendor Address" },
			{ key: "referenceNo", label: "Reference No." },
			{ key: "description", label: "Description" },
			{ key: "vatExclusiveAmount", label: "VAT Exclusive Purchase", format: "currency" },
			{ key: "vatAmount", label: "VAT Amount (Input VAT)", format: "currency" },
			{ key: "grossAmount", label: "Gross Purchases", format: "currency" },
		],
	},
}
