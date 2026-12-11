import assert from "node:assert/strict"
import test from "node:test"

import { sanitizeExportUrl, scrubErrorReport, scrubErrorReportBreadcrumb } from "../dist/index.js"

test("export URLs lose path tokens and the whole query string", () => {
	assert.equal(
		sanitizeExportUrl("https://app.example/buyer-invoice/abc123?lang=en"),
		"https://app.example/buyer-invoice/[redacted]?[redacted]"
	)
	assert.equal(
		sanitizeExportUrl("/api/v1/invoices?search=123-456-789-000"),
		"/api/v1/invoices?[redacted]"
	)
	assert.equal(sanitizeExportUrl("/api/v1/health"), "/api/v1/health")
})

test("an error report keeps no cookies, body, query, user or sensitive headers", () => {
	const report = {
		request: {
			url: "https://api.example/api/v1/invoices?search=TIN-1",
			query_string: "search=TIN-1",
			cookies: { "qe.session_token": "s" },
			data: { buyerTin: "123-456-789-000", total: "1120.00" },
			headers: {
				"cookie": "qe.session_token=s",
				"authorization": "Bearer t",
				"user-agent": "UA",
				"x-forwarded-for": "203.0.113.9",
				"x-request-id": "req-12345678",
			},
		},
		user: { email: "a@b.example", ip_address: "203.0.113.9" },
		extra: { password: "p", invoiceNo: "000123" },
		tags: { request_id: "req-12345678" },
		exception: {
			values: [
				{ type: "DrizzleQueryError", value: "Failed query: select 1\nparams: a@b.example,secret" },
			],
		},
		breadcrumbs: [
			{ category: "console", message: "token=abc" },
			{ category: "fetch", data: { url: "/api/v1/einvoice/buyer/tok-1?x=1", method: "GET" } },
		],
	}
	const out = scrubErrorReport(report)
	const text = JSON.stringify(out)
	for (const leak of [
		"TIN-1",
		"123-456-789-000",
		"qe.session_token",
		"Bearer",
		"203.0.113.9",
		"a@b.example",
		"secret",
		"tok-1",
		"token=abc",
	]) {
		assert.equal(text.includes(leak), false, leak)
	}
	assert.deepEqual(out.request, {
		url: "https://api.example/api/v1/invoices?[redacted]",
		headers: { "user-agent": "UA", "x-request-id": "req-12345678" },
	})
	assert.equal(out.tags.request_id, "req-12345678")
	assert.equal(out.extra.invoiceNo, "000123")
	assert.equal(out.breadcrumbs.length, 1)
	assert.equal(report.user.email, "a@b.example", "the input is not mutated")
})

test("TIN-shaped numbers are redacted from messages, other numbers are kept", () => {
	const out = scrubErrorReport({
		message: "TIN 123-456-789-000 and 123456789 rejected for invoice 000123 on 2026-12-08",
		exception: { values: [{ value: "buyer 987 654 321 00000 invalid" }] },
	})
	assert.equal(
		out.message,
		"TIN [redacted] and [redacted] rejected for invoice 000123 on 2026-12-08"
	)
	assert.equal(out.exception.values[0].value, "buyer [redacted] invalid")
})

test("console breadcrumbs are dropped", () => {
	assert.equal(scrubErrorReportBreadcrumb({ category: "console", message: "x" }), null)
})
