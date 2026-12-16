"use client"

import { useEffect, useRef, useState } from "react"

import {
	buildReceiptDocumentMarkup,
	RECEIPT_DOCUMENT_CSS,
	type ReceiptPreviewData,
	type ReceiptTemplateSettings,
} from "../lib/receipt-template"

type ReceiptDocumentProps = {
	className?: string
	fitToContainer?: boolean
} & (
	| { receipt: ReceiptPreviewData; template: ReceiptTemplateSettings; draftMarkup?: undefined }
	/** Another unissued document drawn with the same form styles, such as a credit memo. */
	| { draftMarkup: string; receipt?: undefined; template?: undefined }
)

export function ReceiptDocument({
	receipt,
	template,
	draftMarkup,
	className = "",
	fitToContainer = false,
}: ReceiptDocumentProps) {
	const containerRef = useRef<HTMLDivElement>(null)
	const canvasRef = useRef<HTMLDivElement>(null)
	const markup = draftMarkup ?? buildReceiptDocumentMarkup(receipt, template)
	const showDraftWatermark =
		draftMarkup !== undefined || receipt.isDraft || receipt.documentStatus === "draft"
	const [geometry, setGeometry] = useState({
		scale: fitToContainer ? 0 : 1,
		width: 536,
		height: 781.2,
	})

	useEffect(() => {
		const container = containerRef.current
		const canvas = canvasRef.current
		if (!container || !canvas) return
		let active = true
		const resize = () => {
			if (!active) return
			// Measure the untransformed canvas, including content beyond the first page.
			// A small allowance keeps fractional layout pixels inside the fitted viewport.
			const width = fitToContainer ? Math.max(536, canvas.scrollWidth, canvas.offsetWidth) + 2 : 536
			const height = fitToContainer
				? Math.max(781.2, canvas.scrollHeight, canvas.offsetHeight) + 2
				: 781.2
			const scale = Math.max(
				0,
				fitToContainer
					? Math.min(container.clientWidth / width, container.clientHeight / height)
					: Math.min(1, container.clientWidth / width)
			)
			setGeometry(current =>
				current.scale === scale && current.width === width && current.height === height
					? current
					: { scale, width, height }
			)
		}
		resize()
		const observer = new ResizeObserver(resize)
		observer.observe(container)
		if (fitToContainer) observer.observe(canvas)
		const fonts = fitToContainer ? document.fonts : undefined
		if (fitToContainer) canvas.addEventListener("load", resize, true)
		fonts?.addEventListener("loadingdone", resize)
		void fonts?.ready.then(() => {
			if (active) resize()
		})
		return () => {
			active = false
			observer.disconnect()
			canvas.removeEventListener("load", resize, true)
			fonts?.removeEventListener("loadingdone", resize)
		}
	}, [fitToContainer, markup])
	const canvas = (
		<div
			ref={canvasRef}
			className={`qb-receipt-responsive-canvas shrink-0 ${fitToContainer ? "absolute top-0 left-0" : "relative mx-auto"}`}
			style={
				fitToContainer
					? { width: 536, transform: `scale(${geometry.scale})`, transformOrigin: "top left" }
					: { width: 536, zoom: geometry.scale }
			}
		>
			<div dangerouslySetInnerHTML={{ __html: markup }} />
			{showDraftWatermark ? (
				<div className="qb-receipt-live-draft-watermark" aria-hidden>
					DRAFT - NOT ISSUED
				</div>
			) : null}
		</div>
	)

	return (
		<div
			ref={containerRef}
			data-slot="receipt-document-preview"
			data-fit-to-container={fitToContainer || undefined}
			className={`qb-receipt-preview-fit qb-receipt-responsive-document w-full max-w-full min-w-0 overflow-hidden ${fitToContainer ? "flex h-full min-h-0 items-center justify-center" : ""} ${className}`}
		>
			<style>
				{`${RECEIPT_DOCUMENT_CSS}
				@media screen {
					.qb-receipt-responsive-document .qb-receipt-document {
						zoom: 1;
					}
				}
				.qb-receipt-live-draft-watermark {
					position: absolute;
					top: 43%;
					left: 50%;
					transform: translateX(-50%) rotate(-25deg);
					font: bold 34px Arial, sans-serif;
					color: #64748b;
					opacity: 0.14;
					white-space: nowrap;
					pointer-events: none;
					z-index: 10;
				}
				@media print {
					.qb-receipt-responsive-document { overflow: visible !important; }
					.qb-receipt-responsive-canvas { width: auto !important; zoom: 1 !important; }
					.qb-receipt-responsive-stage { width: auto !important; height: auto !important; }
					.qb-receipt-responsive-canvas { position: static !important; transform: none !important; }
				}
			`}
			</style>
			{fitToContainer ? (
				<div
					className="qb-receipt-responsive-stage relative shrink-0"
					style={{
						width: geometry.width * geometry.scale,
						height: geometry.height * geometry.scale,
					}}
				>
					{canvas}
				</div>
			) : (
				canvas
			)}
		</div>
	)
}
