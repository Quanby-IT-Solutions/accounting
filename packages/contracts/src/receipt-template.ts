export type SellerVatRegistrationType = "vat" | "non_vat" | "unconfigured"
export type ReceiptTaxTreatment =
	"vatable" | "vat_exempt" | "zero_rated" | "non_vat" | "out_of_scope" | "mixed"

export const MIN_INVOICE_NUMBER_DIGITS = 6
export const MAX_INVOICE_NUMBER_DIGITS = 12
export const DEFAULT_INVOICE_NUMBER_DIGITS = 6
export const MAX_INVOICE_SERIAL = 999_999_999_999

export function isValidInvoiceNumberDigits(value: unknown): value is number {
	return (
		typeof value === "number" &&
		Number.isInteger(value) &&
		value >= MIN_INVOICE_NUMBER_DIGITS &&
		value <= MAX_INVOICE_NUMBER_DIGITS
	)
}

export function normalizeInvoiceNumberDigits(value: unknown): number {
	return isValidInvoiceNumberDigits(value) ? value : DEFAULT_INVOICE_NUMBER_DIGITS
}

/** Format a new invoice number without truncating or exceeding the chosen length. */
export function formatInvoiceNumber(
	serial: number,
	digits = DEFAULT_INVOICE_NUMBER_DIGITS
): string {
	if (!isValidInvoiceNumberDigits(digits)) {
		throw new RangeError("Invoice number digits must be a whole number from 6 to 12.")
	}
	if (!Number.isSafeInteger(serial) || serial < 1 || serial > MAX_INVOICE_SERIAL) {
		throw new RangeError("Invoice number must be a whole number from 1 to 999,999,999,999.")
	}
	if (serial >= 10 ** digits) {
		throw new RangeError(
			`Invoice number exceeds the configured ${digits}-digit length. Increase invoice number digits in Invoice Template before issuing this number.`
		)
	}
	return String(serial).padStart(digits, "0")
}

export type ReceiptTemplateSettings = {
	sellerVatRegistrationType?: SellerVatRegistrationType
	invoiceNumberDigits: number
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
	/** Transaction classification; this never changes the seller's VAT registration. */
	taxTreatment?: ReceiptTaxTreatment
	isDraft?: boolean
	documentStatus?: string
	companyId: string
	sellerRegisteredName?: string
	sellerTradeName?: string
	sellerTin?: string
	sellerVatRegistrationType?: SellerVatRegistrationType
	sellerAddress?: string
	sellerBranchCode?: string
	sellerSoftwareVersion?: string
	posSupplierName?: string | null
	posSupplierTin?: string | null
	posSupplierAddress?: string | null
	posSupplierAccreditationNo?: string | null
	posSupplierAccreditationIssuedAt?: string | null
	posSupplierAccreditationValidUntil?: string | null
	branchId: string
	branchName?: string
	branchAddress?: string
	terminalId: string
	terminalCode?: string
	min?: string
	serialNo?: string
	atpNo?: string
	atpIssuedAt?: string
	looseLeafPermitNo?: string
	looseLeafPermitIssuedAt?: string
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
	discountDetails?: Array<{
		discountType: string
		beneficiaryName?: string | null
		beneficiaryIdNo?: string | null
		beneficiaryEvidence?: string | null
		discountBasis?: string | null
		rate: number
		amount: number
		vatImpactAmount: number
	}>
	transactionDate: string
	dueDate?: string
	salesType: "cash" | "credit"
	paymentRecorded?: boolean
	amountPaid?: number
	/** Immutable details of one posted collection/refund, not aggregate invoice payments. */
	paymentDetails?: {
		kind: "payment" | "refund"
		invoiceReference: string
		method: string
		reference: string
		amountApplied: number
		amountTendered: number
		change: number
		balanceBefore: number
		balanceAfter: number
	}
	lineItems?: Array<{
		unit?: string
		description: string
		quantity: number
		unitPrice: number
		amount: number
		discountAmount?: number
		vatAmount?: number
		vatInclusive?: boolean
		calculationComplete?: boolean
	}>
	description: string
	quantity: number
	unitPrice: number
	grossAmount: number
	discountAmount: number
	vatableSales: number
	vatExemptSales?: number
	/** Explicit NON-VAT sales classification; never calculated as a tax charged to the buyer. */
	nonVatSales?: number
	exemptSales?: number
	vatZeroRatedSales?: number
	outputVat: number
	netAmount: number
	scPwdDiscount?: number
	withholdingTax?: number
	additionalVat?: number
	totalAmountDue?: number
	/** Calculated from the invoice lines; absent on older immutable snapshots. */
	calculationComplete?: boolean
	calculationErrors?: string[]
	totalSalesVatInclusive?: number
	lessVat?: number
	amountNetOfVat?: number
	discountBase?: number
	statutoryDiscountAmount?: number
}

export const RECEIPT_TEMPLATE_STORAGE_KEY = "quanby:v1:receipt-template"
export const RECEIPT_TEMPLATE_ACCENT_COLOR = "#000000"

export const DEFAULT_RECEIPT_TEMPLATE: ReceiptTemplateSettings = {
	templateType: "vat_invoice",
	invoiceNumberDigits: DEFAULT_INVOICE_NUMBER_DIGITS,
	brandName: "",
	brandSubtitle: "",
	logoUrl: "",
	logoAlt: "",
	sellerRegisteredName: "",
	sellerTin: "",
	sellerAddress: "",
	documentTitle: "Invoice",
	accentColor: RECEIPT_TEMPLATE_ACCENT_COLOR,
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
	// Footers are plain text. Encoding happens at the final HTML sink, including
	// for historical templates, so malformed markup can never become executable.
	return value
		.replace(/\r\n?/g, "\n")
		.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
		.trim()
}

export function sanitizeReceiptLogoUrl(value: string) {
	const url = value.trim()
	if (/^\/(?!\/)[^\s\\]*$/.test(url)) return url
	try {
		const parsed = new URL(url)
		return parsed.protocol === "https:" && !parsed.username && !parsed.password ? url : ""
	} catch {
		return ""
	}
}

export function sanitizeReceiptTemplate(
	input: Partial<ReceiptTemplateSettings>
): ReceiptTemplateSettings {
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
		invoiceNumberDigits: normalizeInvoiceNumberDigits(input.invoiceNumberDigits),
		sellerVatRegistrationType:
			input.sellerVatRegistrationType === "vat" ||
			input.sellerVatRegistrationType === "non_vat" ||
			input.sellerVatRegistrationType === "unconfigured"
				? input.sellerVatRegistrationType
				: undefined,
		templateType,
		brandName: String(input.brandName || DEFAULT_RECEIPT_TEMPLATE.brandName).slice(0, 80),
		brandSubtitle: String(input.brandSubtitle || DEFAULT_RECEIPT_TEMPLATE.brandSubtitle).slice(
			0,
			120
		),
		logoUrl: sanitizeReceiptLogoUrl(
			String(input.logoUrl ?? DEFAULT_RECEIPT_TEMPLATE.logoUrl)
		).slice(0, 1000),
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
		accentColor: RECEIPT_TEMPLATE_ACCENT_COLOR,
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

type ReceiptLine = NonNullable<ReceiptPreviewData["lineItems"]>[number]

/** Drop blank, unselected, and zero-price placeholder rows. Keep a described or priced item. */
function receiptLineIsEntered(line: ReceiptLine) {
	if (line.description?.trim()) return true
	if (typeof line.unitPrice === "number" && Number.isFinite(line.unitPrice) && line.unitPrice !== 0)
		return true
	if (typeof line.amount === "number" && Number.isFinite(line.amount) && line.amount !== 0)
		return true
	return false
}

function visibleReceiptLines(receipt: ReceiptPreviewData): ReceiptLine[] {
	// An explicit line list, including an empty one, is the invoice. Do not
	// invent a product from the legacy single-line description.
	if (Array.isArray(receipt.lineItems)) return receipt.lineItems.filter(receiptLineIsEntered)
	const description = receipt.description.trim()
	if (!description) return []
	return [
		{
			description,
			quantity: receipt.quantity,
			unitPrice: receipt.unitPrice,
			amount: receipt.netAmount,
		},
	]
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
	// Seller registration comes from the company profile, independently of this
	// transaction's VAT treatment or the chosen layout. Omitted status is legacy.
	const sellerVatRegistrationType =
		receipt.sellerVatRegistrationType ?? settings.sellerVatRegistrationType
	const recordedVat =
		sellerVatRegistrationType === "vat" &&
		(receipt.outputVat > 0 || receipt.vatableSales > 0 || (receipt.vatZeroRatedSales ?? 0) > 0)
	const sellerIsNonVat =
		sellerVatRegistrationType === "non_vat" ||
		(sellerVatRegistrationType === undefined && (isNonVat || isMixedNonVat))
	const sellerRegistrationUnknown = sellerVatRegistrationType === "unconfigured"
	const usesSimplifiedVatTotals =
		!recordedVat && (sellerIsNonVat || isNonVat || isVatExempt || isZeroRated || isMixedNonVat)
	const documentTitle = receipt.documentLabel || settings.documentTitle
	const safeDocumentTitle = escapeReceiptHtml(documentTitle)
	const normalizedDocumentTitle = documentTitle.trim().toLowerCase()
	const invoiceHeadingKind =
		normalizedDocumentTitle === "service invoice"
			? "SERVICE"
			: normalizedDocumentTitle === "sales invoice"
				? "SALES"
				: null
	const invoiceHeadingMarkup = invoiceHeadingKind
		? `<span class="qb-receipt-title-kind">${invoiceHeadingKind}</span><span class="qb-receipt-title-main">INVOICE</span>`
		: safeDocumentTitle
	const previewLines = visibleReceiptLines(receipt)
	const lineNetAmount = Math.max(receipt.netAmount, 0)
	const paymentRecorded = receipt.paymentRecorded ?? (receipt.amountPaid ?? 0) > 0
	const amountPaid = Math.max(receipt.amountPaid ?? 0, 0)
	const discountBase = Math.max(receipt.discountBase ?? receipt.discountAmount, 0)
	const totalSales = Math.max(receipt.totalSalesVatInclusive ?? receipt.grossAmount, 0)
	const amountNetOfVat = Math.max(
		receipt.amountNetOfVat ?? receipt.netAmount - receipt.outputVat + discountBase,
		0
	)
	const lessVat = Math.max(receipt.lessVat ?? totalSales - amountNetOfVat, 0)
	const scPwdDiscount = Math.max(receipt.statutoryDiscountAmount ?? receipt.scPwdDiscount ?? 0, 0)
	const withholdingTax = Math.max(receipt.withholdingTax ?? 0, 0)
	const additionalVat = Math.max(receipt.outputVat, 0)
	const totalAmountDue = receipt.totalAmountDue ?? Math.max(receipt.netAmount - withholdingTax, 0)
	const calculatedCurrency = (value: number) =>
		receipt.calculationComplete === false ? "Pending" : formatReceiptCurrency(value)
	const discountLabel =
		scPwdDiscount > 0 ? "Less: Discount<br /><small>[SC/PWD]</small>" : "Less: Discount"
	const taxTreatmentLabels: Record<ReceiptTaxTreatment, string> = {
		vatable: "VAT",
		vat_exempt: "VAT-EXEMPT SALE",
		zero_rated: "ZERO-RATED SALE",
		non_vat: "NON-VAT",
		out_of_scope: "OUT-OF-SCOPE SALE",
		mixed: "MIXED TAX TREATMENTS",
	}
	const taxBuckets = [
		{ treatment: "vatable" as const, amount: Math.max(receipt.vatableSales, receipt.outputVat) },
		{ treatment: "vat_exempt" as const, amount: receipt.vatExemptSales ?? 0 },
		{ treatment: "zero_rated" as const, amount: receipt.vatZeroRatedSales ?? 0 },
	].filter(bucket => bucket.amount > 0)
	// New previews carry the selected treatment. Legacy documents fall back to
	// recorded totals, then layout metadata, without inferring Non-VAT from zero tax.
	const inferredTaxTreatment: ReceiptTaxTreatment | undefined = sellerRegistrationUnknown
		? undefined
		: sellerIsNonVat
			? "non_vat"
			: taxBuckets.length > 1
				? "mixed"
				: (taxBuckets[0]?.treatment ??
					(isZeroRated
						? "zero_rated"
						: isVatExempt
							? "vat_exempt"
							: isNonVat
								? "non_vat"
								: "vatable"))
	const displayedTaxTreatment = receipt.taxTreatment ?? inferredTaxTreatment
	const taxTreatmentLabel =
		displayedTaxTreatment && Object.hasOwn(taxTreatmentLabels, displayedTaxTreatment)
			? sellerIsNonVat && ["vat_exempt", "out_of_scope"].includes(displayedTaxTreatment)
				? "EXEMPT"
				: taxTreatmentLabels[displayedTaxTreatment]
			: ""
	const transactionDate = escapeReceiptHtml(formatReceiptDate(receipt.transactionDate))
	const dateIssued = escapeReceiptHtml(formatReceiptDate(receipt.dateIssued || ""))
	const lineRows = previewLines.length
		? previewLines
				.map(line => {
					const quantity = Number.isFinite(line.quantity) ? line.quantity : 0
					return `
						<tr>
							<td>${escapeReceiptHtml(line.description?.trim() || "")}</td>
							<td class="qb-receipt-center">${escapeReceiptHtml(line.unit?.trim() || "")}</td>
							<td class="qb-receipt-center">${line.calculationComplete === false && quantity <= 0 ? "Review" : quantity.toLocaleString("en-PH")}</td>
							<td class="qb-receipt-right">${line.calculationComplete === false ? "Review" : formatReceiptCurrency(line.unitPrice)}</td>
							<td class="qb-receipt-right">${line.calculationComplete === false ? "Pending" : formatReceiptCurrency(line.amount)}</td>
						</tr>
			`
				})
				.join("")
		: `
						<tr>
							<td class="qb-receipt-muted" colspan="5">No items entered</td>
						</tr>
			`
	const footerHtml = settings.footerHtml
		? `<div class="qb-receipt-footer-note">${escapeReceiptHtml(settings.footerHtml).replace(/\n/g, "<br />")}</div>`
		: ""
	const logoMarkup = settings.logoUrl
		? `<img class="qb-receipt-logo-image" src="${escapeReceiptHtml(settings.logoUrl)}" alt="${escapeReceiptHtml(settings.logoAlt || "Receipt logo")}" />`
		: `<div class="qb-receipt-logo" aria-hidden="true">
							<span></span><span></span><span></span>
						</div>`
	const sellerRegisteredName =
		receipt.sellerRegisteredName || settings.sellerRegisteredName || settings.brandName
	const sellerTin = receipt.sellerTin || settings.sellerTin || "-"
	const sellerAddress =
		receipt.sellerAddress || settings.sellerAddress || receipt.branchAddress || "-"
	const sellerRegistration = sellerRegistrationUnknown
		? `TIN ${sellerTin}`
		: `${sellerIsNonVat ? "NON-VAT" : "VAT"} REGISTERED TIN ${sellerTin}`
	// Invoice presentation follows the selected VAT/Non-VAT treatment without
	// changing the saved company profile or the payment receipt's registration.
	const invoiceRegistration =
		receipt.taxTreatment === "non_vat"
			? `NON-VAT REGISTERED TIN ${sellerTin}`
			: receipt.taxTreatment === "vatable"
				? `VAT REGISTERED TIN ${sellerTin}`
				: sellerRegistration
	const registrationDescribesTreatment =
		displayedTaxTreatment === "non_vat" || displayedTaxTreatment === "vatable"
	// Special treatments remain with the seller header rather than the invoice title.
	const taxTreatmentHeaderMarkup =
		taxTreatmentLabel && !registrationDescribesTreatment
			? `<span class="qb-receipt-tax-treatment"> · Tax treatment: ${escapeReceiptHtml(taxTreatmentLabel)}</span>`
			: ""
	const statutoryDiscounts = receipt.discountDetails ?? []
	const statutoryDiscountMarkup = statutoryDiscounts.length
		? `<section class="qb-receipt-statutory-discounts"><strong>STATUTORY / QUALIFIED DISCOUNT EVIDENCE</strong>${statutoryDiscounts
				.map(
					discount =>
						`<div><b>${escapeReceiptHtml(discount.discountType.replaceAll("_", " ").toUpperCase())}</b> · Beneficiary: ${escapeReceiptHtml(discount.beneficiaryName || "-")} · Purchaser TIN: ${escapeReceiptHtml(receipt.customerTin || "-")} · ID: ${escapeReceiptHtml(discount.beneficiaryIdNo || "-")} · Discount: ${formatReceiptCurrency(discount.amount)} · VAT exemption/reversal: ${formatReceiptCurrency(discount.vatImpactAmount)}</div>`
				)
				.join("")}</section>`
		: ""
	const chargeLines = previewLines.filter(line =>
		/(packaging|delivery|service)\s*charge/i.test(line.description)
	)
	const chargeMarkup = chargeLines.length
		? `<section class="qb-receipt-other-charges"><strong>OTHER CHARGES INCLUDED IN THIS SALE</strong>${chargeLines
				.map(
					line =>
						`<div>${escapeReceiptHtml(line.description)} · ${formatReceiptCurrency(line.amount)}</div>`
				)
				.join("")}</section>`
		: ""
	const receiptComplianceMarkup = `
		<section class="qb-receipt-compliance qb-receipt-invoice-compliance">
			<div>MIN: ${escapeReceiptHtml(receipt.min || "-")}<br />POS SERIAL NO.: ${escapeReceiptHtml(receipt.serialNo || "-")}<br />TERMINAL: ${escapeReceiptHtml(receipt.terminalCode || "-")}</div>
			<div>BIR FINAL PERMIT TO USE NO.: ${escapeReceiptHtml(receipt.ptuNo || "-")}<br />DATE ISSUED: ${dateIssued}<br />APPROVED SERIES: ${escapeReceiptHtml(receipt.approvedInclusiveSeries || "-")}</div>
			<div>ACCREDITED POS SUPPLIER: ${escapeReceiptHtml(receipt.posSupplierName || "CONFIGURATION REQUIRED")}<br />${escapeReceiptHtml(receipt.posSupplierAddress || "Supplier address required")}<br />TIN: ${escapeReceiptHtml(receipt.posSupplierTin || "-")} · ACCREDITATION NO.: ${escapeReceiptHtml(receipt.posSupplierAccreditationNo || "-")}<br />ACCREDITATION ISSUED: ${escapeReceiptHtml(formatReceiptDate(receipt.posSupplierAccreditationIssuedAt || ""))} · VALID UNTIL: ${escapeReceiptHtml(formatReceiptDate(receipt.posSupplierAccreditationValidUntil || ""))}</div>
		</section>`
	const invoiceComplianceMarkup = `
		${sellerIsNonVat ? '<div class="qb-receipt-footer-note">THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX.</div>' : ""}
		<section class="qb-receipt-compliance qb-receipt-invoice-compliance qb-receipt-loose-leaf-compliance">
			<div>PERMIT TO USE LOOSE LEAF NO.: ${escapeReceiptHtml(receipt.looseLeafPermitNo || "")}<br />DATE ISSUED: ${escapeReceiptHtml(formatReceiptDate(receipt.looseLeafPermitIssuedAt || ""))}</div>
			<div>BIR AUTHORITY TO PRINT: ${escapeReceiptHtml(receipt.atpNo || "")}<br />DATE ISSUED: ${escapeReceiptHtml(formatReceiptDate(receipt.atpIssuedAt || ""))}<br />APPROVED SERIES: ${escapeReceiptHtml(receipt.approvedInclusiveSeries || "")}</div>
		</section>`

	if (isPaymentReceipt) {
		return `
		<article class="qb-receipt-document" style="--qb-receipt-accent:${escapeReceiptHtml(settings.accentColor)}">
			<div class="qb-receipt-vat-title">${receipt.paymentDetails?.kind === "refund" ? "REFUND RECEIPT" : "PAYMENT RECEIPT"}</div>

			<section class="qb-receipt-form qb-payment-receipt-form">
				<div class="qb-receipt-blue-rule"></div>
				<header class="qb-receipt-header qb-payment-receipt-header">
					<div class="qb-receipt-seller">
						${logoMarkup}
						<div>
							<div class="qb-receipt-brand">${escapeReceiptHtml(settings.brandName)}</div>
							<div class="qb-receipt-strong">${escapeReceiptHtml(sellerRegisteredName)}</div>
							<div class="qb-receipt-muted">${escapeReceiptHtml(sellerVatRegistrationType === undefined ? `REG TIN ${sellerTin}` : sellerRegistration)}</div>
							<div class="qb-receipt-muted">${escapeReceiptHtml(sellerAddress)}</div>
						</div>
					</div>
				</header>

				<section class="qb-payment-heading-row">
					<div class="qb-payment-heading-title">${invoiceHeadingMarkup}</div>
					<div>
						<div class="qb-payment-number"><span>No.</span> ${escapeReceiptHtml(receipt.documentNo)}</div>
					</div>
				</section>

				<section class="qb-payment-meta-row">
					<div class="qb-payment-checks">
						${
							receipt.paymentDetails
								? `<span>METHOD: ${escapeReceiptHtml(receipt.paymentDetails.method.replaceAll("_", " ").toUpperCase())}</span>`
								: `<label><span class="qb-receipt-checkbox ${receipt.salesType === "cash" ? "is-checked" : ""}"></span> CASH</label>
						<label><span class="qb-receipt-checkbox ${receipt.salesType === "credit" ? "is-checked" : ""}"></span> CREDIT CARD</label>`
						}
					</div>
					<div class="qb-payment-meta-box">
						<span>${receipt.paymentDetails?.kind === "refund" ? "Refund Date:" : "Payment Date:"}</span><strong>${transactionDate}</strong>
						<span>Account No.:</span><strong>${escapeReceiptHtml(receipt.terminalCode || receipt.min || "-")}</strong>
					</div>
				</section>

				<section class="qb-receipt-sold-to qb-payment-received-from">
					<div class="qb-receipt-section-label">${receipt.paymentDetails?.kind === "refund" ? "REFUNDED TO:" : "RECEIVED FROM:"}</div>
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
							<td><span>${receipt.paymentDetails?.kind === "refund" ? "Refund for" : "Payment for"} ${escapeReceiptHtml(receipt.paymentDetails?.invoiceReference || "")}</span><i></i></td>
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
							<tr><th>${receipt.paymentDetails?.kind === "refund" ? "AMOUNT REFUNDED" : "TOTAL PAID AMOUNT"}</th><td>${formatReceiptCurrency(totalAmountDue)}</td></tr>
							${
								receipt.paymentDetails
									? `
							<tr><th>${receipt.paymentDetails.kind === "refund" ? "Refund reference:" : "Payment reference:"}</th><td>${escapeReceiptHtml(receipt.paymentDetails.reference || "-")}</td></tr>
							${
								receipt.paymentDetails.kind === "refund"
									? `<tr><th>Amount returned:</th><td>${formatReceiptCurrency(Math.abs(receipt.paymentDetails.amountApplied))}</td></tr>`
									: `<tr><th>Amount tendered:</th><td>${formatReceiptCurrency(Math.abs(receipt.paymentDetails.amountTendered))}</td></tr>
							<tr><th>Change:</th><td>${formatReceiptCurrency(receipt.paymentDetails.change)}</td></tr>`
							}
							<tr><th>Invoice balance before:</th><td>${formatReceiptCurrency(receipt.paymentDetails.balanceBefore)}</td></tr>
							<tr><th>Invoice balance after:</th><td>${formatReceiptCurrency(receipt.paymentDetails.balanceAfter)}</td></tr>
							<tr><th>Invoice payment status:</th><td>${receipt.paymentDetails.balanceAfter > 0 ? "BALANCE REMAINS UNPAID" : "SETTLED"}</td></tr>`
									: ""
							}
							<tr><th>Invoice Reference No.:</th><td>${escapeReceiptHtml(receipt.description.replace(/^Payment for\s*/i, "") || "-")}</td></tr>
						</tbody>
					</table>
				</section>

				${receiptComplianceMarkup}
			</section>

			<section class="qb-receipt-reminder">
				Reminder: Pursuant to Revenue Regulations No. 12-2013, Accredited Printers are prohibited to require minimum number of booklets for printing of principal and supplementary documents. Violation of this provision may result in the revocation of their accreditation. Should you experience or encounter any instances of non-compliance, you may report to the Revenue District Office for investigation or send an email to contact_us@bir.gov.ph, including the details and proof of claim.
			</section>

			${footerHtml}
		</article>
	`
	}

	const nonVatSales = receipt.nonVatSales
	const exemptSales = receipt.exemptSales
	const hasNonVatBreakdown = nonVatSales !== undefined && exemptSales !== undefined
	const legacyNonVatSales =
		receipt.vatExemptSales ?? Math.max(receipt.grossAmount - receipt.discountAmount, 0)
	const vatSummaryMarkup =
		!recordedVat && (sellerIsNonVat || isMixedNonVat)
			? `
						<table class="qb-receipt-small-table qb-receipt-mixed-sales-table">
							<tbody>
								${hasNonVatBreakdown ? `<tr><th>Exempt Sales</th><td>${formatReceiptCurrency(exemptSales)}</td></tr><tr><th>Sales Subject to<br />Percentage Tax</th><td>${formatReceiptCurrency(nonVatSales)}</td></tr>` : `<tr><th>Non-VAT Sales</th><td>${formatReceiptCurrency(legacyNonVatSales)}</td></tr>`}
							</tbody>
						</table>
					`
			: sellerIsNonVat || isNonVat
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
						<div class="qb-receipt-received ${paymentRecorded ? "qb-receipt-payment-made" : ""}">
							<label><span class="qb-receipt-checkbox ${paymentRecorded ? "is-checked" : ""}"></span> ${paymentRecorded ? "Payment already made" : "Received the amount of"}</label>
							${paymentRecorded ? `<div class="qb-receipt-paid-amount">${formatReceiptCurrency(amountPaid || lineNetAmount)}</div>` : '<div class="qb-receipt-sign-line"></div>'}
						</div>
					`
	const totalsMarkup = usesSimplifiedVatTotals
		? `
								<tr><th>${isZeroRated ? "Total Zero-rated Sales" : isVatExempt ? "Total VAT-Exempt Sales" : "Total Sales"}</th><td>${calculatedCurrency(totalSales)}</td></tr>
								<tr><th>${discountLabel}</th><td>${calculatedCurrency(discountBase)}</td></tr>
								${(sellerIsNonVat || isNonVat || isMixedNonVat) && additionalVat === 0 ? "" : `<tr><th>Add: VAT</th><td>${calculatedCurrency(additionalVat)}</td></tr>`}
								<tr><th>Less: Withholding Tax</th><td>${calculatedCurrency(withholdingTax)}</td></tr>
								<tr class="qb-receipt-grand"><th>TOTAL AMOUNT DUE</th><td>${calculatedCurrency(totalAmountDue)}</td></tr>
					`
		: `
								<tr><th>Total Sales<br /><small>(VAT Inclusive)</small></th><td>${calculatedCurrency(totalSales)}</td></tr>
								<tr><th>Less: VAT</th><td>${calculatedCurrency(lessVat)}</td></tr>
								<tr><th>Amount : Net of VAT</th><td>${calculatedCurrency(amountNetOfVat)}</td></tr>
								<tr><th>${discountLabel}</th><td>${calculatedCurrency(discountBase)}</td></tr>
								<tr><th>Add: VAT</th><td>${calculatedCurrency(additionalVat)}</td></tr>
								<tr><th>Less: Withholding Tax</th><td>${calculatedCurrency(withholdingTax)}</td></tr>
								<tr class="qb-receipt-grand"><th>TOTAL AMOUNT DUE</th><td>${calculatedCurrency(totalAmountDue)}</td></tr>
					`

	return `
		<article class="qb-receipt-document" style="--qb-receipt-accent:${escapeReceiptHtml(settings.accentColor)}">
			<section class="qb-receipt-form">
				<div class="qb-receipt-blue-rule"></div>
				<header class="qb-receipt-header">
					<div class="qb-receipt-seller">
						${logoMarkup}
						<div>
							<div class="qb-receipt-brand">${escapeReceiptHtml(settings.brandName)}</div>
							${isNonVat || isMixedNonVat ? '<div class="qb-receipt-operated-by">Operated by</div>' : ""}
							<div class="qb-receipt-strong">${escapeReceiptHtml(sellerRegisteredName)}</div>
							<div class="qb-receipt-muted">${escapeReceiptHtml(invoiceRegistration)}${taxTreatmentHeaderMarkup}</div>
							<div class="qb-receipt-muted">${escapeReceiptHtml(sellerAddress)}</div>
						</div>
					</div>
					<div class="qb-receipt-title-block">
						<div class="qb-receipt-title">${invoiceHeadingMarkup}</div>
						<div class="qb-receipt-number"><span>Invoice No.</span> ${escapeReceiptHtml(receipt.documentNo)}</div>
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
				</section>

				<table class="qb-receipt-lines">
					<thead>
						<tr>
							<th>Item Description/<br />Nature of Service</th>
							<th>Unit</th>
							<th>Quantity</th>
							<th>Unit Price</th>
							<th>Amount</th>
						</tr>
					</thead>
					<tbody>
						${lineRows}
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
				${statutoryDiscountMarkup}
				${chargeMarkup}

				${invoiceComplianceMarkup}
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
		...(/^\d{4}-\d{2}-\d{2}$/.test(value) ? { timeZone: "UTC" } : {}),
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
		background: var(--qb-receipt-accent, #000000);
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
		border: 4px solid var(--qb-receipt-accent, #000000);
		border-radius: 999px;
		content: "";
		height: 24px;
		left: 7px;
		position: absolute;
		top: 8px;
		width: 24px;
	}
	.qb-receipt-logo span {
		background: var(--qb-receipt-accent, #000000);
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
		color: var(--qb-receipt-accent, #000000);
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
		align-items: flex-end;
		color: var(--qb-receipt-accent, #000000);
		display: flex;
		flex-direction: column;
		font-size: 22px;
		font-weight: 700;
		gap: 2px;
		line-height: 1;
	}
	.qb-receipt-title-kind {
		color: #111827;
		font-size: 14px;
		font-weight: 500;
		letter-spacing: 0.02em;
		line-height: 1;
	}
	.qb-receipt-title-main {
		font-size: 28px;
		font-weight: 800;
		line-height: 0.95;
	}
	.qb-receipt-number {
		color: var(--qb-receipt-accent, #000000);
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
		line-height: 1.2;
		padding: 4px 6px 3px;
	}
	.qb-receipt-buyer-row {
		display: grid;
		font-size: 10px;
		grid-template-columns: 110px 12px 1fr;
		line-height: 1.2;
		padding: 6px 18px 0;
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
		height: 24px;
		padding: 2px 5px;
		vertical-align: middle;
	}
	.qb-receipt-lines th {
		background: #e5e5e5;
		text-align: center;
	}
	.qb-receipt-lines th:nth-child(1),
	.qb-receipt-lines td:nth-child(1) {
		width: 150px;
	}
	.qb-receipt-lines th:nth-child(2),
	.qb-receipt-lines td:nth-child(2) {
		width: 42px;
	}
	.qb-receipt-lines th:nth-child(3),
	.qb-receipt-lines td:nth-child(3) {
		width: 50px;
	}
	.qb-receipt-lines th:nth-child(4),
	.qb-receipt-lines td:nth-child(4) {
		width: 78px;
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
		box-sizing: border-box;
		max-width: none;
		min-height: 0;
		margin: 0;
		padding-left: 42px;
		padding-right: 42px;
		zoom: 0.78;
		width: 620px;
	}
	.qb-receipt-preview-fit {
		display: flex;
		justify-content: center;
		overflow: hidden;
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
	.qb-receipt-paid-amount {
		border-bottom: 1px solid #7a7a7a;
		font-size: 10px;
		margin: 3px 0 0 18px;
		padding-bottom: 2px;
		text-align: center;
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
	.qb-receipt-invoice-compliance {
		grid-template-columns: 0.85fr 0.95fr 1.2fr;
	}
	.qb-receipt-loose-leaf-compliance {
		grid-template-columns: 1fr 1.1fr;
		gap: 14px;
		font-size: 7px;
		line-height: 1.35;
		padding: 8px 12px;
		overflow-wrap: anywhere;
		break-inside: avoid;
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
		align-items: flex-start;
		display: flex;
		flex-direction: column;
		font-size: 17px;
		line-height: 1;
		text-transform: uppercase;
	}
	.qb-payment-number {
		color: #000000;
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
	.qb-receipt-statutory-discounts {
		border: 1px solid #000000;
		font-size: 8px;
		line-height: 1.35;
		margin: 10px auto 0;
		padding: 6px 8px;
		width: 460px;
	}
	.qb-receipt-statutory-discounts strong {
		display: block;
		font-size: 8px;
		margin-bottom: 4px;
	}
	.qb-receipt-other-charges {
		border-top: 1px solid #000000;
		font-size: 8px;
		line-height: 1.25;
		padding: 5px 8px;
	}
	.qb-receipt-other-charges strong {
		display: block;
		font-size: 8px;
		margin-bottom: 2px;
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
	<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; img-src 'self' https: data:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'" />
	<title>${escapeReceiptHtml(receipt.documentNo)}</title>
	<style>
		@page { size: A4 portrait; margin: 18mm; }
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
