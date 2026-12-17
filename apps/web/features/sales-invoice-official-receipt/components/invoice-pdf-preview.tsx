"use client"

import { useEffect, useRef, useState } from "react"

import { Button } from "@/core/components/ui/button"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { StoredDocumentViewer } from "@/features/transaction-documents/components/stored-document-viewer"

import {
	DEFAULT_RECEIPT_TEMPLATE,
	type ReceiptPreviewData,
	type ReceiptTemplateSettings,
} from "../lib/receipt-template"
import { ReceiptDocument } from "./receipt-document"

interface InvoicePdfPreviewProps {
	receipt?: ReceiptPreviewData
	template?: ReceiptTemplateSettings
	invoiceId?: number
	documentNumber?: string
	onExport?: () => Promise<unknown>
	readOnly?: boolean
	workspaceUserId?: string
	workspaceCompanyId?: string
	fitToContainer?: boolean
	documentOnly?: boolean
	/** A saved draft has no issued copy: show it as it is now, not its queued archive copy. */
	draft?: boolean
}

/** Persisted records use immutable stored PDFs; unsaved drafts remain live previews. */
export function InvoicePdfPreview(props: InvoicePdfPreviewProps) {
	// A read-only account may not ask for a render, so it keeps the saved copy.
	if (props.invoiceId && props.draft && props.documentOnly && props.readOnly === false)
		return <DraftInvoiceDocument key={props.invoiceId} invoiceId={props.invoiceId} />
	return props.invoiceId ? (
		<StoredDocumentViewer
			invoiceId={props.invoiceId}
			onExport={props.onExport}
			readOnly={props.readOnly ?? true}
			workspaceUserId={props.workspaceUserId}
			workspaceCompanyId={props.workspaceCompanyId}
			documentOnly={props.documentOnly}
			legacyInvoicePreview={
				props.documentOnly ? undefined : (
					<CurrentInvoicePdfPreview
						{...props}
						onExport={props.readOnly === false ? props.onExport : undefined}
					/>
				)
			}
		/>
	) : (
		<CurrentInvoicePdfPreview {...props} />
	)
}

const DRAFT_PDF_ERROR = "Unable to open the draft invoice. Please retry."

function DraftInvoiceDocument({ invoiceId }: { invoiceId: number }) {
	const [url, setUrl] = useState<string | null>(null)
	const [error, setError] = useState<string | null>(null)
	const [attempt, setAttempt] = useState(0)
	useEffect(() => {
		const controller = new AbortController()
		let objectUrl: string | undefined
		setUrl(null)
		setError(null)
		void (async () => {
			try {
				const response = await fetch("/api/accounting/invoice-pdf", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ id: invoiceId }),
					signal: controller.signal,
				})
				if (!response.ok) {
					const body = await response.json().catch(() => null)
					const message = getApiErrorMessage(body, DRAFT_PDF_ERROR)
					throw new Error(message === "Internal server error" ? DRAFT_PDF_ERROR : message)
				}
				if (!response.headers.get("content-type")?.includes("application/pdf"))
					throw new Error(DRAFT_PDF_ERROR)
				const blob = await response.blob()
				if (controller.signal.aborted) return
				objectUrl = URL.createObjectURL(blob)
				setUrl(objectUrl)
			} catch (failure) {
				if (controller.signal.aborted) return
				setError(
					!navigator.onLine
						? "Connect to the internet to open the draft invoice."
						: failure instanceof Error && !(failure instanceof TypeError)
							? failure.message
							: DRAFT_PDF_ERROR
				)
			}
		})()
		return () => {
			controller.abort()
			if (objectUrl) URL.revokeObjectURL(objectUrl)
		}
	}, [invoiceId, attempt])

	if (url)
		return (
			<iframe
				title="Draft invoice PDF"
				data-draft-invoice-preview=""
				src={`${url}#toolbar=0&navpanes=0&scrollbar=0&view=Fit&zoom=page-fit`}
				className="bg-popover h-full min-h-0 w-full flex-1 border-0"
			/>
		)
	return (
		<div
			role={error ? "alert" : "status"}
			className="text-muted-foreground flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm"
		>
			{error ? (
				<>
					<p>{error}</p>
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={() => setAttempt(value => value + 1)}
					>
						Retry
					</Button>
				</>
			) : (
				<>
					<span aria-hidden="true" className="invoice-loading-icon" />
					<p className="sr-only">Loading draft invoice…</p>
				</>
			)}
		</div>
	)
}

/** The embedded preview and download use the exact same PDF bytes. */
export function CurrentInvoicePdfPreview({
	receipt,
	template,
	invoiceId,
	documentNumber,
	onExport,
	fitToContainer = false,
}: InvoicePdfPreviewProps) {
	const liveDraft = !invoiceId && Boolean(receipt)
	const fitDraft = fitToContainer && liveDraft
	const payload = JSON.stringify(invoiceId ? { id: invoiceId } : { receipt })
	const [result, setResult] = useState<{ payload: string; url: string } | null>(null)
	const [error, setError] = useState<string | null>(null)
	const [attempt, setAttempt] = useState(0)
	const [exporting, setExporting] = useState(false)
	const [exportError, setExportError] = useState<string | null>(null)
	const exportRequest = useRef<object | null>(null)
	const generation = useRef<AbortController | null>(null)
	const generatedUrls = useRef<string[]>([])
	const ready = result?.payload === payload ? result : null
	useEffect(() => {
		if (liveDraft) {
			generation.current = null
			return
		}
		const controller = new AbortController()
		generation.current = controller
		exportRequest.current = null
		let url: string | undefined
		setResult(null)
		setError(null)
		setExportError(null)
		setExporting(false)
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
					const fallback = "Unable to generate the invoice PDF. Please retry."
					const message = getApiErrorMessage(body, fallback)
					throw new Error(message === "Internal server error" ? fallback : message)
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
	}, [payload, attempt, liveDraft])
	useEffect(() => {
		const urls = generatedUrls.current
		return () => {
			for (const item of urls) URL.revokeObjectURL(item)
		}
	}, [])
	async function pdfUrl(signal?: AbortSignal) {
		const response = await fetch("/api/accounting/invoice-pdf", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ receipt }),
			signal,
		})
		if (!response.ok) {
			const body = await response.json().catch(() => null)
			const fallback = "Unable to generate the invoice PDF. Please retry."
			const message = getApiErrorMessage(body, fallback)
			throw new Error(message === "Internal server error" ? fallback : message)
		}
		if (!response.headers.get("content-type")?.includes("application/pdf"))
			throw new Error("The server did not return a PDF.")
		return URL.createObjectURL(await response.blob())
	}
	async function openFullSize() {
		if (exportRequest.current) return
		const request = {}
		exportRequest.current = request
		setExporting(true)
		setExportError(null)
		try {
			const href = await pdfUrl()
			if (exportRequest.current !== request) {
				URL.revokeObjectURL(href)
				return
			}
			generatedUrls.current.push(href)
			window.open(href, "_blank", "noopener,noreferrer")
		} catch (error) {
			if (exportRequest.current === request) {
				const fallback = "Unable to generate the invoice PDF. Please retry."
				const message = getApiErrorMessage(error, fallback)
				setExportError(message === "Internal server error" ? fallback : message)
			}
		} finally {
			if (exportRequest.current === request) {
				exportRequest.current = null
				setExporting(false)
			}
		}
	}
	async function download() {
		if (exportRequest.current || (!ready && !liveDraft)) return
		const request = {}
		const controller = generation.current
		exportRequest.current = request
		setExporting(true)
		setExportError(null)
		let timeout: ReturnType<typeof setTimeout> | undefined
		try {
			if (onExport) {
				await Promise.race([
					onExport(),
					new Promise<never>((_, reject) => {
						timeout = setTimeout(
							() =>
								reject(new Error("The export could not be recorded in time. Please try again.")),
							30_000
						)
					}),
				])
			}
			if (controller?.signal.aborted || exportRequest.current !== request) return
			const href = ready?.url ?? (await pdfUrl(controller?.signal))
			if (controller?.signal.aborted || exportRequest.current !== request) {
				if (!ready) URL.revokeObjectURL(href)
				return
			}
			const link = document.createElement("a")
			link.href = href
			link.download = `invoice-${String(documentNumber || receipt?.documentNo || invoiceId || "preview").replace(/[^a-zA-Z0-9_-]/g, "-")}.pdf`
			link.click()
			if (!ready) generatedUrls.current.push(href)
		} catch (error) {
			if (!controller?.signal.aborted && exportRequest.current === request) {
				const fallback = "Unable to record this invoice export. Please try again."
				const message = getApiErrorMessage(error, fallback)
				setExportError(message === "Internal server error" ? fallback : message)
			}
		} finally {
			if (timeout) clearTimeout(timeout)
			if (exportRequest.current === request) {
				exportRequest.current = null
				if (!controller?.signal.aborted) setExporting(false)
			}
		}
	}
	return (
		<div
			className={
				fitDraft
					? "flex h-full max-h-full min-h-0 max-w-full min-w-0 flex-col gap-2 overflow-hidden"
					: "max-w-full min-w-0 space-y-3"
			}
		>
			<div className="flex shrink-0 flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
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
				) : liveDraft ? (
					<Button
						type="button"
						variant="link"
						size="sm"
						className="text-primary h-auto px-0 text-xs font-medium underline underline-offset-4 sm:ml-auto"
						onClick={() => void openFullSize()}
						disabled={exporting}
					>
						Open full size
					</Button>
				) : null}
				<Button
					type="button"
					size="sm"
					onClick={download}
					disabled={(!ready && !liveDraft) || exporting}
				>
					{exporting ? "Exporting…" : "Download / Export PDF"}
				</Button>
			</div>
			{exportError ? (
				<div role="alert" className="text-destructive rounded-lg border p-4 text-sm">
					{exportError}
					<Button
						type="button"
						variant="outline"
						className="ml-3"
						onClick={download}
						disabled={exporting}
					>
						Retry export
					</Button>
				</div>
			) : null}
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
			{liveDraft && receipt ? (
				<div
					data-testid="live-invoice-preview"
					className={
						fitDraft
							? "min-h-0 w-full max-w-full flex-1 overflow-hidden rounded-lg border bg-white"
							: "h-[60dvh] min-h-64 w-full max-w-full overflow-auto rounded-lg border bg-white sm:h-[65dvh] sm:min-h-[420px]"
					}
				>
					<ReceiptDocument
						receipt={receipt}
						template={template ?? DEFAULT_RECEIPT_TEMPLATE}
						fitToContainer={fitDraft}
					/>
				</div>
			) : ready ? (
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
