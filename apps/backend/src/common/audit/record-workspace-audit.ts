import { recordAuditEvent, type AuditEventInput, type AuditWriter } from "@repo/db/audit-log"

import { getWorkspaceActor } from "@/common/security/workspace-context"

const DOCUMENT_NUMBER = /\b\d{6,12}\b/

/** Fill the signed-in actor, then append one masked audit row. */
export async function recordWorkspaceAudit(db: AuditWriter, input: AuditEventInput) {
	const actor = input.userId ? getWorkspaceActor(input.userId) : undefined
	const reference = input.reference?.trim() || input.activity.match(DOCUMENT_NUMBER)?.[0] || null
	return recordAuditEvent(db, {
		...input,
		reference,
		userName: input.userName ?? actor?.name ?? null,
		actorRole: input.actorRole ?? actor?.role ?? null,
	})
}
