import { PRODUCT_IDENTITY } from "@repo/contracts/product-identity"

import {
	escapeReceiptHtml,
	sanitizeReceiptLogoUrl,
	SUPPLEMENTARY_DOCUMENT_INPUT_TAX_NOTICE,
} from "./receipt-template"

type PrintedParty = { tin?: string | null; address?: string | null }

export type CreditMemoDraft = {
	logoUrl?: string
	seller: PrintedParty & { tradeName?: string | null; registeredName?: string | null }
	customer?: (PrintedParty & { name?: string | null }) | null
	originalDocumentNo?: string
	originalDate?: string
	transactionNo?: string
	issueDate: string
	kind: "quantity_return" | "price_reduction"
	reason: string
	line?: {
		lineNo?: number | null
		description: string
		quantity: string
		unitPrice: number
		vat: number
		amount: number
		taxType?: string | null
	} | null
	resultingBalance?: number
}

const cents = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100

/** What stays due on the invoice once this credit is posted, as posting works it out. */
export function creditMemoBalance(
	invoice: { netAfterCredits: string; amountPaid: string },
	credit: number
) {
	const net = Math.max(0, cents(Number(invoice.netAfterCredits) - credit))
	return Math.max(0, cents(net - Number(invoice.amountPaid)))
}

const text = (value?: string | null) => escapeReceiptHtml(value?.trim() ?? "")
const peso = (value: number) =>
	`PHP ${value.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
function calendarDate(value?: string) {
	const parts = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? "")
	return parts ? `${parts[2]}/${parts[3]}/${parts[1]}` : ""
}
/** The line's tax class, as posting splits it (`taxSplitForReturnedLine`). */
function taxRows(line: CreditMemoDraft["line"]) {
	const amount = line?.amount ?? 0
	const vat = line?.vat ?? 0
	const taxType = line?.taxType ?? (vat > 0 || !line ? "vatable" : "vat_exempt")
	const vatable = taxType === "vatable"
	return [
		["VATable amount credited", vatable ? amount - vat : 0],
		["VAT credited", vatable ? vat : 0],
		["VAT-exempt amount credited", vatable || taxType === "zero_rated" ? 0 : amount],
		["Zero-rated amount credited", taxType === "zero_rated" ? amount : 0],
	] as const
}

/**
 * The live page beside the credit memo form. It draws the issued credit memo's
 * layout (`adjustment-document-pdf.ts`) with the invoice form's own styles. The
 * issued PDF always comes from the server, which sets the number, date and VAT.
 */
export function buildCreditMemoMarkup(memo: CreditMemoDraft) {
	const logoUrl = sanitizeReceiptLogoUrl(memo.logoUrl ?? "")
	const brand = memo.seller.tradeName?.trim() || memo.seller.registeredName
	const check = (label: string, checked: boolean) =>
		`<label><span class="qb-receipt-checkbox ${checked ? "is-checked" : ""}"></span> ${label}</label>`
	const fact = (label: string, value: string) =>
		`<div class="qb-receipt-buyer-row"><span>${label}</span><strong>:</strong><em style="white-space:normal;overflow-wrap:anywhere">${value}</em></div>`
	const row = (label: string, value: string) => `<tr><th>${label}</th><td>${value}</td></tr>`
	const { line } = memo
	return `
		<article class="qb-receipt-document">
			<section class="qb-receipt-form">
				<div class="qb-receipt-blue-rule"></div>
				<header class="qb-receipt-header">
					<div class="qb-receipt-seller">
						${logoUrl ? `<img class="qb-receipt-logo-image" src="${escapeReceiptHtml(logoUrl)}" alt="Company logo" />` : ""}
						<div>
							<div class="qb-receipt-brand">${text(brand)}</div>
							<div class="qb-receipt-strong">${text(memo.seller.registeredName)}</div>
							<div class="qb-receipt-muted">${memo.seller.tin?.trim() ? `TIN: ${text(memo.seller.tin)}` : ""}</div>
							<div class="qb-receipt-muted">${text(memo.seller.address)}</div>
						</div>
					</div>
					<div class="qb-receipt-title-block">
						<div class="qb-receipt-title">
							<span class="qb-receipt-title-kind">CREDIT</span>
							<span class="qb-receipt-title-main">MEMO</span>
						</div>
						<div class="qb-receipt-number"><span>Credit Memo No.</span><br /><small>Assigned when posted</small></div>
					</div>
				</header>
				<section class="qb-receipt-sale-row">
					<div class="qb-receipt-sale-checks">
						${check("Quantity return", memo.kind === "quantity_return")}
						${check("Amount reduction — no goods returned", memo.kind === "price_reduction")}
					</div>
					<div class="qb-receipt-date-box"><span>Date:</span><strong>${calendarDate(memo.issueDate)}</strong></div>
				</section>
				<section class="qb-receipt-sold-to">
					<div class="qb-receipt-section-label">SOLD TO:</div>
					${fact("Registered Name", text(memo.customer?.name))}
					${fact("TIN", text(memo.customer?.tin) || (memo.customer ? "-" : ""))}
					${fact("Business Address", text(memo.customer?.address) || (memo.customer ? "-" : ""))}
				</section>
				<section class="qb-receipt-sold-to" style="min-height:64px;padding-bottom:6px">
					<div class="qb-receipt-section-label">Reference Invoice No. ${text(memo.originalDocumentNo)}</div>
					${fact("Invoice Date", calendarDate(memo.originalDate))}
					${fact("Reason for Credit", text(memo.reason))}
				</section>
				${memo.transactionNo ? `<div style="font-size:8px;margin:0 20px 6px">Original transaction reference: ${text(memo.transactionNo)}</div>` : ""}
				<table class="qb-receipt-lines">
					<thead>
						<tr>
							<th style="width:auto">Description</th>
							<th style="width:66px">Qty. returned</th>
							<th style="width:76px">Unit Price</th>
							<th style="width:76px">VAT credited</th>
							<th style="width:84px">Amount credited</th>
						</tr>
					</thead>
					<tbody>
						<tr>
							<td>${line ? `${line.lineNo ? `${line.lineNo}. ` : ""}${text(line.description)}` : "&nbsp;"}</td>
							<td class="qb-receipt-center">${line ? text(line.quantity) : ""}</td>
							<td class="qb-receipt-right">${line ? peso(line.unitPrice) : ""}</td>
							<td class="qb-receipt-right">${line ? peso(line.vat) : ""}</td>
							<td class="qb-receipt-right">${line ? peso(line.amount) : ""}</td>
						</tr>
						${'<tr aria-hidden="true"><td>&nbsp;</td><td></td><td></td><td></td><td></td></tr>'.repeat(3)}
					</tbody>
				</table>
				<section class="qb-receipt-lower-grid">
					<table class="qb-receipt-small-table" style="align-self:start">
						<tbody>${taxRows(line)
							.map(([label, amount]) => row(label, peso(amount)))
							.join("")}</tbody>
					</table>
					<div>
						<table class="qb-receipt-small-table qb-receipt-totals">
							<tbody>
								<tr class="qb-receipt-grand"><th>TOTAL CREDIT</th><td>${peso(line?.amount ?? 0)}</td></tr>
								${row("Resulting invoice balance", memo.resultingBalance === undefined ? "" : peso(memo.resultingBalance))}
							</tbody>
						</table>
						<div class="qb-receipt-input-tax-notice" style="margin-top:12px"><strong>${SUPPLEMENTARY_DOCUMENT_INPUT_TAX_NOTICE}</strong></div>
					</div>
				</section>
			</section>
			<div class="qb-receipt-footer-note qb-receipt-software-identity">Generated by ${escapeReceiptHtml(PRODUCT_IDENTITY)}</div>
		</article>
	`
}
