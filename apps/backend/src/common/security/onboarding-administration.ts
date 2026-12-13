import { ForbiddenException } from "@nestjs/common"

import { getOnboardingAdminAccess } from "@repo/auth/onboarding-admin"

import { assertPlatformAdministrator, requireCurrentActor } from "./actor-policy"

export async function assertOnboardingAdministrator(actorId: string) {
	const explicitList = process.env.ONBOARDING_ADMIN_USER_IDS !== undefined
	const actor = await (explicitList ? requireCurrentActor : assertPlatformAdministrator)(actorId)
	if (
		actor.onboardingRequired ||
		(explicitList && !getOnboardingAdminAccess(actor.id).isOnboardingAdmin)
	)
		throw new ForbiddenException("Onboarding administrator access is required.")
	return actor
}
