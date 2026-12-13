import type { Metadata, Route } from "next"
import { redirect } from "next/navigation"

import { APPLICANT_ONBOARDING_PATH, ONBOARDING_APPLICATIONS_ROUTE } from "@repo/contracts"

import { loginRedirectPath } from "@/core/lib/return-path"
import { getSession, SessionVerificationError } from "@/services/better-auth/auth-server"
import { SessionRecovery } from "@/features/auth/components/session-recovery"
import { MarketingOnboarding } from "@/features/landing/components/marketing-onboarding"

export const metadata: Metadata = {
	title: "Onboarding dashboard | invoices.ph",
	robots: { index: false, follow: false },
}

export default async function OnboardingPage() {
	let session
	try {
		session = await getSession()
	} catch (error) {
		if (error instanceof SessionVerificationError)
			return <SessionRecovery retryAfterMs={error.retryAfterMs} />
		throw error
	}
	if (!session) redirect(loginRedirectPath(APPLICANT_ONBOARDING_PATH) as Route)
	if ("isOnboardingAdmin" in session.user && session.user.isOnboardingAdmin === true)
		redirect(ONBOARDING_APPLICATIONS_ROUTE)
	return (
		<MarketingOnboarding
			userId={session.user.id}
			account={{ name: session.user.name, email: session.user.email }}
		/>
	)
}
