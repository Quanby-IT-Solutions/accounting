"use client"

import { useEffect, useRef, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { Textarea } from "@/core/components/ui/textarea"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

import type { SalesInvoice } from "../api/use-sales-invoice-official-receipt"

type CreditRequest = V1Inputs["invoiceCredits"]["requestCreditMemo"]
type RefundRequest = V1Inputs["invoiceCredits"]["requestRefund"]
type CreditMemo = V1Outputs["invoiceCredits"]["listCreditMemos"][number]
type Refund = V1Outputs["invoiceCredits"]["listRefunds"][number]
type SubmittedIntent =
	{ kind: "credit"; body: CreditRequest } | { kind: "refund"; body: RefundRequest }
type CreditForm = {
	kind: "quantity_return" | "price_reduction"
	lineId: string
	quantity: string
	amount: string
	reason: string
	condition: CreditRequest["itemCondition"]
	restock: boolean
}
type RefundForm = {
	memoRef: string
	amount: string
	reason: string
	method: RefundRequest["refundMethod"]
}

const money = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0)
const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100
const currency = (value: unknown) =>
	new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(money(value))
const selectClass = "border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function isCreditEligibleInvoice(invoice: SalesInvoice & { pendingSync?: boolean }) {
	return (
		Number.isSafeInteger(invoice.id) &&
		invoice.id > 0 &&
		invoice.recordOrigin !== "historical" &&
		!invoice.pendingSync &&
		Boolean(invoice.primaryDocumentNo?.trim() || invoice.invoiceNo?.trim()) &&
		["posted", "paid", "partially_paid", "refunded"].includes(invoice.status) &&
		(!invoice.postingStatus || invoice.postingStatus === "posted")
	)
}

function initialCredit(invoice: SalesInvoice): CreditForm {
	return {
		kind: "quantity_return",
		lineId: String(invoice.lineItems[0]?.id ?? ""),
		quantity: "1",
		amount: "",
		reason: "",
		condition: "good",
		restock: false,
	}
}
const initialRefund = (): RefundForm => ({ memoRef: "", amount: "", reason: "", method: "cash" })

function readIntent(key: string, invoiceId: number): SubmittedIntent | null {
	try {
		const saved = JSON.parse(window.sessionStorage.getItem(key) ?? "null") as SubmittedIntent | null
		return saved &&
			["credit", "refund"].includes(saved.kind) &&
			saved.body?.salesInvoiceId === invoiceId &&
			uuidPattern.test(saved.body.requestId)
			? saved
			: null
	} catch {
		return null
	}
}

export function InvoiceCreditPanel({
	invoice,
	userId,
	online,
	readOnly = false,
}: {
	invoice: SalesInvoice
	userId: string
	online: boolean
	readOnly?: boolean
}) {
	const queryClient = useQueryClient()
	const storageKey = `qei.invoice-credit-intent.v1:${userId}:${invoice.companyId}:${invoice.id}`
	const [creditOpen, setCreditOpen] = useState(false)
	const [refundOpen, setRefundOpen] = useState(false)
	const [creditForm, setCreditForm] = useState<CreditForm>(() => initialCredit(invoice))
	const [refundForm, setRefundForm] = useState<RefundForm>(initialRefund)
	const [intent, setIntent] = useState<SubmittedIntent | null>(null)
	const [busy, setBusy] = useState(false)
	const busyRef = useRef(false)
	const [error, setError] = useState<string | null>(null)
	const [notice, setNotice] = useState<string | null>(null)
	const [rejection, setRejection] = useState<{ kind: "credit" | "refund"; id: number } | null>(null)
	const [rejectReason, setRejectReason] = useState("")
	const eligible = isCreditEligibleInvoice(invoice)
	const credits = useQuery({
		...orpc.invoiceCredits.listCreditMemos.queryOptions({ input: { salesInvoiceId: invoice.id } }),
		enabled: eligible,
		retry: false,
		refetchOnWindowFocus: false,
	})
	const refunds = useQuery({
		...orpc.invoiceCredits.listRefunds.queryOptions({ input: { salesInvoiceId: invoice.id } }),
		enabled: eligible,
		retry: false,
		refetchOnWindowFocus: false,
	})
	const requestCredit = useMutation({
		...orpc.invoiceCredits.requestCreditMemo.mutationOptions(),
		retry: false,
		networkMode: "always",
	})
	const requestRefund = useMutation({
		...orpc.invoiceCredits.requestRefund.mutationOptions(),
		retry: false,
		networkMode: "always",
	})
	const approveCredit = useMutation({
		...orpc.invoiceCredits.approveCreditMemo.mutationOptions(),
		retry: false,
		networkMode: "always",
	})
	const rejectCredit = useMutation({
		...orpc.invoiceCredits.rejectCreditMemo.mutationOptions(),
		retry: false,
		networkMode: "always",
	})
	const postCredit = useMutation({
		...orpc.invoiceCredits.postCreditMemo.mutationOptions(),
		retry: false,
		networkMode: "always",
	})
	const approveRefund = useMutation({
		...orpc.invoiceCredits.approveRefund.mutationOptions(),
		retry: false,
		networkMode: "always",
	})
	const rejectRefund = useMutation({
		...orpc.invoiceCredits.rejectRefund.mutationOptions(),
		retry: false,
		networkMode: "always",
	})
	const postRefund = useMutation({
		...orpc.invoiceCredits.postRefund.mutationOptions(),
		retry: false,
		networkMode: "always",
	})

	useEffect(() => {
		const saved = readIntent(storageKey, invoice.id)
		if (!saved) return
		setIntent(saved)
		if (saved.kind === "credit") {
			const body = saved.body
			setCreditForm({
				kind: body.memoKind ?? "quantity_return",
				lineId: String(body.salesInvoiceLineId),
				quantity: String(body.quantityReturned),
				amount: String(body.returnAmount),
				reason: body.returnReason,
				condition: body.itemCondition,
				restock: Boolean(body.restock),
			})
			setCreditOpen(true)
		} else {
			const body = saved.body
			setRefundForm({
				memoRef: body.linkedReturnRef,
				amount: String(body.refundAmount),
				reason: body.refundReason,
				method: body.refundMethod,
			})
			setRefundOpen(true)
		}
	}, [storageKey, invoice.id])

	const memos = credits.data ?? []
	const refundRows = refunds.data ?? []
	const selectedLine = invoice.lineItems.find(line => String(line.id) === creditForm.lineId)
	const lineGross = selectedLine
		? roundMoney(
				money(selectedLine.netAmount) +
					(selectedLine.vatInclusive === false ? money(selectedLine.vatAmount) : 0)
			)
		: 0
	const reserved = memos.filter(
		row => row.approvalStatus !== "rejected" && row.salesInvoiceLineId === selectedLine?.id
	)
	const remainingQuantity = Math.max(
		0,
		money(selectedLine?.quantity) -
			reserved
				.filter(row => row.memoKind !== "price_reduction")
				.reduce((sum, row) => sum + money(row.quantityReturned), 0)
	)
	const remainingGross = Math.max(
		0,
		roundMoney(lineGross - reserved.reduce((sum, row) => sum + money(row.returnAmount), 0))
	)
	const remainingVat = Math.max(
		0,
		roundMoney(
			money(selectedLine?.vatAmount) -
				reserved.reduce((sum, row) => sum + money(row.outputVatAmount), 0)
		)
	)
	const quantity = creditForm.kind === "price_reduction" ? 0 : Number(creditForm.quantity)
	const amountCap =
		creditForm.kind === "price_reduction"
			? remainingGross
			: remainingQuantity > 0
				? roundMoney((remainingGross * quantity) / remainingQuantity)
				: 0
	const creditAmount = creditForm.amount === "" ? amountCap : Number(creditForm.amount)
	const estimatedVat =
		remainingGross > 0 ? roundMoney((remainingVat * creditAmount) / remainingGross) : 0
	const postedMemos = memos.filter(row => row.postingStatus === "posted")
	const linkedMemo = postedMemos.find(row => row.returnNo === refundForm.memoRef)
	const alreadyRequestedRefund = linkedMemo
		? refundRows.some(
				row => row.approvalStatus !== "rejected" && row.linkedReturnRef === linkedMemo.returnNo
			)
		: false
	const historiesReady =
		!credits.isLoading &&
		!refunds.isLoading &&
		!credits.isFetching &&
		!refunds.isFetching &&
		!credits.isError &&
		!refunds.isError
	const blocked = !eligible || readOnly || !userId || !online || busy || !historiesReady
	const creditLocked = intent?.kind === "credit"
	const refundLocked = intent?.kind === "refund"

	async function refresh() {
		await Promise.allSettled([
			credits.refetch(),
			refunds.refetch(),
			queryClient.invalidateQueries({ queryKey: orpc.salesInvoices.list.key() }),
			queryClient.invalidateQueries({ queryKey: orpc.salesInvoices.get.key() }),
		])
	}
	function canWrite() {
		if (readOnly || !userId || !eligible) {
			setError("You have read-only access to invoice credits and refunds.")
			return false
		}
		if (!online || !navigator.onLine) {
			setError(
				"Connect to the internet before recording invoice credits or refunds. These requests are never queued offline."
			)
			return false
		}
		if (!historiesReady) {
			setError("Wait for credit and refund history to finish refreshing before continuing.")
			return false
		}
		return true
	}
	async function perform(action: () => Promise<unknown>, message: string, write = true) {
		if (busyRef.current || (write && !canWrite())) return false
		busyRef.current = true
		setBusy(true)
		setError(null)
		setNotice(null)
		let success = false
		try {
			await action()
			setNotice(message)
			success = true
		} catch (cause) {
			setError(
				getApiErrorMessage(
					cause,
					"The request outcome could not be confirmed. Refresh history before retrying."
				)
			)
		} finally {
			await refresh()
			busyRef.current = false
			setBusy(false)
		}
		return success
	}
	function storeIntent(value: SubmittedIntent) {
		// Persist before dispatch so a lost response/reload retries the same intent.
		window.sessionStorage.setItem(storageKey, JSON.stringify(value))
		setIntent(value)
	}
	function clearIntent() {
		window.sessionStorage.removeItem(storageKey)
		setIntent(null)
	}
	async function submitCredit() {
		if (busyRef.current || !canWrite()) return
		try {
			if (intent && intent.kind !== "credit")
				throw new Error("Review the outstanding refund request before starting another request.")
			if (!historiesReady)
				throw new Error("Refresh both histories before requesting a credit memo.")
			let body: CreditRequest
			if (intent?.kind === "credit") body = intent.body
			else {
				if (
					!selectedLine ||
					!Number.isFinite(quantity) ||
					(creditForm.kind === "quantity_return" && (quantity <= 0 || quantity > remainingQuantity))
				)
					throw new Error(
						"Enter a positive returned quantity within the selected line's remaining quantity."
					)
				if (!creditForm.reason.trim()) throw new Error("Enter a reason for the credit memo.")
				if (
					!Number.isFinite(creditAmount) ||
					roundMoney(creditAmount) <= 0 ||
					creditAmount > amountCap + 0.009
				)
					throw new Error(
						"Enter a positive credit amount within this line's remaining value for the selected quantity."
					)
				body = {
					salesInvoiceId: invoice.id,
					salesInvoiceLineId: selectedLine.id,
					memoKind: creditForm.kind,
					quantityReturned: quantity,
					returnAmount: roundMoney(creditAmount),
					returnReason: creditForm.reason.trim(),
					itemCondition: creditForm.condition,
					restock: creditForm.kind === "quantity_return" && creditForm.restock,
					requestId: crypto.randomUUID(),
				}
				storeIntent({ kind: "credit", body })
			}
			if (
				await perform(
					() => requestCredit.mutateAsync(body),
					"Credit memo requested. Approval and posting are separate steps."
				)
			) {
				clearIntent()
				setCreditOpen(false)
				setCreditForm(initialCredit(invoice))
			}
		} catch (cause) {
			setError(
				getApiErrorMessage(
					cause,
					"The request could not be prepared. Keep this form open and retry."
				)
			)
		}
	}
	async function submitRefund() {
		if (busyRef.current || !canWrite()) return
		try {
			if (intent && intent.kind !== "refund")
				throw new Error(
					"Review the outstanding credit memo request before starting another request."
				)
			if (!historiesReady) throw new Error("Refresh both histories before requesting a refund.")
			let body: RefundRequest
			if (intent?.kind === "refund") body = intent.body
			else {
				if (!linkedMemo || alreadyRequestedRefund)
					throw new Error("Choose a posted credit memo without an existing active refund request.")
				if (!refundForm.reason.trim()) throw new Error("Enter a reason for the refund record.")
				const amount = Number(refundForm.amount)
				if (
					!Number.isFinite(amount) ||
					roundMoney(amount) <= 0 ||
					amount > money(linkedMemo.returnAmount) + 0.009
				)
					throw new Error(
						"Enter a positive refund amount no greater than the posted credit memo. The server also checks recorded refundable tender."
					)
				body = {
					salesInvoiceId: invoice.id,
					linkedReturnRef: linkedMemo.returnNo,
					refundReason: refundForm.reason.trim(),
					refundMethod: refundForm.method,
					refundAmount: roundMoney(amount),
					requestId: crypto.randomUUID(),
				}
				storeIntent({ kind: "refund", body })
			}
			if (
				await perform(
					() => requestRefund.mutateAsync(body),
					"Refund record requested. No money was transferred by this action."
				)
			) {
				clearIntent()
				setRefundOpen(false)
				setRefundForm(initialRefund())
			}
		} catch (cause) {
			setError(getApiErrorMessage(cause, "The refund record could not be prepared."))
		}
	}
	async function reject() {
		if (!rejection || !rejectReason.trim()) {
			setError("Enter a rejection reason.")
			return
		}
		const input = { id: rejection.id, reason: rejectReason.trim() }
		if (
			await perform(
				() =>
					rejection.kind === "credit"
						? rejectCredit.mutateAsync(input)
						: rejectRefund.mutateAsync(input),
				"Request rejected."
			)
		) {
			setRejection(null)
			setRejectReason("")
		}
	}
	async function downloadMemo(memo: CreditMemo, format: "PDF" | "JSON") {
		if (!online || !navigator.onLine) {
			setError(`Connect to the internet to download the credit memo ${format}.`)
			return
		}
		await perform(
			async () => {
				let blob: Blob
				let fileName: string
				if (format === "JSON") {
					const response = await fetch(`/api/v1/invoice-credits/${memo.id}/json`, {
						cache: "no-store",
						credentials: "same-origin",
					})
					if (!response.ok)
						throw new Error(
							getApiErrorMessage(
								await response.json().catch(() => null),
								"Unable to download this credit memo as JSON."
							)
						)
					if (!response.headers.get("content-type")?.startsWith("application/json"))
						throw new Error("The server did not return a credit memo JSON file.")
					blob = await response.blob()
					const serial = memo.adjustmentDocumentNo || memo.returnNo
					fileName = `credit-memo-${serial.replace(/[^a-zA-Z0-9._-]/g, "_")}.json`
				} else {
					const file = await queryClient.fetchQuery({
						...orpc.invoiceCredits.creditMemoPdf.queryOptions({ input: { id: memo.id } }),
						retry: false,
						networkMode: "always",
					})
					const bytes = Uint8Array.from(atob(file.base64), value => value.charCodeAt(0))
					blob = new Blob([bytes], { type: file.mimeType })
					fileName = file.fileName
				}
				const url = URL.createObjectURL(blob)
				try {
					const anchor = document.createElement("a")
					anchor.href = url
					anchor.download = fileName
					anchor.click()
				} finally {
					URL.revokeObjectURL(url)
				}
			},
			`Credit memo ${format} downloaded.`,
			false
		)
	}
	function requestActions(kind: "credit" | "refund", row: CreditMemo | Refund) {
		if (readOnly) return null
		const approve = () =>
			kind === "credit"
				? approveCredit.mutateAsync({ id: row.id })
				: approveRefund.mutateAsync({ id: row.id })
		const post = () =>
			kind === "credit"
				? postCredit.mutateAsync({ id: row.id })
				: postRefund.mutateAsync({ id: row.id })
		return (
			<div className="flex flex-wrap gap-2">
				{row.approvalStatus === "pending" ? (
					<Button
						size="sm"
						variant="outline"
						disabled={blocked}
						onClick={() =>
							void perform(approve, "Request approved. Post it to record its financial effect.")
						}
					>
						Approve
					</Button>
				) : null}
				{["pending", "approved"].includes(row.approvalStatus) && row.postingStatus !== "posted" ? (
					<Button
						size="sm"
						variant="outline"
						disabled={blocked}
						onClick={() => {
							setRejection({ kind, id: row.id })
							setRejectReason("")
						}}
					>
						Reject
					</Button>
				) : null}
				{row.approvalStatus === "approved" && row.postingStatus !== "posted" ? (
					<Button
						size="sm"
						disabled={blocked}
						onClick={() =>
							void perform(
								post,
								kind === "credit"
									? "Credit memo posted against the original invoice."
									: "Refund record posted. No money was transferred by this action."
							)
						}
					>
						{kind === "credit" ? "Post credit memo" : "Post refund record"}
					</Button>
				) : null}
			</div>
		)
	}
	if (!eligible) return null
	return (
		<section className="mb-4 space-y-4 rounded-lg border p-4" data-testid="invoice-credit-panel">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div>
					<h3 className="text-sm font-semibold">Credit memos and refunds</h3>
					<p className="text-muted-foreground mt-1 max-w-2xl text-xs">
						Credits remain linked to this original invoice. Payment status, credits and refund
						records are tracked separately. Recording a refund does not transfer money.
					</p>
				</div>
				<Button
					size="sm"
					variant="outline"
					disabled={!online || busy}
					onClick={() => void refresh()}
				>
					Refresh credit history
				</Button>
			</div>
			{!online ? (
				<p className="text-muted-foreground text-sm">
					Connect to the internet to request, approve or post credits and refunds. These requests
					are never queued offline.
				</p>
			) : null}
			{readOnly ? (
				<p className="text-muted-foreground text-sm">
					Read-only access. You can review recorded credits and refunds.
				</p>
			) : (
				<div className="flex flex-wrap gap-2">
					<Button
						size="sm"
						variant="outline"
						disabled={blocked || Boolean(intent?.kind === "refund")}
						onClick={() => setCreditOpen(true)}
					>
						{creditLocked ? "Review pending credit request" : "Request credit memo"}
					</Button>
					<Button
						size="sm"
						variant="outline"
						disabled={blocked || postedMemos.length === 0 || Boolean(intent?.kind === "credit")}
						onClick={() => setRefundOpen(true)}
					>
						{refundLocked ? "Review pending refund request" : "Record refund"}
					</Button>
				</div>
			)}
			{error ? (
				<p role="alert" className="text-destructive text-sm">
					{error}
				</p>
			) : null}
			{notice ? (
				<p role="status" className="text-sm">
					{notice}
				</p>
			) : null}
			{credits.isError || refunds.isError ? (
				<p role="alert" className="text-destructive text-sm">
					Credit or refund history could not be loaded. Refresh history before recording another
					request.
				</p>
			) : null}
			{credits.isLoading || refunds.isLoading ? (
				<p role="status" className="text-muted-foreground text-sm">
					Loading credit and refund history…
				</p>
			) : null}
			<div className="grid gap-4 lg:grid-cols-2">
				<div className="space-y-3" data-testid="credit-memo-history">
					<h4 className="text-xs font-semibold tracking-wide uppercase">Credit memos</h4>
					{memos.map(memo => (
						<article
							key={memo.id}
							className="space-y-2 rounded-md border p-3"
							data-testid={`credit-memo-${memo.id}`}
						>
							<div className="flex flex-wrap items-center justify-between gap-2">
								<span className="text-sm font-medium">
									{memo.adjustmentDocumentNo || memo.returnNo}
								</span>
								<Badge variant="outline">
									{memo.postingStatus === "posted" ? "Posted credit" : memo.approvalStatus}
								</Badge>
							</div>
							<p className="text-muted-foreground text-xs">
								{memo.memoKind === "price_reduction"
									? "Price reduction"
									: `Quantity return: ${memo.quantityReturned}`}{" "}
								· {memo.itemName}
							</p>
							<p className="text-sm">
								{currency(memo.returnAmount)}{" "}
								<span className="text-muted-foreground text-xs">
									including VAT {currency(memo.outputVatAmount)}
								</span>
							</p>
							<p className="text-muted-foreground text-xs break-words">{memo.returnReason}</p>
							{memo.restock ? (
								<p className="text-muted-foreground text-xs">
									Stock restoration requested; posting checks original inventory evidence.
								</p>
							) : null}
							{requestActions("credit", memo)}
							{memo.postingStatus === "posted" ? (
								<div className="flex flex-wrap gap-2">
									{(["PDF", "JSON"] as const).map(format => (
										<Button
											key={format}
											size="sm"
											variant="outline"
											disabled={!online || busy}
											onClick={() => void downloadMemo(memo, format)}
										>
											Download credit memo {format}
										</Button>
									))}
								</div>
							) : null}
						</article>
					))}
					{historiesReady && memos.length === 0 ? (
						<p className="text-muted-foreground text-sm">No credit memos recorded.</p>
					) : null}
				</div>
				<div className="space-y-3" data-testid="refund-history">
					<h4 className="text-xs font-semibold tracking-wide uppercase">Refund records</h4>
					{refundRows.map(row => (
						<article
							key={row.id}
							className="space-y-2 rounded-md border p-3"
							data-testid={`refund-${row.id}`}
						>
							<div className="flex flex-wrap items-center justify-between gap-2">
								<span className="text-sm font-medium">{row.refundNo}</span>
								<Badge variant="outline">
									{row.postingStatus === "posted" ? "Posted refund record" : row.approvalStatus}
								</Badge>
							</div>
							<p className="text-sm">
								{currency(row.refundAmount)}{" "}
								<span className="text-muted-foreground text-xs">
									· {row.refundMethod.replaceAll("_", " ")}
								</span>
							</p>
							<p className="text-muted-foreground text-xs">
								Credit memo:{" "}
								{memos.find(memo => memo.returnNo === row.linkedReturnRef)?.adjustmentDocumentNo ||
									row.linkedReturnRef ||
									"Not recorded"}
							</p>
							<p className="text-muted-foreground text-xs break-words">{row.refundReason}</p>
							{requestActions("refund", row)}
						</article>
					))}
					{historiesReady && refundRows.length === 0 ? (
						<p className="text-muted-foreground text-sm">No refund records.</p>
					) : null}
				</div>
			</div>
			<Dialog open={creditOpen} onOpenChange={open => !busy && setCreditOpen(open)}>
				<DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
					<DialogHeader>
						<DialogTitle>Request credit memo</DialogTitle>
						<DialogDescription>
							Request a sales credit for a return or agreed price reduction on the original invoice
							line. The original invoice stays unchanged; the server confirms the remaining sales
							credit and applicable VAT.
						</DialogDescription>
					</DialogHeader>
					<p className="text-muted-foreground text-xs">
						Withholding-tax-only (CWT) corrections need separate handling. Do not enter them as a
						sales return or price reduction: they must not reduce sales or output VAT.
					</p>
					<form
						className="space-y-4"
						data-testid="credit-request-form"
						onSubmit={event => {
							event.preventDefault()
							void submitCredit()
						}}
					>
						{creditLocked ? (
							<p className="rounded-md border p-3 text-xs">
								This submitted request is preserved on this browser. Refresh history before retrying
								the same request. Editing it starts a different request.
							</p>
						) : null}
						<fieldset className="space-y-4" disabled={blocked || creditLocked}>
							<div className="space-y-2">
								<Label htmlFor="credit-kind">Credit memo type</Label>
								<select
									id="credit-kind"
									className={selectClass}
									value={creditForm.kind}
									onChange={event =>
										setCreditForm(current => ({
											...current,
											kind: event.target.value as CreditForm["kind"],
											amount: "",
											restock: false,
										}))
									}
								>
									<option value="quantity_return">Quantity return</option>
									<option value="price_reduction">Price reduction (no goods returned)</option>
								</select>
							</div>
							<div className="space-y-2">
								<Label htmlFor="credit-line">Original invoice line</Label>
								<select
									id="credit-line"
									className={selectClass}
									value={creditForm.lineId}
									onChange={event =>
										setCreditForm(current => ({
											...current,
											lineId: event.target.value,
											amount: "",
											quantity: "1",
											restock: false,
										}))
									}
								>
									{invoice.lineItems.map(line => (
										<option key={line.id} value={String(line.id)}>
											{line.lineNo || line.id}. {line.description}
										</option>
									))}
								</select>
								<p className="text-muted-foreground text-xs">
									Saved line: {currency(lineGross)} including VAT{" "}
									{currency(selectedLine?.vatAmount)}. Remaining quantity {remainingQuantity};
									remaining credit {currency(remainingGross)}.
								</p>
							</div>
							{creditForm.kind === "quantity_return" ? (
								<>
									<div className="space-y-2">
										<Label htmlFor="credit-quantity">Quantity returned</Label>
										<Input
											id="credit-quantity"
											type="number"
											min="0.000001"
											max={remainingQuantity}
											step="any"
											value={creditForm.quantity}
											onChange={event =>
												setCreditForm(current => ({
													...current,
													quantity: event.target.value,
													amount: "",
												}))
											}
										/>
									</div>
									<div className="space-y-2">
										<Label htmlFor="credit-condition">Item condition</Label>
										<select
											id="credit-condition"
											className={selectClass}
											value={creditForm.condition}
											onChange={event =>
												setCreditForm(current => ({
													...current,
													condition: event.target.value as CreditForm["condition"],
												}))
											}
										>
											<option value="good">Good</option>
											<option value="damaged">Damaged</option>
											<option value="defective">Defective</option>
											<option value="expired">Expired</option>
										</select>
									</div>
									<label className="flex items-start gap-2 text-sm">
										<input
											id="credit-restock"
											type="checkbox"
											checked={creditForm.restock}
											onChange={event =>
												setCreditForm(current => ({ ...current, restock: event.target.checked }))
											}
										/>
										<span>
											Restore returned goods to stock
											<span className="text-muted-foreground mt-1 block text-xs">
												Requires original inventory movement and cost evidence. Leave off for a
												financial credit without stock restoration.
											</span>
										</span>
									</label>
								</>
							) : (
								<p className="text-muted-foreground text-xs">
									Returned quantity is zero. This amount reduction does not restore stock.
								</p>
							)}
							<div className="space-y-2">
								<Label htmlFor="credit-amount">Gross sales credit (including any VAT)</Label>
								<Input
									id="credit-amount"
									type="number"
									min="0.01"
									step="0.01"
									max={Math.max(0, amountCap)}
									value={creditForm.amount || (amountCap > 0 ? amountCap.toFixed(2) : "")}
									onChange={event =>
										setCreditForm(current => ({ ...current, amount: event.target.value }))
									}
								/>
								<p className="text-muted-foreground text-xs">
									Estimated saved VAT allocation: {currency(estimatedVat)}. Final VAT is derived by
									the server from the original invoice.
								</p>
							</div>
							<div className="space-y-2">
								<Label htmlFor="credit-reason">Reason</Label>
								<Textarea
									id="credit-reason"
									value={creditForm.reason}
									onChange={event =>
										setCreditForm(current => ({ ...current, reason: event.target.value }))
									}
								/>
							</div>
						</fieldset>
						{creditLocked ? (
							<Button
								type="button"
								variant="outline"
								disabled={blocked}
								onClick={() => {
									clearIntent()
									setNotice("Review history before submitting edited details as a new request.")
								}}
							>
								Edit after reviewing history
							</Button>
						) : null}
						{error ? (
							<p role="alert" className="text-destructive text-sm">
								{error}
							</p>
						) : null}
						<DialogFooter>
							<Button
								type="button"
								variant="outline"
								disabled={busy}
								onClick={() => setCreditOpen(false)}
							>
								Close
							</Button>
							<Button type="submit" disabled={blocked}>
								{busy
									? "Submitting…"
									: creditLocked
										? "Retry same credit request"
										: "Submit credit request"}
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>
			<Dialog open={refundOpen} onOpenChange={open => !busy && setRefundOpen(open)}>
				<DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
					<DialogHeader>
						<DialogTitle>Record refund</DialogTitle>
						<DialogDescription>
							Link a refund to a posted credit memo. This records the refund for approval and
							posting; it does not transfer cash or reverse a card or bank payment.
						</DialogDescription>
					</DialogHeader>
					<form
						className="space-y-4"
						data-testid="refund-request-form"
						onSubmit={event => {
							event.preventDefault()
							void submitRefund()
						}}
					>
						{refundLocked ? (
							<p className="rounded-md border p-3 text-xs">
								This submitted request is preserved on this browser. Refresh history before retrying
								the same request. Editing it starts a different request.
							</p>
						) : null}
						<fieldset className="space-y-4" disabled={blocked || refundLocked}>
							<div className="space-y-2">
								<Label htmlFor="refund-memo">Posted credit memo</Label>
								<select
									id="refund-memo"
									className={selectClass}
									value={refundForm.memoRef}
									onChange={event =>
										setRefundForm(current => ({ ...current, memoRef: event.target.value }))
									}
								>
									<option value="">Choose a posted credit memo</option>
									{postedMemos.map(memo => (
										<option key={memo.id} value={memo.returnNo}>
											{memo.adjustmentDocumentNo || memo.returnNo} · {currency(memo.returnAmount)}
										</option>
									))}
								</select>
							</div>
							<div className="space-y-2">
								<Label htmlFor="refund-amount">Refund amount</Label>
								<Input
									id="refund-amount"
									type="number"
									min="0.01"
									step="0.01"
									max={linkedMemo ? money(linkedMemo.returnAmount) : undefined}
									value={refundForm.amount}
									onChange={event =>
										setRefundForm(current => ({ ...current, amount: event.target.value }))
									}
								/>
								<p className="text-muted-foreground text-xs">
									Enter the amount actually being refunded. The server caps it by the credit memo
									and recorded refundable tender, excluding withholding tax. One active refund
									record is allowed per credit memo.
								</p>
							</div>
							<div className="space-y-2">
								<Label htmlFor="refund-method">Refund method</Label>
								<select
									id="refund-method"
									className={selectClass}
									value={refundForm.method}
									onChange={event =>
										setRefundForm(current => ({
											...current,
											method: event.target.value as RefundForm["method"],
										}))
									}
								>
									<option value="cash">Cash</option>
									<option value="card">Card</option>
									<option value="ewallet">E-wallet</option>
									<option value="bank_transfer">Bank transfer</option>
									<option value="check">Check</option>
								</select>
							</div>
							<div className="space-y-2">
								<Label htmlFor="refund-reason">Reason</Label>
								<Textarea
									id="refund-reason"
									value={refundForm.reason}
									onChange={event =>
										setRefundForm(current => ({ ...current, reason: event.target.value }))
									}
								/>
							</div>
						</fieldset>
						{refundLocked ? (
							<Button
								type="button"
								variant="outline"
								disabled={blocked}
								onClick={() => {
									clearIntent()
									setNotice("Review history before submitting edited details as a new request.")
								}}
							>
								Edit after reviewing history
							</Button>
						) : null}
						{error ? (
							<p role="alert" className="text-destructive text-sm">
								{error}
							</p>
						) : null}
						<DialogFooter>
							<Button
								type="button"
								variant="outline"
								disabled={busy}
								onClick={() => setRefundOpen(false)}
							>
								Close
							</Button>
							<Button type="submit" disabled={blocked}>
								{busy
									? "Submitting…"
									: refundLocked
										? "Retry same refund request"
										: "Submit refund request"}
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>
			<Dialog open={rejection !== null} onOpenChange={open => !open && !busy && setRejection(null)}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>
							Reject {rejection?.kind === "credit" ? "credit memo" : "refund record"}
						</DialogTitle>
						<DialogDescription>
							The request remains in the invoice history with its rejected status.
						</DialogDescription>
					</DialogHeader>
					<Label htmlFor="credit-reject-reason">Rejection reason</Label>
					<Textarea
						id="credit-reject-reason"
						value={rejectReason}
						onChange={event => setRejectReason(event.target.value)}
						disabled={blocked}
					/>
					{error ? (
						<p role="alert" className="text-destructive text-sm">
							{error}
						</p>
					) : null}
					<DialogFooter>
						<Button variant="outline" disabled={busy} onClick={() => setRejection(null)}>
							Cancel
						</Button>
						<Button disabled={blocked || !rejectReason.trim()} onClick={() => void reject()}>
							Confirm rejection
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</section>
	)
}
