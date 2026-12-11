import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"
import { TaxpayerExport } from "@/features/taxpayer-export/taxpayer-export"

export default async function TaxpayerExportPage() {
	const session = await getSession()
	if (!session || !("isAdmin" in session.user) || session.user.isAdmin !== true)
		redirect("/dashboard")

	return <TaxpayerExport />
}
