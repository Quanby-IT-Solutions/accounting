"use client"

import { useEffect, useMemo, useState } from "react"
import type { Route } from "next"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	Invoice01Icon,
	Store01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"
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
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { Textarea } from "@/core/components/ui/textarea"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import {
	getAccountingCategorySlug,
	type AccountingColumnFormat,
	type AccountingModuleDefinition,
	type AccountingModuleField,
	type AccountingModuleRecord,
} from "@/features/accounting-fmis/accounting-modules"
import { usePersistedAccountingRecords } from "@/features/accounting-fmis/api/use-persisted-accounting-records"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	SourceDocumentOcrDialog,
	type SourceDocumentOcrResult,
} from "@/features/source-document-ocr/components/source-document-ocr-dialog"

import { RecordPagination, useRecordPagination } from "./record-pagination"

type FormState = Record<string, string>

// Field grouping for the professional BIR Reports edit form. Fields not listed
// here are ignored by the professional layout, so keep this aligned with
// `birReportFields` in accounting-modules.ts.
const PROFESSIONAL_FORM_SECTIONS: ReadonlyArray<{
	title: string
	icon: IconSvgElement
	fields: readonly string[]
}> = [
	{
		title: "Report Scope",
		icon: File01Icon,
		fields: ["reportType", "periodDate"],
	},
	{
		title: "Source & Coverage",
		icon: Store01Icon,
		fields: ["branch", "terminal", "receiptRange"],
	},
	{
		title: "Output",
		icon: Invoice01Icon,
		fields: ["totals", "generatedBy", "outputStatus", "notes"],
	},
]

function parseNumeric(value: string | undefined) {
	const parsed = Number(String(value ?? "").replace(/[^\d.-]/g, ""))
	return Number.isFinite(parsed) ? parsed : 0
}

function formatCurrency(value: string | number | undefined) {
	const amount = typeof value === "number" ? value : parseNumeric(value)
	return `PHP ${amount.toLocaleString("en-PH", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})}`
}

function formatNumber(value: string | number | undefined) {
	const amount = typeof value === "number" ? value : parseNumeric(value)
	return amount.toLocaleString("en-PH")
}

function formatCellValue(value: string | undefined, format: AccountingColumnFormat = "text") {
	if (!value) return "-"
	if (format === "currency") return formatCurrency(value)
	if (format === "number") return formatNumber(value)
	return value
}

function getStatusChipClass(status: string) {
	const normalized = status.trim().toLowerCase()

	if (["active", "paid", "posted", "generated", "completed", "filed"].includes(normalized)) {
		return "bg-primary/10 text-primary"
	}
	if (["reviewed", "exported", "closed"].includes(normalized)) {
		return "bg-accent text-accent-foreground"
	}
	if (["draft", "queued", "scheduled", "for review"].includes(normalized)) {
		return "bg-muted text-muted-foreground"
	}
	if (["voided", "refunded", "failed", "archived"].includes(normalized)) {
		return "bg-destructive/10 text-destructive"
	}

	return "bg-muted text-muted-foreground"
}

function buildInitialForm(module: AccountingModuleDefinition): FormState {
	return module.formFields.reduce<FormState>((draft, field) => {
		draft[field.key] = field.defaultValue ?? ""
		return draft
	}, {})
}

function buildReferenceNo(module: AccountingModuleDefinition, rows: AccountingModuleRecord[]) {
	const year = new Date().getFullYear()
	const maxSequence = rows.reduce((max, row) => {
		const match = row.referenceNo.match(/(\d+)$/)
		return Math.max(max, match ? Number(match[1]) : 0)
	}, 0)
	return `${module.prefix}-${year}-${String(maxSequence + 1).padStart(4, "0")}`
}

function renderFieldInput({
	field,
	value,
	onChange,
	disabled = false,
}: {
	field: AccountingModuleField
	value: string
	onChange: (value: string) => void
	disabled?: boolean
}) {
	if (field.type === "textarea") {
		return (
			<Textarea
				disabled={disabled}
				value={value}
				onChange={event => onChange(event.target.value)}
				placeholder={field.placeholder}
				className="min-h-24"
			/>
		)
	}

	if (field.options?.length) {
		const knownOptions = [...field.options]
		const hasCurrent = Boolean(value) && knownOptions.some(option => option === value)
		const options = hasCurrent || !value ? knownOptions : [...knownOptions, value]
		return (
			<Select
				disabled={disabled}
				value={value}
				onValueChange={next => next !== null && onChange(next)}
			>
				<SelectTrigger className="w-full" aria-label={field.label}>
					<SelectValue placeholder={`Select ${field.label}`} />
				</SelectTrigger>
				<SelectContent>
					{options.map(option => (
						<SelectItem key={option} value={option}>
							{option === value && !hasCurrent
								? `${option} (unsupported — choose a valid type)`
								: option}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		)
	}

	return (
		<Input
			disabled={disabled}
			type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
			value={value}
			onChange={event => onChange(event.target.value)}
			placeholder={field.placeholder}
		/>
	)
}

export function StaticAccountingRecordPage({
	module,
	hideCreate = false,
	professionalForm = false,
	ocrDocumentType,
}: {
	module: AccountingModuleDefinition
	hideCreate?: boolean
	professionalForm?: boolean
	ocrDocumentType?: "time-sheets"
}) {
	const router = useRouter()
	const searchParams = useSearchParams()
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [localRows, setRows] = useState<AccountingModuleRecord[]>([])
	const persisted = usePersistedAccountingRecords(module.slug, session?.user.id)
	const rows = persisted.enabled ? persisted.records : localRows
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState("All")
	const [selectedRecord, setSelectedRecord] = useState<AccountingModuleRecord | null>(null)
	const [editingRecord, setEditingRecord] = useState<AccountingModuleRecord | null>(null)
	const [deleteRecord, setDeleteRecord] = useState<AccountingModuleRecord | null>(null)
	const [isFormOpen, setIsFormOpen] = useState(false)
	const [formMode, setFormMode] = useState<"create" | "edit">("create")
	const [form, setForm] = useState<FormState>(() => buildInitialForm(module))
	const [formStatus, setFormStatus] = useState(module.statusOptions[0] ?? "Draft")
	const [formError, setFormError] = useState<string | null>(null)
	const [isOcrOpen, setIsOcrOpen] = useState(false)

	useEffect(() => {
		if (!ocrDocumentType || searchParams.get("ocr") !== "1") return
		setIsOcrOpen(true)
		router.replace(`/accounting/${module.slug}` as Route, { scroll: false })
	}, [module.slug, ocrDocumentType, router, searchParams])

	const visibleRows = useMemo(() => {
		const query = search.trim().toLowerCase()
		const activeStatusTab = module.statusTabs.find(tab => tab.value === statusFilter)
		const allowedStatuses =
			statusFilter === "All"
				? null
				: new Set((activeStatusTab?.matches ?? [statusFilter]).map(status => status.toLowerCase()))

		return rows.filter(row => {
			const matchesSearch =
				query.length === 0 || Object.values(row).join(" ").toLowerCase().includes(query)
			const matchesStatus = !allowedStatuses || allowedStatuses.has(row.status.toLowerCase())
			return matchesSearch && matchesStatus
		})
	}, [module.statusTabs, rows, search, statusFilter])
	const rowPagination = useRecordPagination(visibleRows, `${search}|${statusFilter}`)

	const displayColumns = module.columns.filter(column => column.key !== "status")

	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby Computerized Accounting System", href: "/accounting" },
		{
			label: module.category,
			href: `/accounting?category=${getAccountingCategorySlug(module.category)}`,
		},
		{ label: module.shortTitle },
	]

	function openCreate() {
		setFormMode("create")
		setEditingRecord(null)
		setForm(buildInitialForm(module))
		setFormStatus(module.statusOptions[0] ?? "Draft")
		setFormError(null)
		setIsFormOpen(true)
	}

	function openEdit(record: AccountingModuleRecord) {
		setFormMode("edit")
		setEditingRecord(record)
		setForm(
			module.formFields.reduce<FormState>((draft, field) => {
				draft[field.key] = record[field.key] ?? field.defaultValue ?? ""
				return draft
			}, {})
		)
		setFormStatus(record.status)
		setFormError(null)
		setIsFormOpen(true)
	}

	function updateFormField(key: string, value: string) {
		setForm(current => ({ ...current, [key]: value }))
	}

	function applyOcrResult(result: SourceDocumentOcrResult) {
		const value = (key: string) => result.fields[key]?.value?.trim() ?? ""
		setFormMode("create")
		setEditingRecord(null)
		setForm({
			...buildInitialForm(module),
			employee: value("employee_name"),
			period: value("pay_period") || value("date"),
			regularHours: value("regular_hours").replace(/[^\d.-]/g, "") || "0",
			overtimeHours: value("overtime_hours").replace(/[^\d.-]/g, "") || "0",
			notes: `OCR source: ${result.sourceFile.name}`,
		})
		setFormStatus(module.statusOptions[0] ?? "Draft")
		setFormError(null)
		setIsFormOpen(true)
	}

	async function saveForm() {
		if (persisted.busy) return
		const missingField = module.formFields.find(field => field.required && !form[field.key]?.trim())
		if (missingField) {
			setFormError(`${missingField.label} is required.`)
			return
		}

		if (persisted.enabled) {
			try {
				await persisted.save.mutateAsync({
					...form,
					status: formStatus,
					...(editingRecord ? { id: editingRecord.id, updatedAt: editingRecord.updatedAt } : {}),
				})
				toast.success(`${module.shortTitle} ${editingRecord ? "updated" : "added"}.`)
			} catch (error) {
				setFormError(error instanceof Error ? error.message : "Unable to save this record.")
				return
			}
		} else if (formMode === "edit" && editingRecord) {
			setRows(current =>
				current.map(row =>
					row.id === editingRecord.id ? { ...row, ...form, status: formStatus } : row
				)
			)
			toast.success(`${module.shortTitle} updated.`)
		} else {
			const referenceNo = buildReferenceNo(module, rows)
			const record: AccountingModuleRecord = {
				id: `${module.slug}-${Date.now()}`,
				referenceNo,
				status: formStatus,
				...form,
			}
			setRows(current => [record, ...current])
			toast.success(`${module.shortTitle} added.`)
		}

		setIsFormOpen(false)
		setEditingRecord(null)
		setFormError(null)
	}

	async function confirmDelete() {
		if (!deleteRecord || persisted.busy) return
		if (persisted.enabled) {
			try {
				await persisted.remove.mutateAsync(deleteRecord)
			} catch (error) {
				toast.error(error instanceof Error ? error.message : "Unable to delete this record.")
				return
			}
		} else setRows(current => current.filter(row => row.id !== deleteRecord.id))
		toast.success(`${deleteRecord.referenceNo} deleted.`)
		setDeleteRecord(null)
	}

	if (isPending || (persisted.enabled && persisted.query.isPending)) {
		return (
			<PsmsModulePage
				title={module.title}
				description={module.description}
				breadcrumbs={breadcrumbs}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessAnyCapability(currentRole, [module.accessCapability])) {
		return (
			<PsmsModulePage
				title={module.title}
				description={module.description}
				breadcrumbs={breadcrumbs}
			>
				<div className="text-muted-foreground bg-card rounded-lg border p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title={module.title}
			description={module.description}
			breadcrumbs={breadcrumbs}
			headerChildren={
				hideCreate ? undefined : (
					<Button
						type="button"
						disabled={persisted.busy || (persisted.enabled && persisted.query.isError)}
						onClick={openCreate}
					>
						Create {module.shortTitle}
					</Button>
				)
			}
		>
			<div className="space-y-4">
				{persisted.enabled && persisted.query.isError ? (
					<div
						role="alert"
						className="border-destructive/40 bg-destructive/10 text-destructive flex flex-col items-start justify-between gap-3 rounded-lg border p-4 text-sm sm:flex-row sm:items-center"
					>
						<span>{persisted.query.error.message}</span>
						<Button variant="outline" onClick={() => void persisted.query.refetch()}>
							Retry loading records
						</Button>
					</div>
				) : null}
				<section
					aria-labelledby={`${module.slug}-records-heading`}
					data-page-enter-item=""
					data-page-enter-role="card"
					className="bg-card min-w-0 overflow-hidden rounded-xl border shadow-sm"
				>
					<div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
						<div className="min-w-0 space-y-1">
							<h2
								id={`${module.slug}-records-heading`}
								className="text-base font-semibold tracking-tight"
							>
								{module.shortTitle} records
							</h2>
							<p className="text-muted-foreground text-sm">
								Search, review, and manage your {module.shortTitle.toLowerCase()} records.
							</p>
						</div>
						<span className="bg-muted text-muted-foreground rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums">
							{visibleRows.length} {visibleRows.length === 1 ? "record" : "records"}
						</span>
					</div>
					<div className="flex flex-col gap-2 border-b p-4 sm:flex-row sm:items-center">
						<div className="min-w-0 flex-1 sm:max-w-sm">
							<Label htmlFor={`${module.slug}-search`} className="sr-only">
								Search
							</Label>
							<Input
								id={`${module.slug}-search`}
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder={`Search ${module.shortTitle.toLowerCase()} records`}
							/>
						</div>
						<div className="sm:w-44">
							<Label htmlFor={`${module.slug}-status`} className="sr-only">
								Status
							</Label>
							<Select value={statusFilter} onValueChange={value => setStatusFilter(value ?? "All")}>
								<SelectTrigger id={`${module.slug}-status`} className="h-9 w-full">
									<SelectValue>
										{statusFilter === "All"
											? "All statuses"
											: (module.statusTabs.find(tab => tab.value === statusFilter)?.label ??
												statusFilter)}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="All">All statuses</SelectItem>
									{module.statusTabs.map(tab => (
										<SelectItem key={tab.value} value={tab.value}>
											{tab.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						{search || statusFilter !== "All" ? (
							<Button
								type="button"
								variant="ghost"
								size="sm"
								onClick={() => {
									setSearch("")
									setStatusFilter("All")
								}}
							>
								Reset filters
							</Button>
						) : null}
					</div>

					<RecordTableViewport className="">
						<table className="w-full min-w-[960px] text-sm">
							<thead>
								<tr className="bg-muted/60 border-b text-left">
									{displayColumns.map(column => (
										<th key={column.key} className="px-3 py-2 font-semibold">
											{column.label}
										</th>
									))}
									<th className="px-3 py-2 font-semibold">Status</th>
									<th className="px-3 py-2 text-right font-semibold">Actions</th>
								</tr>
							</thead>
							<tbody>
								{rowPagination.pageItems.map(row => (
									<tr key={row.id} className="border-b last:border-0">
										{displayColumns.map(column => (
											<td key={column.key} className="px-3 py-3 align-top">
												<div
													className={
														column.format === "currency"
															? "whitespace-nowrap font-medium tabular-nums"
															: "font-medium"
													}
												>
													{formatCellValue(row[column.key], column.format)}
												</div>
												{column.subKey ? (
													<div className="text-muted-foreground text-xs">
														{formatCellValue(row[column.subKey])}
													</div>
												) : null}
											</td>
										))}
										<td className="px-3 py-3 align-top">
											<span
												className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${getStatusChipClass(row.status)}`}
											>
												{row.status}
											</span>
										</td>
										<td className="px-3 py-3 text-right align-top">
											<DataTableRowActions
												row={row}
												onView={setSelectedRecord}
												onEdit={openEdit}
												onDelete={setDeleteRecord}
											/>
										</td>
									</tr>
								))}
								{visibleRows.length === 0 ? (
									<tr>
										<td
											className="text-muted-foreground px-3 py-8 text-center"
											colSpan={displayColumns.length + 2}
										>
											{persisted.enabled && persisted.query.isError
												? "Records could not be loaded."
												: search.trim() || statusFilter !== "All"
													? "No records match the current filters."
													: `No ${module.shortTitle.toLowerCase()} records are saved yet.`}
										</td>
									</tr>
								) : null}
							</tbody>
						</table>
					</RecordTableViewport>
					<div className="px-4 pb-4">
						<RecordPagination {...rowPagination} />
					</div>
				</section>

				{module.linkedPages.length > 0 ? (
					<nav aria-label="Related pages" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
						{module.linkedPages.map(link => (
							<Link
								key={link.href}
								href={link.href as Route}
								className="text-muted-foreground hover:text-foreground underline-offset-4 hover:underline"
							>
								{link.label}
							</Link>
						))}
					</nav>
				) : null}
			</div>

			<Dialog open={isFormOpen} onOpenChange={open => !persisted.busy && setIsFormOpen(open)}>
				{professionalForm ? (
					<DialogContent className="flex max-h-[92vh] w-[calc(100vw-2rem)] max-w-[calc(100vw-2rem)] grid-rows-none flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
						<DialogHeader className="from-primary/10 via-primary/5 shrink-0 flex-row items-start gap-3 border-b bg-gradient-to-r to-transparent px-6 py-5 pr-14">
							<div className="bg-primary/10 text-primary flex size-11 shrink-0 items-center justify-center rounded-lg">
								<HugeiconsIcon icon={File01Icon} className="size-6" />
							</div>
							<div className="min-w-0 space-y-1">
								<DialogTitle className="text-lg font-semibold tracking-tight">
									{formMode === "edit" ? "Edit BIR Report" : "New BIR Report"}
								</DialogTitle>
								<DialogDescription className="text-muted-foreground break-words text-sm">
									{formMode === "edit"
										? `Update report ${editingRecord?.referenceNo ?? ""} details, scope, and output status.`
										: "Capture report scope and output details for BIR compliance."}
								</DialogDescription>
								{formMode === "edit" && editingRecord ? (
									<div className="flex flex-wrap items-center gap-2 pt-1">
										<Badge variant="outline" className="font-mono text-xs">
											{editingRecord.referenceNo}
										</Badge>
										<span
											className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${getStatusChipClass(formStatus)}`}
										>
											{formStatus}
										</span>
									</div>
								) : null}
							</div>
						</DialogHeader>

						<div className="min-h-0 flex-1 space-y-6 overflow-y-auto overflow-x-hidden px-6 py-5">
							{PROFESSIONAL_FORM_SECTIONS.map(group => {
								const fieldsInGroup = module.formFields.filter(field =>
									group.fields.includes(field.key)
								)
								if (fieldsInGroup.length === 0) return null
								return (
									<section key={group.title} className="min-w-0 space-y-3">
										<div className="flex items-center gap-2">
											<HugeiconsIcon icon={group.icon} className="text-muted-foreground size-4" />
											<h3 className="text-foreground shrink-0 text-sm font-semibold">
												{group.title}
											</h3>
											<div className="bg-border h-px min-w-0 flex-1" />
										</div>
										<div className="grid min-w-0 gap-4 md:grid-cols-2">
											{fieldsInGroup.map(field => (
												<label
													key={field.key}
													className={
														field.type === "textarea"
															? "min-w-0 space-y-1.5 md:col-span-2"
															: "min-w-0 space-y-1.5"
													}
												>
													<span className="text-foreground text-sm font-medium">
														{field.label}
														{field.required ? (
															<span className="text-destructive ml-1">*</span>
														) : null}
													</span>
													{renderFieldInput({
														field,
														value: form[field.key] ?? "",
														onChange: value => updateFormField(field.key, value),
														disabled: persisted.busy,
													})}
												</label>
											))}
										</div>
									</section>
								)
							})}

							<section className="min-w-0 space-y-3">
								<div className="flex items-center gap-2">
									<HugeiconsIcon
										icon={CheckmarkCircle02Icon}
										className="text-muted-foreground size-4"
									/>
									<h3 className="text-foreground shrink-0 text-sm font-semibold">Review Status</h3>
									<div className="bg-border h-px min-w-0 flex-1" />
								</div>
								<Label className="flex-col items-start gap-1.5">
									<span className="text-foreground text-sm font-medium">Status</span>
									<Select
										value={formStatus}
										disabled={persisted.busy}
										onValueChange={value => value !== null && setFormStatus(value)}
									>
										<SelectTrigger className="w-full">
											<SelectValue placeholder="Select status" />
										</SelectTrigger>
										<SelectContent>
											{module.statusOptions.map(status => (
												<SelectItem key={status} value={status}>
													{status}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</Label>
							</section>

							{formError ? (
								<p className="text-destructive bg-destructive/10 rounded-md px-3 py-2 text-sm">
									{formError}
								</p>
							) : null}
						</div>

						<DialogFooter className="bg-muted/30 mx-0 mb-0 shrink-0 gap-2 rounded-none border-t px-6 py-4">
							<Button
								type="button"
								disabled={persisted.busy}
								variant="outline"
								onClick={() => setIsFormOpen(false)}
							>
								Cancel
							</Button>
							<Button type="button" disabled={persisted.busy} onClick={saveForm}>
								{formMode === "edit" ? "Save Changes" : "Create Report"}
							</Button>
						</DialogFooter>
					</DialogContent>
				) : (
					<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
						<DialogHeader>
							<DialogTitle>
								{formMode === "edit" ? "Edit" : "Create"} {module.shortTitle}
							</DialogTitle>
							<DialogDescription>
								{formMode === "edit"
									? `Update ${editingRecord?.referenceNo ?? module.shortTitle}.`
									: `Create a new ${module.shortTitle.toLowerCase()} record.`}
								{module.slug === "backup-disaster-recovery"
									? " Use Scheduled for planned exercises. Completion requires actual execution evidence."
									: null}
							</DialogDescription>
						</DialogHeader>
						<div className="grid gap-4 md:grid-cols-2">
							{module.formFields.map(field => (
								<label
									key={field.key}
									className={field.type === "textarea" ? "space-y-1 md:col-span-2" : "space-y-1"}
								>
									<span className="text-sm font-medium">
										{field.label}
										{field.required ? <span className="text-destructive ml-1">*</span> : null}
									</span>
									{renderFieldInput({
										field,
										value: form[field.key] ?? "",
										onChange: value => updateFormField(field.key, value),
										disabled: persisted.busy,
									})}
								</label>
							))}
							<Label className="flex-col items-start gap-1.5">
								<span className="text-sm font-medium">Status</span>
								<Select
									value={formStatus}
									disabled={persisted.busy}
									onValueChange={value => value !== null && setFormStatus(value)}
								>
									<SelectTrigger className="w-full">
										<SelectValue placeholder="Select status" />
									</SelectTrigger>
									<SelectContent>
										{module.statusOptions.map(status => (
											<SelectItem key={status} value={status}>
												{status}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</Label>
						</div>
						{formError ? <p className="text-destructive text-sm">{formError}</p> : null}
						<DialogFooter>
							<Button
								type="button"
								disabled={persisted.busy}
								variant="outline"
								onClick={() => setIsFormOpen(false)}
							>
								Cancel
							</Button>
							<Button type="button" disabled={persisted.busy} onClick={saveForm}>
								{persisted.save.isPending ? "Saving…" : `Save ${module.shortTitle}`}
							</Button>
						</DialogFooter>
					</DialogContent>
				)}
			</Dialog>

			<Dialog
				open={selectedRecord !== null}
				onOpenChange={open => !open && setSelectedRecord(null)}
			>
				<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
					<DialogHeader>
						<DialogTitle>
							{selectedRecord ? `View ${selectedRecord.referenceNo}` : `View ${module.shortTitle}`}
						</DialogTitle>
						<DialogDescription>
							Review the selected {module.shortTitle.toLowerCase()} record.
						</DialogDescription>
					</DialogHeader>
					{selectedRecord ? (
						<div className="space-y-4">
							<div className="flex flex-wrap items-center gap-2">
								<Badge variant="outline">{selectedRecord.referenceNo}</Badge>
								<span
									className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${getStatusChipClass(selectedRecord.status)}`}
								>
									{selectedRecord.status}
								</span>
							</div>
							{module.previewSections.map(section => (
								<div key={section.title} className="rounded-lg border p-4">
									<h3 className="text-sm font-semibold">{section.title}</h3>
									<div className="mt-3 grid gap-3 md:grid-cols-2">
										{section.fields.map(fieldKey => {
											const field =
												module.formFields.find(item => item.key === fieldKey) ??
												module.columns.find(item => item.key === fieldKey)
											return (
												<div key={fieldKey}>
													<div className="text-muted-foreground text-xs">
														{field?.label ?? fieldKey}
													</div>
													<div className="font-medium">
														{formatCellValue(selectedRecord[fieldKey])}
													</div>
												</div>
											)
										})}
									</div>
								</div>
							))}
						</div>
					) : null}
					<DialogFooter>
						<Button type="button" variant="outline" onClick={() => setSelectedRecord(null)}>
							Close
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<Dialog
				open={deleteRecord !== null}
				onOpenChange={open => !persisted.busy && !open && setDeleteRecord(null)}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Delete {module.shortTitle}</DialogTitle>
						<DialogDescription>
							This removes {deleteRecord?.referenceNo ?? "the selected record"} from this workspace
							{persisted.enabled ? " permanently." : " view."}
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button
							type="button"
							disabled={persisted.busy}
							variant="outline"
							onClick={() => setDeleteRecord(null)}
						>
							Cancel
						</Button>
						<Button
							type="button"
							disabled={persisted.busy}
							variant="destructive"
							onClick={confirmDelete}
						>
							Delete
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{ocrDocumentType ? (
				<SourceDocumentOcrDialog
					type={ocrDocumentType}
					open={isOcrOpen}
					onOpenChange={setIsOcrOpen}
					onApply={applyOcrResult}
				/>
			) : null}
		</PsmsModulePage>
	)
}
