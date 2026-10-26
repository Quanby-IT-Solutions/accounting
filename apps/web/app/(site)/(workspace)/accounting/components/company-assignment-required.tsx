"use client"

import { Button } from "@/core/components/ui/button"
import { useSignOutMutation } from "@/features/auth/api/session.hooks"

export function CompanyAssignmentRequired() {
	const signOut = useSignOutMutation()
	return (
		<main className="bg-background flex min-h-screen items-center justify-center p-6">
			<section className="bg-card w-full max-w-lg space-y-4 rounded-2xl border p-6 shadow-sm">
				<h1 className="text-2xl font-semibold">Company assignment required</h1>
				<p className="text-muted-foreground text-sm leading-relaxed">
					Ask your company Admin to assign your account to their company. Your company workspace
					will become available after they update your account.
				</p>
				<Button type="button" disabled={signOut.isPending} onClick={() => signOut.mutate()}>
					{signOut.isPending ? "Signing out..." : "Sign out"}
				</Button>
			</section>
		</main>
	)
}
