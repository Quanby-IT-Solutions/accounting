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

import type { CreditMemo, CreditMemoReason, CreditMemoStatus } from "./ar-types"
import { DatePicker } from "./date-picker"

export type CreditMemoDraft = Omit<CreditMemo, "id" | "memoNo">

export const EMPTY_CREDIT_MEMO_DRAFT: CreditMemoDraft = {
	client: "",
	invoiceRef: "",
	reason: "Adjustment",
	amount: "",
	date: "",
	status: "Draft",
	notes: "",
}

export function CreditMemoForm({
	draft,
	setDraft,
}: {
	draft: CreditMemoDraft
	setDraft: React.Dispatch<React.SetStateAction<CreditMemoDraft>>
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-purple-200 bg-purple-50 p-3 dark:border-purple-800 dark:bg-purple-950/40">
				<p className="text-muted-foreground text-xs font-medium">Credit Memo No.</p>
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
					<Label className="text-sm font-medium">Reason</Label>
					<Select
						value={draft.reason}
						onValueChange={v => setDraft(d => ({ ...d, reason: v as CreditMemoReason }))}
					>
						<SelectTrigger>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{(
								["Overpayment", "Cancellation", "Adjustment", "Write-off"] as CreditMemoReason[]
							).map(r => (
								<SelectItem key={r} value={r}>
									{r}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Amount</Label>
					<Input
						value={draft.amount}
						onChange={e => setDraft(d => ({ ...d, amount: e.target.value }))}
						placeholder="₱0.00"
					/>
				</div>
			</div>
			<div className="space-y-1.5">
				<Label className="text-sm font-medium">Date</Label>
				<DatePicker
					value={draft.date}
					onChange={v => setDraft(d => ({ ...d, date: v }))}
					placeholder="Select date"
				/>
			</div>
			<div className="space-y-1.5">
				<Label className="text-sm font-medium">Status</Label>
				<Select
					value={draft.status}
					onValueChange={v => setDraft(d => ({ ...d, status: v as CreditMemoStatus }))}
				>
					<SelectTrigger>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{(["Draft", "Approved", "Applied", "Void"] as CreditMemoStatus[]).map(s => (
							<SelectItem key={s} value={s}>
								{s}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>
			<div className="space-y-1.5">
				<Label className="text-sm font-medium">Notes</Label>
				<Textarea
					value={draft.notes}
					onChange={e => setDraft(d => ({ ...d, notes: e.target.value }))}
					placeholder="Reason details or instructions"
					rows={2}
				/>
			</div>
		</div>
	)
}
