import { expect, test, type Page } from "@playwright/test"

async function loginAsSuperAdministrator(page: Page) {
	await page.goto("/login")
	await page.getByRole("button", { name: /Super Administrator/ }).click()
	await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
})

test("Sales Invoice loads with invoice-first labels", async ({ page }) => {
	await page.goto("/accounting/sales-invoice")

	await expect(page.getByRole("heading", { name: "Sales Invoice" })).toBeVisible()
	await expect(page.getByText("Primary Invoice")).toBeVisible()
	await expect(page.getByRole("columnheader", { name: "Invoice No." })).toBeVisible()
	await expect(page.getByRole("button", { name: "Add Sales Invoice" })).toBeVisible()
	await expect(page.getByText("Official Receipt")).toHaveCount(0)
	await expect(page.getByText("OR / SI")).toHaveCount(0)
})

test("Sales Invoice draft can be created, posted, and previewed", async ({ page }) => {
	test.setTimeout(60_000)
	await page.goto("/accounting/sales-invoice")

	await page.getByRole("button", { name: "Add Sales Invoice" }).click()
	await expect(page.getByRole("heading", { name: "Create Sales Invoice Draft" })).toBeVisible()
	await expect(page.getByText("Invoice No. is pending until posting.")).toBeVisible()

	await page.getByLabel("Line Description").fill("e2e primary invoice item")
	await page.getByLabel("Quantity").fill("1")
	await page.getByLabel("Unit Price").fill("1250")
	await page.getByLabel("Discount").fill("0")
	await page.getByRole("button", { name: "Create Draft" }).click()

	const draftRow = page.locator("tbody tr", { hasText: "Pending assignment" }).first()
	await expect(draftRow).toBeVisible({ timeout: 30_000 })
	await draftRow.getByRole("button", { name: "Post Invoice" }).click()
	await expect(draftRow).toContainText(/SI-|SVI-|MI-/, { timeout: 30_000 })

	await draftRow.getByRole("button", { name: "Preview" }).click()
	await expect(page.getByRole("heading", { name: "Invoice Preview" })).toBeVisible()
	await expect(page.getByText("Invoice No.")).toBeVisible()
	await expect(page.getByText("SALES INVOICE")).toBeVisible()
	await expect(page.getByText("ATP No.")).toBeVisible()
	await expect(page.getByText("PTU No.")).toBeVisible()
	await expect(page.getByText("Approved Series")).toBeVisible()
	await expect(page.getByText("e2e primary invoice item")).toBeVisible()
	await expect(page.getByText("Official Receipt")).toHaveCount(0)
})
