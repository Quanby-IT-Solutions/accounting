import Link from "next/link"
import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"
import { IncidentReports } from "@/features/incident-reports/incident-reports"

export default async function IncidentReportsPage() {
	const session = await getSession()
	if (!session || !("isPlatformAdmin" in session.user) || session.user.isPlatformAdmin !== true)
		redirect("/dashboard")

	const companyId = "companyId" in session.user ? session.user.companyId : null
	if (typeof companyId !== "string" || !companyId) {
		return (
			<main className="mx-auto max-w-5xl space-y-3 p-6">
				<h1 className="text-2xl font-semibold">Incident Reports</h1>
				<Link href="/accounting/client-workspaces" className="text-primary underline">
					Choose a workspace to review its incidents
				</Link>
			</main>
		)
	}

	return <IncidentReports key={companyId} companyId={companyId} userId={session.user.id} />
}
