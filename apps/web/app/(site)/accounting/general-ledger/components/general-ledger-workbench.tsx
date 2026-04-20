"use client"

import { useEffect, useMemo, useState, type ReactNode } from "react"

import type { AppCapability } from "@repo/contracts"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { Textarea } from "@/core/components/ui/textarea"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"
import {
	useCloseGlPeriodMutation,
	useCreateGlChartAccountMutation,
	useCreateGlCurrencyMutation,
	useCreateGlJournalEntryMutation,
	useCreateGlPeriodMutation,
	useDeactivateGlChartAccountMutation,
	useDeleteGlCurrencyMutation,
	useDeleteGlJournalEntryMutation,
	useGlAccountBalanceTrendQuery,
	useGlChartAccountsQuery,
	useGlCurrenciesQuery,
	useGlJournalEntriesQuery,
	useGlPeriodsQuery,
	useOpenGlPeriodMutation,
	usePostGlJournalEntryMutation,
	useUpdateGlChartAccountMutation,
	useUpdateGlCurrencyMutation,
	useUpdateGlJournalEntryMutation,
	type GlAccountBalanceTrend,
	type GlChartAccount,
	type GlCurrency,
	type GlJournalEntry,
	type GlPeriod,
} from "@/features/general-ledger/api/use-general-ledger"

const CHART_ACCOUNT_CLASSIFICATIONS = [
	"Asset",
	"Liability",
	"Equity",
	"Revenue",
	"Expense",
	"Other",
] as const

const JOURNAL_STATUS_OPTIONS = ["All", "Draft", "Posted"] as const

type NoticeState = {
	tone: "success" | "error"
	message: string
} | null

type ChartAccountFormState = {
	id: number | null
	accountCode: string
	title: string
	classification: (typeof CHART_ACCOUNT_CLASSIFICATIONS)[number]
	isActive: boolean
}

type CurrencyFormState = {
	editingCurrencyCode: string | null
	currencyCode: string
	name: string
	exchangeRateToPhp: string
	isBase: boolean
	isActive: boolean
}

type PeriodFormState = {
	fiscalYear: string
	periodNo: string
	label: string
}

type JournalLineFormState = {
	localId: string
	accountId: string
	debitAmount: string
	creditAmount: string
	remarks: string
}

type JournalFormState = {
	id: number | null
	entryDate: string
	description: string
	periodId: string
	currencyCode: string
	lines: JournalLineFormState[]
}

function extractUserId(user: unknown): string | undefined {
	if (!user || typeof user !== "object" || !("id" in user)) return undefined
	const id = (user as { id?: unknown }).id
	return typeof id === "string" && id.trim().length > 0 ? id.trim() : undefined
}

function getErrorMessage(error: unknown) {
	if (error instanceof Error && error.message.trim().length > 0) return error.message
	return "Something went sideways while talking to the ledger."
}

function formatMoney(value: string | number) {
	const parsed = typeof value === "number" ? value : Number(value)
	return new Intl.NumberFormat("en-PH", {
		style: "currency",
		currency: "PHP",
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	}).format(Number.isFinite(parsed) ? parsed : 0)
}

function formatDateTime(value: string | null) {
	if (!value) return "—"
	const date = new Date(value)
	if (Number.isNaN(date.getTime())) return value
	return date.toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

function formatBucketLabel(bucket: string) {
	const [year, month] = bucket.split("-")
	if (!year || !month) return bucket
	const date = new Date(Number(year), Number(month) - 1, 1)
	return date.toLocaleDateString("en-PH", { month: "short", year: "numeric" })
}

function getStatusBadgeClass(status: string) {
	const normalized = status.toLowerCase()
	if (["posted", "open", "active"].includes(normalized)) {
		return "bg-emerald-100 text-emerald-700"
	}
	if (normalized === "draft") {
		return "bg-amber-100 text-amber-700"
	}
	if (["closed", "inactive"].includes(normalized)) {
		return "bg-slate-200 text-slate-700"
	}
	return "bg-slate-100 text-slate-700"
}

function buildEmptyChartAccountForm(): ChartAccountFormState {
	return {
		id: null,
		accountCode: "",
		title: "",
		classification: "Asset",
		isActive: true,
	}
}

function buildEmptyCurrencyForm(): CurrencyFormState {
	return {
		editingCurrencyCode: null,
		currencyCode: "",
		name: "",
		exchangeRateToPhp: "1.000000",
		isBase: false,
		isActive: true,
	}
}

function buildEmptyPeriodForm(): PeriodFormState {
	return {
		fiscalYear: String(new Date().getFullYear()),
		periodNo: "",
		label: "",
	}
}

function buildEmptyJournalLine(defaultAccountId = ""): JournalLineFormState {
	return {
		localId: crypto.randomUUID(),
		accountId: defaultAccountId,
		debitAmount: "0.00",
		creditAmount: "0.00",
		remarks: "",
	}
}

function buildEmptyJournalForm(
	defaultPeriodId = "",
	defaultCurrencyCode = "",
	defaultAccountId = ""
) {
	return {
		id: null,
		entryDate: new Date().toISOString().slice(0, 10),
		description: "",
		periodId: defaultPeriodId,
		currencyCode: defaultCurrencyCode,
		lines: [buildEmptyJournalLine(defaultAccountId), buildEmptyJournalLine(defaultAccountId)],
	} satisfies JournalFormState
}

function mapJournalEntryToForm(
	entry: GlJournalEntry,
	fallbackCurrencyCode: string,
	fallbackPeriodId: string
): JournalFormState {
	return {
		id: entry.id,
		entryDate: entry.entryDate,
		description: entry.description,
		periodId: String(entry.periodId ?? fallbackPeriodId),
		currencyCode: entry.currencyCode ?? fallbackCurrencyCode,
		lines: entry.lines.map(line => ({
			localId: crypto.randomUUID(),
			accountId: String(line.accountId ?? ""),
			debitAmount: Number(line.debitAmount) > 0 ? line.currencyAmount : "0.00",
			creditAmount: Number(line.creditAmount) > 0 ? line.currencyAmount : "0.00",
			remarks: line.remarks ?? "",
		})),
	}
}

function renderNotice(notice: NoticeState) {
	if (!notice) return null
	return (
		<div
			className={
				notice.tone === "success"
					? "rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"
					: "rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
			}
		>
			{notice.message}
		</div>
	)
}

function ResourceCard({
	title,
	description,
	children,
}: {
	title: string
	description: string
	children: ReactNode
}) {
	return (
		<div className="rounded-xl border bg-white p-4 shadow-sm">
			<div className="mb-4 space-y-1">
				<h3 className="text-base font-semibold text-slate-900">{title}</h3>
				<p className="text-sm text-slate-500">{description}</p>
			</div>
			{children}
		</div>
	)
}

function ChartAccountsTable({
	accounts,
	onEdit,
	onDeactivate,
	busyId,
}: {
	accounts: GlChartAccount[]
	onEdit: (account: GlChartAccount) => void
	onDeactivate: (account: GlChartAccount) => void
	busyId: number | null
}) {
	return (
		<div className="overflow-x-auto rounded-lg border">
			<table className="min-w-full divide-y divide-slate-200 text-sm">
				<thead className="bg-slate-50">
					<tr>
						<th className="px-3 py-2 text-left font-medium">Code</th>
						<th className="px-3 py-2 text-left font-medium">Title</th>
						<th className="px-3 py-2 text-left font-medium">Classification</th>
						<th className="px-3 py-2 text-left font-medium">Status</th>
						<th className="px-3 py-2 text-left font-medium">Updated</th>
						<th className="px-3 py-2 text-right font-medium">Actions</th>
					</tr>
				</thead>
				<tbody className="divide-y divide-slate-100 bg-white">
					{accounts.length === 0 ? (
						<tr>
							<td className="px-3 py-6 text-center text-sm text-slate-500" colSpan={6}>
								No chart accounts match the current filter.
							</td>
						</tr>
					) : (
						accounts.map(account => (
							<tr key={account.id}>
								<td className="px-3 py-2 font-mono text-xs">{account.accountCode}</td>
								<td className="px-3 py-2 font-medium text-slate-900">{account.title}</td>
								<td className="px-3 py-2 text-slate-600">{account.classification ?? "—"}</td>
								<td className="px-3 py-2">
									<span
										className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${getStatusBadgeClass(account.isActive ? "active" : "inactive")}`}
									>
										{account.isActive ? "Active" : "Inactive"}
									</span>
								</td>
								<td className="px-3 py-2 text-slate-500">{formatDateTime(account.updatedAt)}</td>
								<td className="px-3 py-2">
									<div className="flex justify-end gap-2">
										<Button variant="outline" size="sm" onClick={() => onEdit(account)}>
											Edit
										</Button>
										<Button
											variant="outline"
											size="sm"
											disabled={!account.isActive || busyId === account.id}
											onClick={() => onDeactivate(account)}
										>
											Deactivate
										</Button>
									</div>
								</td>
							</tr>
						))
					)}
				</tbody>
			</table>
		</div>
	)
}

function JournalEntriesTable({
	entries,
	onEdit,
	onPost,
	onDelete,
	busyEntryId,
}: {
	entries: GlJournalEntry[]
	onEdit: (entry: GlJournalEntry) => void
	onPost: (entry: GlJournalEntry) => void
	onDelete: (entry: GlJournalEntry) => void
	busyEntryId: number | null
}) {
	return (
		<div className="overflow-x-auto rounded-lg border">
			<table className="min-w-full divide-y divide-slate-200 text-sm">
				<thead className="bg-slate-50">
					<tr>
						<th className="px-3 py-2 text-left font-medium">Reference</th>
						<th className="px-3 py-2 text-left font-medium">Entry</th>
						<th className="px-3 py-2 text-left font-medium">Period</th>
						<th className="px-3 py-2 text-left font-medium">Currency</th>
						<th className="px-3 py-2 text-right font-medium">Debit</th>
						<th className="px-3 py-2 text-right font-medium">Credit</th>
						<th className="px-3 py-2 text-left font-medium">Status</th>
						<th className="px-3 py-2 text-right font-medium">Actions</th>
					</tr>
				</thead>
				<tbody className="divide-y divide-slate-100 bg-white">
					{entries.length === 0 ? (
						<tr>
							<td className="px-3 py-6 text-center text-sm text-slate-500" colSpan={8}>
								No journal entries found for the selected filters.
							</td>
						</tr>
					) : (
						entries.map(entry => (
							<tr key={entry.id}>
								<td className="px-3 py-3 align-top">
									<div className="space-y-1">
										<p className="font-semibold text-slate-900">{entry.referenceNo}</p>
										<p className="text-xs text-slate-500">{entry.entryDate}</p>
									</div>
								</td>
								<td className="px-3 py-3 align-top">
									<div className="space-y-2">
										<p className="font-medium text-slate-900">{entry.description}</p>
										<ul className="space-y-1 text-xs text-slate-600">
											{entry.lines.map(line => (
												<li key={line.id}>
													<span className="font-mono text-[11px]">{line.accountCode}</span> —{" "}
													{line.accountTitle}
													<span className="ml-2 font-medium">
														{Number(line.debitAmount) > 0 ? "Dr" : "Cr"}{" "}
														{formatMoney(line.currencyAmount)}
													</span>
													{line.remarks ? (
														<span className="text-slate-400"> · {line.remarks}</span>
													) : null}
												</li>
											))}
										</ul>
									</div>
								</td>
								<td className="px-3 py-3 align-top text-slate-600">
									<div className="space-y-1">
										<p>{entry.period}</p>
										<p className="text-xs text-slate-500">FY {entry.fiscalYear}</p>
									</div>
								</td>
								<td className="px-3 py-3 align-top text-slate-600">
									<div className="space-y-1">
										<p>{entry.currencyCode ?? "PHP"}</p>
										<p className="text-xs text-slate-500">Rate {entry.exchangeRate}</p>
									</div>
								</td>
								<td className="px-3 py-3 text-right align-top font-medium text-emerald-700">
									{formatMoney(entry.totalDebit)}
								</td>
								<td className="px-3 py-3 text-right align-top font-medium text-rose-700">
									{formatMoney(entry.totalCredit)}
								</td>
								<td className="px-3 py-3 align-top">
									<span
										className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${getStatusBadgeClass(entry.status)}`}
									>
										{entry.status}
									</span>
								</td>
								<td className="px-3 py-3 align-top">
									<div className="flex justify-end gap-2">
										<Button
											variant="outline"
											size="sm"
											disabled={entry.status === "Posted"}
											onClick={() => onEdit(entry)}
										>
											Edit
										</Button>
										<Button
											variant="outline"
											size="sm"
											disabled={entry.status === "Posted" || busyEntryId === entry.id}
											onClick={() => onPost(entry)}
										>
											Post
										</Button>
										<Button
											variant="outline"
											size="sm"
											disabled={entry.status === "Posted" || busyEntryId === entry.id}
											onClick={() => onDelete(entry)}
										>
											Delete
										</Button>
									</div>
								</td>
							</tr>
						))
					)}
				</tbody>
			</table>
		</div>
	)
}

function PeriodsTable({
	periods,
	onOpen,
	onClose,
	busyId,
}: {
	periods: GlPeriod[]
	onOpen: (period: GlPeriod) => void
	onClose: (period: GlPeriod) => void
	busyId: number | null
}) {
	return (
		<div className="overflow-x-auto rounded-lg border">
			<table className="min-w-full divide-y divide-slate-200 text-sm">
				<thead className="bg-slate-50">
					<tr>
						<th className="px-3 py-2 text-left font-medium">Fiscal Year</th>
						<th className="px-3 py-2 text-left font-medium">Period</th>
						<th className="px-3 py-2 text-left font-medium">Label</th>
						<th className="px-3 py-2 text-left font-medium">Status</th>
						<th className="px-3 py-2 text-left font-medium">Closed</th>
						<th className="px-3 py-2 text-right font-medium">Actions</th>
					</tr>
				</thead>
				<tbody className="divide-y divide-slate-100 bg-white">
					{periods.length === 0 ? (
						<tr>
							<td className="px-3 py-6 text-center text-sm text-slate-500" colSpan={6}>
								No periods have been configured yet.
							</td>
						</tr>
					) : (
						periods.map(period => (
							<tr key={period.id}>
								<td className="px-3 py-2 font-medium">{period.fiscalYear}</td>
								<td className="px-3 py-2">{period.periodNo}</td>
								<td className="px-3 py-2">{period.label}</td>
								<td className="px-3 py-2">
									<span
										className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${getStatusBadgeClass(period.status)}`}
									>
										{period.status}
									</span>
								</td>
								<td className="px-3 py-2 text-slate-500">{formatDateTime(period.closedAt)}</td>
								<td className="px-3 py-2">
									<div className="flex justify-end gap-2">
										{period.status === "Closed" ? (
											<Button
												variant="outline"
												size="sm"
												disabled={busyId === period.id}
												onClick={() => onOpen(period)}
											>
												Open
											</Button>
										) : (
											<Button
												variant="outline"
												size="sm"
												disabled={busyId === period.id}
												onClick={() => onClose(period)}
											>
												Close
											</Button>
										)}
									</div>
								</td>
							</tr>
						))
					)}
				</tbody>
			</table>
		</div>
	)
}

function CurrenciesTable({
	currencies,
	onEdit,
	onDelete,
	busyCode,
}: {
	currencies: GlCurrency[]
	onEdit: (currency: GlCurrency) => void
	onDelete: (currency: GlCurrency) => void
	busyCode: string | null
}) {
	return (
		<div className="overflow-x-auto rounded-lg border">
			<table className="min-w-full divide-y divide-slate-200 text-sm">
				<thead className="bg-slate-50">
					<tr>
						<th className="px-3 py-2 text-left font-medium">Code</th>
						<th className="px-3 py-2 text-left font-medium">Name</th>
						<th className="px-3 py-2 text-left font-medium">Exchange Rate</th>
						<th className="px-3 py-2 text-left font-medium">Flags</th>
						<th className="px-3 py-2 text-left font-medium">Updated</th>
						<th className="px-3 py-2 text-right font-medium">Actions</th>
					</tr>
				</thead>
				<tbody className="divide-y divide-slate-100 bg-white">
					{currencies.length === 0 ? (
						<tr>
							<td className="px-3 py-6 text-center text-sm text-slate-500" colSpan={6}>
								No currencies configured yet.
							</td>
						</tr>
					) : (
						currencies.map(currency => (
							<tr key={currency.currencyCode}>
								<td className="px-3 py-2 font-mono text-xs">{currency.currencyCode}</td>
								<td className="px-3 py-2 font-medium">{currency.name}</td>
								<td className="px-3 py-2">{currency.exchangeRateToPhp}</td>
								<td className="px-3 py-2">
									<div className="flex flex-wrap gap-2">
										{currency.isBase ? (
											<Badge className="bg-sky-100 text-sky-700">Base</Badge>
										) : null}
										<Badge
											className={
												currency.isActive
													? "bg-emerald-100 text-emerald-700"
													: "bg-slate-200 text-slate-700"
											}
										>
											{currency.isActive ? "Active" : "Inactive"}
										</Badge>
									</div>
								</td>
								<td className="px-3 py-2 text-slate-500">{formatDateTime(currency.updatedAt)}</td>
								<td className="px-3 py-2">
									<div className="flex justify-end gap-2">
										<Button variant="outline" size="sm" onClick={() => onEdit(currency)}>
											Edit
										</Button>
										<Button
											variant="outline"
											size="sm"
											disabled={currency.isBase || busyCode === currency.currencyCode}
											onClick={() => onDelete(currency)}
										>
											Delete
										</Button>
									</div>
								</td>
							</tr>
						))
					)}
				</tbody>
			</table>
		</div>
	)
}

function TrendTable({ trends }: { trends: GlAccountBalanceTrend[] }) {
	const buckets = useMemo(
		() =>
			Array.from(new Set(trends.flatMap(trend => trend.points.map(point => point.bucket)))).sort(),
		[trends]
	)

	return (
		<div className="overflow-x-auto rounded-lg border">
			<table className="min-w-full divide-y divide-slate-200 text-sm">
				<thead className="bg-slate-50">
					<tr>
						<th className="px-3 py-2 text-left font-medium">Account</th>
						<th className="px-3 py-2 text-left font-medium">Classification</th>
						{buckets.map(bucket => (
							<th key={bucket} className="px-3 py-2 text-right font-medium">
								{formatBucketLabel(bucket)}
							</th>
						))}
						<th className="px-3 py-2 text-right font-medium">Current</th>
					</tr>
				</thead>
				<tbody className="divide-y divide-slate-100 bg-white">
					{trends.length === 0 ? (
						<tr>
							<td
								className="px-3 py-6 text-center text-sm text-slate-500"
								colSpan={buckets.length + 3}
							>
								No posted balance activity found for the selected period.
							</td>
						</tr>
					) : (
						trends.map(trend => (
							<tr key={trend.accountId}>
								<td className="px-3 py-2">
									<div>
										<p className="font-semibold text-slate-900">{trend.accountCode}</p>
										<p className="text-xs text-slate-500">{trend.title}</p>
									</div>
								</td>
								<td className="px-3 py-2 text-slate-600">{trend.classification ?? "—"}</td>
								{buckets.map(bucket => {
									const point = trend.points.find(item => item.bucket === bucket)
									return (
										<td
											key={`${trend.accountId}-${bucket}`}
											className="px-3 py-2 text-right text-xs"
										>
											{point ? formatMoney(point.balance) : "—"}
										</td>
									)
								})}
								<td className="px-3 py-2 text-right font-semibold">
									{formatMoney(trend.currentBalance)}
								</td>
							</tr>
						))
					)}
				</tbody>
			</table>
		</div>
	)
}

type GeneralLedgerWorkbenchProps = {
	defaultTab?: "chart-accounts" | "journal-entries" | "periods" | "currencies" | "trend-analysis"
	title?: string
	description?: string
}

export function GeneralLedgerWorkbench({
	defaultTab = "chart-accounts",
	title = "General Ledger",
	description = "Operationalize the TOR General Ledger scope with live chart accounts, posting controls, fiscal periods, currency management, and balance trends.",
}: GeneralLedgerWorkbenchProps = {}) {
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const currentUserId = extractUserId(session?.user)
	const canAccessModule = canAccessAnyCapability(currentRole, [
		"module.accounting.general-ledger" as AppCapability,
	])
	const queryEnabled = !isSessionLoading && canAccessModule

	const [notice, setNotice] = useState<NoticeState>(null)

	const [chartSearch, setChartSearch] = useState("")
	const [chartClassificationFilter, setChartClassificationFilter] = useState("All")
	const [chartActivityFilter, setChartActivityFilter] = useState<"all" | "active" | "inactive">(
		"all"
	)
	const [chartForm, setChartForm] = useState<ChartAccountFormState>(buildEmptyChartAccountForm())
	const [busyChartAccountId, setBusyChartAccountId] = useState<number | null>(null)

	const [currencyForm, setCurrencyForm] = useState<CurrencyFormState>(buildEmptyCurrencyForm())
	const [busyCurrencyCode, setBusyCurrencyCode] = useState<string | null>(null)

	const [periodForm, setPeriodForm] = useState<PeriodFormState>(buildEmptyPeriodForm())
	const [busyPeriodId, setBusyPeriodId] = useState<number | null>(null)

	const [journalSearch, setJournalSearch] = useState("")
	const [journalStatusFilter, setJournalStatusFilter] =
		useState<(typeof JOURNAL_STATUS_OPTIONS)[number]>("All")
	const [journalPeriodFilter, setJournalPeriodFilter] = useState("")
	const [journalForm, setJournalForm] = useState<JournalFormState>(buildEmptyJournalForm())
	const [busyJournalEntryId, setBusyJournalEntryId] = useState<number | null>(null)

	const [trendClassificationFilter, setTrendClassificationFilter] = useState("All")
	const [trendStartDate, setTrendStartDate] = useState("")
	const [trendEndDate, setTrendEndDate] = useState("")

	const allChartAccountsQuery = useGlChartAccountsQuery(undefined, queryEnabled)
	const chartAccountsQuery = useGlChartAccountsQuery(
		useMemo(
			() => ({
				search: chartSearch.trim() || undefined,
				classification: chartClassificationFilter === "All" ? undefined : chartClassificationFilter,
				isActive: chartActivityFilter === "all" ? undefined : chartActivityFilter === "active",
			}),
			[chartActivityFilter, chartClassificationFilter, chartSearch]
		),
		queryEnabled
	)
	const periodsQuery = useGlPeriodsQuery(undefined, queryEnabled)
	const currenciesQuery = useGlCurrenciesQuery(undefined, queryEnabled)
	const journalEntriesQuery = useGlJournalEntriesQuery(
		useMemo(
			() => ({
				status: journalStatusFilter === "All" ? undefined : journalStatusFilter,
				search: journalSearch.trim() || undefined,
				periodId: journalPeriodFilter ? Number(journalPeriodFilter) : undefined,
			}),
			[journalPeriodFilter, journalSearch, journalStatusFilter]
		),
		queryEnabled
	)
	const trendQuery = useGlAccountBalanceTrendQuery(
		useMemo(
			() => ({
				classification: trendClassificationFilter === "All" ? undefined : trendClassificationFilter,
				startDate: trendStartDate || undefined,
				endDate: trendEndDate || undefined,
			}),
			[trendClassificationFilter, trendEndDate, trendStartDate]
		),
		queryEnabled
	)

	const createChartAccountMutation = useCreateGlChartAccountMutation()
	const updateChartAccountMutation = useUpdateGlChartAccountMutation()
	const deactivateChartAccountMutation = useDeactivateGlChartAccountMutation()

	const createCurrencyMutation = useCreateGlCurrencyMutation()
	const updateCurrencyMutation = useUpdateGlCurrencyMutation()
	const deleteCurrencyMutation = useDeleteGlCurrencyMutation()

	const createPeriodMutation = useCreateGlPeriodMutation()
	const openPeriodMutation = useOpenGlPeriodMutation()
	const closePeriodMutation = useCloseGlPeriodMutation()

	const createJournalMutation = useCreateGlJournalEntryMutation()
	const updateJournalMutation = useUpdateGlJournalEntryMutation()
	const postJournalMutation = usePostGlJournalEntryMutation()
	const deleteJournalMutation = useDeleteGlJournalEntryMutation()

	const allChartAccounts = allChartAccountsQuery.data ?? []
	const chartAccounts = chartAccountsQuery.data ?? []
	const periods = periodsQuery.data ?? []
	const currencies = currenciesQuery.data ?? []
	const journalEntries = journalEntriesQuery.data ?? []
	const trends = trendQuery.data ?? []

	const activeLedgerAccounts = useMemo(
		() => allChartAccounts.filter(account => account.isActive),
		[allChartAccounts]
	)
	const defaultAccountId =
		activeLedgerAccounts[0]?.id?.toString() ?? allChartAccounts[0]?.id?.toString() ?? ""
	const defaultPeriodId =
		periods.find(period => period.status === "Open")?.id?.toString() ??
		periods[0]?.id?.toString() ??
		""
	const defaultCurrencyCode =
		currencies.find(currency => currency.isBase)?.currencyCode ?? currencies[0]?.currencyCode ?? ""

	useEffect(() => {
		if (!defaultAccountId && !defaultPeriodId && !defaultCurrencyCode) return
		setJournalForm(current => ({
			...current,
			periodId: current.periodId || defaultPeriodId,
			currencyCode: current.currencyCode || defaultCurrencyCode,
			lines: current.lines.map(line => ({
				...line,
				accountId: line.accountId || defaultAccountId,
			})),
		}))
	}, [defaultAccountId, defaultCurrencyCode, defaultPeriodId])

	const metrics = useMemo(
		() => ({
			accounts: `${activeLedgerAccounts.length}/${allChartAccounts.length}`,
			journals: `${journalEntries.filter(entry => entry.status === "Posted").length} posted`,
			periods: `${periods.filter(period => period.status === "Open").length} open`,
			currencies: `${currencies.filter(currency => currency.isActive).length} active`,
		}),
		[activeLedgerAccounts.length, allChartAccounts.length, currencies, journalEntries, periods]
	)

	const journalDraftTotals = useMemo(
		() =>
			journalForm.lines.reduce(
				(sum, line) => ({
					debit: sum.debit + Number(line.debitAmount || 0),
					credit: sum.credit + Number(line.creditAmount || 0),
				}),
				{ debit: 0, credit: 0 }
			),
		[journalForm.lines]
	)

	const pageError =
		allChartAccountsQuery.error ??
		chartAccountsQuery.error ??
		periodsQuery.error ??
		currenciesQuery.error ??
		journalEntriesQuery.error ??
		trendQuery.error

	const isInitialLoading =
		queryEnabled &&
		(allChartAccountsQuery.isLoading ||
			chartAccountsQuery.isLoading ||
			periodsQuery.isLoading ||
			currenciesQuery.isLoading ||
			journalEntriesQuery.isLoading ||
			trendQuery.isLoading)

	const runAction = async (action: () => Promise<unknown>, successMessage: string) => {
		setNotice(null)
		try {
			await action()
			setNotice({ tone: "success", message: successMessage })
			return true
		} catch (error) {
			setNotice({ tone: "error", message: getErrorMessage(error) })
			return false
		}
	}

	const resetChartForm = () => setChartForm(buildEmptyChartAccountForm())
	const resetCurrencyForm = () => setCurrencyForm(buildEmptyCurrencyForm())
	const resetPeriodForm = () => setPeriodForm(buildEmptyPeriodForm())
	const resetJournalForm = () =>
		setJournalForm(buildEmptyJournalForm(defaultPeriodId, defaultCurrencyCode, defaultAccountId))

	const handleChartAccountSubmit = async () => {
		if (!chartForm.accountCode.trim() || !chartForm.title.trim()) {
			setNotice({ tone: "error", message: "Account code and title are required." })
			return
		}

		const chartAccountId = chartForm.id

		const ok = chartAccountId
			? await runAction(
					() =>
						updateChartAccountMutation.mutateAsync({
							id: chartAccountId,
							accountCode: chartForm.accountCode.trim(),
							title: chartForm.title.trim(),
							classification: chartForm.classification,
							isActive: chartForm.isActive,
						}),
					`Updated chart account ${chartForm.accountCode.trim().toUpperCase()}.`
				)
			: await runAction(
					() =>
						createChartAccountMutation.mutateAsync({
							accountCode: chartForm.accountCode.trim(),
							title: chartForm.title.trim(),
							classification: chartForm.classification,
							isActive: chartForm.isActive,
						}),
					`Created chart account ${chartForm.accountCode.trim().toUpperCase()}.`
				)

		if (ok) resetChartForm()
	}

	const handleDeactivateChartAccount = async (account: GlChartAccount) => {
		if (!window.confirm(`Deactivate chart account ${account.accountCode}?`)) return
		setBusyChartAccountId(account.id)
		await runAction(
			() => deactivateChartAccountMutation.mutateAsync({ id: account.id }),
			`Deactivated chart account ${account.accountCode}.`
		)
		setBusyChartAccountId(null)
	}

	const handleCurrencySubmit = async () => {
		if (!currencyForm.currencyCode.trim() || !currencyForm.name.trim()) {
			setNotice({ tone: "error", message: "Currency code and name are required." })
			return
		}

		const editingCurrencyCode = currencyForm.editingCurrencyCode

		const ok = editingCurrencyCode
			? await runAction(
					() =>
						updateCurrencyMutation.mutateAsync({
							currencyCode: editingCurrencyCode,
							name: currencyForm.name.trim(),
							exchangeRateToPhp: currencyForm.exchangeRateToPhp.trim(),
							isBase: currencyForm.isBase,
							isActive: currencyForm.isActive,
						}),
					`Updated currency ${editingCurrencyCode}.`
				)
			: await runAction(
					() =>
						createCurrencyMutation.mutateAsync({
							currencyCode: currencyForm.currencyCode.trim().toUpperCase(),
							name: currencyForm.name.trim(),
							exchangeRateToPhp: currencyForm.exchangeRateToPhp.trim(),
							isBase: currencyForm.isBase,
							isActive: currencyForm.isActive,
						}),
					`Created currency ${currencyForm.currencyCode.trim().toUpperCase()}.`
				)

		if (ok) resetCurrencyForm()
	}

	const handleDeleteCurrency = async (currency: GlCurrency) => {
		if (!window.confirm(`Delete currency ${currency.currencyCode}?`)) return
		setBusyCurrencyCode(currency.currencyCode)
		await runAction(
			() => deleteCurrencyMutation.mutateAsync({ currencyCode: currency.currencyCode }),
			`Deleted currency ${currency.currencyCode}.`
		)
		setBusyCurrencyCode(null)
	}

	const handlePeriodSubmit = async () => {
		if (!periodForm.fiscalYear.trim() || !periodForm.periodNo.trim() || !periodForm.label.trim()) {
			setNotice({ tone: "error", message: "Fiscal year, period number, and label are required." })
			return
		}

		const ok = await runAction(
			() =>
				createPeriodMutation.mutateAsync({
					fiscalYear: periodForm.fiscalYear.trim(),
					periodNo: Number(periodForm.periodNo),
					label: periodForm.label.trim(),
				}),
			`Created period ${periodForm.label.trim()}.`
		)

		if (ok) resetPeriodForm()
	}

	const handleOpenPeriod = async (period: GlPeriod) => {
		setBusyPeriodId(period.id)
		await runAction(
			() => openPeriodMutation.mutateAsync({ id: period.id, updatedById: currentUserId }),
			`Opened period ${period.label}.`
		)
		setBusyPeriodId(null)
	}

	const handleClosePeriod = async (period: GlPeriod) => {
		if (!window.confirm(`Close ${period.label}? New postings will be blocked.`)) return
		setBusyPeriodId(period.id)
		await runAction(
			() => closePeriodMutation.mutateAsync({ id: period.id, updatedById: currentUserId }),
			`Closed period ${period.label}.`
		)
		setBusyPeriodId(null)
	}

	const addJournalLine = () => {
		setJournalForm(current => ({
			...current,
			lines: [...current.lines, buildEmptyJournalLine(defaultAccountId)],
		}))
	}

	const removeJournalLine = (lineId: string) => {
		setJournalForm(current => ({
			...current,
			lines:
				current.lines.length <= 2
					? current.lines
					: current.lines.filter(line => line.localId !== lineId),
		}))
	}

	const updateJournalLine = (
		lineId: string,
		key: keyof Omit<JournalLineFormState, "localId">,
		value: string
	) => {
		setJournalForm(current => ({
			...current,
			lines: current.lines.map(line =>
				line.localId === lineId ? { ...line, [key]: value } : line
			),
		}))
	}

	const handleJournalSubmit = async () => {
		if (!journalForm.entryDate || !journalForm.description.trim() || !journalForm.periodId) {
			setNotice({ tone: "error", message: "Entry date, description, and period are required." })
			return
		}

		if (journalForm.lines.length < 2) {
			setNotice({ tone: "error", message: "Journal entries need at least two lines." })
			return
		}

		const payload = {
			entryDate: journalForm.entryDate,
			description: journalForm.description.trim(),
			periodId: Number(journalForm.periodId),
			currencyCode: journalForm.currencyCode || undefined,
			lines: journalForm.lines.map(line => ({
				accountId: Number(line.accountId),
				debitAmount: line.debitAmount || "0.00",
				creditAmount: line.creditAmount || "0.00",
				remarks: line.remarks.trim() || undefined,
			})),
		}

		const journalEntryId = journalForm.id

		const ok = journalEntryId
			? await runAction(
					() =>
						updateJournalMutation.mutateAsync({
							id: journalEntryId,
							...payload,
							updatedById: currentUserId,
						}),
					`Updated journal entry ${journalEntryId}.`
				)
			: await runAction(
					() => createJournalMutation.mutateAsync({ ...payload, createdById: currentUserId }),
					"Created journal entry draft."
				)

		if (ok) resetJournalForm()
	}

	const handleEditJournal = (entry: GlJournalEntry) => {
		setJournalForm(mapJournalEntryToForm(entry, defaultCurrencyCode, defaultPeriodId))
		setNotice(null)
	}

	const handlePostJournal = async (entry: GlJournalEntry) => {
		if (!window.confirm(`Post ${entry.referenceNo}? The entry will become immutable.`)) return
		setBusyJournalEntryId(entry.id)
		await runAction(
			() => postJournalMutation.mutateAsync({ id: entry.id, updatedById: currentUserId }),
			`Posted journal entry ${entry.referenceNo}.`
		)
		setBusyJournalEntryId(null)
	}

	const handleDeleteJournal = async (entry: GlJournalEntry) => {
		if (!window.confirm(`Delete draft ${entry.referenceNo}?`)) return
		setBusyJournalEntryId(entry.id)
		await runAction(
			() => deleteJournalMutation.mutateAsync({ id: entry.id }),
			`Deleted journal entry ${entry.referenceNo}.`
		)
		setBusyJournalEntryId(null)
	}

	if (isSessionLoading) {
		return (
			<PsmsModulePage title={title} description={description}>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessModule) {
		return (
			<PsmsModulePage title={title} description={description}>
				<div className="rounded-lg border bg-white p-8 text-sm text-slate-500">
					You do not have access to the {title} module.
				</div>
			</PsmsModulePage>
		)
	}

	if (isInitialLoading) {
		return (
			<PsmsModulePage title={title} description={description}>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title={title}
			description={description}
			headerChildren={
				<div className="flex flex-wrap gap-2">
					<Button
						variant="outline"
						onClick={() =>
							void Promise.all([allChartAccountsQuery.refetch(), chartAccountsQuery.refetch()])
						}
					>
						Refresh accounts
					</Button>
					<Button
						variant="outline"
						onClick={() =>
							void Promise.all([
								periodsQuery.refetch(),
								currenciesQuery.refetch(),
								journalEntriesQuery.refetch(),
								trendQuery.refetch(),
							])
						}
					>
						Refresh ledger data
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				{renderNotice(notice)}
				{pageError ? (
					<div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
						{getErrorMessage(pageError)}
					</div>
				) : null}

				<div className="grid gap-3 md:grid-cols-4">
					<ModuleMetricCard label="Accounts" value={metrics.accounts} />
					<ModuleMetricCard label="Journals" value={metrics.journals} />
					<ModuleMetricCard label="Open Periods" value={metrics.periods} />
					<ModuleMetricCard label="Currencies" value={metrics.currencies} />
				</div>

				<Tabs defaultValue={defaultTab} className="space-y-4">
					<TabsList className="grid w-full grid-cols-5">
						<TabsTrigger value="chart-accounts">Chart of Accounts</TabsTrigger>
						<TabsTrigger value="journal-entries">Journal Entries</TabsTrigger>
						<TabsTrigger value="periods">Periods</TabsTrigger>
						<TabsTrigger value="currencies">Currencies</TabsTrigger>
						<TabsTrigger value="trend-analysis">Trend Analysis</TabsTrigger>
					</TabsList>

					<TabsContent value="chart-accounts" className="space-y-4">
						<div className="grid gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
							<ResourceCard
								title={chartForm.id ? "Edit chart account" : "Create chart account"}
								description="Maintain the ledger posting matrix and keep inactive accounts out of new journal drafts."
							>
								<div className="space-y-3">
									<div>
										<label className="mb-1 block text-xs font-medium text-slate-600">
											Account code
										</label>
										<Input
											value={chartForm.accountCode}
											onChange={event =>
												setChartForm(current => ({ ...current, accountCode: event.target.value }))
											}
											placeholder="e.g. 10101010"
										/>
									</div>
									<div>
										<label className="mb-1 block text-xs font-medium text-slate-600">Title</label>
										<Input
											value={chartForm.title}
											onChange={event =>
												setChartForm(current => ({ ...current, title: event.target.value }))
											}
											placeholder="Account title"
										/>
									</div>
									<div>
										<label className="mb-1 block text-xs font-medium text-slate-600">
											Classification
										</label>
										<select
											value={chartForm.classification}
											onChange={event =>
												setChartForm(current => ({
													...current,
													classification: event.target
														.value as ChartAccountFormState["classification"],
												}))
											}
											className="h-10 w-full rounded-md border px-3 text-sm"
										>
											{CHART_ACCOUNT_CLASSIFICATIONS.map(option => (
												<option key={option} value={option}>
													{option}
												</option>
											))}
										</select>
									</div>
									<label className="flex items-center gap-2 text-sm text-slate-600">
										<input
											type="checkbox"
											checked={chartForm.isActive}
											onChange={event =>
												setChartForm(current => ({ ...current, isActive: event.target.checked }))
											}
										/>
										Active for new postings
									</label>
									<div className="flex flex-wrap gap-2">
										<Button
											onClick={handleChartAccountSubmit}
											disabled={
												createChartAccountMutation.isPending || updateChartAccountMutation.isPending
											}
										>
											{chartForm.id ? "Save account" : "Create account"}
										</Button>
										<Button variant="outline" onClick={resetChartForm}>
											Reset
										</Button>
									</div>
								</div>
							</ResourceCard>

							<ResourceCard
								title="Live chart of accounts"
								description="Filter and review active posting accounts from the shared finance chart."
							>
								<div className="mb-4 grid gap-3 md:grid-cols-3">
									<Input
										value={chartSearch}
										onChange={event => setChartSearch(event.target.value)}
										placeholder="Search accounts"
									/>
									<select
										value={chartClassificationFilter}
										onChange={event => setChartClassificationFilter(event.target.value)}
										className="h-10 rounded-md border px-3 text-sm"
									>
										<option value="All">All classifications</option>
										{CHART_ACCOUNT_CLASSIFICATIONS.map(option => (
											<option key={option} value={option}>
												{option}
											</option>
										))}
									</select>
									<select
										value={chartActivityFilter}
										onChange={event =>
											setChartActivityFilter(event.target.value as "all" | "active" | "inactive")
										}
										className="h-10 rounded-md border px-3 text-sm"
									>
										<option value="all">All statuses</option>
										<option value="active">Active only</option>
										<option value="inactive">Inactive only</option>
									</select>
								</div>
								<ChartAccountsTable
									accounts={chartAccounts}
									onEdit={account =>
										setChartForm({
											id: account.id,
											accountCode: account.accountCode,
											title: account.title,
											classification: (CHART_ACCOUNT_CLASSIFICATIONS.find(
												option => option === account.classification
											) ?? "Other") as ChartAccountFormState["classification"],
											isActive: account.isActive,
										})
									}
									onDeactivate={handleDeactivateChartAccount}
									busyId={busyChartAccountId}
								/>
							</ResourceCard>
						</div>
					</TabsContent>

					<TabsContent value="journal-entries" className="space-y-4">
						<div className="grid gap-4 xl:grid-cols-[420px_minmax(0,1fr)]">
							<ResourceCard
								title={journalForm.id ? "Edit journal entry" : "Create journal entry"}
								description="Draft balanced journals, then post them only when the target period is open."
							>
								<div className="space-y-3">
									<div className="grid gap-3 md:grid-cols-2">
										<div>
											<label className="mb-1 block text-xs font-medium text-slate-600">
												Entry date
											</label>
											<input
												type="date"
												value={journalForm.entryDate}
												onChange={event =>
													setJournalForm(current => ({ ...current, entryDate: event.target.value }))
												}
												className="h-10 w-full rounded-md border px-3 text-sm"
											/>
										</div>
										<div>
											<label className="mb-1 block text-xs font-medium text-slate-600">
												Period
											</label>
											<select
												value={journalForm.periodId}
												onChange={event =>
													setJournalForm(current => ({ ...current, periodId: event.target.value }))
												}
												className="h-10 w-full rounded-md border px-3 text-sm"
											>
												<option value="">Select period</option>
												{periods.map(period => (
													<option key={period.id} value={period.id}>
														{period.label} ({period.status})
													</option>
												))}
											</select>
										</div>
									</div>

									<div>
										<label className="mb-1 block text-xs font-medium text-slate-600">
											Description
										</label>
										<Input
											value={journalForm.description}
											onChange={event =>
												setJournalForm(current => ({ ...current, description: event.target.value }))
											}
											placeholder="Describe the journal entry"
										/>
									</div>

									<div>
										<label className="mb-1 block text-xs font-medium text-slate-600">
											Currency
										</label>
										<select
											value={journalForm.currencyCode}
											onChange={event =>
												setJournalForm(current => ({
													...current,
													currencyCode: event.target.value,
												}))
											}
											className="h-10 w-full rounded-md border px-3 text-sm"
										>
											<option value="">Use base currency</option>
											{currencies
												.filter(currency => currency.isActive)
												.map(currency => (
													<option key={currency.currencyCode} value={currency.currencyCode}>
														{currency.currencyCode} — {currency.name}
													</option>
												))}
										</select>
									</div>

									<div className="space-y-3 rounded-lg border bg-slate-50 p-3">
										<div className="flex items-center justify-between">
											<div>
												<p className="text-sm font-semibold text-slate-900">Journal lines</p>
												<p className="text-xs text-slate-500">
													Each line must be debit-only or credit-only.
												</p>
											</div>
											<Button variant="outline" size="sm" onClick={addJournalLine}>
												Add line
											</Button>
										</div>

										<div className="space-y-3">
											{journalForm.lines.map((line, index) => (
												<div key={line.localId} className="rounded-md border bg-white p-3">
													<div className="mb-2 flex items-center justify-between">
														<p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
															Line {index + 1}
														</p>
														<Button
															variant="outline"
															size="sm"
															disabled={journalForm.lines.length <= 2}
															onClick={() => removeJournalLine(line.localId)}
														>
															Remove
														</Button>
													</div>
													<div className="grid gap-2 md:grid-cols-2">
														<select
															value={line.accountId}
															onChange={event =>
																updateJournalLine(line.localId, "accountId", event.target.value)
															}
															className="h-10 rounded-md border px-3 text-sm md:col-span-2"
														>
															<option value="">Select account</option>
															{activeLedgerAccounts.map(account => (
																<option key={account.id} value={account.id}>
																	{account.accountCode} — {account.title}
																</option>
															))}
														</select>
														<Input
															value={line.debitAmount}
															onChange={event =>
																updateJournalLine(line.localId, "debitAmount", event.target.value)
															}
															placeholder="Debit amount"
														/>
														<Input
															value={line.creditAmount}
															onChange={event =>
																updateJournalLine(line.localId, "creditAmount", event.target.value)
															}
															placeholder="Credit amount"
														/>
													</div>
													<Textarea
														value={line.remarks}
														onChange={event =>
															updateJournalLine(line.localId, "remarks", event.target.value)
														}
														placeholder="Optional line remarks"
														rows={2}
													/>
												</div>
											))}
										</div>

										<div className="grid gap-2 md:grid-cols-2">
											<div className="rounded-md border bg-white px-3 py-2 text-sm">
												<span className="text-slate-500">Draft debit total:</span>{" "}
												<span className="font-semibold text-emerald-700">
													{formatMoney(journalDraftTotals.debit)}
												</span>
											</div>
											<div className="rounded-md border bg-white px-3 py-2 text-sm">
												<span className="text-slate-500">Draft credit total:</span>{" "}
												<span className="font-semibold text-rose-700">
													{formatMoney(journalDraftTotals.credit)}
												</span>
											</div>
										</div>
									</div>

									<div className="flex flex-wrap gap-2">
										<Button
											onClick={handleJournalSubmit}
											disabled={createJournalMutation.isPending || updateJournalMutation.isPending}
										>
											{journalForm.id ? "Save journal" : "Create draft"}
										</Button>
										<Button variant="outline" onClick={resetJournalForm}>
											Reset
										</Button>
									</div>
								</div>
							</ResourceCard>

							<ResourceCard
								title="Journal queue"
								description="Review draft and posted entries. Posting is blocked by the backend when the target period is closed or the entry is out of balance."
							>
								<div className="mb-4 grid gap-3 md:grid-cols-3">
									<Input
										value={journalSearch}
										onChange={event => setJournalSearch(event.target.value)}
										placeholder="Search journal entries"
									/>
									<select
										value={journalStatusFilter}
										onChange={event =>
											setJournalStatusFilter(
												event.target.value as (typeof JOURNAL_STATUS_OPTIONS)[number]
											)
										}
										className="h-10 rounded-md border px-3 text-sm"
									>
										{JOURNAL_STATUS_OPTIONS.map(option => (
											<option key={option} value={option}>
												{option === "All" ? "All statuses" : option}
											</option>
										))}
									</select>
									<select
										value={journalPeriodFilter}
										onChange={event => setJournalPeriodFilter(event.target.value)}
										className="h-10 rounded-md border px-3 text-sm"
									>
										<option value="">All periods</option>
										{periods.map(period => (
											<option key={period.id} value={period.id}>
												{period.label}
											</option>
										))}
									</select>
								</div>
								<JournalEntriesTable
									entries={journalEntries}
									onEdit={handleEditJournal}
									onPost={handlePostJournal}
									onDelete={handleDeleteJournal}
									busyEntryId={busyJournalEntryId}
								/>
							</ResourceCard>
						</div>
					</TabsContent>

					<TabsContent value="periods" className="space-y-4">
						<div className="grid gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
							<ResourceCard
								title="Create fiscal period"
								description="Open and close periods to control which ledgers accept new postings."
							>
								<div className="space-y-3">
									<div>
										<label className="mb-1 block text-xs font-medium text-slate-600">
											Fiscal year
										</label>
										<Input
											value={periodForm.fiscalYear}
											onChange={event =>
												setPeriodForm(current => ({ ...current, fiscalYear: event.target.value }))
											}
											placeholder="2026"
										/>
									</div>
									<div>
										<label className="mb-1 block text-xs font-medium text-slate-600">
											Period no.
										</label>
										<Input
											value={periodForm.periodNo}
											onChange={event =>
												setPeriodForm(current => ({ ...current, periodNo: event.target.value }))
											}
											placeholder="1"
										/>
									</div>
									<div>
										<label className="mb-1 block text-xs font-medium text-slate-600">Label</label>
										<Input
											value={periodForm.label}
											onChange={event =>
												setPeriodForm(current => ({ ...current, label: event.target.value }))
											}
											placeholder="February 2026"
										/>
									</div>
									<div className="flex flex-wrap gap-2">
										<Button onClick={handlePeriodSubmit} disabled={createPeriodMutation.isPending}>
											Create period
										</Button>
										<Button variant="outline" onClick={resetPeriodForm}>
											Reset
										</Button>
									</div>
								</div>
							</ResourceCard>

							<ResourceCard
								title="Period control board"
								description="Toggle periods between open and closed states to enforce posting discipline."
							>
								<PeriodsTable
									periods={periods}
									onOpen={handleOpenPeriod}
									onClose={handleClosePeriod}
									busyId={busyPeriodId}
								/>
							</ResourceCard>
						</div>
					</TabsContent>

					<TabsContent value="currencies" className="space-y-4">
						<div className="grid gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
							<ResourceCard
								title={currencyForm.editingCurrencyCode ? "Edit currency" : "Create currency"}
								description="Maintain base and foreign currencies used by the ledger and keep exchange rates current."
							>
								<div className="space-y-3">
									<div>
										<label className="mb-1 block text-xs font-medium text-slate-600">
											Currency code
										</label>
										<Input
											value={currencyForm.currencyCode}
											disabled={Boolean(currencyForm.editingCurrencyCode)}
											onChange={event =>
												setCurrencyForm(current => ({
													...current,
													currencyCode: event.target.value.toUpperCase(),
												}))
											}
											placeholder="USD"
										/>
									</div>
									<div>
										<label className="mb-1 block text-xs font-medium text-slate-600">Name</label>
										<Input
											value={currencyForm.name}
											onChange={event =>
												setCurrencyForm(current => ({ ...current, name: event.target.value }))
											}
											placeholder="US Dollar"
										/>
									</div>
									<div>
										<label className="mb-1 block text-xs font-medium text-slate-600">
											Exchange rate to PHP
										</label>
										<Input
											value={currencyForm.exchangeRateToPhp}
											onChange={event =>
												setCurrencyForm(current => ({
													...current,
													exchangeRateToPhp: event.target.value,
												}))
											}
											placeholder="56.250000"
										/>
									</div>
									<label className="flex items-center gap-2 text-sm text-slate-600">
										<input
											type="checkbox"
											checked={currencyForm.isBase}
											onChange={event =>
												setCurrencyForm(current => ({ ...current, isBase: event.target.checked }))
											}
										/>
										Base currency
									</label>
									<label className="flex items-center gap-2 text-sm text-slate-600">
										<input
											type="checkbox"
											checked={currencyForm.isActive}
											onChange={event =>
												setCurrencyForm(current => ({ ...current, isActive: event.target.checked }))
											}
										/>
										Active for use
									</label>
									<div className="flex flex-wrap gap-2">
										<Button
											onClick={handleCurrencySubmit}
											disabled={
												createCurrencyMutation.isPending || updateCurrencyMutation.isPending
											}
										>
											{currencyForm.editingCurrencyCode ? "Save currency" : "Create currency"}
										</Button>
										<Button variant="outline" onClick={resetCurrencyForm}>
											Reset
										</Button>
									</div>
								</div>
							</ResourceCard>

							<ResourceCard
								title="Ledger currencies"
								description="Track active and base currencies that journal entries can use."
							>
								<CurrenciesTable
									currencies={currencies}
									onEdit={currency =>
										setCurrencyForm({
											editingCurrencyCode: currency.currencyCode,
											currencyCode: currency.currencyCode,
											name: currency.name,
											exchangeRateToPhp: currency.exchangeRateToPhp,
											isBase: currency.isBase,
											isActive: currency.isActive,
										})
									}
									onDelete={handleDeleteCurrency}
									busyCode={busyCurrencyCode}
								/>
							</ResourceCard>
						</div>
					</TabsContent>

					<TabsContent value="trend-analysis" className="space-y-4">
						<ResourceCard
							title="Account balance trend analysis"
							description="Review posted balances over time to support reconciliation and month-end analysis."
						>
							<div className="mb-4 grid gap-3 md:grid-cols-3">
								<select
									value={trendClassificationFilter}
									onChange={event => setTrendClassificationFilter(event.target.value)}
									className="h-10 rounded-md border px-3 text-sm"
								>
									<option value="All">All classifications</option>
									{CHART_ACCOUNT_CLASSIFICATIONS.map(option => (
										<option key={option} value={option}>
											{option}
										</option>
									))}
								</select>
								<input
									type="date"
									value={trendStartDate}
									onChange={event => setTrendStartDate(event.target.value)}
									className="h-10 rounded-md border px-3 text-sm"
								/>
								<input
									type="date"
									value={trendEndDate}
									onChange={event => setTrendEndDate(event.target.value)}
									className="h-10 rounded-md border px-3 text-sm"
								/>
							</div>
							<TrendTable trends={trends} />
						</ResourceCard>
					</TabsContent>
				</Tabs>
			</div>
		</PsmsModulePage>
	)
}
