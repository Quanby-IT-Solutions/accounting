"use client"

import { use, useState } from "react"
import type { Route } from "next"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"

import { Button } from "@/core/components/ui/button"
import { orpc } from "@/services/orpc/client"
import {
	INVOICE_SCAN_PREFIX,
	printedInvoiceId,
} from "@/features/sales-invoice-official-receipt/lib/invoice-qr-link"

import { BuyerInvoiceSkeleton } from "./buyer-invoice-skeleton"

export default function BuyerInvoicePage({ params }: { params: Promise<{ token: string }> }) {
	const { token } = use(params)
	const printedId = printedInvoiceId(token)
	const invoice = useQuery(orpc.einvoiceFunctional.publicInvoice.queryOptions({ input: { token } }))
	const pdf = useQuery({
		...orpc.einvoiceFunctional.publicInvoicePdf.queryOptions({ input: { token } }),
		enabled: false,
	})
	const [downloadError, setDownloadError] = useState<string | null>(null)

	async function download() {
		setDownloadError(null)
		const result = await pdf.refetch()
		if (!result.data) {
			setDownloadError("The invoice could not be downloaded.")
			return
		}
		const bytes = Uint8Array.from(atob(result.data.pdfBase64), char => char.charCodeAt(0))
		const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }))
		const link = document.createElement("a")
		link.href = url
		link.download = result.data.filename
		link.click()
		URL.revokeObjectURL(url)
	}

	return (
		<main className="mx-auto max-w-4xl space-y-4 p-4">
			<h1 className="text-xl font-semibold">Your invoice</h1>
			{invoice.isLoading ? (
				<BuyerInvoiceSkeleton />
			) : invoice.isError || !invoice.data ? (
				<p role="alert" className="text-destructive text-sm">
					This invoice link is invalid or has expired.
				</p>
			) : (
				<>
					<p className="text-muted-foreground text-sm">
						Invoice {invoice.data.invoiceNo}. This link expires{" "}
						{invoice.data.expiresAt.slice(0, 10)}.
					</p>
					<div className="flex gap-2">
						<Button type="button" disabled={pdf.isFetching} onClick={() => void download()}>
							{pdf.isFetching ? "Preparing download…" : "Download PDF"}
						</Button>
						<Button type="button" variant="outline" onClick={() => window.print()}>
							Print
						</Button>
					</div>
					{downloadError ? (
						<p role="alert" className="text-destructive text-sm">
							{downloadError}
						</p>
					) : null}
					<iframe
						title={`Invoice ${invoice.data.invoiceNo}`}
						sandbox=""
						referrerPolicy="no-referrer"
						className="h-[80vh] w-full rounded-md border"
						srcDoc={invoice.data.html}
					/>
				</>
			)}
			{printedId ? (
				<p className="text-muted-foreground text-sm print:hidden">
					Work for the seller?{" "}
					<Link
						href={`${INVOICE_SCAN_PREFIX}${printedId}` as Route}
						prefetch={false}
						className="underline underline-offset-4"
					>
						Open this invoice in your workspace
					</Link>
				</p>
			) : null}
		</main>
	)
}
