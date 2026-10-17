import { expect, test, type Locator, type Page } from "@playwright/test"

import { loginToBirWorkspace } from "./fixtures/bir-form-editor"
import samples from "./fixtures/bir-form-samples.json" with { type: "json" }

test.setTimeout(90_000)

const TEN_ROW_HEIGHT = 48 + 10 * 56 + 18

async function expectRecordViewport(viewport: Locator) {
	await expect(viewport).toBeVisible()
	await expect(viewport).toHaveCSS("height", `${TEN_ROW_HEIGHT}px`)
	await expect(viewport).toHaveCSS("overflow-y", "auto")
	await expect(viewport.locator("[data-record-table-viewport]")).toHaveCount(0)
	await expect(viewport.locator('[aria-label="Table pagination"]')).toHaveCount(0)
}

async function mockCatalog(page: Page, count: () => number) {
	await page.route("**/api/v1/products-services", route =>
		route.fulfill({
			json: {
				records: Array.from({ length: count() }, (_, index) => ({
					id: String(700000 + index),
					referenceNo: `LAYOUT-${String(index + 1).padStart(3, "0")}`,
					sku: `LAYOUT-${String(index + 1).padStart(3, "0")}`,
					name: `Layout product ${index + 1}`,
					type: "Product",
					unit: "piece",
					unitPrice: "100.00",
					cost: "0.00",
					status: "Active",
					description: "Read-only layout fixture",
					salesAccount: "4000 - Sales",
				})),
				accounts: ["4000 - Sales"],
				issuingScope: "goods_and_services",
				allowedItemTypes: ["Product", "Service"],
			},
		})
	)
}

async function mockBirRecords(page: Page, count: number) {
	await page.route("**/api/v1/bir-forms?**", route => {
		const formType = new URL(route.request().url()).searchParams.get("formType") ?? "1601-C"
		return route.fulfill({
			json: Array.from({ length: count }, (_, index) => ({
				id: 710000 + index,
				formType,
				formNumber: `TABLE-${formType}-${String(index + 1).padStart(3, "0")}`,
				formVersion: "current",
				filingYear: 2027,
				status: "draft",
				reportRunId: null,
				formData: samples["1601-c"],
				templatePath: "",
				createdAt: "2027-01-01T00:00:00.000Z",
				updatedAt: "2027-01-01T00:00:00.000Z",
			})),
		})
	})
}

test("catalog reserves ten rows and keeps pagination outside the scroll area", async ({
	page,
}, testInfo) => {
	let recordCount = 24
	await mockCatalog(page, () => recordCount)
	await loginToBirWorkspace(page)
	await page.goto("/accounting/products-services", { waitUntil: "domcontentloaded" })
	const main = page.locator('[data-slot="sidebar-inset"]')
	const viewport = main.locator("[data-record-table-viewport]")
	const rows = viewport.locator("tbody > tr")
	await expect(rows).toHaveCount(10)
	await expectRecordViewport(viewport)
	const rowFit = await viewport.evaluate(element => {
		const bodyRows = element.querySelectorAll(":scope > table > tbody > tr")
		const tenth = bodyRows[9]!.getBoundingClientRect()
		return tenth.bottom - element.getBoundingClientRect().top <= element.clientHeight
	})
	expect(rowFit).toBe(true)
	await page.screenshot({ path: testInfo.outputPath("catalog-ten-records.png"), fullPage: true })
	const pagination = main.locator('[aria-label="Table pagination"]')
	await expect(pagination).toBeVisible()
	await expect(pagination.getByLabel("Rows per page")).toHaveValue("10")
	await pagination.getByRole("button", { name: "Next", exact: true }).click()
	await expect(rows.first()).toContainText("Layout product 11")
	await expectRecordViewport(viewport)

	recordCount = 2
	await page.reload({ waitUntil: "domcontentloaded" })
	await expect(rows).toHaveCount(2)
	await expectRecordViewport(viewport)
	const contentHeight = await viewport.locator("table").evaluate(element => element.clientHeight)
	expect(contentHeight).toBeLessThan(TEN_ROW_HEIGHT / 2)
})

test("BIR records scroll locally with sticky headers and expand fully for printing", async ({
	page,
}) => {
	await mockBirRecords(page, 24)
	await loginToBirWorkspace(page)
	await page.goto("/accounting/bir-forms/1601-c", { waitUntil: "domcontentloaded" })
	const viewport = page
		.locator('[data-slot="sidebar-inset"] [data-record-table-viewport]')
		.filter({ hasText: "TABLE-1601-C-001" })
	await expect(viewport.locator("tbody > tr")).toHaveCount(24)
	await expectRecordViewport(viewport)
	await viewport.evaluate(element => {
		element.scrollTop = element.scrollHeight
	})
	await expect.poll(() => viewport.evaluate(element => element.scrollTop)).toBeGreaterThan(0)
	const header = viewport.locator("thead")
	await expect(header).toHaveCSS("position", "sticky")
	const headerOffset = await header.evaluate(element => {
		const scrollArea = element.closest("[data-record-table-viewport]")!
		return element.getBoundingClientRect().top - scrollArea.getBoundingClientRect().top
	})
	expect(Math.abs(headerOffset)).toBeLessThanOrEqual(2)
	await expect(viewport.getByText("TABLE-1601-C-024", { exact: true })).toBeVisible()

	await page.emulateMedia({ media: "print" })
	await expect(viewport).toHaveCSS("max-height", "none")
	await expect(viewport).toHaveCSS("overflow-y", "visible")
	await expect(header).toHaveCSS("position", "static")
	expect((await viewport.boundingBox())!.height).toBeGreaterThan(TEN_ROW_HEIGHT)
})

for (const theme of ["light", "dark"] as const) {
	test(`${theme} mobile tables contain wide content and keep headers readable`, async ({
		page,
	}, testInfo) => {
		await page.addInitScript(value => localStorage.setItem("theme", value), theme)
		await page.emulateMedia({ colorScheme: theme })
		await page.setViewportSize({ width: 390, height: 844 })
		await mockCatalog(page, () => 2)
		await mockBirRecords(page, 2)
		await loginToBirWorkspace(page)
		for (const path of [
			"/accounting/products-services",
			"/accounting/bir-forms",
			"/accounting/bir-forms/1601-c",
		]) {
			await page.goto(path, { waitUntil: "domcontentloaded" })
			await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${theme}\\b`))
			const viewport = page
				.locator('[data-slot="sidebar-inset"] [data-record-table-viewport]:visible')
				.first()
			await expectRecordViewport(viewport)
			expect(
				await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
			).toBe(true)
			const headerColors = await viewport
				.locator("th:visible")
				.first()
				.evaluate(element => {
					const canvas = document.createElement("canvas")
					canvas.width = canvas.height = 1
					const context = canvas.getContext("2d")!
					const pixels = (value: string) => {
						context.clearRect(0, 0, 1, 1)
						context.fillStyle = value
						context.fillRect(0, 0, 1, 1)
						return Array.from(context.getImageData(0, 0, 1, 1).data)
					}
					const styles = getComputedStyle(element)
					return { background: pixels(styles.backgroundColor), text: pixels(styles.color) }
				})
			expect(headerColors.background[3]).toBe(255)
			const brightness = (values: number[]) =>
				values.slice(0, 3).reduce((sum, value) => sum + value, 0) / 3
			if (theme === "dark") {
				expect(brightness(headerColors.background)).toBeLessThan(100)
				expect(brightness(headerColors.text)).toBeGreaterThan(170)
			} else {
				expect(brightness(headerColors.background)).toBeGreaterThan(215)
				expect(brightness(headerColors.text)).toBeLessThan(135)
			}
			if (theme === "dark" && path.endsWith("/1601-c")) {
				await page.screenshot({ path: testInfo.outputPath("bir-dark-mobile.png"), fullPage: true })
			}
		}
	})
}

test("shared tables reserve ten rows while document detail tables retain natural height", async ({
	page,
}) => {
	const run = {
		id: 720001,
		runNo: "TABLE-TB-001",
		companyId: "read-only-layout-test",
		periodId: null,
		fiscalYear: "2026",
		periodLabel: "Layout period",
		periodStart: "2026-01-01",
		periodEnd: "2026-01-31",
		status: "reviewed",
		mode: "draft",
		totalDebit: "100.00",
		totalCredit: "100.00",
		variance: "0.00",
		isBalanced: true,
		sourceEntryCount: 1,
		sourceLineCount: 2,
		generatedById: null,
		generatedAt: "2026-10-17T00:00:00.000Z",
		reviewedById: null,
		reviewedAt: null,
		exportedById: null,
		exportedAt: null,
		exportFormat: null,
		finalizedById: null,
		finalizedAt: null,
		outputPath: null,
		notes: null,
	}
	await page.route("**/api/v1/general-ledger/periods**", route => route.fulfill({ json: [] }))
	await page.route("**/api/v1/trial-balance/runs**", route =>
		route.fulfill({
			json: new URL(route.request().url()).pathname.endsWith("/720001")
				? {
						...run,
						annotations: [],
						lines: [
							{
								id: 720002,
								lineNo: 1,
								accountId: null,
								accountCode: "1000",
								accountName: "Cash",
								classification: "asset",
								normalBalance: "debit",
								beginningBalance: "0.00",
								beginningBalanceSide: "zero",
								periodDebit: "100.00",
								periodCredit: "0.00",
								endingDebit: "100.00",
								endingCredit: "0.00",
								variance: "0.00",
								ledgerDrillDown: { accountId: null, periodId: null },
							},
							{
								id: 720003,
								lineNo: 2,
								accountId: null,
								accountCode: "3000",
								accountName: "Equity",
								classification: "equity",
								normalBalance: "credit",
								beginningBalance: "0.00",
								beginningBalanceSide: "zero",
								periodDebit: "0.00",
								periodCredit: "100.00",
								endingDebit: "0.00",
								endingCredit: "100.00",
								variance: "0.00",
								ledgerDrillDown: { accountId: null, periodId: null },
							},
						],
					}
				: [run],
		})
	)
	await loginToBirWorkspace(page)
	await page.goto("/accounting/trial-balance", { waitUntil: "domcontentloaded" })
	const viewport = page.locator('[data-slot="sidebar-inset"] [data-record-table-viewport]')
	await expect(viewport.getByText("TABLE-TB-001", { exact: true })).toBeVisible()
	await expectRecordViewport(viewport)
	await page.getByRole("button", { name: "View TABLE-TB-001", exact: true }).click()
	const dialog = page.getByRole("dialog")
	const detail = dialog.getByRole("table")
	await expect(detail.getByText("Cash", { exact: true })).toBeVisible()
	await expect(dialog.locator("[data-record-table-viewport]")).toHaveCount(0)
	expect((await detail.boundingBox())!.height).toBeLessThan(TEN_ROW_HEIGHT / 2)
})

test("sales invoice line-item editors keep natural sizing inside the form", async ({ page }) => {
	await loginToBirWorkspace(page)
	await page.goto("/accounting/sales-invoice?create=1", { waitUntil: "domcontentloaded" })
	const dialog = page.getByRole("dialog", { name: "Create Invoice", exact: true })
	const editor = dialog.getByTestId("sales-invoice-editor-table")
	await expect(editor).toBeVisible()
	await expect(editor.locator("table")).toBeVisible()
	await expect(editor.locator("[data-record-table-viewport]")).toHaveCount(0)
	expect((await editor.boundingBox())!.height).toBeLessThan(TEN_ROW_HEIGHT)
})
