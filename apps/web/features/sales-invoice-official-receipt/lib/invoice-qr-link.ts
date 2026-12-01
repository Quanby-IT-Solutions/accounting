export const INVOICE_QR_PATH = "/accounting/sales-invoice"

/** Stable in-app link. Scanning it returns to this invoice list and opens that invoice. */
export function invoiceQrUrl(origin: string, invoiceId: number) {
	const base = origin.replace(/\/$/, "")
	return `${base}${INVOICE_QR_PATH}?invoice=${invoiceId}`
}

/** Accepts the full QR URL from any origin, or the same path without an origin. */
export function parseInvoiceQr(value: string): number | null {
	const text = value.trim()
	if (!text) return null
	try {
		const url = new URL(text, "http://invoice.local")
		if (url.pathname !== INVOICE_QR_PATH) return null
		const id = Number(url.searchParams.get("invoice"))
		if (!Number.isSafeInteger(id) || id <= 0) return null
		return id
	} catch {
		return null
	}
}
