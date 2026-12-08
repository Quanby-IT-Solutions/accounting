import type { ReadableSpan, SpanExporter } from "@opentelemetry/sdk-trace-base"

import { ScrubbingSpanExporter, scrubSpanAttributes } from "./scrubbing-span-exporter"

describe("span scrubbing (OBS-4, risky flow F7)", () => {
	it("drops credential, personal and bind-value attributes", () => {
		const scrubbed = scrubSpanAttributes({
			"http.request.header.authorization": ["Bearer abc"],
			"http.request.header.cookie": ["qe.session_token=abc"],
			"http.request.header.user-agent": ["test"],
			"enduser.email": "a@b.example",
			"db.statement": "select * from users where id = $1",
			"db.statement.parameters": '["user-1"]',
			"db.query.parameter.0": "user-1",
			"http.method": "GET",
		})
		expect(scrubbed).toEqual({
			"http.request.header.user-agent": ["test"],
			"db.statement": "select * from users where id = $1",
			"http.method": "GET",
		})
	})

	it("redacts buyer-link tokens and drops query strings (search text) in URLs and span names", async () => {
		const exported: ReadableSpan[] = []
		const inner: SpanExporter = {
			export: (spans, done) => {
				exported.push(...spans)
				done({ code: 0 })
			},
			shutdown: async () => undefined,
		}
		const span = {
			name: "GET /api/v1/einvoice/buyer/secret-token-123",
			attributes: {
				"http.target": "/api/v1/einvoice/buyer/secret-token-123?token=abc&lang=en",
				"url.full": "http://localhost:3000/api/v1/invoices?search=123-456-789-000",
				"url.query": "token=abc&lang=en",
			},
			events: [
				{ name: "exception", attributes: { "exception.message": "failed GET /x?token=abc" } },
			],
			links: [],
		} as unknown as ReadableSpan
		new ScrubbingSpanExporter(inner).export([span], () => undefined)
		const [out] = exported
		expect(out!.name).not.toContain("secret-token-123")
		expect(JSON.stringify(out!.attributes)).not.toMatch(
			/secret-token-123|token=abc|123-456-789-000/
		)
		expect(out!.attributes["url.query"]).toBe("[redacted]")
		expect(out!.attributes["url.full"]).toBe("http://localhost:3000/api/v1/invoices?[redacted]")
		expect(JSON.stringify(out!.events)).not.toContain("token=abc")
		expect(span.name).toContain("secret-token-123")
	})
})
