"use client"

import { useMemo, useRef, useState } from "react"
import { CheckmarkCircle02Icon, File01Icon, NoteIcon, TimeQuarterPassIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { EditModal } from "@/core/components/data-table/edit-modal"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

import { RisCreateForm } from "./components/ris-create-form"
import { RisDocumentPreview } from "./components/ris-document-preview"
import type { RisItem, RisRecord, RisStatus } from "./types"
import { EMPTY_BASIC_FORM, EMPTY_ITEM_DRAFT, formatDateTime, generateRisNo } from "./components/ris-utils"
import { RisViewModal } from "./components/ris-view-modal"
import { authClient } from "@/services/better-auth/auth-client"

import html2canvas from "html2canvas"
import jsPDF from "jspdf"

// ─── Picking / Inventory types ────────────────────────────────────────────────

type PickingPolicy = "FIFO" | "LIFO" | "FEFO"

type RuleRow = {
	id: string
	category: string
	warehouse: string
	policy: PickingPolicy
	effectiveDate: string
	version: number
	updatedBy: string
	updatedAt: string
}

type LotRow = {
	id: string
	itemCode: string
	itemName: string
	category: string
	warehouse: string
	batchNo: string
	mfgDate: string
	expiryDate: string
	onHand: number
	status: string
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
	pickingCriteria?: "FIFO" | "LIFO" | "FEFO"
	createdAt: string
	updatedAt: string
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
	remarks?: string
}

type BatchAllocation = {
	batchNo: string
	qty: number
	expiryDate?: string
}

// ─── Picking plan utility ─────────────────────────────────────────────────────

function pickingPolicyLabel(policy: PickingPolicy) {
	if (policy === "FIFO") return "FIFO — First In, First Out (oldest received first)"
	if (policy === "LIFO") return "LIFO — Last In, First Out (newest received first)"
	return "FEFO — First to Expire, First Out (earliest expiry first)"
}

function sortLotsByPolicy(lots: LotRow[], policy: PickingPolicy): LotRow[] {
	if (policy === "FIFO") return [...lots].sort((a, b) => new Date(a.mfgDate).getTime() - new Date(b.mfgDate).getTime())
	if (policy === "LIFO") return [...lots].sort((a, b) => new Date(b.mfgDate).getTime() - new Date(a.mfgDate).getTime())
	return [...lots].sort((a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime())
}

function computePickingPlan(
	itemCode: string,
	issuedQty: number,
	lots: LotRow[],
	rules: RuleRow[],
	inventoryItems: InventoryItem[],
	overridePolicy?: PickingPolicy,
): { allocations: BatchAllocation[]; policy: PickingPolicy | null; available: number } {
	const invItem = inventoryItems.find(item => item.itemCode === itemCode)
	const category = invItem?.category ?? ""
	const warehouse = invItem?.officeWarehouse ?? ""

	const available = invItem?.quantity ?? 0

	// Find applicable rule (highest version for matching category + warehouse)
	const candidates = rules
		.filter(r => r.category === category && r.warehouse === warehouse)
		.sort((a, b) => b.version - a.version)
	const rule = candidates[0] ?? null

	const itemLots = lots
		.filter(lot => lot.itemCode === itemCode && lot.onHand > 0)

	const policy: PickingPolicy | null = overridePolicy ?? (invItem?.pickingCriteria ?? null) ?? rule?.policy ?? null
	const sorted = policy ? sortLotsByPolicy(itemLots, policy) : itemLots

	const allocations: BatchAllocation[] = []
	let remaining = issuedQty

	for (const lot of sorted) {
		if (remaining <= 0) break
		const take = Math.min(lot.onHand, remaining)
		allocations.push({ batchNo: lot.batchNo, qty: take, expiryDate: lot.expiryDate })
		remaining -= take
	}

	return { allocations, policy, available }
}

// ─── Picking Plan Panel ───────────────────────────────────────────────────────

function PickingPlanPanel({
	items,
	lots,
	rules,
	inventoryItems,
}: {
	items: RisItem[]
	lots: LotRow[]
	rules: RuleRow[]
	inventoryItems: InventoryItem[]
}) {
	const plans = items
		.filter(item => item.issuedQty > 0 && item.stockNo.trim().length > 0)
		.map(item => ({
			item,
			...computePickingPlan(item.stockNo, item.issuedQty, lots, rules, inventoryItems, (item.pickingCriteria as PickingPolicy | undefined) || undefined),
		}))

	if (plans.length === 0) return null

	return (
		<div className="mt-4 rounded-lg border border-violet-200 bg-violet-50 p-4 text-sm">
			<div className="mb-3 flex items-start justify-between gap-3">
				<div>
					<p className="mb-1 font-semibold text-violet-900">📦 Automated Picking Plan</p>
					<p className="text-xs text-violet-700">
						Batches are automatically allocated based on picking criteria (FIFO/LIFO/FEFO). This plan will be applied when RIS is approved.
					</p>
				</div>
				<span className="rounded-lg bg-violet-100 px-2.5 py-1 text-[10px] font-bold text-violet-700">
					{plans.length} item{plans.length !== 1 ? 's' : ''}
				</span>
			</div>
			<div className="mb-3 grid gap-2 rounded-md border border-violet-300 bg-white p-2.5 text-[10px] sm:grid-cols-3">
				<div>
					<span className="font-semibold text-violet-800">FIFO:</span>
					<span className="ml-1 text-slate-600">Oldest batch first</span>
				</div>
				<div>
					<span className="font-semibold text-violet-800">LIFO:</span>
					<span className="ml-1 text-slate-600">Newest batch first</span>
				</div>
				<div>
					<span className="font-semibold text-violet-800">FEFO:</span>
					<span className="ml-1 text-slate-600">Expires soonest first</span>
				</div>
			</div>
			<div className="space-y-3">
				{plans.map(({ item, allocations, policy, available }) => (
					<div key={item.id} className="rounded-md border border-violet-200 bg-white p-3">
						<div className="flex items-start justify-between gap-2">
							<div className="flex-1">
								<p className="font-medium text-slate-800">
									{item.description || item.stockNo}
								</p>
								<p className="text-xs text-slate-500">
									Stock No: <span className="font-mono">{item.stockNo}</span>
									{" · "}Issued: <strong>{item.issuedQty}</strong>
									{" · "}In stock: <strong className={available < item.issuedQty ? "text-rose-600" : "text-green-700"}>{available}</strong>
								</p>
								{item.pickingCriteria && (
									<p className="mt-0.5 text-[10px] text-blue-600">
										🎯 Item override: {item.pickingCriteria}
									</p>
								)}
							</div>
							<span className={`flex-shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${policy ? "bg-violet-100 text-violet-800" : "bg-slate-100 text-slate-600"}`}>
								{policy ?? "No rule"}
							</span>
						</div>
						{policy && (
							<p className="mt-1 text-xs text-slate-400">{pickingPolicyLabel(policy)}</p>
						)}
						{allocations.length > 0 ? (
							<div className="mt-2 space-y-1">
								{allocations.map((alloc, idx) => (
									<div key={idx} className="flex items-center gap-2 text-xs">
										<span className="rounded bg-violet-100 px-1.5 py-0.5 font-mono text-violet-800">{alloc.batchNo}</span>
										<span className="text-slate-600">× {alloc.qty}</span>
										{alloc.expiryDate && (
											<span className="text-slate-400">exp {alloc.expiryDate}</span>
										)}
									</div>
								))}
							</div>
						) : (
							<p className="mt-2 text-xs text-rose-500">No batches available — stock insufficient or no lots found.</p>
						)}
					</div>
				))}
			</div>
		</div>
	)
}

const INITIAL_RECORDS: RisRecord[] = [
	{
		id: "1",
		risNo: "RIS-2026-03-001",
		entityName: "General Services Office",
		fundCluster: "Regular Agency Fund",
		division: "Administration",
		responsibilityCenterCode: "RCC-1001",
		officeName: "Supply and Logistics",
		risDate: "2026-03-10",
		issueDate: "2026-03-12",
		purpose: "Issue printer toners and bond paper for Q2 operations.",
		requestedByName: "Maria Dela Cruz",
		requestedByDesignation: "Admin Aide II",
		requestedByDate: "2026-03-10",
		approvedByName: "Juan Santos",
		approvedByDesignation: "Administrative Officer V",
		approvedByDate: "2026-03-11",
		issuedByName: "Liza Gomez",
		issuedByDesignation: "Supply Officer",
		issuedByDate: "2026-03-12",
		receivedByName: "Carlos Reyes",
		receivedByDesignation: "End User",
		receivedByDate: "2026-03-12",
		items: [
			{
				id: "ITEM-001",
				lineNo: 1,
				stockNo: "101-01",
				unit: "box",
				description: "Bond paper A4, 80gsm",
				requestedQty: 5,
				stockAvailable: true,
				issuedQty: 5,
				remarks: "",
			},
			{
				id: "ITEM-002",
				lineNo: 2,
				stockNo: "101-05",
				unit: "pc",
				description: "Black toner cartridge, HP 110A",
				requestedQty: 2,
				stockAvailable: true,
				issuedQty: 2,
				remarks: "For Finance printers",
			},
		],
		status: "Approved",
		createdAt: "2026-03-10T08:10:00Z",
	},
	{
		id: "2",
		risNo: "RIS-2026-03-002",
		entityName: "General Services Office",
		fundCluster: "Regular Agency Fund",
		division: "Operations",
		responsibilityCenterCode: "RCC-1002",
		officeName: "Property and Supply",
		risDate: "2026-03-11",
		issueDate: "",
		purpose: "Request tools for maintenance team deployment.",
		requestedByName: "Ana Flores",
		requestedByDesignation: "Maintenance Lead",
		requestedByDate: "2026-03-11",
		approvedByName: "Ricardo Lim",
		approvedByDesignation: "Operations Manager",
		approvedByDate: "2026-03-12",
		issuedByName: "",
		issuedByDesignation: "",
		issuedByDate: "",
		receivedByName: "",
		receivedByDesignation: "",
		receivedByDate: "",
		items: [
			{
				id: "ITEM-001",
				lineNo: 1,
				stockNo: "202-11",
				unit: "set",
				description: "Basic tool kit (hammer, pliers, screwdriver set)",
				requestedQty: 3,
				stockAvailable: false,
				issuedQty: 0,
				remarks: "Awaiting delivery",
			},
		],
		status: "Submitted",
		createdAt: "2026-03-11T05:00:00Z",
	},
]

export default function Page() {
	const { value: records, setValue: setRecords, isHydrating } = useGamCollectionState<RisRecord[]>({
		moduleKey: "reports-ris",
		collectionKey: "records",
		initialValue: INITIAL_RECORDS,
	})

	// Shared inventory state — same keys as IAR and inventory-item pages
	const { value: pickingRules } = useGamCollectionState<RuleRow[]>({
		moduleKey: "supply-picking-criteria",
		collectionKey: "rules",
		initialValue: [],
	})
	const { value: batchLots, setValue: setBatchLots } = useGamCollectionState<LotRow[]>({
		moduleKey: "supply-batch-expiry-monitoring",
		collectionKey: "batches",
		initialValue: [],
	})
	const { value: inventoryItems, setValue: setInventoryItems } = useGamCollectionState<InventoryItem[]>({
		moduleKey: "supply-inventory-item",
		collectionKey: "items-v3",
		initialValue: [],
	})
	const { value: inventoryMovements, setValue: setInventoryMovements } = useGamCollectionState<StockMovement[]>({
		moduleKey: "supply-inventory-item",
		collectionKey: "movements-v3",
		initialValue: [],
	})

	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<RisStatus | "All">("All")
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [activeTab, setActiveTab] = useState("basic")
	const [page, setPage] = useState(1)
	const [risNo, setRisNo] = useState(generateRisNo(INITIAL_RECORDS.length + 1))
	const [basicForm, setBasicForm] = useState({ ...EMPTY_BASIC_FORM })
	const [items, setItems] = useState<RisItem[]>([])
	const [itemDraft, setItemDraft] = useState({ ...EMPTY_ITEM_DRAFT })
	const [formError, setFormError] = useState<string | null>(null)
	const previewContentRef = useRef<HTMLDivElement>(null)

	const [viewRecord, setViewRecord] = useState<RisRecord | null>(null)
	const [isViewOpen, setIsViewOpen] = useState(false)
	const [isEditOpen, setIsEditOpen] = useState(false)
	const [editRecordId, setEditRecordId] = useState<string | null>(null)
	const [editBasicForm, setEditBasicForm] = useState({ ...EMPTY_BASIC_FORM })
	const [editItems, setEditItems] = useState<RisItem[]>([])
	const [editItemDraft, setEditItemDraft] = useState({ ...EMPTY_ITEM_DRAFT })
	const [editActiveTab, setEditActiveTab] = useState("basic")
	const [editError, setEditError] = useState<string | null>(null)

	const { data: session } = authClient.useSession()
	const userRole = ((session?.user as any)?.role as string) ?? "supply"
	const isEnduser = userRole === "enduser"

	const filteredRecords = useMemo(() => {
		return records.filter(record => {
			const matchedStatus = statusFilter === "All" || record.status === statusFilter
			const text = `${record.risNo} ${record.officeName} ${record.division} ${record.purpose}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchedStatus && matchedSearch
		})
	}, [records, search, statusFilter])

	const metrics = useMemo(() => {
		return {
			total: records.length,
			draft: records.filter(record => record.status === "Draft").length,
			submitted: records.filter(record => record.status === "Submitted").length,
			approved: records.filter(record => record.status === "Approved").length,
		}
	}, [records])

	const [pageSize, setPageSize] = useState(10)
	const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize))
	const safePage = Math.min(page, totalPages)
	const paginatedRecords = useMemo(() => {
		const start = (safePage - 1) * pageSize
		return filteredRecords.slice(start, start + pageSize)
	}, [filteredRecords, safePage, pageSize])

	function seedMockData() {
		setRecords(INITIAL_RECORDS)
		setSearch("")
		setStatusFilter("All")
		setPage(1)
	}

	function toBasicForm(record: RisRecord) {
		return {
			entityName: record.entityName,
			fundCluster: record.fundCluster,
			division: record.division,
			responsibilityCenterCode: record.responsibilityCenterCode,
			officeName: record.officeName,
			risDate: record.risDate,
			issueDate: record.issueDate,
			purpose: record.purpose,
			requestedByName: record.requestedByName,
			requestedByDesignation: record.requestedByDesignation,
			requestedByDate: record.requestedByDate,
			approvedByName: record.approvedByName,
			approvedByDesignation: record.approvedByDesignation,
			approvedByDate: record.approvedByDate,
			issuedByName: record.issuedByName,
			issuedByDesignation: record.issuedByDesignation,
			issuedByDate: record.issuedByDate,
			receivedByName: record.receivedByName,
			receivedByDesignation: record.receivedByDesignation,
			receivedByDate: record.receivedByDate,
		}
	}

	function openViewModal(record: RisRecord) {
		setViewRecord(record)
		setIsViewOpen(true)
	}

	function openEditModal(record: RisRecord) {
		setEditRecordId(record.id)
		setEditBasicForm(toBasicForm(record))
		setEditItems(record.items)
		setEditItemDraft({ ...EMPTY_ITEM_DRAFT })
		setEditActiveTab("basic")
		setEditError(null)
		setIsEditOpen(true)
	}

	async function handleDownloadPreview() {
    if (!previewContentRef.current) return
    const canvas = await html2canvas(previewContentRef.current, { scale: 2 })
    const imgData = canvas.toDataURL("image/png")
    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" })
    const pageWidth = pdf.internal.pageSize.getWidth()
    const pageHeight = (canvas.height * pageWidth) / canvas.width
    pdf.addImage(imgData, "PNG", 0, 0, pageWidth, pageHeight)
    pdf.save(`${risNo}.pdf`)
}

const previewContent = (
    <div className="space-y-3">
        <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={handleDownloadPreview}>
                Download PDF
            </Button>
        </div>
        <div ref={previewContentRef}>
            <RisDocumentPreview
                basicForm={basicForm}
                risNo={risNo}
                items={items}
            />
        </div>
    </div>
)

	function saveEditedRis() {
		if (!editRecordId) return
		setEditError(null)
		if (
			editBasicForm.entityName.trim().length === 0 ||
			editBasicForm.fundCluster.trim().length === 0 ||
			editBasicForm.division.trim().length === 0 ||
			editBasicForm.officeName.trim().length === 0 ||
			editBasicForm.risDate.trim().length === 0
		) {
			setEditError("Complete all required basic information fields.")
			setEditActiveTab("basic")
			return
		}
		if (editItems.length === 0) {
			setEditError("Add at least one item before saving.")
			setEditActiveTab("items")
			return
		}

		setRecords(prev =>
			prev.map(record => {
				if (record.id !== editRecordId) return record
				return {
					...record,
					...{
						entityName: editBasicForm.entityName.trim(),
						fundCluster: editBasicForm.fundCluster.trim(),
						division: editBasicForm.division.trim(),
						responsibilityCenterCode: editBasicForm.responsibilityCenterCode.trim(),
						officeName: editBasicForm.officeName.trim(),
						risDate: editBasicForm.risDate,
						issueDate: editBasicForm.issueDate,
						purpose: editBasicForm.purpose.trim(),
						requestedByName: editBasicForm.requestedByName.trim(),
						requestedByDesignation: editBasicForm.requestedByDesignation.trim(),
						requestedByDate: editBasicForm.requestedByDate,
						approvedByName: editBasicForm.approvedByName.trim(),
						approvedByDesignation: editBasicForm.approvedByDesignation.trim(),
						approvedByDate: editBasicForm.approvedByDate,
						issuedByName: editBasicForm.issuedByName.trim(),
						issuedByDesignation: editBasicForm.issuedByDesignation.trim(),
						issuedByDate: editBasicForm.issuedByDate,
						receivedByName: editBasicForm.receivedByName.trim(),
						receivedByDesignation: editBasicForm.receivedByDesignation.trim(),
						receivedByDate: editBasicForm.receivedByDate,
						items: editItems,
					},
				}
			})
		)
		setIsEditOpen(false)
	}

	function openCreateModal() {
		setRisNo(generateRisNo(records.length + 1))
		setBasicForm({ ...EMPTY_BASIC_FORM })
		setItems([])
		setItemDraft({ ...EMPTY_ITEM_DRAFT })
		setFormError(null)
		setActiveTab("basic")
		setIsCreateOpen(true)
	}

	function resetCreateForm() {
		setBasicForm({ ...EMPTY_BASIC_FORM })
		setItems([])
		setItemDraft({ ...EMPTY_ITEM_DRAFT })
		setFormError(null)
		setActiveTab("basic")
	}

	function refreshRisNo() {
		const random = Math.floor(Math.random() * 900) + 100
		setRisNo(`RIS-2026-03-${random}`)
	}

	function addItem() {
		setFormError(null)
		if (
			itemDraft.stockNo.trim().length === 0 ||
			itemDraft.unit.trim().length === 0 ||
			itemDraft.description.trim().length === 0
		) {
			setFormError("Complete item fields (Stock No., Unit, Description) before adding.")
			return
		}

		const requestedQty = Number(itemDraft.requestedQty)
		if (!Number.isFinite(requestedQty) || requestedQty <= 0) {
			setFormError("Requested quantity must be greater than zero.")
			return
		}

		const issuedQty = isEnduser ? 0 : Number(itemDraft.issuedQty)
		if (!isEnduser && (!Number.isFinite(issuedQty) || issuedQty < 0)) {
			setFormError("Issued quantity must be zero or greater.")
			return
		}

		setItems(prev => [
			...prev,
			{
				id: `ITEM-${String(prev.length + 1).padStart(3, "0")}`,
				lineNo: prev.length + 1,
				stockNo: itemDraft.stockNo.trim(),
				unit: itemDraft.unit.trim(),
				description: itemDraft.description.trim(),
				requestedQty,
				stockAvailable: itemDraft.stockAvailable,
				issuedQty,
				remarks: itemDraft.remarks.trim(),
				pickingCriteria: (itemDraft.pickingCriteria as PickingPolicy) || undefined,
			},
		])

		setItemDraft({ ...EMPTY_ITEM_DRAFT })
	}

	function removeItem(id: string) {
		setItems(prev => prev.filter(item => item.id !== id).map((item, index) => ({ ...item, lineNo: index + 1 })))
	}

	function createRequisitionAndIssueSlip() {
		setFormError(null)
		if (
			basicForm.entityName.trim().length === 0 ||
			basicForm.fundCluster.trim().length === 0 ||
			basicForm.division.trim().length === 0 ||
			basicForm.officeName.trim().length === 0 ||
			basicForm.risDate.trim().length === 0
		) {
			setFormError("Complete all required basic information fields.")
			setActiveTab("basic")
			return false
		}
		if (items.length === 0) {
			setFormError("Add at least one item before creating the RIS.")
			setActiveTab("items")
			return false
		}

		setRecords(prev => [
			{
				id: String(prev.length + 1),
				risNo,
				entityName: basicForm.entityName.trim(),
				fundCluster: basicForm.fundCluster.trim(),
				division: basicForm.division.trim(),
				responsibilityCenterCode: basicForm.responsibilityCenterCode.trim(),
				officeName: basicForm.officeName.trim(),
				risDate: basicForm.risDate,
				issueDate: basicForm.issueDate,
				purpose: basicForm.purpose.trim(),
				requestedByName: basicForm.requestedByName.trim() || "END USER",
				requestedByDesignation: basicForm.requestedByDesignation.trim(),
				requestedByDate: basicForm.requestedByDate,
				approvedByName: basicForm.approvedByName.trim(),
				approvedByDesignation: basicForm.approvedByDesignation.trim(),
				approvedByDate: basicForm.approvedByDate,
				issuedByName: basicForm.issuedByName.trim(),
				issuedByDesignation: basicForm.issuedByDesignation.trim(),
				issuedByDate: basicForm.issuedByDate,
				receivedByName: basicForm.receivedByName.trim(),
				receivedByDesignation: basicForm.receivedByDesignation.trim(),
				receivedByDate: basicForm.receivedByDate,
				items,
				status: isEnduser ? "Submitted" : "Draft",
				createdAt: new Date().toISOString(),
			},
			...prev,
		])

		return true
	}

	function updateStatus(id: string, status: RisStatus) {
		const record = records.find(r => r.id === id)

		if (status === "Approved" && record) {
			const today = new Date().toISOString().slice(0, 10)
			const ts = Date.now()

			// Compute picking plans for each item and apply deductions
			let updatedItems = [...inventoryItems]
			let updatedLots = [...batchLots]
			const newMovements: StockMovement[] = []

			record.items.forEach((item, idx) => {
				if (item.issuedQty <= 0 || item.stockNo.trim().length === 0) return

				const { allocations } = computePickingPlan(item.stockNo, item.issuedQty, updatedLots, pickingRules, updatedItems, (item.pickingCriteria as PickingPolicy | undefined) || undefined)
				if (allocations.length === 0) return

				// Deduct from batch lots
				allocations.forEach(alloc => {
					updatedLots = updatedLots.map(lot => {
						if (lot.batchNo !== alloc.batchNo || lot.itemCode !== item.stockNo) return lot
						const newOnHand = Math.max(0, lot.onHand - alloc.qty)
						return { ...lot, onHand: newOnHand, status: newOnHand === 0 ? "Depleted" : lot.status }
					})
				})

				// Deduct from inventory item quantity and create movement
				updatedItems = updatedItems.map(inv => {
					if (inv.itemCode !== item.stockNo) return inv
					const newQty = Math.max(0, inv.quantity - item.issuedQty)
					const stockStatus =
						newQty <= 0 ? "Out of Stock" : newQty <= inv.minStock ? "Low Stock" : "In Stock"
					newMovements.push({
						id: `MOV-RIS-${ts}-${idx}`,
						date: today,
						itemId: inv.id,
						itemCode: inv.itemCode,
						description: inv.description,
						documentType: "RIS",
						quantity: item.issuedQty,
						referenceDoc: record.risNo,
						enteredBy: record.issuedByName || "supply.officer",
						qtyBefore: inv.quantity,
						qtyAfter: newQty,
						remarks: `Issued via ${record.risNo} — ${item.description}`,
					})
					return { ...inv, quantity: newQty, stockStatus, updatedAt: today }
				})
			})

			setInventoryItems(updatedItems)
			setBatchLots(updatedLots)
			setInventoryMovements(prev => [...prev, ...newMovements])
		}

		setRecords(prev => prev.map(record => (record.id === id ? { ...record, status } : record)))
	}

	function deleteRecord(id: string) {
		setRecords(prev => prev.filter(record => record.id !== id))
	}

	const headerActions = (
		<ModuleHeaderActions
			createLabel={isEnduser ? "Submit Request" : "Create RIS"}
			onCreate={openCreateModal}
			storyTitle="Requisition and Issue Slip User Stories"
			story={isEnduser ? "As an End User, I want to submit requisition requests so that supply officers can process and issue the items I need." : "As a Supply Officer, I want to create and track Requisition and Issue Slips so that stock releases are controlled with proper approvals and issuance records."}
			regulatoryBasis="GAM Volume II prescribed Requisition and Issue Slip (RIS) form — Appendix 63."
			schemaTables={[
				{
					name: "requisition_and_issue_slips",
					columns: [
						"id",
						"risNo",
						"risDate",
						"issueDate",
						"entityName",
						"fundCluster",
						"division",
						"officeName",
						"responsibilityCenterCode",
						"purpose",
						"status",
						"requestedByName",
						"approvedByName",
						"issuedByName",
						"receivedByName",
						"officeId",
						"remarks",
						"createdAt",
						"updatedAt",
					],
				},
			]}
			acceptanceChecks={[
				"Search and status filter are positioned above the RIS table.",
				"RIS records are listed with item counts and workflow status.",
				"Create action is available in the header and opens modal with document preview.",
			]}
		/>
	)

	if (isHydrating) {
		return (
			<PsmsModulePage
				title="Requisition and Issue Slip (RIS)"
				description="Requisition and Issue Slip (RIS) management with modal creation workflow and live document preview."
				headerChildren={headerActions}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Requisition and Issue Slip (RIS)"
			description="Requisition and Issue Slip (RIS) management with modal creation workflow and live document preview."
			headerChildren={headerActions}
		>
			<div className="space-y-4">
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Total RIS"
						value={metrics.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Draft"
						value={metrics.draft}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Submitted"
						value={metrics.submitted}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Approved"
						value={metrics.approved}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				<div className="rounded-lg border bg-white p-4">
					<div className="grid items-center gap-2 md:grid-cols-4">
						<input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search RIS number, office, division, purpose" className="rounded-md border px-3 py-2 text-sm md:col-span-2" />
						<select value={statusFilter} onChange={event => setStatusFilter(event.target.value as RisStatus | "All")} className="rounded-md border px-3 py-2 text-sm">
							<option value="All">All Status</option>
							<option value="Draft">Draft</option>
							<option value="Submitted">Submitted</option>
							<option value="Approved">Approved</option>
						</select>
						<div className="flex justify-end md:justify-start">
							<Button variant="secondary" size="sm" onClick={seedMockData}>
								Load sample data
							</Button>
						</div>
					</div>

					<div className="mt-4 overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200 text-sm">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">RIS No.</th>
									<th className="px-3 py-2 text-left">Division / Office</th>
									<th className="px-3 py-2 text-left">Purpose</th>
									<th className="px-3 py-2 text-right">Items</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRecords.map(record => (
									<tr key={record.id} className="border-b align-top">
										<td className="px-3 py-2 font-medium">
											<p>{record.risNo}</p>
											<p className="text-xs text-muted-foreground">{formatDateTime(record.createdAt)}</p>
										</td>
										<td className="px-3 py-2 text-xs text-muted-foreground">
											<p>{record.division}</p>
											<p>{record.officeName}</p>
										</td>
										<td className="px-3 py-2">
											<p className="max-w-xs truncate">{record.purpose || "-"}</p>
										</td>
										<td className="px-3 py-2 text-right">{record.items.length}</td>
										<td className="px-3 py-2">
											<span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{record.status}</span>
										</td>
										<td className="px-3 py-2">
											<DataTableRowActions
												row={record}
												onView={openViewModal}
												onEdit={isEnduser ? undefined : openEditModal}
												onDelete={target => deleteRecord(target.id)}
												customActions={isEnduser ? [] : [
													{ label: "Submit", onClick: target => updateStatus(target.id, "Submitted") },
													{ label: "Approve", onClick: target => updateStatus(target.id, "Approved") },
												]}
											/>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
					<ModulePagination page={page} totalPages={totalPages} onPageChange={setPage} pageSize={pageSize} onPageSizeChange={size => { setPageSize(size); setPage(1) }} />
				</div>
			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title={isEnduser ? "Submit Requisition Request" : "Add Requisition and Issue Slip"}
				description={isEnduser ? "Fill in the request details and add items you need." : "Left is form input, right is live document preview."}
				createLabel={isEnduser ? "Submit Request" : "Create RIS"}
				onReset={resetCreateForm}
				error={formError}
				onCreate={() => {
					if (createRequisitionAndIssueSlip()) {
						setIsCreateOpen(false)
					}
				}}
				form={
					<RisCreateForm
						activeTab={activeTab}
						onActiveTabChange={setActiveTab}
						risNo={risNo}
						onRefreshRisNo={refreshRisNo}
						basicForm={basicForm}
						onBasicFieldChange={(field, value) => setBasicForm(prev => ({ ...prev, [field]: value }))}
						items={items}
						itemDraft={itemDraft}
						onItemDraftFieldChange={(field, value) => setItemDraft(prev => ({ ...prev, [field]: value }))}
						onAddItem={addItem}
						onRemoveItem={removeItem}
						inventoryItems={inventoryItems}
						pickingPlanPanel={<PickingPlanPanel items={items} lots={batchLots} rules={pickingRules} inventoryItems={inventoryItems} />}
						role={userRole as "enduser" | "supply" | "superadmin"}
					/>
				}
				preview={
					previewContent
				}
			/>

			<RisViewModal record={viewRecord} open={isViewOpen} onOpenChange={setIsViewOpen} />

			<EditModal
				title="Edit Requisition and Issue Slip"
				description="Update header, signatories, and items for this RIS."
				data={editRecordId}
				open={isEditOpen}
				onOpenChange={setIsEditOpen}
				onSubmit={saveEditedRis}
				submitLabel="Save RIS"
			>
				<RisCreateForm
					activeTab={editActiveTab}
					onActiveTabChange={setEditActiveTab}
					risNo={editRecordId ? records.find(r => r.id === editRecordId)?.risNo ?? risNo : risNo}
					onRefreshRisNo={refreshRisNo}
					basicForm={editBasicForm}
					onBasicFieldChange={(field, value) => setEditBasicForm(prev => ({ ...prev, [field]: value }))}
					items={editItems}
					itemDraft={editItemDraft}
					onItemDraftFieldChange={(field, value) => setEditItemDraft(prev => ({ ...prev, [field]: value }))}
					onAddItem={() => {
						setEditError(null)
						const requestedQty = Number(editItemDraft.requestedQty)
						const issuedQty = Number(editItemDraft.issuedQty)
						if (
							editItemDraft.stockNo.trim().length === 0 ||
							editItemDraft.unit.trim().length === 0 ||
							editItemDraft.description.trim().length === 0
						) {
							setEditError("Complete item fields (Stock No., Unit, Description) before adding.")
							setEditActiveTab("items")
							return
						}
						if (!Number.isFinite(requestedQty) || requestedQty <= 0) {
							setEditError("Requested quantity must be greater than zero.")
							setEditActiveTab("items")
							return
						}
						if (!Number.isFinite(issuedQty) || issuedQty < 0) {
							setEditError("Issued quantity must be zero or greater.")
							setEditActiveTab("items")
							return
						}

						setEditItems(prev => [
							...prev,
							{
								id: `ITEM-${String(prev.length + 1).padStart(3, "0")}`,
								lineNo: prev.length + 1,
								stockNo: editItemDraft.stockNo.trim(),
								unit: editItemDraft.unit.trim(),
								description: editItemDraft.description.trim(),
								requestedQty,
								stockAvailable: editItemDraft.stockAvailable,
								issuedQty,
								remarks: editItemDraft.remarks.trim(),
					pickingCriteria: (editItemDraft.pickingCriteria as PickingPolicy) || undefined,
							},
						])
						setEditItemDraft({ ...EMPTY_ITEM_DRAFT })
					}}
					onRemoveItem={id => setEditItems(prev => prev.filter(item => item.id !== id).map((item, index) => ({ ...item, lineNo: index + 1 })))}
					inventoryItems={inventoryItems}
					pickingPlanPanel={<PickingPlanPanel items={editItems} lots={batchLots} rules={pickingRules} inventoryItems={inventoryItems} />}
					role="supply"
				/>
			{editError && <p className="mt-3 text-sm text-rose-600">{editError}</p>}
				<div className="mt-4 rounded-md border bg-muted/30 p-3">
					<p className="text-xs font-medium text-muted-foreground">Preview</p>
					<RisDocumentPreview
						basicForm={editBasicForm}
						risNo={editRecordId ? records.find(r => r.id === editRecordId)?.risNo ?? risNo : risNo}
						items={editItems}
					/>
				</div>
			</EditModal>
		</PsmsModulePage>
	)
}

