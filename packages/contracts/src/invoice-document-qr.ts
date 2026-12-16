import { qrcodegen } from "./vendor/qrcodegen.js"

const PRINTED_PUBLIC_PATH =
	/^(?:\/[A-Za-z0-9._~-]+)*\/buyer-invoice\/p1_([1-9]\d{0,9})_[A-Za-z0-9_-]{22}$/

/**
 * A document QR opens the public copy signed for that printed invoice, or the authenticated
 * invoice lookup. Expiring buyer sharing links are never printed.
 */
export function normalizedInvoiceQrUrl(value: unknown): string | null {
	if (typeof value !== "string" || value.length > 1024) return null
	const text = value.trim()
	if (
		!text ||
		/[\s\x00-\x1f\x7f\\?#<>"']/.test(text) ||
		!/^https?:\/\//i.test(text) ||
		/^https?:\/\/[^/]*@/i.test(text)
	)
		return null
	try {
		const url = new URL(text)
		if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.search || url.hash)
			return null
		const match =
			/^(?:\/[A-Za-z0-9._~-]+)*\/accounting\/sales-invoice\/scan\/([1-9]\d*)$/.exec(url.pathname) ??
			PRINTED_PUBLIC_PATH.exec(url.pathname)
		if (
			!match ||
			!Number.isSafeInteger(Number(match[1])) ||
			Number(match[1]) <= 0 ||
			url.href.length > 1024
		)
			return null
		return url.href
	} catch {
		return null
	}
}

/** Numeric module paths are generated locally; no caller-supplied SVG or remote assets. */
export function invoiceDocumentQrSvg(value: unknown): string {
	const url = normalizedInvoiceQrUrl(value)
	if (!url) return ""
	const qr = qrcodegen.QrCode.encodeText(url, qrcodegen.QrCode.Ecc.MEDIUM)
	const label = url.includes("/buyer-invoice/")
		? "Invoice QR code"
		: "Invoice lookup QR code; sign-in required"
	const quiet = 4
	const size = qr.size + quiet * 2
	const paths: string[] = []
	for (let y = 0; y < qr.size; y++) {
		for (let x = 0; x < qr.size;) {
			if (!qr.getModule(x, y)) {
				x++
				continue
			}
			const start = x
			while (x < qr.size && qr.getModule(x, y)) x++
			const length = x - start
			paths.push(`M${start + quiet},${y + quiet}h${length}v1h-${length}z`)
		}
	}
	return `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="0 0 ${size} ${size}" role="img" aria-label="${label}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${paths.join("")}" fill="#000"/></svg>`
}

export function invoiceDocumentQrMarkup(value: unknown): string {
	const svg = invoiceDocumentQrSvg(value)
	return svg ? `<section class="qb-receipt-invoice-qr"><div>${svg}</div></section>` : ""
}
