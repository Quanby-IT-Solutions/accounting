"use client"

import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"

import { Button, buttonVariants } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { orpc } from "@/services/orpc/client"

import { useReceiptTemplateQuery } from "../api/use-sales-invoice-official-receipt"
import { buildCreditMemoMarkup, creditMemoBalance } from "../lib/credit-memo-document"
import type { CreditMemoRecord } from "./credit-memo-register"
import { money } from "./invoice-credit-panel"
import { InvoicePreviewSkeleton } from "./invoice-preview-skeleton"
import { ReceiptDocument } from "./receipt-document"

type IssuedPdf = { url: string; fileName: string }

/** One credit memo, shown as its document only: the issued PDF, or a draft page until it is posted. */
export function CreditMemoDocumentDialog({
	memo,
	companyId,
	onClose,
	onManage,
}: {
	memo: CreditMemoRecord
	companyId: string
	onClose: () => void
	/** Opens the window where an unposted memo can be posted or rejected. */
	onManage?: () => void
}) {
	const posted = memo.postingStatus === "posted"
	const [pdf, setPdf] = useState<IssuedPdf | null>(null)

	return (
		<Dialog
			open
			onOpenChange={open => {
				if (!open) onClose()
			}}
		>
			<DialogContent className="flex h-[92dvh] max-h-[92dvh] min-h-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
				<DialogHeader className="shrink-0 border-b px-4 py-3 pr-10 text-left sm:px-6 sm:pr-10">
					<DialogTitle>Credit memo {memo.adjustmentDocumentNo || memo.returnNo}</DialogTitle>
					<DialogDescription className={posted ? "sr-only" : undefined}>
						{posted
							? `Issued against invoice ${memo.originalReceiptNo}.`
							: memo.approvalStatus === "rejected"
								? "Rejected. This credit memo was never issued."
								: "Not posted yet. It has no official number."}
					</DialogDescription>
				</DialogHeader>
				<div className="bg-muted/30 flex min-h-0 flex-1 flex-col p-2 sm:p-3">
					{posted ? (
						<IssuedMemo id={memo.id} pdf={pdf} onLoaded={setPdf} />
					) : (
						<UnpostedMemo memo={memo} companyId={companyId} />
					)}
				</div>
				<DialogFooter className="mx-0 mb-0 shrink-0 border-t px-4 py-3 sm:px-6">
					<Button type="button" variant="outline" onClick={onClose}>
						Close
					</Button>
					{pdf ? (
						<a className={buttonVariants()} href={pdf.url} download={pdf.fileName}>
							Download PDF
						</a>
					) : null}
					{!posted && memo.approvalStatus !== "rejected" && onManage ? (
						<Button type="button" onClick={onManage}>
							Post or reject
						</Button>
					) : null}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)
}

function IssuedMemo({
	id,
	pdf,
	onLoaded,
}: {
	id: number
	pdf: IssuedPdf | null
	onLoaded: (pdf: IssuedPdf | null) => void
}) {
	const [error, setError] = useState<string | null>(null)
	const [attempt, setAttempt] = useState(0)

	// Read once per opening, outside the query cache: each read of an issued memo is
	// audited, and a background refresh must not reload the page being read.
	useEffect(() => {
		let active = true
		let url: string | undefined
		orpc.invoiceCredits.creditMemoPdf
			.call({ id })
			.then(file => {
				if (!active) return
				const bytes = Uint8Array.from(atob(file.base64), value => value.charCodeAt(0))
				url = URL.createObjectURL(new Blob([bytes], { type: file.mimeType }))
				onLoaded({ url, fileName: file.fileName })
			})
			.catch((cause: unknown) => {
				if (!active) return
				const fallback = "This credit memo could not be loaded."
				// A damaged file is a browser error, whose words would not help the reader.
				setError(cause instanceof DOMException ? fallback : getApiErrorMessage(cause, fallback))
			})
		return () => {
			active = false
			onLoaded(null)
			if (url) URL.revokeObjectURL(url)
		}
	}, [id, attempt, onLoaded])

	if (error)
		return (
			<div className="m-auto space-y-3 text-center text-sm">
				<p role="alert">{error}</p>
				<Button
					type="button"
					variant="outline"
					onClick={() => {
						setError(null)
						setAttempt(value => value + 1)
					}}
				>
					Try again
				</Button>
			</div>
		)
	return pdf ? (
		<iframe
			className="min-h-0 w-full flex-1 rounded-lg border bg-white"
			src={`${pdf.url}#toolbar=0&navpanes=0&view=Fit`}
			title="Issued credit memo"
		/>
	) : (
		<InvoicePreviewSkeleton label="Loading the credit memo…" />
	)
}

function UnpostedMemo({ memo, companyId }: { memo: CreditMemoRecord; companyId: string }) {
	const source = useQuery({
		...orpc.invoiceCredits.creditMemoSource.queryOptions({
			input: { salesInvoiceId: memo.salesInvoiceId },
		}),
		retry: false,
	})
	const invoice = useQuery({
		...orpc.salesInvoices.get.queryOptions({ input: { id: memo.salesInvoiceId } }),
		retry: false,
	})
	const template = useReceiptTemplateQuery(companyId)
	const facts = source.data
	const line = invoice.data?.lineItems.find(item => item.id === memo.salesInvoiceLineId)

	if (source.isError || invoice.isError || (invoice.data && !line))
		return (
			<div className="m-auto space-y-3 text-center text-sm">
				<p role="alert">
					{getApiErrorMessage(
						source.error ?? invoice.error,
						"This credit memo could not be loaded."
					)}
				</p>
				<Button
					type="button"
					variant="outline"
					onClick={() => {
						void source.refetch()
						void invoice.refetch()
					}}
				>
					Try again
				</Button>
			</div>
		)
	if (!facts || !line || template.isLoading)
		return <InvoicePreviewSkeleton label="Loading the credit memo…" />
	return (
		<div className="min-h-0 w-full flex-1 overflow-hidden rounded-lg border bg-white">
			<ReceiptDocument
				fitToContainer
				draftMarkup={buildCreditMemoMarkup({
					logoUrl: template.data?.logoUrl,
					seller: facts.seller,
					customer: facts.customer,
					originalDocumentNo: facts.originalDocumentNo,
					originalDate: facts.transactionDate,
					transactionNo: facts.transactionNo,
					// The issue date is set when it is posted.
					issueDate: "",
					kind: memo.memoKind,
					reason: memo.returnReason,
					line: {
						lineNo: line.lineNo,
						description: line.description,
						quantity:
							memo.memoKind === "price_reduction"
								? "0"
								: [money(memo.quantityReturned), line.unit].filter(Boolean).join(" "),
						unitPrice: money(line.unitPrice),
						vat: money(memo.outputVatAmount),
						amount: money(memo.returnAmount),
						taxType: line.taxType,
					},
					resultingBalance:
						memo.approvalStatus === "rejected"
							? undefined
							: creditMemoBalance(facts, money(memo.returnAmount)),
				})}
			/>
		</div>
	)
}
