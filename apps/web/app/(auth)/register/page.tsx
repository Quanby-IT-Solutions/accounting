import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"
import { RegisterForm } from "@/features/auth/register/components/register-form"

export default async function RegisterPage() {
	const session = await getSession()
	const isLoggedIn = !!session

	if (isLoggedIn) redirect("/dashboard")

	return (
		<div className="w-full max-w-sm md:max-w-4xl">
			<RegisterForm />
		</div>
	)
}
