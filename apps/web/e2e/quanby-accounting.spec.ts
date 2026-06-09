import { expect, test, type Page } from "@playwright/test"

type QuanbyModule = {
	slug: string
	title: string
	shortTitle?: string
}

const modules: readonly QuanbyModule[] = [
	{ slug: "company-profile", title: "Company Profile" },
	{ slug: "chart-of-accounts", title: "Chart of Accounts" },
	{ slug: "tax-configuration", title: "Tax Configuration" },
	{ slug: "branch-setup", title: "Branch Setup" },
	{ slug: "pos-terminals", title: "POS Terminals" },
	{
		slug: "products-services",
		title: "Products and Services",
		shortTitle: "Products and Services",
	},
	{ slug: "customers", title: "Customers" },
	{ slug: "users-roles", title: "Users and Roles", shortTitle: "Users and Roles" },
	{
		slug: "sales-invoice-official-receipt",
		title: "Sales Invoice / Official Receipt",
		shortTitle: "Sales Invoice / OR",
	},
	{ slug: "discounts", title: "Discounts" },
	{ slug: "payments", title: "Payments" },
	{ slug: "void-transactions", title: "Void Transactions" },
	{ slug: "refund-transactions", title: "Refund Transactions" },
	{ slug: "sales-return", title: "Sales Return" },
	{ slug: "x-reading", title: "End-of-Shift / X Reading", shortTitle: "X Reading" },
	{ slug: "z-reading", title: "End-of-Day / Z Reading", shortTitle: "Z Reading" },
	{ slug: "accounting-engine", title: "Accounting Engine" },
	{ slug: "general-journal", title: "General Journal" },
	{ slug: "general-ledger", title: "General Ledger" },
	{ slug: "trial-balance", title: "Trial Balance" },
	{ slug: "financial-statements", title: "Financial Statements" },
	{ slug: "bir-reports", title: "BIR Reports" },
	{ slug: "audit-trail", title: "Audit Trail" },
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
	await page.waitForURL("**/dashboard", { timeout: 15_000 })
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
		const shortTitle = "shortTitle" in module ? module.shortTitle : module.title
		await page.goto(`/accounting/${module.slug}`)
		await expect(page.getByRole("heading", { name: module.title })).toBeVisible()
		await expect(page.getByRole("button", { name: `Add ${shortTitle}` })).toBeVisible()
		await expect(page.locator("tbody tr")).not.toHaveCount(0)
		await expect(page.getByPlaceholder(`Search ${shortTitle.toLowerCase()} records`)).toBeVisible()
		await expectNoRuntimeFailure(page)
	})
}

test("Sales Invoice / OR editor computes totals, customizes preview, and saves locally", async ({
	page,
}) => {
	await page.goto("/accounting/sales-invoice-official-receipt")
	await page.getByRole("button", { name: "Add Sales Invoice / OR" }).click()

	await expect(page.getByRole("heading", { name: "Invoice Details" })).toBeVisible()
	await expect(page.getByRole("heading", { name: "Line Items" })).toBeVisible()
	await expect(page.getByRole("heading", { name: "Customize Invoice / Receipt" })).toBeVisible()
	await expect(page.getByRole("heading", { name: "Document Preview" })).toBeVisible()

	const lineInputs = page.locator("table input")
	await lineInputs.nth(0).fill("QBY-SVC-001")
	await lineInputs.nth(1).fill("Quanby setup service")
	await lineInputs.nth(2).fill("Implementation service package")
	await lineInputs.nth(3).fill("2")
	await lineInputs.nth(4).fill("1120")
	await lineInputs.nth(5).fill("120")

	await expect(page.getByText("PHP 2,240.00").first()).toBeVisible()
	await expect(page.getByText("PHP 120.00").first()).toBeVisible()
	await expect(page.getByText("PHP 227.14").first()).toBeVisible()
	await expect(page.getByText("PHP 2,120.00").first()).toBeVisible()

	await page
		.locator("select")
		.filter({ has: page.locator("option", { hasText: "Official Receipt" }) })
		.selectOption("Official Receipt")
	await expect(page.getByText("OFFICIAL RECEIPT", { exact: true })).toBeVisible()

	await page.getByRole("button", { name: "Create Sales Invoice / OR" }).click()
	await expect(page.getByText("SI-2026-0006")).toBeVisible()
	await expect(page.getByText("QBY-SVC-001")).toHaveCount(0)
	await expectNoRuntimeFailure(page)
})
