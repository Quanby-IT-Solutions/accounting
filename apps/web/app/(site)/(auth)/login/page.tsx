import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"
import { AuthPageShell } from "@/features/auth/components/auth-page-shell"
import { LoginForm } from "@/features/auth/login/components/login-form"

export default async function LoginPage() {
	if (await getSession()) redirect("/dashboard")

	return (
		<AuthPageShell label="Sign in">
			<LoginForm />
		</AuthPageShell>
	)
}
