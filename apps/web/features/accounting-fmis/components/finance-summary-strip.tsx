import type { ReactNode } from "react"

import { DirectorySummaryCard } from "@/core/components/directory-summary-card"
import { cn } from "@/core/lib/utils"

type FinanceSummaryStripProps = {
	items: ReadonlyArray<{ label: string; value: ReactNode }>
	className?: string
	variant?: "strip" | "cards"
}

export function FinanceSummaryStrip({
	items,
	className,
	variant = "strip",
}: FinanceSummaryStripProps) {
	if (variant === "cards")
		return (
			<section
				aria-label="Document summary"
				className={cn("grid grid-cols-2 gap-3 sm:grid-cols-4", className)}
			>
				{items.map(item => (
					<DirectorySummaryCard
						key={item.label}
						label={item.label}
						value={item.value}
						valueClassName="text-lg sm:text-xl"
					/>
				))}
			</section>
		)
	return (
		<dl className={cn("grid grid-cols-2 gap-x-8 gap-y-4 border-b pb-5 sm:grid-cols-4", className)}>
			{items.map(item => (
				<div key={item.label} className="min-w-0">
					<dt className="text-muted-foreground text-xs font-medium">{item.label}</dt>
					<dd className="mt-1 text-xl font-semibold tracking-tight tabular-nums">{item.value}</dd>
				</div>
			))}
		</dl>
	)
}
