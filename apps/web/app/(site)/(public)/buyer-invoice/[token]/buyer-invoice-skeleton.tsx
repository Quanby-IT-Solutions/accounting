import { Skeleton } from "@/core/components/ui/skeleton"

export function BuyerInvoiceSkeleton() {
	return (
		<div role="status" aria-busy="true" aria-label="Loading invoice" className="space-y-4">
			<Skeleton className="h-4 w-64 max-w-full" />
			<div className="flex flex-wrap gap-2">
				<Skeleton className="h-9 w-32 rounded-lg" />
				<Skeleton className="h-9 w-16 rounded-lg" />
			</div>
			<div aria-hidden="true" className="h-[80vh] rounded-md border p-6 sm:p-10">
				<Skeleton className="h-7 w-40 max-w-full" />
				<Skeleton className="mt-3 h-4 w-3/4" />
				<Skeleton className="mt-8 h-24 w-full" />
				<Skeleton className="mt-5 ml-auto h-10 w-1/3" />
			</div>
		</div>
	)
}
