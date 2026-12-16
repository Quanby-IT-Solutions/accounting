"use client"

import { useQuery } from "@tanstack/react-query"
import { QRCodeSVG } from "qrcode.react"

import { Skeleton } from "@/core/components/ui/skeleton"
import { orpc } from "@/services/orpc/client"
import { env } from "@/env"

import { publicBuyerInvoiceUrl } from "../lib/invoice-qr-link"
import { InvoiceStaffQr } from "./invoice-qr"

/** An issued invoice shows the code printed on it, which opens without sign-in. */
export function InvoiceCardQr({
	invoiceId,
	label,
	issued,
}: {
	invoiceId: number
	label: string
	issued: boolean
}) {
	const printed = useQuery({
		...orpc.einvoiceFunctional.printedInvoiceQr.queryOptions({ input: { id: invoiceId } }),
		enabled: issued,
		staleTime: Infinity,
	})
	const url =
		issued && printed.data?.url
			? publicBuyerInvoiceUrl(printed.data.url, window.location.origin, env.NEXT_PUBLIC_APP_URL)
			: null

	if (issued && printed.isPending)
		return <Skeleton className="size-24 rounded-sm" role="status" aria-label="Loading invoice QR" />

	return (
		<>
			<span className="text-muted-foreground text-center text-xs">
				{url ? "Invoice QR" : "Staff QR"}
			</span>
			{url ? (
				<QRCodeSVG
					value={url}
					size={96}
					level="M"
					marginSize={4}
					bgColor="#fff"
					fgColor="#000"
					role="img"
					aria-label={`QR for invoice ${label}`}
					className="aspect-square h-auto w-full max-w-28 rounded-sm border bg-white"
				/>
			) : (
				<InvoiceStaffQr invoiceId={invoiceId} label={label} />
			)}
			<span className="text-muted-foreground text-center text-xs">
				{url ? "Opens without sign-in" : "Needs sign-in"}
			</span>
		</>
	)
}
