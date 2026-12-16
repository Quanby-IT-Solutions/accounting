import { z } from "zod"

export const BRANCH_REQUESTS_COLLECTION = "branch-requests-v1"
/** Where reviewers decide branch requests. */
export const BRANCH_REQUESTS_ROUTE = "/accounting/onboarding-applications/branches"
export const BRANCH_DOCUMENT_MAX_BYTES = 5 * 1024 * 1024

/** One file each. Only the certificate is required. */
export const BranchDocumentKindSchema = z.enum([
	"bir-registration",
	"bir-notification",
	"pti-document",
])
export const BRANCH_REQUIRED_DOCUMENTS = ["bir-registration"] as const

export const BRANCH_DOCUMENT_LABELS: Record<z.infer<typeof BranchDocumentKindSchema>, string> = {
	"bir-registration": "BIR Certificate of Registration of this branch (BIR Form 2303)",
	"bir-notification": "Proof that BIR was notified about this branch",
	"pti-document": "Permit to Issue (PTI) document of this branch",
}

export const BranchDocumentSchema = z.object({
	id: z.uuid(),
	kind: BranchDocumentKindSchema,
	name: z.string().min(1).max(160),
	size: z.number().int().positive().max(BRANCH_DOCUMENT_MAX_BYTES),
	mimeType: z.enum(["application/pdf", "image/jpeg", "image/png"]),
})

export const BranchRequestDetailsSchema = z.strictObject({
	code: z
		.string()
		.trim()
		.regex(/^\d{3}$/, "Use a three-digit branch code.")
		.refine(code => code !== "000", "000 is the head office. Use 001, 002, and so on."),
	tinBranchSuffix: z
		.string()
		.trim()
		.regex(/^\d{5}$/, "The TIN branch suffix has five digits, for example 00001."),
	name: z.string().trim().min(1, "Enter the branch name.").max(160),
	address: z.string().trim().min(1, "Enter the registered address.").max(300),
	rdo: z.string().trim().min(1, "Enter the branch's RDO.").max(120),
})

export const BRANCH_DETAIL_LABELS: Record<
	keyof z.infer<typeof BranchRequestDetailsSchema>,
	string
> = {
	code: "Branch code",
	tinBranchSuffix: "TIN branch suffix",
	name: "Branch name",
	address: "Registered address",
	rdo: "Revenue District Office",
}

export const BranchRequestStatusSchema = z.enum([
	"submitted",
	"changes_requested",
	"approved",
	"cancelled",
])

const BranchRequestItemSchema = z.union([
	BranchRequestDetailsSchema.keyof(),
	BranchDocumentKindSchema,
])

export const BranchCorrectionSchema = z.object({
	item: BranchRequestItemSchema,
	remark: z.string().trim().max(300).optional(),
})

const corrections = z
	.array(BranchCorrectionSchema)
	.max(8)
	.refine(list => new Set(list.map(({ item }) => item)).size === list.length, {
		message: "Choose each item once.",
	})

const version = z.number().int().nonnegative()

/** Sent as the `request` field of the upload. Files travel beside it, one per document kind. */
export const BranchRequestInputSchema = z
	.strictObject({
		/** Set when editing a request that waits for review, or answering a correction request. */
		id: z.uuid().optional(),
		version: version.optional(),
		/** Set when changing the registration of an approved branch. */
		branchId: z.number().int().positive().optional(),
		details: BranchRequestDetailsSchema,
		/** Documents already sent that stay as they are. */
		keep: z.array(BranchDocumentKindSchema).max(3).default([]),
	})
	.refine(input => (input.id === undefined) === (input.version === undefined), {
		message: "Reload this request before sending it again.",
		path: ["version"],
	})

export const BranchRequestSchema = z.object({
	id: z.uuid(),
	type: z.enum(["new", "change"]),
	status: BranchRequestStatusSchema,
	version,
	companyId: z.string(),
	companyName: z.string(),
	branchId: z.number().int().nullable(),
	requestedBy: z.object({ name: z.string(), email: z.string() }),
	details: BranchRequestDetailsSchema,
	/** The approved registration a change request would replace. */
	current: z.record(z.string(), z.string()).nullable(),
	documents: z.array(BranchDocumentSchema).max(3),
	corrections,
	reviewNote: z.string().nullable(),
	/** What the client changed after the last correction request. */
	updated: z.array(BranchRequestItemSchema).optional(),
	submittedAt: z.iso.datetime(),
	updatedAt: z.iso.datetime(),
})

/** An open request as the branch directory lists it. */
export const BranchDirectoryRequestSchema = BranchRequestSchema.pick({
	id: true,
	type: true,
	status: true,
	branchId: true,
	details: true,
})

export const BranchDecisionSchema = z
	.strictObject({
		id: z.uuid(),
		version,
		decision: z.enum(["approve", "request_changes"]),
		note: z.string().trim().max(1000).optional(),
		corrections: corrections.optional(),
	})
	.refine(
		input =>
			input.decision === "approve" || Boolean(input.note) || Boolean(input.corrections?.length),
		{ message: "Say what the client needs to correct.", path: ["note"] }
	)

export type BranchCorrection = z.infer<typeof BranchCorrectionSchema>
export type BranchDecision = z.infer<typeof BranchDecisionSchema>
export type BranchDocument = z.infer<typeof BranchDocumentSchema>
export type BranchDocumentKind = z.infer<typeof BranchDocumentKindSchema>
export type BranchRequest = z.infer<typeof BranchRequestSchema>
export type BranchRequestDetails = z.infer<typeof BranchRequestDetailsSchema>
export type BranchRequestInput = z.infer<typeof BranchRequestInputSchema>
export type BranchRequestItem = z.infer<typeof BranchRequestItemSchema>
