import { expect, test, type Page } from "@playwright/test"

async function loginAsSuperAdministrator(page: Page) {
	await page.goto("/login")
	await page.getByRole("button", { name: "Open demo accounts" }).click()
	await page.getByRole("button", { name: /Complete demo/i }).click()
	await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
}

test("Purchase Invoices shows seeded data and opens a live add modal", async ({ page }) => {
	await loginAsSuperAdministrator(page)
	await page.goto("/accounting/accounts-payable")

	await expect(page.getByRole("heading", { name: "Purchase Invoices" })).toBeVisible()
	await expect(page.getByRole("button", { name: "Add Purchase Invoice" })).toBeVisible()
	await expect(page.getByRole("button", { name: "Add Purchase Order" })).toHaveCount(0)
	await expect(page.getByRole("button", { name: "Add Voucher" })).toHaveCount(0)
	await expect(page.locator("tbody tr").first()).not.toContainText("No purchase invoices yet")

	await page.getByRole("button", { name: "Add Purchase Invoice" }).click()
	const dialog = page.getByRole("dialog", { name: "Create Purchase Invoice" })
	await expect(dialog).toBeVisible()
	await expect(dialog.getByLabel("Purchase Invoice No.")).toHaveValue("PINV-2026-0005")
	await expect(dialog.getByLabel("Description")).toHaveValue("Office supplies")

	await dialog.getByLabel("Purchase Invoice No.").fill("LIVE-PINV-001")
	await dialog.getByLabel("Description").fill("Live purchase preview item")
	await dialog.getByLabel("Quantity").fill("3")
	await dialog.getByLabel("Unit Cost").fill("500")
	await dialog.getByLabel("Tax Amount").fill("180")
	await dialog.getByLabel("Notes").fill("Live preview note")

	await expect(dialog).toContainText("LIVE-PINV-001")
	await expect(dialog).toContainText("Live purchase preview item")
	await expect(dialog).toContainText("PHP 1,500.00")
	await expect(dialog).toContainText("PHP 180.00")
	await expect(dialog).toContainText("PHP 1,680.00")
	await expect(dialog).toContainText("Live preview note")
})
