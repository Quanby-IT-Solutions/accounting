"use client"

import { useMemo, useState, type Dispatch, type SetStateAction } from "react"
import {
	AlertCircleIcon,
	BookmarkCheck01Icon,
	CheckmarkCircle02Icon,
	File01Icon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import type { AppCapability } from "@repo/contracts"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { Textarea } from "@/core/components/ui/textarea"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModuleTableShell } from "@/features/gam/components/module-primitives"
import {
	useGlChartAccountsQuery,
	type GlChartAccount,
} from "@/features/general-ledger/api/use-general-ledger"
import {
	useCreateTaxComputationMutation,
	useCreateTaxTemplateMutation,
	useCreateTaxTypeMutation,
	useDeleteTaxTemplateMutation,
	useDeleteTaxTypeMutation,
	useSetTaxComputationStatusMutation,
	useTaxComputationsQuery,
	useTaxTemplatesQuery,
	useTaxTypesQuery,
	useUpdateTaxTemplateMutation,
	useUpdateTaxTypeMutation,
	type TaxComputationRecord,
	type TaxComputationResult,
	type TaxTemplate,
	type TaxType,
} from "@/features/tax-management/api/use-tax-management"

const WORKSPACE_TABS = ["types", "templates", "computations"] as const
const APPLICABILITY_OPTIONS = ["AP", "AR", "Payroll", "All"] as const
const COMPUTATION_STATUS_FILTERS = ["All", "Draft", "Filed", "Paid"] as const

type WorkspaceTab = (typeof WORKSPACE_TABS)[number]
type ApplicabilityOption = (typeof APPLICABILITY_OPTIONS)[number]
type ComputationStatusFilter = (typeof COMPUTATION_STATUS_FILTERS)[number]

type TaxTypeFormState = {
	code: string
	name: string
	rate: string
	applicability: ApplicabilityOption
	isActive: boolean
}

type TaxTemplateFormState = {
	name: string
	taxTypeId: string
	applicableAccountCodes: string[]
	description: string
	isActive: boolean
}

type TaxComputationFormState = {
	period: string
	taxTypeId: string
	adjustments: string
}

function formatCurrency(value: string | number) {
	const parsed = typeof value === "number" ? value : Number(value)
	return new Intl.NumberFormat("en-PH", {
		style: "currency",
		currency: "PHP",
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	}).format(Number.isFinite(parsed) ? parsed : 0)
}

function formatRate(value: string | number) {
	const parsed = typeof value === "number" ? value : Number(value)
	return Number.isFinite(parsed) ? `${parsed}%` : `${value}%`
}

function formatDateTime(value: string | null | undefined) {
	if (!value) return "—"
	const parsed = new Date(value)
	if (Number.isNaN(parsed.getTime())) return value
	return parsed.toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

function formatMonthPeriod(value: string) {
	if (!/^\d{4}-\d{2}$/.test(value)) return value
	const parsed = new Date(`${value}-01T00:00:00.000Z`)
	if (Number.isNaN(parsed.getTime())) return value
	return parsed.toLocaleDateString("en-PH", { year: "numeric", month: "long" })
}

function getErrorMessage(error: unknown, fallback: string) {
	if (error instanceof Error && error.message.trim().length > 0) return error.message
	return fallback
}

function getApplicabilityBadgeClass(applicability: string) {
	switch (applicability) {
		case "AP":
			return "bg-sky-100 text-sky-700"
		case "AR":
			return "bg-violet-100 text-violet-700"
		case "Payroll":
			return "bg-amber-100 text-amber-700"
		default:
			return "bg-emerald-100 text-emerald-700"
	}
}

function getComputationStatusBadgeClass(status: string) {
	switch (status) {
		case "Paid":
			return "bg-emerald-100 text-emerald-700"
		case "Filed":
			return "bg-sky-100 text-sky-700"
		default:
			return "bg-slate-100 text-slate-700"
	}
}

function buildEmptyTaxTypeForm(): TaxTypeFormState {
	return {
		code: "",
		name: "",
		rate: "0.00",
		applicability: "AP",
		isActive: true,
	}
}

function buildEmptyTaxTemplateForm(): TaxTemplateFormState {
	return {
		name: "",
		taxTypeId: "",
		applicableAccountCodes: [],
		description: "",
		isActive: true,
	}
}

function buildEmptyTaxComputationForm(): TaxComputationFormState {
	return {
		period: new Date().toISOString().slice(0, 7),
		taxTypeId: "",
		adjustments: "0.00",
	}
}

function mapTaxTypeToForm(taxType: TaxType): TaxTypeFormState {
	return {
		code: taxType.code,
		name: taxType.name,
		rate: taxType.rate,
		applicability: taxType.applicability,
		isActive: taxType.isActive,
	}
}

function mapTaxTemplateToForm(template: TaxTemplate): TaxTemplateFormState {
	return {
		name: template.name,
		taxTypeId: String(template.taxTypeId),
		applicableAccountCodes: [...template.applicableAccountCodes],
		description: template.description ?? "",
		isActive: template.isActive,
	}
}

function TaxTypeForm({
	form,
	setForm,
}: {
	form: TaxTypeFormState
	setForm: Dispatch<SetStateAction<TaxTypeFormState>>
}) {
	return (
		<div className="space-y-4">
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label>Tax Code</Label>
					<Input
						value={form.code}
						onChange={event =>
							setForm(prev => ({ ...prev, code: event.target.value.toUpperCase() }))
						}
						placeholder="e.g. VAT-12"
					/>
				</div>
				<div className="space-y-1.5">
					<Label>Tax Name</Label>
					<Input
						value={form.name}
						onChange={event => setForm(prev => ({ ...prev, name: event.target.value }))}
						placeholder="e.g. Value Added Tax"
					/>
				</div>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label>Rate (%)</Label>
					<Input
						type="number"
						step="0.0001"
						min="0"
						value={form.rate}
						onChange={event => setForm(prev => ({ ...prev, rate: event.target.value }))}
						placeholder="12.0000"
					/>
				</div>
				<div className="space-y-1.5">
					<Label>Applicability</Label>
					<Select
						value={form.applicability}
						onValueChange={value =>
							setForm(prev => ({ ...prev, applicability: value as ApplicabilityOption }))
						}
					>
						<SelectTrigger className="w-full">
							<SelectValue>
								<span>{form.applicability || "Select applicability"}</span>
							</SelectValue>
						</SelectTrigger>
						<SelectContent>
							{APPLICABILITY_OPTIONS.map(option => (
								<SelectItem key={option} value={option}>
									{option}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
			</div>

			<div className="space-y-1.5">
				<Label>Status</Label>
				<div className="flex flex-wrap gap-4">
					<label className="flex items-center gap-2 text-sm">
						<input
							type="radio"
							checked={form.isActive}
							onChange={() => setForm(prev => ({ ...prev, isActive: true }))}
						/>
						Active
					</label>
					<label className="flex items-center gap-2 text-sm">
						<input
							type="radio"
							checked={!form.isActive}
							onChange={() => setForm(prev => ({ ...prev, isActive: false }))}
						/>
						Inactive
					</label>
				</div>
			</div>
		</div>
	)
}

function TaxTypePreview({ form }: { form: TaxTypeFormState }) {
	return (
		<div className="space-y-4 p-6">
			<div className="space-y-1">
				<h3 className="text-lg font-semibold tracking-tight">Tax Type Preview</h3>
				<p className="text-muted-foreground text-xs">
					Review the code, applicability, and rate before saving.
				</p>
			</div>
			<div className="space-y-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm">
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Code</span>
					<span className="font-mono text-xs">{form.code || "—"}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Name</span>
					<span>{form.name || "—"}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Rate</span>
					<span>{formatRate(form.rate || 0)}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Applicability</span>
					<span
						className={`rounded-full px-2 py-0.5 text-xs font-semibold ${getApplicabilityBadgeClass(form.applicability)}`}
					>
						{form.applicability}
					</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Status</span>
					<span className={form.isActive ? "text-emerald-700" : "text-slate-500"}>
						{form.isActive ? "Active" : "Inactive"}
					</span>
				</div>
			</div>
		</div>
	)
}

function TaxTemplateForm({
	form,
	setForm,
	taxTypes,
	chartAccounts,
}: {
	form: TaxTemplateFormState
	setForm: Dispatch<SetStateAction<TaxTemplateFormState>>
	taxTypes: TaxType[]
	chartAccounts: GlChartAccount[]
}) {
	const [accountSearch, setAccountSearch] = useState("")
	const filteredAccounts = useMemo(() => {
		const search = accountSearch.trim().toLowerCase()
		if (!search) return chartAccounts
		return chartAccounts.filter(account =>
			[account.accountCode, account.title, account.classification ?? ""]
				.join(" ")
				.toLowerCase()
				.includes(search)
		)
	}, [accountSearch, chartAccounts])

	const selectedTaxType = taxTypes.find(taxType => String(taxType.id) === form.taxTypeId)

	function toggleAccountCode(accountCode: string) {
		setForm(prev => ({
			...prev,
			applicableAccountCodes: prev.applicableAccountCodes.includes(accountCode)
				? prev.applicableAccountCodes.filter(code => code !== accountCode)
				: [...prev.applicableAccountCodes, accountCode],
		}))
	}

	return (
		<div className="space-y-4">
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label>Template Name</Label>
					<Input
						value={form.name}
						onChange={event => setForm(prev => ({ ...prev, name: event.target.value }))}
						placeholder="e.g. VAT on supplies"
					/>
				</div>
				<div className="space-y-1.5">
					<Label>Tax Type</Label>
					<Select
						value={form.taxTypeId}
						onValueChange={value => setForm(prev => ({ ...prev, taxTypeId: value ?? "" }))}
					>
						<SelectTrigger className="w-full">
							<SelectValue>
								<span>
									{selectedTaxType
										? `${selectedTaxType.code} · ${selectedTaxType.name}`
										: "Select tax type"}
								</span>
							</SelectValue>
						</SelectTrigger>
						<SelectContent>
							{taxTypes.map(taxType => (
								<SelectItem key={taxType.id} value={String(taxType.id)}>
									{taxType.code} · {taxType.name}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
			</div>

			{selectedTaxType ? (
				<div className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-700">
					This template will compute <strong>{selectedTaxType.name}</strong> at{" "}
					<strong>{formatRate(selectedTaxType.rate)}</strong> for{" "}
					<strong>{selectedTaxType.applicability}</strong>
					-mapped transactions.
				</div>
			) : null}

			<div className="space-y-1.5">
				<Label>Applicable Chart Accounts</Label>
				<Input
					value={accountSearch}
					onChange={event => setAccountSearch(event.target.value)}
					placeholder="Filter account codes or titles"
				/>
				<div className="max-h-72 space-y-2 overflow-y-auto rounded-lg border bg-slate-50 p-3">
					{filteredAccounts.length === 0 ? (
						<p className="text-muted-foreground text-sm">No chart accounts match your search.</p>
					) : (
						filteredAccounts.map(account => {
							const checked = form.applicableAccountCodes.includes(account.accountCode)
							return (
								<label
									key={account.id}
									className="flex cursor-pointer items-start gap-3 rounded-md border bg-white px-3 py-2 text-sm"
								>
									<input
										type="checkbox"
										checked={checked}
										onChange={() => toggleAccountCode(account.accountCode)}
										className="mt-0.5"
									/>
									<div className="min-w-0 flex-1">
										<div className="font-mono text-xs font-semibold text-slate-700">
											{account.accountCode}
										</div>
										<div className="truncate text-slate-700">{account.title}</div>
										{account.classification ? (
											<div className="text-muted-foreground text-xs">{account.classification}</div>
										) : null}
									</div>
								</label>
							)
						})
					)}
				</div>
				<p className="text-muted-foreground text-xs">
					Selected {form.applicableAccountCodes.length} account
					{form.applicableAccountCodes.length === 1 ? "" : "s"}.
				</p>
			</div>

			<div className="space-y-1.5">
				<Label>Description</Label>
				<Textarea
					value={form.description}
					onChange={event => setForm(prev => ({ ...prev, description: event.target.value }))}
					rows={4}
					placeholder="Explain what transactions this template should capture."
				/>
			</div>

			<div className="space-y-1.5">
				<Label>Status</Label>
				<div className="flex flex-wrap gap-4">
					<label className="flex items-center gap-2 text-sm">
						<input
							type="radio"
							checked={form.isActive}
							onChange={() => setForm(prev => ({ ...prev, isActive: true }))}
						/>
						Active
					</label>
					<label className="flex items-center gap-2 text-sm">
						<input
							type="radio"
							checked={!form.isActive}
							onChange={() => setForm(prev => ({ ...prev, isActive: false }))}
						/>
						Inactive
					</label>
				</div>
			</div>
		</div>
	)
}

function TaxTemplatePreview({
	form,
	taxTypes,
}: {
	form: TaxTemplateFormState
	taxTypes: TaxType[]
}) {
	const selectedTaxType = taxTypes.find(taxType => String(taxType.id) === form.taxTypeId)
	return (
		<div className="space-y-4 p-6">
			<div className="space-y-1">
				<h3 className="text-lg font-semibold tracking-tight">Template Preview</h3>
				<p className="text-muted-foreground text-xs">
					Confirm the mapped tax type and account coverage before saving.
				</p>
			</div>
			<div className="space-y-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm">
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Template</span>
					<span>{form.name || "—"}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Tax Type</span>
					<span>{selectedTaxType ? `${selectedTaxType.code} · ${selectedTaxType.name}` : "—"}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Rate</span>
					<span>{selectedTaxType ? formatRate(selectedTaxType.rate) : "—"}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Accounts</span>
					<span>{form.applicableAccountCodes.length}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Status</span>
					<span className={form.isActive ? "text-emerald-700" : "text-slate-500"}>
						{form.isActive ? "Active" : "Inactive"}
					</span>
				</div>
			</div>
			{form.applicableAccountCodes.length > 0 ? (
				<div className="rounded-lg border bg-white p-4">
					<p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
						Selected Accounts
					</p>
					<div className="flex flex-wrap gap-2">
						{form.applicableAccountCodes.map(accountCode => (
							<span
								key={accountCode}
								className="rounded-full bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700"
							>
								{accountCode}
							</span>
						))}
					</div>
				</div>
			) : null}
			{form.description.trim() ? (
				<div className="rounded-lg border bg-slate-50 px-4 py-3 text-sm text-slate-600">
					{form.description}
				</div>
			) : null}
		</div>
	)
}

function TaxComputationForm({
	form,
	setForm,
	taxTypes,
}: {
	form: TaxComputationFormState
	setForm: Dispatch<SetStateAction<TaxComputationFormState>>
	taxTypes: TaxType[]
}) {
	const selectedTaxType = taxTypes.find(taxType => String(taxType.id) === form.taxTypeId)
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-700">
				The computation engine aggregates AP/AR invoice lines matched by template account codes and
				flags missing or mismatched tax assignments for review.
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label>Period</Label>
					<Input
						type="month"
						value={form.period}
						onChange={event => setForm(prev => ({ ...prev, period: event.target.value }))}
					/>
				</div>
				<div className="space-y-1.5">
					<Label>Tax Type</Label>
					<Select
						value={form.taxTypeId}
						onValueChange={value => setForm(prev => ({ ...prev, taxTypeId: value ?? "" }))}
					>
						<SelectTrigger className="w-full">
							<SelectValue>
								<span>
									{selectedTaxType
										? `${selectedTaxType.code} · ${selectedTaxType.name}`
										: "Select active tax type"}
								</span>
							</SelectValue>
						</SelectTrigger>
						<SelectContent>
							{taxTypes.map(taxType => (
								<SelectItem key={taxType.id} value={String(taxType.id)}>
									{taxType.code} · {taxType.name}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
			</div>

			<div className="space-y-1.5">
				<Label>Adjustments</Label>
				<Input
					type="number"
					step="0.01"
					value={form.adjustments}
					onChange={event => setForm(prev => ({ ...prev, adjustments: event.target.value }))}
					placeholder="0.00"
				/>
				<p className="text-muted-foreground text-xs">
					Use negative values for deductions or positive values for manual add-ons.
				</p>
			</div>

			{selectedTaxType ? (
				<div className="rounded-lg border bg-slate-50 px-4 py-3 text-sm text-slate-700">
					<div className="flex items-center justify-between gap-3">
						<span className="font-semibold">Selected Tax</span>
						<span>{selectedTaxType.code}</span>
					</div>
					<div className="mt-2 flex items-center justify-between gap-3">
						<span className="font-semibold">Rate</span>
						<span>{formatRate(selectedTaxType.rate)}</span>
					</div>
					<div className="mt-2 flex items-center justify-between gap-3">
						<span className="font-semibold">Applicability</span>
						<span>{selectedTaxType.applicability}</span>
					</div>
				</div>
			) : null}
		</div>
	)
}

function TaxComputationPreview({
	form,
	taxTypes,
}: {
	form: TaxComputationFormState
	taxTypes: TaxType[]
}) {
	const selectedTaxType = taxTypes.find(taxType => String(taxType.id) === form.taxTypeId)
	return (
		<div className="space-y-4 p-6">
			<div className="space-y-1">
				<h3 className="text-lg font-semibold tracking-tight">Computation Preview</h3>
				<p className="text-muted-foreground text-xs">
					This will compute a draft tax record for the selected month and tax type.
				</p>
			</div>
			<div className="space-y-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm">
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Period</span>
					<span>{form.period ? formatMonthPeriod(form.period) : "—"}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Tax Type</span>
					<span>{selectedTaxType ? `${selectedTaxType.code} · ${selectedTaxType.name}` : "—"}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Rate</span>
					<span>{selectedTaxType ? formatRate(selectedTaxType.rate) : "—"}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Adjustments</span>
					<span>{formatCurrency(form.adjustments || 0)}</span>
				</div>
			</div>
			<div className="rounded-lg border bg-white px-4 py-3 text-xs text-slate-500">
				If matching lines are missing tax assignments, the computation will still save the draft and
				surface validation issues for cleanup.
			</div>
		</div>
	)
}

function LastComputationSummary({ result }: { result: TaxComputationResult }) {
	return (
		<div className="space-y-4 rounded-lg border bg-white p-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div>
					<h3 className="text-base font-semibold">Latest Computation Result</h3>
					<p className="text-muted-foreground text-xs">
						{result.record.referenceNo} · {result.record.taxTypeCode} ·{" "}
						{formatMonthPeriod(result.record.period)}
					</p>
				</div>
				<div className="flex flex-wrap gap-2 text-xs">
					<span className="rounded-full bg-slate-100 px-2 py-1 font-medium text-slate-700">
						Matched lines: {result.matchedLineCount}
					</span>
					<span
						className={`rounded-full px-2 py-1 font-medium ${result.validationIssues.length > 0 ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"}`}
					>
						Validation issues: {result.validationIssues.length}
					</span>
				</div>
			</div>

			<div className="grid gap-3 md:grid-cols-4">
				<div className="rounded-lg border bg-slate-50 px-3 py-2">
					<p className="text-muted-foreground text-xs">Taxable Amount</p>
					<p className="text-sm font-semibold">{formatCurrency(result.record.taxableAmount)}</p>
				</div>
				<div className="rounded-lg border bg-slate-50 px-3 py-2">
					<p className="text-muted-foreground text-xs">Computed Tax</p>
					<p className="text-sm font-semibold">{formatCurrency(result.record.computedTax)}</p>
				</div>
				<div className="rounded-lg border bg-slate-50 px-3 py-2">
					<p className="text-muted-foreground text-xs">Adjustments</p>
					<p className="text-sm font-semibold">{formatCurrency(result.record.adjustments)}</p>
				</div>
				<div className="rounded-lg border bg-slate-50 px-3 py-2">
					<p className="text-muted-foreground text-xs">Final Tax Due</p>
					<p className="text-sm font-semibold text-emerald-700">
						{formatCurrency(result.record.finalTax)}
					</p>
				</div>
			</div>

			{result.validationIssues.length === 0 ? (
				<div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
					No validation issues were found in the matched AP/AR transactions for this computation.
				</div>
			) : (
				<div className="space-y-3">
					<div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700">
						Review the flagged lines below before marking this computation as Filed.
					</div>
					<ModuleTableShell>
						<table className="min-w-180 w-full border-collapse text-sm">
							<thead>
								<tr className="border-b bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
									<th className="px-3 py-2.5">Source</th>
									<th className="px-3 py-2.5">Invoice</th>
									<th className="px-3 py-2.5">Line</th>
									<th className="px-3 py-2.5">Account</th>
									<th className="px-3 py-2.5">Issue</th>
								</tr>
							</thead>
							<tbody>
								{result.validationIssues.map(issue => (
									<tr
										key={`${issue.source}-${issue.invoiceId}-${issue.lineId}`}
										className="border-b last:border-0"
									>
										<td className="px-3 py-2.5 font-medium">{issue.source}</td>
										<td className="px-3 py-2.5 font-mono text-xs">{issue.invoiceNo}</td>
										<td className="px-3 py-2.5">Line {issue.lineNo}</td>
										<td className="px-3 py-2.5 font-mono text-xs">{issue.accountCode ?? "—"}</td>
										<td className="px-3 py-2.5 text-slate-600">{issue.message}</td>
									</tr>
								))}
							</tbody>
						</table>
					</ModuleTableShell>
				</div>
			)}
		</div>
	)
}

export function TaxManagementWorkbench() {
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const queryEnabled = !isSessionLoading

	const taxTypesQuery = useTaxTypesQuery(undefined, queryEnabled)
	const taxTemplatesQuery = useTaxTemplatesQuery(undefined, queryEnabled)
	const taxComputationsQuery = useTaxComputationsQuery(undefined, queryEnabled)
	const chartAccountsQuery = useGlChartAccountsQuery({ isActive: true }, queryEnabled)

	const createTaxTypeMutation = useCreateTaxTypeMutation()
	const updateTaxTypeMutation = useUpdateTaxTypeMutation()
	const deleteTaxTypeMutation = useDeleteTaxTypeMutation()
	const createTaxTemplateMutation = useCreateTaxTemplateMutation()
	const updateTaxTemplateMutation = useUpdateTaxTemplateMutation()
	const deleteTaxTemplateMutation = useDeleteTaxTemplateMutation()
	const createTaxComputationMutation = useCreateTaxComputationMutation()
	const setTaxComputationStatusMutation = useSetTaxComputationStatusMutation()

	const taxTypes = taxTypesQuery.data ?? []
	const taxTemplates = taxTemplatesQuery.data ?? []
	const taxComputations = taxComputationsQuery.data ?? []
	const chartAccounts = chartAccountsQuery.data ?? []
	const eligibleComputationTaxTypes = useMemo(
		() => taxTypes.filter(taxType => taxType.isActive && taxType.applicability !== "Payroll"),
		[taxTypes]
	)

	const [activeTab, setActiveTab] = useState<WorkspaceTab>("types")
	const [search, setSearch] = useState("")
	const [computationStatusFilter, setComputationStatusFilter] =
		useState<ComputationStatusFilter>("All")
	const [lastComputationResult, setLastComputationResult] = useState<TaxComputationResult | null>(
		null
	)

	const [isTaxTypeModalOpen, setIsTaxTypeModalOpen] = useState(false)
	const [editingTaxType, setEditingTaxType] = useState<TaxType | null>(null)
	const [taxTypeForm, setTaxTypeForm] = useState<TaxTypeFormState>(buildEmptyTaxTypeForm())
	const [taxTypeError, setTaxTypeError] = useState<string | null>(null)

	const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false)
	const [editingTemplate, setEditingTemplate] = useState<TaxTemplate | null>(null)
	const [templateForm, setTemplateForm] = useState<TaxTemplateFormState>(
		buildEmptyTaxTemplateForm()
	)
	const [templateError, setTemplateError] = useState<string | null>(null)

	const [isComputationModalOpen, setIsComputationModalOpen] = useState(false)
	const [computationForm, setComputationForm] = useState<TaxComputationFormState>(
		buildEmptyTaxComputationForm()
	)
	const [computationError, setComputationError] = useState<string | null>(null)

	const filteredTaxTypes = useMemo(() => {
		const needle = search.trim().toLowerCase()
		if (!needle) return taxTypes
		return taxTypes.filter(taxType =>
			[taxType.code, taxType.name, taxType.applicability].join(" ").toLowerCase().includes(needle)
		)
	}, [search, taxTypes])

	const filteredTaxTemplates = useMemo(() => {
		const needle = search.trim().toLowerCase()
		if (!needle) return taxTemplates
		return taxTemplates.filter(template =>
			[
				template.name,
				template.taxTypeCode,
				template.taxTypeName,
				template.description ?? "",
				...template.applicableAccountCodes,
			]
				.join(" ")
				.toLowerCase()
				.includes(needle)
		)
	}, [search, taxTemplates])

	const filteredTaxComputations = useMemo(() => {
		const needle = search.trim().toLowerCase()
		return taxComputations.filter(record => {
			if (computationStatusFilter !== "All" && record.status !== computationStatusFilter) {
				return false
			}
			if (!needle) return true
			return [
				record.referenceNo,
				record.taxTypeCode,
				record.taxTypeName,
				record.period,
				record.status,
			]
				.join(" ")
				.toLowerCase()
				.includes(needle)
		})
	}, [computationStatusFilter, search, taxComputations])

	const metrics = useMemo(
		() => ({
			taxTypes: taxTypes.length,
			activeTaxTypes: taxTypes.filter(taxType => taxType.isActive).length,
			activeTemplates: taxTemplates.filter(template => template.isActive).length,
			draftComputations: taxComputations.filter(record => record.status === "Draft").length,
			latestIssues: lastComputationResult?.validationIssues.length ?? 0,
		}),
		[lastComputationResult?.validationIssues.length, taxComputations, taxTemplates, taxTypes]
	)

	const isLoading =
		taxTypesQuery.isLoading ||
		taxTemplatesQuery.isLoading ||
		taxComputationsQuery.isLoading ||
		chartAccountsQuery.isLoading

	function resetTaxTypeModal() {
		setEditingTaxType(null)
		setTaxTypeForm(buildEmptyTaxTypeForm())
		setTaxTypeError(null)
	}

	function openCreateTaxType() {
		resetTaxTypeModal()
		setIsTaxTypeModalOpen(true)
	}

	function openEditTaxType(taxType: TaxType) {
		setEditingTaxType(taxType)
		setTaxTypeForm(mapTaxTypeToForm(taxType))
		setTaxTypeError(null)
		setIsTaxTypeModalOpen(true)
	}

	function validateTaxTypeForm(form: TaxTypeFormState) {
		if (!form.code.trim()) return "Tax code is required."
		if (!form.name.trim()) return "Tax name is required."
		if (form.rate.trim().length === 0) return "Tax rate is required."
		if (Number(form.rate) < 0 || Number.isNaN(Number(form.rate))) {
			return "Tax rate must be a valid non-negative number."
		}
		return null
	}

	async function handleSaveTaxType() {
		const validationError = validateTaxTypeForm(taxTypeForm)
		if (validationError) {
			setTaxTypeError(validationError)
			return
		}

		const payload = {
			code: taxTypeForm.code.trim().toUpperCase(),
			name: taxTypeForm.name.trim(),
			rate: Number(taxTypeForm.rate).toFixed(4),
			applicability: taxTypeForm.applicability,
			isActive: taxTypeForm.isActive,
		}

		try {
			if (editingTaxType) {
				await updateTaxTypeMutation.mutateAsync({ id: editingTaxType.id, ...payload })
				toast.success(`${editingTaxType.code} updated.`)
			} else {
				await createTaxTypeMutation.mutateAsync(payload)
				toast.success("Tax type created.")
			}
			setIsTaxTypeModalOpen(false)
			resetTaxTypeModal()
		} catch (error) {
			setTaxTypeError(getErrorMessage(error, "Failed to save tax type."))
		}
	}

	async function handleDeleteTaxType(taxType: TaxType) {
		if (!window.confirm(`Delete tax type ${taxType.code}?`)) return
		try {
			await deleteTaxTypeMutation.mutateAsync({ id: taxType.id })
			toast.success(`${taxType.code} deleted.`)
		} catch (error) {
			toast.error(getErrorMessage(error, "Failed to delete tax type."))
		}
	}

	function resetTemplateModal() {
		setEditingTemplate(null)
		setTemplateForm(buildEmptyTaxTemplateForm())
		setTemplateError(null)
	}

	function openCreateTemplate() {
		resetTemplateModal()
		setIsTemplateModalOpen(true)
	}

	function openEditTemplate(template: TaxTemplate) {
		setEditingTemplate(template)
		setTemplateForm(mapTaxTemplateToForm(template))
		setTemplateError(null)
		setIsTemplateModalOpen(true)
	}

	function validateTemplateForm(form: TaxTemplateFormState) {
		if (!form.name.trim()) return "Template name is required."
		if (!form.taxTypeId) return "Tax type is required."
		if (form.applicableAccountCodes.length === 0) {
			return "Select at least one chart account for this template."
		}
		return null
	}

	async function handleSaveTemplate() {
		const validationError = validateTemplateForm(templateForm)
		if (validationError) {
			setTemplateError(validationError)
			return
		}

		const payload = {
			name: templateForm.name.trim(),
			taxTypeId: Number(templateForm.taxTypeId),
			applicableAccountCodes: [...templateForm.applicableAccountCodes],
			description: templateForm.description.trim() || undefined,
			isActive: templateForm.isActive,
		}

		try {
			if (editingTemplate) {
				await updateTaxTemplateMutation.mutateAsync({ id: editingTemplate.id, ...payload })
				toast.success(`${editingTemplate.name} updated.`)
			} else {
				await createTaxTemplateMutation.mutateAsync(payload)
				toast.success("Tax template created.")
			}
			setIsTemplateModalOpen(false)
			resetTemplateModal()
		} catch (error) {
			setTemplateError(getErrorMessage(error, "Failed to save tax template."))
		}
	}

	async function handleDeleteTemplate(template: TaxTemplate) {
		if (!window.confirm(`Delete template ${template.name}?`)) return
		try {
			await deleteTaxTemplateMutation.mutateAsync({ id: template.id })
			toast.success(`${template.name} deleted.`)
		} catch (error) {
			toast.error(getErrorMessage(error, "Failed to delete tax template."))
		}
	}

	function resetComputationModal() {
		setComputationForm(buildEmptyTaxComputationForm())
		setComputationError(null)
	}

	function openComputeTax() {
		resetComputationModal()
		setIsComputationModalOpen(true)
	}

	function validateComputationForm(form: TaxComputationFormState) {
		if (!form.period) return "Computation period is required."
		if (!form.taxTypeId) return "Choose a tax type to compute."
		if (Number.isNaN(Number(form.adjustments))) {
			return "Adjustments must be a valid number."
		}
		return null
	}

	async function handleRunComputation() {
		const validationError = validateComputationForm(computationForm)
		if (validationError) {
			setComputationError(validationError)
			return
		}

		try {
			const result = await createTaxComputationMutation.mutateAsync({
				period: computationForm.period,
				taxTypeId: Number(computationForm.taxTypeId),
				adjustments: Number(computationForm.adjustments || 0).toFixed(2),
			})
			setLastComputationResult(result)
			setIsComputationModalOpen(false)
			resetComputationModal()
			toast.success(`${result.record.referenceNo} computed.`)
			if (result.validationIssues.length > 0) {
				toast.warning(`${result.validationIssues.length} validation issue(s) require review.`)
			}
		} catch (error) {
			setComputationError(getErrorMessage(error, "Failed to compute tax record."))
		}
	}

	async function handleAdvanceComputation(
		record: TaxComputationRecord,
		nextStatus: TaxComputationRecord["status"]
	) {
		try {
			const updated = await setTaxComputationStatusMutation.mutateAsync({
				id: record.id,
				status: nextStatus,
			})
			setLastComputationResult(current =>
				current && current.record.id === updated.id ? { ...current, record: updated } : current
			)
			toast.success(`${updated.referenceNo} marked ${nextStatus}.`)
		} catch (error) {
			toast.error(getErrorMessage(error, `Failed to move computation to ${nextStatus}.`))
		}
	}

	const headerAction =
		activeTab === "types" ? (
			<Button type="button" onClick={openCreateTaxType}>
				+ New Tax Type
			</Button>
		) : activeTab === "templates" ? (
			<Button type="button" onClick={openCreateTemplate}>
				+ New Template
			</Button>
		) : (
			<Button
				type="button"
				onClick={openComputeTax}
				disabled={eligibleComputationTaxTypes.length === 0}
			>
				+ Compute Tax
			</Button>
		)

	if (isSessionLoading || (isLoading && taxTypes.length === 0 && taxTemplates.length === 0)) {
		return (
			<PsmsModulePage
				title="Tax Management"
				description="Manage tax types, schedule templates, and computed tax obligations across AP and AR."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessAnyCapability(currentRole, ["module.accounting.tax-management" as AppCapability])) {
		return (
			<PsmsModulePage
				title="Tax Management"
				description="Manage tax types, schedule templates, and computed tax obligations across AP and AR."
			>
				<div className="text-muted-foreground rounded-lg border bg-white p-8 text-sm">
					You do not have access to the Tax Management module.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Tax Management"
			description="Maintain tax master data, map schedule templates to chart accounts, and compute tax due from AP/AR activity."
			headerChildren={headerAction}
		>
			<div className="space-y-4">
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Tax Types"
						value={metrics.activeTaxTypes}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Active Templates"
						value={metrics.activeTemplates}
						icon={<HugeiconsIcon icon={BookmarkCheck01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Draft Computations"
						value={metrics.draftComputations}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Latest Issues"
						value={metrics.latestIssues}
						icon={<HugeiconsIcon icon={AlertCircleIcon} className="size-5" />}
					/>
				</div>

				<Tabs value={activeTab} onValueChange={value => setActiveTab(value as WorkspaceTab)}>
					<TabsList className="border-border/70 bg-muted/30 flex h-auto flex-wrap gap-1 rounded-xl border p-1.5">
						{WORKSPACE_TABS.map(tab => (
							<TabsTrigger
								key={tab}
								value={tab}
								className="data-[state=active]:bg-primary rounded-lg px-4 py-2 text-sm font-medium capitalize transition-colors data-[state=active]:text-white"
							>
								{tab === "types"
									? `Tax Types (${metrics.taxTypes})`
									: tab === "templates"
										? `Templates (${taxTemplates.length})`
										: `Computations (${taxComputations.length})`}
							</TabsTrigger>
						))}
					</TabsList>

					<TabsContent value="types" className="space-y-4">
						<div className="rounded-lg border bg-white p-4">
							<Input
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder="Search by code, name, or applicability"
							/>
							<ModuleTableShell>
								<table className="min-w-160 w-full border-collapse text-sm">
									<thead>
										<tr className="border-b bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
											<th className="px-3 py-2.5">Code</th>
											<th className="px-3 py-2.5">Name</th>
											<th className="px-3 py-2.5">Rate</th>
											<th className="px-3 py-2.5">Applicability</th>
											<th className="px-3 py-2.5">Status</th>
											<th className="px-3 py-2.5">Updated</th>
											<th className="px-3 py-2.5 text-right">Actions</th>
										</tr>
									</thead>
									<tbody>
										{filteredTaxTypes.length === 0 ? (
											<tr>
												<td colSpan={7} className="text-muted-foreground px-3 py-8 text-center">
													No tax types found.
												</td>
											</tr>
										) : (
											filteredTaxTypes.map(taxType => (
												<tr key={taxType.id} className="border-b last:border-0 hover:bg-slate-50">
													<td className="px-3 py-2.5 font-mono text-xs font-semibold text-slate-700">
														{taxType.code}
													</td>
													<td className="px-3 py-2.5 font-medium">{taxType.name}</td>
													<td className="px-3 py-2.5">{formatRate(taxType.rate)}</td>
													<td className="px-3 py-2.5">
														<span
															className={`rounded-full px-2 py-0.5 text-xs font-semibold ${getApplicabilityBadgeClass(taxType.applicability)}`}
														>
															{taxType.applicability}
														</span>
													</td>
													<td className="px-3 py-2.5">
														<span
															className={`rounded-full px-2 py-0.5 text-xs font-semibold ${taxType.isActive ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}
														>
															{taxType.isActive ? "Active" : "Inactive"}
														</span>
													</td>
													<td className="px-3 py-2.5 text-slate-500">
														{formatDateTime(taxType.updatedAt)}
													</td>
													<td className="px-3 py-2.5 text-right">
														<DataTableRowActions
															row={taxType}
															onEdit={openEditTaxType}
															onDelete={handleDeleteTaxType}
														/>
													</td>
												</tr>
											))
										)}
									</tbody>
								</table>
							</ModuleTableShell>
						</div>
					</TabsContent>

					<TabsContent value="templates" className="space-y-4">
						<div className="rounded-lg border bg-white p-4">
							<Input
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder="Search template name, tax type, or account code"
							/>
							<ModuleTableShell>
								<table className="min-w-190 w-full border-collapse text-sm">
									<thead>
										<tr className="border-b bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
											<th className="px-3 py-2.5">Template</th>
											<th className="px-3 py-2.5">Tax Type</th>
											<th className="px-3 py-2.5">Rate</th>
											<th className="px-3 py-2.5">Accounts</th>
											<th className="px-3 py-2.5">Status</th>
											<th className="px-3 py-2.5">Updated</th>
											<th className="px-3 py-2.5 text-right">Actions</th>
										</tr>
									</thead>
									<tbody>
										{filteredTaxTemplates.length === 0 ? (
											<tr>
												<td colSpan={7} className="text-muted-foreground px-3 py-8 text-center">
													No templates found.
												</td>
											</tr>
										) : (
											filteredTaxTemplates.map(template => (
												<tr key={template.id} className="border-b last:border-0 hover:bg-slate-50">
													<td className="px-3 py-2.5">
														<div className="font-medium">{template.name}</div>
														{template.description ? (
															<div className="text-muted-foreground mt-1 max-w-96 text-xs">
																{template.description}
															</div>
														) : null}
													</td>
													<td className="px-3 py-2.5">
														<div className="font-mono text-xs font-semibold text-slate-700">
															{template.taxTypeCode}
														</div>
														<div className="text-slate-600">{template.taxTypeName}</div>
													</td>
													<td className="px-3 py-2.5">{formatRate(template.taxRate)}</td>
													<td className="px-3 py-2.5">
														<div className="flex flex-wrap gap-1">
															{template.applicableAccountCodes.slice(0, 4).map(accountCode => (
																<span
																	key={accountCode}
																	className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700"
																>
																	{accountCode}
																</span>
															))}
															{template.applicableAccountCodes.length > 4 ? (
																<span className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700">
																	+{template.applicableAccountCodes.length - 4} more
																</span>
															) : null}
														</div>
													</td>
													<td className="px-3 py-2.5">
														<span
															className={`rounded-full px-2 py-0.5 text-xs font-semibold ${template.isActive ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}
														>
															{template.isActive ? "Active" : "Inactive"}
														</span>
													</td>
													<td className="px-3 py-2.5 text-slate-500">
														{formatDateTime(template.updatedAt)}
													</td>
													<td className="px-3 py-2.5 text-right">
														<DataTableRowActions
															row={template}
															onEdit={openEditTemplate}
															onDelete={handleDeleteTemplate}
														/>
													</td>
												</tr>
											))
										)}
									</tbody>
								</table>
							</ModuleTableShell>
						</div>
					</TabsContent>

					<TabsContent value="computations" className="space-y-4">
						<div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
							Payroll-only tax types can be maintained as master data, but computation is currently
							live for AP and AR transactions only.
						</div>

						{lastComputationResult ? (
							<LastComputationSummary result={lastComputationResult} />
						) : null}

						<div className="rounded-lg border bg-white p-4">
							<div className="space-y-3">
								<StepperTabs
									value={computationStatusFilter}
									onValueChange={value =>
										setComputationStatusFilter(value as ComputationStatusFilter)
									}
									items={COMPUTATION_STATUS_FILTERS.map(status => ({
										value: status,
										label: status,
										count:
											status === "All"
												? taxComputations.length
												: taxComputations.filter(record => record.status === status).length,
									}))}
								/>
								<Input
									value={search}
									onChange={event => setSearch(event.target.value)}
									placeholder="Search reference, tax type, period, or status"
								/>
							</div>
							<ModuleTableShell>
								<table className="min-w-200 w-full border-collapse text-sm">
									<thead>
										<tr className="border-b bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
											<th className="px-3 py-2.5">Reference</th>
											<th className="px-3 py-2.5">Period</th>
											<th className="px-3 py-2.5">Tax Type</th>
											<th className="px-3 py-2.5 text-right">Taxable</th>
											<th className="px-3 py-2.5 text-right">Computed</th>
											<th className="px-3 py-2.5 text-right">Adjustments</th>
											<th className="px-3 py-2.5 text-right">Final</th>
											<th className="px-3 py-2.5">Status</th>
											<th className="px-3 py-2.5">Updated</th>
											<th className="px-3 py-2.5 text-right">Actions</th>
										</tr>
									</thead>
									<tbody>
										{filteredTaxComputations.length === 0 ? (
											<tr>
												<td colSpan={10} className="text-muted-foreground px-3 py-8 text-center">
													No tax computations found.
												</td>
											</tr>
										) : (
											filteredTaxComputations.map(record => (
												<tr key={record.id} className="border-b last:border-0 hover:bg-slate-50">
													<td className="px-3 py-2.5 font-mono text-xs font-semibold text-slate-700">
														{record.referenceNo}
													</td>
													<td className="px-3 py-2.5">{formatMonthPeriod(record.period)}</td>
													<td className="px-3 py-2.5">
														<div className="font-mono text-xs font-semibold text-slate-700">
															{record.taxTypeCode}
														</div>
														<div className="text-slate-600">{record.taxTypeName}</div>
													</td>
													<td className="px-3 py-2.5 text-right font-semibold">
														{formatCurrency(record.taxableAmount)}
													</td>
													<td className="px-3 py-2.5 text-right">
														{formatCurrency(record.computedTax)}
													</td>
													<td className="px-3 py-2.5 text-right">
														{formatCurrency(record.adjustments)}
													</td>
													<td className="px-3 py-2.5 text-right font-semibold text-emerald-700">
														{formatCurrency(record.finalTax)}
													</td>
													<td className="px-3 py-2.5">
														<span
															className={`rounded-full px-2 py-0.5 text-xs font-semibold ${getComputationStatusBadgeClass(record.status)}`}
														>
															{record.status}
														</span>
													</td>
													<td className="px-3 py-2.5 text-slate-500">
														{formatDateTime(record.updatedAt)}
													</td>
													<td className="px-3 py-2.5 text-right">
														<DataTableRowActions
															row={record}
															onEdit={undefined}
															onDelete={undefined}
															customActions={[
																...(record.status === "Draft"
																	? [
																			{
																				label: "Mark Filed",
																				onClick: (target: TaxComputationRecord) =>
																					void handleAdvanceComputation(target, "Filed"),
																			},
																		]
																	: []),
																...(record.status === "Filed"
																	? [
																			{
																				label: "Mark Paid",
																				onClick: (target: TaxComputationRecord) =>
																					void handleAdvanceComputation(target, "Paid"),
																			},
																		]
																	: []),
															]}
														/>
													</td>
												</tr>
											))
										)}
									</tbody>
								</table>
							</ModuleTableShell>
						</div>
					</TabsContent>
				</Tabs>

				{taxTypesQuery.error || taxTemplatesQuery.error || taxComputationsQuery.error ? (
					<p className="text-sm text-rose-600">
						Some tax management data failed to load. Refresh the page or try again in a moment.
					</p>
				) : null}
			</div>

			<CreateRecordModal
				open={isTaxTypeModalOpen}
				onOpenChange={open => {
					setIsTaxTypeModalOpen(open)
					if (!open) resetTaxTypeModal()
				}}
				title={editingTaxType ? `Edit ${editingTaxType.code}` : "Create Tax Type"}
				description="Define a reusable tax type with an applicability scope and rate."
				createLabel={editingTaxType ? "Save Changes" : "Create Tax Type"}
				form={<TaxTypeForm form={taxTypeForm} setForm={setTaxTypeForm} />}
				preview={<TaxTypePreview form={taxTypeForm} />}
				onCreate={handleSaveTaxType}
				error={taxTypeError}
				isLoading={createTaxTypeMutation.isPending || updateTaxTypeMutation.isPending}
			/>

			<CreateRecordModal
				open={isTemplateModalOpen}
				onOpenChange={open => {
					setIsTemplateModalOpen(open)
					if (!open) resetTemplateModal()
				}}
				title={editingTemplate ? `Edit ${editingTemplate.name}` : "Create Tax Template"}
				description="Map a tax type to one or more GL account codes so computations can aggregate AP/AR activity."
				createLabel={editingTemplate ? "Save Changes" : "Create Template"}
				form={
					<TaxTemplateForm
						form={templateForm}
						setForm={setTemplateForm}
						taxTypes={taxTypes}
						chartAccounts={chartAccounts}
					/>
				}
				preview={<TaxTemplatePreview form={templateForm} taxTypes={taxTypes} />}
				onCreate={handleSaveTemplate}
				error={templateError}
				isLoading={createTaxTemplateMutation.isPending || updateTaxTemplateMutation.isPending}
			/>

			<CreateRecordModal
				open={isComputationModalOpen}
				onOpenChange={open => {
					setIsComputationModalOpen(open)
					if (!open) resetComputationModal()
				}}
				title="Compute Tax"
				description="Generate or refresh a draft tax computation for a given month and tax type."
				createLabel="Run Computation"
				form={
					<TaxComputationForm
						form={computationForm}
						setForm={setComputationForm}
						taxTypes={eligibleComputationTaxTypes}
					/>
				}
				preview={
					<TaxComputationPreview form={computationForm} taxTypes={eligibleComputationTaxTypes} />
				}
				onCreate={handleRunComputation}
				error={computationError}
				isLoading={createTaxComputationMutation.isPending}
			/>
		</PsmsModulePage>
	)
}
