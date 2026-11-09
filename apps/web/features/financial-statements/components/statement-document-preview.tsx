"use client"

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import * as XLSX from "xlsx"

import { Button } from "@/core/components/ui/button"
import { Table, TableBody, TableCell, TableRow } from "@/core/components/ui/table"
import {
	usePreviewFinancialStatementDocumentMutation,
	usePreviewFinancialStatementExportMutation,
	type FinancialStatementGenerateInput,
} from "@/features/financial-statements/api/use-financial-statements"
import { shouldShowDocumentPreviewLoading } from "@/features/financial-statements/lib/document-preview-state"

export type DocumentPreviewFormat = "pdf" | "xlsx"

type ArtifactPayload = {
	content: string
	encoding: "utf8" | "base64"
	mimeType?: string
}

const PREVIEW_TIMEOUT_MS = 30_000

function decodeContent(content: string, encoding: "utf8" | "base64") {
	if (encoding === "utf8") return new TextEncoder().encode(content)
	const binary = atob(content)
	const bytes = new Uint8Array(binary.length)
	for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
	return bytes
}

type DocumentArtifactViewProps = {
	artifact: ArtifactPayload | null
	format: DocumentPreviewFormat
	loading?: boolean
	error?: string | null
	onRetry?: () => void
	onFormatChange?: (format: DocumentPreviewFormat) => void
	onDownload?: (format: DocumentPreviewFormat) => Promise<void> | void
	emptyMessage?: string
	meta?: ReactNode
	/** full = header + format toggles; viewer = document only (sr-only label) */
	chrome?: "full" | "viewer"
}

export function DocumentArtifactView({
	artifact,
	format,
	loading = false,
	error = null,
	onRetry,
	onFormatChange,
	onDownload,
	emptyMessage = "No preview is available yet.",
	meta,
	chrome = "full",
}: DocumentArtifactViewProps) {
	const [pdfUrl, setPdfUrl] = useState<string | null>(null)
	const [excelRows, setExcelRows] = useState<string[][]>([])
	const [renderError, setRenderError] = useState<string | null>(null)

	const content = artifact?.content ?? null
	const encoding = artifact?.encoding ?? null
	const mimeType = artifact?.mimeType ?? null

	useEffect(() => {
		let objectUrl: string | null = null
		let cancelled = false
		setRenderError(null)
		setPdfUrl(null)
		setExcelRows([])

		if (content && encoding) {
			try {
				const bytes = decodeContent(content, encoding)
				if (format === "pdf") {
					objectUrl = URL.createObjectURL(
						new Blob([bytes], { type: mimeType || "application/pdf" })
					)
					if (!cancelled) setPdfUrl(objectUrl)
				} else {
					const workbook = XLSX.read(bytes, { type: "array" })
					const firstSheet = workbook.SheetNames[0]
					const sheet = firstSheet ? workbook.Sheets[firstSheet] : undefined
					const rows = sheet
						? (XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" }) as string[][])
						: []
					if (!cancelled) setExcelRows(rows)
				}
			} catch (err) {
				if (!cancelled) {
					setRenderError(
						err instanceof Error ? err.message : "Unable to render the document preview."
					)
				}
			}
		}

		return () => {
			cancelled = true
			if (objectUrl) URL.revokeObjectURL(objectUrl)
		}
	}, [content, encoding, format, mimeType])

	const excelPreview = useMemo(() => excelRows.slice(0, 40), [excelRows])
	const displayError = error || renderError
	const showLoading = shouldShowDocumentPreviewLoading({
		isPending: loading,
		hasArtifact: Boolean(content),
		error: displayError,
	})

	const viewerOnly = chrome === "viewer"
	const previewLabel =
		format === "pdf" ? "Financial statement PDF preview" : "Financial statement Excel preview"

	return (
		<section
			aria-label="Document preview"
			className={
				viewerOnly
					? "bg-background relative h-full min-h-[24rem] overflow-hidden rounded-md border"
					: "space-y-3 rounded-md border"
			}
		>
			{viewerOnly ? <h2 className="sr-only">Document preview</h2> : null}
			{!viewerOnly ? (
				<div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
					<div>
						<div className="text-sm font-semibold">Document preview</div>
						<p className="text-muted-foreground text-xs">
							Rendered from the same Excel / PDF export template.
						</p>
					</div>
					<div className="flex flex-wrap gap-2">
						{onFormatChange ? (
							<>
								<Button
									type="button"
									size="sm"
									variant={format === "pdf" ? "default" : "outline"}
									onClick={() => onFormatChange("pdf")}
								>
									PDF preview
								</Button>
								<Button
									type="button"
									size="sm"
									variant={format === "xlsx" ? "default" : "outline"}
									onClick={() => onFormatChange("xlsx")}
								>
									Excel preview
								</Button>
							</>
						) : null}
						{onDownload ? (
							<Button
								type="button"
								size="sm"
								variant="outline"
								onClick={() => void onDownload(format)}
							>
								Download {format === "pdf" ? "PDF" : "Excel"}
							</Button>
						) : null}
					</div>
				</div>
			) : null}

			{!viewerOnly && meta ? <div className="border-b px-3 py-2">{meta}</div> : null}

			<div className={viewerOnly ? "absolute inset-0" : "p-3"}>
				{showLoading ? (
					<div
						role="status"
						className={
							viewerOnly
								? "text-muted-foreground flex h-full items-center justify-center p-4 text-sm"
								: "text-muted-foreground text-sm"
						}
					>
						Loading {format === "pdf" ? "PDF" : "Excel"} preview…
					</div>
				) : displayError ? (
					<div
						role="alert"
						className={
							viewerOnly
								? "flex h-full flex-col items-center justify-center gap-2 p-4 text-center"
								: "space-y-2"
						}
					>
						<p className="text-destructive text-sm">{displayError}</p>
						{onRetry ? (
							<Button type="button" size="sm" variant="outline" onClick={onRetry}>
								Retry
							</Button>
						) : null}
					</div>
				) : format === "pdf" && pdfUrl ? (
					<iframe
						title={previewLabel}
						src={pdfUrl}
						className={
							viewerOnly
								? "bg-background h-full w-full border-0"
								: "bg-background h-[28rem] w-full rounded-md border"
						}
					/>
				) : format === "xlsx" && excelPreview.length > 0 ? (
					<div
						className={
							viewerOnly ? "h-full overflow-auto p-3" : "overflow-x-auto rounded-md border"
						}
					>
						<Table sizing="natural" className="min-w-[640px]">
							<TableBody>
								{excelPreview.map((row, rowIndex) => {
									const isColumnHeader = row.some(cell => String(cell) === "Section")
									const isTitleRow = rowIndex < 6
									const colCount = Math.max(...excelPreview.map(r => r.length), 1)
									const cells = Array.from({ length: colCount }, (_, i) => row[i] ?? "")
									const titleText = cells.map(cell => String(cell ?? "").trim()).find(Boolean) ?? ""
									return (
										<TableRow
											key={`r-${rowIndex}`}
											className={
												isColumnHeader
													? "bg-muted/60 font-semibold"
													: isTitleRow
														? "font-medium"
														: undefined
											}
										>
											{isTitleRow ? (
												<TableCell colSpan={colCount} className="text-center">
													{titleText}
												</TableCell>
											) : (
												cells.map((cell, cellIndex) => (
													<TableCell
														key={`c-${rowIndex}-${cellIndex}`}
														className={
															!isColumnHeader && cellIndex >= 2
																? "text-right tabular-nums"
																: undefined
														}
													>
														{String(cell ?? "")}
													</TableCell>
												))
											)}
										</TableRow>
									)
								})}
							</TableBody>
						</Table>
						{excelRows.length > excelPreview.length ? (
							<p className="text-muted-foreground px-3 py-2 text-xs">
								Showing the first {excelPreview.length} rows of the Excel workbook.
							</p>
						) : null}
					</div>
				) : (
					<div
						className={
							viewerOnly
								? "text-muted-foreground flex h-full items-center justify-center p-4 text-sm"
								: "text-muted-foreground text-sm"
						}
					>
						{emptyMessage}
					</div>
				)}
			</div>
		</section>
	)
}

type StatementDocumentPreviewProps = {
	runId: number
	enabled?: boolean
	onDownload?: (format: DocumentPreviewFormat) => Promise<void> | void
}

/** Detail-dialog export preview for an existing run. */
export function StatementDocumentPreview({
	runId,
	enabled = true,
	onDownload,
}: StatementDocumentPreviewProps) {
	const [format, setFormat] = useState<DocumentPreviewFormat>("pdf")
	const [refreshKey, setRefreshKey] = useState(0)
	const [artifact, setArtifact] = useState<ArtifactPayload | null>(null)
	const [error, setError] = useState<string | null>(null)
	const [pending, setPending] = useState(false)
	const previewMutation = usePreviewFinancialStatementExportMutation()
	const requestIdRef = useRef(0)

	useEffect(() => {
		if (!enabled || !runId) {
			setArtifact(null)
			setError(null)
			setPending(false)
			return
		}
		const requestId = ++requestIdRef.current
		let cancelled = false
		let timeoutId: ReturnType<typeof setTimeout> | null = null
		setError(null)
		setArtifact(null)
		setPending(true)

		timeoutId = setTimeout(() => {
			if (cancelled || requestId !== requestIdRef.current) return
			setPending(false)
			setError("Document preview timed out. Retry the PDF or Excel preview.")
		}, PREVIEW_TIMEOUT_MS)

		void (async () => {
			try {
				const result = await previewMutation.mutateAsync({ id: runId, format })
				if (cancelled || requestId !== requestIdRef.current) return
				setArtifact({
					content: result.content,
					encoding: result.encoding,
					mimeType: result.mimeType,
				})
				setPending(false)
			} catch (previewError) {
				if (cancelled || requestId !== requestIdRef.current) return
				setPending(false)
				setError(
					previewError instanceof Error
						? previewError.message
						: "Unable to load the document preview."
				)
			} finally {
				if (timeoutId) clearTimeout(timeoutId)
			}
		})()

		return () => {
			cancelled = true
			if (timeoutId) clearTimeout(timeoutId)
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [enabled, format, refreshKey, runId])

	return (
		<DocumentArtifactView
			artifact={artifact}
			format={format}
			loading={pending}
			error={error}
			onRetry={() => setRefreshKey(key => key + 1)}
			onFormatChange={setFormat}
			onDownload={onDownload}
			emptyMessage="Select a statement run to preview its export document."
		/>
	)
}

type GenerateDocumentPreviewProps = {
	input: FinancialStatementGenerateInput | null
	format: DocumentPreviewFormat
	enabled?: boolean
}

/** Generate-modal document preview from type/period selections (non-mutating). */
export function GenerateStatementDocumentPreview({
	input,
	format,
	enabled = true,
}: GenerateDocumentPreviewProps) {
	const [refreshKey, setRefreshKey] = useState(0)
	const [artifact, setArtifact] = useState<ArtifactPayload | null>(null)
	const [error, setError] = useState<string | null>(null)
	const [pending, setPending] = useState(false)
	const previewMutation = usePreviewFinancialStatementDocumentMutation()
	const requestIdRef = useRef(0)

	const inputKey = useMemo(() => {
		if (!input) return null
		return JSON.stringify({
			statementType: input.statementType,
			periodId: input.periodId,
			comparativePeriodId: input.comparativePeriodId ?? null,
			format,
		})
	}, [format, input])

	useEffect(() => {
		if (!enabled || !input || !inputKey) {
			setArtifact(null)
			setError(null)
			setPending(false)
			return
		}

		const requestId = ++requestIdRef.current
		let cancelled = false
		let timeoutId: ReturnType<typeof setTimeout> | null = null
		setError(null)
		setArtifact(null)
		setPending(true)

		timeoutId = setTimeout(() => {
			if (cancelled || requestId !== requestIdRef.current) return
			setPending(false)
			setError("Document preview timed out. Retry after the period selection settles.")
		}, PREVIEW_TIMEOUT_MS)

		void (async () => {
			try {
				const result = await previewMutation.mutateAsync({
					...input,
					format,
				})
				if (cancelled || requestId !== requestIdRef.current) return
				setArtifact({
					content: result.content,
					encoding: result.encoding,
					mimeType: result.mimeType,
				})
				setPending(false)
			} catch (previewError) {
				if (cancelled || requestId !== requestIdRef.current) return
				setPending(false)
				setError(
					previewError instanceof Error
						? previewError.message
						: "Unable to load the document preview."
				)
			} finally {
				if (timeoutId) clearTimeout(timeoutId)
			}
		})()

		return () => {
			cancelled = true
			if (timeoutId) clearTimeout(timeoutId)
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [enabled, format, inputKey, refreshKey])

	return (
		<DocumentArtifactView
			artifact={artifact}
			format={format}
			loading={pending}
			error={error}
			onRetry={() => setRefreshKey(key => key + 1)}
			chrome="viewer"
			emptyMessage={
				input
					? "No document preview is available for this selection yet."
					: "Choose a reporting period to load a live PDF / Excel preview."
			}
		/>
	)
}

export { shouldShowDocumentPreviewLoading } from "@/features/financial-statements/lib/document-preview-state"
