"use client"

import { useEffect, useState } from "react"
import type { Route } from "next"
import Link from "next/link"
import {
	BookmarkCheck01Icon,
	Calendar03Icon,
	CheckmarkCircle02Icon,
	File01Icon,
	Search01Icon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import type { AppCapability } from "@repo/contracts"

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
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"

// Finance module cards (QBY-FIN-LEG-001). The legacy `/accounting/finance` route
// now resolves to this deliberate landing page instead of a blank screen or an
// ambiguous redirect. Setup gating and role checks are inherited from the
// workspace layout (server-side redirect to setup) — this page never bypasses them.
type FinanceModuleCard = {
	slug: string
	title: string
	description: string
	capability: AppCapability
	icon: typeof File01Icon
}

const FINANCE_MODULES: FinanceModuleCard[] = [
	{
		slug: "accounts-payable",
		title: "Purchase Invoice",
		description: "Record supplier invoices with their cash disbursements.",
		capability: "module.accounting.accounts-payable",
		icon: File01Icon,
	},
	{
		slug: "purchase-orders",
		title: "Purchase Orders",
		description: "Record unpaid purchases and settle them later through Payments.",
		capability: "module.accounting.accounts-payable",
		icon: File01Icon,
	},
	{
		slug: "accounts-receivable",
		title: "Accounts Receivable",
		description: "Manage member/customer invoices, credit limits, and collections.",
		capability: "module.accounting.accounts-receivable",
		icon: TimeQuarterPassIcon,
	},
	{
		slug: "billing-collections",
		title: "Billing & Collections",
		description: "Issue billings and record collection runs against open balances.",
		capability: "module.accounting.billing-and-collections",
		icon: Calendar03Icon,
	},
	{
		slug: "treasury",
		title: "Treasury",
		description: "Bank accounts, cash positions, transfers, and GL-posted movements.",
		capability: "module.accounting.treasury",
		icon: CheckmarkCircle02Icon,
	},
	{
		slug: "reconciliation",
		title: "Reconciliation",
		description: "Match bank statements to book entries and resolve variances.",
		capability: "module.accounting.reconciliation",
		icon: Search01Icon,
	},
	{
		slug: "tax-management",
		title: "Tax Management",
		description: "Schedule, compute, file, and settle tax obligations.",
		capability: "module.accounting.tax-management",
		icon: BookmarkCheck01Icon,
	},
]

export default function FinanceLandingPage() {
	const { data: session, isPending } = authClient.useSession()
	const [hasMounted, setHasMounted] = useState(false)
	const currentRole = extractAppRoleOrDefault(session?.user)

	useEffect(() => {
		setHasMounted(true)
	}, [])

	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby Computerized Accounting System", href: "/accounting" },
		{ label: "Finance" },
	]

	const description =
		"Finance overview — open Purchase Invoice, Purchase Orders, Accounts Receivable, Billing, Treasury, Reconciliation, or Tax Management."

	if (isPending || !hasMounted) {
		return (
			<PsmsModulePage title="Finance" description={description} breadcrumbs={breadcrumbs}>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	const visibleModules = FINANCE_MODULES.filter(module =>
		canAccessAnyCapability(currentRole, [module.capability, "module.accounting.finance"])
	)

	if (visibleModules.length === 0) {
		return (
			<PsmsModulePage title="Finance" description={description} breadcrumbs={breadcrumbs}>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					Your role does not have access to any finance modules.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Finance"
			description={description}
			breadcrumbs={breadcrumbs}
			headerChildren={<Badge variant="default">{visibleModules.length} Finance Modules</Badge>}
		>
			<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
				{visibleModules.map(module => (
					<Card key={module.slug} className="border-border/70">
						<CardHeader className="space-y-3">
							<div className="flex items-center gap-2">
								<span className="bg-primary/10 text-primary inline-flex size-9 items-center justify-center rounded-md">
									<HugeiconsIcon icon={module.icon} className="size-5" />
								</span>
								<CardTitle>{module.title}</CardTitle>
							</div>
							<CardDescription>{module.description}</CardDescription>
						</CardHeader>
						<CardContent>
							<Button
								nativeButton={false}
								render={<Link href={`/accounting/${module.slug}` as Route} />}
							>
								Open {module.title}
							</Button>
						</CardContent>
					</Card>
				))}
			</div>
		</PsmsModulePage>
	)
}
