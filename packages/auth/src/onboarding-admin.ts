function hasListedUser(list: string | undefined, userId: string | null | undefined): boolean {
	return Boolean(userId && list?.split(",").some(entry => entry.trim() === userId))
}

/** Dedicated reviewers have no tenant or platform authority. */
export function getOnboardingAdminAccess(
	userId: string | null | undefined,
	onboardingRequired = false
) {
	const reviewList = process.env.ONBOARDING_ADMIN_USER_IDS
	const isOnboardingAdmin = !onboardingRequired && hasListedUser(reviewList, userId)
	const isPlatformAdmin =
		!onboardingRequired &&
		!isOnboardingAdmin &&
		hasListedUser(process.env.PLATFORM_ADMIN_USER_IDS, userId)
	return {
		isOnboardingAdmin,
		isPlatformAdmin,
		canReviewOnboarding: isOnboardingAdmin || (reviewList === undefined && isPlatformAdmin),
	}
}
