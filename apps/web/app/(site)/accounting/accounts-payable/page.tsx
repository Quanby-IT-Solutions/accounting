"use client"

import { useState } from "react"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import {
	ModuleMetricCard,
	ModulePagination,
	ModuleTableShell,
} from "@/features/gam/components/module-primitives"

import {
	DEFAULT_DISCREPANCIES,
	DEFAULT_DVS,
	DEFAULT_INVOICE_MATCHES,
	DEFAULT_PURCHASE_ORDERS,
	getStatusChip,
	nextDiscNumber,
	nextDvNumber,
	nextImNumber,
	nextPoNumber,
	type Discrepancy,
	type DisbursementVoucher,
	type InvoiceMatch,
	type PurchaseOrder,
	type RecordType,
} from "./components/ap-types"
import { type DiscDraft, DiscrepancyForm, EMPTY_DISC_DRAFT } from "./components/discrepancy-form"
import { type DVDraft, DVForm, EMPTY_DV_DRAFT } from "./components/dv-form"
import {
	EMPTY_IM_DRAFT,
	type IMDraft,
	InvoiceForm,
} from "./components/invoice-form"
import {
	EMPTY_PO_DRAFT,
	matchesPOFilter,
	PO_FILTER_TABS,
	type PODraft,
	type POFilter,
	POForm,
} from "./components/po-form"
import { RecordModal } from "./components/record-modal"
import { RecordTypePicker } from "./components/record-type-picker"
import {
	DiscrepancyPreview,
	DVPreview,
	InvoicePreview,
	POPreview,
} from "./components/document-preview"

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AccountsPayablePage() {
	// ── Module State ──────────────────────────────────────────────────────────
	const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>(DEFAULT_PURCHASE_ORDERS)
	const [dvRecords, setDvRecords] = useState<DisbursementVoucher[]>(DEFAULT_DVS)
	const [discrepancies, setDiscrepancies] = useState<Discrepancy[]>(DEFAULT_DISCREPANCIES)
	const [invoiceMatches, setInvoiceMatches] = useState<InvoiceMatch[]>(DEFAULT_INVOICE_MATCHES)

	// ── UI State ──────────────────────────────────────────────────────────────
	const [activeTab, setActiveTab] = useState("purchase-orders")
	const [poFilter, setPoFilter] = useState<POFilter>("All")
	const [searchQuery, setSearchQuery] = useState("")
	const [poPage, setPoPage] = useState(1)
	const [dvPage, setDvPage] = useState(1)
	const [discPage, setDiscPage] = useState(1)
	const PAGE_SIZE = 10

	// ── Type Picker ───────────────────────────────────────────────────────────
	const [isTypeSelectorOpen, setIsTypeSelectorOpen] = useState(false)

	// ── PO Modal ──────────────────────────────────────────────────────────────
	const [isPoModalOpen, setIsPoModalOpen] = useState(false)
	const [editingPO, setEditingPO] = useState<PurchaseOrder | null>(null)
	const [poDraft, setPoDraft] = useState<PODraft>(EMPTY_PO_DRAFT)
	const [poError, setPoError] = useState<string | null>(null)

	// ── Invoice Modal ─────────────────────────────────────────────────────────
	const [isImModalOpen, setIsImModalOpen] = useState(false)
	const [editingIM, setEditingIM] = useState<InvoiceMatch | null>(null)
	const [imDraft, setImDraft] = useState<IMDraft>(EMPTY_IM_DRAFT)
	const [imError, setImError] = useState<string | null>(null)

	// ── DV Modal ──────────────────────────────────────────────────────────────
	const [isDvModalOpen, setIsDvModalOpen] = useState(false)
	const [editingDV, setEditingDV] = useState<DisbursementVoucher | null>(null)
	const [dvDraft, setDvDraft] = useState<DVDraft>(EMPTY_DV_DRAFT)
	const [dvError, setDvError] = useState<string | null>(null)

	// ── Discrepancy Modal ─────────────────────────────────────────────────────
	const [isDiscModalOpen, setIsDiscModalOpen] = useState(false)
	const [editingDisc, setEditingDisc] = useState<Discrepancy | null>(null)
	const [discDraft, setDiscDraft] = useState<DiscDraft>(EMPTY_DISC_DRAFT)
	const [discError, setDiscError] = useState<string | null>(null)

	// ── Record type picker ────────────────────────────────────────────────────
	function handleTypeSelect(type: RecordType) {
		if (type === "purchase-order") openCreatePO()
		else if (type === "invoice") openCreateIM()
		else if (type === "disbursement-voucher") openCreateDV()
		else if (type === "discrepancy") openCreateDisc()
	}

	// ── Computed ──────────────────────────────────────────────────────────────
	const filteredPOs = purchaseOrders
		.filter(po => matchesPOFilter(po.status, poFilter))
		.filter(po =>
			searchQuery
				? po.poNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
				  po.vendor.toLowerCase().includes(searchQuery.toLowerCase()) ||
				  po.description.toLowerCase().includes(searchQuery.toLowerCase())
				: true,
		)
	const poPaged = filteredPOs.slice((poPage - 1) * PAGE_SIZE, poPage * PAGE_SIZE)
	const poTotalPages = Math.max(1, Math.ceil(filteredPOs.length / PAGE_SIZE))

	const filteredDVs = dvRecords.filter(dv =>
		searchQuery
			? dv.dvNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
			  dv.payee.toLowerCase().includes(searchQuery.toLowerCase())
			: true,
	)
	const dvPaged = filteredDVs.slice((dvPage - 1) * PAGE_SIZE, dvPage * PAGE_SIZE)
	const dvTotalPages = Math.max(1, Math.ceil(filteredDVs.length / PAGE_SIZE))

	const filteredDiscs = discrepancies.filter(d =>
		searchQuery
			? d.refNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
			  d.poNumber.toLowerCase().includes(searchQuery.toLowerCase())
			: true,
	)
	const discPaged = filteredDiscs.slice((discPage - 1) * PAGE_SIZE, discPage * PAGE_SIZE)
	const discTotalPages = Math.max(1, Math.ceil(filteredDiscs.length / PAGE_SIZE))

	const filteredIMs = invoiceMatches.filter(im =>
		searchQuery
			? im.invoiceNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
			  im.vendor.toLowerCase().includes(searchQuery.toLowerCase())
			: true,
	)

	// ── PO Handlers ───────────────────────────────────────────────────────────
	function openCreatePO() {
		setEditingPO(null)
		setPoDraft(EMPTY_PO_DRAFT)
		setPoError(null)
		setIsPoModalOpen(true)
	}
	function openEditPO(po: PurchaseOrder) {
		setEditingPO(po)
		setPoDraft({
			vendor: po.vendor,
			description: po.description,
			amount: po.amount,
			date: po.date,
			dueDate: po.dueDate,
			status: po.status,
			invoiceRef: po.invoiceRef,
			paymentMode: po.paymentMode,
			notes: po.notes,
		})
		setPoError(null)
		setIsPoModalOpen(true)
	}
	function savePO() {
		if (!poDraft.vendor.trim()) {
			setPoError("Vendor is required.")
			return
		}
		if (!poDraft.amount.trim()) {
			setPoError("Amount is required.")
			return
		}
		setPoError(null)
		if (editingPO) {
			setPurchaseOrders(prev => prev.map(po => (po.id === editingPO.id ? { ...po, ...poDraft } : po)))
		} else {
			setPurchaseOrders(prev => [
				{ id: crypto.randomUUID(), poNumber: nextPoNumber(purchaseOrders), ...poDraft },
				...prev,
			])
		}
		setIsPoModalOpen(false)
	}
	function deletePO(id: string) {
		setPurchaseOrders(prev => prev.filter(po => po.id !== id))
	}

	// ── Invoice Handlers ──────────────────────────────────────────────────────
	function openCreateIM() {
		setEditingIM(null)
		setImDraft(EMPTY_IM_DRAFT)
		setImError(null)
		setIsImModalOpen(true)
	}
	function openEditIM(im: InvoiceMatch) {
		setEditingIM(im)
		setImDraft({
			poNumber: im.poNumber,
			vendor: im.vendor,
			invoiceAmount: im.invoiceAmount,
			receivedAmount: im.receivedAmount,
			matchStatus: im.matchStatus,
			date: im.date,
			notes: im.notes,
		})
		setImError(null)
		setIsImModalOpen(true)
	}
	function saveIM() {
		if (!imDraft.vendor.trim()) {
			setImError("Vendor is required.")
			return
		}
		if (!imDraft.invoiceAmount.trim()) {
			setImError("Invoice amount is required.")
			return
		}
		setImError(null)
		if (editingIM) {
			setInvoiceMatches(prev =>
				prev.map(im => (im.id === editingIM.id ? { ...im, ...imDraft } : im)),
			)
		} else {
			setInvoiceMatches(prev => [
				{ id: crypto.randomUUID(), invoiceNo: nextImNumber(invoiceMatches), ...imDraft },
				...prev,
			])
		}
		setIsImModalOpen(false)
	}
	function deleteIM(id: string) {
		setInvoiceMatches(prev => prev.filter(im => im.id !== id))
	}

	// ── DV Handlers ───────────────────────────────────────────────────────────
	function openCreateDV() {
		setEditingDV(null)
		setDvDraft(EMPTY_DV_DRAFT)
		setDvError(null)
		setIsDvModalOpen(true)
	}
	function openEditDV(dv: DisbursementVoucher) {
		setEditingDV(dv)
		setDvDraft({
			payee: dv.payee,
			purpose: dv.purpose,
			amount: dv.amount,
			date: dv.date,
			paymentMode: dv.paymentMode,
			status: dv.status,
			type: dv.type,
			approvedBy: dv.approvedBy,
			notes: dv.notes,
		})
		setDvError(null)
		setIsDvModalOpen(true)
	}
	function saveDV() {
		if (!dvDraft.payee.trim()) {
			setDvError("Payee is required.")
			return
		}
		if (!dvDraft.amount.trim()) {
			setDvError("Amount is required.")
			return
		}
		setDvError(null)
		if (editingDV) {
			setDvRecords(prev => prev.map(dv => (dv.id === editingDV.id ? { ...dv, ...dvDraft } : dv)))
		} else {
			setDvRecords(prev => [
				{ id: crypto.randomUUID(), dvNumber: nextDvNumber(dvRecords), ...dvDraft },
				...prev,
			])
		}
		setIsDvModalOpen(false)
	}
	function deleteDV(id: string) {
		setDvRecords(prev => prev.filter(dv => dv.id !== id))
	}

	// ── Discrepancy Handlers ──────────────────────────────────────────────────
	function openCreateDisc() {
		setEditingDisc(null)
		setDiscDraft(EMPTY_DISC_DRAFT)
		setDiscError(null)
		setIsDiscModalOpen(true)
	}
	function openEditDisc(disc: Discrepancy) {
		setEditingDisc(disc)
		setDiscDraft({
			poNumber: disc.poNumber,
			invoiceNo: disc.invoiceNo,
			type: disc.type,
			description: disc.description,
			amount: disc.amount,
			status: disc.status,
			reportedDate: disc.reportedDate,
			resolvedDate: disc.resolvedDate,
			notes: disc.notes,
		})
		setDiscError(null)
		setIsDiscModalOpen(true)
	}
	function saveDisc() {
		if (!discDraft.description.trim()) {
			setDiscError("Description is required.")
			return
		}
		setDiscError(null)
		if (editingDisc) {
			setDiscrepancies(prev =>
				prev.map(d => (d.id === editingDisc.id ? { ...d, ...discDraft } : d)),
			)
		} else {
			setDiscrepancies(prev => [
				{ id: crypto.randomUUID(), refNumber: nextDiscNumber(discrepancies), ...discDraft },
				...prev,
			])
		}
		setIsDiscModalOpen(false)
	}
	function deleteDisc(id: string) {
		setDiscrepancies(prev => prev.filter(d => d.id !== id))
	}

	// ── Metrics ───────────────────────────────────────────────────────────────
	const totalOutstanding = purchaseOrders.filter(po =>
		["Pending Review", "For Approval", "Approved"].includes(po.status),
	).length
	const totalPaid = purchaseOrders.filter(po => po.status === "Paid").length
	const openDiscrepancies = discrepancies.filter(
		d => d.status === "Open" || d.status === "Under Review",
	).length
	const pendingDVs = dvRecords.filter(dv =>
		["Draft", "Pending Review", "For Approval"].includes(dv.status),
	).length

	const tabBtnCls =
		"rounded-lg px-4 py-2 text-sm font-medium transition-colors data-[state=active]:bg-primary data-[state=active]:text-white"

	return (
		<PsmsModulePage
			title="Accounts Payable"
			description="Manage purchase orders, invoice matching, disbursement vouchers, payment approvals, and discrepancy resolution."
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Button type="button" onClick={() => setIsTypeSelectorOpen(true)} className="shadow-sm">
						+ New AP Record
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				{/* ── Metrics ── */}
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Total Purchase Orders"
						value={purchaseOrders.length}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Outstanding / Pending"
						value={totalOutstanding}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Paid"
						value={totalPaid}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Open Discrepancies"
						value={openDiscrepancies}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
				</div>

				{/* ── Search + Quick Add ── */}
				<div className="flex flex-wrap items-center justify-between gap-2">
					<Input
						className="max-w-xs"
						placeholder="Search by PO, vendor, invoice..."
						value={searchQuery}
						onChange={e => {
							setSearchQuery(e.target.value)
							setPoPage(1)
							setDvPage(1)
							setDiscPage(1)
						}}
					/>
					<div className="flex flex-wrap items-center gap-1.5">
						<span className="text-xs text-muted-foreground">Quick add:</span>
						<button
							type="button"
							onClick={openCreatePO}
							className="rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
						>
							+ PO
						</button>
						<button
							type="button"
							onClick={openCreateIM}
							className="rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100"
						>
							+ Invoice
						</button>
						<button
							type="button"
							onClick={openCreateDV}
							className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
						>
							+ DV
						</button>
						<button
							type="button"
							onClick={openCreateDisc}
							className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
						>
							+ Discrepancy
						</button>
					</div>
				</div>

				{/* ── Tabs ── */}
				<Tabs value={activeTab} onValueChange={setActiveTab}>
					<TabsList className="mb-2 flex h-auto flex-wrap gap-1 rounded-xl border border-border/70 bg-muted/30 p-1.5">
						<TabsTrigger value="purchase-orders" className={tabBtnCls}>
							Purchase Orders
							{totalOutstanding > 0 && (
								<Badge className="ml-2 h-5 px-1.5 py-0 text-[10px]">{totalOutstanding}</Badge>
							)}
						</TabsTrigger>
						<TabsTrigger value="invoice-matching" className={tabBtnCls}>
							Invoice Matching
						</TabsTrigger>
						<TabsTrigger value="disbursement-vouchers" className={tabBtnCls}>
							Disbursement Vouchers
							{pendingDVs > 0 && (
								<Badge className="ml-2 h-5 px-1.5 py-0 text-[10px]">{pendingDVs}</Badge>
							)}
						</TabsTrigger>
						<TabsTrigger value="discrepancy" className={tabBtnCls}>
							Discrepancy Management
							{openDiscrepancies > 0 && (
								<Badge variant="destructive" className="ml-2 h-5 px-1.5 py-0 text-[10px]">
									{openDiscrepancies}
								</Badge>
							)}
						</TabsTrigger>
					</TabsList>

					{/* ─── Purchase Orders ─── */}
					<TabsContent value="purchase-orders" className="space-y-3">
						<StepperTabs
							items={PO_FILTER_TABS.map(tab => ({
								...tab,
								count: purchaseOrders.filter(po =>
									matchesPOFilter(po.status, tab.value as POFilter),
								).length,
							}))}
							value={poFilter}
							onValueChange={v => {
								setPoFilter(v as POFilter)
								setPoPage(1)
							}}
						/>
						<ModuleTableShell>
							<table className="w-full min-w-175 border-collapse text-sm">
								<thead>
									<tr className="border-b border-border bg-muted/40 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
										<th className="px-3 py-2.5">PO Number</th>
										<th className="px-3 py-2.5">Vendor</th>
										<th className="px-3 py-2.5">Description</th>
										<th className="px-3 py-2.5">Amount</th>
										<th className="px-3 py-2.5">PO Date</th>
										<th className="px-3 py-2.5">Due Date</th>
										<th className="px-3 py-2.5">Payment Mode</th>
										<th className="px-3 py-2.5">Status</th>
										<th className="px-3 py-2.5 text-right">Actions</th>
									</tr>
								</thead>
								<tbody>
									{poPaged.length === 0 ? (
										<tr>
											<td colSpan={9} className="px-3 py-8 text-center text-muted-foreground">
												No purchase orders found.
											</td>
										</tr>
									) : (
										poPaged.map(po => (
											<tr
												key={po.id}
												className="border-b border-border/50 transition-colors hover:bg-muted/20"
											>
												<td className="px-3 py-2.5 font-mono text-xs font-semibold text-primary">
													{po.poNumber}
												</td>
												<td className="px-3 py-2.5 font-medium">{po.vendor}</td>
												<td className="max-w-50 truncate px-3 py-2.5 text-muted-foreground">
													{po.description}
												</td>
												<td className="px-3 py-2.5 font-semibold">{po.amount}</td>
												<td className="px-3 py-2.5 text-muted-foreground">{po.date || "—"}</td>
												<td className="px-3 py-2.5 text-muted-foreground">{po.dueDate || "—"}</td>
												<td className="px-3 py-2.5 text-muted-foreground">{po.paymentMode}</td>
												<td className="px-3 py-2.5">
													<span
														className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${getStatusChip(po.status)}`}
													>
														{po.status}
													</span>
												</td>
												<td className="px-3 py-2.5 text-right">
													<DataTableRowActions
														row={po}
														onEdit={openEditPO}
														onDelete={r => deletePO(r.id)}
													/>
												</td>
											</tr>
										))
									)}
								</tbody>
							</table>
						</ModuleTableShell>
						<ModulePagination page={poPage} totalPages={poTotalPages} onPageChange={setPoPage} />
					</TabsContent>

					{/* ─── Invoice Matching ─── */}
					<TabsContent value="invoice-matching" className="space-y-3">
						<div className="rounded-md border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-700">
							<strong>Invoice Matching</strong> — Register and match supplier invoices to received
							goods. Discrepancies automatically flag POs for review.
						</div>
						<ModuleTableShell>
							<table className="w-full min-w-175 border-collapse text-sm">
								<thead>
									<tr className="border-b border-border bg-muted/40 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
										<th className="px-3 py-2.5">Invoice No.</th>
										<th className="px-3 py-2.5">PO Reference</th>
										<th className="px-3 py-2.5">Vendor</th>
										<th className="px-3 py-2.5">Invoice Amount</th>
										<th className="px-3 py-2.5">Received Amount</th>
										<th className="px-3 py-2.5">Date</th>
										<th className="px-3 py-2.5">Match Status</th>
										<th className="px-3 py-2.5 text-right">Actions</th>
									</tr>
								</thead>
								<tbody>
									{filteredIMs.length === 0 ? (
										<tr>
											<td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">
												No invoice records found.
											</td>
										</tr>
									) : (
										filteredIMs.map(im => (
											<tr
												key={im.id}
												className="border-b border-border/50 transition-colors hover:bg-muted/20"
											>
												<td className="px-3 py-2.5 font-mono text-xs font-semibold text-primary">
													{im.invoiceNo}
												</td>
												<td className="px-3 py-2.5 font-mono text-xs">
													{im.poNumber || (
														<span className="italic text-muted-foreground">None</span>
													)}
												</td>
												<td className="px-3 py-2.5 font-medium">{im.vendor}</td>
												<td className="px-3 py-2.5 font-semibold">{im.invoiceAmount}</td>
												<td className="px-3 py-2.5">{im.receivedAmount}</td>
												<td className="px-3 py-2.5 text-muted-foreground">{im.date}</td>
												<td className="px-3 py-2.5">
													<span
														className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${getStatusChip(im.matchStatus)}`}
													>
														{im.matchStatus}
													</span>
												</td>
												<td className="px-3 py-2.5 text-right">
													<DataTableRowActions
														row={im}
														onEdit={openEditIM}
														onDelete={r => deleteIM(r.id)}
													/>
												</td>
											</tr>
										))
									)}
								</tbody>
							</table>
						</ModuleTableShell>
					</TabsContent>

					{/* ─── Disbursement Vouchers ─── */}
					<TabsContent value="disbursement-vouchers" className="space-y-3">
						<div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
							<strong>Disbursement Vouchers</strong> — Manage electronic and manual DVs. Track
							payment approvals, scheduling, and mode of payment.
						</div>
						<ModuleTableShell>
							<table className="w-full min-w-200 border-collapse text-sm">
								<thead>
									<tr className="border-b border-border bg-muted/40 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
										<th className="px-3 py-2.5">DV Number</th>
										<th className="px-3 py-2.5">Payee</th>
										<th className="px-3 py-2.5">Purpose</th>
										<th className="px-3 py-2.5">Amount</th>
										<th className="px-3 py-2.5">Date</th>
										<th className="px-3 py-2.5">Type</th>
										<th className="px-3 py-2.5">Payment Mode</th>
										<th className="px-3 py-2.5">Approved By</th>
										<th className="px-3 py-2.5">Status</th>
										<th className="px-3 py-2.5 text-right">Actions</th>
									</tr>
								</thead>
								<tbody>
									{dvPaged.length === 0 ? (
										<tr>
											<td colSpan={10} className="px-3 py-8 text-center text-muted-foreground">
												No disbursement vouchers found.
											</td>
										</tr>
									) : (
										dvPaged.map(dv => (
											<tr
												key={dv.id}
												className="border-b border-border/50 transition-colors hover:bg-muted/20"
											>
												<td className="px-3 py-2.5 font-mono text-xs font-semibold text-primary">
													{dv.dvNumber}
												</td>
												<td className="px-3 py-2.5 font-medium">{dv.payee}</td>
												<td className="max-w-50 truncate px-3 py-2.5 text-muted-foreground">
													{dv.purpose}
												</td>
												<td className="px-3 py-2.5 font-semibold">{dv.amount}</td>
												<td className="px-3 py-2.5 text-muted-foreground">{dv.date}</td>
												<td className="px-3 py-2.5">
													<span
														className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${dv.type === "Electronic" ? "bg-sky-100 text-sky-700" : "bg-slate-100 text-slate-600"}`}
													>
														{dv.type}
													</span>
												</td>
												<td className="px-3 py-2.5 text-muted-foreground">{dv.paymentMode}</td>
												<td className="px-3 py-2.5 text-muted-foreground">
													{dv.approvedBy || (
														<span className="italic text-muted-foreground/60">—</span>
													)}
												</td>
												<td className="px-3 py-2.5">
													<span
														className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${getStatusChip(dv.status)}`}
													>
														{dv.status}
													</span>
												</td>
												<td className="px-3 py-2.5 text-right">
													<DataTableRowActions
														row={dv}
														onEdit={openEditDV}
														onDelete={r => deleteDV(r.id)}
													/>
												</td>
											</tr>
										))
									)}
								</tbody>
							</table>
						</ModuleTableShell>
						<ModulePagination page={dvPage} totalPages={dvTotalPages} onPageChange={setDvPage} />
					</TabsContent>

					{/* ─── Discrepancy Management ─── */}
					<TabsContent value="discrepancy" className="space-y-3">
						<div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
							<strong>Discrepancy Management</strong> — Log and resolve variances between purchase
							orders, invoices, and received goods or services.
						</div>
						<ModuleTableShell>
							<table className="w-full min-w-190 border-collapse text-sm">
								<thead>
									<tr className="border-b border-border bg-muted/40 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
										<th className="px-3 py-2.5">Ref. No.</th>
										<th className="px-3 py-2.5">PO No.</th>
										<th className="px-3 py-2.5">Invoice No.</th>
										<th className="px-3 py-2.5">Type</th>
										<th className="px-3 py-2.5">Description</th>
										<th className="px-3 py-2.5">Amount</th>
										<th className="px-3 py-2.5">Reported</th>
										<th className="px-3 py-2.5">Status</th>
										<th className="px-3 py-2.5 text-right">Actions</th>
									</tr>
								</thead>
								<tbody>
									{discPaged.length === 0 ? (
										<tr>
											<td colSpan={9} className="px-3 py-8 text-center text-muted-foreground">
												No discrepancy records found.
											</td>
										</tr>
									) : (
										discPaged.map(disc => (
											<tr
												key={disc.id}
												className="border-b border-border/50 transition-colors hover:bg-muted/20"
											>
												<td className="px-3 py-2.5 font-mono text-xs font-semibold text-rose-600">
													{disc.refNumber}
												</td>
												<td className="px-3 py-2.5 font-mono text-xs">{disc.poNumber || "—"}</td>
												<td className="px-3 py-2.5 font-mono text-xs">{disc.invoiceNo || "—"}</td>
												<td className="px-3 py-2.5 text-xs text-muted-foreground">{disc.type}</td>
												<td className="max-w-55 truncate px-3 py-2.5 text-muted-foreground">
													{disc.description}
												</td>
												<td className="px-3 py-2.5 font-semibold">{disc.amount}</td>
												<td className="px-3 py-2.5 text-muted-foreground">{disc.reportedDate}</td>
												<td className="px-3 py-2.5">
													<span
														className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${getStatusChip(disc.status)}`}
													>
														{disc.status}
													</span>
												</td>
												<td className="px-3 py-2.5 text-right">
													<DataTableRowActions
														row={disc}
														onEdit={openEditDisc}
														onDelete={r => deleteDisc(r.id)}
													/>
												</td>
											</tr>
										))
									)}
								</tbody>
							</table>
						</ModuleTableShell>
						<ModulePagination
							page={discPage}
							totalPages={discTotalPages}
							onPageChange={setDiscPage}
						/>
					</TabsContent>
				</Tabs>
			</div>

			{/* ── Record Type Picker Modal ── */}
			<RecordTypePicker
				open={isTypeSelectorOpen}
				onOpenChange={setIsTypeSelectorOpen}
				onSelect={handleTypeSelect}
			/>

			{/* ── PO Modal ── */}
			<RecordModal
				open={isPoModalOpen}
				onOpenChange={setIsPoModalOpen}
				title={editingPO ? `Edit ${editingPO.poNumber}` : "New Purchase Order"}
				description={
					editingPO
						? "Update the details of this purchase order."
						: "Create a new AP purchase order. The PO number will be auto-generated."
				}
				saveLabel={editingPO ? "Save Changes" : "Create PO"}
				form={<POForm draft={poDraft} setDraft={setPoDraft} />}
				preview={<POPreview draft={poDraft} poNumber={editingPO?.poNumber} />}
				onSave={savePO}
				error={poError}
			/>

			{/* ── Invoice Modal ── */}
			<RecordModal
				open={isImModalOpen}
				onOpenChange={setIsImModalOpen}
				title={editingIM ? `Edit ${editingIM.invoiceNo}` : "New Invoice / Invoice Match"}
				description={
					editingIM
						? "Update the details of this invoice record."
						: "Register a new supplier invoice and match it to a PO or delivery."
				}
				saveLabel={editingIM ? "Save Changes" : "Save Invoice"}
				form={<InvoiceForm draft={imDraft} setDraft={setImDraft} />}
				preview={<InvoicePreview draft={imDraft} invoiceNo={editingIM?.invoiceNo} />}
				onSave={saveIM}
				error={imError}
			/>

			{/* ── DV Modal ── */}
			<RecordModal
				open={isDvModalOpen}
				onOpenChange={setIsDvModalOpen}
				title={editingDV ? `Edit ${editingDV.dvNumber}` : "New Disbursement Voucher"}
				description={
					editingDV
						? "Update the details of this disbursement voucher."
						: "Create a new disbursement voucher (electronic or manual)."
				}
				saveLabel={editingDV ? "Save Changes" : "Create DV"}
				form={<DVForm draft={dvDraft} setDraft={setDvDraft} />}
				preview={<DVPreview draft={dvDraft} dvNumber={editingDV?.dvNumber} />}
				onSave={saveDV}
				error={dvError}
			/>

			{/* ── Discrepancy Modal ── */}
			<RecordModal
				open={isDiscModalOpen}
				onOpenChange={setIsDiscModalOpen}
				title={editingDisc ? `Edit ${editingDisc.refNumber}` : "Log Discrepancy"}
				description={
					editingDisc
						? "Update the details of this discrepancy."
						: "Log a new discrepancy between a PO, invoice, and received goods/services."
				}
				saveLabel={editingDisc ? "Save Changes" : "Log Discrepancy"}
				form={<DiscrepancyForm draft={discDraft} setDraft={setDiscDraft} />}
				preview={<DiscrepancyPreview draft={discDraft} refNumber={editingDisc?.refNumber} />}
				onSave={saveDisc}
				error={discError}
			/>
		</PsmsModulePage>
	)
}
