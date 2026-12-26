import { z } from "zod"

import {
	BENEFICIARY_ID_TYPES,
	MAX_INVOICE_NUMBER_DIGITS,
	MIN_INVOICE_NUMBER_DIGITS,
} from "../../../receipt-template.js"
import { STATUTORY_CATEGORY_CODES } from "../../../statutory-benefits.js"

const InvoiceNumberDigitsSchema = z
	.number()
	.int()
	.min(MIN_INVOICE_NUMBER_DIGITS)
	.max(MAX_INVOICE_NUMBER_DIGITS)

const DateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

/**
 * Where an invoice comes from (INV-1). Historical imports first, then paper
 * (manual) invoices, then drafts; everything else is system-issued
 * electronic. Only `electronic` invoices can be credited or delivered.
 */
export const InvoiceSourceSchema = z.enum(["electronic", "draft", "historical", "manual"])

const DateTimeStringSchema = z.string()
const MoneyStringSchema = z.string().min(1)
const NonNegativeMoneyStringSchema = MoneyStringSchema.refine(
	value => Number.isFinite(Number(value)) && Number(value) >= 0,
	"Amount must be zero or greater."
)
const WithholdingAllocationAmountSchema = z
	.string()
	.trim()
	.regex(/^\d{1,14}(?:\.\d{1,2})?$/)
export const WithholdingTaxAllocationSchema = z.strictObject({
	vatable: WithholdingAllocationAmountSchema.optional(),
	zero_rated: WithholdingAllocationAmountSchema.optional(),
	vat_exempt: WithholdingAllocationAmountSchema.optional(),
	non_vat: WithholdingAllocationAmountSchema.optional(),
})
export type WithholdingTaxAllocation = z.infer<typeof WithholdingTaxAllocationSchema>

export const RbeTaxRegimeSchema = z.enum(["rbe_scit", "rbe_gie", "rbe_ith", "rbe_edr"])
export type RbeTaxRegime = z.infer<typeof RbeTaxRegimeSchema>

export const VatOnLocalSalesRemittanceSchema = z.enum([
	"buyer_goods_ecozone",
	"buyer_withholding",
	"seller_b2c",
])
export type VatOnLocalSalesRemittance = z.infer<typeof VatOnLocalSalesRemittanceSchema>

export function vatLocalSalesBuyerType(
	customerType?: string | null
): "business" | "consumer" | null {
	const normalized = customerType?.toLowerCase().replace(/[-\s]/g, "_")
	if (normalized === "company" || normalized === "government") return "business"
	if (normalized === "individual" || normalized === "walk_in") return "consumer"
	return null
}

const vatRemittanceReference = z.string().trim().max(100).optional()
export const VatRemittanceReferencesSchema = z.strictObject({
	form0605Reference: vatRemittanceReference,
	form1600VtReference: vatRemittanceReference,
	form2307Reference: vatRemittanceReference,
})
export type VatRemittanceReferences = z.infer<typeof VatRemittanceReferencesSchema>

export const VatRemittanceReferenceUpdateSchema = z.object({
	id: z.number().int().positive(),
	references: VatRemittanceReferencesSchema,
})

export const VatOnLocalSalesSummarySchema = z.object({
	remittance: VatOnLocalSalesRemittanceSchema,
	taxableSales: WithholdingAllocationAmountSchema,
	vatAmount: WithholdingAllocationAmountSchema,
	grossTransactionValue: WithholdingAllocationAmountSchema,
	amountDueToSeller: WithholdingAllocationAmountSchema,
})
export type VatOnLocalSalesSummary = z.infer<typeof VatOnLocalSalesSummarySchema>

const BeneficiaryIdTypeSchema = z.enum(BENEFICIARY_ID_TYPES)
const VerifiedQuantitySchema = z
	.string()
	.trim()
	.regex(/^\d+(?:\.\d{1,6})?$/)
const VerificationMoneySchema = z
	.string()
	.trim()
	.regex(/^\d+(?:\.\d{1,2})?$/)
export const StatutoryBenefitVerificationSchema = z
	.object({
		identityVerified: z.boolean(),
		personalUseVerified: z.boolean(),
		evidenceReference: z.string().trim().min(1).max(2000),
		scPwd20DocumentsVerified: z.boolean().optional(),
		bnpc: z
			.object({
				bookletVerified: z.boolean(),
				requirementsVerified: z.boolean(),
				remainingWeeklyAmount: VerificationMoneySchema,
				lpgLastPurchaseDate: DateStringSchema.nullable().optional(),
				lpgNoPreviousPurchase: z.boolean().optional(),
				keroseneRemainingLitres: VerifiedQuantitySchema.optional(),
			})
			.strict()
			.optional(),
		soloParent: z
			.object({
				annualIncome: VerificationMoneySchema,
				childBirthDate: DateStringSchema,
				bookletVerified: z.boolean(),
			})
			.strict()
			.optional(),
		naac: z
			.object({
				bookletVerified: z.boolean(),
				equipmentEndorsementVerified: z.boolean().optional(),
			})
			.strict()
			.optional(),
		mov: z
			.object({
				entitlementVerified: z.boolean(),
				dependentEligibilityVerified: z.boolean().optional(),
			})
			.strict()
			.optional(),
	})
	.strict()
const RecordedStatutoryBenefitVerificationSchema = StatutoryBenefitVerificationSchema.extend({
	bnpc: StatutoryBenefitVerificationSchema.shape.bnpc
		.unwrap()
		.extend({ remainingWeeklyDiscountAmount: VerificationMoneySchema.optional() })
		.optional(),
	verifiedById: z.string().min(1),
	verifiedAt: DateTimeStringSchema,
	policyVersion: z.string().min(1),
})
const StatutoryDiscountBreakdownSchema = z.array(
	z.object({
		lineNo: z.number().int().positive(),
		description: z.string(),
		discountRate: MoneyStringSchema.nullable(),
		discountSource: z.enum(["statutory", "regular_promotion"]).optional(),
		statutoryDiscountRate: MoneyStringSchema.optional(),
		discountBase: MoneyStringSchema,
		discountAmount: MoneyStringSchema,
		vatExemptionRate: MoneyStringSchema.nullable(),
		vatExemptionAmount: MoneyStringSchema,
		policyCode: z.enum(STATUTORY_CATEGORY_CODES).optional(),
		policyVersion: z.string().optional(),
		beneficiaryType: BeneficiaryIdTypeSchema.optional(),
		categoryCodes: z.array(z.enum(STATUTORY_CATEGORY_CODES)).optional(),
		capEligibleAmount: MoneyStringSchema.optional(),
		lpgKilograms: VerifiedQuantitySchema.optional(),
		keroseneLitres: VerifiedQuantitySchema.optional(),
		discountBasis: z.enum(["net_of_vat", "retail_price"]).optional(),
		vatTreatment: z.enum(["exempt", "discounted_vat", "preserve_original_vat"]).optional(),
		eligibleGrossAmount: MoneyStringSchema.optional(),
		originalTaxType: z
			.enum(["vatable", "vat_exempt", "zero_rated", "non_vat", "out_of_scope"])
			.optional(),
		originalTaxRate: MoneyStringSchema.optional(),
		originalVatInclusive: z.boolean().optional(),
		totalSalesVatInclusive: MoneyStringSchema.optional(),
		lessVat: MoneyStringSchema.optional(),
		amountNetOfVat: MoneyStringSchema.optional(),
		discountBaseNetOfVat: MoneyStringSchema.optional(),
		outputVat: MoneyStringSchema.optional(),
		netAmount: MoneyStringSchema.optional(),
		revenueAmount: MoneyStringSchema.optional(),
		vatableSales: MoneyStringSchema.optional(),
		vatExemptSales: MoneyStringSchema.optional(),
		vatZeroRatedSales: MoneyStringSchema.optional(),
		sourceDiscountAmount: MoneyStringSchema.optional(),
		originalDiscountAmount: MoneyStringSchema.optional(),
		sourceNetAmount: MoneyStringSchema.optional(),
	})
)
const BeneficiaryIdentityFields = {
	beneficiaryIdType: BeneficiaryIdTypeSchema.nullable().optional(),
	beneficiaryIdNo: z.string().trim().max(120).nullable().optional(),
}

function validateBeneficiaryIdPair(
	input: {
		beneficiaryIdType?: string | null
		beneficiaryIdNo?: string | null
		oscaPwdIdNo?: string
	},
	ctx: z.RefinementCtx
) {
	const hasType = input.beneficiaryIdType !== undefined
	const hasNumber = input.beneficiaryIdNo !== undefined
	if (
		hasType !== hasNumber ||
		Boolean(input.beneficiaryIdType) !== Boolean(input.beneficiaryIdNo?.trim())
	) {
		ctx.addIssue({
			code: "custom",
			path: ["beneficiaryIdNo"],
			message: "Provide both beneficiary ID type and number, or clear both with null.",
		})
	}
	if (
		input.beneficiaryIdType &&
		!["senior_citizen", "pwd"].includes(input.beneficiaryIdType) &&
		input.oscaPwdIdNo?.trim()
	) {
		ctx.addIssue({
			code: "custom",
			path: ["oscaPwdIdNo"],
			message: "Automatic SC/PWD discount cannot use a different beneficiary ID category.",
		})
	}
	if (
		input.beneficiaryIdType &&
		["senior_citizen", "pwd"].includes(input.beneficiaryIdType) &&
		input.oscaPwdIdNo?.trim() &&
		input.beneficiaryIdNo?.trim() !== input.oscaPwdIdNo.trim()
	) {
		ctx.addIssue({
			code: "custom",
			path: ["beneficiaryIdNo"],
			message: "Beneficiary ID number must match the ID used for the automatic SC/PWD discount.",
		})
	}
}

export const salesInvoiceStatuses = [
	"draft",
	"posted",
	"paid",
	"partially_paid",
	"voided",
	"refunded",
	"cancelled",
] as const
export const SalesInvoiceStatusSchema = z.enum(salesInvoiceStatuses)

export const paymentStatuses = ["unconfirmed", "unpaid", "partially_paid", "paid"] as const
export const PaymentStatusSchema = z.enum(paymentStatuses)

export const postingStatuses = ["not_posted", "posted"] as const
export const PostingStatusSchema = z.enum(postingStatuses)

export const salesTypes = ["cash", "credit"] as const
export const SalesTypeSchema = z.enum(salesTypes)

export const invoiceDocumentTypes = [
	"sales_invoice",
	"service_invoice",
	"commercial_invoice",
] as const
export const InvoiceDocumentTypeSchema = z.enum(invoiceDocumentTypes)

export const salesPaymentMethods = [
	"cash",
	"card",
	"ewallet",
	"bank_transfer",
	"check",
	"credit",
] as const
export const SalesPaymentMethodSchema = z.enum(salesPaymentMethods)

export const receiptTemplateTypes = [
	"vat_invoice",
	"non_vat_invoice",
	"vat_exempt_invoice",
	"vat_zero_rated_invoice",
	"non_vat_mixed_invoice",
	"payment_receipt",
] as const
export const ReceiptTemplateTypeSchema = z.enum(receiptTemplateTypes)
export const SellerVatRegistrationTypeSchema = z.enum(["vat", "non_vat", "unconfigured"])
export const ReceiptTaxTreatmentSchema = z.enum([
	"vatable",
	"vat_exempt",
	"zero_rated",
	"non_vat",
	"out_of_scope",
	"mixed",
])

const RecordOriginSchema = z.enum(["system_issued", "historical"])
export const SalesChannelSchema = z.enum(["online", "physical"])
const HistoricalEvidenceTypeSchema = z.enum(["client_ledger_extract", "original_invoice"])
const HistoricalCaptureFields = {
	sourceCustomerName: z.string().trim().min(1).max(240).optional(),
	sourceCustomerTin: z.string().trim().max(40).optional(),
	sourceCustomerAddress: z.string().trim().max(1000).optional(),
	recordOrigin: RecordOriginSchema.optional(),
	originalInvoiceNo: z.string().trim().min(1).max(100).optional(),
	sourceReference: z.string().trim().min(1).max(1000).optional(),
	evidenceType: HistoricalEvidenceTypeSchema.optional(),
	historicalSellerVatRegistrationType: z.enum(["vat", "non_vat"]).optional(),
	historicalFactsConfirmed: z.boolean().optional(),
	historicalReceivableConfirmed: z.boolean().optional(),
}

export const SalesInvoiceLineSchema = z.object({
	excludeFromStatutoryBenefit: z.boolean().optional(),
	id: z.number().int().positive(),
	lineNo: z.number().int().positive(),
	productServiceId: z.number().int().positive().nullable(),
	unit: z.string(),
	description: z.string(),
	quantity: MoneyStringSchema,
	unitPrice: MoneyStringSchema,
	discountAmount: MoneyStringSchema,
	taxConfigId: z.number().int().positive().nullable(),
	taxType: ReceiptTaxTreatmentSchema.exclude(["mixed"]).nullable().optional(),
	vatInclusive: z.boolean(),
	vatAmount: MoneyStringSchema,
	localSalesVatAmount: WithholdingAllocationAmountSchema.optional(),
	netAmount: MoneyStringSchema,
	grossAmount: MoneyStringSchema,
})

export const CreateSalesInvoiceLineSchema = z.object({
	excludeFromStatutoryBenefit: z.boolean().optional(),
	historicalTaxType: ReceiptTaxTreatmentSchema.exclude(["mixed"]).optional(),
	recordedVatAmount: NonNegativeMoneyStringSchema.optional(),
	productServiceId: z.number().int().positive().optional(),
	unit: z.string().trim().max(40).optional(),
	description: z.string().optional(),
	quantity: MoneyStringSchema,
	unitPrice: MoneyStringSchema,
	discountAmount: MoneyStringSchema.optional(),
	taxConfigId: z.number().int().positive().optional(),
	vatExemptionRate: z
		.string()
		.regex(/^\d+(?:\.\d{1,6})?$/)
		.optional(),
	vatInclusive: z.boolean().default(true),
})

export const SalesPaymentSchema = z.object({
	id: z.number().int().positive(),
	paymentMethod: SalesPaymentMethodSchema,
	amount: MoneyStringSchema,
	referenceNo: z.string().nullable(),
	receivedAt: DateTimeStringSchema,
	receivedById: z.string().nullable(),
})

export const SalesInvoiceSchema = z.object({
	// Register mode only (INV-1): the row's source and buyer display name.
	source: InvoiceSourceSchema.optional(),
	buyerName: z.string().nullable().optional(),
	// Detail mode only (Release 2 QA): cash collected, without withholding settled.
	cashPaid: MoneyStringSchema.optional(),
	offlineReference: z.string().nullable().optional(),
	offlineCreatedAt: DateTimeStringSchema.nullable().optional(),
	offlineProvisionalNumber: z.string().nullable().optional(),
	finalNumber: z.string().nullable().optional(),
	renumberedAt: DateTimeStringSchema.nullable().optional(),
	renumberReason: z.string().nullable().optional(),
	statutoryBenefitVerification: RecordedStatutoryBenefitVerificationSchema.nullable().optional(),
	statutoryDiscountBreakdown: StatutoryDiscountBreakdownSchema.nullable().optional(),
	sourceCustomerName: z.string().nullable().optional(),
	sourceCustomerTin: z.string().nullable().optional(),
	sourceCustomerAddress: z.string().nullable().optional(),
	recordOrigin: RecordOriginSchema.optional(),
	originalInvoiceNo: z.string().nullable().optional(),
	salesChannel: SalesChannelSchema.nullable().optional(),
	vatOnLocalSales: VatOnLocalSalesSummarySchema.nullish(),
	sourceReference: z.string().nullable().optional(),
	evidenceType: HistoricalEvidenceTypeSchema.nullable().optional(),
	historicalSellerVatRegistrationType: z.enum(["vat", "non_vat"]).nullable().optional(),
	historicalFactsConfirmed: z.boolean().optional(),
	historicalReceivableConfirmed: z.boolean().optional(),
	postingError: z.string().optional(),
	sellerVatRegistrationType: SellerVatRegistrationTypeSchema.nullable().optional(),
	id: z.number().int().positive(),
	companyId: z.string(),
	branchId: z.number().int().positive().nullable(),
	terminalId: z.number().int().positive().nullable(),
	customerId: z.number().int().positive().nullable(),
	cashierId: z.string().nullable(),
	receiptNo: z.string(),
	invoiceNo: z.string().nullable(),
	primaryDocumentNo: z.string(),
	documentType: InvoiceDocumentTypeSchema,
	documentLabel: z.string(),
	transactionNo: z.string(),
	transactionDate: DateStringSchema.nullable(),
	dueDate: DateStringSchema.nullable(),
	salesType: SalesTypeSchema,
	businessStyle: z.string().nullable(),
	terms: z.string().nullable(),
	oscaPwdIdNo: z.string().nullable(),
	...BeneficiaryIdentityFields,
	discountBeneficiaryName: z.string().nullable(),
	discountBeneficiaryAddress: z.string().nullable(),
	cardholderSignature: z.string().nullable(),
	buyerEmail: z.string().nullable().optional(),
	buyerDeliveryStatus: z.enum(["pending", "sent", "failed", "unknown"]).nullable().optional(),
	buyerDeliveryAt: DateTimeStringSchema.nullable().optional(),
	/** Posted credit memos on this invoice, in lists only. Absent without one; `netAmount` never changes. */
	creditedAmount: z.string().optional(),
	buyerAccessModes: z.array(z.enum(["email", "link", "qr", "legacy"])).optional(),
	buyerCreatedModes: z.array(z.enum(["link", "qr"])).optional(),
	/** In lists: the invoice's link from an email was opened. */
	buyerEmailReceived: z.boolean().optional(),
	/** In lists: what the email provider reported for the latest buyer email. Absent without a report. */
	buyerEmailProviderStatus: z
		.enum(["delivered", "delayed", "opened", "bounced", "complained"])
		.optional(),
	sendToBuyerOnPost: z.boolean().nullable().optional(),
	manualSerial: z.string().nullable().optional(),
	downtimeReason: z.string().nullable().optional(),
	downtimeFrom: z.string().nullable().optional(),
	downtimeTo: z.string().nullable().optional(),
	groupDiscountAllocation: z
		.object({
			mode: z.enum(["per_person", "exclusive_items", "separate_invoice"]).optional(),
			headCount: z.number().int(),
			qualifiedCount: z.number().int().optional(),
			vatRate: z.string(),
			ordinaryDiscount: z.string().optional(),
			remarks: z.string().optional(),
			totalDiscount: z.string(),
			totalVatExempt: z.string(),
			totalVatExemption: z.string().optional(),
			totalNet: z.string(),
			totalDue: z.string().optional(),
			allocations: z.array(
				z.object({
					name: z.string(),
					idNo: z.string(),
					tin: z.string().nullable(),
					signature: z.string().nullable(),
					classification: z.string(),
					shareInclusive: z.string(),
					vatExclusive: z.string().optional(),
					vatExemptAmount: z.string(),
					vatExemption: z.string().optional(),
					vatAmount: z.string().optional(),
					vatTreatment: z.enum(["exempt", "preserve_vat"]).optional(),
					rate: z.string().optional(),
					discount: z.string(),
					amountDue: z.string().optional(),
					net: z.string(),
				})
			),
		})
		.nullable()
		.optional(),
	status: SalesInvoiceStatusSchema,
	paymentStatus: PaymentStatusSchema,
	postingStatus: PostingStatusSchema,
	notes: z.string().nullable(),
	grossAmount: MoneyStringSchema,
	discountAmount: MoneyStringSchema,
	vatableAmount: MoneyStringSchema,
	vatExemptAmount: MoneyStringSchema,
	zeroRatedAmount: MoneyStringSchema,
	outputVatAmount: MoneyStringSchema,
	netAmount: MoneyStringSchema,
	scPwdDiscount: MoneyStringSchema,
	withholdingTax: MoneyStringSchema,
	withholdingTaxAllocation: WithholdingTaxAllocationSchema.nullish(),
	additionalVat: MoneyStringSchema,
	totalAmountDue: MoneyStringSchema,
	amountPaid: MoneyStringSchema,
	balanceDue: MoneyStringSchema,
	canonicalJournalEntryId: z.number().int().positive().nullable(),
	batchNo: z.string().nullable(),
	bookRecordIds: z.array(z.number().int().positive()),
	postedAt: DateTimeStringSchema.nullable(),
	printedAt: DateTimeStringSchema.nullable(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
	lineItems: z.array(SalesInvoiceLineSchema),
	payments: z.array(SalesPaymentSchema),
})

export const ListSalesInvoicesSchema = z.object({
	search: z.string().optional(),
	status: SalesInvoiceStatusSchema.optional(),
	branchId: z.number().int().positive().optional(),
	terminalId: z.number().int().positive().optional(),
	customerId: z.number().int().positive().optional(),
	// Register mode (INV-1): with `limit`, the server pages, filters these in
	// the query and checks the register's page grant. Without it, the list is
	// unchanged.
	from: DateStringSchema.optional(),
	to: DateStringSchema.optional(),
	source: InvoiceSourceSchema.optional(),
	limit: z.number().int().min(1).max(100).optional(),
	offset: z.number().int().min(0).max(1_000_000).optional(),
})

export const SalesInvoiceIdSchema = z.object({
	id: z.number().int().positive(),
})

export const RecordSalesInvoicePrintSchema = SalesInvoiceIdSchema.extend({
	mode: z.enum(["download", "pdf"]),
})

export const CreateSalesInvoiceSchema = z
	.object({
		statutoryBenefitVerification: StatutoryBenefitVerificationSchema.nullable().optional(),
		...HistoricalCaptureFields,
		companyId: z.string().min(1),
		branchId: z.number().int().positive().optional(),
		terminalId: z.number().int().positive().optional(),
		customerId: z.number().int().positive().optional(),
		salesChannel: SalesChannelSchema.nullable().optional(),
		vatOnLocalSalesRemittance: VatOnLocalSalesRemittanceSchema.nullish(),
		cashierId: z.string().optional(),
		transactionDate: DateStringSchema.describe(
			"Electronic date preview; the server sets the Philippine issuance date. Manual paper and historical records retain their original invoice date."
		),
		dueDate: DateStringSchema.optional(),
		documentType: InvoiceDocumentTypeSchema.default("sales_invoice"),
		salesType: SalesTypeSchema.default("cash"),
		businessStyle: z.string().trim().max(160).optional(),
		terms: z.string().trim().max(120).optional(),
		oscaPwdIdNo: z.string().trim().max(120).optional(),
		...BeneficiaryIdentityFields,
		discountBeneficiaryName: z.string().trim().max(160).optional(),
		discountBeneficiaryAddress: z.string().trim().max(300).optional(),
		cardholderSignature: z.string().trim().max(200).optional(),
		buyerEmail: z.string().trim().max(160).optional(),
		sendToBuyerOnPost: z.boolean().optional(),
		/** Save without posting. The draft has no invoice number; posting gives the next one. */
		saveAsDraft: z.boolean().optional(),
		manualSerial: z.string().trim().max(40).optional(),
		downtimeReason: z.string().trim().max(300).optional(),
		downtimeFrom: z
			.string()
			.regex(/^\d{4}-\d{2}-\d{2}$/)
			.optional(),
		downtimeTo: z
			.string()
			.regex(/^\d{4}-\d{2}-\d{2}$/)
			.optional(),
		issuingBranchCode: z
			.string()
			.regex(/^\d{5}$/)
			.optional(),
		reservedOfficialNumber: z.number().int().positive().optional(),
		deviceId: z
			.string()
			.trim()
			.regex(/^[A-Za-z0-9_-]{4,64}$/)
			.optional(),
		groupDiscountReviewedForDate: DateStringSchema.optional(),
		groupHeadCount: z.number().int().positive().max(100).optional(),
		groupDiscountMode: z.enum(["per_person", "exclusive_items", "separate_invoice"]).optional(),
		groupBeneficiaries: z
			.array(
				z.object({
					name: z.string().trim().min(1).max(160),
					idNo: z.string().trim().min(1).max(120),
					tin: z.string().trim().max(20).optional(),
					signature: z.string().trim().max(200).optional(),
					classification: z.enum(BENEFICIARY_ID_TYPES),
					exclusiveShare: z.number().positive().optional(),
				})
			)
			.max(20)
			.optional(),
		scPwdDiscount: NonNegativeMoneyStringSchema.default("0.00"),
		withholdingTax: NonNegativeMoneyStringSchema.default("0.00"),
		withholdingTaxAllocation: WithholdingTaxAllocationSchema.nullish(),
		additionalVat: NonNegativeMoneyStringSchema.default("0.00"),
		ownBilling: z.boolean().optional(),
		referenceInvoiceNo: z.string().trim().max(40).optional(),
		notes: z.string().optional(),
		lineItems: z.array(CreateSalesInvoiceLineSchema).min(1),
	})
	.superRefine(validateBeneficiaryIdPair)

/**
 * INV-5: the input of a totals preview. It is the draft-save body, so a
 * preview and the save that follows are priced from the same request.
 */
export const PreviewSalesInvoiceTotalsSchema = CreateSalesInvoiceSchema

/** The fields a refused preview can name (INV-5 AC3). */
export const salesInvoicePreviewFields = [
	"customerId",
	"productServiceId",
	"quantity",
	"unitPrice",
	"discountAmount",
	"taxConfigId",
	"withholdingTax",
	"vatOnLocalSalesRemittance",
	"statutoryBenefitVerification",
] as const

/**
 * One reason a preview was refused: the 1-based line it is about (`null` for
 * the whole invoice), the field it names when it names one, and the server's
 * message. Sent as `data.fieldErrors` on the 400.
 */
export const SalesInvoicePreviewFieldErrorSchema = z.object({
	line: z.number().int().positive().nullable(),
	field: z.enum(salesInvoicePreviewFields).nullable(),
	message: z.string(),
})

/** One priced line of a preview: a saved line without its ID. */
export const SalesInvoiceTotalsPreviewLineSchema = SalesInvoiceLineSchema.omit({
	id: true,
}).extend({
	/** RON-419: the verified benefit applied to the line; absent without one. */
	benefit: z
		.object({
			vatExemptionAmount: MoneyStringSchema,
			discountAmount: MoneyStringSchema,
			regularPromotion: z.boolean(),
		})
		.optional(),
})

/**
 * INV-5: the server's totals for an unsaved invoice. Nothing is written and
 * no number is allocated; `preview` is always true so a client can't mistake
 * it for a saved invoice. Every amount is a decimal string (P05).
 */
export const SalesInvoiceTotalsPreviewSchema = z.object({
	preview: z.literal(true),
	/** The Philippine business date the server priced it for (P06). */
	transactionDate: DateStringSchema,
	sellerVatRegistrationType: SellerVatRegistrationTypeSchema,
	grossAmount: MoneyStringSchema,
	discountAmount: MoneyStringSchema,
	vatableAmount: MoneyStringSchema,
	vatExemptAmount: MoneyStringSchema,
	zeroRatedAmount: MoneyStringSchema,
	outputVatAmount: MoneyStringSchema,
	netAmount: MoneyStringSchema,
	statutoryDiscountAmount: MoneyStringSchema,
	withholdingTax: MoneyStringSchema,
	amountDue: MoneyStringSchema,
	vatOnLocalSales: VatOnLocalSalesSummarySchema.nullish(),
	/** RON-419: the summary rows of the invoice form; absent from an older server. */
	salesSummary: z
		.object({
			totalSalesVatInclusive: MoneyStringSchema,
			lessVat: MoneyStringSchema,
			amountNetOfVat: MoneyStringSchema,
			discountBase: MoneyStringSchema,
			nonVatSales: MoneyStringSchema,
			exemptSales: MoneyStringSchema,
			amountDueBeforeVat: MoneyStringSchema,
			statutoryBenefit: z.boolean(),
		})
		.optional(),
	lines: z.array(SalesInvoiceTotalsPreviewLineSchema),
})

export const UpdateSalesInvoiceSchema = z
	.object({
		statutoryBenefitClearConfirmed: z.boolean().optional(),
		statutoryBenefitVerification: StatutoryBenefitVerificationSchema.nullable().optional(),
		...HistoricalCaptureFields,
		id: z.number().int().positive(),
		companyId: z.string().min(1),
		branchId: z.number().int().positive().optional(),
		terminalId: z.number().int().positive().optional(),
		customerId: z.number().int().positive().optional(),
		salesChannel: SalesChannelSchema.nullable().optional(),
		vatOnLocalSalesRemittance: VatOnLocalSalesRemittanceSchema.nullish(),
		cashierId: z.string().optional(),
		transactionDate: DateStringSchema.describe(
			"Electronic date preview; a draft cannot set its own issuance date. Manual paper and historical records retain their original invoice date."
		),
		dueDate: DateStringSchema.optional(),
		documentType: InvoiceDocumentTypeSchema.default("sales_invoice"),
		salesType: SalesTypeSchema.default("cash"),
		businessStyle: z.string().trim().max(160).optional(),
		terms: z.string().trim().max(120).optional(),
		oscaPwdIdNo: z.string().trim().max(120).optional(),
		...BeneficiaryIdentityFields,
		discountBeneficiaryName: z.string().trim().max(160).optional(),
		discountBeneficiaryAddress: z.string().trim().max(300).optional(),
		cardholderSignature: z.string().trim().max(200).optional(),
		buyerEmail: z.string().trim().max(160).optional(),
		sendToBuyerOnPost: z.boolean().optional(),
		manualSerial: z.string().trim().max(40).optional(),
		downtimeReason: z.string().trim().max(300).optional(),
		downtimeFrom: z
			.string()
			.regex(/^\d{4}-\d{2}-\d{2}$/)
			.optional(),
		downtimeTo: z
			.string()
			.regex(/^\d{4}-\d{2}-\d{2}$/)
			.optional(),
		issuingBranchCode: z
			.string()
			.regex(/^\d{5}$/)
			.optional(),
		groupDiscountReviewedForDate: DateStringSchema.optional(),
		groupHeadCount: z.number().int().positive().max(100).optional(),
		groupDiscountMode: z.enum(["per_person", "exclusive_items", "separate_invoice"]).optional(),
		groupBeneficiaries: z
			.array(
				z.object({
					name: z.string().trim().min(1).max(160),
					idNo: z.string().trim().min(1).max(120),
					tin: z.string().trim().max(20).optional(),
					signature: z.string().trim().max(200).optional(),
					classification: z.enum(BENEFICIARY_ID_TYPES),
					exclusiveShare: z.number().positive().optional(),
				})
			)
			.max(20)
			.optional(),
		scPwdDiscount: NonNegativeMoneyStringSchema.default("0.00"),
		withholdingTax: NonNegativeMoneyStringSchema.default("0.00"),
		withholdingTaxAllocation: WithholdingTaxAllocationSchema.nullish(),
		additionalVat: NonNegativeMoneyStringSchema.default("0.00"),
		ownBilling: z.boolean().optional(),
		referenceInvoiceNo: z.string().trim().max(40).optional(),
		notes: z.string().optional(),
		lineItems: z.array(CreateSalesInvoiceLineSchema).min(1),
	})
	.superRefine(validateBeneficiaryIdPair)

export const PostSalesInvoiceSchema = z.object({
	id: z.number().int().positive(),
})

export const MeetingFeeBreakdownSchema = z.object({
	notarialFeePhp: z.number().int().nonnegative(),
	convenienceFeePhp: z.number().int().nonnegative(),
	processingFeePhp: z.number().int().nonnegative(),
	vatPhp: z.number().int().nonnegative(),
	totalPhp: z.number().int().nonnegative(),
})

export const RecordQlegalPlatformFeeSchema = z.object({
	companyId: z.string().min(1).default("quanby-company-demo"),
	appointmentId: z.string().min(1).max(160),
	appointmentTitle: z.string().max(240).optional(),
	generatedAt: DateTimeStringSchema.optional(),
	paymentReferenceNo: z.string().max(160).optional(),
	paymentMethod: SalesPaymentMethodSchema.default("ewallet"),
	branchId: z.number().int().positive().optional(),
	terminalId: z.number().int().positive().optional(),
	feeBreakdown: MeetingFeeBreakdownSchema,
})

export const RecordQlegalSalesInvoiceSchema = z.object({
	companyId: z.string().min(1).default("quanby-company-demo"),
	externalInvoiceId: z.string().min(1).max(160),
	customerId: z.number().int().positive().optional(),
	customerNo: z.string().min(1).max(80).optional(),
	customerName: z.string().min(1).max(160).optional(),
	customerTin: z.string().max(60).optional(),
	customerEmail: z.string().max(160).optional(),
	customerPhone: z.string().max(80).optional(),
	customerAddress: z.string().max(300).optional(),
	branchId: z.number().int().positive().optional(),
	terminalId: z.number().int().positive().optional(),
	cashierId: z.string().optional(),
	transactionDate: DateStringSchema,
	dueDate: DateStringSchema.optional(),
	salesType: SalesTypeSchema.default("credit"),
	notes: z.string().optional(),
	lineItems: z.array(CreateSalesInvoiceLineSchema).min(1),
})

// QLegal QREDITS purchases have a fixed document type, description and price basis.
export const RecordQlegalServiceInvoiceSchema = RecordQlegalSalesInvoiceSchema.omit({
	lineItems: true,
	cashierId: true,
})
	.extend({
		companyId: z.string().trim().min(1),
		externalInvoiceId: z
			.string()
			.trim()
			.min(1)
			.max(160)
			.regex(/^[A-Za-z0-9_-]+$/, "Use letters, numbers, underscores or hyphens."),
		documentType: z.literal("service_invoice").default("service_invoice"),
		priceBasis: z.literal("vat_exclusive").default("vat_exclusive"),
		unit: z.literal("PCS").default("PCS"),
		quantity: z
			.string()
			.regex(/^[1-9]\d{0,7}$/, "Quantity must be a positive whole-number string."),
		unitPrice: z
			.string()
			.regex(/^\d{1,8}(\.\d{1,2})?$/, "Use a positive PHP amount with at most two decimal places.")
			.refine(value => Number(value) > 0),
		transactionDate: z.iso.date(),
		dueDate: z.iso.date().optional(),
	})
	.strict()
	.refine(
		input =>
			Boolean(
				input.customerId ||
				(input.customerNo && input.customerName && input.customerTin && input.customerAddress)
			),
		{
			message: "Provide customerId, or customerNo, customerName, customerTin and customerAddress.",
		}
	)
	.refine(input => Number(input.quantity) * Number(input.unitPrice) <= 100000000000, {
		message: "Invoice subtotal exceeds the supported limit.",
	})

export const InvoicePdfSchema = z.object({
	invoiceId: z.number().int().positive(),
	pdfUrl: z.string().url(),
	pdfUrlExpiresAt: z.string(),
	pdfGeneratedAt: z.string(),
	pdfSha256: z.string(),
})

export const QlegalServiceInvoiceSchema = SalesInvoiceSchema.extend(InvoicePdfSchema.shape)

export const ReceiptTemplateSchema = z.object({
	id: z.number().int().positive().nullable(),
	companyId: z.string().min(1),
	templateType: ReceiptTemplateTypeSchema,
	invoiceNumberDigits: InvoiceNumberDigitsSchema,
	brandName: z.string(),
	brandSubtitle: z.string(),
	logoUrl: z.string(),
	logoAlt: z.string(),
	sellerRegisteredName: z.string(),
	sellerTin: z.string(),
	sellerVatRegistrationType: SellerVatRegistrationTypeSchema,
	sellerAddress: z.string(),
	documentTitle: z.string(),
	accentColor: z.string(),
	footerHtml: z.string(),
	showVatBreakdown: z.boolean(),
	showDraftBadge: z.boolean(),
	createdAt: DateTimeStringSchema.nullable(),
	updatedAt: DateTimeStringSchema.nullable(),
})

export const GetReceiptTemplateSchema = z.object({
	companyId: z.string().min(1),
	templateType: ReceiptTemplateTypeSchema.default("vat_invoice"),
})

export const UpdateReceiptTemplateSchema = z.object({
	companyId: z.string().min(1),
	templateType: ReceiptTemplateTypeSchema.default("vat_invoice"),
	invoiceNumberDigits: InvoiceNumberDigitsSchema.optional(),
	brandName: z.string().min(1).max(80),
	brandSubtitle: z.string().max(120),
	logoUrl: z.string().max(1000),
	logoAlt: z.string().max(120),
	sellerRegisteredName: z.string().max(120),
	sellerTin: z.string().max(60),
	sellerAddress: z.string().max(300),
	documentTitle: z.string().min(1).max(60),
	accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
	footerHtml: z.string().max(4000),
	showVatBreakdown: z.boolean(),
	showDraftBadge: z.boolean(),
})

export const SalesInvoiceReceiptPreviewSchema = z.object({
	vatOnLocalSales: VatOnLocalSalesSummarySchema.nullish(),
	offlineReference: z.string().nullable().optional(),
	offlineCreatedAt: DateTimeStringSchema.nullable().optional(),
	offlineProvisionalNumber: z.string().nullable().optional(),
	finalNumber: z.string().nullable().optional(),
	renumberReason: z.string().nullable().optional(),
	statutoryBenefitVerification: RecordedStatutoryBenefitVerificationSchema.nullable().optional(),
	statutoryDiscountBreakdown: StatutoryDiscountBreakdownSchema.nullable().optional(),
	invoiceId: z.number().int().positive(),
	documentLabel: z.string(),
	taxTreatment: ReceiptTaxTreatmentSchema.optional(),
	vatAndPercentageTaxExempt: z.boolean().optional(),
	taxpayerName: z.string(),
	tradeName: z.string(),
	tin: z.string(),
	sellerVatRegistrationType: SellerVatRegistrationTypeSchema,
	registeredAddress: z.string(),
	branchCode: z.string(),
	softwareVersion: z.string(),
	posSupplierName: z.string().nullable(),
	posSupplierTin: z.string().nullable(),
	posSupplierAddress: z.string().nullable(),
	posSupplierAccreditationNo: z.string().nullable(),
	posSupplierAccreditationIssuedAt: DateStringSchema.nullable(),
	posSupplierAccreditationValidUntil: DateStringSchema.nullable(),
	branchName: z.string(),
	branchAddress: z.string(),
	terminalCode: z.string(),
	min: z.string(),
	serialNo: z.string(),
	atpNo: z.string(),
	atpIssuedAt: DateStringSchema.nullable().optional(),
	atpValidUntil: DateStringSchema.nullable().optional(),
	looseLeafPermitNo: z.string().optional(),
	looseLeafPermitIssuedAt: DateStringSchema.nullable().optional(),
	looseLeafPermitValidUntil: DateStringSchema.nullable().optional(),
	eInvoicePermitNo: z.string().nullable().optional(),
	eInvoicePermitIssuedAt: DateStringSchema.nullable().optional(),
	eInvoicePermitValidUntil: DateStringSchema.nullable().optional(),
	groupDiscountAllocation: z
		.object({
			mode: z.enum(["per_person", "exclusive_items", "separate_invoice"]).optional(),
			headCount: z.number().int(),
			qualifiedCount: z.number().int().optional(),
			vatRate: z.string(),
			ordinaryDiscount: z.string().optional(),
			remarks: z.string().optional(),
			totalDiscount: z.string(),
			totalVatExempt: z.string(),
			totalVatExemption: z.string().optional(),
			totalNet: z.string(),
			totalDue: z.string().optional(),
			allocations: z.array(
				z.object({
					name: z.string(),
					idNo: z.string(),
					tin: z.string().nullable(),
					signature: z.string().nullable(),
					classification: z.string(),
					shareInclusive: z.string(),
					vatExclusive: z.string().optional(),
					vatExemptAmount: z.string(),
					vatExemption: z.string().optional(),
					vatAmount: z.string().optional(),
					vatTreatment: z.enum(["exempt", "preserve_vat"]).optional(),
					rate: z.string().optional(),
					discount: z.string(),
					amountDue: z.string().optional(),
					net: z.string(),
				})
			),
		})
		.nullable()
		.optional(),
	dateIssued: DateStringSchema.nullable(),
	approvedInclusiveSeries: z.string(),
	permitToUseNo: z.string(),
	accreditationNo: z.string(),
	receiptNo: z.string(),
	invoiceNo: z.string().nullable(),
	transactionDate: DateStringSchema.nullable(),
	customerName: z.string().nullable(),
	customerTin: z.string().nullable(),
	customerAddress: z.string().nullable(),
	customerAccountNo: z.string().nullable().optional(),
	businessStyle: z.string().nullable(),
	terms: z.string().nullable(),
	oscaPwdIdNo: z.string().nullable(),
	...BeneficiaryIdentityFields,
	discountBeneficiaryName: z.string().nullable(),
	discountBeneficiaryAddress: z.string().nullable(),
	cardholderSignature: z.string().nullable(),
	discountDetails: z.array(
		z.object({
			discountType: z.string(),
			beneficiaryName: z.string().nullable(),
			beneficiaryIdNo: z.string().nullable(),
			beneficiaryEvidence: z.string().nullable(),
			discountBasis: z.string().nullable(),
			rate: MoneyStringSchema,
			amount: MoneyStringSchema,
			vatImpactAmount: MoneyStringSchema,
		})
	),
	lineItems: z.array(
		z.object({
			unit: z.string(),
			description: z.string(),
			taxType: ReceiptTaxTreatmentSchema.exclude(["mixed"]).nullable().optional(),
			quantity: MoneyStringSchema,
			unitPrice: MoneyStringSchema,
			discountAmount: MoneyStringSchema,
			vatAmount: MoneyStringSchema,
			localSalesVatAmount: WithholdingAllocationAmountSchema.optional(),
			netAmount: MoneyStringSchema,
		})
	),
	summary: z.object({
		subtotal: MoneyStringSchema,
		discountTotal: MoneyStringSchema,
		vatableSales: MoneyStringSchema,
		vatExemptSales: MoneyStringSchema,
		nonVatSales: MoneyStringSchema.optional(),
		exemptSales: MoneyStringSchema.optional(),
		zeroRatedSales: MoneyStringSchema,
		outputVat: MoneyStringSchema,
		grandTotal: MoneyStringSchema,
		scPwdDiscount: MoneyStringSchema,
		withholdingTax: MoneyStringSchema,
		additionalVat: MoneyStringSchema,
		totalAmountDue: MoneyStringSchema,
		tenderedAmount: MoneyStringSchema,
		changeAmount: MoneyStringSchema,
		balanceDue: MoneyStringSchema,
	}),
	payments: z.array(
		z.object({
			paymentMethod: SalesPaymentMethodSchema,
			amount: MoneyStringSchema,
			referenceNo: z.string().nullable(),
		})
	),
	footerNote: z.string(),
})

export type SalesInvoice = z.infer<typeof SalesInvoiceSchema>
export type SalesInvoiceStatus = z.infer<typeof SalesInvoiceStatusSchema>
export type CreateSalesInvoiceInput = z.infer<typeof CreateSalesInvoiceSchema>
export type UpdateSalesInvoiceInput = z.infer<typeof UpdateSalesInvoiceSchema>
export type RecordQlegalPlatformFeeInput = z.infer<typeof RecordQlegalPlatformFeeSchema>
export type RecordQlegalSalesInvoiceInput = z.infer<typeof RecordQlegalSalesInvoiceSchema>
export type ReceiptTemplate = z.infer<typeof ReceiptTemplateSchema>
export type SalesInvoiceTotalsPreview = z.infer<typeof SalesInvoiceTotalsPreviewSchema>
export type SalesInvoicePreviewFieldError = z.infer<typeof SalesInvoicePreviewFieldErrorSchema>
