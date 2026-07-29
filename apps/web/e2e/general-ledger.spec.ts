import { expect, test, type Page } from "@playwright/test"

async function loginAsSuperAdministrator(page: Page) {
	await page.goto("/login")
	await page.getByRole("button", { name: /complete demo|Super Administrator/i }).click()
	await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
}

test("ledger register exposes the workbook-aligned fields", async ({ page }) => {
	await loginAsSuperAdministrator(page)
	await page.goto("/accounting/general-ledger")
	await expect(page.getByRole("heading", { name: "General Ledger" })).toBeVisible({
		timeout: 45_000,
	})

	for (const heading of [
		"GL DATE",
		"BRIEF DESCRIPTION / EXPLANATION",
		"REFERENCE",
		"ACCOUNT TITLE",
		"DEBIT",
		"CREDIT",
		"BALANCE",
	]) {
		await expect(page.locator("thead th").filter({ hasText: heading })).toHaveCount(1)
	}
})
