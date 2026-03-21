"use client"

import { useState } from "react"
import { format } from "date-fns"
import { Calendar03Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { cn } from "@/core/lib/utils"
import { Button } from "@/core/components/ui/button"
import { Calendar } from "@/core/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/core/components/ui/popover"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"

import {
	DISPOSITION_OPTIONS,
	SOURCE_PROCESS_OPTIONS,
	WASTE_TYPE_OPTIONS,
	formatCurrency,
	formatDate,
} from "./waste-material-report-wmr-utils"
import type { WmrBasicForm } from "./waste-material-report-wmr-types"

// ─── Shared text input class ───────────────────────────────────────────────────
const fieldCls =
	"w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 " +
	"placeholder:text-gray-400 " +
	"focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1 " +
	"dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:placeholder:text-gray-500"

const labelCls = "mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300"

// ─── Date Picker ───────────────────────────────────────────────────────────────
function DatePicker({
	value,
	onChange,
	placeholder = "Pick a date",
}: {
	value: string
	onChange: (value: string) => void
	placeholder?: string
}) {
	const [open, setOpen] = useState(false)
	const selected = value ? new Date(value) : undefined

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger>
				<Button
					type="button"
					variant="outline"
					className={cn(
						"w-full justify-start border-gray-300 bg-white text-left text-sm font-normal text-gray-900",
						!value && "text-gray-400",
						"dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:hover:bg-gray-800",
						!value && "dark:text-gray-500",
					)}
				>
					<HugeiconsIcon icon={Calendar03Icon} className="mr-2 size-4 shrink-0 opacity-70" />
					{value ? format(new Date(value), "MMM dd, yyyy") : placeholder}
				</Button>
			</PopoverTrigger>
			<PopoverContent
				className="w-auto p-0 dark:border-gray-700 dark:bg-gray-900"
				align="start"
			>
				<Calendar
					mode="single"
					selected={selected}
					onSelect={date => {
						onChange(date ? format(date, "yyyy-MM-dd") : "")
						setOpen(false)
					}}
					initialFocus
				/>
			</PopoverContent>
		</Popover>
	)
}

// ─── Shadcn Select wrapper ─────────────────────────────────────────────────────
function FieldSelect({
	value,
	onValueChange,
	placeholder,
	options,
}: {
	value: string
	onValueChange: (value: string) => void
	placeholder: string
	options: readonly string[] | Array<{ value: string; label: string }>
}) {
	const normalizedOptions = options.map(option =>
		typeof option === "string" ? { value: option, label: option } : option
	)

	return (
		<Select value={value} onValueChange={val => val !== null && onValueChange(val)}>
			<SelectTrigger
				className={cn(
					"w-full border-gray-300 bg-white text-sm text-gray-900",
					"dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100",
					!value && "text-gray-400 dark:text-gray-500",
				)}
			>
				<SelectValue>
					<span>{value || placeholder}</span>
				</SelectValue>
			</SelectTrigger>
			<SelectContent className="dark:border-gray-700 dark:bg-gray-900">
				{normalizedOptions.map(opt => (
					<SelectItem
						key={opt.value}
						value={opt.value}
						className="text-gray-900 dark:text-gray-100 dark:focus:bg-gray-800"
					>
						{opt.label}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	)
}

// ─── Create Form ───────────────────────────────────────────────────────────────
type WmrCreateFormProps = {
	wmrNo: string
	onRefreshWmrNo: () => void
	form: WmrBasicForm
	onFieldChange: <K extends keyof WmrBasicForm>(field: K, value: WmrBasicForm[K]) => void
	requestReferenceOptions?: Array<{ id: string; label: string }>
	selectedRequestReferenceId?: string
	onSelectRequestReference?: (id: string) => void
}

export function WastematerialReportWmrCreateForm({
	wmrNo,
	onRefreshWmrNo,
	form,
	onFieldChange,
	requestReferenceOptions = [],
	selectedRequestReferenceId = "",
	onSelectRequestReference,
}: WmrCreateFormProps) {
	return (
		<div className="space-y-4">
			{/* ── Auto-generated WMR number ── */}
			<div className="rounded-md border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-800/60 dark:bg-emerald-950/30">
				<div className="flex items-center justify-between gap-3">
					<div>
						<p className="text-xs font-medium text-muted-foreground dark:text-gray-400">
							Auto-Generated WMR Number
						</p>
						<p className="mt-0.5 text-2xl font-semibold text-slate-700 dark:text-gray-100">
							{wmrNo}
						</p>
					</div>
					<button
						type="button"
						onClick={onRefreshWmrNo}
						className="rounded-md border border-input bg-white px-3 py-1.5 text-xs font-medium hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
					>
						Refresh
					</button>
				</div>
			</div>

			{requestReferenceOptions.length > 0 && (
				<fieldset className="space-y-3 rounded-md border border-border/60 p-4 dark:border-gray-700/60">
					<legend className="px-1 text-xs font-semibold text-muted-foreground dark:text-gray-400">
						Reference End User Request
					</legend>
					<div>
						<label className={labelCls}>Select Submitted End User Request</label>
						<FieldSelect
							value={selectedRequestReferenceId}
							onValueChange={val => onSelectRequestReference?.(val)}
							placeholder="Select request to auto-fill WMR form"
							options={requestReferenceOptions.map(option => ({
								value: option.id,
								label: option.label,
							}))}
						/>
						{selectedRequestReferenceId ? (
							<p className="mt-1 text-xs text-muted-foreground">
								{
									requestReferenceOptions.find(option => option.id === selectedRequestReferenceId)
										?.label
								}
							</p>
						) : null}
					</div>
				</fieldset>
			)}

			{/* ── Section 1: Report Information ── */}
			<fieldset className="space-y-3 rounded-md border border-border/60 p-4 dark:border-gray-700/60">
				<legend className="px-1 text-xs font-semibold text-muted-foreground dark:text-gray-400">
					Report Information
				</legend>

				<div className="grid gap-3 sm:grid-cols-2">
					<div>
						<label className={labelCls}>
							Name of School Storage <span className="text-rose-500">*</span>
						</label>
						<input
							value={form.schoolStorageName}
							onChange={e => onFieldChange("schoolStorageName", e.target.value)}
							placeholder="Name of School Storage"
							className={fieldCls}
						/>
					</div>
					<div>
						<label className={labelCls}>
							Report Date <span className="text-rose-500">*</span>
						</label>
						<DatePicker
							value={form.reportDate}
							onChange={val => onFieldChange("reportDate", val)}
							placeholder="Select report date"
						/>
					</div>
				</div>

				<div className="grid gap-3 sm:grid-cols-2">
					<div>
						<label className={labelCls}>
							Source Process <span className="text-rose-500">*</span>
						</label>
						<FieldSelect
							value={form.sourceProcess}
							onValueChange={val => onFieldChange("sourceProcess", val)}
							placeholder="Select source process"
							options={SOURCE_PROCESS_OPTIONS}
						/>
					</div>
					<div>
						<label className={labelCls}>
							Waste Type <span className="text-rose-500">*</span>
						</label>
						<FieldSelect
							value={form.wasteType}
							onValueChange={val => onFieldChange("wasteType", val)}
							placeholder="Select waste type"
							options={WASTE_TYPE_OPTIONS}
						/>
					</div>
				</div>
			</fieldset>

			{/* ── Section 2: Item Details ── */}
			<fieldset className="space-y-3 rounded-md border border-border/60 p-4 dark:border-gray-700/60">
				<legend className="px-1 text-xs font-semibold text-muted-foreground dark:text-gray-400">
					Item Details
				</legend>

				<div>
					<label className={labelCls}>
						Item <span className="text-rose-500">*</span>
					</label>
					<input
						value={form.item}
						onChange={e => onFieldChange("item", e.target.value)}
						placeholder="Item name or description"
						className={fieldCls}
					/>
				</div>

				<div>
					<label className={labelCls}>Description</label>
					<textarea
						value={form.description}
						onChange={e => onFieldChange("description", e.target.value)}
						placeholder="Detailed description of the waste material"
						rows={3}
						className={fieldCls}
					/>
				</div>

				<div className="grid gap-3 sm:grid-cols-2">
					<div>
						<label className={labelCls}>
							Quantity <span className="text-rose-500">*</span>
						</label>
						<input
							type="number"
							min={0}
							step="0.01"
							value={form.quantity}
							onChange={e => onFieldChange("quantity", e.target.value)}
							placeholder="0.00"
							className={fieldCls}
						/>
					</div>
					<div>
						<label className={labelCls}>
							Assessed Value <span className="text-rose-500">*</span>
						</label>
						<input
							type="number"
							min={0}
							step="0.01"
							value={form.assessedValue}
							onChange={e => onFieldChange("assessedValue", e.target.value)}
							placeholder="0.00"
							className={fieldCls}
						/>
					</div>
				</div>

				<div className="grid gap-3 sm:grid-cols-2">
					<div>
						<label className={labelCls}>
							Disposition <span className="text-rose-500">*</span>
						</label>
						<FieldSelect
							value={form.disposition}
							onValueChange={val => onFieldChange("disposition", val)}
							placeholder="Select disposition"
							options={DISPOSITION_OPTIONS}
						/>
					</div>
					<div>
						<label className={labelCls}>Reference Document</label>
						<input
							value={form.referenceDoc}
							onChange={e => onFieldChange("referenceDoc", e.target.value)}
							placeholder="e.g. IAR-2026-001"
							className={fieldCls}
						/>
					</div>
				</div>
			</fieldset>

			{/* ── Section 3: Sale / Receipt Details ── */}
			<fieldset className="space-y-3 rounded-md border border-border/60 p-4 dark:border-gray-700/60">
				<legend className="px-1 text-xs font-semibold text-muted-foreground dark:text-gray-400">
					Sale / Receipt Details
				</legend>

				<div className="grid gap-3 sm:grid-cols-2">
					<div>
						<label className={labelCls}>Record of Sales</label>
						<input
							value={form.recordOfSales}
							onChange={e => onFieldChange("recordOfSales", e.target.value)}
							placeholder="Record of sales reference"
							className={fieldCls}
						/>
					</div>
					<div>
						<label className={labelCls}>Official Receipt No.</label>
						<input
							value={form.officialReceiptNo}
							onChange={e => onFieldChange("officialReceiptNo", e.target.value)}
							placeholder="OR No."
							className={fieldCls}
						/>
					</div>
				</div>

				<div className="grid gap-3 sm:grid-cols-2">
					<div>
						<label className={labelCls}>Sale Date</label>
						<DatePicker
							value={form.saleDate}
							onChange={val => onFieldChange("saleDate", val)}
							placeholder="Select sale date"
						/>
					</div>
					<div>
						<label className={labelCls}>Amount</label>
						<input
							type="number"
							min={0}
							step="0.01"
							value={form.amount}
							onChange={e => onFieldChange("amount", e.target.value)}
							placeholder="0.00"
							className={fieldCls}
						/>
					</div>
				</div>
			</fieldset>
		</div>
	)
}

// ─── Document Preview ──────────────────────────────────────────────────────────
type WmrDocumentPreviewProps = {
	wmrNo: string
	form: WmrBasicForm
}

export function WastematerialReportWmrDocumentPreview({ wmrNo, form }: WmrDocumentPreviewProps) {
	const rows: { label: string; value: string }[] = [
		{ label: "Name of School Storage", value: form.schoolStorageName || "-" },
		{ label: "Report Date", value: formatDate(form.reportDate) },
		{ label: "Source Process", value: form.sourceProcess || "-" },
		{ label: "Waste Type", value: form.wasteType || "-" },
		{ label: "Item", value: form.item || "-" },
		{ label: "Description", value: form.description || "-" },
		{ label: "Quantity", value: form.quantity || "-" },
		{
			label: "Assessed Value",
			value: form.assessedValue ? formatCurrency(Number(form.assessedValue)) : "-",
		},
		{ label: "Disposition", value: form.disposition || "-" },
		{ label: "Reference Document", value: form.referenceDoc || "-" },
		{ label: "Record of Sales", value: form.recordOfSales || "-" },
		{ label: "Official Receipt No.", value: form.officialReceiptNo || "-" },
		{ label: "Sale Date", value: formatDate(form.saleDate) },
		{
			label: "Amount",
			value: form.amount ? formatCurrency(Number(form.amount)) : "-",
		},
	]

	return (
		<div className="rounded-md border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-gray-900">
			<h4 className="mb-1 text-center text-xl font-bold tracking-widest text-gray-900 dark:text-gray-100">
				WASTE MATERIAL REPORT
			</h4>
			<p className="mb-4 text-center text-xs font-semibold tracking-wide text-gray-500 dark:text-gray-400">
				(WMR)
			</p>

			<div className="mb-4 grid gap-2 rounded border border-gray-200 p-3 text-xs dark:border-gray-700 sm:grid-cols-2">
				<p className="text-gray-700 dark:text-gray-300">
					<span className="font-semibold">Document No:</span> {wmrNo}
				</p>
				<p className="text-gray-700 dark:text-gray-300">
					<span className="font-semibold">Prepared Date:</span>{" "}
					{new Date().toLocaleDateString("en-PH")}
				</p>
			</div>

			<div className="overflow-x-auto">
				<table className="min-w-full border-collapse text-xs">
					<thead>
						<tr>
							<th className="border border-gray-200 bg-gray-50 p-2 text-left font-semibold text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300">
								Field
							</th>
							<th className="border border-gray-200 bg-gray-50 p-2 text-left font-semibold text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300">
								Value
							</th>
						</tr>
					</thead>
					<tbody>
						{rows.map(row => (
							<tr key={row.label} className="even:bg-gray-50 dark:even:bg-gray-800/40">
								<td className="border border-gray-200 p-2 font-medium text-gray-800 dark:border-gray-700 dark:text-gray-200">
									{row.label}
								</td>
								<td className="border border-gray-200 p-2 text-muted-foreground dark:border-gray-700 dark:text-gray-400">
									{row.value}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</div>
	)
}
