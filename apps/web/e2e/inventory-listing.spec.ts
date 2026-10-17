import { readFile } from "node:fs/promises"
import { expect, test, type Page } from "@playwright/test"
import * as XLSX from "xlsx"

import { isRouteAllowedByUser } from "@repo/contracts"

import {
	filterInventoryItems,
	inventoryReportCsv,
	inventoryReportSheets,
	type InventoryListingReport,
} from "../features/products-services/lib/inventory-listing"
import { loginToBirWorkspace } from "./fixtures/bir-form-editor"

test.setTimeout(60_000)

function reportFixture(): InventoryListingReport {
	return {
		company: { name: "Inventory Test Company", tin: "000-000-000" },
		asOf: "2026-10-17",
		generatedAt: "2026-10-17T02:30:00.000Z",
		currency: "PHP",
		valuationMethod: "Dated physical count quantity multiplied by its saved unit cost.",
		quantityBasis: "Latest saved company-wide inventory count on or before the report date.",
		notes: ["Services are excluded.", "Only posted ledger entries are included."],
		summary: {
			productCount: 2,
			inventoryValue: 1250,
			knownInventoryValue: 1250,
			countedProductCount: 2,
			staleCount: 0,
			ledgerBalance: 1200,
			variance: 50,
			unmappedProductCount: 0,
			incompleteValuationCount: 0,
		},
		items: [
			{
				id: "101",
				sku: "PAPER-001",
				barcode: "0001234567890",
				name: "Office paper",
				description: "Paper, A4",
				unit: "ream",
				catalogUnit: "ream",
				itemType: "product",
				status: "Active",
				quantity: 10,
				unitCost: 125,
				catalogUnitCost: 150,
				inventoryValue: 1250,
				countedOn: "2026-10-17",
				location: "Main warehouse",
				notes: "Count reference INV-001",
				inventoryAccountCode: "1200",
				inventoryAccountName: "Merchandise inventory",
				currentInventoryAccountId: 12,
				currentInventoryAccountCode: "1200",
				currentInventoryAccountName: "Merchandise inventory",
				cogsAccountCode: "5100",
				issues: [],
			},
			{
				id: "102",
				sku: "PEN-001",
				barcode: "0001234567891",
				name: "Blue pens",
				description: "Blue ink pens",
				unit: "box",
				catalogUnit: "box",
				itemType: "product",
				status: "Active",
				quantity: 0,
				unitCost: 50,
				catalogUnitCost: 75,
				inventoryValue: 0,
				countedOn: "2026-10-17",
				location: "Main warehouse",
				notes: "Out of stock",
				inventoryAccountCode: "1200",
				inventoryAccountName: "Merchandise inventory",
				currentInventoryAccountId: 12,
				currentInventoryAccountCode: "1200",
				currentInventoryAccountName: "Merchandise inventory",
				cogsAccountCode: "5100",
				issues: [],
			},
		],
		reconciliation: [
			{
				accountId: "12",
				accountCode: "1200",
				accountName: "Merchandise inventory",
				inventoryValue: 1250,
				openingBalance: 1000,
				periodDebits: 300,
				periodCredits: 100,
				ledgerBalance: 1200,
				variance: 50,
				status: "variance",
				issues: ["Review the PHP 50.00 difference."],
			},
		],
	}
}

test("inventory downloads preserve recorded cost, real zero quantities, and missing values", () => {
	const report = reportFixture()
	report.items[1]!.quantity = null
	report.items[1]!.unitCost = null
	report.items[1]!.inventoryValue = null
	report.summary.inventoryValue = null
	report.summary.variance = null
	const sheets = inventoryReportSheets(report)
	const listing = sheets[0]!
	expect(listing.rows[listing.headerRow + 1]![9]).toBe(125)
	expect(listing.rows[listing.headerRow + 1]![10]).toBe(1250)
	expect(listing.rows[listing.headerRow + 2]![8]).toBeNull()
	expect(listing.rows.at(-1)![10]).toBeNull()
	expect(sheets[1]!.rows.at(-1)![7]).toBeNull()
	expect(sheets[2]!.rows).toContainEqual(["Known counted inventory value", 1250])
	expect(inventoryReportSheets(reportFixture())[0]!.rows[9]![8]).toBe(0)
})

test("CSV keeps detailed notes, reconciliation, leading-zero barcodes and neutralizes spreadsheet formulas", () => {
	const report = reportFixture()
	report.items[0]!.name = '=HYPERLINK("https://example.invalid")'
	report.items[0]!.description = 'Paper, A4\n"Premium"'
	report.items[1]!.notes = "\t@SUM(A1:A2)"
	const csv = inventoryReportCsv(report)
	expect(csv.startsWith("\uFEFF")).toBe(true)
	expect(csv).toContain('"\'=HYPERLINK(""https://example.invalid"")"')
	expect(csv).toContain('"Paper, A4\n""Premium"""')
	expect(csv).toContain('"\'\t@SUM(A1:A2)"')
	expect(csv).toContain('"0001234567890"')
	expect(csv).toContain("Inventory Account Reconciliation")
	expect(csv).toContain('"1200","Merchandise inventory","1250","1000","300","100","1200","50"')
})

test("inventory search finds SKU, descriptions, barcode and accounting mapping without mutating export scope", () => {
	const report = reportFixture()
	expect(filterInventoryItems(report.items, "  paper-001 ")).toHaveLength(1)
	expect(filterInventoryItems(report.items, "A4")).toHaveLength(1)
	expect(filterInventoryItems(report.items, "0001234567891")[0]!.name).toBe("Blue pens")
	expect(filterInventoryItems(report.items, "Merchandise inventory")).toHaveLength(2)
	expect(filterInventoryItems(report.items, "missing")).toHaveLength(0)
	expect(report.items).toHaveLength(2)
})

async function openReport(page: Page, report = reportFixture()) {
	await page.route("**/api/v1/products-services", route => {
		if (route.request().method() !== "GET") return route.fallback()
		return route.fulfill({
			json: {
				records: [],
				accounts: ["1200 - Merchandise inventory"],
				issuingScope: "goods_and_services",
				allowedItemTypes: ["Product", "Service"],
			},
		})
	})
	await page.route("**/api/v1/products-services/inventory-listing?**", route => {
		const asOf = new URL(route.request().url()).searchParams.get("asOf") ?? report.asOf
		return route.fulfill({ json: { ...report, asOf } })
	})
	await loginToBirWorkspace(page)
	await page.goto("/accounting/inventory-listing", { waitUntil: "domcontentloaded" })
	await expect(page.getByRole("heading", { name: "Inventory Listing", exact: true })).toBeVisible()
	await expect(page.getByRole("button", { name: "Download Excel", exact: true })).toBeEnabled()
}

test("separating inventory preserves catalog permissions without granting unrelated users access", () => {
	expect(
		isRouteAllowedByUser("/accounting/inventory-listing", ["/accounting/products-services"])
	).toBe(true)
	expect(
		isRouteAllowedByUser("/accounting/inventory-listing", ["/accounting/inventory-listing"])
	).toBe(true)
	expect(isRouteAllowedByUser("/accounting/inventory-listing", ["/dashboard"])).toBe(false)
})

test("catalog and inventory have separate pages while using the same product source", async ({
	page,
}) => {
	let inventoryRequests = 0
	await page.route("**/api/v1/products-services", route =>
		route.fulfill({
			json: {
				records: [],
				accounts: [],
				issuingScope: "goods_and_services",
				allowedItemTypes: ["Product", "Service"],
			},
		})
	)
	await page.route("**/api/v1/products-services/inventory-listing?**", route => {
		inventoryRequests += 1
		return route.fulfill({ json: reportFixture() })
	})
	await loginToBirWorkspace(page)
	await page.goto("/accounting/products-services", { waitUntil: "domcontentloaded" })
	await expect(
		page.getByRole("heading", { name: "Products and Services", exact: true })
	).toBeVisible()
	await expect(page.getByRole("button", { name: "Add Item", exact: true })).toBeVisible()
	await expect(page.getByRole("region", { name: "Inventory Listing", exact: true })).toHaveCount(0)
	expect(inventoryRequests).toBe(0)
	await page
		.getByRole("navigation", { name: "Catalog and inventory" })
		.getByRole("link", { name: "Inventory Listing", exact: true })
		.click()
	await expect(page).toHaveURL(/\/accounting\/inventory-listing$/)
	await expect(page.getByRole("table", { name: "Inventory listing detail" })).toContainText(
		"Office paper"
	)
	await expect(page.getByRole("button", { name: "Download Excel", exact: true })).toBeEnabled()
	await page.reload({ waitUntil: "domcontentloaded" })
	await expect(page.getByRole("table", { name: "Inventory listing detail" })).toContainText(
		"Office paper"
	)
	await expect(page.getByRole("button", { name: "Add Item", exact: true })).toHaveCount(0)
})

test("inventory page exposes quantities, saved valuation, account reconciliation and complete workbook download", async ({
	page,
}, testInfo) => {
	await openReport(page)
	const listing = page.getByRole("table", { name: "Inventory listing detail" })
	await expect(listing.getByRole("row").filter({ hasText: "Office paper" })).toContainText(
		"₱1,250.00"
	)
	await expect(listing.getByRole("row").filter({ hasText: "Blue pens" })).toContainText("₱0.00")
	await page.screenshot({ path: testInfo.outputPath("inventory-listing.png"), fullPage: true })
	await page.getByRole("tab", { name: "Account reconciliation" }).click()
	const reconciliation = page.getByRole("table", { name: "Inventory account reconciliation" })
	await expect(reconciliation).toContainText("₱1,200.00")
	await expect(reconciliation).toContainText("₱50.00")
	await page.getByRole("tab", { name: /Inventory detail/ }).click()
	await page.getByRole("textbox", { name: "Search inventory listing" }).fill("PAPER-001")
	await expect(listing.getByText("Blue pens", { exact: true })).toHaveCount(0)
	const downloadPromise = page.waitForEvent("download")
	await page.getByRole("button", { name: "Download Excel", exact: true }).click()
	const download = await downloadPromise
	expect(download.suggestedFilename()).toMatch(/^inventory-listing-\d{4}-\d{2}-\d{2}\.xlsx$/)
	const downloadPath = await download.path()
	expect(downloadPath).toBeTruthy()
	const workbook = XLSX.read(await readFile(downloadPath!), { type: "buffer", cellNF: true })
	expect(workbook.SheetNames).toEqual([
		"Inventory Listing",
		"Account Reconciliation",
		"Report Notes",
	])
	const values = XLSX.utils.sheet_to_json(workbook.Sheets["Inventory Listing"]!, {
		header: 1,
	}) as unknown[][]
	expect(values.flat()).toContain("Blue pens")
	expect(values.flat()).toContain("0001234567890")
	expect(workbook.Sheets["Inventory Listing"]!.J9.v).toBe(125)
	expect(
		XLSX.utils.format_cell({ t: "n", v: 0.0001, z: workbook.Sheets["Inventory Listing"]!.I9.z })
	).toBe("0.0001")
	expect(
		XLSX.utils.format_cell({ t: "n", v: 125, z: workbook.Sheets["Inventory Listing"]!.J9.z })
	).toBe("125.00")
})

test("saving a dated count refreshes the report and sends the count cost instead of catalog price", async ({
	page,
}) => {
	const report = reportFixture()
	report.items[0]!.quantity = null
	report.items[0]!.unitCost = null
	report.items[0]!.inventoryValue = null
	report.items[0]!.countedOn = null
	report.summary.countedProductCount = 1
	report.summary.incompleteValuationCount = 1
	report.summary.inventoryValue = null
	report.summary.variance = null
	let savedBody: Record<string, unknown> | undefined
	await page.route("**/api/v1/products-services/inventory-counts", async route => {
		savedBody = route.request().postDataJSON() as Record<string, unknown>
		Object.assign(report.items[0]!, {
			quantity: 12,
			unitCost: 135,
			inventoryValue: 1620,
			countedOn: savedBody.countedOn,
		})
		Object.assign(report.summary, {
			countedProductCount: 2,
			incompleteValuationCount: 0,
			inventoryValue: 1620,
			knownInventoryValue: 1620,
			variance: 420,
		})
		return route.fulfill({ json: { ok: true } })
	})
	await openReport(page, report)
	await page.getByRole("button", { name: "Record count for Office paper" }).click()
	const dialog = page.getByRole("dialog", { name: "Record inventory count" })
	await expect(dialog.getByLabel("Unit cost (PHP)")).toHaveValue("150")
	await dialog.getByLabel("Quantity on hand (ream)").fill("12")
	await dialog.getByLabel("Unit cost (PHP)").fill("135")
	await dialog.getByLabel("Count notes (optional)").fill("Recount confirmed")
	await dialog.getByRole("button", { name: "Save inventory count" }).click()
	await expect(dialog).toHaveCount(0)
	await expect(
		page
			.getByRole("table", { name: "Inventory listing detail" })
			.getByRole("row")
			.filter({ hasText: "Office paper" })
	).toContainText("₱1,620.00")
	expect(savedBody).toMatchObject({
		productServiceId: 101,
		expectedUnit: "ream",
		expectedInventoryAccountId: 12,
		quantity: "12",
		unitCost: "135",
		notes: "Recount confirmed",
	})
	await page.reload()
	await expect(
		page
			.getByRole("table", { name: "Inventory listing detail" })
			.getByRole("row")
			.filter({ hasText: "Office paper" })
	).toContainText("₱1,620.00")
})

test("report date applies to downloads and empty search remains recoverable", async ({ page }) => {
	await openReport(page)
	await page.getByLabel("Inventory as of", { exact: true }).fill("2026-09-30")
	await page.getByRole("button", { name: "Apply date", exact: true }).click()
	await expect(page.getByRole("button", { name: "Download CSV", exact: true })).toBeEnabled()
	await page.getByRole("textbox", { name: "Search inventory listing" }).fill("no matching product")
	await expect(page.getByText("No inventory products match your search.")).toBeVisible()
	const downloadPromise = page.waitForEvent("download")
	await page.getByRole("button", { name: "Download CSV", exact: true }).click()
	const download = await downloadPromise
	expect(download.suggestedFilename()).toBe("inventory-listing-2026-09-30.csv")
	const csv = await readFile((await download.path())!, "utf8")
	expect(csv).toContain("Office paper")
	expect(csv).toContain("Blue pens")
	await page.getByRole("textbox", { name: "Search inventory listing" }).clear()
	await expect(
		page
			.getByRole("table", { name: "Inventory listing detail" })
			.getByText("Office paper", { exact: true })
	).toBeVisible()
})

test("unit changes require a fresh count and historical service counts are read-only", async ({
	page,
}, testInfo) => {
	const report = reportFixture()
	report.items[0]!.catalogUnit = "box"
	report.items[1]!.itemType = "service"
	await openReport(page, report)
	const serviceRow = page
		.getByRole("table", { name: "Inventory listing detail" })
		.getByRole("row")
		.filter({ hasText: "Blue pens" })
	await expect(serviceRow.getByRole("button")).toBeDisabled()
	await expect(serviceRow).toContainText("Only Products can record counts.")
	await page.getByRole("button", { name: /(?:Record|Update) count for Office paper/ }).click()
	const dialog = page.getByRole("dialog", { name: "Record inventory count" })
	await expect(dialog.getByLabel("Quantity on hand (box)")).toHaveValue("")
	await expect(dialog.getByLabel("Unit cost (PHP)")).toHaveValue("150")
	await expect(dialog).toContainText("catalog unit changed")
	await expect(dialog.getByText("Current count unit", { exact: true })).toBeVisible()
	await expect(dialog.getByText("Inventory account for this count", { exact: true })).toBeVisible()
	await expect(dialog.getByText("1200 - Merchandise inventory", { exact: true })).toBeVisible()
	await page.screenshot({ path: testInfo.outputPath("inventory-count-dialog.png"), fullPage: true })
})

test("a rejected count keeps the form and entered values available for correction", async ({
	page,
}) => {
	await page.route("**/api/v1/products-services/inventory-counts", route =>
		route.fulfill({ status: 500, json: { message: "Inventory storage unavailable" } })
	)
	await openReport(page)
	await page.getByRole("button", { name: /(?:Record|Update) count for Office paper/ }).click()
	const dialog = page.getByRole("dialog", { name: "Record inventory count" })
	await dialog.getByLabel("Quantity on hand (ream)").fill("13")
	await dialog.getByRole("button", { name: "Save inventory count" }).click()
	await expect(dialog.getByRole("alert")).toHaveText("Inventory storage unavailable")
	await expect(dialog.getByLabel("Quantity on hand (ream)")).toHaveValue("13")
	await expect(dialog.getByRole("button", { name: "Save inventory count" })).toBeEnabled()
})

test("a failed refresh disables export and retry recovers the saved report", async ({ page }) => {
	await openReport(page)
	let fail = true
	await page.route("**/api/v1/products-services/inventory-listing?**", route =>
		route.fulfill(
			fail
				? { status: 500, json: { message: "Inventory report unavailable" } }
				: { json: reportFixture() }
		)
	)
	await page.getByRole("button", { name: "Refresh inventory listing" }).click()
	await expect(
		page.getByRole("alert").filter({ hasText: "Inventory report unavailable" })
	).toBeVisible()
	await expect(page.getByRole("button", { name: "Download Excel", exact: true })).toBeDisabled()
	fail = false
	await page.getByRole("button", { name: "Retry inventory listing" }).click()
	await expect(page.getByRole("button", { name: "Download Excel", exact: true })).toBeEnabled()
	await expect(
		page
			.getByRole("table", { name: "Inventory listing detail" })
			.getByText("Office paper", { exact: true })
	).toBeVisible()
})

test("empty and unavailable comparisons never claim the inventory is reconciled", async ({
	page,
}) => {
	const report = reportFixture()
	report.items = []
	report.reconciliation = []
	Object.assign(report.summary, {
		productCount: 0,
		countedProductCount: 0,
		inventoryValue: 0,
		knownInventoryValue: 0,
		ledgerBalance: 0,
		variance: 0,
	})
	await openReport(page, report)
	const inventory = page.getByRole("region", { name: "Inventory Listing", exact: true })
	await expect(inventory.getByText("No inventory products", { exact: true })).toBeVisible()
	await expect(inventory.getByText("Reconciled", { exact: true })).toHaveCount(0)
	Object.assign(report, reportFixture())
	report.summary.variance = null
	report.reconciliation = []
	await page.getByRole("button", { name: "Refresh inventory listing" }).click()
	await expect(inventory.getByText("Review required", { exact: true })).toBeVisible()
	await expect(inventory.getByText("Reconciled", { exact: true })).toHaveCount(0)
})

test("a concurrent catalog change rejects the displayed snapshot without discarding count entries", async ({
	page,
}) => {
	let submitted: Record<string, unknown> | undefined
	await page.route("**/api/v1/products-services/inventory-counts", route => {
		submitted = route.request().postDataJSON() as Record<string, unknown>
		return route.fulfill({
			status: 409,
			json: {
				message:
					"Catalog unit or inventory account changed. Refresh the listing and reopen the count.",
			},
		})
	})
	await openReport(page)
	await page.getByRole("button", { name: /(?:Record|Update) count for Office paper/ }).click()
	const dialog = page.getByRole("dialog", { name: "Record inventory count" })
	await dialog.getByLabel("Quantity on hand (ream)").fill("0.0001")
	await dialog.getByRole("button", { name: "Save inventory count" }).click()
	await expect(dialog.getByRole("alert")).toContainText("Refresh the listing")
	await expect(dialog.getByLabel("Quantity on hand (ream)")).toHaveValue("0.0001")
	expect(submitted).toMatchObject({
		expectedUnit: "ream",
		expectedInventoryAccountId: 12,
		quantity: "0.0001",
	})
})
