"use client"

import { useEffect, useMemo, useState, type FormEvent } from "react"
import {
	Alert02Icon,
	CheckmarkCircle02Icon,
	Download01Icon,
	File01Icon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Alert, AlertDescription, AlertTitle } from "@/core/components/ui/alert"
import { Badge } from "@/core/components/ui/badge"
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
import { EJournalExportButton } from "@/features/e-journal/components/e-journal-export-button"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import {
	useCreateGlJournalEntryMutation,
	useExportGlLedgerMutation,
	useGlAccountLedgerQuery,
	useGlChartAccountsQuery,
	useGlPeriodsQuery,
	type GlAccountLedgerInput,
} from "@/features/general-ledger/api/use-general-ledger"
import {
	isBookJournalSource,
	MANUAL_JOURNAL_SOURCES,
	manualJournalPreset,
	manualJournalSourceLabel,
	manualJournalSourceModule,
	type ManualJournalSource,
} from "@/features/general-ledger/lib/manual-journal-presets"
import {
	useLooseleafBooksQuery,
	type LooseleafSourceDocument,
} from "@/features/looseleaf-books/api/use-looseleaf-books"

import { CHART_OF_ACCOUNT_RECORDS } from "../chart-of-accounts/chart-of-account-records"

const moduleSlug = "general-ledger"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)
const ALL_ACCOUNTS_VALUE = "all"

const SOURCE_MODULES = [
	"sales",
	"payments",
	"void-transactions",
	"refund-transactions",
	"sales-return",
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

type ChartAccountOption = {
	accountCode: string
	accountName: string
	accountType: string
	normalBalance: string
}

function formatCurrency(value: string | number | null | undefined) {
	const amount = typeof value === "number" ? value : Number(value ?? 0)
	const safe = Number.isFinite(amount) ? amount : 0
	return `PHP ${safe.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function sourceDocumentLabel(record: LooseleafSourceDocument) {
	return [record.invoiceNo ?? record.referenceNo, record.partyName, record.referenceNo]
		.filter((value, index, values) => Boolean(value) && values.indexOf(value) === index)
		.join(" · ")
}

function sourceDocumentAmount(record: LooseleafSourceDocument) {
	const amount = Number(record.grossAmount)
	return Number.isFinite(amount) && amount > 0 ? amount.toFixed(2) : ""
}

function periodIdForDate(date: string, periods: Array<{ id: number; label: string }>) {
	const parsed = new Date(`${date.slice(0, 10)}T00:00:00Z`)
	if (Number.isNaN(parsed.getTime())) return null
	const label = `${parsed.toLocaleString("en-US", { month: "long", timeZone: "UTC" })} ${parsed.getUTCFullYear()}`
	return periods.find(period => period.label === label)?.id ?? null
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

export default function GeneralLedgerPage() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)

	const [accountCode, setAccountCode] = useState<string>(ALL_ACCOUNTS_VALUE)
	const [periodId, setPeriodId] = useState<number | null>(null)
	const [dateFrom, setDateFrom] = useState("")
	const [dateTo, setDateTo] = useState("")
	const [sourceModule, setSourceModule] = useState<string>("all")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const [submittedFilters, setSubmittedFilters] = useState<LedgerFilters>({
		accountCode: ALL_ACCOUNTS_VALUE,
		periodId: null,
		dateFrom: "",
		dateTo: "",
		sourceModule: "all",
	})
	const [isCreateEntryOpen, setIsCreateEntryOpen] = useState(false)
	const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10))
	const [entryPeriodId, setEntryPeriodId] = useState<number | null>(null)
	const [entryDescription, setEntryDescription] = useState("")
	const [entryJournalSource, setEntryJournalSource] = useState<ManualJournalSource>("general")
	const [entrySourceDocumentId, setEntrySourceDocumentId] = useState("")
	const [debitAccountId, setDebitAccountId] = useState<number | null>(null)
	const [creditAccountId, setCreditAccountId] = useState<number | null>(null)
	const [entryAmount, setEntryAmount] = useState("")
	const [entryNotes, setEntryNotes] = useState("")
	const [entryFormError, setEntryFormError] = useState<string | null>(null)

	const hasAccess = canAccessAnyCapability(
		currentRole,
		accountingModule ? [accountingModule.accessCapability] : []
	)

	const accountsQuery = useGlChartAccountsQuery({ isActive: true }, hasAccess)
	const periodsQuery = useGlPeriodsQuery(undefined, hasAccess)
	const selectedBookJournalKind = isBookJournalSource(entryJournalSource)
		? entryJournalSource
		: "sales_book"
	const sourceDocumentsQuery = useLooseleafBooksQuery(
		{ journalKind: selectedBookJournalKind },
		hasAccess && isCreateEntryOpen && isBookJournalSource(entryJournalSource)
	)

	const ledgerAccounts = useMemo(() => {
		return [...(accountsQuery.data ?? [])].sort((left, right) =>
			left.accountCode.localeCompare(right.accountCode, undefined, { numeric: true })
		)
	}, [accountsQuery.data])
	const accounts = useMemo<ChartAccountOption[]>(() => {
		return CHART_OF_ACCOUNT_RECORDS.filter(
			account => account.status === "Active" && account.isPostingAccount === "Yes"
		)
			.map(account => ({
				accountCode: String(account.accountCode ?? ""),
				accountName: String(account.accountName ?? ""),
				accountType: String(account.accountType ?? ""),
				normalBalance: String(account.normalBalance ?? ""),
			}))
			.filter(account => account.accountCode && account.accountName)
			.sort((left, right) =>
				left.accountCode.localeCompare(right.accountCode, undefined, { numeric: true })
			)
	}, [])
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
	const sourceDocuments = useMemo(
		() =>
			(sourceDocumentsQuery.data?.records ?? []).filter(
				record => record.canonicalJournalEntryId === null
			),
		[sourceDocumentsQuery.data]
	)
	const selectedSourceDocument = useMemo(
		() => sourceDocuments.find(record => String(record.id) === entrySourceDocumentId) ?? null,
		[sourceDocuments, entrySourceDocumentId]
	)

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
	const createEntryMutation = useCreateGlJournalEntryMutation()
	const exportMutation = useExportGlLedgerMutation()

	const ledger = ledgerQuery.data
	const totalPages = Math.max(1, Math.ceil((ledger?.lines.length ?? 0) / pageSize))
	const pageLines = useMemo(() => {
		const start = (page - 1) * pageSize
		return (ledger?.lines ?? []).slice(start, start + pageSize)
	}, [ledger?.lines, page, pageSize])

	useEffect(() => {
		setPage(1)
	}, [submittedFilters])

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
		} catch {
			toast.error("Failed to export the ledger. Please try again.")
		}
	}

	async function handleFetchLedger(event?: FormEvent<HTMLFormElement>) {
		event?.preventDefault()
		if (accountCode !== ALL_ACCOUNTS_VALUE && !selectedDraftAccount) {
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
			if (!ledgerAccount || accountsQuery.isError) {
				const refreshedAccounts = await accountsQuery.refetch()
				ledgerAccount =
					refreshedAccounts.data?.find(account => account.accountCode === accountCode) ?? null
			}
		}
		setSubmittedFilters({
			accountId: ledgerAccount?.id,
			accountCode,
			periodId,
			dateFrom,
			dateTo,
			sourceModule,
		})
	}

	function resetEntryDraft() {
		setEntryDate(new Date().toISOString().slice(0, 10))
		setEntryPeriodId(periodId)
		setEntryDescription("")
		setEntryJournalSource("general")
		setEntrySourceDocumentId("")
		setDebitAccountId(null)
		setCreditAccountId(null)
		setEntryAmount("")
		setEntryNotes("")
		setEntryFormError(null)
	}

	function applyEntryJournalSource(source: ManualJournalSource) {
		const preset = manualJournalPreset(source, ledgerAccounts)
		setEntryJournalSource(source)
		setEntrySourceDocumentId("")
		setEntryDescription(preset.description)
		setDebitAccountId(preset.debitAccountId)
		setCreditAccountId(preset.creditAccountId)
	}

	async function handleCreateJournalEntry() {
		const amount = Number(entryAmount)
		if (!entryPeriodId) {
			setEntryFormError("Select a posting period.")
			return
		}
		if (!entryDescription.trim()) {
			setEntryFormError("Description is required.")
			return
		}
		if (isBookJournalSource(entryJournalSource) && !selectedSourceDocument) {
			setEntryFormError("Select the specific source record from the chosen journal.")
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
			const sourceModule = manualJournalSourceModule(entryJournalSource)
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
				source: sourceModule
					? {
							sourceModule,
							sourceDocumentType: "looseleaf-source-document",
							sourceDocumentId: String(selectedSourceDocument?.id ?? ""),
							sourceReference: selectedSourceDocument
								? sourceDocumentLabel(selectedSourceDocument)
								: undefined,
						}
					: undefined,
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
			toast.success(`Created journal entry ${result.referenceNo}.`)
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
		{ label: "Quanby POS + Accounting", href: "/accounting" },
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
				description={accountingModule.description}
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
				description={accountingModule.description}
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
			description={accountingModule.description}
			breadcrumbs={breadcrumbs}
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="default">{accountingModule.category}</Badge>
					<EJournalExportButton />
					<Button
						type="button"
						size="sm"
						onClick={() => {
							resetEntryDraft()
							setIsCreateEntryOpen(true)
						}}
					>
						New Journal Entry
					</Button>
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
				<div className="grid gap-3 md:grid-cols-4">
					{metrics.map(metric => (
						<ModuleMetricCard
							key={metric.label}
							label={metric.label}
							value={ledger ? metric.value : "—"}
							icon={<HugeiconsIcon icon={metric.icon} className="size-5" />}
						/>
					))}
				</div>

				<form
					className="bg-card text-card-foreground rounded-lg border shadow-sm"
					onSubmit={handleFetchLedger}
				>
					<div className="border-b px-4 py-3">
						<div className="flex flex-wrap items-center justify-between gap-3">
							<div>
								<h2 className="text-sm font-semibold">Ledger Filters</h2>
								<p className="text-muted-foreground mt-0.5 text-xs">
									Choose the account, period, and source scope.
								</p>
							</div>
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

					<div className="grid gap-4 p-4 md:grid-cols-2 xl:grid-cols-[minmax(280px,2fr)_minmax(150px,1fr)_minmax(170px,1fr)_minmax(250px,1.2fr)]">
						<div className="space-y-2">
							<Label className="text-xs font-medium">Account</Label>
							<select
								value={accountCode}
								onChange={event => setAccountCode(event.target.value)}
								className="border-input bg-background text-foreground focus-visible:border-ring focus-visible:ring-ring/50 shadow-xs h-10 w-full rounded-md border px-3 text-sm outline-none transition-[color,box-shadow] focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50"
							>
								<option value={ALL_ACCOUNTS_VALUE}>All Accounts</option>
								{accounts.map(account => (
									<option key={account.accountCode} value={account.accountCode}>
										{account.accountCode} — {account.accountName}
									</option>
								))}
							</select>
							{accountsQuery.isError ? (
								<div className="flex items-center justify-between gap-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2">
									<div className="flex items-center gap-2 text-xs text-amber-900">
										<HugeiconsIcon icon={Alert02Icon} className="size-4 shrink-0" />
										<span>GL mapping did not load yet. Chart of Accounts is still available.</span>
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
									<SelectValue>{sourceModule === "all" ? "All sources" : sourceModule}</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">All sources</SelectItem>
									{SOURCE_MODULES.map(source => (
										<SelectItem key={source} value={source}>
											{source}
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

				<div className="bg-background rounded-lg border p-4">
					{!submittedFilters ? (
						<div className="text-muted-foreground py-12 text-center text-sm">
							Select an account and fetch the ledger.
						</div>
					) : !selectedLedgerAccount ? (
						<div className="text-muted-foreground py-12 text-center text-sm">
							Loading ledger account mapping...
						</div>
					) : ledgerQuery.isLoading ? (
						<div className="text-muted-foreground py-12 text-center text-sm">Loading ledger…</div>
					) : ledgerQuery.isError ? (
						<div className="text-destructive py-12 text-center text-sm">
							Failed to load the ledger for this account.
						</div>
					) : ledger && ledger.lines.length > 0 ? (
						<div className="space-y-5">
							<div className="overflow-x-auto rounded-lg border">
								<Table className="min-w-[1120px]">
									<TableHeader>
										<TableRow>
											<TableHead>GL DATE</TableHead>
											<TableHead className="min-w-64">BRIEF DESCRIPTION / EXPLANATION</TableHead>
											<TableHead>REFERENCE</TableHead>
											<TableHead className="min-w-64">ACCOUNT TITLE</TableHead>
											<TableHead className="text-right">DEBIT</TableHead>
											<TableHead className="text-right">CREDIT</TableHead>
											<TableHead className="text-right">BALANCE</TableHead>
										</TableRow>
									</TableHeader>
									<TableBody>
										<TableRow className="bg-muted/40">
											<TableCell colSpan={6} className="font-medium">
												Beginning balance
											</TableCell>
											<TableCell className="text-right font-medium">
												{formatCurrency(ledger.beginningBalance)}
											</TableCell>
										</TableRow>
										{pageLines.map(line => {
											return (
												<TableRow key={line.lineId}>
													<TableCell className="whitespace-nowrap align-top">
														{line.entryDate}
													</TableCell>
													<TableCell className="align-top">
														<div>{line.description}</div>
														{line.remarks ? (
															<div className="text-muted-foreground text-xs">{line.remarks}</div>
														) : null}
														{line.source.sourceModule ? (
															<div className="text-muted-foreground text-xs">
																Source: {line.source.sourceReference ?? line.source.sourceModule}
															</div>
														) : null}
													</TableCell>
													<TableCell className="whitespace-nowrap align-top font-medium">
														{line.referenceNo}
													</TableCell>
													<TableCell className="align-top">
														<div className="font-medium">
															{line.accountCode} · {line.accountTitle}
														</div>
													</TableCell>
													<TableCell className="text-right align-top">
														{Number(line.debit) > 0 ? formatCurrency(line.debit) : "—"}
													</TableCell>
													<TableCell className="text-right align-top">
														{Number(line.credit) > 0 ? formatCurrency(line.credit) : "—"}
													</TableCell>
													<TableCell className="text-right align-top font-medium">
														{formatCurrency(line.runningBalance)}
													</TableCell>
												</TableRow>
											)
										})}
										<TableRow className="bg-muted/40">
											<TableCell colSpan={4} className="font-semibold">
												Ending balance
											</TableCell>
											<TableCell className="text-right font-semibold">
												{formatCurrency(ledger.totalDebit)}
											</TableCell>
											<TableCell className="text-right font-semibold">
												{formatCurrency(ledger.totalCredit)}
											</TableCell>
											<TableCell className="text-right font-semibold">
												{formatCurrency(ledger.endingBalance)}
											</TableCell>
										</TableRow>
									</TableBody>
								</Table>
							</div>
							<ModulePagination
								page={Math.min(page, totalPages)}
								totalPages={totalPages}
								totalItems={ledger.lines.length}
								onPageChange={setPage}
								pageSize={pageSize}
								onPageSizeChange={size => {
									setPageSize(size)
									setPage(1)
								}}
							/>
						</div>
					) : (
						<div className="text-muted-foreground py-12 text-center text-sm">
							No posted activity for this account in the selected period or date range.
						</div>
					)}
				</div>
			</div>
			<CreateRecordModal
				open={isCreateEntryOpen}
				onOpenChange={setIsCreateEntryOpen}
				title="New Journal Entry"
				description="Create a balanced manual journal entry. Post it in General Journal for it to appear in the ledger."
				createLabel="Create Entry"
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
						<div className="border-primary/15 bg-primary/5 rounded-lg border p-3">
							<Label className="mb-1 block text-xs font-medium">Manual journal source</Label>
							<Select
								value={entryJournalSource}
								onValueChange={value => applyEntryJournalSource(value as ManualJournalSource)}
							>
								<SelectTrigger>
									<SelectValue>{manualJournalSourceLabel(entryJournalSource)}</SelectValue>
								</SelectTrigger>
								<SelectContent>
									{MANUAL_JOURNAL_SOURCES.map(source => (
										<SelectItem key={source} value={source}>
											{manualJournalSourceLabel(source)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							<p className="text-muted-foreground mt-2 text-xs">
								A source selects the usual debit and credit accounts; both remain editable.
							</p>
							{isBookJournalSource(entryJournalSource) ? (
								<div className="border-primary/10 mt-3 border-t pt-3">
									<Label className="mb-1 block text-xs font-medium">Specific journal record</Label>
									<Select
										value={entrySourceDocumentId}
										onValueChange={value => {
											const record = sourceDocuments.find(
												candidate => String(candidate.id) === value
											)
											setEntrySourceDocumentId(value ?? "")
											if (record) {
												setEntryDescription(record.description)
												setEntryDate(record.documentDate)
												setEntryPeriodId(periodIdForDate(record.documentDate, periods))
												setEntryAmount(sourceDocumentAmount(record))
											}
										}}
									>
										<SelectTrigger disabled={sourceDocumentsQuery.isLoading}>
											<SelectValue
												placeholder={
													sourceDocumentsQuery.isLoading
														? "Loading source records…"
														: "Select a source record"
												}
											/>
										</SelectTrigger>
										<SelectContent>
											{sourceDocuments.map(record => (
												<SelectItem key={record.id} value={String(record.id)}>
													{sourceDocumentLabel(record)}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
									{selectedSourceDocument ? (
										<p className="text-primary mt-2 text-xs font-medium">
											PHP {sourceDocumentAmount(selectedSourceDocument)} was applied to both sides.
										</p>
									) : null}
									<p className="text-muted-foreground mt-2 text-xs">
										This source record will be linked once; the accounts and amount remain editable.
									</p>
								</div>
							) : null}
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
