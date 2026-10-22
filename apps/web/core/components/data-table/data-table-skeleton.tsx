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
}

export function DataTableSkeleton({ columnCount, rowCount = 10 }: DataTableSkeletonProps) {
	return (
		<div className="max-w-full min-w-0 space-y-4">
			<Table>
				<TableHeader>
					<TableRow>
						{Array.from({ length: columnCount }).map((_, i) => (
							<TableHead key={i}>
								<Skeleton className="h-6 w-full" />
							</TableHead>
						))}
					</TableRow>
				</TableHeader>
				<TableBody>
					{Array.from({ length: rowCount }).map((_, i) => (
						<TableRow key={i}>
							{Array.from({ length: columnCount }).map((_, j) => (
								<TableCell key={j}>
									<Skeleton className="h-6 w-full" />
								</TableCell>
							))}
						</TableRow>
					))}
				</TableBody>
			</Table>
			<div className="flex min-w-0 flex-col gap-3 px-2 xl:flex-row xl:items-center xl:justify-between">
				<Skeleton className="h-8 w-40" />
				<div className="flex min-w-0 flex-wrap items-center gap-3 lg:gap-6">
					<div className="flex items-center space-x-2">
						<Skeleton className="h-8 w-[100px]" />
						<Skeleton className="h-8 w-[70px]" />
					</div>
					<Skeleton className="h-8 w-[100px]" />
					<div className="flex items-center space-x-2">
						<Skeleton className="h-8 w-8" />
						<Skeleton className="h-8 w-8" />
						<Skeleton className="h-8 w-8" />
						<Skeleton className="h-8 w-8" />
					</div>
				</div>
			</div>
		</div>
	)
}
