import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"
import { AuthPageShell } from "@/features/auth/components/auth-page-shell"
import { LoginForm } from "@/features/auth/login/components/login-form"

export default async function LoginPage({
	searchParams,
}: {
	searchParams: Promise<{ registered?: string }>
}) {
	if (await getSession()) redirect("/dashboard")
	const registered = (await searchParams).registered === "1"

	return (
		<AuthPageShell label="Sign in to Quanby Computerized Accounting System">
			<LoginForm registered={registered} />
		</AuthPageShell>
	)
}
