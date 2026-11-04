"use client"

import { SupplierInvoiceAttachmentViewer } from "./supplier-invoice-attachment-viewer"

export function PaymentProofAttachmentViewer({ bookSourceId }: { bookSourceId: number }) {
	return (
		<SupplierInvoiceAttachmentViewer bookSourceId={bookSourceId} documentKind="payment-proof" />
	)
}
