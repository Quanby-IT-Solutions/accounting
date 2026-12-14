import { ForbiddenException, UnauthorizedException } from "@nestjs/common"
import { eq } from "drizzle-orm"

import {
	getOnboardingAdminAccess,
	isDesignatedGoogleOnboardingReviewer,
} from "@repo/auth/onboarding-admin"
import { APPLICANT_ONBOARDING_PATH } from "@repo/contracts/applicant-onboarding"
import { createDBClient } from "@repo/db/client"
import { users } from "@repo/db/schema"

import { getWorkspaceActor } from "./workspace-context"

export type CurrentActor = Pick<
	typeof users.$inferSelect,
	| "id"
	| "companyId"
	| "name"
	| "email"
	| "role"
	| "isAdmin"
	| "isSuspended"
	| "lockedAt"
	| "mustChangePassword"
> & {
	emailVerified?: boolean
	onboardingRequired?: boolean
	homeCompanyId?: string | null
	branchId?: number | null
	/** Verified per-request selection; never changes the user's assigned branch. */
	workspaceBranchId?: number | null
	isFirmAdmin?: boolean
	isClientWorkspace?: boolean
	workspaceRole?: "administrator" | "accountant" | "viewer" | null
}

/** Platform authority is an explicit deployment grant, never a legacy role label. */
export function isPlatformAdministrator(actorId: string | null | undefined): boolean {
	return getOnboardingAdminAccess(actorId).isPlatformAdmin
}

export async function requireHomeActor(
	actorId: string | null | undefined,
	options: { allowPasswordChangeRequired?: boolean } = {}
): Promise<CurrentActor> {
	if (!actorId) throw new UnauthorizedException("An authenticated account is required")
	const [actor] = await createDBClient()
		.select({
			id: users.id,
			companyId: users.companyId,
			branchId: users.branchId,
			name: users.name,
			email: users.email,
			emailVerified: users.emailVerified,
			restrictedRedirectPath: users.restrictedRedirectPath,
			role: users.role,
			isAdmin: users.isAdmin,
			isSuspended: users.isSuspended,
			lockedAt: users.lockedAt,
			mustChangePassword: users.mustChangePassword,
		})
		.from(users)
		.where(eq(users.id, actorId))
		.limit(1)
	if (!actor || actor.isSuspended || actor.lockedAt) {
		throw new UnauthorizedException("This account is unavailable")
	}
	if (actor.mustChangePassword && !options.allowPasswordChangeRequired) {
		throw new ForbiddenException("Change your password before continuing")
	}
	const { restrictedRedirectPath, ...homeActor } = actor
	return {
		...homeActor,
		onboardingRequired:
			restrictedRedirectPath === APPLICANT_ONBOARDING_PATH &&
			!isDesignatedGoogleOnboardingReviewer(actor),
	}
}

export async function requireCurrentActor(
	actorId: string | null | undefined,
	options: { allowPasswordChangeRequired?: boolean } = {}
): Promise<CurrentActor> {
	const scoped = getWorkspaceActor(actorId)
	if (!scoped) return requireHomeActor(actorId, options)
	if (scoped.mustChangePassword && !options.allowPasswordChangeRequired)
		throw new ForbiddenException("Change your password before continuing")
	return scoped
}

export async function assertPlatformAdministrator(
	actorId: string | null | undefined
): Promise<CurrentActor> {
	const actor = await requireCurrentActor(actorId)
	if (!isPlatformAdministrator(actor.id))
		throw new ForbiddenException("Platform administrator approval is required")
	return actor
}

export async function requireCompanyActor(
	actorId: string | null | undefined
): Promise<CurrentActor & { companyId: string }> {
	const actor = await requireCurrentActor(actorId)
	if (!actor.companyId) throw new ForbiddenException("A company assignment is required")
	return actor as CurrentActor & { companyId: string }
}

export async function assertCompanyAccess(
	actorId: string | null | undefined,
	companyId: string | null | undefined
) {
	const actor = await requireCompanyActor(actorId)
	if (!companyId || actor.companyId !== companyId)
		throw new ForbiddenException("Company access denied")
	return actor
}

/** Company authority is explicit and tenant-bound; legacy role names grant no administration. */
export function isCompanyAdministrator(
	actor: Pick<CurrentActor, "companyId" | "isAdmin">
): boolean {
	return Boolean(actor.companyId && actor.isAdmin)
}

export function canWriteCompanyAccounting(
	actor: Pick<CurrentActor, "companyId" | "isAdmin" | "role">
): boolean {
	return Boolean(actor.companyId && (actor.isAdmin || actor.role === "accountant"))
}

export function assertManagedCompanyUser(
	actor: CurrentActor,
	target: Pick<CurrentActor, "id" | "companyId">
) {
	if (isPlatformAdministrator(actor.id)) return
	if (
		!isCompanyAdministrator(actor) ||
		target.companyId !== actor.companyId ||
		isPlatformAdministrator(target.id) ||
		getOnboardingAdminAccess(target.id).isOnboardingAdmin
	) {
		throw new ForbiddenException("Company administrator access is required for this user")
	}
}
