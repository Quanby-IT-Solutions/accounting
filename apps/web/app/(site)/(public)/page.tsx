import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"
import { AccountingLanding } from "@/features/landing/components/accounting-landing"

export const metadata: Metadata = {
	title: "Quanby | Connected accounting for Philippine businesses",
	description:
		"Every sale. Every peso. Accounted for. Manage sales, purchases, payments, books, and BIR form drafts in one accounting workspace built for Philippine businesses.",
	icons: { icon: "/QAS.jpeg", apple: "/QAS.jpeg" },
}

export default async function Home() {
	const session = await getSession()

	if (session) {
		redirect("/dashboard")
	}

	return <AccountingLanding />
}
