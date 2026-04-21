type SecurityUserLike = {
	mustChangePassword?: unknown
	passwordExpiresAt?: unknown
}

export function isPasswordExpired(value: unknown, referenceDate = new Date()) {
	if (!value) return false
	const date = value instanceof Date ? value : new Date(String(value))
	if (Number.isNaN(date.getTime())) return false
	return date.getTime() <= referenceDate.getTime()
}

export function requiresPasswordChange(user: unknown, referenceDate = new Date()) {
	if (!user || typeof user !== "object") return false
	const securityUser = user as SecurityUserLike
	return (
		securityUser.mustChangePassword === true ||
		isPasswordExpired(securityUser.passwordExpiresAt, referenceDate)
	)
}
