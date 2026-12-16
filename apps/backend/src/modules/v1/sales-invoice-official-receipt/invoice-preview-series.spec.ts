import { PgDialect } from "drizzle-orm/pg-core"

import { forgetSchemaCapability } from "@repo/db/schema-capability"

import { loadSystemProviderProfile } from "@/common/provider/system-provider-profile"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@/common/provider/system-provider-profile", () => ({
	loadSystemProviderProfile: jest.fn(),
}))

const company = {
	legalName: "Seller",
	tradeName: "Seller",
	tin: "123456789",
	businessAddress: "Address",
	ptuAccreditationNo: "COMPANY-PTU",
	invoiceNumberDigits: 8,
}
const companyRow = {
	id: 1,
	documentType: "sales_invoice",
	prefix: "",
	startNo: 1,
	nextNo: 5,
	endNo: 500,
	isPrimary: true,
	isActive: true,
	status: "active",
	looseLeafPermitNo: "LL-1",
	looseLeafPermitIssuedAt: "2026-01-05",
}
const branchRow = {
	id: 9,
	branch_code: "00001",
	document_type: "sales_invoice",
	prefix: "BR1-",
	start_no: 1,
	next_no: 4,
	end_no: 900,
	is_active: true,
	ptu_no: "BRANCH-PTU",
}

function fixture(invoice: Record<string, unknown>, savedCode: string | null) {
	const service: any = Object.create(SalesInvoiceOfficialReceiptService.prototype)
	service.get = jest.fn().mockResolvedValue({
		id: 45,
		companyId: "company-a",
		documentType: "sales_invoice",
		recordOrigin: "system_issued",
		netAmount: "0",
		payments: [],
		lineItems: [],
		...invoice,
	})
	service.getCompany = jest.fn().mockResolvedValue(company)
	service.getBranch = jest.fn().mockResolvedValue({ id: 7, code: "001", isHeadOffice: false })
	service.registeredInvoiceSellerIdentity = jest.fn().mockResolvedValue({})
	service.invoicePrintExtras = jest.fn().mockResolvedValue({})
	const execute = jest.fn(async query => {
		const { sql } = new PgDialect().sqlToQuery(query)
		if (sql.includes("FROM branch_document_series")) return [{ series: branchRow }]
		if (sql.includes("series_branch_code"))
			return [
				{
					savedCode,
					branch: invoice.branchId
						? { id: 7, code: "001", series_code: "001", is_head_office: false }
						: null,
				},
			]
		return []
	})
	const select = jest
		.fn()
		.mockReturnValueOnce({ from: () => ({ where: async () => [] }) })
		.mockReturnValueOnce({ from: () => ({ where: async () => [companyRow] }) })
	service.db = { select, execute }
	forgetSchemaCapability(service.db)
	;(loadSystemProviderProfile as jest.Mock).mockResolvedValue({})
	return service
}

const draft = {
	status: "draft",
	primaryDocumentNo: "Draft",
	invoiceNo: null,
	receiptNo: "Draft",
}

describe("RON-421: the preview names the same series as the saved PDF", () => {
	it("a draft without a number shows the head office series it will use", async () => {
		const preview = await fixture({ ...draft, branchId: null }, "000").preview(45)
		expect(preview).toMatchObject({
			receiptNo: "",
			approvedInclusiveSeries: "00000001 to 00000500",
			looseLeafPermitIssuedAt: "2026-01-05",
		})
	})
	it.each([
		["draft", { ...draft, branchId: 7 }],
		[
			"posted",
			{
				status: "posted",
				branchId: 7,
				primaryDocumentNo: "BR1-00000003",
				invoiceNo: "BR1-00000003",
				receiptNo: "001-BR1-00000003",
			},
		],
	])("a %s branch invoice shows its branch's own series", async (_label, invoice) => {
		const service = fixture(invoice, "001")
		expect(await service.preview(45)).toMatchObject({
			approvedInclusiveSeries: "BR1-00000001 to BR1-00000900",
			permitToUseNo: "BRANCH-PTU",
			looseLeafPermitNo: "",
			looseLeafPermitIssuedAt: null,
		})
		// The branch row's id is not an id of the company series table.
		expect(service.invoicePrintExtras).toHaveBeenCalledWith("company-a", 45, null)
	})
	it("a branch number is not matched to the head office range", async () => {
		const service = fixture(
			{
				status: "posted",
				branchId: 7,
				primaryDocumentNo: "00000003",
				invoiceNo: "00000003",
				receiptNo: "001-00000003",
			},
			"001"
		)
		expect((await service.preview(45)).approvedInclusiveSeries).toBe("-")
	})
})
