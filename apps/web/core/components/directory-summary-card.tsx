import type { ReactNode } from "react"

import { cn } from "@/core/lib/utils"

export function DirectorySummaryCard({
	label,
	value,
	valueClassName,
	description,
	icon,
}: {
	label: string
	value: ReactNode
	valueClassName?: string
	description?: ReactNode
	icon?: ReactNode
}) {
	return (
		<dl
			data-page-enter-item=""
			data-page-enter-role="metric"
			className="psms-summary-card border-border bg-card text-card-foreground to-muted/20 flex min-w-0 flex-col justify-between gap-2 rounded-2xl border bg-linear-to-br from-transparent p-3 shadow-xs sm:min-h-32 sm:gap-4 sm:p-5"
		>
			<dt className="text-muted-foreground flex min-w-0 items-start justify-between gap-3 text-xs leading-relaxed font-medium">
				<span>{label}</span>
				{icon ? (
					<span className="bg-primary/5 text-primary border-primary/10 flex size-8 shrink-0 items-center justify-center rounded-lg border [&_svg]:size-4">
						{icon}
					</span>
				) : null}
			</dt>
			<dd
				className={cn(
					"text-foreground text-xl leading-tight font-semibold tracking-tight [overflow-wrap:anywhere] tabular-nums sm:text-2xl",
					valueClassName
				)}
			>
				{value}
				{description ? (
					<span className="text-muted-foreground mt-2 block text-xs leading-relaxed font-normal tracking-normal">
						{description}
					</span>
				) : null}
			</dd>
		</dl>
	)
}
