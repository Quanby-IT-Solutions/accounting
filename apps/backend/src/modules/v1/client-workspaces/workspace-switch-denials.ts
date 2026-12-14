import { ForbiddenException, Injectable, Logger } from "@nestjs/common"
import { eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { users } from "@repo/db/schema"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"

/**
 * Audits a refused `POST /client-workspaces/switch` (WSP-1).
 *
 * The switch runs in a transaction that a refusal rolls back, so the denial
 * is recorded here, after it, in the caller's home company. A failure to
 * audit is logged and never changes the 403 the caller gets.
 */
@Injectable()
export class WorkspaceSwitchDenials {
	private readonly logger = new Logger(WorkspaceSwitchDenials.name)

	async record(userId: string, sessionId: string, companyId: string, error: unknown) {
		if (!(error instanceof ForbiddenException)) return
		try {
			const db = createDBClient()
			const [actor] = await db
				.select({ id: users.id, name: users.name, role: users.role, companyId: users.companyId })
				.from(users)
				.where(eq(users.id, userId))
				.limit(1)
			if (!actor?.companyId) return
			await recordWorkspaceAudit(db, {
				companyId: actor.companyId,
				userId: actor.id,
				userName: actor.name,
				actorRole: actor.role,
				action: "update",
				module: "client-workspaces",
				entityName: "Client workspace",
				entityId: companyId,
				activity: "Denied workspace switch",
				newValues: {
					outcome: "denied",
					status: 403,
					homeCompanyId: actor.companyId,
					requestedCompanyId: companyId,
					sessionId,
				},
			})
		} catch {
			this.logger.error("Could not audit a denied workspace switch")
		}
	}
}
