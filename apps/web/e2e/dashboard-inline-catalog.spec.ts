/* eslint-disable no-restricted-properties */
import { expect, test } from "@playwright/test"

test.skip(
	!process.env.PLAYWRIGHT_BASE_URL || !process.env.INVOICE_TEST_EMAIL,
	"Requires isolated QA workspace"
)
async function login(page: import("@playwright/test").Page, email: string) {
	const base = new URL(test.info().project.use.baseURL!).origin
	expect(
		(
			await page.request.post("/api/v1/auth/sign-in/email", {
				headers: { Origin: base },
				data: { email, password: "password123" },
			})
		).ok()
	).toBeTruthy()
}
test("dashboard displays company data and real empty states", async ({ page }) => {
	await login(page, process.env.INVOICE_TEST_EMAIL!)
	const data = await (await page.request.get("/api/accounting/dashboard")).json()
	expect(data.totalSales).toBe(0)
	expect(data.outstandingBalance).toBe(0)
	expect(data.chart).toHaveLength(6)
	expect(
		data.chart.every(
			(month: { sales: number; collections: number }) =>
				month.sales === 0 && month.collections === 0
		)
	).toBeTruthy()
	await page.goto("/dashboard", { waitUntil: "domcontentloaded" })
	await expect(page.getByText("No posted sales yet.")).toBeVisible()
	await expect(page.getByText("No outstanding invoices.")).toBeVisible()
	await expect(page.getByText("PHP 34.6K", { exact: true })).toHaveCount(0)
	await expect(page.getByText("Steady performance", { exact: true })).toHaveCount(0)
	await expect(page.getByText("6/5", { exact: true })).toHaveCount(0)
	await page.screenshot({
		path: "/tmp/live-dashboard-qa.png",
		fullPage: true,
		animations: "disabled",
	})
})
test("invoice creates products and services through the shared catalog modal", async ({ page }) => {
	test.setTimeout(120_000)
	await login(page, process.env.INVOICE_TEST_EMAIL!)
	const created: string[] = []
	try {
		await page.goto("/accounting/sales-invoice?create=1", { waitUntil: "domcontentloaded" })
		await page.locator("#invoice-notes").fill("Keep this invoice draft")
		for (const type of ["Product", "Service", "Service"]) {
			if (type === "Service") {
				await page.locator("#invoice-document-type").click()
				await page.getByRole("option", { name: /Service Invoice/ }).click()
			}
			await page.getByRole("combobox", { name: `${type} line 1`, exact: true }).click()
			await page.getByRole("button", { name: `+ Create ${type}`, exact: true }).click()
			await expect(page.getByRole("dialog", { name: "Add Item", exact: true })).toBeVisible()
			for (const field of [
				"type",
				"sku",
				"barcode",
				"cost",
				"salesAccount",
				"inventoryAccount",
				"cogsAccount",
				"discountable",
				"status",
				"notes",
			]) {
				await expect(page.locator(`#Item-${field}`)).toHaveCount(0)
			}
			const name = `Inline ${type} ${Date.now()}`
			await page.locator("#Item-name").fill(name)
			await page.locator("#Item-description").fill(`${type} created from invoice`)

			await page.locator("#Item-unit").fill(type === "Product" ? "pc" : "hour")
			await page.locator("#Item-unitPrice").fill("1250")
			await page.screenshot({
				path: `/tmp/simple-${type.toLowerCase()}-modal.png`,
				animations: "disabled",
			})
			const saved = page.waitForResponse(
				response =>
					response.url().endsWith("/api/v1/products-services") &&
					response.request().method() === "POST"
			)
			await page
				.getByRole("dialog", { name: "Add Item", exact: true })
				.getByRole("button", { name: "Add Item", exact: true })
				.click()
			const response = await saved
			expect(response.ok(), await response.text()).toBeTruthy()
			created.push(String((await response.json()).id))
			await expect(page.getByRole("dialog", { name: "Add Item", exact: true })).toHaveCount(0)
			await expect(
				page.getByRole("combobox", { name: `${type} line 1`, exact: true })
			).toContainText(name)
			await expect(page.locator("#invoice-notes")).toHaveValue("Keep this invoice draft")
			const rows = (await (await page.request.get("/api/v1/products-services")).json()).records
			const item = rows.find((row: { id: string }) => String(row.id) === created.at(-1))
			expect(item.name).toBe(name)
			expect(item.sku).toBeTruthy()
			expect(item.salesAccount).toContain(type === "Product" ? "4000" : "4010")
			expect(Number(item.cost)).toBe(0)
			if (type === "Product")
				await page.screenshot({ path: "/tmp/simple-item-invoice-qa.png", animations: "disabled" })
		}
	} finally {
		const rows = (await (await page.request.get("/api/v1/products-services")).json()).records
		for (const id of created) {
			const row = rows.find((row: { id: string }) => String(row.id) === id)
			if (row)
				await page.request.post("/api/v1/products-services", {
					data: { ...row, mode: "edit", status: "Archived" },
				})
		}
	}
})

test("dashboard totals match stored invoices and cannot switch companies via query parameters", async ({
	page,
}) => {
	await login(page, "admin@quanby.com")
	const invoices = await (
		await page.request.get("/api/v1/sales-invoice-official-receipt/invoices")
	).json()
	const posted = invoices.filter((invoice: { status: string }) =>
		["posted", "paid", "partially_paid"].includes(invoice.status)
	)
	const dashboard = await (await page.request.get("/api/accounting/dashboard")).json()
	expect(posted.length).toBeGreaterThan(0)
	expect(dashboard.totalSales).toBeCloseTo(
		posted.reduce(
			(sum: number, invoice: { netAmount: string }) => sum + Number(invoice.netAmount),
			0
		),
		2
	)
	expect(dashboard.outstandingBalance).toBeCloseTo(
		posted.reduce(
			(sum: number, invoice: { balanceDue: string }) =>
				sum + Math.max(Number(invoice.balanceDue), 0),
			0
		),
		2
	)
	const ids = new Set(posted.map((invoice: { id: number }) => invoice.id))
	expect(dashboard.recentSales.every((invoice: { id: number }) => ids.has(invoice.id))).toBeTruthy()
	await login(page, process.env.INVOICE_TEST_EMAIL!)
	const other = await (
		await page.request.get("/api/accounting/dashboard?companyId=quanby-company-demo")
	).json()
	expect(other.companyId).not.toBe("quanby-company-demo")
	expect(other.totalSales).toBe(0)
	expect(other.recentSales).toEqual([])
})

test("a basic product can be saved and invoiced without cost or inventory fields", async ({
	page,
}) => {
	await login(page, "admin@quanby.com")
	const name = `Basic product ${Date.now()}`
	const created = await page.request.post("/api/v1/products-services", {
		data: { mode: "create", quickCreate: true, type: "Product", name, unitPrice: "100.00" },
	})
	expect(created.ok(), await created.text()).toBeTruthy()
	const { id } = await created.json()
	const catalog = await (await page.request.get("/api/v1/products-services")).json()
	const item = catalog.records.find((row: { id: string }) => Number(row.id) === id)
	expect(item.description).toBe(name)
	expect(item.status).toBe("Active")
	expect(Number(item.cost)).toBe(0)
	try {
		const company = await (await page.request.get("/api/setup/issuing-scope")).json()
		const customers = await (await page.request.get("/api/v1/customers")).json()
		const saved = await page.request.post("/api/v1/sales-invoice-official-receipt/invoices", {
			data: {
				companyId: company.companyId,
				customerId: Number(customers.records[0].id),
				transactionDate: "2026-09-16",
				documentType: "sales_invoice",
				salesType: "cash",
				lineItems: [
					{ productServiceId: id, description: name, quantity: "1", unitPrice: "100.00" },
				],
			},
		})
		expect(saved.ok(), await saved.text()).toBeTruthy()
		const invoice = await saved.json()
		expect(invoice.postingError).toBeUndefined()
		expect(invoice.status).toBe("paid")
	} finally {
		await page.request.post("/api/v1/products-services", {
			data: { ...item, mode: "edit", status: "Archived" },
		})
	}
})
