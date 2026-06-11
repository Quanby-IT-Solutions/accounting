import { expect, test, type Page } from "@playwright/test"

type QuanbyModule = {
	slug: string
	title: string
	shortTitle: string
}

const modules: readonly QuanbyModule[] = [
	{ slug: "company-profile", title: "Company Profile", shortTitle: "Company Profile" },
	{ slug: "chart-of-accounts", title: "Chart of Accounts", shortTitle: "Chart of Accounts" },
	{ slug: "tax-configuration", title: "Tax Configuration", shortTitle: "Tax Configuration" },
	{ slug: "branch-setup", title: "Branch Setup", shortTitle: "Branch Setup" },
	{ slug: "pos-terminals", title: "POS Terminals", shortTitle: "POS Terminals" },
	{
		slug: "products-services",
		title: "Products and Services",
		shortTitle: "Products and Services",
	},
	{ slug: "customers", title: "Customers", shortTitle: "Customers" },
	{ slug: "users-roles", title: "Users and Roles", shortTitle: "Users and Roles" },
	{
		slug: "sales-invoice-official-receipt",
		title: "Sales Invoice / Official Receipt",
		shortTitle: "Sales Invoice / OR",
	},
	{ slug: "discounts", title: "Discounts", shortTitle: "Discounts" },
	{ slug: "payments", title: "Payments", shortTitle: "Payments" },
	{ slug: "void-transactions", title: "Void Transactions", shortTitle: "Void Transactions" },
	{ slug: "refund-transactions", title: "Refund Transactions", shortTitle: "Refund Transactions" },
	{ slug: "sales-return", title: "Sales Return", shortTitle: "Sales Return" },
	{ slug: "x-reading", title: "End-of-Shift / X Reading", shortTitle: "X Reading" },
	{ slug: "z-reading", title: "End-of-Day / Z Reading", shortTitle: "Z Reading" },
	{ slug: "accounting-engine", title: "Accounting Engine", shortTitle: "Accounting Engine" },
	{ slug: "general-journal", title: "General Journal", shortTitle: "General Journal" },
	{ slug: "general-ledger", title: "General Ledger", shortTitle: "General Ledger" },
	{ slug: "trial-balance", title: "Trial Balance", shortTitle: "Trial Balance" },
	{ slug: "financial-statements", title: "Financial Statements", shortTitle: "Financial Statements" },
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

test.beforeEach(async ({ page }) => {
	await clearQuanbyStorage(page)
	await loginAsSuperAdministrator(page)
})

test("accounting overview exposes all Quanby pages", async ({ page }) => {
	await page.goto("/accounting")
	const main = page.getByRole("main")
	await expect(page.getByRole("heading", { name: "Quanby POS + Accounting" })).toBeVisible()
	await expect(page.getByText("24 Quanby Pages")).toBeVisible()
	await expect(page.getByText("Seed Records")).toBeVisible()

	for (const module of modules) {
		await expect(main.getByText(module.title, { exact: true })).toBeVisible()
	}

	await expectNoRuntimeFailure(page)
})

for (const module of modules) {
	test(`${module.title} opens with detailed seeded rows`, async ({ page }) => {
		await page.goto(`/accounting/${module.slug}`)
		await expect(page.getByRole("heading", { name: module.title })).toBeVisible()
		await expect(page.getByRole("button", { name: `Add ${module.shortTitle}` })).toBeVisible()
		await expect(page.locator("tbody tr")).not.toHaveCount(0)
		await expect(page.getByPlaceholder(`Search ${module.shortTitle.toLowerCase()} records`)).toBeVisible()
		await expectNoRuntimeFailure(page)
	})
}

test("Sales Invoice / OR can create draft, post, and open preview", async ({ page }) => {
	await page.goto("/accounting/sales-invoice-official-receipt")
	await page.getByRole("button", { name: "Add Sales Invoice / OR" }).click()

	await expect(page.getByRole("heading", { name: "Invoice Details" })).toBeVisible()
	await expect(page.getByRole("heading", { name: "Line Items" })).toBeVisible()
	await expect(page.getByRole("heading", { name: "Document Preview" })).toBeVisible()

	await page.getByPlaceholder("Quantity").fill("1")
	await page.getByPlaceholder("Unit Price").fill("1250")
	await page.getByPlaceholder("Discount Amount").fill("0")

	await page.getByRole("button", { name: "Create Sales Invoice / OR" }).click()

	const draftRow = page.locator("tbody tr", { hasText: "DRAFT-OR-" }).first()
	await expect(draftRow).toBeVisible()
	await draftRow.getByRole("button", { name: "Post" }).click()
	await expect(draftRow).toContainText(/posted|paid/i)

	await draftRow.getByRole("button", { name: "Preview" }).click()
	await expect(page.getByRole("heading", { name: "Receipt Preview" })).toBeVisible()
	await expect(page.getByText("OFFICIAL RECEIPT")).toBeVisible()
	await expectNoRuntimeFailure(page)
})

test("Discounts can create, approve, and reverse", async ({ page }) => {
	await page.goto("/accounting/discounts")
	await page.getByRole("button", { name: "Add Discounts" }).click()

	await page.getByPlaceholder("Sales Invoice ID").fill("1")
	await page.getByPlaceholder("Discount Type (senior_citizen, pwd, solo_parent, national_athlete_coach, promo, manual)").fill("manual")
	await page.getByPlaceholder("Amount").fill("900")
	await page.getByPlaceholder("Notes").fill("e2e create pending")

	await page.getByRole("button", { name: "Create Discount" }).click()

	const pendingRow = page.locator("tbody tr", { hasText: "pending_approval" }).first()
	await expect(pendingRow).toBeVisible()
	await pendingRow.getByRole("button", { name: "Approve" }).click()
	await expect(pendingRow).toContainText("applied")

	await pendingRow.getByRole("button", { name: "Reverse" }).click()
	await expect(page.locator("tbody tr", { hasText: "reversed" }).first()).toBeVisible()
	await expectNoRuntimeFailure(page)
})

test("Payments can create with cash over-tender and reverse", async ({ page }) => {
	await page.goto("/accounting/payments")
	await page.getByRole("button", { name: "Add Payments" }).click()

	await page.getByPlaceholder("Sales Invoice ID").fill("1")
	await page.getByPlaceholder("Tender Type (cash, card, bank_transfer, ewallet, check, mixed_tender, on_account)").fill("cash")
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
	await page.getByPlaceholder("Refund Method (cash, card, ewallet, bank_transfer, check, credit)").fill("cash")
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
	await page.getByPlaceholder("Refund Method (cash, card, ewallet, bank_transfer, check, credit)").fill("cash")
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
