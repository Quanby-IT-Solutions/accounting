"use client"

import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"

import type { RecordType } from "./ap-types"

const RECORD_TYPES: {
	type: RecordType
	label: string
	description: string
	badge: string
	color: string
	border: string
	bg: string
	icon: string
}[] = [
	{
		type: "purchase-order",
		label: "Purchase Order",
		description: "Create a new AP purchase order for goods or services from a vendor.",
		badge: "PO",
		color: "text-indigo-700 dark:text-indigo-300",
		border: "border-indigo-300 dark:border-indigo-800",
		bg: "bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-950/40",
		icon: "📋",
	},
	{
		type: "invoice",
		label: "Invoice / Receipt Match",
		description: "Register a supplier invoice and match it to received goods or services.",
		badge: "INV",
		color: "text-sky-700 dark:text-sky-300",
		border: "border-sky-300 dark:border-sky-800",
		bg: "bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-950/40",
		icon: "🧾",
	},
	{
		type: "disbursement-voucher",
		label: "Disbursement Voucher",
		description: "Create a manual or electronic DV for payment approval and scheduling.",
		badge: "DV",
		color: "text-emerald-700 dark:text-emerald-300",
		border: "border-emerald-300 dark:border-emerald-800",
		bg: "bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/40",
		icon: "💳",
	},
	{
		type: "discrepancy",
		label: "Discrepancy Report",
		description: "Log a variance or discrepancy found between a PO, invoice, or delivery.",
		badge: "DISC",
		color: "text-rose-700 dark:text-rose-300",
		border: "border-rose-300 dark:border-rose-800",
		bg: "bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/40",
		icon: "⚠️",
	},
]

export function RecordTypePicker({
	open,
	onOpenChange,
	onSelect,
}: {
	open: boolean
	onOpenChange: (v: boolean) => void
	onSelect: (type: RecordType) => void
}) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-2xl">
				<DialogHeader>
					<DialogTitle className="text-lg font-semibold">Create New AP Record</DialogTitle>
					<DialogDescription>
						Select the type of Accounts Payable record you want to create.
					</DialogDescription>
				</DialogHeader>
				<div className="mt-2 grid gap-3 sm:grid-cols-2">
					{RECORD_TYPES.map(rt => (
						<button
							key={rt.type}
							type="button"
							onClick={() => {
								onOpenChange(false)
								onSelect(rt.type)
							}}
							className={`group flex items-start gap-4 rounded-xl border-2 p-4 text-left transition-all duration-150 ${rt.border} ${rt.bg} focus-visible:ring-primary/40 focus-visible:ring-2 focus-visible:outline-none`}
						>
							<div className="bg-background mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-current/20 text-xl shadow-sm">
								{rt.icon}
							</div>
							<div className="min-w-0">
								<div className="flex items-center gap-2">
									<span className={`font-semibold ${rt.color}`}>{rt.label}</span>
									<span
										className={`rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${rt.border} ${rt.color}`}
									>
										{rt.badge}
									</span>
								</div>
								<p className="text-muted-foreground mt-1 text-xs leading-relaxed">
									{rt.description}
								</p>
							</div>
						</button>
					))}
				</div>
				<div className="text-muted-foreground pt-1 text-center text-xs">
					You can also use the quick-create buttons inside each tab.
				</div>
			</DialogContent>
		</Dialog>
	)
}
