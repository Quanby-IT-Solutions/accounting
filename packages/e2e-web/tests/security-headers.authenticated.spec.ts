import { expect, test } from "@playwright/test"

/**
 * E2E-4: security headers seen by the browser through the web app.
 * Default profile: today's four headers. With SECURITY_HEADERS_PROFILE=strict
 * (API-1), also CSP and CORP, and the docs page gets its own CSP. CI runs this
 * file once in each mode.
 */
const strict = process.env.SECURITY_HEADERS_PROFILE?.trim().toLowerCase() === "strict"

const TODAYS = {
	"x-content-type-options": "nosniff",
	"x-frame-options": "SAMEORIGIN",
	"referrer-policy": "strict-origin-when-cross-origin",
	"cache-control": "private, no-store",
}

test(`API responses carry the ${strict ? "strict" : "default"} header set`, async ({ page }) => {
	await page.goto("/dashboard")
	for (const path of ["/api/v1/health", "/api/v1/sales-invoice-official-receipt/invoices"]) {
		const response = await page.request.get(path)
		expect(response.status(), path).toBeLessThan(500)
		const headers = response.headers()
		expect(headers, path).toMatchObject(TODAYS)
		if (strict) {
			expect(headers["cross-origin-resource-policy"], path).toBe("same-site")
		} else {
			expect(headers["cross-origin-resource-policy"], path).toBeUndefined()
		}
		// Through the web app, Next.js's own page CSP (next.config.ts) applies to its /api
		// proxy routes in both profiles, as today; the backend's CSP is checked directly below.
	}
	const backend = process.env.E2E_BACKEND_URL ?? "http://localhost:3000"
	const direct = await page.request.get(`${backend}/api/v1/health`)
	if (strict) expect(direct.headers()["content-security-policy"]).toBe("default-src 'none'; frame-ancestors 'self'")
	else expect(direct.headers()["content-security-policy"]).toBeUndefined()
})

test("the API docs page keeps working under the active profile", async ({ page }) => {
	const backend = process.env.E2E_BACKEND_URL ?? "http://localhost:3000"
	const response = await page.request.get(`${backend}/api/v1/docs`)
	expect(response.status()).toBe(200)
	const csp = response.headers()["content-security-policy"]
	if (strict) expect(csp).toMatch(/script-src 'nonce-[^']+' https:\/\/cdn\.jsdelivr\.net\/npm\/@scalar\/api-reference@/)
	else expect(csp).toBeUndefined()
})

// The ticket also asks that "the invoice PDF preview still renders in its frame"
// under strict. That needs an issued invoice, which the E2E-5 journey creates;
// the assertion belongs there. API-1's unit spec covers the PDF CSP exemption.
test.skip("the invoice PDF preview renders in its frame under strict (E2E-5 creates the invoice)", () => {})
