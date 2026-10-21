import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"
import { AccountingLanding } from "@/features/landing/components/accounting-landing"

export const metadata: Metadata = {
	title: "QAccounting by Quanby Solutions Inc.",
	description:
		"Bring sales, purchases, payments, books and financial reports together with QAccounting, an accounting workspace for Philippine businesses.",
	icons: { icon: "/qaccounting.png", apple: "/qaccounting.png" },
}

export default async function Home() {
	const session = await getSession()

	if (session) {
		redirect("/dashboard")
	}

	return <AccountingLanding />
}
