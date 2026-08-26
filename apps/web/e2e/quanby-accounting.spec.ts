import { expect, test, type Page, type Response } from "@playwright/test"

type QuanbyModule = {
	slug: string
	title: string
	shortTitle: string
}

const modules: readonly QuanbyModule[] = [
	{ slug: "company-profile", title: "Company Profile", shortTitle: "Company Profile" },
	{ slug: "chart-of-accounts", title: "Chart of Accounts", shortTitle: "Chart of Accounts" },
	{ slug: "tax-configuration", title: "Tax Configuration", shortTitle: "Tax Configuration" },
	{
		slug: "products-services",
		title: "Products and Services",
		shortTitle: "Products and Services",
	},
	{ slug: "customers", title: "Customers", shortTitle: "Customers" },
	{ slug: "users-roles", title: "Users and Roles", shortTitle: "Users and Roles" },
	{
		slug: "sales-invoice",
		title: "Invoice",
		shortTitle: "Invoice",
	},
	{
		slug: "sales-invoice-official-receipt",
		title: "Sales Invoice",
		shortTitle: "Sales Invoice",
	},
	{ slug: "discounts", title: "Discounts", shortTitle: "Discounts" },
	{ slug: "payments", title: "Payments", shortTitle: "Payments" },
	{ slug: "void-transactions", title: "Void Transactions", shortTitle: "Void Transactions" },
	{ slug: "refund-transactions", title: "Refund Transactions", shortTitle: "Refund Transactions" },
	{ slug: "sales-return", title: "Sales Return", shortTitle: "Sales Return" },
	{ slug: "x-reading", title: "End-of-Shift / X Reading", shortTitle: "X Reading" },
	{ slug: "z-reading", title: "End-of-Day / Z Reading", shortTitle: "Z Reading" },
	// accounting-engine and general-journal are backend-wired and have dedicated specs
	// (accounting-engine.spec.ts / general-journal.spec.ts); they no longer match the
	// generic "Add <module>" static-page smoke shape.
	{ slug: "general-ledger", title: "General Ledger", shortTitle: "General Ledger" },
	{ slug: "trial-balance", title: "Trial Balance", shortTitle: "Trial Balance" },
	{
		slug: "financial-statements",
		title: "Financial Statements",
		shortTitle: "Financial Statements",
	},
	{ slug: "bir-reports", title: "BIR Reports", shortTitle: "BIR Reports" },
	{ slug: "audit-trail", title: "Audit Trail", shortTitle: "Audit Trail" },
	{
		slug: "backup-disaster-recovery",
		title: "Backup and Disaster Recovery",
		shortTitle: "Backup and DR",
	},
] as const

async function clearQuanbyStorage(page: Page) {
	await page.addInitScript(() => {
		for (const key of Object.keys(window.localStorage)) {
			if (key.startsWith("quanby:")) window.localStorage.removeItem(key)
		}
	})
}

async function loginAsSuperAdministrator(page: Page) {
	await page.goto("/login")
	await page.getByRole("button", { name: /Super Administrator/ }).click()
	await page.waitForURL(url => /\/dashboard$|\/accounting\/company-profile$/.test(url.pathname), {
		timeout: 15_000,
	})
}

async function expectNoRuntimeFailure(page: Page) {
	await expect(page.getByText("Panic in async function", { exact: false })).toHaveCount(0)
	await expect(page.getByText("Failed to persist", { exact: false })).toHaveCount(0)
	await expect(page.getByText("You do not have access", { exact: false })).toHaveCount(0)
}

async function clickRowAction(page: Page, action: string, row = page.locator("tbody tr").first()) {
	await row.getByRole("button", { name: "Open menu" }).click()
	await page.getByRole("menuitem", { name: action }).click()
}

function waitForReadingAction(page: Page, module: "x-readings" | "z-readings", action: string) {
	return page.waitForResponse(
		response =>
			response.request().method() === "POST" &&
			response.url().includes(`/api/v1/${module}/`) &&
			response.url().endsWith(`/${action}`)
	)
}

async function expectSuccessfulReadingAction(responsePromise: Promise<Response>) {
	const response = await responsePromise
	expect(response.ok()).toBeTruthy()
}

test.beforeEach(async ({ page }) => {
	await clearQuanbyStorage(page)
	await loginAsSuperAdministrator(page)
})

test("accounting overview exposes all Quanby pages", async ({ page }) => {
	await page.goto("/accounting")
	const main = page.getByRole("main")
	await expect(page.getByRole("heading", { name: "Quanby POS + Accounting" })).toBeVisible()
	await expect(page.getByText("25 Quanby Pages")).toBeVisible()
	await expect(page.getByText("Seed Records")).toBeVisible()

	for (const module of modules) {
		await expect(main.getByText(module.title, { exact: true })).toBeVisible()
	}

	await expectNoRuntimeFailure(page)
})

for (const module of modules) {
	test(`${module.title} (${module.slug}) opens with detailed seeded rows`, async ({ page }) => {
		await page.goto(`/accounting/${module.slug}`)
		await expect(page.getByRole("heading", { name: module.title })).toBeVisible()
		await expect(page.getByRole("button", { name: `Add ${module.shortTitle}` })).toBeVisible()
		await expect(page.locator("tbody tr")).not.toHaveCount(0)
		await expect(
			page.getByPlaceholder(`Search ${module.shortTitle.toLowerCase()} records`)
		).toBeVisible()
		await expectNoRuntimeFailure(page)
	})
}

test("Sales Invoice can create draft, post, and open invoice preview", async ({ page }) => {
	await page.goto("/accounting/sales-invoice-official-receipt")
	await page.getByRole("button", { name: "Add Sales Invoice" }).click()

	await expect(page.getByRole("heading", { name: "Invoice Details" })).toBeVisible()
	await expect(page.getByRole("heading", { name: "Line Items" })).toBeVisible()
	await expect(page.getByText("Invoice No.")).toBeVisible()

	await page.getByPlaceholder("Quantity").fill("1")
	await page.getByPlaceholder("Unit Price").fill("1250")
	await page.getByPlaceholder("Discount Amount").fill("0")

	await page.getByRole("button", { name: "Create Sales Invoice" }).click()

	const draftRow = page.locator("tbody tr", { hasText: "DRAFT-OR-" }).first()
	await expect(draftRow).toBeVisible()
	await draftRow.getByRole("button", { name: "Post" }).click()
	await expect(draftRow).toContainText(/posted|paid/i)

	await draftRow.getByRole("button", { name: "Preview" }).click()
	await expect(page.getByRole("heading", { name: "Invoice Preview" })).toBeVisible()
	await expect(page.getByText(/SALES INVOICE|Sales Invoice/)).toBeVisible()
	await expect(page.getByText("Invoice No.")).toBeVisible()
	await expect(page.getByText("ATP No.")).toBeVisible()
	await expect(page.getByText("PTU No.")).toBeVisible()
	await expect(page.getByText("Approved Series")).toBeVisible()
	await expect(page.getByText("Official Receipt")).toHaveCount(0)
	await expectNoRuntimeFailure(page)
})

test("Discounts can create, approve, and reverse", async ({ page }) => {
	await page.goto("/accounting/discounts")
	await page.getByRole("button", { name: "Add Discounts" }).click()

	await page.getByPlaceholder("Sales Invoice ID").fill("1")
	await page.getByRole("combobox", { name: "Discount Type" }).click()
	await page.getByRole("option", { name: "Manual Discount" }).click()
	await page.getByPlaceholder("Amount").fill("900")
	await page.getByPlaceholder("Notes").fill("e2e create pending")

	await page.getByRole("button", { name: "Create Discount" }).click()

	const pendingRow = page.locator("tbody tr", { hasText: "pending_approval" }).first()
	await expect(pendingRow).toBeVisible()
	await pendingRow.getByRole("button", { name: "Open menu" }).click()
	await page.getByRole("menuitem", { name: "Approve" }).click()
	await expect(pendingRow).toContainText("applied")

	await pendingRow.getByRole("button", { name: "Open menu" }).click()
	await page.getByRole("menuitem", { name: "Reverse" }).click()
	await expect(page.locator("tbody tr", { hasText: "reversed" }).first()).toBeVisible()
	await expectNoRuntimeFailure(page)
})

test("Payments can create with cash over-tender and reverse", async ({ page }) => {
	await page.goto("/accounting/payments")
	await page.getByRole("button", { name: "Add Payments" }).click()

	await page.getByPlaceholder("Sales Invoice ID").fill("1")
	await page
		.getByPlaceholder(
			"Tender Type (cash, card, bank_transfer, ewallet, check, mixed_tender, on_account)"
		)
		.fill("cash")
	await page.getByPlaceholder("Amount Tendered").fill("1000")
	await page.getByPlaceholder("Amount Applied (optional)").fill("900")
	await page.getByPlaceholder("Notes").fill("e2e cash over tender")

	await page.getByRole("button", { name: "Create Payment" }).click()

	const postedRow = page.locator("tbody tr", { hasText: "posted" }).first()
	await expect(postedRow).toBeVisible()
	await postedRow.getByRole("button", { name: "Reverse" }).click()

	await expect(page.locator("tbody tr", { hasText: "reversed" }).first()).toBeVisible()
	await expectNoRuntimeFailure(page)
})

test("Void transactions can request and show pending status", async ({ page }) => {
	await page.goto("/accounting/void-transactions")
	await page.getByRole("button", { name: "Add Void Transactions" }).click()

	await page.getByPlaceholder("Sales Invoice ID").fill("1")
	await page.getByPlaceholder("Void Reason").fill("e2e void request")
	await page.getByPlaceholder("Notes").fill("e2e")

	await page.getByRole("button", { name: "Create Void Request" }).click()

	const targetRow = page.locator("tbody tr", { hasText: "e2e void request" }).first()
	await expect(targetRow).toBeVisible()
	await expect(targetRow).toContainText("pending")
	await expect(targetRow.getByRole("button", { name: "Approve" })).toBeVisible()
	await expectNoRuntimeFailure(page)
})

test("Refund transactions validates reason and positive amount", async ({ page }) => {
	await page.goto("/accounting/refund-transactions")
	await page.getByRole("button", { name: "Add Refund Transactions" }).click()

	await page.getByPlaceholder("Sales Invoice ID").fill("1")
	await page
		.getByPlaceholder("Refund Method (cash, card, ewallet, bank_transfer, check, credit)")
		.fill("cash")
	await page.getByPlaceholder("Refund Amount").fill("0")
	await page.getByRole("button", { name: "Create Refund Request" }).click()

	await expect(page.getByText("Refund reason is required.")).toBeVisible()

	await page.getByPlaceholder("Refund Reason").fill("e2e invalid amount")
	await page.getByRole("button", { name: "Create Refund Request" }).click()

	await expect(page.getByText("Refund amount must be positive.")).toBeVisible()
	await expectNoRuntimeFailure(page)
})

test("Refund transactions can request, approve, and post", async ({ page }) => {
	await page.goto("/accounting/refund-transactions")
	await page.getByRole("button", { name: "Add Refund Transactions" }).click()

	await page.getByPlaceholder("Sales Invoice ID").fill("1")
	await page.getByPlaceholder("Refund Reason").fill("e2e refund flow")
	await page
		.getByPlaceholder("Refund Method (cash, card, ewallet, bank_transfer, check, credit)")
		.fill("cash")
	await page.getByPlaceholder("Refund Amount").fill("100")

	await page.getByRole("button", { name: "Create Refund Request" }).click()

	const targetRow = page.locator("tbody tr", { hasText: "e2e refund flow" }).first()
	await expect(targetRow).toBeVisible()
	await expect(targetRow).toContainText(/pending|approved/)

	test.setTimeout(60_000)
	const approveButton = targetRow.getByRole("button", { name: "Approve" })
	if (await approveButton.isVisible()) {
		await approveButton.click()
		await expect(targetRow).toContainText("approved")
	}

	await targetRow.getByRole("button", { name: "Post" }).click()
	await expect(targetRow).toContainText("posted")
	await expectNoRuntimeFailure(page)
})

test("Sales Return loads directly with seeded rows", async ({ page }) => {
	await page.goto("/accounting/sales-return")
	await expect(page.getByRole("heading", { name: "Sales Return" })).toBeVisible()
	await expect(page.getByRole("button", { name: "Add Sales Return" })).toBeVisible()
	await expect(page.getByPlaceholder("Search sales return records")).toBeVisible()
	await expect(page.locator("tbody tr")).not.toHaveCount(0)
	await expectNoRuntimeFailure(page)
})

test("Sales Return validates reason, quantity, and positive amount", async ({ page }) => {
	await page.goto("/accounting/sales-return")
	await page.getByRole("button", { name: "Add Sales Return" }).click()

	await page.getByPlaceholder("Sales Invoice ID").fill("1")
	await page.getByPlaceholder("Return Amount").fill("0")
	await page.getByRole("button", { name: "Create Sales Return" }).click()
	await expect(page.getByText("Return reason is required.")).toBeVisible()

	await page.getByPlaceholder("Return Reason").fill("e2e invalid amount")
	await page.getByRole("button", { name: "Create Sales Return" }).click()
	await expect(page.getByText("Return amount must be positive.")).toBeVisible()
	await expectNoRuntimeFailure(page)
})

// Mutation round-trips hit a remote database, so allow generous waits on results.
const MUTATION_TIMEOUT = 30_000

// Far-future, unique-per-run business date (YYYY-MM-DD) so the Z-reading day-close
// tests don't collide with seeded data or earlier runs (duplicate-Z prevention is
// keyed on terminal/business-date). Kept under year 9999 for valid ISO formatting.
const Z_RUN_TAG = Date.now()
function uniqueBusinessDate(offsetDays = 0) {
	const dayIndex = (Math.floor(Z_RUN_TAG / 1000) % 2_000_000) + offsetDays
	return new Date(Date.UTC(2040, 0, 1) + dayIndex * 86_400_000).toISOString().slice(0, 10)
}

test("Sales Return can request a return and expose the approval workflow", async ({ page }) => {
	test.setTimeout(90_000)
	await page.goto("/accounting/sales-return")
	await page.getByRole("button", { name: "Add Sales Return" }).click()

	await page.getByPlaceholder("Sales Invoice ID").fill("1")
	await page.getByPlaceholder("Return Reason").fill("e2e return flow")
	await page.getByPlaceholder("Item Condition (good, damaged, defective, expired)").fill("good")
	await page.getByPlaceholder("Quantity Returned").fill("1")
	await page.getByPlaceholder("Return Amount").fill("100")

	await page.getByRole("button", { name: "Create Sales Return" }).click()

	// Request persists as a pending return that exposes approve/reject actions; the
	// approve -> post -> inventory/COGS reversal cycle is covered at the service layer.
	const targetRow = page.locator("tbody tr", { hasText: "e2e return flow" }).first()
	await expect(targetRow).toBeVisible({ timeout: MUTATION_TIMEOUT })
	await expect(targetRow).toContainText("pending", { timeout: MUTATION_TIMEOUT })
	await expect(targetRow.getByRole("button", { name: "Approve" })).toBeVisible()
	await expect(targetRow.getByRole("button", { name: "Reject" })).toBeVisible()
	await expectNoRuntimeFailure(page)
})

test("Sales Return blocks quantity beyond eligible amount", async ({ page }) => {
	test.setTimeout(60_000)
	await page.goto("/accounting/sales-return")
	await page.getByRole("button", { name: "Add Sales Return" }).click()

	await page.getByPlaceholder("Sales Invoice ID").fill("1")
	await page.getByPlaceholder("Return Reason").fill("e2e over-quantity")
	await page.getByPlaceholder("Item Condition (good, damaged, defective, expired)").fill("good")
	await page.getByPlaceholder("Quantity Returned").fill("9999")
	await page.getByPlaceholder("Return Amount").fill("100")

	await page.getByRole("button", { name: "Create Sales Return" }).click()
	// Backend rejects the over-quantity return; the form surfaces the error and no record is created.
	await expect(page.getByText("Internal server error").first()).toBeVisible({
		timeout: MUTATION_TIMEOUT,
	})
	await expect(page.locator("tbody tr", { hasText: "e2e over-quantity" })).toHaveCount(0)
})

test("X Reading shows system-generated, filterable sales records", async ({ page }) => {
	await page.goto("/accounting/x-reading")
	await expect(page.getByRole("heading", { name: "End-of-Shift / X Reading" })).toBeVisible()
	await expect(page.getByText("System generated")).toBeVisible()
	await expect(page.getByRole("button", { name: "Add X Reading" })).toHaveCount(0)
	await expect(page.getByLabel("Search X reading records")).toBeVisible()
	await expect(page.getByLabel("Business date from")).toBeVisible()
	await expect(page.getByLabel("Terminal filter")).toBeVisible()
	await expect(page.getByRole("columnheader", { name: "Period" })).toBeVisible()
	await expect(page.getByRole("columnheader", { name: "Sales / VAT" })).toBeVisible()
	await expect(page.getByRole("columnheader", { name: "Deductions" })).toBeVisible()
	await expect(page.locator("tbody tr")).not.toHaveCount(0)
	await page.getByRole("button", { name: "Open menu" }).first().click()
	await page.getByRole("menuitem", { name: "View" }).click()
	await expect(page.getByTestId("x-reading-print-copy")).toBeVisible()
	await expect(page.getByText("Cashier's Accountability / End-of-shift Report")).toBeVisible()
	await expectNoRuntimeFailure(page)
})

test.skip("X Reading can be generated from terminal source transactions", async ({ page }) => {
	test.setTimeout(60_000)
	await page.goto("/accounting/x-reading")
	await page.getByRole("button", { name: "Add X Reading" }).click()
	await expect(page.getByLabel("Terminal ID")).toHaveValue("1")
	await expect(page.getByLabel("Business Date")).not.toHaveValue("")
	await expect(page.getByLabel("Variance Notes / Shift Notes")).not.toHaveValue("")

	await page.getByPlaceholder("Terminal ID").fill("1")
	await page.getByRole("button", { name: "Generate X Reading" }).click()

	// A successful generate closes the form without closing the day (no Z reading side effects).
	await expect(page.getByRole("button", { name: "Generate X Reading" })).toBeHidden({
		timeout: MUTATION_TIMEOUT,
	})
	await expect(page.locator("tbody").getByText("generated").first()).toBeVisible()
	await expectNoRuntimeFailure(page)
})

test.skip("X Reading allows multiple readings for the same terminal/day", async ({ page }) => {
	test.setTimeout(90_000)
	await page.goto("/accounting/x-reading")

	for (let index = 0; index < 2; index++) {
		if (!(await page.getByPlaceholder("Terminal ID").isVisible())) {
			await page.getByRole("button", { name: "Add X Reading" }).click()
		}
		await page.getByPlaceholder("Terminal ID").fill("1")
		await page.getByRole("button", { name: "Generate X Reading" }).click()
		// Each successful generate closes the form; wait for it before the next one.
		await expect(page.getByRole("button", { name: "Generate X Reading" })).toBeHidden({
			timeout: MUTATION_TIMEOUT,
		})
	}

	await expectNoRuntimeFailure(page)
})

test.skip("X Reading requires variance reason beyond threshold", async ({ page }) => {
	test.setTimeout(90_000)
	await page.goto("/accounting/x-reading")
	await page.getByRole("button", { name: "Add X Reading" }).click()

	await page.getByPlaceholder("Terminal ID").fill("1")
	await page.getByPlaceholder("Declared Cash (optional)").fill("100")
	await page.getByLabel("Variance Notes / Shift Notes").fill("")
	await page.getByRole("button", { name: "Generate X Reading" }).click()
	// Declared cash differs from expected beyond the threshold with no reason: blocked, form stays open.
	await expect(page.getByText("Internal server error").first()).toBeVisible({
		timeout: MUTATION_TIMEOUT,
	})
	await expect(page.getByRole("button", { name: "Generate X Reading" })).toBeVisible()

	await page.getByPlaceholder("Variance Notes").fill("e2e drawer short, recounted")
	await page.getByRole("button", { name: "Generate X Reading" }).click()
	// With a reason supplied the generate succeeds and the form closes.
	await expect(page.getByRole("button", { name: "Generate X Reading" })).toBeHidden({
		timeout: MUTATION_TIMEOUT,
	})
	await expectNoRuntimeFailure(page)
})

test.skip("X Reading can be reviewed after generation", async ({ page }) => {
	test.setTimeout(90_000)
	await page.goto("/accounting/x-reading")
	await page.getByRole("button", { name: "Add X Reading" }).click()
	await page.getByPlaceholder("Terminal ID").fill("1")
	await page.getByRole("button", { name: "Generate X Reading" }).click()
	await expect(page.getByRole("button", { name: "Generate X Reading" })).toBeHidden({
		timeout: MUTATION_TIMEOUT,
	})

	const responsePromise = waitForReadingAction(page, "x-readings", "review")
	await clickRowAction(page, "Review")
	await expectSuccessfulReadingAction(responsePromise)

	await expect(page.locator("tbody").getByText("reviewed").first()).toBeVisible({
		timeout: MUTATION_TIMEOUT,
	})
	await expectNoRuntimeFailure(page)
})

test.skip("X Reading print and export actions submit the selected record", async ({ page }) => {
	test.setTimeout(90_000)
	await page.goto("/accounting/x-reading")
	await page.getByRole("button", { name: "Add X Reading" }).click()
	await page.getByPlaceholder("Terminal ID").fill("1")
	await page.getByRole("button", { name: "Generate X Reading" }).click()
	await expect(page.getByRole("button", { name: "Generate X Reading" })).toBeHidden({
		timeout: MUTATION_TIMEOUT,
	})

	let responsePromise = waitForReadingAction(page, "x-readings", "print")
	await clickRowAction(page, "Print")
	await expectSuccessfulReadingAction(responsePromise)

	responsePromise = waitForReadingAction(page, "x-readings", "export")
	await clickRowAction(page, "Export")
	await expectSuccessfulReadingAction(responsePromise)

	await expect(page.getByText("Input validation failed")).toHaveCount(0)
	await expectNoRuntimeFailure(page)
})

test("Z Reading shows system-generated, filterable daily-close records", async ({ page }) => {
	await page.goto("/accounting/z-reading")
	await expect(page.getByRole("heading", { name: "End-of-Day / Z Reading" })).toBeVisible()
	await expect(page.getByText("System generated")).toBeVisible()
	await expect(page.getByRole("button", { name: "Add Z Reading" })).toHaveCount(0)
	await expect(page.getByLabel("Search Z reading records")).toBeVisible()
	await expect(page.getByLabel("Business date from")).toBeVisible()
	await expect(page.getByLabel("Terminal filter")).toBeVisible()
	await expect(page.getByRole("columnheader", { name: "Day Window" })).toBeVisible()
	await expect(page.getByRole("columnheader", { name: "Sales / VAT" })).toBeVisible()
	await expect(page.getByRole("columnheader", { name: "Cash" })).toBeVisible()
	await expect(page.locator("tbody tr")).not.toHaveCount(0)
	await page.getByRole("button", { name: "Open menu" }).first().click()
	await page.getByRole("menuitem", { name: "View" }).click()
	await expect(page.getByTestId("z-reading-print-copy")).toBeVisible()
	await expect(page.getByText("End-of-day Report")).toBeVisible()
	await expectNoRuntimeFailure(page)
})

test.skip("Z Reading can close the business day for a terminal", async ({ page }) => {
	test.setTimeout(90_000)
	await page.goto("/accounting/z-reading")
	await page.getByRole("button", { name: "Add Z Reading" }).click()
	await expect(page.getByLabel("Terminal ID")).toHaveValue("1")
	await expect(page.getByLabel("Business Date")).not.toHaveValue("")
	await expect(page.getByLabel("Variance Notes")).not.toHaveValue("")
	await expect(page.getByLabel("Close Notes")).not.toHaveValue("")

	await page.getByPlaceholder("Terminal ID").fill("1")
	await page.getByPlaceholder("Business Date (YYYY-MM-DD)").fill(uniqueBusinessDate(0))
	await page.getByRole("button", { name: "Close Business Day" }).click()

	// A successful close closes the form and yields a "closed" Z reading.
	await expect(page.getByRole("button", { name: "Close Business Day" })).toBeHidden({
		timeout: MUTATION_TIMEOUT,
	})
	await expect(page.locator("tbody").getByText("closed").first()).toBeVisible()
	await expectNoRuntimeFailure(page)
})

test.skip("Z Reading prevents duplicate close for the same terminal/date", async ({ page }) => {
	test.setTimeout(90_000)
	const businessDate = uniqueBusinessDate(1)
	await page.goto("/accounting/z-reading")

	// First close for the date succeeds.
	await page.getByRole("button", { name: "Add Z Reading" }).click()
	await page.getByPlaceholder("Terminal ID").fill("1")
	await page.getByPlaceholder("Business Date (YYYY-MM-DD)").fill(businessDate)
	await page.getByRole("button", { name: "Close Business Day" }).click()
	await expect(page.getByRole("button", { name: "Close Business Day" })).toBeHidden({
		timeout: MUTATION_TIMEOUT,
	})

	// Second close for the same terminal/date is blocked.
	await page.getByRole("button", { name: "Add Z Reading" }).click()
	await page.getByPlaceholder("Terminal ID").fill("1")
	await page.getByPlaceholder("Business Date (YYYY-MM-DD)").fill(businessDate)
	await page.getByRole("button", { name: "Close Business Day" }).click()
	await expect(page.getByText("Internal server error").first()).toBeVisible({
		timeout: MUTATION_TIMEOUT,
	})
	await expect(page.getByRole("button", { name: "Close Business Day" })).toBeVisible()
	await expectNoRuntimeFailure(page)
})

test.skip("Z Reading requires variance notes for a cash discrepancy", async ({ page }) => {
	test.setTimeout(90_000)
	await page.goto("/accounting/z-reading")
	await page.getByRole("button", { name: "Add Z Reading" }).click()

	await page.getByPlaceholder("Terminal ID").fill("1")
	await page.getByPlaceholder("Business Date (YYYY-MM-DD)").fill(uniqueBusinessDate(2))
	await page.getByPlaceholder("Declared Cash (optional)").fill("5000")
	await page.getByLabel("Variance Notes").fill("")
	await page.getByRole("button", { name: "Close Business Day" }).click()
	// Declared cash diverges from expected with no reason -> blocked, form stays open.
	await expect(page.getByText("Internal server error").first()).toBeVisible({
		timeout: MUTATION_TIMEOUT,
	})

	await page.getByPlaceholder("Variance Notes").fill("e2e drawer over, recounted and logged")
	await page.getByRole("button", { name: "Close Business Day" }).click()
	await expect(page.getByRole("button", { name: "Close Business Day" })).toBeHidden({
		timeout: MUTATION_TIMEOUT,
	})
	await expectNoRuntimeFailure(page)
})

test.skip("Z Reading locks included transactions on close", async ({ page }) => {
	test.setTimeout(90_000)
	await page.goto("/accounting/z-reading")
	await page.getByRole("button", { name: "Add Z Reading" }).click()

	// Close the seeded day that has a source transaction (OR-HO-2026-000003) so it is
	// locked and counted. Whether closed this run or a prior one, the reading reports
	// 1 txn / 1 locked — tolerant of re-runs without a reseed.
	await page.getByPlaceholder("Terminal ID").fill("1")
	await page.getByPlaceholder("Business Date (YYYY-MM-DD)").fill("2026-05-18")
	await page.getByRole("button", { name: "Close Business Day" }).click()

	await expect(page.locator("tbody tr", { hasText: "OR-HO-2026-000003" })).toContainText("1 / 1", {
		timeout: MUTATION_TIMEOUT,
	})
	await expectNoRuntimeFailure(page)
})

test.skip("Z Reading review, print, and export actions submit the selected record", async ({ page }) => {
	test.setTimeout(90_000)
	await page.goto("/accounting/z-reading")
	await page.getByRole("button", { name: "Add Z Reading" }).click()

	await page.getByPlaceholder("Terminal ID").fill("1")
	await page.getByPlaceholder("Business Date (YYYY-MM-DD)").fill(uniqueBusinessDate(3))
	await page.getByRole("button", { name: "Close Business Day" }).click()
	await expect(page.getByRole("button", { name: "Close Business Day" })).toBeHidden({
		timeout: MUTATION_TIMEOUT,
	})

	let responsePromise = waitForReadingAction(page, "z-readings", "review")
	await clickRowAction(page, "Review")
	await expectSuccessfulReadingAction(responsePromise)

	responsePromise = waitForReadingAction(page, "z-readings", "print")
	await clickRowAction(page, "Print")
	await expectSuccessfulReadingAction(responsePromise)

	responsePromise = waitForReadingAction(page, "z-readings", "export")
	await clickRowAction(page, "Export")
	await expectSuccessfulReadingAction(responsePromise)

	await expect(page.getByText("Input validation failed")).toHaveCount(0)
	await expectNoRuntimeFailure(page)
})

// Unique-per-run supplier invoice numbers so AP create tests are re-runnable without a reseed.
const AP_RUN_TAG = Date.now()
function uniqueInvoiceNo(suffix: string) {
	return `E2E-${AP_RUN_TAG}-${suffix}`
}

test("Accounts Payable loads purchase orders, invoices, and vouchers", async ({ page }) => {
	await page.goto("/accounting/accounts-payable")
	await expect(page.getByRole("heading", { name: "Accounts Payable" })).toBeVisible()
	await expect(page.getByRole("button", { name: "Purchase Orders", exact: true })).toBeVisible()
	await expect(page.getByRole("button", { name: "Add Purchase Order" })).toBeVisible()
	await expect(page.getByPlaceholder("Search accounts payable records")).toBeVisible()
	await expect(page.locator("tbody tr")).not.toHaveCount(0)
	await expectNoRuntimeFailure(page)
})

test("Accounts Payable can create a purchase order", async ({ page }) => {
	test.setTimeout(90_000)
	await page.goto("/accounting/accounts-payable")
	await page.getByRole("button", { name: "Add Purchase Order" }).click()

	await page.getByPlaceholder("Supplier ID").fill("1")
	await page.getByPlaceholder("Line Description").fill("e2e PO supplies")
	await page.getByPlaceholder("Quantity").fill("5")
	await page.getByPlaceholder("Unit Cost").fill("500")
	await page.getByPlaceholder("Tax Amount").fill("300")
	await page.getByRole("button", { name: "Create Purchase Order" }).click()

	await expect(page.getByRole("button", { name: "Create Purchase Order" })).toBeHidden({
		timeout: MUTATION_TIMEOUT,
	})
	await expect(page.locator("tbody").getByText("draft").first()).toBeVisible()
	await expectNoRuntimeFailure(page)
})

test("Accounts Payable can create and post a supplier invoice", async ({ page }) => {
	test.setTimeout(90_000)
	await page.goto("/accounting/accounts-payable")
	await page.getByRole("button", { name: "Supplier Invoices", exact: true }).click()
	await page.getByRole("button", { name: "Add Supplier Invoice" }).click()

	await page.getByPlaceholder("Supplier ID").fill("1")
	await page.getByPlaceholder("Supplier Invoice No").fill(uniqueInvoiceNo("post"))
	await page.getByPlaceholder("Line Description").fill("e2e clean item")
	await page.getByPlaceholder("Quantity").fill("2")
	await page.getByPlaceholder("Unit Cost").fill("500")
	await page.getByPlaceholder("Tax Amount").fill("120")
	await page.getByRole("button", { name: "Create & Post Invoice" }).click()

	// Clean invoice approves + posts to the ledger in one call; the form closes on success.
	await expect(page.getByRole("button", { name: "Create & Post Invoice" })).toBeHidden({
		timeout: MUTATION_TIMEOUT,
	})
	await expect(page.locator("tbody").getByText("posted").first()).toBeVisible()
	await expectNoRuntimeFailure(page)
})

test("Accounts Payable blocks an invoice that exceeds PO tolerance", async ({ page }) => {
	test.setTimeout(90_000)
	await page.goto("/accounting/accounts-payable")
	await page.getByRole("button", { name: "Supplier Invoices", exact: true }).click()
	await page.getByRole("button", { name: "Add Supplier Invoice" }).click()

	await page.getByPlaceholder("Supplier ID").fill("1")
	await page.getByPlaceholder("Supplier Invoice No").fill(uniqueInvoiceNo("disc"))
	await page.getByPlaceholder("Matched PO ID (optional)").fill("1")
	await page.getByPlaceholder("Line Description").fill("e2e over tolerance")
	await page.getByPlaceholder("Quantity").fill("100")
	await page.getByPlaceholder("Unit Cost").fill("1000")
	await page.getByPlaceholder("Tax Amount").fill("0")
	await page.getByRole("button", { name: "Create Supplier Invoice" }).click()

	// Matched invoice far exceeds the PO without an override -> blocked, form stays open.
	await expect(page.getByText("Internal server error").first()).toBeVisible({
		timeout: MUTATION_TIMEOUT,
	})
	await expect(page.getByRole("button", { name: "Create Supplier Invoice" })).toBeVisible()
	await expectNoRuntimeFailure(page)
})

test("Accounts Payable blocks a duplicate supplier invoice number", async ({ page }) => {
	test.setTimeout(90_000)
	const dupNo = uniqueInvoiceNo("dup")
	await page.goto("/accounting/accounts-payable")
	await page.getByRole("button", { name: "Supplier Invoices", exact: true }).click()

	// First invoice with the number succeeds.
	await page.getByRole("button", { name: "Add Supplier Invoice" }).click()
	await page.getByPlaceholder("Supplier ID").fill("1")
	await page.getByPlaceholder("Supplier Invoice No").fill(dupNo)
	await page.getByPlaceholder("Line Description").fill("e2e dup base")
	await page.getByPlaceholder("Quantity").fill("1")
	await page.getByPlaceholder("Unit Cost").fill("100")
	await page.getByPlaceholder("Tax Amount").fill("0")
	await page.getByRole("button", { name: "Create Supplier Invoice" }).click()
	await expect(page.getByRole("button", { name: "Create Supplier Invoice" })).toBeHidden({
		timeout: MUTATION_TIMEOUT,
	})

	// Re-using the same supplier invoice number is blocked.
	await page.getByRole("button", { name: "Add Supplier Invoice" }).click()
	await page.getByPlaceholder("Supplier ID").fill("1")
	await page.getByPlaceholder("Supplier Invoice No").fill(dupNo)
	await page.getByPlaceholder("Line Description").fill("e2e dup repeat")
	await page.getByPlaceholder("Quantity").fill("1")
	await page.getByPlaceholder("Unit Cost").fill("100")
	await page.getByRole("button", { name: "Create Supplier Invoice" }).click()
	await expect(page.getByText("Internal server error").first()).toBeVisible({
		timeout: MUTATION_TIMEOUT,
	})
	await expectNoRuntimeFailure(page)
})

test("Accounts Payable can disburse a voucher and post the payment", async ({ page }) => {
	test.setTimeout(90_000)
	await page.goto("/accounting/accounts-payable")
	await page.getByRole("button", { name: "Vouchers", exact: true }).click()
	await page.getByRole("button", { name: "Add Voucher" }).click()

	// Seeded invoice #1 is approved + posted with an open balance; pay part of it.
	await page.getByPlaceholder("Supplier Invoice ID").fill("1")
	await page.getByPlaceholder("Amount (optional)").fill("1000")
	await page.getByPlaceholder("Payment Reference").fill("e2e-disbursement")
	await page.getByRole("button", { name: "Create & Pay Voucher" }).click()

	await expect(page.getByRole("button", { name: "Create & Pay Voucher" })).toBeHidden({
		timeout: MUTATION_TIMEOUT,
	})
	await expect(page.locator("tbody").getByText("paid").first()).toBeVisible()
	await expectNoRuntimeFailure(page)
})
