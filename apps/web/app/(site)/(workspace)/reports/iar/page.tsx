"use client"

import { useCallback, useMemo, useState } from "react"
import Link from "next/link"
import { toast } from "sonner"

import { extractAppRoleOrDefault, extractUserId } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import {
	useActOnDocumentApprovalMutation,
	useSubmitDocumentApprovalMutation,
} from "@/features/approvals/api/use-document-approvals"
import {
	GamReportWorkbench,
	type GamField,
	type GamRow,
	type GamStatus,
} from "@/features/gam/components/gam-report-workbench"
import { IarPreview } from "@/features/gam/components/iar-preview"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import { newReportConfigs } from "@/features/gam/config/new-report-config"
import {
	useCreateInspectionAndAcceptanceReportMutation,
	useDeleteInspectionAndAcceptanceReportMutation,
	useInspectionAndAcceptanceReportsQuery,
	useUpdateInspectionAndAcceptanceReportMutation,
} from "@/features/gam/inspection-and-acceptance-reports/api/use-inspection-and-acceptance-reports"
import { usePurchaseRequestsQuery } from "@/features/gam/purchase-request/api/use-purchase-request"

// ─── Inventory types (must stay in sync with supply/inventory-item/page.tsx) ──

type ItemCategory = "Supplies/Materials" | "Semi-Expendable" | "PPE"
type StockStatus = "In Stock" | "Low Stock" | "Out of Stock"
type LifecycleStatus = "Active" | "Unserviceable" | "Lost" | "Damaged" | "Transferred" | "Disposed"

type InventoryItem = {
	id: string
	itemCode: string
	description: string
	category: ItemCategory
	uom: string
	fundCluster: string
	officeWarehouse: string
	unitCost: number
	quantity: number
	minStock: number
	stockStatus: StockStatus
	lifecycleStatus: LifecycleStatus
	accountableOfficer?: string
	officeAssignment?: string
	propertyDocRef?: string
	createdAt: string
	updatedAt: string
}

type StockMovement = {
	id: string
	date: string
	itemId: string
	itemCode: string
	description: string
	documentType:
		| "IAR"
		| "RIS"
		| "ICS"
		| "PAR"
		| "Adjustment"
		| "Return"
		| "Transfer"
		| "PhysicalCount"
	quantity: number
	referenceDoc: string
	enteredBy: string
	qtyBefore: number
	qtyAfter: number
	remarks?: string
}

// ─── Modal types ──────────────────────────────────────────────────────────────

type IarItemToPost = {
	stockNo: string
	description: string
	unit: string
	quantity: number
	unitCost: number
	totalAmount: number
	category: ItemCategory
	remarks: string
	existingItemId?: string
	existingQty?: number
}

// ─── Post to Inventory Modal ──────────────────────────────────────────────────

function PostToInventoryModal({
	iarNo,
	itemCount,
	items,
	onConfirm,
	onCancel,
}: {
	iarNo: string
	itemCount: number
	items: IarItemToPost[]
	onConfirm: (items: IarItemToPost[]) => void
	onCancel: () => void
}) {
	const [editItems, setEditItems] = useState<IarItemToPost[]>(items)

	const updateCategory = (index: number, category: ItemCategory) => {
		setEditItems(prev => prev.map((item, i) => (i === index ? { ...item, category } : item)))
	}

	const hasItems = editItems.length > 0

	return (
		<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
			<div className="bg-background flex max-h-[90vh] w-full max-w-2xl flex-col rounded-lg shadow-xl">
				{/* Header */}
				<div className="flex items-start justify-between border-b px-5 py-4">
					<div>
						<p className="dark:text-foreground font-semibold text-slate-900">Post to Inventory</p>
						<p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
							IAR: <span className="font-medium text-slate-700 dark:text-slate-300">{iarNo}</span>
							{" · "}
							{itemCount} accepted item{itemCount !== 1 ? "s" : ""} will be posted
						</p>
					</div>
					<button
						onClick={onCancel}
						className="mt-0.5 text-xl leading-none text-slate-400 hover:text-slate-700 dark:hover:text-slate-300"
						aria-label="Close"
					>
						&times;
					</button>
				</div>

				{/* Body */}
				<div className="flex-1 space-y-3 overflow-y-auto p-5">
					<div className="rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300">
						<p className="font-medium">Review before posting</p>
						<p className="mt-0.5 text-xs leading-relaxed">
							Each item below will be added to the Inventory page. Select the correct
							<strong> category</strong> — this determines which documents (RIS, ICS, PAR) apply to
							the item later. Items already in inventory will have their stock quantity{" "}
							<em>increased</em>.
						</p>
					</div>

					{editItems.map((item, index) => (
						<div
							key={index}
							className={`rounded-md border p-3 text-sm ${
								item.existingItemId
									? "border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40"
									: "bg-muted dark:border-border border-slate-200"
							}`}
						>
							<div className="flex items-start justify-between gap-3">
								<div className="min-w-0 flex-1">
									<p className="dark:text-foreground truncate font-medium text-slate-800">
										{item.description || "(no description)"}
									</p>
									<p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
										Stock No: <span className="font-mono">{item.stockNo || "—"}</span>
										{" · "}
										{item.quantity} {item.unit || "pc"}
										{" · "}₱{item.unitCost.toLocaleString("en-PH", { minimumFractionDigits: 2 })}
										/unit
									</p>
									{item.existingItemId && (
										<p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
											Already in inventory (current qty: <strong>{item.existingQty}</strong>).
											Posting will add <strong>+{item.quantity}</strong> to existing stock.
										</p>
									)}
								</div>
								<div className="flex-shrink-0">
									<label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
										Category
									</label>
									<select
										value={item.category}
										onChange={e => updateCategory(index, e.target.value as ItemCategory)}
										className="bg-background dark:border-border rounded border border-slate-300 px-2 py-1.5 text-xs"
									>
										<option value="Supplies/Materials">Supplies / Materials</option>
										<option value="Semi-Expendable">Semi-Expendable</option>
										<option value="PPE">PPE</option>
									</select>
								</div>
							</div>
						</div>
					))}

					{!hasItems && (
						<div className="bg-muted dark:border-border rounded-md border border-slate-200 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
							No items with descriptions found in this IAR.
						</div>
					)}
				</div>

				{/* Footer */}
				<div className="bg-muted flex items-center justify-between border-t px-5 py-4">
					<Link
						href="/supply/inventory-item"
						className="text-xs text-slate-500 underline hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-300"
					>
						View Inventory page
					</Link>
					<div className="flex gap-3">
						<button
							onClick={onCancel}
							className="dark:border-border dark:hover:bg-muted/65 rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-300"
						>
							Cancel
						</button>
						<button
							onClick={() => onConfirm(editItems)}
							disabled={!hasItems}
							className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
						>
							Post {editItems.length} item{editItems.length !== 1 ? "s" : ""} to Inventory
						</button>
					</div>
				</div>
			</div>
		</div>
	)
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function normalizeStatus(status: string): GamStatus {
	if (status === "Approved") return "Approved"
	if (status === "Submitted") return "Submitted"
	if (status === "Closed") return "Closed"
	if (status === "Returned") return "Returned"
	if (status === "Cancelled") return "Cancelled"
	return "Draft"
}

function summarizeItems(tableRows: Record<string, string>[] | undefined) {
	const rows = (tableRows ?? []).filter(row => (row.description ?? "").trim().length > 0)
	const itemName = rows
		.map(row => row.description?.trim())
		.filter(Boolean)
		.join("; ")
	const acceptedQty = rows
		.reduce((sum, row) => sum + (Number(row.quantity || "0") || 0), 0)
		.toString()
	return {
		itemName,
		acceptedQty: acceptedQty !== "0" ? acceptedQty : "",
	}
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function Page() {
	const baseConfig = newReportConfigs["iar"]
	const { data: session } = authClient.useSession()
	const userRole = extractAppRoleOrDefault(session?.user)
	const userId = extractUserId(session?.user) ?? undefined
	const iarQuery = useInspectionAndAcceptanceReportsQuery()
	const purchaseRequestsQuery = usePurchaseRequestsQuery()
	const createMutation = useCreateInspectionAndAcceptanceReportMutation()
	const updateMutation = useUpdateInspectionAndAcceptanceReportMutation()
	const deleteMutation = useDeleteInspectionAndAcceptanceReportMutation()
	const submitApprovalMutation = useSubmitDocumentApprovalMutation()
	const actApprovalMutation = useActOnDocumentApprovalMutation()

	// ── Shared inventory state — same keys as supply/inventory-item/page.tsx ──
	const { value: inventoryItems, setValue: setInventoryItems } = useGamCollectionState<
		InventoryItem[]
	>({
		moduleKey: "supply-inventory-item",
		collectionKey: "items-v3",
		initialValue: [],
	})
	const { value: inventoryMovements, setValue: setInventoryMovements } = useGamCollectionState<
		StockMovement[]
	>({
		moduleKey: "supply-inventory-item",
		collectionKey: "movements-v3",
		initialValue: [],
	})

	// ── Modal state ───────────────────────────────────────────────────────────
	const [postingModal, setPostingModal] = useState<{
		iarNo: string
		fundCluster: string
		officeWarehouse: string
		items: IarItemToPost[]
	} | null>(null)

	// ── Derive which IARs have already been posted (have IAR movements) ───────
	const postedIarNos = useMemo(() => {
		return new Set(
			inventoryMovements.filter(m => m.documentType === "IAR").map(m => m.referenceDoc)
		)
	}, [inventoryMovements])

	// ── Open post modal ───────────────────────────────────────────────────────
	const openPostModal = useCallback(
		(
			iarNo: string,
			fundCluster: string,
			officeWarehouse: string,
			tableRows: Record<string, string>[]
		) => {
			const itemsToPost: IarItemToPost[] = tableRows
				.filter(row => (row.description ?? "").trim().length > 0)
				.map(row => {
					const qty = Number(row.quantity || "0") || 0
					const unitCost = Number(row.unitCost || "0") || 0
					const stockNo = (row.stockNo ?? "").trim()
					const existing = stockNo
						? inventoryItems.find(item => item.itemCode === stockNo)
						: undefined
					return {
						stockNo,
						description: row.description ?? "",
						unit: row.unit ?? "",
						quantity: qty,
						unitCost,
						totalAmount: Number(row.totalAmount || "0") || qty * unitCost,
						category: "Supplies/Materials" as ItemCategory,
						remarks: row.remarks ?? "",
						existingItemId: existing?.id,
						existingQty: existing?.quantity,
					}
				})

			if (itemsToPost.length === 0) return
			setPostingModal({ iarNo, fundCluster, officeWarehouse, items: itemsToPost })
		},
		[inventoryItems]
	)

	// ── Confirm posting ───────────────────────────────────────────────────────
	const confirmPostToInventory = useCallback(
		(confirmedItems: IarItemToPost[]) => {
			if (!postingModal) return
			const today = new Date().toISOString().slice(0, 10)
			const { iarNo, fundCluster, officeWarehouse } = postingModal
			const baseCount = inventoryItems.length
			let newItems = [...inventoryItems]
			const newMovements: StockMovement[] = []
			let newItemCount = 0

			confirmedItems.forEach((item, idx) => {
				const ts = Date.now()
				if (item.existingItemId) {
					// Add stock to existing item
					newItems = newItems.map(existing => {
						if (existing.id !== item.existingItemId) return existing
						const newQty = existing.quantity + item.quantity
						const stockStatus: StockStatus =
							newQty <= 0 ? "Out of Stock" : newQty <= existing.minStock ? "Low Stock" : "In Stock"
						newMovements.push({
							id: `MOV-IAR-${ts}-${idx}`,
							date: today,
							itemId: existing.id,
							itemCode: existing.itemCode,
							description: existing.description,
							documentType: "IAR",
							quantity: item.quantity,
							referenceDoc: iarNo,
							enteredBy: "inspection.officer",
							qtyBefore: existing.quantity,
							qtyAfter: newQty,
							remarks: `Restocked from ${iarNo}`,
						})
						return { ...existing, quantity: newQty, stockStatus, updatedAt: today }
					})
				} else {
					// Create new inventory item
					const newId = `ITEM-${String(baseCount + newItemCount + 1).padStart(4, "0")}`
					newItemCount++
					const stockStatus: StockStatus = item.quantity <= 0 ? "Out of Stock" : "In Stock"
					const newItem: InventoryItem = {
						id: newId,
						itemCode: item.stockNo || newId,
						description: item.description,
						category: item.category,
						uom: item.unit || "pc",
						fundCluster,
						officeWarehouse,
						unitCost: item.unitCost,
						quantity: item.quantity,
						minStock: 0,
						stockStatus,
						lifecycleStatus: "Active",
						createdAt: today,
						updatedAt: today,
					}
					newItems = [...newItems, newItem]
					newMovements.push({
						id: `MOV-IAR-${ts}-${idx}`,
						date: today,
						itemId: newId,
						itemCode: newItem.itemCode,
						description: newItem.description,
						documentType: "IAR",
						quantity: item.quantity,
						referenceDoc: iarNo,
						enteredBy: "inspection.officer",
						qtyBefore: 0,
						qtyAfter: item.quantity,
						remarks: `Initial stock from ${iarNo}`,
					})
				}
			})

			setInventoryItems(newItems)
			setInventoryMovements(prev => [...prev, ...newMovements])
			setPostingModal(null)
		},
		[postingModal, inventoryItems, setInventoryItems, setInventoryMovements]
	)

	// ── Purchase request helpers ───────────────────────────────────────────────
	const purchaseRequestOptions = useMemo(() => {
		const list = purchaseRequestsQuery.data ?? []
		return Array.from(
			new Set(list.map(row => row.prNo).filter((value): value is string => Boolean(value)))
		)
	}, [purchaseRequestsQuery.data])

	const purchaseRequestMap = useMemo(() => {
		const list = purchaseRequestsQuery.data ?? []
		return new Map(list.map(row => [row.prNo, row]))
	}, [purchaseRequestsQuery.data])

	const fields = useMemo<GamField[]>(() => {
		return baseConfig.fields.map(field => {
			if (field.id !== "purchaseRequestRef") return field
			return { ...field, options: purchaseRequestOptions }
		})
	}, [baseConfig.fields, purchaseRequestOptions])

	const rows = useMemo<GamRow[]>(() => {
		const list = iarQuery.data ?? []
		return list.map(row => ({
			id: row.iarNo,
			values: {
				iarNo: row.iarNo,
				purchaseRequestRef: row.purchaseRequestRef ?? "",
				poNo: row.poNo,
				supplier: row.supplier,
				deliveryDate: row.deliveryDate ? row.deliveryDate.slice(0, 10) : "",
				itemName: row.itemName,
				acceptedQty: row.acceptedQty,
				rejectedQty: row.rejectedQty,
				batchNo: row.batchNo ?? "",
				manufacturingDate: row.manufacturingDate ? row.manufacturingDate.slice(0, 10) : "",
				expiryDate: row.expiryDate ? row.expiryDate.slice(0, 10) : "",
				warehouseLocation: row.warehouseLocation ?? "",
				inspectionRemarks: row.inspectionRemarks ?? "",
			},
			tableRows:
				row.items && row.items.length > 0
					? row.items.map(item => ({
							stockNo: item.stockNo ?? "",
							description: item.description ?? "",
							unit: item.unit ?? "",
							quantity: item.quantity ?? "",
							unitCost: item.unitCost ?? "",
							totalAmount: item.totalAmount ?? "",
							remarks: item.remarks ?? "",
						}))
					: (purchaseRequestMap.get(row.purchaseRequestRef ?? "")?.items ?? []).map(item => ({
							stockNo: item.stockNo ?? "",
							description: item.description ?? "",
							unit: item.unit ?? "",
							quantity: String(item.quantity ?? ""),
							unitCost: String(item.unitCost ?? ""),
							totalAmount: String(item.totalCost ?? ""),
							remarks: item.remarks ?? "",
						})),
			status: normalizeStatus(row.status),
			note: row.purchaseRequestRef ? `PR Ref: ${row.purchaseRequestRef}` : undefined,
			updatedAt: row.updatedAt,
			updatedBy: "inspection.officer",
		}))
	}, [iarQuery.data, purchaseRequestMap])

	const findBackendId = (iarNo: string) => {
		return (iarQuery.data ?? []).find(row => row.iarNo === iarNo)?.id
	}

	return (
		<>
			{/* Post to Inventory modal */}
			{postingModal && (
				<PostToInventoryModal
					iarNo={postingModal.iarNo}
					itemCount={postingModal.items.length}
					items={postingModal.items}
					onConfirm={confirmedItems => confirmPostToInventory(confirmedItems)}
					onCancel={() => setPostingModal(null)}
				/>
			)}

			<GamReportWorkbench
				{...baseConfig}
				fields={fields}
				rows={rows}
				isLoading={iarQuery.isLoading || purchaseRequestsQuery.isLoading}
				onCreate={async data => {
					try {
						const summary = summarizeItems(data.tableRows)
						await createMutation.mutateAsync({
							iarNo: data.values.iarNo ?? "",
							purchaseRequestRef: data.values.purchaseRequestRef ?? "",
							poNo: data.values.poNo ?? "",
							supplier: data.values.supplier ?? "",
							deliveryDate: data.values.deliveryDate ?? "",
							itemName: summary.itemName || data.values.itemName || "",
							acceptedQty: summary.acceptedQty || data.values.acceptedQty || "0",
							rejectedQty: data.values.rejectedQty ?? "0",
							batchNo: data.values.batchNo ?? "",
							manufacturingDate: data.values.manufacturingDate ?? "",
							expiryDate: data.values.expiryDate ?? "",
							warehouseLocation: data.values.warehouseLocation ?? "",
							inspectionRemarks: data.values.inspectionRemarks ?? "",
							status: data.status ?? "Draft",
							items: (data.tableRows ?? []).map(row => ({
								stockNo: row.stockNo ?? "",
								description: row.description ?? "",
								unit: row.unit ?? "",
								quantity: row.quantity ?? "0",
								unitCost: row.unitCost ?? "0",
								totalAmount: row.totalAmount ?? "0",
								remarks: row.remarks ?? "",
							})),
						})
						return true
					} catch (err) {
						const msg = err instanceof Error ? err.message : "Failed to save IAR."
						return msg
					}
				}}
				onUpdate={async (iarNo, data) => {
					const backendId = findBackendId(iarNo)
					if (!backendId) return false
					try {
						const summary = summarizeItems(data.tableRows)
						await updateMutation.mutateAsync({
							id: backendId,
							payload: {
								iarNo: data.values.iarNo ?? "",
								purchaseRequestRef: data.values.purchaseRequestRef ?? "",
								poNo: data.values.poNo ?? "",
								supplier: data.values.supplier ?? "",
								deliveryDate: data.values.deliveryDate ?? "",
								itemName: summary.itemName || data.values.itemName || "",
								acceptedQty: summary.acceptedQty || data.values.acceptedQty || "0",
								rejectedQty: data.values.rejectedQty ?? "0",
								batchNo: data.values.batchNo ?? "",
								manufacturingDate: data.values.manufacturingDate ?? "",
								expiryDate: data.values.expiryDate ?? "",
								warehouseLocation: data.values.warehouseLocation ?? "",
								inspectionRemarks: data.values.inspectionRemarks ?? "",
								status: data.status ?? "Draft",
								items: (data.tableRows ?? []).map(row => ({
									stockNo: row.stockNo ?? "",
									description: row.description ?? "",
									unit: row.unit ?? "",
									quantity: row.quantity ?? "0",
									unitCost: row.unitCost ?? "0",
									totalAmount: row.totalAmount ?? "0",
									remarks: row.remarks ?? "",
								})),
							},
						})
						return true
					} catch (err) {
						const msg = err instanceof Error ? err.message : "Failed to save IAR."
						return msg
					}
				}}
				onDelete={async iarNo => {
					const backendId = findBackendId(iarNo)
					if (!backendId) return
					await deleteMutation.mutateAsync(backendId)
				}}
				onStatusChange={async (iarNo, status, note) => {
					const backendId = findBackendId(iarNo)
					if (!backendId) return
					try {
						let nextStatus = status

						if (status === "Submitted") {
							const summary = await submitApprovalMutation.mutateAsync({
								documentType: "IAR",
								documentNo: iarNo,
								documentPk: iarNo,
								submittedById: userId,
							})
							nextStatus = summary.status === "Approved" ? "Approved" : "Submitted"
						} else if (status === "Approved") {
							const summary = await actApprovalMutation.mutateAsync({
								documentType: "IAR",
								documentNo: iarNo,
								action: "approve",
								actorRole: userRole as never,
								actorUserId: userId,
							})
							nextStatus = summary.status === "Approved" ? "Approved" : "Submitted"
						} else if (status === "Returned") {
							await actApprovalMutation.mutateAsync({
								documentType: "IAR",
								documentNo: iarNo,
								action: "return",
								actorRole: userRole as never,
								actorUserId: userId,
								remarks: note,
							})
						}

						await updateMutation.mutateAsync({
							id: backendId,
							payload: { status: nextStatus, inspectionRemarks: note },
						})
					} catch (error) {
						toast.error(error instanceof Error ? error.message : "Failed to change IAR status.")
					}
				}}
				onGenerateId={index => `IAR-${new Date().getFullYear()}-${String(index).padStart(4, "0")}`}
				onFieldChange={({ fieldId, value, form }) => {
					if (fieldId !== "purchaseRequestRef") return
					const selected = purchaseRequestMap.get(value)
					if (!selected) return
					const items = selected.items ?? []
					const combinedDescription = items
						.map(item => item.description)
						.filter(Boolean)
						.join("; ")
					const totalQuantity = items
						.reduce((sum, item) => sum + (Number(item.quantity || "0") || 0), 0)
						.toString()
					const tableRows = items.map(item => ({
						stockNo: item.stockNo ?? "",
						description: item.description ?? "",
						unit: item.unit ?? "",
						quantity: String(item.quantity ?? ""),
						unitCost: String(item.unitCost ?? ""),
						totalAmount: String(item.totalCost ?? ""),
						remarks: item.remarks ?? "",
					}))
					return {
						formPatch: {
							itemName: combinedDescription || form.itemName || "",
							acceptedQty: totalQuantity !== "0" ? totalQuantity : form.acceptedQty || "",
							poNo: form.poNo || selected.prNo,
							supplier: form.supplier || "TBD Supplier",
							deliveryDate: form.deliveryDate || new Date().toISOString().slice(0, 10),
						},
						tableRows,
					}
				}}
				renderPreview={({ form, tableRows, editingRowId }) => {
					const selected = purchaseRequestMap.get(form.purchaseRequestRef ?? "")

					// ── Resolve current row status for Post to Inventory banner ──
					const currentRow = rows.find(r => r.id === editingRowId)
					const isApproved = currentRow?.status === "Approved"
					const iarNo = form.iarNo ?? editingRowId ?? ""
					const alreadyPosted = iarNo ? postedIarNos.has(iarNo) : false
					const validItems = (tableRows ?? []).filter(r => (r.description ?? "").trim().length > 0)
					const fundCluster = selected?.fundCluster ?? ""
					const officeWarehouse = form.warehouseLocation ?? selected?.officeSection ?? ""

					// ── Build preview items ────────────────────────────────────
					const items = (tableRows ?? []).map(row => ({
						stockNo: row.stockNo ?? "",
						description: row.description ?? "",
						unit: row.unit ?? "",
						quantity: row.quantity ?? "",
						unitCost: row.unitCost ?? "",
						totalAmount: row.totalAmount ?? "",
					}))
					if (items.length === 0 && (form.itemName || form.acceptedQty)) {
						items.push({
							stockNo: "",
							description: form.itemName ?? "",
							unit: "",
							quantity: form.acceptedQty ?? "",
							unitCost: "",
							totalAmount: "",
						})
					}

					return (
						<div className="space-y-3">
							{/* ── Post to Inventory banner ───────────────────── */}
							{isApproved && (
								<div
									className={`flex items-center justify-between gap-3 rounded-lg border p-3 text-sm ${
										alreadyPosted
											? "border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-950/40"
											: "border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-950/40"
									}`}
								>
									{alreadyPosted ? (
										<>
											<div className="flex items-center gap-2 text-green-800 dark:text-green-300">
												<span className="text-base">✓</span>
												<div>
													<p className="font-medium">Items already posted to Inventory</p>
													<p className="text-xs text-green-700 dark:text-green-300">
														Stock balances have been updated from this IAR.
													</p>
												</div>
											</div>
											<Link
												href="/supply/inventory-item"
												className="bg-background flex-shrink-0 rounded-md border border-green-300 px-3 py-1.5 text-xs font-medium text-green-800 hover:bg-green-50 dark:border-green-800 dark:text-green-300 dark:hover:bg-green-950/40"
											>
												View Inventory →
											</Link>
										</>
									) : (
										<>
											<div className="text-blue-900 dark:text-blue-300">
												<p className="font-semibold">IAR Approved — ready to post</p>
												<p className="text-xs text-blue-700 dark:text-blue-300">
													{validItems.length} item{validItems.length !== 1 ? "s" : ""} accepted.
													Post to Inventory to update stock balances.
												</p>
											</div>
											<button
												onClick={() =>
													openPostModal(iarNo, fundCluster, officeWarehouse, tableRows ?? [])
												}
												className="flex-shrink-0 rounded-md bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-700"
											>
												Post to Inventory →
											</button>
										</>
									)}
								</div>
							)}

							{/* ── IAR document preview ───────────────────────── */}
							<IarPreview
								entityName={selected?.entityName ?? ""}
								fundCluster={fundCluster}
								supplier={form.supplier ?? ""}
								iarNo={form.iarNo ?? ""}
								poNo={form.poNo ?? ""}
								deliveryDate={form.deliveryDate ?? ""}
								invoiceNo={form.batchNo ?? ""}
								requestingOffice={selected?.officeSection ?? ""}
								responsibilityCenterCode={selected?.responsibilityCenterCode ?? ""}
								items={items}
								dateInspected={form.deliveryDate ?? ""}
								dateReceived={form.dateReceived ?? ""}
								inspectionOfficer="Inspection Officer/Inspection Committee"
								supplyCustodian="Supply and/or Property Custodian"
							/>
						</div>
					)
				}}
			/>
		</>
	)
}
