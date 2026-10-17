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
import { type StepperTabItem } from "@/core/components/ui/stepper-tabs"
import { Textarea } from "@/core/components/ui/textarea"

import type { ARInvoice, ARStatus, PaymentMode } from "./ar-types"
import { DatePicker } from "./date-picker"

export type ARInvoiceFilter = "All" | "Draft" | "Sent" | "Partial" | "Paid" | "Overdue"

export const AR_INVOICE_FILTER_TABS: StepperTabItem[] = [
	{ value: "All", label: "All" },
	{ value: "Draft", label: "Draft" },
	{ value: "Sent", label: "Sent" },
	{ value: "Partial", label: "Partial" },
	{ value: "Paid", label: "Paid" },
	{ value: "Overdue", label: "Overdue" },
]

export function matchesARInvoiceFilter(status: string, filter: ARInvoiceFilter): boolean {
	if (filter === "All") return true
	if (filter === "Draft") return status === "Draft" || status === "Cancelled"
	if (filter === "Sent") return status === "Sent"
	if (filter === "Partial") return status === "Partially Paid"
	if (filter === "Paid") return status === "Paid"
	if (filter === "Overdue") return status === "Overdue"
	return true
}

export type ARInvoiceDraft = Omit<ARInvoice, "id" | "invoiceNo">

export const EMPTY_AR_INVOICE_DRAFT: ARInvoiceDraft = {
	client: "",
	description: "",
	amount: "",
	dateIssued: "",
	dueDate: "",
	paymentMode: "Bank Transfer",
	status: "Draft",
	notes: "",
}

export function ARInvoiceForm({
	draft,
	setDraft,
}: {
	draft: ARInvoiceDraft
	setDraft: React.Dispatch<React.SetStateAction<ARInvoiceDraft>>
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-sky-200 bg-sky-50 p-3 dark:border-sky-800 dark:bg-sky-950/40">
				<p className="text-muted-foreground text-xs font-medium">Invoice No.</p>
				<p className="text-sm text-slate-600 italic dark:text-slate-300">Auto-generated on save</p>
			</div>
			<div className="space-y-1.5">
				<Label className="text-sm font-medium">Client / Member</Label>
				<Input
					value={draft.client}
					onChange={e => setDraft(d => ({ ...d, client: e.target.value }))}
					placeholder="Client or member name"
				/>
			</div>
			<div className="space-y-1.5">
				<Label className="text-sm font-medium">Description of Services / Premium</Label>
				<Textarea
					value={draft.description}
					onChange={e => setDraft(d => ({ ...d, description: e.target.value }))}
					placeholder="Insurance premium, service fee, assessment, etc."
					rows={2}
				/>
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Amount Due</Label>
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
					<Label className="text-sm font-medium">Date Issued</Label>
					<DatePicker
						value={draft.dateIssued}
						onChange={v => setDraft(d => ({ ...d, dateIssued: v }))}
						placeholder="Select issue date"
					/>
				</div>
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Due Date</Label>
					<DatePicker
						value={draft.dueDate}
						onChange={v => setDraft(d => ({ ...d, dueDate: v }))}
						placeholder="Select due date"
					/>
				</div>
			</div>
			<div className="space-y-1.5">
				<Label className="text-sm font-medium">Status</Label>
				<Select
					value={draft.status}
					onValueChange={v => setDraft(d => ({ ...d, status: v as ARStatus }))}
				>
					<SelectTrigger>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{(
							["Draft", "Sent", "Partially Paid", "Paid", "Overdue", "Cancelled"] as ARStatus[]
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
					placeholder="Additional notes or remarks"
					rows={2}
				/>
			</div>
		</div>
	)
}
