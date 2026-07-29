import type { ReactNode } from "react"

import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/components/ui/tooltip"
import { cn } from "@/core/lib/utils"

export function ModuleSection({
	children,
	className,
}: {
	children: ReactNode
	className?: string
}) {
	return <section className={cn("min-w-0 p-0", className)}>{children}</section>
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
		<div className={cn("mt-5 max-w-full min-w-0 overflow-x-auto rounded-lg border", className)}>
			{children}
		</div>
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
				"mt-5 flex flex-col gap-3 border-t pt-4 text-sm md:flex-row md:items-center md:justify-between",
				className
			)}
		>
			<div className="text-muted-foreground flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
				<span>
					Showing {firstItem}-{lastItem} of {resolvedTotalItems} records
				</span>
				<span className="font-medium">
					Page {totalPages === 0 ? 0 : page} of {totalPages}
				</span>
			</div>
			<div className="flex flex-wrap items-center gap-2.5">
				<label className="text-muted-foreground flex items-center gap-2 text-xs font-medium">
					<span>Rows per page</span>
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
				"psms-metric-card border-border/80 from-card to-muted/30 min-h-[112px] rounded-xl border bg-gradient-to-br p-4 shadow-[0_16px_30px_-24px_rgba(20,26,78,0.5)] dark:shadow-[0_16px_30px_-24px_rgba(0,0,0,0.85)]",
				onClick && "cursor-pointer",
				active && "border-primary/55 ring-primary/35 ring-1",
				className
			)}
		>
			<div className="flex items-start justify-between gap-3">
				<div>
					<p className="text-muted-foreground text-sm font-semibold">{label}</p>
					<p className="text-foreground mt-2 text-3xl leading-none font-bold">{value}</p>
				</div>
				{icon && (
					<div className="border-primary/20 bg-primary/[0.07] text-primary flex h-10 w-10 items-center justify-center rounded-full border">
						{icon}
					</div>
				)}
			</div>
		</div>
	)

	if (onClick) {
		return (
			<Tooltip>
				<TooltipTrigger render={<div />}>{card}</TooltipTrigger>
				<TooltipContent>{tooltipText ?? `Click to filter ${label}`}</TooltipContent>
			</Tooltip>
		)
	}

	return card
}
