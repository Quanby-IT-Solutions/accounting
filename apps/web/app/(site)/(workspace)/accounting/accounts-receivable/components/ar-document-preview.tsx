"use client"

import type { ARInvoiceDraft } from "./ar-invoice-form"
import { getARStatusChip } from "./ar-types"
import type { CreditMemoDraft } from "./credit-memo-form"
import type { OverdueDraft } from "./overdue-form"
import type { PaymentDraft } from "./payment-form"

// ─── Shared Primitives ────────────────────────────────────────────────────────

function Letterhead() {
	return (
		<div className="mb-1 text-center">
			<p className="text-[9px] tracking-widest text-gray-500 uppercase">
				Republic of the Philippines
			</p>
			<p className="text-[11px] font-bold tracking-wide text-gray-800 uppercase">
				Philippine Crop Insurance Corporation
			</p>
			<p className="text-[9px] text-gray-500">Finance and Administration Department</p>
		</div>
	)
}

function DocDivider() {
	return <div className="my-3 border-t border-gray-300" />
}

function DocValue({ value }: { value?: string }) {
	return <span className={value ? "text-gray-900" : "text-gray-300 italic"}>{value || "—"}</span>
}

function StatusBadge({ status }: { status: string }) {
	return (
		<span
			className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${getARStatusChip(status)}`}
		>
			{status}
		</span>
	)
}

function LabeledRow({
	label,
	value,
	mono = false,
}: {
	label: string
	value?: string
	mono?: boolean
}) {
	return (
		<div className="flex gap-1 text-[11px] leading-snug">
			<span className="w-32 shrink-0 font-semibold text-gray-600">{label}:</span>
			<span className={`text-gray-900 ${mono ? "font-mono" : ""}`}>
				<DocValue value={value} />
			</span>
		</div>
	)
}

function SignatureLine({ label }: { label: string }) {
	return (
		<div className="flex flex-col items-center gap-1">
			<div className="h-8 w-full border-b border-gray-500" />
			<span className="text-center text-[9px] font-semibold tracking-wider text-gray-500 uppercase">
				{label}
			</span>
		</div>
	)
}

// ─── AR Billing Invoice Preview ───────────────────────────────────────────────

export function ARInvoicePreview({
	draft,
	invoiceNo,
}: {
	draft: ARInvoiceDraft
	invoiceNo?: string
}) {
	return (
		<div className="document-paper bg-white p-6 font-sans text-sm">
			<Letterhead />
			<DocDivider />

			<div className="mb-4 flex items-start justify-between">
				<h2 className="text-base font-bold tracking-wide text-gray-800 uppercase">
					Billing Invoice
				</h2>
				<div className="text-right">
					<p className="text-[9px] font-semibold tracking-widest text-gray-400 uppercase">
						Invoice No.
					</p>
					<p className="font-mono text-xs font-bold text-gray-800">
						{invoiceNo ?? <span className="font-normal text-gray-400 italic">Auto-generated</span>}
					</p>
				</div>
			</div>

			<div className="mb-4 grid grid-cols-2 gap-x-6 gap-y-1.5">
				<LabeledRow label="Date Issued" value={draft.dateIssued} />
				<LabeledRow label="Due Date" value={draft.dueDate} />
				<LabeledRow label="Payment Mode" value={draft.paymentMode} />
			</div>

			<div className="mb-4 rounded border border-gray-200 bg-gray-50 px-3 py-2">
				<p className="mb-0.5 text-[9px] font-bold tracking-widest text-gray-400 uppercase">
					Bill To
				</p>
				<p className="text-[12px] font-semibold text-gray-900">
					<DocValue value={draft.client} />
				</p>
			</div>

			<table className="mb-4 w-full border-collapse border border-gray-300 text-[11px]">
				<thead>
					<tr className="bg-gray-100">
						<th className="border border-gray-300 px-2 py-1.5 text-left font-semibold text-gray-700">
							Description of Services / Premium
						</th>
						<th className="w-28 border border-gray-300 px-2 py-1.5 text-right font-semibold text-gray-700">
							Amount Due
						</th>
					</tr>
				</thead>
				<tbody>
					<tr>
						<td className="border border-gray-300 px-2 py-2 align-top text-gray-800">
							<DocValue value={draft.description} />
						</td>
						<td className="border border-gray-300 px-2 py-2 text-right font-mono font-semibold text-gray-900">
							<DocValue value={draft.amount} />
						</td>
					</tr>
				</tbody>
				<tfoot>
					<tr className="bg-gray-50">
						<td className="border border-gray-300 px-2 py-1.5 text-right text-xs font-semibold text-gray-600">
							Total Amount Due
						</td>
						<td className="border border-gray-300 px-2 py-1.5 text-right font-mono font-bold text-gray-900">
							<DocValue value={draft.amount} />
						</td>
					</tr>
				</tfoot>
			</table>

			<div className="mb-4 flex items-center gap-3 text-[11px]">
				<span className="font-semibold text-gray-600">Status:</span>
				<StatusBadge status={draft.status} />
			</div>

			{draft.notes && (
				<div className="mb-4 rounded border border-gray-200 bg-gray-50 px-3 py-2">
					<p className="mb-0.5 text-[9px] font-bold tracking-widest text-gray-400 uppercase">
						Notes / Remarks
					</p>
					<p className="text-[11px] leading-relaxed text-gray-800">{draft.notes}</p>
				</div>
			)}

			<DocDivider />
			<div className="grid grid-cols-3 gap-4">
				<SignatureLine label="Prepared by" />
				<SignatureLine label="Noted by" />
				<SignatureLine label="Approved by" />
			</div>
		</div>
	)
}

// ─── Official Receipt Preview ─────────────────────────────────────────────────

export function PaymentPreview({ draft, receiptNo }: { draft: PaymentDraft; receiptNo?: string }) {
	return (
		<div className="document-paper bg-white p-6 font-sans text-sm">
			<Letterhead />
			<DocDivider />

			<div className="mb-4 flex items-start justify-between">
				<h2 className="text-base font-bold tracking-wide text-gray-800 uppercase">
					Official Receipt
				</h2>
				<div className="text-right">
					<p className="text-[9px] font-semibold tracking-widest text-gray-400 uppercase">
						OR Number
					</p>
					<p className="font-mono text-xs font-bold text-gray-800">
						{receiptNo ?? <span className="font-normal text-gray-400 italic">Auto-generated</span>}
					</p>
				</div>
			</div>

			<div className="mb-4 grid grid-cols-2 gap-x-6 gap-y-1.5">
				<LabeledRow label="Payment Date" value={draft.paymentDate} />
				<LabeledRow label="Payment Mode" value={draft.paymentMode} />
				<LabeledRow label="Invoice Ref." value={draft.invoiceRef} mono />
			</div>

			<div className="mb-4 rounded border border-gray-200 bg-gray-50 px-3 py-2">
				<p className="mb-0.5 text-[9px] font-bold tracking-widest text-gray-400 uppercase">
					Received From
				</p>
				<p className="text-[12px] font-semibold text-gray-900">
					<DocValue value={draft.client} />
				</p>
			</div>

			<table className="mb-4 w-full border-collapse border border-gray-300 text-[11px]">
				<thead>
					<tr className="bg-gray-100">
						<th className="border border-gray-300 px-2 py-1.5 text-left font-semibold text-gray-700">
							Payment for
						</th>
						<th className="w-32 border border-gray-300 px-2 py-1.5 text-right font-semibold text-gray-700">
							Amount Received
						</th>
					</tr>
				</thead>
				<tbody>
					<tr>
						<td className="border border-gray-300 px-2 py-2 text-gray-800">
							Invoice <DocValue value={draft.invoiceRef} />
						</td>
						<td className="border border-gray-300 px-2 py-2 text-right font-mono font-bold text-gray-900">
							<DocValue value={draft.amountReceived} />
						</td>
					</tr>
				</tbody>
			</table>

			<div className="mb-4 flex items-center gap-3 text-[11px]">
				<span className="font-semibold text-gray-600">Status:</span>
				<StatusBadge status={draft.status} />
			</div>

			{draft.notes && (
				<div className="mb-4 rounded border border-gray-200 bg-gray-50 px-3 py-2">
					<p className="mb-0.5 text-[9px] font-bold tracking-widest text-gray-400 uppercase">
						Notes
					</p>
					<p className="text-[11px] leading-relaxed text-gray-800">{draft.notes}</p>
				</div>
			)}

			<DocDivider />
			<div className="grid grid-cols-2 gap-4">
				<SignatureLine label="Cashier / Collector" />
				<SignatureLine label="Received by" />
			</div>
		</div>
	)
}

// ─── Credit Memo Preview ──────────────────────────────────────────────────────

export function CreditMemoPreview({ draft, memoNo }: { draft: CreditMemoDraft; memoNo?: string }) {
	return (
		<div className="document-paper bg-white p-6 font-sans text-sm">
			<Letterhead />
			<DocDivider />

			<div className="mb-4 flex items-start justify-between">
				<h2 className="text-base font-bold tracking-wide text-gray-800 uppercase">Credit Memo</h2>
				<div className="text-right">
					<p className="text-[9px] font-semibold tracking-widest text-gray-400 uppercase">
						Memo No.
					</p>
					<p className="font-mono text-xs font-bold text-gray-800">
						{memoNo ?? <span className="font-normal text-gray-400 italic">Auto-generated</span>}
					</p>
				</div>
			</div>

			<div className="mb-4 grid grid-cols-2 gap-x-6 gap-y-1.5">
				<LabeledRow label="Date" value={draft.date} />
				<LabeledRow label="Reason" value={draft.reason} />
				<LabeledRow label="Invoice Ref." value={draft.invoiceRef} mono />
			</div>

			<div className="mb-4 rounded border border-gray-200 bg-gray-50 px-3 py-2">
				<p className="mb-0.5 text-[9px] font-bold tracking-widest text-gray-400 uppercase">
					Issued To
				</p>
				<p className="text-[12px] font-semibold text-gray-900">
					<DocValue value={draft.client} />
				</p>
			</div>

			<table className="mb-4 w-full border-collapse border border-gray-300 text-[11px]">
				<thead>
					<tr className="bg-gray-100">
						<th className="border border-gray-300 px-2 py-1.5 text-left font-semibold text-gray-700">
							Reason for Credit
						</th>
						<th className="w-28 border border-gray-300 px-2 py-1.5 text-right font-semibold text-gray-700">
							Credit Amount
						</th>
					</tr>
				</thead>
				<tbody>
					<tr>
						<td className="border border-gray-300 px-2 py-2 text-gray-800">
							<DocValue value={draft.reason} />
						</td>
						<td className="border border-gray-300 px-2 py-2 text-right font-mono font-bold text-gray-900">
							<DocValue value={draft.amount} />
						</td>
					</tr>
				</tbody>
			</table>

			<div className="mb-4 flex items-center gap-3 text-[11px]">
				<span className="font-semibold text-gray-600">Status:</span>
				<StatusBadge status={draft.status} />
			</div>

			{draft.notes && (
				<div className="mb-4 rounded border border-gray-200 bg-gray-50 px-3 py-2">
					<p className="mb-0.5 text-[9px] font-bold tracking-widest text-gray-400 uppercase">
						Notes
					</p>
					<p className="text-[11px] leading-relaxed text-gray-800">{draft.notes}</p>
				</div>
			)}

			<DocDivider />
			<div className="grid grid-cols-2 gap-4">
				<SignatureLine label="Prepared by" />
				<SignatureLine label="Approved by" />
			</div>
		</div>
	)
}

// ─── Overdue / Aging Notice Preview ──────────────────────────────────────────

export function OverduePreview({ draft, refNo }: { draft: OverdueDraft; refNo?: string }) {
	return (
		<div className="document-paper bg-white p-6 font-sans text-sm">
			<Letterhead />
			<DocDivider />

			<div className="mb-4 flex items-start justify-between">
				<h2 className="text-base font-bold tracking-wide text-gray-800 uppercase">
					AR Aging Notice
				</h2>
				<div className="text-right">
					<p className="text-[9px] font-semibold tracking-widest text-gray-400 uppercase">
						Reference No.
					</p>
					<p className="font-mono text-xs font-bold text-gray-800">
						{refNo ?? <span className="font-normal text-gray-400 italic">Auto-generated</span>}
					</p>
				</div>
			</div>

			<div className="mb-4 grid grid-cols-2 gap-x-6 gap-y-1.5">
				<LabeledRow label="Invoice Ref." value={draft.invoiceRef} mono />
				<LabeledRow
					label="Days Past Due"
					value={draft.daysPastDue ? `${draft.daysPastDue} days` : undefined}
				/>
				<LabeledRow label="Outstanding" value={draft.amount} />
				<LabeledRow label="Last Payment" value={draft.lastPaymentDate} />
				<LabeledRow label="Action" value={draft.action} />
			</div>

			<div className="mb-4 rounded border border-gray-200 bg-gray-50 px-3 py-2">
				<p className="mb-0.5 text-[9px] font-bold tracking-widest text-gray-400 uppercase">
					Addressee
				</p>
				<p className="text-[12px] font-semibold text-gray-900">
					<DocValue value={draft.client} />
				</p>
			</div>

			<div className="mb-4 flex items-center gap-3 text-[11px]">
				<span className="font-semibold text-gray-600">Status:</span>
				<StatusBadge status={draft.status} />
			</div>

			{draft.notes && (
				<div className="mb-4 rounded border border-gray-200 bg-gray-50 px-3 py-2">
					<p className="mb-0.5 text-[9px] font-bold tracking-widest text-gray-400 uppercase">
						Notes / Actions Taken
					</p>
					<p className="text-[11px] leading-relaxed text-gray-800">{draft.notes}</p>
				</div>
			)}

			<DocDivider />
			<div className="grid grid-cols-2 gap-4">
				<SignatureLine label="AR Officer" />
				<SignatureLine label="Department Head" />
			</div>
		</div>
	)
}
