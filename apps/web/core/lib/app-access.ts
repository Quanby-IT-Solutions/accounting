import {
	APP_ROLE_DEFAULT_POSITION,
	APP_ROLE_LABELS,
	defaultAppRole,
	QUANBY_APP_ROLES,
	roleHasAnyCapability,
	roleHasCapability,
	toAppRole,
	toLegacyAccessRole,
	type AppCapability,
	type AppRole,
	type LegacyAccessRole,
} from "@repo/contracts"

export type AppSessionUser = {
	id?: unknown
	role?: unknown
	name?: unknown
	email?: unknown
	isAdmin?: unknown
}

/** The server opens a company's admin pages by its verified `isAdmin` flag, so the menu does too. */
export function extractAppRole(user: unknown): AppRole | null {
	if (!user || typeof user !== "object") return null
	const { role, isAdmin } = user as AppSessionUser
	if (isAdmin === true) return "super_administrator"
	return toAppRole(role)
}

export function extractAppRoleOrDefault(user: unknown): any {
	return extractAppRole(user) ?? defaultAppRole()
}

export function extractLegacyAccessRole(user: unknown): LegacyAccessRole | null {
	return toLegacyAccessRole(extractAppRole(user))
}

export function extractLegacyAccessRoleOrDefault(user: unknown): LegacyAccessRole {
	return extractLegacyAccessRole(user) ?? toLegacyAccessRole(defaultAppRole()) ?? "superadmin"
}

export function extractUserId(user: unknown): string | null {
	if (!user || typeof user !== "object") return null
	const id = (user as AppSessionUser).id
	return typeof id === "string" && id.trim().length > 0 ? id.trim() : null
}

export function extractUserName(user: unknown): string | null {
	if (!user || typeof user !== "object") return null
	const name = (user as AppSessionUser).name
	return typeof name === "string" && name.trim().length > 0 ? name.trim() : null
}

export function extractUserEmail(user: unknown): string | null {
	if (!user || typeof user !== "object") return null
	const email = (user as AppSessionUser).email
	return typeof email === "string" && email.trim().length > 0 ? email.trim().toLowerCase() : null
}

export function canAccessCapability(role: AppRole | null | undefined, capability: AppCapability) {
	return roleHasCapability(role, capability)
}

export function canAccessAnyCapability(
	role: AppRole | null | undefined,
	capabilities: readonly AppCapability[]
) {
	return roleHasAnyCapability(role, capabilities)
}

export function getAppRoleLabel(role: AppRole | null | undefined) {
	if (!role) return APP_ROLE_LABELS[defaultAppRole()]
	return APP_ROLE_LABELS[role]
}

export function getAppRoleDefaultPosition(role: AppRole | null | undefined) {
	if (!role) return APP_ROLE_DEFAULT_POSITION[defaultAppRole()]
	return APP_ROLE_DEFAULT_POSITION[role]
}

export const APP_ROLE_OPTIONS = QUANBY_APP_ROLES.map(role => ({
	value: role,
	label: APP_ROLE_LABELS[role],
	position: APP_ROLE_DEFAULT_POSITION[role],
}))
