"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import {
	BookmarkCheck01Icon,
	CheckmarkCircle02Icon,
	File01Icon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import type { AppCapability } from "@repo/contracts"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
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

export type AccountType = "Asset" | "Liability" | "Revenue" | "Expense" | "Equity"

export type TaxClient = {
	id: string
	businessPermitId: string
	businessName: string
	businessCategory: string
}

export type ChartOfAccount = {
	id: string
	accountNumber: string
	accountName: string
	accountType: AccountType
	normalBalance: "Debit" | "Credit"
	description: string
	status: "Active" | "Inactive"
	clientId?: string
	clientName?: string
}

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

const ACCOUNT_TYPES: AccountType[] = ["Asset", "Liability", "Revenue", "Expense", "Equity"]

type COATypeFilter = "All" | AccountType

type COADraft = {
	accountNumber: string
	accountName: string
	accountType: AccountType
	normalBalance: "Debit" | "Credit"
	description: string
	status: "Active" | "Inactive"
	clientId: string
	clientName: string
}

// ─── Default data ─────────────────────────────────────────────────────────────

export const DEFAULT_COA_ACCOUNTS: ChartOfAccount[] = [
	// Assets
	{
		id: "coa-1000",
		accountNumber: "1000",
		accountName: "Cash and Cash Equivalents",
		accountType: "Asset",
		normalBalance: "Debit",
		description: "Currency, bank deposits, and short-term liquid investments.",
		status: "Active",
	},
	{
		id: "coa-1010",
		accountNumber: "1010",
		accountName: "Accounts Receivable",
		accountType: "Asset",
		normalBalance: "Debit",
		description: "Amounts owed to the organization by clients or customers.",
		status: "Active",
	},
	{
		id: "coa-1020",
		accountNumber: "1020",
		accountName: "Inventories",
		accountType: "Asset",
		normalBalance: "Debit",
		description: "Goods and supplies held for operational use or resale.",
		status: "Active",
	},
	{
		id: "coa-1030",
		accountNumber: "1030",
		accountName: "Prepaid Expenses",
		accountType: "Asset",
		normalBalance: "Debit",
		description: "Expenses paid in advance pending future consumption.",
		status: "Active",
	},
	{
		id: "coa-1500",
		accountNumber: "1500",
		accountName: "Property, Plant and Equipment",
		accountType: "Asset",
		normalBalance: "Debit",
		description: "Long-term tangible assets used in operations.",
		status: "Active",
	},
	// Liabilities
	{
		id: "coa-2000",
		accountNumber: "2000",
		accountName: "Accounts Payable",
		accountType: "Liability",
		normalBalance: "Credit",
		description: "Amounts owed to suppliers and vendors for goods or services.",
		status: "Active",
	},
	{
		id: "coa-2010",
		accountNumber: "2010",
		accountName: "Accrued Liabilities",
		accountType: "Liability",
		normalBalance: "Credit",
		description: "Expenses incurred but not yet paid at period-end.",
		status: "Active",
	},
	{
		id: "coa-2020",
		accountNumber: "2020",
		accountName: "Loans Payable",
		accountType: "Liability",
		normalBalance: "Credit",
		description: "Outstanding principal on formal loan obligations.",
		status: "Active",
	},
	// Equity
	{
		id: "coa-3000",
		accountNumber: "3000",
		accountName: "Government Equity",
		accountType: "Equity",
		normalBalance: "Credit",
		description: "Net assets owned by the government entity.",
		status: "Active",
	},
	{
		id: "coa-3010",
		accountNumber: "3010",
		accountName: "Retained Earnings",
		accountType: "Equity",
		normalBalance: "Credit",
		description: "Accumulated earnings retained in the organization.",
		status: "Active",
	},
	// Revenue
	{
		id: "coa-4000",
		accountNumber: "4000",
		accountName: "Revenue from Services",
		accountType: "Revenue",
		normalBalance: "Credit",
		description: "Income earned from service delivery activities.",
		status: "Active",
	},
	{
		id: "coa-4010",
		accountNumber: "4010",
		accountName: "Tax Revenue",
		accountType: "Revenue",
		normalBalance: "Credit",
		description: "Revenue collected from taxes and assessments.",
		status: "Active",
	},
	{
		id: "coa-4020",
		accountNumber: "4020",
		accountName: "Grants and Subsidies",
		accountType: "Revenue",
		normalBalance: "Credit",
		description: "Funds received from government or donor grants.",
		status: "Active",
	},
	// Expenses
	{
		id: "coa-5000",
		accountNumber: "5000",
		accountName: "Personnel Services",
		accountType: "Expense",
		normalBalance: "Debit",
		description: "Salaries, wages, and related personnel costs.",
		status: "Active",
	},
	{
		id: "coa-5010",
		accountNumber: "5010",
		accountName: "Maintenance and Operations",
		accountType: "Expense",
		normalBalance: "Debit",
		description: "Costs to maintain facilities and sustain operations.",
		status: "Active",
	},
	{
		id: "coa-5020",
		accountNumber: "5020",
		accountName: "Capital Outlay",
		accountType: "Expense",
		normalBalance: "Debit",
		description: "Expenditures for acquisition of capital assets.",
		status: "Active",
	},
]

export function ClientDetailsOverlay({
	client,
	open,
	onOpenChange,
}: {
	client: TaxClient | null
	open: boolean
	onOpenChange: (open: boolean) => void
}) {
	if (!client || !open) return null

	return (
		<div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
			<div
				className="animate-in fade-in fixed inset-0 bg-black/40 backdrop-blur-sm duration-200"
				onClick={() => onOpenChange(false)}
			/>
			<div className="animate-in zoom-in-95 bg-background relative w-full max-w-lg overflow-hidden rounded-xl border shadow-2xl duration-200">
				<div className="bg-muted/50 flex items-center justify-between border-b px-6 py-4">
					<div className="flex items-center gap-3">
						<div className="flex h-10 w-10 items-center justify-center rounded-lg bg-orange-100 text-orange-600 dark:bg-orange-950/40 dark:text-orange-400">
							<HugeiconsIcon icon={CheckmarkCircle02Icon} size={20} />
						</div>
						<div>
							<h3 className="dark:text-foreground text-lg font-bold text-slate-900">
								{client.businessName}
							</h3>
							<p className="text-xs font-medium tracking-wider text-slate-500 uppercase dark:text-slate-400">
								Client Profile
							</p>
						</div>
					</div>
					<button
						onClick={() => onOpenChange(false)}
						className="dark:hover:bg-muted/65 rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:text-slate-300"
					>
						<HugeiconsIcon icon={CheckmarkCircle02Icon} size={20} className="rotate-45" />
					</button>
				</div>

				<div className="space-y-6 p-6">
					<div className="grid grid-cols-2 gap-4">
						<div className="space-y-1">
							<span className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
								Business Permit ID
							</span>
							<p className="font-mono text-sm font-semibold text-slate-700 dark:text-slate-300">
								{client.businessPermitId}
							</p>
						</div>
						<div className="space-y-1">
							<span className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
								Category
							</span>
							<p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
								{client.businessCategory}
							</p>
						</div>
					</div>

					<div className="bg-muted/50 dark:border-border rounded-xl border border-slate-100 p-4">
						<h4 className="mb-3 text-xs font-bold tracking-widest text-slate-500 uppercase dark:text-slate-400">
							Recent Activity
						</h4>
						<div className="space-y-3">
							<div className="flex items-start gap-3">
								<div className="mt-1 h-2 w-2 rounded-full bg-emerald-500" />
								<div>
									<p className="text-sm font-medium text-slate-700 dark:text-slate-300">
										Journal Entry Posted
									</p>
									<p className="text-xs text-slate-500 dark:text-slate-400">
										JE-2026-0001 • Opening Investment
									</p>
								</div>
								<span className="ml-auto text-[10px] font-medium text-slate-400">Jan 01</span>
							</div>
							<div className="flex items-start gap-3">
								<div className="mt-1 h-2 w-2 rounded-full bg-blue-500" />
								<div>
									<p className="text-sm font-medium text-slate-700 dark:text-slate-300">
										Service Rendered
									</p>
									<p className="text-xs text-slate-500 dark:text-slate-400">
										JE-2026-0004 • $2,000.00
									</p>
								</div>
								<span className="ml-auto text-[10px] font-medium text-slate-400">Jan 20</span>
							</div>
						</div>
					</div>

					<div className="flex gap-3">
						<Button variant="outline" className="flex-1" onClick={() => onOpenChange(false)}>
							Close
						</Button>
						<Button className="flex-1 bg-orange-600 text-white shadow-lg shadow-orange-200 hover:bg-orange-700">
							View Ledger
						</Button>
					</div>
				</div>
			</div>
		</div>
	)
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

export function getAccountTypeClass(type: string) {
	switch (type) {
		case "Asset":
			return "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
		case "Liability":
			return "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800"
		case "Revenue":
			return "bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800"
		case "Expense":
			return "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800"
		case "Equity":
			return "bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800"
		default:
			return "bg-muted text-slate-700 dark:text-slate-300 border-slate-200 dark:border-border"
	}
}

function getNormalBalanceClass(balance: string) {
	if (balance === "Debit")
		return "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
	if (balance === "Credit") return "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
	return "bg-muted text-slate-700 dark:text-slate-300"
}

function getDefaultNormalBalance(type: AccountType): "Debit" | "Credit" {
	return type === "Asset" || type === "Expense" ? "Debit" : "Credit"
}

function matchesTypeFilter(accountType: string, filter: COATypeFilter): boolean {
	if (filter === "All") return true
	return accountType === filter
}

function getTypeCount(accounts: ChartOfAccount[], filter: COATypeFilter): number {
	if (filter === "All") return accounts.length
	return accounts.filter(a => matchesTypeFilter(a.accountType, filter)).length
}

function createEmptyDraft(): COADraft {
	return {
		accountNumber: "",
		accountName: "",
		accountType: "Asset",
		normalBalance: "Debit",
		description: "",
		status: "Active",
		clientId: "",
		clientName: "",
	}
}

// ─── COAForm ──────────────────────────────────────────────────────────────────

function COAForm({
	draft,
	setDraft,
	clients = DEFAULT_TAX_CLIENTS,
}: {
	draft: COADraft
	setDraft: React.Dispatch<React.SetStateAction<COADraft>>
	clients?: TaxClient[]
}) {
	const handleClientChange = (clientId: string) => {
		const client = clients.find(c => c.id === clientId)
		if (client) {
			setDraft(prev => ({ ...prev, clientId: client.id, clientName: client.businessName }))
		} else {
			setDraft(prev => ({ ...prev, clientId: "", clientName: "" }))
		}
	}

	return (
		<div className="space-y-4">
			<div className="grid grid-cols-2 gap-4">
				<div className="space-y-2">
					<label className="text-sm font-medium">Account Number</label>
					<Input
						value={draft.accountNumber}
						onChange={event =>
							setDraft(current => ({ ...current, accountNumber: event.target.value }))
						}
						placeholder="e.g. 1000, 2010, 5000"
					/>
				</div>
				<div className="space-y-2">
					<label className="text-sm font-medium">Primary Business / Client (Optional)</label>
					<select
						value={draft.clientId}
						onChange={e => handleClientChange(e.target.value)}
						className="border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring flex h-10 w-full rounded-md border px-3 py-2 text-sm file:border-0 file:bg-transparent file:text-sm file:font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
					>
						<option value="">None / Corporate</option>
						{clients.map(c => (
							<option key={c.id} value={c.id}>
								{c.businessName}
							</option>
						))}
					</select>
				</div>
			</div>

			<div className="space-y-2">
				<label className="text-sm font-medium">Account Name</label>
				<Input
					value={draft.accountName}
					onChange={event => setDraft(current => ({ ...current, accountName: event.target.value }))}
					placeholder="e.g. Cash and Cash Equivalents"
				/>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-2">
					<label className="text-sm font-medium">Account Type</label>
					<select
						value={draft.accountType}
						onChange={event => {
							const type = event.target.value as AccountType
							setDraft(current => ({
								...current,
								accountType: type,
								normalBalance: getDefaultNormalBalance(type),
							}))
						}}
						className="bg-background h-10 w-full rounded-md border px-3 text-sm"
					>
						{ACCOUNT_TYPES.map(type => (
							<option key={type} value={type}>
								{type}
							</option>
						))}
					</select>
				</div>
				<div className="space-y-2">
					<label className="text-sm font-medium">Normal Balance</label>
					<select
						value={draft.normalBalance}
						onChange={event =>
							setDraft(current => ({
								...current,
								normalBalance: event.target.value as "Debit" | "Credit",
							}))
						}
						className="bg-background h-10 w-full rounded-md border px-3 text-sm"
					>
						<option value="Debit">Debit</option>
						<option value="Credit">Credit</option>
					</select>
				</div>
			</div>

			<div className="space-y-2">
				<label className="text-sm font-medium">Status</label>
				<select
					value={draft.status}
					onChange={event =>
						setDraft(current => ({
							...current,
							status: event.target.value as "Active" | "Inactive",
						}))
					}
					className="bg-background h-10 w-full rounded-md border px-3 text-sm"
				>
					<option value="Active">Active</option>
					<option value="Inactive">Inactive</option>
				</select>
			</div>

			<div className="space-y-2">
				<label className="text-sm font-medium">Description</label>
				<Textarea
					value={draft.description}
					onChange={event => setDraft(current => ({ ...current, description: event.target.value }))}
					rows={4}
					placeholder="Describe the purpose and scope of this account."
				/>
			</div>
		</div>
	)
}

// ─── COAPreview ───────────────────────────────────────────────────────────────

function COAPreview({ record }: { record: COADraft & { id?: string } }) {
	return (
		<div className="bg-background rounded-md border p-6 text-xs">
			<h4 className="mb-1 text-center text-base font-bold tracking-wide">
				FINANCIAL MANAGEMENT INFORMATION SYSTEM
			</h4>
			<p className="mb-4 text-center text-sm font-semibold">CHART OF ACCOUNTS</p>

			<div className="mb-4 overflow-hidden rounded-md border">
				<table className="min-w-full text-[11px]">
					<thead>
						<tr className="bg-green-700 text-white">
							<th className="px-2 py-1.5 text-left font-semibold">Account No.</th>
							<th className="px-2 py-1.5 text-left font-semibold">Account Name</th>
							<th className="px-2 py-1.5 text-left font-semibold">Type</th>
							<th className="px-2 py-1.5 text-center font-semibold">Normal Balance</th>
							<th className="px-2 py-1.5 text-left font-semibold">Status</th>
						</tr>
					</thead>
					<tbody>
						<tr className="bg-background border-t">
							<td className="px-2 py-1.5 font-medium">
								{record.accountNumber || <span className="text-slate-400 italic">Auto</span>}
							</td>
							<td className="px-2 py-1.5">{record.accountName || "___"}</td>
							<td className="px-2 py-1.5">
								<span
									className={`inline-flex items-center rounded border px-1.5 py-0.5 font-medium ${getAccountTypeClass(record.accountType)}`}
								>
									{record.accountType}
								</span>
							</td>
							<td className="px-2 py-1.5 text-center">
								<span
									className={`inline-flex rounded px-1.5 py-0.5 font-medium ${getNormalBalanceClass(record.normalBalance)}`}
								>
									{record.normalBalance}
								</span>
							</td>
							<td className="px-2 py-1.5">
								<span
									className={
										record.status === "Active"
											? "text-emerald-700 dark:text-emerald-300"
											: "text-slate-500 dark:text-slate-400"
									}
								>
									{record.status}
								</span>
							</td>
						</tr>
					</tbody>
				</table>
			</div>

			<div className="bg-muted rounded-md border p-3">
				<p className="mb-1 font-semibold">Description</p>
				<p className="leading-5 text-slate-700 dark:text-slate-300">
					{record.description || "No description provided."}
				</p>
			</div>
		</div>
	)
}

// ─── ChartOfAccountsWorkbench ─────────────────────────────────────────────────

export function ChartOfAccountsWorkbench() {
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)

	const [search, setSearch] = useState("")
	const [typeFilter, setTypeFilter] = useState<COATypeFilter>("All")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(15)

	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [isEditOpen, setIsEditOpen] = useState(false)
	const [viewRecord, setViewRecord] = useState<ChartOfAccount | null>(null)
	const [editingRecord, setEditingRecord] = useState<ChartOfAccount | null>(null)
	const [selectedClient, setSelectedClient] = useState<TaxClient | null>(null)
	const [formError, setFormError] = useState<string | null>(null)

	const [draft, setDraft] = useState<COADraft>(createEmptyDraft)
	const [editDraft, setEditDraft] = useState<COADraft>(createEmptyDraft)

	const hasSeededDefaults = useRef(false)

	const {
		value: accounts,
		setValue: setAccounts,
		isHydrating,
		error,
		reset,
	} = useGamCollectionState<ChartOfAccount[]>({
		moduleKey: "accounting-chart-of-accounts",
		collectionKey: "accounts",
		initialValue: DEFAULT_COA_ACCOUNTS,
	})

	const filteredAccounts = useMemo(() => {
		const trimmed = search.trim().toLowerCase()

		return accounts.filter(account => {
			const matchesSearch =
				trimmed.length === 0 ||
				[
					account.accountNumber,
					account.accountName,
					account.accountType,
					account.normalBalance,
					account.description,
					account.status,
				]
					.join(" ")
					.toLowerCase()
					.includes(trimmed)

			return matchesSearch && matchesTypeFilter(account.accountType, typeFilter)
		})
	}, [accounts, search, typeFilter])

	const totalPages = Math.max(1, Math.ceil(filteredAccounts.length / pageSize))

	const paginatedAccounts = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredAccounts.slice(start, start + pageSize)
	}, [filteredAccounts, page, pageSize])

	const metrics = useMemo(() => {
		const active = accounts.filter(a => a.status === "Active").length
		const debitNormal = accounts.filter(a => a.normalBalance === "Debit").length
		const creditNormal = accounts.filter(a => a.normalBalance === "Credit").length
		return { total: accounts.length, active, debitNormal, creditNormal }
	}, [accounts])

	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	useEffect(() => {
		if (hasSeededDefaults.current || isHydrating || accounts.length > 0) return
		hasSeededDefaults.current = true
		setAccounts(DEFAULT_COA_ACCOUNTS)
	}, [isHydrating, accounts.length, setAccounts])

	if (isSessionLoading) {
		return (
			<PsmsModulePage
				title="Chart of Accounts"
				description="Manage the master list of all accounts used across the General Ledger and financial reporting."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessAnyCapability(currentRole, ["module.accounting.general-ledger" as AppCapability])) {
		return (
			<PsmsModulePage
				title="Chart of Accounts"
				description="Manage the master list of all accounts used across the General Ledger and financial reporting."
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					You do not have access to the Chart of Accounts module.
				</div>
			</PsmsModulePage>
		)
	}

	function validateDraft(record: COADraft): string | null {
		if (!record.accountNumber.trim()) return "Account number is required."
		if (!record.accountName.trim()) return "Account name is required."
		const isDuplicate = accounts.some(
			a => a.accountNumber.trim() === record.accountNumber.trim() && a.id !== editingRecord?.id
		)
		if (isDuplicate) return `Account number ${record.accountNumber} already exists.`
		return null
	}

	function openCreateModal() {
		setDraft(createEmptyDraft())
		setFormError(null)
		setIsCreateOpen(true)
	}

	function openEditModal(record: ChartOfAccount) {
		setEditingRecord(record)
		setEditDraft({
			accountNumber: record.accountNumber,
			accountName: record.accountName,
			accountType: record.accountType,
			normalBalance: record.normalBalance,
			description: record.description,
			status: record.status,
			clientId: record.clientId ?? "",
			clientName: record.clientName ?? "",
		})
		setFormError(null)
		setIsEditOpen(true)
	}

	function handleCreate() {
		const validationError = validateDraft(draft)
		if (validationError) {
			setFormError(validationError)
			return
		}

		const nextAccount: ChartOfAccount = {
			id: crypto.randomUUID(),
			accountNumber: draft.accountNumber.trim(),
			accountName: draft.accountName.trim(),
			accountType: draft.accountType,
			normalBalance: draft.normalBalance,
			description: draft.description.trim(),
			status: draft.status,
			clientId: draft.clientId,
			clientName: draft.clientName,
		}

		setAccounts(previous =>
			[...previous, nextAccount].sort((a, b) =>
				a.accountNumber.localeCompare(b.accountNumber, undefined, { numeric: true })
			)
		)
		setIsCreateOpen(false)
		setDraft(createEmptyDraft())
		setFormError(null)
	}

	function handleEdit() {
		if (!editingRecord) return

		const validationError = validateDraft(editDraft)
		if (validationError) {
			setFormError(validationError)
			return
		}

		setAccounts(previous =>
			previous
				.map(account =>
					account.id === editingRecord.id
						? {
								...account,
								accountNumber: editDraft.accountNumber.trim(),
								accountName: editDraft.accountName.trim(),
								accountType: editDraft.accountType,
								normalBalance: editDraft.normalBalance,
								description: editDraft.description.trim(),
								status: editDraft.status,
								clientId: editDraft.clientId,
								clientName: editDraft.clientName,
							}
						: account
				)
				.sort((a, b) =>
					a.accountNumber.localeCompare(b.accountNumber, undefined, { numeric: true })
				)
		)
		setIsEditOpen(false)
		setEditingRecord(null)
		setFormError(null)
	}

	function handleDelete(record: ChartOfAccount) {
		if (!window.confirm(`Delete account ${record.accountNumber} – ${record.accountName}?`)) return
		setAccounts(previous => previous.filter(a => a.id !== record.id))
	}

	const headerContent = (
		<div className="flex flex-wrap items-center justify-end gap-2">
			<Button variant="outline" onClick={() => setAccounts(DEFAULT_COA_ACCOUNTS)}>
				Restore Defaults
			</Button>
			<Button
				variant="outline"
				onClick={() => {
					void reset()
				}}
			>
				Clear Workspace
			</Button>
			<ModuleHeaderActions
				createLabel="Add Account"
				onCreate={openCreateModal}
				storyTitle="Chart of Accounts User Stories"
				story="As the accounting officer, I want to maintain a complete and organized chart of accounts so that all general ledger entries consistently reference validated account codes with the correct account type and normal balance."
				regulatoryBasis="Financial TOR — Chart of Accounts master data alignment and FMIS GL integration."
				schemaReference="gam_page_collections (accounting-chart-of-accounts / accounts)"
				schemaColumns={[
					"id",
					"accountNumber",
					"accountName",
					"accountType",
					"normalBalance",
					"description",
					"status",
				]}
				acceptanceChecks={[
					"Account numbers are unique and sorted numerically.",
					"Normal Balance auto-sets based on Account Type but remains editable.",
					"Active accounts appear as options in the General Ledger account code selector.",
					"Search filters by account number, name, type, and description.",
					"Deactivated accounts remain visible but are excluded from GL entry options.",
				]}
			/>
		</div>
	)

	return (
		<PsmsModulePage
			title="Chart of Accounts"
			description="Manage the master list of all accounts used across the General Ledger. Account numbers defined here are the authoritative source for GL entry account codes, ensuring consistency across all financial postings."
			headerChildren={headerContent}
		>
			<div className="space-y-4">
				{/* Metric cards */}
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Total Accounts"
						value={metrics.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Active Accounts"
						value={metrics.active}
						icon={<HugeiconsIcon icon={BookmarkCheck01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Debit-Normal"
						value={metrics.debitNormal}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Credit-Normal"
						value={metrics.creditNormal}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
				</div>

				{/* Main table */}
				<div className="bg-background rounded-lg border p-4">
					<div className="grid gap-2">
						<StepperTabs
							value={typeFilter}
							onValueChange={value => {
								setTypeFilter(value as COATypeFilter)
								setPage(1)
							}}
							items={[
								{ value: "All", label: "All", count: getTypeCount(accounts, "All") },
								{ value: "Asset", label: "Asset", count: getTypeCount(accounts, "Asset") },
								{
									value: "Liability",
									label: "Liability",
									count: getTypeCount(accounts, "Liability"),
								},
								{ value: "Revenue", label: "Revenue", count: getTypeCount(accounts, "Revenue") },
								{ value: "Expense", label: "Expense", count: getTypeCount(accounts, "Expense") },
								{ value: "Equity", label: "Equity", count: getTypeCount(accounts, "Equity") },
							]}
						/>
						<Input
							value={search}
							onChange={event => {
								setSearch(event.target.value)
								setPage(1)
							}}
							placeholder="Search by account number, name, type, or description"
						/>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead>
								<tr className="bg-green-700 text-white">
									<th className="px-3 py-2.5 text-left text-xs font-semibold">Account No.</th>
									<th className="px-3 py-2.5 text-left text-xs font-semibold">Account Name</th>
									<th className="px-3 py-2.5 text-left text-xs font-semibold">Type</th>
									<th className="px-3 py-2.5 text-center text-xs font-semibold">Normal Balance</th>
									<th className="px-3 py-2.5 text-left text-xs font-semibold">Description</th>
									<th className="px-3 py-2.5 text-center text-xs font-semibold">Status</th>
									<th className="px-3 py-2.5 text-left text-xs font-semibold">Actions</th>
								</tr>
							</thead>
							<tbody>
								{isHydrating && accounts.length === 0 ? (
									<tr>
										<td className="text-muted-foreground px-3 py-6 text-center text-sm" colSpan={7}>
											Loading Chart of Accounts…
										</td>
									</tr>
								) : paginatedAccounts.length === 0 ? (
									<tr>
										<td className="text-muted-foreground px-3 py-6 text-center text-sm" colSpan={7}>
											No accounts match the current filters.
										</td>
									</tr>
								) : (
									paginatedAccounts.map(account => (
										<tr
											key={account.id}
											className="hover:bg-muted border-b align-middle transition-colors"
										>
											<td className="px-3 py-2 font-mono text-xs font-semibold">
												{account.accountNumber}
											</td>
											<td className="px-3 py-2">
												<p className="font-medium underline-offset-4">
													{account.accountName}
													{account.clientName && (
														<button
															onClick={() => {
																const client = DEFAULT_TAX_CLIENTS.find(
																	c => c.id === account.clientId
																)
																if (client) setSelectedClient(client)
															}}
															className="ml-2 inline-flex items-center rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-bold tracking-tight text-orange-700 uppercase transition-colors hover:bg-orange-100 dark:bg-orange-950/40 dark:text-orange-300 dark:hover:bg-orange-950/40"
														>
															{account.clientName}
														</button>
													)}
												</p>
											</td>
											<td className="px-3 py-2">
												<span
													className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium ${getAccountTypeClass(account.accountType)}`}
												>
													{account.accountType}
												</span>
											</td>
											<td className="px-3 py-2 text-center">
												<span
													className={`inline-flex rounded px-2 py-0.5 text-xs font-medium ${getNormalBalanceClass(account.normalBalance)}`}
												>
													{account.normalBalance}
												</span>
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs">
												{account.description || "—"}
											</td>
											<td className="px-3 py-2 text-center">
												<span
													className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
														account.status === "Active"
															? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
															: "dark:bg-muted/65 bg-slate-100 text-slate-500 dark:text-slate-400"
													}`}
												>
													{account.status}
												</span>
											</td>
											<td className="px-3 py-2">
												<DataTableRowActions
													row={account}
													onView={setViewRecord}
													onEdit={openEditModal}
													onDelete={handleDelete}
												/>
											</td>
										</tr>
									))
								)}
							</tbody>
						</table>
					</RecordTableViewport>

					<ModulePagination
						page={page}
						totalPages={totalPages}
						onPageChange={setPage}
						pageSize={pageSize}
						onPageSizeChange={size => {
							setPageSize(size)
							setPage(1)
						}}
					/>
				</div>

				{error ? <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p> : null}
			</div>

			<ClientDetailsOverlay
				client={selectedClient}
				open={!!selectedClient}
				onOpenChange={open => !open && setSelectedClient(null)}
			/>

			{/* Create modal */}
			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="Add Account"
				description="Define a new account for the Chart of Accounts. This account will be available for selection in the General Ledger."
				createLabel="Create Account"
				form={<COAForm draft={draft} setDraft={setDraft} />}
				preview={<COAPreview record={draft} />}
				onCreate={handleCreate}
				onSaveDraft={handleCreate}
				onReset={() => {
					setDraft(createEmptyDraft())
					setFormError(null)
				}}
				error={formError}
			/>

			{/* Edit modal */}
			<CreateRecordModal
				open={isEditOpen}
				onOpenChange={open => {
					setIsEditOpen(open)
					if (!open) {
						setEditingRecord(null)
						setFormError(null)
					}
				}}
				title="Edit Account"
				description="Update account details. Changes will reflect in the General Ledger account code selector."
				createLabel="Save Changes"
				form={<COAForm draft={editDraft} setDraft={setEditDraft} />}
				preview={<COAPreview record={editDraft} />}
				onCreate={handleEdit}
				error={formError}
			/>

			{/* View modal */}
			{viewRecord ? (
				<CreateRecordModal
					open={!!viewRecord}
					onOpenChange={open => {
						if (!open) setViewRecord(null)
					}}
					title={`${viewRecord.accountNumber} – ${viewRecord.accountName}`}
					description="Chart of Accounts"
					createLabel="Close"
					form={null}
					preview={
						<COAPreview
							record={{
								accountNumber: viewRecord.accountNumber,
								accountName: viewRecord.accountName,
								accountType: viewRecord.accountType,
								normalBalance: viewRecord.normalBalance,
								description: viewRecord.description,
								status: viewRecord.status,
								clientId: viewRecord.clientId ?? "",
								clientName: viewRecord.clientName ?? "",
							}}
						/>
					}
					onCreate={() => setViewRecord(null)}
					viewMode
				/>
			) : null}
		</PsmsModulePage>
	)
}
