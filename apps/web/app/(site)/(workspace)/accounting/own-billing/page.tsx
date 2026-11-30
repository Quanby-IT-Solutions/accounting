import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"
import { OwnBillingScreen } from "@/features/bir-technical/panels"

export default async function OwnBillingPage() {
	const session = await getSession()
	if (!session) redirect("/login")
	const companyId = (session.user as { companyId?: string | null }).companyId ?? ""
	return <OwnBillingScreen companyId={companyId} />
}
