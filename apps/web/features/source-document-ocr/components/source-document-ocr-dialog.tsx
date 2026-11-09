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
import { Textarea } from "@/core/components/ui/textarea"

import { invoiceOcrLineReviewMessages } from "../lib/invoice-ocr-mapping"
import {
	captureCameraFrame,
	createCameraFrameSampler,
	startLiveCameraScanner,
	type LiveCameraStatus,
} from "../lib/live-camera"
import {
	invoiceOcrReviewFields,
	isInvoiceOcrReadyForAutoApply,
	isOcrResult,
	validateOcrFile,
} from "../lib/ocr-client"
import { uploadOcrDocument } from "../lib/ocr-upload"

export type SourceDocumentOcrType =
	"invoices" | "purchase-invoices" | "receipts" | "bank-statements" | "time-sheets"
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
	hasHandwriting?: boolean
	extractionMethod?: "pdf-text" | "paddleocr"
}
type Props = {
	type: SourceDocumentOcrType
	open: boolean
	onOpenChange: (open: boolean) => void
	onApply: (result: SourceDocumentOcrResult, file?: File) => void
	autoApply?: boolean
}
const TITLES: Record<SourceDocumentOcrType, string> = {
	"invoices": "Invoice",
	"purchase-invoices": "Purchase Invoice",
	"receipts": "Receipt",
	"bank-statements": "Bank Statement",
	"time-sheets": "Time Sheet",
}
const FIELD_LABELS: Record<string, string> = {
	customer_tin: "Customer TIN",
	vendor_tin: "Supplier TIN",
	vendor_name: "Supplier name",
	vendor_address: "Supplier address",
	document_date: "Invoice date",
	invoice_number: "Invoice number",
	total_amount_due: "Total amount due",
	vat_amount: "VAT amount",
}
function labelForField(key: string) {
	return (
		FIELD_LABELS[key] ??
		key.replace(/_/g, " ").replace(/\b\w/g, character => character.toUpperCase())
	)
}
function confidenceLabel(field: SourceDocumentOcrField) {
	if (field.source === "manual") return "Edited by you"
	return field.confidence === null
		? "Review against the invoice"
		: `${Math.round(Math.max(0, Math.min(100, field.confidence)))}% confidence`
}

function containsOcrData(result: SourceDocumentOcrResult) {
	return (
		Object.values(result.fields).some(item => item.value?.trim()) ||
		result.tables.some(table => table.rows.some(row => row.some(cell => cell.trim())))
	)
}

// A merchant name or stray number alone must not end automatic scanning.
function isReadableCameraInvoice(result: SourceDocumentOcrResult) {
	const value = (key: string) => Boolean(result.fields[key]?.value?.trim())
	return (
		value("invoice_number") &&
		value("total_amount_due") &&
		(value("document_date") ||
			value(result.documentType === "purchase-invoices" ? "vendor_name" : "customer_name"))
	)
}

async function readOcrDocument(type: SourceDocumentOcrType, file: File, signal: AbortSignal) {
	const payload = await uploadOcrDocument(type, file, signal)
	if (!isOcrResult(payload) || payload.documentType !== type)
		throw new Error(
			"The recognition service returned an incomplete result. Please scan the invoice again."
		)
	return {
		...payload,
		warnings: [
			...new Set([
				...payload.warnings,
				...invoiceOcrLineReviewMessages(payload, type === "purchase-invoices"),
			]),
		],
	}
}

export function SourceDocumentOcrDialog({
	type,
	open,
	onOpenChange,
	onApply,
	autoApply = false,
}: Props) {
	const [file, setFile] = useState<File | null>(null)
	const [previewUrl, setPreviewUrl] = useState<string | null>(null)
	const [result, setResult] = useState<SourceDocumentOcrResult | null>(null)
	const [isLoading, setIsLoading] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [isCameraOpen, setIsCameraOpen] = useState(false)
	const [cameraView, setCameraView] = useState(false)
	const [isCapturing, setIsCapturing] = useState(false)
	const [cameraReady, setCameraReady] = useState(false)
	const [cameraError, setCameraError] = useState<string | null>(null)
	const [cameraStatus, setCameraStatus] = useState<LiveCameraStatus | null>(null)
	const [recognitionMs, setRecognitionMs] = useState<number | null>(null)
	const uploadRef = useRef<HTMLInputElement>(null)
	const videoRef = useRef<HTMLVideoElement>(null)
	const cameraStreamRef = useRef<MediaStream | null>(null)
	const requestRef = useRef<AbortController | null>(null)
	const captureRevisionRef = useRef<number | null>(null)
	const revisionRef = useRef(0)
	const openRef = useRef(open)
	const typeRef = useRef(type)
	const cameraTypeRef = useRef(type)
	const liveScannerRef = useRef<ReturnType<typeof startLiveCameraScanner> | null>(null)
	const applyRef = useRef({ autoApply, onApply, onOpenChange })
	const appliedRef = useRef(false)
	const supportsCamera = type === "invoices" || type === "purchase-invoices"

	const cancelScan = useCallback(() => {
		revisionRef.current += 1
		liveScannerRef.current?.stop()
		liveScannerRef.current = null
		requestRef.current?.abort()
		requestRef.current = null
	}, [])
	const stopCamera = useCallback(() => {
		liveScannerRef.current?.stop()
		liveScannerRef.current = null
		cameraStreamRef.current?.getTracks().forEach(track => track.stop())
		cameraStreamRef.current = null
		if (videoRef.current) videoRef.current.srcObject = null
	}, [])
	const closeCamera = useCallback(() => {
		cancelScan()
		stopCamera()
		setIsCameraOpen(false)
		setCameraView(false)
		setIsCapturing(false)
		captureRevisionRef.current = null
		setCameraReady(false)
		setIsLoading(false)
	}, [cancelScan, stopCamera])
	useEffect(() => {
		applyRef.current = { autoApply, onApply, onOpenChange }
	}, [autoApply, onApply, onOpenChange])
	const acceptResult = useCallback(
		(payload: SourceDocumentOcrResult, image: File, elapsedMs: number) => {
			setFile(image)
			setResult(payload)
			setError(null)
			setRecognitionMs(elapsedMs)
			closeCamera()
			if (
				applyRef.current.autoApply &&
				!appliedRef.current &&
				isInvoiceOcrReadyForAutoApply(payload)
			) {
				appliedRef.current = true
				applyRef.current.onApply(payload, image)
				openRef.current = false
				applyRef.current.onOpenChange(false)
			}
		},
		[closeCamera]
	)

	useEffect(() => {
		openRef.current = open
		const typeChanged = typeRef.current !== type
		typeRef.current = type
		if (!open || typeChanged) {
			cancelScan()
			stopCamera()
			setFile(null)
			setResult(null)
			setError(null)
			setIsLoading(false)
			setIsCameraOpen(false)
			setCameraView(false)
			setIsCapturing(false)
			captureRevisionRef.current = null
			setCameraReady(false)
			setCameraError(null)
			setCameraStatus(null)
			setRecognitionMs(null)
			appliedRef.current = false
		}
		return cancelScan
	}, [open, type, cancelScan, stopCamera])
	useEffect(
		() => () => {
			cancelScan()
			stopCamera()
		},
		[cancelScan, stopCamera]
	)
	useEffect(() => {
		if (!file || !["image/jpeg", "image/png"].includes(file.type)) {
			setPreviewUrl(null)
			return
		}
		const url = URL.createObjectURL(file)
		setPreviewUrl(url)
		return () => URL.revokeObjectURL(url)
	}, [file])
	useEffect(() => {
		if (!isCameraOpen || !open || cameraTypeRef.current !== type) return
		let cancelled = false
		const revision = revisionRef.current
		async function startCamera() {
			if (!navigator.mediaDevices?.getUserMedia) {
				setCameraError(
					"Camera access requires HTTPS or localhost and a supported browser. You can upload a photo instead."
				)
				return
			}
			try {
				const stream = await navigator.mediaDevices.getUserMedia({
					video: {
						facingMode: { ideal: "environment" },
						width: { ideal: 2560 },
						height: { ideal: 1920 },
					},
					audio: false,
				})
				if (cancelled || !openRef.current || revision !== revisionRef.current) {
					stream.getTracks().forEach(track => track.stop())
					return
				}
				cameraStreamRef.current = stream
				if (videoRef.current) {
					videoRef.current.srcObject = stream
					const video = videoRef.current
					await video.play()
					if (
						!cancelled &&
						openRef.current &&
						revision === revisionRef.current &&
						video.readyState >= 2 &&
						video.videoWidth > 0 &&
						video.videoHeight > 0
					) {
						setCameraReady(true)
					}
				}
			} catch (caught) {
				if (cancelled || !openRef.current || revision !== revisionRef.current) return
				stopCamera()
				setCameraError(
					caught instanceof DOMException && caught.name === "NotAllowedError"
						? "Camera permission was denied. Allow camera access or upload a photo instead."
						: "We could not open the camera. Connect a camera or upload a photo instead."
				)
			}
		}
		void startCamera()
		return () => {
			cancelled = true
			stopCamera()
		}
	}, [isCameraOpen, open, type, stopCamera])
	useEffect(() => {
		const video = videoRef.current
		if (
			!isCameraOpen ||
			!cameraReady ||
			!open ||
			cameraError ||
			!video ||
			cameraTypeRef.current !== type
		)
			return
		const revision = revisionRef.current
		let scanner: ReturnType<typeof startLiveCameraScanner>
		try {
			scanner = startLiveCameraScanner({
				sample: createCameraFrameSampler(video),
				capture: attempt => captureCameraFrame(video, attempt),
				recognize: (image, signal) => readOcrDocument(type, image, signal),
				onStatus: status => {
					if (!openRef.current || revision !== revisionRef.current) return
					setCameraStatus(status)
					setIsLoading(status.phase === "reading")
				},
				onError: (caught, willRetry) => {
					if (!openRef.current || revision !== revisionRef.current) return
					if (!willRetry)
						setCameraError(
							caught instanceof Error
								? caught.message
								: "Could not read the invoice. Upload a photo instead."
						)
				},
				onResult: (payload, image, elapsedMs) => {
					if (!openRef.current || revision !== revisionRef.current) return true
					setRecognitionMs(elapsedMs)
					if (!containsOcrData(payload)) return false
					if (!isReadableCameraInvoice(payload)) {
						setFile(image)
						setResult(payload)
						return false
					}
					acceptResult(payload, image, elapsedMs)
					return true
				},
			})
			liveScannerRef.current = scanner
		} catch (caught) {
			setCameraError(
				caught instanceof Error
					? caught.message
					: "Could not read camera frames. Upload a photo instead."
			)
			return
		}
		return () => {
			scanner.stop()
			if (liveScannerRef.current === scanner) liveScannerRef.current = null
		}
	}, [isCameraOpen, cameraReady, open, cameraError, type, acceptResult])

	const fields = useMemo(() => {
		return result ? invoiceOcrReviewFields(result, type) : []
	}, [result, type])
	const fieldGroups = useMemo(() => {
		const groups = [
			{ title: "Invoice details", fields: [] as typeof fields },
			{
				title: type === "purchase-invoices" ? "Supplier" : "Customer",
				fields: [] as typeof fields,
			},
			{ title: "Printed amounts", fields: [] as typeof fields },
		]
		for (const entry of fields) {
			const key = entry[0]
			const group = /customer|vendor|supplier|business_style/.test(key)
				? 1
				: /amount|vat|sales|discount|withholding|subtotal/.test(key)
					? 2
					: 0
			groups[group]!.fields.push(entry)
		}
		return groups.filter(group => group.fields.length)
	}, [fields, type])
	const hasData = !!result && containsOcrData(result)
	const processingMessage = "Scanning invoice…"
	const processingDetail = "Reading names, line items, and totals."

	async function analyzeDocument(documentFile: File | null = file) {
		if (!documentFile) {
			setError("Choose an invoice or take a photo first.")
			return
		}
		const invalid = validateOcrFile(documentFile)
		if (invalid) {
			setError(invalid)
			return
		}
		cancelScan()
		const revision = revisionRef.current
		const controller = new AbortController()
		let timedOut = false
		const timeout = window.setTimeout(() => {
			timedOut = true
			controller.abort()
		}, 120_000)
		requestRef.current = controller
		const started = performance.now()
		setIsLoading(true)
		setError(null)
		setResult(null)
		try {
			const payload = await readOcrDocument(type, documentFile, controller.signal)
			if (openRef.current && !controller.signal.aborted && revision === revisionRef.current) {
				acceptResult(payload, documentFile, performance.now() - started)
			}
		} catch (caught) {
			if (
				(!controller.signal.aborted || timedOut) &&
				openRef.current &&
				revision === revisionRef.current
			)
				setError(
					timedOut
						? "Reading this invoice took too long. Please try again with a clear, single-page image."
						: caught instanceof TypeError
							? "We could not reach the recognition service. Check your connection and try again."
							: caught instanceof Error
								? caught.message
								: "We could not read this invoice. Please try again."
				)
		} finally {
			window.clearTimeout(timeout)
			if (revision === revisionRef.current) {
				setIsLoading(false)
				requestRef.current = null
			}
		}
	}
	function chooseFile(next: File | null, fullscreen = false) {
		if (!next) return
		cancelScan()
		closeCamera()
		setCameraError(null)
		setCameraStatus(null)
		setResult(null)
		setError(null)
		setIsLoading(false)
		setFile(null)
		setRecognitionMs(null)
		const invalid = validateOcrFile(next)
		if (invalid) {
			setError(invalid)
			return
		}
		setFile(next)
		setCameraView(fullscreen)
		void analyzeDocument(next)
	}
	async function captureCameraPhoto() {
		if (captureRevisionRef.current !== null) return
		const video = videoRef.current
		const stream = cameraStreamRef.current
		if (!video || !stream || !video.videoWidth || !video.videoHeight) {
			setCameraError("The camera is still starting. Please wait a moment.")
			return
		}
		const revision = revisionRef.current
		try {
			cancelScan()
			const capturedRevision = revisionRef.current
			captureRevisionRef.current = capturedRevision
			setIsCapturing(true)
			setIsLoading(false)
			setCameraError(null)
			const image = await captureCameraFrame(video, 1)
			if (
				!openRef.current ||
				cameraStreamRef.current !== stream ||
				capturedRevision !== revisionRef.current
			)
				return
			chooseFile(image, true)
		} catch (caught) {
			if (
				openRef.current &&
				cameraStreamRef.current === stream &&
				revision + 1 === revisionRef.current
			)
				setCameraError(
					caught instanceof Error
						? caught.message
						: "Could not capture this image. Try uploading a photo."
				)
		} finally {
			if (captureRevisionRef.current === revision + 1) {
				captureRevisionRef.current = null
				setIsCapturing(false)
			}
		}
	}
	function startCamera() {
		cameraTypeRef.current = type
		cancelScan()
		setFile(null)
		setResult(null)
		setError(null)
		setRecognitionMs(null)
		setIsLoading(false)
		setCameraError(null)
		setCameraStatus({ phase: "waiting", message: "Starting camera…" })
		setCameraReady(false)
		setCameraView(true)
		setIsCameraOpen(true)
	}
	function syncCameraReady() {
		const video = videoRef.current
		if (
			openRef.current &&
			cameraStreamRef.current &&
			video &&
			video.readyState >= 2 &&
			video.videoWidth > 0 &&
			video.videoHeight > 0
		)
			setCameraReady(true)
	}
	function changeOpen(next: boolean) {
		if (!next) {
			openRef.current = false
			closeCamera()
		}
		onOpenChange(next)
	}
	function editField(key: string, value: string) {
		setResult(previous =>
			previous
				? {
						...previous,
						fields: { ...previous.fields, [key]: { value, confidence: null, source: "manual" } },
					}
				: previous
		)
	}
	function editCell(tableIndex: number, rowIndex: number, columnIndex: number, value: string) {
		setResult(previous =>
			previous
				? {
						...previous,
						tables: previous.tables.map((table, index) =>
							index === tableIndex
								? {
										...table,
										rows: table.rows.map((row, r) =>
											r === rowIndex
												? table.headers.map((_, c) => (c === columnIndex ? value : (row[c] ?? "")))
												: row
										),
									}
								: table
						),
					}
				: previous
		)
	}
	function addLine(tableIndex?: number) {
		setResult(previous => {
			if (!previous) return previous
			if (tableIndex === undefined) {
				return {
					...previous,
					tables: [
						...previous.tables,
						{
							headers: ["Description", "Quantity", "Unit", "Unit price", "Amount"],
							rows: [["", "", "", "", ""]],
						},
					],
				}
			}
			return {
				...previous,
				tables: previous.tables.map((table, index) =>
					index === tableIndex
						? { ...table, rows: [...table.rows, table.headers.map(() => "")] }
						: table
				),
			}
		})
	}
	function removeLine(tableIndex: number, rowIndex: number) {
		setResult(previous =>
			previous
				? {
						...previous,
						tables: previous.tables.map((table, index) =>
							index === tableIndex
								? { ...table, rows: table.rows.filter((_, row) => row !== rowIndex) }
								: table
						),
					}
				: previous
		)
	}

	return (
		<Dialog open={open} onOpenChange={changeOpen}>
			<DialogContent
				data-invoice-camera={cameraView ? "true" : undefined}
				showCloseButton={!cameraView}
				className="flex max-h-[calc(100dvh-1rem)] min-h-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl"
			>
				<Label htmlFor="source-document-ocr-file" className="sr-only">
					Source document file
				</Label>
				<input
					ref={uploadRef}
					id="source-document-ocr-file"
					type="file"
					className="sr-only"
					accept=".jpg,.jpeg,.png,.tif,.tiff,.pdf,image/jpeg,image/png,image/tiff,application/pdf"
					onChange={event => {
						chooseFile(event.target.files?.[0] ?? null, cameraView)
						event.target.value = ""
					}}
				/>
				{cameraView ? (
					<>
						<DialogHeader className="relative z-10 shrink-0 border-b border-white/15 px-4 pt-[max(1rem,env(safe-area-inset-top))] pr-4 pb-3 text-left">
							<div className="flex items-center justify-between gap-3">
								<DialogTitle className="text-base font-semibold text-white">
									Scan {TITLES[type]}
								</DialogTitle>
								<Button
									type="button"
									variant="ghost"
									onClick={closeCamera}
									className="h-10 rounded-lg px-3 text-white hover:bg-white/15 hover:text-white"
								>
									<HugeiconsIcon icon={Cancel01Icon} className="size-4" />
									Close camera
								</Button>
							</div>
							<DialogDescription className="text-xs text-white/70">
								{isCameraOpen
									? "Fit the whole invoice in view. Hold steady or tap Capture invoice."
									: "Check the captured page while we read its details."}
							</DialogDescription>
						</DialogHeader>
						<div
							className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black"
							aria-busy={isLoading || isCapturing}
						>
							{isCameraOpen ? (
								<video
									ref={videoRef}
									className="absolute inset-0 h-full w-full object-contain"
									aria-label="Live invoice camera preview"
									autoPlay
									muted
									playsInline
									onLoadedMetadata={syncCameraReady}
									onLoadedData={syncCameraReady}
									onCanPlay={syncCameraReady}
									onPlaying={syncCameraReady}
								/>
							) : previewUrl ? (
								/* eslint-disable-next-line @next/next/no-img-element -- local captured image */ <img
									src={previewUrl}
									alt="Captured invoice being processed"
									className="absolute inset-0 h-full w-full object-contain"
								/>
							) : (
								<HugeiconsIcon icon={File01Icon} className="size-16 text-white/60" />
							)}
							{isLoading || isCapturing ? (
								<div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/65 p-6 text-center">
									<span className="size-8 animate-spin rounded-full border-2 border-white border-r-transparent motion-reduce:animate-none" />
									<p className="font-semibold">
										{isCapturing ? "Capturing invoice…" : processingMessage}
									</p>
									<p className="max-w-xs text-sm text-white/80">
										{isCapturing ? "Keep the full page in view." : processingDetail}
									</p>
								</div>
							) : null}
						</div>
						<div className="z-10 shrink-0 space-y-3 border-t border-white/15 bg-zinc-950 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
							<div
								role={cameraError || error ? "alert" : "status"}
								aria-live="polite"
								aria-atomic="true"
								className="text-center text-sm leading-snug text-white/90"
							>
								{cameraError ||
									error ||
									(isCapturing
										? "Capturing a clear photo…"
										: isLoading
											? processingDetail
											: cameraStatus?.message || "Ready to scan.")}
							</div>
							{isCameraOpen && result ? (
								<Button
									type="button"
									variant="outline"
									className="w-full rounded-lg border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white"
									onClick={() => {
										closeCamera()
									}}
								>
									Review captured details
								</Button>
							) : null}
							<div className="grid grid-cols-2 gap-3">
								<Button
									type="button"
									variant="outline"
									onClick={() => uploadRef.current?.click()}
									className="h-12 rounded-lg border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white"
								>
									<HugeiconsIcon icon={File01Icon} className="size-4" />
									Upload invoice
								</Button>
								{isCameraOpen ? (
									<Button
										type="button"
										onClick={() => void captureCameraPhoto()}
										disabled={!cameraReady || isCapturing}
										className="h-12 rounded-lg bg-white text-black hover:bg-white/90"
									>
										<HugeiconsIcon icon={Camera01Icon} className="size-4" />
										Capture invoice
									</Button>
								) : (
									<Button
										type="button"
										onClick={startCamera}
										className="h-12 rounded-lg bg-white text-black hover:bg-white/90"
									>
										Retake photo
									</Button>
								)}
							</div>
							{!isCameraOpen && error && file ? (
								<Button
									type="button"
									variant="ghost"
									className="w-full rounded-lg text-white hover:bg-white/15 hover:text-white"
									onClick={() => void analyzeDocument()}
								>
									Retry reading
								</Button>
							) : null}
						</div>
					</>
				) : (
					<>
						<DialogHeader className="max-h-[35dvh] shrink-0 overflow-y-auto border-b px-4 py-3 pr-10 sm:px-6 sm:py-4 sm:pr-10">
							<DialogTitle className="flex items-center gap-2">
								<HugeiconsIcon icon={File01Icon} className="text-primary size-5" />
								Scan {TITLES[type]}
							</DialogTitle>
							<DialogDescription>
								{supportsCamera
									? "Scan a full page or upload a file. Review uncertain details before filling your invoice."
									: "Upload a document, review the extracted details, then fill the form."}
							</DialogDescription>
						</DialogHeader>
						<div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
							<div className="mb-4 space-y-3" aria-live="polite">
								{" "}
								{error ? (
									<div
										role="alert"
										className="text-destructive bg-destructive/10 flex items-start gap-2 rounded-lg border p-3 text-sm"
									>
										<HugeiconsIcon icon={AlertCircleIcon} className="mt-0.5 size-4 shrink-0" />
										<span>{error}</span>
									</div>
								) : null}
								{isLoading ? (
									<div role="status" className="bg-muted/30 rounded-xl border p-6">
										<div className="flex items-center gap-3 text-sm font-medium">
											<span className="border-primary size-4 animate-spin rounded-full border-2 border-r-transparent motion-reduce:animate-none" />
											{processingMessage}
										</div>
										<p className="text-muted-foreground mt-3 text-xs leading-relaxed">
											{processingDetail} You can cancel or choose another file.
										</p>
									</div>
								) : null}
							</div>
							<div className="grid items-start gap-5 lg:grid-cols-[minmax(0,.85fr)_minmax(0,1.15fr)]">
								<div className={`min-w-0 space-y-4 ${result ? "order-2 lg:order-1" : ""}`}>
									<div className="bg-muted/30 rounded-xl border p-4">
										<div className="grid gap-2 sm:flex sm:flex-wrap">
											<Button
												type="button"
												variant="outline"
												onClick={() => uploadRef.current?.click()}
											>
												<HugeiconsIcon icon={File01Icon} className="size-4" />
												Upload invoice
											</Button>
											{supportsCamera ? (
												<Button
													type="button"
													variant="outline"
													onClick={startCamera}
													disabled={isLoading || isCameraOpen}
												>
													<HugeiconsIcon icon={Camera01Icon} className="size-4" />
													Start camera
												</Button>
											) : null}
										</div>
										<p className="text-muted-foreground mt-3 text-xs leading-relaxed">
											JPEG, PNG, TIFF or single-page PDF · Up to 5 MB. Include the full page and
											keep the text in focus. Use clear English for handwriting.
										</p>
										{supportsCamera ? (
											<p className="text-muted-foreground mt-2 text-xs leading-relaxed">
												While scanning, captured images are sent to your signed-in workspace’s
												recognition service. The camera stops after a readable result or when you
												close it.
											</p>
										) : null}
									</div>

									{file ? (
										<div className="overflow-hidden rounded-xl border">
											<div className="bg-muted/50 flex min-w-0 items-center gap-2 border-b px-3 py-2">
												<HugeiconsIcon icon={File01Icon} className="size-4 shrink-0" />
												<span
													className="min-w-0 flex-1 truncate text-xs font-medium"
													title={file.name}
												>
													{file.name}
												</span>
												<span className="text-muted-foreground text-xs">
													{(file.size / 1024 / 1024).toFixed(1)} MB
												</span>
											</div>
											{previewUrl ? (
												/* eslint-disable-next-line @next/next/no-img-element -- local user-selected object URL, never a remote asset */ <img
													src={previewUrl}
													alt="Selected invoice for reviewing extracted details"
													className="max-h-52 w-full bg-white object-contain sm:max-h-[420px]"
												/>
											) : (
												<div className="text-muted-foreground p-5 text-sm">
													Document selected. Compare the extracted details with your original file.
												</div>
											)}
											<div className="border-t p-3">
												<Button
													type="button"
													size="sm"
													variant="outline"
													onClick={() => void analyzeDocument()}
													disabled={isLoading}
												>
													{isLoading ? processingMessage : "Scan document"}
												</Button>
											</div>
										</div>
									) : (
										<div className="text-muted-foreground flex min-h-48 flex-col items-center justify-center gap-3 rounded-xl border border-dashed p-6 text-center">
											<HugeiconsIcon icon={Camera01Icon} className="size-8" />
											<p className="text-sm">Your invoice preview will appear here.</p>
											<p className="max-w-64 text-xs leading-relaxed">
												Photograph the invoice on a flat surface in good light. Keep all items, tax
												amounts and totals visible.
											</p>
										</div>
									)}
								</div>
								<div
									className={`min-w-0 space-y-4 wrap-anywhere ${result ? "order-1 lg:order-2" : ""}`}
									aria-live="polite"
									aria-busy={isLoading}
								>
									{recognitionMs !== null ? (
										<p className="text-muted-foreground text-xs">
											Last recognition: {(recognitionMs / 1000).toFixed(1)} s
											{result?.extractionMethod
												? ` · ${result.extractionMethod === "pdf-text" ? "PDF text" : "Image recognition"}`
												: ""}
											. Processing time depends on the image and connection.
										</p>
									) : null}

									{result && !isLoading ? (
										<>
											<div className="flex flex-wrap items-center justify-between gap-3">
												<h3 className="flex items-center gap-2 text-sm font-semibold">
													<HugeiconsIcon
														icon={CheckmarkCircle02Icon}
														className="text-primary size-4"
													/>
													Review extracted details
												</h3>
												<Badge variant="outline">
													{Math.round(result.overallConfidence)}% overall confidence
												</Badge>
											</div>
											{result.hasHandwriting ? (
												<p className="text-muted-foreground text-xs leading-relaxed">
													Handwriting detected. Check names, dates, quantities and amounts against
													the photo.
												</p>
											) : null}
											{result.warnings.length ? (
												<div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
													<p className="mb-1 font-semibold">Review before applying</p>
													<p>{result.warnings[0]}</p>
													{result.warnings.length > 1 ? (
														<details className="mt-2">
															<summary className="cursor-pointer font-medium">
																{result.warnings.length - 1} more review{" "}
																{result.warnings.length === 2 ? "note" : "notes"}
															</summary>
															<ul className="mt-2 space-y-2">
																{result.warnings.slice(1).map(warning => (
																	<li key={warning}>{warning}</li>
																))}
															</ul>
														</details>
													) : null}
												</div>
											) : null}
											{result.tables.map((table, tableIndex) => (
												<div key={tableIndex} className="overflow-hidden rounded-lg border">
													<div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
														<h4 className="text-xs font-semibold">
															{tableIndex === 0
																? "Detected line items"
																: `Detected table ${tableIndex + 1}`}
														</h4>
														{supportsCamera ? (
															<Button
																type="button"
																variant="outline"
																size="sm"
																onClick={() => addLine(tableIndex)}
																aria-label={`Add line to table ${tableIndex + 1}`}
															>
																Add line item
															</Button>
														) : null}
													</div>
													<div className="max-w-full overflow-x-auto overscroll-contain p-3 sm:max-h-80 sm:overflow-auto sm:p-0">
														<table
															data-app-table=""
															className="block w-full min-w-0 text-left text-xs sm:table sm:min-w-[480px]"
														>
															<thead className="bg-muted sticky top-0 hidden sm:table-header-group">
																<tr>
																	{table.headers.map((header, columnIndex) => (
																		<th key={columnIndex} className="p-2 font-medium">
																			{/^(?:amount|line amount|total amount)$/i.test(header.trim())
																				? "Scanned amount"
																				: header || `Column ${columnIndex + 1}`}
																		</th>
																	))}
																	{supportsCamera ? (
																		<th className="p-2">
																			<span className="sr-only">Actions</span>
																		</th>
																	) : null}
																</tr>
															</thead>
															<tbody className="grid gap-3 sm:table-row-group">
																{table.rows.map((row, rowIndex) => (
																	<tr
																		key={rowIndex}
																		className="grid grid-cols-2 gap-3 rounded-lg border p-3 sm:table-row sm:rounded-none sm:border-x-0 sm:p-0"
																		data-ocr-line-card=""
																	>
																		{table.headers.map((header, columnIndex) => (
																			<td
																				key={columnIndex}
																				className={`block min-w-0 p-0 sm:table-cell sm:p-1.5 ${/description|nature|particular|article|service|item/i.test(header) ? "col-span-2" : ""}`}
																			>
																				<span className="text-muted-foreground mb-1.5 block text-[11px] font-medium sm:hidden">
																					{/^(?:amount|line amount|total amount)$/i.test(
																						header.trim()
																					)
																						? "Scanned amount"
																						: header || `Column ${columnIndex + 1}`}
																				</span>
																				{/description|nature|particular|article|service|item/i.test(
																					header
																				) ? (
																					<Textarea
																						value={row[columnIndex] ?? ""}
																						aria-label={`Table ${tableIndex + 1}, row ${rowIndex + 1}, ${header || `column ${columnIndex + 1}`}`}
																						onChange={event =>
																							editCell(
																								tableIndex,
																								rowIndex,
																								columnIndex,
																								event.target.value
																							)
																						}
																						className="min-h-16 w-full min-w-0 rounded-md text-base sm:min-w-52 sm:text-xs"
																					/>
																				) : (
																					<Input
																						value={row[columnIndex] ?? ""}
																						aria-label={`Table ${tableIndex + 1}, row ${rowIndex + 1}, ${table.headers[columnIndex] || `column ${columnIndex + 1}`}`}
																						onChange={event =>
																							editCell(
																								tableIndex,
																								rowIndex,
																								columnIndex,
																								event.target.value
																							)
																						}
																						className="h-10 w-full min-w-0 rounded-md text-base sm:h-8 sm:min-w-24 sm:text-xs"
																					/>
																				)}
																			</td>
																		))}
																		{supportsCamera ? (
																			<td className="col-span-2 block p-0 text-right sm:table-cell sm:p-1.5">
																				<Button
																					type="button"
																					size="sm"
																					variant="ghost"
																					aria-label={`Remove table ${tableIndex + 1} line ${rowIndex + 1}`}
																					onClick={() => removeLine(tableIndex, rowIndex)}
																				>
																					Remove
																				</Button>
																			</td>
																		) : null}
																	</tr>
																))}
															</tbody>
														</table>
													</div>
												</div>
											))}
											{fieldGroups.map(group => (
												<section
													key={group.title}
													data-ocr-review-group={group.title}
													className="overflow-hidden rounded-xl border"
												>
													<h4 className="bg-muted/40 border-b px-3 py-2 text-xs font-semibold">
														{group.title}
													</h4>
													<div className="grid grid-cols-2 gap-x-3 gap-y-4 p-3">
														{group.fields.map(([key, item]) => (
															<div
																key={key}
																className={`min-w-0 space-y-1.5 ${/name|address|invoice_number|description/.test(key) ? "col-span-2" : ""}`}
															>
																<Label htmlFor={`ocr-field-${key}`} className="text-xs">
																	{labelForField(key)}
																</Label>
																<Input
																	id={`ocr-field-${key}`}
																	value={item.value ?? ""}
																	onChange={event => editField(key, event.target.value)}
																	placeholder="Not detected"
																	autoComplete="off"
																	className={`h-10 rounded-md text-base sm:h-9 sm:text-sm ${item.source !== "manual" && (item.confidence === null || item.confidence < 90) ? "border-amber-500/50 bg-amber-500/5" : ""}`}
																/>
																<p className="text-muted-foreground text-[10px] leading-tight">
																	{confidenceLabel(item)}
																</p>
															</div>
														))}
													</div>
												</section>
											))}
											{supportsCamera && !result.tables.length ? (
												<Button type="button" variant="outline" onClick={() => addLine()}>
													Add line item
												</Button>
											) : null}
											{!hasData ? (
												<p className="text-destructive text-xs">
													No usable details were detected. Try a clearer photo or enter the missing
													values above.
												</p>
											) : null}
											<details className="rounded-lg border p-3 text-xs">
												<summary className="cursor-pointer font-medium">
													View recognized text
												</summary>
												<pre className="text-muted-foreground mt-3 max-h-48 overflow-auto font-sans text-xs leading-relaxed wrap-anywhere whitespace-pre-wrap">
													{result.extractedText || "No text detected."}
												</pre>
											</details>
										</>
									) : !isLoading && !error ? (
										<div className="rounded-xl border p-5">
											<h3 className="text-sm font-semibold">From invoice to editable draft</h3>
											<p className="text-muted-foreground mt-3 text-sm leading-relaxed">
												Invoice details and detected items will appear here. You can correct
												uncertain values before filling the form.
											</p>
											<p className="text-muted-foreground mt-3 text-xs leading-relaxed">
												Nothing is saved or posted until you complete the invoice form.
											</p>
										</div>
									) : null}
								</div>
							</div>
						</div>
						<DialogFooter className="mx-0 mb-0 shrink-0 border-t px-4 py-3 sm:px-6 sm:py-4">
							<Button type="button" variant="outline" onClick={() => changeOpen(false)}>
								Cancel
							</Button>
							{result ? (
								<Button
									type="button"
									disabled={!hasData || isLoading || isCameraOpen}
									onClick={() => {
										if (!result || !file || appliedRef.current) return
										appliedRef.current = true
										onApply(result, file)
										changeOpen(false)
									}}
								>
									Use extracted data
								</Button>
							) : null}
						</DialogFooter>
					</>
				)}
			</DialogContent>
		</Dialog>
	)
}
