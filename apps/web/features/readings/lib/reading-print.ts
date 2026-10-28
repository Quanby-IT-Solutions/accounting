import type { XReading } from "@/features/x-readings/api/use-x-readings"
import type { ZReading } from "@/features/z-readings/api/use-z-readings"

const escapeHtml = (value: unknown) =>
	String(value ?? "-")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/\"/g, "&quot;")
const currency = (value: string | number) =>
	`PHP ${Number(value ?? 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const dateTime = (value: string | null) =>
	value ? new Date(value).toLocaleString("en-PH", { timeZone: "Asia/Manila" }) : "-"
const date = (value: string) =>
	new Date(value).toLocaleDateString("en-PH", { timeZone: "Asia/Manila" })
const line = (label: string, value: unknown, strong = false) =>
	`<div class="line"><span>${escapeHtml(label)}</span><strong class="${strong ? "strong" : ""}">${escapeHtml(value)}</strong></div>`
const tenders = (items: Array<{ method: string; amount: string }>) =>
	items.length
		? items.map(item => line(`Tender — ${item.method}`, currency(item.amount))).join("")
		: line("Tender", "No tender recorded")

function baseDocument(title: string, reportNo: string, body: string) {
	return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(reportNo)}</title><style>@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#132238;font-size:11px;line-height:1.35}.sheet{max-width:190mm;margin:auto;border:1px solid #b9c6d7}.header{background:#123b70;color:white;padding:16px 18px;display:flex;justify-content:space-between}.eyebrow{font-size:10px;letter-spacing:.12em;text-transform:uppercase;opacity:.82}.header h1{font-size:21px;margin:3px 0}.report{font-size:15px;font-weight:700;text-align:right}.content{padding:18px}.notice{border-left:4px solid #d49a21;background:#fff7e1;padding:9px 11px;margin-bottom:14px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}.box{border:1px solid #c6d1de;border-radius:4px;padding:10px}.box h2{color:#2d527e;font-size:10px;letter-spacing:.1em;margin:0 0 7px;text-transform:uppercase}.line{border-bottom:1px dotted #c6d1de;display:flex;gap:14px;justify-content:space-between;padding:4px 0}.line span{color:#526880}.line strong{text-align:right;font-weight:600}.line .strong{font-size:12px;color:#102d58}.section{margin-top:14px}.signatures{display:grid;grid-template-columns:1fr 1fr;gap:45px;margin-top:38px;text-align:center}.signatures div{border-top:1px solid #526880;padding-top:5px}.footer{border-top:1px solid #c6d1de;color:#526880;font-size:9px;margin-top:20px;padding-top:10px}@media print{body{margin:0}.sheet{border:0}}</style></head><body><main class="sheet"><header class="header"><div><div class="eyebrow">Quanby Computerized Accounting System · BIR compliance evidence</div><h1>${escapeHtml(title)}</h1><div>Stored report snapshot</div></div><div class="report">${escapeHtml(reportNo)}<br><span class="eyebrow">Printable copy</span></div></header><div class="content">${body}<div class="footer">This report is a stored POS reading snapshot. Reprinting does not recalculate sales, VAT, tenders, or adjustments.</div></div></main></body></html>`
}

export function buildXReadingPrintHtml(reading: XReading) {
	return baseDocument(
		"X-READING · CASHIER ACCOUNTABILITY",
		reading.reportNo,
		`<div class="notice">Interim end-of-shift report. Generated automatically from eligible sales and posted adjustments.</div><div class="grid"><section class="box"><h2>Coverage</h2>${line("Business date", date(reading.businessDate))}${line("Terminal / MIN", `${reading.terminalCode} / ${reading.machineIdentificationNo}`)}${line("Shift", reading.shiftNo)}${line("Cashier", reading.cashierName ?? "-")}${line("Period covered", `${dateTime(reading.periodStart)} to ${dateTime(reading.periodEnd)}`)}${line("Receipt range", reading.fromReceiptNo ? `${reading.fromReceiptNo} to ${reading.toReceiptNo}` : "No receipts")}${line("Transaction count", reading.transactionCount)}</section><section class="box"><h2>Cash accountability</h2>${tenders(reading.tenderBreakdown)}${line("Opening cash", currency(reading.openingCash))}${line("Expected cash", currency(reading.expectedCash))}${line("Declared cash", currency(reading.declaredCash))}${line("Cash variance", currency(reading.cashVariance), true)}${line("Cashier accountability", currency(reading.cashierAccountability), true)}</section></div><div class="grid section"><section class="box"><h2>Sales and adjustments</h2>${line("Gross sales", currency(reading.grossSales))}${line("Discounts", currency(reading.discounts))}${line("Voids", currency(reading.voids))}${line("Refunds", currency(reading.refunds))}${line("Returns", currency(reading.returns))}${line("Net sales", currency(reading.netSales), true)}</section><section class="box"><h2>VAT summary and audit</h2>${line("VATable sales", currency(reading.vatableSales))}${line("VAT exempt sales", currency(reading.vatExemptSales))}${line("Zero-rated sales", currency(reading.zeroRatedSales))}${line("Output VAT", currency(reading.outputVat), true)}${line("Generated", dateTime(reading.generatedAt))}${line("Reviewed", dateTime(reading.reviewedAt))}${line("Status", reading.status.toUpperCase())}</section></div><div class="signatures"><div>Cashier signature</div><div>Supervisor review</div></div>`
	)
}

export function buildZReadingPrintHtml(reading: ZReading) {
	return baseDocument(
		"Z-READING · END-OF-DAY CLOSE",
		reading.reportNo,
		`<div class="notice">Final daily close. Included sales records are locked after the report is generated.</div><div class="grid"><section class="box"><h2>Close coverage</h2>${line("Business date", date(reading.businessDate))}${line("Terminal / MIN", `${reading.terminalCode} / ${reading.machineIdentificationNo}`)}${line("Period covered", `${dateTime(reading.periodStart)} to ${dateTime(reading.periodEnd)}`)}${line("Receipt range", reading.fromReceiptNo ? `${reading.fromReceiptNo} to ${reading.toReceiptNo}` : "No receipts")}${line("Reset counter", reading.resetCounter)}${line("Closed transaction count", reading.transactionCount)}${line("Locked record count", reading.lockedTransactionCount, true)}</section><section class="box"><h2>Cash close</h2>${tenders(reading.tenderBreakdown)}${line("Opening cash", currency(reading.openingCash))}${line("Expected cash", currency(reading.expectedCash))}${line("Declared cash", currency(reading.declaredCash))}${line("Closing cash", currency(reading.closingCash), true)}${line("Cash variance", currency(reading.cashVariance), true)}</section></div><div class="grid section"><section class="box"><h2>Sales and adjustments</h2>${line("Gross sales", currency(reading.grossSales))}${line("Discounts", currency(reading.discounts))}${line("Voids", currency(reading.voids))}${line("Refunds", currency(reading.refunds))}${line("Returns", currency(reading.returns))}${line("Net sales", currency(reading.netSales), true)}</section><section class="box"><h2>VAT summary and audit</h2>${line("VATable sales", currency(reading.vatableSales))}${line("VAT exempt sales", currency(reading.vatExemptSales))}${line("Zero-rated sales", currency(reading.zeroRatedSales))}${line("Output VAT", currency(reading.outputVat), true)}${line("Generated", dateTime(reading.generatedAt))}${line("Reviewed", dateTime(reading.reviewedAt))}${line("Filed", dateTime(reading.filedAt))}${line("Status", reading.status.toUpperCase())}</section></div><div class="signatures"><div>Prepared by</div><div>Reviewed / filed by</div></div>`
	)
}

export function openReadingPrint(html: string) {
	const popup = window.open("", "_blank", "width=900,height=1100")
	if (!popup) return null
	popup.document.open()
	popup.document.write(html)
	popup.document.close()
	return popup
}
