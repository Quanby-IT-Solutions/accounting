"use client"

import { useEffect } from "react"
import Link from "next/link"
import { AlertCircleIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@/core/components/ui/button"

export default function WorkspaceError({
	error,
	reset,
}: {
	error: Error & { digest?: string }
	reset: () => void
}) {
	useEffect(() => {
		console.error("[workspace]", error)
	}, [error])

	return (
		<div className="flex flex-1 flex-col items-center justify-center gap-5 px-4 py-16">
			<div className="bg-destructive/10 flex size-14 items-center justify-center rounded-full">
				<HugeiconsIcon icon={AlertCircleIcon} className="text-destructive size-7" strokeWidth={2} />
			</div>
			<div className="space-y-1 text-center">
				<h2 className="text-foreground text-lg font-semibold">Something went wrong</h2>
				<p className="text-muted-foreground max-w-sm text-sm">
					{error.message ||
						"An unexpected error occurred. Refresh the page or return to the dashboard."}
				</p>
			</div>
			<div className="flex flex-wrap items-center justify-center gap-2">
				<Button onClick={reset}>Try again</Button>
				<Button variant="outline" nativeButton={false} render={<Link href="/dashboard" />}>
					Back to Dashboard
				</Button>
			</div>
		</div>
	)
}
