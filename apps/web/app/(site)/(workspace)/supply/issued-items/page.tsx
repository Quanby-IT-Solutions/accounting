"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { extractAppRoleOrDefault, extractUserName } from "@/core/lib/app-access"
import { canAccessRouteUrl } from "@/core/lib/route-access"
import { authClient } from "@/services/better-auth/auth-client"
import { CentralizedBarcode } from "@/features/gam/components/centralized-barcode"
import type { GamRow } from "@/features/gam/components/gam-report-workbench"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import {
	applyIssuedItemAssignment,
	ensureIssuedItemWorkflow,
	getAllowedSupplyWorkflowActions,
	isPpeCategory,
	isSemiExpendableCategory,
	isSuppliesCategory,
	resolveFlowType,
	type IssuedWorkflow,
	type SupplyWorkflowAction,
} from "@/features/gam/workflows/issued-item-workflow"

type BatchAllocation = {
	batchNo: string
	qty: number
	expiryDate?: string
}

type BatchStatus = "Healthy" | "Near Expiry" | "Expired"

type IssuedItemLog = {
	id: string
	risNo: string
	risRecordId: string
	stockNo: string
	description: string
	category: string
	unit: string
	issuedQty: number
	issuedAt: string
	issuedBy: string
	requestedById?: string | null
	requestedByEmail?: string | null
	requestedByRole?: string
	requestedByName: string
	division: string
	officeName: string
	fundCluster: string
	barcode: string
	status: "Issued" | "Returned"
	endUserActionStatus?:
		| "Return Requested"
		| "Disposal Requested"
		| "Loss Reported"
		| "Damage Reported"
	endUserActionAt?: string
	endUserActionNote?: string
	workflow?: IssuedWorkflow | null
	batchAllocations: BatchAllocation[]
}

function formatDateTime(value: string) {
	if (!value) return "—"
	return new Date(value).toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

type AppNotification = {
	id: string
	title: string
	message: string
	createdAt: string
	audience: "all" | "supply" | "enduser"
	readByRoles: string[]
}

function daysUntil(expiryDate: string) {
	const now = new Date()
	const end = new Date(expiryDate)
	const ms = end.getTime() - now.getTime()
	return Math.floor(ms / (1000 * 60 * 60 * 24))
}

function computeBatchStatus(expiryDate: string): BatchStatus {
	const days = daysUntil(expiryDate)
	if (days < 0) return "Expired"
	if (days <= 30) return "Near Expiry"
	return "Healthy"
}

function generateId(prefix: string) {
	return `${prefix}-${new Date().toISOString().replace(/\D/g, "").slice(-10)}`
}

function generateNotificationId() {
	return `notif-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

type IssuedItemAction = {
	label: string
	onClick: (target: IssuedItemLog) => void
}

function mapSupplyActionLabel(action: SupplyWorkflowAction, row: IssuedItemLog) {
	if (action === "assign-employee") return "Assign to Employee"
	if (action === "assign-capital-asset") return "Assign Capital Asset"
	if (action === "open-rpci") {
		if (row.endUserActionStatus === "Loss Reported") return "Open RPCI (Loss)"
		if (row.endUserActionStatus === "Damage Reported") return "Open RPCI (Damage)"
		if (row.endUserActionStatus === "Return Requested") return "Open RPCI (Return)"
		return "Open RPCI Form"
	}
	if (action === "open-wmr") return "Open WMR Form"
	if (action === "open-rrsp") return "Open RRSP Form"
	if (action === "open-itr") return "Open ITR Form"
	if (action === "open-rlsddsp") return "Open RLSDDSP Form"
	if (action === "open-ptr") return "Open PTR Form"
	return "Open RLSDDP Form"
}

export default function Page() {
	const router = useRouter()
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const userRole = extractAppRoleOrDefault(session?.user)
	const currentUserName = extractUserName(session?.user) ?? "Supply Officer"

	const {
		value: rows,
		setValue: setSupplyRows,
		isHydrating,
	} = useGamCollectionState<IssuedItemLog[]>({
		moduleKey: "supply-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const { setValue: setEnduserRows } = useGamCollectionState<IssuedItemLog[]>({
		moduleKey: "enduser-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const { setValue: setNotifications } = useGamCollectionState<AppNotification[]>({
		moduleKey: "system-notifications",
		collectionKey: "items",
		initialValue: [],
	})
	const { value: icsRows } = useGamCollectionState<GamRow[]>({
		moduleKey: "reports-ics",
		collectionKey: "rows",
		initialValue: [],
	})
	const { value: parRows } = useGamCollectionState<GamRow[]>({
		moduleKey: "reports-par",
		collectionKey: "rows",
		initialValue: [],
	})

	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<"All" | "Issued" | "Returned">("All")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const [viewRow, setViewRow] = useState<IssuedItemLog | null>(null)
	const [assignTarget, setAssignTarget] = useState<IssuedItemLog | null>(null)
	const [assignToName, setAssignToName] = useState("")
	const [assignNote, setAssignNote] = useState("")
	const [assignConfirmed, setAssignConfirmed] = useState(false)

	const enduserRows = useMemo(
		() =>
			rows
				.map(row => ensureIssuedItemWorkflow(row))
				.filter(row => (row.requestedByRole ? row.requestedByRole === "enduser" : true)),
		[rows]
	)

	const filteredRows = useMemo(() => {
		return enduserRows.filter(row => {
			const matchedStatus = statusFilter === "All" || row.status === statusFilter
			const haystack =
				`${row.risNo} ${row.stockNo} ${row.description} ${row.requestedByName} ${row.barcode}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || haystack.includes(search.toLowerCase())
			return matchedStatus && matchedSearch
		})
	}, [enduserRows, search, statusFilter])
	const statusCounts = useMemo(
		() => ({
			all: enduserRows.length,
			issued: enduserRows.filter(row => row.status === "Issued").length,
			returned: enduserRows.filter(row => row.status === "Returned").length,
		}),
		[enduserRows]
	)

	const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize))
	const safePage = Math.min(page, totalPages)
	const paginatedRows = useMemo(() => {
		const start = (safePage - 1) * pageSize
		return filteredRows.slice(start, start + pageSize)
	}, [filteredRows, safePage, pageSize])

	function pushNotification(
		title: string,
		message: string,
		audience: AppNotification["audience"] = "all"
	) {
		const notification: AppNotification = {
			id: generateNotificationId(),
			title,
			message,
			createdAt: new Date().toISOString(),
			audience,
			readByRoles: [],
		}
		setNotifications(prev => [notification, ...prev].slice(0, 300))
	}

	function setWorkbenchFormPrefill(params: URLSearchParams, fieldId: string, value: string) {
		params.set(`f_${fieldId}`, value)
	}

	function setWorkbenchTablePrefill(params: URLSearchParams, fieldId: string, value: string) {
		params.set(`t0_${fieldId}`, value)
	}

	function openRequestedReportForm(
		row: IssuedItemLog,
		target: "request" | "rrsp" | "itr" | "rlsddsp" | "ptr" | "rlsddp" | "rpci" | "wmr" = "request"
	) {
		const request = row.endUserActionStatus
		const resolvedTarget =
			target !== "request"
				? target
				: request === "Return Requested"
					? isSemiExpendableCategory(row.category)
						? "rrsp"
						: isPpeCategory(row.category)
							? "ptr"
							: "rpci"
					: request === "Disposal Requested"
						? "wmr"
						: request === "Loss Reported"
							? isSemiExpendableCategory(row.category)
								? "rlsddsp"
								: isPpeCategory(row.category)
									? "rlsddp"
									: "rpci"
							: request === "Damage Reported"
								? isSemiExpendableCategory(row.category)
									? "rlsddsp"
									: isPpeCategory(row.category)
										? "rlsddp"
										: "rpci"
								: null

		if (!resolvedTarget) {
			toast.info("No report action selected.")
			return
		}

		const reportDate = new Date().toISOString().slice(0, 10)
		const actionType =
			request === "Return Requested"
				? "return"
				: request === "Disposal Requested"
					? "disposal"
					: request === "Loss Reported"
						? "lost"
						: request === "Damage Reported"
							? "damaged"
							: "manual"
		const params = new URLSearchParams({
			openCreate: "1",
			launchId: generateId("launch"),
			source: "supply-issued-items",
			issuedItemId: row.id,
			flowType: resolveFlowType(row.category),
			actionType,
			reportDate,
			risNo: row.risNo,
			stockNo: row.stockNo,
			description: row.description,
			category: row.category,
			unit: row.unit,
			quantity: String(row.issuedQty),
			entityName: row.officeName,
			fundCluster: row.fundCluster,
			departmentOffice: row.division,
			requestedByName: row.requestedByName,
			issuedBy: row.issuedBy,
			issuedDate: row.issuedAt.slice(0, 10),
			barcode: row.barcode,
			icsNo: findIcsNoForRow(row),
			parNo: findParNoForRow(row),
		})

		const hasExpiry = row.batchAllocations.find(batch => Boolean(batch.expiryDate))?.expiryDate
		if (hasExpiry) params.set("expiryDate", hasExpiry.slice(0, 10))

		const issuedQty = Number.isFinite(row.issuedQty) ? row.issuedQty : Number(row.issuedQty ?? 0)
		const prepareInventoryCountParams = (loss = false) => {
			params.set("lineArticle", row.category)
			params.set("lineDescription", row.description)
			params.set("lineStockNo", row.stockNo)
			params.set("lineUnitOfMeasure", row.unit)
			params.set("lineBalancePerCard", String(Math.max(issuedQty, 0)))
			params.set("lineUnitValue", "0")
			params.set("lineOnHandPerCount", loss ? "0" : String(Math.max(issuedQty, 0)))
			params.set("lineShortageOverage", loss ? String(-Math.max(issuedQty, 0)) : "0")
		}

		if (resolvedTarget === "rrsp") {
			router.push(`/reports/rrsp?${params.toString()}`)
			return
		}
		if (resolvedTarget === "itr") {
			params.set("transferType", "Reassignment")
			router.push(`/reports/itr?${params.toString()}`)
			return
		}
		if (resolvedTarget === "rlsddsp") {
			params.set("statusOfProperty", actionType === "damaged" ? "Damaged" : "Lost")
			router.push(`/reports/rlsddsp?${params.toString()}`)
			return
		}
		if (resolvedTarget === "ptr") {
			setWorkbenchFormPrefill(params, "entityName", row.officeName)
			setWorkbenchFormPrefill(params, "fundCluster", row.fundCluster)
			setWorkbenchFormPrefill(
				params,
				"fromAccountableOfficerAgencyFundCluster",
				row.requestedByName
			)
			setWorkbenchFormPrefill(
				params,
				"toAccountableOfficerAgencyFundCluster",
				row.issuedBy || "Supply Officer"
			)
			setWorkbenchFormPrefill(params, "ptrDate", reportDate)
			setWorkbenchFormPrefill(params, "transferType", "Reassignment")
			setWorkbenchFormPrefill(params, "reasonForTransfer", "Transfer processed by Supply.")
			setWorkbenchTablePrefill(params, "dateAcquired", row.issuedAt.slice(0, 10) || reportDate)
			setWorkbenchTablePrefill(params, "propertyNo", row.stockNo)
			setWorkbenchTablePrefill(params, "description", row.description)
			setWorkbenchTablePrefill(params, "amount", "0")
			setWorkbenchTablePrefill(params, "conditionOfPpe", "Serviceable")
			router.push(`/reports/ptr?${params.toString()}`)
			return
		}
		if (resolvedTarget === "rlsddp") {
			setWorkbenchFormPrefill(params, "entityName", row.officeName)
			setWorkbenchFormPrefill(params, "fundCluster", row.fundCluster)
			setWorkbenchFormPrefill(params, "departmentOffice", row.division)
			setWorkbenchFormPrefill(params, "accountableOfficer", row.requestedByName)
			setWorkbenchFormPrefill(params, "designation", "End User")
			setWorkbenchFormPrefill(params, "policeNotified", "No")
			setWorkbenchFormPrefill(params, "policeNotifiedDate", reportDate)
			setWorkbenchFormPrefill(params, "parNo", row.risNo)
			setWorkbenchFormPrefill(params, "parDate", row.issuedAt.slice(0, 10) || reportDate)
			setWorkbenchFormPrefill(
				params,
				"statusOfProperty",
				actionType === "damaged" ? "Damaged" : "Lost"
			)
			setWorkbenchFormPrefill(params, "propertyNo", row.stockNo)
			setWorkbenchFormPrefill(params, "description", row.description)
			setWorkbenchFormPrefill(params, "acquisitionCost", "0")
			setWorkbenchFormPrefill(
				params,
				"circumstance",
				"Incident filed from supply issued-item flow."
			)
			setWorkbenchFormPrefill(params, "accountableOfficerSignature", row.requestedByName)
			setWorkbenchFormPrefill(
				params,
				"immediateSupervisorSignature",
				row.issuedBy || "Supply Officer"
			)
			setWorkbenchFormPrefill(params, "immediateSupervisorDate", reportDate)
			setWorkbenchFormPrefill(params, "dateIssued", reportDate)
			router.push(`/reports/rlsddp?${params.toString()}`)
			return
		}
		if (resolvedTarget === "rpci") {
			prepareInventoryCountParams(actionType === "lost")
			params.set("lineRemarks", "RPCI initiated by Supply.")
			router.push(`/reports/rpci?${params.toString()}`)
			return
		}

		router.push(`/reports/wmr?${params.toString()}`)
	}

	function findIcsNoForRow(row: IssuedItemLog) {
		const byStock = icsRows.find(
			doc =>
				(doc.values?.inventoryItemNo ?? "") === row.stockNo &&
				(doc.values?.purchaseRequestRef ?? "") === row.risNo
		)
		if (byStock) return String(byStock.values?.icsNo ?? "")
		const byRef = icsRows.find(doc => (doc.values?.purchaseRequestRef ?? "") === row.risNo)
		return byRef ? String(byRef.values?.icsNo ?? "") : ""
	}

	function findParNoForRow(row: IssuedItemLog) {
		const byStock = parRows.find(
			doc =>
				(doc.values?.propertyNumber ?? "") === row.stockNo &&
				(doc.values?.purchaseRequestRef ?? "") === row.risNo
		)
		if (byStock) return String(byStock.values?.parNo ?? "")
		const byRef = parRows.find(doc => (doc.values?.purchaseRequestRef ?? "") === row.risNo)
		return byRef ? String(byRef.values?.parNo ?? "") : ""
	}

	function openAssignmentModal(row: IssuedItemLog) {
		if (isSuppliesCategory(row.category)) {
			toast.info("Assignment is only required for Semi-Expendable and PPE.")
			return
		}
		setAssignTarget(ensureIssuedItemWorkflow(row))
		setAssignToName(row.requestedByName || "")
		setAssignNote(
			isSemiExpendableCategory(row.category)
				? "Assigning issued semi-expendable item to end-user employee."
				: "Assigning issued PPE item as accountable capital asset."
		)
		setAssignConfirmed(false)
	}

	function submitAssignment() {
		if (!assignTarget) return
		const assignedTo = assignToName.trim()
		const note = assignNote.trim()
		if (assignedTo.length < 3) {
			toast.error("Please provide the accountable employee/assignee.")
			return
		}
		if (!assignConfirmed) {
			toast.error("Please confirm assignment details before saving.")
			return
		}

		const assignmentType = isSemiExpendableCategory(assignTarget.category)
			? "assign-employee"
			: "assign-capital-asset"
		const sourceDocNo =
			assignmentType === "assign-employee"
				? findIcsNoForRow(assignTarget)
				: findParNoForRow(assignTarget)
		const assignedAt = new Date().toISOString()
		const updateRow = (item: IssuedItemLog) =>
			item.id === assignTarget.id
				? applyIssuedItemAssignment(ensureIssuedItemWorkflow(item), {
						type: assignmentType,
						assignedToName: assignedTo,
						assignedByName: currentUserName,
						sourceDocNo,
						note,
						assignedAt,
					})
				: ensureIssuedItemWorkflow(item)

		setSupplyRows(prev => prev.map(updateRow))
		setEnduserRows(prev => prev.map(updateRow))
		pushNotification(
			"Workflow: Assignment Completed",
			`${assignTarget.stockNo} assigned to ${assignedTo} by ${currentUserName}.`,
			"all"
		)
		toast.success("Issued item assignment saved.")
		setAssignTarget(null)
		setAssignToName("")
		setAssignNote("")
		setAssignConfirmed(false)
	}

	function runSupplyAction(row: IssuedItemLog, action: SupplyWorkflowAction) {
		if (action === "assign-employee" || action === "assign-capital-asset") {
			openAssignmentModal(row)
			return
		}
		if (action === "open-rpci") {
			openRequestedReportForm(row, "rpci")
			return
		}
		if (action === "open-wmr") {
			openRequestedReportForm(row, "wmr")
			return
		}
		if (action === "open-rrsp") {
			openRequestedReportForm(row, "rrsp")
			return
		}
		if (action === "open-itr") {
			openRequestedReportForm(row, "itr")
			return
		}
		if (action === "open-rlsddsp") {
			openRequestedReportForm(row, "rlsddsp")
			return
		}
		if (action === "open-ptr") {
			openRequestedReportForm(row, "ptr")
			return
		}
		openRequestedReportForm(row, "rlsddp")
	}

	function getRowActions(row: IssuedItemLog): IssuedItemAction[] {
		const allowedActions = getAllowedSupplyWorkflowActions(ensureIssuedItemWorkflow(row))
		return allowedActions.map(action => ({
			label: mapSupplyActionLabel(action, row),
			onClick: target => runSupplyAction(target, action),
		}))
	}

	if (isHydrating || isSessionLoading) {
		return (
			<PsmsModulePage
				title="Issued Items Tracker"
				description="Track all issued items, requester details, barcode data, and allocated batches."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessRouteUrl(userRole, "/supply/issued-items")) {
		return (
			<PsmsModulePage
				title="Issued Items Tracker"
				description="Track all issued items, requester details, barcode data, and allocated batches."
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					Only supply-property, inspection, and system-admin accounts can view this page.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Issued Items Tracker"
			description="Track all issued items, requester details, barcode data, and allocated batches."
		>
			<div className="space-y-4">
				<div className="bg-background rounded-lg border p-4">
					<div>
						<StepperTabs
							value={statusFilter}
							onValueChange={value => setStatusFilter(value as "All" | "Issued" | "Returned")}
							items={[
								{ value: "All", label: "All", count: statusCounts.all },
								{ value: "Issued", label: "Issued", count: statusCounts.issued },
								{ value: "Returned", label: "Returned", count: statusCounts.returned },
							]}
						/>
					</div>
					<div className="mt-3 grid gap-2 md:grid-cols-4">
						<input
							value={search}
							onChange={event => setSearch(event.target.value)}
							placeholder="Search RIS, requester, stock no, description, barcode"
							className="rounded-md border px-3 py-2 text-sm md:col-span-3"
						/>
						<div className="text-muted-foreground text-xs md:text-right">
							Showing: <span className="text-foreground font-medium">{statusFilter}</span>
						</div>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">RIS</th>
									<th className="px-3 py-2 text-left">Requester</th>
									<th className="px-3 py-2 text-left">Item</th>
									<th className="px-3 py-2 text-left">Barcode</th>
									<th className="px-3 py-2 text-right">Issued Qty</th>
									<th className="px-3 py-2 text-left">Issued At</th>
									<th className="px-3 py-2 text-left">Batches</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">End User Request</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRows.length === 0 && (
									<tr>
										<td
											colSpan={10}
											className="text-muted-foreground px-3 py-8 text-center text-sm"
										>
											No issued items found.
										</td>
									</tr>
								)}
								{paginatedRows.map(row => {
									const rowActions = getRowActions(row)
									return (
										<tr key={row.id} className="border-b align-top">
											<td className="px-3 py-2">
												<p className="font-medium">{row.risNo}</p>
												<p className="text-muted-foreground text-xs">{row.fundCluster}</p>
											</td>
											<td className="px-3 py-2">
												<p className="font-medium">{row.requestedByName}</p>
												<p className="text-muted-foreground text-xs">
													{row.division} · {row.officeName}
												</p>
											</td>
											<td className="px-3 py-2">
												<p className="font-medium">{row.description}</p>
												<p className="text-muted-foreground text-xs">
													{row.stockNo} · {row.category} · {row.unit}
												</p>
											</td>
											<td className="px-3 py-2">
												<CentralizedBarcode
													value={row.barcode}
													height={24}
													width={1}
													fontSize={10}
												/>
												<p className="text-muted-foreground mt-1 text-[11px]">{row.barcode}</p>
											</td>
											<td className="px-3 py-2 text-right font-medium">{row.issuedQty}</td>
											<td className="px-3 py-2">
												<p>{formatDateTime(row.issuedAt)}</p>
												<p className="text-muted-foreground text-xs">{row.issuedBy}</p>
											</td>
											<td className="px-3 py-2 text-xs">
												{row.batchAllocations.length > 0 ? (
													row.batchAllocations.map((batch, index) => (
														<div key={`${row.id}-${index}`} className="mb-1 last:mb-0">
															<p>
																{batch.batchNo} × {batch.qty}
															</p>
															{batch.expiryDate && (
																<p
																	className={`text-[11px] ${
																		computeBatchStatus(batch.expiryDate) === "Expired"
																			? "text-rose-600 dark:text-rose-400"
																			: computeBatchStatus(batch.expiryDate) === "Near Expiry"
																				? "text-amber-600 dark:text-amber-400"
																				: "text-slate-500 dark:text-slate-400"
																	}`}
																>
																	exp {batch.expiryDate}
																</p>
															)}
														</div>
													))
												) : (
													<span className="text-muted-foreground">—</span>
												)}
											</td>
											<td className="px-3 py-2">
												<Badge
													variant={row.status === "Issued" ? "default" : "secondary"}
													className="text-[11px]"
												>
													{row.status}
												</Badge>
												<p className="text-muted-foreground mt-1 text-[11px]">
													{row.workflow?.stage ?? "issued"} · owner:{" "}
													{row.workflow?.ownerRole ?? "supply"}
												</p>
											</td>
											<td className="px-3 py-2 text-xs text-slate-700 dark:text-slate-300">
												{row.endUserActionStatus ? (
													<div>
														<p className="font-medium">{row.endUserActionStatus}</p>
														{row.endUserActionAt ? (
															<p className="text-muted-foreground">
																{formatDateTime(row.endUserActionAt)}
															</p>
														) : null}
													</div>
												) : (
													<span className="text-muted-foreground">No pending request</span>
												)}
											</td>
											<td className="px-3 py-2">
												<div className="flex items-center gap-2">
													<DataTableRowActions
														row={row}
														onView={setViewRow}
														customActions={rowActions}
													/>
												</div>
											</td>
										</tr>
									)
								})}
							</tbody>
						</table>
					</RecordTableViewport>

					<div className="mt-3">
						<ModulePagination
							page={safePage}
							totalPages={totalPages}
							onPageChange={setPage}
							pageSize={pageSize}
							onPageSizeChange={size => {
								setPageSize(size)
								setPage(1)
							}}
						/>
					</div>
				</div>
			</div>

			<Dialog
				open={Boolean(viewRow)}
				onOpenChange={open => {
					if (!open) setViewRow(null)
				}}
			>
				<DialogContent className="sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle>Issued Record Details</DialogTitle>
						<DialogDescription>Full details of the selected issued item record.</DialogDescription>
					</DialogHeader>

					{viewRow ? (
						<div className="grid gap-3 text-sm sm:grid-cols-2">
							<div>
								<p className="text-muted-foreground text-xs">RIS No.</p>
								<p className="font-medium">{viewRow.risNo}</p>
							</div>
							<div>
								<p className="text-muted-foreground text-xs">Status</p>
								<p className="font-medium">{viewRow.status}</p>
							</div>
							<div>
								<p className="text-muted-foreground text-xs">Requester</p>
								<p className="font-medium">{viewRow.requestedByName}</p>
							</div>
							<div>
								<p className="text-muted-foreground text-xs">Issued By</p>
								<p className="font-medium">{viewRow.issuedBy}</p>
							</div>
							<div>
								<p className="text-muted-foreground text-xs">Stock No.</p>
								<p className="font-medium">{viewRow.stockNo}</p>
							</div>
							<div>
								<p className="text-muted-foreground text-xs">Item</p>
								<p className="font-medium">{viewRow.description}</p>
							</div>
							<div>
								<p className="text-muted-foreground text-xs">Category / Unit</p>
								<p className="font-medium">
									{viewRow.category} / {viewRow.unit}
								</p>
							</div>
							<div>
								<p className="text-muted-foreground text-xs">Issued Qty</p>
								<p className="font-medium">{viewRow.issuedQty}</p>
							</div>
							<div className="sm:col-span-2">
								<p className="text-muted-foreground text-xs">Barcode</p>
								<p className="font-medium">{viewRow.barcode}</p>
							</div>
							<div className="sm:col-span-2">
								<p className="text-muted-foreground text-xs">Batches</p>
								<div className="mt-1 space-y-1">
									{viewRow.batchAllocations.map((batch, index) => (
										<p key={`${viewRow.id}-batch-${index}`}>
											{batch.batchNo} · qty {batch.qty}
											{batch.expiryDate ? ` · exp ${batch.expiryDate}` : ""}
										</p>
									))}
								</div>
							</div>
							<div className="sm:col-span-2">
								<p className="text-muted-foreground text-xs">End User Request</p>
								<p className="font-medium">{viewRow.endUserActionStatus ?? "No pending request"}</p>
							</div>
							<div className="sm:col-span-2">
								<p className="text-muted-foreground text-xs">Workflow</p>
								<p className="font-medium">
									{viewRow.workflow?.stage ?? "issued"} · owner:{" "}
									{viewRow.workflow?.ownerRole ?? "supply"}
								</p>
								{viewRow.workflow?.assignment ? (
									<p className="text-muted-foreground mt-1 text-xs">
										Assignment: {viewRow.workflow.assignment.assignedToName} ·{" "}
										{viewRow.workflow.assignment.type}
									</p>
								) : null}
							</div>
						</div>
					) : null}

					<DialogFooter>
						<Button type="button" variant="outline" onClick={() => setViewRow(null)}>
							Close
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<Dialog
				open={Boolean(assignTarget)}
				onOpenChange={open => {
					if (!open) {
						setAssignTarget(null)
						setAssignToName("")
						setAssignNote("")
						setAssignConfirmed(false)
					}
				}}
			>
				<DialogContent className="sm:max-w-xl">
					<DialogHeader>
						<DialogTitle>
							{assignTarget && isSemiExpendableCategory(assignTarget.category)
								? "Assign to Employee"
								: "Assign Capital Asset"}
						</DialogTitle>
						<DialogDescription>
							Assignment is required before End User actions for Semi-Expendable and PPE items.
						</DialogDescription>
					</DialogHeader>

					{assignTarget ? (
						<div className="space-y-3 text-sm">
							<div className="bg-muted/30 rounded-md border p-3">
								<p className="font-medium">{assignTarget.description}</p>
								<p className="text-muted-foreground text-xs">
									{assignTarget.stockNo} · {assignTarget.risNo} · qty {assignTarget.issuedQty}
								</p>
								<p className="text-muted-foreground text-xs">
									Ref:{" "}
									{isSemiExpendableCategory(assignTarget.category)
										? findIcsNoForRow(assignTarget) || "No ICS linked yet"
										: findParNoForRow(assignTarget) || "No PAR linked yet"}
								</p>
							</div>

							<div>
								<label className="text-muted-foreground mb-1 block text-xs">
									{isSemiExpendableCategory(assignTarget.category)
										? "Employee / End User"
										: "Accountable Officer"}
								</label>
								<input
									value={assignToName}
									onChange={event => setAssignToName(event.target.value)}
									placeholder="Enter accountable assignee"
									className="w-full rounded-md border px-3 py-2 text-sm"
								/>
							</div>

							<div>
								<label className="text-muted-foreground mb-1 block text-xs">Assignment Note</label>
								<input
									value={assignNote}
									onChange={event => setAssignNote(event.target.value)}
									placeholder="Provide assignment details"
									className="w-full rounded-md border px-3 py-2 text-sm"
								/>
							</div>

							<label className="flex items-start gap-2 text-sm">
								<input
									type="checkbox"
									checked={assignConfirmed}
									onChange={event => setAssignConfirmed(event.target.checked)}
									className="mt-0.5 h-4 w-4 rounded border"
								/>
								<span>I confirm this assignment and accountability details are correct.</span>
							</label>
						</div>
					) : null}

					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => {
								setAssignTarget(null)
								setAssignToName("")
								setAssignNote("")
								setAssignConfirmed(false)
							}}
						>
							Cancel
						</Button>
						<Button type="button" onClick={submitAssignment}>
							Save Assignment
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
