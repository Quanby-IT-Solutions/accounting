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

import type { APStatus, PaymentMode, PurchaseOrder } from "./ap-types"
import { DatePicker } from "./date-picker"

export type POFilter = "All" | "Draft" | "Pending" | "Approved" | "Paid" | "Discrepancy"

export const PO_FILTER_TABS: StepperTabItem[] = [
	{ value: "All", label: "All" },
	{ value: "Draft", label: "Draft" },
	{ value: "Pending", label: "Pending" },
	{ value: "Approved", label: "Approved" },
	{ value: "Paid", label: "Paid" },
	{ value: "Discrepancy", label: "Discrepancy" },
]

export function matchesPOFilter(status: string, filter: POFilter) {
	if (filter === "All") return true
	if (filter === "Draft") return status === "Draft" || status === "Cancelled"
	if (filter === "Pending") return status === "Pending Review" || status === "For Approval"
	if (filter === "Approved") return status === "Approved"
	if (filter === "Paid") return status === "Paid"
	if (filter === "Discrepancy") return status === "With Discrepancy"
	return true
}

export type PODraft = Omit<PurchaseOrder, "id" | "poNumber">

export const EMPTY_PO_DRAFT: PODraft = {
	vendor: "",
	description: "",
	amount: "",
	date: "",
	dueDate: "",
	status: "Draft",
	invoiceRef: "",
	paymentMode: "Check",
	notes: "",
}

export function POForm({
	draft,
	setDraft,
}: {
	draft: PODraft
	setDraft: React.Dispatch<React.SetStateAction<PODraft>>
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-indigo-200 bg-indigo-50 p-3 dark:border-indigo-800 dark:bg-indigo-950/40">
				<p className="text-muted-foreground text-xs font-medium">PO Number</p>
				<p className="text-sm text-slate-600 italic dark:text-slate-300">Auto-generated on save</p>
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Vendor / Supplier</Label>
					<Input
						value={draft.vendor}
						onChange={e => setDraft(d => ({ ...d, vendor: e.target.value }))}
						placeholder="Vendor name"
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
				<Label className="text-sm font-medium">Description of Goods / Services</Label>
				<Textarea
					value={draft.description}
					onChange={e => setDraft(d => ({ ...d, description: e.target.value }))}
					placeholder="Describe the goods or services being procured"
					rows={2}
				/>
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Total Amount</Label>
					<Input
						value={draft.amount}
						onChange={e => setDraft(d => ({ ...d, amount: e.target.value }))}
						placeholder="₱0.00"
					/>
				</div>
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">Invoice Reference</Label>
					<Input
						value={draft.invoiceRef}
						onChange={e => setDraft(d => ({ ...d, invoiceRef: e.target.value }))}
						placeholder="INV-YYYY-XXXX (if available)"
					/>
				</div>
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label className="text-sm font-medium">PO Date</Label>
					<DatePicker
						value={draft.date}
						onChange={v => setDraft(d => ({ ...d, date: v }))}
						placeholder="Select PO date"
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
								"With Discrepancy",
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
					placeholder="Additional notes or remarks"
					rows={2}
				/>
			</div>
		</div>
	)
}
