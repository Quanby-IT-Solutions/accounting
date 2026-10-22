import { RecordQlegalServiceInvoiceSchema } from "../../../../../../packages/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema"
import { qlegalRequestHash, QlegalServiceInvoicesService } from "./qlegal-service-invoices.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@repo/db/schema", () => ({ productsServices: {}, salesInvoices: {}, users: {} }))
jest.mock("./sales-invoice-official-receipt.service", () => ({
	SalesInvoiceOfficialReceiptService: class {},
	buildQlegalSalesInvoiceTransactionNo: (id: string) => `QLEGAL-SI-${id}`,
}))
jest.mock("./qlegal-invoice-pdf", () => ({
	renderQlegalInvoicePdf: jest.fn(async () => Buffer.from("%PDF-1.7 sample")),
}))

const payload = {
	companyId: "company",
	externalInvoiceId: "order-1",
	customerId: 1,
	transactionDate: "2026-09-14",
	quantity: "10",
	unitPrice: "100.00",
}
const input = RecordQlegalServiceInvoiceSchema.parse(payload)
const invoice = { id: 10, companyId: "company", documentType: "service_invoice", status: "posted" }
const storedPdf = {
	...invoice,
	qlegalRequestHash: qlegalRequestHash(input),
	pdfStorageKey: "invoice.pdf",
	pdfGeneratedAt: new Date("2026-09-14T00:00:00Z"),
	pdfSha256: "abc",
}

function setup(rows: unknown[][], acquired = true) {
	const query = {
		from: jest.fn().mockReturnThis(),
		where: jest.fn().mockReturnThis(),
		limit: jest.fn(),
	}
	rows.forEach(row => query.limit.mockResolvedValueOnce(row))
	const update = { set: jest.fn().mockReturnThis(), where: jest.fn().mockResolvedValue(undefined) }
	const db = {
		select: jest.fn(() => query),
		update: jest.fn(() => update),
		transaction: jest.fn(async (fn: (tx: unknown) => unknown) =>
			fn({ execute: async () => ({ rows: [{ acquired }] }) })
		),
	}
	const invoices = {
		recordQlegalSalesInvoice: jest.fn().mockResolvedValue(invoice),
		get: jest.fn().mockResolvedValue(invoice),
		preview: jest.fn().mockResolvedValue({}),
		getTemplate: jest.fn().mockResolvedValue({}),
		post: jest.fn(),
	}
	const s3 = {
		uploadBuffer: jest.fn().mockResolvedValue({}),
		getPresignedDownloadUrl: jest
			.fn()
			.mockResolvedValue("https://storage.example/invoice.pdf?signature=test"),
	}
	const service = new QlegalServiceInvoicesService(invoices as never, s3 as never)
	Object.defineProperty(service, "db", { value: db })
	return { service, invoices, s3, db, update }
}

describe("QLegal Service Invoice API", () => {
	it("requires positive whole quantity, positive money, valid dates and fixed invoice settings", () => {
		for (const override of [
			{ quantity: "0" },
			{ quantity: "1.5" },
			{ unitPrice: "-1" },
			{ unitPrice: "NaN" },
			{ unitPrice: "100.001" },
			{ transactionDate: "2026-02-30" },
			{ documentType: "sales_invoice" },
			{ priceBasis: "vat_inclusive" },
			{ unit: "month" },
			{ lineItems: [] },
		]) {
			expect(RecordQlegalServiceInvoiceSchema.safeParse({ ...payload, ...override }).success).toBe(
				false
			)
		}
		expect(input).toMatchObject({
			documentType: "service_invoice",
			priceBasis: "vat_exclusive",
			unit: "PCS",
		})
	})
	it("requires customer identity and makes equivalent monetary formatting retryable", () => {
		expect(
			RecordQlegalServiceInvoiceSchema.safeParse({ ...payload, customerId: undefined }).success
		).toBe(false)
		expect(qlegalRequestHash({ ...input, unitPrice: "100" })).toBe(qlegalRequestHash(input))
		expect(qlegalRequestHash({ ...input, quantity: "5", unitPrice: "200" })).not.toBe(
			qlegalRequestHash(input)
		)
	})
	it("creates QREDITS with caller quantity/price and saves PDF before returning its signed URL", async () => {
		const { service, invoices, s3, update } = setup([
			[{ companyId: "company" }],
			[],
			[{ id: 3, type: "service", status: "active", taxConfigId: 4 }],
			[storedPdf],
		])
		const result = await service.create(input, "actor")
		expect(invoices.recordQlegalSalesInvoice).toHaveBeenCalledWith(
			expect.objectContaining({
				documentType: "service_invoice",
				cashierId: "actor",
				lineItems: [
					{
						productServiceId: 3,
						description: "QREDITS",
						unit: "PCS",
						quantity: "10",
						unitPrice: "100.00",
						discountAmount: "0.00",
						vatInclusive: false,
						taxConfigId: 4,
					},
				],
			}),
			"actor",
			qlegalRequestHash(input)
		)
		expect(invoices.getTemplate).toHaveBeenCalledWith("company")
		expect(s3.uploadBuffer).toHaveBeenCalledWith(
			expect.any(Buffer),
			"invoices/company/10/service-invoice.pdf",
			"application/pdf"
		)
		expect(update.set).toHaveBeenCalledWith(
			expect.objectContaining({
				pdfStorageKey: "invoices/company/10/service-invoice.pdf",
				pdfSha256: expect.stringMatching(/^[a-f0-9]{64}$/),
			})
		)
		expect(result.pdfUrl).toContain("signature=")
	})
	it("does not recreate or reupload on a completed retry", async () => {
		const { service, invoices, s3 } = setup([[{ companyId: "company" }], [storedPdf], [storedPdf]])
		await service.create(input, "actor")
		expect(invoices.recordQlegalSalesInvoice).not.toHaveBeenCalled()
		expect(s3.uploadBuffer).not.toHaveBeenCalled()
	})
	it("resumes a failed PDF upload on the existing invoice", async () => {
		const { service, invoices, s3 } = setup([
			[{ companyId: "company" }],
			[{ ...storedPdf, pdfStorageKey: null }],
			[storedPdf],
		])
		await service.create(input, "actor")
		expect(invoices.recordQlegalSalesInvoice).not.toHaveBeenCalled()
		expect(s3.uploadBuffer).toHaveBeenCalledTimes(1)
	})
	it("resumes draft posting without automatically recording a cash payment", async () => {
		const { service, invoices } = setup([
			[{ companyId: "company" }],
			[{ ...storedPdf, status: "draft" }],
			[storedPdf],
		])
		await service.create(input, "actor")
		expect(invoices.post).toHaveBeenCalledWith(storedPdf.id, "actor")
	})

	it("returns 503 if storage fails and leaves PDF metadata unset", async () => {
		const { service, s3, db } = setup([
			[{ companyId: "company" }],
			[{ ...storedPdf, pdfStorageKey: null }],
		])
		s3.uploadBuffer.mockRejectedValue(new Error("S3 unavailable"))
		await expect(service.create(input, "actor")).rejects.toMatchObject({ status: 503 })
		expect(db.update).not.toHaveBeenCalled()
	})
	it("rejects changed retry parameters and requests for other companies", async () => {
		const changed = setup([[{ companyId: "company" }], [storedPdf]])
		await expect(
			changed.service.create({ ...input, quantity: "11" }, "actor")
		).rejects.toMatchObject({ status: 409 })
		expect(changed.s3.uploadBuffer).not.toHaveBeenCalled()
		const other = setup([[{ companyId: "another-company" }]])
		await expect(other.service.create(input, "actor")).rejects.toMatchObject({ status: 400 })
		expect(other.db.transaction).not.toHaveBeenCalled()
	})
	it("rejects overlapping requests without blocking the connection pool", async () => {
		const { service, invoices } = setup([[{ companyId: "company" }]], false)
		await expect(service.create(input, "actor")).rejects.toMatchObject({ status: 409 })
		expect(invoices.recordQlegalSalesInvoice).not.toHaveBeenCalled()
	})
	it("checks company access before returning a PDF link", async () => {
		const { service, invoices, s3 } = setup([])
		invoices.get.mockRejectedValue(new Error("Not found in company"))
		await expect(service.getPdf(10, "other-actor")).rejects.toThrow("Not found in company")
		expect(s3.getPresignedDownloadUrl).not.toHaveBeenCalled()
	})
})
