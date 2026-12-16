import { Skeleton } from "@/core/components/ui/skeleton"

export function BuyerInvoiceSkeleton() {
	return (
		<div
			role="status"
			aria-busy="true"
			aria-label="Loading invoice"
			className="flex min-h-0 flex-1 flex-col items-center gap-2 p-2 sm:p-4"
		>
			<Skeleton className="h-4 w-56 max-w-full shrink-0" />
			<div
				aria-hidden="true"
				className="bg-background aspect-[766/1095] max-h-full w-full max-w-[766px] min-w-0 rounded-sm p-6 shadow-md sm:w-auto sm:flex-1 sm:p-10"
			>
				<Skeleton className="h-7 w-40 max-w-full" />
				<Skeleton className="mt-3 h-4 w-3/4" />
				<Skeleton className="mt-8 h-24 w-full" />
				<Skeleton className="mt-5 ml-auto h-10 w-1/3" />
			</div>
		</div>
	)
}
