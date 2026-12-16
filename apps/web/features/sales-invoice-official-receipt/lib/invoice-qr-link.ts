import type { V1Outputs } from "@/services/orpc/contract-types"

export const INVOICE_QR_PATH = "/accounting/sales-invoice"
export const INVOICE_SCAN_PREFIX = "/accounting/sales-invoice/scan/"
export const BUYER_INVOICE_PREFIX = "/buyer-invoice/"
/** The signed code printed on an issued invoice. It names the invoice; only the server trusts it. */
const PRINTED_INVOICE_TOKEN = /^p1_([1-9]\d{0,9})_[A-Za-z0-9_-]{22}$/

/** Links do not expire now; ones made before that still show their own date. */
export function buyerLinkExpires(expiresAt: string) {
	return Date.parse(expiresAt) - Date.now() < 50 * 365 * 86_400_000
}

type BuyerDeliveryHistory = V1Outputs["einvoiceFunctional"]["buyerDeliveryHistory"]
type BuyerShare = V1Outputs["einvoiceFunctional"]["getBuyerShare"]

export function findActiveBuyerQrShare(
	history: BuyerDeliveryHistory,
	reveal: (shareId: number) => Promise<BuyerShare>
) {
	return findActiveBuyerShare(history, "qr", reveal)
}

export async function findActiveBuyerShare(
	history: BuyerDeliveryHistory,
	channel: "link" | "qr",
	reveal: (shareId: number) => Promise<BuyerShare>
) {
	for (const event of history) {
		if (
			event.channel !== channel ||
			event.status !== "created" ||
			!event.canReveal ||
			!event.expiresAt ||
			!(Date.parse(event.expiresAt) > Date.now())
		)
			continue
		const share = await reveal(event.id)
		const url = channel === "qr" ? share?.buyerQrUrl : share?.buyerUrl
		if (share && url && Date.parse(share.expiresAt) > Date.now()) return share
	}
	return null
}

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

export function invoicePreviewPath(invoiceId: number) {
	return `${INVOICE_QR_PATH}?invoice=${invoiceId}`
}

function buyerInvoiceParts(value: string, localPath = false) {
	const text = value.trim()
	if (!text || text.startsWith("//") || text.includes("\\")) return null
	if (!/^https?:\/\//i.test(text) && !(localPath && text.startsWith("/"))) return null
	try {
		const url = new URL(text, "https://invoice.local")
		if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.search || url.hash)
			return null
		const match = /^(.*)\/buyer-invoice\/([A-Za-z0-9_-]{20,128})$/.exec(url.pathname)
		if (!match) return null
		return { url, basePath: match[1]!, path: `${BUYER_INVOICE_PREFIX}${match[2]}` }
	} catch {
		return null
	}
}

/**
 * Return a local buyer route, never a navigation to the scanned URL's external host.
 * A printed invoice code is left to `parseInvoiceQr`, so staff open the invoice itself.
 */
export function parseBuyerInvoiceQr(value: string): string | null {
	const path = buyerInvoiceParts(value, true)?.path
	return path && printedInvoiceId(path.slice(BUYER_INVOICE_PREFIX.length)) === null ? path : null
}

/** The invoice a printed code names, or null for any other buyer link. */
export function printedInvoiceId(token: string): number | null {
	return positiveId(PRINTED_INVOICE_TOKEN.exec(token)?.[1])
}

/**
 * Keep a server-issued public link authoritative. Only a loopback link is rebased
 * to the current public app or its configured phone-accessible address.
 */
export function publicBuyerInvoiceUrl(
	buyerUrl: string,
	browserOrigin: string,
	configuredAppUrl?: string | null
): string | null {
	const buyer = buyerInvoiceParts(buyerUrl)
	if (!buyer) return null
	if (!isLocalHost(buyer.url.hostname.replace(/^\[|\]$/g, ""))) return buyer.url.href
	const browser = originParts(browserOrigin)
	const configured = configuredAppUrl ? originParts(configuredAppUrl) : null
	const validConfigured = configuredAppUrl && buyerSafeOrigin(configuredAppUrl) ? configured : null
	if (browser && !isLocalHost(browser.hostname)) {
		const basePath =
			validConfigured?.origin === browser.origin ? validConfigured.basePath : buyer.basePath
		return `${browser.origin}${basePath}${buyer.path}`
	}
	if (validConfigured && !isLocalHost(validConfigured.hostname))
		return `${validConfigured.origin}${validConfigured.basePath}${buyer.path}`
	return buyer.url.href
}

function buyerSafeOrigin(value: string) {
	try {
		const url = new URL(value)
		return (
			/^https?:$/.test(url.protocol) && !url.username && !url.password && !url.search && !url.hash
		)
	} catch {
		return false
	}
}

function positiveId(value: string | null | undefined): number | null {
	if (!value || !/^[1-9]\d*$/.test(value)) return null
	const id = Number(value)
	if (!Number.isSafeInteger(id) || id <= 0) return null
	return id
}

/** Accepts a printed invoice code, the scan route or the older list URL, with or without an origin. */
export function parseInvoiceQr(value: string): number | null {
	const text = value.trim()
	if (!text) return null
	const printed = buyerInvoiceParts(text, true)
	if (printed) return printedInvoiceId(printed.path.slice(BUYER_INVOICE_PREFIX.length))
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
