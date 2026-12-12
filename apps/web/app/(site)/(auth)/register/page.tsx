import { redirect } from "next/navigation"

import { BRAND_NAME } from "@repo/contracts/product-identity"

import { getSession } from "@/services/better-auth/auth-server"
import { AuthPageShell } from "@/features/auth/components/auth-page-shell"
import { RegisterForm } from "@/features/auth/register/components/register-form"

export default async function RegisterPage() {
	if (await getSession()) redirect("/dashboard")

	return (
		<AuthPageShell label={`Create an ${BRAND_NAME} account`} mode="register">
			<RegisterForm />
		</AuthPageShell>
	)
}
