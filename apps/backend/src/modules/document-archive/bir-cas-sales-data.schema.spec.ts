import { birCasSalesInvoiceJsonSchema, birCasSalesInvoiceSchema } from "./bir-cas-sales-data.schema"

const item = {
	Nm: "Repair service",
	Desc: "Repair service",
	Qty: 1,
	UnitCost: 59.29,
	SalesAmt: 59.29,
	RegDscntAmt: 0,
	SpeDscntAmt: 0,
	NetSales: 59.29,
}

const invoice = {
	CompInvoiceId: "INV-20261209-0001",
	IssueDtm: "20261209",
	EisUniqueId: "20261209200000010000020A",
	DocType: "01",
	TransClass: "01",
	CorrYN: "N",
	SellerInfo: {
		Tin: "123456789",
		BranchCd: "00000",
		Type: "0",
		RegNm: "Seller",
		RegAddr: "Makati",
	},
	BuyerInfo: { Tin: "000000000", BranchCd: "00000", RegNm: "Walk-in" },
	ItemList: [item],
	TotNetItemSales: 59.29,
	Discount: { ScAmt: 0, PwdAmt: 0, RegAmt: 0, SpeAmt: 0 },
	OtherTaxRev: 0,
	TotNetSalesAftDisct: 59.29,
	VATAmt: 7.11,
	WithholdIncome: 0,
	WithholdBusVAT: 0,
	WithholdBusPT: 0,
	OtherNonTaxCharge: 0,
	NetAmtPay: 66.4,
	PtuNum: "AC-0001",
}

describe("BIR workbook CAS sales invoice profile", () => {
	it("accepts exact decimal numbers and the prescribed buyer identifier for an unregistered buyer", () => {
		expect(birCasSalesInvoiceSchema.parse(invoice)).toEqual(invoice)
		expect(
			birCasSalesInvoiceSchema.safeParse({ ...invoice, ItemList: Array(1_000).fill(item) }).success
		).toBe(true)
	})

	it.each([
		["an impossible issue date", { IssueDtm: "20260229", EisUniqueId: "20260229200000010000020A" }],
		["an EIS ID dated differently", { EisUniqueId: "20261210200000010000020A" }],
		["letters in the certification segment", { EisUniqueId: "2026120920146IT40000020A" }],
		["a fractional cent", { NetAmtPay: 66.401 }],
		["a three-decimal quantity", { ItemList: [{ ...item, Qty: 1.001 }] }],
		["over a thousand lines", { ItemList: Array(1_001).fill(item) }],
		["an over-length item description", { ItemList: [{ ...item, Desc: "A".repeat(101) }] }],
		["a buyer with an empty TIN", { BuyerInfo: { ...invoice.BuyerInfo, Tin: "" } }],
		["a populated correction code for an ordinary invoice", { CorrectionCd: "01" }],
		["an unsupported document class", { DocType: "03" }],
		["a Quanby-only property", { InvoicePreview: true }],
	])("rejects %s", (_name, change) => {
		expect(birCasSalesInvoiceSchema.safeParse({ ...invoice, ...change }).success).toBe(false)
	})

	it("publishes the payload structure as JSON Schema", () => {
		expect(birCasSalesInvoiceJsonSchema).toMatchObject({
			$schema: "http://json-schema.org/draft-07/schema#",
			additionalProperties: false,
			properties: {
				CompInvoiceId: { maxLength: 50 },
				ItemList: { minItems: 1, maxItems: 1_000 },
			},
		})
	})
})
