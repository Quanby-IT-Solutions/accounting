export type ReceiptTemplateSettings = {
	brandName: string
	brandSubtitle: string
	documentTitle: string
	accentColor: string
	footerHtml: string
	showVatBreakdown: boolean
	showDraftBadge: boolean
}

export type ReceiptPreviewData = {
	documentNo: string
	documentLabel?: string
	companyId: string
	sellerRegisteredName?: string
	sellerTradeName?: string
	sellerTin?: string
	sellerAddress?: string
	sellerBranchCode?: string
	sellerSoftwareVersion?: string
	branchId: string
	branchName?: string
	branchAddress?: string
	terminalId: string
	terminalCode?: string
	min?: string
	serialNo?: string
	atpNo?: string
	ptuNo?: string
	dateIssued?: string
	approvedInclusiveSeries?: string
	customerName: string
	customerTin?: string
	customerAddress?: string
	transactionDate: string
	salesType: "cash" | "credit"
	description: string
	quantity: number
	unitPrice: number
	grossAmount: number
	discountAmount: number
	vatableSales: number
	outputVat: number
	netAmount: number
}

export const RECEIPT_TEMPLATE_STORAGE_KEY = "quanby:v1:receipt-template"

export const DEFAULT_RECEIPT_TEMPLATE: ReceiptTemplateSettings = {
	brandName: "Quanby",
	brandSubtitle: "POS + Accounting",
	documentTitle: "Sales Invoice",
	accentColor: "#1da1f2",
	footerHtml:
		"<p>This invoice is system-generated and recorded in the accounting ledger. Keep this copy for audit and BIR compliance.</p>",
	showVatBreakdown: true,
	showDraftBadge: true,
}

export function formatReceiptCurrency(value: string | number) {
	const amount = Number(value)
	return `PHP ${Number.isFinite(amount) ? amount.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0.00"}`
}

export function escapeReceiptHtml(value: string) {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#039;")
}

export function cleanReceiptHtml(value: string) {
	return value
		.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
		.replace(/\son\w+="[^"]*"/gi, "")
		.replace(/\son\w+='[^']*'/gi, "")
		.trim()
}

export function sanitizeReceiptTemplate(input: Partial<ReceiptTemplateSettings>) {
	return {
		...DEFAULT_RECEIPT_TEMPLATE,
		...input,
		brandName: String(input.brandName || DEFAULT_RECEIPT_TEMPLATE.brandName).slice(0, 80),
		brandSubtitle: String(input.brandSubtitle || DEFAULT_RECEIPT_TEMPLATE.brandSubtitle).slice(
			0,
			120
		),
		documentTitle: String(input.documentTitle || DEFAULT_RECEIPT_TEMPLATE.documentTitle).slice(
			0,
			60
		),
		accentColor: /^#[0-9a-f]{6}$/i.test(String(input.accentColor))
			? String(input.accentColor)
			: DEFAULT_RECEIPT_TEMPLATE.accentColor,
		footerHtml: cleanReceiptHtml(
			String(input.footerHtml || DEFAULT_RECEIPT_TEMPLATE.footerHtml)
		).slice(0, 4000),
		showVatBreakdown: input.showVatBreakdown ?? DEFAULT_RECEIPT_TEMPLATE.showVatBreakdown,
		showDraftBadge: input.showDraftBadge ?? DEFAULT_RECEIPT_TEMPLATE.showDraftBadge,
	}
}

export function readReceiptTemplateFromStorage() {
	if (typeof window === "undefined") return DEFAULT_RECEIPT_TEMPLATE
	try {
		const raw = window.localStorage.getItem(RECEIPT_TEMPLATE_STORAGE_KEY)
		if (!raw) return DEFAULT_RECEIPT_TEMPLATE
		return sanitizeReceiptTemplate(JSON.parse(raw) as Partial<ReceiptTemplateSettings>)
	} catch {
		return DEFAULT_RECEIPT_TEMPLATE
	}
}

export function writeReceiptTemplateToStorage(template: ReceiptTemplateSettings) {
	window.localStorage.setItem(
		RECEIPT_TEMPLATE_STORAGE_KEY,
		JSON.stringify(sanitizeReceiptTemplate(template))
	)
	window.dispatchEvent(new Event("quanby:receipt-template-updated"))
}

export function buildReceiptDocumentMarkup(
	receipt: ReceiptPreviewData,
	template: ReceiptTemplateSettings
) {
	const settings = sanitizeReceiptTemplate(template)
	const isDraft = /^draft/i.test(receipt.documentNo)
	const documentTitle = receipt.documentLabel || settings.documentTitle
	const lineNetAmount = Math.max(receipt.netAmount, 0)
	const vatRows = settings.showVatBreakdown
		? `
			<div class="qb-receipt-total-row"><span>VATable Sales</span><span>${formatReceiptCurrency(receipt.vatableSales)}</span></div>
			<div class="qb-receipt-total-row"><span>Output VAT</span><span>${formatReceiptCurrency(receipt.outputVat)}</span></div>
		`
		: ""

	return `
		<article class="qb-receipt-document" style="--qb-receipt-accent:${escapeReceiptHtml(settings.accentColor)}">
			<header class="qb-receipt-header">
				<div>
					<div class="qb-receipt-brand">${escapeReceiptHtml(settings.brandName)}</div>
					<div class="qb-receipt-muted">${escapeReceiptHtml(settings.brandSubtitle)}</div>
					<div class="qb-receipt-strong">${escapeReceiptHtml(receipt.sellerRegisteredName || settings.brandName)}</div>
					<div class="qb-receipt-muted">Trade Name: ${escapeReceiptHtml(receipt.sellerTradeName || "-")}</div>
					<div class="qb-receipt-muted">TIN: ${escapeReceiptHtml(receipt.sellerTin || "-")} · Branch Code: ${escapeReceiptHtml(receipt.sellerBranchCode || "-")}</div>
					<div class="qb-receipt-muted">${escapeReceiptHtml(receipt.sellerAddress || receipt.branchAddress || "-")}</div>
				</div>
				<div class="qb-receipt-title-block">
					<div class="qb-receipt-title">${escapeReceiptHtml(documentTitle)}</div>
					<div class="qb-receipt-muted">Invoice No.</div>
					<div class="qb-receipt-number">${escapeReceiptHtml(receipt.documentNo)}</div>
					${settings.showDraftBadge && isDraft ? '<div class="qb-receipt-badge">Draft</div>' : ""}
				</div>
			</header>

			<section class="qb-receipt-compliance">
				<div><span>ATP No.</span><strong>${escapeReceiptHtml(receipt.atpNo || "-")}</strong></div>
				<div><span>PTU No.</span><strong>${escapeReceiptHtml(receipt.ptuNo || "-")}</strong></div>
				<div><span>Date Issued</span><strong>${escapeReceiptHtml(receipt.dateIssued || "-")}</strong></div>
				<div><span>Approved Series</span><strong>${escapeReceiptHtml(receipt.approvedInclusiveSeries || "-")}</strong></div>
			</section>

			<section class="qb-receipt-meta">
				<div>
					<div class="qb-receipt-muted">Buyer</div>
					<div class="qb-receipt-strong">${escapeReceiptHtml(receipt.customerName || "Walk-in Customer")}</div>
					<div class="qb-receipt-muted">TIN: ${escapeReceiptHtml(receipt.customerTin || "-")}</div>
					<div class="qb-receipt-muted">${escapeReceiptHtml(receipt.customerAddress || "-")}</div>
				</div>
				<div>
					<div class="qb-receipt-muted">Transaction Date</div>
					<div class="qb-receipt-strong">${escapeReceiptHtml(receipt.transactionDate || "-")}</div>
					<div class="qb-receipt-muted">${receipt.salesType === "credit" ? "Credit Sale" : "Cash Sale"}</div>
					<div class="qb-receipt-muted">Branch ${escapeReceiptHtml(receipt.branchName || receipt.branchId || "-")} / Terminal ${escapeReceiptHtml(receipt.terminalCode || receipt.terminalId || "-")}</div>
					<div class="qb-receipt-muted">MIN: ${escapeReceiptHtml(receipt.min || "-")} · Serial No.: ${escapeReceiptHtml(receipt.serialNo || "-")}</div>
					<div class="qb-receipt-muted">Software Version: ${escapeReceiptHtml(receipt.sellerSoftwareVersion || "-")}</div>
				</div>
			</section>

			<table class="qb-receipt-lines">
				<thead>
					<tr>
						<th>Description / Nature of Service</th>
						<th class="qb-receipt-right">Qty</th>
						<th class="qb-receipt-right">Unit Price / Cost</th>
						<th class="qb-receipt-right">Gross</th>
						<th class="qb-receipt-right">Discount</th>
						<th class="qb-receipt-right">VAT</th>
						<th class="qb-receipt-right">Net</th>
					</tr>
				</thead>
				<tbody>
					<tr>
						<td>${escapeReceiptHtml(receipt.description || "Product / Service")}</td>
						<td class="qb-receipt-right">${receipt.quantity.toLocaleString("en-PH")}</td>
						<td class="qb-receipt-right">${formatReceiptCurrency(receipt.unitPrice)}</td>
						<td class="qb-receipt-right">${formatReceiptCurrency(receipt.grossAmount)}</td>
						<td class="qb-receipt-right">${formatReceiptCurrency(receipt.discountAmount)}</td>
						<td class="qb-receipt-right">${formatReceiptCurrency(receipt.outputVat)}</td>
						<td class="qb-receipt-right">${formatReceiptCurrency(lineNetAmount)}</td>
					</tr>
				</tbody>
			</table>

			<section class="qb-receipt-totals">
				<div class="qb-receipt-total-row"><span>Subtotal</span><span>${formatReceiptCurrency(receipt.grossAmount)}</span></div>
				<div class="qb-receipt-total-row"><span>Discount</span><span>${formatReceiptCurrency(receipt.discountAmount)}</span></div>
				${vatRows}
				<div class="qb-receipt-total-row qb-receipt-grand"><span>Total</span><span>${formatReceiptCurrency(receipt.netAmount)}</span></div>
			</section>

			<footer class="qb-receipt-footer">${settings.footerHtml}</footer>
		</article>
	`
}

export const RECEIPT_DOCUMENT_CSS = `
	.qb-receipt-document {
		background: var(--card, #ffffff);
		border: 1px solid var(--border, #d1d5db);
		color: var(--foreground, #111827);
		font-family: Arial, sans-serif;
		margin: 0 auto;
		max-width: 760px;
		min-height: 560px;
		padding: 32px;
		width: 100%;
	}
	.qb-receipt-header {
		display: flex;
		gap: 24px;
		justify-content: space-between;
	}
	.qb-receipt-brand {
		color: var(--qb-receipt-accent);
		font-size: 22px;
		font-weight: 700;
		letter-spacing: 0;
		line-height: 1.1;
	}
	.qb-receipt-title-block {
		text-align: right;
	}
	.qb-receipt-title {
		color: var(--qb-receipt-accent);
		font-size: 30px;
		font-weight: 700;
		letter-spacing: 0;
		line-height: 1.1;
	}
	.qb-receipt-number {
		font-size: 18px;
		font-weight: 700;
		line-height: 1.35;
	}
	.qb-receipt-muted {
		color: var(--muted-foreground, #6b7280);
		font-size: 12px;
		line-height: 1.35;
	}
	.qb-receipt-badge {
		border: 1px solid var(--border, #d1d5db);
		border-radius: 999px;
		color: var(--foreground, #374151);
		display: inline-block;
		font-size: 11px;
		margin-top: 8px;
		padding: 3px 9px;
	}
	.qb-receipt-compliance {
		border: 1px solid var(--border, #e5e7eb);
		display: grid;
		gap: 10px;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		margin-top: 24px;
		padding: 12px;
	}
	.qb-receipt-compliance span {
		color: var(--muted-foreground, #6b7280);
		display: block;
		font-size: 10px;
		font-weight: 700;
		text-transform: uppercase;
	}
	.qb-receipt-compliance strong {
		display: block;
		font-size: 12px;
		font-weight: 700;
		line-height: 1.35;
		margin-top: 3px;
	}
	.qb-receipt-meta {
		display: grid;
		gap: 16px;
		grid-template-columns: 1fr 1fr;
		margin-top: 28px;
	}
	.qb-receipt-strong {
		font-size: 16px;
		font-weight: 700;
		line-height: 1.35;
	}
	.qb-receipt-lines {
		border-collapse: collapse;
		margin-top: 34px;
		width: 100%;
	}
	.qb-receipt-lines th {
		border-bottom: 1px solid var(--border, #d1d5db);
		color: var(--muted-foreground, #6b7280);
		font-size: 11px;
		font-weight: 700;
		padding: 10px 0;
		text-align: left;
		text-transform: uppercase;
	}
	.qb-receipt-lines td {
		border-bottom: 1px solid var(--border, #e5e7eb);
		font-size: 16px;
		padding: 14px 0;
		vertical-align: top;
	}
	.qb-receipt-right {
		text-align: right !important;
	}
	.qb-receipt-totals {
		margin-left: auto;
		margin-top: 28px;
		width: min(320px, 100%);
	}
	.qb-receipt-total-row {
		display: flex;
		font-size: 16px;
		gap: 18px;
		justify-content: space-between;
		padding: 8px 0;
	}
	.qb-receipt-grand {
		border-top: 2px solid var(--qb-receipt-accent);
		color: var(--qb-receipt-accent);
		font-size: 18px;
		font-weight: 700;
		margin-top: 8px;
		padding-top: 12px;
	}
	.qb-receipt-footer {
		border-top: 1px solid var(--border, #e5e7eb);
		color: var(--muted-foreground, #6b7280);
		font-size: 12px;
		line-height: 1.4;
		margin-top: 42px;
		padding-top: 16px;
	}
	.qb-receipt-footer p {
		margin: 0 0 8px;
	}
	.qb-receipt-footer p:last-child {
		margin-bottom: 0;
	}
	.qb-receipt-footer ul,
	.qb-receipt-footer ol {
		margin: 8px 0 0 18px;
		padding: 0;
	}
	.qb-receipt-footer strong {
		color: var(--foreground, #111827);
	}
`

export function buildReceiptExportHtml(
	receipt: ReceiptPreviewData,
	template: ReceiptTemplateSettings
) {
	return `<!doctype html>
<html>
<head>
	<meta charset="utf-8" />
	<meta name="viewport" content="width=device-width, initial-scale=1" />
	<title>${escapeReceiptHtml(receipt.documentNo)}</title>
	<style>
		@page { size: A4; margin: 18mm; }
		* { box-sizing: border-box; }
		:root {
			--background: #ffffff;
			--foreground: #111827;
			--card: #ffffff;
			--border: #d1d5db;
			--muted-foreground: #6b7280;
		}
		body { background: var(--background); margin: 0; padding: 32px; }
		${RECEIPT_DOCUMENT_CSS}
		@media print {
			body { background: var(--background); padding: 0; }
			.qb-receipt-document { border: 0; min-height: auto; padding: 0; }
		}
	</style>
</head>
<body>
${buildReceiptDocumentMarkup(receipt, template)}
</body>
</html>`
}
