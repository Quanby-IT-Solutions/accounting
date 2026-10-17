"use client"

import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"

import type { ARRecordType } from "./ar-types"

const AR_RECORD_TYPES: {
	type: ARRecordType
	label: string
	description: string
	badge: string
	color: string
	border: string
	bg: string
	icon: string
}[] = [
	{
		type: "ar-invoice",
		label: "Billing Invoice",
		description: "Issue a new accounts receivable billing invoice to a client or member.",
		badge: "INV",
		color: "text-sky-700 dark:text-sky-300",
		border: "border-sky-300 dark:border-sky-800",
		bg: "bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-950/40",
		icon: "🧾",
	},
	{
		type: "payment",
		label: "Payment Collection",
		description: "Record a payment received from a client and issue an official receipt.",
		badge: "OR",
		color: "text-emerald-700 dark:text-emerald-300",
		border: "border-emerald-300 dark:border-emerald-800",
		bg: "bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/40",
		icon: "💳",
	},
	{
		type: "credit-memo",
		label: "Credit Memo",
		description: "Issue a credit adjustment for overpayment, cancellation, or rate correction.",
		badge: "CM",
		color: "text-purple-700 dark:text-purple-300",
		border: "border-purple-300 dark:border-purple-800",
		bg: "bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 dark:hover:bg-purple-950/40",
		icon: "📝",
	},
	{
		type: "overdue",
		label: "Overdue Account",
		description: "Log and follow up on overdue accounts. Issue demand notices.",
		badge: "OD",
		color: "text-orange-700 dark:text-orange-300",
		border: "border-orange-300 dark:border-orange-800",
		bg: "bg-orange-50 dark:bg-orange-950/40 hover:bg-orange-100 dark:hover:bg-orange-950/40",
		icon: "⚠️",
	},
]

export function ARRecordPicker({
	open,
	onOpenChange,
	onSelect,
}: {
	open: boolean
	onOpenChange: (v: boolean) => void
	onSelect: (type: ARRecordType) => void
}) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-2xl">
				<DialogHeader>
					<DialogTitle className="text-lg font-semibold">Create New AR Record</DialogTitle>
					<DialogDescription>
						Select the type of Accounts Receivable record you want to create.
					</DialogDescription>
				</DialogHeader>
				<div className="mt-2 grid grid-cols-2 gap-3">
					{AR_RECORD_TYPES.map(rt => (
						<button
							key={rt.type}
							type="button"
							onClick={() => {
								onSelect(rt.type)
								onOpenChange(false)
							}}
							className={`flex flex-col gap-2 rounded-lg border p-4 text-left transition-colors ${rt.bg} ${rt.border}`}
						>
							<div className="flex items-center gap-2">
								<span className="text-xl">{rt.icon}</span>
								<span
									className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${rt.color} ${rt.border}`}
								>
									{rt.badge}
								</span>
							</div>
							<p className={`text-sm font-semibold ${rt.color}`}>{rt.label}</p>
							<p className="text-xs text-gray-600 dark:text-slate-300">{rt.description}</p>
						</button>
					))}
				</div>
			</DialogContent>
		</Dialog>
	)
}
