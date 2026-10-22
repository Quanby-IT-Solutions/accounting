"use client"

import { useEffect, useState } from "react"

import { Button } from "@/core/components/ui/button"

import type { ReceiptPreviewData } from "../lib/receipt-template"

/** The embedded preview and download use the exact same PDF bytes. */
export function InvoicePdfPreview({
	receipt,
	invoiceId,
	onExport,
}: {
	receipt?: ReceiptPreviewData
	invoiceId?: number
	onExport?: () => Promise<unknown>
}) {
	const payload = JSON.stringify(invoiceId ? { id: invoiceId } : { receipt })
	const [result, setResult] = useState<{ payload: string; url: string } | null>(null)
	const [error, setError] = useState<string | null>(null)
	const [attempt, setAttempt] = useState(0)
	const [exporting, setExporting] = useState(false)
	const ready = result?.payload === payload ? result : null
	useEffect(() => {
		const controller = new AbortController()
		let url: string | undefined
		setResult(null)
		setError(null)
		const timer = setTimeout(async () => {
			try {
				const response = await fetch("/api/accounting/invoice-pdf", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: payload,
					signal: controller.signal,
				})
				if (!response.ok) {
					const body = await response.json().catch(() => null)
					throw new Error(body?.message || "Unable to generate the invoice PDF.")
				}
				if (!response.headers.get("content-type")?.includes("application/pdf"))
					throw new Error("The server did not return a PDF.")
				const blob = await response.blob()
				if (controller.signal.aborted) return
				url = URL.createObjectURL(blob)
				setResult({ payload, url })
			} catch (error) {
				if (!controller.signal.aborted)
					setError(error instanceof Error ? error.message : "Unable to generate PDF.")
			}
		}, 600)
		return () => {
			clearTimeout(timer)
			controller.abort()
			if (url) URL.revokeObjectURL(url)
		}
	}, [payload, attempt])
	async function download() {
		if (!ready) return
		setExporting(true)
		try {
			await onExport?.()
			const link = document.createElement("a")
			link.href = ready.url
			link.download = `invoice-${String(receipt?.documentNo || invoiceId || "preview").replace(/[^a-zA-Z0-9_-]/g, "-")}.pdf`
			link.click()
		} catch (error) {
			setError(error instanceof Error ? error.message : "Unable to export PDF.")
		} finally {
			setExporting(false)
		}
	}
	return (
		<div className="max-w-full min-w-0 space-y-3">
			<div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
				<span className="text-muted-foreground text-xs">Invoice PDF</span>
				{ready ? (
					<a
						href={ready.url}
						target="_blank"
						rel="noopener noreferrer"
						className="text-primary text-xs font-medium underline underline-offset-4 sm:ml-auto"
					>
						Open full size
					</a>
				) : null}
				<Button type="button" size="sm" onClick={download} disabled={!ready || exporting}>
					{exporting ? "Exporting…" : "Download / Export PDF"}
				</Button>
			</div>
			{error ? (
				<div role="alert" className="text-destructive rounded-lg border p-4 text-sm">
					{error}
					<Button
						type="button"
						variant="outline"
						className="ml-3"
						onClick={() => setAttempt(value => value + 1)}
					>
						Retry
					</Button>
				</div>
			) : null}
			{ready ? (
				<iframe
					title="Invoice PDF preview"
					src={`${ready.url}#view=FitH&zoom=page-width`}
					className="h-[60dvh] min-h-64 w-full max-w-full rounded-lg border bg-white sm:h-[65dvh] sm:min-h-[420px]"
				/>
			) : !error ? (
				<div
					role="status"
					aria-label="Generating invoice PDF"
					className="bg-muted h-[60dvh] min-h-64 animate-pulse overflow-hidden rounded-lg border p-4 sm:h-[65dvh] sm:min-h-[420px] sm:p-6"
				>
					<div className="bg-background h-10 w-1/2 rounded" />
					<div className="bg-background mt-16 h-64 rounded" />
					<p className="text-muted-foreground mt-6 text-sm">Generating PDF preview…</p>
				</div>
			) : null}
		</div>
	)
}
