import type { ReactNode } from "react"

import { cn } from "@/core/lib/utils"

export function DirectorySummaryCard({
	label,
	value,
	valueClassName,
}: {
	label: string
	value: ReactNode
	valueClassName?: string
}) {
	return (
		<div className="bg-background min-w-0 rounded-lg border px-4 py-3 shadow-xs">
			<p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
			<div
				className={cn(
					"mt-0.5 text-2xl font-bold break-words text-slate-700 tabular-nums dark:text-slate-300",
					valueClassName
				)}
			>
				{value}
			</div>
		</div>
	)
}
