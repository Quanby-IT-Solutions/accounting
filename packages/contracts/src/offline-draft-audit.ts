import { z } from "zod"

/**
 * RON-339: the audit trail a phone keeps for its offline drafts, delivered by
 * `POST /offline/audit-events` (additive, beside `POST /offline/sync`).
 *
 * Each event names the draft only by its operation UUID and OFF reference, the
 * branch it was captured for, what happened and the device time. Never a
 * buyer, a TIN, an ID or an amount: the schema is strict, so any other key is
 * refused.
 */
export const OFFLINE_DRAFT_AUDIT_EVENTS = ["created", "edited", "printed", "removed"] as const

export type OfflineDraftAuditEventKind = (typeof OFFLINE_DRAFT_AUDIT_EVENTS)[number]

/** The most events one request carries. */
export const OFFLINE_DRAFT_AUDIT_BATCH_MAX = 100

/** `OFF-YYYYMMDD-HHmmssSSS-<32 hex>`, the draft reference (never a serial). */
const OFF_REFERENCE = /^OFF-\d{8}-\d{9}-[0-9A-F]{32}$/

/** A canonical UTC instant with milliseconds, as the phone records it. */
const DEVICE_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

export const OfflineDraftAuditEventSchema = z
	.object({
		/** The event's own UUID: a resend with the same ID is recorded once. */
		eventId: z.uuid().transform(value => value.toLowerCase()),
		/** The draft's operation UUID (`mutationId` of its sync). */
		operationUuid: z.uuid().transform(value => value.toLowerCase()),
		offlineReference: z.string().regex(OFF_REFERENCE),
		/** The branch the draft was captured for. */
		branchId: z.number().int().positive(),
		event: z.enum(OFFLINE_DRAFT_AUDIT_EVENTS),
		/** The user signed in on the phone when it happened. */
		userId: z.string().trim().min(1).max(200),
		/** Device time, provenance only (P06): never the server's time. */
		occurredAt: z
			.string()
			.regex(DEVICE_INSTANT)
			.refine(value => !Number.isNaN(Date.parse(value)), "Invalid device time."),
	})
	.strict()

export const OfflineDraftAuditBatchSchema = z
	.object({
		companyId: z.string().trim().min(1).max(200),
		events: z.array(OfflineDraftAuditEventSchema).min(1).max(OFFLINE_DRAFT_AUDIT_BATCH_MAX),
	})
	.strict()

export type OfflineDraftAuditEvent = z.infer<typeof OfflineDraftAuditEventSchema>
export type OfflineDraftAuditBatch = z.infer<typeof OfflineDraftAuditBatchSchema>

/** One answer per event sent: written now, or already written by an earlier send. */
export const OfflineDraftAuditResultSchema = z.object({
	events: z.array(
		z.object({
			eventId: z.string(),
			status: z.enum(["recorded", "duplicate"]),
		})
	),
})

export type OfflineDraftAuditResult = z.infer<typeof OfflineDraftAuditResultSchema>
