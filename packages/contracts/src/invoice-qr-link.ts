export const INVOICE_QR_PATH = "/accounting/sales-invoice"
export const INVOICE_SCAN_PREFIX = "/accounting/sales-invoice/scan/"

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "::1"])

type OriginParts = { origin: string; basePath: string; hostname: string }

function originParts(value: string): OriginParts | null {
	try {
		const url = new URL(value)
		if (url.protocol !== "http:" && url.protocol !== "https:") return null
		return {
			origin: url.origin,
			basePath: url.pathname.replace(/\/$/, ""),
			hostname: url.hostname.replace(/^\[|\]$/g, ""),
		}
	} catch {
		return null
	}
}

function isLocalHost(hostname: string) {
	return LOCAL_HOSTS.has(hostname) || hostname.endsWith(".local")
}

/**
 * Phone-scannable link. A localhost page uses the configured public app URL so another
 * device does not open the phone's own localhost. A public page keeps its own origin.
 */
export function invoiceQrUrl(
	browserOrigin: string,
	invoiceId: number,
	configuredAppUrl?: string | null
) {
	const browser = originParts(browserOrigin)
	const configured = configuredAppUrl ? originParts(configuredAppUrl) : null
	let base = ""
	if (
		browser &&
		configured &&
		(browser.origin === configured.origin ||
			(isLocalHost(browser.hostname) && !isLocalHost(configured.hostname)))
	)
		base = `${configured.origin}${configured.basePath}`
	else if (browser) base = browser.origin
	else if (configured) base = `${configured.origin}${configured.basePath}`
	return `${base}${INVOICE_SCAN_PREFIX}${invoiceId}`
}

/** Absolute scan link for a printed invoice. A missing public origin produces no code. */
export function documentInvoiceQrUrl(
	invoiceId: number,
	appUrl: string | null | undefined,
	browserOrigin = ""
) {
	if (!Number.isSafeInteger(invoiceId) || invoiceId <= 0) return ""
	const url = invoiceQrUrl(browserOrigin, invoiceId, appUrl)
	return /^https?:\/\//i.test(url) ? url : ""
}

export function invoicePreviewPath(invoiceId: number) {
	return `${INVOICE_QR_PATH}?invoice=${invoiceId}`
}

function positiveId(value: string | null | undefined): number | null {
	if (!value || !/^[1-9]\d*$/.test(value)) return null
	const id = Number(value)
	if (!Number.isSafeInteger(id) || id <= 0) return null
	return id
}

/** Accepts the scan route or the older list URL, with or without an origin. */
export function parseInvoiceQr(value: string): number | null {
	const text = value.trim()
	if (!text) return null
	try {
		const url = new URL(text, "http://invoice.local")
		if (url.pathname.startsWith(INVOICE_SCAN_PREFIX))
			return positiveId(url.pathname.slice(INVOICE_SCAN_PREFIX.length))
		if (url.pathname !== INVOICE_QR_PATH) return null
		return positiveId(url.searchParams.get("invoice"))
	} catch {
		return null
	}
}
