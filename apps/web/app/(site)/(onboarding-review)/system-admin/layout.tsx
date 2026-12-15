import type { ReactNode } from "react"
import type { Metadata, Route } from "next"
import { headers } from "next/headers"
import { redirect } from "next/navigation"

import {
	loginRedirectPath,
	passwordChangeRedirectPath,
	safeReturnPath,
} from "@/core/lib/return-path"
import { requiresPasswordChange } from "@/core/lib/security-policy"
import { getSession, SessionVerificationError } from "@/services/better-auth/auth-server"
import { ApplicantReviewShell } from "@/features/applicant-onboarding/components/applicant-review-shell"
import { SessionRecovery } from "@/features/auth/components/session-recovery"

export const metadata: Metadata = { robots: { index: false, follow: false } }

/** Hides the pages from everyone else; the backend checks the access again on every read. */
export default async function SystemAdminLayout({ children }: { children: ReactNode }) {
	let session
	try {
		session = await getSession()
	} catch (error) {
		if (error instanceof SessionVerificationError)
			return <SessionRecovery retryAfterMs={error.retryAfterMs} />
		throw error
	}
	const returnTo = safeReturnPath((await headers()).get("x-pathname") ?? "/system-admin")
	if (!session) redirect(loginRedirectPath(returnTo) as Route)
	const { user } = session
	if (requiresPasswordChange(user)) redirect(passwordChangeRedirectPath(returnTo) as Route)
	if (user.isOnboardingAdmin !== true || user.canViewSystemData !== true) redirect("/dashboard")

	return (
		<ApplicantReviewShell
			showPlatformTools={false}
			account={{ name: user.name, email: user.email, image: user.image }}
			canViewSystemData
		>
			{children}
		</ApplicantReviewShell>
	)
}
