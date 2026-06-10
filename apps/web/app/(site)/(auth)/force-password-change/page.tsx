import { redirect } from "next/navigation"

import { requiresPasswordChange } from "@/core/lib/security-policy"
import { getSession } from "@/services/better-auth/auth-server"
import { ForcePasswordChangeForm } from "@/features/auth/login/components/force-password-change-form"

export default async function ForcePasswordChangePage() {
	const session = await getSession()

	if (!session) {
		redirect("/login")
	}

	if (!requiresPasswordChange(session.user)) {
		redirect("/dashboard")
	}

	return (
		<div className="bg-muted/30 flex min-h-screen items-center justify-center px-4 py-12">
			<ForcePasswordChangeForm />
		</div>
	)
}
