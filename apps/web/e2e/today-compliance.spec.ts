import { expect, test, type Page } from "@playwright/test"

type IssuingScope = "goods_only" | "services_only" | "goods_and_services"
type ItemType = "Product" | "Service" | "Fee"

const TAX_CODES = ["VAT12 - VAT 12%", "EXEMPT - VAT Exempt"]
const ACCOUNTS = [
	"1300 - Inventory",
	"4010 - Sales Revenue",
	"4020 - Service Revenue",
	"5000 - Cost of Sales",
]

async function loginAsSuperAdministrator(page: Page) {
	await page.goto("/login")
	await page.getByRole("button", { name: /Super Administrator/ }).click()
	await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
}

async function mockProductsServices(
	page: Page,
	scope: IssuingScope,
	allowedItemTypes: ItemType[],
	options: { capturePost?: (body: Record<string, unknown>) => void } = {}
) {
	await page.route("**/api/v1/products-services", async route => {
		if (route.request().method() === "POST") {
			options.capturePost?.(route.request().postDataJSON() as Record<string, unknown>)
			return route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({ ok: true }),
			})
		}

		if (route.request().method() !== "GET") return route.fallback()

		return route.fulfill({
			status: 200,
			contentType: "application/json",
			body: JSON.stringify({
				records: [
					{
						id: "seed-product",
						referenceNo: "PS-2026-0001",
						status: "Active",
						sku: "SKU-COMPLIANCE-PRODUCT",
						barcode: "480000000501",
						name: "Compliance Product",
						description: "Mapped stock product",
						type: "Product",
						unit: "each",
						unitPrice: "100.00",
						cost: "55.00",
						discountable: "Yes",
						taxCode: "VAT12 - VAT 12%",
						salesAccount: "4010 - Sales Revenue",
						inventoryAccount: "1300 - Inventory",
						cogsAccount: "5000 - Cost of Sales",
						notes: "",
					},
					{
						id: "seed-service",
						referenceNo: "PS-2026-0002",
						status: "Active",
						sku: "SKU-COMPLIANCE-SERVICE",
						barcode: "SVC-COMPLIANCE",
						name: "Compliance Service",
						description: "Mapped service without inventory",
						type: "Service",
						unit: "hour",
						unitPrice: "500.00",
						cost: "0.00",
						discountable: "Yes",
						taxCode: "VAT12 - VAT 12%",
						salesAccount: "4020 - Service Revenue",
						inventoryAccount: "",
						cogsAccount: "",
						notes: "",
					},
				],
				taxCodes: TAX_CODES,
				accounts: ACCOUNTS,
				issuingScope: scope,
				allowedItemTypes,
			}),
		})
	})
}

async function openAddItemDialog(page: Page) {
	await page.getByRole("button", { name: "Add Item" }).click()
	await expect(page.getByRole("dialog", { name: "Add Item" })).toBeVisible()
}

async function fillBaseItemDraft(page: Page, name: string) {
	const suffix = Date.now().toString().slice(-6)
	await page.getByLabel("SKU").fill(`SKU-${suffix}`)
	await page.getByLabel("Barcode").fill(`BAR-${suffix}`)
	await page.getByLabel("Product / Service Name").fill(name)
	await page.getByLabel("Description").fill(`${name} description`)
	await page.getByRole("textbox", { name: "Unit" }).fill("each")
	await page.getByLabel("Unit Price").fill("100.00")
	await page.getByLabel("Cost").fill("0.00")
}

async function selectFirstOption(page: Page, label: string, text: string) {
	const select = page.getByLabel(label)
	await expect(select.locator("option", { hasText: text })).toHaveCount(1)
	await select.selectOption({ label: text })
}

test.describe("today compliance coverage: tickets 05 through 08", () => {
	test.beforeEach(async ({ page }) => {
		await loginAsSuperAdministrator(page)
	})

	for (const scenario of [
		{
			scope: "goods_only" as const,
			allowed: ["Product"] as ItemType[],
			disallowed: ["Service", "Fee"] as ItemType[],
		},
		{
			scope: "services_only" as const,
			allowed: ["Service", "Fee"] as ItemType[],
			disallowed: ["Product"] as ItemType[],
		},
		{
			scope: "goods_and_services" as const,
			allowed: ["Product", "Service", "Fee"] as ItemType[],
			disallowed: [] as ItemType[],
		},
	]) {
		test(`Products/Services item type menu follows ${scenario.scope}`, async ({ page }) => {
			await mockProductsServices(page, scenario.scope, scenario.allowed)
			await page.goto("/accounting/products-services")
			await expect(page.getByRole("heading", { name: "Products and Services" })).toBeVisible()
			await expect(page.getByText("Issuing scope compatible")).toBeVisible()

			await openAddItemDialog(page)
			const typeLabels = await page.getByLabel("Type").evaluate((element: HTMLSelectElement) =>
				Array.from(element.options)
					.map(option => option.textContent?.trim() ?? "")
					.filter(Boolean)
			)

			for (const itemType of scenario.allowed) expect(typeLabels).toContain(itemType)
			for (const itemType of scenario.disallowed) expect(typeLabels).not.toContain(itemType)
		})
	}

	test("Products/Services requires inventory and COGS only for active Products", async ({
		page,
	}) => {
		let servicePostBody: Record<string, unknown> | null = null
		await mockProductsServices(page, "goods_and_services", ["Product", "Service", "Fee"], {
			capturePost: body => {
				servicePostBody = body
			},
		})
		await page.goto("/accounting/products-services")
		await openAddItemDialog(page)

		await fillBaseItemDraft(page, "Compliance Product Missing Mappings")
		await page.getByLabel("Type").selectOption("Product")
		await selectFirstOption(page, "Tax Code", "VAT12 - VAT 12%")
		await selectFirstOption(page, "Sales Account", "4010 - Sales Revenue")
		await page.getByLabel("Status").selectOption("Active")
		await page.getByRole("button", { name: "Save Item" }).click()

		const productError = page
			.getByRole("dialog")
			.getByText("Inventory account is required before a Product can be active.")
		await expect(productError).toBeVisible()

		await page.getByLabel("Type").selectOption("Service")
		await page.getByLabel("Product / Service Name").fill("Compliance Service Without Stock Maps")
		await page.getByLabel("Barcode").fill(`SVC-${Date.now().toString().slice(-6)}`)
		await page.getByLabel("Sales Account").selectOption({ label: "4020 - Service Revenue" })
		await page.getByRole("button", { name: "Save Item" }).click()

		await expect(page.getByRole("dialog")).toHaveCount(0)
		expect(servicePostBody).toMatchObject({
			type: "Service",
			status: "Active",
			inventoryAccount: "",
			cogsAccount: "",
		})
	})

	test("Sales sidebar exposes standalone Sales Invoice and removes legacy SI/OR entry", async ({
		page,
	}) => {
		await page.goto("/accounting/sales-invoice")
		await expect(page.getByRole("heading", { name: "Sales Invoice" })).toBeVisible()

		const sidebar = page.locator('[data-slot="sidebar"]').first()
		await expect(sidebar.getByText("Sales Invoice", { exact: true }).first()).toBeVisible()
		await expect(sidebar.getByText("Legacy SI/OR")).toHaveCount(0)
		await expect(sidebar.getByText("Sales Invoice / OR")).toHaveCount(0)

		const salesInvoiceLink = sidebar.getByRole("link", { name: /Sales Invoice/ }).first()
		await expect(salesInvoiceLink).toHaveAttribute("href", "/accounting/sales-invoice")
	})

	test("Sales Invoice draft workspace uses invoice-first posting-numbering wording", async ({
		page,
	}) => {
		await page.goto("/accounting/sales-invoice")

		await expect(page.getByText("Primary Invoice")).toBeVisible()
		await expect(page.getByRole("columnheader", { name: "Invoice No." })).toBeVisible()
		await expect(page.getByText("Official Receipt")).toHaveCount(0)
		await expect(page.getByText("OR / SI")).toHaveCount(0)

		await page.getByRole("button", { name: "Add Sales Invoice" }).click()
		const dialog = page.getByRole("dialog", { name: "Create Sales Invoice Draft" })
		await expect(dialog).toBeVisible()
		await expect(
			dialog.getByText("Invoice number assignment happens only when the draft is posted.")
		).toBeVisible()
		await expect(dialog.getByText("Invoice No. is pending until posting.")).toBeVisible()
		await expect(dialog.getByText("Primary Invoice")).toBeVisible()
	})

	test("Invoice template preview shows BIR invoice fields and no sale-time receipt label", async ({
		page,
	}) => {
		await page.goto("/accounting/receipt-template")

		await expect(page.getByRole("heading", { name: "Invoice Template" })).toBeVisible()
		const preview = page.locator(".qb-receipt-document").first()
		await expect(preview.locator(".qb-receipt-title")).toHaveText("SALES INVOICE")
		await expect(preview.getByText("Invoice No.")).toBeVisible()
		await expect(preview.getByText("SI-HO-2026-000001")).toBeVisible()
		await expect(preview.getByText("ATP No.")).toBeVisible()
		await expect(preview.getByText("PTU No.")).toBeVisible()
		await expect(preview.getByText("Approved Series")).toBeVisible()
		await expect(preview.getByText("Serial No.: SN-HO-0001")).toBeVisible()
		await expect(preview.getByText("VATable Retail Item")).toBeVisible()
		await expect(preview.getByText("Official Receipt")).toHaveCount(0)
		await expect(preview.getByText("Received From")).toHaveCount(0)
	})

	test("POS terminal setup still blocks invalid sequence ranges", async ({ page }) => {
		await page.goto("/accounting/pos-terminals")
		await expect(page.getByRole("heading", { name: "POS Terminals" })).toBeVisible()
		await page.getByRole("button", { name: "Add Terminal" }).click()

		await page.getByLabel("Terminal Code").fill(`TST-POS-${Date.now().toString().slice(-4)}`)
		await page.getByLabel("Machine Identification No. (MIN)").fill(`MIN-${Date.now()}`)
		await page.getByLabel("Serial No.").fill(`SN-${Date.now()}`)
		await page.getByLabel("Model").fill("Quanby Cloud POS")
		await page.getByLabel("Permit To Use No.").fill("PTU-TEST-001")
		await page.getByLabel("Accreditation No.").fill("ACC-TEST-001")
		await page.getByLabel("Software Version").fill("1.0.0")
		await page
			.locator("select")
			.filter({ has: page.locator("option", { hasText: "Head Office" }) })
			.first()
			.selectOption("Head Office")
		await page.getByLabel("Receipt Sequence Prefix").fill("SI-TST")
		await page.getByLabel("Sequence Start No.").fill("1")
		await page.getByLabel("Sequence End No.").fill("100")
		await page.getByLabel("Next Receipt No.").fill("999")
		await page.getByRole("button", { name: "Save Terminal" }).click()

		await expect(
			page.getByRole("dialog").getByText("Next receipt number must be within the start–end range.")
		).toBeVisible()
	})
})
