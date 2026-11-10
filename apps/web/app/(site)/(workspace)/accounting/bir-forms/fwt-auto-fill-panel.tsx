import type { ReactNode } from "react"

import { Button } from "@/core/components/ui/button"

export function FwtAutoFillPanel({
	loading,
	issues,
	onRefresh,
	onReview,
	children,
	books,
}: {
	loading: boolean
	issues: string[]
	onRefresh: () => void
	onReview: () => void
	children: ReactNode
	books?: ReactNode
}) {
	return (
		<section
			className="bg-muted/30 mb-4 space-y-3 rounded-lg border p-4"
			aria-label="Automatic form fill"
		>
			<div className="flex flex-wrap items-end gap-3">{children}</div>
			<p role="status" className="text-sm">
				{loading
					? "Filling form fields and PDF preview from your company profile and Books…"
					: issues.length
						? "Automatic fill needs attention. Available fields are shown below; resolve the listed sources before saving or downloading."
						: "Available source data has been filled into the form and PDF preview. Review sources before saving or downloading."}
			</p>
			{issues.length > 0 && (
				<ul role="alert" className="text-destructive list-disc pl-5 text-sm">
					{issues.map((issue, i) => (
						<li key={`${i}:${issue}`}>{issue}</li>
					))}
				</ul>
			)}
			<div className="flex flex-wrap gap-2">
				<Button type="button" variant="outline" disabled={loading} onClick={onRefresh}>
					Refresh from Books
				</Button>
				<Button type="button" disabled={loading} onClick={onReview}>
					Review sources
				</Button>
			</div>
			{books}
		</section>
	)
}
