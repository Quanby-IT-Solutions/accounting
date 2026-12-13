"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { toast } from "sonner"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { getApiErrorMessage as getErrorMessage } from "@/core/lib/api-error"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import {
	downloadAccountingCsv,
	downloadAccountingPdf,
} from "@/features/accounting-fmis/lib/accounting-report-download"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	ModuleMetricCard,
	ModulePagination,
	ModuleSearchFilterRow,
} from "@/features/gam/components/module-primitives"
import {
	useGlChartAccountsQuery,
	useGlCurrenciesQuery,
} from "@/features/general-ledger/api/use-general-ledger"
import {
	SourceDocumentOcrDialog,
	type SourceDocumentOcrResult,
} from "@/features/source-document-ocr/components/source-document-ocr-dialog"
import {
	useCreateTreasuryBankAccountMutation,
	useCreateTreasuryBankTransactionMutation,
	useCreateTreasuryTransferMutation,
	useDeactivateTreasuryBankAccountMutation,
	useDeleteTreasuryTransactionMutation,
	useImportTreasuryStatementMutation,
	useReverseTreasuryTransactionMutation,
	useTreasuryBankAccountsQuery,
	useTreasuryBankTransactionsQuery,
	useTreasuryCashPositionQuery,
	useTreasuryReleaseUtilizationQuery,
	useUpdateTreasuryBankAccountMutation,
	type TreasuryBankAccount,
	type TreasuryBankTransaction,
	type TreasuryCashPosition,
	type TreasuryReleaseUtilization,
	type TreasuryStatementImportResult,
	type TreasuryTransactionType,
} from "@/features/treasury/api/use-treasury"

import { RecordModal } from "./components/record-modal"

// Treasury is restricted to the Super Administrator role: only roles holding this
// capability may view the page or create bank accounts/transactions/imports.
const TREASURY_CAPABILITY = "module.accounting.treasury" as const

type TreasuryTab = "dashboard" | "bank-accounts" | "transactions" | "release-utilization"

type AccountFormState = {
	accountCode: string
	accountName: string
	bankName: string
	accountNo: string
	currencyCode: string
	cashGlAccountId: string
	openingBalance: string
	currentBalance: string
	lastStatementDate: string
	notes: string
}

type TransactionFormState = {
	bankAccountId: string
	transactionDate: string
	transactionType: TreasuryTransactionType
	description: string
	debitAmount: string
	creditAmount: string
	referenceNo: string
	sourceDocumentType: string
	sourceDocumentNo: string
	existingJournalReference: string
}

type TransferFormState = {
	fromBankAccountId: string
	toBankAccountId: string
	transactionDate: string
	amount: string
	description: string
	referenceNo: string
}

type StatementImportFormState = {
	bankAccountId: string
	fileName: string
	csvContent: string
}

const ALL_FILTER_VALUE = "__all"
const NO_CURRENCY_VALUE = "__none"
const NO_GL_ACCOUNT_VALUE = "__none"

const TRANSACTION_TYPES: TreasuryTransactionType[] = [
	"Deposit",
	"Withdrawal",
	"Transfer",
	"Bank Charge",
	"Interest",
	"Fund Release",
	"POS Deposit",
	"AP Payment",
	"AR Collection",
	"Adjustment",
]

function formatCurrency(value: string | number) {
	const parsed = typeof value === "number" ? value : Number(value)
	return new Intl.NumberFormat("en-PH", {
		style: "currency",
		currency: "PHP",
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	}).format(Number.isFinite(parsed) ? parsed : 0)
}

function formatDate(value: string | null | undefined) {
	if (!value) return "—"
	const parsed = new Date(value)
	if (Number.isNaN(parsed.getTime())) return value
	return parsed.toLocaleDateString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
	})
}

function formatPercentage(value: number) {
	return `${value.toFixed(2)}%`
}

function getStatusBadgeClass(status: string) {
	const normalized = status.toLowerCase()
	if (["active", "released", "audited"].includes(normalized)) {
		return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
	}
	if (["approved", "reconciled"].includes(normalized)) {
		return "bg-sky-100 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300"
	}
	if (["draft", "for review", "inactive"].includes(normalized)) {
		return "bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300"
	}
	return "bg-slate-100 dark:bg-muted/65 text-slate-700 dark:text-slate-300"
}

function buildEmptyAccountForm(defaultCurrency: string) {
	return {
		accountCode: "",
		accountName: "",
		bankName: "",
		accountNo: "",
		currencyCode: defaultCurrency,
		cashGlAccountId: NO_GL_ACCOUNT_VALUE,
		openingBalance: "0.00",
		currentBalance: "0.00",
		lastStatementDate: new Date().toISOString().slice(0, 10),
		notes: "",
	} satisfies AccountFormState
}

function mapAccountToForm(account: TreasuryBankAccount) {
	return {
		accountCode: account.accountCode ?? "",
		accountName: account.accountName,
		bankName: account.bankName,
		accountNo: account.accountNo,
		currencyCode: account.currencyCode ?? NO_CURRENCY_VALUE,
		cashGlAccountId: account.cashGlAccountId
			? String(account.cashGlAccountId)
			: NO_GL_ACCOUNT_VALUE,
		openingBalance: account.openingBalance,
		currentBalance: account.currentBalance,
		lastStatementDate: account.lastStatementDate ?? "",
		notes: account.notes ?? "",
	} satisfies AccountFormState
}

function buildEmptyTransactionForm(bankAccountId?: number) {
	return {
		bankAccountId: bankAccountId ? String(bankAccountId) : "",
		transactionDate: new Date().toISOString().slice(0, 10),
		transactionType: "Deposit",
		description: "",
		debitAmount: "0.00",
		creditAmount: "0.00",
		referenceNo: "",
		sourceDocumentType: "",
		sourceDocumentNo: "",
		existingJournalReference: "",
	} satisfies TransactionFormState
}

function buildEmptyTransferForm(fromBankAccountId?: number, toBankAccountId?: number) {
	return {
		fromBankAccountId: fromBankAccountId ? String(fromBankAccountId) : "",
		toBankAccountId: toBankAccountId ? String(toBankAccountId) : "",
		transactionDate: new Date().toISOString().slice(0, 10),
		amount: "0.00",
		description: "",
		referenceNo: "",
	} satisfies TransferFormState
}

function buildEmptyImportForm(bankAccountId?: number) {
	return {
		bankAccountId: bankAccountId ? String(bankAccountId) : "",
		fileName: "",
		csvContent: "",
	} satisfies StatementImportFormState
}

function EmptyRow({ colSpan, message }: { colSpan: number; message: string }) {
	return (
		<tr>
			<td colSpan={colSpan} className="text-muted-foreground px-4 py-6 text-center text-sm">
				{message}
			</td>
		</tr>
	)
}

function AccountFormPanel({
	form,
	setForm,
	currencyOptions,
	glAccountOptions,
}: {
	form: AccountFormState
	setForm: React.Dispatch<React.SetStateAction<AccountFormState>>
	currencyOptions: string[]
	glAccountOptions: Array<{ id: number; accountCode: string; title: string }>
}) {
	return (
		<div className="space-y-4">
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label>Account Code</Label>
					<Input
						value={form.accountCode}
						onChange={event => setForm(prev => ({ ...prev, accountCode: event.target.value }))}
						placeholder="BNK-001"
					/>
				</div>
				<div className="space-y-1.5">
					<Label>Account Name</Label>
					<Input
						value={form.accountName}
						onChange={event => setForm(prev => ({ ...prev, accountName: event.target.value }))}
						placeholder="Operating Account"
					/>
				</div>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label>Bank Name</Label>
					<Input
						value={form.bankName}
						onChange={event => setForm(prev => ({ ...prev, bankName: event.target.value }))}
						placeholder="Land Bank of the Philippines"
					/>
				</div>
				<div className="space-y-1.5">
					<Label>Account Number</Label>
					<Input
						value={form.accountNo}
						onChange={event => setForm(prev => ({ ...prev, accountNo: event.target.value }))}
						placeholder="1234-5678-90"
					/>
				</div>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label>Currency</Label>
					<Select
						value={form.currencyCode || NO_CURRENCY_VALUE}
						onValueChange={value =>
							setForm(prev => ({ ...prev, currencyCode: value ?? NO_CURRENCY_VALUE }))
						}
					>
						<SelectTrigger>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value={NO_CURRENCY_VALUE}>Not set</SelectItem>
							{currencyOptions.map(currencyCode => (
								<SelectItem key={currencyCode} value={currencyCode}>
									{currencyCode}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
				<div className="space-y-1.5">
					<Label>Cash GL Account</Label>
					<Select
						value={form.cashGlAccountId || NO_GL_ACCOUNT_VALUE}
						onValueChange={value =>
							setForm(prev => ({ ...prev, cashGlAccountId: value ?? NO_GL_ACCOUNT_VALUE }))
						}
					>
						<SelectTrigger>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value={NO_GL_ACCOUNT_VALUE}>Not mapped</SelectItem>
							{glAccountOptions.map(account => (
								<SelectItem key={account.id} value={String(account.id)}>
									{account.accountCode} — {account.title}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
					<p className="text-muted-foreground text-xs">
						Used to post bank movements to the general ledger.
					</p>
				</div>
			</div>

			<div className="grid gap-3 md:grid-cols-3">
				<div className="space-y-1.5">
					<Label>Opening Balance</Label>
					<Input
						type="number"
						step="0.01"
						value={form.openingBalance}
						onChange={event => setForm(prev => ({ ...prev, openingBalance: event.target.value }))}
						placeholder="0.00"
					/>
				</div>
				<div className="space-y-1.5">
					<Label>Current Balance</Label>
					<Input
						type="number"
						step="0.01"
						value={form.currentBalance}
						onChange={event => setForm(prev => ({ ...prev, currentBalance: event.target.value }))}
						placeholder="0.00"
					/>
				</div>
				<div className="space-y-1.5">
					<Label>Last Statement Date</Label>
					<Input
						type="date"
						value={form.lastStatementDate}
						onChange={event =>
							setForm(prev => ({ ...prev, lastStatementDate: event.target.value }))
						}
					/>
				</div>
			</div>

			<div className="space-y-1.5">
				<Label>Notes</Label>
				<Input
					value={form.notes}
					onChange={event => setForm(prev => ({ ...prev, notes: event.target.value }))}
					placeholder="Optional notes about this account"
				/>
			</div>
		</div>
	)
}

function TransactionFormPanel({
	form,
	setForm,
	bankAccounts,
}: {
	form: TransactionFormState
	setForm: React.Dispatch<React.SetStateAction<TransactionFormState>>
	bankAccounts: TreasuryBankAccount[]
}) {
	const linksPostedJournal =
		form.transactionType === "AP Payment" || form.transactionType === "AR Collection"
	const selectedAccount = bankAccounts.find(account => String(account.id) === form.bankAccountId)
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300">
				{linksPostedJournal
					? "Copy the posted journal reference from the voucher or receipt. Treasury will use the existing bank line."
					: "Provide a reference number when possible to identify the movement."}
			</div>
			<div className="space-y-1.5">
				<Label>Bank Account</Label>
				<Select
					value={form.bankAccountId}
					onValueChange={value => setForm(prev => ({ ...prev, bankAccountId: value ?? "" }))}
				>
					<SelectTrigger className="max-w-full">
						<SelectValue>
							{selectedAccount
								? `${selectedAccount.bankName} — ${selectedAccount.accountName}`
								: "Select a bank account"}
						</SelectValue>
					</SelectTrigger>
					<SelectContent>
						{bankAccounts.map(account => (
							<SelectItem key={account.id} value={String(account.id)}>
								{account.bankName} — {account.accountName}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label>Transaction Type</Label>
					<Select
						value={form.transactionType}
						onValueChange={value =>
							setForm(prev => ({
								...prev,
								transactionType: (value ?? "Deposit") as TreasuryTransactionType,
							}))
						}
					>
						<SelectTrigger>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{TRANSACTION_TYPES.map(type => (
								<SelectItem key={type} value={type}>
									{type}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
				<div className="space-y-1.5">
					<Label>Transaction Date</Label>
					<Input
						type="date"
						value={form.transactionDate}
						onChange={event => setForm(prev => ({ ...prev, transactionDate: event.target.value }))}
					/>
				</div>
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label>Debit</Label>
					<Input
						type="number"
						step="0.01"
						value={form.debitAmount}
						onChange={event => setForm(prev => ({ ...prev, debitAmount: event.target.value }))}
					/>
				</div>
				<div className="space-y-1.5">
					<Label>Credit</Label>
					<Input
						type="number"
						step="0.01"
						value={form.creditAmount}
						onChange={event => setForm(prev => ({ ...prev, creditAmount: event.target.value }))}
					/>
				</div>
			</div>
			<div className="space-y-1.5">
				<Label>Description</Label>
				<Input
					value={form.description}
					onChange={event => setForm(prev => ({ ...prev, description: event.target.value }))}
					placeholder="Describe the bank movement"
				/>
			</div>
			{linksPostedJournal && (
				<div className="space-y-1.5">
					<Label htmlFor="treasury-posted-journal">Posted journal reference</Label>
					<Input
						id="treasury-posted-journal"
						value={form.existingJournalReference}
						onChange={event =>
							setForm(prev => ({ ...prev, existingJournalReference: event.target.value }))
						}
						placeholder="JE-JB-00000001"
						maxLength={120}
					/>
				</div>
			)}
			<div className="grid gap-3 md:grid-cols-3">
				<div className="space-y-1.5">
					<Label>Reference No.</Label>
					<Input
						value={form.referenceNo}
						onChange={event => setForm(prev => ({ ...prev, referenceNo: event.target.value }))}
						placeholder="FR-2026-0001"
					/>
				</div>
				<div className="space-y-1.5">
					<Label>Source Document Type</Label>
					<Input
						value={form.sourceDocumentType}
						onChange={event =>
							setForm(prev => ({ ...prev, sourceDocumentType: event.target.value }))
						}
						placeholder="AP Voucher / AR Collection"
					/>
				</div>
				<div className="space-y-1.5">
					<Label>Source Document No.</Label>
					<Input
						value={form.sourceDocumentNo}
						onChange={event => setForm(prev => ({ ...prev, sourceDocumentNo: event.target.value }))}
						placeholder="APV-2026-0118"
					/>
				</div>
			</div>
		</div>
	)
}

function TransferFormPanel({
	form,
	setForm,
	bankAccounts,
}: {
	form: TransferFormState
	setForm: React.Dispatch<React.SetStateAction<TransferFormState>>
	bankAccounts: TreasuryBankAccount[]
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300">
				A transfer records two linked legs — a debit on the source account and a credit on the
				destination. Source and destination must be different.
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label>From Account</Label>
					<Select
						value={form.fromBankAccountId}
						onValueChange={value => setForm(prev => ({ ...prev, fromBankAccountId: value ?? "" }))}
					>
						<SelectTrigger>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{bankAccounts.map(account => (
								<SelectItem key={account.id} value={String(account.id)}>
									{account.bankName} — {account.accountName}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
				<div className="space-y-1.5">
					<Label>To Account</Label>
					<Select
						value={form.toBankAccountId}
						onValueChange={value => setForm(prev => ({ ...prev, toBankAccountId: value ?? "" }))}
					>
						<SelectTrigger>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{bankAccounts.map(account => (
								<SelectItem key={account.id} value={String(account.id)}>
									{account.bankName} — {account.accountName}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label>Transfer Date</Label>
					<Input
						type="date"
						value={form.transactionDate}
						onChange={event => setForm(prev => ({ ...prev, transactionDate: event.target.value }))}
					/>
				</div>
				<div className="space-y-1.5">
					<Label>Amount</Label>
					<Input
						type="number"
						step="0.01"
						value={form.amount}
						onChange={event => setForm(prev => ({ ...prev, amount: event.target.value }))}
						placeholder="0.00"
					/>
				</div>
			</div>
			<div className="space-y-1.5">
				<Label>Description</Label>
				<Input
					value={form.description}
					onChange={event => setForm(prev => ({ ...prev, description: event.target.value }))}
					placeholder="Reason for the transfer"
				/>
			</div>
			<div className="space-y-1.5">
				<Label>Reference No. (optional)</Label>
				<Input
					value={form.referenceNo}
					onChange={event => setForm(prev => ({ ...prev, referenceNo: event.target.value }))}
					placeholder="Auto-generated if left blank"
				/>
			</div>
		</div>
	)
}

function StatementImportPanel({
	form,
	setForm,
	bankAccounts,
	onReadFile,
}: {
	form: StatementImportFormState
	setForm: React.Dispatch<React.SetStateAction<StatementImportFormState>>
	bankAccounts: TreasuryBankAccount[]
	onReadFile: (file: File) => Promise<void>
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300">
				Upload a CSV with columns for <strong>date</strong>, <strong>description</strong>,
				<strong>debit</strong>, <strong>credit</strong>, and optionally <strong>reference</strong>.
			</div>
			<div className="space-y-1.5">
				<Label>Bank Account</Label>
				<Select
					value={form.bankAccountId}
					onValueChange={value => setForm(prev => ({ ...prev, bankAccountId: value ?? "" }))}
				>
					<SelectTrigger>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{bankAccounts.map(account => (
							<SelectItem key={account.id} value={String(account.id)}>
								{account.bankName} — {account.accountName}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>
			<div className="space-y-1.5">
				<Label>Statement CSV</Label>
				<Input
					type="file"
					accept=".csv,text/csv"
					onChange={async event => {
						const file = event.target.files?.[0]
						if (!file) return
						await onReadFile(file)
					}}
				/>
				<p className="text-muted-foreground text-xs">
					{form.fileName
						? `Loaded ${form.fileName}. Ready to import ${form.csvContent.length.toLocaleString()} characters of statement data.`
						: "No file selected yet."}
				</p>
			</div>
		</div>
	)
}

export default function TreasuryPage() {
	const { data: session, isPending: isSessionPending } = authClient.useSession()
	const router = useRouter()
	const searchParams = useSearchParams()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const canAccess = canAccessAnyCapability(currentRole, [TREASURY_CAPABILITY])

	const requestedTab = searchParams.get("tab")
	const activeTab: TreasuryTab =
		requestedTab === "bank-accounts" ||
		requestedTab === "transactions" ||
		requestedTab === "release-utilization"
			? requestedTab
			: "dashboard"
	function setActiveTab(tab: TreasuryTab) {
		const query = new URLSearchParams(searchParams.toString())
		if (tab === "dashboard") query.delete("tab")
		else query.set("tab", tab)
		router.replace(query.size ? `/accounting/treasury?${query}` : "/accounting/treasury", {
			scroll: false,
		})
	}
	const [accountModalOpen, setAccountModalOpen] = useState(false)
	const [transactionModalOpen, setTransactionModalOpen] = useState(false)
	const [transferModalOpen, setTransferModalOpen] = useState(false)
	const [importModalOpen, setImportModalOpen] = useState(false)
	const [ocrModalOpen, setOcrModalOpen] = useState(false)
	const [editingAccount, setEditingAccount] = useState<TreasuryBankAccount | null>(null)
	const [accountError, setAccountError] = useState<string | null>(null)
	const [transactionError, setTransactionError] = useState<string | null>(null)
	const [transferError, setTransferError] = useState<string | null>(null)
	const [importError, setImportError] = useState<string | null>(null)
	const [lastImportResult, setLastImportResult] = useState<TreasuryStatementImportResult | null>(
		null
	)

	useEffect(() => {
		if (searchParams.get("ocr") !== "1") return
		setOcrModalOpen(true)
		const query = new URLSearchParams(searchParams.toString())
		query.delete("ocr")
		router.replace(query.size ? `/accounting/treasury?${query}` : "/accounting/treasury", {
			scroll: false,
		})
	}, [router, searchParams])

	const [accountSearch, setAccountSearch] = useState("")
	const [accountStatusFilter, setAccountStatusFilter] = useState(ALL_FILTER_VALUE)
	const [transactionSearch, setTransactionSearch] = useState("")
	const [transactionBankFilter, setTransactionBankFilter] = useState(ALL_FILTER_VALUE)
	const [transactionReconciliationFilter, setTransactionReconciliationFilter] =
		useState(ALL_FILTER_VALUE)
	const [releaseSearch, setReleaseSearch] = useState("")
	const [releaseYearFilter, setReleaseYearFilter] = useState(ALL_FILTER_VALUE)

	const [accountsPage, setAccountsPage] = useState(1)
	const [transactionsPage, setTransactionsPage] = useState(1)
	const [releasePage, setReleasePage] = useState(1)
	const [accountsPageSize, setAccountsPageSize] = useState(10)
	const [transactionsPageSize, setTransactionsPageSize] = useState(10)
	const [releasePageSize, setReleasePageSize] = useState(10)

	const currenciesQuery = useGlCurrenciesQuery(undefined, true)
	const glChartAccountsQuery = useGlChartAccountsQuery(undefined, true)
	const bankAccountsQuery = useTreasuryBankAccountsQuery(undefined, true)
	const transactionsQuery = useTreasuryBankTransactionsQuery(undefined, true)
	const cashPositionQuery = useTreasuryCashPositionQuery(undefined, true)
	const releaseUtilizationQuery = useTreasuryReleaseUtilizationQuery(undefined, true)

	const createBankAccountMutation = useCreateTreasuryBankAccountMutation()
	const updateBankAccountMutation = useUpdateTreasuryBankAccountMutation()
	const deactivateBankAccountMutation = useDeactivateTreasuryBankAccountMutation()
	const createBankTransactionMutation = useCreateTreasuryBankTransactionMutation()
	const importStatementMutation = useImportTreasuryStatementMutation()
	const createTransferMutation = useCreateTreasuryTransferMutation()
	const reverseTransactionMutation = useReverseTreasuryTransactionMutation()
	const deleteTransactionMutation = useDeleteTreasuryTransactionMutation()

	const bankAccounts = bankAccountsQuery.data ?? []
	const activeBankAccounts = bankAccounts.filter(account => account.status === "Active")
	const defaultBankAccountId = activeBankAccounts[0]?.id
	const transactions = transactionsQuery.data ?? []
	const cashPosition = cashPositionQuery.data
	const releaseUtilization = releaseUtilizationQuery.data ?? []
	const currencyOptions = useMemo(
		() => currenciesQuery.data?.map(currency => currency.currencyCode) ?? ["PHP"],
		[currenciesQuery.data]
	)
	const defaultCurrency =
		currenciesQuery.data?.find(currency => currency.isBase)?.currencyCode ?? "PHP"
	const glAccountOptions = useMemo(
		() =>
			(glChartAccountsQuery.data ?? []).map(account => ({
				id: account.id,
				accountCode: account.accountCode,
				title: account.title,
			})),
		[glChartAccountsQuery.data]
	)

	const [accountForm, setAccountForm] = useState<AccountFormState>(() =>
		buildEmptyAccountForm(defaultCurrency)
	)
	const [transactionForm, setTransactionForm] = useState<TransactionFormState>(() =>
		buildEmptyTransactionForm()
	)
	const [transferForm, setTransferForm] = useState<TransferFormState>(() =>
		buildEmptyTransferForm()
	)
	const [importForm, setImportForm] = useState<StatementImportFormState>(() =>
		buildEmptyImportForm()
	)

	useEffect(() => {
		if (!accountModalOpen && !editingAccount) {
			setAccountForm(buildEmptyAccountForm(defaultCurrency))
		}
	}, [accountModalOpen, defaultCurrency, editingAccount])

	useEffect(() => {
		if (defaultBankAccountId === undefined) return
		if (!transactionForm.bankAccountId) {
			setTransactionForm(prev => ({ ...prev, bankAccountId: String(defaultBankAccountId) }))
		}
		if (!importForm.bankAccountId) {
			setImportForm(prev => ({ ...prev, bankAccountId: String(defaultBankAccountId) }))
		}
	}, [defaultBankAccountId, importForm.bankAccountId, transactionForm.bankAccountId])

	const pageError =
		bankAccountsQuery.error ??
		transactionsQuery.error ??
		cashPositionQuery.error ??
		releaseUtilizationQuery.error
	const isInitialLoading =
		(bankAccountsQuery.isLoading || transactionsQuery.isLoading || cashPositionQuery.isLoading) &&
		!cashPosition &&
		bankAccounts.length === 0 &&
		transactions.length === 0

	const summaryMetrics = useMemo(() => {
		const activeAccountCount =
			cashPosition?.activeAccountCount ??
			bankAccounts.filter(account => account.status === "Active").length
		const fallbackBankBalance = bankAccounts.reduce(
			(sum, account) => sum + Number(account.currentBalance),
			0
		)
		const totalBankBalance = cashPosition?.totalBankBalance ?? fallbackBankBalance.toFixed(2)
		const pendingReleaseAmount = cashPosition?.pendingReleaseAmount ?? "0.00"
		const availableBalance = cashPosition?.availableBalance ?? fallbackBankBalance.toFixed(2)

		return {
			activeAccounts: activeAccountCount,
			totalBankBalance: formatCurrency(totalBankBalance),
			pendingReleaseAmount: formatCurrency(pendingReleaseAmount),
			availableBalance: formatCurrency(availableBalance),
		}
	}, [bankAccounts, cashPosition])

	const bankAccountMetrics = useMemo(() => {
		const activeCount = bankAccounts.filter(account => account.status === "Active").length
		const inactiveCount = bankAccounts.length - activeCount
		const totalBalance = bankAccounts.reduce(
			(sum, account) => sum + Number(account.currentBalance),
			0
		)
		const latestStatementDate = bankAccounts
			.map(account => account.lastStatementDate)
			.filter((value): value is string => Boolean(value))
			.sort((left, right) => right.localeCompare(left))[0]

		return {
			activeCount,
			inactiveCount,
			totalBalance: formatCurrency(totalBalance),
			latestStatementDate: formatDate(latestStatementDate),
		}
	}, [bankAccounts])

	const transactionMetrics = useMemo(() => {
		const totalDebits = transactions.reduce(
			(sum, transaction) => sum + Number(transaction.debitAmount),
			0
		)
		const totalCredits = transactions.reduce(
			(sum, transaction) => sum + Number(transaction.creditAmount),
			0
		)
		const matchedCount = transactions.filter(transaction => transaction.glAccountId).length
		return {
			totalTransactions: transactions.length,
			totalDebits: formatCurrency(totalDebits),
			totalCredits: formatCurrency(totalCredits),
			matchRate:
				transactions.length > 0
					? formatPercentage((matchedCount / transactions.length) * 100)
					: "0.00%",
		}
	}, [transactions])

	const releaseMetrics = useMemo(() => {
		const releasedAmount = releaseUtilization.reduce(
			(sum, row) => sum + Number(row.releasedAmount),
			0
		)
		const utilizedAmount = releaseUtilization.reduce(
			(sum, row) => sum + Number(row.utilizedAmount),
			0
		)
		return {
			trackedRows: releaseUtilization.length,
			releasedAmount: formatCurrency(releasedAmount),
			utilizedAmount: formatCurrency(utilizedAmount),
			availableAmount: formatCurrency(releasedAmount - utilizedAmount),
		}
	}, [releaseUtilization])

	const filteredAccounts = useMemo(() => {
		const search = accountSearch.trim().toLowerCase()
		return bankAccounts.filter(account => {
			if (accountStatusFilter !== ALL_FILTER_VALUE && account.status !== accountStatusFilter) {
				return false
			}
			if (!search) return true
			return [account.accountName, account.bankName, account.accountNo, account.currencyCode ?? ""]
				.join(" ")
				.toLowerCase()
				.includes(search)
		})
	}, [accountSearch, accountStatusFilter, bankAccounts])

	const filteredTransactions = useMemo(() => {
		const search = transactionSearch.trim().toLowerCase()
		return transactions.filter(transaction => {
			if (
				transactionBankFilter !== ALL_FILTER_VALUE &&
				String(transaction.bankAccountId) !== transactionBankFilter
			) {
				return false
			}
			if (transactionReconciliationFilter === "reconciled" && !transaction.isReconciled) {
				return false
			}
			if (transactionReconciliationFilter === "unreconciled" && transaction.isReconciled) {
				return false
			}
			if (!search) return true
			return [
				transaction.bankAccountName,
				transaction.bankName,
				transaction.description,
				transaction.referenceNo ?? "",
				transaction.glAccountCode ?? "",
				transaction.glAccountTitle ?? "",
			]
				.join(" ")
				.toLowerCase()
				.includes(search)
		})
	}, [transactionBankFilter, transactionReconciliationFilter, transactionSearch, transactions])

	const releaseYears = useMemo(
		() =>
			Array.from(new Set(releaseUtilization.map(row => row.fiscalYear))).sort((left, right) =>
				right.localeCompare(left)
			),
		[releaseUtilization]
	)
	const filteredReleaseRows = useMemo(() => {
		const search = releaseSearch.trim().toLowerCase()
		return releaseUtilization.filter(row => {
			if (releaseYearFilter !== ALL_FILTER_VALUE && row.fiscalYear !== releaseYearFilter) {
				return false
			}
			if (!search) return true
			return [
				row.fundReleaseReference,
				row.fundReleaseTitle,
				row.departmentName,
				row.fundSource,
				row.releaseStatus,
			]
				.join(" ")
				.toLowerCase()
				.includes(search)
		})
	}, [releaseSearch, releaseUtilization, releaseYearFilter])

	const accountsTotalPages = Math.max(1, Math.ceil(filteredAccounts.length / accountsPageSize))
	const transactionsTotalPages = Math.max(
		1,
		Math.ceil(filteredTransactions.length / transactionsPageSize)
	)
	const releaseTotalPages = Math.max(1, Math.ceil(filteredReleaseRows.length / releasePageSize))
	const safeAccountsPage = Math.min(accountsPage, accountsTotalPages)
	const safeTransactionsPage = Math.min(transactionsPage, transactionsTotalPages)
	const safeReleasePage = Math.min(releasePage, releaseTotalPages)

	const paginatedAccounts = useMemo(() => {
		const start = (safeAccountsPage - 1) * accountsPageSize
		return filteredAccounts.slice(start, start + accountsPageSize)
	}, [accountsPageSize, filteredAccounts, safeAccountsPage])
	const paginatedTransactions = useMemo(() => {
		const start = (safeTransactionsPage - 1) * transactionsPageSize
		return filteredTransactions.slice(start, start + transactionsPageSize)
	}, [filteredTransactions, safeTransactionsPage, transactionsPageSize])
	const paginatedReleaseRows = useMemo(() => {
		const start = (safeReleasePage - 1) * releasePageSize
		return filteredReleaseRows.slice(start, start + releasePageSize)
	}, [filteredReleaseRows, releasePageSize, safeReleasePage])

	const dashboardReleaseRows = useMemo(() => filteredReleaseRows.slice(0, 5), [filteredReleaseRows])
	const dashboardTransactions = useMemo(
		() => filteredTransactions.slice(0, 5),
		[filteredTransactions]
	)

	function openCreateAccountModal() {
		setEditingAccount(null)
		setAccountError(null)
		setAccountForm(buildEmptyAccountForm(defaultCurrency))
		setAccountModalOpen(true)
	}

	function openEditAccountModal(account: TreasuryBankAccount) {
		setEditingAccount(account)
		setAccountError(null)
		setAccountForm(mapAccountToForm(account))
		setAccountModalOpen(true)
	}

	function openTransactionModal() {
		setTransactionError(null)
		setTransactionForm(buildEmptyTransactionForm(defaultBankAccountId))
		setTransactionModalOpen(true)
	}

	function openImportModal() {
		setImportError(null)
		setImportForm(buildEmptyImportForm(defaultBankAccountId))
		setImportModalOpen(true)
	}

	function applyOcrResult(result: SourceDocumentOcrResult) {
		const escapeCsv = (value: string) => `"${value.replace(/"/g, '""')}"`
		const csvContent = result.tables
			.flatMap(table => [table.headers, ...table.rows])
			.filter(row => row.some(Boolean))
			.map(row => row.map(escapeCsv).join(","))
			.join("\n")
		setImportError(null)
		setImportForm({
			...buildEmptyImportForm(bankAccounts[0]?.id),
			fileName: `${result.sourceFile.name.replace(/\.[^.]+$/, "")}-ocr.csv`,
			csvContent,
		})
		setImportModalOpen(true)
	}

	async function handleSaveAccount() {
		if (
			!accountForm.accountName.trim() ||
			!accountForm.bankName.trim() ||
			!accountForm.accountNo.trim()
		) {
			setAccountError("Account name, bank name, and account number are required.")
			return
		}

		try {
			setAccountError(null)
			const payload = {
				accountCode: accountForm.accountCode.trim() || undefined,
				accountName: accountForm.accountName.trim(),
				bankName: accountForm.bankName.trim(),
				accountNo: accountForm.accountNo.trim(),
				currencyCode:
					accountForm.currencyCode && accountForm.currencyCode !== NO_CURRENCY_VALUE
						? accountForm.currencyCode
						: undefined,
				cashGlAccountId:
					accountForm.cashGlAccountId && accountForm.cashGlAccountId !== NO_GL_ACCOUNT_VALUE
						? Number(accountForm.cashGlAccountId)
						: undefined,
				openingBalance: accountForm.openingBalance || "0.00",
				currentBalance: accountForm.currentBalance || "0.00",
				lastStatementDate: accountForm.lastStatementDate || undefined,
				notes: accountForm.notes.trim() || undefined,
			}
			if (editingAccount) {
				await updateBankAccountMutation.mutateAsync({ id: editingAccount.id, ...payload })
				toast.success(`Updated ${editingAccount.accountName}.`)
			} else {
				await createBankAccountMutation.mutateAsync(payload)
				toast.success("Treasury bank account created.")
			}
			setAccountModalOpen(false)
		} catch (error) {
			setAccountError(getErrorMessage(error, "Unable to save the bank account."))
		}
	}

	async function handleDeactivateAccount(account: TreasuryBankAccount) {
		if (!window.confirm(`Deactivate ${account.accountName}?`)) return

		try {
			await deactivateBankAccountMutation.mutateAsync({ id: account.id })
			toast.success(`${account.accountName} has been deactivated.`)
		} catch (error) {
			toast.error(getErrorMessage(error, "Unable to deactivate the bank account."))
		}
	}

	async function handleSaveTransaction() {
		if (!transactionForm.bankAccountId) {
			setTransactionError("Select the bank account for this movement.")
			return
		}
		if (!transactionForm.description.trim()) {
			setTransactionError("Describe the bank movement before saving.")
			return
		}
		const debitAmount = Number(transactionForm.debitAmount || 0)
		const creditAmount = Number(transactionForm.creditAmount || 0)
		const linksPostedJournal =
			transactionForm.transactionType === "AP Payment" ||
			transactionForm.transactionType === "AR Collection"
		if (linksPostedJournal && !transactionForm.existingJournalReference.trim()) {
			setTransactionError("Enter the posted AP voucher or AR collection journal reference.")
			return
		}
		if ((!debitAmount && !creditAmount) || (debitAmount > 0 && creditAmount > 0)) {
			setTransactionError("Provide either a debit or credit amount, not both.")
			return
		}

		try {
			setTransactionError(null)
			await createBankTransactionMutation.mutateAsync({
				bankAccountId: Number(transactionForm.bankAccountId),
				transactionDate: transactionForm.transactionDate,
				transactionType: transactionForm.transactionType,
				description: transactionForm.description.trim(),
				debitAmount: transactionForm.debitAmount || "0.00",
				creditAmount: transactionForm.creditAmount || "0.00",
				referenceNo: transactionForm.referenceNo.trim() || undefined,
				sourceDocumentType: transactionForm.sourceDocumentType.trim() || undefined,
				sourceDocumentNo: transactionForm.sourceDocumentNo.trim() || undefined,
				existingJournalReference: linksPostedJournal
					? transactionForm.existingJournalReference.trim()
					: undefined,
			})
			toast.success("Treasury transaction recorded.")
			setTransactionModalOpen(false)
		} catch (error) {
			setTransactionError(getErrorMessage(error, "Unable to record the transaction."))
		}
	}

	function exportBankReport(asPdf: boolean) {
		const columns = [
			"Date",
			"Bank account",
			"Type",
			"Reference",
			"Source document",
			"Debit",
			"Credit",
			"Currency",
			"Status",
		]
		const rows = filteredTransactions.map(row => [
			row.transactionDate,
			`${row.bankName} / ${row.bankAccountName}`,
			row.transactionType,
			row.referenceNo,
			row.sourceDocumentNo,
			Number(row.debitAmount),
			Number(row.creditAmount),
			row.currencyCode,
			row.isReconciled ? "Reconciled" : row.status,
		])
		if (!asPdf) return downloadAccountingCsv("bank-transaction-report", columns, rows)
		void downloadAccountingPdf({
			fileName: "bank-transaction-report",
			title: "Bank Transaction Report",
			columns,
			rows,
		}).catch(error =>
			toast.error(getErrorMessage(error, "Unable to download the bank transaction report."))
		)
	}

	function openTransferModal() {
		setTransferError(null)
		const activeAccounts = bankAccounts.filter(account => account.status === "Active")
		setTransferForm(buildEmptyTransferForm(activeAccounts[0]?.id, activeAccounts[1]?.id))
		setTransferModalOpen(true)
	}

	async function handleSaveTransfer() {
		if (!transferForm.fromBankAccountId || !transferForm.toBankAccountId) {
			setTransferError("Select both the source and destination accounts.")
			return
		}
		if (transferForm.fromBankAccountId === transferForm.toBankAccountId) {
			setTransferError("Source and destination accounts must be different.")
			return
		}
		if (Number(transferForm.amount || 0) <= 0) {
			setTransferError("Transfer amount must be greater than zero.")
			return
		}
		if (!transferForm.description.trim()) {
			setTransferError("Describe the transfer before saving.")
			return
		}

		try {
			setTransferError(null)
			await createTransferMutation.mutateAsync({
				fromBankAccountId: Number(transferForm.fromBankAccountId),
				toBankAccountId: Number(transferForm.toBankAccountId),
				transactionDate: transferForm.transactionDate,
				amount: Number(transferForm.amount).toFixed(2),
				description: transferForm.description.trim(),
				referenceNo: transferForm.referenceNo.trim() || undefined,
			})
			toast.success("Treasury transfer recorded.")
			setTransferModalOpen(false)
		} catch (error) {
			setTransferError(getErrorMessage(error, "Unable to record the transfer."))
		}
	}

	async function handleReverseTransaction(transaction: TreasuryBankTransaction) {
		if (transaction.status === "Reversed") {
			toast.error("This transaction has already been reversed.")
			return
		}
		const reason = window.prompt(`Reason for reversing ${transaction.description}?`)
		if (!reason || !reason.trim()) return

		try {
			await reverseTransactionMutation.mutateAsync({ id: transaction.id, reason: reason.trim() })
			toast.success("Transaction reversed.")
		} catch (error) {
			toast.error(getErrorMessage(error, "Unable to reverse the transaction."))
		}
	}

	async function handleDeleteTransaction(transaction: TreasuryBankTransaction) {
		if (!window.confirm(`Delete transaction "${transaction.description}"?`)) return

		try {
			await deleteTransactionMutation.mutateAsync({ id: transaction.id })
			toast.success("Transaction deleted.")
		} catch (error) {
			toast.error(getErrorMessage(error, "Unable to delete the transaction."))
		}
	}

	async function handleReadStatementFile(file: File) {
		try {
			const csvContent = await file.text()
			setImportForm(prev => ({ ...prev, fileName: file.name, csvContent }))
			setImportError(null)
		} catch (error) {
			setImportError(getErrorMessage(error, "Unable to read the selected file."))
		}
	}

	async function handleImportStatement() {
		if (!importForm.bankAccountId) {
			setImportError("Select the bank account that owns the statement.")
			return
		}
		if (!importForm.fileName || !importForm.csvContent) {
			setImportError("Choose a CSV statement file before importing.")
			return
		}

		try {
			setImportError(null)
			const result = await importStatementMutation.mutateAsync({
				bankAccountId: Number(importForm.bankAccountId),
				fileName: importForm.fileName,
				csvContent: importForm.csvContent,
			})
			setLastImportResult(result)
			toast.success(
				`Imported ${result.importedCount} statement row${result.importedCount === 1 ? "" : "s"} from ${result.fileName}.`
			)
			setImportModalOpen(false)
			setActiveTab("transactions")
		} catch (error) {
			setImportError(getErrorMessage(error, "Unable to import the statement."))
		}
	}

	if (isSessionPending || isInitialLoading) {
		return (
			<PsmsModulePage
				title="Treasury"
				description="Manage cash position, bank balances, and statement imports for finance treasury operations."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	// Restrict Treasury to the Super Administrator role. Only roles that hold the
	// treasury capability may view the page or create bank accounts/transactions.
	if (!canAccess) {
		return (
			<PsmsModulePage
				title="Treasury"
				description="Manage cash position, bank accounts, bank movements, and release utilization from one treasury workspace."
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Treasury"
			description="Manage cash position, bank accounts, bank movements, and release utilization from one treasury workspace."
			headerChildren={
				<div className="flex flex-wrap gap-2">
					<Button variant="outline" onClick={openCreateAccountModal}>
						Add Bank Account
					</Button>
					<Button
						variant="outline"
						onClick={openTransactionModal}
						disabled={bankAccounts.length === 0}
					>
						Record Transaction
					</Button>
					<Button
						variant="outline"
						onClick={openTransferModal}
						disabled={bankAccounts.filter(account => account.status === "Active").length < 2}
					>
						Record Transfer
					</Button>
					<Button variant="outline" onClick={openImportModal} disabled={bankAccounts.length === 0}>
						Import Bank Movements
					</Button>
					<Button nativeButton={false} render={<Link href="/accounting/reconciliation" />}>
						Reconcile Bank Statement
					</Button>
				</div>
			}
		>
			<div className="space-y-5">
				{pageError ? (
					<div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
						{getErrorMessage(pageError, "Unable to load Treasury data.")}
					</div>
				) : null}

				<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
					<ModuleMetricCard label="Active Bank Accounts" value={summaryMetrics.activeAccounts} />
					<ModuleMetricCard label="Total Bank Balance" value={summaryMetrics.totalBankBalance} />
					<ModuleMetricCard label="Pending Releases" value={summaryMetrics.pendingReleaseAmount} />
					<ModuleMetricCard label="Available Balance" value={summaryMetrics.availableBalance} />
				</div>

				<Tabs value={activeTab} onValueChange={value => setActiveTab(value as TreasuryTab)}>
					<TabsList className="border-border/70 bg-muted/30 flex h-auto flex-wrap gap-1 rounded-xl border p-1.5">
						<TabsTrigger value="dashboard">Dashboard</TabsTrigger>
						<TabsTrigger value="bank-accounts">Bank Accounts</TabsTrigger>
						<TabsTrigger value="transactions">Transactions</TabsTrigger>
						<TabsTrigger value="release-utilization">Release Utilization</TabsTrigger>
					</TabsList>

					<TabsContent value="dashboard" className="space-y-4 pt-3">
						<div className="grid gap-4 xl:grid-cols-2">
							<div className="bg-card rounded-xl border p-4">
								<div className="mb-3">
									<h3 className="text-base font-semibold">Current Bank Positions</h3>
									<p className="text-muted-foreground mt-1 text-sm">
										Latest active accounts and their most recent statement dates.
									</p>
								</div>
								<RecordTableViewport
									appearance="source-document"
									sizing="natural"
									label="Current bank positions"
								>
									<table className="w-full min-w-160 border-collapse text-sm">
										<thead>
											<tr className="text-left">
												<th className="px-4 py-3 wrap-normal">Bank</th>
												<th className="px-4 py-3 wrap-normal">Account</th>
												<th className="px-4 py-3 text-right wrap-normal">Balance</th>
												<th className="px-4 py-3 wrap-normal">Last Statement</th>
											</tr>
										</thead>
										<tbody>
											{(cashPosition?.accounts ?? []).length === 0 ? (
												<EmptyRow colSpan={4} message="No active bank accounts yet." />
											) : (
												(cashPosition?.accounts ?? []).map(account => (
													<tr key={account.bankAccountId} className="border-t">
														<td className="px-4 py-3 font-medium">{account.bankName}</td>
														<td className="px-4 py-3">{account.accountName}</td>
														<td className="px-4 py-3 text-right font-semibold whitespace-nowrap tabular-nums">
															{formatCurrency(account.currentBalance)}
														</td>
														<td className="px-4 py-3">{formatDate(account.lastStatementDate)}</td>
													</tr>
												))
											)}
										</tbody>
									</table>
								</RecordTableViewport>
							</div>

							<div className="bg-card rounded-xl border p-4">
								<div className="mb-3">
									<h3 className="text-base font-semibold">Top Release Watchlist</h3>
									<p className="text-muted-foreground mt-1 text-sm">
										Fund releases with their latest utilization snapshot.
									</p>
								</div>
								<RecordTableViewport
									appearance="source-document"
									sizing="natural"
									label="Top release watchlist"
								>
									<table className="w-full min-w-160 border-collapse text-sm">
										<thead>
											<tr className="text-left">
												<th className="px-4 py-3 wrap-normal">Release Ref</th>
												<th className="px-4 py-3 wrap-normal">Fund Source</th>
												<th className="px-4 py-3 text-right wrap-normal">Released</th>
												<th className="px-4 py-3 text-right wrap-normal">Utilized</th>
												<th className="px-4 py-3 text-right wrap-normal">Rate</th>
											</tr>
										</thead>
										<tbody>
											{dashboardReleaseRows.length === 0 ? (
												<EmptyRow colSpan={5} message="No release-utilization data yet." />
											) : (
												dashboardReleaseRows.map(row => (
													<tr
														key={`${row.fundReleaseReference}-${row.fundSource}`}
														className="border-t"
													>
														<td className="px-4 py-3 font-medium">{row.fundReleaseReference}</td>
														<td className="px-4 py-3">{row.fundSource}</td>
														<td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
															{formatCurrency(row.releasedAmount)}
														</td>
														<td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
															{formatCurrency(row.utilizedAmount)}
														</td>
														<td className="px-4 py-3 text-right font-semibold whitespace-nowrap tabular-nums">
															{formatPercentage(row.utilizationRate)}
														</td>
													</tr>
												))
											)}
										</tbody>
									</table>
								</RecordTableViewport>
							</div>
						</div>

						<div className="bg-card rounded-xl border p-4">
							<div className="mb-3">
								<h3 className="text-base font-semibold">Recent Bank Movements</h3>
								<p className="text-muted-foreground mt-1 text-sm">
									Most recent treasury transactions across all tracked bank accounts.
								</p>
							</div>
							<RecordTableViewport
								appearance="source-document"
								sizing="natural"
								label="Recent bank movements"
							>
								<table className="w-full min-w-190 border-collapse text-sm">
									<thead>
										<tr className="text-left">
											<th className="px-4 py-3 wrap-normal">Date</th>
											<th className="px-4 py-3 wrap-normal">Account</th>
											<th className="px-4 py-3 wrap-normal">Description</th>
											<th className="px-4 py-3 text-right wrap-normal">Debit</th>
											<th className="px-4 py-3 text-right wrap-normal">Credit</th>
											<th className="px-4 py-3 wrap-normal">GL Match</th>
										</tr>
									</thead>
									<tbody>
										{dashboardTransactions.length === 0 ? (
											<EmptyRow colSpan={6} message="No bank transactions recorded yet." />
										) : (
											dashboardTransactions.map(transaction => (
												<tr key={transaction.id} className="border-t">
													<td className="px-4 py-3">{formatDate(transaction.transactionDate)}</td>
													<td className="px-4 py-3 font-medium">{transaction.bankAccountName}</td>
													<td className="px-4 py-3">{transaction.description}</td>
													<td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
														{formatCurrency(transaction.debitAmount)}
													</td>
													<td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
														{formatCurrency(transaction.creditAmount)}
													</td>
													<td className="px-4 py-3">
														{transaction.glAccountCode ? (
															<span className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
																{transaction.glAccountCode}
															</span>
														) : (
															<span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
																Unmatched
															</span>
														)}
													</td>
												</tr>
											))
										)}
									</tbody>
								</table>
							</RecordTableViewport>
						</div>
					</TabsContent>

					<TabsContent value="bank-accounts" className="space-y-4 pt-3">
						<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
							<ModuleMetricCard label="Tracked Accounts" value={bankAccounts.length} />
							<ModuleMetricCard label="Active" value={bankAccountMetrics.activeCount} />
							<ModuleMetricCard label="Inactive" value={bankAccountMetrics.inactiveCount} />
							<ModuleMetricCard label="Combined Balance" value={bankAccountMetrics.totalBalance} />
						</div>
						<div className="bg-card rounded-xl border p-4">
							<ModuleSearchFilterRow>
								<Input
									value={accountSearch}
									onChange={event => {
										setAccountSearch(event.target.value)
										setAccountsPage(1)
									}}
									placeholder="Search bank accounts"
									className="md:col-span-2"
								/>
								<Select
									value={accountStatusFilter}
									onValueChange={value => {
										setAccountStatusFilter(value ?? ALL_FILTER_VALUE)
										setAccountsPage(1)
									}}
								>
									<SelectTrigger>
										<SelectValue>
											{accountStatusFilter === ALL_FILTER_VALUE
												? "All statuses"
												: accountStatusFilter}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										<SelectItem value={ALL_FILTER_VALUE}>All statuses</SelectItem>
										<SelectItem value="Active">Active</SelectItem>
										<SelectItem value="Inactive">Inactive</SelectItem>
									</SelectContent>
								</Select>
								<Button onClick={openCreateAccountModal}>New Account</Button>
							</ModuleSearchFilterRow>

							<RecordTableViewport
								appearance="source-document"
								sizing="natural"
								label="Bank accounts"
								className="mt-5"
							>
								<table className="w-full min-w-215 border-collapse text-sm">
									<thead>
										<tr className="text-left">
											<th className="px-4 py-3 wrap-normal">Bank</th>
											<th className="px-4 py-3 wrap-normal">Account</th>
											<th className="px-4 py-3 wrap-normal">Account No.</th>
											<th className="px-4 py-3 wrap-normal">Currency</th>
											<th className="px-4 py-3 text-right wrap-normal">Balance</th>
											<th className="px-4 py-3 wrap-normal">Last Statement</th>
											<th className="px-4 py-3 wrap-normal">Status</th>
											<th className="px-4 py-3 text-right wrap-normal">Actions</th>
										</tr>
									</thead>
									<tbody>
										{paginatedAccounts.length === 0 ? (
											<EmptyRow colSpan={8} message="No bank accounts match the current filters." />
										) : (
											paginatedAccounts.map(account => (
												<tr key={account.id} className="border-t">
													<td className="px-4 py-3 font-medium">{account.bankName}</td>
													<td className="px-4 py-3">{account.accountName}</td>
													<td className="px-4 py-3 font-mono text-xs">{account.accountNo}</td>
													<td className="px-4 py-3">{account.currencyCode ?? "—"}</td>
													<td className="px-4 py-3 text-right font-semibold whitespace-nowrap tabular-nums">
														{formatCurrency(account.currentBalance)}
													</td>
													<td className="px-4 py-3">{formatDate(account.lastStatementDate)}</td>
													<td className="px-4 py-3">
														<span
															className={`rounded-full px-2 py-1 text-xs font-semibold whitespace-nowrap ${getStatusBadgeClass(account.status)}`}
														>
															{account.status}
														</span>
													</td>
													<td className="px-4 py-3 text-right">
														<div className="flex justify-end">
															<DataTableRowActions
																row={account}
																onEdit={openEditAccountModal}
																customActions={
																	account.status === "Active"
																		? [
																				{
																					label: "Deactivate",
																					onClick: handleDeactivateAccount,
																				},
																			]
																		: []
																}
															/>
														</div>
													</td>
												</tr>
											))
										)}
									</tbody>
								</table>
							</RecordTableViewport>

							<ModulePagination
								page={safeAccountsPage}
								totalPages={accountsTotalPages}
								totalItems={filteredAccounts.length}
								onPageChange={setAccountsPage}
								pageSize={accountsPageSize}
								onPageSizeChange={size => {
									setAccountsPageSize(size)
									setAccountsPage(1)
								}}
							/>
						</div>
					</TabsContent>

					<TabsContent value="transactions" className="space-y-4 pt-3">
						<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
							<ModuleMetricCard
								label="Tracked Transactions"
								value={transactionMetrics.totalTransactions}
							/>
							<ModuleMetricCard label="Total Debits" value={transactionMetrics.totalDebits} />
							<ModuleMetricCard label="Total Credits" value={transactionMetrics.totalCredits} />
							<ModuleMetricCard label="GL Match Rate" value={transactionMetrics.matchRate} />
						</div>

						{lastImportResult ? (
							<div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300">
								Imported <strong>{lastImportResult.importedCount}</strong> row(s) from
								<strong>{lastImportResult.fileName}</strong>. Skipped{" "}
								{lastImportResult.skippedCount}
								row(s), matched {lastImportResult.matchedGlCount} to GL accounts, and last touched{" "}
								{formatDate(lastImportResult.latestTransactionDate)}.
							</div>
						) : null}

						<div className="bg-card rounded-xl border p-4">
							<ModuleSearchFilterRow>
								<Input
									value={transactionSearch}
									onChange={event => {
										setTransactionSearch(event.target.value)
										setTransactionsPage(1)
									}}
									placeholder="Search transactions"
									className="md:col-span-2"
								/>
								<Select
									value={transactionBankFilter}
									onValueChange={value => {
										setTransactionBankFilter(value ?? ALL_FILTER_VALUE)
										setTransactionsPage(1)
									}}
								>
									<SelectTrigger>
										<SelectValue>
											{bankAccounts.find(account => String(account.id) === transactionBankFilter)
												?.accountName ?? "All bank accounts"}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										<SelectItem value={ALL_FILTER_VALUE}>All bank accounts</SelectItem>
										{bankAccounts.map(account => (
											<SelectItem key={account.id} value={String(account.id)}>
												{account.bankName} — {account.accountName}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
								<Select
									value={transactionReconciliationFilter}
									items={{
										[ALL_FILTER_VALUE]: "All transactions",
										reconciled: "Reconciled",
										unreconciled: "Unreconciled",
									}}
									onValueChange={value => {
										setTransactionReconciliationFilter(value ?? ALL_FILTER_VALUE)
										setTransactionsPage(1)
									}}
								>
									<SelectTrigger>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value={ALL_FILTER_VALUE}>All transactions</SelectItem>
										<SelectItem value="reconciled">Reconciled</SelectItem>
										<SelectItem value="unreconciled">Unreconciled</SelectItem>
									</SelectContent>
								</Select>
							</ModuleSearchFilterRow>

							<div className="flex flex-wrap gap-2">
								<Button
									variant="outline"
									size="sm"
									disabled={!filteredTransactions.length}
									onClick={() => exportBankReport(false)}
								>
									Bank Report CSV
								</Button>
								<Button
									variant="outline"
									size="sm"
									disabled={!filteredTransactions.length}
									onClick={() => exportBankReport(true)}
								>
									Bank Report PDF
								</Button>
							</div>
							<RecordTableViewport
								appearance="source-document"
								sizing="natural"
								label="Bank transactions"
								className="mt-5"
							>
								<table className="w-full min-w-270 border-collapse text-sm">
									<thead>
										<tr className="text-left">
											<th className="px-4 py-3 wrap-normal">Date</th>
											<th className="px-4 py-3 wrap-normal">Bank Account</th>
											<th className="px-4 py-3 wrap-normal">Type</th>
											<th className="px-4 py-3 wrap-normal">Description</th>
											<th className="px-4 py-3 text-right wrap-normal whitespace-nowrap">Debit</th>
											<th className="px-4 py-3 text-right wrap-normal whitespace-nowrap">Credit</th>
											<th className="px-4 py-3 wrap-normal whitespace-nowrap">Reference</th>
											<th className="px-4 py-3 wrap-normal">GL Mapping</th>
											<th className="px-4 py-3 wrap-normal">Status</th>
											<th className="px-4 py-3 text-right wrap-normal whitespace-nowrap">
												Actions
											</th>
										</tr>
									</thead>
									<tbody>
										{paginatedTransactions.length === 0 ? (
											<EmptyRow colSpan={10} message="No transactions match the current filters." />
										) : (
											paginatedTransactions.map(transaction => (
												<tr key={transaction.id} className="border-t">
													<td className="px-4 py-3">{formatDate(transaction.transactionDate)}</td>
													<td className="px-4 py-3">
														<div className="font-medium">{transaction.bankAccountName}</div>
														<div className="text-muted-foreground text-xs">
															{transaction.bankName}
														</div>
													</td>
													<td className="px-4 py-3">{transaction.transactionType}</td>
													<td className="px-4 py-3">{transaction.description}</td>
													<td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
														{formatCurrency(transaction.debitAmount)}
													</td>
													<td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
														{formatCurrency(transaction.creditAmount)}
													</td>
													<td className="px-4 py-3 font-mono text-xs whitespace-nowrap">
														{transaction.referenceNo ?? "—"}
													</td>
													<td className="px-4 py-3">
														{transaction.glAccountCode ? (
															<div>
																<div className="font-semibold">{transaction.glAccountCode}</div>
																<div className="text-muted-foreground text-xs">
																	{transaction.glAccountTitle}
																</div>
															</div>
														) : (
															<span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
																Awaiting match
															</span>
														)}
													</td>
													<td className="px-4 py-3">
														<div className="flex flex-col gap-1">
															<span
																className={`w-fit rounded-full px-2 py-1 text-xs font-semibold whitespace-nowrap ${getStatusBadgeClass(
																	transaction.status === "Reversed" ? "Inactive" : "Active"
																)}`}
															>
																{transaction.status}
															</span>
															<span
																className={`w-fit rounded-full px-2 py-1 text-xs font-semibold whitespace-nowrap ${getStatusBadgeClass(
																	transaction.isReconciled ? "Reconciled" : "For Review"
																)}`}
															>
																{transaction.isReconciled ? "Reconciled" : "For Review"}
															</span>
														</div>
													</td>
													<td className="px-4 py-3 text-right">
														<div className="flex justify-end">
															<DataTableRowActions
																row={transaction}
																customActions={[
																	...(transaction.sourceDocumentType === "Linked AP Payment" &&
																	transaction.sourceDocumentNo
																		? [
																				{
																					label: "Open Supplier Voucher",
																					onClick: (row: TreasuryBankTransaction) =>
																						router.push(
																							`/accounting/payments?voucher=${encodeURIComponent(row.sourceDocumentNo!)}`
																						),
																				},
																			]
																		: []),
																	...(transaction.sourceDocumentType === "Linked AR Collection" &&
																	transaction.sourceDocumentNo
																		? [
																				{
																					label: "Find Customer Receipt",
																					onClick: (row: TreasuryBankTransaction) =>
																						router.push(
																							`/accounting/receipts?search=${encodeURIComponent(row.sourceDocumentNo!)}`
																						),
																				},
																			]
																		: []),
																	...(transaction.status === "Posted" &&
																	!transaction.reversalOfId &&
																	!transaction.sourceDocumentType?.startsWith("Linked ")
																		? [
																				{
																					label: "Reverse",
																					onClick: (target: TreasuryBankTransaction) =>
																						void handleReverseTransaction(target),
																				},
																			]
																		: []),
																	...(!transaction.isReconciled &&
																	!(transaction.status === "Posted" && transaction.journalEntryId)
																		? [
																				{
																					label: "Delete",
																					onClick: (target: TreasuryBankTransaction) =>
																						void handleDeleteTransaction(target),
																				},
																			]
																		: []),
																]}
															/>
														</div>
													</td>
												</tr>
											))
										)}
									</tbody>
								</table>
							</RecordTableViewport>

							<ModulePagination
								page={safeTransactionsPage}
								totalPages={transactionsTotalPages}
								totalItems={filteredTransactions.length}
								onPageChange={setTransactionsPage}
								pageSize={transactionsPageSize}
								onPageSizeChange={size => {
									setTransactionsPageSize(size)
									setTransactionsPage(1)
								}}
							/>
						</div>
					</TabsContent>

					<TabsContent value="release-utilization" className="space-y-4 pt-3">
						<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
							<ModuleMetricCard
								label="Tracked Release Buckets"
								value={releaseMetrics.trackedRows}
							/>
							<ModuleMetricCard label="Released Amount" value={releaseMetrics.releasedAmount} />
							<ModuleMetricCard label="Utilized Amount" value={releaseMetrics.utilizedAmount} />
							<ModuleMetricCard label="Available Amount" value={releaseMetrics.availableAmount} />
						</div>
						<div className="bg-card rounded-xl border p-4">
							<ModuleSearchFilterRow>
								<Input
									value={releaseSearch}
									onChange={event => {
										setReleaseSearch(event.target.value)
										setReleasePage(1)
									}}
									placeholder="Search release utilization"
									className="md:col-span-3"
								/>
								<Select
									value={releaseYearFilter}
									onValueChange={value => {
										setReleaseYearFilter(value ?? ALL_FILTER_VALUE)
										setReleasePage(1)
									}}
								>
									<SelectTrigger>
										<SelectValue>
											{releaseYearFilter === ALL_FILTER_VALUE
												? "All fiscal years"
												: releaseYearFilter}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										<SelectItem value={ALL_FILTER_VALUE}>All fiscal years</SelectItem>
										{releaseYears.map(fiscalYear => (
											<SelectItem key={fiscalYear} value={fiscalYear}>
												{fiscalYear}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</ModuleSearchFilterRow>

							<RecordTableViewport
								appearance="source-document"
								sizing="natural"
								label="Release utilization"
								className="mt-5"
							>
								<table className="w-full min-w-280 border-collapse text-sm">
									<thead>
										<tr className="text-left">
											<th className="px-4 py-3 wrap-normal">Fund Release</th>
											<th className="px-4 py-3 wrap-normal">Department</th>
											<th className="px-4 py-3 wrap-normal">Fund Source</th>
											<th className="px-4 py-3 wrap-normal">Status</th>
											<th className="px-4 py-3 text-right wrap-normal">Released</th>
											<th className="px-4 py-3 text-right wrap-normal">Utilized</th>
											<th className="px-4 py-3 text-right wrap-normal">Available</th>
											<th className="px-4 py-3 text-right wrap-normal">Rate</th>
											<th className="px-4 py-3 wrap-normal">Linked Expenditures</th>
										</tr>
									</thead>
									<tbody>
										{paginatedReleaseRows.length === 0 ? (
											<EmptyRow
												colSpan={9}
												message="No release-utilization rows match the current filters."
											/>
										) : (
											paginatedReleaseRows.map(row => (
												<tr
													key={`${row.fundReleaseReference}-${row.fundSource}`}
													className="border-t"
												>
													<td className="px-4 py-3">
														<div className="font-medium">{row.fundReleaseReference}</div>
														<div className="text-muted-foreground text-xs">
															{row.fundReleaseTitle}
														</div>
													</td>
													<td className="px-4 py-3">{row.departmentName}</td>
													<td className="px-4 py-3">{row.fundSource}</td>
													<td className="px-4 py-3">
														<span
															className={`rounded-full px-2 py-1 text-xs font-semibold whitespace-nowrap ${getStatusBadgeClass(row.releaseStatus)}`}
														>
															{row.releaseStatus}
														</span>
													</td>
													<td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
														{formatCurrency(row.releasedAmount)}
													</td>
													<td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
														{formatCurrency(row.utilizedAmount)}
													</td>
													<td className="px-4 py-3 text-right font-semibold whitespace-nowrap tabular-nums">
														{formatCurrency(row.availableAmount)}
													</td>
													<td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
														{formatPercentage(row.utilizationRate)}
													</td>
													<td className="px-4 py-3">{row.linkedExpenditureCount}</td>
												</tr>
											))
										)}
									</tbody>
								</table>
							</RecordTableViewport>

							<ModulePagination
								page={safeReleasePage}
								totalPages={releaseTotalPages}
								totalItems={filteredReleaseRows.length}
								onPageChange={setReleasePage}
								pageSize={releasePageSize}
								onPageSizeChange={size => {
									setReleasePageSize(size)
									setReleasePage(1)
								}}
							/>
						</div>
					</TabsContent>
				</Tabs>
			</div>

			<RecordModal
				open={accountModalOpen}
				onOpenChange={setAccountModalOpen}
				title={editingAccount ? `Edit ${editingAccount.accountName}` : "New Treasury Bank Account"}
				description="Capture the bank account profile Treasury should track in the cash-position dashboard."
				saveLabel={editingAccount ? "Save Changes" : "Create Account"}
				form={
					<AccountFormPanel
						form={accountForm}
						setForm={setAccountForm}
						currencyOptions={currencyOptions}
						glAccountOptions={glAccountOptions}
					/>
				}
				onSave={handleSaveAccount}
				error={accountError}
			/>

			<RecordModal
				open={transactionModalOpen}
				onOpenChange={setTransactionModalOpen}
				title="Record Treasury Transaction"
				description="Add a manual bank movement when Treasury needs to capture a debit or credit immediately."
				saveLabel="Save Transaction"
				form={
					<TransactionFormPanel
						form={transactionForm}
						setForm={setTransactionForm}
						bankAccounts={activeBankAccounts}
					/>
				}
				onSave={handleSaveTransaction}
				error={transactionError}
			/>

			<RecordModal
				open={transferModalOpen}
				onOpenChange={setTransferModalOpen}
				title="Record Treasury Transfer"
				description="Move funds between two active bank accounts as a pair of linked transactions."
				saveLabel="Save Transfer"
				form={
					<TransferFormPanel
						form={transferForm}
						setForm={setTransferForm}
						bankAccounts={activeBankAccounts}
					/>
				}
				onSave={handleSaveTransfer}
				error={transferError}
			/>

			<RecordModal
				open={importModalOpen}
				onOpenChange={setImportModalOpen}
				title="Import Bank Movements"
				description="Import book-side transaction rows from a CSV. Use Reconcile Bank Statement to upload bank-side statement lines."
				saveLabel="Import Movements"
				form={
					<StatementImportPanel
						form={importForm}
						setForm={setImportForm}
						bankAccounts={activeBankAccounts}
						onReadFile={handleReadStatementFile}
					/>
				}
				onSave={handleImportStatement}
				error={importError}
			/>

			<SourceDocumentOcrDialog
				type="bank-statements"
				open={ocrModalOpen}
				onOpenChange={setOcrModalOpen}
				onApply={applyOcrResult}
			/>
		</PsmsModulePage>
	)
}
