"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"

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
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { Textarea } from "@/core/components/ui/textarea"
import { getApiUrl } from "@/core/lib/utils"
import { authClient } from "@/services/better-auth/auth-client"
import {
	useApPurchaseOrdersQuery,
	useApSupplierInvoicesQuery,
	useApVouchersQuery,
	useCancelApSupplierInvoiceMutation,
	useCreateApPurchaseOrderMutation,
	useCreateApSupplierInvoiceMutation,
	useCreateApVoucherMutation,
	usePostApSupplierInvoiceMutation,
	useReverseApVoucherMutation,
	type ApSupplierInvoice,
} from "@/features/accounts-payable/api/use-accounts-payable-ap"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { useSuppliersQuery } from "@/features/gam/suppliers/api/use-suppliers"
import {
	SourceDocumentOcrDialog,
	type SourceDocumentOcrResult,
} from "@/features/source-document-ocr/components/source-document-ocr-dialog"

import { RecordPagination, useRecordPagination } from "../components/record-pagination"

const tabs = ["purchase-orders", "invoices", "vouchers"] as const
type Tab = (typeof tabs)[number]
const TAB_LABEL: Record<Tab, string> = {
	"purchase-orders": "Purchase Orders",
	"invoices": "Purchase Invoices",
	"vouchers": "Vouchers",
}

function parseNumeric(value: string | number | undefined) {
	const parsed = Number(String(value ?? "").replace(/[^\d.-]/g, ""))
	return Number.isFinite(parsed) ? parsed : 0
}
function formatCurrency(value: string | number | undefined) {
	const amount = typeof value === "number" ? value : parseNumeric(value)
	return `PHP ${amount.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
function chip(status: string) {
	const s = status.toLowerCase()
	if (["approved", "posted", "paid", "closed"].includes(s)) return "bg-emerald-100 text-emerald-700"
	if (["pending", "draft", "unposted"].includes(s)) return "bg-amber-100 text-amber-700"
	if (["disputed", "cancelled", "reversed"].includes(s)) return "bg-rose-100 text-rose-700"
	if (s !== "none") return "bg-sky-100 text-sky-700"
	return "bg-slate-100 text-slate-700"
}

type PoForm = {
	supplierId: string
	description: string
	quantity: string
	unitCost: string
	taxAmount: string
	notes: string
}
type InvForm = {
	supplierId: string
	invoiceNo: string
	invoiceDate: string
	description: string
	quantity: string
	unitCost: string
	notes: string
}
type VoucherForm = { supplierInvoiceId: string; amount: string; paymentReference: string }

const EMPTY_PO: PoForm = {
	supplierId: "1",
	description: "Office supplies",
	quantity: "10",
	unitCost: "1000",
	taxAmount: "1200",
	notes: "",
}
const EMPTY_INV: InvForm = {
	supplierId: "",
	invoiceNo: "PINV-2026-0005",
	invoiceDate: new Date().toISOString().slice(0, 10),
	description: "Office supplies",
	quantity: "10",
	unitCost: "1000",
	notes: "",
}
const EMPTY_VOUCHER: VoucherForm = { supplierInvoiceId: "1", amount: "1000", paymentReference: "" }

export default function AccountsPayablePage() {
	const { isPending } = authClient.useSession()
	const router = useRouter()
	const searchParams = useSearchParams()
	const [activeTab, setActiveTab] = useState<Tab>("invoices")
	const [search, setSearch] = useState("")
	const [isFormOpen, setIsFormOpen] = useState(false)
	const [isOcrOpen, setIsOcrOpen] = useState(false)
	const [formError, setFormError] = useState<string | null>(null)
	const [poForm, setPoForm] = useState<PoForm>(EMPTY_PO)
	const [invForm, setInvForm] = useState<InvForm>(EMPTY_INV)
	const [supplierInvoiceFile, setSupplierInvoiceFile] = useState<File | null>(null)
	const [isUploadingInvoice, setIsUploadingInvoice] = useState(false)
	const [viewInvoice, setViewInvoice] = useState<ApSupplierInvoice | null>(null)
	const [attachmentPreviewUrl, setAttachmentPreviewUrl] = useState<string | null>(null)
	const [voucherForm, setVoucherForm] = useState<VoucherForm>(EMPTY_VOUCHER)

	const posQuery = useApPurchaseOrdersQuery({ search: search.trim() || undefined })
	const invoicesQuery = useApSupplierInvoicesQuery({ search: search.trim() || undefined })
	const vouchersQuery = useApVouchersQuery({ search: search.trim() || undefined })
	const suppliersQuery = useSuppliersQuery()

	const createPo = useCreateApPurchaseOrderMutation()
	const createInvoice = useCreateApSupplierInvoiceMutation()
	const createVoucher = useCreateApVoucherMutation()
	const postInvoice = usePostApSupplierInvoiceMutation()
	const cancelInvoice = useCancelApSupplierInvoiceMutation()
	const reverseVoucher = useReverseApVoucherMutation()

	useEffect(() => {
		let cancelled = false
		setAttachmentPreviewUrl(null)
		if (!viewInvoice?.attachmentKey) return
		void fetch(
			`${getApiUrl()}/upload/presigned-download-url?key=${encodeURIComponent(viewInvoice.attachmentKey)}`,
			{ credentials: "include" }
		)
			.then(async response => {
				if (!response.ok) throw new Error("Unable to load the supplier invoice document.")
				return (await response.json()) as { url?: string }
			})
			.then(payload => {
				if (!cancelled) setAttachmentPreviewUrl(payload.url ?? null)
			})
			.catch(() => {
				if (!cancelled) setAttachmentPreviewUrl(null)
			})
		return () => {
			cancelled = true
		}
	}, [viewInvoice])

	useEffect(() => {
		const requestedTab = searchParams.get("tab")
		setActiveTab("invoices")
		if (searchParams.get("ocr") === "1") {
			setIsOcrOpen(true)
		} else if (searchParams.get("create") === "1") {
			setIsFormOpen(true)
		}
		if (searchParams.get("ocr") === "1" || searchParams.get("create") === "1") {
			router.replace("/accounting/accounts-payable?tab=invoices", { scroll: false })
		}
	}, [router, searchParams])

	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby POS + Accounting", href: "/accounting" },
		{ label: "Finance", href: "/accounting?category=finance" },
		{ label: "Accounts Payable" },
	]

	const pos = posQuery.data ?? []
	const invoices = invoicesQuery.data ?? []
	const vouchers = vouchersQuery.data ?? []
	const suppliers = suppliersQuery.data ?? []
	const selectedSupplier = suppliers.find(supplier => String(supplier.id) === invForm.supplierId)
	const poPagination = useRecordPagination(pos, `${activeTab}|${search}|purchase-orders`)
	const invoicePagination = useRecordPagination(invoices, `${activeTab}|${search}|invoices`)
	const voucherPagination = useRecordPagination(vouchers, `${activeTab}|${search}|vouchers`)

	const metrics = useMemo(() => {
		const payable = invoices.reduce((sum, inv) => sum + parseNumeric(inv.balanceDue), 0)
		return {
			pos: pos.length,
			invoices: invoices.length,
			disputed: invoices.filter(
				inv => inv.approvalStatus === "disputed" || inv.discrepancyStatus !== "none"
			).length,
			payable,
		}
	}, [pos, invoices])

	function openForm() {
		setFormError(null)
		setIsFormOpen(true)
	}

	function selectSupplierInvoiceFile(file: File | undefined) {
		setFormError(null)
		if (!file) {
			setSupplierInvoiceFile(null)
			return
		}
		const supported = file.type === "application/pdf" || file.type.startsWith("image/")
		if (!supported) {
			setFormError("Upload a PDF or image of the supplier invoice.")
			return
		}
		if (file.size > 10 * 1024 * 1024) {
			setFormError("The supplier invoice document must not exceed 10 MB.")
			return
		}
		setSupplierInvoiceFile(file)
	}

	async function handleCreatePo() {
		setFormError(null)
		try {
			await createPo.mutateAsync({
				supplierId: Number(poForm.supplierId),
				notes: poForm.notes.trim() || undefined,
				lines: [
					{
						description: poForm.description.trim(),
						quantity: parseNumeric(poForm.quantity),
						unitCost: parseNumeric(poForm.unitCost),
						taxAmount: parseNumeric(poForm.taxAmount),
					},
				],
			})
			setIsFormOpen(false)
			setPoForm(EMPTY_PO)
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to create purchase order.")
		}
	}

	async function handleCreateInvoice(options: { approveDiscrepancy: boolean }) {
		setFormError(null)
		if (!invForm.invoiceNo.trim()) {
			setFormError("Supplier invoice number is required.")
			return
		}
		if (!supplierInvoiceFile) {
			setFormError("Upload the supplier-issued invoice before creating the record.")
			return
		}
		try {
			setIsUploadingInvoice(true)
			if (!invForm.supplierId.trim()) {
				setFormError("Select a supplier before creating the purchase invoice.")
				return
			}
			const uploadBody = new FormData()
			uploadBody.append("file", supplierInvoiceFile)
			const uploadResponse = await fetch("/upload/single?folder=supplier-invoices", {
				method: "POST",
				body: uploadBody,
			})
			if (!uploadResponse.ok) {
				const payload = (await uploadResponse.json().catch(() => null)) as {
					message?: string
					error?: { message?: string }
				} | null
				throw new Error(
					payload?.error?.message || payload?.message || "Supplier invoice upload failed."
				)
			}
			const attachment = (await uploadResponse.json()) as {
				key: string
				url: string
				size: number
			}
			await createInvoice.mutateAsync({
				supplierId: Number(invForm.supplierId),
				invoiceNo: invForm.invoiceNo.trim(),
				invoiceDate: invForm.invoiceDate || undefined,
				approveDiscrepancy: options.approveDiscrepancy,
				hasReceipt: true,
				attachmentKey: attachment.key,
				attachmentUrl: attachment.url,
				attachmentFileName: supplierInvoiceFile.name,
				attachmentMimeType: supplierInvoiceFile.type || "application/octet-stream",
				attachmentSize: attachment.size,
				lines: [
					{
						description: invForm.description.trim(),
						quantity: parseNumeric(invForm.quantity),
						unitCost: parseNumeric(invForm.unitCost),
						taxAmount: 0,
					},
				],
				notes: invForm.notes.trim() || undefined,
			})
			setIsFormOpen(false)
			setInvForm(EMPTY_INV)
			setSupplierInvoiceFile(null)
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to create purchase invoice.")
		} finally {
			setIsUploadingInvoice(false)
		}
	}

	function applyOcrResult(result: SourceDocumentOcrResult) {
		const value = (key: string) => result.fields[key]?.value?.trim() ?? ""
		const total = (value("subtotal") || value("total_amount")).replace(/[^\d.-]/g, "")
		setInvForm(prev => ({
			...prev,
			invoiceNo: value("invoice_number") || prev.invoiceNo,
			description: value("description") || prev.description,
			quantity: "1",
			unitCost: total || prev.unitCost,
			notes: [
				value("vendor_name") ? `OCR vendor: ${value("vendor_name")}` : "",
				value("vendor_tin") ? `TIN: ${value("vendor_tin")}` : "",
				value("vendor_address") ? `Address: ${value("vendor_address")}` : "",
				value("document_date") ? `Invoice date: ${value("document_date")}` : "",
			]
				.filter(Boolean)
				.join(" | "),
		}))
		setActiveTab("invoices")
		setFormError(null)
		setIsFormOpen(true)
	}

	async function handleCreateVoucher() {
		setFormError(null)
		try {
			await createVoucher.mutateAsync({
				supplierInvoiceId: Number(voucherForm.supplierInvoiceId),
				amount: voucherForm.amount.trim() ? parseNumeric(voucherForm.amount) : undefined,
				paymentReference: voucherForm.paymentReference.trim() || undefined,
				payImmediately: true,
			})
			setIsFormOpen(false)
			setVoucherForm(EMPTY_VOUCHER)
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to create voucher.")
		}
	}

	async function handleInvoiceAction(action: "post" | "reverse", id: number) {
		setFormError(null)
		try {
			if (action === "post") await postInvoice.mutateAsync({ id })
			else
				await cancelInvoice.mutateAsync({ id, reason: "Controlled reversal from Accounts Payable" })
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Purchase invoice action failed.")
		}
	}

	async function handleReverseVoucher(id: number) {
		setFormError(null)
		try {
			await reverseVoucher.mutateAsync({ id, reason: "Controlled voucher reversal" })
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Voucher reversal failed.")
		}
	}

	if (isPending) {
		return (
			<PsmsModulePage
				title="Accounts Payable"
				description="Purchase orders, supplier invoices, vouchers, and AP posting."
				breadcrumbs={breadcrumbs}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Purchase Invoices"
			description="Create, review, approve, and post supplier purchase invoices."
			breadcrumbs={breadcrumbs}
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="default">Live API</Badge>
					<Badge variant="outline">Purchase Invoices</Badge>
				</div>
			}
		>
			<div className="space-y-4">
				<div className="grid gap-3 md:grid-cols-3">
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Purchase Invoices</div>
						<div className="mt-1 text-lg font-semibold">{metrics.invoices}</div>
					</div>
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Disputed / Discrepant</div>
						<div className="mt-1 text-lg font-semibold">{metrics.disputed}</div>
					</div>
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Open Payable</div>
						<div className="mt-1 text-lg font-semibold">{formatCurrency(metrics.payable)}</div>
					</div>
				</div>

				<div className="bg-background rounded-lg border p-4">
					<div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
						<div>
							<div className="text-sm font-semibold">Purchase Invoice Register</div>
							<div className="text-muted-foreground mt-1 text-xs">
								Only posted purchase invoices flow into the Purchases Book and General Journal.
							</div>
						</div>
						<div className="w-full space-y-2 md:max-w-xl">
							<label className="text-muted-foreground text-xs font-medium" htmlFor="ap-search">
								Search accounts payable records
							</label>
							<div className="flex gap-2">
								<Input
									id="ap-search"
									value={search}
									onChange={e => setSearch(e.target.value)}
									placeholder="Search accounts payable records"
								/>
								<Button type="button" onClick={openForm}>
									Add Purchase Invoice
								</Button>
							</div>
						</div>
					</div>

					<div className="mt-4 overflow-x-auto">
						{activeTab === "purchase-orders" ? (
							<div className="space-y-5">
								<table className="w-full min-w-5xl text-sm">
									<thead>
										<tr className="bg-muted/60 border-b text-left">
											<th className="px-3 py-2 font-semibold">PO No.</th>
											<th className="px-3 py-2 font-semibold">Supplier</th>
											<th className="px-3 py-2 font-semibold">Lines</th>
											<th className="px-3 py-2 font-semibold">Gross / Tax</th>
											<th className="px-3 py-2 font-semibold">Total</th>
											<th className="px-3 py-2 font-semibold">Status</th>
										</tr>
									</thead>
									<tbody>
										{poPagination.pageItems.map(po => (
											<tr key={po.id} className="border-b last:border-0">
												<td className="px-3 py-3 align-top">
													<div className="font-medium">{po.poNo}</div>
													<div className="text-muted-foreground text-xs">#{po.id}</div>
												</td>
												<td className="px-3 py-3 align-top">
													<div>{po.supplierName ?? "-"}</div>
													<div className="text-muted-foreground text-xs">
														{po.supplierTin ?? ""}
													</div>
												</td>
												<td className="px-3 py-3 align-top">{po.lineCount}</td>
												<td className="px-3 py-3 align-top">
													{formatCurrency(po.grossAmount)} / {formatCurrency(po.taxAmount)}
												</td>
												<td className="px-3 py-3 align-top">{formatCurrency(po.totalAmount)}</td>
												<td className="px-3 py-3 align-top">
													<span
														className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${chip(po.status)}`}
													>
														{po.status}
													</span>
												</td>
											</tr>
										))}
										{pos.length === 0 ? (
											<tr>
												<td className="text-muted-foreground px-3 py-8 text-center" colSpan={6}>
													No purchase orders yet.
												</td>
											</tr>
										) : null}
									</tbody>
								</table>
								<RecordPagination {...poPagination} itemLabel="purchase orders" />
							</div>
						) : null}

						{activeTab === "invoices" ? (
							<div className="space-y-5">
								<table className="w-full min-w-6xl text-sm">
									<thead>
										<tr className="bg-muted/60 border-b text-left">
											<th className="px-3 py-2 font-semibold">Invoice No.</th>
											<th className="px-3 py-2 font-semibold">Supplier</th>
											<th className="px-3 py-2 font-semibold">Matched PO</th>
											<th className="px-3 py-2 font-semibold">Total / Balance</th>
											<th className="px-3 py-2 font-semibold">Discrepancy</th>
											<th className="px-3 py-2 font-semibold">Approval</th>
											<th className="px-3 py-2 font-semibold">Posting</th>
											<th className="px-3 py-2 font-semibold">Actions</th>
										</tr>
									</thead>
									<tbody>
										{invoicePagination.pageItems.map(inv => (
											<tr key={inv.id} className="border-b last:border-0">
												<td className="px-3 py-3 align-top">
													<div className="font-medium">{inv.invoiceNo}</div>
													<div className="text-muted-foreground text-xs">#{inv.id}</div>
												</td>
												<td className="px-3 py-3 align-top">{inv.supplierName ?? "-"}</td>
												<td className="px-3 py-3 align-top">{inv.purchaseOrderNo ?? "-"}</td>
												<td className="px-3 py-3 align-top">
													{formatCurrency(inv.totalAmount)} / {formatCurrency(inv.balanceDue)}
												</td>
												<td className="px-3 py-3 align-top">
													<span
														className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${chip(inv.discrepancyStatus)}`}
													>
														{inv.discrepancyStatus}
													</span>
												</td>
												<td className="px-3 py-3 align-top">
													<span
														className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${chip(inv.approvalStatus)}`}
													>
														{inv.approvalStatus}
													</span>
												</td>
												<td className="px-3 py-3 align-top">
													<span
														className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${chip(inv.postingStatus)}`}
													>
														{inv.postingStatus}
													</span>
												</td>
												<td className="px-3 py-3 align-top">
													<div className="flex flex-wrap gap-1">
														<Button
															type="button"
															size="sm"
															variant="outline"
															onClick={() => setViewInvoice(inv)}
														>
															View
														</Button>
														{inv.approvalStatus === "approved" &&
														inv.postingStatus === "unposted" ? (
															<Button
																type="button"
																size="sm"
																onClick={() => handleInvoiceAction("post", inv.id)}
															>
																Post
															</Button>
														) : null}
														{inv.postingStatus === "posted" && Number(inv.amountPaid) === 0 ? (
															<Button
																type="button"
																size="sm"
																variant="destructive"
																onClick={() => handleInvoiceAction("reverse", inv.id)}
															>
																Reverse
															</Button>
														) : null}
													</div>
												</td>
											</tr>
										))}
										{invoices.length === 0 ? (
											<tr>
												<td className="text-muted-foreground px-3 py-8 text-center" colSpan={8}>
													No purchase invoices yet.
												</td>
											</tr>
										) : null}
									</tbody>
								</table>
								<RecordPagination {...invoicePagination} itemLabel="purchase invoices" />
							</div>
						) : null}

						{activeTab === "vouchers" ? (
							<div className="space-y-5">
								<table className="w-full min-w-5xl text-sm">
									<thead>
										<tr className="bg-muted/60 border-b text-left">
											<th className="px-3 py-2 font-semibold">Voucher No.</th>
											<th className="px-3 py-2 font-semibold">Invoice</th>
											<th className="px-3 py-2 font-semibold">Supplier</th>
											<th className="px-3 py-2 font-semibold">Amount</th>
											<th className="px-3 py-2 font-semibold">Payment Journal</th>
											<th className="px-3 py-2 font-semibold">Status</th>
											<th className="px-3 py-2 font-semibold">Actions</th>
										</tr>
									</thead>
									<tbody>
										{voucherPagination.pageItems.map(v => (
											<tr key={v.id} className="border-b last:border-0">
												<td className="px-3 py-3 align-top">{v.voucherNo}</td>
												<td className="px-3 py-3 align-top">{v.supplierInvoiceNo}</td>
												<td className="px-3 py-3 align-top">{v.supplierName ?? "-"}</td>
												<td className="px-3 py-3 align-top">{formatCurrency(v.amount)}</td>
												<td className="px-3 py-3 align-top">{v.paymentJournalRef ?? "-"}</td>
												<td className="px-3 py-3 align-top">
													<span
														className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${chip(v.status)}`}
													>
														{v.status}
													</span>
												</td>
												<td className="px-3 py-3 align-top">
													{v.status === "paid" ? (
														<Button
															type="button"
															size="sm"
															variant="destructive"
															onClick={() => handleReverseVoucher(v.id)}
														>
															Reverse
														</Button>
													) : null}
												</td>
											</tr>
										))}
										{vouchers.length === 0 ? (
											<tr>
												<td className="text-muted-foreground px-3 py-8 text-center" colSpan={7}>
													No vouchers yet.
												</td>
											</tr>
										) : null}
									</tbody>
								</table>
								<RecordPagination {...voucherPagination} itemLabel="vouchers" />
							</div>
						) : null}
					</div>
				</div>

				{isFormOpen && activeTab === "purchase-orders" ? (
					<div className="bg-background rounded-lg border p-4">
						<h3 className="text-sm font-semibold">Create Purchase Order</h3>
						<div className="mt-3 grid gap-3 md:grid-cols-3">
							<Input
								value={poForm.supplierId}
								onChange={e => setPoForm(p => ({ ...p, supplierId: e.target.value }))}
								placeholder="Supplier ID"
							/>
							<Input
								value={poForm.description}
								onChange={e => setPoForm(p => ({ ...p, description: e.target.value }))}
								placeholder="Line Description"
							/>
							<Input
								value={poForm.quantity}
								onChange={e => setPoForm(p => ({ ...p, quantity: e.target.value }))}
								placeholder="Quantity"
							/>
							<Input
								value={poForm.unitCost}
								onChange={e => setPoForm(p => ({ ...p, unitCost: e.target.value }))}
								placeholder="Unit Cost"
							/>
							<Input
								value={poForm.taxAmount}
								onChange={e => setPoForm(p => ({ ...p, taxAmount: e.target.value }))}
								placeholder="Tax Amount"
							/>
							<Input
								value={poForm.notes}
								onChange={e => setPoForm(p => ({ ...p, notes: e.target.value }))}
								placeholder="Notes"
							/>
						</div>
						{formError ? <p className="mt-2 text-sm text-rose-600">{formError}</p> : null}
						<div className="mt-3">
							<Button type="button" onClick={handleCreatePo} disabled={createPo.isPending}>
								Create Purchase Order
							</Button>
						</div>
					</div>
				) : null}

				{isFormOpen && activeTab === "vouchers" ? (
					<div className="bg-background rounded-lg border p-4">
						<h3 className="text-sm font-semibold">Create Disbursement Voucher</h3>
						<p className="text-muted-foreground mt-1 text-xs">
							Creates a voucher from an approved, posted invoice and posts the payment to AP control
							and cash/bank.
						</p>
						<div className="mt-3 grid gap-3 md:grid-cols-3">
							<Input
								value={voucherForm.supplierInvoiceId}
								onChange={e => setVoucherForm(p => ({ ...p, supplierInvoiceId: e.target.value }))}
								placeholder="Supplier Invoice ID"
							/>
							<Input
								value={voucherForm.amount}
								onChange={e => setVoucherForm(p => ({ ...p, amount: e.target.value }))}
								placeholder="Amount (optional)"
							/>
							<Input
								value={voucherForm.paymentReference}
								onChange={e => setVoucherForm(p => ({ ...p, paymentReference: e.target.value }))}
								placeholder="Payment Reference"
							/>
						</div>
						{formError ? <p className="mt-2 text-sm text-rose-600">{formError}</p> : null}
						<div className="mt-3">
							<Button
								type="button"
								onClick={handleCreateVoucher}
								disabled={createVoucher.isPending}
							>
								Create &amp; Pay Voucher
							</Button>
						</div>
					</div>
				) : null}
			</div>

			<Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
				<DialogContent className="max-h-[92vh] overflow-hidden p-0 sm:max-w-3xl">
					<DialogHeader className="border-b px-6 py-4">
						<DialogTitle>Create Purchase Invoice</DialogTitle>
						<DialogDescription>
											Enter the supplier invoice details. The invoice is approved automatically and remains
											unposted until it is posted.
						</DialogDescription>
					</DialogHeader>
					<div className="max-h-[calc(92vh-10rem)] overflow-y-auto px-6 py-5">
						<div className="space-y-5">
							<section className="grid gap-4 rounded-xl border p-4 md:grid-cols-2">
								<div className="space-y-2">
									<Label htmlFor="purchase-supplier-id">Supplier</Label>
									<Select
										value={invForm.supplierId}
										onValueChange={value =>
											setInvForm(current => ({ ...current, supplierId: value ?? "" }))
										}
									>
										<SelectTrigger id="purchase-supplier-id" className="h-10 w-full">
											<SelectValue placeholder="Select supplier">
												{selectedSupplier?.name ?? "Select supplier"}
											</SelectValue>
										</SelectTrigger>
										<SelectContent>
											{suppliers
												.filter(supplier => supplier.status === "Active")
												.map(supplier => (
													<SelectItem key={supplier.id} value={String(supplier.id)}>
														{supplier.name}
														{supplier.tin ? ` · TIN ${supplier.tin}` : ""}
													</SelectItem>
												))}
										</SelectContent>
									</Select>
									{!suppliersQuery.isLoading && suppliers.length === 0 ? (
										<div className="text-muted-foreground text-xs">
											No suppliers found. Add one under Setup → Suppliers.
										</div>
									) : null}
								</div>
								<div className="space-y-2">
									<Label htmlFor="purchase-invoice-no">Purchase Invoice No.</Label>
									<Input
										id="purchase-invoice-no"
										value={invForm.invoiceNo}
										onChange={event =>
											setInvForm(current => ({ ...current, invoiceNo: event.target.value }))
										}
									/>
								</div>
								<div className="space-y-2">
									<Label htmlFor="purchase-invoice-date">Invoice Date</Label>
									<Input
										id="purchase-invoice-date"
										type="date"
										value={invForm.invoiceDate}
										onChange={event =>
											setInvForm(current => ({ ...current, invoiceDate: event.target.value }))
										}
									/>
								</div>
							</section>

							<section className="grid gap-4 rounded-xl border p-4 md:grid-cols-2">
								<div className="space-y-2 md:col-span-2">
									<Label htmlFor="purchase-description">Description</Label>
									<Input
										id="purchase-description"
										value={invForm.description}
										onChange={event =>
											setInvForm(current => ({ ...current, description: event.target.value }))
										}
									/>
								</div>
								{(
									[
										["purchase-quantity", "Quantity", "quantity"],
										["purchase-unit-cost", "Unit Cost", "unitCost"],
									] as const
								).map(([id, label, key]) => (
									<div key={id} className="space-y-2">
										<Label htmlFor={id}>{label}</Label>
										<Input
											id={id}
											type="number"
											min="0"
											step={key === "quantity" ? "0.0001" : "0.01"}
											value={invForm[key as "quantity" | "unitCost"]}
											onChange={event =>
												setInvForm(current => ({ ...current, [key]: event.target.value }))
											}
										/>
									</div>
								))}
								<div className="space-y-2 md:col-span-2">
									<Label htmlFor="purchase-notes">Notes</Label>
									<Textarea
										id="purchase-notes"
										value={invForm.notes}
										onChange={event =>
											setInvForm(current => ({ ...current, notes: event.target.value }))
										}
									/>
								</div>
								<div className="space-y-2 md:col-span-2">
									<Label htmlFor="purchase-invoice-file">Supplier Invoice Document</Label>
									<label
										htmlFor="purchase-invoice-file"
										className="border-border bg-muted/30 hover:bg-muted/50 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-8 text-center transition-colors"
									>
										<span className="text-sm font-semibold">
											{supplierInvoiceFile ? supplierInvoiceFile.name : "Upload supplier invoice"}
										</span>
										<span className="text-muted-foreground mt-1 text-xs">
											PDF, JPG, PNG, WEBP, or other image up to 10 MB
										</span>
									</label>
									<Input
										id="purchase-invoice-file"
										type="file"
										accept="application/pdf,image/*"
										className="sr-only"
										onChange={event => selectSupplierInvoiceFile(event.target.files?.[0])}
									/>
								</div>
							</section>
						</div>
					</div>
					{formError ? <p className="text-destructive px-6 pb-2 text-sm">{formError}</p> : null}
					<DialogFooter className="border-t px-6 py-4">
						<Button type="button" variant="outline" onClick={() => setIsFormOpen(false)}>
							Cancel
						</Button>
						<Button
							type="button"
							onClick={() => handleCreateInvoice({ approveDiscrepancy: false })}
							disabled={createInvoice.isPending || isUploadingInvoice}
						>
							{isUploadingInvoice
								? "Uploading invoice..."
								: createInvoice.isPending
									? "Creating..."
									: "Create Purchase Invoice"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<Dialog open={viewInvoice !== null} onOpenChange={open => !open && setViewInvoice(null)}>
				<DialogContent className="max-h-[92vh] overflow-hidden p-0 sm:max-w-6xl">
					<DialogHeader className="border-b px-6 py-4">
						<DialogTitle>Purchase Invoice {viewInvoice?.invoiceNo}</DialogTitle>
						<DialogDescription>
							Recorded supplier data and the original uploaded invoice document.
						</DialogDescription>
					</DialogHeader>
					{viewInvoice ? (
						<div className="grid max-h-[calc(92vh-7rem)] gap-6 overflow-y-auto bg-slate-50/60 px-6 py-6 lg:grid-cols-[minmax(320px,2fr)_minmax(0,3fr)]">
							<div className="space-y-5">
								<div className="rounded-2xl border bg-white p-5 text-sm shadow-sm">
									<div className="mb-4 flex items-center justify-between border-b pb-3">
										<div>
											<div className="text-xs font-semibold tracking-[0.16em] text-slate-400 uppercase">
												Invoice summary
											</div>
											<div className="mt-1 text-sm font-semibold text-slate-900">
												{viewInvoice.supplierName || `Supplier #${viewInvoice.supplierId ?? "-"}`}
											</div>
										</div>
										<span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
											Approved
										</span>
									</div>
									<div className="grid grid-cols-2 gap-x-5 gap-y-4">
									{[
										[
											"Supplier",
											viewInvoice.supplierName || `Supplier #${viewInvoice.supplierId ?? "-"}`,
										],
										["Supplier TIN", viewInvoice.supplierTin || "-"],
										["Invoice Date", new Date(viewInvoice.invoiceDate).toLocaleDateString("en-PH")],
										[
											"Due Date",
											viewInvoice.dueDate
												? new Date(viewInvoice.dueDate).toLocaleDateString("en-PH")
												: "-",
										],
										["Matched PO", viewInvoice.purchaseOrderNo || "Direct purchase"],
										["Total", formatCurrency(viewInvoice.totalAmount)],
									].map(([label, value]) => (
										<div key={label}>
											<div className="text-muted-foreground text-xs">{label}</div>
											<div className="mt-1 font-semibold">{value}</div>
										</div>
									))}
									</div>
								</div>
								<div className="overflow-hidden rounded-2xl border bg-white shadow-sm">
									<div className="border-b bg-slate-50 px-5 py-4 text-sm font-semibold text-slate-900">
										Invoice Lines
									</div>
									{viewInvoice.lines.map(line => (
										<div
											key={line.id}
											className="grid grid-cols-[1fr_auto] gap-3 border-b px-4 py-3 text-sm last:border-0"
										>
											<div>
												<div className="font-medium">{line.description}</div>
												<div className="text-muted-foreground text-xs">
													{line.quantity} × {formatCurrency(line.unitCost)}
												</div>
											</div>
											<div className="font-semibold tabular-nums">
												{formatCurrency(line.lineTotal)}
											</div>
										</div>
									))}
								</div>
								{viewInvoice.notes ? (
									<div className="rounded-2xl border bg-white p-4 text-sm shadow-sm">
										{viewInvoice.notes}
									</div>
								) : null}
							</div>
							<div className="flex min-h-[620px] flex-col overflow-hidden rounded-2xl border bg-white shadow-sm">
								<div className="flex items-center justify-between border-b bg-white px-5 py-4">
									<div className="min-w-0">
										<div className="text-xs font-semibold tracking-[0.16em] text-slate-400 uppercase">
											Attached document
										</div>
										<div className="mt-1 truncate text-sm font-semibold text-slate-900" title={viewInvoice.attachmentFileName ?? undefined}>
											{viewInvoice.attachmentFileName || "Supplier invoice document"}
										</div>
									</div>
									<span className="ml-3 shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
										{viewInvoice.attachmentMimeType === "application/pdf" ? "PDF" : "Image"}
									</span>
								</div>
								<div className="min-h-0 flex-1 bg-slate-100/70 p-4">
								{attachmentPreviewUrl ? (
									(viewInvoice.attachmentMimeType === "application/pdf" ||
										viewInvoice.attachmentFileName?.toLowerCase().endsWith(".pdf")) ? (
										<iframe
											title={`Supplier invoice ${viewInvoice.invoiceNo}`}
											src={attachmentPreviewUrl}
											className="h-[calc(70vh-4rem)] min-h-[560px] w-full rounded-xl border bg-white"
										/>
									) : (
										<img
										src={attachmentPreviewUrl}
											alt={`Supplier invoice ${viewInvoice.invoiceNo}`}
											className="h-[calc(70vh-4rem)] min-h-[560px] w-full rounded-xl border bg-white object-contain p-3"
										/>
									)
								) : viewInvoice.attachmentKey ? (
										<div className="text-muted-foreground flex h-full min-h-[620px] items-center justify-center p-8 text-center text-sm">
											Loading supplier invoice document…
										</div>
								) : (
									<div className="text-muted-foreground flex h-full min-h-[620px] items-center justify-center p-8 text-center text-sm">
										No supplier invoice document was uploaded for this record.
									</div>
									)}
								</div>
							</div>
						</div>
					) : null}
				</DialogContent>
			</Dialog>

			<SourceDocumentOcrDialog
				type="purchase-invoices"
				open={isOcrOpen}
				onOpenChange={setIsOcrOpen}
				onApply={applyOcrResult}
			/>
		</PsmsModulePage>
	)
}
