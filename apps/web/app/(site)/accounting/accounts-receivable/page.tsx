"use client"

import { useState } from "react"
import {
	AlertCircleIcon,
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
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
	ARInvoicePreview,
	CreditMemoPreview,
	OverduePreview,
	PaymentPreview,
} from "./components/ar-document-preview"
import { ARRecordPicker } from "./components/ar-record-picker"
import {
	DEFAULT_AR_INVOICES,
	DEFAULT_CREDIT_MEMOS,
	DEFAULT_OVERDUE_ACCOUNTS,
	DEFAULT_PAYMENTS,
	getARStatusChip,
	nextInvoiceNo,
	nextMemoNo,
	nextOverdueRef,
	nextReceiptNo,
	type ARInvoice,
	type ARRecordType,
	type CreditMemo,
	type OverdueAccount,
	type PaymentCollection,
} from "./components/ar-types"
import {
	AR_INVOICE_FILTER_TABS,
	ARInvoiceForm,
	EMPTY_AR_INVOICE_DRAFT,
	matchesARInvoiceFilter,
	type ARInvoiceDraft,
	type ARInvoiceFilter,
} from "./components/ar-invoice-form"
import { CreditMemoForm, EMPTY_CREDIT_MEMO_DRAFT, type CreditMemoDraft } from "./components/credit-memo-form"
import { EMPTY_OVERDUE_DRAFT, OverdueForm, type OverdueDraft } from "./components/overdue-form"
import { EMPTY_PAYMENT_DRAFT, PaymentForm, type PaymentDraft } from "./components/payment-form"
import { RecordModal } from "./components/record-modal"

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AccountsReceivablePage() {
	// ── Module State ──────────────────────────────────────────────────────────
	const [arInvoices, setArInvoices] = useState<ARInvoice[]>(DEFAULT_AR_INVOICES)
	const [payments, setPayments] = useState<PaymentCollection[]>(DEFAULT_PAYMENTS)
	const [creditMemos, setCreditMemos] = useState<CreditMemo[]>(DEFAULT_CREDIT_MEMOS)
	const [overdueAccounts, setOverdueAccounts] = useState<OverdueAccount[]>(DEFAULT_OVERDUE_ACCOUNTS)

	// ── UI State ──────────────────────────────────────────────────────────────
	const [activeTab, setActiveTab] = useState("ar-invoices")
	const [arInvFilter, setArInvFilter] = useState<ARInvoiceFilter>("All")
	const [searchQuery, setSearchQuery] = useState("")
	const [invPage, setInvPage] = useState(1)
	const [payPage, setPayPage] = useState(1)
	const [cmPage, setCmPage] = useState(1)
	const [odPage, setOdPage] = useState(1)
	const PAGE_SIZE = 10

	// ── Type Picker ───────────────────────────────────────────────────────────
	const [isTypeSelectorOpen, setIsTypeSelectorOpen] = useState(false)

	// ── AR Invoice Modal ──────────────────────────────────────────────────────
	const [isInvModalOpen, setIsInvModalOpen] = useState(false)
	const [editingInv, setEditingInv] = useState<ARInvoice | null>(null)
	const [invDraft, setInvDraft] = useState<ARInvoiceDraft>(EMPTY_AR_INVOICE_DRAFT)
	const [invError, setInvError] = useState<string | null>(null)

	// ── Payment Modal ─────────────────────────────────────────────────────────
	const [isPayModalOpen, setIsPayModalOpen] = useState(false)
	const [editingPay, setEditingPay] = useState<PaymentCollection | null>(null)
	const [payDraft, setPayDraft] = useState<PaymentDraft>(EMPTY_PAYMENT_DRAFT)
	const [payError, setPayError] = useState<string | null>(null)

	// ── Credit Memo Modal ─────────────────────────────────────────────────────
	const [isCmModalOpen, setIsCmModalOpen] = useState(false)
	const [editingCm, setEditingCm] = useState<CreditMemo | null>(null)
	const [cmDraft, setCmDraft] = useState<CreditMemoDraft>(EMPTY_CREDIT_MEMO_DRAFT)
	const [cmError, setCmError] = useState<string | null>(null)

	// ── Overdue Modal ─────────────────────────────────────────────────────────
	const [isOdModalOpen, setIsOdModalOpen] = useState(false)
	const [editingOd, setEditingOd] = useState<OverdueAccount | null>(null)
	const [odDraft, setOdDraft] = useState<OverdueDraft>(EMPTY_OVERDUE_DRAFT)
	const [odError, setOdError] = useState<string | null>(null)

	// ── Record type picker ────────────────────────────────────────────────────
	function handleTypeSelect(type: ARRecordType) {
		if (type === "ar-invoice") openCreateInv()
		else if (type === "payment") openCreatePay()
		else if (type === "credit-memo") openCreateCm()
		else if (type === "overdue") openCreateOd()
	}

	// ── Computed ──────────────────────────────────────────────────────────────
	const filteredInvoices = arInvoices
		.filter(inv => matchesARInvoiceFilter(inv.status, arInvFilter))
		.filter(inv =>
			searchQuery
				? inv.invoiceNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
				  inv.client.toLowerCase().includes(searchQuery.toLowerCase()) ||
				  inv.description.toLowerCase().includes(searchQuery.toLowerCase())
				: true,
		)
	const invPaged = filteredInvoices.slice((invPage - 1) * PAGE_SIZE, invPage * PAGE_SIZE)
	const invTotalPages = Math.max(1, Math.ceil(filteredInvoices.length / PAGE_SIZE))

	const filteredPayments = payments.filter(p =>
		searchQuery
			? p.receiptNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
			  p.client.toLowerCase().includes(searchQuery.toLowerCase())
			: true,
	)
	const payPaged = filteredPayments.slice((payPage - 1) * PAGE_SIZE, payPage * PAGE_SIZE)
	const payTotalPages = Math.max(1, Math.ceil(filteredPayments.length / PAGE_SIZE))

	const filteredCms = creditMemos.filter(cm =>
		searchQuery
			? cm.memoNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
			  cm.client.toLowerCase().includes(searchQuery.toLowerCase())
			: true,
	)
	const cmPaged = filteredCms.slice((cmPage - 1) * PAGE_SIZE, cmPage * PAGE_SIZE)
	const cmTotalPages = Math.max(1, Math.ceil(filteredCms.length / PAGE_SIZE))

	const filteredOd = overdueAccounts.filter(od =>
		searchQuery
			? od.refNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
			  od.client.toLowerCase().includes(searchQuery.toLowerCase())
			: true,
	)
	const odPaged = filteredOd.slice((odPage - 1) * PAGE_SIZE, odPage * PAGE_SIZE)
	const odTotalPages = Math.max(1, Math.ceil(filteredOd.length / PAGE_SIZE))

	// ── AR Invoice Handlers ───────────────────────────────────────────────────
	function openCreateInv() {
		setEditingInv(null)
		setInvDraft(EMPTY_AR_INVOICE_DRAFT)
		setInvError(null)
		setIsInvModalOpen(true)
	}
	function openEditInv(inv: ARInvoice) {
		setEditingInv(inv)
		setInvDraft({
			client: inv.client,
			description: inv.description,
			amount: inv.amount,
			dateIssued: inv.dateIssued,
			dueDate: inv.dueDate,
			paymentMode: inv.paymentMode,
			status: inv.status,
			notes: inv.notes,
		})
		setInvError(null)
		setIsInvModalOpen(true)
	}
	function saveInv() {
		if (!invDraft.client.trim()) {
			setInvError("Client is required.")
			return
		}
		if (!invDraft.amount.trim()) {
			setInvError("Amount is required.")
			return
		}
		setInvError(null)
		if (editingInv) {
			setArInvoices(prev =>
				prev.map(inv => (inv.id === editingInv.id ? { ...inv, ...invDraft } : inv)),
			)
		} else {
			setArInvoices(prev => [
				{ id: crypto.randomUUID(), invoiceNo: nextInvoiceNo(arInvoices), ...invDraft },
				...prev,
			])
		}
		setIsInvModalOpen(false)
	}
	function deleteInv(id: string) {
		setArInvoices(prev => prev.filter(inv => inv.id !== id))
	}

	// ── Payment Handlers ──────────────────────────────────────────────────────
	function openCreatePay() {
		setEditingPay(null)
		setPayDraft(EMPTY_PAYMENT_DRAFT)
		setPayError(null)
		setIsPayModalOpen(true)
	}
	function openEditPay(pay: PaymentCollection) {
		setEditingPay(pay)
		setPayDraft({
			client: pay.client,
			invoiceRef: pay.invoiceRef,
			amountReceived: pay.amountReceived,
			paymentDate: pay.paymentDate,
			paymentMode: pay.paymentMode,
			status: pay.status,
			notes: pay.notes,
		})
		setPayError(null)
		setIsPayModalOpen(true)
	}
	function savePay() {
		if (!payDraft.client.trim()) {
			setPayError("Client is required.")
			return
		}
		if (!payDraft.amountReceived.trim()) {
			setPayError("Amount received is required.")
			return
		}
		setPayError(null)
		if (editingPay) {
			setPayments(prev =>
				prev.map(p => (p.id === editingPay.id ? { ...p, ...payDraft } : p)),
			)
		} else {
			setPayments(prev => [
				{ id: crypto.randomUUID(), receiptNo: nextReceiptNo(payments), ...payDraft },
				...prev,
			])
		}
		setIsPayModalOpen(false)
	}
	function deletePay(id: string) {
		setPayments(prev => prev.filter(p => p.id !== id))
	}

	// ── Credit Memo Handlers ──────────────────────────────────────────────────
	function openCreateCm() {
		setEditingCm(null)
		setCmDraft(EMPTY_CREDIT_MEMO_DRAFT)
		setCmError(null)
		setIsCmModalOpen(true)
	}
	function openEditCm(cm: CreditMemo) {
		setEditingCm(cm)
		setCmDraft({
			client: cm.client,
			invoiceRef: cm.invoiceRef,
			reason: cm.reason,
			amount: cm.amount,
			date: cm.date,
			status: cm.status,
			notes: cm.notes,
		})
		setCmError(null)
		setIsCmModalOpen(true)
	}
	function saveCm() {
		if (!cmDraft.client.trim()) {
			setCmError("Client is required.")
			return
		}
		if (!cmDraft.amount.trim()) {
			setCmError("Amount is required.")
			return
		}
		setCmError(null)
		if (editingCm) {
			setCreditMemos(prev =>
				prev.map(cm => (cm.id === editingCm.id ? { ...cm, ...cmDraft } : cm)),
			)
		} else {
			setCreditMemos(prev => [
				{ id: crypto.randomUUID(), memoNo: nextMemoNo(creditMemos), ...cmDraft },
				...prev,
			])
		}
		setIsCmModalOpen(false)
	}
	function deleteCm(id: string) {
		setCreditMemos(prev => prev.filter(cm => cm.id !== id))
	}

	// ── Overdue Handlers ──────────────────────────────────────────────────────
	function openCreateOd() {
		setEditingOd(null)
		setOdDraft(EMPTY_OVERDUE_DRAFT)
		setOdError(null)
		setIsOdModalOpen(true)
	}
	function openEditOd(od: OverdueAccount) {
		setEditingOd(od)
		setOdDraft({
			client: od.client,
			invoiceRef: od.invoiceRef,
			daysPastDue: od.daysPastDue,
			amount: od.amount,
			lastPaymentDate: od.lastPaymentDate,
			action: od.action,
			status: od.status,
			notes: od.notes,
		})
		setOdError(null)
		setIsOdModalOpen(true)
	}
	function saveOd() {
		if (!odDraft.client.trim()) {
			setOdError("Client is required.")
			return
		}
		if (!odDraft.amount.trim()) {
			setOdError("Amount is required.")
			return
		}
		setOdError(null)
		if (editingOd) {
			setOverdueAccounts(prev =>
				prev.map(od => (od.id === editingOd.id ? { ...od, ...odDraft } : od)),
			)
		} else {
			setOverdueAccounts(prev => [
				{ id: crypto.randomUUID(), refNo: nextOverdueRef(overdueAccounts), ...odDraft },
				...prev,
			])
		}
		setIsOdModalOpen(false)
	}
	function deleteOd(id: string) {
		setOverdueAccounts(prev => prev.filter(od => od.id !== id))
	}

	// ── Metrics ───────────────────────────────────────────────────────────────
	const totalOutstanding = arInvoices.filter(inv =>
		["Sent", "Partially Paid", "Overdue"].includes(inv.status),
	).length
	const totalOverdue = arInvoices.filter(inv => inv.status === "Overdue").length
	const pendingCms = creditMemos.filter(cm => ["Draft", "Approved"].includes(cm.status)).length
	const activeOverdue = overdueAccounts.filter(
		od => od.status !== "Settled" && od.status !== "Written Off",
	).length

	const tabBtnCls =
		"rounded-lg px-4 py-2 text-sm font-medium transition-colors data-[state=active]:bg-primary data-[state=active]:text-white"

	return (
		<PsmsModulePage
			title="Accounts Receivable"
			description="Monitor and manage credit extended to members. Issue invoices, collect payments, process credit memos, and resolve overdue accounts."
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Button type="button" onClick={() => setIsTypeSelectorOpen(true)} className="shadow-sm">
						+ New AR Record
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				{/* ── Metrics ── */}
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Total AR Invoices"
						value={arInvoices.length}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Outstanding / Pending"
						value={totalOutstanding}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Overdue Accounts"
						value={totalOverdue}
						icon={<HugeiconsIcon icon={AlertCircleIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Credit Memos Pending"
						value={pendingCms}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
				</div>

				{/* ── Search + Quick Add ── */}
				<div className="flex flex-wrap items-center justify-between gap-2">
					<Input
						className="max-w-xs"
						placeholder="Search by invoice, client, receipt..."
						value={searchQuery}
						onChange={e => {
							setSearchQuery(e.target.value)
							setInvPage(1)
							setPayPage(1)
							setCmPage(1)
							setOdPage(1)
						}}
					/>
					<div className="flex flex-wrap items-center gap-1.5">
						<span className="text-xs text-muted-foreground">Quick add:</span>
						<button
							type="button"
							onClick={openCreateInv}
							className="rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100"
						>
							+ Invoice
						</button>
						<button
							type="button"
							onClick={openCreatePay}
							className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
						>
							+ Payment
						</button>
						<button
							type="button"
							onClick={openCreateCm}
							className="rounded-lg border border-purple-300 bg-purple-50 px-2.5 py-1 text-xs font-semibold text-purple-700 hover:bg-purple-100"
						>
							+ Credit Memo
						</button>
						<button
							type="button"
							onClick={openCreateOd}
							className="rounded-lg border border-orange-300 bg-orange-50 px-2.5 py-1 text-xs font-semibold text-orange-700 hover:bg-orange-100"
						>
							+ Overdue
						</button>
					</div>
				</div>

				{/* ── Tabs ── */}
				<Tabs value={activeTab} onValueChange={setActiveTab}>
					<TabsList className="mb-2 flex h-auto flex-wrap gap-1 rounded-xl border border-border/70 bg-muted/30 p-1.5">
						<TabsTrigger value="ar-invoices" className={tabBtnCls}>
							AR Invoices
							{totalOutstanding > 0 && (
								<Badge className="ml-2 h-5 px-1.5 py-0 text-[10px]">{totalOutstanding}</Badge>
							)}
						</TabsTrigger>
						<TabsTrigger value="payment-collections" className={tabBtnCls}>
							Payment Collections
						</TabsTrigger>
						<TabsTrigger value="credit-memos" className={tabBtnCls}>
							Credit Memos
							{pendingCms > 0 && (
								<Badge className="ml-2 h-5 px-1.5 py-0 text-[10px]">{pendingCms}</Badge>
							)}
						</TabsTrigger>
						<TabsTrigger value="overdue" className={tabBtnCls}>
							Overdue Accounts
							{activeOverdue > 0 && (
								<Badge variant="destructive" className="ml-2 h-5 px-1.5 py-0 text-[10px]">
									{activeOverdue}
								</Badge>
							)}
						</TabsTrigger>
					</TabsList>

					{/* ─── AR Invoices ─── */}
					<TabsContent value="ar-invoices" className="space-y-3">
						<StepperTabs
							items={AR_INVOICE_FILTER_TABS.map(tab => ({
								...tab,
								count: arInvoices.filter(inv =>
									matchesARInvoiceFilter(inv.status, tab.value as ARInvoiceFilter),
								).length,
							}))}
							value={arInvFilter}
							onValueChange={v => {
								setArInvFilter(v as ARInvoiceFilter)
								setInvPage(1)
							}}
						/>
						<ModuleTableShell>
							<table className="w-full min-w-175 border-collapse text-sm">
								<thead>
									<tr className="border-b border-border bg-muted/40 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
										<th className="px-3 py-2.5">Invoice No.</th>
										<th className="px-3 py-2.5">Client</th>
										<th className="px-3 py-2.5">Description</th>
										<th className="px-3 py-2.5">Amount Due</th>
										<th className="px-3 py-2.5">Date Issued</th>
										<th className="px-3 py-2.5">Due Date</th>
										<th className="px-3 py-2.5">Payment Mode</th>
										<th className="px-3 py-2.5">Status</th>
										<th className="px-3 py-2.5 text-right">Actions</th>
									</tr>
								</thead>
								<tbody>
									{invPaged.length === 0 ? (
										<tr>
											<td
												colSpan={9}
												className="py-8 text-center text-sm text-muted-foreground"
											>
												No AR invoices found.
											</td>
										</tr>
									) : (
										invPaged.map(inv => (
											<tr
												key={inv.id}
												className="border-b border-border/50 transition-colors hover:bg-muted/20"
											>
												<td className="px-3 py-2.5 font-mono text-xs font-semibold text-sky-700">
													{inv.invoiceNo}
												</td>
												<td className="px-3 py-2.5 font-medium">{inv.client}</td>
												<td className="max-w-48 truncate px-3 py-2.5 text-muted-foreground">
													{inv.description}
												</td>
												<td className="px-3 py-2.5 font-mono font-semibold">{inv.amount}</td>
												<td className="px-3 py-2.5 text-muted-foreground">{inv.dateIssued}</td>
												<td className="px-3 py-2.5 text-muted-foreground">{inv.dueDate}</td>
												<td className="px-3 py-2.5 text-muted-foreground">{inv.paymentMode}</td>
												<td className="px-3 py-2.5">
													<span
														className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${getARStatusChip(inv.status)}`}
													>
														{inv.status}
													</span>
												</td>
												<td className="px-3 py-2.5 text-right">
													<DataTableRowActions
														row={inv}
														onEdit={openEditInv}
														onDelete={r => deleteInv(r.id)}
													/>
												</td>
											</tr>
										))
									)}
								</tbody>
							</table>
						</ModuleTableShell>
						<ModulePagination page={invPage} totalPages={invTotalPages} onPageChange={setInvPage} />
					</TabsContent>

					{/* ─── Payment Collections ─── */}
					<TabsContent value="payment-collections" className="space-y-3">
						<div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
							<strong>Payment Collections</strong> — Record and track all payments received from
							clients and members. Each entry generates an official receipt.
						</div>
						<ModuleTableShell>
							<table className="w-full min-w-175 border-collapse text-sm">
								<thead>
									<tr className="border-b border-border bg-muted/40 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
										<th className="px-3 py-2.5">Receipt No. (OR)</th>
										<th className="px-3 py-2.5">Client</th>
										<th className="px-3 py-2.5">Invoice Ref.</th>
										<th className="px-3 py-2.5">Amount Received</th>
										<th className="px-3 py-2.5">Payment Date</th>
										<th className="px-3 py-2.5">Payment Mode</th>
										<th className="px-3 py-2.5">Status</th>
										<th className="px-3 py-2.5 text-right">Actions</th>
									</tr>
								</thead>
								<tbody>
									{payPaged.length === 0 ? (
										<tr>
											<td
												colSpan={8}
												className="py-8 text-center text-sm text-muted-foreground"
											>
												No payment collections found.
											</td>
										</tr>
									) : (
										payPaged.map(pay => (
											<tr
												key={pay.id}
												className="border-b border-border/50 transition-colors hover:bg-muted/20"
											>
												<td className="px-3 py-2.5 font-mono text-xs font-semibold text-emerald-700">
													{pay.receiptNo}
												</td>
												<td className="px-3 py-2.5 font-medium">{pay.client}</td>
												<td className="px-3 py-2.5 font-mono text-xs text-muted-foreground">
													{pay.invoiceRef}
												</td>
												<td className="px-3 py-2.5 font-mono font-semibold">
													{pay.amountReceived}
												</td>
												<td className="px-3 py-2.5 text-muted-foreground">{pay.paymentDate}</td>
												<td className="px-3 py-2.5 text-muted-foreground">{pay.paymentMode}</td>
												<td className="px-3 py-2.5">
													<span
														className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${getARStatusChip(pay.status)}`}
													>
														{pay.status}
													</span>
												</td>
												<td className="px-3 py-2.5 text-right">
													<DataTableRowActions
														row={pay}
														onEdit={openEditPay}
														onDelete={r => deletePay(r.id)}
													/>
												</td>
											</tr>
										))
									)}
								</tbody>
							</table>
						</ModuleTableShell>
						<ModulePagination page={payPage} totalPages={payTotalPages} onPageChange={setPayPage} />
					</TabsContent>

					{/* ─── Credit Memos ─── */}
					<TabsContent value="credit-memos" className="space-y-3">
						<div className="rounded-md border border-purple-200 bg-purple-50 px-4 py-3 text-sm text-purple-700">
							<strong>Credit Memos</strong> — Issue and manage credit adjustments for overpayments,
							cancellations, and rate corrections.
						</div>
						<ModuleTableShell>
							<table className="w-full min-w-175 border-collapse text-sm">
								<thead>
									<tr className="border-b border-border bg-muted/40 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
										<th className="px-3 py-2.5">Memo No.</th>
										<th className="px-3 py-2.5">Client</th>
										<th className="px-3 py-2.5">Invoice Ref.</th>
										<th className="px-3 py-2.5">Reason</th>
										<th className="px-3 py-2.5">Amount</th>
										<th className="px-3 py-2.5">Date</th>
										<th className="px-3 py-2.5">Status</th>
										<th className="px-3 py-2.5 text-right">Actions</th>
									</tr>
								</thead>
								<tbody>
									{cmPaged.length === 0 ? (
										<tr>
											<td
												colSpan={8}
												className="py-8 text-center text-sm text-muted-foreground"
											>
												No credit memos found.
											</td>
										</tr>
									) : (
										cmPaged.map(cm => (
											<tr
												key={cm.id}
												className="border-b border-border/50 transition-colors hover:bg-muted/20"
											>
												<td className="px-3 py-2.5 font-mono text-xs font-semibold text-purple-700">
													{cm.memoNo}
												</td>
												<td className="px-3 py-2.5 font-medium">{cm.client}</td>
												<td className="px-3 py-2.5 font-mono text-xs text-muted-foreground">
													{cm.invoiceRef}
												</td>
												<td className="px-3 py-2.5 text-muted-foreground">{cm.reason}</td>
												<td className="px-3 py-2.5 font-mono font-semibold">{cm.amount}</td>
												<td className="px-3 py-2.5 text-muted-foreground">{cm.date}</td>
												<td className="px-3 py-2.5">
													<span
														className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${getARStatusChip(cm.status)}`}
													>
														{cm.status}
													</span>
												</td>
												<td className="px-3 py-2.5 text-right">
													<DataTableRowActions
														row={cm}
														onEdit={openEditCm}
														onDelete={r => deleteCm(r.id)}
													/>
												</td>
											</tr>
										))
									)}
								</tbody>
							</table>
						</ModuleTableShell>
						<ModulePagination page={cmPage} totalPages={cmTotalPages} onPageChange={setCmPage} />
					</TabsContent>

					{/* ─── Overdue Accounts ─── */}
					<TabsContent value="overdue" className="space-y-3">
						<div className="rounded-md border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-700">
							<strong>Overdue Accounts</strong> — Track and follow up on overdue receivables.
							Issue demand notices and escalate delinquent accounts to the legal unit.
						</div>
						<ModuleTableShell>
							<table className="w-full min-w-190 border-collapse text-sm">
								<thead>
									<tr className="border-b border-border bg-muted/40 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
										<th className="px-3 py-2.5">Ref No.</th>
										<th className="px-3 py-2.5">Client</th>
										<th className="px-3 py-2.5">Invoice Ref.</th>
										<th className="px-3 py-2.5">Days Past Due</th>
										<th className="px-3 py-2.5">Outstanding</th>
										<th className="px-3 py-2.5">Follow-up Action</th>
										<th className="px-3 py-2.5">Status</th>
										<th className="px-3 py-2.5 text-right">Actions</th>
									</tr>
								</thead>
								<tbody>
									{odPaged.length === 0 ? (
										<tr>
											<td
												colSpan={8}
												className="py-8 text-center text-sm text-muted-foreground"
											>
												No overdue accounts found.
											</td>
										</tr>
									) : (
										odPaged.map(od => (
											<tr
												key={od.id}
												className="border-b border-border/50 transition-colors hover:bg-muted/20"
											>
												<td className="px-3 py-2.5 font-mono text-xs font-semibold text-orange-700">
													{od.refNo}
												</td>
												<td className="px-3 py-2.5 font-medium">{od.client}</td>
												<td className="px-3 py-2.5 font-mono text-xs text-muted-foreground">
													{od.invoiceRef}
												</td>
												<td className="px-3 py-2.5">
													<span className="font-semibold text-red-600">
														{od.daysPastDue} days
													</span>
												</td>
												<td className="px-3 py-2.5 font-mono font-semibold text-red-700">
													{od.amount}
												</td>
												<td className="px-3 py-2.5 text-muted-foreground">{od.action}</td>
												<td className="px-3 py-2.5">
													<span
														className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${getARStatusChip(od.status)}`}
													>
														{od.status}
													</span>
												</td>
												<td className="px-3 py-2.5 text-right">
													<DataTableRowActions
														row={od}
														onEdit={openEditOd}
														onDelete={r => deleteOd(r.id)}
													/>
												</td>
											</tr>
										))
									)}
								</tbody>
							</table>
						</ModuleTableShell>
						<ModulePagination page={odPage} totalPages={odTotalPages} onPageChange={setOdPage} />
					</TabsContent>
				</Tabs>
			</div>

			{/* ── Record Type Picker Modal ── */}
			<ARRecordPicker
				open={isTypeSelectorOpen}
				onOpenChange={setIsTypeSelectorOpen}
				onSelect={handleTypeSelect}
			/>

			{/* ── AR Invoice Modal ── */}
			<RecordModal
				open={isInvModalOpen}
				onOpenChange={setIsInvModalOpen}
				title={editingInv ? `Edit ${editingInv.invoiceNo}` : "New Billing Invoice"}
				description={
					editingInv
						? "Update the details of this AR invoice."
						: "Issue a new accounts receivable billing invoice to a client or member."
				}
				saveLabel={editingInv ? "Save Changes" : "Create Invoice"}
				form={<ARInvoiceForm draft={invDraft} setDraft={setInvDraft} />}
				preview={<ARInvoicePreview draft={invDraft} invoiceNo={editingInv?.invoiceNo} />}
				onSave={saveInv}
				error={invError}
			/>

			{/* ── Payment Modal ── */}
			<RecordModal
				open={isPayModalOpen}
				onOpenChange={setIsPayModalOpen}
				title={editingPay ? `Edit ${editingPay.receiptNo}` : "Record Payment Collection"}
				description={
					editingPay
						? "Update the details of this payment."
						: "Record a payment received from a client and issue an official receipt."
				}
				saveLabel={editingPay ? "Save Changes" : "Record Payment"}
				form={<PaymentForm draft={payDraft} setDraft={setPayDraft} />}
				preview={<PaymentPreview draft={payDraft} receiptNo={editingPay?.receiptNo} />}
				onSave={savePay}
				error={payError}
			/>

			{/* ── Credit Memo Modal ── */}
			<RecordModal
				open={isCmModalOpen}
				onOpenChange={setIsCmModalOpen}
				title={editingCm ? `Edit ${editingCm.memoNo}` : "New Credit Memo"}
				description={
					editingCm
						? "Update the details of this credit memo."
						: "Issue a credit memo for overpayment, cancellation, or adjustment."
				}
				saveLabel={editingCm ? "Save Changes" : "Issue Credit Memo"}
				form={<CreditMemoForm draft={cmDraft} setDraft={setCmDraft} />}
				preview={<CreditMemoPreview draft={cmDraft} memoNo={editingCm?.memoNo} />}
				onSave={saveCm}
				error={cmError}
			/>

			{/* ── Overdue Modal ── */}
			<RecordModal
				open={isOdModalOpen}
				onOpenChange={setIsOdModalOpen}
				title={editingOd ? `Edit ${editingOd.refNo}` : "Log Overdue Account"}
				description={
					editingOd
						? "Update the overdue account details."
						: "Log an overdue receivable and issue a demand or follow-up notice."
				}
				saveLabel={editingOd ? "Save Changes" : "Log Account"}
				form={<OverdueForm draft={odDraft} setDraft={setOdDraft} />}
				preview={<OverduePreview draft={odDraft} refNo={editingOd?.refNo} />}
				onSave={saveOd}
				error={odError}
			/>
		</PsmsModulePage>
	)
}
