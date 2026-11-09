import { sql } from "drizzle-orm"

import { getWorkspaceActor } from "./workspace-context"

/** Only a guard-validated request can replace the legacy home-company lookup. */
export function workspaceCompanySql(userId: string) {
	const actor = getWorkspaceActor(userId)
	return actor
		? sql`${actor.companyId}`
		: sql`(SELECT company_id FROM users WHERE id = ${userId} LIMIT 1)`
}
