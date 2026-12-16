import type { Route } from "next"
import { redirect } from "next/navigation"

import { BRANCH_REQUESTS_ROUTE } from "@repo/contracts"

import { loginRedirectPath, passwordChangeRedirectPath } from "@/core/lib/return-path"
import { requiresPasswordChange } from "@/core/lib/security-policy"
import { getSession, SessionVerificationError } from "@/services/better-auth/auth-server"
import { ApplicantReviewShell } from "@/features/applicant-onboarding/components/applicant-review-shell"
import { SessionRecovery } from "@/features/auth/components/session-recovery"
import { BranchReview } from "@/features/branch-requests/components/branch-review"

/** Hides the page from everyone else; the backend checks the access again on every call. */
export default async function BranchRequestsReviewPage() {
	let session
	try {
		session = await getSession()
	} catch (error) {
		if (error instanceof SessionVerificationError)
			return <SessionRecovery retryAfterMs={error.retryAfterMs} />
		throw error
	}
	if (!session) redirect(loginRedirectPath(BRANCH_REQUESTS_ROUTE) as Route)
	const { user } = session
	if (requiresPasswordChange(user))
		redirect(passwordChangeRedirectPath(BRANCH_REQUESTS_ROUTE) as Route)
	if (!("canReviewOnboarding" in user) || user.canReviewOnboarding !== true) redirect("/dashboard")

	return (
		<ApplicantReviewShell
			showPlatformTools={!("isOnboardingAdmin" in user && user.isOnboardingAdmin === true)}
			account={{ name: user.name, email: user.email, image: user.image }}
			canViewSystemData={user.canViewSystemData === true}
		>
			<BranchReview key={user.id} reviewerId={user.id} />
		</ApplicantReviewShell>
	)
}
