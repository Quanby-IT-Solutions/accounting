import { expect, test, type Page } from "@playwright/test"

async function loginAsSuperAdministrator(page: Page) {
	await page.goto("/login")
	await page.getByRole("button", { name: /Super Administrator/ }).click()
	await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
})

test("Invoice loads with invoice-first labels", async ({ page }) => {
	await page.goto("/accounting/sales-invoice")

	await expect(page.getByRole("heading", { name: "Invoice" })).toBeVisible()
	await expect(page.getByText("Primary Invoice")).toBeVisible()
	await expect(page.getByRole("columnheader", { name: "Invoice No." })).toBeVisible()
	await expect(page.getByRole("button", { name: "Add Invoice" })).toBeVisible()
	await expect(page.getByText("Official Receipt")).toHaveCount(0)
	await expect(page.getByText("OR / SI")).toHaveCount(0)
})

test("Invoice draft can be created, posted, and previewed", async ({ page }) => {
	test.setTimeout(60_000)
	await page.goto("/accounting/sales-invoice")

	await page.getByRole("button", { name: "Add Invoice" }).click()
	await expect(page.getByRole("heading", { name: "Create Invoice Draft" })).toBeVisible()
	await expect(page.getByText("Invoice No. is pending until posting.")).toBeVisible()

	await page.getByLabel("Line Description").fill("e2e primary invoice item")
	await page.getByLabel("Quantity").fill("1")
	await page.getByLabel("Unit Price").fill("1250")
	await page.getByLabel("Discount").fill("0")
	await page.getByRole("button", { name: "Create Draft" }).click()

	const draftRow = page.locator("tbody tr", { hasText: "Pending assignment" }).first()
	await expect(draftRow).toBeVisible({ timeout: 30_000 })
	const transactionNo = (await draftRow.locator("td").first().locator("div").nth(1).innerText()).trim()
	await draftRow.getByRole("button", { name: "Post Invoice" }).click()
	const postedRow = page.locator("tbody tr", { hasText: transactionNo }).first()
	await expect(postedRow).toBeVisible({ timeout: 30_000 })
	await expect(postedRow).toContainText(/INV-|SI-|SVI-/, { timeout: 30_000 })

	await postedRow.getByRole("button", { name: "Preview" }).click()
	const previewDialog = page.getByRole("dialog", { name: "Invoice Preview" })
	await expect(previewDialog).toBeVisible()
	await expect(previewDialog.getByText("Invoice No.")).toBeVisible()
	await expect(previewDialog.getByText("INVOICE", { exact: true }).first()).toBeVisible()
	await expect(previewDialog.getByText("ATP No.")).toBeVisible()
	await expect(previewDialog.getByText("PTU No.")).toBeVisible()
	await expect(previewDialog.getByText("Approved Series")).toBeVisible()
	await expect(previewDialog.getByText("e2e primary invoice item")).toBeVisible()
	await expect(page.getByText("Official Receipt")).toHaveCount(0)
})
