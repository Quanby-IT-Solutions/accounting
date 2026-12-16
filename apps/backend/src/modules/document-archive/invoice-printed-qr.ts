import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto"

import { classifyAuthSecret } from "@repo/auth/secret-schema"

import { invoiceDocumentQrUrl, requireInvoiceDocumentQrUrl } from "./invoice-qr-rendition"

const KEY_PURPOSE = "quanby/invoicing/printed-invoice-qr/v1"
// The 128-bit signature keeps the printed code small enough to scan; an invoice ID alone opens nothing.
const SIGNATURE_LENGTH = 22
const TOKEN_PATTERN = /^p1_([1-9]\d{0,9})_([A-Za-z0-9_-]{22})$/
const STAFF_SCAN_PATH = /\/accounting\/sales-invoice\/scan\/\d+$/
const PRINTED_QR_YEARS = 100

/** The dedicated key signs when configured; codes signed before it was added stay valid. */
function printedQrKeys() {
	const dedicated = process.env.BUYER_SHARE_SIGNING_SECRET?.trim()
	const auth = process.env.BETTER_AUTH_SECRET
	return [
		dedicated && /^[A-Za-z0-9_-]{43}$/.test(dedicated) ? dedicated : undefined,
		classifyAuthSecret(auth) === "ok" ? auth : undefined,
	]
		.filter((secret): secret is string => Boolean(secret))
		.map(secret => Buffer.from(hkdfSync("sha256", secret, "", KEY_PURPOSE, 32)))
}

function signature(key: Buffer, companyId: string, invoiceId: number) {
	return createHmac("sha256", key)
		.update(JSON.stringify([companyId, invoiceId]))
		.digest("base64url")
		.slice(0, SIGNATURE_LENGTH)
}

/** The invoice a printed code names. Nothing may be shown until `verifyPrintedInvoiceToken` passes. */
export function printedInvoiceTokenId(token: string) {
	const id = Number(TOKEN_PATTERN.exec(token)?.[1])
	return Number.isSafeInteger(id) && id <= 2_147_483_647 ? id : null
}

export function verifyPrintedInvoiceToken(token: string, companyId: string, invoiceId: number) {
	const match = TOKEN_PATTERN.exec(token)
	if (!match || Number(match[1]) !== invoiceId) return false
	const supplied = Buffer.from(match[2]!)
	return printedQrKeys().some(key =>
		timingSafeEqual(supplied, Buffer.from(signature(key, companyId, invoiceId)))
	)
}

/** A printed code does not expire (owner, 2026-12-17): a hundred years from the invoice date. */
export function printedInvoiceQrExpiry(invoiceDate: Date) {
	const expires = new Date(invoiceDate)
	expires.setUTCFullYear(expires.getUTCFullYear() + PRINTED_QR_YEARS)
	return expires
}

function publicUrl(staffUrl: string, companyId: string, invoiceId: number) {
	const [key] = printedQrKeys()
	// Without a signing key the code keeps the staff lookup, which needs a sign-in.
	if (!key || !companyId) return staffUrl
	return staffUrl.replace(
		STAFF_SCAN_PATH,
		`/buyer-invoice/p1_${invoiceId}_${signature(key, companyId, invoiceId)}`
	)
}

/** The address printed on an issued invoice: its public copy, opened by a signed code. */
export function printedInvoiceQrUrl(
	companyId: string,
	invoiceId: number,
	frontendUrl = process.env.FRONTEND_URL
) {
	const staffUrl = invoiceDocumentQrUrl(invoiceId, frontendUrl)
	return staffUrl && publicUrl(staffUrl, companyId, invoiceId)
}

export function requirePrintedInvoiceQrUrl(
	companyId: string,
	invoiceId: number,
	frontendUrl?: string
) {
	return publicUrl(requireInvoiceDocumentQrUrl(invoiceId, frontendUrl), companyId, invoiceId)
}
