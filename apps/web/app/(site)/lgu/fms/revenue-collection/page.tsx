"use client"

import Link from "next/link"
import type { Route } from "next"
import {
	AnalyticsUpIcon,
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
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

const COLLECTION_STEPS = [
	{
		title: "Collection Entry into the FMS",
		description:
			"Local taxes, fees, permits, and other revenues are entered into the FMS by the accounting officer. Each collection is tagged by source type, fiscal year, and fund source.",
		actionLabel: "Open Revenue Collections",
		actionHref: "/lgu/fms/revenue-collections" as Route,
	},
	{
		title: "Bank Deposit Recording",
		description:
			"Collected revenues are deposited into the LGU's authorized depository bank accounts. Deposit references are recorded against collection entries for traceability.",
		actionLabel: "Open Fund Releases",
		actionHref: "/lgu/fms/fund-releases" as Route,
	},
	{
		title: "Revenue Record Update and Report Generation",
		description:
			"The FMS updates revenue records in real time after deposit confirmation. Period-end revenue summaries and source-type reports are generated for treasury and audit use.",
		actionLabel: "Open Expenditure Reports",
		actionHref: "/lgu/fms/expenditure-reports" as Route,
	},
] as const

export default function Page() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const canOpenWorkspace =
		currentRole === "accounting_officer" || currentRole === "system_admin"

	const { data: collections } = useFinanceModuleRecordsQuery(
		"revenueCollections",
		{},
		canOpenWorkspace && !isPending
	)

	const totalCount = collections?.length ?? 0
	const releasedCount = collections?.filter(r => r.status === "Released").length ?? 0
	const approvedCount = collections?.filter(r => r.status === "Approved").length ?? 0
	const auditedCount = collections?.filter(r => r.status === "Audited").length ?? 0

	if (isPending) {
		return (
			<PsmsModulePage
				title="Revenue Collection"
				description="Accounting workspace for entering local tax and fee collections, recording bank deposits, and generating revenue reports."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessAnyCapability(currentRole, ["workspace.finance_core"]) || !canOpenWorkspace) {
		return (
			<PsmsModulePage
				title="Revenue Collection"
				description="Accounting workspace for entering local tax and fee collections, recording bank deposits, and generating revenue reports."
			>
				<div className="rounded-lg border bg-white p-8 text-sm text-muted-foreground">
					Only accounting officers and system administrators can access this revenue collection
					workspace.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Revenue Collection"
			description="Enter local taxes, fees, and other revenues into the FMS, record bank deposits, and generate up-to-date revenue reports."
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="default">Accounting Workspace</Badge>
					<Button
						variant="outline"
						render={<Link href={"/lgu/fms/revenue-collections" as Route} />}
					>
						Open Revenue Collections
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				<WorkflowRibbon
					title="Revenue Collection Workflow"
					description="Collections are entered, deposited, and reconciled through the accounting module before period-end reports are generated."
					steps={[
						"Collection Entry",
						"Fund Source Tagging",
						"Bank Deposit Recording",
						"Revenue Report Generation",
					]}
				/>

				<div className="grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Total Collections"
						value={totalCount > 0 ? totalCount : "—"}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Approved"
						value={approvedCount > 0 ? approvedCount : "—"}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Released"
						value={releasedCount > 0 ? releasedCount : "—"}
						icon={<HugeiconsIcon icon={AnalyticsUpIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Audited"
						value={auditedCount > 0 ? auditedCount : "—"}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				<div className="grid gap-4 lg:grid-cols-3">
					{COLLECTION_STEPS.map((step, index) => (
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
						<CardTitle className="text-base">Revenue Collection Process Rules</CardTitle>
					</CardHeader>
					<CardContent className="space-y-2 text-sm text-muted-foreground">
						<p>
							Collection of local taxes, fees, and other revenues is entered into the FMS by the
							accounting officer with the correct account code, fiscal year, and fund source.
						</p>
						<p>
							Revenues are deposited into the LGU's authorized depository bank accounts and deposit
							references are matched to the collection entry for auditability.
						</p>
						<p>
							The system updates revenue records after each deposit and generates periodic reports for
							the treasury, budget office, and audit unit.
						</p>
					</CardContent>
				</Card>
			</div>
		</PsmsModulePage>
	)
}
