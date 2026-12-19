import { createHmac } from "node:crypto"

import { verifyResendWebhook } from "./resend-webhook-signature"

// A made-up key for tests only.
const key = Buffer.from("synthetic-test-signing-key-0123456789")
const secret = `whsec_${key.toString("base64")}`
const body = Buffer.from(JSON.stringify({ type: "email.delivered", data: { email_id: "abc" } }))
const now = 1_800_000_000

function sign(id: string, timestamp: string, raw: Buffer, signingKey = key) {
	return createHmac("sha256", signingKey).update(`${id}.${timestamp}.`).update(raw).digest("base64")
}

describe("verifyResendWebhook", () => {
	const id = "msg_test_1"
	const timestamp = String(now)

	it("accepts a body signed with the secret", () => {
		const signature = `v1,${sign(id, timestamp, body)}`
		expect(verifyResendWebhook(secret, { id, timestamp, signature }, body, now)).toBe(true)
	})

	it("accepts any matching signature in the list", () => {
		const signature = `v1,AAAA v1,${sign(id, timestamp, body)}`
		expect(verifyResendWebhook(secret, { id, timestamp, signature }, body, now)).toBe(true)
	})

	it("refuses a changed body, another key, or missing headers", () => {
		const signature = `v1,${sign(id, timestamp, body)}`
		expect(verifyResendWebhook(secret, { id, timestamp, signature }, Buffer.from("{}"), now)).toBe(
			false
		)
		const other = `v1,${sign(id, timestamp, body, Buffer.from("another-key"))}`
		expect(verifyResendWebhook(secret, { id, timestamp, signature: other }, body, now)).toBe(false)
		expect(verifyResendWebhook(secret, { id: undefined, timestamp, signature }, body, now)).toBe(
			false
		)
		expect(verifyResendWebhook("", { id, timestamp, signature }, body, now)).toBe(false)
	})

	it("refuses a timestamp more than five minutes away", () => {
		const old = String(now - 301)
		const signature = `v1,${sign(id, old, body)}`
		expect(verifyResendWebhook(secret, { id, timestamp: old, signature }, body, now)).toBe(false)
	})
})
