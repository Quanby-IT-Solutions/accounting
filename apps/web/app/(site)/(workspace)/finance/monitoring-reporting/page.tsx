"use client"

import { useMemo } from "react"
import type { Route } from "next"
import Link from "next/link"
import {
	AnalyticsUpIcon,
	ChartLineData01Icon,
	CheckmarkCircle02Icon,
	CoinsDollarIcon,
	File01Icon,
	MoneyReceiveCircleIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/core/components/ui/card"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { useFinanceModuleRecordsQuery } from "@/features/finance-core/api/use-finance-module"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import { WorkflowRibbon } from "@/features/workflow/components/workflow-ribbon"

type PlanningPpmpRecord = {
	ppmpNo: string
	endUserUnit: string
	fiscalYear: string
	status: string
}

type PlanningAppItem = {
	pmoEndUser: string
	estimatedBudgetMooe: string
	estimatedBudgetCo: string
	ppmpReferenceNo?: string
}

type PlanningAppRecord = {
	appNo: string
	fiscalYear: string
	status: string
	items: PlanningAppItem[]
}

function parseCurrencyValue(value: string | number | null | undefined) {
	return Number(value ?? 0) || 0
}

function normalizeDepartmentName(value: string | null | undefined) {
	return (value ?? "")
		.toLowerCase()
		.replace(/\b(division|office|unit|department)\b/g, "")
		.replace(/[^a-z0-9]+/g, " ")
		.trim()
}

function departmentNamesMatch(left: string | null | undefined, right: string | null | undefined) {
	const normalizedLeft = normalizeDepartmentName(left)
	const normalizedRight = normalizeDepartmentName(right)
	return normalizedLeft.length > 0 && normalizedLeft === normalizedRight
}

const MONITORING_STEPS = [
	{
		title: "Real-Time Budget Monitoring",
		description:
			"The FMS provides real-time visibility into budget utilization and cash flow. Budget officers and accounting officers can track appropriations, obligations, and available balances at any time.",
		actionLabel: "Open Budget Utilization",
		actionHref: "/finance/budget-allocations" as Route,
	},
	{
		title: "Financial Report Generation",
		description:
			"Financial reports such as the Statement of Appropriations, Allotments, Obligations and Balances (SAAOB) and cash position reports are generated periodically from FMS data.",
		actionLabel: "Open Expenditure Reports",
		actionHref: "/finance/expenditure-reports" as Route,
	},
	{
		title: "Audit and Compliance Review",
		description:
			"Audits and compliance reviews are conducted using FMS-generated reports. All transactions, releases, and disbursements are traceable through audit trails for accountability.",
		actionLabel: "Open Revenue Collections",
		actionHref: "/finance/revenue-collections" as Route,
	},
] as const

export default function Page() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const canOpenWorkspace = currentRole === "super_administrator"
	const currentFiscalYear = String(new Date().getFullYear())
	const { value: planningPpmpRecords } = useGamCollectionState<PlanningPpmpRecord[]>({
		moduleKey: "enduser-ppmp",
		collectionKey: "rows",
		initialValue: [],
	})
	const { value: planningAppRecords } = useGamCollectionState<PlanningAppRecord[]>({
		moduleKey: "enduser-app",
		collectionKey: "rows",
		initialValue: [],
	})

	const { data: expenditureReports } = useFinanceModuleRecordsQuery(
		"expenditureReports",
		{},
		canOpenWorkspace && !isPending
	)
	const { data: budgetAllocations } = useFinanceModuleRecordsQuery(
		"budgetAllocations",
		{},
		canOpenWorkspace && !isPending
	)
	const { data: fundReleases } = useFinanceModuleRecordsQuery(
		"fundReleases",
		{},
		canOpenWorkspace && !isPending
	)
	const { data: auditReports } = useFinanceModuleRecordsQuery(
		"auditReports",
		{},
		canOpenWorkspace && !isPending
	)

	const departmentBudgetRows = useMemo(() => {
		const allocations = budgetAllocations ?? []
		const releases = fundReleases ?? []
		const expenditures = expenditureReports ?? []
		const approvedApps = planningAppRecords.filter(
			record => record.status === "Approved" && record.fiscalYear === currentFiscalYear
		)
		const consolidatedPpmps = planningPpmpRecords.filter(
			record => record.status === "Consolidated" && record.fiscalYear === currentFiscalYear
		)
		const planningByDepartment = new Map<
			string,
			{ ppmpNos: string[]; appNo: string | null; plannedBudget: number }
		>()

		for (const ppmp of consolidatedPpmps) {
			const key = normalizeDepartmentName(ppmp.endUserUnit)
			const current = planningByDepartment.get(key) ?? {
				ppmpNos: [],
				appNo: null,
				plannedBudget: 0,
			}
			current.ppmpNos.push(ppmp.ppmpNo)
			planningByDepartment.set(key, current)
		}

		for (const appRecord of approvedApps) {
			for (const item of appRecord.items) {
				const key = normalizeDepartmentName(item.pmoEndUser)
				const current = planningByDepartment.get(key) ?? {
					ppmpNos: [],
					appNo: null,
					plannedBudget: 0,
				}
				current.appNo = current.appNo ?? appRecord.appNo
				current.plannedBudget +=
					parseCurrencyValue(item.estimatedBudgetMooe) + parseCurrencyValue(item.estimatedBudgetCo)
				planningByDepartment.set(key, current)
			}
		}

		const releasedByAllocation = new Map<string, number>()
		for (const release of releases) {
			if (!release.sourceAllocationRef) continue
			const current = releasedByAllocation.get(release.sourceAllocationRef) ?? 0
			releasedByAllocation.set(
				release.sourceAllocationRef,
				current + Number(release.totalAmount || 0)
			)
		}

		const disbursedByFundRelease = new Map<string, number>()
		for (const expenditure of expenditures) {
			if (!expenditure.linkedFundReleaseRef) continue
			if (!["For Review", "Approved", "Released", "Audited"].includes(expenditure.status)) {
				continue
			}
			const current = disbursedByFundRelease.get(expenditure.linkedFundReleaseRef) ?? 0
			disbursedByFundRelease.set(
				expenditure.linkedFundReleaseRef,
				current + Number(expenditure.totalAmount || 0)
			)
		}

		const disbursedByAllocation = new Map<string, number>()
		for (const release of releases) {
			if (!release.sourceAllocationRef) continue
			const current = disbursedByAllocation.get(release.sourceAllocationRef) ?? 0
			disbursedByAllocation.set(
				release.sourceAllocationRef,
				current + (disbursedByFundRelease.get(release.referenceNo) ?? 0)
			)
		}

		const rows = allocations
			.filter(record => ["For Review", "Approved", "Released", "Audited"].includes(record.status))
			.map(record => {
				const planning =
					planningByDepartment.get(normalizeDepartmentName(record.department)) ??
					[...planningByDepartment.entries()].find(
						([, value]) => value.appNo && value.appNo === record.sourceDocumentNo
					)?.[1]
				const appropriated = Number(record.totalAmount || 0)
				const released = releasedByAllocation.get(record.referenceNo) ?? 0
				const disbursed = disbursedByAllocation.get(record.referenceNo) ?? 0
				const availableBalance = Math.max(released - disbursed, 0)
				const utilizationRate = released > 0 ? (disbursed / released) * 100 : 0
				return {
					referenceNo: record.referenceNo,
					department: record.department,
					ppmpNos: planning?.ppmpNos ?? [],
					appNo:
						planning?.appNo ??
						(record.sourceDocumentType === "APP" ? record.sourceDocumentNo : null),
					plannedBudget: planning?.plannedBudget ?? 0,
					appropriated,
					released,
					disbursed,
					availableBalance,
					utilizationRate,
					status: record.status,
				}
			})
			.sort((left, right) => right.disbursed - left.disbursed)

		return rows
	}, [budgetAllocations, expenditureReports, fundReleases])

	const cashFlowSummary = useMemo(() => {
		const allocationAmount = departmentBudgetRows.reduce((sum, row) => sum + row.appropriated, 0)
		const releasedAmount = departmentBudgetRows.reduce((sum, row) => sum + row.released, 0)
		const disbursedAmount = departmentBudgetRows.reduce((sum, row) => sum + row.disbursed, 0)
		const availableBalance = departmentBudgetRows.reduce(
			(sum, row) => sum + row.availableBalance,
			0
		)
		return {
			allocationAmount,
			releasedAmount,
			disbursedAmount,
			availableBalance,
			cashFlowRate: releasedAmount > 0 ? (disbursedAmount / releasedAmount) * 100 : 0,
		}
	}, [departmentBudgetRows])

	const recentDisbursements = useMemo(() => {
		return [...(expenditureReports ?? [])]
			.filter(record => ["For Review", "Approved", "Released", "Audited"].includes(record.status))
			.sort(
				(left, right) => new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime()
			)
			.slice(0, 6)
	}, [expenditureReports])

	const reportCards = useMemo(() => {
		return [
			{
				label: "Statement of Appropriations, Obligations, and Balances",
				appropriations: cashFlowSummary.allocationAmount,
				obligations: cashFlowSummary.disbursedAmount,
				balance: cashFlowSummary.availableBalance,
			},
			{
				label: "Cash Flow Position",
				appropriations: cashFlowSummary.releasedAmount,
				obligations: cashFlowSummary.disbursedAmount,
				balance: cashFlowSummary.availableBalance,
			},
		]
	}, [cashFlowSummary])

	const auditedExpenditures = expenditureReports?.filter(r => r.status === "Audited").length ?? 0
	const totalExpenditures = expenditureReports?.length ?? 0
	const totalAuditObs = auditReports?.length ?? 0
	const resolvedAuditObs = auditReports?.filter(r => r.status === "Audited").length ?? 0
	const monitoredDepartments = departmentBudgetRows.length
	const utilizationRateLabel = `${cashFlowSummary.cashFlowRate.toFixed(1)}%`

	function formatCurrency(value: number) {
		return new Intl.NumberFormat("en-PH", {
			style: "currency",
			currency: "PHP",
			maximumFractionDigits: 2,
		}).format(value)
	}

	function formatDateTime(value: string) {
		return new Date(value).toLocaleString("en-PH", {
			year: "numeric",
			month: "short",
			day: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
		})
	}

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
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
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
						render={<Link href={"/finance/expenditure-reports" as Route} />}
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
						label="Monitored Departments"
						value={monitoredDepartments > 0 ? monitoredDepartments : "—"}
						icon={<HugeiconsIcon icon={AnalyticsUpIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Released Funds"
						value={
							cashFlowSummary.releasedAmount > 0
								? formatCurrency(cashFlowSummary.releasedAmount)
								: "—"
						}
						icon={<HugeiconsIcon icon={MoneyReceiveCircleIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Disbursed"
						value={
							cashFlowSummary.disbursedAmount > 0
								? formatCurrency(cashFlowSummary.disbursedAmount)
								: "—"
						}
						icon={<HugeiconsIcon icon={CoinsDollarIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Cash Flow Utilization"
						value={cashFlowSummary.releasedAmount > 0 ? utilizationRateLabel : "—"}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				<div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
					<Card className="border-border/70">
						<CardHeader>
							<CardTitle className="text-base">Department Budget Utilization</CardTitle>
						</CardHeader>
						<CardContent className="min-w-0">
							<RecordTableViewport>
								<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
									<thead className="dark:bg-muted/35 bg-gray-50">
										<tr>
											<th className="px-3 py-2 text-left">Department</th>
											<th className="px-3 py-2 text-left">PPMP</th>
											<th className="px-3 py-2 text-left">Annual Budget</th>
											<th className="px-3 py-2 text-left">Allocation Ref</th>
											<th className="px-3 py-2 text-right">Appropriated</th>
											<th className="px-3 py-2 text-right">Released</th>
											<th className="px-3 py-2 text-right">Disbursed</th>
											<th className="px-3 py-2 text-right">Balance</th>
											<th className="px-3 py-2 text-right">Utilization</th>
										</tr>
									</thead>
									<tbody>
										{departmentBudgetRows.length === 0 ? (
											<tr>
												<td className="text-muted-foreground px-3 py-6 text-center" colSpan={9}>
													No released-budget monitoring rows found yet.
												</td>
											</tr>
										) : (
											departmentBudgetRows.map(row => (
												<tr key={row.referenceNo} className="border-b align-top">
													<td className="px-3 py-2">
														<div>{row.department}</div>
														<div className="text-muted-foreground text-xs">{row.status}</div>
													</td>
													<td className="px-3 py-2 text-xs">{row.ppmpNos.join(", ") || "—"}</td>
													<td className="px-3 py-2 text-xs">
														<p>{row.appNo ?? "—"}</p>
														<p className="text-muted-foreground">
															{row.plannedBudget > 0 ? formatCurrency(row.plannedBudget) : "—"}
														</p>
													</td>
													<td className="px-3 py-2 text-xs">{row.referenceNo}</td>
													<td className="px-3 py-2 text-right">
														{formatCurrency(row.appropriated)}
													</td>
													<td className="px-3 py-2 text-right">{formatCurrency(row.released)}</td>
													<td className="px-3 py-2 text-right">{formatCurrency(row.disbursed)}</td>
													<td className="px-3 py-2 text-right">
														{formatCurrency(row.availableBalance)}
													</td>
													<td className="px-3 py-2 text-right">
														{row.utilizationRate.toFixed(1)}%
													</td>
												</tr>
											))
										)}
									</tbody>
								</table>
							</RecordTableViewport>
						</CardContent>
					</Card>

					<Card className="border-border/70">
						<CardHeader>
							<CardTitle className="text-base">Periodic Financial Reports</CardTitle>
						</CardHeader>
						<CardContent className="space-y-3">
							{reportCards.map(report => (
								<div key={report.label} className="bg-muted rounded-lg border p-3 text-sm">
									<p className="text-foreground font-medium">{report.label}</p>
									<p className="text-muted-foreground mt-2">
										Appropriations / Release: {formatCurrency(report.appropriations)}
									</p>
									<p className="text-muted-foreground">
										Obligations / Disbursements: {formatCurrency(report.obligations)}
									</p>
									<p className="text-muted-foreground">Balance: {formatCurrency(report.balance)}</p>
								</div>
							))}

							<div className="text-muted-foreground bg-background rounded-lg border p-3 text-sm">
								<p>
									Expenditure reports currently tracked:{" "}
									<span className="text-foreground font-medium">{totalExpenditures}</span>
								</p>
								<p>
									Audited disbursements:{" "}
									<span className="text-foreground font-medium">{auditedExpenditures}</span>
								</p>
								<p>
									Audit observations:{" "}
									<span className="text-foreground font-medium">{totalAuditObs}</span>
								</p>
								<p>
									Resolved audits:{" "}
									<span className="text-foreground font-medium">{resolvedAuditObs}</span>
								</p>
							</div>
						</CardContent>
					</Card>
				</div>

				<div className="grid gap-4 lg:grid-cols-3">
					{MONITORING_STEPS.map((step, index) => (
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
						<CardTitle className="text-base">Recent Disbursement Activity</CardTitle>
					</CardHeader>
					<CardContent className="min-w-0">
						<RecordTableViewport>
							<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
								<thead className="dark:bg-muted/35 bg-gray-50">
									<tr>
										<th className="px-3 py-2 text-left">Expenditure Ref</th>
										<th className="px-3 py-2 text-left">Department</th>
										<th className="px-3 py-2 text-left">Source</th>
										<th className="px-3 py-2 text-left">Fund Release</th>
										<th className="px-3 py-2 text-right">Amount</th>
										<th className="px-3 py-2 text-left">Updated</th>
									</tr>
								</thead>
								<tbody>
									{recentDisbursements.length === 0 ? (
										<tr>
											<td className="text-muted-foreground px-3 py-6 text-center" colSpan={6}>
												No disbursement transactions are available yet.
											</td>
										</tr>
									) : (
										recentDisbursements.map(record => (
											<tr key={record.referenceNo} className="border-b align-top">
												<td className="px-3 py-2 text-xs">{record.referenceNo}</td>
												<td className="px-3 py-2 text-xs">{record.department}</td>
												<td className="px-3 py-2 text-xs">
													<p>{record.sourceDocumentType ?? "—"}</p>
													<p className="text-muted-foreground">{record.sourceDocumentNo ?? "—"}</p>
												</td>
												<td className="px-3 py-2 text-xs">{record.linkedFundReleaseRef ?? "—"}</td>
												<td className="px-3 py-2 text-right">
													{formatCurrency(Number(record.totalAmount || 0))}
												</td>
												<td className="px-3 py-2 text-xs">{formatDateTime(record.updatedAt)}</td>
											</tr>
										))
									)}
								</tbody>
							</table>
						</RecordTableViewport>
					</CardContent>
				</Card>

				<Card className="border-border/70">
					<CardHeader>
						<CardTitle className="text-base">Reporting and Compliance Rules</CardTitle>
					</CardHeader>
					<CardContent className="text-muted-foreground space-y-2 text-sm">
						<p>
							The FMS provides real-time monitoring of budget utilization and cash flow across all
							appropriation classes.
						</p>
						<p>
							Financial reports — including the Statement of Appropriations, Obligations, and
							Balances — are generated periodically from FMS transaction data.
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
