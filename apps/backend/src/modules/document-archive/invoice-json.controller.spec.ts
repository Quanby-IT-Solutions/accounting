import { NotFoundException, type StreamableFile } from "@nestjs/common"
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { unzipSync } from "fflate"

import { birCasSalesInvoiceSchema } from "./bir-cas-sales-data.schema"
import { InvoiceJsonController } from "./invoice-json.controller"

jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("./archive-access.service", () => ({ ArchiveAccessService: class {} }))

function fixture() {
	const receipt = {
		companyId: "seller-local-id",
		documentNo: "INV-000081",
		documentLabel: "Sales Invoice",
		isDraft: false,
		salesType: "credit",
		transactionDate: "2026-12-06",
		sellerRegisteredName: "Sample Seller",
		sellerTin: "000-000-000-00000",
		sellerAddress: "1 Sample Street",
		customerName: "Sample Buyer",
		customerTin: "111-111-111-00000",
		beneficiaryIdNo: "private-beneficiary-id",
		cardholderSignature: "private-signature",
		invoiceQrUrl: "private-url",
		lineItems: [
			{
				description: "Service fee",
				quantity: 1,
				unitPrice: 112,
				amount: 112,
				vatAmount: 12,
				bankReference: "private-bank-reference",
			},
		],
		grossAmount: 112,
		discountAmount: 0,
		vatableSales: 100,
		outputVat: 12,
		netAmount: 112,
	}
	const auditAccess = {
		companyId: receipt.companyId,
		invoiceId: 81,
		documentId: "fa621c2b-4383-4d52-9898-5eb5d55a9e32",
	}
	const readIssuedInvoice = jest.fn().mockResolvedValue({
		companyId: receipt.companyId,
		documentNumber: receipt.documentNo,
		snapshot: { version: 1, receipt, postingCosts: { journalEntryId: "private-journal-id" } },
		auditAccess,
	})
	const recordDocumentDelivery = jest.fn().mockResolvedValue(undefined)
	const controller = new InvoiceJsonController({
		readIssuedInvoice,
		recordDocumentDelivery,
	} as never)
	return {
		controller,
		readIssuedInvoice,
		recordDocumentDelivery,
		auditAccess,
		receipt,
		session: { user: { id: "actor" } } as never,
	}
}

it("downloads a versioned attachment using frozen invoice fields and excludes private snapshot metadata", async () => {
	const f = fixture()
	const file = await f.controller.download(f.session, "81")
	const chunks = []
	for await (const chunk of file.getStream()) chunks.push(chunk)
	const json = Buffer.concat(chunks).toString("utf8")
	expect(file.getHeaders()).toMatchObject({
		type: "application/json; charset=utf-8",
		disposition: 'attachment; filename="invoice-INV-000081.json"',
	})
	expect(JSON.parse(json)).toMatchObject({
		format: "quanby-issued-invoice",
		version: 1,
		birSubmission: false,
		invoice: { number: "INV-000081", date: "2026-12-06", kind: "Sales Invoice" },
		seller: { registeredName: "Sample Seller" },
		buyer: { registeredName: "Sample Buyer" },
		lines: [{ description: "Service fee", amount: 112 }],
		totals: { outputVat: 12, netAmount: 112 },
	})
	expect(json).not.toMatch(/private-|seller-local-id|postingCosts|bankReference/)
	expect(f.readIssuedInvoice).toHaveBeenCalledWith("actor", 81)
	expect(f.recordDocumentDelivery).toHaveBeenCalledWith(f.auditAccess, "json", Buffer.from(json))
})

it("denies an unauthenticated request before reading the archive", async () => {
	const f = fixture()
	await expect(f.controller.download(undefined, "81")).rejects.toMatchObject({ status: 401 })
	expect(f.readIssuedInvoice).not.toHaveBeenCalled()
})

it("returns the scoped not-found response for a denied archive", async () => {
	const f = fixture()
	f.readIssuedInvoice.mockRejectedValue(new NotFoundException("Document not found"))
	await expect(f.controller.download(f.session, "81")).rejects.toMatchObject({ status: 404 })
})

it("refuses a draft snapshot even when the archive lookup returns it", async () => {
	const f = fixture()
	f.receipt.isDraft = true
	await expect(f.controller.download(f.session, "81")).rejects.toMatchObject({ status: 409 })
	expect(f.recordDocumentDelivery).not.toHaveBeenCalled()
})

it("does not return an invoice export unless the audit record is available", async () => {
	const f = fixture()
	f.recordDocumentDelivery.mockRejectedValueOnce(new Error("audit unavailable"))
	await expect(f.controller.download(f.session, "81")).rejects.toThrow("audit unavailable")
})

async function fileBytes(file: StreamableFile) {
	const chunks = []
	for await (const chunk of file.getStream()) chunks.push(chunk)
	return Buffer.concat(chunks)
}

it("exports deterministic sales data and validates the actual downloaded bytes against the published JSON schema", async () => {
	const f = fixture()
	Object.assign(f.receipt, {
		transactionDate: "2026-12-05T18:00:00Z",
		withholdingTax: 2,
		totalAmountDue: 110,
		sellerBranchCode: "00001",
		ptuNo: "PTU-FIXTURE",
		eInvoicePermitNo: "PTI-FIXTURE",
		taxTreatment: "vatable",
	})
	const file = await f.controller.downloadSalesData(f.session, "81")
	const bytes = await fileBytes(file)
	const schema = await fileBytes(f.controller.downloadSalesDataSchema(f.session))
	expect(file.getHeaders()).toMatchObject({
		type: "application/json; charset=utf-8",
		disposition: 'attachment; filename="sales-data-INV-000081.json"',
	})
	expect(JSON.parse(bytes.toString())).toMatchObject({
		format: "quanby-invoice-sales-data",
		version: 1,
		birSubmission: false,
		source: {
			archiveDocumentId: f.auditAccess.documentId,
			snapshotSha256: expect.stringMatching(/^[a-f0-9]{64}$/),
		},
		invoice: { date: "2026-12-06", currency: "PHP", taxTreatment: "vatable", dueDate: null },
		seller: {
			branchCode: "00001",
			permitToUseNumber: "PTU-FIXTURE",
			electronicInvoicePermitNumber: "PTI-FIXTURE",
		},
		lines: [
			{
				quantity: "1.0000",
				unitPrice: "112.00",
				amount: "112.00",
				vatAmount: "12.00",
				taxType: null,
			},
		],
		totals: {
			outputVat: "12.00",
			withholdingTax: "2.00",
			totalAmountDue: "110.00",
			statutoryDiscountAmount: null,
		},
	})
	expect(bytes.toString()).not.toMatch(/private-|seller-local-id|postingCosts|bankReference/)
	expect(await fileBytes(await f.controller.downloadSalesData(f.session, "81"))).toEqual(bytes)
	expect(f.recordDocumentDelivery).toHaveBeenCalledWith(
		f.auditAccess,
		"json",
		bytes,
		"quanby-invoice-sales-data-v1"
	)

	const tmp = mkdtempSync(join(tmpdir(), "quanby-sales-json-"))
	try {
		const schemaPath = join(tmp, "schema.json")
		const payloadPath = join(tmp, "invoice.json")
		writeFileSync(schemaPath, schema)
		writeFileSync(payloadPath, bytes)
		const result = spawnSync(
			process.execPath,
			[
				resolve(__dirname, "../../../../../scripts/bir-eis-json-validate.mjs"),
				"--schema",
				schemaPath,
				"--schema-sha256",
				createHash("sha256").update(schema).digest("hex"),
				"--payload",
				payloadPath,
			],
			{ encoding: "utf8", timeout: 10_000 }
		)
		expect(JSON.parse(result.stdout)).toMatchObject({ valid: true })
		expect(result.status).toBe(0)
	} finally {
		rmSync(tmp, { recursive: true, force: true })
	}
})

it.each([
	["invalid date", { transactionDate: "2026-02-30" }, "INVOICE_SALES_DATA_FIELDS"],
	["missing seller address", { sellerAddress: " " }, "INVOICE_SALES_DATA_FIELDS"],
	["unsafe amount", { grossAmount: 112.001 }, "INVOICE_SALES_DATA_PRECISION"],
	["net mismatch", { netAmount: 111 }, "INVOICE_SALES_DATA_TOTALS"],
	["VAT mismatch", { outputVat: 11 }, "INVOICE_SALES_DATA_TOTALS"],
	["amount due mismatch", { withholdingTax: 2, totalAmountDue: 112 }, "INVOICE_SALES_DATA_TOTALS"],
	["paper invoice", { isElectronicInvoice: false }, "INVOICE_SALES_DATA_SOURCE"],
])("refuses sales data for %s before auditing", async (_label, fields, code) => {
	const f = fixture()
	Object.assign(f.receipt, fields)
	await expect(f.controller.downloadSalesData(f.session, "81")).rejects.toMatchObject({
		status: 409,
		response: { code },
	})
	expect(f.recordDocumentDelivery).not.toHaveBeenCalled()
})

it("uses the existing archive permissions and requires an audit before serving sales data", async () => {
	const f = fixture()
	await expect(f.controller.downloadSalesData(undefined, "81")).rejects.toMatchObject({
		status: 401,
	})
	expect(f.readIssuedInvoice).not.toHaveBeenCalled()
	f.readIssuedInvoice.mockRejectedValueOnce(new NotFoundException("Document not found"))
	await expect(f.controller.downloadSalesData(f.session, "81")).rejects.toMatchObject({
		status: 404,
	})
	f.recordDocumentDelivery.mockRejectedValueOnce(new Error("audit unavailable"))
	await expect(f.controller.downloadSalesData(f.session, "81")).rejects.toThrow("audit unavailable")
})

function casFixture() {
	const f = fixture()
	const source = {
		version: 1,
		profile: "issued-invoice-sales-reporting-v1",
		invoice: {
			id: f.auditAccess.invoiceId,
			companyId: f.auditAccess.companyId,
			documentNo: f.receipt.documentNo,
			documentType: "sales_invoice",
			transactionDate: "2026-12-05T18:00:00.000Z",
			sellerVatRegistrationType: "vat",
			netAmount: "112.00",
			outputVatAmount: "12.00",
			vatableAmount: "100.00",
			vatExemptAmount: "0.00",
			zeroRatedAmount: "0.00",
			withholdingTax: "2.00",
		},
		seller: {
			tin: "123-456-789-00019",
			branchCode: "00019",
			registeredName: "Fixture Seller",
			businessName: "",
			email: "",
			address: "Branch address",
			ptuNo: "PTU-FIXTURE",
		},
		buyer: { tin: "", name: "Walk-in Customer", email: "", address: "" },
		lines: [
			{
				lineNo: 1,
				eisItemName: "Service",
				description: "Service fee",
				unit: "",
				quantity: "1.0000",
				taxType: "vatable",
				revenueAmount: "100.00",
				outputVatAmount: "12.00",
				eisNetBase: "120.00",
				eisNetDiscount: "20.00",
				eisDiscountCategory: "regular",
				eisTaxSales: "100.00",
			},
		],
	}
	f.readIssuedInvoice.mockResolvedValue({
		companyId: f.receipt.companyId,
		documentNumber: f.receipt.documentNo,
		snapshot: {
			version: 1,
			receipt: f.receipt,
			eisSource: source,
			postingCosts: { private: "private-ledger" },
		},
		auditAccess: f.auditAccess,
	})
	return { ...f, source }
}

it("downloads an audited CAS v2.2 preview from exact frozen facts with a local-only ID", async () => {
	const f = casFixture()
	const file = await f.controller.downloadEisPreview(f.session, "81")
	const bytes = await fileBytes(file)
	const parsed = JSON.parse(bytes.toString("utf8"))
	expect(file.getHeaders().disposition).toBe(
		'attachment; filename="bir-json-preview-INV-000081.json"'
	)
	expect(parsed).toMatchObject({
		format: "quanby-bir-cas-json-preview",
		birSubmission: false,
		previewCertificationId: "00QPREVW",
		workbook: {
			sheet: "1.e-invoice format-CAS_v2.2",
			sha256: "382bab55a540c4d536c6e52d00bf8414e553ca452c1ec08e82dca58ca3746c9c",
		},
		source: {
			archiveDocumentId: f.auditAccess.documentId,
			snapshotSha256: expect.stringMatching(/^[a-f0-9]{64}$/),
		},
		documents: [
			{
				CompInvoiceId: "INV-000081",
				IssueDtm: "20261206",
				EisUniqueId: expect.stringMatching(/^2026120600QPREVW[A-Z0-9]{8}$/),
				DocType: "01",
				TransClass: "01",
				CorrYN: "N",
				PtuNum: "PTU-FIXTURE",
				SellerInfo: { Tin: "123456789", BranchCd: "00019", RegAddr: "Branch address", Email: null },
				BuyerInfo: {
					Tin: "000000000",
					BranchCd: "00000",
					RegNm: "Walk-in Customer",
					RegAddr: null,
				},
				ItemList: [
					{
						Nm: "Service",
						Desc: "Service fee",
						Qty: 1,
						UnitCost: 120,
						SalesAmt: 120,
						RegDscntAmt: 20,
						NetSales: 100,
					},
				],
				TotNetSalesAftDisct: 100,
				VATAmt: 12,
				WithholdIncome: 2,
				NetAmtPay: 110,
			},
		],
	})
	expect(bytes.toString()).not.toMatch(/private-|seller-local-id|postingCosts/)
	expect(await fileBytes(await f.controller.downloadEisPreview(f.session, "81"))).toEqual(bytes)
	expect(f.recordDocumentDelivery).toHaveBeenCalledWith(
		f.auditAccess,
		"json",
		bytes,
		"bir-cas-v2.2-preview"
	)
})

it("keeps the issued invoice number and reconciles distinct tax-class previews without changing the archive", async () => {
	const f = casFixture()
	f.source.lines.push({
		...f.source.lines[0]!,
		lineNo: 2,
		taxType: "zero_rated",
		revenueAmount: "40.00",
		outputVatAmount: "0.00",
		eisNetBase: "40.00",
		eisNetDiscount: "0.00",
		eisTaxSales: "40.00",
	})
	Object.assign(f.source.invoice, {
		netAmount: "152.00",
		zeroRatedAmount: "40.00",
		withholdingTax: "0.00",
	})
	const original = structuredClone(f.source)
	const bytes = await fileBytes(await f.controller.downloadEisPreview(f.session, "81"))
	const { documents } = JSON.parse(bytes.toString())
	expect(documents).toMatchObject([
		{ CompInvoiceId: "INV-000081", TransClass: "01", NetAmtPay: 112 },
		{ CompInvoiceId: "INV-000081", TransClass: "02", NetAmtPay: 40 },
	])
	expect(documents[0].EisUniqueId).not.toBe(documents[1].EisUniqueId)
	expect(f.source).toEqual(original)
})

it.each([
	[
		"wrong scope",
		(f: ReturnType<typeof casFixture>) => {
			f.source.invoice.companyId = "wrong-company"
		},
		"BIR_CAS_SOURCE_REVIEW",
	],
	[
		"missing PTU",
		(f: ReturnType<typeof casFixture>) => {
			f.source.seller.ptuNo = ""
		},
		"BIR_CAS_FIELDS_REVIEW",
	],
	[
		"changed header total",
		(f: ReturnType<typeof casFixture>) => {
			f.source.invoice.netAmount = "111.00"
		},
		"BIR_CAS_TOTALS_REVIEW",
	],
	[
		"unsupported tax class",
		(f: ReturnType<typeof casFixture>) => {
			f.source.lines[0]!.taxType = "out_of_scope"
		},
		"BIR_CAS_TAX_CLASS_REVIEW",
	],
	[
		"fraction outside workbook precision",
		(f: ReturnType<typeof casFixture>) => {
			f.source.lines[0]!.quantity = "1.2220"
		},
		"BIR_CAS_AMOUNT_REVIEW",
	],
	[
		"unreconcilable unit cost",
		(f: ReturnType<typeof casFixture>) => {
			f.source.lines[0]!.quantity = "7.0000"
		},
		"BIR_CAS_UNIT_COST_REVIEW",
	],
])("blocks a CAS preview for %s before auditing", async (_title, mutate, code) => {
	const f = casFixture()
	mutate(f)
	await expect(f.controller.downloadEisPreview(f.session, "81")).rejects.toMatchObject({
		status: 409,
		response: { code },
	})
	expect(f.recordDocumentDelivery).not.toHaveBeenCalled()
})

it("denies an unauthenticated CAS preview and fails closed on audit errors", async () => {
	const f = casFixture()
	await expect(f.controller.downloadEisPreview(undefined, "81")).rejects.toMatchObject({
		status: 401,
	})
	expect(f.readIssuedInvoice).not.toHaveBeenCalled()
	f.recordDocumentDelivery.mockRejectedValueOnce(new Error("audit unavailable"))
	await expect(f.controller.downloadEisPreview(f.session, "81")).rejects.toThrow(
		"audit unavailable"
	)
})

it("downloads a CAS preview for a reconcilable older invoice and leaves the original archive intact", async () => {
	const f = fixture()
	Object.assign(f.receipt, {
		ptuNo: "PTU-ORIGINAL",
		sellerTin: "123-456-789-00000",
		sellerVatRegistrationType: "vat",
		sellerBranchCode: "00000",
		vatZeroRatedSales: 0,
		vatExemptSales: 0,
		withholdingTax: 0,
	})
	Object.assign(f.receipt.lineItems[0]!, {
		taxType: "vatable",
		vatInclusive: true,
		discountAmount: 0,
	})
	const response = await f.readIssuedInvoice("actor", 81)
	const original = structuredClone(response.snapshot)
	const bytes = await fileBytes(await f.controller.downloadEisPreview(f.session, "81"))
	expect(JSON.parse(bytes.toString())).toMatchObject({
		source: { legacyReconstruction: true },
		documents: [{ PtuNum: "PTU-ORIGINAL", NetAmtPay: 112, ItemList: [{ UnitCost: 100 }] }],
	})
	expect(response.snapshot).toEqual(original)
	Object.assign(response.snapshot, { eisSource: null })
	await expect(f.controller.downloadEisPreview(f.session, "81")).rejects.toMatchObject({
		status: 409,
		response: { code: "BIR_CAS_SOURCE_REVIEW" },
	})
})

it("downloads a single tax class as a standalone CAS JSON document", async () => {
	const f = casFixture()
	const file = await f.controller.downloadEisPreviewFiles(f.session, "81")
	const bytes = await fileBytes(file)
	const payload = JSON.parse(bytes.toString("utf8"))
	const preview = JSON.parse(
		(await fileBytes(await f.controller.downloadEisPreview(f.session, "81"))).toString()
	)
	expect(payload).toEqual(preview.documents[0])
	expect(birCasSalesInvoiceSchema.safeParse(payload).success).toBe(true)
	expect(file.getHeaders()).toMatchObject({
		type: "application/json; charset=utf-8",
		disposition: 'attachment; filename="bir-cas-preview-INV-000081.json"',
		length: bytes.length,
	})
	expect(f.recordDocumentDelivery).toHaveBeenCalledWith(
		f.auditAccess,
		"json",
		bytes,
		"bir-cas-v2.2-files-preview"
	)
})

it("keeps an eight-character control at the invoice endpoint's largest supported ID", async () => {
	const f = casFixture()
	const invoiceId = 2_147_483_647
	f.source.invoice.id = invoiceId
	f.auditAccess.invoiceId = invoiceId
	const file = await f.controller.downloadEisPreviewFiles(f.session, String(invoiceId))
	const bytes = await fileBytes(file)
	const payload = birCasSalesInvoiceSchema.parse(JSON.parse(bytes.toString("utf8")))
	expect(payload.EisUniqueId).toMatch(/^2026120600QPREVW[A-Z0-9]{8}$/)
	expect(payload.EisUniqueId).toHaveLength(24)
})

it("exports a non-VAT seller's percentage-tax sales and exempt sales as class 03 with zero VAT", async () => {
	const f = casFixture()
	Object.assign(f.source.invoice, {
		sellerVatRegistrationType: "non_vat",
		netAmount: "130.00",
		outputVatAmount: "0.00",
		vatableAmount: "0.00",
		vatExemptAmount: "130.00",
	})
	const line = f.source.lines[0]!
	Object.assign(line, { taxType: "non_vat", outputVatAmount: "0.00" })
	f.source.lines.push({
		...line,
		lineNo: 2,
		taxType: "vat_exempt",
		revenueAmount: "30.00",
		eisNetBase: "30.00",
		eisNetDiscount: "0.00",
		eisTaxSales: "30.00",
	})
	const original = structuredClone(f.source)
	const bytes = await fileBytes(await f.controller.downloadEisPreviewFiles(f.session, "81"))
	const payload = birCasSalesInvoiceSchema.parse(JSON.parse(bytes.toString("utf8")))
	expect(payload).toMatchObject({
		SellerInfo: { Type: "1" },
		TransClass: "03",
		TotNetSalesAftDisct: 130,
		VATAmt: 0,
		WithholdIncome: 2,
		WithholdBusPT: 0,
		NetAmtPay: 128,
	})
	expect(payload.ItemList).toHaveLength(2)
	expect(f.source).toEqual(original)
})

it("downloads three separate CAS files with the original invoice number and only each class's sales", async () => {
	const f = casFixture()
	Object.assign(f.source.invoice, {
		netAmount: "182.00",
		withholdingTax: "3.50",
		withholdingTaxAllocation: { vatable: "2.00", zero_rated: "1.00", vat_exempt: "0.50" },
		vatExemptAmount: "30.00",
		zeroRatedAmount: "40.00",
	})
	f.source.lines.push(
		{
			...f.source.lines[0]!,
			lineNo: 2,
			description: "Zero-rated sale",
			taxType: "zero_rated",
			revenueAmount: "40.00",
			outputVatAmount: "0.00",
			eisNetBase: "40.00",
			eisNetDiscount: "0.00",
			eisTaxSales: "40.00",
		},
		{
			...f.source.lines[0]!,
			lineNo: 3,
			description: "VAT-exempt sale",
			taxType: "vat_exempt",
			revenueAmount: "30.00",
			outputVatAmount: "0.00",
			eisNetBase: "30.00",
			eisNetDiscount: "0.00",
			eisTaxSales: "30.00",
		}
	)
	const file = await f.controller.downloadEisPreviewFiles(f.session, "81")
	const bytes = await fileBytes(file)
	expect(file.getHeaders()).toMatchObject({
		type: "application/zip",
		disposition: 'attachment; filename="bir-cas-preview-INV-000081.zip"',
		length: bytes.length,
	})
	const entries = unzipSync(bytes)
	expect(Object.keys(entries)).toEqual([
		"bir-cas-preview-INV-000081-01.json",
		"bir-cas-preview-INV-000081-02.json",
		"bir-cas-preview-INV-000081-03.json",
	])
	const payloads = Object.values(entries).map(entry =>
		birCasSalesInvoiceSchema.parse(JSON.parse(Buffer.from(entry).toString("utf8")))
	)
	expect(
		payloads.map(payload => ({
			invoice: payload.CompInvoiceId,
			taxClass: payload.TransClass,
			items: payload.ItemList.map(item => item.Desc),
			vat: payload.VATAmt,
			withholding: payload.WithholdIncome,
			payable: payload.NetAmtPay,
		}))
	).toEqual([
		{
			invoice: "INV-000081",
			taxClass: "01",
			items: ["Service fee"],
			vat: 12,
			withholding: 2,
			payable: 110,
		},
		{
			invoice: "INV-000081",
			taxClass: "02",
			items: ["Zero-rated sale"],
			vat: 0,
			withholding: 1,
			payable: 39,
		},
		{
			invoice: "INV-000081",
			taxClass: "03",
			items: ["VAT-exempt sale"],
			vat: 0,
			withholding: 0.5,
			payable: 29.5,
		},
	])
	expect(new Set(payloads.map(payload => payload.EisUniqueId)).size).toBe(3)
	expect(await fileBytes(await f.controller.downloadEisPreviewFiles(f.session, "81"))).toEqual(
		bytes
	)
	expect(f.recordDocumentDelivery).toHaveBeenCalledWith(
		f.auditAccess,
		"zip",
		bytes,
		"bir-cas-v2.2-files-preview"
	)
})

function mixedWithholdingFixture(allocation?: Record<string, string>) {
	const f = casFilesWithLineCounts(1, 1)
	Object.assign(f.source.invoice, {
		withholdingTax: "0.21",
		withholdingTaxAllocation: allocation,
	})
	return f
}

it("applies recorded mixed-tax withholding once and reconciles payable in the actual download", async () => {
	const f = mixedWithholdingFixture({ vatable: "0.07", zero_rated: "0.14" })
	const bytes = await fileBytes(await f.controller.downloadEisPreviewFiles(f.session, "81"))
	const payloads = Object.values(unzipSync(bytes)).map(value =>
		birCasSalesInvoiceSchema.parse(JSON.parse(Buffer.from(value).toString("utf8")))
	)
	expect(payloads.map(file => [file.TransClass, file.WithholdIncome, file.NetAmtPay])).toEqual([
		["01", 0.07, 1.05],
		["02", 0.14, 0.86],
	])
	expect(f.recordDocumentDelivery).toHaveBeenCalledTimes(1)
})

it.each<{ label: string; allocation?: Record<string, string>; total?: string }>([
	{ label: "missing allocation" },
	{ label: "mismatched sum", allocation: { vatable: "0.11", zero_rated: "0.11" } },
	{ label: "absent class", allocation: { vatable: "0.11", vat_exempt: "0.10" } },
	{ label: "allocation exceeds class revenue", allocation: { vatable: "1.01" }, total: "1.01" },
])("blocks mixed-tax CWT export when $label", async ({ allocation, total }) => {
	const f = mixedWithholdingFixture(allocation)
	if (total !== undefined) f.source.invoice.withholdingTax = total
	await expect(f.controller.downloadEisPreviewFiles(f.session, "81")).rejects.toMatchObject({
		status: 409,
		response: { code: "BIR_CAS_WITHHOLDING_REVIEW" },
	})
	expect(f.recordDocumentDelivery).not.toHaveBeenCalled()
})

it("requires current archive permission and an audit record before delivering CAS JSON files", async () => {
	const f = casFixture()
	await expect(f.controller.downloadEisPreviewFiles(undefined, "81")).rejects.toMatchObject({
		status: 401,
	})
	expect(f.readIssuedInvoice).not.toHaveBeenCalled()
	f.readIssuedInvoice.mockRejectedValueOnce(new NotFoundException("Document not found"))
	await expect(f.controller.downloadEisPreviewFiles(f.session, "81")).rejects.toMatchObject({
		status: 404,
	})
	expect(f.recordDocumentDelivery).not.toHaveBeenCalled()
	f.recordDocumentDelivery.mockRejectedValueOnce(new Error("audit unavailable"))
	await expect(f.controller.downloadEisPreviewFiles(f.session, "81")).rejects.toThrow(
		"audit unavailable"
	)
})

function casFilesWithLineCounts(vatableLines: number, zeroRatedLines: number) {
	const f = casFixture()
	const line = f.source.lines[0]!
	f.source.lines = Array.from({ length: vatableLines + zeroRatedLines }, (_, index) => {
		const vatable = index < vatableLines
		return {
			...line,
			lineNo: index + 1,
			taxType: vatable ? "vatable" : "zero_rated",
			revenueAmount: "1.00",
			outputVatAmount: vatable ? "0.12" : "0.00",
			eisNetBase: "1.00",
			eisNetDiscount: "0.00",
			eisTaxSales: "1.00",
		}
	})
	Object.assign(f.source.invoice, {
		netAmount: ((vatableLines * 112 + zeroRatedLines * 100) / 100).toFixed(2),
		outputVatAmount: ((vatableLines * 12) / 100).toFixed(2),
		vatableAmount: vatableLines.toFixed(2),
		zeroRatedAmount: zeroRatedLines.toFixed(2),
		withholdingTax: "0.00",
	})
	return f
}

it("preserves every item and the invoice totals in a CAS JSON file with 1,000 lines", async () => {
	const f = casFilesWithLineCounts(1000, 0)
	const file = await f.controller.downloadEisPreviewFiles(f.session, "81")
	const bytes = await fileBytes(file)
	const payload = birCasSalesInvoiceSchema.parse(JSON.parse(bytes.toString("utf8")))
	expect(payload.ItemList).toHaveLength(1000)
	expect(payload).toMatchObject({ TotNetSalesAftDisct: 1000, VATAmt: 120, NetAmtPay: 1120 })
	expect(f.recordDocumentDelivery).toHaveBeenCalledTimes(1)
})

it("downloads an invoice with 1,001 lines when no individual CAS JSON file exceeds 1,000", async () => {
	const f = casFilesWithLineCounts(1000, 1)
	const bytes = await fileBytes(await f.controller.downloadEisPreviewFiles(f.session, "81"))
	const documents = Object.values(unzipSync(bytes)).map(value =>
		birCasSalesInvoiceSchema.parse(JSON.parse(Buffer.from(value).toString("utf8")))
	)
	expect(
		documents.map(document => [
			document.CompInvoiceId,
			document.TransClass,
			document.ItemList.length,
		])
	).toEqual([
		["INV-000081", "01", 1000],
		["INV-000081", "02", 1],
	])
	expect(documents.reduce((total, document) => total + document.NetAmtPay, 0)).toBe(1121)
})

it("rejects a 1,001st item in the same CAS tax class before serving or auditing a download", async () => {
	const f = casFilesWithLineCounts(1001, 1)
	await expect(f.controller.downloadEisPreviewFiles(f.session, "81")).rejects.toMatchObject({
		status: 409,
		response: { code: "BIR_CAS_LINE_LIMIT_REVIEW" },
	})
	expect(f.recordDocumentDelivery).not.toHaveBeenCalled()
})
