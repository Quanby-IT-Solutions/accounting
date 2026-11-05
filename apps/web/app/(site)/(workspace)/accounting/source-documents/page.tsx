import Link from "next/link"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"

const sources = [
	{
		title: "Sales Invoice",
		description: "Create customer invoices and track sales and collections.",
		href: "/accounting/sales-invoice",
	},
	{
		title: "Purchase Invoice",
		description: "Record supplier invoices and manage amounts due for payment.",
		href: "/accounting/accounts-payable?tab=invoices",
	},
] as const

export default function SourceDocumentsPage() {
	return (
		<PsmsModulePage
			title="Source Documents"
			description="Start with a customer or supplier invoice."
		>
			<div className="grid gap-4 sm:grid-cols-2">
				{sources.map(source => (
					<Link
						key={source.title}
						href={source.href as never}
						aria-label={`Open ${source.title}`}
						className="group bg-card hover:border-primary/40 focus-visible:ring-ring flex min-w-0 items-start justify-between gap-6 rounded-2xl border p-6 shadow-xs transition-colors outline-none focus-visible:ring-2"
					>
						<div>
							<h2 className="group-hover:text-primary text-base font-semibold">{source.title}</h2>
							<p className="text-muted-foreground mt-1 text-sm leading-relaxed">
								{source.description}
							</p>
						</div>
						<HugeiconsIcon
							icon={ArrowRight01Icon}
							className="text-muted-foreground mt-1 size-4 shrink-0"
						/>
					</Link>
				))}
			</div>
		</PsmsModulePage>
	)
}
