import type { Route } from "next"
import { redirect } from "next/navigation"

import { APPLICANT_ONBOARDING_PATH, ONBOARDING_APPLICATIONS_ROUTE } from "@repo/contracts"

import { loginRedirectPath, passwordChangeRedirectPath } from "@/core/lib/return-path"
import { requiresPasswordChange } from "@/core/lib/security-policy"
import { getSession, SessionVerificationError } from "@/services/better-auth/auth-server"
import { ApplicantReview } from "@/features/applicant-onboarding/components/applicant-review"
import { ApplicantReviewShell } from "@/features/applicant-onboarding/components/applicant-review-shell"
import { SessionRecovery } from "@/features/auth/components/session-recovery"

export default async function OnboardingApplicationsPage() {
	let session
	try {
		session = await getSession()
	} catch (error) {
		if (error instanceof SessionVerificationError)
			return <SessionRecovery retryAfterMs={error.retryAfterMs} />
		throw error
	}
	if (!session) redirect(loginRedirectPath(ONBOARDING_APPLICATIONS_ROUTE) as Route)

	const { user } = session
	if (requiresPasswordChange(user))
		redirect(passwordChangeRedirectPath(ONBOARDING_APPLICATIONS_ROUTE) as Route)
	if ("onboardingRequired" in user && user.onboardingRequired === true)
		redirect(APPLICANT_ONBOARDING_PATH)

	const isOnboardingAdmin = "isOnboardingAdmin" in user && user.isOnboardingAdmin === true
	const canReviewOnboarding = "canReviewOnboarding" in user && user.canReviewOnboarding === true
	if (!canReviewOnboarding && !isOnboardingAdmin) redirect("/dashboard")

	return (
		<ApplicantReviewShell
			showPlatformTools={!isOnboardingAdmin && canReviewOnboarding}
			account={{ name: user.name, email: user.email, image: user.image }}
			canViewSystemData={user.canViewSystemData === true}
		>
			{canReviewOnboarding ? (
				<ApplicantReview key={user.id} reviewerId={user.id} />
			) : (
				<main role="alert" className="mx-auto max-w-6xl space-y-2 p-4 sm:p-6">
					<h1 className="text-2xl font-semibold">Onboarding applications</h1>
					<p className="text-muted-foreground text-sm">
						Your account does not have permission to review applications.
					</p>
				</main>
			)}
		</ApplicantReviewShell>
	)
}
