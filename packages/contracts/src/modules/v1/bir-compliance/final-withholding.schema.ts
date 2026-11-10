import { z } from "zod"

import { FwtBooksReviewSchema } from "../../../bir-0619f.js"

const Id = z.number().int().positive()
const Text = z.string().trim().min(1).max(500)
const DateOnly = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/)
	.refine(
		v => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v,
		"Invalid calendar date"
	)
const Money = z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/)
export const FinalTaxCategorySchema = z.enum(["WB", "WF"])
export const FwtRuleInputSchema = z
	.object({
		name: Text,
		category: FinalTaxCategorySchema,
		incomeAtc: z.string().regex(/^[A-Z]{2}\d{3}$/),
		incomeNature: Text,
		payeeClassification: Text,
		residency: Text,
		legalBasis: Text,
		rate: z
			.string()
			.regex(/^\d{1,3}(?:\.\d{1,4})?$/)
			.refine(v => Number(v) <= 100),
		effectiveFrom: DateOnly,
		effectiveTo: DateOnly,
		payableAccountId: Id,
		treatyEvidence: z.string().trim().max(500).default(""),
	})
	.refine(v => v.effectiveFrom <= v.effectiveTo, "Invalid effective dates")
export const FwtEventInputSchema = z.object({
	ruleId: Id,
	journalLineId: Id,
	supplierId: Id,
	purchaseInvoiceId: Id.optional(),
	taxBase: Money,
	recognitionDate: DateOnly,
	recognitionBasis: Text,
	evidenceReference: Text,
	reviewed: z.literal(true),
})
export const FwtRemittanceInputSchema = z.object({
	formId: Id,
	journalLineId: Id,
	basicTax: Money,
	paymentDate: DateOnly,
	reference: Text,
	evidenceReference: Text,
	reviewed: z.literal(true),
})
export const FwtPreviewInputSchema = z.object({
	month: z.string().regex(/^\d{4}-\d{2}$/),
	category: FinalTaxCategorySchema,
	originalFormId: Id.optional(),
	completenessConfirmed: z.literal(true),
})
export const FwtStateSchema = z.object({
	books: FwtBooksReviewSchema,
	rules: z.array(z.record(z.string(), z.unknown())),
	events: z.array(z.record(z.string(), z.unknown())),
	remittances: z.array(z.record(z.string(), z.unknown())),
	accounts: z.array(z.object({ id: Id, code: z.string(), name: z.string() })),
	suppliers: z.array(z.object({ id: Id, name: z.string(), tin: z.string().nullable() })),
	lines: z.array(
		z.object({
			id: Id,
			entryId: Id,
			reference: z.string(),
			date: z.string(),
			accountId: Id,
			debit: z.string(),
			credit: z.string(),
		})
	),
	invoices: z.array(
		z.object({ id: Id, invoiceNo: z.string(), supplierId: Id, grossAmount: z.string() })
	),
})
export type FwtRuleInput = z.infer<typeof FwtRuleInputSchema>
export type FwtEventInput = z.infer<typeof FwtEventInputSchema>
export type FwtRemittanceInput = z.infer<typeof FwtRemittanceInputSchema>
export type FwtPreviewInput = z.infer<typeof FwtPreviewInputSchema>
