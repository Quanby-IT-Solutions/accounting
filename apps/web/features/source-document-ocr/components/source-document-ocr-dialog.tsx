"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
	AlertCircleIcon,
	Camera01Icon,
	Cancel01Icon,
	CheckmarkCircle02Icon,
	File01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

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
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"

export type SourceDocumentOcrType =
	| "invoices"
	| "purchase-invoices"
	| "receipts"
	| "bank-statements"
	| "time-sheets"

export interface SourceDocumentOcrField {
	value: string | null
	confidence: number | null
	source: string
}

export interface SourceDocumentOcrResult {
	documentType: SourceDocumentOcrType
	sourceFile: { name: string; contentType: string; size: number; key: string }
	fields: Record<string, SourceDocumentOcrField>
	tables: Array<{ headers: string[]; rows: string[][] }>
	extractedText: string
	overallConfidence: number
	warnings: string[]
}

type Props = {
	type: SourceDocumentOcrType
	open: boolean
	onOpenChange: (open: boolean) => void
	onApply: (result: SourceDocumentOcrResult) => void
}

const TITLES: Record<SourceDocumentOcrType, string> = {
	"invoices": "Invoice",
	"purchase-invoices": "Purchase Invoice",
	"receipts": "Receipt",
	"bank-statements": "Bank Statement",
	"time-sheets": "Time Sheet",
}

function labelForField(key: string) {
	return key.replace(/_/g, " ").replace(/\b\w/g, character => character.toUpperCase())
}

function confidenceLabel(confidence: number | null) {
	if (confidence === null) return "Not scored"
	return `${Math.round(confidence)}% confidence`
}

export function SourceDocumentOcrDialog({ type, open, onOpenChange, onApply }: Props) {
	const [file, setFile] = useState<File | null>(null)
	const [result, setResult] = useState<SourceDocumentOcrResult | null>(null)
	const [isLoading, setIsLoading] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [isCameraOpen, setIsCameraOpen] = useState(false)
	const [cameraError, setCameraError] = useState<string | null>(null)
	const videoRef = useRef<HTMLVideoElement>(null)
	const cameraStreamRef = useRef<MediaStream | null>(null)
	const supportsCamera = type === "invoices" || type === "purchase-invoices"

	const stopCamera = useCallback(() => {
		cameraStreamRef.current?.getTracks().forEach(track => track.stop())
		cameraStreamRef.current = null
		if (videoRef.current) videoRef.current.srcObject = null
	}, [])

	const openCamera = useCallback(() => {
		setCameraError(null)
		setIsCameraOpen(true)
	}, [])

	const closeCamera = useCallback(() => {
		stopCamera()
		setIsCameraOpen(false)
	}, [stopCamera])

	useEffect(() => {
		if (!isCameraOpen) return

		let cancelled = false
		async function startCamera() {
			if (!navigator.mediaDevices?.getUserMedia) {
				setCameraError(
					"Camera access is not available in this browser. You can upload an image instead."
				)
				return
			}

			try {
				const stream = await navigator.mediaDevices.getUserMedia({
					video: { facingMode: { ideal: "environment" } },
					audio: false,
				})
				if (cancelled) {
					stream.getTracks().forEach(track => track.stop())
					return
				}
				cameraStreamRef.current = stream
				if (videoRef.current) {
					videoRef.current.srcObject = stream
					await videoRef.current.play().catch(() => undefined)
				}
			} catch (caught) {
				if (cancelled) return
				setCameraError(
					caught instanceof DOMException && caught.name === "NotAllowedError"
						? "Camera permission was denied. Allow camera access or upload an image instead."
						: "We could not open the camera. You can upload an image instead."
				)
			}
		}

		void startCamera()
		return () => {
			cancelled = true
			stopCamera()
		}
	}, [isCameraOpen, stopCamera])

	useEffect(() => {
		if (!open) {
			setFile(null)
			setResult(null)
			setError(null)
			setIsLoading(false)
			setIsCameraOpen(false)
			setCameraError(null)
			stopCamera()
		}
	}, [open, stopCamera])

	useEffect(() => () => stopCamera(), [stopCamera])

	const fields = useMemo(
		() => Object.entries(result?.fields ?? {}).filter(([, item]) => item.value),
		[result]
	)

	async function analyzeDocument() {
		if (!file) {
			setError("Choose a JPEG, PNG, TIFF, or PDF file first.")
			return
		}
		setIsLoading(true)
		setError(null)
		setResult(null)
		try {
			const formData = new FormData()
			formData.append("file", file)
			const response = await fetch(`/api/ocr/source-document?type=${type}`, {
				method: "POST",
				body: formData,
			})
			const payload = (await response.json()) as
				| SourceDocumentOcrResult
				| { message?: string; error?: string }
			if (!response.ok) {
				throw new Error(
					"message" in payload
						? payload.message
						: "error" in payload
							? payload.error
							: "OCR failed."
				)
			}
			setResult(payload as SourceDocumentOcrResult)
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "OCR failed. Please try again.")
		} finally {
			setIsLoading(false)
		}
	}

	function captureCameraPhoto() {
		const video = videoRef.current
		if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
			setCameraError("The camera is still starting. Please wait a moment and try again.")
			return
		}

		const canvas = document.createElement("canvas")
		canvas.width = video.videoWidth
		canvas.height = video.videoHeight
		canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height)
		canvas.toBlob(
			blob => {
				if (!blob) {
					setCameraError("We could not capture the photo. Please try again or upload an image.")
					return
				}
				const documentName = type === "purchase-invoices" ? "purchase-invoice" : "sales-invoice"
				setFile(
					new File([blob], `${documentName}-camera-${Date.now()}.jpg`, { type: "image/jpeg" })
				)
				closeCamera()
			},
			"image/jpeg",
			0.92
		)
	}

	function applyResult() {
		if (!result) return
		onApply(result)
		onOpenChange(false)
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2">
						<HugeiconsIcon icon={File01Icon} className="text-primary size-5" />
						Scan {TITLES[type]}
					</DialogTitle>
					<DialogDescription>
						Upload a clear, single-page document image or PDF, or open your camera to capture it.
						Extracted values will be reviewed before they are placed in the form.
					</DialogDescription>
				</DialogHeader>

				<div className="space-y-4">
					<div className="rounded-xl border border-dashed p-4">
						<Label htmlFor="source-document-ocr-file">Source document file</Label>
						<div className="mt-2 flex flex-col gap-3">
							<Input
								id="source-document-ocr-file"
								type="file"
								capture={supportsCamera ? "environment" : undefined}
								accept=".jpg,.jpeg,.png,.tif,.tiff,.pdf,image/jpeg,image/png,image/tiff,application/pdf"
								onChange={event => setFile(event.target.files?.[0] ?? null)}
								className="w-full min-w-0"
							/>
							<div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
								{supportsCamera ? (
									<Button type="button" variant="outline" onClick={openCamera} disabled={isLoading}>
										<HugeiconsIcon icon={Camera01Icon} className="size-4" />
										Open camera
									</Button>
								) : null}
								<Button type="button" onClick={analyzeDocument} disabled={!file || isLoading}>
									<HugeiconsIcon icon={File01Icon} className="size-4" />
									{isLoading ? "Scanning…" : "Scan document"}
								</Button>
							</div>
						</div>
						<p className="text-muted-foreground mt-2 text-xs">Maximum file size: 5 MB.</p>
					</div>

					{supportsCamera && isCameraOpen ? (
						<div className="space-y-3 rounded-xl border bg-black/95 p-3">
							<div className="relative overflow-hidden rounded-lg bg-black">
								<video
									ref={videoRef}
									className="aspect-video w-full object-cover"
									aria-label="Live invoice camera preview"
									autoPlay
									muted
									playsInline
								/>
								{cameraError ? (
									<div className="absolute inset-0 grid place-items-center bg-black/75 p-5 text-center text-sm text-white">
										{cameraError}
									</div>
								) : null}
							</div>
							<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
								<Button type="button" variant="outline" onClick={closeCamera}>
									<HugeiconsIcon icon={Cancel01Icon} className="size-4" />
									Close camera
								</Button>
								<Button type="button" onClick={captureCameraPhoto} disabled={!!cameraError}>
									<HugeiconsIcon icon={Camera01Icon} className="size-4" />
									Capture photo
								</Button>
							</div>
						</div>
					) : null}

					{error ? (
						<div className="text-destructive bg-destructive/10 flex items-start gap-2 rounded-lg px-3 py-2 text-sm">
							<HugeiconsIcon icon={AlertCircleIcon} className="mt-0.5 size-4 shrink-0" />
							<span>{error}</span>
						</div>
					) : null}

					{result ? (
						<div className="space-y-4">
							<div className="bg-muted/40 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
								<div className="flex min-w-0 items-center gap-2">
									<HugeiconsIcon
										icon={CheckmarkCircle02Icon}
										className="text-primary size-4 shrink-0"
									/>
									<span className="truncate text-sm font-medium">{result.sourceFile.name}</span>
								</div>
								<Badge variant={result.overallConfidence >= 80 ? "default" : "outline"}>
									{Math.round(result.overallConfidence)}% overall confidence
								</Badge>
							</div>

							{result.warnings.map(warning => (
								<div
									key={warning}
									className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300"
								>
									{warning}
								</div>
							))}

							<div className="rounded-lg border">
								<div className="border-b px-4 py-3 text-sm font-semibold">Extracted fields</div>
								<div className="grid gap-3 p-4 sm:grid-cols-2">
									{fields.length ? (
										fields.map(([key, item]) => (
											<div key={key} className="bg-muted/30 min-w-0 rounded-md p-3">
												<div className="text-muted-foreground text-xs">{labelForField(key)}</div>
												<div className="mt-1 text-sm font-medium break-words">{item.value}</div>
												<div className="text-muted-foreground mt-1 text-xs">
													{confidenceLabel(item.confidence)}
												</div>
											</div>
										))
									) : (
										<p className="text-muted-foreground text-sm">
											No labeled fields were detected.
										</p>
									)}
								</div>
							</div>

							{result.tables.length ? (
								<div className="rounded-lg border p-4">
									<div className="text-sm font-semibold">Detected tables</div>
									<p className="text-muted-foreground mt-1 text-xs">
										{result.tables.length} table{result.tables.length === 1 ? "" : "s"} detected.
										Review the source document before saving.
									</p>
								</div>
							) : null}
						</div>
					) : null}
				</div>

				<DialogFooter>
					<Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
						Cancel
					</Button>
					{result ? (
						<Button type="button" onClick={applyResult}>
							Use extracted data
						</Button>
					) : null}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)
}
