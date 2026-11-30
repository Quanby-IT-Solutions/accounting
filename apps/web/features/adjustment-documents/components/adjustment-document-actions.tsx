"use client"

import {
	adjustmentSeriesFor,
	formatAdjustmentInvoiceDate,
	referenceInvoiceDateLine,
	referenceInvoiceNumberLine,
} from "@repo/contracts/src/adjustment-series"
import { SUPPLEMENTARY_DOCUMENT_INPUT_TAX_NOTICE } from "@repo/contracts/receipt-template"

import { Button } from "@/core/components/ui/button"
import {
	useAdjustmentDocumentQuery,
	useRecordAdjustmentDocumentOutputMutation,
} from "@/features/adjustment-documents/api/use-adjustment-documents"

function esc(value: unknown) {
	return String(value ?? "-")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/\"/g, "&quot;")
}

function money(value: unknown) {
	const amount = Number(value ?? 0)
	return `PHP ${Number.isFinite(amount) ? amount.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0.00"}`
}

function adjustmentTitle(type: string) {
	return (adjustmentSeriesFor(type)?.title ?? "Sales adjustment").toUpperCase()
}

function serialLabel(type: string) {
	return adjustmentSeriesFor(type)?.label ?? "Adjustment No."
}

type PrintableAdjustment = NonNullable<ReturnType<typeof useAdjustmentDocumentQuery>["data"]>

function printableDocument(value: unknown, fallback: PrintableAdjustment) {
	if (!value || typeof value !== "object") return fallback
	const record = value as Partial<PrintableAdjustment>
	if (!record.documentNo || !record.originalSnapshot) return fallback
	return record as PrintableAdjustment
}

function printableHtml(document: PrintableAdjustment) {
	const original = document.originalSnapshot as Record<string, any>
	const adjustment = document.adjustmentSnapshot as Record<string, any>
	const totals = (original.totals ?? {}) as Record<string, unknown>
	const creditedLines = Array.isArray(adjustment.creditedLines) ? adjustment.creditedLines : []
	const creditedOnly = creditedLines.length > 0
	const lines = creditedOnly
		? creditedLines
		: Array.isArray(original.itemLines)
			? original.itemLines
			: []
	const invoiceDate = formatAdjustmentInvoiceDate(
		typeof original.transactionDate === "string" ? original.transactionDate : null
	)
	const referenceNumber = referenceInvoiceNumberLine(document.originalDocumentNo)
	const referenceDate = referenceInvoiceDateLine(
		typeof original.transactionDate === "string" ? original.transactionDate : null
	)
	const customer = (original.customer ?? {}) as Record<string, unknown>
	const terminal = (original.terminal ?? {}) as Record<string, unknown>
	const branch = (original.branch ?? {}) as Record<string, unknown>
	return `<!doctype html><html><head><title>${esc(document.documentNo)}</title><style>
		@page { size: A4; margin: 16mm; } body{font-family:Arial,sans-serif;color:#10213a;font-size:12px;line-height:1.4}h1{font-size:21px;margin:0}h2{font-size:13px;letter-spacing:.08em;color:#49627e;margin:0 0 7px}.top{display:flex;justify-content:space-between;border-bottom:3px solid #173f78;padding-bottom:14px}.sn-label{font-size:11px;letter-spacing:.06em;text-transform:uppercase}.number{font-size:18px;font-weight:700}.input-tax-notice{margin:16px 0;border:2px solid #10213a;padding:12px;font-size:14px;font-weight:800;text-align:center;break-inside:avoid}.reference-invoice{margin:16px 0;border:3px solid #173f78;padding:14px 16px;font-size:18px;font-weight:700;break-inside:avoid}.reference-invoice div{margin-top:4px;font-size:15px}.adjusts{margin:18px 0;background:#173f78;color:#fff;padding:12px 15px;font-size:16px;font-weight:700}.grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}.box{border:1px solid #c8d4e3;padding:12px;border-radius:5px}.row{display:flex;justify-content:space-between;gap:18px;margin:4px 0}.label{color:#58708b}table{border-collapse:collapse;width:100%;margin-top:16px}th{background:#eaf0f8;text-align:left}th,td{padding:8px;border:1px solid #c8d4e3;overflow-wrap:anywhere;white-space:normal}.right{text-align:right}.footer{margin-top:26px;padding-top:12px;border-top:1px solid #c8d4e3;color:#58708b;font-size:10px}.signature{margin-top:45px;display:flex;gap:80px}.signature div{width:220px;border-top:1px solid #182a42;text-align:center;padding-top:5px}</style></head><body>
	<div class="top"><div><h1>${adjustmentTitle(document.documentType)}</h1><div>System-generated BIR adjustment evidence</div></div><div class="right"><div class="sn-label">${esc(serialLabel(document.documentType))}</div><div class="number">${esc(document.documentNo)}</div><div>Posted: ${esc(new Date(document.issuedAt).toLocaleString("en-PH"))}</div></div></div>
	<div class="input-tax-notice"><strong>${esc(SUPPLEMENTARY_DOCUMENT_INPUT_TAX_NOTICE)}</strong></div>
	<div class="reference-invoice"><strong>${esc(referenceNumber)}</strong><div>${esc(referenceDate)}</div></div>
	<div class="adjusts">ADJUSTS Invoice No. ${esc(document.originalDocumentNo)} · Invoice Date ${esc(invoiceDate)}</div>
	<div class="grid"><section class="box"><h2>ORIGINAL SALE</h2><div class="row"><span class="label">Receipt / Invoice</span><strong>${esc(document.originalDocumentNo)}</strong></div><div class="row"><span class="label">Transaction date</span><span>${esc(original.transactionDate ? new Date(original.transactionDate).toLocaleString("en-PH") : "-")}</span></div><div class="row"><span class="label">Customer</span><span>${esc(customer.name)}</span></div><div class="row"><span class="label">Branch</span><span>${esc(branch.name)}</span></div><div class="row"><span class="label">Terminal / MIN</span><span>${esc(terminal.code)} / ${esc(terminal.machineIdentificationNo)}</span></div></section><section class="box"><h2>POSTED ADJUSTMENT</h2><div class="row"><span class="label">Reason</span><span>${esc(adjustment.reason)}</span></div><div class="row"><span class="label">Journal reference</span><strong>${esc(adjustment.journalReference)}</strong></div><div class="row"><span class="label">VAT reversal</span><strong>${money(adjustment.vatReversal)}</strong></div><div class="row"><span class="label">Discount reversal</span><strong>${money(adjustment.discountReversal)}</strong></div><div class="row"><span class="label">Refund method</span><span>${esc(adjustment.refundMethod)}</span></div><div class="row"><span class="label">Resulting balance</span><strong>${money(adjustment.resultingBalance)}</strong></div></section></div>
	<table><thead><tr><th>#</th><th>Description</th><th>Unit</th><th class="right">${creditedOnly ? "Qty credited" : "Quantity"}</th><th class="right">Unit price</th><th class="right">Discount</th><th class="right">VAT</th><th class="right">${creditedOnly ? "Amount credited" : "Net amount"}</th></tr></thead><tbody>${lines.map((line: Record<string, unknown>) => `<tr><td>${esc(line.lineNo)}</td><td>${esc(line.description)}</td><td>${esc(line.unit)}</td><td class="right">${esc(line.quantity)}</td><td class="right">${money(line.unitPrice)}</td><td class="right">${money(line.discountAmount)}</td><td class="right">${money(line.outputVatAmount)}</td><td class="right">${money(line.netAmount)}</td></tr>`).join("")}</tbody><tfoot>${creditedOnly ? `<tr><th colspan="7" class="right">Amount credited</th><th class="right">${money(adjustment.adjustmentAmount)}</th></tr><tr><th colspan="7" class="right">Original invoice total</th><th class="right">${money(totals.netAmount)}</th></tr>` : `<tr><th colspan="7" class="right">Original net total</th><th class="right">${money(totals.netAmount)}</th></tr><tr><th colspan="7" class="right">Adjustment amount</th><th class="right">${money(adjustment.adjustmentAmount)}</th></tr>`}</tfoot></table>
	<div class="signature"><div>Prepared / posted by</div><div>Approved by</div></div><div class="footer">This document is immutable evidence of a posted adjustment. Corrections require a separately numbered corrective adjustment. Print count: ${document.printCount}.</div></body></html>`
}

export function AdjustmentDocumentActions({
	documentId,
}: {
	documentId: number | null | undefined
}) {
	const documentQuery = useAdjustmentDocumentQuery(documentId ?? null)
	const outputMutation = useRecordAdjustmentDocumentOutputMutation()
	const document = documentQuery.data
	if (!documentId)
		return (
			<p className="text-muted-foreground text-xs">
				A printable adjustment document is created only after posting.
			</p>
		)

	async function output(action: "print" | "export") {
		if (!document) return
		const popup = window.open("", "_blank", "width=900,height=1100")
		if (!popup) return
		try {
			const recorded = await outputMutation.mutateAsync({ id: document.id, action })
			popup.document.open()
			popup.document.write(printableHtml(printableDocument(recorded, document)))
			popup.document.close()
			popup.focus()
			popup.print()
		} catch {
			popup.close()
		}
	}

	return (
		<div className="flex flex-wrap gap-2">
			<Button
				type="button"
				variant="outline"
				size="sm"
				disabled={!document || outputMutation.isPending}
				onClick={() => output("print")}
			>
				Print
			</Button>
			<Button
				type="button"
				size="sm"
				disabled={!document || outputMutation.isPending}
				onClick={() => output("export")}
			>
				Export PDF
			</Button>
		</div>
	)
}
