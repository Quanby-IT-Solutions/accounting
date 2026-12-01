import type { Route } from "next"
import { redirect } from "next/navigation"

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

	if (!requiresPasswordChange(session.user)) {
		redirect(next as Route)
	}

	return <ForcePasswordChangeForm redirectTo={next} />
}
