"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"

import { OFFLINE_SYNC_ADJUSTMENT_DOCUMENT_NAME } from "@repo/contracts/offline-serial-reconcile"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { orpc } from "@/services/orpc/client"
import { getQueryClient } from "@/services/tanstack-query/query-client"
import { FinanceSummaryStrip } from "@/features/accounting-fmis/components/finance-summary-strip"
import { useOfflineWorkspace } from "@/features/offline/components/offline-provider"

function when(value: string | null | undefined) {
	if (!value) return "—"
	const date = new Date(value)
	if (!Number.isFinite(date.getTime())) return value
	return new Intl.DateTimeFormat("en-PH", {
		timeZone: "Asia/Manila",
		dateStyle: "medium",
		timeStyle: "medium",
	}).format(date)
}

export default function OfflineReconciliationPage() {
	const offline = useOfflineWorkspace()
	const report = useQuery(orpc.einvoiceFunctional.offlineReconciliation.queryOptions())
	const [pdfError, setPdfError] = useState<string | null>(null)
	const pending = (offline?.drafts ?? []).filter(
		draft =>
			draft.status !== "synced" &&
			(draft.kind === "sales-draft" ||
				(draft.kind === "request" &&
					(Boolean(draft.offlineReference) || typeof draft.provisionalNumber === "number")))
	)
	const synced = report.data?.invoices.length ?? 0

	async function downloadNotice(id: number, documentNo: string) {
		setPdfError(null)
		try {
			const file = await getQueryClient().fetchQuery(
				orpc.einvoiceFunctional.offlineSyncNoticePdf.queryOptions({ input: { id } })
			)
			const bytes = Uint8Array.from(atob(file.pdfBase64), char => char.charCodeAt(0))
			const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }))
			const anchor = document.createElement("a")
			anchor.href = url
			anchor.download = file.filename || `${documentNo}.pdf`
			anchor.click()
			URL.revokeObjectURL(url)
		} catch (error) {
			setPdfError(error instanceof Error ? error.message : "The notice PDF was not downloaded.")
		}
	}

	function printNotice(notice: NonNullable<typeof report.data>["notices"][number]) {
		const popup = window.open("", "_blank", "noopener,noreferrer")
		if (!popup) return
		popup.document.write(
			`<title>${notice.documentName} ${notice.documentNo}</title><body><h1>${notice.documentName}</h1><p>Serial No. ${notice.documentNo}</p><p>Provisional offline number: ${notice.provisionalNumber}</p><p>Final number: ${notice.finalNumber ?? "—"}</p><p>Offline created: ${notice.offlineCreatedAt}</p><p>Sync date/time: ${notice.syncedAt}</p><p>Reason: ${notice.reason}</p><p>Device ID: ${notice.deviceId}</p><p>User: ${notice.userName ?? "—"}</p><p>Sales invoice: ${notice.salesInvoiceId ?? "—"}</p></body>`
		)
		popup.document.close()
		popup.focus()
		popup.print()
	}

	return (
		<PsmsModulePage
			title="Offline invoice reconciliation"
			description="Drafts captured on this device await server issuance. A local draft reference is separate from the official invoice number confirmed by the server."
		>
			<FinanceSummaryStrip
				items={[
					{ label: "Waiting on this device", value: pending.length },
					{ label: "Synchronized invoices", value: synced },
					{ label: OFFLINE_SYNC_ADJUSTMENT_DOCUMENT_NAME, value: report.data?.notices.length ?? 0 },
				]}
			/>
			{pdfError ? (
				<p role="alert" className="text-destructive mb-3 text-sm">
					{pdfError}
				</p>
			) : null}
			<section className="mb-6 space-y-2">
				<h2 className="text-sm font-semibold">Waiting to sync</h2>
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead>Offline draft reference</TableHead>
							<TableHead>Captured on device</TableHead>
							<TableHead>Device</TableHead>
							<TableHead>Status</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{pending.length === 0 ? (
							<TableRow>
								<TableCell colSpan={4}>
									No unsynced invoice drafts are stored on this device.
								</TableCell>
							</TableRow>
						) : (
							pending.map(row => (
								<TableRow key={row.id}>
									<TableCell>
										{row.offlineReference || "Older draft — reference not recorded"}
									</TableCell>
									<TableCell>{when(row.createdAt)}</TableCell>
									<TableCell>{row.deviceId || "—"}</TableCell>
									<TableCell>
										{row.error ||
											(row.status === "failed" ? "Needs retry" : "Draft — pending server issuance")}
									</TableCell>
								</TableRow>
							))
						)}
					</TableBody>
				</Table>
			</section>
			<section className="mb-6 space-y-2">
				<h2 className="text-sm font-semibold">Synced invoices</h2>
				{report.isError ? (
					<p role="alert" className="text-destructive text-sm">
						The reconciliation list could not be loaded.
					</p>
				) : (
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>Legacy local reference</TableHead>
								<TableHead>Server invoice number</TableHead>
								<TableHead>Captured offline</TableHead>
								<TableHead>Synced</TableHead>
								<TableHead>Device</TableHead>
								<TableHead>Status</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{(report.data?.invoices ?? []).map(row => (
								<TableRow key={row.id}>
									<TableCell>{row.provisionalNumber || "—"}</TableCell>
									<TableCell>{row.finalNumber || row.invoiceNo || "—"}</TableCell>
									<TableCell>{when(row.offlineCreatedAt)}</TableCell>
									<TableCell>{when(row.syncedAt)}</TableCell>
									<TableCell>{row.deviceId || "—"}</TableCell>
									<TableCell>{row.status}</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				)}
			</section>
			<section className="space-y-2">
				<h2 className="text-sm font-semibold">{OFFLINE_SYNC_ADJUSTMENT_DOCUMENT_NAME}</h2>
				<p className="text-muted-foreground text-xs">
					Historical notices are retained as recorded evidence. New synchronization assigns the
					official number once and preserves it on retries.
				</p>
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead>Notice SN</TableHead>
							<TableHead>Provisional</TableHead>
							<TableHead>Final</TableHead>
							<TableHead>Device</TableHead>
							<TableHead>User</TableHead>
							<TableHead></TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{(report.data?.notices ?? []).map(notice => (
							<TableRow key={notice.id}>
								<TableCell>{notice.documentNo}</TableCell>
								<TableCell>{notice.provisionalNumber}</TableCell>
								<TableCell>{notice.finalNumber || "—"}</TableCell>
								<TableCell>{notice.deviceId}</TableCell>
								<TableCell>{notice.userName || "—"}</TableCell>
								<TableCell className="space-x-2">
									<Button
										type="button"
										size="sm"
										variant="outline"
										onClick={() => printNotice(notice)}
									>
										View / print
									</Button>
									<Button
										type="button"
										size="sm"
										variant="outline"
										onClick={() => void downloadNotice(notice.id, notice.documentNo)}
									>
										PDF
									</Button>
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</section>
		</PsmsModulePage>
	)
}
