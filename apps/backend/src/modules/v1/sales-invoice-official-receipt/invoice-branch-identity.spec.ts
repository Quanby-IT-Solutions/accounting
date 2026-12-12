import { PgDialect } from "drizzle-orm/pg-core"

import { DEFAULT_RECEIPT_TEMPLATE } from "@repo/contracts/receipt-template"

import { loadSystemProviderProfile } from "@/common/provider/system-provider-profile"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/common/audit/record-workspace-audit", () => ({
	recordWorkspaceAudit: jest.fn(async () => 1),
}))
jest.mock("@/common/provider/system-provider-profile", () => ({
	loadSystemProviderProfile: jest.fn(async () => ({})),
}))
jest.mock(
	"./qlegal-invoice-pdf.js",
	() => ({
		buildInvoicePdfHtml: jest.fn(async (receipt, template) =>
			JSON.stringify({ receipt, template })
		),
		renderInvoicePdf: jest.fn(async (receipt, template) =>
			Buffer.from(JSON.stringify({ receipt, template }))
		),
		qlegalReceiptPreview: jest.fn((invoice, preview) => ({
			companyId: invoice.companyId,
			documentNo: invoice.invoiceNo,
			sellerAddress: preview.registeredAddress,
			sellerBranchCode: preview.branchCode,
		})),
	}),
	{ virtual: true }
)

function fixture(
	branchFields: Record<string, unknown> = {},
	invoiceFields: Record<string, unknown> = {}
) {
	const service: any = Object.create(SalesInvoiceOfficialReceiptService.prototype)
	const branch = {
		id: 2,
		companyId: "company",
		name: "Registered branch",
		address: "22 Branch Street",
		code: "00002",
		seriesCode: "002",
		isHeadOffice: false,
		tinBranchSuffix: "09876",
		hasRegisteredSuffix: true,
		hasSeriesCode: true,
		...branchFields,
	}
	const invoice = {
		id: 5,
		companyId: "company",
		branchId: 2,
		terminalId: null,
		customerId: null,
		invoiceNo: "B-000005",
		receiptNo: "B-000005",
		primaryDocumentNo: "B-000005",
		documentType: "sales_invoice",
		status: "draft",
		payments: [],
		lineItems: [],
		...invoiceFields,
	}
	service.get = jest.fn(async () => invoice)
	service.getBranch = jest.fn(async () => branch)
	service.getCompany = jest.fn(async () => ({
		legalName: "Company Legal Name",
		tradeName: "Company",
		tin: "123456789",
		businessAddress: "1 Head Office Road",
		branchCode: "00000",
		businessTaxRegime: "vat",
	}))
	const queries: string[] = []
	service.db = {
		execute: jest.fn(async (statement: any) => {
			const query = new PgDialect().sqlToQuery(statement)
			queries.push(query.sql)
			if (query.sql.includes("FROM branches branch")) return { rows: [branch] }
			return { rows: [] }
		}),
		select: () => ({ from: () => ({ where: async () => [] }) }),
	}
	jest.mocked(loadSystemProviderProfile).mockResolvedValue({} as never)
	return { service, invoice, branch, queries }
}

describe("raw draft PDF seller identity", () => {
	it.each(["vat", "non_vat", "unconfigured"])(
		"uses the effective company's %s tax registration",
		async businessTaxRegime => {
			const { service } = fixture()
			service.assertDraftBranchAccess = jest.fn().mockResolvedValue(2)
			service.getCompany.mockResolvedValue({ ...(await service.getCompany()), businessTaxRegime })
			await expect(service.draftSellerIdentity("company", "2", "actor")).resolves.toMatchObject({
				sellerVatRegistrationType: businessTaxRegime,
			})
		}
	)

	it.each(["876", "9876", "09876"])(
		"resolves the authenticated company and registered branch suffix %s",
		async suffix => {
			const { service } = fixture({ tinBranchSuffix: suffix })
			service.assertDraftBranchAccess = jest.fn().mockResolvedValue(2)
			await expect(service.draftSellerIdentity("company", "2", "actor")).resolves.toEqual({
				branchId: "2",
				branchName: "Registered branch",
				branchAddress: "22 Branch Street",
				sellerRegisteredName: "Company Legal Name",
				sellerTradeName: "Company",
				sellerTin: `123-456-789-${suffix.padStart(5, "0")}`,
				sellerVatRegistrationType: "vat",
				sellerAddress: "22 Branch Street",
				sellerBranchCode: suffix.padStart(5, "0"),
			})
			expect(service.assertDraftBranchAccess).toHaveBeenCalledWith("company", "2", "actor")
			expect(service.getCompany).toHaveBeenCalledWith("company")
			expect(service.get).not.toHaveBeenCalled()
			const queries = service.db.execute.mock.calls.map(([statement]: [any]) =>
				new PgDialect().sqlToQuery(statement)
			)
			expect(queries).toHaveLength(1)
			expect(queries[0].params).toEqual(["company", 2])
		}
	)

	it("uses the canonical workspace branch returned by authorization", async () => {
		const { service } = fixture()
		service.assertDraftBranchAccess = jest.fn().mockResolvedValue(2)
		await expect(service.draftSellerIdentity("company", "", "actor")).resolves.toMatchObject({
			branchId: "2",
			sellerAddress: "22 Branch Street",
		})
	})

	it("stops before reading seller identity when branch or company scope is denied", async () => {
		const { service } = fixture()
		service.assertDraftBranchAccess = jest.fn().mockRejectedValue(new Error("Scope denied"))
		await expect(service.draftSellerIdentity("other-company", "2", "actor")).rejects.toThrow(
			"Scope denied"
		)
		expect(service.getCompany).not.toHaveBeenCalled()
		expect(service.db.execute).not.toHaveBeenCalled()
	})

	it.each([
		{ address: "" },
		{ address: "  " },
		{ tinBranchSuffix: null },
		{ tinBranchSuffix: "002-" },
	])("rejects incomplete non-head-office identity %j", async fields => {
		const { service } = fixture(fields)
		service.assertDraftBranchAccess = jest.fn().mockResolvedValue(2)
		await expect(service.draftSellerIdentity("company", "2", "actor")).rejects.toThrow(
			"Complete the issuing branch's registered address and TIN branch suffix"
		)
	})

	it("retains the registered head-office suffix and company address fallback", async () => {
		const { service } = fixture({
			address: "",
			isHeadOffice: true,
			seriesCode: "000",
			tinBranchSuffix: "12345",
		})
		service.assertDraftBranchAccess = jest.fn().mockResolvedValue(2)
		await expect(service.draftSellerIdentity("company", "2", "actor")).resolves.toMatchObject({
			sellerAddress: "1 Head Office Road",
			sellerTin: "123-456-789-12345",
			sellerBranchCode: "12345",
		})
	})
})

describe("live invoice issuing branch identity", () => {
	it("preserves the invoice's recorded VAT registration when company settings change", async () => {
		const { service } = fixture({}, { sellerVatRegistrationType: "non_vat" })
		await expect(service.preview(5)).resolves.toMatchObject({
			sellerVatRegistrationType: "non_vat",
			registeredAddress: "22 Branch Street",
		})
	})

	it.each(["876", "9876", "09876"])(
		"uses the selected registered address and explicit suffix %s",
		async suffix => {
			const { service, queries } = fixture({ tinBranchSuffix: suffix })
			await expect(service.preview(5)).resolves.toMatchObject({
				taxpayerName: "Company Legal Name",
				tin: `123-456-789-${suffix.padStart(5, "0")}`,
				registeredAddress: "22 Branch Street",
				branchAddress: "22 Branch Street",
				branchCode: suffix.padStart(5, "0"),
			})
			expect(
				queries.some(
					query =>
						query.includes("FROM sales_invoice invoice") && query.includes("series_branch_code")
				)
			).toBe(false)
		}
	)

	it.each([
		{ address: "" },
		{ address: "  " },
		{ tinBranchSuffix: null },
		{ tinBranchSuffix: "002-" },
	])("does not substitute head office identity for incomplete branch facts %j", async fields => {
		const { service } = fixture(fields)
		await expect(service.preview(5)).rejects.toThrow(
			"Complete the issuing branch's registered address and TIN branch suffix"
		)
	})

	it("allows a legitimate head-office address fallback without treating its registered suffix as its series code", async () => {
		const { service } = fixture({
			address: "",
			isHeadOffice: true,
			seriesCode: "000",
			tinBranchSuffix: "12345",
		})
		await expect(service.preview(5)).resolves.toMatchObject({
			registeredAddress: "1 Head Office Road",
			branchAddress: "1 Head Office Road",
			branchCode: "12345",
		})
	})

	it("never derives a registered suffix from the internal branch series code", async () => {
		const { service } = fixture({ seriesCode: "002", tinBranchSuffix: null, code: "00002" })
		await expect(service.preview(5)).rejects.toThrow("TIN branch suffix")
	})

	it.each(["123456789-00000", "123-456-789-000", "12345678900000"])(
		"keeps the company base TIN without appending a second suffix to %s",
		async tin => {
			const { service } = fixture()
			service.getCompany.mockResolvedValue({ ...(await service.getCompany()), tin })
			await expect(service.preview(5)).resolves.toMatchObject({
				tin: "123-456-789-09876",
				branchCode: "09876",
			})
		}
	)

	it("accepts an explicit legacy five-digit TIN field only while both new identity columns are absent", async () => {
		const { service } = fixture({
			code: "01234",
			seriesCode: null,
			tinBranchSuffix: null,
			hasRegisteredSuffix: false,
			hasSeriesCode: false,
		})
		await expect(service.preview(5)).resolves.toMatchObject({ branchCode: "01234" })
	})

	it("does not reuse a legacy code once the new series column exists", async () => {
		const { service } = fixture({
			code: "01234",
			seriesCode: null,
			tinBranchSuffix: null,
			hasRegisteredSuffix: false,
			hasSeriesCode: true,
		})
		await expect(service.preview(5)).rejects.toThrow("TIN branch suffix")
	})

	it("does not treat a zero TIN suffix as a head-office designation", async () => {
		const { service } = fixture({
			address: "",
			code: "00000",
			seriesCode: null,
			tinBranchSuffix: "00000",
		})
		await expect(service.preview(5)).rejects.toThrow("Complete the issuing branch")
	})
})

describe("buyer invoice copies", () => {
	function issuedFixture() {
		const f = fixture({}, { status: "posted" })
		const receipt = Object.freeze({
			companyId: "company",
			documentNo: "B-000005",
			sellerAddress: "Address captured at issue",
			sellerBranchCode: "09876",
			branchId: "2",
			terminalId: "",
			customerName: "Buyer",
			transactionDate: "2026-12-02",
			salesType: "credit",
			description: "Sale",
			quantity: 1,
			unitPrice: 100,
			grossAmount: 100,
			discountAmount: 0,
			vatableSales: 0,
			outputVat: 0,
			netAmount: 100,
		})
		const template = Object.freeze({
			...DEFAULT_RECEIPT_TEMPLATE,
			sellerAddress: "Saved template address",
		})
		f.service.db.execute.mockResolvedValue({ rows: [{ snapshot: { receipt, template } }] })
		f.service.buyerLink = jest.fn(async () => ({
			companyId: "company",
			salesInvoiceId: 5,
			expiresAt: new Date("2027-01-01T00:00:00Z"),
		}))
		f.service.preview = jest.fn(async () => {
			throw new Error("Current branch facts must not replace issued identity")
		})
		return { ...f, receipt, template }
	}

	it.each(["publicBuyerInvoice", "publicBuyerInvoicePdf"])(
		"%s renders the frozen issued identity after branch settings change",
		async method => {
			const f = issuedFixture()
			const result = await f.service[method]("buyer-token")
			const rendered =
				method === "publicBuyerInvoice"
					? JSON.parse(result.html)
					: JSON.parse(Buffer.from(result.pdfBase64, "base64").toString())
			expect(rendered.receipt).toEqual(f.receipt)
			expect(rendered.template).toEqual(f.template)
			expect(f.service.preview).not.toHaveBeenCalled()
			const sql = new PgDialect().sqlToQuery(f.service.db.execute.mock.calls[0][0])
			expect(sql.sql).toContain("event IN ('invoice_posted', 'invoice_qr_updated')")
			expect(sql.sql).toContain("company_id =")
			expect(sql.params).toContain("company")
			expect(sql.sql).not.toMatch(/UPDATE|INSERT/)
		}
	)

	it("refuses a corrupt archive with another company's identity", async () => {
		const f = issuedFixture()
		f.service.db.execute.mockResolvedValue({
			rows: [{ snapshot: { receipt: { ...f.receipt, companyId: "other" }, template: f.template } }],
		})
		await expect(f.service.publicBuyerInvoice("buyer-token")).rejects.toThrow("archive review")
		expect(f.service.preview).not.toHaveBeenCalled()
	})

	it("does not deliver a draft-marked snapshot as the issued buyer copy", async () => {
		const f = issuedFixture()
		f.service.db.execute.mockResolvedValue({
			rows: [{ snapshot: { receipt: { ...f.receipt, isDraft: true }, template: f.template } }],
		})
		await expect(f.service.publicBuyerInvoice("buyer-token")).rejects.toThrow("archive review")
		expect(f.service.preview).not.toHaveBeenCalled()
	})

	it("uses strict live branch validation only when no issued snapshot exists", async () => {
		const f = fixture({ address: "" }, { status: "posted" })
		f.service.buyerLink = jest.fn(async () => ({
			companyId: "company",
			salesInvoiceId: 5,
			expiresAt: new Date("2027-01-01T00:00:00Z"),
		}))
		await expect(f.service.publicBuyerInvoice("buyer-token")).rejects.toThrow(
			"Complete the issuing branch"
		)
	})
})
