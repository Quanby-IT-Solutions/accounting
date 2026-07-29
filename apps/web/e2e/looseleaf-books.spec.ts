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
		headers: [
			"DATE",
			"TIN",
			"CUSTOMER NAME",
			"CUSTOMER ADDRESS",
			"INVOICE NO.",
			"REFERENCE NO",
			"VATABLE SALES",
			"TAX EXEMPT SALES",
			"ZERO RATED SALES",
		],
	},
	{
		path: "/accounting/cash-receipts-journal",
		title: "Cash Receipts Journal",
		headers: [
			"DATE",
			"TIN",
			"CUSTOMER NAME",
			"CUSTOMER ADDRESS",
			"INVOICE NO.",
			"REFERENCE NO.",
			"DESCRIPTION",
			"VAT EXCLUSIVE SALES",
			"VAT AMOUNT (OUTPUT VAT)",
			"VATABLE SALES",
		],
	},
	{
		path: "/accounting/purchases-book-journal",
		title: "Purchases Book Journal",
		headers: [
			"DATE",
			"TIN",
			"VENDOR NAME",
			"VENDOR ADDRESS",
			"REFERENCE NO.",
			"DESCRIPTION",
			"VATABLE PURCHASES",
			"VAT EXEMPT PURCHASES",
		],
	},
	{
		path: "/accounting/cash-disbursements-journal",
		title: "Cash Disbursements Journal",
		headers: [
			"DATE",
			"TIN",
			"VENDOR NAME",
			"VENDOR ADDRESS",
			"REFERENCE NO.",
			"DESCRIPTION",
			"VAT EXCLUSIVE PURCHASE",
			"VAT AMOUNT (INPUT VAT)",
			"GROSS PURCHASES",
		],
	},
] as const

const SIDEBAR_BOOKS = BOOKS.filter(book => book.path !== "/accounting/source-documents")

async function loginAsSuperAdministrator(page: Page) {
	await page.goto("/login")
	await page.locator("summary").filter({ hasText: "Demo access" }).first().click()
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
		await expect(page.getByText("Records", { exact: true })).toBeVisible()
		if (book.path === "/accounting/cash-disbursements-journal") {
			await expect(page.getByText("Registered Book of Accounts", { exact: true })).toHaveCount(0)
			await expect(
				page.getByText("Cash Disbursements Journal Register", { exact: true })
			).toHaveCount(0)
		}
		for (const header of book.headers) {
			await expect(page.getByRole("columnheader", { name: header, exact: true })).toBeVisible()
		}
		const linkedParty =
			book.path === "/accounting/cash-receipts-journal"
				? "Quanby Solutions Inc."
				: book.path === "/accounting/cash-disbursements-journal"
					? "Quanby Office Supplies Partner"
					: /Customer 1|Supplier 1/
		await expect(page.getByText(linkedParty).first()).toBeVisible()
	})
}

test("sidebar exposes every looseleaf book as a separate destination", async ({ page }) => {
	await page.goto("/accounting/source-documents")
	for (const book of SIDEBAR_BOOKS) {
		await expect(
			page.locator(`a[href="${book.path}"]`).filter({ hasText: book.title })
		).toBeVisible()
	}
	await expect(page.locator('a[href="/accounting/source-documents"]')).toHaveCount(0)
	await expect(
		page.locator('a[href="/accounting/general-journal"]').filter({ hasText: "General Journal" })
	).toBeVisible()
	await expect(
		page.locator('a[href="/accounting/general-ledger"]').filter({ hasText: "General Ledger" })
	).toBeVisible()
})

test("sidebar quick action lists every source document type", async ({ page }) => {
	await page.goto("/accounting/source-documents")
	await page.getByRole("button", { name: "Add source document", exact: true }).click()
	const dialog = page.getByRole("dialog")
	await expect(dialog).toContainText("Add Source Document")
	for (const title of ["Sales Invoice", "Purchase Invoice"]) {
		await expect(dialog.getByText(title, { exact: true })).toBeVisible()
	}
	await expect(dialog.getByText("Bank Statements", { exact: true })).toHaveCount(0)
	await expect(dialog.getByText("Time Sheets", { exact: true })).toHaveCount(0)
	await expect(dialog.getByRole("button", { name: "Scan with OCR" })).toHaveCount(2)
	await expect(dialog.getByRole("button", { name: "Manual entry" })).toHaveCount(2)

	await dialog.getByRole("button", { name: "Manual entry" }).first().click()
	await expect(page).toHaveURL(/\/accounting\/sales-invoice$/)
	await expect(page.getByRole("heading", { name: "Create Invoice", exact: true })).toBeVisible()

	await page.goto("/accounting/source-documents")
	await page.getByRole("button", { name: "Add source document", exact: true }).click()
	await page.getByRole("dialog").getByRole("button", { name: "Manual entry" }).nth(1).click()
	await expect(page).toHaveURL(/\/accounting\/accounts-payable\?tab=invoices$/)
	await expect(
		page.getByRole("heading", { name: "Create Purchase Invoice", exact: true })
	).toBeVisible()
})

test("invoice OCR reviews and applies extracted values", async ({ page }) => {
	await page.route("**/api/ocr/source-document**", async route => {
		await route.fulfill({
			status: 200,
			contentType: "application/json",
			body: JSON.stringify({
				documentType: "invoices",
				sourceFile: {
					name: "invoice.png",
					contentType: "image/png",
					size: 128,
					key: "ocr/invoice.png",
				},
				fields: {
					invoice_number: { value: "INV-1001", confidence: 98, source: "query" },
					document_date: { value: "2026-07-28", confidence: 97, source: "query" },
					customer_name: { value: "OCR Customer", confidence: 96, source: "query" },
					subtotal: { value: "1250.00", confidence: 95, source: "query" },
				},
				tables: [],
				extractedText: "INV-1001 OCR Customer 1250.00",
				overallConfidence: 96.5,
				warnings: [],
			}),
		})
	})

	await page.goto("/accounting/sales-invoice?ocr=1&source=invoices")
	const ocrDialog = page.getByRole("dialog")
	await expect(ocrDialog).toContainText("Scan Invoice")
	await ocrDialog.locator('input[type="file"]').setInputFiles({
		name: "invoice.png",
		mimeType: "image/png",
		buffer: Buffer.from("test invoice"),
	})
	await ocrDialog.getByRole("button", { name: "Scan document" }).click()
	await expect(ocrDialog).toContainText("OCR Customer")
	await ocrDialog.getByRole("button", { name: "Use extracted data" }).click()
	await expect(page.locator("#invoice-customer-name")).toHaveValue("OCR Customer")
	await expect(page.locator("#invoice-unit-price")).toHaveValue("1250.00")
})

test("each source document destination opens its OCR uploader", async ({ page }) => {
	const destinations = [
		["/accounting/sales-invoice?ocr=1&source=invoices", "Scan Invoice"],
		[
			"/accounting/accounts-payable?tab=invoices&ocr=1&source=purchase-invoices",
			"Scan Purchase Invoice",
		],
	] as const

	for (const [path, title] of destinations) {
		await page.goto(path)
		await expect(page.getByRole("dialog")).toContainText(title, { timeout: 30_000 })
		await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click()
	}
})

test("looseleaf journal table exposes pagination controls", async ({ page }) => {
	await page.goto("/accounting/cash-disbursements-journal")
	await expect(page.getByText(/Page 1 of 1/)).toBeVisible()
	await expect(page.getByText("Rows per page", { exact: true })).toBeVisible()
})

test("cash disbursements shows the linked paid purchase", async ({ page }) => {
	await page.goto("/accounting/cash-disbursements-journal")
	await expect(page.getByText("Showing 1-1 of 1 records", { exact: true })).toBeVisible()
	await expect(page.locator("tbody tr")).toHaveCount(1)
	await expect(page.getByText("APX-2026-0990", { exact: false }).first()).toBeVisible()
})
