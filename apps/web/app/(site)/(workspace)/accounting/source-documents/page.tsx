import Link from "next/link"
import { Invoice01Icon, ShoppingCart01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/core/components/ui/card"

const sources = [
	{
		title: "Sales Invoice",
		description:
			"Create a draft sales invoice, then post it to the Sales Book Journal and General Journal.",
		href: "/accounting/sales-invoice",
		icon: Invoice01Icon,
		workflow: "Draft → Post → Sales Book + General Journal",
	},
	{
		title: "Purchase Invoice",
		description: "Create, approve, and post supplier invoices through Accounts Payable → Invoices.",
		href: "/accounting/accounts-payable?tab=invoices",
		icon: ShoppingCart01Icon,
		workflow: "Create → Approve/Post → Purchases Book + General Journal",
	},
] as const

export default function SourceDocumentsPage() {
	return (
		<PsmsModulePage
			title="Source Documents"
			description="Sales Invoice and Purchase Invoice are the only accounting source-document modules."
			headerChildren={<Badge>2 canonical sources</Badge>}
		>
			<div className="grid gap-5 lg:grid-cols-2">
				{sources.map(source => (
					<Card key={source.title} className="overflow-hidden">
						<CardHeader className="border-b">
							<div className="flex items-start gap-3">
								<span className="bg-primary/10 text-primary rounded-lg p-3">
									<HugeiconsIcon icon={source.icon} className="size-6" />
								</span>
								<div>
									<CardTitle>{source.title}</CardTitle>
									<CardDescription className="mt-1">{source.description}</CardDescription>
								</div>
							</div>
						</CardHeader>
						<CardContent className="space-y-4 pt-5">
							<div className="bg-muted/50 rounded-lg border p-4 text-sm">
								<div className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
									Posting flow
								</div>
								<div className="mt-1 font-medium">{source.workflow}</div>
							</div>
							<Button className="w-full" render={<Link href={source.href as never} />}>
								Open {source.title}
							</Button>
						</CardContent>
					</Card>
				))}
			</div>
		</PsmsModulePage>
	)
}
