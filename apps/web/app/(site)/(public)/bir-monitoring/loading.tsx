import { Skeleton } from "@/core/components/ui/skeleton"

export default function Loading() {
	return (
		<div
			role="status"
			aria-label="Loading monitoring records"
			className="mx-auto w-full max-w-7xl space-y-4 p-6"
		>
			<Skeleton className="h-8 w-56" />
			<Skeleton className="h-14 w-full" />
			{Array.from({ length: 5 }, (_, i) => (
				<Skeleton key={i} className="h-9 w-full" />
			))}
		</div>
	)
}
