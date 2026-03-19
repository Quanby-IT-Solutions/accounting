import { Skeleton } from "@/core/components/ui/skeleton"

export default function Loading() {
	return (
		<div className="flex min-h-screen flex-col gap-6 p-6 md:p-10">
			<div className="flex items-center justify-between">
				<Skeleton className="h-10 w-48" />
				<Skeleton className="h-10 w-32" />
			</div>
			<div className="grid gap-4 md:grid-cols-3">
				<Skeleton className="h-28 rounded-2xl" />
				<Skeleton className="h-28 rounded-2xl" />
				<Skeleton className="h-28 rounded-2xl" />
			</div>
			<Skeleton className="h-[420px] rounded-2xl" />
		</div>
	)
}

