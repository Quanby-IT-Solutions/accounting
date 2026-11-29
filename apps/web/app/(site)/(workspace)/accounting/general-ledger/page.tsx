"use client"

import { Suspense, useEffect, useMemo, useState, type FormEvent } from "react"
import type { Route } from "next"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import {
	Add01Icon,
	Alert02Icon,
	CheckmarkCircle02Icon,
	Download01Icon,
	File01Icon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { OverrideDeleteButton } from "@/core/components/accounting/override-delete-button"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Alert, AlertDescription, AlertTitle } from "@/core/components/ui/alert"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import {
	ACCOUNTING_MODULES,
	getAccountingCategorySlug,
} from "@/features/accounting-fmis/accounting-modules"
import { FinanceSummaryStrip } from "@/features/accounting-fmis/components/finance-summary-strip"
import { EJournalExportButton } from "@/features/e-journal/components/e-journal-export-button"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModulePagination } from "@/features/gam/components/module-primitives"
import {
	useCreateGlJournalEntryMutation,
	useExportGlLedgerMutation,
	useGlAccountLedgerQuery,
	useGlChartAccountsQuery,
	useGlLedgerBookQuery,
	useGlPeriodsQuery,
	type GlAccountLedgerInput,
} from "@/features/general-ledger/api/use-general-ledger"
import { LedgerBook, ledgerBookCsv } from "@/features/general-ledger/components/ledger-book"

const moduleSlug = "general-ledger"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)
const ALL_ACCOUNTS_VALUE = "all"

const SOURCE_MODULES = [
	"sales-invoice",
	"payments",
	"accounts-payable",
	"accounts-payable-reversal",
	"discounts",
	"void-transactions",
	"refund-transactions",
	"sales-returns",
	"accounting-engine",
	"general-ledger",
	"general-journal",
	"x-reading",
	"z-reading",
	"sales-book-journal",
	"cash-receipts-journal",
	"purchases-book-journal",
	"cash-disbursements-journal",
]

type LedgerFilters = {
	accountId?: number
	accountCode: string
	periodId: number | null
	dateFrom: string
	dateTo: string
	sourceModule: string
}

function formatCurrency(value: string | number | null | undefined) {
	const amount = typeof value === "number" ? value : Number(value ?? 0)
	const safe = Number.isFinite(amount) ? amount : 0
	return `PHP ${safe.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function journalToday() {
	const parts = new Intl.DateTimeFormat("en", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(new Date())
	const part = (type: string) => parts.find(item => item.type === type)?.value ?? ""
	return `${part("year")}-${part("month")}-${part("day")}`
}

function triggerCsvDownload(fileName: string, content: string, mimeType: string) {
	const blob = new Blob([content], { type: `${mimeType};charset=utf-8;` })
	const url = URL.createObjectURL(blob)
	const link = document.createElement("a")
	link.href = url
	link.download = fileName
	document.body.appendChild(link)
	link.click()
	document.body.removeChild(link)
	URL.revokeObjectURL(url)
}

function GeneralLedgerContent() {
	const searchParams = useSearchParams()
	const querySearch = searchParams.get("search") ?? ""
	const [search, setSearch] = useState(querySearch)
	useEffect(() => {
		setSearch(querySearch)
	}, [querySearch])
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const canWriteAccounting = currentRole === "super_administrator" || currentRole === "accountant"

	const [accountCode, setAccountCode] = useState<string>(ALL_ACCOUNTS_VALUE)
	const [periodId, setPeriodId] = useState<number | null>(null)
	const [dateFrom, setDateFrom] = useState("")
	const [dateTo, setDateTo] = useState("")
	const [sourceModule, setSourceModule] = useState<string>("all")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const [ledgerView, setLedgerView] = useState<"book" | "detail">("book")
	const [bookYear, setBookYear] = useState(() => Number(journalToday().slice(0, 4)))
	const [accountFrom, setAccountFrom] = useState("")
	const [accountTo, setAccountTo] = useState("")
	const [hideInactive, setHideInactive] = useState(true)
	const [submittedFilters, setSubmittedFilters] = useState<LedgerFilters>({
		accountCode: ALL_ACCOUNTS_VALUE,
		periodId: null,
		dateFrom: "",
		dateTo: "",
		sourceModule: "all",
	})
	const [isCreateEntryOpen, setIsCreateEntryOpen] = useState(false)
	const [entryDate, setEntryDate] = useState(journalToday)
	const [entryPeriodId, setEntryPeriodId] = useState<number | null>(null)
	const [entryDescription, setEntryDescription] = useState("")
	const [debitAccountId, setDebitAccountId] = useState<number | null>(null)
	const [creditAccountId, setCreditAccountId] = useState<number | null>(null)
	const [entryAmount, setEntryAmount] = useState("")
	const [entryNotes, setEntryNotes] = useState("")
	const [entryFormError, setEntryFormError] = useState<string | null>(null)
	const [savedDraftReference, setSavedDraftReference] = useState<string | null>(null)

	const hasAccess = canAccessAnyCapability(
		currentRole,
		accountingModule ? [accountingModule.accessCapability] : []
	)

	const accountsQuery = useGlChartAccountsQuery({ isActive: true }, hasAccess)
	const periodsQuery = useGlPeriodsQuery(undefined, hasAccess)

	const ledgerAccounts = useMemo(() => {
		return [...(accountsQuery.data ?? [])].sort((left, right) =>
			left.accountCode.localeCompare(right.accountCode, undefined, { numeric: true })
		)
	}, [accountsQuery.data])
	const accounts = ledgerAccounts

	const selectedDraftAccount = useMemo(
		() =>
			accountCode === ALL_ACCOUNTS_VALUE
				? null
				: (accounts.find(account => account.accountCode === accountCode) ?? null),
		[accountCode, accounts]
	)
	const selectedLedgerAccount = useMemo(
		() =>
			submittedFilters.accountCode === ALL_ACCOUNTS_VALUE
				? {
						accountCode: "ALL",
						accountName: "All Accounts",
						accountType: "All",
						normalBalance: "debit",
					}
				: submittedFilters
					? (ledgerAccounts.find(account => account.accountCode === submittedFilters.accountCode) ??
						accounts.find(account => account.accountCode === submittedFilters.accountCode) ??
						null)
					: null,
		[accounts, ledgerAccounts, submittedFilters]
	)
	const periods = periodsQuery.data ?? []

	const ledgerInput = useMemo<GlAccountLedgerInput | null>(() => {
		if (!submittedFilters) return null
		return {
			accountId:
				submittedFilters.accountCode === ALL_ACCOUNTS_VALUE
					? undefined
					: submittedFilters.accountId,
			accountCode:
				submittedFilters.accountCode === ALL_ACCOUNTS_VALUE
					? undefined
					: submittedFilters.accountCode,
			periodId: submittedFilters.periodId ?? undefined,
			dateFrom: submittedFilters.dateFrom || undefined,
			dateTo: submittedFilters.dateTo || undefined,
			sourceModule:
				submittedFilters.sourceModule === "all" ? undefined : submittedFilters.sourceModule,
		}
	}, [submittedFilters])

	const ledgerQuery = useGlAccountLedgerQuery(ledgerInput, hasAccess)
	const bookQuery = useGlLedgerBookQuery(
		{
			year: bookYear,
			accountFrom: accountFrom.trim() || undefined,
			accountTo: accountTo.trim() || undefined,
			hideInactive,
		},
		hasAccess && ledgerView === "book" && bookYear >= 1900 && bookYear <= 9999
	)
	const createEntryMutation = useCreateGlJournalEntryMutation()
	const exportMutation = useExportGlLedgerMutation()

	const ledger = ledgerQuery.data
	const filteredLines = useMemo(() => {
		const term = search.trim().toLowerCase()
		const lines = ledger?.lines ?? []
		if (!term) return lines
		return lines.filter(line =>
			[
				line.referenceNo,
				line.description,
				line.remarks,
				line.accountCode,
				line.accountTitle,
				...Object.values(line.source),
			].some(value =>
				String(value ?? "")
					.toLowerCase()
					.includes(term)
			)
		)
	}, [ledger?.lines, search])
	const totalPages = Math.max(1, Math.ceil(filteredLines.length / pageSize))
	const pageLines = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredLines.slice(start, start + pageSize)
	}, [filteredLines, page, pageSize])

	useEffect(() => {
		setPage(1)
	}, [submittedFilters, search])

	useEffect(() => {
		setPage(current => Math.min(current, totalPages))
	}, [totalPages])

	const metrics = useMemo(
		() => [
			{
				label: "Beginning Balance",
				value: formatCurrency(ledger?.beginningBalance),
				icon: File01Icon,
			},
			{
				label: "Total Debits",
				value: formatCurrency(ledger?.totalDebit),
				icon: TimeQuarterPassIcon,
			},
			{
				label: "Total Credits",
				value: formatCurrency(ledger?.totalCredit),
				icon: TimeQuarterPassIcon,
			},
			{
				label: "Ending Balance",
				value: formatCurrency(ledger?.endingBalance),
				icon: CheckmarkCircle02Icon,
			},
		],
		[ledger]
	)

	async function handleExport() {
		if (!submittedFilters) {
			toast.error("Fetch a ledger before exporting.")
			return
		}
		try {
			const result = await exportMutation.mutateAsync({
				accountId:
					submittedFilters.accountCode === ALL_ACCOUNTS_VALUE
						? undefined
						: submittedFilters.accountId,
				accountCode:
					submittedFilters.accountCode === ALL_ACCOUNTS_VALUE
						? undefined
						: submittedFilters.accountCode,
				periodId: submittedFilters.periodId ?? undefined,
				dateFrom: submittedFilters.dateFrom || undefined,
				dateTo: submittedFilters.dateTo || undefined,
				sourceModule:
					submittedFilters.sourceModule === "all" ? undefined : submittedFilters.sourceModule,
				exportedById: session?.user?.id,
			})
			if (result.rowCount === 0) {
				toast.message("No posted ledger activity matched the current filters.")
				return
			}
			triggerCsvDownload(result.fileName, result.content, result.mimeType)
			toast.success(`Exported ${result.rowCount} ledger line(s).`)
		} catch (error) {
			toast.error(getApiErrorMessage(error, "Failed to export the ledger. Please try again."))
		}
	}

	async function handleFetchLedger(event?: FormEvent<HTMLFormElement>) {
		event?.preventDefault()
		const savedSelection =
			submittedFilters.accountCode === accountCode && ledger?.accountCode === accountCode
		if (accountCode !== ALL_ACCOUNTS_VALUE && !selectedDraftAccount && !savedSelection) {
			toast.error("Select an account from Chart of Accounts before fetching the ledger.")
			return
		}
		if (dateFrom && dateTo && dateFrom > dateTo) {
			toast.error("The start date must be before the end date.")
			return
		}
		let ledgerAccount: (typeof ledgerAccounts)[number] | null = null
		if (accountCode !== ALL_ACCOUNTS_VALUE) {
			ledgerAccount =
				ledgerAccounts.find(account => account.accountCode === accountCode) ??
				accountsQuery.data?.find(account => account.accountCode === accountCode) ??
				null
			if ((!ledgerAccount || accountsQuery.isError) && !savedSelection) {
				const refreshedAccounts = await accountsQuery.refetch()
				ledgerAccount =
					refreshedAccounts.data?.find(account => account.accountCode === accountCode) ?? null
			}
		}
		const nextFilters: LedgerFilters = {
			accountId: ledgerAccount?.id ?? (savedSelection ? ledger?.accountId : undefined),
			accountCode,
			periodId,
			dateFrom,
			dateTo,
			sourceModule,
		}
		if (
			Object.entries(nextFilters).every(
				([key, value]) => submittedFilters[key as keyof LedgerFilters] === value
			)
		) {
			await ledgerQuery.refetch()
		} else setSubmittedFilters(nextFilters)
	}

	function resetEntryDraft() {
		setEntryDate(journalToday())
		setEntryPeriodId(periodId)
		setEntryDescription("")
		setDebitAccountId(null)
		setCreditAccountId(null)
		setEntryAmount("")
		setEntryNotes("")
		setEntryFormError(null)
	}

	async function handleCreateJournalEntry() {
		if (!canWriteAccounting) {
			setEntryFormError("Admin or Accountant access is required to prepare a journal.")
			return
		}
		const amount = Number(entryAmount)
		if (!entryPeriodId) {
			setEntryFormError("Select a posting period.")
			return
		}
		if (!entryDescription.trim()) {
			setEntryFormError("Description is required.")
			return
		}
		if (!debitAccountId || !creditAccountId) {
			setEntryFormError("Select debit and credit accounts.")
			return
		}
		if (debitAccountId === creditAccountId) {
			setEntryFormError("Debit and credit accounts must be different.")
			return
		}
		if (!Number.isFinite(amount) || amount <= 0) {
			setEntryFormError("Enter an amount greater than zero.")
			return
		}
		try {
			const result = await createEntryMutation.mutateAsync({
				entryDate,
				description: entryDescription.trim(),
				periodId: entryPeriodId,
				currencyCode: "PHP",
				lines: [
					{
						accountId: debitAccountId,
						debitAmount: amount.toFixed(2),
						creditAmount: "0.00",
						remarks: entryNotes.trim() || undefined,
					},
					{
						accountId: creditAccountId,
						debitAmount: "0.00",
						creditAmount: amount.toFixed(2),
						remarks: entryNotes.trim() || undefined,
					},
				],
				notes: entryNotes.trim() || undefined,
				createdById: session?.user?.id,
			})
			const createdAccountCode =
				ledgerAccounts.find(account => account.id === debitAccountId)?.accountCode ?? ""
			setAccountCode(createdAccountCode || ALL_ACCOUNTS_VALUE)
			setPeriodId(entryPeriodId)
			setSubmittedFilters(
				createdAccountCode
					? {
							accountId: debitAccountId,
							accountCode: createdAccountCode,
							periodId: entryPeriodId,
							dateFrom: "",
							dateTo: "",
							sourceModule: "all",
						}
					: {
							accountCode: ALL_ACCOUNTS_VALUE,
							periodId: entryPeriodId,
							dateFrom: "",
							dateTo: "",
							sourceModule: "all",
						}
			)
			setIsCreateEntryOpen(false)
			resetEntryDraft()
			setSavedDraftReference(result.referenceNo)
			toast.success(`Draft ${result.referenceNo} saved. Review and post it in General Journal.`)
		} catch (error) {
			setEntryFormError(
				error instanceof Error ? error.message : "Failed to create the journal entry."
			)
		}
	}

	if (!accountingModule) {
		return null
	}

	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby Computerized Accounting System", href: "/accounting" },
		{
			label: accountingModule.category,
			href: `/accounting?category=${getAccountingCategorySlug(accountingModule.category)}`,
		},
		{ label: accountingModule.shortTitle },
	]

	if (isPending) {
		return (
			<PsmsModulePage
				title={accountingModule.title}
				description="Review account balances and posted transactions."
				breadcrumbs={breadcrumbs}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!hasAccess) {
		return (
			<PsmsModulePage
				title={accountingModule.title}
				description="Review account balances and posted transactions."
				breadcrumbs={breadcrumbs}
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title={accountingModule.title}
			description="Review account balances and posted transactions."
			breadcrumbs={breadcrumbs}
			headerChildren={
				<div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-end">
					<EJournalExportButton />
					{canWriteAccounting ? (
						<Button
							type="button"
							size="sm"
							className="gap-1.5"
							onClick={() => {
								resetEntryDraft()
								setIsCreateEntryOpen(true)
							}}
						>
							<HugeiconsIcon icon={Add01Icon} className="size-4" />
							New Journal Entry
						</Button>
					) : (
						<span className="text-muted-foreground text-xs">
							Manual journals require Admin or Accountant access.
						</span>
					)}
					<Button
						type="button"
						size="sm"
						variant="outline"
						onClick={handleExport}
						disabled={!submittedFilters || exportMutation.isPending}
					>
						<HugeiconsIcon icon={Download01Icon} className="mr-1 size-4" />
						{exportMutation.isPending ? "Exporting…" : "Export CSV"}
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				{savedDraftReference ? (
					<div role="status" className="bg-background space-y-2 rounded-lg border p-4 text-sm">
						<p>
							Draft {savedDraftReference} is saved. It will appear in the ledger after review and
							posting.
						</p>
						<Link
							href={
								`/accounting/general-journal?search=${encodeURIComponent(savedDraftReference)}` as Route
							}
							className="text-primary underline"
						>
							Review in General Journal
						</Link>
					</div>
				) : null}
				{ledgerQuery.isError ? (
					<div
						role="alert"
						className="border-destructive/30 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 text-sm"
					>
						<p>
							{ledger
								? "The ledger could not be refreshed. Showing the last loaded records."
								: "The ledger could not be loaded."}
						</p>
						<Button
							variant="outline"
							size="sm"
							onClick={() => void ledgerQuery.refetch()}
							disabled={ledgerQuery.isFetching}
						>
							Retry ledger
						</Button>
					</div>
				) : null}
				{periodsQuery.isError ? (
					<div
						role="alert"
						className="border-destructive/30 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 text-sm"
					>
						<p>Posting periods could not be loaded.</p>
						<Button
							variant="outline"
							size="sm"
							onClick={() => void periodsQuery.refetch()}
							disabled={periodsQuery.isFetching}
						>
							Retry posting periods
						</Button>
					</div>
				) : null}
				<FinanceSummaryStrip
					variant="cards"
					items={metrics.map(metric => ({ ...metric, value: ledger ? metric.value : "—" }))}
				/>

				<form
					className="bg-background shadow-xs space-y-3 rounded-lg border p-4"
					onSubmit={handleFetchLedger}
				>
					<div>
						<div className="flex flex-wrap items-center justify-between gap-3">
							<h2 className="text-sm font-medium">Filter ledger</h2>
							<Button
								type="submit"
								className="h-9 rounded-md px-4"
								disabled={
									ledgerQuery.isFetching || accountsQuery.isLoading || accountsQuery.isRefetching
								}
							>
								{ledgerQuery.isFetching ? "Fetching..." : "Fetch Ledger"}
							</Button>
						</div>
					</div>

					<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[minmax(240px,2fr)_minmax(150px,1fr)_minmax(170px,1fr)_minmax(250px,1.2fr)]">
						<div className="space-y-2">
							<Label className="text-xs font-medium">Account</Label>
							<select
								value={accountCode}
								onChange={event => setAccountCode(event.target.value)}
								className="border-input bg-background text-foreground focus-visible:border-ring focus-visible:ring-ring/50 shadow-xs h-10 w-full rounded-md border px-3 text-sm outline-none transition-[color,box-shadow] focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50"
							>
								<option value={ALL_ACCOUNTS_VALUE}>All Accounts</option>
								{accountCode !== ALL_ACCOUNTS_VALUE && !selectedDraftAccount ? (
									<option value={accountCode}>{accountCode} — Previously selected account</option>
								) : null}
								{accounts.map(account => (
									<option key={account.accountCode} value={account.accountCode}>
										{account.accountCode} — {account.accountName}
									</option>
								))}
							</select>
							{accountsQuery.isError ? (
								<div className="flex items-center justify-between gap-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-800 dark:bg-amber-950/40">
									<div className="flex items-center gap-2 text-xs text-amber-900 dark:text-amber-300">
										<HugeiconsIcon icon={Alert02Icon} className="size-4 shrink-0" />
										<span>Company accounts could not load. Reload to try again.</span>
									</div>
									<Button
										type="button"
										variant="outline"
										size="sm"
										className="bg-background h-7 shrink-0 px-2 text-xs"
										onClick={() => void accountsQuery.refetch()}
										disabled={accountsQuery.isRefetching}
									>
										{accountsQuery.isRefetching ? "Reloading..." : "Reload GL accounts"}
									</Button>
								</div>
							) : null}
						</div>
						<div className="space-y-2">
							<Label className="text-xs font-medium">Period</Label>
							<Select
								value={periodId ? String(periodId) : "all"}
								onValueChange={value => setPeriodId(value === "all" ? null : Number(value))}
							>
								<SelectTrigger className="shadow-xs h-10 w-full">
									<SelectValue>
										{(() => {
											const period = periods.find(p => p.id === periodId)
											return period ? `${period.label} (${period.fiscalYear})` : "All periods"
										})()}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">All periods</SelectItem>
									{periods.map(period => (
										<SelectItem key={period.id} value={String(period.id)}>
											{period.label} ({period.fiscalYear})
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						<div className="space-y-2">
							<Label className="text-xs font-medium">Source module</Label>
							<Select value={sourceModule} onValueChange={value => setSourceModule(value ?? "")}>
								<SelectTrigger className="shadow-xs h-10 w-full">
									<SelectValue>
										{sourceModule === "all"
											? "All sources"
											: sourceModule === "general-journal"
												? "General Journal"
												: sourceModule}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">All sources</SelectItem>
									{SOURCE_MODULES.map(source => (
										<SelectItem key={source} value={source}>
											{source === "general-journal" ? "General Journal" : source}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						<div className="grid grid-cols-2 gap-3">
							<div className="space-y-2">
								<Label className="text-xs font-medium">From</Label>
								<Input
									type="date"
									value={dateFrom}
									onChange={event => setDateFrom(event.target.value)}
									className="shadow-xs h-10"
								/>
							</div>
							<div className="space-y-2">
								<Label className="text-xs font-medium">To</Label>
								<Input
									type="date"
									value={dateTo}
									onChange={event => setDateTo(event.target.value)}
									className="shadow-xs h-10"
								/>
							</div>
						</div>
					</div>
				</form>

				<div className="space-y-2">
					<Label htmlFor="general-ledger-entry-search">Search ledger entries</Label>
					<div className="flex gap-2">
						<Input
							id="general-ledger-entry-search"
							type="search"
							value={search}
							onChange={event => setSearch(event.target.value)}
							placeholder="Reference, description, account or source"
						/>
						{search ? (
							<Button type="button" variant="outline" onClick={() => setSearch("")}>
								Clear search
							</Button>
						) : null}
					</div>
					{search.trim() ? (
						<p className="text-muted-foreground text-xs">
							Balances cover the full selected ledger.
						</p>
					) : null}
				</div>

				{ledger?.hasImbalanceWarning ? (
					<Alert variant="destructive">
						<HugeiconsIcon icon={Alert02Icon} className="size-4" />
						<AlertTitle>Ledger imbalance warning</AlertTitle>
						<AlertDescription>
							Posted activity for {ledger.accountCode} nets against its normal balance (
							{ledger.normalBalance}). Review the source journals for inconsistent data.
						</AlertDescription>
					</Alert>
				) : null}

				<div className="mb-4 flex flex-wrap items-end gap-3">
					<div className="space-y-1">
						<Label htmlFor="ledger-book-year">Year</Label>
						<Input
							id="ledger-book-year"
							type="number"
							min={1900}
							max={9999}
							value={bookYear}
							onChange={event => setBookYear(Number(event.target.value))}
							className="w-28"
						/>
					</div>
					<div className="space-y-1">
						<Label htmlFor="ledger-account-from">Account from</Label>
						<Input
							id="ledger-account-from"
							value={accountFrom}
							onChange={event => setAccountFrom(event.target.value)}
							className="w-36"
						/>
					</div>
					<div className="space-y-1">
						<Label htmlFor="ledger-account-to">Account to</Label>
						<Input
							id="ledger-account-to"
							value={accountTo}
							onChange={event => setAccountTo(event.target.value)}
							className="w-36"
						/>
					</div>
					<label className="text-foreground flex items-center gap-2 pb-2 text-sm">
						<input
							type="checkbox"
							checked={hideInactive}
							onChange={event => setHideInactive(event.target.checked)}
						/>
						Hide accounts with no activity
					</label>
					<Button
						type="button"
						variant={ledgerView === "book" ? "default" : "outline"}
						onClick={() => setLedgerView("book")}
					>
						Account ledger
					</Button>
					<Button
						type="button"
						variant={ledgerView === "detail" ? "default" : "outline"}
						onClick={() => setLedgerView("detail")}
					>
						Transaction detail
					</Button>
					<Button
						type="button"
						variant="outline"
						onClick={() => {
							const csv = ledgerBookCsv(bookQuery.data ?? [])
							const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }))
							const link = document.createElement("a")
							link.href = url
							link.download = `general-ledger-${bookYear}.csv`
							link.click()
							URL.revokeObjectURL(url)
						}}
					>
						Download CSV
					</Button>
					<Button type="button" variant="outline" onClick={() => window.print()}>
						Print
					</Button>
				</div>
				{ledgerView === "book" ? (
					<LedgerBook
						year={bookYear}
						sections={bookQuery.data ?? []}
						loading={bookQuery.isLoading}
						error={bookQuery.isError}
						onRetry={() => void bookQuery.refetch()}
						onOpenDetail={code => {
							setSearch(code)
							setLedgerView("detail")
						}}
					/>
				) : null}
				<div className={ledgerView === "book" ? "hidden" : undefined}>
					{!submittedFilters ? (
						<div className="text-muted-foreground py-12 text-center text-sm">
							Select an account and fetch the ledger.
						</div>
					) : !selectedLedgerAccount && !ledger && !ledgerQuery.isError ? (
						<div className="text-muted-foreground py-12 text-center text-sm">
							Loading ledger account mapping...
						</div>
					) : ledgerQuery.isLoading && !ledger ? (
						<div className="text-muted-foreground py-12 text-center text-sm">Loading ledger…</div>
					) : ledgerQuery.isError && !ledger ? (
						<div className="text-destructive py-12 text-center text-sm">
							Failed to load the ledger for this account.
						</div>
					) : ledger && filteredLines.length > 0 ? (
						<div className="space-y-5">
							<div className="bg-background shadow-xs min-w-0 overflow-hidden rounded-lg border">
								<div className="overflow-x-auto">
									<Table className="min-w-[1120px]" containerClassName="border-0 shadow-none">
										<TableHeader className="dark:bg-muted/35 bg-gray-50 [&_th]:px-4 [&_th]:py-3 [&_th]:text-xs [&_th]:font-semibold [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-slate-500 dark:[&_th]:text-slate-400">
											<TableRow>
												<TableHead className="min-w-28 whitespace-nowrap">GL DATE</TableHead>
												<TableHead className="min-w-64 whitespace-normal">
													BRIEF DESCRIPTION / EXPLANATION
												</TableHead>
												<TableHead className="w-64 min-w-40 whitespace-normal">REFERENCE</TableHead>
												<TableHead className="min-w-64 whitespace-normal">ACCOUNT TITLE</TableHead>
												<TableHead className="min-w-32 whitespace-nowrap text-right">
													DEBIT
												</TableHead>
												<TableHead className="min-w-32 whitespace-nowrap text-right">
													CREDIT
												</TableHead>
												<TableHead className="min-w-36 whitespace-nowrap text-right">
													BALANCE
												</TableHead>
												<TableHead className="min-w-28 whitespace-nowrap text-right">
													ACTIONS
												</TableHead>
											</TableRow>
										</TableHeader>
										<TableBody>
											<TableRow className="bg-muted/40">
												<TableCell colSpan={6} className="font-medium">
													Beginning balance
												</TableCell>
												<TableCell className="min-w-36 whitespace-nowrap text-right font-medium tabular-nums">
													{formatCurrency(ledger.beginningBalance)}
												</TableCell>
												<TableCell />
											</TableRow>
											{pageLines.map(line => {
												return (
													<TableRow
														key={line.lineId}
														className="hover:bg-muted/30 transition-colors"
													>
														<TableCell className="whitespace-nowrap align-top">
															{line.entryDate}
														</TableCell>
														<TableCell className="min-w-64 whitespace-normal align-top">
															<div className="wrap-anywhere whitespace-normal">
																{line.description}
															</div>
															{line.remarks ? (
																<div className="text-muted-foreground text-xs">{line.remarks}</div>
															) : null}
															{line.source.sourceModule ? (
																<div className="text-muted-foreground text-xs">
																	Source: {line.source.sourceReference ?? line.source.sourceModule}
																</div>
															) : null}
														</TableCell>
														<TableCell className="w-64 min-w-40 whitespace-normal align-top font-medium">
															<span
																className="wrap-anywhere block max-w-64 whitespace-normal"
																title={line.referenceNo}
															>
																{line.referenceNo}
															</span>
														</TableCell>
														<TableCell className="min-w-64 whitespace-normal align-top">
															<div className="wrap-anywhere whitespace-normal font-medium">
																{line.accountCode} · {line.accountTitle}
															</div>
														</TableCell>
														<TableCell className="min-w-32 whitespace-nowrap text-right align-top tabular-nums">
															{Number(line.debit) > 0 ? formatCurrency(line.debit) : "—"}
														</TableCell>
														<TableCell className="min-w-32 whitespace-nowrap text-right align-top tabular-nums">
															{Number(line.credit) > 0 ? formatCurrency(line.credit) : "—"}
														</TableCell>
														<TableCell className="min-w-36 whitespace-nowrap text-right align-top font-medium tabular-nums">
															{formatCurrency(line.runningBalance)}
														</TableCell>
														<TableCell className="min-w-28 whitespace-nowrap text-right align-top">
															<RowActionsMenu label={`Actions for ${line.referenceNo}`}>
																<OverrideDeleteButton
																	kind="journal-entry"
																	id={line.entryId}
																	reference={line.source.sourceReference || line.referenceNo}
																/>
															</RowActionsMenu>
														</TableCell>
													</TableRow>
												)
											})}
											<TableRow className="bg-muted/40">
												<TableCell colSpan={4} className="font-semibold">
													Ending balance
												</TableCell>
												<TableCell className="min-w-32 whitespace-nowrap text-right font-semibold tabular-nums">
													{formatCurrency(ledger.totalDebit)}
												</TableCell>
												<TableCell className="min-w-32 whitespace-nowrap text-right font-semibold tabular-nums">
													{formatCurrency(ledger.totalCredit)}
												</TableCell>
												<TableCell className="min-w-36 whitespace-nowrap text-right font-semibold tabular-nums">
													{formatCurrency(ledger.endingBalance)}
												</TableCell>
												<TableCell />
											</TableRow>
										</TableBody>
									</Table>
								</div>
								<div className="border-t p-3">
									<ModulePagination
										page={Math.min(page, totalPages)}
										totalPages={totalPages}
										totalItems={filteredLines.length}
										onPageChange={setPage}
										pageSize={pageSize}
										onPageSizeChange={size => {
											setPageSize(size)
											setPage(1)
										}}
									/>
								</div>
							</div>
						</div>
					) : (
						<div className="text-muted-foreground py-12 text-center text-sm">
							{search.trim() && ledger?.lines.length
								? "No ledger entries match this search. Clear the search to see the selected ledger."
								: "No posted activity for this account in the selected period or date range."}
						</div>
					)}
				</div>
			</div>
			<CreateRecordModal
				open={canWriteAccounting && isCreateEntryOpen}
				onOpenChange={setIsCreateEntryOpen}
				title="New Journal Entry"
				description="Create a balanced manual journal entry. Post it in General Journal for it to appear in the ledger."
				createLabel="Save Draft"
				form={
					<div className="space-y-4">
						<div className="grid gap-3 md:grid-cols-2">
							<div>
								<label className="text-muted-foreground mb-1 block text-xs font-medium">
									GL Date
								</label>
								<Input
									type="date"
									value={entryDate}
									onChange={event => setEntryDate(event.target.value)}
								/>
							</div>
							<div>
								<label className="text-muted-foreground mb-1 block text-xs font-medium">
									Period
								</label>
								<Select
									value={entryPeriodId ? String(entryPeriodId) : ""}
									onValueChange={value => setEntryPeriodId(value ? Number(value) : null)}
								>
									<SelectTrigger>
										<SelectValue>
											{(() => {
												const period = periods.find(p => p.id === entryPeriodId)
												return period ? `${period.label} (${period.fiscalYear})` : "Select a period"
											})()}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										{periods.map(period => (
											<SelectItem key={period.id} value={String(period.id)}>
												{period.label} ({period.fiscalYear})
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
						</div>
						<div>
							<label className="text-muted-foreground mb-1 block text-xs font-medium">
								Brief Description / Explanation
							</label>
							<Input
								value={entryDescription}
								onChange={event => setEntryDescription(event.target.value)}
							/>
						</div>
						<div className="grid gap-3 md:grid-cols-2">
							<div>
								<label className="text-muted-foreground mb-1 block text-xs font-medium">
									Debit account
								</label>
								<Select
									value={debitAccountId ? String(debitAccountId) : ""}
									onValueChange={value => setDebitAccountId(value ? Number(value) : null)}
								>
									<SelectTrigger>
										<SelectValue placeholder="Select debit account" />
									</SelectTrigger>
									<SelectContent>
										{debitAccountId &&
										!ledgerAccounts.some(account => account.id === debitAccountId) ? (
											<SelectItem value={String(debitAccountId)} disabled>
												Previously selected account ({debitAccountId})
											</SelectItem>
										) : null}
										{ledgerAccounts.map(account => (
											<SelectItem key={account.id} value={String(account.id)}>
												{account.accountCode} - {account.accountName}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
							<div>
								<label className="text-muted-foreground mb-1 block text-xs font-medium">
									Credit account
								</label>
								<Select
									value={creditAccountId ? String(creditAccountId) : ""}
									onValueChange={value => setCreditAccountId(value ? Number(value) : null)}
								>
									<SelectTrigger>
										<SelectValue placeholder="Select credit account" />
									</SelectTrigger>
									<SelectContent>
										{creditAccountId &&
										!ledgerAccounts.some(account => account.id === creditAccountId) ? (
											<SelectItem value={String(creditAccountId)} disabled>
												Previously selected account ({creditAccountId})
											</SelectItem>
										) : null}
										{ledgerAccounts.map(account => (
											<SelectItem key={account.id} value={String(account.id)}>
												{account.accountCode} - {account.accountName}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
						</div>
						<div className="grid gap-3 md:grid-cols-2">
							<div>
								<label className="text-muted-foreground mb-1 block text-xs font-medium">
									Amount
								</label>
								<Input
									type="number"
									min="0"
									step="0.01"
									value={entryAmount}
									onChange={event => setEntryAmount(event.target.value)}
								/>
							</div>
							<div>
								<label className="text-muted-foreground mb-1 block text-xs font-medium">
									Notes
								</label>
								<Input value={entryNotes} onChange={event => setEntryNotes(event.target.value)} />
							</div>
						</div>
					</div>
				}
				preview={
					<div className="space-y-3 text-sm">
						<div className="bg-background rounded-md border p-3">
							<div className="font-semibold">{entryDescription || "Manual journal entry"}</div>
							<div className="text-muted-foreground mt-1">{entryDate}</div>
						</div>
						<div className="bg-background rounded-md border p-3">
							<div className="flex justify-between">
								<span>Debit</span>
								<span>{formatCurrency(entryAmount || 0)}</span>
							</div>
							<div className="flex justify-between">
								<span>Credit</span>
								<span>{formatCurrency(entryAmount || 0)}</span>
							</div>
							<div className="mt-2 border-t pt-2 font-medium">Balanced draft</div>
						</div>
					</div>
				}
				onCreate={handleCreateJournalEntry}
				onReset={resetEntryDraft}
				error={entryFormError}
				isLoading={createEntryMutation.isPending}
				disabled={ledgerAccounts.length < 2 || periods.length === 0}
			/>
		</PsmsModulePage>
	)
}

export default function GeneralLedgerPage() {
	return (
		<Suspense fallback={<ModuleLoadingSkeleton contentOnly={false} />}>
			<GeneralLedgerContent />
		</Suspense>
	)
}
