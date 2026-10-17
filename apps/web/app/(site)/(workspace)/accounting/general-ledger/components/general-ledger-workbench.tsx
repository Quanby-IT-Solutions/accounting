"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import {
	Calendar03Icon,
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { format } from "date-fns"

import type { AppCapability } from "@repo/contracts"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Calendar } from "@/core/components/ui/calendar"
import { Input } from "@/core/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/core/components/ui/popover"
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

import {
	ClientDetailsOverlay,
	DEFAULT_COA_ACCOUNTS,
	DEFAULT_TAX_CLIENTS,
	getAccountTypeClass,
	type ChartOfAccount,
	type TaxClient,
} from "../../chart-of-accounts/components/chart-of-accounts-workbench"

// ─── Types ────────────────────────────────────────────────────────────────────

const STATUS_OPTIONS = [
	"Draft",
	"Open",
	"In Progress",
	"Pending Review",
	"For Approval",
	"Approved",
	"Posted",
	"Closed",
]

type GLStatusFilter = "All" | "Draft" | "Execution" | "Review" | "Approved" | "Closed"

type GeneralLedgerEntry = {
	id: string
	referenceNo: string
	date: string
	description: string
	debit: string
	credit: string
	journalReference: string
	accountCode: string
	status: string
	notes: string
	clientId?: string
	clientName?: string
}

type GeneralLedgerMetadata = {
	accountName: string
	accountNumber: string
	journalPeriod: string
}

type GLEntryDraft = {
	date: string
	description: string
	debit: string
	credit: string
	journalReference: string
	accountCode: string
	status: string
	notes: string
	clientId: string
	clientName: string
}

// ─── Default data ─────────────────────────────────────────────────────────────

const DEFAULT_METADATA: GeneralLedgerMetadata = {
	accountName: "General Operations Fund",
	accountNumber: "1000-001",
	journalPeriod: "2026",
}

const DEFAULT_ENTRIES: GeneralLedgerEntry[] = [
	{
		id: "gl-default-001",
		referenceNo: "GL-2026-0001",
		date: "01/01/2026",
		description: "Initial Investment",
		debit: "$10,000",
		credit: "",
		journalReference: "JE-2026-0001",
		accountCode: "1000",
		status: "Approved",
		notes: "Opening balance entry.",
		clientId: "client-004",
		clientName: "Employee Services Fund",
	},
	{
		id: "gl-default-002",
		referenceNo: "GL-2026-0002",
		date: "01/05/2026",
		description: "Purchase of Desk",
		debit: "$500",
		credit: "",
		journalReference: "JE-2026-0002",
		accountCode: "1500",
		status: "Posted",
		notes: "Office equipment acquisition.",
		clientId: "client-001",
		clientName: "Apex Office Solutions, Inc.",
	},
	{
		id: "gl-default-003",
		referenceNo: "GL-2026-0003",
		date: "01/15/2026",
		description: "Monthly Rent Payment",
		debit: "",
		credit: "$1,000",
		journalReference: "JE-2026-0003",
		accountCode: "5010",
		status: "Posted",
		notes: "Monthly office rent.",
		clientId: "client-005",
		clientName: "Metro Building Maintenance Co.",
	},
	{
		id: "gl-default-004",
		referenceNo: "GL-2026-0004",
		date: "01/15/2026",
		description: "Payment to Supplier",
		debit: "",
		credit: "$500",
		journalReference: "JE-2026-0003",
		accountCode: "2000",
		status: "Posted",
		notes: "Supplier invoice settlement.",
		clientId: "client-005",
		clientName: "Metro Building Maintenance Co.",
	},
	{
		id: "gl-default-005",
		referenceNo: "GL-2026-0005",
		date: "01/20/2026",
		description: "Service Rendered",
		debit: "$2,000",
		credit: "",
		journalReference: "JE-2026-0004",
		accountCode: "4000",
		status: "Posted",
		notes: "Revenue from client services.",
		clientId: "client-003",
		clientName: "TechCore Systems Corporation",
	},
	{
		id: "gl-default-006",
		referenceNo: "GL-2026-0006",
		date: "01/25/2026",
		description: "Cash Received from Client",
		debit: "$2,000",
		credit: "",
		journalReference: "JE-2026-0004",
		accountCode: "1000",
		status: "Approved",
		notes: "Cash collection for service rendered.",
		clientId: "client-003",
		clientName: "TechCore Systems Corporation",
	},
]

// ─── Helpers ──────────────────────────────────────────────────────────────────

function parseAmount(value: string): number {
	const cleaned = value.replace(/[$,]/g, "").trim()
	const parsed = parseFloat(cleaned)
	return isFinite(parsed) ? parsed : 0
}

function formatCurrency(amount: number): string {
	return `$${amount.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
}

function computeRunningBalances(entries: GeneralLedgerEntry[]): number[] {
	let running = 0
	return entries.map(entry => {
		running += parseAmount(entry.debit) - parseAmount(entry.credit)
		return running
	})
}

function createReferenceNo(entries: GeneralLedgerEntry[]): string {
	const highestSuffix = entries.reduce((max, entry) => {
		const suffix = Number((entry.referenceNo.split("-").pop() ?? "0")!)
		return Number.isFinite(suffix) && suffix > max ? suffix : max
	}, 0)
	return `GL-2026-${String(highestSuffix + 1).padStart(4, "0")}`
}

function suggestJournalRef(entries: GeneralLedgerEntry[]): string {
	const highestJ = entries.reduce((max, entry) => {
		const match = /^J(\d+)$/.exec(entry.journalReference)
		if (match && match[1]) {
			const n = parseInt(match[1], 10)
			return n > max ? n : max
		}
		return max
	}, 0)
	return `J${highestJ + 1}`
}

// getAccountCodeClass is now imported as getAccountTypeClass from chart-of-accounts-workbench
// kept as alias for backward compat with old stored type strings
function getAccountCodeClass(code: string) {
	return getAccountTypeClass(code)
}

function getStatusChipClass(status: string) {
	const normalized = status.toLowerCase()

	if (["approved", "posted", "integrated"].includes(normalized)) {
		return "bg-primary/10 text-primary"
	}
	if (["completed", "closed"].includes(normalized)) {
		return "bg-slate-100 dark:bg-muted/65 text-slate-700 dark:text-slate-300"
	}
	if (["pending review", "for approval"].includes(normalized)) {
		return "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
	}
	if (["in progress", "open"].includes(normalized)) {
		return "bg-sky-100 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300"
	}

	return "bg-slate-100 dark:bg-muted/65 text-slate-700 dark:text-slate-300"
}

function matchesStatusFilter(status: string, filter: GLStatusFilter): boolean {
	const normalized = status.toLowerCase()

	if (filter === "All") return true
	if (filter === "Draft") return normalized === "draft" || normalized === "open"
	if (filter === "Execution") return normalized === "in progress"
	if (filter === "Review") return normalized === "pending review" || normalized === "for approval"
	if (filter === "Approved") {
		return normalized === "approved" || normalized === "posted" || normalized === "integrated"
	}
	if (filter === "Closed") return normalized === "completed" || normalized === "closed"
	return false
}

function getStatusCount(entries: GeneralLedgerEntry[], filter: GLStatusFilter): number {
	if (filter === "All") return entries.length
	return entries.filter(e => matchesStatusFilter(e.status, filter)).length
}

function getNextStatusAction(status: string) {
	const normalized = status.toLowerCase()

	if (normalized === "draft") return { label: "Open Queue", nextStatus: "Open" }
	if (normalized === "open") return { label: "Start Processing", nextStatus: "In Progress" }
	if (normalized === "in progress")
		return { label: "Send for Review", nextStatus: "Pending Review" }
	if (normalized === "pending review")
		return { label: "Forward for Approval", nextStatus: "For Approval" }
	if (normalized === "for approval") return { label: "Approve", nextStatus: "Approved" }
	if (normalized === "approved") return { label: "Post Entry", nextStatus: "Posted" }
	if (normalized === "posted") return { label: "Close Entry", nextStatus: "Closed" }

	return null
}

function createEmptyDraft(
	entries: GeneralLedgerEntry[],
	defaultAccountCode = "1000"
): GLEntryDraft {
	return {
		date: "",
		description: "",
		debit: "",
		credit: "",
		journalReference: suggestJournalRef(entries),
		accountCode: defaultAccountCode,
		status: "Draft",
		notes: "",
		clientId: "",
		clientName: "",
	}
}

// ─── Date Picker Component ─────────────────────────────────────────────────────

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
						className="border-input bg-background hover:bg-accent hover:text-foreground-foreground inline-flex h-10 w-full cursor-pointer items-center rounded-md border px-3 text-sm font-normal"
					/>
				}
			>
				<HugeiconsIcon icon={Calendar03Icon} className="mr-2 size-4 shrink-0 opacity-50" />
				{value ? format(new Date(value), "MMM dd, yyyy") : placeholder}
			</PopoverTrigger>
			<PopoverContent className="w-auto p-0" align="start">
				<Calendar
					mode="single"
					selected={selected}
					onSelect={date => {
						onChange(date ? format(date, "MM/dd/yyyy") : "")
						setOpen(false)
					}}
					initialFocus
				/>
			</PopoverContent>
		</Popover>
	)
}

// ─── GLEntryForm ──────────────────────────────────────────────────────────────

function GLEntryForm({
	draft,
	setDraft,
	coaAccounts,
	clients = DEFAULT_TAX_CLIENTS,
}: {
	draft: GLEntryDraft
	setDraft: React.Dispatch<React.SetStateAction<GLEntryDraft>>
	coaAccounts: ChartOfAccount[]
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
				<div className="rounded-md border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-800 dark:bg-indigo-950/40">
					<p className="text-muted-foreground text-xs font-medium">Reference Number</p>
					<p className="text-sm text-slate-600 italic dark:text-slate-300">
						Auto-generated on save
					</p>
				</div>
				<div className="space-y-2">
					<label className="text-sm font-medium">Business / Client</label>
					<select
						value={draft.clientId}
						onChange={e => handleClientChange(e.target.value)}
						className="border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring flex h-10 w-full rounded-md border px-3 py-2 text-sm file:border-0 file:bg-transparent file:text-sm file:font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
					>
						<option value="">Select a client...</option>
						{clients.map(c => (
							<option key={c.id} value={c.id}>
								{c.businessName}
							</option>
						))}
					</select>
				</div>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-2">
					<label className="text-sm font-medium">Date</label>
					<DatePicker
						value={draft.date}
						onChange={value => setDraft(current => ({ ...current, date: value }))}
						placeholder="Pick a date"
					/>
				</div>
				<div className="space-y-2">
					<label className="text-sm font-medium">Journal Reference</label>
					<Input
						value={draft.journalReference}
						onChange={event =>
							setDraft(current => ({ ...current, journalReference: event.target.value }))
						}
						placeholder="J1"
					/>
				</div>
			</div>

			<div className="space-y-2">
				<label className="text-sm font-medium">Description</label>
				<Input
					value={draft.description}
					onChange={event => setDraft(current => ({ ...current, description: event.target.value }))}
					placeholder="Transaction description"
				/>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-2">
					<label className="text-sm font-medium">Debit</label>
					<Input
						value={draft.debit}
						onChange={event => setDraft(current => ({ ...current, debit: event.target.value }))}
						placeholder="$0"
					/>
				</div>
				<div className="space-y-2">
					<label className="text-sm font-medium">Credit</label>
					<Input
						value={draft.credit}
						onChange={event => setDraft(current => ({ ...current, credit: event.target.value }))}
						placeholder="$0"
					/>
				</div>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-2">
					<label className="text-sm font-medium">Account Code</label>
					<select
						value={draft.accountCode}
						onChange={event =>
							setDraft(current => ({ ...current, accountCode: event.target.value }))
						}
						className="bg-background h-10 w-full rounded-md border px-3 text-sm"
					>
						{coaAccounts
							.filter(account => account.status === "Active")
							.map(account => (
								<option key={account.accountNumber} value={account.accountNumber}>
									{account.accountNumber} – {account.accountName}
								</option>
							))}
					</select>
					{coaAccounts.length === 0 ? (
						<p className="text-muted-foreground text-xs">
							No accounts defined. Add accounts in Chart of Accounts.
						</p>
					) : null}
				</div>
				<div className="space-y-2">
					<label className="text-sm font-medium">Status</label>
					<select
						value={draft.status}
						onChange={event => setDraft(current => ({ ...current, status: event.target.value }))}
						className="bg-background h-10 w-full rounded-md border px-3 text-sm"
					>
						{STATUS_OPTIONS.map(option => (
							<option key={option} value={option}>
								{option}
							</option>
						))}
					</select>
				</div>
			</div>

			<div className="space-y-2">
				<label className="text-sm font-medium">Notes</label>
				<Textarea
					value={draft.notes}
					onChange={event => setDraft(current => ({ ...current, notes: event.target.value }))}
					rows={4}
					placeholder="Add posting context, reconciliation notes, or dependencies."
				/>
			</div>
		</div>
	)
}

// ─── GLEntryPreview ───────────────────────────────────────────────────────────

function GLEntryPreview({
	metadata,
	record,
	entries,
}: {
	metadata: GeneralLedgerMetadata
	record: GLEntryDraft & { referenceNo?: string }
	entries: GeneralLedgerEntry[]
}) {
	const preview = useMemo(() => {
		const debitAmt = parseAmount(record.debit)
		const creditAmt = parseAmount(record.credit)
		const currentNetBalance = entries.reduce(
			(sum, e) => sum + parseAmount(e.debit) - parseAmount(e.credit),
			0
		)
		const entryBalance = currentNetBalance + debitAmt - creditAmt

		return {
			debit: debitAmt > 0 ? formatCurrency(debitAmt) : "—",
			credit: creditAmt > 0 ? formatCurrency(creditAmt) : "—",
			balance: formatCurrency(entryBalance),
		}
	}, [record.debit, record.credit, entries])

	return (
		<div className="bg-background rounded-md border p-6 text-xs">
			<h4 className="mb-1 text-center text-base font-bold tracking-wide">
				FINANCIAL MANAGEMENT INFORMATION SYSTEM
			</h4>
			<p className="mb-4 text-center text-sm font-semibold">GENERAL LEDGER</p>

			<div className="bg-muted mb-4 flex flex-wrap items-start justify-between gap-2 rounded-md border p-3">
				<div className="space-y-1">
					<p>
						<span className="font-semibold">Account Name:</span> {metadata.accountName || "___"}
					</p>
					<p>
						<span className="font-semibold">Account Number:</span> {metadata.accountNumber || "___"}
					</p>
				</div>
				<p>
					<span className="font-semibold">Journal Period:</span> {metadata.journalPeriod || "___"}
				</p>
			</div>

			<div className="mb-4 overflow-hidden rounded-md border">
				<table className="min-w-full text-[11px]">
					<thead>
						<tr className="bg-green-700 text-white">
							<th className="px-2 py-1.5 text-left font-semibold">No</th>
							<th className="px-2 py-1.5 text-left font-semibold">Date</th>
							<th className="px-2 py-1.5 text-left font-semibold">Description</th>
							<th className="px-2 py-1.5 text-right font-semibold">Debit</th>
							<th className="px-2 py-1.5 text-right font-semibold">Credit</th>
							<th className="px-2 py-1.5 text-right font-semibold">Balance</th>
							<th className="px-2 py-1.5 text-center font-semibold">Journal Ref</th>
							<th className="px-2 py-1.5 text-left font-semibold">Account Code</th>
						</tr>
					</thead>
					<tbody>
						<tr className="bg-background border-t">
							<td className="px-2 py-1.5 text-slate-500 dark:text-slate-400">
								{record.referenceNo ?? <span className="text-slate-400 italic">Auto</span>}
							</td>
							<td className="px-2 py-1.5">{record.date || "___"}</td>
							<td className="px-2 py-1.5">{record.description || "___"}</td>
							<td className="px-2 py-1.5 text-right text-emerald-700 dark:text-emerald-300">
								{preview.debit}
							</td>
							<td className="px-2 py-1.5 text-right text-rose-700 dark:text-rose-300">
								{preview.credit}
							</td>
							<td className="px-2 py-1.5 text-right font-semibold">{preview.balance}</td>
							<td className="px-2 py-1.5 text-center">{record.journalReference || "—"}</td>
							<td className="px-2 py-1.5">{record.accountCode || "—"}</td>
						</tr>
					</tbody>
				</table>
			</div>

			<div className="bg-muted mb-3 rounded-md border p-3">
				<p className="mb-1 font-semibold">Reference</p>
				<p className="text-slate-700 dark:text-slate-300">
					{record.referenceNo ?? (
						<span className="text-slate-400 italic">Auto-generated on save</span>
					)}
				</p>
			</div>

			<div className="bg-muted rounded-md border p-3">
				<p className="mb-1 font-semibold">Notes</p>
				<p className="leading-5 text-slate-700 dark:text-slate-300">
					{record.notes || "No notes provided."}
				</p>
			</div>
		</div>
	)
}

// ─── GeneralLedgerWorkbench ───────────────────────────────────────────────────

export function GeneralLedgerWorkbench() {
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)

	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<GLStatusFilter>("All")
	const [clientFilter, setClientFilter] = useState<string>("All")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)

	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [isEditOpen, setIsEditOpen] = useState(false)
	const [viewRecord, setViewRecord] = useState<GeneralLedgerEntry | null>(null)
	const [editingRecord, setEditingRecord] = useState<GeneralLedgerEntry | null>(null)
	const [selectedClient, setSelectedClient] = useState<TaxClient | null>(null)
	const [formError, setFormError] = useState<string | null>(null)

	const [draft, setDraft] = useState<GLEntryDraft>(() => createEmptyDraft(DEFAULT_ENTRIES, "1000"))
	const [editDraft, setEditDraft] = useState<GLEntryDraft>(() =>
		createEmptyDraft(DEFAULT_ENTRIES, "1000")
	)

	const hasSeededDefaults = useRef(false)

	const {
		value: entries,
		setValue: setEntries,
		isHydrating,
		error,
		reset,
	} = useGamCollectionState<GeneralLedgerEntry[]>({
		moduleKey: "accounting-general-ledger",
		collectionKey: "entries",
		initialValue: DEFAULT_ENTRIES,
	})

	const { value: metadata } = useGamCollectionState<GeneralLedgerMetadata>({
		moduleKey: "accounting-general-ledger",
		collectionKey: "metadata",
		initialValue: DEFAULT_METADATA,
	})

	const { value: coaAccounts } = useGamCollectionState<ChartOfAccount[]>({
		moduleKey: "accounting-chart-of-accounts",
		collectionKey: "accounts",
		initialValue: DEFAULT_COA_ACCOUNTS,
	})

	const coaByNumber = useMemo(
		() => new Map(coaAccounts.map(a => [a.accountNumber, a])),
		[coaAccounts]
	)

	const runningBalances = useMemo(() => computeRunningBalances(entries), [entries])

	const filteredEntries = useMemo(() => {
		const trimmed = search.trim().toLowerCase()

		return entries
			.map((entry, index) => ({ entry, balance: runningBalances[index] ?? 0 }))
			.filter(({ entry }) => {
				const matchesSearch =
					trimmed.length === 0 ||
					[
						entry.referenceNo,
						entry.date,
						entry.description,
						entry.debit,
						entry.credit,
						entry.journalReference,
						entry.accountCode,
						entry.status,
						entry.notes,
					]
						.join(" ")
						.toLowerCase()
						.includes(trimmed)

				const matchesStatus = matchesStatusFilter(entry.status, statusFilter)
				const matchesClient = clientFilter === "All" || entry.clientId === clientFilter

				return matchesSearch && matchesStatus && matchesClient
			})
	}, [entries, runningBalances, search, statusFilter, clientFilter])

	const totalPages = Math.max(1, Math.ceil(filteredEntries.length / pageSize))

	const paginatedEntries = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredEntries.slice(start, start + pageSize)
	}, [filteredEntries, page, pageSize])

	const metrics = useMemo(() => {
		const totalDebits = entries.reduce((sum, e) => sum + parseAmount(e.debit), 0)
		const totalCredits = entries.reduce((sum, e) => sum + parseAmount(e.credit), 0)
		return {
			total: entries.length,
			openQueue: entries.filter(e =>
				["draft", "open", "in progress"].includes(e.status.toLowerCase())
			).length,
			pendingApproval: entries.filter(e =>
				["pending review", "for approval"].includes(e.status.toLowerCase())
			).length,
			netBalance: totalDebits - totalCredits,
		}
	}, [entries])

	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	useEffect(() => {
		if (hasSeededDefaults.current || isHydrating || entries.length > 0) return
		hasSeededDefaults.current = true
		setEntries(DEFAULT_ENTRIES)
	}, [isHydrating, entries.length, setEntries])

	if (isSessionLoading) {
		return (
			<PsmsModulePage
				title="General Ledger Module"
				description="Manage chart-of-accounts posting cycles, month-end close packs, and journal review queues."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessAnyCapability(currentRole, ["module.accounting.general-ledger" as AppCapability])) {
		return (
			<PsmsModulePage
				title="General Ledger Module"
				description="Manage chart-of-accounts posting cycles, month-end close packs, and journal review queues."
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					You do not have access to the General Ledger module.
				</div>
			</PsmsModulePage>
		)
	}

	function validateDraft(record: GLEntryDraft): string | null {
		if (!record.description.trim()) return "Description is required."
		if (!record.date.trim()) return "Date is required."
		if (!record.debit.trim() && !record.credit.trim())
			return "At least one of Debit or Credit must be provided."
		return null
	}

	function openCreateModal() {
		const firstActive = coaAccounts.find(a => a.status === "Active")?.accountNumber ?? "1000"
		setDraft(createEmptyDraft(entries, firstActive))
		setFormError(null)
		setIsCreateOpen(true)
	}

	function openEditModal(record: GeneralLedgerEntry) {
		setEditingRecord(record)
		setEditDraft({
			date: record.date,
			description: record.description,
			debit: record.debit,
			credit: record.credit,
			journalReference: record.journalReference,
			accountCode: record.accountCode,
			status: record.status,
			notes: record.notes,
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

		const nextEntry: GeneralLedgerEntry = {
			id: crypto.randomUUID(),
			referenceNo: createReferenceNo(entries),
			date: draft.date.trim(),
			description: draft.description.trim(),
			debit: draft.debit.trim(),
			credit: draft.credit.trim(),
			journalReference: draft.journalReference.trim() || suggestJournalRef(entries),
			accountCode: draft.accountCode,
			status: draft.status,
			notes: draft.notes.trim(),
			clientId: draft.clientId,
			clientName: draft.clientName,
		}

		setEntries(previous => [...previous, nextEntry])
		setIsCreateOpen(false)
		const firstActive = coaAccounts.find(a => a.status === "Active")?.accountNumber ?? "1000"
		setDraft(createEmptyDraft(entries, firstActive))
		setFormError(null)
	}

	function handleEdit() {
		if (!editingRecord) return

		const validationError = validateDraft(editDraft)
		if (validationError) {
			setFormError(validationError)
			return
		}

		setEntries(previous =>
			previous.map(entry =>
				entry.id === editingRecord.id
					? {
							...entry,
							date: editDraft.date.trim(),
							description: editDraft.description.trim(),
							debit: editDraft.debit.trim(),
							credit: editDraft.credit.trim(),
							journalReference: editDraft.journalReference.trim(),
							accountCode: editDraft.accountCode,
							status: editDraft.status,
							notes: editDraft.notes.trim(),
							clientId: editDraft.clientId,
							clientName: editDraft.clientName,
						}
					: entry
			)
		)
		setIsEditOpen(false)
		setEditingRecord(null)
		setFormError(null)
	}

	function handleDelete(record: GeneralLedgerEntry) {
		if (!window.confirm(`Delete ${record.referenceNo}?`)) return
		setEntries(previous => previous.filter(entry => entry.id !== record.id))
	}

	function handleStatusAdvance(record: GeneralLedgerEntry, nextStatus: string) {
		setEntries(previous =>
			previous.map(entry => (entry.id === record.id ? { ...entry, status: nextStatus } : entry))
		)
	}

	const headerContent = (
		<div className="flex flex-wrap items-center justify-end gap-2">
			<Button variant="outline" onClick={() => setEntries(DEFAULT_ENTRIES)}>
				Restore Samples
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
				createLabel="Add GL Entry"
				onCreate={openCreateModal}
				storyTitle="General Ledger User Stories"
				story="As the assigned finance owner, I want to manage general ledger entries in one queue so that chart-of-accounts control, journal approvals, and period-end posting activities stay aligned with FMIS standards."
				regulatoryBasis="Financial TOR — General Ledger module alignment and FMIS posting controls."
				schemaReference="gam_page_collections (accounting-general-ledger / entries)"
				schemaColumns={[
					"id",
					"referenceNo",
					"date",
					"description",
					"debit",
					"credit",
					"journalReference",
					"accountCode",
					"status",
					"notes",
				]}
				acceptanceChecks={[
					"Running balance auto-calculates across all entries in insertion order.",
					"Search and status filter appear above the GL table.",
					"Entries can be created, viewed, edited, status-advanced, and deleted.",
					"Document preview shows a green-header GL table matching the FMIS format.",
					"Totals row at the bottom of the table sums all debit and credit columns.",
				]}
			/>
		</div>
	)

	return (
		<PsmsModulePage
			title="General Ledger Module"
			description="Manage chart-of-accounts posting cycles, month-end close packs, and journal review queues. Ensures compliance with regulatory standards and supports real-time data integration from feeder systems."
			headerChildren={headerContent}
		>
			<div className="space-y-4">
				{/* Metric cards */}
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Total Entries"
						value={metrics.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Open Queue"
						value={metrics.openQueue}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Pending Approval"
						value={metrics.pendingApproval}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Net Balance"
						value={formatCurrency(metrics.netBalance)}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				{/* Ledger header strip */}
				<div className="bg-background rounded-lg border p-4">
					<div className="flex flex-wrap items-center justify-between gap-3">
						<div className="flex flex-wrap items-center gap-6 text-sm">
							<div>
								<span className="text-muted-foreground font-medium">Account Name: </span>
								<span className="font-semibold">{metadata.accountName}</span>
							</div>
							<div>
								<span className="text-muted-foreground font-medium">Account Number: </span>
								<span className="font-semibold">{metadata.accountNumber}</span>
							</div>
							<div>
								<span className="text-muted-foreground font-medium">Journal Period: </span>
								<span className="font-semibold">{metadata.journalPeriod}</span>
							</div>
						</div>
						<Badge variant="default">New FMIS Workspace</Badge>
					</div>
				</div>

				{/* Main table panel */}
				<div className="bg-background rounded-lg border p-4">
					<div className="grid gap-3">
						<div className="flex flex-wrap items-center justify-between gap-3">
							<StepperTabs
								value={statusFilter}
								onValueChange={value => {
									setStatusFilter(value as GLStatusFilter)
									setPage(1)
								}}
								items={[
									{ value: "All", label: "All", count: getStatusCount(entries, "All") },
									{
										value: "Draft",
										label: "Draft / Open",
										count: getStatusCount(entries, "Draft"),
									},
									{
										value: "Execution",
										label: "Execution",
										count: getStatusCount(entries, "Execution"),
									},
									{
										value: "Review",
										label: "Review",
										count: getStatusCount(entries, "Review"),
									},
									{
										value: "Approved",
										label: "Approved / Posted",
										count: getStatusCount(entries, "Approved"),
									},
									{
										value: "Closed",
										label: "Closed",
										count: getStatusCount(entries, "Closed"),
									},
								]}
							/>
							<div className="flex items-center gap-2">
								<span className="text-xs font-semibold text-slate-500 uppercase dark:text-slate-400">
									Client Filter:
								</span>
								<select
									value={clientFilter}
									onChange={e => {
										setClientFilter(e.target.value)
										setPage(1)
									}}
									className="bg-muted dark:border-border h-8 rounded-md border border-slate-200 px-2 text-xs font-medium focus:ring-2 focus:ring-green-500 focus:outline-none"
								>
									<option value="All">All Clients</option>
									{DEFAULT_TAX_CLIENTS.map(c => (
										<option key={c.id} value={c.id}>
											{c.businessName}
										</option>
									))}
								</select>
							</div>
						</div>
						<Input
							value={search}
							onChange={event => {
								setSearch(event.target.value)
								setPage(1)
							}}
							placeholder="Search by description, journal reference, account code, or status"
						/>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead>
								<tr className="bg-green-700 text-white">
									<th className="px-3 py-2.5 text-left text-xs font-semibold">No</th>
									<th className="px-3 py-2.5 text-left text-xs font-semibold">Date</th>
									<th className="px-3 py-2.5 text-left text-xs font-semibold">Description</th>
									<th className="px-3 py-2.5 text-right text-xs font-semibold">Debit</th>
									<th className="px-3 py-2.5 text-right text-xs font-semibold">Credit</th>
									<th className="px-3 py-2.5 text-right text-xs font-semibold">Balance</th>
									<th className="px-3 py-2.5 text-center text-xs font-semibold">
										Journal Reference
									</th>
									<th className="px-3 py-2.5 text-left text-xs font-semibold">Account Code</th>
									<th className="px-3 py-2.5 text-left text-xs font-semibold">Status</th>
									<th className="px-3 py-2.5 text-left text-xs font-semibold">Actions</th>
								</tr>
							</thead>
							<tbody>
								{isHydrating && entries.length === 0 ? (
									<tr>
										<td
											className="text-muted-foreground px-3 py-6 text-center text-sm"
											colSpan={10}
										>
											Loading General Ledger workspace…
										</td>
									</tr>
								) : paginatedEntries.length === 0 ? (
									<tr>
										<td
											className="text-muted-foreground px-3 py-6 text-center text-sm"
											colSpan={10}
										>
											No entries match the current filters.
										</td>
									</tr>
								) : (
									paginatedEntries.map(({ entry, balance }, rowIndex) => {
										const nextAction = getNextStatusAction(entry.status)
										const globalIndex = (page - 1) * pageSize + rowIndex + 1

										return (
											<tr
												key={entry.id}
												className="hover:bg-muted border-b align-middle transition-colors"
											>
												<td className="text-muted-foreground px-3 py-2 text-xs font-medium">
													{globalIndex}
												</td>
												<td className="px-3 py-2 text-xs whitespace-nowrap">{entry.date}</td>
												<td className="px-3 py-2">
													<p className="font-medium underline-offset-4">
														{entry.description}
														{entry.clientName && (
															<button
																onClick={() => {
																	const client = DEFAULT_TAX_CLIENTS.find(
																		c => c.id === entry.clientId
																	)
																	if (client) setSelectedClient(client)
																}}
																className="ml-2 inline-flex items-center rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-bold tracking-tight text-orange-700 uppercase transition-colors hover:bg-orange-100 dark:bg-orange-950/40 dark:text-orange-300 dark:hover:bg-orange-950/40"
															>
																{entry.clientName}
															</button>
														)}
													</p>
													{entry.notes ? (
														<p className="text-muted-foreground text-xs">{entry.notes}</p>
													) : null}
												</td>
												<td className="px-3 py-2 text-right font-medium text-emerald-700 dark:text-emerald-300">
													{entry.debit || "—"}
												</td>
												<td className="px-3 py-2 text-right font-medium text-rose-700 dark:text-rose-300">
													{entry.credit || "—"}
												</td>
												<td className="px-3 py-2 text-right font-semibold">
													{formatCurrency(balance)}
												</td>
												<td className="px-3 py-2 text-center text-xs font-medium">
													{entry.journalReference}
												</td>
												<td className="px-3 py-2">
													<span
														className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium ${getAccountCodeClass(entry.accountCode)}`}
													>
														{entry.accountCode}
													</span>
												</td>
												<td className="px-3 py-2">
													<span
														className={`inline-flex rounded-full px-2 py-0.5 text-xs ${getStatusChipClass(entry.status)}`}
													>
														{entry.status}
													</span>
												</td>
												<td className="px-3 py-2">
													<DataTableRowActions
														row={entry}
														onView={setViewRecord}
														onEdit={openEditModal}
														onDelete={handleDelete}
														customActions={
															nextAction
																? [
																		{
																			label: nextAction.label,
																			onClick: target =>
																				handleStatusAdvance(target, nextAction.nextStatus),
																		},
																	]
																: undefined
														}
													/>
												</td>
											</tr>
										)
									})
								)}
							</tbody>
							{entries.length > 0 ? (
								<tfoot>
									<tr className="bg-muted border-t-2 font-semibold">
										<td className="px-3 py-2 text-xs" colSpan={3}>
											Totals
										</td>
										<td className="px-3 py-2 text-right text-xs text-emerald-700 dark:text-emerald-300">
											{formatCurrency(entries.reduce((sum, e) => sum + parseAmount(e.debit), 0))}
										</td>
										<td className="px-3 py-2 text-right text-xs text-rose-700 dark:text-rose-300">
											{formatCurrency(entries.reduce((sum, e) => sum + parseAmount(e.credit), 0))}
										</td>
										<td className="px-3 py-2 text-right text-xs font-bold">
											{formatCurrency(metrics.netBalance)}
										</td>
										<td colSpan={4} />
									</tr>
								</tfoot>
							) : null}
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
				title="Add GL Entry"
				description="General Ledger workspace with document-style preview and journal posting flow."
				createLabel="Create GL Entry"
				form={<GLEntryForm draft={draft} setDraft={setDraft} coaAccounts={coaAccounts} />}
				preview={<GLEntryPreview metadata={metadata} record={draft} entries={entries} />}
				onCreate={handleCreate}
				onSaveDraft={handleCreate}
				onReset={() => {
					const firstActive = coaAccounts.find(a => a.status === "Active")?.accountNumber ?? "1000"
					setDraft(createEmptyDraft(entries, firstActive))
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
				title="Edit GL Entry"
				description="Update journal entry date, amounts, account code, and workflow status."
				createLabel="Save Changes"
				form={<GLEntryForm draft={editDraft} setDraft={setEditDraft} coaAccounts={coaAccounts} />}
				preview={
					<GLEntryPreview
						metadata={metadata}
						record={{ ...editDraft, referenceNo: editingRecord?.referenceNo }}
						entries={entries}
					/>
				}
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
					title={viewRecord.referenceNo}
					description="General Ledger Module"
					createLabel="Close"
					form={null}
					preview={
						<GLEntryPreview
							metadata={metadata}
							record={{
								referenceNo: viewRecord.referenceNo,
								date: viewRecord.date,
								description: viewRecord.description,
								debit: viewRecord.debit,
								credit: viewRecord.credit,
								journalReference: viewRecord.journalReference,
								accountCode: viewRecord.accountCode,
								status: viewRecord.status,
								notes: viewRecord.notes,
								clientId: viewRecord.clientId ?? "",
								clientName: viewRecord.clientName ?? "",
							}}
							entries={entries}
						/>
					}
					onCreate={() => setViewRecord(null)}
					viewMode
				/>
			) : null}
		</PsmsModulePage>
	)
}
