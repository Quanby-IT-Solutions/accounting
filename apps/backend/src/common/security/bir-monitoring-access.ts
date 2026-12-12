import { ForbiddenException, UnauthorizedException } from "@nestjs/common"
import { sql } from "drizzle-orm"
import { z } from "zod"

import { createDBClient, type DBClient } from "@repo/db/client"
import { users } from "@repo/db/schema"

import { isPlatformAdministrator, type CurrentActor } from "./actor-policy"

export type BirMonitoringAccess = {
	actorId: string
	actor: CurrentActor
	companyIds: readonly string[]
	name: string
	role: CurrentActor["role"]
}

const explicitId = z
	.string()
	.regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/)
	.refine(value => value.toLowerCase() !== "all")
const grantsSchema = z
	.array(
		z
			.object({
				userId: explicitId,
				companyIds: z
					.array(explicitId)
					.min(1)
					.max(500)
					.refine(ids => new Set(ids).size === ids.length),
			})
			.strict()
	)
	.min(1)
	.max(100)
	.refine(grants => new Set(grants.map(grant => grant.userId)).size === grants.length)

function configuredGrants() {
	const raw = process.env.BIR_MONITORING_OFFICER_GRANTS_JSON
	if (!raw || raw.length > 128_000) return null
	try {
		const result = grantsSchema.safeParse(JSON.parse(raw) as unknown)
		return result.success ? result.data : null
	} catch {
		return null
	}
}

/** Server configuration only; role labels, headers and tenant grants never add officers. */
export function isBirMonitoringOfficerId(actorId: string) {
	return configuredGrants()?.some(grant => grant.userId === actorId) ?? false
}

/** Only deployment-configured company grants make an internal handoff available. */
export function hasBirMonitoringCompanyGrant(companyId: string) {
	return (
		configuredGrants()?.some(
			grant => grant.companyIds.includes(companyId) && !isPlatformAdministrator(grant.userId)
		) ?? false
	)
}

/** Separate reader authority. This never assigns a company or projects tenant permissions. */
export async function requireBirMonitoringAccess(
	actorId: string | undefined,
	reader?: Pick<DBClient, "execute">
): Promise<BirMonitoringAccess> {
	if (!actorId) throw new UnauthorizedException("An authenticated officer account is required.")
	const grant = configuredGrants()?.find(row => row.userId === actorId)
	if (!grant || isPlatformAdministrator(actorId))
		throw new ForbiddenException("Explicit BIR monitoring officer access is required.")
	const db = reader ?? createDBClient()
	const result = await db.execute(sql`
		SELECT id, name, email, company_id AS "companyId", branch_id AS "branchId", role,
			${users.isAdmin} AS "isAdmin", is_suspended AS "isSuspended", locked_at AS "lockedAt",
			must_change_password AS "mustChangePassword"
		FROM users WHERE id=${actorId} LIMIT 1 FOR SHARE
	`)
	const [actor] = (Array.isArray(result) ? result : result.rows) as CurrentActor[]
	if (!actor || actor.id !== actorId || actor.isSuspended !== false || actor.lockedAt !== null)
		throw new UnauthorizedException("This officer account is unavailable.")
	if (actor.mustChangePassword !== false)
		throw new ForbiddenException("Change your password before continuing")
	if (
		actor.companyId !== null ||
		actor.branchId !== null ||
		actor.isAdmin !== false ||
		actor.role !== "accountant"
	)
		throw new ForbiddenException(
			"BIR monitoring requires a dedicated unassigned non-administrator officer account."
		)
	return {
		actorId,
		actor,
		companyIds: Object.freeze([...grant.companyIds]),
		name: actor.name,
		role: actor.role,
	}
}
