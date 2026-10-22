"use client"

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { Table } from "@tanstack/react-table"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"

interface DataTablePaginationProps<TData> {
	table: Table<TData>
}

export function DataTablePagination<TData>({ table }: DataTablePaginationProps<TData>) {
	function handlePageSizeChange(value: string) {
		const nextPageSize = Number(value)
		if (!Number.isInteger(nextPageSize) || nextPageSize < 1) return
		table.setPageSize(nextPageSize)
		table.setPageIndex(0)
	}

	return (
		<div className="mt-5 flex flex-col gap-3 border-t pt-4 xl:flex-row xl:items-center xl:justify-between">
			<div className="text-muted-foreground flex-1 text-sm">
				{table.getFilteredSelectedRowModel().rows.length > 0 && (
					<span>
						{table.getFilteredSelectedRowModel().rows.length} of{" "}
						{table.getFilteredRowModel().rows.length} row(s) selected.
					</span>
				)}
			</div>
			<div className="flex min-w-0 flex-wrap items-center justify-between gap-3 sm:justify-start lg:gap-6">
				<div className="flex items-center gap-2">
					<p className="text-sm font-medium whitespace-nowrap">Rows per page</p>
					<Input
						type="number"
						min={1}
						value={table.getState().pagination.pageSize}
						onChange={event => handlePageSizeChange(event.target.value)}
						className="h-8 w-20"
					/>
				</div>
				<div className="flex min-w-0 items-center justify-center text-sm font-medium whitespace-nowrap">
					Page {table.getState().pagination.pageIndex + 1} of {table.getPageCount()}
				</div>
				<div className="flex items-center gap-2" aria-label="Table pagination">
					<Button
						variant="outline"
						className="hidden h-8 w-8 p-0 lg:flex"
						onClick={() => table.setPageIndex(0)}
						disabled={!table.getCanPreviousPage()}
					>
						<span className="sr-only">Go to first page</span>
						<HugeiconsIcon icon={ChevronsLeft} className="h-4 w-4" />
					</Button>
					<Button
						variant="outline"
						className="h-8 w-8 p-0"
						onClick={() => table.previousPage()}
						disabled={!table.getCanPreviousPage()}
					>
						<span className="sr-only">Go to previous page</span>
						<HugeiconsIcon icon={ChevronLeft} className="h-4 w-4" />
					</Button>
					<Button
						variant="outline"
						className="h-8 w-8 p-0"
						onClick={() => table.nextPage()}
						disabled={!table.getCanNextPage()}
					>
						<span className="sr-only">Go to next page</span>
						<HugeiconsIcon icon={ChevronRight} className="h-4 w-4" />
					</Button>
					<Button
						variant="outline"
						className="hidden h-8 w-8 p-0 lg:flex"
						onClick={() => table.setPageIndex(table.getPageCount() - 1)}
						disabled={!table.getCanNextPage()}
					>
						<span className="sr-only">Go to last page</span>
						<HugeiconsIcon icon={ChevronsRight} className="h-4 w-4" />
					</Button>
				</div>
			</div>
		</div>
	)
}
