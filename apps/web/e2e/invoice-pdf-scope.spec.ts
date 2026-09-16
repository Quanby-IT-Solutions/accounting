/* eslint-disable no-restricted-properties */
import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"

test.skip(
	!process.env.PLAYWRIGHT_BASE_URL || !process.env.INVOICE_TEST_EMAIL,
	"Requires an isolated, completed QA company"
)
test("invoice types follow company scope and previews download actual PDFs", async ({ page }) => {
	test.setTimeout(150_000)
	const base = new URL(test.info().project.use.baseURL!).origin
	expect(
		(
			await page.request.post("/api/v1/auth/sign-in/email", {
				headers: { Origin: base },
				data: { email: process.env.INVOICE_TEST_EMAIL, password: "password123" },
			})
		).ok()
	).toBeTruthy()
	const original = (
		await (await page.request.get("/api/setup/module-records?module=company-profile")).json()
	).records[0]
	try {
		for (const [scope, title] of [
			["Goods", "Sales Invoice"],
			["Service", "Service Invoice"],
			["Goods and Services", "Sales Invoice"],
		]) {
			expect(
				(
					await page.request.post("/api/v1/setup/save-step", {
						data: { step: "company", draft: { ...original, issuingScope: scope } },
					})
				).ok()
			).toBeTruthy()
			await page.goto("/accounting/sales-invoice?create=1", { waitUntil: "domcontentloaded" })
			const type = page.locator("#invoice-document-type")
			await expect(type).toContainText(title!)
			if (scope === "Goods and Services") {
				await expect(type).toBeEnabled()
				await type.click()
				await page.getByRole("option", { name: /Service Invoice/ }).click()
				await expect(type).toContainText("Service Invoice")
			} else {
				await expect(type).toBeDisabled()
				const company = await (await page.request.get("/api/setup/issuing-scope")).json()
				const invalid = await page.request.post("/api/v1/sales-invoice-official-receipt/invoices", {
					data: {
						companyId: company.companyId,
						branchId: 1,
						terminalId: 1,
						customerId: 1,
						transactionDate: "2026-09-16",
						documentType: scope === "Goods" ? "service_invoice" : "sales_invoice",
						lineItems: [{ quantity: "1", unitPrice: "100" }],
					},
				})
				expect(invalid.status()).toBe(400)
				expect(await invalid.text()).toContain("Your company issues")
			}
			await expect(page.getByTitle("Invoice PDF preview")).toBeVisible({ timeout: 45_000 })
			const downloaded = page.waitForEvent("download")
			await page.getByRole("button", { name: "Download / Export PDF" }).click()
			const file = await downloaded
			expect(file.suggestedFilename()).toMatch(/^invoice-.+\.pdf$/)
			const buffer = await readFile((await file.path())!)
			expect(buffer.subarray(0, 5).toString()).toBe("%PDF-")
			expect(buffer.length).toBeGreaterThan(1000)
		}
	} finally {
		await page.request.post("/api/v1/setup/save-step", {
			data: { step: "company", draft: original },
		})
	}
})

test("saved invoice PDFs use stored sales/service records and reject another company", async ({
	request,
}) => {
	const base = new URL(test.info().project.use.baseURL!).origin
	expect(
		(
			await request.post("/api/v1/auth/sign-in/email", {
				headers: { Origin: base },
				data: { email: "admin@quanby.com", password: "password123" },
			})
		).ok()
	).toBeTruthy()
	for (const id of [1, 5]) {
		const response = await request.post("/api/accounting/invoice-pdf", { data: { id } })
		expect(response.ok(), response.statusText()).toBeTruthy()
		expect(response.headers()["content-type"]).toContain("application/pdf")
		const buffer = await response.body()
		expect(buffer.subarray(0, 5).toString()).toBe("%PDF-")
		expect(buffer.length).toBeGreaterThan(1000)
	}
	expect(
		(
			await request.post("/api/v1/auth/sign-in/email", {
				headers: { Origin: base },
				data: { email: process.env.INVOICE_TEST_EMAIL, password: "password123" },
			})
		).ok()
	).toBeTruthy()
	expect((await request.post("/api/accounting/invoice-pdf", { data: { id: 1 } })).ok()).toBeFalsy()
})
