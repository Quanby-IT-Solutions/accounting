import { Skeleton } from "@/core/components/ui/skeleton"

/** Reserves the document pane while the draft's branch/template facts are loading. */
export function InvoicePreviewSkeleton({ label }: { label: string }) {
	return (
		<div
			role="status"
			aria-label={label}
			aria-busy="true"
			data-testid="invoice-preview-skeleton"
			className="mx-auto h-full min-h-0 w-full max-w-md overflow-hidden"
		>
			<span className="sr-only">{label}</span>
			<div
				aria-hidden="true"
				className="bg-card aspect-[210/297] w-full space-y-6 rounded-lg border p-5 sm:p-7"
			>
				<div className="flex items-start justify-between gap-4">
					<div className="w-3/5 space-y-2">
						<Skeleton className="h-5 w-full" />
						<Skeleton className="h-3 w-4/5" />
						<Skeleton className="h-3 w-3/5" />
					</div>
					<Skeleton className="h-10 w-1/4" />
				</div>
				<div className="space-y-3 border-y py-4">
					<Skeleton className="h-3 w-3/4" />
					<Skeleton className="h-3 w-1/2" />
					<Skeleton className="h-3 w-2/3" />
				</div>
				<div className="space-y-4">
					<Skeleton className="h-6 w-full" />
					{Array.from({ length: 5 }, (_, index) => (
						<Skeleton key={index} className="h-3 w-full" />
					))}
				</div>
				<div className="ml-auto w-1/2 space-y-3 border-t pt-4">
					<Skeleton className="h-3 w-full" />
					<Skeleton className="h-3 w-full" />
					<Skeleton className="h-5 w-full" />
				</div>
			</div>
		</div>
	)
}
