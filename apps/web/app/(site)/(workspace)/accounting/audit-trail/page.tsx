"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Download01Icon, File01Icon, ViewIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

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
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import {
	readAccountingAuditPage,
	useAccountingAuditEventQuery,
	useAccountingAuditExportMutation,
	useAccountingAuditQuery,
	useRecordAccountingAuditOutputMutation,
	type AccountingAuditEvent,
} from "@/features/accounting-audit/api/use-accounting-audit"
import {
	AuditTrailFilters,
	type AuditTrailSearchField,
} from "@/features/accounting-audit/components/audit-trail-filters"

import { RecordPagination } from "../components/record-pagination"

const PRINT_LIMIT = 500

function formatDate(value: string) {
	return new Intl.DateTimeFormat("en-PH", {
		dateStyle: "medium",
		timeStyle: "medium",
		timeZone: "Asia/Manila",
	}).format(new Date(value))
}

function valueDisplay(value: unknown) {
	if (value === undefined || value === null || value === "") return "—"
	if (typeof value === "string") return value
	return JSON.stringify(value)
}

function changes(event: AccountingAuditEvent) {
	const before = event.oldValues ?? {}
	const after = event.newValues ?? {}
	return [...new Set([...Object.keys(before), ...Object.keys(after)])]
		.sort((left, right) => left.localeCompare(right))
		.map(field => ({
			field,
			before: valueDisplay(before[field]),
			after: valueDisplay(after[field]),
			changed: valueDisplay(before[field]) !== valueDisplay(after[field]),
		}))
}

function escapeHtml(value: unknown) {
	return String(value ?? "—")
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
}

function createPrintDocument(events: AccountingAuditEvent[], limited: boolean) {
	const generatedAt = formatDate(new Date().toISOString())
	const rows = events
		.map(
			event => `<tr>
<td>${escapeHtml(formatDate(event.createdAt))}</td>
<td>${escapeHtml(event.userName ?? "System")}<br><small>${escapeHtml(event.userId)}</small></td>
<td>${escapeHtml(event.module)}</td>
<td>${escapeHtml(event.action)}</td>
<td>${escapeHtml(event.activity)}<br><small>Ref: ${escapeHtml(event.reference)}</small></td>
<td>${escapeHtml(event.invoiceNo)}</td>
<td>${escapeHtml(event.buyerName)}${event.buyerTin ? `<br><small>TIN ${escapeHtml(event.buyerTin)}</small>` : ""}</td>
</tr>`
		)
		.join("")
	return `<!doctype html><html><head><title>Audit trail evidence</title><style>
@page { size: A4 landscape; margin: 12mm; @bottom-right { content: "Page " counter(page) " of " counter(pages); font-size: 9px; } }
body { font-family: Arial, sans-serif; color: #172033; font-size: 10px; } h1 { font-size: 18px; margin: 0; } p { margin: 4px 0; color: #46536a; } table { border-collapse: collapse; width: 100%; margin-top: 14px; } th { background: #1e4c8f; color: white; text-align: left; } th, td { border: 1px solid #cdd6e5; padding: 6px; vertical-align: top; overflow-wrap: anywhere; white-space: normal; } tr { break-inside: avoid; } small { color: #59677e; } .footer { position: fixed; bottom: 0; font-size: 9px; color: #59677e; }
</style></head><body><h1>System Audit Trail Evidence</h1><p>Timezone: Asia/Manila · Generated: ${escapeHtml(generatedAt)} · Record count: ${events.length}${limited ? " (most recent matching records)" : ""}</p><table><thead><tr><th>Date / time</th><th>User</th><th>Module</th><th>Action</th><th>Activity / reference</th><th>Invoice</th><th>Buyer</th></tr></thead><tbody>${rows || "<tr><td colspan='7'>No matching audit events.</td></tr>"}</tbody></table><div class="footer">Quanby Computerized Accounting System — immutable audit evidence</div></body></html>`
}

export default function AuditTrailPage() {
	const searchParams = useSearchParams()
	const [selected, setSelected] = useState<AccountingAuditEvent | null>(null)
	const [error, setError] = useState<string | null>(null)
	const [dateRange, setDateRange] = useState({ dateFrom: "", dateTo: "" })
	const [draftSearch, setDraftSearch] = useState("")
	const [appliedSearch, setAppliedSearch] = useState("")
	const [searchField, setSearchField] = useState<AuditTrailSearchField>("all")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(20)
	const [printing, setPrinting] = useState(false)
	const active = useRef(false)
	const openedNotification = useRef(0)
	const { dateFrom, dateTo } = dateRange
	const rangeError = dateFrom && dateTo && dateFrom > dateTo ? "From cannot be after To." : null
	const searchUnapplied = draftSearch.trim() !== appliedSearch
	const filters = {
		...(!rangeError && dateFrom ? { dateFrom } : {}),
		...(!rangeError && dateTo ? { dateTo } : {}),
		...(appliedSearch ? { query: appliedSearch } : {}),
		...(appliedSearch && searchField !== "all" ? { queryField: searchField } : {}),
	}
	const query = useAccountingAuditQuery(
		{ limit: pageSize, offset: (page - 1) * pageSize, ...filters },
		!rangeError
	)
	const exportCsv = useAccountingAuditExportMutation()
	const recordOutput = useRecordAccountingAuditOutputMutation()
	const events = rangeError ? [] : (query.data?.rows ?? [])
	const total = rangeError ? 0 : (query.data?.total ?? 0)
	const totalPages = Math.max(1, Math.ceil(total / pageSize))
	const canPrint = !rangeError && !searchUnapplied && query.isSuccess && !query.isFetching
	const notificationEventId = Number(searchParams.get("event"))
	const notificationInPage = events.find(event => event.id === notificationEventId)
	const notificationQuery = useAccountingAuditEventQuery(
		notificationEventId,
		Number.isSafeInteger(notificationEventId) && notificationEventId > 0 && !notificationInPage
	)
	const notificationEvent = notificationInPage ?? notificationQuery.data
	let emptyMessage = Object.keys(filters).length
		? "No audit events match. Try another search or date range."
		: "No audit events are recorded for this workspace."
	if (rangeError) emptyMessage = "Choose a valid date range."
	else if (query.isError) emptyMessage = "Audit records could not be loaded."
	else if (query.fetchStatus === "paused")
		emptyMessage = "Connect to the internet to load audit records."
	else if (query.isPending) emptyMessage = "Loading audit records…"

	useEffect(() => {
		active.current = true
		return () => {
			active.current = false
		}
	}, [])

	useEffect(() => {
		if (notificationEvent && notificationEvent.id !== openedNotification.current) {
			openedNotification.current = notificationEvent.id
			setSelected(notificationEvent)
		}
	}, [notificationEvent])

	useEffect(() => {
		if (query.data) setPage(current => Math.min(current, totalPages))
	}, [query.data, totalPages])

	function applySearch(value: string, field: AuditTrailSearchField) {
		setDraftSearch(value)
		setAppliedSearch(value)
		setSearchField(field)
		setPage(1)
		setError(null)
	}

	function applyDates(dateFrom: string, dateTo: string) {
		setDateRange({ dateFrom, dateTo })
		setPage(1)
		setError(null)
	}

	async function downloadCsv() {
		setError(null)
		try {
			const result = await exportCsv.mutateAsync({ limit: 2_000, ...filters })
			if (!active.current) return
			const url = URL.createObjectURL(new Blob([result.content], { type: result.mimeType }))
			const anchor = document.createElement("a")
			anchor.href = url
			anchor.download = result.fileName
			anchor.click()
			URL.revokeObjectURL(url)
		} catch (cause) {
			if (active.current)
				setError(cause instanceof Error ? cause.message : "Unable to create the audit CSV.")
		}
	}

	async function printEvidence(format: "print" | "pdf") {
		setError(null)
		const popup = window.open("", "_blank")
		if (!popup) {
			setError("Allow pop-ups to print or save the audit evidence.")
			return
		}
		popup.opener = null
		setPrinting(true)
		try {
			const { rows, total, truncated } = await readAccountingAuditPage({
				limit: PRINT_LIMIT,
				...filters,
			})
			if (!active.current) {
				popup.close()
				return
			}
			await recordOutput.mutateAsync({
				filters: { limit: PRINT_LIMIT, ...filters },
				format,
				recordCount: rows.length,
			})
			if (!active.current) {
				popup.close()
				return
			}
			popup.document.open()
			popup.document.write(createPrintDocument(rows, total > rows.length || truncated))
			popup.document.close()
			popup.focus()
			popup.print()
		} catch (cause) {
			popup.close()
			if (active.current)
				setError(cause instanceof Error ? cause.message : "Unable to record the evidence output.")
		} finally {
			if (active.current) setPrinting(false)
		}
	}

	return (
		<PsmsModulePage
			title="Audit Trail"
			description="Review accounting activity recorded by the system and read from source documents. Protected values are masked; times use Asia/Manila."
			headerChildren={
				<div className="flex flex-wrap gap-2">
					<Button
						type="button"
						variant="outline"
						onClick={() => printEvidence("print")}
						disabled={!canPrint || printing}
					>
						<HugeiconsIcon icon={File01Icon} className="mr-2 size-4" />
						Print
					</Button>
					<Button
						type="button"
						variant="outline"
						onClick={() => printEvidence("pdf")}
						disabled={!canPrint || printing}
					>
						<HugeiconsIcon icon={File01Icon} className="mr-2 size-4" />
						Save PDF
					</Button>
					<Button
						type="button"
						onClick={downloadCsv}
						disabled={exportCsv.isPending || Boolean(rangeError) || searchUnapplied}
					>
						<HugeiconsIcon icon={Download01Icon} className="mr-2 size-4" />
						{exportCsv.isPending ? "Preparing…" : "Export CSV"}
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				<AuditTrailFilters
					draft={draftSearch}
					query={appliedSearch}
					searchField={searchField}
					dateFrom={dateFrom}
					dateTo={dateTo}
					rangeError={rangeError}
					onDraftChange={setDraftSearch}
					onSearch={applySearch}
					onDateChange={applyDates}
				/>
				{error || query.isError ? (
					<div
						role="alert"
						className="border-destructive/30 bg-destructive/5 text-destructive rounded-lg border p-3 text-sm"
					>
						{error ??
							(query.error instanceof Error
								? query.error.message
								: "Audit evidence could not be loaded.")}
					</div>
				) : null}
				<div className="bg-card min-w-0 overflow-hidden rounded-xl border">
					<Table
						stackOnSmallScreens
						containerClassName="rounded-none border-0"
						aria-label="Audit records"
						aria-busy={query.isFetching}
					>
						<colgroup>
							<col className="w-[13%]" />
							<col className="w-[11%]" />
							<col className="w-[11%]" />
							<col className="w-[22%]" />
							<col className="w-[12%]" />
							<col className="w-[13%]" />
							<col className="w-[10%]" />
							<col className="w-[8%]" />
						</colgroup>
						<TableHeader>
							<TableRow>
								<TableHead>Date / time</TableHead>
								<TableHead>User</TableHead>
								<TableHead>Module</TableHead>
								<TableHead>Activity</TableHead>
								<TableHead>Invoice</TableHead>
								<TableHead>Buyer</TableHead>
								<TableHead>Reference</TableHead>
								<TableHead className="text-right">
									<span className="whitespace-nowrap">Evidence</span>
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{events.map(event => (
								<TableRow key={event.id}>
									<TableCell data-label="Date / time" className="text-xs whitespace-nowrap">
										{formatDate(event.createdAt)}
									</TableCell>
									<TableCell data-label="User">
										<div>
											<div>{event.userName ?? "System"}</div>
											<div
												className="text-muted-foreground truncate text-xs"
												title={event.userRole ?? event.userId ?? undefined}
											>
												{event.userRole ?? event.userId ?? "—"}
											</div>
										</div>
									</TableCell>
									<TableCell data-label="Module">
										<Badge variant="outline" className="h-auto max-w-full whitespace-normal">
											{event.module}
										</Badge>
									</TableCell>
									<TableCell data-label="Activity">
										<div>
											<div className="max-w-md font-medium">{event.activity}</div>
											<div className="text-muted-foreground mt-1 text-xs">
												{event.entityName} · {event.action}
											</div>
										</div>
									</TableCell>
									<TableCell data-label="Invoice">
										<span className="font-mono text-xs">{event.invoiceNo ?? "—"}</span>
									</TableCell>
									<TableCell data-label="Buyer">
										<div>
											<span>{event.buyerName ?? "—"}</span>
											{event.buyerTin ? (
												<div className="text-muted-foreground mt-1 text-xs">
													TIN {event.buyerTin}
												</div>
											) : null}
										</div>
									</TableCell>
									<TableCell data-label="Reference">
										<span className="font-mono text-xs">{event.reference ?? "—"}</span>
									</TableCell>
									<TableCell data-label="Evidence" className="text-right">
										<div>
											{event.origin === "record" ? (
												<div className="text-muted-foreground mb-1 text-xs">from record</div>
											) : null}
											<RowActionsMenu
												label={`Actions for ${event.reference ?? event.invoiceNo ?? event.id}`}
											>
												<div className="flex justify-end gap-2">
													<Button
														type="button"
														variant="outline"
														size="sm"
														onClick={() => setSelected(event)}
													>
														<HugeiconsIcon icon={ViewIcon} className="mr-1 size-4" />
														Details
													</Button>
													{event.sourceHref ? (
														<Button
															variant="ghost"
															size="sm"
															nativeButton={false}
															render={<Link href={event.sourceHref as never} />}
														>
															Source
														</Button>
													) : null}
												</div>
											</RowActionsMenu>
										</div>
									</TableCell>
								</TableRow>
							))}
							{events.length === 0 ? (
								<TableRow>
									<TableCell colSpan={8} className="text-muted-foreground h-32 text-center">
										{emptyMessage}
									</TableCell>
								</TableRow>
							) : null}
						</TableBody>
					</Table>
					{total > 0 ? (
						<div className="border-t">
							<p role="status" className="sr-only">
								{total} audit {total === 1 ? "record" : "records"} found.
							</p>
							<RecordPagination
								compact
								page={page}
								pageSize={pageSize}
								totalItems={total}
								totalPages={totalPages}
								setPage={setPage}
								setPageSize={setPageSize}
							/>
							{query.data?.truncated ? (
								<p className="text-muted-foreground px-3 pb-3 text-xs">
									Showing the most recent {total.toLocaleString("en-PH")} matching records. Narrow
									the dates or search to find older events.
								</p>
							) : null}
						</div>
					) : null}
				</div>
			</div>

			<Dialog open={Boolean(selected)} onOpenChange={open => !open && setSelected(null)}>
				<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
					<DialogHeader>
						<DialogTitle>Audit evidence detail</DialogTitle>
						<DialogDescription>
							This view is read-only. Values are masked before they are displayed or exported.
						</DialogDescription>
					</DialogHeader>
					{selected ? (
						<div className="space-y-4">
							<div className="bg-muted/50 grid gap-3 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-3">
								<div>
									<div className="text-muted-foreground text-xs">Date / time</div>
									<div>{formatDate(selected.createdAt)}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">User</div>
									<div>{selected.userName ?? "System"}</div>
									<div className="text-muted-foreground text-xs">
										{selected.userId ?? "No user ID"} · {selected.userRole ?? "No role"}
									</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Activity</div>
									<div>{selected.activity}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Entity / source</div>
									<div>
										{selected.entityName} · {selected.entityId ?? "—"}
									</div>
									<div className="font-mono text-xs">
										{selected.reference ?? "No document reference"}
									</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Terminal / IP</div>
									<div>Terminal {selected.terminalId ?? "—"}</div>
									<div className="text-muted-foreground text-xs">
										{selected.ipAddress ?? "No IP metadata"}
									</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Module / action</div>
									<div>
										{selected.module} · {selected.action}
									</div>
								</div>
							</div>
							<div className="rounded-lg border">
								<div className="border-b px-4 py-3 font-medium">Values of data involved</div>
								<Table sizing="natural">
									<TableHeader>
										<TableRow>
											<TableHead>Field</TableHead>
											<TableHead>Before</TableHead>
											<TableHead>After</TableHead>
										</TableRow>
									</TableHeader>
									<TableBody>
										{changes(selected).map(change => (
											<TableRow key={change.field}>
												<TableCell className="font-mono text-xs">{change.field}</TableCell>
												<TableCell
													className={
														change.changed ? "text-muted-foreground" : "text-muted-foreground"
													}
												>
													{change.before}
												</TableCell>
												<TableCell
													className={change.changed ? "font-medium" : "text-muted-foreground"}
												>
													{change.after}
												</TableCell>
											</TableRow>
										))}
										{changes(selected).length === 0 ? (
											<TableRow>
												<TableCell colSpan={3} className="text-muted-foreground h-20 text-center">
													No before/after fields were captured for this event.
												</TableCell>
											</TableRow>
										) : null}
									</TableBody>
								</Table>
							</div>
							{selected.userAgent ? (
								<p className="text-muted-foreground text-xs break-all">
									User agent: {selected.userAgent}
								</p>
							) : null}
						</div>
					) : null}
					<DialogFooter>
						<Button type="button" variant="outline" onClick={() => setSelected(null)}>
							Close
						</Button>
						{selected?.sourceHref ? (
							<Button nativeButton={false} render={<Link href={selected.sourceHref as never} />}>
								Open source
							</Button>
						) : null}
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
