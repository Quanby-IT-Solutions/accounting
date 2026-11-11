"use client"

import Link from "next/link"

import { Button } from "@/core/components/ui/button"
import { useSignOutMutation } from "@/features/auth/api/session.hooks"

export function CompanyAssignmentRequired() {
	const signOut = useSignOutMutation()
	return (
		<main className="bg-background flex min-h-screen items-center justify-center p-6">
			<section className="bg-card w-full max-w-lg space-y-4 rounded-2xl border p-6 shadow-sm">
				<h1 className="text-2xl font-semibold">Choose your workspace</h1>
				<p className="text-muted-foreground text-sm leading-relaxed">
					You can create or open client workspaces now. Ask your company Admin to assign a home
					company if you also need access to its books.
				</p>
				<Button render={<Link href="/accounting/client-workspaces" />}>
					Open client workspaces
				</Button>
				<Button
					type="button"
					variant="outline"
					disabled={signOut.isPending}
					onClick={() => signOut.mutate()}
				>
					{signOut.isPending ? "Signing out..." : "Sign out"}
				</Button>
			</section>
		</main>
	)
}
