import { ADJUSTMENT_SERIES_TYPES } from "@repo/contracts/src/adjustment-series"

export const SERIES_DOC_TYPES = [
	"invoice",
	"sales_invoice",
	"service_invoice",
	"billing_invoice",
	"payment_receipt",
	"commercial_invoice",
	...ADJUSTMENT_SERIES_TYPES,
] as const

export type SeriesDocType = (typeof SERIES_DOC_TYPES)[number]

const adjustmentSeriesTypes = new Set<string>(ADJUSTMENT_SERIES_TYPES)

/** Commercial invoices prefer their own series, then the existing sales series. */
export function seriesLookupOrder(documentType: SeriesDocType): SeriesDocType[] {
	if (adjustmentSeriesTypes.has(documentType)) return [documentType]
	if (documentType === "commercial_invoice")
		return ["commercial_invoice", "sales_invoice", "invoice"]
	return [documentType, "invoice"]
}
