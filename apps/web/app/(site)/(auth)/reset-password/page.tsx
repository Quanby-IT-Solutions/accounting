import { Suspense } from "react"

import { ResetPasswordForm } from "@/features/auth/login/components/reset-password-form"

export default function ResetPasswordPage() {
	return (
		<div className="w-full max-w-sm md:max-w-md">
			<Suspense fallback={<div className="bg-muted h-10 w-full animate-pulse rounded-md" />}>
				<ResetPasswordForm />
			</Suspense>
		</div>
	)
}
