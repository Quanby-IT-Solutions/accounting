import { z } from "zod"

import { FwtBooksReviewSchema } from "../../../bir-0619f.js"

export const FqPeriodSchema = z.object({
	year: z.number().int().min(1900).max(9999),
	quarter: z.number().int().min(1).max(4),
})
const text = z.string().trim().min(1).max(500)
const date = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/)
	.refine(
		v => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v,
		"Invalid calendar date"
	)
export const FqReviewSchema = z
	.object({
		eventId: z.number().int().positive(),
		destination: z.enum(["1601-FQ", "1602Q", "1603Q"]),
		treatment: z.enum(["regular", "treaty"]),
		legalBasis: text,
		evidenceReference: text,
		country: z.string().trim().max(3).optional(),
		treatyArticle: z.string().trim().max(500).optional(),
		residencyEvidence: z.string().trim().max(500).optional(),
		eligibilityEvidence: z.string().trim().max(500).optional(),
		confirmationStatus: z
			.enum(["not_applicable", "pending", "confirmed"])
			.default("not_applicable"),
		validFrom: date,
		validTo: date,
		reviewed: z.literal(true),
	})
	.superRefine((v, ctx) => {
		if (v.validFrom > v.validTo)
			ctx.addIssue({ code: "custom", message: "Invalid review validity period." })
		if (
			v.treatment === "treaty" &&
			(!v.country ||
				!v.treatyArticle ||
				!v.residencyEvidence ||
				!v.eligibilityEvidence ||
				v.confirmationStatus === "not_applicable")
		)
			ctx.addIssue({
				code: "custom",
				message:
					"Provide treaty country, article, residency, eligibility evidence and actual confirmation status.",
			})
	})
export type FqReview = z.infer<typeof FqReviewSchema>
export const FqStateSchema = z.object({
	books: z.array(FwtBooksReviewSchema),
	events: z.array(z.record(z.string(), z.unknown())),
	reviews: z.array(z.record(z.string(), z.unknown())),
	remittances: z.array(z.record(z.string(), z.unknown())),
})
