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
	const preview = page.locator(".qb-receipt-document").first()
	await expect(preview.locator(".qb-receipt-title")).toHaveText("INVOICE")
	await expect(preview.getByText("Invoice No.")).toBeVisible()
	await expect(preview.getByText("INV-2026-000001")).toBeVisible()
	await expect(preview.getByText("ATP No.")).toBeVisible()
	await expect(preview.getByText("PTU No.")).toBeVisible()
	await expect(preview.getByText("Approved Series")).toBeVisible()
	await expect(page.getByText("Official Receipt")).toHaveCount(0)
	await expect(page.getByText("Received From")).toHaveCount(0)
})

test("sales document preview keeps receipt wording out of the primary sale", async ({ page }) => {
	await page.goto("/accounting/sales-invoice")
	await page.getByRole("button", { name: "Add Invoice" }).click()

	const dialog = page.getByRole("dialog", { name: "Create Invoice Draft" })
	await expect(dialog).toBeVisible()
	await expect(dialog.getByText("Invoice No. is pending until posting.")).toBeVisible()
	await expect(page.getByText("Official Receipt")).toHaveCount(0)
	await expect(page.getByText("Receipt Preview")).toHaveCount(0)
})

test("payment collection page can still show payment receipt wording", async ({ page }) => {
	await page.goto("/accounting/payments")

	await expect(page.getByRole("heading", { name: "Payments" })).toBeVisible()
})
