"use client"

import { useEffect, useRef, useState } from "react"
import Image from "next/image"

import { Button } from "@/core/components/ui/button"
import { getApiUrl } from "@/core/lib/utils"

interface SupplierAttachment {
	fileName: string
	contentType: string
	size: number | null
	isSample: boolean
}

const maxFileBytes = 5 * 1024 * 1024
const extensions: Record<string, string[]> = {
	"application/pdf": ["pdf"],
	"image/png": ["png"],
	"image/jpeg": ["jpg", "jpeg"],
	"image/webp": ["webp"],
	"image/tiff": ["tif", "tiff"],
}
const normalizeType = (value: string) => value.split(";")[0]?.trim().toLowerCase() ?? ""

function readAttachment(payload: unknown, allowSample: boolean): SupplierAttachment | null {
	const label = allowSample ? "supplier invoice" : "payment proof"
	if (!payload || typeof payload !== "object" || !("attachment" in payload))
		throw new Error(`The ${label} attachment details could not be read.`)
	if (payload.attachment === null) return null
	if (!payload.attachment || typeof payload.attachment !== "object")
		throw new Error(`The ${label} attachment details could not be read.`)
	const attachment = payload.attachment as Record<string, unknown>
	const contentType =
		typeof attachment.contentType === "string" ? normalizeType(attachment.contentType) : ""
	// SVG is allowed only for the backend's pinned, packaged seed sample; ordinary uploads exclude it.
	const isSample = allowSample && attachment.isSample === true
	if (
		typeof attachment.fileName !== "string" ||
		!attachment.fileName.trim() ||
		attachment.fileName.length > 512 ||
		(!Object.hasOwn(extensions, contentType) && !(isSample && contentType === "image/svg+xml")) ||
		(attachment.size !== null &&
			(typeof attachment.size !== "number" ||
				!Number.isSafeInteger(attachment.size) ||
				attachment.size <= 0 ||
				attachment.size > maxFileBytes))
	)
		throw new Error(`The ${label} file type or attachment details are not supported.`)
	return {
		fileName: attachment.fileName,
		contentType,
		size: attachment.size as number | null,
		isSample,
	}
}

function downloadName(attachment: SupplierAttachment) {
	const name =
		attachment.fileName
			.split(/[\\/]/)
			.at(-1)
			?.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "-")
			.trim() || "supplier-invoice"
	const accepted =
		attachment.contentType === "image/svg+xml" ? ["svg"] : extensions[attachment.contentType]!
	return accepted.includes(name.split(".").at(-1)?.toLowerCase() ?? "")
		? name
		: `${name}.${accepted[0]}`
}

/** Read the actual linked supplier upload through the Purchases Book's scoped endpoints. */
export function SupplierInvoiceAttachmentViewer({
	bookSourceId,
	documentKind = "supplier-invoice",
}: {
	bookSourceId: number
	documentKind?: "supplier-invoice" | "payment-proof"
}) {
	const proof = documentKind === "payment-proof"
	const label = proof ? "payment proof" : "supplier invoice"
	const [attempt, setAttempt] = useState(0)
	const scope = `${documentKind}/${bookSourceId}/${attempt}`
	const currentScope = useRef(scope)
	currentScope.current = scope
	const [loaded, setLoaded] = useState<{
		scope: string
		attachment: SupplierAttachment | null
		url?: string
		signal: AbortSignal
	} | null>(null)
	const [failure, setFailure] = useState<{ scope: string; message: string } | null>(null)
	const [imageFailure, setImageFailure] = useState<string | null>(null)
	const current = loaded?.scope === scope ? loaded : null
	const ready = current?.attachment && current.url ? current : null
	const error = failure?.scope === scope ? failure.message : null

	useEffect(() => {
		const controller = new AbortController()
		let url: string | undefined
		setLoaded(null)
		setFailure(null)
		setImageFailure(null)
		void (async () => {
			try {
				if (!Number.isSafeInteger(bookSourceId) || bookSourceId <= 0)
					throw new Error("The purchase journal record could not be identified.")
				const base = `${getApiUrl()}/looseleaf-books/${proof ? "cash-disbursements" : "purchases"}/source-documents/${bookSourceId}/${documentKind}`
				const options = {
					method: "GET",
					credentials: "include",
					cache: "no-store",
					redirect: "error",
					signal: controller.signal,
				} as const
				const response = await fetch(base, options)
				if (!response.ok) throw new Error(`Unable to load the ${label} attachment. Try refreshing.`)
				const attachment = readAttachment(await response.json(), !proof)
				if (controller.signal.aborted) return
				if (!attachment) {
					setLoaded({ scope, attachment: null, signal: controller.signal })
					return
				}
				const content = await fetch(`${base}/content`, options)
				if (!content.ok)
					throw new Error(`The uploaded ${label} file is unavailable. Try refreshing.`)
				if (normalizeType(content.headers.get("content-type") ?? "") !== attachment.contentType)
					throw new Error(`The uploaded ${label} file type could not be verified.`)
				const blob = await content.blob()
				if (controller.signal.aborted) return
				if (
					!blob.size ||
					blob.size > maxFileBytes ||
					(attachment.size !== null && blob.size !== attachment.size)
				)
					throw new Error(`The uploaded ${label} file is incomplete or too large.`)
				url = URL.createObjectURL(blob)
				setLoaded({ scope, attachment, url, signal: controller.signal })
			} catch (error) {
				if (!controller.signal.aborted)
					setFailure({
						scope,
						message:
							error instanceof Error ? error.message : `Unable to open the ${label} attachment.`,
					})
			}
		})()
		return () => {
			controller.abort()
			if (url) URL.revokeObjectURL(url)
		}
	}, [bookSourceId, scope, documentKind, proof, label])

	function download() {
		if (!ready?.attachment || ready.signal.aborted || currentScope.current !== scope) return
		const link = document.createElement("a")
		link.href = ready.url!
		link.download = downloadName(ready.attachment)
		link.click()
	}

	const attachment = ready?.attachment
	const cannotPreview = attachment?.contentType === "image/tiff" || imageFailure === scope
	return (
		<div className="max-w-full min-w-0 space-y-3">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="min-w-0">
					<p className="text-sm font-medium">
						{proof
							? "Uploaded proof of payment"
							: attachment?.isSample
								? "Saved sample supplier invoice"
								: "Uploaded supplier invoice"}
					</p>
					{attachment ? (
						<p className="text-muted-foreground mt-1 text-xs break-all">{attachment.fileName}</p>
					) : null}
				</div>
				<div className="flex flex-wrap items-center gap-2">
					<Button
						type="button"
						size="sm"
						variant="outline"
						onClick={() => setAttempt(value => value + 1)}
					>
						Refresh
					</Button>
					<Button type="button" size="sm" disabled={!ready} onClick={download}>
						{proof
							? "Download payment proof"
							: attachment?.isSample
								? "Download sample invoice"
								: "Download supplier invoice"}
					</Button>
				</div>
			</div>
			{error ? (
				<div role="alert" className="text-destructive rounded-lg border p-4 text-sm">
					{error}
				</div>
			) : null}
			{current?.attachment === null ? (
				<div role="status" className="text-muted-foreground rounded-lg border p-4 text-sm">
					{proof
						? "No proof of payment was uploaded for this purchase payment."
						: "No supplier invoice file was uploaded for this purchase invoice."}
				</div>
			) : null}
			{attachment?.isSample ? (
				<div className="bg-muted text-muted-foreground rounded-lg border p-4 text-sm">
					This is the saved sample document supplied with this demo record. It is not an original
					supplier upload.
				</div>
			) : null}
			{ready && attachment ? (
				attachment.contentType === "application/pdf" ? (
					<iframe
						title={proof ? "Proof of payment PDF" : "Uploaded supplier invoice PDF"}
						src={`${ready.url}#view=FitH&zoom=page-width`}
						className="h-[60dvh] min-h-64 w-full rounded-lg border bg-white sm:min-h-[420px]"
					/>
				) : cannotPreview ? (
					<div
						role="status"
						className="bg-muted text-muted-foreground rounded-lg border p-5 text-sm"
					>
						{attachment.contentType === "image/tiff"
							? "Your browser may not support TIFF previews."
							: "This image could not be previewed in your browser."}{" "}
						Download the {attachment.isSample ? "sample" : "original"} file to view it.
					</div>
				) : (
					<div className="flex justify-center overflow-auto rounded-lg border bg-white p-3">
						<Image
							src={ready.url!}
							alt={`${proof ? "Proof of payment" : "Supplier invoice"}: ${attachment.fileName}`}
							width={900}
							height={1200}
							unoptimized
							onError={() => setImageFailure(scope)}
							className="h-auto max-h-[65dvh] w-auto max-w-full object-contain"
						/>
					</div>
				)
			) : !error && !current ? (
				<div
					role="status"
					className="bg-muted text-muted-foreground flex min-h-64 items-center justify-center rounded-lg border text-sm"
				>
					Loading {label} attachment…
				</div>
			) : null}
		</div>
	)
}
