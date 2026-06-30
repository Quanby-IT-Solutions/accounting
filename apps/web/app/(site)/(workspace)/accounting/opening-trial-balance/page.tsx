"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import {
	ACCOUNTING_MODULES,
	getAccountingCategorySlug,
} from "@/features/accounting-fmis/accounting-modules"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"

import { SetupOnboardingShell } from "../components/setup-module-page"
import { useSetupOnboardingMode } from "../components/setup-onboarding-context"

const moduleSlug = "opening-trial-balance"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)
const chartModule = ACCOUNTING_MODULES.find(module => module.slug === "chart-of-accounts")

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

function buildInitialRows(): OpeningBalanceRow[] {
	const seededRows = accountingModule?.defaultRows ?? []
	if (seededRows.length > 0) {
		return seededRows.map(row => ({
			id: row.id,
			accountCode: row.accountCode ?? "",
			accountName: row.accountName ?? "",
			normalBalance: row.normalBalance ?? "",
			debit: row.debit ?? "0.00",
			credit: row.credit ?? "0.00",
			notes: row.notes ?? "",
		}))
	}

	return (chartModule?.defaultRows ?? []).map(row => ({
		id: row.id,
		accountCode: row.accountCode ?? "",
		accountName: row.accountName ?? "",
		normalBalance: row.normalBalance ?? "",
		debit: row.normalBalance === "Debit" ? "0.00" : "0.00",
		credit: row.normalBalance === "Credit" ? "0.00" : "0.00",
		notes: "",
	}))
}

export default function OpeningTrialBalancePage() {
	const { data: session, isPending } = authClient.useSession()
	const router = useRouter()
	const isOnboarding = useSetupOnboardingMode()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [rows, setRows] = useState<OpeningBalanceRow[]>(() => buildInitialRows())
	const [savedAt, setSavedAt] = useState<string | null>(null)
	const [finishError, setFinishError] = useState<string | null>(null)
	const [isSaving, setIsSaving] = useState(false)
	const [isFinishing, setIsFinishing] = useState(false)

	const totals = useMemo(() => {
		const debit = rows.reduce((total, row) => total + parseMoney(row.debit), 0)
		const credit = rows.reduce((total, row) => total + parseMoney(row.credit), 0)
		return { debit, credit, variance: debit - credit }
	}, [rows])

	const breadcrumbs = accountingModule
		? [
				{ label: "Dashboard", href: "/dashboard" },
				{ label: "Quanby POS + Accounting", href: "/accounting" },
				{
					label: accountingModule.category,
					href: `/accounting?category=${getAccountingCategorySlug(accountingModule.category)}`,
				},
				{ label: accountingModule.shortTitle },
			]
		: []

	function updateRow(
		id: string,
		key: keyof Pick<OpeningBalanceRow, "debit" | "credit" | "notes">,
		value: string
	) {
		setRows(currentRows => currentRows.map(row => (row.id === id ? { ...row, [key]: value } : row)))
		setSavedAt(null)
		setFinishError(null)
	}

	async function saveOpeningBalances() {
		if (Math.abs(totals.variance) >= 0.01) {
			throw new Error("Opening debit and credit totals must be balanced.")
		}

		const response = await fetch("/api/accounting/opening-trial-balance", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ rows }),
		})
		const payload = (await response.json().catch(() => null)) as { message?: string } | null

		if (!response.ok) {
			throw new Error(payload?.message ?? "Unable to save opening balances.")
		}

		setSavedAt(new Date().toLocaleString("en-PH"))
	}

	async function handleSave() {
		setIsSaving(true)
		setFinishError(null)
		try {
			await saveOpeningBalances()
		} catch (error) {
			setFinishError(error instanceof Error ? error.message : "Unable to save opening balances.")
		} finally {
			setIsSaving(false)
		}
	}

	async function handleFinishSetup() {
		setIsFinishing(true)
		setFinishError(null)
		try {
			await saveOpeningBalances()
			const response = await fetch("/api/v1/setup/complete", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
			})
			const payload = (await response.json().catch(() => null)) as {
				message?: string
				missing?: string[]
				redirectTo?: string
			} | null
			if (!response.ok) {
				const missing = payload?.missing?.length ? ` Missing: ${payload.missing.join(", ")}.` : ""
				setFinishError(`${payload?.message ?? "Unable to finish setup."}${missing}`)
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
				<div className="grid gap-3 md:grid-cols-4">
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Opening Debits</div>
						<div className="mt-1 text-lg font-semibold">{formatCurrency(totals.debit)}</div>
					</div>
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Opening Credits</div>
						<div className="mt-1 text-lg font-semibold">{formatCurrency(totals.credit)}</div>
					</div>
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Variance</div>
						<div className="mt-1 text-lg font-semibold">{formatCurrency(totals.variance)}</div>
					</div>
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Status</div>
						<div className="mt-1 text-lg font-semibold">
							{savedAt ? "Saved" : Math.abs(totals.variance) < 0.01 ? "Ready" : "Needs review"}
						</div>
					</div>
				</div>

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
							{savedAt ? (
								<span className="text-muted-foreground text-xs">Saved {savedAt}</span>
							) : null}
							<Button
								type="button"
								onClick={handleSave}
								disabled={isSaving || isFinishing || Math.abs(totals.variance) >= 0.01}
							>
								{isSaving ? "Saving..." : "Save Opening Balances"}
							</Button>
						</div>
					</div>
					<div className="overflow-x-auto">
						<table className="w-full min-w-[920px] text-sm">
							<thead>
								<tr className="bg-muted/60 border-b text-left">
									<th className="px-3 py-2 font-semibold">Account</th>
									<th className="px-3 py-2 font-semibold">Normal Balance</th>
									<th className="px-3 py-2 font-semibold">Debit</th>
									<th className="px-3 py-2 font-semibold">Credit</th>
									<th className="px-3 py-2 font-semibold">Notes</th>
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
										<td className="px-3 py-3 align-top">
											<Input
												value={row.debit}
												onChange={event => updateRow(row.id, "debit", event.target.value)}
												inputMode="decimal"
											/>
										</td>
										<td className="px-3 py-3 align-top">
											<Input
												value={row.credit}
												onChange={event => updateRow(row.id, "credit", event.target.value)}
												inputMode="decimal"
											/>
										</td>
										<td className="px-3 py-3 align-top">
											<Input
												value={row.notes}
												onChange={event => updateRow(row.id, "notes", event.target.value)}
											/>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</div>
				{finishError ? (
					<div className="border-destructive/40 bg-destructive/5 text-destructive rounded-lg border p-3 text-sm">
						{finishError}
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
						<Button
							type="button"
							onClick={handleFinishSetup}
							disabled={isSaving || isFinishing || Math.abs(totals.variance) >= 0.01}
						>
							{isFinishing ? "Completing Setup..." : "Finish Setup"}
						</Button>
					</footer>
				) : null}
			</div>
		</>
	)

	if (isOnboarding) {
		return (
			<SetupOnboardingShell
				title={accountingModule.title}
				description={accountingModule.description}
				maxWidth="max-w-6xl"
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
