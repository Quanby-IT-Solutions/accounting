import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import {
	isMoneyDetailPath,
	logBody,
	redact,
	redactHeaders,
	redactSqlParams,
	REDACTED_VALUE,
	REDACTION_CLASSES,
	sanitizeLogQuery,
	sanitizeLogUrl,
	scrubEventProperties,
} from "../dist/index.js"

const R = REDACTED_VALUE

test("the replacement is [redacted] and the manifest mirrors the classes", () => {
	assert.equal(R, "[redacted]")
	const manifest = JSON.parse(readFileSync(new URL("../src/redaction-manifest.json", import.meta.url), "utf8"))
	assert.equal(manifest.replacement, R)
	assert.deepEqual(manifest.classes, REDACTION_CLASSES)
})

test("every class is redacted, at any depth and in any key style", () => {
	const input = {
		password: "p",
		user: { Email: "a@b.test", phone: "0917", address: { line1: "x" } },
		seller: { tin: "123-456-789-000", tinBranchCode: "00000", nested: [{ buyer_tin: "1" }] },
		session: { session_token: "s", "Session-Token": "s2", buyerLinkToken: "b" },
		pdfUrl: "https://bucket/x.pdf?X-Amz-Signature=abc",
		headers: { authorization: "Bearer t", "x-qlegal-api-key": "k" },
		keep: "visible",
	}
	const out = redact(input)
	assert.equal(out.password, R)
	assert.equal(out.user.Email, R)
	assert.equal(out.user.phone, R)
	assert.equal(out.user.address, R)
	assert.equal(out.seller.tin, R)
	assert.equal(out.seller.tinBranchCode, R)
	assert.equal(out.seller.nested[0].buyer_tin, R)
	assert.equal(out.session.session_token, R)
	assert.equal(out.session["Session-Token"], R)
	assert.equal(out.session.buyerLinkToken, R)
	assert.equal(out.pdfUrl, R)
	assert.equal(out.headers.authorization, R)
	assert.equal(out.headers["x-qlegal-api-key"], R)
	assert.equal(out.keep, "visible")
	assert.equal(input.password, "p", "input is not mutated")
	const serialized = JSON.stringify(out)
	for (const secret of ["a@b.test", "123-456-789-000", "Bearer t", "abc"]) assert.ok(!serialized.includes(secret), secret)
})

test("deep or cyclic-looking values are truncated, not passed through", () => {
	let deep = { password: "p" }
	for (let i = 0; i < 10; i++) deep = { inner: deep }
	assert.ok(!JSON.stringify(redact(deep)).includes('"p"'))
})

test("URLs lose query credentials and path tokens", () => {
	assert.equal(sanitizeLogUrl("/api/v1/auth/verify-email?token=abc&callbackURL=/x"), `/api/v1/auth/verify-email?token=${R}&callbackURL=/x`)
	assert.equal(sanitizeLogUrl("/api/v1/einvoice/buyer/tok123/pdf"), `/api/v1/einvoice/buyer/${R}/pdf`)
	assert.equal(sanitizeLogUrl("/buyer-invoice/tok123"), `/buyer-invoice/${R}`)
	assert.equal(sanitizeLogUrl("/api/v1/auth/reset-password/tok?callbackURL=/l"), `/api/v1/auth/reset-password/${R}?callbackURL=/l`)
	assert.equal(sanitizeLogUrl("/x?TIN=1&page=2&email=a%40b"), `/x?TIN=${R}&page=2&email=${R}`)
	assert.equal(sanitizeLogUrl("/plain/path"), "/plain/path")
	assert.deepEqual(sanitizeLogQuery({ token: "t", page: "1", tin: "9" }), { token: R, page: "1", tin: R })
	assert.equal(redact({ url: "/x?token=t" }).url, `/x?token=${R}`)
})

test("invoice, credit and refund bodies become a byte count", () => {
	for (const path of ["/api/v1/sales-invoice-official-receipt/invoices", "/api/v1/invoice-credits/refunds", "/api/v1/einvoice/manual-invoices", "/api/v1/accounting/invoice-pdf"]) {
		assert.equal(isMoneyDetailPath(path), true, path)
		assert.deepEqual(logBody(path, { lines: [{ amount: "100.00", customerName: "X" }] }), { bytes: 50 })
	}
	assert.equal(isMoneyDetailPath("/api/v1/auth/sign-in/email"), false)
	assert.deepEqual(logBody("/api/v1/auth/sign-in/email", { email: "a@b", password: "p", rememberMe: true }), {
		email: R,
		password: R,
		rememberMe: true,
	})
	assert.equal(logBody("/x", undefined), undefined)
})

test("headers, SQL params and analytics properties use the same policy", () => {
	assert.deepEqual(redactHeaders({ cookie: "c", "content-type": "application/json", Authorization: "a" }), {
		cookie: R,
		"content-type": "application/json",
		Authorization: R,
	})
	assert.equal(redactSqlParams("Failed query: select 1 where t = $1\nparams: tok,a@b"), `Failed query: select 1 where t = $1\nparams: ${R}`)
	assert.deepEqual(scrubEventProperties({ $current_url: "/x?token=t", email: "e", plan: "v1" }), {
		$current_url: `/x?token=${R}`,
		email: R,
		plan: "v1",
	})
})
