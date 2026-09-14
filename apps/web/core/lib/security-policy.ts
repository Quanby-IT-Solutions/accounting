type SecurityUserLike = {
	mustChangePassword?: unknown
}

/**
 * Passwords do not expire automatically. This only honours an explicit
 * administrator action for an individual account.
 */
export function requiresPasswordChange(user: unknown) {
	if (!user || typeof user !== "object") return false
	const securityUser = user as SecurityUserLike
	return securityUser.mustChangePassword === true
}
