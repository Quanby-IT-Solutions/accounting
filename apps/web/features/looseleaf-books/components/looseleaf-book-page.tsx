"use client"

import { useDeferredValue, useEffect, useMemo, useState } from "react"
import type { Route } from "next"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import {
	BookOpen01Icon,
	Calendar03Icon,
	Delete02Icon,
	Edit02Icon,
	File01Icon,
	Invoice01Icon,
	PlusSignIcon,
	ViewIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { LOOSELEAF_BOOK_DEFINITIONS, type LooseleafBookKind } from "@repo/contracts"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Alert, AlertDescription, AlertTitle } from "@/core/components/ui/alert"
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
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { Textarea } from "@/core/components/ui/textarea"
import { EJournalExportButton } from "@/features/e-journal/components/e-journal-export-button"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"

import {
	useCreateLooseleafSourceDocumentMutation,
	useDeleteLooseleafSourceDocumentMutation,
	useLooseleafBooksQuery,
	useUpdateLooseleafSourceDocumentMutation,
	type LooseleafSourceDocument,
} from "../api/use-looseleaf-books"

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
	return new Intl.NumberFormat("en-PH", {
		style: "currency",
		currency: "PHP",
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	}).format(Number.isFinite(parsed) ? parsed : 0)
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

function getErrorMessage(error: unknown) {
	return error instanceof Error && error.message.trim()
		? error.message
		: "Unable to save the source document."
}

function displayValue(
	record: LooseleafSourceDocument,
	key: string,
	format: "date" | "currency" | "text" = "text"
) {
	const value = record[key as keyof LooseleafSourceDocument]
	if (format === "currency") return currency(value as string)
	if (format === "date") return dateLabel(String(value))
	if (key === "documentType") return value === "sale" ? "Sale" : "Purchase"
	if (key === "taxTreatment") return taxLabel(String(value))
	return value ? String(value) : "—"
}

export function LooseleafBookPage({ kind }: { kind: LooseleafBookKind }) {
	const definition = LOOSELEAF_BOOK_DEFINITIONS[kind]
	const pathname = usePathname()
	const router = useRouter()
	const searchParams = useSearchParams()
	const [search, setSearch] = useState("")
	const deferredSearch = useDeferredValue(search)
	const [taxTreatment, setTaxTreatment] = useState("all")
	const [dateFrom, setDateFrom] = useState("")
	const [dateTo, setDateTo] = useState("")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const [selected, setSelected] = useState<LooseleafSourceDocument | null>(null)
	const [editing, setEditing] = useState<LooseleafSourceDocument | null>(null)
	const [deleting, setDeleting] = useState<LooseleafSourceDocument | null>(null)
	const [isFormOpen, setIsFormOpen] = useState(false)
	const [form, setForm] = useState<SourceForm>(() => emptyForm(definition.documentType ?? "sale"))
	const [formError, setFormError] = useState<string | null>(null)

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
	const records = useMemo(() => payload?.records ?? [], [payload?.records])
	const totalPages = Math.max(1, Math.ceil(records.length / pageSize))
	const pageRecords = useMemo(() => {
		const start = (page - 1) * pageSize
		return records.slice(start, start + pageSize)
	}, [page, pageSize, records])

	useEffect(() => {
		setPage(1)
	}, [deferredSearch, taxTreatment, dateFrom, dateTo])

	useEffect(() => {
		setPage(current => Math.min(current, totalPages))
	}, [totalPages])
	const metrics = useMemo(() => {
		const gross = records.reduce((total, record) => total + Number(record.grossAmount), 0)
		const vat = records.reduce((total, record) => total + Number(record.vatAmount), 0)
		const vatable = records.reduce((total, record) => total + Number(record.vatableAmount), 0)
		return { count: records.length, gross, vat, vatable }
	}, [records])

	function openCreate() {
		setEditing(null)
		setForm(emptyForm(definition.documentType ?? "sale"))
		setFormError(null)
		setIsFormOpen(true)
	}

	useEffect(() => {
		if (searchParams.get("create") !== "1") return

		const requestedType = searchParams.get("documentType")
		const documentType =
			definition.documentType ?? (requestedType === "purchase" ? "purchase" : "sale")
		setEditing(null)
		setForm(emptyForm(documentType))
		setFormError(null)
		setIsFormOpen(true)
		router.replace(pathname as Route, { scroll: false })
	}, [definition.documentType, pathname, router, searchParams])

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
				await updateMutation.mutateAsync({ id: editing.id, ...form })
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
			<PsmsModulePage title={definition.title} description={definition.description}>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title={definition.title}
			description={definition.description}
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="default">{definition.shortTitle}</Badge>
					<Badge variant="outline">{records.length} records</Badge>
					<EJournalExportButton />
					<Button onClick={openCreate}>
						<HugeiconsIcon icon={PlusSignIcon} className="mr-2 size-4" />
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

				<div className="grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Records"
						value={metrics.count}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Gross Amount"
						value={currency(metrics.gross)}
						icon={<HugeiconsIcon icon={Invoice01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Vatable Amount"
						value={currency(metrics.vatable)}
						icon={<HugeiconsIcon icon={BookOpen01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="VAT Amount"
						value={currency(metrics.vat)}
						icon={<HugeiconsIcon icon={Calendar03Icon} className="size-5" />}
					/>
				</div>

				<div className="bg-background rounded-lg border p-4">
					<div className="grid gap-3 md:grid-cols-4">
						<div className="md:col-span-1">
							<Label htmlFor={`${kind}-search`}>Search</Label>
							<Input
								id={`${kind}-search`}
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder="Name, TIN, invoice, reference…"
								className="mt-1.5"
							/>
						</div>
						<div>
							<Label>Tax Treatment</Label>
							<Select value={taxTreatment} onValueChange={value => setTaxTreatment(value ?? "all")}>
								<SelectTrigger className="mt-1.5 w-full">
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
							<Label htmlFor={`${kind}-from`}>Date From</Label>
							<Input
								id={`${kind}-from`}
								type="date"
								value={dateFrom}
								onChange={event => setDateFrom(event.target.value)}
								className="mt-1.5"
							/>
						</div>
						<div>
							<Label htmlFor={`${kind}-to`}>Date To</Label>
							<Input
								id={`${kind}-to`}
								type="date"
								value={dateTo}
								onChange={event => setDateTo(event.target.value)}
								className="mt-1.5"
							/>
						</div>
					</div>

					<div className="mt-4 overflow-x-auto">
						<Table className="w-full min-w-[1180px] text-sm">
							<TableHeader>
								<TableRow className="bg-muted/60 border-b text-left">
									{definition.columns.map(column => (
										<TableHead
											key={column.key}
											className={`px-3 py-2 font-semibold ${
												column.format === "currency" ? "text-right" : ""
											}`}
										>
											{column.label}
										</TableHead>
									))}
									<TableHead className="w-[132px] px-3 py-2 text-right font-semibold">
										Actions
									</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{records.length === 0 ? (
									<TableRow>
										<TableCell
											colSpan={definition.columns.length + 1}
											className="h-40 text-center text-slate-500"
										>
											No source documents match the current filters.
										</TableCell>
									</TableRow>
								) : (
									pageRecords.map(record => (
										<TableRow key={record.id} className="hover:bg-[#204888]/[0.025]">
											{definition.columns.map(column => (
												<TableCell
													key={column.key}
													className={`max-w-[260px] px-3 py-3 align-top ${
														column.format === "currency"
															? "text-right font-medium tabular-nums"
															: ""
													}`}
												>
													{displayValue(record, column.key, column.format)}
												</TableCell>
											))}
											<TableCell>
												<div className="flex justify-end gap-1">
													<Button
														variant="ghost"
														size="icon"
														aria-label={`View ${record.referenceNo}`}
														onClick={() => setSelected(record)}
													>
														<HugeiconsIcon icon={ViewIcon} className="size-4" />
													</Button>
													<Button
														variant="ghost"
														size="icon"
														aria-label={`Edit ${record.referenceNo}`}
														onClick={() => openEdit(record)}
													>
														<HugeiconsIcon icon={Edit02Icon} className="size-4" />
													</Button>
													<Button
														variant="ghost"
														size="icon"
														aria-label={`Delete ${record.referenceNo}`}
														onClick={() => setDeleting(record)}
													>
														<HugeiconsIcon icon={Delete02Icon} className="size-4 text-rose-600" />
													</Button>
												</div>
											</TableCell>
										</TableRow>
									))
								)}
							</TableBody>
						</Table>
					</div>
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

			<Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
				<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
					<DialogHeader>
						<DialogTitle>{editing ? "Edit Source Document" : "New Source Document"}</DialogTitle>
						<DialogDescription>
							This record feeds every applicable looseleaf journal automatically.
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
								disabled={Boolean(definition.documentType)}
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
				<DialogContent className="sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle>{selected?.referenceNo ?? "Source Document"}</DialogTitle>
						<DialogDescription>Source and calculated looseleaf values.</DialogDescription>
					</DialogHeader>
					{selected ? (
						<div className="grid gap-3 py-2 md:grid-cols-2">
							{[
								["Date", dateLabel(selected.documentDate)],
								["Type", selected.documentType === "sale" ? "Sale" : "Purchase"],
								["Customer / Vendor", selected.partyName],
								["TIN", selected.partyTin ?? "—"],
								["Invoice No.", selected.invoiceNo ?? "—"],
								["Tax Treatment", taxLabel(selected.taxTreatment)],
								["Gross Amount", currency(selected.grossAmount)],
								["VAT Exclusive", currency(selected.vatExclusiveAmount)],
								["VAT Amount", currency(selected.vatAmount)],
								["Description", selected.description],
							].map(([label, value]) => (
								<div key={label} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
									<p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
										{label}
									</p>
									<p className="mt-1 text-sm text-slate-900">{value}</p>
								</div>
							))}
						</div>
					) : null}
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
