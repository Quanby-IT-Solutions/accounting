import Link from "next/link"
import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"
import { OperationsReport } from "@/features/operations-report/operations-report"

export default async function OperationsReportPage() {
	const session = await getSession()
	if (!session || !("isPlatformAdmin" in session.user) || session.user.isPlatformAdmin !== true)
		redirect("/dashboard")
	const companyId = "companyId" in session.user ? session.user.companyId : null
	if (typeof companyId !== "string" || !companyId) {
		return (
			<main className="mx-auto max-w-5xl space-y-3 p-6">
				<h1 className="text-2xl font-semibold">Operations Report</h1>
				<Link href="/accounting/client-workspaces" className="text-primary underline">
					Choose a workspace to report on its operations
				</Link>
			</main>
		)
	}
	const canFile =
		"isAdmin" in session.user &&
		session.user.isAdmin === true &&
		!("isClientWorkspace" in session.user && session.user.isClientWorkspace === true) &&
		(!("homeCompanyId" in session.user) || (session.user.homeCompanyId ?? companyId) === companyId)
	return (
		<OperationsReport
			key={companyId}
			companyId={companyId}
			userId={session.user.id}
			canFile={canFile}
		/>
	)
}
