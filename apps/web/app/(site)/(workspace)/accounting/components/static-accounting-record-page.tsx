"use client"

import { useMemo, useState } from "react"
import type { Route } from "next"
import Link from "next/link"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	Search01Icon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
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
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"

type FormState = Record<string, string>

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

function formatMetricValue(value: number, format?: "number" | "currency") {
	if (format === "currency") return formatCurrency(value)
	return formatNumber(value)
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
}: {
	field: AccountingModuleField
	value: string
	onChange: (value: string) => void
}) {
	const inputClassName =
		"border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring flex min-h-10 w-full rounded-md border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"

	if (field.type === "textarea") {
		return (
			<Textarea
				value={value}
				onChange={event => onChange(event.target.value)}
				placeholder={field.placeholder}
				className="min-h-24"
			/>
		)
	}

	if (field.options?.length) {
		return (
			<select
				value={value}
				onChange={event => onChange(event.target.value)}
				className={inputClassName}
			>
				<option value="">Select {field.label}</option>
				{field.options.map(option => (
					<option key={option} value={option}>
						{option}
					</option>
				))}
			</select>
		)
	}

	return (
		<Input
			type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
			value={value}
			onChange={event => onChange(event.target.value)}
			placeholder={field.placeholder}
		/>
	)
}

export function StaticAccountingRecordPage({ module }: { module: AccountingModuleDefinition }) {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [rows, setRows] = useState<AccountingModuleRecord[]>(() =>
		module.defaultRows.map(row => ({ ...row }))
	)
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

	const metricValues = useMemo(
		() =>
			module.metrics.slice(0, 4).map(metric => {
				if (metric.kind === "sum" && metric.field) {
					const field = metric.field
					const value = rows.reduce((total, row) => total + parseNumeric(row[field]), 0)
					return { ...metric, value }
				}

				if (metric.kind === "status" && metric.statuses) {
					const allowed = new Set(metric.statuses.map(status => status.toLowerCase()))
					const value = rows.filter(row => allowed.has(row.status.toLowerCase())).length
					return { ...metric, value }
				}

				return { ...metric, value: rows.length }
			}),
		[module.metrics, rows]
	)

	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby POS + Accounting", href: "/accounting" },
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

	function saveForm() {
		const missingField = module.formFields.find(field => field.required && !form[field.key]?.trim())
		if (missingField) {
			setFormError(`${missingField.label} is required.`)
			return
		}

		if (formMode === "edit" && editingRecord) {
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

	function confirmDelete() {
		if (!deleteRecord) return
		setRows(current => current.filter(row => row.id !== deleteRecord.id))
		toast.success(`${deleteRecord.referenceNo} deleted.`)
		setDeleteRecord(null)
	}

	if (isPending) {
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
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="default">{module.category}</Badge>
					<Badge variant="outline">{rows.length} records</Badge>
				</div>
			}
		>
			<div className="space-y-4">
				<div className="grid gap-3 md:grid-cols-4">
					{metricValues.map((metric, index) => (
						<ModuleMetricCard
							key={metric.label}
							label={metric.label}
							value={formatMetricValue(metric.value, metric.format)}
							icon={
								<HugeiconsIcon
									icon={
										index === 0
											? File01Icon
											: index === 1
												? CheckmarkCircle02Icon
												: TimeQuarterPassIcon
									}
									className="size-5"
								/>
							}
						/>
					))}
				</div>

				<div className="bg-card rounded-lg border p-4">
					<div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
						<div className="flex flex-wrap gap-2">
							{["All", ...module.statusTabs.map(tab => tab.value)].map(status => (
								<Button
									key={status}
									type="button"
									variant={statusFilter === status ? "default" : "outline"}
									size="sm"
									onClick={() => setStatusFilter(status)}
								>
									{status}
								</Button>
							))}
						</div>
						<div className="flex flex-col gap-2 md:flex-row md:items-center">
							<div className="relative w-full md:w-80">
								<HugeiconsIcon
									icon={Search01Icon}
									className="text-muted-foreground absolute top-2.5 left-3 size-4"
								/>
								<Input
									value={search}
									onChange={event => setSearch(event.target.value)}
									placeholder={`Search ${module.shortTitle.toLowerCase()} records`}
									className="pl-9"
								/>
							</div>
							<Button type="button" onClick={openCreate}>
								Add {module.shortTitle}
							</Button>
						</div>
					</div>

					<div className="mt-4 overflow-x-auto">
						<table className="w-full min-w-[960px] text-sm">
							<thead>
								<tr className="bg-muted/60 border-b text-left">
									{module.columns.map(column => (
										<th key={column.key} className="px-3 py-2 font-semibold">
											{column.label}
										</th>
									))}
									<th className="px-3 py-2 font-semibold">Status</th>
									<th className="px-3 py-2 text-right font-semibold">Actions</th>
								</tr>
							</thead>
							<tbody>
								{visibleRows.map(row => (
									<tr key={row.id} className="border-b last:border-0">
										{module.columns.map(column => (
											<td key={column.key} className="px-3 py-3 align-top">
												<div className="font-medium">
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
											colSpan={module.columns.length + 2}
										>
											No records match the current filters.
										</td>
									</tr>
								) : null}
							</tbody>
						</table>
					</div>
				</div>

				{module.linkedPages.length > 0 ? (
					<div className="bg-card rounded-lg border p-4">
						<h3 className="text-sm font-semibold">Linked Pages</h3>
						<div className="mt-3 grid gap-2 md:grid-cols-2">
							{module.linkedPages.map(link => (
								<Link
									key={link.href}
									href={link.href as Route}
									className="hover:bg-muted/60 rounded-md border p-3 text-sm transition"
								>
									<div className="font-medium">{link.label}</div>
									{link.note ? (
										<div className="text-muted-foreground mt-1 text-xs">{link.note}</div>
									) : null}
								</Link>
							))}
						</div>
					</div>
				) : null}
			</div>

			<Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
				<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
					<DialogHeader>
						<DialogTitle>
							{formMode === "edit" ? "Edit" : "Add"} {module.shortTitle}
						</DialogTitle>
						<DialogDescription>
							{formMode === "edit"
								? `Update ${editingRecord?.referenceNo ?? module.shortTitle}.`
								: `Create a new ${module.shortTitle.toLowerCase()} record.`}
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
								})}
							</label>
						))}
						<label className="space-y-1">
							<span className="text-sm font-medium">Status</span>
							<select
								value={formStatus}
								onChange={event => setFormStatus(event.target.value)}
								className="border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring flex min-h-10 w-full rounded-md border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
							>
								{module.statusOptions.map(status => (
									<option key={status} value={status}>
										{status}
									</option>
								))}
							</select>
						</label>
					</div>
					{formError ? <p className="text-destructive text-sm">{formError}</p> : null}
					<DialogFooter>
						<Button type="button" variant="outline" onClick={() => setIsFormOpen(false)}>
							Cancel
						</Button>
						<Button type="button" onClick={saveForm}>
							Save {module.shortTitle}
						</Button>
					</DialogFooter>
				</DialogContent>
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

			<Dialog open={deleteRecord !== null} onOpenChange={open => !open && setDeleteRecord(null)}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Delete {module.shortTitle}</DialogTitle>
						<DialogDescription>
							This removes {deleteRecord?.referenceNo ?? "the selected record"} from this workspace
							view.
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button type="button" variant="outline" onClick={() => setDeleteRecord(null)}>
							Cancel
						</Button>
						<Button type="button" variant="destructive" onClick={confirmDelete}>
							Delete
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
