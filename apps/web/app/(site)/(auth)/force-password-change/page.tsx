import type { Route } from "next"
import { redirect } from "next/navigation"

import { ONBOARDING_APPLICATIONS_ROUTE } from "@repo/contracts"

import { loginRedirectPath, safeReturnPath } from "@/core/lib/return-path"
import { requiresPasswordChange } from "@/core/lib/security-policy"
import { getSession } from "@/services/better-auth/auth-server"
import { ForcePasswordChangeForm } from "@/features/auth/login/components/force-password-change-form"

export default async function ForcePasswordChangePage({
	searchParams,
}: {
	searchParams: Promise<{ redirect?: string }>
}) {
	const next = safeReturnPath((await searchParams).redirect)
	const session = await getSession()

	if (!session) {
		redirect(loginRedirectPath(next) as Route)
	}

	const destination =
		"isOnboardingAdmin" in session.user && session.user.isOnboardingAdmin === true
			? ONBOARDING_APPLICATIONS_ROUTE
			: next
	if (!requiresPasswordChange(session.user)) {
		redirect(destination as Route)
	}

	return <ForcePasswordChangeForm redirectTo={destination} />
}
