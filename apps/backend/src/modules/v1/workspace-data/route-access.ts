import { eq } from "drizzle-orm"

import {
	APP_ROUTE_PATHS,
	CORE_APP_ROUTE_PATHS,
	DASHBOARD_ROUTE,
	normalizeAllowedRoutes,
	type AppRoutePath,
} from "@repo/contracts"
import { createDBClient } from "@repo/db/client"
import { userPageAccess, users } from "@repo/db/schema"

import { isPlatformAdministrator, requireCurrentActor } from "@/common/security/actor-policy"

import type { DataSession } from "./types"

export async function GET(session: DataSession): Promise<Response> {
	if (!session?.user?.id)
		return Response.json({ message: "Authentication required." }, { status: 401 })
	await requireCurrentActor(session.user.id)
	const db = createDBClient()
	const [user] = await db
		.select({ role: users.role })
		.from(users)
		.where(eq(users.id, session.user.id))
		.limit(1)
	if (!user) return Response.json({ message: "User not found." }, { status: 404 })
	const access = await db
		.select({ routePath: userPageAccess.routePath })
		.from(userPageAccess)
		.where(eq(userPageAccess.userId, session.user.id))
	const storedRoutes = access
		.map(row => row.routePath)
		// Catalogue expansion restores administrator pages without widening stored legacy grants.
		.filter((route): route is AppRoutePath =>
			CORE_APP_ROUTE_PATHS.includes(route as (typeof CORE_APP_ROUTE_PATHS)[number])
		)
	return Response.json({
		userId: session.user.id,
		allowedRoutes: normalizeAllowedRoutes(
			isPlatformAdministrator(session.user.id)
				? APP_ROUTE_PATHS
				: storedRoutes.length
					? storedRoutes
					: [DASHBOARD_ROUTE]
		),
		restrictedRedirectPath: DASHBOARD_ROUTE,
	})
}
