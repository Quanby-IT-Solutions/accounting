"use client"

import { useState } from "react"
import Link from "next/link"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { OFFLINE_SYNC_ADJUSTMENT_DOCUMENT_NAME } from "@repo/contracts/offline-serial-reconcile"

import { DataTableSkeleton } from "@/core/components/data-table/data-table-skeleton"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { Skeleton } from "@/core/components/ui/skeleton"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { orpc } from "@/services/orpc/client"
import { FinanceSummaryStrip } from "@/features/accounting-fmis/components/finance-summary-strip"
import { InvoiceReconciliationDiagnostics } from "@/features/offline/components/invoice-reconciliation-diagnostics"
import { OfflineDeviceQueue } from "@/features/offline/components/offline-device-queue"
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
	const queryClient = useQueryClient()
	const offline = useOfflineWorkspace()
	const report = useQuery({
		...orpc.einvoiceFunctional.offlineReconciliation.queryOptions(),
		networkMode: "always",
		retry: false,
	})
	const records = report.isError ? undefined : report.data
	const [pdfError, setPdfError] = useState<string | null>(null)
	const pending = (offline?.drafts ?? []).filter(
		draft =>
			draft.status !== "synced" &&
			(draft.kind === "sales-draft" ||
				(draft.kind === "request" &&
					(Boolean(draft.offlineReference) || typeof draft.provisionalNumber === "number")))
	)
	const synced = records?.invoices.length ?? 0

	async function downloadNotice(id: number, documentNo: string) {
		setPdfError(null)
		try {
			const file = await queryClient.fetchQuery({
				...orpc.einvoiceFunctional.offlineSyncNoticePdf.queryOptions({ input: { id } }),
				networkMode: "always",
				staleTime: 0,
				retry: false,
			})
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
		popup.document.title = `${notice.documentName} ${notice.documentNo}`
		const heading = popup.document.createElement("h1")
		heading.textContent = notice.documentName
		popup.document.body.append(heading)
		for (const line of [
			`Serial No. ${notice.documentNo}`,
			`Provisional offline number: ${notice.provisionalNumber}`,
			`Final number: ${notice.finalNumber ?? "—"}`,
			`Offline created: ${notice.offlineCreatedAt}`,
			`Sync date/time: ${notice.syncedAt}`,
			`Reason: ${notice.reason}`,
			`Device ID: ${notice.deviceId}`,
			`User: ${notice.userName ?? "—"}`,
			`Sales invoice: ${notice.salesInvoiceId ?? "—"}`,
		]) {
			const paragraph = popup.document.createElement("p")
			paragraph.textContent = line
			popup.document.body.append(paragraph)
		}
		popup.focus()
		popup.print()
	}

	return (
		<PsmsModulePage
			title="Offline invoice reconciliation"
			description="Drafts captured on this device await server issuance. A local draft reference is separate from the official invoice number confirmed by the server."
		>
			<p className="text-muted-foreground mb-3 text-sm">
				Local records only. Review incomplete acknowledgments below; this does not confirm BIR
				transmission, rejection, or acceptance. No numbers or invoice facts are changed here.
			</p>
			<Button
				className="mb-4"
				variant="outline"
				nativeButton={false}
				render={<Link href="/accounting/sales-invoice?status=incomplete_drafts" />}
			>
				Review incomplete drafts
			</Button>
			<FinanceSummaryStrip
				items={[
					{ label: "Waiting on this device", value: pending.length },
					{
						label: "Synchronized invoices",
						value: report.isLoading ? (
							<Skeleton className="h-6 w-16" />
						) : report.isError ? (
							"Unavailable"
						) : (
							synced
						),
					},
					{
						label: OFFLINE_SYNC_ADJUSTMENT_DOCUMENT_NAME,
						value: report.isLoading ? (
							<Skeleton className="h-6 w-16" />
						) : report.isError ? (
							"Unavailable"
						) : (
							(records?.notices.length ?? 0)
						),
					},
				]}
			/>
			<div className="mb-6">
				<OfflineDeviceQueue />
			</div>
			{pdfError ? (
				<p role="alert" className="text-destructive mb-3 text-sm">
					{pdfError}
				</p>
			) : null}
			<section className="mb-6 space-y-2">
				<h2 className="text-sm font-semibold">Synced invoices</h2>
				{report.isError ? (
					<p role="alert" className="text-destructive text-sm">
						The reconciliation list could not be loaded.
					</p>
				) : report.isLoading ? (
					<DataTableSkeleton columnCount={6} rowCount={4} showPagination={false} />
				) : (
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>Offline / legacy reference</TableHead>
								<TableHead>Server invoice number</TableHead>
								<TableHead>Captured offline</TableHead>
								<TableHead>Synced</TableHead>
								<TableHead>Device</TableHead>
								<TableHead>Status</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{(records?.invoices ?? []).map(row => (
								<TableRow key={row.id}>
									<TableCell>{row.offlineReference || row.provisionalNumber || "—"}</TableCell>
									<TableCell>{row.invoiceNo || "—"}</TableCell>
									<TableCell>{when(row.offlineCreatedAt)}</TableCell>
									<TableCell>{when(row.syncedAt)}</TableCell>
									<TableCell>{row.deviceId || "—"}</TableCell>
									<TableCell>
										{row.status}
										{row.reviewReasons?.map(reason => (
											<p key={reason} className="text-destructive text-xs">
												{reason}
											</p>
										))}
									</TableCell>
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
				{report.isError ? (
					<p role="alert" className="text-destructive text-sm">
						Historical notices could not be loaded.
					</p>
				) : report.isLoading ? (
					<DataTableSkeleton columnCount={6} rowCount={4} showPagination={false} />
				) : (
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
							{(records?.notices ?? []).map(notice => (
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
				)}
			</section>
			<InvoiceReconciliationDiagnostics />
		</PsmsModulePage>
	)
}
