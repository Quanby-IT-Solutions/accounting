"use client"

import { useEffect, useState } from "react"
import { ArrowLeft01Icon, ArrowRight01Icon, Search01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { cn } from "@/core/lib/utils"
import { orpc } from "@/services/orpc/client"
import { StatusPill } from "@/features/system-admin/components/status-pill"

import { statusLabel } from "../lib/application-labels"

const PAGE_SIZE = 10
const dateFormat = new Intl.DateTimeFormat("en-PH", {
	month: "short",
	day: "numeric",
	year: "numeric",
	timeZone: "Asia/Manila",
})

/** The table keeps its search and page while it is collapsed. */
export function ApplicationQueue({
	reviewerId,
	selected,
	onSelect,
	onCollapse,
	collapsed,
}: {
	reviewerId: string
	selected: string | undefined
	onSelect: (userId: string) => void
	onCollapse: () => void
	collapsed: boolean
}) {
	const [text, setText] = useState("")
	const [search, setSearch] = useState("")
	const [page, setPage] = useState(1)
	const queue = useQuery({
		...orpc.applicantOnboarding.listReview.queryOptions({
			input: { page, search: search || undefined },
		}),
		queryKey: ["applicant-review-queue", reviewerId, page, search],
		placeholderData: keepPreviousData,
		refetchInterval: 10_000,
		gcTime: 0,
		retry: false,
	})
	const entries = queue.data?.items
	const total = queue.data?.total ?? 0
	const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
	const firstEntry = entries?.[0]?.userId

	// Open the first application once, then leave the choice to the reviewer, so a
	// new arrival never replaces the one being read.
	useEffect(() => {
		if (!selected && firstEntry) onSelect(firstEntry)
	}, [selected, firstEntry, onSelect])

	function find(value: string) {
		setSearch(value.trim())
		setPage(1)
	}

	return (
		<section
			id="application-queue"
			aria-label="Applications"
			hidden={collapsed}
			className="bg-card min-w-0 overflow-hidden rounded-2xl border"
		>
			<div className="space-y-3 border-b p-4">
				<div className="flex items-center justify-between gap-3">
					<h2 className="font-semibold">
						Applications{" "}
						{queue.data ? (
							<span className="text-muted-foreground text-sm font-normal tabular-nums">
								({total.toLocaleString("en-PH")})
							</span>
						) : null}
					</h2>
					<Button
						variant="ghost"
						aria-expanded
						aria-controls="application-queue"
						onClick={onCollapse}
					>
						<HugeiconsIcon icon={ArrowLeft01Icon} aria-hidden="true" />
						Hide
					</Button>
				</div>
				<form
					role="search"
					className="flex gap-2"
					onSubmit={event => {
						event.preventDefault()
						find(text)
					}}
				>
					<Input
						type="search"
						value={text}
						onChange={event => {
							setText(event.currentTarget.value)
							if (!event.currentTarget.value) find("")
						}}
						aria-label="Search applications"
						placeholder="Name, email or TIN"
						maxLength={120}
						className="h-10 min-w-0 flex-1"
					/>
					<Button type="submit" className="h-10 px-4">
						<HugeiconsIcon icon={Search01Icon} aria-hidden="true" />
						Search
					</Button>
				</form>
			</div>

			{queue.isError ? (
				<div className="space-y-3 p-4 text-sm">
					<p role="alert" className="text-destructive">
						Could not load applications.
					</p>
					<Button variant="outline" onClick={() => void queue.refetch()}>
						Retry
					</Button>
				</div>
			) : (
				<Table
					sizing="natural"
					containerClassName="rounded-none border-0 bg-transparent"
					aria-busy={queue.isPlaceholderData}
				>
					<TableHeader>
						<TableRow>
							{["Business", "Status", "Submitted"].map(header => (
								<TableHead key={header} className="text-muted-foreground px-4 text-xs">
									{header}
								</TableHead>
							))}
						</TableRow>
					</TableHeader>
					<TableBody className={cn(queue.isPlaceholderData && "opacity-60")}>
						{entries?.map(entry => {
							const open = selected === entry.userId
							return (
								<TableRow
									key={entry.userId}
									data-state={open ? "selected" : undefined}
									className={cn(
										"cursor-pointer",
										open && "bg-muted shadow-[inset_3px_0_0_var(--primary)]"
									)}
									onClick={() => onSelect(entry.userId)}
								>
									<TableCell className="whitespace-normal px-4 py-3">
										<button
											type="button"
											aria-current={open ? "true" : undefined}
											onClick={event => {
												event.stopPropagation()
												onSelect(entry.userId)
											}}
											className="focus-visible:ring-ring rounded-sm text-left font-medium outline-none [overflow-wrap:anywhere] hover:underline focus-visible:ring-2"
										>
											{entry.legalName || entry.name}
										</button>
										<p className="text-muted-foreground mt-0.5 text-xs [overflow-wrap:anywhere]">
											{entry.email}
										</p>
									</TableCell>
									<TableCell className="px-4 py-3">
										<StatusPill
											status={entry.status}
											label={
												entry.status === "changes_requested"
													? "Corrections"
													: entry.status === "submitted"
														? entry.resubmitted
															? "Resubmitted"
															: "Pending"
														: statusLabel[entry.status]
											}
										/>
									</TableCell>
									<TableCell className="text-muted-foreground whitespace-nowrap px-4 py-3 text-xs">
										{entry.submittedAt ? dateFormat.format(new Date(entry.submittedAt)) : "—"}
									</TableCell>
								</TableRow>
							)
						})}
						{!entries?.length ? (
							<TableRow>
								<TableCell
									colSpan={3}
									className="text-muted-foreground whitespace-normal px-4 py-10 text-center"
								>
									{queue.isPending
										? "Loading applications…"
										: search
											? `Nothing matches “${search}”.`
											: "No applications yet. New ones appear here on their own."}
								</TableCell>
							</TableRow>
						) : null}
					</TableBody>
				</Table>
			)}

			<nav
				aria-label="Application pages"
				className="flex items-center justify-between gap-2 border-t p-3"
			>
				<Button
					variant="outline"
					size="icon"
					aria-label="Previous page"
					disabled={page <= 1}
					onClick={() => setPage(page - 1)}
				>
					<HugeiconsIcon icon={ArrowLeft01Icon} aria-hidden="true" />
				</Button>
				<p role="status" className="text-muted-foreground text-sm tabular-nums">
					Page {page} of {Math.max(page, pages)}
				</p>
				<Button
					variant="outline"
					size="icon"
					aria-label="Next page"
					disabled={page >= pages}
					onClick={() => setPage(page + 1)}
				>
					<HugeiconsIcon icon={ArrowRight01Icon} aria-hidden="true" />
				</Button>
			</nav>
		</section>
	)
}
