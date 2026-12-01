import type { Route } from "next"
import { redirect } from "next/navigation"

import {
	invoicePreviewPath,
	parseInvoiceQr,
} from "@/features/sales-invoice-official-receipt/lib/invoice-qr-link"

/** Authenticated entry for a scanned invoice QR. The list page opens that invoice. */
export default async function SalesInvoiceScanPage({
	params,
}: {
	params: Promise<{ id: string }>
}) {
	const { id } = await params
	const invoiceId = parseInvoiceQr(`/accounting/sales-invoice/scan/${id}`)
	redirect((invoiceId ? invoicePreviewPath(invoiceId) : "/accounting/sales-invoice") as Route)
}
