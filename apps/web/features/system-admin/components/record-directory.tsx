"use client"

import { useDeferredValue, useEffect, useState, type ReactNode } from "react"
import { ArrowLeft01Icon, ArrowRight01Icon, Search01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@/core/components/ui/sheet"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { cn } from "@/core/lib/utils"

const PAGE_SIZE = 25

export interface RecordColumn<T> {
	header: string
	cell: (item: T) => ReactNode
	align?: "right"
	/** Dropped on narrow screens; the detail panel always shows it. */
	wideOnly?: boolean
	/** Kept on one line. */
	short?: boolean
}

export interface DirectoryResult<T> {
	data?: { items: T[]; total: number }
	isPending: boolean
	isError: boolean
	isFetching: boolean
	refetch: () => unknown
}

/** Search text and page number, with the page reset whenever the search changes. */
export function useDirectoryInput() {
	const [text, setText] = useState("")
	const [search, setSearch] = useState("")
	const [page, setPage] = useState(1)
	useEffect(() => {
		const timer = setTimeout(() => {
			setSearch(current => {
				const next = text.trim()
				if (next !== current) setPage(1)
				return next
			})
		}, 300)
		return () => clearTimeout(timer)
	}, [text])
	return { text, setText, page, setPage, query: { search: search || undefined, page } }
}

export function RecordDirectory<T extends { id: string | number }>({
	title,
	description,
	searchLabel,
	input,
	result,
	columns,
	filters,
	emptyText,
	detailTitle,
	detailDescription,
	detail,
}: {
	title: string
	description: string
	searchLabel: string
	input: ReturnType<typeof useDirectoryInput>
	result: DirectoryResult<T>
	/** The first column names the record and opens its details. */
	columns: RecordColumn<T>[]
	filters?: ReactNode
	emptyText: string
	detailTitle: (item: T) => string
	detailDescription: (item: T) => string
	detail: (item: T) => ReactNode
}) {
	const [selected, setSelected] = useState<T>()
	const [open, setOpen] = useState(false)
	const items = useDeferredValue(result.data?.items)
	const total = result.data?.total ?? 0
	const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
	const first = total === 0 ? 0 : (input.page - 1) * PAGE_SIZE + 1

	const emptyMessage = result.isPending
		? "Loading…"
		: input.query.search
			? `Nothing matches “${input.query.search}”.`
			: emptyText

	function show(item: T) {
		setSelected(item)
		setOpen(true)
	}

	return (
		<PsmsModulePage title={title} description={description}>
			<div className="space-y-4">
				<div className="flex flex-wrap items-center gap-3">
					<div className="relative w-full max-w-sm">
						<HugeiconsIcon
							icon={Search01Icon}
							aria-hidden="true"
							className="text-muted-foreground pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2"
						/>
						<Input
							type="search"
							value={input.text}
							onChange={event => input.setText(event.currentTarget.value)}
							placeholder={searchLabel}
							aria-label={searchLabel}
							maxLength={120}
							className="h-10 pl-9"
						/>
					</div>
					{filters}
					<p role="status" className="text-muted-foreground ml-auto text-sm tabular-nums">
						{result.isPending ? "Loading…" : `${total.toLocaleString("en-PH")} total`}
					</p>
				</div>

				{result.isError ? (
					<div role="alert" className="space-y-3 rounded-xl border p-6 text-sm">
						<p>We couldn’t load these records.</p>
						<Button variant="outline" onClick={() => void result.refetch()}>
							Try again
						</Button>
					</div>
				) : (
					<>
						<ul
							aria-busy={result.isFetching}
							className={cn(
								"divide-border divide-y overflow-hidden rounded-2xl border md:hidden",
								result.isFetching && "opacity-70"
							)}
						>
							{items?.map(item => {
								const [name, ...rest] = columns.filter(column => !column.wideOnly)
								return (
									<li key={item.id}>
										<button
											type="button"
											onClick={() => show(item)}
											className="focus-visible:ring-ring active:bg-muted w-full space-y-2 p-4 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset"
										>
											<span className="block font-medium [overflow-wrap:anywhere]">
												{name?.cell(item)}
											</span>
											<span className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-2">
												{rest.map(column => (
													<span
														key={column.header}
														className={cn(
															column.align === "right" &&
																"text-foreground ml-auto font-medium tabular-nums"
														)}
													>
														<span className="sr-only">{column.header}: </span>
														{column.cell(item)}
													</span>
												))}
											</span>
										</button>
									</li>
								)
							})}
							{!items || items.length === 0 ? (
								<li className="text-muted-foreground px-4 py-12 text-center text-sm">
									{emptyMessage}
								</li>
							) : null}
						</ul>
						<div className="hidden md:block">
							<Table sizing="natural" aria-busy={result.isFetching}>
								<TableHeader>
									<TableRow>
										{columns.map(column => (
											<TableHead
												key={column.header}
												className={cn(
													"text-muted-foreground px-4 text-xs",
													column.align === "right" && "text-right",
													column.wideOnly && "hidden lg:table-cell"
												)}
											>
												{column.header}
											</TableHead>
										))}
									</TableRow>
								</TableHeader>
								<TableBody className={cn(result.isFetching && "opacity-70")}>
									{items?.map(item => (
										<TableRow key={item.id} className="cursor-pointer" onClick={() => show(item)}>
											{columns.map((column, index) => (
												<TableCell
													key={column.header}
													className={cn(
														"px-4 py-3",
														column.short && "whitespace-nowrap",
														column.align === "right" && "text-right tabular-nums",
														column.wideOnly && "hidden lg:table-cell"
													)}
												>
													{index === 0 ? (
														<button
															type="button"
															className="focus-visible:ring-ring rounded-sm text-left font-medium outline-none hover:underline focus-visible:ring-2"
															onClick={event => {
																event.stopPropagation()
																show(item)
															}}
														>
															{column.cell(item)}
														</button>
													) : (
														column.cell(item)
													)}
												</TableCell>
											))}
										</TableRow>
									))}
									{!items || items.length === 0 ? (
										<TableRow>
											<TableCell
												colSpan={columns.length}
												className="text-muted-foreground px-4 py-12 text-center"
											>
												{emptyMessage}
											</TableCell>
										</TableRow>
									) : null}
								</TableBody>
							</Table>
						</div>
					</>
				)}

				{total > PAGE_SIZE ? (
					<nav aria-label={`${title} pages`} className="flex items-center justify-between gap-3">
						<p className="text-muted-foreground text-sm tabular-nums">
							{first}–{Math.min(input.page * PAGE_SIZE, total)} of {total.toLocaleString("en-PH")}
						</p>
						<div className="flex gap-2">
							<Button
								variant="outline"
								disabled={input.page <= 1}
								onClick={() => input.setPage(input.page - 1)}
							>
								<HugeiconsIcon icon={ArrowLeft01Icon} aria-hidden="true" />
								Previous
							</Button>
							<Button
								variant="outline"
								disabled={input.page >= pages}
								onClick={() => input.setPage(input.page + 1)}
							>
								Next
								<HugeiconsIcon icon={ArrowRight01Icon} aria-hidden="true" />
							</Button>
						</div>
					</nav>
				) : null}
			</div>

			<Sheet open={open} onOpenChange={setOpen}>
				<SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
					{selected ? (
						<>
							<SheetHeader className="border-b p-5 pr-14">
								<SheetTitle className="text-lg font-semibold [overflow-wrap:anywhere]">
									{detailTitle(selected)}
								</SheetTitle>
								<SheetDescription>{detailDescription(selected)}</SheetDescription>
							</SheetHeader>
							<div className="space-y-6 px-5 pb-8">{detail(selected)}</div>
						</>
					) : null}
				</SheetContent>
			</Sheet>
		</PsmsModulePage>
	)
}

export function Facts({ items }: { items: [label: string, value: ReactNode][] }) {
	return (
		<dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
			{items.map(([label, value]) => (
				<div key={label} className="min-w-0 text-sm">
					<dt className="text-muted-foreground text-xs">{label}</dt>
					<dd className="mt-1 font-medium [overflow-wrap:anywhere]">{value || "—"}</dd>
				</div>
			))}
		</dl>
	)
}
