"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import type { Route } from "next"
import { useRouter, useSearchParams } from "next/navigation"
import {
	Add01Icon,
	Delete02Icon,
	Edit,
	Eye,
	Link01Icon,
	Mail01Icon,
	PlusSignIcon,
	QrCodeIcon,
	SlidersHorizontalIcon,
	TaskDone01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import {
	RbeTaxRegimeSchema,
	vatLocalSalesBuyerType,
	type RbeTaxRegime,
	type VatOnLocalSalesRemittance,
	type WithholdingTaxAllocation,
} from "@repo/contracts"
import {
	allocateGroupStatutoryDiscount,
	groupInvoiceFigures,
	type GroupDiscountMode,
} from "@repo/contracts/bir-functional"
import {
	calculateRecordedInvoiceSummary,
	invoiceMoney,
	parseInvoiceMoneyCents,
	type InvoiceCalculatedBenefit,
} from "@repo/contracts/invoice-calculation"
import {
	BRAND_NAME,
	PRODUCT_IDENTITY,
	PRODUCT_VERSION_LABEL,
} from "@repo/contracts/product-identity"
import type {
	StatutoryBenefitVerification,
	StatutoryDiscountClassification,
} from "@repo/contracts/statutory-benefits"

import { InvoiceLogoLoader } from "@/core/components/loading/invoice-logo-loader"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Checkbox } from "@/core/components/ui/checkbox"
import {
	Command,
	CommandEmpty,
	CommandInput,
	CommandItem,
	CommandList,
} from "@/core/components/ui/command"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/core/components/ui/popover"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { Skeleton } from "@/core/components/ui/skeleton"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { Textarea } from "@/core/components/ui/textarea"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import {
	birDocumentTitleForScope,
	DEFAULT_ISSUING_SCOPE,
	normalizeIssuingScope,
} from "@/core/lib/bir-document-labels"
import { authClient } from "@/services/better-auth/auth-client"
import { orpc } from "@/services/orpc/client"
import { useRealtimeRefresh } from "@/services/realtime/use-realtime-refresh"
import { SourceDocumentToolbar } from "@/features/accounting-fmis/components/source-document-toolbar"
import { useOptionalBranchWorkspaces } from "@/features/branch-workspaces/components/branch-workspaces-provider"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { useOfflineWorkspace } from "@/features/offline/components/offline-provider"
import { preparedOfflineInvoiceContext } from "@/features/offline/lib/offline-invoice-context"
import { ProductsServicesManager } from "@/features/products-services/components/products-services-manager"
import { useInvoiceLocalSalesPreview } from "@/features/sales-invoice-official-receipt/api/use-invoice-local-sales-preview"
import {
	useCreateSalesInvoiceMutation,
	usePostSalesInvoiceMutation,
	useReceiptTemplateQuery,
	useSalesInvoicesQuery,
	useUpdateSalesInvoiceMutation,
	type SalesInvoice,
	type SalesInvoiceListInput,
} from "@/features/sales-invoice-official-receipt/api/use-sales-invoice-official-receipt"
import { InvoiceItemDescription } from "@/features/sales-invoice-official-receipt/components/invoice-item-description"
import { InvoicePdfPreview } from "@/features/sales-invoice-official-receipt/components/invoice-pdf-preview"
import { InvoicePreviewSkeleton } from "@/features/sales-invoice-official-receipt/components/invoice-preview-skeleton"
import {
	InvoiceBuyerShareHistory,
	InvoiceQrCode,
	InvoiceQrEnlargeDialog,
	InvoiceQrScanDialog,
} from "@/features/sales-invoice-official-receipt/components/invoice-qr"
import { InvoiceReviewCard } from "@/features/sales-invoice-official-receipt/components/invoice-review-card"
import { InvoiceSeriesSetup } from "@/features/sales-invoice-official-receipt/components/invoice-series-setup"
import {
	InvoiceLocalSalesSummary,
	InvoiceLocalSalesTreatment,
} from "@/features/sales-invoice-official-receipt/components/invoice-vat-on-local-sales"
import { StatutoryBenefitVerificationFields } from "@/features/sales-invoice-official-receipt/components/statutory-benefit-verification-fields"
import { incompleteDraftFields } from "@/features/sales-invoice-official-receipt/lib/incomplete-invoice-draft"
import {
	normalizeInvoiceNumbering,
	type InvoiceNumbering,
} from "@/features/sales-invoice-official-receipt/lib/invoice-numbering"
import {
	findActiveBuyerQrShare,
	findActiveBuyerShare,
	parseBuyerInvoiceQr,
	parseInvoiceQr,
} from "@/features/sales-invoice-official-receipt/lib/invoice-qr-link"
import {
	BENEFICIARY_ID_TYPES,
	DEFAULT_RECEIPT_TEMPLATE,
	deriveRecordedNonVatSalesBreakdown,
	formatInvoiceDiscountRate,
	formatReceiptCurrency,
	getBeneficiaryIdLabel,
	isVatAndPercentageTaxExemptSale,
	normalizeInvoiceNumberDigits,
	officialInvoiceTemplateType,
	registeredSellerTin,
	type BeneficiaryIdType,
	type ReceiptPreviewData,
	type ReceiptTemplateSettings,
	type StatutoryDiscountBreakdownRow,
} from "@/features/sales-invoice-official-receipt/lib/receipt-template"
import {
	calculateInvoiceEditorTotals,
	createSalesInvoiceEditorLine,
	editInvoiceCustomerName,
	findInvoiceCustomerForSubmit,
	isAutomaticWalkIn,
	isEnteredSalesInvoiceLine,
	isVisibleSalesInvoiceLine,
	resolveInvoiceWithholdingAllocation,
	selectInvoiceCustomer,
	type SalesInvoiceEditorLine,
} from "@/features/sales-invoice-official-receipt/lib/sales-invoice-form-model"
import {
	editableStatutoryBenefitVerification,
	emptyStatutoryBenefitVerification,
	statutoryBenefitVerificationPayload,
} from "@/features/sales-invoice-official-receipt/lib/statutory-benefit-form"

import { RecordPagination, useRecordPagination } from "../components/record-pagination"

const invoiceDescription =
	"Save invoices as drafts, post them to give each the next invoice number, and review their details."
const statusFilters = [
	"all",
	"submitted",
	"draft",
	"incomplete_drafts",
	"voided",
	"refunded",
] as const
const invoiceTermsOptions = ["Cash", "COD", "7 Days", "15 Days", "30 Days", "60 Days"]
const invoiceUnitOptions = ["unit", "pc", "pcs", "set", "hour", "day", "month", "service"]
const invoiceDocumentTypeOptions = [
	{
		value: "sales_invoice",
		label: "Sales Invoice",
		description: "For goods and merchandise sales.",
	},
	{
		value: "service_invoice",
		label: "Service Invoice",
		description: "For rendered services and professional fees.",
	},
	{
		value: "commercial_invoice",
		label: "Commercial Invoice",
		description: "For commercial sales. Prints COMMERCIAL above INVOICE.",
	},
] as const
type InvoiceDocumentType = (typeof invoiceDocumentTypeOptions)[number]["value"]
const creditableWithholdingTaxLabel = "Less: Creditable Withholding Tax (CWT)"
const beneficiaryTypeLabels: Record<BeneficiaryIdType, string> = {
	senior_citizen: "Senior Citizen (SC)",
	pwd: "Person with Disability (PWD)",
	national_athlete_coach: "National Athlete / Coach (NAAC / PNSTM)",
	solo_parent: "Solo Parent",
	medal_of_valor_awardee: "Medal of Valor (MOV) Awardee",
	medal_of_valor_dependent: "Medal of Valor (MOV) Dependent",
}

function isScOrPwdId(type: string) {
	return type === "senior_citizen" || type === "pwd"
}

function invoiceDocumentLabel(documentType: InvoiceDocumentType) {
	if (documentType === "service_invoice") return "Service Invoice"
	if (documentType === "commercial_invoice") return "Commercial Invoice"
	return "Sales Invoice"
}

function invoiceReadApiMessage(error: unknown) {
	if (!error || typeof error !== "object") return undefined
	const apiError = error as { status?: unknown; code?: unknown }
	if (
		typeof apiError.status !== "number" ||
		typeof apiError.code !== "string" ||
		!apiError.code ||
		!(
			(apiError.status >= 400 && apiError.status < 500) ||
			[502, 503, 504].includes(apiError.status)
		)
	)
		return undefined
	// The transport preserves the backend's public API reason. Unstructured
	// exceptions and internal-server errors can contain private database details.
	return getApiErrorMessage(error, "") || undefined
}

function taxTreatmentLabel(tax: TaxOption, sellerIsNonVat = false) {
	if (tax.code === "historical_source") return tax.name
	if (sellerIsNonVat && tax.taxType === "non_vat") return "Sales Subject to Percentage Tax (SSPT)"
	if (sellerIsNonVat && tax.taxType === "vat_exempt") return "Exempt sales"
	if (tax.taxType === "vatable") return `VATable (${Number(tax.rate) * 100}% VAT)`
	if (tax.taxType === "vat_exempt") return "VAT Exempt Sales (exempt)"
	if (tax.taxType === "zero_rated") return "Zero-Rated Sale (0% VAT)"
	if (tax.taxType === "non_vat") return "Non-VAT"
	return "Out of Scope"
}

type InvoiceLineTaxType = NonNullable<ReceiptPreviewData["lineItems"]>[number]["taxType"]

function confirmedInvoiceLineTaxType(value: string | null | undefined): InvoiceLineTaxType {
	return value === "vatable" ||
		value === "vat_exempt" ||
		value === "zero_rated" ||
		value === "non_vat" ||
		value === "out_of_scope"
		? value
		: null
}

function invoiceLineTaxTypeLabel(value: InvoiceLineTaxType) {
	switch (value) {
		case "vatable":
			return "VATable"
		case "vat_exempt":
			return "VAT Exempt"
		case "zero_rated":
			return "Zero-Rated"
		case "non_vat":
			return "Non-VAT"
		case "out_of_scope":
			return "Out of Scope"
		default:
			return "Review tax treatment"
	}
}

function taxConfigIdForItem(item: ProductServiceOption | null | undefined, taxes: TaxOption[]) {
	const code = item?.taxCode.split(" - ")[0]?.trim()
	return taxes.find(tax => tax.code === code)?.id ?? ""
}

function formatInvoiceSeriesPreview(serial: number, digits: number) {
	return String(serial).padStart(digits, "0")
}

function lookupById<T extends { id: string }>(
	records: T[],
	id: string | number | null | undefined
) {
	if (id === null || id === undefined) return null
	const normalizedId = String(id)
	return records.find(record => record.id === normalizedId) ?? null
}

type FormMode = "create" | "edit"
type SalesInvoiceRow = SalesInvoice & {
	primaryDocumentNo?: string
	documentLabel?: string
	receiptNo?: string | null
	pendingSync?: boolean
	statutoryDiscountBreakdown?: StatutoryDiscountBreakdownRow[] | null
	statutoryBenefitVerification?: StatutoryBenefitVerification | null
}
type InvoiceListInput = NonNullable<SalesInvoiceListInput>
type BackendInvoiceStatus = Exclude<InvoiceListInput["status"], undefined>
type StatusFilter = (typeof statusFilters)[number]
type DisplayInvoiceStatus = BackendInvoiceStatus | "submitted"
const invoiceJsonExports = {
	invoice: {
		path: (id: number) => `/api/v1/invoice-json/${id}`,
		method: "GET",
		filenamePrefix: "invoice",
		error: "Unable to download this invoice as JSON.",
	},
	audit: {
		path: (id: number) => `/api/v1/invoice-audit/${id}`,
		method: "POST",
		filenamePrefix: "invoice-audit",
		error: "Unable to download this invoice's audit history.",
	},
} as const
type InvoiceJsonExportKind = keyof typeof invoiceJsonExports
type InvoicePreviewFields = {
	beneficiaryIdType?: BeneficiaryIdType | null
	beneficiaryIdNo?: string | null
	statutoryDiscountBreakdown?: StatutoryDiscountBreakdownRow[] | null
	looseLeafPermitNo?: string | null
	looseLeafPermitIssuedAt?: string | null
	atpIssuedAt?: string | null
	taxTreatment?: ReceiptPreviewData["taxTreatment"]
	vatAndPercentageTaxExempt?: boolean
	tradeName?: string
	tin?: string
	registeredAddress?: string
	branchCode?: string
	softwareVersion?: string
	atpNo?: string
	dateIssued?: string | null
	approvedInclusiveSeries?: string
	customerTin?: string | null
	customerAddress?: string | null
	customerAccountNo?: string | null
	posSupplierName?: string | null
	posSupplierTin?: string | null
	posSupplierAddress?: string | null
	posSupplierAccreditationNo?: string | null
	posSupplierAccreditationIssuedAt?: string | null
	posSupplierAccreditationValidUntil?: string | null
	discountDetails?: Array<{
		discountType: string
		beneficiaryName: string | null
		beneficiaryIdNo: string | null
		beneficiaryEvidence: string | null
		discountBasis: string | null
		rate: string | number
		amount: string | number
		vatImpactAmount: string | number
	}>
}

type HistoricalEditorLine = SalesInvoiceEditorLine & { recordedVatAmount?: string }

function aggregateSourceLine(line: HistoricalEditorLine): HistoricalEditorLine {
	return {
		...line,
		unit: "source record",
		quantity: "1",
		unitPrice: (
			parseMoney(line.quantity) * parseMoney(line.unitPrice) +
			(line.vatInclusive ? 0 : parseMoney(line.recordedVatAmount ?? "0"))
		).toFixed(2),
		vatInclusive: true,
	}
}

type InvoiceFormState = {
	recordOrigin: "system_issued" | "historical"
	salesChannel?: "online" | "physical" | ""
	vatOnLocalSalesRemittance: VatOnLocalSalesRemittance | null
	sourceReference: string
	evidenceType: "client_ledger_extract" | "original_invoice"
	historicalSellerVatRegistrationType: "vat" | "non_vat" | ""
	companyId: string
	branchId: string
	terminalId: string
	customerId: string
	customerName: string
	customerTin: string
	customerAddress: string
	buyerEmail: string
	sendToBuyerOnPost: boolean
	groupHeadCount: string
	groupDiscountMode: GroupDiscountMode
	groupBeneficiaries: {
		classification: BeneficiaryIdType | ""
		name: string
		idNo: string
		signature: string
		exclusiveShare: string
	}[]
	reservedOfficialNumber: string
	offlineDeviceId: string
	offlineBranchCode: string
	businessStyle: string
	transactionDate: string
	dueDate: string
	invoiceNo: string
	documentType: InvoiceDocumentType
	priceBasis: "inclusive" | "exclusive"
	taxConfigId: string
	beneficiaryIdType: BeneficiaryIdType | ""
	beneficiaryIdNo: string
	discountEnabled: boolean
	benefitMode: "none" | "recorded" | "apply"
	statutoryBenefitVerification: StatutoryBenefitVerification
	ordinaryBenefitInputsReviewed: boolean
	recordedBenefitInvoice: SalesInvoiceRow | null
	discountCardName: string
	discountCardNumber: string
	discountCardAddress: string
	salesType: "cash" | "credit"
	terms: string
	oscaPwdIdNo: string
	cardholderSignature: string
	scPwdDiscount: string
	withholdingTax: string
	withholdingTaxAllocation: WithholdingTaxAllocation
	additionalVat: string
	lineItems: HistoricalEditorLine[]
	productServiceId: string
	productServiceName: string
	description: string
	quantity: string
	unitPrice: string
	discountAmount: string
	notes: string
	referenceInvoiceNo: string
	ownBilling: boolean
}

type CustomerOption = {
	id: string
	customerNo: string
	name: string
	type?: string
	tin: string
	address: string
	email?: string
	status: string
	arStatus?: string
}

type BranchOption = {
	id: string
	code: string
	name: string
	address: string
	status: string
	permitToUseNo: string
	seriesCode: string
	tinBranchSuffix: string
}

type TerminalOption = {
	id: string
	terminalCode: string
	branchId: string
	branch: string
	serialNo: string
	machineIdentificationNo: string
	permitToUseNo: string
	accreditationNo: string
	softwareVersion: string
	seriesPrefix: string | null
	seriesNextNo: number | null
	seriesStartNo: number | null
	seriesEndNo: number | null
	seriesAtpNo: string | null
	seriesPtuNo: string | null
	seriesDocumentType: string | null
	seriesDocumentTitle: string | null
	status: string
}

type ProductServiceOption = {
	id: string
	sku: string
	name: string
	description: string
	type: string
	unit: string
	unitPrice: string
	status: string
	taxCode: string
	isFood: boolean
	statutoryDiscountClassification?: StatutoryDiscountClassification | null
}

function itemMatchesDocumentType(item: ProductServiceOption, documentType: InvoiceDocumentType) {
	const itemType = item.type.trim().toLowerCase()
	// Fees are invoiced like services, but they are also valid sale lines
	// (the seeded platform fee is a common example). Keep the catalog strict
	// while allowing that shared accounting item in either invoice flow.
	return documentType === "service_invoice"
		? itemType === "service" || itemType === "fee"
		: itemType === "product" || itemType === "fee"
}

function productServiceDisplay(item: ProductServiceOption | null | undefined) {
	return item?.name ?? ""
}

type TaxOption = {
	id: string
	code: string
	name: string
	taxType: "vatable" | "vat_exempt" | "zero_rated" | "non_vat" | "out_of_scope"
	rate: string
	isDefault?: boolean
}

type InvoiceSeriesPreview = InvoiceNumbering

type InvoiceSetupOptions = {
	customers: CustomerOption[]
	branches: BranchOption[]
	actorBranchId: string
	terminals: TerminalOption[]
	items: ProductServiceOption[]
	taxes: TaxOption[]
	rbeTaxRegime: RbeTaxRegime | null
}

function preferredInvoiceBranchId(options: InvoiceSetupOptions) {
	const assigned = options.actorBranchId
		? options.branches.find(branch => branch.id === options.actorBranchId)
		: undefined
	const headOffice = options.branches.find(
		branch => branch.seriesCode === "000" || branch.code === "00000" || branch.code === "000"
	)
	return assigned?.id || headOffice?.id || options.branches[0]?.id || ""
}

const HISTORICAL_TAX_OPTIONS: TaxOption[] = [
	{
		id: "non_vat",
		code: "historical_source",
		name: "Non-VAT from source (filing treatment unconfirmed)",
		taxType: "non_vat",
		rate: "0",
	},
	{
		id: "vatable",
		code: "historical_source",
		name: "VATable from source (record VAT separately)",
		taxType: "vatable",
		rate: "0",
	},
	{
		id: "vat_exempt",
		code: "historical_source",
		name: "Exempt sale from source",
		taxType: "vat_exempt",
		rate: "0",
	},
	{
		id: "zero_rated",
		code: "historical_source",
		name: "Zero-rated from source",
		taxType: "zero_rated",
		rate: "0",
	},
	{
		id: "out_of_scope",
		code: "historical_source",
		name: "Out of scope from source",
		taxType: "out_of_scope",
		rate: "0",
	},
]

const EMPTY_FORM: InvoiceFormState = {
	recordOrigin: "system_issued",
	sourceReference: "",
	evidenceType: "client_ledger_extract",
	historicalSellerVatRegistrationType: "",
	companyId: "",
	branchId: "",
	terminalId: "",
	customerId: "",
	customerName: "",
	customerTin: "",
	customerAddress: "",
	buyerEmail: "",
	sendToBuyerOnPost: false,
	groupHeadCount: "",
	groupDiscountMode: "per_person",
	groupBeneficiaries: [],
	reservedOfficialNumber: "",
	offlineDeviceId: "",
	offlineBranchCode: "",
	businessStyle: "",
	transactionDate: philippineDatePreview(),
	dueDate: "",
	invoiceNo: "",
	documentType: "sales_invoice",
	priceBasis: "inclusive",
	taxConfigId: "",
	vatOnLocalSalesRemittance: null,
	beneficiaryIdType: "",
	beneficiaryIdNo: "",
	discountEnabled: false,
	benefitMode: "none",
	statutoryBenefitVerification: emptyStatutoryBenefitVerification(),
	ordinaryBenefitInputsReviewed: false,
	recordedBenefitInvoice: null,
	discountCardName: "",
	discountCardNumber: "",
	discountCardAddress: "",
	salesType: "cash",
	terms: "Cash",
	oscaPwdIdNo: "",
	cardholderSignature: "",
	scPwdDiscount: "0.00",
	withholdingTax: "0.00",
	withholdingTaxAllocation: {},
	additionalVat: "0.00",
	lineItems: [createSalesInvoiceEditorLine({ id: "initial-line" })],
	productServiceId: "",
	productServiceName: "",
	description: "",
	quantity: "",
	unitPrice: "",
	discountAmount: "",
	notes: "",
	referenceInvoiceNo: "",
	ownBilling: false,
}

async function invoiceSetupReadError(response: Response, source: string) {
	const body: unknown = response.status === 502 ? null : await response.json().catch(() => null)
	const detail = getApiErrorMessage(body, "").trim()
	return new Error(`Unable to load ${source}. ${detail || "Please retry."}`)
}

async function fetchRecords<T>(url: string, source: string, signal?: AbortSignal): Promise<T[]> {
	const response = await fetch(url, { cache: "no-store", signal })
	if (!response.ok) throw await invoiceSetupReadError(response, source)
	const data = (await response.json()) as { records?: T[] }
	return data.records ?? []
}

async function createManualCustomerRecord(formState: InvoiceFormState) {
	const customerNo = `MAN-${Date.now()}`
	const tin = formState.customerTin.trim()
	const address = formState.customerAddress.trim()
	const response = await fetch("/api/v1/customers", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			mode: "create",
			status: "Active",
			customerNo,
			// TIN and address are optional here; only this customer type may omit them.
			type:
				tin && address
					? formState.vatOnLocalSalesRemittance === "seller_b2c"
						? "Individual"
						: "Company"
					: "Walk-in",
			name: formState.customerName.trim(),
			tin,
			email: "",
			phone: "",
			address,
			creditLimit: "0.00",
			arStatus: "Cash Only",
			isProtected: "No",
			notes: "Created from Sales Invoice manual customer entry.",
		}),
	})

	if (!response.ok) {
		const data = (await response.json().catch(() => null)) as { message?: string } | null
		throw new Error(data?.message ?? "Failed to create manual customer.")
	}

	const customerRows = await fetchRecords<Record<string, unknown>>("/api/v1/customers", "customers")
	const customers = customerRows
		.map(row => ({
			id: String(row.id ?? ""),
			customerNo: String(row.customerNo ?? ""),
			name: String(row.name ?? ""),
			type: String(row.type ?? ""),
			tin: String(row.tin ?? ""),
			address: String(row.address ?? ""),
			email: String(row.email ?? ""),
			status: String(row.status ?? ""),
			arStatus: String(row.arStatus ?? ""),
		}))
		.filter(customer => customer.id && customer.name)
	const created = customers.find(customer => customer.customerNo === customerNo)
	if (!created) throw new Error("Manual customer was saved but could not be reloaded.")
	return { created, customers }
}

async function loadInvoiceSetupOptions(signal?: AbortSignal): Promise<InvoiceSetupOptions> {
	return Promise.all([
		fetchRecords<Record<string, unknown>>("/api/v1/customers", "customers", signal),
		fetch("/api/v1/branches", { cache: "no-store", signal }).then(async response => {
			if (!response.ok) throw await invoiceSetupReadError(response, "branches")
			const data = (await response.json()) as {
				records?: Record<string, unknown>[]
				actorBranchId?: number | null
				branchSeriesReady?: boolean
			}
			return {
				records: data.records ?? [],
				actorBranchId: data.actorBranchId ?? null,
				branchSeriesReady: data.branchSeriesReady,
			}
		}),
		fetchRecords<Record<string, unknown>>("/api/v1/pos-terminals", "terminal settings", signal),
		fetch("/api/v1/products-services", { cache: "no-store", signal }).then(async response => {
			if (!response.ok) throw new Error("Unable to load products and tax settings. Please retry.")
			const data = (await response.json().catch(() => null)) as {
				records?: Record<string, unknown>[]
				taxOptions?: TaxOption[]
				rbeTaxRegime?: unknown
			} | null
			const regime = RbeTaxRegimeSchema.safeParse(data?.rbeTaxRegime)
			return {
				itemRows: data?.records ?? [],
				taxes: data?.taxOptions ?? [],
				rbeTaxRegime: regime.success ? regime.data : null,
			}
		}),
	]).then(([customerRows, branchData, terminalRows, itemData]) => {
		const branchRows = branchData.records
		const { itemRows, taxes, rbeTaxRegime } = itemData
		const options: InvoiceSetupOptions = {
			customers: customerRows
				.map(row => ({
					id: String(row.id ?? ""),
					customerNo: String(row.customerNo ?? ""),
					name: String(row.name ?? ""),
					type: String(row.type ?? ""),
					tin: String(row.tin ?? ""),
					address: String(row.address ?? ""),
					email: String(row.email ?? ""),
					status: String(row.status ?? ""),
					arStatus: String(row.arStatus ?? ""),
				}))
				.filter(customer => customer.id && customer.name),
			branches: branchRows
				.filter(row => String(row.status ?? "") === "Active")
				.map(row => ({
					id: String(row.id ?? ""),
					code: String(row.code ?? ""),
					name: String(row.name ?? ""),
					address: String(row.address ?? ""),
					status: String(row.status ?? ""),
					permitToUseNo: String(row.permitToUseNo ?? ""),
					seriesCode: String(row.seriesCode ?? ""),
					tinBranchSuffix:
						String(row.tinBranchSuffix ?? "") ||
						(branchData.branchSeriesReady === false && /^\d{5}$/.test(String(row.code ?? ""))
							? String(row.code)
							: ""),
				}))
				.filter(branch => branch.id && branch.name),
			actorBranchId: branchData.actorBranchId ? String(branchData.actorBranchId) : "",
			terminals: terminalRows
				.filter(row => String(row.status ?? "") === "Active")
				.map(row => ({
					id: String(row.id ?? ""),
					terminalCode: String(row.terminalCode ?? ""),
					branchId: String(row.branchId ?? ""),
					branch: String(row.branch ?? ""),
					serialNo: String(row.serialNo ?? ""),
					machineIdentificationNo: String(row.machineIdentificationNo ?? ""),
					permitToUseNo: String(row.permitToUseNo ?? ""),
					accreditationNo: String(row.accreditationNo ?? ""),
					softwareVersion: String(row.softwareVersion ?? ""),
					seriesPrefix:
						row.seriesPrefix === null || row.seriesPrefix === undefined
							? null
							: String(row.seriesPrefix),
					seriesNextNo:
						row.seriesNextNo === null || row.seriesNextNo === undefined
							? null
							: Number(row.seriesNextNo),
					seriesStartNo:
						row.seriesStartNo === null || row.seriesStartNo === undefined
							? null
							: Number(row.seriesStartNo),
					seriesEndNo:
						row.seriesEndNo === null || row.seriesEndNo === undefined
							? null
							: Number(row.seriesEndNo),
					seriesAtpNo:
						row.seriesAtpNo === null || row.seriesAtpNo === undefined
							? null
							: String(row.seriesAtpNo),
					seriesPtuNo:
						row.seriesPtuNo === null || row.seriesPtuNo === undefined
							? null
							: String(row.seriesPtuNo),
					seriesDocumentType:
						row.seriesDocumentType === null || row.seriesDocumentType === undefined
							? null
							: String(row.seriesDocumentType),
					seriesDocumentTitle:
						row.seriesDocumentTitle === null || row.seriesDocumentTitle === undefined
							? null
							: String(row.seriesDocumentTitle),
					status: String(row.status ?? ""),
				}))
				.filter(terminal => terminal.id && terminal.terminalCode),
			items: itemRows
				.filter(row => String(row.status ?? "") === "Active")
				.map(row => ({
					id: String(row.id ?? ""),
					sku: String(row.sku ?? ""),
					name: String(row.name ?? ""),
					description: String(row.description ?? ""),
					type: String(row.type ?? ""),
					unit: String(row.unit ?? "unit"),
					unitPrice: String(row.unitPrice ?? "0.00"),
					status: String(row.status ?? ""),
					taxCode: String(row.taxCode ?? ""),
					isFood: row.isFood === true || row.isFood === "Yes",
					statutoryDiscountClassification: row.statutoryDiscountClassification as
						StatutoryDiscountClassification | null | undefined,
				}))
				.filter(item => item.id && item.name),
			taxes,
			rbeTaxRegime,
		}
		return options
	})
}

function formatCurrency(value: string | number) {
	const amount = Number(value)
	return new Intl.NumberFormat("en-PH", {
		style: "currency",
		currency: "PHP",
		maximumFractionDigits: 2,
	}).format(Number.isFinite(amount) ? amount : 0)
}

function formatRecordedDiscountAmount(value: string | number | null | undefined) {
	return value !== undefined &&
		value !== null &&
		String(value).trim() !== "" &&
		Number.isFinite(Number(value))
		? formatCurrency(value)
		: "Unconfirmed"
}

function renderInvoiceDiscountBreakdown({
	statutoryRows,
	discountDetails,
	legacyStatutoryDiscount,
	pending = false,
	testId,
}: {
	statutoryRows?: StatutoryDiscountBreakdownRow[] | null
	discountDetails?: InvoicePreviewFields["discountDetails"]
	legacyStatutoryDiscount?: string | number | null
	pending?: boolean
	testId: string
}) {
	const hasRecordedRows = Boolean(statutoryRows?.length)
	const hasLegacyDiscount =
		!hasRecordedRows &&
		legacyStatutoryDiscount !== undefined &&
		legacyStatutoryDiscount !== null &&
		Number.isFinite(Number(legacyStatutoryDiscount)) &&
		Number(legacyStatutoryDiscount) !== 0
	if (!pending && !hasRecordedRows && !hasLegacyDiscount && !discountDetails?.length) return null
	const amounts = (rows: Array<[string, string]>) => (
		<dl className="divide-y text-sm">
			{rows.map(([label, value]) => (
				<div key={label} className="flex items-start justify-between gap-4 py-2">
					<dt className="text-muted-foreground">{label}</dt>
					<dd className="shrink-0 text-right tabular-nums">{value}</dd>
				</div>
			))}
		</dl>
	)
	return (
		<section className="space-y-3 rounded-lg border p-4" data-testid={testId}>
			<div>
				<h3 className="text-sm font-semibold">Discount and VAT exemption details</h3>
				<p className="text-muted-foreground mt-1 text-xs">
					Rates and amounts are shown separately. These amounts are already included in the invoice
					totals.
				</p>
			</div>
			{pending ? (
				<p className="text-muted-foreground text-sm" role="status">
					Complete the line items and verify the original VAT treatment to show the discount and VAT
					exemption details.
				</p>
			) : null}
			{statutoryRows?.map((row, index) => (
				<div
					key={`${row.lineNo}-${index}`}
					className="rounded-md border p-3"
					data-breakdown-kind="statutory"
				>
					<h4 className="text-sm font-medium">
						Line {row.lineNo}: {row.description || "Invoice line"}
					</h4>
					{(row as StatutoryDiscountBreakdownRow & { discountSource?: string }).discountSource ===
					"regular_promotion" ? (
						<p className="text-sm font-medium">Regular promotional discount</p>
					) : null}
					{amounts([
						[
							(row as StatutoryDiscountBreakdownRow & Partial<InvoiceCalculatedBenefit>)
								.discountBasis === "retail_price"
								? "Eligible Retail Price (before discount)"
								: "Eligible Amount Net of VAT (before discount)",
							formatRecordedDiscountAmount(row.discountBase),
						],
						["Discount Rate", formatInvoiceDiscountRate(row.discountRate)],
						["Discount Amount", formatRecordedDiscountAmount(row.discountAmount)],
						[
							"VAT Exemption Rate",
							typeof row.vatExemptionAmount === "string" &&
							row.vatExemptionAmount.trim() !== "" &&
							Number(row.vatExemptionAmount) === 0
								? "Not applicable"
								: formatInvoiceDiscountRate(row.vatExemptionRate),
						],
						["VAT Exemption Amount", formatRecordedDiscountAmount(row.vatExemptionAmount)],
					])}
				</div>
			))}
			{hasLegacyDiscount ? (
				<div className="rounded-md border p-3" data-breakdown-kind="legacy">
					<h4 className="text-sm font-medium">Recorded statutory discount</h4>
					{amounts([
						["Discount Rate", formatInvoiceDiscountRate(null)],
						["Discount Amount", formatRecordedDiscountAmount(legacyStatutoryDiscount)],
						["VAT Exemption Rate", formatInvoiceDiscountRate(null)],
						["VAT Exemption Amount", "Unconfirmed"],
					])}
				</div>
			) : null}
			{discountDetails?.map((discount, index) => (
				<div key={index} className="rounded-md border p-3" data-breakdown-kind="module">
					<h4 className="text-sm font-medium">
						{discount.discountType.replaceAll("_", " ")}
						{discount.beneficiaryName ? ` · ${discount.beneficiaryName}` : ""}
					</h4>
					{amounts([
						["Discount Rate", formatInvoiceDiscountRate(discount.rate)],
						["Discount Amount", formatRecordedDiscountAmount(discount.amount)],
						["VAT Adjustment", formatRecordedDiscountAmount(discount.vatImpactAmount)],
					])}
				</div>
			))}
		</section>
	)
}

function renderRecordedInvoiceTotals(invoice: SalesInvoiceRow) {
	const nonVat = recordedNonVatSalesBreakdown(invoice)
	const taxRows =
		invoice.sellerVatRegistrationType === "vat"
			? invoiceVatBreakdownRows({
					vatableSales: invoice.vatableAmount,
					vatAmount: invoice.outputVatAmount,
					vatExemptSales: invoice.vatExemptAmount,
					zeroRatedSales: invoice.zeroRatedAmount,
				})
			: nonVat
				? invoiceNonVatBreakdownRows(nonVat)
				: []
	return (
		<section className="overflow-hidden rounded-lg border" data-testid="recorded-invoice-totals">
			<div className="bg-muted/30 border-b px-4 py-3">
				<h3 className="text-sm font-semibold">Recorded invoice totals</h3>
				<p className="text-muted-foreground mt-1 text-xs">
					Saved amounts remain unchanged until an explicit review and recalculation.
				</p>
			</div>
			{invoice.vatOnLocalSales ? (
				<>
					{Number(invoice.withholdingTax) > 0 ? (
						<dl className="border-b">
							<div className="flex items-start justify-between gap-4 px-4 py-3 text-sm">
								<dt>{creditableWithholdingTaxLabel}</dt>
								<dd className="shrink-0 tabular-nums">
									{formatRecordedDiscountAmount(invoice.withholdingTax)}
								</dd>
							</div>
						</dl>
					) : null}
					<InvoiceLocalSalesSummary
						totals={invoice.vatOnLocalSales}
						exempt={invoice.vatExemptAmount}
						zeroRated={invoice.zeroRatedAmount}
					/>
				</>
			) : (
				<dl className="divide-y">
					{[
						...taxRows,
						["Net Invoice Amount (before CWT)", invoice.netAmount],
						[creditableWithholdingTaxLabel, invoice.withholdingTax],
						["Total Amount Due", invoice.totalAmountDue],
					].map(([label, value]) => (
						<div key={label} className="flex items-start justify-between gap-4 px-4 py-3 text-sm">
							<dt>{label}</dt>
							<dd className="shrink-0 tabular-nums">{formatRecordedDiscountAmount(value)}</dd>
						</div>
					))}
				</dl>
			)}
		</section>
	)
}

function parseMoney(value: string | number | null | undefined) {
	const amount = Number(value)
	return Number.isFinite(amount) ? amount : 0
}

/** Preparation preview only; the server assigns the official date at electronic issuance. */
function philippineDatePreview(now = new Date()) {
	const parts = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(now)
	const value = (type: "year" | "month" | "day") => parts.find(part => part.type === type)!.value
	return `${value("year")}-${value("month")}-${value("day")}`
}

const invoiceRegisterDate = new Intl.DateTimeFormat("en-PH", {
	month: "short",
	day: "numeric",
	year: "numeric",
	timeZone: "UTC",
})

function formatDate(value: string | null) {
	if (!value) return "-"
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
	const date = new Date(`${value}T00:00:00Z`)
	return Number.isNaN(date.getTime()) ? value : invoiceRegisterDate.format(date)
}

function buyerDeliveryLabel(status: string | null | undefined) {
	if (status === "pending") return "Email sending"
	if (status === "sent") return "Email sent"
	if (status === "received") return "Email received"
	if (status === "failed") return "Email failed"
	if (status === "unknown") return "Unknown (legacy)"
	return "No recorded send"
}

const deliveryHistoryLabels = {
	email: "Email",
	link: "Link",
	qr: "QR",
	legacy: "Link / QR",
} as const

type DeliveryHistoryMode = keyof typeof deliveryHistoryLabels

const deliveryHistoryIcons = {
	email: Mail01Icon,
	link: Link01Icon,
	qr: QrCodeIcon,
	legacy: Link01Icon,
} satisfies Record<DeliveryHistoryMode, typeof QrCodeIcon>

const buyerAccessEventChannels: Partial<Record<string, string>> = {
	"email-link": "Email link",
	"link": "Link",
	"qr": "QR",
	"link-or-qr": "Link / QR",
}

function buyerEmailDeliveryLabel(invoice: SalesInvoiceRow, sending: boolean) {
	const status = sending ? "pending" : invoice.buyerDeliveryStatus
	if (status === "failed" || (status === "sent" && invoice.buyerEmailProviderStatus === "bounced"))
		return buyerDeliveryLabel("failed")
	if (status === "pending") return buyerDeliveryLabel(status)
	if (invoice.buyerEmailReceived ?? invoice.buyerAccessModes?.includes("email"))
		return buyerDeliveryLabel("received")
	return status ? buyerDeliveryLabel(status) : null
}

function buyerDeliveryModes(invoice: SalesInvoiceRow, sending: boolean) {
	const access = invoice.buyerAccessModes ?? []
	const created = invoice.buyerCreatedModes ?? []
	const modes: { mode: DeliveryHistoryMode; label: string }[] = []
	const emailLabel = buyerEmailDeliveryLabel(invoice, sending)
	if (emailLabel) modes.push({ mode: "email", label: emailLabel })
	if (access.includes("email")) modes.push({ mode: "email", label: "Invoice viewed" })
	if (access.includes("link")) modes.push({ mode: "link", label: "Invoice viewed" })
	else if (created.includes("link")) modes.push({ mode: "link", label: "Link created" })
	if (access.includes("qr")) modes.push({ mode: "qr", label: "Invoice viewed" })
	else if (created.includes("qr")) modes.push({ mode: "qr", label: "QR created" })
	if (access.includes("legacy")) modes.push({ mode: "legacy", label: "Invoice viewed" })
	return modes
}

function deliveryTime(value: string | null | undefined) {
	if (!value || !Number.isFinite(Date.parse(value))) return "Not recorded"
	return new Intl.DateTimeFormat("en-PH", {
		timeZone: "Asia/Manila",
		dateStyle: "medium",
		timeStyle: "medium",
	}).format(new Date(value))
}

const DELIVERY_ERROR_LABELS = {
	validation: "Invoice or recipient validation",
	configuration: "Email configuration",
	preparation: "Invoice preparation",
	render: "PDF generation",
	transport: "SMTP connection or sending",
	unknown: "Unclassified failure",
} as const

function usableInvoiceNumber(value: string | null | undefined) {
	const normalized = value?.trim() || ""
	if (!normalized || /^draft(?:$|[-\s])/i.test(normalized)) return ""
	const legacyNumber = normalized.match(/^(?:INV-|(?:SI|SVI)-[^-]+-\d{4}-)(\d+)$/i)
	return legacyNumber?.[1] ?? normalized
}

function invoiceNumber(invoice: SalesInvoiceRow) {
	if (invoice.recordOrigin === "historical")
		return (
			invoice.originalInvoiceNo?.trim() ||
			(invoice.evidenceType === "client_ledger_extract"
				? "Source reference not supplied"
				: "Official number not supplied")
		)
	// Posting gives the number, so a draft never shows one.
	if (invoice.status === "draft") return "No number yet"
	return (
		usableInvoiceNumber(invoice.primaryDocumentNo) ||
		usableInvoiceNumber(invoice.invoiceNo) ||
		usableInvoiceNumber(invoice.receiptNo) ||
		"—"
	)
}

/** Names one invoice in file names, messages and screen-reader labels, also while it is a draft. */
function invoiceReference(invoice: SalesInvoiceRow) {
	return invoice.status === "draft" && invoice.recordOrigin !== "historical"
		? `draft ${invoice.id}`
		: invoiceNumber(invoice)
}

function isQlegalPlatformFeeInvoice(invoice: SalesInvoiceRow) {
	return (
		invoice.transactionNo.startsWith("QUANBY-") ||
		invoice.lineItems.some(line => line.description.toLowerCase().includes("quanby platform fee"))
	)
}

function backendStatusFilter(status: StatusFilter): BackendInvoiceStatus | undefined {
	if (status === "all" || status === "submitted") return undefined
	if (status === "incomplete_drafts") return "draft"
	return status
}

function statusFilterLabel(status: StatusFilter) {
	if (status === "all") return "All statuses"
	if (status === "incomplete_drafts") return "Incomplete drafts"
	return displayStatusLabel(status)
}

function displayInvoiceStatus(invoice: SalesInvoiceRow): DisplayInvoiceStatus {
	// Every issued invoice is Posted; payment is not a separate status.
	if (["posted", "paid", "partially_paid"].includes(invoice.status)) return "submitted"
	return invoice.status
}

function displayStatusLabel(status: DisplayInvoiceStatus) {
	if (status === "submitted") return "posted"
	if (status === "refunded") return "refund"
	return status.replaceAll("_", " ")
}

function isUnconfirmedHistoricalInvoice(invoice: SalesInvoiceRow) {
	return (
		invoice.recordOrigin === "historical" &&
		(invoice.status === "draft" ||
			invoice.historicalFactsConfirmed !== true ||
			invoice.historicalReceivableConfirmed !== true)
	)
}

function isQlegalItem(item: ProductServiceOption | null | undefined) {
	return item?.sku === "QUANBY-PLATFORM-FEE" || item?.name.toLowerCase().includes("quanby")
}

function itemUnitPrice(item: ProductServiceOption | null | undefined, fallback: string) {
	if (isQlegalItem(item)) return "100.00"
	return item?.unitPrice || fallback
}

/** Posted credit memos against an invoice; its own total and status never change. */
function registerCreditLabel(invoice: SalesInvoiceRow) {
	if (!invoice.creditedAmount) return null
	return Number(invoice.creditedAmount) >= Number(invoice.netAmount)
		? "Credited"
		: "Partly credited"
}

function registerStatusLabel(invoice: SalesInvoiceRow) {
	return invoice.recordOrigin === "historical" && !invoice.historicalFactsConfirmed
		? "Historical · Unconfirmed"
		: displayStatusLabel(displayInvoiceStatus(invoice))
}

function recordedInvoiceSummary(invoice: SalesInvoiceRow | null | undefined) {
	if (!invoice) return {}
	return calculateRecordedInvoiceSummary({
		lines: invoice.lineItems.map(line => ({
			quantity: line.quantity,
			unitPrice: line.unitPrice,
			discountAmount: line.discountAmount,
			taxType: line.taxType ?? null,
			vatInclusive: line.vatInclusive,
			recordedVatAmount: line.vatAmount,
		})),
		netAmount: invoice.netAmount,
		withholdingTax: invoice.withholdingTax,
		statutoryDiscountAmount: invoice.scPwdDiscount,
		statutoryDiscountVerified: Boolean(invoice.oscaPwdIdNo),
		statutoryDiscountBreakdown: invoice.statutoryDiscountBreakdown,
	})
}

function invoiceVatBreakdownRows(totals: {
	vatableSales: string | number
	vatAmount: string | number
	vatExemptSales: string | number
	zeroRatedSales: string | number
}) {
	return [
		["VATable Sales", totals.vatableSales],
		["VAT Amount", totals.vatAmount],
		["VAT Exempt Sales", totals.vatExemptSales],
		["Zero-Rated Sales", totals.zeroRatedSales],
	] as const
}

function invoiceNonVatBreakdownRows(totals: {
	nonVatSales: string | number
	exemptSales: string | number
}) {
	return [
		["Sales Subject to Percentage Tax (SSPT)", totals.nonVatSales],
		["Exempt Sales", totals.exemptSales],
	] as const
}

function recordedNonVatSalesBreakdown(invoice: SalesInvoiceRow | null | undefined) {
	if (!invoice) return undefined
	return deriveRecordedNonVatSalesBreakdown({
		sellerVatRegistrationType: invoice.sellerVatRegistrationType,
		lines: invoice.lineItems,
		netAmount: invoice.netAmount,
		vatableSales: invoice.vatableAmount,
		vatAmount: invoice.outputVatAmount,
		zeroRatedSales: invoice.zeroRatedAmount,
	})
}

function buildFormFromInvoice(invoice: SalesInvoiceRow): InvoiceFormState {
	const firstLine = invoice.lineItems[0]
	const recordedBenefits = Boolean(
		invoice.statutoryDiscountBreakdown?.length || Number(invoice.scPwdDiscount) > 0
	)
	return {
		recordOrigin: invoice.recordOrigin ?? "system_issued",
		salesChannel: invoice.salesChannel ?? undefined,
		vatOnLocalSalesRemittance: invoice.vatOnLocalSales?.remittance ?? null,
		sourceReference: invoice.sourceReference ?? "",
		evidenceType: invoice.evidenceType ?? "client_ledger_extract",
		historicalSellerVatRegistrationType:
			invoice.recordOrigin === "historical"
				? invoice.sellerVatRegistrationType === "vat" ||
					invoice.sellerVatRegistrationType === "non_vat"
					? invoice.sellerVatRegistrationType
					: ""
				: "",
		companyId: invoice.companyId,
		branchId: String(invoice.branchId ?? ""),
		terminalId: String(invoice.terminalId ?? ""),
		customerId: String(invoice.customerId ?? ""),
		customerName: "",
		customerTin: "",
		customerAddress: "",
		buyerEmail: invoice.buyerEmail ?? "",
		sendToBuyerOnPost: invoice.sendToBuyerOnPost === true,
		groupHeadCount: invoice.groupDiscountAllocation
			? String(invoice.groupDiscountAllocation.headCount)
			: "",
		groupDiscountMode: invoice.groupDiscountAllocation?.mode ?? "per_person",
		groupBeneficiaries:
			invoice.groupDiscountAllocation?.allocations.map(row => ({
				classification: row.classification as BeneficiaryIdType,
				name: row.name,
				idNo: row.idNo,
				signature: row.signature ?? "",
				exclusiveShare: row.shareInclusive,
			})) ?? [],
		reservedOfficialNumber: "",
		offlineDeviceId: "",
		offlineBranchCode: "",
		businessStyle: invoice.businessStyle ?? "",
		transactionDate:
			invoice.recordOrigin === "historical" ||
			invoice.manualSerial?.trim() ||
			invoice.status !== "draft"
				? (invoice.transactionDate ?? "")
				: philippineDatePreview(),
		dueDate: invoice.dueDate ?? "",
		invoiceNo:
			invoice.recordOrigin === "historical"
				? (invoice.originalInvoiceNo ?? "")
				: usableInvoiceNumber(invoice.invoiceNo) ||
					usableInvoiceNumber(invoice.primaryDocumentNo) ||
					usableInvoiceNumber(invoice.receiptNo),
		documentType:
			invoice.documentType === "service_invoice" || invoice.documentType === "commercial_invoice"
				? invoice.documentType
				: "sales_invoice",
		priceBasis: invoice.lineItems[0]?.vatInclusive === false ? "exclusive" : "inclusive",
		taxConfigId:
			new Set(
				invoice.lineItems.map(line =>
					invoice.recordOrigin === "historical" ? line.taxType : line.taxConfigId
				)
			).size === 1
				? String(
						invoice.recordOrigin === "historical"
							? (firstLine?.taxType ?? "")
							: (firstLine?.taxConfigId ?? "")
					)
				: "",
		beneficiaryIdType: invoice.beneficiaryIdType ?? "",
		beneficiaryIdNo: invoice.beneficiaryIdNo ?? "",
		discountEnabled: Boolean(invoice.oscaPwdIdNo),
		benefitMode: recordedBenefits ? "recorded" : "none",
		statutoryBenefitVerification: editableStatutoryBenefitVerification(
			invoice.statutoryBenefitVerification
		),
		ordinaryBenefitInputsReviewed: false,
		recordedBenefitInvoice: recordedBenefits ? invoice : null,
		discountCardName: invoice.discountBeneficiaryName ?? "",
		discountCardNumber: invoice.oscaPwdIdNo ?? "",
		discountCardAddress: invoice.discountBeneficiaryAddress ?? "",
		salesType: invoice.salesType,
		terms: invoice.terms ?? "",
		oscaPwdIdNo: invoice.oscaPwdIdNo ?? "",
		cardholderSignature: invoice.cardholderSignature ?? "",
		scPwdDiscount: invoice.scPwdDiscount ?? "0.00",
		withholdingTax: invoice.withholdingTax ?? "0.00",
		withholdingTaxAllocation: invoice.withholdingTaxAllocation ?? {},
		additionalVat: invoice.additionalVat ?? "0.00",
		lineItems: invoice.lineItems.map((line, index) =>
			createSalesInvoiceEditorLine({
				id: `invoice-line-${line.id}`,
				taxConfigId: String(line.taxConfigId ?? ""),
				vatInclusive: line.vatInclusive,
				productServiceId: String(line.productServiceId ?? ""),
				unit: line.unit,
				description: line.description,
				quantity: line.quantity,
				unitPrice: line.unitPrice,
				discountAmount: line.discountAmount,
				excludeFromStatutoryBenefit: line.excludeFromStatutoryBenefit,
				vatExemptionRate:
					invoice.statutoryDiscountBreakdown?.find(row => row.lineNo === index + 1)
						?.vatExemptionRate ?? undefined,
			})
		),
		productServiceId: String(firstLine?.productServiceId ?? ""),
		productServiceName: "",
		description: firstLine?.description ?? "",
		quantity: firstLine?.quantity ?? "",
		unitPrice: firstLine?.unitPrice ?? "",
		discountAmount: firstLine?.discountAmount ?? "",
		notes: invoice.notes ?? "",
		referenceInvoiceNo: "",
		ownBilling: false,
	}
}

function toPositiveNumber(value: string, label: string) {
	const parsed = Number(value)
	if (!Number.isFinite(parsed) || parsed <= 0) {
		throw new Error(`${label} must be a positive number.`)
	}
	return parsed
}

function canShareBuyerInvoice(invoice: SalesInvoiceRow) {
	return (
		Number.isSafeInteger(invoice.id) &&
		invoice.id > 0 &&
		invoice.recordOrigin !== "historical" &&
		["posted", "paid", "partially_paid"].includes(invoice.status) &&
		(!invoice.postingStatus || invoice.postingStatus === "posted") &&
		Boolean(invoice.primaryDocumentNo || invoice.invoiceNo) &&
		!invoice.pendingSync
	)
}

export default function SalesInvoicePage() {
	const queryClient = useQueryClient()
	const branchWorkspace = useOptionalBranchWorkspaces()
	const workspaceBranchId = branchWorkspace?.branchId
	function preferredWorkspaceBranch(options: InvoiceSetupOptions) {
		return branchWorkspace
			? branchWorkspace.branchId === null
				? ""
				: String(branchWorkspace.branchId)
			: preferredInvoiceBranchId(options)
	}
	const { data: session, isPending: isSessionPending } = authClient.useSession()
	const offline = useOfflineWorkspace()
	const router = useRouter()
	const searchParams = useSearchParams()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const archiveReadOnly =
		isSessionPending ||
		!session?.user ||
		Boolean("isReadOnlyWorkspace" in session.user && session.user.isReadOnlyWorkspace === true) ||
		!(
			currentRole === "accountant" ||
			Boolean("isAdmin" in session.user && session.user.isAdmin === true)
		)

	const sourceSearch = searchParams.get("search") ?? ""
	const [search, setSearch] = useState(sourceSearch)
	const [deviceOnline, setDeviceOnline] = useState(true)
	const offlineInvoiceContext = preparedOfflineInvoiceContext(
		offline?.state,
		deviceOnline,
		session?.user?.id
	)
	const workspaceUserId = session?.user?.id ?? offlineInvoiceContext?.userId
	const workspaceCompanyId =
		session?.user && "companyId" in session.user ? session.user.companyId : null
	const isPending = isSessionPending && !offlineInvoiceContext
	useEffect(() => {
		const sync = () => setDeviceOnline(navigator.onLine)
		sync()
		window.addEventListener("online", sync)
		window.addEventListener("offline", sync)
		return () => {
			window.removeEventListener("online", sync)
			window.removeEventListener("offline", sync)
		}
	}, [])
	useEffect(() => setSearch(sourceSearch), [sourceSearch])
	const linkedStatus = searchParams.get("status")
	const linkedDraftFilter =
		linkedStatus === "incomplete_drafts" || linkedStatus === "draft" ? linkedStatus : null
	const [statusFilter, setStatusFilter] = useState<StatusFilter>(linkedDraftFilter ?? "all")
	const reviewingIncompleteDrafts = statusFilter === "incomplete_drafts"
	useEffect(() => {
		if (linkedDraftFilter) setStatusFilter(linkedDraftFilter)
	}, [linkedDraftFilter])
	const [dateFrom, setDateFrom] = useState("")
	const [dateTo, setDateTo] = useState("")
	const [registerFiltersOpen, setRegisterFiltersOpen] = useState(false)
	const [showAdditionalColumns, setShowAdditionalColumns] = useState(false)
	const [reviewSelection, setReviewSelection] = useState<{
		scope: string
		id: number | null
		closingId?: number
	} | null>(null)
	const reviewPanelRef = useRef<HTMLDivElement>(null)
	const reviewTriggerRef = useRef<HTMLButtonElement>(null)
	const [formMode, setFormMode] = useState<FormMode>("create")
	const [editingId, setEditingId] = useState<number | null>(null)
	const linkedInvoice = searchParams.get("invoice")
	const [detailId, setDetailId] = useState<number | null>(() =>
		parseInvoiceQr(linkedInvoice ? `/accounting/sales-invoice?invoice=${linkedInvoice}` : "")
	)
	const [enlargedQr, setEnlargedQr] = useState<{
		id: number
		label: string
		copyOnReady: boolean
		scope: string
	} | null>(null)
	const [scanOpen, setScanOpen] = useState(false)
	const [deliveryHistoryInvoice, setDeliveryHistoryInvoice] = useState<{
		id: number
		label: string
		mode?: DeliveryHistoryMode
	} | null>(null)
	const [sendingInvoiceId, setSendingInvoiceId] = useState<number | null>(null)
	const sendingInvoiceRequest = useRef<number | null>(null)
	const [exportingJson, setExportingJson] = useState<{
		invoiceId: number
		kind: InvoiceJsonExportKind
	} | null>(null)
	const jsonExportRequest = useRef<AbortController | null>(null)
	useEffect(() => {
		setExportingJson(null)
		setEnlargedQr(null)
		setDeliveryHistoryInvoice(null)
		return () => {
			jsonExportRequest.current?.abort()
			jsonExportRequest.current = null
		}
	}, [workspaceUserId, workspaceCompanyId, branchWorkspace?.branchId])
	const [isFormOpen, setIsFormOpen] = useState(false)
	const [openProductServiceLineId, setOpenProductServiceLineId] = useState<string | null>(null)
	const [openCustomerPicker, setOpenCustomerPicker] = useState(false)
	const [createItemLineId, setCreateItemLineId] = useState<string | null>(null)
	const [realtimeRevision, setRealtimeRevision] = useState(0)
	useRealtimeRefresh(() => setRealtimeRevision(value => value + 1), {
		enabled: !isPending && !isFormOpen,
	})
	const setupOptionsInitialized = useRef(false)
	const editorActive = useRef(false)
	const editorMode = useRef(formMode)
	useEffect(() => {
		editorActive.current = isFormOpen
		editorMode.current = formMode
	}, [isFormOpen, formMode])
	const [formState, setFormState] = useState<InvoiceFormState>(EMPTY_FORM)
	const [groupDiscountReviewedForDate, setGroupDiscountReviewedForDate] = useState("")
	const [formError, setFormError] = useState<string | null>(null)
	const [actionError, setActionError] = useState<string | null>(null)
	const [localSave, setLocalSave] = useState<{ scope: string; reference: string } | null>(null)
	const offlineSaveScope = JSON.stringify([workspaceUserId, workspaceCompanyId, workspaceBranchId])

	async function downloadInvoiceJson(invoice: SalesInvoiceRow, kind: InvoiceJsonExportKind) {
		if (jsonExportRequest.current) return
		const request = new AbortController()
		jsonExportRequest.current = request
		setExportingJson({ invoiceId: invoice.id, kind })
		setActionError(null)
		const { path, method, filenamePrefix, error: errorMessage } = invoiceJsonExports[kind]
		try {
			const response = await fetch(path(invoice.id), {
				method,
				cache: "no-store",
				signal: request.signal,
			})
			if (!response.ok) {
				const body: unknown = await response.json().catch(() => null)
				throw new Error(getApiErrorMessage(body, errorMessage))
			}
			const mediaType = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase()
			if (mediaType !== "application/json")
				throw new Error("The server did not return an invoice JSON file.")
			const file = await response.blob()
			if (request.signal.aborted) return
			const url = URL.createObjectURL(file)
			const link = document.createElement("a")
			link.href = url
			const safeNumber = invoiceReference(invoice).replace(/[^a-zA-Z0-9_-]/g, "-")
			link.download = `${filenamePrefix}-${safeNumber}.json`
			try {
				link.click()
			} finally {
				window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
			}
		} catch (error) {
			if (!request.signal.aborted) {
				setActionError(getApiErrorMessage(error, errorMessage))
			}
		} finally {
			if (jsonExportRequest.current === request) {
				jsonExportRequest.current = null
				setExportingJson(null)
			}
		}
	}

	const [setupOptions, setSetupOptions] = useState<InvoiceSetupOptions>({
		customers: [],
		branches: [],
		actorBranchId: "",
		terminals: [],
		items: [],
		taxes: [],
		rbeTaxRegime: null,
	})
	const groupReviewInputs = JSON.stringify({
		invoiceId: editingId,
		formMode,
		companyId: formState.companyId,
		branchId: formState.branchId,
		terminalId: formState.terminalId,
		customerId: formState.customerId,
		headCount: formState.groupHeadCount,
		mode: formState.groupDiscountMode,
		beneficiaries: formState.groupBeneficiaries,
		lines: formState.lineItems,
		taxConfigId: formState.taxConfigId,
		priceBasis: formState.priceBasis,
		withholdingTax: formState.withholdingTax,
		additionalVat: formState.additionalVat,
		taxes: setupOptions.taxes,
	})
	useEffect(() => setGroupDiscountReviewedForDate(""), [groupReviewInputs])
	const [setupOptionsError, setSetupOptionsError] = useState<string | null>(null)
	useEffect(() => {
		const hasFood = formState.lineItems.some(line =>
			setupOptions.items.some(item => item.id === line.productServiceId && item.isFood)
		)
		if (hasFood) return
		setFormState(current =>
			current.groupBeneficiaries.length === 0 && current.groupHeadCount === ""
				? current
				: {
						...current,
						groupBeneficiaries: [],
						groupHeadCount: "",
						groupDiscountMode: "per_person",
					}
		)
	}, [formState.lineItems, setupOptions.items])
	const [setupOptionsLoading, setSetupOptionsLoading] = useState(true)
	const [settingsAttempt, setSettingsAttempt] = useState(0)
	const [numberingAttempt, setNumberingAttempt] = useState(0)
	const [templateRefreshing, setTemplateRefreshing] = useState(false)
	const invoiceSeriesRequest = useRef<AbortController | null>(null)
	const invoiceSeriesRevision = useRef(0)
	const invoiceSeriesContext = useRef("")
	const [receiptTemplate, setReceiptTemplate] =
		useState<ReceiptTemplateSettings>(DEFAULT_RECEIPT_TEMPLATE)
	const [documentTitle, setDocumentTitle] = useState(
		birDocumentTitleForScope(DEFAULT_ISSUING_SCOPE)
	)
	const [issuingScope, setIssuingScope] = useState<string | null>(null)
	const [issuingScopeLoading, setIssuingScopeLoading] = useState(true)
	const [issuingScopeError, setIssuingScopeError] = useState<string | null>(null)
	const allowedDocumentTypes = invoiceDocumentTypeOptions.filter(
		option =>
			formState.recordOrigin === "historical" ||
			issuingScope === "goods_and_services" ||
			(issuingScope === "goods_only" &&
				(option.value === "sales_invoice" || option.value === "commercial_invoice")) ||
			(issuingScope === "services_only" && option.value === "service_invoice")
	)
	const [companyName, setCompanyName] = useState("")
	const [invoiceSeries, setInvoiceSeries] = useState<InvoiceSeriesPreview | null>(null)
	const [invoiceSeriesLoading, setInvoiceSeriesLoading] = useState(false)
	const [invoiceSeriesError, setInvoiceSeriesError] = useState<string | null>(null)
	const [invoiceSeriesSetupMessage, setInvoiceSeriesSetupMessage] = useState<string | null>(null)

	useEffect(() => {
		if (searchParams.get("create") === "1") {
			setFormMode("create")
			setEditingId(null)
			setFormError(null)
			setFormState(prev => ({
				...EMPTY_FORM,
				companyId: prev.companyId,
				branchId: prev.branchId,
				terminalId: prev.terminalId,
				documentType: prev.documentType,
				priceBasis: prev.priceBasis,
				transactionDate: philippineDatePreview(),
				lineItems: [createSalesInvoiceEditorLine({ id: "initial-line" })],
				recordOrigin: "system_issued",
				invoiceNo: "",
			}))
			setIsFormOpen(true)
			router.replace("/accounting/sales-invoice", { scroll: false })
		}
	}, [router, searchParams])

	useEffect(() => {
		if (!linkedInvoice) return
		const id = parseInvoiceQr(`/accounting/sales-invoice?invoice=${linkedInvoice}`)
		if (!id) {
			setActionError("That QR code is not a sales invoice link.")
			return
		}
		setActionError(null)
		setDetailId(id)
	}, [linkedInvoice])

	useEffect(() => {
		let buffer = ""
		let last = 0
		const onKeyDown = (event: KeyboardEvent) => {
			const now = Date.now()
			if (now - last > 80) buffer = ""
			last = now
			if (event.key === "Enter") {
				const id = parseInvoiceQr(buffer)
				const buyerPath = parseBuyerInvoiceQr(buffer)
				buffer = ""
				if (!id && !buyerPath) return
				event.preventDefault()
				setActionError(null)
				if (buyerPath) router.push(buyerPath as Route)
				else setDetailId(id)
				const target = event.target
				if (
					(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) &&
					(parseInvoiceQr(target.value) || parseBuyerInvoiceQr(target.value))
				)
					target.value = ""
				return
			}
			if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey)
				buffer += event.key
		}
		window.addEventListener("keydown", onKeyDown)
		return () => window.removeEventListener("keydown", onKeyDown)
	}, [router])

	function closeInvoicePreview() {
		setDetailId(null)
		if (searchParams.get("invoice")) router.replace("/accounting/sales-invoice", { scroll: false })
	}

	const listInput = useMemo<InvoiceListInput>(
		() => ({
			search: search.trim() || undefined,
			status: backendStatusFilter(statusFilter),
			...(reviewingIncompleteDrafts && workspaceBranchId ? { branchId: workspaceBranchId } : {}),
		}),
		[search, statusFilter, reviewingIncompleteDrafts, workspaceBranchId]
	)

	const invoicesQuery = useSalesInvoicesQuery(listInput, !isPending)
	const templateCompanyId = formState.companyId.trim()
	const templateQuery = useReceiptTemplateQuery(templateCompanyId, !isPending)
	const refetchTemplate = templateQuery.refetch
	const matchingTemplate =
		templateQuery.data?.companyId === templateCompanyId &&
		templateQuery.data.templateType === DEFAULT_RECEIPT_TEMPLATE.templateType
			? templateQuery.data
			: undefined
	const isHistoricalRecord = formState.recordOrigin === "historical"
	const reconcilingDraft = reviewingIncompleteDrafts && formMode === "edit" && !isHistoricalRecord
	const hasNumberedDraft =
		formMode === "edit" && !isHistoricalRecord && Boolean(formState.invoiceNo.trim())
	const editingSourceInvoice =
		formMode === "edit" ? invoicesQuery.data?.find(invoice => invoice.id === editingId) : undefined
	const isManualPaperRecord = Boolean(editingSourceInvoice?.manualSerial?.trim())
	const isSourceDatedRecord = isHistoricalRecord || isManualPaperRecord
	const localSalesRemittance = isSourceDatedRecord ? null : formState.vatOnLocalSalesRemittance
	const showLocalSalesTreatment =
		!isSourceDatedRecord &&
		(Boolean(localSalesRemittance) || Boolean(deviceOnline && setupOptions.rbeTaxRegime))
	const needsGroupDiscountDateReview = () =>
		!isSourceDatedRecord &&
		Boolean(editingSourceInvoice?.groupDiscountAllocation) &&
		editingSourceInvoice?.transactionDate !== philippineDatePreview()
	const groupDiscountDateReviewRequired = needsGroupDiscountDateReview()
	const isLedgerExtract = isHistoricalRecord && formState.evidenceType === "client_ledger_extract"
	const sellerIsNonVat = isHistoricalRecord
		? formState.historicalSellerVatRegistrationType === "non_vat"
		: formState.benefitMode === "recorded"
			? formState.recordedBenefitInvoice?.sellerVatRegistrationType === "non_vat"
			: matchingTemplate?.sellerVatRegistrationType === "non_vat"
	const previewLayoutType = officialInvoiceTemplateType({
		sellerVatRegistrationType: sellerIsNonVat
			? "non_vat"
			: matchingTemplate?.sellerVatRegistrationType,
		lines:
			formState.benefitMode === "recorded"
				? formState.recordedBenefitInvoice?.lineItems
				: formState.lineItems.map(line => ({
						taxType: (isHistoricalRecord ? HISTORICAL_TAX_OPTIONS : setupOptions.taxes).find(
							tax => tax.id === (formState.taxConfigId || line.taxConfigId)
						)?.taxType,
					})),
	})
	const layoutTemplateQuery = useReceiptTemplateQuery(
		templateCompanyId,
		!isPending && previewLayoutType !== "vat_invoice",
		previewLayoutType
	)
	const refetchLayoutTemplate = layoutTemplateQuery.refetch
	const previewTemplate = useMemo(
		() =>
			previewLayoutType === "vat_invoice"
				? matchingTemplate
				: layoutTemplateQuery.data?.companyId === templateCompanyId &&
					  layoutTemplateQuery.data.templateType === previewLayoutType
					? layoutTemplateQuery.data
					: undefined,
		[previewLayoutType, matchingTemplate, layoutTemplateQuery.data, templateCompanyId]
	)
	const invoiceTaxOptions = (
		isHistoricalRecord ? HISTORICAL_TAX_OPTIONS : setupOptions.taxes
	).filter(
		tax =>
			!sellerIsNonVat ||
			(["non_vat", "vat_exempt", "out_of_scope"].includes(tax.taxType) && Number(tax.rate) === 0)
	)
	useEffect(() => {
		if (!sellerIsNonVat) return
		setFormState(current => {
			if (current.benefitMode === "recorded") return current
			const allowedTaxes = (
				current.recordOrigin === "historical" ? HISTORICAL_TAX_OPTIONS : setupOptions.taxes
			).filter(
				tax =>
					["non_vat", "vat_exempt", "out_of_scope"].includes(tax.taxType) && Number(tax.rate) === 0
			)
			const selected = allowedTaxes.find(tax => tax.id === current.taxConfigId)
			const defaultTax = allowedTaxes.find(tax => tax.taxType === "non_vat")
			const hasLineTreatment = current.lineItems.some(line =>
				allowedTaxes.some(tax => tax.id === line.taxConfigId)
			)
			const taxConfigId = selected?.id || (hasLineTreatment ? "" : defaultTax?.id) || ""
			const aggregateSource =
				current.recordOrigin === "historical" && current.evidenceType === "client_ledger_extract"
			return {
				...current,
				priceBasis: current.vatOnLocalSalesRemittance
					? current.priceBasis
					: aggregateSource
						? "inclusive"
						: "exclusive",
				additionalVat: "0.00",
				taxConfigId,
				lineItems: current.lineItems.map(line => ({
					...line,
					vatInclusive: current.vatOnLocalSalesRemittance ? line.vatInclusive : aggregateSource,
					taxConfigId: allowedTaxes.some(tax => tax.id === line.taxConfigId)
						? line.taxConfigId
						: taxConfigId,
				})),
			}
		})
	}, [
		sellerIsNonVat,
		setupOptions.taxes,
		isHistoricalRecord,
		formState.benefitMode,
		localSalesRemittance,
	])
	// A VAT-registered seller's line starts with ordinary VAT:
	// the company's default VAT code, else its 12% VAT code. A line keeps any tax it
	// already has (its item's, or one the user picked), so exceptions such as a
	// zero-rated sale to a PEZA-registered buyer are chosen per line.
	const defaultVatTaxId = (
		setupOptions.taxes.find(tax => tax.isDefault && tax.taxType === "vatable") ??
		setupOptions.taxes.find(tax => tax.taxType === "vatable" && Number(tax.rate) > 0)
	)?.id
	useEffect(() => {
		if (sellerIsNonVat || isHistoricalRecord || !defaultVatTaxId) return
		setFormState(current => {
			if (current.benefitMode === "recorded" || current.taxConfigId) return current
			if (!current.lineItems.some(line => !line.taxConfigId)) return current
			return {
				...current,
				lineItems: current.lineItems.map(line =>
					line.taxConfigId ? line : { ...line, taxConfigId: defaultVatTaxId }
				),
			}
		})
	}, [sellerIsNonVat, isHistoricalRecord, defaultVatTaxId, formState.lineItems])
	const templateSettingsError =
		templateQuery.isError ||
		(templateQuery.data && !matchingTemplate) ||
		(previewLayoutType !== "vat_invoice" &&
			(layoutTemplateQuery.isError || (layoutTemplateQuery.data && !previewTemplate)))
			? "Unable to load invoice template settings for this company. Please retry."
			: null
	const templateSettingsLoading =
		Boolean(templateCompanyId) &&
		!templateSettingsError &&
		(templateQuery.isLoading ||
			templateQuery.isPending ||
			(previewLayoutType !== "vat_invoice" &&
				(layoutTemplateQuery.isLoading || layoutTemplateQuery.isPending)) ||
			(formMode === "create" && isFormOpen && templateRefreshing) ||
			!previewTemplate)

	useEffect(() => {
		if (!isFormOpen || formMode !== "create" || !templateCompanyId) return
		let cancelled = false
		setTemplateRefreshing(true)
		// Recheck the company setting whenever a draft opens, including changes
		// saved from Invoice Template in another tab while this page stays mounted.
		const refreshes = [refetchTemplate({ cancelRefetch: false })]
		if (previewLayoutType !== "vat_invoice")
			refreshes.push(refetchLayoutTemplate({ cancelRefetch: false }))
		void Promise.all(refreshes).finally(() => {
			if (!cancelled) setTemplateRefreshing(false)
		})
		return () => {
			cancelled = true
		}
	}, [
		isFormOpen,
		formMode,
		templateCompanyId,
		previewLayoutType,
		refetchTemplate,
		refetchLayoutTemplate,
	])
	const createMutation = useCreateSalesInvoiceMutation()
	const updateMutation = useUpdateSalesInvoiceMutation()
	const postMutation = usePostSalesInvoiceMutation()

	useEffect(() => {
		if (isPending || !issuingScope) return
		let cancelled = false
		const controller = new AbortController()
		setSetupOptionsLoading(true)
		setSetupOptionsError(null)
		loadInvoiceSetupOptions(AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]))
			.then(options => {
				if (cancelled) return
				if (branchWorkspace?.branchId)
					options = {
						...options,
						branches: options.branches.filter(
							branch => branch.id === String(branchWorkspace.branchId)
						),
						terminals: options.terminals.filter(
							terminal => terminal.branchId === String(branchWorkspace.branchId)
						),
					}
				setSetupOptions(options)
				setSetupOptionsError(null)
				if (editorActive.current) {
					if (editorMode.current !== "create") return
					// Late setup reads may fill optional locations without replacing typed invoice data.
					setFormState(prev => {
						if (prev.recordOrigin === "historical") return prev
						const terminal = options.terminals.find(
							item => !prev.branchId || item.branchId === prev.branchId
						)
						const branchId = prev.branchId || preferredWorkspaceBranch(options)
						return {
							...prev,
							branchId,
							terminalId:
								prev.terminalId ||
								options.terminals.find(item => item.branchId === branchId)?.id ||
								terminal?.id ||
								"",
						}
					})
					return
				}
				if (setupOptionsInitialized.current) return
				setupOptionsInitialized.current = true
				setFormState(prev => {
					const preferredBranchId = prev.branchId || preferredWorkspaceBranch(options)
					const firstBranch =
						options.branches.find(branch => branch.id === preferredBranchId) ??
						(branchWorkspace ? undefined : options.branches[0])
					const firstTerminal =
						options.terminals.find(terminal => terminal.id === prev.terminalId) ??
						options.terminals.find(terminal => terminal.branchId === preferredBranchId) ??
						options.terminals.find(terminal => terminal.branchId === firstBranch?.id)
					const firstCustomer = options.customers.find(customer => customer.id === prev.customerId)

					return {
						...prev,
						branchId: preferredBranchId || firstBranch?.id || prev.branchId,
						terminalId: firstTerminal?.id || prev.terminalId,
						customerId: firstCustomer?.id || prev.customerId,
						customerName: prev.customerName || firstCustomer?.name || "",
						customerTin: prev.customerTin || firstCustomer?.tin || "",
						customerAddress: prev.customerAddress || firstCustomer?.address || "",
						lineItems: prev.lineItems.map(line => {
							if (line.id.startsWith("ocr-line-") || !line.productServiceId) return line
							const lineItem = options.items.find(item => item.id === line.productServiceId)
							if (!lineItem || !itemMatchesDocumentType(lineItem, prev.documentType)) return line
							return {
								...line,
								taxConfigId: line.taxConfigId || taxConfigIdForItem(lineItem, options.taxes),
							}
						}),
					}
				})
			})
			.catch(error => {
				if (!cancelled)
					setSetupOptionsError(
						error instanceof Error ? error.message : "Failed to load invoice setup options."
					)
			})
			.finally(() => {
				if (!cancelled) setSetupOptionsLoading(false)
			})

		return () => {
			cancelled = true
			controller.abort()
		}
	}, [isPending, issuingScope, workspaceUserId, realtimeRevision, settingsAttempt])

	useEffect(() => {
		if (!previewTemplate) return
		setCompanyName(previewTemplate.sellerRegisteredName)
		setReceiptTemplate({
			templateType: previewTemplate.templateType,
			brandName: previewTemplate.brandName,
			brandSubtitle: previewTemplate.brandSubtitle,
			logoUrl: previewTemplate.logoUrl,
			logoAlt: previewTemplate.logoAlt,
			sellerRegisteredName: previewTemplate.sellerRegisteredName,
			sellerTin: previewTemplate.sellerTin,
			sellerVatRegistrationType: previewTemplate.sellerVatRegistrationType,
			sellerAddress: previewTemplate.sellerAddress,
			documentTitle,
			accentColor: previewTemplate.accentColor,
			footerHtml: previewTemplate.footerHtml,
			showVatBreakdown: previewTemplate.showVatBreakdown,
			showDraftBadge: previewTemplate.showDraftBadge,
			invoiceNumberDigits: previewTemplate.invoiceNumberDigits,
		})
	}, [documentTitle, previewTemplate])

	useEffect(() => {
		let cancelled = false
		if (isPending || !workspaceUserId) return
		const controller = new AbortController()
		setIssuingScopeLoading(true)
		setIssuingScopeError(null)
		fetch("/api/setup/issuing-scope", {
			cache: "no-store",
			signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
		})
			.then(response => {
				if (!response.ok) throw new Error("Unable to load company issuing scope.")
				return response.json()
			})
			.then(
				(
					data: { companyId?: string | null; documentTitle?: string; issuingScope?: string } | null
				) => {
					if (!cancelled) {
						if (typeof data?.companyId !== "string" || !data.companyId.trim()) {
							setIssuingScopeError("Complete Company Profile before creating an invoice.")
							return
						}
						const scope = normalizeIssuingScope(data?.issuingScope)
						setIssuingScope(scope)
						setFormState(prev => {
							const allowed =
								scope === "goods_and_services" ||
								(scope === "services_only" && prev.documentType === "service_invoice") ||
								(scope === "goods_only" && prev.documentType === "sales_invoice")
							const documentType =
								editorMode.current === "edit" || allowed
									? prev.documentType
									: scope === "services_only"
										? "service_invoice"
										: "sales_invoice"
							return {
								...prev,
								documentType,
								companyId: prev.companyId || data.companyId!,
							}
						})
						setDocumentTitle(data?.documentTitle ?? birDocumentTitleForScope(data?.issuingScope))
					}
				}
			)
			.catch(() => {
				if (!cancelled)
					setIssuingScopeError("Unable to load company invoice settings. Please retry.")
			})
			.finally(() => {
				if (!cancelled) setIssuingScopeLoading(false)
			})
		return () => {
			cancelled = true
			controller.abort()
		}
	}, [isPending, workspaceUserId, realtimeRevision, settingsAttempt])

	useEffect(() => {
		fetch("/api/setup/module-records?module=company-profile", { cache: "no-store" })
			.then(response => (response.ok ? response.json() : null))
			.then((data: { records?: Array<{ legalName?: string; tradeName?: string }> } | null) => {
				const profile = data?.records?.[0]
				const name = profile?.legalName || profile?.tradeName
				if (name) setCompanyName(name)
			})
			.catch(() => undefined)
	}, [realtimeRevision])

	useEffect(() => {
		let cancelled = false
		if (isPending || !formState.companyId) return
		if (isHistoricalRecord || workspaceBranchId === null) {
			invoiceSeriesRevision.current++
			invoiceSeriesRequest.current?.abort()
			setInvoiceSeriesLoading(false)
			return
		}
		const controller = new AbortController()
		const documentType = formState.documentType
		const context = `${formState.companyId}:${workspaceBranchId ?? "company"}:${documentType}`
		if (invoiceSeriesContext.current !== context) {
			invoiceSeriesContext.current = context
			setInvoiceSeries(null)
			setInvoiceSeriesSetupMessage(null)
		}
		const revision = ++invoiceSeriesRevision.current
		invoiceSeriesRequest.current = controller
		const current = () => !cancelled && revision === invoiceSeriesRevision.current
		setInvoiceSeriesLoading(true)
		setInvoiceSeriesError(null)
		fetch(`/api/setup/document-series/resolve?documentType=${documentType}`, {
			cache: "no-store",
			signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
		})
			.then(async response => {
				if (response.status === 404 || response.status === 409) {
					const details: unknown = workspaceBranchId
						? await response.json().catch(() => null)
						: null
					if (current()) {
						setInvoiceSeries(null)
						setInvoiceSeriesSetupMessage(
							getApiErrorMessage(
								details,
								response.status === 409
									? `The ${invoiceDocumentLabel(documentType)} numbering range is exhausted. Add a new range to continue.`
									: `No numbering range is saved for ${invoiceDocumentLabel(documentType)}. Configure the series for the invoice type your business has registered.`
							)
						)
					}
					return null
				}
				if (!response.ok) throw new Error("Unable to load invoice numbering. Please retry.")
				const payload: unknown = await response.json()
				if (!payload || typeof payload !== "object" || Array.isArray(payload))
					throw new Error("The invoice numbering response is incomplete. Please retry.")
				return payload as { series?: Partial<InvoiceSeriesPreview> }
			})
			.then((data: { series?: Partial<InvoiceSeriesPreview> } | null) => {
				if (!current()) return
				if (data === null) return
				const series = data?.series
				if (!series) {
					throw new Error("The invoice numbering response is incomplete. Please retry.")
				}
				const normalized = normalizeInvoiceNumbering(
					series,
					formState.companyId,
					documentType,
					workspaceBranchId
				)
				if (normalized) {
					setInvoiceSeries(normalized)
					setInvoiceSeriesSetupMessage(null)
				} else {
					throw new Error("The invoice numbering settings are incomplete. Please retry.")
				}
			})
			.catch(error => {
				if (current())
					setInvoiceSeriesError(
						error instanceof Error
							? error.message
							: "Unable to load invoice numbering. Please retry."
					)
			})
			.finally(() => {
				if (current()) setInvoiceSeriesLoading(false)
			})
		return () => {
			cancelled = true
			controller.abort()
		}
	}, [
		isPending,
		formState.companyId,
		formState.documentType,
		isFormOpen,
		realtimeRevision,
		settingsAttempt,
		numberingAttempt,
		isHistoricalRecord,
		workspaceBranchId,
	])

	function handleNumberingSaved(series: InvoiceNumbering) {
		const normalized = normalizeInvoiceNumbering(
			series,
			formState.companyId,
			formState.documentType,
			workspaceBranchId ?? undefined
		)
		if (!normalized) {
			setNumberingAttempt(value => value + 1)
			return
		}
		// A completed write is newer than any lookup already in flight.
		invoiceSeriesRevision.current++
		invoiceSeriesRequest.current?.abort()
		setInvoiceSeries(normalized)
		setInvoiceSeriesLoading(false)
		setInvoiceSeriesError(null)
		setInvoiceSeriesSetupMessage(null)
		invoiceSeriesContext.current = `${normalized.companyId}:${workspaceBranchId ?? "company"}:${normalized.documentType}`
	}

	useEffect(() => {
		const first = invoicesQuery.data?.[0]
		if (!first || isFormOpen) return
		const next = buildFormFromInvoice(first)
		setFormState(prev => ({
			...prev,
			companyId: next.companyId || prev.companyId,
			branchId: next.branchId || prev.branchId,
			terminalId: next.terminalId || prev.terminalId,
			customerId: next.customerId || prev.customerId,
			customerName: prev.customerName || next.customerName,
			customerTin: prev.customerTin || next.customerTin,
			customerAddress: prev.customerAddress || next.customerAddress,
			productServiceId: next.productServiceId || prev.productServiceId,
			productServiceName: prev.productServiceName || next.productServiceName,
			description: next.description || prev.description,
			unitPrice: next.unitPrice || prev.unitPrice,
		}))
	}, [invoicesQuery.data, isFormOpen])

	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: BRAND_NAME, href: "/accounting" },
		{
			label: "Sales",
			href: "/accounting?category=sales",
		},
		{ label: documentTitle },
	]

	const rawInvoices = (invoicesQuery.data ?? []) as SalesInvoiceRow[]
	const invoices = rawInvoices.filter(invoice => {
		const invoiceDate = invoice.transactionDate ?? ""
		const matchesDateFrom = dateFrom ? invoiceDate >= dateFrom : true
		const matchesDateTo = dateTo ? invoiceDate <= dateTo : true
		const matchesStatus =
			statusFilter === "all"
				? true
				: statusFilter === "submitted"
					? displayInvoiceStatus(invoice) === "submitted"
					: statusFilter === "incomplete_drafts"
						? incompleteDraftFields(invoice).length > 0
						: invoice.status === statusFilter

		return matchesDateFrom && matchesDateTo && matchesStatus
	})
	const invoicePagination = useRecordPagination(
		invoices,
		`${search}|${statusFilter}|${dateFrom}|${dateTo}`
	)
	const reviewScope = JSON.stringify([
		offlineSaveScope,
		search,
		statusFilter,
		dateFrom,
		dateTo,
		invoicePagination.page,
		invoicePagination.pageSize,
	])
	useEffect(() => setReviewSelection(null), [reviewScope])
	useEffect(() => {
		if (reviewSelection && reviewSelection.id !== null) reviewPanelRef.current?.focus()
		if (reviewSelection?.closingId === undefined) return
		const timeout = window.setTimeout(() => {
			setReviewSelection(current =>
				current === reviewSelection ? { scope: current.scope, id: null } : current
			)
		}, 350)
		return () => window.clearTimeout(timeout)
	}, [reviewSelection])
	const sendBuyer = useMutation({
		...orpc.einvoiceFunctional.sendToBuyer.mutationOptions(),
		retry: false,
		// A connection change must fail this explicit send, never pause it for replay.
		networkMode: "always",
	})
	const createBuyerLink = useMutation({
		...orpc.einvoiceFunctional.createBuyerLink.mutationOptions(),
		retry: false,
		networkMode: "always",
	})
	const deliveryHistory = useQuery({
		...orpc.einvoiceFunctional.buyerDeliveryHistory.queryOptions({
			input: { id: deliveryHistoryInvoice?.id ?? 0 },
		}),
		enabled: !isPending && deliveryHistoryInvoice !== null,
		retry: false,
		staleTime: 0,
		refetchOnWindowFocus: false,
	})
	const deliveryHistoryMode = deliveryHistoryInvoice?.mode
	const visibleDeliveryEvents = deliveryHistory.data?.filter(event => {
		if (!deliveryHistoryMode) return true
		if (deliveryHistoryMode === "email")
			return (
				event.channel === "smtp" ||
				event.channel === "provider" ||
				event.channel === "unknown" ||
				event.channel === "email-link"
			)
		return event.channel === (deliveryHistoryMode === "legacy" ? "link-or-qr" : deliveryHistoryMode)
	})
	const shareCreationEvents = visibleDeliveryEvents?.filter(event => event.status === "created")
	const historyShareIds = shareCreationEvents
		?.filter(event => event.canReveal)
		.map(event => event.id)
		.join(",")
	const revealHistoryShare =
		deliveryHistoryInvoice &&
		historyShareIds &&
		deliveryHistory.isSuccess &&
		(deliveryHistoryMode === "link" || deliveryHistoryMode === "qr")
			? () =>
					findActiveBuyerShare(deliveryHistory.data, deliveryHistoryMode, shareId =>
						orpc.einvoiceFunctional.getBuyerShare.call({ id: deliveryHistoryInvoice.id, shareId })
					)
			: undefined
	const historyShareInvoice = rawInvoices.find(invoice => invoice.id === deliveryHistoryInvoice?.id)
	const canManageHistoryShare = Boolean(
		workspaceUserId && historyShareInvoice && canShareBuyerInvoice(historyShareInvoice)
	)
	const deliveryActivityEvents = visibleDeliveryEvents?.filter(event => event.status !== "created")
	const firstRecordedShareOpen =
		(deliveryHistoryMode === "link" || deliveryHistoryMode === "qr") &&
		(!shareCreationEvents?.length ||
			shareCreationEvents.some(event => event.firstOpenedAt === undefined))
			? deliveryActivityEvents?.find(event => event.status === "accessed" && event.firstOpenedAt)
					?.firstOpenedAt
			: undefined

	const isInvoiceDataLoading = invoicesQuery.isLoading
	const showInvoiceLoader =
		isInvoiceDataLoading && !search.trim() && statusFilter === "all" && !isFormOpen
	const invoiceListUnavailable = invoicesQuery.isError && invoicesQuery.data === undefined
	const invoiceListApiMessage = invoiceReadApiMessage(invoicesQuery.error)
	const invoiceServerUpgradeRequired =
		invoicesQuery.isError &&
		Boolean(invoiceListApiMessage?.includes("The database is missing required application setup."))
	const canReviewInvoices =
		!invoicesQuery.isError &&
		!invoicesQuery.isPlaceholderData &&
		!isInvoiceDataLoading &&
		!branchWorkspace?.isSwitching &&
		!branchWorkspace?.isStale
	const reviewIsExplicit = reviewSelection?.scope === reviewScope
	const defaultReview = !search && statusFilter === "all" && !dateFrom && !dateTo && !linkedInvoice
	const reviewInvoice = !canReviewInvoices
		? undefined
		: reviewIsExplicit
			? invoicePagination.pageItems.find(invoice => invoice.id === reviewSelection.id)
			: defaultReview
				? invoicePagination.pageItems[0]
				: undefined
	// Keep the closing card only long enough to animate its exit in the same register scope.
	const reviewPanelInvoice =
		reviewInvoice ??
		(canReviewInvoices && reviewIsExplicit && reviewSelection.closingId !== undefined
			? invoicePagination.pageItems.find(invoice => invoice.id === reviewSelection.closingId)
			: undefined)
	const extraColumnClass = showAdditionalColumns ? "" : "hidden"
	const invoiceColumnCount = showAdditionalColumns ? 11 : 8
	function selectInvoiceReview(invoiceId: number, trigger: HTMLButtonElement | null) {
		reviewTriggerRef.current = trigger
		setReviewSelection({ scope: reviewScope, id: invoiceId })
	}
	function closeInvoiceReview(invoiceId: number) {
		const animate = window.matchMedia?.("(prefers-reduced-motion: no-preference)").matches
		setReviewSelection({ scope: reviewScope, id: null, closingId: animate ? invoiceId : undefined })
		const trigger = reviewTriggerRef.current
		if (trigger?.isConnected) trigger.focus()
		else document.getElementById(`review-invoice-${invoiceId}`)?.focus()
	}
	function registerCustomerName(invoice: SalesInvoiceRow) {
		return (
			(invoice.recordOrigin === "historical" ? invoice.sourceCustomerName : null) ??
			lookupById(setupOptions.customers, invoice.customerId)?.name ??
			(invoice.customerId ? `Customer #${invoice.customerId}` : "No buyer name")
		)
	}
	const selectedCustomer = lookupById(setupOptions.customers, formState.customerId)
	const selectableCustomers = setupOptions.customers.filter(
		customer =>
			customer.status === "Active" &&
			customer.arStatus !== "Blocked" &&
			!isAutomaticWalkIn(customer.name)
	)
	const selectedBranch = lookupById(setupOptions.branches, formState.branchId)
	const activeWorkspaceBranch = branchWorkspace?.branches?.find(
		branch => branch.id === branchWorkspace.branchId
	)
	const selectedTerminal = lookupById(setupOptions.terminals, formState.terminalId)
	const usesCurrentDraftBranchIdentity =
		!isSourceDatedRecord &&
		(formMode === "create" ||
			(editingSourceInvoice?.status === "draft" && editingSourceInvoice.postingStatus !== "posted"))
	const workspaceIssuingBranchLabel =
		branchWorkspace?.branchId === null && usesCurrentDraftBranchIdentity
			? "All branches (reporting only)"
			: selectedBranch
				? `${selectedBranch.seriesCode || selectedBranch.code} · ${selectedBranch.name}`
				: activeWorkspaceBranch && formState.branchId === String(branchWorkspace?.branchId)
					? `${activeWorkspaceBranch.code} · ${activeWorkspaceBranch.name}`
					: formState.branchId
						? `Recorded branch ${formState.branchId}`
						: branchWorkspace?.branchId === null
							? "All branches (reporting only)"
							: "Loading active branch workspace…"
	// The active branch issues the invoice; show a branch only when it is missing or differs.
	const showIssuingBranch =
		!branchWorkspace ||
		branchWorkspace.branchId === null ||
		Boolean(formState.branchId && formState.branchId !== String(branchWorkspace.branchId))
	const selectedBranchIsHeadOffice =
		(activeWorkspaceBranch?.isHeadOffice === true &&
			String(activeWorkspaceBranch.id) === formState.branchId) ||
		selectedBranch?.seriesCode === "000" ||
		selectedBranch?.code === "000" ||
		selectedBranch?.code === "00000"
	const usesBranchSeries = typeof workspaceBranchId === "number" && !selectedBranchIsHeadOffice
	const registeredBranchAddress = selectedBranch?.address.trim() || ""
	const registeredBranchSuffix = selectedBranch?.tinBranchSuffix.trim() || ""
	const previewBranchSuffix = /^\d{3,5}$/.test(registeredBranchSuffix)
		? registeredBranchSuffix.padStart(5, "0")
		: ""
	const draftBranchIdentityLoading =
		Boolean(branchWorkspace?.branchId) && usesCurrentDraftBranchIdentity && setupOptionsLoading
	const draftBranchIdentityError =
		branchWorkspace && usesCurrentDraftBranchIdentity && branchWorkspace.branchId === null
			? "Choose a branch in Branch workspace. All branches is a reporting view and cannot issue an invoice."
			: branchWorkspace &&
				  usesCurrentDraftBranchIdentity &&
				  !setupOptionsLoading &&
				  !formState.branchId
				? "This draft has no issuing branch. Reopen it from the correct Branch workspace before saving."
				: usesCurrentDraftBranchIdentity &&
					  !setupOptionsLoading &&
					  !setupOptionsError &&
					  formState.branchId &&
					  !selectedBranch
					? "This invoice's issuing branch is no longer available. Choose an active issuing branch before saving."
					: usesCurrentDraftBranchIdentity &&
						  selectedBranch &&
						  !selectedBranchIsHeadOffice &&
						  (!registeredBranchAddress || !previewBranchSuffix)
						? "Complete this issuing branch's registered address and TIN branch suffix in Branch settings before saving."
						: null
	const firstEditorLine = formState.lineItems[0] ?? createSalesInvoiceEditorLine()
	const selectedTax = invoiceTaxOptions.find(
		tax => tax.id === (formState.taxConfigId || firstEditorLine.taxConfigId)
	)
	const lineTaxTreatments = [
		...new Set(
			formState.lineItems
				.map(
					line =>
						invoiceTaxOptions.find(tax => tax.id === (formState.taxConfigId || line.taxConfigId))
							?.taxType
				)
				.filter(Boolean)
		),
	]
	const hasMixedLineTreatments = lineTaxTreatments.length > 1
	const draftTaxTreatment = hasMixedLineTreatments ? "mixed" : selectedTax?.taxType
	const buyerOptional = !isHistoricalRecord && formState.salesType !== "credit"
	const effectiveCustomerName = formState.customerName.trim() || selectedCustomer?.name || ""
	const effectiveCustomerTin = formState.customerTin.trim() || selectedCustomer?.tin || ""
	const effectiveCustomerAddress =
		formState.customerAddress.trim() || selectedCustomer?.address || ""
	const visibleEditorLines = formState.lineItems.filter(isVisibleSalesInvoiceLine)
	const effectiveItemName =
		visibleEditorLines.find(line => line.productServiceName.trim())?.productServiceName.trim() ||
		formState.productServiceName.trim() ||
		""
	const effectiveItemDescription =
		visibleEditorLines.find(line => line.description.trim())?.description.trim() ||
		formState.description.trim() ||
		effectiveItemName
	const branchTerminals = setupOptions.terminals.filter(
		terminal => !formState.branchId || terminal.branchId === formState.branchId
	)
	const isRecordedBenefitMode = formState.benefitMode === "recorded"
	const completeGroupBeneficiaries = formState.groupBeneficiaries.filter(
		row => row.classification && row.name.trim() && row.idNo.trim()
	)
	const incompleteGroupBeneficiary = formState.groupBeneficiaries.some(row => {
		const started = Boolean(
			row.classification ||
			row.name.trim() ||
			row.idNo.trim() ||
			row.signature.trim() ||
			row.exclusiveShare.trim()
		)
		return started && !(row.classification && row.name.trim() && row.idNo.trim())
	})
	const groupBenefitReady =
		completeGroupBeneficiaries.length > 0 &&
		Number(formState.groupHeadCount) >= completeGroupBeneficiaries.length &&
		!incompleteGroupBeneficiary
	const singleBeneficiaryReady = Boolean(
		formState.beneficiaryIdType && formState.beneficiaryIdNo.trim()
	)
	const benefitCategoryCodes = [
		...new Set(
			formState.lineItems.flatMap(line =>
				line.excludeFromStatutoryBenefit
					? []
					: (setupOptions.items.find(item => item.id === line.productServiceId)
							?.statutoryDiscountClassification?.categoryCodes ?? [])
			)
		),
	]
	const benefitVerification = statutoryBenefitVerificationPayload(
		formState.statutoryBenefitVerification,
		formState.beneficiaryIdType,
		benefitCategoryCodes
	)
	const editorTotals = calculateInvoiceEditorTotals(
		// An untouched line has no quantity or price yet. Totals stay at zero so the
		// draft preview can show the invoice number without inventing a product row.
		formState.lineItems.map(line =>
			line.quantity.trim() || line.unitPrice.trim()
				? line
				: { ...line, quantity: "1", unitPrice: "0.00" }
		),
		{
			scPwdDiscount: formState.scPwdDiscount,
			withholdingTax: formState.withholdingTax,
			additionalVat: formState.additionalVat,
		},
		invoiceTaxOptions,
		sellerIsNonVat || isHistoricalRecord ? 0 : 0.12,
		{
			taxConfigId: formState.taxConfigId,
			priceBasis: formState.priceBasis,
			sellerIsNonVat,
			historicalRecord: isHistoricalRecord,
			statutoryDiscountEligible: false,
			statutoryBenefits:
				formState.benefitMode === "apply" && !groupBenefitReady
					? {
							stateInput: {
								beneficiaryType: formState.beneficiaryIdType || null,
								beneficiaryIdNo: formState.beneficiaryIdNo.trim() || null,
								transactionDate: formState.transactionDate,
								verification: benefitVerification,
							},
							items: setupOptions.items,
						}
					: undefined,
			recordedVatAmounts: Object.fromEntries(
				formState.lineItems.map(line => [line.id, line.recordedVatAmount ?? ""])
			),
		}
	)
	const effectiveLineTaxTypes = formState.lineItems.map((line, index): InvoiceLineTaxType => {
		if (isRecordedBenefitMode)
			return confirmedInvoiceLineTaxType(
				formState.recordedBenefitInvoice?.lineItems[index]?.taxType
			)
		const calculated = editorTotals.lines[index]
		const selected = invoiceTaxOptions.find(
			tax => tax.id === (formState.taxConfigId || line.taxConfigId)
		)
		return selected || calculated?.benefit ? confirmedInvoiceLineTaxType(calculated?.taxType) : null
	})
	const draftStatutoryDiscountBreakdown: StatutoryDiscountBreakdownRow[] | undefined =
		isRecordedBenefitMode
			? (formState.recordedBenefitInvoice?.statutoryDiscountBreakdown ?? undefined)
			: formState.benefitMode === "apply" && !isHistoricalRecord && editorTotals.isComplete
				? editorTotals.lines.flatMap((line, index) =>
						line.benefit
							? [
									{
										lineNo: index + 1,
										description: formState.lineItems[index]?.description.trim() || "Invoice line",
										...line.benefit,
										policyCode: editorTotals.benefitDecisions[index]?.policyCode,
										policyVersion: editorTotals.benefitDecisions[index]?.policyVersion,
										categoryCodes: editorTotals.benefitDecisions[index]?.categoryCodes,
										beneficiaryType: editorTotals.benefitDecisions[index]?.beneficiaryType,
										capEligibleAmount: editorTotals.benefitDecisions[index]?.capEligibleAmount,
										lpgKilograms: editorTotals.benefitDecisions[index]?.lpgKilograms,
										keroseneLitres: editorTotals.benefitDecisions[index]?.keroseneLitres,
									},
								]
							: []
					)
				: undefined
	const requestedBenefitPolicies = [
		...new Set(
			editorTotals.benefitDecisions.flatMap(decision =>
				decision.policyCode ? [decision.policyCode] : []
			)
		),
	]
	const quantityValue = Math.max(parseMoney(firstEditorLine.quantity), 0)
	const unitPriceValue = Math.max(parseMoney(firstEditorLine.unitPrice), 0)
	const grossPreviewAmount = parseMoney(editorTotals.totalSalesVatInclusive)
	const discountPreviewAmount = parseMoney(editorTotals.lineDiscount)
	const netPreviewAmount = parseMoney(editorTotals.netAmount)
	const outputVatPreviewAmount = parseMoney(editorTotals.vatAmount)
	const vatablePreviewAmount = parseMoney(editorTotals.vatableSales)
	const matchingInvoiceSeries =
		invoiceSeries?.companyId === formState.companyId &&
		invoiceSeries.documentType === formState.documentType &&
		(workspaceBranchId === undefined || invoiceSeries.branchId === workspaceBranchId)
			? invoiceSeries
			: null
	const terminalSeriesMatches =
		(selectedTerminal?.seriesDocumentType === formState.documentType ||
			selectedTerminal?.seriesDocumentType === "invoice") &&
		(!matchingInvoiceSeries ||
			(selectedTerminal?.seriesPrefix === matchingInvoiceSeries.prefix &&
				selectedTerminal.seriesStartNo === matchingInvoiceSeries.startNo &&
				selectedTerminal.seriesEndNo === matchingInvoiceSeries.endNo))
	const terminalAtpNo = terminalSeriesMatches ? selectedTerminal?.seriesAtpNo || "" : ""
	const terminalPtuNo =
		(terminalSeriesMatches ? selectedTerminal?.seriesPtuNo : "") ||
		selectedTerminal?.permitToUseNo ||
		""
	// A returned blank is authoritative. Only older responses that omit metadata
	// may use matching terminal references; a terminal PTU never borrows a series date.
	const previewAtpNo =
		matchingInvoiceSeries?.atpNo !== undefined ? matchingInvoiceSeries.atpNo || "" : terminalAtpNo
	const previewPtuNo =
		matchingInvoiceSeries?.ptuNo !== undefined ? matchingInvoiceSeries.ptuNo || "" : terminalPtuNo
	const previewPtuDate = matchingInvoiceSeries?.ptuNo ? matchingInvoiceSeries.dateIssued || "" : ""
	const previewSeriesPrefix =
		typeof workspaceBranchId === "number" ? (matchingInvoiceSeries?.prefix ?? "") : ""
	const previewSeriesNextNo = matchingInvoiceSeries?.nextNo ?? null
	const invoiceNumberDigits =
		formMode === "edit" && formState.invoiceNo
			? Math.max(6, formState.invoiceNo.length)
			: normalizeInvoiceNumberDigits(matchingTemplate?.invoiceNumberDigits)
	const invoiceNumberLengthError =
		!isHistoricalRecord &&
		formMode === "create" &&
		matchingTemplate &&
		!templateSettingsLoading &&
		!templateSettingsError &&
		previewSeriesNextNo !== null &&
		String(previewSeriesNextNo).length > invoiceNumberDigits
			? `The next invoice number needs more than ${invoiceNumberDigits} digits. Increase the invoice number digits in Invoice Template before saving.`
			: null
	const approvedSeriesPreview = matchingInvoiceSeries
		? formMode === "create" && (templateSettingsLoading || templateSettingsError)
			? "Waiting for invoice template"
			: `${previewSeriesPrefix}${formatInvoiceSeriesPreview(matchingInvoiceSeries.startNo, invoiceNumberDigits)} to ${previewSeriesPrefix}${formatInvoiceSeriesPreview(matchingInvoiceSeries.endNo, invoiceNumberDigits)}`
		: "-"
	const calculatedTreatments = [
		...new Set(
			editorTotals.lines
				.filter(line => line.isComplete)
				.map(line => line.taxType)
				.filter(Boolean)
		),
	]
	const foodInvoiceLines = formState.lineItems.filter(line => {
		const item = setupOptions.items.find(option => option.id === line.productServiceId)
		return item?.isFood === true
	})
	const hasFoodLine = foodInvoiceLines.length > 0
	const groupPreview = (() => {
		if (!hasFoodLine || !formState.groupBeneficiaries.length) return null
		const inclusive = foodInvoiceLines.reduce(
			(sum, line) => sum + Number(line.quantity || 0) * Number(line.unitPrice || 0),
			0
		)
		const ordinary = foodInvoiceLines.reduce(
			(sum, line) => sum + Number(line.discountAmount || 0),
			0
		)
		const allocated = allocateGroupStatutoryDiscount({
			grossVatInclusive: Math.max(inclusive - ordinary, 0),
			vatRate: sellerIsNonVat ? 0 : 0.12,
			headCount: Number(formState.groupHeadCount),
			mode: formState.groupDiscountMode,
			ordinaryDiscount: ordinary,
			beneficiaries: formState.groupBeneficiaries.flatMap(row =>
				row.classification
					? [
							{
								classification: row.classification,
								name: row.name,
								idNo: row.idNo,
								signature: row.signature,
								exclusiveShare:
									formState.groupDiscountMode === "exclusive_items" && row.exclusiveShare.trim()
										? Number(row.exclusiveShare)
										: undefined,
							},
						]
					: []
			),
		})
		return allocated
	})()
	const groupAllocation =
		groupPreview && "allocation" in groupPreview ? groupPreview.allocation : null
	const groupFigures =
		groupAllocation && editorTotals.isComplete
			? groupInvoiceFigures(
					groupAllocation,
					Math.max(
						foodInvoiceLines.reduce(
							(sum, line) => sum + Number(line.quantity || 0) * Number(line.unitPrice || 0),
							0
						),
						0
					)
				)
			: null
	const groupInvoice = groupFigures && !("error" in groupFigures) ? groupFigures : null
	const recordedWithholdingInvoice = isRecordedBenefitMode ? formState.recordedBenefitInvoice : null
	const allocationSupported =
		!isHistoricalRecord &&
		!sellerIsNonVat &&
		!groupAllocation &&
		!recordedWithholdingInvoice?.groupDiscountAllocation
	const withholdingLines = !allocationSupported
		? []
		: recordedWithholdingInvoice
			? recordedWithholdingInvoice.lineItems.map(line => {
					const recorded = recordedWithholdingInvoice.statutoryDiscountBreakdown?.find(
						row => row.lineNo === line.lineNo
					)?.revenueAmount
					const net = parseInvoiceMoneyCents(line.netAmount)
					const vat = line.vatInclusive ? parseInvoiceMoneyCents(line.vatAmount) : 0n
					return {
						taxType: line.taxType,
						revenueAmount:
							recorded ?? (net === null || vat === null ? "" : invoiceMoney(net - vat)),
					}
				})
			: editorTotals.lines.flatMap((line, index) =>
					isEnteredSalesInvoiceLine(formState.lineItems[index]!)
						? [{ taxType: effectiveLineTaxTypes[index], revenueAmount: line.revenueAmount }]
						: []
				)
	const withholdingAllocation = resolveInvoiceWithholdingAllocation(
		formState.withholdingTax,
		withholdingLines,
		formState.withholdingTaxAllocation
	)
	const hasEnteredWithholdingAllocation = Object.values(formState.withholdingTaxAllocation).some(
		value => Boolean(value?.trim())
	)
	const localSalesBuyerRequired =
		localSalesRemittance !== null && localSalesRemittance !== "seller_b2c"
	const localSalesBuyerReady = !localSalesBuyerRequired || Boolean(selectedCustomer?.tin?.trim())
	let localSalesPreviewInput: Parameters<typeof useInvoiceLocalSalesPreview>[0] = null
	if (
		isFormOpen &&
		!isPending &&
		deviceOnline &&
		setupOptions.rbeTaxRegime &&
		localSalesRemittance &&
		localSalesBuyerReady &&
		editorTotals.isComplete &&
		!withholdingAllocation.error
	) {
		try {
			localSalesPreviewInput = buildPayload(
				selectedCustomer ? Number(selectedCustomer.id) : undefined
			)
		} catch {
			// The ordinary form checks and the save action explain incomplete fields.
		}
	}
	const localSalesPreview = useInvoiceLocalSalesPreview(localSalesPreviewInput)
	const localSalesTotals = localSalesPreview.data?.vatOnLocalSales ?? undefined

	if (isPending) {
		return (
			<PsmsModulePage
				title={documentTitle}
				description={invoiceDescription.replaceAll("invoice", documentTitle.toLowerCase())}
				breadcrumbs={breadcrumbs}
			>
				<InvoiceLogoLoader />
				<div aria-hidden="true">
					<ModuleLoadingSkeleton />
				</div>
			</PsmsModulePage>
		)
	}

	if (!offlineInvoiceContext && !canAccessAnyCapability(currentRole, ["sales.invoice_receipt"])) {
		return (
			<PsmsModulePage
				title={documentTitle}
				description={invoiceDescription.replaceAll("invoice", documentTitle.toLowerCase())}
				breadcrumbs={breadcrumbs}
			>
				<div className="bg-card text-muted-foreground rounded-lg border p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}

	const draftReceiptData: ReceiptPreviewData =
		isRecordedBenefitMode && formState.recordedBenefitInvoice
			? buildInvoicePreviewFromInvoice(formState.recordedBenefitInvoice)
			: {
					documentNo: isHistoricalRecord ? formState.invoiceNo : "",
					offlineReference:
						formMode === "edit"
							? rawInvoices.find(invoice => invoice.id === editingId)?.offlineReference
							: undefined,
					offlineCreatedAt:
						formMode === "edit"
							? rawInvoices.find(invoice => invoice.id === editingId)?.offlineCreatedAt
							: undefined,
					documentLabel: invoiceDocumentLabel(formState.documentType),
					companyId: formState.companyId,
					sellerRegisteredName: receiptTemplate.sellerRegisteredName,
					sellerTradeName: receiptTemplate.brandName,
					sellerTin: receiptTemplate.sellerTin,
					sellerVatRegistrationType: receiptTemplate.sellerVatRegistrationType,
					vatOnLocalSales: localSalesTotals,
					taxTreatment: groupInvoice
						? Number(groupInvoice.vatableSales) > 0 && Number(groupInvoice.vatExemptSales) > 0
							? "mixed"
							: Number(groupInvoice.vatExemptSales) > 0
								? "vat_exempt"
								: draftTaxTreatment
						: formState.benefitMode === "apply" && editorTotals.lines.some(line => line.benefit)
							? calculatedTreatments.length > 1
								? "mixed"
								: (calculatedTreatments[0] ?? draftTaxTreatment)
							: draftTaxTreatment,
					vatAndPercentageTaxExempt: isVatAndPercentageTaxExemptSale({
						sellerVatRegistrationType: receiptTemplate.sellerVatRegistrationType,
						lines: formState.lineItems.map((line, index) => ({
							taxType: invoiceTaxOptions.find(
								tax => tax.id === (formState.taxConfigId || line.taxConfigId)
							)?.taxType,
							vatAmount: editorTotals.lines[index]?.vatAmount,
						})),
						vatableSales: editorTotals.vatableSales,
						vatAmount: editorTotals.vatAmount,
						zeroRatedSales: editorTotals.vatZeroRatedSales,
					}),
					sellerAddress: receiptTemplate.sellerAddress || selectedBranch?.address || "",
					sellerBranchCode:
						selectedBranch?.tinBranchSuffix ||
						(/^\d{5}$/.test(selectedBranch?.code ?? "") ? selectedBranch?.code : "") ||
						(selectedBranch?.seriesCode ? selectedBranch.seriesCode.padStart(5, "0") : "00000"),
					groupDiscountAllocation: groupAllocation,
					sellerSoftwareVersion: selectedTerminal?.softwareVersion || "",
					branchId: formState.branchId,
					branchName: selectedBranch?.name || "",
					branchAddress: selectedBranch?.address || "",
					terminalId: formState.terminalId,
					terminalCode: selectedTerminal?.terminalCode || "",
					min: selectedTerminal?.machineIdentificationNo || "",
					serialNo: selectedTerminal?.serialNo || "",
					atpNo: previewAtpNo,
					atpIssuedAt: matchingInvoiceSeries?.atpNo ? matchingInvoiceSeries.atpIssuedAt || "" : "",
					looseLeafPermitNo: matchingInvoiceSeries?.looseLeafPermitNo || "",
					looseLeafPermitIssuedAt: matchingInvoiceSeries?.looseLeafPermitNo
						? matchingInvoiceSeries.looseLeafPermitIssuedAt || ""
						: "",
					ptuNo: previewPtuNo,
					dateIssued: previewPtuDate,
					approvedInclusiveSeries: approvedSeriesPreview,
					customerName: effectiveCustomerName,
					customerTin: effectiveCustomerTin,
					customerAddress: effectiveCustomerAddress,
					businessStyle: formState.businessStyle,
					terms: formState.terms,
					oscaPwdIdNo: formState.oscaPwdIdNo,
					beneficiaryIdType: formState.beneficiaryIdType || null,
					beneficiaryIdNo: formState.beneficiaryIdNo.trim() || null,
					statutoryDiscountBreakdown: draftStatutoryDiscountBreakdown,
					cardholderSignature: formState.cardholderSignature,
					transactionDate: formState.transactionDate,
					dueDate: formState.dueDate,
					salesType: formState.salesType,
					paymentRecorded: false,
					amountPaid: 0,
					lineItems: formState.lineItems.flatMap((line, index) =>
						isVisibleSalesInvoiceLine(line)
							? [
									{
										taxType: effectiveLineTaxTypes[index] ?? null,
										unit: line.unit.trim(),
										description: line.description.trim() || line.productServiceName.trim(),
										quantity: Math.max(parseMoney(line.quantity), 0),
										unitPrice: Math.max(parseMoney(line.unitPrice), 0),
										amount: parseMoney(
											localSalesRemittance
												? localSalesPreview.data?.lines[index]?.netAmount
												: editorTotals.lines[index]?.netAmount
										),
										discountAmount: parseMoney(editorTotals.lines[index]?.discountAmount),
										vatAmount: parseMoney(
											localSalesRemittance
												? localSalesPreview.data?.lines[index]?.vatAmount
												: editorTotals.lines[index]?.vatAmount
										),
										localSalesVatAmount: localSalesPreview.data?.lines[index]?.localSalesVatAmount,
										vatInclusive: formState.priceBasis === "inclusive",
										calculationComplete: localSalesRemittance
											? !!localSalesPreview.data?.lines[index]
											: editorTotals.lines[index]?.isComplete === true,
									},
								]
							: []
					),
					description: effectiveItemDescription,
					quantity: quantityValue,
					unitPrice: unitPriceValue,
					grossAmount: grossPreviewAmount,
					discountAmount: discountPreviewAmount,
					vatableSales: groupInvoice ? Number(groupInvoice.vatableSales) : vatablePreviewAmount,
					vatExemptSales: parseMoney(
						localSalesPreview.data?.vatExemptAmount ??
							groupInvoice?.vatExemptSales ??
							editorTotals.vatExemptSales
					),
					nonVatSales: parseMoney(editorTotals.nonVatSales),
					exemptSales: parseMoney(editorTotals.exemptSales),
					vatZeroRatedSales: parseMoney(
						localSalesPreview.data?.zeroRatedAmount ?? editorTotals.vatZeroRatedSales
					),
					outputVat: groupInvoice ? Number(groupInvoice.outputVat) : outputVatPreviewAmount,
					netAmount: groupInvoice ? Number(groupInvoice.totalDue) : netPreviewAmount,
					scPwdDiscount: groupInvoice
						? Number(groupInvoice.statutoryDiscount)
						: parseMoney(editorTotals.scPwdDiscount),
					withholdingTax: parseMoney(editorTotals.withholdingTax),
					additionalVat: parseMoney(editorTotals.additionalVat),
					totalAmountDue: groupInvoice
						? Number(groupInvoice.totalDue)
						: parseMoney(editorTotals.totalAmountDue),
					calculationComplete: localSalesRemittance
						? !!localSalesTotals
						: groupInvoice
							? true
							: editorTotals.isComplete,
					calculationErrors: editorTotals.errors,
					totalSalesVatInclusive: groupInvoice
						? Number(groupInvoice.gross)
						: parseMoney(editorTotals.totalSalesVatInclusive),
					lessVat: groupInvoice ? Number(groupInvoice.lessVat) : parseMoney(editorTotals.lessVat),
					amountNetOfVat: groupInvoice
						? Number(groupInvoice.amountNetOfVat)
						: parseMoney(editorTotals.amountNetOfVat),
					discountBase: groupInvoice
						? Number(groupInvoice.statutoryDiscount)
						: parseMoney(editorTotals.discountBase),
					statutoryDiscountAmount: groupInvoice
						? Number(groupInvoice.statutoryDiscount)
						: parseMoney(editorTotals.scPwdDiscount),
				}
	const draftReceiptPreview: ReceiptPreviewData = {
		...(usesCurrentDraftBranchIdentity
			? {
					...draftReceiptData,
					isElectronicInvoice: true,
					softwareIdentity: PRODUCT_IDENTITY,
					sellerSoftwareVersion: PRODUCT_VERSION_LABEL,
					sellerRegisteredName: receiptTemplate.sellerRegisteredName,
					sellerTradeName: receiptTemplate.brandName,
					sellerTin: registeredSellerTin(
						receiptTemplate.sellerTin,
						previewBranchSuffix || (!selectedBranch || selectedBranchIsHeadOffice ? "00000" : "")
					),
					sellerAddress:
						registeredBranchAddress ||
						(!selectedBranch || selectedBranchIsHeadOffice ? receiptTemplate.sellerAddress : ""),
					sellerBranchCode:
						previewBranchSuffix || (!selectedBranch || selectedBranchIsHeadOffice ? "00000" : ""),
					branchId: formState.branchId,
					branchName: selectedBranch?.name || "",
					branchAddress: registeredBranchAddress,
				}
			: draftReceiptData),
		...(!isHistoricalRecord ? { isDraft: true, documentStatus: "draft" as const } : {}),
	}
	const invoiceSettingsError =
		issuingScopeError ||
		setupOptionsError ||
		draftBranchIdentityError ||
		(!isHistoricalRecord
			? templateSettingsError || (formMode === "create" ? invoiceSeriesError : null)
			: null)
	const invoiceSettingsLoading =
		issuingScopeLoading || setupOptionsLoading || (!isHistoricalRecord && templateSettingsLoading)
	const needsInvoiceSeries = !isHistoricalRecord && formMode === "create" && !matchingInvoiceSeries
	const invoiceSettingsBlocked =
		invoiceSettingsLoading ||
		Boolean(invoiceSettingsError) ||
		Boolean(invoiceNumberLengthError) ||
		!issuingScope ||
		!formState.companyId ||
		(!isHistoricalRecord && formMode === "create" && (invoiceSeriesLoading || needsInvoiceSeries))

	function openCreateDialog() {
		setOpenCustomerPicker(false)
		setFormMode("create")
		setEditingId(null)
		setFormError(null)
		const preferredBranchId = preferredWorkspaceBranch(setupOptions)
		const firstBranch =
			setupOptions.branches.find(branch => branch.id === preferredBranchId) ??
			(branchWorkspace ? undefined : setupOptions.branches[0])
		const firstTerminal =
			setupOptions.terminals.find(terminal => terminal.branchId === firstBranch?.id) ?? null
		const documentType = allowedDocumentTypes.some(
			option => option.value === formState.documentType
		)
			? formState.documentType
			: issuingScope === "services_only"
				? "service_invoice"
				: "sales_invoice"
		setFormState(prev => ({
			...prev,
			recordOrigin: "system_issued",
			salesChannel: "physical",
			vatOnLocalSalesRemittance: null,
			sourceReference: "",
			evidenceType: "client_ledger_extract",
			historicalSellerVatRegistrationType: "",
			documentType,
			invoiceNo: "",
			branchId: branchWorkspace ? preferredBranchId : firstBranch?.id || prev.branchId,
			terminalId: firstTerminal?.id || "",
			customerId: "",
			customerName: "",
			customerTin: "",
			customerAddress: "",
			buyerEmail: "",
			sendToBuyerOnPost: false,
			groupHeadCount: "",
			groupDiscountMode: "per_person",
			groupBeneficiaries: [],
			reservedOfficialNumber: "",
			offlineDeviceId: "",
			offlineBranchCode: "",
			businessStyle: "",
			productServiceId: "",
			productServiceName: "",
			transactionDate: philippineDatePreview(),
			dueDate: "",
			terms: "Cash",
			beneficiaryIdType: "",
			beneficiaryIdNo: "",
			discountEnabled: false,
			benefitMode: "none",
			statutoryBenefitVerification: emptyStatutoryBenefitVerification(),
			ordinaryBenefitInputsReviewed: false,
			recordedBenefitInvoice: null,
			discountCardName: "",
			discountCardNumber: "",
			discountCardAddress: "",
			oscaPwdIdNo: "",
			cardholderSignature: "",
			scPwdDiscount: "0.00",
			withholdingTax: "0.00",
			withholdingTaxAllocation: {},
			additionalVat: "0.00",
			lineItems: [createSalesInvoiceEditorLine()],
			taxConfigId: sellerIsNonVat
				? invoiceTaxOptions.find(tax => tax.taxType === "non_vat")?.id || ""
				: "",
			priceBasis: sellerIsNonVat ? "exclusive" : "inclusive",
			quantity: "",
			unitPrice: "",
			discountAmount: "",
			description: "",
			notes: "",
			referenceInvoiceNo: "",
			ownBilling: false,
		}))
		setIsFormOpen(true)
	}

	function openEditDialog(invoice: SalesInvoiceRow) {
		setOpenCustomerPicker(false)
		const customer = lookupById(setupOptions.customers, invoice.customerId)
		const firstLine = invoice.lineItems[0]
		const item = lookupById(setupOptions.items, firstLine?.productServiceId)
		const ledgerExtract =
			invoice.recordOrigin === "historical" && invoice.evidenceType === "client_ledger_extract"
		setFormMode("edit")
		setEditingId(invoice.id)
		setFormError(null)
		setFormState({
			...buildFormFromInvoice(invoice),
			...(ledgerExtract ? { priceBasis: "inclusive" } : {}),
			lineItems: invoice.lineItems.map((line, index) => {
				const lineItem = lookupById(setupOptions.items, line.productServiceId)
				const editorLine = {
					...createSalesInvoiceEditorLine({
						id: `invoice-line-${line.id}`,
						productServiceId: String(line.productServiceId ?? ""),
						productServiceName: lineItem?.name || "",
						unit: line.unit,
						description: line.description,
						quantity: line.quantity,
						unitPrice: line.unitPrice,
						discountAmount: line.discountAmount,
						taxConfigId: String(
							invoice.recordOrigin === "historical"
								? (line.taxType ?? "")
								: (line.taxConfigId ?? "")
						),
						vatInclusive: line.vatInclusive ?? true,
						excludeFromStatutoryBenefit: line.excludeFromStatutoryBenefit,
						vatExemptionRate:
							invoice.statutoryDiscountBreakdown?.find(row => row.lineNo === index + 1)
								?.vatExemptionRate ?? undefined,
					}),
					recordedVatAmount: invoice.recordOrigin === "historical" ? line.vatAmount : undefined,
				}
				return ledgerExtract ? aggregateSourceLine(editorLine) : editorLine
			}),
			customerName:
				invoice.recordOrigin === "historical"
					? (invoice.sourceCustomerName ?? "")
					: customer?.name || "",
			customerTin:
				invoice.recordOrigin === "historical"
					? (invoice.sourceCustomerTin ?? "")
					: customer?.tin || "",
			customerAddress:
				invoice.recordOrigin === "historical"
					? (invoice.sourceCustomerAddress ?? "")
					: customer?.address || "",
			productServiceName: item?.name || "",
		})
		setIsFormOpen(true)
	}

	function beginStatutoryBenefitReview(apply: boolean) {
		setFormError(null)
		setFormState(previous => {
			const current = isSourceDatedRecord
				? previous
				: { ...previous, transactionDate: philippineDatePreview() }
			if (current.benefitMode !== "recorded")
				return { ...current, benefitMode: apply ? "apply" : "none", discountEnabled: false }
			return {
				...current,
				benefitMode: apply ? "apply" : "none",
				discountEnabled: false,
				taxConfigId: "",
				ordinaryBenefitInputsReviewed: false,
				statutoryBenefitVerification: emptyStatutoryBenefitVerification(),
				lineItems: current.lineItems.map((line, index) => {
					const proof = current.recordedBenefitInvoice?.statutoryDiscountBreakdown?.find(
						row => row.lineNo === index + 1
					) as
						| (StatutoryDiscountBreakdownRow &
								Partial<InvoiceCalculatedBenefit> & { originalDiscountAmount?: string })
						| undefined
					if (!proof && !Number(current.recordedBenefitInvoice?.scPwdDiscount)) return line
					if (!proof && current.recordedBenefitInvoice?.statutoryDiscountBreakdown?.length)
						return line
					const originalTax =
						proof?.originalTaxType && proof.originalTaxRate !== undefined
							? invoiceTaxOptions.find(
									tax =>
										tax.taxType === proof.originalTaxType &&
										Number(tax.rate) === Number(proof.originalTaxRate)
								)
							: undefined
					return {
						...line,
						taxConfigId: originalTax?.id ?? "",
						discountAmount: proof?.originalDiscountAmount ?? "0.00",
						vatExemptionRate: undefined,
					}
				}),
			}
		})
	}

	function updateForm(key: keyof InvoiceFormState, value: string) {
		if (
			isRecordedBenefitMode &&
			[
				"priceBasis",
				"documentType",
				"taxConfigId",
				"salesType",
				"transactionDate",
				"withholdingTax",
				"beneficiaryIdType",
				"beneficiaryIdNo",
			].includes(key)
		)
			return
		setFormState(prev => {
			if (key === "evidenceType" && value === "client_ledger_extract") {
				return {
					...prev,
					evidenceType: "client_ledger_extract",
					priceBasis: "inclusive",
					lineItems: prev.lineItems.map(line =>
						aggregateSourceLine({ ...line, vatInclusive: prev.priceBasis === "inclusive" })
					),
				}
			}
			if (key === "branchId") {
				const nextTerminal =
					setupOptions.terminals.find(terminal => terminal.branchId === value) ?? null
				return {
					...prev,
					branchId: value,
					terminalId: nextTerminal?.id ?? "",
				}
			}
			if (key === "terminalId") {
				const terminal = setupOptions.terminals.find(option => option.id === value)
				return {
					...prev,
					terminalId: value,
					branchId: terminal?.branchId ?? prev.branchId,
				}
			}
			if (key === "salesType") {
				return {
					...prev,
					salesType: value === "credit" ? "credit" : "cash",
					dueDate: value === "credit" ? prev.dueDate : "",
				}
			}
			if (key === "documentType") {
				const nextDocumentType =
					value === "service_invoice" || value === "commercial_invoice" || value === "sales_invoice"
						? value
						: "sales_invoice"
				return {
					...prev,
					documentType: nextDocumentType,
					lineItems: prev.lineItems.map(line => {
						const currentItem = setupOptions.items.find(item => item.id === line.productServiceId)
						if (currentItem && itemMatchesDocumentType(currentItem, nextDocumentType)) return line
						return {
							...line,
							productServiceId: "",
							productServiceName: line.description,
						}
					}),
				}
			}
			if (key === "priceBasis") {
				const nextBasis = value === "exclusive" ? "exclusive" : "inclusive"
				return {
					...prev,
					priceBasis: nextBasis,
					lineItems: prev.lineItems.map(line => ({
						...line,
						vatInclusive: nextBasis === "inclusive",
					})),
				}
			}
			if (key === "taxConfigId") {
				if (value === "__per_line__")
					return {
						...prev,
						taxConfigId: "",
						lineItems: prev.lineItems.map(line => ({
							...line,
							taxConfigId: line.taxConfigId || prev.taxConfigId,
						})),
					}
				return {
					...prev,
					taxConfigId: value,
					lineItems: prev.lineItems.map(line => ({ ...line, taxConfigId: value })),
				}
			}
			if (key === "beneficiaryIdType")
				return {
					...prev,
					beneficiaryIdType: BENEFICIARY_ID_TYPES.find(type => type === value) ?? "",
					beneficiaryIdNo: value === "__none__" ? "" : prev.beneficiaryIdNo,
				}
			if (key === "beneficiaryIdNo")
				return {
					...prev,
					beneficiaryIdNo: value,
					...(prev.discountEnabled && isScOrPwdId(prev.beneficiaryIdType)
						? { discountCardNumber: value, oscaPwdIdNo: value }
						: {}),
				}
			if (key === "discountCardNumber")
				return {
					...prev,
					discountCardNumber: value,
					oscaPwdIdNo: value,
					...(prev.discountEnabled && isScOrPwdId(prev.beneficiaryIdType)
						? { beneficiaryIdNo: value }
						: {}),
				}
			if (key === "oscaPwdIdNo") return { ...prev, oscaPwdIdNo: value }
			if (key === "productServiceId") {
				const item = setupOptions.items.find(option => option.id === value)
				return {
					...prev,
					productServiceId: value,
					productServiceName: item?.name || prev.productServiceName,
					description: item?.name || item?.description || prev.description,
					unitPrice: itemUnitPrice(item, prev.unitPrice),
				}
			}
			if (key === "customerName")
				return editInvoiceCustomerName(prev, value, setupOptions.customers)
			if (key === "customerId") {
				const customer = setupOptions.customers.find(option => option.id === value)
				return customer ? selectInvoiceCustomer(prev, customer) : { ...prev, customerId: "" }
			}
			return { ...prev, [key]: value }
		})
	}

	function updateLine(
		lineId: string,
		key: keyof HistoricalEditorLine,
		value: string | boolean,
		options = setupOptions
	) {
		if (isRecordedBenefitMode) return
		if (key === "excludeFromStatutoryBenefit") {
			setFormState(current => ({
				...current,
				lineItems: current.lineItems.map(line =>
					line.id === lineId
						? { ...line, excludeFromStatutoryBenefit: value === true || value === "true" }
						: line
				),
			}))
			return
		}
		setFormState(current => {
			const lineItems = current.lineItems.map(line => {
				if (line.id !== lineId)
					return key === "taxConfigId" && !line.taxConfigId && current.taxConfigId
						? { ...line, taxConfigId: current.taxConfigId }
						: line
				if (key === "vatInclusive") {
					return { ...line, vatInclusive: value === true || value === "true" }
				}

				let nextLine: SalesInvoiceEditorLine
				if (key !== "productServiceId") {
					nextLine = { ...line, [key]: String(value) }
				} else {
					const nextProductServiceId = String(value)
					const item = options.items.find(option => option.id === nextProductServiceId)
					nextLine = {
						...line,
						productServiceId: nextProductServiceId,
						productServiceName: item?.name || line.description,
						unit: line.id.startsWith("ocr-line-") ? line.unit : item?.unit || line.unit,
						description: line.id.startsWith("ocr-line-")
							? line.description
							: item?.name || item?.description || line.description,
						taxConfigId:
							current.taxConfigId ||
							(current.recordOrigin === "historical"
								? line.taxConfigId
								: line.id.startsWith("ocr-line-")
									? line.taxConfigId
									: taxConfigIdForItem(item, options.taxes)),
						unitPrice: line.id.startsWith("ocr-line-")
							? line.unitPrice
							: itemUnitPrice(item, line.unitPrice),
					}
				}

				return nextLine
			})

			return {
				...current,
				taxConfigId: key === "taxConfigId" ? "" : current.taxConfigId,
				lineItems,
			}
		})
	}

	function addLine() {
		if (isRecordedBenefitMode) return
		setFormState(current => ({
			...current,
			lineItems: [
				...current.lineItems,
				createSalesInvoiceEditorLine({
					taxConfigId: current.taxConfigId,
				}),
			],
		}))
	}

	function removeLine(lineId: string) {
		if (isRecordedBenefitMode) return
		setFormState(current => ({
			...current,
			lineItems:
				current.lineItems.length > 1
					? current.lineItems.filter(line => line.id !== lineId)
					: current.lineItems,
		}))
	}

	async function resolveCustomerForSubmit() {
		const typedName = formState.customerName.trim()
		if (!formState.customerId && isAutomaticWalkIn(typedName))
			throw new Error(
				"Enter the buyer’s registered name. If the buyer gives no details on a cash sale, leave the name, TIN and address blank."
			)
		const { customer: selected, ambiguous } = findInvoiceCustomerForSubmit(
			formState,
			setupOptions.customers
		)
		if (selected) return Number(selected.id)
		if (ambiguous)
			throw new Error(
				"Choose a matching active customer from the directory, or use a distinct name for a new customer. Review the saved TIN and address if they differ."
			)

		if (!typedName) {
			if (formState.customerTin.trim() || formState.customerAddress.trim())
				throw new Error("Enter the registered name for this TIN or address, or clear them.")
			if (formState.salesType === "credit")
				throw new Error("Choose or enter a customer for a charge sale.")
			return undefined
		}

		const { created, customers } = await createManualCustomerRecord(formState)
		setSetupOptions(prev => ({ ...prev, customers }))
		setFormState(prev => ({
			...prev,
			customerId: created.id,
			customerName: created.name,
			customerTin: created.tin,
			customerAddress: created.address,
		}))
		return Number(created.id)
	}

	function buildPayload(
		customerIdOverride?: number,
		reserved?: { number: number; deviceId: string; branchCode: string } | null
	) {
		const companyId = formState.companyId.trim()
		if (!companyId) throw new Error("Company ID is required.")
		const branchId = formState.branchId
			? toPositiveNumber(formState.branchId, "Branch ID")
			: undefined
		if (
			branchWorkspace &&
			(!branchId || (usesCurrentDraftBranchIdentity && branchWorkspace.branchId === null))
		)
			throw new Error("Choose a concrete branch in Branch workspace before saving the invoice.")
		if (branchWorkspace?.branchId && branchId !== branchWorkspace.branchId)
			throw new Error("The invoice branch does not match the active branch workspace.")
		const terminalId = formState.terminalId
			? toPositiveNumber(formState.terminalId, "Terminal ID")
			: undefined
		const customerId = isHistoricalRecord
			? formState.customerId
				? toPositiveNumber(formState.customerId, "Customer ID")
				: undefined
			: customerIdOverride
		if (!formState.transactionDate) throw new Error("Invoice date is required.")
		if (isHistoricalRecord && !formState.sourceReference.trim())
			throw new Error(
				"Enter the source workbook, sheet and cell reference or original invoice reference."
			)
		if (
			isHistoricalRecord &&
			formState.evidenceType === "original_invoice" &&
			!formState.invoiceNo.trim()
		)
			throw new Error("Enter the official number printed on the original invoice.")
		if (!formState.lineItems.some(isEnteredSalesInvoiceLine))
			throw new Error("At least one line item is required.")
		if (!isRecordedBenefitMode && !editorTotals.isComplete)
			throw new Error(
				editorTotals.errors[0] || "Complete the line items before saving the invoice."
			)
		if (isHistoricalRecord && !formState.customerName.trim())
			throw new Error("Source customer name is required.")
		if (!formState.lineItems.length) throw new Error("At least one line item is required.")
		if (Boolean(formState.beneficiaryIdType) !== Boolean(formState.beneficiaryIdNo.trim()))
			throw new Error(
				"Select the beneficiary identification type and enter its ID number, or clear both."
			)
		if (
			formState.benefitMode !== "apply" &&
			formState.discountEnabled &&
			isScOrPwdId(formState.beneficiaryIdType) &&
			formState.oscaPwdIdNo.trim() &&
			formState.beneficiaryIdNo.trim() !== formState.oscaPwdIdNo.trim()
		)
			throw new Error(
				"The beneficiary ID number must match the SC/PWD discount ID number. Reverify the source identification before saving."
			)
		if (groupBenefitReady && singleBeneficiaryReady)
			throw new Error("Use either one verified beneficiary or a group allocation, not both.")
		if (
			formState.benefitMode === "apply" &&
			!groupBenefitReady &&
			editorTotals.benefitErrors.length
		)
			throw new Error(editorTotals.benefitErrors[0])
		if (
			formState.recordedBenefitInvoice &&
			!isRecordedBenefitMode &&
			!formState.ordinaryBenefitInputsReviewed
		)
			throw new Error(
				"Review and confirm the original prices, ordinary discounts and tax treatments before recalculating this saved invoice."
			)
		const lineItems = formState.lineItems.map((line, index) => {
			if (
				isHistoricalRecord &&
				line.recordedVatAmount?.trim() &&
				(!Number.isFinite(Number(line.recordedVatAmount)) || Number(line.recordedVatAmount) < 0)
			)
				throw new Error(`Enter a valid recorded VAT amount on line ${index + 1}.`)
			const selectedItem = isHistoricalRecord
				? undefined
				: setupOptions.items.find(item => item.id === line.productServiceId)
			if (
				!isHistoricalRecord &&
				line.productServiceId &&
				(!selectedItem || !itemMatchesDocumentType(selectedItem, formState.documentType))
			) {
				throw new Error(
					`Select a valid ${formState.documentType === "service_invoice" ? "service" : "product"} from Products & Services on line ${index + 1}.`
				)
			}
			const productServiceId = selectedItem
				? toPositiveNumber(selectedItem.id, `Product/service on line ${index + 1}`)
				: undefined
			const description = line.description.trim()
			if (!description) throw new Error(`Articles is required on line ${index + 1}.`)
			toPositiveNumber(line.quantity, `Quantity on line ${index + 1}`)
			if (
				!line.unitPrice.trim() ||
				!Number.isFinite(Number(line.unitPrice)) ||
				Number(line.unitPrice) < 0
			) {
				throw new Error(
					isLedgerExtract
						? `Enter a valid, non-negative source amount for ledger record ${index + 1}.`
						: `Enter a valid, non-negative unit price on line ${index + 1}.`
				)
			}
			const effectiveTaxId = formState.taxConfigId || line.taxConfigId
			if (sellerIsNonVat && !invoiceTaxOptions.some(tax => tax.id === effectiveTaxId)) {
				throw new Error(`Select a Non-VAT sales treatment on line ${index + 1}.`)
			}
			return {
				productServiceId,
				unit: isLedgerExtract ? "source record" : line.unit.trim() || "unit",
				description,
				quantity: isLedgerExtract ? "1" : line.quantity,
				unitPrice: isLedgerExtract
					? (Number(line.quantity) * Number(line.unitPrice)).toFixed(2)
					: line.unitPrice,
				discountAmount: line.discountAmount || "0.00",
				excludeFromStatutoryBenefit: line.excludeFromStatutoryBenefit,
				historicalTaxType: isHistoricalRecord
					? HISTORICAL_TAX_OPTIONS.find(tax => tax.id === effectiveTaxId)?.taxType
					: undefined,
				recordedVatAmount: isHistoricalRecord
					? sellerIsNonVat
						? "0.00"
						: line.recordedVatAmount?.trim() || undefined
					: undefined,
				taxConfigId: isHistoricalRecord
					? undefined
					: formState.taxConfigId
						? Number(formState.taxConfigId)
						: line.taxConfigId
							? Number(line.taxConfigId)
							: undefined,
				vatInclusive:
					(!sellerIsNonVat || !!localSalesRemittance) && formState.priceBasis === "inclusive",
			}
		})
		const manualNotes = [
			formState.notes.trim(),
			groupAllocation && !formState.notes.includes(groupAllocation.remarks)
				? groupAllocation.remarks
				: "",
			isHistoricalRecord
				? `Historical evidence: ${formState.evidenceType}; source: ${formState.sourceReference.trim()}`
				: "",
			formState.customerName.trim() ? `Sold to: ${formState.customerName.trim()}` : "",
			formState.customerTin.trim() ? `TIN: ${formState.customerTin.trim()}` : "",
			formState.customerAddress.trim()
				? `Business address: ${formState.customerAddress.trim()}`
				: "",
		]
			.filter(Boolean)
			.join("\n")
		const clearsSavedWithholdingAllocation =
			formMode === "edit" && !isHistoricalRecord && (!isRecordedBenefitMode || allocationSupported)

		return {
			recordOrigin: formState.recordOrigin,
			originalInvoiceNo: isHistoricalRecord ? formState.invoiceNo.trim() || undefined : undefined,
			sourceReference: isHistoricalRecord ? formState.sourceReference.trim() : undefined,
			evidenceType: isHistoricalRecord ? formState.evidenceType : undefined,
			historicalSellerVatRegistrationType: isHistoricalRecord
				? formState.historicalSellerVatRegistrationType || undefined
				: undefined,
			historicalFactsConfirmed: isHistoricalRecord ? false : undefined,
			historicalReceivableConfirmed: isHistoricalRecord ? false : undefined,
			sourceCustomerName: isHistoricalRecord ? formState.customerName.trim() : undefined,
			sourceCustomerTin: isHistoricalRecord ? formState.customerTin.trim() || undefined : undefined,
			sourceCustomerAddress: isHistoricalRecord
				? formState.customerAddress.trim() || undefined
				: undefined,
			companyId,
			branchId,
			terminalId,
			customerId,
			salesChannel:
				isHistoricalRecord || isManualPaperRecord
					? undefined
					: formState.salesChannel || "physical",
			...(!isSourceDatedRecord &&
			(localSalesRemittance || (formMode === "edit" && editingSourceInvoice?.vatOnLocalSales))
				? { vatOnLocalSalesRemittance: localSalesRemittance }
				: {}),
			transactionDate: formState.transactionDate,
			dueDate: formState.salesType === "credit" ? formState.dueDate || undefined : undefined,
			documentType: formState.documentType,
			salesType: formState.salesType,
			businessStyle: formState.businessStyle.trim() || undefined,
			terms: formState.terms.trim() || undefined,
			beneficiaryIdType: formState.beneficiaryIdType || null,
			beneficiaryIdNo: formState.beneficiaryIdNo.trim() || null,
			...(isRecordedBenefitMode || isHistoricalRecord
				? {}
				: {
						statutoryBenefitVerification:
							formState.benefitMode === "apply" && !groupBenefitReady
								? statutoryBenefitVerificationPayload(
										formState.statutoryBenefitVerification,
										formState.beneficiaryIdType,
										requestedBenefitPolicies
									)
								: null,
						...(formState.recordedBenefitInvoice &&
						formState.benefitMode === "none" &&
						formState.ordinaryBenefitInputsReviewed
							? { statutoryBenefitClearConfirmed: true }
							: {}),
					}),
			oscaPwdIdNo:
				isRecordedBenefitMode || (!formState.recordedBenefitInvoice && !formState.oscaPwdIdNo)
					? undefined
					: "",
			buyerEmail: formState.buyerEmail.trim() || selectedCustomer?.email || undefined,
			sendToBuyerOnPost: formState.sendToBuyerOnPost,
			...(needsGroupDiscountDateReview() && groupDiscountReviewedForDate === philippineDatePreview()
				? { groupDiscountReviewedForDate }
				: {}),
			groupHeadCount:
				hasFoodLine && completeGroupBeneficiaries.length
					? Number(formState.groupHeadCount)
					: undefined,
			groupDiscountMode:
				hasFoodLine && completeGroupBeneficiaries.length ? formState.groupDiscountMode : undefined,
			groupBeneficiaries:
				hasFoodLine && completeGroupBeneficiaries.length
					? completeGroupBeneficiaries.map(row => ({
							classification: row.classification as BeneficiaryIdType,
							name: row.name.trim(),
							idNo: row.idNo.trim(),
							signature: row.signature.trim() || undefined,
							exclusiveShare:
								formState.groupDiscountMode === "exclusive_items" && row.exclusiveShare.trim()
									? Number(row.exclusiveShare)
									: undefined,
						}))
					: undefined,
			...(reserved
				? {
						reservedOfficialNumber: reserved.number,
						deviceId: reserved.deviceId,
						issuingBranchCode: reserved.branchCode,
					}
				: {}),
			discountBeneficiaryName: formState.discountCardName.trim() || undefined,
			discountBeneficiaryAddress: formState.discountCardAddress.trim() || undefined,
			cardholderSignature: formState.cardholderSignature.trim() || undefined,
			scPwdDiscount: isRecordedBenefitMode
				? (formState.recordedBenefitInvoice?.scPwdDiscount ?? "0.00")
				: editorTotals.scPwdDiscount,
			withholdingTax: formState.withholdingTax || "0.00",
			...(withholdingAllocation.allocation || clearsSavedWithholdingAllocation
				? { withholdingTaxAllocation: withholdingAllocation.allocation }
				: {}),
			additionalVat: "0.00",
			ownBilling: isHistoricalRecord ? undefined : formState.ownBilling,
			referenceInvoiceNo: formState.referenceInvoiceNo.trim() || undefined,
			notes: manualNotes || undefined,
			lineItems,
		}
	}

	const submitBlocked =
		invoiceSettingsBlocked ||
		(Boolean(localSalesRemittance) && !deviceOnline) ||
		(reconcilingDraft && (archiveReadOnly || !deviceOnline)) ||
		createMutation.isPending ||
		updateMutation.isPending ||
		postMutation.isPending
	const offersSaveAndPost = formMode === "edit" && !isHistoricalRecord && !reconcilingDraft

	async function submitForm(andPost = false) {
		setFormError(null)
		setActionError(null)
		try {
			if (reconcilingDraft && (archiveReadOnly || !deviceOnline || !navigator.onLine))
				throw new Error("Correcting a draft requires online access to its issuing branch.")
			if (localSalesRemittance && (!deviceOnline || !navigator.onLine))
				throw new Error("Connect to the internet before saving a VAT on Local Sales invoice.")
			if (localSalesRemittance && !setupOptions.rbeTaxRegime)
				throw new Error("Review the seller’s RBE registration before saving this invoice.")
			if (withholdingAllocation.error) throw new Error(withholdingAllocation.error)
			if (
				needsGroupDiscountDateReview() &&
				groupDiscountReviewedForDate !== philippineDatePreview()
			)
				throw new Error(
					"Reverify the shared-bill discount for today's Philippine date before saving."
				)
			if (incompleteGroupBeneficiary)
				throw new Error(
					"Remove the unfinished beneficiary row, or enter its category, name and ID number."
				)
			if (formState.benefitMode === "apply" && editorTotals.benefitErrors.length)
				throw new Error(editorTotals.benefitErrors[0])
			if (
				formState.recordedBenefitInvoice &&
				!isRecordedBenefitMode &&
				!formState.ordinaryBenefitInputsReviewed
			)
				throw new Error(
					"Review and confirm the original prices, ordinary discounts and tax treatments before recalculating this saved invoice."
				)
			if (invoiceSettingsBlocked)
				throw new Error(
					invoiceNumberLengthError ||
						invoiceSettingsError ||
						invoiceSeriesSetupMessage ||
						"Wait for company invoice settings to load before saving."
				)
			if (isHistoricalRecord && !formState.sourceReference.trim())
				throw new Error(
					"Enter the source workbook, sheet and cell reference or original invoice reference."
				)
			if (isHistoricalRecord && !formState.transactionDate)
				throw new Error(
					formState.evidenceType === "client_ledger_extract"
						? "Source record date is required."
						: "Original invoice date is required."
				)
			if (
				isHistoricalRecord &&
				formState.evidenceType === "original_invoice" &&
				!formState.invoiceNo.trim()
			)
				throw new Error("Enter the official number printed on the original invoice.")
			const customerId = isHistoricalRecord ? undefined : await resolveCustomerForSubmit()
			if (localSalesRemittance && !navigator.onLine)
				throw new Error("Connect to the internet before saving a VAT on Local Sales invoice.")
			const reserved = null
			const payload = buildPayload(customerId, reserved)
			if (formMode === "edit") {
				if (!editingId) throw new Error("Select an invoice to edit.")
				const saved = await updateMutation.mutateAsync({ id: editingId, ...payload })
				if (
					andPost &&
					!isHistoricalRecord &&
					!reconcilingDraft &&
					saved.postingStatus !== "posted"
				) {
					const posted = await postMutation.mutateAsync({ id: editingId })
					if (posted.postingStatus !== "posted")
						throw new Error(
							posted.postingError || "The invoice was not posted. Try Save & Post again."
						)
				}
			} else {
				const saved = await createMutation.mutateAsync(
					isHistoricalRecord ? payload : { ...payload, saveAsDraft: true }
				)
				if ((saved as { pendingSync?: boolean }).pendingSync) {
					setLocalSave({
						scope: offlineSaveScope,
						reference: saved.offlineReference || invoiceNumber(saved),
					})
					setIsFormOpen(false)
					return
				}
			}
			setIsFormOpen(false)
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to save the invoice.")
		}
	}

	async function sendInvoiceToBuyer(invoice: SalesInvoiceRow) {
		if (sendingInvoiceRequest.current !== null) return
		if (!navigator.onLine) {
			setActionError(
				"Connect to the internet to send invoice email. Direct email requests are not queued offline."
			)
			return
		}
		if (!canShareBuyerInvoice(invoice)) {
			setActionError("Only confirmed issued invoices can be emailed to the buyer.")
			return
		}
		sendingInvoiceRequest.current = invoice.id
		setSendingInvoiceId(invoice.id)
		setActionError(null)
		try {
			const result = await sendBuyer.mutateAsync({ id: invoice.id })
			if (result.status === "pending")
				setActionError(
					`The send outcome for invoice ${invoiceNumber(invoice)} is unconfirmed. Review delivery history before retrying.`
				)
			else if (result.status === "sent")
				setActionError(
					`Invoice ${invoiceNumber(invoice)} was emailed. It shows Email received when the buyer clicks the invoice link.`
				)
			else throw new Error("The invoice email failed.")
		} catch (error) {
			setActionError(
				`${getApiErrorMessage(error, "The send outcome could not be confirmed.")} Review delivery history before retrying.`
			)
		} finally {
			await Promise.allSettled([
				queryClient.invalidateQueries({ queryKey: orpc.salesInvoices.list.key() }),
				queryClient.invalidateQueries({ queryKey: orpc.salesInvoices.get.key() }),
				queryClient.invalidateQueries({
					queryKey: orpc.einvoiceFunctional.buyerDeliveryHistory.queryOptions({
						input: { id: invoice.id },
					}).queryKey,
				}),
			])
			sendingInvoiceRequest.current = null
			setSendingInvoiceId(null)
		}
	}

	function openDeliveryHistory(invoice: SalesInvoiceRow, mode?: DeliveryHistoryMode) {
		if (!Number.isSafeInteger(invoice.id) || invoice.id <= 0) return
		setDeliveryHistoryInvoice({ id: invoice.id, label: invoiceNumber(invoice), mode })
	}

	async function createBuyerShare(invoiceId: number) {
		const share = await createBuyerLink.mutateAsync({ id: invoiceId })
		void Promise.allSettled([
			queryClient.invalidateQueries({ queryKey: orpc.salesInvoices.list.key() }),
			queryClient.invalidateQueries({
				queryKey: orpc.einvoiceFunctional.buyerDeliveryHistory.queryOptions({
					input: { id: invoiceId },
				}).queryKey,
			}),
		])
		return share
	}

	async function readBuyerQrShare(invoiceId: number, isViewingInvoice: () => boolean) {
		const history = await orpc.einvoiceFunctional.buyerDeliveryHistory.call({ id: invoiceId })
		return findActiveBuyerQrShare(history, shareId =>
			isViewingInvoice()
				? orpc.einvoiceFunctional.getBuyerShare.call({ id: invoiceId, shareId })
				: Promise.resolve(null)
		)
	}

	function openBuyerSharing(invoice: SalesInvoiceRow, copyOnReady = false) {
		if (!canShareBuyerInvoice(invoice)) {
			setActionError("Buyer sharing is available only for confirmed issued invoices.")
			return
		}
		setEnlargedQr({
			id: invoice.id,
			label: `invoice ${invoiceNumber(invoice)}`,
			copyOnReady,
			scope: offlineSaveScope,
		})
	}

	async function postInvoice(invoice: SalesInvoiceRow) {
		setActionError(null)
		try {
			if (
				invoice.recordOrigin === "historical" &&
				(!invoice.historicalFactsConfirmed ||
					!invoice.historicalReceivableConfirmed ||
					invoice.evidenceType !== "original_invoice" ||
					!invoice.originalInvoiceNo)
			)
				throw new Error(
					"Review the original invoice evidence before posting this historical record."
				)
			const posted = await postMutation.mutateAsync({ id: invoice.id })
			if (posted.postingStatus !== "posted")
				throw new Error(posted.postingError || "The invoice was not posted. Try Post again.")
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Failed to post the invoice.")
		}
	}

	function buildInvoicePreviewFromInvoice(invoice: SalesInvoiceRow): ReceiptPreviewData {
		const firstLine = invoice.lineItems[0]
		const nonVatBreakdown = recordedNonVatSalesBreakdown(invoice)
		const quantity = parseMoney(firstLine?.quantity ?? "0")
		const unitPrice = parseMoney(firstLine?.unitPrice ?? "0")
		const treatments = [...new Set(invoice.lineItems.map(line => line.taxType).filter(Boolean))]

		return {
			...recordedInvoiceSummary(invoice),
			documentNo:
				invoice.status === "draft" && invoice.recordOrigin !== "historical"
					? ""
					: invoiceNumber(invoice),
			offlineReference: invoice.offlineReference,
			offlineCreatedAt: invoice.offlineCreatedAt,
			offlineProvisionalNumber: invoice.offlineProvisionalNumber,
			offlineProvisionalIssuedAt: invoice.offlineCreatedAt,
			documentLabel: invoice.documentLabel ?? documentTitle.toUpperCase(),
			companyId: invoice.companyId,
			vatOnLocalSales: invoice.vatOnLocalSales ?? undefined,
			sellerVatRegistrationType:
				invoice.sellerVatRegistrationType ??
				(parseMoney(invoice.outputVatAmount) > 0 ||
				parseMoney(invoice.vatableAmount) > 0 ||
				parseMoney(invoice.zeroRatedAmount) > 0
					? "vat"
					: undefined),
			taxTreatment: treatments.length > 1 ? "mixed" : (treatments[0] ?? undefined),
			vatAndPercentageTaxExempt: isVatAndPercentageTaxExemptSale({
				sellerVatRegistrationType: invoice.sellerVatRegistrationType,
				lines: invoice.lineItems,
				vatableSales: invoice.vatableAmount,
				vatAmount: invoice.outputVatAmount,
				zeroRatedSales: invoice.zeroRatedAmount,
			}),
			branchId: String(invoice.branchId ?? ""),
			terminalId: String(invoice.terminalId ?? ""),
			customerName:
				(invoice.recordOrigin === "historical" ? invoice.sourceCustomerName : null) ??
				lookupById(setupOptions.customers, invoice.customerId)?.name ??
				(invoice.customerId ? `Customer #${invoice.customerId}` : ""),
			customerTin:
				invoice.recordOrigin === "historical"
					? (invoice.sourceCustomerTin ?? "")
					: (lookupById(setupOptions.customers, invoice.customerId)?.tin ?? ""),
			customerAddress:
				invoice.recordOrigin === "historical"
					? (invoice.sourceCustomerAddress ?? "")
					: (lookupById(setupOptions.customers, invoice.customerId)?.address ?? ""),
			businessStyle: invoice.businessStyle ?? "",
			terms: invoice.terms ?? "",
			oscaPwdIdNo: invoice.oscaPwdIdNo ?? "",
			beneficiaryIdType: invoice.beneficiaryIdType,
			beneficiaryIdNo: invoice.beneficiaryIdNo,
			statutoryDiscountBreakdown: invoice.statutoryDiscountBreakdown,
			cardholderSignature: invoice.cardholderSignature ?? "",
			transactionDate: invoice.transactionDate ?? "",
			salesType: invoice.salesType,
			paymentRecorded: parseMoney(invoice.amountPaid) > 0 || invoice.payments.length > 0,
			amountPaid: parseMoney(invoice.amountPaid),
			lineItems: invoice.lineItems.flatMap(line => {
				const description = line.description.trim()
				const lineUnitPrice = parseMoney(line.unitPrice)
				const amount = parseMoney(line.netAmount)
				if (!description && lineUnitPrice === 0 && amount === 0) return []
				return [
					{
						taxType: confirmedInvoiceLineTaxType(line.taxType),
						unit: line.unit,
						description,
						quantity: parseMoney(line.quantity),
						unitPrice: lineUnitPrice,
						amount,
						...(line.localSalesVatAmount !== undefined && {
							vatInclusive: line.vatInclusive,
							localSalesVatAmount: line.localSalesVatAmount,
						}),
					},
				]
			}),
			description: firstLine?.description || "",
			quantity,
			unitPrice,
			grossAmount: parseMoney(invoice.grossAmount),
			discountAmount: parseMoney(invoice.discountAmount),
			vatableSales: parseMoney(invoice.vatableAmount),
			vatExemptSales: parseMoney(invoice.vatExemptAmount),
			nonVatSales: nonVatBreakdown ? parseMoney(nonVatBreakdown.nonVatSales) : undefined,
			exemptSales: nonVatBreakdown ? parseMoney(nonVatBreakdown.exemptSales) : undefined,
			vatZeroRatedSales: parseMoney(invoice.zeroRatedAmount),
			outputVat: parseMoney(invoice.outputVatAmount),
			netAmount: parseMoney(invoice.netAmount),
			scPwdDiscount: parseMoney(invoice.scPwdDiscount),
			withholdingTax: parseMoney(invoice.withholdingTax),
			additionalVat: parseMoney(invoice.outputVatAmount),
			totalAmountDue: parseMoney(invoice.totalAmountDue),
		}
	}

	return (
		<PsmsModulePage
			title={documentTitle}
			breadcrumbs={breadcrumbs}
			className="gap-4 [&>.psms-page-header]:pb-4 [&>.psms-page-header_h1]:text-[1.75rem]"
			headerChildren={
				<div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-end">
					{!deviceOnline && offlineInvoiceContext ? (
						<Button
							className="min-h-11"
							nativeButton={false}
							render={<a href="/offline#new-draft-section" />}
						>
							Create offline invoice draft
						</Button>
					) : (
						<Button type="button" size="sm" className="gap-1.5" onClick={openCreateDialog}>
							<HugeiconsIcon icon={Add01Icon} className="size-4" />
							Create {documentTitle}
						</Button>
					)}
				</div>
			}
		>
			<div className="space-y-4">
				{showInvoiceLoader ? <InvoiceLogoLoader /> : null}
				{localSave?.scope === offlineSaveScope ? (
					<div role="status" className="bg-muted space-y-2 rounded-lg border p-4 text-sm">
						<p>
							Offline draft <span className="break-all">{localSave.reference}</span> is saved on
							this device. Review and post after synchronization for sales reporting.
						</p>
						<a href="/offline#draft-queue" className="inline-flex min-h-11 items-center underline">
							Open draft queue
						</a>
					</div>
				) : null}
				{invoicesQuery.isError ? (
					<div
						role="alert"
						className="border-destructive/30 bg-card flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between"
					>
						<div className="space-y-1 text-sm">
							<p className="font-semibold">
								{invoiceServerUpgradeRequired
									? "Invoice service requires a server update."
									: invoiceListUnavailable
										? "Invoice records could not be loaded."
										: "Invoice records could not be refreshed."}
							</p>
							{invoiceListApiMessage ? (
								<p className="text-muted-foreground">{invoiceListApiMessage}</p>
							) : null}
							{invoiceServerUpgradeRequired ? (
								<p className="text-muted-foreground">
									Ask your administrator to complete the server database update, then retry
									invoices.
								</p>
							) : null}
							<p className="text-muted-foreground">
								{invoiceListUnavailable
									? invoiceListApiMessage
										? "Invoice records remain unavailable until the reported issue is resolved."
										: "Check your connection and retry loading your records."
									: "Showing the last loaded records. Register statuses may be out of date."}
							</p>
						</div>
						<Button
							type="button"
							variant="outline"
							size="sm"
							disabled={invoicesQuery.isFetching}
							onClick={() => void invoicesQuery.refetch()}
						>
							{invoicesQuery.isFetching ? "Retrying…" : "Retry invoices"}
						</Button>
					</div>
				) : null}
				<div className="@container/review">
					<div
						data-invoice-review-layout=""
						className="grid min-w-0 items-start"
						data-review-open={Boolean(reviewInvoice)}
						data-review-explicit={reviewIsExplicit}
					>
						<section
							aria-labelledby="invoice-register-title"
							aria-describedby="invoice-register-description"
							className="flex min-w-0 flex-col gap-3"
						>
							<h2 id="invoice-register-title" className="sr-only">
								Invoice register
							</h2>
							<p
								id="invoice-register-description"
								className={
									statusFilter === "incomplete_drafts" ? "text-muted-foreground text-xs" : "sr-only"
								}
							>
								{statusFilter === "incomplete_drafts"
									? "Review the fields shown, then edit and save the draft in its issuing branch workspace."
									: "The filters below apply to this invoice register."}
							</p>
							<SourceDocumentToolbar
								compact
								id="sales-invoice-search"
								search={search}
								onSearchChange={setSearch}
								placeholder="Invoice no., transaction no., or customer"
								countLabel={
									invoiceListUnavailable ? "Records unavailable" : `${invoices.length} invoices`
								}
							>
								<Popover open={registerFiltersOpen} onOpenChange={setRegisterFiltersOpen}>
									<PopoverTrigger
										render={<Button type="button" variant="outline" className="h-9 rounded-md" />}
									>
										<HugeiconsIcon
											icon={SlidersHorizontalIcon}
											data-icon="inline-start"
											aria-hidden="true"
										/>
										Filters
										{statusFilter !== "all" || dateFrom || dateTo ? (
											<span
												className="bg-primary size-1.5 rounded-full"
												aria-label="Filters active"
											/>
										) : null}
									</PopoverTrigger>
									<PopoverContent
										align="end"
										aria-label="Invoice filters"
										className="w-72 max-w-[calc(100vw-2rem)] gap-3 p-3"
									>
										<div className="min-w-0 space-y-1.5">
											<Label
												htmlFor="sales-invoice-status"
												className="text-muted-foreground text-xs font-medium"
											>
												Status
											</Label>
											<Select
												value={statusFilter}
												onValueChange={value =>
													setStatusFilter((value || "all") as (typeof statusFilters)[number])
												}
											>
												<SelectTrigger id="sales-invoice-status" className="h-9 w-full">
													<SelectValue>
														{value =>
															statusFilterLabel((value || "all") as (typeof statusFilters)[number])
														}
													</SelectValue>
												</SelectTrigger>
												<SelectContent>
													{statusFilters.map(status => (
														<SelectItem key={status} value={status}>
															{statusFilterLabel(status)}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										</div>
										<div className="min-w-0 space-y-1.5">
											<Label
												htmlFor="sales-invoice-date-from"
												className="text-muted-foreground text-xs font-medium"
											>
												Date From
											</Label>
											<Input
												id="sales-invoice-date-from"
												type="date"
												className="h-9"
												value={dateFrom}
												onChange={event => setDateFrom(event.target.value)}
											/>
										</div>
										<div className="min-w-0 space-y-1.5">
											<Label
												htmlFor="sales-invoice-date-to"
												className="text-muted-foreground text-xs font-medium"
											>
												Date To
											</Label>
											<Input
												id="sales-invoice-date-to"
												type="date"
												className="h-9"
												value={dateTo}
												onChange={event => setDateTo(event.target.value)}
											/>
										</div>
										<Label className="flex items-center gap-2 font-normal">
											<Checkbox
												checked={showAdditionalColumns}
												onCheckedChange={setShowAdditionalColumns}
											/>
											Show additional columns
										</Label>
										<div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
											<Button
												type="button"
												size="sm"
												variant="ghost"
												onClick={() => {
													setRegisterFiltersOpen(false)
													setScanOpen(true)
												}}
											>
												<HugeiconsIcon
													icon={QrCodeIcon}
													data-icon="inline-start"
													aria-hidden="true"
												/>
												Scan QR
											</Button>
											{search || statusFilter !== "all" || dateFrom || dateTo ? (
												<Button
													type="button"
													size="sm"
													variant="ghost"
													onClick={() => {
														setSearch("")
														setStatusFilter("all")
														setDateFrom("")
														setDateTo("")
													}}
												>
													Clear filters
												</Button>
											) : null}
										</div>
									</PopoverContent>
								</Popover>
							</SourceDocumentToolbar>
							{actionError ? (
								<div role="alert" className="text-destructive border-b px-4 py-3 text-sm">
									{actionError}
								</div>
							) : null}

							<div className="bg-card min-w-0 overflow-hidden rounded-2xl border">
								<Table
									aria-labelledby="invoice-register-title"
									sizing="natural"
									stackOnSmallScreens
									containerClassName="rounded-none border-0 shadow-none!"
									className={`${showAdditionalColumns ? "min-w-[71rem]" : "min-w-[47rem]"} [&_th]:bg-muted/65 [--table-row-border:var(--border)]! [&_td]:px-3 [&_td]:py-2 [&_th]:px-3`}
								>
									<TableHeader className="[&_th]:text-muted-foreground! [&_th]:text-xs [&_th]:font-semibold">
										<TableRow className="hover:bg-transparent">
											<TableHead scope="col" className={extraColumnClass}>
												QR
											</TableHead>
											<TableHead scope="col" className="whitespace-nowrap">
												Invoice no.
											</TableHead>
											<TableHead scope="col">Customer</TableHead>
											<TableHead scope="col" className="whitespace-nowrap">
												Item description
											</TableHead>
											<TableHead scope="col">Issued</TableHead>
											<TableHead scope="col" className={extraColumnClass}>
												Type
											</TableHead>
											<TableHead scope="col" className="text-right">
												Total
											</TableHead>
											<TableHead scope="col" className={`text-right ${extraColumnClass}`}>
												Balance
											</TableHead>
											<TableHead scope="col">Status</TableHead>
											<TableHead scope="col" className="min-w-36 whitespace-nowrap">
												Delivery mode
											</TableHead>
											<TableHead scope="col" className="w-10 text-right">
												<span className="sr-only">Actions</span>
											</TableHead>
										</TableRow>
									</TableHeader>
									<TableBody>
										{isInvoiceDataLoading
											? Array.from({ length: invoicePagination.pageSize }).map((_, index) => (
													<TableRow key={`invoice-skeleton-${index}`}>
														{Array.from({ length: invoiceColumnCount }, (_, column) => (
															<TableCell key={column} className="h-11">
																<Skeleton className="h-3 w-3/4 max-w-24" />
															</TableCell>
														))}
													</TableRow>
												))
											: invoicePagination.pageItems.map(invoice => {
													const isReviewed = reviewInvoice?.id === invoice.id
													const deliveryModes = buyerDeliveryModes(
														invoice,
														sendingInvoiceId === invoice.id
													)
													const incompleteFields =
														statusFilter === "incomplete_drafts"
															? incompleteDraftFields(invoice)
															: []
													const reviewRequired = incompleteFields.length > 0
													const repairBlocked =
														reviewRequired &&
														(!deviceOnline ||
															archiveReadOnly ||
															invoicesQuery.isError ||
															!invoice.branchId ||
															(workspaceBranchId !== undefined &&
																invoice.branchId !== workspaceBranchId))
													const canEdit = invoice.status === "draft" && !repairBlocked
													const canShare = canShareBuyerInvoice(invoice)
													const canExportJson =
														Number.isSafeInteger(invoice.id) &&
														invoice.id > 0 &&
														invoice.recordOrigin !== "historical" &&
														["posted", "paid", "partially_paid", "refunded"].includes(
															invoice.status
														) &&
														(!invoice.postingStatus || invoice.postingStatus === "posted")
													const canPost =
														canEdit &&
														!reviewRequired &&
														(invoice.recordOrigin !== "historical" ||
															(invoice.historicalFactsConfirmed === true &&
																invoice.historicalReceivableConfirmed === true &&
																invoice.evidenceType === "original_invoice" &&
																Boolean(invoice.originalInvoiceNo)))

													return (
														<TableRow
															key={invoice.id}
															data-state={isReviewed ? "selected" : undefined}
															data-reviewable={canReviewInvoices || undefined}
															className="data-[reviewable=true]:cursor-pointer data-[state=selected]:bg-[color-mix(in_srgb,var(--brand-verified)_9%,var(--card))]!"
															onClick={
																canReviewInvoices
																	? event => {
																			const target = event.target as Element
																			if (
																				!event.currentTarget.contains(target) ||
																				target.closest?.(
																					"a, button, input, select, textarea, [role=button], [role=menuitem]"
																				)
																			)
																				return
																			selectInvoiceReview(
																				invoice.id,
																				event.currentTarget.querySelector<HTMLButtonElement>(
																					`#review-invoice-${invoice.id}`
																				)
																			)
																		}
																	: undefined
															}
														>
															<TableCell data-label="QR" className={extraColumnClass}>
																<InvoiceQrCode
																	invoiceId={invoice.id}
																	label={`invoice ${invoiceReference(invoice)}`}
																	disabled={!canShare}
																	onEnlarge={() => openBuyerSharing(invoice)}
																/>
															</TableCell>
															<TableCell data-label="Invoice No.">
																<div>
																	<button
																		id={`review-invoice-${invoice.id}`}
																		data-invoice-review-trigger=""
																		type="button"
																		aria-current={isReviewed ? "true" : undefined}
																		aria-controls={
																			isReviewed ? "invoice-register-details" : undefined
																		}
																		aria-label={`Review invoice ${invoiceReference(invoice)}`}
																		disabled={!canReviewInvoices}
																		className="hover:text-primary focus-visible:outline-ring cursor-pointer rounded-sm text-left font-semibold whitespace-nowrap tabular-nums outline-offset-2 hover:underline focus-visible:outline-2 disabled:opacity-70"
																		onClick={event =>
																			selectInvoiceReview(invoice.id, event.currentTarget)
																		}
																	>
																		{invoiceNumber(invoice)}
																	</button>
																	<div className="flex flex-wrap items-center gap-2">
																		<span
																			className={`${extraColumnClass} text-muted-foreground text-xs`}
																		>
																			{invoice.transactionNo}
																		</span>
																		{isQlegalPlatformFeeInvoice(invoice) ? (
																			<Badge variant="outline" className="px-1.5 py-0 text-[10px]">
																				Quanby platform fee
																			</Badge>
																		) : null}
																		{invoice.salesChannel ? (
																			<Badge variant="outline" className="px-1.5 py-0 text-[10px]">
																				{invoice.salesChannel === "online"
																					? "Online store"
																					: "Physical store"}
																			</Badge>
																		) : null}
																	</div>
																</div>
															</TableCell>
															<TableCell data-label="Customer">
																{registerCustomerName(invoice)}
															</TableCell>
															<TableCell data-label="Item description">
																<InvoiceItemDescription lineItems={invoice.lineItems} />
															</TableCell>
															<TableCell data-label="Invoice Date">
																<div>
																	{isUnconfirmedHistoricalInvoice(invoice) &&
																	invoice.evidenceType === "client_ledger_extract" ? (
																		<span className="text-muted-foreground block text-xs">
																			Source record date
																		</span>
																	) : null}
																	{formatDate(invoice.transactionDate)}
																</div>
															</TableCell>
															<TableCell data-label="Type" className={extraColumnClass}>
																<div>
																	<Badge
																		variant="outline"
																		className="h-auto max-w-full py-1 text-left leading-snug wrap-normal whitespace-normal"
																	>
																		{invoice.recordOrigin === "historical" &&
																		invoice.evidenceType === "client_ledger_extract"
																			? "Original document type unconfirmed"
																			: (invoice.documentLabel ??
																				(invoice.documentType === "service_invoice"
																					? "Service Invoice"
																					: "Sales Invoice"))}
																	</Badge>
																</div>
															</TableCell>
															<TableCell
																className="text-right font-semibold tabular-nums"
																data-label="Net"
															>
																<div>
																	{isUnconfirmedHistoricalInvoice(invoice) ? (
																		<span className="text-muted-foreground block text-xs">
																			Source amount
																		</span>
																	) : null}
																	{formatCurrency(invoice.netAmount)}
																	{invoice.creditedAmount ? (
																		<span className="text-muted-foreground block text-xs font-normal">
																			Credited {formatCurrency(invoice.creditedAmount)}
																		</span>
																	) : null}
																</div>
															</TableCell>
															<TableCell
																className={`text-right tabular-nums ${extraColumnClass}`}
																data-label="Balance"
															>
																<div>
																	{isUnconfirmedHistoricalInvoice(invoice)
																		? "Unconfirmed"
																		: formatCurrency(invoice.balanceDue)}
																</div>
															</TableCell>
															<TableCell data-label="Status">
																<div>
																	<Badge
																		variant="outline"
																		className="h-auto wrap-normal whitespace-normal capitalize"
																	>
																		<span
																			className={`size-1.5 shrink-0 rounded-full ${displayInvoiceStatus(invoice) === "submitted" && !isUnconfirmedHistoricalInvoice(invoice) ? "bg-(--brand-verified)" : "bg-muted-foreground/60"}`}
																			aria-hidden="true"
																		/>
																		{registerStatusLabel(invoice)}
																	</Badge>
																	{registerCreditLabel(invoice) ? (
																		<Badge variant="secondary" className="mt-1 block w-fit">
																			{registerCreditLabel(invoice)}
																		</Badge>
																	) : null}
																	{incompleteFields.length ? (
																		<p className="text-muted-foreground mt-1 text-xs">
																			Review {incompleteFields.join(", ").toLowerCase()}
																			{!invoice.branchId
																				? ". An administrator must review the issuing branch."
																				: workspaceBranchId === null
																					? `. Switch to ${branchWorkspace?.branches?.find(branch => branch.id === invoice.branchId)?.name || `branch ${invoice.branchId}`} to edit.`
																					: null}
																		</p>
																	) : null}
																</div>
															</TableCell>
															<TableCell
																data-label="Delivery mode"
																data-testid={`invoice-${invoice.id}-buyer-delivery`}
															>
																{deliveryModes.length ? (
																	<div className="flex flex-wrap gap-1">
																		{deliveryModes.map(({ mode, label }) => (
																			<Button
																				key={`${mode}-${label}`}
																				type="button"
																				variant="ghost"
																				size="xs"
																				className="cursor-pointer rounded-full px-0"
																				aria-haspopup="dialog"
																				aria-label={`${deliveryHistoryLabels[mode]} history. ${label}`}
																				title={`View ${deliveryHistoryLabels[mode]} history`}
																				disabled={
																					!Number.isSafeInteger(invoice.id) || invoice.id <= 0
																				}
																				onClick={() => openDeliveryHistory(invoice, mode)}
																			>
																				<Badge variant="outline">
																					<HugeiconsIcon
																						icon={deliveryHistoryIcons[mode]}
																						className="text-muted-foreground"
																						aria-hidden="true"
																					/>
																					{label}
																				</Badge>
																			</Button>
																		))}
																	</div>
																) : (
																	<span className="text-muted-foreground text-xs">
																		No recorded delivery
																	</span>
																)}
															</TableCell>
															<TableCell className="text-right" data-label="Actions">
																<div>
																	<RowActionsMenu
																		label={`Actions for ${invoiceReference(invoice)}`}
																	>
																		<Button
																			type="button"
																			size="sm"
																			variant="ghost"
																			onClick={() => setDetailId(invoice.id)}
																		>
																			<HugeiconsIcon icon={Eye} className="mr-2 h-4 w-4" />
																			View
																		</Button>
																		{canExportJson ? (
																			<Button
																				type="button"
																				size="sm"
																				variant="ghost"
																				disabled={
																					!deviceOnline ||
																					!workspaceUserId ||
																					exportingJson !== null
																				}
																				onClick={() => void downloadInvoiceJson(invoice, "invoice")}
																			>
																				{exportingJson?.invoiceId === invoice.id &&
																				exportingJson.kind === "invoice"
																					? "Downloading JSON…"
																					: "Download JSON"}
																			</Button>
																		) : null}
																		{canExportJson &&
																		!archiveReadOnly &&
																		session?.user &&
																		"isAdmin" in session.user &&
																		session.user.isAdmin === true ? (
																			<Button
																				type="button"
																				size="sm"
																				variant="ghost"
																				disabled={!deviceOnline || exportingJson !== null}
																				onClick={() => void downloadInvoiceJson(invoice, "audit")}
																			>
																				{exportingJson?.invoiceId === invoice.id &&
																				exportingJson.kind === "audit"
																					? "Downloading audit history…"
																					: "Download audit history"}
																			</Button>
																		) : null}
																		<Button
																			type="button"
																			size="sm"
																			variant="ghost"
																			disabled={!canEdit}
																			onClick={() => {
																				if (canEdit) openEditDialog(invoice)
																			}}
																		>
																			<HugeiconsIcon icon={Edit} className="mr-2 h-4 w-4" />
																			Edit
																		</Button>
																		<Button
																			type="button"
																			size="sm"
																			variant="ghost"
																			disabled={!canPost || postMutation.isPending}
																			onClick={() => {
																				if (canPost) void postInvoice(invoice)
																			}}
																		>
																			<HugeiconsIcon
																				icon={TaskDone01Icon}
																				className="mr-2 h-4 w-4"
																			/>
																			Post
																		</Button>
																		<Button
																			type="button"
																			size="sm"
																			variant="ghost"
																			disabled={!canShare}
																			onClick={() => openBuyerSharing(invoice, true)}
																		>
																			Copy buyer link
																		</Button>
																		<Button
																			type="button"
																			size="sm"
																			variant="ghost"
																			disabled={
																				!Number.isSafeInteger(invoice.id) || invoice.id <= 0
																			}
																			onClick={() => openDeliveryHistory(invoice)}
																		>
																			Delivery history
																		</Button>
																		<Button
																			type="button"
																			size="sm"
																			variant="ghost"
																			disabled={
																				!canShare ||
																				!deviceOnline ||
																				sendBuyer.isPending ||
																				sendingInvoiceId !== null
																			}
																			onClick={() => void sendInvoiceToBuyer(invoice)}
																		>
																			{sendingInvoiceId === invoice.id
																				? "Sending…"
																				: buyerEmailDeliveryLabel(invoice, false) === "Email failed"
																					? "Retry email"
																					: "Send to buyer"}
																		</Button>
																	</RowActionsMenu>
																</div>
															</TableCell>
														</TableRow>
													)
												})}
										{invoiceListUnavailable ? (
											<TableRow>
												<TableCell
													colSpan={invoiceColumnCount}
													className="text-muted-foreground h-24 text-center"
												>
													Invoice records are currently unavailable. Use Retry invoices to load
													them.
												</TableCell>
											</TableRow>
										) : null}
										{!isInvoiceDataLoading && !invoiceListUnavailable && invoices.length === 0 ? (
											<TableRow>
												<TableCell
													colSpan={invoiceColumnCount}
													className="text-muted-foreground h-24 text-center"
												>
													{statusFilter === "incomplete_drafts"
														? "No incomplete drafts match these filters."
														: `No ${documentTitle.toLowerCase()} records found.`}
												</TableCell>
											</TableRow>
										) : null}
									</TableBody>
								</Table>
								{!invoiceListUnavailable ? (
									<RecordPagination
										{...invoicePagination}
										itemLabel={documentTitle.toLowerCase()}
										compact
									/>
								) : null}
							</div>
						</section>
						<div
							id="invoice-register-details"
							data-invoice-review-panel=""
							ref={reviewPanelRef}
							inert={!reviewInvoice}
							tabIndex={-1}
							className="min-w-0 scroll-mt-20 outline-none"
						>
							<div data-invoice-review-clip="">
								{reviewPanelInvoice ? (
									<InvoiceReviewCard
										key={reviewPanelInvoice.id}
										invoiceNumber={invoiceNumber(reviewPanelInvoice)}
										qrIssued={canShareBuyerInvoice(reviewPanelInvoice)}
										qrInvoiceId={
											Number.isSafeInteger(reviewPanelInvoice.id) &&
											reviewPanelInvoice.id > 0 &&
											!reviewPanelInvoice.pendingSync &&
											reviewPanelInvoice.status !== "draft"
												? reviewPanelInvoice.id
												: undefined
										}
										customerName={registerCustomerName(reviewPanelInvoice)}
										statusLabel={registerStatusLabel(reviewPanelInvoice)}
										creditLabel={registerCreditLabel(reviewPanelInvoice) ?? undefined}
										credited={
											reviewPanelInvoice.creditedAmount
												? formatCurrency(reviewPanelInvoice.creditedAmount)
												: undefined
										}
										paid={
											displayInvoiceStatus(reviewPanelInvoice) === "submitted" &&
											!isUnconfirmedHistoricalInvoice(reviewPanelInvoice)
										}
										issued={formatDate(reviewPanelInvoice.transactionDate)}
										issuedLabel={
											isUnconfirmedHistoricalInvoice(reviewPanelInvoice) &&
											reviewPanelInvoice.evidenceType === "client_ledger_extract"
												? "Source record date"
												: reviewPanelInvoice.status === "draft"
													? "Draft date"
													: undefined
										}
										total={formatCurrency(reviewPanelInvoice.netAmount)}
										totalLabel={
											isUnconfirmedHistoricalInvoice(reviewPanelInvoice)
												? "Source amount"
												: undefined
										}
										balance={
											isUnconfirmedHistoricalInvoice(reviewPanelInvoice)
												? "Unconfirmed"
												: formatCurrency(reviewPanelInvoice.balanceDue)
										}
										delivery={
											buyerEmailDeliveryLabel(
												reviewPanelInvoice,
												sendingInvoiceId === reviewPanelInvoice.id
											) ?? buyerDeliveryLabel(null)
										}
										viewedVia={reviewPanelInvoice.buyerAccessModes
											?.map(mode => deliveryHistoryLabels[mode])
											.join(", ")}
										salesChannel={reviewPanelInvoice.salesChannel}
										vatRemittance={
											deviceOnline &&
											reviewPanelInvoice.vatOnLocalSales &&
											reviewPanelInvoice.vatOnLocalSales.remittance !== "seller_b2c" &&
											["posted", "partially_paid", "paid"].includes(reviewPanelInvoice.status)
												? {
														invoiceId: reviewPanelInvoice.id,
														remittance: reviewPanelInvoice.vatOnLocalSales.remittance,
														canEdit:
															!archiveReadOnly &&
															Boolean(workspaceBranchId) &&
															reviewPanelInvoice.branchId === workspaceBranchId,
													}
												: undefined
										}
										collections={
											!archiveReadOnly &&
											deviceOnline &&
											workspaceUserId &&
											typeof workspaceCompanyId === "string" &&
											workspaceBranchId &&
											reviewPanelInvoice.branchId === workspaceBranchId &&
											reviewPanelInvoice.recordOrigin !== "historical" &&
											!reviewPanelInvoice.manualSerial &&
											reviewPanelInvoice.salesType === "credit" &&
											["posted", "partially_paid", "paid"].includes(reviewPanelInvoice.status)
												? {
														invoiceId: reviewPanelInvoice.id,
														workspaceUserId,
														workspaceCompanyId,
														balanceDue: reviewPanelInvoice.balanceDue,
													}
												: undefined
										}
										onClose={() => closeInvoiceReview(reviewPanelInvoice.id)}
										onOpenInvoice={() => setDetailId(reviewPanelInvoice.id)}
										onPost={
											reviewPanelInvoice.status === "draft" &&
											reviewPanelInvoice.recordOrigin !== "historical" &&
											!reviewPanelInvoice.pendingSync &&
											!incompleteDraftFields(reviewPanelInvoice).length &&
											deviceOnline &&
											!archiveReadOnly
												? () => void postInvoice(reviewPanelInvoice)
												: undefined
										}
										posting={postMutation.isPending}
										onViewQr={
											canShareBuyerInvoice(reviewPanelInvoice)
												? () => openBuyerSharing(reviewPanelInvoice)
												: undefined
										}
									/>
								) : null}
							</div>
						</div>
					</div>
				</div>

				<Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
					<DialogContent className="flex h-[90dvh] max-h-[90dvh] min-h-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(92vw,90rem)]">
						<DialogHeader className="shrink-0 border-b px-4 py-3 pr-10 text-left sm:px-6 sm:pr-10">
							<DialogTitle>
								{isHistoricalRecord
									? `${formMode === "edit" ? "Edit" : "Create"} Historical Record`
									: formMode === "edit"
										? `Edit ${documentTitle} Draft`
										: `Create ${documentTitle}`}
							</DialogTitle>
						</DialogHeader>

						<div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 sm:px-6 xl:overflow-hidden">
							<div className="grid min-w-0 gap-6 xl:h-full xl:min-h-0 xl:grid-cols-2">
								<div className="min-w-0 space-y-5 xl:min-h-0 xl:overflow-y-auto">
									<DialogDescription>
										{isHistoricalRecord
											? "Preserve an existing source record. Saving keeps it unconfirmed and does not issue a new invoice or record a collection."
											: formMode === "edit"
												? "Save your changes, or save and post. Posting gives this invoice the next invoice number."
												: "This saves a draft with no invoice number. The next invoice number is given when you post it."}
									</DialogDescription>

									{invoiceSettingsError ? (
										<div
											role="alert"
											className="border-destructive/30 bg-destructive/5 space-y-3 rounded-md border p-3 text-sm"
										>
											<p>{invoiceSettingsError}</p>
											<Button
												type="button"
												variant="outline"
												size="sm"
												onClick={() => {
													if (templateSettingsError) {
														void templateQuery.refetch()
														if (previewLayoutType !== "vat_invoice")
															void layoutTemplateQuery.refetch()
													} else if (issuingScopeError || setupOptionsError)
														setSettingsAttempt(value => value + 1)
													else setNumberingAttempt(value => value + 1)
												}}
											>
												Retry invoice settings
											</Button>
										</div>
									) : null}
									{invoiceNumberLengthError ? (
										<p role="alert" className="text-destructive text-sm">
											{invoiceNumberLengthError}{" "}
											<a
												href="/accounting/receipt-template"
												className="underline underline-offset-4"
											>
												Open Invoice Template
											</a>
										</p>
									) : null}
									{!isHistoricalRecord && formMode === "create" && invoiceSeriesLoading ? (
										<p role="status" className="text-muted-foreground text-xs">
											{matchingInvoiceSeries ? "Refreshing" : "Loading"}{" "}
											{invoiceDocumentLabel(formState.documentType)} numbering…
										</p>
									) : null}
									{!isHistoricalRecord &&
									formMode === "create" &&
									invoiceSeriesSetupMessage &&
									!matchingInvoiceSeries ? (
										<div className="space-y-3">
											<p role="status" className="text-muted-foreground text-sm">
												{invoiceSeriesSetupMessage}
											</p>
											{usesBranchSeries ? (
												<a className="text-primary underline" href="/settings/branches">
													Open Branch &amp; Numbering
												</a>
											) : (
												<InvoiceSeriesSetup
													companyId={formState.companyId}
													documentType={formState.documentType}
													canConfigure={Boolean(
														session?.user &&
														"isAdmin" in session.user &&
														session.user.isAdmin === true
													)}
													digits={
														matchingTemplate
															? normalizeInvoiceNumberDigits(matchingTemplate.invoiceNumberDigits)
															: undefined
													}
													rangeOnly
													onSaved={handleNumberingSaved}
												/>
											)}
										</div>
									) : null}
									{!setupOptionsLoading && !setupOptionsError && setupOptions.taxes.length === 0 ? (
										<p className="text-muted-foreground text-sm">
											No active tax treatments are configured.{" "}
											<a
												href="/accounting/tax-configuration"
												className="text-primary underline underline-offset-4"
											>
												Open Tax Configuration
											</a>{" "}
											to add the treatments your company uses.
										</p>
									) : null}

									<section className="space-y-4 rounded-md border p-4">
										<div className="flex items-center justify-between gap-3">
											<div className="text-sm font-semibold">
												{isHistoricalRecord ? "Historical Source" : "Primary Invoice"}
											</div>
											<div className="text-muted-foreground text-xs font-medium">
												{isHistoricalRecord ? "Unconfirmed draft" : "Draft"}
											</div>
										</div>
										<div className="grid gap-4 md:grid-cols-2">
											{isHistoricalRecord ? (
												<div className="min-w-0 space-y-2 md:col-span-2">
													<Label htmlFor="invoice-number">
														{isLedgerExtract
															? "Source Document Reference (if supplied)"
															: "Original Official Invoice No. (if supplied)"}
													</Label>
													<Input
														id="invoice-number"
														onChange={event => updateForm("invoiceNo", event.target.value)}
														placeholder="Leave blank when the source does not provide it"
														value={formState.invoiceNo}
														className="bg-muted/50 font-medium"
													/>
													<p className="text-muted-foreground text-xs">
														{isLedgerExtract
															? "Copy the source document reference literally. Its original document type remains unconfirmed."
															: "Copy only the number printed on the original invoice. A ledger reference is not an official invoice number."}
													</p>
												</div>
											) : null}
											{showIssuingBranch || draftBranchIdentityError ? (
												<div className="min-w-0 space-y-2 md:col-span-2">
													{showIssuingBranch ? (
														<>
															<Label htmlFor="invoice-branch">Issuing branch</Label>
															{branchWorkspace ? (
																<Input
																	id="invoice-branch"
																	readOnly
																	value={workspaceIssuingBranchLabel}
																/>
															) : setupOptionsLoading ? (
																<p role="status" className="text-muted-foreground text-sm">
																	Loading branches…
																</p>
															) : setupOptionsError ? (
																<p role="alert" className="text-destructive text-sm">
																	{setupOptionsError}
																</p>
															) : setupOptions.branches.length === 0 ? (
																<p className="text-muted-foreground text-sm">
																	No branch is set up yet. Add one in{" "}
																	<a className="text-primary underline" href="/settings/branches">
																		Settings
																	</a>
																	.
																</p>
															) : (
																<Select
																	value={formState.branchId}
																	disabled={hasNumberedDraft || isRecordedBenefitMode}
																	onValueChange={value => updateForm("branchId", value ?? "")}
																>
																	<SelectTrigger id="invoice-branch" className="h-9 w-full">
																		<SelectValue placeholder="Select a branch">
																			{value => {
																				const branch = setupOptions.branches.find(
																					item => item.id === value
																				)
																				return branch
																					? `${branch.seriesCode || branch.code} · ${branch.name}`
																					: "Select a branch"
																			}}
																		</SelectValue>
																	</SelectTrigger>
																	<SelectContent>
																		{setupOptions.branches.map(branch => (
																			<SelectItem key={branch.id} value={branch.id}>
																				{branch.seriesCode || branch.code} · {branch.name}
																			</SelectItem>
																		))}
																	</SelectContent>
																</Select>
															)}
															<p className="text-muted-foreground text-xs">
																{branchWorkspace
																	? branchWorkspace.branchId === null
																		? "Choose a branch using Branch workspace before creating an invoice."
																		: "This draft belongs to a different branch from the one you have open."
																	: "Choose the issuing branch and its invoice numbering series."}
															</p>
														</>
													) : null}
													{draftBranchIdentityError ? (
														<p role="alert" className="text-destructive text-xs">
															{draftBranchIdentityError}{" "}
															{branchWorkspace?.branchId !== null ? (
																<a className="underline" href="/settings/branches">
																	Open Branch settings
																</a>
															) : null}
														</p>
													) : null}
												</div>
											) : null}
											{isHistoricalRecord ? (
												<div className="space-y-4 md:col-span-2">
													<div className="space-y-2">
														<Label htmlFor="invoice-evidence-type">Evidence Type</Label>
														<Select
															value={formState.evidenceType}
															onValueChange={value =>
																updateForm("evidenceType", value ?? "client_ledger_extract")
															}
														>
															<SelectTrigger id="invoice-evidence-type">
																<SelectValue>
																	{value =>
																		value === "original_invoice"
																			? "Original invoice"
																			: "Client ledger extract"
																	}
																</SelectValue>
															</SelectTrigger>
															<SelectContent>
																<SelectItem value="client_ledger_extract">
																	Client ledger extract
																</SelectItem>
																<SelectItem value="original_invoice">Original invoice</SelectItem>
															</SelectContent>
														</Select>
													</div>
													<div className="space-y-2">
														<Label htmlFor="invoice-source-provenance">
															Source Workbook / Sheet / Cells or Invoice Reference
														</Label>
														<Textarea
															id="invoice-source-provenance"
															value={formState.sourceReference}
															onChange={event => updateForm("sourceReference", event.target.value)}
															placeholder="Identify the original file, worksheet and exact source cells"
														/>
													</div>
													<div className="space-y-2">
														<Label htmlFor="invoice-historical-vat-registration">
															Seller Tax Registration on Source
														</Label>
														<Select
															value={formState.historicalSellerVatRegistrationType}
															onValueChange={value =>
																updateForm("historicalSellerVatRegistrationType", value ?? "")
															}
														>
															<SelectTrigger id="invoice-historical-vat-registration">
																<SelectValue>
																	{value =>
																		value === "vat"
																			? "VAT-registered"
																			: value === "non_vat"
																				? "NON-VAT"
																				: "Unconfirmed — select only when supported"
																	}
																</SelectValue>
															</SelectTrigger>
															<SelectContent>
																<SelectItem value="non_vat">NON-VAT</SelectItem>
																<SelectItem value="vat">VAT-registered</SelectItem>
															</SelectContent>
														</Select>
														<p className="text-muted-foreground text-xs">
															Use the registration shown by the historical source. Non-VAT filing
															treatment remains unconfirmed.
														</p>
													</div>
													<p role="status" className="bg-muted/40 rounded-md border p-3 text-sm">
														Saved as an unconfirmed historical draft. Review original evidence
														before posting or recording a receipt. Leave unknown customer TIN,
														address and contact details blank.
													</p>
												</div>
											) : null}
											<div className="min-w-0 space-y-2 md:col-span-2">
												<Label htmlFor="invoice-document-type">
													{isLedgerExtract ? "Original Document Type" : "Invoice Type"}
												</Label>
												{isLedgerExtract ? (
													<Input id="invoice-document-type" value="Unconfirmed" readOnly disabled />
												) : (
													<Select
														value={formState.documentType}
														disabled={
															hasNumberedDraft ||
															isRecordedBenefitMode ||
															allowedDocumentTypes.length < 2
														}
														onValueChange={value =>
															updateForm("documentType", value ?? "sales_invoice")
														}
													>
														<SelectTrigger id="invoice-document-type" className="h-10 w-full">
															<SelectValue placeholder="Choose invoice type">
																{value =>
																	invoiceDocumentTypeOptions.find(option => option.value === value)
																		?.label ?? "Choose invoice type"
																}
															</SelectValue>
														</SelectTrigger>
														<SelectContent>
															{allowedDocumentTypes.map(option => (
																<SelectItem key={option.value} value={option.value}>
																	<div className="flex flex-col items-start gap-0.5">
																		<span>{option.label}</span>
																		<span className="text-muted-foreground text-xs">
																			{option.description}
																		</span>
																	</div>
																</SelectItem>
															))}
														</SelectContent>
													</Select>
												)}
												<p className="text-muted-foreground text-xs">
													{isLedgerExtract
														? "The ledger does not establish whether the original was an invoice or an official receipt."
														: "This prints as the prominent invoice heading and determines the document series."}
												</p>
											</div>
											<div className="min-w-0 space-y-2">
												<Label htmlFor="invoice-company">Company</Label>
												<Input
													id="invoice-company"
													value={companyName || "Loading company profile…"}
													readOnly
													disabled
													aria-describedby="invoice-company-help"
												/>
												<p id="invoice-company-help" className="text-muted-foreground text-xs">
													Locked to your company profile.
												</p>
											</div>
											<div className="min-w-0 space-y-2">
												<Label htmlFor="invoice-date">
													{isLedgerExtract
														? "Source Record Date"
														: isHistoricalRecord
															? "Original Invoice Date"
															: isManualPaperRecord
																? "Original Paper Invoice Date"
																: "Invoice Date (system-managed)"}
												</Label>
												<Input
													id="invoice-date"
													disabled={isRecordedBenefitMode || !isSourceDatedRecord}
													type="date"
													value={formState.transactionDate}
													readOnly={!isSourceDatedRecord}
													aria-describedby="invoice-date-help"
													onChange={
														isSourceDatedRecord
															? event => updateForm("transactionDate", event.target.value)
															: undefined
													}
												/>
												<p id="invoice-date-help" className="text-muted-foreground text-xs">
													{isSourceDatedRecord
														? isLedgerExtract
															? "Enter the date recorded in the source ledger."
															: "Enter the date printed on the original invoice."
														: "Philippine date preview only. The server sets the final date when the electronic invoice is issued."}
												</p>
											</div>

											<div className="min-w-0 space-y-2">
												<Label htmlFor="invoice-sales-type">
													{isLedgerExtract ? "Settlement" : "Sales Type"}
												</Label>
												{isLedgerExtract ? (
													<Input id="invoice-sales-type" value="Unconfirmed" readOnly disabled />
												) : (
													<Select
														value={formState.salesType}
														disabled={isRecordedBenefitMode}
														onValueChange={value =>
															updateForm("salesType", value === "credit" ? "credit" : "cash")
														}
													>
														<SelectTrigger id="invoice-sales-type" className="h-9 w-full">
															<SelectValue>
																{value =>
																	value === "credit"
																		? "Charge Sales"
																		: value === "cash"
																			? "Cash Sales"
																			: "Select sales type"
																}
															</SelectValue>
														</SelectTrigger>
														<SelectContent>
															<SelectItem value="cash">Cash Sales</SelectItem>
															<SelectItem value="credit">Charge Sales</SelectItem>
														</SelectContent>
													</Select>
												)}
											</div>
											{!isHistoricalRecord && !isManualPaperRecord ? (
												<div className="min-w-0 space-y-2">
													<Label htmlFor="invoice-sales-channel">Sales channel</Label>
													<select
														id="invoice-sales-channel"
														className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
														value={formState.salesChannel || "physical"}
														onChange={event => updateForm("salesChannel", event.target.value)}
													>
														<option value="physical">Physical store</option>
														<option value="online">Online store</option>
													</select>
												</div>
											) : null}
											{showLocalSalesTreatment ? (
												<InvoiceLocalSalesTreatment
													value={localSalesRemittance}
													onChange={value =>
														setFormState(current => ({
															...current,
															vatOnLocalSalesRemittance: value,
														}))
													}
													disabled={!deviceOnline || isRecordedBenefitMode || setupOptionsLoading}
													eligible={Boolean(setupOptions.rbeTaxRegime)}
													buyerType={vatLocalSalesBuyerType(selectedCustomer?.type)}
												/>
											) : null}
											<div className="min-w-0 space-y-2">
												<Label htmlFor="invoice-price-basis">Price Basis</Label>
												{isLedgerExtract ? (
													<Input
														id="invoice-price-basis"
														value="Aggregate source amount"
														readOnly
														disabled
													/>
												) : sellerIsNonVat && !localSalesRemittance ? (
													<Input
														id="invoice-price-basis"
														value="No VAT — selling price"
														readOnly
														disabled
													/>
												) : (
													<Select
														value={formState.priceBasis}
														disabled={isRecordedBenefitMode}
														onValueChange={value => updateForm("priceBasis", value ?? "inclusive")}
													>
														<SelectTrigger id="invoice-price-basis" className="h-9 w-full">
															<SelectValue>
																{value =>
																	value === "exclusive" ? "VAT Exclusive" : "VAT Inclusive"
																}
															</SelectValue>
														</SelectTrigger>
														<SelectContent>
															<SelectItem value="inclusive">VAT Inclusive</SelectItem>
															<SelectItem value="exclusive">VAT Exclusive</SelectItem>
														</SelectContent>
													</Select>
												)}
												<p className="text-muted-foreground text-xs">
													{isLedgerExtract
														? "Copy the recorded face amount. Original invoice unit prices remain unconfirmed."
														: sellerIsNonVat && !localSalesRemittance
															? "The entered price is the selling price. No VAT is added or extracted."
															: "Applies to every line in this invoice."}
												</p>
											</div>
											<div className="min-w-0 space-y-2">
												<Label htmlFor="invoice-tax-treatment">Tax Treatment</Label>
												<Select
													value={formState.taxConfigId || "__per_line__"}
													disabled={isRecordedBenefitMode}
													onValueChange={value => updateForm("taxConfigId", value ?? "")}
												>
													<SelectTrigger id="invoice-tax-treatment" className="h-9 w-full">
														<SelectValue placeholder="Select tax treatment">
															{value => {
																if (value === "__per_line__")
																	return "Mixed / per-line tax treatments"
																const tax = invoiceTaxOptions.find(item => item.id === value)
																return tax
																	? taxTreatmentLabel(tax, sellerIsNonVat)
																	: "Select tax treatment"
															}}
														</SelectValue>
													</SelectTrigger>
													<SelectContent>
														<SelectItem value="__per_line__">
															Mixed / per-line tax treatments
														</SelectItem>
														{invoiceTaxOptions.map(tax => (
															<SelectItem key={tax.id} value={tax.id}>
																{taxTreatmentLabel(tax, sellerIsNonVat)}
															</SelectItem>
														))}
													</SelectContent>
												</Select>
												<p className="text-muted-foreground text-xs">
													{isHistoricalRecord
														? "Record the tax classification shown by the source. Tax filing eligibility remains unconfirmed."
														: localSalesRemittance
															? "Choose the tax treatment for each line. VAT-exempt and zero-rated lines keep their own treatment."
															: sellerIsNonVat
																? "Keep sales classified for percentage tax or exemption. Use Exempt sales when no percentage tax applies, including a valid 8% election."
																: formState.taxConfigId
																	? "Applies to every line. Choose Mixed / per-line tax treatments to use different treatments."
																	: "Choose each line’s tax treatment. VATable, VAT-exempt, and zero-rated sales can share one invoice."}
												</p>
											</div>
											<div className="min-w-0 space-y-2">
												<Label htmlFor="invoice-due-date">Due Date</Label>
												<Input
													id="invoice-due-date"
													type="date"
													value={formState.dueDate}
													disabled={formState.salesType === "cash"}
													aria-describedby="invoice-due-date-help"
													onChange={event => updateForm("dueDate", event.target.value)}
												/>
												<p id="invoice-due-date-help" className="text-muted-foreground text-xs">
													{formState.salesType === "cash"
														? "Not needed for cash sales."
														: "Required when the customer will pay later."}
												</p>
											</div>
										</div>
									</section>

									<section className="space-y-3 rounded-md border p-4">
										<div className="text-sm font-semibold">Customer Information</div>
										<div className="grid gap-4 md:grid-cols-2">
											<div className="min-w-0 space-y-2">
												<Label htmlFor="invoice-customer-name">
													{isHistoricalRecord
														? "Customer Name on Source"
														: buyerOptional
															? "Registered Name (optional)"
															: "Registered Name"}
												</Label>
												<div className="flex gap-2">
													<Input
														id="invoice-customer-name"
														value={formState.customerName}
														onChange={event => updateForm("customerName", event.target.value)}
														placeholder="Select or enter customer name"
														aria-describedby="invoice-customer-help"
													/>
													<Popover open={openCustomerPicker} onOpenChange={setOpenCustomerPicker}>
														<PopoverTrigger
															render={
																<Button
																	type="button"
																	variant="outline"
																	role="combobox"
																	aria-label="Choose existing customer"
																	aria-expanded={openCustomerPicker}
																	className="shrink-0"
																	disabled={setupOptionsLoading}
																>
																	Choose
																</Button>
															}
														/>
														<PopoverContent
															align="start"
															className="w-[min(28rem,calc(100vw-4rem))] p-0"
														>
															<Command>
																<CommandInput placeholder="Search customers by name, TIN, or number..." />
																<CommandList>
																	<CommandEmpty>
																		No matching customers. You can enter a name manually.
																	</CommandEmpty>
																	{selectableCustomers.map(customer => (
																		<CommandItem
																			key={customer.id}
																			value={`${customer.id} ${customer.name} ${customer.customerNo} ${customer.tin}`}
																			onSelect={() => {
																				updateForm("customerId", customer.id)
																				setOpenCustomerPicker(false)
																			}}
																		>
																			<div className="min-w-0">
																				<div className="font-medium">{customer.name}</div>
																				<div className="text-muted-foreground text-xs">
																					{[customer.customerNo, customer.tin]
																						.filter(Boolean)
																						.join(" · ")}
																				</div>
																			</div>
																		</CommandItem>
																	))}
																</CommandList>
															</Command>
														</PopoverContent>
													</Popover>
												</div>
												<p id="invoice-customer-help" className="text-muted-foreground text-xs">
													{buyerOptional
														? "Leave these blank if the buyer gives no details. A VAT-registered buyer needs all three on a sale of ₱1,000 or more."
														: "Choose a saved customer to fill their TIN and address, or enter a name manually."}
												</p>
											</div>
											<div className="min-w-0 space-y-2">
												<Label htmlFor="invoice-customer-tin">
													{isHistoricalRecord ? "TIN" : "TIN (optional)"}
												</Label>
												<Input
													id="invoice-customer-tin"
													value={formState.customerTin}
													onChange={event => updateForm("customerTin", event.target.value)}
													placeholder="000-000-000-000"
												/>
											</div>
											<div className="min-w-0 space-y-2">
												<Label htmlFor="invoice-customer-address">
													{isHistoricalRecord ? "Business Address" : "Business Address (optional)"}
												</Label>
												<Input
													id="invoice-customer-address"
													value={formState.customerAddress}
													onChange={event => updateForm("customerAddress", event.target.value)}
													placeholder="Customer business address"
												/>
											</div>
										</div>
									</section>

									{!isLedgerExtract ? (
										<section
											className="space-y-3 rounded-md border p-4"
											data-testid="beneficiary-identification-editor"
										>
											<div className="space-y-3">
												{!deviceOnline && formMode !== "edit" ? (
													<p role="status" className="bg-muted rounded-md border px-3 py-2 text-sm">
														Save a draft with a local reference. Reconnect to synchronize it, then
														review and post it online for sales reporting.
													</p>
												) : null}
												<div className="grid gap-3 sm:grid-cols-2">
													<div className="space-y-1.5">
														<Label htmlFor="buyer-email">Buyer email</Label>
														<Input
															id="buyer-email"
															type="email"
															autoComplete="email"
															value={formState.buyerEmail}
															placeholder={selectedCustomer?.email || "buyer@example.com"}
															onChange={event => updateForm("buyerEmail", event.target.value)}
														/>
														<p className="text-muted-foreground text-xs">
															Used for e-invoice delivery. A saved customer email is used when this
															is blank.
														</p>
													</div>
													<p className="text-muted-foreground text-xs">
														The buyer is emailed automatically when this invoice is posted.
													</p>
												</div>
												<h3 className="text-sm font-semibold">Beneficiary identification</h3>
												<p className="text-muted-foreground mt-1 text-xs">
													Record the beneficiary’s ID category and number. Identification alone does
													not apply a discount or change VAT.
												</p>
											</div>
											<div className="grid items-end gap-4 md:grid-cols-2">
												<div className="min-w-0 space-y-2">
													<Label htmlFor="invoice-beneficiary-id-type">
														Beneficiary Identification Type
													</Label>
													<Select
														value={formState.beneficiaryIdType || "__none__"}
														disabled={isRecordedBenefitMode}
														onValueChange={value =>
															updateForm("beneficiaryIdType", value ?? "__none__")
														}
													>
														<SelectTrigger id="invoice-beneficiary-id-type" className="w-full">
															<SelectValue>
																{value =>
																	BENEFICIARY_ID_TYPES.includes(value)
																		? beneficiaryTypeLabels[value as BeneficiaryIdType]
																		: "None"
																}
															</SelectValue>
														</SelectTrigger>
														<SelectContent>
															<SelectItem value="__none__">None</SelectItem>
															{BENEFICIARY_ID_TYPES.map(type => (
																<SelectItem
																	key={type}
																	value={type}
																	disabled={isRecordedBenefitMode}
																>
																	{beneficiaryTypeLabels[type]}
																</SelectItem>
															))}
														</SelectContent>
													</Select>
												</div>
												<div className="min-w-0 space-y-2">
													<Label htmlFor="invoice-beneficiary-id-number">
														{getBeneficiaryIdLabel(formState.beneficiaryIdType)}
													</Label>
													<Input
														id="invoice-beneficiary-id-number"
														type="text"
														maxLength={120}
														value={formState.beneficiaryIdNo}
														disabled={isRecordedBenefitMode || !formState.beneficiaryIdType}
														onChange={event => updateForm("beneficiaryIdNo", event.target.value)}
														placeholder="Enter the ID number exactly as recorded"
													/>
												</div>
											</div>
											{formState.oscaPwdIdNo && !formState.beneficiaryIdType ? (
												<p className="text-muted-foreground text-xs">
													OSCA / SC / PWD ID No. (type not recorded): {formState.oscaPwdIdNo}
												</p>
											) : null}
											{isRecordedBenefitMode ? (
												<p className="text-muted-foreground text-xs">
													Reverify the recorded benefits before changing beneficiary identification.
												</p>
											) : null}
										</section>
									) : null}

									{!isHistoricalRecord ? (
										<section
											className="space-y-3 rounded-md border p-4"
											data-testid="invoice-statutory-benefits"
										>
											{isRecordedBenefitMode ? (
												<div className="space-y-3" data-testid="recorded-statutory-benefit-mode">
													<h3 className="text-sm font-semibold">Recorded statutory benefits</h3>
													<p className="text-muted-foreground text-sm">
														The saved amounts and benefit evidence are preserved. Reverify before
														changing prices, ordinary discounts, taxes, or beneficiary
														identification. Current catalog settings do not reprice this invoice.
													</p>
													<div className="flex flex-wrap gap-2">
														<Button
															type="button"
															variant="outline"
															onClick={() => beginStatutoryBenefitReview(true)}
														>
															Reverify / Recalculate benefits
														</Button>
														<Button
															type="button"
															variant="outline"
															onClick={() => beginStatutoryBenefitReview(false)}
														>
															Review without statutory benefits
														</Button>
													</div>
												</div>
											) : (
												<>
													<label className="flex items-start gap-3 text-sm font-medium">
														<input
															type="checkbox"
															id="invoice-discount-enabled"
															className="mt-1 size-4"
															checked={formState.benefitMode === "apply"}
															onChange={event => beginStatutoryBenefitReview(event.target.checked)}
														/>
														<span>Apply verified statutory benefits to eligible items</span>
													</label>
													<p className="text-muted-foreground text-xs">
														Reviewed item classifications and verified beneficiary context determine
														the benefit for each line. Identification alone does not apply a
														discount. Ordinary promotions are compared rather than added to
														statutory discounts.
													</p>
													{formState.benefitMode === "apply" ? (
														<>
															<StatutoryBenefitVerificationFields
																value={formState.statutoryBenefitVerification}
																beneficiaryType={formState.beneficiaryIdType}
																categoryCodes={requestedBenefitPolicies}
																onChange={value =>
																	setFormState(current => ({
																		...current,
																		statutoryBenefitVerification: value,
																	}))
																}
															/>
															<div className="grid gap-4 md:grid-cols-2">
																<div className="space-y-2">
																	<Label htmlFor="invoice-discount-card-name">
																		Beneficiary Name
																	</Label>
																	<Input
																		id="invoice-discount-card-name"
																		value={formState.discountCardName}
																		onChange={event =>
																			updateForm("discountCardName", event.target.value)
																		}
																	/>
																</div>
																<div className="space-y-2">
																	<Label htmlFor="invoice-discount-card-address">
																		Beneficiary Address
																	</Label>
																	<Input
																		id="invoice-discount-card-address"
																		value={formState.discountCardAddress}
																		onChange={event =>
																			updateForm("discountCardAddress", event.target.value)
																		}
																	/>
																</div>
															</div>
															{editorTotals.benefitErrors.length ? (
																<p
																	className="text-sm text-amber-800 dark:text-amber-200"
																	role="status"
																>
																	{editorTotals.benefitErrors[0]}
																</p>
															) : null}
														</>
													) : null}
												</>
											)}
											{formState.recordedBenefitInvoice && !isRecordedBenefitMode ? (
												<label className="flex items-start gap-2 border-t pt-3 text-sm">
													<input
														id="invoice-benefit-ordinary-inputs-reviewed"
														type="checkbox"
														className="mt-1 size-4"
														checked={formState.ordinaryBenefitInputsReviewed}
														onChange={event =>
															setFormState(current => ({
																...current,
																ordinaryBenefitInputsReviewed: event.target.checked,
															}))
														}
													/>
													<span>
														Original prices, ordinary promotional discounts, and tax treatments
														reviewed. Missing legacy source facts must be entered before
														recalculation.
													</span>
												</label>
											) : null}
										</section>
									) : null}

									{isLedgerExtract ? (
										<section
											className="space-y-4 rounded-md border p-4"
											data-testid="aggregate-ledger-editor"
										>
											<h3 className="text-sm font-semibold">
												{formState.lineItems.length === 1
													? "One aggregate ledger record"
													: "Aggregate ledger records"}
											</h3>
											<p className="text-muted-foreground text-sm">
												Original invoice itemization is unconfirmed. The source amount does not
												establish physical quantities or unit prices.
											</p>
											{formState.lineItems.map((line, index) => (
												<div key={line.id} className="space-y-3">
													<div className="space-y-2">
														<Label htmlFor={`invoice-line-${index}-articles`}>
															Literal description on source
														</Label>
														<Textarea
															id={`invoice-line-${index}-articles`}
															value={line.description}
															onChange={event =>
																updateLine(line.id, "description", event.target.value)
															}
															placeholder="Copy the ledger description without adding itemization"
														/>
													</div>
													<div className="space-y-2">
														<Label htmlFor={`invoice-line-${index}-source-amount`}>
															Aggregate source amount
														</Label>
														<Input
															id={`invoice-line-${index}-source-amount`}
															inputMode="decimal"
															value={line.unitPrice}
															onChange={event =>
																updateLine(line.id, "unitPrice", event.target.value)
															}
															placeholder="Exact amount recorded in the ledger"
														/>
													</div>
												</div>
											))}
										</section>
									) : (
										<fieldset disabled={isRecordedBenefitMode} className="min-w-0">
											<section className="space-y-4 rounded-xl border p-3 sm:p-4">
												<div className="flex flex-wrap items-center justify-between gap-3">
													<div className="text-sm font-semibold">
														{formState.documentType === "service_invoice"
															? "Nature of Service"
															: "Item Description"}
													</div>
													<Button type="button" variant="outline" size="sm" onClick={addLine}>
														<HugeiconsIcon icon={PlusSignIcon} className="size-4" />
														Add line item
													</Button>
												</div>
												<p className="text-muted-foreground text-xs">
													Enter the quantity and unit price for each item. Amounts and invoice
													totals update as you edit.
													{!sellerIsNonVat || localSalesRemittance
														? formState.priceBasis === "inclusive"
															? " Line amounts include VAT."
															: " Line amounts exclude VAT; VAT is added in the summary."
														: " No VAT is charged."}
												</p>
												<div
													className="overflow-hidden rounded-xl border"
													data-testid="sales-invoice-editor-table"
												>
													<Table sizing="natural" className="block w-full">
														<TableHeader className="hidden">
															<TableRow>
																<TableHead className="w-24">Qty</TableHead>
																<TableHead className="w-28">Unit</TableHead>
																<TableHead>
																	{formState.documentType === "service_invoice"
																		? "Nature of Service"
																		: "Item Description"}
																</TableHead>
																<TableHead className="w-36 text-right">Unit Price</TableHead>
																<TableHead className="w-36 text-right">Amount</TableHead>
																<TableHead className="w-12">
																	<span className="sr-only">Actions</span>
																</TableHead>
															</TableRow>
														</TableHeader>
														<TableBody className="block">
															{formState.lineItems.map((line, index) => {
																const lineAmount = isRecordedBenefitMode
																	? formState.recordedBenefitInvoice?.lineItems[index]?.netAmount
																	: localSalesRemittance
																		? localSalesPreview.data?.lines[index]?.netAmount
																		: editorTotals.lines[index]?.netAmount
																const hasReadableAmounts = isRecordedBenefitMode
																	? lineAmount !== undefined && Number.isFinite(Number(lineAmount))
																	: editorTotals.lines[index]?.isComplete === true
																const documentItems = setupOptions.items.filter(item => {
																	if (!itemMatchesDocumentType(item, formState.documentType))
																		return false
																	if (item.id === line.productServiceId) return true
																	return !formState.lineItems.some(
																		otherLine =>
																			otherLine.id !== line.id &&
																			otherLine.productServiceId === item.id
																	)
																})
																const selectedItem = setupOptions.items.find(
																	item => item.id === line.productServiceId
																)
																return (
																	<TableRow
																		key={line.id}
																		data-testid="sales-invoice-line"
																		className="grid min-w-0 grid-cols-2 gap-3 border-b p-3 last:border-b-0 sm:p-4"
																	>
																		<TableCell className="order-2 block p-0 align-top">
																			<div className="text-muted-foreground mb-1 text-xs font-medium">
																				Quantity
																			</div>
																			<Input
																				id={`invoice-line-${index}-quantity`}
																				aria-label={`Quantity line ${index + 1}`}
																				type="number"
																				min="0.0001"
																				step="0.0001"
																				value={line.quantity}
																				placeholder="Enter quantity"
																				aria-invalid={line.quantity.trim() === ""}
																				className={`h-10 rounded-md text-base sm:h-9 sm:text-sm ${line.quantity.trim() === "" ? "border-amber-500/60 bg-amber-500/5" : ""}`}
																				onChange={event =>
																					updateLine(line.id, "quantity", event.target.value)
																				}
																			/>
																		</TableCell>
																		<TableCell className="order-3 block p-0 align-top">
																			<div className="text-muted-foreground mb-1 text-xs font-medium">
																				Unit
																			</div>
																			<Select
																				value={line.unit}
																				onValueChange={value =>
																					updateLine(line.id, "unit", value ?? "")
																				}
																			>
																				<SelectTrigger
																					id={`invoice-line-${index}-unit`}
																					aria-label={`Unit line ${index + 1}`}
																					className="h-9 w-full"
																				>
																					<SelectValue placeholder="Select unit" />
																				</SelectTrigger>
																				<SelectContent>
																					{[...new Set([...invoiceUnitOptions, line.unit])]
																						.filter(Boolean)
																						.map(unit => (
																							<SelectItem key={unit} value={unit}>
																								{unit}
																							</SelectItem>
																						))}
																				</SelectContent>
																			</Select>
																		</TableCell>
																		<TableCell className="order-first col-span-2 block p-0 align-top">
																			<div className="text-muted-foreground mb-1 text-xs font-medium">
																				{formState.documentType === "service_invoice"
																					? "Service"
																					: "Product"}{" "}
																				catalog link (optional)
																			</div>
																			<Popover
																				open={openProductServiceLineId === line.id}
																				onOpenChange={open =>
																					setOpenProductServiceLineId(open ? line.id : null)
																				}
																			>
																				<PopoverTrigger
																					render={
																						<Button
																							type="button"
																							variant="outline"
																							role="combobox"
																							aria-expanded={openProductServiceLineId === line.id}
																							disabled={isHistoricalRecord}
																							aria-label={`${formState.documentType === "service_invoice" ? "Service" : "Product"} line ${index + 1}`}
																							className="mb-2 h-9 w-full justify-start overflow-hidden px-3 text-left font-normal"
																						>
																							<span className="truncate">
																								{productServiceDisplay(selectedItem) ||
																									"Use invoice description only"}
																							</span>
																						</Button>
																					}
																				></PopoverTrigger>
																				<PopoverContent
																					align="start"
																					className="w-[min(32rem,calc(100vw-4rem))] p-0"
																				>
																					<Command>
																						<CommandInput
																							placeholder={`Search ${formState.documentType === "service_invoice" ? "services" : "products"} by name...`}
																						/>
																						<CommandList>
																							<CommandEmpty>
																								No matching{" "}
																								{formState.documentType === "service_invoice"
																									? "services"
																									: "products"}{" "}
																								found.
																							</CommandEmpty>
																							{documentItems.map(item => (
																								<CommandItem
																									key={item.id}
																									value={`${item.name} ${item.sku} ${item.description}`}
																									onSelect={() => {
																										updateLine(line.id, "productServiceId", item.id)
																										setOpenProductServiceLineId(null)
																									}}
																								>
																									<div className="min-w-0">
																										<div className="truncate font-medium">
																											{item.name}
																										</div>
																									</div>
																								</CommandItem>
																							))}
																						</CommandList>
																					</Command>
																					<div className="border-t p-2">
																						<Button
																							type="button"
																							variant="ghost"
																							className="mb-2 w-full"
																							onClick={() => {
																								updateLine(line.id, "productServiceId", "")
																								setOpenProductServiceLineId(null)
																							}}
																						>
																							Use invoice description only
																						</Button>
																						<Button
																							type="button"
																							variant="outline"
																							disabled={isHistoricalRecord}
																							className="w-full"
																							onClick={() => {
																								setOpenProductServiceLineId(null)
																								setCreateItemLineId(line.id)
																							}}
																						>
																							+ Create{" "}
																							{formState.documentType === "service_invoice"
																								? "Service"
																								: "Product"}
																						</Button>
																					</div>
																				</PopoverContent>
																			</Popover>
																			<div className="text-muted-foreground mb-1 text-xs font-medium">
																				{formState.documentType === "service_invoice"
																					? "Nature of Service"
																					: "Item Description"}
																			</div>
																			<Textarea
																				id={`invoice-line-${index}-articles`}
																				rows={2}
																				className="min-h-16 resize-y"
																				aria-label={`Articles line ${index + 1}`}
																				value={line.description}
																				onChange={event =>
																					updateLine(line.id, "description", event.target.value)
																				}
																				placeholder={
																					formState.documentType === "service_invoice"
																						? "Describe the nature of service"
																						: "Describe the item"
																				}
																			/>
																			<div className="text-muted-foreground mt-1 text-xs">
																				Enter the description printed on the invoice. A catalog link
																				is optional.
																			</div>
																			<div className="mt-3 space-y-1.5">
																				<Label htmlFor={`invoice-line-${index}-tax-treatment`}>
																					Tax Treatment
																				</Label>
																				<Select
																					value={formState.taxConfigId || line.taxConfigId}
																					disabled={isRecordedBenefitMode}
																					onValueChange={value =>
																						updateLine(line.id, "taxConfigId", value ?? "")
																					}
																				>
																					<SelectTrigger
																						id={`invoice-line-${index}-tax-treatment`}
																						aria-label={`Tax treatment line ${index + 1}`}
																						className="h-9 w-full"
																					>
																						<SelectValue placeholder="Select line tax treatment">
																							{value => {
																								const tax = invoiceTaxOptions.find(
																									option => option.id === value
																								)
																								return tax
																									? taxTreatmentLabel(tax, sellerIsNonVat)
																									: "Select line tax treatment"
																							}}
																						</SelectValue>
																					</SelectTrigger>
																					<SelectContent>
																						{invoiceTaxOptions.map(tax => (
																							<SelectItem key={tax.id} value={tax.id}>
																								{taxTreatmentLabel(tax, sellerIsNonVat)}
																							</SelectItem>
																						))}
																					</SelectContent>
																				</Select>
																				<p
																					className={`text-xs font-medium ${effectiveLineTaxTypes[index] ? "text-muted-foreground" : "text-amber-800 dark:text-amber-200"}`}
																					data-testid={`invoice-line-${index}-effective-tax-treatment`}
																				>
																					Effective tax treatment:{" "}
																					{localSalesPreview.data?.lines[index]?.localSalesVatAmount
																						? "VAT on Local Sales"
																						: invoiceLineTaxTypeLabel(effectiveLineTaxTypes[index])}
																				</p>
																			</div>
																		</TableCell>
																		<TableCell className="order-4 block p-0 align-top">
																			<div className="text-muted-foreground mb-1 text-xs font-medium">
																				Unit Price
																			</div>
																			<Input
																				id={`invoice-line-${index}-unit-price`}
																				aria-label={`Unit price line ${index + 1}`}
																				type="number"
																				min="0"
																				step="0.01"
																				value={line.unitPrice}
																				placeholder="Enter price"
																				aria-invalid={line.unitPrice.trim() === ""}
																				onChange={event =>
																					updateLine(line.id, "unitPrice", event.target.value)
																				}
																				className={`h-10 rounded-md text-right text-base tabular-nums sm:h-9 sm:text-sm ${line.unitPrice.trim() === "" ? "border-amber-500/60 bg-amber-500/5" : ""}`}
																			/>
																			<div className="mt-3 space-y-1.5">
																				<Label
																					htmlFor={`invoice-line-${index}-discount`}
																					className="text-muted-foreground text-xs font-medium"
																				>
																					{isRecordedBenefitMode
																						? "Recorded line reduction"
																						: "Ordinary promotional discount"}
																				</Label>
																				<Input
																					id={`invoice-line-${index}-discount`}
																					aria-label={`Discount line ${index + 1}`}
																					type="number"
																					min="0"
																					step="0.01"
																					value={line.discountAmount}
																					disabled={isRecordedBenefitMode}
																					onChange={event =>
																						updateLine(
																							line.id,
																							"discountAmount",
																							event.target.value
																						)
																					}
																					className="h-10 rounded-md text-right text-base tabular-nums sm:h-9 sm:text-sm"
																				/>
																				{formState.benefitMode === "apply" ? (
																					<div className="mt-3 space-y-2">
																						<label className="flex items-start gap-2 text-xs">
																							<input
																								id={`invoice-line-${index}-exclude-benefit`}
																								type="checkbox"
																								checked={line.excludeFromStatutoryBenefit === true}
																								onChange={event =>
																									updateLine(
																										line.id,
																										"excludeFromStatutoryBenefit",
																										event.target.checked
																									)
																								}
																							/>
																							<span>
																								Exclude whole line from statutory benefits
																								(companion or other use)
																							</span>
																						</label>
																						<p
																							className="text-muted-foreground text-xs"
																							data-testid={`invoice-line-${index}-benefit-decision`}
																						>
																							{editorTotals.benefitDecisions[index]?.reason ||
																								"Complete this line to assess eligibility."}
																						</p>
																					</div>
																				) : null}
																			</div>
																		</TableCell>
																		<TableCell className="order-5 block p-0 text-right align-middle font-medium tabular-nums">
																			<div className="text-muted-foreground mb-1 text-xs font-medium">
																				Calculated amount
																			</div>
																			<div
																				className={
																					hasReadableAmounts
																						? "text-primary text-base font-semibold"
																						: "text-amber-800 dark:text-amber-200"
																				}
																			>
																				{hasReadableAmounts
																					? formatReceiptCurrency(lineAmount!)
																					: "Complete this line"}
																			</div>
																			{line.sourceAmount ? (
																				<div
																					className="text-muted-foreground mt-1 space-y-1 text-[11px] font-normal"
																					data-testid={`invoice-line-${index}-source-amount`}
																				>
																					<p>
																						Scanned amount:{" "}
																						{formatReceiptCurrency(line.sourceAmount)}
																					</p>
																					{hasReadableAmounts &&
																					Math.abs(
																						Number(editorTotals.lines[index]?.netAmount) -
																							Number(line.sourceAmount)
																					) > 0.01 ? (
																						<p className="text-amber-800 dark:text-amber-200">
																							Difference:{" "}
																							{formatReceiptCurrency(
																								(
																									Number(editorTotals.lines[index]?.netAmount) -
																									Number(line.sourceAmount)
																								).toFixed(2)
																							)}
																							. Check the printed tax basis.
																						</p>
																					) : null}
																				</div>
																			) : null}
																			{hasReadableAmounts &&
																			!isRecordedBenefitMode &&
																			editorTotals.lines[index]?.benefit ? (
																				<div
																					className="text-muted-foreground mt-1 space-y-1 text-[11px] font-normal"
																					data-testid={`invoice-line-${index}-benefit-amounts`}
																				>
																					{parseMoney(
																						editorTotals.lines[index]?.benefit?.vatExemptionAmount
																					) > 0 ? (
																						<p>
																							VAT exemption:{" "}
																							{formatReceiptCurrency(
																								editorTotals.lines[index]!.benefit!
																									.vatExemptionAmount
																							)}
																						</p>
																					) : null}
																					<p>
																						{(
																							editorTotals.lines[index]!
																								.benefit as InvoiceCalculatedBenefit & {
																								discountSource?: string
																							}
																						).discountSource === "regular_promotion"
																							? "Regular promotional discount: "
																							: "Statutory discount: "}
																						{formatReceiptCurrency(
																							editorTotals.lines[index]!.benefit!.discountAmount
																						)}
																					</p>
																				</div>
																			) : hasReadableAmounts &&
																			  parseMoney(editorTotals.lines[index]?.discountAmount) >
																					0 ? (
																				<p
																					className="text-muted-foreground mt-1 text-[11px] font-normal"
																					data-testid={`invoice-line-${index}-ordinary-discount`}
																				>
																					Line discount:{" "}
																					{formatReceiptCurrency(
																						editorTotals.lines[index]!.discountAmount
																					)}
																				</p>
																			) : null}
																		</TableCell>
																		<TableCell className="order-6 col-span-2 block p-0 text-right align-middle">
																			<Button
																				type="button"
																				variant="ghost"
																				size="icon"
																				aria-label={`Remove line ${index + 1}`}
																				disabled={formState.lineItems.length === 1}
																				onClick={() => removeLine(line.id)}
																			>
																				<HugeiconsIcon
																					icon={Delete02Icon}
																					className="text-destructive size-4"
																				/>
																			</Button>
																		</TableCell>
																	</TableRow>
																)
															})}
														</TableBody>
													</Table>
												</div>
											</section>
										</fieldset>
									)}

									{!isLedgerExtract && (hasFoodLine || groupDiscountDateReviewRequired) ? (
										<section
											className="space-y-3 rounded-md border p-4"
											aria-labelledby="group-discount-title"
										>
											<div className="space-y-1">
												<h3 id="group-discount-title" className="text-sm font-semibold">
													Shared-bill statutory discount
												</h3>
												<p className="text-muted-foreground text-xs">
													Choose pro-rata by head count, exclusive items or the most expensive meal
													combo, or a separate invoice for one beneficiary. Regular line discounts
													are taken off the bill before the statutory discount.
												</p>
											</div>
											<label className="space-y-1 text-sm">
												Computation
												<select
													className="border-input bg-background h-9 w-full rounded-md border px-2"
													value={formState.groupDiscountMode}
													onChange={event =>
														setFormState(current => ({
															...current,
															groupDiscountMode: event.target.value as GroupDiscountMode,
														}))
													}
												>
													<option value="per_person">By number of persons</option>
													<option value="exclusive_items">
														Exclusive items / most expensive meal
													</option>
													<option value="separate_invoice">Separate invoice per beneficiary</option>
												</select>
											</label>
											<div className="space-y-1.5">
												<Label htmlFor="group-head-count">Head count</Label>
												<Input
													id="group-head-count"
													inputMode="numeric"
													value={formState.groupHeadCount}
													onChange={event => updateForm("groupHeadCount", event.target.value)}
												/>
											</div>
											{formState.groupBeneficiaries.map((beneficiary, index) => (
												<div key={index} className="grid gap-2 sm:grid-cols-2">
													<label className="space-y-1 text-sm">
														Category
														<select
															className="border-input bg-background h-9 w-full rounded-md border px-2"
															value={beneficiary.classification}
															onChange={event =>
																setFormState(current => ({
																	...current,
																	groupBeneficiaries: current.groupBeneficiaries.map(
																		(row, rowIndex) =>
																			rowIndex === index
																				? {
																						...row,
																						classification: event.target.value as BeneficiaryIdType,
																					}
																				: row
																	),
																}))
															}
														>
															<option value="">Choose</option>
															<option value="senior_citizen">Senior Citizen</option>
															<option value="pwd">PWD</option>
															<option value="national_athlete_coach">NAAC</option>
															<option value="solo_parent">Solo Parent</option>
															<option value="medal_of_valor_awardee">MOV awardee</option>
															<option value="medal_of_valor_dependent">MOV dependent</option>
														</select>
													</label>
													<label className="space-y-1 text-sm">
														Name
														<Input
															value={beneficiary.name}
															onChange={event =>
																setFormState(current => ({
																	...current,
																	groupBeneficiaries: current.groupBeneficiaries.map(
																		(row, rowIndex) =>
																			rowIndex === index
																				? { ...row, name: event.target.value }
																				: row
																	),
																}))
															}
														/>
													</label>
													<label className="space-y-1 text-sm">
														ID no.
														<Input
															value={beneficiary.idNo}
															onChange={event =>
																setFormState(current => ({
																	...current,
																	groupBeneficiaries: current.groupBeneficiaries.map(
																		(row, rowIndex) =>
																			rowIndex === index
																				? { ...row, idNo: event.target.value }
																				: row
																	),
																}))
															}
														/>
													</label>
													<label className="space-y-1 text-sm">
														Signature
														<Input
															value={beneficiary.signature}
															onChange={event =>
																setFormState(current => ({
																	...current,
																	groupBeneficiaries: current.groupBeneficiaries.map(
																		(row, rowIndex) =>
																			rowIndex === index
																				? { ...row, signature: event.target.value }
																				: row
																	),
																}))
															}
														/>
													</label>
													<label className="space-y-1 text-sm">
														Exclusive share
														<Input
															inputMode="decimal"
															value={beneficiary.exclusiveShare}
															onChange={event =>
																setFormState(current => ({
																	...current,
																	groupBeneficiaries: current.groupBeneficiaries.map(
																		(row, rowIndex) =>
																			rowIndex === index
																				? { ...row, exclusiveShare: event.target.value }
																				: row
																	),
																}))
															}
														/>
													</label>
													<div className="flex items-end sm:col-span-2">
														<Button
															type="button"
															variant="outline"
															aria-label={`Remove beneficiary ${index + 1}`}
															onClick={() =>
																setFormState(current => ({
																	...current,
																	groupBeneficiaries: current.groupBeneficiaries.filter(
																		(_, rowIndex) => rowIndex !== index
																	),
																}))
															}
														>
															Remove beneficiary
														</Button>
													</div>
												</div>
											))}
											<Button
												type="button"
												variant="outline"
												onClick={() =>
													setFormState(current => ({
														...current,
														groupBeneficiaries: [
															...current.groupBeneficiaries,
															{
																classification: "",
																name: "",
																idNo: "",
																signature: "",
																exclusiveShare: "",
															},
														],
													}))
												}
											>
												Add beneficiary
											</Button>
											{groupDiscountDateReviewRequired ? (
												<div
													className="space-y-2 rounded-md border p-3"
													data-testid="group-discount-date-review"
												>
													<p className="text-sm">
														This group discount was prepared for{" "}
														{editingSourceInvoice?.transactionDate || "an unrecorded date"}. Review
														beneficiary IDs, head count, item prices, discounts and tax treatments
														for today’s Philippine date before confirming.
													</p>
													{!hasFoodLine ? (
														<p className="text-muted-foreground text-xs">
															Review the food item classification and tax setup to recalculate this
															saved group discount.
														</p>
													) : null}
													<Button
														type="button"
														variant="outline"
														disabled={!groupAllocation || !editorTotals.isComplete}
														onClick={() => {
															const today = philippineDatePreview()
															setGroupDiscountReviewedForDate(today)
															setFormState(current => ({ ...current, transactionDate: today }))
															setFormError(null)
														}}
													>
														Reverify group discount for today
													</Button>
													{groupDiscountReviewedForDate === philippineDatePreview() ? (
														<p role="status" className="text-muted-foreground text-xs">
															Group review confirmed for {groupDiscountReviewedForDate}. The server
															determines the final issuance date.
														</p>
													) : null}
												</div>
											) : null}
											{groupAllocation ? (
												<p role="status" className="text-sm">
													{groupAllocation.remarks} Statutory discount{" "}
													{groupAllocation.totalDiscount}. Amount due for the qualified shares{" "}
													{groupAllocation.totalDue}.
												</p>
											) : groupPreview && "error" in groupPreview ? (
												<p role="status" className="text-muted-foreground text-sm">
													{groupPreview.error}
												</p>
											) : null}
										</section>
									) : null}

									{isRecordedBenefitMode && formState.recordedBenefitInvoice ? (
										renderRecordedInvoiceTotals(formState.recordedBenefitInvoice)
									) : !isLedgerExtract ? (
										<section
											className="overflow-hidden rounded-xl border"
											data-testid="sales-invoice-totals"
										>
											<div className="bg-muted/30 border-b px-4 py-3">
												<h3 className="text-sm font-semibold">Sales and amount due</h3>
												<p className="text-muted-foreground mt-1 text-xs">
													Calculated from the line items, price basis and tax treatment.
												</p>
											</div>
											{!editorTotals.isComplete ? (
												<div
													role="status"
													className="border-b border-amber-500/20 bg-amber-500/5 px-4 py-3 text-xs leading-relaxed text-amber-900 dark:text-amber-200"
												>
													<p className="font-semibold">
														Totals are waiting for complete line items
													</p>
													<p className="mt-1">
														{editorTotals.errors[0] ||
															"Enter a valid quantity, price and tax treatment for every line."}
													</p>
												</div>
											) : null}
											<div className="grid md:grid-cols-2 md:divide-x">
												{localSalesRemittance ? (
													localSalesTotals && localSalesPreview.data ? (
														<InvoiceLocalSalesSummary
															totals={localSalesTotals}
															exempt={localSalesPreview.data.vatExemptAmount}
															zeroRated={localSalesPreview.data.zeroRatedAmount}
														/>
													) : (
														<p
															role={localSalesPreview.isError ? "alert" : "status"}
															className="text-muted-foreground px-4 py-3 text-sm"
														>
															{!deviceOnline
																? "Connect to the internet to check VAT on Local Sales totals."
																: !setupOptions.rbeTaxRegime
																	? "Review the seller’s RBE registration to check these totals."
																	: !localSalesBuyerReady
																		? "Select a business buyer with a valid TIN to check these totals."
																		: localSalesPreview.isError
																			? getApiErrorMessage(
																					localSalesPreview.error,
																					"Could not check VAT on Local Sales totals."
																				)
																			: localSalesPreviewInput
																				? "Checking VAT on Local Sales totals…"
																				: "Complete the invoice details to check VAT on Local Sales totals."}
														</p>
													)
												) : (
													<div className="divide-y">
														{(sellerIsNonVat
															? invoiceNonVatBreakdownRows({
																	nonVatSales: editorTotals.nonVatSales,
																	exemptSales: editorTotals.exemptSales,
																})
															: invoiceVatBreakdownRows({
																	vatableSales: groupInvoice
																		? groupInvoice.vatableSales
																		: editorTotals.vatableSales,
																	vatAmount: groupInvoice
																		? groupInvoice.outputVat
																		: editorTotals.vatAmount,
																	vatExemptSales: groupInvoice
																		? groupInvoice.vatExemptSales
																		: editorTotals.vatExemptSales,
																	zeroRatedSales: editorTotals.vatZeroRatedSales,
																})
														).map(([label, value]) => (
															<div
																key={label}
																className="flex items-center justify-between gap-4 px-4 py-3"
															>
																<span className="text-sm font-medium">{label}</span>
																<span className="shrink-0 tabular-nums">
																	{editorTotals.isComplete && value ? formatCurrency(value) : "—"}
																</span>
															</div>
														))}
													</div>
												)}
												<div className="divide-y border-t md:border-t-0">
													{!localSalesRemittance && (
														<>
															{(sellerIsNonVat
																? [["Total Sales", editorTotals.totalSalesVatInclusive]]
																: [
																		[
																			"Total Sales (VAT Inclusive)",
																			editorTotals.totalSalesVatInclusive,
																		],
																		[
																			"Less: VAT",
																			groupInvoice ? groupInvoice.lessVat : editorTotals.lessVat,
																		],
																		[
																			"Amount: Net of VAT",
																			groupInvoice
																				? groupInvoice.amountNetOfVat
																				: editorTotals.amountNetOfVat,
																		],
																	]
															).map(([label, value]) => (
																<div
																	key={label}
																	className="flex items-center justify-between gap-4 px-4 py-3"
																>
																	<span className="text-sm font-medium">{label}</span>
																	<span className="shrink-0 tabular-nums">
																		{editorTotals.isComplete && value ? formatCurrency(value) : "—"}
																	</span>
																</div>
															))}
															<div className="flex items-start justify-between gap-4 px-4 py-3">
																<div>
																	<p className="text-sm font-medium">
																		Less:{" "}
																		{editorTotals.lines.some(
																			line =>
																				line.benefit &&
																				line.benefit.discountSource !== "regular_promotion"
																		)
																			? "Statutory / Line Discounts"
																			: "Line Discounts"}
																		{sellerIsNonVat ? "" : " (net of VAT)"}
																	</p>
																	<p className="text-muted-foreground mt-1 text-xs">
																		{sellerIsNonVat
																			? "Calculated from the line items and their discount basis."
																			: "Net discounts used in the VAT calculation. Entered line discounts and statutory benefit amounts are shown separately."}
																	</p>
																</div>
																<span className="shrink-0 tabular-nums">
																	{groupInvoice
																		? formatCurrency(groupInvoice.statutoryDiscount)
																		: editorTotals.isComplete
																			? formatCurrency(editorTotals.discountBase)
																			: "—"}
																</span>
															</div>
														</>
													)}
													<div className="space-y-2 px-4 py-3">
														<div className="grid grid-cols-[minmax(0,1fr)_minmax(0,8.75rem)] items-center gap-4">
															<Label htmlFor="invoice-withholding-tax">
																{creditableWithholdingTaxLabel}
															</Label>
															<Input
																id="invoice-withholding-tax"
																type="number"
																min="0"
																step="0.01"
																readOnly={isRecordedBenefitMode}
																value={formState.withholdingTax}
																onChange={event => updateForm("withholdingTax", event.target.value)}
																aria-describedby={
																	parseMoney(formState.withholdingTax) > 0
																		? "invoice-withholding-help"
																		: undefined
																}
																className="h-10 rounded-md text-right text-base tabular-nums sm:h-9 sm:text-sm"
															/>
														</div>
														{localSalesRemittance ? (
															<p className="text-muted-foreground text-xs">
																Enter the income tax withheld by the buyer when it applies.
															</p>
														) : null}
														{parseMoney(formState.withholdingTax) > 0 ? (
															<p
																id="invoice-withholding-help"
																className="text-muted-foreground text-xs leading-relaxed"
															>
																{formState.salesType === "cash"
																	? "Cash Sales CWT is applied when the invoice is posted. The cash receipt is the amount due after CWT."
																	: "Charge Sales CWT is settled when payment is recorded."}
															</p>
														) : null}
														{withholdingAllocation.classes.length > 0 && (
															<fieldset
																className="mt-3 space-y-2 rounded-md border p-3"
																aria-describedby="invoice-withholding-allocation-help"
															>
																<legend className="px-1 text-sm font-medium">
																	Withholding by tax class
																</legend>
																<p
																	id="invoice-withholding-allocation-help"
																	className="text-muted-foreground text-xs leading-relaxed"
																>
																	Enter the actual withheld amounts before issuing to enable BIR
																	JSON for this mixed-tax invoice.
																</p>
																{withholdingAllocation.classes.map(({ taxType, label }) => (
																	<div
																		key={taxType}
																		className="grid grid-cols-[minmax(0,1fr)_minmax(0,8.75rem)] items-center gap-3"
																	>
																		<Label htmlFor={`invoice-withholding-${taxType}`}>
																			{label}
																		</Label>
																		<Input
																			id={`invoice-withholding-${taxType}`}
																			inputMode="decimal"
																			placeholder="0.00"
																			value={formState.withholdingTaxAllocation[taxType] ?? ""}
																			onChange={event => {
																				const value = event.target.value
																				setFormState(current => ({
																					...current,
																					withholdingTaxAllocation: {
																						...current.withholdingTaxAllocation,
																						[taxType]: value,
																					},
																				}))
																			}}
																			className="h-10 rounded-md text-right text-base tabular-nums sm:h-9 sm:text-sm"
																		/>
																	</div>
																))}
																{hasEnteredWithholdingAllocation && (
																	<div className="flex items-start justify-between gap-2">
																		{withholdingAllocation.error && (
																			<p role="alert" className="text-destructive text-xs">
																				{withholdingAllocation.error}
																			</p>
																		)}
																		<Button
																			type="button"
																			variant="ghost"
																			size="sm"
																			className="ml-auto shrink-0"
																			onClick={() =>
																				setFormState(current => ({
																					...current,
																					withholdingTaxAllocation: {},
																				}))
																			}
																		>
																			Clear breakdown
																		</Button>
																	</div>
																)}
															</fieldset>
														)}
													</div>
													{!localSalesRemittance && (
														<>
															<div className="flex items-center justify-between gap-4 px-4 py-3">
																<span className="text-sm font-medium">Amount Due</span>
																<span className="shrink-0 tabular-nums">
																	{editorTotals.isComplete
																		? formatCurrency(editorTotals.amountDue)
																		: "—"}
																</span>
															</div>
															{!sellerIsNonVat && (
																<div className="flex items-center justify-between gap-4 px-4 py-3">
																	<span className="text-sm font-medium">Add: VAT</span>
																	<span className="shrink-0 tabular-nums">
																		{groupInvoice
																			? formatCurrency(groupInvoice.outputVat)
																			: editorTotals.isComplete
																				? formatCurrency(editorTotals.additionalVat)
																				: "—"}
																	</span>
																</div>
															)}
															<div className="bg-primary/5 flex items-center justify-between gap-4 px-4 py-4">
																<span className="text-base font-bold">Total Amount Due</span>
																<span className="text-primary text-lg font-bold tabular-nums">
																	{groupInvoice
																		? formatCurrency(groupInvoice.totalDue)
																		: editorTotals.isComplete
																			? formatCurrency(editorTotals.totalAmountDue)
																			: "—"}
																</span>
															</div>
														</>
													)}
												</div>
											</div>
										</section>
									) : null}

									{renderInvoiceDiscountBreakdown({
										statutoryRows: draftStatutoryDiscountBreakdown,
										legacyStatutoryDiscount: isRecordedBenefitMode
											? formState.recordedBenefitInvoice?.scPwdDiscount
											: undefined,
										pending:
											formState.benefitMode === "apply" &&
											!isHistoricalRecord &&
											(!editorTotals.isComplete || editorTotals.benefitErrors.length > 0),
										testId: "draft-invoice-discount-breakdown",
									})}

									{isHistoricalRecord && !sellerIsNonVat ? (
										<section className="space-y-3 rounded-md border p-4">
											<div className="text-sm font-semibold">VAT Recorded on Source</div>
											<p className="text-muted-foreground text-xs">
												Enter the exact VAT for each line only when shown. A blank amount remains
												unconfirmed.
											</p>
											{formState.lineItems.map((line, index) => (
												<div key={line.id} className="space-y-2">
													<Label htmlFor={`invoice-line-${index}-recorded-vat`}>
														Recorded VAT — line {index + 1}
													</Label>
													<Input
														id={`invoice-line-${index}-recorded-vat`}
														inputMode="decimal"
														value={line.recordedVatAmount ?? ""}
														onChange={event =>
															updateLine(line.id, "recordedVatAmount", event.target.value)
														}
														placeholder="Unconfirmed"
													/>
												</div>
											))}
										</section>
									) : null}
									<section className="space-y-3 rounded-md border p-4">
										<Label htmlFor="invoice-reference">Reference invoice</Label>
										<Input
											id="invoice-reference"
											value={formState.referenceInvoiceNo}
											onChange={event => updateForm("referenceInvoiceNo", event.target.value)}
											placeholder="Original invoice number, if this sale replaces one"
										/>
										<p className="text-muted-foreground text-xs">
											Use this when a price or amount increase needs a new sales invoice instead of
											a debit memo.
										</p>
										{isHistoricalRecord ? null : (
											<label className="flex items-center gap-2 text-sm">
												<input
													type="checkbox"
													checked={formState.ownBilling}
													onChange={event =>
														setFormState(current => ({
															...current,
															ownBilling: event.target.checked,
														}))
													}
												/>
												Quanby own billing (subscription or service invoice)
											</label>
										)}
										<Label htmlFor="invoice-notes">Notes</Label>
										<Textarea
											id="invoice-notes"
											value={formState.notes}
											onChange={event => updateForm("notes", event.target.value)}
											placeholder="Internal notes"
										/>
									</section>
								</div>

								<aside className="flex h-[max(0px,calc(90dvh-20rem))] min-h-0 min-w-0 flex-col overflow-hidden xl:h-full">
									<div className="bg-muted/30 flex min-h-0 flex-1 flex-col rounded-md border p-2">
										{isHistoricalRecord ? (
											<div
												className="max-h-full space-y-3 overflow-y-auto"
												data-testid="historical-source-summary"
											>
												<h3 className="font-semibold">Historical Record — Unconfirmed</h3>
												<p className="text-sm">
													{formState.evidenceType === "client_ledger_extract"
														? "Client ledger extract, not an original invoice image."
														: "Original invoice evidence pending review."}
												</p>
												<dl className="space-y-2 text-sm">
													<div>
														<dt className="text-muted-foreground">Customer on source</dt>
														<dd>{formState.customerName || "Not supplied"}</dd>
													</div>
													<div>
														<dt className="text-muted-foreground">
															{isLedgerExtract
																? "Source document reference"
																: "Original official number"}
														</dt>
														<dd>{formState.invoiceNo || "Not supplied"}</dd>
													</div>
													{isLedgerExtract ? (
														<div>
															<dt className="text-muted-foreground">Original document type</dt>
															<dd>Unconfirmed</dd>
															<p>
																{formState.lineItems.length === 1
																	? "One aggregate ledger record"
																	: "Aggregate ledger records"}
																; original invoice itemization unconfirmed.
															</p>
															{formState.lineItems.map(line => (
																<p key={line.id}>
																	{line.description || "Description not supplied"}
																</p>
															))}
														</div>
													) : null}
													<div>
														<dt className="text-muted-foreground">
															{formState.evidenceType === "client_ledger_extract"
																? "Source record date"
																: "Original invoice date"}
														</dt>
														<dd>{formState.transactionDate || "Not supplied"}</dd>
													</div>
													<div>
														<dt className="text-muted-foreground">Source reference</dt>
														<dd className="break-words">
															{formState.sourceReference || "Not supplied"}
														</dd>
													</div>
													<div>
														<dt className="text-muted-foreground">Seller registration on source</dt>
														<dd>
															{formState.historicalSellerVatRegistrationType === "non_vat"
																? "NON-VAT"
																: formState.historicalSellerVatRegistrationType === "vat"
																	? "VAT-registered"
																	: "Unconfirmed"}
														</dd>
													</div>
													<div>
														<dt className="text-muted-foreground">Recorded amount</dt>
														<dd>{formatCurrency(editorTotals.totalAmountDue)}</dd>
													</div>
												</dl>
												<p className="text-muted-foreground text-xs">
													Payment status is unconfirmed. This save does not establish a collection.
												</p>
											</div>
										) : draftBranchIdentityLoading ? (
											<InvoicePreviewSkeleton label="Loading the active branch workspace…" />
										) : draftBranchIdentityError ? (
											<p
												role="status"
												className="text-sm"
												data-testid="invoice-branch-preview-blocked"
											>
												The invoice preview is unavailable. {draftBranchIdentityError}
											</p>
										) : issuingScope &&
										  formState.companyId &&
										  !templateSettingsLoading &&
										  !templateSettingsError ? (
											<div className="h-full min-h-0 min-w-0" data-testid="invoice-ready-preview">
												<InvoicePdfPreview
													fitToContainer
													readOnly={archiveReadOnly}
													workspaceUserId={workspaceUserId}
													workspaceCompanyId={
														session?.user &&
														"companyId" in session.user &&
														typeof session.user.companyId === "string"
															? session.user.companyId
															: (offlineInvoiceContext?.companyId ?? formState.companyId)
													}
													receipt={draftReceiptPreview}
													template={receiptTemplate}
												/>
											</div>
										) : templateSettingsLoading ? (
											<InvoicePreviewSkeleton label="Loading invoice template settings…" />
										) : templateSettingsError ? (
											<p className="text-sm">Retry invoice settings to load the invoice preview.</p>
										) : issuingScopeLoading ? (
											<InvoicePreviewSkeleton label="Loading company invoice settings…" />
										) : (
											<p className="text-sm">
												Complete{" "}
												<a
													href="/accounting/company-profile"
													className="text-primary underline underline-offset-4"
												>
													Company Profile
												</a>{" "}
												to preview your invoice.
											</p>
										)}
									</div>
								</aside>
							</div>
						</div>

						{formError ? (
							<div
								role="alert"
								className="text-destructive bg-destructive/5 shrink-0 border-t px-6 py-3 text-sm"
							>
								{formError}
							</div>
						) : null}
						<DialogFooter className="mx-0 mb-0 shrink-0 border-t px-4 py-3 sm:px-6">
							{!isHistoricalRecord && !isManualPaperRecord && deviceOnline && !reconcilingDraft ? (
								<p className="text-muted-foreground mr-auto self-center text-xs">
									Save a sales order as a draft to review before issuance. Saving a draft creates no
									receipt.
								</p>
							) : null}
							<Button type="button" variant="outline" onClick={() => setIsFormOpen(false)}>
								Cancel
							</Button>
							{offersSaveAndPost ? (
								<Button
									type="button"
									variant="outline"
									onClick={() => void submitForm()}
									disabled={submitBlocked}
								>
									Save Draft
								</Button>
							) : null}
							<Button
								type="button"
								onClick={() => void submitForm(offersSaveAndPost)}
								disabled={submitBlocked}
							>
								{isHistoricalRecord
									? "Save Historical Draft"
									: reconcilingDraft
										? "Save corrected draft"
										: formMode === "edit"
											? "Save & Post"
											: deviceOnline
												? "Save as Draft"
												: "Save on this device"}
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>

				<Dialog
					open={deliveryHistoryInvoice !== null}
					onOpenChange={open => !open && setDeliveryHistoryInvoice(null)}
				>
					<DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
						<DialogHeader>
							<DialogTitle>
								{deliveryHistoryMode
									? `${deliveryHistoryLabels[deliveryHistoryMode]} history`
									: "Delivery history"}{" "}
								— {deliveryHistoryInvoice?.label}
							</DialogTitle>
							<DialogDescription>
								{!deliveryHistoryMode || deliveryHistoryMode === "email"
									? "Email received records a click on the invoice link. Invoice viewed records a successful invoice opening. Times are in Philippine time."
									: "Times are in Philippine time."}
							</DialogDescription>
						</DialogHeader>
						{deliveryHistory.isLoading ? (
							<p role="status" className="text-sm">
								Loading delivery history…
							</p>
						) : null}
						{deliveryHistory.isError ? (
							<p role="alert" className="text-destructive text-sm">
								Delivery history could not be loaded. Try refreshing it.
							</p>
						) : null}
						<div className="flex flex-col gap-3" data-testid="buyer-delivery-history">
							{deliveryHistoryInvoice &&
							(deliveryHistoryMode === "link" || deliveryHistoryMode === "qr") &&
							canManageHistoryShare &&
							deliveryHistory.isSuccess ? (
								<InvoiceBuyerShareHistory
									key={`${offlineSaveScope}:${deliveryHistoryInvoice.id}:${deliveryHistoryMode}:${historyShareIds ?? ""}`}
									mode={deliveryHistoryMode}
									onReveal={revealHistoryShare}
									onCreate={() => createBuyerShare(deliveryHistoryInvoice.id)}
								/>
							) : null}
							{shareCreationEvents?.map(event => (
								<section
									key={`${event.channel}-created-${event.id}`}
									className="rounded-md border p-3 text-sm"
									data-testid={`buyer-share-event-${event.channel}-${event.id}`}
								>
									{!deliveryHistoryMode ? (
										<h3 className="mb-3 font-semibold">{event.channel === "qr" ? "QR" : "Link"}</h3>
									) : null}
									<dl className="grid gap-3 sm:grid-cols-2">
										<div>
											<dt className="text-muted-foreground text-xs">Created</dt>
											<dd>
												<time className="tabular-nums" dateTime={event.occurredAt}>
													{deliveryTime(event.occurredAt)}
												</time>
											</dd>
										</div>
										<div>
											<dt className="text-muted-foreground text-xs">First opened</dt>
											<dd>
												{event.firstOpenedAt ? (
													<time className="tabular-nums" dateTime={event.firstOpenedAt}>
														{deliveryTime(event.firstOpenedAt)}
													</time>
												) : event.firstOpenedAt === null ? (
													"Not opened yet"
												) : (
													"Unavailable for this share"
												)}
											</dd>
										</div>
									</dl>
								</section>
							))}
							{firstRecordedShareOpen ? (
								<dl className="rounded-md border p-3 text-sm">
									<dt className="text-muted-foreground text-xs">
										First recorded opening for this channel
									</dt>
									<dd>
										<time className="tabular-nums" dateTime={firstRecordedShareOpen}>
											{deliveryTime(firstRecordedShareOpen)}
										</time>
									</dd>
								</dl>
							) : null}
							{deliveryActivityEvents?.map(event =>
								event.status === "accessed" || event.status === "received" ? (
									<section
										key={`${event.status}-${event.id}`}
										className="flex flex-wrap items-start justify-between gap-2 rounded-md border p-3 text-sm"
										data-testid={`buyer-access-event-${event.id}`}
									>
										<div className="space-y-1">
											<h3 className="font-semibold">
												{event.status === "received" ? "Email received" : "Invoice viewed"}
											</h3>
											<p className="text-muted-foreground text-xs">
												{event.status === "received"
													? "Email link clicked"
													: [
															buyerAccessEventChannels[event.channel],
															event.format === "pdf"
																? "Invoice PDF"
																: event.format === "html"
																	? "Invoice page"
																	: null,
														]
															.filter(Boolean)
															.join(" · ")}
											</p>
										</div>
										<time className="tabular-nums" dateTime={event.occurredAt}>
											{deliveryTime(event.occurredAt)}
										</time>
									</section>
								) : (
									<section
										key={`${event.channel}-${event.id}`}
										className="rounded-md border p-3"
										data-testid={
											event.channel === "provider"
												? `buyer-provider-failure-${event.id}`
												: `buyer-delivery-event-${event.id}`
										}
									>
										<div className="flex flex-wrap items-center justify-between gap-2">
											<h3 className="text-sm font-semibold">
												{event.channel === "smtp" && event.status === "sent"
													? "Email sent"
													: event.channel === "smtp"
														? "SMTP send attempt"
														: event.channel === "provider"
															? "Provider delivery failure"
															: "Recorded delivery event"}
											</h3>
											<Badge variant="outline">
												{buyerDeliveryLabel(
													event.status === "sent" && event.channel !== "smtp"
														? "unknown"
														: event.status
												)}
											</Badge>
										</div>
										{event.channel === "smtp" && event.status === "sent" ? (
											<div className="bg-muted/35 mt-3 space-y-3 rounded-md border p-3 text-sm">
												<h4 className="font-medium">Email content</h4>
												{event.emailMessage ? (
													<dl className="space-y-3">
														<div>
															<dt className="text-muted-foreground text-xs">Subject</dt>
															<dd className="font-medium wrap-anywhere">
																{event.emailMessage.subject}
															</dd>
														</div>
														<div>
															<dt className="text-muted-foreground text-xs">Message</dt>
															<dd className="wrap-anywhere whitespace-pre-wrap">
																{event.emailMessage.body}
															</dd>
														</div>
														<div>
															<dt className="text-muted-foreground text-xs">Attachment</dt>
															<dd className="wrap-anywhere">{event.emailMessage.attachmentName}</dd>
														</div>
													</dl>
												) : (
													<p className="text-muted-foreground">
														Message content wasn’t recorded for this email.
													</p>
												)}
											</div>
										) : null}
										<dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
											{[
												[
													event.channel === "smtp" && event.status === "sent"
														? "Sent at"
														: "Recorded",
													deliveryTime(event.occurredAt),
												],
												[
													"Method",
													event.channel === "smtp"
														? "SMTP"
														: event.channel === "provider"
															? "Email provider"
															: "Unknown (legacy)",
												],
												[
													event.channel === "smtp" && event.status === "sent"
														? "Sent to"
														: "Recipient",
													event.recipient || "Not recorded",
												],
												[
													"Attempt",
													event.attemptId === null ? "Not recorded" : String(event.attemptId),
												],
												...(event.messageId ? [["Message ID", event.messageId]] : []),
												...(event.channel !== "provider" && event.errorCategory
													? [["Failure category", DELIVERY_ERROR_LABELS[event.errorCategory]]]
													: []),
											].map(([label, value]) => (
												<div key={label}>
													<dt className="text-muted-foreground text-xs">{label}</dt>
													<dd className="break-words">{value}</dd>
												</div>
											))}
										</dl>
									</section>
								)
							)}
							{!deliveryHistory.isLoading &&
							!deliveryHistory.isError &&
							visibleDeliveryEvents?.length === 0 ? (
								<p className="text-muted-foreground text-sm">
									{deliveryHistoryMode
										? "No recorded events for this channel."
										: "No recorded delivery events."}
								</p>
							) : null}
						</div>
						<DialogFooter>
							<Button
								type="button"
								variant="outline"
								disabled={deliveryHistory.isFetching}
								onClick={() => void deliveryHistory.refetch()}
							>
								Refresh delivery history
							</Button>
							<Button type="button" onClick={() => setDeliveryHistoryInvoice(null)}>
								Close
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>

				<InvoiceQrEnlargeDialog
					key={offlineSaveScope}
					invoiceId={enlargedQr?.id ?? null}
					label={enlargedQr?.label ?? "invoice"}
					open={enlargedQr?.scope === offlineSaveScope}
					canShare={Boolean(
						enlargedQr &&
						rawInvoices.some(
							invoice => invoice.id === enlargedQr.id && canShareBuyerInvoice(invoice)
						)
					)}
					copyOnReady={enlargedQr?.copyOnReady ?? false}
					viewOnly={!enlargedQr?.copyOnReady}
					onReadBuyerLink={readBuyerQrShare}
					onCreateBuyerLink={createBuyerShare}
					onOpenChange={open => {
						if (!open) setEnlargedQr(null)
					}}
				/>
				<InvoiceQrScanDialog
					open={scanOpen}
					onOpenChange={setScanOpen}
					onScan={invoiceId => {
						setActionError(null)
						setDetailId(invoiceId)
						setScanOpen(false)
					}}
					onScanBuyerUrl={path => {
						setActionError(null)
						setScanOpen(false)
						router.push(path as Route)
					}}
				/>
				<Dialog open={detailId !== null} onOpenChange={open => !open && closeInvoicePreview()}>
					<DialogContent
						aria-describedby={undefined}
						className="bg-popover [&_[data-slot=dialog-close]]:border-border [&_[data-slot=dialog-close]]:bg-popover [&_[data-slot=dialog-close]]:text-popover-foreground [&_[data-slot=dialog-close]]:hover:bg-muted flex h-[92dvh] max-h-[92dvh] min-h-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(92vw,64rem)] [&_[data-slot=dialog-close]]:shadow-sm"
					>
						<DialogTitle className="sr-only">{documentTitle} Preview</DialogTitle>
						{detailId !== null ? (
							<InvoicePdfPreview
								key={`${workspaceUserId}:${session?.user && "companyId" in session.user ? session.user.companyId : ""}:${detailId}`}
								documentOnly
								draft={rawInvoices.some(
									invoice =>
										invoice.id === detailId &&
										invoice.status === "draft" &&
										invoice.recordOrigin !== "historical"
								)}
								readOnly={archiveReadOnly}
								workspaceUserId={workspaceUserId}
								workspaceCompanyId={
									session?.user &&
									"companyId" in session.user &&
									typeof session.user.companyId === "string"
										? session.user.companyId
										: (offlineInvoiceContext?.companyId ?? formState.companyId)
								}
								invoiceId={detailId}
							/>
						) : null}
					</DialogContent>
				</Dialog>

				{createItemLineId && (
					<ProductsServicesManager
						inlineCreate={{
							type: formState.documentType === "service_invoice" ? "Service" : "Product",
							onClose: () => setCreateItemLineId(null),
							onCreated: async id => {
								try {
									const options = await loadInvoiceSetupOptions()
									setSetupOptions(options)
									if (options.items.some(item => item.id === id))
										updateLine(createItemLineId, "productServiceId", id, options)
									else
										setFormError(
											"Item saved. Activate it in Products & Services before adding it to an invoice."
										)
								} catch (error) {
									setFormError(
										`Item saved, but the catalog could not refresh. ${getApiErrorMessage(error, "Reopen the invoice to load it.")}`
									)
								}
							},
						}}
					/>
				)}
			</div>
		</PsmsModulePage>
	)
}
