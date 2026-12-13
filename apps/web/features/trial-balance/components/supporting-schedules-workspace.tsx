"use client"

import { useEffect, useState, type ReactNode } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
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
import type { V1Outputs } from "@/services/orpc/contract-types"
import { ModulePagination } from "@/features/gam/components/module-primitives"
import { SupplierInvoiceAttachmentViewer } from "@/features/looseleaf-books/components/supplier-invoice-attachment-viewer"
import { InvoicePdfPreview } from "@/features/sales-invoice-official-receipt/components/invoice-pdf-preview"

import {
	useSupportingScheduleQuery,
	useTrialBalanceRunQuery,
	useTrialBalanceRunsQuery,
} from "../api/use-trial-balance"
import { reportMoney } from "./report-money"

type Invoice = V1Outputs["trialBalance"]["supportingSchedule"]["invoices"][number]["invoice"]
const positiveId = (value: string | null) =>
	value && /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0
		? Number(value)
		: null
const statusLabels = {
	"reconciled": "Reconciled",
	"mismatch": "Discrepancy detected",
	"unsupported": "Incomplete / unsupported source coverage",
	"no-source-data": "No source data",
	"stale": "Trial Balance needs regeneration",
}

export function SupportingSchedulesWorkspace({ tracker }: { tracker: ReactNode }) {
	const [showTracker, setShowTracker] = useState(false)
	const [tracePage, setTracePage] = useState(1)
	const [invoice, setInvoice] = useState<Invoice | null>(null)
	const router = useRouter()
	const params = useSearchParams()
	const runs = useTrialBalanceRunsQuery({}, !showTracker)
	const runId = positiveId(params.get("runId")) ?? runs.data?.[0]?.id ?? null
	const run = useTrialBalanceRunQuery(runId, !showTracker)
	const lineId = positiveId(params.get("lineId")) ?? run.data?.lines[0]?.id ?? null
	const selectedRun = runs.data?.find(row => row.id === runId) ?? run.data
	const selectedLine = run.data?.lines.find(row => row.id === lineId)
	const report = useSupportingScheduleQuery(showTracker ? null : runId, showTracker ? null : lineId)
	const data = report.data
	useEffect(() => {
		setTracePage(1)
	}, [runId, lineId])
	const tracePages = Math.max(1, Math.ceil((data?.entries.length ?? 0) / 25))
	const activeTracePage = Math.min(tracePage, tracePages)
	function select(runId: number, lineId?: number) {
		router.replace(`/accounting/schedules?runId=${runId}${lineId ? `&lineId=${lineId}` : ""}`, {
			scroll: false,
		})
	}
	function viewAction(record: Invoice | null) {
		const available = record && (record.kind === "sales" || record.bookSourceId !== null)
		return (
			<div className="space-y-1">
				<RowActionsMenu label={record ? `Actions for ${record.invoiceNo}` : "Invoice actions"}>
					<Button
						variant="outline"
						size="sm"
						disabled={!available}
						onClick={() => record && setInvoice(record)}
						aria-label={
							record
								? `View invoice ${record.invoiceNo}`
								: "View invoice unavailable: no source invoice link"
						}
					>
						View Invoice
					</Button>
				</RowActionsMenu>
				{!available ? (
					<p className="text-muted-foreground text-xs">
						{record
							? "Preview unavailable: no linked supplier document"
							: "Invoice unavailable: no source link"}
					</p>
				) : null}
			</div>
		)
	}
	const navigation = (
		<div className="flex flex-wrap gap-2">
			<Button variant={showTracker ? "outline" : "default"} onClick={() => setShowTracker(false)}>
				Supporting schedules
			</Button>
			<Button variant={showTracker ? "default" : "outline"} onClick={() => setShowTracker(true)}>
				Schedule tracker
			</Button>
			<Link
				className="text-primary self-center text-sm underline underline-offset-4"
				href="/accounting/trial-balance"
			>
				Trial Balance
			</Link>
		</div>
	)
	if (showTracker)
		return (
			<div className="space-y-4">
				{navigation}
				{tracker}
			</div>
		)
	const error = runs.error ?? run.error ?? report.error
	return (
		<PsmsModulePage
			title="Supporting Schedules"
			description="Trace account balances to recorded customer/vendor invoices and reconcile independently against a saved Trial Balance."
		>
			<div className="space-y-5">
				{navigation}
				<div className="bg-background grid gap-4 rounded-lg border p-4 md:grid-cols-2">
					<div className="min-w-0 space-y-2">
						<Label>Trial Balance run / cutoff period</Label>
						<Select
							value={runId ? String(runId) : ""}
							onValueChange={value => value && select(Number(value))}
						>
							<SelectTrigger className="w-full" aria-label="Trial Balance run">
								<SelectValue className="min-w-0">
									<span className="truncate">
										{selectedRun
											? `${selectedRun.periodLabel ?? selectedRun.periodEnd} · ${selectedRun.runNo}`
											: "Select a Trial Balance"}
									</span>
								</SelectValue>
							</SelectTrigger>
							<SelectContent>
								{runs.data?.map(row => (
									<SelectItem key={row.id} value={String(row.id)}>
										{row.runNo} · {row.periodLabel ?? row.periodEnd}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
					<div className="min-w-0 space-y-2">
						<Label>Control account / ledger account</Label>
						<Select
							value={lineId ? String(lineId) : ""}
							onValueChange={value => value && runId && select(runId, Number(value))}
						>
							<SelectTrigger className="w-full" aria-label="Supporting account">
								<SelectValue className="min-w-0">
									<span className="truncate">
										{selectedLine
											? `${selectedLine.accountCode} — ${selectedLine.accountName}`
											: "Select an account"}
									</span>
								</SelectValue>
							</SelectTrigger>
							<SelectContent>
								{run.data?.lines.map(row => (
									<SelectItem key={row.id} value={String(row.id)}>
										{row.accountCode} — {row.accountName}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
				</div>
				{error ? (
					<div
						role="alert"
						className="border-destructive text-destructive space-y-2 rounded-lg border p-4"
					>
						<p>{error.message}</p>
						<Button
							variant="outline"
							onClick={() => {
								void runs.refetch()
								if (runId) void run.refetch()
								if (runId && lineId) void report.refetch()
							}}
						>
							Retry
						</Button>
					</div>
				) : null}
				{runs.isLoading || run.isLoading || report.isLoading ? (
					<p role="status" className="text-muted-foreground p-4 text-sm">
						Loading ledger and source records…
					</p>
				) : null}
				{!runs.isLoading && !error && !runs.data?.length ? (
					<p className="text-muted-foreground rounded-lg border p-5">
						Generate a Trial Balance first to select its account and cutoff. Existing tracker
						records remain under Schedule tracker.
					</p>
				) : null}
				{run.data && !run.data.lines.length ? (
					<p className="text-muted-foreground rounded-lg border p-4">
						This saved Trial Balance has no account lines. Set up company accounts and generate a
						new Trial Balance.
					</p>
				) : null}
				{data ? (
					<>
						<section
							className="space-y-3 rounded-lg border p-4"
							aria-label="Schedule reconciliation"
						>
							<div className="flex flex-wrap items-start justify-between gap-3">
								<div>
									<h2 className="font-semibold">
										{data.accountCode} — {data.accountName}
									</h2>
									<p className="text-muted-foreground text-sm">
										{data.periodStart} to {data.periodEnd} · Ending balances as of {data.periodEnd}{" "}
										(Asia/Manila) · {data.basis}-positive basis
									</p>
								</div>
								<Button
									variant="outline"
									size="sm"
									disabled={report.isFetching}
									onClick={() => void report.refetch()}
								>
									{report.isFetching ? "Refreshing…" : "Refresh reconciliation"}
								</Button>
							</div>
							<p
								role={data.status === "reconciled" ? "status" : "alert"}
								className={
									data.status === "reconciled" ? "font-medium" : "text-destructive font-medium"
								}
							>
								{statusLabels[data.status]}
							</p>
							<div className="grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
								{[
									["Saved TB control", data.controlBalance],
									["Current GL control", data.ledgerBalance],
									["Independent source total", data.scheduleTotal],
									["Source − saved TB", data.difference],
								].map(([label, value]) => (
									<div key={label} className="bg-muted/30 rounded-md p-3">
										<p className="text-muted-foreground text-xs">{label}</p>
										<p className="mt-1 font-semibold tabular-nums">{reportMoney(value)}</p>
									</div>
								))}
							</div>
							{data.issues.length ? (
								<ul className="text-muted-foreground list-disc space-y-1 pl-5 text-sm">
									{data.issues.map(issue => (
										<li key={issue}>{issue}</li>
									))}
								</ul>
							) : (
								<p className="text-muted-foreground text-xs">
									Source invoice amounts and dated settlement/credit movements agree with the
									control balance. No residual adjustments were added.
								</p>
							)}
						</section>
						<section className="space-y-2" aria-label="Customer and vendor summary">
							<h2 className="font-semibold">Customer / vendor breakdown</h2>
							<div className="overflow-auto rounded-lg border">
								<Table>
									<TableHeader>
										<TableRow>
											<TableHead>Customer / vendor</TableHead>
											<TableHead className="text-right">Opening</TableHead>
											<TableHead className="text-right">Period movement</TableHead>
											<TableHead className="text-right">Ending</TableHead>
										</TableRow>
									</TableHeader>
									<TableBody>
										{data.parties.map(party => (
											<TableRow key={party.key}>
												<TableCell>{party.name}</TableCell>
												<TableCell className="text-right tabular-nums">
													{reportMoney(party.opening)}
												</TableCell>
												<TableCell className="text-right tabular-nums">
													{reportMoney(party.movement)}
												</TableCell>
												<TableCell className="text-right tabular-nums">
													{reportMoney(party.closing)}
												</TableCell>
											</TableRow>
										))}
										{!data.parties.length ? (
											<TableRow>
												<TableCell colSpan={4} className="text-muted-foreground py-6">
													No supported customer/vendor source balances for this account. Review the
													ledger detail below.
												</TableCell>
											</TableRow>
										) : null}
									</TableBody>
								</Table>
							</div>
						</section>
						<section className="space-y-2" aria-label="Source invoice schedule">
							<h2 className="font-semibold">Invoice-level supporting schedule</h2>
							<div className="overflow-auto rounded-lg border">
								<Table>
									<TableHeader>
										<TableRow>
											<TableHead>Invoice</TableHead>
											<TableHead>Customer / vendor</TableHead>
											<TableHead className="text-right">Opening</TableHead>
											<TableHead className="text-right">Movement</TableHead>
											<TableHead className="text-right">Ending</TableHead>
											<TableHead>Action</TableHead>
										</TableRow>
									</TableHeader>
									<TableBody>
										{data.invoices.map(row => (
											<TableRow key={`${row.invoice.kind}:${row.invoice.id}`}>
												<TableCell>
													<span className="font-medium">{row.invoice.invoiceNo}</span>
													<p className="text-muted-foreground text-xs">
														{row.invoice.kind === "sales" ? "Sales invoice" : "Supplier invoice"}
													</p>
												</TableCell>
												<TableCell>{row.partyName}</TableCell>
												<TableCell className="text-right tabular-nums">
													{reportMoney(row.opening)}
												</TableCell>
												<TableCell className="text-right tabular-nums">
													{reportMoney(row.movement)}
												</TableCell>
												<TableCell className="text-right tabular-nums">
													{reportMoney(row.closing)}
												</TableCell>
												<TableCell>{viewAction(row.invoice)}</TableCell>
											</TableRow>
										))}
										{!data.invoices.length ? (
											<TableRow>
												<TableCell colSpan={6} className="text-muted-foreground py-6">
													No supported invoice control attribution. No invoice balances have been
													invented.
												</TableCell>
											</TableRow>
										) : null}
									</TableBody>
								</Table>
							</div>
						</section>
						<details className="rounded-lg border p-4" open={data.status !== "reconciled"}>
							<summary className="cursor-pointer font-semibold">
								Traceable ledger records ({data.entries.length})
							</summary>
							<p className="text-muted-foreground my-3 text-xs">
								All posted and reversed movements through cutoff, including opening balances. These
								are GL amounts, not an independent reconciliation total.
							</p>
							<div className="overflow-auto">
								<Table>
									<TableHeader>
										<TableRow>
											<TableHead>Date</TableHead>
											<TableHead>Journal / description</TableHead>
											<TableHead>Invoice</TableHead>
											<TableHead className="text-right">Debit</TableHead>
											<TableHead className="text-right">Credit</TableHead>
											<TableHead>Source coverage / action</TableHead>
										</TableRow>
									</TableHeader>
									<TableBody>
										{data.entries
											.slice((activeTracePage - 1) * 25, activeTracePage * 25)
											.map(row => (
												<TableRow key={row.lineId}>
													<TableCell className="whitespace-nowrap">{row.date}</TableCell>
													<TableCell>
														<p>{row.referenceNo}</p>
														<p className="text-muted-foreground text-xs">{row.description}</p>
													</TableCell>
													<TableCell>{row.invoice?.invoiceNo ?? "No source invoice"}</TableCell>
													<TableCell className="text-right tabular-nums">
														{reportMoney(row.debit)}
													</TableCell>
													<TableCell className="text-right tabular-nums">
														{reportMoney(row.credit)}
													</TableCell>
													<TableCell>
														<p className="text-muted-foreground mb-1 text-xs">
															{row.sourceSupported
																? "Source-backed"
																: "Not independently supported"}
														</p>
														{viewAction(row.invoice)}
													</TableCell>
												</TableRow>
											))}
										{!data.entries.length ? (
											<TableRow>
												<TableCell colSpan={6} className="text-muted-foreground py-6">
													No posted ledger movements through this cutoff.
												</TableCell>
											</TableRow>
										) : null}
									</TableBody>
								</Table>
							</div>
							{data.entries.length > 25 ? (
								<ModulePagination
									page={activeTracePage}
									totalPages={tracePages}
									totalItems={data.entries.length}
									pageSize={25}
									pageSizeOptions={[25]}
									onPageChange={setTracePage}
								/>
							) : null}
						</details>
					</>
				) : null}
			</div>
			<Dialog open={invoice !== null} onOpenChange={open => !open && setInvoice(null)}>
				<DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-5xl">
					<DialogHeader>
						<DialogTitle>Invoice {invoice?.invoiceNo}</DialogTitle>
						<DialogDescription>
							Recorded source document; document access is checked separately.
						</DialogDescription>
					</DialogHeader>
					<div className="min-h-0 overflow-auto">
						{invoice?.kind === "sales" ? (
							<InvoicePdfPreview invoiceId={invoice.id} />
						) : invoice?.bookSourceId ? (
							<SupplierInvoiceAttachmentViewer bookSourceId={invoice.bookSourceId} />
						) : (
							<p>Invoice preview unavailable.</p>
						)}
					</div>
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
