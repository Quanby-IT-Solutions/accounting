"use client"

import { useMemo, useState, type ReactNode } from "react"
import { Alert02Icon, Cancel01Icon, Trash, Undo02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Textarea } from "@/core/components/ui/textarea"
import { extractAppRoleOrDefault } from "@/core/lib/app-access"
import { canAccessRouteUrl } from "@/core/lib/route-access"
import { authClient } from "@/services/better-auth/auth-client"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import {
	moveUnitsToInTransit,
	type InventoryUnitRecord,
} from "@/features/gam/workflows/inventory-unit-tracking"
import {
	applyIssuedItemEndUserAction,
	ensureIssuedItemWorkflow,
	getAllowedEndUserWorkflowActions,
	markIssuedItemReturnInTransit,
	type EndUserWorkflowAction,
} from "@/features/gam/workflows/issued-item-workflow"

import { MyItemsFilters } from "./components/my-items-filters"
import { MyItemsTable } from "./components/my-items-table"
import type { ExpiryRisk, IssuedItemLog, IssuedItemWithExpiry } from "./types"
import {
	buildExpirySummary,
	extractRole,
	extractUserEmail,
	extractUserId,
	extractUserName,
	normalize,
} from "./utils"

type AppNotification = {
	id: string
	title: string
	message: string
	createdAt: string
	audience: "all" | "supply" | "enduser"
	readByRoles: string[]
}

type ReturnDeliveryStatus = "In Transit" | "Received by Supply" | "Cancelled"

type ReturnDeliveryRecord = {
	id: string
	returnNo: string
	issuedItemId: string
	risNo: string
	risRecordId: string
	stockNo: string
	description: string
	category: string
	unit: string
	barcode: string
	unitIds?: string[]
	unitBarcodes?: string[]
	requestedQty: number
	requestedById?: string | null
	requestedByEmail?: string | null
	requestedByRole?: string
	requestedByName: string
	division: string
	officeName: string
	fundCluster: string
	requestedAt: string
	status: ReturnDeliveryStatus
	note?: string
	batchAllocations: IssuedItemLog["batchAllocations"]
	receivedAt?: string
	receivedBy?: string
	receiveRemarks?: string
}

type EndUserActionType = EndUserWorkflowAction

type PendingAction = {
	row: IssuedItemWithExpiry
	type: EndUserActionType
	label: string
}

type RowAction = {
	label: string
	icon?: ReactNode
	onClick: (target: IssuedItemWithExpiry) => void
}

function generateNotificationId() {
	return `notif-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function generateReturnDeliveryId() {
	return `ret-del-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function generateReturnDeliveryNo() {
	const year = new Date().getFullYear()
	const suffix = Date.now().toString().slice(-6)
	return `RET-${year}-${suffix}`
}

export default function Page() {
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentUserRole = extractAppRoleOrDefault(session?.user)
	const currentUserId = extractUserId(session?.user)
	const currentUserEmail = extractUserEmail(session?.user)
	const currentUserName = extractUserName(session?.user)

	const {
		value: rows,
		setValue: setEnduserRows,
		isHydrating,
	} = useGamCollectionState<IssuedItemLog[]>({
		moduleKey: "enduser-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const { setValue: setSupplyRows } = useGamCollectionState<IssuedItemLog[]>({
		moduleKey: "supply-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const { setValue: setNotifications } = useGamCollectionState<AppNotification[]>({
		moduleKey: "system-notifications",
		collectionKey: "items",
		initialValue: [],
	})
	const { value: returnDeliveries, setValue: setReturnDeliveries } = useGamCollectionState<
		ReturnDeliveryRecord[]
	>({
		moduleKey: "return-delivery-tracking",
		collectionKey: "rows",
		initialValue: [],
	})
	const { setValue: setInventoryUnits } = useGamCollectionState<InventoryUnitRecord[]>({
		moduleKey: "supply-inventory-item",
		collectionKey: "units-v1",
		initialValue: [],
	})

	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<"All" | "Issued" | "Returned">("All")
	const [expiryFilter, setExpiryFilter] = useState<"All" | ExpiryRisk>("All")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const [viewRow, setViewRow] = useState<IssuedItemWithExpiry | null>(null)
	const [pendingAction, setPendingAction] = useState<PendingAction | null>(null)
	const [actionNote, setActionNote] = useState("")
	const [actionConfirmed, setActionConfirmed] = useState(false)

	const myRows = useMemo(() => {
		if (!currentUserId && !currentUserEmail && !currentUserName) return []
		const normalizedName = normalize(currentUserName ?? "")
		const normalizedEmail = normalize(currentUserEmail ?? "")
		return rows.filter(row => {
			if (row.requestedByRole && row.requestedByRole !== "enduser") return false
			const requesterId = row.requestedById ?? ""
			const requesterEmail = normalize(row.requestedByEmail ?? "")
			const requesterName = normalize(row.requestedByName ?? "")
			if (currentUserId && requesterId === currentUserId) return true
			if (normalizedEmail && requesterEmail === normalizedEmail) return true
			return normalizedName.length > 0 && requesterName === normalizedName
		})
	}, [rows, currentUserId, currentUserEmail, currentUserName])

	const myRowsWithExpiry = useMemo<IssuedItemWithExpiry[]>(() => {
		return myRows.map(row => ({
			...ensureIssuedItemWorkflow(row),
			expirySummary: buildExpirySummary(ensureIssuedItemWorkflow(row)),
		}))
	}, [myRows])

	const filteredRows = useMemo(() => {
		return myRowsWithExpiry.filter(row => {
			const matchedStatus = statusFilter === "All" || row.status === statusFilter
			const matchedExpiry = expiryFilter === "All" || row.expirySummary.risk === expiryFilter
			const haystack =
				`${row.risNo} ${row.stockNo} ${row.description} ${row.category} ${row.barcode}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || haystack.includes(search.toLowerCase())
			return matchedStatus && matchedExpiry && matchedSearch
		})
	}, [myRowsWithExpiry, search, statusFilter, expiryFilter])

	const expiryStats = useMemo(() => {
		const activeRows = myRowsWithExpiry.filter(row => row.status === "Issued")
		return {
			expired: activeRows.filter(row => row.expirySummary.risk === "Expired").length,
			nearExpiry: activeRows.filter(row => row.expirySummary.risk === "Near Expiry").length,
		}
	}, [myRowsWithExpiry])
	const statusCounts = useMemo(
		() => ({
			all: myRowsWithExpiry.length,
			issued: myRowsWithExpiry.filter(row => row.status === "Issued").length,
			returned: myRowsWithExpiry.filter(row => row.status === "Returned").length,
		}),
		[myRowsWithExpiry]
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
		audience: AppNotification["audience"] = "supply"
	) {
		const notification: AppNotification = {
			id: generateNotificationId(),
			title,
			message,
			createdAt: new Date().toISOString(),
			audience,
			readByRoles: [],
		}
		setNotifications(prev => [notification, ...prev].slice(0, 200))
	}

	function applyEndUserAction(
		row: IssuedItemWithExpiry,
		actionType: EndUserWorkflowAction,
		note: string,
		actionAt = new Date().toISOString()
	) {
		const updateRow = (item: IssuedItemLog) =>
			item.id === row.id
				? applyIssuedItemEndUserAction(ensureIssuedItemWorkflow(item), actionType, note, actionAt)
				: ensureIssuedItemWorkflow(item)
		setEnduserRows(prev => prev.map(updateRow))
		setSupplyRows(prev => prev.map(updateRow))
	}

	function getDefaultNote(type: EndUserActionType, row: IssuedItemWithExpiry) {
		if (type === "request-return") return `Requesting return for ${row.stockNo}.`
		if (type === "request-disposal") return `Requesting disposal for expired item ${row.stockNo}.`
		if (type === "report-lost") return `Reporting ${row.stockNo} as lost.`
		return `Reporting ${row.stockNo} as damaged.`
	}

	function openActionForm(row: IssuedItemWithExpiry, type: EndUserActionType, label: string) {
		setPendingAction({ row, type, label })
		setActionNote(getDefaultNote(type, row))
		setActionConfirmed(false)
	}

	function requestReturn(row: IssuedItemWithExpiry, customNote?: string) {
		if (row.status === "Returned") {
			toast.info("This item is already returned.")
			return
		}
		if (row.expirySummary.risk === "Expired") {
			toast.info("Expired items must use Request Disposal.")
			return
		}
		if (row.endUserActionStatus === "Return Requested") {
			toast.info("Return request already submitted.")
			return
		}
		const existingDelivery = returnDeliveries.find(
			delivery =>
				delivery.issuedItemId === row.id &&
				delivery.status !== "Received by Supply" &&
				delivery.status !== "Cancelled"
		)
		if (existingDelivery) {
			toast.info(
				`Return delivery ${existingDelivery.returnNo} is already ${existingDelivery.status}.`
			)
			return
		}
		const note = customNote?.trim().length ? customNote.trim() : "End user requested item return."
		const requestedAt = new Date().toISOString()
		const deliveryRecord: ReturnDeliveryRecord = {
			id: generateReturnDeliveryId(),
			returnNo: generateReturnDeliveryNo(),
			issuedItemId: row.id,
			risNo: row.risNo,
			risRecordId: row.risRecordId,
			stockNo: row.stockNo,
			description: row.description,
			category: row.category,
			unit: row.unit,
			barcode: row.barcode,
			unitIds: row.unitIds,
			unitBarcodes: row.unitBarcodes,
			requestedQty: row.issuedQty,
			requestedById: row.requestedById,
			requestedByEmail: row.requestedByEmail,
			requestedByRole: row.requestedByRole,
			requestedByName: row.requestedByName,
			division: row.division,
			officeName: row.officeName,
			fundCluster: row.fundCluster,
			requestedAt,
			status: "In Transit",
			note,
			batchAllocations: row.batchAllocations,
		}
		setReturnDeliveries(prev => [deliveryRecord, ...prev])
		const updateRow = (item: IssuedItemLog) =>
			item.id === row.id
				? markIssuedItemReturnInTransit(
						applyIssuedItemEndUserAction(
							ensureIssuedItemWorkflow(item),
							"request-return",
							note,
							requestedAt
						)
					)
				: ensureIssuedItemWorkflow(item)
		setEnduserRows(prev => prev.map(updateRow))
		setSupplyRows(prev => prev.map(updateRow))
		if (row.unitIds && row.unitIds.length > 0) {
			setInventoryUnits(prev => moveUnitsToInTransit(prev, row.unitIds ?? [], requestedAt))
		}
		pushNotification(
			"Workflow: Return Requested",
			`${row.requestedByName} submitted return request for ${row.stockNo} (${row.risNo}). Ref ${deliveryRecord.returnNo}.`,
			"all"
		)
		toast.success("Return request sent to Supply.")
	}

	function reportLoss(row: IssuedItemWithExpiry, customNote?: string) {
		if (row.status === "Returned") {
			toast.info("This item is already returned.")
			return
		}
		const note = customNote?.trim().length ? customNote.trim() : "End user reported item as lost."
		applyEndUserAction(row, "report-lost", note)
		pushNotification(
			"Workflow: Loss Reported",
			`${row.requestedByName} reported loss of ${row.stockNo} (${row.risNo}).`,
			"all"
		)
		toast.success("Loss report sent to Supply.")
	}

	function reportDamage(row: IssuedItemWithExpiry, customNote?: string) {
		if (row.status === "Returned") {
			toast.info("This item is already returned.")
			return
		}
		const note = customNote?.trim().length
			? customNote.trim()
			: "End user reported item as damaged."
		applyEndUserAction(row, "report-damaged", note)
		pushNotification(
			"Workflow: Damage Reported",
			`${row.requestedByName} reported damage on ${row.stockNo} (${row.risNo}).`,
			"all"
		)
		toast.success("Damage report sent to Supply.")
	}

	function requestDisposal(row: IssuedItemWithExpiry, customNote?: string) {
		if (row.status === "Returned") {
			toast.info("This item is already returned.")
			return
		}
		if (row.expirySummary.risk !== "Expired") {
			toast.info("Disposal request is available for expired items.")
			return
		}
		const note = customNote?.trim().length
			? customNote.trim()
			: "End user requested disposal because item is expired."
		applyEndUserAction(row, "request-disposal", note)
		pushNotification(
			"Workflow: Disposal Requested",
			`${row.requestedByName} requested disposal for expired item ${row.stockNo} (${row.risNo}).`,
			"all"
		)
		toast.success("Disposal request sent to Supply.")
	}

	function submitPendingAction() {
		if (!pendingAction) return
		const note = actionNote.trim()
		if (note.length < 5) {
			toast.error("Please provide at least 5 characters in the form note.")
			return
		}
		if (!actionConfirmed) {
			toast.error("Please confirm the action before submitting.")
			return
		}

		if (pendingAction.type === "request-return") {
			requestReturn(pendingAction.row, note)
		} else if (pendingAction.type === "request-disposal") {
			requestDisposal(pendingAction.row, note)
		} else if (pendingAction.type === "report-lost") {
			reportLoss(pendingAction.row, note)
		} else {
			reportDamage(pendingAction.row, note)
		}

		setPendingAction(null)
		setActionNote("")
		setActionConfirmed(false)
	}

	function getActions(row: IssuedItemWithExpiry) {
		const allowedActions = getAllowedEndUserWorkflowActions(row, row.expirySummary.risk)
		const actions: RowAction[] = []
		if (allowedActions.includes("request-disposal")) {
			actions.push({
				label: "Request Disposal",
				icon: <HugeiconsIcon icon={Trash} className="h-4 w-4" />,
				onClick: target => openActionForm(target, "request-disposal", "Request Disposal"),
			})
		}

		if (allowedActions.includes("request-return")) {
			actions.push({
				label:
					row.expirySummary.risk === "Near Expiry"
						? "Request Return (Recommended)"
						: "Request Return",
				icon: <HugeiconsIcon icon={Undo02Icon} className="h-4 w-4" />,
				onClick: target =>
					openActionForm(
						target,
						"request-return",
						row.expirySummary.risk === "Near Expiry"
							? "Request Return (Recommended)"
							: "Request Return"
					),
			})
		}
		if (allowedActions.includes("report-lost")) {
			actions.push({
				label: "Report Lost",
				icon: <HugeiconsIcon icon={Alert02Icon} className="h-4 w-4" />,
				onClick: target => openActionForm(target, "report-lost", "Report Lost"),
			})
		}
		if (allowedActions.includes("report-damaged")) {
			actions.push({
				label: "Report Damaged",
				icon: <HugeiconsIcon icon={Cancel01Icon} className="h-4 w-4" />,
				onClick: target => openActionForm(target, "report-damaged", "Report Damaged"),
			})
		}

		return actions
	}

	if (isHydrating || isSessionLoading) {
		return (
			<PsmsModulePage
				title="My Issued Items"
				description="Track all items issued to you, including RIS reference, barcode, and batch details."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessRouteUrl(currentUserRole, "/enduser/my-items")) {
		return (
			<PsmsModulePage
				title="My Issued Items"
				description="Track all items issued to you, including RIS reference, barcode, and batch details."
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					Only department-user accounts can view this page.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="My Issued Items"
			description="Track all items issued to you, including RIS reference, barcode, and batch details."
		>
			<div className="space-y-4">
				<div className="bg-background rounded-lg border p-4">
					<MyItemsFilters
						search={search}
						onSearchChange={setSearch}
						statusFilter={statusFilter}
						onStatusFilterChange={setStatusFilter}
						expiryFilter={expiryFilter}
						onExpiryFilterChange={setExpiryFilter}
						expiryStats={expiryStats}
						statusCounts={statusCounts}
					/>

					<MyItemsTable rows={paginatedRows} getActions={getActions} onView={setViewRow} />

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
						<DialogTitle>Issued Item Details</DialogTitle>
						<DialogDescription>
							Review full details of the selected issued item record.
						</DialogDescription>
					</DialogHeader>

					{viewRow ? (
						<div className="grid gap-3 text-sm sm:grid-cols-2">
							<div>
								<p className="text-muted-foreground text-xs">RIS No.</p>
								<p className="font-medium">{viewRow.risNo}</p>
							</div>
							<div>
								<p className="text-muted-foreground text-xs">Stock No.</p>
								<p className="font-medium">{viewRow.stockNo}</p>
							</div>
							<div>
								<p className="text-muted-foreground text-xs">Description</p>
								<p className="font-medium">{viewRow.description}</p>
							</div>
							<div>
								<p className="text-muted-foreground text-xs">Category</p>
								<p className="font-medium">{viewRow.category}</p>
							</div>
							<div>
								<p className="text-muted-foreground text-xs">Issued Qty</p>
								<p className="font-medium">{viewRow.issuedQty}</p>
							</div>
							<div>
								<p className="text-muted-foreground text-xs">Issued At</p>
								<p className="font-medium">{new Date(viewRow.issuedAt).toLocaleString("en-PH")}</p>
							</div>
							<div>
								<p className="text-muted-foreground text-xs">Issued By</p>
								<p className="font-medium">{viewRow.issuedBy}</p>
							</div>
							<div>
								<p className="text-muted-foreground text-xs">Status</p>
								<p className="font-medium">{viewRow.status}</p>
							</div>
							<div className="sm:col-span-2">
								<p className="text-muted-foreground text-xs">Barcode</p>
								<p className="font-medium">{viewRow.barcode}</p>
							</div>
							<div className="sm:col-span-2">
								<p className="text-muted-foreground text-xs">Batch Allocations</p>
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
								<p className="text-muted-foreground text-xs">Action Guidance</p>
								<p className="font-medium">{viewRow.expirySummary.guidance}</p>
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
				open={Boolean(pendingAction)}
				onOpenChange={open => {
					if (!open) {
						setPendingAction(null)
						setActionNote("")
						setActionConfirmed(false)
					}
				}}
			>
				<DialogContent className="sm:max-w-xl">
					<DialogHeader>
						<DialogTitle>{pendingAction?.label ?? "Action Form"}</DialogTitle>
						<DialogDescription>
							Complete the form and confirm before submitting this request to Supply.
						</DialogDescription>
					</DialogHeader>

					{pendingAction ? (
						<div className="space-y-3 text-sm">
							<div className="bg-muted/30 rounded-md border p-3">
								<p className="font-medium">{pendingAction.row.description}</p>
								<p className="text-muted-foreground text-xs">
									{pendingAction.row.stockNo} · {pendingAction.row.risNo} · qty{" "}
									{pendingAction.row.issuedQty}
								</p>
							</div>

							<div>
								<label className="text-muted-foreground mb-1 block text-xs">Reason / Note</label>
								<Textarea
									value={actionNote}
									onChange={event => setActionNote(event.target.value)}
									placeholder="Provide details for this request..."
									rows={4}
								/>
							</div>

							<label className="flex items-start gap-2 text-sm">
								<input
									type="checkbox"
									checked={actionConfirmed}
									onChange={event => setActionConfirmed(event.target.checked)}
									className="mt-0.5 h-4 w-4 rounded border"
								/>
								<span>
									I confirm this request is accurate and should be sent for Supply processing.
								</span>
							</label>
						</div>
					) : null}

					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => {
								setPendingAction(null)
								setActionNote("")
								setActionConfirmed(false)
							}}
						>
							Cancel
						</Button>
						<Button type="button" onClick={submitPendingAction}>
							Submit Request
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
