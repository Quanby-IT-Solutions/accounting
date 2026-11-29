"use client"

import { useEffect, useState } from "react"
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
	useAccountingAuditExportMutation,
	useAccountingAuditQuery,
	useRecordAccountingAuditOutputMutation,
	type AccountingAuditEvent,
} from "@/features/accounting-audit/api/use-accounting-audit"
import { ACCOUNTING_MODULES } from "@/features/accounting-fmis/accounting-modules"

const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === "audit-trail")!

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

function createPrintDocument(events: AccountingAuditEvent[]) {
	const generatedAt = formatDate(new Date().toISOString())
	const rows = events
		.map(
			event => `<tr>
<td>${escapeHtml(formatDate(event.createdAt))}</td>
<td>${escapeHtml(event.userName ?? "System")}<br><small>${escapeHtml(event.userId)}</small></td>
<td>${escapeHtml(event.module)}</td>
<td>${escapeHtml(event.action)}</td>
<td>${escapeHtml(event.activity)}<br><small>Ref: ${escapeHtml(event.reference)}</small></td>
<td>${escapeHtml(event.branchId)} / ${escapeHtml(event.terminalId)}</td>
</tr>`
		)
		.join("")
	return `<!doctype html><html><head><title>Audit trail evidence</title><style>
@page { size: A4 landscape; margin: 12mm; @bottom-right { content: "Page " counter(page) " of " counter(pages); font-size: 9px; } }
body { font-family: Arial, sans-serif; color: #172033; font-size: 10px; } h1 { font-size: 18px; margin: 0; } p { margin: 4px 0; color: #46536a; } table { border-collapse: collapse; width: 100%; margin-top: 14px; } th { background: #1e4c8f; color: white; text-align: left; } th, td { border: 1px solid #cdd6e5; padding: 6px; vertical-align: top; overflow-wrap: anywhere; white-space: normal; } tr { break-inside: avoid; } small { color: #59677e; } .footer { position: fixed; bottom: 0; font-size: 9px; color: #59677e; }
</style></head><body><h1>System Audit Trail Evidence</h1><p>Timezone: Asia/Manila · Generated: ${escapeHtml(generatedAt)} · Record count: ${events.length}</p><p>Scope: All company-scoped events</p><table><thead><tr><th>Date / time</th><th>User</th><th>Module</th><th>Action</th><th>Activity / reference</th><th>Branch / terminal</th></tr></thead><tbody>${rows || "<tr><td colspan='6'>No matching audit events.</td></tr>"}</tbody></table><div class="footer">Quanby Computerized Accounting System — immutable audit evidence</div></body></html>`
}

export default function AuditTrailPage() {
	const searchParams = useSearchParams()
	const [selected, setSelected] = useState<AccountingAuditEvent | null>(null)
	const [error, setError] = useState<string | null>(null)
	const query = useAccountingAuditQuery({ limit: 500 })
	const exportCsv = useAccountingAuditExportMutation()
	const recordOutput = useRecordAccountingAuditOutputMutation()
	const events = query.data ?? []
	const notificationEventId = Number(searchParams.get("event"))

	useEffect(() => {
		if (!Number.isInteger(notificationEventId) || notificationEventId < 1) return
		const notificationEvent = events.find(event => event.id === notificationEventId)
		if (notificationEvent) setSelected(notificationEvent)
	}, [events, notificationEventId])

	async function downloadCsv() {
		setError(null)
		try {
			const result = await exportCsv.mutateAsync({ limit: 2_000 })
			const url = URL.createObjectURL(new Blob([result.content], { type: result.mimeType }))
			const anchor = document.createElement("a")
			anchor.href = url
			anchor.download = result.fileName
			anchor.click()
			URL.revokeObjectURL(url)
		} catch (cause) {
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
		try {
			await recordOutput.mutateAsync({
				filters: { limit: 2_000 },
				format,
				recordCount: events.length,
			})
			popup.document.open()
			popup.document.write(createPrintDocument(events))
			popup.document.close()
			popup.focus()
			popup.print()
		} catch (cause) {
			popup.close()
			setError(cause instanceof Error ? cause.message : "Unable to record the evidence output.")
		}
	}

	return (
		<PsmsModulePage
			title={accountingModule.title}
			description="Review accounting activity recorded by the system and read from source documents. Protected values are masked; times use Asia/Manila."
			headerChildren={
				<div className="flex flex-wrap gap-2">
					<Button type="button" variant="outline" onClick={() => printEvidence("print")}>
						<HugeiconsIcon icon={File01Icon} className="mr-2 size-4" />
						Print
					</Button>
					<Button type="button" variant="outline" onClick={() => printEvidence("pdf")}>
						<HugeiconsIcon icon={File01Icon} className="mr-2 size-4" />
						Save PDF
					</Button>
					<Button type="button" onClick={downloadCsv} disabled={exportCsv.isPending}>
						<HugeiconsIcon icon={Download01Icon} className="mr-2 size-4" />
						{exportCsv.isPending ? "Preparing…" : "Export CSV"}
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				{error || query.isError ? (
					<div className="border-destructive/30 bg-destructive/5 text-destructive rounded-lg border p-3 text-sm">
						{error ??
							(query.error instanceof Error
								? query.error.message
								: "Audit evidence could not be loaded.")}
					</div>
				) : null}
				<div className="bg-card min-w-0 overflow-x-auto rounded-lg border">
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>Date / time</TableHead>
								<TableHead>User</TableHead>
								<TableHead>Module</TableHead>
								<TableHead>Activity</TableHead>
								<TableHead>Reference</TableHead>
								<TableHead>Scope</TableHead>
								<TableHead className="text-right">Evidence</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{events.map(event => (
								<TableRow key={event.id}>
									<TableCell className="whitespace-nowrap text-xs">
										{formatDate(event.createdAt)}
									</TableCell>
									<TableCell className="whitespace-normal [overflow-wrap:anywhere]">
										<div>{event.userName ?? "System"}</div>
										<div className="text-muted-foreground text-xs">
											{event.userRole ?? event.userId ?? "—"}
										</div>
									</TableCell>
									<TableCell>
										<Badge variant="outline">{event.module}</Badge>
									</TableCell>
									<TableCell className="whitespace-normal [overflow-wrap:anywhere]">
										<div className="max-w-md font-medium">{event.activity}</div>
										<div className="text-muted-foreground mt-1 text-xs">
											{event.entityName} · {event.action}
										</div>
									</TableCell>
									<TableCell className="whitespace-normal font-mono text-xs [overflow-wrap:anywhere]">
										{event.reference ?? "—"}
									</TableCell>
									<TableCell className="whitespace-normal text-xs [overflow-wrap:anywhere]">
										Branch {event.branchId ?? "all"}
										<br />
										Terminal {event.terminalId ?? "—"}
									</TableCell>
									<TableCell className="text-right">
										{event.origin === "record" ? (
											<div className="text-muted-foreground mb-1 text-xs">from record</div>
										) : null}
										<RowActionsMenu label={`Actions for ${event.reference ?? event.id}`}>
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
									</TableCell>
								</TableRow>
							))}
							{events.length === 0 ? (
								<TableRow>
									<TableCell colSpan={7} className="text-muted-foreground h-32 text-center">
										{query.isError
											? query.error instanceof Error
												? query.error.message
												: "Audit evidence could not be loaded."
											: query.isPending || query.isLoading
												? "Loading audit evidence…"
												: "No audit events are recorded for this workspace."}
									</TableCell>
								</TableRow>
							) : null}
						</TableBody>
					</Table>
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
								<p className="text-muted-foreground break-all text-xs">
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
