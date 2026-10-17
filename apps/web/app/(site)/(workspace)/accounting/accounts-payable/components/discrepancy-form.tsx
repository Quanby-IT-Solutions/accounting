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

import type { Discrepancy } from "./ap-types"
import { DatePicker } from "./date-picker"

export type DiscDraft = Omit<Discrepancy, "id" | "refNumber">

export const EMPTY_DISC_DRAFT: DiscDraft = {
	poNumber: "",
	invoiceNo: "",
	type: "Quantity Variance",
	description: "",
	amount: "",
	status: "Open",
	reportedDate: "",
	resolvedDate: "",
	notes: "",
}

export function DiscrepancyForm({
	draft,
	setDraft,
}: {
	draft: DiscDraft
	setDraft: React.Dispatch<React.SetStateAction<DiscDraft>>
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-rose-200 bg-rose-50 p-3 dark:border-rose-800 dark:bg-rose-950/40">
				<p className="text-muted-foreground text-xs font-medium">Reference Number</p>
				<p className="text-sm text-slate-600 italic dark:text-slate-300">Auto-generated on save</p>
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">PO Number</Label>
					<Input
						value={draft.poNumber}
						onChange={e => setDraft(d => ({ ...d, poNumber: e.target.value }))}
						placeholder="PO-YYYY-XXXX"
					/>
				</div>
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Invoice No.</Label>
					<Input
						value={draft.invoiceNo}
						onChange={e => setDraft(d => ({ ...d, invoiceNo: e.target.value }))}
						placeholder="INV-YYYY-XXXX"
					/>
				</div>
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Discrepancy Type</Label>
					<Select
						value={draft.type}
						onValueChange={v => setDraft(d => ({ ...d, type: v as Discrepancy["type"] }))}
					>
						<SelectTrigger>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{(
								[
									"Price Variance",
									"Quantity Variance",
									"Quality Issue",
									"Delivery Discrepancy",
									"Other",
								] as Discrepancy["type"][]
							).map(t => (
								<SelectItem key={t} value={t}>
									{t}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Amount Involved</Label>
					<Input
						value={draft.amount}
						onChange={e => setDraft(d => ({ ...d, amount: e.target.value }))}
						placeholder="₱0.00"
					/>
				</div>
			</div>
			<div className="space-y-1.5">
				<Label className="text-sm font-medium">Description</Label>
				<Textarea
					value={draft.description}
					onChange={e => setDraft(d => ({ ...d, description: e.target.value }))}
					placeholder="Describe the discrepancy in detail"
					rows={3}
				/>
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Reported Date</Label>
					<DatePicker
						value={draft.reportedDate}
						onChange={v => setDraft(d => ({ ...d, reportedDate: v }))}
						placeholder="Date reported"
					/>
				</div>
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Resolved Date</Label>
					<DatePicker
						value={draft.resolvedDate}
						onChange={v => setDraft(d => ({ ...d, resolvedDate: v }))}
						placeholder="Date resolved (if any)"
					/>
				</div>
			</div>
			<div className="space-y-1.5">
				<Label className="text-sm font-medium">Status</Label>
				<Select
					value={draft.status}
					onValueChange={v => setDraft(d => ({ ...d, status: v as Discrepancy["status"] }))}
				>
					<SelectTrigger>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{(["Open", "Under Review", "Resolved", "Escalated"] as Discrepancy["status"][]).map(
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
					placeholder="Additional notes or follow-up actions"
					rows={2}
				/>
			</div>
		</div>
	)
}
