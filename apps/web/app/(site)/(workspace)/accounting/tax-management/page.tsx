"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import {
	BookmarkCheck01Icon,
	Calendar03Icon,
	CheckmarkCircle02Icon,
	File01Icon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { format } from "date-fns"

import type { AppCapability } from "@repo/contracts"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { Calendar } from "@/core/components/ui/calendar"
import { Input } from "@/core/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/core/components/ui/popover"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { Textarea } from "@/core/components/ui/textarea"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

// ─── Types ────────────────────────────────────────────────────────────────────

export type TaxType =
	| "Withholding Tax"
	| "VAT"
	| "Income Tax"
	| "Expanded Withholding"
	| "Documentary Stamp"
	| "Other"

export type TaxSource = "Accounts Payable" | "Accounts Receivable" | "Payroll" | "Manual"

// Mirrors the `clients` DB table (business_permit_id, business_name, business_category)
export type TaxClient = {
	id: string
	businessPermitId: string
	businessName: string
	businessCategory: string
}

export type TaxRecord = {
	id: string
	referenceNo: string
	taxType: TaxType
	source: TaxSource
	taxableAmount: string
	taxRate: string
	taxAmount: string
	period: string
	dueDate: string
	status: "Draft" | "For Review" | "Validated" | "Filed" | "Voided"
	linkedReference: string
	clientId: string
	clientName: string
	notes: string
	hasError: boolean
	errorNote: string
}

export type TaxScheduleTemplate = {
	id: string
	templateCode: string
	templateName: string
	taxType: TaxType
	taxRate: string
	applicableTo: TaxSource[]
	description: string
	status: "Active" | "Inactive"
}

type TaxStatusFilter =
	| "All"
	| "Draft"
	| "For Review"
	| "Validated"
	| "Filed"
	| "Voided"
	| "With Errors"

type ActiveTab = "records" | "templates"

type TaxRecordDraft = {
	taxType: TaxType
	source: TaxSource
	taxableAmount: string
	taxRate: string
	period: string
	dueDate: string
	linkedReference: string
	clientId: string
	clientName: string
	notes: string
}

type TaxTemplateDraft = {
	templateCode: string
	templateName: string
	taxType: TaxType
	taxRate: string
	applicableTo: TaxSource[]
	description: string
	status: "Active" | "Inactive"
}

// ─── Constants ────────────────────────────────────────────────────────────────

const TAX_TYPES: TaxType[] = [
	"Withholding Tax",
	"VAT",
	"Income Tax",
	"Expanded Withholding",
	"Documentary Stamp",
	"Other",
]

const TAX_SOURCES: TaxSource[] = ["Accounts Payable", "Accounts Receivable", "Payroll", "Manual"]

// ─── Default data ─────────────────────────────────────────────────────────────

// Seeded client list — mirrors the `clients` DB table
export const DEFAULT_TAX_CLIENTS: TaxClient[] = [
	{
		id: "client-001",
		businessPermitId: "BP-2026-00101",
		businessName: "Apex Office Solutions, Inc.",
		businessCategory: "Supplies & Equipment",
	},
	{
		id: "client-002",
		businessPermitId: "BP-2026-00204",
		businessName: "Reyes & Associates Law Firm",
		businessCategory: "Professional Services",
	},
	{
		id: "client-003",
		businessPermitId: "BP-2026-00317",
		businessName: "TechCore Systems Corporation",
		businessCategory: "IT Services",
	},
	{
		id: "client-004",
		businessPermitId: "BP-2026-00089",
		businessName: "Employee Services Fund",
		businessCategory: "Government / Payroll",
	},
	{
		id: "client-005",
		businessPermitId: "BP-2026-00455",
		businessName: "Metro Building Maintenance Co.",
		businessCategory: "Facilities & Maintenance",
	},
]

export const DEFAULT_TAX_TEMPLATES: TaxScheduleTemplate[] = [
	{
		id: "tpl-001",
		templateCode: "TPL-EWT-001",
		templateName: "Expanded Withholding – Professionals",
		taxType: "Expanded Withholding",
		taxRate: "15",
		applicableTo: ["Accounts Payable", "Manual"],
		description: "15% EWT on professional fees paid to individuals not registering as employees.",
		status: "Active",
	},
	{
		id: "tpl-002",
		templateCode: "TPL-EWT-002",
		templateName: "Expanded Withholding – Suppliers (2%)",
		taxType: "Expanded Withholding",
		taxRate: "2",
		applicableTo: ["Accounts Payable"],
		description: "2% EWT on purchases of goods from suppliers.",
		status: "Active",
	},
	{
		id: "tpl-003",
		templateCode: "TPL-VAT-001",
		templateName: "VAT – Standard Rate",
		taxType: "VAT",
		taxRate: "12",
		applicableTo: ["Accounts Payable", "Accounts Receivable"],
		description: "Standard 12% value-added tax applicable to taxable transactions.",
		status: "Active",
	},
	{
		id: "tpl-004",
		templateCode: "TPL-WT-PAY",
		templateName: "Withholding Tax – Compensation",
		taxType: "Withholding Tax",
		taxRate: "0",
		applicableTo: ["Payroll"],
		description:
			"Graduated withholding tax on compensation per BIR Table. Rate determined by bracket.",
		status: "Active",
	},
	{
		id: "tpl-005",
		templateCode: "TPL-DST-001",
		templateName: "Documentary Stamp – Loan Documents",
		taxType: "Documentary Stamp",
		taxRate: "0.5",
		applicableTo: ["Manual"],
		description: "DST of P1 for every P200 of the face value of loan or credit instruments.",
		status: "Active",
	},
]

export const DEFAULT_TAX_RECORDS: TaxRecord[] = [
	{
		id: "tax-001",
		referenceNo: "TAX-2026-0001",
		taxType: "Expanded Withholding",
		source: "Accounts Payable",
		taxableAmount: "PHP 50,000.00",
		taxRate: "2",
		taxAmount: "PHP 1,000.00",
		period: "Mar 2026",
		dueDate: "04/10/2026",
		status: "Validated",
		linkedReference: "JE-2026-0002",
		clientId: "client-001",
		clientName: "Apex Office Solutions, Inc.",
		notes:
			"EWT on purchase of office supplies. Linked to JE-2026-0002 (Acquisition of office furniture/supplies via AP).",
		hasError: false,
		errorNote: "",
	},
	{
		id: "tax-002",
		referenceNo: "TAX-2026-0002",
		taxType: "Expanded Withholding",
		source: "Accounts Payable",
		taxableAmount: "PHP 80,000.00",
		taxRate: "15",
		taxAmount: "PHP 12,000.00",
		period: "Mar 2026",
		dueDate: "04/10/2026",
		status: "For Review",
		linkedReference: "JE-2026-0004",
		clientId: "client-002",
		clientName: "Reyes & Associates Law Firm",
		notes:
			"Professional fee to external auditor/legal counsel. Linked to JE-2026-0004 (Revenue & AR entry for services).",
		hasError: false,
		errorNote: "",
	},
	{
		id: "tax-003",
		referenceNo: "TAX-2026-0003",
		taxType: "Withholding Tax",
		source: "Payroll",
		taxableAmount: "PHP 420,000.00",
		taxRate: "0",
		taxAmount: "PHP 38,500.00",
		period: "Apr 2026",
		dueDate: "04/15/2026",
		status: "Draft",
		linkedReference: "JE-2026-0003",
		clientId: "client-004",
		clientName: "Employee Services Fund",
		notes:
			"Monthly compensation withholding for payroll cycle April 2026. Linked to JE-2026-0003 (Maintenance and Operations payment).",
		hasError: false,
		errorNote: "",
	},
	{
		id: "tax-004",
		referenceNo: "TAX-2026-0004",
		taxType: "VAT",
		source: "Accounts Payable",
		taxableAmount: "PHP 200,000.00",
		taxRate: "12",
		taxAmount: "PHP 24,000.00",
		period: "Mar 2026",
		dueDate: "04/20/2026",
		status: "Filed",
		linkedReference: "GL-2026-0004",
		clientId: "client-003",
		clientName: "TechCore Systems Corporation",
		notes:
			"VAT on IT services contract. Linked to GL-2026-0004 (Payment to Supplier — Accounts Payable).",
		hasError: false,
		errorNote: "",
	},
	{
		id: "tax-005",
		referenceNo: "TAX-2026-0005",
		taxType: "Expanded Withholding",
		source: "Accounts Payable",
		taxableAmount: "PHP 65,000.00",
		taxRate: "2",
		taxAmount: "PHP 1,500.00",
		period: "Mar 2026",
		dueDate: "04/10/2026",
		status: "Draft",
		linkedReference: "GL-2026-0003",
		clientId: "client-005",
		clientName: "Metro Building Maintenance Co.",
		notes:
			"Incorrect tax base used — vendor classification mismatch. Linked to GL-2026-0003 (Monthly Rent Payment).",
		hasError: true,
		errorNote: "Vendor is classified as professional, not goods supplier. Should apply 15% EWT.",
	},
]

// ─── Helpers ──────────────────────────────────────────────────────────────────

function parseAmount(raw: string): number {
	if (!raw) return 0
	const cleaned = raw.replace(/[^0-9.]/g, "")
	const num = parseFloat(cleaned)
	return isNaN(num) ? 0 : num
}

function formatCurrency(value: number): string {
	return `PHP ${value.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function computeTaxAmount(taxableAmount: string, taxRate: string): string {
	const base = parseAmount(taxableAmount)
	const rate = parseFloat(taxRate) || 0
	if (base <= 0 || rate <= 0) return ""
	const tax = (base * rate) / 100
	return formatCurrency(tax)
}

function createRefNo(records: TaxRecord[]): string {
	const highest = records.reduce((max, r) => {
		const match = r.referenceNo.match(/TAX-\d{4}-(\d+)/)
		const n = match && match[1] ? parseInt(match[1], 10) : 0
		return Math.max(max, n)
	}, 0)
	return `TAX-2026-${String(highest + 1).padStart(4, "0")}`
}

function createTemplateCode(templates: TaxScheduleTemplate[]): string {
	const highest = templates.reduce((max, t) => {
		const match = t.templateCode.match(/TPL-\w+-(\d+)/)
		const n = match && match[1] ? parseInt(match[1], 10) : 0
		return Math.max(max, n)
	}, 0)
	return `TPL-NEW-${String(highest + 1).padStart(3, "0")}`
}

function getStatusChipClass(status: string) {
	switch (status) {
		case "Filed":
			return "bg-emerald-100 text-emerald-700"
		case "Validated":
			return "bg-sky-100 text-sky-700"
		case "For Review":
			return "bg-amber-100 text-amber-700"
		case "Draft":
			return "bg-slate-100 text-slate-600"
		case "Voided":
			return "bg-slate-200 text-slate-500 line-through"
		default:
			return "bg-slate-100 text-slate-600"
	}
}

function getTaxTypeClass(taxType: TaxType) {
	switch (taxType) {
		case "Expanded Withholding":
			return "bg-violet-50 text-violet-700 border-violet-200"
		case "Withholding Tax":
			return "bg-blue-50 text-blue-700 border-blue-200"
		case "VAT":
			return "bg-amber-50 text-amber-700 border-amber-200"
		case "Income Tax":
			return "bg-rose-50 text-rose-700 border-rose-200"
		case "Documentary Stamp":
			return "bg-teal-50 text-teal-700 border-teal-200"
		default:
			return "bg-slate-50 text-slate-700 border-slate-200"
	}
}

function matchesFilter(status: string, hasError: boolean, filter: TaxStatusFilter): boolean {
	if (filter === "All") return true
	if (filter === "With Errors") return hasError
	return status === filter
}

function getFilterCount(records: TaxRecord[], filter: TaxStatusFilter): number {
	if (filter === "All") return records.length
	return records.filter(r => matchesFilter(r.status, r.hasError, filter)).length
}

function createEmptyRecordDraft(): TaxRecordDraft {
	return {
		taxType: "Expanded Withholding",
		source: "Accounts Payable",
		taxableAmount: "",
		taxRate: "",
		period: "",
		dueDate: "",
		linkedReference: "",
		clientId: "",
		clientName: "",
		notes: "",
	}
}

function createEmptyTemplateDraft(): TaxTemplateDraft {
	return {
		templateCode: "",
		templateName: "",
		taxType: "Expanded Withholding",
		taxRate: "",
		applicableTo: ["Accounts Payable"],
		description: "",
		status: "Active",
	}
}

// ─── DatePicker ───────────────────────────────────────────────────────────────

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
			<PopoverTrigger
				render={
					<button
						type="button"
						className="border-input bg-background hover:bg-accent hover:text-accent-foreground inline-flex h-10 w-full cursor-pointer items-center rounded-md border px-3 text-sm font-normal"
					/>
				}
			>
				<HugeiconsIcon icon={Calendar03Icon} className="mr-2 size-4 shrink-0 opacity-50" />
				{selected ? (
					format(selected, "MM/dd/yyyy")
				) : (
					<span className="text-muted-foreground">{placeholder}</span>
				)}
			</PopoverTrigger>
			<PopoverContent className="w-auto p-0" align="start">
				<Calendar
					mode="single"
					selected={selected}
					onSelect={day => {
						onChange(day ? format(day, "MM/dd/yyyy") : "")
						setOpen(false)
					}}
					initialFocus
				/>
			</PopoverContent>
		</Popover>
	)
}

// ─── TaxRecordForm ────────────────────────────────────────────────────────────

function TaxRecordForm({
	draft,
	setDraft,
	templates,
	clients,
}: {
	draft: TaxRecordDraft
	setDraft: React.Dispatch<React.SetStateAction<TaxRecordDraft>>
	templates: TaxScheduleTemplate[]
	clients: TaxClient[]
}) {
	const computedTax = computeTaxAmount(draft.taxableAmount, draft.taxRate)
	const activeTemplates = templates.filter(
		t => t.status === "Active" && t.applicableTo.includes(draft.source)
	)

	function applyTemplate(templateId: string) {
		const tpl = templates.find(t => t.id === templateId)
		if (!tpl) return
		setDraft(prev => ({ ...prev, taxType: tpl.taxType, taxRate: tpl.taxRate }))
	}

	return (
		<div className="space-y-4">
			{/* Template quick-apply */}
			{activeTemplates.length > 0 && (
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Apply Tax Schedule Template</label>
					<select
						defaultValue=""
						onChange={e => applyTemplate(e.target.value)}
						className="bg-background h-9 w-full rounded-md border px-2 text-sm"
					>
						<option value="" disabled>
							— Select a template to auto-fill type &amp; rate —
						</option>
						{activeTemplates.map(t => (
							<option key={t.id} value={t.id}>
								{t.templateCode} · {t.templateName} ({t.taxRate}%)
							</option>
						))}
					</select>
				</div>
			)}

			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Tax Type</label>
					<select
						value={draft.taxType}
						onChange={e => setDraft(prev => ({ ...prev, taxType: e.target.value as TaxType }))}
						className="bg-background h-9 w-full rounded-md border px-2 text-sm"
					>
						{TAX_TYPES.map(t => (
							<option key={t}>{t}</option>
						))}
					</select>
				</div>
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Source</label>
					<select
						value={draft.source}
						onChange={e => setDraft(prev => ({ ...prev, source: e.target.value as TaxSource }))}
						className="bg-background h-9 w-full rounded-md border px-2 text-sm"
					>
						{TAX_SOURCES.map(s => (
							<option key={s}>{s}</option>
						))}
					</select>
				</div>
			</div>

			<div className="grid gap-3 md:grid-cols-3">
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Taxable Amount</label>
					<Input
						value={draft.taxableAmount}
						onChange={e => setDraft(prev => ({ ...prev, taxableAmount: e.target.value }))}
						placeholder="e.g. PHP 50,000.00"
					/>
				</div>
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Tax Rate (%)</label>
					<Input
						type="number"
						min="0"
						step="0.01"
						value={draft.taxRate}
						onChange={e => setDraft(prev => ({ ...prev, taxRate: e.target.value }))}
						placeholder="e.g. 2, 12, 15"
					/>
				</div>
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Computed Tax Amount</label>
					<div className="border-input bg-muted inline-flex h-9 w-full items-center rounded-md border px-3 text-sm font-medium text-emerald-700">
						{computedTax || (
							<span className="text-muted-foreground font-normal">Auto-calculated</span>
						)}
					</div>
				</div>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Tax Period</label>
					<Input
						value={draft.period}
						onChange={e => setDraft(prev => ({ ...prev, period: e.target.value }))}
						placeholder="e.g. Apr 2026, Q1 2026"
					/>
				</div>
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Due Date</label>
					<DatePicker
						value={draft.dueDate}
						onChange={v => setDraft(prev => ({ ...prev, dueDate: v }))}
						placeholder="Select due date"
					/>
				</div>
			</div>

			<div className="space-y-1.5">
				<label className="text-sm font-medium">
					Client / Taxpayer{" "}
					<span className="text-muted-foreground font-normal">(from Clients register)</span>
				</label>
				<select
					value={draft.clientId}
					onChange={e => {
						const selected = clients.find(c => c.id === e.target.value)
						setDraft(prev => ({
							...prev,
							clientId: e.target.value,
							clientName: selected?.businessName ?? "",
						}))
					}}
					className="bg-background h-9 w-full rounded-md border px-2 text-sm"
				>
					<option value="">— None / Not applicable —</option>
					{clients.map(c => (
						<option key={c.id} value={c.id}>
							{c.businessName} ({c.businessPermitId})
						</option>
					))}
				</select>
			</div>

			<div className="space-y-1.5">
				<label className="text-sm font-medium">
					Linked Reference{" "}
					<span className="text-muted-foreground font-normal">(JE / GL / AP / Payroll ref)</span>
				</label>
				<Input
					value={draft.linkedReference}
					onChange={e => setDraft(prev => ({ ...prev, linkedReference: e.target.value }))}
					placeholder="e.g. JE-2026-0002, GL-2026-0004, PAY-2026-0004"
				/>
			</div>

			<div className="space-y-1.5">
				<label className="text-sm font-medium">Notes / Remarks</label>
				<Textarea
					value={draft.notes}
					onChange={e => setDraft(prev => ({ ...prev, notes: e.target.value }))}
					rows={2}
					placeholder="Optional notes or remarks about this tax record."
				/>
			</div>
		</div>
	)
}

// ─── TaxRecordPreview ─────────────────────────────────────────────────────────

function TaxRecordPreview({ draft }: { draft: TaxRecordDraft }) {
	const computedTax = computeTaxAmount(draft.taxableAmount, draft.taxRate)
	return (
		<div className="space-y-4 text-sm">
			<div className="rounded-md border bg-white p-4">
				<h3 className="mb-3 text-xs font-semibold tracking-widest text-green-700 uppercase">
					Tax Record Preview
				</h3>
				<dl className="space-y-2">
					<div className="flex justify-between">
						<dt className="text-muted-foreground">Tax Type</dt>
						<dd className="font-medium">{draft.taxType || "—"}</dd>
					</div>
					<div className="flex justify-between">
						<dt className="text-muted-foreground">Source</dt>
						<dd className="font-medium">{draft.source || "—"}</dd>
					</div>
					<div className="flex justify-between">
						<dt className="text-muted-foreground">Period</dt>
						<dd className="font-medium">{draft.period || "—"}</dd>
					</div>
					<div className="flex justify-between">
						<dt className="text-muted-foreground">Due Date</dt>
						<dd className="font-medium">{draft.dueDate || "—"}</dd>
					</div>
					<div className="border-t pt-2">
						<div className="flex justify-between">
							<dt className="text-muted-foreground">Taxable Amount</dt>
							<dd className="font-medium">{draft.taxableAmount || "—"}</dd>
						</div>
						<div className="flex justify-between">
							<dt className="text-muted-foreground">Tax Rate</dt>
							<dd className="font-medium">{draft.taxRate ? `${draft.taxRate}%` : "—"}</dd>
						</div>
						<div className="mt-1 flex justify-between border-t pt-1">
							<dt className="font-semibold text-green-700">Tax Due</dt>
							<dd className="font-bold text-green-700">{computedTax || "—"}</dd>
						</div>
					</div>
					{draft.clientName && (
						<div className="flex justify-between border-t pt-2">
							<dt className="text-muted-foreground">Client</dt>
							<dd className="font-medium">{draft.clientName}</dd>
						</div>
					)}
					{draft.linkedReference && (
						<div className="flex justify-between border-t pt-2">
							<dt className="text-muted-foreground">Linked Ref.</dt>
							<dd className="font-medium">{draft.linkedReference}</dd>
						</div>
					)}
				</dl>
			</div>
			{draft.notes && (
				<div className="rounded-md border bg-amber-50 p-3 text-xs text-amber-700">
					<p className="mb-0.5 font-semibold">Notes</p>
					<p>{draft.notes}</p>
				</div>
			)}
		</div>
	)
}

// ─── TaxTemplateForm ──────────────────────────────────────────────────────────

function TaxTemplateForm({
	draft,
	setDraft,
}: {
	draft: TaxTemplateDraft
	setDraft: React.Dispatch<React.SetStateAction<TaxTemplateDraft>>
}) {
	function toggleSource(source: TaxSource) {
		setDraft(prev => ({
			...prev,
			applicableTo: prev.applicableTo.includes(source)
				? prev.applicableTo.filter(s => s !== source)
				: [...prev.applicableTo, source],
		}))
	}

	return (
		<div className="space-y-4">
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Template Code</label>
					<Input
						value={draft.templateCode}
						onChange={e => setDraft(prev => ({ ...prev, templateCode: e.target.value }))}
						placeholder="e.g. TPL-EWT-003"
					/>
				</div>
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Template Name</label>
					<Input
						value={draft.templateName}
						onChange={e => setDraft(prev => ({ ...prev, templateName: e.target.value }))}
						placeholder="e.g. EWT – Rental Payments"
					/>
				</div>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Tax Type</label>
					<select
						value={draft.taxType}
						onChange={e => setDraft(prev => ({ ...prev, taxType: e.target.value as TaxType }))}
						className="bg-background h-9 w-full rounded-md border px-2 text-sm"
					>
						{TAX_TYPES.map(t => (
							<option key={t}>{t}</option>
						))}
					</select>
				</div>
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Tax Rate (%)</label>
					<Input
						type="number"
						min="0"
						step="0.01"
						value={draft.taxRate}
						onChange={e => setDraft(prev => ({ ...prev, taxRate: e.target.value }))}
						placeholder="e.g. 2, 12, 15"
					/>
				</div>
			</div>

			<div className="space-y-1.5">
				<label className="text-sm font-medium">Applicable To</label>
				<div className="flex flex-wrap gap-2">
					{TAX_SOURCES.map(source => (
						<button
							key={source}
							type="button"
							onClick={() => toggleSource(source)}
							className={`rounded border px-3 py-1 text-xs font-medium transition-colors ${
								draft.applicableTo.includes(source)
									? "border-green-600 bg-green-700 text-white"
									: "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
							}`}
						>
							{source}
						</button>
					))}
				</div>
				{draft.applicableTo.length === 0 && (
					<p className="text-xs text-rose-600">Select at least one source.</p>
				)}
			</div>

			<div className="space-y-1.5">
				<label className="text-sm font-medium">Description</label>
				<Textarea
					value={draft.description}
					onChange={e => setDraft(prev => ({ ...prev, description: e.target.value }))}
					rows={2}
					placeholder="Describe when and how this tax template applies."
				/>
			</div>

			<div className="space-y-1.5">
				<label className="text-sm font-medium">Status</label>
				<div className="flex gap-3">
					{(["Active", "Inactive"] as const).map(s => (
						<label key={s} className="flex cursor-pointer items-center gap-2 text-sm">
							<input
								type="radio"
								name="templateStatus"
								value={s}
								checked={draft.status === s}
								onChange={() => setDraft(prev => ({ ...prev, status: s }))}
							/>
							{s}
						</label>
					))}
				</div>
			</div>
		</div>
	)
}

// ─── TaxTemplatePreview ───────────────────────────────────────────────────────

function TaxTemplatePreview({ draft }: { draft: TaxTemplateDraft }) {
	return (
		<div className="space-y-4 text-sm">
			<div className="rounded-md border bg-white p-4">
				<h3 className="mb-3 text-xs font-semibold tracking-widest text-green-700 uppercase">
					Template Preview
				</h3>
				<dl className="space-y-2">
					<div className="flex justify-between">
						<dt className="text-muted-foreground">Code</dt>
						<dd className="font-mono font-medium">{draft.templateCode || "—"}</dd>
					</div>
					<div className="flex justify-between">
						<dt className="text-muted-foreground">Name</dt>
						<dd className="font-medium">{draft.templateName || "—"}</dd>
					</div>
					<div className="flex justify-between">
						<dt className="text-muted-foreground">Tax Type</dt>
						<dd className="font-medium">{draft.taxType}</dd>
					</div>
					<div className="flex justify-between">
						<dt className="text-muted-foreground">Rate</dt>
						<dd className="font-medium">{draft.taxRate ? `${draft.taxRate}%` : "—"}</dd>
					</div>
					<div className="border-t pt-2">
						<dt className="text-muted-foreground mb-1">Applicable To</dt>
						<dd className="flex flex-wrap gap-1">
							{draft.applicableTo.length === 0 ? (
								<span className="text-muted-foreground">None selected</span>
							) : (
								draft.applicableTo.map(s => (
									<span
										key={s}
										className="rounded bg-green-100 px-1.5 py-0.5 text-xs text-green-700"
									>
										{s}
									</span>
								))
							)}
						</dd>
					</div>
					<div className="flex justify-between border-t pt-2">
						<dt className="text-muted-foreground">Status</dt>
						<dd
							className={`rounded px-1.5 py-0.5 text-xs font-medium ${draft.status === "Active" ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-500"}`}
						>
							{draft.status}
						</dd>
					</div>
				</dl>
			</div>
			{draft.description && (
				<div className="rounded-md border bg-slate-50 p-3 text-xs text-slate-600">
					<p>{draft.description}</p>
				</div>
			)}
		</div>
	)
}

// ─── Main Workbench ───────────────────────────────────────────────────────────

export default function TaxManagementPage() {
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)

	// UI state
	const [activeTab, setActiveTab] = useState<ActiveTab>("records")
	const [statusFilter, setStatusFilter] = useState<TaxStatusFilter>("All")
	const [search, setSearch] = useState("")
	const [page, setPage] = useState(1)
	const pageSize = 10

	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [isEditOpen, setIsEditOpen] = useState(false)
	const [editingRecord, setEditingRecord] = useState<TaxRecord | null>(null)
	const [formError, setFormError] = useState<string | null>(null)

	const [isCreateTemplateOpen, setIsCreateTemplateOpen] = useState(false)
	const [isEditTemplateOpen, setIsEditTemplateOpen] = useState(false)
	const [editingTemplate, setEditingTemplate] = useState<TaxScheduleTemplate | null>(null)
	const [templateFormError, setTemplateFormError] = useState<string | null>(null)

	const [draft, setDraft] = useState<TaxRecordDraft>(createEmptyRecordDraft)
	const [editDraft, setEditDraft] = useState<TaxRecordDraft>(createEmptyRecordDraft)
	const [templateDraft, setTemplateDraft] = useState<TaxTemplateDraft>(createEmptyTemplateDraft)
	const [editTemplateDraft, setEditTemplateDraft] =
		useState<TaxTemplateDraft>(createEmptyTemplateDraft)

	const hasSeededRecords = useRef(false)
	const hasSeededTemplates = useRef(false)
	const hasSeededClients = useRef(false)

	// Persisted state
	const {
		value: records,
		setValue: setRecords,
		isHydrating: isHydratingRecords,
		reset: resetRecords,
	} = useGamCollectionState<TaxRecord[]>({
		moduleKey: "accounting-tax-management",
		collectionKey: "records",
		initialValue: DEFAULT_TAX_RECORDS,
	})

	const {
		value: templates,
		setValue: setTemplates,
		isHydrating: isHydratingTemplates,
		reset: resetTemplates,
	} = useGamCollectionState<TaxScheduleTemplate[]>({
		moduleKey: "accounting-tax-management",
		collectionKey: "templates",
		initialValue: DEFAULT_TAX_TEMPLATES,
	})

	// Clients collection — seeded from DEFAULT_TAX_CLIENTS (mirrors `clients` DB table)
	const {
		value: clients,
		setValue: setClients,
		isHydrating: isHydratingClients,
	} = useGamCollectionState<TaxClient[]>({
		moduleKey: "accounting-tax-management",
		collectionKey: "clients",
		initialValue: DEFAULT_TAX_CLIENTS,
	})

	const isHydrating = isHydratingRecords || isHydratingTemplates || isHydratingClients

	// Seed defaults once
	useEffect(() => {
		if (hasSeededRecords.current || isHydratingRecords || records.length > 0) return
		hasSeededRecords.current = true
		setRecords(DEFAULT_TAX_RECORDS)
	}, [isHydratingRecords, records.length, setRecords])

	useEffect(() => {
		if (hasSeededTemplates.current || isHydratingTemplates || templates.length > 0) return
		hasSeededTemplates.current = true
		setTemplates(DEFAULT_TAX_TEMPLATES)
	}, [isHydratingTemplates, templates.length, setTemplates])

	useEffect(() => {
		if (hasSeededClients.current || isHydratingClients || clients.length > 0) return
		hasSeededClients.current = true
		setClients(DEFAULT_TAX_CLIENTS)
	}, [isHydratingClients, clients.length, setClients])

	// Filtered & paginated records
	const filteredRecords = useMemo(() => {
		const q = search.trim().toLowerCase()
		return records.filter(r => {
			const matchSearch =
				q.length === 0 ||
				[r.referenceNo, r.taxType, r.source, r.period, r.linkedReference, r.notes, r.status]
					.join(" ")
					.toLowerCase()
					.includes(q)
			return matchSearch && matchesFilter(r.status, r.hasError, statusFilter)
		})
	}, [records, search, statusFilter])

	const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize))
	const paginatedRecords = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredRecords.slice(start, start + pageSize)
	}, [filteredRecords, page, pageSize])

	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	// Metrics
	const metrics = useMemo(() => {
		const total = records.length
		const filed = records.filter(r => r.status === "Filed").length
		const pending = records.filter(r => r.status === "Draft" || r.status === "For Review").length
		const withErrors = records.filter(r => r.hasError).length
		return { total, filed, pending, withErrors }
	}, [records])

	if (isSessionLoading || isHydrating) {
		return (
			<PsmsModulePage
				title="Tax Management"
				description="Manage tax obligations, schedules, and compliance across AP, AR, and Payroll."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessAnyCapability(currentRole, ["module.accounting.tax-management" as AppCapability])) {
		return (
			<PsmsModulePage
				title="Tax Management"
				description="Manage tax obligations, schedules, and compliance across AP, AR, and Payroll."
			>
				<div className="text-muted-foreground rounded-lg border bg-white p-8 text-sm">
					You do not have access to the Tax Management module.
				</div>
			</PsmsModulePage>
		)
	}

	// ── Record handlers ──────────────────────────────────────────────────────

	function validateRecord(d: TaxRecordDraft): string | null {
		if (!d.period) return "Tax period is required."
		if (!d.taxableAmount) return "Taxable amount is required."
		if (!d.taxRate) return "Tax rate is required."
		return null
	}

	function openCreate() {
		setDraft(createEmptyRecordDraft())
		setFormError(null)
		setIsCreateOpen(true)
	}

	function openEdit(record: TaxRecord) {
		setEditingRecord(record)
		setEditDraft({
			taxType: record.taxType,
			source: record.source,
			taxableAmount: record.taxableAmount,
			taxRate: record.taxRate,
			period: record.period,
			dueDate: record.dueDate,
			linkedReference: record.linkedReference,
			clientId: record.clientId ?? "",
			clientName: record.clientName ?? "",
			notes: record.notes,
		})
		setFormError(null)
		setIsEditOpen(true)
	}

	function handleCreate() {
		const err = validateRecord(draft)
		if (err) {
			setFormError(err)
			return
		}
		const newRecord: TaxRecord = {
			id: crypto.randomUUID(),
			referenceNo: createRefNo(records),
			taxType: draft.taxType,
			source: draft.source,
			taxableAmount: draft.taxableAmount,
			taxRate: draft.taxRate,
			taxAmount: computeTaxAmount(draft.taxableAmount, draft.taxRate),
			period: draft.period,
			dueDate: draft.dueDate,
			status: "Draft",
			linkedReference: draft.linkedReference,
			clientId: draft.clientId,
			clientName: draft.clientName,
			notes: draft.notes,
			hasError: false,
			errorNote: "",
		}
		setRecords(prev => [...prev, newRecord])
		setIsCreateOpen(false)
		setDraft(createEmptyRecordDraft())
		setFormError(null)
	}

	function handleEdit() {
		if (!editingRecord) return
		const err = validateRecord(editDraft)
		if (err) {
			setFormError(err)
			return
		}
		setRecords(prev =>
			prev.map(r =>
				r.id === editingRecord.id
					? {
							...r,
							taxType: editDraft.taxType,
							source: editDraft.source,
							taxableAmount: editDraft.taxableAmount,
							taxRate: editDraft.taxRate,
							taxAmount: computeTaxAmount(editDraft.taxableAmount, editDraft.taxRate),
							period: editDraft.period,
							dueDate: editDraft.dueDate,
							linkedReference: editDraft.linkedReference,
							clientId: editDraft.clientId,
							clientName: editDraft.clientName,
							notes: editDraft.notes,
						}
					: r
			)
		)
		setIsEditOpen(false)
		setEditingRecord(null)
		setFormError(null)
	}

	function handleDelete(record: TaxRecord) {
		if (record.status === "Filed") {
			alert("Cannot delete a filed tax record.")
			return
		}
		if (!window.confirm(`Delete ${record.referenceNo}?`)) return
		setRecords(prev => prev.filter(r => r.id !== record.id))
	}

	function handleStatusAdvance(record: TaxRecord, nextStatus: TaxRecord["status"]) {
		setRecords(prev => prev.map(r => (r.id === record.id ? { ...r, status: nextStatus } : r)))
	}

	function handleClearError(record: TaxRecord) {
		setRecords(prev =>
			prev.map(r => (r.id === record.id ? { ...r, hasError: false, errorNote: "" } : r))
		)
	}

	function getRecordCustomActions(record: TaxRecord) {
		const actions: { label: string; onClick: (row: TaxRecord) => void }[] = []
		if (record.status === "Draft") {
			actions.push({
				label: "Submit for Review",
				onClick: r => handleStatusAdvance(r, "For Review"),
			})
		}
		if (record.status === "For Review") {
			actions.push({ label: "Validate", onClick: r => handleStatusAdvance(r, "Validated") })
			actions.push({ label: "Return to Draft", onClick: r => handleStatusAdvance(r, "Draft") })
		}
		if (record.status === "Validated") {
			actions.push({ label: "Mark as Filed", onClick: r => handleStatusAdvance(r, "Filed") })
			actions.push({ label: "Return to Draft", onClick: r => handleStatusAdvance(r, "Draft") })
		}
		if (record.hasError) {
			actions.push({ label: "Clear Error Flag", onClick: r => handleClearError(r) })
		}
		if (record.status !== "Filed" && record.status !== "Voided") {
			actions.push({ label: "Void", onClick: r => handleStatusAdvance(r, "Voided") })
		}
		return actions
	}

	// ── Template handlers ────────────────────────────────────────────────────

	function validateTemplate(d: TaxTemplateDraft): string | null {
		if (!d.templateCode.trim()) return "Template code is required."
		if (!d.templateName.trim()) return "Template name is required."
		if (!d.taxRate) return "Tax rate is required."
		if (d.applicableTo.length === 0) return "Select at least one applicable source."
		return null
	}

	function openCreateTemplate() {
		setTemplateDraft({ ...createEmptyTemplateDraft(), templateCode: createTemplateCode(templates) })
		setTemplateFormError(null)
		setIsCreateTemplateOpen(true)
	}

	function openEditTemplate(tpl: TaxScheduleTemplate) {
		setEditingTemplate(tpl)
		setEditTemplateDraft({
			templateCode: tpl.templateCode,
			templateName: tpl.templateName,
			taxType: tpl.taxType,
			taxRate: tpl.taxRate,
			applicableTo: [...tpl.applicableTo],
			description: tpl.description,
			status: tpl.status,
		})
		setTemplateFormError(null)
		setIsEditTemplateOpen(true)
	}

	function handleCreateTemplate() {
		const err = validateTemplate(templateDraft)
		if (err) {
			setTemplateFormError(err)
			return
		}
		const newTemplate: TaxScheduleTemplate = {
			id: crypto.randomUUID(),
			templateCode: templateDraft.templateCode.trim(),
			templateName: templateDraft.templateName.trim(),
			taxType: templateDraft.taxType,
			taxRate: templateDraft.taxRate,
			applicableTo: templateDraft.applicableTo,
			description: templateDraft.description.trim(),
			status: templateDraft.status,
		}
		setTemplates(prev => [...prev, newTemplate])
		setIsCreateTemplateOpen(false)
		setTemplateDraft(createEmptyTemplateDraft())
		setTemplateFormError(null)
	}

	function handleEditTemplate() {
		if (!editingTemplate) return
		const err = validateTemplate(editTemplateDraft)
		if (err) {
			setTemplateFormError(err)
			return
		}
		setTemplates(prev =>
			prev.map(t =>
				t.id === editingTemplate.id
					? {
							...t,
							templateCode: editTemplateDraft.templateCode.trim(),
							templateName: editTemplateDraft.templateName.trim(),
							taxType: editTemplateDraft.taxType,
							taxRate: editTemplateDraft.taxRate,
							applicableTo: editTemplateDraft.applicableTo,
							description: editTemplateDraft.description.trim(),
							status: editTemplateDraft.status,
						}
					: t
			)
		)
		setIsEditTemplateOpen(false)
		setEditingTemplate(null)
		setTemplateFormError(null)
	}

	function handleDeleteTemplate(tpl: TaxScheduleTemplate) {
		if (!window.confirm(`Delete template ${tpl.templateCode}?`)) return
		setTemplates(prev => prev.filter(t => t.id !== tpl.id))
	}

	// ── Render ───────────────────────────────────────────────────────────────

	const headerContent = (
		<div className="flex flex-wrap items-center justify-end gap-2">
			<Button
				variant="outline"
				onClick={() => {
					void resetRecords()
					void resetTemplates()
				}}
			>
				Clear Workspace
			</Button>
			<ModuleHeaderActions
				createLabel={activeTab === "templates" ? "New Tax Template" : "New Tax Record"}
				onCreate={activeTab === "templates" ? openCreateTemplate : openCreate}
				storyTitle="Tax Management User Stories"
				story="As the accounting officer, I want to manage tax obligations accurately, apply tax schedule templates, and track compliance status across Accounts Payable, Receivable, and Payroll so that all tax filings are timely and error-free."
				regulatoryBasis="Financial TOR §g — Tax Management enables accurate calculation and management of tax obligations, supports various tax types, taxable income computations, error validation, and integration of tax schedule templates with AP, AR, and payroll data."
				schemaReference="gam_page_collections (accounting-tax-management / records, templates)"
				schemaColumns={[
					"id",
					"referenceNo",
					"taxType",
					"source",
					"clientName",
					"taxableAmount",
					"taxRate",
					"taxAmount",
					"period",
					"dueDate",
					"status",
					"linkedReference",
					"hasError",
					"errorNote",
				]}
				acceptanceChecks={[
					"Tax records must have a period, taxable amount, and tax rate.",
					"Tax amount is auto-computed from taxable amount × rate.",
					"Tax schedule templates can be applied to auto-fill type and rate.",
					"Select a Client / Taxpayer from the Clients register when applicable.",
					"Linked Reference should point to the GJ, GL, AP, AR, or Payroll source entry.",
					"Status workflow: Draft → For Review → Validated → Filed.",
					"Filed records are locked.",
				]}
			/>
		</div>
	)

	return (
		<PsmsModulePage
			title="Tax Management"
			description="Accurately calculate and manage tax obligations across Accounts Payable, Receivable, and Payroll. Apply tax schedule templates, validate computations, and track compliance filing status."
			headerChildren={headerContent}
		>
			<div className="space-y-4">
				{/* Metrics */}
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Total Records"
						value={metrics.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Filed"
						value={metrics.filed}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Pending / Review"
						value={metrics.pending}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="With Errors"
						value={metrics.withErrors}
						icon={<HugeiconsIcon icon={BookmarkCheck01Icon} className="size-5" />}
					/>
				</div>

				{/* Tab switcher */}
				<div className="flex gap-2 border-b pb-0">
					{(["records", "templates"] as ActiveTab[]).map(tab => (
						<button
							key={tab}
							type="button"
							onClick={() => setActiveTab(tab)}
							className={`-mb-px border-b-2 px-4 pb-2 text-sm font-medium capitalize transition-colors ${
								activeTab === tab
									? "border-green-700 text-green-700"
									: "border-transparent text-slate-500 hover:text-slate-700"
							}`}
						>
							{tab === "records" ? "Tax Records" : "Schedule Templates"}
							{tab === "records" && (
								<span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-xs">
									{records.length}
								</span>
							)}
							{tab === "templates" && (
								<span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-xs">
									{templates.length}
								</span>
							)}
						</button>
					))}
				</div>

				{/* ── Records Tab ── */}
				{activeTab === "records" && (
					<div className="rounded-lg border bg-white p-4">
						<div className="mb-3 grid gap-2">
							<StepperTabs
								value={statusFilter}
								onValueChange={v => {
									setStatusFilter(v as TaxStatusFilter)
									setPage(1)
								}}
								items={[
									{ value: "All", label: "All", count: getFilterCount(records, "All") },
									{ value: "Draft", label: "Draft", count: getFilterCount(records, "Draft") },
									{
										value: "For Review",
										label: "For Review",
										count: getFilterCount(records, "For Review"),
									},
									{
										value: "Validated",
										label: "Validated",
										count: getFilterCount(records, "Validated"),
									},
									{ value: "Filed", label: "Filed", count: getFilterCount(records, "Filed") },
									{ value: "Voided", label: "Voided", count: getFilterCount(records, "Voided") },
									{
										value: "With Errors",
										label: "With Errors",
										count: getFilterCount(records, "With Errors"),
									},
								]}
							/>
							<Input
								value={search}
								onChange={e => {
									setSearch(e.target.value)
									setPage(1)
								}}
								placeholder="Search by reference, tax type, source, period…"
							/>
						</div>

						<div className="overflow-x-auto">
							<table className="min-w-full text-xs">
								<thead>
									<tr className="border-b bg-green-700 text-white">
										<th className="px-3 py-2 text-left font-semibold">Reference No.</th>
										<th className="px-3 py-2 text-left font-semibold">Tax Type</th>
										<th className="px-3 py-2 text-left font-semibold">Source</th>
										<th className="px-3 py-2 text-left font-semibold">Client / Taxpayer</th>
										<th className="px-3 py-2 text-left font-semibold">Period</th>
										<th className="px-3 py-2 text-right font-semibold">Taxable Amount</th>
										<th className="px-3 py-2 text-right font-semibold">Rate</th>
										<th className="px-3 py-2 text-right font-semibold">Tax Amount</th>
										<th className="px-3 py-2 text-left font-semibold">Due Date</th>
										<th className="px-3 py-2 text-left font-semibold">Status</th>
										<th className="px-3 py-2 text-left font-semibold">Linked Ref.</th>
										<th className="w-10 px-3 py-2" />
									</tr>
								</thead>
								<tbody>
									{paginatedRecords.length === 0 ? (
										<tr>
											<td colSpan={11} className="text-muted-foreground px-3 py-6 text-center">
												No tax records found.
											</td>
										</tr>
									) : (
										paginatedRecords.map(record => (
											<tr
												key={record.id}
												className={`border-b last:border-0 hover:bg-slate-50 ${record.hasError ? "bg-rose-50/40" : ""}`}
											>
												<td className="px-3 py-2 font-mono font-medium">
													<div className="flex items-center gap-1">
														{record.referenceNo}
														{record.hasError && (
															<span
																title={record.errorNote}
																className="cursor-help rounded bg-rose-100 px-1 text-[10px] font-semibold text-rose-700"
															>
																ERR
															</span>
														)}
													</div>
												</td>
												<td className="px-3 py-2">
													<span
														className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${getTaxTypeClass(record.taxType)}`}
													>
														{record.taxType}
													</span>
												</td>
												<td className="px-3 py-2 text-slate-600">{record.source}</td>
												<td
													className="max-w-35 truncate px-3 py-2 text-slate-600"
													title={record.clientName || "—"}
												>
													{record.clientName || "—"}
												</td>
												<td className="px-3 py-2 text-slate-600">{record.period}</td>
												<td className="px-3 py-2 text-right font-mono">{record.taxableAmount}</td>
												<td className="px-3 py-2 text-right">{record.taxRate}%</td>
												<td className="px-3 py-2 text-right font-mono font-medium text-emerald-700">
													{record.taxAmount}
												</td>
												<td className="px-3 py-2 text-slate-500">{record.dueDate || "—"}</td>
												<td className="px-3 py-2">
													<span
														className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${getStatusChipClass(record.status)}`}
													>
														{record.status}
													</span>
												</td>
												<td className="px-3 py-2 font-mono text-slate-500">
													{record.linkedReference || "—"}
												</td>
												<td className="px-3 py-2">
													<DataTableRowActions
														row={record}
														onEdit={() => openEdit(record)}
														onDelete={() => handleDelete(record)}
														customActions={getRecordCustomActions(record)}
													/>
												</td>
											</tr>
										))
									)}
								</tbody>
							</table>
						</div>

						<ModulePagination
							page={page}
							totalPages={totalPages}
							pageSize={pageSize}
							onPageChange={setPage}
						/>
					</div>
				)}

				{/* ── Templates Tab ── */}
				{activeTab === "templates" && (
					<div className="rounded-lg border bg-white p-4">
						<Input
							value={search}
							onChange={e => setSearch(e.target.value)}
							placeholder="Search templates by code, name, or tax type…"
							className="mb-3"
						/>
						<div className="overflow-x-auto">
							<table className="min-w-full text-xs">
								<thead>
									<tr className="border-b bg-green-700 text-white">
										<th className="px-3 py-2 text-left font-semibold">Code</th>
										<th className="px-3 py-2 text-left font-semibold">Template Name</th>
										<th className="px-3 py-2 text-left font-semibold">Tax Type</th>
										<th className="px-3 py-2 text-right font-semibold">Rate</th>
										<th className="px-3 py-2 text-left font-semibold">Applicable To</th>
										<th className="px-3 py-2 text-left font-semibold">Status</th>
										<th className="w-10 px-3 py-2" />
									</tr>
								</thead>
								<tbody>
									{templates
										.filter(t => {
											const q = search.trim().toLowerCase()
											return (
												q.length === 0 ||
												[t.templateCode, t.templateName, t.taxType, t.description]
													.join(" ")
													.toLowerCase()
													.includes(q)
											)
										})
										.map(tpl => (
											<tr key={tpl.id} className="border-b last:border-0 hover:bg-slate-50">
												<td className="px-3 py-2 font-mono font-medium">{tpl.templateCode}</td>
												<td className="px-3 py-2 font-medium">{tpl.templateName}</td>
												<td className="px-3 py-2">
													<span
														className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${getTaxTypeClass(tpl.taxType)}`}
													>
														{tpl.taxType}
													</span>
												</td>
												<td className="px-3 py-2 text-right font-mono">{tpl.taxRate}%</td>
												<td className="px-3 py-2">
													<div className="flex flex-wrap gap-1">
														{tpl.applicableTo.map(s => (
															<span
																key={s}
																className="rounded bg-slate-100 px-1 py-0.5 text-[10px] text-slate-600"
															>
																{s}
															</span>
														))}
													</div>
												</td>
												<td className="px-3 py-2">
													<span
														className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${tpl.status === "Active" ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-500"}`}
													>
														{tpl.status}
													</span>
												</td>
												<td className="px-3 py-2">
													<DataTableRowActions
														row={tpl}
														onEdit={() => openEditTemplate(tpl)}
														onDelete={() => handleDeleteTemplate(tpl)}
													/>
												</td>
											</tr>
										))}
								</tbody>
							</table>
						</div>
					</div>
				)}
			</div>

			{/* ── Create Tax Record Modal ── */}
			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="New Tax Record"
				description="Enter tax computation details. The tax amount is auto-calculated from the taxable amount and rate."
				createLabel="Save Tax Record"
				form={
					<TaxRecordForm
						draft={draft}
						setDraft={setDraft}
						templates={templates}
						clients={clients}
					/>
				}
				preview={<TaxRecordPreview draft={draft} />}
				onCreate={handleCreate}
				error={formError}
			/>

			{/* ── Edit Tax Record Modal ── */}
			<CreateRecordModal
				open={isEditOpen}
				onOpenChange={setIsEditOpen}
				title="Edit Tax Record"
				description="Update tax computation details. Changing the taxable amount or rate will recompute the tax due."
				createLabel="Save Changes"
				form={
					<TaxRecordForm
						draft={editDraft}
						setDraft={setEditDraft}
						templates={templates}
						clients={clients}
					/>
				}
				preview={<TaxRecordPreview draft={editDraft} />}
				onCreate={handleEdit}
				error={formError}
			/>

			{/* ── Create Template Modal ── */}
			<CreateRecordModal
				open={isCreateTemplateOpen}
				onOpenChange={setIsCreateTemplateOpen}
				title="New Tax Schedule Template"
				description="Define a reusable tax template that can be applied to new tax records to auto-fill type and rate."
				createLabel="Save Template"
				form={<TaxTemplateForm draft={templateDraft} setDraft={setTemplateDraft} />}
				preview={<TaxTemplatePreview draft={templateDraft} />}
				onCreate={handleCreateTemplate}
				error={templateFormError}
			/>

			{/* ── Edit Template Modal ── */}
			<CreateRecordModal
				open={isEditTemplateOpen}
				onOpenChange={setIsEditTemplateOpen}
				title="Edit Tax Schedule Template"
				description="Update this tax schedule template. Changes will apply when the template is next used on a record."
				createLabel="Save Changes"
				form={<TaxTemplateForm draft={editTemplateDraft} setDraft={setEditTemplateDraft} />}
				preview={<TaxTemplatePreview draft={editTemplateDraft} />}
				onCreate={handleEditTemplate}
				error={templateFormError}
			/>
		</PsmsModulePage>
	)
}
