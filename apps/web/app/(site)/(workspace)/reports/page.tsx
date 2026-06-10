import { redirect } from "next/navigation"

import { extractAppRoleOrDefault } from "@/core/lib/app-access"
import { canAccessRouteUrl } from "@/core/lib/route-access"
import { getSession } from "@/services/better-auth/auth-server"

const REPORT_ENTRY_ROUTES = [
	"/reports/pr",
	"/reports/ris",
	"/reports/iar",
	"/reports/rsmi",
	"/reports/wmr",
	"/reports/stock-card",
	"/reports/property-card",
	"/reports/compile-reports",
] as const

export default async function ReportsPage() {
	const session = await getSession()
	const role = extractAppRoleOrDefault(session?.user)
	const targetRoute =
		REPORT_ENTRY_ROUTES.find(route => canAccessRouteUrl(role, route)) ?? "/dashboard"

	redirect(targetRoute)
}
