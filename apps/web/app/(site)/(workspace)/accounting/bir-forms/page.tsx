import { redirect } from "next/navigation"

import { extractAppRoleOrDefault } from "@/core/lib/app-access"
import { getUserRouteAccess } from "@/core/lib/user-route-access"
import { getSession } from "@/services/better-auth/auth-server"

import BirFormsDirectory from "./bir-forms-directory"

export default async function BirFormsDirectoryPage() {
	const session = await getSession()
	if (!session) redirect("/login")
	const isAdmin = "isAdmin" in session.user && session.user.isAdmin === true
	const { allowedRoutes } = await getUserRouteAccess(session.user.id, isAdmin)
	return (
		<BirFormsDirectory role={extractAppRoleOrDefault(session.user)} allowedRoutes={allowedRoutes} />
	)
}
