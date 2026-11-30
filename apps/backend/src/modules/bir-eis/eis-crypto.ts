import {
	constants,
	createCipheriv,
	createDecipheriv,
	createHmac,
	publicEncrypt,
	sign,
	type KeyObject,
} from "node:crypto"

/** Wire algorithms from the BIR certification API guide, sections 6.4–6.6. */
export function eisHmac(secret: string, datetime: string, method: string, path: string): string {
	return `Bearer ${createHmac("sha256", secret)
		.update(datetime + method + path, "utf8")
		.digest("base64")}`
}

function sessionBytes(secret: string): Buffer {
	if (!/^[\x20-\x7e]{32}$/.test(secret)) throw new Error("EIS_SESSION_KEY_INVALID")
	return Buffer.from(secret, "utf8")
}

export function eisEncrypt(content: string, secret: string): string {
	const key = sessionBytes(secret)
	// The published interoperability contract specifies the first 16 key bytes as IV.
	const cipher = createCipheriv("aes-256-cbc", key, key.subarray(0, 16))
	return Buffer.concat([cipher.update(content, "utf8"), cipher.final()]).toString("base64")
}

export function eisDecrypt(content: string, secret: string): string {
	if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(content))
		throw new Error("EIS_CIPHERTEXT_INVALID")
	const bytes = Buffer.from(content, "base64")
	if (!bytes.length || bytes.length % 16 !== 0) throw new Error("EIS_CIPHERTEXT_INVALID")
	const key = sessionBytes(secret)
	const decipher = createDecipheriv("aes-256-cbc", key, key.subarray(0, 16))
	return Buffer.concat([decipher.update(bytes), decipher.final()]).toString("utf8")
}

export function eisEncryptAuthentication(content: string, key: KeyObject): string {
	return publicEncrypt(
		{ key, padding: constants.RSA_PKCS1_PADDING },
		Buffer.from(content)
	).toString("base64")
}

export function eisSignDocument(document: Record<string, unknown>, keyId: string, key: KeyObject) {
	const header = Buffer.from(JSON.stringify({ alg: "RS256", kid: keyId })).toString("base64url")
	const payload = Buffer.from(JSON.stringify(document)).toString("base64url")
	const signingInput = `${header}.${payload}`
	const signature = sign("RSA-SHA256", Buffer.from(signingInput), {
		key,
		padding: constants.RSA_PKCS1_PADDING,
	}).toString("base64url")
	return `${signingInput}.${signature}`
}

export function eisManilaDatetime(now: Date): string {
	if (!Number.isFinite(now.getTime())) throw new Error("EIS_CLOCK_INVALID")
	return new Date(now.getTime() + 8 * 60 * 60 * 1_000)
		.toISOString()
		.replace(/[-:T]/g, "")
		.slice(0, 14)
}
