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

import type { InvoiceMatch } from "./ap-types"
import { DatePicker } from "./date-picker"

export type IMDraft = Omit<InvoiceMatch, "id" | "invoiceNo">

export const EMPTY_IM_DRAFT: IMDraft = {
	poNumber: "",
	vendor: "",
	invoiceAmount: "",
	receivedAmount: "",
	matchStatus: "Unmatched",
	date: "",
	notes: "",
}

export function InvoiceForm({
	draft,
	setDraft,
}: {
	draft: IMDraft
	setDraft: React.Dispatch<React.SetStateAction<IMDraft>>
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-sky-200 bg-sky-50 p-3 dark:border-sky-800 dark:bg-sky-950/40">
				<p className="text-muted-foreground text-xs font-medium">Invoice Number</p>
				<p className="text-sm text-slate-600 italic dark:text-slate-300">Auto-generated on save</p>
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Vendor</Label>
					<Input
						value={draft.vendor}
						onChange={e => setDraft(d => ({ ...d, vendor: e.target.value }))}
						placeholder="Vendor / supplier name"
					/>
				</div>
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">PO Reference</Label>
					<Input
						value={draft.poNumber}
						onChange={e => setDraft(d => ({ ...d, poNumber: e.target.value }))}
						placeholder="PO-YYYY-XXXX (if available)"
					/>
				</div>
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Invoice Amount</Label>
					<Input
						value={draft.invoiceAmount}
						onChange={e => setDraft(d => ({ ...d, invoiceAmount: e.target.value }))}
						placeholder="₱0.00"
					/>
				</div>
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Received Amount</Label>
					<Input
						value={draft.receivedAmount}
						onChange={e => setDraft(d => ({ ...d, receivedAmount: e.target.value }))}
						placeholder="₱0.00"
					/>
				</div>
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Invoice Date</Label>
					<DatePicker
						value={draft.date}
						onChange={v => setDraft(d => ({ ...d, date: v }))}
						placeholder="Select invoice date"
					/>
				</div>
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Match Status</Label>
					<Select
						value={draft.matchStatus}
						onValueChange={v =>
							setDraft(d => ({ ...d, matchStatus: v as InvoiceMatch["matchStatus"] }))
						}
					>
						<SelectTrigger>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{(
								["Matched", "Partial", "Unmatched", "Discrepancy"] as InvoiceMatch["matchStatus"][]
							).map(s => (
								<SelectItem key={s} value={s}>
									{s}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
			</div>
			<div className="space-y-1.5">
				<Label className="text-sm font-medium">Notes</Label>
				<Textarea
					value={draft.notes}
					onChange={e => setDraft(d => ({ ...d, notes: e.target.value }))}
					placeholder="Additional notes"
					rows={2}
				/>
			</div>
		</div>
	)
}
