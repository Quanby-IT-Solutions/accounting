import { eq } from "drizzle-orm"

import {
	ACCOUNTANT_APP_ROUTE_PATHS,
	APP_ROUTE_PATHS,
	COMPANY_ADMIN_APP_ROUTE_PATHS,
	CORE_APP_ROUTE_PATHS,
	DASHBOARD_ROUTE,
	normalizeAllowedRoutes,
	type AppRoutePath,
} from "@repo/contracts"
import { createDBClient } from "@repo/db/client"
import { userPageAccess } from "@repo/db/schema"

import { isPlatformAdministrator, requireCurrentActor } from "@/common/security/actor-policy"
import { getWorkspaceActor } from "@/common/security/workspace-context"

import type { DataSession } from "./types"

export async function GET(session: DataSession): Promise<Response> {
	if (!session?.user?.id)
		return Response.json({ message: "Authentication required." }, { status: 401 })
	const actor = await requireCurrentActor(session.user.id)
	const scoped = getWorkspaceActor(session.user.id)
	if (scoped?.isClientWorkspace) {
		return Response.json({
			userId: actor.id,
			allowedRoutes: normalizeAllowedRoutes(
				scoped.isAdmin
					? COMPANY_ADMIN_APP_ROUTE_PATHS
					: scoped.role === "accountant"
						? ACCOUNTANT_APP_ROUTE_PATHS
						: CORE_APP_ROUTE_PATHS
			),
			restrictedRedirectPath: DASHBOARD_ROUTE,
		})
	}
	const db = createDBClient()
	const access = await db
		.select({ routePath: userPageAccess.routePath })
		.from(userPageAccess)
		.where(eq(userPageAccess.userId, session.user.id))
	const grantableRoutes: readonly string[] =
		actor.role === "accountant" ? ACCOUNTANT_APP_ROUTE_PATHS : CORE_APP_ROUTE_PATHS
	const storedRoutes = access
		.map(row => row.routePath)
		// Catalogue expansion restores administrator pages without widening stored legacy grants.
		.filter((route): route is AppRoutePath => grantableRoutes.includes(route))
	return Response.json({
		userId: session.user.id,
		allowedRoutes: normalizeAllowedRoutes(
			isPlatformAdministrator(session.user.id)
				? APP_ROUTE_PATHS
				: actor.isAdmin
					? COMPANY_ADMIN_APP_ROUTE_PATHS
					: actor.role === "accountant"
						? storedRoutes.filter(route => ACCOUNTANT_APP_ROUTE_PATHS.includes(route))
						: storedRoutes.length
							? storedRoutes
							: [DASHBOARD_ROUTE]
		),
		restrictedRedirectPath: DASHBOARD_ROUTE,
	})
}
