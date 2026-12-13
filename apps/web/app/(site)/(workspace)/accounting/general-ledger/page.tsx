"use client"

import { Suspense, useEffect, useMemo, useState, type FormEvent } from "react"
import type { Route } from "next"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Add01Icon, Alert02Icon, Download01Icon, SearchIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { AccountingPdfButton } from "@/core/components/accounting/accounting-pdf-button"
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
	useGlAccountLedgerQuery,
	useGlChartAccountsQuery,
	useGlLedgerBookQuery,
	useGlPeriodsQuery,
	type GlAccountLedgerInput,
} from "@/features/general-ledger/api/use-general-ledger"
import { LedgerBook, ledgerBookCsv } from "@/features/general-ledger/components/ledger-book"
import { SubsidiaryLedger } from "@/features/general-ledger/components/subsidiary-ledger"

const moduleSlug = "general-ledger"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)
const ALL_ACCOUNTS_VALUE = "all"

const PERIOD_MONTHS = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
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
	const showSubsidiary = searchParams.get("view") === "subsidiary-ledger"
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
	const [dateFrom] = useState("")
	const [dateTo] = useState("")
	const [sourceModule] = useState<string>("all")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const [bookYear, setBookYear] = useState(() => Number(journalToday().slice(0, 4)))
	const [bookMonth, setBookMonth] = useState<number | null>(null)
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
	const bookAccountCode = accountCode === ALL_ACCOUNTS_VALUE ? undefined : accountCode
	const bookMonthLabel = bookMonth ? String(bookMonth).padStart(2, "0") : undefined
	const canReadBook = hasAccess && !showSubsidiary && bookYear >= 1900 && bookYear <= 9999
	const balanceQuery = useGlAccountLedgerQuery(
		{
			accountCode: bookAccountCode,
			dateFrom: `${bookYear}-${bookMonthLabel ?? "01"}-01`,
			dateTo: bookMonth
				? `${bookYear}-${bookMonthLabel}-${new Date(Date.UTC(bookYear, bookMonth, 0)).getUTCDate()}`
				: `${bookYear}-12-31`,
		},
		canReadBook
	)
	const bookFilters = {
		year: bookYear,
		month: bookMonth ?? undefined,
		accountCode: bookAccountCode,
		search: search.trim() || undefined,
		hideInactive: accountCode === ALL_ACCOUNTS_VALUE,
	}
	const bookQuery = useGlLedgerBookQuery(bookFilters, canReadBook)
	const bookPdfParams = new URLSearchParams()
	for (const [key, value] of Object.entries(bookFilters)) {
		if (value !== undefined) bookPdfParams.set(key, String(value))
	}
	const bookMonthSuffix = bookMonthLabel ? `-${bookMonthLabel}` : ""
	const bookFileName = `general-ledger-${bookFilters.accountCode ?? "all-accounts"}-${bookYear}${bookMonthSuffix}`
	const createEntryMutation = useCreateGlJournalEntryMutation()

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

	const balances = balanceQuery.data
	const metrics = [
		{ label: "Beginning Balance", value: balances?.beginningBalance },
		{ label: "Period Debits", value: balances?.totalDebit },
		{ label: "Period Credits", value: balances?.totalCredit },
		{ label: "Ending Balance", value: balances?.endingBalance },
	].map(({ label, value }) => ({
		label,
		value: value === undefined ? "—" : formatCurrency(value),
	}))

	function applyLedgerPeriod(value: string | null) {
		if (!value) return
		const [yearText, monthText] = value.split("-")
		const year = Number(yearText)
		const month = monthText ? Number(monthText) : null
		if (!Number.isInteger(year) || year < 1900 || year > 9999) return
		setBookYear(year)
		setBookMonth(month && month >= 1 && month <= 12 ? month : null)
	}

	function handleExport() {
		const sections = bookQuery.data ?? []
		if (sections.length === 0) {
			toast.message("No posted ledger activity matched the current filters.")
			return
		}
		triggerCsvDownload(`${bookFileName}.csv`, ledgerBookCsv(sections), "text/csv")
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
	const pageTitle = showSubsidiary ? "Subsidiary Ledger" : accountingModule.title

	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby Computerized Accounting System", href: "/accounting" },
		{
			label: accountingModule.category,
			href: `/accounting?category=${getAccountingCategorySlug(accountingModule.category)}`,
		},
		{ label: showSubsidiary ? "Subsidiary Ledger" : accountingModule.shortTitle },
	]

	if (isPending) {
		return (
			<PsmsModulePage
				title={pageTitle}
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
				title={pageTitle}
				description="Review account balances and posted transactions."
				breadcrumbs={breadcrumbs}
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}
	if (showSubsidiary) {
		return (
			<PsmsModulePage
				title={pageTitle}
				description="Review posted transactions by account, branch, customer or supplier."
				breadcrumbs={breadcrumbs}
				headerChildren={
					<Button
						variant="outline"
						nativeButton={false}
						size="sm"
						render={<Link href="/accounting/general-ledger" />}
					>
						General Ledger
					</Button>
				}
			>
				<div className="space-y-4">
					<div className="bg-background grid items-end gap-3 rounded-lg border p-4 sm:grid-cols-[minmax(0,2fr)_1fr_1fr]">
						<div className="grid gap-1.5">
							<Label htmlFor="subsidiary-account">Account</Label>
							<Select
								value={accountCode}
								onValueChange={value => setAccountCode(value ?? ALL_ACCOUNTS_VALUE)}
							>
								<SelectTrigger id="subsidiary-account" className="w-full">
									<SelectValue>
										{selectedDraftAccount
											? `${selectedDraftAccount.accountCode} · ${selectedDraftAccount.accountName}`
											: "All accounts"}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value={ALL_ACCOUNTS_VALUE}>All accounts</SelectItem>
									{accounts.map(account => (
										<SelectItem key={account.id} value={account.accountCode}>
											{account.accountCode} · {account.accountName}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						<div className="grid gap-1.5">
							<Label htmlFor="subsidiary-year">Year</Label>
							<Input
								id="subsidiary-year"
								type="number"
								min={1900}
								max={9999}
								value={bookYear || ""}
								onChange={event => setBookYear(Number(event.target.value))}
							/>
						</div>
						<div className="grid gap-1.5">
							<Label htmlFor="subsidiary-month">Month</Label>
							<Select
								value={String(bookMonth ?? 0)}
								onValueChange={value => setBookMonth(Number(value) || null)}
							>
								<SelectTrigger id="subsidiary-month" className="w-full">
										<SelectValue>{bookMonth ? PERIOD_MONTHS[bookMonth - 1] : "Full year"}</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="0">Full year</SelectItem>
									{PERIOD_MONTHS.map((month, index) => (
										<SelectItem key={month} value={String(index + 1)}>
											{month}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
					</div>
				{Number.isInteger(bookYear) && bookYear >= 1900 && bookYear <= 9999 ? (
						<SubsidiaryLedger
							embedded
							accountCode={accountCode === ALL_ACCOUNTS_VALUE ? undefined : accountCode}
							year={bookYear}
							month={bookMonth}
							sourceLines={ledger?.lines ?? []}
							loadingOptions={ledgerQuery.isLoading}
							optionsUnavailable={ledgerQuery.isError}
						/>
					) : (
						<p className="text-muted-foreground text-sm">Enter a year between 1900 and 9999.</p>
					)}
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
					<Button type="button" size="sm" variant="outline" onClick={handleExport}>
						<HugeiconsIcon icon={Download01Icon} className="mr-1 size-4" />
						Export CSV
					</Button>
					<AccountingPdfButton
						path={`/general-ledger/book.pdf?${bookPdfParams}`}
						filename={`${bookFileName}.pdf`}
					>
						Print PDF
					</AccountingPdfButton>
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
				{balanceQuery.isError ? (
					<Alert variant="destructive">
						<HugeiconsIcon icon={Alert02Icon} className="size-4" />
						<AlertTitle>Ledger balances could not be loaded.</AlertTitle>
						<AlertDescription>
							<Button
								variant="outline"
								size="sm"
								onClick={() => void balanceQuery.refetch()}
								disabled={balanceQuery.isFetching}
							>
								Retry balances
							</Button>
						</AlertDescription>
					</Alert>
				) : null}
				<FinanceSummaryStrip variant="cards" items={metrics} />

				<form onSubmit={handleFetchLedger} className="space-y-3">
					{search ? (
						<div className="flex justify-end">
							<Button type="button" variant="ghost" size="sm" onClick={() => setSearch("")}>
								Clear search
							</Button>
						</div>
					) : null}
					<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.4fr)_minmax(220px,1fr)_minmax(200px,0.9fr)]">
						<div className="min-w-0 space-y-1.5">
							<label
								htmlFor="general-ledger-entry-search"
								className="text-muted-foreground text-xs font-medium"
							>
								Search
							</label>
							<div className="relative">
								<HugeiconsIcon
									icon={SearchIcon}
									className="text-muted-foreground pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2"
								/>
								<Input
									id="general-ledger-entry-search"
									type="search"
									className="h-9 pl-8"
									value={search}
									onChange={event => setSearch(event.target.value)}
									placeholder="Account, particular, or reference"
								/>
							</div>
							{search.trim() ? (
								<p className="text-muted-foreground text-xs">
									Balances cover the full selected ledger.
								</p>
							) : null}
						</div>
						<div className="space-y-1.5">
							<label
								htmlFor="general-ledger-account"
								className="text-muted-foreground text-xs font-medium"
							>
								Account
							</label>
							<select
								id="general-ledger-account"
								value={accountCode}
								onChange={event => setAccountCode(event.target.value)}
								className="border-input bg-background text-foreground focus-visible:border-ring focus-visible:ring-ring/50 shadow-xs h-9 w-full rounded-md border px-3 text-sm outline-none transition-[color,box-shadow] focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50"
							>
								<option value={ALL_ACCOUNTS_VALUE}>All accounts</option>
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
						<div className="space-y-1.5">
							<label
								htmlFor="general-ledger-period"
								className="text-muted-foreground text-xs font-medium"
							>
								Period
							</label>
							<Select
								value={bookMonth ? `${bookYear}-${bookMonth}` : String(bookYear)}
								onValueChange={applyLedgerPeriod}
							>
								<SelectTrigger id="general-ledger-period" className="h-9 w-full">
									<SelectValue>
										{bookMonth ? `${PERIOD_MONTHS[bookMonth - 1]} ${bookYear}` : String(bookYear)}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									{[...new Set([bookYear, ...periods.map(period => Number(period.fiscalYear))])]
										.filter(year => Number.isInteger(year) && year >= 1900 && year <= 9999)
										.sort((left, right) => left - right)
										.map(year => (
											<SelectItem key={year} value={String(year)}>
												{year}
											</SelectItem>
										))}
									{PERIOD_MONTHS.map((name, index) => (
										<SelectItem key={`${bookYear}-${index + 1}`} value={`${bookYear}-${index + 1}`}>
											{name} {bookYear}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
					</div>
				</form>

				<SubsidiaryLedger
					accountCode={accountCode === ALL_ACCOUNTS_VALUE ? undefined : accountCode}
					year={bookYear}
					month={bookMonth}
					sourceLines={ledger?.lines ?? []}
					loadingOptions={ledgerQuery.isLoading}
					optionsUnavailable={ledgerQuery.isError}
				/>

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

				<LedgerBook
					year={bookYear}
					sections={bookQuery.data ?? []}
					loading={bookQuery.isLoading}
					error={bookQuery.isError}
					onRetry={() => void bookQuery.refetch()}
				/>
				<div className="hidden print:hidden">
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
									<Table appearance="source-document" sizing="natural" className="min-w-[1120px]" containerClassName="rounded-none border-0 shadow-none">
										<TableHeader>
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
																<AccountingPdfButton
																	path={`/general-ledger/journal-entries/${line.entryId}/voucher.pdf`}
																	filename={`journal-entry-voucher-${line.entryId}.pdf`}
																	variant="ghost"
																>
																	Download JEV
																</AccountingPdfButton>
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
