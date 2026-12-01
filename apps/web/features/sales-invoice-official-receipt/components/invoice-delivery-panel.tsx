"use client"

import { useState } from "react"
import { useMutation } from "@tanstack/react-query"
import { QRCodeSVG } from "qrcode.react"

import { Button } from "@/core/components/ui/button"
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

export function InvoiceDeliveryPanel({
	invoiceId,
	method,
	posted,
	status,
}: {
	invoiceId: number
	method: "email" | "qr" | "link" | null
	posted: boolean
	status: string
}) {
	const send = useMutation(orpc.einvoiceFunctional.sendToBuyer.mutationOptions())
	const issue = useMutation(orpc.einvoiceFunctional.customerLink.mutationOptions())
	const revoke = useMutation(orpc.einvoiceFunctional.revokeCustomerLinks.mutationOptions())
	const [link, setLink] = useState<string | null>(null)
	const [message, setMessage] = useState<string | null>(null)
	const [error, setError] = useState<string | null>(null)
	const [qrOpen, setQrOpen] = useState(false)
	const primary = method ?? "link"
	const voided = status === "voided" || status === "cancelled" || status === "refunded"

	async function explain(cause: unknown, fallback: string) {
		setError(getApiErrorMessage(cause, fallback))
	}

	async function issueLink() {
		setError(null)
		setMessage(null)
		const result = await issue.mutateAsync({ id: invoiceId })
		setLink(result.url)
		return result.url
	}

	async function onSend() {
		setError(null)
		setMessage(null)
		try {
			const result = await send.mutateAsync({ id: invoiceId })
			setMessage(
				result.status === "sent"
					? "The invoice email was sent."
					: "The invoice email could not be sent."
			)
		} catch (cause) {
			await explain(cause, "The invoice email could not be sent.")
		}
	}

	async function onCopy() {
		setError(null)
		setMessage(null)
		try {
			const url = link ?? (await issueLink())
			await navigator.clipboard.writeText(url)
			setMessage("Customer link copied.")
		} catch (cause) {
			await explain(cause, "The customer link could not be copied.")
		}
	}

	async function onQr() {
		setError(null)
		setMessage(null)
		try {
			if (!link) await issueLink()
			setQrOpen(true)
		} catch (cause) {
			await explain(cause, "The customer QR code could not be prepared.")
		}
	}

	async function onRevoke() {
		setError(null)
		setMessage(null)
		try {
			await revoke.mutateAsync({ id: invoiceId })
			setLink(null)
			setQrOpen(false)
			setMessage("Customer links were revoked.")
		} catch (cause) {
			await explain(cause, "Customer links could not be revoked.")
		}
	}

	if (!posted) {
		return (
			<p className="text-muted-foreground text-sm">
				Delivery actions are available after this invoice is posted.
			</p>
		)
	}

	return (
		<section className="space-y-3" aria-label="Invoice delivery">
			{voided ? (
				<p role="status" className="text-destructive text-sm">
					This invoice is {status}. A customer who opens the link will see it as void.
				</p>
			) : null}
			<div className="flex flex-wrap gap-2">
				<Button
					type="button"
					variant={primary === "email" ? "default" : "outline"}
					disabled={send.isPending}
					onClick={() => void onSend()}
				>
					{send.isPending ? "Sending…" : "Send by email"}
				</Button>
				<Button
					type="button"
					variant={primary === "link" ? "default" : "outline"}
					disabled={issue.isPending}
					onClick={() => void onCopy()}
				>
					{issue.isPending && !qrOpen ? "Preparing link…" : "Copy link"}
				</Button>
				<Button
					type="button"
					variant={primary === "qr" ? "default" : "outline"}
					disabled={issue.isPending}
					onClick={() => void onQr()}
				>
					Show QR
				</Button>
				<Button
					type="button"
					variant="outline"
					disabled={revoke.isPending}
					onClick={() => void onRevoke()}
				>
					{revoke.isPending ? "Revoking…" : "Revoke links"}
				</Button>
			</div>
			{message ? (
				<p role="status" className="text-muted-foreground text-sm">
					{message}
				</p>
			) : null}
			{error ? (
				<p role="alert" className="text-destructive text-sm">
					{error}
				</p>
			) : null}
			{link ? (
				<p className="text-muted-foreground break-all text-xs">
					Customer link ready. It is not shown again after you leave this invoice.
				</p>
			) : null}
			<Dialog open={qrOpen} onOpenChange={setQrOpen}>
				<DialogContent className="sm:max-w-md">
					<DialogHeader>
						<DialogTitle>Customer invoice QR</DialogTitle>
						<DialogDescription>
							The customer scans this code to open their invoice. It does not require a staff login.
						</DialogDescription>
					</DialogHeader>
					{link ? (
						<div className="bg-background text-foreground flex justify-center rounded-md border p-4">
							<QRCodeSVG
								value={link}
								size={220}
								level="M"
								bgColor="var(--background)"
								fgColor="var(--foreground)"
								role="img"
								aria-label="QR code for the customer invoice link"
							/>
						</div>
					) : null}
					<DialogFooter>
						<Button type="button" variant="outline" onClick={() => setQrOpen(false)}>
							Close
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</section>
	)
}
