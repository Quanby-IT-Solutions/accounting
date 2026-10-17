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

import type { OverdueAccount, OverdueAction, OverdueStatus } from "./ar-types"
import { DatePicker } from "./date-picker"

export type OverdueDraft = Omit<OverdueAccount, "id" | "refNo">

export const EMPTY_OVERDUE_DRAFT: OverdueDraft = {
	client: "",
	invoiceRef: "",
	daysPastDue: "",
	amount: "",
	lastPaymentDate: "",
	action: "First Notice",
	status: "Active",
	notes: "",
}

export function OverdueForm({
	draft,
	setDraft,
}: {
	draft: OverdueDraft
	setDraft: React.Dispatch<React.SetStateAction<OverdueDraft>>
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-orange-200 bg-orange-50 p-3 dark:border-orange-800 dark:bg-orange-950/40">
				<p className="text-muted-foreground text-xs font-medium">Overdue Ref. No.</p>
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
					<Label className="text-sm font-medium">Days Past Due</Label>
					<Input
						value={draft.daysPastDue}
						onChange={e => setDraft(d => ({ ...d, daysPastDue: e.target.value }))}
						placeholder="e.g. 30"
					/>
				</div>
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Outstanding Amount</Label>
					<Input
						value={draft.amount}
						onChange={e => setDraft(d => ({ ...d, amount: e.target.value }))}
						placeholder="₱0.00"
					/>
				</div>
			</div>
			<div className="space-y-1.5">
				<Label className="text-sm font-medium">Last Payment Date</Label>
				<DatePicker
					value={draft.lastPaymentDate}
					onChange={v => setDraft(d => ({ ...d, lastPaymentDate: v }))}
					placeholder="Last payment date (if any)"
				/>
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Follow-up Action</Label>
					<Select
						value={draft.action}
						onValueChange={v => setDraft(d => ({ ...d, action: v as OverdueAction }))}
					>
						<SelectTrigger>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{(
								[
									"First Notice",
									"Second Notice",
									"Final Notice",
									"For Collection",
									"Written Off",
								] as OverdueAction[]
							).map(a => (
								<SelectItem key={a} value={a}>
									{a}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Status</Label>
					<Select
						value={draft.status}
						onValueChange={v => setDraft(d => ({ ...d, status: v as OverdueStatus }))}
					>
						<SelectTrigger>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{(["Active", "Under Follow-up", "Settled", "Written Off"] as OverdueStatus[]).map(
								s => (
									<SelectItem key={s} value={s}>
										{s}
									</SelectItem>
								)
							)}
						</SelectContent>
					</Select>
				</div>
			</div>
			<div className="space-y-1.5">
				<Label className="text-sm font-medium">Notes</Label>
				<Textarea
					value={draft.notes}
					onChange={e => setDraft(d => ({ ...d, notes: e.target.value }))}
					placeholder="Follow-up actions, communications, etc."
					rows={2}
				/>
			</div>
		</div>
	)
}
