import { MAX_INVOICE_SERIAL } from "@repo/contracts/receipt-template"

export { MAX_INVOICE_SERIAL }

export type InvoiceNumbering = {
	companyId: string
	branchId?: number
	documentType: "sales_invoice" | "service_invoice" | "commercial_invoice"
	prefix: string
	startNo: number
	nextNo: number
	endNo: number
	atpNo?: string | null
	atpIssuedAt?: string | null
	atpValidUntil?: string | null
	looseLeafPermitNo?: string | null
	looseLeafPermitIssuedAt?: string | null
	looseLeafPermitValidUntil?: string | null
	ptuNo?: string | null
	dateIssued?: string | null
}

/** Accept only a usable series belonging to the requested company and invoice type. */
export function normalizeInvoiceNumbering(
	value: unknown,
	companyId: string,
	documentType: InvoiceNumbering["documentType"],
	branchId?: number
): InvoiceNumbering | null {
	if (
		!value ||
		typeof value !== "object" ||
		Array.isArray(value) ||
		!companyId.trim() ||
		!["sales_invoice", "service_invoice", "commercial_invoice"].includes(documentType)
	)
		return null
	const raw = value as Record<string, unknown>
	if (
		(raw.companyId !== undefined && raw.companyId !== companyId) ||
		(branchId !== undefined && raw.branchId !== branchId) ||
		(raw.branchId !== null &&
			raw.branchId !== undefined &&
			(typeof raw.branchId !== "number" ||
				!Number.isSafeInteger(raw.branchId) ||
				raw.branchId < 1)) ||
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
		...(typeof raw.branchId === "number" ? { branchId: raw.branchId } : {}),
		documentType,
		prefix: raw.prefix,
		startNo: startNo as number,
		nextNo: nextNo as number,
		endNo: endNo as number,
	}
	for (const key of [
		"atpNo",
		"atpIssuedAt",
		"atpValidUntil",
		"looseLeafPermitNo",
		"looseLeafPermitIssuedAt",
		"looseLeafPermitValidUntil",
		"ptuNo",
		"dateIssued",
	] as const) {
		const reference = raw[key]
		if (reference === undefined) continue
		if (reference !== null && typeof reference !== "string") return null
		series[key] = typeof reference === "string" ? reference.trim() : null
	}
	for (const [dateKey, numberKey] of [
		["looseLeafPermitIssuedAt", "looseLeafPermitNo"],
		["looseLeafPermitValidUntil", "looseLeafPermitNo"],
	] as const) {
		const date = series[dateKey]
		if (
			date &&
			(!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
				Number.isNaN(Date.parse(date)) ||
				new Date(date).toISOString().slice(0, 10) !== date ||
				!series[numberKey])
		)
			return null
	}
	return series
}
