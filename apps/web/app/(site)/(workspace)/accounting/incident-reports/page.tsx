import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"
import { IncidentReportScreen } from "@/features/bir-technical/panels"

export default async function IncidentReportsPage() {
	const session = await getSession()
	if (!session) redirect("/login")
	const companyId = (session.user as { companyId?: string | null }).companyId ?? ""
	return <IncidentReportScreen companyId={companyId} />
}
