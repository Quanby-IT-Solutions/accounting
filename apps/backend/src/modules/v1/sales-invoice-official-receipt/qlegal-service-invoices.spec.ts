import { createHash } from "node:crypto"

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
		getFile: jest.fn(),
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

describe("saved QLegal PDF content", () => {
	const bytes = Buffer.from("%PDF-1.7\nsaved immutable invoice artifact")
	const generated = {
		...storedPdf,
		pdfStorageKey: "invoices/company/10/service-invoice.pdf",
		pdfSha256: createHash("sha256").update(bytes).digest("hex"),
	}
	const originalMode = process.env.DEPLOYMENT_MODE
	const originalFrontend = process.env.FRONTEND_URL
	const originalStorage = process.env.FILE_STORAGE_MODE
	beforeEach(() => {
		delete process.env.FILE_STORAGE_MODE
	})
	afterEach(() => {
		if (originalMode === undefined) delete process.env.DEPLOYMENT_MODE
		else process.env.DEPLOYMENT_MODE = originalMode
		if (originalFrontend === undefined) delete process.env.FRONTEND_URL
		else process.env.FRONTEND_URL = originalFrontend
		if (originalStorage === undefined) delete process.env.FILE_STORAGE_MODE
		else process.env.FILE_STORAGE_MODE = originalStorage
	})
	it.each(["mirror", "local"])(
		"uses a protected URL for cloud deployment with %s file storage",
		async storageMode => {
			process.env.DEPLOYMENT_MODE = "cloud"
			process.env.FILE_STORAGE_MODE = storageMode
			process.env.FRONTEND_URL = "https://accounting.example.invalid"
			const saved = setup([[generated]])
			expect((await saved.service.getPdf(10, "actor")).pdfUrl).toBe(
				"https://accounting.example.invalid/api/v1/sales-invoice-official-receipt/qlegal/service-invoices/10/pdf/content"
			)
			expect(saved.s3.getPresignedDownloadUrl).not.toHaveBeenCalled()
		}
	)
	it("returns a same-origin key/session-authenticated content URL locally and leaves cloud signatures unchanged", async () => {
		process.env.DEPLOYMENT_MODE = "onpremise"
		process.env.FRONTEND_URL = "http://accounting.lan:3001"
		const local = setup([[generated]])
		const link = await local.service.getPdf(10, "actor")
		expect(link.pdfUrl).toBe(
			"http://accounting.lan:3001/api/v1/sales-invoice-official-receipt/qlegal/service-invoices/10/pdf/content"
		)
		expect(local.s3.getPresignedDownloadUrl).not.toHaveBeenCalled()
		process.env.DEPLOYMENT_MODE = "cloud"
		const cloud = setup([[generated]])
		expect((await cloud.service.getPdf(10, "actor")).pdfUrl).toContain("signature=")
		expect(cloud.s3.getPresignedDownloadUrl).toHaveBeenCalledWith(generated.pdfStorageKey, 3600)
	})
	it("returns the persisted artifact after company authorization and a bounded read", async () => {
		const saved = setup([[generated]])
		saved.s3.getFile.mockResolvedValue(bytes)
		expect(await saved.service.getPdfContent(10, "actor")).toBe(bytes)
		expect(saved.invoices.get).toHaveBeenCalledWith(10, "actor")
		expect(saved.s3.getFile).toHaveBeenCalledWith(generated.pdfStorageKey, 20 * 1024 * 1024)
		expect(saved.s3.uploadBuffer).not.toHaveBeenCalled()
		expect(saved.invoices.preview).not.toHaveBeenCalled()
	})
	it("rejects another company's actor before reading storage", async () => {
		const saved = setup([])
		saved.invoices.get.mockRejectedValue(new Error("Company access denied"))
		await expect(saved.service.getPdfContent(10, "foreign-actor")).rejects.toThrow(
			"Company access denied"
		)
		expect(saved.db.select).not.toHaveBeenCalled()
		expect(saved.s3.getFile).not.toHaveBeenCalled()
	})
	it.each([
		{ pdfStorageKey: "invoices/other/10/service-invoice.pdf" },
		{ pdfStorageKey: "invoices/company/11/service-invoice.pdf" },
		{ pdfStorageKey: "companies/company/supplier-invoices/document.pdf" },
		{ companyId: "other-company" },
		{ pdfStorageKey: null },
		{ qlegalRequestHash: null },
		{ id: 11 },
	])(
		"rejects a missing or mismatched persisted generated artifact before storage",
		async override => {
			const saved = setup([[{ ...generated, ...override }]])
			await expect(saved.service.getPdfContent(10, "actor")).rejects.toMatchObject({ status: 404 })
			expect(saved.s3.getFile).not.toHaveBeenCalled()
		}
	)
	it.each([
		["non-PDF content", () => Buffer.from("<html>not a PDF</html>")],
		["an integrity mismatch", () => Buffer.from("%PDF-1.7\nreplaced artifact")],
		["an oversized artifact", () => Buffer.alloc(20 * 1024 * 1024 + 1)],
	] as const)("rejects %s", async (_label, makeBytes) => {
		const saved = setup([[generated]])
		saved.s3.getFile.mockResolvedValue(makeBytes())
		await expect(saved.service.getPdfContent(10, "actor")).rejects.toMatchObject({ status: 503 })
	})
	it("supports a generated PDF larger than the user upload limit without relaxing the 20 MiB cap", async () => {
		const large = Buffer.alloc(5 * 1024 * 1024 + 1)
		large.write("%PDF-1.7")
		const saved = setup([
			[{ ...generated, pdfSha256: createHash("sha256").update(large).digest("hex") }],
		])
		saved.s3.getFile.mockResolvedValue(large)
		expect(await saved.service.getPdfContent(10, "actor")).toBe(large)
	})
	it("does not expose storage paths when a persisted artifact is missing or unreadable", async () => {
		for (const [error, status] of [
			[Object.assign(new Error("/private/server/path"), { code: "ENOENT" }), 404],
			[new Error("/private/server/path"), 503],
		] as const) {
			const saved = setup([[generated]])
			saved.s3.getFile.mockRejectedValue(error)
			const failure = await saved.service.getPdfContent(10, "actor").catch(error => error)
			expect(failure).toMatchObject({ status })
			expect(failure.message).not.toContain("/private/server/path")
		}
	})
	it("requires an authenticated actor even when called directly", async () => {
		const saved = setup([])
		await expect(saved.service.getPdfContent(10, "")).rejects.toMatchObject({ status: 401 })
		expect(saved.invoices.get).not.toHaveBeenCalled()
	})
	it.each([0, -1, 1.1, Number.MAX_SAFE_INTEGER])(
		"rejects invalid invoice IDs before authorization queries",
		async id => {
			const saved = setup([])
			await expect(saved.service.getPdfContent(id, "actor")).rejects.toMatchObject({ status: 400 })
			expect(saved.invoices.get).not.toHaveBeenCalled()
			expect(saved.s3.getFile).not.toHaveBeenCalled()
		}
	)
})
