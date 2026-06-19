import { expect, test, type Page } from "@playwright/test"

async function loginAsSuperAdministrator(page: Page) {
	await page.goto("/login")
	await page.getByRole("button", { name: /Super Administrator/ }).click()
	await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
})

test("invoice template preview uses invoice wording and compliance fields", async ({ page }) => {
	await page.goto("/accounting/receipt-template")

	await expect(page.getByRole("heading", { name: "Invoice Template" })).toBeVisible()
	await expect(page.getByText("SALES INVOICE")).toBeVisible()
	await expect(page.getByText("Invoice No.")).toBeVisible()
	await expect(page.getByText("SI-HO-2026-000001")).toBeVisible()
	await expect(page.getByText("ATP No.")).toBeVisible()
	await expect(page.getByText("PTU No.")).toBeVisible()
	await expect(page.getByText("Approved Series")).toBeVisible()
	await expect(page.getByText("Official Receipt")).toHaveCount(0)
	await expect(page.getByText("Received From")).toHaveCount(0)
})

test("sales document preview keeps receipt wording out of the primary sale", async ({ page }) => {
	await page.goto("/accounting/sales-invoice-official-receipt")
	await page.getByRole("button", { name: "Add Sales Invoice" }).click()

	await expect(page.getByText("Invoice")).toBeVisible()
	await expect(page.getByText("DRAFT-SI")).toBeVisible()
	await expect(page.getByText("Official Receipt")).toHaveCount(0)
	await expect(page.getByText("Receipt Preview")).toHaveCount(0)
})

test("payment collection page can still show payment receipt wording", async ({ page }) => {
	await page.goto("/accounting/payments")

	await expect(page.getByRole("heading", { name: "Payments" })).toBeVisible()
	await expect(page.getByText(/receipt/i).first()).toBeVisible()
})
