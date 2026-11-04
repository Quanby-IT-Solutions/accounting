"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"

import { Button } from "@/core/components/ui/button"
import { getApiUrl } from "@/core/lib/utils"

export type InvoiceBookKind = "sales-book-journal" | "cash-receipts-journal"

interface StoredDocument {
	id: string
	kind: "invoice" | "payment-receipt" | "refund-receipt"
	event: string
	status: "pending" | "ready"
	documentNumber: string
	createdAt: string
}
const eventLabels: Record<string, string> = {
	created: "Created",
	draft_created: "Draft created",
	updated: "Edited",
	draft_updated: "Draft edited",
	posted: "Issued",
	invoice_posted: "Issued",
	current_record_preserved: "Current record preserved",
	payment_recorded: "Payment recorded",
	payment_reversed: "Payment reversed",
	discount_updated: "Discount updated",
	invoice_voided: "Voided",
	invoice_refunded: "Refunded",
	sales_return: "Sales return",
}
interface ViewOperation {
	exporting: boolean
	retrying: boolean
	retryController?: AbortController
}
const idPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i

function readDocuments(payload: unknown, payment: boolean): StoredDocument[] {
	if (
		!payload ||
		typeof payload !== "object" ||
		!("documents" in payload) ||
		!Array.isArray(payload.documents)
	)
		throw new Error("The saved document list could not be read.")
	return payload.documents.filter((value): value is StoredDocument => {
		if (!value || typeof value !== "object") return false
		const item = value as StoredDocument
		return (
			typeof item.id === "string" &&
			idPattern.test(item.id) &&
			(payment
				? item.kind === "payment-receipt" || item.kind === "refund-receipt"
				: item.kind === "invoice") &&
			["pending", "ready"].includes(item.status) &&
			typeof item.documentNumber === "string" &&
			typeof item.event === "string" &&
			typeof item.createdAt === "string"
		)
	})
}

/** Preview and download the same stored bytes; never rebuild a receipt from a later invoice balance. */
export function StoredDocumentViewer({
	invoiceId,
	paymentId,
	bookSourceId,
	bookKind = "sales-book-journal",
	onExport,
	legacyInvoicePreview,
}: {
	invoiceId?: number
	paymentId?: number
	bookSourceId?: number
	bookKind?: InvoiceBookKind
	onExport?: () => Promise<unknown>
	legacyInvoicePreview?: ReactNode
}) {
	const book = bookSourceId !== undefined
	const payment = !book && typeof paymentId === "number"
	const scope = book
		? `${bookKind}/bookSourceId=${bookSourceId}`
		: payment
			? `paymentId=${paymentId}`
			: `invoiceId=${invoiceId}`
	const documentsBase = book
		? `${getApiUrl()}/looseleaf-books${bookKind === "cash-receipts-journal" ? "/cash-receipts" : ""}/source-documents/${bookSourceId}/invoice-documents`
		: `${getApiUrl()}/accounting/documents`
	const listUrl = book ? documentsBase : `${documentsBase}?${scope}`
	const label = payment ? "receipt" : "invoice"
	const [list, setList] = useState<{ scope: string; documents: StoredDocument[] } | null>(null)
	const [selectedId, setSelectedId] = useState<string | null>(null)
	const [file, setFile] = useState<{ scope: string; id: string; url: string } | null>(null)
	const [error, setError] = useState<string | null>(null)
	const [fileError, setFileError] = useState<string | null>(null)
	const [revision, setRevision] = useState(0)
	const [busy, setBusy] = useState(false)
	const [retrying, setRetrying] = useState(false)
	const operation = useRef<ViewOperation | null>(null)
	const documents = list?.scope === scope ? list.documents : null
	const selected =
		documents?.find(item => item.id === selectedId) ??
		(!payment
			? documents?.find(item => !["payment_recorded", "payment_reversed"].includes(item.event))
			: null) ??
		documents?.[0] ??
		null
	const selectedReady = selected?.status === "ready"
	const ready = file?.scope === scope && file?.id === selected?.id ? file : null
	const viewKey = `${scope}/${selected?.id ?? ""}/${ready?.url ?? ""}`
	const currentViewKey = useRef(viewKey)
	currentViewKey.current = viewKey
	useEffect(() => {
		const current: ViewOperation = { exporting: false, retrying: false }
		operation.current = current
		setBusy(false)
		setRetrying(false)
		return () => {
			current.retryController?.abort()
			if (operation.current === current) operation.current = null
		}
	}, [viewKey])

	useEffect(() => {
		const controller = new AbortController()
		let timer: ReturnType<typeof setTimeout> | undefined
		let polls = 0
		setError(null)
		async function load() {
			try {
				const response = await fetch(listUrl, {
					cache: "no-store",
					credentials: "include",
					signal: controller.signal,
				})
				if (!response.ok) throw new Error("Unable to load saved documents. Try refreshing.")
				const documents = readDocuments(await response.json(), payment)
				if (controller.signal.aborted) return
				setList({ scope, documents })
				setError(null)
				if (documents.some(item => item.status === "pending") && polls++ < 12)
					timer = setTimeout(load, 5000)
			} catch (failure) {
				if (!controller.signal.aborted)
					setError(failure instanceof Error ? failure.message : "Unable to load saved documents.")
			}
		}
		void load()
		return () => {
			controller.abort()
			if (timer) clearTimeout(timer)
		}
	}, [scope, listUrl, payment, revision])

	useEffect(() => {
		const controller = new AbortController()
		let url: string | undefined
		setFileError(null)
		setFile(null)
		if (selected && selectedReady) {
			void (async () => {
				try {
					const response = await fetch(`${documentsBase}/${selected.id}/content`, {
						cache: "no-store",
						credentials: "include",
						signal: controller.signal,
					})
					if (!response.ok || !response.headers.get("content-type")?.includes("application/pdf"))
						throw new Error(`The saved ${label} PDF is temporarily unavailable. Try refreshing.`)
					const blob = await response.blob()
					if (controller.signal.aborted) return
					url = URL.createObjectURL(blob)
					setFile({ scope, id: selected.id, url })
				} catch (failure) {
					if (!controller.signal.aborted)
						setFileError(
							failure instanceof Error ? failure.message : "Unable to open the saved PDF."
						)
				}
			})()
		}
		return () => {
			controller.abort()
			if (url) URL.revokeObjectURL(url)
		}
	}, [documentsBase, scope, selected?.id, selectedReady, label, revision])

	async function retry() {
		const current = operation.current
		if (book || !selected || !current || current.retrying || currentViewKey.current !== viewKey)
			return
		const requestedView = viewKey
		current.retrying = true
		const controller = new AbortController()
		current.retryController = controller
		setRetrying(true)
		setError(null)
		try {
			const response = await fetch(`${getApiUrl()}/accounting/documents/${selected.id}/retry`, {
				method: "POST",
				credentials: "include",
				signal: AbortSignal.any([controller.signal, AbortSignal.timeout(60_000)]),
			})
			if (!response.ok)
				throw new Error(
					"The record is saved. Its PDF is still pending; automatic retries will continue."
				)
			if (operation.current === current && currentViewKey.current === requestedView)
				setRevision(value => value + 1)
		} catch (failure) {
			if (operation.current === current && currentViewKey.current === requestedView)
				setError(failure instanceof Error ? failure.message : "PDF preparation is still pending.")
		} finally {
			current.retrying = false
			if (operation.current === current) setRetrying(false)
		}
	}

	async function download() {
		const current = operation.current
		if (!ready || !selected || !current || current.exporting) return
		const requestedView = viewKey
		current.exporting = true
		setBusy(true)
		setFileError(null)
		let timeout: ReturnType<typeof setTimeout> | undefined
		try {
			if (onExport && !book)
				await Promise.race([
					onExport(),
					new Promise<never>((_, reject) => {
						timeout = setTimeout(
							() => reject(new Error("The export could not be recorded. Please retry.")),
							30_000
						)
					}),
				])
			if (operation.current !== current || currentViewKey.current !== requestedView) return
			const link = document.createElement("a")
			link.href = ready.url
			link.download = `${label}-${selected.documentNumber.replace(/[^a-zA-Z0-9_-]/g, "-")}-${selected.id.slice(0, 8)}.pdf`
			link.click()
		} catch (failure) {
			if (operation.current === current && currentViewKey.current === requestedView)
				setFileError(failure instanceof Error ? failure.message : "Unable to download the PDF.")
		} finally {
			if (timeout) clearTimeout(timeout)
			current.exporting = false
			if (operation.current === current) setBusy(false)
		}
	}

	return (
		<div className="max-w-full min-w-0 space-y-3">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="text-sm font-medium">Saved {label} PDF</div>
				<div className="flex items-center gap-2">
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={() => setRevision(value => value + 1)}
					>
						Refresh
					</Button>
					<Button type="button" size="sm" disabled={!ready || busy} onClick={() => void download()}>
						{busy ? "Exporting…" : `Download ${label}`}
					</Button>
				</div>
			</div>
			{documents && documents.length > 1 ? (
				<label className="block space-y-1 text-xs">
					<span>Saved version</span>
					<select
						className="bg-background w-full rounded-md border p-2 text-sm"
						value={selected?.id ?? ""}
						onChange={event => setSelectedId(event.target.value)}
					>
						{documents.map(item => (
							<option key={item.id} value={item.id}>
								{item.documentNumber} · {eventLabels[item.event] ?? "Saved snapshot"} ·{" "}
								{new Date(item.createdAt).toLocaleString()}
							</option>
						))}
					</select>
				</label>
			) : null}
			{error || fileError ? (
				<div role="alert" className="text-destructive rounded-lg border p-4 text-sm">
					{error || fileError}
				</div>
			) : null}
			{documents?.length === 0 ? (
				<div className="space-y-3">
					<div className="text-muted-foreground rounded-lg border p-4 text-sm">
						There is no saved {label} PDF for this earlier record. New invoice changes and payment
						records save their documents automatically.
						{!payment && legacyInvoicePreview ? " Showing a current invoice preview below." : ""}
					</div>
					{!payment ? legacyInvoicePreview : null}
				</div>
			) : null}
			{selected && !selectedReady ? (
				<div role="status" className="bg-muted rounded-lg border p-4 text-sm">
					<p>
						The transaction is saved. Its {label} PDF is being prepared and will appear here when
						ready.
					</p>
					{book ? (
						<p className="text-muted-foreground mt-2">
							Use Refresh to check when the saved invoice is ready.
						</p>
					) : (
						<Button
							className="mt-3"
							type="button"
							variant="outline"
							disabled={retrying}
							onClick={() => void retry()}
						>
							{retrying ? "Preparing…" : "Retry PDF preparation"}
						</Button>
					)}
				</div>
			) : null}
			{ready ? (
				<iframe
					title={`Saved ${label} PDF`}
					src={`${ready.url}#view=FitH&zoom=page-width`}
					className="h-[60dvh] min-h-64 w-full rounded-lg border bg-white sm:min-h-[420px]"
				/>
			) : !error && (!documents || selectedReady) ? (
				<div
					role="status"
					className="bg-muted flex min-h-64 items-center justify-center rounded-lg border text-sm"
				>
					Loading saved {label}…
				</div>
			) : null}
		</div>
	)
}
