"use client"

import { useMemo, useRef, useState } from "react"
import Link from "next/link"
import {
	AlertCircleIcon,
	CheckmarkCircle02Icon,
	Copy01Icon,
	File01Icon,
	NoteIcon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import Barcode from "react-barcode"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/core/components/ui/hover-card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import { useInspectionAndAcceptanceReportsQuery } from "@/features/gam/inspection-and-acceptance-reports/api/use-inspection-and-acceptance-reports"

// ─── Types ───────────────────────────────────────────────────────────────────

type ItemCategory = "Supplies/Materials" | "Semi-Expendable" | "PPE"
type LifecycleStatus = "Active" | "Unserviceable" | "Lost" | "Damaged" | "Transferred" | "Disposed"
type StockStatus = "In Stock" | "Low Stock" | "Out of Stock"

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

type DocumentType =
	| "IAR"
	| "RIS"
	| "ICS"
	| "PAR"
	| "Adjustment"
	| "Return"
	| "Transfer"
	| "PhysicalCount"
type AdjustmentMode = "Increase" | "Decrease"

type BatchStatus = "Healthy" | "Near Expiry" | "Expired"
type BatchRow = {
	id: string
	itemCode: string
	itemName: string
	category: string
	batchNo: string
	mfgDate: string
	expiryDate: string
	onHand: number
	warehouse: string
	status: BatchStatus
}
type BatchDraft = { batchNo: string; mfgDate: string; expiryDate: string; qty: string }
const EMPTY_BATCH_DRAFT: BatchDraft = { batchNo: "", mfgDate: "", expiryDate: "", qty: "" }
const EMPTY_BATCH_LOTS: BatchRow[] = []

type StockMovement = {
	id: string
	date: string
	itemId: string
	itemCode: string
	description: string
	documentType: DocumentType
	adjustmentMode?: AdjustmentMode
	adjustmentReason?: string
	quantity: number
	referenceDoc: string
	enteredBy: string
	backdatedReason?: string
	qtyBefore: number
	qtyAfter: number
	remarks?: string
}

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

// ─── Constants ───────────────────────────────────────────────────────────────

const DOCUMENT_TYPES_BY_CATEGORY: Record<ItemCategory, DocumentType[]> = {
	"Supplies/Materials": ["IAR", "RIS", "Adjustment", "Return"],
	"Semi-Expendable": ["IAR", "ICS", "Adjustment", "Return", "Transfer"],
	"PPE": ["IAR", "PAR", "Adjustment", "Transfer"],
}

// Each doc type links to the relevant GAM form page
const FORM_LINKS: Record<
	string,
	{ label: string; href: string; description: string; color: string }
> = {
	IAR: {
		label: "IAR",
		href: "/reports/iar",
		description: "Inspection and Acceptance Report — records received goods from supplier",
		color: "bg-blue-50 border-blue-200 text-blue-700",
	},
	RIS: {
		label: "RIS",
		href: "/reports/ris",
		description: "Requisition and Issue Slip — issues supplies to requesting office",
		color: "bg-emerald-50 border-emerald-200 text-emerald-700",
	},
	ICS: {
		label: "ICS",
		href: "/reports/ics",
		description: "Inventory Custodian Slip — assigns semi-expendable property to an officer",
		color: "bg-violet-50 border-violet-200 text-violet-700",
	},
	PAR: {
		label: "PAR",
		href: "/reports/par",
		description: "Property Acknowledgement Receipt — assigns PPE to an accountable officer",
		color: "bg-amber-50 border-amber-200 text-amber-700",
	},
}

const ADJUSTMENT_REASONS = [
	"Physical Count Adjustment",
	"Spoilage/Expired",
	"System Correction",
	"Donated",
	"Lost",
	"Other",
]

const LIFECYCLE_STATUSES: LifecycleStatus[] = [
	"Active",
	"Unserviceable",
	"Lost",
	"Damaged",
	"Transferred",
	"Disposed",
]

// ─── Dummy / Seed Data ────────────────────────────────────────────────────────

const SEED_ITEMS: InventoryItem[] = [
	{
		id: "ITEM-0001",
		itemCode: "SUP-BP-A4",
		description: "Bond Paper, A4, 80gsm",
		category: "Supplies/Materials",
		uom: "ream",
		fundCluster: "101",
		officeWarehouse: "Supply Office",
		unitCost: 280,
		quantity: 100,
		minStock: 20,
		stockStatus: "In Stock",
		lifecycleStatus: "Active",
		createdAt: "2026-01-10T08:00:00Z",
		updatedAt: "2026-03-01T09:00:00Z",
	},
	{
		id: "ITEM-0002",
		itemCode: "SUP-INK-HP",
		description: "Printer Ink Cartridge, HP 680, Black",
		category: "Supplies/Materials",
		uom: "piece",
		fundCluster: "101",
		officeWarehouse: "Supply Office",
		unitCost: 450,
		quantity: 3,
		minStock: 5,
		stockStatus: "Low Stock",
		lifecycleStatus: "Active",
		createdAt: "2026-01-15T08:00:00Z",
		updatedAt: "2026-02-20T14:00:00Z",
	},
	{
		id: "ITEM-0003",
		itemCode: "SUP-BP-BIC",
		description: "Ballpen, BIC, Blue, Fine Tip",
		category: "Supplies/Materials",
		uom: "piece",
		fundCluster: "101",
		officeWarehouse: "Supply Office",
		unitCost: 12,
		quantity: 0,
		minStock: 50,
		stockStatus: "Out of Stock",
		lifecycleStatus: "Active",
		createdAt: "2026-01-10T08:00:00Z",
		updatedAt: "2026-03-05T10:00:00Z",
	},
	{
		id: "ITEM-0004",
		itemCode: "SEP-LAP-HP",
		description: "Laptop Computer, HP ProBook 450 G9, 8GB RAM",
		category: "Semi-Expendable",
		uom: "unit",
		fundCluster: "101",
		officeWarehouse: "IT Section",
		unitCost: 45000,
		quantity: 5,
		minStock: 2,
		stockStatus: "In Stock",
		lifecycleStatus: "Active",
		accountableOfficer: "Maria Santos",
		officeAssignment: "Finance Division",
		propertyDocRef: "ICS-2026-001",
		createdAt: "2026-01-20T08:00:00Z",
		updatedAt: "2026-02-10T11:00:00Z",
	},
	{
		id: "ITEM-0005",
		itemCode: "SEP-CALC-CAS",
		description: "Calculator, Casio MX-120B, 12-Digit",
		category: "Semi-Expendable",
		uom: "unit",
		fundCluster: "101",
		officeWarehouse: "Supply Office",
		unitCost: 850,
		quantity: 2,
		minStock: 3,
		stockStatus: "Low Stock",
		lifecycleStatus: "Active",
		accountableOfficer: "Ana Reyes",
		officeAssignment: "Budget Section",
		propertyDocRef: "ICS-2026-002",
		createdAt: "2026-01-22T08:00:00Z",
		updatedAt: "2026-02-18T09:00:00Z",
	},
	{
		id: "ITEM-0006",
		itemCode: "PPE-CHAIR-OFF",
		description: "Office Chair, Ergonomic, Black Mesh",
		category: "PPE",
		uom: "unit",
		fundCluster: "101",
		officeWarehouse: "General Services",
		unitCost: 8500,
		quantity: 12,
		minStock: 5,
		stockStatus: "In Stock",
		lifecycleStatus: "Active",
		accountableOfficer: "Jose Reyes",
		officeAssignment: "Administrative Division",
		propertyDocRef: "PAR-2026-001",
		createdAt: "2026-01-25T08:00:00Z",
		updatedAt: "2026-02-15T13:00:00Z",
	},
	{
		id: "ITEM-0007",
		itemCode: "PPE-CAB-STEEL",
		description: "Filing Cabinet, 4-Drawer, Steel, Gray",
		category: "PPE",
		uom: "unit",
		fundCluster: "101",
		officeWarehouse: "General Services",
		unitCost: 12000,
		quantity: 4,
		minStock: 5,
		stockStatus: "Low Stock",
		lifecycleStatus: "Active",
		accountableOfficer: "Juan Cruz",
		officeAssignment: "Records Section",
		propertyDocRef: "PAR-2026-002",
		createdAt: "2026-01-28T08:00:00Z",
		updatedAt: "2026-03-01T08:00:00Z",
	},
	{
		id: "ITEM-0008",
		itemCode: "SUP-MARK-WB",
		description: "Whiteboard Marker, Assorted, Set of 4",
		category: "Supplies/Materials",
		uom: "set",
		fundCluster: "101",
		officeWarehouse: "Supply Office",
		unitCost: 95,
		quantity: 15,
		minStock: 5,
		stockStatus: "In Stock",
		lifecycleStatus: "Active",
		createdAt: "2026-02-01T08:00:00Z",
		updatedAt: "2026-02-25T10:00:00Z",
	},
]

const SEED_MOVEMENTS: StockMovement[] = [
	{
		id: "MOV-0001",
		date: "2026-01-10",
		itemId: "ITEM-0001",
		itemCode: "SUP-BP-A4",
		description: "Bond Paper, A4, 80gsm",
		documentType: "IAR",
		quantity: 200,
		referenceDoc: "IAR-2026-001",
		enteredBy: "supply.officer",
		qtyBefore: 0,
		qtyAfter: 200,
		remarks: "Initial stock from PO-2026-001",
	},
	{
		id: "MOV-0002",
		date: "2026-03-01",
		itemId: "ITEM-0001",
		itemCode: "SUP-BP-A4",
		description: "Bond Paper, A4, 80gsm",
		documentType: "RIS",
		quantity: 100,
		referenceDoc: "RIS-2026-001",
		enteredBy: "supply.officer",
		qtyBefore: 200,
		qtyAfter: 100,
		remarks: "Issued to Finance Division",
	},
	{
		id: "MOV-0003",
		date: "2026-01-15",
		itemId: "ITEM-0002",
		itemCode: "SUP-INK-HP",
		description: "Printer Ink Cartridge, HP 680, Black",
		documentType: "IAR",
		quantity: 10,
		referenceDoc: "IAR-2026-002",
		enteredBy: "supply.officer",
		qtyBefore: 0,
		qtyAfter: 10,
		remarks: "Initial stock received",
	},
	{
		id: "MOV-0004",
		date: "2026-02-20",
		itemId: "ITEM-0002",
		itemCode: "SUP-INK-HP",
		description: "Printer Ink Cartridge, HP 680, Black",
		documentType: "RIS",
		quantity: 7,
		referenceDoc: "RIS-2026-002",
		enteredBy: "supply.officer",
		qtyBefore: 10,
		qtyAfter: 3,
		remarks: "Issued to IT Section",
	},
	{
		id: "MOV-0005",
		date: "2026-01-20",
		itemId: "ITEM-0004",
		itemCode: "SEP-LAP-HP",
		description: "Laptop Computer, HP ProBook 450 G9, 8GB RAM",
		documentType: "IAR",
		quantity: 8,
		referenceDoc: "IAR-2026-003",
		enteredBy: "supply.officer",
		qtyBefore: 0,
		qtyAfter: 8,
		remarks: "From PO-2026-002",
	},
	{
		id: "MOV-0006",
		date: "2026-02-10",
		itemId: "ITEM-0004",
		itemCode: "SEP-LAP-HP",
		description: "Laptop Computer, HP ProBook 450 G9, 8GB RAM",
		documentType: "ICS",
		quantity: 3,
		referenceDoc: "ICS-2026-001",
		enteredBy: "supply.officer",
		qtyBefore: 8,
		qtyAfter: 5,
		remarks: "Issued to Maria Santos — Finance Division",
	},
	{
		id: "MOV-0007",
		date: "2026-01-25",
		itemId: "ITEM-0006",
		itemCode: "PPE-CHAIR-OFF",
		description: "Office Chair, Ergonomic, Black Mesh",
		documentType: "IAR",
		quantity: 15,
		referenceDoc: "IAR-2026-004",
		enteredBy: "supply.officer",
		qtyBefore: 0,
		qtyAfter: 15,
		remarks: "From PO-2026-003",
	},
	{
		id: "MOV-0008",
		date: "2026-02-15",
		itemId: "ITEM-0006",
		itemCode: "PPE-CHAIR-OFF",
		description: "Office Chair, Ergonomic, Black Mesh",
		documentType: "PAR",
		quantity: 3,
		referenceDoc: "PAR-2026-001",
		enteredBy: "supply.officer",
		qtyBefore: 15,
		qtyAfter: 12,
		remarks: "Assigned to Jose Reyes — Administrative Division",
	},
	{
		id: "MOV-0009",
		date: "2026-03-05",
		itemId: "ITEM-0003",
		itemCode: "SUP-BP-BIC",
		description: "Ballpen, BIC, Blue, Fine Tip",
		documentType: "Adjustment",
		adjustmentMode: "Decrease",
		adjustmentReason: "Spoilage/Expired",
		quantity: 25,
		referenceDoc: "ADJ-2026-001",
		enteredBy: "supply.officer",
		qtyBefore: 25,
		qtyAfter: 0,
		remarks: "Ink dried out — batch damaged",
	},
]

const SEED_COUNTS: PhysicalCountEntry[] = [
	{
		id: "CNT-0001",
		itemId: "ITEM-0001",
		itemCode: "SUP-BP-A4",
		description: "Bond Paper, A4, 80gsm",
		uom: "ream",
		bookQty: 100,
		physicalQty: 98,
		variance: -2,
		countDate: "2026-03-10",
		countedBy: "supply.officer",
		remarks: "2 reams found damaged during count",
		reconciled: false,
	},
]

// ─── Form constants ───────────────────────────────────────────────────────────

const EMPTY_ITEM_FORM = {
	itemCode: "",
	description: "",
	category: "Supplies/Materials" as ItemCategory,
	uom: "",
	fundCluster: "",
	officeWarehouse: "",
	unitCost: "0",
	minStock: "5",
	accountableOfficer: "",
	officeAssignment: "",
	propertyDocRef: "",
	pickingCriteria: "",
}

const EMPTY_MOVEMENT_FORM = {
	itemId: "",
	documentType: "IAR" as DocumentType,
	adjustmentMode: "Increase" as AdjustmentMode,
	adjustmentReason: ADJUSTMENT_REASONS[0],
	quantity: "1",
	date: new Date().toISOString().slice(0, 10),
	referenceDoc: "",
	backdatedReason: "",
	remarks: "",
}

const EMPTY_COUNT_FORM = {
	itemId: "",
	physicalQty: "0",
	countDate: new Date().toISOString().slice(0, 10),
	countedBy: "",
	remarks: "",
}

// ─── Row Actions Dropdown ────────────────────────────────────────────────────

function RowActions({
	actions,
}: {
	actions: { label: string; onClick: () => void; danger?: boolean }[]
}) {
	const [open, setOpen] = useState(false)
	return (
		<div
			className="relative inline-block"
			onBlur={e => {
				if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false)
			}}
		>
			<button
				onClick={() => setOpen(v => !v)}
				className="text-muted-foreground hover:bg-muted flex h-7 w-7 items-center justify-center rounded-full"
				tabIndex={0}
			>
				<span className="text-base font-bold tracking-widest">⋯</span>
			</button>
			{open && (
				<div className="absolute top-8 right-0 z-30 min-w-[148px] overflow-hidden rounded-lg border bg-white shadow-lg">
					{actions.map(a => (
						<button
							key={a.label}
							tabIndex={0}
							onClick={() => {
								a.onClick()
								setOpen(false)
							}}
							className={`hover:bg-muted/60 block w-full px-3 py-2 text-left text-sm ${a.danger ? "text-rose-600" : ""}`}
						>
							{a.label}
						</button>
					))}
				</div>
			)}
		</div>
	)
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function computeStockStatus(qty: number, minStock: number): StockStatus {
	if (qty <= 0) return "Out of Stock"
	if (qty <= minStock) return "Low Stock"
	return "In Stock"
}

function computeBatchStatus(expiryDate: string): BatchStatus {
	const days = Math.floor((new Date(expiryDate).getTime() - Date.now()) / 86400000)
	if (days < 0) return "Expired"
	if (days <= 30) return "Near Expiry"
	return "Healthy"
}

function stockStatusCls(status: StockStatus) {
	if (status === "In Stock") return "bg-emerald-100 text-emerald-700"
	if (status === "Low Stock") return "bg-amber-100 text-amber-700"
	return "bg-rose-100 text-rose-700"
}

function lifecycleCls(status: LifecycleStatus) {
	if (status === "Active") return "bg-blue-100 text-blue-700"
	if (status === "Unserviceable") return "bg-orange-100 text-orange-700"
	if (status === "Disposed") return "bg-gray-200 text-gray-600"
	return "bg-red-100 text-red-700"
}

function formatDate(iso: string) {
	if (!iso) return ""
	return new Date(iso).toLocaleDateString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
	})
}

function generateId(prefix: string, n: number) {
	return `${prefix}-${String(n + 1).padStart(4, "0")}`
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function Page() {
	const { value: items, setValue: setItems } = useGamCollectionState<InventoryItem[]>({
		moduleKey: "supply-inventory-item",
		collectionKey: "items-v3",
		initialValue: SEED_ITEMS,
	})
	const { value: movements, setValue: setMovements } = useGamCollectionState<StockMovement[]>({
		moduleKey: "supply-inventory-item",
		collectionKey: "movements-v3",
		initialValue: SEED_MOVEMENTS,
	})
	const { value: physCounts, setValue: setPhysCounts } = useGamCollectionState<
		PhysicalCountEntry[]
	>({
		moduleKey: "supply-inventory-item",
		collectionKey: "phys-counts-v3",
		initialValue: SEED_COUNTS,
	})
	const { value: batchLots, setValue: setBatchLots } = useGamCollectionState<BatchRow[]>({
		moduleKey: "supply-batch-expiry-monitoring",
		collectionKey: "batches",
		initialValue: EMPTY_BATCH_LOTS,
	})
	const { data: iarRecords = [] } = useInspectionAndAcceptanceReportsQuery()

	const [activeTab, setActiveTab] = useState("items")

	// Item modal
	const [itemModalOpen, setItemModalOpen] = useState(false)
	const [itemModalMode, setItemModalMode] = useState<"create" | "edit">("create")
	const [editingItemId, setEditingItemId] = useState<string | null>(null)
	const [itemForm, setItemForm] = useState({ ...EMPTY_ITEM_FORM })
	const [itemError, setItemError] = useState<string | null>(null)
	const [itemSaving, setItemSaving] = useState(false)
	const [pendingBatches, setPendingBatches] = useState<BatchDraft[]>([])
	const [batchDraftForm, setBatchDraftForm] = useState<BatchDraft>({ ...EMPTY_BATCH_DRAFT })

	// Movement modal
	const [movModalOpen, setMovModalOpen] = useState(false)
	const [movForm, setMovForm] = useState({ ...EMPTY_MOVEMENT_FORM })
	const [movError, setMovError] = useState<string | null>(null)

	// Physical count modal
	const [countModalOpen, setCountModalOpen] = useState(false)
	const [countForm, setCountForm] = useState({ ...EMPTY_COUNT_FORM })
	const [countError, setCountError] = useState<string | null>(null)

	// Lifecycle modal
	const [lifecycleItem, setLifecycleItem] = useState<InventoryItem | null>(null)
	const [lifecycleStatus, setLifecycleStatus] = useState<LifecycleStatus>("Active")
	const [lifecycleModalOpen, setLifecycleModalOpen] = useState(false)

	// Barcode / QR label
	const [labelItem, setLabelItem] = useState<InventoryItem | null>(null)
	const [copiedItemId, setCopiedItemId] = useState<string | null>(null)
	const labelRef = useRef<HTMLDivElement>(null)

	// View batches modal
	const [viewBatchesItem, setViewBatchesItem] = useState<InventoryItem | null>(null)

	// IAR import source
	const [iarSource, setIarSource] = useState(false)
	const [iarItemKey, setIarItemKey] = useState("")

	// Filters / pagination
	const [search, setSearch] = useState("")
	const [categoryFilter, setCategoryFilter] = useState<ItemCategory | "All">("All")
	const [stockFilter, setStockFilter] = useState<StockStatus | "All">("All")
	const [lifecycleFilter, setLifecycleFilter] = useState<LifecycleStatus | "All">("All")
	const [movSearch, setMovSearch] = useState("")
	const [movDocFilter, setMovDocFilter] = useState<DocumentType | "All">("All")
	const [itemsPage, setItemsPage] = useState(1)
	const [movPage, setMovPage] = useState(1)
	const [countPage, setCountPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)

	// ── Derived ──
	const selectedMovItem = useMemo(
		() => items.find(i => i.id === movForm.itemId),
		[items, movForm.itemId]
	)

	const docTypes = useMemo(() => {
		if (!selectedMovItem) return ["IAR", "Adjustment"]
		return DOCUMENT_TYPES_BY_CATEGORY[selectedMovItem.category]
	}, [selectedMovItem])

	const metrics = useMemo(() => {
		const activeItems = items.filter(i => i.lifecycleStatus === "Active")
		return {
			total: items.length,
			lowStock: activeItems.filter(i => i.stockStatus === "Low Stock").length,
			outOfStock: activeItems.filter(i => i.stockStatus === "Out of Stock").length,
			totalValue: items.reduce((s, i) => s + i.quantity * i.unitCost, 0),
		}
	}, [items])

	const filteredItems = useMemo(() => {
		return items.filter(item => {
			const matchCat = categoryFilter === "All" || item.category === categoryFilter
			const matchStock = stockFilter === "All" || item.stockStatus === stockFilter
			const matchLife = lifecycleFilter === "All" || item.lifecycleStatus === lifecycleFilter
			const text =
				`${item.itemCode} ${item.description} ${item.officeWarehouse} ${item.fundCluster}`.toLowerCase()
			const matchSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchCat && matchStock && matchLife && matchSearch
		})
	}, [items, categoryFilter, stockFilter, lifecycleFilter, search])

	const filteredMovements = useMemo(() => {
		return movements.filter(m => {
			const matchDoc = movDocFilter === "All" || m.documentType === movDocFilter
			const text = `${m.itemCode} ${m.description} ${m.referenceDoc}`.toLowerCase()
			const matchSearch = movSearch.trim().length === 0 || text.includes(movSearch.toLowerCase())
			return matchDoc && matchSearch
		})
	}, [movements, movDocFilter, movSearch])

	const itemsTotalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize))
	const movTotalPages = Math.max(1, Math.ceil(filteredMovements.length / pageSize))
	const countTotalPages = Math.max(1, Math.ceil(physCounts.length / pageSize))

	const paginatedItems = useMemo(() => {
		const start = (itemsPage - 1) * pageSize
		return filteredItems.slice(start, start + pageSize)
	}, [filteredItems, itemsPage, pageSize])

	const paginatedMovements = useMemo(() => {
		const start = (movPage - 1) * pageSize
		return filteredMovements.slice(start, start + pageSize)
	}, [filteredMovements, movPage, pageSize])

	const paginatedCounts = useMemo(() => {
		const start = (countPage - 1) * pageSize
		return physCounts.slice(start, start + pageSize)
	}, [physCounts, countPage, pageSize])

	const alerts = useMemo(() => {
		const result: Array<{
			severity: "warning" | "error" | "info"
			message: string
			itemCode: string
		}> = []
		for (const item of items) {
			if (item.lifecycleStatus !== "Active") continue
			if (item.stockStatus === "Out of Stock")
				result.push({
					severity: "error",
					message: `Out of stock — ${item.description}`,
					itemCode: item.itemCode,
				})
			else if (item.stockStatus === "Low Stock")
				result.push({
					severity: "warning",
					message: `Low stock (${item.quantity} ${item.uom}) — ${item.description}`,
					itemCode: item.itemCode,
				})
		}
		const unreconciledCounts = physCounts.filter(c => !c.reconciled && c.variance !== 0)
		for (const c of unreconciledCounts) {
			result.push({
				severity: "info",
				message: `Unreconciled variance (${c.variance > 0 ? "+" : ""}${c.variance}) — ${c.description} on ${formatDate(c.countDate)}`,
				itemCode: c.itemCode,
			})
		}
		return result
	}, [items, physCounts])

	const iarItemOptions = useMemo(() => {
		const opts: Array<{
			key: string
			stockNo: string
			description: string
			unit: string
			unitCost: string
			quantity: string
		}> = []
		for (const iar of iarRecords) {
			for (const item of iar.items ?? []) {
				if ((item.description ?? "").trim()) {
					opts.push({
						key: `${iar.iarNo}__${item.stockNo ?? item.description}`,
						stockNo: item.stockNo ?? "",
						description: item.description ?? "",
						unit: item.unit ?? "",
						unitCost: item.unitCost ?? "0",
						quantity: item.quantity ?? "0",
					})
				}
			}
		}
		return opts
	}, [iarRecords])

	// ── Item CRUD ──
	function openCreateItem() {
		setItemForm({ ...EMPTY_ITEM_FORM })
		setItemError(null)
		setEditingItemId(null)
		setPendingBatches([])
		setBatchDraftForm({ ...EMPTY_BATCH_DRAFT })
		setItemModalMode("create")
		setItemModalOpen(true)
	}

	function openEditItem(item: InventoryItem) {
		setItemForm({
			itemCode: item.itemCode,
			description: item.description,
			category: item.category,
			uom: item.uom,
			fundCluster: item.fundCluster,
			officeWarehouse: item.officeWarehouse,
			unitCost: String(item.unitCost),
			minStock: String(item.minStock),
			accountableOfficer: item.accountableOfficer ?? "",
			officeAssignment: item.officeAssignment ?? "",
			propertyDocRef: item.propertyDocRef ?? "",
			pickingCriteria: item.pickingCriteria ?? "",
		})
		setItemError(null)
		setEditingItemId(item.id)
		setItemModalMode("edit")
		setItemModalOpen(true)
	}

	// ── Delete item ──
	function deleteItem(itemId: string) {
		setItems(prev => prev.filter(i => i.id !== itemId))
	}

	function saveItem() {
		setItemError(null)
		if (!itemForm.itemCode.trim()) {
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
		if (itemModalMode === "create" && pendingBatches.length === 0) {
			setItemError("At least one batch / lot entry is required.")
			return false
		}
		const unitCost = Number(itemForm.unitCost)
		const minStock = Number(itemForm.minStock)
		const initialQty = Math.max(0, Number(itemForm.quantity) || 0)
		if (!Number.isFinite(unitCost) || unitCost < 0) {
			setItemError("Unit Cost must be a valid number.")
			return false
		}

		if (itemModalMode === "create") {
			const duplicate = items.find(
				i => i.itemCode.toLowerCase() === itemForm.itemCode.trim().toLowerCase()
			)
			if (duplicate) {
				setItemError("Item Code already exists.")
				return false
			}
			const newItem: InventoryItem = {
				id: generateId("ITEM", items.length),
				itemCode: itemForm.itemCode.trim().toUpperCase(),
				description: itemForm.description.trim(),
				category: itemForm.category,
				uom: itemForm.uom.trim(),
				fundCluster: itemForm.fundCluster.trim(),
				officeWarehouse: itemForm.officeWarehouse.trim(),
				unitCost,
				quantity: initialQty,
				minStock,
				stockStatus: computeStockStatus(initialQty, minStock),
				lifecycleStatus: "Active",
				accountableOfficer: itemForm.accountableOfficer.trim() || undefined,
				officeAssignment: itemForm.officeAssignment.trim() || undefined,
				propertyDocRef: itemForm.propertyDocRef.trim() || undefined,
				pickingCriteria: (itemForm.pickingCriteria as "FIFO" | "LIFO" | "FEFO") || undefined,
				createdAt: new Date().toISOString(),
				updatedAt: new Date().toISOString(),
			}
			setItems(prev => [newItem, ...prev])
			// Save pending batches to supply-batch-expiry-monitoring
			if (pendingBatches.length > 0) {
				const newBatches: BatchRow[] = pendingBatches.map((b, i) => ({
					id: `B-${Date.now()}-${i}`,
					itemCode: newItem.itemCode,
					itemName: newItem.description,
					category: newItem.category,
					batchNo: b.batchNo,
					mfgDate: b.mfgDate,
					expiryDate: b.expiryDate,
					onHand: Math.max(0, Number(b.qty) || 0),
					warehouse: newItem.officeWarehouse,
					status: computeBatchStatus(b.expiryDate),
				}))
				setBatchLots(prev => [...newBatches, ...prev])
				setPendingBatches([])
			}
		} else {
			if (!editingItemId) return false
			setItems(prev =>
				prev.map(i => {
					if (i.id !== editingItemId) return i
					return {
						...i,
						description: itemForm.description.trim(),
						category: itemForm.category,
						uom: itemForm.uom.trim(),
						fundCluster: itemForm.fundCluster.trim(),
						officeWarehouse: itemForm.officeWarehouse.trim(),
						unitCost,
						minStock,
						stockStatus: computeStockStatus(i.quantity, minStock),
						accountableOfficer: itemForm.accountableOfficer.trim() || undefined,
						officeAssignment: itemForm.officeAssignment.trim() || undefined,
						propertyDocRef: itemForm.propertyDocRef.trim() || undefined,
						pickingCriteria: (itemForm.pickingCriteria as "FIFO" | "LIFO" | "FEFO") || undefined,
						updatedAt: new Date().toISOString(),
					}
				})
			)
		}
		return true
	}

	// ── Movement posting ──
	function openMovModal(itemId?: string) {
		const resolvedItem = itemId
			? items.find(i => i.id === itemId)
			: items.find(i => i.lifecycleStatus === "Active")
		const firstDoc = resolvedItem ? DOCUMENT_TYPES_BY_CATEGORY[resolvedItem.category][0] : "IAR"
		setMovForm({
			...EMPTY_MOVEMENT_FORM,
			itemId: itemId ?? resolvedItem?.id ?? "",
			documentType: firstDoc,
			date: new Date().toISOString().slice(0, 10),
		})
		setMovError(null)
		setMovModalOpen(true)
	}

	function postMovement() {
		setMovError(null)
		const item = items.find(i => i.id === movForm.itemId)
		if (!item) {
			setMovError("Select a valid item.")
			return false
		}
		if (!movForm.referenceDoc.trim()) {
			setMovError("Reference document is required.")
			return false
		}
		const qty = Number(movForm.quantity)
		if (!Number.isFinite(qty) || qty <= 0) {
			setMovError("Quantity must be greater than zero.")
			return false
		}
		const today = new Date().toISOString().slice(0, 10)
		if (movForm.date > today) {
			setMovError("Transaction date cannot be in the future.")
			return false
		}
		if (movForm.date < today && movForm.backdatedReason.trim().length < 5) {
			setMovError("Backdated transactions require a reason (min 5 characters).")
			return false
		}

		const issuanceDoc = ["RIS", "ICS", "PAR"].includes(movForm.documentType)
		const receiptDoc = movForm.documentType === "IAR"
		const isAdjust = movForm.documentType === "Adjustment"
		const isReturn = movForm.documentType === "Return"
		const isTransfer = movForm.documentType === "Transfer"

		let delta = 0
		if (receiptDoc || isReturn) delta = qty
		else if (issuanceDoc) delta = -qty
		else if (isAdjust) delta = movForm.adjustmentMode === "Increase" ? qty : -qty
		else if (isTransfer) delta = -qty

		const qtyAfter = item.quantity + delta
		if (qtyAfter < 0) {
			setMovError("Posting blocked: negative stock balance is not allowed.")
			return false
		}

		const newMovement: StockMovement = {
			id: generateId("MOV", movements.length),
			date: movForm.date,
			itemId: item.id,
			itemCode: item.itemCode,
			description: item.description,
			documentType: movForm.documentType,
			adjustmentMode: movForm.documentType === "Adjustment" ? movForm.adjustmentMode : undefined,
			adjustmentReason:
				movForm.documentType === "Adjustment" ? movForm.adjustmentReason : undefined,
			quantity: qty,
			referenceDoc: movForm.referenceDoc.trim(),
			enteredBy: "supply.officer",
			backdatedReason: movForm.date < today ? movForm.backdatedReason.trim() : undefined,
			qtyBefore: item.quantity,
			qtyAfter,
			remarks: movForm.remarks.trim() || undefined,
		}

		setMovements(prev => [newMovement, ...prev])
		setItems(prev =>
			prev.map(i => {
				if (i.id !== item.id) return i
				return {
					...i,
					quantity: qtyAfter,
					stockStatus: computeStockStatus(qtyAfter, i.minStock),
					updatedAt: new Date().toISOString(),
				}
			})
		)
		return true
	}

	// ── Physical count ──
	function openCountModal() {
		const firstActive = items.find(i => i.lifecycleStatus === "Active")
		setCountForm({ ...EMPTY_COUNT_FORM, itemId: firstActive?.id ?? "" })
		setCountError(null)
		setCountModalOpen(true)
	}

	function saveCount() {
		setCountError(null)
		const item = items.find(i => i.id === countForm.itemId)
		if (!item) {
			setCountError("Select a valid item.")
			return false
		}
		if (!countForm.countedBy.trim()) {
			setCountError("Counted By is required.")
			return false
		}
		const physQty = Number(countForm.physicalQty)
		if (!Number.isFinite(physQty) || physQty < 0) {
			setCountError("Physical quantity must be zero or greater.")
			return false
		}
		const variance = physQty - item.quantity
		const entry: PhysicalCountEntry = {
			id: generateId("CNT", physCounts.length),
			itemId: item.id,
			itemCode: item.itemCode,
			description: item.description,
			uom: item.uom,
			bookQty: item.quantity,
			physicalQty: physQty,
			variance,
			countDate: countForm.countDate,
			countedBy: countForm.countedBy.trim(),
			remarks: countForm.remarks.trim(),
			reconciled: false,
		}
		setPhysCounts(prev => [entry, ...prev])
		return true
	}

	function reconcileCount(countId: string) {
		const entry = physCounts.find(c => c.id === countId)
		if (!entry) return
		const item = items.find(i => i.id === entry.itemId)
		if (!item) return
		setItems(prev =>
			prev.map(i => {
				if (i.id !== entry.itemId) return i
				return {
					...i,
					quantity: entry.physicalQty,
					stockStatus: computeStockStatus(entry.physicalQty, i.minStock),
					updatedAt: new Date().toISOString(),
				}
			})
		)
		setMovements(prev => [
			{
				id: generateId("MOV", prev.length),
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
				remarks: `Physical count reconciled. Variance: ${entry.variance > 0 ? "+" : ""}${entry.variance}`,
			},
			...prev,
		])
		setPhysCounts(prev => prev.map(c => (c.id === countId ? { ...c, reconciled: true } : c)))
	}

	// ── Lifecycle update ──
	function openLifecycleModal(item: InventoryItem) {
		setLifecycleItem(item)
		setLifecycleStatus(item.lifecycleStatus)
		setLifecycleModalOpen(true)
	}

	function saveLifecycle() {
		if (!lifecycleItem) return
		setItems(prev =>
			prev.map(i => {
				if (i.id !== lifecycleItem.id) return i
				return { ...i, lifecycleStatus: lifecycleStatus, updatedAt: new Date().toISOString() }
			})
		)
		setLifecycleModalOpen(false)
	}

	// ── Form panes ──
	const inputCls =
		"w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400"
	const inputSmCls =
		"w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400"
	const labelCls = "mb-1 block text-xs font-medium text-slate-600"
	const needsAccountability = itemForm.category === "Semi-Expendable" || itemForm.category === "PPE"

	const itemFormPane = (
		<div className="space-y-6">
			{/* IAR Import */}
			{itemModalMode === "create" && (
				<div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4">
					<div className="flex items-center gap-2.5">
						<input
							type="checkbox"
							id="from-iar"
							checked={iarSource}
							onChange={e => {
								setIarSource(e.target.checked)
								setIarItemKey("")
								if (!e.target.checked)
									setItemForm(p => ({
										...p,
										itemCode: "",
										description: "",
										uom: "",
										unitCost: "0",
									}))
							}}
							className="accent-primary h-4 w-4"
						/>
						<label htmlFor="from-iar" className="text-sm font-semibold text-blue-800">
							Import from Inspection &amp; Acceptance Report
						</label>
					</div>
					{iarSource && (
						<select
							value={iarItemKey}
							onChange={e => {
								const key = e.target.value
								setIarItemKey(key)
								const found = iarItemOptions.find(o => o.key === key)
								if (found)
									setItemForm(p => ({
										...p,
										itemCode: found.stockNo || p.itemCode,
										description: found.description,
										uom: found.unit,
										unitCost: found.unitCost,
										quantity: found.quantity,
									}))
							}}
							className="mt-3 w-full rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm shadow-sm"
						>
							<option value="">— Select IAR item to auto-fill —</option>
							{iarItemOptions.map(opt => (
								<option key={opt.key} value={opt.key}>
									{opt.stockNo ? `[${opt.stockNo}] ` : ""}
									{opt.description} — {opt.unit}
								</option>
							))}
						</select>
					)}
				</div>
			)}

			{/* Item Identity */}
			<div className="space-y-3">
				<p className="text-[11px] font-semibold tracking-widest text-slate-400 uppercase">
					Item Identity
				</p>
				<div className="grid gap-3 sm:grid-cols-2">
					<div>
						<label className={labelCls}>Item Code *</label>
						<input
							value={itemForm.itemCode}
							onChange={e => setItemForm(p => ({ ...p, itemCode: e.target.value }))}
							placeholder="e.g. SUP-BP-A4"
							className={inputCls}
							disabled={itemModalMode === "edit"}
						/>
					</div>
					<div>
						<label className={labelCls}>Category *</label>
						<select
							value={itemForm.category}
							onChange={e => setItemForm(p => ({ ...p, category: e.target.value as ItemCategory }))}
							className={inputCls}
						>
							<option value="Supplies/Materials">Supplies / Materials</option>
							<option value="Semi-Expendable">Semi-Expendable Property</option>
							<option value="PPE">Property, Plant &amp; Equipment (PPE)</option>
						</select>
					</div>
				</div>
				<div>
					<label className={labelCls}>Description *</label>
					<input
						value={itemForm.description}
						onChange={e => setItemForm(p => ({ ...p, description: e.target.value }))}
						placeholder="Full item description"
						className={inputCls}
					/>
				</div>
			</div>

			{/* Stock Details */}
			<div className="space-y-3">
				<p className="text-[11px] font-semibold tracking-widest text-slate-400 uppercase">
					Stock Details
				</p>
				<div className="grid gap-3 sm:grid-cols-2">
					<div>
						<label className={labelCls}>Unit of Measure *</label>
						<input
							value={itemForm.uom}
							onChange={e => setItemForm(p => ({ ...p, uom: e.target.value }))}
							placeholder="pc, box, ream…"
							className={inputCls}
						/>
					</div>
					<div>
						<label className={labelCls}>Unit Cost (₱)</label>
						<input
							type="number"
							min={0}
							step="0.01"
							value={itemForm.unitCost}
							onChange={e => setItemForm(p => ({ ...p, unitCost: e.target.value }))}
							className={inputCls}
						/>
					</div>
					<div>
						<label className={labelCls}>Min Stock Level</label>
						<input
							type="number"
							min={0}
							value={itemForm.minStock}
							onChange={e => setItemForm(p => ({ ...p, minStock: e.target.value }))}
							className={inputCls}
						/>
					</div>
					<div>
						<label className={labelCls}>
							Picking Criteria
							<span className="ml-1.5 text-[10px] text-blue-600">(for RIS batch allocation)</span>
						</label>
						<select
							value={itemForm.pickingCriteria}
							onChange={e => setItemForm(p => ({ ...p, pickingCriteria: e.target.value }))}
							className={inputCls}
						>
							<option value="">Auto (use warehouse rule)</option>
							<option value="FIFO">FIFO — First In, First Out (oldest first)</option>
							<option value="LIFO">LIFO — Last In, First Out (newest first)</option>
							<option value="FEFO">FEFO — First to Expire, First Out (expires soonest)</option>
						</select>
						{itemForm.pickingCriteria ? (
							<p className="mt-1 text-[10px] text-blue-600">
								✓ Item-level override: <strong>{itemForm.pickingCriteria}</strong> will be used for
								RIS issuance
							</p>
						) : (
							<p className="mt-1 text-[10px] text-slate-500">
								Will use picking rule based on category + warehouse (configure in Picking Criteria
								page)
							</p>
						)}
					</div>
					{itemModalMode === "create" && (
						<div>
							<label className={labelCls}>
								Initial Quantity
								{iarSource && (
									<span className="ml-1.5 text-[10px] text-blue-600">(from IAR — read-only)</span>
								)}
							</label>
							<input
								type="number"
								min={0}
								step="1"
								value={itemForm.quantity}
								onChange={e => setItemForm(p => ({ ...p, quantity: e.target.value }))}
								placeholder="0"
								disabled={iarSource}
								className={`${inputCls}${iarSource ? "!bg-slate-50 !text-slate-400" : ""}`}
							/>
						</div>
					)}
				</div>
			</div>

			{/* Location */}
			<div className="space-y-3">
				<p className="text-[11px] font-semibold tracking-widest text-slate-400 uppercase">
					Location
				</p>
				<div className="grid gap-3 sm:grid-cols-2">
					<div>
						<label className={labelCls}>Fund Cluster *</label>
						<select
							value={itemForm.fundCluster}
							onChange={e => setItemForm(p => ({ ...p, fundCluster: e.target.value }))}
							className={inputCls}
						>
							<option value="">Select fund cluster…</option>
							<option value="01">01 — Regular Agency Fund</option>
							<option value="02">02 — Foreign Assisted Projects Fund</option>
							<option value="03">03 — Special Account in the General Fund</option>
							<option value="04">04 — Locally Funded / Foreign Assisted Project</option>
							<option value="05">05 — Business Related Fund</option>
							<option value="06">06 — Off-Budget Fund</option>
							<option value="101">101 — General Fund</option>
						</select>
					</div>
					<div>
						<label className={labelCls}>Office / Warehouse *</label>
						<select
							value={itemForm.officeWarehouse}
							onChange={e => setItemForm(p => ({ ...p, officeWarehouse: e.target.value }))}
							className={inputCls}
						>
							<option value="">Select office / warehouse…</option>
							<option>Supply Office</option>
							<option>Supply Warehouse A</option>
							<option>Supply Warehouse B</option>
							<option>General Services</option>
							<option>IT Section</option>
							<option>IT Equipment Storage</option>
							<option>Finance Office</option>
							<option>Administrative Office</option>
							<option>Property Storage Room</option>
							<option>Main Warehouse</option>
							<option>Annex Warehouse</option>
						</select>
					</div>
				</div>
			</div>

			{/* Property Accountability */}
			{needsAccountability && (
				<div className="space-y-3">
					<div className="flex items-center gap-2">
						<p className="text-[11px] font-semibold tracking-widest text-slate-400 uppercase">
							Property Accountability
						</p>
						<span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-medium text-indigo-700">
							Required for {itemForm.category}
						</span>
					</div>
					<div className="grid gap-3 sm:grid-cols-3">
						<div>
							<label className={labelCls}>Accountable Officer</label>
							<input
								value={itemForm.accountableOfficer}
								onChange={e => setItemForm(p => ({ ...p, accountableOfficer: e.target.value }))}
								placeholder="Full name"
								className={inputCls}
							/>
						</div>
						<div>
							<label className={labelCls}>Office Assignment</label>
							<input
								value={itemForm.officeAssignment}
								onChange={e => setItemForm(p => ({ ...p, officeAssignment: e.target.value }))}
								placeholder="Department / Section"
								className={inputCls}
							/>
						</div>
						<div>
							<label className={labelCls}>ICS / PAR Reference</label>
							<input
								value={itemForm.propertyDocRef}
								onChange={e => setItemForm(p => ({ ...p, propertyDocRef: e.target.value }))}
								placeholder="ICS-0001 / PAR-0001"
								className={inputCls}
							/>
						</div>
					</div>
				</div>
			)}
			{/* Batch / Lot Tracking */}
			<div className="space-y-3">
				<div className="flex items-center justify-between">
					<div className="flex items-center gap-2">
						<p className="text-[11px] font-semibold tracking-widest text-slate-400 uppercase">
							Batch / Lot Tracking
						</p>
						<span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-medium text-rose-500">
							Required
						</span>
					</div>
					<p className="text-[10px] text-blue-600">
						Used for {itemForm.pickingCriteria || "FIFO/LIFO/FEFO"} picking
					</p>
				</div>
				<div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2">
					<p className="text-[10px] leading-relaxed text-blue-800">
						💡 <strong>Batches enable smart picking:</strong> When issuing via RIS, the system will
						automatically select batches based on{" "}
						<strong className="underline">
							{itemForm.pickingCriteria || "your picking criteria"}
						</strong>{" "}
						policy. Each batch must have manufacturing and expiry dates.
					</p>
				</div>
				{itemModalMode === "create" ? (
					<>
						<div className="grid gap-2 sm:grid-cols-4">
							<div>
								<label className={labelCls}>Batch No.</label>
								<input
									value={batchDraftForm.batchNo}
									onChange={e => setBatchDraftForm(p => ({ ...p, batchNo: e.target.value }))}
									placeholder="LOT-001"
									className={inputSmCls}
								/>
							</div>
							<div>
								<label className={labelCls}>Mfg Date</label>
								<input
									type="date"
									value={batchDraftForm.mfgDate}
									onChange={e => setBatchDraftForm(p => ({ ...p, mfgDate: e.target.value }))}
									className={inputSmCls}
								/>
							</div>
							<div>
								<label className={labelCls}>Expiry Date</label>
								<input
									type="date"
									value={batchDraftForm.expiryDate}
									onChange={e => setBatchDraftForm(p => ({ ...p, expiryDate: e.target.value }))}
									className={inputSmCls}
								/>
							</div>
							<div>
								<label className={labelCls}>Qty</label>
								<div className="flex gap-1">
									<input
										type="number"
										min={1}
										value={batchDraftForm.qty}
										onChange={e => setBatchDraftForm(p => ({ ...p, qty: e.target.value }))}
										placeholder="0"
										className={inputSmCls}
									/>
									<button
										type="button"
										onClick={() => {
											if (
												!batchDraftForm.batchNo.trim() ||
												!batchDraftForm.mfgDate ||
												!batchDraftForm.expiryDate ||
												Number(batchDraftForm.qty) <= 0
											)
												return
											setPendingBatches(p => [...p, { ...batchDraftForm }])
											setBatchDraftForm({ ...EMPTY_BATCH_DRAFT })
										}}
										className="shrink-0 rounded-lg bg-teal-600 px-2.5 text-sm font-bold text-white hover:bg-teal-700"
									>
										+
									</button>
								</div>
							</div>
						</div>
						{pendingBatches.length === 0 ? (
							<p className="mt-1 text-xs text-slate-400">
								At least one batch is required before saving the item.
							</p>
						) : (
							<div className="mt-2 overflow-hidden rounded-lg border border-teal-200">
								<table className="w-full text-xs">
									<thead className="bg-teal-50">
										<tr>
											<th className="px-3 py-1.5 text-left font-medium text-teal-700">Batch</th>
											<th className="px-3 py-1.5 text-left font-medium text-teal-700">Mfg Date</th>
											<th className="px-3 py-1.5 text-left font-medium text-teal-700">Expiry</th>
											<th className="px-3 py-1.5 text-right font-medium text-teal-700">Qty</th>
											<th className="w-8" />
										</tr>
									</thead>
									<tbody>
										{pendingBatches.map((b, i) => (
											<tr key={i} className="border-t border-teal-100">
												<td className="px-3 py-1 font-mono">{b.batchNo}</td>
												<td className="px-3 py-1">{b.mfgDate}</td>
												<td className="px-3 py-1">{b.expiryDate}</td>
												<td className="px-3 py-1 text-right">{b.qty}</td>
												<td className="px-3 py-1 text-center">
													<button
														type="button"
														onClick={() => setPendingBatches(p => p.filter((_, j) => j !== i))}
														className="font-bold text-rose-400 hover:text-rose-600"
													>
														×
													</button>
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						)}
					</>
				) : (
					<div>
						{(() => {
							const existing = batchLots.filter(b => b.itemCode === itemForm.itemCode)
							if (existing.length === 0)
								return (
									<p className="text-xs text-slate-400">No batch records found for this item.</p>
								)
							return (
								<div className="overflow-hidden rounded-lg border">
									<table className="w-full text-xs">
										<thead className="bg-slate-50">
											<tr>
												<th className="px-3 py-1.5 text-left font-medium">Batch</th>
												<th className="px-3 py-1.5 text-left font-medium">Mfg Date</th>
												<th className="px-3 py-1.5 text-left font-medium">Expiry</th>
												<th className="px-3 py-1.5 text-right font-medium">On Hand</th>
												<th className="px-3 py-1.5 text-center font-medium">Status</th>
											</tr>
										</thead>
										<tbody>
											{existing.map(b => (
												<tr key={b.id} className="border-t">
													<td className="px-3 py-1 font-mono">{b.batchNo}</td>
													<td className="px-3 py-1">{b.mfgDate}</td>
													<td className="px-3 py-1">{b.expiryDate}</td>
													<td className="px-3 py-1 text-right">{b.onHand}</td>
													<td className="px-3 py-1 text-center">
														<span
															className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${b.status === "Healthy" ? "bg-emerald-100 text-emerald-700" : b.status === "Near Expiry" ? "bg-amber-100 text-amber-700" : "bg-rose-100 text-rose-700"}`}
														>
															{b.status}
														</span>
													</td>
												</tr>
											))}
										</tbody>
									</table>
								</div>
							)
						})()}
					</div>
				)}
			</div>
		</div>
	)
	const itemPreviewPane = (
		<div className="space-y-3 rounded-md border bg-white p-6 text-sm">
			<h4 className="text-center font-semibold tracking-wide uppercase">Inventory Item Record</h4>
			<div className="grid gap-1.5 border p-3 text-xs md:grid-cols-2">
				<p>
					<span className="font-semibold">Item Code:</span> {itemForm.itemCode || "—"}
				</p>
				<p>
					<span className="font-semibold">Category:</span> {itemForm.category}
				</p>
				<p className="md:col-span-2">
					<span className="font-semibold">Description:</span> {itemForm.description || "—"}
				</p>
				<p>
					<span className="font-semibold">UOM:</span> {itemForm.uom || "—"}
				</p>
				<p>
					<span className="font-semibold">Unit Cost:</span> ₱
					{Number(itemForm.unitCost || 0).toLocaleString("en-PH", { minimumFractionDigits: 2 })}
				</p>
				<p>
					<span className="font-semibold">Fund Cluster:</span> {itemForm.fundCluster || "—"}
				</p>
				<p>
					<span className="font-semibold">Office/WH:</span> {itemForm.officeWarehouse || "—"}
				</p>
				<p>
					<span className="font-semibold">Min Stock:</span> {itemForm.minStock || "0"}
				</p>
			</div>
			<p className="text-muted-foreground text-center text-xs italic">
				Initial quantity is 0. Post an IAR to add stock.
			</p>
		</div>
	)

	const movFormPane = (
		<div className="space-y-3">
			{/* Context tip */}
			<div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-700">
				<span className="font-semibold">Tip:</span> Posting here updates the stock balance. To
				generate the official document, open the corresponding form from the{" "}
				<button onClick={() => setMovModalOpen(false)} className="font-semibold underline">
					Related Forms
				</button>{" "}
				panel below.
			</div>

			<div className="grid gap-2 md:grid-cols-2">
				<div>
					<label className={labelCls}>Item *</label>
					<select
						value={movForm.itemId}
						onChange={e => {
							const item = items.find(i => i.id === e.target.value)
							const firstDoc = item ? DOCUMENT_TYPES_BY_CATEGORY[item.category][0] : "IAR"
							setMovForm(p => ({ ...p, itemId: e.target.value, documentType: firstDoc }))
						}}
						className={inputCls}
					>
						<option value="">— Select Item —</option>
						{items
							.filter(i => i.lifecycleStatus === "Active")
							.map(i => (
								<option key={i.id} value={i.id}>
									{i.itemCode} — {i.description}
								</option>
							))}
					</select>
				</div>
				<div>
					<label className={labelCls}>Document Type *</label>
					<select
						value={movForm.documentType}
						onChange={e =>
							setMovForm(p => ({ ...p, documentType: e.target.value as DocumentType }))
						}
						className={inputCls}
					>
						{(docTypes as DocumentType[]).map(dt => (
							<option key={dt} value={dt}>
								{dt}
							</option>
						))}
					</select>
					{movForm.documentType in FORM_LINKS && (
						<p className="text-muted-foreground mt-1 text-xs">
							{FORM_LINKS[movForm.documentType]?.description}
						</p>
					)}
				</div>
			</div>

			{movForm.documentType === "Adjustment" && (
				<div className="grid gap-2 md:grid-cols-2">
					<div>
						<label className={labelCls}>Direction</label>
						<select
							value={movForm.adjustmentMode}
							onChange={e =>
								setMovForm(p => ({ ...p, adjustmentMode: e.target.value as AdjustmentMode }))
							}
							className={inputSmCls}
						>
							<option value="Increase">Increase (+)</option>
							<option value="Decrease">Decrease (−)</option>
						</select>
					</div>
					<div>
						<label className={labelCls}>Reason *</label>
						<select
							value={movForm.adjustmentReason}
							onChange={e => setMovForm(p => ({ ...p, adjustmentReason: e.target.value }))}
							className={inputSmCls}
						>
							{ADJUSTMENT_REASONS.map(r => (
								<option key={r} value={r}>
									{r}
								</option>
							))}
						</select>
					</div>
				</div>
			)}

			<div className="grid gap-2 md:grid-cols-3">
				<div>
					<label className={labelCls}>Quantity *</label>
					<input
						type="number"
						min={1}
						step="1"
						value={movForm.quantity}
						onChange={e => setMovForm(p => ({ ...p, quantity: e.target.value }))}
						className={inputSmCls}
					/>
				</div>
				<div>
					<label className={labelCls}>Transaction Date *</label>
					<input
						type="date"
						value={movForm.date}
						max={new Date().toISOString().slice(0, 10)}
						onChange={e => setMovForm(p => ({ ...p, date: e.target.value }))}
						className={inputSmCls}
					/>
				</div>
				<div>
					<label className={labelCls}>Reference No. * (e.g. {movForm.documentType}-XXXX)</label>
					<input
						value={movForm.referenceDoc}
						onChange={e => setMovForm(p => ({ ...p, referenceDoc: e.target.value }))}
						placeholder={`${movForm.documentType}-2026-001`}
						className={inputSmCls}
					/>
				</div>
			</div>

			{movForm.date < new Date().toISOString().slice(0, 10) && (
				<div>
					<label className={labelCls}>Backdated Reason * (required for past dates)</label>
					<input
						value={movForm.backdatedReason}
						onChange={e => setMovForm(p => ({ ...p, backdatedReason: e.target.value }))}
						placeholder="Reason for backdating (min 5 characters)"
						className={inputCls}
					/>
				</div>
			)}
			<div>
				<label className={labelCls}>Remarks</label>
				<input
					value={movForm.remarks}
					onChange={e => setMovForm(p => ({ ...p, remarks: e.target.value }))}
					placeholder="Optional notes"
					className={inputCls}
				/>
			</div>
		</div>
	)

	const selectedMovQtyAfter = (() => {
		if (!selectedMovItem) return null
		const qty = Number(movForm.quantity) || 0
		let delta = 0
		if (movForm.documentType === "IAR" || movForm.documentType === "Return") delta = qty
		else if (["RIS", "ICS", "PAR", "Transfer"].includes(movForm.documentType)) delta = -qty
		else if (movForm.documentType === "Adjustment")
			delta = movForm.adjustmentMode === "Increase" ? qty : -qty
		return selectedMovItem.quantity + delta
	})()

	const movPreviewPane = (
		<div className="space-y-3 rounded-md border bg-white p-6 text-sm">
			<h4 className="text-center font-semibold tracking-wide uppercase">Movement Preview</h4>
			<div className="grid gap-1.5 border p-3 text-xs md:grid-cols-2">
				<p>
					<span className="font-semibold">Txn ID:</span> {generateId("MOV", movements.length)}
				</p>
				<p>
					<span className="font-semibold">Date:</span> {movForm.date || "—"}
				</p>
				<p>
					<span className="font-semibold">Item:</span> {selectedMovItem?.description ?? "—"}
				</p>
				<p>
					<span className="font-semibold">Item Code:</span> {selectedMovItem?.itemCode ?? "—"}
				</p>
				<p>
					<span className="font-semibold">Document Type:</span> {movForm.documentType}
				</p>
				<p>
					<span className="font-semibold">Reference:</span> {movForm.referenceDoc || "—"}
				</p>
				<p>
					<span className="font-semibold">Qty:</span> {movForm.quantity || "0"}{" "}
					{selectedMovItem?.uom ?? ""}
				</p>
				{movForm.documentType === "Adjustment" && (
					<p>
						<span className="font-semibold">Direction:</span> {movForm.adjustmentMode} —{" "}
						{movForm.adjustmentReason}
					</p>
				)}
				<p className="border-t pt-1 md:col-span-2">
					<span className="font-semibold">Balance Before:</span> {selectedMovItem?.quantity ?? "—"}{" "}
					{selectedMovItem?.uom ?? ""}
				</p>
				<p
					className={`font-semibold md:col-span-2 ${selectedMovQtyAfter !== null && selectedMovQtyAfter < 0 ? "text-red-600" : "text-emerald-700"}`}
				>
					Balance After:{" "}
					{selectedMovQtyAfter !== null
						? `${selectedMovQtyAfter} ${selectedMovItem?.uom ?? ""}`
						: "—"}
				</p>
				{selectedMovQtyAfter !== null && selectedMovQtyAfter < 0 && (
					<p className="text-xs text-red-600 md:col-span-2">
						Negative balance — posting will be blocked.
					</p>
				)}
			</div>
			{movForm.documentType in FORM_LINKS && (
				<div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
					<p className="mb-1 font-semibold text-slate-700">
						After posting, generate the official document:
					</p>
					<Link
						href={FORM_LINKS[movForm.documentType]!.href}
						className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 font-medium ${FORM_LINKS[movForm.documentType]!.color}`}
					>
						Open {movForm.documentType} Form →
					</Link>
				</div>
			)}
		</div>
	)

	const countFormPane = (
		<div className="space-y-3">
			<div>
				<label className={labelCls}>Item *</label>
				<select
					value={countForm.itemId}
					onChange={e => setCountForm(p => ({ ...p, itemId: e.target.value }))}
					className={inputCls}
				>
					<option value="">— Select Item —</option>
					{items
						.filter(i => i.lifecycleStatus === "Active")
						.map(i => (
							<option key={i.id} value={i.id}>
								{i.itemCode} — {i.description} (Book: {i.quantity} {i.uom})
							</option>
						))}
				</select>
			</div>
			<div className="grid gap-2 md:grid-cols-3">
				<div>
					<label className={labelCls}>Physical Count *</label>
					<input
						type="number"
						min={0}
						value={countForm.physicalQty}
						onChange={e => setCountForm(p => ({ ...p, physicalQty: e.target.value }))}
						className={inputSmCls}
					/>
				</div>
				<div>
					<label className={labelCls}>Count Date *</label>
					<input
						type="date"
						value={countForm.countDate}
						max={new Date().toISOString().slice(0, 10)}
						onChange={e => setCountForm(p => ({ ...p, countDate: e.target.value }))}
						className={inputSmCls}
					/>
				</div>
				<div>
					<label className={labelCls}>Counted By *</label>
					<input
						value={countForm.countedBy}
						onChange={e => setCountForm(p => ({ ...p, countedBy: e.target.value }))}
						placeholder="Name"
						className={inputSmCls}
					/>
				</div>
			</div>
			<div>
				<label className={labelCls}>Remarks</label>
				<input
					value={countForm.remarks}
					onChange={e => setCountForm(p => ({ ...p, remarks: e.target.value }))}
					placeholder="Optional notes"
					className={inputCls}
				/>
			</div>
		</div>
	)

	const countSelectedItem = items.find(i => i.id === countForm.itemId)
	const countVariance = countSelectedItem
		? Number(countForm.physicalQty) - countSelectedItem.quantity
		: null

	const countPreviewPane = (
		<div className="space-y-3 rounded-md border bg-white p-6 text-sm">
			<h4 className="text-center font-semibold tracking-wide uppercase">Physical Count Entry</h4>
			<div className="grid gap-1.5 border p-3 text-xs md:grid-cols-2">
				<p>
					<span className="font-semibold">Item:</span> {countSelectedItem?.description ?? "—"}
				</p>
				<p>
					<span className="font-semibold">UOM:</span> {countSelectedItem?.uom ?? "—"}
				</p>
				<p>
					<span className="font-semibold">Book Qty:</span> {countSelectedItem?.quantity ?? "—"}
				</p>
				<p>
					<span className="font-semibold">Physical Qty:</span> {countForm.physicalQty}
				</p>
				<p
					className={`font-semibold md:col-span-2 ${countVariance !== null && countVariance !== 0 ? "text-amber-700" : "text-emerald-700"}`}
				>
					Variance:{" "}
					{countVariance !== null ? `${countVariance > 0 ? "+" : ""}${countVariance}` : "—"}
				</p>
				<p>
					<span className="font-semibold">Count Date:</span> {formatDate(countForm.countDate)}
				</p>
				<p>
					<span className="font-semibold">Counted By:</span> {countForm.countedBy || "—"}
				</p>
			</div>
			<p className="text-muted-foreground text-center text-xs italic">
				Click Reconcile after verification to apply the variance.
			</p>
		</div>
	)

	const headerContent = (
		<ModuleHeaderActions
			createLabel="Register Item"
			onCreate={openCreateItem}
			storyTitle="GAM Inventory Item Management"
			story="As a Supply Officer, I want to register and manage inventory items with GAM-aligned classification, post stock movements with document traceability, record physical counts, and monitor stock alerts so that the agency's inventory records are accurate and audit-ready."
			regulatoryBasis="COA GAM — Stock Card, Supplies Ledger Card, and property accountability requirements for Supplies/Materials, Semi-Expendable, and PPE."
			schemaTables={[
				{
					name: "inventory_items",
					columns: [
						"id",
						"itemCode",
						"description",
						"category",
						"uom",
						"fundCluster",
						"officeWarehouse",
						"unitCost",
						"quantity",
						"minStock",
						"stockStatus",
						"lifecycleStatus",
						"accountableOfficer",
						"officeAssignment",
						"propertyDocRef",
					],
				},
				{
					name: "stock_movements",
					columns: [
						"id",
						"date",
						"itemCode",
						"documentType",
						"quantity",
						"referenceDoc",
						"qtyBefore",
						"qtyAfter",
						"remarks",
					],
				},
			]}
			acceptanceChecks={[
				"Items classified as Supplies/Materials, Semi-Expendable, or PPE.",
				"Document types (IAR/RIS/ICS/PAR) filtered by item category.",
				"Negative stock balance blocked on posting.",
				"Backdated entries require a reason.",
				"Physical count shows variance and allows one-click reconciliation.",
				"Alerts tab lists low-stock, out-of-stock, and unreconciled variances.",
				"Lifecycle status (Active → Unserviceable/Disposed/etc.) tracked per item.",
			]}
		/>
	)

	return (
		<PsmsModulePage
			title="Inventory Item"
			description="GAM-aligned inventory registry — stock movements, physical count, and lifecycle tracking."
			headerChildren={headerContent}
		>
			<div className="space-y-4">
				{/* ── Metrics ── */}
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Total Items"
						value={metrics.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Low Stock"
						value={metrics.lowStock}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Out of Stock"
						value={metrics.outOfStock}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Total Stock Value"
						value={`₱${metrics.totalValue.toLocaleString("en-PH", { minimumFractionDigits: 2 })}`}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				{/* ── Tabs ── */}
				<Tabs value={activeTab} onValueChange={setActiveTab}>
					<TabsList className="h-auto w-full justify-start gap-0 rounded-none border-b bg-transparent p-0">
						<TabsTrigger
							value="items"
							className="data-[state=active]:border-b-primary rounded-none border-b-2 border-b-transparent bg-transparent px-5 pt-2.5 pb-3 text-sm font-medium text-slate-500 shadow-none transition-colors data-[state=active]:text-slate-900 data-[state=active]:shadow-none"
						>
							Items
						</TabsTrigger>
						<TabsTrigger
							value="movements"
							className="data-[state=active]:border-b-primary rounded-none border-b-2 border-b-transparent bg-transparent px-5 pt-2.5 pb-3 text-sm font-medium text-slate-500 shadow-none transition-colors data-[state=active]:text-slate-900 data-[state=active]:shadow-none"
						>
							Movements
							{movements.length > 0 && (
								<span className="bg-primary/10 text-primary ml-2 rounded-full px-2 py-0.5 text-xs font-semibold">
									{movements.length}
								</span>
							)}
						</TabsTrigger>
						<TabsTrigger
							value="physical-count"
							className="data-[state=active]:border-b-primary rounded-none border-b-2 border-b-transparent bg-transparent px-5 pt-2.5 pb-3 text-sm font-medium text-slate-500 shadow-none transition-colors data-[state=active]:text-slate-900 data-[state=active]:shadow-none"
						>
							Physical Count
						</TabsTrigger>
						<TabsTrigger
							value="alerts"
							className="data-[state=active]:border-b-primary rounded-none border-b-2 border-b-transparent bg-transparent px-5 pt-2.5 pb-3 text-sm font-medium text-slate-500 shadow-none transition-colors data-[state=active]:text-slate-900 data-[state=active]:shadow-none"
						>
							Alerts
							{alerts.length > 0 && (
								<span className="ml-2 rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-700">
									{alerts.length}
								</span>
							)}
						</TabsTrigger>
					</TabsList>

					{/* ── Items Tab ── */}
					<TabsContent value="items" className="mt-0">
						<div className="rounded-lg border bg-white p-4">
							<div className="mb-3 grid gap-2 md:grid-cols-4">
								<input
									value={search}
									onChange={e => setSearch(e.target.value)}
									placeholder="Search code, description, office..."
									className="rounded-md border px-3 py-2 text-sm md:col-span-2"
								/>
								<select
									value={categoryFilter}
									onChange={e => setCategoryFilter(e.target.value as ItemCategory | "All")}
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
										onChange={e => setStockFilter(e.target.value as StockStatus | "All")}
										className="flex-1 rounded-md border px-3 py-2 text-sm"
									>
										<option value="All">All Stock</option>
										<option value="In Stock">In Stock</option>
										<option value="Low Stock">Low Stock</option>
										<option value="Out of Stock">Out of Stock</option>
									</select>
									<select
										value={lifecycleFilter}
										onChange={e => setLifecycleFilter(e.target.value as LifecycleStatus | "All")}
										className="flex-1 rounded-md border px-3 py-2 text-sm"
									>
										<option value="All">All Status</option>
										{LIFECYCLE_STATUSES.map(s => (
											<option key={s} value={s}>
												{s}
											</option>
										))}
									</select>
								</div>
							</div>

							<div className="overflow-x-auto">
								<table className="min-w-full divide-y divide-gray-200 text-sm">
									<thead className="border-b bg-slate-50/80">
										<tr>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Barcode
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Item
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Category
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Office / WH
											</th>
											<th className="px-3 py-2.5 text-right text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Qty
											</th>
											<th className="px-3 py-2.5 text-right text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Unit Cost
											</th>
											<th className="px-3 py-2.5 text-right text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Stock Value
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Stock Status
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Lifecycle
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Actions
											</th>
										</tr>
									</thead>
									<tbody>
										{paginatedItems.map(item => (
											<tr
												key={item.id}
												className="border-b align-top transition-colors hover:bg-slate-50"
											>
												<td className="px-3 py-2 align-middle">
													<HoverCard openDelay={200} closeDelay={100}>
														<HoverCardTrigger
															render={
																<button
																	type="button"
																	title="Click to copy item code"
																	className="hover:ring-primary/40 relative block max-w-20 cursor-pointer overflow-hidden rounded transition hover:ring-2"
																	onClick={() => {
																		void navigator.clipboard.writeText(item.itemCode)
																		setCopiedItemId(item.id)
																		setTimeout(() => setCopiedItemId(null), 2000)
																	}}
																/>
															}
														>
															<Barcode
																value={item.itemCode}
																width={0.75}
																height={26}
																fontSize={8}
																margin={0}
																displayValue={false}
															/>
															{copiedItemId === item.id && (
																<span className="absolute -top-1 left-1/2 z-50 -translate-x-1/2 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-medium whitespace-nowrap text-white shadow">
																	✓ Copied!
																</span>
															)}
														</HoverCardTrigger>
														<HoverCardContent
															side="top"
															align="start"
															sideOffset={6}
															className="w-72 border-slate-700 bg-slate-900 p-3 text-white ring-slate-700"
														>
															{/* Code + copy hint */}
															<div className="mb-2 flex items-center justify-between gap-2 border-b border-slate-700 pb-2">
																<span className="font-mono text-[11px] font-bold tracking-widest text-emerald-400">
																	{item.itemCode}
																</span>
																<span className="flex items-center gap-1 text-[10px] text-slate-400">
																	<HugeiconsIcon icon={Copy01Icon} size={10} />
																	click to copy
																</span>
															</div>
															<p className="text-xs leading-snug font-semibold text-white">
																{item.description}
															</p>
															<p className="mt-0.5 text-[10px] text-slate-400">
																{item.category} · {item.uom}
															</p>
															<div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[10px]">
																<div>
																	<p className="tracking-wide text-slate-500 uppercase">
																		Qty on hand
																	</p>
																	<p className="font-semibold text-white">
																		{item.quantity} {item.uom}
																	</p>
																</div>
																<div>
																	<p className="tracking-wide text-slate-500 uppercase">
																		Unit cost
																	</p>
																	<p className="font-semibold text-white">
																		₱
																		{item.unitCost.toLocaleString("en-PH", {
																			minimumFractionDigits: 2,
																		})}
																	</p>
																</div>
																<div>
																	<p className="tracking-wide text-slate-500 uppercase">Status</p>
																	<p
																		className={
																			"font-semibold " +
																			(item.stockStatus === "In Stock"
																				? "text-emerald-400"
																				: item.stockStatus === "Low Stock"
																					? "text-amber-400"
																					: "text-rose-400")
																		}
																	>
																		{item.stockStatus}
																	</p>
																</div>
																<div>
																	<p className="tracking-wide text-slate-500 uppercase">
																		Warehouse
																	</p>
																	<p className="truncate font-semibold text-white">
																		{item.officeWarehouse}
																	</p>
																</div>
																<div>
																	<p className="tracking-wide text-slate-500 uppercase">
																		Lifecycle
																	</p>
																	<p className="font-semibold text-white">{item.lifecycleStatus}</p>
																</div>
																<div>
																	<p className="tracking-wide text-slate-500 uppercase">
																		Fund cluster
																	</p>
																	<p className="font-semibold text-white">{item.fundCluster}</p>
																</div>
															</div>
															{item.accountableOfficer && (
																<div className="mt-2 border-t border-slate-700 pt-2 text-[10px]">
																	<p className="tracking-wide text-slate-500 uppercase">
																		Accountable officer
																	</p>
																	<p className="font-semibold text-indigo-300">
																		{item.accountableOfficer}
																	</p>
																	{item.officeAssignment && (
																		<p className="text-slate-400">{item.officeAssignment}</p>
																	)}
																	{item.propertyDocRef && (
																		<p className="font-mono text-slate-500">
																			{item.propertyDocRef}
																		</p>
																	)}
																</div>
															)}
															<div className="mt-2 rounded-md bg-slate-800 px-2 py-1.5 text-[10px] text-slate-400">
																💡 Click the barcode to copy its code, then paste in the Barcode
																Scanner to view batch details.
															</div>
														</HoverCardContent>
													</HoverCard>
												</td>
												<td className="px-3 py-2">
													<p className="font-medium">{item.description}</p>
													<p className="text-muted-foreground text-xs">
														{item.itemCode} · {item.uom}
													</p>
													{item.accountableOfficer && (
														<p className="text-xs text-indigo-600">
															{item.accountableOfficer} — {item.officeAssignment}
														</p>
													)}
												</td>
												<td className="text-muted-foreground px-3 py-2 text-xs whitespace-nowrap">
													{item.category}
												</td>
												<td className="text-muted-foreground px-3 py-2 text-xs">
													<p>{item.officeWarehouse}</p>
													<p className="text-zinc-400">FC: {item.fundCluster}</p>
												</td>
												<td className="px-3 py-2 text-right font-medium tabular-nums">
													{item.quantity}
												</td>
												<td className="px-3 py-2 text-right text-xs tabular-nums">
													₱{item.unitCost.toLocaleString("en-PH", { minimumFractionDigits: 2 })}
												</td>
												<td className="px-3 py-2 text-right text-xs tabular-nums">
													₱
													{(item.quantity * item.unitCost).toLocaleString("en-PH", {
														minimumFractionDigits: 2,
													})}
												</td>
												<td className="px-3 py-2">
													<span
														className={`inline-flex rounded-full px-2 py-0.5 text-xs ${stockStatusCls(item.stockStatus)}`}
													>
														{item.stockStatus}
													</span>
												</td>
												<td className="px-3 py-2">
													<span
														className={`inline-flex rounded-full px-2 py-0.5 text-xs ${lifecycleCls(item.lifecycleStatus)}`}
													>
														{item.lifecycleStatus}
													</span>
												</td>
												<td className="px-3 py-2">
													<RowActions
														actions={[
															{ label: "Edit", onClick: () => openEditItem(item) },
															{ label: "View Batches", onClick: () => setViewBatchesItem(item) },
															{ label: "Post Movement", onClick: () => openMovModal(item.id) },
															{ label: "Lifecycle", onClick: () => openLifecycleModal(item) },
															{ label: "Print Barcode", onClick: () => setLabelItem(item) },
															{ label: "Delete", onClick: () => deleteItem(item.id), danger: true },
														]}
													/>
												</td>
											</tr>
										))}
										{paginatedItems.length === 0 && (
											<tr>
												<td className="text-muted-foreground px-3 py-6 text-center" colSpan={10}>
													No inventory items found.
												</td>
											</tr>
										)}
									</tbody>
								</table>
							</div>
							<ModulePagination
								page={itemsPage}
								totalPages={itemsTotalPages}
								onPageChange={setItemsPage}
								pageSize={pageSize}
								onPageSizeChange={size => {
									setPageSize(size)
									setItemsPage(1)
								}}
							/>
						</div>
					</TabsContent>

					{/* ── Movements Tab ── */}
					<TabsContent value="movements" className="mt-0">
						<div className="rounded-lg border bg-white p-4">
							<div className="mb-3 flex flex-wrap items-center justify-between gap-2">
								<div className="flex flex-wrap gap-2">
									<input
										value={movSearch}
										onChange={e => setMovSearch(e.target.value)}
										placeholder="Search item, reference..."
										className="rounded-md border px-3 py-2 text-sm"
									/>
									<select
										value={movDocFilter}
										onChange={e => setMovDocFilter(e.target.value as DocumentType | "All")}
										className="rounded-md border px-3 py-2 text-sm"
									>
										<option value="All">All Doc Types</option>
										<option value="IAR">IAR — Receipt from Supplier</option>
										<option value="RIS">RIS — Issuance (Supplies)</option>
										<option value="ICS">ICS — Semi-Expendable</option>
										<option value="PAR">PAR — PPE Issuance</option>
										<option value="Adjustment">Adjustment</option>
										<option value="Return">Return</option>
										<option value="Transfer">Transfer</option>
										<option value="PhysicalCount">Physical Count</option>
									</select>
								</div>
								<button
									onClick={() => openMovModal()}
									className="bg-primary rounded-md px-3 py-2 text-sm text-white"
								>
									Post Movement
								</button>
							</div>

							<div className="overflow-x-auto">
								<table className="min-w-full divide-y divide-gray-200 text-sm">
									<thead className="border-b bg-slate-50/80">
										<tr>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Txn ID
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Date
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Item
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Doc Type
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Reference
											</th>
											<th className="px-3 py-2.5 text-right text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Qty
											</th>
											<th className="px-3 py-2.5 text-right text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Before
											</th>
											<th className="px-3 py-2.5 text-right text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												After
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Remarks
											</th>
										</tr>
									</thead>
									<tbody>
										{paginatedMovements.map(mov => (
											<tr
												key={mov.id}
												className="border-b align-top transition-colors hover:bg-slate-50/50"
											>
												<td className="px-3 py-2 font-mono text-xs">{mov.id}</td>
												<td className="text-muted-foreground px-3 py-2 text-xs whitespace-nowrap">
													{formatDate(mov.date)}
												</td>
												<td className="px-3 py-2">
													<p className="text-xs font-medium">{mov.description}</p>
													<p className="text-muted-foreground text-xs">{mov.itemCode}</p>
												</td>
												<td className="px-3 py-2">
													<span
														className={`inline-flex rounded px-1.5 py-0.5 text-xs ${mov.documentType in FORM_LINKS ? FORM_LINKS[mov.documentType]!.color : "bg-slate-100 text-slate-700"}`}
													>
														{mov.documentType}
													</span>
													{mov.adjustmentMode && (
														<span
															className={`ml-1 text-xs ${mov.adjustmentMode === "Increase" ? "text-emerald-600" : "text-rose-600"}`}
														>
															{mov.adjustmentMode === "Increase" ? "+" : "−"}
														</span>
													)}
												</td>
												<td className="text-muted-foreground px-3 py-2 text-xs">
													{mov.referenceDoc}
												</td>
												<td className="px-3 py-2 text-right tabular-nums">{mov.quantity}</td>
												<td className="text-muted-foreground px-3 py-2 text-right text-xs tabular-nums">
													{mov.qtyBefore}
												</td>
												<td className="px-3 py-2 text-right text-xs font-medium tabular-nums">
													{mov.qtyAfter}
												</td>
												<td className="text-muted-foreground px-3 py-2 text-xs">
													{mov.remarks}
													{mov.backdatedReason && (
														<p className="text-amber-600">Backdated: {mov.backdatedReason}</p>
													)}
												</td>
											</tr>
										))}
										{paginatedMovements.length === 0 && (
											<tr>
												<td className="text-muted-foreground px-3 py-6 text-center" colSpan={9}>
													No movements recorded.
												</td>
											</tr>
										)}
									</tbody>
								</table>
							</div>
							<ModulePagination
								page={movPage}
								totalPages={movTotalPages}
								onPageChange={setMovPage}
								pageSize={pageSize}
								onPageSizeChange={size => {
									setPageSize(size)
									setMovPage(1)
								}}
							/>
						</div>
					</TabsContent>

					{/* ── Physical Count Tab ── */}
					<TabsContent value="physical-count" className="mt-0">
						<div className="rounded-lg border bg-white p-4">
							<div className="mb-3 flex items-center justify-between">
								<p className="text-muted-foreground text-sm">
									Compare book balance vs actual physical count. Reconcile to update the stock
									balance.
								</p>
								<button
									onClick={openCountModal}
									className="bg-primary rounded-md px-3 py-2 text-sm text-white"
								>
									Record Physical Count
								</button>
							</div>
							<div className="overflow-x-auto">
								<table className="min-w-full divide-y divide-gray-200 text-sm">
									<thead className="border-b bg-slate-50/80">
										<tr>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Count ID
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Item
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												UOM
											</th>
											<th className="px-3 py-2.5 text-right text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Book Qty
											</th>
											<th className="px-3 py-2.5 text-right text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Physical Qty
											</th>
											<th className="px-3 py-2.5 text-right text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Variance
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Count Date
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Counted By
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Status
											</th>
											<th className="px-3 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
												Action
											</th>
										</tr>
									</thead>
									<tbody>
										{paginatedCounts.map(entry => (
											<tr
												key={entry.id}
												className="border-b align-top transition-colors hover:bg-slate-50/50"
											>
												<td className="px-3 py-2 font-mono text-xs">{entry.id}</td>
												<td className="px-3 py-2">
													<p className="text-xs font-medium">{entry.description}</p>
													<p className="text-muted-foreground text-xs">{entry.itemCode}</p>
												</td>
												<td className="text-muted-foreground px-3 py-2 text-xs">{entry.uom}</td>
												<td className="px-3 py-2 text-right tabular-nums">{entry.bookQty}</td>
												<td className="px-3 py-2 text-right tabular-nums">{entry.physicalQty}</td>
												<td
													className={`px-3 py-2 text-right font-medium tabular-nums ${entry.variance === 0 ? "text-emerald-600" : "text-amber-600"}`}
												>
													{entry.variance > 0 ? "+" : ""}
													{entry.variance}
												</td>
												<td className="text-muted-foreground px-3 py-2 text-xs whitespace-nowrap">
													{formatDate(entry.countDate)}
												</td>
												<td className="text-muted-foreground px-3 py-2 text-xs">
													{entry.countedBy}
												</td>
												<td className="px-3 py-2">
													{entry.reconciled ? (
														<span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-700">
															Reconciled
														</span>
													) : (
														<span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-700">
															Pending
														</span>
													)}
												</td>
												<td className="px-3 py-2">
													{!entry.reconciled && entry.variance !== 0 && (
														<button
															onClick={() => reconcileCount(entry.id)}
															className="rounded border border-emerald-300 px-2 py-0.5 text-xs text-emerald-700 hover:bg-emerald-50"
														>
															Reconcile
														</button>
													)}
													{!entry.reconciled && entry.variance === 0 && (
														<span className="text-muted-foreground text-xs">No variance</span>
													)}
												</td>
											</tr>
										))}
										{paginatedCounts.length === 0 && (
											<tr>
												<td className="text-muted-foreground px-3 py-6 text-center" colSpan={10}>
													No physical count entries yet.
												</td>
											</tr>
										)}
									</tbody>
								</table>
							</div>
							<ModulePagination
								page={countPage}
								totalPages={countTotalPages}
								onPageChange={setCountPage}
								pageSize={pageSize}
								onPageSizeChange={size => {
									setPageSize(size)
									setCountPage(1)
								}}
							/>
						</div>
					</TabsContent>

					{/* ── Alerts Tab ── */}
					<TabsContent value="alerts" className="mt-0">
						<div className="rounded-lg border bg-white p-4">
							<h2 className="mb-3 text-sm font-semibold">Stock & Reconciliation Alerts</h2>
							{alerts.length === 0 ? (
								<div className="text-muted-foreground flex flex-col items-center gap-2 py-10">
									<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-8 text-emerald-400" />
									<p className="text-sm">No alerts. All items are within normal levels.</p>
								</div>
							) : (
								<div className="space-y-2">
									{alerts.map((alert, i) => (
										<div
											key={i}
											className={`flex items-start gap-2 rounded-md border px-3 py-2 text-sm ${
												alert.severity === "error"
													? "border-rose-200 bg-rose-50"
													: alert.severity === "warning"
														? "border-amber-200 bg-amber-50"
														: "border-blue-200 bg-blue-50"
											}`}
										>
											<HugeiconsIcon
												icon={AlertCircleIcon}
												className={`mt-0.5 size-4 shrink-0 ${
													alert.severity === "error"
														? "text-rose-500"
														: alert.severity === "warning"
															? "text-amber-500"
															: "text-blue-500"
												}`}
											/>
											<div>
												<p
													className={
														alert.severity === "error"
															? "text-rose-700"
															: alert.severity === "warning"
																? "text-amber-700"
																: "text-blue-700"
													}
												>
													{alert.message}
												</p>
												<p className="text-muted-foreground text-xs">Item Code: {alert.itemCode}</p>
											</div>
										</div>
									))}
								</div>
							)}
						</div>
					</TabsContent>
				</Tabs>
			</div>

			{/* ── Register / Edit Item Modal ── */}
			{itemModalOpen && (
				<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
					<div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-2xl bg-white shadow-2xl ring-1 ring-black/5">
						{/* Header */}
						<div className="flex items-start justify-between border-b px-6 py-5">
							<div>
								<p className="text-base font-semibold text-slate-900">
									{itemModalMode === "create" ? "Register Inventory Item" : "Edit Inventory Item"}
								</p>
								<p className="text-muted-foreground mt-0.5 text-sm">
									{itemModalMode === "create"
										? "Add a new item to the inventory registry."
										: `Editing ${itemForm.itemCode} — ${itemForm.description}`}
								</p>
							</div>
							<button
								onClick={() => setItemModalOpen(false)}
								className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
								aria-label="Close"
							>
								<svg
									xmlns="http://www.w3.org/2000/svg"
									className="h-5 w-5"
									fill="none"
									viewBox="0 0 24 24"
									stroke="currentColor"
								>
									<path
										strokeLinecap="round"
										strokeLinejoin="round"
										strokeWidth={2}
										d="M6 18L18 6M6 6l12 12"
									/>
								</svg>
							</button>
						</div>

						{/* Scrollable body */}
						<div className="flex-1 overflow-y-auto px-6 py-5">{itemFormPane}</div>

						{/* Error banner */}
						{itemError && (
							<div className="border-t border-rose-100 bg-rose-50 px-6 py-3 text-sm text-rose-600">
								{itemError}
							</div>
						)}

						{/* Footer */}
						<div className="flex items-center justify-between border-t bg-slate-50/80 px-6 py-4">
							<button
								onClick={() => setItemForm({ ...EMPTY_ITEM_FORM })}
								className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 transition hover:bg-white"
							>
								Reset
							</button>
							<div className="flex gap-2.5">
								<button
									onClick={() => setItemModalOpen(false)}
									className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 transition hover:bg-white"
								>
									Cancel
								</button>
								<button
									onClick={async () => {
										setItemSaving(true)
										await new Promise(r => setTimeout(r, 600))
										const saved = saveItem()
										setItemSaving(false)
										if (saved) setItemModalOpen(false)
									}}
									disabled={itemSaving}
									className="bg-primary hover:bg-primary/90 flex min-w-[130px] items-center justify-center gap-2 rounded-lg px-5 py-2 text-sm font-medium text-white transition disabled:opacity-70"
								>
									{itemSaving ? (
										<>
											<span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
											Saving…
										</>
									) : itemModalMode === "create" ? (
										"Register Item"
									) : (
										"Update Item"
									)}
								</button>
							</div>
						</div>
					</div>
				</div>
			)}

			{/* ── Post Movement Modal ── */}
			{movModalOpen && (
				<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
					<div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-xl bg-white shadow-xl">
						<div className="flex items-start justify-between border-b px-5 py-4">
							<div>
								<p className="font-semibold text-slate-900">Post Movement</p>
								<p className="text-muted-foreground mt-0.5 text-sm">
									{movForm.itemId
										? (items.find(i => i.id === movForm.itemId)?.description ?? "—")
										: "Select an item below"}
								</p>
							</div>
							<button
								onClick={() => setMovModalOpen(false)}
								className="text-xl leading-none text-slate-400 hover:text-slate-700"
								aria-label="Close"
							>
								&times;
							</button>
						</div>

						<div className="flex-1 overflow-y-auto px-5 py-4">
							<p className="text-muted-foreground mb-3 text-xs font-semibold tracking-wide uppercase">
								Movement History
							</p>
							{movements.filter(m => m.itemId === movForm.itemId).length === 0 ? (
								<p className="text-muted-foreground py-6 text-center text-sm">
									No movements recorded yet.
								</p>
							) : (
								<ol className="relative space-y-4 border-l border-slate-200 pl-5">
									{movements
										.filter(m => m.itemId === movForm.itemId)
										.map(m => {
											const isIn =
												["IAR", "Return"].includes(m.documentType) ||
												(m.documentType === "Adjustment" && m.adjustmentMode === "Increase")
											return (
												<li key={m.id} className="relative">
													<span
														className={`absolute top-1 -left-[21px] h-3 w-3 rounded-full border-2 border-white ${isIn ? "bg-emerald-500" : "bg-rose-400"}`}
													/>
													<div className="flex items-start justify-between gap-2">
														<div>
															<p className="text-sm font-medium">
																{m.documentType} — {m.referenceDoc}
															</p>
															<p className="text-muted-foreground text-xs">
																{m.date}
																{m.remarks ? ` · ${m.remarks}` : ""}
															</p>
														</div>
														<div className="text-right">
															<span
																className={`rounded-full px-2 py-0.5 text-xs font-semibold ${isIn ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}
															>
																{isIn ? "+" : "−"}
																{m.quantity}
															</span>
															<p className="mt-0.5 text-[10px] text-slate-400">
																{m.qtyBefore} → {m.qtyAfter}
															</p>
														</div>
													</div>
												</li>
											)
										})}
								</ol>
							)}
						</div>

						<div className="shrink-0 space-y-3 border-t bg-slate-50 px-5 py-4">
							<p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
								New Entry
							</p>
							{movError && (
								<p className="rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700">{movError}</p>
							)}
							<div className="grid grid-cols-3 gap-2">
								<div>
									<label className={labelCls}>Doc Type</label>
									<select
										value={movForm.documentType}
										onChange={e =>
											setMovForm(p => ({ ...p, documentType: e.target.value as DocumentType }))
										}
										className={inputSmCls}
									>
										{(docTypes as DocumentType[]).map(dt => (
											<option key={dt} value={dt}>
												{dt}
											</option>
										))}
									</select>
								</div>
								<div>
									<label className={labelCls}>Qty *</label>
									<input
										type="number"
										min={1}
										value={movForm.quantity}
										onChange={e => setMovForm(p => ({ ...p, quantity: e.target.value }))}
										className={inputSmCls}
									/>
								</div>
								<div>
									<label className={labelCls}>Date</label>
									<input
										type="date"
										value={movForm.date}
										max={new Date().toISOString().slice(0, 10)}
										onChange={e => setMovForm(p => ({ ...p, date: e.target.value }))}
										className={inputSmCls}
									/>
								</div>
							</div>
							<div className="grid grid-cols-2 gap-2">
								<div>
									<label className={labelCls}>Ref No. *</label>
									<input
										value={movForm.referenceDoc}
										onChange={e => setMovForm(p => ({ ...p, referenceDoc: e.target.value }))}
										placeholder={`${movForm.documentType}-2026-001`}
										className={inputSmCls}
									/>
								</div>
								<div>
									<label className={labelCls}>Remarks</label>
									<input
										value={movForm.remarks}
										onChange={e => setMovForm(p => ({ ...p, remarks: e.target.value }))}
										placeholder="Optional"
										className={inputSmCls}
									/>
								</div>
							</div>
							{movForm.documentType === "Adjustment" && (
								<div className="grid grid-cols-2 gap-2">
									<div>
										<label className={labelCls}>Direction</label>
										<select
											value={movForm.adjustmentMode}
											onChange={e =>
												setMovForm(p => ({
													...p,
													adjustmentMode: e.target.value as AdjustmentMode,
												}))
											}
											className={inputSmCls}
										>
											<option value="Increase">Increase (+)</option>
											<option value="Decrease">Decrease (−)</option>
										</select>
									</div>
									<div>
										<label className={labelCls}>Reason *</label>
										<select
											value={movForm.adjustmentReason}
											onChange={e => setMovForm(p => ({ ...p, adjustmentReason: e.target.value }))}
											className={inputSmCls}
										>
											{ADJUSTMENT_REASONS.map(r => (
												<option key={r} value={r}>
													{r}
												</option>
											))}
										</select>
									</div>
								</div>
							)}
							{movForm.date < new Date().toISOString().slice(0, 10) && (
								<div>
									<label className={labelCls}>Backdated Reason *</label>
									<input
										value={movForm.backdatedReason}
										onChange={e => setMovForm(p => ({ ...p, backdatedReason: e.target.value }))}
										placeholder="Reason for backdating (min 5 chars)"
										className={inputSmCls}
									/>
								</div>
							)}
							<div className="flex justify-end gap-2 pt-1">
								<button
									onClick={() => {
										setMovModalOpen(false)
										setMovForm({ ...EMPTY_MOVEMENT_FORM })
									}}
									className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-100"
								>
									Cancel
								</button>
								<button
									onClick={() => {
										if (postMovement()) setMovModalOpen(false)
									}}
									className="bg-primary hover:bg-primary/90 rounded-md px-4 py-2 text-sm font-medium text-white"
								>
									Post Movement
								</button>
							</div>
						</div>
					</div>
				</div>
			)}

			{/* ── Physical Count Modal ── */}
			<CreateRecordModal
				open={countModalOpen}
				onOpenChange={setCountModalOpen}
				title="Record Physical Count"
				description="Enter the actual count. Reconcile after verification to apply the variance to the stock balance."
				createLabel="Save Count"
				error={countError}
				loading={false}
				onReset={() => setCountForm({ ...EMPTY_COUNT_FORM })}
				onCreate={async () => {
					if (saveCount()) setCountModalOpen(false)
				}}
				form={countFormPane}
				preview={countPreviewPane}
			/>

			{/* ── Lifecycle Modal ── */}
			{lifecycleItem && lifecycleModalOpen && (
				<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
					<div className="w-full max-w-xs rounded-xl bg-white shadow-xl">
						<div className="flex items-start justify-between border-b px-5 py-4">
							<div>
								<p className="font-semibold text-slate-900">Lifecycle Status</p>
								<p className="text-muted-foreground mt-0.5 text-sm">
									{lifecycleItem.description} ({lifecycleItem.itemCode})
								</p>
							</div>
							<button
								onClick={() => setLifecycleModalOpen(false)}
								className="text-xl leading-none text-slate-400 hover:text-slate-700"
								aria-label="Close"
							>
								&times;
							</button>
						</div>

						<div className="space-y-1.5 p-4">
							{LIFECYCLE_STATUSES.map(s => (
								<button
									key={s}
									onClick={() => setLifecycleStatus(s)}
									className={`flex w-full items-center gap-3 rounded-lg border px-4 py-2.5 text-sm transition-colors ${lifecycleStatus === s ? "border-primary bg-primary/5 text-primary font-semibold" : "border-transparent text-slate-700 hover:border-slate-200 hover:bg-slate-50"}`}
								>
									<span
										className={`h-2.5 w-2.5 shrink-0 rounded-full ${lifecycleStatus === s ? "bg-primary" : "bg-slate-200"}`}
									/>
									<span className="flex-1 text-left">{s}</span>
									{s === lifecycleItem.lifecycleStatus && (
										<span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500">
											current
										</span>
									)}
								</button>
							))}
						</div>

						<div className="flex justify-end gap-2 border-t bg-slate-50 px-5 py-4">
							<button
								onClick={() => setLifecycleModalOpen(false)}
								className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-100"
							>
								Cancel
							</button>
							<button
								onClick={saveLifecycle}
								className="bg-primary hover:bg-primary/90 rounded-md px-4 py-2 text-sm font-medium text-white"
							>
								Save
							</button>
						</div>
					</div>
				</div>
			)}

			{/* ── Barcode Label Modal ── */}
			{labelItem && (
				<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
					<div className="flex max-h-[90vh] w-full max-w-sm flex-col rounded-lg bg-white shadow-xl">
						<div className="flex items-start justify-between border-b px-5 py-4">
							<div>
								<p className="font-semibold text-slate-900">Item Label</p>
								<p className="mt-0.5 text-sm text-slate-500">{labelItem.itemCode}</p>
							</div>
							<button
								onClick={() => setLabelItem(null)}
								className="mt-0.5 text-xl leading-none text-slate-400 hover:text-slate-700"
								aria-label="Close"
							>
								&times;
							</button>
						</div>

						<div className="flex-1 overflow-y-auto p-5">
							<div
								ref={labelRef}
								className="flex flex-col items-center gap-4 rounded-md border bg-white p-6 text-center"
							>
								<div>
									<p className="text-muted-foreground text-xs tracking-wide uppercase">
										{labelItem.category}
									</p>
									<p className="mt-1 text-base leading-tight font-bold">{labelItem.description}</p>
									<p className="text-muted-foreground mt-1 text-xs">
										{labelItem.uom} · {labelItem.officeWarehouse}
									</p>
								</div>

								<div className="w-full" data-print-barcode="true">
									<p className="text-muted-foreground mb-1 text-xs font-medium">Barcode</p>
									<Barcode
										value={labelItem.itemCode}
										width={1.25}
										height={50}
										fontSize={10}
										margin={0}
									/>
								</div>
							</div>
						</div>

						<div className="flex items-center justify-end gap-2 border-t bg-slate-50 px-5 py-4">
							<button
								onClick={() => setLabelItem(null)}
								className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-100"
							>
								Close
							</button>
							<button
								onClick={async () => {
									if (!labelRef.current) return
									const html2canvas = (await import("html2canvas")).default
									const { jsPDF } = await import("jspdf")
									// Clone label with fixed capture width so barcode output is consistent for label printers.
									const clone = labelRef.current.cloneNode(true) as HTMLElement
									const captureWidthPx = 560 // ~80mm print width at ~180dpi effective render scale
									Object.assign(clone.style, {
										position: "fixed",
										left: "-9999px",
										top: "0",
										background: "#fff",
										width: `${captureWidthPx}px`,
										maxWidth: `${captureWidthPx}px`,
									})
									const barcodeWrapper = clone.querySelector(
										'[data-print-barcode="true"]'
									) as HTMLElement | null
									if (barcodeWrapper) {
										barcodeWrapper.style.width = "100%"
										barcodeWrapper.style.overflow = "hidden"
										barcodeWrapper.style.display = "flex"
										barcodeWrapper.style.justifyContent = "center"
									}
									document.body.appendChild(clone)
									for (const svg of Array.from(clone.querySelectorAll("svg"))) {
										const str = new XMLSerializer().serializeToString(svg)
										const src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(str)))}`
										const img = document.createElement("img")
										img.width =
											parseInt(svg.getAttribute("width") ?? "0") ||
											Math.round(svg.getBoundingClientRect().width) ||
											200
										img.height =
											parseInt(svg.getAttribute("height") ?? "0") ||
											Math.round(svg.getBoundingClientRect().height) ||
											80
										img.src = src
										await new Promise<void>(r => {
											img.onload = () => r()
											img.onerror = () => r()
										})
										svg.replaceWith(img)
									}
									const canvas = await html2canvas(clone, {
										scale: 3,
										backgroundColor: "#ffffff",
										useCORS: true,
										logging: false,
									})
									document.body.removeChild(clone)
									const imgData = canvas.toDataURL("image/png")
									const labelWidthMm = 80
									const labelHeightMm = 50
									const ratio = canvas.width / canvas.height
									const targetW = labelWidthMm
									const targetH = targetW / ratio
									const fitH = Math.min(targetH, labelHeightMm)
									const fitW = fitH * ratio
									const x = (labelWidthMm - fitW) / 2
									const y = (labelHeightMm - fitH) / 2
									const pdf = new jsPDF({
										orientation: "landscape",
										unit: "mm",
										format: [labelWidthMm, labelHeightMm],
									})
									pdf.addImage(imgData, "PNG", x, y, fitW, fitH)
									pdf.save(`${labelItem.itemCode}-barcode.pdf`)
								}}
								className="bg-primary hover:bg-primary/90 rounded-md px-4 py-2 text-sm font-medium text-white"
							>
								Download PDF
							</button>
							<button
								onClick={async () => {
									if (!labelRef.current) return
									const html2canvas = (await import("html2canvas")).default
									const clone = labelRef.current.cloneNode(true) as HTMLElement
									const captureWidthPx = 560
									Object.assign(clone.style, {
										position: "fixed",
										left: "-9999px",
										top: "0",
										background: "#fff",
										width: `${captureWidthPx}px`,
										maxWidth: `${captureWidthPx}px`,
									})
									const barcodeWrapper = clone.querySelector(
										'[data-print-barcode="true"]'
									) as HTMLElement | null
									if (barcodeWrapper) {
										barcodeWrapper.style.width = "100%"
										barcodeWrapper.style.overflow = "hidden"
										barcodeWrapper.style.display = "flex"
										barcodeWrapper.style.justifyContent = "center"
									}
									document.body.appendChild(clone)
									for (const svg of Array.from(clone.querySelectorAll("svg"))) {
										const str = new XMLSerializer().serializeToString(svg)
										const src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(str)))}`
										const img = document.createElement("img")
										img.width =
											parseInt(svg.getAttribute("width") ?? "0") ||
											Math.round(svg.getBoundingClientRect().width) ||
											200
										img.height =
											parseInt(svg.getAttribute("height") ?? "0") ||
											Math.round(svg.getBoundingClientRect().height) ||
											80
										img.src = src
										await new Promise<void>(r => {
											img.onload = () => r()
											img.onerror = () => r()
										})
										svg.replaceWith(img)
									}
									const canvas = await html2canvas(clone, {
										scale: 3,
										backgroundColor: "#ffffff",
										useCORS: true,
										logging: false,
									})
									document.body.removeChild(clone)
									const imgData = canvas.toDataURL("image/png")
									const win = window.open("", "_blank")
									if (!win) return
									win.document.write(`<!doctype html>
<html>
<head>
<title>${labelItem.itemCode} Barcode</title>
<style>
@page { size: 80mm 50mm; margin: 0; }
html, body { margin: 0; padding: 0; width: 80mm; height: 50mm; background: #fff; overflow: hidden; }
body { display: flex; justify-content: center; align-items: center; }
.sheet { width: 80mm; height: 50mm; display: flex; justify-content: center; align-items: center; }
.sheet img { max-width: 100%; max-height: 100%; width: auto; height: auto; object-fit: contain; display: block; }
@media print {
	html, body { width: 80mm; height: 50mm; }
}
</style>
</head>
<body>
  <div class="sheet">
    <img src="${imgData}" alt="Barcode Label" />
  </div>
</body>
</html>`)
									win.document.close()
									win.focus()
									win.print()
								}}
								className="rounded-md bg-slate-700 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
							>
								Print Barcode
							</button>
						</div>
					</div>
				</div>
			)}
			{/* ── View Batches Modal ── */}
			{viewBatchesItem &&
				(() => {
					const itemBatches = [
						...batchLots.filter(b => b.itemCode === viewBatchesItem.itemCode),
					].sort((a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime())
					const today = new Date()
					const batchStatusCls = (s: BatchStatus) =>
						s === "Healthy"
							? "bg-emerald-100 text-emerald-700"
							: s === "Near Expiry"
								? "bg-amber-100 text-amber-700"
								: "bg-rose-100 text-rose-700"
					const totalOnHand = itemBatches.reduce((sum, b) => sum + b.onHand, 0)
					return (
						<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
							<div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl bg-white shadow-2xl">
								{/* Header */}
								<div className="flex items-start justify-between border-b px-6 py-4">
									<div>
										<p className="text-base font-semibold text-slate-900">Batch / Lot Tracking</p>
										<p className="mt-0.5 text-sm text-slate-500">
											{viewBatchesItem.itemCode} — {viewBatchesItem.description}
										</p>
									</div>
									<button
										onClick={() => setViewBatchesItem(null)}
										className="mt-0.5 text-xl leading-none text-slate-400 hover:text-slate-700"
										aria-label="Close"
									>
										&times;
									</button>
								</div>

								{/* Summary pills */}
								<div className="flex flex-wrap gap-3 border-b bg-slate-50 px-6 py-3">
									<div className="flex flex-col items-center rounded-lg border bg-white px-4 py-2 text-center shadow-sm">
										<span className="text-xs text-slate-500">Total Lots</span>
										<span className="text-lg font-bold text-slate-800">{itemBatches.length}</span>
									</div>
									<div className="flex flex-col items-center rounded-lg border bg-white px-4 py-2 text-center shadow-sm">
										<span className="text-xs text-slate-500">Total On Hand</span>
										<span className="text-lg font-bold text-slate-800">
											{totalOnHand} {viewBatchesItem.uom}
										</span>
									</div>
									<div className="flex flex-col items-center rounded-lg border bg-emerald-50 px-4 py-2 text-center shadow-sm">
										<span className="text-xs text-emerald-600">Healthy</span>
										<span className="text-lg font-bold text-emerald-700">
											{itemBatches.filter(b => b.status === "Healthy").length}
										</span>
									</div>
									<div className="flex flex-col items-center rounded-lg border bg-amber-50 px-4 py-2 text-center shadow-sm">
										<span className="text-xs text-amber-600">Near Expiry</span>
										<span className="text-lg font-bold text-amber-700">
											{itemBatches.filter(b => b.status === "Near Expiry").length}
										</span>
									</div>
									<div className="flex flex-col items-center rounded-lg border bg-rose-50 px-4 py-2 text-center shadow-sm">
										<span className="text-xs text-rose-600">Expired</span>
										<span className="text-lg font-bold text-rose-700">
											{itemBatches.filter(b => b.status === "Expired").length}
										</span>
									</div>
								</div>

								{/* Table */}
								<div className="flex-1 overflow-y-auto">
									{itemBatches.length === 0 ? (
										<div className="flex flex-col items-center justify-center gap-2 py-16 text-slate-400">
											<p className="text-sm">No batch / lot records found for this item.</p>
											<p className="text-xs">Register batches when adding or editing the item.</p>
										</div>
									) : (
										<table className="w-full text-sm">
											<thead className="sticky top-0 border-b bg-slate-50/90 backdrop-blur-sm">
												<tr>
													<th className="px-4 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
														Batch / Lot No.
													</th>
													<th className="px-4 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
														Mfg Date
													</th>
													<th className="px-4 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
														Expiry Date
													</th>
													<th className="px-4 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
														Days Left
													</th>
													<th className="px-4 py-2.5 text-right text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
														On Hand
													</th>
													<th className="px-4 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
														Warehouse
													</th>
													<th className="px-4 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
														Status
													</th>
												</tr>
											</thead>
											<tbody className="divide-y">
												{itemBatches.map(b => {
													const daysLeft = Math.ceil(
														(new Date(b.expiryDate).getTime() - today.getTime()) / 86400000
													)
													return (
														<tr key={b.id} className="hover:bg-slate-50">
															<td className="px-4 py-2.5 font-mono text-xs font-semibold text-slate-800">
																{b.batchNo}
															</td>
															<td className="px-4 py-2.5 text-slate-600">{b.mfgDate}</td>
															<td className="px-4 py-2.5 text-slate-600">{b.expiryDate}</td>
															<td className="px-4 py-2.5">
																<span
																	className={`text-xs font-medium ${daysLeft < 0 ? "text-rose-600" : daysLeft <= 30 ? "text-amber-600" : "text-emerald-600"}`}
																>
																	{daysLeft < 0 ? `${Math.abs(daysLeft)}d ago` : `${daysLeft}d`}
																</span>
															</td>
															<td className="px-4 py-2.5 text-right font-semibold text-slate-800">
																{b.onHand}
															</td>
															<td className="px-4 py-2.5 text-slate-600">{b.warehouse}</td>
															<td className="px-4 py-2.5">
																<span
																	className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${batchStatusCls(b.status)}`}
																>
																	{b.status}
																</span>
															</td>
														</tr>
													)
												})}
											</tbody>
										</table>
									)}
								</div>

								{/* Footer */}
								<div className="flex items-center justify-between border-t bg-slate-50 px-6 py-3">
									<p className="text-xs text-slate-500">Sorted by expiry date (FEFO order)</p>
									<button
										onClick={() => setViewBatchesItem(null)}
										className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-white"
									>
										Close
									</button>
								</div>
							</div>
						</div>
					)
				})()}
		</PsmsModulePage>
	)
}
