"use client"

import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { Textarea } from "@/core/components/ui/textarea"

import type { PaymentCollection, PaymentCollectionStatus, PaymentMode } from "./ar-types"
import { DatePicker } from "./date-picker"

export type PaymentDraft = Omit<PaymentCollection, "id" | "receiptNo">

export const EMPTY_PAYMENT_DRAFT: PaymentDraft = {
	client: "",
	invoiceRef: "",
	amountReceived: "",
	paymentDate: "",
	paymentMode: "Bank Transfer",
	status: "Received",
	notes: "",
}

export function PaymentForm({
	draft,
	setDraft,
}: {
	draft: PaymentDraft
	setDraft: React.Dispatch<React.SetStateAction<PaymentDraft>>
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-800 dark:bg-emerald-950/40">
				<p className="text-muted-foreground text-xs font-medium">Receipt No. (OR)</p>
				<p className="text-sm text-slate-600 italic dark:text-slate-300">Auto-generated on save</p>
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Client / Member</Label>
					<Input
						value={draft.client}
						onChange={e => setDraft(d => ({ ...d, client: e.target.value }))}
						placeholder="Client name"
					/>
				</div>
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Invoice Reference</Label>
					<Input
						value={draft.invoiceRef}
						onChange={e => setDraft(d => ({ ...d, invoiceRef: e.target.value }))}
						placeholder="INV-AR-YYYY-XXXX"
					/>
				</div>
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Amount Received</Label>
					<Input
						value={draft.amountReceived}
						onChange={e => setDraft(d => ({ ...d, amountReceived: e.target.value }))}
						placeholder="₱0.00"
					/>
				</div>
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Payment Mode</Label>
					<Select
						value={draft.paymentMode}
						onValueChange={v => setDraft(d => ({ ...d, paymentMode: v as PaymentMode }))}
					>
						<SelectTrigger>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{(["Check", "Cash", "Bank Transfer", "ADA", "Electronic"] as PaymentMode[]).map(m => (
								<SelectItem key={m} value={m}>
									{m}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
			</div>
			<div className="space-y-1.5">
				<Label className="text-sm font-medium">Payment Date</Label>
				<DatePicker
					value={draft.paymentDate}
					onChange={v => setDraft(d => ({ ...d, paymentDate: v }))}
					placeholder="Select payment date"
				/>
			</div>
			<div className="space-y-1.5">
				<Label className="text-sm font-medium">Status</Label>
				<Select
					value={draft.status}
					onValueChange={v => setDraft(d => ({ ...d, status: v as PaymentCollectionStatus }))}
				>
					<SelectTrigger>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{(["Received", "Cleared", "Bounced", "Cancelled"] as PaymentCollectionStatus[]).map(
							s => (
								<SelectItem key={s} value={s}>
									{s}
								</SelectItem>
							)
						)}
					</SelectContent>
				</Select>
			</div>
			<div className="space-y-1.5">
				<Label className="text-sm font-medium">Notes</Label>
				<Textarea
					value={draft.notes}
					onChange={e => setDraft(d => ({ ...d, notes: e.target.value }))}
					placeholder="Check number, bank reference, etc."
					rows={2}
				/>
			</div>
		</div>
	)
}
