export type ReceiptTemplateSettings = {
	templateType:
		| "vat_invoice"
		| "non_vat_invoice"
		| "vat_exempt_invoice"
		| "vat_zero_rated_invoice"
		| "non_vat_mixed_invoice"
		| "payment_receipt"
	brandName: string
	brandSubtitle: string
	logoUrl: string
	logoAlt: string
	sellerRegisteredName: string
	sellerTin: string
	sellerAddress: string
	documentTitle: string
	accentColor: string
	footerHtml: string
	showVatBreakdown: boolean
	showDraftBadge: boolean
}

export type ReceiptPreviewData = {
	documentNo: string
	documentLabel?: string
	isDraft?: boolean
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
	businessStyle?: string
	terms?: string
	oscaPwdIdNo?: string
	cardholderSignature?: string
	transactionDate: string
	dueDate?: string
	salesType: "cash" | "credit"
	lineItems?: Array<{
		unit?: string
		description: string
		quantity: number
		unitPrice: number
		amount: number
	}>
	description: string
	quantity: number
	unitPrice: number
	grossAmount: number
	discountAmount: number
	vatableSales: number
	vatExemptSales?: number
	vatZeroRatedSales?: number
	outputVat: number
	netAmount: number
	scPwdDiscount?: number
	withholdingTax?: number
	additionalVat?: number
	totalAmountDue?: number
}

export const RECEIPT_TEMPLATE_STORAGE_KEY = "quanby:v1:receipt-template"

export const DEFAULT_RECEIPT_TEMPLATE: ReceiptTemplateSettings = {
	templateType: "vat_invoice",
	brandName: "Quanby",
	brandSubtitle: "Quanby Solutions Inc.",
	logoUrl: "/quanby.png",
	logoAlt: "Quanby logo",
	sellerRegisteredName: "Quanby Solutions Inc.",
	sellerTin: "000-000-000-000",
	sellerAddress: "Unit 1201 Ortigas Center, Pasig City, Metro Manila",
	documentTitle: "Invoice",
	accentColor: "#ff4040",
	footerHtml: "",
	showVatBreakdown: true,
	showDraftBadge: true,
}

export function formatReceiptCurrency(value: string | number) {
	const amount = Number(value)
	return Number.isFinite(amount)
		? amount.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
		: "0.00"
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
	const templateType =
		input.templateType === "non_vat_invoice" ||
		input.templateType === "vat_exempt_invoice" ||
		input.templateType === "vat_zero_rated_invoice" ||
		input.templateType === "non_vat_mixed_invoice" ||
		input.templateType === "payment_receipt"
			? input.templateType
			: "vat_invoice"
	return {
		...DEFAULT_RECEIPT_TEMPLATE,
		...input,
		templateType,
		brandName: String(input.brandName || DEFAULT_RECEIPT_TEMPLATE.brandName).slice(0, 80),
		brandSubtitle: String(input.brandSubtitle || DEFAULT_RECEIPT_TEMPLATE.brandSubtitle).slice(
			0,
			120
		),
		logoUrl: String(input.logoUrl || DEFAULT_RECEIPT_TEMPLATE.logoUrl).slice(0, 1000),
		logoAlt: String(input.logoAlt || DEFAULT_RECEIPT_TEMPLATE.logoAlt).slice(0, 120),
		sellerRegisteredName: String(
			input.sellerRegisteredName || DEFAULT_RECEIPT_TEMPLATE.sellerRegisteredName
		).slice(0, 120),
		sellerTin: String(input.sellerTin || DEFAULT_RECEIPT_TEMPLATE.sellerTin).slice(0, 60),
		sellerAddress: String(input.sellerAddress || DEFAULT_RECEIPT_TEMPLATE.sellerAddress).slice(
			0,
			300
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
		showVatBreakdown:
			templateType !== "vat_invoice"
				? false
				: (input.showVatBreakdown ?? DEFAULT_RECEIPT_TEMPLATE.showVatBreakdown),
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
	const isNonVat = settings.templateType === "non_vat_invoice"
	const isVatExempt = settings.templateType === "vat_exempt_invoice"
	const isZeroRated = settings.templateType === "vat_zero_rated_invoice"
	const isMixedNonVat = settings.templateType === "non_vat_mixed_invoice"
	const isPaymentReceipt = settings.templateType === "payment_receipt"
	const usesSimplifiedVatTotals = isNonVat || isVatExempt || isZeroRated || isMixedNonVat
	const isDraft = receipt.isDraft ?? /^draft/i.test(receipt.documentNo)
	const documentTitle = receipt.documentLabel || settings.documentTitle
	const safeDocumentTitle = escapeReceiptHtml(documentTitle)
	const previewLines = receipt.lineItems?.length
		? receipt.lineItems
		: [
				{
					description: receipt.description,
					quantity: receipt.quantity,
					unitPrice: receipt.unitPrice,
					amount: receipt.netAmount,
				},
			]
	const lineNetAmount = Math.max(receipt.netAmount, 0)
	const amountNetOfVat = Math.max(receipt.netAmount - receipt.outputVat, 0)
	const scPwdDiscount = Math.max(receipt.scPwdDiscount ?? receipt.discountAmount, 0)
	const withholdingTax = Math.max(receipt.withholdingTax ?? 0, 0)
	const additionalVat = Math.max(receipt.additionalVat ?? receipt.outputVat, 0)
	const totalAmountDue =
		receipt.totalAmountDue ??
		Math.max(amountNetOfVat - scPwdDiscount - withholdingTax + additionalVat, 0)
	const pageCode = isPaymentReceipt
		? "B6"
		: isMixedNonVat
			? "B5"
			: isZeroRated
				? "B4"
				: isVatExempt
					? "B3"
					: isNonVat
						? "B2"
						: "B1"
	const formTitle = isPaymentReceipt
		? "PAYMENT RECEIPT"
		: isZeroRated
			? "VAT INVOICE - ZERO-RATED SALE"
			: isVatExempt
				? "VAT INVOICE - VAT EXEMPT SALE"
				: isMixedNonVat
					? "NON-VAT INVOICE<br />MIXED SALES TRANSACTION"
					: isNonVat
						? "NON-VAT INVOICE"
						: "VAT INVOICE"
	const titleSubtitle = isZeroRated ? "ZERO-RATED SALE" : isVatExempt ? "VAT-EXEMPT SALE" : ""
	const sampleFormat = isZeroRated
		? "INVOICE-VAT-ZERO-RATED SALE"
		: isVatExempt
			? "INVOICE-VAT-EXEMPT SALE"
			: safeDocumentTitle
	const sampleWhoWillUse = isNonVat
		? "Either or both seller of goods, properties or services rendered, leasing of properties whose gross annual sales do not exceed the amount of Three million pesos (P3,000,000.00) or VAT threshold."
		: "Either or both seller of goods, properties or services rendered, leasing of properties"
	const showSampleBox = !isMixedNonVat && !isPaymentReceipt
	const transactionDate = escapeReceiptHtml(formatReceiptDate(receipt.transactionDate))
	const dueDate = escapeReceiptHtml(formatReceiptDate(receipt.dueDate || ""))
	const dateIssued = escapeReceiptHtml(formatReceiptDate(receipt.dateIssued || ""))
	const lineRows = previewLines
		.map(
			line => `
						<tr>
							<td class="qb-receipt-center">${line.quantity.toLocaleString("en-PH")}</td>
							<td class="qb-receipt-center">${escapeReceiptHtml(line.unit || "unit")}</td>
							<td>${escapeReceiptHtml(line.description || "Product / Service")}</td>
							<td class="qb-receipt-right">${formatReceiptCurrency(line.unitPrice)}</td>
							<td class="qb-receipt-right">${formatReceiptCurrency(line.amount)}</td>
						</tr>
			`
		)
		.join("")
	const blankRows = Array.from(
		{ length: Math.max(4 - previewLines.length, 0) },
		() => `
			<tr aria-hidden="true">
				<td>&nbsp;</td>
				<td>&nbsp;</td>
				<td>&nbsp;</td>
				<td>&nbsp;</td>
				<td>&nbsp;</td>
			</tr>
		`
	).join("")
	const footerHtml = settings.footerHtml
		? `<div class="qb-receipt-footer-note">${settings.footerHtml}</div>`
		: ""
	const logoMarkup = settings.logoUrl
		? `<img class="qb-receipt-logo-image" src="${escapeReceiptHtml(settings.logoUrl)}" alt="${escapeReceiptHtml(settings.logoAlt || "Receipt logo")}" />`
		: `<div class="qb-receipt-logo" aria-hidden="true">
							<span></span><span></span><span></span>
						</div>`
	const sellerRegisteredName =
		settings.sellerRegisteredName ||
		receipt.sellerRegisteredName ||
		settings.brandSubtitle ||
		settings.brandName
	const sellerTin = settings.sellerTin || receipt.sellerTin || "-"
	const sellerAddress =
		settings.sellerAddress || receipt.sellerAddress || receipt.branchAddress || "-"

	if (isPaymentReceipt) {
		return `
		<article class="qb-receipt-document" style="--qb-receipt-accent:${escapeReceiptHtml(settings.accentColor)}">
			<div class="qb-receipt-page-code">${pageCode}</div>
			<div class="qb-receipt-vat-title">${formTitle}</div>

			<section class="qb-receipt-form qb-payment-receipt-form">
				<div class="qb-receipt-blue-rule"></div>
				<header class="qb-receipt-header qb-payment-receipt-header">
					<div class="qb-receipt-seller">
						${logoMarkup}
						<div>
							<div class="qb-receipt-brand">${escapeReceiptHtml(settings.brandName)}</div>
							<div class="qb-receipt-brand-subtitle">${escapeReceiptHtml(settings.brandSubtitle)}</div>
							<div class="qb-receipt-strong">${escapeReceiptHtml(sellerRegisteredName)}</div>
							<div class="qb-receipt-muted">REG TIN ${escapeReceiptHtml(sellerTin)}</div>
							<div class="qb-receipt-muted">${escapeReceiptHtml(sellerAddress)}</div>
						</div>
					</div>
				</header>

				<section class="qb-payment-heading-row">
					<div class="qb-payment-heading-title">${safeDocumentTitle}</div>
					<div>
						<div class="qb-payment-number"><span>No.</span> ${escapeReceiptHtml(receipt.documentNo)}</div>
						${settings.showDraftBadge && isDraft ? '<div class="qb-receipt-badge">Draft</div>' : ""}
					</div>
				</section>

				<section class="qb-payment-meta-row">
					<div class="qb-payment-checks">
						<label><span class="qb-receipt-checkbox ${receipt.salesType === "cash" ? "is-checked" : ""}"></span> CASH</label>
						<label><span class="qb-receipt-checkbox ${receipt.salesType === "credit" ? "is-checked" : ""}"></span> CREDIT CARD</label>
					</div>
					<div class="qb-payment-meta-box">
						<span>Payment Date:</span><strong>${transactionDate}</strong>
						<span>Account No.:</span><strong>${escapeReceiptHtml(receipt.terminalCode || receipt.min || "-")}</strong>
					</div>
				</section>

				<section class="qb-receipt-sold-to qb-payment-received-from">
					<div class="qb-receipt-section-label">RECEIVED FROM:</div>
					<div class="qb-receipt-buyer-row"><span>Registered Name</span><strong>:</strong><em>${escapeReceiptHtml(receipt.customerName || "Walk-in Customer")}</em></div>
					<div class="qb-receipt-buyer-row"><span>TIN</span><strong>:</strong><em>${escapeReceiptHtml(receipt.customerTin || "-")}</em></div>
					<div class="qb-receipt-buyer-row"><span>Business Address</span><strong>:</strong><em>${escapeReceiptHtml(receipt.customerAddress || "-")}</em></div>
				</section>

				<table class="qb-payment-lines">
					<thead>
						<tr>
							<th>Description of Transaction/Nature of Service</th>
							<th>Amount</th>
						</tr>
					</thead>
					<tbody>
						<tr>
							<td><span>Payment for</span><i></i></td>
							<td class="qb-receipt-right">${formatReceiptCurrency(lineNetAmount)}</td>
						</tr>
						<tr aria-hidden="true">
							<td>&nbsp;</td>
							<td>&nbsp;</td>
						</tr>
					</tbody>
				</table>

				<section class="qb-payment-total-row">
					<table class="qb-receipt-small-table qb-payment-total-table">
						<tbody>
							<tr><th>TOTAL PAID AMOUNT</th><td>${formatReceiptCurrency(totalAmountDue)}</td></tr>
							<tr><th>Invoice Reference No.:</th><td>${escapeReceiptHtml(receipt.description.replace(/^Payment for\s*/i, "") || "-")}</td></tr>
						</tbody>
					</table>
				</section>

				<section class="qb-receipt-compliance">
					<div>PERMIT TO USE LOOSE LEAF NO.: ${escapeReceiptHtml(receipt.ptuNo || "-")}<br />DATE ISSUED: ${dateIssued}</div>
					<div>BIR AUTHORITY TO PRINT NO.: ${escapeReceiptHtml(receipt.atpNo || "-")}<br />DATE ISSUED: ${dateIssued}<br />APPROVED SERIES: ${escapeReceiptHtml(receipt.approvedInclusiveSeries || "-")}</div>
					<div>MIN: ${escapeReceiptHtml(receipt.min || "-")}<br />Serial No.: ${escapeReceiptHtml(receipt.serialNo || "-")}</div>
				</section>
			</section>

			<section class="qb-receipt-reminder">
				Reminder: Pursuant to Revenue Regulations No. 12-2013, Accredited Printers are prohibited to require minimum number of booklets for printing of principal and supplementary documents. Violation of this provision may result in the revocation of their accreditation. Should you experience or encounter any instances of non-compliance, you may report to the Revenue District Office for investigation or send an email to contact_us@bir.gov.ph, including the details and proof of claim.
			</section>

			${footerHtml}
		</article>
	`
	}

	const vatSummaryMarkup = isMixedNonVat
		? `
						<table class="qb-receipt-small-table qb-receipt-mixed-sales-table">
							<tbody>
								<tr><th>Exempt Sales</th><td>${formatReceiptCurrency(receipt.vatableSales)}</td></tr>
								<tr><th>Sales Subject to<br />Percentage Tax</th><td>${formatReceiptCurrency(0)}</td></tr>
							</tbody>
						</table>
					`
		: isNonVat
			? `
						<div class="qb-receipt-received qb-receipt-non-vat-received">
							<label><span class="qb-receipt-checkbox"></span> Received the amount of</label>
							<div class="qb-receipt-sign-line"></div>
						</div>
						
					`
			: isVatExempt || isZeroRated
				? `
					
					`
				: `
						<table class="qb-receipt-small-table">
							<tbody>
								<tr><th>VATable Sales</th><td>${settings.showVatBreakdown ? formatReceiptCurrency(receipt.vatableSales) : ""}</td></tr>
								<tr><th>VAT</th><td>${settings.showVatBreakdown ? formatReceiptCurrency(receipt.outputVat) : ""}</td></tr>
								<tr><th>Zero-Rated Sales</th><td>${formatReceiptCurrency(receipt.vatZeroRatedSales ?? 0)}</td></tr>
								<tr><th>VAT-Exempt Sales</th><td>${formatReceiptCurrency(receipt.vatExemptSales ?? 0)}</td></tr>
							</tbody>
						</table>
						<div class="qb-receipt-received">
							<label><span class="qb-receipt-checkbox"></span> Received the amount of</label>
							<div class="qb-receipt-sign-line"></div>
						</div>
					`
	const totalsMarkup = usesSimplifiedVatTotals
		? `
								<tr><th>${isZeroRated ? "Total Zero-rated Sales" : isVatExempt ? "Total VAT-Exempt Sales" : "Total Sales"}</th><td>${formatReceiptCurrency(receipt.grossAmount)}</td></tr>
								<tr><th>Less: Discount<br /><small>[SC/PWD/NAAC/MOV/SP]</small></th><td>${formatReceiptCurrency(scPwdDiscount)}</td></tr>
								<tr><th>Add: VAT</th><td>${formatReceiptCurrency(additionalVat)}</td></tr>
								<tr><th>Less: Withholding Tax</th><td>${formatReceiptCurrency(withholdingTax)}</td></tr>
								<tr class="qb-receipt-grand"><th>TOTAL AMOUNT DUE</th><td>${formatReceiptCurrency(totalAmountDue)}</td></tr>
					`
		: `
								<tr><th>Total Sales<br /><small>(VAT Inclusive)</small></th><td>${formatReceiptCurrency(receipt.grossAmount)}</td></tr>
								<tr><th>Less: VAT</th><td>${formatReceiptCurrency(receipt.outputVat)}</td></tr>
								<tr><th>Amount : Net of VAT</th><td>${formatReceiptCurrency(amountNetOfVat)}</td></tr>
								<tr><th>Less: Discount<br /><small>[SC/PWD/NAAC/MOV/SP]</small></th><td>${formatReceiptCurrency(scPwdDiscount)}</td></tr>
								<tr><th>Add: VAT</th><td>${formatReceiptCurrency(additionalVat)}</td></tr>
								<tr><th>Less: Withholding Tax</th><td>${formatReceiptCurrency(withholdingTax)}</td></tr>
								<tr class="qb-receipt-grand"><th>TOTAL AMOUNT DUE</th><td>${formatReceiptCurrency(totalAmountDue)}</td></tr>
					`

	return `
		<article class="qb-receipt-document" style="--qb-receipt-accent:${escapeReceiptHtml(settings.accentColor)}">
			<div class="qb-receipt-page-code">${pageCode}</div>
			<div class="qb-receipt-vat-title">${formTitle}</div>

			<section class="qb-receipt-form">
				<div class="qb-receipt-blue-rule"></div>
				<header class="qb-receipt-header">
					<div class="qb-receipt-seller">
						${logoMarkup}
						<div>
							<div class="qb-receipt-brand">${escapeReceiptHtml(settings.brandName)}</div>
							<div class="qb-receipt-brand-subtitle">${escapeReceiptHtml(settings.brandSubtitle)}</div>
							${isNonVat || isMixedNonVat ? '<div class="qb-receipt-operated-by">Operated by</div>' : ""}
							<div class="qb-receipt-strong">${escapeReceiptHtml(sellerRegisteredName)}</div>
							<div class="qb-receipt-muted">${isNonVat || isMixedNonVat ? "NON-VAT REG TIN" : "VAT REG TIN"} ${escapeReceiptHtml(sellerTin)}</div>
							<div class="qb-receipt-muted">${escapeReceiptHtml(sellerAddress)}</div>
						</div>
					</div>
					<div class="qb-receipt-title-block">
						<div class="qb-receipt-title">${safeDocumentTitle}</div>
						${titleSubtitle ? `<div class="qb-receipt-title-subtitle">${titleSubtitle}</div>` : ""}
						<div class="qb-receipt-number"><span>Invoice No.</span> ${escapeReceiptHtml(receipt.documentNo)}</div>
						${settings.showDraftBadge && isDraft ? '<div class="qb-receipt-badge">Draft</div>' : ""}
					</div>
				</header>

				<section class="qb-receipt-sale-row">
					<div class="qb-receipt-sale-checks">
						<label><span class="qb-receipt-checkbox ${receipt.salesType === "cash" ? "is-checked" : ""}"></span> CASH SALES</label>
						<label><span class="qb-receipt-checkbox ${receipt.salesType === "credit" ? "is-checked" : ""}"></span> CHARGE SALES</label>
					</div>
					<div class="qb-receipt-date-box">
						<span>Date:</span>
						<strong>${transactionDate}</strong>
					</div>
				</section>

				<section class="qb-receipt-sold-to">
					<div class="qb-receipt-section-label">SOLD TO:</div>
					<div class="qb-receipt-buyer-row"><span>Registered Name</span><strong>:</strong><em>${escapeReceiptHtml(receipt.customerName || "Walk-in Customer")}</em></div>
					<div class="qb-receipt-buyer-row"><span>TIN</span><strong>:</strong><em>${escapeReceiptHtml(receipt.customerTin || "-")}</em></div>
					<div class="qb-receipt-buyer-row"><span>Business Address</span><strong>:</strong><em>${escapeReceiptHtml(receipt.customerAddress || "-")}</em></div>
					<div class="qb-receipt-buyer-row"><span>Business Style</span><strong>:</strong><em>${escapeReceiptHtml(receipt.businessStyle || "-")}</em></div>
					<div class="qb-receipt-buyer-row"><span>Terms</span><strong>:</strong><em>${escapeReceiptHtml(receipt.terms || "-")}</em></div>
					${receipt.dueDate ? `<div class="qb-receipt-buyer-row"><span>Due Date</span><strong>:</strong><em>${dueDate}</em></div>` : ""}
				</section>

				<table class="qb-receipt-lines">
					<thead>
						<tr>
							<th>Qty</th>
							<th>Unit</th>
							<th>Articles</th>
							<th>Unit Cost/<br />Price</th>
							<th>Amount</th>
						</tr>
					</thead>
					<tbody>
						${lineRows}
						${blankRows}
					</tbody>
				</table>

				<section class="qb-receipt-lower-grid">
					<div class="qb-receipt-left-summary">
						${vatSummaryMarkup}
					</div>

					<div class="qb-receipt-right-summary">
						<table class="qb-receipt-small-table qb-receipt-totals">
							<tbody>
								${totalsMarkup}
							</tbody>
						</table>
						<div class="qb-receipt-signature-grid">
							<div>OSCA/PWD ID No.:<br />Cardholder&apos;s Signature:</div>
							<div class="qb-receipt-signature-boxes"><span>${escapeReceiptHtml(receipt.oscaPwdIdNo || "")}</span><span>${escapeReceiptHtml(receipt.cardholderSignature || "")}</span></div>
						</div>
					</div>
				</section>

				<section class="qb-receipt-compliance">
					<div>PERMIT TO USE LOOSE LEAF NO.: ${escapeReceiptHtml(receipt.ptuNo || "-")}<br />DATE ISSUED: ${dateIssued}</div>
					<div>BIR AUTHORITY TO PRINT NO.: ${escapeReceiptHtml(receipt.atpNo || "-")}<br />DATE ISSUED: ${dateIssued}<br />APPROVED SERIES: ${escapeReceiptHtml(receipt.approvedInclusiveSeries || "-")}</div>
					<div>MIN: ${escapeReceiptHtml(receipt.min || "-")}<br />Serial No.: ${escapeReceiptHtml(receipt.serialNo || "-")}</div>
				</section>
			</section>

			${
				showSampleBox
					? `<section class="qb-receipt-sample-box">
							<div>Sample Format:</div>
							<div>${sampleFormat}</div>
							<div>Who will use:</div>
							<div>${escapeReceiptHtml(sampleWhoWillUse)}</div>
						</section>`
					: ""
			}

			<section class="qb-receipt-reminder">
				Reminder: Pursuant to Revenue Regulations No. 12-2013, Accredited Printers are prohibited to require minimum number of booklets for printing of principal and supplementary documents. Violation of this provision may result in the revocation of their accreditation. Should you experience or encounter any instances of non-compliance, you may report to the Revenue District Office for investigation or send an email to contact_us@bir.gov.ph, including the details and proof of claim.
			</section>

			${footerHtml}
		</article>
	`
}

function formatReceiptDate(value: string) {
	if (!value) return ""
	const date = new Date(value)
	if (Number.isNaN(date.getTime())) return value
	return date.toLocaleDateString("en-PH", {
		month: "2-digit",
		day: "2-digit",
		year: "numeric",
	})
}

export const RECEIPT_DOCUMENT_CSS = `
	.qb-receipt-document {
		background: #ffffff;
		color: #000000;
		font-family: Arial, sans-serif;
		font-size: 10px;
		line-height: 1.1;
		margin: 0 auto;
		max-width: 620px;
		min-height: 880px;
		padding: 24px 42px;
		width: 100%;
	}
	.qb-receipt-page-code {
		font-size: 14px;
		font-weight: 700;
		margin-bottom: 42px;
		text-align: right;
	}
	.qb-receipt-vat-title {
		font-size: 14px;
		margin-bottom: 12px;
		text-align: center;
	}
	.qb-receipt-form {
		border: 1px solid #000000;
		margin: 0 auto;
		width: 460px;
	}
	.qb-receipt-blue-rule {
		background: var(--qb-receipt-accent, #05215a);
		height: 12px;
		width: 100%;
	}
	.qb-receipt-header {
		display: grid;
		gap: 14px;
		grid-template-columns: minmax(0, 1fr) 155px;
		padding: 20px 20px 8px;
	}
	.qb-receipt-seller {
		display: flex;
		gap: 10px;
		min-width: 0;
	}
	.qb-receipt-logo {
		height: 42px;
		flex: 0 0 auto;
		position: relative;
		width: 42px;
	}
	.qb-receipt-logo-image {
		display: block;
		flex: 0 0 auto;
		height: 42px;
		object-fit: contain;
		width: 42px;
	}
	.qb-receipt-logo::before {
		border: 4px solid var(--qb-receipt-accent, #d90000);
		border-radius: 999px;
		content: "";
		height: 24px;
		left: 7px;
		position: absolute;
		top: 8px;
		width: 24px;
	}
	.qb-receipt-logo span {
		background: var(--qb-receipt-accent, #d90000);
		border: 2px solid #ffffff;
		border-radius: 999px;
		height: 14px;
		position: absolute;
		width: 14px;
	}
	.qb-receipt-logo span:nth-child(1) {
		left: 14px;
		top: 0;
	}
	.qb-receipt-logo span:nth-child(2) {
		left: 0;
		top: 25px;
	}
	.qb-receipt-logo span:nth-child(3) {
		right: 0;
		top: 25px;
	}
	.qb-receipt-brand {
		font-size: 16px;
		line-height: 1;
	}
	.qb-receipt-brand-subtitle {
		color: var(--qb-receipt-accent, #05215a);
		font-size: 8px;
		font-weight: 700;
		line-height: 1.1;
		margin-top: 3px;
	}
	.qb-receipt-operated-by {
		font-size: 7px;
		line-height: 1;
		margin-top: 2px;
	}
	.qb-receipt-title-block {
		padding-top: 18px;
		text-align: right;
	}
	.qb-receipt-title {
		color: var(--qb-receipt-accent, #05215a);
		font-size: 22px;
		font-weight: 700;
		line-height: 1;
	}
	.qb-receipt-title-subtitle {
		color: #b91c1c;
		font-size: 15px;
		font-weight: 700;
		line-height: 1.05;
		margin-top: 4px;
	}
	.qb-receipt-number {
		color: var(--qb-receipt-accent, #ff0000);
		font-family: "Times New Roman", serif;
		font-size: 15px;
		line-height: 1.1;
		margin-top: 48px;
	}
	.qb-receipt-muted {
		font-size: 7px;
		line-height: 1.1;
		text-transform: uppercase;
	}
	.qb-receipt-strong {
		font-size: 9px;
		font-weight: 700;
		line-height: 1.1;
		text-transform: uppercase;
	}
	.qb-receipt-badge {
		border: 1px solid var(--qb-receipt-accent, #000000);
		color: var(--qb-receipt-accent, #000000);
		display: inline-block;
		font-size: 9px;
		margin-top: 5px;
		padding: 2px 6px;
	}
	.qb-receipt-sale-row {
		align-items: end;
		display: grid;
		grid-template-columns: 1fr 190px;
		margin: 0 20px;
	}
	.qb-receipt-sale-checks {
		padding-left: 20px;
	}
	.qb-receipt-sale-checks label,
	.qb-receipt-received label {
		align-items: center;
		display: flex;
		font-size: 9px;
		gap: 4px;
		line-height: 1.05;
	}
	.qb-receipt-checkbox {
		border: 1px solid #6b7280;
		display: inline-block;
		height: 9px;
		position: relative;
		width: 9px;
	}
	.qb-receipt-checkbox.is-checked::after {
		content: "x";
		font-size: 9px;
		left: 1px;
		line-height: 1;
		position: absolute;
		top: -2px;
	}
	.qb-receipt-date-box {
		border: 1px solid #000000;
		display: grid;
		grid-template-columns: 55px 1fr;
		min-height: 29px;
	}
	.qb-receipt-date-box span,
	.qb-receipt-date-box strong {
		align-items: center;
		display: flex;
		font-size: 10px;
		font-weight: 400;
		padding: 0 7px;
	}
	.qb-receipt-date-box strong {
		border-left: 1px solid #000000;
	}
	.qb-receipt-sold-to {
		border: 1px solid #000000;
		margin: 0 20px 8px;
		min-height: 91px;
	}
	.qb-receipt-section-label {
		border-bottom: 1px solid #000000;
		font-size: 11px;
		font-weight: 700;
		padding: 2px 6px;
	}
	.qb-receipt-buyer-row {
		display: grid;
		font-size: 10px;
		grid-template-columns: 110px 12px 1fr;
		padding: 8px 18px 0;
	}
	.qb-receipt-buyer-row em {
		font-style: normal;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.qb-receipt-lines {
		border-collapse: collapse;
		margin: 0 auto;
		width: 420px;
	}
	.qb-receipt-lines th,
	.qb-receipt-lines td {
		border: 1px solid #000000;
		color: #000000;
		font-size: 10px;
		font-weight: 400;
		height: 28px;
		padding: 2px 5px;
		vertical-align: middle;
	}
	.qb-receipt-lines th {
		background: #e5e5e5;
		text-align: center;
	}
	.qb-receipt-lines th:nth-child(1),
	.qb-receipt-lines td:nth-child(1) {
		width: 42px;
	}
	.qb-receipt-lines th:nth-child(2),
	.qb-receipt-lines td:nth-child(2) {
		width: 58px;
	}
	.qb-receipt-lines th:nth-child(3),
	.qb-receipt-lines td:nth-child(3) {
		width: 160px;
	}
	.qb-receipt-lines th:nth-child(4),
	.qb-receipt-lines td:nth-child(4) {
		width: 80px;
	}
	.qb-receipt-lines th:nth-child(5),
	.qb-receipt-lines td:nth-child(5) {
		width: 80px;
	}
	.qb-receipt-center {
		text-align: center !important;
	}
	.qb-receipt-right {
		text-align: right !important;
	}
	.qb-receipt-lower-grid {
		display: grid;
		gap: 16px;
		grid-template-columns: 180px 225px;
		margin: 14px auto 12px;
		width: 420px;
	}
	.qb-receipt-preview-fit .qb-receipt-document {
		padding-left: 12px;
		padding-right: 12px;
	}
	.qb-receipt-preview-fit .qb-receipt-form {
		width: 100%;
	}
	.qb-receipt-preview-fit .qb-receipt-lines,
	.qb-receipt-preview-fit .qb-receipt-lower-grid {
		width: calc(100% - 40px);
	}
	.qb-receipt-preview-fit .qb-receipt-lower-grid {
		grid-template-columns: minmax(0, 0.8fr) minmax(0, 1fr);
	}
	.qb-receipt-small-table {
		border-collapse: collapse;
		width: 100%;
	}
	.qb-receipt-small-table th,
	.qb-receipt-small-table td {
		border: 1px solid #000000;
		font-size: 9px;
		font-weight: 400;
		height: 21px;
		padding: 2px 6px;
	}
	.qb-receipt-small-table th {
		text-align: right;
		width: 58%;
	}
	.qb-receipt-small-table td {
		text-align: right;
	}
	.qb-receipt-small-table small {
		font-size: 7px;
		font-weight: 700;
	}
	.qb-receipt-totals {
		margin: 0;
		width: 100%;
	}
	.qb-receipt-totals th {
		font-weight: 700;
	}
	.qb-receipt-grand th {
		font-size: 10px;
		font-weight: 700;
	}
	.qb-receipt-received {
		margin-top: 34px;
		padding-left: 18px;
	}
	.qb-receipt-non-vat-received {
		margin-top: 74px;
	}
	.qb-receipt-sign-line {
		border-top: 1px solid #7a7a7a;
		margin: 24px 0 0 18px;
		width: 115px;
	}
	.qb-receipt-signature-grid {
		align-items: start;
		display: grid;
		font-size: 10px;
		grid-template-columns: 1fr 92px;
		margin-top: 12px;
		text-align: right;
	}
	.qb-receipt-signature-boxes span {
		border: 1px solid #000000;
		display: block;
		height: 27px;
	}
	.qb-receipt-signature-boxes span + span {
		border-top: 0;
	}
	.qb-receipt-compliance {
		border-top: 1px solid #000000;
		display: grid;
		font-size: 6px;
		grid-template-columns: 1fr 1.05fr 1fr;
		line-height: 1.1;
		padding: 5px 7px 4px;
	}
	.qb-payment-receipt-form {
		margin-top: 0;
	}
	.qb-payment-receipt-header {
		display: block;
		padding: 18px 24px 8px;
	}
	.qb-payment-heading-row {
		align-items: end;
		display: grid;
		grid-template-columns: 1fr auto;
		margin: 4px 24px 6px;
	}
	.qb-payment-heading-title {
		font-size: 17px;
		line-height: 1;
		text-transform: uppercase;
	}
	.qb-payment-number {
		color: #b91c1c;
		font-family: "Times New Roman", serif;
		font-size: 15px;
		line-height: 1;
		text-align: right;
	}
	.qb-payment-meta-row {
		align-items: end;
		display: grid;
		grid-template-columns: 1fr 205px;
		margin: 0 24px;
	}
	.qb-payment-checks {
		padding-left: 18px;
	}
	.qb-payment-checks label {
		align-items: center;
		display: flex;
		font-size: 9px;
		gap: 4px;
		line-height: 1.05;
	}
	.qb-payment-meta-box {
		border: 1px solid #000000;
		display: grid;
		grid-template-columns: 92px 1fr;
	}
	.qb-payment-meta-box span,
	.qb-payment-meta-box strong {
		align-items: center;
		display: flex;
		font-size: 8px;
		font-weight: 400;
		min-height: 15px;
		padding: 0 5px;
	}
	.qb-payment-meta-box strong {
		border-left: 1px solid #000000;
	}
	.qb-payment-meta-box span:nth-child(n + 3),
	.qb-payment-meta-box strong:nth-child(n + 4) {
		border-top: 1px solid #000000;
	}
	.qb-payment-received-from {
		margin-bottom: 12px;
	}
	.qb-payment-lines {
		border-collapse: collapse;
		margin: 0 auto;
		width: 420px;
	}
	.qb-payment-lines th,
	.qb-payment-lines td {
		border: 1px solid #000000;
		color: #000000;
		font-size: 10px;
		font-weight: 400;
		height: 31px;
		padding: 3px 9px;
		vertical-align: middle;
	}
	.qb-payment-lines th {
		background: #e5e5e5;
		text-align: center;
	}
	.qb-payment-lines th:first-child,
	.qb-payment-lines td:first-child {
		width: 330px;
	}
	.qb-payment-lines td:first-child {
		align-items: center;
		display: flex;
		gap: 12px;
	}
	.qb-payment-lines td:first-child i {
		border-top: 1px solid #7a7a7a;
		display: block;
		flex: 1;
		height: 1px;
	}
	.qb-payment-total-row {
		display: flex;
		justify-content: flex-end;
		margin: 14px auto 45px;
		width: 420px;
	}
	.qb-payment-total-table {
		width: 245px;
	}
	.qb-payment-total-table th {
		font-weight: 700;
	}
	.qb-receipt-sample-box {
		border: 1px solid #000000;
		display: grid;
		font-size: 14px;
		grid-template-columns: 130px 1fr;
		margin: 18px auto 0;
		width: 460px;
	}
	.qb-receipt-sample-box div {
		border-bottom: 1px solid #000000;
		border-right: 1px solid #000000;
		min-height: 20px;
		padding: 2px 7px;
	}
	.qb-receipt-sample-box div:nth-child(2n) {
		border-right: 0;
	}
	.qb-receipt-sample-box div:nth-last-child(-n + 2) {
		border-bottom: 0;
	}
	.qb-receipt-reminder {
		border: 1px solid #000000;
		font-size: 12px;
		line-height: 1.05;
		margin: 14px auto 0;
		padding: 7px 9px;
		text-align: center;
		width: 460px;
	}
	.qb-receipt-footer-note {
		color: #111827;
		font-size: 10px;
		line-height: 1.25;
		margin: 12px auto 0;
		width: 460px;
	}
	.qb-receipt-footer-note p {
		margin: 0 0 6px;
	}
	@media (max-width: 720px) {
		.qb-receipt-document {
			overflow-x: auto;
			padding: 18px 12px;
		}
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
