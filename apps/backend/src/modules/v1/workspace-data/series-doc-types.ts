export const SERIES_DOC_TYPES = [
	"invoice",
	"sales_invoice",
	"service_invoice",
	"billing_invoice",
	"payment_receipt",
	"commercial_invoice",
] as const

export type SeriesDocType = (typeof SERIES_DOC_TYPES)[number]

/** Commercial invoices prefer their own series, then the existing sales series. */
export function seriesLookupOrder(documentType: SeriesDocType): SeriesDocType[] {
	if (documentType === "commercial_invoice")
		return ["commercial_invoice", "sales_invoice", "invoice"]
	return [documentType, "invoice"]
}
