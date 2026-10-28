import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"
import { AccountingLanding } from "@/features/landing/components/accounting-landing"

export const metadata: Metadata = {
	title: "Quanby Computerized Accounting System powered by Quanby Solutions Inc",
	description:
		"Every sale. Every peso. Accounted for. Bring invoicing, computerized accounting and BIR form preparation together with Quanby Computerized Accounting System for Philippine businesses.",
	icons: { icon: "/QAS.jpeg", apple: "/QAS.jpeg" },
}

export default async function Home() {
	const session = await getSession()

	if (session) {
		redirect("/dashboard")
	}

	return <AccountingLanding />
}
