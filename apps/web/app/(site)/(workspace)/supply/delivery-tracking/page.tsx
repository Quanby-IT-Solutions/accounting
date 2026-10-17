"use client"

import { useMemo, useState } from "react"
import { CheckmarkCircle02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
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
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { Textarea } from "@/core/components/ui/textarea"
import { extractAppRoleOrDefault, extractUserName } from "@/core/lib/app-access"
import { canAccessRouteUrl } from "@/core/lib/route-access"
import { authClient } from "@/services/better-auth/auth-client"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import {
	receiveReturnedUnitsToAvailable,
	syncBatchOnHandFromUnits,
	syncItemsFromUnits,
	type InventoryUnitRecord,
} from "@/features/gam/workflows/inventory-unit-tracking"
import {
	ensureIssuedItemWorkflow,
	markIssuedItemReturnReceived,
	type IssuedWorkflow,
} from "@/features/gam/workflows/issued-item-workflow"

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
	batchAllocations: Array<{
		batchNo: string
		qty: number
		expiryDate?: string
	}>
	receivedAt?: string
	receivedBy?: string
	receiveRemarks?: string
}

type IssuedItemLog = {
	id: string
	category: string
	status: "Issued" | "Returned"
	endUserActionStatus?:
		| "Return Requested"
		| "Disposal Requested"
		| "Loss Reported"
		| "Damage Reported"
	endUserActionAt?: string
	endUserActionNote?: string
	unitIds?: string[]
	unitBarcodes?: string[]
	workflow?: Partial<IssuedWorkflow> | null
}

type InventoryItem = {
	id: string
	itemCode: string
	description: string
	category: string
	uom: string
	fundCluster: string
	officeWarehouse: string
	unitCost: number
	quantity: number
	minStock: number
	stockStatus: string
	lifecycleStatus: string
	createdAt: string
	updatedAt: string
}

type BatchRow = {
	id: string
	itemCode: string
	itemName: string
	category: string
	batchNo: string
	mfgDate: string
	expiryDate: string | null
	onHand: number
	warehouse: string
	status: string
}

type AppNotification = {
	id: string
	title: string
	message: string
	createdAt: string
	audience: "all" | "supply" | "enduser"
	readByRoles: string[]
}

function generateNotificationId() {
	return `notif-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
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

function statusClassName(status: ReturnDeliveryStatus) {
	if (status === "In Transit")
		return "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
	if (status === "Received by Supply")
		return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
	return "bg-slate-100 dark:bg-muted/65 text-slate-700 dark:text-slate-300"
}

function computeBatchStatus(expiryDate: string | null) {
	if (!expiryDate) return "Healthy"
	const days = Math.floor((new Date(expiryDate).getTime() - Date.now()) / 86400000)
	if (days < 0) return "Expired"
	if (days <= 30) return "Near Expiry"
	return "Healthy"
}

export default function Page() {
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const currentUserName = extractUserName(session?.user) ?? "Supply Officer"

	const {
		value: rows,
		setValue: setReturnRows,
		isHydrating,
	} = useGamCollectionState<ReturnDeliveryRecord[]>({
		moduleKey: "return-delivery-tracking",
		collectionKey: "rows",
		initialValue: [],
	})
	const { value: supplyIssuedRows, setValue: setSupplyIssuedRows } = useGamCollectionState<
		IssuedItemLog[]
	>({
		moduleKey: "supply-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const { setValue: setEnduserIssuedRows } = useGamCollectionState<IssuedItemLog[]>({
		moduleKey: "enduser-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const { setValue: setNotifications } = useGamCollectionState<AppNotification[]>({
		moduleKey: "system-notifications",
		collectionKey: "items",
		initialValue: [],
	})
	const { setValue: setInventoryUnits } = useGamCollectionState<InventoryUnitRecord[]>({
		moduleKey: "supply-inventory-item",
		collectionKey: "units-v1",
		initialValue: [],
	})
	const { setValue: setInventoryItems } = useGamCollectionState<InventoryItem[]>({
		moduleKey: "supply-inventory-item",
		collectionKey: "items-v3",
		initialValue: [],
	})
	const { setValue: setBatchLots } = useGamCollectionState<BatchRow[]>({
		moduleKey: "supply-batch-expiry-monitoring",
		collectionKey: "batches",
		initialValue: [],
	})

	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<ReturnDeliveryStatus>("In Transit")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const [viewRow, setViewRow] = useState<ReturnDeliveryRecord | null>(null)
	const [receiveTarget, setReceiveTarget] = useState<ReturnDeliveryRecord | null>(null)
	const [receiveRemarks, setReceiveRemarks] = useState("")
	const [receiveConfirmed, setReceiveConfirmed] = useState(false)

	const filteredRows = useMemo(() => {
		return rows.filter(row => {
			const haystack =
				`${row.returnNo} ${row.risNo} ${row.stockNo} ${row.description} ${row.requestedByName}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || haystack.includes(search.toLowerCase())
			return row.status === statusFilter && matchedSearch
		})
	}, [rows, search, statusFilter])

	const inTransitCount = useMemo(
		() => rows.filter(row => row.status === "In Transit").length,
		[rows]
	)
	const receivedCount = useMemo(
		() => rows.filter(row => row.status === "Received by Supply").length,
		[rows]
	)
	const cancelledCount = useMemo(
		() => rows.filter(row => row.status === "Cancelled").length,
		[rows]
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
		setNotifications(prev => [notification, ...prev].slice(0, 200))
	}

	function openReceiveModal(row: ReturnDeliveryRecord) {
		if (row.status !== "In Transit") {
			toast.info("Only in-transit returns can be received.")
			return
		}
		setReceiveTarget(row)
		setReceiveRemarks(`Received by ${currentUserName}. Item verified and accepted.`)
		setReceiveConfirmed(false)
	}

	function receiveItem() {
		if (!receiveTarget) return
		const remarks = receiveRemarks.trim()
		if (remarks.length < 5) {
			toast.error("Please provide at least 5 characters for receiving remarks.")
			return
		}
		if (!receiveConfirmed) {
			toast.error("Please confirm receiving before submitting.")
			return
		}

		const nowIso = new Date().toISOString()
		setReturnRows(prev =>
			prev.map(row =>
				row.id === receiveTarget.id
					? {
							...row,
							status: "Received by Supply",
							receivedAt: nowIso,
							receivedBy: currentUserName,
							receiveRemarks: remarks,
						}
					: row
			)
		)

		const syncIssuedRow = (item: IssuedItemLog) =>
			item.id === receiveTarget.issuedItemId
				? markIssuedItemReturnReceived(
						ensureIssuedItemWorkflow(item),
						`Received by Supply (${receiveTarget.returnNo}). ${remarks}`,
						nowIso
					)
				: ensureIssuedItemWorkflow(item)

		setSupplyIssuedRows(prev => prev.map(syncIssuedRow))
		setEnduserIssuedRows(prev => prev.map(syncIssuedRow))
		const targetUnitIds =
			(receiveTarget.unitIds && receiveTarget.unitIds.length > 0
				? receiveTarget.unitIds
				: supplyIssuedRows.find(row => row.id === receiveTarget.issuedItemId)?.unitIds) ?? []
		if (targetUnitIds.length > 0) {
			setInventoryUnits(prevUnits => {
				const nextUnits = receiveReturnedUnitsToAvailable(prevUnits, targetUnitIds, nowIso)
				setInventoryItems(prevItems => syncItemsFromUnits(prevItems, nextUnits))
				setBatchLots(prevBatches =>
					syncBatchOnHandFromUnits(prevBatches, nextUnits).map(batch => ({
						...batch,
						status: batch.onHand <= 0 ? "Depleted" : computeBatchStatus(batch.expiryDate),
					}))
				)
				return nextUnits
			})
		}

		pushNotification(
			"Returned Item Received",
			`${currentUserName} received ${receiveTarget.stockNo} from ${receiveTarget.requestedByName}. Ref: ${receiveTarget.returnNo}.`,
			"all"
		)

		toast.success("Returned item received and posted.")
		setReceiveTarget(null)
		setReceiveRemarks("")
		setReceiveConfirmed(false)
	}

	if (isHydrating || isSessionLoading) {
		return (
			<PsmsModulePage
				title="Return Delivery Tracking"
				description="Track end-user item returns in transit and receive them into supply custody."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessRouteUrl(currentRole, "/supply/delivery-tracking")) {
		return (
			<PsmsModulePage
				title="Return Delivery Tracking"
				description="Track end-user item returns in transit and receive them into supply custody."
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					Only supply-property and system-admin accounts can view this page.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Return Delivery Tracking"
			description="Track end-user item returns in transit and receive them into supply custody."
		>
			<div className="space-y-4">
				<div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
					{inTransitCount} return delivery record(s) currently in transit.
				</div>

				<div className="bg-background rounded-lg border p-4">
					<div>
						<StepperTabs
							value={statusFilter}
							onValueChange={value => setStatusFilter(value as ReturnDeliveryStatus)}
							items={[
								{ value: "In Transit", label: "In Transit", count: inTransitCount },
								{ value: "Received by Supply", label: "Received", count: receivedCount },
								{ value: "Cancelled", label: "Cancelled", count: cancelledCount },
							]}
						/>
					</div>
					<div className="mt-3 grid gap-2 md:grid-cols-4">
						<input
							value={search}
							onChange={event => setSearch(event.target.value)}
							placeholder="Search return ref, RIS, stock no, description, requester"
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
									<th className="px-3 py-2 text-left">Return Ref</th>
									<th className="px-3 py-2 text-left">Requester</th>
									<th className="px-3 py-2 text-left">Item</th>
									<th className="px-3 py-2 text-right">Qty</th>
									<th className="px-3 py-2 text-left">Requested At</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Note</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRows.length === 0 && (
									<tr>
										<td colSpan={8} className="text-muted-foreground px-3 py-8 text-center text-sm">
											No return deliveries found.
										</td>
									</tr>
								)}
								{paginatedRows.map(row => {
									const rowActions =
										row.status === "In Transit"
											? [
													{
														label: "Receive Item",
														icon: (
															<HugeiconsIcon icon={CheckmarkCircle02Icon} className="h-4 w-4" />
														),
														onClick: (target: ReturnDeliveryRecord) => openReceiveModal(target),
													},
												]
											: []
									return (
										<tr key={row.id} className="border-b align-top">
											<td className="px-3 py-2">
												<p className="font-medium">{row.returnNo}</p>
												<p className="text-muted-foreground text-xs">{row.risNo}</p>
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
													{row.stockNo} · {row.barcode}
												</p>
											</td>
											<td className="px-3 py-2 text-right font-medium">{row.requestedQty}</td>
											<td className="text-muted-foreground px-3 py-2 text-xs">
												{formatDateTime(row.requestedAt)}
											</td>
											<td className="px-3 py-2">
												<span
													className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${statusClassName(row.status)}`}
												>
													{row.status}
												</span>
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs">
												{row.receivedAt
													? `Received ${formatDateTime(row.receivedAt)} by ${row.receivedBy ?? "Supply"}`
													: (row.note ?? "Pending receiving.")}
											</td>
											<td className="px-3 py-2">
												<DataTableRowActions
													row={row}
													onView={setViewRow}
													customActions={rowActions}
												/>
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
						<DialogTitle>Return Delivery Details</DialogTitle>
						<DialogDescription>
							Review full tracking details before receiving or auditing the return.
						</DialogDescription>
					</DialogHeader>
					{viewRow ? (
						<div className="grid gap-3 text-sm sm:grid-cols-2">
							<div>
								<p className="text-muted-foreground text-xs">Return Ref</p>
								<p className="font-medium">{viewRow.returnNo}</p>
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
								<p className="text-muted-foreground text-xs">RIS No.</p>
								<p className="font-medium">{viewRow.risNo}</p>
							</div>
							<div>
								<p className="text-muted-foreground text-xs">Stock No.</p>
								<p className="font-medium">{viewRow.stockNo}</p>
							</div>
							<div>
								<p className="text-muted-foreground text-xs">Requested Qty</p>
								<p className="font-medium">{viewRow.requestedQty}</p>
							</div>
							<div className="sm:col-span-2">
								<p className="text-muted-foreground text-xs">Item</p>
								<p className="font-medium">{viewRow.description}</p>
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
								<p className="text-muted-foreground text-xs">Receiving Details</p>
								<p className="font-medium">
									{viewRow.receivedAt
										? `${formatDateTime(viewRow.receivedAt)} · ${viewRow.receivedBy ?? "Supply"}`
										: "Pending supply receiving"}
								</p>
								{viewRow.receiveRemarks ? (
									<p className="text-muted-foreground mt-1 text-xs">{viewRow.receiveRemarks}</p>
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
				open={Boolean(receiveTarget)}
				onOpenChange={open => {
					if (!open) {
						setReceiveTarget(null)
						setReceiveRemarks("")
						setReceiveConfirmed(false)
					}
				}}
			>
				<DialogContent className="sm:max-w-xl">
					<DialogHeader>
						<DialogTitle>Receive Returned Item</DialogTitle>
						<DialogDescription>
							Confirm physical receipt to complete return delivery and mark item as returned.
						</DialogDescription>
					</DialogHeader>

					{receiveTarget ? (
						<div className="space-y-3 text-sm">
							<div className="bg-muted/30 rounded-md border p-3">
								<p className="font-medium">{receiveTarget.description}</p>
								<p className="text-muted-foreground text-xs">
									{receiveTarget.returnNo} · {receiveTarget.risNo} · qty{" "}
									{receiveTarget.requestedQty}
								</p>
								<p className="text-muted-foreground text-xs">
									From: {receiveTarget.requestedByName}
								</p>
							</div>

							<div>
								<p className="text-muted-foreground mb-1 text-xs">Receiving Remarks</p>
								<Textarea
									value={receiveRemarks}
									onChange={event => setReceiveRemarks(event.target.value)}
									rows={4}
									placeholder="Include condition check, qty confirmation, and receiving note."
								/>
							</div>

							<label className="text-muted-foreground flex cursor-pointer items-start gap-2 rounded-md border p-3 text-xs">
								<input
									type="checkbox"
									checked={receiveConfirmed}
									onChange={event => setReceiveConfirmed(event.target.checked)}
									className="mt-0.5"
								/>
								<span>
									I confirm the returned item was physically received and details are accurate.
								</span>
							</label>
						</div>
					) : null}

					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => {
								setReceiveTarget(null)
								setReceiveRemarks("")
								setReceiveConfirmed(false)
							}}
						>
							Cancel
						</Button>
						<Button type="button" onClick={receiveItem}>
							Receive Item
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
