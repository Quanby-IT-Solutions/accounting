import { cn } from "@/core/lib/utils"

import { formatLabel } from "../lib/format"

const tones = {
	good: "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300",
	waiting: "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:text-amber-200",
	bad: "border-destructive/25 bg-destructive/10 text-destructive",
	neutral: "border-border bg-muted text-muted-foreground",
} as const

const toneByStatus: Record<string, keyof typeof tones> = {
	active: "good",
	posted: "good",
	paid: "good",
	approved: "good",
	partially_paid: "good",
	submitted: "waiting",
	changes_requested: "neutral",
	applicant: "waiting",
	voided: "bad",
	cancelled: "bad",
	suspended: "bad",
	locked: "bad",
	deleted: "bad",
}

/** The word always carries the meaning; the colour only helps to scan. */
export function StatusPill({ status, label }: { status: string; label?: string }) {
	return (
		<span
			className={cn(
				"inline-flex w-fit items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
				tones[toneByStatus[status] ?? "neutral"]
			)}
		>
			<span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
			{label ?? formatLabel(["paid", "partially_paid"].includes(status) ? "posted" : status)}
		</span>
	)
}
