"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import {
	AlertCircleIcon,
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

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
	createdAt: string
	updatedAt: string
}

type DocumentType = "IAR" | "RIS" | "ICS" | "PAR" | "Adjustment" | "Return" | "Transfer" | "PhysicalCount"
type AdjustmentMode = "Increase" | "Decrease"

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
	PPE: ["IAR", "PAR", "Adjustment", "Transfer"],
}

// Each doc type links to the relevant GAM form page
const FORM_LINKS: Record<string, { label: string; href: string; description: string; color: string }> = {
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

const LIFECYCLE_STATUSES: LifecycleStatus[] = ["Active", "Unserviceable", "Lost", "Damaged", "Transferred", "Disposed"]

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

// ─── Helpers ─────────────────────────────────────────────────────────────────

function computeStockStatus(qty: number, minStock: number): StockStatus {
	if (qty <= 0) return "Out of Stock"
	if (qty <= minStock) return "Low Stock"
	return "In Stock"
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
	return new Date(iso).toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "2-digit" })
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
	const { value: physCounts, setValue: setPhysCounts } = useGamCollectionState<PhysicalCountEntry[]>({
		moduleKey: "supply-inventory-item",
		collectionKey: "phys-counts-v3",
		initialValue: SEED_COUNTS,
	})

	const [activeTab, setActiveTab] = useState("items")

	// Item modal
	const [itemModalOpen, setItemModalOpen] = useState(false)
	const [itemModalMode, setItemModalMode] = useState<"create" | "edit">("create")
	const [editingItemId, setEditingItemId] = useState<string | null>(null)
	const [itemForm, setItemForm] = useState({ ...EMPTY_ITEM_FORM })
	const [itemError, setItemError] = useState<string | null>(null)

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
		[items, movForm.itemId],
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
			const text = `${item.itemCode} ${item.description} ${item.officeWarehouse} ${item.fundCluster}`.toLowerCase()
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
		const result: Array<{ severity: "warning" | "error" | "info"; message: string; itemCode: string }> = []
		for (const item of items) {
			if (item.lifecycleStatus !== "Active") continue
			if (item.stockStatus === "Out of Stock")
				result.push({ severity: "error", message: `Out of stock — ${item.description}`, itemCode: item.itemCode })
			else if (item.stockStatus === "Low Stock")
				result.push({ severity: "warning", message: `Low stock (${item.quantity} ${item.uom}) — ${item.description}`, itemCode: item.itemCode })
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

	// ── Item CRUD ──
	function openCreateItem() {
		setItemForm({ ...EMPTY_ITEM_FORM })
		setItemError(null)
		setEditingItemId(null)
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
		})
		setItemError(null)
		setEditingItemId(item.id)
		setItemModalMode("edit")
		setItemModalOpen(true)
	}

	function saveItem() {
		setItemError(null)
		if (!itemForm.itemCode.trim()) { setItemError("Item Code is required."); return false }
		if (!itemForm.description.trim()) { setItemError("Description is required."); return false }
		if (!itemForm.uom.trim()) { setItemError("Unit of Measure is required."); return false }
		if (!itemForm.fundCluster.trim()) { setItemError("Fund Cluster is required."); return false }
		if (!itemForm.officeWarehouse.trim()) { setItemError("Office/Warehouse is required."); return false }
		const unitCost = Number(itemForm.unitCost)
		const minStock = Number(itemForm.minStock)
		if (!Number.isFinite(unitCost) || unitCost < 0) { setItemError("Unit Cost must be a valid number."); return false }

		if (itemModalMode === "create") {
			const duplicate = items.find(i => i.itemCode.toLowerCase() === itemForm.itemCode.trim().toLowerCase())
			if (duplicate) { setItemError("Item Code already exists."); return false }
			const newItem: InventoryItem = {
				id: generateId("ITEM", items.length),
				itemCode: itemForm.itemCode.trim().toUpperCase(),
				description: itemForm.description.trim(),
				category: itemForm.category,
				uom: itemForm.uom.trim(),
				fundCluster: itemForm.fundCluster.trim(),
				officeWarehouse: itemForm.officeWarehouse.trim(),
				unitCost,
				quantity: 0,
				minStock,
				stockStatus: "Out of Stock",
				lifecycleStatus: "Active",
				accountableOfficer: itemForm.accountableOfficer.trim() || undefined,
				officeAssignment: itemForm.officeAssignment.trim() || undefined,
				propertyDocRef: itemForm.propertyDocRef.trim() || undefined,
				createdAt: new Date().toISOString(),
				updatedAt: new Date().toISOString(),
			}
			setItems(prev => [newItem, ...prev])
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
						updatedAt: new Date().toISOString(),
					}
				}),
			)
		}
		return true
	}

	// ── Movement posting ──
	function openMovModal(itemId?: string) {
		const resolvedItem = itemId ? items.find(i => i.id === itemId) : items.find(i => i.lifecycleStatus === "Active")
		const firstDoc = resolvedItem ? DOCUMENT_TYPES_BY_CATEGORY[resolvedItem.category][0] : "IAR"
		setMovForm({
			...EMPTY_MOVEMENT_FORM,
			itemId: itemId ?? (resolvedItem?.id ?? ""),
			documentType: firstDoc,
			date: new Date().toISOString().slice(0, 10),
		})
		setMovError(null)
		setMovModalOpen(true)
	}

	function postMovement() {
		setMovError(null)
		const item = items.find(i => i.id === movForm.itemId)
		if (!item) { setMovError("Select a valid item."); return false }
		if (!movForm.referenceDoc.trim()) { setMovError("Reference document is required."); return false }
		const qty = Number(movForm.quantity)
		if (!Number.isFinite(qty) || qty <= 0) { setMovError("Quantity must be greater than zero."); return false }
		const today = new Date().toISOString().slice(0, 10)
		if (movForm.date > today) { setMovError("Transaction date cannot be in the future."); return false }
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
		if (qtyAfter < 0) { setMovError("Posting blocked: negative stock balance is not allowed."); return false }

		const newMovement: StockMovement = {
			id: generateId("MOV", movements.length),
			date: movForm.date,
			itemId: item.id,
			itemCode: item.itemCode,
			description: item.description,
			documentType: movForm.documentType,
			adjustmentMode: movForm.documentType === "Adjustment" ? movForm.adjustmentMode : undefined,
			adjustmentReason: movForm.documentType === "Adjustment" ? movForm.adjustmentReason : undefined,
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
			}),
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
		if (!item) { setCountError("Select a valid item."); return false }
		if (!countForm.countedBy.trim()) { setCountError("Counted By is required."); return false }
		const physQty = Number(countForm.physicalQty)
		if (!Number.isFinite(physQty) || physQty < 0) { setCountError("Physical quantity must be zero or greater."); return false }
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
			}),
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
			}),
		)
		setLifecycleModalOpen(false)
	}

	// ── Form panes ──
	const inputCls = "w-full rounded-md border px-3 py-2 text-sm"
	const inputSmCls = "w-full rounded-md border px-3 py-1.5 text-sm"
	const labelCls = "mb-0.5 block text-xs text-muted-foreground"
	const needsAccountability = itemForm.category === "Semi-Expendable" || itemForm.category === "PPE"

	const itemFormPane = (
		<div className="space-y-3">
			<div className="grid gap-2 md:grid-cols-2">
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
						<option value="PPE">Property, Plant & Equipment (PPE)</option>
					</select>
				</div>
			</div>
			<div>
				<label className={labelCls}>Description *</label>
				<input value={itemForm.description} onChange={e => setItemForm(p => ({ ...p, description: e.target.value }))} placeholder="Full item description" className={inputCls} />
			</div>
			<div className="grid gap-2 md:grid-cols-3">
				<div>
					<label className={labelCls}>Unit of Measure *</label>
					<input value={itemForm.uom} onChange={e => setItemForm(p => ({ ...p, uom: e.target.value }))} placeholder="pc, box, ream..." className={inputSmCls} />
				</div>
				<div>
					<label className={labelCls}>Unit Cost (₱)</label>
					<input type="number" min={0} step="0.01" value={itemForm.unitCost} onChange={e => setItemForm(p => ({ ...p, unitCost: e.target.value }))} className={inputSmCls} />
				</div>
				<div>
					<label className={labelCls}>Min Stock Level</label>
					<input type="number" min={0} value={itemForm.minStock} onChange={e => setItemForm(p => ({ ...p, minStock: e.target.value }))} className={inputSmCls} />
				</div>
			</div>
			<div className="grid gap-2 md:grid-cols-2">
				<div>
					<label className={labelCls}>Fund Cluster *</label>
					<input value={itemForm.fundCluster} onChange={e => setItemForm(p => ({ ...p, fundCluster: e.target.value }))} placeholder="e.g. 101" className={inputSmCls} />
				</div>
				<div>
					<label className={labelCls}>Office / Warehouse *</label>
					<input value={itemForm.officeWarehouse} onChange={e => setItemForm(p => ({ ...p, officeWarehouse: e.target.value }))} placeholder="Supply Office / WH-A" className={inputSmCls} />
				</div>
			</div>
			{needsAccountability && (
				<div className="rounded-md border border-indigo-200 bg-indigo-50 p-3 space-y-2">
					<p className="text-xs font-semibold text-indigo-800">Property Accountability — required for {itemForm.category}</p>
					<div className="grid gap-2 md:grid-cols-3">
						<div>
							<label className={labelCls}>Accountable Officer</label>
							<input value={itemForm.accountableOfficer} onChange={e => setItemForm(p => ({ ...p, accountableOfficer: e.target.value }))} placeholder="Full name" className={inputSmCls} />
						</div>
						<div>
							<label className={labelCls}>Office Assignment</label>
							<input value={itemForm.officeAssignment} onChange={e => setItemForm(p => ({ ...p, officeAssignment: e.target.value }))} placeholder="Department / Section" className={inputSmCls} />
						</div>
						<div>
							<label className={labelCls}>ICS / PAR Reference</label>
							<input value={itemForm.propertyDocRef} onChange={e => setItemForm(p => ({ ...p, propertyDocRef: e.target.value }))} placeholder="ICS-0001 / PAR-0001" className={inputSmCls} />
						</div>
					</div>
				</div>
			)}
		</div>
	)

	const itemPreviewPane = (
		<div className="rounded-md border bg-white p-6 text-sm space-y-3">
			<h4 className="text-center font-semibold uppercase tracking-wide">Inventory Item Record</h4>
			<div className="grid gap-1.5 border p-3 text-xs md:grid-cols-2">
				<p><span className="font-semibold">Item Code:</span> {itemForm.itemCode || "—"}</p>
				<p><span className="font-semibold">Category:</span> {itemForm.category}</p>
				<p className="md:col-span-2"><span className="font-semibold">Description:</span> {itemForm.description || "—"}</p>
				<p><span className="font-semibold">UOM:</span> {itemForm.uom || "—"}</p>
				<p><span className="font-semibold">Unit Cost:</span> ₱{Number(itemForm.unitCost || 0).toLocaleString("en-PH", { minimumFractionDigits: 2 })}</p>
				<p><span className="font-semibold">Fund Cluster:</span> {itemForm.fundCluster || "—"}</p>
				<p><span className="font-semibold">Office/WH:</span> {itemForm.officeWarehouse || "—"}</p>
				<p><span className="font-semibold">Min Stock:</span> {itemForm.minStock || "0"}</p>
			</div>
			<p className="text-xs text-muted-foreground italic text-center">Initial quantity is 0. Post an IAR to add stock.</p>
		</div>
	)

	const movFormPane = (
		<div className="space-y-3">
			{/* Context tip */}
			<div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-700">
				<span className="font-semibold">Tip:</span> Posting here updates the stock balance.
				To generate the official document, open the corresponding form from the{" "}
				<button onClick={() => setMovModalOpen(false)} className="underline font-semibold">Related Forms</button> panel below.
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
						{items.filter(i => i.lifecycleStatus === "Active").map(i => (
							<option key={i.id} value={i.id}>{i.itemCode} — {i.description}</option>
						))}
					</select>
				</div>
				<div>
					<label className={labelCls}>Document Type *</label>
					<select
						value={movForm.documentType}
						onChange={e => setMovForm(p => ({ ...p, documentType: e.target.value as DocumentType }))}
						className={inputCls}
					>
						{(docTypes as DocumentType[]).map(dt => (
							<option key={dt} value={dt}>{dt}</option>
						))}
					</select>
					{movForm.documentType in FORM_LINKS && (
						<p className="mt-1 text-xs text-muted-foreground">
							{FORM_LINKS[movForm.documentType]?.description}
						</p>
					)}
				</div>
			</div>

			{movForm.documentType === "Adjustment" && (
				<div className="grid gap-2 md:grid-cols-2">
					<div>
						<label className={labelCls}>Direction</label>
						<select value={movForm.adjustmentMode} onChange={e => setMovForm(p => ({ ...p, adjustmentMode: e.target.value as AdjustmentMode }))} className={inputSmCls}>
							<option value="Increase">Increase (+)</option>
							<option value="Decrease">Decrease (−)</option>
						</select>
					</div>
					<div>
						<label className={labelCls}>Reason *</label>
						<select value={movForm.adjustmentReason} onChange={e => setMovForm(p => ({ ...p, adjustmentReason: e.target.value }))} className={inputSmCls}>
							{ADJUSTMENT_REASONS.map(r => <option key={r} value={r}>{r}</option>)}
						</select>
					</div>
				</div>
			)}

			<div className="grid gap-2 md:grid-cols-3">
				<div>
					<label className={labelCls}>Quantity *</label>
					<input type="number" min={1} step="1" value={movForm.quantity} onChange={e => setMovForm(p => ({ ...p, quantity: e.target.value }))} className={inputSmCls} />
				</div>
				<div>
					<label className={labelCls}>Transaction Date *</label>
					<input type="date" value={movForm.date} max={new Date().toISOString().slice(0, 10)} onChange={e => setMovForm(p => ({ ...p, date: e.target.value }))} className={inputSmCls} />
				</div>
				<div>
					<label className={labelCls}>Reference No. * (e.g. {movForm.documentType}-XXXX)</label>
					<input value={movForm.referenceDoc} onChange={e => setMovForm(p => ({ ...p, referenceDoc: e.target.value }))} placeholder={`${movForm.documentType}-2026-001`} className={inputSmCls} />
				</div>
			</div>

			{movForm.date < new Date().toISOString().slice(0, 10) && (
				<div>
					<label className={labelCls}>Backdated Reason * (required for past dates)</label>
					<input value={movForm.backdatedReason} onChange={e => setMovForm(p => ({ ...p, backdatedReason: e.target.value }))} placeholder="Reason for backdating (min 5 characters)" className={inputCls} />
				</div>
			)}
			<div>
				<label className={labelCls}>Remarks</label>
				<input value={movForm.remarks} onChange={e => setMovForm(p => ({ ...p, remarks: e.target.value }))} placeholder="Optional notes" className={inputCls} />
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
		<div className="rounded-md border bg-white p-6 text-sm space-y-3">
			<h4 className="text-center font-semibold uppercase tracking-wide">Movement Preview</h4>
			<div className="grid gap-1.5 border p-3 text-xs md:grid-cols-2">
				<p><span className="font-semibold">Txn ID:</span> {generateId("MOV", movements.length)}</p>
				<p><span className="font-semibold">Date:</span> {movForm.date || "—"}</p>
				<p><span className="font-semibold">Item:</span> {selectedMovItem?.description ?? "—"}</p>
				<p><span className="font-semibold">Item Code:</span> {selectedMovItem?.itemCode ?? "—"}</p>
				<p><span className="font-semibold">Document Type:</span> {movForm.documentType}</p>
				<p><span className="font-semibold">Reference:</span> {movForm.referenceDoc || "—"}</p>
				<p><span className="font-semibold">Qty:</span> {movForm.quantity || "0"} {selectedMovItem?.uom ?? ""}</p>
				{movForm.documentType === "Adjustment" && (
					<p><span className="font-semibold">Direction:</span> {movForm.adjustmentMode} — {movForm.adjustmentReason}</p>
				)}
				<p className="md:col-span-2 pt-1 border-t">
					<span className="font-semibold">Balance Before:</span> {selectedMovItem?.quantity ?? "—"} {selectedMovItem?.uom ?? ""}
				</p>
				<p className={`md:col-span-2 font-semibold ${selectedMovQtyAfter !== null && selectedMovQtyAfter < 0 ? "text-red-600" : "text-emerald-700"}`}>
					Balance After: {selectedMovQtyAfter !== null ? `${selectedMovQtyAfter} ${selectedMovItem?.uom ?? ""}` : "—"}
				</p>
				{selectedMovQtyAfter !== null && selectedMovQtyAfter < 0 && (
					<p className="md:col-span-2 text-red-600 text-xs">Negative balance — posting will be blocked.</p>
				)}
			</div>
			{movForm.documentType in FORM_LINKS && (
				<div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
					<p className="font-semibold text-slate-700 mb-1">After posting, generate the official document:</p>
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
				<select value={countForm.itemId} onChange={e => setCountForm(p => ({ ...p, itemId: e.target.value }))} className={inputCls}>
					<option value="">— Select Item —</option>
					{items.filter(i => i.lifecycleStatus === "Active").map(i => (
						<option key={i.id} value={i.id}>{i.itemCode} — {i.description} (Book: {i.quantity} {i.uom})</option>
					))}
				</select>
			</div>
			<div className="grid gap-2 md:grid-cols-3">
				<div>
					<label className={labelCls}>Physical Count *</label>
					<input type="number" min={0} value={countForm.physicalQty} onChange={e => setCountForm(p => ({ ...p, physicalQty: e.target.value }))} className={inputSmCls} />
				</div>
				<div>
					<label className={labelCls}>Count Date *</label>
					<input type="date" value={countForm.countDate} max={new Date().toISOString().slice(0, 10)} onChange={e => setCountForm(p => ({ ...p, countDate: e.target.value }))} className={inputSmCls} />
				</div>
				<div>
					<label className={labelCls}>Counted By *</label>
					<input value={countForm.countedBy} onChange={e => setCountForm(p => ({ ...p, countedBy: e.target.value }))} placeholder="Name" className={inputSmCls} />
				</div>
			</div>
			<div>
				<label className={labelCls}>Remarks</label>
				<input value={countForm.remarks} onChange={e => setCountForm(p => ({ ...p, remarks: e.target.value }))} placeholder="Optional notes" className={inputCls} />
			</div>
		</div>
	)

	const countSelectedItem = items.find(i => i.id === countForm.itemId)
	const countVariance = countSelectedItem ? Number(countForm.physicalQty) - countSelectedItem.quantity : null

	const countPreviewPane = (
		<div className="rounded-md border bg-white p-6 text-sm space-y-3">
			<h4 className="text-center font-semibold uppercase tracking-wide">Physical Count Entry</h4>
			<div className="grid gap-1.5 border p-3 text-xs md:grid-cols-2">
				<p><span className="font-semibold">Item:</span> {countSelectedItem?.description ?? "—"}</p>
				<p><span className="font-semibold">UOM:</span> {countSelectedItem?.uom ?? "—"}</p>
				<p><span className="font-semibold">Book Qty:</span> {countSelectedItem?.quantity ?? "—"}</p>
				<p><span className="font-semibold">Physical Qty:</span> {countForm.physicalQty}</p>
				<p className={`md:col-span-2 font-semibold ${countVariance !== null && countVariance !== 0 ? "text-amber-700" : "text-emerald-700"}`}>
					Variance: {countVariance !== null ? `${countVariance > 0 ? "+" : ""}${countVariance}` : "—"}
				</p>
				<p><span className="font-semibold">Count Date:</span> {formatDate(countForm.countDate)}</p>
				<p><span className="font-semibold">Counted By:</span> {countForm.countedBy || "—"}</p>
			</div>
			<p className="text-xs text-muted-foreground italic text-center">Click Reconcile after verification to apply the variance.</p>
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
				{ name: "inventory_items", columns: ["id", "itemCode", "description", "category", "uom", "fundCluster", "officeWarehouse", "unitCost", "quantity", "minStock", "stockStatus", "lifecycleStatus", "accountableOfficer", "officeAssignment", "propertyDocRef"] },
				{ name: "stock_movements", columns: ["id", "date", "itemCode", "documentType", "quantity", "referenceDoc", "qtyBefore", "qtyAfter", "remarks"] },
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
				{/* ── How This Page Works ── */}
				<div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
					<p className="font-semibold text-slate-800 mb-2">How this page works</p>
					<ol className="list-decimal list-inside space-y-1 text-slate-600 text-xs">
						<li><span className="font-medium">Items tab</span> — your master inventory list. Register a new item with "Register Item". Items start at 0 quantity.</li>
						<li><span className="font-medium">Post Movement</span> — updates the stock balance (receipt = +qty, issuance = −qty). Always link to an official reference number (e.g. IAR-2026-001).</li>
						<li><span className="font-medium">Related Forms below</span> — after posting, open the corresponding official GAM document (IAR, RIS, ICS, PAR) to generate the printable form.</li>
						<li><span className="font-medium">Physical Count tab</span> — record the actual count vs book. Use Reconcile to update the balance.</li>
						<li><span className="font-medium">Alerts tab</span> — monitors low stock, out-of-stock, and unreconciled variances.</li>
					</ol>
				</div>

				{/* ── Related Forms Panel ── */}
				<div className="rounded-lg border bg-white p-4">
					<p className="text-sm font-semibold text-slate-800 mb-3">Related GAM Forms — generate official documents</p>
					<div className="grid gap-3 md:grid-cols-4">
						{Object.values(FORM_LINKS).map(link => (
							<Link
								key={link.label}
								href={link.href}
								className={`flex flex-col gap-1 rounded-md border p-3 transition-opacity hover:opacity-80 ${link.color}`}
							>
								<span className="text-sm font-bold">{link.label}</span>
								<span className="text-xs leading-snug">{link.description}</span>
								<span className="mt-auto text-xs font-medium underline">Open Form →</span>
							</Link>
						))}
					</div>
				</div>

				{/* ── Metrics ── */}
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard label="Total Items" value={metrics.total} icon={<HugeiconsIcon icon={File01Icon} className="size-5" />} />
					<ModuleMetricCard label="Low Stock" value={metrics.lowStock} icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />} />
					<ModuleMetricCard label="Out of Stock" value={metrics.outOfStock} icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />} />
					<ModuleMetricCard
						label="Total Stock Value"
						value={`₱${metrics.totalValue.toLocaleString("en-PH", { minimumFractionDigits: 2 })}`}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				{/* ── Tabs ── */}
				<Tabs value={activeTab} onValueChange={setActiveTab}>
					<TabsList className="grid w-full grid-cols-4">
						<TabsTrigger value="items">Items</TabsTrigger>
						<TabsTrigger value="movements">
							Movements
							{movements.length > 0 && (
								<span className="ml-1.5 rounded-full bg-primary/10 px-1.5 py-0.5 text-xs text-primary">{movements.length}</span>
							)}
						</TabsTrigger>
						<TabsTrigger value="physical-count">Physical Count</TabsTrigger>
						<TabsTrigger value="alerts">
							Alerts
							{alerts.length > 0 && (
								<span className="ml-1.5 rounded-full bg-rose-100 px-1.5 py-0.5 text-xs text-rose-700">{alerts.length}</span>
							)}
						</TabsTrigger>
					</TabsList>

					{/* ── Items Tab ── */}
					<TabsContent value="items" className="mt-4">
						<div className="rounded-lg border bg-white p-4">
							<div className="mb-3 grid gap-2 md:grid-cols-4">
								<input
									value={search}
									onChange={e => setSearch(e.target.value)}
									placeholder="Search code, description, office..."
									className="rounded-md border px-3 py-2 text-sm md:col-span-2"
								/>
								<select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value as ItemCategory | "All")} className="rounded-md border px-3 py-2 text-sm">
									<option value="All">All Categories</option>
									<option value="Supplies/Materials">Supplies / Materials</option>
									<option value="Semi-Expendable">Semi-Expendable</option>
									<option value="PPE">PPE</option>
								</select>
								<div className="flex gap-2">
									<select value={stockFilter} onChange={e => setStockFilter(e.target.value as StockStatus | "All")} className="flex-1 rounded-md border px-3 py-2 text-sm">
										<option value="All">All Stock</option>
										<option value="In Stock">In Stock</option>
										<option value="Low Stock">Low Stock</option>
										<option value="Out of Stock">Out of Stock</option>
									</select>
									<select value={lifecycleFilter} onChange={e => setLifecycleFilter(e.target.value as LifecycleStatus | "All")} className="flex-1 rounded-md border px-3 py-2 text-sm">
										<option value="All">All Status</option>
										{LIFECYCLE_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
									</select>
								</div>
							</div>

							<div className="overflow-x-auto">
								<table className="min-w-full divide-y divide-gray-200 text-sm">
									<thead className="bg-gray-50">
										<tr>
											<th className="px-3 py-2 text-left">Item</th>
											<th className="px-3 py-2 text-left">Category</th>
											<th className="px-3 py-2 text-left">Office / WH</th>
											<th className="px-3 py-2 text-right">Qty</th>
											<th className="px-3 py-2 text-right">Unit Cost</th>
											<th className="px-3 py-2 text-right">Stock Value</th>
											<th className="px-3 py-2 text-left">Stock Status</th>
											<th className="px-3 py-2 text-left">Lifecycle</th>
											<th className="px-3 py-2 text-left">Actions</th>
										</tr>
									</thead>
									<tbody>
										{paginatedItems.map(item => (
											<tr key={item.id} className="border-b align-top hover:bg-gray-50">
												<td className="px-3 py-2">
													<p className="font-medium">{item.description}</p>
													<p className="text-xs text-muted-foreground">{item.itemCode} · {item.uom}</p>
													{item.accountableOfficer && (
														<p className="text-xs text-indigo-600">{item.accountableOfficer} — {item.officeAssignment}</p>
													)}
												</td>
												<td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">{item.category}</td>
												<td className="px-3 py-2 text-xs text-muted-foreground">
													<p>{item.officeWarehouse}</p>
													<p className="text-zinc-400">FC: {item.fundCluster}</p>
												</td>
												<td className="px-3 py-2 text-right tabular-nums font-medium">{item.quantity}</td>
												<td className="px-3 py-2 text-right tabular-nums text-xs">₱{item.unitCost.toLocaleString("en-PH", { minimumFractionDigits: 2 })}</td>
												<td className="px-3 py-2 text-right tabular-nums text-xs">₱{(item.quantity * item.unitCost).toLocaleString("en-PH", { minimumFractionDigits: 2 })}</td>
												<td className="px-3 py-2">
													<span className={`inline-flex rounded-full px-2 py-0.5 text-xs ${stockStatusCls(item.stockStatus)}`}>{item.stockStatus}</span>
												</td>
												<td className="px-3 py-2">
													<span className={`inline-flex rounded-full px-2 py-0.5 text-xs ${lifecycleCls(item.lifecycleStatus)}`}>{item.lifecycleStatus}</span>
												</td>
												<td className="px-3 py-2">
													<div className="flex flex-wrap gap-1">
														<button onClick={() => openEditItem(item)} className="rounded border px-2 py-0.5 text-xs hover:bg-gray-100">Edit</button>
														<button
															onClick={() => { openMovModal(item.id) }}
															className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700 hover:bg-emerald-100"
														>
															Post Movement
														</button>
														<button onClick={() => openLifecycleModal(item)} className="rounded border px-2 py-0.5 text-xs hover:bg-gray-100">Lifecycle</button>
													</div>
												</td>
											</tr>
										))}
										{paginatedItems.length === 0 && (
											<tr><td className="px-3 py-6 text-center text-muted-foreground" colSpan={9}>No inventory items found.</td></tr>
										)}
									</tbody>
								</table>
							</div>
							<ModulePagination page={itemsPage} totalPages={itemsTotalPages} onPageChange={setItemsPage} pageSize={pageSize} onPageSizeChange={size => { setPageSize(size); setItemsPage(1) }} />
						</div>
					</TabsContent>

					{/* ── Movements Tab ── */}
					<TabsContent value="movements" className="mt-4">
						<div className="rounded-lg border bg-white p-4">
							<div className="mb-3 flex flex-wrap items-center justify-between gap-2">
								<div className="flex flex-wrap gap-2">
									<input value={movSearch} onChange={e => setMovSearch(e.target.value)} placeholder="Search item, reference..." className="rounded-md border px-3 py-2 text-sm" />
									<select value={movDocFilter} onChange={e => setMovDocFilter(e.target.value as DocumentType | "All")} className="rounded-md border px-3 py-2 text-sm">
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
								<button onClick={() => openMovModal()} className="rounded-md bg-primary px-3 py-2 text-sm text-white">Post Movement</button>
							</div>

							{/* Doc type legend */}
							<div className="mb-3 flex flex-wrap gap-2">
								{Object.values(FORM_LINKS).map(link => (
									<Link key={link.label} href={link.href} className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs ${link.color}`}>
										{link.label} Form →
									</Link>
								))}
							</div>

							<div className="overflow-x-auto">
								<table className="min-w-full divide-y divide-gray-200 text-sm">
									<thead className="bg-gray-50">
										<tr>
											<th className="px-3 py-2 text-left">Txn ID</th>
											<th className="px-3 py-2 text-left">Date</th>
											<th className="px-3 py-2 text-left">Item</th>
											<th className="px-3 py-2 text-left">Doc Type</th>
											<th className="px-3 py-2 text-left">Reference</th>
											<th className="px-3 py-2 text-right">Qty</th>
											<th className="px-3 py-2 text-right">Before</th>
											<th className="px-3 py-2 text-right">After</th>
											<th className="px-3 py-2 text-left">Remarks</th>
										</tr>
									</thead>
									<tbody>
										{paginatedMovements.map(mov => (
											<tr key={mov.id} className="border-b align-top">
												<td className="px-3 py-2 font-mono text-xs">{mov.id}</td>
												<td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">{formatDate(mov.date)}</td>
												<td className="px-3 py-2">
													<p className="text-xs font-medium">{mov.description}</p>
													<p className="text-xs text-muted-foreground">{mov.itemCode}</p>
												</td>
												<td className="px-3 py-2">
													<span className={`inline-flex rounded px-1.5 py-0.5 text-xs ${mov.documentType in FORM_LINKS ? FORM_LINKS[mov.documentType]!.color : "bg-slate-100 text-slate-700"}`}>
														{mov.documentType}
													</span>
													{mov.adjustmentMode && (
														<span className={`ml-1 text-xs ${mov.adjustmentMode === "Increase" ? "text-emerald-600" : "text-rose-600"}`}>
															{mov.adjustmentMode === "Increase" ? "+" : "−"}
														</span>
													)}
												</td>
												<td className="px-3 py-2 text-xs text-muted-foreground">{mov.referenceDoc}</td>
												<td className="px-3 py-2 text-right tabular-nums">{mov.quantity}</td>
												<td className="px-3 py-2 text-right tabular-nums text-xs text-muted-foreground">{mov.qtyBefore}</td>
												<td className="px-3 py-2 text-right tabular-nums text-xs font-medium">{mov.qtyAfter}</td>
												<td className="px-3 py-2 text-xs text-muted-foreground">
													{mov.remarks}
													{mov.backdatedReason && <p className="text-amber-600">Backdated: {mov.backdatedReason}</p>}
												</td>
											</tr>
										))}
										{paginatedMovements.length === 0 && (
											<tr><td className="px-3 py-6 text-center text-muted-foreground" colSpan={9}>No movements recorded.</td></tr>
										)}
									</tbody>
								</table>
							</div>
							<ModulePagination page={movPage} totalPages={movTotalPages} onPageChange={setMovPage} pageSize={pageSize} onPageSizeChange={size => { setPageSize(size); setMovPage(1) }} />
						</div>
					</TabsContent>

					{/* ── Physical Count Tab ── */}
					<TabsContent value="physical-count" className="mt-4">
						<div className="rounded-lg border bg-white p-4">
							<div className="mb-3 flex items-center justify-between">
								<p className="text-sm text-muted-foreground">Compare book balance vs actual physical count. Reconcile to update the stock balance.</p>
								<button onClick={openCountModal} className="rounded-md bg-primary px-3 py-2 text-sm text-white">Record Physical Count</button>
							</div>
							<div className="overflow-x-auto">
								<table className="min-w-full divide-y divide-gray-200 text-sm">
									<thead className="bg-gray-50">
										<tr>
											<th className="px-3 py-2 text-left">Count ID</th>
											<th className="px-3 py-2 text-left">Item</th>
											<th className="px-3 py-2 text-left">UOM</th>
											<th className="px-3 py-2 text-right">Book Qty</th>
											<th className="px-3 py-2 text-right">Physical Qty</th>
											<th className="px-3 py-2 text-right">Variance</th>
											<th className="px-3 py-2 text-left">Count Date</th>
											<th className="px-3 py-2 text-left">Counted By</th>
											<th className="px-3 py-2 text-left">Status</th>
											<th className="px-3 py-2 text-left">Action</th>
										</tr>
									</thead>
									<tbody>
										{paginatedCounts.map(entry => (
											<tr key={entry.id} className="border-b align-top">
												<td className="px-3 py-2 font-mono text-xs">{entry.id}</td>
												<td className="px-3 py-2">
													<p className="text-xs font-medium">{entry.description}</p>
													<p className="text-xs text-muted-foreground">{entry.itemCode}</p>
												</td>
												<td className="px-3 py-2 text-xs text-muted-foreground">{entry.uom}</td>
												<td className="px-3 py-2 text-right tabular-nums">{entry.bookQty}</td>
												<td className="px-3 py-2 text-right tabular-nums">{entry.physicalQty}</td>
												<td className={`px-3 py-2 text-right tabular-nums font-medium ${entry.variance === 0 ? "text-emerald-600" : "text-amber-600"}`}>
													{entry.variance > 0 ? "+" : ""}{entry.variance}
												</td>
												<td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">{formatDate(entry.countDate)}</td>
												<td className="px-3 py-2 text-xs text-muted-foreground">{entry.countedBy}</td>
												<td className="px-3 py-2">
													{entry.reconciled
														? <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-700">Reconciled</span>
														: <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-700">Pending</span>
													}
												</td>
												<td className="px-3 py-2">
													{!entry.reconciled && entry.variance !== 0 && (
														<button onClick={() => reconcileCount(entry.id)} className="rounded border border-emerald-300 px-2 py-0.5 text-xs text-emerald-700 hover:bg-emerald-50">
															Reconcile
														</button>
													)}
													{!entry.reconciled && entry.variance === 0 && (
														<span className="text-xs text-muted-foreground">No variance</span>
													)}
												</td>
											</tr>
										))}
										{paginatedCounts.length === 0 && (
											<tr><td className="px-3 py-6 text-center text-muted-foreground" colSpan={10}>No physical count entries yet.</td></tr>
										)}
									</tbody>
								</table>
							</div>
							<ModulePagination page={countPage} totalPages={countTotalPages} onPageChange={setCountPage} pageSize={pageSize} onPageSizeChange={size => { setPageSize(size); setCountPage(1) }} />
						</div>
					</TabsContent>

					{/* ── Alerts Tab ── */}
					<TabsContent value="alerts" className="mt-4">
						<div className="rounded-lg border bg-white p-4">
							<h2 className="mb-3 text-sm font-semibold">Stock & Reconciliation Alerts</h2>
							{alerts.length === 0 ? (
								<div className="flex flex-col items-center gap-2 py-10 text-muted-foreground">
									<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-8 text-emerald-400" />
									<p className="text-sm">No alerts. All items are within normal levels.</p>
								</div>
							) : (
								<div className="space-y-2">
									{alerts.map((alert, i) => (
										<div
											key={i}
											className={`flex items-start gap-2 rounded-md border px-3 py-2 text-sm ${
												alert.severity === "error" ? "border-rose-200 bg-rose-50"
												: alert.severity === "warning" ? "border-amber-200 bg-amber-50"
												: "border-blue-200 bg-blue-50"
											}`}
										>
											<HugeiconsIcon
												icon={AlertCircleIcon}
												className={`mt-0.5 size-4 shrink-0 ${
													alert.severity === "error" ? "text-rose-500"
													: alert.severity === "warning" ? "text-amber-500"
													: "text-blue-500"
												}`}
											/>
											<div>
												<p className={alert.severity === "error" ? "text-rose-700" : alert.severity === "warning" ? "text-amber-700" : "text-blue-700"}>
													{alert.message}
												</p>
												<p className="text-xs text-muted-foreground">Item Code: {alert.itemCode}</p>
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
			<CreateRecordModal
				open={itemModalOpen}
				onOpenChange={setItemModalOpen}
				title={itemModalMode === "create" ? "Register Inventory Item" : "Edit Inventory Item"}
				description="Category determines which document types (IAR/RIS/ICS/PAR) apply to this item."
				createLabel={itemModalMode === "create" ? "Register Item" : "Update Item"}
				error={itemError}
				loading={false}
				onReset={() => setItemForm({ ...EMPTY_ITEM_FORM })}
				onCreate={async () => { if (saveItem()) setItemModalOpen(false) }}
				form={itemFormPane}
				preview={itemPreviewPane}
			/>

			{/* ── Post Movement Modal ── */}
			<CreateRecordModal
				open={movModalOpen}
				onOpenChange={setMovModalOpen}
				title="Post Stock Movement"
				description="Updates the stock balance. Use the reference number from the official GAM form (IAR, RIS, ICS, or PAR)."
				createLabel="Post Movement"
				error={movError}
				loading={false}
				onReset={() => setMovForm({ ...EMPTY_MOVEMENT_FORM })}
				onCreate={async () => { if (postMovement()) setMovModalOpen(false) }}
				form={movFormPane}
				preview={movPreviewPane}
			/>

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
				onCreate={async () => { if (saveCount()) setCountModalOpen(false) }}
				form={countFormPane}
				preview={countPreviewPane}
			/>

			{/* ── Lifecycle Modal ── */}
			{lifecycleItem && (
				<CreateRecordModal
					open={lifecycleModalOpen}
					onOpenChange={setLifecycleModalOpen}
					title="Update Lifecycle Status"
					description={`${lifecycleItem.description} (${lifecycleItem.itemCode})`}
					createLabel="Update Status"
					error={null}
					loading={false}
					viewMode={false}
					onCreate={async () => { saveLifecycle() }}
					form={
						<div className="space-y-3">
							<div>
								<label className={labelCls}>Current Status</label>
								<p className="text-sm font-medium">{lifecycleItem.lifecycleStatus}</p>
							</div>
							<div>
								<label className={labelCls}>New Lifecycle Status</label>
								<select value={lifecycleStatus} onChange={e => setLifecycleStatus(e.target.value as LifecycleStatus)} className={inputCls}>
									{LIFECYCLE_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
								</select>
							</div>
							<p className="text-xs text-muted-foreground">Items set to Disposed, Lost, or Transferred will no longer appear in movement posting.</p>
						</div>
					}
					preview={
						<div className="rounded-md border bg-white p-6 text-sm space-y-3">
							<h4 className="text-center font-semibold uppercase tracking-wide">Lifecycle Update</h4>
							<div className="grid gap-1.5 border p-3 text-xs">
								<p><span className="font-semibold">Item:</span> {lifecycleItem.description}</p>
								<p><span className="font-semibold">Item Code:</span> {lifecycleItem.itemCode}</p>
								<p><span className="font-semibold">Category:</span> {lifecycleItem.category}</p>
								<p><span className="font-semibold">From:</span> {lifecycleItem.lifecycleStatus}</p>
								<p className="font-semibold text-blue-700">To: {lifecycleStatus}</p>
							</div>
						</div>
					}
				/>
			)}
		</PsmsModulePage>
	)
}
