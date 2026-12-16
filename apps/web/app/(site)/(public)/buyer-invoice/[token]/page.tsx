"use client"

import { use, useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"

import { BrandArtwork } from "@/core/components/brand/qaccounting-brand"
import { Button } from "@/core/components/ui/button"
import { orpc } from "@/services/orpc/client"
import { FittedInvoice } from "@/features/sales-invoice-official-receipt/components/fitted-invoice"
import {
	buyerLinkExpires,
	INVOICE_SCAN_PREFIX,
	printedInvoiceId,
} from "@/features/sales-invoice-official-receipt/lib/invoice-qr-link"

import { BuyerInvoiceSkeleton } from "./buyer-invoice-skeleton"

export default function BuyerInvoicePage({ params }: { params: Promise<{ token: string }> }) {
	const { token } = use(params)
	const printedId = printedInvoiceId(token)
	const invoice = useQuery({
		...orpc.einvoiceFunctional.publicInvoice.queryOptions({ input: { token } }),
		// Every read is recorded as a buyer opening, so one visit loads the invoice once.
		staleTime: Infinity,
	})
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
		<main
			data-buyer-invoice=""
			className="bg-muted fixed inset-0 flex h-dvh flex-col overflow-hidden print:static print:h-auto print:overflow-visible print:bg-white"
		>
			{/* Match the PDF's paper, so a printed copy is the full-size invoice. */}
			<style>{"@media print { @page { size: A4 portrait; margin: 10mm } }"}</style>
			<header className="bg-background flex items-center justify-between gap-3 border-b px-4 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] print:hidden">
				<Link href="/" aria-label="invoices.ph home" prefetch={false} className="shrink-0">
					<BrandArtwork className="w-32 sm:w-40" priority decorative />
				</Link>
				{invoice.data ? (
					<div className="flex gap-2">
						<Button
							type="button"
							variant="outline"
							className="h-10 max-sm:hidden"
							onClick={() => window.print()}
						>
							Print
						</Button>
						<Button
							type="button"
							className="h-10"
							disabled={pdf.isFetching}
							onClick={() => void download()}
						>
							{pdf.isFetching ? "Preparing…" : "Download PDF"}
						</Button>
					</div>
				) : null}
			</header>
			{invoice.isLoading ? (
				<BuyerInvoiceSkeleton />
			) : invoice.isError || !invoice.data ? (
				<div className="grid flex-1 place-items-center p-6">
					<p role="alert" className="text-destructive text-center">
						This invoice link is invalid or has expired.
					</p>
				</div>
			) : (
				<div className="flex min-h-0 flex-1 flex-col gap-2 p-2 sm:p-4 print:block print:p-0">
					<h1 className="sr-only">Your invoice</h1>
					<p className="text-muted-foreground px-2 text-center text-xs sm:text-sm print:hidden">
						<span className="text-foreground font-medium">Invoice {invoice.data.invoiceNo}</span>
						{" · "}
						{buyerLinkExpires(invoice.data.expiresAt) ? (
							<span>This link expires {invoice.data.expiresAt.slice(0, 10)}</span>
						) : null}
					</p>
					{downloadError ? (
						<p role="alert" className="text-destructive text-center text-sm print:hidden">
							{downloadError}
						</p>
					) : null}
					<FittedInvoice title={`Invoice ${invoice.data.invoiceNo}`} html={invoice.data.html} />
				</div>
			)}
			{printedId ? (
				<p className="text-muted-foreground px-4 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] text-center text-xs print:hidden">
					Work for the seller?{" "}
					<a href={`${INVOICE_SCAN_PREFIX}${printedId}`} className="underline underline-offset-4">
						Open in your workspace
					</a>
				</p>
			) : null}
		</main>
	)
}
