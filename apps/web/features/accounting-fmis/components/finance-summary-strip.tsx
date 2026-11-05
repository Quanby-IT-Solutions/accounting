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
	variant = "cards",
}: FinanceSummaryStripProps) {
	const columns =
		items.length <= 1
			? "grid-cols-1"
			: items.length === 2
				? "grid-cols-1 min-[480px]:grid-cols-2"
				: items.length === 3
					? "grid-cols-1 min-[480px]:grid-cols-2 xl:grid-cols-3"
					: "grid-cols-1 min-[480px]:grid-cols-2 xl:grid-cols-4"

	if (variant === "cards")
		return (
			<section
				aria-label="Document summary"
				className={cn("psms-summary-grid grid gap-4", columns, className)}
			>
				{items.map(item => (
					<DirectorySummaryCard
						key={item.label}
						label={item.label}
						value={item.value}
						valueClassName="text-xl 2xl:text-2xl"
					/>
				))}
			</section>
		)
	return (
		<dl className={cn("grid gap-x-8 gap-y-4 border-b pb-5", columns, className)}>
			{items.map(item => (
				<div key={item.label} className="min-w-0">
					<dt className="text-muted-foreground text-xs font-medium">{item.label}</dt>
					<dd className="mt-1 text-xl font-semibold tracking-tight tabular-nums">{item.value}</dd>
				</div>
			))}
		</dl>
	)
}
