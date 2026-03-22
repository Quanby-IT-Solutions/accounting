"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { CheckmarkCircle02Icon, File01Icon, NoteIcon, TimeQuarterPassIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/core/components/ui/dialog"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { useActOnDocumentApprovalMutation, useSubmitDocumentApprovalMutation } from "@/features/approvals/api/use-document-approvals"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { usePpelcReportsQuery } from "@/features/gam/ppelc-reports/api/use-ppelc-reports"
import { usePropertyCardsQuery } from "@/features/gam/property-card/api/use-property-card"
import { useSplcReportsQuery } from "@/features/gam/splc-reports/use-splc-reports"
import { useStockCardsQuery } from "@/features/gam/stock-cards/api/use-stock-cards"
import { UserStoryModal } from "@/features/gam/components/user-story-modal"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import type { GamRow } from "@/features/gam/components/gam-report-workbench"
import {
	createInitialIssuedWorkflow,
	type IssuedWorkflow,
} from "@/features/gam/workflows/issued-item-workflow"
import {
	deriveAvailableQuantity,
	issueUnitsByPolicy,
	normalizeUnits,
	syncBatchOnHandFromUnits,
	syncItemsFromUnits,
	type InventoryUnitRecord,
	upsertMissingUnitsFromBatches,
} from "@/features/gam/workflows/inventory-unit-tracking"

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

type RelatedDoc = {
	id: string
	docNo: string
	itemCode: string
	description: string
	status: string
	updatedAt: string
}

type SpcDoc = {
	id: string
	spcNo: string
	itemCode: string
	itemName: string
	description: string
	status: string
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

type AppNotification = {
	id: string
	title: string
	message: string
	createdAt: string
	audience: "all" | "superadmin" | "accounting" | "supply" | "inspection" | "enduser"
	readByRoles: string[]
}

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
	unitIds?: string[]
	unitBarcodes?: string[]
	status: "Issued" | "Returned"
	workflow?: IssuedWorkflow | null
	batchAllocations: BatchAllocation[]
}

function extractRole(user: unknown): string | null {
	if (!user || typeof user !== "object" || !("role" in user)) return null
	const role = (user as { role?: unknown }).role
	return typeof role === "string" ? role : null
}

function extractUserId(user: unknown): string | null {
	if (!user || typeof user !== "object" || !("id" in user)) return null
	const id = (user as { id?: unknown }).id
	return typeof id === "string" ? id : null
}

function extractUserEmail(user: unknown): string | null {
	if (!user || typeof user !== "object" || !("email" in user)) return null
	const email = (user as { email?: unknown }).email
	return typeof email === "string" ? email : null
}

function extractUserName(user: unknown): string | null {
	if (!user || typeof user !== "object" || !("name" in user)) return null
	const name = (user as { name?: unknown }).name
	return typeof name === "string" ? name : null
}

function toApprovalRole(
	role: string,
): "superadmin" | "accounting" | "supply" | "inspection" | "enduser" {
	if (
		role === "superadmin" ||
		role === "accounting" ||
		role === "supply" ||
		role === "inspection" ||
		role === "enduser"
	) {
		return role
	}
	return "supply"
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

function hasInventoryUnitDiff(a: InventoryUnitRecord[], b: InventoryUnitRecord[]) {
	if (a.length !== b.length) return true
	for (let index = 0; index < a.length; index += 1) {
		const left = a[index]
		const right = b[index]
		if (!left) continue
		if (!right) return true
		if (
			left.unitId !== right.unitId ||
			left.status !== right.status ||
			left.itemCode !== right.itemCode ||
			left.batchNo !== right.batchNo ||
			left.barcode !== right.barcode ||
			left.issuedAt !== right.issuedAt
		) {
			return true
		}
	}
	return false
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
	const { setValue: setInventoryMovements } = useGamCollectionState<StockMovement[]>({
		moduleKey: "supply-inventory-item",
		collectionKey: "movements-v3",
		initialValue: [],
	})
	const { setValue: setNotifications } = useGamCollectionState<AppNotification[]>({
		moduleKey: "system-notifications",
		collectionKey: "items",
		initialValue: [],
	})
	const { value: inventoryUnits, setValue: setInventoryUnits } = useGamCollectionState<InventoryUnitRecord[]>({
		moduleKey: "supply-inventory-item",
		collectionKey: "units-v1",
		initialValue: [],
	})
	const { setValue: setEnduserIssuedItems } = useGamCollectionState<IssuedItemLog[]>({
		moduleKey: "enduser-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const { setValue: setSupplyIssuedItems } = useGamCollectionState<IssuedItemLog[]>({
		moduleKey: "supply-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const { setValue: setIcsRows } = useGamCollectionState<GamRow[]>({
		moduleKey: "reports-ics",
		collectionKey: "rows",
		initialValue: [],
	})
	const { setValue: setParRows } = useGamCollectionState<GamRow[]>({
		moduleKey: "reports-par",
		collectionKey: "rows",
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
	const notificationSequenceRef = useRef(1)

	const [viewRecord, setViewRecord] = useState<RisRecord | null>(null)
	const [isViewOpen, setIsViewOpen] = useState(false)
	const [approveRecord, setApproveRecord] = useState<RisRecord | null>(null)
	const [approveItems, setApproveItems] = useState<RisItem[]>([])
	const [approveError, setApproveError] = useState<string | null>(null)
	const [spcDocs, setSpcDocs] = useState<SpcDoc[]>([])
	const { data: stockCardDocs = [] } = useStockCardsQuery()
	const { data: propertyCardRows = [] } = usePropertyCardsQuery()
	const { data: ppelcRows = [] } = usePpelcReportsQuery()
	const { data: splcRows = [] } = useSplcReportsQuery()

	const { data: session } = authClient.useSession()
	const userRole = extractRole(session?.user) ?? "supply"
	const currentUserId = extractUserId(session?.user)
	const currentUserEmail = extractUserEmail(session?.user)
	const currentUserName = extractUserName(session?.user)
	const submitApprovalMutation = useSubmitDocumentApprovalMutation()
	const actApprovalMutation = useActOnDocumentApprovalMutation()
	const isEnduser = userRole === "enduser"

	useEffect(() => {
		const normalized = upsertMissingUnitsFromBatches(inventoryUnits, batchLots)
		const stableCurrent = normalizeUnits(inventoryUnits)
		if (hasInventoryUnitDiff(normalized, stableCurrent)) {
			setInventoryUnits(normalized)
		}
	}, [inventoryUnits, batchLots, setInventoryUnits])

	useEffect(() => {
		let cancelled = false
		const loadSpcDocs = async () => {
			try {
				const res = await fetch("/api/v1/spc-reports", { cache: "no-store" })
				if (!res.ok) return
				const data = (await res.json()) as Array<Record<string, unknown>>
				if (!cancelled) {
					const mapped = Array.isArray(data)
						? data.map((row, index) => ({
								id: String(row.id ?? index),
								spcNo: String(row.spcNo ?? row.spc_no ?? ""),
								itemCode: String(row.itemCode ?? row.item_code ?? ""),
								itemName: String(row.itemName ?? row.item_name ?? ""),
								description: String(row.description ?? ""),
								status: String(row.status ?? "Draft"),
								updatedAt: String(row.updatedAt ?? row.updated_at ?? ""),
							}))
						: []
					setSpcDocs(mapped)
				}
			} catch {
				if (!cancelled) {
					setSpcDocs([])
				}
			}
		}
		void loadSpcDocs()
		return () => {
			cancelled = true
		}
	}, [])

	const propertyCardDocs = useMemo<RelatedDoc[]>(() => {
		return propertyCardRows.map(row => ({
			id: row.id,
			docNo: row.id,
			itemCode: row.values.propertyNumber ?? "",
			description: row.values.description ?? "",
			status: row.status ?? "Draft",
			updatedAt: row.updatedAt ?? "",
		}))
	}, [propertyCardRows])

	const ppelcDocs = useMemo<RelatedDoc[]>(() => {
		return ppelcRows.map(row => ({
			id: row.id,
			docNo: row.id,
			itemCode: row.values.objectAccountCode ?? "",
			description: row.values.description ?? "",
			status: row.status ?? "Draft",
			updatedAt: row.updatedAt ?? "",
		}))
	}, [ppelcRows])

	const splcDocs = useMemo<RelatedDoc[]>(() => {
		return splcRows.map(row => ({
			id: row.id,
			docNo: row.splcNo,
			itemCode: row.propertyNo ?? "",
			description: row.description ?? "",
			status: row.status ?? "Draft",
			updatedAt: row.updatedAt ?? "",
		}))
	}, [splcRows])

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
			returned: records.filter(record => record.status === "Returned").length,
		}
	}, [records])

	const [pageSize, setPageSize] = useState(10)
	const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize))
	const safePage = Math.min(page, totalPages)
	const paginatedRecords = useMemo(() => {
		const start = (safePage - 1) * pageSize
		return filteredRecords.slice(start, start + pageSize)
	}, [filteredRecords, safePage, pageSize])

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

	function pushNotification(title: string, message: string, audience: AppNotification["audience"] = "all") {
		const sequence = notificationSequenceRef.current++
		const notification: AppNotification = {
			id: `notif-${sequence}`,
			title,
			message,
			createdAt: new Date().toISOString(),
			audience,
			readByRoles: [],
		}
		setNotifications(prev => [notification, ...prev].slice(0, 150))
	}

	async function createRequisitionAndIssueSlip() {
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

		const newRecord: RisRecord = {
			id: String(records.length + 1),
			risNo,
			entityName: basicForm.entityName.trim(),
			fundCluster: basicForm.fundCluster.trim(),
			division: basicForm.division.trim(),
			responsibilityCenterCode: basicForm.responsibilityCenterCode.trim(),
			officeName: basicForm.officeName.trim(),
			risDate: basicForm.risDate,
			issueDate: basicForm.issueDate,
			purpose: basicForm.purpose.trim(),
			requestedById: currentUserId ?? undefined,
			requestedByEmail: currentUserEmail ?? undefined,
			requestedByRole: userRole,
			requestedByName: basicForm.requestedByName.trim() || currentUserName || "END USER",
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
			status: "Submitted",
			createdAt: new Date().toISOString(),
		}

		try {
			await submitApprovalMutation.mutateAsync({
				documentType: "RIS",
				documentNo: newRecord.risNo,
				documentPk: newRecord.risNo,
				submittedById: currentUserId ?? undefined,
			})
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to submit RIS for approval.")
			return false
		}

		setRecords(prev => [
			{
				...newRecord,
				id: String(prev.length + 1),
			},
			...prev,
		])
		pushNotification(
			"New RIS Submitted",
			`${newRecord.risNo} was submitted by ${newRecord.requestedByName}.`,
			"all",
		)

		return true
	}

	function openApproveModal(record: RisRecord) {
		setApproveRecord(record)
		setApproveItems(record.items.map(item => ({ ...item })))
		setApproveError(null)
	}

	function approveRecordWithIssuance(id: string, approvedItems: RisItem[]) {
		const record = records.find(r => r.id === id)
		if (!record) throw new Error("RIS record not found.")

		const today = new Date().toISOString().slice(0, 10)

		let updatedItems = [...inventoryItems]
		let updatedLots = [...batchLots]
		let updatedUnits = normalizeUnits(inventoryUnits)
		const newMovements: StockMovement[] = []
		const issuedLogs: IssuedItemLog[] = []
		const pendingIcsDocs: Array<{
			values: Record<string, string>
		}> = []
		const pendingParDocs: Array<{
			values: Record<string, string>
		}> = []

		approvedItems.forEach((item, idx) => {
			if (item.issuedQty <= 0 || item.stockNo.trim().length === 0) return

			const { allocations, policy } = computePickingPlan(
				item.stockNo,
				item.issuedQty,
				updatedLots,
				pickingRules,
				updatedItems,
				(item.pickingCriteria as PickingPolicy | undefined) || undefined,
			)
			if (allocations.length === 0) {
				throw new Error(`No batch allocations found for ${item.stockNo}.`)
			}

			const inventoryRow =
				updatedItems.find(inv => inv.itemCode === item.stockNo) ??
				inventoryItems.find(inv => inv.itemCode === item.stockNo)
			const unitCost = Number(inventoryRow?.unitCost ?? 0)
			const totalCost = unitCost * item.issuedQty
			const selectedPolicy =
				(item.pickingCriteria as PickingPolicy | undefined) ?? policy ?? "FIFO"

			const issueResult = issueUnitsByPolicy(updatedUnits, {
				itemCode: item.stockNo,
				quantity: item.issuedQty,
				policy: selectedPolicy,
				issuedTo: record.requestedByName,
				issuedAt: new Date().toISOString(),
			})
			updatedUnits = issueResult.updatedUnits
			const issuedUnitIds = issueResult.selectedUnits.map(unit => unit.unitId)
			const issuedUnitBarcodes = issueResult.selectedUnits.map(unit => unit.barcode)

			if (inventoryRow?.category === "Semi-Expendable") {
				pendingIcsDocs.push({
					values: {
						purchaseRequestRef: record.risNo,
						pickingStrategy: selectedPolicy,
						entityName: record.entityName,
						fundCluster: record.fundCluster,
						quantity: String(item.issuedQty),
						unit: item.unit,
						amount: totalCost.toFixed(2),
						unitCost: unitCost.toFixed(2),
						totalCost: totalCost.toFixed(2),
						description: item.description,
						inventoryItemNo: item.stockNo,
						estimatedUsefulLife: "N/A",
					},
				})
			}

			if (inventoryRow?.category === "PPE") {
				pendingParDocs.push({
					values: {
						purchaseRequestRef: record.risNo,
						pickingStrategy: selectedPolicy,
						entityName: record.entityName,
						fundCluster: record.fundCluster,
						quantity: String(item.issuedQty),
						unit: item.unit,
						description: item.description,
						propertyNumber: item.stockNo,
						dateApproved: today,
						amount: totalCost.toFixed(2),
					},
				})
			}

			const matchedBarcode =
				issuedUnitBarcodes[0] ??
				`BC-${item.stockNo}-${record.risNo}`.replace(/\s+/g, "-").toUpperCase()
			issuedLogs.push({
				id: `${record.id}-${item.id}`,
				risNo: record.risNo,
				risRecordId: record.id,
				stockNo: item.stockNo,
				description: item.description,
				category: inventoryRow?.category ?? "Supplies",
				unit: item.unit,
				issuedQty: item.issuedQty,
				issuedAt: new Date().toISOString(),
				issuedBy: record.issuedByName || "supply.officer",
				requestedById: record.requestedById ?? null,
				requestedByEmail: record.requestedByEmail ?? null,
				requestedByRole: record.requestedByRole ?? "enduser",
				requestedByName: record.requestedByName || "END USER",
				division: record.division,
				officeName: record.officeName,
				fundCluster: record.fundCluster,
				barcode: matchedBarcode,
				unitIds: issuedUnitIds,
				unitBarcodes: issuedUnitBarcodes,
				status: "Issued",
				workflow: createInitialIssuedWorkflow(inventoryRow?.category ?? "Supplies"),
				batchAllocations: issueResult.allocations,
			})

			updatedItems = updatedItems.map(inv => {
				if (inv.itemCode !== item.stockNo) return inv
				const newQty = deriveAvailableQuantity(updatedUnits, item.stockNo)
				const stockStatus = newQty <= 0 ? "Out of Stock" : newQty <= inv.minStock ? "Low Stock" : "In Stock"
				newMovements.push({
					id: `MOV-RIS-${record.id}-${idx}`,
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

			updatedLots = syncBatchOnHandFromUnits(updatedLots, updatedUnits).map(lot => {
				const status = lot.onHand <= 0 ? "Depleted" : lot.status
				return { ...lot, status }
			})
		})

		setInventoryUnits(updatedUnits)
		setInventoryItems(syncItemsFromUnits(updatedItems, updatedUnits))
		setBatchLots(updatedLots)
		setInventoryMovements(prev => [...prev, ...newMovements])
		if (issuedLogs.length > 0) {
			setEnduserIssuedItems(prev => [...issuedLogs, ...prev])
			setSupplyIssuedItems(prev => [...issuedLogs, ...prev])
		}
		setRecords(prev => prev.map(row => (row.id === id ? { ...row, status: "Approved", items: approvedItems } : row)))

		if (pendingIcsDocs.length > 0) {
			const year = new Date().getFullYear()
			const token = new Date().toISOString().replace(/\D/g, "").slice(-6)
			const updatedBy = record.issuedByName || "supply.officer"
			const updatedAt = new Date().toISOString()
			setIcsRows(prev => {
				const newRows = pendingIcsDocs.map((doc, index) => {
					const icsNo = `ICS-${year}-${token}-${String(index + 1).padStart(2, "0")}`
					return {
						id: icsNo,
						values: { ...doc.values, icsNo },
						status: "Approved",
						updatedAt,
						updatedBy,
					} satisfies GamRow
				})
				return [...newRows, ...prev]
			})
			pushNotification(
				"ICS Auto-Created",
				`${pendingIcsDocs.length} ICS document(s) were created from ${record.risNo}.`,
				"all",
			)
		}

		if (pendingParDocs.length > 0) {
			const year = new Date().getFullYear()
			const token = new Date().toISOString().replace(/\D/g, "").slice(-6)
			const updatedBy = record.issuedByName || "supply.officer"
			const updatedAt = new Date().toISOString()
			setParRows(prev => {
				const newRows = pendingParDocs.map((doc, index) => {
					const parNo = `PAR-${year}-${token}-${String(index + 1).padStart(2, "0")}`
					return {
						id: parNo,
						values: { ...doc.values, parNo },
						status: "Approved",
						updatedAt,
						updatedBy,
					} satisfies GamRow
				})
				return [...newRows, ...prev]
			})
			pushNotification(
				"PAR Auto-Created",
				`${pendingParDocs.length} PAR document(s) were created from ${record.risNo}.`,
				"all",
			)
		}

		pushNotification("RIS Approved", `${record.risNo} has been approved and issued.`, "all")
	}

	async function confirmApprove() {
		if (!approveRecord) return

		const hasInvalidQty = approveItems.some(item => item.issuedQty < 0 || item.issuedQty > item.requestedQty)
		if (hasInvalidQty) {
			setApproveError("Issued quantity must be between 0 and requested quantity.")
			return
		}
		const totalIssued = approveItems.reduce((sum, item) => sum + item.issuedQty, 0)
		if (totalIssued <= 0) {
			setApproveError("Set at least one issued quantity greater than zero.")
			return
		}

		const loadingId = toast.loading("Approving RIS...")
		try {
			const approval = await actApprovalMutation.mutateAsync({
				documentType: "RIS",
				documentNo: approveRecord.risNo,
				action: "approve",
				actorRole: toApprovalRole(userRole),
				actorUserId: currentUserId ?? undefined,
			})
			if (approval.status !== "Approved") {
				toast.info(
					`${approveRecord.risNo} moved to next approval step. Issue posting happens after final approval.`,
					{ id: loadingId },
				)
				return
			}
			approveRecordWithIssuance(approveRecord.id, approveItems)
			toast.success("RIS approved successfully.", { id: loadingId })
			setApproveRecord(null)
			setApproveItems([])
			setApproveError(null)
		} catch (error) {
			const message = error instanceof Error ? error.message : "Failed to approve RIS."
			toast.error(message, { id: loadingId })
		}
	}

	async function returnRecord(id: string) {
		const target = records.find(record => record.id === id)
		if (!target) return
		const loadingId = toast.loading("Returning RIS...")
		try {
			await actApprovalMutation.mutateAsync({
				documentType: "RIS",
				documentNo: target.risNo,
				action: "return",
				actorRole: toApprovalRole(userRole),
				actorUserId: currentUserId ?? undefined,
			})
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to return RIS.", { id: loadingId })
			return
		}
		setRecords(prev => prev.map(record => (record.id === id ? { ...record, status: "Returned" } : record)))
		setEnduserIssuedItems(prev =>
			prev.map(item => (item.risRecordId === id ? { ...item, status: "Returned" } : item))
		)
		setSupplyIssuedItems(prev =>
			prev.map(item => (item.risRecordId === id ? { ...item, status: "Returned" } : item))
		)
		pushNotification("RIS Returned", `${target.risNo} was returned by Supply for revision.`, "all")
		toast.success("RIS returned successfully.", { id: loadingId })
	}

	const headerActions = isEnduser ? (
		<ModuleHeaderActions
			createLabel="Submit Request"
			onCreate={openCreateModal}
			storyTitle="Requisition and Issue Slip User Stories"
			story="As an End User, I want to submit requisition requests so that supply officers can process and issue the items I need."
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
				"End user can submit requisition requests.",
			]}
		/>
	) : (
		<div className="flex flex-wrap items-center justify-end gap-2 md:gap-2.5">
			<UserStoryModal
				title="Requisition and Issue Slip User Stories"
				story="As a Supply Officer, I want to review submitted requisitions, set issued quantities, approve, or return requests with a full document trail."
				regulatoryBasis="GAM Volume II prescribed Requisition and Issue Slip (RIS) form — Appendix 63."
				acceptanceChecks={[
					"Supply cannot create RIS records.",
					"Supply approves from a modal where issued quantity is editable.",
					"Supply can return requests and both roles receive notifications.",
				]}
				schemaTables={[
					{
						name: "requisition_and_issue_slips",
						columns: ["id", "risNo", "status", "items", "createdAt"],
					},
				]}
			/>
		</div>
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
				<div className="psms-stats-grid grid gap-3 md:grid-cols-5">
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
					<ModuleMetricCard
						label="Returned"
						value={metrics.returned}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
				</div>

					<div className="rounded-lg border bg-white p-4">
						<div>
							<StepperTabs
								value={statusFilter}
								onValueChange={value => setStatusFilter(value as RisStatus | "All")}
								items={[
									{ value: "All", label: "All", count: metrics.total },
									{ value: "Draft", label: "Draft", count: metrics.draft },
									{ value: "Submitted", label: "Submitted", count: metrics.submitted },
									{ value: "Approved", label: "Approved", count: metrics.approved },
									{ value: "Returned", label: "Returned", count: metrics.returned },
								]}
							/>
						</div>
						<div className="mt-3 grid items-center gap-2 md:grid-cols-5">
							<input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search RIS number, office, division, purpose" className="rounded-md border px-3 py-2 text-sm md:col-span-2" />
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
											<span
												className={`inline-flex rounded-full px-2 py-0.5 text-xs ${
													record.status === "Approved"
														? "bg-emerald-100 text-emerald-700"
														: record.status === "Submitted"
															? "bg-blue-100 text-blue-700"
															: record.status === "Returned"
																? "bg-amber-100 text-amber-700"
																: "bg-slate-100 text-slate-700"
												}`}
											>
												{record.status}
											</span>
										</td>
										<td className="px-3 py-2">
											<DataTableRowActions
												row={record}
												onView={openViewModal}
												customActions={
													isEnduser
														? []
														: record.status === "Submitted"
															? [
																	{ label: "Approve", onClick: target => openApproveModal(target) },
																	{ label: "Return", onClick: target => void returnRecord(target.id) },
																]
															: record.status === "Approved"
																? [{ label: "Return", onClick: target => void returnRecord(target.id) }]
																: []
												}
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
				onCreate={async () => {
					const loadingId = toast.loading("Saving RIS...")
					try {
						const created = await createRequisitionAndIssueSlip()
						if (!created) {
							toast.error("Unable to save RIS. Complete required fields.", { id: loadingId })
							return
						}
						setIsCreateOpen(false)
						toast.success(isEnduser ? "Requisition submitted." : "RIS created.", { id: loadingId })
					} catch (error) {
						const message = error instanceof Error ? error.message : "Failed to save RIS."
						toast.error(message, { id: loadingId })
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
						stockCardDocs={stockCardDocs}
						spcDocs={spcDocs}
						splcDocs={splcDocs}
						propertyCardDocs={propertyCardDocs}
						ppelcDocs={ppelcDocs}
						pickingPlanPanel={<PickingPlanPanel items={items} lots={batchLots} rules={pickingRules} inventoryItems={inventoryItems} />}
						role={userRole as "enduser" | "supply" | "superadmin"}
					/>
				}
				preview={
					previewContent
				}
			/>

			<RisViewModal record={viewRecord} open={isViewOpen} onOpenChange={setIsViewOpen} />

			<Dialog
				open={!!approveRecord}
				onOpenChange={open => {
					if (!open) {
						setApproveRecord(null)
						setApproveItems([])
						setApproveError(null)
					}
				}}
			>
				<DialogContent className="w-[min(1200px,calc(100vw-2rem))] !max-w-none p-0 sm:!max-w-none">
					<DialogHeader className="border-b px-6 pt-6 pb-4">
						<DialogTitle>Approve RIS</DialogTitle>
						<DialogDescription>
							Review the document and set issued quantity before approval.
						</DialogDescription>
					</DialogHeader>
					{approveRecord ? (
						<div className="grid max-h-[75vh] min-h-0 gap-0 lg:grid-cols-2">
							<div className="min-h-0 overflow-y-auto border-r p-6">
								<p className="mb-3 text-sm font-semibold text-slate-800">{approveRecord.risNo}</p>
								<div className="space-y-3">
									{approveItems.map(item => (
										<div key={item.id} className="rounded-md border p-3">
											<p className="text-sm font-medium text-slate-800">{item.description || item.stockNo}</p>
											<p className="text-xs text-muted-foreground">Requested: {item.requestedQty}</p>
											<div className="mt-2 grid gap-2 sm:grid-cols-2">
												<div className="space-y-1">
													<label className="text-xs text-muted-foreground">Issued Qty</label>
													<input
														type="number"
														min={0}
														max={item.requestedQty}
														value={item.issuedQty}
														onChange={event => {
															const raw = Number(event.target.value)
															const nextQty = Number.isFinite(raw) ? raw : 0
															setApproveItems(prev =>
																prev.map(row =>
																	row.id === item.id
																		? {
																				...row,
																				issuedQty: Math.max(0, Math.min(row.requestedQty, nextQty)),
																				stockAvailable:
																					Math.max(0, Math.min(row.requestedQty, nextQty)) > 0,
																			}
																		: row
																)
															)
														}}
														className="w-full rounded-md border px-3 py-2 text-sm"
													/>
												</div>
												<div className="space-y-1">
													<label className="text-xs text-muted-foreground">Remarks</label>
													<input
														value={item.remarks}
														onChange={event =>
															setApproveItems(prev =>
																prev.map(row =>
																	row.id === item.id ? { ...row, remarks: event.target.value } : row
																)
															)
														}
														className="w-full rounded-md border px-3 py-2 text-sm"
													/>
												</div>
											</div>
										</div>
									))}
								</div>
								{approveError && <p className="mt-3 text-sm text-rose-600">{approveError}</p>}
							</div>
							<div className="min-h-0 overflow-y-auto bg-slate-50 p-6">
								<RisDocumentPreview
									basicForm={toBasicForm(approveRecord)}
									risNo={approveRecord.risNo}
									items={approveItems}
								/>
							</div>
						</div>
					) : null}
					<div className="flex justify-end gap-2 border-t px-6 py-4">
						<Button
							type="button"
							variant="outline"
							onClick={() => {
								setApproveRecord(null)
								setApproveItems([])
								setApproveError(null)
							}}
						>
							Close
						</Button>
						<Button type="button" onClick={() => void confirmApprove()}>
							Confirm Approve
						</Button>
					</div>
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
