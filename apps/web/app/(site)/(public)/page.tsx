import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"
import { AccountingLanding } from "@/features/landing/components/accounting-landing"

export const metadata: Metadata = {
	title: "Quanby Computerized Accounting System powered by Quanby Solutions Inc",
	description:
		"Your business. Accounted for. Manage invoices, payments, books of accounts, financial reports and supported BIR form preparation in one Quanby workspace for Philippine businesses.",
	icons: { icon: "/QAS.jpeg", apple: "/QAS.jpeg" },
}

export default async function Home() {
	const session = await getSession()

	if (session) {
		redirect("/dashboard")
	}

	return <AccountingLanding />
}
