import { z } from "zod"

export const BirEisStatusSchema = z.enum([
	"queued",
	"sending",
	"awaiting_result",
	"retry",
	"accepted",
	"rejected",
	"configuration_required",
	"needs_review",
])

export const BirEisHealthSchema = z.object({
	integrationStatus: z.literal("gated"),
	gateReasons: z.array(z.string().min(1)).min(1),
	environment: z.literal("certification"),
	enabled: z.boolean(),
	ready: z.literal(false),
	/** Configuration names only; never credentials or configured values. */
	missingConfig: z.array(z.string()),
})

export const BirEisSubmissionSchema = z.object({
	id: z.uuid(),
	invoiceId: z.number().int().positive(),
	documentNo: z.string(),
	environment: z.literal("certification"),
	status: BirEisStatusSchema,
	attemptCount: z.number().int().nonnegative(),
	nextRetryAt: z.string().datetime().nullable(),
	submitId: z.string().nullable(),
	submittedAt: z.string().datetime().nullable(),
	acceptedAt: z.string().datetime().nullable(),
	/** Sanitized public error, without raw upstream bodies or credentials. */
	lastError: z.string().nullable(),
	createdAt: z.string().datetime(),
	updatedAt: z.string().datetime(),
	/** Server combines actor permissions with current submission eligibility. */
	canRetry: z.boolean(),
})

export const BirEisAttemptSchema = z.object({
	id: z.uuid(),
	action: z.enum(["submit", "inquiry"]),
	attemptNo: z.number().int().positive(),
	status: z.string(),
	httpStatus: z.number().int().min(100).max(599).nullable(),
	startedAt: z.string().datetime(),
	preparedAt: z.string().datetime().nullable().optional(),
	isRetransmission: z.boolean().nullable().optional(),
	completedAt: z.string().datetime().nullable(),
	error: z.string().nullable(),
	resultCode: z.string().max(80).nullable().optional(),
	acknowledgmentId: z
		.string()
		.regex(/^BIR-[A-Za-z0-9-]{1,120}$/)
		.nullable()
		.optional(),
	acknowledgedAt: z.string().datetime().nullable().optional(),
	providerRespondedAt: z.string().datetime().nullable().optional(),
	rejectionMessage: z.string().max(160).nullable().optional(),
	documentResults: z
		.array(
			z.object({
				invoiceUid: z.string(),
				status: z.enum(["accepted", "rejected"]),
				code: z.string(),
				message: z.string().max(160).nullable().optional(),
			})
		)
		.default([]),
})

export const BirEisSubmissionDetailSchema = BirEisSubmissionSchema.extend({
	attempts: z.array(BirEisAttemptSchema),
})

export const BirEisListInputSchema = z
	.object({
		invoiceId: z.number().int().positive().optional(),
		status: BirEisStatusSchema.optional(),
	})
	.strict()

export const BirEisIdInputSchema = z.object({ id: z.uuid() }).strict()

export const BirEisReconciliationInputSchema = z
	.object({
		afterInvoiceId: z.number().int().positive().max(2_147_483_647).optional(),
		limit: z.number().int().min(1).max(50).default(25),
	})
	.strict()

export const BirEisReconciliationSchema = z.object({
	generatedAt: z.iso.datetime(),
	integrationStatus: z.literal("gated"),
	captureExpected: z.literal(false),
	rows: z
		.array(
			z.object({
				invoiceId: z.number().int().positive(),
				invoiceNo: z.string().nullable(),
				invoiceStatus: z.string().nullable(),
				evidenceScope: z.enum(["local_only", "retained_certification"]),
				retainedSubmissionCount: z.number().int().nonnegative(),
				retainedStatuses: z.array(z.string()),
				issues: z.array(z.string()),
			})
		)
		.max(50),
	hasMore: z.boolean(),
	nextAfterInvoiceId: z.number().int().positive().nullable(),
})
