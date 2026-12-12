"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"

import { Button } from "@/core/components/ui/button"
import { getApiUrl } from "@/core/lib/utils"

interface StoredDocument {
	id: string
	kind: "invoice" | "payment-receipt" | "refund-receipt"
	event: string
	status: "pending" | "ready"
	documentNumber: string
	createdAt: string
	retention?: unknown
}
interface RetentionTarget {
	policy: "minimum-5-years-from-capture"
	minimumYears: 5
	capturedAt: string
	minimumUntil: string
	automaticPurge: false
	publicLinkExpiryIndependent: true
	offboardingAccess: "pending_business_policy"
}
const eventLabels: Record<string, string> = {
	created: "Created",
	draft_created: "Draft created",
	updated: "Edited",
	draft_updated: "Draft edited",
	posted: "Issued",
	invoice_posted: "Issued",
	invoice_qr_updated: "Updated copy with QR",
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
interface ViewerError {
	scope: string
	documentId?: string
	message: string
	kind?: "load" | "export"
}
const requestTimeoutMs = 30_000
const idPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const readOnlyAuditCode = "DOCUMENT_AUDIT_READ_ONLY"
const readOnlyAuditMessage =
	"The server is in read-only mode and cannot record the audit required to open this PDF. Ask your administrator to restore write access for the application server."

function record(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === "object" && !Array.isArray(value)
}

function retentionTarget(value: unknown): RetentionTarget | null {
	if (
		!record(value) ||
		value.policy !== "minimum-5-years-from-capture" ||
		value.minimumYears !== 5 ||
		value.automaticPurge !== false ||
		value.publicLinkExpiryIndependent !== true ||
		value.offboardingAccess !== "pending_business_policy" ||
		typeof value.capturedAt !== "string" ||
		typeof value.minimumUntil !== "string" ||
		!Number.isFinite(Date.parse(value.capturedAt)) ||
		!Number.isFinite(Date.parse(value.minimumUntil)) ||
		Date.parse(value.minimumUntil) < Date.parse(value.capturedAt)
	)
		return null
	return value as unknown as RetentionTarget
}
function utcTime(value: string) {
	return `${new Intl.DateTimeFormat("en-PH", { timeZone: "UTC", dateStyle: "medium", timeStyle: "medium" }).format(new Date(value))} UTC`
}

async function savedDocumentFailureCodes(response: Response): Promise<unknown[]> {
	let payload: unknown
	try {
		payload = await response.json()
	} catch {
		return []
	}
	if (!record(payload)) return []
	// Nest's exception filter preserves the document code inside error.details;
	// direct responses use the top-level code. Never display server body text.
	const error = record(payload.error) ? payload.error : undefined
	const details = error && record(error.details) ? error.details : undefined
	return [payload.code, details?.code, error?.code]
}

function savedPdfFailureMessage(codes: unknown[], label: string): string | undefined {
	for (const code of codes) {
		switch (code) {
			case readOnlyAuditCode:
				return readOnlyAuditMessage
			case "DOCUMENT_PDF_PENDING":
				return `The saved ${label} PDF is still being prepared. Retry this saved PDF in a moment.`
			case "DOCUMENT_PDF_UNAVAILABLE":
				return `The original saved ${label} PDF is unavailable. Retry this saved PDF. If this continues, ask your administrator to check its original storage copies.`
			case "DOCUMENT_PDF_INTEGRITY_FAILED":
				return `The saved ${label} PDF could not be verified. Its original file must be recovered before it can be downloaded.`
		}
	}
	return undefined
}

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
	onExport,
	legacyInvoicePreview,
	readOnly = true,
	workspaceUserId = "",
	workspaceCompanyId = "",
	documentOnly = false,
}: {
	invoiceId?: number
	paymentId?: number
	onExport?: () => Promise<unknown>
	legacyInvoicePreview?: ReactNode
	readOnly?: boolean
	workspaceUserId?: string
	workspaceCompanyId?: string
	documentOnly?: boolean
}) {
	const payment = typeof paymentId === "number"
	const recordScope = payment ? `paymentId=${paymentId}` : `invoiceId=${invoiceId}`
	const scope = `${JSON.stringify({ workspaceUserId, workspaceCompanyId })}/${recordScope}`
	const documentsBase = `${getApiUrl()}/accounting/documents`
	const listUrl = `${documentsBase}?${recordScope}`
	const label = payment ? "receipt" : "invoice"
	const [list, setList] = useState<{
		scope: string
		revision: number
		documents: StoredDocument[]
	} | null>(null)
	const [selectedId, setSelectedId] = useState<string | null>(null)
	const [file, setFile] = useState<{
		scope: string
		revision: number
		id: string
		url: string
	} | null>(null)
	const [errorState, setError] = useState<ViewerError | null>(null)
	const [fileErrorState, setFileError] = useState<ViewerError | null>(null)
	const [revision, setRevision] = useState(0)
	const [busy, setBusy] = useState(false)
	const [retrying, setRetrying] = useState(false)
	const [online, setOnline] = useState(false)
	const operation = useRef<ViewOperation | null>(null)
	const connected = online && typeof navigator !== "undefined" && navigator.onLine
	const metadataFailed = errorState?.scope === scope && errorState.kind === "load"
	const documents =
		connected && !metadataFailed && list?.scope === scope && list.revision === revision
			? list.documents
			: null
	const selected =
		documents?.find(item => item.id === selectedId) ??
		(!payment ? documents?.find(item => item.event === "invoice_qr_updated") : null) ??
		(!payment ? documents?.find(item => item.event === "invoice_posted") : null) ??
		(!payment ? documents?.find(item => item.event === "posted") : null) ??
		(!payment
			? documents?.find(item => !["payment_recorded", "payment_reversed"].includes(item.event))
			: null) ??
		documents?.[0] ??
		null
	const selectedReady = selected?.status === "ready"
	const retention = retentionTarget(selected?.retention)
	const error =
		errorState?.scope === scope &&
		(!errorState.documentId || errorState.documentId === selected?.id)
			? errorState.message
			: null
	const fileError =
		fileErrorState?.scope === scope && fileErrorState.documentId === selected?.id
			? fileErrorState.message
			: null
	const fileLoadFailed = Boolean(fileError && fileErrorState?.kind === "load")
	const ready =
		connected &&
		!metadataFailed &&
		!fileLoadFailed &&
		file?.scope === scope &&
		file.revision === revision &&
		file?.id === selected?.id
			? file
			: null
	const viewKey = `${scope}/${readOnly ? "read" : "write"}/${selected?.id ?? ""}/${ready?.url ?? ""}`
	const currentViewKey = useRef(viewKey)
	currentViewKey.current = viewKey
	useEffect(() => {
		const update = () => {
			setOnline(navigator.onLine)
			if (!navigator.onLine) {
				setList(null)
				setFile(null)
			}
		}
		update()
		window.addEventListener("online", update)
		window.addEventListener("offline", update)
		return () => {
			window.removeEventListener("online", update)
			window.removeEventListener("offline", update)
		}
	}, [])
	useEffect(() => {
		if (!connected) return
		const current: ViewOperation = { exporting: false, retrying: false }
		operation.current = current
		setBusy(false)
		setRetrying(false)
		return () => {
			current.retryController?.abort()
			if (operation.current === current) operation.current = null
		}
	}, [viewKey, connected])

	useEffect(() => {
		if (!connected) return
		const controller = new AbortController()
		let timer: ReturnType<typeof setTimeout> | undefined
		let deadline: ReturnType<typeof setTimeout> | undefined
		let polls = 0
		setError(null)
		async function load() {
			deadline = setTimeout(() => {
				if (controller.signal.aborted) return
				controller.abort()
				setError({
					scope,
					kind: "load",
					message: "Loading saved documents timed out. Refresh to try again.",
				})
				setList(null)
			}, requestTimeoutMs)
			try {
				const response = await fetch(listUrl, {
					cache: "no-store",
					credentials: "include",
					signal: controller.signal,
				})
				if (response.status === 401)
					throw new Error("Sign in again to access the saved archive in the active workspace.")
				if (response.status === 403 || response.status === 404)
					throw new Error(
						"The original saved copy could not be loaded. Access to this company or branch archive is unavailable."
					)
				if (response.status === 503) {
					const codes = await savedDocumentFailureCodes(response)
					throw new Error(
						codes.includes(readOnlyAuditCode)
							? readOnlyAuditMessage
							: "The saved document archive is temporarily unavailable. Try again shortly."
					)
				}
				if (!response.ok) throw new Error("Unable to load saved documents. Try refreshing.")
				const documents = readDocuments(await response.json(), payment)
				if (controller.signal.aborted) return
				setList({ scope, revision, documents })
				setError(null)
				if (documents.some(item => item.status === "pending") && polls++ < 12)
					timer = setTimeout(load, 5000)
			} catch (failure) {
				if (!controller.signal.aborted) {
					setList(null)
					setError({
						scope,
						kind: "load",
						message: failure instanceof Error ? failure.message : "Unable to load saved documents.",
					})
				}
			} finally {
				if (deadline) clearTimeout(deadline)
			}
		}
		void load()
		return () => {
			controller.abort()
			if (timer) clearTimeout(timer)
			if (deadline) clearTimeout(deadline)
		}
	}, [scope, listUrl, payment, revision, connected])
	useEffect(() => setSelectedId(null), [scope])

	useEffect(() => {
		const controller = new AbortController()
		let url: string | undefined
		let deadline: ReturnType<typeof setTimeout> | undefined
		setFileError(null)
		setFile(null)
		if (connected && selected && selectedReady) {
			deadline = setTimeout(() => {
				if (controller.signal.aborted) return
				controller.abort()
				setFileError({
					scope,
					documentId: selected.id,
					kind: "load",
					message: `Loading the saved ${label} PDF timed out. Retry the saved PDF to try again.`,
				})
			}, requestTimeoutMs)
			void (async () => {
				try {
					const response = await fetch(`${documentsBase}/${selected.id}/content`, {
						cache: "no-store",
						credentials: "include",
						signal: controller.signal,
					})
					if (response.status === 401)
						throw new Error(`Sign in again to open the saved ${label} PDF.`)
					if (response.status === 403)
						throw new Error(`You do not have access to this saved ${label} PDF.`)
					const unavailable = `The saved ${label} PDF is temporarily unavailable. Try refreshing.`
					if (!response.ok) {
						const codes = await savedDocumentFailureCodes(response)
						throw new Error(savedPdfFailureMessage(codes, label) ?? unavailable)
					}
					if (!response.headers.get("content-type")?.includes("application/pdf"))
						throw new Error(unavailable)
					const blob = await response.blob()
					if (controller.signal.aborted) return
					url = URL.createObjectURL(blob)
					setFile({ scope, revision, id: selected.id, url })
				} catch (failure) {
					if (!controller.signal.aborted) {
						setFile(null)
						setFileError({
							scope,
							documentId: selected.id,
							kind: "load",
							message: failure instanceof Error ? failure.message : "Unable to open the saved PDF.",
						})
					}
				} finally {
					if (deadline) clearTimeout(deadline)
				}
			})()
		}
		return () => {
			controller.abort()
			if (deadline) clearTimeout(deadline)
			if (url) URL.revokeObjectURL(url)
		}
	}, [documentsBase, scope, selected?.id, selectedReady, label, revision, connected])

	async function retry() {
		const current = operation.current
		if (
			readOnly ||
			!connected ||
			!navigator.onLine ||
			!selected ||
			!current ||
			current.retrying ||
			currentViewKey.current !== viewKey
		)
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
				setError({
					scope,
					documentId: selected.id,
					message: failure instanceof Error ? failure.message : "PDF preparation is still pending.",
				})
		} finally {
			current.retrying = false
			if (operation.current === current) setRetrying(false)
		}
	}

	async function download() {
		const current = operation.current
		if (!connected || !navigator.onLine || !ready || !selected || !current || current.exporting)
			return
		const requestedView = viewKey
		current.exporting = true
		setBusy(true)
		setFileError(null)
		let timeout: ReturnType<typeof setTimeout> | undefined
		try {
			if (onExport && !readOnly)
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
				setFileError({
					scope,
					documentId: selected.id,
					kind: "export",
					message: failure instanceof Error ? failure.message : "Unable to download the PDF.",
				})
		} finally {
			if (timeout) clearTimeout(timeout)
			current.exporting = false
			if (operation.current === current) setBusy(false)
		}
	}

	const loading = connected && !error && !fileError && (!documents || selectedReady)
	if (documentOnly) {
		const message = !connected
			? "Connect to the internet to load the saved invoice PDF."
			: error || fileError
				? error || fileError
				: documents?.length === 0
					? `No saved ${label} PDF is available for this record.`
					: selected && !selectedReady
						? `The saved ${label} PDF is being prepared.`
						: `Loading saved ${label}…`
		return (
			<div className="flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden bg-white">
				{ready ? (
					<iframe
						title={`Saved ${label} PDF`}
						data-saved-invoice-preview=""
						src={`${ready.url}#toolbar=0&navpanes=0&scrollbar=0&view=Fit&zoom=page-fit`}
						className="h-full min-h-0 w-full flex-1 border-0 bg-white"
					/>
				) : (
					<div
						role={error || fileError ? "alert" : "status"}
						className="text-muted-foreground flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm"
					>
						{loading ? <span aria-hidden="true" className="invoice-loading-icon" /> : null}
						<p className={loading ? "sr-only" : undefined}>{message}</p>
						{connected && (error || fileError || documents?.length === 0 || selected) ? (
							<Button
								type="button"
								variant="outline"
								size="sm"
								onClick={() => setRevision(value => value + 1)}
							>
								Retry invoice PDF
							</Button>
						) : null}
					</div>
				)}
			</div>
		)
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
						disabled={!connected}
						onClick={() => setRevision(value => value + 1)}
					>
						Refresh
					</Button>
					<Button type="button" size="sm" disabled={!ready || busy} onClick={() => void download()}>
						{busy ? "Exporting…" : `Download ${label}`}
					</Button>
				</div>
			</div>
			<p className="text-muted-foreground text-xs">
				Saved copies require authorized access to the active workspace. Access after workspace
				offboarding is subject to a business policy that has not yet been established.
			</p>
			{!connected ? (
				<div role="status" className="bg-muted rounded-lg border p-4 text-sm">
					Connect to the internet to verify archive access and load the original saved copy.
				</div>
			) : null}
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
			{retention ? (
				<div className="text-muted-foreground space-y-1 rounded-lg border p-3 text-xs">
					<p>Selected saved copy captured: {utcTime(retention.capturedAt)}.</p>
					<p>
						Retention target: at least five years from capture, through{" "}
						{utcTime(retention.minimumUntil)}. This target does not guarantee storage availability;
						automatic purge is disabled.
					</p>
					<p>
						A public buyer link expires after seven days. Its expiry is independent of this archive
						retention target and does not grant archive access.
					</p>
				</div>
			) : null}
			{error || fileError ? (
				<div role="alert" className="text-destructive space-y-3 rounded-lg border p-4 text-sm">
					<p>{error || fileError}</p>
					{fileLoadFailed && selected ? (
						<Button
							type="button"
							variant="outline"
							size="sm"
							disabled={!connected}
							onClick={() => {
								setSelectedId(selected.id)
								setRevision(value => value + 1)
							}}
						>
							Retry saved PDF
						</Button>
					) : null}
				</div>
			) : null}
			{connected && !error && documents?.length === 0 ? (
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
					{readOnly ? (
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
					data-saved-invoice-preview=""
					src={`${ready.url}#view=FitH&zoom=page-width`}
					className="h-[60dvh] min-h-64 w-full rounded-lg border bg-white sm:min-h-[420px]"
				/>
			) : loading ? (
				<div
					role="status"
					className="flex min-h-64 items-center justify-center rounded-lg border bg-white"
				>
					<span aria-hidden="true" className="invoice-loading-icon" />
					<span className="sr-only">Loading saved {label}…</span>
				</div>
			) : null}
		</div>
	)
}
