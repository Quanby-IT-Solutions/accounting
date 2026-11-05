import { createHash } from "node:crypto"

import {
	DEFAULT_RECEIPT_TEMPLATE,
	sanitizeReceiptTemplate,
	type ReceiptPreviewData,
} from "@repo/contracts/receipt-template"

import { paymentCode } from "../v1/payments/payment-code"
import type { DocumentKind, DocumentSnapshot } from "./archive-types"

type Row = Record<string, any>
export interface SnapshotSource {
	invoice: Row
	lines: Row[]
	company: Row
	branch?: Row | null
	terminal?: Row | null
	customer?: Row | null
	template?: Row | null
	provider?: Row | null
	series?: Row | null
	discounts?: Row[]
	taxTypes?: string[]
	payment?: Row | null
}
const text = (value: unknown) => (typeof value === "string" ? value : "")
const amount = (value: unknown) => Number(value || 0)
const retired = "f653184a42eb3691f99f9dd6e9141aa0be95bda1c7b9494b787418146ac1782a"
function address(value: unknown) {
	const result = text(value)
	return createHash("sha256").update(result.trim().toLowerCase()).digest("hex") === retired
		? ""
		: result
}
function cents(value: unknown) {
	const source = String(value ?? "0")
	if (!/^-?\d+(?:\.\d{1,2})?$/.test(source)) throw new Error("DOCUMENT_MONEY_INVALID")
	const negative = source.startsWith("-")
	const [whole, fraction = ""] = source.replace(/^-/, "").split(".")
	return (
		BigInt(whole!) * (negative ? -100n : 100n) +
		BigInt(fraction.padEnd(2, "0")) * (negative ? -1n : 1n)
	)
}
export function addMoney(left: unknown, right: unknown) {
	const result = cents(left) + cents(right)
	const magnitude = result < 0 ? -result : result
	return `${result < 0 ? "-" : ""}${magnitude / 100n}.${String(magnitude % 100n).padStart(2, "0")}`
}

/** All input records were read under the caller's business transaction. */
export function buildDocumentSnapshot(
	source: SnapshotSource,
	kind: DocumentKind
): DocumentSnapshot {
	const {
		invoice: i,
		company: c,
		branch: b = {},
		terminal: t = {},
		customer: u = {},
		template: s = {},
		provider: p = {},
		series: d = {},
	} = source
	const branch = b || {},
		terminal = t || {},
		customer =
			i.record_origin === "historical"
				? {
						name: i.source_customer_name,
						tin: i.source_customer_tin,
						address: i.source_customer_address,
					}
				: u || {},
		saved = s || {},
		provider = p || {},
		series = d || {}
	const isPayment = kind !== "invoice"
	const registration =
		i.record_origin === "historical"
			? i.seller_vat_registration_type || "unconfigured"
			: c.business_tax_regime || "unconfigured"
	const taxTypes =
		i.record_origin === "historical"
			? [...new Set(source.lines.map(line => line.tax_type).filter(Boolean))]
			: source.taxTypes
	const invoiceNo = text(i.invoice_no) || text(i.receipt_no) || text(i.transaction_no)
	const template = sanitizeReceiptTemplate({
		...DEFAULT_RECEIPT_TEMPLATE,
		templateType: isPayment
			? "payment_receipt"
			: saved.template_type ||
				(c.business_tax_regime === "non_vat" ? "non_vat_invoice" : "vat_invoice"),
		invoiceNumberDigits: c.invoice_number_digits || 8,
		brandName: text(c.trade_name) || text(c.legal_name) || text(saved.brand_name),
		brandSubtitle: text(saved.brand_subtitle),
		logoUrl: text(saved.logo_url) || text(c.logo_url),
		logoAlt: text(saved.logo_alt),
		sellerRegisteredName: text(c.legal_name) || text(saved.seller_registered_name),
		sellerTin: text(c.tin),
		sellerAddress: address(c.business_address),
		documentTitle: isPayment
			? kind === "refund-receipt"
				? "Refund Receipt"
				: "Payment Receipt"
			: i.document_type === "service_invoice"
				? "Service Invoice"
				: "Sales Invoice",
		accentColor: text(saved.accent_color) || DEFAULT_RECEIPT_TEMPLATE.accentColor,
		footerHtml: text(saved.footer_html),
		showVatBreakdown: !isPayment && saved.show_vat_breakdown !== false,
		showDraftBadge: true,
		sellerVatRegistrationType: registration,
	})
	const receipt: ReceiptPreviewData = {
		companyId: i.company_id,
		documentNo: invoiceNo,
		documentLabel: template.documentTitle,
		isDraft: i.status === "draft",
		documentStatus: text(i.status),
		sellerRegisteredName: template.sellerRegisteredName,
		sellerTradeName: template.brandName,
		sellerTin: template.sellerTin,
		sellerAddress: template.sellerAddress,
		sellerVatRegistrationType: template.sellerVatRegistrationType,
		taxTreatment: taxTypes?.length
			? ((taxTypes.length > 1 ? "mixed" : taxTypes[0]) as ReceiptPreviewData["taxTreatment"])
			: registration === "non_vat"
				? "non_vat"
				: undefined,
		discountDetails: (source.discounts || []).map(row => ({
			discountType: text(row.discount_type),
			beneficiaryName: row.beneficiary_name,
			beneficiaryIdNo: row.beneficiary_id_no,
			beneficiaryEvidence: row.beneficiary_evidence,
			discountBasis: row.discount_basis,
			rate: amount(row.rate),
			amount: amount(row.amount),
			vatImpactAmount: amount(row.vat_impact_amount),
		})),
		branchId: String(i.branch_id || ""),
		branchName: text(branch.name),
		branchAddress: address(branch.address),
		sellerBranchCode: text(branch.code),
		terminalId: String(i.terminal_id || ""),
		terminalCode: text(terminal.terminal_code),
		min: text(terminal.machine_identification_no),
		serialNo: text(terminal.serial_no),
		ptuNo: text(series.ptu_no) || text(c.ptu_accreditation_no),
		sellerSoftwareVersion: text(provider.software_version) || text(c.software_version),
		posSupplierName: text(provider.pos_supplier_name) || text(c.pos_supplier_name),
		posSupplierTin: text(provider.pos_supplier_tin) || text(c.pos_supplier_tin),
		posSupplierAddress: address(provider.pos_supplier_address) || address(c.pos_supplier_address),
		posSupplierAccreditationNo:
			text(provider.pos_supplier_accreditation_no) || text(c.pos_supplier_accreditation_no),
		posSupplierAccreditationIssuedAt: text(provider.pos_supplier_accreditation_issued_at),
		posSupplierAccreditationValidUntil: text(provider.pos_supplier_accreditation_valid_until),
		atpNo: text(series.atp_no),
		atpIssuedAt: text(series.atp_issued_at),
		looseLeafPermitNo: text(series.loose_leaf_permit_no),
		looseLeafPermitIssuedAt: text(series.loose_leaf_permit_issued_at),
		dateIssued: text(series.date_issued),
		approvedInclusiveSeries:
			series.start_no != null
				? `${String(series.start_no).padStart(Math.max(6, invoiceNo.length), "0")} to ${String(series.end_no).padStart(Math.max(6, invoiceNo.length), "0")}`
				: "",
		customerName: text(customer.name) || "Walk-in Customer",
		customerTin: text(customer.tin),
		customerAddress: address(customer.address),
		businessStyle: text(i.business_style),
		terms: text(i.terms),
		oscaPwdIdNo: text(i.osca_pwd_id_no),
		cardholderSignature: text(i.cardholder_signature),
		transactionDate: text(i.transaction_date),
		dueDate: text(i.due_date),
		salesType: i.sales_type || "credit",
		paymentRecorded: amount(i.amount_paid) > 0,
		amountPaid: amount(i.amount_paid),
		lineItems: source.lines.map(line => ({
			unit: text(line.unit),
			description: text(line.description),
			quantity: amount(line.quantity),
			unitPrice: amount(line.unit_price),
			amount: amount(line.net_amount),
		})),
		description: source.lines.map(line => text(line.description)).join("; "),
		quantity: 1,
		unitPrice: amount(i.net_amount),
		grossAmount:
			amount(i.gross_amount) +
			source.lines.reduce(
				(sum, line) => sum + (line.vat_inclusive === false ? amount(line.output_vat_amount) : 0),
				0
			),
		discountAmount: amount(i.discount_amount),
		vatableSales: amount(i.vatable_amount),
		vatExemptSales: amount(i.vat_exempt_amount),
		vatZeroRatedSales: amount(i.zero_rated_amount),
		outputVat: amount(i.output_vat_amount),
		netAmount: amount(i.net_amount),
		scPwdDiscount: amount(i.sc_pwd_discount),
		withholdingTax: amount(i.withholding_tax),
		additionalVat: amount(i.additional_vat) + amount(i.output_vat_amount),
		totalAmountDue: Math.max(
			amount(i.net_amount) -
				amount(i.sc_pwd_discount) -
				amount(i.withholding_tax) +
				amount(i.additional_vat),
			0
		),
	}
	if (!isPayment) return { version: 1, receipt, template }
	const payment = source.payment
	if (!payment || (kind === "refund-receipt") !== (payment.status === "refund"))
		throw new Error("DOCUMENT_PAYMENT_KIND_INVALID")
	const value = addMoney(payment.amount, "0")
	const absolute = value.replace(/^-/, "")
	let meta: Row = {}
	if (text(payment.ewallet_provider).startsWith("{")) {
		try {
			meta = JSON.parse(payment.ewallet_provider)
		} catch {}
	}
	const balanceAfter = addMoney(i.balance_due, "0"),
		balanceBefore = addMoney(balanceAfter, value)
	const record = {
		id: Number(payment.id),
		amount: value,
		amountTendered: String(meta.amountTendered || value),
		change:
			payment.payment_method === "cash" && kind === "payment-receipt"
				? addMoney(meta.amountTendered || value, `-${value}`)
				: "0.00",
		balanceBefore,
		balanceAfter,
		invoiceTotal: String(i.net_amount),
		referenceNo: payment.reference_no || null,
		method: String(meta.tenderType || payment.payment_method),
	}
	receipt.paymentDetails = {
		kind: kind === "refund-receipt" ? "refund" : "payment",
		invoiceReference: invoiceNo,
		method: record.method,
		reference: record.referenceNo || "",
		amountApplied: Number(record.amount),
		amountTendered: Number(record.amountTendered),
		change: Math.max(Number(record.change), 0),
		balanceBefore: Number(balanceBefore),
		balanceAfter: Number(balanceAfter),
	}
	receipt.documentNo = paymentCode(Number(payment.id), new Date(payment.received_at))
	receipt.isDraft = false
	receipt.transactionDate = text(payment.received_at)
	receipt.paymentRecorded = true
	receipt.description = `Payment for ${invoiceNo}`
	receipt.lineItems = [
		{
			unit: "payment",
			description: receipt.description,
			quantity: 1,
			unitPrice: Number(absolute),
			amount: Number(absolute),
		},
	]
	receipt.grossAmount = Number(absolute)
	receipt.netAmount = Number(absolute)
	receipt.totalAmountDue = Number(absolute)
	receipt.amountPaid = Number(absolute)
	receipt.discountAmount = 0
	receipt.outputVat = 0
	receipt.vatableSales = 0
	receipt.scPwdDiscount = 0
	receipt.withholdingTax = 0
	receipt.additionalVat = 0
	receipt.salesType = payment.payment_method === "cash" ? "cash" : "credit"
	template.footerHtml = [
		kind === "refund-receipt"
			? "REFUND: this document reverses a collection; the original payment receipt is retained."
			: "Receipt for this payment only; it does not replace the invoice.",
		Number(balanceAfter) > 0 ? "Invoice remains partially unpaid." : "Invoice balance settled.",
		template.footerHtml,
	]
		.filter(Boolean)
		.join("\n")
		.slice(0, 4000)
	return { version: 1, receipt, template, payment: record }
}
