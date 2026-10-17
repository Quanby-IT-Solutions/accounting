"use client"

import { useMemo } from "react"
import {
	CheckmarkCircle02Icon,
	ClipboardCheck,
	File01Icon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

type PpmpStatus = "Draft" | "For City Council Approval" | "Consolidated"
type AppStatus = "Draft" | "For Review" | "Approved"

type PpmpItem = {
	id: string
	estimatedBudget: string
}

type PpmpRecord = {
	id: string
	ppmpNo: string
	endUserUnit: string
	fiscalYear: string
	preparedBy: string
	submittedBy: string
	status: PpmpStatus | string
	items: PpmpItem[]
	createdAt: string
}

type AppItem = {
	id: string
	estimatedBudgetMooe: string
	estimatedBudgetCo: string
}

type AppRecord = {
	id: string
	appNo: string
	agencyName: string
	fiscalYear: string
	preparedBy: string
	recommendedBy: string
	approvedBy: string
	status: AppStatus
	items: AppItem[]
	createdAt: string
}

function formatCurrency(value: number) {
	return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(value)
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

function parseCurrencyValue(value: string | number | null | undefined) {
	return Number(value ?? 0) || 0
}

function normalizePpmpStatus(status: string): PpmpStatus {
	if (status === "For Head Approval") return "For City Council Approval"
	if (status === "For City Council Approval" || status === "Consolidated") return status
	return "Draft"
}

function getPpmpBudget(record: PpmpRecord) {
	return record.items.reduce((sum, item) => sum + parseCurrencyValue(item.estimatedBudget), 0)
}

function getAppBudget(record: AppRecord) {
	return record.items.reduce(
		(sum, item) =>
			sum +
			parseCurrencyValue(item.estimatedBudgetMooe) +
			parseCurrencyValue(item.estimatedBudgetCo),
		0
	)
}

export default function Page() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const canApproveDocuments = currentRole === "super_administrator"

	const {
		value: rawPpmpRecords,
		setValue: setPpmpRecords,
		isHydrating: isHydratingPpmp,
	} = useGamCollectionState<PpmpRecord[]>({
		moduleKey: "enduser-ppmp",
		collectionKey: "rows",
		initialValue: [],
	})
	const {
		value: appRecords,
		setValue: setAppRecords,
		isHydrating: isHydratingApp,
	} = useGamCollectionState<AppRecord[]>({
		moduleKey: "enduser-app",
		collectionKey: "rows",
		initialValue: [],
	})

	const isLoading = isPending || isHydratingPpmp || isHydratingApp

	const ppmpRecords = useMemo(
		() => rawPpmpRecords.map(record => ({ ...record, status: normalizePpmpStatus(record.status) })),
		[rawPpmpRecords]
	)

	const pendingPpmpRecords = useMemo(
		() =>
			ppmpRecords
				.filter(record => record.status === "For City Council Approval")
				.sort((left, right) => right.createdAt.localeCompare(left.createdAt)),
		[ppmpRecords]
	)

	const pendingAppRecords = useMemo(
		() =>
			appRecords
				.filter(record => record.status === "For Review")
				.sort((left, right) => right.createdAt.localeCompare(left.createdAt)),
		[appRecords]
	)

	const totals = useMemo(
		() => ({
			pendingPpmp: pendingPpmpRecords.length,
			pendingApp: pendingAppRecords.length,
			approvedPpmp: ppmpRecords.filter(record => record.status === "Consolidated").length,
			approvedApp: appRecords.filter(record => record.status === "Approved").length,
			pendingBudget:
				pendingPpmpRecords.reduce((sum, record) => sum + getPpmpBudget(record), 0) +
				pendingAppRecords.reduce((sum, record) => sum + getAppBudget(record), 0),
		}),
		[appRecords, pendingAppRecords, pendingPpmpRecords, ppmpRecords]
	)

	const approvePpmp = (id: string) => {
		setPpmpRecords(prev =>
			prev.map(record =>
				record.id === id
					? { ...record, status: "Consolidated" }
					: { ...record, status: normalizePpmpStatus(record.status) }
			)
		)
	}

	const returnPpmpToDraft = (id: string) => {
		setPpmpRecords(prev =>
			prev.map(record =>
				record.id === id
					? { ...record, status: "Draft" as const }
					: { ...record, status: normalizePpmpStatus(record.status) }
			)
		)
	}

	const approveApp = (id: string) => {
		setAppRecords(prev =>
			prev.map(record => (record.id === id ? { ...record, status: "Approved" } : record))
		)
	}

	const returnAppToDraft = (id: string) => {
		setAppRecords(prev =>
			prev.map(record => (record.id === id ? { ...record, status: "Draft" } : record))
		)
	}

	if (isLoading) {
		return (
			<PsmsModulePage
				title="For Approvals"
				description="City Council approval workspace for Budget Planning and Annual Budget records."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (
		!canAccessAnyCapability(currentRole, ["planning.ppmp", "planning.app"]) ||
		!canApproveDocuments
	) {
		return (
			<PsmsModulePage
				title="For Approvals"
				description="City Council approval workspace for Budget Planning and Annual Budget records."
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					Only City Council approvers and system administrators can access this approval page.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="For Approvals"
			description="Review and approve Budget Planning and Annual Budget records waiting for City Council action."
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="default">City Council Workspace</Badge>
					<Badge variant="outline">PPMP and Annual Budget</Badge>
				</div>
			}
		>
			<div className="space-y-4">
				<div className="grid gap-3 md:grid-cols-5">
					<ModuleMetricCard
						label="Budget Planning Pending"
						value={totals.pendingPpmp}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Annual Budget Pending"
						value={totals.pendingApp}
						icon={<HugeiconsIcon icon={ClipboardCheck} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Budget Planning Approved"
						value={totals.approvedPpmp}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Annual Budget Approved"
						value={totals.approvedApp}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Budget Awaiting Action"
						value={formatCurrency(totals.pendingBudget)}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				<div className="bg-background rounded-lg border p-4">
					<div className="mb-4 flex flex-wrap items-start justify-between gap-3">
						<div>
							<h3 className="text-foreground text-sm font-semibold">Budget Planning Approvals</h3>
							<p className="text-muted-foreground text-xs">
								Approve PPMP records that are already submitted for City Council action.
							</p>
						</div>
						<Badge variant="outline">{pendingPpmpRecords.length} pending</Badge>
					</div>
					<RecordTableViewport className="">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">PPMP No.</th>
									<th className="px-3 py-2 text-left">End-User / Unit</th>
									<th className="px-3 py-2 text-left">Prepared / Submitted</th>
									<th className="px-3 py-2 text-right">Items</th>
									<th className="px-3 py-2 text-right">Budget</th>
									<th className="px-3 py-2 text-left">Submitted</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{pendingPpmpRecords.length === 0 ? (
									<tr>
										<td className="text-muted-foreground px-3 py-6 text-center" colSpan={7}>
											No Budget Planning records are waiting for City Council approval.
										</td>
									</tr>
								) : (
									pendingPpmpRecords.map(record => (
										<tr key={record.id} className="border-b align-top">
											<td className="px-3 py-2 font-medium">
												<div>{record.ppmpNo}</div>
												<div className="text-muted-foreground text-xs">FY {record.fiscalYear}</div>
											</td>
											<td className="px-3 py-2">{record.endUserUnit}</td>
											<td className="text-muted-foreground px-3 py-2 text-xs">
												<div>{record.preparedBy}</div>
												<div>{record.submittedBy}</div>
											</td>
											<td className="px-3 py-2 text-right">{record.items.length}</td>
											<td className="px-3 py-2 text-right">
												{formatCurrency(getPpmpBudget(record))}
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs">
												{formatDateTime(record.createdAt)}
											</td>
											<td className="px-3 py-2">
												<div className="flex flex-wrap gap-2">
													<Button size="sm" onClick={() => approvePpmp(record.id)}>
														Approve
													</Button>
													<Button
														size="sm"
														variant="outline"
														onClick={() => returnPpmpToDraft(record.id)}
													>
														Return to Draft
													</Button>
												</div>
											</td>
										</tr>
									))
								)}
							</tbody>
						</table>
					</RecordTableViewport>
				</div>

				<div className="bg-background rounded-lg border p-4">
					<div className="mb-4 flex flex-wrap items-start justify-between gap-3">
						<div>
							<h3 className="text-foreground text-sm font-semibold">Annual Budget Approvals</h3>
							<p className="text-muted-foreground text-xs">
								Approve consolidated Annual Budget records that are already endorsed for review.
							</p>
						</div>
						<Badge variant="outline">{pendingAppRecords.length} pending</Badge>
					</div>
					<RecordTableViewport className="">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">Annual Budget No.</th>
									<th className="px-3 py-2 text-left">Agency</th>
									<th className="px-3 py-2 text-left">Signatories</th>
									<th className="px-3 py-2 text-right">Projects</th>
									<th className="px-3 py-2 text-right">Budget</th>
									<th className="px-3 py-2 text-left">Submitted</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{pendingAppRecords.length === 0 ? (
									<tr>
										<td className="text-muted-foreground px-3 py-6 text-center" colSpan={7}>
											No Annual Budget records are waiting for City Council approval.
										</td>
									</tr>
								) : (
									pendingAppRecords.map(record => (
										<tr key={record.id} className="border-b align-top">
											<td className="px-3 py-2 font-medium">
												<div>{record.appNo}</div>
												<div className="text-muted-foreground text-xs">FY {record.fiscalYear}</div>
											</td>
											<td className="px-3 py-2">{record.agencyName}</td>
											<td className="text-muted-foreground px-3 py-2 text-xs">
												<div>Prepared: {record.preparedBy}</div>
												<div>Recommended: {record.recommendedBy}</div>
												<div>Approved By: {record.approvedBy}</div>
											</td>
											<td className="px-3 py-2 text-right">{record.items.length}</td>
											<td className="px-3 py-2 text-right">
												{formatCurrency(getAppBudget(record))}
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs">
												{formatDateTime(record.createdAt)}
											</td>
											<td className="px-3 py-2">
												<div className="flex flex-wrap gap-2">
													<Button size="sm" onClick={() => approveApp(record.id)}>
														Approve
													</Button>
													<Button
														size="sm"
														variant="outline"
														onClick={() => returnAppToDraft(record.id)}
													>
														Return to Draft
													</Button>
												</div>
											</td>
										</tr>
									))
								)}
							</tbody>
						</table>
					</RecordTableViewport>
				</div>
			</div>
		</PsmsModulePage>
	)
}
