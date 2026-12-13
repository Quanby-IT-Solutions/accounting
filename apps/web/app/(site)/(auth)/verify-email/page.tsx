import { redirect } from "next/navigation"

import { BRAND_NAME } from "@repo/contracts/product-identity"

import { getSession } from "@/services/better-auth/auth-server"
import { AuthPageShell } from "@/features/auth/components/auth-page-shell"
import { VerifyEmailForm } from "@/features/auth/register/components/verify-email-form"

export default async function VerifyEmailPage() {
	if ((await getSession())?.user.emailVerified) redirect("/dashboard")

	return (
		<AuthPageShell label={`Verify your ${BRAND_NAME} email`}>
			<VerifyEmailForm />
		</AuthPageShell>
	)
}
