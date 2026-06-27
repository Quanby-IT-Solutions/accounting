"use client"

import { useMemo, useState } from "react"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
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
import { Textarea } from "@/core/components/ui/textarea"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import {
	ACCOUNTING_MODULES,
	getAccountingCategorySlug,
} from "@/features/accounting-fmis/accounting-modules"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	useCloseZReadingMutation,
	useZReadingQuery,
	useZReadingsQuery,
	type ZReading,
} from "@/features/z-readings/api/use-z-readings"

const moduleSlug = "z-reading"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)
const statusTabs = ["all", "closed", "reviewed", "filed", "voided"] as const

type FormState = {
	terminalId: string
	businessDate: string
	declaredCash: string
	varianceNotes: string
	notes: string
}

const EMPTY_FORM: FormState = {
	terminalId: "1",
	businessDate: todayInputValue(),
	declaredCash: "",
	varianceNotes: "Sample end-of-day close. Cash counted and no variance noted.",
	notes: "Sample Z-Reading for BIR print copy requirement.",
}

function parseNumeric(value: string | number | undefined) {
	const parsed = Number(String(value ?? "").replace(/[^\d.-]/g, ""))
	return Number.isFinite(parsed) ? parsed : 0
}

function formatCurrency(value: string | number | undefined) {
	const amount = typeof value === "number" ? value : parseNumeric(value)
	return `PHP ${amount.toLocaleString("en-PH", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})}`
}

function formatDate(value: string | null) {
	if (!value) return "-"
	const date = new Date(value)
	if (date.getTime() <= 0) return "-"
	return date.toLocaleDateString("en-PH")
}

function getStatusChipClass(status: string) {
	if (status === "filed") return "bg-emerald-100 text-emerald-700"
	if (status === "reviewed") return "bg-sky-100 text-sky-700"
	if (status === "closed") return "bg-primary/10 text-primary"
	if (status === "voided") return "bg-rose-100 text-rose-700"
	return "bg-slate-100 text-slate-700"
}

function todayInputValue() {
	const now = new Date()
	const year = now.getFullYear()
	const month = String(now.getMonth() + 1).padStart(2, "0")
	const day = String(now.getDate()).padStart(2, "0")
	return `${year}-${month}-${day}`
}

function formatDateTime(value: string | null) {
	if (!value) return "-"
	const date = new Date(value)
	if (date.getTime() <= 0) return "-"
	return date.toLocaleString("en-PH")
}

function formatPeriod(start: string | null, end: string | null) {
	if (!start && !end) return "-"
	return `${formatDateTime(start)} to ${formatDateTime(end)}`
}

function PrintLine({
	label,
	value,
	emphasis = false,
}: {
	label: string
	value: string | number | null | undefined
	emphasis?: boolean
}) {
	return (
		<div className="flex items-start justify-between gap-4 border-b border-dashed border-slate-200 py-1.5">
			<span className="text-muted-foreground">{label}</span>
			<span className={emphasis ? "font-semibold text-slate-950" : "font-medium text-slate-900"}>
				{value ?? "-"}
			</span>
		</div>
	)
}

function ZReadingPrintCopy({ reading }: { reading: ZReading }) {
	return (
		<section className="rounded-lg border bg-slate-50 p-4" data-testid="z-reading-print-copy">
			<div className="mx-auto max-w-xl rounded-md border bg-white p-5 font-mono text-xs text-slate-900 shadow-sm">
				<div className="text-center">
					<div className="text-sm font-bold tracking-wide">QUANBY POS + ACCOUNTING</div>
					<div>{reading.branchName}</div>
					<div>Terminal: {reading.terminalCode}</div>
					<div className="mt-3 text-base font-bold">Z-READING</div>
					<div>End-of-day Report</div>
				</div>

				<div className="my-4 border-t border-dashed border-slate-300" />

				<PrintLine label="Z No." value={reading.reportNo} />
				<PrintLine label="Business Date" value={formatDate(reading.businessDate)} />
				<PrintLine label="Period" value={formatPeriod(reading.periodStart, reading.periodEnd)} />
				<PrintLine
					label="Receipt Range"
					value={
						reading.fromReceiptNo
							? `${reading.fromReceiptNo} to ${reading.toReceiptNo}`
							: "No receipts"
					}
				/>
				<PrintLine label="Reset Counter" value={reading.resetCounter} />
				<PrintLine label="Transactions" value={reading.transactionCount} />
				<PrintLine label="Locked Transactions" value={reading.lockedTransactionCount} />

				<div className="my-4 border-t border-dashed border-slate-300" />

				<PrintLine label="Gross Sales" value={formatCurrency(reading.grossSales)} />
				<PrintLine label="Less: Discounts" value={formatCurrency(reading.discounts)} />
				<PrintLine label="Less: Voids" value={formatCurrency(reading.voids)} />
				<PrintLine label="Less: Refunds" value={formatCurrency(reading.refunds)} />
				<PrintLine label="Less: Returns" value={formatCurrency(reading.returns)} />
				<PrintLine label="Net Sales" value={formatCurrency(reading.netSales)} emphasis />

				<div className="my-4 border-t border-dashed border-slate-300" />

				<PrintLine label="VATable Sales" value={formatCurrency(reading.vatableSales)} />
				<PrintLine label="VAT Exempt Sales" value={formatCurrency(reading.vatExemptSales)} />
				<PrintLine label="Zero-rated Sales" value={formatCurrency(reading.zeroRatedSales)} />
				<PrintLine label="Output VAT" value={formatCurrency(reading.outputVat)} emphasis />

				<div className="my-4 border-t border-dashed border-slate-300" />

				{reading.tenderBreakdown.length > 0 ? (
					reading.tenderBreakdown.map(tender => (
						<PrintLine
							key={tender.method}
							label={`Tender - ${tender.method}`}
							value={formatCurrency(tender.amount)}
						/>
					))
				) : (
					<PrintLine label="Tender" value="No tender recorded" />
				)}
				<PrintLine label="Opening Cash" value={formatCurrency(reading.openingCash)} />
				<PrintLine label="Expected Cash" value={formatCurrency(reading.expectedCash)} />
				<PrintLine label="Declared Cash" value={formatCurrency(reading.declaredCash)} />
				<PrintLine label="Closing Cash" value={formatCurrency(reading.closingCash)} />
				<PrintLine label="Cash Variance" value={formatCurrency(reading.cashVariance)} emphasis />

				<div className="my-4 border-t border-dashed border-slate-300" />

				<PrintLine label="Status" value={reading.status.toUpperCase()} />
				<PrintLine label="Generated At" value={formatDateTime(reading.generatedAt)} />
				<PrintLine label="Reviewed At" value={formatDateTime(reading.reviewedAt)} />
				<PrintLine label="Filed At" value={formatDateTime(reading.filedAt)} />
				<div className="mt-4 grid grid-cols-2 gap-8 pt-6 text-center">
					<div className="border-t border-slate-400 pt-2">Prepared By</div>
					<div className="border-t border-slate-400 pt-2">Reviewed By</div>
				</div>
			</div>
		</section>
	)
}

async function postReadingAction<T>(path: string, input: Record<string, unknown>): Promise<T> {
	const response = await fetch(`/api/v1${path}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	})

	if (!response.ok) {
		let message = "Reading action failed."
		try {
			const body = (await response.json()) as { message?: string; error?: { message?: string } }
			message = body.error?.message ?? body.message ?? message
		} catch {
			message = response.statusText || message
		}
		throw new Error(message)
	}

	return response.json() as Promise<T>
}

export default function ZReadingPage() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<(typeof statusTabs)[number]>("all")
	const [selectedId, setSelectedId] = useState<number | null>(null)
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [formError, setFormError] = useState<string | null>(null)
	const [actionError, setActionError] = useState<string | null>(null)
	const [formState, setFormState] = useState<FormState>(EMPTY_FORM)

	const listInput = useMemo(
		() => ({
			search: search.trim() || undefined,
			status: statusFilter === "all" ? undefined : statusFilter,
		}),
		[search, statusFilter]
	)

	const readingsQuery = useZReadingsQuery(listInput)
	const detailQuery = useZReadingQuery(selectedId, typeof selectedId === "number")
	const closeMutation = useCloseZReadingMutation()

	if (!accountingModule) return null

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

	if (!canAccessAnyCapability(currentRole, [accountingModule.accessCapability])) {
		return (
			<PsmsModulePage
				title={accountingModule.title}
				description={accountingModule.description}
				breadcrumbs={breadcrumbs}
			>
				<div className="text-muted-foreground rounded-lg border bg-white p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}

	const liveReadings = readingsQuery.data ?? []
	const fallbackRows = accountingModule.defaultRows.map((row, index) => ({
		id: -(index + 1),
		reportNo: row.zNo ?? `Z-SAMPLE-${String(index + 1).padStart(3, "0")}`,
		terminalId: 1,
		terminalCode: row.terminal ?? "T-SAMPLE",
		branchId: 1,
		branchName: "Sample Branch",
		businessDate: row.businessDate
			? new Date(row.businessDate).toISOString()
			: new Date().toISOString(),
		periodStart: null as string | null,
		periodEnd: null as string | null,
		generatedById: null as string | null,
		generatedAt: new Date().toISOString(),
		fromReceiptNo: null as string | null,
		toReceiptNo: null as string | null,
		resetCounter: Number(parseNumeric(row.resetCounter)) || index + 1,
		transactionCount: 0,
		grossSales: String(parseNumeric(row.vatSales) + parseNumeric(row.exemptSales)),
		discounts: String(parseNumeric(row.discounts)),
		voids: String(parseNumeric(row.voids)),
		refunds: "0.00",
		returns: "0.00",
		outputVat: "0.00",
		vatableSales: String(parseNumeric(row.vatSales)),
		vatExemptSales: String(parseNumeric(row.exemptSales)),
		zeroRatedSales: "0.00",
		netSales: String(parseNumeric(row.vatSales) + parseNumeric(row.exemptSales)),
		tenderBreakdown: [] as { method: string; amount: string }[],
		openingCash: "0.00",
		expectedCash: "0.00",
		declaredCash: "0.00",
		cashVariance: "0.00",
		closingCash: "0.00",
		varianceNotes: null as string | null,
		notes: row.notes ?? null,
		lockedTransactionCount: 0,
		status: (String(row.status || "closed").toLowerCase() === "draft" ? "closed" : "closed") as
			| "closed"
			| "reviewed"
			| "filed"
			| "voided",
		reviewedById: null as string | null,
		reviewedAt: null as string | null,
		filedAt: null as string | null,
		printedAt: null as string | null,
		exportedAt: null as string | null,
	}))

	const rows = liveReadings.length > 0 ? liveReadings : fallbackRows
	const selectedReading = selectedId !== null ? rows.find(item => item.id === selectedId) : null
	const detail = detailQuery.data ?? selectedReading
	const closedCount = rows.filter(item => item.status === "closed").length
	const reviewedCount = rows.filter(item => item.status === "reviewed").length
	const filedCount = rows.filter(item => item.status === "filed").length
	const netSalesTotal = rows.reduce((total, item) => total + parseNumeric(item.netSales), 0)
	const lockedTotal = rows.reduce((total, item) => total + item.lockedTransactionCount, 0)

	async function handleClose() {
		setFormError(null)
		if (!formState.terminalId.trim()) {
			setFormError("Terminal ID is required.")
			return
		}

		try {
			await closeMutation.mutateAsync({
				terminalId: Number(formState.terminalId),
				businessDate: formState.businessDate.trim() || undefined,
				declaredCash: formState.declaredCash.trim()
					? parseNumeric(formState.declaredCash)
					: undefined,
				varianceNotes: formState.varianceNotes.trim() || undefined,
				notes: formState.notes.trim() || undefined,
			})
			setIsCreateOpen(false)
			setFormState(EMPTY_FORM)
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to close the business day.")
		}
	}

	async function handleReview(id: number) {
		setActionError(null)
		try {
			await postReadingAction<ZReading>(`/z-readings/${id}/review`, {
				id,
				reviewedById: session?.user?.id,
			})
			await readingsQuery.refetch()
			if (selectedId === id) await detailQuery.refetch()
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Failed to review Z reading.")
		}
	}

	async function handleFile(id: number) {
		setActionError(null)
		try {
			await postReadingAction<ZReading>(`/z-readings/${id}/file`, {
				id,
				actorById: session?.user?.id,
			})
			await readingsQuery.refetch()
			if (selectedId === id) await detailQuery.refetch()
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Failed to file Z reading.")
		}
	}

	async function handlePrint(id: number) {
		setActionError(null)
		try {
			await postReadingAction<ZReading>(`/z-readings/${id}/print`, {
				id,
				actorById: session?.user?.id,
			})
			await readingsQuery.refetch()
			if (selectedId === id) await detailQuery.refetch()
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Failed to print Z reading.")
		}
	}

	async function handleExport(id: number) {
		setActionError(null)
		try {
			await postReadingAction<ZReading>(`/z-readings/${id}/export`, {
				id,
				actorById: session?.user?.id,
			})
			await readingsQuery.refetch()
			if (selectedId === id) await detailQuery.refetch()
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Failed to export Z reading.")
		}
	}

	return (
		<PsmsModulePage
			title={accountingModule.title}
			description={accountingModule.description}
			breadcrumbs={breadcrumbs}
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="default">Live API</Badge>
					<Badge variant="outline">{rows.length} records</Badge>
				</div>
			}
		>
			<div className="space-y-4">
				{actionError ? (
					<p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
						{actionError}
					</p>
				) : null}
				<div className="grid gap-3 md:grid-cols-4">
					<div className="rounded-lg border bg-white p-4">
						<div className="text-muted-foreground text-xs">Closed</div>
						<div className="mt-1 text-lg font-semibold">{closedCount}</div>
					</div>
					<div className="rounded-lg border bg-white p-4">
						<div className="text-muted-foreground text-xs">Reviewed</div>
						<div className="mt-1 text-lg font-semibold">{reviewedCount}</div>
					</div>
					<div className="rounded-lg border bg-white p-4">
						<div className="text-muted-foreground text-xs">Filed</div>
						<div className="mt-1 text-lg font-semibold">{filedCount}</div>
					</div>
					<div className="rounded-lg border bg-white p-4">
						<div className="text-muted-foreground text-xs">Net Sales / Locked</div>
						<div className="mt-1 text-lg font-semibold">
							{formatCurrency(netSalesTotal)} · {lockedTotal}
						</div>
					</div>
				</div>

				<div className="rounded-lg border bg-white p-4">
					<div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
						<div className="flex flex-wrap gap-2">
							{statusTabs.map(status => (
								<Button
									key={status}
									type="button"
									variant={statusFilter === status ? "default" : "outline"}
									size="sm"
									onClick={() => setStatusFilter(status)}
								>
									{status === "all" ? "All" : status}
								</Button>
							))}
						</div>
						<div className="flex w-full gap-2 md:max-w-xl">
							<Input
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder={`Search ${accountingModule.shortTitle.toLowerCase()} records`}
							/>
							<Button type="button" onClick={() => setIsCreateOpen(true)}>
								Add {accountingModule.shortTitle}
							</Button>
						</div>
					</div>

					<div className="mt-4 overflow-x-auto">
						<table className="w-full min-w-7xl text-sm">
							<thead>
								<tr className="bg-muted/60 border-b text-left">
									<th className="px-3 py-2 font-semibold">Z No.</th>
									<th className="px-3 py-2 font-semibold">Terminal / Branch</th>
									<th className="px-3 py-2 font-semibold">Business Date</th>
									<th className="px-3 py-2 font-semibold">Day Window</th>
									<th className="px-3 py-2 font-semibold">Reset</th>
									<th className="px-3 py-2 font-semibold">Txns / Locked</th>
									<th className="px-3 py-2 font-semibold">Sales / VAT</th>
									<th className="px-3 py-2 font-semibold">Deductions</th>
									<th className="px-3 py-2 font-semibold">Cash</th>
									<th className="px-3 py-2 font-semibold">Variance</th>
									<th className="px-3 py-2 font-semibold">Status</th>
									<th className="px-3 py-2 font-semibold">Actions</th>
								</tr>
							</thead>
							<tbody>
								{rows.map(item => {
									const isLive = item.id > 0
									return (
										<tr key={item.id} className="border-b last:border-0">
											<td className="px-3 py-3 align-top">
												<div className="font-medium">{item.reportNo}</div>
												<div className="text-muted-foreground text-xs">
													{item.fromReceiptNo
														? `${item.fromReceiptNo} → ${item.toReceiptNo}`
														: "No receipts"}
												</div>
											</td>
											<td className="px-3 py-3 align-top">
												<div>{item.terminalCode}</div>
												<div className="text-muted-foreground text-xs">{item.branchName}</div>
											</td>
											<td className="px-3 py-3 align-top">{formatDate(item.businessDate)}</td>
											<td className="px-3 py-3 align-top">
												<div>{formatDateTime(item.periodStart)}</div>
												<div className="text-muted-foreground text-xs">
													{formatDateTime(item.periodEnd)}
												</div>
											</td>
											<td className="px-3 py-3 align-top">{item.resetCounter}</td>
											<td className="px-3 py-3 align-top">
												{item.transactionCount} / {item.lockedTransactionCount}
											</td>
											<td className="px-3 py-3 align-top">
												<div>{formatCurrency(item.grossSales)}</div>
												<div className="text-muted-foreground text-xs">
													Net {formatCurrency(item.netSales)} · VAT {formatCurrency(item.outputVat)}
												</div>
											</td>
											<td className="px-3 py-3 align-top">
												<div>Disc {formatCurrency(item.discounts)}</div>
												<div className="text-muted-foreground text-xs">
													V/R/T {formatCurrency(item.voids)} · {formatCurrency(item.refunds)} ·{" "}
													{formatCurrency(item.returns)}
												</div>
											</td>
											<td className="px-3 py-3 align-top">
												<div>{formatCurrency(item.expectedCash)}</div>
												<div className="text-muted-foreground text-xs">
													Declared {formatCurrency(item.declaredCash)}
												</div>
											</td>
											<td className="px-3 py-3 align-top">{formatCurrency(item.cashVariance)}</td>
											<td className="px-3 py-3 align-top">
												<span
													className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${getStatusChipClass(item.status)}`}
												>
													{item.status}
												</span>
											</td>
											<td className="px-3 py-3 text-right align-top">
												<DataTableRowActions
													row={item}
													onView={row => setSelectedId(row.id)}
													customActions={[
														...(isLive && item.status === "closed"
															? [
																	{
																		label: "Review",
																		onClick: (row: typeof item) => handleReview(row.id),
																	},
																]
															: []),
														...(isLive && item.status === "reviewed"
															? [
																	{
																		label: "File",
																		onClick: (row: typeof item) => handleFile(row.id),
																	},
																]
															: []),
														...(isLive
															? [
																	{
																		label: "Print",
																		onClick: (row: typeof item) => handlePrint(row.id),
																	},
																	{
																		label: "Export",
																		onClick: (row: typeof item) => handleExport(row.id),
																	},
																]
															: []),
													]}
												/>
											</td>
										</tr>
									)
								})}
								{rows.length === 0 ? (
									<tr>
										<td className="text-muted-foreground px-3 py-8 text-center" colSpan={12}>
											No Z reading records match current filters.
										</td>
									</tr>
								) : null}
							</tbody>
						</table>
					</div>
				</div>

				<Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
					<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
						<DialogHeader>
							<DialogTitle>Close Business Day</DialogTitle>
							<DialogDescription>
								Close the terminal day once, lock included transactions, and feed BIR reports,
								analytics, and books.
							</DialogDescription>
						</DialogHeader>
						<div className="mt-3 rounded-lg border bg-amber-50 p-3 text-sm text-amber-900">
							Sample form is prefilled for Terminal 1 and today&apos;s business date. Z Reading is
							final: it locks the included transactions and prevents another close for the same
							terminal/date.
						</div>
						<div className="mt-3 grid gap-4 md:grid-cols-2">
							<div className="space-y-2">
								<Label htmlFor="z-terminal-id">Terminal ID</Label>
								<Input
									id="z-terminal-id"
									value={formState.terminalId}
									onChange={event =>
										setFormState(prev => ({ ...prev, terminalId: event.target.value }))
									}
									placeholder="Terminal ID"
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor="z-business-date">Business Date</Label>
								<Input
									id="z-business-date"
									value={formState.businessDate}
									onChange={event =>
										setFormState(prev => ({ ...prev, businessDate: event.target.value }))
									}
									placeholder="Business Date (YYYY-MM-DD)"
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor="z-declared-cash">Declared Cash</Label>
								<Input
									id="z-declared-cash"
									value={formState.declaredCash}
									onChange={event =>
										setFormState(prev => ({ ...prev, declaredCash: event.target.value }))
									}
									placeholder="Declared Cash (optional)"
								/>
							</div>
							<div className="space-y-2 md:col-span-2">
								<Label htmlFor="z-variance-notes">Variance Notes</Label>
								<Textarea
									id="z-variance-notes"
									value={formState.varianceNotes}
									onChange={event =>
										setFormState(prev => ({ ...prev, varianceNotes: event.target.value }))
									}
									placeholder="Variance Notes"
								/>
							</div>
							<div className="space-y-2 md:col-span-2">
								<Label htmlFor="z-notes">Close Notes</Label>
								<Textarea
									id="z-notes"
									value={formState.notes}
									onChange={event => setFormState(prev => ({ ...prev, notes: event.target.value }))}
									placeholder="Notes"
								/>
							</div>
						</div>
						{formError ? <p className="mt-2 text-sm text-rose-600">{formError}</p> : null}
						<DialogFooter className="mt-3">
							<Button type="button" variant="outline" onClick={() => setIsCreateOpen(false)}>
								Cancel
							</Button>
							<Button type="button" onClick={handleClose} disabled={closeMutation.isPending}>
								Close Business Day
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>

				<Dialog open={selectedId !== null} onOpenChange={open => !open && setSelectedId(null)}>
					<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
						<DialogHeader>
							<DialogTitle>Z Reading Detail</DialogTitle>
							<DialogDescription>View the selected Z Reading record.</DialogDescription>
						</DialogHeader>
						{detailQuery.isLoading && !detail ? (
							<p className="text-muted-foreground mt-2 text-sm">Loading detail...</p>
						) : null}
						{detail ? (
							<div className="mt-3 space-y-4">
								<div className="grid gap-3 md:grid-cols-3">
									<div>
										<div className="text-muted-foreground text-xs">Z No.</div>
										<div className="font-medium">{detail.reportNo}</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Terminal / Branch</div>
										<div className="font-medium">
											{detail.terminalCode} · {detail.branchName}
										</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Business Date / Reset</div>
										<div className="font-medium">
											{formatDate(detail.businessDate)} · #{detail.resetCounter}
										</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Receipt Range</div>
										<div className="font-medium">
											{detail.fromReceiptNo
												? `${detail.fromReceiptNo} → ${detail.toReceiptNo}`
												: "No receipts"}
										</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Gross / Net</div>
										<div className="font-medium">
											{formatCurrency(detail.grossSales)} · {formatCurrency(detail.netSales)}
										</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Voids / Refunds / Returns</div>
										<div className="font-medium">
											{formatCurrency(detail.voids)} · {formatCurrency(detail.refunds)} ·{" "}
											{formatCurrency(detail.returns)}
										</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">
											VAT (Vatable / Exempt / Zero)
										</div>
										<div className="font-medium">
											{formatCurrency(detail.vatableSales)} ·{" "}
											{formatCurrency(detail.vatExemptSales)} ·{" "}
											{formatCurrency(detail.zeroRatedSales)}
										</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">
											Expected / Declared / Variance
										</div>
										<div className="font-medium">
											{formatCurrency(detail.expectedCash)} · {formatCurrency(detail.declaredCash)}{" "}
											· {formatCurrency(detail.cashVariance)}
										</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Locked Transactions</div>
										<div className="font-medium">{detail.lockedTransactionCount}</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Status</div>
										<div className="font-medium">{detail.status}</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Variance Notes</div>
										<div className="font-medium">{detail.varianceNotes ?? "-"}</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Notes</div>
										<div className="font-medium">{detail.notes ?? "-"}</div>
									</div>
								</div>
								{detail.tenderBreakdown.length > 0 ? (
									<div>
										<div className="text-muted-foreground text-xs">Tender Breakdown</div>
										<div className="mt-1 flex flex-wrap gap-2">
											{detail.tenderBreakdown.map(tender => (
												<span
													key={tender.method}
													className="rounded-full bg-slate-100 px-2 py-1 text-xs"
												>
													{tender.method}: {formatCurrency(tender.amount)}
												</span>
											))}
										</div>
									</div>
								) : null}
								<ZReadingPrintCopy reading={detail} />
							</div>
						) : null}
						<DialogFooter>
							<Button type="button" variant="outline" onClick={() => setSelectedId(null)}>
								Close
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>
			</div>
		</PsmsModulePage>
	)
}
