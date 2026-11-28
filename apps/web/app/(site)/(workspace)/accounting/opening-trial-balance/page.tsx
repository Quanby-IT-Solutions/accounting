"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import {
	Add01Icon,
	Building03Icon,
	Delete02Icon,
	Edit02Icon,
	SearchIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { DirectorySummaryCard } from "@/core/components/directory-summary-card"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { useRealtimeRefresh } from "@/services/realtime/use-realtime-refresh"
import { useRealtimeWorkspace } from "@/services/realtime/workspace-context"
import {
	ACCOUNTING_MODULES,
	getAccountingCategorySlug,
} from "@/features/accounting-fmis/accounting-modules"
import { ModulePagination } from "@/features/gam/components/module-primitives"
import {
	openingAmount,
	openingAmountCents,
	openingMoney,
	openingTotals,
} from "@/features/trial-balance/lib/opening-balance-state"

import { SetupLoadingSkeleton } from "../components/setup-loading-skeleton"
import { SetupOnboardingShell } from "../components/setup-module-page"
import { useSetupOnboardingMode, useSetupProgress } from "../components/setup-onboarding-context"
import { SkipSetupStepButton } from "../components/setup-step-navigation"

const moduleSlug = "opening-trial-balance"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)

type OpeningBalanceRow = {
	id: string
	accountCode: string
	accountName: string
	normalBalance: string
	debit: string
	credit: string
	notes: string
}

function formatCurrency(value: string | number | undefined) {
	const cents = openingAmountCents(value)
	return cents === null ? "Invalid amount" : openingMoney(cents)
}

export default function OpeningTrialBalancePage() {
	const { data: session } = authClient.useSession()
	const workspace = useRealtimeWorkspace()
	const sessionCompanyId = (session?.user as { companyId?: string | null } | undefined)?.companyId
	return (
		<ScopedOpeningTrialBalancePage
			key={`${session?.user?.id}:${workspace?.companyId ?? sessionCompanyId ?? ""}`}
		/>
	)
}

function ScopedOpeningTrialBalancePage() {
	const { data: session, isPending } = authClient.useSession()
	const workspace = useRealtimeWorkspace()
	const sessionCompanyId = (session?.user as { companyId?: string | null } | undefined)?.companyId
	const scope = `${session?.user?.id}:${workspace?.companyId ?? sessionCompanyId ?? ""}`
	const currentScope = useRef(scope)
	currentScope.current = scope
	const alive = useRef(true)
	const requestRevision = useRef(0)
	const loadController = useRef<AbortController | null>(null)
	const saving = useRef(false)
	const router = useRouter()
	const isOnboarding = useSetupOnboardingMode()
	const setupProgress = useSetupProgress()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const user = session?.user as
		{ isReadOnlyWorkspace?: boolean; workspaceRole?: string } | undefined
	const readOnlyWorkspace = Boolean(user?.isReadOnlyWorkspace || user?.workspaceRole === "viewer")
	const [rows, setRows] = useState<OpeningBalanceRow[]>([])
	const [search, setSearch] = useState("")
	const [normalFilter, setNormalFilter] = useState("All")
	const [page, setPage] = useState(1)
	const pageSize = 15
	const filteredRows = useMemo(() => {
		const query = search.trim().toLowerCase()
		return rows.filter(
			row =>
				(normalFilter === "All" || row.normalBalance === normalFilter) &&
				(!query ||
					[row.accountCode, row.accountName, row.notes].some(value =>
						value.toLowerCase().includes(query)
					))
		)
	}, [rows, search, normalFilter])
	const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize))
	const currentPage = Math.min(page, totalPages)
	const pageRows = filteredRows.slice((currentPage - 1) * pageSize, currentPage * pageSize)
	const [savedAt, setSavedAt] = useState<string | null>(null)
	const [savedStatus, setSavedStatus] = useState<"Draft" | "Posted" | null>(null)
	const [loadedScope, setLoadedScope] = useState<string | null>(null)
	const [notice, setNotice] = useState<string | null>(null)
	const [finishError, setFinishError] = useState<string | null>(null)
	const [isSaving, setIsSaving] = useState(false)
	const [isFinishing, setIsFinishing] = useState(false)

	const [accounts, setAccounts] = useState<OpeningBalanceRow[]>([])
	const [loading, setLoading] = useState(true)
	const [draft, setDraft] = useState<OpeningBalanceRow | null>(null)
	const [editing, setEditing] = useState(false)
	const [modalError, setModalError] = useState<string | null>(null)
	const [realtimeRevision, setRealtimeRevision] = useState(0)
	useRealtimeRefresh(() => setRealtimeRevision(value => value + 1), {
		enabled: !draft && !isSaving && !isFinishing,
	})
	function invalidateRead() {
		requestRevision.current++
		loadController.current?.abort()
	}
	const isCurrentScope = (source: string) => alive.current && currentScope.current === source
	useEffect(() => {
		alive.current = true
		return () => {
			alive.current = false
			requestRevision.current++
			loadController.current?.abort()
		}
	}, [])
	useEffect(() => {
		if (isPending || !session?.user?.id || draft || isSaving || isFinishing) return
		const controller = new AbortController()
		loadController.current = controller
		const revision = ++requestRevision.current
		const current = () =>
			!controller.signal.aborted &&
			revision === requestRevision.current &&
			currentScope.current === scope
		fetch("/api/accounting/opening-trial-balance", { cache: "no-store", signal: controller.signal })
			.then(async response => {
				const data = await response.json()
				if (!response.ok)
					throw new Error(data.error?.message || data.message || "Unable to load opening balances.")
				if (current()) {
					setAccounts(data.accounts)
					setRows(data.rows)
					setSavedAt(data.savedAt ? new Date(data.savedAt).toLocaleString("en-PH") : null)
					setSavedStatus(data.status === "Draft" || data.status === "Posted" ? data.status : null)
					setLoadedScope(scope)
				}
			})
			.catch(error => {
				if (current()) {
					setFinishError(error.message)
					setRows([])
					setAccounts([])
					setSavedStatus(null)
					setSavedAt(null)
					setLoadedScope(scope)
				}
			})
			.finally(() => {
				if (current()) setLoading(false)
			})
		return () => {
			controller.abort()
		}
	}, [isPending, session?.user?.id, scope, realtimeRevision, draft, isSaving, isFinishing])
	function openAdd() {
		if (readOnlyWorkspace || saving.current) return
		invalidateRead()
		setEditing(false)
		setModalError(null)
		const account = accounts.find(
			account => !rows.some(row => row.accountCode === account.accountCode)
		)
		setDraft(
			account
				? { ...account, debit: "0.00", credit: "0.00", notes: "" }
				: {
						id: "",
						accountCode: "",
						accountName: "",
						normalBalance: "",
						debit: "0.00",
						credit: "0.00",
						notes: "",
					}
		)
	}
	async function saveDraft() {
		if (readOnlyWorkspace || saving.current) return
		if (!draft?.accountCode) {
			setModalError("Select an account from your company chart of accounts.")
			return
		}
		const debit = openingAmountCents(draft.debit),
			credit = openingAmountCents(draft.credit)
		if (debit === null || credit === null) {
			setModalError(
				"Enter valid amounts with no more than two decimal places and 14 digits before the decimal point."
			)
			return
		}
		if ((debit > 0n && credit > 0n) || debit + credit <= 0n) {
			setModalError("Enter a positive amount on either debit or credit, not both.")
			return
		}
		const nextRows = [
			...rows.filter(row => row.accountCode !== draft.accountCode),
			{ ...draft, debit: openingAmount(debit), credit: openingAmount(credit) },
		]
		const source = scope
		saving.current = true
		invalidateRead()
		setIsSaving(true)
		try {
			await saveOpeningBalances(nextRows, true)
			if (!isCurrentScope(source)) return
			setRows(nextRows)
			setFinishError(null)
			setDraft(null)
		} catch (error) {
			if (isCurrentScope(source))
				setModalError(error instanceof Error ? error.message : "Unable to save balance.")
		} finally {
			saving.current = false
			if (isCurrentScope(source)) setIsSaving(false)
		}
	}

	const totals = useMemo(() => openingTotals(rows), [rows])

	const breadcrumbs = accountingModule
		? [
				{ label: "Dashboard", href: "/dashboard" },
				{ label: "Quanby Computerized Accounting System", href: "/accounting" },
				{
					label: accountingModule.category,
					href: `/accounting?category=${getAccountingCategorySlug(accountingModule.category)}`,
				},
				{ label: accountingModule.shortTitle },
			]
		: []

	async function saveOpeningBalances(nextRows = rows, draftOnly = false) {
		if (!draftOnly && !openingTotals(nextRows).canApply) {
			throw new Error("Opening debit and credit totals must be balanced.")
		}

		const source = scope
		if (!setupProgress.state.companyId) await setupProgress.skipStep("company")
		if (!isCurrentScope(source))
			throw new Error("The workspace changed. Reload opening balances before saving.")
		const response = await fetch("/api/accounting/opening-trial-balance", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ rows: nextRows, draft: draftOnly }),
		})
		const payload = (await response.json().catch(() => null)) as {
			message?: string
			error?: { message?: string }
			status?: "Draft" | "Posted"
		} | null

		if (!response.ok) {
			throw new Error(
				payload?.error?.message ?? payload?.message ?? "Unable to save opening balances."
			)
		}

		if (!isCurrentScope(source)) return
		setSavedStatus(
			payload?.status === "Posted" || payload?.status === "Draft" ? payload.status : null
		)
		setSavedAt(new Date().toLocaleString("en-PH"))
		const readiness = await setupProgress.refresh().catch(() => null)
		if (isCurrentScope(source))
			setNotice(
				draftOnly
					? "Changes saved as a draft. Apply the balanced opening before it can satisfy invoice setup."
					: readiness
						? "Opening balances applied. Setup readiness has been refreshed."
						: "Opening balances applied. Reload the workspace to refresh setup readiness."
			)
	}

	async function applyOpening() {
		if (readOnlyWorkspace || saving.current || !totals.canApply || draft) return
		const source = scope
		saving.current = true
		invalidateRead()
		setIsSaving(true)
		setFinishError(null)
		try {
			await saveOpeningBalances(rows, false)
			if (isCurrentScope(source)) router.refresh()
		} catch (error) {
			if (isCurrentScope(source))
				setFinishError(error instanceof Error ? error.message : "Unable to apply opening balances.")
		} finally {
			saving.current = false
			if (isCurrentScope(source)) setIsSaving(false)
		}
	}

	async function removeBalance(code: string) {
		if (readOnlyWorkspace || saving.current) return
		const source = scope
		saving.current = true
		invalidateRead()
		setIsSaving(true)
		setFinishError(null)
		const nextRows = rows.filter(row => row.accountCode !== code)
		try {
			await saveOpeningBalances(nextRows, true)
			if (!isCurrentScope(source)) return
			setRows(nextRows)
		} catch (error) {
			if (isCurrentScope(source))
				setFinishError(error instanceof Error ? error.message : "Unable to remove balance.")
		} finally {
			saving.current = false
			if (isCurrentScope(source)) setIsSaving(false)
		}
	}

	async function handleFinishSetup() {
		if (readOnlyWorkspace || saving.current || !totals.canApply) return
		const source = scope
		saving.current = true
		invalidateRead()
		setIsFinishing(true)
		setFinishError(null)
		try {
			await saveOpeningBalances()
			if (!isCurrentScope(source)) return
			const response = await fetch("/api/v1/setup/finish-onboarding", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
			})
			const payload = (await response.json().catch(() => null)) as {
				message?: string
				error?: { message?: string; details?: { missing?: string[] } }
				missing?: string[]
				redirectTo?: string
			} | null
			if (!isCurrentScope(source)) return
			if (!response.ok) {
				const missingItems = payload?.error?.details?.missing ?? payload?.missing ?? []
				const missing = missingItems.length ? ` Missing: ${missingItems.join(", ")}.` : ""
				setFinishError(
					`${payload?.error?.message ?? payload?.message ?? "Unable to finish setup."}${missing}`
				)
				return
			}
			router.push((payload?.redirectTo ?? "/dashboard") as never)
			router.refresh()
		} catch (error) {
			if (isCurrentScope(source))
				setFinishError(
					error instanceof Error ? error.message : "Unable to finish setup. Please try again."
				)
		} finally {
			saving.current = false
			if (isCurrentScope(source)) setIsFinishing(false)
		}
	}

	if (!accountingModule) return null

	if (isPending || loading || loadedScope !== scope) {
		return (
			<SetupLoadingSkeleton
				variant="opening"
				mode={isOnboarding ? "onboarding" : "workspace"}
				title={accountingModule.title}
				description={accountingModule.description}
				breadcrumbs={breadcrumbs}
			/>
		)
	}

	if (!canAccessAnyCapability(currentRole, [accountingModule.accessCapability])) {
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

	const addBalanceAction = (
		<Button
			type="button"
			size="sm"
			className="w-full gap-1.5 sm:w-auto"
			onClick={openAdd}
			disabled={readOnlyWorkspace || isSaving || isFinishing || !accounts.length}
		>
			<HugeiconsIcon icon={Add01Icon} className="size-4" />
			Add Opening Balance
		</Button>
	)

	const balanceStatus = !rows.length
		? "No balances entered"
		: !totals.valid
			? "Invalid amounts"
			: totals.variance === 0n
				? "Balanced"
				: "Unbalanced"

	const openingBalanceBody = (
		<>
			<div className="space-y-4">
				{isOnboarding ? <div className="flex justify-end">{addBalanceAction}</div> : null}
				<section
					aria-label="Opening balance summary"
					className="grid grid-cols-2 gap-3 sm:grid-cols-4"
				>
					<DirectorySummaryCard
						label="Total Debits"
						value={totals.valid ? openingMoney(totals.debit) : "Invalid amount"}
						valueClassName="text-lg sm:text-xl"
					/>
					<DirectorySummaryCard
						label="Total Credits"
						value={totals.valid ? openingMoney(totals.credit) : "Invalid amount"}
						valueClassName="text-lg sm:text-xl"
					/>
					<DirectorySummaryCard
						label="Difference"
						value={totals.valid ? openingMoney(totals.variance) : "Invalid amount"}
						valueClassName={
							!totals.valid || totals.variance !== 0n
								? "text-lg text-red-600 sm:text-xl dark:text-red-400"
								: "text-lg text-emerald-600 sm:text-xl dark:text-emerald-400"
						}
					/>
					<DirectorySummaryCard label="Accounts" value={rows.length} />
				</section>
				<div className="flex flex-wrap items-center justify-between gap-2">
					<Badge
						variant={
							!rows.length
								? "outline"
								: totals.valid && totals.variance === 0n
									? "default"
									: "destructive"
						}
					>
						{balanceStatus}
					</Badge>
					<Badge variant="outline">{savedStatus ? `Saved ${savedStatus}` : "Not applied"}</Badge>
					{savedAt ? (
						<span className="text-muted-foreground text-xs">Last saved {savedAt}</span>
					) : null}
				</div>
				{savedStatus === "Draft" ? (
					<p className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
						These opening balances are saved as a draft. Balanced totals must also be applied before
						invoice setup is ready.
					</p>
				) : null}
				{notice ? (
					<p role="status" className="text-muted-foreground text-sm">
						{notice}
					</p>
				) : null}
				{!isOnboarding ? (
					<div className="flex flex-wrap items-center gap-3">
						<Button
							type="button"
							variant="outline"
							disabled={isSaving || isFinishing || Boolean(draft)}
							onClick={() => {
								setFinishError(null)
								setNotice(null)
								setRealtimeRevision(value => value + 1)
							}}
						>
							Reload saved balances
						</Button>
						<Button
							type="button"
							onClick={applyOpening}
							disabled={
								readOnlyWorkspace ||
								isSaving ||
								isFinishing ||
								!totals.canApply ||
								Boolean(draft) ||
								savedStatus === "Posted"
							}
						>
							{isSaving ? "Saving…" : "Apply balanced opening"}
						</Button>
						<p className="text-muted-foreground text-xs">
							Apply saves the complete balanced set as a posted opening entry. Editing saves a draft
							until you apply again.
						</p>
					</div>
				) : null}
				<div className="flex flex-wrap items-center gap-2">
					<div className="relative min-w-0 basis-full sm:min-w-52 sm:flex-1 sm:basis-auto">
						<HugeiconsIcon
							icon={SearchIcon}
							className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-slate-400"
						/>
						<Input
							aria-label="Search opening balances"
							className="pl-8"
							placeholder="Search account code, name, or notes…"
							value={search}
							onChange={event => {
								setSearch(event.target.value)
								setPage(1)
							}}
						/>
					</div>
					<div
						role="group"
						aria-label="Normal balance filter"
						className="bg-background flex gap-1 rounded-lg border p-1"
					>
						{["All", "Debit", "Credit"].map(value => (
							<button
								key={value}
								type="button"
								aria-pressed={normalFilter === value}
								onClick={() => {
									setNormalFilter(value)
									setPage(1)
								}}
								className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${normalFilter === value ? "bg-primary text-white" : "dark:hover:bg-muted/65 text-slate-500 hover:bg-slate-100 dark:text-slate-400"}`}
							>
								{value}
							</button>
						))}
					</div>
				</div>
				<section
					aria-label="Opening balances"
					className="bg-background min-w-0 overflow-hidden rounded-lg border shadow-xs"
				>
					<RecordTableViewport label="Opening balances" sizing="natural" stackOnSmallScreens>
						<table role="table" className="w-full text-sm">
							<colgroup>
								<col style={{ width: "24%" }} />
								<col style={{ width: "14%" }} />
								<col style={{ width: "16%" }} />
								<col style={{ width: "16%" }} />
								<col style={{ width: "16%" }} />
								<col style={{ width: "14%" }} />
							</colgroup>
							<thead>
								<tr className="dark:bg-muted/35 border-b bg-gray-50 text-left">
									<th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
										Account
									</th>
									<th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
										Normal Balance
									</th>
									<th
										scope="col"
										className="px-4 py-3 text-right text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400"
									>
										Debit
									</th>
									<th
										scope="col"
										className="px-4 py-3 text-right text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400"
									>
										Credit
									</th>
									<th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
										Notes
									</th>
									<th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
										Actions
									</th>
								</tr>
							</thead>
							<tbody>
								{pageRows.map(row => (
									<tr
										key={row.id}
										className="hover:bg-muted/60 border-b transition-colors last:border-0"
									>
										<td data-label="Account" className="px-4 py-3 align-top">
											<div>
												<div className="font-medium">{row.accountCode}</div>
												<div className="text-muted-foreground text-xs">{row.accountName}</div>
											</div>
										</td>
										<td data-label="Normal Balance" className="px-4 py-3 align-top">
											{row.normalBalance || "—"}
										</td>
										<td data-label="Debit" className="px-4 py-3 text-right align-top tabular-nums">
											{formatCurrency(row.debit)}
										</td>
										<td data-label="Credit" className="px-4 py-3 text-right align-top tabular-nums">
											{formatCurrency(row.credit)}
										</td>
										<td data-label="Notes" className="px-4 py-3 align-top">
											{row.notes || "—"}
										</td>
										<td data-label="Actions" className="px-4 py-3">
											<RowActionsMenu label={`Actions for ${row.accountCode}`}>
												<Button
													variant="ghost"
													size="sm"
													className="text-slate-400"
													aria-label={`Edit ${row.accountCode}`}
													title="Edit"
													disabled={readOnlyWorkspace || isSaving || isFinishing}
													onClick={() => {
														invalidateRead()
														setEditing(true)
														setModalError(null)
														setDraft({ ...row })
													}}
												>
													<HugeiconsIcon icon={Edit02Icon} className="size-4" />
													Edit
												</Button>
												<Button
													variant="ghost"
													size="sm"
													className="hover:text-destructive text-slate-400"
													aria-label={`Remove ${row.accountCode}`}
													title="Remove"
													disabled={readOnlyWorkspace || isSaving || isFinishing}
													onClick={() => removeBalance(row.accountCode)}
												>
													<HugeiconsIcon icon={Delete02Icon} className="size-4" />
													Remove
												</Button>
											</RowActionsMenu>
										</td>
									</tr>
								))}
								{!filteredRows.length ? (
									<tr>
										<td colSpan={6} className="px-4 py-16 text-center text-slate-400">
											<HugeiconsIcon
												icon={Building03Icon}
												className="mx-auto mb-2 size-10 opacity-30"
											/>
											<p className="text-sm">
												{rows.length
													? "No opening balances match your filters."
													: "No opening balances yet."}
											</p>
											{rows.length ? (
												<button
													type="button"
													className="text-primary mt-2 text-xs hover:underline"
													onClick={() => {
														setSearch("")
														setNormalFilter("All")
														setPage(1)
													}}
												>
													Clear filters
												</button>
											) : (
												<p className="mt-1 text-xs">
													Add your first account balance using the button above.
												</p>
											)}
											{!accounts.length ? (
												<a
													href="/accounting/chart-of-accounts"
													className="text-primary mt-3 inline-block underline"
												>
													Set up your chart of accounts first
												</a>
											) : null}
										</td>
									</tr>
								) : null}
							</tbody>
						</table>
					</RecordTableViewport>
					{totalPages > 1 ? (
						<ModulePagination
							page={currentPage}
							totalPages={totalPages}
							totalItems={filteredRows.length}
							pageSize={pageSize}
							pageSizeOptions={[pageSize]}
							onPageChange={setPage}
							className="mt-0 px-4 py-3"
						/>
					) : null}
				</section>
				{finishError ? (
					<div className="border-destructive/40 bg-destructive/5 text-destructive rounded-lg border p-3 text-sm">
						{finishError}
						<div className="mt-2 flex gap-3">
							<a className="underline" href="/accounting/company-profile">
								Review Company Profile
							</a>
							<a className="underline" href="/accounting/chart-of-accounts">
								Review Accounts
							</a>
							<a className="underline" href="/accounting/tax-configuration">
								Review Tax Codes
							</a>
						</div>
					</div>
				) : null}
				{isOnboarding ? (
					<footer className="bg-background flex flex-col-reverse gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between">
						<Button
							type="button"
							variant="outline"
							onClick={() => router.push("/accounting/receipt-template")}
							disabled={isFinishing}
						>
							Previous
						</Button>
						<SkipSetupStepButton step="opening" disabled={isSaving || isFinishing} />
						<Button
							type="button"
							onClick={handleFinishSetup}
							disabled={readOnlyWorkspace || isSaving || isFinishing || !totals.canApply}
						>
							{isFinishing ? "Completing Setup..." : "Save and open workspace"}
						</Button>
					</footer>
				) : null}
			</div>
			<Dialog open={draft !== null} onOpenChange={open => !open && !isSaving && setDraft(null)}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>{editing ? "Edit Opening Balance" : "Add Opening Balance"}</DialogTitle>
						<DialogDescription>
							Select a company account and enter its beginning balance. Save the complete balanced
							table before finishing setup.
						</DialogDescription>
					</DialogHeader>
					{draft ? (
						<fieldset disabled={isSaving || readOnlyWorkspace} className="space-y-4">
							<div>
								<Label htmlFor="opening-account">Account</Label>
								<select
									id="opening-account"
									className="bg-background mt-1 w-full rounded-lg border p-2"
									value={draft.accountCode}
									disabled={editing}
									onChange={event => {
										const account = accounts.find(a => a.accountCode === event.target.value)
										if (account)
											setDraft({ ...draft, ...account, debit: "0.00", credit: "0.00", notes: "" })
									}}
								>
									<option value="">Select account</option>
									{accounts
										.filter(
											a =>
												a.accountCode === draft.accountCode ||
												!rows.some(r => r.accountCode === a.accountCode)
										)
										.map(a => (
											<option key={a.accountCode} value={a.accountCode}>
												{a.accountCode} — {a.accountName} ({a.normalBalance})
											</option>
										))}
								</select>
							</div>
							<div className="grid grid-cols-2 gap-4">
								{(["debit", "credit"] as const).map(key => (
									<div key={key}>
										<Label htmlFor={`opening-${key}`}>{key === "debit" ? "Debit" : "Credit"}</Label>
										<Input
											id={`opening-${key}`}
											type="number"
											min="0"
											step="0.01"
											value={draft[key]}
											onChange={event => setDraft({ ...draft, [key]: event.target.value })}
										/>
									</div>
								))}
							</div>
							<div>
								<Label htmlFor="opening-notes">Notes</Label>
								<Input
									id="opening-notes"
									value={draft.notes}
									onChange={event => setDraft({ ...draft, notes: event.target.value })}
								/>
							</div>
							{modalError ? (
								<p role="alert" className="text-destructive">
									{modalError}
								</p>
							) : null}
						</fieldset>
					) : null}
					<DialogFooter>
						<Button variant="outline" disabled={isSaving} onClick={() => setDraft(null)}>
							Cancel
						</Button>
						<Button disabled={isSaving} onClick={saveDraft}>
							{isSaving ? "Saving…" : editing ? "Save Changes" : "Add Balance"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	)

	if (isOnboarding) {
		return (
			<SetupOnboardingShell
				title={accountingModule.title}
				description={accountingModule.description}
				maxWidth="max-w-6xl"
				busy={isSaving || isFinishing}
			>
				<div className="p-5 md:p-7">{openingBalanceBody}</div>
			</SetupOnboardingShell>
		)
	}

	return (
		<PsmsModulePage
			title={accountingModule.title}
			description={accountingModule.description}
			breadcrumbs={breadcrumbs}
			headerChildren={addBalanceAction}
		>
			{openingBalanceBody}
		</PsmsModulePage>
	)
}
