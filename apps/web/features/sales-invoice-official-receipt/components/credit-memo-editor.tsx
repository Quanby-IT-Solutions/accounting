"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { registeredSellerTin } from "@repo/contracts/receipt-template"

import { Button } from "@/core/components/ui/button"
import { DialogDescription, DialogFooter } from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { Textarea } from "@/core/components/ui/textarea"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

import {
	useReceiptTemplateQuery,
	type SalesInvoice,
} from "../api/use-sales-invoice-official-receipt"
import { buildCreditMemoMarkup } from "../lib/credit-memo-document"
import { currency, money, roundMoney, selectClass, uuidPattern } from "./invoice-credit-panel"
import { InvoicePreviewSkeleton } from "./invoice-preview-skeleton"
import { ReceiptDocument } from "./receipt-document"

type CreditRequest = V1Inputs["invoiceCredits"]["issueCreditMemo"]
export type CreditMemo = V1Outputs["invoiceCredits"]["issueCreditMemo"]
type CreditForm = {
	kind: "quantity_return" | "price_reduction"
	lineId: string
	quantity: string
	amount: string
	reason: string
	condition: CreditRequest["itemCondition"]
	restock: boolean
}

const emptyForm: CreditForm = {
	kind: "quantity_return",
	lineId: "",
	quantity: "1",
	amount: "",
	reason: "",
	condition: "good",
	restock: false,
}
const manilaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" })

function readIntent(key: string, invoiceId: number): CreditRequest | null {
	try {
		const saved = JSON.parse(window.sessionStorage.getItem(key) ?? "null") as CreditRequest | null
		return saved?.salesInvoiceId === invoiceId && uuidPattern.test(saved.requestId) ? saved : null
	} catch {
		return null
	}
}

/** The server answered that it saved nothing, so the details can be corrected and sent again. */
function wasRefused(cause: unknown) {
	const status = typeof cause === "object" && cause && "status" in cause ? cause.status : null
	return [400, 401, 403, 404, 422].includes(Number(status))
}

/**
 * The credit memo window: the form on the left, locked until an invoice is
 * selected, and the credit memo itself on the right. One action creates and
 * posts it. Mount it with a key per selected invoice.
 */
export function CreditMemoEditor({
	invoice,
	companyId,
	userId,
	online,
	onCreated,
	onCancel,
	children,
}: {
	invoice: SalesInvoice | null
	companyId: string
	userId: string
	online: boolean
	onCreated: (memo: CreditMemo) => void
	onCancel: () => void
	children: ReactNode
}) {
	const queryClient = useQueryClient()
	const invoiceId = invoice?.id ?? 0
	const storageKey = `qei.credit-memo-intent.v1:${userId}:${companyId}:${invoiceId}`
	const [form, setForm] = useState<CreditForm>(emptyForm)
	const [intent, setIntent] = useState<CreditRequest | null>(null)
	const [busy, setBusy] = useState(false)
	const busyRef = useRef(false)
	const [error, setError] = useState<string | null>(null)
	const credits = useQuery({
		...orpc.invoiceCredits.listCreditMemos.queryOptions({ input: { salesInvoiceId: invoiceId } }),
		enabled: invoice !== null,
		retry: false,
		refetchOnWindowFocus: false,
	})
	const source = useQuery({
		...orpc.invoiceCredits.creditMemoSource.queryOptions({ input: { salesInvoiceId: invoiceId } }),
		enabled: invoice !== null,
		retry: false,
		staleTime: 0,
		refetchOnWindowFocus: false,
	})
	const template = useReceiptTemplateQuery(companyId)
	const issueCredit = useMutation({
		// The window shows a refusal itself, and the page names the posted memo.
		...orpc.invoiceCredits.issueCreditMemo.mutationOptions({ meta: { toast: { silent: true } } }),
		retry: false,
		networkMode: "always",
	})

	useEffect(() => {
		const saved = invoiceId ? readIntent(storageKey, invoiceId) : null
		if (!saved) return
		setIntent(saved)
		setForm({
			kind: saved.memoKind ?? "quantity_return",
			lineId: String(saved.salesInvoiceLineId),
			quantity: String(saved.quantityReturned),
			amount: String(saved.returnAmount),
			reason: saved.returnReason,
			condition: saved.itemCondition,
			restock: Boolean(saved.restock),
		})
	}, [storageKey, invoiceId])

	const lines = invoice?.lineItems ?? []
	const selectedLine = form.lineId ? lines.find(line => String(line.id) === form.lineId) : lines[0]
	const active = (credits.data ?? []).filter(row => row.approvalStatus !== "rejected")
	const unposted = active.filter(row => row.postingStatus !== "posted").length
	const reserved = active.filter(row => row.salesInvoiceLineId === selectedLine?.id)
	const lineGross = selectedLine
		? roundMoney(
				money(selectedLine.netAmount) +
					(selectedLine.vatInclusive === false ? money(selectedLine.vatAmount) : 0)
			)
		: 0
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
	const quantity = form.kind === "price_reduction" ? 0 : Number(form.quantity)
	const amountCap =
		form.kind === "price_reduction"
			? remainingGross
			: remainingQuantity > 0
				? Math.min(remainingGross, roundMoney((remainingGross * quantity) / remainingQuantity))
				: 0
	const creditAmount = form.amount === "" ? amountCap : Number(form.amount)
	const estimatedVat =
		remainingGross > 0 ? roundMoney((remainingVat * creditAmount) / remainingGross) : 0
	const unavailable = !invoice || !userId || !online || busy || credits.isLoading || credits.isError
	// A background refresh never interrupts typing; only sending waits for the current history.
	const blocked = unavailable || credits.isFetching
	const locked = unavailable || intent !== null
	const update = (changes: Partial<CreditForm>) => setForm(current => ({ ...current, ...changes }))

	function storeIntent(body: CreditRequest) {
		// Saved before it is sent, so a lost answer or a reload sends the same credit memo again.
		window.sessionStorage.setItem(storageKey, JSON.stringify(body))
		setIntent(body)
	}
	function clearIntent() {
		window.sessionStorage.removeItem(storageKey)
		setIntent(null)
	}
	function newRequest(): CreditRequest {
		if (
			!invoice ||
			!selectedLine ||
			!Number.isFinite(quantity) ||
			(form.kind === "quantity_return" && (quantity <= 0 || quantity > remainingQuantity))
		)
			throw new Error(
				"Enter a positive returned quantity within the selected line's remaining quantity."
			)
		if (
			!Number.isFinite(creditAmount) ||
			roundMoney(creditAmount) <= 0 ||
			creditAmount > amountCap + 0.009
		)
			throw new Error(
				"Enter a positive credit amount within this line's remaining value for the selected quantity."
			)
		if (!form.reason.trim()) throw new Error("Enter a reason for the credit memo.")
		return {
			salesInvoiceId: invoice.id,
			salesInvoiceLineId: selectedLine.id,
			memoKind: form.kind,
			quantityReturned: quantity,
			returnAmount: roundMoney(creditAmount),
			returnReason: form.reason.trim(),
			itemCondition: form.condition,
			restock: form.kind === "quantity_return" && form.restock,
			requestId: crypto.randomUUID(),
		}
	}
	async function submit() {
		if (busyRef.current) return
		if (!online || !navigator.onLine) {
			setError("Connect to the internet to create a credit memo. It is never queued offline.")
			return
		}
		if (blocked) {
			setError("Select an invoice and wait for its credit history before continuing.")
			return
		}
		busyRef.current = true
		setBusy(true)
		setError(null)
		try {
			const body = intent ?? newRequest()
			if (!intent) storeIntent(body)
			const memo = await issueCredit.mutateAsync(body)
			clearIntent()
			for (const queryKey of [
				orpc.invoiceCredits.key(),
				orpc.salesInvoices.list.key(),
				orpc.salesInvoices.get.key(),
			])
				void queryClient.invalidateQueries({ queryKey })
			onCreated(memo)
		} catch (cause) {
			if (wasRefused(cause)) clearIntent()
			setError(
				getApiErrorMessage(
					cause,
					"We could not confirm whether the credit memo was posted. Try again: the same credit memo is sent, so it is never posted twice."
				)
			)
		} finally {
			busyRef.current = false
			setBusy(false)
		}
	}

	const facts = source.data?.salesInvoiceId === invoiceId ? source.data : undefined
	const letterhead = template.data?.companyId === companyId ? template.data : undefined
	const printedAmount = Number.isFinite(creditAmount) ? creditAmount : 0
	const markup = buildCreditMemoMarkup({
		logoUrl: letterhead?.logoUrl,
		seller: facts?.seller ?? {
			tradeName: letterhead?.brandName,
			registeredName: letterhead?.sellerRegisteredName,
			tin: letterhead?.sellerTin ? registeredSellerTin(letterhead.sellerTin, "00000") : null,
			address: letterhead?.sellerAddress,
		},
		customer: facts?.customer,
		originalDocumentNo:
			facts?.originalDocumentNo ?? invoice?.primaryDocumentNo ?? invoice?.invoiceNo ?? undefined,
		originalDate: facts?.transactionDate ?? invoice?.transactionDate ?? undefined,
		transactionNo: facts?.transactionNo,
		issueDate: manilaDay.format(new Date()),
		kind: form.kind,
		reason: form.reason,
		line: selectedLine
			? {
					lineNo: selectedLine.lineNo,
					description: selectedLine.description,
					quantity:
						form.kind === "price_reduction"
							? "0"
							: [form.quantity, selectedLine.unit].filter(Boolean).join(" "),
					unitPrice: money(selectedLine.unitPrice),
					vat: Number.isFinite(estimatedVat) ? estimatedVat : 0,
					amount: printedAmount,
					taxType: selectedLine.taxType,
				}
			: null,
		resultingBalance: facts
			? Math.max(
					0,
					roundMoney(
						Math.max(0, roundMoney(money(facts.netAfterCredits) - printedAmount)) -
							money(facts.amountPaid)
					)
				)
			: undefined,
	})

	return (
		<>
			<div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 sm:px-6 xl:overflow-hidden">
				<div className="grid min-w-0 gap-6 xl:h-full xl:min-h-0 xl:grid-cols-2">
					<div className="min-w-0 space-y-5 xl:min-h-0 xl:overflow-y-auto xl:pr-1">
						<DialogDescription>
							Select the invoice, fill in the credit, then create and post it. The number is
							assigned automatically and the original invoice is not changed.
						</DialogDescription>
						{children}
						<fieldset
							className="grid min-w-0 gap-4 md:grid-cols-2"
							disabled={locked}
							data-testid="credit-memo-fields"
						>
							<legend className="sr-only">Credit memo details</legend>
							{!invoice ? (
								<p className="text-muted-foreground text-xs md:col-span-2">
									Select an invoice above to unlock these fields.
								</p>
							) : null}
							<div className="min-w-0 space-y-2">
								<Label htmlFor="credit-kind">Credit memo type</Label>
								<select
									id="credit-kind"
									className={selectClass}
									value={form.kind}
									onChange={event =>
										update({
											kind: event.target.value as CreditForm["kind"],
											amount: "",
											restock: false,
										})
									}
								>
									<option value="quantity_return">Quantity return</option>
									<option value="price_reduction">Price reduction (no goods returned)</option>
								</select>
							</div>
							<div className="min-w-0 space-y-2">
								<Label htmlFor="credit-line">Item</Label>
								<select
									id="credit-line"
									className={selectClass}
									value={String(selectedLine?.id ?? "")}
									onChange={event =>
										update({
											lineId: event.target.value,
											amount: "",
											quantity: "1",
											restock: false,
										})
									}
								>
									{invoice ? null : <option value="">Select an invoice first</option>}
									{lines.map(line => (
										<option key={line.id} value={String(line.id)}>
											{line.lineNo || line.id}. {line.description}
										</option>
									))}
								</select>
								{selectedLine ? (
									<p className="text-muted-foreground text-xs">
										Remaining quantity {remainingQuantity}; remaining credit{" "}
										{currency(remainingGross)}.
									</p>
								) : null}
							</div>
							{form.kind === "quantity_return" ? (
								<>
									<div className="min-w-0 space-y-2">
										<Label htmlFor="credit-quantity">Quantity returned</Label>
										<Input
											id="credit-quantity"
											type="number"
											min="0.0001"
											max={invoice ? remainingQuantity : undefined}
											step="any"
											value={form.quantity}
											onChange={event => update({ quantity: event.target.value, amount: "" })}
										/>
									</div>
									<div className="min-w-0 space-y-2">
										<Label htmlFor="credit-condition">Item condition</Label>
										<select
											id="credit-condition"
											className={selectClass}
											value={form.condition}
											onChange={event =>
												update({ condition: event.target.value as CreditForm["condition"] })
											}
										>
											<option value="good">Good</option>
											<option value="damaged">Damaged</option>
											<option value="defective">Defective</option>
											<option value="expired">Expired</option>
										</select>
									</div>
									<label className="flex items-start gap-2 text-sm md:col-span-2">
										<input
											id="credit-restock"
											type="checkbox"
											className="mt-1"
											checked={form.restock}
											onChange={event => update({ restock: event.target.checked })}
										/>
										<span>
											Restore returned goods to stock
											<span className="text-muted-foreground mt-1 block text-xs">
												Needs the original inventory movement and cost. Leave off to credit the
												amount only.
											</span>
										</span>
									</label>
								</>
							) : (
								<p className="text-muted-foreground text-xs md:col-span-2">
									Returned quantity is zero. This amount reduction does not restore stock.
								</p>
							)}
							<div className="min-w-0 space-y-2 md:col-span-2">
								<Label htmlFor="credit-amount">Credit amount (including any VAT)</Label>
								<Input
									id="credit-amount"
									type="number"
									min="0.01"
									step="0.01"
									max={invoice ? Math.max(0, amountCap) : undefined}
									value={form.amount || (amountCap > 0 ? amountCap.toFixed(2) : "")}
									onChange={event => update({ amount: event.target.value })}
								/>
								{invoice ? (
									<p className="text-muted-foreground text-xs">
										VAT in this credit: {currency(estimatedVat)}. The final VAT comes from the
										original invoice when posted.
									</p>
								) : null}
							</div>
							<div className="min-w-0 space-y-2 md:col-span-2">
								<Label htmlFor="credit-reason">Reason</Label>
								<Textarea
									id="credit-reason"
									value={form.reason}
									placeholder="Why this credit is given"
									onChange={event => update({ reason: event.target.value })}
								/>
							</div>
						</fieldset>
						{unposted > 0 ? (
							<p role="status" className="text-muted-foreground text-xs">
								{unposted === 1
									? "1 earlier credit memo on this invoice is not posted yet"
									: `${unposted} earlier credit memos on this invoice are not posted yet`}{" "}
								and already reserves part of its value. Open it from the register to post or reject
								it.
							</p>
						) : null}
						<p className="text-muted-foreground text-xs">
							Do not use a credit memo for withholding tax (CWT) corrections only. They must not
							reduce sales or output VAT.
						</p>
					</div>
					<aside
						className="flex h-[max(0px,calc(90dvh-20rem))] min-h-0 min-w-0 flex-col overflow-hidden xl:h-full"
						aria-label="Credit memo preview"
					>
						<div className="bg-muted/30 flex min-h-0 flex-1 flex-col gap-2 rounded-md border p-2">
							<span className="text-muted-foreground shrink-0 text-xs">Credit memo preview</span>
							{source.isError ? (
								<p role="alert" className="text-destructive shrink-0 text-xs">
									{getApiErrorMessage(
										source.error,
										"The buyer and seller details could not be loaded."
									)}
								</p>
							) : null}
							<div
								className="min-h-0 w-full max-w-full flex-1 overflow-hidden rounded-lg border bg-white"
								data-testid="live-credit-memo-preview"
							>
								{template.isLoading ? (
									<InvoicePreviewSkeleton label="Loading your document template…" />
								) : (
									<ReceiptDocument draftMarkup={markup} fitToContainer />
								)}
							</div>
						</div>
					</aside>
				</div>
			</div>
			{credits.isError || error || (intent && !busy) ? (
				<div
					role="alert"
					className="bg-destructive/5 flex shrink-0 flex-wrap items-center gap-3 border-t px-6 py-3 text-sm"
				>
					{credits.isError ? (
						<>
							<span className="text-destructive">
								This invoice’s credit history could not be loaded.
							</span>
							<Button
								type="button"
								size="sm"
								variant="outline"
								onClick={() => void credits.refetch()}
							>
								Refresh credit history
							</Button>
						</>
					) : null}
					{error ? <span className="text-destructive">{error}</span> : null}
					{intent && !busy ? (
						<>
							<span>
								This credit memo was sent but not confirmed. Its details are kept on this browser.
							</span>
							<Button
								type="button"
								size="sm"
								variant="outline"
								disabled={blocked}
								onClick={() => {
									clearIntent()
									setError(null)
									void credits.refetch()
								}}
							>
								Edit after reviewing history
							</Button>
						</>
					) : null}
				</div>
			) : null}
			<DialogFooter className="mx-0 mb-0 shrink-0 border-t px-4 py-3 sm:px-6">
				<Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
					Cancel
				</Button>
				<Button type="button" disabled={blocked} onClick={() => void submit()}>
					{busy ? "Posting…" : intent ? "Try again" : "Create & Post Credit Memo"}
				</Button>
			</DialogFooter>
		</>
	)
}
