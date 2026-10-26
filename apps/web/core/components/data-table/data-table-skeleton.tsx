import { Skeleton } from "@/core/components/ui/skeleton"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"

interface DataTableSkeletonProps {
	columnCount: number
	rowCount?: number
	showPagination?: boolean
	announce?: boolean
}

export function DataTableSkeleton({
	columnCount,
	rowCount = 10,
	showPagination = true,
	announce = true,
}: DataTableSkeletonProps) {
	return (
		<div
			className="min-w-0 max-w-full space-y-4"
			role={announce ? "status" : undefined}
			aria-label={announce ? "Loading table records" : undefined}
			aria-busy={announce || undefined}
		>
			{announce ? <span className="sr-only">Loading table records…</span> : null}
			<div aria-hidden="true" inert>
				<Table className="min-w-[720px]">
					<TableHeader>
						<TableRow>
							{Array.from({ length: columnCount }).map((_, i) => (
								<TableHead key={i} className="px-3 py-3">
									<Skeleton className="h-3 w-3/4" />
								</TableHead>
							))}
						</TableRow>
					</TableHeader>
					<TableBody>
						{Array.from({ length: rowCount }).map((_, i) => (
							<TableRow key={i}>
								{Array.from({ length: columnCount }).map((_, j) => (
									<TableCell key={j} className="px-3 py-3 align-top">
										<Skeleton
											className={j === columnCount - 1 ? "ml-auto h-8 w-8 rounded-lg" : "h-4 w-4/5"}
										/>
										{j === 0 || j === 1 ? <Skeleton className="mt-2 h-3 w-3/5" /> : null}
									</TableCell>
								))}
							</TableRow>
						))}
					</TableBody>
				</Table>
				{showPagination ? (
					<div className="mt-4 flex min-w-0 flex-col gap-3 border-t pt-3 text-xs sm:flex-row sm:items-center sm:justify-between">
						<Skeleton className="h-3 w-40" />
						<div className="flex min-w-0 flex-wrap items-center gap-3 lg:gap-6">
							<div className="flex items-center space-x-2">
								<Skeleton className="h-3 w-20" />
								<Skeleton className="h-8 w-[70px]" />
							</div>
							<Skeleton className="h-3 w-20" />
							<div className="flex items-center space-x-2">
								<Skeleton className="h-8 w-8" />
								<Skeleton className="h-8 w-8" />
								<Skeleton className="h-8 w-8" />
								<Skeleton className="h-8 w-8" />
							</div>
						</div>
					</div>
				) : null}
			</div>
		</div>
	)
}
