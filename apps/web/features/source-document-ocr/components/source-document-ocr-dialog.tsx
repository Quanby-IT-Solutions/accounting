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

import { isOcrResult, ocrErrorMessage, validateOcrFile } from "../lib/ocr-client"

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
}
type Props = {
	type: SourceDocumentOcrType
	open: boolean
	onOpenChange: (open: boolean) => void
	onApply: (result: SourceDocumentOcrResult, file?: File) => void
}
const TITLES: Record<SourceDocumentOcrType, string> = {
	"invoices": "Invoice",
	"purchase-invoices": "Purchase Invoice",
	"receipts": "Receipt",
	"bank-statements": "Bank Statement",
	"time-sheets": "Time Sheet",
}
const CORE_FIELDS: Partial<Record<SourceDocumentOcrType, string[]>> = {
	"invoices": [
		"invoice_number",
		"document_date",
		"customer_name",
		"customer_tin",
		"customer_address",
		"terms",
		"total_amount_due",
		"vat_amount",
	],
	"purchase-invoices": [
		"invoice_number",
		"document_date",
		"vendor_name",
		"vendor_tin",
		"vendor_address",
		"due_date",
		"terms",
		"total_amount_due",
		"vat_amount",
	],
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

export function SourceDocumentOcrDialog({ type, open, onOpenChange, onApply }: Props) {
	const [file, setFile] = useState<File | null>(null)
	const [previewUrl, setPreviewUrl] = useState<string | null>(null)
	const [result, setResult] = useState<SourceDocumentOcrResult | null>(null)
	const [isLoading, setIsLoading] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [isCameraOpen, setIsCameraOpen] = useState(false)
	const [cameraReady, setCameraReady] = useState(false)
	const [cameraError, setCameraError] = useState<string | null>(null)
	const uploadRef = useRef<HTMLInputElement>(null)
	const videoRef = useRef<HTMLVideoElement>(null)
	const cameraStreamRef = useRef<MediaStream | null>(null)
	const requestRef = useRef<AbortController | null>(null)
	const revisionRef = useRef(0)
	const openRef = useRef(open)
	const typeRef = useRef(type)
	const supportsCamera = type === "invoices" || type === "purchase-invoices"

	const cancelScan = useCallback(() => {
		revisionRef.current += 1
		requestRef.current?.abort()
		requestRef.current = null
	}, [])
	const stopCamera = useCallback(() => {
		cameraStreamRef.current?.getTracks().forEach(track => track.stop())
		cameraStreamRef.current = null
		if (videoRef.current) videoRef.current.srcObject = null
	}, [])
	const closeCamera = useCallback(() => {
		stopCamera()
		setIsCameraOpen(false)
		setCameraReady(false)
	}, [stopCamera])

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
			setCameraReady(false)
			setCameraError(null)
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
		if (!isCameraOpen || !open) return
		let cancelled = false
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
				if (cancelled) {
					stream.getTracks().forEach(track => track.stop())
					return
				}
				cameraStreamRef.current = stream
				if (videoRef.current) {
					videoRef.current.srcObject = stream
					await videoRef.current.play()
				}
			} catch (caught) {
				if (cancelled) return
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
	}, [isCameraOpen, open, stopCamera])

	const fields = useMemo(() => {
		if (!result) return []
		const core = CORE_FIELDS[type] ?? []
		const canonical = new Set([
			...core,
			...Object.keys(result.fields).filter(
				key =>
					key.includes("_") ||
					[
						"description",
						"subtotal",
						"terms",
						"amount",
						"date",
						"balance",
						"debit",
						"credit",
					].includes(key)
			),
		])
		const keys = core.length ? [...canonical] : Object.keys(result.fields)
		return keys.flatMap(key => {
			const item = result.fields[key] ?? { value: "", confidence: null, source: "text" }
			return core.includes(key) || item.value ? [[key, item] as const] : []
		})
	}, [result, type])
	const hasData =
		!!result &&
		(Object.values(result.fields).some(item => item.value?.trim()) ||
			result.tables.some(table => table.rows.some(row => row.some(cell => cell.trim()))))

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
		setIsLoading(true)
		setError(null)
		setResult(null)
		try {
			const body = new FormData()
			body.append("file", documentFile)
			const response = await fetch(`/api/ocr/source-document?type=${encodeURIComponent(type)}`, {
				method: "POST",
				body,
				signal: controller.signal,
			})
			const payload: unknown = await response.json().catch(() => null)
			if (!response.ok)
				throw new Error(
					ocrErrorMessage(
						payload,
						response.status === 413
							? "This file is too large. Choose a file smaller than 5 MB."
							: undefined
					)
				)
			if (!isOcrResult(payload) || payload.documentType !== type)
				throw new Error(
					"The recognition service returned an incomplete result. Please scan the invoice again."
				)
			if (openRef.current && revision === revisionRef.current) setResult(payload)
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
	function chooseFile(next: File | null) {
		cancelScan()
		closeCamera()
		setResult(null)
		setError(null)
		setIsLoading(false)
		setFile(null)
		if (!next) return
		const invalid = validateOcrFile(next)
		if (invalid) {
			setError(invalid)
			return
		}
		setFile(next)
		void analyzeDocument(next)
	}
	function captureCameraPhoto() {
		const video = videoRef.current
		const stream = cameraStreamRef.current
		if (!video || !stream || !video.videoWidth || !video.videoHeight) {
			setCameraError("The camera is still starting. Please wait a moment.")
			return
		}
		const canvas = document.createElement("canvas")
		canvas.width = video.videoWidth
		canvas.height = video.videoHeight
		const context = canvas.getContext("2d")
		if (!context) {
			setCameraError("Could not capture this image. Upload a photo instead.")
			return
		}
		context.drawImage(video, 0, 0, canvas.width, canvas.height)
		canvas.toBlob(
			blob => {
				if (!openRef.current || cameraStreamRef.current !== stream) return
				if (!blob) {
					setCameraError("Could not capture this image. Please try again.")
					return
				}
				chooseFile(
					new File(
						[blob],
						`${type === "purchase-invoices" ? "purchase" : "sales"}-invoice-${Date.now()}.jpg`,
						{ type: "image/jpeg" }
					)
				)
			},
			"image/jpeg",
			0.94
		)
	}
	function changeOpen(next: boolean) {
		if (!next) {
			openRef.current = false
			cancelScan()
			stopCamera()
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
			<DialogContent className="flex max-h-[calc(100dvh-1rem)] min-h-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
				<DialogHeader className="max-h-[35dvh] shrink-0 overflow-y-auto border-b px-4 py-3 pr-10 sm:px-6 sm:py-4 sm:pr-10">
					<DialogTitle className="flex items-center gap-2">
						<HugeiconsIcon icon={File01Icon} className="text-primary size-5" />
						Scan {TITLES[type]}
					</DialogTitle>
					<DialogDescription>
						Upload a printed or handwritten invoice, or take a photo. Review the details, then fill
						the form.
					</DialogDescription>
				</DialogHeader>
				<div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
					<div className="grid items-start gap-5 lg:grid-cols-[minmax(0,.85fr)_minmax(0,1.15fr)]">
						<div className="min-w-0 space-y-4">
							<div className="bg-muted/30 rounded-xl border p-4">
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
										chooseFile(event.target.files?.[0] ?? null)
										event.target.value = ""
									}}
								/>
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
											onClick={() => {
												setCameraError(null)
												setCameraReady(false)
												setIsCameraOpen(true)
											}}
											disabled={isLoading || isCameraOpen}
										>
											<HugeiconsIcon icon={Camera01Icon} className="size-4" />
											Open camera
										</Button>
									) : null}
								</div>
								<p className="text-muted-foreground mt-3 text-xs leading-relaxed">
									JPEG, PNG, TIFF or single-page PDF · Up to 5 MB. Include the full page and keep
									the text in focus. Use clear English for handwriting.
								</p>
							</div>
							{isCameraOpen ? (
								<div className="space-y-3 rounded-xl border bg-black p-3">
									<video
										ref={videoRef}
										className="max-h-[35dvh] w-full rounded-lg object-contain sm:max-h-80"
										aria-label="Live invoice camera preview"
										autoPlay
										muted
										playsInline
										onLoadedData={() => setCameraReady(true)}
									/>
									{cameraError ? (
										<p role="alert" className="px-1 text-sm text-white">
											{cameraError}
										</p>
									) : null}
									<div className="flex flex-wrap justify-end gap-2">
										<Button type="button" variant="outline" onClick={closeCamera}>
											<HugeiconsIcon icon={Cancel01Icon} className="size-4" />
											Close camera
										</Button>
										<Button
											type="button"
											onClick={captureCameraPhoto}
											disabled={!cameraReady || !!cameraError}
										>
											<HugeiconsIcon icon={Camera01Icon} className="size-4" />
											Capture photo
										</Button>
									</div>
								</div>
							) : null}
							{file ? (
								<div className="overflow-hidden rounded-xl border">
									<div className="bg-muted/50 flex min-w-0 items-center gap-2 border-b px-3 py-2">
										<HugeiconsIcon icon={File01Icon} className="size-4 shrink-0" />
										<span className="min-w-0 flex-1 truncate text-xs font-medium" title={file.name}>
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
											className="max-h-[40dvh] w-full bg-white object-contain sm:max-h-[420px]"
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
											{isLoading ? "Reading invoice…" : "Scan document"}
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
							className="min-w-0 space-y-4 wrap-anywhere"
							aria-live="polite"
							aria-busy={isLoading}
						>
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
										Reading invoice…
									</div>
									<p className="text-muted-foreground mt-3 text-xs leading-relaxed">
										Looking for invoice details, line items and amounts. You can cancel or choose
										another file.
									</p>
								</div>
							) : null}
							{result && !isLoading ? (
								<>
									<div className="flex flex-wrap items-center justify-between gap-3">
										<h3 className="flex items-center gap-2 text-sm font-semibold">
											<HugeiconsIcon icon={CheckmarkCircle02Icon} className="text-primary size-4" />
											Review extracted details
										</h3>
										<Badge variant="outline">
											{Math.round(result.overallConfidence)}% overall confidence
										</Badge>
									</div>
									{result.hasHandwriting ? (
										<p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
											Handwriting detected. Check names, dates, quantities and amounts against the
											photo.
										</p>
									) : null}
									{result.warnings.map(warning => (
										<p
											key={warning}
											className="rounded-lg bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-900 dark:text-amber-200"
										>
											{warning}
										</p>
									))}
									<div className="grid gap-3 sm:grid-cols-2">
										{fields.map(([key, item]) => (
											<div
												key={key}
												className={`min-w-0 rounded-lg border p-3 ${item.source !== "manual" && (item.confidence === null || item.confidence < 90) ? "border-amber-500/40 bg-amber-500/5" : "bg-card"}`}
											>
												<Label htmlFor={`ocr-field-${key}`} className="text-xs">
													{labelForField(key)}
												</Label>
												<Input
													id={`ocr-field-${key}`}
													value={item.value ?? ""}
													onChange={event => editField(key, event.target.value)}
													placeholder="Not detected"
													className="mt-2 text-sm"
												/>
												<p className="text-muted-foreground mt-2 text-[10px]">
													{confidenceLabel(item)}
												</p>
											</div>
										))}
									</div>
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
											<div className="max-h-64 max-w-full overflow-auto overscroll-contain">
												<table data-app-table="" className="w-full min-w-[480px] text-left text-xs">
													<thead className="bg-muted sticky top-0">
														<tr>
															{table.headers.map((header, columnIndex) => (
																<th key={columnIndex} className="p-2 font-medium">
																	{header || `Column ${columnIndex + 1}`}
																</th>
															))}
															{supportsCamera ? (
																<th className="p-2">
																	<span className="sr-only">Actions</span>
																</th>
															) : null}
														</tr>
													</thead>
													<tbody>
														{table.rows.map((row, rowIndex) => (
															<tr key={rowIndex} className="border-t">
																{table.headers.map((header, columnIndex) => (
																	<td key={columnIndex} className="p-1.5">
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
																				className="min-h-16 min-w-52 text-xs"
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
																				className="h-8 min-w-24 text-xs"
																			/>
																		)}
																	</td>
																))}
																{supportsCamera ? (
																	<td className="p-1.5">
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
										<summary className="cursor-pointer font-medium">View recognized text</summary>
										<pre className="text-muted-foreground mt-3 max-h-48 overflow-auto font-sans text-xs leading-relaxed wrap-anywhere whitespace-pre-wrap">
											{result.extractedText || "No text detected."}
										</pre>
									</details>
								</>
							) : !isLoading && !error ? (
								<div className="rounded-xl border p-5">
									<h3 className="text-sm font-semibold">From invoice to editable draft</h3>
									<p className="text-muted-foreground mt-3 text-sm leading-relaxed">
										Invoice details and detected items will appear here. You can correct uncertain
										values before filling the form.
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
								if (!result || !file) return
								onApply(result, file)
								changeOpen(false)
							}}
						>
							Use extracted data
						</Button>
					) : null}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)
}
