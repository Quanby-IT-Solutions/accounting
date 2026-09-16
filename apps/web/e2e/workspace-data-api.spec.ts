/* eslint-disable no-restricted-properties */
import { expect, test } from "@playwright/test"

// Run with a web server whose DATABASE_URL is unset or unreachable: these APIs
// must use the authenticated backend connection, including in standalone builds.
test.skip(!process.env.PLAYWRIGHT_BASE_URL, "Use the isolated QA server")
const paths = [
	"/api/v1/workspace-data/route-access",
	"/api/setup/checklist",
	"/api/setup/issuing-scope",
	"/api/setup/document-series",
	"/api/setup/document-series/resolve?documentType=sales_invoice",
	"/api/accounting/dashboard",
	"/api/v1/products-services",
	"/api/v1/customers",
	"/api/v1/branches",
	"/api/v1/pos-terminals",
]

test("company data loads through the backend without a web database connection", async ({
	request,
}) => {
	const origin = new URL(test.info().project.use.baseURL!).origin
	const login = await request.post("/api/v1/auth/sign-in/email", {
		headers: { Origin: origin },
		data: { email: "admin@quanby.com", password: "password123" },
	})
	expect(login.status()).toBe(200)
	for (const path of paths) {
		const response = await request.get(path)
		expect(response.status(), `${path}: ${await response.text()}`).toBe(200)
		expect(response.headers()["cache-control"]).toContain("no-store")
	}
	const scope = await (await request.get("/api/setup/issuing-scope")).json()
	const dashboard = await (await request.get("/api/accounting/dashboard")).json()
	expect(scope.companyId).toBeTruthy()
	expect(dashboard.companyId).toBe(scope.companyId)
	const missing = await request.get("/api/accounting/financial-statements/runs/999999999")
	expect(missing.status()).toBe(404)
})

test("data routes reject anonymous requests", async ({ request }) => {
	for (const path of [...paths, "/api/accounting/financial-statements/runs/1"]) {
		const response = await request.get(path)
		expect(response.status(), path).toBe(401)
	}
})

test("catalog and series mutations reject anonymous requests", async ({ request }) => {
	for (const path of [
		"/api/v1/products-services",
		"/api/v1/customers",
		"/api/v1/branches",
		"/api/v1/pos-terminals",
		"/api/setup/document-series",
	]) {
		expect((await request.post(path, { data: {} })).status(), path).toBe(401)
	}
	for (const method of ["PATCH", "DELETE"]) {
		expect(
			(await request.fetch("/api/setup/document-series?id=1", { method, data: {} })).status()
		).toBe(401)
	}
})
