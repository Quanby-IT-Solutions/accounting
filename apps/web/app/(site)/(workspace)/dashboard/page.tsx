import { redirect } from "next/navigation"

import { isRouteAllowedByUser } from "@repo/contracts"

import { getUserRouteAccess } from "@/core/lib/user-route-access"
import { getSession } from "@/services/better-auth/auth-server"

export default async function DashboardPage() {
	const session = await getSession()
	if (!session) redirect("/login")
	const user = session.user as typeof session.user & {
		companyId?: string | null
		isAdmin?: boolean
	}
	const access = await getUserRouteAccess(user.id, user.isAdmin === true, user.companyId)
	if (isRouteAllowedByUser("/accounting/sales-invoice", access.allowedRoutes))
		redirect("/accounting/sales-invoice")
	return (
		<div className="mx-auto max-w-xl p-6">
			<h1 className="text-xl font-semibold">Invoice access required</h1>
			<p className="text-muted-foreground mt-2">
				Ask your company administrator to grant you access to invoices.
			</p>
		</div>
	)
}
