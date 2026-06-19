import { expect, test, type Page } from "@playwright/test"

async function loginAsSuperAdministrator(page: Page) {
	await page.goto("/login")
	await page.getByRole("button", { name: /Super Administrator/ }).click()
	await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
}

async function openAddItemDialog(page: Page) {
	await page.getByRole("button", { name: "Add Item" }).click()
	await expect(page.getByRole("dialog")).toBeVisible()
}

async function fillBaseItemDraft(page: Page, sku: string, barcode: string, name: string) {
	await page.getByLabel("SKU").fill(sku)
	await page.getByLabel("Barcode").fill(barcode)
	await page.getByLabel("Product / Service Name").fill(name)
	await page.getByLabel("Description").fill(`${name} description`)
	await page.getByRole("textbox", { name: "Unit" }).fill("each")
	await page.getByLabel("Unit Price").fill("100.00")
	await page.getByLabel("Cost").fill("0.00")
}

async function selectFirstAvailableOption(page: Page, label: string) {
	const select = page.getByLabel(label)
	const value = await select.evaluate((element: HTMLSelectElement) => {
		const option = Array.from(element.options).find(item => item.value.length > 0)
		return option?.value ?? ""
	})
	expect(value).not.toBe("")
	await select.selectOption(value)
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
	await page.goto("/accounting/products-services")
	await expect(page.getByRole("heading", { name: "Products and Services" })).toBeVisible()
})

test("direct route load shows item records and key UI elements", async ({ page }) => {
	await expect(page.getByRole("button", { name: "Add Item" })).toBeVisible()
	await expect(page.locator("tbody tr")).not.toHaveCount(0)
	await expect(page.getByText("VATable Retail Item")).toBeVisible()
	await expect(page.getByText("VAT-exempt Medicine")).toBeVisible()
	await expect(page.getByText("Zero-rated Export Service")).toBeVisible()
	await expect(page.getByText("Late Payment Fee")).toBeVisible()
})

test("setup completeness checks are displayed", async ({ page }) => {
	await expect(page.getByText("Setup Completion")).toBeVisible()
	await expect(page.getByText("Active sellable item", { exact: true })).toBeVisible()
	await expect(page.getByText("Tax and account mappings")).toBeVisible()
	await expect(page.getByText("Issuing scope compatible")).toBeVisible()
	await expect(page.getByText("Price and cost valid")).toBeVisible()
	await expect(page.getByText("Unique SKU and barcode")).toBeVisible()
})

test("services-only issuing scope limits the item type menu", async ({ page }) => {
	await page.route("**/api/v1/products-services", route => {
		if (route.request().method() !== "GET") return route.fallback()
		return route.fulfill({
			status: 200,
			contentType: "application/json",
			body: JSON.stringify({
				records: [],
				taxCodes: ["VAT12 - VAT 12%"],
				accounts: ["4010 - Service Revenue"],
				issuingScope: "services_only",
				allowedItemTypes: ["Service", "Fee"],
			}),
		})
	})

	await page.reload()
	await expect(page.getByRole("heading", { name: "Products and Services" })).toBeVisible()
	await openAddItemDialog(page)

	const typeOptions = await page.getByLabel("Type").evaluate((element: HTMLSelectElement) =>
		Array.from(element.options).map(option => option.textContent?.trim())
	)
	expect(typeOptions).toContain("Service")
	expect(typeOptions).toContain("Fee")
	expect(typeOptions).not.toContain("Product")
})

test("active Product requires inventory and COGS mappings", async ({ page }) => {
	await openAddItemDialog(page)
	await fillBaseItemDraft(page, "SKU-PRODUCT-NOMAP", "480000009901", "Product Missing Mappings")
	await page.getByLabel("Type").selectOption("Product")
	await selectFirstAvailableOption(page, "Tax Code")
	await selectFirstAvailableOption(page, "Sales Account")
	await page.getByLabel("Status").selectOption("Active")
	await page.getByRole("button", { name: "Save Item" }).click()

	await expect(
		page.getByText("Inventory account is required before a Product can be active.")
	).toBeVisible()
})

test("active Service can save without inventory and COGS mappings", async ({ page }) => {
	let saveRequestBody: Record<string, unknown> | null = null
	await page.route("**/api/v1/products-services", async route => {
		if (route.request().method() !== "POST") return route.fallback()
		saveRequestBody = route.request().postDataJSON() as Record<string, unknown>
		return route.fulfill({
			status: 200,
			contentType: "application/json",
			body: JSON.stringify({ ok: true }),
		})
	})

	await openAddItemDialog(page)
	await fillBaseItemDraft(page, "SVC-NOMAP", "SVC-NOMAP", "Service Without Inventory")
	await page.getByLabel("Type").selectOption("Service")
	await selectFirstAvailableOption(page, "Tax Code")
	await selectFirstAvailableOption(page, "Sales Account")
	await page.getByLabel("Status").selectOption("Active")
	await page.getByRole("button", { name: "Save Item" }).click()

	await expect(page.getByRole("dialog")).toHaveCount(0)
	expect(saveRequestBody).toMatchObject({
		type: "Service",
		status: "Active",
		inventoryAccount: "",
		cogsAccount: "",
	})
})

test("required fields validation blocks save without SKU", async ({ page }) => {
	await openAddItemDialog(page)
	await page.getByLabel("Barcode").fill("480000000099")
	await page.getByLabel("Product / Service Name").fill("Test Item")
	await page.getByLabel("Description").fill("Test description")
	await page.getByRole("textbox", { name: "Unit" }).fill("each")
	await page.getByLabel("Unit Price").fill("100.00")
	await page.getByLabel("Cost").fill("50.00")
	await page.getByRole("button", { name: "Save Item" }).click()
	await expect(page.getByText("SKU is required.")).toBeVisible()
})

test("required fields validation blocks save without barcode", async ({ page }) => {
	await openAddItemDialog(page)
	await page.getByLabel("SKU").fill("SKU-TEST-001")
	await page.getByLabel("Product / Service Name").fill("Test Item")
	await page.getByLabel("Description").fill("Test description")
	await page.getByRole("textbox", { name: "Unit" }).fill("each")
	await page.getByLabel("Unit Price").fill("100.00")
	await page.getByLabel("Cost").fill("50.00")
	await page.getByRole("button", { name: "Save Item" }).click()
	await expect(page.getByText("Barcode is required.")).toBeVisible()
})

test("required fields validation blocks save without description", async ({ page }) => {
	await openAddItemDialog(page)
	await page.getByLabel("SKU").fill("SKU-TEST-001")
	await page.getByLabel("Barcode").fill("480000000099")
	await page.getByLabel("Product / Service Name").fill("Test Item")
	await page.getByRole("textbox", { name: "Unit" }).fill("each")
	await page.getByLabel("Unit Price").fill("100.00")
	await page.getByLabel("Cost").fill("50.00")
	await page.getByRole("button", { name: "Save Item" }).click()
	await expect(page.getByText("Description is required.")).toBeVisible()
})

test("duplicate SKU validation blocks save", async ({ page }) => {
	await openAddItemDialog(page)
	await page.getByLabel("SKU").fill("SKU-DEMO")
	await page.getByLabel("Barcode").fill("480000000099")
	await page.getByLabel("Product / Service Name").fill("Duplicate Test")
	await page.getByLabel("Description").fill("Should fail")
	await page.getByRole("textbox", { name: "Unit" }).fill("each")
	await page.getByLabel("Unit Price").fill("100.00")
	await page.getByLabel("Cost").fill("50.00")
	await page.getByRole("button", { name: "Save Item" }).click()
	await expect(page.getByText("SKU and barcode must be unique.")).toBeVisible()
})

test("duplicate barcode validation blocks save", async ({ page }) => {
	await openAddItemDialog(page)
	await page.getByLabel("SKU").fill("SKU-UNIQUE-999")
	await page.getByLabel("Barcode").fill("480000000001")
	await page.getByLabel("Product / Service Name").fill("Duplicate Barcode Test")
	await page.getByLabel("Description").fill("Should fail on barcode")
	await page.getByRole("textbox", { name: "Unit" }).fill("each")
	await page.getByLabel("Unit Price").fill("100.00")
	await page.getByLabel("Cost").fill("50.00")
	await page.getByRole("button", { name: "Save Item" }).click()
	await expect(page.getByText("SKU and barcode must be unique.")).toBeVisible()
})

test("negative price validation blocks save", async ({ page }) => {
	await openAddItemDialog(page)
	await page.getByLabel("SKU").fill("SKU-NEG-001")
	await page.getByLabel("Barcode").fill("480000000099")
	await page.getByLabel("Product / Service Name").fill("Negative Price Test")
	await page.getByLabel("Description").fill("Should fail on price")
	await page.getByRole("textbox", { name: "Unit" }).fill("each")
	await page.getByLabel("Unit Price").fill("-10.00")
	await page.getByLabel("Cost").fill("5.00")
	await page.getByRole("button", { name: "Save Item" }).click()
	await expect(page.getByText("Price and cost cannot be negative.")).toBeVisible()
})

test("negative cost validation blocks save", async ({ page }) => {
	await openAddItemDialog(page)
	await page.getByLabel("SKU").fill("SKU-NEG-002")
	await page.getByLabel("Barcode").fill("480000000099")
	await page.getByLabel("Product / Service Name").fill("Negative Cost Test")
	await page.getByLabel("Description").fill("Should fail on cost")
	await page.getByRole("textbox", { name: "Unit" }).fill("each")
	await page.getByLabel("Unit Price").fill("100.00")
	await page.getByLabel("Cost").fill("-5.00")
	await page.getByRole("button", { name: "Save Item" }).click()
	await expect(page.getByText("Price and cost cannot be negative.")).toBeVisible()
})

test("status filter tabs show correct subsets", async ({ page }) => {
	await page.getByRole("button", { name: "Active", exact: true }).click()
	await expect(page.getByText("VATable Retail Item")).toBeVisible()
	await expect(page.getByText("Training Item")).toHaveCount(0)

	await page.getByRole("button", { name: "For Review", exact: true }).click()
	await expect(page.getByText("Late Payment Fee")).toBeVisible()
	await expect(page.getByText("VATable Retail Item")).toHaveCount(0)

	await page.getByRole("button", { name: "Archived", exact: true }).click()
	await expect(page.getByText("Training Item")).toBeVisible()
})

test("view dialog shows all mapping sections", async ({ page }) => {
	const row = page.locator("tbody tr").filter({ hasText: "VATable Retail Item" })
	await row.getByRole("button").click()
	await page.getByRole("menuitem", { name: "View" }).click()

	await expect(page.getByRole("dialog")).toBeVisible()
	await expect(page.getByText("Item Identity")).toBeVisible()
	await expect(page.getByText("Pricing")).toBeVisible()
	await expect(page.getByRole("dialog").getByText("Mappings")).toBeVisible()
	await expect(page.getByRole("dialog").getByText("SKU-DEMO")).toBeVisible()
	await expect(page.getByRole("dialog").getByText("VAT12")).toBeVisible()
})

test("search filters items by SKU and name", async ({ page }) => {
	await page.getByPlaceholder("Search item").fill("SKU-EXEMPT")
	await expect(page.getByText("VAT-exempt Medicine")).toBeVisible()
	await expect(page.getByText("VATable Retail Item")).toHaveCount(0)

	await page.getByPlaceholder("Search item").fill("Zero-rated")
	await expect(page.getByText("Zero-rated Export Service")).toBeVisible()
	await expect(page.getByText("VAT-exempt Medicine")).toHaveCount(0)
})

test("linked action navigates to Tax Configuration", async ({ page }) => {
	await page.getByRole("link", { name: "Tax Configuration" }).last().click()
	await expect(page).toHaveURL(/\/accounting\/tax-configuration$/)
})

test("linked action navigates to Chart of Accounts", async ({ page }) => {
	await page.getByRole("link", { name: "Chart of Accounts" }).last().click()
	await expect(page).toHaveURL(/\/accounting\/chart-of-accounts$/)
})

test("price column displays currency format", async ({ page }) => {
	const row = page.locator("tbody tr").filter({ hasText: "SKU-DEMO" })
	await expect(row.getByText(/1,250/)).toBeVisible()
})
