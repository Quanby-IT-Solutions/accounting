import { expect, test } from "@playwright/test"

import { loginWithEmail } from "./fixtures/login"

test.use({ serviceWorkers: "block", actionTimeout: 15_000 })

const buyer = {
	id: "7771",
	customerNo: "SCAN-BUYER",
	name: "Scanned Buyer Corporation",
	tin: "987-654-321-000",
	address: "45 Test Avenue, Quezon City",
	status: "Active",
}

function scannedInvoice() {
	const values = {
		invoice_number: "SI-2026-0187",
		document_date: "10/22/2026",
		due_date: "11/21/2026",
		customer_name: buyer.name,
		customer_tin: buyer.tin,
		customer_address: buyer.address,
		terms: "30 days",
		vat_amount: "600.00",
		total_amount_due: "5,600.00",
	}
	return {
		documentType: "invoices",
		sourceFile: { name: "service-invoice.png", contentType: "image/png", size: 68, key: "" },
		fields: Object.fromEntries(
			Object.entries(values).map(([key, value]) => [key, { value, confidence: 98, source: "text" }])
		),
		tables: [
			{
				headers: ["Quantity", "Unit", "Nature of Service", "Unit price", "Amount"],
				rows: [
					["2", "hours", "On-site network troubleshooting", "1,500.00", "3,000.00"],
					["1", "lot", "Accounting system configuration", "2,000.00", "2,000.00"],
				],
			},
		],
		extractedText: "SERVICE INVOICE\nNo. SI-2026-0187\nTerms: 30 days",
		overallConfidence: 98,
		warnings: [],
	}
}

for (const width of [390, 1440]) {
	test(`${width}px scan fills and submits source service descriptions with an empty product catalog`, async ({
		page,
	}) => {
		test.setTimeout(120_000)
		await page.setViewportSize({ width, height: 900 })
		await loginWithEmail(page)
		await page.route("**/api/setup/issuing-scope", async route => {
			const response = await route.fetch()
			await route.fulfill({
				json: { ...(await response.json()), issuingScope: "goods_and_services" },
			})
		})
		await page.route("**/api/v1/customers", route => {
			expect(route.request().method()).toBe("GET")
			return route.fulfill({ json: { records: [buyer] } })
		})
		for (const path of ["branches", "pos-terminals"]) {
			await page.route(`**/api/v1/${path}`, route => route.fulfill({ json: { records: [] } }))
		}
		await page.route("**/api/v1/products-services", route =>
			route.fulfill({
				json: {
					records: [],
					taxOptions: [
						{ id: "8801", code: "VAT12", name: "VAT 12%", taxType: "vatable", rate: "0.12" },
					],
				},
			})
		)
		await page.route("**/api/ocr/source-document?**", route =>
			route.fulfill({ json: scannedInvoice() })
		)
		await page.goto("/accounting/sales-invoice", { waitUntil: "networkidle" })
		await page.getByRole("button", { name: "Upload or scan invoice", exact: true }).first().click()
		const scan = page.getByRole("dialog", { name: "Scan Invoice", exact: true })
		await scan.getByLabel("Source document file").setInputFiles({
			name: "service-invoice.png",
			mimeType: "image/png",
			buffer: Buffer.from(
				"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=",
				"base64"
			),
		})
		await expect(scan.getByLabel("Table 1, row 1, Nature of Service", { exact: true })).toHaveValue(
			"On-site network troubleshooting"
		)
		await scan.getByRole("button", { name: "Add line to table 1", exact: true }).click()
		await scan
			.getByLabel("Table 1, row 3, Nature of Service", { exact: true })
			.fill("Temporary review correction")
		await scan.getByRole("button", { name: "Remove table 1 line 3", exact: true }).click()
		await scan.getByRole("button", { name: "Use extracted data", exact: true }).click()
		const editor = page.getByRole("dialog", { name: "Create Invoice", exact: true })
		await expect(editor.locator("#invoice-source-reference")).toHaveValue("SI-2026-0187")
		await expect(editor.locator("#invoice-date")).toHaveValue("2026-10-22")
		await expect(editor.locator("#invoice-due-date")).toHaveValue("2026-11-21")
		await expect(editor.locator("#invoice-customer-name")).toHaveValue(buyer.name)
		await expect(editor.locator("#invoice-customer-tin")).toHaveValue(buyer.tin)
		await expect(editor.locator("#invoice-customer-address")).toHaveValue(buyer.address)
		await expect(editor.locator("#invoice-line-0-articles")).toHaveValue(
			"On-site network troubleshooting"
		)
		await expect(editor.locator("#invoice-line-1-articles")).toHaveValue(
			"Accounting system configuration"
		)
		await expect(editor.locator("#invoice-line-0-quantity")).toHaveValue("2")
		await expect(editor.locator("#invoice-line-0-unit-price")).toHaveValue("1500.00")
		await expect(editor.locator("#invoice-document-type")).toContainText("Service Invoice")
		await expect(editor.locator("#invoice-price-basis")).toContainText("VAT Exclusive")

		const submitted = page.waitForRequest(
			request =>
				request.method() === "POST" &&
				new URL(request.url()).pathname === "/api/v1/sales-invoice-official-receipt/invoices"
		)
		// Capture validation/submission without creating an accounting record.
		await page.route("**/api/v1/sales-invoice-official-receipt/invoices", route =>
			route.request().method() === "POST"
				? route.fulfill({
						status: 422,
						json: { message: "Layout regression: request captured without saving." },
					})
				: route.continue()
		)
		await editor.getByRole("button", { name: "Create Invoice", exact: true }).click()
		const payload = (await submitted).postDataJSON()
		expect(payload.documentType).toBe("service_invoice")
		expect(payload.salesType).toBe("credit")
		expect(payload.dueDate).toBe("2026-11-21")
		expect(payload.notes).toContain("Source invoice no.: SI-2026-0187")
		expect(payload.lineItems).toHaveLength(2)
		expect(payload.lineItems[0]).toMatchObject({
			description: "On-site network troubleshooting",
			quantity: "2",
			unitPrice: "1500.00",
			taxConfigId: 8801,
			vatInclusive: false,
		})
		for (const line of payload.lineItems) expect(line).not.toHaveProperty("productServiceId")
	})
}

test("purchase scan fills supplier, reference and free-text items with reconciled VAT", async ({
	page,
}) => {
	test.setTimeout(120_000)
	await page.setViewportSize({ width: 390, height: 900 })
	await loginWithEmail(page)
	const supplier = {
		id: 7772,
		name: "Scanned Service Supplier Inc.",
		tin: "123-456-789-000",
		address: "123 Sample Street, Makati City",
		status: "Active",
	}
	await page.route("**/api/v1/suppliers?*", route => route.fulfill({ json: [supplier] }))
	await page.route("**/api/v1/suppliers", route => route.fulfill({ json: [supplier] }))
	const result = scannedInvoice()
	await page.route("**/api/ocr/source-document?**", route =>
		route.fulfill({
			json: {
				...result,
				documentType: "purchase-invoices",
				fields: {
					...result.fields,
					vendor_name: { value: supplier.name, confidence: 98, source: "text" },
					vendor_tin: { value: supplier.tin, confidence: 98, source: "text" },
					vendor_address: { value: supplier.address, confidence: 98, source: "text" },
					vatable_sales: { value: "5,000.00", confidence: 98, source: "text" },
				},
			},
		})
	)
	await page.goto("/accounting/accounts-payable", { waitUntil: "networkidle" })
	await page.getByRole("button", { name: "Upload or scan invoice", exact: true }).click()
	const scan = page.getByRole("dialog", { name: "Scan Purchase Invoice", exact: true })
	await scan.getByLabel("Source document file").setInputFiles({
		name: "service-invoice.png",
		mimeType: "image/png",
		buffer: Buffer.from(
			"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=",
			"base64"
		),
	})
	await scan.getByRole("button", { name: "Use extracted data", exact: true }).click()
	const editor = page.getByRole("dialog", { name: "Create Purchase Invoice", exact: true })
	await expect(editor.locator("#purchase-supplier-id")).toContainText(supplier.name)
	await expect(editor.locator("#purchase-invoice-no")).toHaveValue("SI-2026-0187")
	await expect(editor.locator("#purchase-invoice-date")).toHaveValue("2026-10-22")
	await expect(editor.getByLabel("Description", { exact: true })).toHaveValue(
		"On-site network troubleshooting"
	)
	await expect(editor.getByLabel("Description for item 2", { exact: true })).toHaveValue(
		"Accounting system configuration"
	)
	await expect(editor.getByLabel("Tax amount for item 1", { exact: true })).toHaveValue("360.00")
	await expect(editor.getByLabel("Tax amount for item 2", { exact: true })).toHaveValue("240.00")
	await page.route("**/upload/single?folder=supplier-invoices", route =>
		route.fulfill({
			json: { key: "test/scanned-invoice.png", url: "/test/scanned-invoice.png", size: 68 },
		})
	)
	await page.route("**/api/v1/ap/supplier-invoices", route =>
		route.request().method() === "POST"
			? route.fulfill({
					status: 422,
					json: { message: "Layout regression: request captured without saving." },
				})
			: route.continue()
	)
	const submitted = page.waitForRequest(
		request =>
			request.method() === "POST" &&
			new URL(request.url()).pathname === "/api/v1/ap/supplier-invoices"
	)
	await editor.getByRole("button", { name: "Create Purchase Invoice", exact: true }).click()
	const payload = (await submitted).postDataJSON()
	expect(payload.supplierId).toBe(supplier.id)
	expect(payload.lines).toEqual([
		{ description: "On-site network troubleshooting", quantity: 2, unitCost: 1500, taxAmount: 360 },
		{ description: "Accounting system configuration", quantity: 1, unitCost: 2000, taxAmount: 240 },
	])
})
