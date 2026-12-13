import type { Route } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"

import { APPLICANT_ONBOARDING_PATH, ONBOARDING_APPLICATIONS_ROUTE } from "@repo/contracts"

import { loginRedirectPath } from "@/core/lib/return-path"
import { getSession, SessionVerificationError } from "@/services/better-auth/auth-server"
import { SessionRecovery } from "@/features/auth/components/session-recovery"
import { MarketingOnboarding } from "@/features/landing/components/marketing-onboarding"
import { marketingMetadata } from "@/features/landing/lib/marketing-metadata"

export const metadata = marketingMetadata(
	"/onboarding",
	"BIR e-invoicing onboarding · Help Center | invoices.ph"
)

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
	if (!session.user.emailVerified) {
		if ("onboardingRequired" in session.user && session.user.onboardingRequired === true)
			redirect("/verify-email")
		return (
			<div className="marketing-container marketing-page">
				<h1 className="marketing-title">No onboarding application</h1>
				<p className="marketing-lead">There’s no onboarding application for this account.</p>
				<Link className="marketing-button mt-4" href="/dashboard">
					Open your workspace
				</Link>
			</div>
		)
	}
	return <MarketingOnboarding userId={session.user.id} />
}
