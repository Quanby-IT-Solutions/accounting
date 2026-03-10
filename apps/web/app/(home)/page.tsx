import type { Route } from "next"
import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"

export default async function Home() {
	const session = await getSession()
	
	if (!session) {
		// Not logged in, redirect to login
		redirect("/login")
	}
	
	// Role-based redirect for authenticated users
	const userRole = (session.user as any)?.role
	
	if (userRole === "enduser") {
		redirect("/enduser/ppmp" as Route)
	} else if (userRole === "supply") {
		redirect("/supply/purchase-order" as Route)
	} else if (userRole === "inspection") {
		redirect("/inspection/purchase-order" as Route)
	} else if (userRole === "superadmin") {
		redirect("/superadmin/dashboard" as Route)
	} else {
		// Fallback for unknown roles
		redirect("/dashboard" as Route)
	}
}
