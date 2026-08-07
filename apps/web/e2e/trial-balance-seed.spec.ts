import { expect, test, type Page } from "@playwright/test"

async function loginAsSuperAdministrator(page: Page) {
	await page.goto("/login", { waitUntil: "domcontentloaded", timeout: 30_000 })
	await page.waitForLoadState("networkidle")
	await page.getByRole("textbox", { name: "Email Address" }).fill("admin@quanby.com")
	await page.getByRole("textbox", { name: "Password" }).fill("password123")
	await page.getByRole("button", { name: "Sign in with email" }).click()
	await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
}

test("seeded trial balance runs and account details are visible", async ({ page }) => {
	await loginAsSuperAdministrator(page)
	await page.goto("/accounting/trial-balance")

	await expect(page.getByRole("heading", { name: "Trial Balance" })).toBeVisible()
	await expect(page.getByText("Generated Runs").locator("..")).toContainText("2")
	await expect(page.getByText("Balanced Runs").locator("..")).toContainText("2")
	await expect(page.getByText("Latest Debit").locator("..")).toContainText("875.00")

	const mayRun = page.locator("tbody tr", { hasText: "TB-2026-05-001" })
	await expect(mayRun).toContainText("May 2026")
	await expect(mayRun).toContainText("₱875.00")
	await expect(mayRun).toContainText("generated")

	const aprilRun = page.locator("tbody tr", { hasText: "TB-2026-04-001" })
	await expect(aprilRun).toContainText("April 2026")
	await expect(aprilRun).toContainText("₱125,000.00")
	await expect(aprilRun).toContainText("reviewed")

	await mayRun.getByRole("button", { name: "View TB-2026-05-001" }).click()
	const detailDialog = page.getByRole("dialog", { name: "TB-2026-05-001" })
	await expect(detailDialog).toContainText("Cash on Hand")
	await expect(detailDialog).toContainText("Accounts Receivable")
	await expect(detailDialog).toContainText("Sales Revenue")
})
