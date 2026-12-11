import { z } from "zod"

import { EIS_MAX_LINE_ITEMS_PER_DOCUMENT } from "../bir-eis/eis-payload-limits"

export const BIR_CAS_WORKBOOK = {
	filename:
		"4_ANNEX B_EIS e-invoice JSON File format v2.1_9.26.26_BIR_Change Request (Sept 2026).xlsx",
	sha256: "382bab55a540c4d536c6e52d00bf8414e553ca452c1ec08e82dca58ca3746c9c",
	url: "https://eis-cert.bir.gov.ph/#/downloads/1331",
	sheet: "1.e-invoice format-CAS_v2.2",
} as const

export const BIR_CAS_PREVIEW_CERTIFICATION_ID = "00QPREVW"
export const BIR_CAS_CERTIFICATION_ID_PATTERN = /^[0-9]{8}$/
const casUniqueIdPattern = new RegExp(
	`^[0-9]{8}(?:[0-9]{8}|${BIR_CAS_PREVIEW_CERTIFICATION_ID})[A-Z0-9]{8}$`
)

export const casSourceTaxType = z.enum(["vatable", "zero_rated", "vat_exempt", "non_vat"])
export type CasSourceTaxType = z.infer<typeof casSourceTaxType>
const vatSellerClasses = { vatable: "01", zero_rated: "02", vat_exempt: "03" } as const

export function casTransactionClass(registration: string, type: CasSourceTaxType) {
	// Sections 109(CC) and 116 treat ordinary percentage-tax sales as exempt from VAT.
	// CAS class 03 describes VAT status; the saved line still records percentage-tax sales separately.
	if (registration === "non_vat") {
		return type === "non_vat" || type === "vat_exempt" ? "03" : null
	}
	if (registration !== "vat" || type === "non_vat") return null
	return vatSellerClasses[type]
}

const requiredText = (maxLength: number) => z.string().max(maxLength).regex(/\S/)
const optionalText = (maxLength: number) => z.string().max(maxLength).nullish()
const unusedIdentifier = z.literal("").nullish()
const tin = z.string().regex(/^[0-9]{9}$/)
const branch = z.string().regex(/^[0-9]{5}$/)

const invoiceDate = z
	.string()
	.regex(/^(?!0000)[0-9]{8}$/)
	.refine(value => {
		const year = value.slice(0, 4)
		const month = value.slice(4, 6)
		const day = value.slice(6, 8)
		return z.iso.date().safeParse(`${year}-${month}-${day}`).success
	}, "Use a valid calendar date in YYYYMMDD format.")

const optionalShippingDate = z.union([invoiceDate, z.literal("")]).nullish()

function hasExactHundredths(value: number) {
	const match = /^([0-9]+)(?:\.([0-9]{1,2}))?$/.exec(String(value))
	if (!match) return false
	const whole = BigInt(match[1]!)
	const fractional = BigInt((match[2] ?? "").padEnd(2, "0"))
	return whole * 100n + fractional <= BigInt(Number.MAX_SAFE_INTEGER)
}

const amount = z
	.number()
	.nonnegative()
	.refine(hasExactHundredths, "Use an exact amount with up to two decimal places.")
const quantity = z
	.number()
	.nonnegative()
	.refine(hasExactHundredths, "Use a quantity with up to two decimal places.")
	.refine(
		value => String(value).replace(".", "").length <= 12,
		"Use at most twelve quantity digits."
	)

const sellerInfo = z.strictObject({
	Tin: tin,
	BranchCd: branch,
	Type: z.enum(["0", "1"]),
	RegNm: requiredText(200),
	BusinessNm: optionalText(200),
	Email: optionalText(100),
	RegAddr: requiredText(300),
})

const buyerInfo = z.strictObject({
	Tin: tin,
	BranchCd: branch,
	RegNm: requiredText(200),
	BusinessNm: optionalText(200),
	Email: optionalText(100),
	RegAddr: optionalText(300),
	DevAddr: optionalText(300),
	AirNum: optionalText(50),
	AirNumDt: optionalShippingDate,
	LadNum: optionalText(50),
	LadNumDt: optionalShippingDate,
})

const lineItem = z.strictObject({
	Nm: requiredText(100),
	Desc: requiredText(100),
	Qty: quantity,
	Unit: optionalText(50),
	UnitCost: amount,
	SalesAmt: amount,
	RegDscntAmt: amount,
	SpeDscntAmt: amount,
	NetSales: amount,
})

const discounts = z.strictObject({
	ScAmt: amount,
	PwdAmt: amount,
	RegAmt: amount,
	SpeAmt: amount,
	Rmk2: optionalText(500),
})

const foreignCurrency = z.strictObject({
	Currency: z.string().regex(/^[A-Z]{3}$/),
	ConvRate: amount,
	ForexAmt: amount,
})

const transactionClass = z.enum(["01", "02", "03"])
export const BIR_CAS_MAX_SOURCE_LINE_ITEMS =
	transactionClass.options.length * EIS_MAX_LINE_ITEMS_PER_DOCUMENT

/** Ordinary CAS invoices and their local previews with the reserved review ID. */
export const birCasSalesInvoiceSchema = z
	.strictObject({
		CompInvoiceId: requiredText(50),
		IssueDtm: invoiceDate,
		EisUniqueId: z.string().regex(casUniqueIdPattern),
		DocType: z.literal("01"),
		TransClass: transactionClass,
		CorrYN: z.literal("N"),
		CorrectionCd: unusedIdentifier,
		PrevUniqueId: unusedIdentifier,
		Rmk1: optionalText(500),
		SellerInfo: sellerInfo,
		BuyerInfo: buyerInfo,
		ItemList: z.array(lineItem).min(1).max(EIS_MAX_LINE_ITEMS_PER_DOCUMENT),
		TotNetItemSales: amount,
		Discount: discounts,
		OtherTaxRev: amount,
		TotNetSalesAftDisct: amount,
		VATAmt: amount,
		WithholdIncome: amount,
		WithholdBusVAT: amount,
		WithholdBusPT: amount,
		OtherNonTaxCharge: amount,
		NetAmtPay: amount,
		ForCur: foreignCurrency.optional(),
		PtuNum: requiredText(50),
	})
	.refine(invoice => invoice.EisUniqueId.startsWith(invoice.IssueDtm), {
		message: "The EIS Unique ID must start with the issuance date.",
		path: ["EisUniqueId"],
	})

export type BirCasSalesInvoice = z.infer<typeof birCasSalesInvoiceSchema>

// This export describes the JSON structure. Run the runtime schema for exact decimal and date checks.
export const birCasSalesInvoiceJsonSchema = z.toJSONSchema(birCasSalesInvoiceSchema, {
	target: "draft-07",
})
