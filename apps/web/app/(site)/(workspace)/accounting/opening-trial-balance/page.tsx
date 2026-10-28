"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"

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
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { useRealtimeRefresh } from "@/services/realtime/use-realtime-refresh"
import {
	ACCOUNTING_MODULES,
	getAccountingCategorySlug,
} from "@/features/accounting-fmis/accounting-modules"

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

function parseMoney(value: string | number | undefined) {
	const parsed = Number(String(value ?? "").replace(/[^\d.-]/g, ""))
	return Number.isFinite(parsed) ? parsed : 0
}

function formatCurrency(value: string | number | undefined) {
	return `PHP ${parseMoney(value).toLocaleString("en-PH", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})}`
}

export default function OpeningTrialBalancePage() {
	const { data: session, isPending } = authClient.useSession()
	const router = useRouter()
	const isOnboarding = useSetupOnboardingMode()
	const setupProgress = useSetupProgress()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [rows, setRows] = useState<OpeningBalanceRow[]>([])
	const [savedAt, setSavedAt] = useState<string | null>(null)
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
	useEffect(() => {
		if (isPending || !session?.user?.id) return
		let cancelled = false
		fetch("/api/accounting/opening-trial-balance")
			.then(async response => {
				const data = await response.json()
				if (!response.ok)
					throw new Error(data.error?.message || data.message || "Unable to load opening balances.")
				if (!cancelled) {
					setAccounts(data.accounts)
					setRows(data.rows)
					setSavedAt(data.savedAt ? new Date(data.savedAt).toLocaleString("en-PH") : null)
				}
			})
			.catch(error => {
				if (!cancelled) setFinishError(error.message)
			})
			.finally(() => {
				if (!cancelled) setLoading(false)
			})
		return () => {
			cancelled = true
		}
	}, [isPending, session?.user?.id, realtimeRevision])
	function openAdd() {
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
		if (isSaving) return
		if (!draft?.accountCode) {
			setModalError("Select an account from your company chart of accounts.")
			return
		}
		const debit = Number(draft.debit),
			credit = Number(draft.credit)
		if (
			!Number.isFinite(debit) ||
			!Number.isFinite(credit) ||
			debit < 0 ||
			credit < 0 ||
			(debit > 0 && credit > 0) ||
			debit + credit <= 0
		) {
			setModalError("Enter a positive amount on either debit or credit, not both.")
			return
		}
		const nextRows = [
			...rows.filter(row => row.accountCode !== draft.accountCode),
			{ ...draft, debit: debit.toFixed(2), credit: credit.toFixed(2) },
		]
		setIsSaving(true)
		try {
			await saveOpeningBalances(nextRows, true)
			setRows(nextRows)
			setFinishError(null)
			setDraft(null)
		} catch (error) {
			setModalError(error instanceof Error ? error.message : "Unable to save balance.")
		} finally {
			setIsSaving(false)
		}
	}

	const totals = useMemo(() => {
		const debit = rows.reduce((total, row) => total + parseMoney(row.debit), 0)
		const credit = rows.reduce((total, row) => total + parseMoney(row.credit), 0)
		return { debit, credit, variance: debit - credit }
	}, [rows])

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
		if (!draftOnly && Math.abs(totals.variance) >= 0.01) {
			throw new Error("Opening debit and credit totals must be balanced.")
		}

		if (!setupProgress.state.companyId) await setupProgress.skipStep("company")
		const response = await fetch("/api/accounting/opening-trial-balance", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ rows: nextRows, draft: draftOnly }),
		})
		const payload = (await response.json().catch(() => null)) as {
			message?: string
			error?: { message?: string }
		} | null

		if (!response.ok) {
			throw new Error(
				payload?.error?.message ?? payload?.message ?? "Unable to save opening balances."
			)
		}

		setSavedAt(new Date().toLocaleString("en-PH"))
		void setupProgress.refresh()
	}

	async function removeBalance(code: string) {
		if (isSaving) return
		setIsSaving(true)
		setFinishError(null)
		const nextRows = rows.filter(row => row.accountCode !== code)
		try {
			await saveOpeningBalances(nextRows, true)
			setRows(nextRows)
		} catch (error) {
			setFinishError(error instanceof Error ? error.message : "Unable to remove balance.")
		} finally {
			setIsSaving(false)
		}
	}

	async function handleFinishSetup() {
		setIsFinishing(true)
		setFinishError(null)
		try {
			await saveOpeningBalances()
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
			setFinishError(
				error instanceof Error ? error.message : "Unable to finish setup. Please try again."
			)
		} finally {
			setIsFinishing(false)
		}
	}

	if (!accountingModule) return null

	if (isPending || loading) {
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

	const openingBalanceBody = (
		<>
			<div className="space-y-4">
				<div className="bg-background rounded-lg border">
					<div className="flex flex-col gap-3 border-b p-4 md:flex-row md:items-center md:justify-between">
						<div>
							<h2 className="text-base font-semibold">Opening Balances</h2>
							<p className="text-muted-foreground text-sm">
								Enter one side only per account. Debit and credit totals must match before sales
								activity starts.
							</p>
						</div>
						<div className="flex items-center gap-2">
							<Button onClick={openAdd} disabled={isSaving || isFinishing || !accounts.length}>
								Add Opening Balance
							</Button>
							{savedAt ? (
								<span className="text-muted-foreground text-xs">Saved {savedAt}</span>
							) : null}
						</div>
					</div>
					<RecordTableViewport className="">
						<table className="w-full min-w-[920px] text-sm">
							<thead>
								<tr className="bg-muted/60 border-b text-left">
									<th className="px-3 py-2 font-semibold">Account</th>
									<th className="px-3 py-2 font-semibold">Normal Balance</th>
									<th className="px-3 py-2 font-semibold">Debit</th>
									<th className="px-3 py-2 font-semibold">Credit</th>
									<th className="px-3 py-2 font-semibold">Notes</th>
									<th className="px-3 py-2 font-semibold">Actions</th>
								</tr>
							</thead>
							<tbody>
								{rows.map(row => (
									<tr key={row.id} className="border-b last:border-0">
										<td className="px-3 py-3 align-top">
											<div className="font-medium">{row.accountCode}</div>
											<div className="text-muted-foreground text-xs">{row.accountName}</div>
										</td>
										<td className="px-3 py-3 align-top">{row.normalBalance || "-"}</td>
										<td className="px-3 py-3 align-top">{formatCurrency(row.debit)}</td>
										<td className="px-3 py-3 align-top">{formatCurrency(row.credit)}</td>
										<td className="px-3 py-3 align-top">{row.notes || "—"}</td>
										<td className="px-3 py-3">
											<div className="flex gap-2">
												<Button
													variant="outline"
													onClick={() => {
														setEditing(true)
														setModalError(null)
														setDraft({ ...row })
													}}
												>
													Edit
												</Button>
												<Button
													variant="outline"
													disabled={isSaving || isFinishing}
													onClick={() => removeBalance(row.accountCode)}
												>
													Remove
												</Button>
											</div>
										</td>
									</tr>
								))}
								{!rows.length ? (
									<tr>
										<td colSpan={6} className="text-muted-foreground p-8 text-center">
											No opening balances yet. Add balances for your company accounts. You can
											return to Accounts to add accounts or apply a preset.
										</td>
									</tr>
								) : null}
							</tbody>
							<tfoot className="bg-muted/40 border-t">
								<tr>
									<th colSpan={2} className="p-3 text-left">
										Totals
									</th>
									<td className="p-3 font-semibold">{formatCurrency(totals.debit)}</td>
									<td className="p-3 font-semibold">{formatCurrency(totals.credit)}</td>
									<td colSpan={2} className="p-3">
										Difference: {formatCurrency(totals.variance)}
									</td>
								</tr>
							</tfoot>
						</table>
					</RecordTableViewport>
				</div>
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
							disabled={isSaving || isFinishing || Math.abs(totals.variance) >= 0.01}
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
						<div className="space-y-4">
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
						</div>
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
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant={Math.abs(totals.variance) < 0.01 ? "default" : "destructive"}>
						{Math.abs(totals.variance) < 0.01 ? "Balanced" : "Unbalanced"}
					</Badge>
					<Badge variant="outline">{rows.length} accounts</Badge>
				</div>
			}
		>
			{openingBalanceBody}
		</PsmsModulePage>
	)
}
