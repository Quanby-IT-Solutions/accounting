import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	HttpException,
	Inject,
	Injectable,
	Logger,
	NotFoundException,
	Optional,
	ServiceUnavailableException,
} from "@nestjs/common"
import { createHash, createHmac, hkdfSync, randomUUID, timingSafeEqual } from "node:crypto"
import { and, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm"
import { z } from "zod"

import { classifyAuthSecret } from "@repo/auth/secret-schema"
import type { VatOnLocalSalesRemittance } from "@repo/contracts"
import {
	acceptRecordedGroupInvoice,
	allocateGroupStatutoryDiscount,
	applyGroupDiscountToTotals,
	BUYER_LINK_TTL_MS,
	buyerAccessExpired,
	buyerAccessPermanent,
	buyerEmailError,
	claimReservedOfficialNumber,
	fiveDigitBranchCode,
	groupInvoiceFigures,
	HEAD_OFFICE_SERIES_CODE,
	manualDowntimeInvoice,
	seriesBranchCode,
	SHARED_BILL_FOOD_REQUIRED,
	sharedBillFoodBase,
	takeNextSerial,
	type StoredGroupDiscountAllocation,
} from "@repo/contracts/bir-functional"
import { hashBuyerAccessToken, newBuyerAccessToken } from "@repo/contracts/buyer-access-token"
import {
	calculateInvoiceAmounts,
	invoiceMoney,
	parseInvoiceMoneyCents,
} from "@repo/contracts/invoice-calculation"
import { formatOfflineInvoiceReference } from "@repo/contracts/offline-invoice"
import { BRAND_IDENTITY } from "@repo/contracts/product-identity"
import {
	BENEFICIARY_ID_TYPES,
	cleanReceiptHtml,
	deriveRecordedNonVatSalesBreakdown,
	formatInvoiceNumber,
	isValidInvoiceNumberDigits,
	isVatAndPercentageTaxExemptSale,
	normalizeInvoiceNumberDigits,
	normalizePaymentReceiptTitle,
	officialInvoiceTemplateType,
	RECEIPT_TEMPLATE_ACCENT_COLOR,
	registeredSellerTin,
	sanitizeReceiptLogoUrl,
	type BeneficiaryIdType,
	type ReceiptPreviewData,
	type ReceiptTaxTreatment,
	type ReceiptTemplateSettings,
	type SellerVatRegistrationType,
	type StatutoryDiscountBreakdownRow,
} from "@repo/contracts/receipt-template"
import { BuyerEmailMessageSchema } from "@repo/contracts/src/modules/v1/einvoice-functional/einvoice-functional.schema"
import {
	VatRemittanceReferencesSchema,
	WithholdingTaxAllocationSchema,
	type VatRemittanceReferences,
	type WithholdingTaxAllocation,
} from "@repo/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema"
import {
	commitStatutoryBenefitUsage,
	createStatutoryBenefitState,
	resolveStatutoryLineBenefit,
	STATUTORY_POLICY_VERSION,
	type RecordedStatutoryBenefitVerification,
} from "@repo/contracts/statutory-benefits"
import { createDBClient, type DBClient } from "@repo/db/client"
import {
	auditLogs,
	branchDocumentSeries,
	branches,
	buyerInvoiceLinks,
	chartOfAccounts,
	companies,
	customers,
	documentSeries,
	journalBatches,
	looseleafSourceDocuments,
	offlineNumberBlocks,
	offlineNumberUsage,
	posTerminals,
	productsServices,
	receiptTemplates,
	salesDiscounts,
	salesInvoiceLines,
	salesInvoices,
	salesPayments,
	salesReturns,
	taxConfigurations,
	users,
} from "@repo/db/schema"
import {
	DATABASE_UPDATE_MESSAGE,
	isMissingSchemaError,
	schemaCapability,
} from "@repo/db/schema-capability"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { salesInvoiceAuditEvent, salesInvoiceAuditValues } from "@/common/audit/sales-invoice-audit"
import { publicCompanyTin } from "@/common/company/company-identity"
import {
	parsePhilippineBusinessDate,
	philippineDateOnly,
} from "@/common/dates/philippine-business-date"
import { loadSystemProviderProfile } from "@/common/provider/system-provider-profile"
import { RealtimeBusService } from "@/common/realtime/realtime-bus.service"
import {
	canWriteCompanyAccounting,
	isPlatformAdministrator,
	requireCompanyActor,
	type CurrentActor,
} from "@/common/security/actor-policy"
import {
	assertRecordBranch,
	requireCompanyBranchScope,
	type CompanyBranchScope,
} from "@/common/security/company-branch-scope"
import { homeCompanyForWorkspace, workspaceUser } from "@/common/security/workspace-user"
import { loadRbeTaxRegime } from "@/common/tax/rbe-tax-regime"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"
import { BIR_EIS_CAPTURE, type EisInvoiceCapture } from "@/modules/bir-eis/eis-capture-token"
import { canClassifyEspOwnBilling } from "@/modules/bir-eis/eis-reporting-scope"
import type { InvoicePostingCostLine } from "@/modules/document-archive/archive-types"
import { DocumentArchiveService } from "@/modules/document-archive/document-archive.service"
import {
	printedInvoiceQrExpiry,
	printedInvoiceQrUrl,
	printedInvoiceTokenId,
	verifyPrintedInvoiceToken,
} from "@/modules/document-archive/invoice-printed-qr"
import {
	approvedSeriesRange,
	invoiceSeriesCode,
	loadBranchSeries,
	printedSeriesPrefix,
	selectIssuingSeries,
	storedSeriesFacts,
	type SeriesFacts,
} from "@/modules/document-archive/issuing-series"
import { CanonicalPostingService } from "@/modules/v1/accounting-engine/canonical-posting.service"
import {
	assertNoPrintedSeriesCollision,
	type PrintedSeriesNamespace,
} from "@/modules/v1/einvoice-functional/branch-series-policy"
import { PaymentsService } from "@/modules/v1/payments/payments.service"
import {
	assertOfflineNumberReservationAllowed,
	firstUnreservedNumber,
	isOfflineIssuedInvoice,
	OFFLINE_ISSUE_TRANSACTION_PREFIX,
	offlineNumberReservationEnabled,
} from "@/modules/v1/sales-controls/offline-number-reservation-policy"
import {
	assertOfflineFinalIssuanceAllowed,
	assertPaperInvoiceRecoveryAllowed,
} from "@/modules/v1/sales-controls/paper-recovery-policy"
import { EmailService } from "@/modules/v1/users/email.service"
import { writeOfflineReceipt } from "@/modules/v1/workspace-data/offline-receipts"
import type { OfflineInvoiceMetadata } from "@/modules/v1/workspace-data/offline.model"
import {
	draftHoldsNoNumber,
	draftReceiptNo,
	recordedInvoiceNo,
	UNNUMBERED_DRAFT_LABEL,
} from "@/utils/draft-invoice-number"

import { takeHeldDraftNumber } from "./draft-number-reuse"
import { computeHistoricalInvoiceTotals, historicalInvoiceFacts } from "./historical-invoice.rules"
import { shouldAutoPostInvoice, type CreateInvoiceOptions } from "./invoice-create-options"
import { invoiceBuyerName, invoiceCashPaid } from "./invoice-detail-fields"
import { assertBenefitIssuanceDate, invoiceDateAtBoundary } from "./invoice-issuance-date"
import { ensureInvoicePostingAccount } from "./invoice-posting-accounts"
import { resolveInvoicePostingTaxLines } from "./invoice-posting-tax"
import {
	assertRegisterAccess,
	invoiceSourceOf,
	isRegisterRequest,
	registerConditions,
} from "./invoice-register"
import { lockAndLoadStatutoryBenefitVerification } from "./invoice-statutory-benefits"
import {
	groupSalesSummary,
	InvoicePreviewRefused,
	invoiceTotalsPreview,
	lineRefusals,
	previewInvoiceError,
	type SalesSummary,
} from "./invoice-totals-preview"
import {
	recordOfflineNumberChange,
	resolveOfflineNumberClaim,
	type PendingNumberChange,
} from "./offline-number-claim"
import {
	latestLocalSalesEvidence,
	localSalesTaxForLine,
	readLocalSalesEvidence,
	summarizeVatOnLocalSales,
	validateLocalSalesBuyer,
	validateLocalSalesSelection,
	validateVatRemittanceReferences,
	type LocalSalesEvidence,
} from "./vat-on-local-sales"

type SalesInvoiceOutput = V1Outputs["salesInvoices"]["list"][number]
type BuyerAccessMode = NonNullable<SalesInvoiceOutput["buyerAccessModes"]>[number]
type BuyerEmailMessage = z.infer<typeof BuyerEmailMessageSchema>
const buyerAccessModeOrder: readonly BuyerAccessMode[] = ["email", "link", "qr", "legacy"]
const buyerShareAuditProtocol = "buyer-invoice-share-v1"
const buyerDeliveryAuditTimestamp = z.iso.datetime({ offset: true })
const isBuyerDocumentOpen = sql`(a.action = 'read' AND a.new_values->>'accessMethod' = 'buyer-link')`
const isBuyerEmailLinkClick = sql`(a.action = 'read' AND a.new_values->>'accessMethod' = 'buyer-email-link-click')`
// Prior manual shares only recorded expiry. A two-row insert distinguishes the split Link/QR
// release from older, single-token shares without assigning either stored row a channel.
const isBuyerShareCreation = sql`(a.action = 'export' AND (
	a.new_values->>'protocol' = ${buyerShareAuditProtocol}
	OR (a.new_values->>'protocol' IS NULL AND a.activity LIKE 'Buyer invoice sharing link created for %'
		AND EXISTS (
			SELECT 1 FROM buyer_invoice_links l
			WHERE l.company_id = a.company_id AND l.sales_invoice_id::text = a.entity_id
				AND to_char(l.expires_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') = a.new_values->>'expiresAt'
			GROUP BY l.created_at, l.xmin
			HAVING count(*) = 2
		))
))`
type SalesInvoiceListInput = NonNullable<V1Inputs["salesInvoices"]["list"]>
type SalesInvoiceCreateInput = V1Inputs["salesInvoices"]["create"]
type SalesInvoiceTotalsPreviewOutput = V1Outputs["salesInvoices"]["previewTotals"]
type SalesInvoiceUpdateInput = V1Inputs["salesInvoices"]["update"]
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
	eisItemName?: string
	eisNetBase?: string | null
	eisNetDiscount?: string | null
	eisStatutoryDiscountAmount?: string
	eisDiscountCategory?: string
	eisTaxSales?: string
	excludeFromStatutoryBenefit?: boolean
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
	localSalesVatAmount?: string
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
	statutoryBenefitVerification?: RecordedStatutoryBenefitVerification | null
	statutoryDiscountBreakdown?: StatutoryDiscountBreakdownRow[] | null
	sellerVatRegistrationType: SellerVatRegistrationType
	grossAmount: string
	discountAmount: string
	vatableAmount: string
	vatExemptAmount: string
	zeroRatedAmount: string
	outputVatAmount: string
	netAmount: string
	statutoryDiscountAmount?: string
	groupDiscountAllocation?: StoredGroupDiscountAllocation | null
	salesSummary?: SalesSummary
	lines: ComputedLine[]
}

type AccountAggregate = {
	accountId: number
	debit: number
	credit: number
}

type VerifiedBenefitContext = {
	verification: RecordedStatutoryBenefitVerification
	beneficiaryType: BeneficiaryIdType
	beneficiaryIdNo: string
	transactionDate: string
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

const QUANBY_CUSTOMER_NO = "QUANBY"
const QUANBY_PLATFORM_FEE_SKU = "QUANBY-PLATFORM-FEE"
const QUANBY_TRANSACTION_PREFIX = "QUANBY"
const QLEGAL_SALES_INVOICE_PREFIX = "QLEGAL-SI"

const BUYER_LINK_MODE_PREFIXES = { email: "b1e_", link: "b1l_", qr: "b1q_" } as const
type BuyerLinkMode = keyof typeof BUYER_LINK_MODE_PREFIXES
const buyerShareNonce = z.string().regex(/^[A-Za-z0-9_-]{43}$/)
const buyerShareKeyPurpose = "quanby/invoicing/buyer-share-recovery/v1"
const savedBuyerShareKeyPurpose = "quanby/invoicing/existing-buyer-share/v1"
const savedBuyerShareTokenPattern = /^b2([lq])_([1-9]\d{0,9})_([A-Za-z0-9_-]{43})$/

function buyerShareKey(purpose = buyerShareKeyPurpose) {
	const auth = process.env.BETTER_AUTH_SECRET
	const authSecret = classifyAuthSecret(auth) === "ok" ? auth : undefined
	const signingKey = process.env.BUYER_SHARE_SIGNING_SECRET?.trim()
	const dedicated =
		signingKey && buyerShareNonce.safeParse(signingKey).success ? signingKey : undefined
	// Keep previously recoverable shares tied to the key that issued them.
	const secret =
		purpose === savedBuyerShareKeyPurpose ? (dedicated ?? authSecret) : (authSecret ?? dedicated)
	return secret ? Buffer.from(hkdfSync("sha256", secret, "", purpose, 32)) : null
}

function canRevealBuyerShare(actor: CurrentActor) {
	return (
		actor.workspaceRole !== "viewer" &&
		(canWriteCompanyAccounting(actor) || isPlatformAdministrator(actor.id))
	)
}

function buyerShareBase(source: string) {
	try {
		const base = new URL(source)
		if (
			!["http:", "https:"].includes(base.protocol) ||
			base.username ||
			base.password ||
			base.search ||
			source.includes("#")
		)
			return null
		base.pathname = `${base.pathname.replace(/[/]+/g, "/").replace(/[/]+$/, "")}/`
		return base
	} catch {
		return null
	}
}

function recoverBuyerShareTokens(
	key: Buffer,
	invoice: Pick<SalesInvoiceOutput, "companyId" | "id">,
	nonce: string,
	base: URL
) {
	const token = (mode: "link" | "qr") =>
		BUYER_LINK_MODE_PREFIXES[mode] +
		createHmac("sha256", key)
			.update(JSON.stringify([invoice.companyId, invoice.id, nonce, base.href, mode]))
			.digest("base64url")
	return { linkToken: token("link"), qrToken: token("qr") }
}

function savedBuyerShareToken(
	key: Buffer,
	grant: {
		id: number
		companyId: string
		salesInvoiceId: number
		tokenHash: string
		expiresAt: Date
	},
	mode: "link" | "qr"
) {
	const signature = createHmac("sha256", key)
		.update(
			JSON.stringify([
				"existing-buyer-share-v1",
				grant.id,
				grant.companyId,
				grant.salesInvoiceId,
				grant.tokenHash,
				grant.expiresAt.toISOString(),
				mode,
			])
		)
		.digest("base64url")
	return `b2${mode === "qr" ? "q" : "l"}_${grant.id}_${signature}`
}

function buyerTokenDeliveryMode(token: string): BuyerLinkMode | undefined {
	// Legacy tokens are the unprefixed 43-character base64url encoding of 32 random bytes.
	if (token.length !== 47) return undefined
	const prefix = token.slice(0, 4)
	if (prefix === BUYER_LINK_MODE_PREFIXES.email) return "email"
	if (prefix === BUYER_LINK_MODE_PREFIXES.link) return "link"
	if (prefix === BUYER_LINK_MODE_PREFIXES.qr) return "qr"
	return undefined
}

function toDateInput(value?: string | null) {
	if (!value || value.trim().length === 0) return null
	const date = new Date(value)
	return Number.isNaN(date.getTime()) ? null : date
}

function toDateOnly(value: Date | null | undefined) {
	return value ? philippineDateOnly(value) : null
}

function dateOnlyValue(value: string | null | undefined) {
	if (!value) return null
	return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null
}

function recordedSalesChannel(
	value: unknown
): NonNullable<SalesInvoiceOutput["salesChannel"]> | null {
	return value === "online" || value === "physical" ? value : null
}

function latestSalesChannelEvidence(invoiceId: SQL, companyId: SQL) {
	return sql`(
		SELECT a.new_values->>'salesChannel' FROM audit_logs a
		WHERE a.company_id=${companyId} AND a.entity_id=${invoiceId}::text
			AND a.module='sales-invoice' AND a.entity_name='sales_invoice'
			AND a.action IN (${"create"}, ${"update"}, ${"post"}) AND a.new_values ? 'salesChannel'
		ORDER BY a.id DESC LIMIT 1
	)`
}

function emptyInvoiceExtras() {
	return {
		salesChannel: null as NonNullable<SalesInvoiceOutput["salesChannel"]> | null,
		vatOnLocalSalesEvidence: null as LocalSalesEvidence | null,
		buyerEmail: null as string | null,
		buyerDeliveryStatus: null as "pending" | "sent" | "failed" | "unknown" | null,
		buyerDeliveryAt: null as string | null,
		sendToBuyerOnPost: false,
		manualSerial: null as string | null,
		downtimeReason: null as string | null,
		downtimeFrom: null as string | null,
		downtimeTo: null as string | null,
		groupDiscountAllocation: null as StoredGroupDiscountAllocation | null,
	}
}

function computedLocalSalesEvidence(
	totals: ComputedTotals,
	remittance: VatOnLocalSalesRemittance | null,
	withholdingTax: string
): LocalSalesEvidence | undefined {
	if (!remittance) return undefined
	const taxableLines = totals.lines.filter(line => line.localSalesVatAmount !== undefined)
	if (!taxableLines.length)
		throw new BadRequestException("Select a 12% taxable line to apply VAT on Local Sales.")
	const vat = taxableLines.reduce(
		(sum, line) => sum + parseInvoiceMoneyCents(line.localSalesVatAmount)!,
		0n
	)
	return {
		summary: summarizeVatOnLocalSales(
			remittance,
			totals.vatableAmount,
			invoiceMoney(vat),
			totals.netAmount,
			withholdingTax
		),
		lineVatAmounts: Object.fromEntries(
			taxableLines.map(line => [line.lineNo, line.localSalesVatAmount!])
		),
	}
}

function companyVatRegistrationType(company: CompanyRow): SellerVatRegistrationType {
	return company.businessTaxRegime === "vat" || company.businessTaxRegime === "non_vat"
		? company.businessTaxRegime
		: "unconfigured"
}

function savedInvoiceTaxTreatment(
	invoice: SalesInvoiceOutput,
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
	// Recorded taxable/zero-rated amounts take precedence over incomplete legacy
	// snapshots. Current directory entries never establish a saved classification.
	if (recordedBuckets.length > 1) return "mixed"
	const lineTreatments = invoice.lineItems.map(line => line.taxType ?? undefined)
	const configured = [...new Set(lineTreatments.filter(treatment => treatment !== undefined))]
	const allLinesResolved = lineTreatments.length > 0 && lineTreatments.every(Boolean)
	if (allLinesResolved && configured.length > 1) return "mixed"
	const recorded = recordedBuckets[0]?.treatment
	if (recorded === "vatable" || recorded === "zero_rated") return recorded
	if (sellerRegistration === "non_vat" && invoice.lineItems.some(line => !line.taxType))
		return "non_vat"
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

function distributeCents(total: number, weights: number[]) {
	if (total <= 0 || weights.length === 0) return weights.map(() => 0)
	const safeWeights = weights.map(weight => Math.max(weight, 0))
	const weightSum = safeWeights.reduce((sum, weight) => sum + weight, 0)
	if (weightSum <= 0) return safeWeights.map((_, index) => (index === 0 ? total : 0))
	const shares = safeWeights.map(weight => Math.floor((total * weight) / weightSum))
	const remainder = total - shares.reduce((sum, share) => sum + share, 0)
	const order = safeWeights
		.map((weight, index) => ({ index, residue: (total * weight) % weightSum }))
		.sort((left, right) => right.residue - left.residue || left.index - right.index)
	for (let index = 0; index < remainder; index += 1) {
		const next = order[index]
		if (next) shares[next.index] = (shares[next.index] ?? 0) + 1
	}
	return shares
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

/**
 * `receipt_no` is unique in the company, but branches may share invoice numbers.
 * Outside the head office it carries the branch code. `invoice_no` stays the official number.
 */
function internalReceiptNo(seriesCode: string, invoiceNo: string) {
	return seriesCode === HEAD_OFFICE_SERIES_CODE ? invoiceNo : `${seriesCode}-${invoiceNo}`
}

function primaryDocumentNo(receiptNo: string, invoiceNo: string | null) {
	return recordedInvoiceNo(invoiceNo, receiptNo) || UNNUMBERED_DRAFT_LABEL
}

function documentLabelForType(documentType: string) {
	if (documentType === "invoice") return "Invoice"
	if (documentType === "service_invoice") return "Service Invoice"
	if (documentType === "commercial_invoice") return "Commercial Invoice"
	return "Sales Invoice"
}

function normalizedInvoiceDocumentType(documentType: string | null | undefined) {
	if (documentType === "service_invoice" || documentType === "commercial_invoice")
		return documentType
	return "sales_invoice"
}

/** The series facts an invoice footer prints. A branch row has no id here: its permits have no dates. */
type InvoiceFooterSeries = SeriesFacts & { printedPrefix?: string } & Partial<
		Pick<
			typeof documentSeries.$inferSelect,
			| "id"
			| "atpNo"
			| "atpIssuedAt"
			| "looseLeafPermitNo"
			| "looseLeafPermitIssuedAt"
			| "ptuNo"
			| "dateIssued"
		>
	>

function branchFooterSeries(row: Record<string, any>): InvoiceFooterSeries {
	return {
		...storedSeriesFacts(row),
		printedPrefix: printedSeriesPrefix(row),
		atpNo: row.atp_no,
		ptuNo: row.ptu_no,
	}
}

function formatNewInvoiceNumber(serial: number, digits: number) {
	try {
		return formatInvoiceNumber(serial, digits)
	} catch (error) {
		throw new BadRequestException((error as Error).message)
	}
}

/** INV-7: the refusal for a charge sale to a Cash Only customer. */
export const CASH_ONLY_CHARGE_REFUSAL =
	"This customer is Cash Only. Record a cash sale, or change the customer's credit status before charging."

/** A cash sale may have no customer; a charge sale leaves a receivable, so it needs one. */
export const CHARGE_CUSTOMER_REFUSAL = "Choose a customer for a charge sale."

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

type InvoiceBeneficiaryIdentityInput = {
	beneficiaryIdType?: BeneficiaryIdType | null
	beneficiaryIdNo?: string | null
	oscaPwdIdNo?: string | null
}

/** ID capture is metadata; only the separate legacy input can request its SC/PWD policy. */
function normalizedBeneficiaryIdentity(
	input: InvoiceBeneficiaryIdentityInput,
	existing?: InvoiceBeneficiaryIdentityInput
) {
	const hasType = input.beneficiaryIdType !== undefined
	const hasNumber = input.beneficiaryIdNo !== undefined
	if (hasType !== hasNumber)
		throw new BadRequestException(
			"Provide both beneficiary ID type and number, or clear both with null."
		)
	const identity = hasType
		? {
				beneficiaryIdType: input.beneficiaryIdType ?? null,
				beneficiaryIdNo: input.beneficiaryIdNo?.trim() || null,
			}
		: undefined
	if (
		identity &&
		(Boolean(identity.beneficiaryIdType) !== Boolean(identity.beneficiaryIdNo) ||
			(identity.beneficiaryIdType && !BENEFICIARY_ID_TYPES.includes(identity.beneficiaryIdType)) ||
			(identity.beneficiaryIdNo?.length ?? 0) > 120)
	)
		throw new BadRequestException(
			"Enter a valid beneficiary ID type and number of at most 120 characters."
		)
	const effectiveIdentity = identity ?? existing
	const legacyId = input.oscaPwdIdNo?.trim()
	if (legacyId && effectiveIdentity?.beneficiaryIdType) {
		if (!["senior_citizen", "pwd"].includes(effectiveIdentity.beneficiaryIdType))
			throw new BadRequestException(
				"Automatic SC/PWD discount cannot use a different beneficiary ID category."
			)
		if (effectiveIdentity.beneficiaryIdNo?.trim() !== legacyId)
			throw new BadRequestException(
				"Beneficiary ID number must match the ID used for the automatic SC/PWD discount."
			)
	}
	return identity
}

function normalizeWithholdingTaxAllocation(
	value: WithholdingTaxAllocation | null | undefined,
	withholding: bigint,
	lines: ComputedTotals["lines"]
): WithholdingTaxAllocation | null {
	if (value === null || value === undefined) return null

	const parsed = WithholdingTaxAllocationSchema.safeParse(value)
	if (!parsed.success)
		throw new BadRequestException("Enter valid withholding amounts for the invoice tax classes.")
	const revenueByClass = new Map<ComputedLine["taxType"], bigint>()
	for (const line of lines) {
		const revenue = parseInvoiceMoneyCents(line.revenueAmount)
		if (revenue === null)
			throw new BadRequestException(
				"Invoice line amounts must be valid to allocate withholding tax."
			)
		revenueByClass.set(line.taxType, (revenueByClass.get(line.taxType) ?? 0n) + revenue)
	}

	const allocation: WithholdingTaxAllocation = {}
	let allocated = 0n
	for (const taxType of Object.keys(parsed.data) as (keyof WithholdingTaxAllocation)[]) {
		const amount = parseInvoiceMoneyCents(parsed.data[taxType])
		const revenue = revenueByClass.get(taxType)
		if (amount === null || revenue === undefined || amount > revenue)
			throw new BadRequestException(
				"Allocate withholding to tax classes on this invoice, up to each class's sale amount net of VAT and discounts."
			)
		allocation[taxType] = invoiceMoney(amount)
		allocated += amount
	}
	if (allocated !== withholding)
		throw new BadRequestException(
			"Withholding by tax class must add up to the total withholding tax."
		)
	return allocated === 0n ? null : allocation
}

function normalizedInvoiceAdjustments(
	input: {
		withholdingTax?: string
		withholdingTaxAllocation?: WithholdingTaxAllocation | null
		scPwdDiscount?: string
		oscaPwdIdNo?: string
		statutoryBenefitVerification?: unknown
	},
	totals: Pick<
		ComputedTotals,
		"netAmount" | "outputVatAmount" | "statutoryDiscountAmount" | "lines"
	>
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
	if (sc > 0n && !input.oscaPwdIdNo?.trim() && !input.statutoryBenefitVerification)
		throw new BadRequestException(
			"Verify the eligible discount beneficiary before applying a statutory discount; enter trade discounts on the line items."
		)
	return {
		withholdingTax: invoiceMoney(withholding),
		withholdingTaxAllocation: normalizeWithholdingTaxAllocation(
			input.withholdingTaxAllocation,
			withholding,
			totals.lines
		),
		scPwdDiscount: totals.statutoryDiscountAmount ?? "0.00",
		additionalVat: "0.00",
	}
}

function invoiceNotes(notes: string | null | undefined, allocation?: { remarks?: string } | null) {
	const remark = allocation?.remarks?.trim() ?? ""
	const current = notes?.trim() ?? ""
	if (!remark || current.includes(remark)) return current || null
	return [current, remark].filter(Boolean).join("\n")
}

type PostingRejectionSource = Pick<SalesInvoiceRow, "id" | "companyId" | "branchId" | "terminalId">
type InvoiceValidationOperation = "create" | "update" | "post"
type InvoiceValidationSource = Omit<PostingRejectionSource, "id"> & {
	id: number | null
	status?: SalesInvoiceRow["status"]
	recordOrigin?: SalesInvoiceRow["recordOrigin"]
}

class LocalPostingRejection extends BadRequestException {
	readonly source: PostingRejectionSource

	constructor(
		invoice: PostingRejectionSource,
		readonly reason:
			| "line_items_required"
			| "tax_amounts_changed"
			| "invalid_withholding"
			| "historical_review_required"
			| "posting_validation_failed",
		message: string
	) {
		super(message)
		this.source = {
			id: invoice.id,
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			terminalId: invoice.terminalId,
		}
	}
}

function assertPostingWithholding(
	invoice: PostingRejectionSource &
		Pick<SalesInvoiceRow, "withholdingTax" | "withholdingTaxAllocation">,
	totals: Pick<ComputedTotals, "netAmount" | "outputVatAmount" | "lines">
) {
	const withholding = parseInvoiceMoneyCents(invoice.withholdingTax ?? "0")
	if (withholding === null)
		throw new LocalPostingRejection(
			invoice,
			"invalid_withholding",
			"Posting blocked: enter a valid nonnegative withholding-tax amount."
		)
	if (withholding > 0n) {
		const total = parseInvoiceMoneyCents(totals.netAmount)
		const vat = parseInvoiceMoneyCents(totals.outputVatAmount)
		if (total === null || vat === null || withholding > total - vat)
			throw new LocalPostingRejection(
				invoice,
				"invalid_withholding",
				"Withholding tax cannot exceed the invoice amount net of VAT and discounts."
			)
	}
	try {
		return normalizeWithholdingTaxAllocation(
			invoice.withholdingTaxAllocation,
			withholding,
			totals.lines
		)
	} catch (error) {
		if (!(error instanceof BadRequestException)) throw error
		throw new LocalPostingRejection(invoice, "invalid_withholding", error.message)
	}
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
		documentTitle:
			templateType === "payment_receipt"
				? normalizePaymentReceiptTitle(input.documentTitle)
				: input.documentTitle.trim().slice(0, 60) || defaultReceiptTemplate.documentTitle,
		accentColor: RECEIPT_TEMPLATE_ACCENT_COLOR,
		footerHtml:
			cleanReceiptHtml(input.footerHtml).slice(0, 4000) || defaultReceiptTemplate.footerHtml,
		showVatBreakdown: templateType === "vat_invoice" ? input.showVatBreakdown : false,
		showDraftBadge: input.showDraftBadge,
	}
}

function receiptTemplateAuditControls(template: ReceiptTemplateSettings) {
	const {
		templateType,
		invoiceNumberDigits,
		documentTitle,
		accentColor,
		showVatBreakdown,
		showDraftBadge,
	} = template
	return {
		templateType,
		invoiceNumberDigits,
		documentTitle,
		accentColor,
		showVatBreakdown,
		showDraftBadge,
	}
}

@Injectable()
export class SalesInvoiceOfficialReceiptService {
	private readonly db = createDBClient()
	private readonly logger = new Logger(SalesInvoiceOfficialReceiptService.name)

	constructor(
		private readonly canonicalPosting: CanonicalPostingService,
		private readonly paymentsService: PaymentsService,
		private readonly documentArchive: DocumentArchiveService,
		@Optional() @Inject(BIR_EIS_CAPTURE) private readonly birEis?: EisInvoiceCapture,
		@Optional() private readonly email?: EmailService,
		@Optional() private readonly realtime?: RealtimeBusService
	) {}

	async list(input: SalesInvoiceListInput, actorId: string): Promise<SalesInvoiceOutput[]> {
		// Register mode (INV-1): paged and filtered in the query, grant-checked.
		if (isRegisterRequest(input)) return this.listRegister(input, actorId)
		const scope = await requireCompanyBranchScope(
			actorId,
			{ requestedBranchId: input.branchId },
			this.db
		)
		const companyId = scope.companyId
		const filters = [
			eq(salesInvoices.companyId, companyId),
			input.status ? eq(salesInvoices.status, input.status) : undefined,
			scope.branchId !== null ? eq(salesInvoices.branchId, scope.branchId) : undefined,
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

		const invoices = await this.hydrateInvoices(rows, { credits: true })
		const search = normalizeSearch(input.search)
		const names = search
			? await this.customerNames(rows, scope.companyId)
			: new Map<number, string>()
		const filtered = search
			? invoices.filter(invoice =>
					[
						invoice.transactionNo,
						invoice.receiptNo,
						invoice.invoiceNo ?? "",
						invoice.status,
						String(invoice.customerId ?? ""),
						invoiceBuyerName(invoice, names) ?? "",
					]
						.join(" ")
						.toLowerCase()
						.includes(search)
				)
			: invoices
		return this.withBuyerDeliveryModes(filtered, scope)
	}

	/** Customer names by ID, for the invoices in `rows`. */
	private async customerNames(rows: { customerId: number | null }[], companyId: string) {
		const ids = [
			...new Set(rows.map(row => row.customerId).filter((id): id is number => id !== null)),
		]
		if (!ids.length) return new Map<number, string>()
		const found = await this.db
			.select({ id: customers.id, name: customers.name })
			.from(customers)
			.where(and(inArray(customers.id, ids), eq(customers.companyId, companyId)))
		return new Map(found.map(row => [row.id, row.name] as const))
	}

	private async withBuyerDeliveryModes(
		invoices: SalesInvoiceOutput[],
		scope: CompanyBranchScope
	): Promise<SalesInvoiceOutput[]> {
		if (!invoices.length) return invoices
		const invoiceIds = JSON.stringify(invoices.map(invoice => String(invoice.id)))
		const branchFilter =
			scope.branchId === null
				? sql``
				: sql`AND (a.branch_id IS NULL OR a.branch_id = ${scope.branchId})`
		let events: { invoiceId: string; mode: BuyerAccessMode | "created" | "email-received" }[]
		try {
			const result = await this.db.execute(sql`
				SELECT DISTINCT a.entity_id AS "invoiceId",
					CASE WHEN a.action = 'export' THEN 'created'
						WHEN ${isBuyerEmailLinkClick} THEN 'email-received'
						WHEN a.new_values->>'deliveryMode' IN ('email', 'link', 'qr')
						THEN a.new_values->>'deliveryMode' ELSE 'legacy' END AS mode
				FROM audit_logs a
				WHERE a.company_id = ${scope.companyId}
				${branchFilter}
				AND a.module = 'sales-invoice' AND a.entity_name = 'sales_invoice'
				AND (${isBuyerDocumentOpen} OR ${isBuyerShareCreation} OR ${isBuyerEmailLinkClick})
				AND a.entity_id IN (SELECT jsonb_array_elements_text(${invoiceIds}::jsonb))
			`)
			events = rowsFromExecuteResult(result)
		} catch (error) {
			if (isMissingSchemaError(error)) return invoices
			throw error
		}
		const providerStatusByInvoiceId = await this.buyerEmailProviderStatuses(
			invoices,
			scope.companyId
		)
		const modesByInvoiceId = new Map<string, Set<BuyerAccessMode>>()
		const createdInvoiceIds = new Set<string>()
		const emailReceivedInvoiceIds = new Set<string>()
		for (const { invoiceId, mode } of events) {
			if (mode === "created") {
				createdInvoiceIds.add(invoiceId)
				continue
			}
			if (mode === "email-received") {
				emailReceivedInvoiceIds.add(invoiceId)
				continue
			}
			const modes = modesByInvoiceId.get(invoiceId) ?? new Set<BuyerAccessMode>()
			modes.add(mode)
			modesByInvoiceId.set(invoiceId, modes)
		}
		return invoices.map(invoice => {
			const invoiceId = String(invoice.id)
			const modes = modesByInvoiceId.get(invoiceId)
			return {
				...invoice,
				...(modes
					? { buyerAccessModes: buyerAccessModeOrder.filter(mode => modes.has(mode)) }
					: {}),
				...(createdInvoiceIds.has(invoiceId)
					? { buyerCreatedModes: ["link", "qr"] satisfies SalesInvoiceOutput["buyerCreatedModes"] }
					: {}),
				...(invoice.status !== "draft" &&
				(emailReceivedInvoiceIds.has(invoiceId) || modes?.has("email"))
					? { buyerEmailReceived: true }
					: {}),
				...(providerStatusByInvoiceId.has(invoiceId)
					? { buyerEmailProviderStatus: providerStatusByInvoiceId.get(invoiceId) }
					: {}),
			}
		})
	}

	/**
	 * What the email provider (Resend webhook) last reported for each invoice's latest sent
	 * email. A bounce or spam report outranks an open, and an open outranks delivery, so a
	 * late "delivered" never hides an earlier "opened".
	 */
	private async buyerEmailProviderStatuses(
		invoices: SalesInvoiceOutput[],
		companyId: string
	): Promise<Map<string, NonNullable<SalesInvoiceOutput["buyerEmailProviderStatus"]>>> {
		const statuses = new Map<string, NonNullable<SalesInvoiceOutput["buyerEmailProviderStatus"]>>()
		const sent = invoices.filter(invoice => invoice.buyerDeliveryStatus === "sent")
		if (!sent.length) return statuses
		const ids = JSON.stringify(sent.map(invoice => String(invoice.id)))
		let found: { invoiceId: string; status: string }[]
		try {
			found = rowsFromExecuteResult(
				await this.db.execute(sql`
				SELECT a.new_values->>'salesInvoiceId' AS "invoiceId", a.new_values->>'status' AS status
				FROM audit_logs a
				WHERE a.company_id = ${companyId} AND a.module = 'sales-invoice'
					AND a.entity_name = 'invoice_delivery_events'
					AND a.new_values->>'protocol' = 'buyer-invoice-provider-event-v1'
					AND a.new_values->>'salesInvoiceId' IN (SELECT jsonb_array_elements_text(${ids}::jsonb))
					AND a.entity_id = (
						SELECT max(e.id)::text FROM invoice_delivery_events e
						WHERE e.company_id = a.company_id AND e.status = 'sent'
							AND e.sales_invoice_id::text = a.new_values->>'salesInvoiceId'
					)
			`)
			)
		} catch (error) {
			if (isMissingSchemaError(error)) return statuses
			throw error
		}
		const rank = { delayed: 1, delivered: 2, opened: 3, complained: 4, bounced: 5 } as const
		for (const { invoiceId, status } of found) {
			if (!(status in rank)) continue
			const next = status as keyof typeof rank
			const current = statuses.get(invoiceId)
			if (!current || rank[next] > rank[current]) statuses.set(invoiceId, next)
		}
		return statuses
	}

	/** One page of the invoice register, newest first, with source and buyer. */
	private async listRegister(
		input: SalesInvoiceListInput,
		actorId: string
	): Promise<SalesInvoiceOutput[]> {
		await assertRegisterAccess(actorId)
		const scope = await requireCompanyBranchScope(
			actorId,
			{ requestedBranchId: input.branchId },
			this.db
		)
		const rows = await this.db
			.select()
			.from(salesInvoices)
			.where(
				and(
					eq(salesInvoices.companyId, scope.companyId),
					input.status ? eq(salesInvoices.status, input.status) : undefined,
					scope.branchId !== null ? eq(salesInvoices.branchId, scope.branchId) : undefined,
					input.terminalId ? eq(salesInvoices.terminalId, input.terminalId) : undefined,
					input.customerId ? eq(salesInvoices.customerId, input.customerId) : undefined,
					...registerConditions(input)
				)
			)
			.orderBy(desc(salesInvoices.transactionDate), desc(salesInvoices.id))
			.limit(input.limit!)
			.offset(input.offset ?? 0)
		const invoices = await this.hydrateInvoices(rows, { credits: true })
		const names = await this.customerNames(rows, scope.companyId)
		// The same link, QR and email openings the full list shows.
		return this.withBuyerDeliveryModes(
			invoices.map(invoice => ({
				...invoice,
				source: invoiceSourceOf(invoice),
				buyerName: invoiceBuyerName(invoice, names),
			})),
			scope
		)
	}

	/**
	 * `get` for the invoice detail screens (Release 2 QA): adds the buyer name the
	 * register shows (a picked customer's saved name, "Walk-in Customer", or a
	 * historical source name) and the cash actually collected, which excludes
	 * withholding settled against the invoice.
	 */
	async getDetail(id: number, actorId?: string): Promise<SalesInvoiceOutput> {
		return this.withDetailFields(await this.get(id, actorId))
	}

	/**
	 * The detail the API answers with: the audited read, then the same buyer
	 * name and cash paid as [getDetail].
	 */
	async getAuditedDetailView(id: number, actorId: string): Promise<SalesInvoiceOutput> {
		return this.withDetailFields(await this.getAuditedDetail(id, actorId))
	}

	private async withDetailFields(invoice: SalesInvoiceOutput): Promise<SalesInvoiceOutput> {
		const [customer] =
			invoice.recordOrigin !== "historical" && invoice.customerId !== null
				? await this.db
						.select({ id: customers.id, name: customers.name })
						.from(customers)
						.where(
							and(eq(customers.id, invoice.customerId), eq(customers.companyId, invoice.companyId))
						)
				: []
		const names = new Map(customer ? [[customer.id, customer.name] as const] : [])
		return {
			...invoice,
			buyerName: invoiceBuyerName(invoice, names),
			cashPaid: invoiceCashPaid(invoice.payments),
		}
	}

	async get(id: number, actorId?: string): Promise<SalesInvoiceOutput> {
		const scope = actorId ? await requireCompanyBranchScope(actorId, {}, this.db) : undefined
		return this.loadInvoiceDetail(id, scope)
	}

	async getAuditedDetail(id: number, actorId: string): Promise<SalesInvoiceOutput> {
		const scope = await requireCompanyBranchScope(actorId, {}, this.db)
		const invoice = await this.loadInvoiceDetail(id, scope)
		await this.recordInvoiceJsonAccess(invoice, scope, "invoice-detail")
		return invoice
	}

	private async loadInvoiceDetail(
		id: number,
		scope?: CompanyBranchScope
	): Promise<SalesInvoiceOutput> {
		const row = await this.getInvoiceRow(id, scope)
		if (scope) assertRecordBranch(scope, row)
		const [invoice] = await this.hydrateInvoices([row])
		if (!invoice) throw new NotFoundException(`Sales invoice #${id} not found.`)
		return invoice
	}

	private async recordInvoiceJsonAccess(
		invoice: SalesInvoiceOutput,
		scope: CompanyBranchScope,
		accessMethod: "invoice-detail" | "invoice-preview"
	) {
		const audit = await recordWorkspaceAudit(this.db, {
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			terminalId: invoice.terminalId,
			userId: scope.actor.id,
			actorRole: scope.actor.role,
			action: "read",
			module: "sales-invoice",
			entityName: "sales_invoice",
			entityId: String(invoice.id),
			activity:
				accessMethod === "invoice-detail"
					? "Accessed invoice detail"
					: "Accessed saved invoice preview",
			newValues: {
				accessMethod,
				format: "json",
				status: invoice.status,
				recordOrigin: invoice.recordOrigin,
			},
		}).catch(() => null)
		if (!audit)
			throw new ServiceUnavailableException(
				"The requested invoice access could not be audited. Try again."
			)
	}

	async create(
		input: SalesInvoiceCreateInput,
		options: CreateInvoiceOptions = {},
		actorId?: string
	): Promise<SalesInvoiceOutput> {
		const scope = actorId
			? await requireCompanyBranchScope(
					actorId,
					{ write: true, requestedBranchId: input.branchId, requireConcrete: true },
					this.db
				)
			: undefined
		if (scope) {
			if (input.companyId !== scope.companyId)
				throw new NotFoundException("Invoice not found in this company workspace.")
			input = { ...input, branchId: scope.branchId! }
		}
		const created = await this.withInvoiceValidationAudit(
			scope,
			"create",
			{
				id: null,
				companyId: input.companyId,
				branchId: scope?.branchId ?? null,
				terminalId: null,
				recordOrigin: input.recordOrigin ?? "system_issued",
			},
			() => this.createInvoiceRecord(input, options, scope, actorId)
		)
		const createdInvoice = await this.get(created.id, actorId)
		if (createdInvoice.postingStatus === "posted" && this.emailsBuyerOnPost(createdInvoice))
			await this.deliverBuyerCopy(createdInvoice.id, actorId, true)
		return createdInvoice
	}

	private async createInvoiceRecord(
		input: SalesInvoiceCreateInput,
		options: CreateInvoiceOptions,
		scope: CompanyBranchScope | undefined,
		actorId?: string
	) {
		const historical = input.recordOrigin === "historical"
		if (historical) await this.assertHistoricalActor(input.companyId, actorId)
		if (historical && options.offlineReceipt)
			throw new BadRequestException("Historical capture is not an offline system-issued invoice.")
		if (actorId) await this.assertCompany(input.companyId, actorId)
		if (!historical && input.manualSerial?.trim()) assertPaperInvoiceRecoveryAllowed()
		if (!historical && input.reservedOfficialNumber) assertOfflineFinalIssuanceAllowed()
		// RON-342: an invoice a phone already issued offline. Flag off: the same gate as today.
		if (options.offlineIssue) {
			assertOfflineNumberReservationAllowed()
			if (
				historical ||
				options.offlineReceipt ||
				!options.draftOnly ||
				input.manualSerial?.trim() ||
				!options.transactionNo?.startsWith(OFFLINE_ISSUE_TRANSACTION_PREFIX)
			)
				throw new BadRequestException("Invalid offline issue context.")
		}
		if (
			options.offlineReceipt &&
			(!options.draftOnly ||
				options.offlineReceipt.userId !== actorId ||
				options.offlineReceipt.companyId !== input.companyId ||
				options.offlineReceipt.requestHash !== options.qlegalRequestHash)
		)
			throw new BadRequestException("Invalid offline draft context.")
		let offlineMetadata: OfflineInvoiceMetadata | undefined
		const offlineIdentity = options.offlineReceipt
		if (
			offlineIdentity &&
			(offlineIdentity.offlineReference !== undefined ||
				offlineIdentity.offlineCreatedAt !== undefined)
		) {
			try {
				if (
					!offlineIdentity.offlineCreatedAt ||
					formatOfflineInvoiceReference(
						offlineIdentity.offlineCreatedAt,
						offlineIdentity.mutationId
					) !== offlineIdentity.offlineReference ||
					options.transactionNo !== `OFFLINE-${offlineIdentity.mutationId}`
				)
					throw new Error("Invalid offline invoice provenance.")
				offlineMetadata = {
					offlineReference: offlineIdentity.offlineReference!,
					offlineCreatedAt: offlineIdentity.offlineCreatedAt,
				}
			} catch {
				throw new BadRequestException("Invalid offline invoice creation time or reference.")
			}
		}
		// RON-355: a creation-time claim only with the same verified offline provenance.
		if (
			options.offlineNumberClaim &&
			(!offlineMetadata ||
				options.offlineNumberClaim.claimedCreatedAt !==
					new Date(offlineMetadata.offlineCreatedAt).toISOString())
		)
			throw new BadRequestException("Invalid offline draft context.")
		const beneficiaryIdentity = normalizedBeneficiaryIdentity(input)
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
		if (input.oscaPwdIdNo?.trim() && !input.statutoryBenefitVerification)
			throw new BadRequestException(
				"Review item classifications and verify the statutory benefit before applying an automatic discount."
			)
		return this.db
			.transaction(async tx => {
				if (historical) await this.assertHistoricalActor(input.companyId, actorId, tx)
				const counterUpdatedAt = new Date()
				const facts = historical ? historicalInvoiceFacts(input) : null
				const documentType = normalizedInvoiceDocumentType(input.documentType)
				const documentLabel = documentLabelForType(documentType)
				const manualInvoice = manualDowntimeInvoice(input)
				if (manualInvoice && "error" in manualInvoice)
					throw new BadRequestException(manualInvoice.error)
				const ready = await schemaCapability(tx)
				if (
					!ready.commercialInvoice &&
					normalizedInvoiceDocumentType(input.documentType) === "commercial_invoice"
				)
					throw new BadRequestException(DATABASE_UPDATE_MESSAGE)
				if (
					!ready.birFunctional &&
					(manualInvoice ||
						input.reservedOfficialNumber ||
						options.offlineIssue ||
						input.groupBeneficiaries?.length ||
						input.buyerEmail?.trim() ||
						input.sendToBuyerOnPost)
				)
					throw new BadRequestException(DATABASE_UPDATE_MESSAGE)
				let invoiceNo: string | null = facts?.originalInvoiceNo ?? null
				let offlineBlockId: number | null = null
				let seriesCode = HEAD_OFFICE_SERIES_CODE
				let seriesNumber: number | null = null
				let issuingBranchId = input.branchId
				if (!historical && !issuingBranchId && ready.branchSeries && actorId) {
					const actorBranch = rowsFromExecuteResult<{ branchId: number | null }>(
						await tx.execute(sql`
							SELECT u.branch_id AS "branchId"
							FROM users u
							JOIN branches b ON b.id = u.branch_id AND b.company_id = ${input.companyId}
							WHERE u.id = ${actorId}
							LIMIT 1
						`)
					)[0]?.branchId
					if (actorBranch) issuingBranchId = actorBranch
					else {
						const headOffice = rowsFromExecuteResult<{ id: number }>(
							await tx.execute(sql`
								SELECT id FROM branches
								WHERE company_id = ${input.companyId}
									AND (is_head_office = true OR series_code = '000' OR code IN ('000', '00000'))
								ORDER BY is_head_office DESC, id
								LIMIT 1
							`)
						)[0]
						if (headOffice) issuingBranchId = headOffice.id
					}
				}
				if (!historical && manualInvoice && !("error" in manualInvoice)) {
					invoiceNo = manualInvoice.serial
					if (ready.branchSeries)
						seriesCode =
							(await this.seriesCodeForBranch(tx, input.companyId, issuingBranchId)) ??
							HEAD_OFFICE_SERIES_CODE
				} else if (!historical && options.offlineIssue) {
					// RON-342: the number the phone printed, claimed from its reservation.
					const claimed = await options.offlineIssue.claim(tx, { documentType, issuingBranchId })
					invoiceNo = claimed.invoiceNo
					offlineBlockId = claimed.blockId
					seriesCode = claimed.seriesCode
					seriesNumber = claimed.seriesNumber
				} else if (!historical && input.reservedOfficialNumber) {
					const reserved = await this.claimReservedOfficialNumber(
						tx,
						input,
						documentType,
						issuingBranchId
					)
					invoiceNo = reserved.invoiceNo
					offlineBlockId = reserved.blockId
					seriesCode = reserved.seriesCode
					seriesNumber = reserved.seriesNumber
				} else if (!historical && !shouldAutoPostInvoice(options)) {
					// A draft takes no number: posting allocates the next one.
					if (ready.branchSeries)
						seriesCode =
							(await this.seriesCodeForBranch(tx, input.companyId, issuingBranchId)) ??
							HEAD_OFFICE_SERIES_CODE
				} else if (!historical) {
					const branchNumber = await this.issueBranchSeriesNumber(
						tx,
						input,
						documentType,
						counterUpdatedAt,
						issuingBranchId
					)
					if (branchNumber) {
						invoiceNo = branchNumber.invoiceNo
						seriesCode = branchNumber.seriesCode
						seriesNumber = branchNumber.seriesNumber
					} else {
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
						let nextNo = Number(invoiceSequence.nextNo)
						// RON-340: with offline reservation on, skip numbers a phone holds.
						if (offlineNumberReservationEnabled() && nextNo <= Number(invoiceSequence.endNo))
							nextNo = await firstUnreservedNumber(tx, {
								companyId: input.companyId,
								documentTypes: [documentType, "invoice"],
								scope: "company",
								hasCounterScope: ready.branchSeries,
								candidate: nextNo,
							})
						if (nextNo > Number(invoiceSequence.endNo)) {
							throw new BadRequestException(`${documentLabel} series is exhausted.`)
						}
						seriesNumber = nextNo
						seriesCode = HEAD_OFFICE_SERIES_CODE
						invoiceNo = formatNewInvoiceNumber(
							nextNo,
							normalizeInvoiceNumberDigits(invoiceSequence.invoiceNumberDigits)
						)
						await tx
							.update(documentSeries)
							.set({ nextNo: nextNo + 1, updatedAt: counterUpdatedAt })
							.where(eq(documentSeries.id, invoiceSequence.id))
					}
				}
				if (ready.branchSeries && !historical) {
					await tx.execute(sql`SELECT set_config('app.series_branch_code', ${seriesCode}, true)`)
				}
				// RON-355: with the counter locked, the earliest-created invoice keeps the number.
				let numberChange: PendingNumberChange | null = null
				if (
					options.offlineNumberClaim &&
					offlineMetadata &&
					ready.branchSeries &&
					!historical &&
					!manualInvoice &&
					!options.offlineIssue &&
					!input.reservedOfficialNumber &&
					invoiceNo &&
					seriesNumber !== null
				) {
					const resolved = await resolveOfflineNumberClaim(tx, {
						companyId: input.companyId,
						branchId: issuingBranchId,
						userId: actorId,
						seriesCode,
						documentType,
						allocated: { invoiceNo, seriesNumber },
						claim: options.offlineNumberClaim,
						now: counterUpdatedAt,
					})
					invoiceNo = resolved.invoiceNo
					seriesNumber = resolved.seriesNumber
					numberChange = resolved.pending
				}

				// Number allocation can wait across midnight. Only the clock read after
				// those locks controls electronic dates and date-dependent calculations.
				const now = new Date()
				// RON-342: an offline-issued invoice keeps the date printed on it.
				const effectiveDate = invoiceDateAtBoundary(
					historical
						? "historical"
						: manualInvoice || options.offlineIssue
							? "manual"
							: "electronic",
					input.transactionDate,
					now
				)
				input = { ...input, transactionDate: effectiveDate.businessDate }
				const localSales = await this.verifyLocalSales(
					input,
					historical || Boolean(manualInvoice || options.offlineIssue || offlineMetadata),
					tx
				)
				const benefitContext = await this.prepareStatutoryBenefitContext(input, actorId, tx)
				const computed: ComputedTotals = historical
					? computeHistoricalInvoiceTotals(input)
					: await this.computeTotals(
							input.lineItems,
							input.companyId,
							false,
							Boolean(actorId && shouldAutoPostInvoice(options)),
							input.additionalVat,
							tx,
							benefitContext,
							...(localSales ? ([localSales] as const) : ([] as const))
						)
				const totals = historical
					? computed
					: await this.applyGroupAllocation(tx, input, computed, Boolean(benefitContext))
				const adjustments = normalizedInvoiceAdjustments(input, totals)
				const localSalesEvidence = computedLocalSalesEvidence(
					totals,
					localSales,
					adjustments.withholdingTax
				)

				const [invoice] = await tx
					.insert(salesInvoices)
					.values({
						companyId: input.companyId,
						branchId: issuingBranchId,
						terminalId: input.terminalId,
						customerId: input.customerId,
						cashierId: input.cashierId?.trim() || null,
						receiptNo: historical
							? `HIST-${randomUUID()}`
							: invoiceNo
								? internalReceiptNo(seriesCode, invoiceNo)
								: draftReceiptNo(),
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
						offlineReference: offlineMetadata?.offlineReference ?? null,
						offlineCreatedAt: offlineMetadata ? new Date(offlineMetadata.offlineCreatedAt) : null,
						qlegalRequestHash: options.qlegalRequestHash,
						transactionDate: effectiveDate.transactionDate,
						dueDate:
							historical && input.dueDate !== undefined
								? parsePhilippineBusinessDate(input.dueDate, "Original due date", new Date(), true)
								: (toDateInput(input.dueDate) ?? null),
						salesType: input.salesType,
						businessStyle: input.businessStyle?.trim() || null,
						terms: input.terms?.trim() || null,
						oscaPwdIdNo: input.oscaPwdIdNo?.trim() || null,
						...beneficiaryIdentity,
						statutoryDiscountBreakdown: totals.statutoryDiscountBreakdown ?? null,
						statutoryBenefitVerification: benefitContext?.verification ?? null,
						discountBeneficiaryName: input.discountBeneficiaryName?.trim() || null,
						discountBeneficiaryAddress: input.discountBeneficiaryAddress?.trim() || null,
						cardholderSignature: input.cardholderSignature?.trim() || null,
						status: "draft",
						notes: invoiceNotes(input.notes, totals.groupDiscountAllocation),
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
				await this.persistTechnicalInvoiceFields(
					tx,
					invoice.id,
					input.companyId,
					input,
					scope?.actor
				)
				if (ready.branchSeries && !historical) {
					await tx.execute(sql`
						UPDATE sales_invoice
						SET series_branch_code = ${seriesCode},
							series_number = ${seriesNumber}
						WHERE id = ${invoice.id} AND company_id = ${input.companyId}
					`)
				}
				if (ready.birFunctional) {
					await tx.execute(sql`
						UPDATE sales_invoice
						SET buyer_email = ${input.buyerEmail?.trim() || null},
							send_to_buyer_on_post = ${input.sendToBuyerOnPost === true},
							manual_serial = ${manualInvoice && !("error" in manualInvoice) ? manualInvoice.serial : null},
							downtime_reason = ${manualInvoice && !("error" in manualInvoice) ? manualInvoice.reason : null},
							downtime_from = ${manualInvoice && !("error" in manualInvoice) ? manualInvoice.from : null}::date,
							downtime_to = ${manualInvoice && !("error" in manualInvoice) ? manualInvoice.to : null}::date,
							group_discount_allocation = ${totals.groupDiscountAllocation ? JSON.stringify(totals.groupDiscountAllocation) : null}::jsonb,
							offline_block_id = ${offlineBlockId}
						WHERE id = ${invoice.id}
					`)
				}

				await tx.insert(salesInvoiceLines).values(
					totals.lines.map(line => ({
						salesInvoiceId: invoice.id,
						lineNo: line.lineNo,
						excludeFromStatutoryBenefit: line.excludeFromStatutoryBenefit ?? false,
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

				await recordWorkspaceAudit(
					tx,
					salesInvoiceAuditEvent({
						action: "create",
						invoice,
						userId: actorId,
						draftLineCount: totals.lines.length,
						vatOnLocalSalesEvidence: localSalesEvidence,
						salesChannel: historical
							? undefined
							: manualInvoice
								? input.salesChannel
								: (input.salesChannel ?? "physical"),
					})
				)
				// RON-356: one row per number change, in this transaction.
				if (numberChange) {
					await recordOfflineNumberChange(tx, numberChange, invoice.id)
					if (numberChange.offlineWon)
						await this.documentArchive.captureInvoice(
							tx,
							numberChange.otherInvoiceId,
							"draft_updated",
							actorId
						)
				}

				if (options.offlineIssue)
					await options.offlineIssue.recorded(tx, {
						invoiceId: invoice.id,
						totals: invoiceTotalsPreview(
							totals,
							adjustments.withholdingTax,
							computeTotalAmountDue({ ...totals, ...adjustments }),
							effectiveDate.businessDate
						),
					})

				if (options.offlineReceipt) {
					await writeOfflineReceipt(tx, options.offlineReceipt, {
						mutationId: options.offlineReceipt.mutationId,
						kind: "sales-draft",
						recordId: String(invoice.id),
						referenceNo: invoiceNo ?? `${UNNUMBERED_DRAFT_LABEL} #${invoice.id}`,
						syncedAt: now.toISOString(),
						...offlineMetadata,
					})
				}

				if (!historical)
					await this.documentArchive.captureInvoice(tx, invoice.id, "draft_created", actorId)
				// Creation, numbering, journal, sales book and cash settlement commit together.
				if (!historical && shouldAutoPostInvoice(options) && actorId) {
					try {
						await this.postWithinTransaction(tx, invoice.id, actorId)
					} catch (error) {
						if (error instanceof BadRequestException && !(error instanceof LocalPostingRejection))
							throw new LocalPostingRejection(invoice, "posting_validation_failed", error.message)
						throw error
					}
				}
				return invoice
			})
			.catch(error => {
				if (error?.code === "23505" || error?.cause?.code === "23505")
					throw new ConflictException(
						"An invoice with this document number already exists for this company and document type."
					)
				throw error
			})
	}

	/**
	 * INV-5: the server's totals for an unsaved invoice, priced with the same
	 * scope, customer and line rules as a draft save (`create`) and the same
	 * `computeTotals`, inside a transaction that writes nothing. No number is
	 * allocated. INV-9 and INV-10 reuse it for tax and statutory review.
	 *
	 * A refusal is an `InvoicePreviewRefused` naming the lines and fields it is
	 * about. Unlike a save, a buyer without a customer record can be previewed:
	 * the totals don't depend on it, and the save still requires one.
	 */
	async previewTotals(
		input: SalesInvoiceCreateInput,
		actorId: string
	): Promise<SalesInvoiceTotalsPreviewOutput> {
		const scope = await requireCompanyBranchScope(
			actorId,
			{ write: true, requestedBranchId: input.branchId, requireConcrete: true },
			this.db
		)
		if (input.companyId !== scope.companyId)
			throw new NotFoundException("Invoice not found in this company workspace.")
		input = { ...input, branchId: scope.branchId! }
		await this.assertCompany(input.companyId, actorId)
		try {
			if (input.recordOrigin === "historical")
				throw new BadRequestException(
					"Historical records keep the amounts on the original invoice; they have no live preview."
				)
			if (input.customerId) await this.assertCreateUpdatePreconditions(input)
			else await this.assertInvoiceScope(input.companyId, input.documentType)
			if (input.oscaPwdIdNo?.trim() && !input.statutoryBenefitVerification)
				throw new BadRequestException(
					"Review item classifications and verify the statutory benefit before applying an automatic discount."
				)
			// The server's Philippine business date, never the phone's (P06).
			const { businessDate } = invoiceDateAtBoundary("electronic", input.transactionDate)
			const priced = { ...input, transactionDate: businessDate }
			return await this.db.transaction(async tx => {
				const localSales = await this.verifyLocalSales(priced, Boolean(priced.manualSerial), tx)
				const benefitContext = await this.prepareStatutoryBenefitContext(priced, actorId, tx)
				const price = (lines: SalesInvoiceCreateInput["lineItems"], additionalVat?: string) =>
					this.computeTotals(
						lines,
						priced.companyId,
						false,
						shouldAutoPostInvoice({}),
						additionalVat,
						tx,
						benefitContext,
						...(localSales ? ([localSales] as const) : ([] as const))
					)
				let computed: ComputedTotals
				try {
					computed = await price(priced.lineItems, priced.additionalVat)
				} catch (error) {
					if (!(error instanceof BadRequestException)) throw error
					// Price each line on its own to name the ones refused (AC3).
					const lines = await lineRefusals(priced.lineItems, line => price([line]))
					throw new InvoicePreviewRefused(
						lines.length ? lines : [previewInvoiceError(error.message)]
					)
				}
				const totals = await this.applyGroupAllocation(
					tx,
					priced,
					computed,
					Boolean(benefitContext)
				)
				const adjustments = normalizedInvoiceAdjustments(priced, totals)
				const localSalesEvidence = computedLocalSalesEvidence(
					totals,
					localSales,
					adjustments.withholdingTax
				)
				return invoiceTotalsPreview(
					totals,
					adjustments.withholdingTax,
					computeTotalAmountDue({ ...totals, ...adjustments }),
					businessDate,
					localSalesEvidence?.summary
				)
			})
		} catch (error) {
			if (error instanceof InvoicePreviewRefused || !(error instanceof BadRequestException))
				throw error
			throw new InvoicePreviewRefused([previewInvoiceError(error.message)])
		}
	}

	async update(input: SalesInvoiceUpdateInput, actorId?: string): Promise<SalesInvoiceOutput> {
		const scope = actorId
			? await requireCompanyBranchScope(actorId, { write: true }, this.db)
			: undefined
		const existing = await this.getInvoiceRow(input.id, scope)
		if (scope) {
			assertRecordBranch(scope, existing)
			const target = await requireCompanyBranchScope(
				actorId,
				{ write: true, requestedBranchId: input.branchId ?? existing.branchId },
				this.db
			)
			if (input.companyId !== target.companyId)
				throw new NotFoundException("Invoice not found in this company workspace.")
			input = { ...input, branchId: target.branchId ?? existing.branchId ?? undefined }
		}
		await this.withInvoiceValidationAudit(scope, "update", existing, () =>
			this.updateInvoiceRecord(input, existing, scope, actorId)
		)
		return this.get(input.id, actorId)
	}

	private async updateInvoiceRecord(
		input: SalesInvoiceUpdateInput,
		existing: SalesInvoiceRow,
		scope: CompanyBranchScope | undefined,
		actorId?: string
	) {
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
		if (!historical && input.manualSerial?.trim()) assertPaperInvoiceRecoveryAllowed()
		normalizedBeneficiaryIdentity(input, existing)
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
		await this.db
			.transaction(async tx => {
				const [locked] = await tx
					.select()
					.from(salesInvoices)
					.where(eq(salesInvoices.id, input.id))
					.limit(1)
					.for("update")
				if (!locked) throw new NotFoundException(`Sales invoice #${input.id} not found.`)
				if (scope) assertRecordBranch(scope, locked)
				if (historical) {
					if (locked.companyId !== input.companyId || locked.recordOrigin !== "historical")
						throw new BadRequestException(
							"A historical record cannot move between company workspaces or origins."
						)
					await this.assertHistoricalActor(locked.companyId, actorId, tx)
				}
				if (locked.status !== "draft")
					throw new BadRequestException("Only draft invoices can be edited directly.")
				if (
					!historical &&
					locked.invoiceNo?.trim() &&
					(locked.companyId !== input.companyId ||
						(input.branchId !== undefined && input.branchId !== locked.branchId) ||
						normalizedInvoiceDocumentType(input.documentType) !==
							normalizedInvoiceDocumentType(locked.documentType))
				)
					throw new BadRequestException(
						"A numbered draft keeps its original workspace, branch and invoice type. Start a new draft in the correct workspace."
					)
				const manual = historical ? null : await this.invoiceDateMetadata(tx, locked.id)
				const previousLocalSales = readLocalSalesEvidence(manual?.vatOnLocalSalesEvidence)
				const localSales = await this.verifyLocalSales(
					{
						...input,
						vatOnLocalSalesRemittance:
							input.vatOnLocalSalesRemittance === undefined
								? previousLocalSales?.summary.remittance
								: input.vatOnLocalSalesRemittance,
					},
					historical ||
						Boolean(manual?.manualSerial || manual?.offlineBlockId || locked.offlineReference),
					tx
				)
				// Stored paper identity cannot be removed or omitted to enter electronic posting.
				if (manual?.manualSerial) assertPaperInvoiceRecoveryAllowed()
				if (manual?.offlineBlockId) assertOfflineFinalIssuanceAllowed()
				if (
					input.manualSerial !== undefined &&
					Boolean(input.manualSerial.trim()) !== Boolean(manual?.manualSerial)
				)
					throw new BadRequestException(
						"An existing invoice cannot change between electronic and manual paper records."
					)
				if (manual?.manualSerial)
					input = {
						...input,
						manualSerial: input.manualSerial ?? manual.manualSerial,
						downtimeReason: input.downtimeReason ?? manual.downtimeReason ?? undefined,
						downtimeFrom: input.downtimeFrom ?? manual.downtimeFrom ?? undefined,
						downtimeTo: input.downtimeTo ?? manual.downtimeTo ?? undefined,
					}
				const now = new Date()
				const effectiveDate = invoiceDateAtBoundary(
					historical ? "historical" : manual?.manualSerial ? "manual" : "electronic",
					input.transactionDate,
					now
				)
				input = { ...input, transactionDate: effectiveDate.businessDate }
				if (!historical && !manual?.manualSerial) {
					const savedGroup = manual?.allocation
					assertBenefitIssuanceDate(
						locked.transactionDate,
						effectiveDate.transactionDate,
						Boolean(savedGroup?.allocations?.length) &&
							(input.groupDiscountReviewedForDate !== effectiveDate.businessDate ||
								input.groupBeneficiaries === undefined)
					)
				}
				const beneficiaryIdentity = normalizedBeneficiaryIdentity(input, locked)
				const hasRecordedBenefit = Boolean(
					locked.statutoryBenefitVerification ||
					locked.oscaPwdIdNo?.trim() ||
					locked.statutoryDiscountBreakdown?.length
				)
				const preserveRecorded =
					input.statutoryBenefitVerification === undefined && hasRecordedBenefit
				if (
					preserveRecorded &&
					((beneficiaryIdentity
						? beneficiaryIdentity.beneficiaryIdType
						: locked.beneficiaryIdType) !== locked.beneficiaryIdType ||
						(beneficiaryIdentity ? beneficiaryIdentity.beneficiaryIdNo : locked.beneficiaryIdNo) !==
							locked.beneficiaryIdNo ||
						(input.discountBeneficiaryName ?? locked.discountBeneficiaryName)?.trim() !==
							locked.discountBeneficiaryName?.trim() ||
						(input.oscaPwdIdNo === undefined
							? locked.oscaPwdIdNo
							: input.oscaPwdIdNo.trim() || null) !== locked.oscaPwdIdNo ||
						input.transactionDate !== toDateOnly(locked.transactionDate))
				)
					throw new BadRequestException(
						"Reverify the statutory benefit before changing its beneficiary identity, name or transaction date."
					)
				if (hasRecordedBenefit && input.statutoryBenefitVerification === null)
					await this.assertOrdinaryBenefitClear(input, locked, tx)
				const benefitContext = preserveRecorded
					? undefined
					: await this.prepareStatutoryBenefitContext(input, actorId, tx, locked)
				let totals: ComputedTotals
				if (historical) totals = computeHistoricalInvoiceTotals(input)
				else if (preserveRecorded) {
					const savedLines: SalesInvoiceLineRow[] = await tx
						.select()
						.from(salesInvoiceLines)
						.where(eq(salesInvoiceLines.salesInvoiceId, locked.id))
						.orderBy(salesInvoiceLines.lineNo)
					if (
						savedLines.length !== input.lineItems.length ||
						savedLines.some((line, index) => {
							const changed = input.lineItems[index]!
							return (
								Number(changed.quantity) !== Number(line.quantity) ||
								parseInvoiceMoneyCents(changed.unitPrice) !==
									parseInvoiceMoneyCents(line.unitPrice) ||
								parseInvoiceMoneyCents(changed.discountAmount ?? "0") !==
									parseInvoiceMoneyCents(line.discountAmount) ||
								(changed.taxConfigId ?? null) !== line.taxConfigId ||
								(changed.productServiceId ?? null) !== line.productServiceId ||
								(changed.vatInclusive ?? true) !== line.vatInclusive ||
								Boolean(changed.excludeFromStatutoryBenefit) !==
									Boolean(line.excludeFromStatutoryBenefit)
							)
						})
					)
						throw new BadRequestException(
							"Reverify the statutory benefit and item classifications before changing recorded discounted invoice lines."
						)
					totals = await this.computeRecordedInvoiceTotals(locked, savedLines, tx)
				} else
					totals = await this.computeTotals(
						input.lineItems,
						input.companyId,
						false,
						false,
						input.additionalVat,
						tx,
						benefitContext,
						...(localSales ? ([localSales] as const) : ([] as const))
					)
				if (!historical && !preserveRecorded)
					totals = await this.applyGroupAllocation(tx, input, totals, Boolean(benefitContext))
				const withholdingTaxAllocation =
					input.withholdingTaxAllocation === undefined
						? locked.withholdingTaxAllocation
						: input.withholdingTaxAllocation
				const adjustments = preserveRecorded
					? {
							...normalizedInvoiceAdjustments(
								{
									...input,
									withholdingTaxAllocation,
									oscaPwdIdNo: locked.oscaPwdIdNo ?? undefined,
									statutoryBenefitVerification: locked.statutoryBenefitVerification,
								},
								totals
							),
							scPwdDiscount: locked.scPwdDiscount,
							additionalVat: locked.additionalVat,
						}
					: normalizedInvoiceAdjustments(
							{
								...input,
								withholdingTaxAllocation,
								statutoryBenefitVerification: benefitContext?.verification,
							},
							totals
						)
				const localSalesEvidence = computedLocalSalesEvidence(
					totals,
					localSales,
					adjustments.withholdingTax
				)
				const [updated] = await tx
					.update(salesInvoices)
					.set({
						companyId: input.companyId,
						branchId: input.branchId,
						terminalId: input.terminalId,
						// A cleared buyer must not leave the previous customer on the draft.
						customerId: historical ? input.customerId : (input.customerId ?? null),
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
						transactionDate: effectiveDate.transactionDate,
						dueDate:
							historical && input.dueDate !== undefined
								? parsePhilippineBusinessDate(input.dueDate, "Original due date", new Date(), true)
								: (toDateInput(input.dueDate) ?? null),
						salesType: input.salesType,
						businessStyle: input.businessStyle?.trim() || null,
						terms: input.terms?.trim() || null,
						oscaPwdIdNo:
							preserveRecorded && input.oscaPwdIdNo === undefined
								? locked.oscaPwdIdNo
								: input.oscaPwdIdNo?.trim() || null,
						...beneficiaryIdentity,
						statutoryDiscountBreakdown: totals.statutoryDiscountBreakdown ?? null,
						statutoryBenefitVerification:
							benefitContext?.verification ?? totals.statutoryBenefitVerification ?? null,
						discountBeneficiaryName:
							input.discountBeneficiaryName === undefined && (benefitContext || preserveRecorded)
								? locked.discountBeneficiaryName
								: input.discountBeneficiaryName?.trim() || null,
						discountBeneficiaryAddress:
							input.discountBeneficiaryAddress === undefined && (benefitContext || preserveRecorded)
								? locked.discountBeneficiaryAddress
								: input.discountBeneficiaryAddress?.trim() || null,
						cardholderSignature: input.cardholderSignature?.trim() || null,
						...(await this.manualInvoiceNumber(input)),
						notes: invoiceNotes(input.notes, totals.groupDiscountAllocation),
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
				await this.persistTechnicalInvoiceFields(tx, input.id, input.companyId, input, scope?.actor)
				if ((await schemaCapability(tx)).birFunctional && !preserveRecorded) {
					const manualInvoice = manualDowntimeInvoice(input)
					if (manualInvoice && "error" in manualInvoice)
						throw new BadRequestException(manualInvoice.error)
					await tx.execute(sql`
						UPDATE sales_invoice
						SET buyer_email = ${input.buyerEmail?.trim() || null},
							send_to_buyer_on_post = ${input.sendToBuyerOnPost === true},
							manual_serial = ${manualInvoice?.serial ?? null},
							downtime_reason = ${manualInvoice?.reason ?? null},
							downtime_from = ${manualInvoice?.from ?? null}::date,
							downtime_to = ${manualInvoice?.to ?? null}::date,
							group_discount_allocation = ${totals.groupDiscountAllocation ? JSON.stringify(totals.groupDiscountAllocation) : null}::jsonb
						WHERE id = ${input.id}
					`)
				} else if (
					input.buyerEmail?.trim() ||
					input.sendToBuyerOnPost ||
					input.groupBeneficiaries?.length ||
					input.manualSerial
				) {
					throw new BadRequestException(DATABASE_UPDATE_MESSAGE)
				}

				await tx.delete(salesInvoiceLines).where(eq(salesInvoiceLines.salesInvoiceId, input.id))
				await tx.insert(salesInvoiceLines).values(
					totals.lines.map(line => ({
						salesInvoiceId: input.id,
						lineNo: line.lineNo,
						excludeFromStatutoryBenefit: line.excludeFromStatutoryBenefit ?? false,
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
				await recordWorkspaceAudit(
					tx,
					salesInvoiceAuditEvent({
						action: "update",
						invoice: updated,
						userId: actorId,
						before: salesInvoiceAuditValues(locked),
						draftLineCount: totals.lines.length,
						salesChannel: historical ? undefined : input.salesChannel,
						vatOnLocalSalesEvidence: localSalesEvidence ?? (previousLocalSales ? null : undefined),
					})
				)
			})
			.catch(error => {
				if (error?.code === "23505" || error?.cause?.code === "23505")
					throw new ConflictException(
						"An invoice with this document number already exists for this company and document type."
					)
				throw error
			})
	}

	async post(id: number, actorId?: string): Promise<SalesInvoiceOutput> {
		const scope = actorId
			? await requireCompanyBranchScope(actorId, { write: true }, this.db)
			: undefined
		const source = await this.getInvoiceRow(id, scope)
		if (scope) assertRecordBranch(scope, source)
		const issued = await this.withInvoiceValidationAudit(scope, "post", source, () =>
			this.db.transaction(tx => this.postWithinTransaction(tx, id, actorId))
		)
		if (source.recordOrigin !== "historical") {
			try {
				await this.documentArchive.ensurePostedInvoicePdf?.(source.companyId, id, actorId)
			} catch {
				// Posting is committed. Buyer delivery uses the saved issuance snapshot.
				this.logger.warn("Could not check the saved invoice PDF after posting")
			}
		}
		const posted = await this.get(id, actorId)
		if (issued && this.emailsBuyerOnPost(posted))
			await this.deliverBuyerCopy(posted.id, actorId, true)
		return posted
	}

	async getVatRemittanceReferences(id: number, actorId: string) {
		const { references } = await this.vatRemittanceReferenceContext(this.db, id, actorId, false)
		return references
	}

	async saveVatRemittanceReferences(id: number, input: VatRemittanceReferences, actorId: string) {
		return this.db.transaction(async tx => {
			const { scope, invoice, method, references } = await this.vatRemittanceReferenceContext(
				tx,
				id,
				actorId,
				true
			)
			const next = validateVatRemittanceReferences(method, input)
			if (
				next.form0605Reference === references.form0605Reference &&
				next.form1600VtReference === references.form1600VtReference &&
				next.form2307Reference === references.form2307Reference
			)
				return references
			await recordWorkspaceAudit(tx, {
				companyId: scope.companyId,
				branchId: invoice.branchId,
				userId: actorId,
				action: "update",
				module: "sales-invoice",
				entityName: "sales_invoice",
				entityId: String(id),
				reference: invoice.invoiceNo,
				activity: "Recorded buyer VAT remittance references",
				oldValues: { vatRemittanceReferences: references },
				newValues: { vatRemittanceReferences: next },
			})
			return next
		})
	}

	private async vatRemittanceReferenceContext(
		db: DBClient,
		id: number,
		actorId: string,
		write: boolean
	) {
		const scope = await requireCompanyBranchScope(actorId, { write }, db)
		const query = db
			.select({
				id: salesInvoices.id,
				companyId: salesInvoices.companyId,
				branchId: salesInvoices.branchId,
				invoiceNo: salesInvoices.invoiceNo,
				status: salesInvoices.status,
				postedAt: salesInvoices.postedAt,
			})
			.from(salesInvoices)
			.where(and(eq(salesInvoices.id, id), eq(salesInvoices.companyId, scope.companyId)))
			.limit(1)
		const [invoice] = await (write ? query.for("update") : query)
		if (!invoice) throw new NotFoundException("Invoice not found in this workspace.")
		assertRecordBranch(scope, invoice)
		const evidence = readLocalSalesEvidence(
			(await this.invoiceDateMetadata(db, id))?.vatOnLocalSalesEvidence
		)
		const method = evidence?.summary.remittance
		if (
			!invoice.postedAt ||
			!invoice.invoiceNo ||
			!["posted", "partially_paid", "paid"].includes(invoice.status) ||
			!method ||
			method === "seller_b2c"
		)
			throw new BadRequestException("Choose an issued invoice with buyer-remitted VAT.")
		const [row] = rowsFromExecuteResult<{ references: unknown }>(
			await db.execute(sql`
			SELECT new_values->'vatRemittanceReferences' AS "references"
			FROM audit_logs WHERE company_id = ${scope.companyId} AND entity_id = ${String(id)}
				AND module = 'sales-invoice' AND entity_name = 'sales_invoice'
				AND action = 'update' AND jsonb_exists(new_values, 'vatRemittanceReferences')
			ORDER BY id DESC LIMIT 1
		`)
		)
		const saved = VatRemittanceReferencesSchema.safeParse(row?.references)
		return { scope, invoice, method, references: saved.success ? saved.data : {} }
	}

	/**
	 * Posting emails the buyer by itself (owner, 2026-12-18) whenever the invoice
	 * has a buyer email (the web saves the customer's email there) or the user
	 * asked for it. Only the posting that issues the invoice sends, so it goes
	 * once. Nothing extra is read from the database while posting.
	 */
	private emailsBuyerOnPost(invoice: SalesInvoiceOutput): boolean {
		return Boolean(invoice.sendToBuyerOnPost || invoice.buyerEmail?.trim())
	}

	private async withInvoiceValidationAudit<T>(
		scope: CompanyBranchScope | undefined,
		operation: InvoiceValidationOperation,
		source: InvoiceValidationSource,
		apply: () => Promise<T>
	): Promise<T> {
		try {
			return await apply()
		} catch (error) {
			if (!scope || !(error instanceof BadRequestException || error instanceof ConflictException))
				throw error

			// Any financial changes have rolled back. Do not assign an uncommitted invoice ID
			// to a failed create, or record descriptions, raw error messages, or buyer data.
			const postingRejection = error instanceof LocalPostingRejection ? error : null
			const rejected = operation === "post" && postingRejection ? postingRejection.source : source
			assertRecordBranch(scope, rejected)
			const validationStage = operation === "post" || postingRejection ? "posting" : operation
			const audit = await recordWorkspaceAudit(this.db, {
				companyId: rejected.companyId,
				branchId: rejected.branchId,
				terminalId: rejected.terminalId,
				userId: scope.actor.id,
				actorRole: scope.actor.role,
				action: "read",
				module: "sales-invoice",
				entityName: "sales_invoice",
				entityId: rejected.id === null ? null : String(rejected.id),
				activity: `Rejected invoice ${validationStage} validation`,
				newValues: {
					validationScope: `local-invoice-${validationStage}`,
					validationResult: "rejected",
					validationReason:
						postingRejection?.reason ??
						(error instanceof ConflictException ? "invoice_conflict" : "invoice_validation_failed"),
					invoiceOperation: operation,
					...(source.status ? { status: source.status } : {}),
					...(source.recordOrigin ? { recordOrigin: source.recordOrigin } : {}),
				},
			}).catch(() => null)
			if (!audit)
				throw new ServiceUnavailableException(
					`The ${validationStage} validation failed and its outcome could not be recorded. Try again.`
				)
			throw error
		}
	}

	private async postWithinTransaction(tx: any, id: number, actorId?: string) {
		const [invoice] = await tx
			.select()
			.from(salesInvoices)
			.where(eq(salesInvoices.id, id))
			.limit(1)
			.for("update")
		if (!invoice) throw new NotFoundException(`Sales invoice #${id} not found.`)
		if (actorId)
			assertRecordBranch(await requireCompanyBranchScope(actorId, { write: true }, tx), invoice)
		if (invoice.status !== "draft") {
			if (
				invoice.canonicalJournalEntryId &&
				["posted", "paid", "partially_paid"].includes(invoice.status)
			)
				return false
			throw new BadRequestException("Only draft invoices can be posted.")
		}
		const historical = invoice.recordOrigin === "historical"
		const manual = historical ? null : await this.invoiceDateMetadata(tx, invoice.id)
		if (manual?.manualSerial) assertPaperInvoiceRecoveryAllowed()
		// RON-342: with the flag on, only the offline-issue sync's own records pass.
		const offlineIssued = Boolean(
			manual?.offlineBlockId &&
			isOfflineIssuedInvoice({
				transactionNo: invoice.transactionNo,
				offlineBlockId: manual.offlineBlockId,
			})
		)
		if (manual?.offlineBlockId && !offlineIssued) assertOfflineFinalIssuanceAllowed()
		if (historical) {
			await this.assertHistoricalActor(invoice.companyId, actorId, tx)
			if (
				!invoice.historicalFactsConfirmed ||
				!invoice.historicalReceivableConfirmed ||
				invoice.evidenceType !== "original_invoice" ||
				!invoice.invoiceNo?.trim() ||
				!["vat", "non_vat"].includes(invoice.sellerVatRegistrationType ?? "")
			)
				throw new LocalPostingRejection(
					invoice,
					"historical_review_required",
					"Historical records remain unconfirmed drafts until original invoice, VAT and outstanding-balance facts are reviewed."
				)
		} else await this.assertInvoiceScope(invoice.companyId, invoice.documentType, tx)

		const recordedBenefit =
			!historical &&
			Boolean(
				invoice.statutoryBenefitVerification ||
				invoice.oscaPwdIdNo?.trim() ||
				invoice.statutoryDiscountBreakdown?.length ||
				Number(invoice.scPwdDiscount) > 0
			)

		await this.assertPostingPreconditions(invoice, tx)
		const savedLocalSales = readLocalSalesEvidence(manual?.vatOnLocalSalesEvidence)
		const localSales = await this.verifyLocalSales(
			{
				companyId: invoice.companyId,
				customerId: invoice.customerId,
				documentType: invoice.documentType,
				vatOnLocalSalesRemittance: savedLocalSales?.summary.remittance,
				statutoryBenefitVerification: recordedBenefit || Boolean(manual?.allocation),
			},
			historical ||
				Boolean(manual?.manualSerial || manual?.offlineBlockId || invoice.offlineReference),
			tx
		)

		const lineRows: SalesInvoiceLineRow[] = await tx
			.select()
			.from(salesInvoiceLines)
			.where(eq(salesInvoiceLines.salesInvoiceId, id))
			.orderBy(salesInvoiceLines.lineNo)

		if (lineRows.length === 0) {
			throw new LocalPostingRejection(
				invoice,
				"line_items_required",
				"Cannot post invoice without at least one line item."
			)
		}

		const postingLines =
			historical || recordedBenefit
				? lineRows
				: await resolveInvoicePostingTaxLines(tx, invoice, lineRows)
		const pricingContext: [VerifiedBenefitContext?, VatOnLocalSalesRemittance?] = localSales
			? [undefined, localSales]
			: []

		let totals = recordedBenefit
			? await this.computeRecordedInvoiceTotals(invoice, lineRows, tx)
			: historical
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
						postingLines.map(line => ({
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
						invoice.additionalVat,
						tx,
						...pricingContext
					)
		if (!historical && !recordedBenefit)
			totals = await this.reapplyStoredGroupAllocation(tx, invoice.id, invoice.companyId, totals)
		if (
			postingLines.some((line, index) => line.taxConfigId !== lineRows[index]?.taxConfigId) &&
			(Math.abs(toNumber(totals.netAmount) - toNumber(invoice.netAmount)) > 0.009 ||
				Math.abs(toNumber(totals.outputVatAmount) - toNumber(invoice.outputVatAmount)) > 0.009)
		)
			throw new LocalPostingRejection(
				invoice,
				"tax_amounts_changed",
				"The restored tax treatment would change this invoice's saved amounts. Review its tax treatment before posting."
			)

		// Withholding is a collection split, not a reduction of the receivable.
		// Issue the full receivable, then settle cash and creditable withholding together.
		// Recheck against the current lines before allocating a number or writing.
		const withholdingTaxAllocation = assertPostingWithholding(invoice, totals)
		const localSalesEvidence = computedLocalSalesEvidence(
			totals,
			localSales,
			invoice.withholdingTax ?? "0.00"
		)
		if (savedLocalSales && JSON.stringify(savedLocalSales) !== JSON.stringify(localSalesEvidence))
			throw new LocalPostingRejection(
				invoice,
				"tax_amounts_changed",
				"The saved VAT on Local Sales amounts changed. Review and save the draft before posting."
			)

		const documentType = normalizedInvoiceDocumentType(invoice.documentType)
		const documentLabel = documentLabelForType(documentType)
		const customer = invoice.customerId ? await this.getCustomer(invoice.customerId, tx) : null
		const counterUpdatedAt = new Date()
		// A number an older draft still holds is used before the counter moves on.
		if (
			invoice.recordOrigin === "system_issued" &&
			!manual?.manualSerial &&
			!manual?.offlineBlockId
		) {
			const held = (await schemaCapability(tx)).branchSeries
				? await takeHeldDraftNumber(tx, {
						companyId: invoice.companyId,
						branchId: invoice.branchId,
						userId: actorId,
						seriesCode:
							(await this.seriesCodeForBranch(tx, invoice.companyId, invoice.branchId)) ??
							HEAD_OFFICE_SERIES_CODE,
						documentType,
						invoice,
					})
				: null
			if (held) Object.assign(invoice, held)
		}
		let invoiceNo = invoice.invoiceNo?.trim() || ""
		// A draft numbered for its branch keeps the receipt number it was saved with.
		let receiptNo =
			invoiceNo && /^\d{3}-/.test(invoice.receiptNo) && invoice.receiptNo.slice(4) === invoiceNo
				? invoice.receiptNo
				: ""
		if (!invoiceNo && invoice.branchId) {
			const branchNumber = await this.issueBranchSeriesNumber(
				tx,
				{ companyId: invoice.companyId, branchId: invoice.branchId },
				documentType,
				counterUpdatedAt,
				invoice.branchId
			)
			if (branchNumber) {
				invoiceNo = branchNumber.invoiceNo
				receiptNo = internalReceiptNo(branchNumber.seriesCode, invoiceNo)
				if ((await schemaCapability(tx)).branchSeries) {
					await tx.execute(
						sql`SELECT set_config('app.series_branch_code', ${branchNumber.seriesCode}, true)`
					)
					await tx.execute(sql`
						UPDATE sales_invoice SET series_branch_code = ${branchNumber.seriesCode},
							series_number = ${branchNumber.seriesNumber}
						WHERE id = ${invoice.id} AND company_id = ${invoice.companyId}
					`)
				}
			}
		}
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
			let nextNo = Number(invoiceSequence.nextNo)
			// RON-340: with offline reservation on, skip numbers a phone holds.
			if (offlineNumberReservationEnabled() && nextNo <= Number(invoiceSequence.endNo))
				nextNo = await firstUnreservedNumber(tx, {
					companyId: invoice.companyId,
					documentTypes: [documentType, "invoice"],
					scope: "company",
					hasCounterScope: (await schemaCapability(tx)).branchSeries,
					candidate: nextNo,
				})
			if (nextNo > Number(invoiceSequence.endNo)) {
				throw new BadRequestException(`${documentLabel} series is exhausted.`)
			}
			invoiceNo = formatNewInvoiceNumber(
				nextNo,
				normalizeInvoiceNumberDigits(invoiceSequence.invoiceNumberDigits)
			)

			await tx
				.update(documentSeries)
				.set({ nextNo: nextNo + 1, updatedAt: counterUpdatedAt })
				.where(eq(documentSeries.id, invoiceSequence.id))
			if ((await schemaCapability(tx)).branchSeries) {
				await tx.execute(
					sql`SELECT set_config('app.series_branch_code', ${HEAD_OFFICE_SERIES_CODE}, true)`
				)
				await tx.execute(sql`
					UPDATE sales_invoice SET series_branch_code = ${HEAD_OFFICE_SERIES_CODE},
						series_number = ${nextNo}
					WHERE id = ${invoice.id} AND company_id = ${invoice.companyId}
				`)
			}
		}

		// An already-numbered draft still receives its official day only on issuance.
		// This read follows every number allocation lock above, including midnight waits.
		const now = new Date()
		// RON-342: an offline-issued invoice keeps the date printed on it.
		if (!historical && !manual?.manualSerial && !offlineIssued) {
			const allocation = manual?.allocation
			const effectiveDate = invoiceDateAtBoundary("electronic", "", now)
			assertBenefitIssuanceDate(
				invoice.transactionDate,
				effectiveDate.transactionDate,
				recordedBenefit || Boolean(allocation?.allocations?.length)
			)
			invoice.transactionDate = effectiveDate.transactionDate
		}

		// Make every required primary account visible before canonical posting takes
		// its ordered shared-account locks, including the subsequent cash journal.
		if (!historical && invoice.salesType === "cash" && actorId)
			await this.getPostingAccountId(tx, invoice.companyId, "1010", "cash settlement")
		const accountAggregates = await this.buildPostingAggregates(
			invoice.companyId,
			totals,
			documentType,
			tx
		)

		const paymentStatus = derivePaymentStatus(invoice.amountPaid, totals.netAmount)
		const nextStatus: SalesInvoiceStatus = paymentStatus === "paid" ? "paid" : "posted"

		await tx
			.update(salesInvoices)
			.set({
				receiptNo: historical ? invoice.receiptNo : receiptNo || invoiceNo,
				transactionDate: invoice.transactionDate,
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
			partyName: historical ? invoice.sourceCustomerName! : (customer?.name ?? "Walk-in Customer"),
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
		let archiveDocumentId: string | null = null
		if (!historical) {
			const postingCosts: InvoicePostingCostLine[] = []
			let defaultInventoryAccountId: number | undefined
			let defaultCogsAccountId: number | undefined
			for (const line of totals.lines) {
				const costAmount = line.cogsAmount
				if (costAmount !== line.inventoryReduction)
					throw new BadRequestException(
						"The invoice's original inventory and cost posting must agree."
					)
				const hasCost = (parseInvoiceMoneyCents(costAmount) ?? -1n) > 0n
				if (hasCost && !line.inventoryAccountId && defaultInventoryAccountId === undefined)
					defaultInventoryAccountId = await this.getPostingAccountId(
						tx,
						invoice.companyId,
						"1300",
						"original inventory cost evidence"
					)
				if (hasCost && !line.cogsAccountId && defaultCogsAccountId === undefined)
					defaultCogsAccountId = await this.getPostingAccountId(
						tx,
						invoice.companyId,
						"5000",
						"original cost evidence"
					)
				postingCosts.push({
					lineNo: line.lineNo,
					quantity: line.quantity,
					costAmount,
					inventoryAccountId: hasCost
						? (line.inventoryAccountId ?? defaultInventoryAccountId!)
						: null,
					cogsAccountId: hasCost ? (line.cogsAccountId ?? defaultCogsAccountId!) : null,
					inventoryAccountCode: null,
					cogsAccountCode: null,
				})
			}
			const accountIds = [
				...new Set(
					postingCosts
						.flatMap(line => [line.inventoryAccountId, line.cogsAccountId])
						.filter((id): id is number => id !== null)
				),
			]
			if (accountIds.length) {
				const accounts: Array<{ id: number; accountCode: string }> = await tx
					.select({ id: chartOfAccounts.id, accountCode: chartOfAccounts.accountCode })
					.from(chartOfAccounts)
					.where(
						and(
							eq(chartOfAccounts.companyId, invoice.companyId),
							inArray(chartOfAccounts.id, accountIds)
						)
					)
				const codes = new Map(accounts.map(account => [account.id, account.accountCode]))
				for (const line of postingCosts) {
					line.inventoryAccountCode =
						line.inventoryAccountId === null ? null : (codes.get(line.inventoryAccountId) ?? null)
					line.cogsAccountCode =
						line.cogsAccountId === null ? null : (codes.get(line.cogsAccountId) ?? null)
				}
			}
			archiveDocumentId = await this.documentArchive.captureInvoice(
				tx,
				invoice.id,
				"invoice_posted",
				actorId,
				postingCosts,
				{
					netAmount: totals.netAmount,
					outputVatAmount: totals.outputVatAmount,
					vatableAmount: totals.vatableAmount,
					vatExemptAmount: totals.vatExemptAmount,
					zeroRatedAmount: totals.zeroRatedAmount,
					withholdingTax: invoice.withholdingTax ?? "0.00",
					...(withholdingTaxAllocation ? { withholdingTaxAllocation } : {}),
					...(localSalesEvidence ? { vatOnLocalSales: localSalesEvidence.summary } : {}),
					lines: totals.lines,
				}
			)
		}
		if (!historical && !manual?.manualSerial && this.birEis)
			await this.birEis.capture(tx, invoice.id, archiveDocumentId)
		const netCents = parseInvoiceMoneyCents(totals.netAmount)
		const paidCents = parseInvoiceMoneyCents(invoice.amountPaid ?? "0") ?? 0n
		const withholdingCents = parseInvoiceMoneyCents(invoice.withholdingTax ?? "0") ?? 0n
		const remainingCents = netCents === null || netCents <= paidCents ? 0n : netCents - paidCents
		if (!historical && invoice.salesType === "cash" && actorId && remainingCents > 0n) {
			const appliedWithholding =
				withholdingCents > 0n
					? withholdingCents > remainingCents
						? remainingCents
						: withholdingCents
					: 0n
			const cashCents = remainingCents - appliedWithholding
			await this.paymentsService.createWithinTransaction(
				tx,
				{
					salesInvoiceId: invoice.id,
					tenderType: "cash",
					amountTendered: invoiceMoney(cashCents),
					amountApplied: invoiceMoney(cashCents),
					...(appliedWithholding > 0n
						? { withholdingApplied: invoiceMoney(appliedWithholding) }
						: {}),
					referenceNo: `AUTO-CASH-${invoice.id}`,
					notes: "Automatically recorded for Cash Sales.",
					receivedById: invoice.cashierId ?? actorId,
				},
				actorId,
				{ idempotentReference: true }
			)
		}
		await recordWorkspaceAudit(
			tx,
			salesInvoiceAuditEvent({
				action: "post",
				invoice: {
					...invoice,
					invoiceNo,
					receiptNo: historical ? invoice.receiptNo : receiptNo || invoiceNo,
					status: nextStatus,
					netAmount: totals.netAmount,
					balanceDue: computeBalanceDue(totals.netAmount, invoice.amountPaid),
					outputVatAmount: totals.outputVatAmount,
					discountAmount: totals.discountAmount,
				},
				userId: actorId ?? invoice.cashierId,
				before: salesInvoiceAuditValues(invoice),
				vatOnLocalSalesEvidence: localSalesEvidence,
				salesChannel:
					historical || manual?.manualSerial
						? undefined
						: (recordedSalesChannel(manual?.salesChannel) ?? "physical"),
				posting: {
					lineCount: lineRows.length,
					recordOrigin: historical ? "historical" : "system_issued",
					documentDate: philippineDateOnly(invoice.transactionDate),
					postedAt: now,
					canonicalJournalEntryId: canonical.journalEntryId,
					archiveDocumentId,
				},
			})
		)
		return true
	}

	private async recordIntegratedQlegalPayment(
		input: {
			id: number
			paymentMethod: NonNullable<QlegalPlatformFeeInput["paymentMethod"]>
			amount: string
			referenceNo: string
			receivedById: string
		},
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
		return this.buildInvoicePreview(await this.get(id, actorId))
	}

	async localSalesDraftPdfAllowed(companyId: string) {
		return Boolean(await loadRbeTaxRegime(this.db, companyId))
	}

	async getAuditedPreview(id: number, actorId: string) {
		const scope = await requireCompanyBranchScope(actorId, {}, this.db)
		const invoice = await this.loadInvoiceDetail(id, scope)
		const preview = await this.buildInvoicePreview(invoice)
		await this.recordInvoiceJsonAccess(invoice, scope, "invoice-preview")
		return preview
	}

	private async buildInvoicePreview(invoice: SalesInvoiceOutput) {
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
			[invoice.primaryDocumentNo, invoice.invoiceNo, invoice.receiptNo]
				.map(value => value?.trim())
				.find(value => value && value !== UNNUMBERED_DRAFT_LABEL) ?? ""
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
		const numbering = await this.invoiceNumberingBranch(invoice, branch)
		const seriesCode = invoiceSeriesCode({ ...numbering, number: primaryDocumentNoValue })
		// Rollover retires old rows; their ranges still identify previously issued
		// numeric invoices. Never borrow the current range, or the head office's for
		// a branch, when the match is absent or ambiguous (RON-421).
		const selectedSequence =
			!primaryDocumentNoValue && invoice.status !== "draft"
				? undefined
				: selectIssuingSeries<InvoiceFooterSeries>(
						seriesCode === HEAD_OFFICE_SERIES_CODE
							? invoiceSequences
							: (
									await loadBranchSeries(this.db, {
										companyId: invoice.companyId,
										code: seriesCode,
										branch: numbering.branch,
										documentType,
									})
								).map(branchFooterSeries),
						sequence => sequence,
						{ documentType, number: primaryDocumentNoValue }
					)
		const approvedInclusiveSeries = selectedSequence
			? approvedSeriesRange(selectedSequence, {
					number: primaryDocumentNoValue,
					digits: company.invoiceNumberDigits,
					prefix: selectedSequence.printedPrefix,
				})
			: "-"
		const documentLabel = documentLabelForType(documentType)
		const sellerVatRegistrationType =
			invoice.sellerVatRegistrationType ??
			(toNumber(invoice.outputVatAmount) > 0 ||
			toNumber(invoice.vatableAmount) > 0 ||
			toNumber(invoice.zeroRatedAmount) > 0
				? "vat"
				: companyVatRegistrationType(company))
		const classifiedNonVatSales = deriveRecordedNonVatSalesBreakdown({
			sellerVatRegistrationType: invoice.sellerVatRegistrationType,
			lines: invoice.lineItems.map(line => ({
				taxType: line.taxType,
				netAmount: line.netAmount,
				vatAmount: line.vatAmount,
			})),
			netAmount: invoice.netAmount,
			vatableSales: invoice.vatableAmount,
			vatAmount: invoice.outputVatAmount,
			zeroRatedSales: invoice.zeroRatedAmount,
		})

		const sellerIdentity = await this.registeredInvoiceSellerIdentity(
			invoice.companyId,
			company,
			invoice.branchId,
			invoice.id,
			branch
		)
		return {
			invoiceId: invoice.id,
			offlineReference: invoice.offlineReference ?? null,
			offlineCreatedAt: invoice.offlineCreatedAt ?? null,
			offlineProvisionalNumber: invoice.offlineProvisionalNumber ?? null,
			finalNumber: invoice.finalNumber ?? null,
			renumberReason: invoice.renumberReason ?? null,
			documentLabel: documentLabel.toUpperCase(),
			taxTreatment: savedInvoiceTaxTreatment(invoice, sellerVatRegistrationType),
			vatAndPercentageTaxExempt: isVatAndPercentageTaxExemptSale({
				sellerVatRegistrationType: invoice.sellerVatRegistrationType,
				lines: invoice.lineItems.map(line => ({
					taxType: line.taxType,
					vatAmount: line.vatAmount,
				})),
				vatableSales: invoice.vatableAmount,
				vatAmount: invoice.outputVatAmount,
				zeroRatedSales: invoice.zeroRatedAmount,
			}),
			...sellerIdentity,
			sellerVatRegistrationType,
			softwareVersion: provider.softwareVersion,
			posSupplierName: provider.posSupplierName,
			posSupplierTin: provider.posSupplierTin,
			posSupplierAddress: provider.posSupplierAddress,
			posSupplierAccreditationNo: provider.posSupplierAccreditationNo,
			posSupplierAccreditationIssuedAt: toDateOnly(provider.posSupplierAccreditationIssuedAt),
			posSupplierAccreditationValidUntil: toDateOnly(provider.posSupplierAccreditationValidUntil),
			terminalCode: terminal?.terminalCode ?? "",
			min: terminal?.machineIdentificationNo ?? "",
			serialNo: terminal?.serialNo ?? "",
			atpNo: selectedSequence?.atpNo ?? "",
			atpIssuedAt: selectedSequence?.atpNo?.trim() ? (selectedSequence.atpIssuedAt ?? null) : null,
			looseLeafPermitNo: selectedSequence?.looseLeafPermitNo ?? "",
			looseLeafPermitIssuedAt: selectedSequence?.looseLeafPermitNo?.trim()
				? (selectedSequence.looseLeafPermitIssuedAt ?? null)
				: null,
			...(await this.invoicePrintExtras(
				invoice.companyId,
				invoice.id,
				selectedSequence?.id ?? null
			)),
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
			customerAccountNo: customer?.customerNo ?? null,
			businessStyle: invoice.businessStyle,
			terms: invoice.terms,
			oscaPwdIdNo: invoice.oscaPwdIdNo,
			beneficiaryIdType: invoice.beneficiaryIdType ?? null,
			beneficiaryIdNo: invoice.beneficiaryIdNo ?? null,
			statutoryDiscountBreakdown: invoice.statutoryDiscountBreakdown ?? null,
			statutoryBenefitVerification: invoice.statutoryBenefitVerification ?? null,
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
			...(invoice.vatOnLocalSales ? { vatOnLocalSales: invoice.vatOnLocalSales } : {}),
			lineItems: invoice.lineItems.map(line => ({
				taxType: line.taxType ?? null,
				unit: line.unit,
				description: line.description,
				quantity: line.quantity,
				unitPrice: line.unitPrice,
				discountAmount: line.discountAmount,
				vatAmount: line.vatAmount,
				...(line.localSalesVatAmount === undefined
					? {}
					: { localSalesVatAmount: line.localSalesVatAmount }),
				netAmount: line.netAmount,
			})),
			summary: {
				subtotal: invoice.grossAmount,
				discountTotal: invoice.discountAmount,
				vatableSales: invoice.vatableAmount,
				vatExemptSales: invoice.vatExemptAmount,
				nonVatSales: classifiedNonVatSales?.nonVatSales,
				exemptSales: classifiedNonVatSales?.exemptSales,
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

	/** The branch facts that decide which series numbers this invoice, read as stored. */
	private async invoiceNumberingBranch(
		invoice: SalesInvoiceOutput,
		branch: typeof branches.$inferSelect | null
	): Promise<{ savedCode: string | null; branch: Record<string, unknown> | null }> {
		const [stored] =
			typeof this.db.execute === "function"
				? rowsFromExecuteResult<{
						savedCode: string | null
						branch: Record<string, unknown> | null
					}>(
						await this.db.execute(sql`
							SELECT to_jsonb(i)->>'series_branch_code' AS "savedCode", to_jsonb(b) AS branch
							FROM sales_invoice i
							LEFT JOIN branches b ON b.id = i.branch_id AND b.company_id = i.company_id
							WHERE i.id = ${invoice.id} AND i.company_id = ${invoice.companyId} LIMIT 1
						`)
					)
				: []
		return {
			savedCode: stored?.savedCode ?? null,
			branch:
				stored?.branch ??
				(branch ? { code: branch.code, is_head_office: branch.isHeadOffice } : null),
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
		const templateType = input.templateType ?? "vat_invoice"
		const values = normalizeReceiptTemplateInput(input)
		return this.db.transaction(async tx => {
			const company = await this.getCompany(input.companyId, tx, true)
			const now = new Date()
			const [existing] = await tx
				.select()
				.from(receiptTemplates)
				.where(
					and(
						eq(receiptTemplates.companyId, input.companyId),
						eq(receiptTemplates.templateType, templateType)
					)
				)
				.limit(1)
			const previous = this.mapReceiptTemplate(existing ?? null, company, templateType)
			const savedCompany = {
				...company,
				invoiceNumberDigits: input.invoiceNumberDigits ?? previous.invoiceNumberDigits,
			}
			if (input.invoiceNumberDigits !== undefined) {
				await tx
					.update(companies)
					.set({ invoiceNumberDigits: input.invoiceNumberDigits, updatedAt: now })
					.where(eq(companies.id, input.companyId))
			}

			const saved = existing
				? (
						await tx
							.update(receiptTemplates)
							.set({ ...values, updatedAt: now })
							.where(eq(receiptTemplates.id, existing.id))
							.returning()
					)[0]
				: (
						await tx
							.insert(receiptTemplates)
							.values({
								companyId: input.companyId,
								...values,
								createdAt: now,
								updatedAt: now,
							})
							.returning()
					)[0]
			if (!saved)
				throw new ServiceUnavailableException("The invoice template settings could not be saved.")
			const next = this.mapReceiptTemplate(saved, savedCompany, templateType)
			await recordWorkspaceAudit(tx, {
				companyId: input.companyId,
				userId: actorId ?? null,
				action: existing ? "update" : "create",
				module: "receipt-template",
				entityName: "receipt_template",
				entityId: String(saved.id),
				activity: `${existing ? "Updated" : "Created"} ${templateType.replaceAll("_", " ")} settings`,
				oldValues: receiptTemplateAuditControls(previous),
				newValues: receiptTemplateAuditControls(next),
			})
			return next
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

	async assertInvoiceScope(companyId: string, documentType?: string, db: any = this.db) {
		const company = await this.getCompany(companyId, db)
		const type = normalizedInvoiceDocumentType(documentType)
		if (
			(company.issuingScope === "goods_only" &&
				type !== "sales_invoice" &&
				type !== "commercial_invoice") ||
			(company.issuingScope === "services_only" && type !== "service_invoice")
		) {
			throw new BadRequestException(
				company.issuingScope === "goods_only"
					? "Your company issues Sales Invoices for goods only."
					: "Your company issues Service Invoices for services only."
			)
		}
	}

	async assertDraftBranchAccess(companyId: string, branchId: unknown, actorId: string) {
		const supplied =
			branchId === "" || branchId === null || branchId === undefined ? undefined : Number(branchId)
		if (supplied !== undefined && (!Number.isSafeInteger(supplied) || supplied <= 0))
			throw new ForbiddenException("Select a valid issuing branch before preparing an invoice PDF.")
		const scope = await requireCompanyBranchScope(
			actorId,
			{ requestedBranchId: supplied, requireConcrete: true },
			this.db
		)
		if (scope.companyId !== companyId)
			throw new NotFoundException("Invoice not found in this company workspace.")
		return scope.branchId
	}

	async draftSellerIdentity(companyId: string, branchId: unknown, actorId: string) {
		const scopedBranchId = await this.assertDraftBranchAccess(companyId, branchId, actorId)
		if (scopedBranchId === null)
			throw new ForbiddenException("Select a valid issuing branch before preparing an invoice PDF.")
		const company = await this.getCompany(companyId)
		const identity = await this.registeredInvoiceSellerIdentity(companyId, company, scopedBranchId)
		return {
			branchId: String(scopedBranchId),
			branchName: identity.branchName,
			branchAddress: identity.branchAddress,
			sellerRegisteredName: identity.taxpayerName,
			sellerTradeName: identity.tradeName,
			sellerTin: identity.tin,
			sellerVatRegistrationType: companyVatRegistrationType(company),
			sellerAddress: identity.registeredAddress,
			sellerBranchCode: identity.branchCode,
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
		if (!customer && input.recordOrigin !== "historical" && input.salesType === "credit")
			throw new BadRequestException(CHARGE_CUSTOMER_REFUSAL)
		if (customer && customer.companyId !== input.companyId) {
			throw new BadRequestException("Customer does not belong to this company.")
		}

		if (customer?.arStatus === "blocked") {
			throw new BadRequestException("Cannot create invoice for blocked customer.")
		}
		// INV-7: a charge sale leaves a receivable, so a Cash Only customer can't
		// carry one. Historical records copy a sale that already happened.
		if (
			input.recordOrigin !== "historical" &&
			input.salesType === "credit" &&
			customer?.arStatus === "cash_only"
		) {
			throw new BadRequestException(CASH_ONLY_CHARGE_REFUSAL)
		}
	}

	private async assertPostingPreconditions(invoice: SalesInvoiceRow, db: any = this.db) {
		const customer = invoice.customerId ? await this.getCustomer(invoice.customerId, db) : null
		// Posting validates this invoice's tax, accounts, number and balanced journal
		// below. Navigation progress and a nonzero opening entry are not prerequisites
		// for recording an otherwise valid sale.
		const requiresCustomer = Boolean(invoice.customerId) || invoice.salesType !== "cash"
		if (invoice.recordOrigin !== "historical" && requiresCustomer && !customer) {
			throw new BadRequestException("Posting blocked: customer is required.")
		}
		if (customer && customer.companyId !== invoice.companyId)
			throw new BadRequestException("Posting blocked: customer does not belong to this company.")
		if (customer?.arStatus === "blocked") {
			throw new BadRequestException("Posting blocked: customer is blocked.")
		}
	}

	private async assertOrdinaryBenefitClear(
		input: SalesInvoiceUpdateInput,
		invoice: SalesInvoiceRow,
		tx: any
	) {
		if (!input.statutoryBenefitClearConfirmed)
			throw new BadRequestException(
				"Review and confirm the original ordinary tax treatment and discounts before removing a recorded statutory benefit."
			)
		const taxIds = [
			...new Set(input.lineItems.flatMap(line => (line.taxConfigId ? [line.taxConfigId] : []))),
		]
		const taxes: Array<typeof taxConfigurations.$inferSelect> = taxIds.length
			? await tx.select().from(taxConfigurations).where(inArray(taxConfigurations.id, taxIds))
			: []
		const taxById = new Map(
			taxes
				.filter(tax => tax.companyId === input.companyId && tax.isActive)
				.map(tax => [tax.id, tax])
		)
		for (const [index, line] of input.lineItems.entries()) {
			const tax = line.taxConfigId ? taxById.get(line.taxConfigId) : undefined
			if (!tax)
				throw new BadRequestException(
					`Select an active company ordinary tax treatment for line ${index + 1} before removing its statutory benefit.`
				)
			const proof = invoice.statutoryDiscountBreakdown?.find(row => row.lineNo === index + 1)
			if (!proof) continue
			const originalType =
				proof.originalTaxType ?? (Number(proof.vatExemptionAmount) > 0 ? "vatable" : undefined)
			const originalRate =
				proof.originalTaxRate ?? (originalType === "vatable" ? proof.vatExemptionRate : undefined)
			if (
				(originalType && tax.taxType !== originalType) ||
				(originalRate !== undefined &&
					originalRate !== null &&
					Number(tax.rate) !== Number(originalRate))
			)
				throw new BadRequestException(
					`Line ${index + 1} must restore its verified original ordinary tax treatment before removing the statutory benefit.`
				)
			if (
				proof.originalDiscountAmount !== undefined &&
				parseInvoiceMoneyCents(line.discountAmount ?? "0") !==
					parseInvoiceMoneyCents(proof.originalDiscountAmount)
			)
				throw new BadRequestException(
					`Restore the recorded original ordinary discount for line ${index + 1} before removing its statutory benefit.`
				)
			if (line.discountAmount === undefined)
				throw new BadRequestException(
					`Review and enter the ordinary discount for line ${index + 1}; do not carry over its statutory deduction.`
				)
		}
	}

	private async prepareStatutoryBenefitContext(
		input: SalesInvoiceCreateInput,
		actorId: string | undefined,
		tx: any,
		existing?: SalesInvoiceRow
	): Promise<VerifiedBenefitContext | undefined> {
		const verification =
			input.statutoryBenefitVerification === undefined
				? existing?.statutoryBenefitVerification
				: input.statutoryBenefitVerification
		if (!verification) {
			if (input.oscaPwdIdNo?.trim() && !existing?.oscaPwdIdNo?.trim())
				throw new BadRequestException(
					"Review item classifications and verify the statutory benefit before applying an automatic discount."
				)
			return undefined
		}
		if (input.recordOrigin === "historical")
			throw new BadRequestException(
				"Historical invoices retain their recorded discounts; current statutory policies cannot be applied."
			)
		if (!actorId)
			throw new BadRequestException(
				"An authenticated verifier is required for a statutory benefit."
			)
		const beneficiaryType =
			input.beneficiaryIdType === undefined ? existing?.beneficiaryIdType : input.beneficiaryIdType
		const beneficiaryIdNo = (
			input.beneficiaryIdNo === undefined ? existing?.beneficiaryIdNo : input.beneficiaryIdNo
		)?.trim()
		if (
			!beneficiaryType ||
			!beneficiaryIdNo ||
			!(input.discountBeneficiaryName ?? existing?.discountBeneficiaryName)?.trim() ||
			!(input.discountBeneficiaryAddress ?? existing?.discountBeneficiaryAddress)?.trim()
		)
			throw new BadRequestException(
				"Record the verified beneficiary category, ID, name and address before applying a statutory benefit."
			)
		if (existing) {
			const adjustments: Array<typeof salesDiscounts.$inferSelect> = await tx
				.select()
				.from(salesDiscounts)
				.where(eq(salesDiscounts.salesInvoiceId, existing.id))
			const reversedIds = new Set(
				adjustments.flatMap(row => (row.reversalOfId ? [row.reversalOfId] : []))
			)
			if (
				adjustments.some(
					row => !row.reversalOfId && Number(row.amount) > 0 && !reversedIds.has(row.id)
				)
			)
				throw new BadRequestException(
					"Reverse or remove existing invoice-wide discounts before applying a per-item statutory benefit."
				)
		}
		const adjusted = await lockAndLoadStatutoryBenefitVerification(tx, {
			companyId: input.companyId,
			beneficiaryType,
			beneficiaryIdNo,
			transactionDate: input.transactionDate,
			excludeInvoiceId: existing?.id,
			verification,
		})
		return {
			beneficiaryType,
			beneficiaryIdNo,
			transactionDate: input.transactionDate,
			verification: {
				...adjusted,
				verifiedById: actorId,
				verifiedAt: new Date().toISOString(),
				policyVersion: STATUTORY_POLICY_VERSION,
			},
		}
	}

	/** Posting consumes saved financial facts; catalog changes cannot reprice a recorded benefit. */
	private async computeRecordedInvoiceTotals(
		invoice: SalesInvoiceRow,
		savedLines: SalesInvoiceLineRow[],
		db: any
	): Promise<ComputedTotals> {
		const allocation = await this.loadGroupAllocation(db, invoice.id, invoice.companyId)
		const accepted = allocation
			? acceptRecordedGroupInvoice({
					allocation,
					grossAmount: invoice.grossAmount,
					discountAmount: invoice.discountAmount,
					vatableAmount: invoice.vatableAmount,
					vatExemptAmount: invoice.vatExemptAmount,
					zeroRatedAmount: invoice.zeroRatedAmount,
					outputVatAmount: invoice.outputVatAmount,
					netAmount: invoice.netAmount,
					statutoryDiscount: invoice.scPwdDiscount,
					lines: savedLines.map(line => ({
						lineNo: line.lineNo,
						grossAmount: line.grossAmount,
						discountAmount: line.discountAmount,
						netAmount: line.netAmount,
						outputVatAmount: line.outputVatAmount,
						vatInclusive: line.vatInclusive,
						taxType: line.taxType,
					})),
				})
			: null
		if (accepted && "error" in accepted) throw new BadRequestException(accepted.error)
		const restoredByLine = new Map(
			(accepted && !("error" in accepted) ? accepted.lines : []).map(line => [line.lineNo, line])
		)
		const sourceLines = allocation
			? savedLines.map(line => {
					const restored = restoredByLine.get(line.lineNo)
					return restored
						? {
								...line,
								netAmount: String(restored.netAmount),
								outputVatAmount: String(restored.outputVatAmount ?? line.outputVatAmount),
							}
						: line
				})
			: savedLines
		if (!["vat", "non_vat"].includes(invoice.sellerVatRegistrationType ?? ""))
			throw new BadRequestException(
				"Review the saved seller registration before posting this discounted invoice."
			)
		const productIds = [
			...new Set(
				savedLines.flatMap(line => (line.productServiceId ? [line.productServiceId] : []))
			),
		]
		const products: Array<typeof productsServices.$inferSelect> = productIds.length
			? await db.select().from(productsServices).where(inArray(productsServices.id, productIds))
			: []
		const productById = new Map(
			products
				.filter(product => product.companyId === invoice.companyId)
				.map(product => [product.id, product])
		)
		const proofByLine = new Map(
			(invoice.statutoryDiscountBreakdown ?? [])
				.filter(proof => proof.policyCode)
				.map(proof => [proof.lineNo, proof])
		)
		const sums = {
			grossAmount: 0n,
			discountAmount: 0n,
			netAmount: 0n,
			outputVatAmount: 0n,
			vatableAmount: 0n,
			vatExemptAmount: 0n,
			zeroRatedAmount: 0n,
		}
		const lines = sourceLines.map(line => {
			const gross = parseInvoiceMoneyCents(line.grossAmount),
				discount = parseInvoiceMoneyCents(line.discountAmount),
				net = parseInvoiceMoneyCents(line.netAmount),
				vat = parseInvoiceMoneyCents(line.outputVatAmount)
			if (
				gross === null ||
				discount === null ||
				net === null ||
				vat === null ||
				(line.vatInclusive && vat > net) ||
				!line.taxType ||
				!["vatable", "vat_exempt", "zero_rated", "non_vat", "out_of_scope"].includes(line.taxType)
			)
				throw new BadRequestException(
					`Review saved financial facts for discounted line ${line.lineNo}.`
				)
			if (line.taxType !== "vatable" && vat > 0n)
				throw new BadRequestException(`Saved VAT contradicts line ${line.lineNo}'s tax treatment.`)
			if (gross - discount !== net)
				throw new BadRequestException(
					`Saved discount and VAT do not reconcile for line ${line.lineNo}.`
				)
			if (
				invoice.sellerVatRegistrationType === "non_vat" &&
				(vat > 0n || line.taxType === "vatable" || line.taxType === "zero_rated")
			)
				throw new BadRequestException(
					"A saved NON-VAT invoice cannot contain VAT or zero-rated sales."
				)
			const product = line.productServiceId ? productById.get(line.productServiceId) : undefined
			if (line.productServiceId && !product)
				throw new BadRequestException("A saved invoice product is unavailable in this company.")
			const cogs =
				product?.type === "product" ? round2(toNumber(product.cost) * toNumber(line.quantity)) : 0
			const total = net + (line.vatInclusive ? 0n : vat)
			const revenue = net - (line.vatInclusive ? vat : 0n)
			const proof = proofByLine.get(line.lineNo)
			if (
				proof &&
				(parseInvoiceMoneyCents(proof.sourceNetAmount) !== net ||
					parseInvoiceMoneyCents(proof.sourceDiscountAmount) !== discount ||
					parseInvoiceMoneyCents(proof.netAmount) !== total ||
					parseInvoiceMoneyCents(proof.outputVat) !== vat ||
					parseInvoiceMoneyCents(proof.revenueAmount) !== revenue ||
					proof.originalVatInclusive !== line.vatInclusive)
			)
				throw new BadRequestException(`Saved statutory proof does not match line ${line.lineNo}.`)
			sums.grossAmount += gross
			sums.discountAmount += discount
			sums.netAmount += total
			sums.outputVatAmount += vat
			if (line.taxType === "vatable") {
				const recordedBase = proof ? parseInvoiceMoneyCents(proof.vatableSales) : revenue
				if (recordedBase === null)
					throw new BadRequestException("Review the saved statutory VAT base before posting.")
				sums.vatableAmount += recordedBase
			} else if (line.taxType === "zero_rated") sums.zeroRatedAmount += net
			else sums.vatExemptAmount += net
			return {
				lineNo: line.lineNo,
				eisItemName: product?.name?.trim() || undefined,
				eisNetBase:
					proof?.amountNetOfVat ??
					(!line.vatInclusive || discount === 0n ? invoiceMoney(revenue + discount) : null),
				eisNetDiscount:
					proof?.discountBaseNetOfVat ??
					(!line.vatInclusive || discount === 0n ? invoiceMoney(discount) : null),
				eisStatutoryDiscountAmount:
					proof?.discountSource === "regular_promotion" ? undefined : proof?.discountAmount,
				eisDiscountCategory:
					proof && proof.discountSource !== "regular_promotion"
						? (proof.beneficiaryType ?? "unknown")
						: "regular",
				eisTaxSales:
					proof && line.taxType === "vatable" ? proof.vatableSales : invoiceMoney(revenue),
				productServiceId: line.productServiceId,
				excludeFromStatutoryBenefit: line.excludeFromStatutoryBenefit,
				unit: line.unit,
				description: line.description,
				quantity: line.quantity,
				unitPrice: line.unitPrice,
				grossAmount: line.grossAmount,
				discountAmount: line.discountAmount,
				netAmount: line.netAmount,
				taxConfigId: line.taxConfigId,
				taxType: line.taxType,
				vatInclusive: line.vatInclusive,
				vatAmount: line.outputVatAmount,
				outputVatAmount: line.outputVatAmount,
				revenueAmount: invoiceMoney(revenue),
				cogsAmount: cogs.toFixed(2),
				inventoryReduction: cogs.toFixed(2),
				salesAccountId: product?.salesAccountId ?? null,
				inventoryAccountId: product?.inventoryAccountId ?? null,
				cogsAccountId: product?.cogsAccountId ?? null,
				productType: product?.type ?? null,
			}
		})
		if (!accepted) {
			for (const key of Object.keys(sums) as Array<keyof typeof sums>)
				if (parseInvoiceMoneyCents(invoice[key]) !== sums[key])
					throw new BadRequestException(
						"Saved discounted invoice totals do not reconcile with its recorded lines."
					)
		}
		return {
			...(Object.fromEntries(
				Object.entries(sums).map(([key, amount]) => [key, invoiceMoney(amount)])
			) as Pick<ComputedTotals, keyof typeof sums>),
			...(accepted && !("error" in accepted)
				? {
						vatableAmount: accepted.vatableAmount,
						vatExemptAmount: accepted.vatExemptAmount,
						outputVatAmount: accepted.outputVatAmount,
						netAmount: accepted.netAmount,
						statutoryDiscountAmount: accepted.statutoryDiscountAmount,
						groupDiscountAllocation: allocation,
					}
				: { statutoryDiscountAmount: invoice.scPwdDiscount }),
			sellerVatRegistrationType: invoice.sellerVatRegistrationType as "vat" | "non_vat",
			lines,
			statutoryDiscountBreakdown: invoice.statutoryDiscountBreakdown,
			statutoryBenefitVerification: invoice.statutoryBenefitVerification,
		}
	}

	private async verifyLocalSales(
		input: {
			companyId: string
			customerId?: number | null
			documentType?: string
			vatOnLocalSalesRemittance?: VatOnLocalSalesRemittance | null
			statutoryBenefitVerification?: unknown
			oscaPwdIdNo?: string | null
			groupBeneficiaries?: readonly unknown[]
		},
		unsupportedInvoice: boolean,
		db: DBClient
	) {
		const remittance = input.vatOnLocalSalesRemittance
		if (!remittance) return null
		if (
			input.statutoryBenefitVerification ||
			input.oscaPwdIdNo?.trim() ||
			input.groupBeneficiaries?.length
		)
			throw new BadRequestException(
				"Record sales covered by a statutory benefit separately from sales subject to VAT on Local Sales."
			)
		if (remittance === "buyer_goods_ecozone" && input.documentType === "service_invoice")
			throw new BadRequestException(
				"Form 0605 applies to qualifying goods from an economic zone or freeport."
			)
		// Company Profile writes this append-only setting while holding the same company row.
		await db
			.select({ id: companies.id })
			.from(companies)
			.where(eq(companies.id, input.companyId))
			.for("share")
		const regime = await loadRbeTaxRegime(db, input.companyId)
		const buyer = input.customerId ? await this.getCustomer(input.customerId, db) : null
		validateLocalSalesBuyer(remittance, buyer?.companyId === input.companyId ? buyer.type : null)
		return validateLocalSalesSelection({
			remittance,
			regime,
			buyerTin: buyer?.companyId === input.companyId && buyer.name.trim() ? buyer.tin : null,
			unsupportedInvoice,
		})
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
			excludeFromStatutoryBenefit?: boolean
			vatInclusive?: boolean
		}>,
		companyId: string,
		pwdEligible = false,
		requirePostingMappings = false,
		additionalVat?: string,
		db: Pick<DBClient, "select"> = this.db,
		...[benefitContext, localSales]: [
			benefitContext?: VerifiedBenefitContext,
			localSales?: VatOnLocalSalesRemittance | null,
		]
	): Promise<ComputedTotals> {
		if (inputLines.length === 0) {
			throw new BadRequestException("At least one line item is required.")
		}

		const [company] = await db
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
			? await db.select().from(productsServices).where(inArray(productsServices.id, productIds))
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
			? await db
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
				? db.select().from(taxConfigurations).where(inArray(taxConfigurations.id, taxIds))
				: Promise.resolve([]),
			db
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
				? db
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
		// RON-419: the calculation's own summary rows, for the preview only.
		const sales = {
			totalSalesVatInclusive: 0n,
			lessVat: 0n,
			amountNetOfVat: 0n,
			discountBase: 0n,
			nonVatSales: 0n,
			exemptSales: 0n,
		}
		const statutoryDiscountBreakdown: StatutoryDiscountBreakdownRow[] = []
		const benefitState = benefitContext
			? createStatutoryBenefitState({
					beneficiaryType: benefitContext.beneficiaryType,
					beneficiaryIdNo: benefitContext.beneficiaryIdNo,
					transactionDate: benefitContext.transactionDate,
					verification: benefitContext.verification,
				})
			: undefined
		if (benefitState?.errors.length) throw new BadRequestException(benefitState.errors.join(" "))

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
					if (
						(product.inventoryAccountId && !activeAccountById.has(product.inventoryAccountId)) ||
						(product.cogsAccountId && !activeAccountById.has(product.cogsAccountId))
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
			let taxConfigId = pwdEligible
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
			if (requirePostingMappings && !tax)
				throw new BadRequestException(
					`Posting blocked: select an active company tax treatment for line ${index + 1} before posting.`
				)
			const localSalesRate = localSales
				? localSalesTaxForLine(tax?.taxType, tax?.rate, sellerIsNonVat)
				: null
			if (
				localSalesRate &&
				localSales === "buyer_goods_ecozone" &&
				product &&
				product.type !== "product"
			)
				throw new BadRequestException(
					"Form 0605 applies to qualifying goods from an economic zone or freeport."
				)
			const vatInclusive = sellerIsNonVat && !localSalesRate ? false : (line.vatInclusive ?? true)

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
			const originalRate = benefitContext
				? originalTax?.taxType === "vatable"
					? originalTax.rate
					: "0"
				: (suppliedRate ?? (originalTax?.taxType === "vatable" ? originalTax.rate : undefined))
			const ordinaryLine = benefitState
				? calculateInvoiceAmounts({
						lines: [
							{
								quantity: line.quantity,
								unitPrice: line.unitPrice,
								discountAmount: "0",
								taxType: tax?.taxType ?? null,
								taxRate: tax?.rate,
								vatInclusive,
							},
						],
						sellerIsNonVat,
					})
				: undefined
			if (ordinaryLine && !ordinaryLine.isComplete)
				throw new BadRequestException(ordinaryLine.errors.join(" "))
			const decision = benefitState
				? resolveStatutoryLineBenefit(
						{
							lineNo: index + 1,
							productServiceId: product?.id ?? null,
							productType: product?.type,
							classification: product?.statutoryDiscountClassification,
							quantity: line.quantity,
							grossSalesVatInclusive: ordinaryLine!.lines[0]!.grossSalesVatInclusive,
							excludeFromStatutoryBenefit: line.excludeFromStatutoryBenefit,
						},
						benefitState
					)
				: undefined
			if (decision?.status === "verification_required")
				throw new BadRequestException(`Line ${index + 1}: ${decision.reason}`)
			// A used-up weekly BNPC allowance leaves the rest of the sale at its ordinary price.
			const weeklyAllowanceUsed =
				decision?.policyCode?.startsWith("bnpc_") &&
				(benefitState?.remainingWeeklyCents === 0n ||
					benefitState?.remainingWeeklyDiscountCents === 0n)
			if (
				decision?.status === "not_eligible" &&
				decision.policyCode &&
				!decision.benefit &&
				!weeklyAllowanceUsed
			)
				throw new BadRequestException(`Line ${index + 1}: ${decision.reason}`)
			const calculated = calculateInvoiceAmounts({
				lines: [
					{
						quantity: line.quantity,
						unitPrice: line.unitPrice,
						discountAmount: line.discountAmount ?? "0",
						taxType: localSalesRate ? "vatable" : (tax?.taxType ?? "vat_exempt"),
						taxRate: localSalesRate ?? tax?.rate,
						vatInclusive,
						vatExemptionRate: originalRate,
						statutoryBenefit: decision?.benefit,
					},
				],
				sellerIsNonVat: sellerIsNonVat && !localSalesRate,
				statutoryDiscountEligible: pwdEligible,
			})
			if (!calculated.isComplete) throw new BadRequestException(calculated.errors.join(" "))
			const result = calculated.lines[0]!
			if (result.benefit && decision && benefitState) {
				commitStatutoryBenefitUsage(benefitState, decision)
				if (result.taxType === "vat_exempt" && tax?.taxType === "vatable") {
					if (!pwdTax)
						throw new BadRequestException(
							"An active VAT-exempt tax configuration is required for this verified benefit."
						)
					taxConfigId = pwdTax.id
				}
			}
			grossAmount += parseInvoiceMoneyCents(result.grossAmount)!
			discountAmount += parseInvoiceMoneyCents(result.discountAmount)!
			vatableAmount += parseInvoiceMoneyCents(calculated.vatableSales)!
			vatExemptAmount += parseInvoiceMoneyCents(calculated.vatExemptSales)!
			zeroRatedAmount += parseInvoiceMoneyCents(calculated.vatZeroRatedSales)!
			const buyerRemits = localSalesRate !== null && localSales !== "seller_b2c"
			const sellerVat = buyerRemits ? "0.00" : result.vatAmount
			const sellerReceivable = buyerRemits ? result.revenueAmount : calculated.netAmount
			outputVatAmount += parseInvoiceMoneyCents(sellerVat)!
			netAmount += parseInvoiceMoneyCents(sellerReceivable)!
			statutoryDiscountAmount += parseInvoiceMoneyCents(calculated.scPwdDiscount)!
			for (const key of Object.keys(sales) as Array<keyof typeof sales>)
				sales[key] += parseInvoiceMoneyCents(calculated[key])!

			const lineDescription =
				line.description?.trim() || product?.description || product?.name || `Line ${index + 1}`
			if (pwdEligible) {
				const rate = Number(originalRate)
				statutoryDiscountBreakdown.push({
					lineNo: index + 1,
					description: lineDescription,
					discountRate: "0.20",
					discountBase: result.amountNetOfVat,
					discountAmount: result.statutoryDiscount,
					vatExemptionRate: sellerIsNonVat
						? "0"
						: originalRate !== undefined && Number.isFinite(rate) && rate >= 0 && rate <= 1
							? String(rate)
							: null,
					vatExemptionAmount: result.vatBeforeDiscount,
				})
			}
			if (result.benefit && decision?.benefit) {
				statutoryDiscountBreakdown.push({
					lineNo: index + 1,
					description: lineDescription,
					...result.benefit,
					policyCode: decision.policyCode,
					policyVersion: decision.policyVersion,
					beneficiaryType: decision.beneficiaryType,
					categoryCodes: decision.categoryCodes,
					capEligibleAmount: decision.capEligibleAmount,
					lpgKilograms: decision.lpgKilograms,
					keroseneLitres: decision.keroseneLitres,
				})
			}

			const costPerUnit = product?.type === "product" ? toNumber(product.cost) : 0
			const cogsAmount = round2(costPerUnit * quantity)

			return {
				lineNo: index + 1,
				eisItemName: product?.name?.trim() || undefined,
				eisNetBase: result.amountNetOfVat,
				eisNetDiscount: result.discountBase,
				eisStatutoryDiscountAmount:
					result.benefit?.discountSource === "regular_promotion"
						? undefined
						: result.statutoryDiscount,
				eisDiscountCategory:
					result.benefit && result.benefit.discountSource !== "regular_promotion"
						? (decision?.beneficiaryType ?? "unknown")
						: pwdEligible
							? "unknown"
							: "regular",
				eisTaxSales: result.taxType === "vatable" ? calculated.vatableSales : result.revenueAmount,
				excludeFromStatutoryBenefit: line.excludeFromStatutoryBenefit ?? false,
				productServiceId: product?.id ?? line.productServiceId ?? null,
				unit: line.unit?.trim() || "unit",
				description: lineDescription,
				quantity: result.quantity,
				unitPrice: result.unitPrice,
				discountAmount: result.discountAmount,
				taxConfigId: taxConfigId ?? null,
				taxType: result.taxType ?? tax?.taxType ?? null,
				vatInclusive,
				vatAmount: sellerVat,
				...(localSalesRate ? { localSalesVatAmount: result.vatAmount } : {}),
				netAmount: buyerRemits ? result.revenueAmount : result.netAmount,
				grossAmount: result.grossAmount,
				cogsAmount: cogsAmount.toFixed(2),
				revenueAmount: result.revenueAmount,
				outputVatAmount: sellerVat,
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
			statutoryDiscountBreakdown: pwdEligible || benefitContext ? statutoryDiscountBreakdown : null,
			statutoryBenefitVerification: benefitContext?.verification ?? null,
			sellerVatRegistrationType: companyVatRegistrationType(company as CompanyRow),
			grossAmount: invoiceMoney(grossAmount),
			discountAmount: invoiceMoney(discountAmount),
			vatableAmount: invoiceMoney(vatableAmount),
			vatExemptAmount: invoiceMoney(vatExemptAmount),
			zeroRatedAmount: invoiceMoney(zeroRatedAmount),
			outputVatAmount: invoiceMoney(outputVatAmount),
			netAmount: invoiceMoney(netAmount),
			salesSummary: {
				totalSalesVatInclusive: invoiceMoney(sales.totalSalesVatInclusive),
				lessVat: invoiceMoney(sales.lessVat),
				amountNetOfVat: invoiceMoney(sales.amountNetOfVat),
				discountBase: invoiceMoney(sales.discountBase),
				nonVatSales: invoiceMoney(sales.nonVatSales),
				exemptSales: invoiceMoney(sales.exemptSales),
				statutoryBenefit: statutoryDiscountBreakdown.some(
					row => row.discountSource !== "regular_promotion"
				),
			},
			lines,
		}
	}

	private async buildPostingAggregates(
		companyId: string,
		totals: ComputedTotals,
		documentType: "sales_invoice" | "service_invoice" | "commercial_invoice",
		db: any = this.db
	) {
		const receivableAccountId = await this.getPostingAccountId(
			db,
			companyId,
			"1100",
			"accounts receivable"
		)
		const defaultRevenueAccountId = totals.lines.some(line => !line.salesAccountId)
			? await this.getPostingAccountId(
					db,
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

		const groupFigures = totals.groupDiscountAllocation?.allocations?.length
			? groupInvoiceFigures(totals.groupDiscountAllocation, toNumber(totals.grossAmount))
			: null
		if (groupFigures && "error" in groupFigures) throw new BadRequestException(groupFigures.error)
		const grouped = groupFigures && !("error" in groupFigures) ? groupFigures : null
		addDebit(receivableAccountId, toNumber(grouped ? grouped.totalDue : totals.netAmount))

		if (grouped) {
			const salesCents = Math.round(
				(toNumber(grouped.vatableSales) + toNumber(grouped.vatExemptSales)) * 100
			)
			const statutoryCents = Math.round(toNumber(grouped.statutoryDiscount) * 100)
			const baseCents = salesCents - statutoryCents
			if (baseCents < 0)
				throw new BadRequestException(
					"Saved discounted invoice totals do not reconcile with its recorded lines."
				)
			const shares = distributeCents(
				baseCents,
				totals.lines.map(line => Math.max(Math.round(toNumber(line.grossAmount) * 100), 0))
			)
			for (const [index, line] of totals.lines.entries()) {
				const revenue = (shares[index] ?? 0) / 100
				if (revenue > 0.009) {
					const revenueAccountId = line.salesAccountId ?? defaultRevenueAccountId
					if (!revenueAccountId)
						throw new BadRequestException("Posting blocked: sales account mapping is missing.")
					addCredit(revenueAccountId, revenue)
				}
			}
			const vat = toNumber(grouped.outputVat)
			if (vat > 0.009) {
				const taxLine = totals.lines.find(line => line.taxConfigId)
				const tax = taxLine?.taxConfigId
					? (
							await db
								.select({ outputVatAccountId: taxConfigurations.outputVatAccountId })
								.from(taxConfigurations)
								.where(eq(taxConfigurations.id, taxLine.taxConfigId))
								.limit(1)
						)[0]
					: undefined
				addCredit(
					tax?.outputVatAccountId ??
						(await this.getPostingAccountId(db, companyId, "2100", "output VAT")),
					vat
				)
			}
		}

		for (const line of totals.lines) {
			const revenue = grouped ? 0 : toNumber(line.revenueAmount)
			const vat = grouped ? 0 : toNumber(line.outputVatAmount)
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
					await this.getPostingAccountId(db, companyId, "2100", "recorded historical output VAT"),
					vat
				)
			if (line.taxConfigId && vat > 0.009) {
				const tax = await db
					.select({ outputVatAccountId: taxConfigurations.outputVatAccountId })
					.from(taxConfigurations)
					.where(eq(taxConfigurations.id, line.taxConfigId))
					.limit(1)
				const accountId =
					tax[0]?.outputVatAccountId ??
					(await this.getPostingAccountId(db, companyId, "2100", "output VAT"))
				addCredit(accountId, vat)
			}
			if (cogs > 0.009)
				addDebit(
					line.cogsAccountId ??
						(await this.getPostingAccountId(db, companyId, "5000", "cost of sales")),
					cogs
				)
			if (inventory > 0.009)
				addCredit(
					line.inventoryAccountId ??
						(await this.getPostingAccountId(db, companyId, "1300", "inventory")),
					inventory
				)
		}

		const statutoryDiscount = toNumber(totals.statutoryDiscountAmount ?? "0")
		if (statutoryDiscount > 0.009 && (await schemaCapability(db)).birFunctional) {
			const discountAccountId = await this.resolveStatutoryDiscountAccount(db, companyId)
			if (!discountAccountId)
				throw new BadRequestException(
					"Posting blocked: choose a sales discount account before posting a statutory discount. The discount was not buried in sales."
				)
			const revenueAccountId =
				totals.lines.find(line => line.salesAccountId)?.salesAccountId ?? defaultRevenueAccountId
			if (!revenueAccountId)
				throw new BadRequestException("Posting blocked: sales account mapping is missing.")
			addDebit(discountAccountId, statutoryDiscount)
			addCredit(revenueAccountId, statutoryDiscount)
		}

		return Array.from(aggregates.values())
	}

	private async getPostingAccountId(
		db: any,
		companyId: string,
		accountCode: string,
		purpose: string
	) {
		return ensureInvoicePostingAccount(db, companyId, accountCode, purpose)
	}

	/** Posted credit memos per invoice, by the report's rule: posted, and not rejected. */
	private async postedCredits(invoiceIds: number[]) {
		const rows = await this.db
			.select({
				invoiceId: salesReturns.salesInvoiceId,
				amount: sql<string>`sum(${salesReturns.returnAmount})::numeric(16,2)::text`,
			})
			.from(salesReturns)
			.where(
				and(
					inArray(salesReturns.salesInvoiceId, invoiceIds),
					isNotNull(salesReturns.reversalJournalEntryId),
					sql`${salesReturns.returnedAt} > '1970-01-01'::timestamp`,
					sql`${salesReturns.reason} !~* ${/^\s*\[REJECTED\]/i.source}`
				)
			)
			.groupBy(salesReturns.salesInvoiceId)
			.having(sql`sum(${salesReturns.returnAmount}) > 0`)
		return new Map(rows.map(row => [row.invoiceId, row.amount] as const))
	}

	private async hydrateInvoices(
		rows: SalesInvoiceRow[],
		options: { credits?: boolean } = {}
	): Promise<SalesInvoiceOutput[]> {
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
			if (payment.salesInvoiceId === null) continue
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

		const extras = await this.invoiceExtras(rows.map(row => row.id))
		const offlineSerials = await this.offlineSerialColumns(rows.map(row => row.id))
		const credits = options.credits ? await this.postedCredits(invoiceIds) : undefined

		return rows.map(row => {
			const { vatOnLocalSalesEvidence, ...invoiceExtras } =
				extras.get(row.id) ?? emptyInvoiceExtras()
			const creditedAmount = credits?.get(row.id)
			const payments = paymentMap.get(row.id) ?? []
			const documentType = normalizedInvoiceDocumentType(row.documentType)
			const documentLabel = documentLabelForType(documentType)
			const enteredAdditionalVat = toNumber(row.additionalVat)
			// A number an older draft still holds belongs to the next posting, not to it.
			const numberless = draftHoldsNoNumber({
				...row,
				manualSerial: extras.get(row.id)?.manualSerial,
			})
			const invoiceNo = numberless ? null : row.invoiceNo
			const receiptNo = numberless ? "" : row.receiptNo
			return {
				id: row.id,
				...(creditedAmount ? { creditedAmount } : {}),
				sellerVatRegistrationType: row.sellerVatRegistrationType ?? null,
				companyId: row.companyId,
				branchId: row.branchId,
				terminalId: row.terminalId,
				customerId: row.customerId,
				cashierId: row.cashierId,
				receiptNo: recordedInvoiceNo(null, receiptNo) || UNNUMBERED_DRAFT_LABEL,
				invoiceNo,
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
						: primaryDocumentNo(receiptNo, invoiceNo),
				documentType,
				documentLabel,
				transactionNo: row.transactionNo,
				offlineReference: row.offlineReference ?? null,
				offlineCreatedAt: row.offlineCreatedAt ? toTimestamp(row.offlineCreatedAt) : null,
				...(offlineSerials.get(row.id) ?? {
					offlineProvisionalNumber: null,
					finalNumber: null,
					renumberedAt: null,
					renumberReason: null,
				}),
				transactionDate: toDateOnly(row.transactionDate),
				dueDate: toDateOnly(row.dueDate),
				salesType: row.salesType,
				businessStyle: row.businessStyle,
				terms: row.terms,
				oscaPwdIdNo: row.oscaPwdIdNo,
				beneficiaryIdType: row.beneficiaryIdType ?? null,
				beneficiaryIdNo: row.beneficiaryIdNo ?? null,
				statutoryDiscountBreakdown: row.statutoryDiscountBreakdown ?? null,
				statutoryBenefitVerification: row.statutoryBenefitVerification ?? null,
				discountBeneficiaryName: row.discountBeneficiaryName,
				discountBeneficiaryAddress: row.discountBeneficiaryAddress,
				cardholderSignature: row.cardholderSignature,
				...invoiceExtras,
				...(vatOnLocalSalesEvidence ? { vatOnLocalSales: vatOnLocalSalesEvidence.summary } : {}),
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
				withholdingTaxAllocation: row.withholdingTaxAllocation ?? null,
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
					excludeFromStatutoryBenefit: line.excludeFromStatutoryBenefit ?? false,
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
					...(vatOnLocalSalesEvidence?.lineVatAmounts[line.lineNo] === undefined
						? {}
						: { localSalesVatAmount: vatOnLocalSalesEvidence.lineVatAmounts[line.lineNo] }),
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

	private async getInvoiceRow(id: number, scope?: CompanyBranchScope) {
		const [invoice] = await this.db
			.select()
			.from(salesInvoices)
			.where(
				and(
					eq(salesInvoices.id, id),
					scope ? eq(salesInvoices.companyId, scope.companyId) : undefined,
					scope?.branchId !== undefined && scope.branchId !== null
						? eq(salesInvoices.branchId, scope.branchId)
						: undefined
				)
			)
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

	private async persistTechnicalInvoiceFields(
		tx: any,
		invoiceId: number,
		companyId: string,
		input: { ownBilling?: boolean; referenceInvoiceNo?: string },
		actor?: CompanyBranchScope["actor"]
	) {
		if (input.ownBilling === undefined && input.referenceInvoiceNo === undefined) return
		const canClassify = canClassifyEspOwnBilling(companyId, actor)
		if (input.ownBilling === true && !canClassify)
			throw new ForbiddenException(
				"Only the ESP's home-company administrator can mark its own billing."
			)
		try {
			if (canClassify && input.ownBilling !== undefined) {
				await tx.execute(sql`
					UPDATE sales_invoice SET own_billing = ${input.ownBilling}
					WHERE id = ${invoiceId} AND company_id = ${companyId} AND status='draft'
				`)
			}
			if (input.referenceInvoiceNo !== undefined) {
				await tx.execute(sql`
					UPDATE sales_invoice SET reference_invoice_no = ${input.referenceInvoiceNo.trim() || null}
					WHERE id = ${invoiceId} AND company_id = ${companyId}
				`)
			}
		} catch {
			throw new BadRequestException(
				"Own billing and reference invoices need the latest database update before they can be saved."
			)
		}
	}

	private async loadGroupAllocation(
		db: { execute: DBClient["execute"] },
		invoiceId: number,
		companyId: string
	): Promise<StoredGroupDiscountAllocation | null> {
		// A missing optional column must not abort the invoice's posting transaction.
		const allocation = rowsFromExecuteResult<{
			allocation: StoredGroupDiscountAllocation | null
		}>(
			await db.execute(sql`
				SELECT to_jsonb(invoice)->'group_discount_allocation' AS allocation
				FROM sales_invoice invoice
				WHERE invoice.id=${invoiceId} AND invoice.company_id=${companyId}
			`)
		)[0]?.allocation
		return allocation?.allocations?.length ? allocation : null
	}

	/** Posting recomputes line prices. Put the saved group allocation back on those totals. */
	private async reapplyStoredGroupAllocation(
		tx: DBClient,
		invoiceId: number,
		companyId: string,
		totals: ComputedTotals
	): Promise<ComputedTotals> {
		const allocation = await this.loadGroupAllocation(tx, invoiceId, companyId)
		if (!allocation) return totals
		const applied = applyGroupDiscountToTotals({
			grossAmount: totals.grossAmount,
			vatableAmount: totals.vatableAmount,
			vatExemptAmount: totals.vatExemptAmount,
			zeroRatedAmount: totals.zeroRatedAmount,
			outputVatAmount: totals.outputVatAmount,
			netAmount: totals.netAmount,
			lines: totals.lines,
			allocation,
			vatRate: Number(allocation.vatRate),
		})
		if ("error" in applied) throw new BadRequestException(applied.error)
		return {
			...totals,
			...applied.amounts,
			lines: applied.lines,
			groupDiscountAllocation: allocation,
		}
	}

	private async applyGroupAllocation(
		tx: DBClient,
		input: {
			companyId: string
			groupHeadCount?: number
			groupDiscountMode?: "per_person" | "exclusive_items" | "separate_invoice"
			groupBeneficiaries?: SalesInvoiceCreateInput["groupBeneficiaries"]
		},
		totals: ComputedTotals,
		hasSingleBeneficiary: boolean
	): Promise<ComputedTotals> {
		if (!input.groupBeneficiaries?.length) return totals
		if (hasSingleBeneficiary)
			throw new BadRequestException(
				"Use either one verified beneficiary or a group allocation, not both."
			)
		const foodIds = await this.foodProductIds(
			tx,
			input.companyId,
			totals.lines.flatMap(line => (line.productServiceId ? [line.productServiceId] : []))
		)
		const foodLines = totals.lines.filter(
			line => line.productServiceId !== null && foodIds.has(line.productServiceId)
		)
		const foodBase = sharedBillFoodBase(
			totals.lines.map(line => ({
				isFood: line.productServiceId !== null && foodIds.has(line.productServiceId),
				grossVatInclusive: line.vatInclusive
					? toNumber(line.grossAmount)
					: toNumber(line.grossAmount) + toNumber(line.vatAmount),
				ordinaryDiscount: toNumber(line.discountAmount),
			}))
		)
		if (!foodBase.hasFood) throw new BadRequestException(SHARED_BILL_FOOD_REQUIRED)
		const [company] = await tx
			.select({ regime: companies.businessTaxRegime })
			.from(companies)
			.where(eq(companies.id, input.companyId))
			.limit(1)
		const vatRate = company?.regime === "vat" ? 0.12 : company?.regime === "non_vat" ? 0 : null
		if (vatRate === null)
			throw new BadRequestException(
				"Configure the company as VAT or Non-VAT before allocating a group statutory discount."
			)
		const allocated = allocateGroupStatutoryDiscount({
			grossVatInclusive: foodBase.grossVatInclusive,
			vatRate,
			headCount: input.groupHeadCount ?? 0,
			mode: input.groupDiscountMode,
			ordinaryDiscount: foodBase.ordinaryDiscount,
			beneficiaries: input.groupBeneficiaries.map(row => ({
				...row,
				exclusiveShare: input.groupDiscountMode === "per_person" ? undefined : row.exclusiveShare,
				classification: row.classification,
			})),
		})
		if ("error" in allocated) throw new BadRequestException(allocated.error)
		const applied = applyGroupDiscountToTotals({
			...totals,
			grossAmount: foodBase.foodGross.toFixed(2),
			zeroRatedAmount: "0.00",
			lines: foodLines,
			allocation: allocated.allocation,
			vatRate,
		})
		if ("error" in applied) throw new BadRequestException(applied.error)
		const adjustedFood = new Map(applied.lines.map(line => [line.lineNo, line]))
		const nonFood = totals.lines.filter(line => !adjustedFood.has(line.lineNo))
		const nonFoodVat = nonFood.reduce((sum, line) => sum + toNumber(line.vatAmount), 0)
		const nonFoodNet = nonFood.reduce((sum, line) => sum + toNumber(line.netAmount), 0)
		const nonFoodVatable = nonFood.reduce(
			(sum, line) => sum + (line.taxType === "vatable" ? toNumber(line.revenueAmount) : 0),
			0
		)
		const nonFoodExempt = nonFood.reduce(
			(sum, line) =>
				sum +
				(line.taxType === "vatable" || line.taxType === "zero_rated"
					? 0
					: toNumber(line.revenueAmount)),
			0
		)
		return {
			...totals,
			...applied.amounts,
			vatableAmount: (toNumber(applied.amounts.vatableAmount) + nonFoodVatable).toFixed(2),
			vatExemptAmount: (toNumber(applied.amounts.vatExemptAmount) + nonFoodExempt).toFixed(2),
			outputVatAmount: (toNumber(applied.amounts.outputVatAmount) + nonFoodVat).toFixed(2),
			netAmount: (toNumber(applied.amounts.netAmount) + nonFoodNet).toFixed(2),
			lines: totals.lines.map(line => adjustedFood.get(line.lineNo) ?? line),
			salesSummary: groupSalesSummary(
				totals.salesSummary,
				totals.lines.filter(line => adjustedFood.has(line.lineNo)),
				allocated.allocation,
				foodBase.foodGross
			),
			groupDiscountAllocation: allocated.allocation,
		}
	}

	private async foodProductIds(tx: DBClient, companyId: string, productIds: number[]) {
		if (!productIds.length || typeof tx.execute !== "function") return new Set<number>()
		const ready = rowsFromExecuteResult(
			await tx.execute(sql`
				SELECT 1 AS ok
				FROM information_schema.columns
				WHERE table_schema = current_schema()
					AND table_name = 'products_services'
					AND column_name = 'is_food'
			`)
		)
		if (!ready.length)
			throw new BadRequestException(
				"Food items need a database update before a shared-bill statutory discount can be used."
			)
		const food = rowsFromExecuteResult<{ id: number }>(
			await tx.execute(sql`
				SELECT id FROM products_services
				WHERE company_id = ${companyId}
					AND is_food = true
					AND id IN (${sql.join(
						productIds.map(id => sql`${id}`),
						sql`, `
					)})
			`)
		)
		return new Set(food.map(row => row.id))
	}

	private async registeredInvoiceSellerIdentity(
		companyId: string,
		company: CompanyRow,
		branchId: number | null,
		invoiceId?: number,
		branch: typeof branches.$inferSelect | null = null
	) {
		const printingBranch = await this.printingBranch(companyId, branchId, invoiceId)
		const isHeadOffice =
			printingBranch?.isHeadOffice ??
			(branch
				? branch.isHeadOffice || seriesBranchCode(branch.code) === HEAD_OFFICE_SERIES_CODE
				: !branchId)
		const registeredAddress =
			(printingBranch?.address ?? branch?.address)?.trim() ||
			(isHeadOffice ? company.businessAddress : "")
		const registeredSuffix =
			printingBranch?.tinBranchSuffix || (isHeadOffice ? company.branchCode : "")
		if (!isHeadOffice && (!registeredAddress || !/^\d{3,5}$/.test(registeredSuffix ?? "")))
			throw new BadRequestException(
				"Complete the issuing branch's registered address and TIN branch suffix in Branch Settings before previewing or issuing its invoice."
			)
		return {
			taxpayerName: company.legalName,
			tradeName: company.tradeName,
			tin: registeredSellerTin(publicCompanyTin(company.tin), registeredSuffix ?? ""),
			registeredAddress,
			branchCode: /^\d{3,5}$/.test(registeredSuffix ?? "")
				? registeredSuffix!.padStart(5, "0")
				: "00000",
			branchName: printingBranch?.name ?? branch?.name ?? company.tradeName,
			branchAddress: registeredAddress,
		}
	}

	private async printingBranch(companyId: string, branchId: number | null, invoiceId?: number) {
		if (typeof this.db.execute !== "function") return null
		let code: string | null = null
		if (!branchId) {
			if (invoiceId === undefined) return null
			const series = rowsFromExecuteResult<{ seriesCode: string | null }>(
				await this.db.execute(sql`
					SELECT to_jsonb(invoice)->>'series_branch_code' AS "seriesCode"
					FROM sales_invoice invoice WHERE id = ${invoiceId} AND company_id = ${companyId} LIMIT 1
				`)
			)[0]?.seriesCode
			code = series ? seriesBranchCode(series) : null
			if (!code || code === HEAD_OFFICE_SERIES_CODE) return null
		}
		const load = async (where: ReturnType<typeof sql>) =>
			rowsFromExecuteResult<{
				name: string
				address: string
				code: string
				seriesCode: string | null
				isHeadOffice: boolean
				hasRegisteredSuffix: boolean
				hasSeriesCode: boolean
				tinBranchSuffix: string | null
			}>(
				await this.db.execute(sql`
					SELECT name, address, code, is_head_office AS "isHeadOffice",
						to_jsonb(branch)->>'series_code' AS "seriesCode",
						to_jsonb(branch) ? 'tin_branch_suffix' AS "hasRegisteredSuffix",
						to_jsonb(branch) ? 'series_code' AS "hasSeriesCode",
						to_jsonb(branch)->>'tin_branch_suffix' AS "tinBranchSuffix"
					FROM branches branch
					WHERE company_id = ${companyId} AND ${where}
					LIMIT 1
				`)
			)[0]
		const row = branchId
			? await load(sql`id = ${branchId}`)
			: await load(sql`to_jsonb(branch)->>'series_code' = ${code}`)
		if (!row)
			throw new BadRequestException(
				"The issuing branch is unavailable in this company workspace. Review Branch Settings."
			)
		const registeredSuffix =
			row.tinBranchSuffix?.trim() ||
			(!row.hasRegisteredSuffix && !row.hasSeriesCode && /^\d{5}$/.test(row.code) ? row.code : "")
		return {
			name: row.name,
			address: row.address,
			isHeadOffice:
				row.isHeadOffice ||
				row.seriesCode === HEAD_OFFICE_SERIES_CODE ||
				(!row.hasSeriesCode &&
					!row.hasRegisteredSuffix &&
					seriesBranchCode(row.code) === HEAD_OFFICE_SERIES_CODE),
			tinBranchSuffix: /^\d{3,5}$/.test(registeredSuffix)
				? registeredSuffix.padStart(5, "0")
				: null,
		}
	}

	private async seriesCodeForBranch(tx: DBClient, companyId: string, branchId?: number | null) {
		if (!branchId) return HEAD_OFFICE_SERIES_CODE
		if (typeof tx.execute !== "function")
			throw new BadRequestException("The selected branch's numbering scope is unavailable.")
		const row = rowsFromExecuteResult<{ code: string | null }>(
			await tx.execute(sql`
				SELECT CASE WHEN is_head_office THEN '000' ELSE COALESCE(NULLIF(series_code, ''), code) END AS code
				FROM branches
				WHERE id = ${branchId} AND company_id = ${companyId}
				LIMIT 1
			`)
		)[0]
		const code = row ? seriesBranchCode(row.code) : null
		if (!row?.code?.trim() || !code)
			throw new BadRequestException("The selected branch has no valid invoice series code.")
		return code
	}

	private async issueBranchSeriesNumber(
		tx: DBClient,
		input: Pick<SalesInvoiceCreateInput, "companyId" | "branchId" | "issuingBranchCode">,
		documentType: string,
		now: Date,
		branchId?: number | null
	) {
		if (typeof tx.select !== "function") return null
		const ready = await schemaCapability(tx)
		const selectedBranchId = branchId ?? input.branchId
		let branchCode = ""
		if (selectedBranchId) {
			if (ready.branchSeries) {
				branchCode = (await this.seriesCodeForBranch(tx, input.companyId, selectedBranchId)) ?? ""
			} else {
				const [branch] = await tx
					.select({ code: branches.code, isHeadOffice: branches.isHeadOffice })
					.from(branches)
					.where(and(eq(branches.id, selectedBranchId), eq(branches.companyId, input.companyId)))
					.limit(1)
				branchCode = branch?.isHeadOffice ? HEAD_OFFICE_SERIES_CODE : (branch?.code ?? "")
			}
		}
		if (input.issuingBranchCode?.trim()) {
			const override = seriesBranchCode(input.issuingBranchCode)
			const selected = seriesBranchCode(branchCode)
			if (
				!override ||
				override !== selected ||
				(!selectedBranchId && override !== HEAD_OFFICE_SERIES_CODE)
			)
				throw new BadRequestException("The invoice series code must match the selected branch.")
		}
		if (selectedBranchId && (!branchCode.trim() || !seriesBranchCode(branchCode)))
			throw new BadRequestException("The selected branch has no valid invoice series code.")
		const normalized = seriesBranchCode(branchCode)
		const headOffice = normalized === HEAD_OFFICE_SERIES_CODE
		if (headOffice) return null
		if (!normalized) throw new BadRequestException("Branch code must be 000, 001, 002, and so on.")
		if (!ready.birFunctional) throw new BadRequestException(DATABASE_UPDATE_MESSAGE)
		const codes = [normalized, fiveDigitBranchCode(normalized)]
		const matchingSeries = await tx
			.select()
			.from(branchDocumentSeries)
			.where(
				and(
					eq(branchDocumentSeries.companyId, input.companyId),
					inArray(branchDocumentSeries.branchCode, codes),
					eq(branchDocumentSeries.documentType, documentType),
					eq(branchDocumentSeries.isActive, true)
				)
			)
			.orderBy(branchDocumentSeries.id)
			.for("update")
		if (matchingSeries.length > 1)
			throw new BadRequestException(
				"Multiple active series match this branch. Review its numbering settings."
			)
		const [series] = matchingSeries
		if (!series) {
			throw new BadRequestException(
				"This branch has no invoice series. Add one in Settings before issuing an invoice."
			)
		}
		let taken = takeNextSerial({
			startNo: Number(series.startNo),
			nextNo: Number(series.nextNo),
			endNo: Number(series.endNo),
		})
		if ("error" in taken) throw new BadRequestException("The branch invoice series is exhausted.")
		// RON-340: with offline reservation on, never hand out a number a phone holds.
		if (offlineNumberReservationEnabled()) {
			const free = await firstUnreservedNumber(tx, {
				companyId: input.companyId,
				documentTypes: [documentType],
				scope: "branch",
				branchCodes: codes,
				hasCounterScope: ready.branchSeries,
				candidate: taken.number,
			})
			if (free > Number(series.endNo))
				throw new BadRequestException("The branch invoice series is exhausted.")
			taken = { number: free, nextNo: free + 1 }
		}
		const [company] = await tx
			.select({ digits: companies.invoiceNumberDigits })
			.from(companies)
			.where(eq(companies.id, input.companyId))
			.limit(1)
		const digits = normalizeInvoiceNumberDigits(company?.digits)
		const body = formatNewInvoiceNumber(taken.number, digits)
		const prefix = series.prefix.trim()
		await this.assertInvoiceSeriesNamespace(
			tx,
			input.companyId,
			codes,
			{
				prefix,
				startNo: Number(series.startNo),
				endNo: Math.min(Number(series.endNo), 10 ** digits - 1),
				digits,
			},
			series.id
		)
		const invoiceNo = prefix ? `${prefix}${body}` : body
		await tx
			.update(branchDocumentSeries)
			.set({ nextNo: taken.nextNo, updatedAt: now })
			.where(eq(branchDocumentSeries.id, series.id))
		return {
			invoiceNo,
			seriesCode: seriesBranchCode(series.branchCode) ?? normalized,
			seriesNumber: taken.number,
		}
	}

	/** Each branch numbers its invoices independently, so only its own ranges are compared. */
	private async assertInvoiceSeriesNamespace(
		tx: DBClient,
		companyId: string,
		branchCodes: string[],
		candidate: PrintedSeriesNamespace,
		branchSeriesId: number
	) {
		const peers = rowsFromExecuteResult<{
			prefix: string
			startNo: number | string
			endNo: number | string
		}>(
			await tx.execute(sql`
			SELECT prefix, start_no AS "startNo", end_no AS "endNo"
			FROM branch_document_series
			WHERE company_id = ${companyId} AND id <> ${branchSeriesId}
				AND branch_code IN (${sql.join(
					branchCodes.map(code => sql`${code}`),
					sql`, `
				)})
				AND document_type IN ('sales_invoice', 'service_invoice', 'commercial_invoice')
		`)
		)
			.map(peer => ({
				prefix: peer.prefix,
				startNo: Number(peer.startNo),
				endNo: Math.min(Number(peer.endNo), 10 ** candidate.digits - 1),
				digits: candidate.digits,
			}))
			.filter(peer => peer.startNo <= peer.endNo)
		assertNoPrintedSeriesCollision(candidate, peers)
	}

	private async claimReservedOfficialNumber(
		tx: DBClient,
		input: SalesInvoiceCreateInput,
		documentType: string,
		issuingBranchId?: number | null
	) {
		if (!input.deviceId || !input.reservedOfficialNumber)
			throw new BadRequestException("A device id and reserved official number are required.")
		const ready = await schemaCapability(tx)
		const selectedBranchId = issuingBranchId ?? input.branchId
		let selectedCode = HEAD_OFFICE_SERIES_CODE
		if (selectedBranchId) {
			if (ready.branchSeries)
				selectedCode = await this.seriesCodeForBranch(tx, input.companyId, selectedBranchId)
			else {
				const [branch] = await tx
					.select({ code: branches.code, isHeadOffice: branches.isHeadOffice })
					.from(branches)
					.where(and(eq(branches.id, selectedBranchId), eq(branches.companyId, input.companyId)))
					.limit(1)
				const code = branch?.isHeadOffice ? HEAD_OFFICE_SERIES_CODE : seriesBranchCode(branch?.code)
				if (!branch || !code)
					throw new BadRequestException("The selected branch has no valid invoice series code.")
				selectedCode = code
			}
		}
		if (
			input.issuingBranchCode?.trim() &&
			seriesBranchCode(input.issuingBranchCode) !== selectedCode
		)
			throw new BadRequestException("The reserved invoice block must match the selected branch.")
		const branchCode = fiveDigitBranchCode(selectedCode)
		const blocks = await tx
			.select()
			.from(offlineNumberBlocks)
			.where(
				and(
					eq(offlineNumberBlocks.companyId, input.companyId),
					eq(offlineNumberBlocks.deviceId, input.deviceId),
					inArray(offlineNumberBlocks.branchCode, [selectedCode, branchCode]),
					eq(offlineNumberBlocks.documentType, documentType)
				)
			)
			.for("update")
		const requested = input.reservedOfficialNumber
		const block = blocks.find(
			row => requested >= Number(row.startNo) && requested <= Number(row.endNo)
		)
		if (!block) throw new BadRequestException("This device has no reserved official number block.")
		if (seriesBranchCode(block.branchCode) !== selectedCode)
			throw new BadRequestException("The reserved invoice block must match the selected branch.")
		const claimed = claimReservedOfficialNumber(
			{ startNo: Number(block.startNo), endNo: Number(block.endNo), nextNo: Number(block.nextNo) },
			input.reservedOfficialNumber
		)
		if ("error" in claimed) throw new BadRequestException(claimed.error)
		const [company] = await tx
			.select({ digits: companies.invoiceNumberDigits })
			.from(companies)
			.where(eq(companies.id, input.companyId))
			.limit(1)
		await tx
			.update(offlineNumberBlocks)
			.set({ nextNo: claimed.number + 1 })
			.where(eq(offlineNumberBlocks.id, block.id))
		const used = await tx
			.update(offlineNumberUsage)
			.set({ status: "used" })
			.where(
				and(
					eq(offlineNumberUsage.blockId, block.id),
					eq(offlineNumberUsage.numberValue, claimed.number),
					eq(offlineNumberUsage.status, "unused")
				)
			)
			.returning({ id: offlineNumberUsage.id })
		if (!used.length)
			throw new BadRequestException(
				"This official number is not an unused number in the device block."
			)
		let seriesCode = HEAD_OFFICE_SERIES_CODE
		if ((await schemaCapability(tx)).branchSeries) {
			const scope = rowsFromExecuteResult<{ scope: string | null }>(
				await tx.execute(sql`
					SELECT counter_scope AS scope FROM offline_number_blocks WHERE id = ${block.id} LIMIT 1
				`)
			)[0]?.scope
			if (scope === "branch")
				seriesCode = seriesBranchCode(block.branchCode) ?? HEAD_OFFICE_SERIES_CODE
		}
		const digits = normalizeInvoiceNumberDigits(company?.digits)
		const body = formatNewInvoiceNumber(claimed.number, digits)
		const prefix = seriesCode === HEAD_OFFICE_SERIES_CODE ? "" : block.prefix.trim()
		return {
			blockId: block.id,
			seriesCode,
			seriesNumber: claimed.number,
			invoiceNo: prefix ? `${prefix}${body}` : body,
		}
	}

	private async resolveStatutoryDiscountAccount(db: DBClient, companyId: string) {
		const configured = rowsFromExecuteResult<{ accountId: number | null }>(
			await db.execute(sql`
				SELECT statutory_discount_account_id AS "accountId"
				FROM companies WHERE id = ${companyId} LIMIT 1
			`)
		)[0]
		const usable = async (accountId: number) => {
			const [account] = await db
				.select()
				.from(chartOfAccounts)
				.where(
					and(
						eq(chartOfAccounts.id, accountId),
						eq(chartOfAccounts.companyId, companyId),
						eq(chartOfAccounts.isActive, true),
						eq(chartOfAccounts.isPostingAccount, true)
					)
				)
				.limit(1)
			if (!account) return null
			if (account.accountType !== "contra_income" || account.normalBalance !== "debit") return null
			if (account.status && account.status !== "active") return null
			return account.id
		}
		if (configured?.accountId) return usable(configured.accountId)
		// New invoice workspaces have no chart setup. Create only the missing
		// standard discount account within this invoice's transaction; existing
		// inactive or differently classified accounts remain unchanged.
		await ensureInvoicePostingAccount(db, companyId, "4030", "statutory sales discounts", {
			restoreAvailability: false,
		})
		const [fallback] = await db
			.select()
			.from(chartOfAccounts)
			.where(
				and(
					eq(chartOfAccounts.companyId, companyId),
					eq(chartOfAccounts.accountCode, "4030"),
					eq(chartOfAccounts.accountType, "contra_income"),
					eq(chartOfAccounts.isActive, true),
					eq(chartOfAccounts.isPostingAccount, true)
				)
			)
			.limit(1)
		if (
			!fallback ||
			(fallback.status && fallback.status !== "active") ||
			!fallback.accountName.toLowerCase().includes("discount")
		)
			return null
		return fallback.id
	}

	private async invoiceDateMetadata(tx: DBClient, invoiceId: number) {
		// JSON lookup supports existing databases where manual-paper columns are absent.
		return (
			rowsFromExecuteResult<{
				allocation: StoredGroupDiscountAllocation | null
				salesChannel: string | null
				vatOnLocalSalesEvidence?: unknown
				manualSerial: string | null
				offlineBlockId: string | null
				downtimeReason: string | null
				downtimeFrom: string | null
				downtimeTo: string | null
			}>(
				await tx.execute(sql`
				SELECT to_jsonb(invoice)->'group_discount_allocation' AS allocation,
					${latestSalesChannelEvidence(sql`invoice.id`, sql`invoice.company_id`)} AS "salesChannel",
					${latestLocalSalesEvidence(sql`invoice.id`, sql`invoice.company_id`)} AS "vatOnLocalSalesEvidence",
					to_jsonb(invoice)->>'manual_serial' AS "manualSerial",
					to_jsonb(invoice)->>'offline_block_id' AS "offlineBlockId",
					to_jsonb(invoice)->>'downtime_reason' AS "downtimeReason",
					to_jsonb(invoice)->>'downtime_from' AS "downtimeFrom",
					to_jsonb(invoice)->>'downtime_to' AS "downtimeTo"
				FROM sales_invoice invoice WHERE invoice.id = ${invoiceId}
			`)
			)[0] ?? null
		)
	}

	private manualInvoiceNumber(input: {
		manualSerial?: string
		downtimeReason?: string
		downtimeFrom?: string
		downtimeTo?: string
	}) {
		const manual = manualDowntimeInvoice(input)
		if (!manual) return {}
		if ("error" in manual) throw new BadRequestException(manual.error)
		return { invoiceNo: manual.serial, receiptNo: manual.serial }
	}

	private async offlineSerialColumns(ids: number[]) {
		const extras = new Map<
			number,
			{
				offlineProvisionalNumber: string | null
				finalNumber: string | null
				renumberedAt: string | null
				renumberReason: string | null
			}
		>()
		if (!ids.length) return extras
		try {
			const result = rowsFromExecuteResult<{
				id: number
				offlineProvisionalNumber: string | null
				finalNumber: string | null
				renumberedAt: Date | string | null
				renumberReason: string | null
			}>(
				await this.db.execute(sql`
					SELECT id,
						offline_provisional_number AS "offlineProvisionalNumber",
						final_number AS "finalNumber",
						renumbered_at AS "renumberedAt",
						renumber_reason AS "renumberReason"
					FROM sales_invoice
					WHERE id IN (${sql.join(
						ids.map(id => sql`${id}`),
						sql`, `
					)})
				`)
			)
			for (const row of result) {
				const renumbered =
					row.renumberedAt instanceof Date
						? row.renumberedAt
						: row.renumberedAt
							? new Date(row.renumberedAt)
							: null
				extras.set(row.id, {
					offlineProvisionalNumber: row.offlineProvisionalNumber,
					finalNumber: row.finalNumber,
					renumberedAt:
						renumbered && Number.isFinite(renumbered.getTime()) ? renumbered.toISOString() : null,
					renumberReason: row.renumberReason,
				})
			}
		} catch (error) {
			if (!isMissingSchemaError(error)) throw error
		}
		return extras
	}

	private async invoiceExtras(ids: number[]) {
		const extras = new Map<number, ReturnType<typeof emptyInvoiceExtras>>()
		if (!ids.length || !(await schemaCapability(this.db)).birFunctional) return extras
		const result = rowsFromExecuteResult<{
			id: number
			salesChannel: NonNullable<SalesInvoiceOutput["salesChannel"]> | null
			vatOnLocalSalesEvidence?: unknown
			buyerEmail: string | null
			buyerDeliveryStatus: string | null
			buyerDeliveryAt: Date | string | null
			sendToBuyerOnPost: boolean | null
			manualSerial: string | null
			downtimeReason: string | null
			downtimeFrom: string | null
			downtimeTo: string | null
			groupDiscountAllocation: StoredGroupDiscountAllocation | null
		}>(
			await this.db.execute(sql`
				SELECT i.id,
					${latestSalesChannelEvidence(sql`i.id`, sql`i.company_id`)} AS "salesChannel",
					${latestLocalSalesEvidence(sql`i.id`, sql`i.company_id`)} AS "vatOnLocalSalesEvidence",
					buyer_email AS "buyerEmail",
					buyer_delivery_status AS "buyerDeliveryStatus",
					buyer_delivery_at AT TIME ZONE 'UTC' AS "buyerDeliveryAt",
					send_to_buyer_on_post AS "sendToBuyerOnPost",
					manual_serial AS "manualSerial",
					downtime_reason AS "downtimeReason",
					downtime_from::text AS "downtimeFrom",
					downtime_to::text AS "downtimeTo",
					group_discount_allocation AS "groupDiscountAllocation"
				FROM sales_invoice i
				WHERE i.id IN (${sql.join(
					ids.map(id => sql`${id}`),
					sql`, `
				)})
			`)
		)
		for (const row of result) {
			extras.set(row.id, {
				salesChannel: recordedSalesChannel(row.salesChannel),
				vatOnLocalSalesEvidence: readLocalSalesEvidence(row.vatOnLocalSalesEvidence),
				buyerEmail: row.buyerEmail,
				buyerDeliveryStatus: !row.buyerDeliveryStatus
					? null
					: ["pending", "sent", "failed"].includes(row.buyerDeliveryStatus)
						? (row.buyerDeliveryStatus as "pending" | "sent" | "failed")
						: "unknown",
				buyerDeliveryAt: row.buyerDeliveryAt
					? toTimestamp(
							row.buyerDeliveryAt instanceof Date
								? row.buyerDeliveryAt
								: new Date(row.buyerDeliveryAt)
						)
					: null,
				sendToBuyerOnPost: row.sendToBuyerOnPost === true,
				manualSerial: row.manualSerial,
				downtimeReason: row.downtimeReason,
				downtimeFrom: row.downtimeFrom,
				downtimeTo: row.downtimeTo,
				groupDiscountAllocation: row.groupDiscountAllocation,
			})
		}
		return extras
	}

	private async invoicePrintExtras(companyId: string, invoiceId: number, seriesId: number | null) {
		if (!(await schemaCapability(this.db)).birFunctional) return {}
		const company = rowsFromExecuteResult<{
			eInvoicePermitNo: string | null
			eInvoicePermitIssuedAt: string | null
			eInvoicePermitValidUntil: string | null
		}>(
			await this.db.execute(sql`
				SELECT e_invoice_permit_no AS "eInvoicePermitNo",
					e_invoice_permit_issued_at::text AS "eInvoicePermitIssuedAt",
					e_invoice_permit_valid_until::text AS "eInvoicePermitValidUntil"
				FROM companies WHERE id = ${companyId} LIMIT 1
			`)
		)[0]
		const series = seriesId
			? rowsFromExecuteResult<{
					atpValidUntil: string | null
					looseLeafPermitValidUntil: string | null
				}>(
					await this.db.execute(sql`
						SELECT atp_valid_until::text AS "atpValidUntil",
							loose_leaf_permit_valid_until::text AS "looseLeafPermitValidUntil"
						FROM document_series WHERE id = ${seriesId} LIMIT 1
					`)
				)[0]
			: undefined
		const invoice = (await this.invoiceExtras([invoiceId])).get(invoiceId)
		return {
			atpValidUntil: series?.atpValidUntil ?? null,
			looseLeafPermitValidUntil: series?.looseLeafPermitValidUntil ?? null,
			eInvoicePermitNo: company?.eInvoicePermitNo ?? "",
			eInvoicePermitIssuedAt: dateOnlyValue(company?.eInvoicePermitIssuedAt),
			eInvoicePermitValidUntil: dateOnlyValue(company?.eInvoicePermitValidUntil),
			groupDiscountAllocation: invoice?.groupDiscountAllocation ?? null,
		}
	}

	async createBuyerLink(invoiceId: number, actorId: string) {
		if (!actorId?.trim()) throw new ForbiddenException("An authenticated account is required.")
		if (!(await schemaCapability(this.db)).birFunctional)
			throw new BadRequestException(DATABASE_UPDATE_MESSAGE)
		const invoice = await this.get(invoiceId, actorId)
		const link = await this.issueBuyerLink(invoice, "link", actorId).catch((error: unknown) => {
			if (error instanceof HttpException) throw error
			if (isMissingSchemaError(error)) throw new BadRequestException(DATABASE_UPDATE_MESSAGE)
			let cause: unknown = error
			for (let depth = 0; depth < 4 && cause && typeof cause === "object"; depth++) {
				if ("code" in cause && cause.code === "25006")
					throw new ServiceUnavailableException(
						"Buyer links and QR codes cannot be created while the invoice service is read-only."
					)
				cause = "cause" in cause ? cause.cause : undefined
			}
			throw error
		})
		return {
			buyerUrl: link.buyerUrl,
			buyerQrUrl: link.buyerQrUrl,
			expiresAt: link.expiresAt.toISOString(),
			invoiceNo: link.invoiceNo,
		}
	}

	async getBuyerShare(
		invoiceId: number,
		shareId: number,
		actorId: string
	): Promise<V1Outputs["einvoiceFunctional"]["getBuyerShare"]> {
		if (!actorId?.trim()) throw new ForbiddenException("An authenticated account is required.")
		const invoice = await this.get(invoiceId, actorId)
		if (!canRevealBuyerShare(await requireCompanyActor(actorId)))
			throw new ForbiddenException(
				"Accounting write access is required to show a buyer link or QR code."
			)
		const key = buyerShareKey()
		if (!key || invoice.manualSerial || !this.buyerInvoiceIsShareable(invoice)) return null
		if (!(await schemaCapability(this.db)).birFunctional) return null
		try {
			const [share] = rowsFromExecuteResult<{
				nonce: string | null
				baseUrl: string | null
				invoiceNo: string | null
				linkId: number
				qrId: number
				linkHash: string
				qrHash: string
				expiresAt: Date | string
			}>(
				await this.db.execute(sql`
					SELECT a.new_values->>'shareNonce' AS nonce,
						a.new_values->>'shareBaseUrl' AS "baseUrl",
						a.new_values->>'shareInvoiceNo' AS "invoiceNo",
						l.id AS "linkId", q.id AS "qrId",
						l.token_hash AS "linkHash", q.token_hash AS "qrHash",
						l.expires_at AT TIME ZONE 'UTC' AS "expiresAt"
					FROM audit_logs a
					INNER JOIN buyer_invoice_links l ON l.id::text = a.new_values->>'linkId'
						AND l.company_id = a.company_id AND l.sales_invoice_id = ${invoice.id}
					INNER JOIN buyer_invoice_links q ON q.id::text = a.new_values->>'qrId'
						AND q.company_id = l.company_id AND q.sales_invoice_id = l.sales_invoice_id
						AND q.expires_at = l.expires_at AND q.id <> l.id
					WHERE a.id = ${shareId} AND a.company_id = ${invoice.companyId}
						AND a.entity_id = ${String(invoice.id)}
						AND a.branch_id IS NOT DISTINCT FROM ${invoice.branchId}
						AND a.module = 'sales-invoice' AND a.entity_name = 'sales_invoice' AND a.action = 'export'
						AND a.new_values->>'protocol' = ${buyerShareAuditProtocol}
				`)
			)
			if (!share) return null
			const expiresAt = new Date(share.expiresAt)
			if (buyerAccessExpired(expiresAt)) return null
			if (share.nonce === null) {
				const configured = process.env.FRONTEND_URL?.trim()
				let base = buyerShareBase(
					configured || (process.env.NODE_ENV === "production" ? "" : "http://localhost:3001")
				)
				// A locally signed code needs the app serving this API, even when email points to production.
				if (
					process.env.NODE_ENV === "development" &&
					base &&
					!["localhost", "127.0.0.1", "[::1]"].includes(base.hostname)
				)
					base = buyerShareBase("http://localhost:3001")
				if (!base) return null
				const document = await this.buyerInvoiceDocument(invoice, actorId)
				const invoiceNo = document.receipt.documentNo?.trim()
				if (!invoiceNo) return null
				// Older paired shares retain their grant rows, but their original bearer values were random.
				const grant = { companyId: invoice.companyId, salesInvoiceId: invoice.id, expiresAt }
				const savedKey = buyerShareKey(savedBuyerShareKeyPurpose)
				if (!savedKey) return null
				const linkToken = savedBuyerShareToken(
					savedKey,
					{ ...grant, id: share.linkId, tokenHash: share.linkHash },
					"link"
				)
				const qrToken = savedBuyerShareToken(
					savedKey,
					{ ...grant, id: share.qrId, tokenHash: share.qrHash },
					"qr"
				)
				return {
					buyerUrl: new URL(`buyer-invoice/${linkToken}`, base).toString(),
					buyerQrUrl: new URL(`buyer-invoice/${qrToken}`, base).toString(),
					expiresAt: expiresAt.toISOString(),
					invoiceNo,
				}
			}
			const nonce = buyerShareNonce.safeParse(share.nonce)
			if (!share.invoiceNo || !share.baseUrl || !nonce.success) return null
			const base = buyerShareBase(share.baseUrl)
			if (!base) return null
			const { linkToken, qrToken } = recoverBuyerShareTokens(key, invoice, nonce.data, base)
			if (
				hashBuyerAccessToken(linkToken) !== share.linkHash ||
				hashBuyerAccessToken(qrToken) !== share.qrHash
			)
				return null
			return {
				buyerUrl: new URL(`buyer-invoice/${linkToken}`, base).toString(),
				buyerQrUrl: new URL(`buyer-invoice/${qrToken}`, base).toString(),
				expiresAt: expiresAt.toISOString(),
				invoiceNo: share.invoiceNo,
			}
		} catch (error) {
			if (isMissingSchemaError(error)) return null
			throw error
		}
	}

	private buyerInvoiceIsShareable(invoice: SalesInvoiceOutput) {
		return (
			["posted", "paid", "partially_paid"].includes(invoice.status) &&
			invoice.recordOrigin !== "historical" &&
			invoice.paymentStatus !== "unconfirmed" &&
			invoice.postingStatus !== "not_posted"
		)
	}

	/** Persists only complete token hashes and commits both manual share URLs together. */
	private async issueBuyerLink(
		invoice: SalesInvoiceOutput,
		mode: "email" | "link",
		actorId?: string
	) {
		if (invoice.manualSerial) assertPaperInvoiceRecoveryAllowed()
		if (!this.buyerInvoiceIsShareable(invoice))
			throw new BadRequestException(
				"Only issued, confirmed system invoices can be shared with a buyer."
			)
		// Only the emailed link uses the email address setting; copied links and QR codes stay here.
		const configured =
			(mode === "email" && process.env.EMAIL_LINK_URL?.trim()) || process.env.FRONTEND_URL?.trim()
		if (!configured && process.env.NODE_ENV === "production")
			throw new BadRequestException("Configure FRONTEND_URL before creating buyer invoice links.")
		const source = configured || "http://localhost:3001"
		const base = buyerShareBase(source)
		if (!base)
			throw new BadRequestException(
				"FRONTEND_URL must be an HTTP(S) URL without credentials, a query, or a fragment."
			)
		const document = await this.buyerInvoiceDocument(invoice, actorId)
		const invoiceNo = document.receipt.documentNo?.trim()
		if (!invoiceNo)
			throw new BadRequestException("An issued invoice number is required before sharing.")
		const key = mode === "link" ? buyerShareKey() : null
		const nonce = key ? newBuyerAccessToken() : null
		const recoverable = key && nonce ? recoverBuyerShareTokens(key, invoice, nonce, base) : null
		const token =
			recoverable?.linkToken ?? `${BUYER_LINK_MODE_PREFIXES[mode]}${newBuyerAccessToken()}`
		const qrToken =
			mode === "link"
				? (recoverable?.qrToken ?? `${BUYER_LINK_MODE_PREFIXES.qr}${newBuyerAccessToken()}`)
				: null
		const createdAt = new Date()
		const expiresAt = new Date(createdAt.getTime() + BUYER_LINK_TTL_MS)
		const buyerUrl = new URL(`buyer-invoice/${token}`, base).toString()
		const buyerQrUrl = qrToken ? new URL(`buyer-invoice/${qrToken}`, base).toString() : undefined
		const linkRow = {
			companyId: invoice.companyId,
			salesInvoiceId: invoice.id,
			tokenHash: hashBuyerAccessToken(token),
			expiresAt,
		}
		if (qrToken) {
			const qrRow = { ...linkRow, tokenHash: hashBuyerAccessToken(qrToken) }
			await this.db.transaction(async tx => {
				const rows = await tx
					.insert(buyerInvoiceLinks)
					.values([linkRow, qrRow])
					.returning({ id: buyerInvoiceLinks.id, tokenHash: buyerInvoiceLinks.tokenHash })
				const linkId = rows.find(row => row.tokenHash === linkRow.tokenHash)?.id
				const qrId = rows.find(row => row.tokenHash === qrRow.tokenHash)?.id
				if (!linkId || !qrId)
					throw new ServiceUnavailableException("Buyer sharing could not be recorded.")
				const auditId = await recordWorkspaceAudit(tx, {
					companyId: invoice.companyId,
					branchId: invoice.branchId,
					userId: actorId,
					action: "export",
					module: "sales-invoice",
					entityName: "sales_invoice",
					entityId: String(invoice.id),
					activity: `Buyer invoice sharing link created for ${invoiceNo}`,
					createdAt,
					newValues: {
						protocol: buyerShareAuditProtocol,
						linkId,
						qrId,
						expiresAt: expiresAt.toISOString(),
						...(nonce
							? { shareNonce: nonce, shareBaseUrl: base.href, shareInvoiceNo: invoiceNo }
							: {}),
					},
				})
				if (!auditId) throw new ServiceUnavailableException("Buyer sharing could not be recorded.")
			})
		} else {
			await this.db.insert(buyerInvoiceLinks).values(linkRow)
		}
		return { buyerUrl, buyerQrUrl, expiresAt, invoiceNo, document }
	}

	private async recordBuyerDelivery(
		invoice: SalesInvoiceOutput,
		actorId: string | undefined,
		status: "pending" | "sent" | "failed",
		recipient: string | null,
		attemptId?: number,
		messageId: string | null = null,
		errorCategory:
			| "validation"
			| "configuration"
			| "preparation"
			| "render"
			| "transport"
			| "unknown"
			| null = null,
		messageSnapshot?: BuyerEmailMessage
	) {
		return this.db.transaction(async tx => {
			const [locked] = rowsFromExecuteResult<{ id: number; status: string; recordOrigin: string }>(
				await tx.execute(sql`
				SELECT id, status::text AS status, record_origin AS "recordOrigin"
				FROM sales_invoice WHERE id = ${invoice.id} AND company_id = ${invoice.companyId} FOR UPDATE
			`)
			)
			if (!locked) throw new NotFoundException("Sales invoice not found in this company workspace.")
			if (
				status === "pending" &&
				(!["posted", "paid", "partially_paid"].includes(locked.status) ||
					locked.recordOrigin === "historical")
			)
				throw new BadRequestException(
					"Only issued, confirmed system invoices can be emailed to a buyer."
				)
			const occurredAt = new Date()
			const occurredAtIso = occurredAt.toISOString()
			const occurredAtUtc = sql`${occurredAtIso}::timestamptz AT TIME ZONE 'UTC'`
			const [event] = rowsFromExecuteResult<{ id: number }>(
				await tx.execute(sql`
				INSERT INTO invoice_delivery_events (company_id, sales_invoice_id, status, occurred_at)
				VALUES (${invoice.companyId}, ${invoice.id}, ${status}, ${occurredAtUtc}) RETURNING id
			`)
			)
			if (!event) throw new BadRequestException("The buyer email attempt could not be recorded.")
			const anchor = attemptId ?? event.id
			await recordWorkspaceAudit(tx, {
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				userId: actorId ?? null,
				action: "export",
				module: "sales-invoice",
				entityName: "invoice_delivery_events",
				entityId: String(event.id),
				activity: `Buyer invoice SMTP attempt ${status}`,
				newValues: {
					protocol: "buyer-invoice-delivery-v1",
					eventId: event.id,
					attemptId: anchor,
					channel: "smtp",
					recipient,
					messageId,
					errorCategory,
					status,
					occurredAt: occurredAtIso,
					...(status === "sent" && messageSnapshot ? { messageSnapshot } : {}),
				},
			})
			// Pending starts are immutable, including after completion. Compare start IDs,
			// so an older send cannot overwrite a newer completed or still-pending attempt.
			await tx.execute(sql`
				UPDATE sales_invoice SET buyer_delivery_status = ${status}, buyer_delivery_at = ${occurredAtUtc}, updated_at = ${occurredAt}
				WHERE id = ${invoice.id} AND company_id = ${invoice.companyId}
				AND NOT EXISTS (SELECT 1 FROM invoice_delivery_events newer
					WHERE newer.company_id = ${invoice.companyId} AND newer.sales_invoice_id = ${invoice.id}
					AND newer.status = 'pending' AND newer.id > ${anchor})
			`)
			return event.id
		})
	}

	async deliverBuyerCopy(
		invoiceId: number,
		actorId?: string,
		quiet = false
	): Promise<{ status: "pending" | "sent" | "failed"; expiresAt: string | null }> {
		let invoice: SalesInvoiceOutput
		let attemptId: number
		try {
			if (!(await schemaCapability(this.db)).birFunctional)
				throw new BadRequestException(DATABASE_UPDATE_MESSAGE)
			invoice = await this.get(invoiceId, actorId)
			if (invoice.manualSerial) assertPaperInvoiceRecoveryAllowed()
			if (!this.buyerInvoiceIsShareable(invoice))
				throw new BadRequestException(
					"Only issued, confirmed system invoices can be emailed to a buyer."
				)
			attemptId = await this.recordBuyerDelivery(
				invoice,
				actorId,
				"pending",
				invoice.buyerEmail?.trim() || null
			)
		} catch (error) {
			if (quiet) return { status: "failed", expiresAt: null }
			throw error
		}
		let recipient = invoice.buyerEmail?.trim() || null
		let expiresAt: string | null = null
		let status: "sent" | "failed" = "failed"
		let messageId: string | null = null
		let messageSnapshot: BuyerEmailMessage | undefined
		let category:
			"validation" | "configuration" | "preparation" | "render" | "transport" | "unknown" | null =
			"preparation"
		let failureMessage =
			"The invoice was not emailed. Check email settings and the buyer address before trying again."
		try {
			const [customer] = invoice.customerId
				? await this.db
						.select({ email: customers.email })
						.from(customers)
						.where(
							and(eq(customers.id, invoice.customerId), eq(customers.companyId, invoice.companyId))
						)
						.limit(1)
				: [undefined]
			recipient = recipient || customer?.email?.trim() || null
			category = "validation"
			const validation = buyerEmailError(recipient)
			if (validation) {
				failureMessage = validation
				throw new Error("BUYER_EMAIL_VALIDATION")
			}
			category = "preparation"
			const share = await this.issueBuyerLink(invoice, "email", actorId)
			expiresAt = share.expiresAt.toISOString()
			category = "render"
			const { renderInvoicePdf } = await import("./qlegal-invoice-pdf.js")
			const documentNo = share.document.receipt.documentNo
			const pdf = await renderInvoicePdf(share.document.receipt, share.document.template)
			category = "transport"
			const subject = `Invoice ${documentNo}`
			const intro = `Your invoice ${documentNo} is attached.`
			const linkLabel = "View or download the invoice"
			const attachmentName = `invoice-${documentNo}.pdf`
			const escape = (value: string) =>
				value.replace(
					/[&<>"']/g,
					character =>
						({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!
				)
			const sent = this.email
				? await this.email.sendBuyerDocument({
						to: recipient!,
						subject,
						html: `<p>${escape(intro)}</p><p><a href="${escape(share.buyerUrl)}">${linkLabel}</a>.</p>`,
						attachments: [{ filename: attachmentName, content: pdf }],
					})
				: { success: false as const, messageId: null, errorCategory: "configuration" as const }
			status = sent.success ? "sent" : "failed"
			messageId = sent.success && typeof sent.messageId === "string" ? sent.messageId : null
			category = sent.success ? null : sent.errorCategory
			if (sent.success) {
				const snapshot = BuyerEmailMessageSchema.safeParse({
					subject,
					body: [intro, `${linkLabel}.`, BRAND_IDENTITY].join("\n\n"),
					attachmentName,
				})
				if (snapshot.success) messageSnapshot = snapshot.data
			}
		} catch (error) {
			if (
				category === "preparation" &&
				error instanceof BadRequestException &&
				/FRONTEND_URL/.test(error.message)
			)
				category = "configuration"
		}
		try {
			await this.recordBuyerDelivery(
				invoice,
				actorId,
				status,
				recipient,
				attemptId,
				messageId,
				category,
				messageSnapshot
			)
		} catch {
			// The external outcome must not be mislabeled or automatically retried when
			// the final tracking transaction could not be confirmed.
			return { status: "pending", expiresAt }
		}
		if (status === "failed" && !quiet) throw new BadRequestException(failureMessage)
		return { status, expiresAt }
	}

	/** DLV-3: whether this account can open invoice [id] in its workspace. */
	async scanLookup(id: number, actorId: string): Promise<{ id: number }> {
		if (!actorId?.trim()) throw new ForbiddenException("An authenticated account is required.")
		const invoice = await this.get(id, actorId)
		return { id: invoice.id }
	}

	async buyerDeliveryHistory(
		invoiceId: number,
		actorId: string
	): Promise<V1Outputs["einvoiceFunctional"]["buyerDeliveryHistory"]> {
		if (!actorId?.trim()) throw new ForbiddenException("An authenticated account is required.")
		if (!(await schemaCapability(this.db)).birFunctional)
			throw new BadRequestException(DATABASE_UPDATE_MESSAGE)
		const invoice = await this.get(invoiceId, actorId)
		const events = rowsFromExecuteResult<{
			id: number
			status: string
			occurredAt: Date | string
			evidence: Record<string, unknown> | null
			providerFailure: { id: number; occurredAt: string | null; recordedAt: string } | null
		}>(
			await this.db.execute(sql`
			SELECT e.id, e.status, e.occurred_at AT TIME ZONE 'UTC' AS "occurredAt",
				proof.new_values AS evidence, row_to_json(failure) AS "providerFailure"
			FROM invoice_delivery_events e LEFT JOIN LATERAL (
				SELECT a.new_values, a.branch_id FROM audit_logs a WHERE a.company_id = e.company_id
				AND a.module = 'sales-invoice' AND a.entity_name = 'invoice_delivery_events' AND a.entity_id = e.id::text
				AND a.new_values->>'protocol' = 'buyer-invoice-delivery-v1' AND a.new_values->>'eventId' = e.id::text
				ORDER BY a.id ASC LIMIT 1
			) proof ON true LEFT JOIN LATERAL (
				SELECT a.id, a.new_values->>'occurredAt' AS "occurredAt",
					a.created_at AT TIME ZONE 'UTC' AS "recordedAt"
				FROM audit_logs a
				WHERE e.status = 'sent' AND a.company_id = e.company_id
					AND a.branch_id IS NOT DISTINCT FROM proof.branch_id
					AND a.module = 'sales-invoice' AND a.entity_name = 'invoice_delivery_events'
					AND a.action = 'update' AND a.entity_id = e.id::text
					AND a.new_values->>'protocol' = 'buyer-invoice-provider-event-v1'
					AND a.new_values->>'attemptEventId' = e.id::text
					AND a.new_values->>'salesInvoiceId' = e.sales_invoice_id::text
					AND a.new_values->>'messageId' = proof.new_values->>'messageId'
					AND a.new_values->>'providerEvent' IN ('email.bounced', 'email.failed')
				ORDER BY a.id ASC LIMIT 1
			) failure ON true
			WHERE e.company_id = ${invoice.companyId} AND e.sales_invoice_id = ${invoice.id}
			ORDER BY e.id DESC LIMIT 100
		`)
		)
		const emailEvents = events.map(event => {
			const proof = event.evidence
			const attributed =
				proof?.protocol === "buyer-invoice-delivery-v1" &&
				proof.eventId === event.id &&
				proof.channel === "smtp" &&
				Number.isSafeInteger(proof.attemptId) &&
				Number(proof.attemptId) > 0
			// Older event rows may store a local wall time. Attributed SMTP evidence records the instant.
			const auditTime = attributed ? buyerDeliveryAuditTimestamp.safeParse(proof.occurredAt) : null
			const snapshot =
				attributed && event.status === "sent"
					? BuyerEmailMessageSchema.safeParse(proof.messageSnapshot)
					: null
			return {
				id: event.id,
				status: ["pending", "sent", "failed"].includes(event.status)
					? (event.status as "pending" | "sent" | "failed")
					: ("unknown" as const),
				occurredAt: new Date(auditTime?.success ? auditTime.data : event.occurredAt).toISOString(),
				attemptId: attributed ? Number(proof.attemptId) : null,
				channel: attributed ? ("smtp" as const) : ("unknown" as const),
				recipient: attributed && typeof proof.recipient === "string" ? proof.recipient : null,
				messageId: attributed && typeof proof.messageId === "string" ? proof.messageId : null,
				...(snapshot?.success ? { emailMessage: snapshot.data } : {}),
				errorCategory:
					attributed &&
					["validation", "configuration", "preparation", "render", "transport", "unknown"].includes(
						String(proof.errorCategory)
					)
						? (proof.errorCategory as
								"validation" | "configuration" | "preparation" | "render" | "transport" | "unknown")
						: null,
			}
		})
		const providerFailures = events.flatMap(event => {
			const failure = event.providerFailure
			if (!failure) return []
			const timestamp = buyerDeliveryAuditTimestamp.safeParse(failure.occurredAt)
			return [
				{
					id: failure.id,
					status: "failed",
					occurredAt: new Date(
						timestamp.success ? timestamp.data : failure.recordedAt
					).toISOString(),
					channel: "provider",
					attemptId: null,
					recipient: null,
					messageId: null,
					errorCategory: "transport",
				} satisfies V1Outputs["einvoiceFunctional"]["buyerDeliveryHistory"][number],
			]
		})
		type BuyerActivityRow = {
			id: number
			occurredAt: Date | string
			channel: "email-link" | "link" | "qr" | "link-or-qr"
			status: "accessed" | "created" | "received"
			format: string | null
			firstOpenedAt: Date | string | null
			tracksShare: boolean
			expiresAt: string | null
			hasRecovery: boolean | null
		}
		let activity: BuyerActivityRow[]
		try {
			activity = rowsFromExecuteResult<BuyerActivityRow>(
				await this.db.execute(sql`
				WITH buyer_audits AS (
					SELECT a.id, a.created_at AT TIME ZONE 'UTC' AS "occurredAt", a.action, a.new_values
					FROM audit_logs a
					WHERE a.company_id = ${invoice.companyId}
						AND a.entity_id = ${String(invoice.id)}
						AND (a.branch_id IS NULL OR a.branch_id = ${invoice.branchId})
						AND a.module = 'sales-invoice' AND a.entity_name = 'sales_invoice'
						AND (${isBuyerDocumentOpen} OR ${isBuyerShareCreation} OR ${isBuyerEmailLinkClick})
				), buyer_access AS (
					SELECT a.id, a."occurredAt",
						CASE a.new_values->>'deliveryMode'
							WHEN 'email' THEN 'email-link'
							WHEN 'link' THEN 'link'
							WHEN 'qr' THEN 'qr'
							ELSE 'link-or-qr'
						END AS channel,
						a.new_values->>'format' AS format, a.new_values->>'buyerLinkId' AS share_id
					FROM buyer_audits a WHERE ${isBuyerDocumentOpen}
				), ranked_access AS (
					SELECT id, "occurredAt", channel, format,
						min("occurredAt") OVER (PARTITION BY channel) AS "firstOpenedAt",
						row_number() OVER (PARTITION BY channel ORDER BY "occurredAt" DESC, id DESC) AS channel_position
					FROM buyer_access
				), recent_creations AS (
					SELECT id, "occurredAt", new_values FROM buyer_audits
					WHERE action = 'export' ORDER BY "occurredAt" DESC, id DESC LIMIT 100
				), recent_email_clicks AS (
					SELECT id, "occurredAt" FROM buyer_audits a
					WHERE ${isBuyerEmailLinkClick} ORDER BY "occurredAt" DESC, id DESC LIMIT 100
				), share_opens AS (
					SELECT share_id, channel, min("occurredAt") AS "firstOpenedAt"
					FROM buyer_access WHERE share_id IS NOT NULL GROUP BY share_id, channel
				)
				SELECT id, "occurredAt", channel, format, "firstOpenedAt", 'accessed' AS status,
					false AS "tracksShare", NULL AS "expiresAt", NULL::boolean AS "hasRecovery"
				FROM ranked_access WHERE channel_position <= 100
				UNION ALL
				SELECT id, "occurredAt", 'email-link', NULL, NULL, 'received', false, NULL, NULL
				FROM recent_email_clicks
				UNION ALL
				SELECT c.id, c."occurredAt", share.channel, NULL, o."firstOpenedAt", 'created',
					share.share_id IS NOT NULL OR NOT EXISTS (SELECT 1 FROM buyer_access a WHERE a.channel = share.channel),
					c.new_values->>'expiresAt',
					c.new_values->>'protocol' IS NOT NULL
						AND c.new_values->>'linkId' IS NOT NULL AND c.new_values->>'qrId' IS NOT NULL
				FROM recent_creations c
				CROSS JOIN LATERAL (VALUES ('link', c.new_values->>'linkId'), ('qr', c.new_values->>'qrId')) share(channel, share_id)
				LEFT JOIN share_opens o ON o.channel = share.channel AND o.share_id = share.share_id
				ORDER BY "occurredAt" DESC, id DESC
			`)
			)
		} catch (error) {
			if (!isMissingSchemaError(error)) throw error
			activity = []
		}
		const recoveryEnabled = Boolean(
			activity.some(event => event.hasRecovery) &&
			buyerShareKey() &&
			!invoice.manualSerial &&
			this.buyerInvoiceIsShareable(invoice) &&
			canRevealBuyerShare(await requireCompanyActor(actorId))
		)
		return [
			...emailEvents,
			...providerFailures,
			...activity.map(
				({
					id,
					occurredAt,
					channel,
					status,
					format,
					firstOpenedAt,
					tracksShare,
					expiresAt,
					hasRecovery,
				}) => {
					const expiry = buyerDeliveryAuditTimestamp.safeParse(expiresAt)
					const expires = expiry.success ? new Date(expiry.data) : null
					return {
						id,
						status,
						occurredAt: new Date(occurredAt).toISOString(),
						channel,
						attemptId: null,
						recipient: null,
						messageId: null,
						errorCategory: null,
						...(format === "html" || format === "pdf" ? { format } : {}),
						...(firstOpenedAt
							? { firstOpenedAt: new Date(firstOpenedAt).toISOString() }
							: tracksShare
								? { firstOpenedAt: null }
								: {}),
						...(expires && {
							expiresAt: expires.toISOString(),
							// A link that still expires is not offered again; a new one does not expire.
							canReveal: recoveryEnabled && hasRecovery === true && buyerAccessPermanent(expires),
						}),
					} satisfies V1Outputs["einvoiceFunctional"]["buyerDeliveryHistory"][number]
				}
			),
		].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
	}

	/** The public code printed on an issued invoice. Null while only signed-in staff may open it. */
	async printedInvoiceQr(
		invoiceId: number,
		actorId: string
	): Promise<V1Outputs["einvoiceFunctional"]["printedInvoiceQr"]> {
		if (!actorId?.trim()) throw new ForbiddenException("An authenticated account is required.")
		const invoice = await this.get(invoiceId, actorId)
		if (!invoice.companyId || invoice.manualSerial || !this.buyerInvoiceIsShareable(invoice))
			return { url: null }
		const url = printedInvoiceQrUrl(invoice.companyId, invoice.id)
		return { url: url?.includes("/buyer-invoice/") ? url : null }
	}

	async publicBuyerInvoice(token: string, metadataOnly = false) {
		const link = await this.buyerLink(token)
		const invoice = await this.get(link.salesInvoiceId)
		if (invoice.companyId !== link.companyId || !this.buyerInvoiceIsShareable(invoice))
			throw new NotFoundException("This invoice link is invalid or has expired.")
		if (link.deliveryMode === "email") {
			await this.recordBuyerAccessAudit(invoice, "Opened the buyer invoice link from an email", {
				accessMethod: "buyer-email-link-click",
				deliveryMode: "email",
			})
		}
		const document = await this.buyerInvoiceDocument(invoice)
		const metadata = {
			invoiceNo: document.receipt.documentNo,
			expiresAt: link.expiresAt.toISOString(),
		}
		if (metadataOnly) return { ...metadata, html: "" }
		const { buildInvoicePdfHtml } = await import("./qlegal-invoice-pdf.js")
		const html = await buildInvoicePdfHtml(document.receipt, document.template)
		await this.recordBuyerDocumentAccess(invoice, "html", html, link.deliveryMode, link.id)
		return { ...metadata, html }
	}

	async publicBuyerInvoicePdf(token: string) {
		const link = await this.buyerLink(token)
		const invoice = await this.get(link.salesInvoiceId)
		if (invoice.companyId !== link.companyId || !this.buyerInvoiceIsShareable(invoice))
			throw new NotFoundException("This invoice link is invalid or has expired.")
		const { renderInvoicePdf } = await import("./qlegal-invoice-pdf.js")
		const document = await this.buyerInvoiceDocument(invoice)
		const pdf = await renderInvoicePdf(document.receipt, document.template)
		await this.recordBuyerDocumentAccess(invoice, "pdf", pdf, link.deliveryMode, link.id)
		return {
			filename: `invoice-${document.receipt.documentNo}.pdf`,
			pdfBase64: pdf.toString("base64"),
		}
	}

	private async recordBuyerDocumentAccess(
		invoice: SalesInvoiceOutput,
		format: "html" | "pdf",
		content: string | Buffer,
		deliveryMode: BuyerLinkMode | undefined,
		/** Null for the code printed on the invoice, which has no stored sharing grant. */
		buyerLinkId: number | null
	) {
		await this.recordBuyerAccessAudit(
			invoice,
			"Prepared issued invoice through an authorized buyer link",
			{
				accessMethod: "buyer-link",
				...(deliveryMode ? { deliveryMode } : {}),
				...(buyerLinkId === null
					? { printedQr: true }
					: deliveryMode === "link" || deliveryMode === "qr"
						? { buyerLinkId }
						: {}),
				format,
				byteSize: Buffer.byteLength(content),
				sha256: createHash("sha256").update(content).digest("hex"),
			}
		)
	}

	private async recordBuyerAccessAudit(
		invoice: SalesInvoiceOutput,
		activity: string,
		newValues: Record<string, unknown>
	) {
		try {
			const event = await recordWorkspaceAudit(this.db, {
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				terminalId: invoice.terminalId,
				userId: null,
				action: "read",
				module: "sales-invoice",
				entityName: "sales_invoice",
				entityId: String(invoice.id),
				activity,
				newValues,
			})
			if (event) {
				this.announceBuyerAccess(invoice.companyId)
				return
			}
		} catch {
			// Return a safe availability error without including request or credential details.
		}
		throw new ServiceUnavailableException(
			"The requested buyer copy could not be audited. Try again."
		)
	}

	/** Buyer events are reads, so no mutation announces them to the seller's open screens. */
	private announceBuyerAccess(companyId: string | null | undefined) {
		if (!companyId) return
		try {
			this.realtime?.publish({
				companyId,
				moduleKey: "sales-invoices",
				collectionKey: "*",
				updatedAt: new Date().toISOString(),
				actorId: null,
			})
		} catch {
			// A missed live update never blocks the buyer's recorded copy.
		}
	}

	/** Buyer copies keep the identity captured at issuance, without repairing or rewriting the archive. */
	private async buyerInvoiceDocument(invoice: SalesInvoiceOutput, actorId?: string) {
		if (invoice.status !== "draft" && typeof this.db.execute === "function") {
			try {
				const stored = rowsFromExecuteResult<{
					snapshot: { receipt?: ReceiptPreviewData; template?: ReceiptTemplateSettings }
				}>(
					await this.db.execute(sql`
						SELECT snapshot FROM transaction_documents
						WHERE company_id = ${invoice.companyId} AND invoice_id = ${invoice.id}
							AND kind = 'invoice' AND event IN ('invoice_posted', 'invoice_qr_updated')
						ORDER BY CASE WHEN event='invoice_qr_updated' THEN 0 ELSE 1 END,
							CASE WHEN event='invoice_qr_updated' THEN created_at END DESC,
							created_at ASC, id ASC LIMIT 1
					`)
				)[0]?.snapshot
				if (stored) {
					if (
						!stored.receipt?.documentNo?.trim() ||
						stored.receipt.companyId !== invoice.companyId ||
						stored.receipt.isDraft === true ||
						!stored.template
					)
						throw new BadRequestException(
							"The issued invoice copy needs archive review before buyer delivery."
						)
					return { receipt: stored.receipt, template: stored.template }
				}
			} catch (error) {
				if (!isMissingSchemaError(error)) throw error
			}
		}
		const preview = await this.preview(invoice.id, actorId)
		const { qlegalReceiptPreview } = await import("./qlegal-invoice-pdf.js")
		const receipt = qlegalReceiptPreview(invoice, preview)
		return { receipt, template: await this.templateForInvoice(invoice.companyId, receipt) }
	}

	private async buyerLink(token: string) {
		if (!/^[A-Za-z0-9_-]{20,128}$/.test(token))
			throw new NotFoundException("This invoice link is invalid or has expired.")
		const printedId = printedInvoiceTokenId(token)
		if (printedId !== null) return this.printedInvoiceLink(token, printedId)
		const saved = savedBuyerShareTokenPattern.exec(token)
		const savedId = saved ? Number(saved[2]) : null
		const key = saved ? buyerShareKey(savedBuyerShareKeyPurpose) : null
		if (savedId !== null && (!key || savedId > 2_147_483_647))
			throw new NotFoundException("This invoice link is invalid or has expired.")
		const [link] = await this.db
			.select()
			.from(buyerInvoiceLinks)
			.where(
				savedId === null
					? eq(buyerInvoiceLinks.tokenHash, hashBuyerAccessToken(token))
					: eq(buyerInvoiceLinks.id, savedId)
			)
			.limit(1)
		if (!link || buyerAccessExpired(link.expiresAt))
			throw new NotFoundException("This invoice link is invalid or has expired.")
		if (saved && key) {
			const mode = saved[1] === "q" ? "qr" : "link"
			const expected = Buffer.from(savedBuyerShareToken(key, link, mode))
			const supplied = Buffer.from(token)
			if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected))
				throw new NotFoundException("This invoice link is invalid or has expired.")
			return { ...link, deliveryMode: mode } as const
		}
		return { ...link, deliveryMode: buyerTokenDeliveryMode(token) }
	}

	/** The code printed on the invoice is signed, so it needs no stored grant. */
	private async printedInvoiceLink(token: string, invoiceId: number) {
		const [invoice] = await this.db
			.select({
				companyId: salesInvoices.companyId,
				transactionDate: salesInvoices.transactionDate,
			})
			.from(salesInvoices)
			.where(eq(salesInvoices.id, invoiceId))
			.limit(1)
		const expiresAt = invoice && printedInvoiceQrExpiry(invoice.transactionDate)
		if (
			!invoice?.companyId ||
			!expiresAt ||
			!verifyPrintedInvoiceToken(token, invoice.companyId, invoiceId) ||
			buyerAccessExpired(expiresAt)
		)
			throw new NotFoundException("This invoice link is invalid or has expired.")
		return {
			id: null,
			companyId: invoice.companyId,
			salesInvoiceId: invoiceId,
			expiresAt,
			deliveryMode: "qr",
		} as const
	}

	private async templateForInvoice(
		companyId: string,
		receipt?: Pick<
			ReceiptPreviewData,
			"sellerVatRegistrationType" | "lineItems" | "nonVatSales" | "exemptSales" | "paymentDetails"
		>
	) {
		const company = await this.getCompany(companyId)
		const templateType = receipt
			? officialInvoiceTemplateType({
					paymentReceipt: receipt.paymentDetails !== undefined,
					sellerVatRegistrationType: receipt.sellerVatRegistrationType,
					lines: receipt.lineItems,
					nonVatSales: receipt.nonVatSales,
					exemptSales: receipt.exemptSales,
				})
			: "vat_invoice"
		const [row] = await this.db
			.select()
			.from(receiptTemplates)
			.where(
				and(
					eq(receiptTemplates.companyId, companyId),
					eq(receiptTemplates.templateType, templateType)
				)
			)
			.limit(1)
		return this.mapReceiptTemplate(row ?? null, company, templateType)
	}

	private async getCompany(
		companyId: string,
		db: Pick<DBClient, "select"> = this.db,
		lock = false
	) {
		const query = db.select().from(companies).where(eq(companies.id, companyId)).limit(1)
		const [company] = await (lock ? query.for("update") : query)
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
					? "Official Receipt"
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
			documentTitle:
				template.templateType === "payment_receipt"
					? normalizePaymentReceiptTitle(template.documentTitle)
					: template.documentTitle,
			accentColor: RECEIPT_TEMPLATE_ACCENT_COLOR,
			footerHtml: template.footerHtml,
			showVatBreakdown: template.templateType === "vat_invoice" ? template.showVatBreakdown : false,
			showDraftBadge: template.showDraftBadge,
			createdAt: template.createdAt ? toTimestamp(template.createdAt) : null,
			updatedAt: template.updatedAt ? toTimestamp(template.updatedAt) : null,
		}
	}

	private async getCustomer(customerId: number, db: Pick<DBClient, "select"> = this.db) {
		const [customer] = await db
			.select()
			.from(customers)
			.where(eq(customers.id, customerId))
			.limit(1)
		if (!customer) throw new NotFoundException(`Customer ${customerId} not found.`)
		return customer
	}
}
