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
	environment: z.literal("certification"),
	enabled: z.boolean(),
	ready: z.boolean(),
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
	completedAt: z.string().datetime().nullable(),
	error: z.string().nullable(),
	documentResults: z
		.array(
			z.object({
				invoiceUid: z.string(),
				status: z.enum(["accepted", "rejected"]),
				code: z.string(),
			})
		)
		.default([]),
})

export const BirEisSubmissionDetailSchema = BirEisSubmissionSchema.extend({
	acknowledgmentId: z
		.string()
		.regex(/^[A-Za-z0-9_.:-]{1,128}$/)
		.nullable()
		.default(null),
	attempts: z.array(BirEisAttemptSchema),
})

export const BirEisListInputSchema = z
	.object({
		invoiceId: z.number().int().positive().optional(),
		status: BirEisStatusSchema.optional(),
	})
	.strict()

export const BirEisIdInputSchema = z.object({ id: z.uuid() }).strict()

export const BirEisReportFilterSchema = z
	.object({
		status: BirEisStatusSchema.optional(),
		documentNo: z.string().trim().min(1).max(128).optional(),
		period: z
			.string()
			.regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/)
			.optional(),
	})
	.strict()

export const BirEisReportInputSchema = BirEisReportFilterSchema.extend({
	cursor: z.uuid().optional(),
})

export const BirEisReportSchema = z.object({
	submissions: z.array(BirEisSubmissionSchema),
	nextCursor: z.uuid().nullable(),
})

export const BirEisReportExportSchema = z.object({
	filename: z.string(),
	csv: z.string(),
	rowCount: z.number().int().nonnegative(),
})
