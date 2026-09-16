import { Skeleton } from "@/core/components/ui/skeleton"

export function SetupLoadingSkeleton({
	variant = "table",
}: {
	variant?: "table" | "profile" | "template"
}) {
	const form = (
		<div className="grid gap-5 p-6 sm:grid-cols-2">
			{Array.from({ length: 12 }, (_, i) => (
				<div key={i} className="space-y-2">
					<Skeleton className="h-4 w-32" />
					<Skeleton className="h-10 w-full rounded-xl" />
				</div>
			))}
		</div>
	)
	return (
		<div
			role="status"
			aria-label="Loading setup page"
			className="mx-auto w-full max-w-7xl space-y-6 p-5"
		>
			<span className="sr-only">Loading your company setup…</span>
			<div className="flex items-center gap-3">
				<Skeleton className="size-14 rounded-2xl" />
				<div className="space-y-2">
					<Skeleton className="h-5 w-56" />
					<Skeleton className="h-4 w-40" />
				</div>
			</div>
			<div className="grid grid-cols-5 gap-3 rounded-2xl border p-3">
				{Array.from({ length: 5 }, (_, i) => (
					<Skeleton key={i} className="h-16 rounded-xl" />
				))}
			</div>
			<div className="bg-card overflow-hidden rounded-3xl border">
				<div className="space-y-3 border-b p-6">
					<Skeleton className="h-5 w-24" />
					<Skeleton className="h-8 w-64" />
					<Skeleton className="h-4 w-3/4" />
				</div>
				{variant === "profile" ? (
					form
				) : variant === "template" ? (
					<div className="grid gap-5 p-6 xl:grid-cols-[4fr_3fr]">
						<div className="rounded-2xl border">{form}</div>
						<div className="space-y-4 rounded-2xl border p-4">
							<Skeleton className="h-5 w-32" />
							<Skeleton className="h-10 w-full" />
							<Skeleton className="h-[520px] w-full rounded-none" />
						</div>
					</div>
				) : (
					<div className="p-6">
						<div className="mb-5 flex justify-between">
							<Skeleton className="h-6 w-48" />
							<Skeleton className="h-9 w-40 rounded-full" />
						</div>
						<div className="overflow-hidden rounded-xl border">
							<Skeleton className="h-10 rounded-none" />
							{Array.from({ length: 6 }, (_, i) => (
								<div key={i} className="grid grid-cols-5 gap-5 border-t p-4">
									{Array.from({ length: 5 }, (_, j) => (
										<Skeleton key={j} className="h-5 w-full" />
									))}
								</div>
							))}
						</div>
					</div>
				)}
				<div className="flex justify-between border-t p-5">
					<Skeleton className="h-9 w-28 rounded-full" />
					<Skeleton className="h-9 w-40 rounded-full" />
				</div>
			</div>
		</div>
	)
}
