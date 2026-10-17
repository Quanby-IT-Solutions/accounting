"use client"

import { getStatusChip } from "./ap-types"
import type { DiscDraft } from "./discrepancy-form"
import type { DVDraft } from "./dv-form"
import type { IMDraft } from "./invoice-form"
import type { PODraft } from "./po-form"

// ─── Shared Letterhead ────────────────────────────────────────────────────────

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
		<span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${getStatusChip(status)}`}>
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

// ─── PO Preview ───────────────────────────────────────────────────────────────

export function POPreview({ draft, poNumber }: { draft: PODraft; poNumber?: string }) {
	return (
		<div className="document-paper bg-white p-6 font-sans text-sm">
			<Letterhead />
			<DocDivider />

			{/* Title + Number */}
			<div className="mb-4 flex items-start justify-between">
				<h2 className="text-base font-bold tracking-wide text-gray-800 uppercase">
					Purchase Order
				</h2>
				<div className="text-right">
					<p className="text-[9px] font-semibold tracking-widest text-gray-400 uppercase">
						PO Number
					</p>
					<p className="font-mono text-xs font-bold text-gray-800">
						{poNumber ?? <span className="font-normal text-gray-400 italic">Auto-generated</span>}
					</p>
				</div>
			</div>

			{/* Header fields */}
			<div className="mb-4 grid grid-cols-2 gap-x-6 gap-y-1.5">
				<LabeledRow label="PO Date" value={draft.date} />
				<LabeledRow label="Due Date" value={draft.dueDate} />
				<LabeledRow label="Payment Mode" value={draft.paymentMode} />
				<LabeledRow label="Invoice Ref." value={draft.invoiceRef} mono />
			</div>

			{/* Vendor */}
			<div className="mb-4 rounded border border-gray-200 bg-gray-50 px-3 py-2">
				<p className="mb-0.5 text-[9px] font-bold tracking-widest text-gray-400 uppercase">
					Vendor / Supplier
				</p>
				<p className="text-[12px] font-semibold text-gray-900">
					<DocValue value={draft.vendor} />
				</p>
			</div>

			{/* Description table */}
			<table className="mb-4 w-full border-collapse border border-gray-300 text-[11px]">
				<thead>
					<tr className="bg-gray-100">
						<th className="border border-gray-300 px-2 py-1.5 text-left font-semibold text-gray-700">
							Description of Goods / Services
						</th>
						<th className="w-28 border border-gray-300 px-2 py-1.5 text-right font-semibold text-gray-700">
							Amount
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
							Total Amount
						</td>
						<td className="border border-gray-300 px-2 py-1.5 text-right font-mono font-bold text-gray-900">
							<DocValue value={draft.amount} />
						</td>
					</tr>
				</tfoot>
			</table>

			{/* Status + Notes */}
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

// ─── Invoice Verification Slip Preview ───────────────────────────────────────

export function InvoicePreview({ draft, invoiceNo }: { draft: IMDraft; invoiceNo?: string }) {
	return (
		<div className="document-paper bg-white p-6 font-sans text-sm">
			<Letterhead />
			<DocDivider />

			<div className="mb-4 flex items-start justify-between">
				<h2 className="text-base font-bold tracking-wide text-gray-800 uppercase">
					Invoice Verification Slip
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
				<LabeledRow label="Vendor" value={draft.vendor} />
				<LabeledRow label="PO Reference" value={draft.poNumber} mono />
				<LabeledRow label="Invoice Date" value={draft.date} />
			</div>

			<table className="mb-4 w-full border-collapse border border-gray-300 text-[11px]">
				<thead>
					<tr className="bg-gray-100">
						<th className="border border-gray-300 px-2 py-1.5 text-left font-semibold text-gray-700">
							Item
						</th>
						<th className="border border-gray-300 px-2 py-1.5 text-right font-semibold text-gray-700">
							Invoice Amount
						</th>
						<th className="border border-gray-300 px-2 py-1.5 text-right font-semibold text-gray-700">
							Amount Received
						</th>
					</tr>
				</thead>
				<tbody>
					<tr>
						<td className="border border-gray-300 px-2 py-2 text-gray-800">
							Invoice from <DocValue value={draft.vendor} />
						</td>
						<td className="border border-gray-300 px-2 py-2 text-right font-mono font-semibold text-gray-900">
							<DocValue value={draft.invoiceAmount} />
						</td>
						<td className="border border-gray-300 px-2 py-2 text-right font-mono font-semibold text-gray-900">
							<DocValue value={draft.receivedAmount} />
						</td>
					</tr>
				</tbody>
			</table>

			<div className="mb-4 flex items-center gap-3 text-[11px]">
				<span className="font-semibold text-gray-600">Match Status:</span>
				<StatusBadge status={draft.matchStatus} />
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
				<SignatureLine label="Verified by" />
				<SignatureLine label="Checked by" />
			</div>
		</div>
	)
}

// ─── Disbursement Voucher Preview ─────────────────────────────────────────────

export function DVPreview({ draft, dvNumber }: { draft: DVDraft; dvNumber?: string }) {
	return (
		<div className="document-paper bg-white p-6 font-sans text-sm">
			<Letterhead />
			<DocDivider />

			<div className="mb-4 flex items-start justify-between">
				<h2 className="text-base font-bold tracking-wide text-gray-800 uppercase">
					Disbursement Voucher
				</h2>
				<div className="text-right">
					<p className="text-[9px] font-semibold tracking-widest text-gray-400 uppercase">
						DV Number
					</p>
					<p className="font-mono text-xs font-bold text-gray-800">
						{dvNumber ?? <span className="font-normal text-gray-400 italic">Auto-generated</span>}
					</p>
				</div>
			</div>

			<div className="mb-4 grid grid-cols-2 gap-x-6 gap-y-1.5">
				<LabeledRow label="DV Date" value={draft.date} />
				<LabeledRow label="DV Type" value={draft.type} />
				<LabeledRow label="Payment Mode" value={draft.paymentMode} />
				<LabeledRow label="Approved By" value={draft.approvedBy} />
			</div>

			<div className="mb-4 rounded border border-gray-200 bg-gray-50 px-3 py-2">
				<p className="mb-0.5 text-[9px] font-bold tracking-widest text-gray-400 uppercase">Payee</p>
				<p className="text-[12px] font-semibold text-gray-900">
					<DocValue value={draft.payee} />
				</p>
			</div>

			<table className="mb-4 w-full border-collapse border border-gray-300 text-[11px]">
				<thead>
					<tr className="bg-gray-100">
						<th className="border border-gray-300 px-2 py-1.5 text-left font-semibold text-gray-700">
							Purpose / Description
						</th>
						<th className="w-32 border border-gray-300 px-2 py-1.5 text-right font-semibold text-gray-700">
							Amount
						</th>
					</tr>
				</thead>
				<tbody>
					<tr>
						<td className="border border-gray-300 px-2 py-2 align-top text-gray-800">
							<DocValue value={draft.purpose} />
						</td>
						<td className="border border-gray-300 px-2 py-2 text-right font-mono font-semibold text-gray-900">
							<DocValue value={draft.amount} />
						</td>
					</tr>
				</tbody>
				<tfoot>
					<tr className="bg-gray-50">
						<td className="border border-gray-300 px-2 py-1.5 text-right text-xs font-semibold text-gray-600">
							Total Amount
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
						Notes
					</p>
					<p className="text-[11px] leading-relaxed text-gray-800">{draft.notes}</p>
				</div>
			)}

			<DocDivider />
			<div className="grid grid-cols-3 gap-4">
				<SignatureLine label="Prepared by" />
				<SignatureLine label="Approved by" />
				<SignatureLine label="Received by" />
			</div>
		</div>
	)
}

// ─── Discrepancy Report Preview ───────────────────────────────────────────────

export function DiscrepancyPreview({ draft, refNumber }: { draft: DiscDraft; refNumber?: string }) {
	return (
		<div className="document-paper bg-white p-6 font-sans text-sm">
			<Letterhead />
			<DocDivider />

			<div className="mb-4 flex items-start justify-between">
				<h2 className="text-base font-bold tracking-wide text-gray-800 uppercase">
					Discrepancy Report
				</h2>
				<div className="text-right">
					<p className="text-[9px] font-semibold tracking-widest text-gray-400 uppercase">
						Reference No.
					</p>
					<p className="font-mono text-xs font-bold text-gray-800">
						{refNumber ?? <span className="font-normal text-gray-400 italic">Auto-generated</span>}
					</p>
				</div>
			</div>

			<div className="mb-4 grid grid-cols-2 gap-x-6 gap-y-1.5">
				<LabeledRow label="PO Number" value={draft.poNumber} mono />
				<LabeledRow label="Invoice No." value={draft.invoiceNo} mono />
				<LabeledRow label="Type" value={draft.type} />
				<LabeledRow label="Amount" value={draft.amount} />
				<LabeledRow label="Date Reported" value={draft.reportedDate} />
				<LabeledRow label="Date Resolved" value={draft.resolvedDate} />
			</div>

			<table className="mb-4 w-full border-collapse border border-gray-300 text-[11px]">
				<thead>
					<tr className="bg-gray-100">
						<th className="border border-gray-300 px-2 py-1.5 text-left font-semibold text-gray-700">
							Description of Discrepancy
						</th>
					</tr>
				</thead>
				<tbody>
					<tr>
						<td className="border border-gray-300 px-2 py-3 leading-relaxed text-gray-800">
							<DocValue value={draft.description} />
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
						Notes / Follow-up Actions
					</p>
					<p className="text-[11px] leading-relaxed text-gray-800">{draft.notes}</p>
				</div>
			)}

			<DocDivider />
			<div className="grid grid-cols-2 gap-4">
				<SignatureLine label="Reported by" />
				<SignatureLine label="Reviewed by" />
			</div>
		</div>
	)
}
