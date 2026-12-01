"use client"

import { useEffect, useRef, useState } from "react"

import { invoiceQrSvg } from "@repo/contracts/src/invoice-qr-svg"

import { env } from "@/env"

import { documentInvoiceQrUrl } from "../lib/invoice-qr-link"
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
}: {
	receipt: ReceiptPreviewData
	template: ReceiptTemplateSettings
	className?: string
}) {
	const containerRef = useRef<HTMLDivElement>(null)
	const [scale, setScale] = useState(1)
	const scanUrl =
		typeof receipt.invoiceId === "number"
			? documentInvoiceQrUrl(
					receipt.invoiceId,
					env.NEXT_PUBLIC_APP_URL,
					typeof window === "undefined" ? "" : window.location.origin
				)
			: ""
	const scanCode = scanUrl ? invoiceQrSvg(scanUrl) : undefined

	useEffect(() => {
		const container = containerRef.current
		if (!container) return
		const resize = () => setScale(Math.min(1, container.clientWidth / 620))
		resize()
		const observer = new ResizeObserver(resize)
		observer.observe(container)
		return () => observer.disconnect()
	}, [])

	return (
		<div
			ref={containerRef}
			data-slot="receipt-document-preview"
			className={`qb-receipt-responsive-document w-full min-w-0 max-w-full overflow-hidden ${className}`}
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
				}
				@media print {
					.qb-receipt-responsive-document { overflow: visible !important; }
					.qb-receipt-responsive-canvas { width: auto !important; zoom: 1 !important; }
				}
			`}
			</style>
			<div
				className="qb-receipt-responsive-canvas mx-auto shrink-0"
				style={{ width: 620, zoom: scale }}
				dangerouslySetInnerHTML={{
					__html: buildReceiptDocumentMarkup(receipt, template, scanCode),
				}}
			/>
		</div>
	)
}
