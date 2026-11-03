import type { ReactNode } from "react"

import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/components/ui/tooltip"
import { cn } from "@/core/lib/utils"

import styles from "./module-primitives.module.css"

export function ModuleSection({
	children,
	className,
	variant = "panel",
}: {
	children: ReactNode
	className?: string
	variant?: "panel" | "plain"
}) {
	return (
		<section
			data-page-enter-item=""
			data-page-enter-role="surface"
			className={cn(
				"min-w-0",
				variant === "panel" &&
					"psms-content-panel border-border bg-card text-card-foreground rounded-2xl border p-4 shadow-xs sm:p-5",
				className
			)}
		>
			{children}
		</section>
	)
}

export function ModuleSearchFilterRow({
	children,
	className,
}: {
	children: ReactNode
	className?: string
}) {
	return <div className={cn("grid gap-4 md:grid-cols-4", className)}>{children}</div>
}

export function ModuleTableShell({
	children,
	className,
}: {
	children: ReactNode
	className?: string
}) {
	return (
		<RecordTableViewport className={cn("mt-5 rounded-lg border", className)}>
			{children}
		</RecordTableViewport>
	)
}

export function ModuleActionRow({
	children,
	className,
}: {
	children: ReactNode
	className?: string
}) {
	return <div className={cn("mt-3 flex flex-wrap gap-2.5", className)}>{children}</div>
}

export function ModulePagination({
	page,
	totalPages,
	onPageChange,
	pageSize = 10,
	onPageSizeChange,
	pageSizeOptions = [10, 20, 50, 100],
	totalItems,
	className,
}: {
	page: number
	totalPages: number
	onPageChange: (page: number) => void
	pageSize?: number
	onPageSizeChange?: (size: number) => void
	pageSizeOptions?: number[]
	totalItems?: number
	className?: string
}) {
	const resolvedTotalItems = totalItems ?? totalPages * pageSize
	const firstItem = resolvedTotalItems === 0 ? 0 : (page - 1) * pageSize + 1
	const lastItem = Math.min(page * pageSize, resolvedTotalItems)

	return (
		<div
			aria-label="Table pagination"
			className={cn(
				"mt-4 flex flex-col gap-3 border-t pt-3 text-xs sm:flex-row sm:items-center sm:justify-between",
				className
			)}
		>
			<div className="text-muted-foreground flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
				<span>
					{firstItem}–{lastItem} of {resolvedTotalItems} records
				</span>
			</div>
			<div className="flex flex-wrap items-center gap-2.5">
				<label className="text-muted-foreground flex items-center gap-2 text-xs font-medium">
					<span>Rows</span>
					<select
						value={pageSize}
						onChange={event => onPageSizeChange?.(Number(event.target.value))}
						disabled={!onPageSizeChange}
						aria-label="Rows per page"
						className="bg-background border-input focus-visible:ring-ring/50 h-9 rounded-md border px-2.5 text-sm shadow-xs transition outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60"
					>
						{pageSizeOptions.map(option => (
							<option key={option} value={option}>
								{option}
							</option>
						))}
					</select>
				</label>
				<button
					type="button"
					onClick={() => onPageChange(Math.max(1, page - 1))}
					disabled={page <= 1}
					className="border-input bg-background hover:bg-muted h-9 rounded-md border px-3 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50"
				>
					Previous
				</button>
				<button
					type="button"
					onClick={() => onPageChange(Math.min(totalPages || 1, page + 1))}
					disabled={page >= totalPages}
					className="border-input bg-background hover:bg-muted h-9 rounded-md border px-3 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50"
				>
					Next
				</button>
			</div>
		</div>
	)
}

export function ModuleMetricCard({
	label,
	value,
	icon,
	onClick,
	tooltipText,
	active,
	className,
}: {
	label: string
	value: ReactNode
	icon?: ReactNode
	onClick?: () => void
	tooltipText?: string
	active?: boolean
	className?: string
}) {
	const card = (
		<div
			data-page-enter-item=""
			data-page-enter-role="metric"
			role={onClick ? "button" : undefined}
			tabIndex={onClick ? 0 : undefined}
			aria-pressed={onClick ? Boolean(active) : undefined}
			onClick={onClick}
			onKeyDown={
				onClick
					? event => {
							if (event.key === "Enter" || event.key === " ") {
								event.preventDefault()
								onClick()
							}
						}
					: undefined
			}
			className={cn(
				"psms-metric-card psms-summary-card border-border bg-card text-card-foreground to-muted/20 flex h-full min-h-32 min-w-0 flex-col justify-between gap-4 rounded-2xl border bg-linear-to-br from-transparent p-5 shadow-xs",
				styles.metric,
				onClick &&
					"hover:border-primary/40 hover:bg-accent/30 focus-visible:ring-ring cursor-pointer transition-colors outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
				active && "border-primary/60 bg-accent/40 ring-primary/10 ring-1",
				className
			)}
		>
			<div className="flex items-start justify-between gap-3">
				<p className="text-muted-foreground min-w-0 text-xs leading-relaxed font-medium [overflow-wrap:anywhere]">
					{label}
				</p>
				{icon && (
					<div className="bg-primary/5 text-primary border-primary/10 flex size-8 shrink-0 items-center justify-center rounded-lg border [&_svg]:size-4">
						{icon}
					</div>
				)}
			</div>
			<p className="text-foreground min-w-0 text-2xl leading-tight font-semibold tracking-tight [overflow-wrap:anywhere] tabular-nums">
				{value}
			</p>
		</div>
	)

	if (onClick) {
		return (
			<Tooltip>
				<TooltipTrigger render={<div className={styles.metricTrigger} />}>{card}</TooltipTrigger>
				<TooltipContent>{tooltipText ?? `Click to filter ${label}`}</TooltipContent>
			</Tooltip>
		)
	}

	return card
}
