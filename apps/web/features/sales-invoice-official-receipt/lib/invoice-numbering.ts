import { MAX_INVOICE_SERIAL } from "@repo/contracts/receipt-template"

export { MAX_INVOICE_SERIAL }

/** A number as it prints: the company's chosen length, with zeros in front. */
export function formatSerial(value: number, digits?: number): string {
	return digits ? String(value).padStart(digits, "0") : String(value)
}

/** The guide shown beside every invoice number field. */
export function serialGuide(digits: number): string {
	return `Your invoice numbers have ${digits} digits. Type each number exactly as it prints, with all ${digits} digits. For example, the first invoice is ${formatSerial(1, digits)}, not 1.`
}

/** How many digits are typed so far, for the hint under the field. */
export function serialCount(value: string, digits: number): string {
	return `${value.length} of ${digits} digits`
}

/** Accept digits only, up to the chosen length. A saved longer number can still be shortened. */
export function typeSerial(previous: string, next: string, digits?: number): string {
	if (!digits) return next
	const typed = next.trim()
	if (!/^\d*$/.test(typed)) return previous
	return typed.length > digits && typed.length >= previous.length ? previous : typed
}

/** Why a typed number is not a complete invoice number, or null when it is. */
export function serialError(label: string, value: string, digits: number): string | null {
	const typed = value.trim()
	const first = formatSerial(1, digits)
	if (!typed)
		return `Enter the ${label.toLowerCase()} with all ${digits} digits, for example ${first}.`
	if (!/^\d+$/.test(typed)) return `${label} can only have digits, for example ${first}.`
	if (typed.length !== digits) {
		const amount = Number(typed)
		const example =
			typed.length < digits && amount > 0
				? ` To use ${amount}, type ${formatSerial(amount, digits)}.`
				: ""
		return `${label} must have exactly ${digits} digits. You typed ${typed.length}.${example}`
	}
	if (Number(typed) < 1) return `${label} cannot be ${typed}. The lowest number is ${first}.`
	return null
}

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
