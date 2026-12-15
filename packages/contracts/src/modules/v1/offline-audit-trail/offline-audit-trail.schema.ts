import { z } from "zod"

/**
 * RON-357: the administrator-only offline and numbering audit trail. Read-only:
 * every row comes from the existing `audit_logs` table, and no field carries a
 * buyer, TIN or amount.
 */
export const OFFLINE_AUDIT_TRAIL_KINDS = [
	"number_change",
	"reservation",
	"draft_captured",
	"draft_edited",
	"draft_printed",
	"draft_removed",
	"offline_issued",
	"review",
	"refused",
] as const

export const OFFLINE_AUDIT_TRAIL_DEFAULT_LIMIT = 50
export const OFFLINE_AUDIT_TRAIL_MAX_LIMIT = 100

export const OfflineAuditTrailKindSchema = z.enum(OFFLINE_AUDIT_TRAIL_KINDS)

/** An Asia/Manila calendar date (P06). */
const manilaDay = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/)
	.refine(value => {
		const date = new Date(`${value}T00:00:00Z`)
		return (
			!value.startsWith("0000-") &&
			Number.isFinite(date.getTime()) &&
			date.toISOString().slice(0, 10) === value
		)
	}, "Enter a real calendar date.")

export const OfflineAuditTrailInputSchema = z
	.object({
		from: manilaDay.optional(),
		to: manilaDay.optional(),
		branchId: z.coerce.number().int().positive().max(2_147_483_647).optional(),
		kind: OfflineAuditTrailKindSchema.optional(),
		search: z.string().trim().max(100).optional(),
		limit: z.coerce
			.number()
			.int()
			.min(1)
			.max(OFFLINE_AUDIT_TRAIL_MAX_LIMIT)
			.default(OFFLINE_AUDIT_TRAIL_DEFAULT_LIMIT),
		offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
	})
	.strict()
	.superRefine((value, ctx) => {
		if (value.from && value.to && value.from > value.to)
			ctx.addIssue({
				code: "custom",
				path: ["to"],
				message: "The period end must be on or after its start.",
			})
	})

export const OfflineAuditTrailRowSchema = z.object({
	id: z.number().int().positive(),
	kind: OfflineAuditTrailKindSchema,
	/** The server's time the row was written (UTC ISO). */
	occurredAt: z.string().datetime(),
	/** The phone's clock, when the row carries one: provenance only, never trusted (P06). */
	deviceTime: z.string().datetime().nullable(),
	actorUserId: z.string().nullable(),
	actorName: z.string().nullable(),
	branchId: z.number().int().positive().nullable(),
	/** The invoice number or OFF reference, as stored (leading zeros kept, P07). */
	reference: z.string().nullable(),
	oldNumber: z.string().nullable(),
	newNumber: z.string().nullable(),
	reason: z.string().nullable(),
	activity: z.string(),
})

export const OfflineAuditTrailPageSchema = z.object({
	rows: z.array(OfflineAuditTrailRowSchema).max(OFFLINE_AUDIT_TRAIL_MAX_LIMIT),
	total: z.number().int().nonnegative(),
	limit: z.number().int().positive().max(OFFLINE_AUDIT_TRAIL_MAX_LIMIT),
	offset: z.number().int().nonnegative(),
})

export type OfflineAuditTrailKind = z.infer<typeof OfflineAuditTrailKindSchema>
export type OfflineAuditTrailInput = z.infer<typeof OfflineAuditTrailInputSchema>
export type OfflineAuditTrailRow = z.infer<typeof OfflineAuditTrailRowSchema>
export type OfflineAuditTrailPage = z.infer<typeof OfflineAuditTrailPageSchema>
