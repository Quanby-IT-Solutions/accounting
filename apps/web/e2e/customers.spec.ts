import { expect, test, type Page } from "@playwright/test"

async function loginAsSuperAdministrator(page: Page) {
	await page.goto("/login")
	await page.getByRole("button", { name: /Super Administrator/ }).click()
	await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
}

async function openAddCustomerDialog(page: Page) {
	await page.getByRole("button", { name: "Add Customer" }).click()
	await expect(page.getByRole("dialog")).toBeVisible()
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
	await page.goto("/accounting/customers")
	await expect(page.getByRole("heading", { name: "Customers" })).toBeVisible()
})

test("direct route load shows customer records and key UI elements", async ({ page }) => {
	await expect(page.getByRole("button", { name: "Add Customer" })).toBeVisible()
	await expect(page.locator("tbody tr")).not.toHaveCount(0)
	await expect(page.locator("tbody").getByText("Walk-in Customer")).toBeVisible()
	await expect(page.locator("tbody").getByText("Juan dela Cruz")).toBeVisible()
	await expect(page.locator("tbody").getByText("ABC Trading Corporation")).toBeVisible()
})

test("setup completeness checks are displayed", async ({ page }) => {
	await expect(page.getByText("Setup Completion")).toBeVisible()
	await expect(page.getByText("Protected walk-in customer", { exact: true })).toBeVisible()
	await expect(page.getByText("Active sellable customers")).toBeVisible()
	await expect(page.getByText("Required customer details")).toBeVisible()
	await expect(page.getByText("Credit control assigned")).toBeVisible()
})

test("required fields validation blocks save without customer number", async ({ page }) => {
	await openAddCustomerDialog(page)
	await page.getByLabel("Customer Name").fill("Test Customer")
	await page.getByLabel("TIN").fill("123-456-789-000")
	await page.getByLabel("Email").fill("test@test.com")
	await page.getByLabel("Phone").fill("+63 912 000 0000")
	await page.getByLabel("Address").fill("123 Test St.")
	await page.getByRole("button", { name: "Save Customer" }).click()
	await expect(page.getByText("Customer No. is required.")).toBeVisible()
})

test("required fields validation blocks save without name", async ({ page }) => {
	await openAddCustomerDialog(page)
	await page.getByLabel("Customer No.").fill("CUST-TEST-001")
	await page.getByLabel("TIN").fill("123-456-789-000")
	await page.getByLabel("Email").fill("test@test.com")
	await page.getByLabel("Phone").fill("+63 912 000 0000")
	await page.getByLabel("Address").fill("123 Test St.")
	await page.getByRole("button", { name: "Save Customer" }).click()
	await expect(page.getByText("Customer name is required.")).toBeVisible()
})

test("TIN required for non-walk-in customers", async ({ page }) => {
	await openAddCustomerDialog(page)
	await page.getByLabel("Customer No.").fill("CUST-TEST-001")
	await page.getByLabel("Customer Name").fill("Test Individual")
	await page.getByLabel("Email").fill("test@test.com")
	await page.getByLabel("Phone").fill("+63 912 000 0000")
	await page.getByLabel("Address").fill("123 Test St.")
	await page.getByRole("button", { name: "Save Customer" }).click()
	await expect(page.getByText("TIN is required.")).toBeVisible()
})

test("email required for non-walk-in customers", async ({ page }) => {
	await openAddCustomerDialog(page)
	await page.getByLabel("Customer No.").fill("CUST-TEST-001")
	await page.getByLabel("Customer Name").fill("Test Individual")
	await page.getByLabel("TIN").fill("123-456-789-000")
	await page.getByLabel("Phone").fill("+63 912 000 0000")
	await page.getByLabel("Address").fill("123 Test St.")
	await page.getByRole("button", { name: "Save Customer" }).click()
	await expect(page.getByText("Email is required.")).toBeVisible()
})

test("negative credit limit validation blocks save", async ({ page }) => {
	await openAddCustomerDialog(page)
	await page.getByLabel("Customer No.").fill("CUST-TEST-001")
	await page.getByLabel("Customer Name").fill("Test Customer")
	await page.getByLabel("TIN").fill("123-456-789-000")
	await page.getByLabel("Email").fill("test@test.com")
	await page.getByLabel("Phone").fill("+63 912 000 0000")
	await page.getByLabel("Address").fill("123 Test St.")
	await page.getByLabel("Credit Limit").fill("-100")
	await page.getByRole("button", { name: "Save Customer" }).click()
	await expect(page.getByText("Credit limit cannot be negative.")).toBeVisible()
})

test("protected walk-in customer cannot be archived", async ({ page }) => {
	const row = page.locator("tbody tr").filter({ hasText: "Walk-in Customer" })
	await row.getByRole("button").click()
	await page.getByRole("menuitem", { name: "Archive" }).click()
	await expect(page.getByText("Protected walk-in customer cannot be archived.").first()).toBeVisible()
})

test("status filter tabs show correct subsets", async ({ page }) => {
	await page.getByRole("button", { name: "Active", exact: true }).click()
	await expect(page.locator("tbody").getByText("Walk-in Customer")).toBeVisible()
	await expect(page.getByText("Closed Company Ltd.")).toHaveCount(0)

	await page.getByRole("button", { name: "Archived", exact: true }).click()
	await expect(page.getByText("Closed Company Ltd.")).toBeVisible()
	await expect(page.locator("tbody").getByText("Walk-in Customer")).toHaveCount(0)
})

test("view dialog shows all sections and customer details", async ({ page }) => {
	const row = page.locator("tbody tr").filter({ hasText: "ABC Trading Corporation" })
	await row.getByRole("button").click()
	await page.getByRole("menuitem", { name: "View" }).click()

	await expect(page.getByRole("dialog")).toBeVisible()
	await expect(page.getByText("Customer Identity")).toBeVisible()
	await expect(page.getByText("Contact")).toBeVisible()
	await expect(page.getByText("Receivable Controls")).toBeVisible()
	await expect(page.getByRole("dialog").getByText("CUST-CORP-001")).toBeVisible()
	await expect(page.getByRole("dialog").getByText("Good Standing")).toBeVisible()
})

test("search filters customers by name and customer number", async ({ page }) => {
	await page.getByPlaceholder(/search/i).fill("Juan")
	await expect(page.getByText("Juan dela Cruz")).toBeVisible()
	await expect(page.getByText("ABC Trading Corporation")).toHaveCount(0)

	await page.getByPlaceholder(/search/i).fill("CUST-GOVT-001")
	await expect(page.getByText("Department of Finance")).toBeVisible()
	await expect(page.getByText("Juan dela Cruz")).toHaveCount(0)
})

test("blocked customer is visible in the customer list", async ({ page }) => {
	await expect(page.getByText("XYZ Enterprises Inc.")).toBeVisible()
	await expect(page.locator("tbody").getByText("Blocked")).toBeVisible()
})

test("watchlist customer is visible in the customer list", async ({ page }) => {
	await expect(page.getByText("Maria Santos")).toBeVisible()
	await expect(page.locator("tbody").getByText("Watchlist")).toBeVisible()
})

test("linked action navigates to Sales Invoice", async ({ page }) => {
	await page.getByRole("link", { name: "Sales Invoice / OR" }).last().click()
	await expect(page).toHaveURL(/\/accounting\/sales-invoice-official-receipt$/)
})

test("credit limit column displays currency format", async ({ page }) => {
	const row = page.locator("tbody tr").filter({ hasText: "ABC Trading Corporation" })
	await expect(row.getByText(/150,000/)).toBeVisible()
})
