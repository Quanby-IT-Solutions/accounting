import { z } from "zod"

export const APPLICANT_ONBOARDING_COLLECTION = "applicant-onboarding-v1"
export const APPLICANT_ONBOARDING_PATH = "/onboarding"
export const APPLICANT_DOCUMENT_MAX_BYTES = 5 * 1024 * 1024
export const APPLICANT_DOCUMENT_MAX_PER_KIND = 3
export const APPLICANT_DOCUMENT_MAX_COUNT = 20

export const APPLICANT_REQUIRED_DOCUMENTS = ["bir-registration", "representative-id"] as const

export const ApplicantDocumentKindSchema = z.enum([
	...APPLICANT_REQUIRED_DOCUMENTS,
	"system-details",
	"cas-permit",
	"representative-authority",
	"business-registration",
	"business-permit",
	"provider-certification",
	"sample-invoice",
])

export const ApplicantDocumentSchema = z.object({
	id: z.uuid(),
	kind: ApplicantDocumentKindSchema,
	name: z.string().min(1).max(160),
	size: z.number().int().positive().max(APPLICANT_DOCUMENT_MAX_BYTES),
	mimeType: z.enum(["application/pdf", "image/jpeg", "image/png"]),
})

const details = {
	legalName: z.string().trim().max(200),
	tradeName: z.string().trim().max(200),
	tin: z.string().trim().max(20),
	branchCode: z.string().trim().max(5),
	rdo: z.string().trim().max(120),
	address: z.string().trim().max(500),
	contactName: z.string().trim().max(160),
	position: z.string().trim().max(120),
	phone: z.string().trim().max(40),
	taxpayerSize: z.string().trim().max(50),
	physicalStore: z.boolean(),
	onlineStore: z.boolean(),
	// Older applications may already contain these values.
	branchCount: z.string().trim().max(5),
	system: z.string().trim().max(80),
	systemVersion: z.string().trim().max(120),
	notes: z.string().trim().max(1500),
	categories: z.array(z.string().trim().min(1).max(100)).max(5),
}

export const ApplicantDetailsSchema = z.strictObject(details).partial()

export const ApplicantSubmissionDetailsSchema = ApplicantDetailsSchema.extend({
	legalName: details.legalName.min(1),
	tin: details.tin.regex(/^(?:[0-9]{9}|[0-9]{3}-[0-9]{3}-[0-9]{3})$/),
	branchCode: details.branchCode.regex(/^(?:[0-9]{5})?$/).optional(),
	rdo: details.rdo.min(1),
	address: details.address.min(1),
	contactName: details.contactName.min(1),
	phone: details.phone.min(1),
	taxpayerSize: details.taxpayerSize.min(1),
})

export const ApplicantStatusSchema = z.enum(["draft", "submitted", "changes_requested", "approved"])
export const ApplicantApplicationVersionSchema = z.number().int().nonnegative()
// Password registration uses a UUID. Better Auth generates 32-character account IDs.
export const ApplicantUserIdSchema = z.union([z.uuid(), z.string().regex(/^[a-zA-Z0-9]{32}$/u)])
/** One business detail or document the applicant has to correct. */
export const ApplicantCorrectionSchema = z.object({
	item: z.union([ApplicantDetailsSchema.keyof(), ApplicantDocumentKindSchema]),
	remark: z.string().trim().max(300).optional(),
})
/** What the applicant did about a correction request, recorded when they resubmit. */
export const ApplicantRevisionSchema = z.object({
	note: z.string().nullable(),
	changes: z.array(
		ApplicantCorrectionSchema.extend({
			requested: z.boolean(),
			/** Unset when the request was made before earlier values were kept. */
			changed: z.boolean().optional(),
			/** The earlier value of a changed business detail. */
			before: z.string().optional(),
		})
	),
})
const correctionList = z
	.array(ApplicantCorrectionSchema)
	.max(30)
	.refine(list => new Set(list.map(({ item }) => item)).size === list.length, {
		message: "Choose each item once.",
	})

export const ApplicantDecisionSchema = z
	.strictObject({
		userId: ApplicantUserIdSchema,
		version: ApplicantApplicationVersionSchema,
		decision: z.enum(["approve", "request_changes"]),
		note: z.string().trim().max(1000).optional(),
		corrections: correctionList.optional(),
	})
	.refine(
		input =>
			input.decision !== "request_changes" ||
			Boolean(input.note) ||
			Boolean(input.corrections?.length),
		{
			message: "Enter the corrections the applicant needs to make.",
			path: ["note"],
		}
	)

export const ApplicantApplicationSchema = z.object({
	userId: ApplicantUserIdSchema,
	email: z.email(),
	name: z.string(),
	status: ApplicantStatusSchema,
	version: ApplicantApplicationVersionSchema,
	details: ApplicantDetailsSchema,
	documents: z.array(ApplicantDocumentSchema).max(APPLICANT_DOCUMENT_MAX_COUNT),
	reviewNote: z.string().nullable(),
	/** Set only while corrections are requested for specific items. */
	corrections: correctionList.optional(),
	/** Set once the applicant resubmits, until corrections are requested again. */
	revision: ApplicantRevisionSchema.optional(),
	submittedAt: z.iso.datetime().nullable(),
	updatedAt: z.iso.datetime(),
	companyId: z.string().nullable(),
})

export const ApplicantReviewSummarySchema = ApplicantApplicationSchema.pick({
	userId: true,
	email: true,
	name: true,
	status: true,
	submittedAt: true,
	updatedAt: true,
}).extend({ legalName: z.string(), resubmitted: z.boolean().optional() })

export type ApplicantApplication = z.infer<typeof ApplicantApplicationSchema>
export type ApplicantDetails = z.infer<typeof ApplicantDetailsSchema>
export type ApplicantDocument = z.infer<typeof ApplicantDocumentSchema>
export type ApplicantDocumentKind = z.infer<typeof ApplicantDocumentKindSchema>
export type ApplicantCorrection = z.infer<typeof ApplicantCorrectionSchema>
export type ApplicantRevision = z.infer<typeof ApplicantRevisionSchema>
export type ApplicantStatus = z.infer<typeof ApplicantStatusSchema>
export type ApplicantDecision = z.infer<typeof ApplicantDecisionSchema>
export type ApplicantReviewSummary = z.infer<typeof ApplicantReviewSummarySchema>

export const initialApplicantApplication = {
	status: "draft",
	version: 0,
	details: {},
	documents: [],
	reviewNote: null,
	submittedAt: null,
} satisfies Omit<ApplicantApplication, "userId" | "email" | "name" | "companyId" | "updatedAt">
