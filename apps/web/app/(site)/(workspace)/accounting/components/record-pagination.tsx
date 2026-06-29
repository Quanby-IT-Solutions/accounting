"use client"

import { useEffect, useMemo, useState } from "react"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"

const DEFAULT_PAGE_SIZE = 10

export function useRecordPagination<T>(
	records: T[],
	resetKey: string,
	initialPageSize = DEFAULT_PAGE_SIZE
) {
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(initialPageSize)
	const totalItems = records.length
	const totalPages = Math.max(1, Math.ceil(totalItems / pageSize))

	useEffect(() => {
		setPage(1)
	}, [resetKey])

	useEffect(() => {
		setPage(current => Math.min(current, totalPages))
	}, [totalPages])

	const pageItems = useMemo(() => {
		const start = (page - 1) * pageSize
		return records.slice(start, start + pageSize)
	}, [page, pageSize, records])

	return {
		page,
		pageItems,
		pageSize,
		setPage,
		setPageSize,
		totalItems,
		totalPages,
	}
}

type RecordPaginationProps = {
	itemLabel?: string
	page: number
	pageSize: number
	setPage: (page: number) => void
	setPageSize: (pageSize: number) => void
	totalItems: number
	totalPages: number
}

export function RecordPagination({
	itemLabel = "records",
	page,
	pageSize,
	setPage,
	setPageSize,
	totalItems,
	totalPages,
}: RecordPaginationProps) {
	const firstItem = totalItems === 0 ? 0 : (page - 1) * pageSize + 1
	const lastItem = Math.min(page * pageSize, totalItems)
	const pages = Array.from({ length: totalPages }, (_, index) => index + 1)

	function handlePageSizeChange(value: string) {
		const nextPageSize = Number(value)
		if (!Number.isInteger(nextPageSize) || nextPageSize < 1) return
		setPageSize(nextPageSize)
		setPage(1)
	}

	return (
		<div className="flex flex-col gap-3 border-t px-4 py-3 text-sm md:flex-row md:items-center md:justify-between">
			<div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
				<div className="text-muted-foreground">
					Showing {firstItem}-{lastItem} of {totalItems} {itemLabel}
				</div>
				<label className="text-muted-foreground flex items-center gap-2">
					<span>Rows per page</span>
					<Input
						type="number"
						min={1}
						value={pageSize}
						onChange={event => handlePageSizeChange(event.target.value)}
						className="h-8 w-20"
					/>
				</label>
			</div>
			<div className="flex flex-wrap items-center gap-1">
				<Button
					type="button"
					variant="outline"
					size="sm"
					disabled={page <= 1}
					onClick={() => setPage(Math.max(1, page - 1))}
				>
					Previous
				</Button>
				{pages.map(pageNumber => (
					<Button
						key={pageNumber}
						type="button"
						variant={pageNumber === page ? "default" : "outline"}
						size="sm"
						className="min-w-9"
						onClick={() => setPage(pageNumber)}
					>
						{pageNumber}
					</Button>
				))}
				<Button
					type="button"
					variant="outline"
					size="sm"
					disabled={page >= totalPages}
					onClick={() => setPage(Math.min(totalPages, page + 1))}
				>
					Next
				</Button>
			</div>
		</div>
	)
}
