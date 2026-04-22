"use client"

import Link from "next/link"
import type { Route } from "next"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	SearchSquareIcon,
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

const AUDIT_STEPS = [
	{
		title: "Internal and External Audit Support",
		description:
			"The FMS supports both internal audit observations and Commission on Audit (COA) external audit reviews. Audit findings are recorded in the system as audit report records with observation type and resolution status.",
		actionLabel: "Open Audit Reports",
		actionHref: "/lgu/fms/audit-reports" as Route,
	},
	{
		title: "Account and Transaction Reconciliation",
		description:
			"Accounts and transactions are reconciled to ensure accuracy and transparency. The reconciliation process matches FMS records against bank statements, subsidiary ledgers, and PO/voucher references.",
		actionLabel: "Open Reconciliation Module",
		actionHref: "/accounting/reconciliation" as Route,
	},
	{
		title: "Audit Finding Resolution and Closure",
		description:
			"Management comments are recorded for each audit observation. Resolved findings are marked and linked to supporting documents. Unresolved items remain flagged for follow-up in subsequent audit cycles.",
		actionLabel: "Open Revenue Collections",
		actionHref: "/lgu/fms/revenue-collections" as Route,
	},
] as const

export default function Page() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const canOpenWorkspace =
		currentRole === "accounting_officer" || currentRole === "system_admin"

	const { data: auditReports } = useFinanceModuleRecordsQuery(
		"auditReports",
		{},
		canOpenWorkspace && !isPending
	)
	const { data: expenditureReports } = useFinanceModuleRecordsQuery(
		"expenditureReports",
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

	const totalAuditCount = auditReports?.length ?? 0
	const draftObservations = auditReports?.filter(r => r.status === "Draft").length ?? 0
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
	const reconciledReports = expenditureReports?.filter(r => r.status === "Audited").length ?? 0

	if (isPending) {
		return (
			<PsmsModulePage
				title="Audit and Reconciliation"
				description="Accounting workspace for internal and external audit support, account reconciliation, and audit finding resolution."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessAnyCapability(currentRole, ["workspace.finance_core"]) || !canOpenWorkspace) {
		return (
			<PsmsModulePage
				title="Audit and Reconciliation"
				description="Accounting workspace for internal and external audit support, account reconciliation, and audit finding resolution."
			>
				<div className="rounded-lg border bg-white p-8 text-sm text-muted-foreground">
					Only accounting officers and system administrators can access this audit and reconciliation
					workspace.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Audit and Reconciliation"
			description="Support internal and external audits, reconcile accounts and transactions for accuracy, and manage audit finding resolution."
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
					title="Audit and Reconciliation Workflow"
					description="Audit observations are recorded, accounts are reconciled, and findings are resolved or escalated through the FMS audit trail."
					steps={[
						"Audit Engagement",
						"Observation Recording",
						"Account Reconciliation",
						"Finding Resolution",
					]}
				/>

				<div className="grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Audit Reports"
						value={totalAuditCount > 0 ? totalAuditCount : "—"}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Draft Observations"
						value={draftObservations > 0 ? draftObservations : "—"}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Reconciliation Sessions"
						value={reconciliationSessionCount > 0 ? reconciliationSessionCount : "—"}
						icon={<HugeiconsIcon icon={SearchSquareIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Open Exceptions"
						value={unresolvedItems > 0 ? unresolvedItems : reconciledReports > 0 ? 0 : "—"}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				<div className="grid gap-4 lg:grid-cols-3">
					{AUDIT_STEPS.map((step, index) => (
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
						<CardTitle className="text-base">Audit and Reconciliation Process Rules</CardTitle>
					</CardHeader>
					<CardContent className="space-y-2 text-sm text-muted-foreground">
						<p>
							The system supports both internal audit observations (by the internal audit unit) and
							external audit engagements (by the Commission on Audit or external reviewers).
						</p>
						<p>
							Reconciliation of accounts and transactions ensures accuracy and transparency. Account
							balances in the FMS are matched against bank records, subsidiary ledgers, source
							documents, and reconciliation sessions managed in the accounting reconciliation module.
						</p>
						<p>
							Audit findings are tracked in the system with observation type, resolution status, and
							supporting document references until formally closed or escalated.
						</p>
					</CardContent>
				</Card>
			</div>
		</PsmsModulePage>
	)
}
