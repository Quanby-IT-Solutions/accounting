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
	await page.getByRole("button", { name: "Open demo accounts" }).click()
	await Promise.all([
		page.waitForURL(url => !url.pathname.endsWith("/login"), {
			timeout: 30_000,
			waitUntil: "domcontentloaded",
		}),
		page
			.getByRole("dialog", { name: "Choose a demo workspace" })
			.getByRole("button", { name: /complete demo/i })
			.click(),
	])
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
	await expect(dialog.getByRole("button", { name: "Scan with OCR" })).toHaveCount(0)
	await expect(
		dialog.getByRole("button", { name: "Manual entry for Sales Invoice", exact: true })
	).toBeVisible()
	await expect(
		dialog.getByRole("button", { name: "Manual entry for Purchase Invoice", exact: true })
	).toBeVisible()

	await dialog.getByRole("button", { name: "Manual entry for Sales Invoice", exact: true }).click()
	await expect(page).toHaveURL(/\/accounting\/sales-invoice$/)
	await expect(page.getByRole("heading", { name: "Create Invoice", exact: true })).toBeVisible()

	await page.getByRole("dialog").getByRole("button", { name: "Cancel", exact: true }).click()
	await page.getByRole("button", { name: "Add source document", exact: true }).click()
	await page
		.getByRole("dialog")
		.getByRole("button", { name: "Manual entry for Sales Invoice", exact: true })
		.click()
	await expect(page.getByRole("heading", { name: "Create Invoice", exact: true })).toBeVisible()

	await page.goto("/accounting/source-documents")
	await page.getByRole("button", { name: "Add source document", exact: true }).click()
	await page
		.getByRole("dialog")
		.getByRole("button", { name: "Manual entry for Purchase Invoice", exact: true })
		.click()
	await expect(page).toHaveURL(/\/accounting\/accounts-payable\?tab=invoices$/)
	await expect(
		page.getByRole("heading", { name: "Create Purchase Invoice", exact: true })
	).toBeVisible()
})

test("sales invoice source document exposes the complete printed invoice editor", async ({
	page,
}) => {
	await page.goto("/accounting/source-documents")
	await page.getByRole("button", { name: "Add source document", exact: true }).click()
	await page
		.getByRole("dialog")
		.getByRole("button", { name: "Manual entry for Sales Invoice", exact: true })
		.click()

	const dialog = page.getByRole("dialog")
	await expect(dialog.getByRole("heading", { name: "Create Invoice", exact: true })).toBeVisible({
		timeout: 30_000,
	})
	for (const label of [
		"Sold To",
		"TIN",
		"Address",
		"Business Style",
		"Date",
		"Terms",
		"OSCA/PWD ID No.",
		"Cardholder's Signature",
	]) {
		await expect(dialog.getByLabel(label, { exact: true })).toBeVisible()
	}
	const lineTable = dialog.getByTestId("sales-invoice-editor-table")
	for (const heading of ["Qty", "Unit", "Articles", "Unit Price", "Amount"]) {
		await expect(lineTable.getByRole("columnheader", { name: heading, exact: true })).toBeVisible()
	}
	const totals = dialog.getByTestId("sales-invoice-totals")
	for (const total of [
		"VATable Sales",
		"VAT-Exempt Sales",
		"VAT Zero Rated Sales",
		"VAT Amount",
		"Total Sales (VAT Inclusive)",
		"Less: VAT",
		"Amount: Net of VAT",
		"Less: SC/PWD-Discount",
		"Less: Withholding Tax",
		"Amount Due",
		"Add: VAT",
		"Total Amount Due",
	]) {
		await expect(totals.getByText(total, { exact: true })).toBeVisible()
	}

	await dialog.getByRole("button", { name: "Add line item" }).click()
	await expect(dialog.locator('[data-testid="sales-invoice-line"]')).toHaveCount(2)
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
					customer_tin: { value: "123-456-789-000", confidence: 96, source: "query" },
					customer_address: {
						value: "123 OCR Street, Legazpi City",
						confidence: 96,
						source: "query",
					},
					business_style: {
						value: "Software Services",
						confidence: 96,
						source: "query",
					},
					terms: { value: "30 days", confidence: 96, source: "query" },
					osca_pwd_id_no: { value: "PWD-12345", confidence: 94, source: "query" },
					cardholder_signature: {
						value: "Juan Dela Cruz",
						confidence: 92,
						source: "query",
					},
					subtotal: { value: "1250.00", confidence: 95, source: "query" },
					sc_pwd_discount: { value: "100.00", confidence: 95, source: "query" },
					withholding_tax: { value: "50.00", confidence: 95, source: "query" },
					additional_vat: { value: "25.00", confidence: 95, source: "query" },
				},
				tables: [
					{
						headers: ["Qty", "Unit", "Articles", "Unit Price", "Amount"],
						rows: [
							["2", "unit", "Computer monitor", "500.00", "1000.00"],
							["1", "box", "HDMI cable", "250.00", "250.00"],
						],
					},
				],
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
	await expect(page.locator("#invoice-business-style")).toHaveValue("Software Services")
	await expect(page.locator("#invoice-terms")).toHaveValue("30 days")
	await expect(page.locator("#invoice-osca-pwd-id")).toHaveValue("PWD-12345")
	await expect(page.locator("#invoice-cardholder-signature")).toHaveValue("Juan Dela Cruz")
	await expect(page.locator('[data-testid="sales-invoice-line"]')).toHaveCount(2)
	await expect(page.locator("#invoice-line-0-unit-price")).toHaveValue("500.00")
	await expect(page.locator("#invoice-line-1-unit-price")).toHaveValue("250.00")
	await expect(page.locator("#invoice-sc-pwd-discount")).toHaveValue("100.00")
	await expect(page.locator("#invoice-withholding-tax")).toHaveValue("50.00")
	await expect(page.locator("#invoice-additional-vat")).toHaveValue("25.00")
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
