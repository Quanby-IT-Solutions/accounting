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
				<tr key={`table-skeleton-${rowIndex}`} className="border-b last:border-0">
					{Array.from({ length: columnCount }).map((__, columnIndex) => (
						<td key={columnIndex} className="px-3 py-3 align-top">
							<Skeleton
								className={
									columnIndex === columnCount - 1
										? "ml-auto h-8 w-8 rounded-full"
										: columnIndex % 3 === 0
											? "h-4 w-36"
											: "h-4 w-24"
								}
							/>
							{columnIndex % 4 === 0 ? <Skeleton className="mt-2 h-3 w-28" /> : null}
						</td>
					))}
				</tr>
			))}
		</>
	)
}
