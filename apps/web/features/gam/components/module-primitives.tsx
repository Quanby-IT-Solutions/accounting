import type { ReactNode } from "react"

import { cn } from "@/core/lib/utils"

export function ModuleSection({ children, className }: { children: ReactNode; className?: string }) {
	return (
		<section
			className={cn(
				"rounded-2xl border border-border/75 bg-white/95 p-4 shadow-[0_14px_34px_-26px_rgba(20,26,78,0.3)] md:p-5",
				className,
			)}
		>
			{children}
		</section>
	)
}

export function ModuleSearchFilterRow({ children, className }: { children: ReactNode; className?: string }) {
	return <div className={cn("grid gap-2.5 md:grid-cols-4", className)}>{children}</div>
}

export function ModuleTableShell({ children, className }: { children: ReactNode; className?: string }) {
	return <div className={cn("mt-4 overflow-x-auto rounded-xl border border-border/70 bg-white", className)}>{children}</div>
}

export function ModuleActionRow({ children, className }: { children: ReactNode; className?: string }) {
	return <div className={cn("mt-3 flex flex-wrap gap-2.5", className)}>{children}</div>
}

export function ModulePagination({
	page,
	totalPages,
	onPageChange,
	className,
}: {
	page: number
	totalPages: number
	onPageChange: (page: number) => void
	className?: string
}) {
	return (
		<div className={cn("mt-4 flex items-center justify-between gap-3", className)}>
			<p className="text-sm font-medium text-muted-foreground">
				Page {totalPages === 0 ? 0 : page} of {totalPages}
			</p>
			<div className="flex items-center gap-2">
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
	className,
}: {
	label: string
	value: ReactNode
	icon?: ReactNode
	className?: string
}) {
	return (
		<div
			className={cn(
				"psms-metric-card min-h-[112px] rounded-xl border border-border/80 bg-gradient-to-br from-white to-muted/30 p-4 shadow-[0_16px_30px_-24px_rgba(20,26,78,0.5)]",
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
}
