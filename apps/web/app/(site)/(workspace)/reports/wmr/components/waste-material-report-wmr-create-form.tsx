"use client"

import { useState } from "react"
import { Calendar03Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { format } from "date-fns"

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
import { cn } from "@/core/lib/utils"

import type { WmrBasicForm } from "./waste-material-report-wmr-types"
import {
	DISPOSITION_OPTIONS,
	formatCurrency,
	formatDate,
	SOURCE_PROCESS_OPTIONS,
	WASTE_TYPE_OPTIONS,
} from "./waste-material-report-wmr-utils"

// ─── Shared text input class ───────────────────────────────────────────────────
const fieldCls =
	"w-full rounded-md border border-gray-300 dark:border-border bg-background px-3 py-2 text-sm text-gray-900 dark:text-foreground " +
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
						"bg-background dark:border-border dark:text-foreground w-full justify-start border-gray-300 text-left text-sm font-normal text-gray-900",
						!value && "text-gray-400",
						"dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:hover:bg-gray-800",
						!value && "dark:text-gray-500"
					)}
				>
					<HugeiconsIcon icon={Calendar03Icon} className="mr-2 size-4 shrink-0 opacity-70" />
					{value ? format(new Date(value), "MMM dd, yyyy") : placeholder}
				</Button>
			</PopoverTrigger>
			<PopoverContent className="w-auto p-0 dark:border-gray-700 dark:bg-gray-900" align="start">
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
					"bg-background dark:border-border dark:text-foreground w-full border-gray-300 text-sm text-gray-900",
					"dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100",
					!value && "text-gray-400 dark:text-gray-500"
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
						<p className="text-muted-foreground text-xs font-medium dark:text-gray-400">
							Auto-Generated WMR Number
						</p>
						<p className="mt-0.5 text-2xl font-semibold text-slate-700 dark:text-gray-100">
							{wmrNo}
						</p>
					</div>
					<button
						type="button"
						onClick={onRefreshWmrNo}
						className="border-input bg-background rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
					>
						Refresh
					</button>
				</div>
			</div>

			{requestReferenceOptions.length > 0 && (
				<fieldset className="border-border/60 space-y-3 rounded-md border p-4 dark:border-gray-700/60">
					<legend className="text-muted-foreground px-1 text-xs font-semibold dark:text-gray-400">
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
							<p className="text-muted-foreground mt-1 text-xs">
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
			<fieldset className="border-border/60 space-y-3 rounded-md border p-4 dark:border-gray-700/60">
				<legend className="text-muted-foreground px-1 text-xs font-semibold dark:text-gray-400">
					Report Information
				</legend>

				<div className="grid gap-3 sm:grid-cols-2">
					<div>
						<label className={labelCls}>
							Name of School Storage <span className="text-rose-500 dark:text-rose-400">*</span>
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
							Report Date <span className="text-rose-500 dark:text-rose-400">*</span>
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
							Source Process <span className="text-rose-500 dark:text-rose-400">*</span>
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
							Waste Type <span className="text-rose-500 dark:text-rose-400">*</span>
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
			<fieldset className="border-border/60 space-y-3 rounded-md border p-4 dark:border-gray-700/60">
				<legend className="text-muted-foreground px-1 text-xs font-semibold dark:text-gray-400">
					Item Details
				</legend>

				<div>
					<label className={labelCls}>
						Item <span className="text-rose-500 dark:text-rose-400">*</span>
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
							Quantity <span className="text-rose-500 dark:text-rose-400">*</span>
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
							Assessed Value <span className="text-rose-500 dark:text-rose-400">*</span>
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
							Disposition <span className="text-rose-500 dark:text-rose-400">*</span>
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
			<fieldset className="border-border/60 space-y-3 rounded-md border p-4 dark:border-gray-700/60">
				<legend className="text-muted-foreground px-1 text-xs font-semibold dark:text-gray-400">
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
	const lines = Array.from({ length: 20 }, (_, i) => {
		if (i !== 0) {
			return {
				index: i + 1,
				item: "",
				quantity: "",
				unit: "",
				description: "",
				officialReceiptNo: "",
				saleDate: "",
				amount: "",
			}
		}
		return {
			index: 1,
			item: form.item || "",
			quantity: form.quantity || "",
			unit: "",
			description: form.description || "",
			officialReceiptNo: form.officialReceiptNo || "",
			saleDate: form.saleDate ? formatDate(form.saleDate) : "",
			amount: form.amount ? formatCurrency(Number(form.amount)) : "",
		}
	})

	return (
		<div className="bg-background rounded-md border border-gray-300 p-5 font-serif text-[11px] text-black shadow-sm dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100">
			<div className="mb-2 flex items-start justify-between">
				<div />
				<p className="text-xs italic">Appendix 65</p>
			</div>
			<h4 className="mb-2 text-center text-2xl font-bold tracking-wide">WASTE MATERIALS REPORT</h4>

			<div className="mb-1 grid grid-cols-[auto,1fr,auto,1fr] items-center gap-x-2 text-[12px]">
				<span className="font-semibold">Entity Name :</span>
				<span className="border-b border-black px-1 pb-0.5 font-semibold uppercase">
					Quanby Computerized Accounting System
				</span>
				<span className="font-semibold">Fund Cluster:</span>
				<span className="border-b border-black px-1 pb-0.5">{form.referenceDoc || "101-1"}</span>
			</div>
			<div className="mb-2 grid grid-cols-[auto,1fr,auto,1fr] items-center gap-x-2 text-[12px]">
				<span>Place of Storage :</span>
				<span className="border-b border-black px-1 pb-0.5">{form.schoolStorageName || "-"}</span>
				<span>Date :</span>
				<span className="border-b border-black px-1 pb-0.5">{formatDate(form.reportDate)}</span>
			</div>

			<table className="mb-2 w-full border-collapse border border-black text-[11px]">
				<thead>
					<tr>
						<th
							colSpan={7}
							className="border border-black px-2 py-1 text-left text-[12px] font-bold"
						>
							ITEMS FOR DISPOSAL
						</th>
					</tr>
					<tr>
						<th rowSpan={2} className="border border-black px-1 py-1 text-center font-bold">
							Item
						</th>
						<th rowSpan={2} className="border border-black px-1 py-1 text-center font-bold">
							Quantity
						</th>
						<th rowSpan={2} className="border border-black px-1 py-1 text-center font-bold">
							Unit
						</th>
						<th rowSpan={2} className="border border-black px-2 py-1 text-center font-bold">
							Description
						</th>
						<th colSpan={3} className="border border-black px-2 py-1 text-center font-bold">
							Record of Sales
							<br />
							Official Receipt
						</th>
					</tr>
					<tr>
						<th className="border border-black px-1 py-1 text-center font-bold">No.</th>
						<th className="border border-black px-1 py-1 text-center font-bold">Date</th>
						<th className="border border-black px-1 py-1 text-center font-bold">Amount</th>
					</tr>
				</thead>
				<tbody>
					{lines.map(line => (
						<tr key={`wmr-line-${line.index}`}>
							<td className="border border-black px-1 py-0.5 text-center">{line.index}</td>
							<td className="border border-black px-1 py-0.5 text-center">{line.quantity}</td>
							<td className="border border-black px-1 py-0.5 text-center">{line.unit}</td>
							<td className="border border-black px-2 py-0.5">{line.description || line.item}</td>
							<td className="border border-black px-1 py-0.5 text-center">
								{line.officialReceiptNo}
							</td>
							<td className="border border-black px-1 py-0.5 text-center">{line.saleDate}</td>
							<td className="border border-black px-1 py-0.5 text-right">{line.amount}</td>
						</tr>
					))}
					<tr>
						<td colSpan={4} className="border border-black px-2 py-1 text-center font-bold">
							TOTAL
						</td>
						<td className="border border-black px-1 py-1" />
						<td className="border border-black px-1 py-1" />
						<td className="border border-black px-2 py-1 text-right font-bold">
							{form.amount ? formatCurrency(Number(form.amount)) : ""}
						</td>
					</tr>
				</tbody>
			</table>

			<div className="border border-black">
				<div className="border-b border-black px-2 py-1 text-[12px]">Certified Correct :</div>
				<div className="grid grid-cols-2 border-b border-black">
					<div className="border-r border-black px-2 py-3 text-center">
						<div className="mt-7 border-t border-black pt-1 text-[12px]">
							Signature over Printed Name of Supply and/or Property Custodian
						</div>
					</div>
					<div className="px-2 py-3 text-center">
						<div className="mt-7 border-t border-black pt-1 text-[12px]">
							Signature over Printed Name of Head of Agency/Entity or his/her Authorized
							Representative
						</div>
					</div>
				</div>

				<div className="border-b border-black px-2 py-1 text-center text-[12px] font-bold">
					CERTIFICATE OF INSPECTION
				</div>
				<div className="border-b border-black px-2 py-2 text-[12px]">
					I hereby certify that the property enumerated above was disposed of as follows:
					<div className="mt-2 space-y-1 pl-9">
						<p>Item ________ Destroyed</p>
						<p>Item ________ Sold at private sale</p>
						<p>Item ________ Sold at public auction</p>
						<p>Item ________ Transferred without cost to ________________________</p>
					</div>
				</div>
				<div className="grid grid-cols-2">
					<div className="border-r border-black px-2 py-2 text-[12px]">
						<p>Certified Correct:</p>
						<div className="mt-8 border-t border-black" />
					</div>
					<div className="px-2 py-2 text-[12px]">
						<p>Witness to Disposal:</p>
						<div className="mt-8 border-t border-black" />
					</div>
				</div>
			</div>

			<p className="mt-2 text-[10px] text-gray-600 dark:text-gray-400">WMR No: {wmrNo}</p>
		</div>
	)
}
