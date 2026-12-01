"use client"

import { use, useEffect, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"

import { Button } from "@/core/components/ui/button"
import { orpc } from "@/services/orpc/client"

export default function CustomerInvoicePage({ params }: { params: Promise<{ token: string }> }) {
	const { token } = use(params)
	const downloadStarted = useRef(false)
	const invoice = useQuery(orpc.einvoiceFunctional.publicInvoice.queryOptions({ input: { token } }))
	const pdf = useQuery({
		...orpc.einvoiceFunctional.publicInvoicePdf.queryOptions({ input: { token } }),
		enabled: false,
	})
	const [downloadError, setDownloadError] = useState<string | null>(null)
	const voided =
		invoice.data?.status === "voided" ||
		invoice.data?.status === "cancelled" ||
		invoice.data?.status === "refunded"

	async function download() {
		setDownloadError(null)
		const result = await pdf.refetch()
		if (!result.data) {
			setDownloadError("The invoice could not be downloaded.")
			return
		}
		const bytes = Uint8Array.from(atob(result.data.pdfBase64), character => character.charCodeAt(0))
		const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }))
		const link = document.createElement("a")
		link.href = url
		link.download = result.data.filename
		link.click()
		URL.revokeObjectURL(url)
	}

	useEffect(() => {
		if (!invoice.data || downloadStarted.current) return
		if (!window.location.search.includes("download=1")) return
		downloadStarted.current = true
		void download()
	}, [invoice.data])

	return (
		<main className="bg-background text-foreground mx-auto min-h-screen max-w-4xl space-y-4 p-4">
			<h1 className="text-xl font-semibold">Your invoice</h1>
			{invoice.isLoading ? (
				<p role="status" className="text-muted-foreground text-sm">
					Loading invoice…
				</p>
			) : invoice.isError || !invoice.data ? (
				<p role="alert" className="text-destructive text-sm">
					This invoice link is invalid or has expired.
				</p>
			) : (
				<>
					{voided ? (
						<p role="status" className="text-destructive text-sm font-semibold">
							VOID
						</p>
					) : null}
					<p className="text-muted-foreground text-sm">
						Invoice {invoice.data.invoiceNo}. This link expires{" "}
						{invoice.data.expiresAt.slice(0, 10)}.
					</p>
					<div className="flex flex-wrap gap-2">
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
						className="bg-background h-[80vh] w-full rounded-md border"
						srcDoc={invoice.data.html}
					/>
				</>
			)}
		</main>
	)
}
