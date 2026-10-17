"use client"

import { useMemo } from "react"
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
	ppmpReferenceNo?: string
}

type PlanningAppRecord = {
	appNo: string
	fiscalYear: string
	status: string
	items: PlanningAppItem[]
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

const RELEASE_STEPS = [
	{
		title: "Release Request from Approved Allocation",
		description:
			"Authorized personnel request fund releases using approved appropriations and allocation references.",
		actionLabel: "Open Budget Allocations",
		actionHref: "/finance/budget-allocations" as Route,
	},
	{
		title: "Fund Release by Treasury or Finance Office",
		description:
			"The Local Treasurer or Finance Office releases funds through approved channels and records the budget allocation reference on each release.",
		actionLabel: "Open Fund Releases",
		actionHref: "/finance/fund-releases" as Route,
	},
	{
		title: "Disbursement Transaction Recording",
		description:
			"Every disbursement transaction is recorded against the released funds so utilization, auditability, and accountability stay visible.",
		actionLabel: "Open Expenditure Reports",
		actionHref: "/finance/expenditure-reports" as Route,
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
	const planningReleaseRows = useMemo(() => {
		const consolidatedPpmps = planningPpmpRecords.filter(
			record => record.status === "Consolidated" && record.fiscalYear === currentFiscalYear
		)
		const approvedApps = planningAppRecords.filter(
			record => record.status === "Approved" && record.fiscalYear === currentFiscalYear
		)

		return approvedApps.flatMap(appRecord => {
			const grouped = new Map<string, { department: string; ppmpNos: string[] }>()
			for (const item of appRecord.items) {
				const key = normalizeDepartmentName(item.pmoEndUser)
				const current = grouped.get(key) ?? { department: item.pmoEndUser, ppmpNos: [] }
				if (item.ppmpReferenceNo) current.ppmpNos.push(item.ppmpReferenceNo)
				grouped.set(key, current)
			}

			return [...grouped.entries()].map(([key, value]) => {
				const ppmpNos =
					value.ppmpNos.length > 0
						? value.ppmpNos
						: consolidatedPpmps
								.filter(record => departmentNamesMatch(record.endUserUnit, value.department))
								.map(record => record.ppmpNo)
				const allocation = (allocations ?? []).find(
					record =>
						record.sourceDocumentNo === appRecord.appNo &&
						departmentNamesMatch(record.department, value.department)
				)
				const fundRelease = (fundReleases ?? []).find(record =>
					allocation?.referenceNo
						? record.sourceAllocationRef === allocation.referenceNo
						: departmentNamesMatch(record.department, value.department)
				)

				return {
					key: `${appRecord.appNo}:${key}`,
					department: value.department,
					ppmpNos,
					appNo: appRecord.appNo,
					allocationRef: allocation?.referenceNo ?? "—",
					allocationStatus: allocation?.status ?? "—",
					fundReleaseRef: fundRelease?.referenceNo ?? "—",
					fundReleaseStatus: fundRelease?.status ?? "—",
					releasedAmount: Number(fundRelease?.totalAmount || 0),
				}
			})
		})
	}, [allocations, currentFiscalYear, fundReleases, planningAppRecords, planningPpmpRecords])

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
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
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
					<Button variant="outline" render={<Link href={"/finance/fund-releases" as Route} />}>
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
						<CardTitle className="text-base">PPMP and Annual Budget Release Linkage</CardTitle>
					</CardHeader>
					<CardContent className="min-w-0">
						<RecordTableViewport>
							<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
								<thead className="dark:bg-muted/35 bg-gray-50">
									<tr>
										<th className="px-3 py-2 text-left">Department</th>
										<th className="px-3 py-2 text-left">PPMP</th>
										<th className="px-3 py-2 text-left">Annual Budget</th>
										<th className="px-3 py-2 text-left">Allocation</th>
										<th className="px-3 py-2 text-left">Fund Release</th>
										<th className="px-3 py-2 text-right">Released Amount</th>
									</tr>
								</thead>
								<tbody>
									{planningReleaseRows.length === 0 ? (
										<tr>
											<td className="text-muted-foreground px-3 py-6 text-center" colSpan={6}>
												No APP to PPMP release rows are connected yet.
											</td>
										</tr>
									) : (
										planningReleaseRows.map(row => (
											<tr key={row.key} className="border-b align-top">
												<td className="px-3 py-2">{row.department}</td>
												<td className="px-3 py-2 text-xs">{row.ppmpNos.join(", ") || "—"}</td>
												<td className="px-3 py-2 text-xs">{row.appNo}</td>
												<td className="px-3 py-2 text-xs">
													<p>{row.allocationRef}</p>
													<p className="text-muted-foreground">{row.allocationStatus}</p>
												</td>
												<td className="px-3 py-2 text-xs">
													<p>{row.fundReleaseRef}</p>
													<p className="text-muted-foreground">{row.fundReleaseStatus}</p>
												</td>
												<td className="px-3 py-2 text-right">
													{row.releasedAmount > 0
														? new Intl.NumberFormat("en-PH", {
																style: "currency",
																currency: "PHP",
															}).format(row.releasedAmount)
														: "—"}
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
						<CardTitle className="text-base">Connected Process Rules</CardTitle>
					</CardHeader>
					<CardContent className="text-muted-foreground space-y-2 text-sm">
						<p>
							Fund releases must start from an approved budget allocation and carry the source
							allocation reference.
						</p>
						<p>The Local Treasurer or Finance Office releases funds through authorized channels.</p>
						<p>
							All disbursement transactions must be recorded after release using the linked fund
							release reference in the expenditure reporting step.
						</p>
					</CardContent>
				</Card>
			</div>
		</PsmsModulePage>
	)
}
