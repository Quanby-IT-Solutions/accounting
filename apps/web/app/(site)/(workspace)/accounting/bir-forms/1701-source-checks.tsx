import type { Bir1701SourceReview } from "./1701-prefill"

const statusLabels = {
	available: "Available",
	missing: "No records found",
	review_required: "Review required",
	unsupported: "Supporting records needed",
} as const

/** Keep the evidence audit with the saved return, including sources that need review. */
export function Bir1701SourceChecks({ review }: { review: Bir1701SourceReview }) {
	if (!review.sourceChecks?.length) return null
	return (
		<details className="bg-background/50 rounded-md border p-3">
			<summary className="cursor-pointer font-medium">Autofill sources checked</summary>
			<dl className="mt-3 space-y-3">
				{review.sourceChecks.map(check => (
					<div key={check.source} className="border-t pt-3 first:border-0 first:pt-0">
						<dt className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
							<span className="font-medium">{check.label}</span>
							<span className="text-muted-foreground text-xs">
								{statusLabels[check.status]}
								{check.recordCount !== undefined
									? ` · ${check.recordCount} ${check.recordCount === 1 ? "record" : "records"}`
									: ""}
							</span>
						</dt>
						<dd className="text-muted-foreground mt-1 text-xs leading-relaxed">{check.reason}</dd>
					</div>
				))}
			</dl>
		</details>
	)
}
