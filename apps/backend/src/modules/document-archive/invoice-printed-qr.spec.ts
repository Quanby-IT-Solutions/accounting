import { randomBytes } from "node:crypto"

import {
	printedInvoiceQrExpiry,
	printedInvoiceQrUrl,
	printedInvoiceTokenId,
	requirePrintedInvoiceQrUrl,
	verifyPrintedInvoiceToken,
} from "./invoice-printed-qr"

const frontend = "https://invoices.example.test/app/"
const saved = {
	auth: process.env.BETTER_AUTH_SECRET,
	dedicated: process.env.BUYER_SHARE_SIGNING_SECRET,
}
const tokenOf = (url: string | null) => url!.split("/").at(-1)!

beforeEach(() => {
	process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("base64")
	delete process.env.BUYER_SHARE_SIGNING_SECRET
})
afterAll(() => {
	if (saved.auth === undefined) delete process.env.BETTER_AUTH_SECRET
	else process.env.BETTER_AUTH_SECRET = saved.auth
	if (saved.dedicated === undefined) delete process.env.BUYER_SHARE_SIGNING_SECRET
	else process.env.BUYER_SHARE_SIGNING_SECRET = saved.dedicated
})

describe("the QR printed on an issued invoice", () => {
	it("is a stable, printable public address for that one invoice", () => {
		const url = printedInvoiceQrUrl("company-a", 896, frontend)
		expect(url).toMatch(
			/^https:\/\/invoices\.example\.test\/app\/buyer-invoice\/p1_896_[A-Za-z0-9_-]{22}$/
		)
		expect(printedInvoiceQrUrl("company-a", 896, frontend)).toBe(url)
		expect(requirePrintedInvoiceQrUrl("company-a", 896, frontend)).toBe(url)
		expect(printedInvoiceTokenId(tokenOf(url))).toBe(896)
		expect(verifyPrintedInvoiceToken(tokenOf(url), "company-a", 896)).toBe(true)
	})

	it("cannot be changed to open another invoice or company", () => {
		const token = tokenOf(printedInvoiceQrUrl("company-a", 896, frontend))
		expect(verifyPrintedInvoiceToken(token.replace("_896_", "_897_"), "company-a", 897)).toBe(false)
		expect(verifyPrintedInvoiceToken(token, "company-a", 897)).toBe(false)
		expect(verifyPrintedInvoiceToken(token, "company-b", 896)).toBe(false)
		expect(verifyPrintedInvoiceToken(`p1_896_${"A".repeat(22)}`, "company-a", 896)).toBe(false)
	})

	it("stays valid after a dedicated signing key is added, but not under another key", () => {
		const token = tokenOf(printedInvoiceQrUrl("company-a", 896, frontend))
		process.env.BUYER_SHARE_SIGNING_SECRET = randomBytes(32).toString("base64url")
		expect(verifyPrintedInvoiceToken(token, "company-a", 896)).toBe(true)
		const dedicated = tokenOf(printedInvoiceQrUrl("company-a", 896, frontend))
		expect(dedicated).not.toBe(token)
		process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("base64")
		expect(verifyPrintedInvoiceToken(dedicated, "company-a", 896)).toBe(true)
		expect(verifyPrintedInvoiceToken(token, "company-a", 896)).toBe(false)
	})

	it("keeps the staff lookup when no strong signing key exists, and trusts no code", () => {
		const token = tokenOf(printedInvoiceQrUrl("company-a", 896, frontend))
		process.env.BETTER_AUTH_SECRET = "change-me-placeholder"
		expect(printedInvoiceQrUrl("company-a", 896, frontend)).toBe(
			"https://invoices.example.test/app/accounting/sales-invoice/scan/896"
		)
		expect(verifyPrintedInvoiceToken(token, "company-a", 896)).toBe(false)
		expect(printedInvoiceQrUrl("company-a", 896, "")).toBeNull()
	})

	it("leaves other buyer tokens to the sharing links and does not expire in practice", () => {
		for (const token of [`p1_0_${"A".repeat(22)}`, `p1_9999999999_${"A".repeat(22)}`, "b1q_abc"])
			expect(printedInvoiceTokenId(token)).toBeNull()
		expect(printedInvoiceQrExpiry(new Date("2026-12-16T00:00:00Z")).toISOString()).toBe(
			"2126-12-16T00:00:00.000Z"
		)
	})
})
