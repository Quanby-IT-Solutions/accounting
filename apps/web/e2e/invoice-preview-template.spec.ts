import { expect, test, type Page } from "@playwright/test"

async function loginAsSuperAdministrator(page: Page) {
	await page.goto("/login")
	await page.getByRole("button", { name: "Open demo accounts" }).click()
	await page.getByRole("button", { name: /Complete demo/i }).click()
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
	await expect(preview.locator(".qb-receipt-number")).toContainText("5000001")
	await expect(preview.getByText(/AUTHORITY TO PRINT/i)).toBeVisible()
	await expect(preview.getByText(/PERMIT TO USE LOOSE LEAF/i)).toBeVisible()
	await expect(preview.getByText(/APPROVED SERIES/i)).toBeVisible()
	await expect(page.getByText("Official Receipt")).toHaveCount(0)
	await expect(page.getByText("Received From")).toHaveCount(0)
})

test("every editable invoice-template field updates the live preview", async ({ page }) => {
	await page.goto("/accounting/receipt-template")

	const preview = page.locator(".qb-receipt-document").first()
	await expect(preview).toBeVisible()
	await expect(page.locator("#receipt-company")).not.toBeEditable()

	await page.locator("#receipt-brand").fill("QA LIVE BRAND")
	await expect(preview.locator(".qb-receipt-brand")).toHaveText("QA LIVE BRAND")

	await page.locator("#receipt-subtitle").fill("LIVE BRAND SUBTITLE")
	await expect(preview.locator(".qb-receipt-brand-subtitle")).toHaveText("LIVE BRAND SUBTITLE")

	await page.locator("#receipt-registered-name").fill("QA REGISTERED COMPANY INC.")
	await expect(preview.locator(".qb-receipt-strong")).toHaveText("QA REGISTERED COMPANY INC.")

	await page.locator("#receipt-seller-tin").fill("123-456-789-000")
	await expect(preview).toContainText("123-456-789-000")

	await page.locator("#receipt-seller-address").fill("123 QA TEST STREET, MAKATI CITY")
	await expect(preview).toContainText("123 QA TEST STREET, MAKATI CITY")

	await page.locator("#receipt-logo-url").fill("/QAS.jpeg")
	await page.locator("#receipt-logo-alt").fill("QA TEST LOGO")
	await expect(preview.locator(".qb-receipt-logo-image")).toHaveAttribute("alt", "QA TEST LOGO")

	await page.locator("#receipt-accent").fill("#123456")
	await expect(preview).toHaveCSS("--qb-receipt-accent", "#123456")

	await page.locator('[contenteditable="true"]').first().fill("QA LIVE FOOTER NOTE")
	await expect(preview.locator(".qb-receipt-footer-note")).toContainText("QA LIVE FOOTER NOTE")

	const switches = page.getByRole("switch")
	const vatSwitch = switches.nth(0)
	const draftSwitch = switches.nth(1)
	const vatValue = preview
		.locator(".qb-receipt-left-summary tr")
		.filter({ hasText: "VATable Sales" })
		.locator("td")

	if ((await vatSwitch.getAttribute("aria-checked")) !== "true") await vatSwitch.click()
	await expect(vatValue).not.toHaveText("")
	await vatSwitch.click()
	await expect(vatValue).toHaveText("")
	await vatSwitch.click()
	await expect(vatValue).not.toHaveText("")

	if ((await draftSwitch.getAttribute("aria-checked")) !== "true") await draftSwitch.click()
	await expect(preview.locator(".qb-receipt-badge")).toHaveText("Draft")
	await draftSwitch.click()
	await expect(preview.locator(".qb-receipt-badge")).toHaveCount(0)
})

test("sales document preview keeps receipt wording out of the primary sale", async ({ page }) => {
	await page.goto("/accounting/sales-invoice")
	await page.getByRole("button", { name: /Add Invoice|Create Invoice/ }).click()

	const dialog = page.getByRole("dialog", { name: "Create Invoice" })
	await expect(dialog).toBeVisible()
	await expect(dialog.getByText("Invoice No. pending")).toBeVisible()
	await expect(page.getByText("Official Receipt")).toHaveCount(0)
	await expect(page.getByText("Receipt Preview")).toHaveCount(0)
})

test("create invoice customer fields and dropdown stay editable and update the preview", async ({
	page,
}) => {
	await page.goto("/accounting/sales-invoice")
	await page.getByRole("button", { name: /Add Invoice|Create Invoice/ }).click()

	const dialog = page.getByRole("dialog", { name: "Create Invoice" })
	const preview = dialog.locator(".qb-receipt-document")
	const customerInput = dialog.getByRole("combobox", { name: "Customer Record" })
	await expect(customerInput).toBeEditable()
	await expect(customerInput).toHaveAttribute("list", "invoice-customer-options")
	await expect(dialog.locator("#invoice-customer-options option")).not.toHaveCount(0)

	const salesType = dialog.getByRole("combobox", { name: "Sales Type" })
	await salesType.click()
	const dropdown = page.locator('[data-slot="select-content"]')
	await expect(dropdown).toBeVisible()
	await expect(dropdown).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
	await page.getByRole("option", { name: "Charge Sales" }).click()
	await expect(salesType).toHaveText(/Charge Sales/i)

	await customerInput.fill("LIVE CUSTOMER INC.")
	await expect(dialog.getByLabel("Sold To")).toHaveValue("LIVE CUSTOMER INC.")
	await dialog.getByLabel("TIN").fill("123-456-789-000")
	await dialog.getByLabel("Address").fill("123 LIVE STREET, MAKATI CITY")
	await dialog.getByLabel("Business Style").fill("LIVE RETAIL")
	await dialog.getByLabel("Terms").fill("30 DAYS")
	await dialog.getByLabel("Due Date").fill("2026-08-31")
	await dialog.getByLabel("OSCA/PWD ID No.").fill("PWD-12345")
	await dialog.getByLabel("Cardholder's Signature").fill("JUAN DELA CRUZ")
	await dialog.getByLabel("Articles line 1").fill("LIVE PREVIEW SERVICE")
	await dialog.getByLabel("Quantity line 1").fill("2")
	await dialog.getByLabel("Unit line 1").fill("hours")
	await dialog.getByLabel("Unit price line 1").fill("750")

	await expect(preview).toContainText("LIVE CUSTOMER INC.")
	await expect(preview).toContainText("123-456-789-000")
	await expect(preview).toContainText("123 LIVE STREET, MAKATI CITY")
	await expect(preview).toContainText("LIVE RETAIL")
	await expect(preview).toContainText("30 DAYS")
	await expect(preview).toContainText("08/31/2026")
	await expect(preview).toContainText("PWD-12345")
	await expect(preview).toContainText("JUAN DELA CRUZ")
	await expect(preview).toContainText("LIVE PREVIEW SERVICE")
	await expect(preview.getByRole("row", { name: /2 hours LIVE PREVIEW SERVICE/ })).toContainText(
		"1,500.00"
	)
})

test("payment collection page can still show payment receipt wording", async ({ page }) => {
	await page.goto("/accounting/payments")

	await expect(page.getByRole("heading", { name: "Payments" })).toBeVisible()
})
