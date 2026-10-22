import { DataTableSkeleton } from "@/core/components/data-table/data-table-skeleton"
import { Skeleton } from "@/core/components/ui/skeleton"

export function ModuleLoadingSkeleton() {
	return (
		<div className="max-w-full min-w-0 space-y-4">
			<div className="bg-card min-w-0 rounded-lg border p-4">
				<div className="grid gap-3 md:grid-cols-4">
					{Array.from({ length: 4 }).map((_, index) => (
						<div key={index} className="border-border/80 bg-card rounded-xl border p-4">
							<Skeleton className="h-4 w-24" />
							<Skeleton className="mt-3 h-8 w-12" />
						</div>
					))}
				</div>
			</div>

			<div className="bg-card min-w-0 rounded-lg border p-4">
				<div className="mb-4 grid gap-3 md:grid-cols-4">
					<Skeleton className="h-10 md:col-span-2" />
					<Skeleton className="h-10" />
					<Skeleton className="h-10" />
				</div>
				<DataTableSkeleton columnCount={7} rowCount={10} />
			</div>
		</div>
	)
}
