import type { ReactNode } from "react"

import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/components/ui/tooltip"
import { cn } from "@/core/lib/utils"

export function ModuleSection({ children, className }: { children: ReactNode; className?: string }) {
	return <section className={cn("p-0", className)}>{children}</section>
}

export function ModuleSearchFilterRow({ children, className }: { children: ReactNode; className?: string }) {
	return <div className={cn("grid gap-2.5 md:grid-cols-4", className)}>{children}</div>
}

export function ModuleTableShell({ children, className }: { children: ReactNode; className?: string }) {
	return <div className={cn("mt-4 overflow-x-auto", className)}>{children}</div>
}

export function ModuleActionRow({ children, className }: { children: ReactNode; className?: string }) {
	return <div className={cn("mt-3 flex flex-wrap gap-2.5", className)}>{children}</div>
}

export function ModulePagination({
	page,
	totalPages,
	onPageChange,
	pageSize = 10,
	onPageSizeChange,
	pageSizeOptions = [10, 20, 50, 100],
	className,
}: {
	page: number
	totalPages: number
	onPageChange: (page: number) => void
	pageSize?: number
	onPageSizeChange?: (size: number) => void
	pageSizeOptions?: number[]
	className?: string
}) {
	return (
		<div className={cn("mt-4 flex flex-wrap items-center justify-between gap-3", className)}>
			<p className="text-sm font-medium text-muted-foreground">
				Page {totalPages === 0 ? 0 : page} of {totalPages}
			</p>
			<div className="flex flex-wrap items-center gap-2">
				<div className="flex items-center gap-1.5">
					<label className="text-xs font-medium text-muted-foreground">Rows</label>
					<select
						value={pageSize}
						onChange={event => onPageSizeChange?.(Number(event.target.value))}
						disabled={!onPageSizeChange}
						className="rounded-md border bg-card px-2 py-1 text-sm disabled:cursor-not-allowed disabled:opacity-60"
					>
						{pageSizeOptions.map(option => (
							<option key={option} value={option}>
								{option}
							</option>
						))}
					</select>
				</div>
				<button
					type="button"
					onClick={() => onPageChange(Math.max(1, page - 1))}
					disabled={page <= 1}
					className="rounded-md border px-3 py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
				>
					Previous
				</button>
				<button
					type="button"
					onClick={() => onPageChange(Math.min(totalPages || 1, page + 1))}
					disabled={page >= totalPages}
					className="rounded-md border px-3 py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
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
				"psms-metric-card min-h-[112px] rounded-xl border border-border/80 bg-gradient-to-br from-card to-muted/30 p-4 shadow-[0_16px_30px_-24px_rgba(20,26,78,0.5)] dark:shadow-[0_16px_30px_-24px_rgba(0,0,0,0.85)]",
				onClick && "cursor-pointer",
				active && "border-primary/55 ring-1 ring-primary/35",
				className,
			)}
		>
			<div className="flex items-start justify-between gap-3">
				<div>
					<p className="text-sm font-semibold text-muted-foreground">{label}</p>
					<p className="mt-2 text-3xl font-bold leading-none text-foreground">{value}</p>
				</div>
				{icon && (
					<div className="flex h-10 w-10 items-center justify-center rounded-full border border-primary/20 bg-primary/[0.07] text-primary">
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
