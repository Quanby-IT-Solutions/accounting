import type { Metadata, Route } from "next"
import Link from "next/link"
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
	if (!session.user.emailVerified) {
		if ("onboardingRequired" in session.user && session.user.onboardingRequired === true)
			redirect("/verify-email")
		return (
			<div className="mx-auto max-w-4xl space-y-3 px-4 py-10 sm:px-6">
				<h1 className="text-2xl font-semibold">No onboarding application</h1>
				<p className="text-muted-foreground">There’s no onboarding application for this account.</p>
				<Link className="text-primary font-medium underline underline-offset-4" href="/dashboard">
					Open your workspace
				</Link>
			</div>
		)
	}
	return (
		<MarketingOnboarding
			userId={session.user.id}
			account={{ name: session.user.name, email: session.user.email }}
		/>
	)
}
