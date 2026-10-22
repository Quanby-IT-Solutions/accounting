import { expect, test, type Page } from "@playwright/test"

async function loginAsSuperAdministrator(page: Page) {
	await page.goto("/login", { waitUntil: "domcontentloaded", timeout: 30_000 })
	await page.getByRole("textbox", { name: "Email Address" }).fill("admin@quanby.com")
	await page.getByLabel("Password", { exact: true }).fill("password123")
	await page.getByRole("button", { name: "Sign in with email" }).click()
	await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
}

test("Purchase Invoices accepts a supplier document and View shows saved data and document", async ({
	page,
}) => {
	test.setTimeout(90_000)
	await loginAsSuperAdministrator(page)
	await page.goto("/accounting/accounts-payable")

	await expect(page.getByRole("heading", { name: "Purchase Invoices" })).toBeVisible()
	await expect(page.getByRole("button", { name: "Add Purchase Invoice" })).toBeVisible()
	await expect(page.getByRole("button", { name: "Add Purchase Order" })).toHaveCount(0)
	await expect(page.getByRole("button", { name: "Add Voucher" })).toHaveCount(0)
	await expect(page.locator("tbody tr").first()).not.toContainText("No purchase invoices yet")

	await page.route("**/upload/single?folder=supplier-invoices", route =>
		route.fulfill({
			status: 201,
			contentType: "application/json",
			body: JSON.stringify({
				key: "supplier-invoices/e2e-supplier-invoice.svg",
				url: "/sample-supplier-invoice.svg",
				size: 4821,
			}),
		})
	)
	await page.getByRole("button", { name: "Add Purchase Invoice" }).click()
	const dialog = page.getByRole("dialog", { name: "Create Purchase Invoice" })
	await expect(dialog).toBeVisible()
	await expect(dialog.getByLabel("Purchase Invoice No.")).toHaveValue("")
	await expect(dialog.getByLabel("Description", { exact: true })).toHaveValue("")
	await expect(dialog.getByLabel("Invoice Date")).not.toHaveValue("")
	await expect(dialog.getByText("Upload supplier invoice")).toBeVisible()
	const invoiceNo = `E2E-PINV-${Date.now()}`
	await dialog.getByLabel("Purchase Invoice No.").fill(invoiceNo)
	await dialog.getByRole("combobox", { name: "Supplier" }).click()
	await page.getByRole("option").first().click()
	await dialog.getByLabel("Description").fill("Uploaded supplier invoice test")
	await dialog.getByLabel("Quantity for item 1", { exact: true }).fill("10")
	await dialog.getByLabel("Unit cost for item 1", { exact: true }).fill("1000")
	await dialog.getByLabel("Supplier Invoice Document").setInputFiles({
		name: "supplier-invoice.svg",
		mimeType: "image/svg+xml",
		buffer: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>"),
	})
	await expect(dialog.getByText("supplier-invoice.svg")).toBeVisible()
	await expect(dialog.getByText("Subtotal")).toBeVisible()
	await dialog.getByRole("button", { name: "Add line item" }).click()
	await expect(dialog.getByText("2 items")).toBeVisible()
	await dialog.getByLabel("Description for item 2").fill("Printer paper")
	await dialog.getByLabel("Quantity for item 2").fill("2")
	await dialog.getByLabel("Unit cost for item 2").fill("250")
	await expect(dialog.getByText("PHP 10,500.00")).toBeVisible()
	await dialog.getByRole("button", { name: "Create Purchase Invoice" }).click()
	await expect(dialog).toBeHidden({ timeout: 20_000 })

	const createdRow = page.locator("tbody tr", { hasText: invoiceNo })
	await expect(createdRow).toBeVisible()
	await createdRow.getByRole("button", { name: "View" }).click()
	const viewDialog = page.getByRole("dialog", { name: /Purchase Invoice/ })
	await expect(viewDialog).toContainText("Recorded supplier data")
	await expect(viewDialog).toContainText("Uploaded supplier invoice test")
	await expect(viewDialog).toContainText("Printer paper")
	await expect(viewDialog.getByText("Invoice Lines")).toBeVisible()
	await expect(viewDialog.getByRole("img", { name: /Supplier invoice/ })).toBeVisible()
})
