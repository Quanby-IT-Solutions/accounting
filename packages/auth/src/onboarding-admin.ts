function hasListedUser(list: string | undefined, userId: string | null | undefined): boolean {
	return Boolean(userId && list?.split(",").some(entry => entry.trim() === userId))
}

type ReviewerIdentity = {
	id: string
	email?: unknown
	emailVerified?: unknown
	companyId?: unknown
}

/** A designated Google identity can review while its applicant record stays intact. */
export function isDesignatedGoogleOnboardingReviewer(user: ReviewerIdentity): boolean {
	const [reviewerId, reviewerEmail, extra] =
		process.env.ONBOARDING_GOOGLE_REVIEWER_IDENTITY?.trim().split(":") ?? []
	return (
		extra === undefined &&
		user.id === reviewerId &&
		user.emailVerified === true &&
		user.companyId === null &&
		typeof user.email === "string" &&
		reviewerEmail?.toLowerCase() === user.email.toLowerCase() &&
		hasListedUser(process.env.ONBOARDING_ADMIN_USER_IDS, user.id)
	)
}

/**
 * View-only access to every company's records. It needs its own explicit list:
 * reviewing applications alone never grants it.
 */
export function canViewSystemData(userId: string | null | undefined): boolean {
	return (
		hasListedUser(process.env.SYSTEM_ADMIN_USER_IDS, userId) &&
		hasListedUser(process.env.ONBOARDING_ADMIN_USER_IDS, userId)
	)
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
