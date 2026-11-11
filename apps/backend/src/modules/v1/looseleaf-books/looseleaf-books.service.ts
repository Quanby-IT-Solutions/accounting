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

import { projectLooseleafDocument, projectLooseleafSalesSnapshot } from "@repo/contracts"
import { createDBClient } from "@repo/db/client"
import {
	apPurchaseOrders,
	apSupplierInvoices,
	apVouchers,
	chartOfAccounts,
	companies,
	financeChartAccounts,
	glJournalEntries,
	glJournalEntryLines,
	looseleafSourceDocuments,
	salesInvoices,
	salesPayments,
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
		const conditions = [
			eq(looseleafSourceDocuments.companyId, company.id),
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
		return {
			company,
			records: rows
				.map(row =>
					this.mapDocument(
						row.document,
						row.invoice,
						row.sourceInvoiceId,
						row.sourcePurchaseInvoiceId,
						row.sourcePaymentVoucherId,
						postedAccounts.get(row.document.canonicalJournalEntryId ?? -1) ?? [],
						row.purchaseOrder
					)
				)
				.filter(row => {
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
		if (!row) throw new NotFoundException(`Source document #${id} not found.`)
		const postedAccounts = await this.loadPostedAccounts(company.id, [
			row.document.canonicalJournalEntryId,
		])
		return this.mapDocument(
			row.document,
			row.invoice,
			row.sourceInvoiceId,
			row.sourcePurchaseInvoiceId,
			row.sourcePaymentVoucherId,
			postedAccounts.get(row.document.canonicalJournalEntryId ?? -1) ?? [],
			row.purchaseOrder
		)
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
						eq(looseleafSourceDocuments.sourceModule, "payments"),
						eq(salesPayments.id, numericSourceId(looseleafSourceDocuments.sourceRecordId))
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
		purchaseOrder?: PurchaseOrderReference | null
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
		return {
			...row,
			postedAccounts,
			sourceInvoiceId: sourceInvoiceId ?? null,
			sourcePurchaseInvoiceId: sourcePurchaseInvoiceId ?? null,
			sourcePaymentVoucherId: sourcePaymentVoucherId ?? null,
			purchaseOrderId: order?.id ?? null,
			purchaseOrderNo: order?.poNo ?? null,
			purchaseOrderReferenceNo: order?.referenceNo ?? null,
			documentDate: formatDateInManila(row.documentDate),
			grossAmount: Number(row.grossAmount).toFixed(2),
			vatRate: Number(row.vatRate).toFixed(6),
			...projection,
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
