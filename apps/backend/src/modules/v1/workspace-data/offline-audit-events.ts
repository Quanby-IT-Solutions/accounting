import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common"
import { and, eq, sql } from "drizzle-orm"

import {
	OfflineDraftAuditBatchSchema,
	type OfflineDraftAuditBatch,
	type OfflineDraftAuditEvent,
	type OfflineDraftAuditEventKind,
	type OfflineDraftAuditResult,
} from "@repo/contracts/src/offline-draft-audit"
import type { AuditAction } from "@repo/db/audit-log"
import type { DBClient } from "@repo/db/client"
import { auditLogs } from "@repo/db/schema"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"

/**
 * RON-339: offline draft events a phone recorded (created, edited, printed,
 * removed), written into the existing `audit_logs` table through the
 * existing audit helper. The row's `created_at` is the server's time; the
 * device time sits beside it in `new_values.deviceTime`, marked
 * `timeSource: "offline_device"`. No schema change.
 */
export const OFFLINE_DRAFT_AUDIT_MODULE = "sales-invoice"
export const OFFLINE_DRAFT_AUDIT_ENTITY = "Offline draft"

const ACTIONS: Record<OfflineDraftAuditEventKind, AuditAction> = {
	created: "create",
	edited: "update",
	printed: "export",
	removed: "delete",
}

const WORDS: Record<OfflineDraftAuditEventKind, string> = {
	created: "captured on the device",
	edited: "edited as a new draft on the device",
	printed: "provisional slip printed on the device",
	removed: "removed from the device",
}

/** The same 403 as another workspace, told apart so the refusal is audited as such. */
export class OfflineAuditUserMismatch extends ForbiddenException {}

export function parseOfflineDraftAuditBatch(body: unknown): OfflineDraftAuditBatch {
	const parsed = OfflineDraftAuditBatchSchema.safeParse(body)
	if (!parsed.success)
		throw new BadRequestException(
			"Invalid offline draft events. Only the draft reference, branch, event and device time are accepted."
		)
	const seen = new Set<string>()
	for (const event of parsed.data.events) {
		if (seen.has(event.eventId))
			throw new BadRequestException("An offline draft event was sent twice in one request.")
		seen.add(event.eventId)
	}
	return parsed.data
}

/** What is stored for [event]: never a buyer, TIN, ID or amount. */
export function offlineDraftAuditValues(event: OfflineDraftAuditEvent) {
	return {
		eventId: event.eventId,
		event: event.event,
		operationUuid: event.operationUuid,
		offlineReference: event.offlineReference,
		deviceTime: event.occurredAt,
		timeSource: "offline_device",
	}
}

/**
 * Writes each event once. A resend of an event already written (same event
 * ID in this company) is answered `duplicate`; the same ID with other facts
 * is a 409. Every event is written in one transaction, each under an advisory
 * lock on its ID, so two concurrent resends still give one row.
 */
export async function recordOfflineDraftAuditEvents(
	db: Pick<DBClient, "transaction">,
	input: { actorId: string; companyId: string; events: OfflineDraftAuditEvent[] }
): Promise<OfflineDraftAuditResult> {
	return db.transaction(async tx => {
		const results: OfflineDraftAuditResult["events"] = []
		for (const event of input.events) {
			await tx.execute(
				sql`SELECT pg_advisory_xact_lock(hashtextextended(${`offline-draft-audit:${input.companyId}:${event.eventId}`}, 0))`
			)
			const [existing] = await tx
				.select({ entityId: auditLogs.entityId, newValues: auditLogs.newValues })
				.from(auditLogs)
				.where(
					and(
						eq(auditLogs.companyId, input.companyId),
						eq(auditLogs.module, OFFLINE_DRAFT_AUDIT_MODULE),
						eq(auditLogs.entityName, OFFLINE_DRAFT_AUDIT_ENTITY),
						sql`${auditLogs.newValues}->>'eventId' = ${event.eventId}`
					)
				)
				.limit(1)
			const values = offlineDraftAuditValues(event)
			if (existing) {
				const stored = existing.newValues ?? {}
				if (
					existing.entityId !== event.operationUuid ||
					stored.event !== values.event ||
					stored.deviceTime !== values.deviceTime ||
					stored.offlineReference !== values.offlineReference
				)
					throw new ConflictException(
						"This offline draft event ID was already recorded with different details."
					)
				results.push({ eventId: event.eventId, status: "duplicate" })
				continue
			}
			await recordWorkspaceAudit(tx, {
				companyId: input.companyId,
				branchId: event.branchId,
				userId: input.actorId,
				action: ACTIONS[event.event],
				module: OFFLINE_DRAFT_AUDIT_MODULE,
				entityName: OFFLINE_DRAFT_AUDIT_ENTITY,
				entityId: event.operationUuid,
				reference: event.offlineReference,
				activity: `Offline draft ${WORDS[event.event]} at ${event.occurredAt} (device time)`,
				newValues: values,
			})
			results.push({ eventId: event.eventId, status: "recorded" })
		}
		return { events: results }
	})
}
