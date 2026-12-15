import type { Route } from "next"
import { redirect } from "next/navigation"

import { ONBOARDING_APPLICATIONS_ROUTE } from "@repo/contracts"
import { BRAND_NAME } from "@repo/contracts/product-identity"

import { safeReturnPath } from "@/core/lib/return-path"
import { getSession } from "@/services/better-auth/auth-server"
import { AuthPageShell } from "@/features/auth/components/auth-page-shell"
import { LoginForm } from "@/features/auth/login/components/login-form"

export default async function LoginPage({
	searchParams,
}: {
	searchParams: Promise<{ registered?: string; redirect?: string; google?: string; error?: string }>
}) {
	const params = await searchParams
	const next = safeReturnPath(params.redirect) as Route
	const session = await getSession()
	if (session) {
		if ("isOnboardingAdmin" in session.user && session.user.isOnboardingAdmin === true)
			redirect(ONBOARDING_APPLICATIONS_ROUTE)
		redirect(next)
	}
	const registered = params.registered === "1"

	return (
		<AuthPageShell label={`Sign in to ${BRAND_NAME}`}>
			<LoginForm
				registered={registered}
				googleFailed={params.google === "failed"}
				googleError={params.error}
				returnTo={next}
			/>
		</AuthPageShell>
	)
}
