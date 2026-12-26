import { zipSync } from "fflate"
import { z } from "zod"

import { invoiceMoney, parseInvoiceMoneyCents } from "@repo/contracts/invoice-calculation"
import {
	VatOnLocalSalesSummarySchema,
	WithholdingTaxAllocationSchema,
} from "@repo/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema"

import { philippineDateOnly } from "@/common/dates/philippine-business-date"

import { EIS_MAX_LINE_ITEMS_PER_DOCUMENT } from "../bir-eis/eis-payload-limits"
import type { DocumentSnapshot } from "./archive-types"
import { recoverLegacyBirCasSource } from "./bir-cas-legacy-source"
import {
	BIR_CAS_CERTIFICATION_ID_PATTERN,
	BIR_CAS_MAX_SOURCE_LINE_ITEMS,
	BIR_CAS_PREVIEW_CERTIFICATION_ID,
	BIR_CAS_WORKBOOK,
	birCasSalesInvoiceSchema,
	casSourceTaxType,
	casTransactionClass,
	type BirCasSalesInvoice,
	type CasSourceTaxType,
} from "./bir-cas-sales-data.schema"
import { invoiceSnapshotHash } from "./invoice-qr-rendition"

const MAX_EXACT_CENTS = 999_999_999_999_999n

const issuedSource = z.object({
	version: z.literal(1),
	payment: z.never().optional(),
	receipt: z.object({
		companyId: z.string(),
		documentNo: z.string(),
		isDraft: z.literal(false).optional(),
		isElectronicInvoice: z.literal(true).optional(),
		groupDiscountAllocation: z.unknown().optional(),
	}),
	eisSource: z.object({
		version: z.literal(1),
		profile: z.literal("issued-invoice-sales-reporting-v1"),
		invoice: z.object({
			id: z.int().positive(),
			companyId: z.string(),
			documentNo: z.string(),
			documentType: z.string(),
			transactionDate: z.string(),
			sellerVatRegistrationType: z.string(),
			netAmount: z.string(),
			outputVatAmount: z.string(),
			vatableAmount: z.string(),
			vatExemptAmount: z.string(),
			zeroRatedAmount: z.string(),
			withholdingTax: z.string(),
			withholdingTaxAllocation: z.unknown().optional(),
			vatOnLocalSales: VatOnLocalSalesSummarySchema.optional(),
		}),
		seller: z.object({
			tin: z.string(),
			branchCode: z.string(),
			registeredName: z.string(),
			businessName: z.string(),
			email: z.string(),
			address: z.string(),
			ptuNo: z.string(),
		}),
		buyer: z.object({
			name: z.string(),
			businessName: z.string().optional(),
			tin: z.string(),
			email: z.string(),
			address: z.string(),
		}),
		lines: z
			.array(
				z.object({
					lineNo: z.int().positive(),
					eisItemName: z.string().optional(),
					description: z.string(),
					unit: z.string(),
					quantity: z.string(),
					taxType: z.string().nullable(),
					revenueAmount: z.string(),
					outputVatAmount: z.string(),
					localSalesVatAmount: z.string().optional(),
					eisNetBase: z.string().nullish(),
					eisNetDiscount: z.string().nullish(),
					eisDiscountCategory: z.string().optional(),
					eisStatutoryDiscountAmount: z.string().nullish(),
					eisTaxSales: z.string().optional(),
				})
			)
			.min(1)
			.max(BIR_CAS_MAX_SOURCE_LINE_ITEMS),
	}),
})

type IssuedSource = z.infer<typeof issuedSource>
type Source = IssuedSource["eisSource"]
type InvoiceScope = {
	companyId: string
	invoiceId: number
	documentNumber: string
	documentId: string
}
type TransactionClass = NonNullable<ReturnType<typeof casTransactionClass>>
type ReportItem = z.infer<typeof birCasSalesInvoiceSchema>["ItemList"][number]
type Group = {
	items: ReportItem[]
	revenue: bigint
	vat: bigint
	localVat: bigint
	taxSales: bigint
	netItems: bigint
	senior: bigint
	pwd: bigint
}

export class BirCasPreviewError extends Error {
	constructor(
		readonly code: string,
		message: string
	) {
		super(message)
	}
}

function review(code: string, message: string): never {
	throw new BirCasPreviewError(code, message)
}

function cents(value: string | null | undefined, field: string) {
	const amount = parseInvoiceMoneyCents(value?.replace(/(\.\d{2})0+$/, "$1"))
	if (amount === null || amount > MAX_EXACT_CENTS) {
		return review("BIR_CAS_AMOUNT_REVIEW", `${field} needs a recorded value within CAS precision.`)
	}
	return amount
}

function asNumber(amount: bigint) {
	const value = Number(invoiceMoney(amount))
	if (parseInvoiceMoneyCents(value) !== amount) {
		return review("BIR_CAS_AMOUNT_REVIEW", "An amount cannot be exported at exact cent precision.")
	}
	return value
}

function issueDate(value: string) {
	const instant = z.iso.datetime({ offset: true }).safeParse(value)
	const date = instant.success ? new Date(value) : null
	const day = date && Number.isFinite(date.getTime()) ? philippineDateOnly(date) : value
	if (!z.iso.date().safeParse(day).success) {
		return review("BIR_CAS_DATE_REVIEW", "The saved issuance date needs review.")
	}
	return day.replaceAll("-", "")
}

function registration(tin: string, party: "seller" | "buyer") {
	const value = tin.trim()
	if (!value && party === "buyer") return { Tin: "000000000", BranchCd: "00000" }
	const match = /^(\d{3})-?(\d{3})-?(\d{3})(?:-?(\d{3}|\d{5}))?$/.exec(value)
	if (!match || (party === "seller" && `${match[1]}${match[2]}${match[3]}` === "000000000")) {
		return review("BIR_CAS_TIN_REVIEW", `The saved ${party} TIN needs review.`)
	}
	return {
		Tin: `${match[1]}${match[2]}${match[3]}`,
		BranchCd: match[4]?.padStart(5, "0") ?? "00000",
	}
}

function mapLines(source: Source) {
	const groups = new Map<TransactionClass, Group>()
	const revenueByType = new Map<CasSourceTaxType, bigint>()
	const seen = new Set<number>()
	const localRemittance = source.invoice.vatOnLocalSales?.remittance
	for (const line of source.lines) {
		const label = `Line ${line.lineNo}`
		const type = casSourceTaxType.safeParse(line.taxType)
		if (!type.success) {
			review("BIR_CAS_TAX_CLASS_REVIEW", `${label} needs a supported CAS tax classification.`)
		}
		const transactionClass = casTransactionClass(
			source.invoice.sellerVatRegistrationType,
			type.data
		)
		if (!transactionClass) {
			review("BIR_CAS_TAX_CLASS_REVIEW", `${label} needs a supported CAS tax classification.`)
		}
		if (seen.has(line.lineNo))
			review("BIR_CAS_LINE_REVIEW", "The issued invoice contains duplicate line numbers.")
		seen.add(line.lineNo)
		const base = cents(line.eisNetBase, `${label} net-of-VAT base`)
		const discount = cents(line.eisNetDiscount, `${label} net-of-VAT discount`)
		const revenue = cents(line.revenueAmount, `${label} revenue`)
		const vat = cents(line.outputVatAmount, `${label} VAT`)
		const localVat =
			localRemittance && type.data === "vatable"
				? cents(line.localSalesVatAmount, `${label} VAT on Local Sales`)
				: 0n
		if (
			(line.localSalesVatAmount !== undefined && (!localRemittance || type.data !== "vatable")) ||
			(localRemittance &&
				type.data === "vatable" &&
				vat !== (localRemittance === "seller_b2c" ? localVat : 0n))
		) {
			review("BIR_CAS_LOCAL_VAT_REVIEW", `${label} has inconsistent VAT on Local Sales.`)
		}
		const quantity = cents(line.quantity, `${label} quantity`)
		if (quantity <= 0n || base - discount !== revenue || (type.data !== "vatable" && vat !== 0n)) {
			review(
				"BIR_CAS_LINE_REVIEW",
				`${label} does not reconcile with the saved tax and discount amounts.`
			)
		}
		const unitCost = (base * 100n + quantity / 2n) / quantity
		if ((unitCost * quantity + 50n) / 100n !== base) {
			review(
				"BIR_CAS_UNIT_COST_REVIEW",
				`${label} cannot reconcile at the workbook's two-decimal unit-cost precision.`
			)
		}
		const category = line.eisDiscountCategory ?? "regular"
		if (category !== "regular" && category !== "senior_citizen" && category !== "pwd") {
			review(
				"BIR_CAS_DISCOUNT_REVIEW",
				`${label} needs a confirmed mapping for its discount category.`
			)
		}
		const statutory =
			category === "regular"
				? 0n
				: cents(line.eisStatutoryDiscountAmount, `${label} statutory discount`)
		if (statutory > discount)
			review("BIR_CAS_DISCOUNT_REVIEW", `${label} has an inconsistent statutory discount.`)
		const group = groups.get(transactionClass) ?? {
			items: [],
			revenue: 0n,
			vat: 0n,
			localVat: 0n,
			taxSales: 0n,
			netItems: 0n,
			senior: 0n,
			pwd: 0n,
		}
		if (group.items.length >= EIS_MAX_LINE_ITEMS_PER_DOCUMENT) {
			review(
				"BIR_CAS_LINE_LIMIT_REVIEW",
				`${label} exceeds the ${EIS_MAX_LINE_ITEMS_PER_DOCUMENT.toLocaleString("en-US")}-item CAS file limit for this tax class.`
			)
		}
		group.items.push({
			Nm: line.eisItemName?.trim() || line.description.trim(),
			Desc: line.description.trim(),
			Qty: asNumber(quantity),
			Unit: line.unit.trim() || null,
			UnitCost: asNumber(unitCost),
			SalesAmt: asNumber(base),
			RegDscntAmt: asNumber(discount - statutory),
			SpeDscntAmt: 0,
			NetSales: asNumber(revenue + statutory),
		})
		group.revenue += revenue
		group.vat += vat
		group.localVat += localVat
		group.taxSales += cents(line.eisTaxSales, `${label} tax summary amount`)
		group.netItems += revenue + statutory
		if (category === "senior_citizen") group.senior += statutory
		if (category === "pwd") group.pwd += statutory
		groups.set(transactionClass, group)
		revenueByType.set(type.data, (revenueByType.get(type.data) ?? 0n) + revenue)
	}
	return { groups, revenueByType }
}

function documentTotals(source: Source, groups: Map<TransactionClass, Group>) {
	const header = source.invoice
	const outputVat = [...groups.values()].reduce((sum, group) => sum + group.vat, 0n)
	const total = [...groups.values()].reduce((sum, group) => sum + group.vat + group.revenue, 0n)
	const withholding = cents(header.withholdingTax, "Creditable withholding tax")
	if (header.vatOnLocalSales) {
		const local = header.vatOnLocalSales
		const vat = cents(local.vatAmount, "VAT on Local Sales")
		const vatable = groups.get("01")
		if (
			!vatable ||
			vatable.localVat !== vat ||
			vatable.taxSales !== cents(local.taxableSales, "VATable local sales") ||
			cents(local.grossTransactionValue, "Gross transaction value") !==
				total + (local.remittance === "seller_b2c" ? 0n : vat) ||
			cents(local.amountDueToSeller, "Amount due to seller") !== total - withholding
		) {
			review(
				"BIR_CAS_LOCAL_VAT_REVIEW",
				"VAT on Local Sales does not reconcile with the issued invoice."
			)
		}
	}
	if (
		outputVat !== cents(header.outputVatAmount, "Invoice VAT") ||
		total !== cents(header.netAmount, "Invoice net amount") ||
		withholding > total ||
		(groups.get("01")?.taxSales ?? 0n) !== cents(header.vatableAmount, "VATable sales") ||
		(groups.get("02")?.taxSales ?? 0n) !== cents(header.zeroRatedAmount, "Zero-rated sales") ||
		(groups.get("03")?.taxSales ?? 0n) !== cents(header.vatExemptAmount, "VAT-exempt sales")
	) {
		review(
			"BIR_CAS_TOTALS_REVIEW",
			"The CAS documents do not reconcile with the original invoice totals."
		)
	}
	return withholding
}

function allocateWithholding(
	source: Source,
	{ groups, revenueByType }: ReturnType<typeof mapLines>,
	withholding: bigint
) {
	const result = new Map<TransactionClass, bigint>()
	const allocation = source.invoice.withholdingTaxAllocation
	if (allocation === null || allocation === undefined) {
		if (withholding === 0n) return result
		const [transactionClass] = groups.keys()
		if (groups.size !== 1 || !transactionClass) {
			return review(
				"BIR_CAS_WITHHOLDING_REVIEW",
				"Mixed-tax withholding requires a recorded allocation before preview."
			)
		}
		result.set(transactionClass, withholding)
		return result
	}

	const parsed = WithholdingTaxAllocationSchema.safeParse(allocation)
	if (!parsed.success) {
		return review("BIR_CAS_WITHHOLDING_REVIEW", "The saved withholding allocation needs review.")
	}
	let allocated = 0n
	for (const type of casSourceTaxType.options) {
		const amount = parseInvoiceMoneyCents(parsed.data[type] ?? "0")
		const transactionClass = casTransactionClass(source.invoice.sellerVatRegistrationType, type)
		if (amount === null || amount > (revenueByType.get(type) ?? 0n)) {
			return review(
				"BIR_CAS_WITHHOLDING_REVIEW",
				"The saved withholding allocation exceeds its tax-class sales or has an invalid amount."
			)
		}
		if (amount === 0n || !transactionClass) continue
		result.set(transactionClass, (result.get(transactionClass) ?? 0n) + amount)
		allocated += amount
	}
	if (allocated !== withholding) {
		return review(
			"BIR_CAS_WITHHOLDING_REVIEW",
			"The saved allocation does not equal the invoice withholding tax."
		)
	}
	return result
}

function assertCasSourceScope(
	{ receipt, eisSource: { invoice } }: IssuedSource,
	scope: InvoiceScope
) {
	if (
		invoice.companyId !== scope.companyId ||
		receipt.companyId !== scope.companyId ||
		invoice.id !== scope.invoiceId ||
		invoice.documentNo !== scope.documentNumber ||
		receipt.documentNo !== scope.documentNumber ||
		!["sales_invoice", "service_invoice", "commercial_invoice"].includes(invoice.documentType)
	) {
		return review("BIR_CAS_SOURCE_REVIEW", "The reporting facts do not match this issued invoice.")
	}
}

function mapBirCasSalesDocuments(
	sourceDocument: IssuedSource,
	scope: InvoiceScope,
	certificationId: string
) {
	assertCasSourceScope(sourceDocument, scope)
	const { receipt, eisSource: source } = sourceDocument
	const { invoice, seller, buyer } = source
	if (
		invoice.sellerVatRegistrationType !== "vat" &&
		invoice.sellerVatRegistrationType !== "non_vat"
	) {
		return review(
			"BIR_CAS_REGISTRATION_REVIEW",
			"The issuer's saved VAT registration needs review."
		)
	}
	if (receipt.groupDiscountAllocation) {
		return review(
			"BIR_CAS_DISCOUNT_REVIEW",
			"This invoice has a group discount that needs a confirmed CAS allocation."
		)
	}
	if (invoice.vatOnLocalSales?.remittance === "buyer_goods_ecozone") {
		return review(
			"BIR_CAS_LOCAL_VAT_REVIEW",
			"VAT on Local Sales paid directly via BIR Form 0605 needs a confirmed CAS mapping."
		)
	}
	if (invoice.vatOnLocalSales && invoice.sellerVatRegistrationType === "non_vat") {
		return review(
			"BIR_CAS_LOCAL_VAT_REVIEW",
			"VAT on Local Sales by a non-VAT-registered RBE needs a confirmed CAS transaction classification."
		)
	}
	const mapped = mapLines(source)
	const withholdingByClass = allocateWithholding(
		source,
		mapped,
		documentTotals(source, mapped.groups)
	)
	const date = issueDate(invoice.transactionDate)
	const issuer = registration(seller.tin, "seller")
	const customer = registration(buyer.tin, "buyer")
	const sellerBranch = seller.branchCode.trim()
	if (seller.tin.replace(/-/g, "").trim().length > 9 && issuer.BranchCd !== sellerBranch) {
		return review(
			"BIR_CAS_BRANCH_REVIEW",
			"The saved seller TIN branch and issuing branch disagree."
		)
	}
	return [...mapped.groups.entries()]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([transactionClass, group]) => {
			const withholding = withholdingByClass.get(transactionClass) ?? 0n
			const buyerVat =
				invoice.vatOnLocalSales?.remittance === "buyer_withholding" ? group.localVat : 0n
			const control = (BigInt(invoice.id) * 4n + BigInt(transactionClass))
				.toString(36)
				.toUpperCase()
				.padStart(8, "0")
			const document = birCasSalesInvoiceSchema.safeParse({
				CompInvoiceId: invoice.documentNo,
				IssueDtm: date,
				EisUniqueId: `${date}${certificationId}${control}`,
				DocType: "01",
				TransClass: transactionClass,
				CorrYN: "N",
				SellerInfo: {
					...issuer,
					BranchCd: sellerBranch,
					Type: invoice.sellerVatRegistrationType === "vat" ? "0" : "1",
					RegNm: seller.registeredName.trim(),
					BusinessNm: seller.businessName.trim() || seller.registeredName.trim(),
					Email: seller.email.trim() || null,
					RegAddr: seller.address.trim(),
				},
				BuyerInfo: {
					...customer,
					RegNm: buyer.name.trim(),
					BusinessNm: buyer.businessName?.trim() || buyer.name.trim(),
					Email: buyer.email.trim() || null,
					RegAddr: buyer.address.trim() || null,
				},
				ItemList: group.items,
				TotNetItemSales: asNumber(group.netItems),
				Discount: {
					ScAmt: asNumber(group.senior),
					PwdAmt: asNumber(group.pwd),
					RegAmt: 0,
					SpeAmt: 0,
				},
				OtherTaxRev: 0,
				TotNetSalesAftDisct: asNumber(group.revenue),
				VATAmt: asNumber(group.vat + buyerVat),
				WithholdIncome: asNumber(withholding),
				WithholdBusVAT: asNumber(buyerVat),
				WithholdBusPT: 0,
				OtherNonTaxCharge: 0,
				NetAmtPay: asNumber(group.revenue + group.vat - withholding),
				PtuNum: seller.ptuNo.trim(),
			})
			if (!document.success) {
				const fields = [...new Set(document.error.issues.map(issue => issue.path.join(".")))].slice(
					0,
					8
				)
				return review(
					"BIR_CAS_FIELDS_REVIEW",
					`Review the saved values for the CAS fields ${fields.join(", ")}.`
				)
			}
			return document.data
		})
}

/** Build raw wire documents from exact original issuance facts, with a sandbox-issued ID. */
export function buildBirCasTransmissionDocuments(
	snapshot: unknown,
	scope: InvoiceScope,
	certificationId: string
) {
	if (!BIR_CAS_CERTIFICATION_ID_PATTERN.test(certificationId)) {
		return review(
			"BIR_CAS_CERTIFICATION_ID_INVALID",
			"An eight-digit BIR certification ID is required."
		)
	}
	const parsed = issuedSource.safeParse(snapshot)
	if (
		!parsed.success ||
		parsed.data.receipt.isDraft !== false ||
		parsed.data.receipt.isElectronicInvoice !== true
	) {
		return review("BIR_CAS_SOURCE_REVIEW", "An original issued electronic invoice is required.")
	}
	return mapBirCasSalesDocuments(parsed.data, scope, certificationId)
}

/** The reserved preview identifier identifies local output, never a transmitted document. */
export function freezeLocalVatCasPreview(
	snapshot: DocumentSnapshot,
	scope: InvoiceScope
): DocumentSnapshot["frozenCasPreview"] {
	if (!snapshot.eisSource?.invoice.vatOnLocalSales) return undefined
	const parsed = issuedSource.safeParse(snapshot)
	if (!parsed.success) return undefined
	try {
		return {
			profile: "cas-v2.2",
			workbookSha256: BIR_CAS_WORKBOOK.sha256,
			rawDocuments: mapBirCasSalesDocuments(
				parsed.data,
				scope,
				BIR_CAS_PREVIEW_CERTIFICATION_ID
			).map(document => birCasJsonBytes(document).toString("utf8")),
		}
	} catch (error) {
		// Export requirements can exceed what's required to post a local invoice.
		if (error instanceof BirCasPreviewError) return undefined
		throw error
	}
}

const frozenPreview = z.strictObject({
	profile: z.literal("cas-v2.2"),
	workbookSha256: z.literal(BIR_CAS_WORKBOOK.sha256),
	rawDocuments: z.array(z.string().min(1)).min(1).max(3),
})

function readFrozenCasPreview(value: unknown, documentNumber: string) {
	const parsed = frozenPreview.safeParse(value)
	const invalid = () =>
		review("BIR_CAS_ARCHIVED_PREVIEW_REVIEW", "The saved raw CAS preview needs archive review.")
	if (!parsed.success) return invalid()
	const classes = new Set<string>()
	return parsed.data.rawDocuments.map(raw => {
		let document: unknown
		try {
			document = JSON.parse(raw)
		} catch {
			return invalid()
		}
		const checked = birCasSalesInvoiceSchema.safeParse(document)
		if (
			!checked.success ||
			checked.data.CompInvoiceId !== documentNumber ||
			checked.data.EisUniqueId.slice(8, 16) !== BIR_CAS_PREVIEW_CERTIFICATION_ID ||
			classes.has(checked.data.TransClass)
		) {
			return invalid()
		}
		classes.add(checked.data.TransClass)
		// Keep the frozen JSON field order when an individual document is downloaded.
		return document as BirCasSalesInvoice
	})
}

export function buildBirCasSalesDataPreview(snapshot: unknown, scope: InvoiceScope) {
	const archive =
		snapshot && typeof snapshot === "object"
			? (snapshot as {
					eisSource?: { lines?: unknown }
					receipt?: { lineItems?: unknown }
					frozenCasPreview?: unknown
				})
			: null
	const hasReportingFacts = archive && "eisSource" in archive
	const archivedLines = hasReportingFacts ? archive.eisSource?.lines : archive?.receipt?.lineItems
	if (Array.isArray(archivedLines) && archivedLines.length > BIR_CAS_MAX_SOURCE_LINE_ITEMS) {
		review(
			"BIR_CAS_LINE_LIMIT_REVIEW",
			"The saved invoice has more line items than the supported CAS tax-class files can hold."
		)
	}
	const recovered = archive && !hasReportingFacts ? recoverLegacyBirCasSource(archive, scope) : null
	const parsed = issuedSource.safeParse(recovered ? { ...archive, eisSource: recovered } : snapshot)
	if (!parsed.success) {
		return review(
			"BIR_CAS_SOURCE_REVIEW",
			"The original invoice archive lacks complete CAS reporting facts. Review the saved sales data or use a newly issued invoice."
		)
	}
	assertCasSourceScope(parsed.data, scope)
	const documents =
		archive?.frozenCasPreview !== undefined
			? readFrozenCasPreview(archive.frozenCasPreview, scope.documentNumber)
			: mapBirCasSalesDocuments(parsed.data, scope, BIR_CAS_PREVIEW_CERTIFICATION_ID)
	return {
		format: "quanby-bir-cas-json-preview",
		version: 1,
		birSubmission: false,
		workbook: BIR_CAS_WORKBOOK,
		previewCertificationId: BIR_CAS_PREVIEW_CERTIFICATION_ID,
		buyerTinRecorded: Boolean(parsed.data.eisSource.buyer.tin.trim()),
		source: {
			archiveDocumentId: scope.documentId,
			snapshotSha256: invoiceSnapshotHash(snapshot),
			legacyReconstruction: recovered !== null,
		},
		documents,
	}
}

export function birCasJsonBytes(value: unknown) {
	return Buffer.from(`${JSON.stringify(value, null, 2)}\n`, "utf8")
}

export function formatBirCasJsonFiles(
	preview: ReturnType<typeof buildBirCasSalesDataPreview>,
	safeDocumentNumber: string
) {
	const prefix = `bir-cas-preview-${safeDocumentNumber}`
	const [onlyDocument] = preview.documents
	if (preview.documents.length === 1 && onlyDocument) {
		return {
			bytes: birCasJsonBytes(onlyDocument),
			filename: `${prefix}.json`,
			format: "json",
			contentType: "application/json; charset=utf-8",
		} as const
	}
	const files = Object.fromEntries(
		preview.documents.map(document => [
			`${prefix}-${document.TransClass}.json`,
			birCasJsonBytes(document),
		])
	)
	return {
		bytes: Buffer.from(zipSync(files, { mtime: new Date(2000, 0, 1) })),
		filename: `${prefix}.zip`,
		format: "zip",
		contentType: "application/zip",
	} as const
}
