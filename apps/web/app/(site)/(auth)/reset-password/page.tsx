import { Suspense } from "react"

import { PasswordPageSkeleton } from "@/features/auth/components/auth-page-skeleton"
import { ResetPasswordForm } from "@/features/auth/login/components/reset-password-form"

export default function ResetPasswordPage() {
	return (
		<div className="w-full max-w-sm md:max-w-md">
			<Suspense fallback={<PasswordPageSkeleton />}>
				<ResetPasswordForm />
			</Suspense>
		</div>
	)
}
