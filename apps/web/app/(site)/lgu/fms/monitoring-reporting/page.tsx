"use client"

import Link from "next/link"
import type { Route } from "next"
import {
	AnalyticsUpIcon,
	CheckmarkCircle02Icon,
	ChartLineData01Icon,
	File01Icon,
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

const MONITORING_STEPS = [
	{
		title: "Real-Time Budget Monitoring",
		description:
			"The FMS provides real-time visibility into budget utilization and cash flow. Budget officers and accounting officers can track appropriations, obligations, and available balances at any time.",
		actionLabel: "Open Budget Utilization",
		actionHref: "/lgu/fms/budget-allocations" as Route,
	},
	{
		title: "Financial Report Generation",
		description:
			"Financial reports such as the Statement of Appropriations, Allotments, Obligations and Balances (SAAOB) and cash position reports are generated periodically from FMS data.",
		actionLabel: "Open Expenditure Reports",
		actionHref: "/lgu/fms/expenditure-reports" as Route,
	},
	{
		title: "Audit and Compliance Review",
		description:
			"Audits and compliance reviews are conducted using FMS-generated reports. All transactions, releases, and disbursements are traceable through audit trails for accountability.",
		actionLabel: "Open Revenue Collections",
		actionHref: "/lgu/fms/revenue-collections" as Route,
	},
] as const

export default function Page() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const canOpenWorkspace =
		currentRole === "budget_officer" ||
		currentRole === "accounting_officer" ||
		currentRole === "system_admin"

	const { data: expenditureReports } = useFinanceModuleRecordsQuery(
		"expenditureReports",
		{},
		canOpenWorkspace && !isPending
	)
	const { data: auditReports } = useFinanceModuleRecordsQuery(
		"auditReports",
		{},
		canOpenWorkspace && !isPending
	)

	const auditedExpenditures = expenditureReports?.filter(r => r.status === "Audited").length ?? 0
	const totalExpenditures = expenditureReports?.length ?? 0
	const totalAuditObs = auditReports?.length ?? 0
	const resolvedAuditObs = auditReports?.filter(r => r.status === "Audited").length ?? 0

	if (isPending) {
		return (
			<PsmsModulePage
				title="Monitoring and Reporting"
				description="Real-time budget monitoring, periodic financial report generation, and compliance review workspace."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessAnyCapability(currentRole, ["workspace.finance_core"]) || !canOpenWorkspace) {
		return (
			<PsmsModulePage
				title="Monitoring and Reporting"
				description="Real-time budget monitoring, periodic financial report generation, and compliance review workspace."
			>
				<div className="rounded-lg border bg-white p-8 text-sm text-muted-foreground">
					Only budget officers, accounting officers, and system administrators can access this
					monitoring workspace.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Monitoring and Reporting"
			description="Monitor budget utilization and cash flow in real time, generate periodic financial reports, and support audit and compliance reviews."
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="default">Financial Oversight Workspace</Badge>
					<Button
						variant="outline"
						render={<Link href={"/lgu/fms/expenditure-reports" as Route} />}
					>
						Open Reports
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				<WorkflowRibbon
					title="Monitoring and Reporting Workflow"
					description="Budget utilization is tracked continuously. Reports are generated periodically for review, and audit trails support compliance verification."
					steps={[
						"Budget Utilization Tracking",
						"Cash Flow Monitoring",
						"Report Generation",
						"Audit & Compliance Review",
					]}
				/>

				<div className="grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Expenditure Reports"
						value={totalExpenditures > 0 ? totalExpenditures : "—"}
						icon={<HugeiconsIcon icon={AnalyticsUpIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Audited"
						value={auditedExpenditures > 0 ? auditedExpenditures : "—"}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Audit Observations"
						value={totalAuditObs > 0 ? totalAuditObs : "—"}
						icon={<HugeiconsIcon icon={ChartLineData01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Resolved Audits"
						value={resolvedAuditObs > 0 ? resolvedAuditObs : "—"}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				<div className="grid gap-4 lg:grid-cols-3">
					{MONITORING_STEPS.map((step, index) => (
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
						<CardTitle className="text-base">Reporting and Compliance Rules</CardTitle>
					</CardHeader>
					<CardContent className="space-y-2 text-sm text-muted-foreground">
						<p>
							The FMS provides real-time monitoring of budget utilization and cash flow across all
							appropriation classes.
						</p>
						<p>
							Financial reports — including the Statement of Appropriations, Obligations, and Balances
							— are generated periodically from FMS transaction data.
						</p>
						<p>
							Audits and compliance reviews are conducted based on FMS-generated reports, with full
							transaction traceability through the system audit trail.
						</p>
					</CardContent>
				</Card>
			</div>
		</PsmsModulePage>
	)
}
