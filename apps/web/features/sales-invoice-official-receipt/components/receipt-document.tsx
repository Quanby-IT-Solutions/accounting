"use client"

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
	return (
		<div className={className}>
			<style>{RECEIPT_DOCUMENT_CSS}</style>
			<div dangerouslySetInnerHTML={{ __html: buildReceiptDocumentMarkup(receipt, template) }} />
		</div>
	)
}
