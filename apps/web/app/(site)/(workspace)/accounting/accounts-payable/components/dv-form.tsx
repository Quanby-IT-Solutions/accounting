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

import type { APStatus, DisbursementVoucher, PaymentMode } from "./ap-types"
import { DatePicker } from "./date-picker"

export type DVDraft = Omit<DisbursementVoucher, "id" | "dvNumber">

export const EMPTY_DV_DRAFT: DVDraft = {
	payee: "",
	purpose: "",
	amount: "",
	date: "",
	paymentMode: "Check",
	status: "Draft",
	type: "Manual",
	approvedBy: "",
	notes: "",
}

export function DVForm({
	draft,
	setDraft,
}: {
	draft: DVDraft
	setDraft: React.Dispatch<React.SetStateAction<DVDraft>>
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-800 dark:bg-emerald-950/40">
				<p className="text-muted-foreground text-xs font-medium">DV Number</p>
				<p className="text-sm text-slate-600 italic dark:text-slate-300">Auto-generated on save</p>
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Payee</Label>
					<Input
						value={draft.payee}
						onChange={e => setDraft(d => ({ ...d, payee: e.target.value }))}
						placeholder="Payee name"
					/>
				</div>
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">DV Type</Label>
					<Select
						value={draft.type}
						onValueChange={v => setDraft(d => ({ ...d, type: v as "Electronic" | "Manual" }))}
					>
						<SelectTrigger>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="Manual">Manual</SelectItem>
							<SelectItem value="Electronic">Electronic</SelectItem>
						</SelectContent>
					</Select>
				</div>
			</div>
			<div className="space-y-1.5">
				<Label className="text-sm font-medium">Purpose / Description</Label>
				<Textarea
					value={draft.purpose}
					onChange={e => setDraft(d => ({ ...d, purpose: e.target.value }))}
					placeholder="Purpose of disbursement"
					rows={2}
				/>
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Amount</Label>
					<Input
						value={draft.amount}
						onChange={e => setDraft(d => ({ ...d, amount: e.target.value }))}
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
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">DV Date</Label>
					<DatePicker
						value={draft.date}
						onChange={v => setDraft(d => ({ ...d, date: v }))}
						placeholder="Select DV date"
					/>
				</div>
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Approved By</Label>
					<Input
						value={draft.approvedBy}
						onChange={e => setDraft(d => ({ ...d, approvedBy: e.target.value }))}
						placeholder="Approving officer"
					/>
				</div>
			</div>
			<div className="space-y-1.5">
				<Label className="text-sm font-medium">Status</Label>
				<Select
					value={draft.status}
					onValueChange={v => setDraft(d => ({ ...d, status: v as APStatus }))}
				>
					<SelectTrigger>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{(
							[
								"Draft",
								"Pending Review",
								"For Approval",
								"Approved",
								"Paid",
								"Cancelled",
							] as APStatus[]
						).map(s => (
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
					placeholder="Additional notes"
					rows={2}
				/>
			</div>
		</div>
	)
}
