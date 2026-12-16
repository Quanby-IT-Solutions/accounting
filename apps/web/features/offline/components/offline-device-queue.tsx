"use client"

import type { Route } from "next"
import Link from "next/link"

import { Button } from "@/core/components/ui/button"

import type { OfflineMutation } from "../lib/types"
import { useOfflineWorkspace } from "./offline-provider"

function capturedAt(value: string) {
	const date = new Date(value)
	return Number.isFinite(date.getTime())
		? new Intl.DateTimeFormat("en-PH", {
				timeZone: "Asia/Manila",
				dateStyle: "medium",
				timeStyle: "short",
			}).format(date)
		: "Capture time needs review"
}

function serverRecordId(row: OfflineMutation) {
	const id = row.result?.recordId
	return typeof id === "string" &&
		/^[1-9]\d*$/.test(id) &&
		Number.isSafeInteger(Number(id)) &&
		Number(id) <= 2_147_483_647
		? id
		: null
}

function invoiceChange(row: OfflineMutation) {
	return (
		row.kind === "sales-draft" ||
		(row.kind === "request" &&
			(Boolean(row.offlineReference) ||
				typeof row.provisionalNumber === "number" ||
				String(row.payload?.url ?? "").includes("/sales-invoice-official-receipt/invoices")))
	)
}

/** Available on the cached Invoice header as well as the online reconciliation screen. */
export function OfflineDeviceQueue({ compact = false }: { compact?: boolean }) {
	const offline = useOfflineWorkspace()
	if (!offline?.state)
		return (
			<p className="text-muted-foreground text-sm">
				Open this company online first to prepare a secure offline workspace on this device.
			</p>
		)
	const pending = offline.drafts
	const receipts = (offline.syncedDrafts ?? []).filter(invoiceChange).slice(0, compact ? 1 : 20)
	const working = offline.busy || offline.state.syncing
	const online = offline.state.online
	const failed = pending.filter(row => row.status === "failed").length
	return (
		<section className="min-w-0 space-y-3" aria-label="Device sync queue">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<h2 className="text-sm font-semibold">Device sync queue</h2>
				<Button
					className="min-h-11"
					variant="outline"
					disabled={!online || working || pending.length === 0}
					onClick={() => void offline.sync()}
				>
					{working ? "Syncing…" : failed ? "Sync & retry failed" : "Sync now"}
				</Button>
			</div>
			<p role="status" aria-live="polite" className="text-muted-foreground text-xs">
				{pending.length} unsynced · {failed} need attention · {receipts.length} recent
				acknowledgment{receipts.length === 1 ? "" : "s"}
			</p>
			<p className="text-muted-foreground text-xs">
				Drafts stay in this browser until the server acknowledges them. Synced does not mean the
				invoice was issued or paid; finish issuance online.
			</p>
			{offline.error ? (
				<p role="alert" className="text-destructive text-xs">
					{offline.error}
				</p>
			) : null}
			<div className={compact ? "grid min-w-0 gap-3" : "grid min-w-0 gap-3 md:grid-cols-2"}>
				{[...pending, ...receipts].map(row => {
					const synced = row.status === "synced"
					const id = serverRecordId(row)
					const acknowledged = synced && id && row.result?.referenceNo?.trim()
					return (
						<article key={row.id} className="min-w-0 space-y-2 rounded-md border p-3 text-sm">
							<p className="font-medium break-words">{row.title}</p>
							<p
								className={
									row.status === "failed"
										? "text-destructive text-xs"
										: "text-muted-foreground text-xs"
								}
							>
								{synced
									? acknowledged
										? "Synced — server acknowledged"
										: "Saved local receipt needs review"
									: row.status === "failed"
										? "Needs attention"
										: "Pending sync"}
							</p>
							<p className="text-xs break-all">
								Local reference: {row.offlineReference || "Not recorded on this older change"}
							</p>
							<p className="text-muted-foreground text-xs">
								Captured (Philippines): {capturedAt(row.createdAt)}
							</p>
							{row.error ? (
								<p className="text-destructive text-xs break-words">{row.error}</p>
							) : null}
							{synced ? (
								<>
									<p className="text-xs break-all">
										Server reference: {row.result?.referenceNo || "Not recorded"}
									</p>
									{acknowledged && online ? (
										<Link
											href={
												(row.kind === "sales-draft"
													? acknowledged.startsWith("Draft #")
														? "/accounting/sales-invoice?status=draft"
														: `/accounting/sales-invoice?search=${encodeURIComponent(acknowledged)}`
													: `/accounting/sales-invoice?invoice=${id}`) as Route
											}
											prefetch={false}
											className="inline-flex min-h-11 items-center text-xs underline"
										>
											{row.kind === "sales-draft" ? "Review synced draft" : "Open server record"}
										</Link>
									) : null}
								</>
							) : (
								<Button
									className="min-h-11"
									size="sm"
									variant="outline"
									disabled={working}
									onClick={() => {
										if (
											window.confirm(
												"Remove this unsynced draft and any queued changes that depend on it from this device? This cannot be undone. Sync first to preserve it on the server."
											)
										)
											void offline.discard(row.id)
									}}
								>
									Remove local draft
								</Button>
							)}
						</article>
					)
				})}
			</div>
			{pending.length === 0 && receipts.length === 0 ? (
				<p className="text-muted-foreground text-sm">
					No invoice drafts or acknowledgment receipts are stored in this workspace on this device.
				</p>
			) : null}
		</section>
	)
}
