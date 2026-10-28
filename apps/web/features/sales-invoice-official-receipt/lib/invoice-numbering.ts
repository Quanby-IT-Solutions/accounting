import { MAX_INVOICE_SERIAL } from "@repo/contracts/receipt-template"

export { MAX_INVOICE_SERIAL }

export type InvoiceNumbering = {
	companyId: string
	documentType: "sales_invoice" | "service_invoice"
	prefix: string
	startNo: number
	nextNo: number
	endNo: number
	atpNo?: string | null
	ptuNo?: string | null
	dateIssued?: string | null
}

/** Accept only a usable series belonging to the requested company and invoice type. */
export function normalizeInvoiceNumbering(
	value: unknown,
	companyId: string,
	documentType: InvoiceNumbering["documentType"]
): InvoiceNumbering | null {
	if (
		!value ||
		typeof value !== "object" ||
		Array.isArray(value) ||
		!companyId.trim() ||
		!["sales_invoice", "service_invoice"].includes(documentType)
	)
		return null
	const raw = value as Record<string, unknown>
	if (
		(raw.companyId !== undefined && raw.companyId !== companyId) ||
		(raw.documentType !== undefined &&
			raw.documentType !== documentType &&
			raw.documentType !== "invoice") ||
		typeof raw.prefix !== "string" ||
		(raw.isActive !== undefined && raw.isActive !== true) ||
		(raw.isPrimary !== undefined && raw.isPrimary !== true) ||
		(raw.status !== undefined && raw.status !== "active")
	)
		return null
	const { startNo, nextNo, endNo } = raw
	if (
		![startNo, nextNo, endNo].every(
			number =>
				typeof number === "number" &&
				Number.isSafeInteger(number) &&
				number >= 1 &&
				number <= MAX_INVOICE_SERIAL
		) ||
		(startNo as number) > (nextNo as number) ||
		(nextNo as number) > (endNo as number)
	)
		return null
	const series: InvoiceNumbering = {
		companyId,
		documentType,
		prefix: raw.prefix,
		startNo: startNo as number,
		nextNo: nextNo as number,
		endNo: endNo as number,
	}
	for (const key of ["atpNo", "ptuNo", "dateIssued"] as const) {
		const reference = raw[key]
		if (reference === undefined) continue
		if (reference !== null && typeof reference !== "string") return null
		series[key] = typeof reference === "string" ? reference.trim() : null
	}
	return series
}
