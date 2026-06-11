import { expect, test, type Page } from "@playwright/test"

async function loginAsSuperAdministrator(page: Page) {
	await page.goto("/login")
	await page.getByRole("button", { name: /Super Administrator/ }).click()
	await page.waitForURL("**/dashboard", { timeout: 15_000 })
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
	await page.goto("/accounting/branch-setup")
	await expect(page.getByRole("heading", { name: "Branch Setup" })).toBeVisible()
})

test("direct route load shows branch records and key UI elements", async ({ page }) => {
	await expect(page.getByRole("button", { name: "Add Branch" })).toBeVisible()
	await expect(page.locator("tbody tr")).not.toHaveCount(0)
	await expect(page.getByText("Head Office")).toBeVisible()
	await expect(page.getByText("Cebu Branch")).toBeVisible()
	await expect(page.getByText("Davao Branch")).toBeVisible()
})

test("setup completeness tracker reflects head office compliance", async ({ page }) => {
	await expect(page.getByText("Setup Completion")).toBeVisible()
	await expect(page.getByText("One active head office")).toBeVisible()
	await expect(page.getByText("Head office compliance data")).toBeVisible()
	await expect(page.getByText("Branch codes are unique")).toBeVisible()
	await expect(page.getByText("Active branches complete")).toBeVisible()
})

test("required fields validation blocks save without branch code", async ({ page }) => {
	await page.getByRole("button", { name: "Add Branch" }).click()
	await expect(page.getByRole("dialog")).toBeVisible()

	await page.getByLabel("Branch Name").fill("Test Branch")
	await page.getByLabel("RDO Code").fill("043")
	await page.getByLabel("Permit To Use No.").fill("PTU-TEST-001")
	await page.getByLabel("Address").fill("123 Test Street")

	await page.getByRole("button", { name: "Save Branch" }).click()
	await expect(page.getByText("Branch Code is required.")).toBeVisible()
})

test("required fields validation blocks save without branch name", async ({ page }) => {
	await page.getByRole("button", { name: "Add Branch" }).click()
	await expect(page.getByRole("dialog")).toBeVisible()

	await page.getByLabel("Branch Code").fill("TST")
	await page.getByLabel("RDO Code").fill("043")
	await page.getByLabel("Permit To Use No.").fill("PTU-TEST-001")
	await page.getByLabel("Address").fill("123 Test Street")

	await page.getByRole("button", { name: "Save Branch" }).click()
	await expect(page.getByText("Branch Name is required.")).toBeVisible()
})

test("unique branch code validation blocks duplicate codes", async ({ page }) => {
	await page.getByRole("button", { name: "Add Branch" }).click()
	await expect(page.getByRole("dialog")).toBeVisible()

	await page.getByLabel("Branch Code").fill("HO")
	await page.getByLabel("Branch Name").fill("Duplicate Head Office")
	await page.getByLabel("RDO Code").fill("043")
	await page.getByLabel("Permit To Use No.").fill("PTU-TEST-DUPLICATE")
	await page.getByLabel("Address").fill("Duplicate Address")

	await page.getByRole("button", { name: "Save Branch" }).click()
	await expect(page.getByText("Branch code must be unique.")).toBeVisible()
})

test("head office rule prevents two active head offices", async ({ page }) => {
	await page.getByRole("button", { name: "Add Branch" }).click()
	await expect(page.getByRole("dialog")).toBeVisible()

	await page.getByLabel("Branch Code").fill("HO2")
	await page.getByLabel("Branch Name").fill("Second Head Office")

	const branchTypeSelect = page.locator("select").filter({ has: page.locator("option", { hasText: "Head Office" }) }).first()
	await branchTypeSelect.selectOption("Head Office")

	const headOfficeSelect = page.locator("select").filter({ has: page.locator("option", { hasText: "Yes" }) }).first()
	await headOfficeSelect.selectOption("Yes")

	const statusSelect = page.locator("select").filter({ has: page.locator("option", { hasText: "Active" }) }).last()
	await statusSelect.selectOption("Active")

	await page.getByLabel("RDO Code").fill("043")
	await page.getByLabel("Permit To Use No.").fill("PTU-HO2-001")
	await page.getByLabel("Address").fill("Second HO Address")

	await page.getByRole("button", { name: "Save Branch" }).click()
	await expect(page.getByText("Only one active head office branch is allowed.")).toBeVisible()
})

test("status filter tabs show correct subsets", async ({ page }) => {
	await page.getByRole("button", { name: "Active", exact: true }).click()
	await expect(page.getByText("Davao Branch")).toHaveCount(0)
	await expect(page.getByText("Head Office")).toBeVisible()

	await page.getByRole("button", { name: "For Review", exact: true }).click()
	await expect(page.getByText("Davao Branch")).toBeVisible()
	await expect(page.getByText("Head Office")).toHaveCount(0)

	await page.getByRole("button", { name: "Archived", exact: true }).click()
	await expect(page.getByText("Training Branch")).toBeVisible()
})

test("archive action changes branch status to Archived", async ({ page }) => {
	await page.getByRole("button", { name: "All", exact: true }).click()

	const cebRow = page.locator("tbody tr").filter({ hasText: "Cebu Branch" })
	await cebRow.getByRole("button").click()
	await page.getByRole("menuitem", { name: "Archive" }).click()

	await page.getByRole("button", { name: "Archived", exact: true }).click()
	await expect(page.getByText("Cebu Branch")).toBeVisible()

	await page.getByRole("button", { name: "All", exact: true }).click()
	await cebRow.getByRole("button").click()
	await page.getByRole("menuitem", { name: "Edit" }).click()
	const statusSelect = page.locator("select").last()
	await statusSelect.selectOption("Active")
	await page.getByRole("button", { name: "Save Branch" }).click()
})

test("search filters branches by code and name", async ({ page }) => {
	await page.getByPlaceholder("Search branch").fill("CEB")
	await expect(page.getByText("Cebu Branch")).toBeVisible()
	await expect(page.getByText("Head Office")).toHaveCount(0)

	await page.getByPlaceholder("Search branch").fill("Head")
	await expect(page.getByText("Head Office")).toBeVisible()
	await expect(page.getByText("Cebu Branch")).toHaveCount(0)
})

test("view dialog shows all branch compliance sections", async ({ page }) => {
	const hoRow = page.locator("tbody tr").filter({ hasText: "Head Office" })
	await hoRow.getByRole("button").click()
	await page.getByRole("menuitem", { name: "View" }).click()

	await expect(page.getByRole("dialog")).toBeVisible()
	await expect(page.getByText("Branch Identity")).toBeVisible()
	await expect(page.getByText("BIR Compliance")).toBeVisible()
	await expect(page.getByText("Contact")).toBeVisible()
	await expect(page.getByText("PTU-NCR-2026-00124")).toBeVisible()
})
