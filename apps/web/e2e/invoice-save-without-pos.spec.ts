/* eslint-disable no-restricted-properties */
import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"

test.skip(
	!process.env.PLAYWRIGHT_BASE_URL || !process.env.INVOICE_TEST_EMAIL,
	"Isolated QA company required"
)
test("company invoice saves without POS hardware and uses the series number in PDF", async ({
	page,
}) => {
	test.setTimeout(120000)
	const base = new URL(test.info().project.use.baseURL!).origin
	expect(
		(
			await page.request.post("/api/v1/auth/sign-in/email", {
				headers: { Origin: base },
				data: { email: process.env.INVOICE_TEST_EMAIL, password: "password123" },
			})
		).ok()
	).toBeTruthy()
	await page.goto("/accounting/sales-invoice?create=1", { waitUntil: "domcontentloaded" })
	await page.locator("#invoice-document-type").click()
	await page.getByRole("option", { name: /Service Invoice/ }).click()
	await page.locator("#invoice-notes").fill("Invoice save without POS regression")
	await expect(page.getByTitle("Invoice PDF preview")).toBeVisible({ timeout: 45000 })
	await expect(page.getByText("Draft PDF • not yet issued")).toHaveCount(0)
	const number = await page.locator("#invoice-number").inputValue()
	expect(number).not.toBe("DRAFT")
	expect(number).not.toBe("—")
	const downloadEvent = page.waitForEvent("download")
	await page.getByRole("button", { name: "Download / Export PDF" }).click()
	const download = await downloadEvent
	expect(download.suggestedFilename()).toBe(`invoice-${number}.pdf`)
	await download.saveAs("/tmp/invoice-numbered-preview.pdf")
	expect((await readFile((await download.path())!)).subarray(0, 5).toString()).toBe("%PDF-")
	await page.getByRole("button", { name: "Create Paid Invoice", exact: true }).click()
	await expect(page.getByRole("dialog", { name: "Create Invoice", exact: true })).toHaveCount(0, {
		timeout: 20000,
	})
	const invoices = await (
		await page.request.get("/api/v1/sales-invoice-official-receipt/invoices")
	).json()
	const saved = invoices.find((invoice: { notes: string }) =>
		invoice.notes?.includes("Invoice save without POS regression")
	)
	expect(saved).toBeTruthy()
	expect(saved.invoiceNo).toBe(number)
	expect(saved.branchId).toBeNull()
	expect(saved.terminalId).toBeNull()
	const updated = await page.request.patch(
		`/api/v1/sales-invoice-official-receipt/invoices/${saved.id}`,
		{
			data: {
				...saved,
				branchId: undefined,
				terminalId: undefined,
				dueDate: undefined,
				businessStyle: undefined,
				terms: undefined,
				oscaPwdIdNo: undefined,
				discountBeneficiaryName: undefined,
				discountBeneficiaryAddress: undefined,
				cardholderSignature: undefined,
				cashierId: undefined,
				lineItems: saved.lineItems.map(
					(line: {
						productServiceId: number
						description: string
						quantity: string
						unitPrice: string
					}) => ({
						productServiceId: line.productServiceId,
						description: line.description,
						quantity: line.quantity,
						unitPrice: line.unitPrice,
					})
				),
			},
		}
	)
	expect(updated.ok(), await updated.text()).toBeTruthy()
	expect((await updated.json()).invoiceNo).toBe(number)

	const pdf = await page.request.post("/api/accounting/invoice-pdf", { data: { id: saved.id } })
	expect(pdf.ok(), await pdf.text()).toBeTruthy()
	await page.reload({ waitUntil: "domcontentloaded" })
	await expect(page.getByText(number, { exact: true }).first()).toBeVisible()
})

test("cash invoice without POS can post and record payment with configured accounts", async ({
	request,
}) => {
	const base = new URL(test.info().project.use.baseURL!).origin
	expect(
		(
			await request.post("/api/v1/auth/sign-in/email", {
				headers: { Origin: base },
				data: { email: "admin@quanby.com", password: "password123" },
			})
		).ok()
	).toBeTruthy()
	const catalog = await (await request.get("/api/v1/products-services")).json()
	const item = catalog.records.find(
		(row: { type: string; status: string }) => row.type === "Service" && row.status === "Active"
	)
	expect(item).toBeTruthy()
	const company = await (await request.get("/api/setup/issuing-scope")).json()
	const customers = await (await request.get("/api/v1/customers")).json()
	const response = await request.post("/api/v1/sales-invoice-official-receipt/invoices", {
		data: {
			companyId: company.companyId,
			customerId: Number(customers.records[0].id),
			transactionDate: "2026-09-16",
			documentType: "service_invoice",
			salesType: "cash",
			lineItems: [
				{
					productServiceId: Number(item.id),
					description: "No-POS cash regression",
					quantity: "1",
					unitPrice: "100.00",
				},
			],
		},
	})
	expect(response.ok(), await response.text()).toBeTruthy()
	const invoice = await response.json()
	expect(invoice.postingError).toBeUndefined()
	expect(invoice.status).toBe("paid")
	expect(Number(invoice.amountPaid)).toBe(100)
	expect(invoice.branchId).toBeNull()
	expect(invoice.terminalId).toBeNull()
	expect(
		(await request.post("/api/accounting/invoice-pdf", { data: { id: invoice.id } })).ok()
	).toBeTruthy()
})
