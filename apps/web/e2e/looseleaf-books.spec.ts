import { expect, test, type Page } from "@playwright/test"

const BOOKS = [
	{
		path: "/accounting/source-documents",
		title: "Source Documents",
		headers: ["Date", "Type", "Customer / Vendor", "Gross Amount"],
	},
	{
		path: "/accounting/sales-book-journal",
		title: "Sales Book Journal",
		headers: ["Customer Name", "Vatable Sales", "Tax Exempt Sales", "Zero Rated Sales"],
	},
	{
		path: "/accounting/cash-receipts-journal",
		title: "Cash Receipts Journal",
		headers: ["VAT Exclusive Sales", "VAT Amount (Output VAT)", "Vatable Sales"],
	},
	{
		path: "/accounting/purchases-book-journal",
		title: "Purchases Book Journal",
		headers: ["Vendor Name", "Vatable Purchases", "VAT Exempt Purchases"],
	},
	{
		path: "/accounting/cash-disbursements-journal",
		title: "Cash Disbursements Journal",
		headers: ["VAT Exclusive Purchase", "VAT Amount (Input VAT)", "Gross Purchases"],
	},
] as const

async function loginAsSuperAdministrator(page: Page) {
	await page.goto("/login")
	await page.getByRole("button", { name: /complete demo|Super Administrator/i }).click()
	await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
})

for (const book of BOOKS) {
	test(`${book.title} has its own workbook-aligned page`, async ({ page }) => {
		await page.goto(book.path)
		await expect(page.getByRole("heading", { name: book.title, exact: true })).toBeVisible({
			timeout: 30_000,
		})
		await expect(page.getByText("Quanby Solutions Inc.", { exact: true })).toBeVisible()
		for (const header of book.headers) {
			await expect(page.getByRole("columnheader", { name: header, exact: true })).toBeVisible()
		}
		await expect(page.getByText(/Customer 1|Supplier 1/).first()).toBeVisible()
	})
}

test("sidebar exposes every looseleaf book as a separate destination", async ({ page }) => {
	await page.goto("/accounting/source-documents")
	for (const book of BOOKS) {
		await expect(
			page.locator(`a[href="${book.path}"]`).filter({ hasText: book.title })
		).toBeVisible()
	}
	await expect(
		page.locator('a[href="/accounting/general-journal"]').filter({ hasText: "General Journal" })
	).toBeVisible()
	await expect(
		page.locator('a[href="/accounting/general-ledger"]').filter({ hasText: "General Ledger" })
	).toBeVisible()
})
