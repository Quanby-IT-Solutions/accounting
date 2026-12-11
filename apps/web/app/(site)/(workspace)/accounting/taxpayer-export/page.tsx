import { redirect } from "next/navigation"

import { TaxpayerExport } from "@/features/taxpayer-export/taxpayer-export"
import { getSession } from "@/services/better-auth/auth-server"

export default async function TaxpayerExportPage() {
	const session = await getSession()
	if (!session || !("isAdmin" in session.user) || session.user.isAdmin !== true)
		redirect("/dashboard")

	return <TaxpayerExport />
}
