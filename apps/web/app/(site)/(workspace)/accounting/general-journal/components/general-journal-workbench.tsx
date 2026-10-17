"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import {
	BookmarkCheck01Icon,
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
	type ChartOfAccount,
	type TaxClient,
} from "../../chart-of-accounts/components/chart-of-accounts-workbench"

// ─── Types ────────────────────────────────────────────────────────────────────

type JournalEntryLine = {
	id: string
	accountCode: string
	particulars: string
	lineType: "debit" | "credit"
	amount: string
}

export type JournalEntry = {
	id: string
	entryNo: string
	date: string
	narration: string
	status: string
	lines: JournalEntryLine[]
	postedToGL: boolean
	clientId?: string
	clientName?: string
}

// Mirror of GL entry — used when posting journal lines to the ledger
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
}

type JEStatusFilter = "All" | "Draft" | "Review" | "Approved" | "Posted" | "Voided"

type JournalEntryLineDraft = {
	id: string
	accountCode: string
	particulars: string
	lineType: "debit" | "credit"
	amount: string
}

type JournalEntryDraft = {
	date: string
	narration: string
	lines: JournalEntryLineDraft[]
	clientId: string
	clientName: string
}

// ─── Default data ─────────────────────────────────────────────────────────────

export const DEFAULT_JOURNAL_ENTRIES: JournalEntry[] = [
	{
		id: "je-default-001",
		entryNo: "JE-2026-0001",
		date: "01/01/2026",
		narration: "Being the initial cash investment in the business.",
		status: "Posted",
		postedToGL: true,
		clientId: "client-004",
		clientName: "Employee Services Fund",
		lines: [
			{
				id: "jel-001-1",
				accountCode: "1000",
				particulars: "Cash and Cash Equivalents",
				lineType: "debit",
				amount: "$10,000",
			},
			{
				id: "jel-001-2",
				accountCode: "3000",
				particulars: "Government Equity",
				lineType: "credit",
				amount: "$10,000",
			},
		],
	},
	{
		id: "je-default-002",
		entryNo: "JE-2026-0002",
		date: "01/05/2026",
		narration: "Being the acquisition of office furniture for operational use.",
		status: "Posted",
		postedToGL: true,
		clientId: "client-001",
		clientName: "Apex Office Solutions, Inc.",
		lines: [
			{
				id: "jel-002-1",
				accountCode: "1500",
				particulars: "Property, Plant and Equipment",
				lineType: "debit",
				amount: "$500",
			},
			{
				id: "jel-002-2",
				accountCode: "1000",
				particulars: "Cash and Cash Equivalents",
				lineType: "credit",
				amount: "$500",
			},
		],
	},
	{
		id: "je-default-003",
		entryNo: "JE-2026-0003",
		date: "01/15/2026",
		narration: "Being the payment of monthly office rent.",
		status: "Posted",
		postedToGL: true,
		clientId: "client-005",
		clientName: "Metro Building Maintenance Co.",
		lines: [
			{
				id: "jel-003-1",
				accountCode: "5010",
				particulars: "Maintenance and Operations",
				lineType: "debit",
				amount: "$1,000",
			},
			{
				id: "jel-003-2",
				accountCode: "1000",
				particulars: "Cash and Cash Equivalents",
				lineType: "credit",
				amount: "$1,000",
			},
		],
	},
	{
		id: "je-default-004",
		entryNo: "JE-2026-0004",
		date: "01/20/2026",
		narration: "Being revenue earned from service delivery activities.",
		status: "Approved",
		postedToGL: false,
		clientId: "client-003",
		clientName: "TechCore Systems Corporation",
		lines: [
			{
				id: "jel-004-1",
				accountCode: "1010",
				particulars: "Accounts Receivable",
				lineType: "debit",
				amount: "$2,000",
			},
			{
				id: "jel-004-2",
				accountCode: "4000",
				particulars: "Revenue from Services",
				lineType: "credit",
				amount: "$2,000",
			},
		],
	},
	{
		id: "je-default-005",
		entryNo: "JE-2026-0005",
		date: "01/25/2026",
		narration: "Being cash collected against accounts receivable for services rendered.",
		status: "Draft",
		postedToGL: false,
		clientId: "client-003",
		clientName: "TechCore Systems Corporation",
		lines: [
			{
				id: "jel-005-1",
				accountCode: "1000",
				particulars: "Cash and Cash Equivalents",
				lineType: "debit",
				amount: "$2,000",
			},
			{
				id: "jel-005-2",
				accountCode: "1010",
				particulars: "Accounts Receivable",
				lineType: "credit",
				amount: "$2,000",
			},
		],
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

function createEntryNo(entries: JournalEntry[]): string {
	const highest = entries.reduce((max, entry) => {
		const match = entry.entryNo.match(/JE-\d{4}-(\d+)/)
		const num = match && match[1] ? parseInt(match[1], 10) : 0
		return Math.max(max, num)
	}, 0)
	return `JE-2026-${String(highest + 1).padStart(4, "0")}`
}

function getEntryTotals(entry: { lines: Array<{ lineType: string; amount: string }> }): {
	debit: number
	credit: number
	balanced: boolean
} {
	const debit = entry.lines
		.filter(l => l.lineType === "debit")
		.reduce((s, l) => s + parseAmount(l.amount), 0)
	const credit = entry.lines
		.filter(l => l.lineType === "credit")
		.reduce((s, l) => s + parseAmount(l.amount), 0)
	return { debit, credit, balanced: Math.abs(debit - credit) < 0.01 && debit > 0 }
}

function getJEStatusChipClass(status: string) {
	const n = status.toLowerCase()
	if (n === "posted")
		return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
	if (n === "approved") return "bg-sky-100 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300"
	if (n === "pending review")
		return "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
	if (n === "voided")
		return "bg-slate-200 dark:bg-muted text-slate-500 dark:text-slate-400 line-through"
	return "bg-slate-100 dark:bg-muted/65 text-slate-700 dark:text-slate-300"
}

function matchesStatusFilter(status: string, filter: JEStatusFilter): boolean {
	if (filter === "All") return true
	if (filter === "Review") return status.toLowerCase() === "pending review"
	return status.toLowerCase() === filter.toLowerCase()
}

function getStatusCount(entries: JournalEntry[], filter: JEStatusFilter): number {
	if (filter === "All") return entries.length
	return entries.filter(e => matchesStatusFilter(e.status, filter)).length
}

function createEmptyLineDraft(
	lineType: "debit" | "credit",
	coaAccounts: ChartOfAccount[]
): JournalEntryLineDraft {
	const active = coaAccounts.filter(a => a.status === "Active")
	const pick = lineType === "credit" ? (active[1] ?? active[0]) : active[0]
	return {
		id: crypto.randomUUID(),
		accountCode: pick?.accountNumber ?? "1000",
		particulars: pick?.accountName ?? "Cash and Cash Equivalents",
		lineType,
		amount: "",
	}
}

function createEmptyDraft(coaAccounts: ChartOfAccount[]): JournalEntryDraft {
	return {
		date: "",
		narration: "",
		clientId: DEFAULT_TAX_CLIENTS[0]?.id ?? "",
		clientName: DEFAULT_TAX_CLIENTS[0]?.businessName ?? "",
		lines: [
			createEmptyLineDraft("debit", coaAccounts),
			createEmptyLineDraft("credit", coaAccounts),
		],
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
						className="border-input bg-background hover:bg-accent hover:text-foreground-foreground inline-flex h-10 w-full cursor-pointer items-center justify-start rounded-md border px-3 py-2 text-sm font-normal"
					/>
				}
			>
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

// ─── JournalEntryForm ─────────────────────────────────────────────────────────

function JournalEntryForm({
	draft,
	setDraft,
	coaAccounts,
	clients = DEFAULT_TAX_CLIENTS,
}: {
	draft: JournalEntryDraft
	setDraft: React.Dispatch<React.SetStateAction<JournalEntryDraft>>
	coaAccounts: ChartOfAccount[]
	clients?: TaxClient[]
}) {
	const { debit: debitTotal, credit: creditTotal, balanced } = getEntryTotals(draft)

	function addLine() {
		// New lines default to debit; user can toggle via the Dr/Cr badge
		setDraft(prev => ({
			...prev,
			lines: [...prev.lines, createEmptyLineDraft("debit", coaAccounts)],
		}))
	}

	function toggleLineType(id: string) {
		setDraft(prev => ({
			...prev,
			lines: prev.lines.map(l =>
				l.id === id ? { ...l, lineType: l.lineType === "debit" ? "credit" : "debit" } : l
			),
		}))
	}

	const handleClientChange = (clientId: string) => {
		const client = clients.find(c => c.id === clientId)
		if (client) {
			setDraft(prev => ({ ...prev, clientId: client.id, clientName: client.businessName }))
		}
	}

	function removeLine(id: string) {
		setDraft(prev => ({ ...prev, lines: prev.lines.filter(l => l.id !== id) }))
	}

	function handleAccountChange(id: string, accountNumber: string) {
		const account = coaAccounts.find(a => a.accountNumber === accountNumber)
		setDraft(prev => ({
			...prev,
			lines: prev.lines.map(l =>
				l.id === id
					? { ...l, accountCode: accountNumber, particulars: account?.accountName ?? l.particulars }
					: l
			),
		}))
	}

	function updateLine(id: string, field: keyof JournalEntryLineDraft, value: string) {
		setDraft(prev => ({
			...prev,
			lines: prev.lines.map(l => (l.id === id ? { ...l, [field]: value } : l)),
		}))
	}

	return (
		<div className="space-y-4">
			{/* Client & Date Row */}
			<div className="grid grid-cols-2 gap-4">
				<div className="space-y-1">
					<label className="text-[11px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
						Business / Client
					</label>
					<select
						value={draft.clientId}
						onChange={e => handleClientChange(e.target.value)}
						className="bg-background dark:border-border flex h-9 w-full rounded-md border border-slate-200 px-3 py-1 text-sm shadow-sm transition-colors focus:border-green-500 focus:ring-1 focus:ring-green-500"
					>
						<option value="">Select a client...</option>
						{clients.map(c => (
							<option key={c.id} value={c.id}>
								{c.businessName}
							</option>
						))}
					</select>
				</div>
				<div className="space-y-1">
					<label className="text-[11px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
						Date
					</label>
					<DatePicker
						value={draft.date}
						onChange={v => setDraft(p => ({ ...p, date: v }))}
						placeholder="Select journal entry date"
					/>
				</div>
			</div>

			{/* Lines */}
			<div className="space-y-2">
				<div className="flex items-center justify-between">
					<div>
						<label className="text-sm font-medium">Journal Lines</label>
						<p className="text-muted-foreground text-xs">
							Click the{" "}
							<span className="font-semibold text-emerald-700 dark:text-emerald-300">Dr</span> /{" "}
							<span className="font-semibold text-rose-700 dark:text-rose-300">Cr</span> badge on
							any row to toggle its type.
						</p>
					</div>
					<button
						type="button"
						onClick={addLine}
						className="bg-background hover:bg-muted dark:border-border h-7 rounded border border-slate-300 px-3 text-xs font-medium text-slate-700 dark:text-slate-300"
					>
						+ Add Line
					</button>
				</div>

				<div className="overflow-hidden rounded-md border">
					<table className="min-w-full text-xs">
						<thead>
							<tr className="bg-green-700 text-white">
								<th className="w-14 px-2 py-1.5 text-center text-[11px] font-semibold">
									Type
									<span className="block text-[9px] font-normal opacity-75">(click to toggle)</span>
								</th>
								<th className="px-2 py-1.5 text-left font-semibold">Account &amp; Title</th>
								<th className="w-24 px-2 py-1.5 text-right font-semibold">Debit</th>
								<th className="w-24 px-2 py-1.5 text-right font-semibold">Credit</th>
								<th className="w-8 px-2 py-1.5" />
							</tr>
						</thead>
						<tbody>
							{draft.lines.map(line => (
								<tr
									key={line.id}
									className={`border-t ${
										line.lineType === "credit"
											? "border-l-2 border-l-rose-300 bg-rose-50/40 dark:bg-rose-950/40"
											: "border-l-2 border-l-emerald-300 bg-emerald-50/30 dark:bg-emerald-950/30"
									}`}
								>
									{/* Clickable Dr/Cr toggle — plain button, NOT inside PopoverTrigger */}
									<td className="px-2 py-1.5 text-center">
										<button
											type="button"
											title="Click to switch between Debit and Credit"
											onClick={() => toggleLineType(line.id)}
											className={`w-10 rounded px-1.5 py-1 text-xs font-bold transition-colors ${
												line.lineType === "debit"
													? "bg-emerald-100 text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
													: "bg-rose-100 text-rose-700 hover:bg-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/40"
											}`}
										>
											{line.lineType === "debit" ? "Dr" : "Cr"}
										</button>
									</td>
									<td className={`px-2 py-1.5 ${line.lineType === "credit" ? "pl-5" : ""}`}>
										<select
											value={line.accountCode}
											onChange={e => handleAccountChange(line.id, e.target.value)}
											className="bg-background mb-1 h-7 w-full rounded border px-1.5 text-xs"
										>
											{coaAccounts
												.filter(a => a.status === "Active")
												.map(a => (
													<option key={a.accountNumber} value={a.accountNumber}>
														{a.accountNumber} – {a.accountName}
													</option>
												))}
										</select>
										<Input
											value={line.particulars}
											onChange={e => updateLine(line.id, "particulars", e.target.value)}
											className="h-6 text-[11px] text-slate-600 dark:text-slate-300"
											placeholder="Account title / explanation"
										/>
									</td>
									<td className="px-2 py-1.5">
										{line.lineType === "debit" ? (
											<Input
												value={line.amount}
												onChange={e => updateLine(line.id, "amount", e.target.value)}
												className="h-7 text-right text-xs"
												placeholder="0.00"
											/>
										) : (
											<span className="text-muted-foreground block text-right text-xs">—</span>
										)}
									</td>
									<td className="px-2 py-1.5">
										{line.lineType === "credit" ? (
											<Input
												value={line.amount}
												onChange={e => updateLine(line.id, "amount", e.target.value)}
												className="h-7 text-right text-xs"
												placeholder="0.00"
											/>
										) : (
											<span className="text-muted-foreground block text-right text-xs">—</span>
										)}
									</td>
									<td className="px-2 py-1.5 text-center">
										<button
											type="button"
											onClick={() => removeLine(line.id)}
											className="text-muted-foreground text-base leading-none hover:text-rose-600 dark:hover:text-rose-400"
										>
											×
										</button>
									</td>
								</tr>
							))}

							{/* Totals */}
							{draft.lines.length > 0 && (
								<tr className="dark:bg-muted/65 border-t bg-slate-100 text-xs font-semibold">
									<td
										colSpan={2}
										className="px-2 py-1.5 text-right text-slate-600 dark:text-slate-300"
									>
										Total
									</td>
									<td className="px-2 py-1.5 text-right text-emerald-700 dark:text-emerald-300">
										{formatCurrency(debitTotal)}
									</td>
									<td className="px-2 py-1.5 text-right text-rose-700 dark:text-rose-300">
										{formatCurrency(creditTotal)}
									</td>
									<td />
								</tr>
							)}
						</tbody>
					</table>
				</div>

				{draft.lines.length === 0 && (
					<p className="text-muted-foreground text-center text-xs">
						No lines yet. Click &ldquo;+ Add Line&rdquo; to begin.
					</p>
				)}
				{draft.lines.length > 0 && balanced && (
					<p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
						✓ Entry is balanced.
					</p>
				)}
				{draft.lines.length > 0 && !balanced && (
					<p className="text-xs font-medium text-rose-600 dark:text-rose-400">
						Unbalanced — Debits ({formatCurrency(debitTotal)}) ≠ Credits (
						{formatCurrency(creditTotal)})
					</p>
				)}
			</div>

			{/* Narration */}
			<div className="space-y-2">
				<label className="text-sm font-medium">Narration</label>
				<Textarea
					value={draft.narration}
					onChange={e => setDraft(p => ({ ...p, narration: e.target.value }))}
					rows={3}
					placeholder="(Being the description of this journal entry…)"
				/>
			</div>
		</div>
	)
}

// ─── JournalEntryPreview ──────────────────────────────────────────────────────

function JournalEntryPreview({
	record,
	entryNo,
	coaByNumber,
}: {
	record: JournalEntryDraft & { postedToGL?: boolean }
	entryNo: string
	coaByNumber: Map<string, ChartOfAccount>
}) {
	const { debit: debitTotal, credit: creditTotal, balanced } = getEntryTotals(record)

	return (
		<div className="bg-background rounded-md border p-4 text-xs">
			<h4 className="mb-0.5 text-center text-sm font-bold tracking-wide">
				FINANCIAL MANAGEMENT INFORMATION SYSTEM
			</h4>
			<p className="mb-3 text-center text-sm font-semibold">GENERAL JOURNAL</p>

			<div className="mb-3 flex justify-between text-[11px]">
				<span>
					<span className="font-semibold">Entry No.:</span> {entryNo}
				</span>
				<span>
					<span className="font-semibold">Date:</span> {record.date || "—"}
				</span>
			</div>

			<div className="mb-3 overflow-hidden rounded-md border">
				<table className="min-w-full text-[11px]">
					<thead>
						<tr className="bg-green-700 text-white">
							<th className="w-14 px-2 py-1.5 text-left font-semibold">Date</th>
							<th className="px-2 py-1.5 text-left font-semibold">
								Account Titles and Explanation
							</th>
							<th className="w-20 px-2 py-1.5 text-right font-semibold">Debit</th>
							<th className="w-20 px-2 py-1.5 text-right font-semibold">Credit</th>
						</tr>
					</thead>
					<tbody>
						{record.lines.length === 0 ? (
							<tr>
								<td colSpan={4} className="text-muted-foreground px-2 py-3 text-center italic">
									No journal lines.
								</td>
							</tr>
						) : (
							record.lines.map((line, index) => {
								const account = coaByNumber.get(line.accountCode)
								const accountName = account?.accountName ?? line.particulars ?? line.accountCode
								const label =
									line.lineType === "credit" ? `    To ${accountName} A/c` : `${accountName} A/c`

								return (
									<tr key={line.id} className="border-t">
										<td className="px-2 py-1 text-slate-500 dark:text-slate-400">
											{index === 0 ? record.date || "—" : ""}
										</td>
										<td
											className={`px-2 py-1 ${line.lineType === "credit" ? "pl-8 italic" : "font-medium"}`}
										>
											{label}
										</td>
										<td className="px-2 py-1 text-right">
											{line.lineType === "debit" ? line.amount || "—" : ""}
										</td>
										<td className="px-2 py-1 text-right">
											{line.lineType === "credit" ? line.amount || "—" : ""}
										</td>
									</tr>
								)
							})
						)}

						{record.narration && (
							<tr className="bg-muted border-t">
								<td className="px-2 py-1" />
								<td className="text-muted-foreground px-2 py-1 italic" colSpan={3}>
									({record.narration})
								</td>
							</tr>
						)}

						{record.lines.length > 0 && (
							<tr className="dark:bg-muted/65 border-t bg-slate-100 font-semibold">
								<td
									colSpan={2}
									className="px-2 py-1.5 text-right text-slate-600 dark:text-slate-300"
								>
									Total
								</td>
								<td className="px-2 py-1.5 text-right text-emerald-700 dark:text-emerald-300">
									{formatCurrency(debitTotal)}
								</td>
								<td className="px-2 py-1.5 text-right text-rose-700 dark:text-rose-300">
									{formatCurrency(creditTotal)}
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>

			<div className="flex items-center justify-between text-[11px]">
				<span
					className={`font-medium ${balanced ? "text-emerald-700 dark:text-emerald-300" : "text-rose-600 dark:text-rose-400"}`}
				>
					{balanced
						? "✓ Balanced"
						: `Unbalanced — difference: ${formatCurrency(Math.abs(debitTotal - creditTotal))}`}
				</span>
				{record.postedToGL && (
					<span className="rounded bg-emerald-100 px-2 py-0.5 font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
						Posted to GL
					</span>
				)}
			</div>
		</div>
	)
}

// ─── GeneralJournalWorkbench ──────────────────────────────────────────────────

export function GeneralJournalWorkbench() {
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)

	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<JEStatusFilter>("All")
	const [clientFilter, setClientFilter] = useState<string>("All")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)

	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [isEditOpen, setIsEditOpen] = useState(false)
	const [viewRecord, setViewRecord] = useState<JournalEntry | null>(null)
	const [editingRecord, setEditingRecord] = useState<JournalEntry | null>(null)
	const [formError, setFormError] = useState<string | null>(null)
	const [selectedClient, setSelectedClient] = useState<TaxClient | null>(null)

	const [draft, setDraft] = useState<JournalEntryDraft>(() =>
		createEmptyDraft(DEFAULT_COA_ACCOUNTS)
	)
	const [editDraft, setEditDraft] = useState<JournalEntryDraft>(() =>
		createEmptyDraft(DEFAULT_COA_ACCOUNTS)
	)

	const hasSeededDefaults = useRef(false)

	const {
		value: entries,
		setValue: setEntries,
		isHydrating,
		error,
		reset,
	} = useGamCollectionState<JournalEntry[]>({
		moduleKey: "accounting-general-journal",
		collectionKey: "entries",
		initialValue: DEFAULT_JOURNAL_ENTRIES,
	})

	// GL entries — written to when posting a journal entry
	const { value: glEntries, setValue: setGLEntries } = useGamCollectionState<GeneralLedgerEntry[]>({
		moduleKey: "accounting-general-ledger",
		collectionKey: "entries",
		initialValue: [],
	})

	// COA — account code selector
	const { value: coaAccounts } = useGamCollectionState<ChartOfAccount[]>({
		moduleKey: "accounting-chart-of-accounts",
		collectionKey: "accounts",
		initialValue: DEFAULT_COA_ACCOUNTS,
	})

	const coaByNumber = useMemo(
		() => new Map(coaAccounts.map(a => [a.accountNumber, a])),
		[coaAccounts]
	)

	const filteredEntries = useMemo(() => {
		const trimmed = search.trim().toLowerCase()
		return entries.filter(entry => {
			const matchesSearch =
				trimmed.length === 0 ||
				[
					entry.entryNo,
					entry.date,
					entry.narration,
					entry.clientName || "",
					entry.status,
					...entry.lines.map(l => l.particulars),
					...entry.lines.map(l => l.accountCode),
				]
					.join(" ")
					.toLowerCase()
					.includes(trimmed)

			const matchesStatus = matchesStatusFilter(entry.status, statusFilter)
			const matchesClient = clientFilter === "All" || entry.clientId === clientFilter

			return matchesSearch && matchesStatus && matchesClient
		})
	}, [entries, search, statusFilter, clientFilter])

	const totalPages = Math.max(1, Math.ceil(filteredEntries.length / pageSize))

	const paginatedEntries = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredEntries.slice(start, start + pageSize)
	}, [filteredEntries, page, pageSize])

	const metrics = useMemo(() => {
		const total = entries.length
		const posted = entries.filter(e => e.postedToGL).length
		const pending = entries.filter(e => !e.postedToGL && e.status !== "Voided").length
		const balanced = entries.filter(e => getEntryTotals(e).balanced).length
		return { total, posted, pending, balanced }
	}, [entries])

	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	useEffect(() => {
		if (hasSeededDefaults.current || isHydrating || entries.length > 0) return
		hasSeededDefaults.current = true
		setEntries(DEFAULT_JOURNAL_ENTRIES)
	}, [isHydrating, entries.length, setEntries])

	if (isSessionLoading) {
		return (
			<PsmsModulePage
				title="General Journal"
				description="Record and post balanced journal entries to the General Ledger."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessAnyCapability(currentRole, ["module.accounting.general-ledger" as AppCapability])) {
		return (
			<PsmsModulePage
				title="General Journal"
				description="Record and post balanced journal entries to the General Ledger."
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					You do not have access to the General Journal module.
				</div>
			</PsmsModulePage>
		)
	}

	function validateDraft(d: JournalEntryDraft): string | null {
		if (!d.date) return "Date is required."
		if (d.lines.length === 0) return "At least one journal line is required."
		const hasDebit = d.lines.some(l => l.lineType === "debit" && parseAmount(l.amount) > 0)
		const hasCredit = d.lines.some(l => l.lineType === "credit" && parseAmount(l.amount) > 0)
		if (!hasDebit) return "At least one debit line with an amount is required."
		if (!hasCredit) return "At least one credit line with an amount is required."
		const { balanced, debit, credit } = getEntryTotals(d)
		if (!balanced)
			return `Entry is unbalanced. Debits (${formatCurrency(debit)}) must equal Credits (${formatCurrency(credit)}).`
		return null
	}

	function openCreateModal() {
		setDraft(createEmptyDraft(coaAccounts))
		setFormError(null)
		setIsCreateOpen(true)
	}

	function openEditModal(record: JournalEntry) {
		if (record.postedToGL) return
		setEditingRecord(record)
		setEditDraft({
			date: record.date,
			narration: record.narration,
			clientId: record.clientId ?? DEFAULT_TAX_CLIENTS[0]?.id ?? "",
			clientName: record.clientName ?? DEFAULT_TAX_CLIENTS[0]?.businessName ?? "",
			lines: record.lines.map(l => ({ ...l })),
		})
		setFormError(null)
		setIsEditOpen(true)
	}

	function handleCreate() {
		const err = validateDraft(draft)
		if (err) {
			setFormError(err)
			return
		}
		const nextEntry: JournalEntry = {
			id: crypto.randomUUID(),
			entryNo: createEntryNo(entries),
			date: draft.date,
			narration: draft.narration.trim(),
			status: "Draft",
			postedToGL: false,
			clientId: draft.clientId,
			clientName: draft.clientName,
			lines: draft.lines.map(l => ({ ...l, id: crypto.randomUUID() })),
		}
		setEntries(prev => [...prev, nextEntry])
		setIsCreateOpen(false)
		setDraft(createEmptyDraft(coaAccounts))
		setFormError(null)
	}

	function handleEdit() {
		if (!editingRecord) return
		const err = validateDraft(editDraft)
		if (err) {
			setFormError(err)
			return
		}
		setEntries(prev =>
			prev.map(e =>
				e.id === editingRecord.id
					? {
							...e,
							date: editDraft.date,
							narration: editDraft.narration.trim(),
							clientId: editDraft.clientId,
							clientName: editDraft.clientName,
							lines: editDraft.lines.map(l => ({ ...l })),
						}
					: e
			)
		)
		setIsEditOpen(false)
		setEditingRecord(null)
		setFormError(null)
	}

	function handleDelete(record: JournalEntry) {
		if (record.postedToGL) {
			alert("Cannot delete a journal entry that has been posted to the General Ledger.")
			return
		}
		if (!window.confirm(`Delete journal entry ${record.entryNo}?`)) return
		setEntries(prev => prev.filter(e => e.id !== record.id))
	}

	function handleStatusAdvance(record: JournalEntry, nextStatus: string) {
		setEntries(prev => prev.map(e => (e.id === record.id ? { ...e, status: nextStatus } : e)))
	}

	function postToGL(entry: JournalEntry) {
		if (
			!window.confirm(
				`Post ${entry.entryNo} to the General Ledger? This will create ${entry.lines.length} GL entries and cannot be undone.`
			)
		)
			return

		const highestGLSuffix = glEntries.reduce((max, e) => {
			const match = e.referenceNo.match(/GL-\d{4}-(\d+)/)
			const num = match && match[1] ? parseInt(match[1], 10) : 0
			return Math.max(max, num)
		}, 0)

		const newGLEntries: GeneralLedgerEntry[] = entry.lines.map((line, i) => ({
			id: crypto.randomUUID(),
			referenceNo: `GL-2026-${String(highestGLSuffix + i + 1).padStart(4, "0")}`,
			date: entry.date,
			description:
				line.particulars || coaByNumber.get(line.accountCode)?.accountName || line.accountCode,
			debit: line.lineType === "debit" ? line.amount : "",
			credit: line.lineType === "credit" ? line.amount : "",
			journalReference: entry.entryNo,
			clientId: entry.clientId,
			clientName: entry.clientName,
			accountCode: line.accountCode,
			status: "Posted",
			notes: entry.narration,
		}))

		setGLEntries(prev => [...prev, ...newGLEntries])
		setEntries(prev =>
			prev.map(e => (e.id === entry.id ? { ...e, status: "Posted", postedToGL: true } : e))
		)
	}

	function getRowCustomActions(entry: JournalEntry) {
		const actions: { label: string; onClick: (row: JournalEntry) => void }[] = []

		if (entry.status === "Draft" && !entry.postedToGL) {
			actions.push({
				label: "Submit for Review",
				onClick: r => handleStatusAdvance(r, "Pending Review"),
			})
		}
		if (entry.status === "Pending Review") {
			actions.push({ label: "Approve", onClick: r => handleStatusAdvance(r, "Approved") })
			actions.push({ label: "Return to Draft", onClick: r => handleStatusAdvance(r, "Draft") })
		}
		if (entry.status === "Approved" && !entry.postedToGL) {
			actions.push({ label: "Post to GL", onClick: r => postToGL(r) })
			actions.push({ label: "Return to Draft", onClick: r => handleStatusAdvance(r, "Draft") })
		}
		if (!entry.postedToGL && entry.status !== "Voided") {
			actions.push({ label: "Void", onClick: r => handleStatusAdvance(r, "Voided") })
		}

		return actions
	}

	const headerContent = (
		<div className="flex flex-wrap items-center justify-end gap-2">
			<select
				className="bg-background dark:border-border h-9 rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-700 shadow-sm focus:border-orange-500 focus:ring-1 focus:ring-orange-500 focus:outline-none dark:text-slate-300"
				value={clientFilter}
				onChange={e => {
					setClientFilter(e.target.value)
					setPage(1)
				}}
			>
				<option value="All">All Clients</option>
				{DEFAULT_TAX_CLIENTS.map(c => (
					<option key={c.id} value={c.id}>
						{c.businessName}
					</option>
				))}
			</select>
			<Button
				variant="outline"
				onClick={() => {
					void reset()
				}}
			>
				Clear Workspace
			</Button>
			<ModuleHeaderActions
				createLabel="New Journal Entry"
				onCreate={openCreateModal}
				storyTitle="General Journal User Stories"
				story="As the accounting officer, I want to record journal entries with balanced debit and credit lines so that financial transactions are accurately captured and can be posted to the General Ledger."
				regulatoryBasis="Financial TOR — General Journal is the book of original entry. All postings to the GL must originate from approved and balanced journal entries."
				schemaReference="gam_page_collections (accounting-general-journal / entries)"
				schemaColumns={["id", "entryNo", "date", "narration", "status", "lines[]", "postedToGL"]}
				acceptanceChecks={[
					"Journal entries require at least one debit and one credit line.",
					"Total debits must equal total credits before saving.",
					"Account codes reference active accounts from the Chart of Accounts.",
					"Approved entries can be posted to the General Ledger with a single action.",
					"Posting creates corresponding GL entries (one per line) with the JE number as journalReference.",
					"Posted entries are locked and cannot be edited or deleted.",
				]}
			/>
		</div>
	)

	return (
		<PsmsModulePage
			title="General Journal"
			description="The book of original entry. Record balanced journal entries and post them to the General Ledger. Each entry must have equal total debits and credits. Posting a journal entry automatically creates the corresponding General Ledger entries."
			headerChildren={headerContent}
		>
			<div className="space-y-4">
				{/* Metrics */}
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Total Entries"
						value={metrics.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Posted to GL"
						value={metrics.posted}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Pending Post"
						value={metrics.pending}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Balanced Entries"
						value={metrics.balanced}
						icon={<HugeiconsIcon icon={BookmarkCheck01Icon} className="size-5" />}
					/>
				</div>

				{/* Table */}
				<div className="bg-background rounded-lg border p-4">
					<div className="grid gap-2">
						<StepperTabs
							value={statusFilter}
							onValueChange={v => {
								setStatusFilter(v as JEStatusFilter)
								setPage(1)
							}}
							items={[
								{ value: "All", label: "All", count: getStatusCount(entries, "All") },
								{ value: "Draft", label: "Draft", count: getStatusCount(entries, "Draft") },
								{ value: "Review", label: "Review", count: getStatusCount(entries, "Review") },
								{
									value: "Approved",
									label: "Approved",
									count: getStatusCount(entries, "Approved"),
								},
								{ value: "Posted", label: "Posted", count: getStatusCount(entries, "Posted") },
								{ value: "Voided", label: "Voided", count: getStatusCount(entries, "Voided") },
							]}
						/>
						<Input
							value={search}
							onChange={e => {
								setSearch(e.target.value)
								setPage(1)
							}}
							placeholder="Search by entry number, date, narration, or account"
						/>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead>
								<tr className="bg-green-700 text-white">
									<th className="px-3 py-2.5 text-left text-xs font-semibold">No.</th>
									<th className="px-3 py-2.5 text-left text-xs font-semibold">Entry No.</th>
									<th className="px-3 py-2.5 text-left text-xs font-semibold">Date</th>
									<th className="px-3 py-2.5 text-left text-xs font-semibold">
										Account Titles / Narration
									</th>
									<th className="px-3 py-2.5 text-center text-xs font-semibold">Lines</th>
									<th className="px-3 py-2.5 text-right text-xs font-semibold">Debit</th>
									<th className="px-3 py-2.5 text-right text-xs font-semibold">Credit</th>
									<th className="px-3 py-2.5 text-center text-xs font-semibold">Balanced</th>
									<th className="px-3 py-2.5 text-center text-xs font-semibold">Status</th>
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
											Loading General Journal…
										</td>
									</tr>
								) : paginatedEntries.length === 0 ? (
									<tr>
										<td
											className="text-muted-foreground px-3 py-6 text-center text-sm"
											colSpan={10}
										>
											No journal entries match the current filters.
										</td>
									</tr>
								) : (
									paginatedEntries.map((entry, rowIndex) => {
										const globalIndex = (page - 1) * pageSize + rowIndex + 1
										const { debit, credit, balanced } = getEntryTotals(entry)
										const firstDebitLine = entry.lines.find(l => l.lineType === "debit")
										const firstCreditLine = entry.lines.find(l => l.lineType === "credit")
										const firstDebitName = firstDebitLine
											? (coaByNumber.get(firstDebitLine.accountCode)?.accountName ??
												firstDebitLine.particulars)
											: "—"
										const firstCreditName = firstCreditLine
											? (coaByNumber.get(firstCreditLine.accountCode)?.accountName ??
												firstCreditLine.particulars)
											: null

										return (
											<tr
												key={entry.id}
												className="hover:bg-muted border-b align-middle transition-colors"
											>
												<td className="text-muted-foreground px-3 py-2 text-xs font-medium">
													{globalIndex}
												</td>
												<td className="px-3 py-2 font-mono text-xs font-semibold">
													{entry.entryNo}
												</td>
												<td className="px-3 py-2 text-xs whitespace-nowrap">{entry.date}</td>
												<td className="px-3 py-2">
													<p className="dark:text-foreground font-medium text-slate-900">
														{firstDebitName}
													</p>
													{entry.clientName && (
														<button
															onClick={() => {
																const client = DEFAULT_TAX_CLIENTS.find(
																	c => c.id === entry.clientId
																)
																if (client) setSelectedClient(client)
															}}
															className="mt-0.5 text-[10px] font-bold text-orange-600 hover:text-orange-700 hover:underline dark:text-orange-400 dark:hover:text-orange-300"
														>
															{entry.clientName}
														</button>
													)}
													{firstCreditName && (
														<p className="text-muted-foreground mt-0.5 text-xs italic">
															To {firstCreditName}
														</p>
													)}
													{entry.narration ? (
														<p className="text-muted-foreground mt-1 line-clamp-1 text-[10px]">
															({entry.narration})
														</p>
													) : null}
												</td>
												<td className="px-3 py-2 text-center">
													<span className="dark:bg-muted/65 rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:text-slate-300">
														{entry.lines.length}
													</span>
												</td>
												<td className="px-3 py-2 text-right font-medium text-emerald-700 dark:text-emerald-300">
													{formatCurrency(debit)}
												</td>
												<td className="px-3 py-2 text-right font-medium text-rose-700 dark:text-rose-300">
													{formatCurrency(credit)}
												</td>
												<td className="px-3 py-2 text-center">
													<span
														className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
															balanced
																? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
																: "bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
														}`}
													>
														{balanced ? "Yes" : "No"}
													</span>
												</td>
												<td className="px-3 py-2 text-center">
													<span
														className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${getJEStatusChipClass(entry.status)}`}
													>
														{entry.status}
													</span>
													{entry.postedToGL && (
														<p className="mt-0.5 text-[10px] text-emerald-600 dark:text-emerald-400">
															→ GL
														</p>
													)}
												</td>
												<td className="px-3 py-2">
													<DataTableRowActions
														row={entry}
														onView={setViewRecord}
														onEdit={openEditModal}
														onDelete={handleDelete}
														customActions={getRowCustomActions(entry)}
													/>
												</td>
											</tr>
										)
									})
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
				title="New Journal Entry"
				description="Record a balanced journal entry. Debits and credits must equal before saving. Use the Chart of Accounts for account code selection."
				createLabel="Save Journal Entry"
				form={<JournalEntryForm draft={draft} setDraft={setDraft} coaAccounts={coaAccounts} />}
				preview={
					<JournalEntryPreview
						record={draft}
						entryNo={createEntryNo(entries)}
						coaByNumber={coaByNumber}
					/>
				}
				onCreate={handleCreate}
				onSaveDraft={handleCreate}
				onReset={() => {
					setDraft(createEmptyDraft(coaAccounts))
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
				title="Edit Journal Entry"
				description="Update journal lines and narration. Only unposted entries can be modified."
				createLabel="Save Changes"
				form={
					<JournalEntryForm draft={editDraft} setDraft={setEditDraft} coaAccounts={coaAccounts} />
				}
				preview={
					<JournalEntryPreview
						record={editDraft}
						entryNo={editingRecord?.entryNo ?? ""}
						coaByNumber={coaByNumber}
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
					title={viewRecord.entryNo}
					description={`General Journal — ${viewRecord.date}`}
					createLabel="Close"
					form={null}
					preview={
						<JournalEntryPreview
							record={{
								...viewRecord,
								clientId: viewRecord.clientId ?? "",
								clientName: viewRecord.clientName ?? "",
								lines: viewRecord.lines.map(l => ({ ...l })),
							}}
							entryNo={viewRecord.entryNo}
							coaByNumber={coaByNumber}
						/>
					}
					onCreate={() => setViewRecord(null)}
					viewMode
				/>
			) : null}
		</PsmsModulePage>
	)
}
