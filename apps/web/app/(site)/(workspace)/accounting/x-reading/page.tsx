"use client"

import { useState } from "react"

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
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import {
	ACCOUNTING_MODULES,
	getAccountingCategorySlug,
} from "@/features/accounting-fmis/accounting-modules"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { buildXReadingPrintHtml, openReadingPrint } from "@/features/readings/lib/reading-print"
import {
	useXReadingAutomationHealthQuery,
	useXReadingQuery,
	useXReadingsQuery,
	type XReading,
} from "@/features/x-readings/api/use-x-readings"

import { RecordPagination, useRecordPagination } from "../components/record-pagination"
import { TableSkeletonRows } from "../components/table-skeleton-rows"

const moduleSlug = "x-reading"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)!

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

function formatDateTime(value: string | null) {
	if (!value) return "-"
	const date = new Date(value)
	if (date.getTime() <= 0) return "-"
	return date.toLocaleString("en-PH")
}

function getStatusChipClass(status: string) {
	if (status === "reviewed") return "bg-emerald-100 text-emerald-700"
	if (status === "generated") return "bg-sky-100 text-sky-700"
	return "bg-slate-100 text-slate-700"
}

function formatDate(value: string | null) {
	if (!value) return "-"
	const date = new Date(value)
	if (date.getTime() <= 0) return "-"
	return date.toLocaleDateString("en-PH")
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
			<span className={emphasis ? "text-foreground font-semibold" : "font-medium text-slate-900"}>
				{value ?? "-"}
			</span>
		</div>
	)
}

function XReadingPrintCopy({ reading }: { reading: XReading }) {
	return (
		<section className="bg-muted rounded-lg border p-4" data-testid="x-reading-print-copy">
			<div className="bg-background mx-auto max-w-xl rounded-md border p-5 font-mono text-xs text-slate-900 shadow-sm">
				<div className="text-center">
					<div className="text-sm font-bold tracking-wide">QUANBY POS + ACCOUNTING</div>
					<div>Sales Activity Summary</div>
					<div className="mt-3 text-base font-bold">X-READING</div>
					<div>Interim Sales Reading</div>
				</div>

				<div className="my-4 border-t border-dashed border-slate-300" />

				<PrintLine label="Report No." value={reading.reportNo} />
				<PrintLine label="Business Date" value={formatDate(reading.businessDate)} />
				<PrintLine label="Shift" value={reading.shiftNo} />
				<PrintLine label="Cashier" value={reading.cashierName ?? "-"} />
				<PrintLine label="Period" value={formatPeriod(reading.periodStart, reading.periodEnd)} />
				<PrintLine
					label="Receipt Range"
					value={
						reading.fromReceiptNo
							? `${reading.fromReceiptNo} to ${reading.toReceiptNo}`
							: "No receipts"
					}
				/>
				<PrintLine label="Transactions" value={reading.transactionCount} />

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
				<PrintLine label="Cash Variance" value={formatCurrency(reading.cashVariance)} emphasis />
				<PrintLine
					label="Cashier Accountability"
					value={formatCurrency(reading.cashierAccountability)}
					emphasis
				/>

				<div className="my-4 border-t border-dashed border-slate-300" />

				<PrintLine label="Status" value={reading.status.toUpperCase()} />
				<PrintLine label="Generated At" value={formatDateTime(reading.generatedAt)} />
				<PrintLine label="Reviewed At" value={formatDateTime(reading.reviewedAt)} />
				<div className="mt-4 grid grid-cols-2 gap-8 pt-6 text-center">
					<div className="border-t border-slate-400 pt-2">Cashier</div>
					<div className="border-t border-slate-400 pt-2">Supervisor</div>
				</div>
			</div>
		</section>
	)
}

function AutomationHealthCard({
	health,
	isLoading,
}: {
	health:
		| {
				label: string
				cadence: string
				status: "waiting" | "healthy" | "degraded"
				lastFinishedAt: string | null
				affectedCount: number
				failureCount: number
				errorMessage: string | null
		  }
		| undefined
	isLoading: boolean
}) {
	const tone =
		health?.status === "healthy"
			? "bg-emerald-100 text-emerald-800"
			: health?.status === "degraded"
				? "bg-rose-100 text-rose-800"
				: "bg-amber-100 text-amber-800"
	return (
		<section className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
			<div className="flex flex-wrap items-center justify-between gap-3 border-b bg-white px-4 py-3">
				<div>
					<p className="text-sm font-semibold text-slate-900">Automatic reading job health</p>
					<p className="text-xs text-slate-600">
						{health?.cadence ?? "Checking scheduler status…"}
					</p>
				</div>
				<Badge className={tone}>
					{isLoading
						? "Checking"
						: health?.status === "healthy"
							? "Healthy"
							: health?.status === "degraded"
								? "Needs attention"
								: "Awaiting run"}
				</Badge>
			</div>
			<div className="grid gap-3 px-4 py-3 text-sm md:grid-cols-3">
				<div>
					<span className="text-muted-foreground text-xs">Last completed run</span>
					<p className="font-medium">{formatDateTime(health?.lastFinishedAt ?? null)}</p>
				</div>
				<div>
					<span className="text-muted-foreground text-xs">Readings refreshed</span>
					<p className="font-medium">{health?.affectedCount ?? 0}</p>
				</div>
				<div>
					<span className="text-muted-foreground text-xs">Failures</span>
					<p className="font-medium">{health?.failureCount ?? 0}</p>
				</div>
			</div>
			{health?.errorMessage ? (
				<p className="border-t border-rose-100 bg-rose-50 px-4 py-2 text-xs text-rose-700">
					{health.errorMessage}
				</p>
			) : null}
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

export default function XReadingPage() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [search, setSearch] = useState("")
	const [selectedId, setSelectedId] = useState<number | null>(null)
	const [actionError, setActionError] = useState<string | null>(null)
	const [businessDateFrom, setBusinessDateFrom] = useState("")
	const [businessDateTo, setBusinessDateTo] = useState("")
	const [terminalFilter, setTerminalFilter] = useState("all")
	const [statusFilter, setStatusFilter] = useState("all")

	const listInput = {
		search: search.trim() || undefined,
		businessDateFrom: businessDateFrom || undefined,
		businessDateTo: businessDateTo || undefined,
		terminalId: terminalFilter === "all" ? undefined : Number(terminalFilter),
		status: statusFilter === "all" ? undefined : (statusFilter as "generated" | "reviewed"),
	}

	const readingsQuery = useXReadingsQuery(listInput)
	const healthQuery = useXReadingAutomationHealthQuery(!isPending)
	const detailQuery = useXReadingQuery(selectedId, typeof selectedId === "number")

	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby POS + Accounting", href: "/accounting" },
		{
			label: accountingModule.category,
			href: `/accounting?category=${getAccountingCategorySlug(accountingModule.category)}`,
		},
		{ label: accountingModule.shortTitle },
	]

	const liveReadings = readingsQuery.data ?? []
	const rows = liveReadings
	const terminalOptions = Array.from(
		new Map(liveReadings.map(reading => [reading.terminalId, reading.terminalCode])).entries()
	)
	const rowPagination = useRecordPagination(rows, search)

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

	const selectedReading = selectedId !== null ? rows.find(item => item.id === selectedId) : null
	const detail = detailQuery.data ?? selectedReading
	const generatedCount = rows.filter(item => item.status === "generated").length
	const reviewedCount = rows.filter(item => item.status === "reviewed").length
	const netSalesTotal = rows.reduce((total, item) => total + parseNumeric(item.netSales), 0)
	const varianceCount = rows.filter(
		item => Math.abs(parseNumeric(item.cashVariance)) > 0.009
	).length
	const lockedCount = rows.filter(item => item.printedAt || item.exportedAt).length
	const filtersActive =
		Boolean(search || businessDateFrom || businessDateTo) ||
		terminalFilter !== "all" ||
		statusFilter !== "all"

	function clearFilters() {
		setSearch("")
		setBusinessDateFrom("")
		setBusinessDateTo("")
		setTerminalFilter("all")
		setStatusFilter("all")
	}

	async function handleReview(id: number) {
		setActionError(null)
		try {
			await postReadingAction<XReading>(`/x-readings/${id}/review`, {
				id,
				reviewedById: session?.user?.id,
			})
			await readingsQuery.refetch()
			if (selectedId === id) await detailQuery.refetch()
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Failed to review X reading.")
		}
	}

	async function handleOutput(reading: XReading, action: "print" | "export") {
		setActionError(null)
		const popup = openReadingPrint("")
		if (!popup) {
			setActionError("The print window was blocked. Allow pop-ups and try again.")
			return
		}
		try {
			const stored = await postReadingAction<XReading>(`/x-readings/${reading.id}/${action}`, {
				id: reading.id,
				actorById: session?.user?.id,
			})
			popup.document.open()
			popup.document.write(buildXReadingPrintHtml(stored))
			popup.document.close()
			popup.focus()
			popup.print()
			await readingsQuery.refetch()
			if (selectedId === reading.id) await detailQuery.refetch()
		} catch (error) {
			popup.close()
			setActionError(error instanceof Error ? error.message : `Failed to ${action} X reading.`)
		}
	}

	return (
		<PsmsModulePage
			title={accountingModule.title}
			description="System-generated POS sales snapshots, calculated from finalized sales and posted adjustments for each Philippine business day."
			breadcrumbs={breadcrumbs}
			headerChildren={
				<div className="flex flex-wrap items-center justify-end gap-2">
					<Badge variant="default">System generated</Badge>
					<Badge variant="outline">{rows.length} records</Badge>
				</div>
			}
		>
			<div className="space-y-4">
				<AutomationHealthCard health={healthQuery.data} isLoading={healthQuery.isLoading} />
				{actionError ? (
					<p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
						{actionError}
					</p>
				) : null}
				<div className="grid gap-3 md:grid-cols-4">
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">System snapshots</div>
						<div className="mt-1 text-lg font-semibold">{generatedCount}</div>
					</div>
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Reviewed</div>
						<div className="mt-1 text-lg font-semibold">{reviewedCount}</div>
					</div>
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Net Sales</div>
						<div className="mt-1 text-lg font-semibold">{formatCurrency(netSalesTotal)}</div>
					</div>
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Variance / Printed</div>
						<div className="mt-1 text-lg font-semibold">
							{varianceCount} / {lockedCount}
						</div>
					</div>
				</div>

				<div className="overflow-hidden rounded-lg border bg-sky-50/50">
					<div className="border-b border-sky-100 bg-sky-100/50 px-4 py-3">
						<p className="text-sm font-semibold text-slate-900">BIR sales-reading register</p>
						<p className="mt-1 text-xs text-slate-600">
							Every record is generated from POS invoices, payments, refunds, returns, and voids.
							Receipt ranges and VAT classifications remain available for review, print, and export.
						</p>
					</div>
					<div className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-6">
						<div className="space-y-1 xl:col-span-2">
							<label
								className="text-muted-foreground text-xs font-medium"
								htmlFor="x-reading-search"
							>
								Search records
							</label>
							<Input
								id="x-reading-search"
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder="Report, shift, terminal, or cashier"
								aria-label="Search X reading records"
							/>
						</div>
						<div className="space-y-1">
							<label
								className="text-muted-foreground text-xs font-medium"
								htmlFor="x-reading-date-from"
							>
								Business date from
							</label>
							<Input
								id="x-reading-date-from"
								type="date"
								value={businessDateFrom}
								onChange={event => setBusinessDateFrom(event.target.value)}
								aria-label="Business date from"
							/>
						</div>
						<div className="space-y-1">
							<label
								className="text-muted-foreground text-xs font-medium"
								htmlFor="x-reading-date-to"
							>
								Business date to
							</label>
							<Input
								id="x-reading-date-to"
								type="date"
								value={businessDateTo}
								onChange={event => setBusinessDateTo(event.target.value)}
								aria-label="Business date to"
							/>
						</div>
						<div className="space-y-1">
							<p className="text-muted-foreground text-xs font-medium">Terminal</p>
							<Select
								value={terminalFilter}
								onValueChange={value => setTerminalFilter(value ?? "all")}
							>
								<SelectTrigger aria-label="Terminal filter">
									<SelectValue placeholder="All terminals" />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">All terminals</SelectItem>
									{terminalOptions.map(([id, code]) => (
										<SelectItem key={id} value={String(id)}>
											{code}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						<div className="space-y-1">
							<p className="text-muted-foreground text-xs font-medium">Status</p>
							<Select value={statusFilter} onValueChange={value => setStatusFilter(value ?? "all")}>
								<SelectTrigger aria-label="X reading status filter">
									<SelectValue placeholder="All statuses" />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">All statuses</SelectItem>
									<SelectItem value="generated">Generated</SelectItem>
									<SelectItem value="reviewed">Reviewed</SelectItem>
								</SelectContent>
							</Select>
						</div>
					</div>
					{filtersActive ? (
						<div className="bg-background/70 flex justify-end border-t px-4 py-2">
							<Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
								Clear filters
							</Button>
						</div>
					) : null}
				</div>

				<div className="bg-background rounded-lg border p-4">
					<div className="mt-4 overflow-x-auto">
						<table className="w-full min-w-7xl text-sm">
							<thead>
								<tr className="bg-muted/60 border-b text-left">
									<th className="px-3 py-2 font-semibold">Report</th>
									<th className="px-3 py-2 font-semibold">Sales Period</th>
									<th className="px-3 py-2 font-semibold">Business Date</th>
									<th className="px-3 py-2 font-semibold">Receipt Range</th>
									<th className="px-3 py-2 font-semibold">Txns</th>
									<th className="px-3 py-2 font-semibold">Sales / VAT</th>
									<th className="px-3 py-2 font-semibold">Deductions</th>
									<th className="px-3 py-2 font-semibold">Cash Summary</th>
									<th className="px-3 py-2 font-semibold">Variance</th>
									<th className="px-3 py-2 font-semibold">Status</th>
									<th className="px-3 py-2 font-semibold">Actions</th>
								</tr>
							</thead>
							<tbody>
								{readingsQuery.isLoading ? (
									<TableSkeletonRows columnCount={11} rowCount={rowPagination.pageSize} />
								) : (
									rowPagination.pageItems.map(item => {
										const isLive = item.id > 0
										return (
											<tr key={item.id} className="border-b last:border-0">
												<td className="px-3 py-3 align-top">
													<div className="font-medium">{item.reportNo}</div>
													<div className="text-muted-foreground text-xs">
														Generated {formatDateTime(item.generatedAt)}
													</div>
												</td>
												<td className="px-3 py-3 align-top">
													<div>{formatDateTime(item.periodStart)}</div>
													<div className="text-muted-foreground text-xs">
														to {formatDateTime(item.periodEnd)}
													</div>
												</td>
												<td className="px-3 py-3 align-top">{formatDateTime(item.businessDate)}</td>
												<td className="px-3 py-3 align-top">
													{item.fromReceiptNo
														? `${item.fromReceiptNo} → ${item.toReceiptNo}`
														: "No receipts"}
												</td>
												<td className="px-3 py-3 align-top">{item.transactionCount}</td>
												<td className="px-3 py-3 align-top">
													<div>{formatCurrency(item.grossSales)}</div>
													<div className="text-muted-foreground text-xs">
														Net {formatCurrency(item.netSales)} · VAT{" "}
														{formatCurrency(item.outputVat)}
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
														{formatCurrency(item.declaredCash)}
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
															...(isLive && item.status === "generated"
																? [
																		{
																			label: "Review",
																			onClick: (row: typeof item) => handleReview(row.id),
																		},
																	]
																: []),
															...(isLive
																? [
																		{
																			label: "Print",
																			onClick: (row: typeof item) => handleOutput(row, "print"),
																		},
																		{
																			label: "Export",
																			onClick: (row: typeof item) => handleOutput(row, "export"),
																		},
																	]
																: []),
														]}
													/>
												</td>
											</tr>
										)
									})
								)}
								{!readingsQuery.isLoading && rows.length === 0 ? (
									<tr>
										<td className="text-muted-foreground px-3 py-8 text-center" colSpan={11}>
											No X reading records are available for these filters. Readings are refreshed
											automatically from eligible POS sales and posted adjustments; check the
											scheduler health above if activity is expected.
										</td>
									</tr>
								) : null}
							</tbody>
						</table>
					</div>
					<RecordPagination {...rowPagination} itemLabel="X readings" />
				</div>

				<Dialog open={selectedId !== null} onOpenChange={open => !open && setSelectedId(null)}>
					<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
						<DialogHeader>
							<DialogTitle>X Reading Detail</DialogTitle>
							<DialogDescription>View the selected X Reading record.</DialogDescription>
						</DialogHeader>
						{detailQuery.isLoading && !detail ? (
							<p className="text-muted-foreground mt-2 text-sm">Loading detail...</p>
						) : null}
						{detail ? (
							<div className="mt-3 space-y-4">
								<div className="grid gap-3 md:grid-cols-3">
									<div>
										<div className="text-muted-foreground text-xs">Report</div>
										<div className="font-medium">{detail.reportNo}</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Source</div>
										<div className="font-medium">Sales invoices and related sales movements</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Receipt Range</div>
										<div className="font-medium">
											{detail.fromReceiptNo
												? `${detail.fromReceiptNo} → ${detail.toReceiptNo}`
												: "Empty reading"}
										</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Gross Sales</div>
										<div className="font-medium">{formatCurrency(detail.grossSales)}</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Discounts</div>
										<div className="font-medium">{formatCurrency(detail.discounts)}</div>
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
										<div className="text-muted-foreground text-xs">Output VAT / Net Sales</div>
										<div className="font-medium">
											{formatCurrency(detail.outputVat)} · {formatCurrency(detail.netSales)}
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
										<div className="text-muted-foreground text-xs">Status</div>
										<div className="font-medium">{detail.status}</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Variance Notes</div>
										<div className="font-medium">{detail.varianceNotes ?? "-"}</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Annotations</div>
										<div className="font-medium">{detail.annotations ?? "-"}</div>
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
								{detail.adjustmentDocuments.length > 0 ? (
									<div>
										<div className="text-muted-foreground text-xs">Posted adjustment documents</div>
										<div className="mt-1 flex flex-wrap gap-2">
											{detail.adjustmentDocuments.map(document => (
												<span
													key={document.documentNo}
													className="rounded-full bg-amber-50 px-2 py-1 text-xs text-amber-900"
												>
													{document.documentNo} adjusts {document.originalDocumentNo}
												</span>
											))}
										</div>
									</div>
								) : null}
								<XReadingPrintCopy reading={detail} />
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
