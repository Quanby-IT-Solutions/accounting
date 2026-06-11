"use client"

import { useMemo, useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { ACCOUNTING_MODULES, getAccountingCategorySlug } from "@/features/accounting-fmis/accounting-modules"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	useExportXReadingMutation,
	useGenerateXReadingMutation,
	usePrintXReadingMutation,
	useReviewXReadingMutation,
	useXReadingQuery,
	useXReadingsQuery,
} from "@/features/x-readings/api/use-x-readings"
import { authClient } from "@/services/better-auth/auth-client"

const moduleSlug = "x-reading"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)
const statusTabs = ["all", "generated", "reviewed"] as const

type FormState = {
	terminalId: string
	businessDate: string
	declaredCash: string
	varianceNotes: string
}

const EMPTY_FORM: FormState = {
	terminalId: "1",
	businessDate: "",
	declaredCash: "",
	varianceNotes: "",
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

export default function XReadingPage() {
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

	const readingsQuery = useXReadingsQuery(listInput)
	const detailQuery = useXReadingQuery(selectedId, typeof selectedId === "number")
	const generateMutation = useGenerateXReadingMutation()
	const reviewMutation = useReviewXReadingMutation()
	const printMutation = usePrintXReadingMutation()
	const exportMutation = useExportXReadingMutation()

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
			<PsmsModulePage title={accountingModule.title} description={accountingModule.description} breadcrumbs={breadcrumbs}>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessAnyCapability(currentRole, [accountingModule.accessCapability])) {
		return (
			<PsmsModulePage title={accountingModule.title} description={accountingModule.description} breadcrumbs={breadcrumbs}>
				<div className="text-muted-foreground rounded-lg border bg-white p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}

	const liveReadings = readingsQuery.data ?? []
	const fallbackRows = accountingModule.defaultRows.map((row, index) => {
		const cashSales = parseNumeric(row.cashSales)
		const opening = parseNumeric(row.openingCash)
		return {
			id: -(index + 1),
			reportNo: row.reportNo ?? `X-SAMPLE-${String(index + 1).padStart(3, "0")}`,
			shiftId: index + 1,
			shiftNo: row.shiftNo ?? `SHIFT-SAMPLE-${index + 1}`,
			terminalId: 1,
			terminalCode: row.terminal ?? "T-SAMPLE",
			branchId: 1,
			branchName: "Sample Branch",
			cashierId: null as string | null,
			cashierName: row.cashier ?? null,
			businessDate: new Date().toISOString(),
			periodStart: null as string | null,
			periodEnd: null as string | null,
			generatedById: null as string | null,
			generatedAt: new Date().toISOString(),
			fromReceiptNo: null as string | null,
			toReceiptNo: null as string | null,
			transactionCount: 0,
			grossSales: String(cashSales + parseNumeric(row.nonCashSales)),
			discounts: "0.00",
			voids: String(parseNumeric(row.voids)),
			refunds: String(parseNumeric(row.refunds)),
			returns: "0.00",
			outputVat: "0.00",
			vatableSales: "0.00",
			vatExemptSales: "0.00",
			zeroRatedSales: "0.00",
			netSales: String(cashSales + parseNumeric(row.nonCashSales)),
			tenderBreakdown: [] as { method: string; amount: string }[],
			openingCash: String(opening),
			expectedCash: String(opening + cashSales),
			declaredCash: String(opening + cashSales),
			cashVariance: "0.00",
			cashierAccountability: String(parseNumeric(row.accountability) || opening + cashSales),
			varianceNotes: null as string | null,
			annotations: row.notes ?? null,
			status: (String(row.status || "generated").toLowerCase() === "reviewed" ? "reviewed" : "generated") as
				| "generated"
				| "reviewed",
			reviewedById: null as string | null,
			reviewedAt: null as string | null,
			printedAt: null as string | null,
			exportedAt: null as string | null,
		}
	})

	const rows = liveReadings.length > 0 ? liveReadings : fallbackRows
	const generatedCount = rows.filter(item => item.status === "generated").length
	const reviewedCount = rows.filter(item => item.status === "reviewed").length
	const netSalesTotal = rows.reduce((total, item) => total + parseNumeric(item.netSales), 0)
	const varianceCount = rows.filter(item => Math.abs(parseNumeric(item.cashVariance)) > 0.009).length

	async function handleGenerate() {
		setFormError(null)
		if (!formState.terminalId.trim()) {
			setFormError("Terminal ID is required.")
			return
		}

		try {
			await generateMutation.mutateAsync({
				terminalId: Number(formState.terminalId),
				businessDate: formState.businessDate.trim() || undefined,
				declaredCash: formState.declaredCash.trim() ? parseNumeric(formState.declaredCash) : undefined,
				varianceNotes: formState.varianceNotes.trim() || undefined,
			})
			setIsCreateOpen(false)
			setFormState(EMPTY_FORM)
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to generate X reading.")
		}
	}

	async function handleReview(id: number) {
		setActionError(null)
		try {
			await reviewMutation.mutateAsync({ id })
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Failed to review X reading.")
		}
	}

	async function handlePrint(id: number) {
		setActionError(null)
		try {
			await printMutation.mutateAsync({ id })
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Failed to print X reading.")
		}
	}

	async function handleExport(id: number) {
		setActionError(null)
		try {
			await exportMutation.mutateAsync({ id })
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Failed to export X reading.")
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
					<p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{actionError}</p>
				) : null}
				<div className="grid gap-3 md:grid-cols-4">
					<div className="rounded-lg border bg-white p-4">
						<div className="text-muted-foreground text-xs">Generated</div>
						<div className="mt-1 text-lg font-semibold">{generatedCount}</div>
					</div>
					<div className="rounded-lg border bg-white p-4">
						<div className="text-muted-foreground text-xs">Reviewed</div>
						<div className="mt-1 text-lg font-semibold">{reviewedCount}</div>
					</div>
					<div className="rounded-lg border bg-white p-4">
						<div className="text-muted-foreground text-xs">Net Sales</div>
						<div className="mt-1 text-lg font-semibold">{formatCurrency(netSalesTotal)}</div>
					</div>
					<div className="rounded-lg border bg-white p-4">
						<div className="text-muted-foreground text-xs">With Variance</div>
						<div className="mt-1 text-lg font-semibold">{varianceCount}</div>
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
							<Button type="button" onClick={() => setIsCreateOpen(prev => !prev)}>
								Add {accountingModule.shortTitle}
							</Button>
						</div>
					</div>

					<div className="mt-4 overflow-x-auto">
						<table className="w-full min-w-7xl text-sm">
							<thead>
								<tr className="border-b bg-muted/60 text-left">
									<th className="px-3 py-2 font-semibold">Report</th>
									<th className="px-3 py-2 font-semibold">Terminal / Branch</th>
									<th className="px-3 py-2 font-semibold">Shift / Cashier</th>
									<th className="px-3 py-2 font-semibold">Business Date</th>
									<th className="px-3 py-2 font-semibold">Txns</th>
									<th className="px-3 py-2 font-semibold">Gross / Net</th>
									<th className="px-3 py-2 font-semibold">Output VAT</th>
									<th className="px-3 py-2 font-semibold">Expected / Declared</th>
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
													{item.fromReceiptNo ? `${item.fromReceiptNo} → ${item.toReceiptNo}` : "No receipts"}
												</div>
											</td>
											<td className="px-3 py-3 align-top">
												<div>{item.terminalCode}</div>
												<div className="text-muted-foreground text-xs">{item.branchName}</div>
											</td>
											<td className="px-3 py-3 align-top">
												<div>{item.shiftNo}</div>
												<div className="text-muted-foreground text-xs">{item.cashierName ?? "-"}</div>
											</td>
											<td className="px-3 py-3 align-top">{formatDateTime(item.businessDate)}</td>
											<td className="px-3 py-3 align-top">{item.transactionCount}</td>
											<td className="px-3 py-3 align-top">
												<div>{formatCurrency(item.grossSales)}</div>
												<div className="text-muted-foreground text-xs">{formatCurrency(item.netSales)}</div>
											</td>
											<td className="px-3 py-3 align-top">{formatCurrency(item.outputVat)}</td>
											<td className="px-3 py-3 align-top">
												<div>{formatCurrency(item.expectedCash)}</div>
												<div className="text-muted-foreground text-xs">{formatCurrency(item.declaredCash)}</div>
											</td>
											<td className="px-3 py-3 align-top">{formatCurrency(item.cashVariance)}</td>
											<td className="px-3 py-3 align-top">
												<span
													className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${getStatusChipClass(item.status)}`}
												>
													{item.status}
												</span>
											</td>
											<td className="px-3 py-3 align-top">
												<div className="flex flex-wrap gap-2">
													<Button type="button" size="sm" variant="outline" onClick={() => setSelectedId(item.id)}>
														View
													</Button>
													{isLive && item.status === "generated" ? (
														<Button
															type="button"
															size="sm"
															variant="outline"
															onClick={() => handleReview(item.id)}
															disabled={reviewMutation.isPending}
														>
															Review
														</Button>
													) : null}
													{isLive ? (
														<>
															<Button
																type="button"
																size="sm"
																variant="outline"
																onClick={() => handlePrint(item.id)}
																disabled={printMutation.isPending}
															>
																Print
															</Button>
															<Button
																type="button"
																size="sm"
																variant="outline"
																onClick={() => handleExport(item.id)}
																disabled={exportMutation.isPending}
															>
																Export
															</Button>
														</>
													) : null}
												</div>
											</td>
										</tr>
									)
								})}
								{rows.length === 0 ? (
									<tr>
										<td className="text-muted-foreground px-3 py-8 text-center" colSpan={11}>
											No X reading records match current filters.
										</td>
									</tr>
								) : null}
							</tbody>
						</table>
					</div>
				</div>

				{isCreateOpen ? (
					<div className="rounded-lg border bg-white p-4">
						<h3 className="text-sm font-semibold">Generate X Reading</h3>
						<p className="text-muted-foreground mt-1 text-xs">
							Generates a shift reading from source transactions without closing or resetting the business day.
						</p>
						<div className="mt-3 grid gap-3 md:grid-cols-2">
							<Input
								value={formState.terminalId}
								onChange={event => setFormState(prev => ({ ...prev, terminalId: event.target.value }))}
								placeholder="Terminal ID"
							/>
							<Input
								value={formState.businessDate}
								onChange={event => setFormState(prev => ({ ...prev, businessDate: event.target.value }))}
								placeholder="Business Date (YYYY-MM-DD, optional)"
							/>
							<Input
								value={formState.declaredCash}
								onChange={event => setFormState(prev => ({ ...prev, declaredCash: event.target.value }))}
								placeholder="Declared Cash (optional)"
							/>
							<Input
								value={formState.varianceNotes}
								onChange={event => setFormState(prev => ({ ...prev, varianceNotes: event.target.value }))}
								placeholder="Variance Notes"
							/>
						</div>
						{formError ? <p className="mt-2 text-sm text-rose-600">{formError}</p> : null}
						<div className="mt-3">
							<Button type="button" onClick={handleGenerate} disabled={generateMutation.isPending}>
								Generate X Reading
							</Button>
						</div>
					</div>
				) : null}

				{selectedId ? (
					<div className="rounded-lg border bg-white p-4">
						<h3 className="text-sm font-semibold">X Reading Detail</h3>
						{detailQuery.isLoading ? <p className="text-muted-foreground mt-2 text-sm">Loading detail...</p> : null}
						{detailQuery.data ? (
							<div className="mt-3 space-y-4">
								<div className="grid gap-3 md:grid-cols-3">
									<div>
										<div className="text-muted-foreground text-xs">Report</div>
										<div className="font-medium">{detailQuery.data.reportNo}</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Terminal / Branch</div>
										<div className="font-medium">
											{detailQuery.data.terminalCode} · {detailQuery.data.branchName}
										</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Receipt Range</div>
										<div className="font-medium">
											{detailQuery.data.fromReceiptNo
												? `${detailQuery.data.fromReceiptNo} → ${detailQuery.data.toReceiptNo}`
												: "Empty reading"}
										</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Gross Sales</div>
										<div className="font-medium">{formatCurrency(detailQuery.data.grossSales)}</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Discounts</div>
										<div className="font-medium">{formatCurrency(detailQuery.data.discounts)}</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Voids / Refunds / Returns</div>
										<div className="font-medium">
											{formatCurrency(detailQuery.data.voids)} · {formatCurrency(detailQuery.data.refunds)} ·{" "}
											{formatCurrency(detailQuery.data.returns)}
										</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">VAT (Vatable / Exempt / Zero)</div>
										<div className="font-medium">
											{formatCurrency(detailQuery.data.vatableSales)} · {formatCurrency(detailQuery.data.vatExemptSales)} ·{" "}
											{formatCurrency(detailQuery.data.zeroRatedSales)}
										</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Output VAT / Net Sales</div>
										<div className="font-medium">
											{formatCurrency(detailQuery.data.outputVat)} · {formatCurrency(detailQuery.data.netSales)}
										</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Expected / Declared / Variance</div>
										<div className="font-medium">
											{formatCurrency(detailQuery.data.expectedCash)} · {formatCurrency(detailQuery.data.declaredCash)} ·{" "}
											{formatCurrency(detailQuery.data.cashVariance)}
										</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Status</div>
										<div className="font-medium">{detailQuery.data.status}</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Variance Notes</div>
										<div className="font-medium">{detailQuery.data.varianceNotes ?? "-"}</div>
									</div>
									<div>
										<div className="text-muted-foreground text-xs">Annotations</div>
										<div className="font-medium">{detailQuery.data.annotations ?? "-"}</div>
									</div>
								</div>
								{detailQuery.data.tenderBreakdown.length > 0 ? (
									<div>
										<div className="text-muted-foreground text-xs">Tender Breakdown</div>
										<div className="mt-1 flex flex-wrap gap-2">
											{detailQuery.data.tenderBreakdown.map(tender => (
												<span key={tender.method} className="rounded-full bg-slate-100 px-2 py-1 text-xs">
													{tender.method}: {formatCurrency(tender.amount)}
												</span>
											))}
										</div>
									</div>
								) : null}
							</div>
						) : null}
					</div>
				) : null}
			</div>
		</PsmsModulePage>
	)
}
