import { ForbiddenException, UnauthorizedException } from "@nestjs/common"
import { sql } from "drizzle-orm"

import type { DBClient } from "@repo/db/client"
import { resolveWorkspaceAccess, WorkspaceAccessError } from "@repo/db/workspace-access"

import type { CurrentActor } from "@/common/security/actor-policy"

export type OverrideDeleteActor = CurrentActor & { companyId: string; sessionId: string }

const rows = <T>(result: unknown): T[] =>
	(Array.isArray(result) ? result : ((result as { rows?: T[] } | null)?.rows ?? [])) as T[]

/** Recheck and hold the actual session/admin grant for the deletion transaction. */
export async function assertOverrideDeleteActor(
	db: Pick<DBClient, "execute">,
	expected: OverrideDeleteActor
): Promise<OverrideDeleteActor> {
	if (!expected.id || !expected.sessionId || !expected.companyId)
		throw new UnauthorizedException("An authenticated company session is required.")
	const [home] = rows<CurrentActor>(
		await db.execute(sql`
			SELECT id, name, email, company_id AS "companyId", role, "isAdmin",
				is_suspended AS "isSuspended", locked_at AS "lockedAt", must_change_password AS "mustChangePassword"
			FROM users WHERE id=${expected.id} FOR SHARE
		`)
	)
	if (!home || home.isSuspended || home.lockedAt)
		throw new UnauthorizedException("This account is unavailable.")
	if (home.mustChangePassword)
		throw new ForbiddenException("Change your password before continuing.")
	const [session] = rows<{ id: string }>(
		await db.execute(sql`
			SELECT id FROM sessions WHERE id=${expected.sessionId} AND user_id=${home.id}
				AND expires_at>now() FOR SHARE
		`)
	)
	if (!session) throw new UnauthorizedException("Your session has expired.")
	// Revoking the company or its administrator membership must not race execution.
	await db.execute(sql`
		SELECT id FROM companies WHERE id IN (${home.companyId}, ${expected.companyId}) ORDER BY id FOR SHARE
	`)
	await db.execute(sql`
		SELECT company_id FROM company_workspace_memberships
		WHERE company_id=${expected.companyId} AND user_id=${home.id} FOR SHARE
	`)
	try {
		const access = await resolveWorkspaceAccess(db, {
			userId: home.id,
			sessionId: expected.sessionId,
			homeCompanyId: home.companyId,
			homeRole: home.role,
			homeIsAdmin: home.isAdmin,
		})
		if (
			access.companyId !== expected.companyId ||
			access.isAdmin !== true ||
			access.isReadOnlyWorkspace
		)
			throw new ForbiddenException("Company administrator access is required for override delete.")
		return { ...home, ...access, companyId: expected.companyId, sessionId: expected.sessionId }
	} catch (error) {
		if (error instanceof WorkspaceAccessError)
			throw new ForbiddenException("Workspace changed. Reload before continuing.")
		throw error
	}
}
