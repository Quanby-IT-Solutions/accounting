import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { createHash, randomUUID } from "node:crypto"
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm"

import {
	calculateInvoiceAmounts,
	invoiceMoney,
	parseInvoiceMoneyCents,
} from "@repo/contracts/invoice-calculation"
import {
	cleanReceiptHtml,
	formatInvoiceNumber,
	isValidInvoiceNumberDigits,
	normalizeInvoiceNumberDigits,
	RECEIPT_TEMPLATE_ACCENT_COLOR,
	sanitizeReceiptLogoUrl,
	type ReceiptTaxTreatment,
	type SellerVatRegistrationType,
} from "@repo/contracts/receipt-template"
import { createDBClient } from "@repo/db/client"
import {
	auditLogs,
	branches,
	chartOfAccounts,
	companies,
	customers,
	documentSeries,
	journalBatches,
	looseleafSourceDocuments,
	posTerminals,
	productsServices,
	receiptTemplates,
	salesDiscounts,
	salesInvoiceLines,
	salesInvoices,
	salesPayments,
	taxConfigurations,
	users,
} from "@repo/db/schema"

import { publicCompanyTin } from "@/common/company/company-identity"
import {
	parsePhilippineBusinessDate,
	philippineDateOnly,
} from "@/common/dates/philippine-business-date"
import { loadSystemProviderProfile } from "@/common/provider/system-provider-profile"
import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"
import { requireLiveCompanyProfile } from "@/common/security/company-readiness"
import { loadSetupCompletionState } from "@/common/security/setup-completion"
import { homeCompanyForWorkspace, workspaceUser } from "@/common/security/workspace-user"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"
import { DocumentArchiveService } from "@/modules/document-archive/document-archive.service"
import { CanonicalPostingService } from "@/modules/v1/accounting-engine/canonical-posting.service"
import { PaymentsService } from "@/modules/v1/payments/payments.service"
import { writeOfflineReceipt } from "@/modules/v1/workspace-data/offline-receipts"

import { computeHistoricalInvoiceTotals, historicalInvoiceFacts } from "./historical-invoice.rules"
import { shouldAutoPostCashSale, type CreateInvoiceOptions } from "./invoice-create-options"

type SalesInvoiceOutput = V1Outputs["salesInvoices"]["list"][number]
type SalesInvoiceListInput = NonNullable<V1Inputs["salesInvoices"]["list"]>
type SalesInvoiceCreateInput = V1Inputs["salesInvoices"]["create"]
type SalesInvoiceUpdateInput = V1Inputs["salesInvoices"]["update"]
type SalesPaymentInput = V1Inputs["salesInvoices"]["recordPayment"]
type SalesInvoicePrintInput = V1Inputs["salesInvoices"]["recordPrint"]
type QlegalPlatformFeeInput = V1Inputs["salesInvoices"]["recordQlegalPlatformFee"]
type QlegalSalesInvoiceInput = V1Inputs["salesInvoices"]["recordQlegalSalesInvoice"]
type ReceiptTemplateInput = V1Inputs["salesInvoices"]["updateTemplate"]
type ReceiptTemplateType = NonNullable<ReceiptTemplateInput["templateType"]>
type SalesInvoiceStatus = SalesInvoiceOutput["status"]

type SalesInvoiceRow = typeof salesInvoices.$inferSelect
type SalesInvoiceLineRow = typeof salesInvoiceLines.$inferSelect
type SalesPaymentRow = typeof salesPayments.$inferSelect
type ReceiptTemplateRow = typeof receiptTemplates.$inferSelect
type CompanyRow = typeof companies.$inferSelect

type ComputedLine = {
	lineNo: number
	productServiceId: number | null
	unit: string
	description: string
	quantity: string
	unitPrice: string
	discountAmount: string
	taxConfigId: number | null
	taxType: Exclude<ReceiptTaxTreatment, "mixed"> | null
	vatInclusive: boolean
	vatAmount: string
	netAmount: string
	grossAmount: string
	cogsAmount: string
	revenueAmount: string
	outputVatAmount: string
	inventoryReduction: string
	salesAccountId: number | null
	inventoryAccountId: number | null
	cogsAccountId: number | null
	productType: "product" | "service" | "fee" | null
}

type ComputedTotals = {
	sellerVatRegistrationType: SellerVatRegistrationType
	grossAmount: string
	discountAmount: string
	vatableAmount: string
	vatExemptAmount: string
	zeroRatedAmount: string
	outputVatAmount: string
	netAmount: string
	statutoryDiscountAmount?: string
	lines: ComputedLine[]
}

type AccountAggregate = {
	accountId: number
	debit: number
	credit: number
}

type DocumentSeriesRow = {
	id: number
	documentType: string
	prefix: string
	startNo: number
	nextNo: number | string
	endNo: number | string
	invoiceNumberDigits?: number
	isActive: boolean
}

const DEFAULT_QUANBY_COMPANY_ID = "quanby-company-demo"
const QUANBY_CUSTOMER_NO = "QUANBY"
const QUANBY_PLATFORM_FEE_SKU = "QUANBY-PLATFORM-FEE"
const QUANBY_TRANSACTION_PREFIX = "QUANBY"
const QLEGAL_SALES_INVOICE_PREFIX = "QLEGAL-SI"

function toDateInput(value?: string | null) {
	if (!value || value.trim().length === 0) return null
	const date = new Date(value)
	return Number.isNaN(date.getTime()) ? null : date
}

function toDateOnly(value: Date | null | undefined) {
	return value ? philippineDateOnly(value) : null
}

function companyVatRegistrationType(company: CompanyRow): SellerVatRegistrationType {
	return company.businessTaxRegime === "vat" || company.businessTaxRegime === "non_vat"
		? company.businessTaxRegime
		: "unconfigured"
}

function savedInvoiceTaxTreatment(
	invoice: SalesInvoiceOutput,
	taxes: Array<{ id: number; taxType: Exclude<ReceiptTaxTreatment, "mixed"> }>,
	sellerRegistration: SellerVatRegistrationType
): ReceiptTaxTreatment | undefined {
	const recordedBuckets = [
		{
			treatment: "vatable" as const,
			amount: Math.max(toNumber(invoice.vatableAmount), toNumber(invoice.outputVatAmount)),
		},
		{ treatment: "zero_rated" as const, amount: toNumber(invoice.zeroRatedAmount) },
		{ treatment: "vat_exempt" as const, amount: toNumber(invoice.vatExemptAmount) },
	].filter(bucket => bucket.amount > 0)
	// Recorded taxable/zero-rated amounts take precedence over a configuration
	// that may have been edited since the invoice was issued.
	if (recordedBuckets.length > 1) return "mixed"
	const recorded = recordedBuckets[0]?.treatment
	if (recorded === "vatable" || recorded === "zero_rated") return recorded
	if (sellerRegistration === "non_vat" && invoice.lineItems.some(line => !line.taxType))
		return "non_vat"
	const taxById = new Map(taxes.map(tax => [tax.id, tax.taxType]))
	const lineTreatments = invoice.lineItems.map(
		line => line.taxType ?? (line.taxConfigId ? taxById.get(line.taxConfigId) : undefined)
	)
	const configured = [...new Set(lineTreatments.filter(treatment => treatment !== undefined))]
	const allLinesResolved = lineTreatments.length > 0 && lineTreatments.every(Boolean)
	if (
		allLinesResolved &&
		(!recorded ||
			configured.every(treatment => ["vat_exempt", "non_vat", "out_of_scope"].includes(treatment)))
	) {
		return configured.length === 1 ? configured[0] : "mixed"
	}
	if (recorded === "vat_exempt") return sellerRegistration === "non_vat" ? "non_vat" : "vat_exempt"
	return undefined
}

function toTimestamp(value: Date | null | undefined) {
	return value ? value.toISOString() : new Date(0).toISOString()
}

function toNumber(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	return Number.isFinite(parsed) ? parsed : 0
}

function toNumericString(value: string | number | null | undefined) {
	return typeof value === "string" ? value : String(value ?? "0")
}

function round2(value: number) {
	return Math.round((value + Number.EPSILON) * 100) / 100
}

function allowedProductTypesForScope(scope: string) {
	if (scope === "goods_only") return ["product"]
	if (scope === "services_only") return ["service", "fee"]
	return ["product", "service", "fee"]
}

function rowsFromExecuteResult<T>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result) {
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	}
	return []
}

function primaryDocumentNo(receiptNo: string, invoiceNo: string | null) {
	return invoiceNo?.trim() || receiptNo
}

function documentLabelForType(documentType: string) {
	if (documentType === "invoice") return "Invoice"
	if (documentType === "service_invoice") return "Service Invoice"
	return "Sales Invoice"
}

function normalizedInvoiceDocumentType(documentType: string | null | undefined) {
	return documentType === "service_invoice" ? "service_invoice" : "sales_invoice"
}

function formatNewInvoiceNumber(serial: number, digits: number) {
	try {
		return formatInvoiceNumber(serial, digits)
	} catch (error) {
		throw new BadRequestException((error as Error).message)
	}
}

function computeBalanceDue(total: string | number, amountPaid: string | number) {
	return Math.max(toNumber(total) - toNumber(amountPaid), 0).toFixed(2)
}

function computeTotalAmountDue(input: {
	netAmount: string | number
	outputVatAmount: string | number
	scPwdDiscount: string | number
	withholdingTax: string | number
	additionalVat: string | number
}) {
	// netAmount already includes line VAT and every line discount. Header VAT
	// and statutory discount are display metadata, never another adjustment.
	const net = parseInvoiceMoneyCents(input.netAmount)
	const withholding = parseInvoiceMoneyCents(input.withholdingTax ?? "0")
	if (net !== null && withholding !== null)
		return invoiceMoney(net > withholding ? net - withholding : 0n)
	return Math.max(toNumber(input.netAmount) - toNumber(input.withholdingTax), 0).toFixed(2)
}

function normalizedInvoiceAdjustments(
	input: { withholdingTax?: string; scPwdDiscount?: string; oscaPwdIdNo?: string },
	totals: { netAmount: string; outputVatAmount: string; statutoryDiscountAmount?: string }
) {
	const withholding = parseInvoiceMoneyCents(input.withholdingTax ?? "0")
	const sc = parseInvoiceMoneyCents(input.scPwdDiscount ?? "0")
	if (withholding === null || sc === null)
		throw new BadRequestException("Enter valid nonnegative withholding and discount amounts.")
	if (
		withholding > 0n &&
		withholding >
			parseInvoiceMoneyCents(totals.netAmount)! - parseInvoiceMoneyCents(totals.outputVatAmount)!
	)
		throw new BadRequestException(
			"Withholding tax cannot exceed the invoice amount net of VAT and discounts."
		)
	if (sc > 0n && !input.oscaPwdIdNo?.trim())
		throw new BadRequestException(
			"Verify the eligible discount beneficiary before applying a statutory discount; enter trade discounts on the line items."
		)
	return {
		withholdingTax: invoiceMoney(withholding),
		scPwdDiscount: totals.statutoryDiscountAmount ?? "0.00",
		additionalVat: "0.00",
	}
}

function assertPostingWithholding(
	invoice: Pick<SalesInvoiceRow, "withholdingTax" | "salesType">,
	totals: Pick<ComputedTotals, "netAmount" | "outputVatAmount">
) {
	const withholding = parseInvoiceMoneyCents(invoice.withholdingTax ?? "0")
	if (withholding === null)
		throw new BadRequestException(
			"Posting blocked: enter a valid nonnegative withholding-tax amount."
		)
	if (withholding === 0n) return
	const total = parseInvoiceMoneyCents(totals.netAmount)
	const vat = parseInvoiceMoneyCents(totals.outputVatAmount)
	if (total === null || vat === null || withholding > total - vat)
		throw new BadRequestException(
			"Withholding tax cannot exceed the invoice amount net of VAT and discounts."
		)
	if (invoice.salesType !== "credit")
		throw new BadRequestException(
			"Posting blocked: automatic Cash Sales collection cannot split cash and withholding tax yet. Keep this invoice as a draft until that settlement is supported; no cash receipt or tax credit has been recorded."
		)
}

function derivePaymentStatus(amountPaid: string | number, total: string | number) {
	const paid = toNumber(amountPaid)
	const grand = toNumber(total)
	if (paid <= 0.009) return "unpaid" as const
	if (paid + 0.009 >= grand) return "paid" as const
	return "partially_paid" as const
}

function derivePostingStatus(status: SalesInvoiceStatus) {
	return status === "posted" || status === "paid" || status === "partially_paid"
		? ("posted" as const)
		: ("not_posted" as const)
}

function normalizeSearch(value?: string) {
	return value?.trim().toLowerCase() ?? ""
}

function normalizeExternalReference(value: string) {
	return value
		.trim()
		.replace(/[^a-zA-Z0-9._-]+/g, "-")
		.replace(/-+/g, "-")
		.replace(/^-|-$/g, "")
		.slice(0, 160)
}

function buildQlegalTransactionNo(appointmentId: string) {
	const normalized = normalizeExternalReference(appointmentId)
	if (!normalized) {
		throw new BadRequestException("Quanby appointmentId must include letters or numbers.")
	}
	return `${QUANBY_TRANSACTION_PREFIX}-${normalized}`
}

export function buildQlegalSalesInvoiceTransactionNo(externalInvoiceId: string) {
	const normalized = normalizeExternalReference(externalInvoiceId)
	if (!normalized) {
		throw new BadRequestException("QLegal externalInvoiceId must include letters or numbers.")
	}
	return `${QLEGAL_SALES_INVOICE_PREFIX}-${normalized}`
}

const defaultReceiptTemplate = {
	templateType: "vat_invoice",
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
} as const

// Keep the historical placeholder out of rendered invoices without retaining its text.
const RETIRED_GENERATED_ADDRESS_SHA256 =
	"f653184a42eb3691f99f9dd6e9141aa0be95bda1c7b9494b787418146ac1782a"

function replaceLegacyQuanbyTemplateValue(value: string | null | undefined, fallback: string) {
	if (!value) return fallback
	if (
		createHash("sha256").update(value.trim().toLowerCase()).digest("hex") ===
		RETIRED_GENERATED_ADDRESS_SHA256
	)
		return fallback
	const legacy = new Set([
		"Quanby",
		"Quanby Solutions Inc.",
		"Quanby Solutions, Inc.",
		"Quanby logo",
		"/quanby.png",
		"/qaccounting.png",
		"000-000-000-000",
	])
	return legacy.has(value.trim()) ? fallback : value
}

const receiptTemplateDefaultsByType = {
	vat_invoice: {
		templateType: "vat_invoice",
		showVatBreakdown: true,
	},
	non_vat_invoice: {
		templateType: "non_vat_invoice",
		showVatBreakdown: false,
	},
	vat_exempt_invoice: {
		templateType: "vat_exempt_invoice",
		showVatBreakdown: false,
	},
	vat_zero_rated_invoice: {
		templateType: "vat_zero_rated_invoice",
		showVatBreakdown: false,
	},
	non_vat_mixed_invoice: {
		templateType: "non_vat_mixed_invoice",
		showVatBreakdown: false,
	},
	payment_receipt: {
		templateType: "payment_receipt",
		showVatBreakdown: false,
	},
} as const satisfies Record<
	ReceiptTemplateType,
	Pick<ReceiptTemplateInput, "templateType" | "showVatBreakdown">
>

function normalizeReceiptTemplateInput(input: ReceiptTemplateInput) {
	const templateType = input.templateType ?? "vat_invoice"
	return {
		templateType,
		brandName: input.brandName.trim().slice(0, 80) || defaultReceiptTemplate.brandName,
		brandSubtitle: input.brandSubtitle.trim().slice(0, 120),
		logoUrl: sanitizeReceiptLogoUrl(input.logoUrl).slice(0, 1000),
		logoAlt: input.logoAlt.trim().slice(0, 120),
		sellerRegisteredName: input.sellerRegisteredName.trim().slice(0, 120),
		sellerTin: publicCompanyTin(input.sellerTin).slice(0, 60),
		sellerAddress: input.sellerAddress.trim().slice(0, 300),
		documentTitle: input.documentTitle.trim().slice(0, 60) || defaultReceiptTemplate.documentTitle,
		accentColor: RECEIPT_TEMPLATE_ACCENT_COLOR,
		footerHtml:
			cleanReceiptHtml(input.footerHtml).slice(0, 4000) || defaultReceiptTemplate.footerHtml,
		showVatBreakdown: templateType === "vat_invoice" ? input.showVatBreakdown : false,
		showDraftBadge: input.showDraftBadge,
	}
}

@Injectable()
export class SalesInvoiceOfficialReceiptService {
	private readonly db = createDBClient()

	constructor(
		private readonly canonicalPosting: CanonicalPostingService,
		private readonly paymentsService: PaymentsService,
		private readonly documentArchive: DocumentArchiveService
	) {}

	async list(input: SalesInvoiceListInput, actorId: string): Promise<SalesInvoiceOutput[]> {
		const companyId = await this.resolveUserCompanyId(actorId)
		const filters = [
			eq(salesInvoices.companyId, companyId),
			input.status ? eq(salesInvoices.status, input.status) : undefined,
			input.branchId ? eq(salesInvoices.branchId, input.branchId) : undefined,
			input.terminalId ? eq(salesInvoices.terminalId, input.terminalId) : undefined,
			input.customerId ? eq(salesInvoices.customerId, input.customerId) : undefined,
		].filter(Boolean)

		const query = this.db.select().from(salesInvoices)
		const rows =
			filters.length > 0
				? await query
						.where(and(...filters))
						.orderBy(desc(salesInvoices.transactionDate), desc(salesInvoices.id))
				: await query.orderBy(desc(salesInvoices.transactionDate), desc(salesInvoices.id))

		const invoices = await this.hydrateInvoices(rows)
		const search = normalizeSearch(input.search)
		if (!search) return invoices

		return invoices.filter(invoice =>
			[
				invoice.transactionNo,
				invoice.receiptNo,
				invoice.invoiceNo ?? "",
				invoice.status,
				String(invoice.customerId ?? ""),
			]
				.join(" ")
				.toLowerCase()
				.includes(search)
		)
	}

	async get(id: number, actorId?: string): Promise<SalesInvoiceOutput> {
		const row = await this.getInvoiceRow(id)
		if (actorId) await this.assertCompany(row.companyId, actorId)
		const [invoice] = await this.hydrateInvoices([row])
		if (!invoice) throw new NotFoundException(`Sales invoice #${id} not found.`)
		return invoice
	}

	async create(
		input: SalesInvoiceCreateInput,
		options: CreateInvoiceOptions = {},
		actorId?: string
	): Promise<SalesInvoiceOutput> {
		const historical = input.recordOrigin === "historical"
		if (historical) await this.assertHistoricalActor(input.companyId, actorId)
		if (historical && options.offlineReceipt)
			throw new BadRequestException("Historical capture is not an offline system-issued invoice.")
		if (actorId) await this.assertCompany(input.companyId, actorId)
		if (
			options.offlineReceipt &&
			(!options.draftOnly ||
				options.offlineReceipt.userId !== actorId ||
				options.offlineReceipt.companyId !== input.companyId ||
				options.offlineReceipt.requestHash !== options.qlegalRequestHash)
		)
			throw new BadRequestException("Invalid offline draft context.")
		if (input.oscaPwdIdNo?.trim()) {
			if (!input.discountBeneficiaryName?.trim() || !input.discountBeneficiaryAddress?.trim()) {
				throw new BadRequestException(
					"PWD discount verification requires cardholder name and address."
				)
			}
		}
		await this.assertCreateUpdatePreconditions(input)
		if (
			historical &&
			[input.additionalVat, input.scPwdDiscount, input.withholdingTax].some(
				value => Number(value ?? 0) !== 0
			)
		)
			throw new BadRequestException(
				"Capture historical discounts and VAT in the original source line amounts; do not apply current invoice adjustments."
			)
		const totals = historical
			? computeHistoricalInvoiceTotals(input)
			: await this.computeTotals(
					input.lineItems,
					input.companyId,
					Boolean(input.oscaPwdIdNo?.trim()),
					false,
					input.additionalVat
				)
		const adjustments = normalizedInvoiceAdjustments(input, totals)
		const now = new Date()

		const created = await this.db
			.transaction(async tx => {
				if (historical) await this.assertHistoricalActor(input.companyId, actorId, tx)
				const facts = historical ? historicalInvoiceFacts(input) : null
				const documentType = normalizedInvoiceDocumentType(input.documentType)
				const documentLabel = documentLabelForType(documentType)
				let invoiceNo: string | null = facts?.originalInvoiceNo ?? null
				if (!historical) {
					const [invoiceSequence] = rowsFromExecuteResult<DocumentSeriesRow>(
						await tx.execute(sql`
					SELECT
						id,
						document_type AS "documentType",
						prefix,
						start_no AS "startNo",
						next_no AS "nextNo",
						end_no AS "endNo",
						(SELECT invoice_number_digits FROM companies WHERE companies.id = document_series.company_id) AS "invoiceNumberDigits",
						is_active AS "isActive"
					FROM document_series
					WHERE company_id = ${input.companyId}
						AND document_type IN (${documentType}, 'invoice')
						AND is_primary = true
						AND is_active = true
						AND status = 'active'
					ORDER BY CASE WHEN document_type = ${documentType} THEN 0 ELSE 1 END, created_at ASC
					LIMIT 1
					FOR UPDATE
				`)
					)
					if (!invoiceSequence) {
						throw new BadRequestException(`No active ${documentLabel} series is configured.`)
					}
					// Raw node-postgres bigint values are strings; convert before incrementing.
					const nextNo = Number(invoiceSequence.nextNo)
					if (nextNo > Number(invoiceSequence.endNo)) {
						throw new BadRequestException(`${documentLabel} series is exhausted.`)
					}
					invoiceNo = formatNewInvoiceNumber(
						nextNo,
						normalizeInvoiceNumberDigits(invoiceSequence.invoiceNumberDigits)
					)
					await tx
						.update(documentSeries)
						.set({ nextNo: nextNo + 1, updatedAt: now })
						.where(eq(documentSeries.id, invoiceSequence.id))
				}

				const [invoice] = await tx
					.insert(salesInvoices)
					.values({
						companyId: input.companyId,
						branchId: input.branchId,
						terminalId: input.terminalId,
						customerId: input.customerId,
						cashierId: input.cashierId?.trim() || null,
						receiptNo: historical ? `HIST-${randomUUID()}` : invoiceNo!,
						recordOrigin: historical ? "historical" : "system_issued",
						sourceReference: facts?.sourceReference,
						sourceCustomerName: historical ? input.sourceCustomerName?.trim() : null,
						sourceCustomerTin: historical ? input.sourceCustomerTin?.trim() || null : null,
						sourceCustomerAddress: historical ? input.sourceCustomerAddress?.trim() || null : null,
						evidenceType: facts?.evidenceType,
						historicalFactsConfirmed: facts?.historicalFactsConfirmed ?? false,
						historicalReceivableConfirmed:
							historical && input.historicalReceivableConfirmed === true,
						invoiceNo,
						documentType: input.documentType,
						transactionNo: options.transactionNo ?? `TXN-${randomUUID()}`,
						qlegalRequestHash: options.qlegalRequestHash,
						transactionDate: facts?.transactionDate ?? toDateInput(input.transactionDate) ?? now,
						dueDate:
							historical && input.dueDate !== undefined
								? parsePhilippineBusinessDate(input.dueDate, "Original due date", new Date(), true)
								: (toDateInput(input.dueDate) ?? null),
						salesType: input.salesType,
						businessStyle: input.businessStyle?.trim() || null,
						terms: input.terms?.trim() || null,
						oscaPwdIdNo: input.oscaPwdIdNo?.trim() || null,
						discountBeneficiaryName: input.discountBeneficiaryName?.trim() || null,
						discountBeneficiaryAddress: input.discountBeneficiaryAddress?.trim() || null,
						cardholderSignature: input.cardholderSignature?.trim() || null,
						status: "draft",
						notes: input.notes?.trim() || null,
						sellerVatRegistrationType: totals.sellerVatRegistrationType,
						grossAmount: totals.grossAmount,
						discountAmount: totals.discountAmount,
						vatableAmount: totals.vatableAmount,
						vatExemptAmount: totals.vatExemptAmount,
						zeroRatedAmount: totals.zeroRatedAmount,
						outputVatAmount: totals.outputVatAmount,
						netAmount: totals.netAmount,
						...adjustments,
						amountPaid: "0.00",
						balanceDue: historical ? "0.00" : computeTotalAmountDue({ ...totals, ...adjustments }),
						createdAt: now,
						updatedAt: now,
					})
					.returning()

				if (!invoice) throw new BadRequestException("Failed to create sales invoice draft.")

				await tx.insert(salesInvoiceLines).values(
					totals.lines.map(line => ({
						salesInvoiceId: invoice.id,
						lineNo: line.lineNo,
						productServiceId: line.productServiceId,
						unit: line.unit,
						description: line.description,
						quantity: line.quantity,
						unitPrice: line.unitPrice,
						grossAmount: line.grossAmount,
						discountAmount: line.discountAmount,
						taxConfigId: line.taxConfigId,
						taxType: line.taxType,
						vatInclusive: line.vatInclusive,
						outputVatAmount: line.vatAmount,
						netAmount: line.netAmount,
						createdAt: now,
						updatedAt: now,
					}))
				)

				if (options.offlineReceipt) {
					await writeOfflineReceipt(tx, options.offlineReceipt, {
						mutationId: options.offlineReceipt.mutationId,
						kind: "sales-draft",
						recordId: String(invoice.id),
						referenceNo: invoiceNo!,
						syncedAt: now.toISOString(),
					})
				}

				if (!historical)
					await this.documentArchive.captureInvoice(tx, invoice.id, "draft_created", actorId)
				return invoice
			})
			.catch(error => {
				if (error?.code === "23505" || error?.cause?.code === "23505")
					throw new ConflictException(
						"An invoice with this document number already exists for this company and document type."
					)
				throw error
			})

		// Cash sales are settled at the time of sale. Post the invoice and let the
		// payment workflow create the corresponding cash collection record.
		if (!historical && shouldAutoPostCashSale(input.salesType, options) && actorId) {
			try {
				return await this.post(created.id, actorId)
			} catch (error) {
				// The invoice already exists: return its number so retrying cannot create a duplicate.
				return {
					...(await this.get(created.id, actorId)),
					postingError:
						error instanceof BadRequestException
							? error.message
							: "Invoice saved, but posting could not finish. Review this invoice before retrying posting.",
				}
			}
		}

		return this.get(created.id, actorId)
	}

	async update(input: SalesInvoiceUpdateInput, actorId?: string): Promise<SalesInvoiceOutput> {
		const existing = await this.getInvoiceRow(input.id)
		const historical = existing.recordOrigin === "historical"
		if (input.recordOrigin && input.recordOrigin !== (existing.recordOrigin ?? "system_issued"))
			throw new BadRequestException(
				"An invoice's record origin cannot be changed. Create a separate historical record."
			)
		if (historical) {
			await this.assertHistoricalActor(existing.companyId, actorId)
			input = {
				...input,
				recordOrigin: "historical",
				originalInvoiceNo: input.originalInvoiceNo ?? existing.invoiceNo ?? undefined,
				sourceReference: input.sourceReference ?? existing.sourceReference ?? undefined,
				sourceCustomerName: input.sourceCustomerName ?? existing.sourceCustomerName ?? undefined,
				sourceCustomerTin: input.sourceCustomerTin ?? existing.sourceCustomerTin ?? undefined,
				sourceCustomerAddress:
					input.sourceCustomerAddress ?? existing.sourceCustomerAddress ?? undefined,
				evidenceType:
					input.evidenceType ??
					(existing.evidenceType as "client_ledger_extract" | "original_invoice" | undefined),
				historicalSellerVatRegistrationType:
					input.historicalSellerVatRegistrationType ??
					(existing.sellerVatRegistrationType === "vat" ||
					existing.sellerVatRegistrationType === "non_vat"
						? existing.sellerVatRegistrationType
						: undefined),
				historicalFactsConfirmed:
					input.historicalFactsConfirmed ?? existing.historicalFactsConfirmed,
			}
		}
		if (actorId) {
			await this.assertCompany(existing.companyId, actorId)
			await this.assertCompany(input.companyId, actorId)
		}
		if (existing.status !== "draft") {
			throw new BadRequestException("Only draft invoices can be edited directly.")
		}
		if (input.oscaPwdIdNo?.trim()) {
			if (!input.discountBeneficiaryName?.trim() || !input.discountBeneficiaryAddress?.trim()) {
				throw new BadRequestException(
					"PWD discount verification requires cardholder name and address."
				)
			}
		}

		await this.assertCreateUpdatePreconditions(input)
		if (
			historical &&
			[input.additionalVat, input.scPwdDiscount, input.withholdingTax].some(
				value => Number(value ?? 0) !== 0
			)
		)
			throw new BadRequestException(
				"Capture historical discounts and VAT in the original source line amounts; do not apply current invoice adjustments."
			)
		const totals = historical
			? computeHistoricalInvoiceTotals(input)
			: await this.computeTotals(
					input.lineItems,
					input.companyId,
					Boolean(input.oscaPwdIdNo?.trim()),
					false,
					input.additionalVat
				)
		const adjustments = normalizedInvoiceAdjustments(input, totals)
		const now = new Date()

		await this.db
			.transaction(async tx => {
				const [locked] = await tx
					.select()
					.from(salesInvoices)
					.where(eq(salesInvoices.id, input.id))
					.limit(1)
					.for("update")
				if (!locked) throw new NotFoundException(`Sales invoice #${input.id} not found.`)
				if (historical) {
					if (locked.companyId !== input.companyId || locked.recordOrigin !== "historical")
						throw new BadRequestException(
							"A historical record cannot move between company workspaces or origins."
						)
					await this.assertHistoricalActor(locked.companyId, actorId, tx)
				}
				if (locked.status !== "draft")
					throw new BadRequestException("Only draft invoices can be edited directly.")
				const [updated] = await tx
					.update(salesInvoices)
					.set({
						companyId: input.companyId,
						branchId: input.branchId,
						terminalId: input.terminalId,
						customerId: input.customerId,
						cashierId: input.cashierId?.trim() || null,
						documentType: input.documentType,
						...(historical
							? {
									invoiceNo: input.originalInvoiceNo?.trim() || null,
									sourceReference: input.sourceReference,
									sourceCustomerName: input.sourceCustomerName?.trim(),
									sourceCustomerTin: input.sourceCustomerTin?.trim() || null,
									sourceCustomerAddress: input.sourceCustomerAddress?.trim() || null,
									evidenceType: input.evidenceType,
									historicalFactsConfirmed: input.historicalFactsConfirmed ?? false,
									historicalReceivableConfirmed: input.historicalReceivableConfirmed ?? false,
								}
							: {}),
						transactionDate: historical
							? parsePhilippineBusinessDate(input.transactionDate, "Original invoice date")
							: (toDateInput(input.transactionDate) ?? undefined),
						dueDate:
							historical && input.dueDate !== undefined
								? parsePhilippineBusinessDate(input.dueDate, "Original due date", new Date(), true)
								: (toDateInput(input.dueDate) ?? null),
						salesType: input.salesType,
						businessStyle: input.businessStyle?.trim() || null,
						terms: input.terms?.trim() || null,
						oscaPwdIdNo: input.oscaPwdIdNo?.trim() || null,
						discountBeneficiaryName: input.discountBeneficiaryName?.trim() || null,
						discountBeneficiaryAddress: input.discountBeneficiaryAddress?.trim() || null,
						cardholderSignature: input.cardholderSignature?.trim() || null,
						notes: input.notes?.trim() || null,
						sellerVatRegistrationType: totals.sellerVatRegistrationType,
						grossAmount: totals.grossAmount,
						discountAmount: totals.discountAmount,
						vatableAmount: totals.vatableAmount,
						vatExemptAmount: totals.vatExemptAmount,
						zeroRatedAmount: totals.zeroRatedAmount,
						outputVatAmount: totals.outputVatAmount,
						netAmount: totals.netAmount,
						...adjustments,
						balanceDue: historical
							? "0.00"
							: computeBalanceDue(
									computeTotalAmountDue({ ...totals, ...adjustments }),
									locked.amountPaid
								),
						updatedAt: now,
					})
					.where(eq(salesInvoices.id, input.id))
					.returning()

				if (!updated) throw new NotFoundException(`Sales invoice #${input.id} not found.`)

				await tx.delete(salesInvoiceLines).where(eq(salesInvoiceLines.salesInvoiceId, input.id))
				await tx.insert(salesInvoiceLines).values(
					totals.lines.map(line => ({
						salesInvoiceId: input.id,
						lineNo: line.lineNo,
						productServiceId: line.productServiceId,
						unit: line.unit,
						description: line.description,
						quantity: line.quantity,
						unitPrice: line.unitPrice,
						grossAmount: line.grossAmount,
						discountAmount: line.discountAmount,
						taxConfigId: line.taxConfigId,
						taxType: line.taxType,
						vatInclusive: line.vatInclusive,
						outputVatAmount: line.vatAmount,
						netAmount: line.netAmount,
						createdAt: now,
						updatedAt: now,
					}))
				)
				if (!historical)
					await this.documentArchive.captureInvoice(tx, input.id, "draft_updated", actorId)
			})
			.catch(error => {
				if (error?.code === "23505" || error?.cause?.code === "23505")
					throw new ConflictException(
						"An invoice with this document number already exists for this company and document type."
					)
				throw error
			})

		return this.get(input.id, actorId)
	}

	async post(id: number, actorId?: string): Promise<SalesInvoiceOutput> {
		const source = await this.getInvoiceRow(id)
		if (actorId) await this.assertCompany(source.companyId, actorId)
		await this.db.transaction(async tx => {
			const [invoice] = await tx
				.select()
				.from(salesInvoices)
				.where(eq(salesInvoices.id, id))
				.limit(1)
				.for("update")
			if (!invoice) throw new NotFoundException(`Sales invoice #${id} not found.`)
			if (invoice.status !== "draft") {
				if (
					invoice.canonicalJournalEntryId &&
					["posted", "paid", "partially_paid"].includes(invoice.status)
				)
					return
				throw new BadRequestException("Only draft invoices can be posted.")
			}
			const historical = invoice.recordOrigin === "historical"
			if (historical) {
				await this.assertHistoricalActor(invoice.companyId, actorId, tx)
				if (
					!invoice.historicalFactsConfirmed ||
					!invoice.historicalReceivableConfirmed ||
					invoice.evidenceType !== "original_invoice" ||
					!invoice.invoiceNo?.trim() ||
					!["vat", "non_vat"].includes(invoice.sellerVatRegistrationType ?? "")
				)
					throw new BadRequestException(
						"Historical records remain unconfirmed drafts until original invoice, VAT and outstanding-balance facts are reviewed."
					)
			} else await this.assertInvoiceScope(invoice.companyId, invoice.documentType)
			await this.assertPostingPreconditions(invoice)

			const lineRows: SalesInvoiceLineRow[] = await tx
				.select()
				.from(salesInvoiceLines)
				.where(eq(salesInvoiceLines.salesInvoiceId, id))
				.orderBy(salesInvoiceLines.lineNo)

			if (lineRows.length === 0) {
				throw new BadRequestException("Cannot post invoice without at least one line item.")
			}

			const totals = historical
				? computeHistoricalInvoiceTotals({
						originalInvoiceNo: invoice.invoiceNo!,
						sourceCustomerName: invoice.sourceCustomerName!,
						sourceReference: invoice.sourceReference!,
						evidenceType: "original_invoice",
						historicalFactsConfirmed: true,
						historicalSellerVatRegistrationType: invoice.sellerVatRegistrationType as
							"vat" | "non_vat",
						transactionDate: philippineDateOnly(invoice.transactionDate),
						lineItems: lineRows.map(line => ({
							description: line.description,
							unit: line.unit,
							quantity: line.quantity,
							unitPrice: line.unitPrice,
							discountAmount: line.discountAmount,
							vatInclusive: line.vatInclusive,
							historicalTaxType: line.taxType ?? undefined,
							recordedVatAmount: line.outputVatAmount,
						})),
					})
				: await this.computeTotals(
						lineRows.map(line => ({
							productServiceId: line.productServiceId ?? undefined,
							unit: line.unit,
							description: line.description,
							quantity: toNumericString(line.quantity),
							unitPrice: toNumericString(line.unitPrice),
							discountAmount: toNumericString(line.discountAmount),
							taxConfigId: line.taxConfigId ?? undefined,
							vatInclusive: line.vatInclusive,
						})),
						invoice.companyId,
						false,
						true,
						invoice.additionalVat
					)

			// Withholding shown on a Charge Sales invoice is an expected cash deduction,
			// not proof of a received certificate or a posted tax credit. Issue the full
			// receivable/revenue/VAT journal; its later settlement is a separate workflow.
			// Recheck against the current lines before allocating a number or writing.
			assertPostingWithholding(invoice, totals)

			const documentType = normalizedInvoiceDocumentType(invoice.documentType)
			const documentLabel = documentLabelForType(documentType)
			const customer = invoice.customerId ? await this.getCustomer(invoice.customerId) : null
			const now = new Date()
			let invoiceNo = invoice.invoiceNo?.trim() || ""
			if (!invoiceNo) {
				const [invoiceSequence] = rowsFromExecuteResult<DocumentSeriesRow>(
					await tx.execute(sql`
					SELECT
						id,
						document_type AS "documentType",
						prefix,
						start_no AS "startNo",
						next_no AS "nextNo",
						end_no AS "endNo",
						(SELECT invoice_number_digits FROM companies WHERE companies.id = document_series.company_id) AS "invoiceNumberDigits",
						is_active AS "isActive"
					FROM document_series
					WHERE company_id = ${invoice.companyId}
						AND document_type IN (${documentType}, 'invoice')
						AND is_primary = true
						AND is_active = true
						AND status = 'active'
					ORDER BY CASE WHEN document_type = ${documentType} THEN 0 ELSE 1 END, created_at ASC
					LIMIT 1
					FOR UPDATE
					`)
				)

				if (!invoiceSequence) {
					throw new BadRequestException(`No active ${documentLabel} series is configured.`)
				}
				const nextNo = Number(invoiceSequence.nextNo)
				if (nextNo > Number(invoiceSequence.endNo)) {
					throw new BadRequestException(`${documentLabel} series is exhausted.`)
				}
				invoiceNo = formatNewInvoiceNumber(
					nextNo,
					normalizeInvoiceNumberDigits(invoiceSequence.invoiceNumberDigits)
				)

				await tx
					.update(documentSeries)
					.set({ nextNo: nextNo + 1, updatedAt: now })
					.where(eq(documentSeries.id, invoiceSequence.id))
			}

			const paymentStatus = derivePaymentStatus(invoice.amountPaid, totals.netAmount)
			const nextStatus: SalesInvoiceStatus = paymentStatus === "paid" ? "paid" : "posted"

			await tx
				.update(salesInvoices)
				.set({
					receiptNo: historical ? invoice.receiptNo : invoiceNo,
					invoiceNo,
					sellerVatRegistrationType: totals.sellerVatRegistrationType,
					grossAmount: totals.grossAmount,
					discountAmount: totals.discountAmount,
					vatableAmount: totals.vatableAmount,
					vatExemptAmount: totals.vatExemptAmount,
					zeroRatedAmount: totals.zeroRatedAmount,
					outputVatAmount: totals.outputVatAmount,
					netAmount: totals.netAmount,
					balanceDue: computeBalanceDue(totals.netAmount, invoice.amountPaid),
					status: nextStatus,
					postedAt: now,
					updatedAt: now,
				})
				.where(eq(salesInvoices.id, invoice.id))

			for (const line of totals.lines) {
				await tx
					.update(salesInvoiceLines)
					.set({
						taxConfigId: line.taxConfigId,
						taxType: line.taxType,
						vatInclusive: line.vatInclusive,
						grossAmount: line.grossAmount,
						discountAmount: line.discountAmount,
						outputVatAmount: line.outputVatAmount,
						netAmount: line.netAmount,
						updatedAt: now,
					})
					.where(
						and(
							eq(salesInvoiceLines.salesInvoiceId, invoice.id),
							eq(salesInvoiceLines.lineNo, line.lineNo)
						)
					)
			}

			const accountAggregates = await this.buildPostingAggregates(
				invoice.companyId,
				totals,
				documentType
			)
			const canonical = await this.canonicalPosting.postWithinTransaction(tx, {
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				terminalId: invoice.terminalId,
				customerId: invoice.customerId,
				entryDate: invoice.transactionDate ?? now,
				sourceModule: "sales-invoice",
				sourceDocumentType: "sales_invoice",
				sourceDocumentId: String(invoice.id),
				sourceReference: invoiceNo,
				description: `Posted ${documentLabel} ${invoiceNo}`,
				postedById: invoice.cashierId ?? actorId ?? null,
				lines: accountAggregates.map(aggregate => ({
					primaryAccountId: aggregate.accountId,
					debit: aggregate.debit,
					credit: aggregate.credit,
					memo: `Posting from ${documentLabel} ${invoiceNo}`,
				})),
			})

			await tx
				.update(salesInvoices)
				.set({ canonicalJournalEntryId: canonical.journalEntryId, updatedAt: now })
				.where(eq(salesInvoices.id, invoice.id))

			await tx.insert(looseleafSourceDocuments).values({
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				documentType: "sale",
				journalKind: "sales_book",
				documentDate: invoice.transactionDate ?? now,
				partyTin: historical ? invoice.sourceCustomerTin : (customer?.tin ?? null),
				partyName: historical
					? invoice.sourceCustomerName!
					: (customer?.name ?? "Walk-in Customer"),
				partyAddress: historical ? invoice.sourceCustomerAddress : (customer?.address ?? null),
				invoiceNo,
				referenceNo: invoice.transactionNo,
				sourceModule: "sales-invoice",
				sourceRecordId: String(invoice.id),
				postingStatus: "posted",
				canonicalJournalEntryId: canonical.journalEntryId,
				description:
					lineRows
						.map(line => line.description)
						.filter(Boolean)
						.join("; ") || `Posted ${documentLabel}`,
				taxTreatment:
					Number(totals.vatableAmount) > 0
						? "vatable"
						: Number(totals.zeroRatedAmount) > 0
							? "zero_rated"
							: "tax_exempt",
				grossAmount: totals.netAmount,
				vatRate: (toNumber(totals.vatableAmount) > 0
					? toNumber(totals.outputVatAmount) / toNumber(totals.vatableAmount)
					: 0
				).toFixed(6),
				createdById: invoice.cashierId ?? actorId ?? null,
			})
			// Preserve the issued invoice before an automatic cash collection creates its receipt.
			if (!historical)
				await this.documentArchive.captureInvoice(tx, invoice.id, "invoice_posted", actorId)
			const cashBalance = computeBalanceDue(totals.netAmount, invoice.amountPaid)
			if (!historical && invoice.salesType === "cash" && actorId && toNumber(cashBalance) > 0.009) {
				await this.paymentsService.createWithinTransaction(
					tx,
					{
						salesInvoiceId: invoice.id,
						tenderType: "cash",
						amountTendered: cashBalance,
						amountApplied: cashBalance,
						referenceNo: `AUTO-CASH-${invoice.id}`,
						notes: "Automatically recorded for Cash Sales.",
						receivedById: invoice.cashierId ?? actorId,
					},
					actorId,
					{ idempotentReference: true }
				)
			}
		})
		return this.get(id, actorId)
	}

	async recordPayment(_input: SalesPaymentInput): Promise<SalesInvoiceOutput> {
		throw new BadRequestException(
			"Record customer collections through the Payments module at /accounting/payments."
		)
	}

	private async recordIntegratedQlegalPayment(
		input: SalesPaymentInput,
		actorId: string
	): Promise<SalesInvoiceOutput> {
		await this.db.transaction(tx =>
			this.paymentsService.createWithinTransaction(
				tx,
				{
					salesInvoiceId: input.id,
					tenderType: input.paymentMethod === "credit" ? "on_account" : input.paymentMethod,
					amountTendered: input.amount,
					amountApplied: input.amount,
					referenceNo: input.referenceNo,
					receivedById: input.receivedById,
				},
				actorId,
				{ idempotentReference: true }
			)
		)
		return this.get(input.id, actorId)
	}

	async recordQlegalPlatformFee(
		input: QlegalPlatformFeeInput,
		actorId: string
	): Promise<SalesInvoiceOutput> {
		const actor = await requireCompanyActor(actorId)
		const companyId = input.companyId?.trim() || actor.companyId
		await this.assertCompany(companyId, actorId)
		input = { ...input, companyId }
		const requestHash = this.qlegalPlatformFeeRequestHash(input, companyId)
		const appointmentId = input.appointmentId.trim()
		const platformFee = input.feeBreakdown.convenienceFeePhp
		if (platformFee <= 0) {
			throw new BadRequestException("Quanby convenienceFeePhp must be greater than zero.")
		}

		const transactionNo = buildQlegalTransactionNo(appointmentId)
		const existing = await this.findInvoiceByTransactionNo(transactionNo, companyId)
		if (existing) {
			return this.completeQlegalPlatformFeeInvoice(
				existing,
				input,
				platformFee,
				actorId,
				requestHash
			)
		}

		const setup = await this.resolveQlegalSalesSetup(input, companyId)
		const transactionDate =
			toDateOnly(toDateInput(input.generatedAt) ?? new Date()) ??
			new Date().toISOString().slice(0, 10)
		const title = input.appointmentTitle?.trim()
		const lineDescription = title
			? `Quanby Platform Fee - ${title.slice(0, 180)}`
			: "Quanby Platform Fee"
		const paymentReference = input.paymentReferenceNo?.trim() || appointmentId

		let created: SalesInvoiceOutput
		try {
			created = await this.create(
				{
					companyId,
					branchId: setup.branchId,
					terminalId: setup.terminalId,
					customerId: setup.customerId,
					transactionDate,
					salesType: "cash",
					notes: this.buildQlegalNotes(input, platformFee),
					lineItems: [
						{
							productServiceId: setup.productServiceId,
							description: lineDescription,
							quantity: "1",
							unitPrice: platformFee.toFixed(2),
							discountAmount: "0.00",
						},
					],
				},
				{ transactionNo, qlegalRequestHash: requestHash },
				actorId
			)
		} catch (error) {
			const duplicate = await this.findInvoiceByTransactionNo(transactionNo, companyId)
			if (duplicate)
				return this.completeQlegalPlatformFeeInvoice(
					duplicate,
					input,
					platformFee,
					actorId,
					requestHash
				)
			throw error
		}

		return this.completeQlegalPlatformFeeInvoice(
			await this.getInvoiceRow(created.id),
			{ ...input, paymentReferenceNo: paymentReference },
			platformFee,
			actorId,
			requestHash
		)
	}

	async recordQlegalSalesInvoice(
		input: QlegalSalesInvoiceInput & { documentType?: "sales_invoice" | "service_invoice" },
		actorId: string,
		requestHash?: string
	): Promise<SalesInvoiceOutput> {
		const actor = await requireCompanyActor(actorId)
		const companyId = input.companyId?.trim() || actor.companyId
		await this.assertCompany(companyId, actorId)
		requestHash ??= createHash("sha256")
			.update(JSON.stringify({ ...input, companyId }))
			.digest("hex")
		const transactionNo = buildQlegalSalesInvoiceTransactionNo(input.externalInvoiceId)
		const assertExisting = async (invoice: SalesInvoiceRow) => {
			if (invoice.companyId !== companyId)
				throw new ConflictException("External invoice ID is already in use.")
			await this.assertCompany(invoice.companyId, actorId)
			if (requestHash && invoice.qlegalRequestHash !== requestHash) {
				throw new ConflictException(
					"External invoice ID already exists with different parameters. Use the original request for retries."
				)
			}
			if (["voided", "refunded", "cancelled"].includes(invoice.status)) {
				throw new ConflictException("The QLegal invoice has been voided, refunded or cancelled.")
			}
		}
		const totals = await this.computeTotals(input.lineItems, companyId)
		const existing = await this.findInvoiceByTransactionNo(transactionNo, companyId)
		if (existing) {
			await assertExisting(existing)
			this.assertQlegalSalesInvoiceAmountMatches(existing, toNumber(totals.netAmount))
			if (existing.status === "draft") {
				await this.post(existing.id, actorId)
			}
			return this.get(existing.id, actorId)
		}

		const setup = await this.resolveQlegalInvoiceSetup(input, companyId)
		const notes = [
			"Imported from QLegal sales invoice.",
			`External invoice ID: ${input.externalInvoiceId.trim()}`,
			input.notes?.trim(),
		]
			.filter(Boolean)
			.join("\n")

		let created: SalesInvoiceOutput
		try {
			created = await this.create(
				{
					companyId,
					branchId: setup.branchId,
					terminalId: setup.terminalId,
					customerId: setup.customerId,
					cashierId: input.cashierId,
					transactionDate: input.transactionDate,
					dueDate: input.dueDate,
					salesType: input.salesType ?? "credit",
					documentType: input.documentType ?? "sales_invoice",
					notes,
					lineItems: input.lineItems,
				},
				{ transactionNo, qlegalRequestHash: requestHash },
				actorId
			)
		} catch (error) {
			const duplicate = await this.findInvoiceByTransactionNo(transactionNo, companyId)
			if (duplicate) {
				await assertExisting(duplicate)
				this.assertQlegalSalesInvoiceAmountMatches(duplicate, toNumber(totals.netAmount))
				if (duplicate.status === "draft") await this.post(duplicate.id, actorId)
				return this.get(duplicate.id, actorId)
			}
			throw error
		}

		if (created.status === "draft") {
			await this.post(created.id, actorId)
		}
		return this.get(created.id, actorId)
	}

	async preview(id: number, actorId?: string) {
		const invoice = await this.get(id, actorId)
		if (invoice.recordOrigin === "historical")
			throw new BadRequestException(
				"Historical records are source-review records. Use the original invoice evidence; a new tax invoice cannot be generated."
			)
		const [company, customer, terminal, branch, discountDetails, provider] = await Promise.all([
			this.getCompany(invoice.companyId),
			invoice.customerId ? this.getCustomer(invoice.customerId) : Promise.resolve(null),
			invoice.terminalId ? this.getTerminal(invoice.terminalId) : Promise.resolve(null),
			invoice.branchId ? this.getBranch(invoice.branchId) : Promise.resolve(null),
			this.db
				.select({
					discountType: salesDiscounts.discountType,
					beneficiaryName: salesDiscounts.beneficiaryName,
					beneficiaryIdNo: salesDiscounts.beneficiaryIdNo,
					beneficiaryEvidence: salesDiscounts.beneficiaryEvidence,
					discountBasis: salesDiscounts.discountBasis,
					rate: salesDiscounts.rate,
					amount: salesDiscounts.amount,
					vatImpactAmount: salesDiscounts.vatImpactAmount,
				})
				.from(salesDiscounts)
				.where(eq(salesDiscounts.salesInvoiceId, invoice.id)),
			loadSystemProviderProfile(this.db),
		])

		const tenderedAmount = invoice.payments.reduce(
			(sum, payment) => sum + toNumber(payment.amount),
			0
		)
		const changeAmount = Math.max(tenderedAmount - toNumber(invoice.netAmount), 0)
		const primaryDocumentNoValue =
			invoice.primaryDocumentNo?.trim() ||
			invoice.invoiceNo?.trim() ||
			invoice.receiptNo?.trim() ||
			""
		const documentType = normalizedInvoiceDocumentType(invoice.documentType)
		const invoiceSequences = await this.db
			.select()
			.from(documentSeries)
			.where(
				and(
					eq(documentSeries.companyId, invoice.companyId),
					eq(documentSeries.isPrimary, true),
					inArray(documentSeries.documentType, [documentType, "invoice"])
				)
			)
		const issuedNumber = /^\d+$/.test(primaryDocumentNoValue) ? Number(primaryDocumentNoValue) : NaN
		const matchingSequences = invoiceSequences.filter(
			sequence =>
				Number.isSafeInteger(issuedNumber) &&
				issuedNumber > 0 &&
				issuedNumber >= sequence.startNo &&
				issuedNumber <= sequence.endNo
		)
		const exactMatches = matchingSequences.filter(
			sequence => sequence.documentType === documentType
		)
		const candidates = exactMatches.length
			? exactMatches
			: matchingSequences.filter(sequence => sequence.documentType === "invoice")
		// Rollover retires old rows; their ranges still identify previously issued
		// numeric invoices. Never borrow the current range when the match is absent
		// or ambiguous, and never infer a match from prefixes that are not printed.
		const selectedSequence = candidates.length === 1 ? candidates[0] : undefined
		// A saved number keeps its issued width even after the company changes its setting.
		const issuedDigits = Math.max(6, primaryDocumentNoValue.length)
		const approvedInclusiveSeries = selectedSequence
			? `${String(selectedSequence.startNo).padStart(issuedDigits, "0")} to ${String(selectedSequence.endNo).padStart(issuedDigits, "0")}`
			: "-"
		const documentLabel = documentLabelForType(documentType)
		const taxConfigIds = [
			...new Set(
				invoice.lineItems
					.map(line => line.taxConfigId)
					.filter((taxId): taxId is number => typeof taxId === "number" && taxId > 0)
			),
		]
		const invoiceTaxes = taxConfigIds.length
			? await this.db
					.select({ id: taxConfigurations.id, taxType: taxConfigurations.taxType })
					.from(taxConfigurations)
					.where(
						and(
							eq(taxConfigurations.companyId, invoice.companyId),
							inArray(taxConfigurations.id, taxConfigIds)
						)
					)
			: []
		const sellerVatRegistrationType =
			invoice.sellerVatRegistrationType ??
			(toNumber(invoice.outputVatAmount) > 0 ||
			toNumber(invoice.vatableAmount) > 0 ||
			toNumber(invoice.zeroRatedAmount) > 0
				? "vat"
				: companyVatRegistrationType(company))
		const classifiedNonVatSales = invoice.lineItems.reduce(
			(totals, line) => {
				const treatment = line.taxType
				if (treatment === "non_vat") totals.nonVat += toNumber(line.netAmount)
				else if (treatment === "vat_exempt" || treatment === "out_of_scope")
					totals.exempt += toNumber(line.netAmount)
				return totals
			},
			{ nonVat: 0, exempt: 0 }
		)

		return {
			invoiceId: invoice.id,
			documentLabel: documentLabel.toUpperCase(),
			taxTreatment: savedInvoiceTaxTreatment(invoice, invoiceTaxes, sellerVatRegistrationType),
			taxpayerName: company.legalName,
			tradeName: company.tradeName,
			tin: publicCompanyTin(company.tin),
			sellerVatRegistrationType,
			registeredAddress: company.businessAddress,
			branchCode: company.branchCode,
			softwareVersion: provider.softwareVersion,
			posSupplierName: provider.posSupplierName,
			posSupplierTin: provider.posSupplierTin,
			posSupplierAddress: provider.posSupplierAddress,
			posSupplierAccreditationNo: provider.posSupplierAccreditationNo,
			posSupplierAccreditationIssuedAt: toDateOnly(provider.posSupplierAccreditationIssuedAt),
			posSupplierAccreditationValidUntil: toDateOnly(provider.posSupplierAccreditationValidUntil),
			branchName: branch?.name ?? company.tradeName,
			branchAddress: branch?.address ?? company.businessAddress,
			terminalCode: terminal?.terminalCode ?? "",
			min: terminal?.machineIdentificationNo ?? "",
			serialNo: terminal?.serialNo ?? "",
			atpNo: selectedSequence?.atpNo ?? "",
			atpIssuedAt: selectedSequence?.atpNo?.trim() ? (selectedSequence.atpIssuedAt ?? null) : null,
			looseLeafPermitNo: selectedSequence?.looseLeafPermitNo ?? "",
			looseLeafPermitIssuedAt: selectedSequence?.looseLeafPermitNo?.trim()
				? (selectedSequence.looseLeafPermitIssuedAt ?? null)
				: null,
			dateIssued: selectedSequence?.ptuNo?.trim() ? (selectedSequence.dateIssued ?? null) : null,
			approvedInclusiveSeries,
			permitToUseNo: selectedSequence?.ptuNo ?? company.ptuAccreditationNo,
			accreditationNo: provider.posSupplierAccreditationNo,
			receiptNo: primaryDocumentNoValue,
			invoiceNo: invoice.invoiceNo,
			transactionDate: invoice.transactionDate,
			customerName: customer?.name ?? null,
			customerTin: customer?.tin ?? null,
			customerAddress: customer?.address ?? null,
			businessStyle: invoice.businessStyle,
			terms: invoice.terms,
			oscaPwdIdNo: invoice.oscaPwdIdNo,
			discountBeneficiaryName: invoice.discountBeneficiaryName,
			discountBeneficiaryAddress: invoice.discountBeneficiaryAddress,
			cardholderSignature: invoice.cardholderSignature,
			discountDetails: discountDetails.map(discount => ({
				discountType: discount.discountType,
				beneficiaryName: discount.beneficiaryName,
				beneficiaryIdNo: discount.beneficiaryIdNo,
				beneficiaryEvidence: discount.beneficiaryEvidence,
				discountBasis: discount.discountBasis,
				rate: toNumericString(discount.rate),
				amount: toNumericString(discount.amount),
				vatImpactAmount: toNumericString(discount.vatImpactAmount),
			})),
			lineItems: invoice.lineItems.map(line => ({
				unit: line.unit,
				description: line.description,
				quantity: line.quantity,
				unitPrice: line.unitPrice,
				discountAmount: line.discountAmount,
				vatAmount: line.vatAmount,
				netAmount: line.netAmount,
			})),
			summary: {
				subtotal: invoice.grossAmount,
				discountTotal: invoice.discountAmount,
				vatableSales: invoice.vatableAmount,
				vatExemptSales: invoice.vatExemptAmount,
				nonVatSales: invoice.lineItems.every(line => line.taxType)
					? classifiedNonVatSales.nonVat.toFixed(2)
					: undefined,
				exemptSales: invoice.lineItems.every(line => line.taxType)
					? classifiedNonVatSales.exempt.toFixed(2)
					: undefined,
				zeroRatedSales: invoice.zeroRatedAmount,
				outputVat: invoice.outputVatAmount,
				grandTotal: invoice.netAmount,
				scPwdDiscount: invoice.scPwdDiscount,
				withholdingTax: invoice.withholdingTax,
				additionalVat: invoice.additionalVat,
				totalAmountDue: invoice.totalAmountDue,
				tenderedAmount: tenderedAmount.toFixed(2),
				changeAmount: changeAmount.toFixed(2),
				balanceDue: invoice.balanceDue,
			},
			payments: invoice.payments.map(payment => ({
				paymentMethod: payment.paymentMethod,
				amount: payment.amount,
				referenceNo: payment.referenceNo,
			})),
			footerNote:
				"This invoice is system-generated and recorded in the accounting ledger. Keep this for audit and BIR compliance.",
		}
	}

	async recordPrint(input: SalesInvoicePrintInput, actorId?: string) {
		const invoice = await this.get(input.id, actorId)
		if (invoice.recordOrigin === "historical")
			throw new BadRequestException(
				"Historical records cannot be printed as newly issued tax invoices."
			)
		const isDraftPdf = invoice.status === "draft" && input.mode === "pdf"
		if (invoice.status === "draft" && !isDraftPdf) {
			throw new BadRequestException("Post the sales invoice before printing or exporting it.")
		}
		const [actor] = actorId
			? await this.db.select().from(users).where(eq(users.id, actorId)).limit(1)
			: []
		const printedAt = new Date()
		await this.db.transaction(async tx => {
			// A watermarked draft PDF is a review copy, not an issued/printed invoice.
			if (!isDraftPdf) {
				await tx
					.update(salesInvoices)
					.set({ printedAt, updatedAt: printedAt })
					.where(eq(salesInvoices.id, invoice.id))
			}
			await tx.insert(auditLogs).values({
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				terminalId: invoice.terminalId,
				userId: actorId ?? null,
				userName: actor?.name ?? null,
				action: "export",
				module: "sales-invoice-official-receipt",
				entityName: "sales_invoice",
				entityId: String(invoice.id),
				activity: isDraftPdf
					? `Exported draft PDF review copy (DRAFT - NOT ISSUED) for ${invoice.documentLabel.toLowerCase()} ${invoice.primaryDocumentNo}`
					: `${input.mode === "pdf" ? "Exported PDF" : "Downloaded print copy"} for sales invoice ${invoice.primaryDocumentNo}`,
				newValues: {
					documentNo: invoice.primaryDocumentNo,
					mode: input.mode,
					...(isDraftPdf
						? {
								exportedAt: printedAt.toISOString(),
								isDraft: true,
								watermark: "DRAFT - NOT ISSUED",
							}
						: { printedAt: printedAt.toISOString() }),
				},
				createdAt: printedAt,
			})
		})
		return this.get(invoice.id, actorId)
	}

	async getTemplate(
		companyId: string,
		templateType: ReceiptTemplateType = "vat_invoice",
		actorId?: string
	) {
		if (actorId) await this.assertCompany(companyId, actorId)
		const company = await this.getCompany(companyId)
		const [template] = await this.db
			.select()
			.from(receiptTemplates)
			.where(
				and(
					eq(receiptTemplates.companyId, companyId),
					eq(receiptTemplates.templateType, templateType)
				)
			)
			.limit(1)

		return this.mapReceiptTemplate(template ?? null, company, templateType)
	}

	async updateTemplate(input: ReceiptTemplateInput, actorId?: string) {
		if (actorId) await this.assertCompany(input.companyId, actorId)
		if (
			input.invoiceNumberDigits !== undefined &&
			!isValidInvoiceNumberDigits(input.invoiceNumberDigits)
		) {
			throw new BadRequestException("Invoice number digits must be a whole number from 6 to 12.")
		}
		const company = await this.getCompany(input.companyId)
		const templateType = input.templateType ?? "vat_invoice"
		const now = new Date()
		const values = normalizeReceiptTemplateInput(input)
		const savedCompany = {
			...company,
			invoiceNumberDigits:
				input.invoiceNumberDigits ?? normalizeInvoiceNumberDigits(company.invoiceNumberDigits),
		}
		return this.db.transaction(async tx => {
			if (input.invoiceNumberDigits !== undefined) {
				await tx
					.update(companies)
					.set({ invoiceNumberDigits: input.invoiceNumberDigits, updatedAt: now })
					.where(eq(companies.id, input.companyId))
			}
			const [existing] = await tx
				.select({ id: receiptTemplates.id })
				.from(receiptTemplates)
				.where(
					and(
						eq(receiptTemplates.companyId, input.companyId),
						eq(receiptTemplates.templateType, templateType)
					)
				)
				.limit(1)

			if (existing) {
				const [updated] = await tx
					.update(receiptTemplates)
					.set({ ...values, updatedAt: now })
					.where(eq(receiptTemplates.id, existing.id))
					.returning()
				return this.mapReceiptTemplate(updated ?? null, savedCompany, templateType)
			}

			const [created] = await tx
				.insert(receiptTemplates)
				.values({
					companyId: input.companyId,
					...values,
					createdAt: now,
					updatedAt: now,
				})
				.returning()

			return this.mapReceiptTemplate(created ?? null, savedCompany, templateType)
		})
	}

	private async resolveQlegalSalesSetup(input: QlegalPlatformFeeInput, companyId: string) {
		await this.getCompany(companyId)

		const [customer] = await this.db
			.select()
			.from(customers)
			.where(and(eq(customers.companyId, companyId), eq(customers.customerNo, QUANBY_CUSTOMER_NO)))
			.limit(1)
		if (!customer) {
			throw new BadRequestException(`Customer ${QUANBY_CUSTOMER_NO} is required for Quanby sales.`)
		}
		if (!customer.isActive || customer.arStatus === "blocked") {
			throw new BadRequestException(`Customer ${QUANBY_CUSTOMER_NO} is inactive or blocked.`)
		}

		const [product] = await this.db
			.select()
			.from(productsServices)
			.where(
				and(
					eq(productsServices.companyId, companyId),
					eq(productsServices.sku, QUANBY_PLATFORM_FEE_SKU)
				)
			)
			.limit(1)
		if (!product) {
			throw new BadRequestException(
				`Product/service ${QUANBY_PLATFORM_FEE_SKU} is required for Quanby sales.`
			)
		}
		if (product.status !== "active") {
			throw new BadRequestException(`Product/service ${QUANBY_PLATFORM_FEE_SKU} is inactive.`)
		}

		const requestedTerminal = input.terminalId ? await this.getTerminal(input.terminalId) : null
		const branch = input.branchId
			? await this.getBranch(input.branchId)
			: requestedTerminal
				? await this.getBranch(requestedTerminal.branchId)
				: await this.getDefaultQlegalBranch(companyId)
		if (branch.companyId !== companyId) {
			throw new BadRequestException("Quanby branch does not belong to this company.")
		}
		if (!branch.isActive || branch.status !== "active") {
			throw new BadRequestException("Quanby branch is inactive.")
		}

		const terminal = requestedTerminal ?? (await this.getDefaultQlegalTerminal(branch.id))
		if (terminal.branchId !== branch.id) {
			throw new BadRequestException("Quanby terminal does not belong to the selected branch.")
		}
		if (!terminal.isActive || terminal.status !== "active") {
			throw new BadRequestException("Quanby terminal is inactive.")
		}

		return {
			branchId: branch.id,
			terminalId: terminal.id,
			customerId: customer.id,
			productServiceId: product.id,
		}
	}

	private async resolveQlegalInvoiceSetup(input: QlegalSalesInvoiceInput, companyId: string) {
		await this.getCompany(companyId)
		const requestedTerminal = input.terminalId ? await this.getTerminal(input.terminalId) : null
		const branch = input.branchId
			? await this.getBranch(input.branchId)
			: requestedTerminal
				? await this.getBranch(requestedTerminal.branchId)
				: await this.getDefaultQlegalBranch(companyId)
		if (branch.companyId !== companyId) {
			throw new BadRequestException("QLegal branch does not belong to this company.")
		}
		if (!branch.isActive || branch.status !== "active") {
			throw new BadRequestException("QLegal branch is inactive.")
		}

		const terminal = requestedTerminal ?? (await this.getDefaultQlegalTerminal(branch.id))
		if (terminal.branchId !== branch.id) {
			throw new BadRequestException("QLegal terminal does not belong to the selected branch.")
		}
		if (!terminal.isActive || terminal.status !== "active") {
			throw new BadRequestException("QLegal terminal is inactive.")
		}

		const customerId = await this.resolveQlegalCustomer(input, companyId)
		return {
			branchId: branch.id,
			terminalId: terminal.id,
			customerId,
		}
	}

	private async resolveQlegalCustomer(input: QlegalSalesInvoiceInput, companyId: string) {
		if (input.customerId) {
			const customer = await this.getCustomer(input.customerId)
			if (customer.companyId !== companyId) {
				throw new BadRequestException("QLegal customer does not belong to this company.")
			}
			if (!customer.isActive || customer.arStatus === "blocked") {
				throw new BadRequestException("QLegal customer is inactive or blocked.")
			}
			return customer.id
		}

		const explicitCustomerNo = input.customerNo?.trim()
		const customerNo =
			explicitCustomerNo ||
			`QLEGAL-${normalizeExternalReference(input.externalInvoiceId).slice(0, 64)}`
		const [existing] = await this.db
			.select()
			.from(customers)
			.where(and(eq(customers.companyId, companyId), eq(customers.customerNo, customerNo)))
			.limit(1)
		if (existing) {
			if (!existing.isActive || existing.arStatus === "blocked") {
				throw new BadRequestException(`QLegal customer ${customerNo} is inactive or blocked.`)
			}
			return existing.id
		}

		const customerName = input.customerName?.trim()
		if (!customerName) {
			throw new BadRequestException(
				"QLegal customerName is required when customerId/customerNo does not match an existing customer."
			)
		}

		const now = new Date()
		const [created] = await this.db
			.insert(customers)
			.values({
				companyId,
				customerNo,
				type: "individual",
				name: customerName,
				tin: input.customerTin?.trim() || "000-000-000-000",
				email: input.customerEmail?.trim() || "qlegal-client@example.invalid",
				phone: input.customerPhone?.trim() || "N/A",
				address: input.customerAddress?.trim() || "N/A",
				arStatus: "good_standing",
				isActive: true,
				notes: `Imported from QLegal invoice ${input.externalInvoiceId.trim()}.`,
				createdAt: now,
				updatedAt: now,
			})
			.returning({ id: customers.id })
		if (!created) throw new BadRequestException("Failed to create QLegal customer.")
		return created.id
	}

	private qlegalPlatformFeeRequestHash(input: QlegalPlatformFeeInput, companyId: string) {
		return createHash("sha256")
			.update(
				JSON.stringify({
					companyId,
					appointmentId: input.appointmentId.trim(),
					appointmentTitle: input.appointmentTitle?.trim() || null,
					generatedAt: input.generatedAt ?? null,
					paymentReferenceNo: input.paymentReferenceNo?.trim() || input.appointmentId.trim(),
					paymentMethod: input.paymentMethod ?? "ewallet",
					branchId: input.branchId ?? null,
					terminalId: input.terminalId ?? null,
					feeBreakdown: {
						notarialFeePhp: input.feeBreakdown.notarialFeePhp,
						convenienceFeePhp: input.feeBreakdown.convenienceFeePhp,
						processingFeePhp: input.feeBreakdown.processingFeePhp,
						vatPhp: input.feeBreakdown.vatPhp,
						totalPhp: input.feeBreakdown.totalPhp,
					},
				})
			)
			.digest("hex")
	}

	private async completeQlegalPlatformFeeInvoice(
		invoice: SalesInvoiceRow,
		input: QlegalPlatformFeeInput,
		platformFee: number,
		actorId: string,
		requestHash: string
	): Promise<SalesInvoiceOutput> {
		await this.assertCompany(invoice.companyId, actorId)
		if (invoice.companyId !== input.companyId || invoice.qlegalRequestHash !== requestHash) {
			throw new ConflictException(
				"Appointment transaction already exists with different parameters. Retry the identical original request."
			)
		}
		this.assertQlegalAmountMatches(invoice, platformFee)
		if (["voided", "refunded", "cancelled"].includes(invoice.status)) {
			throw new ConflictException(
				`Quanby transaction ${invoice.transactionNo} already exists but is ${invoice.status}.`
			)
		}

		let current = invoice
		if (current.status === "draft") {
			await this.post(current.id, actorId)
			current = await this.getInvoiceRow(current.id)
		}

		const balanceDue = toNumber(current.balanceDue)
		if (balanceDue > 0.009) {
			if (!["posted", "partially_paid"].includes(current.status)) {
				throw new ConflictException(
					`Quanby transaction ${current.transactionNo} cannot receive payment from status ${current.status}.`
				)
			}
			await this.recordIntegratedQlegalPayment(
				{
					id: current.id,
					paymentMethod: input.paymentMethod ?? "ewallet",
					amount: balanceDue.toFixed(2),
					referenceNo: input.paymentReferenceNo?.trim() || input.appointmentId.trim(),
					receivedById: actorId,
				},
				actorId
			)
		}

		return this.get(current.id, actorId)
	}

	private assertQlegalAmountMatches(invoice: SalesInvoiceRow, platformFee: number) {
		const existingAmount = toNumber(invoice.netAmount)
		if (Math.abs(existingAmount - platformFee) > 0.009) {
			throw new ConflictException(
				`Quanby transaction ${invoice.transactionNo} already exists for ${existingAmount.toFixed(2)}, not ${platformFee.toFixed(2)}.`
			)
		}
	}

	private assertQlegalSalesInvoiceAmountMatches(invoice: SalesInvoiceRow, expectedAmount: number) {
		const existingAmount = toNumber(invoice.netAmount)
		if (Math.abs(existingAmount - expectedAmount) > 0.009) {
			throw new ConflictException(
				`QLegal invoice ${invoice.transactionNo} already exists for ${existingAmount.toFixed(2)}, not ${expectedAmount.toFixed(2)}.`
			)
		}
	}

	private buildQlegalNotes(input: QlegalPlatformFeeInput, platformFee: number) {
		const lines = [
			"Imported from Quanby platform fee transaction.",
			`Appointment ID: ${input.appointmentId.trim()}`,
			`Recorded sales amount: convenienceFeePhp ${platformFee.toFixed(2)}.`,
			"Only convenienceFeePhp was recorded; notarialFeePhp, processingFeePhp, vatPhp, and totalPhp were ignored for sales.",
		]
		const title = input.appointmentTitle?.trim()
		if (title) lines.splice(2, 0, `Appointment title: ${title.slice(0, 180)}`)
		if (input.generatedAt) lines.push(`Generated at: ${input.generatedAt}`)
		return lines.join("\n")
	}

	async assertInvoiceScope(companyId: string, documentType?: string) {
		const company = await this.getCompany(companyId)
		const type = normalizedInvoiceDocumentType(documentType)
		if (
			(company.issuingScope === "goods_only" && type !== "sales_invoice") ||
			(company.issuingScope === "services_only" && type !== "service_invoice")
		) {
			throw new BadRequestException(
				company.issuingScope === "goods_only"
					? "Your company issues Sales Invoices for goods only."
					: "Your company issues Service Invoices for services only."
			)
		}
	}

	private async assertCreateUpdatePreconditions(
		input: SalesInvoiceCreateInput | SalesInvoiceUpdateInput
	) {
		if (input.recordOrigin !== "historical")
			await this.assertInvoiceScope(input.companyId, input.documentType)
		const [branch, terminal, customer] = await Promise.all([
			input.branchId ? this.getBranch(input.branchId) : Promise.resolve(null),
			input.terminalId ? this.getTerminal(input.terminalId) : Promise.resolve(null),
			input.customerId ? this.getCustomer(input.customerId) : Promise.resolve(null),
		])

		if (branch && branch.companyId !== input.companyId) {
			throw new BadRequestException("Branch does not belong to this company.")
		}
		if (terminal && terminal.branchId !== input.branchId) {
			throw new BadRequestException("Terminal does not belong to the selected branch.")
		}
		if (!customer && input.recordOrigin !== "historical")
			throw new BadRequestException("Customer is required for system-issued invoices.")
		if (customer && customer.companyId !== input.companyId) {
			throw new BadRequestException("Customer does not belong to this company.")
		}

		if (customer?.arStatus === "blocked") {
			throw new BadRequestException("Cannot create invoice for blocked customer.")
		}
	}

	private async assertPostingPreconditions(invoice: SalesInvoiceRow) {
		await requireLiveCompanyProfile(invoice.companyId)
		const [customer, setup] = await Promise.all([
			invoice.customerId ? this.getCustomer(invoice.customerId) : Promise.resolve(null),
			loadSetupCompletionState(this.db, { companyId: invoice.companyId }),
		])

		// Onboarding also tracks catalog items, customers and administrators. Posting
		// validates this invoice's customer, lines and account mappings below, so a
		// manually entered service does not need unrelated catalog or staff records.
		// Number allocation checks the actual series only when invoiceNo is missing;
		// an already numbered draft remains valid after it uses the final serial.
		const missing = (
			[
				["companyProfile", "Company Profile"],
				["chartOfAccounts", "Chart of Accounts"],
				["taxConfiguration", "Tax Configuration"],
				["openingTrialBalance", "Opening Trial Balance"],
			] as const
		)
			.filter(([key]) => !setup.requirements[key])
			.map(([, label]) => label)

		if (!setup.isComplete && missing.length > 0) {
			const openingHint = !setup.requirements.openingTrialBalance
				? " Save and apply the balanced Opening Trial Balance; a saved draft does not complete this step."
				: ""
			throw new BadRequestException(
				`Posting blocked: setup is incomplete. Complete: ${missing.join(", ")}.${openingHint}`
			)
		}
		if (invoice.recordOrigin !== "historical" && (!invoice.customerId || !customer)) {
			throw new BadRequestException("Posting blocked: customer is required.")
		}
		if (customer?.arStatus === "blocked") {
			throw new BadRequestException("Posting blocked: customer is blocked.")
		}
	}

	private async computeTotals(
		inputLines: Array<{
			productServiceId?: number
			unit?: string
			description?: string
			quantity: string
			unitPrice: string
			discountAmount?: string
			taxConfigId?: number
			vatExemptionRate?: string
			vatInclusive?: boolean
		}>,
		companyId: string,
		pwdEligible = false,
		requirePostingMappings = false,
		additionalVat?: string
	): Promise<ComputedTotals> {
		if (inputLines.length === 0) {
			throw new BadRequestException("At least one line item is required.")
		}

		const [company] = await this.db
			.select({
				issuingScope: companies.issuingScope,
				businessTaxRegime: companies.businessTaxRegime,
			})
			.from(companies)
			.where(eq(companies.id, companyId))
			.limit(1)
		if (!company) throw new BadRequestException("Company not found for sales invoice.")
		const allowedProductTypes = allowedProductTypesForScope(company.issuingScope)
		const sellerIsNonVat = company.businessTaxRegime === "non_vat"
		if (sellerIsNonVat && toNumber(additionalVat) > 0) {
			throw new BadRequestException("NON-VAT businesses cannot add VAT to an invoice.")
		}

		const productIds = Array.from(
			new Set(
				inputLines
					.map(line => line.productServiceId)
					.filter((value): value is number => typeof value === "number" && value > 0)
			)
		)

		const products = productIds.length
			? await this.db
					.select()
					.from(productsServices)
					.where(inArray(productsServices.id, productIds))
			: []
		const productById = new Map(products.map(product => [product.id, product]))

		const accountIdsFromProducts = products
			.flatMap(product => [
				product.salesAccountId,
				product.inventoryAccountId,
				product.cogsAccountId,
			])
			.filter((value): value is number => typeof value === "number" && value > 0)
		const accounts = accountIdsFromProducts.length
			? await this.db
					.select()
					.from(chartOfAccounts)
					.where(inArray(chartOfAccounts.id, Array.from(new Set(accountIdsFromProducts))))
			: []
		const activeAccountById = new Map(
			accounts
				.filter(
					account => account.companyId === companyId && account.isActive && account.isPostingAccount
				)
				.map(account => [account.id, account])
		)

		const taxIdsFromInput = inputLines
			.map(line => line.taxConfigId)
			.filter((value): value is number => typeof value === "number" && value > 0)
		const taxIdsFromProducts = products
			.map(product => product.taxConfigId)
			.filter((value): value is number => typeof value === "number" && value > 0)
		const taxIds = Array.from(new Set([...taxIdsFromInput, ...taxIdsFromProducts]))
		const [taxes, pwdTaxRows, pwdVatRows] = await Promise.all([
			taxIds.length
				? this.db.select().from(taxConfigurations).where(inArray(taxConfigurations.id, taxIds))
				: Promise.resolve([]),
			this.db
				.select()
				.from(taxConfigurations)
				.where(
					and(
						eq(taxConfigurations.companyId, companyId),
						eq(taxConfigurations.taxType, "vat_exempt"),
						eq(taxConfigurations.isActive, true)
					)
				)
				.limit(1),
			pwdEligible && !sellerIsNonVat
				? this.db
						.select()
						.from(taxConfigurations)
						.where(
							and(
								eq(taxConfigurations.companyId, companyId),
								eq(taxConfigurations.taxType, "vatable"),
								eq(taxConfigurations.isActive, true)
							)
						)
				: Promise.resolve([]),
		])
		const pwdTax = pwdTaxRows[0]
		if (pwdEligible && !pwdTax) {
			throw new BadRequestException("PWD invoices require an active VAT-exempt tax configuration.")
		}
		const taxById = new Map([...taxes, ...(pwdTax ? [pwdTax] : [])].map(tax => [tax.id, tax]))

		let grossAmount = 0n
		let discountAmount = 0n
		let vatableAmount = 0n
		let vatExemptAmount = 0n
		let zeroRatedAmount = 0n
		let outputVatAmount = 0n
		let netAmount = 0n
		let statutoryDiscountAmount = 0n

		const lines: ComputedLine[] = inputLines.map((line, index) => {
			const quantity = Number(line.quantity)

			const product = line.productServiceId ? productById.get(line.productServiceId) : null
			if (line.productServiceId && !product) {
				throw new BadRequestException(`Product/service ${line.productServiceId} not found.`)
			}
			if (product) {
				if (product.companyId !== companyId) {
					throw new BadRequestException(
						`Product/service ${product.id} does not belong to this company.`
					)
				}
				if (product.status !== "active") {
					throw new BadRequestException(`Product/service ${product.id} is not active.`)
				}
				if (!allowedProductTypes.includes(product.type)) {
					throw new BadRequestException(
						`Product/service ${product.id} is not allowed by the company issuing scope.`
					)
				}
				if (requirePostingMappings && !product.salesAccountId) {
					throw new BadRequestException(
						`Product/service ${product.id} does not have a sales account mapping.`
					)
				}
				if (
					requirePostingMappings &&
					product.salesAccountId &&
					!activeAccountById.has(product.salesAccountId)
				) {
					throw new BadRequestException(
						`Product/service ${product.id} sales account is inactive or unavailable.`
					)
				}
				if (requirePostingMappings && product.type === "product" && toNumber(product.cost) > 0) {
					if (!product.inventoryAccountId || !product.cogsAccountId) {
						throw new BadRequestException(
							`Product/service ${product.id} does not have complete inventory/COGS mappings.`
						)
					}
					if (
						!activeAccountById.has(product.inventoryAccountId) ||
						!activeAccountById.has(product.cogsAccountId)
					) {
						throw new BadRequestException(
							`Product/service ${product.id} inventory or COGS account is inactive or unavailable.`
						)
					}
				}
			}

			const originalTax = taxById.get(line.taxConfigId ?? product?.taxConfigId ?? -1)
			if (
				pwdEligible &&
				originalTax &&
				(originalTax.companyId !== companyId || !originalTax.isActive)
			)
				throw new BadRequestException(
					"The selected original tax configuration is inactive or unavailable."
				)
			const taxConfigId = pwdEligible
				? (pwdTax?.id ?? null)
				: (line.taxConfigId ?? product?.taxConfigId ?? null)
			const tax = taxConfigId ? taxById.get(taxConfigId) : null
			if (taxConfigId && !tax) {
				throw new BadRequestException(`Tax configuration ${taxConfigId} not found.`)
			}
			if (taxConfigId && (!tax || tax.companyId !== companyId || !tax.isActive)) {
				throw new BadRequestException(
					product
						? `Product/service ${product.id} tax configuration is inactive or unavailable.`
						: `Tax configuration ${taxConfigId} is inactive or unavailable.`
				)
			}
			if (
				sellerIsNonVat &&
				(!tax ||
					!["non_vat", "vat_exempt", "out_of_scope"].includes(tax.taxType) ||
					toNumber(tax.rate) !== 0)
			) {
				throw new BadRequestException(
					"NON-VAT businesses must select a Non-VAT, exempt, or out-of-scope sales treatment."
				)
			}
			const vatInclusive = sellerIsNonVat ? false : (line.vatInclusive ?? true)

			const originalRates = [
				...new Set(
					pwdVatRows
						.filter(row => row.companyId === companyId && row.isActive && row.taxType === "vatable")
						.map(row => row.rate)
				),
			]
			const suppliedRate = line.vatExemptionRate
			if (
				pwdEligible &&
				!sellerIsNonVat &&
				suppliedRate !== undefined &&
				!originalRates.some(rate => Number(rate) === Number(suppliedRate)) &&
				!(Number(suppliedRate) === 0 && originalTax?.taxType === "vat_exempt")
			)
				throw new BadRequestException(
					"The original VAT rate must match a verified company tax configuration before applying the statutory exemption."
				)
			const originalRate =
				suppliedRate ?? (originalTax?.taxType === "vatable" ? originalTax.rate : undefined)
			const calculated = calculateInvoiceAmounts({
				lines: [
					{
						quantity: line.quantity,
						unitPrice: line.unitPrice,
						discountAmount: line.discountAmount ?? "0",
						taxType: tax?.taxType ?? "vat_exempt",
						taxRate: tax?.rate,
						vatInclusive,
						vatExemptionRate: originalRate,
					},
				],
				sellerIsNonVat,
				statutoryDiscountEligible: pwdEligible,
			})
			if (!calculated.isComplete) throw new BadRequestException(calculated.errors.join(" "))
			const result = calculated.lines[0]!
			grossAmount += parseInvoiceMoneyCents(result.grossAmount)!
			discountAmount += parseInvoiceMoneyCents(result.discountAmount)!
			vatableAmount += parseInvoiceMoneyCents(calculated.vatableSales)!
			vatExemptAmount += parseInvoiceMoneyCents(calculated.vatExemptSales)!
			zeroRatedAmount += parseInvoiceMoneyCents(calculated.vatZeroRatedSales)!
			outputVatAmount += parseInvoiceMoneyCents(result.vatAmount)!
			netAmount += parseInvoiceMoneyCents(calculated.netAmount)!
			statutoryDiscountAmount += parseInvoiceMoneyCents(calculated.scPwdDiscount)!

			const lineDescription =
				line.description?.trim() || product?.description || product?.name || `Line ${index + 1}`

			const costPerUnit = product?.type === "product" ? toNumber(product.cost) : 0
			const cogsAmount = round2(costPerUnit * quantity)

			return {
				lineNo: index + 1,
				productServiceId: product?.id ?? line.productServiceId ?? null,
				unit: line.unit?.trim() || "unit",
				description: lineDescription,
				quantity: result.quantity,
				unitPrice: result.unitPrice,
				discountAmount: result.discountAmount,
				taxConfigId: taxConfigId ?? null,
				taxType: tax?.taxType ?? null,
				vatInclusive,
				vatAmount: result.vatAmount,
				netAmount: result.netAmount,
				grossAmount: result.grossAmount,
				cogsAmount: cogsAmount.toFixed(2),
				revenueAmount: result.revenueAmount,
				outputVatAmount: result.vatAmount,
				inventoryReduction: cogsAmount.toFixed(2),
				salesAccountId: product?.salesAccountId ?? null,
				inventoryAccountId: product?.inventoryAccountId ?? null,
				cogsAccountId: product?.cogsAccountId ?? null,
				productType: product?.type ?? null,
			}
		})

		const enteredVat = parseInvoiceMoneyCents(additionalVat ?? "0")
		if (
			[grossAmount, discountAmount, netAmount, outputVatAmount].some(
				value => value > 9_999_999_999_999_999n
			)
		)
			throw new BadRequestException("The invoice exceeds the supported monetary limit.")
		if (
			enteredVat === null ||
			(enteredVat > 0n && enteredVat !== parseInvoiceMoneyCents(invoiceMoney(outputVatAmount)))
		)
			throw new BadRequestException(
				"VAT is calculated from the invoice lines; remove the separate additional VAT adjustment."
			)
		return {
			statutoryDiscountAmount: invoiceMoney(statutoryDiscountAmount),
			sellerVatRegistrationType: companyVatRegistrationType(company as CompanyRow),
			grossAmount: invoiceMoney(grossAmount),
			discountAmount: invoiceMoney(discountAmount),
			vatableAmount: invoiceMoney(vatableAmount),
			vatExemptAmount: invoiceMoney(vatExemptAmount),
			zeroRatedAmount: invoiceMoney(zeroRatedAmount),
			outputVatAmount: invoiceMoney(outputVatAmount),
			netAmount: invoiceMoney(netAmount),
			lines,
		}
	}

	private async buildPostingAggregates(
		companyId: string,
		totals: ComputedTotals,
		documentType: "sales_invoice" | "service_invoice"
	) {
		const receivableAccountId = await this.getPostingAccountId(
			this.db,
			companyId,
			"1100",
			"accounts receivable"
		)
		const defaultRevenueAccountId = totals.lines.some(line => !line.salesAccountId)
			? await this.getPostingAccountId(
					this.db,
					companyId,
					documentType === "service_invoice" ? "4010" : "4000",
					`${documentType === "service_invoice" ? "service" : "sales"} revenue for manually entered invoice lines`
				)
			: null

		const aggregates = new Map<number, AccountAggregate>()
		const addDebit = (accountId: number, amount: number) => {
			const current = aggregates.get(accountId) ?? { accountId, debit: 0, credit: 0 }
			current.debit = round2(current.debit + amount)
			aggregates.set(accountId, current)
		}
		const addCredit = (accountId: number, amount: number) => {
			const current = aggregates.get(accountId) ?? { accountId, debit: 0, credit: 0 }
			current.credit = round2(current.credit + amount)
			aggregates.set(accountId, current)
		}

		addDebit(receivableAccountId, toNumber(totals.netAmount))

		for (const line of totals.lines) {
			const revenue = toNumber(line.revenueAmount)
			const vat = toNumber(line.outputVatAmount)
			const cogs = toNumber(line.cogsAmount)
			const inventory = toNumber(line.inventoryReduction)
			if (revenue > 0.009) {
				const revenueAccountId = line.salesAccountId ?? defaultRevenueAccountId
				if (!revenueAccountId)
					throw new BadRequestException("Posting blocked: sales account mapping is missing.")
				addCredit(revenueAccountId, revenue)
			}
			if (!line.taxConfigId && vat > 0.009)
				addCredit(
					await this.getPostingAccountId(
						this.db,
						companyId,
						"2100",
						"recorded historical output VAT"
					),
					vat
				)
			if (line.taxConfigId && vat > 0.009) {
				const tax = await this.db
					.select({ outputVatAccountId: taxConfigurations.outputVatAccountId })
					.from(taxConfigurations)
					.where(eq(taxConfigurations.id, line.taxConfigId))
					.limit(1)
				const accountId = tax[0]?.outputVatAccountId
				if (!accountId) {
					throw new BadRequestException("Posting blocked: output VAT account mapping is missing.")
				}
				addCredit(accountId, vat)
			}
			if (line.cogsAccountId && cogs > 0.009) addDebit(line.cogsAccountId, cogs)
			if (line.inventoryAccountId && inventory > 0.009)
				addCredit(line.inventoryAccountId, inventory)
		}

		return Array.from(aggregates.values())
	}

	private async getPostingAccountId(
		db: any,
		companyId: string,
		accountCode: string,
		purpose: string
	) {
		const [account] = await db
			.select({ id: chartOfAccounts.id })
			.from(chartOfAccounts)
			.where(
				and(
					eq(chartOfAccounts.companyId, companyId),
					eq(chartOfAccounts.accountCode, accountCode),
					eq(chartOfAccounts.isActive, true)
				)
			)
			.limit(1)
		if (!account) {
			throw new BadRequestException(
				`Posting blocked: active account ${accountCode} is required for ${purpose}.`
			)
		}
		return account.id
	}

	private async hydrateInvoices(rows: SalesInvoiceRow[]): Promise<SalesInvoiceOutput[]> {
		if (rows.length === 0) return []

		const invoiceIds = rows.map(row => row.id)
		const canonicalEntryIds = rows
			.map(row => row.canonicalJournalEntryId)
			.filter((id): id is number => typeof id === "number")
		const [lineRows, paymentRows, batchRows, bookRows] = await Promise.all([
			this.db
				.select()
				.from(salesInvoiceLines)
				.where(inArray(salesInvoiceLines.salesInvoiceId, invoiceIds))
				.orderBy(salesInvoiceLines.salesInvoiceId, salesInvoiceLines.lineNo),
			this.db
				.select()
				.from(salesPayments)
				.where(inArray(salesPayments.salesInvoiceId, invoiceIds))
				.orderBy(desc(salesPayments.receivedAt), desc(salesPayments.id)),
			canonicalEntryIds.length
				? this.db
						.select({
							journalEntryId: journalBatches.journalEntryId,
							batchNo: journalBatches.batchNo,
						})
						.from(journalBatches)
						.where(inArray(journalBatches.journalEntryId, canonicalEntryIds))
				: Promise.resolve([]),
			canonicalEntryIds.length
				? this.db
						.select({
							id: looseleafSourceDocuments.id,
							canonicalJournalEntryId: looseleafSourceDocuments.canonicalJournalEntryId,
						})
						.from(looseleafSourceDocuments)
						.where(inArray(looseleafSourceDocuments.canonicalJournalEntryId, canonicalEntryIds))
				: Promise.resolve([]),
		])

		const lineMap = new Map<number, SalesInvoiceLineRow[]>()
		for (const line of lineRows) {
			const lines = lineMap.get(line.salesInvoiceId) ?? []
			lines.push(line)
			lineMap.set(line.salesInvoiceId, lines)
		}

		const paymentMap = new Map<number, SalesPaymentRow[]>()
		for (const payment of paymentRows) {
			const payments = paymentMap.get(payment.salesInvoiceId) ?? []
			payments.push(payment)
			paymentMap.set(payment.salesInvoiceId, payments)
		}
		const batchMap = new Map(
			batchRows
				.filter(row => typeof row.journalEntryId === "number")
				.map(row => [row.journalEntryId as number, row.batchNo])
		)
		const bookMap = new Map<number, number[]>()
		for (const book of bookRows) {
			if (typeof book.canonicalJournalEntryId !== "number") continue
			const ids = bookMap.get(book.canonicalJournalEntryId) ?? []
			ids.push(book.id)
			bookMap.set(book.canonicalJournalEntryId, ids)
		}

		return rows.map(row => {
			const payments = paymentMap.get(row.id) ?? []
			const documentType = normalizedInvoiceDocumentType(row.documentType)
			const documentLabel = documentLabelForType(documentType)
			const enteredAdditionalVat = toNumber(row.additionalVat)
			return {
				id: row.id,
				sellerVatRegistrationType: row.sellerVatRegistrationType ?? null,
				companyId: row.companyId,
				branchId: row.branchId,
				terminalId: row.terminalId,
				customerId: row.customerId,
				cashierId: row.cashierId,
				receiptNo: row.receiptNo,
				invoiceNo: row.invoiceNo,
				recordOrigin: (row.recordOrigin === "historical" ? "historical" : "system_issued") as
					"historical" | "system_issued",
				originalInvoiceNo: row.recordOrigin === "historical" ? row.invoiceNo : null,
				sourceReference: row.sourceReference ?? null,
				sourceCustomerName: row.sourceCustomerName ?? null,
				sourceCustomerTin: row.sourceCustomerTin ?? null,
				sourceCustomerAddress: row.sourceCustomerAddress ?? null,
				evidenceType: row.evidenceType as "client_ledger_extract" | "original_invoice" | null,
				historicalFactsConfirmed: row.historicalFactsConfirmed ?? false,
				historicalReceivableConfirmed: row.historicalReceivableConfirmed ?? false,
				historicalSellerVatRegistrationType:
					row.recordOrigin === "historical" &&
					(row.sellerVatRegistrationType === "vat" || row.sellerVatRegistrationType === "non_vat")
						? row.sellerVatRegistrationType
						: null,
				primaryDocumentNo:
					row.recordOrigin === "historical"
						? row.invoiceNo || "Unconfirmed historical reference"
						: primaryDocumentNo(row.receiptNo, row.invoiceNo),
				documentType,
				documentLabel,
				transactionNo: row.transactionNo,
				transactionDate: toDateOnly(row.transactionDate),
				dueDate: toDateOnly(row.dueDate),
				salesType: row.salesType,
				businessStyle: row.businessStyle,
				terms: row.terms,
				oscaPwdIdNo: row.oscaPwdIdNo,
				discountBeneficiaryName: row.discountBeneficiaryName,
				discountBeneficiaryAddress: row.discountBeneficiaryAddress,
				cardholderSignature: row.cardholderSignature,
				status: row.status,
				paymentStatus:
					row.recordOrigin === "historical" && row.status === "draft"
						? "unconfirmed"
						: toNumber(row.amountPaid) <= 0.009
							? "unpaid"
							: toNumber(row.balanceDue) <= 0.009
								? "paid"
								: "partially_paid",
				postingStatus: derivePostingStatus(row.status),
				notes: row.notes,
				grossAmount: toNumericString(row.grossAmount),
				discountAmount: toNumericString(row.discountAmount),
				vatableAmount: toNumericString(row.vatableAmount),
				vatExemptAmount: toNumericString(row.vatExemptAmount),
				zeroRatedAmount: toNumericString(row.zeroRatedAmount),
				outputVatAmount: toNumericString(row.outputVatAmount),
				netAmount: toNumericString(row.netAmount),
				scPwdDiscount: toNumericString(row.scPwdDiscount),
				withholdingTax: toNumericString(row.withholdingTax),
				additionalVat: enteredAdditionalVat.toFixed(2),
				totalAmountDue: computeTotalAmountDue({
					netAmount: row.netAmount,
					outputVatAmount: row.outputVatAmount,
					scPwdDiscount: row.scPwdDiscount,
					withholdingTax: row.withholdingTax,
					additionalVat: enteredAdditionalVat,
				}),
				amountPaid: toNumericString(row.amountPaid),
				balanceDue: toNumericString(row.balanceDue),
				canonicalJournalEntryId: row.canonicalJournalEntryId,
				batchNo: row.canonicalJournalEntryId
					? (batchMap.get(row.canonicalJournalEntryId) ?? null)
					: null,
				bookRecordIds: row.canonicalJournalEntryId
					? (bookMap.get(row.canonicalJournalEntryId) ?? [])
					: [],
				postedAt: row.postedAt ? toTimestamp(row.postedAt) : null,
				printedAt: row.printedAt ? toTimestamp(row.printedAt) : null,
				createdAt: toTimestamp(row.createdAt),
				updatedAt: toTimestamp(row.updatedAt),
				lineItems: (lineMap.get(row.id) ?? []).map(line => ({
					id: line.id,
					lineNo: line.lineNo,
					productServiceId: line.productServiceId,
					unit: line.unit,
					description: line.description,
					quantity: toNumericString(line.quantity),
					unitPrice: toNumericString(line.unitPrice),
					discountAmount: toNumericString(line.discountAmount),
					taxConfigId: line.taxConfigId,
					taxType: line.taxType,
					vatInclusive: line.vatInclusive,
					vatAmount: toNumericString(line.outputVatAmount),
					netAmount: toNumericString(line.netAmount),
					grossAmount: toNumericString(line.grossAmount),
				})),
				payments: payments.map(payment => ({
					id: payment.id,
					paymentMethod: payment.paymentMethod,
					amount: toNumericString(payment.amount),
					referenceNo: payment.referenceNo,
					receivedAt: toTimestamp(payment.receivedAt),
					receivedById: payment.receivedById,
				})),
			}
		})
	}

	private async getInvoiceRow(id: number) {
		const [invoice] = await this.db
			.select()
			.from(salesInvoices)
			.where(eq(salesInvoices.id, id))
			.limit(1)
		if (!invoice) throw new NotFoundException(`Sales invoice #${id} not found.`)
		return invoice
	}

	private async assertHistoricalActor(companyId: string, actorId?: string, client: any = this.db) {
		const actor = await requireCompanyActor(actorId)
		if (actor.companyId !== companyId)
			throw new NotFoundException("Historical invoice not found in this company workspace.")
		const query = client
			.select({ role: users.role, isAdmin: users.isAdmin })
			.from(users)
			.where(
				and(
					eq(users.id, actor.id),
					eq(users.companyId, homeCompanyForWorkspace(actor.id, companyId)),
					eq(users.isSuspended, false),
					isNull(users.lockedAt),
					eq(users.mustChangePassword, false)
				)
			)
			.limit(1)
		const [homeWorkspaceUser] = await (client === this.db ? query : query.for("share"))
		const current = workspaceUser(actor.id, homeWorkspaceUser)
		if (!current || !canWriteCompanyAccounting({ ...actor, ...current }))
			throw new ForbiddenException("Accounting write access is required for historical records.")
		const { assertActionPageAccess } = await import("@/common/security/page-access")
		await assertActionPageAccess(
			{ ...actor, ...current },
			{ routes: ["/accounting/sales-invoice"] },
			{}
		)
		return actor
	}

	private async resolveUserCompanyId(actorId: string) {
		return (await requireCompanyActor(actorId)).companyId
	}

	private async assertCompany(companyId: string, actorId: string) {
		if (companyId !== (await this.resolveUserCompanyId(actorId)))
			throw new NotFoundException("Sales invoice not found in this company workspace.")
	}

	private async findInvoiceByTransactionNo(transactionNo: string, companyId: string) {
		const [invoice] = await this.db
			.select()
			.from(salesInvoices)
			.where(
				and(eq(salesInvoices.transactionNo, transactionNo), eq(salesInvoices.companyId, companyId))
			)
			.limit(1)
		return invoice ?? null
	}

	private async getBranch(id: number) {
		const [branch] = await this.db.select().from(branches).where(eq(branches.id, id)).limit(1)
		if (!branch) throw new NotFoundException(`Branch #${id} not found.`)
		return branch
	}

	private async getDefaultQlegalBranch(companyId: string) {
		const [branch] = await this.db
			.select()
			.from(branches)
			.where(
				and(
					eq(branches.companyId, companyId),
					eq(branches.isActive, true),
					eq(branches.status, "active")
				)
			)
			.orderBy(desc(branches.isHeadOffice), branches.id)
			.limit(1)
		if (!branch) throw new BadRequestException("No active branch is configured for Quanby sales.")
		return branch
	}

	private async getTerminal(id: number) {
		const [terminal] = await this.db
			.select()
			.from(posTerminals)
			.where(eq(posTerminals.id, id))
			.limit(1)
		if (!terminal) throw new NotFoundException(`Terminal #${id} not found.`)
		return terminal
	}

	private async getDefaultQlegalTerminal(branchId: number) {
		const [terminal] = await this.db
			.select()
			.from(posTerminals)
			.where(
				and(
					eq(posTerminals.branchId, branchId),
					eq(posTerminals.isActive, true),
					eq(posTerminals.status, "active")
				)
			)
			.orderBy(posTerminals.id)
			.limit(1)
		if (!terminal) {
			throw new BadRequestException("No active POS terminal is configured for Quanby sales.")
		}
		return terminal
	}

	private async getCompany(companyId: string) {
		const [company] = await this.db
			.select()
			.from(companies)
			.where(eq(companies.id, companyId))
			.limit(1)
		if (!company) throw new NotFoundException(`Company ${companyId} not found.`)
		return company
	}

	private mapReceiptTemplate(
		row: ReceiptTemplateRow | null,
		company: CompanyRow,
		templateType: ReceiptTemplateType
	) {
		const typeDefaults = receiptTemplateDefaultsByType[templateType]
		const companyDefaults = {
			templateType,
			brandName: company.tradeName || company.legalName || "",
			brandSubtitle: company.legalName || "",
			logoUrl: company.logoUrl || "",
			logoAlt:
				company.logoAlt ||
				(company.tradeName || company.legalName
					? `${company.tradeName || company.legalName} logo`
					: ""),
			sellerRegisteredName: company.legalName || "",
			sellerTin: publicCompanyTin(company.tin),
			sellerAddress: replaceLegacyQuanbyTemplateValue(company.businessAddress, ""),
			documentTitle:
				templateType === "payment_receipt"
					? "Payment Receipt"
					: defaultReceiptTemplate.documentTitle,
		}
		const template = row ?? {
			id: null,
			companyId: company.id,
			...defaultReceiptTemplate,
			...companyDefaults,
			...typeDefaults,
			createdAt: null,
			updatedAt: null,
		}

		return {
			id: template.id,
			companyId: template.companyId,
			invoiceNumberDigits: normalizeInvoiceNumberDigits(company.invoiceNumberDigits),
			templateType: template.templateType,
			sellerVatRegistrationType: companyVatRegistrationType(company),
			brandName: replaceLegacyQuanbyTemplateValue(template.brandName, companyDefaults.brandName),
			brandSubtitle: replaceLegacyQuanbyTemplateValue(
				template.brandSubtitle,
				companyDefaults.brandSubtitle
			),
			logoUrl: replaceLegacyQuanbyTemplateValue(template.logoUrl, companyDefaults.logoUrl),
			logoAlt: replaceLegacyQuanbyTemplateValue(template.logoAlt, companyDefaults.logoAlt),
			sellerRegisteredName: replaceLegacyQuanbyTemplateValue(
				template.sellerRegisteredName,
				companyDefaults.sellerRegisteredName
			),
			sellerTin: publicCompanyTin(
				replaceLegacyQuanbyTemplateValue(
					publicCompanyTin(template.sellerTin),
					companyDefaults.sellerTin
				)
			),
			sellerAddress: replaceLegacyQuanbyTemplateValue(
				template.sellerAddress,
				companyDefaults.sellerAddress
			),
			documentTitle: template.documentTitle,
			accentColor: RECEIPT_TEMPLATE_ACCENT_COLOR,
			footerHtml: template.footerHtml,
			showVatBreakdown: template.templateType === "vat_invoice" ? template.showVatBreakdown : false,
			showDraftBadge: template.showDraftBadge,
			createdAt: template.createdAt ? toTimestamp(template.createdAt) : null,
			updatedAt: template.updatedAt ? toTimestamp(template.updatedAt) : null,
		}
	}

	private async getCustomer(customerId: number) {
		const [customer] = await this.db
			.select()
			.from(customers)
			.where(eq(customers.id, customerId))
			.limit(1)
		if (!customer) throw new NotFoundException(`Customer ${customerId} not found.`)
		return customer
	}
}
