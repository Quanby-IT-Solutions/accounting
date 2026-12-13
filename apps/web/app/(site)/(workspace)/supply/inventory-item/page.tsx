"use client"

import { useEffect, useMemo, useState, type FormEvent } from "react"
import type { Route } from "next"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import {
	AlertCircleIcon,
	CheckmarkCircle02Icon,
	File01Icon,
	ListViewIcon,
	NoteIcon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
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
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/core/components/ui/hover-card"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { downloadCsv } from "@/core/lib/download-csv"
import { useRealtimeWorkspace } from "@/services/realtime/workspace-context"
import { CentralizedBarcode } from "@/features/gam/components/centralized-barcode"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import { useInspectionAndAcceptanceReportsQuery } from "@/features/gam/inspection-and-acceptance-reports/api/use-inspection-and-acceptance-reports"
import {
	buildUnitBarcode,
	buildUnitId,
	deriveAvailableQuantity,
	deriveIssuedQuantity,
	getInventoryAlertReasons,
	groupUnitsByItem,
	normalizeUnits,
	receiveReturnedUnitsToAvailable,
	syncBatchOnHandFromUnits,
	syncItemsFromUnits,
	upsertMissingUnitsFromBatches,
	type InventoryUnitRecord,
} from "@/features/gam/workflows/inventory-unit-tracking"

type ItemCategory = "Supplies/Materials" | "Semi-Expendable" | "PPE"
type LifecycleStatus = "Active" | "Unserviceable" | "Lost" | "Damaged" | "Transferred" | "Disposed"
type StockStatus = "In Stock" | "Low Stock" | "Out of Stock"
const itemLifecycles: LifecycleStatus[] = [
	"Active",
	"Unserviceable",
	"Lost",
	"Damaged",
	"Transferred",
	"Disposed",
]
const reorderPriority: Record<StockStatus, number> = {
	"Out of Stock": 0,
	"Low Stock": 1,
	"In Stock": 2,
}
type UnitStatusFilter =
	"All" | "available" | "issued" | "in_transit_return" | "lost" | "damaged" | "disposed"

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
	pickingCriteria?: "FIFO" | "LIFO" | "FEFO"
	createdAt: string
	updatedAt: string
}

type BatchStatus = "Healthy" | "Near Expiry" | "Expired" | "Depleted"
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
	status: BatchStatus
}

type BatchDraft = { batchNo: string; mfgDate: string; expiryDate: string; qty: string }

type PhysicalCountEntry = {
	id: string
	itemId: string
	itemCode: string
	description: string
	uom: string
	bookQty: number
	physicalQty: number
	variance: number
	countDate: string
	countedBy: string
	remarks: string
	reconciled: boolean
}

type StockMovement = {
	id: string
	date: string
	itemId: string
	itemCode: string
	description: string
	documentType: string
	quantity: number
	referenceDoc: string
	enteredBy: string
	qtyBefore: number
	qtyAfter: number
	party?: string
	remarks?: string
}

type IssuedItemLog = {
	id: string
	risNo: string
	stockNo: string
	description: string
	category: string
	unit: string
	issuedQty: number
	issuedAt: string
	requestedByName?: string
	barcode?: string
	status: "Issued" | "Returned"
	endUserActionStatus?:
		"Return Requested" | "Disposal Requested" | "Loss Reported" | "Damage Reported"
	workflow?: {
		stage?: string
		ownerRole?: string
	}
	unitIds?: string[]
	unitBarcodes?: string[]
	batchAllocations: Array<{ batchNo: string; qty: number; expiryDate?: string }>
}

const EMPTY_BATCH_DRAFT: BatchDraft = {
	batchNo: "",
	mfgDate: "",
	expiryDate: "",
	qty: "",
}

const EMPTY_ITEM_FORM = {
	itemCode: "",
	description: "",
	category: "Supplies/Materials" as ItemCategory,
	uom: "",
	fundCluster: "",
	officeWarehouse: "",
	unitCost: "0",
	quantity: "0",
	minStock: "5",
	accountableOfficer: "",
	officeAssignment: "",
	propertyDocRef: "",
	pickingCriteria: "",
}

const EMPTY_COUNT_FORM = {
	itemId: "",
	physicalQty: "0",
	countDate: new Date().toISOString().slice(0, 10),
	countedBy: "",
	remarks: "",
}

function formatDate(iso: string) {
	if (!iso) return ""
	return new Date(iso).toLocaleDateString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
	})
}

function formatDateTime(iso: string) {
	if (!iso) return ""
	return new Date(iso).toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

function generateId(prefix: string, sequence: number) {
	return `${prefix}-${String(sequence + 1).padStart(4, "0")}`
}

function computeBatchStatus(expiryDate: string | null): BatchStatus {
	if (!expiryDate) return "Healthy"
	const days = Math.floor((new Date(expiryDate).getTime() - Date.now()) / 86400000)
	if (days < 0) return "Expired"
	if (days <= 30) return "Near Expiry"
	return "Healthy"
}

function stockStatusClass(status: StockStatus) {
	if (status === "In Stock")
		return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
	if (status === "Low Stock")
		return "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
	return "bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
}

function lifecycleClass(status: LifecycleStatus) {
	if (status === "Active") return "bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
	if (status === "Unserviceable")
		return "bg-orange-100 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300"
	if (status === "Disposed") return "bg-slate-200 dark:bg-muted text-slate-600 dark:text-slate-300"
	return "bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
}

function unitStatusClass(status: InventoryUnitRecord["status"]) {
	if (status === "available")
		return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
	if (status === "issued") return "bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
	if (status === "in_transit_return")
		return "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
	if (status === "received_return")
		return "bg-violet-100 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300"
	if (status === "lost") return "bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
	if (status === "damaged")
		return "bg-orange-100 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300"
	return "bg-slate-200 dark:bg-muted text-slate-700 dark:text-slate-300"
}

function batchStatusClass(status: BatchStatus) {
	if (status === "Healthy")
		return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
	if (status === "Near Expiry")
		return "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
	if (status === "Expired")
		return "bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
	return "bg-slate-200 dark:bg-muted text-slate-700 dark:text-slate-300"
}

function asNumber(value: string) {
	const parsed = Number(value)
	return Number.isFinite(parsed) ? parsed : 0
}

function hasUnitDiff(a: InventoryUnitRecord[], b: InventoryUnitRecord[]) {
	if (a.length !== b.length) return true
	for (let i = 0; i < a.length; i += 1) {
		const left = a[i]
		const right = b[i]
		if (!left) continue
		if (!right) return true
		if (
			left.unitId !== right.unitId ||
			left.status !== right.status ||
			left.barcode !== right.barcode ||
			left.batchNo !== right.batchNo ||
			left.itemCode !== right.itemCode ||
			left.issuedTo !== right.issuedTo
		) {
			return true
		}
	}
	return false
}

function hasItemsDiff(a: InventoryItem[], b: InventoryItem[]) {
	if (a.length !== b.length) return true
	for (let i = 0; i < a.length; i += 1) {
		const left = a[i]
		const right = b[i]
		if (!left) continue
		if (!right) return true
		if (
			left.quantity !== right.quantity ||
			left.stockStatus !== right.stockStatus ||
			left.updatedAt !== right.updatedAt
		) {
			return true
		}
	}
	return false
}

function hasBatchOnHandDiff(a: BatchRow[], b: BatchRow[]) {
	if (a.length !== b.length) return true
	for (let i = 0; i < a.length; i += 1) {
		const left = a[i]
		const right = b[i]
		if (!left) continue
		if (!right) return true
		if (left.id !== right.id || left.onHand !== right.onHand || left.status !== right.status) {
			return true
		}
	}
	return false
}

function buildUnitsFromBatchDrafts(
	item: {
		itemCode: string
		description: string
		warehouse: string
	},
	batches: BatchDraft[],
	existingUnits: InventoryUnitRecord[]
) {
	const createdAt = new Date().toISOString()
	const generatedUnits: InventoryUnitRecord[] = []

	for (const batch of batches) {
		const qty = Math.max(0, Math.floor(asNumber(batch.qty)))
		if (qty <= 0) continue
		const batchCode = batch.batchNo.trim().toUpperCase()
		const existingForBatch = [...existingUnits, ...generatedUnits].filter(
			unit => unit.itemCode === item.itemCode && unit.batchNo === batchCode
		)
		let sequence = Math.max(
			0,
			...existingForBatch.map(unit => {
				const match = unit.unitId.match(/(\d+)$/)
				return match ? Number(match[1]) : 0
			})
		)

		for (let index = 0; index < qty; index += 1) {
			sequence += 1
			generatedUnits.push({
				unitId: buildUnitId(item.itemCode, batchCode, sequence),
				itemCode: item.itemCode,
				itemDescription: item.description,
				batchNo: batchCode,
				barcode: buildUnitBarcode(item.itemCode, batchCode, sequence),
				status: "available",
				warehouse: item.warehouse,
				issuedTo: null,
				issuedAt: null,
				returnState: "none",
				expiryDate: batch.expiryDate || null,
				mfgDate: batch.mfgDate || null,
				createdAt,
				updatedAt: createdAt,
			})
		}
	}

	return normalizeUnits(generatedUnits)
}

function adjustUnitsForPhysicalCount(
	units: InventoryUnitRecord[],
	itemCode: string,
	physicalQty: number,
	context: {
		itemDescription: string
		warehouse: string
		countDate: string
	}
) {
	const key = itemCode.trim().toUpperCase()
	const availableUnits = units
		.filter(unit => unit.itemCode === key && unit.status === "available")
		.sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))

	const currentQty = availableUnits.length
	const variance = physicalQty - currentQty
	if (variance === 0) return normalizeUnits(units)

	if (variance < 0) {
		const removeCount = Math.abs(variance)
		const toMarkDisposed = new Set(availableUnits.slice(-removeCount).map(unit => unit.unitId))
		return normalizeUnits(
			units.map(unit =>
				toMarkDisposed.has(unit.unitId)
					? {
							...unit,
							status: "disposed",
							updatedAt: new Date().toISOString(),
						}
					: unit
			)
		)
	}

	const anchorBatch = availableUnits[0]?.batchNo ?? `ADJ-${context.countDate.replace(/-/g, "")}`
	const existingForBatch = units.filter(
		unit => unit.itemCode === key && unit.batchNo === anchorBatch
	)
	let sequence = Math.max(
		0,
		...existingForBatch.map(unit => {
			const match = unit.unitId.match(/(\d+)$/)
			return match ? Number(match[1]) : 0
		})
	)

	const generated: InventoryUnitRecord[] = []
	for (let i = 0; i < variance; i += 1) {
		sequence += 1
		generated.push({
			unitId: buildUnitId(key, anchorBatch, sequence),
			itemCode: key,
			itemDescription: context.itemDescription,
			batchNo: anchorBatch,
			barcode: buildUnitBarcode(key, anchorBatch, sequence),
			status: "available",
			warehouse: context.warehouse,
			issuedTo: null,
			issuedAt: null,
			returnState: "none",
			expiryDate: null,
			mfgDate: context.countDate,
			createdAt: new Date().toISOString(),
			updatedAt: new Date().toISOString(),
		})
	}

	return normalizeUnits([...units, ...generated])
}

export default function Page() {
	const workspace = useRealtimeWorkspace()
	const router = useRouter()
	const searchParams = useSearchParams()
	const {
		value: items,
		isHydrating: itemsLoading,
		error: itemsError,
		setValue: setItems,
		reload: reloadItems,
	} = useGamCollectionState<InventoryItem[]>({
		moduleKey: "supply-inventory-item",
		collectionKey: "items-v3",
		initialValue: [],
	})
	const {
		value: movements,
		setValue: setMovements,
		reload: reloadMovements,
	} = useGamCollectionState<StockMovement[]>({
		moduleKey: "supply-inventory-item",
		collectionKey: "movements-v3",
		initialValue: [],
	})
	const { value: physCounts, setValue: setPhysCounts } = useGamCollectionState<
		PhysicalCountEntry[]
	>({
		moduleKey: "supply-inventory-item",
		collectionKey: "phys-counts-v3",
		initialValue: [],
	})
	const {
		value: units,
		isHydrating: unitsLoading,
		error: unitsError,
		setValue: setUnits,
		reload: reloadUnits,
	} = useGamCollectionState<InventoryUnitRecord[]>({
		moduleKey: "supply-inventory-item",
		collectionKey: "units-v1",
		initialValue: [],
	})
	const {
		value: batchLots,
		isHydrating: batchesLoading,
		error: batchesError,
		setValue: setBatchLots,
		reload: reloadBatches,
	} = useGamCollectionState<BatchRow[]>({
		moduleKey: "supply-batch-expiry-monitoring",
		collectionKey: "batches",
		initialValue: [],
	})
	const { value: issuedRows } = useGamCollectionState<IssuedItemLog[]>({
		moduleKey: "supply-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})

	const requestedTab = searchParams.get("tab")
	const activeTab =
		requestedTab === "masterfile" ||
		requestedTab === "ledger" ||
		requestedTab === "issued" ||
		requestedTab === "reorder"
			? requestedTab
			: "available"
	function setActiveTab(tab: string) {
		const query = new URLSearchParams(searchParams.toString())
		if (tab === "available") query.delete("tab")
		else query.set("tab", tab)
		router.replace(query.size ? `/supply/inventory-item?${query}` : "/supply/inventory-item", {
			scroll: false,
		})
	}
	const [movementId, setMovementId] = useState<string | null>(null)
	const [movementDirection, setMovementDirection] = useState<"in" | "out">("in")
	const [movementPending, setMovementPending] = useState(false)
	const [movementSearch, setMovementSearch] = useState("")
	const [movementPage, setMovementPage] = useState(1)
	const [reorderFilter, setReorderFilter] = useState<StockStatus | "All">("All")
	const [reorderPage, setReorderPage] = useState(1)
	const [masterfileSearch, setMasterfileSearch] = useState("")
	const [masterfileLifecycle, setMasterfileLifecycle] = useState<LifecycleStatus | "All">("All")
	const [masterfilePage, setMasterfilePage] = useState(1)
	const [masterfilePageSize, setMasterfilePageSize] = useState(10)

	const [search, setSearch] = useState("")
	const [categoryFilter, setCategoryFilter] = useState<ItemCategory | "All">("All")
	const [stockFilter, setStockFilter] = useState<StockStatus | "All">("All")
	const [lifecycleFilter, setLifecycleFilter] = useState<LifecycleStatus | "All">("All")
	const [itemsPage, setItemsPage] = useState(1)
	const [issuedPage, setIssuedPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)

	const [itemModalOpen, setItemModalOpen] = useState(false)
	const [itemModalMode, setItemModalMode] = useState<"create" | "edit">("create")
	const [editingItemId, setEditingItemId] = useState<string | null>(null)
	const [itemForm, setItemForm] = useState({ ...EMPTY_ITEM_FORM })
	const [itemError, setItemError] = useState<string | null>(null)
	const [pendingBatches, setPendingBatches] = useState<BatchDraft[]>([])
	const [batchDraftForm, setBatchDraftForm] = useState<BatchDraft>({ ...EMPTY_BATCH_DRAFT })
	const [itemSaving, setItemSaving] = useState(false)
	const [iarSource, setIarSource] = useState(false)
	const [iarItemKey, setIarItemKey] = useState("")
	const iarQuery = useInspectionAndAcceptanceReportsQuery({
		enabled: itemModalOpen && iarSource,
		retry: false,
	})

	const [countModalOpen, setCountModalOpen] = useState(false)
	const [countForm, setCountForm] = useState({ ...EMPTY_COUNT_FORM })
	const [countError, setCountError] = useState<string | null>(null)

	const [viewBatchesItem, setViewBatchesItem] = useState<InventoryItem | null>(null)
	const [unitViewerItem, setUnitViewerItem] = useState<InventoryItem | null>(null)
	const [unitStatusFilter, setUnitStatusFilter] = useState<UnitStatusFilter>("All")
	const [selectedLabelUnit, setSelectedLabelUnit] = useState<InventoryUnitRecord | null>(null)

	const normalizedUnits = useMemo(() => normalizeUnits(units), [units])
	const unitsByItem = useMemo(() => groupUnitsByItem(normalizedUnits), [normalizedUnits])
	// A collection's initial empty state must never be written back as inventory data.
	const unitsReady = !unitsLoading && !unitsError
	const batchesReady = !batchesLoading && !batchesError
	const itemsReady = !itemsLoading && !itemsError
	const shouldRepairUnits = useMemo(
		() =>
			unitsReady &&
			batchesReady &&
			hasUnitDiff(upsertMissingUnitsFromBatches(normalizedUnits, batchLots), normalizedUnits),
		[unitsReady, batchesReady, normalizedUnits, batchLots]
	)

	useEffect(() => {
		if (shouldRepairUnits) {
			setUnits(current => upsertMissingUnitsFromBatches(current, batchLots))
		}
	}, [shouldRepairUnits, normalizedUnits, batchLots, setUnits])

	useEffect(() => {
		if (!unitsReady || !itemsReady) return
		const syncedItems = syncItemsFromUnits(items, normalizedUnits)
		if (hasItemsDiff(syncedItems, items)) {
			setItems(syncedItems)
		}
	}, [unitsReady, itemsReady, items, normalizedUnits, setItems])

	useEffect(() => {
		if (!unitsReady || !batchesReady) return
		const syncedBatches = syncBatchOnHandFromUnits(batchLots, normalizedUnits).map(batch => ({
			...batch,
			status: batch.onHand === 0 ? "Depleted" : computeBatchStatus(batch.expiryDate),
		}))
		if (hasBatchOnHandDiff(syncedBatches, batchLots)) {
			setBatchLots(syncedBatches)
		}
	}, [unitsReady, batchesReady, batchLots, normalizedUnits, setBatchLots])

	const inventoryLevels = useMemo(
		() =>
			items.map(item => {
				const available = deriveAvailableQuantity(normalizedUnits, item.itemCode)
				const minStock = Number(item.minStock || 0)
				const status: StockStatus =
					available === 0 ? "Out of Stock" : available <= minStock ? "Low Stock" : "In Stock"
				const lifecycle = item.lifecycleStatus ?? "Active"
				return { item, available, minStock, status, lifecycle }
			}),
		[items, normalizedUnits]
	)
	const masterfileRows = useMemo(() => {
		const term = masterfileSearch.trim().toLowerCase()
		return inventoryLevels
			.filter(
				({ item, lifecycle }) =>
					(masterfileLifecycle === "All" || lifecycle === masterfileLifecycle) &&
					[item.itemCode, item.description, item.officeWarehouse]
						.join(" ")
						.toLowerCase()
						.includes(term)
			)
			.sort((a, b) => a.item.itemCode.localeCompare(b.item.itemCode))
	}, [inventoryLevels, masterfileSearch, masterfileLifecycle])
	const masterfilePages = Math.max(1, Math.ceil(masterfileRows.length / masterfilePageSize))
	const currentMasterfilePage = Math.min(masterfilePage, masterfilePages)
	const reorderLevels = useMemo(
		() =>
			inventoryLevels
				.filter(({ lifecycle }) => lifecycle === "Active")
				.sort(
					(a, b) =>
						reorderPriority[a.status] - reorderPriority[b.status] ||
						a.item.itemCode.localeCompare(b.item.itemCode)
				),
		[inventoryLevels]
	)
	const reorderRows = reorderLevels.filter(
		({ status }) => reorderFilter === "All" || status === reorderFilter
	)
	const reorderPages = Math.max(1, Math.ceil(reorderRows.length / pageSize))
	const currentReorderPage = Math.min(reorderPage, reorderPages)
	const reorderReady = itemsReady && unitsReady && batchesReady && !shouldRepairUnits
	const metrics = useMemo(() => {
		const totalValue = inventoryLevels.reduce(
			(sum, { item, available }) => sum + available * item.unitCost,
			0
		)
		const lowStock = reorderLevels.filter(({ status }) => status === "Low Stock").length
		const outOfStock = reorderLevels.filter(({ status }) => status === "Out of Stock").length
		const issuedUnits = normalizedUnits.filter(unit => unit.status === "issued").length

		return {
			total: items.length,
			lowStock,
			outOfStock,
			totalValue,
			issuedUnits,
		}
	}, [inventoryLevels, items.length, normalizedUnits, reorderLevels])

	const itemAlerts = useMemo(() => {
		const mapped = new Map<string, string[]>()
		for (const item of items) {
			mapped.set(
				item.itemCode,
				getInventoryAlertReasons({
					itemCode: item.itemCode,
					minStock: item.minStock,
					units: normalizedUnits,
					physicalCounts: physCounts,
				})
			)
		}
		return mapped
	}, [items, normalizedUnits, physCounts])

	const itemByCode = useMemo(() => {
		const map = new Map<string, InventoryItem>()
		for (const item of items) map.set(item.itemCode, item)
		return map
	}, [items])

	const availableRows = useMemo(() => {
		return normalizedUnits
			.filter(unit => unit.status === "available")
			.map(unit => {
				const item = itemByCode.get(unit.itemCode)
				const availableQty = deriveAvailableQuantity(normalizedUnits, unit.itemCode)
				const stockStatus: StockStatus =
					availableQty <= 0
						? "Out of Stock"
						: availableQty <= (item?.minStock ?? 0)
							? "Low Stock"
							: "In Stock"
				const lifecycleStatus: LifecycleStatus = item?.lifecycleStatus ?? "Active"
				const alertReasons = itemAlerts.get(unit.itemCode) ?? []
				return {
					id: unit.unitId,
					unitId: unit.unitId,
					barcode: unit.barcode,
					batchNo: unit.batchNo,
					expiryDate: unit.expiryDate,
					status: unit.status,
					itemCode: unit.itemCode,
					description: item?.description ?? unit.itemDescription,
					category: (item?.category ?? "Supplies/Materials") as ItemCategory,
					uom: item?.uom ?? "-",
					fundCluster: item?.fundCluster ?? "-",
					officeWarehouse: item?.officeWarehouse ?? unit.warehouse ?? "-",
					unitCost: item?.unitCost ?? 0,
					stockStatus,
					lifecycleStatus,
					alertReasons,
				}
			})
			.filter(unit => {
				const text =
					`${unit.itemCode} ${unit.description} ${unit.officeWarehouse} ${unit.fundCluster} ${unit.barcode} ${unit.batchNo}`.toLowerCase()
				const matchedSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
				const matchedCategory = categoryFilter === "All" || unit.category === categoryFilter
				const matchedStock = stockFilter === "All" || unit.stockStatus === stockFilter
				const matchedLifecycle =
					lifecycleFilter === "All" || unit.lifecycleStatus === lifecycleFilter
				return matchedSearch && matchedCategory && matchedStock && matchedLifecycle
			})
	}, [
		normalizedUnits,
		itemByCode,
		itemAlerts,
		search,
		categoryFilter,
		stockFilter,
		lifecycleFilter,
	])

	const issuedSummaryRows = useMemo(() => {
		const unitById = new Map(normalizedUnits.map(unit => [unit.unitId, unit]))
		const unitByBarcode = new Map(normalizedUnits.map(unit => [unit.barcode, unit]))
		const rows: Array<{
			id: string
			unitId: string
			barcode: string
			batchNo: string
			status: InventoryUnitRecord["status"]
			issuedAt?: string | null
			issuedTo?: string | null
			itemCode: string
			description: string
			category: ItemCategory
			officeWarehouse: string
			risNo?: string
			trackerStatus?: IssuedItemLog["status"]
			trackerAction?: IssuedItemLog["endUserActionStatus"]
		}> = issuedRows
			.filter(row => {
				if (row.status === "Issued") return true
				const action = row.endUserActionStatus?.toLowerCase()
				return (
					action === "return requested" ||
					action === "disposal requested" ||
					action === "loss reported" ||
					action === "damage reported"
				)
			})
			.flatMap(row => {
				const item = itemByCode.get(row.stockNo)
				const resolvedUnits: InventoryUnitRecord[] = []
				const seen = new Set<string>()

				for (const unitId of row.unitIds ?? []) {
					const unit = unitById.get(unitId)
					if (!unit || seen.has(unit.unitId)) continue
					seen.add(unit.unitId)
					resolvedUnits.push(unit)
				}
				for (const barcode of row.unitBarcodes ?? []) {
					const unit = unitByBarcode.get(barcode)
					if (!unit || seen.has(unit.unitId)) continue
					seen.add(unit.unitId)
					resolvedUnits.push(unit)
				}
				if (resolvedUnits.length === 0 && row.barcode) {
					const byPrimaryBarcode = unitByBarcode.get(row.barcode)
					if (byPrimaryBarcode && !seen.has(byPrimaryBarcode.unitId)) {
						seen.add(byPrimaryBarcode.unitId)
						resolvedUnits.push(byPrimaryBarcode)
					}
				}

				if (resolvedUnits.length > 0) {
					return resolvedUnits.map(unit => ({
						id: unit.unitId,
						unitId: unit.unitId,
						barcode: unit.barcode,
						batchNo: unit.batchNo,
						status: unit.status,
						issuedAt: unit.issuedAt ?? row.issuedAt,
						issuedTo: row.requestedByName || unit.issuedTo,
						itemCode: unit.itemCode,
						description: item?.description ?? unit.itemDescription ?? row.description,
						category: (item?.category ?? row.category ?? "Supplies/Materials") as ItemCategory,
						officeWarehouse: item?.officeWarehouse ?? unit.warehouse ?? "-",
						risNo: row.risNo,
						trackerStatus: row.status,
						trackerAction: row.endUserActionStatus,
					}))
				}

				const fallbackCount = Math.max(1, Math.floor(Number(row.issuedQty) || 0))
				return Array.from({ length: fallbackCount }).map((_, index) => ({
					id: `issued-${row.id}-${index + 1}`,
					unitId: `ROW-${row.id}-${String(index + 1).padStart(3, "0")}`,
					barcode:
						row.unitBarcodes?.[index] ??
						(row.barcode
							? fallbackCount === 1
								? row.barcode
								: `${row.barcode}-${String(index + 1).padStart(2, "0")}`
							: `BC-${row.stockNo
									.replace(/[^A-Z0-9]/gi, "")
									.slice(-4)
									.toUpperCase()
									.padStart(4, "0")}-${String(index + 1).padStart(4, "0")}`),
					batchNo: row.batchAllocations?.[0]?.batchNo ?? "-",
					status: (row.endUserActionStatus === "Return Requested"
						? "in_transit_return"
						: row.status === "Returned"
							? "received_return"
							: "issued") as InventoryUnitRecord["status"],
					issuedAt: row.issuedAt,
					issuedTo: row.requestedByName,
					itemCode: row.stockNo,
					description: item?.description ?? row.description,
					category: (item?.category ?? row.category ?? "Supplies/Materials") as ItemCategory,
					officeWarehouse: item?.officeWarehouse ?? "-",
					risNo: row.risNo,
					trackerStatus: row.status,
					trackerAction: row.endUserActionStatus,
				}))
			})
		const tracked = new Set(rows.map(row => row.unitId))
		for (const unit of normalizedUnits) {
			if (unit.status !== "issued" || !unit.issueReference || tracked.has(unit.unitId)) continue
			const item = itemByCode.get(unit.itemCode)
			rows.push({
				id: unit.unitId,
				unitId: unit.unitId,
				barcode: unit.barcode,
				batchNo: unit.batchNo,
				status: unit.status,
				issuedAt: unit.issuedAt,
				issuedTo: unit.issuedTo,
				itemCode: unit.itemCode,
				description: item?.description ?? unit.itemDescription,
				category: item?.category ?? "Supplies/Materials",
				officeWarehouse: item?.officeWarehouse ?? unit.warehouse,
				risNo: unit.issueReference,
				trackerStatus: "Issued",
			})
		}
		return rows.filter(row => {
			const text =
				`${row.itemCode} ${row.description} ${row.category} ${row.officeWarehouse} ${row.barcode} ${row.batchNo} ${row.risNo ?? ""}`.toLowerCase()
			return search.trim().length === 0 || text.includes(search.toLowerCase())
		})
	}, [normalizedUnits, itemByCode, issuedRows, search])

	const availableTotalPages = Math.max(1, Math.ceil(availableRows.length / pageSize))
	const issuedTotalPages = Math.max(1, Math.ceil(issuedSummaryRows.length / pageSize))

	const paginatedAvailableRows = useMemo(() => {
		const start = (itemsPage - 1) * pageSize
		return availableRows.slice(start, start + pageSize)
	}, [availableRows, itemsPage, pageSize])

	const paginatedIssuedRows = useMemo(() => {
		const start = (issuedPage - 1) * pageSize
		return issuedSummaryRows.slice(start, start + pageSize)
	}, [issuedSummaryRows, issuedPage, pageSize])

	const recentCounts = useMemo(() => {
		return [...physCounts]
			.sort((a, b) => new Date(b.countDate).getTime() - new Date(a.countDate).getTime())
			.slice(0, 8)
	}, [physCounts])

	const itemById = useMemo(() => {
		const map = new Map<string, InventoryItem>()
		for (const item of items) {
			map.set(item.id, item)
		}
		return map
	}, [items])

	const iarItemOptions = useMemo(() => {
		const options: Array<{
			key: string
			reference: string
			stockNo: string
			description: string
			unit: string
			unitCost: string
			quantity: string
		}> = []
		for (const iar of iarQuery.data ?? []) {
			for (const row of iar.items ?? []) {
				if ((row.description ?? "").trim().length === 0) continue
				options.push({
					key: `${iar.iarNo}__${row.stockNo ?? row.description}`,
					reference: iar.iarNo,
					stockNo: row.stockNo ?? "",
					description: row.description ?? "",
					unit: row.unit ?? "",
					unitCost: row.unitCost ?? "0",
					quantity: row.quantity ?? "0",
				})
			}
		}
		return options
	}, [iarQuery.data])

	function openCreateItem() {
		setItemModalMode("create")
		setEditingItemId(null)
		setItemForm({ ...EMPTY_ITEM_FORM })
		setPendingBatches([])
		setBatchDraftForm({ ...EMPTY_BATCH_DRAFT })
		setItemError(null)
		setIarSource(false)
		setIarItemKey("")
		setItemModalOpen(true)
	}

	function openEditItem(item: InventoryItem) {
		setItemModalMode("edit")
		setEditingItemId(item.id)
		setItemForm({
			itemCode: item.itemCode,
			description: item.description,
			category: item.category,
			uom: item.uom,
			fundCluster: item.fundCluster,
			officeWarehouse: item.officeWarehouse,
			unitCost: String(item.unitCost),
			quantity: String(item.quantity),
			minStock: String(item.minStock),
			accountableOfficer: item.accountableOfficer ?? "",
			officeAssignment: item.officeAssignment ?? "",
			propertyDocRef: item.propertyDocRef ?? "",
			pickingCriteria: item.pickingCriteria ?? "",
		})
		setItemError(null)
		setPendingBatches([])
		setBatchDraftForm({ ...EMPTY_BATCH_DRAFT })
		setIarSource(false)
		setIarItemKey("")
		setItemModalOpen(true)
	}

	function deleteItem(item: InventoryItem) {
		setItems(prev => prev.filter(row => row.id !== item.id))
		setUnits(prev => prev.filter(unit => unit.itemCode !== item.itemCode))
		setBatchLots(prev => prev.filter(batch => batch.itemCode !== item.itemCode))
	}

	function saveItem() {
		setItemError(null)
		const code = itemForm.itemCode.trim().toUpperCase()
		if (!code) {
			setItemError("Item Code is required.")
			return false
		}
		if (!itemForm.description.trim()) {
			setItemError("Description is required.")
			return false
		}
		if (!itemForm.uom.trim()) {
			setItemError("Unit of Measure is required.")
			return false
		}
		if (!itemForm.fundCluster.trim()) {
			setItemError("Fund Cluster is required.")
			return false
		}
		if (!itemForm.officeWarehouse.trim()) {
			setItemError("Office/Warehouse is required.")
			return false
		}

		const unitCost = asNumber(itemForm.unitCost)
		const minStock = Math.max(0, Math.floor(asNumber(itemForm.minStock)))
		const initialQty = Math.max(0, Math.floor(asNumber(itemForm.quantity)))

		if (itemModalMode === "create") {
			if (items.some(item => item.itemCode === code)) {
				setItemError("Item Code already exists.")
				return false
			}
			if (pendingBatches.length === 0) {
				setItemError("At least one batch is required.")
				return false
			}
			const parsedBatchQty = pendingBatches.reduce(
				(sum, batch) => sum + Math.max(0, Math.floor(asNumber(batch.qty))),
				0
			)
			if (parsedBatchQty !== initialQty) {
				setItemError(
					`Batch quantities (${parsedBatchQty}) must match Initial Quantity (${initialQty}).`
				)
				return false
			}

			const now = new Date().toISOString()
			const newItem: InventoryItem = {
				id: generateId("ITEM", items.length),
				itemCode: code,
				description: itemForm.description.trim(),
				category: itemForm.category,
				uom: itemForm.uom.trim(),
				fundCluster: itemForm.fundCluster.trim(),
				officeWarehouse: itemForm.officeWarehouse.trim(),
				unitCost,
				quantity: initialQty,
				minStock,
				stockStatus:
					initialQty <= 0 ? "Out of Stock" : initialQty <= minStock ? "Low Stock" : "In Stock",
				lifecycleStatus: "Active",
				accountableOfficer: itemForm.accountableOfficer.trim() || undefined,
				officeAssignment: itemForm.officeAssignment.trim() || undefined,
				propertyDocRef: itemForm.propertyDocRef.trim() || undefined,
				pickingCriteria: (itemForm.pickingCriteria as "FIFO" | "LIFO" | "FEFO") || undefined,
				createdAt: now,
				updatedAt: now,
			}

			const createdBatches: BatchRow[] = pendingBatches.map((batch, index) => ({
				id: `${code}-${batch.batchNo}-${index + 1}`,
				itemCode: code,
				itemName: newItem.description,
				category: newItem.category,
				batchNo: batch.batchNo.trim().toUpperCase(),
				mfgDate: batch.mfgDate,
				expiryDate: batch.expiryDate || null,
				onHand: Math.max(0, Math.floor(asNumber(batch.qty))),
				warehouse: newItem.officeWarehouse,
				status: computeBatchStatus(batch.expiryDate || null),
			}))

			const createdUnits = buildUnitsFromBatchDrafts(
				{
					itemCode: code,
					description: newItem.description,
					warehouse: newItem.officeWarehouse,
				},
				pendingBatches,
				normalizedUnits
			)

			setItems(prev => [newItem, ...prev])
			setBatchLots(prev => [...createdBatches, ...prev])
			setUnits(prev => normalizeUnits([...prev, ...createdUnits]))
			if (initialQty > 0)
				setMovements(prev => [
					{
						id: crypto.randomUUID(),
						date: now.slice(0, 10),
						itemId: newItem.id,
						itemCode: code,
						description: newItem.description,
						documentType: "Opening stock",
						quantity: initialQty,
						referenceDoc: newItem.propertyDocRef || newItem.id,
						enteredBy: workspace?.userId ?? "",
						qtyBefore: 0,
						qtyAfter: initialQty,
					},
					...prev,
				])
			setPendingBatches([])
			return true
		}

		if (!editingItemId) return false

		setItems(prev =>
			prev.map(item =>
				item.id === editingItemId
					? {
							...item,
							description: itemForm.description.trim(),
							category: itemForm.category,
							uom: itemForm.uom.trim(),
							fundCluster: itemForm.fundCluster.trim(),
							officeWarehouse: itemForm.officeWarehouse.trim(),
							unitCost,
							minStock,
							accountableOfficer: itemForm.accountableOfficer.trim() || undefined,
							officeAssignment: itemForm.officeAssignment.trim() || undefined,
							propertyDocRef: itemForm.propertyDocRef.trim() || undefined,
							pickingCriteria: (itemForm.pickingCriteria as "FIFO" | "LIFO" | "FEFO") || undefined,
							updatedAt: new Date().toISOString(),
						}
					: item
			)
		)
		setUnits(prev =>
			normalizeUnits(
				prev.map(unit =>
					unit.itemCode === code
						? {
								...unit,
								itemDescription: itemForm.description.trim(),
								warehouse: itemForm.officeWarehouse.trim(),
								updatedAt: new Date().toISOString(),
							}
						: unit
				)
			)
		)
		return true
	}

	function addPendingBatch() {
		if (!batchDraftForm.batchNo.trim()) return
		if (!batchDraftForm.mfgDate) return
		if (Number(batchDraftForm.qty) <= 0) return
		setPendingBatches(prev => [...prev, { ...batchDraftForm }])
		setBatchDraftForm({ ...EMPTY_BATCH_DRAFT })
	}

	function openCountModal(item?: InventoryItem) {
		const resolved =
			item ?? items.find(row => deriveAvailableQuantity(normalizedUnits, row.itemCode) > 0)
		setCountForm({
			...EMPTY_COUNT_FORM,
			itemId: resolved?.id ?? "",
			physicalQty: String(
				resolved ? deriveAvailableQuantity(normalizedUnits, resolved.itemCode) : 0
			),
		})
		setCountError(null)
		setCountModalOpen(true)
	}

	function savePhysicalCount() {
		setCountError(null)
		const item = itemById.get(countForm.itemId)
		if (!item) {
			setCountError("Select a valid item.")
			return false
		}
		if (!countForm.countedBy.trim()) {
			setCountError("Counted by is required.")
			return false
		}
		const physicalQty = Math.max(0, Math.floor(asNumber(countForm.physicalQty)))
		const bookQty = deriveAvailableQuantity(normalizedUnits, item.itemCode)
		const variance = physicalQty - bookQty
		const entry: PhysicalCountEntry = {
			id: generateId("CNT", physCounts.length),
			itemId: item.id,
			itemCode: item.itemCode,
			description: item.description,
			uom: item.uom,
			bookQty,
			physicalQty,
			variance,
			countDate: countForm.countDate,
			countedBy: countForm.countedBy.trim(),
			remarks: countForm.remarks.trim(),
			reconciled: false,
		}
		setPhysCounts(prev => [entry, ...prev])
		return true
	}

	function reconcileCount(entry: PhysicalCountEntry) {
		const item = itemById.get(entry.itemId)
		if (!item) return
		const nextUnits = adjustUnitsForPhysicalCount(
			normalizedUnits,
			entry.itemCode,
			entry.physicalQty,
			{
				itemDescription: entry.description,
				warehouse: item.officeWarehouse,
				countDate: entry.countDate,
			}
		)
		setUnits(nextUnits)
		setMovements(prev => [
			{
				id: generateId("MOV-PC", prev.length),
				date: entry.countDate,
				itemId: item.id,
				itemCode: item.itemCode,
				description: item.description,
				documentType: "PhysicalCount",
				quantity: Math.abs(entry.variance),
				referenceDoc: entry.id,
				enteredBy: entry.countedBy,
				qtyBefore: entry.bookQty,
				qtyAfter: entry.physicalQty,
				remarks: `Physical count reconciled (${entry.variance > 0 ? "+" : ""}${entry.variance})`,
			},
			...prev,
		])
		setPhysCounts(prev =>
			prev.map(row => (row.id === entry.id ? { ...row, reconciled: true } : row))
		)
	}

	function markReturnedUnitsAvailable(log: IssuedItemLog) {
		if (!log.unitIds || log.unitIds.length === 0) return
		const nextUnits = receiveReturnedUnitsToAvailable(
			normalizedUnits,
			log.unitIds,
			new Date().toISOString()
		)
		setUnits(nextUnits)
	}

	const countSelectedItem = itemById.get(countForm.itemId)
	const countVariance = countSelectedItem
		? asNumber(countForm.physicalQty) -
			deriveAvailableQuantity(normalizedUnits, countSelectedItem.itemCode)
		: null

	const countFormPane = (
		<div className="space-y-3">
			<div className="grid gap-3 sm:grid-cols-2">
				<div>
					<label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
						Item *
					</label>
					<select
						value={countForm.itemId}
						onChange={event => {
							const nextItem = itemById.get(event.target.value)
							setCountForm(prev => ({
								...prev,
								itemId: event.target.value,
								physicalQty: String(
									nextItem ? deriveAvailableQuantity(normalizedUnits, nextItem.itemCode) : 0
								),
							}))
						}}
						className="bg-background dark:border-border w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
					>
						<option value="">Select item</option>
						{items.map(item => (
							<option key={item.id} value={item.id}>
								{item.itemCode} — {item.description}
							</option>
						))}
					</select>
				</div>
				<div>
					<label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
						Physical Qty *
					</label>
					<input
						type="number"
						min={0}
						value={countForm.physicalQty}
						onChange={event => setCountForm(prev => ({ ...prev, physicalQty: event.target.value }))}
						className="bg-background dark:border-border w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
					/>
				</div>
			</div>
			<div className="grid gap-3 sm:grid-cols-2">
				<div>
					<label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
						Count Date
					</label>
					<input
						type="date"
						value={countForm.countDate}
						onChange={event => setCountForm(prev => ({ ...prev, countDate: event.target.value }))}
						className="bg-background dark:border-border w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
					/>
				</div>
				<div>
					<label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
						Counted By *
					</label>
					<input
						value={countForm.countedBy}
						onChange={event => setCountForm(prev => ({ ...prev, countedBy: event.target.value }))}
						placeholder="supply.officer"
						className="bg-background dark:border-border w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
					/>
				</div>
			</div>
			<div>
				<label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
					Remarks
				</label>
				<input
					value={countForm.remarks}
					onChange={event => setCountForm(prev => ({ ...prev, remarks: event.target.value }))}
					placeholder="Optional remarks"
					className="bg-background dark:border-border w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
				/>
			</div>
		</div>
	)

	const countPreviewPane = (
		<div className="bg-background space-y-3 rounded-md border p-4 text-sm">
			<h4 className="text-center font-semibold tracking-wide uppercase">Physical Count Preview</h4>
			<div className="grid gap-2 border p-3 text-xs sm:grid-cols-2">
				<p>
					<span className="font-semibold">Item:</span> {countSelectedItem?.description ?? "—"}
				</p>
				<p>
					<span className="font-semibold">UOM:</span> {countSelectedItem?.uom ?? "—"}
				</p>
				<p>
					<span className="font-semibold">Book Qty:</span>{" "}
					{countSelectedItem
						? deriveAvailableQuantity(normalizedUnits, countSelectedItem.itemCode)
						: "—"}
				</p>
				<p>
					<span className="font-semibold">Physical Qty:</span> {countForm.physicalQty}
				</p>
				<p
					className={`sm:col-span-2 ${countVariance && countVariance !== 0 ? "text-amber-700" : "text-emerald-700"}`}
				>
					Variance:{" "}
					{countVariance !== null ? `${countVariance > 0 ? "+" : ""}${countVariance}` : "—"}
				</p>
			</div>
		</div>
	)

	const unitViewerRows = useMemo(() => {
		if (!unitViewerItem) return []
		const all = (unitsByItem.get(unitViewerItem.itemCode) ?? []).filter(unit => {
			if (unitStatusFilter === "All") return true
			return unit.status === unitStatusFilter
		})
		return all
	}, [unitViewerItem, unitsByItem, unitStatusFilter])
	const moveRows = useMemo(() => {
		const term = movementSearch.trim().toLowerCase()
		return movements
			.filter(row =>
				[row.itemCode, row.description, row.referenceDoc, row.party]
					.join(" ")
					.toLowerCase()
					.includes(term)
			)
			.sort((a, b) => (b.date ?? "").slice(0, 10).localeCompare((a.date ?? "").slice(0, 10)))
	}, [movements, movementSearch])
	const movementPages = Math.max(1, Math.ceil(moveRows.length / 20))
	const currentMovementPage = Math.min(movementPage, movementPages)
	const ledgerRows = (rows: StockMovement[]) =>
		rows.map(row => [
			row.date,
			row.itemCode,
			row.description,
			row.documentType,
			row.referenceDoc,
			row.party ?? "",
			String(row.quantity),
			String(row.qtyBefore),
			String(row.qtyAfter),
			row.enteredBy,
		])
	const ledgerHeaders = [
		"Date",
		"Item code",
		"Item",
		"Movement",
		"Reference",
		"Supplier or recipient",
		"Quantity",
		"Before",
		"After",
		"Recorded by",
	]
	function exportMovements() {
		const csv = [ledgerHeaders, ...ledgerRows(moveRows)]
			.map(row =>
				row
					.map(value => {
						const cell = /^\s*[=+\-@]|^[\t\r\n]/.test(value) ? `'${value}` : value
						return `"${cell.replaceAll('"', '""')}"`
					})
					.join(",")
			)
			.join("\r\n")
		downloadCsv("inventory-ledger.csv", csv)
	}
	async function saveMovement(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		if (!workspace?.companyId || !movementId) return
		const form = new FormData(event.currentTarget)
		setMovementPending(true)
		try {
			const response = await fetch("/api/v1/gam/state/inventory/movements", {
				method: "POST",
				credentials: "same-origin",
				headers: {
					"Content-Type": "application/json",
					"x-workspace-company-id": workspace.companyId,
					"x-workspace-user-id": workspace.userId,
				},
				body: JSON.stringify({
					id: movementId,
					itemId: form.get("itemId"),
					date: form.get("date"),
					direction: movementDirection,
					quantity: Number(form.get("quantity")),
					reference: form.get("reference"),
					party: form.get("party"),
					remarks: form.get("remarks"),
				}),
			})
			if (!response.ok)
				throw new Error(
					getApiErrorMessage(
						await response.json().catch(() => null),
						"Stock movement could not be posted."
					)
				)
			await Promise.all([reloadItems(), reloadUnits(), reloadBatches(), reloadMovements()])
			setMovementId(null)
			setActiveTab("ledger")
			setMovementPage(1)
			toast.success("Stock movement recorded.")
		} catch (error) {
			toast.error(getApiErrorMessage(error, "Stock movement could not be posted."))
		} finally {
			setMovementPending(false)
		}
	}

	const headerContent = (
		<div className="flex flex-wrap items-center justify-between gap-3">
			<ModuleHeaderActions
				createLabel="Register Item"
				onCreate={openCreateItem}
				storyTitle="Inventory Registration"
				story="Per-unit barcode traceability with batch-aware registration and issuance lifecycle across available and issued stock views."
				regulatoryBasis="GAM item-level traceability and stock accountability controls."
				acceptanceChecks={[
					"Each registered quantity creates one serialized unit barcode.",
					"Available tab excludes issued units.",
					"Issued tab summarizes serialized units already issued.",
					"Physical count is recorded from the Available tab.",
					"Alerts are shown per item with tooltip reasons.",
				]}
			/>
			<Button
				type="button"
				variant="outline"
				disabled={!items.some(item => item.lifecycleStatus === "Active")}
				onClick={() => {
					setMovementDirection("in")
					setMovementId(crypto.randomUUID())
				}}
			>
				Record stock movement
			</Button>
			<Link
				href={"/accounting/property-equipment" as Route}
				className="hover:bg-muted dark:border-border inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 dark:text-slate-300"
			>
				<HugeiconsIcon icon={ListViewIcon} className="size-4" />
				Property, Plant and Equipment
			</Link>
		</div>
	)

	const needsAccountability = itemForm.category === "Semi-Expendable" || itemForm.category === "PPE"

	return (
		<PsmsModulePage
			title="Inventory Item"
			description="Serialized inventory registry with per-unit barcode, available/issued tracking, and in-tab physical count controls."
			headerChildren={headerContent}
		>
			<div className="space-y-4">
				<div className="grid gap-3 md:grid-cols-5">
					<ModuleMetricCard
						label="Total Items"
						value={metrics.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Low Stock"
						value={reorderReady ? metrics.lowStock : "—"}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Out of Stock"
						value={reorderReady ? metrics.outOfStock : "—"}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Issued Units"
						value={unitsReady ? metrics.issuedUnits : "—"}
						icon={<HugeiconsIcon icon={AlertCircleIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Total Available Value"
						value={`₱${metrics.totalValue.toLocaleString("en-PH", { minimumFractionDigits: 2 })}`}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				<Tabs value={activeTab} onValueChange={setActiveTab}>
					<TabsList className="h-auto w-full flex-wrap justify-start gap-0 rounded-none border-b bg-transparent p-0">
						<TabsTrigger
							value="masterfile"
							className="min-w-0 py-2.5 text-xs whitespace-normal sm:text-sm"
						>
							Item Masterfile
						</TabsTrigger>
						<TabsTrigger
							value="available"
							className="data-[state=active]:border-b-primary dark:data-[state=active]:text-foreground min-w-0 rounded-none border-b-2 border-b-transparent bg-transparent px-1.5 pt-2.5 pb-3 text-xs font-medium text-slate-500 data-[state=active]:text-slate-900 sm:px-5 sm:text-sm dark:text-slate-400"
						>
							Available
							<span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-700 sm:ml-2 dark:bg-emerald-950/40 dark:text-emerald-300">
								{availableRows.length}
							</span>
						</TabsTrigger>
						<TabsTrigger
							value="issued"
							className="data-[state=active]:border-b-primary dark:data-[state=active]:text-foreground min-w-0 rounded-none border-b-2 border-b-transparent bg-transparent px-1.5 pt-2.5 pb-3 text-xs font-medium text-slate-500 data-[state=active]:text-slate-900 sm:px-5 sm:text-sm dark:text-slate-400"
						>
							Issued
							<span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs text-blue-700 sm:ml-2 dark:bg-blue-950/40 dark:text-blue-300">
								{issuedSummaryRows.length}
							</span>
						</TabsTrigger>
						<TabsTrigger
							value="ledger"
							className="min-w-0 py-2.5 text-xs whitespace-normal sm:text-sm"
						>
							Inventory Ledger
						</TabsTrigger>
						<TabsTrigger
							value="reorder"
							className="min-w-0 py-2.5 text-xs whitespace-normal sm:text-sm"
						>
							Reorder Levels
						</TabsTrigger>
					</TabsList>

					<TabsContent value="masterfile" className="mt-0">
						<div className="bg-background rounded-lg border p-4">
							<div className="mb-3 flex flex-wrap gap-2">
								<input
									aria-label="Search item masterfile"
									placeholder="Search item code, description, or office"
									value={masterfileSearch}
									onChange={event => {
										setMasterfileSearch(event.target.value)
										setMasterfilePage(1)
									}}
									className="min-w-0 flex-1 rounded-md border px-3 py-2 text-sm"
								/>
								<select
									aria-label="Filter item masterfile by lifecycle"
									value={masterfileLifecycle}
									onChange={event => {
										setMasterfileLifecycle(event.target.value as LifecycleStatus | "All")
										setMasterfilePage(1)
									}}
									className="rounded-md border px-3 py-2 text-sm"
								>
									<option value="All">All Lifecycle Statuses</option>
									{itemLifecycles.map(status => (
										<option key={status} value={status}>
											{status}
										</option>
									))}
								</select>
							</div>
							<RecordTableViewport
								appearance="source-document"
								sizing="natural"
								stackOnSmallScreens
								label="Item masterfile records"
							>
								<table className="w-full text-left text-sm" aria-label="Inventory item masterfile">
									<thead className="bg-muted/80">
										<tr>
											<th scope="col" className="px-3 py-2.5">
												Item
											</th>
											<th scope="col" className="px-3 py-2.5">
												Category and Unit
											</th>
											<th scope="col" className="px-3 py-2.5">
												Office / Warehouse
											</th>
											<th scope="col" className="px-3 py-2.5 text-right">
												Unit Cost
											</th>
											<th scope="col" className="px-3 py-2.5 text-right">
												Available
											</th>
											<th scope="col" className="px-3 py-2.5">
												Lifecycle
											</th>
											<th scope="col" className="px-3 py-2.5 text-right">
												Actions
											</th>
										</tr>
									</thead>
									<tbody>
										{itemsReady && masterfileRows.length > 0 ? (
											masterfileRows
												.slice(
													(currentMasterfilePage - 1) * masterfilePageSize,
													currentMasterfilePage * masterfilePageSize
												)
												.map(({ item, available, lifecycle }) => (
													<tr key={item.id} className="hover:bg-muted border-b">
														<td data-label="Item" className="px-3 py-2">
															<div>
																<p className="font-medium">{item.description}</p>
																<p className="text-muted-foreground font-mono text-xs">
																	{item.itemCode}
																</p>
															</div>
														</td>
														<td data-label="Category and Unit" className="px-3 py-2">
															<div>
																<p>{item.category}</p>
																<p className="text-muted-foreground text-xs">{item.uom}</p>
															</div>
														</td>
														<td data-label="Office / Warehouse" className="px-3 py-2">
															<div>
																<p>{item.officeWarehouse}</p>
																{item.fundCluster?.trim() && (
																	<p className="text-muted-foreground text-xs">
																		Fund cluster {item.fundCluster}
																	</p>
																)}
															</div>
														</td>
														<td
															data-label="Unit Cost"
															className="px-3 py-2 text-right whitespace-nowrap tabular-nums"
														>
															{Number.isFinite(item.unitCost)
																? `₱${item.unitCost.toLocaleString("en-PH", { minimumFractionDigits: 2 })}`
																: "—"}
														</td>
														<td
															data-label="Available"
															className="px-3 py-2 text-right tabular-nums"
														>
															{reorderReady ? available : "—"}
														</td>
														<td data-label="Lifecycle" className="px-3 py-2">
															<span
																className={`inline-flex rounded-full px-2 py-0.5 text-xs whitespace-nowrap ${lifecycleClass(lifecycle)}`}
															>
																{lifecycle}
															</span>
														</td>
														<td data-label="Actions" className="px-3 py-2 text-right">
															<Button
																type="button"
																variant="outline"
																size="sm"
																aria-label={`Edit ${item.itemCode}`}
																onClick={() => openEditItem(item)}
															>
																Edit
															</Button>
														</td>
													</tr>
												))
										) : (
											<tr>
												<td colSpan={7} className="text-muted-foreground px-3 py-8 text-center">
													{itemsError
														? "Unable to load the item masterfile."
														: itemsReady
															? "No inventory items match these filters."
															: "Loading inventory items…"}
												</td>
											</tr>
										)}
									</tbody>
								</table>
							</RecordTableViewport>
							{itemsReady && masterfileRows.length > 0 && (
								<ModulePagination
									page={currentMasterfilePage}
									totalPages={masterfilePages}
									totalItems={masterfileRows.length}
									pageSize={masterfilePageSize}
									onPageChange={setMasterfilePage}
									onPageSizeChange={size => {
										setMasterfilePageSize(size)
										setMasterfilePage(1)
									}}
								/>
							)}
						</div>
					</TabsContent>

					<TabsContent value="reorder" className="mt-0">
						<div className="bg-background rounded-lg border p-4">
							<div className="mb-3 flex flex-wrap items-center justify-between gap-2">
								<p className="text-muted-foreground text-sm">
									Active items reach low stock when their available quantity is at or below Min
									Stock.
								</p>
								<select
									aria-label="Filter reorder levels by stock status"
									value={reorderFilter}
									onChange={event => {
										setReorderFilter(event.target.value as StockStatus | "All")
										setReorderPage(1)
									}}
									className="rounded-md border px-3 py-2 text-sm"
								>
									<option value="All">All Stock</option>
									<option value="Out of Stock">Out of Stock</option>
									<option value="Low Stock">Low Stock</option>
									<option value="In Stock">In Stock</option>
								</select>
							</div>
							<RecordTableViewport
								appearance="source-document"
								sizing="natural"
								label="Reorder level records"
							>
								<table
									className="w-full min-w-[660px] text-left text-sm"
									aria-label="Inventory reorder levels"
								>
									<thead className="bg-muted/80">
										<tr>
											<th scope="col" className="px-3 py-2.5">
												Item Code
											</th>
											<th scope="col" className="px-3 py-2.5">
												Item
											</th>
											<th scope="col" className="px-3 py-2.5">
												Office / Warehouse
											</th>
											<th scope="col" className="px-3 py-2.5 text-right">
												Available
											</th>
											<th scope="col" className="px-3 py-2.5 text-right">
												Min Stock
											</th>
											<th scope="col" className="px-3 py-2.5">
												Stock Status
											</th>
										</tr>
									</thead>
									<tbody>
										{reorderReady && reorderRows.length > 0 ? (
											reorderRows
												.slice((currentReorderPage - 1) * pageSize, currentReorderPage * pageSize)
												.map(({ item, available, minStock, status }) => (
													<tr key={item.id} className="hover:bg-muted border-b">
														<td className="px-3 py-2 font-mono text-xs">{item.itemCode}</td>
														<td className="px-3 py-2">
															<p className="font-medium">{item.description}</p>
															<p className="text-muted-foreground text-xs">{item.uom}</p>
														</td>
														<td className="px-3 py-2">{item.officeWarehouse}</td>
														<td className="px-3 py-2 text-right tabular-nums">{available}</td>
														<td className="px-3 py-2 text-right tabular-nums">{minStock}</td>
														<td className="px-3 py-2">
															<span
																className={`inline-flex rounded-full px-2 py-0.5 text-xs whitespace-nowrap ${stockStatusClass(status)}`}
															>
																{status}
															</span>
														</td>
													</tr>
												))
										) : (
											<tr>
												<td colSpan={6} className="text-muted-foreground px-3 py-8 text-center">
													{itemsError || unitsError || batchesError
														? "Unable to load stock levels."
														: reorderReady
															? "No active items match this stock status."
															: "Loading stock levels…"}
												</td>
											</tr>
										)}
									</tbody>
								</table>
							</RecordTableViewport>
							{reorderReady && reorderRows.length > 0 && (
								<ModulePagination
									page={currentReorderPage}
									totalPages={reorderPages}
									totalItems={reorderRows.length}
									pageSize={pageSize}
									onPageChange={setReorderPage}
									onPageSizeChange={size => {
										setPageSize(size)
										setReorderPage(1)
									}}
								/>
							)}
						</div>
					</TabsContent>
					<TabsContent value="ledger" className="mt-0">
						<div className="bg-background grid gap-3 rounded-lg border p-4">
							<div className="flex flex-wrap items-center justify-between gap-2">
								<input
									className="rounded-md border px-3 py-2 text-sm"
									aria-label="Search inventory ledger"
									placeholder="Search item or reference"
									value={movementSearch}
									onChange={event => {
										setMovementSearch(event.target.value)
										setMovementPage(1)
									}}
								/>
								<Button
									type="button"
									variant="outline"
									onClick={exportMovements}
									disabled={!moveRows.length}
								>
									Export ledger CSV
								</Button>
							</div>
							<RecordTableViewport
								appearance="source-document"
								sizing="natural"
								stackOnSmallScreens
								label="Inventory ledger records"
							>
								<table className="w-full text-left text-sm" aria-label="Inventory ledger">
									<thead>
										<tr>
											{ledgerHeaders.map(label => (
												<th className="border-b px-2 py-2 whitespace-nowrap" key={label}>
													{label}
												</th>
											))}
										</tr>
									</thead>
									<tbody>
										{ledgerRows(
											moveRows.slice((currentMovementPage - 1) * 20, currentMovementPage * 20)
										).map((cells, index) => (
											<tr key={moveRows[(currentMovementPage - 1) * 20 + index]!.id}>
												{cells.map((cell, cellIndex) => (
													<td
														data-label={ledgerHeaders[cellIndex]}
														className="border-b px-2 py-2"
														key={cellIndex}
													>
														{cell}
													</td>
												))}
											</tr>
										))}
									</tbody>
								</table>
							</RecordTableViewport>
							{moveRows.length ? (
								<div className="flex items-center justify-end gap-2 text-sm">
									<Button
										size="sm"
										variant="outline"
										disabled={currentMovementPage === 1}
										onClick={() => setMovementPage(currentMovementPage - 1)}
									>
										Previous
									</Button>
									<span>
										{currentMovementPage} of {movementPages}
									</span>
									<Button
										size="sm"
										variant="outline"
										disabled={currentMovementPage === movementPages}
										onClick={() => setMovementPage(currentMovementPage + 1)}
									>
										Next
									</Button>
								</div>
							) : (
								<p className="text-muted-foreground text-sm">No matching stock movements.</p>
							)}
						</div>
					</TabsContent>

					<TabsContent value="available" className="mt-0">
						<div className="bg-background rounded-lg border p-4">
							<div className="mb-3 grid gap-2 md:grid-cols-4">
								<input
									value={search}
									onChange={event => setSearch(event.target.value)}
									placeholder="Search code, description, office"
									className="rounded-md border px-3 py-2 text-sm md:col-span-2"
								/>
								<select
									value={categoryFilter}
									onChange={event => setCategoryFilter(event.target.value as ItemCategory | "All")}
									className="rounded-md border px-3 py-2 text-sm"
								>
									<option value="All">All Categories</option>
									<option value="Supplies/Materials">Supplies / Materials</option>
									<option value="Semi-Expendable">Semi-Expendable</option>
									<option value="PPE">PPE</option>
								</select>
								<div className="flex gap-2">
									<select
										value={stockFilter}
										onChange={event => setStockFilter(event.target.value as StockStatus | "All")}
										className="flex-1 rounded-md border px-3 py-2 text-sm"
									>
										<option value="All">All Stock</option>
										<option value="In Stock">In Stock</option>
										<option value="Low Stock">Low Stock</option>
									</select>
									<select
										value={lifecycleFilter}
										onChange={event =>
											setLifecycleFilter(event.target.value as LifecycleStatus | "All")
										}
										className="flex-1 rounded-md border px-3 py-2 text-sm"
									>
										<option value="All">All Status</option>
										<option value="Active">Active</option>
										<option value="Unserviceable">Unserviceable</option>
										<option value="Lost">Lost</option>
										<option value="Damaged">Damaged</option>
										<option value="Transferred">Transferred</option>
										<option value="Disposed">Disposed</option>
									</select>
								</div>
							</div>

							<RecordTableViewport
								appearance="source-document"
								sizing="natural"
								label="Available inventory records"
							>
								<table
									className="dark:divide-border w-full min-w-[1080px] divide-y divide-gray-200 text-sm"
									aria-label="Available inventory"
								>
									<thead className="bg-muted/80">
										<tr>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold uppercase">
												Unit ID
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold uppercase">
												Barcode
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold uppercase">
												Item
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold uppercase">
												Batch
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold uppercase">
												Category
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold uppercase">
												Office / WH
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold uppercase">
												Expiry
											</th>
											<th className="px-3 py-2.5 text-right text-[11px] font-semibold uppercase">
												Unit Cost
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold uppercase">
												Status
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold uppercase">
												Lifecycle
											</th>
											<th className="px-3 py-2.5 text-center text-[11px] font-semibold uppercase">
												Alerts
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold uppercase">
												Actions
											</th>
										</tr>
									</thead>
									<tbody>
										{paginatedAvailableRows.map(unit => {
											const item = itemByCode.get(unit.itemCode)
											const itemUnits = unitsByItem.get(unit.itemCode) ?? []
											const alertReasons = unit.alertReasons
											return (
												<tr key={unit.unitId} className="hover:bg-muted border-b align-top">
													<td className="px-3 py-2 font-mono text-xs">{unit.unitId}</td>
													<td className="px-3 py-2">
														<CentralizedBarcode
															value={unit.barcode}
															displayValue={false}
															height={24}
															width={1}
														/>
														<p className="text-muted-foreground mt-1 text-xs">{unit.barcode}</p>
													</td>
													<td className="px-3 py-2">
														<p className="font-medium">{unit.description}</p>
														<p className="text-muted-foreground text-xs">
															{unit.itemCode} · {unit.uom}
														</p>
													</td>
													<td className="text-muted-foreground px-3 py-2 text-xs">
														{unit.batchNo}
													</td>
													<td className="text-muted-foreground px-3 py-2 text-xs">
														{unit.category}
													</td>
													<td className="text-muted-foreground px-3 py-2 text-xs">
														<p>{unit.officeWarehouse}</p>
														<p className="text-zinc-400">FC: {unit.fundCluster}</p>
													</td>
													<td className="px-3 py-2 text-xs">
														{unit.expiryDate ? formatDate(unit.expiryDate) : "—"}
													</td>
													<td className="px-3 py-2 text-right text-xs">
														₱{unit.unitCost.toLocaleString("en-PH", { minimumFractionDigits: 2 })}
													</td>
													<td className="px-3 py-2">
														<span
															className={`inline-flex rounded-full px-2 py-0.5 text-xs ${stockStatusClass(unit.stockStatus)}`}
														>
															{unit.stockStatus}
														</span>
													</td>
													<td className="px-3 py-2">
														<span
															className={`inline-flex rounded-full px-2 py-0.5 text-xs ${lifecycleClass(unit.lifecycleStatus)}`}
														>
															{unit.lifecycleStatus}
														</span>
													</td>
													<td className="px-3 py-2 text-center">
														{alertReasons.length > 0 ? (
															<HoverCard>
																<HoverCardTrigger>
																	<span className="inline-flex h-2.5 w-2.5 rounded-full bg-rose-500" />
																</HoverCardTrigger>
																<HoverCardContent className="w-72 p-3 text-xs">
																	<p className="mb-2 font-semibold text-rose-700 dark:text-rose-300">
																		Alert reasons
																	</p>
																	<ul className="list-disc space-y-1 pl-4">
																		{alertReasons.map(reason => (
																			<li key={`${unit.itemCode}-${reason}`}>{reason}</li>
																		))}
																	</ul>
																</HoverCardContent>
															</HoverCard>
														) : (
															<span className="text-xs text-slate-400">—</span>
														)}
													</td>
													<td className="px-3 py-2">
														<DataTableRowActions
															row={unit}
															onView={() => {
																if (item) setUnitViewerItem(item)
															}}
															customActions={
																[
																	{
																		label: "View Units",
																		onClick: () => {
																			if (item) setUnitViewerItem(item)
																		},
																	},
																	{
																		label: "Record Physical Count",
																		onClick: () => {
																			if (item) openCountModal(item)
																		},
																	},
																	{
																		label: "View Batches",
																		onClick: () => {
																			if (item) setViewBatchesItem(item)
																		},
																	},
																	{
																		label: "Edit",
																		onClick: () => {
																			if (item) openEditItem(item)
																		},
																	},
																	{
																		label: "Print Barcode",
																		onClick: () => {
																			const selected = itemUnits.find(
																				candidate => candidate.unitId === unit.unitId
																			)
																			if (selected) setSelectedLabelUnit(selected)
																		},
																	},
																	item
																		? {
																				label: "Mark Returned Units Available",
																				onClick: () => {
																					const related = issuedRows.find(
																						row => row.stockNo === item.itemCode
																					)
																					if (related) markReturnedUnitsAvailable(related)
																				},
																			}
																		: null,
																	{
																		label: "Delete",
																		onClick: () => {
																			if (item) deleteItem(item)
																		},
																	},
																].filter(Boolean) as Array<{
																	label: string
																	onClick: (target: unknown) => void
																}>
															}
														/>
													</td>
												</tr>
											)
										})}
										{paginatedAvailableRows.length === 0 && (
											<tr>
												<td
													colSpan={12}
													className="text-muted-foreground px-3 py-8 text-center text-sm"
												>
													No available inventory items found.
												</td>
											</tr>
										)}
									</tbody>
								</table>
							</RecordTableViewport>
							<ModulePagination
								page={itemsPage}
								totalPages={availableTotalPages}
								onPageChange={setItemsPage}
								pageSize={pageSize}
								onPageSizeChange={size => {
									setPageSize(size)
									setItemsPage(1)
								}}
							/>
						</div>

						<div className="bg-background mt-4 rounded-lg border p-4">
							<div className="mb-3 flex items-center justify-between gap-3">
								<h3 className="text-sm font-semibold">Physical Count (Recent)</h3>
								<Button type="button" variant="outline" onClick={() => openCountModal()}>
									Record Physical Count
								</Button>
							</div>
							<RecordTableViewport
								appearance="source-document"
								sizing="natural"
								label="Recent physical count records"
							>
								<table
									className="dark:divide-border w-full min-w-[620px] divide-y divide-gray-200 text-sm"
									aria-label="Recent physical counts"
								>
									<thead className="bg-muted">
										<tr>
											<th className="px-3 py-2 text-left text-xs font-semibold uppercase">
												Count ID
											</th>
											<th className="px-3 py-2 text-left text-xs font-semibold uppercase">Item</th>
											<th className="px-3 py-2 text-right text-xs font-semibold uppercase">Book</th>
											<th className="px-3 py-2 text-right text-xs font-semibold uppercase">
												Physical
											</th>
											<th className="px-3 py-2 text-right text-xs font-semibold uppercase">
												Variance
											</th>
											<th className="px-3 py-2 text-left text-xs font-semibold uppercase">
												Status
											</th>
											<th className="px-3 py-2 text-left text-xs font-semibold uppercase">
												Action
											</th>
										</tr>
									</thead>
									<tbody>
										{recentCounts.length === 0 && (
											<tr>
												<td
													colSpan={7}
													className="text-muted-foreground px-3 py-8 text-center text-sm"
												>
													No physical counts yet.
												</td>
											</tr>
										)}
										{recentCounts.map(entry => (
											<tr key={entry.id} className="border-b">
												<td className="px-3 py-2 font-mono text-xs">{entry.id}</td>
												<td className="px-3 py-2">
													<p className="font-medium">{entry.description}</p>
													<p className="text-muted-foreground text-xs">{entry.itemCode}</p>
												</td>
												<td className="px-3 py-2 text-right">{entry.bookQty}</td>
												<td className="px-3 py-2 text-right">{entry.physicalQty}</td>
												<td
													className={`px-3 py-2 text-right font-medium ${entry.variance === 0 ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}
												>
													{entry.variance > 0 ? "+" : ""}
													{entry.variance}
												</td>
												<td className="px-3 py-2">
													<Badge variant={entry.reconciled ? "default" : "secondary"}>
														{entry.reconciled ? "Reconciled" : "Pending"}
													</Badge>
												</td>
												<td className="px-3 py-2">
													{!entry.reconciled ? (
														<RowActionsMenu label={`Actions for ${entry.id}`}>
															<Button
																type="button"
																variant="outline"
																size="sm"
																onClick={() => reconcileCount(entry)}
															>
																Reconcile
															</Button>
														</RowActionsMenu>
													) : (
														<span className="text-muted-foreground text-xs">Done</span>
													)}
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</RecordTableViewport>
						</div>
					</TabsContent>

					<TabsContent value="issued" className="mt-0">
						<div className="bg-background rounded-lg border p-4">
							<div className="mb-3 flex items-center justify-between gap-3">
								<p className="text-muted-foreground text-sm">
									Issued records are tracked at unit level and reflected in Issued Items Tracker.
								</p>
								<Link
									href={"/supply/issued-items" as Route}
									className="text-primary text-sm underline-offset-4 hover:underline"
								>
									Open Issued Items Tracker
								</Link>
							</div>
							<RecordTableViewport
								appearance="source-document"
								sizing="natural"
								label="Issued inventory records"
							>
								<table
									className="dark:divide-border w-full min-w-[940px] divide-y divide-gray-200 text-sm"
									aria-label="Issued inventory"
								>
									<thead className="bg-muted">
										<tr>
											<th className="px-3 py-2 text-left text-xs font-semibold uppercase">
												Unit ID
											</th>
											<th className="px-3 py-2 text-left text-xs font-semibold uppercase">
												Barcode
											</th>
											<th className="px-3 py-2 text-left text-xs font-semibold uppercase">Item</th>
											<th className="px-3 py-2 text-left text-xs font-semibold uppercase">Batch</th>
											<th className="px-3 py-2 text-left text-xs font-semibold uppercase">
												Category
											</th>
											<th className="px-3 py-2 text-left text-xs font-semibold uppercase">
												Unit Status
											</th>
											<th className="px-3 py-2 text-left text-xs font-semibold uppercase">
												Latest Issued At
											</th>
											<th className="px-3 py-2 text-left text-xs font-semibold uppercase">
												Issued To
											</th>
											<th className="px-3 py-2 text-left text-xs font-semibold uppercase">RIS</th>
											<th className="px-3 py-2 text-left text-xs font-semibold uppercase">
												Tracker Status
											</th>
										</tr>
									</thead>
									<tbody>
										{paginatedIssuedRows.length === 0 && (
											<tr>
												<td
													colSpan={10}
													className="text-muted-foreground px-3 py-8 text-center text-sm"
												>
													No issued units found.
												</td>
											</tr>
										)}
										{paginatedIssuedRows.map(unit => {
											return (
												<tr key={`issued-${unit.unitId}`} className="border-b">
													<td className="px-3 py-2 font-mono text-xs">{unit.unitId}</td>
													<td className="px-3 py-2">
														<CentralizedBarcode
															value={unit.barcode}
															displayValue={false}
															height={24}
															width={1}
														/>
														<p className="text-muted-foreground mt-1 text-xs">{unit.barcode}</p>
													</td>
													<td className="px-3 py-2">
														<p className="font-medium">{unit.description}</p>
														<p className="text-muted-foreground text-xs">{unit.itemCode}</p>
													</td>
													<td className="text-muted-foreground px-3 py-2 text-xs">
														{unit.batchNo}
													</td>
													<td className="text-muted-foreground px-3 py-2 text-xs">
														{unit.category}
													</td>
													<td className="px-3 py-2 text-xs">
														<span
															className={`inline-flex rounded-full px-2 py-0.5 text-xs ${unitStatusClass(unit.status)}`}
														>
															{unit.status}
														</span>
													</td>
													<td className="text-muted-foreground px-3 py-2 text-xs">
														{unit.issuedAt ? formatDateTime(unit.issuedAt) : "—"}
													</td>
													<td className="text-muted-foreground px-3 py-2 text-xs">
														{unit.issuedTo || "—"}
													</td>
													<td className="px-3 py-2 text-xs">{unit.risNo ?? "—"}</td>
													<td className="px-3 py-2 text-xs">
														{unit.trackerAction ?? unit.trackerStatus ?? "—"}
													</td>
												</tr>
											)
										})}
									</tbody>
								</table>
							</RecordTableViewport>
							<ModulePagination
								page={issuedPage}
								totalPages={issuedTotalPages}
								onPageChange={setIssuedPage}
								pageSize={pageSize}
								onPageSizeChange={size => {
									setPageSize(size)
									setIssuedPage(1)
								}}
							/>
						</div>
					</TabsContent>
				</Tabs>
				<Dialog
					open={movementId !== null}
					onOpenChange={open => {
						if (!open && !movementPending) setMovementId(null)
					}}
				>
					<DialogContent>
						<DialogHeader>
							<DialogTitle>Record stock movement</DialogTitle>
							<DialogDescription>
								Record a receipt or issue against an active inventory item.
							</DialogDescription>
						</DialogHeader>
						<form onSubmit={saveMovement} className="grid gap-3 sm:grid-cols-2">
							<label className="grid gap-1 text-sm sm:col-span-2">
								Inventory item
								<select name="itemId" className="bg-background rounded-md border p-2" required>
									<option value="">Select an item</option>
									{items
										.filter(item => item.lifecycleStatus === "Active")
										.map(item => (
											<option key={item.id} value={item.id}>
												{item.itemCode} · {item.description}
											</option>
										))}
								</select>
							</label>
							<label className="grid gap-1 text-sm">
								Movement
								<select
									name="direction"
									className="bg-background rounded-md border p-2"
									value={movementDirection}
									onChange={event => setMovementDirection(event.target.value as "in" | "out")}
								>
									<option value="in">Stock in</option>
									<option value="out">Stock out</option>
								</select>
							</label>
							<label className="grid gap-1 text-sm">
								Quantity
								<input
									name="quantity"
									className="bg-background rounded-md border p-2"
									type="number"
									min="1"
									max="500"
									defaultValue="1"
									required
								/>
							</label>
							<label className="grid gap-1 text-sm">
								Movement date
								<input
									name="date"
									className="bg-background rounded-md border p-2"
									type="date"
									defaultValue={new Intl.DateTimeFormat("en-CA", {
										timeZone: "Asia/Manila",
									}).format(new Date())}
									required
								/>
							</label>
							<label className="grid gap-1 text-sm">
								Source document
								<input
									name="reference"
									className="bg-background rounded-md border p-2"
									maxLength={120}
									required
								/>
							</label>
							<label className="grid gap-1 text-sm">
								{movementDirection === "out" ? "Recipient" : "Supplier"}
								<input
									name="party"
									className="bg-background rounded-md border p-2"
									maxLength={120}
									required={movementDirection === "out"}
								/>
							</label>
							<label className="grid gap-1 text-sm">
								Remarks
								<input
									name="remarks"
									className="bg-background rounded-md border p-2"
									maxLength={500}
								/>
							</label>
							<DialogFooter className="sm:col-span-2">
								<Button
									type="button"
									variant="outline"
									disabled={movementPending}
									onClick={() => setMovementId(null)}
								>
									Cancel
								</Button>
								<Button disabled={movementPending} type="submit">
									{movementPending ? "Recording…" : "Record movement"}
								</Button>
							</DialogFooter>
						</form>
					</DialogContent>
				</Dialog>
			</div>

			{itemModalOpen && (
				<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
					<div className="bg-background flex max-h-[92vh] w-full max-w-3xl flex-col rounded-2xl shadow-2xl">
						<div className="flex items-start justify-between border-b px-6 py-5">
							<div>
								<p className="text-base font-semibold">
									{itemModalMode === "create" ? "Register Inventory Item" : "Edit Inventory Item"}
								</p>
								<p className="text-muted-foreground mt-0.5 text-sm">
									{itemModalMode === "create"
										? "Create item and serialized unit barcodes per quantity."
										: `Editing ${itemForm.itemCode}`}
								</p>
							</div>
							<button
								onClick={() => setItemModalOpen(false)}
								className="dark:hover:bg-muted/65 rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400"
							>
								×
							</button>
						</div>

						<div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
							{itemModalMode === "create" && (
								<div className="rounded-lg border border-blue-200 bg-blue-50/70 p-4 dark:border-blue-800 dark:bg-blue-950/70">
									<label className="flex items-center gap-2 text-sm font-medium text-blue-800 dark:text-blue-300">
										<input
											type="checkbox"
											checked={iarSource}
											onChange={event => {
												setIarSource(event.target.checked)
												setIarItemKey("")
											}}
										/>
										Import from IAR item
									</label>
									{iarSource && iarQuery.isLoading ? (
										<p role="status" className="mt-2 text-sm">
											Loading inspection records…
										</p>
									) : null}
									{iarSource && iarQuery.isError ? (
										<p role="status" className="mt-2 text-sm">
											Inspection records are unavailable. Enter the item and its supporting document
											reference below.
										</p>
									) : null}
									{iarSource && (
										<select
											value={iarItemKey}
											disabled={iarQuery.isLoading || iarQuery.isError}
											onChange={event => {
												const key = event.target.value
												setIarItemKey(key)
												const selected = iarItemOptions.find(option => option.key === key)
												if (!selected) return
												setItemForm(prev => ({
													...prev,
													itemCode: selected.stockNo,
													description: selected.description,
													uom: selected.unit,
													unitCost: selected.unitCost,
													quantity: selected.quantity,
													propertyDocRef: selected.reference,
												}))
											}}
											className="bg-background mt-2 w-full rounded-lg border border-blue-200 px-3 py-2 text-sm dark:border-blue-800"
										>
											<option value="">Select IAR item</option>
											{iarItemOptions.map(option => (
												<option key={option.key} value={option.key}>
													{option.stockNo ? `[${option.stockNo}] ` : ""}
													{option.description} — {option.unit}
												</option>
											))}
										</select>
									)}
								</div>
							)}

							<div className="grid gap-3 sm:grid-cols-2">
								<div>
									<label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
										Item Code *
									</label>
									<input
										value={itemForm.itemCode}
										onChange={event =>
											setItemForm(prev => ({ ...prev, itemCode: event.target.value }))
										}
										className="bg-background dark:border-border w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
										disabled={itemModalMode === "edit"}
									/>
								</div>
								<div>
									<label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
										Category *
									</label>
									<select
										value={itemForm.category}
										onChange={event =>
											setItemForm(prev => ({
												...prev,
												category: event.target.value as ItemCategory,
											}))
										}
										className="bg-background dark:border-border w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
									>
										<option value="Supplies/Materials">Supplies / Materials</option>
										<option value="Semi-Expendable">Semi-Expendable</option>
										<option value="PPE">PPE</option>
									</select>
								</div>
							</div>

							<div>
								<label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
									Description *
								</label>
								<input
									value={itemForm.description}
									onChange={event =>
										setItemForm(prev => ({ ...prev, description: event.target.value }))
									}
									className="bg-background dark:border-border w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
								/>
							</div>

							<div className="grid gap-3 sm:grid-cols-3">
								<div>
									<label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
										UOM *
									</label>
									<input
										value={itemForm.uom}
										onChange={event => setItemForm(prev => ({ ...prev, uom: event.target.value }))}
										className="bg-background dark:border-border w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
									/>
								</div>
								<div>
									<label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
										Unit Cost
									</label>
									<input
										type="number"
										min={0}
										step="0.01"
										value={itemForm.unitCost}
										onChange={event =>
											setItemForm(prev => ({ ...prev, unitCost: event.target.value }))
										}
										className="bg-background dark:border-border w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
									/>
								</div>
								<div>
									<label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
										Min Stock
									</label>
									<input
										type="number"
										min={0}
										value={itemForm.minStock}
										onChange={event =>
											setItemForm(prev => ({ ...prev, minStock: event.target.value }))
										}
										className="bg-background dark:border-border w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
									/>
								</div>
							</div>

							<div className="grid gap-3 sm:grid-cols-4">
								<div>
									<label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
										Fund Cluster *
									</label>
									<input
										value={itemForm.fundCluster}
										onChange={event =>
											setItemForm(prev => ({ ...prev, fundCluster: event.target.value }))
										}
										className="bg-background dark:border-border w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
									/>
								</div>
								<div>
									<label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
										Office / Warehouse *
									</label>
									<input
										value={itemForm.officeWarehouse}
										onChange={event =>
											setItemForm(prev => ({ ...prev, officeWarehouse: event.target.value }))
										}
										className="bg-background dark:border-border w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
									/>
								</div>
								<div>
									<label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
										Picking Criteria
									</label>
									<select
										value={itemForm.pickingCriteria}
										onChange={event =>
											setItemForm(prev => ({ ...prev, pickingCriteria: event.target.value }))
										}
										className="bg-background dark:border-border w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
									>
										<option value="">Auto (item/rule-based)</option>
										<option value="FIFO">FIFO - Oldest first</option>
										<option value="LIFO">LIFO - Newest first</option>
										<option value="FEFO">FEFO - Expires soonest</option>
									</select>
								</div>
								{itemModalMode === "create" && (
									<div>
										<label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
											Initial Quantity *
										</label>
										<input
											type="number"
											min={0}
											value={itemForm.quantity}
											onChange={event =>
												setItemForm(prev => ({ ...prev, quantity: event.target.value }))
											}
											disabled={iarSource}
											className="bg-background disabled:bg-muted dark:border-border w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
										/>
									</div>
								)}
							</div>

							{needsAccountability && (
								<div className="grid gap-3 sm:grid-cols-3">
									<div>
										<label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
											Accountable Officer
										</label>
										<input
											value={itemForm.accountableOfficer}
											onChange={event =>
												setItemForm(prev => ({ ...prev, accountableOfficer: event.target.value }))
											}
											className="bg-background dark:border-border w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
										/>
									</div>
									<div>
										<label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
											Office Assignment
										</label>
										<input
											value={itemForm.officeAssignment}
											onChange={event =>
												setItemForm(prev => ({ ...prev, officeAssignment: event.target.value }))
											}
											className="bg-background dark:border-border w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
										/>
									</div>
									<div>
										<label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
											ICS/PAR Ref
										</label>
										<input
											value={itemForm.propertyDocRef}
											onChange={event =>
												setItemForm(prev => ({ ...prev, propertyDocRef: event.target.value }))
											}
											className="bg-background dark:border-border w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
										/>
									</div>
								</div>
							)}

							{itemModalMode === "create" && (
								<div className="dark:border-border space-y-3 rounded-lg border border-slate-200 p-4">
									<div className="flex items-center justify-between">
										<p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
											Batch / Lot Tracking
										</p>
										<span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-medium text-rose-600 dark:bg-rose-950/40 dark:text-rose-400">
											Required
										</span>
									</div>
									<div className="grid gap-2 sm:grid-cols-4">
										<input
											value={batchDraftForm.batchNo}
											onChange={event =>
												setBatchDraftForm(prev => ({ ...prev, batchNo: event.target.value }))
											}
											placeholder="Batch no"
											className="dark:border-border rounded-lg border border-slate-200 px-3 py-2 text-sm"
										/>
										<input
											type="date"
											value={batchDraftForm.mfgDate}
											onChange={event =>
												setBatchDraftForm(prev => ({ ...prev, mfgDate: event.target.value }))
											}
											className="dark:border-border rounded-lg border border-slate-200 px-3 py-2 text-sm"
										/>
										<input
											type="date"
											value={batchDraftForm.expiryDate}
											onChange={event =>
												setBatchDraftForm(prev => ({ ...prev, expiryDate: event.target.value }))
											}
											className="dark:border-border rounded-lg border border-slate-200 px-3 py-2 text-sm"
										/>
										<div className="flex gap-1">
											<input
												type="number"
												min={1}
												value={batchDraftForm.qty}
												onChange={event =>
													setBatchDraftForm(prev => ({ ...prev, qty: event.target.value }))
												}
												placeholder="Qty"
												className="dark:border-border flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm"
											/>
											<button
												type="button"
												onClick={addPendingBatch}
												className="rounded-lg bg-teal-600 px-3 text-sm font-bold text-white hover:bg-teal-700"
											>
												+
											</button>
										</div>
									</div>

									{pendingBatches.length > 0 ? (
										<div className="overflow-hidden rounded-lg border border-teal-200 dark:border-teal-800">
											<table data-app-table="" className="w-full text-xs">
												<thead className="bg-teal-50 dark:bg-teal-950/40">
													<tr>
														<th className="px-3 py-1.5 text-left">Batch</th>
														<th className="px-3 py-1.5 text-left">Mfg Date</th>
														<th className="px-3 py-1.5 text-left">Expiry</th>
														<th className="px-3 py-1.5 text-right">Qty</th>
														<th className="px-3 py-1.5 text-right">Action</th>
													</tr>
												</thead>
												<tbody>
													{pendingBatches.map((batch, index) => (
														<tr key={`${batch.batchNo}-${index}`} className="border-t">
															<td className="px-3 py-1.5">{batch.batchNo}</td>
															<td className="px-3 py-1.5">{batch.mfgDate}</td>
															<td className="px-3 py-1.5">{batch.expiryDate || "—"}</td>
															<td className="px-3 py-1.5 text-right">{batch.qty}</td>
															<td className="px-3 py-1.5 text-right">
																<button
																	type="button"
																	onClick={() =>
																		setPendingBatches(prev =>
																			prev.filter((_, rowIndex) => rowIndex !== index)
																		)
																	}
																	className="text-rose-600 hover:underline dark:text-rose-400"
																>
																	Remove
																</button>
															</td>
														</tr>
													))}
												</tbody>
											</table>
										</div>
									) : (
										<p className="text-xs text-slate-500 dark:text-slate-400">
											At least one batch is required.
										</p>
									)}

									<p className="text-xs text-slate-600 dark:text-slate-300">
										Initial Qty: <strong>{itemForm.quantity || 0}</strong> · Batch total:{" "}
										<strong>
											{pendingBatches.reduce(
												(sum, batch) => sum + Math.max(0, Math.floor(asNumber(batch.qty))),
												0
											)}
										</strong>
									</p>
								</div>
							)}
						</div>

						{itemError && (
							<div className="border-t border-rose-100 bg-rose-50 px-6 py-3 text-sm text-rose-600 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-400">
								{itemError}
							</div>
						)}

						<div className="bg-muted flex items-center justify-end gap-2 border-t px-6 py-4">
							<button
								onClick={() => setItemModalOpen(false)}
								className="hover:bg-background dark:border-border rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-700 dark:text-slate-300"
							>
								Cancel
							</button>
							<button
								onClick={async () => {
									setItemSaving(true)
									await new Promise(resolve => setTimeout(resolve, 350))
									const saved = saveItem()
									setItemSaving(false)
									if (saved) setItemModalOpen(false)
								}}
								disabled={itemSaving}
								className="bg-primary hover:bg-primary/90 rounded-lg px-5 py-2 text-sm font-medium text-white disabled:opacity-70"
							>
								{itemSaving
									? "Saving..."
									: itemModalMode === "create"
										? "Register Item"
										: "Update Item"}
							</button>
						</div>
					</div>
				</div>
			)}

			<CreateRecordModal
				open={countModalOpen}
				onOpenChange={setCountModalOpen}
				title="Record Physical Count"
				description="Enter actual count and reconcile from the table to update serialized available stock."
				createLabel="Save Count"
				error={countError}
				onCreate={async () => {
					if (savePhysicalCount()) setCountModalOpen(false)
				}}
				onReset={() => setCountForm({ ...EMPTY_COUNT_FORM })}
				form={countFormPane}
				preview={countPreviewPane}
			/>

			<Dialog
				open={Boolean(unitViewerItem)}
				onOpenChange={open => {
					if (!open) {
						setUnitViewerItem(null)
						setUnitStatusFilter("All")
					}
				}}
			>
				<DialogContent className="sm:max-w-5xl">
					<DialogHeader>
						<DialogTitle>
							Serialized Units — {unitViewerItem?.itemCode}{" "}
							{unitViewerItem ? `(${unitViewerItem.description})` : ""}
						</DialogTitle>
						<DialogDescription>
							Each quantity unit has its own barcode and lifecycle status.
						</DialogDescription>
					</DialogHeader>
					<div className="space-y-3">
						<div className="flex flex-wrap items-center gap-2">
							<select
								value={unitStatusFilter}
								onChange={event => setUnitStatusFilter(event.target.value as UnitStatusFilter)}
								className="rounded-md border px-3 py-2 text-sm"
							>
								<option value="All">All Status</option>
								<option value="available">Available</option>
								<option value="issued">Issued</option>
								<option value="in_transit_return">In Transit Return</option>
								<option value="lost">Lost</option>
								<option value="damaged">Damaged</option>
								<option value="disposed">Disposed</option>
							</select>
							<p className="text-muted-foreground text-xs">
								Showing {unitViewerRows.length} unit(s)
							</p>
						</div>
						<div className="max-h-[60vh] overflow-auto rounded-md border">
							<table
								data-app-table=""
								className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm"
							>
								<thead className="bg-muted">
									<tr>
										<th className="px-3 py-2 text-left text-xs font-semibold uppercase">Unit ID</th>
										<th className="px-3 py-2 text-left text-xs font-semibold uppercase">Barcode</th>
										<th className="px-3 py-2 text-left text-xs font-semibold uppercase">Batch</th>
										<th className="px-3 py-2 text-left text-xs font-semibold uppercase">Status</th>
										<th className="px-3 py-2 text-left text-xs font-semibold uppercase">Expiry</th>
										<th className="px-3 py-2 text-left text-xs font-semibold uppercase">Issued</th>
										<th className="px-3 py-2 text-left text-xs font-semibold uppercase">Action</th>
									</tr>
								</thead>
								<tbody>
									{unitViewerRows.length === 0 && (
										<tr>
											<td
												colSpan={7}
												className="text-muted-foreground px-3 py-8 text-center text-sm"
											>
												No units found for this filter.
											</td>
										</tr>
									)}
									{unitViewerRows.map(unit => (
										<tr key={unit.unitId} className="border-b align-top">
											<td className="px-3 py-2 font-mono text-xs">{unit.unitId}</td>
											<td className="px-3 py-2">
												<CentralizedBarcode
													value={unit.barcode}
													height={24}
													width={1}
													fontSize={10}
												/>
												<p className="text-muted-foreground mt-1 text-[11px]">{unit.barcode}</p>
											</td>
											<td className="px-3 py-2 text-xs">{unit.batchNo}</td>
											<td className="px-3 py-2 text-xs">
												<span
													className={`inline-flex rounded-full px-2 py-0.5 ${unitStatusClass(unit.status)}`}
												>
													{unit.status}
												</span>
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs">
												{unit.expiryDate ? formatDate(unit.expiryDate) : "No expiry"}
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs">
												{unit.issuedAt ? formatDateTime(unit.issuedAt) : "—"}
											</td>
											<td className="px-3 py-2">
												<RowActionsMenu label={`Actions for ${unit.unitId}`}>
													<Button
														type="button"
														variant="outline"
														size="sm"
														onClick={() => setSelectedLabelUnit(unit)}
													>
														View Barcode
													</Button>
												</RowActionsMenu>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</div>
					<DialogFooter>
						<Button type="button" variant="outline" onClick={() => setUnitViewerItem(null)}>
							Close
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<Dialog
				open={Boolean(selectedLabelUnit)}
				onOpenChange={open => {
					if (!open) setSelectedLabelUnit(null)
				}}
			>
				<DialogContent className="sm:max-w-md">
					<DialogHeader>
						<DialogTitle>Unit Barcode</DialogTitle>
						<DialogDescription>{selectedLabelUnit?.unitId}</DialogDescription>
					</DialogHeader>
					{selectedLabelUnit ? (
						<div className="bg-background space-y-3 rounded-lg border p-4 text-center">
							<p className="text-muted-foreground text-xs">{selectedLabelUnit.itemDescription}</p>
							<CentralizedBarcode
								value={selectedLabelUnit.barcode}
								width={1.3}
								height={52}
								fontSize={10}
							/>
							<p className="font-mono text-xs text-slate-700 dark:text-slate-300">
								{selectedLabelUnit.barcode}
							</p>
							<p className="text-muted-foreground text-xs">
								Batch: {selectedLabelUnit.batchNo}
								{selectedLabelUnit.expiryDate
									? ` · Exp ${formatDate(selectedLabelUnit.expiryDate)}`
									: ""}
							</p>
						</div>
					) : null}
					<DialogFooter>
						<Button type="button" variant="outline" onClick={() => setSelectedLabelUnit(null)}>
							Close
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{viewBatchesItem && (
				<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
					<div className="bg-background flex max-h-[90vh] w-full max-w-3xl flex-col rounded-xl shadow-2xl">
						<div className="flex items-start justify-between border-b px-6 py-4">
							<div>
								<p className="text-base font-semibold">Batch / Lot Tracking</p>
								<p className="text-muted-foreground mt-0.5 text-sm">
									{viewBatchesItem.itemCode} — {viewBatchesItem.description}
								</p>
							</div>
							<button
								onClick={() => setViewBatchesItem(null)}
								className="dark:hover:bg-muted/65 rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400"
							>
								×
							</button>
						</div>

						<div className="flex-1 overflow-y-auto p-4">
							<table data-app-table="" className="w-full text-sm">
								<thead className="bg-muted">
									<tr>
										<th className="px-3 py-2 text-left text-xs font-semibold uppercase">Batch</th>
										<th className="px-3 py-2 text-left text-xs font-semibold uppercase">
											Mfg Date
										</th>
										<th className="px-3 py-2 text-left text-xs font-semibold uppercase">Expiry</th>
										<th className="px-3 py-2 text-right text-xs font-semibold uppercase">
											On Hand
										</th>
										<th className="px-3 py-2 text-left text-xs font-semibold uppercase">Status</th>
									</tr>
								</thead>
								<tbody>
									{batchLots
										.filter(batch => batch.itemCode === viewBatchesItem.itemCode)
										.sort((a, b) => {
											const aTime = a.expiryDate
												? new Date(a.expiryDate).getTime()
												: Number.MAX_SAFE_INTEGER
											const bTime = b.expiryDate
												? new Date(b.expiryDate).getTime()
												: Number.MAX_SAFE_INTEGER
											return aTime - bTime
										})
										.map(batch => (
											<tr key={batch.id} className="border-b">
												<td className="px-3 py-2 font-mono text-xs">{batch.batchNo}</td>
												<td className="text-muted-foreground px-3 py-2 text-xs">
													{batch.mfgDate ? formatDate(batch.mfgDate) : "—"}
												</td>
												<td className="text-muted-foreground px-3 py-2 text-xs">
													{batch.expiryDate ? formatDate(batch.expiryDate) : "No expiry"}
												</td>
												<td className="px-3 py-2 text-right font-medium">{batch.onHand}</td>
												<td className="px-3 py-2">
													<span
														className={`inline-flex rounded-full px-2 py-0.5 text-xs ${batchStatusClass(batch.status)}`}
													>
														{batch.status}
													</span>
												</td>
											</tr>
										))}
								</tbody>
							</table>
						</div>
						<div className="bg-muted flex justify-end border-t px-6 py-3">
							<Button type="button" variant="outline" onClick={() => setViewBatchesItem(null)}>
								Close
							</Button>
						</div>
					</div>
				</div>
			)}
		</PsmsModulePage>
	)
}
