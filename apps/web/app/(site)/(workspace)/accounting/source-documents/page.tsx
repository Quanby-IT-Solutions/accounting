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
		description: "Record a supplier invoice with its cash disbursement as a paid purchase.",
		href: "/accounting/accounts-payable?tab=invoices",
	},
	{
		title: "Purchase Order",
		description: "Record an unpaid supplier purchase and settle it later from Payments.",
		href: "/accounting/purchase-orders",
	},
] as const

export default function SourceDocumentsPage() {
	return (
		<PsmsModulePage
			title="Source Documents"
			description="Choose a customer invoice, paid supplier purchase, or unpaid purchase order."
		>
			<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
				{sources.map(source => (
					<Link
						key={source.title}
						href={source.href as never}
						aria-label={`Open ${source.title}`}
						className="bg-card hover:border-primary/40 focus-visible:ring-ring shadow-xs group flex min-w-0 items-start justify-between gap-6 rounded-2xl border p-6 outline-none transition-colors focus-visible:ring-2"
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
