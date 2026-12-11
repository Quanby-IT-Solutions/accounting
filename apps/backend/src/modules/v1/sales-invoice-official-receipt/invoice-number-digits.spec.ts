import type { SQL } from "drizzle-orm"
import { PgDialect } from "drizzle-orm/pg-core"

import { DEFAULT_RECEIPT_TEMPLATE } from "@repo/contracts/receipt-template"
import { auditLogs, companies, salesInvoices } from "@repo/db/schema"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))

function allocationFixture(digits: number, nextNo: string, endNo = "999999999999") {
	const service: any = Object.create(SalesInvoiceOfficialReceiptService.prototype)
	service.documentArchive = { captureInvoice: jest.fn() }
	const state = { nextNo, invoice: null as Record<string, unknown> | null }
	const execute = jest.fn(async (_query: SQL) => ({
		rows: [{ id: 1, nextNo: state.nextNo, endNo, invoiceNumberDigits: digits }],
	}))
	const set = jest.fn((value: { nextNo: number }) => ({
		where: async () => {
			state.nextNo = String(value.nextNo)
		},
	}))
	const invoiceValues = jest.fn((value: Record<string, unknown>) => ({
		returning: async () => {
			state.invoice = { id: 42, ...value }
			return [state.invoice]
		},
	}))
	const tx = {
		execute,
		update: () => ({ set }),
		insert: (table: unknown) => ({
			values: table === salesInvoices ? invoiceValues : jest.fn(async () => []),
		}),
	}
	service.db = {
		transaction: async (operation: (client: typeof tx) => Promise<unknown>) => operation(tx),
	}
	service.assertCreateUpdatePreconditions = jest.fn()
	service.computeTotals = jest
		.fn()
		.mockResolvedValue({ lines: [], grossAmount: "0.00", netAmount: "0.00" })
	service.get = jest.fn(async () => state.invoice)
	const input = {
		companyId: "company",
		documentType: "sales_invoice",
		salesType: "credit",
		lineItems: [],
	}
	return { service, state, input, execute, set, invoiceValues }
}

describe("company invoice number length", () => {
	it.each([
		{ digits: 6, cursor: "1", expected: "000001", following: 2 },
		{ digits: 12, cursor: "1", expected: "000000000001", following: 2 },
		{ digits: 12, cursor: "123456789012", expected: "123456789012", following: 123_456_789_013 },
	])(
		"allocates $digits digits from raw PostgreSQL cursor $cursor",
		async ({ digits, cursor, expected, following }) => {
			const fixture = allocationFixture(digits, cursor)
			expect(await fixture.service.create(fixture.input)).toMatchObject({
				invoiceNo: expected,
				receiptNo: expected,
			})
			expect(fixture.set).toHaveBeenCalledWith(expect.objectContaining({ nextNo: following }))
			const allocationQuery = fixture.execute.mock.calls
				.map(call => new PgDialect().sqlToQuery(call[0]))
				.find(query => query.sql.includes("FOR UPDATE"))
			expect(allocationQuery?.sql).toContain("invoice_number_digits")
			expect(allocationQuery?.sql).toContain("FOR UPDATE")
		}
	)

	it("rejects overflow before consuming a cursor or saving an invoice", async () => {
		const fixture = allocationFixture(6, "1000000")
		await expect(fixture.service.create(fixture.input)).rejects.toThrow("configured 6-digit length")
		expect(fixture.set).not.toHaveBeenCalled()
		expect(fixture.invoiceValues).not.toHaveBeenCalled()
		expect(fixture.state.nextNo).toBe("1000000")
	})

	it("issues the last twelve-digit serial and keeps the exhausted cursor safely", async () => {
		const fixture = allocationFixture(12, "999999999999")
		expect(await fixture.service.create(fixture.input)).toMatchObject({ invoiceNo: "999999999999" })
		expect(fixture.state.nextNo).toBe("1000000000000")
		await expect(fixture.service.create(fixture.input)).rejects.toThrow("series is exhausted")
		expect(fixture.invoiceValues).toHaveBeenCalledTimes(1)
	})
})

function templateFixture(initialDigits = 6) {
	const service: any = Object.create(SalesInvoiceOfficialReceiptService.prototype)
	service.documentArchive = { captureInvoice: jest.fn() }
	const company = { id: "company", invoiceNumberDigits: initialDigits }
	service.getCompany = jest.fn(async () => ({ ...company }))
	const templateWrites = jest.fn((values: Record<string, unknown>) => ({
		returning: async () => [{ id: 1, ...values }],
	}))
	const auditWrites = jest.fn(async (_values: Record<string, unknown>) => undefined)
	const companyWrites = jest.fn((values: Partial<typeof company>) => ({
		where: async () => {
			Object.assign(company, values)
		},
	}))
	const tx = {
		select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }),
		update: (table: unknown) => {
			expect(table).toBe(companies)
			return { set: companyWrites }
		},
		insert: (table: unknown) => ({ values: table === auditLogs ? auditWrites : templateWrites }),
	}
	const transaction = jest.fn(async (operation: (client: typeof tx) => Promise<unknown>) => {
		const before = { ...company }
		try {
			return await operation(tx)
		} catch (error) {
			Object.assign(company, before)
			throw error
		}
	})
	service.db = { ...tx, transaction }
	const input = {
		...DEFAULT_RECEIPT_TEMPLATE,
		companyId: "company",
		brandName: "Company",
		invoiceNumberDigits: 12,
	}
	return { service, company, input, companyWrites, templateWrites, auditWrites, transaction }
}

describe("template invoice length persistence", () => {
	it("saves the choice once per company and reads it through all template layouts", async () => {
		const fixture = templateFixture()
		expect(await fixture.service.updateTemplate(fixture.input)).toMatchObject({
			invoiceNumberDigits: 12,
		})
		expect(fixture.company.invoiceNumberDigits).toBe(12)
		expect(fixture.templateWrites).toHaveBeenCalledWith(
			expect.not.objectContaining({ invoiceNumberDigits: expect.anything() })
		)
		for (const type of [
			"vat_invoice",
			"non_vat_invoice",
			"vat_exempt_invoice",
			"vat_zero_rated_invoice",
			"non_vat_mixed_invoice",
			"payment_receipt",
		]) {
			expect(await fixture.service.getTemplate("company", type)).toMatchObject({
				invoiceNumberDigits: 12,
			})
		}
	})

	it("preserves a company's length when an older client omits the setting", async () => {
		const fixture = templateFixture(12)
		const { invoiceNumberDigits, ...legacyInput } = fixture.input
		expect(await fixture.service.updateTemplate(legacyInput)).toMatchObject({
			invoiceNumberDigits: 12,
		})
		expect(fixture.companyWrites).not.toHaveBeenCalled()
	})

	it("audits effective before and after invoice numbering controls without storing template contents", async () => {
		const fixture = templateFixture()
		await fixture.service.updateTemplate({
			...fixture.input,
			footerHtml: "Private footer",
			logoUrl: "https://example.invalid/token",
		})
		expect(fixture.auditWrites).toHaveBeenCalledWith(
			expect.objectContaining({
				module: "receipt-template",
				oldValues: expect.objectContaining({ invoiceNumberDigits: 6, templateType: "vat_invoice" }),
				newValues: expect.objectContaining({
					invoiceNumberDigits: 12,
					templateType: "vat_invoice",
				}),
			})
		)
		const evidence = JSON.stringify(fixture.auditWrites.mock.calls[0]?.[0])
		expect(evidence).not.toMatch(/Private footer|example\.invalid|sellerTin|sellerAddress/)
	})

	it.each([5, 13, 6.5, "8", null, true])(
		"rejects invalid length %j before saving",
		async digits => {
			const fixture = templateFixture()
			await expect(
				fixture.service.updateTemplate({ ...fixture.input, invoiceNumberDigits: digits })
			).rejects.toThrow("whole number from 6 to 12")
			expect(fixture.transaction).not.toHaveBeenCalled()
			expect(fixture.company.invoiceNumberDigits).toBe(6)
		}
	)

	it("rolls back the company choice if saving the template fails", async () => {
		const fixture = templateFixture()
		fixture.templateWrites.mockImplementationOnce(() => {
			throw new Error("template write failed")
		})
		await expect(fixture.service.updateTemplate(fixture.input)).rejects.toThrow(
			"template write failed"
		)
		expect(fixture.company.invoiceNumberDigits).toBe(6)
	})

	it("rolls back the company number length if writing the template audit fails", async () => {
		const fixture = templateFixture()
		fixture.auditWrites.mockRejectedValueOnce(new Error("audit write failed"))
		await expect(fixture.service.updateTemplate(fixture.input)).rejects.toThrow(
			"audit write failed"
		)
		expect(fixture.templateWrites).toHaveBeenCalledTimes(1)
		expect(fixture.company.invoiceNumberDigits).toBe(6)
	})
})
