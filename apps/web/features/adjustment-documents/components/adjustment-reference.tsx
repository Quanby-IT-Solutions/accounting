"use client"

import {
	referenceInvoiceDateLine,
	referenceInvoiceNumberLine,
} from "@repo/contracts/src/adjustment-series"

export function AdjustmentReference({
	serialLabel,
	serial,
	invoiceNo,
	invoiceDate,
}: {
	serialLabel: string
	serial: string | null
	invoiceNo: string
	invoiceDate?: string | null
}) {
	return (
		<div className="space-y-0.5">
			<div className="text-muted-foreground text-xs">{serialLabel}</div>
			<div className="text-base font-semibold">{serial ?? "After posting"}</div>
			<div className="font-semibold">{referenceInvoiceNumberLine(invoiceNo)}</div>
			<div className="font-medium">{referenceInvoiceDateLine(invoiceDate)}</div>
		</div>
	)
}
