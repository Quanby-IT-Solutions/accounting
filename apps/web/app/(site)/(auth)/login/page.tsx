import type { Route } from "next"
import { redirect } from "next/navigation"

import { BRAND_NAME } from "@repo/contracts/product-identity"

import { safeReturnPath } from "@/core/lib/return-path"
import { getSession } from "@/services/better-auth/auth-server"
import { AuthPageShell } from "@/features/auth/components/auth-page-shell"
import { LoginForm } from "@/features/auth/login/components/login-form"

export default async function LoginPage({
	searchParams,
}: {
	searchParams: Promise<{ registered?: string; redirect?: string }>
}) {
	const params = await searchParams
	const next = safeReturnPath(params.redirect) as Route
	if (await getSession()) redirect(next)
	const registered = params.registered === "1"

	return (
		<AuthPageShell label={`Sign in to ${BRAND_NAME}`}>
			<LoginForm registered={registered} />
		</AuthPageShell>
	)
}
