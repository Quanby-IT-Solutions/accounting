import { z } from "zod"

export const LooseleafDocumentTypeSchema = z.enum(["sale", "purchase"])
export const LooseleafJournalKindSchema = z.enum([
	"sales_book",
	"cash_receipts",
	"purchases_book",
	"cash_disbursements",
])
export const LooseleafTaxTreatmentSchema = z.enum(["vatable", "tax_exempt", "zero_rated"])

const DateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const DateTimeStringSchema = z.string()
const PositiveMoneyStringSchema = z
	.string()
	.min(1)
	.refine(value => Number.isFinite(Number(value)) && Number(value) > 0, "Amount must be positive.")
const RateStringSchema = z
	.string()
	.min(1)
	.refine(value => Number.isFinite(Number(value)) && Number(value) >= 0, "Rate must be valid.")

export const LooseleafCompanySchema = z.object({
	id: z.string(),
	legalName: z.string(),
	tin: z.string(),
	businessAddress: z.string(),
})

export const LooseleafPostedAccountSchema = z.object({
	accountId: z.number().int().positive().nullable(),
	accountCode: z.string(),
	accountName: z.string().nullable(),
	debitAmount: z.string(),
	creditAmount: z.string(),
})

export const LooseleafSourceDocumentSchema = z.object({
	id: z.number().int().positive(),
	companyId: z.string(),
	branchId: z.number().int().positive().nullable(),
	documentType: LooseleafDocumentTypeSchema,
	journalKind: LooseleafJournalKindSchema,
	documentDate: DateStringSchema,
	partyTin: z.string().nullable(),
	partyName: z.string(),
	partyAddress: z.string().nullable(),
	invoiceNo: z.string().nullable(),
	referenceNo: z.string(),
	sourceModule: z.string().nullable(),
	sourceRecordId: z.string().nullable(),
	sourceInvoiceId: z.number().int().positive().nullable().optional(),
	sourcePurchaseInvoiceId: z.number().int().positive().nullable().optional(),
	purchaseOrderId: z.number().int().positive().nullable().optional(),
	purchaseOrderNo: z.string().nullable().optional(),
	purchaseOrderReferenceNo: z.string().nullable().optional(),
	sourcePaymentVoucherId: z.number().int().positive().nullable().optional(),
	paymentMethod: z.string().nullable().optional(),
	paymentReference: z.string().nullable().optional(),
	postingStatus: z.string(),
	canonicalJournalEntryId: z.number().int().positive().nullable(),
	postedAccounts: z.array(LooseleafPostedAccountSchema).default([]),
	reversalOfId: z.number().int().positive().nullable(),
	description: z.string(),
	taxTreatment: LooseleafTaxTreatmentSchema,
	grossAmount: z.string(),
	vatRate: z.string(),
	vatExclusiveAmount: z.string(),
	vatAmount: z.string(),
	withholdingAmount: z.string().nullable().optional(),
	adjustedFromSource: z.boolean().optional(),
	vatableAmount: z.string(),
	taxExemptAmount: z.string(),
	zeroRatedAmount: z.string(),
	createdById: z.string().nullable(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const LooseleafBookPayloadSchema = z.object({
	company: LooseleafCompanySchema,
	records: z.array(LooseleafSourceDocumentSchema),
})

export const ListLooseleafSourceDocumentsSchema = z.object({
	companyId: z.string().optional(),
	documentType: LooseleafDocumentTypeSchema.optional(),
	journalKind: LooseleafJournalKindSchema.optional(),
	taxTreatment: LooseleafTaxTreatmentSchema.optional(),
	search: z.string().optional(),
	dateFrom: DateStringSchema.optional(),
	dateTo: DateStringSchema.optional(),
})

export const LooseleafSourceDocumentIdSchema = z.object({
	id: z.number().int().positive(),
})

const LooseleafSourceDocumentInputSchema = z.object({
	companyId: z.string().optional(),
	documentType: LooseleafDocumentTypeSchema,
	journalKind: LooseleafJournalKindSchema.optional(),
	documentDate: DateStringSchema,
	partyTin: z.string().optional(),
	partyName: z.string().trim().min(1),
	partyAddress: z.string().optional(),
	invoiceNo: z.string().optional(),
	referenceNo: z.string().trim().min(1),
	description: z.string().trim().min(1),
	taxTreatment: LooseleafTaxTreatmentSchema,
	grossAmount: PositiveMoneyStringSchema,
	vatRate: RateStringSchema.default("0.12"),
	createdById: z.string().optional(),
})

export const CreateLooseleafSourceDocumentSchema = LooseleafSourceDocumentInputSchema.superRefine(
	(value, context) => {
		if (value.documentType === "sale" && !value.invoiceNo?.trim()) {
			context.addIssue({
				code: "custom",
				path: ["invoiceNo"],
				message: "Invoice number is required for sales.",
			})
		}
	}
)

export const UpdateLooseleafSourceDocumentSchema = LooseleafSourceDocumentInputSchema.omit({
	companyId: true,
	createdById: true,
})
	.partial()
	.extend({ id: z.number().int().positive() })

export type LooseleafSourceDocument = z.infer<typeof LooseleafSourceDocumentSchema>
export type LooseleafJournalKind = z.infer<typeof LooseleafJournalKindSchema>
export type LooseleafBookPayload = z.infer<typeof LooseleafBookPayloadSchema>
export type ListLooseleafSourceDocumentsInput = z.infer<typeof ListLooseleafSourceDocumentsSchema>
export type CreateLooseleafSourceDocumentInput = z.infer<typeof CreateLooseleafSourceDocumentSchema>
export type UpdateLooseleafSourceDocumentInput = z.infer<typeof UpdateLooseleafSourceDocumentSchema>
