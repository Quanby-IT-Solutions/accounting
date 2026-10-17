import type { ReactNode } from "react"

import { cn } from "@/core/lib/utils"

type FinanceSummaryStripProps = {
	items: ReadonlyArray<{ label: string; value: ReactNode }>
	className?: string
}

export function FinanceSummaryStrip({ items, className }: FinanceSummaryStripProps) {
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
