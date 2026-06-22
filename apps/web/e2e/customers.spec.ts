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
	await expect(page.locator("tbody").getByText("QLegal", { exact: true })).toBeVisible()
	await expect(page.locator("tbody").getByText("QLEGAL", { exact: true })).toBeVisible()
	await expect(page.locator("tbody").getByText("Good Standing")).toBeVisible()
})

test("removed setup completion container is not displayed", async ({ page }) => {
	await expect(page.getByText("Setup Completion")).toHaveCount(0)
	await expect(page.getByText("Protected walk-in customer", { exact: true })).toHaveCount(0)
	await expect(page.getByText("Active sellable customers")).toHaveCount(0)
	await expect(page.getByText("Required customer details")).toHaveCount(0)
	await expect(page.getByText("Credit control assigned")).toHaveCount(0)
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

test("status filter tabs show correct subsets", async ({ page }) => {
	await page.getByRole("button", { name: "Active", exact: true }).click()
	await expect(page.locator("tbody").getByText("QLegal", { exact: true })).toBeVisible()

	await page.getByRole("button", { name: "Archived", exact: true }).click()
	await expect(page.locator("tbody").getByText("QLegal", { exact: true })).toHaveCount(0)
})

test("view dialog shows all sections and customer details", async ({ page }) => {
	const row = page.locator("tbody tr").filter({ hasText: "QLegal" })
	await row.getByRole("button").click()
	await page.getByRole("menuitem", { name: "View" }).click()

	await expect(page.getByRole("dialog")).toBeVisible()
	await expect(page.getByText("Customer Identity")).toBeVisible()
	await expect(page.getByText("Contact")).toBeVisible()
	await expect(page.getByText("Receivable Controls")).toBeVisible()
	await expect(page.getByRole("dialog").getByText("QLEGAL", { exact: true })).toBeVisible()
	await expect(page.getByRole("dialog").getByText("Good Standing")).toBeVisible()
})

test("search filters customers by name and customer number", async ({ page }) => {
	await page.getByPlaceholder(/search/i).fill("QLegal")
	await expect(page.getByText("QLegal", { exact: true })).toBeVisible()

	await page.getByPlaceholder(/search/i).fill("Missing customer")
	await expect(page.getByText("QLegal", { exact: true })).toHaveCount(0)
})

test("QLegal customer is visible in the customer list", async ({ page }) => {
	await expect(page.getByText("QLegal", { exact: true })).toBeVisible()
	await expect(page.locator("tbody").getByText("Good Standing")).toBeVisible()
})

test("linked action navigates to Sales Invoice", async ({ page }) => {
	await page.getByRole("link", { name: "Sales Invoice / OR" }).last().click()
	await expect(page).toHaveURL(/\/accounting\/sales-invoice-official-receipt$/)
})

test("credit limit column displays currency format", async ({ page }) => {
	const row = page.locator("tbody tr").filter({ hasText: "QLegal" })
	await expect(row.getByText(/150,000/)).toBeVisible()
})
