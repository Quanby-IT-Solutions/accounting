import { redirect } from "next/navigation"

import { isRouteAllowedByUser } from "@repo/contracts"

import { getUserRouteAccess } from "@/core/lib/user-route-access"
import { getSession } from "@/services/better-auth/auth-server"
import { CreditMemoWorkspace } from "@/features/sales-invoice-official-receipt/components/credit-memo-workspace"

export default async function CreditMemoPage() {
	const session = await getSession()
	if (!session) redirect("/login")
	const user = session.user as typeof session.user & {
		companyId?: string | null
		isAdmin?: boolean
	}
	const companyId = user.companyId
	if (typeof companyId !== "string" || !companyId.trim())
		return (
			<div className="mx-auto max-w-xl p-6">
				<h1 className="text-xl font-semibold">Company workspace required</h1>
				<p className="text-muted-foreground mt-2">
					Ask your company administrator to assign or select a company workspace before viewing
					credit memos.
				</p>
			</div>
		)
	const access = await getUserRouteAccess(user.id, user.isAdmin === true, companyId)
	if (isRouteAllowedByUser("/accounting/sales-invoice", access.allowedRoutes))
		return <CreditMemoWorkspace companyId={companyId} userId={user.id} />
	return (
		<div className="mx-auto max-w-xl p-6">
			<h1 className="text-xl font-semibold">Invoice access required</h1>
			<p className="text-muted-foreground mt-2">
				Ask your company administrator to grant you access to invoices.
			</p>
		</div>
	)
}
