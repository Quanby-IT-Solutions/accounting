import type { Route } from "next"
import { redirect } from "next/navigation"

import { loginRedirectPath, passwordChangeRedirectPath } from "@/core/lib/return-path"
import { requiresPasswordChange } from "@/core/lib/security-policy"
import { getSession, SessionVerificationError } from "@/services/better-auth/auth-server"
import { SessionRecovery } from "@/features/auth/components/session-recovery"

import { MonitoringPanel } from "./monitoring-panel"

export default async function BirMonitoringPage() {
	let session
	try {
		session = await getSession()
	} catch (error) {
		if (error instanceof SessionVerificationError)
			return <SessionRecovery retryAfterMs={error.retryAfterMs} />
		throw error
	}
	if (!session) redirect(loginRedirectPath("/bir-monitoring") as Route)
	if (requiresPasswordChange(session.user))
		redirect(passwordChangeRedirectPath("/bir-monitoring") as Route)
	return <MonitoringPanel key={session.session.id} />
}
