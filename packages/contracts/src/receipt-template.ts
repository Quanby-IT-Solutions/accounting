import type { InvoiceCalculatedBenefit } from "./invoice-calculation.js"
import { invoiceDocumentQrMarkup } from "./invoice-document-qr.js"
import type { VatOnLocalSalesSummary } from "./modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema.js"
import type { StatutoryCategoryCode } from "./statutory-benefits.js"

export type SellerVatRegistrationType = "vat" | "non_vat" | "unconfigured"
export type ReceiptTaxTreatment =
	"vatable" | "vat_exempt" | "zero_rated" | "non_vat" | "out_of_scope" | "mixed"

export const BENEFICIARY_ID_TYPES = [
	"senior_citizen",
	"pwd",
	"national_athlete_coach",
	"solo_parent",
	"medal_of_valor_awardee",
	"medal_of_valor_dependent",
] as const
export type BeneficiaryIdType = (typeof BENEFICIARY_ID_TYPES)[number]

/** ID wording follows the recorded category, never an identifier's prefix. */
export function getBeneficiaryIdLabel(type?: string | null): string {
	switch (type) {
		case "senior_citizen":
			return "OSCA or SC ID No."
		case "pwd":
			return "PWD ID No."
		case "national_athlete_coach":
			return "Philippine National Sports Team (PNSTM) Identification Card No."
		case "solo_parent":
			return "Solo Parent Identification Card No."
		case "medal_of_valor_awardee":
			return "MOV ID No."
		case "medal_of_valor_dependent":
			return "MOV Dependent ID No."
		default:
			return "Beneficiary ID No."
	}
}

/** Server-calculated benefit facts captured when an invoice is created or edited. */
export type StatutoryDiscountBreakdownRow = {
	lineNo: number
	description: string
	discountRate: string | null
	discountBase: string
	discountAmount: string
	vatExemptionRate: string | null
	vatExemptionAmount: string
	policyCode?: StatutoryCategoryCode
	policyVersion?: string
	beneficiaryType?: BeneficiaryIdType
	categoryCodes?: StatutoryCategoryCode[]
	capEligibleAmount?: string
	lpgKilograms?: string
	keroseneLitres?: string
} & Partial<InvoiceCalculatedBenefit>

export function formatInvoiceDiscountRate(rate?: string | number | null): string {
	if (rate === undefined || rate === null || String(rate).trim() === "") return "Rate not recorded"
	const value = Number(rate)
	if (!Number.isFinite(value) || value === 0 || Math.abs(value) > 1) return "Rate not recorded"
	return `${(value * 100).toLocaleString("en-PH", { maximumFractionDigits: 4 })}%`
}

export const SUPPLEMENTARY_DOCUMENT_INPUT_TAX_NOTICE =
	"THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX"

/** Rate implied by the saved price and discount, only when it divides exactly. */
function exactRecordedPercent(discount: bigint, base: bigint): string | undefined {
	if (base <= 0n || discount <= 0n || discount > base) return undefined
	const scaled = discount * 10_000n
	if (scaled % base !== 0n) return undefined
	const hundredths = scaled / base
	if (hundredths <= 0n || hundredths > 10_000n) return undefined
	const whole = hundredths / 100n
	const fraction = hundredths % 100n
	if (fraction === 0n) return `${whole}%`
	return `${whole}.${String(fraction).padStart(2, "0").replace(/0+$/, "")}%`
}

function isRecordedZero(value: string | number | null | undefined) {
	return typeof value === "number"
		? Number.isFinite(value) && value === 0
		: typeof value === "string" && /^0+(?:\.0+)?$/.test(value.trim())
}

function recordedMoneyCents(value: string | number | null | undefined): bigint | undefined {
	if (typeof value !== "string" && typeof value !== "number") return undefined
	if (typeof value === "number" && !Number.isFinite(value)) return undefined
	const match = /^(\d+)(?:\.(\d+))?$/.exec(String(value).trim())
	if (!match) return undefined
	const fraction = match[2] ?? ""
	if (/[1-9]/.test(fraction.slice(2))) return undefined
	return BigInt(match[1]!) * 100n + BigInt(fraction.slice(0, 2).padEnd(2, "0"))
}

/** Programme wording requires recorded policy evidence, never a legacy 5% rate alone. */
function isRecordedBnpcDiscount(row: StatutoryDiscountBreakdownRow): boolean {
	const eligible = recordedMoneyCents(row.capEligibleAmount)
	const discount = recordedMoneyCents(row.discountAmount)
	return (
		["bnpc_general_5", "bnpc_lpg_5", "bnpc_kerosene_5"].includes(row.policyCode ?? "") &&
		row.policyVersion === "2026-11-28" &&
		(row.beneficiaryType === "senior_citizen" || row.beneficiaryType === "pwd") &&
		row.discountBasis === "retail_price" &&
		row.vatTreatment === "discounted_vat" &&
		isRecordedZero(row.vatExemptionAmount) &&
		Number(row.discountRate) === 0.05 &&
		eligible !== undefined &&
		eligible > 0n &&
		eligible <= 250_000n &&
		eligible === recordedMoneyCents(row.discountBase) &&
		eligible === recordedMoneyCents(row.eligibleGrossAmount) &&
		discount !== undefined &&
		discount > 0n &&
		discount <= 12_500n
	)
}

function isRecordedQualifiedPromotion(row: StatutoryDiscountBreakdownRow) {
	const base = recordedMoneyCents(row.discountBase)
	const amount = recordedMoneyCents(row.discountAmount)
	const coveredScPwd =
		row.policyCode === "sc_pwd_20" &&
		(row.beneficiaryType === "senior_citizen" || row.beneficiaryType === "pwd") &&
		Number(row.statutoryDiscountRate) === 0.2
	const coveredSoloParent =
		row.policyCode === "solo_parent_child_goods_10" &&
		row.beneficiaryType === "solo_parent" &&
		Number(row.statutoryDiscountRate) === 0.1
	return (
		(coveredScPwd || coveredSoloParent) &&
		row.policyVersion === "2026-11-28" &&
		row.discountSource === "regular_promotion" &&
		row.discountRate === null &&
		row.discountBasis === "net_of_vat" &&
		row.vatTreatment === "exempt" &&
		isRecordedZero(row.outputVat) &&
		recordedMoneyCents(row.vatExemptionAmount) !== undefined &&
		recordedMoneyCents(row.vatExemptionAmount) === recordedMoneyCents(row.lessVat) &&
		base !== undefined &&
		base > 0n &&
		base === recordedMoneyCents(row.amountNetOfVat) &&
		amount !== undefined &&
		amount > 0n &&
		amount <= base
	)
}

function recordedDiscountProgramme(row: StatutoryDiscountBreakdownRow) {
	if (isRecordedBnpcDiscount(row))
		return { heading: "BNPC 5% SPECIAL DISCOUNT", label: "BNPC discount" }
	if (isRecordedQualifiedPromotion(row)) {
		const beneficiary = row.beneficiaryType === "solo_parent" ? "SOLO PARENT" : "SC/PWD"
		return { heading: `${beneficiary} QUALIFIED DISCOUNT`, label: "Regular promotional discount" }
	}
	const base = recordedMoneyCents(row.discountBase)
	const amount = recordedMoneyCents(row.discountAmount)
	const vat = recordedMoneyCents(row.outputVat)
	const originalVat = recordedMoneyCents(row.lessVat)
	if (
		row.policyVersion !== "2026-11-28" ||
		row.discountBasis !== "net_of_vat" ||
		base === undefined ||
		base <= 0n ||
		amount === undefined ||
		amount <= 0n ||
		amount > base ||
		vat === undefined ||
		originalVat === undefined
	)
		return undefined
	if (
		["naac_20", "naac_sports_equipment_20"].includes(row.policyCode ?? "") &&
		row.beneficiaryType === "national_athlete_coach" &&
		Number(row.discountRate) === 0.2 &&
		row.vatTreatment === "preserve_original_vat" &&
		isRecordedZero(row.vatExemptionAmount) &&
		vat === originalVat
	)
		return { heading: "NAAC 20% SPECIAL DISCOUNT", label: "NAAC discount" }
	if (
		row.policyCode === "solo_parent_child_goods_10" &&
		row.beneficiaryType === "solo_parent" &&
		Number(row.discountRate) === 0.1 &&
		row.vatTreatment === "exempt" &&
		vat === 0n &&
		recordedMoneyCents(row.vatExemptionAmount) === originalVat &&
		base === recordedMoneyCents(row.amountNetOfVat)
	)
		return { heading: "SOLO PARENT 10% SPECIAL DISCOUNT", label: "Solo Parent discount" }
	return undefined
}

/** Official invoice layout. VAT sellers stay on the VAT invoice. */
export function officialInvoiceTemplateType(input: {
	sellerVatRegistrationType?: SellerVatRegistrationType | null
	paymentReceipt?: boolean
	lines?: readonly { taxType?: string | null }[]
	nonVatSales?: string | number | null
	exemptSales?: string | number | null
}): "payment_receipt" | "vat_invoice" | "non_vat_invoice" | "non_vat_mixed_invoice" {
	if (input.paymentReceipt) return "payment_receipt"
	if (input.sellerVatRegistrationType !== "non_vat") return "vat_invoice"
	const types = new Set((input.lines ?? []).map(line => line.taxType).filter(Boolean))
	const sspt =
		types.has("non_vat") ||
		(input.nonVatSales !== undefined && input.nonVatSales !== null && Number(input.nonVatSales) > 0)
	const exempt =
		types.has("vat_exempt") ||
		types.has("out_of_scope") ||
		(input.exemptSales !== undefined && input.exemptSales !== null && Number(input.exemptSales) > 0)
	return sspt && exempt ? "non_vat_mixed_invoice" : "non_vat_invoice"
}

/** Reconstruct the NON-VAT sales split from complete, reconciling saved facts. */
export function deriveRecordedNonVatSalesBreakdown(input: {
	sellerVatRegistrationType?: SellerVatRegistrationType | null
	lines: readonly {
		taxType?: ReceiptTaxTreatment | null
		netAmount?: string | number | null
		vatAmount?: string | number | null
	}[]
	netAmount?: string | number | null
	vatableSales?: string | number | null
	vatAmount?: string | number | null
	zeroRatedSales?: string | number | null
}): { nonVatSales: string; exemptSales: string } | undefined {
	if (
		input.sellerVatRegistrationType !== "non_vat" ||
		input.lines.length === 0 ||
		![input.vatableSales, input.vatAmount, input.zeroRatedSales].every(isRecordedZero)
	) {
		return undefined
	}
	const netAmount = recordedMoneyCents(input.netAmount)
	if (netAmount === undefined) return undefined
	let nonVatSales = 0n
	let exemptSales = 0n
	for (const line of input.lines) {
		if (!isRecordedZero(line.vatAmount)) return undefined
		const amount = recordedMoneyCents(line.netAmount)
		if (amount === undefined) return undefined
		if (line.taxType === "non_vat") nonVatSales += amount
		else if (line.taxType === "vat_exempt" || line.taxType === "out_of_scope") {
			exemptSales += amount
		} else return undefined
	}
	if (nonVatSales + exemptSales !== netAmount) return undefined
	const format = (amount: bigint) => `${amount / 100n}.${String(amount % 100n).padStart(2, "0")}`
	return { nonVatSales: format(nonVatSales), exemptSales: format(exemptSales) }
}

/** Confirm exemption from both taxes using explicit source classifications, never zero VAT alone. */
export function isVatAndPercentageTaxExemptSale(input: {
	sellerVatRegistrationType?: SellerVatRegistrationType | null
	lines: readonly {
		taxType?: ReceiptTaxTreatment | null
		vatAmount?: string | number | null
	}[]
	vatableSales?: string | number | null
	vatAmount?: string | number | null
	zeroRatedSales?: string | number | null
}) {
	return (
		input.sellerVatRegistrationType === "non_vat" &&
		input.lines.length > 0 &&
		input.lines.every(
			line =>
				(line.taxType === "vat_exempt" || line.taxType === "out_of_scope") &&
				isRecordedZero(line.vatAmount)
		) &&
		[input.vatableSales, input.vatAmount, input.zeroRatedSales].every(isRecordedZero)
	)
}

export const MIN_INVOICE_NUMBER_DIGITS = 6
export const MAX_INVOICE_NUMBER_DIGITS = 12
export const DEFAULT_INVOICE_NUMBER_DIGITS = 6
export const MAX_INVOICE_SERIAL = 999_999_999_999

export function isValidInvoiceNumberDigits(value: unknown): value is number {
	return (
		typeof value === "number" &&
		Number.isInteger(value) &&
		value >= MIN_INVOICE_NUMBER_DIGITS &&
		value <= MAX_INVOICE_NUMBER_DIGITS
	)
}

export function normalizeInvoiceNumberDigits(value: unknown): number {
	return isValidInvoiceNumberDigits(value) ? value : DEFAULT_INVOICE_NUMBER_DIGITS
}

/** Format a new invoice number without truncating or exceeding the chosen length. */
export function formatInvoiceNumber(
	serial: number,
	digits = DEFAULT_INVOICE_NUMBER_DIGITS
): string {
	if (!isValidInvoiceNumberDigits(digits)) {
		throw new RangeError("Invoice number digits must be a whole number from 6 to 12.")
	}
	if (!Number.isSafeInteger(serial) || serial < 1 || serial > MAX_INVOICE_SERIAL) {
		throw new RangeError("Invoice number must be a whole number from 1 to 999,999,999,999.")
	}
	if (serial >= 10 ** digits) {
		throw new RangeError(
			`Invoice number exceeds the configured ${digits}-digit length. Increase invoice number digits in Invoice Template before issuing this number.`
		)
	}
	return String(serial).padStart(digits, "0")
}

export type ReceiptTemplateSettings = {
	sellerVatRegistrationType?: SellerVatRegistrationType
	invoiceNumberDigits: number
	templateType:
		| "vat_invoice"
		| "non_vat_invoice"
		| "vat_exempt_invoice"
		| "vat_zero_rated_invoice"
		| "non_vat_mixed_invoice"
		| "payment_receipt"
	brandName: string
	brandSubtitle: string
	logoUrl: string
	logoAlt: string
	sellerRegisteredName: string
	sellerTin: string
	sellerAddress: string
	documentTitle: string
	accentColor: string
	footerHtml: string
	showVatBreakdown: boolean
	showDraftBadge: boolean
}

export type ReceiptPreviewData = {
	documentNo: string
	/** Stable authenticated invoice lookup; no bearer token or automatic link creation. */
	invoiceQrUrl?: string
	/** Provisional device capture provenance; never the official invoice serial. */
	offlineReference?: string | null
	offlineCreatedAt?: string | null
	/** Number printed while offline. Shown beside the final number when they differ. */
	offlineProvisionalNumber?: string | null
	offlineProvisionalIssuedAt?: string | null
	documentLabel?: string
	/** Transaction classification; this never changes the seller's VAT registration. */
	taxTreatment?: ReceiptTaxTreatment
	/** Issuance-time RBE VAT facts, including VAT the seller does not collect. */
	vatOnLocalSales?: VatOnLocalSalesSummary
	/** Confirmed exemption from both VAT and Percentage Tax, captured from source facts. */
	vatAndPercentageTaxExempt?: boolean
	isDraft?: boolean
	/** New electronic invoice presentation only; omitted values preserve captured legacy rendering. */
	isElectronicInvoice?: boolean
	/** Captured software identity; omitted values preserve the original document footer. */
	softwareIdentity?: string
	documentStatus?: string
	companyId: string
	sellerRegisteredName?: string
	sellerTradeName?: string
	sellerTin?: string
	sellerVatRegistrationType?: SellerVatRegistrationType
	sellerAddress?: string
	sellerBranchCode?: string
	sellerSoftwareVersion?: string
	posSupplierName?: string | null
	posSupplierTin?: string | null
	posSupplierAddress?: string | null
	posSupplierAccreditationNo?: string | null
	posSupplierAccreditationIssuedAt?: string | null
	posSupplierAccreditationValidUntil?: string | null
	branchId: string
	branchName?: string
	branchAddress?: string
	terminalId: string
	terminalCode?: string
	min?: string
	serialNo?: string
	atpNo?: string
	atpIssuedAt?: string
	atpValidUntil?: string
	looseLeafPermitNo?: string
	looseLeafPermitIssuedAt?: string
	looseLeafPermitValidUntil?: string
	eInvoicePermitNo?: string
	eInvoicePermitIssuedAt?: string
	eInvoicePermitValidUntil?: string
	ptuNo?: string
	dateIssued?: string
	approvedInclusiveSeries?: string
	customerName: string
	customerTin?: string
	customerAddress?: string
	/** Customer number printed as the payment receipt account number. */
	customerAccountNo?: string | null
	businessStyle?: string
	terms?: string
	/** Recorded identification metadata; capturing an ID does not apply a discount. */
	beneficiaryIdType?: BeneficiaryIdType | null
	beneficiaryIdNo?: string | null
	oscaPwdIdNo?: string
	cardholderSignature?: string
	statutoryDiscountBreakdown?: StatutoryDiscountBreakdownRow[] | null
	groupDiscountAllocation?: {
		mode?: string
		headCount: number
		qualifiedCount?: number
		ordinaryDiscount?: string
		remarks?: string
		vatRate?: string
		totalVatExemption?: string
		allocations: Array<{
			name: string
			idNo: string
			tin?: string | null
			signature?: string | null
			classification: string
			shareInclusive: string
			vatExemptAmount: string
			vatExemption?: string
			discount: string
			amountDue?: string
			net: string
			rate?: string
		}>
		totalDiscount: string
		totalDue?: string
	} | null
	discountDetails?: Array<{
		discountType: string
		beneficiaryName?: string | null
		beneficiaryIdNo?: string | null
		beneficiaryEvidence?: string | null
		discountBasis?: string | null
		rate: number
		amount: number
		vatImpactAmount: number
	}>
	transactionDate: string
	dueDate?: string
	salesType: "cash" | "credit"
	paymentRecorded?: boolean
	amountPaid?: number
	/** Immutable details of one posted collection/refund, not aggregate invoice payments. */
	paymentDetails?: {
		kind: "payment" | "refund"
		invoiceReference: string
		method: string
		reference: string
		amountApplied: number
		amountTendered: number
		change: number
		balanceBefore: number
		balanceAfter: number
	}
	lineItems?: Array<{
		unit?: string
		description: string
		/** Saved/effective line classification; omitted legacy facts remain unknown. */
		taxType?: Exclude<ReceiptTaxTreatment, "mixed"> | null
		quantity: number
		unitPrice: number
		amount: number
		discountAmount?: number
		vatAmount?: number
		localSalesVatAmount?: string
		vatInclusive?: boolean
		calculationComplete?: boolean
	}>
	description: string
	quantity: number
	unitPrice: number
	grossAmount: number
	discountAmount: number
	vatableSales: number
	vatExemptSales?: number
	/** Explicit NON-VAT sales classification; never calculated as a tax charged to the buyer. */
	nonVatSales?: number
	exemptSales?: number
	vatZeroRatedSales?: number
	outputVat: number
	netAmount: number
	scPwdDiscount?: number
	/** Creditable Withholding Tax (CWT), deducted once from the net invoice amount. */
	withholdingTax?: number
	additionalVat?: number
	totalAmountDue?: number
	/** Calculated from the invoice lines; absent on older immutable snapshots. */
	calculationComplete?: boolean
	calculationErrors?: string[]
	totalSalesVatInclusive?: number
	lessVat?: number
	amountNetOfVat?: number
	discountBase?: number
	statutoryDiscountAmount?: number
}

function offlineProvisionalCaptionMarkup(receipt: ReceiptPreviewData) {
	const provisional = receipt.offlineProvisionalNumber?.trim()
	const issuedAt = receipt.offlineProvisionalIssuedAt
	if (!provisional || !issuedAt) return ""
	const printed = provisional.replace(/\D/g, "").replace(/^0+/, "") || provisional
	const finalNumber = receipt.documentNo.replace(/\D/g, "").replace(/^0+/, "") || "0"
	if (/^\d+$/.test(provisional.replace(/\s/g, "")) && printed === finalNumber) return ""
	const time = Date.parse(issuedAt)
	if (!Number.isFinite(time)) return ""
	const parts = Object.fromEntries(
		new Intl.DateTimeFormat("en-GB", {
			timeZone: "Asia/Manila",
			year: "numeric",
			month: "short",
			day: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
			second: "2-digit",
			hourCycle: "h23",
		})
			.formatToParts(new Date(time))
			.map(part => [part.type, part.value])
	)
	const display = `${parts.day} ${parts.month} ${parts.year} ${parts.hour}:${parts.minute}:${parts.second}`
	return `<p class="qb-receipt-offline-provisional">Captured offline with local draft reference ${escapeReceiptHtml(provisional)} on ${escapeReceiptHtml(display)} PHT</p>`
}

/** Split recorded display amounts only; never reprice a line or revive a losing promotion. */
function recordedRegularDiscounts(receipt: ReceiptPreviewData) {
	if (receipt.calculationComplete !== true || !receipt.lineItems?.length) return undefined
	const proof = Array.isArray(receipt.statutoryDiscountBreakdown)
		? receipt.statutoryDiscountBreakdown
		: []
	const byLine = new Map<number, StatutoryDiscountBreakdownRow>()
	let statutoryNet = 0n,
		promotionNet = 0n,
		qualifiedAmount = 0n
	for (const row of proof) {
		const netDiscount = recordedMoneyCents(row.discountBaseNetOfVat)
		const discount = recordedMoneyCents(row.discountAmount)
		if (
			!row.policyCode ||
			row.policyVersion !== "2026-11-28" ||
			!Number.isInteger(row.lineNo) ||
			row.lineNo < 1 ||
			row.lineNo > receipt.lineItems.length ||
			byLine.has(row.lineNo) ||
			netDiscount === undefined ||
			discount === undefined
		)
			return undefined
		byLine.set(row.lineNo, row)
		if (row.discountSource === "regular_promotion") {
			if (!isRecordedQualifiedPromotion(row)) return undefined
			promotionNet += netDiscount
		} else {
			if (row.discountSource !== undefined && row.discountSource !== "statutory") return undefined
			const rate = Number(row.discountRate)
			if (!Number.isFinite(rate) || rate <= 0 || rate > 1) return undefined
			statutoryNet += netDiscount
		}
		qualifiedAmount += discount
	}
	if (
		recordedMoneyCents(receipt.statutoryDiscountAmount ?? receipt.scPwdDiscount ?? 0) !==
		qualifiedAmount
	)
		return undefined
	const regularLines: {
		lineNo: number
		description: string
		amount: bigint
		basis: string
		rate?: string
	}[] = []
	let gross = 0n,
		discounts = 0n,
		net = 0n,
		vat = 0n,
		exclusiveVat = 0n
	for (const [index, line] of receipt.lineItems.entries()) {
		const price = recordedMoneyCents(line.unitPrice)
		const discount = recordedMoneyCents(line.discountAmount)
		const amount = recordedMoneyCents(line.amount)
		const lineVat = recordedMoneyCents(line.vatAmount)
		const quantityMatch = /^(\d+)(?:\.(\d{1,6}))?$/.exec(String(line.quantity))
		if (
			price === undefined ||
			discount === undefined ||
			amount === undefined ||
			lineVat === undefined ||
			typeof line.vatInclusive !== "boolean" ||
			!quantityMatch
		)
			return undefined
		const quantity =
			BigInt(quantityMatch[1]!) * 1_000_000n + BigInt((quantityMatch[2] ?? "").padEnd(6, "0"))
		const lineGross = (price * quantity + 500_000n) / 1_000_000n
		if (lineGross !== amount + discount) return undefined
		gross += lineGross
		discounts += discount
		net += amount + (line.vatInclusive ? 0n : lineVat)
		vat += lineVat
		if (!line.vatInclusive) exclusiveVat += lineVat
		const evidence = byLine.get(index + 1)
		if (evidence) {
			if (
				recordedMoneyCents(evidence.sourceDiscountAmount) !== discount ||
				recordedMoneyCents(evidence.sourceNetAmount) !== amount ||
				recordedMoneyCents(evidence.outputVat) !== lineVat ||
				evidence.originalVatInclusive !== line.vatInclusive
			)
				return undefined
		} else if (discount > 0n) {
			const basis =
				receipt.sellerVatRegistrationType === "non_vat"
					? "NON-VAT"
					: line.vatInclusive
						? "VAT-inclusive"
						: "VAT-exclusive"
			regularLines.push({
				lineNo: index + 1,
				description: line.description,
				amount: discount,
				basis,
				rate: exactRecordedPercent(discount, lineGross),
			})
		}
	}
	const totalDiscountNet = recordedMoneyCents(receipt.discountBase)
	const amountNetOfVat = recordedMoneyCents(receipt.amountNetOfVat)
	if (
		// Archive snapshots include saved VAT-exclusive line VAT in the face gross.
		(gross !== recordedMoneyCents(receipt.grossAmount) &&
			gross + exclusiveVat !== recordedMoneyCents(receipt.grossAmount)) ||
		discounts !== recordedMoneyCents(receipt.discountAmount) ||
		net !== recordedMoneyCents(receipt.netAmount) ||
		vat !== recordedMoneyCents(receipt.outputVat) ||
		totalDiscountNet === undefined ||
		amountNetOfVat === undefined ||
		totalDiscountNet < statutoryNet ||
		amountNetOfVat - totalDiscountNet + vat !== net
	)
		return undefined
	const regularNet = totalDiscountNet - statutoryNet
	const hasRegularDiscount = regularLines.length > 0 || promotionNet > 0n
	if (!hasRegularDiscount !== (regularNet === 0n)) return undefined
	const sharedRate = regularLines[0]?.rate
	const uniformRate =
		promotionNet === 0n &&
		regularLines.length > 0 &&
		sharedRate &&
		regularLines.every(line => line.rate === sharedRate)
			? sharedRate
			: undefined
	return { regularLines, regularNet, statutoryNet, hasRegularDiscount, uniformRate }
}

export const RECEIPT_TEMPLATE_STORAGE_KEY = "quanby:v1:receipt-template"
export const RECEIPT_TEMPLATE_ACCENT_COLOR = "#000000"

export const DEFAULT_RECEIPT_TEMPLATE: ReceiptTemplateSettings = {
	templateType: "vat_invoice",
	invoiceNumberDigits: DEFAULT_INVOICE_NUMBER_DIGITS,
	brandName: "",
	brandSubtitle: "",
	logoUrl: "",
	logoAlt: "",
	sellerRegisteredName: "",
	sellerTin: "",
	sellerAddress: "",
	documentTitle: "Invoice",
	accentColor: RECEIPT_TEMPLATE_ACCENT_COLOR,
	footerHtml: "",
	showVatBreakdown: true,
	showDraftBadge: true,
}

export function formatReceiptCurrency(value: string | number) {
	const amount = Number(value)
	return Number.isFinite(amount)
		? amount.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
		: "0.00"
}

export function escapeReceiptHtml(value: string) {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#039;")
}

export function cleanReceiptHtml(value: string) {
	// Notes and footers are plain text. Tags are removed before the final escape,
	// so a saved "<p>…</p>" cannot print as markup or as the raw tag text.
	return value
		.replace(/\r\n?/g, "\n")
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<\/p>/gi, "\n")
		.replace(/<[^>]*>/g, "")
		.replace(/&nbsp;/gi, " ")
		.replace(/&amp;/gi, "&")
		.replace(/&lt;/gi, "<")
		.replace(/&gt;/gi, ">")
		.replace(/&#0?39;|&apos;/gi, "'")
		.replace(/&quot;/gi, '"')
		.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
		.replace(/internal qa test\s*[—–-]\s*synthetic transactions only\.?/gi, "")
		.replace(/\n{3,}/g, "\n\n")
		.trim()
}

/** BIR TIN branch suffix. Names such as HO or QA-HO are not a suffix. */
export function fiveDigitTinBranch(value?: string | null): string {
	const raw = value?.trim() ?? ""
	if (/^\d{5}$/.test(raw)) return raw
	if (/^\d{3}$/.test(raw)) return raw.padStart(5, "0")
	return "00000"
}

/** Resolve new invoice inputs without changing the rendering of saved snapshots. */
export function registeredSellerTin(tin: string, branchSuffix: string): string {
	const source = tin.trim()
	const suffix = branchSuffix.trim()
	if (!/^\d{3,5}$/.test(suffix) || !/^[\d\s-]+$/.test(source)) return source
	const digits = source.replace(/\D/g, "")
	if (![9, 12, 14].includes(digits.length)) return source
	const base = digits.slice(0, 9)
	return `${base.slice(0, 3)}-${base.slice(3, 6)}-${base.slice(6, 9)}-${suffix.padStart(5, "0")}`
}

export const paymentReceiptTitles = [
	"Official Receipt",
	"Acknowledgement Receipt",
	"Collection Receipt",
] as const

export type PaymentReceiptTitle = (typeof paymentReceiptTitles)[number]

/** Keep a saved Official, Acknowledgement, or Collection title. Older defaults become Official Receipt. */
export function normalizePaymentReceiptTitle(
	title: string | null | undefined
): PaymentReceiptTitle {
	const cleaned = String(title ?? "")
		.trim()
		.toLowerCase()
	return paymentReceiptTitles.find(option => option.toLowerCase() === cleaned) ?? "Official Receipt"
}

export function paymentReceiptHeading(title: string | null | undefined, kind?: string | null) {
	if (kind === "refund") return "REFUND RECEIPT"
	return normalizePaymentReceiptTitle(title).toUpperCase()
}

export const invoiceReceiptTypes = ["official_receipt", "collection_receipt"] as const
export const storedReceiptTypes = [...invoiceReceiptTypes, "acknowledgement_receipt"] as const
export type InvoiceReceiptType = (typeof invoiceReceiptTypes)[number]
export type StoredReceiptType = (typeof storedReceiptTypes)[number]

export function receiptTypeTitle(type: StoredReceiptType) {
	if (type === "collection_receipt") return "Collection Receipt"
	if (type === "acknowledgement_receipt") return "Acknowledgement Receipt"
	return "Official Receipt"
}

/** A missing saved type follows the payment-template title. Unknown titles stay Official Receipt. */
export function resolveStoredReceiptType(
	stored: unknown,
	templateTitle: string | null | undefined
): StoredReceiptType {
	if (
		stored === "official_receipt" ||
		stored === "collection_receipt" ||
		stored === "acknowledgement_receipt"
	)
		return stored
	const cleaned = (templateTitle ?? "").trim().toLowerCase()
	if (cleaned === "collection receipt") return "collection_receipt"
	if (cleaned === "acknowledgement receipt") return "acknowledgement_receipt"
	return "official_receipt"
}

/** A saved Official or Collection title is the invoice-payment default. Acknowledgement is not. */
export function defaultInvoiceReceiptType(
	salesType: string | null | undefined,
	templateTitle: string | null | undefined
): InvoiceReceiptType {
	const cleaned = (templateTitle ?? "").trim().toLowerCase()
	if (cleaned === "official receipt") return "official_receipt"
	if (cleaned === "collection receipt") return "collection_receipt"
	return salesType === "cash" ? "official_receipt" : "collection_receipt"
}

export function sanitizeReceiptLogoUrl(value: string) {
	const url = value.trim()
	if (/^\/(?!\/)[^\s\\]*$/.test(url)) return url
	try {
		const parsed = new URL(url)
		return parsed.protocol === "https:" && !parsed.username && !parsed.password ? url : ""
	} catch {
		return ""
	}
}

export function sanitizeReceiptTemplate(
	input: Partial<ReceiptTemplateSettings>
): ReceiptTemplateSettings {
	const templateType =
		input.templateType === "non_vat_invoice" ||
		input.templateType === "vat_exempt_invoice" ||
		input.templateType === "vat_zero_rated_invoice" ||
		input.templateType === "non_vat_mixed_invoice" ||
		input.templateType === "payment_receipt"
			? input.templateType
			: "vat_invoice"
	return {
		...DEFAULT_RECEIPT_TEMPLATE,
		...input,
		invoiceNumberDigits: normalizeInvoiceNumberDigits(input.invoiceNumberDigits),
		sellerVatRegistrationType:
			input.sellerVatRegistrationType === "vat" ||
			input.sellerVatRegistrationType === "non_vat" ||
			input.sellerVatRegistrationType === "unconfigured"
				? input.sellerVatRegistrationType
				: undefined,
		templateType,
		brandName: String(input.brandName || DEFAULT_RECEIPT_TEMPLATE.brandName).slice(0, 80),
		brandSubtitle: String(input.brandSubtitle || DEFAULT_RECEIPT_TEMPLATE.brandSubtitle).slice(
			0,
			120
		),
		logoUrl: sanitizeReceiptLogoUrl(
			String(input.logoUrl ?? DEFAULT_RECEIPT_TEMPLATE.logoUrl)
		).slice(0, 1000),
		logoAlt: String(input.logoAlt || DEFAULT_RECEIPT_TEMPLATE.logoAlt).slice(0, 120),
		sellerRegisteredName: String(
			input.sellerRegisteredName || DEFAULT_RECEIPT_TEMPLATE.sellerRegisteredName
		).slice(0, 120),
		sellerTin: String(input.sellerTin || DEFAULT_RECEIPT_TEMPLATE.sellerTin).slice(0, 60),
		sellerAddress: String(input.sellerAddress || DEFAULT_RECEIPT_TEMPLATE.sellerAddress).slice(
			0,
			300
		),
		documentTitle:
			templateType === "payment_receipt"
				? normalizePaymentReceiptTitle(input.documentTitle)
				: String(input.documentTitle || DEFAULT_RECEIPT_TEMPLATE.documentTitle).slice(0, 60),
		accentColor: RECEIPT_TEMPLATE_ACCENT_COLOR,
		footerHtml: cleanReceiptHtml(
			String(input.footerHtml || DEFAULT_RECEIPT_TEMPLATE.footerHtml)
		).slice(0, 4000),
		showVatBreakdown:
			templateType !== "vat_invoice"
				? false
				: (input.showVatBreakdown ?? DEFAULT_RECEIPT_TEMPLATE.showVatBreakdown),
		showDraftBadge: input.showDraftBadge ?? DEFAULT_RECEIPT_TEMPLATE.showDraftBadge,
	}
}

type ReceiptLine = NonNullable<ReceiptPreviewData["lineItems"]>[number]

/** Drop blank, unselected, and zero-price placeholder rows. Keep a described or priced item. */
function receiptLineIsEntered(line: ReceiptLine) {
	if (line.description?.trim()) return true
	if (typeof line.unitPrice === "number" && Number.isFinite(line.unitPrice) && line.unitPrice !== 0)
		return true
	if (typeof line.amount === "number" && Number.isFinite(line.amount) && line.amount !== 0)
		return true
	return false
}

function tinWithBranch(tin: string, branchCode?: string) {
	const cleanTin = tin.trim()
	const raw = branchCode?.trim() ?? ""
	const branch = raw ? (/^\d{3}$|^\d{5}$/.test(raw) ? raw : "") : "00000"
	if (!branch) return cleanTin || "-"
	const tinDigits = cleanTin.replace(/\D/g, "")
	if (tinDigits.endsWith(branch)) return cleanTin || "-"
	return cleanTin ? `${cleanTin}-${branch}` : branch
}

function sellerRegistrationLine(mode: "vat" | "non_vat" | "plain" | "unspecified", tin: string) {
	if (mode === "vat") return `VAT REG TIN ${tin}`
	if (mode === "non_vat") return `NON-VAT REG TIN ${tin}`
	if (mode === "unspecified") return `REG TIN ${tin}`
	return `TIN ${tin}`
}

/** Keep the word INVOICE larger than any other words in the document title. */
function invoiceTitleMarkup(title: string) {
	const cleaned = title.trim()
	const match = cleaned.match(/^(.*?)\binvoice\b(.*)$/i)
	const kind = (match ? `${match[1]} ${match[2]}` : cleaned).replace(/\s+/g, " ").trim()
	const kindMarkup = kind
		? `<span class="qb-receipt-title-kind">${escapeReceiptHtml(kind.toUpperCase())}</span>`
		: ""
	return `${kindMarkup}<span class="qb-receipt-title-main">INVOICE</span>`
}

function visibleReceiptLines(receipt: ReceiptPreviewData): ReceiptLine[] {
	// An explicit line list, including an empty one, is the invoice. Do not
	// invent a product from the legacy single-line description.
	if (Array.isArray(receipt.lineItems)) return receipt.lineItems.filter(receiptLineIsEntered)
	const description = receipt.description.trim()
	if (!description) return []
	return [
		{
			description,
			quantity: receipt.quantity,
			unitPrice: receipt.unitPrice,
			amount: receipt.netAmount,
		},
	]
}

export function buildReceiptDocumentMarkup(
	receipt: ReceiptPreviewData,
	template: ReceiptTemplateSettings
) {
	const settings = sanitizeReceiptTemplate(template)
	const isNonVat = settings.templateType === "non_vat_invoice"
	const isVatExempt = settings.templateType === "vat_exempt_invoice"
	const isZeroRated = settings.templateType === "vat_zero_rated_invoice"
	const isMixedNonVat = settings.templateType === "non_vat_mixed_invoice"
	const isPaymentReceipt = settings.templateType === "payment_receipt"
	const isElectronicInvoice = receipt.isElectronicInvoice === true && !isPaymentReceipt
	const localVat = isPaymentReceipt ? undefined : receipt.vatOnLocalSales
	const buyerRemitsVat = localVat && localVat.remittance !== "seller_b2c"
	// Seller registration comes from the company profile, independently of this
	// transaction's VAT treatment or the chosen layout. Omitted status is legacy.
	const sellerVatRegistrationType =
		receipt.sellerVatRegistrationType ?? settings.sellerVatRegistrationType
	const recordedVat =
		sellerVatRegistrationType === "vat" &&
		(receipt.outputVat > 0 || receipt.vatableSales > 0 || (receipt.vatZeroRatedSales ?? 0) > 0)
	const sellerIsNonVat =
		sellerVatRegistrationType === "non_vat" ||
		(sellerVatRegistrationType === undefined && (isNonVat || isMixedNonVat))
	const recordedLineTaxTypes = new Set(
		(receipt.lineItems ?? [])
			.map(line => line.taxType)
			.filter(
				type =>
					type && ["vatable", "vat_exempt", "zero_rated", "non_vat", "out_of_scope"].includes(type)
			)
	)
	const hasMixedRecordedLineTaxTypes = recordedLineTaxTypes.size > 1
	// Mixed VAT transactions need their complete tax bases on every invoice layout.
	// A presentation preference must not hide a recorded category or its zero value.
	const requiresMixedVatBreakdown =
		!sellerIsNonVat &&
		(receipt.taxTreatment === "mixed" ||
			hasMixedRecordedLineTaxTypes ||
			[receipt.vatableSales, receipt.vatExemptSales ?? 0, receipt.vatZeroRatedSales ?? 0].filter(
				amount => amount > 0
			).length > 1)
	const sellerRegistrationUnknown = sellerVatRegistrationType === "unconfigured"
	const usesSimplifiedVatTotals =
		!requiresMixedVatBreakdown &&
		!recordedVat &&
		(sellerIsNonVat || isNonVat || isVatExempt || isZeroRated || isMixedNonVat)
	const documentTitle = receipt.documentLabel || settings.documentTitle
	const invoiceHeadingMarkup = invoiceTitleMarkup(documentTitle)
	const previewLines = visibleReceiptLines(receipt)
	const lineNetAmount = Math.max(receipt.netAmount, 0)
	const paymentRecorded = receipt.paymentRecorded ?? (receipt.amountPaid ?? 0) > 0
	const amountPaid = Math.max(receipt.amountPaid ?? 0, 0)
	const discountBase = Math.max(receipt.discountBase ?? receipt.discountAmount, 0)
	const totalSales = Math.max(receipt.totalSalesVatInclusive ?? receipt.grossAmount, 0)
	const amountNetOfVat = Math.max(
		receipt.amountNetOfVat ?? receipt.netAmount - receipt.outputVat + discountBase,
		0
	)
	const lessVat = Math.max(receipt.lessVat ?? totalSales - amountNetOfVat, 0)
	const scPwdDiscount = Math.max(receipt.statutoryDiscountAmount ?? receipt.scPwdDiscount ?? 0, 0)
	const withholdingTax = Math.max(receipt.withholdingTax ?? 0, 0)
	const additionalVat = Math.max(receipt.outputVat, 0)
	const totalAmountDue = receipt.totalAmountDue ?? Math.max(receipt.netAmount - withholdingTax, 0)
	const calculatedCurrency = (value: number) =>
		receipt.calculationComplete === false ? "Pending" : formatReceiptCurrency(value)
	const statutoryBreakdown = Array.isArray(receipt.statutoryDiscountBreakdown)
		? receipt.statutoryDiscountBreakdown
		: []
	const regularDiscounts = recordedRegularDiscounts(receipt)
	const discountLabel = "Less: Discount<br /><small>[SC/PWD/NAAC/MOV/SP]</small>"
	const taxTreatmentLabels: Record<ReceiptTaxTreatment, string> = {
		vatable: "VAT",
		vat_exempt: "VAT Exempt Sales",
		zero_rated: "Zero-Rated Sale",
		non_vat: "NON-VAT",
		out_of_scope: "OUT-OF-SCOPE SALE",
		mixed: "MIXED TAX TREATMENTS",
	}
	const taxBuckets = [
		{ treatment: "vatable" as const, amount: Math.max(receipt.vatableSales, receipt.outputVat) },
		{ treatment: "vat_exempt" as const, amount: receipt.vatExemptSales ?? 0 },
		{ treatment: "zero_rated" as const, amount: receipt.vatZeroRatedSales ?? 0 },
	].filter(bucket => bucket.amount > 0)
	// New previews carry the selected treatment. Legacy documents fall back to
	// recorded totals, then layout metadata, without inferring Non-VAT from zero tax.
	const inferredTaxTreatment: ReceiptTaxTreatment | undefined = sellerRegistrationUnknown
		? undefined
		: sellerIsNonVat
			? "non_vat"
			: taxBuckets.length > 1
				? "mixed"
				: (taxBuckets[0]?.treatment ??
					(isZeroRated
						? "zero_rated"
						: isVatExempt
							? "vat_exempt"
							: isNonVat
								? "non_vat"
								: "vatable"))
	const displayedTaxTreatment =
		sellerVatRegistrationType === "vat" && hasMixedRecordedLineTaxTypes
			? "mixed"
			: (receipt.taxTreatment ?? inferredTaxTreatment)
	const taxTreatmentLabel =
		displayedTaxTreatment && Object.hasOwn(taxTreatmentLabels, displayedTaxTreatment)
			? sellerIsNonVat && ["vat_exempt", "out_of_scope"].includes(displayedTaxTreatment)
				? "EXEMPT"
				: taxTreatmentLabels[displayedTaxTreatment]
			: ""
	// A saved transaction's treatment takes precedence over its presentation layout.
	// In particular, a stale zero-rated layout must not relabel an exempt sale.
	const simplifiedSalesLabel =
		!sellerIsNonVat && displayedTaxTreatment === "vat_exempt"
			? taxTreatmentLabels.vat_exempt
			: !sellerIsNonVat && displayedTaxTreatment === "zero_rated"
				? taxTreatmentLabels.zero_rated
				: "Total Sales"
	const transactionDate = escapeReceiptHtml(formatReceiptDate(receipt.transactionDate))
	const dateIssued = escapeReceiptHtml(formatReceiptDate(receipt.dateIssued || ""))
	const showLineTaxTreatment =
		!isPaymentReceipt &&
		(localVat ||
			(!sellerIsNonVat &&
				(displayedTaxTreatment === "mixed" ||
					hasMixedRecordedLineTaxTypes ||
					requiresMixedVatBreakdown)))
	const lineTaxTreatmentLabels: Record<Exclude<ReceiptTaxTreatment, "mixed">, string> = {
		vatable: localVat ? "VAT on Local Sales" : "VATable",
		vat_exempt: "VAT Exempt",
		zero_rated: "Zero-Rated",
		non_vat: "NON-VAT",
		out_of_scope: "Out of Scope",
	}
	const lineRows = previewLines.length
		? previewLines
				.map(line => {
					const quantity = Number.isFinite(line.quantity) ? line.quantity : 0
					const localVatCents = localVat ? recordedMoneyCents(line.localSalesVatAmount) : undefined
					const lineNeedsVat =
						localVatCents !== undefined && (buyerRemitsVat || line.vatInclusive === false)
					const sellerLineCents = lineNeedsVat ? recordedMoneyCents(line.amount) : undefined
					const printedAmount =
						localVatCents !== undefined && sellerLineCents !== undefined
							? Number(localVatCents + sellerLineCents) / 100
							: line.amount
					const lineTaxLabel =
						line.taxType && Object.hasOwn(lineTaxTreatmentLabels, line.taxType)
							? lineTaxTreatmentLabels[line.taxType]
							: undefined
					const taxNote =
						showLineTaxTreatment && !localVat
							? `<span class="qb-receipt-line-tax-treatment">${escapeReceiptHtml(lineTaxLabel ? `Tax treatment: ${lineTaxLabel}` : "Tax treatment not recorded")}</span>`
							: ""
					const priceBasis =
						localVat && line.taxType === "vatable" && line.vatInclusive !== undefined
							? `<span class="qb-receipt-line-tax-treatment">VAT-${line.vatInclusive ? "inclusive" : "exclusive"} unit price</span>`
							: ""
					const localVatAmount =
						localVatCents !== undefined
							? formatReceiptCurrency(Number(localVatCents) / 100)
							: lineTaxLabel && line.taxType !== "vatable"
								? "0.00"
								: "—"
					return `
						<tr>
							<td>${escapeReceiptHtml(line.description?.trim() || "")}${taxNote}${priceBasis}</td>
							<td class="qb-receipt-center">${escapeReceiptHtml(line.unit?.trim() || "")}</td>
							<td class="qb-receipt-center">${line.calculationComplete === false && quantity <= 0 ? "Review" : quantity.toLocaleString("en-PH")}</td>
							<td class="qb-receipt-right">${line.calculationComplete === false ? "Review" : formatReceiptCurrency(line.unitPrice)}</td>
							${localVat ? `<td class="qb-receipt-local-vat-cell"><span>${escapeReceiptHtml(lineTaxLabel ?? "Unclassified")}</span><strong>${line.calculationComplete === false ? "Pending" : localVatAmount}</strong></td>` : ""}
							<td class="qb-receipt-right">${line.calculationComplete === false ? "Pending" : formatReceiptCurrency(printedAmount)}</td>
						</tr>
			`
				})
				.join("")
		: `
						<tr>
							<td class="qb-receipt-muted">No items entered</td><td></td><td></td><td></td>${localVat ? "<td></td>" : ""}<td></td>
						</tr>
			`
	const blankLineRows = Array.from(
		{ length: localVat ? 0 : Math.max(4 - Math.max(previewLines.length, 1), 0) },
		() =>
			'<tr class="qb-receipt-blank-line" aria-hidden="true"><td>&nbsp;</td><td></td><td></td><td></td><td></td></tr>'
	).join("")
	const compactBenefitDetails =
		(statutoryBreakdown.length > 1 && statutoryBreakdown.some(isRecordedBnpcDiscount)) ||
		(statutoryBreakdown.length > 0 && regularDiscounts?.hasRegularDiscount === true)
	// The software identity stays in the saved record but is not printed (owner, 2026-12-17).
	const footerHtml = settings.footerHtml
		? `<div class="qb-receipt-footer-note">${escapeReceiptHtml(settings.footerHtml).replace(/\n/g, "<br />")}</div>`
		: ""
	const logoMarkup = settings.logoUrl
		? `<img class="qb-receipt-logo-image" src="${escapeReceiptHtml(settings.logoUrl)}" alt="${escapeReceiptHtml(settings.logoAlt || "Receipt logo")}" />`
		: ""
	const sellerRegisteredName =
		receipt.sellerRegisteredName || settings.sellerRegisteredName || settings.brandName
	const sellerTin = receipt.sellerTin || settings.sellerTin || "-"
	const sellerAddress =
		receipt.sellerAddress || settings.sellerAddress || receipt.branchAddress || "-"
	const tinBranch = fiveDigitTinBranch(receipt.sellerBranchCode)
	const printedTin = tinWithBranch(sellerTin, tinBranch)
	const sellerRegistration = sellerRegistrationLine(
		sellerRegistrationUnknown ? "plain" : sellerIsNonVat ? "non_vat" : "vat",
		printedTin
	)
	// Invoice presentation follows the selected VAT/Non-VAT treatment without
	// changing the saved company profile or the payment receipt's registration.
	const invoiceRegistration = localVat
		? sellerRegistration
		: receipt.taxTreatment === "non_vat"
			? sellerRegistrationLine("non_vat", printedTin)
			: receipt.taxTreatment === "vatable"
				? sellerRegistrationLine("vat", printedTin)
				: sellerRegistration
	const registrationDescribesTreatment =
		displayedTaxTreatment === "non_vat" || displayedTaxTreatment === "vatable"
	// Special treatments remain with the seller header rather than the invoice title.
	const taxTreatmentHeaderMarkup =
		!sellerIsNonVat && taxTreatmentLabel && !registrationDescribesTreatment
			? `<span class="qb-receipt-tax-treatment"> · Tax treatment: ${escapeReceiptHtml(taxTreatmentLabel)}</span>`
			: ""
	const showExemptLegend =
		receipt.vatAndPercentageTaxExempt === true &&
		sellerVatRegistrationType === "non_vat" &&
		receipt.calculationComplete !== false &&
		receipt.taxTreatment !== "vatable" &&
		receipt.taxTreatment !== "zero_rated" &&
		receipt.taxTreatment !== "non_vat" &&
		[receipt.vatableSales, receipt.outputVat, receipt.vatZeroRatedSales ?? 0].every(
			isRecordedZero
		) &&
		(receipt.nonVatSales === undefined || isRecordedZero(receipt.nonVatSales))
	const exemptLegendMarkup = showExemptLegend
		? '<div class="qb-receipt-exempt-legend">EXEMPT</div>'
		: ""
	const statutoryDiscounts = receipt.discountDetails ?? []
	const statutoryDiscountMarkup = statutoryDiscounts.length
		? `<section class="qb-receipt-statutory-discounts"><strong>STATUTORY / QUALIFIED DISCOUNT EVIDENCE</strong>${statutoryDiscounts
				.map(
					discount =>
						`<div><b>${escapeReceiptHtml(discount.discountType.replaceAll("_", " ").toUpperCase())}</b> · Beneficiary: ${escapeReceiptHtml(discount.beneficiaryName || "-")} · Purchaser TIN: ${escapeReceiptHtml(receipt.customerTin || "-")} · ${escapeReceiptHtml(getBeneficiaryIdLabel(discount.discountType))}: ${escapeReceiptHtml(discount.beneficiaryIdNo || "-")} · Discount (${escapeReceiptHtml(formatInvoiceDiscountRate(discount.rate))}): ${formatReceiptCurrency(discount.amount)} · VAT adjustment: ${formatReceiptCurrency(discount.vatImpactAmount)}</div>`
				)
				.join("")}</section>`
		: ""
	const chargeLines = previewLines.filter(line =>
		/(packaging|delivery|service)\s*charge/i.test(line.description)
	)
	const chargeMarkup = chargeLines.length
		? `<section class="qb-receipt-other-charges"><strong>OTHER CHARGES INCLUDED IN THIS SALE</strong>${chargeLines
				.map(
					line =>
						`<div>${escapeReceiptHtml(line.description)} · ${formatReceiptCurrency(line.amount)}</div>`
				)
				.join("")}</section>`
		: ""
	const validUntilLine = (value?: string) =>
		value ? `<br />VALID UNTIL: ${escapeReceiptHtml(formatReceiptDate(value))}` : ""
	const receiptComplianceMarkup = `
		<section class="qb-receipt-compliance qb-receipt-invoice-compliance">
			<div>MIN: ${escapeReceiptHtml(receipt.min || "-")}<br />POS SERIAL NO.: ${escapeReceiptHtml(receipt.serialNo || "-")}<br />TERMINAL: ${escapeReceiptHtml(receipt.terminalCode || "-")}</div>
			<div>BIR FINAL PERMIT TO USE NO.: ${escapeReceiptHtml(receipt.ptuNo || "-")}<br />DATE ISSUED: ${dateIssued}<br />APPROVED SERIES: ${escapeReceiptHtml(receipt.approvedInclusiveSeries || "-")}</div>
			<div>ACCREDITED POS SUPPLIER: ${escapeReceiptHtml(receipt.posSupplierName || "CONFIGURATION REQUIRED")}<br />${escapeReceiptHtml(receipt.posSupplierAddress || "Supplier address required")}<br />TIN: ${escapeReceiptHtml(receipt.posSupplierTin || "-")} · ACCREDITATION NO.: ${escapeReceiptHtml(receipt.posSupplierAccreditationNo || "-")}<br />ACCREDITATION ISSUED: ${escapeReceiptHtml(formatReceiptDate(receipt.posSupplierAccreditationIssuedAt || ""))} · VALID UNTIL: ${escapeReceiptHtml(formatReceiptDate(receipt.posSupplierAccreditationValidUntil || ""))}</div>
		</section>`
	const groupAllocation = receipt.groupDiscountAllocation?.allocations ?? []
	const groupRates = [
		...new Set(
			groupAllocation.map(row => row.rate).filter((rate): rate is string => Boolean(rate))
		),
	]
	const groupRate =
		groupRates.length === 1 ? formatInvoiceDiscountRate(groupRates[0]) : "Rate not recorded"
	const groupAllocationMarkup = groupAllocation.length
		? `<section class="qb-receipt-statutory-discounts"><strong>STATUTORY DISCOUNT ALLOCATION</strong>${
				receipt.groupDiscountAllocation?.remarks
					? `<div>${escapeReceiptHtml(receipt.groupDiscountAllocation.remarks)}</div>`
					: ""
			}${groupAllocation
				.map(row => {
					const rate = formatInvoiceDiscountRate(row.rate)
					return `<div>${escapeReceiptHtml(row.classification.replaceAll("_", " ").toUpperCase())} · ${escapeReceiptHtml(row.name)} · ID: ${escapeReceiptHtml(row.idNo)} · TIN: ${escapeReceiptHtml(row.tin || "-")} · Share: ${escapeReceiptHtml(row.shareInclusive)} · VAT-exempt: ${escapeReceiptHtml(row.vatExemptAmount)} · VAT exemption (${escapeReceiptHtml(rate)}): ${escapeReceiptHtml(row.vatExemption || "0.00")} · Discount (${escapeReceiptHtml(rate)}): ${escapeReceiptHtml(row.discount)} · Due: ${escapeReceiptHtml(row.amountDue || row.net)} · Signature: ${escapeReceiptHtml(row.signature || "-")}</div>`
				})
				.join(
					""
				)}<div>Head count: ${receipt.groupDiscountAllocation?.headCount ?? groupAllocation.length} · Statutory discount (${escapeReceiptHtml(groupRate)}): ${escapeReceiptHtml(receipt.groupDiscountAllocation?.totalDiscount || "")} · VAT exemption: ${escapeReceiptHtml(receipt.groupDiscountAllocation?.totalVatExemption || "0.00")}</div></section>`
		: ""
	const invoiceAtpMarkup = isElectronicInvoice
		? `<div>APPROVED SERIES: ${escapeReceiptHtml(receipt.approvedInclusiveSeries || "")}</div>`
		: `<div>BIR AUTHORITY TO PRINT: ${escapeReceiptHtml(receipt.atpNo || "")}<br />DATE ISSUED: ${escapeReceiptHtml(formatReceiptDate(receipt.atpIssuedAt || ""))}${validUntilLine(receipt.atpValidUntil)}<br />APPROVED SERIES: ${escapeReceiptHtml(receipt.approvedInclusiveSeries || "")}</div>`
	// The invoice footer prints three things only: the loose-leaf permit, its date
	// issued and the approved series (owner, 2026-12-17). The e-invoice permit and
	// the loose-leaf Valid Until are kept with the record, not printed.
	const looseLeafComplianceMarkup = `
		<section class="qb-receipt-compliance qb-receipt-invoice-compliance qb-receipt-loose-leaf-compliance">
			<div>PERMIT TO USE LOOSE LEAF NO.: ${escapeReceiptHtml(receipt.looseLeafPermitNo || "")}<br />DATE ISSUED: ${escapeReceiptHtml(formatReceiptDate(receipt.looseLeafPermitIssuedAt || ""))}</div>
			${invoiceAtpMarkup}
		</section>`
	const showInputTaxLegend =
		!isPaymentReceipt &&
		!localVat &&
		(sellerIsNonVat || isNonVat || isMixedNonVat || (isVatExempt && !sellerIsNonVat))
	const inputTaxFaceNotice = `<div class="qb-receipt-input-tax-notice"><strong>${SUPPLEMENTARY_DOCUMENT_INPUT_TAX_NOTICE}</strong></div>`
	const annexSubtitle =
		localVat || sellerRegistrationUnknown
			? ""
			: isVatExempt && !sellerIsNonVat
				? "VAT-EXEMPT SALE"
				: isZeroRated && !sellerIsNonVat
					? "ZERO-RATED SALE"
					: ""
	const usesCasPos = [
		receipt.min,
		receipt.serialNo,
		receipt.ptuNo,
		receipt.posSupplierAccreditationNo,
	].some(value => Boolean(value?.trim()))

	if (isPaymentReceipt) {
		const paymentDocumentTitle = paymentReceiptHeading(
			receipt.documentLabel || settings.documentTitle,
			receipt.paymentDetails?.kind
		)
		return `
		<article class="qb-receipt-document" style="--qb-receipt-accent:${escapeReceiptHtml(settings.accentColor)}">
			<div class="qb-receipt-input-tax-notice"><strong>${SUPPLEMENTARY_DOCUMENT_INPUT_TAX_NOTICE}</strong></div>

			<section class="qb-receipt-form qb-payment-receipt-form">
				<div class="qb-receipt-blue-rule"></div>
				<header class="qb-receipt-header qb-payment-receipt-header${showExemptLegend ? " qb-payment-exempt-header" : ""}">
					<div class="qb-receipt-seller">
						${logoMarkup}
						<div>
							<div class="qb-receipt-brand">${escapeReceiptHtml(settings.brandName)}</div>
							<div class="qb-receipt-strong">${escapeReceiptHtml(sellerRegisteredName)}</div>
							<div class="qb-receipt-muted">${escapeReceiptHtml(sellerVatRegistrationType === undefined ? sellerRegistrationLine("unspecified", printedTin) : sellerRegistration)}</div>
							<div class="qb-receipt-muted">${escapeReceiptHtml(sellerAddress)}</div>
						</div>
					</div>
					${exemptLegendMarkup}
				</header>

				<section class="qb-payment-heading-row">
					<div class="qb-payment-heading-title">${paymentDocumentTitle}</div>
					<div>
						<div class="qb-payment-number"><span>No.</span> ${escapeReceiptHtml(receipt.documentNo)}</div>
					</div>
				</section>

				<section class="qb-payment-meta-row">
					<div class="qb-payment-checks">
						${
							receipt.paymentDetails
								? `<span>METHOD: ${escapeReceiptHtml(receipt.paymentDetails.method.replaceAll("_", " ").toUpperCase())}</span>`
								: `<label><span class="qb-receipt-checkbox ${receipt.salesType === "cash" ? "is-checked" : ""}"></span> CASH</label>
						<label><span class="qb-receipt-checkbox ${receipt.salesType === "credit" ? "is-checked" : ""}"></span> CREDIT CARD</label>`
						}
					</div>
					<div class="qb-payment-meta-box">
						<span>${receipt.paymentDetails?.kind === "refund" ? "Refund Date:" : "Payment Date:"}</span><strong>${transactionDate}</strong>
						<span>Account No.:</span><strong>${escapeReceiptHtml(receipt.customerAccountNo?.trim() || "")}</strong>
					</div>
				</section>

				<section class="qb-receipt-sold-to qb-payment-received-from">
					<div class="qb-receipt-section-label">${receipt.paymentDetails?.kind === "refund" ? "REFUNDED TO:" : "RECEIVED FROM:"}</div>
					<div class="qb-receipt-buyer-row"><span>Registered Name</span><strong>:</strong><em>${escapeReceiptHtml(receipt.customerName || "-")}</em></div>
					<div class="qb-receipt-buyer-row"><span>TIN</span><strong>:</strong><em>${escapeReceiptHtml(receipt.customerTin || "-")}</em></div>
					<div class="qb-receipt-buyer-row"><span>Business Address</span><strong>:</strong><em>${escapeReceiptHtml(receipt.customerAddress || "-")}</em></div>
				</section>

				<table class="qb-payment-lines">
					<thead>
						<tr>
							<th>Description of Transaction/Nature of Service</th>
							<th>Amount</th>
						</tr>
					</thead>
					<tbody>
						<tr>
							<td><span>${receipt.paymentDetails?.kind === "refund" ? "Refund for" : "Payment for"} ${escapeReceiptHtml(receipt.paymentDetails?.invoiceReference || "")}</span><i></i></td>
							<td class="qb-receipt-right">${formatReceiptCurrency(lineNetAmount)}</td>
						</tr>
						<tr aria-hidden="true">
							<td>&nbsp;</td>
							<td>&nbsp;</td>
						</tr>
					</tbody>
				</table>

				<section class="qb-payment-total-row">
					<table class="qb-receipt-small-table qb-payment-total-table">
						<tbody>
							<tr><th>${receipt.paymentDetails?.kind === "refund" ? "AMOUNT REFUNDED" : "TOTAL PAID AMOUNT"}</th><td>${formatReceiptCurrency(totalAmountDue)}</td></tr>
							${
								receipt.paymentDetails
									? `
							<tr><th>${receipt.paymentDetails.kind === "refund" ? "Refund reference:" : "Payment reference:"}</th><td>${escapeReceiptHtml(receipt.paymentDetails.reference || "-")}</td></tr>
							${
								receipt.paymentDetails.kind === "refund"
									? `<tr><th>Amount returned:</th><td>${formatReceiptCurrency(Math.abs(receipt.paymentDetails.amountApplied))}</td></tr>`
									: `<tr><th>Amount tendered:</th><td>${formatReceiptCurrency(Math.abs(receipt.paymentDetails.amountTendered))}</td></tr>
							<tr><th>Change:</th><td>${formatReceiptCurrency(receipt.paymentDetails.change)}</td></tr>`
							}
							<tr><th>Invoice balance before:</th><td>${formatReceiptCurrency(receipt.paymentDetails.balanceBefore)}</td></tr>
							<tr><th>Invoice balance after:</th><td>${formatReceiptCurrency(receipt.paymentDetails.balanceAfter)}</td></tr>
							<tr><th>Invoice payment status:</th><td>${receipt.paymentDetails.balanceAfter > 0 ? "BALANCE REMAINS UNPAID" : "SETTLED"}</td></tr>`
									: ""
							}
							<tr><th>Invoice Reference No.:</th><td>${escapeReceiptHtml(receipt.description.replace(/^Payment for\s*/i, "") || "-")}</td></tr>
						</tbody>
					</table>
				</section>

				${usesCasPos ? receiptComplianceMarkup : looseLeafComplianceMarkup}
			</section>

			<section class="qb-receipt-reminder">
				Reminder: Pursuant to Revenue Regulations No. 12-2013, Accredited Printers are prohibited to require minimum number of booklets for printing of principal and supplementary documents. Violation of this provision may result in the revocation of their accreditation. Should you experience or encounter any instances of non-compliance, you may report to the Revenue District Office for investigation or send an email to contact_us@bir.gov.ph, including the details and proof of claim.
			</section>

			${footerHtml}
		</article>
	`
	}

	const nonVatSales = receipt.nonVatSales
	const exemptSales = receipt.exemptSales
	const hasNonVatBreakdown = nonVatSales !== undefined && exemptSales !== undefined
	const legacyNonVatSales =
		receipt.vatExemptSales ?? Math.max(receipt.grossAmount - receipt.discountAmount, 0)
	const hasRecordedBnpcDiscount = statutoryBreakdown.some(isRecordedBnpcDiscount)
	const programmes = statutoryBreakdown.map(recordedDiscountProgramme)
	const programmeHeading =
		programmes[0] && programmes.every(programme => programme?.heading === programmes[0]?.heading)
			? programmes[0].heading
			: undefined
	const statutoryBreakdownMarkup = statutoryBreakdown.length
		? `<section class="qb-receipt-discount-breakdown${hasRecordedBnpcDiscount ? " qb-receipt-bnpc-breakdown" : ""}${programmeHeading ? " qb-receipt-programme-breakdown" : ""}${compactBenefitDetails ? " qb-receipt-multiple-benefits" : ""}"><strong>${programmeHeading ?? "DISCOUNT AND VAT EXEMPTION BREAKDOWN"}</strong>${statutoryBreakdown
				.map(row => {
					const bnpc = isRecordedBnpcDiscount(row)
					const programme = recordedDiscountProgramme(row)
					const qualifiedPromotion = isRecordedQualifiedPromotion(row)
					const vatLabel =
						Number(row.vatExemptionAmount) === 0
							? "VAT exemption (not applicable)"
							: `VAT exemption (${formatInvoiceDiscountRate(row.vatExemptionRate)})`
					const baseLabel = bnpc
						? "Eligible retail purchases"
						: `Discount base (${row.discountBasis === "retail_price" ? "retail price" : "net of VAT"})`
					const discountRowLabel = qualifiedPromotion
						? "Regular promotional discount"
						: `${programme?.label ?? "Discount"} (${formatInvoiceDiscountRate(row.discountRate)})`
					const retailBasis =
						row.discountBasis === "retail_price"
							? `<tr><th>Discount basis</th><td>VAT-inclusive price. The totals line is this discount net of VAT.</td></tr>`
							: ""
					const minimumReference = qualifiedPromotion
						? `<br /><small>Statutory minimum: ${escapeReceiptHtml(formatInvoiceDiscountRate(row.statutoryDiscountRate))} (reference)</small>`
						: ""
					return `<table class="qb-receipt-small-table"><caption>Line ${escapeReceiptHtml(String(row.lineNo))}: ${escapeReceiptHtml(row.description)}${minimumReference}</caption><tbody><tr><th>${escapeReceiptHtml(baseLabel)}</th><td>${calculatedCurrency(Number(row.discountBase))}</td></tr><tr><th>${escapeReceiptHtml(discountRowLabel)}</th><td>${calculatedCurrency(Number(row.discountAmount))}</td></tr>${retailBasis}<tr><th>${escapeReceiptHtml(vatLabel)}</th><td>${calculatedCurrency(Number(row.vatExemptionAmount))}</td></tr></tbody></table>`
				})
				.join(
					""
				)}${hasRecordedBnpcDiscount ? '<p class="qb-receipt-bnpc-limits"><strong>Statutory weekly limits</strong><br />Eligible purchases: PHP2,500.00; discount: PHP125.00 maximum.<br />Sunday–Saturday; no carryover.</p>' : ""}</section>`
		: scPwdDiscount > 0 && !groupAllocation.length
			? `<section class="qb-receipt-discount-breakdown"><strong>RECORDED STATUTORY DISCOUNT</strong><table class="qb-receipt-small-table"><tbody><tr><th>Discount (rate not recorded)</th><td>${calculatedCurrency(scPwdDiscount)}</td></tr><tr><th>VAT exemption (rate not recorded)</th><td>${receipt.calculationComplete === true && receipt.statutoryDiscountAmount !== undefined && receipt.lessVat !== undefined ? calculatedCurrency(receipt.lessVat) : "Not recorded"}</td></tr></tbody></table></section>`
			: ""
	const regularDiscountMarkup = regularDiscounts?.regularLines.length
		? `<section class="qb-receipt-discount-breakdown qb-receipt-regular-discounts"><strong>REGULAR DISCOUNTS</strong>${regularDiscounts.regularLines
				.map(
					line =>
						`<table class="qb-receipt-small-table"><caption>Line ${line.lineNo}: ${escapeReceiptHtml(line.description)}</caption><tbody><tr><th>Regular discount (${line.rate ? `${line.rate}, ` : ""}${line.basis})</th><td>${calculatedCurrency(Number(line.amount) / 100)}</td></tr></tbody></table>`
				)
				.join("")}</section>`
		: ""
	const showVatBreakdown = settings.showVatBreakdown || requiresMixedVatBreakdown
	const fullyStatutoryExempt =
		statutoryBreakdown.length > 0 &&
		!sellerIsNonVat &&
		!requiresMixedVatBreakdown &&
		receipt.vatableSales === 0 &&
		receipt.outputVat === 0 &&
		(receipt.vatZeroRatedSales ?? 0) === 0 &&
		(receipt.vatExemptSales ?? 0) > 0
	const invoiceQrMarkup =
		receipt.isDraft === true || receipt.documentStatus === "draft"
			? ""
			: invoiceDocumentQrMarkup(receipt.invoiceQrUrl)
	const localRemittanceNote =
		localVat?.remittance === "buyer_goods_ecozone"
			? "Buyer remits via BIR Form 0605"
			: localVat?.remittance === "buyer_withholding"
				? "Buyer remits via BIR Form 1600-VT"
				: "Seller remits this VAT. Included in the amount payable to the seller."
	const vatSalesSummaryMarkup = `
						<table class="qb-receipt-small-table qb-receipt-vat-breakdown">
							${localVat ? "<caption>Sales Tax Breakdown</caption>" : ""}
							<tbody>
								${
									localVat
										? `<tr><th>VATable Local Sales</th><td>${formatReceiptCurrency(localVat.taxableSales)}</td></tr>
								<tr><th>VAT on Local Sales (12%)<br /><small>${localRemittanceNote}</small></th><td>${formatReceiptCurrency(localVat.vatAmount)}</td></tr>
								<tr><th>VAT Exempt Sales</th><td>${formatReceiptCurrency(receipt.vatExemptSales ?? 0)}</td></tr>
								<tr><th>Zero-Rated Sales</th><td>${formatReceiptCurrency(receipt.vatZeroRatedSales ?? 0)}</td></tr>`
										: fullyStatutoryExempt
											? `<tr><th>VAT Exempt Sales</th><td>${calculatedCurrency(receipt.vatExemptSales ?? 0)}</td></tr>`
											: `<tr><th>VATable Sales</th><td>${showVatBreakdown ? calculatedCurrency(receipt.vatableSales) : ""}</td></tr>
								<tr><th>VAT Amount</th><td>${showVatBreakdown ? calculatedCurrency(receipt.outputVat) : ""}</td></tr>
								<tr><th>VAT Exempt Sales</th><td>${calculatedCurrency(receipt.vatExemptSales ?? 0)}</td></tr>
								<tr><th>Zero-Rated Sales</th><td>${calculatedCurrency(receipt.vatZeroRatedSales ?? 0)}</td></tr>`
								}
							</tbody>
						</table>
						<div class="qb-receipt-received ${paymentRecorded ? "qb-receipt-payment-made" : ""}">
							<label><span class="qb-receipt-checkbox ${paymentRecorded ? "is-checked" : ""}"></span> ${paymentRecorded ? "Payment already made" : "Received the amount of"}</label>
							${paymentRecorded ? `<div class="qb-receipt-paid-amount">${formatReceiptCurrency(amountPaid || lineNetAmount)}</div>` : '<div class="qb-receipt-sign-line"></div>'}
							${invoiceQrMarkup}
						</div>
					`
	const percentageAndExemptRows = (pending: boolean) =>
		`<tr><th>Sales Subject to<br />Percentage Tax (SSPT)</th><td>${pending ? "Pending" : calculatedCurrency(nonVatSales ?? 0)}</td></tr><tr><th>Exempt Sales</th><td>${pending ? "Pending" : calculatedCurrency(exemptSales ?? 0)}</td></tr>`
	const nonVatHasBothCategories =
		sellerIsNonVat &&
		(((nonVatSales ?? 0) > 0 && (exemptSales ?? 0) > 0) ||
			(recordedLineTaxTypes.has("non_vat") &&
				(recordedLineTaxTypes.has("vat_exempt") || recordedLineTaxTypes.has("out_of_scope"))))
	const hasVerifiedNonVatBreakdown =
		typeof nonVatSales === "number" &&
		Number.isFinite(nonVatSales) &&
		nonVatSales >= 0 &&
		typeof exemptSales === "number" &&
		Number.isFinite(exemptSales) &&
		exemptSales >= 0
	const pendingExplicitMixedNonVat =
		receipt.taxTreatment === "mixed" && receipt.calculationComplete === false
	const hasRecordedVatAmounts =
		receipt.outputVat > 0 || receipt.vatableSales > 0 || (receipt.vatZeroRatedSales ?? 0) > 0
	// Keep the recorded Non-VAT categories visible, including zero balances.
	// Unclassified legacy snapshots retain their combined recorded sales total.
	const showNonVatCategorySummary =
		isMixedNonVat ||
		nonVatHasBothCategories ||
		pendingExplicitMixedNonVat ||
		hasVerifiedNonVatBreakdown ||
		(hasRecordedVatAmounts && (isNonVat || hasNonVatBreakdown))
	const nonVatSubtitle =
		!localVat && sellerIsNonVat && (isMixedNonVat || nonVatHasBothCategories)
			? "MIXED SALES TRANSACTION"
			: ""
	const receivedAmountMarkup = `
						<div class="qb-receipt-received ${paymentRecorded ? "qb-receipt-payment-made" : ""}">
							<label><span class="qb-receipt-checkbox ${paymentRecorded ? "is-checked" : ""}"></span> ${paymentRecorded ? "Payment already made" : "Received the amount of"}</label>
							${paymentRecorded ? `<div class="qb-receipt-paid-amount">${formatReceiptCurrency(amountPaid || lineNetAmount)}</div>` : '<div class="qb-receipt-sign-line"></div>'}
							${invoiceQrMarkup}
						</div>
					`
	const nonVatSalesSummaryMarkup = (rows: string) => `
						<table class="qb-receipt-small-table qb-receipt-vat-breakdown">
							<tbody>
								${rows}
							</tbody>
						</table>
						${receivedAmountMarkup}
					`
	const vatSummaryMarkup =
		localVat || requiresMixedVatBreakdown
			? vatSalesSummaryMarkup
			: sellerIsNonVat && showNonVatCategorySummary
				? nonVatSalesSummaryMarkup(
						percentageAndExemptRows(
							isMixedNonVat
								? receipt.calculationComplete === false
								: receipt.calculationComplete === false && nonVatSales === 0 && exemptSales === 0
						)
					)
				: !recordedVat && sellerIsNonVat
					? nonVatSalesSummaryMarkup(
							`<tr><th>Non-VAT Sales</th><td>${calculatedCurrency(legacyNonVatSales)}</td></tr>`
						)
					: isVatExempt || isZeroRated
						? nonVatSalesSummaryMarkup(
								`<tr><th>${isVatExempt ? "VAT Exempt Sales" : "Zero-Rated Sales"}</th><td>${calculatedCurrency(isVatExempt ? (receipt.vatExemptSales ?? 0) : (receipt.vatZeroRatedSales ?? 0))}</td></tr>`
							)
						: vatSalesSummaryMarkup
	const groupOrdinary = Number(receipt.groupDiscountAllocation?.ordinaryDiscount || 0)
	const groupStatutory = Number(receipt.groupDiscountAllocation?.totalDiscount || 0)
	const groupDiscountLabel =
		groupRate === "Rate not recorded"
			? discountLabel
			: `Less: Discount (${groupRate})<br /><small>[SC/PWD/NAAC/MOV/SP]</small>`
	const netOfVatStatutory =
		receipt.calculationComplete === true &&
		receipt.discountBase !== undefined &&
		receipt.discountBase !== null
			? discountBase
			: Math.max(discountBase, scPwdDiscount)
	const standingDiscountRow = `<tr><th>${discountLabel}</th><td>${calculatedCurrency(netOfVatStatutory)}</td></tr>`
	const discountRowsMarkup = groupAllocation.length
		? `${groupOrdinary > 0 ? `<tr><th>Less: Regular discount<br /><small>(before statutory)</small></th><td>${calculatedCurrency(groupOrdinary)}</td></tr>` : ""}${!sellerIsNonVat || groupStatutory > 0 ? `<tr><th>${groupDiscountLabel}</th><td>${calculatedCurrency(groupStatutory)}</td></tr>` : ""}`
		: regularDiscounts?.hasRegularDiscount
			? `<tr><th>Less: Regular discount${regularDiscounts.uniformRate ? ` (${regularDiscounts.uniformRate})` : ""}<br /><small>(net of VAT)</small></th><td>${calculatedCurrency(Number(regularDiscounts.regularNet) / 100)}</td></tr>${regularDiscounts.statutoryNet > 0n ? `<tr><th>Less: Statutory discount<br /><small>(net of VAT)</small></th><td>${calculatedCurrency(Number(regularDiscounts.statutoryNet) / 100)}</td></tr>` : ""}`
			: standingDiscountRow
	const groupVatRate = Number(receipt.groupDiscountAllocation?.vatRate ?? "0")
	const groupLessVatCents =
		groupAllocation.length && groupVatRate > 0
			? Math.round((Math.round(totalSales * 100) * groupVatRate) / (1 + groupVatRate))
			: Math.round(lessVat * 100)
	const faceLessVat = groupAllocation.length ? groupLessVatCents / 100 : lessVat
	const faceAmountNetOfVat = groupAllocation.length
		? (Math.round(totalSales * 100) - groupLessVatCents) / 100
		: amountNetOfVat
	const totalsMarkup = localVat
		? `
								<tr><th>Gross Transaction Value</th><td>${formatReceiptCurrency(localVat.grossTransactionValue)}</td></tr>
								${buyerRemitsVat ? `<tr><th>Less: VAT to be remitted by buyer</th><td>${formatReceiptCurrency(localVat.vatAmount)}</td></tr>` : ""}
								<tr><th>Less: Creditable Withholding Tax (CWT)</th><td>${withholdingTax > 0 ? formatReceiptCurrency(withholdingTax) : ""}</td></tr>
								<tr class="qb-receipt-grand"><th>AMOUNT DUE TO SELLER</th><td>${formatReceiptCurrency(localVat.amountDueToSeller)}</td></tr>
					`
		: usesSimplifiedVatTotals
			? `
								<tr><th>${simplifiedSalesLabel}</th><td>${calculatedCurrency(totalSales)}</td></tr>
								${discountRowsMarkup}
								${(sellerIsNonVat || isNonVat || isMixedNonVat || isVatExempt || isZeroRated) && additionalVat === 0 ? "" : `<tr><th>Add: VAT</th><td>${calculatedCurrency(additionalVat)}</td></tr>`}
								<tr><th>Less: Creditable Withholding Tax (CWT)</th><td>${calculatedCurrency(withholdingTax)}</td></tr>
								<tr class="qb-receipt-grand"><th>TOTAL AMOUNT DUE</th><td>${calculatedCurrency(totalAmountDue)}</td></tr>
					`
			: `
								<tr><th>Total Sales<br /><small>(VAT Inclusive)</small></th><td>${calculatedCurrency(totalSales)}</td></tr>
								<tr><th>Less: VAT</th><td>${calculatedCurrency(faceLessVat)}</td></tr>
								<tr><th>Amount : Net of VAT</th><td>${calculatedCurrency(faceAmountNetOfVat)}</td></tr>
								${discountRowsMarkup}
								${(isVatExempt || isZeroRated) && additionalVat === 0 ? "" : `<tr><th>Add: VAT</th><td>${calculatedCurrency(additionalVat)}</td></tr>`}
								<tr><th>Less: Creditable Withholding Tax (CWT)</th><td>${calculatedCurrency(withholdingTax)}</td></tr>
								<tr class="qb-receipt-grand"><th>TOTAL AMOUNT DUE</th><td>${calculatedCurrency(totalAmountDue)}</td></tr>
					`
	const typedBeneficiaryIdNo = receipt.beneficiaryIdNo?.trim()
	const soleGroupBeneficiary = groupAllocation.length === 1 ? groupAllocation[0] : undefined
	const beneficiaryIdNo =
		typedBeneficiaryIdNo || receipt.oscaPwdIdNo?.trim() || soleGroupBeneficiary?.idNo?.trim()
	const printedSignature =
		receipt.cardholderSignature?.trim() || soleGroupBeneficiary?.signature?.trim() || ""
	const beneficiaryIdLabelMarkup = typedBeneficiaryIdNo
		? escapeReceiptHtml(getBeneficiaryIdLabel(receipt.beneficiaryIdType))
		: "SC/PWD/NAAC/MOV/<br />Solo Parent ID No.:"
	const offlineProvisionalMarkup = offlineProvisionalCaptionMarkup(receipt)

	return `
		<article class="qb-receipt-document${localVat ? " qb-receipt-local-vat" : ""}" style="--qb-receipt-accent:${escapeReceiptHtml(settings.accentColor)}">
			<section class="qb-receipt-form">
				<div class="qb-receipt-blue-rule"></div>
				<header class="qb-receipt-header">
					<div class="qb-receipt-seller">
						${logoMarkup}
						<div>
							<div class="qb-receipt-brand">${escapeReceiptHtml(settings.brandName)}</div>
							<div class="qb-receipt-strong">${escapeReceiptHtml(sellerRegisteredName)}</div>
							<div class="qb-receipt-muted">${escapeReceiptHtml(invoiceRegistration)}${taxTreatmentHeaderMarkup}</div>
							<div class="qb-receipt-muted">${escapeReceiptHtml(sellerAddress)}</div>
						</div>
					</div>
					<div class="qb-receipt-title-block">
						<div class="qb-receipt-title">${invoiceHeadingMarkup}</div>
						${annexSubtitle || nonVatSubtitle ? `<div class="qb-receipt-title-subtitle">${annexSubtitle || nonVatSubtitle}</div>` : ""}
						${exemptLegendMarkup}
						${receipt.documentNo.trim() ? `<div class="qb-receipt-number"><span>Invoice No.</span> ${escapeReceiptHtml(receipt.documentNo)}</div>` : ""}
						${offlineProvisionalMarkup}
					</div>
				</header>

				<section class="qb-receipt-sale-row">
					<div class="qb-receipt-sale-checks">
						<label><span class="qb-receipt-checkbox ${receipt.salesType === "cash" ? "is-checked" : ""}"></span> CASH SALES</label>
						<label><span class="qb-receipt-checkbox ${receipt.salesType === "credit" ? "is-checked" : ""}"></span> CHARGE SALES</label>
					</div>
					<div class="qb-receipt-date-box">
						<span>Date:</span>
						<strong>${transactionDate}</strong>
					</div>
				</section>

				<section class="qb-receipt-sold-to">
					<div class="qb-receipt-section-label">SOLD TO:</div>
					<div class="qb-receipt-buyer-row"><span>Registered Name</span><strong>:</strong><em>${escapeReceiptHtml(receipt.customerName || "-")}</em></div>
					<div class="qb-receipt-buyer-row"><span>TIN</span><strong>:</strong><em>${escapeReceiptHtml(receipt.customerTin || "-")}</em></div>
					<div class="qb-receipt-buyer-row"><span>Business Address</span><strong>:</strong><em>${escapeReceiptHtml(receipt.customerAddress || "-")}</em></div>
					${receipt.businessStyle?.trim() ? `<div class="qb-receipt-buyer-row"><span>Business Style</span><strong>:</strong><em>${escapeReceiptHtml(receipt.businessStyle.trim())}</em></div>` : ""}
					${receipt.customerAccountNo?.trim() ? `<div class="qb-receipt-buyer-row"><span>Account No.</span><strong>:</strong><em>${escapeReceiptHtml(receipt.customerAccountNo.trim())}</em></div>` : ""}
				</section>

				<table class="qb-receipt-lines${localVat ? " qb-receipt-local-vat-lines" : ""}">
					<thead>
						<tr>
							<th>Item Description/<br />Nature of Service</th>
							<th>Unit</th>
							<th>Quantity</th>
							<th>Unit Price</th>
							${localVat ? "<th>VAT Treatment and Amount</th>" : ""}
							<th>${localVat ? "Gross Line Amount<br /><small>VAT inclusive</small>" : "Amount"}</th>
						</tr>
					</thead>
					<tbody>
						${lineRows}${blankLineRows}
					</tbody>
				</table>

				<section class="qb-receipt-lower-grid${compactBenefitDetails ? " qb-receipt-compact-benefits" : ""}">
					<div class="qb-receipt-left-summary">
						${showInputTaxLegend ? inputTaxFaceNotice : ""}
						${statutoryBreakdownMarkup}
						${regularDiscountMarkup}
						${vatSummaryMarkup}
					</div>

					<div class="qb-receipt-right-summary">
						<table class="qb-receipt-small-table qb-receipt-totals">
							${localVat ? "<caption>Amount Payable</caption>" : ""}
							<tbody>
								${totalsMarkup}
							</tbody>
						</table>
						<div class="qb-receipt-signature-grid">
							<div class="qb-receipt-beneficiary-id-label">${beneficiaryIdLabelMarkup}</div>
							<div class="qb-receipt-signature-boxes"><span>${escapeReceiptHtml(beneficiaryIdNo || "")}</span></div>
							<div>SC/PWD/NAAC/MOV/<br />Solo Parent Signature:</div>
							<div class="qb-receipt-signature-boxes"><span>${escapeReceiptHtml(printedSignature)}</span></div>
						</div>
					</div>
				</section>
				${statutoryDiscountMarkup}
				${groupAllocationMarkup}
				${chargeMarkup}

				${looseLeafComplianceMarkup}
			</section>

			${footerHtml}
		</article>
	`
}

function formatReceiptDate(value: string) {
	if (!value) return ""
	const date = new Date(value)
	if (Number.isNaN(date.getTime())) return value
	return date.toLocaleDateString("en-PH", {
		month: "2-digit",
		day: "2-digit",
		year: "numeric",
		...(/^\d{4}-\d{2}-\d{2}$/.test(value) ? { timeZone: "UTC" } : {}),
	})
}

export const RECEIPT_DOCUMENT_CSS = `
	.qb-receipt-document {
		background: #ffffff;
		color: #000000;
		font-family: Arial, sans-serif;
		font-size: 10px;
		line-height: 1.1;
		margin: 0 auto;
		max-width: 620px;
		min-height: 880px;
		padding: 24px 42px;
		width: 100%;
	}
	.qb-receipt-page-code {
		font-size: 14px;
		font-weight: 700;
		margin-bottom: 42px;
		text-align: right;
	}
	.qb-receipt-vat-title {
		font-size: 14px;
		margin-bottom: 12px;
		text-align: center;
	}
	.qb-receipt-input-tax-notice {
		color: #000000;
		font-size: 12px;
		font-weight: 800;
		line-height: 1.25;
		margin: 0 auto 12px;
		max-width: 460px;
		text-align: center;
	}
	.qb-receipt-input-tax-notice strong {
		font-weight: 800;
	}
	.qb-receipt-form {
		border: 1px solid #000000;
		margin: 0 auto;
		width: 460px;
	}
	.qb-receipt-blue-rule {
		background: var(--qb-receipt-accent, #000000);
		height: 12px;
		width: 100%;
	}
	.qb-receipt-header {
		display: grid;
		gap: 14px;
		grid-template-columns: minmax(0, 1fr) 155px;
		padding: 20px 20px 8px;
	}
	.qb-receipt-seller {
		display: flex;
		gap: 10px;
		min-width: 0;
	}
	.qb-receipt-logo-image {
		display: block;
		flex: 0 0 auto;
		height: 42px;
		object-fit: contain;
		width: 42px;
	}
	.qb-receipt-brand {
		font-size: 16px;
		line-height: 1;
	}
	.qb-receipt-brand-subtitle {
		color: var(--qb-receipt-accent, #000000);
		font-size: 8px;
		font-weight: 700;
		line-height: 1.1;
		margin-top: 3px;
	}
	.qb-receipt-operated-by {
		font-size: 7px;
		line-height: 1;
		margin-top: 2px;
	}
	.qb-receipt-title-block {
		padding-top: 18px;
		text-align: right;
	}
	.qb-receipt-title {
		align-items: flex-end;
		color: var(--qb-receipt-accent, #000000);
		display: flex;
		flex-direction: column;
		font-size: 22px;
		font-weight: 700;
		gap: 2px;
		line-height: 1;
	}
	.qb-receipt-title-kind {
		color: #111827;
		font-size: 14px;
		font-weight: 500;
		letter-spacing: 0.02em;
		line-height: 1;
	}
	.qb-receipt-title-main {
		font-size: 28px;
		font-weight: 800;
		line-height: 0.95;
	}
	.qb-receipt-title-subtitle {
		color: #000000;
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.04em;
		line-height: 1.15;
		margin-top: 4px;
	}
	.qb-receipt-number {
		color: var(--qb-receipt-accent, #000000);
		font-family: "Times New Roman", serif;
		font-size: 15px;
		line-height: 1.1;
		margin-top: 48px;
	}
	.qb-receipt-muted {
		font-size: 7px;
		line-height: 1.1;
		text-transform: uppercase;
	}
	.qb-receipt-tax-treatment {
		font-size: 8px;
		font-weight: 700;
	}
	.qb-receipt-exempt-legend {
		border: 2px solid #000000;
		display: inline-block;
		font-size: 18px;
		font-weight: 800;
		letter-spacing: 0.08em;
		line-height: 1;
		margin-top: 12px;
		padding: 4px 10px;
		text-align: center;
	}
	.qb-receipt-exempt-legend + .qb-receipt-number {
		margin-top: 6px;
	}
	.qb-payment-receipt-header.qb-payment-exempt-header {
		align-items: start;
		display: grid;
		grid-template-columns: minmax(0, 1fr) 110px;
	}
	.qb-payment-receipt-header.qb-payment-exempt-header .qb-receipt-exempt-legend {
		justify-self: end;
		margin-top: 0;
	}
	.qb-receipt-strong {
		font-size: 9px;
		font-weight: 700;
		line-height: 1.1;
		text-transform: uppercase;
	}
	.qb-receipt-badge {
		border: 1px solid var(--qb-receipt-accent, #000000);
		color: var(--qb-receipt-accent, #000000);
		display: inline-block;
		font-size: 9px;
		margin-top: 5px;
		padding: 2px 6px;
	}
	.qb-receipt-sale-row {
		align-items: end;
		display: grid;
		grid-template-columns: 1fr 190px;
		margin: 0 20px;
	}
	.qb-receipt-sale-checks {
		padding-left: 20px;
	}
	.qb-receipt-sale-checks label,
	.qb-receipt-received label {
		align-items: center;
		display: flex;
		font-size: 9px;
		gap: 4px;
		line-height: 1.05;
	}
	.qb-receipt-checkbox {
		border: 1px solid #6b7280;
		display: inline-block;
		height: 9px;
		position: relative;
		width: 9px;
	}
	.qb-receipt-checkbox.is-checked::after {
		content: "x";
		font-size: 9px;
		left: 1px;
		line-height: 1;
		position: absolute;
		top: -2px;
	}
	.qb-receipt-date-box {
		border: 1px solid #000000;
		display: grid;
		grid-template-columns: 55px 1fr;
		min-height: 29px;
	}
	.qb-receipt-date-box span,
	.qb-receipt-date-box strong {
		align-items: center;
		display: flex;
		font-size: 10px;
		font-weight: 400;
		padding: 0 7px;
	}
	.qb-receipt-date-box strong {
		border-left: 1px solid #000000;
	}
	.qb-receipt-sold-to {
		border: 1px solid #000000;
		margin: 0 20px 8px;
		min-height: 91px;
	}
	.qb-receipt-section-label {
		border-bottom: 1px solid #000000;
		font-size: 11px;
		font-weight: 700;
		line-height: 1.2;
		padding: 4px 6px 3px;
	}
	.qb-receipt-buyer-row {
		display: grid;
		font-size: 10px;
		grid-template-columns: 110px 12px 1fr;
		line-height: 1.2;
		padding: 6px 18px 0;
	}
	.qb-receipt-buyer-row em {
		font-style: normal;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.qb-receipt-lines {
		border-collapse: collapse;
		margin: 0 auto;
		width: 420px;
	}
	.qb-receipt-lines th,
	.qb-receipt-lines td {
		border: 1px solid #000000;
		color: #000000;
		font-size: 10px;
		font-weight: 400;
		height: 24px;
		padding: 2px 5px;
		vertical-align: middle;
	}
	.qb-receipt-lines th {
		background: #e5e5e5;
		text-align: center;
	}
	.qb-receipt-line-tax-treatment {
		display: block;
		font-size: 8px;
		font-weight: 700;
		line-height: 1.15;
		margin-top: 2px;
	}
	.qb-receipt-lines th:nth-child(1),
	.qb-receipt-lines td:nth-child(1) {
		width: 150px;
	}
	.qb-receipt-lines th:nth-child(2),
	.qb-receipt-lines td:nth-child(2) {
		width: 42px;
	}
	.qb-receipt-lines th:nth-child(3),
	.qb-receipt-lines td:nth-child(3) {
		width: 50px;
	}
	.qb-receipt-lines th:nth-child(4),
	.qb-receipt-lines td:nth-child(4) {
		width: 78px;
	}
	.qb-receipt-lines th:nth-child(5),
	.qb-receipt-lines td:nth-child(5) {
		width: 80px;
	}
	.qb-receipt-local-vat .qb-receipt-local-vat-lines {
		table-layout: fixed;
	}
	.qb-receipt-local-vat-lines th,
	.qb-receipt-local-vat-lines td {
		overflow-wrap: anywhere;
	}
	.qb-receipt-local-vat-lines th:nth-child(1),
	.qb-receipt-local-vat-lines td:nth-child(1) {
		width: 29%;
	}
	.qb-receipt-local-vat-lines th:nth-child(2),
	.qb-receipt-local-vat-lines td:nth-child(2) {
		width: 8%;
	}
	.qb-receipt-local-vat-lines th:nth-child(3),
	.qb-receipt-local-vat-lines td:nth-child(3) {
		width: 10%;
	}
	.qb-receipt-local-vat-lines th:nth-child(4),
	.qb-receipt-local-vat-lines td:nth-child(4) {
		width: 15%;
	}
	.qb-receipt-local-vat-lines th:nth-child(5),
	.qb-receipt-local-vat-lines td:nth-child(5) {
		width: 21%;
	}
	.qb-receipt-local-vat-lines th:nth-child(6),
	.qb-receipt-local-vat-lines td:nth-child(6) {
		width: 17%;
	}
	.qb-receipt-local-vat-lines small,
	.qb-receipt-local-vat-cell span {
		font-size: 8px;
	}
	.qb-receipt-local-vat-cell span,
	.qb-receipt-local-vat-cell strong {
		display: block;
		text-align: right;
	}
	.qb-receipt-local-vat-cell strong {
		font-variant-numeric: tabular-nums;
		margin-top: 2px;
	}
	.qb-receipt-center {
		text-align: center !important;
	}
	.qb-receipt-right {
		text-align: right !important;
	}
	.qb-receipt-lower-grid {
		display: grid;
		gap: 16px;
		grid-template-columns: 180px 225px;
		margin: 14px auto 12px;
		width: 420px;
	}
	.qb-receipt-preview-fit .qb-receipt-document {
		box-sizing: border-box;
		max-width: none;
		min-height: 781.2px;
		margin: 0;
		padding: 0;
		zoom: 1;
		width: 536px;
		display: flex;
		flex-direction: column;
	}
	.qb-receipt-preview-fit {
		display: flex;
		justify-content: center;
		overflow: hidden;
	}
	.qb-receipt-preview-fit .qb-receipt-form {
		width: 100%;
	}
	.qb-receipt-preview-fit .qb-receipt-form:not(.qb-payment-receipt-form) {
		display: flex;
		flex-direction: column;
		flex: 1 0 auto;
		min-height: 0;
	}
	.qb-receipt-preview-fit .qb-receipt-form:not(.qb-payment-receipt-form) > * {
		flex-shrink: 0;
	}
	.qb-receipt-preview-fit .qb-receipt-form:not(.qb-payment-receipt-form) .qb-receipt-lines {
		flex: 1 0 auto;
	}
	.qb-receipt-preview-fit .qb-receipt-local-vat .qb-receipt-form:not(.qb-payment-receipt-form) .qb-receipt-local-vat-lines {
		flex: 0 0 auto;
	}
	.qb-receipt-preview-fit .qb-receipt-form:not(.qb-payment-receipt-form) .qb-receipt-compliance {
		margin-top: auto;
	}
	.qb-receipt-preview-fit .qb-receipt-lines,
	.qb-receipt-preview-fit .qb-receipt-lower-grid {
		width: calc(100% - 40px);
	}
	.qb-receipt-preview-fit .qb-receipt-lower-grid {
		grid-template-columns: minmax(0, 0.8fr) minmax(0, 1fr);
	}
	.qb-receipt-small-table {
		border-collapse: collapse;
		width: 100%;
	}
	.qb-receipt-local-vat .qb-receipt-small-table caption {
		border: 1px solid #000000;
		border-bottom: 0;
		font-size: 9px;
		font-weight: 700;
		padding: 5px 6px;
		text-align: left;
	}
	.qb-receipt-local-vat .qb-receipt-grand td {
		font-weight: 700;
	}
	.qb-receipt-small-table th,
	.qb-receipt-small-table td {
		border: 1px solid #000000;
		font-size: 9px;
		font-weight: 400;
		height: 21px;
		padding: 2px 6px;
	}
	.qb-receipt-small-table th {
		text-align: right;
		width: 58%;
	}
	.qb-receipt-small-table td {
		text-align: right;
	}
	.qb-receipt-discount-breakdown {
		break-inside: avoid;
		font-size: 8px;
		margin-bottom: 8px;
	}
	.qb-receipt-discount-breakdown > strong {
		display: block;
		font-size: 8px;
		margin-bottom: 4px;
	}
	.qb-receipt-discount-breakdown caption {
		font-size: 8px;
		overflow-wrap: anywhere;
		padding: 3px 0;
		text-align: left;
	}
	.qb-receipt-bnpc-breakdown > strong,
	.qb-receipt-programme-breakdown > strong {
		font-size: 9px;
		font-weight: 800;
	}
	.qb-receipt-multiple-benefits th,
	.qb-receipt-multiple-benefits td,
	.qb-receipt-compact-benefits .qb-receipt-regular-discounts th,
	.qb-receipt-compact-benefits .qb-receipt-regular-discounts td {
		font-size: 8px;
		height: 18px;
	}
	.qb-receipt-bnpc-limits {
		font-size: 7px;
		line-height: 1.25;
		margin: 4px 0 0;
	}
	.qb-receipt-small-table small {
		font-size: 7px;
		font-weight: 700;
	}
	.qb-receipt-totals {
		margin: 0;
		width: 100%;
	}
	.qb-receipt-totals th {
		font-weight: 700;
	}
	.qb-receipt-grand th {
		font-size: 10px;
		font-weight: 700;
	}
	.qb-receipt-received {
		margin-top: 34px;
		padding-left: 18px;
	}
	.qb-receipt-left-summary:has(.qb-receipt-invoice-qr) {
		display: flex;
		flex-direction: column;
	}
	.qb-receipt-received:has(.qb-receipt-invoice-qr) {
		display: flex;
		flex-direction: column;
		flex: 1 0 auto;
		break-inside: avoid;
		page-break-inside: avoid;
	}
	.qb-receipt-compact-benefits .qb-receipt-received {
		margin-top: 18px;
	}
	.qb-receipt-non-vat-received {
		margin-top: 74px;
	}
	.qb-receipt-sign-line {
		border-top: 1px solid #7a7a7a;
		margin: 24px 0 0 18px;
		width: 115px;
	}
	.qb-receipt-paid-amount {
		border-bottom: 1px solid #7a7a7a;
		font-size: 10px;
		margin: 3px 0 0 18px;
		padding-bottom: 2px;
		text-align: center;
		width: 115px;
	}
	.qb-receipt-signature-grid {
		align-items: start;
		display: grid;
		font-size: 10px;
		grid-template-columns: 1fr 92px;
		margin-top: 12px;
		text-align: right;
	}
	.qb-receipt-signature-boxes span {
		border: 1px solid #000000;
		display: block;
		height: 27px;
	}
	.qb-receipt-signature-boxes span + span {
		border-top: 0;
	}
	.qb-receipt-compliance {
		border-top: 1px solid #000000;
		display: grid;
		font-size: 6px;
		grid-template-columns: 1fr 1.05fr 1fr;
		line-height: 1.1;
		padding: 5px 7px 4px;
	}
	.qb-receipt-invoice-compliance {
		grid-template-columns: 0.85fr 0.95fr 1.2fr;
	}
	.qb-receipt-loose-leaf-compliance {
		grid-template-columns: 1fr 1.1fr;
		gap: 14px;
		font-size: 7px;
		line-height: 1.35;
		padding: 8px 12px;
		overflow-wrap: anywhere;
		break-inside: avoid;
	}
	.qb-payment-receipt-form {
		margin-top: 0;
	}
	.qb-payment-receipt-header {
		display: block;
		padding: 18px 24px 8px;
	}
	.qb-payment-heading-row {
		align-items: end;
		display: grid;
		grid-template-columns: 1fr auto;
		margin: 4px 24px 6px;
	}
	.qb-payment-heading-title {
		align-items: flex-start;
		display: flex;
		flex-direction: column;
		font-size: 17px;
		line-height: 1;
		text-transform: uppercase;
	}
	.qb-payment-number {
		color: #000000;
		font-family: "Times New Roman", serif;
		font-size: 15px;
		line-height: 1;
		text-align: right;
	}
	.qb-payment-meta-row {
		align-items: end;
		display: grid;
		grid-template-columns: 1fr 205px;
		margin: 0 24px;
	}
	.qb-payment-checks {
		padding-left: 18px;
	}
	.qb-payment-checks label {
		align-items: center;
		display: flex;
		font-size: 9px;
		gap: 4px;
		line-height: 1.05;
	}
	.qb-payment-meta-box {
		border: 1px solid #000000;
		display: grid;
		grid-template-columns: 92px 1fr;
	}
	.qb-payment-meta-box span,
	.qb-payment-meta-box strong {
		align-items: center;
		display: flex;
		font-size: 8px;
		font-weight: 400;
		min-height: 15px;
		padding: 0 5px;
	}
	.qb-payment-meta-box strong {
		border-left: 1px solid #000000;
	}
	.qb-payment-meta-box span:nth-child(n + 3),
	.qb-payment-meta-box strong:nth-child(n + 4) {
		border-top: 1px solid #000000;
	}
	.qb-payment-received-from {
		margin-bottom: 12px;
	}
	.qb-payment-lines {
		border-collapse: collapse;
		margin: 0 auto;
		width: 420px;
	}
	.qb-payment-lines th,
	.qb-payment-lines td {
		border: 1px solid #000000;
		color: #000000;
		font-size: 10px;
		font-weight: 400;
		height: 31px;
		padding: 3px 9px;
		vertical-align: middle;
	}
	.qb-payment-lines th {
		background: #e5e5e5;
		text-align: center;
	}
	.qb-payment-lines th:first-child,
	.qb-payment-lines td:first-child {
		width: 330px;
	}
	.qb-payment-lines td:first-child {
		align-items: center;
		display: flex;
		gap: 12px;
	}
	.qb-payment-lines td:first-child i {
		border-top: 1px solid #7a7a7a;
		display: block;
		flex: 1;
		height: 1px;
	}
	.qb-payment-total-row {
		display: flex;
		justify-content: flex-end;
		margin: 14px auto 45px;
		width: 420px;
	}
	.qb-payment-total-table {
		width: 245px;
	}
	.qb-payment-total-table th {
		font-weight: 700;
	}
	.qb-receipt-reminder {
		border: 1px solid #000000;
		font-size: 12px;
		line-height: 1.05;
		margin: 14px auto 0;
		padding: 7px 9px;
		text-align: center;
		width: 460px;
	}
	.qb-receipt-footer-note {
		color: #111827;
		font-size: 10px;
		line-height: 1.25;
		margin: 12px auto 0;
		width: 460px;
	}
	.qb-receipt-footer-note p {
		margin: 0 0 6px;
	}
	.qb-receipt-footer-note + .qb-receipt-footer-note {
		margin-top: 4px;
	}
	.qb-receipt-invoice-qr {
		break-inside: avoid;
		page-break-inside: avoid;
		flex-shrink: 0;
		display: flex;
		justify-content: flex-start;
		padding: 10px 0 0;
	}
	.qb-receipt-received .qb-receipt-invoice-qr {
		/* Align the QR with the summary edge, without moving the acknowledgement. */
		margin-top: auto;
		margin-left: -18px;
	}
	.qb-receipt-invoice-qr > div {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 3px;
	}
	.qb-receipt-invoice-qr svg {
		display: block;
		width: 56px;
		height: 56px;
		background: #ffffff;
	}
	.qb-receipt-statutory-discounts {
		border: 1px solid #000000;
		font-size: 8px;
		line-height: 1.35;
		margin: 10px auto 0;
		padding: 6px 8px;
		width: 460px;
	}
	.qb-receipt-statutory-discounts strong {
		display: block;
		font-size: 8px;
		margin-bottom: 4px;
	}
	.qb-receipt-other-charges {
		border-top: 1px solid #000000;
		font-size: 8px;
		line-height: 1.25;
		padding: 5px 8px;
	}
	.qb-receipt-other-charges strong {
		display: block;
		font-size: 8px;
		margin-bottom: 2px;
	}
	@media (max-width: 720px) {
		.qb-receipt-document {
			overflow-x: auto;
			padding: 18px 12px;
		}
	}
`

export function buildReceiptExportHtml(
	receipt: ReceiptPreviewData,
	template: ReceiptTemplateSettings
) {
	return `<!doctype html>
<html>
<head>
	<meta charset="utf-8" />
	<meta name="viewport" content="width=device-width, initial-scale=1" />
	<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; img-src 'self' https: data:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'" />
	<title>${escapeReceiptHtml(receipt.documentNo || "Draft invoice")}</title>
	<style>
		@page { size: A4 portrait; margin: 18mm; }
		* { box-sizing: border-box; }
		:root {
			--background: #ffffff;
			--foreground: #111827;
			--card: #ffffff;
			--border: #d1d5db;
			--muted-foreground: #6b7280;
		}
		body { background: var(--background); margin: 0; padding: 32px; }
		${RECEIPT_DOCUMENT_CSS}
		@media print {
			body { background: var(--background); padding: 0; }
			.qb-receipt-document { border: 0; min-height: auto; padding: 0; }
		}
	</style>
</head>
<body>
${buildReceiptDocumentMarkup(receipt, template)}
</body>
</html>`
}
