"use client"

import Link from "next/link"
import type { Route } from "next"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/core/components/ui/card"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"
import { useFinanceModuleRecordsQuery } from "@/features/finance-core/api/use-finance-module"
import { WorkflowRibbon } from "@/features/lgu/components/workflow-ribbon"

const RELEASE_STEPS = [
	{
		title: "Release Request from Approved Allocation",
		description:
			"Authorized LGU personnel request fund releases using approved appropriations and allocation references.",
		actionLabel: "Open Budget Allocations",
		actionHref: "/lgu/fms/budget-allocations" as Route,
	},
	{
		title: "Fund Release by Treasury or Finance Office",
		description:
			"The Local Treasurer or Finance Office releases funds through approved channels and records the budget allocation reference on each release.",
		actionLabel: "Open Fund Releases",
		actionHref: "/lgu/fms/fund-releases" as Route,
	},
	{
		title: "Disbursement Transaction Recording",
		description:
			"Every disbursement transaction is recorded against the released funds so utilization, auditability, and accountability stay visible.",
		actionLabel: "Open Expenditure Reports",
		actionHref: "/lgu/fms/expenditure-reports" as Route,
	},
] as const

export default function Page() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const canOpenWorkspace = currentRole === "budget_officer" || currentRole === "system_admin"

	const { data: allocations } = useFinanceModuleRecordsQuery(
		"budgetAllocations",
		{},
		canOpenWorkspace && !isPending
	)
	const { data: fundReleases } = useFinanceModuleRecordsQuery(
		"fundReleases",
		{},
		canOpenWorkspace && !isPending
	)

	const approvedAllocations = allocations?.filter(r => r.status === "Approved").length ?? 0
	const releasedCount = fundReleases?.filter(r => r.status === "Released").length ?? 0
	const totalReleases = fundReleases?.length ?? 0
	const auditedReleases = fundReleases?.filter(r => r.status === "Audited").length ?? 0

	if (isPending) {
		return (
			<PsmsModulePage
				title="Fund Release and Disbursement"
				description="Budget execution workspace that links approved allocations, fund releases, and disbursement recording."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessAnyCapability(currentRole, ["workspace.finance_core"]) || !canOpenWorkspace) {
		return (
			<PsmsModulePage
				title="Fund Release and Disbursement"
				description="Budget execution workspace that links approved allocations, fund releases, and disbursement recording."
			>
				<div className="rounded-lg border bg-white p-8 text-sm text-muted-foreground">
					Only budget officers and system administrators can access this fund release workspace.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Fund Release and Disbursement"
			description="Move from approved budget allocations into fund releases, then record all disbursement transactions against the released funds."
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="default">Budget Execution Workspace</Badge>
					<Button variant="outline" render={<Link href={"/lgu/fms/fund-releases" as Route} />}>
						Open Fund Releases
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				<WorkflowRibbon
					title="Fund Release Workflow"
					description="Once a budget allocation is approved, the next control points are release request intake, treasury release, and disbursement recording."
					steps={[
						"Approved Budget Allocation",
						"Fund Release Request",
						"Treasury / Finance Release",
						"Disbursement Recording",
					]}
				/>

				<div className="grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Approved Allocations"
						value={approvedAllocations > 0 ? approvedAllocations : "—"}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Fund Releases"
						value={totalReleases > 0 ? totalReleases : "—"}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Released"
						value={releasedCount > 0 ? releasedCount : "—"}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Audited"
						value={auditedReleases > 0 ? auditedReleases : "—"}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				<div className="grid gap-4 lg:grid-cols-3">
					{RELEASE_STEPS.map((step, index) => (
						<Card key={step.title} className="border-border/70">
							<CardHeader className="space-y-2">
								<Badge variant="outline">Step {index + 1}</Badge>
								<CardTitle className="text-base">{step.title}</CardTitle>
							</CardHeader>
							<CardContent className="space-y-4">
								<p className="text-sm text-muted-foreground">{step.description}</p>
								<Button variant="outline" render={<Link href={step.actionHref} />}>
									{step.actionLabel}
								</Button>
							</CardContent>
						</Card>
					))}
				</div>

				<Card className="border-border/70">
					<CardHeader>
						<CardTitle className="text-base">Connected Process Rules</CardTitle>
					</CardHeader>
					<CardContent className="space-y-2 text-sm text-muted-foreground">
						<p>
							Fund releases must start from an approved budget allocation and carry the source allocation reference.
						</p>
						<p>
							The Local Treasurer or Finance Office releases funds through authorized channels.
						</p>
						<p>
							All disbursement transactions must be recorded after release using the linked fund release reference in the expenditure reporting step.
						</p>
					</CardContent>
				</Card>
			</div>
		</PsmsModulePage>
	)
}