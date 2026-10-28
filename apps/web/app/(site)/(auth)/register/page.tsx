import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"
import { AuthPageShell } from "@/features/auth/components/auth-page-shell"
import { RegisterForm } from "@/features/auth/register/components/register-form"

export default async function RegisterPage() {
	if (await getSession()) redirect("/dashboard")

	return (
		<AuthPageShell label="Create a Quanby Computerized Accounting System account" mode="register">
			<RegisterForm />
		</AuthPageShell>
	)
}
