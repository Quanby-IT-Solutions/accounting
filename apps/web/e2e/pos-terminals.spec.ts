import { expect, test, type Page } from "@playwright/test"

async function loginAsSuperAdministrator(page: Page) {
	await page.goto("/login")
	await page.getByRole("button", { name: /Super Administrator/ }).click()
	await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
}

async function openAddTerminalDialog(page: Page) {
	await page.getByRole("button", { name: "Add Terminal" }).click()
	await expect(page.getByRole("dialog")).toBeVisible()
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
	await page.goto("/accounting/pos-terminals")
	await expect(page.getByRole("heading", { name: "POS Terminals" })).toBeVisible()
})

test("direct route load shows terminal records and key UI elements", async ({ page }) => {
	await expect(page.getByRole("button", { name: "Add Terminal" })).toBeVisible()
	await expect(page.locator("tbody tr")).not.toHaveCount(0)
	await expect(page.getByText("HO-POS-01")).toBeVisible()
	await expect(page.getByText("HO-POS-02")).toBeVisible()
	await expect(page.getByText("CEB-POS-01")).toBeVisible()
})

test("setup completeness checks for active terminal with valid sequence", async ({ page }) => {
	await expect(page.getByText("Setup Completion")).toBeVisible()
	await expect(page.getByText("Active compliant terminal")).toBeVisible()
	await expect(page.getByText("Valid receipt sequence")).toBeVisible()
	await expect(page.getByText("Unique terminal identity")).toBeVisible()
	await expect(page.getByText("Production terminals ready")).toBeVisible()
})

test("receipt sequence displays prefix and next number in table", async ({ page }) => {
	const hoRow = page.locator("tbody tr").filter({ hasText: "HO-POS-01" })
	await expect(hoRow.getByText(/OR-HO/)).toBeVisible()
	await expect(hoRow.getByText(/next/)).toBeVisible()
})

test("required fields validation blocks save without terminal code", async ({ page }) => {
	await openAddTerminalDialog(page)
	await page.getByLabel("Machine Identification No. (MIN)").fill("MIN-TEST-001")
	await page.getByLabel("Serial No.").fill("SN-TEST-001")
	await page.getByLabel("Model").fill("Quanby Cloud POS")
	await page.getByLabel("Permit To Use No.").fill("PTU-TEST-001")
	await page.getByLabel("Accreditation No.").fill("ACC-TEST-001")
	await page.getByLabel("Software Version").fill("1.0.0")
	await page.getByRole("button", { name: "Save Terminal" }).click()
	await expect(page.getByText("Terminal Code is required.")).toBeVisible()
})

test("required fields validation blocks save without MIN", async ({ page }) => {
	await openAddTerminalDialog(page)
	await page.getByLabel("Terminal Code").fill("TST-POS-01")
	await page.getByLabel("Serial No.").fill("SN-TEST-001")
	await page.getByLabel("Model").fill("Quanby Cloud POS")
	await page.getByLabel("Permit To Use No.").fill("PTU-TEST-001")
	await page.getByLabel("Accreditation No.").fill("ACC-TEST-001")
	await page.getByLabel("Software Version").fill("1.0.0")
	await page.getByRole("button", { name: "Save Terminal" }).click()
	await expect(page.getByText("Machine Identification No. (MIN) is required.")).toBeVisible()
})

test("duplicate terminal code validation blocks save", async ({ page }) => {
	await openAddTerminalDialog(page)
	await page.getByLabel("Terminal Code").fill("HO-POS-01")
	await page.getByLabel("Machine Identification No. (MIN)").fill("MIN-UNIQUE-001")
	await page.getByLabel("Serial No.").fill("SN-UNIQUE-001")
	await page.getByLabel("Model").fill("Quanby Cloud POS")
	await page.getByLabel("Permit To Use No.").fill("PTU-TEST-001")
	await page.getByLabel("Accreditation No.").fill("ACC-TEST-001")
	await page.getByLabel("Software Version").fill("1.0.0")
	await page.getByLabel("Receipt Sequence Prefix").fill("OR-TST")
	await page.getByLabel("Sequence Start No.").fill("1")
	await page.getByLabel("Sequence End No.").fill("999999")
	await page.getByLabel("Next Receipt No.").fill("1")
	await page.getByRole("button", { name: "Save Terminal" }).click()
	await expect(page.getByText("Terminal code, MIN, and serial number must each be unique.")).toBeVisible()
})

test("duplicate serial number validation blocks save", async ({ page }) => {
	await openAddTerminalDialog(page)
	await page.getByLabel("Terminal Code").fill("TST-POS-NEW")
	await page.getByLabel("Machine Identification No. (MIN)").fill("MIN-UNIQUE-999")
	await page.getByLabel("Serial No.").fill("SN-HO-0001")
	await page.getByLabel("Model").fill("Quanby Cloud POS")
	await page.getByLabel("Permit To Use No.").fill("PTU-TEST-001")
	await page.getByLabel("Accreditation No.").fill("ACC-TEST-001")
	await page.getByLabel("Software Version").fill("1.0.0")
	await page.getByLabel("Receipt Sequence Prefix").fill("OR-TST")
	await page.getByLabel("Sequence Start No.").fill("1")
	await page.getByLabel("Sequence End No.").fill("999999")
	await page.getByLabel("Next Receipt No.").fill("1")
	await page.getByRole("button", { name: "Save Terminal" }).click()
	await expect(page.getByText("Terminal code, MIN, and serial number must each be unique.")).toBeVisible()
})

test("sequence range validation blocks next number outside range", async ({ page }) => {
	await openAddTerminalDialog(page)
	await page.getByLabel("Terminal Code").fill("TST-POS-SEQ")
	await page.getByLabel("Machine Identification No. (MIN)").fill("MIN-SEQ-001")
	await page.getByLabel("Serial No.").fill("SN-SEQ-001")
	await page.getByLabel("Model").fill("Quanby Cloud POS")
	await page.getByLabel("Permit To Use No.").fill("PTU-TEST-001")
	await page.getByLabel("Accreditation No.").fill("ACC-TEST-001")
	await page.getByLabel("Software Version").fill("1.0.0")
	const branchSelectSeq = page.locator("select").filter({ has: page.locator("option", { hasText: "Head Office" }) }).first()
	await expect(branchSelectSeq).toBeVisible()
	await branchSelectSeq.selectOption("Head Office")
	await page.getByLabel("Receipt Sequence Prefix").fill("OR-TST")
	await page.getByLabel("Sequence Start No.").fill("1")
	await page.getByLabel("Sequence End No.").fill("100")
	await page.getByLabel("Next Receipt No.").fill("999")
	await page.getByRole("button", { name: "Save Terminal" }).click()
	await expect(page.getByText("Next receipt number must be within the start–end range.")).toBeVisible()
})

test("active terminal cannot have Disabled online status", async ({ page }) => {
	await openAddTerminalDialog(page)
	await page.getByLabel("Terminal Code").fill("TST-POS-DIS")
	await page.getByLabel("Machine Identification No. (MIN)").fill("MIN-DIS-001")
	await page.getByLabel("Serial No.").fill("SN-DIS-001")
	await page.getByLabel("Model").fill("Quanby Cloud POS")
	await page.getByLabel("Permit To Use No.").fill("PTU-TEST-001")
	await page.getByLabel("Accreditation No.").fill("ACC-TEST-001")
	await page.getByLabel("Software Version").fill("1.0.0")
	const branchSelectDis = page.locator("select").filter({ has: page.locator("option", { hasText: "Head Office" }) }).first()
	await expect(branchSelectDis).toBeVisible()
	await branchSelectDis.selectOption("Head Office")
	await page.getByLabel("Receipt Sequence Prefix").fill("OR-TST")
	await page.getByLabel("Sequence Start No.").fill("1")
	await page.getByLabel("Sequence End No.").fill("999999")
	await page.getByLabel("Next Receipt No.").fill("1")

	const onlineSelect = page.locator("select").filter({ has: page.locator("option", { hasText: "Online" }) }).first()
	await onlineSelect.selectOption("Disabled")

	const statusSelect = page.locator("select").last()
	await statusSelect.selectOption("Active")

	await page.getByRole("button", { name: "Save Terminal" }).click()
	await expect(page.getByText("An active terminal cannot have a Disabled online status.")).toBeVisible()
})

test("status filter tabs show correct subsets", async ({ page }) => {
	await page.getByRole("button", { name: "Active", exact: true }).click()
	await expect(page.getByText("HO-POS-01")).toBeVisible()
	await expect(page.getByText("CEB-POS-01")).toHaveCount(0)

	await page.getByRole("button", { name: "For Review", exact: true }).click()
	await expect(page.getByText("CEB-POS-01")).toBeVisible()
	await expect(page.getByText("HO-POS-01")).toHaveCount(0)

	await page.getByRole("button", { name: "Archived", exact: true }).click()
	await expect(page.getByText("TRN-POS-01")).toBeVisible()
})

test("view dialog shows all compliance sections", async ({ page }) => {
	const hoRow = page.locator("tbody tr").filter({ hasText: "HO-POS-01" })
	await hoRow.getByRole("button").click()
	await page.getByRole("menuitem", { name: "View" }).click()

	await expect(page.getByRole("dialog")).toBeVisible()
	await expect(page.getByRole("dialog").getByText("Terminal Identity")).toBeVisible()
	await expect(page.getByRole("dialog").getByText("BIR Compliance")).toBeVisible()
	await expect(page.getByRole("dialog").getByText("Receipt Sequence", { exact: true })).toBeVisible()
	await expect(page.getByText("ACC-NCR-2026-00124")).toBeVisible()
	await expect(page.getByText("PTU-NCR-2026-00124")).toBeVisible()
})

test("linked action navigates to Branch Setup", async ({ page }) => {
	await page.getByRole("link", { name: "Branch Setup" }).last().click()
	await expect(page).toHaveURL(/\/accounting\/branch-setup$/)
})

test("search filters terminals by code and MIN", async ({ page }) => {
	await page.getByPlaceholder("Search terminal").fill("CEB")
	await expect(page.getByText("CEB-POS-01")).toBeVisible()
	await expect(page.getByText("HO-POS-01")).toHaveCount(0)

	await page.getByPlaceholder("Search terminal").fill("MIN-HO-0002")
	await expect(page.getByText("HO-POS-02")).toBeVisible()
	await expect(page.getByText("HO-POS-01")).toHaveCount(0)
})
