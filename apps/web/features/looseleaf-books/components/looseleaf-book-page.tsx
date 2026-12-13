"use client"

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react"
import type { Route } from "next"
import { useRouter, useSearchParams } from "next/navigation"
import { Delete02Icon, Edit02Icon, PlusSignIcon, ViewIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { LOOSELEAF_BOOK_DEFINITIONS, type LooseleafBookKind } from "@repo/contracts"

import { OverrideDeleteButton } from "@/core/components/accounting/override-delete-button"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Alert, AlertDescription, AlertTitle } from "@/core/components/ui/alert"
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
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { Textarea } from "@/core/components/ui/textarea"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { FinanceSummaryStrip } from "@/features/accounting-fmis/components/finance-summary-strip"
import { SourceDocumentToolbar } from "@/features/accounting-fmis/components/source-document-toolbar"
import {
	downloadAccountingCsv,
	downloadAccountingPdf,
} from "@/features/accounting-fmis/lib/accounting-report-download"
import { EJournalExportButton } from "@/features/e-journal/components/e-journal-export-button"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModulePagination } from "@/features/gam/components/module-primitives"
import { InvoicePdfPreview } from "@/features/sales-invoice-official-receipt/components/invoice-pdf-preview"

import {
	useCreateLooseleafSourceDocumentMutation,
	useDeleteLooseleafSourceDocumentMutation,
	useLooseleafBooksQuery,
	useUpdateLooseleafSourceDocumentMutation,
	type LooseleafSourceDocument,
} from "../api/use-looseleaf-books"
import { PaymentProofAttachmentViewer } from "./payment-proof-attachment-viewer"
import { PostedAccountCell } from "./posted-account-cell"
import { SupplierInvoiceAttachmentViewer } from "./supplier-invoice-attachment-viewer"

type SourceForm = {
	documentType: "sale" | "purchase"
	documentDate: string
	partyTin: string
	partyName: string
	partyAddress: string
	invoiceNo: string
	referenceNo: string
	description: string
	taxTreatment: "vatable" | "tax_exempt" | "zero_rated"
	grossAmount: string
	vatRate: string
}

const TAX_TREATMENTS = [
	{ value: "vatable", label: "Vatable" },
	{ value: "tax_exempt", label: "Tax Exempt" },
	{ value: "zero_rated", label: "Zero Rated" },
] as const

const DISBURSEMENT_VIEWS = [
	{ instrument: null, label: "All Disbursements", href: "/accounting/cash-disbursements-journal" },
	{
		instrument: "cash",
		label: "Cash only",
		href: "/accounting/cash-disbursements-journal?instrument=cash",
	},
	{
		instrument: "check",
		label: "Check Disbursements Journal",
		href: "/accounting/cash-disbursements-journal?instrument=check",
	},
] as const

const BOOK_COLUMN_WIDTHS: Record<string, number> = {
	debitAccounts: 280,
	creditAccounts: 280,
	documentDate: 128,
	documentType: 104,
	partyTin: 160,
	partyName: 220,
	partyAddress: 260,
	invoiceNo: 180,
	purchaseOrderNo: 180,
	purchaseOrderReferenceNo: 220,
	referenceNo: 220,
	paymentMethod: 136,
	paymentReference: 188,
	description: 280,
	taxTreatment: 152,
}
const ACTIONS_COLUMN_WIDTH = 144
const CURRENCY_FORMATTER = new Intl.NumberFormat("en-PH", {
	style: "currency",
	currency: "PHP",
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
})

function sourceCreationRoute(journalKind?: string, documentType?: string): Route {
	if (journalKind === "cash_receipts") return "/accounting/receipts?create=1"
	if (journalKind === "cash_disbursements") return "/accounting/payments?create=1"
	return documentType === "purchase"
		? "/accounting/accounts-payable?create=1"
		: "/accounting/sales-invoice?create=1"
}

function isGeneratedBookRecord(record: LooseleafSourceDocument) {
	return Boolean(
		record.sourceModule ||
		record.sourceRecordId ||
		record.canonicalJournalEntryId ||
		record.reversalOfId
	)
}

function today() {
	return new Date().toISOString().slice(0, 10)
}

function emptyForm(documentType: "sale" | "purchase" = "sale"): SourceForm {
	return {
		documentType,
		documentDate: today(),
		partyTin: "",
		partyName: "",
		partyAddress: "",
		invoiceNo: "",
		referenceNo: "",
		description: "",
		taxTreatment: "vatable",
		grossAmount: "",
		vatRate: "0.12",
	}
}

function formFromRecord(record: LooseleafSourceDocument): SourceForm {
	return {
		documentType: record.documentType,
		documentDate: record.documentDate,
		partyTin: record.partyTin ?? "",
		partyName: record.partyName,
		partyAddress: record.partyAddress ?? "",
		invoiceNo: record.invoiceNo ?? "",
		referenceNo: record.referenceNo,
		description: record.description,
		taxTreatment: record.taxTreatment,
		grossAmount: record.grossAmount,
		vatRate: record.vatRate,
	}
}

function currency(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	return CURRENCY_FORMATTER.format(Number.isFinite(parsed) ? parsed : 0)
}

function dateLabel(value: string) {
	const parsed = new Date(`${value}T12:00:00+08:00`)
	return new Intl.DateTimeFormat("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		timeZone: "Asia/Manila",
	}).format(parsed)
}

function taxLabel(value: string) {
	return TAX_TREATMENTS.find(option => option.value === value)?.label ?? value
}

function paymentMethodLabel(value: string | null | undefined) {
	if (!value) return "Unclassified"
	if (value === "ada") return "ADA"
	return value.replaceAll("_", " ").replace(/\b\w/g, letter => letter.toUpperCase())
}

function dailyReceiptRows(records: LooseleafSourceDocument[]) {
	const grouped = new Map<
		string,
		{ date: string; method: string; count: number; amountCents: number }
	>()
	for (const record of records) {
		const method = paymentMethodLabel(record.paymentMethod)
		const key = `${record.documentDate}|${method}`
		const current = grouped.get(key) ?? {
			date: record.documentDate,
			method,
			count: 0,
			amountCents: 0,
		}
		current.count++
		current.amountCents += Math.round(Number(record.grossAmount) * 100)
		grouped.set(key, current)
	}
	return [...grouped.values()].sort(
		(a, b) => b.date.localeCompare(a.date) || a.method.localeCompare(b.method)
	)
}

function accountReportCell(
	record: LooseleafSourceDocument,
	amountKey: "debitAmount" | "creditAmount"
) {
	return record.postedAccounts
		.filter(account => Number(account[amountKey]) !== 0)
		.map(account =>
			`${account.accountCode} ${account.accountName ?? ""} ${account[amountKey]}`.trim()
		)
		.join("\n")
}

function getErrorMessage(error: unknown) {
	return getApiErrorMessage(error, "Unable to save the source document.")
}

function displayValue(
	record: LooseleafSourceDocument,
	key: string,
	format: "date" | "currency" | "text" = "text"
) {
	const value = record[key as keyof LooseleafSourceDocument]
	if (format === "currency") {
		if (value === null || value === undefined || value === "") return "—"
		return currency(String(value))
	}
	if (format === "date") return dateLabel(String(value))
	if (key === "adjustedFromSource") return value === true ? "Adjusted from source" : ""
	if (key === "documentType") return value === "sale" ? "Sale" : "Purchase"
	if (key === "taxTreatment") return taxLabel(String(value))
	if (key === "paymentMethod") return paymentMethodLabel(typeof value === "string" ? value : null)
	return value ? String(value) : "—"
}

function isInvoiceId(value: unknown): value is number {
	return typeof value === "number" && Number.isSafeInteger(value) && value > 0
}

export function LooseleafBookPage({ kind }: { kind: LooseleafBookKind }) {
	const definition = LOOSELEAF_BOOK_DEFINITIONS[kind]
	const isCashReceipts = kind === "cash-receipts-journal"
	const isPurchasesBook = kind === "purchases-book-journal"
	const isCashDisbursements = kind === "cash-disbursements-journal"
	const invoiceBookKind = kind === "sales-book-journal" || isCashReceipts ? kind : undefined
	const supportsInvoicePreview = invoiceBookKind !== undefined || isPurchasesBook
	const supportsDocumentPreview = supportsInvoicePreview || isCashDisbursements
	const invoicePaneTitle = isCashDisbursements
		? "Proof of payment"
		: isPurchasesBook
			? "Supplier invoice"
			: isCashReceipts
				? "Paid invoice"
				: "Source invoice"
	const router = useRouter()
	const searchParams = useSearchParams()
	const requestedInstrument = isCashDisbursements ? searchParams.get("instrument") : null
	const disbursementInstrument =
		requestedInstrument === "cash" || requestedInstrument === "check" ? requestedInstrument : null
	const checkOnly = disbursementInstrument === "check"
	const cashOnly = disbursementInstrument === "cash"
	const showDailyCash = isCashReceipts && searchParams.get("view") === "daily"
	const cashBook = isCashReceipts || isCashDisbursements
	const title = checkOnly
		? "Check Disbursements Journal"
		: showDailyCash
			? "Daily Cash Receipts"
			: definition.title
	const description = showDailyCash
		? "Review posted receipt movements by business date and payment method."
		: cashOnly
			? "Posted disbursements paid in cash."
			: definition.description
	const [search, setSearch] = useState("")
	const deferredSearch = useDeferredValue(search)
	const [taxTreatment, setTaxTreatment] = useState("all")
	const [dateFrom, setDateFrom] = useState("")
	const [dateTo, setDateTo] = useState("")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const tableShellRef = useRef<HTMLDivElement>(null)
	const [selectedRecord, setSelected] = useState<LooseleafSourceDocument | null>(null)
	const selected =
		!disbursementInstrument || selectedRecord?.paymentMethod === disbursementInstrument
			? selectedRecord
			: null
	const [editing, setEditing] = useState<LooseleafSourceDocument | null>(null)
	const [deleting, setDeleting] = useState<LooseleafSourceDocument | null>(null)
	const [isFormOpen, setIsFormOpen] = useState(false)
	const [form, setForm] = useState<SourceForm>(() => emptyForm(definition.documentType ?? "sale"))
	const [formError, setFormError] = useState<string | null>(null)
	const selectedInvoiceId = selected?.sourceInvoiceId
	const hasLinkedSalesInvoice = invoiceBookKind !== undefined && isInvoiceId(selectedInvoiceId)
	const hasLinkedPurchaseInvoice = isPurchasesBook && isInvoiceId(selected?.sourcePurchaseInvoiceId)
	const hasLinkedInvoice = hasLinkedSalesInvoice || hasLinkedPurchaseInvoice
	const hasLinkedPaymentVoucher =
		isCashDisbursements && isInvoiceId(selected?.sourcePaymentVoucherId)
	const hasLinkedDocument = hasLinkedInvoice || hasLinkedPaymentVoucher

	const query = useLooseleafBooksQuery({
		documentType: definition.documentType,
		journalKind: definition.journalKind,
		taxTreatment:
			taxTreatment === "all"
				? undefined
				: (taxTreatment as "vatable" | "tax_exempt" | "zero_rated"),
		search: deferredSearch.trim() || undefined,
		dateFrom: dateFrom || undefined,
		dateTo: dateTo || undefined,
	})
	const createMutation = useCreateLooseleafSourceDocumentMutation()
	const updateMutation = useUpdateLooseleafSourceDocumentMutation()
	const deleteMutation = useDeleteLooseleafSourceDocumentMutation()

	const payload = query.data
	const records = useMemo(
		() =>
			(payload?.records ?? []).filter(
				record => !disbursementInstrument || record.paymentMethod === disbursementInstrument
			),
		[payload?.records, disbursementInstrument]
	)
	const dailyRows = useMemo(
		() => (showDailyCash ? dailyReceiptRows(records) : []),
		[records, showDailyCash]
	)
	const dailyMetrics = useMemo(
		() => ({
			days: new Set(dailyRows.map(row => row.date)).size,
			methods: new Set(dailyRows.map(row => row.method)).size,
			netReceipts: dailyRows.reduce((total, row) => total + row.amountCents, 0) / 100,
		}),
		[dailyRows]
	)
	const tableLayout = useMemo(() => {
		let fixedWidth = ACTIONS_COLUMN_WIDTH
		let currencyCharacters = 0
		const displayColumns: typeof definition.columns = definition.columns.flatMap(column =>
			column.key === "partyName" && kind !== "source-documents"
				? [
						column,
						{ key: "debitAccounts", label: "Debit accounts (COA)" },
						{ key: "creditAccounts", label: "Credit accounts (COA)" },
						...(cashBook
							? [
									{ key: "paymentMethod", label: "Payment method" },
									{
										key: "paymentReference",
										label: checkOnly ? "Check number" : "Payment reference",
									},
								]
							: []),
					]
				: [column]
		)
		const columns = displayColumns.map(column => {
			if (column.format === "currency") {
				const longestAmount = records.reduce(
					(longest, record) =>
						Math.max(longest, displayValue(record, column.key, column.format).length),
					0
				)
				// Reserve space for the complete amount, cell padding and currency glyph.
				const characters = Math.max(20, longestAmount + 6)
				currencyCharacters += characters
				return { ...column, width: `${characters}ch` }
			}
			const width = BOOK_COLUMN_WIDTHS[column.key] ?? 176
			fixedWidth += width
			return { ...column, width: `${width}px` }
		})
		return { columns, minWidth: `calc(${fixedWidth}px + ${currencyCharacters}ch)` }
	}, [definition.columns, kind, records, cashBook, checkOnly])
	const totalPages = Math.max(1, Math.ceil(records.length / pageSize))
	const pageRecords = useMemo(() => {
		const start = (page - 1) * pageSize
		return records.slice(start, start + pageSize)
	}, [page, pageSize, records])

	useEffect(() => {
		setPage(1)
	}, [deferredSearch, taxTreatment, dateFrom, dateTo, disbursementInstrument])

	useEffect(() => {
		setSelected(current =>
			!disbursementInstrument || current?.paymentMethod === disbursementInstrument ? current : null
		)
	}, [disbursementInstrument])

	useEffect(() => {
		setPage(current => Math.min(current, totalPages))
	}, [totalPages])
	const metrics = useMemo(() => {
		const gross = records.reduce((total, record) => total + Number(record.grossAmount), 0)
		const vat = records.reduce((total, record) => total + Number(record.vatAmount), 0)
		const vatable = records.reduce((total, record) => total + Number(record.vatableAmount), 0)
		return { count: records.length, gross, vat, vatable }
	}, [records])

	function scrollColumns(direction: -1 | 1) {
		const viewport = tableShellRef.current?.querySelector<HTMLElement>(
			"[data-record-table-viewport]"
		)
		if (!viewport) return
		viewport.scrollBy({ left: direction * viewport.clientWidth * 0.75, behavior: "smooth" })
	}

	function openCreate() {
		router.push(sourceCreationRoute(definition.journalKind, definition.documentType))
	}

	function exportCashBook(asPdf: boolean) {
		const fileName = checkOnly
			? "check-disbursements-journal"
			: cashOnly
				? "cash-only-disbursements-journal"
				: showDailyCash
					? "daily-cash-receipts"
					: kind
		const columns = showDailyCash
			? ["Date", "Method", "Movements", "Net receipts (PHP)"]
			: [
					"Date",
					"Book reference",
					"Party",
					"Method",
					checkOnly ? "Check number" : "Payment reference",
					"Amount (PHP)",
					"Debit accounts",
					"Credit accounts",
				]
		const rows = showDailyCash
			? dailyRows.map(row => [row.date, row.method, row.count, row.amountCents / 100])
			: records.map(row => [
					row.documentDate,
					row.referenceNo,
					row.partyName,
					paymentMethodLabel(row.paymentMethod),
					row.paymentReference,
					Number(row.grossAmount),
					accountReportCell(row, "debitAmount"),
					accountReportCell(row, "creditAmount"),
				])
		if (!asPdf) return downloadAccountingCsv(fileName, columns, rows)
		void downloadAccountingPdf({
			fileName,
			title: cashOnly ? `${title} (Cash only)` : title,
			subtitle: payload?.company.legalName,
			columns,
			rows,
		}).catch(error =>
			toast.error(getApiErrorMessage(error, "Unable to download this cash report."))
		)
	}

	useEffect(() => {
		if (searchParams.get("create") !== "1") return

		const requestedType = searchParams.get("documentType")
		const documentType =
			definition.documentType ?? (requestedType === "purchase" ? "purchase" : "sale")
		router.replace(sourceCreationRoute(definition.journalKind, documentType), { scroll: false })
	}, [definition.documentType, definition.journalKind, router, searchParams])

	function openEdit(record: LooseleafSourceDocument) {
		setEditing(record)
		setForm(formFromRecord(record))
		setFormError(null)
		setIsFormOpen(true)
	}

	function updateField<Key extends keyof SourceForm>(key: Key, value: SourceForm[Key]) {
		setForm(current => ({ ...current, [key]: value }))
	}

	async function save() {
		if (!form.documentDate) return setFormError("Document date is required.")
		if (!form.partyName.trim()) return setFormError("Customer or vendor name is required.")
		if (form.documentType === "sale" && !form.invoiceNo.trim()) {
			return setFormError("Invoice number is required for sales.")
		}
		if (!form.referenceNo.trim()) return setFormError("Reference number is required.")
		if (!form.description.trim()) return setFormError("Description is required.")
		if (!Number.isFinite(Number(form.grossAmount)) || Number(form.grossAmount) <= 0) {
			return setFormError("Gross amount must be greater than zero.")
		}

		try {
			setFormError(null)
			if (editing) {
				await updateMutation.mutateAsync({
					id: editing.id,
					documentDate: form.documentDate,
					partyTin: form.partyTin,
					partyName: form.partyName,
					partyAddress: form.partyAddress,
					invoiceNo: form.invoiceNo,
					referenceNo: form.referenceNo,
					description: form.description,
				})
				toast.success("Source document updated.")
			} else {
				await createMutation.mutateAsync({ ...form, journalKind: definition.journalKind })
				toast.success("Source document added to the looseleaf books.")
			}
			setIsFormOpen(false)
			setEditing(null)
		} catch (error) {
			setFormError(getErrorMessage(error))
		}
	}

	async function remove() {
		if (!deleting) return
		try {
			await deleteMutation.mutateAsync({ id: deleting.id })
			toast.success("Source document deleted.")
			setDeleting(null)
		} catch (error) {
			toast.error(getErrorMessage(error))
		}
	}

	if (query.isLoading) {
		return (
			<PsmsModulePage title={title} description={description}>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title={title}
			description={description}
			headerChildren={
				<div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-end">
					{!disbursementInstrument && !showDailyCash && <EJournalExportButton />}
					<Button size="sm" className="gap-1.5" onClick={openCreate}>
						<HugeiconsIcon icon={PlusSignIcon} className="size-4" />
						New Source Document
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				{query.isError ? (
					<Alert variant="destructive">
						<AlertTitle>Unable to load this book</AlertTitle>
						<AlertDescription>{getErrorMessage(query.error)}</AlertDescription>
					</Alert>
				) : null}

				<FinanceSummaryStrip
					variant="cards"
					items={
						showDailyCash
							? [
									{ label: "Receipt Movements", value: metrics.count },
									{ label: "Reporting Days", value: dailyMetrics.days },
									{ label: "Payment Categories", value: dailyMetrics.methods },
									{ label: "Net Receipts", value: currency(dailyMetrics.netReceipts) },
								]
							: [
									{ label: "Records", value: metrics.count },
									{ label: "Gross Amount", value: currency(metrics.gross) },
									{ label: "Vatable Amount", value: currency(metrics.vatable) },
									{ label: "VAT Amount", value: currency(metrics.vat) },
								]
					}
				/>

				<div className="space-y-4">
					{cashBook && (
						<div className="flex flex-wrap gap-2">
							{isCashDisbursements &&
								DISBURSEMENT_VIEWS.map(view => (
									<Button
										key={view.href}
										size="sm"
										variant={disbursementInstrument === view.instrument ? "secondary" : "outline"}
										aria-pressed={disbursementInstrument === view.instrument}
										onClick={() => router.replace(view.href, { scroll: false })}
									>
										{view.label}
									</Button>
								))}
							{isCashReceipts && (
								<Button
									size="sm"
									variant="outline"
									onClick={() =>
										router.replace(
											showDailyCash
												? "/accounting/cash-receipts-journal"
												: "/accounting/cash-receipts-journal?view=daily",
											{ scroll: false }
										)
									}
								>
									{showDailyCash ? "Cash Receipts Journal" : "Daily Cash Report"}
								</Button>
							)}
							<Button
								size="sm"
								variant="outline"
								disabled={!records.length || query.isFetching}
								onClick={() => exportCashBook(false)}
							>
								Download CSV
							</Button>
							<Button
								size="sm"
								variant="outline"
								disabled={!records.length || query.isFetching}
								onClick={() => exportCashBook(true)}
							>
								Download PDF
							</Button>
						</div>
					)}
					<SourceDocumentToolbar
						id={`${kind}-search`}
						search={search}
						onSearchChange={setSearch}
						placeholder={
							isPurchasesBook
								? "Supplier, TIN, invoice, PO, or reference"
								: "Name, TIN, invoice, or reference"
						}
						countLabel={`${records.length} records`}
						onReset={
							search || taxTreatment !== "all" || dateFrom || dateTo
								? () => {
										setSearch("")
										setTaxTreatment("all")
										setDateFrom("")
										setDateTo("")
									}
								: undefined
						}
					>
						<div>
							<Label className="text-muted-foreground text-xs font-medium">Tax Treatment</Label>
							<Select value={taxTreatment} onValueChange={value => setTaxTreatment(value ?? "all")}>
								<SelectTrigger className="h-9 w-full">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">All treatments</SelectItem>
									{TAX_TREATMENTS.map(option => (
										<SelectItem key={option.value} value={option.value}>
											{option.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						<div>
							<Label htmlFor={`${kind}-from`} className="text-muted-foreground text-xs font-medium">
								Date From
							</Label>
							<Input
								id={`${kind}-from`}
								type="date"
								value={dateFrom}
								onChange={event => setDateFrom(event.target.value)}
								className="h-9"
							/>
						</div>
						<div>
							<Label htmlFor={`${kind}-to`} className="text-muted-foreground text-xs font-medium">
								Date To
							</Label>
							<Input
								id={`${kind}-to`}
								type="date"
								value={dateTo}
								onChange={event => setDateTo(event.target.value)}
								className="h-9"
							/>
						</div>
					</SourceDocumentToolbar>

					{showDailyCash && (
						<div className="rounded-lg border">
							<Table appearance="source-document" sizing="natural">
								<TableHeader>
									<TableRow>
										<TableHead>Business Date</TableHead>
										<TableHead>Payment Method</TableHead>
										<TableHead className="text-right">Movements</TableHead>
										<TableHead className="text-right">Net Receipts</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{dailyRows.map(row => (
										<TableRow key={`${row.date}|${row.method}`}>
											<TableCell>{dateLabel(row.date)}</TableCell>
											<TableCell>{row.method}</TableCell>
											<TableCell className="text-right">{row.count}</TableCell>
											<TableCell className="text-right">
												{currency(row.amountCents / 100)}
											</TableCell>
										</TableRow>
									))}
									{dailyRows.length === 0 && (
										<TableRow>
											<TableCell colSpan={4}>
												No receipt movements for the selected filters.
											</TableCell>
										</TableRow>
									)}
								</TableBody>
							</Table>
						</div>
					)}
					<div
						ref={tableShellRef}
						hidden={showDailyCash}
						className="bg-background shadow-xs min-w-0 overflow-hidden rounded-lg border"
					>
						<div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
							<p className="text-muted-foreground text-xs">Scroll to view all book columns</p>
							<div className="flex items-center gap-2">
								<Button type="button" size="sm" variant="outline" onClick={() => scrollColumns(-1)}>
									Previous columns
								</Button>
								<Button type="button" size="sm" variant="outline" onClick={() => scrollColumns(1)}>
									Next columns
								</Button>
							</div>
						</div>
						<Table
							appearance="source-document"
							sizing="natural"
							className="w-full table-fixed text-sm"
							containerClassName="rounded-none border-0 shadow-none"
							style={{ minWidth: tableLayout.minWidth }}
						>
							<colgroup>
								{tableLayout.columns.map(column => (
									<col key={column.key} style={{ width: column.width }} />
								))}
								<col style={{ width: ACTIONS_COLUMN_WIDTH }} />
							</colgroup>
							<TableHeader>
								<TableRow className="dark:bg-muted/35 border-b bg-gray-50 text-left">
									{tableLayout.columns.map(column => (
										<TableHead
											key={column.key}
											className={`${
												column.format === "currency"
													? "whitespace-nowrap text-right"
													: column.format === "date"
														? "whitespace-nowrap"
														: "whitespace-normal [overflow-wrap:anywhere]"
											} px-4 py-3 align-top text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 ${column.key === "documentDate" ? "dark:bg-muted sticky left-0 z-10 bg-gray-50" : column.key === "partyTin" ? "dark:bg-muted sticky left-32 z-10 bg-gray-50" : ""}`}
										>
											{column.label}
										</TableHead>
									))}
									<TableHead className="min-w-28 whitespace-nowrap px-4 py-3 text-right align-top text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
										Actions
									</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{records.length === 0 ? (
									<TableRow>
										<TableCell
											colSpan={tableLayout.columns.length + 1}
											className="text-muted-foreground h-24 text-center"
										>
											{query.isError
												? "This book could not be loaded."
												: "No source documents match the current filters."}
										</TableCell>
									</TableRow>
								) : (
									pageRecords.map(record => (
										<TableRow key={record.id} className="hover:bg-muted/30 transition-colors">
											{tableLayout.columns.map(column => (
												<TableCell
													key={column.key}
													className={`px-3 py-3 align-top ${
														column.format === "currency"
															? "whitespace-nowrap text-right font-medium tabular-nums"
															: column.format === "date"
																? "whitespace-nowrap"
																: "whitespace-normal [overflow-wrap:anywhere]"
													} ${column.key === "documentDate" ? "bg-background sticky left-0 z-10" : column.key === "partyTin" ? "bg-background sticky left-32 z-10" : ""}`}
												>
													{column.key === "debitAccounts" || column.key === "creditAccounts" ? (
														<PostedAccountCell
															accounts={record.postedAccounts}
															side={column.key === "debitAccounts" ? "debit" : "credit"}
														/>
													) : (
														<span
															className={
																column.format === "currency" || column.format === "date"
																	? "block whitespace-nowrap [overflow-wrap:normal]"
																	: "block min-w-0 max-w-full whitespace-normal [overflow-wrap:anywhere]"
															}
														>
															{supportsInvoicePreview &&
															column.key === "invoiceNo" &&
															isInvoiceId(
																isPurchasesBook
																	? record.sourcePurchaseInvoiceId
																	: record.sourceInvoiceId
															) ? (
																<button
																	type="button"
																	onClick={() => setSelected(record)}
																	aria-label={`View invoice ${record.invoiceNo ?? record.referenceNo}`}
																	className="text-primary focus-visible:outline-ring decoration-current/40 rounded-sm font-medium underline underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-4"
																>
																	{displayValue(record, column.key, column.format)}
																</button>
															) : (
																displayValue(record, column.key, column.format)
															)}
														</span>
													)}
												</TableCell>
											))}
											<TableCell className="px-3 py-3 align-top">
												<RowActionsMenu label={`Actions for ${record.referenceNo}`}>
													<Button
														variant="ghost"
														size="sm"
														aria-label={`View ${record.referenceNo}`}
														onClick={() => setSelected(record)}
													>
														<HugeiconsIcon icon={ViewIcon} className="size-4" />
														View
													</Button>
													{!isGeneratedBookRecord(record) ? (
														<>
															<Button
																variant="ghost"
																size="sm"
																aria-label={`Edit ${record.referenceNo}`}
																onClick={() => openEdit(record)}
															>
																<HugeiconsIcon icon={Edit02Icon} className="size-4" />
																Edit
															</Button>
															<Button
																variant="ghost"
																size="sm"
																aria-label={`Delete ${record.referenceNo}`}
																onClick={() => setDeleting(record)}
															>
																<HugeiconsIcon
																	icon={Delete02Icon}
																	className="size-4 text-rose-600 dark:text-rose-400"
																/>
																Delete
															</Button>
														</>
													) : null}
													<OverrideDeleteButton
														kind="book-entry"
														id={record.id}
														reference={record.referenceNo}
														onDeleted={() => setSelected(null)}
													/>
												</RowActionsMenu>
											</TableCell>
										</TableRow>
									))
								)}
							</TableBody>
						</Table>
						<div className="border-t p-3">
							<ModulePagination
								page={Math.min(page, totalPages)}
								totalPages={totalPages}
								totalItems={records.length}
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
			</div>

			<Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
				<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
					<DialogHeader>
						<DialogTitle>
							{editing ? "Edit Legacy Record Details" : "New Source Document"}
						</DialogTitle>
						<DialogDescription>
							{editing
								? "Only reference details can be changed here. This legacy row has no linked ledger posting. Create and post the original source document to record amounts and chart-of-accounts entries."
								: "Create and post the original source document to populate the applicable journals."}
						</DialogDescription>
					</DialogHeader>
					<div className="grid gap-4 py-2 md:grid-cols-2">
						<div>
							<Label>Document Type</Label>
							<Select
								value={form.documentType}
								onValueChange={value =>
									value && updateField("documentType", value as "sale" | "purchase")
								}
								disabled={Boolean(editing || definition.documentType)}
							>
								<SelectTrigger className="mt-1.5 w-full">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="sale">Sale</SelectItem>
									<SelectItem value="purchase">Purchase</SelectItem>
								</SelectContent>
							</Select>
						</div>
						<div>
							<Label htmlFor="looseleaf-date">Document Date</Label>
							<Input
								id="looseleaf-date"
								type="date"
								value={form.documentDate}
								onChange={event => updateField("documentDate", event.target.value)}
								className="mt-1.5"
							/>
						</div>
						<div>
							<Label htmlFor="looseleaf-name">
								{form.documentType === "sale" ? "Customer Name" : "Vendor Name"}
							</Label>
							<Input
								id="looseleaf-name"
								value={form.partyName}
								onChange={event => updateField("partyName", event.target.value)}
								className="mt-1.5"
							/>
						</div>
						<div>
							<Label htmlFor="looseleaf-tin">TIN</Label>
							<Input
								id="looseleaf-tin"
								value={form.partyTin}
								onChange={event => updateField("partyTin", event.target.value)}
								placeholder="000-000-000-000"
								className="mt-1.5"
							/>
						</div>
						<div className="md:col-span-2">
							<Label htmlFor="looseleaf-address">
								{form.documentType === "sale" ? "Customer Address" : "Vendor Address"}
							</Label>
							<Input
								id="looseleaf-address"
								value={form.partyAddress}
								onChange={event => updateField("partyAddress", event.target.value)}
								className="mt-1.5"
							/>
						</div>
						<div>
							<Label htmlFor="looseleaf-invoice">Invoice No.</Label>
							<Input
								id="looseleaf-invoice"
								value={form.invoiceNo}
								onChange={event => updateField("invoiceNo", event.target.value)}
								className="mt-1.5"
							/>
						</div>
						<div>
							<Label htmlFor="looseleaf-reference">Reference No.</Label>
							<Input
								id="looseleaf-reference"
								value={form.referenceNo}
								onChange={event => updateField("referenceNo", event.target.value)}
								className="mt-1.5"
							/>
						</div>
						<div>
							<Label>Tax Treatment</Label>
							<Select
								value={form.taxTreatment}
								disabled={Boolean(editing)}
								onValueChange={value =>
									value &&
									updateField("taxTreatment", value as "vatable" | "tax_exempt" | "zero_rated")
								}
							>
								<SelectTrigger className="mt-1.5 w-full">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{TAX_TREATMENTS.map(option => (
										<SelectItem key={option.value} value={option.value}>
											{option.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						<div>
							<Label htmlFor="looseleaf-amount">Gross Amount</Label>
							<Input
								id="looseleaf-amount"
								disabled={Boolean(editing)}
								type="number"
								min="0.01"
								step="0.01"
								value={form.grossAmount}
								onChange={event => updateField("grossAmount", event.target.value)}
								className="mt-1.5"
							/>
						</div>
						<div className="md:col-span-2">
							<Label htmlFor="looseleaf-description">Description</Label>
							<Textarea
								id="looseleaf-description"
								value={form.description}
								onChange={event => updateField("description", event.target.value)}
								className="mt-1.5 min-h-24"
							/>
						</div>
					</div>
					{formError ? (
						<Alert variant="destructive">
							<AlertDescription>{formError}</AlertDescription>
						</Alert>
					) : null}
					<DialogFooter>
						<Button variant="outline" onClick={() => setIsFormOpen(false)}>
							Cancel
						</Button>
						<Button
							onClick={save}
							disabled={createMutation.isPending || updateMutation.isPending}
							className="bg-[#204888] text-white hover:bg-[#204888]/90"
						>
							{editing ? "Save Changes" : "Add Source Document"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<Dialog open={Boolean(selected)} onOpenChange={open => !open && setSelected(null)}>
				<DialogContent
					className={`max-h-[90dvh] overflow-y-auto ${hasLinkedDocument ? "sm:max-w-6xl" : "sm:max-w-2xl"}`}
				>
					<DialogHeader>
						<DialogTitle className="pr-6 [overflow-wrap:anywhere]">
							{supportsInvoicePreview && selected?.invoiceNo
								? `${isPurchasesBook ? "Purchase invoice" : "Invoice"} ${selected.invoiceNo}`
								: (selected?.referenceNo ?? "Source Document")}
						</DialogTitle>
						<DialogDescription>
							{isCashDisbursements
								? "Review the disbursement entry and its saved proof of payment."
								: isPurchasesBook
									? "Review the journal entry and its supplier invoice attachment."
									: isCashReceipts
										? "Review the receipt entry and the invoice this payment applies to."
										: supportsInvoicePreview
											? "Review the journal details and source invoice."
											: "Source and calculated looseleaf values."}
						</DialogDescription>
					</DialogHeader>
					{selected ? (
						<div
							className={`grid min-w-0 gap-6 py-2 ${hasLinkedDocument ? "lg:grid-cols-[minmax(240px,0.8fr)_minmax(0,1.6fr)]" : ""}`}
						>
							<section className="min-w-0 space-y-3">
								{supportsDocumentPreview ? (
									<h3 className="text-sm font-semibold">
										{isCashDisbursements
											? "Disbursement entry"
											: isCashReceipts
												? "Receipt entry"
												: "Journal entry"}
									</h3>
								) : null}
								<dl className="grid gap-3 sm:grid-cols-2">
									{[
										["Date", dateLabel(selected.documentDate)],
										["Type", selected.documentType === "sale" ? "Sale" : "Purchase"],
										["Customer / Vendor", selected.partyName],
										["TIN", selected.partyTin ?? "—"],
										["Invoice No.", selected.invoiceNo ?? "—"],
										...(isPurchasesBook
											? [
													["PO No.", selected.purchaseOrderNo ?? "—"],
													["PO Reference No.", selected.purchaseOrderReferenceNo ?? "—"],
												]
											: []),
										...(supportsDocumentPreview ? [["Reference No.", selected.referenceNo]] : []),
										["Tax Treatment", taxLabel(selected.taxTreatment)],
										[
											isCashReceipts ? "Receipt amount" : "Gross Amount",
											currency(selected.grossAmount),
										],
										["VAT Exclusive", currency(selected.vatExclusiveAmount)],
										["VAT Amount", currency(selected.vatAmount)],
										["Description", selected.description],
									].map(([label, value]) => (
										<div
											key={label}
											className={`bg-muted/30 min-w-0 rounded-lg border p-3 ${label === "Description" ? "sm:col-span-2" : ""}`}
										>
											<dt className="text-muted-foreground text-[11px] font-semibold uppercase tracking-wide">
												{label}
											</dt>
											<dd className="mt-1 text-sm [overflow-wrap:anywhere]">{value}</dd>
										</div>
									))}
								</dl>
								<section
									aria-label="Posted chart of accounts"
									className="space-y-2 rounded-lg border p-3"
								>
									<h3 className="text-sm font-semibold">Posted accounts</h3>
									{selected.postedAccounts?.length ? (
										<div className="overflow-x-auto">
											<Table>
												<TableHeader>
													<TableRow>
														<TableHead className="whitespace-normal">Account</TableHead>
														<TableHead className="min-w-32 whitespace-nowrap text-right">
															Debit
														</TableHead>
														<TableHead className="min-w-32 whitespace-nowrap text-right">
															Credit
														</TableHead>
													</TableRow>
												</TableHeader>
												<TableBody>
													{selected.postedAccounts.map((account, index) => (
														<TableRow key={`${account.accountCode}-${index}`}>
															<TableCell>
																{account.accountCode} —{" "}
																{account.accountName ?? "COA account unavailable; review mapping"}
															</TableCell>
															<TableCell className="text-right tabular-nums">
																{currency(account.debitAmount)}
															</TableCell>
															<TableCell className="text-right tabular-nums">
																{currency(account.creditAmount)}
															</TableCell>
														</TableRow>
													))}
												</TableBody>
											</Table>
										</div>
									) : (
										<p className="text-muted-foreground text-sm">
											No linked posted ledger accounts. This legacy record does not prove a ledger
											posting; review its original source document.
										</p>
									)}
								</section>
							</section>
							{supportsDocumentPreview ? (
								<section
									aria-label={invoicePaneTitle}
									className={`min-w-0 space-y-3 ${hasLinkedDocument ? "order-first lg:order-last" : ""}`}
								>
									<div>
										<h3 className="text-sm font-semibold">{invoicePaneTitle}</h3>
										{hasLinkedDocument ? (
											<p className="text-muted-foreground mt-1 text-xs leading-relaxed">
												{isCashDisbursements
													? "View the proof uploaded with this purchase payment."
													: isPurchasesBook
														? "View the supplier document attached to this purchase."
														: isCashReceipts
															? "View the invoice associated with this receipt and its saved versions."
															: "View the linked invoice and choose from its saved versions."}
											</p>
										) : null}
									</div>
									{hasLinkedPaymentVoucher ? (
										<PaymentProofAttachmentViewer
											key={`${kind}:${selected.id}`}
											bookSourceId={selected.id}
										/>
									) : hasLinkedPurchaseInvoice ? (
										<SupplierInvoiceAttachmentViewer
											key={`${kind}:${selected.id}`}
											bookSourceId={selected.id}
										/>
									) : hasLinkedSalesInvoice ? (
										<InvoicePdfPreview
											key={`${kind}:${selected.id}`}
											bookSourceId={selected.id}
											bookKind={invoiceBookKind}
											invoiceId={selectedInvoiceId}
											documentNumber={selected.invoiceNo ?? undefined}
										/>
									) : (
										<p
											role="status"
											className="text-muted-foreground bg-muted/30 rounded-lg border p-4 text-sm"
										>
											{isCashDisbursements
												? "No linked purchase payment is available for this journal entry."
												: isPurchasesBook
													? "No linked purchase invoice is available for this journal entry."
													: isCashReceipts
														? "No linked invoice is available for this receipt entry."
														: "No linked invoice is available for this journal entry."}
										</p>
									)}
								</section>
							) : null}
						</div>
					) : null}
					<DialogFooter className="border-t pt-4">
						<Button type="button" variant="outline" onClick={() => setSelected(null)}>
							Close
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<Dialog open={Boolean(deleting)} onOpenChange={open => !open && setDeleting(null)}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Delete source document?</DialogTitle>
						<DialogDescription>
							{deleting?.referenceNo} will disappear from every applicable looseleaf journal.
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button variant="outline" onClick={() => setDeleting(null)}>
							Cancel
						</Button>
						<Button variant="destructive" onClick={remove} disabled={deleteMutation.isPending}>
							Delete
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
