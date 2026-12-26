"use client"

import { useRef, useState, type FormEvent } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { philippineDay } from "@repo/contracts/downtime-invoice-report"
import { parseInvoiceMoneyCents } from "@repo/contracts/invoice-calculation"

import { Button } from "@/core/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { orpc } from "@/services/orpc/client"
import { StoredDocumentViewer } from "@/features/transaction-documents/components/stored-document-viewer"

const methods = {
	bank_transfer: "Bank transfer",
	card: "Card",
	ewallet: "E-wallet",
} as const

export type InvoiceCollectionsProps = {
	invoiceId: number
	workspaceUserId: string
	workspaceCompanyId: string
	balanceDue: string
}

export function InvoiceCollections({
	invoiceId,
	workspaceUserId,
	workspaceCompanyId,
	balanceDue,
}: InvoiceCollectionsProps) {
	const queryClient = useQueryClient()
	const history = useQuery({
		...orpc.collections.list.queryOptions({ input: { salesInvoiceId: invoiceId } }),
		retry: false,
	})
	const [showForm, setShowForm] = useState(false)
	const [tenderType, setTenderType] = useState<keyof typeof methods>("bank_transfer")
	const [reference, setReference] = useState("")
	const [amount, setAmount] = useState("")
	const [receivedDate, setReceivedDate] = useState(() => philippineDay(new Date().toISOString()))
	const [pending, setPending] = useState(false)
	const [notice, setNotice] = useState<string | null>(null)
	const [error, setError] = useState<string | null>(null)
	const [receiptId, setReceiptId] = useState<number | null>(null)
	const attempt = useRef<{ body: string; key: string } | null>(null)
	const saving = useRef(false)
	const canCollect = (parseInvoiceMoneyCents(balanceDue) ?? 0n) > 0n

	async function recordPayment(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		if (saving.current || !navigator.onLine || !canCollect) return
		setError(null)
		setNotice(null)
		const received = amount.trim()
		const confirmation = reference.trim()
		if (
			!confirmation ||
			!/^\d{1,12}(?:\.\d{1,2})?$/.test(received) ||
			(parseInvoiceMoneyCents(received) ?? 0n) <= 0n
		) {
			setError("Enter a payment reference and an amount greater than zero.")
			return
		}
		const body = {
			salesInvoiceId: invoiceId,
			receivedDate,
			tenderType,
			amountTendered: received,
			amountApplied: received,
			referenceNo: confirmation,
			receiptType: "collection_receipt" as const,
		}
		const fingerprint = JSON.stringify(body)
		if (attempt.current?.body !== fingerprint)
			attempt.current = { body: fingerprint, key: crypto.randomUUID() }
		saving.current = true
		setPending(true)
		try {
			const payment = await orpc.collections.create.call(body, {
				context: { idempotencyKey: attempt.current.key },
			})
			attempt.current = null
			setShowForm(false)
			setReference("")
			setAmount("")
			setNotice(`Payment recorded. Collection receipt ${payment.receiptNo}.`)
			setReceiptId(payment.id)
			await Promise.all([
				queryClient.invalidateQueries({ queryKey: orpc.collections.key() }),
				queryClient.invalidateQueries({ queryKey: orpc.salesInvoices.key() }),
				queryClient.invalidateQueries({ queryKey: orpc.invoiceReports.key() }),
			])
		} catch (failure) {
			setError(
				getApiErrorMessage(
					failure,
					"The payment result could not be confirmed. Review the payments below before retrying with the same reference."
				)
			)
			void history.refetch()
		} finally {
			saving.current = false
			setPending(false)
		}
	}

	return (
		<section className="grid gap-3 border-t pt-4" aria-label="Payments and receipts">
			<h3 className="text-sm font-semibold">Payments and receipts</h3>
			{!showForm && canCollect ? (
				<Button type="button" variant="outline" onClick={() => setShowForm(true)}>
					Record confirmed online payment
				</Button>
			) : null}
			{showForm ? (
				<form className="grid gap-3" onSubmit={recordPayment}>
					<div className="grid gap-1.5">
						<Label htmlFor="online-payment-method">Payment method</Label>
						<select
							id="online-payment-method"
							className="border-input bg-background h-9 rounded-md border px-3 text-sm"
							value={tenderType}
							disabled={pending}
							onChange={event => setTenderType(event.target.value as keyof typeof methods)}
						>
							{Object.entries(methods).map(([value, label]) => (
								<option key={value} value={value}>
									{label}
								</option>
							))}
						</select>
					</div>
					<div className="grid gap-1.5">
						<Label htmlFor="online-payment-reference">Confirmation reference</Label>
						<Input
							id="online-payment-reference"
							required
							maxLength={160}
							value={reference}
							disabled={pending}
							onChange={event => setReference(event.target.value)}
						/>
					</div>
					<div className="grid gap-1.5">
						<Label htmlFor="online-payment-amount">Amount received (PHP)</Label>
						<Input
							id="online-payment-amount"
							required
							inputMode="decimal"
							maxLength={15}
							value={amount}
							disabled={pending}
							onChange={event => setAmount(event.target.value)}
						/>
					</div>
					<div className="grid gap-1.5">
						<Label htmlFor="online-payment-date">Date received</Label>
						<Input
							id="online-payment-date"
							type="date"
							required
							max={philippineDay(new Date().toISOString())}
							value={receivedDate}
							disabled={pending}
							onChange={event => setReceivedDate(event.target.value)}
						/>
					</div>
					<p className="text-muted-foreground text-xs">
						Check this payment against the confirmation before recording it. This creates a
						collection receipt.
					</p>
					<div className="flex flex-wrap gap-2">
						<Button type="submit" disabled={pending || !canCollect}>
							{pending ? "Recording…" : "Record payment"}
						</Button>
						<Button
							type="button"
							variant="ghost"
							disabled={pending}
							onClick={() => setShowForm(false)}
						>
							Cancel
						</Button>
					</div>
				</form>
			) : null}
			{notice ? (
				<p role="status" className="text-sm">
					{notice}
				</p>
			) : null}
			{error ? (
				<p role="alert" className="text-destructive text-sm">
					{error}
				</p>
			) : null}
			{history.isError ? (
				<Button type="button" variant="outline" onClick={() => void history.refetch()}>
					Retry payment history
				</Button>
			) : null}
			{history.data?.length ? (
				<ul className="grid gap-2">
					{history.data.map(payment => (
						<li
							className="flex flex-wrap items-center justify-between gap-2 text-xs"
							key={payment.id}
						>
							<span className="wrap-break-word">
								{payment.receiptNo} · ₱{payment.amountApplied}
							</span>
							<Button
								type="button"
								variant="outline"
								size="sm"
								onClick={() => setReceiptId(payment.id)}
							>
								View receipt
							</Button>
						</li>
					))}
				</ul>
			) : null}
			<Dialog
				open={receiptId !== null}
				onOpenChange={open => {
					if (!open) setReceiptId(null)
				}}
			>
				<DialogContent className="max-h-[90dvh] overflow-auto sm:max-w-3xl">
					<DialogTitle>Collection receipt</DialogTitle>
					{receiptId !== null ? (
						<StoredDocumentViewer
							paymentId={receiptId}
							readOnly={false}
							workspaceUserId={workspaceUserId}
							workspaceCompanyId={workspaceCompanyId}
						/>
					) : null}
				</DialogContent>
			</Dialog>
		</section>
	)
}
