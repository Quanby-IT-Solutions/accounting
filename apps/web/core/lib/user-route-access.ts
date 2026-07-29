import { cache } from "react"
import { eq } from "drizzle-orm"

import {
	APP_ROUTE_PATHS,
	DASHBOARD_ROUTE,
	normalizeAllowedRoutes,
	type AppRoutePath,
} from "@repo/contracts"
import { createDBClient } from "@repo/db/client"
import { userPageAccess, users } from "@repo/db/schema"

export type UserRouteAccess = {
	allowedRoutes: AppRoutePath[]
	restrictedRedirectPath: AppRoutePath
}

let dbClient: ReturnType<typeof createDBClient> | null = null

function getDbClient() {
	dbClient ??= createDBClient()
	return dbClient
}

function fallbackRouteAccess(role?: string | null): UserRouteAccess {
	if (role === "super_administrator") {
		return {
			allowedRoutes: normalizeAllowedRoutes(APP_ROUTE_PATHS),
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
	fallbackRole?: string | null
): Promise<UserRouteAccess> {
	try {
		const db = getDbClient()
		const [user] = await db
			.select({
				id: users.id,
				role: users.role,
			})
			.from(users)
			.where(eq(users.id, userId))
			.limit(1)

		if (!user) return fallbackRouteAccess(fallbackRole)

		const accessRows = await db
			.select({ routePath: userPageAccess.routePath })
			.from(userPageAccess)
			.where(eq(userPageAccess.userId, userId))

		const storedRoutes = accessRows
			.map(row => row.routePath)
			.filter((route): route is AppRoutePath => APP_ROUTE_PATHS.includes(route as AppRoutePath))

		const allowedRoutes =
			user.role === "super_administrator"
				? normalizeAllowedRoutes(APP_ROUTE_PATHS)
				: storedRoutes.length > 0
					? normalizeAllowedRoutes(storedRoutes)
					: normalizeAllowedRoutes([DASHBOARD_ROUTE])

		return {
			allowedRoutes,
			restrictedRedirectPath: DASHBOARD_ROUTE,
		}
	} catch (error) {
		console.error("[user-route-access] Failed to load route access.", error)
		return fallbackRouteAccess(fallbackRole)
	}
}

export const getUserRouteAccess = cache(loadUserRouteAccess)
