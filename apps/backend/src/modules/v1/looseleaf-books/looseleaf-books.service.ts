import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import {
	and,
	asc,
	desc,
	eq,
	gte,
	ilike,
	inArray,
	isNull,
	lte,
	ne,
	or,
	sql,
	type SQLWrapper,
} from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import {
	projectLooseleafDocument,
	projectLooseleafSalesSnapshot,
	purchaseVatSplit,
	sourceAdjustedBook,
} from "@repo/contracts"
import { withholdingForAtc } from "@repo/contracts/withholding-amount"
import { createDBClient } from "@repo/db/client"
import {
	apPurchaseOrderLines,
	apPurchaseOrders,
	apSupplierInvoiceLines,
	apSupplierInvoices,
	apVouchers,
	chartOfAccounts,
	companies,
	financeChartAccounts,
	gamPageCollections,
	glJournalEntries,
	glJournalEntryLines,
	looseleafSourceDocuments,
	salesInvoices,
	salesPayments,
	suppliers,
	taxTypes,
	users,
} from "@repo/db/schema"

import { getWorkspaceActor } from "@/common/security/workspace-context"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type ListInput = NonNullable<V1Inputs["looseleafBooks"]["list"]>
type CreateInput = V1Inputs["looseleafBooks"]["create"]
type UpdateInput = V1Inputs["looseleafBooks"]["update"]
type Payload = V1Outputs["looseleafBooks"]["list"]
type DocumentOutput = V1Outputs["looseleafBooks"]["get"]
type DocumentRow = typeof looseleafSourceDocuments.$inferSelect
type SalesSnapshot = Pick<
	typeof salesInvoices.$inferSelect,
	"vatableAmount" | "vatExemptAmount" | "zeroRatedAmount" | "outputVatAmount"
>
type PurchaseOrderReference = { id: number; poNo: string; referenceNo: string | null }
const linkedPurchaseOrder = alias(apPurchaseOrders, "linked_purchase_order")

function formatDateInManila(value: Date) {
	const parts = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(value)
	const part = (type: Intl.DateTimeFormatPartTypes) =>
		parts.find(candidate => candidate.type === type)?.value ?? ""
	return `${part("year")}-${part("month")}-${part("day")}`
}

function dateAtStartOfDay(value: string) {
	return new Date(`${value}T00:00:00+08:00`)
}

function dateAtEndOfDay(value: string) {
	return new Date(`${value}T23:59:59.999+08:00`)
}

function cleanOptional(value: string | null | undefined) {
	const cleaned = value?.trim()
	return cleaned ? cleaned : null
}

function positiveId(value: number | null | undefined) {
	return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null
}

function numericSourceId(value: SQLWrapper) {
	// Cast only bounded numeric source identities, keeping integer primary-key lookups available.
	return sql<
		number | null
	>`CASE WHEN ${value} ~ '^[0-9]{1,10}$' THEN ${value}::bigint ELSE NULL END`
}

function invoiceSourceIdentity(source: { sourceModule: SQLWrapper; sourceRecordId: SQLWrapper }) {
	const id = numericSourceId(source.sourceRecordId)
	return sql<number | null>`CASE
		WHEN ${source.sourceModule} = 'sales-invoice' THEN ${id}
		WHEN ${source.sourceModule} = 'payments' THEN (SELECT sales_invoice_id FROM public.sales_payments WHERE id = ${id})
		WHEN ${source.sourceModule} = 'discounts' THEN (SELECT sales_invoice_id FROM public.sales_discounts WHERE id = ${id})
		WHEN ${source.sourceModule} = 'void-transactions' THEN (SELECT sales_invoice_id FROM public.void_transactions WHERE id = ${id})
		WHEN ${source.sourceModule} = 'sales-returns' THEN (SELECT sales_invoice_id FROM public.sales_returns WHERE id = ${id})
		WHEN ${source.sourceModule} = 'refund-transactions' THEN (SELECT sales_invoice_id FROM public.refund_transactions WHERE id = ${id})
		ELSE NULL END`
}

function purchaseInvoiceSourceIdentity(source: {
	sourceModule: SQLWrapper
	sourceRecordId: SQLWrapper
	journalKind: SQLWrapper
}) {
	return sql<number | null>`CASE WHEN ${source.journalKind} = 'purchases_book'
		AND ${source.sourceModule} IN ('accounts-payable', 'accounts-payable-reversal')
		THEN ${numericSourceId(source.sourceRecordId)} ELSE NULL END`
}

function paymentVoucherSourceIdentity(source: {
	sourceModule: SQLWrapper
	sourceRecordId: SQLWrapper
	journalKind: SQLWrapper
}) {
	return sql<number | null>`CASE WHEN ${source.journalKind} = 'cash_disbursements'
		AND ${source.sourceModule} IN ('accounts-payable', 'accounts-payable-reversal')
		THEN ${numericSourceId(source.sourceRecordId)} ELSE NULL END`
}

@Injectable()
export class LooseleafBooksService {
	private readonly db = createDBClient()

	async list(input: ListInput = {}, actorId: string): Promise<Payload> {
		const company = await this.resolveCompany(input.companyId, actorId)
		const search = input.search?.trim()
		const branchId = getWorkspaceActor(actorId)?.branchId
		const conditions = [
			eq(looseleafSourceDocuments.companyId, company.id),
			branchId &&
			(input.journalKind === "cash_receipts" || input.journalKind === "cash_disbursements")
				? eq(looseleafSourceDocuments.branchId, branchId)
				: undefined,
			// A reversal is a separate signed movement; retain its original posted movement.
			inArray(looseleafSourceDocuments.postingStatus, ["posted", "reversed"]),
			input.documentType
				? eq(looseleafSourceDocuments.documentType, input.documentType)
				: undefined,
			input.journalKind ? eq(looseleafSourceDocuments.journalKind, input.journalKind) : undefined,
			input.dateFrom
				? gte(looseleafSourceDocuments.documentDate, dateAtStartOfDay(input.dateFrom))
				: undefined,
			input.dateTo
				? lte(looseleafSourceDocuments.documentDate, dateAtEndOfDay(input.dateTo))
				: undefined,
			search
				? or(
						ilike(looseleafSourceDocuments.partyName, `%${search}%`),
						ilike(looseleafSourceDocuments.partyTin, `%${search}%`),
						ilike(looseleafSourceDocuments.invoiceNo, `%${search}%`),
						ilike(looseleafSourceDocuments.referenceNo, `%${search}%`),
						ilike(linkedPurchaseOrder.poNo, `%${search}%`),
						ilike(linkedPurchaseOrder.referenceNo, `%${search}%`),
						ilike(looseleafSourceDocuments.description, `%${search}%`)
					)
				: undefined,
		].filter(condition => condition !== undefined)

		const rows = await this.sourceQuery()
			.where(and(...conditions))
			.orderBy(desc(looseleafSourceDocuments.documentDate), asc(looseleafSourceDocuments.id))

		const postedAccounts = await this.loadPostedAccounts(
			company.id,
			rows.map(row => row.document.canonicalJournalEntryId)
		)
		const records = rows.map(row => ({
			...this.mapDocument(
				row.document,
				row.invoice,
				row.sourceInvoiceId,
				row.sourcePurchaseInvoiceId,
				row.sourcePaymentVoucherId,
				postedAccounts.get(row.document.canonicalJournalEntryId ?? -1) ?? [],
				row.purchaseOrder,
				row.purchaseAmounts,
				row.saleSource
			),
			paymentMethod: row.paymentMethod,
			paymentReference: row.paymentReference,
		}))
		const supplemented =
			input.journalKind === "purchases_book"
				? await this.missingPostedPurchases(company.id, records, input)
				: []
		const combined = [...records, ...supplemented]
		if (input.journalKind === "purchases_book") await this.applyPurchaseWithholding(combined)
		if (input.journalKind === "sales_book") this.noteSalesWithoutWithholding(combined)
		return {
			company,
			records: combined.filter(row => {
				if (!input.taxTreatment) return true
				const bucket = {
					vatable: row.vatableAmount,
					tax_exempt: row.taxExemptAmount,
					zero_rated: row.zeroRatedAmount,
				}[input.taxTreatment]
				return Number(bucket) !== 0
			}),
		}
	}

	async get(id: number, actorId: string): Promise<DocumentOutput> {
		const company = await this.resolveCompany(undefined, actorId)
		const [row] = await this.sourceQuery()
			.where(
				and(eq(looseleafSourceDocuments.id, id), eq(looseleafSourceDocuments.companyId, company.id))
			)
			.limit(1)
		if (!row) {
			const synthetic = await this.syntheticPurchase(company.id, id)
			if (synthetic) return synthetic
			throw new NotFoundException(`Source document #${id} not found.`)
		}
		const postedAccounts = await this.loadPostedAccounts(company.id, [
			row.document.canonicalJournalEntryId,
		])
		return {
			...this.mapDocument(
				row.document,
				row.invoice,
				row.sourceInvoiceId,
				row.sourcePurchaseInvoiceId,
				row.sourcePaymentVoucherId,
				postedAccounts.get(row.document.canonicalJournalEntryId ?? -1) ?? [],
				row.purchaseOrder,
				row.purchaseAmounts,
				row.saleSource
			),
			paymentMethod: row.paymentMethod,
			paymentReference: row.paymentReference,
		}
	}

	async resolvePurchasesBookInvoice(id: number, actorId: string) {
		if (!Number.isSafeInteger(id) || id <= 0)
			throw new BadRequestException("Select a valid Purchases Book record.")
		const record = await this.get(id, actorId)
		if (
			record.documentType !== "purchase" ||
			record.journalKind !== "purchases_book" ||
			!["posted", "reversed"].includes(record.postingStatus) ||
			!record.sourcePurchaseInvoiceId
		)
			throw new NotFoundException(
				"No linked supplier invoice is available for this Purchases Book record."
			)
		return { companyId: record.companyId, purchaseInvoiceId: record.sourcePurchaseInvoiceId }
	}

	async getCashDisbursementPaymentProof(id: number, actorId: string) {
		if (!Number.isSafeInteger(id) || id <= 0)
			throw new BadRequestException("Select a valid Cash Disbursements record.")
		const record = await this.get(id, actorId)
		if (
			record.documentType !== "purchase" ||
			record.journalKind !== "cash_disbursements" ||
			!["posted", "reversed"].includes(record.postingStatus) ||
			!record.sourcePaymentVoucherId
		)
			throw new NotFoundException("No linked purchase payment is available for this journal entry.")
		const [voucher] = await this.db
			.select({
				attachmentKey: apVouchers.proofAttachmentKey,
				fileName: apVouchers.proofAttachmentFileName,
				contentType: apVouchers.proofAttachmentMimeType,
				size: apVouchers.proofAttachmentSize,
			})
			.from(apVouchers)
			.where(
				and(
					eq(apVouchers.id, record.sourcePaymentVoucherId),
					eq(apVouchers.companyId, record.companyId),
					inArray(apVouchers.status, ["paid", "reversed"])
				)
			)
			.limit(1)
		if (!voucher) throw new NotFoundException("The linked purchase payment is unavailable.")
		return { companyId: record.companyId, attachment: voucher.attachmentKey ? voucher : null }
	}

	async getPurchasesBookInvoiceAttachment(id: number, actorId: string) {
		const source = await this.resolvePurchasesBookInvoice(id, actorId)
		const [invoice] = await this.db
			.select({
				attachmentKey: apSupplierInvoices.attachmentKey,
				attachmentUrl: apSupplierInvoices.attachmentUrl,
				fileName: apSupplierInvoices.attachmentFileName,
				contentType: apSupplierInvoices.attachmentMimeType,
				size: apSupplierInvoices.attachmentSize,
			})
			.from(apSupplierInvoices)
			.where(
				and(
					eq(apSupplierInvoices.id, source.purchaseInvoiceId),
					eq(apSupplierInvoices.companyId, source.companyId),
					inArray(apSupplierInvoices.postingStatus, ["posted", "reversed"])
				)
			)
			.limit(1)
		if (!invoice) throw new NotFoundException("The linked supplier invoice is unavailable.")
		return { companyId: source.companyId, attachment: invoice.attachmentKey ? invoice : null }
	}

	async resolveSalesBookInvoice(id: number, actorId: string) {
		return this.resolveJournalInvoice(id, actorId, "sales_book")
	}

	async resolveCashReceiptsInvoice(id: number, actorId: string) {
		return this.resolveJournalInvoice(id, actorId, "cash_receipts")
	}

	private async resolveJournalInvoice(
		id: number,
		actorId: string,
		journalKind: "sales_book" | "cash_receipts"
	) {
		const journalName = journalKind === "sales_book" ? "Sales Book" : "Cash Receipts"
		if (!Number.isSafeInteger(id) || id <= 0)
			throw new BadRequestException(`Select a valid ${journalName} record.`)
		const record = await this.get(id, actorId)
		if (
			record.documentType !== "sale" ||
			record.journalKind !== journalKind ||
			!["posted", "reversed"].includes(record.postingStatus) ||
			!record.sourceInvoiceId
		)
			throw new NotFoundException(`No linked invoice is available for this ${journalName} record.`)
		return { companyId: record.companyId, invoiceId: record.sourceInvoiceId }
	}

	async create(input: CreateInput, actorId: string): Promise<DocumentOutput> {
		await this.resolveCompany(input.companyId, actorId)
		throw new BadRequestException(
			"Create and post the original sales invoice, receipt, supplier invoice or payment. A book row without chart-of-accounts posting lines cannot be saved as a posted journal."
		)
	}

	async update(input: UpdateInput, actorId: string): Promise<DocumentOutput> {
		const company = await this.resolveCompany(undefined, actorId)
		const current = await this.getRow(input.id, company.id)
		this.assertEditable(current)
		if (
			input.grossAmount !== undefined ||
			input.taxTreatment !== undefined ||
			input.vatRate !== undefined ||
			input.documentType !== undefined ||
			input.journalKind !== undefined
		) {
			throw new BadRequestException(
				"This legacy book row has no canonical posting. Create and post the original source document instead of changing journal amounts or accounts here."
			)
		}
		const next = {
			documentType: input.documentType ?? current.documentType,
			journalKind: input.journalKind ?? current.journalKind,
			documentDate: input.documentDate ?? formatDateInManila(current.documentDate),
			partyName: input.partyName ?? current.partyName,
			invoiceNo: input.invoiceNo === undefined ? current.invoiceNo : input.invoiceNo,
			referenceNo: input.referenceNo ?? current.referenceNo,
			description: input.description ?? current.description,
			taxTreatment: input.taxTreatment ?? current.taxTreatment,
			grossAmount: input.grossAmount ?? current.grossAmount,
			vatRate: input.vatRate ?? current.vatRate,
		}
		this.validateBusinessRules(next)

		try {
			const [updated] = await this.db
				.update(looseleafSourceDocuments)
				.set({
					documentType: input.documentType,
					journalKind: input.journalKind,
					documentDate: input.documentDate ? dateAtStartOfDay(input.documentDate) : undefined,
					partyTin: input.partyTin === undefined ? undefined : cleanOptional(input.partyTin),
					partyName: input.partyName?.trim(),
					partyAddress:
						input.partyAddress === undefined ? undefined : cleanOptional(input.partyAddress),
					invoiceNo: input.invoiceNo === undefined ? undefined : cleanOptional(input.invoiceNo),
					referenceNo: input.referenceNo?.trim(),
					description: input.description?.trim(),
					taxTreatment: input.taxTreatment,
					grossAmount: input.grossAmount ? Number(input.grossAmount).toFixed(2) : undefined,
					vatRate: input.vatRate ? Number(input.vatRate).toFixed(6) : undefined,
					updatedAt: new Date(),
				})
				.where(this.editableRowCondition(input.id, company.id))
				.returning()

			if (!updated)
				throw new ConflictException(
					"The source document is now linked to a journal and cannot be edited."
				)
			return this.mapDocument(updated)
		} catch (error) {
			this.throwIfDuplicate(error, next.referenceNo)
			throw error
		}
	}

	async remove(id: number, actorId: string) {
		const company = await this.resolveCompany(undefined, actorId)
		this.assertEditable(await this.getRow(id, company.id))
		const removed = await this.db
			.delete(looseleafSourceDocuments)
			.where(this.editableRowCondition(id, company.id))
			.returning({ id: looseleafSourceDocuments.id })
		if (!removed.length)
			throw new ConflictException(
				"The source document is now linked to a journal and cannot be deleted."
			)
	}

	private async resolveCompany(preferredId: string | undefined, actorId: string) {
		if (!actorId) throw new BadRequestException("An authenticated company workspace is required.")
		const scoped = getWorkspaceActor(actorId)
		const user =
			scoped ??
			(
				await this.db
					.select({ companyId: users.companyId })
					.from(users)
					.where(eq(users.id, actorId))
					.limit(1)
			)[0]
		if (!user?.companyId)
			throw new BadRequestException("The active user is not assigned to a company workspace.")
		if (preferredId?.trim() && preferredId.trim() !== user.companyId) {
			throw new ForbiddenException("The requested company is outside the active workspace.")
		}
		const [company] = await this.db
			.select({
				id: companies.id,
				legalName: companies.legalName,
				tin: companies.tin,
				businessAddress: companies.businessAddress,
			})
			.from(companies)
			.where(eq(companies.id, user.companyId))
			.limit(1)

		if (!company) {
			throw new NotFoundException(
				preferredId ? `Company ${preferredId} not found.` : "No company is configured."
			)
		}
		return company
	}

	private async getRow(id: number, companyId: string) {
		const [row] = await this.db
			.select()
			.from(looseleafSourceDocuments)
			.where(
				and(eq(looseleafSourceDocuments.id, id), eq(looseleafSourceDocuments.companyId, companyId))
			)
			.limit(1)
		if (!row) throw new NotFoundException(`Source document #${id} not found.`)
		return row
	}

	private assertEditable(row: DocumentRow) {
		if (row.sourceModule || row.sourceRecordId || row.canonicalJournalEntryId || row.reversalOfId) {
			throw new ConflictException(
				"This journal record is generated from a source transaction. Correct or reverse the original transaction instead."
			)
		}
	}

	private editableRowCondition(id: number, companyId: string) {
		return and(
			eq(looseleafSourceDocuments.id, id),
			eq(looseleafSourceDocuments.companyId, companyId),
			isNull(looseleafSourceDocuments.sourceModule),
			isNull(looseleafSourceDocuments.sourceRecordId),
			isNull(looseleafSourceDocuments.canonicalJournalEntryId),
			isNull(looseleafSourceDocuments.reversalOfId)
		)
	}

	private sourceQuery() {
		const original = alias(looseleafSourceDocuments, "original_book_source")
		const linkedInvoice = alias(salesInvoices, "linked_book_invoice")
		const linkedPurchaseInvoice = alias(apSupplierInvoices, "linked_purchase_invoice")
		const linkedPaymentVoucher = alias(apVouchers, "linked_payment_voucher")
		return (
			this.db
				.select({
					document: looseleafSourceDocuments,
					sourceInvoiceId: linkedInvoice.id,
					sourcePurchaseInvoiceId: linkedPurchaseInvoice.id,
					sourcePaymentVoucherId: linkedPaymentVoucher.id,
					paymentMethod: sql<
						string | null
					>`coalesce(${linkedPaymentVoucher.paymentMethod}, ${salesPayments.paymentMethod}::text)`,
					paymentReference: sql<
						string | null
					>`coalesce(${linkedPaymentVoucher.paymentReference}, ${salesPayments.referenceNo})`,
					purchaseOrder: {
						id: linkedPurchaseOrder.id,
						poNo: linkedPurchaseOrder.poNo,
						referenceNo: linkedPurchaseOrder.referenceNo,
					},
					invoice: {
						vatableAmount: salesInvoices.vatableAmount,
						vatExemptAmount: salesInvoices.vatExemptAmount,
						zeroRatedAmount: salesInvoices.zeroRatedAmount,
						outputVatAmount: salesInvoices.outputVatAmount,
					},
					saleSource: {
						transactionDate: salesInvoices.transactionDate,
						netAmount: salesInvoices.netAmount,
						withholdingTax: salesInvoices.withholdingTax,
						branchId: salesInvoices.branchId,
					},
					purchaseAmounts: {
						invoiceDate: linkedPurchaseInvoice.invoiceDate,
						branchId: linkedPurchaseInvoice.branchId,
						grossAmount: linkedPurchaseInvoice.grossAmount,
						taxAmount: linkedPurchaseInvoice.taxAmount,
						totalAmount: linkedPurchaseInvoice.totalAmount,
						atc: linkedPurchaseInvoice.atc,
					},
				})
				.from(looseleafSourceDocuments)
				.leftJoin(
					original,
					and(
						eq(original.id, looseleafSourceDocuments.reversalOfId),
						eq(original.companyId, looseleafSourceDocuments.companyId)
					)
				)
				.leftJoin(
					salesPayments,
					and(
						eq(
							salesPayments.id,
							sql`CASE
								WHEN ${looseleafSourceDocuments.sourceModule} = 'payments' THEN ${numericSourceId(looseleafSourceDocuments.sourceRecordId)}
								WHEN ${original.sourceModule} = 'payments' THEN ${numericSourceId(original.sourceRecordId)}
								ELSE NULL END`
						)
					)
				)
				.leftJoin(
					salesInvoices,
					and(
						eq(salesInvoices.companyId, looseleafSourceDocuments.companyId),
						or(
							and(
								eq(looseleafSourceDocuments.sourceModule, "sales-invoice"),
								eq(salesInvoices.id, numericSourceId(looseleafSourceDocuments.sourceRecordId))
							),
							and(
								eq(original.sourceModule, "sales-invoice"),
								eq(salesInvoices.id, numericSourceId(original.sourceRecordId))
							),
							eq(salesPayments.salesInvoiceId, salesInvoices.id)
						)
					)
				)
				// Resolve source identity separately so historical tax projections keep their existing behavior.
				.leftJoin(
					linkedInvoice,
					and(
						eq(linkedInvoice.companyId, looseleafSourceDocuments.companyId),
						ne(linkedInvoice.status, "draft"),
						eq(looseleafSourceDocuments.documentType, "sale"),
						eq(
							linkedInvoice.id,
							sql`coalesce(${invoiceSourceIdentity(looseleafSourceDocuments)}, ${invoiceSourceIdentity(original)})`
						)
					)
				)
				.leftJoin(
					linkedPurchaseInvoice,
					and(
						eq(linkedPurchaseInvoice.companyId, looseleafSourceDocuments.companyId),
						sql`${linkedPurchaseInvoice.branchId} IS NOT DISTINCT FROM ${looseleafSourceDocuments.branchId}`,
						inArray(linkedPurchaseInvoice.postingStatus, ["posted", "reversed"]),
						eq(looseleafSourceDocuments.documentType, "purchase"),
						eq(looseleafSourceDocuments.journalKind, "purchases_book"),
						eq(
							linkedPurchaseInvoice.id,
							sql`coalesce(${purchaseInvoiceSourceIdentity(looseleafSourceDocuments)}, ${purchaseInvoiceSourceIdentity(original)})`
						)
					)
				)
				.leftJoin(
					linkedPaymentVoucher,
					and(
						eq(linkedPaymentVoucher.companyId, looseleafSourceDocuments.companyId),
						inArray(linkedPaymentVoucher.status, ["paid", "reversed"]),
						eq(looseleafSourceDocuments.documentType, "purchase"),
						eq(looseleafSourceDocuments.journalKind, "cash_disbursements"),
						eq(
							linkedPaymentVoucher.id,
							sql`coalesce(${paymentVoucherSourceIdentity(looseleafSourceDocuments)}, ${paymentVoucherSourceIdentity(original)})`
						)
					)
				)
				.leftJoin(
					linkedPurchaseOrder,
					and(
						eq(linkedPurchaseOrder.id, linkedPurchaseInvoice.purchaseOrderId),
						eq(linkedPurchaseOrder.companyId, looseleafSourceDocuments.companyId),
						sql`${linkedPurchaseOrder.branchId} IS NOT DISTINCT FROM ${linkedPurchaseInvoice.branchId}`
					)
				)
		)
	}

	private async missingPostedPurchases(
		companyId: string,
		records: DocumentOutput[],
		input: ListInput
	): Promise<DocumentOutput[]> {
		const covered = new Map<number, { original: boolean; reversal: boolean }>()
		for (const record of records) {
			if (
				record.journalKind !== "purchases_book" ||
				(record.sourceModule !== "accounts-payable" &&
					record.sourceModule !== "accounts-payable-reversal") ||
				!record.sourceRecordId ||
				!/^\d+$/.test(record.sourceRecordId)
			)
				continue
			const id = Number(record.sourceRecordId)
			const entry = covered.get(id) ?? { original: false, reversal: false }
			if (record.sourceModule === "accounts-payable-reversal" || record.reversalOfId)
				entry.reversal = true
			else entry.original = true
			covered.set(id, entry)
		}
		const invoices = await this.db
			.select({
				invoice: apSupplierInvoices,
				supplierName: suppliers.name,
				supplierTin: suppliers.tin,
				supplierAddress: suppliers.address,
				poNo: apPurchaseOrders.poNo,
				poReference: apPurchaseOrders.referenceNo,
			})
			.from(apSupplierInvoices)
			.leftJoin(
				suppliers,
				and(eq(suppliers.id, apSupplierInvoices.supplierId), eq(suppliers.companyId, companyId))
			)
			.leftJoin(
				apPurchaseOrders,
				and(
					eq(apPurchaseOrders.id, apSupplierInvoices.purchaseOrderId),
					eq(apPurchaseOrders.companyId, companyId),
					sql`${apPurchaseOrders.branchId} IS NOT DISTINCT FROM ${apSupplierInvoices.branchId}`
				)
			)
			.where(
				and(
					eq(apSupplierInvoices.companyId, companyId),
					inArray(apSupplierInvoices.postingStatus, ["posted", "reversed"])
				)
			)
		const search = input.search?.trim().toLowerCase()
		const output: DocumentOutput[] = []
		for (const row of invoices) {
			try {
				const state = covered.get(row.invoice.id) ?? { original: false, reversal: false }
				const movements: Array<"original" | "reversal"> = []
				if (!state.original) movements.push("original")
				if (row.invoice.postingStatus === "reversed" && !state.reversal) movements.push("reversal")
				for (const movement of movements) {
					const presented = this.presentMissingPurchase(row, movement)
					if (!presented) continue
					if (input.dateFrom && presented.documentDate < input.dateFrom) continue
					if (input.dateTo && presented.documentDate > input.dateTo) continue
					if (
						search &&
						![
							presented.partyName,
							presented.partyTin ?? "",
							presented.invoiceNo ?? "",
							presented.referenceNo,
							presented.purchaseOrderNo ?? "",
							presented.purchaseOrderReferenceNo ?? "",
							presented.description,
						]
							.join(" ")
							.toLowerCase()
							.includes(search)
					)
						continue
					output.push(presented)
				}
			} catch (error) {
				const kind = error instanceof Error ? error.name : "Error"
				console.warn(`[purchases-book] skipped AP invoice ${row.invoice.id} (${kind})`)
			}
		}
		return output
	}

	private presentMissingPurchase(
		row: {
			invoice: typeof apSupplierInvoices.$inferSelect
			supplierName: string | null
			supplierTin: string | null
			supplierAddress: string | null
			poNo: string | null
			poReference: string | null
		},
		movement: "original" | "reversal"
	): DocumentOutput | null {
		const invoice = row.invoice
		if (!invoice.companyId) return null
		const reversal = movement === "reversal"
		const inclusive = Number(invoice.totalAmount)
		if (!Number.isFinite(inclusive)) return null
		const signed = (reversal ? -Math.abs(inclusive) : inclusive).toFixed(2)
		const treatment = Number(invoice.taxAmount) > 0 ? "vatable" : "tax_exempt"
		const split = purchaseVatSplit({
			inclusive: signed,
			taxTreatment: treatment,
			recordedNet: invoice.grossAmount,
			recordedTax: invoice.taxAmount,
			recordedTotal: invoice.totalAmount,
		})
		const now = new Date()
		const documentDate = reversal ? invoice.updatedAt : invoice.invoiceDate
		return {
			id: (reversal ? 1_500_000_000 : 1_000_000_000) + invoice.id,
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			documentType: "purchase",
			journalKind: "purchases_book",
			documentDate: formatDateInManila(documentDate),
			partyTin: row.supplierTin,
			partyName: row.supplierName ?? "Supplier",
			partyAddress: row.supplierAddress,
			invoiceNo: invoice.invoiceNo,
			referenceNo: reversal ? `AP-${invoice.id}-REV` : `AP-${invoice.id}`,
			sourceModule: reversal ? "accounts-payable-reversal" : "accounts-payable",
			sourceRecordId: String(invoice.id),
			sourceInvoiceId: null,
			sourcePurchaseInvoiceId: invoice.id,
			purchaseOrderId: row.poNo ? invoice.purchaseOrderId : null,
			purchaseOrderNo: row.poNo,
			purchaseOrderReferenceNo: row.poReference,
			sourcePaymentVoucherId: null,
			postingStatus: reversal ? "posted" : invoice.postingStatus,
			canonicalJournalEntryId: positiveId(
				reversal ? invoice.reversalJournalEntryId : invoice.journalEntryId
			),
			postedAccounts: [],
			reversalOfId: null,
			description: reversal
				? `Reversal of purchase invoice ${invoice.invoiceNo}`
				: `Purchase invoice ${invoice.invoiceNo}`,
			taxTreatment: treatment,
			grossAmount: split.grossAmount,
			vatRate: Number(invoice.taxAmount) > 0 ? "0.120000" : "0.000000",
			vatExclusiveAmount: split.vatExclusiveAmount,
			vatAmount: split.vatAmount,
			withholdingAmount: null,
			adjustedFromSource: false,
			vatableAmount: treatment === "vatable" ? split.grossAmount : "0.00",
			taxExemptAmount: treatment === "tax_exempt" ? split.grossAmount : "0.00",
			zeroRatedAmount: "0.00",
			createdById: invoice.createdById,
			createdAt: (invoice.createdAt ?? now).toISOString(),
			updatedAt: (invoice.updatedAt ?? now).toISOString(),
		}
	}

	private noteSalesWithoutWithholding(records: DocumentOutput[]) {
		const missing = records.filter(
			row => row.journalKind === "sales_book" && row.sourceInvoiceId && !row.withholdingAmount
		).length
		if (missing) console.warn(`[sales-book] ${missing} posted invoices have no stored withholding`)
	}

	private async applyPurchaseWithholding(records: DocumentOutput[]) {
		const ids = [
			...new Set(
				records.flatMap(row =>
					typeof row.sourcePurchaseInvoiceId === "number" ? [row.sourcePurchaseInvoiceId] : []
				)
			),
		]
		if (!ids.length) return
		const lines = await this.db
			.select({
				invoiceId: apSupplierInvoiceLines.supplierInvoiceId,
				lineAtc: apSupplierInvoiceLines.atc,
				poLineAtc: apPurchaseOrderLines.atc,
			})
			.from(apSupplierInvoiceLines)
			.leftJoin(
				apPurchaseOrderLines,
				eq(apPurchaseOrderLines.id, apSupplierInvoiceLines.matchedPoLineId)
			)
			.where(inArray(apSupplierInvoiceLines.supplierInvoiceId, ids))
		const bills = await this.db
			.select({
				id: apSupplierInvoices.id,
				atc: apSupplierInvoices.atc,
				supplierAtc: suppliers.atc,
			})
			.from(apSupplierInvoices)
			.leftJoin(
				suppliers,
				and(
					eq(suppliers.id, apSupplierInvoices.supplierId),
					eq(suppliers.companyId, apSupplierInvoices.companyId)
				)
			)
			.where(inArray(apSupplierInvoices.id, ids))
		const rates = await this.db
			.select({ code: taxTypes.code, rate: taxTypes.rate })
			.from(taxTypes)
			.where(eq(taxTypes.isActive, true))
		const rateByCode = new Map(
			rates.map(row => [row.code.trim().toUpperCase(), Number(row.rate)] as const)
		)
		const billById = new Map(bills.map(row => [row.id, row]))
		const linesByInvoice = new Map<number, typeof lines>()
		for (const line of lines) {
			const group = linesByInvoice.get(line.invoiceId) ?? []
			group.push(line)
			linesByInvoice.set(line.invoiceId, group)
		}
		let missingAtc = 0
		for (const record of records) {
			if (typeof record.sourcePurchaseInvoiceId !== "number") continue
			const bill = billById.get(record.sourcePurchaseInvoiceId)
			const lineRows = linesByInvoice.get(record.sourcePurchaseInvoiceId) ?? []
			const code = [
				...lineRows.map(line => line.lineAtc),
				...lineRows.map(line => line.poLineAtc),
				bill?.atc,
				bill?.supplierAtc,
			].find(value => value?.trim())
			const settings = code ? rateByCode.get(code.trim().toUpperCase()) : null
			const withholding = withholdingForAtc(record.vatExclusiveAmount, code, settings ?? null)
			record.withholdingAmount = withholding.withholding
			if (!withholding.hasCode && (settings ?? 0) <= 0) missingAtc += 1
		}
		if (missingAtc) console.warn(`[purchases-book] ${missingAtc} posted bills have no ATC`)
		const keys = records.flatMap(row =>
			typeof row.sourcePurchaseInvoiceId === "number" && row.companyId
				? [`${row.companyId}:invoice:${row.sourcePurchaseInvoiceId}`]
				: []
		)
		if (!keys.length) return
		const saved = await this.db
			.select({
				collectionKey: gamPageCollections.collectionKey,
				payload: gamPageCollections.payload,
			})
			.from(gamPageCollections)
			.where(
				and(
					eq(gamPageCollections.moduleKey, "ap-withholding"),
					inArray(gamPageCollections.collectionKey, keys)
				)
			)
		const totals = new Map(
			saved.flatMap(row => {
				const total =
					row.payload && typeof row.payload === "object" && "total" in row.payload
						? String((row.payload as { total?: unknown }).total ?? "")
						: ""
				return total ? [[row.collectionKey, total] as const] : []
			})
		)
		for (const record of records) {
			const total = totals.get(`${record.companyId}:invoice:${record.sourcePurchaseInvoiceId}`)
			if (total) record.withholdingAmount = total
		}
	}

	private async syntheticPurchase(companyId: string, id: number) {
		const reversal = id >= 1_500_000_000 && id < 2_000_000_000
		const original = id >= 1_000_000_000 && id < 1_500_000_000
		if (!reversal && !original) return null
		const invoiceId = id - (reversal ? 1_500_000_000 : 1_000_000_000)
		const [row] = await this.db
			.select({
				invoice: apSupplierInvoices,
				supplierName: suppliers.name,
				supplierTin: suppliers.tin,
				supplierAddress: suppliers.address,
				poNo: apPurchaseOrders.poNo,
				poReference: apPurchaseOrders.referenceNo,
			})
			.from(apSupplierInvoices)
			.leftJoin(
				suppliers,
				and(eq(suppliers.id, apSupplierInvoices.supplierId), eq(suppliers.companyId, companyId))
			)
			.leftJoin(
				apPurchaseOrders,
				and(
					eq(apPurchaseOrders.id, apSupplierInvoices.purchaseOrderId),
					eq(apPurchaseOrders.companyId, companyId),
					sql`${apPurchaseOrders.branchId} IS NOT DISTINCT FROM ${apSupplierInvoices.branchId}`
				)
			)
			.where(
				and(
					eq(apSupplierInvoices.id, invoiceId),
					eq(apSupplierInvoices.companyId, companyId),
					inArray(apSupplierInvoices.postingStatus, ["posted", "reversed"])
				)
			)
			.limit(1)
		if (!row) return null
		if (reversal && row.invoice.postingStatus !== "reversed") return null
		return this.presentMissingPurchase(row, reversal ? "reversal" : "original")
	}

	private async loadPostedAccounts(companyId: string, entryIds: Array<number | null>) {
		const ids = [...new Set(entryIds.filter((id): id is number => typeof id === "number"))]
		const result = new Map<number, DocumentOutput["postedAccounts"]>()
		if (!ids.length) return result
		const rows = await this.db
			.select({
				entryId: glJournalEntries.id,
				accountId: chartOfAccounts.id,
				accountCode: financeChartAccounts.accountCode,
				accountName: chartOfAccounts.accountName,
				debitAmount: glJournalEntryLines.debitAmount,
				creditAmount: glJournalEntryLines.creditAmount,
			})
			.from(glJournalEntryLines)
			.innerJoin(glJournalEntries, eq(glJournalEntries.id, glJournalEntryLines.entryId))
			.innerJoin(financeChartAccounts, eq(financeChartAccounts.id, glJournalEntryLines.accountId))
			.leftJoin(
				chartOfAccounts,
				and(
					eq(chartOfAccounts.companyId, glJournalEntries.companyId),
					eq(chartOfAccounts.accountCode, financeChartAccounts.accountCode)
				)
			)
			.where(
				and(
					eq(glJournalEntries.companyId, companyId),
					inArray(glJournalEntries.id, ids),
					inArray(glJournalEntries.status, ["Posted", "Reversed"])
				)
			)
			.orderBy(glJournalEntries.id, glJournalEntryLines.lineNo)
		for (const { entryId, ...account } of rows) {
			const accounts = result.get(entryId) ?? []
			accounts.push(account)
			result.set(entryId, accounts)
		}
		return result
	}

	private mapDocument(
		row: DocumentRow,
		invoice?: SalesSnapshot | null,
		sourceInvoiceId?: number | null,
		sourcePurchaseInvoiceId?: number | null,
		sourcePaymentVoucherId?: number | null,
		postedAccounts: DocumentOutput["postedAccounts"] = [],
		purchaseOrder?: PurchaseOrderReference | null,
		purchaseAmounts?: {
			invoiceDate?: Date | null
			branchId?: number | null
			grossAmount: string | null
			taxAmount: string | null
			totalAmount: string | null
			atc?: string | null
		} | null,
		saleSource?: {
			transactionDate?: Date | null
			netAmount?: string | null
			withholdingTax?: string | null
			branchId?: number | null
		} | null
	): DocumentOutput {
		const order =
			row.documentType === "purchase" &&
			row.journalKind === "purchases_book" &&
			sourcePurchaseInvoiceId
				? purchaseOrder
				: null
		const projection =
			(invoice ? projectLooseleafSalesSnapshot(row.grossAmount, invoice) : null) ??
			projectLooseleafDocument({
				documentType: row.documentType,
				taxTreatment: row.taxTreatment,
				grossAmount: row.grossAmount,
				vatRate: row.vatRate,
			})
		const inclusive = Number(row.grossAmount).toFixed(2)
		const storedDate = formatDateInManila(row.documentDate)
		const reversal =
			row.reversalOfId !== null ||
			(row.sourceModule?.endsWith("-reversal") ?? false) ||
			Number(row.grossAmount) < 0
		let documentDate = storedDate
		let grossAmount = inclusive
		let branchId = row.branchId
		let adjustedFromSource = false
		let withholdingAmount: string | null = null
		if (
			row.journalKind === "sales_book" &&
			saleSource?.netAmount !== null &&
			saleSource?.netAmount !== undefined &&
			saleSource.transactionDate
		) {
			const aligned = sourceAdjustedBook({
				storedDate,
				storedGross: inclusive,
				storedBranchId: row.branchId,
				sourceDate: formatDateInManila(saleSource.transactionDate),
				sourceGross: Number(saleSource.netAmount).toFixed(2),
				sourceBranchId: saleSource.branchId ?? null,
				reversal,
			})
			adjustedFromSource = aligned.adjustedFromSource
			documentDate = aligned.documentDate
			grossAmount = aligned.grossAmount
			branchId = aligned.branchId
			if (aligned.adjustedFromSource)
				console.warn(`[sales-book] adjusted row ${row.id} (${aligned.fields.join(", ")})`)
			const storedWithholding = Number(saleSource.withholdingTax)
			withholdingAmount =
				Number.isFinite(storedWithholding) && storedWithholding !== 0
					? storedWithholding.toFixed(2)
					: null
		}
		const purchaseSplit =
			row.journalKind === "purchases_book"
				? purchaseVatSplit({
						inclusive: purchaseAmounts?.totalAmount
							? Number(purchaseAmounts.totalAmount).toFixed(2)
							: grossAmount,
						taxTreatment: row.taxTreatment,
						recordedNet: purchaseAmounts?.grossAmount,
						recordedTax: purchaseAmounts?.taxAmount,
						recordedTotal: purchaseAmounts?.totalAmount,
					})
				: null
		if (
			row.journalKind === "purchases_book" &&
			purchaseAmounts?.totalAmount !== null &&
			purchaseAmounts?.totalAmount !== undefined &&
			purchaseAmounts.invoiceDate
		) {
			const aligned = sourceAdjustedBook({
				storedDate,
				storedGross: inclusive,
				storedBranchId: row.branchId,
				sourceDate: formatDateInManila(purchaseAmounts.invoiceDate),
				sourceGross: Number(purchaseAmounts.totalAmount).toFixed(2),
				sourceBranchId: purchaseAmounts.branchId ?? null,
				reversal,
			})
			adjustedFromSource = aligned.adjustedFromSource
			documentDate = aligned.documentDate
			grossAmount = aligned.grossAmount
			branchId = aligned.branchId
			if (aligned.adjustedFromSource)
				console.warn(`[purchases-book] adjusted row ${row.id} (${aligned.fields.join(", ")})`)
		}
		const salesProjection =
			row.journalKind === "sales_book" &&
			saleSource?.netAmount !== null &&
			saleSource?.netAmount !== undefined
				? (projectLooseleafSalesSnapshot(
						grossAmount,
						invoice ?? {
							vatableAmount: "0",
							vatExemptAmount: "0",
							zeroRatedAmount: "0",
							outputVatAmount: "0",
						}
					) ?? projection)
				: projection
		return {
			...row,
			postedAccounts,
			sourceInvoiceId: sourceInvoiceId ?? null,
			sourcePurchaseInvoiceId: sourcePurchaseInvoiceId ?? null,
			sourcePaymentVoucherId: sourcePaymentVoucherId ?? null,
			purchaseOrderId: order?.id ?? null,
			purchaseOrderNo: order?.poNo ?? null,
			purchaseOrderReferenceNo: order?.referenceNo ?? null,
			documentDate,
			branchId,
			grossAmount,
			vatRate: Number(row.vatRate).toFixed(6),
			...salesProjection,
			...(purchaseSplit
				? {
						grossAmount: reversal
							? `-${purchaseSplit.grossAmount.replace("-", "")}`
							: purchaseSplit.grossAmount,
						vatExclusiveAmount: reversal
							? `-${purchaseSplit.vatExclusiveAmount.replace("-", "")}`
							: purchaseSplit.vatExclusiveAmount,
						vatAmount: reversal
							? `-${purchaseSplit.vatAmount.replace("-", "")}`
							: purchaseSplit.vatAmount,
					}
				: {}),
			withholdingAmount,
			adjustedFromSource,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}
	}

	private validateBusinessRules(input: {
		documentType: "sale" | "purchase"
		invoiceNo?: string | null
		partyName: string
		referenceNo: string
		description: string
		grossAmount: string
		vatRate: string
	}) {
		if (!input.partyName.trim()) throw new BadRequestException("Party name is required.")
		if (!input.referenceNo.trim()) throw new BadRequestException("Reference number is required.")
		if (!input.description.trim()) throw new BadRequestException("Description is required.")
		if (input.documentType === "sale" && !input.invoiceNo?.trim()) {
			throw new BadRequestException("Invoice number is required for sales.")
		}
		if (!Number.isFinite(Number(input.grossAmount)) || Number(input.grossAmount) <= 0) {
			throw new BadRequestException("Gross amount must be positive.")
		}
		if (!Number.isFinite(Number(input.vatRate)) || Number(input.vatRate) < 0) {
			throw new BadRequestException("VAT rate must be valid.")
		}
	}

	private throwIfDuplicate(error: unknown, referenceNo: string): never | void {
		if (
			error &&
			typeof error === "object" &&
			"code" in error &&
			(error as { code?: string }).code === "23505"
		) {
			throw new ConflictException(`Reference ${referenceNo.trim()} already exists.`)
		}
	}
}
