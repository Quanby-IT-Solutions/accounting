import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/components/ui/tooltip"

import type { SalesInvoice } from "../api/use-sales-invoice-official-receipt"

export function InvoiceItemDescription({
	lineItems = [],
}: {
	lineItems?: readonly Pick<SalesInvoice["lineItems"][number], "description">[]
}) {
	const descriptions = lineItems.map(item => item.description.trim()).filter(Boolean)
	if (!descriptions.length)
		return (
			<span className="text-muted-foreground">
				<span aria-hidden="true">—</span>
				<span className="sr-only">No item description</span>
			</span>
		)

	return (
		<Tooltip>
			<TooltipTrigger
				delay={150}
				render={
					<span
						tabIndex={0}
						className="focus-visible:outline-ring block w-fit max-w-[min(100%,11rem)] cursor-help truncate rounded-sm outline-offset-2 focus-visible:outline-2"
					/>
				}
			>
				{descriptions.join(" · ")}
			</TooltipTrigger>
			<TooltipContent
				align="start"
				className="max-w-[min(24rem,calc(100vw-2rem))] wrap-anywhere whitespace-pre-line"
			>
				{descriptions.join("\n")}
			</TooltipContent>
		</Tooltip>
	)
}
