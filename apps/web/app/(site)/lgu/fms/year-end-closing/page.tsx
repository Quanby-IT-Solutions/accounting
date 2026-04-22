"use client"

import Link from "next/link"
import type { Route } from "next"
import {
	Archive01Icon,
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
import {
	useReconciliationItemsQuery,
	useReconciliationSessionsQuery,
} from "@/features/reconciliation/api/use-reconciliation"

const YEAR_END_STEPS = [
	{
		title: "Final Expenditure and Revenue Reconciliation",
		description:
			"All expenditure reports and revenue collections for the fiscal year are reviewed and reconciled. Unposted or unverified entries are resolved before year-end closing.",
		actionLabel: "Open Reconciliation Module",
		actionHref: "/accounting/reconciliation" as Route,
	},
	{
		title: "Final Financial Statement Preparation",
		description:
			"Final financial statements — including the Statement of Appropriations, Allotments, Obligations, and Balances (SAAOB), and the Statement of Cash Flows — are prepared from the FMS data.",
		actionLabel: "Open Audit Reports",
		actionHref: "/lgu/fms/audit-reports" as Route,
	},
	{
		title: "Audit Facilitation and Period Closure",
		description:
			"The FMS provides all necessary reports, transaction histories, and supporting documents to facilitate the Commission on Audit review. After audit clearance, the fiscal period is formally closed in the system.",
		actionLabel: "Open Budget Proposals",
		actionHref: "/lgu/fms/budget-proposals" as Route,
	},
] as const

export default function Page() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const canOpenWorkspace =
		currentRole === "accounting_officer" || currentRole === "system_admin"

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
	const { data: revenueCollections } = useFinanceModuleRecordsQuery(
		"revenueCollections",
		{},
		canOpenWorkspace && !isPending
	)
	const { data: reconciliationSessions } = useReconciliationSessionsQuery(
		undefined,
		canOpenWorkspace && !isPending
	)
	const activeReconciliationSession =
		reconciliationSessions?.find(session => session.status === "InProgress") ??
		reconciliationSessions?.[0] ??
		null
	const { data: reconciliationItems } = useReconciliationItemsQuery(
		activeReconciliationSession ? { sessionId: activeReconciliationSession.id } : undefined,
		Boolean(activeReconciliationSession) && canOpenWorkspace && !isPending
	)

	const auditedExpenditures = expenditureReports?.filter(r => r.status === "Audited").length ?? 0
	const auditedCollections = revenueCollections?.filter(r => r.status === "Audited").length ?? 0
	const reconciliationSessionCount = reconciliationSessions?.length ?? 0
	const unresolvedItems =
		reconciliationItems?.filter(
			item =>
				item.matchStatus === "Unmatched" ||
				item.matchStatus === "Partial" ||
				item.matchStatus === "Flagged"
		).length ??
		(activeReconciliationSession
			? activeReconciliationSession.unmatchedItems +
				activeReconciliationSession.partialItems +
				activeReconciliationSession.flaggedItems
			: 0)
	const totalAuditReports = auditReports?.length ?? 0

	if (isPending) {
		return (
			<PsmsModulePage
				title="Year-End Closing and Audit"
				description="Accounting workspace for final financial statement preparation, fiscal year-end reconciliation, and audit facilitation."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessAnyCapability(currentRole, ["workspace.finance_core"]) || !canOpenWorkspace) {
		return (
			<PsmsModulePage
				title="Year-End Closing and Audit"
				description="Accounting workspace for final financial statement preparation, fiscal year-end reconciliation, and audit facilitation."
			>
				<div className="rounded-lg border bg-white p-8 text-sm text-muted-foreground">
					Only accounting officers and system administrators can access this year-end closing
					workspace.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Year-End Closing and Audit"
			description="Prepare final financial statements, reconcile all fiscal-year transactions, and provide the COA with necessary reports and documents for audit closure."
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="default">Accounting Workspace</Badge>
					<Button
						variant="outline"
						render={<Link href={"/lgu/fms/audit-reports" as Route} />}
					>
						Open Audit Reports
					</Button>
					<Button
						variant="outline"
						render={<Link href={"/accounting/reconciliation" as Route} />}
					>
						Open Reconciliation Module
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				<WorkflowRibbon
					title="Year-End Closing Workflow"
					description="Expenditure and revenue records are reconciled, final statements are prepared, and the audit process is facilitated before the fiscal period is formally closed."
					steps={[
						"Expenditure & Revenue Reconciliation",
						"Final Statement Preparation",
						"COA Audit Facilitation",
						"Period Closure",
					]}
				/>

				<div className="grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Audited Expenditures"
						value={auditedExpenditures > 0 ? auditedExpenditures : "—"}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Audited Collections"
						value={auditedCollections > 0 ? auditedCollections : "—"}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Reconciliation Sessions"
						value={reconciliationSessionCount > 0 ? reconciliationSessionCount : "—"}
						icon={<HugeiconsIcon icon={Archive01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Open Exceptions"
						value={unresolvedItems > 0 ? unresolvedItems : totalAuditReports > 0 ? 0 : "—"}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				<div className="grid gap-4 lg:grid-cols-3">
					{YEAR_END_STEPS.map((step, index) => (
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
						<CardTitle className="text-base">Year-End Closing Process Rules</CardTitle>
					</CardHeader>
					<CardContent className="space-y-2 text-sm text-muted-foreground">
						<p>
							Final financial statements — including the SAAOB and Statement of Cash Flows — are
							prepared from FMS transaction data at the close of each fiscal year.
						</p>
						<p>
							The FMS facilitates the external audit process by providing the Commission on Audit with
							complete transaction histories, budget utilization reports, reconciliation exceptions,
							and all supporting documents.
						</p>
						<p>
							The fiscal period is formally closed in the system after audit clearance is obtained,
							ensuring all records are locked and archived for the completed fiscal year.
						</p>
					</CardContent>
				</Card>
			</div>
		</PsmsModulePage>
	)
}
