import { BadRequestException } from "@nestjs/common"
import { createHash } from "node:crypto"

import { seriesBranchCode } from "@repo/contracts/bir-functional"
import { calculateRecordedInvoiceSummary } from "@repo/contracts/invoice-calculation"
import { PRODUCT_IDENTITY, PRODUCT_VERSION_LABEL } from "@repo/contracts/product-identity"
import {
	DEFAULT_RECEIPT_TEMPLATE,
	deriveRecordedNonVatSalesBreakdown,
	fiveDigitTinBranch,
	isVatAndPercentageTaxExemptSale,
	officialInvoiceTemplateType,
	receiptTypeTitle,
	registeredSellerTin,
	resolveStoredReceiptType,
	sanitizeReceiptTemplate,
	type ReceiptPreviewData,
	type ReceiptTaxTreatment,
} from "@repo/contracts/receipt-template"

import { draftHoldsNoNumber, recordedInvoiceNo } from "@/utils/draft-invoice-number"

import { paymentCode } from "../v1/payments/payment-code"
import type {
	ArchivedInvoiceEisPostingFacts,
	ArchivedInvoiceEisSource,
	DocumentKind,
	DocumentSnapshot,
	InvoicePostingCostLine,
} from "./archive-types"
import { approvedSeriesRange, printedSeriesPrefix } from "./issuing-series"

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
	/** The one series that numbered this invoice, or will number this draft. */
	series?: Row | null
	discounts?: Row[]
	/** Legacy joined directory metadata; saved snapshots do not classify from it. */
	taxTypes?: string[]
	payment?: Row | null
	postingCostLines?: InvoicePostingCostLine[]
	eisPostingFacts?: ArchivedInvoiceEisPostingFacts
}

/** Caller supplies rows read in the source transaction, never presentation codes or current user scope. */
export function captureArchiveSourceIdentity(
	source: SnapshotSource,
	kind: DocumentKind
): NonNullable<DocumentSnapshot["sourceIdentity"]> {
	const invoice = source.invoice,
		companyId = invoice.company_id,
		invoiceId = invoice.id
	const branchId = invoice.branch_id ?? null
	if (
		typeof companyId !== "string" ||
		!companyId.trim() ||
		source.company.id !== companyId ||
		!Number.isSafeInteger(invoiceId) ||
		invoiceId <= 0 ||
		(branchId !== null && (!Number.isSafeInteger(branchId) || branchId <= 0))
	)
		throw new Error("DOCUMENT_SOURCE_IDENTITY_INVALID")
	if (
		branchId === null
			? Boolean(source.branch)
			: !source.branch || source.branch.id !== branchId || source.branch.company_id !== companyId
	)
		throw new Error("DOCUMENT_SOURCE_BRANCH_IDENTITY_INVALID")
	const paymentId = kind === "invoice" ? null : source.payment?.id
	if (
		kind !== "invoice" &&
		(!Number.isSafeInteger(paymentId) ||
			paymentId <= 0 ||
			source.payment?.sales_invoice_id !== invoiceId)
	)
		throw new Error("DOCUMENT_SOURCE_PAYMENT_IDENTITY_INVALID")
	return { companyId, invoiceId, branchId, paymentId }
}
const text = (value: unknown) => (typeof value === "string" ? value : "")

/** Read once at issuance, keeping rendering defaults and numeric casts out of reporting totals. */
export function buildArchivedInvoiceEisSource(
	source: SnapshotSource,
	snapshot: DocumentSnapshot,
	posting: ArchivedInvoiceEisPostingFacts
): ArchivedInvoiceEisSource | undefined {
	const { sourceIdentity, receipt } = snapshot
	if (!sourceIdentity || receipt.isElectronicInvoice !== true || receipt.isDraft !== false)
		return undefined
	const { invoice, company, branch, customer } = source
	const branchPermit = text(branch?.permit_to_use_no).trim()
	const ptuNo =
		sourceIdentity.branchId !== null && branch?.is_head_office !== true
			? branchPermit
			: text(receipt.ptuNo).trim() || branchPermit
	return {
		version: 1,
		profile: "issued-invoice-sales-reporting-v1",
		invoice: {
			id: sourceIdentity.invoiceId,
			companyId: sourceIdentity.companyId,
			documentNo: receipt.documentNo,
			documentType: text(invoice.document_type),
			transactionDate: receipt.transactionDate,
			sellerVatRegistrationType: text(invoice.seller_vat_registration_type),
			netAmount: posting.netAmount,
			outputVatAmount: posting.outputVatAmount,
			vatableAmount: posting.vatableAmount,
			vatExemptAmount: posting.vatExemptAmount,
			zeroRatedAmount: posting.zeroRatedAmount,
			withholdingTax: posting.withholdingTax,
			...(posting.vatOnLocalSales && { vatOnLocalSales: { ...posting.vatOnLocalSales } }),
			...(posting.withholdingTaxAllocation && {
				withholdingTaxAllocation: { ...posting.withholdingTaxAllocation },
			}),
		},
		seller: {
			tin: text(receipt.sellerTin),
			branchCode: text(receipt.sellerBranchCode),
			registeredName: text(receipt.sellerRegisteredName),
			businessName: text(receipt.sellerTradeName),
			email: text(branch?.contact_email).trim() || text(company.registered_email).trim(),
			address: text(receipt.sellerAddress),
			ptuNo,
			eInvoicePermitNo: text(company.e_invoice_permit_no),
		},
		buyer: {
			// The BIR sales data needs a name; the printed invoice leaves it blank.
			name: receipt.customerName || "Walk-in Customer",
			businessName: text(customer?.business_name).trim() || text(customer?.trade_name).trim(),
			tin: text(receipt.customerTin),
			email: text(invoice.buyer_email).trim() || text(customer?.email).trim(),
			address: text(receipt.customerAddress),
		},
		lines: posting.lines.map(line => ({
			lineNo: line.lineNo,
			eisItemName: line.eisItemName,
			description: line.description,
			unit: line.unit,
			quantity: line.quantity,
			taxType: line.taxType,
			revenueAmount: line.revenueAmount,
			outputVatAmount: line.outputVatAmount,
			...(line.localSalesVatAmount !== undefined && {
				localSalesVatAmount: line.localSalesVatAmount,
			}),
			eisNetBase: line.eisNetBase,
			eisNetDiscount: line.eisNetDiscount,
			eisStatutoryDiscountAmount: line.eisStatutoryDiscountAmount,
			eisDiscountCategory: line.eisDiscountCategory,
			eisTaxSales: line.eisTaxSales,
		})),
	}
}

function savedReceiptTitle(payment: Row | null | undefined, templateTitle: unknown) {
	let stored: unknown
	const raw = payment?.ewallet_provider
	if (typeof raw === "string" && raw.trim().startsWith("{")) {
		try {
			stored = JSON.parse(raw).receiptType
		} catch {
			stored = undefined
		}
	}
	return receiptTypeTitle(resolveStoredReceiptType(stored, text(templateTitle)))
}
const amount = (value: unknown) => Number(value || 0)
function savedLineTaxType(value: unknown): Exclude<ReceiptTaxTreatment, "mixed"> | null {
	return typeof value === "string" &&
		["vatable", "vat_exempt", "zero_rated", "non_vat", "out_of_scope"].includes(value)
		? (value as Exclude<ReceiptTaxTreatment, "mixed">)
		: null
}
function savedTaxTreatment(
	source: SnapshotSource,
	registration: string
): ReceiptPreviewData["taxTreatment"] {
	const invoice = source.invoice
	const buckets = [
		{
			treatment: "vatable" as const,
			value: Math.max(amount(invoice.vatable_amount), amount(invoice.output_vat_amount)),
		},
		{ treatment: "zero_rated" as const, value: amount(invoice.zero_rated_amount) },
		{ treatment: "vat_exempt" as const, value: amount(invoice.vat_exempt_amount) },
	].filter(bucket => bucket.value > 0)
	if (buckets.length > 1) return "mixed"
	const lineTreatments = source.lines.map(line => savedLineTaxType(line.tax_type))
	const types = [
		...new Set(
			lineTreatments.filter((type): type is Exclude<ReceiptTaxTreatment, "mixed"> => type !== null)
		),
	]
	const allLinesResolved = lineTreatments.length > 0 && lineTreatments.every(Boolean)
	if (allLinesResolved && types.length > 1) return "mixed"
	const recorded = buckets[0]?.treatment
	if (recorded === "vatable" || recorded === "zero_rated") return recorded
	if (registration === "non_vat" && lineTreatments.some(type => type === null)) return "non_vat"
	if (
		allLinesResolved &&
		(!recorded || types.every(type => ["vat_exempt", "non_vat", "out_of_scope"].includes(type)))
	)
		return types.length === 1 ? types[0] : "mixed"
	if (recorded === "vat_exempt") return registration === "non_vat" ? "non_vat" : "vat_exempt"
	return registration === "non_vat" ? "non_vat" : undefined
}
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

/** Resolve only new capture facts; archived snapshots are rendered without rebuilding them. */
export function invoiceSellerLocation(invoice: Row, company: Row, branch: Row) {
	const branchAddress = address(branch.address).trim()
	const explicitSeries = text(branch.series_code).trim()
	const legacyCode = text(branch.code).trim()
	const legacyTinCode =
		!("tin_branch_suffix" in branch) && !("series_code" in branch) && /^\d{5}$/.test(legacyCode)
			? legacyCode
			: ""
	const savedSeries = text(invoice.series_branch_code).trim()
	const hasBranch = Object.keys(branch).length > 0
	const headOffice =
		branch.is_head_office === true ||
		explicitSeries === "000" ||
		(legacyTinCode !== "" && seriesBranchCode(legacyTinCode) === "000") ||
		(!invoice.branch_id &&
			!hasBranch &&
			(!savedSeries || savedSeries === "000" || savedSeries === "00000"))
	const savedSuffix = text(branch.tin_branch_suffix).trim()
	const registeredSuffix = /^\d{3,5}$/.test(savedSuffix)
		? savedSuffix.padStart(5, "0")
		: savedSuffix || legacyTinCode
	if (invoice.record_origin === "historical") {
		// Historical source invoices are not issued or archived here. Do not require
		// today's branch setup for their original-record presentation.
		return {
			sellerAddress: branchAddress || address(company.business_address),
			sellerBranchCode: fiveDigitTinBranch(registeredSuffix || company.branch_code),
		}
	}
	if (!headOffice && (!hasBranch || !branchAddress.trim()))
		throw new BadRequestException(
			"The selected issuing branch needs a registered address in Settings before an invoice can be saved or issued."
		)
	if (!headOffice && !/^\d{5}$/.test(registeredSuffix))
		throw new BadRequestException(
			"The selected issuing branch needs its registered five-digit TIN branch suffix in Settings before an invoice can be saved or issued."
		)
	return {
		sellerAddress: branchAddress || address(company.business_address),
		sellerBranchCode: /^\d{5}$/.test(registeredSuffix)
			? registeredSuffix
			: fiveDigitTinBranch(company.branch_code),
	}
}

/** The number printed on the invoice. A draft without a number prints none; posting gives it one. */
export function snapshotInvoiceNo(i: Row) {
	if (i.status !== "draft")
		return text(i.invoice_no) || text(i.receipt_no) || text(i.transaction_no)
	return draftHoldsNoNumber({
		status: "draft",
		recordOrigin: text(i.record_origin),
		manualSerial: text(i.manual_serial),
		transactionNo: text(i.transaction_no),
	})
		? ""
		: recordedInvoiceNo(text(i.invoice_no), text(i.receipt_no))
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
	let postingCosts: DocumentSnapshot["postingCosts"]
	if (!isPayment && source.postingCostLines) {
		const journalEntryId = Number(i.canonical_journal_entry_id)
		if (!Number.isSafeInteger(journalEntryId) || journalEntryId <= 0)
			throw new Error("DOCUMENT_POSTING_COST_JOURNAL_INVALID")
		const seen = new Set<number>()
		const lines = source.postingCostLines.map(cost => {
			const matches = source.lines.filter(line => Number(line.line_no) === cost.lineNo)
			const line = matches[0]
			if (
				!line ||
				matches.length !== 1 ||
				!Number.isSafeInteger(Number(line?.id)) ||
				Number(line?.id) <= 0 ||
				seen.has(cost.lineNo) ||
				!/^\d+\.\d{4}$/.test(cost.quantity) ||
				Number(cost.quantity) <= 0 ||
				Number(line.quantity) !== Number(cost.quantity) ||
				!/^\d+\.\d{2}$/.test(cost.costAmount) ||
				(Number(cost.costAmount) > 0 &&
					(!Number.isSafeInteger(cost.inventoryAccountId) ||
						Number(cost.inventoryAccountId) <= 0 ||
						!Number.isSafeInteger(cost.cogsAccountId) ||
						Number(cost.cogsAccountId) <= 0 ||
						!cost.inventoryAccountCode?.trim() ||
						!cost.cogsAccountCode?.trim()))
			)
				throw new Error("DOCUMENT_POSTING_COST_LINE_INVALID")
			seen.add(cost.lineNo)
			return { ...cost, invoiceLineId: Number(line.id) }
		})
		if (lines.length !== source.lines.length)
			throw new Error("DOCUMENT_POSTING_COST_LINES_INCOMPLETE")
		postingCosts = {
			protocol: "invoice-posting-cost-v1",
			companyId: String(i.company_id),
			invoiceId: Number(i.id),
			journalEntryId,
			lines,
		}
	}
	const sellerLocation = isPayment
		? {
				sellerAddress: address(c.business_address),
				sellerBranchCode: fiveDigitTinBranch(
					branch.tin_branch_suffix || branch.code || c.branch_code
				),
			}
		: invoiceSellerLocation(i, c, branch)
	const savedRegistration = ["vat", "non_vat", "unconfigured"].includes(
		i.seller_vat_registration_type
	)
		? i.seller_vat_registration_type
		: undefined
	const registration =
		savedRegistration ??
		(i.record_origin === "historical" ? "unconfigured" : c.business_tax_regime || "unconfigured")
	// This classification belongs to the issued transaction, not today's company
	// configuration or joined tax directory. Keep it through later receipt resets.
	const vatAndPercentageTaxExempt = isVatAndPercentageTaxExemptSale({
		sellerVatRegistrationType: savedRegistration,
		lines: source.lines.map(line => ({
			taxType: line.tax_type,
			vatAmount: line.output_vat_amount,
		})),
		vatableSales: i.vatable_amount,
		vatAmount: i.output_vat_amount,
		zeroRatedSales: i.zero_rated_amount,
	})
	const nonVatBreakdown = deriveRecordedNonVatSalesBreakdown({
		sellerVatRegistrationType: savedRegistration,
		lines: source.lines.map(line => ({
			taxType: line.tax_type,
			netAmount: line.net_amount,
			vatAmount: line.output_vat_amount,
		})),
		netAmount: i.net_amount,
		vatableSales: i.vatable_amount,
		vatAmount: i.output_vat_amount,
		zeroRatedSales: i.zero_rated_amount,
	})
	const invoiceNo = snapshotInvoiceNo(i)
	const template = sanitizeReceiptTemplate({
		...DEFAULT_RECEIPT_TEMPLATE,
		templateType: isPayment
			? "payment_receipt"
			: officialInvoiceTemplateType({
					sellerVatRegistrationType: registration,
					lines: source.lines.map(line => ({ taxType: line.tax_type })),
				}),
		invoiceNumberDigits: c.invoice_number_digits || 8,
		brandName: text(c.trade_name) || text(c.legal_name) || text(saved.brand_name),
		brandSubtitle: text(saved.brand_subtitle),
		logoUrl: text(saved.logo_url) || text(c.logo_url),
		logoAlt: text(saved.logo_alt),
		sellerRegisteredName: text(c.legal_name) || text(saved.seller_registered_name),
		sellerTin: isPayment
			? text(c.tin)
			: registeredSellerTin(text(c.tin), sellerLocation.sellerBranchCode),
		sellerAddress: sellerLocation.sellerAddress,
		documentTitle: isPayment
			? kind === "refund-receipt"
				? "Refund Receipt"
				: savedReceiptTitle(source.payment, saved.document_title)
			: i.document_type === "service_invoice"
				? "Service Invoice"
				: i.document_type === "commercial_invoice"
					? "Commercial Invoice"
					: "Sales Invoice",
		accentColor: text(saved.accent_color) || DEFAULT_RECEIPT_TEMPLATE.accentColor,
		footerHtml: text(saved.footer_html),
		showVatBreakdown: !isPayment && saved.show_vat_breakdown !== false,
		showDraftBadge: true,
		sellerVatRegistrationType: registration,
	})
	// Recorded net already includes line VAT and discounts; deduct only CWT once.
	const totalAmountDueCents = cents(i.net_amount) - cents(i.withholding_tax ?? "0")
	const recordedSummary = calculateRecordedInvoiceSummary({
		lines: source.lines.map(line => ({
			quantity: line.quantity,
			unitPrice: line.unit_price,
			discountAmount: line.discount_amount ?? "0",
			taxType: line.tax_type,
			vatInclusive: line.vat_inclusive,
			recordedVatAmount: line.output_vat_amount,
		})),
		netAmount: i.net_amount,
		withholdingTax: i.withholding_tax,
		sellerIsNonVat: savedRegistration === "non_vat",
		statutoryDiscountAmount: i.sc_pwd_discount,
		statutoryDiscountVerified: Boolean(text(i.osca_pwd_id_no).trim()),
		statutoryDiscountBreakdown: i.statutory_discount_breakdown,
	})
	const isElectronicInvoice =
		!isPayment && i.record_origin !== "historical" && !text(i.manual_serial).trim()
	const localVat = isElectronicInvoice ? source.eisPostingFacts?.vatOnLocalSales : undefined
	const localVatByLine = new Map(
		localVat
			? source.eisPostingFacts?.lines.map(line => [line.lineNo, line.localSalesVatAmount])
			: []
	)
	const generatedByCurrentSoftware = isPayment || isElectronicInvoice
	const receipt: ReceiptPreviewData = {
		...recordedSummary,
		...(localVat && { vatOnLocalSales: { ...localVat }, calculationComplete: true }),
		companyId: i.company_id,
		isElectronicInvoice,
		...(generatedByCurrentSoftware ? { softwareIdentity: PRODUCT_IDENTITY } : {}),
		documentNo: invoiceNo,
		offlineReference: text(i.offline_reference) || null,
		offlineCreatedAt: i.offline_created_at ? new Date(i.offline_created_at).toISOString() : null,
		// Payment titles are normalized to a receipt type; a refund keeps its own name.
		documentLabel: kind === "refund-receipt" ? "Refund Receipt" : template.documentTitle,
		isDraft: i.status === "draft",
		documentStatus: text(i.status),
		sellerRegisteredName: template.sellerRegisteredName,
		sellerTradeName: template.brandName,
		sellerTin: template.sellerTin,
		sellerAddress: template.sellerAddress,
		sellerVatRegistrationType: template.sellerVatRegistrationType,
		vatAndPercentageTaxExempt,
		taxTreatment: savedTaxTreatment(source, registration),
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
		sellerBranchCode: sellerLocation.sellerBranchCode,
		terminalId: String(i.terminal_id || ""),
		terminalCode: text(terminal.terminal_code),
		min: text(terminal.machine_identification_no),
		serialNo: text(terminal.serial_no),
		ptuNo: text(series.ptu_no) || text(c.ptu_accreditation_no),
		sellerSoftwareVersion: generatedByCurrentSoftware
			? PRODUCT_VERSION_LABEL
			: text(provider.software_version) || text(c.software_version),
		posSupplierName: text(provider.pos_supplier_name) || text(c.pos_supplier_name),
		posSupplierTin: text(provider.pos_supplier_tin) || text(c.pos_supplier_tin),
		posSupplierAddress: address(provider.pos_supplier_address) || address(c.pos_supplier_address),
		posSupplierAccreditationNo:
			text(provider.pos_supplier_accreditation_no) || text(c.pos_supplier_accreditation_no),
		posSupplierAccreditationIssuedAt: text(provider.pos_supplier_accreditation_issued_at),
		posSupplierAccreditationValidUntil: text(provider.pos_supplier_accreditation_valid_until),
		atpNo: text(series.atp_no),
		atpIssuedAt: text(series.atp_issued_at),
		atpValidUntil: text(series.atp_valid_until),
		looseLeafPermitNo: text(series.loose_leaf_permit_no),
		looseLeafPermitIssuedAt: text(series.loose_leaf_permit_issued_at),
		looseLeafPermitValidUntil: text(series.loose_leaf_permit_valid_until),
		// RON-421: the preview's e-invoice permit. A payment receipt does not print it.
		...(isPayment
			? {}
			: {
					eInvoicePermitNo: text(c.e_invoice_permit_no),
					eInvoicePermitIssuedAt: text(c.e_invoice_permit_issued_at),
					eInvoicePermitValidUntil: text(c.e_invoice_permit_valid_until),
				}),
		dateIssued: text(series.date_issued),
		approvedInclusiveSeries:
			series.start_no !== null && series.start_no !== undefined
				? approvedSeriesRange(
						{ startNo: Number(series.start_no), endNo: Number(series.end_no) },
						{
							number: invoiceNo,
							digits: c.invoice_number_digits,
							prefix: printedSeriesPrefix(series),
						}
					)
				: "",
		customerName: text(customer.name),
		customerTin: text(customer.tin),
		customerAddress: address(customer.address),
		businessStyle: text(i.business_style),
		terms: text(i.terms),
		oscaPwdIdNo: text(i.osca_pwd_id_no),
		beneficiaryIdType: i.beneficiary_id_type ?? null,
		beneficiaryIdNo: text(i.beneficiary_id_no),
		groupDiscountAllocation: i.group_discount_allocation ?? null,
		statutoryDiscountBreakdown: Array.isArray(i.statutory_discount_breakdown)
			? JSON.parse(JSON.stringify(i.statutory_discount_breakdown))
			: null,
		cardholderSignature: text(i.cardholder_signature),
		transactionDate: text(i.transaction_date),
		dueDate: text(i.due_date),
		salesType: i.sales_type || "credit",
		paymentRecorded: amount(i.amount_paid) > 0,
		amountPaid: amount(i.amount_paid),
		lineItems: source.lines.map(line => {
			const localSalesVatAmount = localVatByLine.get(Number(line.line_no))
			return {
				taxType: savedLineTaxType(line.tax_type),
				unit: text(line.unit),
				description: text(line.description),
				quantity: amount(line.quantity),
				unitPrice: amount(line.unit_price),
				amount: amount(line.net_amount),
				discountAmount:
					line.discount_amount === null || line.discount_amount === undefined
						? undefined
						: amount(line.discount_amount),
				vatAmount:
					line.output_vat_amount === null || line.output_vat_amount === undefined
						? undefined
						: amount(line.output_vat_amount),
				vatInclusive: typeof line.vat_inclusive === "boolean" ? line.vat_inclusive : undefined,
				...(localSalesVatAmount !== undefined && { localSalesVatAmount }),
			}
		}),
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
		nonVatSales: nonVatBreakdown ? amount(nonVatBreakdown.nonVatSales) : undefined,
		exemptSales: nonVatBreakdown ? amount(nonVatBreakdown.exemptSales) : undefined,
		vatZeroRatedSales: amount(i.zero_rated_amount),
		outputVat: amount(i.output_vat_amount),
		netAmount: amount(i.net_amount),
		scPwdDiscount: amount(i.sc_pwd_discount),
		withholdingTax: amount(i.withholding_tax),
		additionalVat: amount(i.additional_vat) + amount(i.output_vat_amount),
		totalAmountDue: Number(totalAmountDueCents > 0n ? totalAmountDueCents : 0n) / 100,
	}
	if (!isPayment)
		return { version: 1, receipt, template, ...(postingCosts ? { postingCosts } : {}) }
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
			taxType: null,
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
