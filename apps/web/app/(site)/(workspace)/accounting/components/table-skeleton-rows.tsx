"use client"

import { Skeleton } from "@/core/components/ui/skeleton"

type TableSkeletonRowsProps = {
	columnCount: number
	rowCount?: number
}

export function TableSkeletonRows({ columnCount, rowCount = 10 }: TableSkeletonRowsProps) {
	return (
		<>
			{Array.from({ length: rowCount }).map((_, rowIndex) => (
				<tr
					key={`table-skeleton-${rowIndex}`}
					aria-hidden="true"
					className="border-b last:border-0"
				>
					{Array.from({ length: columnCount }).map((__, columnIndex) => (
						<td key={columnIndex} className="px-3 py-3 align-top">
							<Skeleton
								className={
									columnIndex === columnCount - 1
										? "ml-auto h-8 w-8 rounded-lg"
										: columnIndex % 3 === 0
											? "h-4 w-4/5"
											: "h-4 w-3/5"
								}
							/>
							{columnIndex % 4 === 0 ? <Skeleton className="mt-2 h-3 w-3/5" /> : null}
						</td>
					))}
				</tr>
			))}
		</>
	)
}
