"use client"

import type { ReactNode } from "react"
import Link from "next/link"

import { QAccountingBrand } from "@/core/components/brand/qaccounting-brand"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { useSignOutMutation } from "@/features/auth/api/session.hooks"
import { SessionActivity } from "@/features/auth/components/session-activity"

export function ApplicantReviewShell({
	children,
	showPlatformTools,
}: {
	children: ReactNode
	showPlatformTools: boolean
}) {
	const signOut = useSignOutMutation()

	return (
		<div className="bg-background text-foreground min-h-dvh">
			<SessionActivity />
			<header data-qacctg-workspace="" className="border-border border-b">
				<div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 p-4 sm:px-6">
					<div className="flex flex-wrap items-center gap-3" data-invoice-loader-target="">
						<QAccountingBrand priority />
						<Badge variant="secondary">Admin</Badge>
					</div>
					<div className="flex flex-wrap items-center gap-2">
						{showPlatformTools && (
							<Link
								href="/accounting/client-workspaces"
								className="text-muted-foreground hover:text-foreground rounded-md px-2 py-1 text-sm underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-offset-2"
							>
								Platform tools
							</Link>
						)}
						<Button
							type="button"
							variant="outline"
							onClick={() => signOut.mutate()}
							disabled={signOut.isPending}
						>
							{signOut.isPending ? "Signing out…" : "Sign out"}
						</Button>
					</div>
				</div>
			</header>
			{children}
		</div>
	)
}
