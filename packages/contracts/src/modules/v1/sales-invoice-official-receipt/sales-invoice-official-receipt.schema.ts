import { z } from "zod"

import { MAX_INVOICE_NUMBER_DIGITS, MIN_INVOICE_NUMBER_DIGITS } from "../../../receipt-template.js"

const InvoiceNumberDigitsSchema = z
	.number()
	.int()
	.min(MIN_INVOICE_NUMBER_DIGITS)
	.max(MAX_INVOICE_NUMBER_DIGITS)

const DateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const DateTimeStringSchema = z.string()
const MoneyStringSchema = z.string().min(1)
const NonNegativeMoneyStringSchema = MoneyStringSchema.refine(
	value => Number.isFinite(Number(value)) && Number(value) >= 0,
	"Amount must be zero or greater."
)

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

export const invoiceDocumentTypes = ["sales_invoice", "service_invoice"] as const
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
	netAmount: MoneyStringSchema,
	grossAmount: MoneyStringSchema,
})

export const CreateSalesInvoiceLineSchema = z.object({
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
	sourceCustomerName: z.string().nullable().optional(),
	sourceCustomerTin: z.string().nullable().optional(),
	sourceCustomerAddress: z.string().nullable().optional(),
	recordOrigin: RecordOriginSchema.optional(),
	originalInvoiceNo: z.string().nullable().optional(),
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
	discountBeneficiaryName: z.string().nullable(),
	discountBeneficiaryAddress: z.string().nullable(),
	cardholderSignature: z.string().nullable(),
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
})

export const SalesInvoiceIdSchema = z.object({
	id: z.number().int().positive(),
})

export const RecordSalesInvoicePrintSchema = SalesInvoiceIdSchema.extend({
	mode: z.enum(["download", "pdf"]),
})

export const CreateSalesInvoiceSchema = z.object({
	...HistoricalCaptureFields,
	companyId: z.string().min(1),
	branchId: z.number().int().positive().optional(),
	terminalId: z.number().int().positive().optional(),
	customerId: z.number().int().positive().optional(),
	cashierId: z.string().optional(),
	transactionDate: DateStringSchema,
	dueDate: DateStringSchema.optional(),
	documentType: InvoiceDocumentTypeSchema.default("sales_invoice"),
	salesType: SalesTypeSchema.default("cash"),
	businessStyle: z.string().trim().max(160).optional(),
	terms: z.string().trim().max(120).optional(),
	oscaPwdIdNo: z.string().trim().max(120).optional(),
	discountBeneficiaryName: z.string().trim().max(160).optional(),
	discountBeneficiaryAddress: z.string().trim().max(300).optional(),
	cardholderSignature: z.string().trim().max(200).optional(),
	scPwdDiscount: NonNegativeMoneyStringSchema.default("0.00"),
	withholdingTax: NonNegativeMoneyStringSchema.default("0.00"),
	additionalVat: NonNegativeMoneyStringSchema.default("0.00"),
	notes: z.string().optional(),
	lineItems: z.array(CreateSalesInvoiceLineSchema).min(1),
})

export const UpdateSalesInvoiceSchema = z.object({
	...HistoricalCaptureFields,
	id: z.number().int().positive(),
	companyId: z.string().min(1),
	branchId: z.number().int().positive().optional(),
	terminalId: z.number().int().positive().optional(),
	customerId: z.number().int().positive().optional(),
	cashierId: z.string().optional(),
	transactionDate: DateStringSchema,
	dueDate: DateStringSchema.optional(),
	documentType: InvoiceDocumentTypeSchema.default("sales_invoice"),
	salesType: SalesTypeSchema.default("cash"),
	businessStyle: z.string().trim().max(160).optional(),
	terms: z.string().trim().max(120).optional(),
	oscaPwdIdNo: z.string().trim().max(120).optional(),
	discountBeneficiaryName: z.string().trim().max(160).optional(),
	discountBeneficiaryAddress: z.string().trim().max(300).optional(),
	cardholderSignature: z.string().trim().max(200).optional(),
	scPwdDiscount: NonNegativeMoneyStringSchema.default("0.00"),
	withholdingTax: NonNegativeMoneyStringSchema.default("0.00"),
	additionalVat: NonNegativeMoneyStringSchema.default("0.00"),
	notes: z.string().optional(),
	lineItems: z.array(CreateSalesInvoiceLineSchema).min(1),
})

export const PostSalesInvoiceSchema = z.object({
	id: z.number().int().positive(),
})

export const RecordSalesPaymentSchema = z.object({
	id: z.number().int().positive(),
	paymentMethod: SalesPaymentMethodSchema,
	amount: MoneyStringSchema,
	referenceNo: z.string().optional(),
	receivedById: z.string().optional(),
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
	invoiceId: z.number().int().positive(),
	documentLabel: z.string(),
	taxTreatment: ReceiptTaxTreatmentSchema.optional(),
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
	looseLeafPermitNo: z.string().optional(),
	looseLeafPermitIssuedAt: DateStringSchema.nullable().optional(),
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
	businessStyle: z.string().nullable(),
	terms: z.string().nullable(),
	oscaPwdIdNo: z.string().nullable(),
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
			quantity: MoneyStringSchema,
			unitPrice: MoneyStringSchema,
			discountAmount: MoneyStringSchema,
			vatAmount: MoneyStringSchema,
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
