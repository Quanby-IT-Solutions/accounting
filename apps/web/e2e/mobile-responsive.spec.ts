import { expect, test, type Locator, type Page } from "@playwright/test"

import { loginWithEmail } from "./fixtures/login"

test.use({ actionTimeout: 15_000, navigationTimeout: 30_000, serviceWorkers: "block" })

// Allow fractional CSS-pixel rounding at scroll-area borders.
const CONTROL_VIEWPORT_RATIO = 0.99

async function expectPageFits(page: Page) {
	await expect
		.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
		.toBeLessThanOrEqual(1)
}

async function expectDialogFits(dialog: Locator, page: Page) {
	await expect(dialog).toBeVisible()
	await expect
		.poll(async () => {
			const box = await dialog.boundingBox()
			const size = page.viewportSize()!
			return (
				!!box &&
				box.x >= 0 &&
				box.y >= 0 &&
				box.x + box.width <= size.width + 1 &&
				box.y + box.height <= size.height + 1
			)
		})
		.toBe(true)
	expect(
		await dialog.evaluate(element => element.scrollWidth - element.clientWidth)
	).toBeLessThanOrEqual(1)
}

const sizes = [
	{ width: 320, height: 568 },
	{ width: 390, height: 844 },
	{ width: 768, height: 1024 },
	{ width: 1024, height: 768 },
	{ width: 1440, height: 900 },
]

for (const size of sizes) {
	test(`${size.width}px invoice editor, scan review and templates remain reachable`, async ({
		page,
	}, testInfo) => {
		test.setTimeout(180_000)
		await page.setViewportSize(size)
		await loginWithEmail(page)
		await page.goto("/accounting/sales-invoice")
		await page.getByRole("button", { name: "Create Invoice", exact: true }).click()
		const editor = page.getByRole("dialog", { name: "Create Invoice", exact: true })
		await expectDialogFits(editor, page)
		await editor.getByLabel(/^(Sold To|Registered Name)$/).fill("Responsive review customer")
		await editor.getByLabel("Notes", { exact: true }).fill("Layout verification only; do not save.")
		await expect(editor.getByLabel("Notes", { exact: true })).toBeInViewport()
		const save = editor.locator('[data-slot="dialog-footer"]').getByRole("button").last()
		await save.scrollIntoViewIfNeeded()
		await expect(save).toBeInViewport({ ratio: CONTROL_VIEWPORT_RATIO })

		await editor.getByRole("button", { name: "Upload or scan invoice" }).click()
		const scan = page.getByRole("dialog", { name: "Scan Invoice", exact: true })
		await expectDialogFits(scan, page)
		await page.route("**/api/ocr/source-document?**", route =>
			route.fulfill({
				json: {
					documentType: "invoices",
					sourceFile: { name: "review.png", contentType: "image/png", size: 68, key: "" },
					fields: Object.fromEntries(
						[
							["customer_name", "Responsive review customer"],
							["invoice_number", "LAYOUT-001"],
							["document_date", "2026-10-22"],
							[
								"customer_address",
								"A long customer address for checking phone and tablet invoice review layouts",
							],
							["total", "1120.00"],
							["vat_amount", "120.00"],
						].map(([key, value]) => [key, { value, confidence: 95, source: "ocr" }])
					),
					tables: [
						{
							headers: ["Description", "Quantity", "Unit price", "Amount"],
							rows: Array.from({ length: 12 }, (_, i) => [
								`Long invoice line description ${i + 1}`,
								"1",
								"100.00",
								"100.00",
							]),
						},
					],
					extractedText: "Synthetic layout fixture",
					overallConfidence: 95,
					warnings: ["Review the recognized information before applying."],
				},
			})
		)
		await scan.getByLabel("Source document file").setInputFiles({
			name: "review.png",
			mimeType: "image/png",
			buffer: Buffer.from(
				"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=",
				"base64"
			),
		})
		const field = scan.getByLabel("Customer Address", { exact: true })
		await field.fill("Reviewed on mobile")
		await expect(field).toBeInViewport()
		await expectDialogFits(scan, page)
		const apply = scan.getByRole("button", { name: "Use extracted data" })
		await apply.scrollIntoViewIfNeeded()
		await expect(apply).toBeInViewport({ ratio: CONTROL_VIEWPORT_RATIO })
		await page.screenshot({ path: testInfo.outputPath("scan-review.png") })
		await scan.getByRole("button", { name: "Cancel", exact: true }).click()
		await expect(editor).toBeVisible()
		await editor.getByRole("button", { name: "Cancel", exact: true }).click()

		await page.goto("/accounting/accounts-payable")
		await page.getByRole("button", { name: "Add Purchase Invoice", exact: true }).click()
		const purchase = page.getByRole("dialog", { name: "Create Purchase Invoice", exact: true })
		await expectDialogFits(purchase, page)
		await purchase.getByRole("button", { name: /Add line item/ }).click()
		await purchase
			.getByLabel("Description for item 2", { exact: true })
			.fill("Tablet purchase line")
		await expect(purchase.getByLabel("Description for item 2", { exact: true })).toBeInViewport()
		const createPurchase = purchase.getByRole("button", {
			name: "Create Purchase Invoice",
			exact: true,
		})
		await createPurchase.scrollIntoViewIfNeeded()
		await expect(createPurchase).toBeInViewport({ ratio: CONTROL_VIEWPORT_RATIO })
		await expectDialogFits(purchase, page)
		await purchase.getByRole("button", { name: "Cancel", exact: true }).click()

		await page.goto("/accounting/receipt-template")
		const preview = page.locator('[data-slot="receipt-document-preview"]').first()
		await preview.scrollIntoViewIfNeeded()
		await expect(preview.locator(".qb-receipt-document")).toBeVisible()
		await expect
			.poll(async () => {
				const paper = await preview.locator(".qb-receipt-document").boundingBox()
				const frame = await preview.boundingBox()
				return !!paper && !!frame && paper.width <= frame.width + 1
			})
			.toBe(true)
		await expectPageFits(page)
		await page.screenshot({ path: testInfo.outputPath("template-preview.png") })
	})
}

const workspacePaths = [
	"/dashboard",
	"/accounting/company-profile",
	"/accounting/chart-of-accounts",
	"/accounting/tax-configuration",
	"/accounting/products-services",
	"/accounting/inventory-listing",
	"/accounting/customers",
	"/accounting/pos-terminals",
	"/shared/suppliers-directory",
	"/accounting/user-management",
	"/accounting/opening-trial-balance",
	"/accounting/payments",
	"/accounting/receipts",
	"/accounting/sales-book-journal",
	"/accounting/cash-receipts-journal",
	"/accounting/purchases-book-journal",
	"/accounting/cash-disbursements-journal",
	"/accounting/general-journal",
	"/accounting/general-ledger",
	"/accounting/trial-balance",
	"/accounting/financial-statements",
	"/accounting/bir-reports",
	"/accounting/bir-forms",
	"/accounting/bir-forms/0605",
	"/accounting/bir-forms/2550q",
	"/accounting/schedules",
	"/accounting/discounts",
	"/accounting/void-transactions",
	"/accounting/refund-transactions",
	"/accounting/sales-return",
	"/accounting/x-reading",
	"/accounting/z-reading",
	"/accounting/task-manager",
	"/accounting/audit-trail",
	"/accounting/backup-disaster-recovery",
	"/accounting/bi-analytics",
	"/account",
	"/settings",
]

for (const width of [390, 768]) {
	test(`${width}px workspace pages contain horizontal scrolling within their tables`, async ({
		page,
	}) => {
		test.setTimeout(360_000)
		await page.setViewportSize({ width, height: 900 })
		await loginWithEmail(page)
		// These checks only read pages. Reuse the signed-in context across three tabs
		// so cold server rendering does not make the viewport sweep a serial bottleneck.
		await Promise.all(
			[0, 1, 2].map(async worker => {
				const tab = worker === 0 ? page : await page.context().newPage()
				await tab.setViewportSize({ width, height: 900 })
				try {
					for (const path of workspacePaths.filter((_, index) => index % 3 === worker)) {
						await test.step(path, async () => {
							await tab.goto(path, { waitUntil: "networkidle" })
							await expect(tab.locator('[data-slot="sidebar-inset"]')).toBeVisible()
							await expect(tab.locator("h1").first()).toBeVisible()
							await expectPageFits(tab)
						})
					}
				} finally {
					if (tab !== page) await tab.close()
				}
			})
		)
	})
}

test("public pages and password reset fit phone, tablet and short screens", async ({ page }) => {
	test.setTimeout(120_000)
	for (const size of [
		{ width: 320, height: 568 },
		{ width: 768, height: 1024 },
	]) {
		await page.setViewportSize(size)
		for (const path of ["/", "/login", "/register"]) {
			await page.goto(path, { waitUntil: "networkidle" })
			await expectPageFits(page)
		}
	}
	await page.goto("/login")
	await page.setViewportSize({ width: 568, height: 320 })
	await page.getByRole("button", { name: "Forgot password?", exact: true }).click()
	const dialog = page.getByRole("dialog", { name: "Forgot Password", exact: true })
	await expectDialogFits(dialog, page)
	await dialog.getByLabel("Email", { exact: true }).fill("reviewer@example.invalid")
	const submit = dialog.getByRole("button", { name: "Send Reset Link", exact: true })
	await submit.scrollIntoViewIfNeeded()
	await expect(submit).toBeInViewport({ ratio: CONTROL_VIEWPORT_RATIO })
	await dialog.getByRole("button", { name: "Cancel", exact: true }).click()
})

for (const width of [320, 768]) {
	test(`${width}px shared and secondary modal actions stay reachable`, async ({ page }) => {
		test.setTimeout(180_000)
		await page.setViewportSize({ width, height: 700 })
		await loginWithEmail(page)
		const cases = [
			{ path: "/accounting/customers", button: "Add Customer" },
			{ path: "/accounting/billing-collections", button: "+ Create Bill" },
			{ path: "/accounting/treasury", button: "Add Bank Account" },
			{ path: "/accounting/reconciliation", button: "New Session" },
			{ path: "/accounting/user-management", button: "Create Account" },
			{ path: "/accounting/chart-of-accounts", button: "Add Account" },
		]
		for (const item of cases) {
			await test.step(item.path, async () => {
				await page.goto(item.path, { waitUntil: "networkidle" })
				await page.getByRole("button", { name: item.button, exact: true }).click()
				const dialog = page.getByRole("dialog").last()
				await expectDialogFits(dialog, page)
				if (
					width >= 640 &&
					["/accounting/treasury", "/accounting/reconciliation"].includes(item.path)
				) {
					expect((await dialog.boundingBox())!.width).toBeLessThanOrEqual(672)
				}
				const action = dialog.locator('button:not([data-slot="dialog-close"])').last()
				await action.scrollIntoViewIfNeeded()
				await expect(action).toBeInViewport({ ratio: CONTROL_VIEWPORT_RATIO })
				await dialog.getByRole("button", { name: "Close", exact: true }).click()
				await expect(dialog).toBeHidden()
			})
		}
	})
}

test("both settings tabs fit phone and tablet screens", async ({ page }) => {
	test.setTimeout(90_000)
	await loginWithEmail(page)
	// Isolate the Settings layout from unavailable governance endpoints in local demos.
	for (const endpoint of [
		"system-config/entries",
		"system-config/reference-tables",
		"integrations/configs",
		"integrations/api-logs",
	]) {
		await page.route(`**/api/v1/${endpoint}*`, route => route.fulfill({ json: [] }))
	}
	await page.goto("/settings", { waitUntil: "networkidle" })
	for (const width of [320, 390, 768]) {
		await page.setViewportSize({ width, height: 900 })
		for (const name of ["System Configuration", "Integration Capabilities"]) {
			await page.getByRole("tab", { name, exact: true }).click()
			await expectPageFits(page)
		}
	}
})

test("phone and tablet sidebar navigation closes the drawer", async ({ page }) => {
	test.setTimeout(90_000)
	await loginWithEmail(page)
	for (const width of [390, 768]) {
		await page.setViewportSize({ width, height: 900 })
		await page.goto("/account", { waitUntil: "networkidle" })
		await page.getByRole("button", { name: "Toggle Sidebar", exact: true }).first().click()
		const drawer = page.getByRole("dialog", { name: "Sidebar" })
		await expectDialogFits(drawer, page)
		await drawer.getByRole("link", { name: "Open Dashboard", exact: true }).click()
		await expect(drawer).toBeHidden()
	}
})
