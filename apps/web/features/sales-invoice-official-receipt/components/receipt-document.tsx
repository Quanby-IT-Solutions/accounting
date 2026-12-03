"use client"

import { useEffect, useRef, useState } from "react"

import {
	buildReceiptDocumentMarkup,
	RECEIPT_DOCUMENT_CSS,
	type ReceiptPreviewData,
	type ReceiptTemplateSettings,
} from "../lib/receipt-template"

export function ReceiptDocument({
	receipt,
	template,
	className = "",
	fitToContainer = false,
}: {
	receipt: ReceiptPreviewData
	template: ReceiptTemplateSettings
	className?: string
	fitToContainer?: boolean
}) {
	const containerRef = useRef<HTMLDivElement>(null)
	const canvasRef = useRef<HTMLDivElement>(null)
	const markup = buildReceiptDocumentMarkup(receipt, template)
	const [geometry, setGeometry] = useState({
		scale: fitToContainer ? 0 : 1,
		width: fitToContainer ? 484 : 620,
		height: fitToContainer ? 0 : 880,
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
			const width = fitToContainer ? Math.max(484, canvas.scrollWidth, canvas.offsetWidth) + 2 : 620
			const height = fitToContainer
				? Math.max(0, canvas.scrollHeight, canvas.offsetHeight) + 2
				: 880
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
			className={`qb-receipt-responsive-canvas shrink-0 ${fitToContainer ? "absolute top-0 left-0" : "mx-auto"}`}
			style={
				fitToContainer
					? { width: 484, transform: `scale(${geometry.scale})`, transformOrigin: "top left" }
					: { width: 620, zoom: geometry.scale }
			}
			dangerouslySetInnerHTML={{ __html: markup }}
		/>
	)

	return (
		<div
			ref={containerRef}
			data-slot="receipt-document-preview"
			data-fit-to-container={fitToContainer || undefined}
			className={`qb-receipt-responsive-document w-full max-w-full min-w-0 overflow-hidden ${fitToContainer ? "flex h-full min-h-0 items-center justify-center" : ""} ${className}`}
		>
			<style>
				{`${RECEIPT_DOCUMENT_CSS}
				@media screen {
					.qb-receipt-responsive-document .qb-receipt-document {
						box-sizing: border-box;
						width: 620px;
						max-width: none;
						min-height: 880px;
						margin: 0;
						padding: 24px 42px;
						zoom: 1;
						overflow: visible;
					}
						.qb-receipt-responsive-document[data-fit-to-container] .qb-receipt-document {
							width: 484px;
							min-height: 0;
							padding: 8px 12px;
						}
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
