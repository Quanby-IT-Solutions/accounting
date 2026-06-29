"use client"

import type { Route } from "next"
import Link from "next/link"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/core/components/ui/card"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { useFinanceModuleRecordsQuery } from "@/features/finance-core/api/use-finance-module"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"

const PLANNING_STEPS = [
	{
		title: "Department Proposal Submission",
		description:
			"Departments submit budget proposals aligned to the strategic plan, PPMPs, APPs, and office targets.",
		actionLabel: "Open Budget Proposals",
		actionHref: "/finance/budget-proposals" as Route,
	},
	{
		title: "Local Development Council Review",
		description:
			"The Local Development Council reviews requests, consolidates budget inputs, and refines priorities before endorsement.",
		actionLabel: "Review Budget Allocations",
		actionHref: "/finance/budget-allocations" as Route,
	},
	{
		title: "Council Approval",
		description:
			"The Sangguniang Panlungsod or Sangguniang Bayan approves the annual budget for execution and release planning.",
		actionLabel: "Open Fund Release & Disbursement",
		actionHref: "/finance/fund-release-disbursement" as Route,
	},
] as const

export default function Page() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const canOpenWorkspace = currentRole === "super_administrator"

	const { data: proposals } = useFinanceModuleRecordsQuery(
		"budgetProposals",
		{},
		canOpenWorkspace && !isPending
	)
	const { data: allocations } = useFinanceModuleRecordsQuery(
		"budgetAllocations",
		{},
		canOpenWorkspace && !isPending
	)

	const draftCount = proposals?.filter(r => r.status === "Draft").length ?? 0
	const forReviewCount = proposals?.filter(r => r.status === "For Review").length ?? 0
	const approvedCount = proposals?.filter(r => r.status === "Approved").length ?? 0
	const allocationCount = allocations?.length ?? 0

	if (isPending) {
		return (
			<PsmsModulePage
				title="Budget Planning and Preparation"
				description="Budget cycle workspace for proposal intake, consolidation, and annual appropriation readiness."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessAnyCapability(currentRole, ["workspace.finance_core"]) || !canOpenWorkspace) {
		return (
			<PsmsModulePage
				title="Budget Planning and Preparation"
				description="Budget cycle workspace for proposal intake, consolidation, and annual appropriation readiness."
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					Only budget officers and system administrators can access this budget planning workspace.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Budget Planning and Preparation"
			description="Track department proposal intake, Local Development Council consolidation, and council approval readiness in one budget-officer workspace."
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="default">Budget Officer Workspace</Badge>
					<Button variant="outline" render={<Link href={"/finance/budget-proposals" as Route} />}>
						Open Budget Proposals
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				<div className="grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Draft Proposals"
						value={draftCount > 0 ? draftCount : "—"}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="For Review"
						value={forReviewCount > 0 ? forReviewCount : "—"}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Approved Proposals"
						value={approvedCount > 0 ? approvedCount : "—"}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Budget Allocations"
						value={allocationCount > 0 ? allocationCount : "—"}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				<div className="grid gap-4 lg:grid-cols-3">
					{PLANNING_STEPS.map((step, index) => (
						<Card key={step.title} className="border-border/70">
							<CardHeader className="space-y-2">
								<Badge variant="outline">Step {index + 1}</Badge>
								<CardTitle className="text-base">{step.title}</CardTitle>
							</CardHeader>
							<CardContent className="space-y-4">
								<p className="text-muted-foreground text-sm">{step.description}</p>
								<Button variant="outline" render={<Link href={step.actionHref} />}>
									{step.actionLabel}
								</Button>
							</CardContent>
						</Card>
					))}
				</div>

				<Card className="border-border/70">
					<CardHeader>
						<CardTitle className="text-base">Feature Scope</CardTitle>
					</CardHeader>
					<CardContent className="text-muted-foreground space-y-2 text-sm">
						<p>Departments submit their budget proposals based on the strategic plans.</p>
						<p>
							The Local Development Council reviews and consolidates budgets before endorsement.
						</p>
						<p>
							The Sangguniang Panlungsod or Sangguniang Bayan approves the annual budget for
							implementation.
						</p>
					</CardContent>
				</Card>
			</div>
		</PsmsModulePage>
	)
}
