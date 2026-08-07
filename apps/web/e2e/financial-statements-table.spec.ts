import { expect, test, type Page } from "@playwright/test"

async function loginAsSuperAdministrator(page: Page) {
	await page.goto("/login", { waitUntil: "domcontentloaded", timeout: 30_000 })
	await page.waitForLoadState("networkidle")
	await page.getByRole("textbox", { name: "Email Address" }).fill("admin@quanby.com")
	await page.getByRole("textbox", { name: "Password" }).fill("password123")
	await page.getByRole("button", { name: "Sign in with email" }).click()
	await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
}

test("financial statement table opens seeded statement details", async ({ page }) => {
	await loginAsSuperAdministrator(page)
	await page.goto("/accounting/financial-statements")

	await expect(page.getByRole("heading", { name: "Financial Statements" })).toBeVisible()
	const table = page.getByRole("table").first()
	await expect(table.getByRole("columnheader", { name: "Run No." })).toBeVisible()
	await expect(table.getByRole("columnheader", { name: "Net Amount" })).toBeVisible()

	const incomeStatement = table.getByRole("row", { name: /FS-IS-2026-05-0001/ })
	await expect(incomeStatement).toContainText("Income Statement")
	await expect(incomeStatement).toContainText("PHP 22,500.00")
	await expect(incomeStatement).toContainText("Balanced")
	await incomeStatement.getByRole("button", { name: "View" }).click()

	const dialog = page.getByRole("dialog", { name: "FS-IS-2026-05-0001" })
	await expect(dialog).toBeVisible()
	await expect(dialog).toContainText("Sales Revenue")
	await expect(dialog).toContainText("Service Revenue")
	await expect(dialog).toContainText("Net Income")
	await expect(dialog.getByText("Failed to load the statement.")).toHaveCount(0)

	await dialog.getByRole("button", { name: "Close" }).click()
	const legacyStatement = table.getByRole("row", { name: /FS-000003/ })
	await legacyStatement.getByRole("button", { name: "View" }).click()
	const legacyDialog = page.getByRole("dialog", { name: "FS-000003" })
	await expect(legacyDialog).toBeVisible()
	await expect(legacyDialog.getByText("Failed to load the statement.")).toHaveCount(0)
})
