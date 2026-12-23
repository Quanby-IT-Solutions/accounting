import { createHmac, timingSafeEqual } from "node:crypto"

/** Resend signs webhooks the Svix way: HMAC-SHA256 of `${id}.${timestamp}.${body}`. */
export const RESEND_WEBHOOK_TOLERANCE_SECONDS = 5 * 60

export type ResendWebhookHeaders = {
	id: string | undefined
	timestamp: string | undefined
	signature: string | undefined
}

function secretKey(secret: string): Buffer | null {
	const encoded = secret.trim().replace(/^whsec_/, "")
	if (!encoded || !/^[A-Za-z0-9+/=]+$/.test(encoded)) return null
	const key = Buffer.from(encoded, "base64")
	return key.length ? key : null
}

/**
 * True only when one of the `v1,<base64>` signatures matches the raw body and the
 * timestamp is within five minutes of `nowSeconds` (replay protection).
 */
export function verifyResendWebhook(
	secret: string,
	headers: ResendWebhookHeaders,
	rawBody: Buffer,
	nowSeconds = Math.floor(Date.now() / 1000)
): boolean {
	const key = secretKey(secret)
	const { id, timestamp, signature } = headers
	if (!key || !id || !timestamp || !signature) return false
	if (id.length > 200 || !/^\d{1,12}$/.test(timestamp) || signature.length > 4096) return false
	if (Math.abs(nowSeconds - Number(timestamp)) > RESEND_WEBHOOK_TOLERANCE_SECONDS) return false
	const expected = createHmac("sha256", key).update(`${id}.${timestamp}.`).update(rawBody).digest()
	return signature.split(" ").some(part => {
		const [version, value] = part.split(",", 2)
		if (version !== "v1" || !value) return false
		const given = Buffer.from(value, "base64")
		return given.length === expected.length && timingSafeEqual(given, expected)
	})
}
