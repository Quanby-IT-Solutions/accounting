import { cache } from "react"

import {
	COMPANY_ADMIN_APP_ROUTE_PATHS,
	DASHBOARD_ROUTE,
	normalizeAllowedRoutes,
	type AppRoutePath,
} from "@repo/contracts"

import { getSession } from "@/services/better-auth/auth-server"

import { extractAppRoleOrDefault } from "./app-access"
import { getCookieHeader } from "./cookie-utils"
import { canAccessRouteForUser } from "./route-access"
import { getApiUrl } from "./utils"

export type UserRouteAccess = {
	allowedRoutes: AppRoutePath[]
	restrictedRedirectPath: AppRoutePath
}

function fallbackRouteAccess(verifiedIsAdmin: boolean): UserRouteAccess {
	// A legacy role label is not administrator authority. This flag must come
	// from the verified server session, never a page grant or client input.
	if (verifiedIsAdmin === true) {
		return {
			allowedRoutes: normalizeAllowedRoutes(COMPANY_ADMIN_APP_ROUTE_PATHS),
			restrictedRedirectPath: DASHBOARD_ROUTE,
		}
	}

	return {
		allowedRoutes: [DASHBOARD_ROUTE],
		restrictedRedirectPath: DASHBOARD_ROUTE,
	}
}

export async function loadUserRouteAccess(
	userId: string,
	verifiedIsAdmin = false,
	companyId?: string | null
): Promise<UserRouteAccess> {
	try {
		const response = await fetch(`${getApiUrl()}/workspace-data/route-access`, {
			headers: {
				cookie: await getCookieHeader(),
				...(companyId
					? { "x-workspace-company-id": companyId, "x-workspace-user-id": userId }
					: {}),
			},
			cache: "no-store",
		})
		if (!response.ok) throw new Error(`Route access request failed (${response.status}).`)
		const access = (await response.json()) as UserRouteAccess & { userId: string }
		if (access.userId !== userId) throw new Error("Route access session mismatch.")
		return {
			allowedRoutes: normalizeAllowedRoutes(access.allowedRoutes),
			restrictedRedirectPath: DASHBOARD_ROUTE,
		}
	} catch (error) {
		console.error("[user-route-access] Failed to load route access.", error)
		return fallbackRouteAccess(verifiedIsAdmin)
	}
}

export const getUserRouteAccess = cache(loadUserRouteAccess)

export async function canCurrentUserAccessRoute(route: AppRoutePath) {
	const session = await getSession()
	if (!session) return false
	const { user } = session
	const isAdmin = "isAdmin" in user && user.isAdmin === true
	const companyId =
		"companyId" in user && typeof user.companyId === "string" ? user.companyId : null
	const { allowedRoutes } = await getUserRouteAccess(user.id, isAdmin, companyId)
	return canAccessRouteForUser(extractAppRoleOrDefault(user), route, allowedRoutes)
}
