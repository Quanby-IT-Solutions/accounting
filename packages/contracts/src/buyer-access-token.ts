import { createHash, randomBytes } from "node:crypto"

export function newBuyerAccessToken() {
	return randomBytes(32).toString("base64url")
}

export function hashBuyerAccessToken(token: string) {
	return createHash("sha256").update(token).digest("hex")
}

/** Public customer page. This is not the staff scan route. */
export function customerInvoiceUrl(origin: string, token: string) {
	const base = origin.replace(/\/$/, "")
	return `${base}/i/${token}`
}
