import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { and, desc, eq, inArray } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	adjustmentDocuments,
	auditLogs,
	chartOfAccounts,
	customers,
	glJournalEntries,
	looseleafSourceDocuments,
	productsServices,
	refundTransactions,
	salesInvoiceLines,
	salesInvoices,
	salesReturns,
	users,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"
import { DocumentArchiveService } from "@/modules/document-archive/document-archive.service"
import { CanonicalPostingService } from "@/modules/v1/accounting-engine/canonical-posting.service"
import { createPostedAdjustmentDocument } from "@/modules/v1/adjustment-documents/adjustment-document.factory"
import { buildSalesReturnPostingLines } from "@/modules/v1/sales-controls/sales-control-posting.rules"

type SalesReturnOutput = V1Outputs["salesReturns"]["list"][number]
type SalesReturnListInput = NonNullable<V1Inputs["salesReturns"]["list"]>
type SalesReturnRequestInput = V1Inputs["salesReturns"]["request"]
type SalesReturnUpdateInput = V1Inputs["salesReturns"]["update"]
type SalesReturnApproveInput = V1Inputs["salesReturns"]["approve"]
type SalesReturnRejectInput = V1Inputs["salesReturns"]["reject"]
type SalesReturnPostInput = V1Inputs["salesReturns"]["post"]

type SalesReturnRow = typeof salesReturns.$inferSelect
type ApprovalStatus = SalesReturnOutput["approvalStatus"]

const REJECTED_PREFIX = "[REJECTED]"

function toNumber(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	return Number.isFinite(parsed) ? parsed : 0
}

function toMoney(value: string | number | null | undefined) {
	return toNumber(value).toFixed(2)
}

function toQuantity(value: string | number | null | undefined) {
	return toNumber(value).toFixed(4)
}

function toTimestamp(value: Date | null | undefined) {
	return value ? value.toISOString() : new Date(0).toISOString()
}

function invoiceDocumentNo(invoice: { receiptNo: string; invoiceNo?: string | null }) {
	return invoice.invoiceNo?.trim() || invoice.receiptNo
}

function round2(value: number) {
	return Math.round((value + Number.EPSILON) * 100) / 100
}

function returnNo(id: number) {
	return `RET-${new Date().getFullYear()}-${String(id).padStart(6, "0")}`
}

function isRejectedReason(reason: string) {
	return reason.trim().toUpperCase().startsWith(REJECTED_PREFIX)
}

function stripRejectedPrefix(reason: string) {
	if (!isRejectedReason(reason)) return reason
	return reason.replace(/^\[REJECTED\]\s*/i, "").trim()
}

@Injectable()
export class SalesReturnsService {
	private readonly db = createDBClient()
	constructor(
		private readonly canonicalPosting: CanonicalPostingService,
		private readonly documentArchive: DocumentArchiveService
	) {}

	async list(input: SalesReturnListInput): Promise<SalesReturnOutput[]> {
		const filters = [
			input.salesInvoiceId ? eq(salesReturns.salesInvoiceId, input.salesInvoiceId) : undefined,
			input.itemCondition ? eq(salesReturns.itemCondition, input.itemCondition) : undefined,
		].filter(Boolean)

		const rows =
			filters.length > 0
				? await this.db
						.select()
						.from(salesReturns)
						.where(and(...filters))
						.orderBy(desc(salesReturns.id))
				: await this.db.select().from(salesReturns).orderBy(desc(salesReturns.id))

		const hydrated = await this.hydrate(rows)
		const search = input.search?.trim().toLowerCase()
		return hydrated.filter(row => {
			const approvalMatches = input.approvalStatus
				? row.approvalStatus === input.approvalStatus
				: true
			const postingMatches = input.postingStatus ? row.postingStatus === input.postingStatus : true
			const terminalMatches = input.terminalId ? row.terminalId === input.terminalId : true
			const branchMatches = input.branchId ? row.branchId === input.branchId : true
			if (!approvalMatches || !postingMatches || !terminalMatches || !branchMatches) return false
			if (!search) return true

			return [
				row.returnNo,
				row.originalReceiptNo,
				row.originalSaleReference,
				row.itemName,
				row.customerName ?? "",
				row.returnReason,
				row.creditMemoRef ?? "",
				row.linkedRefundRef ?? "",
			]
				.join(" ")
				.toLowerCase()
				.includes(search)
		})
	}

	async get(id: number): Promise<SalesReturnOutput> {
		const row = await this.getReturnRow(id)
		const [result] = await this.hydrate([row])
		if (!result) throw new NotFoundException(`Sales return #${id} not found.`)
		return result
	}

	async request(input: SalesReturnRequestInput): Promise<SalesReturnOutput> {
		if (!input.returnReason.trim()) throw new BadRequestException("Return reason is required.")
		if (!input.itemCondition) throw new BadRequestException("Item condition is required.")
		if (toNumber(input.quantityReturned) <= 0)
			throw new BadRequestException("Returned quantity must be positive.")
		if (toNumber(input.returnAmount) <= 0)
			throw new BadRequestException("Return amount must be positive.")

		// Prevent unreferenced returns: an original sale is always required.
		const invoice = await this.getInvoice(input.salesInvoiceId)
		this.assertInvoiceCanBeReturned(invoice)

		const line = await this.resolveLine(invoice.id, input.salesInvoiceLineId)
		const quantitySold = toNumber(line.quantity)
		const priorReturned = await this.getReturnedQuantity(line.id)
		const eligible = Math.max(quantitySold - priorReturned, 0)
		if (toNumber(input.quantityReturned) > eligible + 0.0001) {
			throw new BadRequestException(
				`Returned quantity exceeds remaining eligible quantity (${eligible.toFixed(4)}).`
			)
		}

		if (input.linkedRefundId)
			await this.assertRefundBelongsToInvoice(input.linkedRefundId, invoice.id)

		const requestedById = input.requestedById?.trim() || null
		const outputVat =
			input.outputVatAmount ??
			this.computeProportionalVat({
				invoiceNet: toNumber(invoice.netAmount),
				invoiceVat: toNumber(invoice.outputVatAmount),
				returnAmount: toNumber(input.returnAmount),
			})

		const [created] = await this.db
			.insert(salesReturns)
			.values({
				salesInvoiceId: invoice.id,
				salesInvoiceLineId: line.id,
				returnNo: `RET-REQ-${Date.now()}`,
				reason: input.returnReason.trim(),
				quantitySold: toQuantity(quantitySold),
				quantityReturned: toQuantity(input.quantityReturned),
				itemCondition: input.itemCondition,
				restock: input.restock ?? input.itemCondition === "good",
				returnAmount: toMoney(input.returnAmount),
				outputVatAmount: toMoney(outputVat),
				linkedRefundId: input.linkedRefundId ?? null,
				creditMemoRef: input.creditMemoRef?.trim() || null,
				notes: input.notes?.trim() || null,
				processedById: requestedById,
				approvedById: null,
				returnedAt: new Date(0),
				createdAt: new Date(),
			})
			.returning()

		if (!created) throw new BadRequestException("Failed to create sales return request.")

		await this.db
			.update(salesReturns)
			.set({ returnNo: returnNo(created.id) })
			.where(eq(salesReturns.id, created.id))

		await this.writeAudit({
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			userId: requestedById,
			action: "create",
			entityId: String(created.id),
			activity: `Requested sales return ${returnNo(created.id)} for ${invoiceDocumentNo(invoice)}`,
			note: input.notes,
		})

		return this.get(created.id)
	}

	async update(input: SalesReturnUpdateInput): Promise<SalesReturnOutput> {
		const existing = await this.getReturnRow(input.id)
		if (
			existing.returnedAt.getTime() > 0 ||
			existing.originalJournalEntryId !== null ||
			isRejectedReason(existing.reason)
		) {
			throw new BadRequestException("Only pending sales return requests can be edited.")
		}

		const nextQuantity = input.quantityReturned ?? toNumber(existing.quantityReturned)
		if (nextQuantity <= 0) throw new BadRequestException("Returned quantity must be positive.")
		const nextAmount = input.returnAmount ?? toNumber(existing.returnAmount)
		if (nextAmount <= 0) throw new BadRequestException("Return amount must be positive.")

		if (existing.salesInvoiceLineId) {
			const line = await this.getLine(existing.salesInvoiceLineId)
			const priorReturned = await this.getReturnedQuantity(line.id, input.id)
			const eligible = Math.max(toNumber(line.quantity) - priorReturned, 0)
			if (nextQuantity > eligible + 0.0001) {
				throw new BadRequestException(
					`Returned quantity exceeds remaining eligible quantity (${eligible.toFixed(4)}).`
				)
			}
		}

		if (input.linkedRefundId)
			await this.assertRefundBelongsToInvoice(input.linkedRefundId, existing.salesInvoiceId)

		const [updated] = await this.db
			.update(salesReturns)
			.set({
				reason: input.returnReason?.trim() || existing.reason,
				quantityReturned: input.quantityReturned
					? toQuantity(input.quantityReturned)
					: existing.quantityReturned,
				itemCondition: input.itemCondition ?? existing.itemCondition,
				restock: input.restock ?? existing.restock,
				returnAmount: input.returnAmount ? toMoney(input.returnAmount) : existing.returnAmount,
				outputVatAmount:
					input.outputVatAmount !== undefined
						? toMoney(input.outputVatAmount)
						: existing.outputVatAmount,
				linkedRefundId:
					input.linkedRefundId === undefined
						? existing.linkedRefundId
						: (input.linkedRefundId ?? null),
				creditMemoRef:
					input.creditMemoRef !== undefined
						? input.creditMemoRef.trim() || null
						: existing.creditMemoRef,
				notes: input.notes !== undefined ? input.notes.trim() || null : existing.notes,
			})
			.where(eq(salesReturns.id, input.id))
			.returning()

		if (!updated) throw new NotFoundException(`Sales return #${input.id} not found.`)
		return this.get(updated.id)
	}

	async approve(input: SalesReturnApproveInput): Promise<SalesReturnOutput> {
		const existing = await this.getReturnRow(input.id)
		if (existing.returnedAt.getTime() > 0)
			throw new BadRequestException("Sales return is already posted.")
		if (existing.originalJournalEntryId !== null)
			throw new BadRequestException("Sales return is already approved.")
		if (isRejectedReason(existing.reason))
			throw new BadRequestException("Rejected sales return cannot be approved.")

		const approverId = input.approvedById?.trim() || (await this.getDefaultUserId())
		const invoice = await this.getInvoice(existing.salesInvoiceId)
		if (!invoice.canonicalJournalEntryId) {
			throw new BadRequestException("The posted sales invoice has no canonical journal entry.")
		}

		await this.db
			.update(salesReturns)
			.set({
				approvedById: approverId,
				originalJournalEntryId: invoice.canonicalJournalEntryId,
			})
			.where(eq(salesReturns.id, input.id))

		await this.writeAudit({
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			userId: approverId,
			action: "update",
			entityId: String(input.id),
			activity: `Approved sales return ${existing.returnNo}`,
			note: input.notes,
		})

		return this.get(input.id)
	}

	async reject(input: SalesReturnRejectInput): Promise<SalesReturnOutput> {
		const existing = await this.getReturnRow(input.id)
		if (existing.returnedAt.getTime() > 0)
			throw new BadRequestException("Posted sales return cannot be rejected.")

		const rejectionReason =
			input.reason?.trim() || stripRejectedPrefix(existing.reason) || "Rejected by approver"

		await this.db
			.update(salesReturns)
			.set({
				approvedById: null,
				originalJournalEntryId: null,
				reason: `${REJECTED_PREFIX} ${rejectionReason}`,
			})
			.where(eq(salesReturns.id, input.id))

		const invoice = await this.getInvoice(existing.salesInvoiceId)
		await this.writeAudit({
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			userId: input.rejectedById?.trim() || null,
			action: "update",
			entityId: String(input.id),
			activity: `Rejected sales return ${existing.returnNo}`,
			note: input.reason,
		})

		return this.get(input.id)
	}

	async post(input: SalesReturnPostInput): Promise<SalesReturnOutput> {
		let existing = await this.getReturnRow(input.id)
		if (existing.originalJournalEntryId === null) {
			throw new BadRequestException("Approval is required before posting a sales return.")
		}
		if (existing.returnedAt.getTime() > 0)
			throw new BadRequestException("Sales return is already posted.")
		if (isRejectedReason(existing.reason))
			throw new BadRequestException("Rejected sales returns cannot be posted.")

		let invoice = await this.getInvoice(existing.salesInvoiceId)
		this.assertInvoiceCanBeReturned(invoice)

		const reversalEntryId = await this.db.transaction(async tx => {
			const current = await this.getReturnRow(input.id, tx, true)
			if (current.returnedAt.getTime() > 0) {
				if (!current.reversalJournalEntryId)
					throw new BadRequestException("Posted adjustment has no linked reversal journal.")
				return current.reversalJournalEntryId
			}
			if (current.salesInvoiceId !== invoice.id)
				throw new BadRequestException("Adjustment invoice changed. Reload before posting.")
			if (isRejectedReason(current.reason))
				throw new BadRequestException("Rejected adjustments cannot be posted.")
			if (current.originalJournalEntryId === null)
				throw new BadRequestException("Approval is required before posting this adjustment.")
			existing = current
			// Match the payment workflow: lock the invoice before acquiring journal/account locks.
			invoice = await this.getInvoice(invoice.id, tx, true)
			this.assertInvoiceCanBeReturned(invoice)

			const entryId = await this.createReturnReversalEntry(
				tx,
				invoice,
				existing,
				input.postedById?.trim() || existing.processedById
			)

			await tx
				.update(salesReturns)
				.set({ reversalJournalEntryId: entryId, returnedAt: new Date() })
				.where(eq(salesReturns.id, input.id))

			// Update original sale return status: mark fully returned invoices as refunded.
			const postedReturnTotal = await this.getPostedReturnTotal(tx, invoice.id)
			const totalAfterPost = postedReturnTotal + toNumber(existing.returnAmount)
			if (totalAfterPost + 0.009 >= toNumber(invoice.netAmount) && invoice.status !== "voided") {
				await tx
					.update(salesInvoices)
					.set({ status: "refunded", updatedAt: new Date() })
					.where(eq(salesInvoices.id, invoice.id))
			} else {
				await tx
					.update(salesInvoices)
					.set({ updatedAt: new Date() })
					.where(eq(salesInvoices.id, invoice.id))
			}

			await createPostedAdjustmentDocument(tx, {
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				terminalId: invoice.terminalId,
				sourceModule: "sales-returns",
				sourceRecordId: existing.id,
				documentType: "sales_return",
				originalInvoice: invoice,
				journalEntryId: entryId,
				issuedById: input.postedById?.trim() || existing.processedById,
				reason: existing.reason,
				adjustmentAmount: existing.returnAmount,
				outputVatAmount: existing.outputVatAmount,
				resultingBalance: invoice.balanceDue,
				approvedById: existing.approvedById,
				quantityAdjusted: existing.quantityReturned,
				creditMemoRef: existing.creditMemoRef,
				notes: existing.notes ?? input.notes,
			})

			await this.documentArchive.captureInvoice(
				tx,
				invoice.id,
				"sales_return",
				input.postedById?.trim() || existing.processedById || undefined
			)
			return entryId
		})

		await this.writeAudit({
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			userId: input.postedById?.trim() || null,
			action: "return",
			entityId: String(input.id),
			activity: `Posted sales return ${existing.returnNo} for ${invoiceDocumentNo(invoice)}`,
			note: input.notes,
		})

		if (existing.restock) {
			await this.writeAudit({
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				userId: input.postedById?.trim() || null,
				action: "update",
				entityId: String(input.id),
				activity: `Restored inventory for ${existing.returnNo} (${toQuantity(existing.quantityReturned)} unit/s)`,
			})
		}

		await this.writeAudit({
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			userId: input.postedById?.trim() || null,
			action: "export",
			entityId: String(input.id),
			activity: `Included sales return ${existing.returnNo} in BIR/sales reports`,
		})

		if (!reversalEntryId)
			throw new BadRequestException("Failed to post sales return reversal entry.")
		return this.get(input.id)
	}

	private async hydrate(rows: SalesReturnRow[]): Promise<SalesReturnOutput[]> {
		if (rows.length === 0) return []

		const invoiceIds = Array.from(new Set(rows.map(row => row.salesInvoiceId)))
		const invoices = await this.db
			.select({
				id: salesInvoices.id,
				receiptNo: salesInvoices.receiptNo,
				invoiceNo: salesInvoices.invoiceNo,
				transactionNo: salesInvoices.transactionNo,
				terminalId: salesInvoices.terminalId,
				branchId: salesInvoices.branchId,
				customerId: salesInvoices.customerId,
				netAmount: salesInvoices.netAmount,
			})
			.from(salesInvoices)
			.where(inArray(salesInvoices.id, invoiceIds))
		const invoiceMap = new Map(invoices.map(invoice => [invoice.id, invoice]))

		const customerIds = Array.from(
			new Set(
				invoices
					.map(invoice => invoice.customerId)
					.filter((id): id is number => typeof id === "number")
			)
		)
		const customerRows = customerIds.length
			? await this.db
					.select({ id: customers.id, name: customers.name })
					.from(customers)
					.where(inArray(customers.id, customerIds))
			: []
		const customerMap = new Map(customerRows.map(customer => [customer.id, customer.name]))

		const lineIds = Array.from(
			new Set(
				rows.map(row => row.salesInvoiceLineId).filter((id): id is number => typeof id === "number")
			)
		)
		const lineRows = lineIds.length
			? await this.db
					.select({ id: salesInvoiceLines.id, description: salesInvoiceLines.description })
					.from(salesInvoiceLines)
					.where(inArray(salesInvoiceLines.id, lineIds))
			: []
		const lineMap = new Map(lineRows.map(line => [line.id, line.description]))

		const refundIds = Array.from(
			new Set(
				rows.map(row => row.linkedRefundId).filter((id): id is number => typeof id === "number")
			)
		)
		const refundRows = refundIds.length
			? await this.db
					.select({ id: refundTransactions.id, refundNo: refundTransactions.refundNo })
					.from(refundTransactions)
					.where(inArray(refundTransactions.id, refundIds))
			: []
		const refundMap = new Map(refundRows.map(refund => [refund.id, refund.refundNo]))

		const reversalEntryIds = rows
			.map(row => row.reversalJournalEntryId)
			.filter((id): id is number => typeof id === "number")
		const reversalEntries = reversalEntryIds.length
			? await this.db
					.select({ id: glJournalEntries.id, entryNo: glJournalEntries.referenceNo })
					.from(glJournalEntries)
					.where(inArray(glJournalEntries.id, reversalEntryIds))
			: []
		const reversalMap = new Map(reversalEntries.map(entry => [entry.id, entry.entryNo]))
		const documents = await this.db
			.select({
				id: adjustmentDocuments.id,
				sourceRecordId: adjustmentDocuments.sourceRecordId,
				documentNo: adjustmentDocuments.documentNo,
			})
			.from(adjustmentDocuments)
			.where(
				and(
					eq(adjustmentDocuments.sourceModule, "sales-returns"),
					inArray(
						adjustmentDocuments.sourceRecordId,
						rows.map(row => String(row.id))
					)
				)
			)
		const documentMap = new Map(documents.map(document => [document.sourceRecordId, document]))

		// Prior posted/active return amounts per invoice to derive returnable balance.
		const consumedByInvoice = new Map<number, number>()
		for (const row of rows) {
			if (isRejectedReason(row.reason)) continue
			consumedByInvoice.set(
				row.salesInvoiceId,
				(consumedByInvoice.get(row.salesInvoiceId) ?? 0) + toNumber(row.returnAmount)
			)
		}

		return rows.map(row => {
			const invoice = invoiceMap.get(row.salesInvoiceId)
			if (!invoice)
				throw new NotFoundException(
					`Invoice ${row.salesInvoiceId} not found for sales return ${row.id}.`
				)

			let approvalStatus: ApprovalStatus = "pending"
			if (row.returnedAt.getTime() > 0) approvalStatus = "posted"
			else if (row.originalJournalEntryId !== null) approvalStatus = "approved"
			else if (isRejectedReason(row.reason)) approvalStatus = "rejected"

			const eligibleQuantity = Math.max(
				toNumber(row.quantitySold) - toNumber(row.quantityReturned),
				0
			)
			const returnableAmount = Math.max(
				toNumber(invoice.netAmount) - (consumedByInvoice.get(row.salesInvoiceId) ?? 0),
				0
			)

			return {
				id: row.id,
				returnNo: row.returnNo,
				salesInvoiceId: row.salesInvoiceId,
				salesInvoiceLineId: row.salesInvoiceLineId,
				originalReceiptNo: invoiceDocumentNo(invoice),
				originalSaleReference: invoice.transactionNo,
				customerName: invoice.customerId ? (customerMap.get(invoice.customerId) ?? null) : null,
				terminalId: invoice.terminalId,
				branchId: invoice.branchId,
				itemName: row.salesInvoiceLineId
					? (lineMap.get(row.salesInvoiceLineId) ?? "Returned item")
					: "Returned item",
				quantitySold: toQuantity(row.quantitySold),
				quantityReturned: toQuantity(row.quantityReturned),
				eligibleQuantity: toQuantity(eligibleQuantity),
				itemCondition: row.itemCondition,
				restock: row.restock,
				returnReason: stripRejectedPrefix(row.reason),
				returnAmount: toMoney(row.returnAmount),
				outputVatAmount: toMoney(row.outputVatAmount),
				linkedRefundId: row.linkedRefundId,
				linkedRefundRef: row.linkedRefundId ? (refundMap.get(row.linkedRefundId) ?? null) : null,
				creditMemoRef: row.creditMemoRef,
				requestedById: row.processedById,
				approvedById: row.approvedById,
				approvalStatus,
				postingStatus: approvalStatus === "posted" ? "posted" : "unposted",
				reversalJournalEntryId: row.reversalJournalEntryId,
				reversalJournalRef: row.reversalJournalEntryId
					? (reversalMap.get(row.reversalJournalEntryId) ?? null)
					: null,
				adjustmentDocumentId: documentMap.get(String(row.id))?.id ?? null,
				adjustmentDocumentNo: documentMap.get(String(row.id))?.documentNo ?? null,
				originalNetAmount: toMoney(invoice.netAmount),
				returnableAmount: toMoney(returnableAmount),
				notes: row.notes,
				createdAt: toTimestamp(row.createdAt),
				returnedAt: toTimestamp(row.returnedAt),
			}
		})
	}

	private async createReturnReversalEntry(
		tx: any,
		invoice: typeof salesInvoices.$inferSelect,
		returnRow: SalesReturnRow,
		postedById: string | null
	) {
		const now = new Date()
		const cogsAmount = returnRow.restock ? await this.estimateReturnCost(tx, returnRow) : 0
		const lines = buildSalesReturnPostingLines({
			amount: returnRow.returnAmount,
			outputVat: returnRow.outputVatAmount,
			restockCost: cogsAmount,
		})
		const canonical = await this.canonicalPosting.postWithinTransaction(tx, {
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			terminalId: invoice.terminalId,
			customerId: invoice.customerId,
			entryDate: now,
			sourceModule: "sales-returns",
			sourceDocumentType: "sales_return",
			sourceDocumentId: String(returnRow.id),
			sourceReference: returnRow.returnNo,
			description: `Sales return reversal for ${invoiceDocumentNo(invoice)}`,
			postedById,
			reversesJournalEntryId: invoice.canonicalJournalEntryId,
			lines: await Promise.all(
				lines.map(async line => ({
					primaryAccountId: await this.getPostingAccountId(
						tx,
						invoice.companyId,
						line.accountCode,
						line.memo
					),
					debit: line.debit,
					credit: line.credit,
					memo: line.memo,
				}))
			),
		})

		const [originalBook] = await tx
			.select()
			.from(looseleafSourceDocuments)
			.where(
				and(
					eq(looseleafSourceDocuments.companyId, invoice.companyId),
					eq(looseleafSourceDocuments.journalKind, "sales_book"),
					eq(looseleafSourceDocuments.sourceModule, "sales-invoice"),
					eq(looseleafSourceDocuments.sourceRecordId, String(invoice.id))
				)
			)
			.limit(1)
		if (!originalBook) {
			throw new BadRequestException("The official Sales Book record is missing for this invoice.")
		}
		await tx.insert(looseleafSourceDocuments).values({
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			documentType: "sale",
			journalKind: "sales_book",
			documentDate: now,
			partyTin: originalBook.partyTin,
			partyName: originalBook.partyName,
			partyAddress: originalBook.partyAddress,
			invoiceNo: originalBook.invoiceNo,
			referenceNo: returnRow.returnNo,
			sourceModule: "sales-returns",
			sourceRecordId: String(returnRow.id),
			postingStatus: "posted",
			canonicalJournalEntryId: canonical.journalEntryId,
			reversalOfId: originalBook.id,
			description: `Sales return for ${invoiceDocumentNo(invoice)}`,
			taxTreatment: originalBook.taxTreatment,
			grossAmount: toMoney(-Math.abs(toNumber(returnRow.returnAmount))),
			vatRate: originalBook.vatRate,
			createdById: postedById,
		})

		return canonical.journalEntryId
	}

	private async estimateReturnCost(tx: any, returnRow: SalesReturnRow) {
		if (!returnRow.salesInvoiceLineId) return 0
		const [line] = await tx
			.select({ productServiceId: salesInvoiceLines.productServiceId })
			.from(salesInvoiceLines)
			.where(eq(salesInvoiceLines.id, returnRow.salesInvoiceLineId))
			.limit(1)
		if (!line?.productServiceId) return 0

		const [product] = await tx
			.select({ cost: productsServices.cost })
			.from(productsServices)
			.where(eq(productsServices.id, line.productServiceId))
			.limit(1)
		if (!product) return 0

		return round2(toNumber(product.cost) * toNumber(returnRow.quantityReturned))
	}

	private assertInvoiceCanBeReturned(invoice: typeof salesInvoices.$inferSelect) {
		if (!invoice) throw new NotFoundException("Original sale is required.")
		if (invoice.status === "voided") {
			throw new BadRequestException("Voided transactions are not eligible for return.")
		}
		if (!["posted", "paid", "partially_paid", "refunded"].includes(invoice.status)) {
			throw new BadRequestException("Source transaction is not eligible for return.")
		}
	}

	private async resolveLine(salesInvoiceId: number, salesInvoiceLineId?: number) {
		if (salesInvoiceLineId) {
			const line = await this.getLine(salesInvoiceLineId)
			if (line.salesInvoiceId !== salesInvoiceId) {
				throw new BadRequestException("Returned item does not belong to the original sale.")
			}
			return line
		}

		const [line] = await this.db
			.select()
			.from(salesInvoiceLines)
			.where(eq(salesInvoiceLines.salesInvoiceId, salesInvoiceId))
			.orderBy(salesInvoiceLines.lineNo)
			.limit(1)
		if (!line) throw new BadRequestException("Original sale has no returnable line items.")
		return line
	}

	private async getLine(id: number) {
		const [line] = await this.db
			.select()
			.from(salesInvoiceLines)
			.where(eq(salesInvoiceLines.id, id))
			.limit(1)
		if (!line) throw new NotFoundException(`Sales invoice line #${id} not found.`)
		return line
	}

	private async getReturnedQuantity(salesInvoiceLineId: number, excludeReturnId?: number) {
		const rows = await this.db
			.select({
				id: salesReturns.id,
				quantityReturned: salesReturns.quantityReturned,
				reason: salesReturns.reason,
			})
			.from(salesReturns)
			.where(eq(salesReturns.salesInvoiceLineId, salesInvoiceLineId))

		return rows.reduce((sum, row) => {
			if (excludeReturnId && row.id === excludeReturnId) return sum
			if (isRejectedReason(row.reason)) return sum
			return sum + toNumber(row.quantityReturned)
		}, 0)
	}

	private async getPostedReturnTotal(tx: any, salesInvoiceId: number) {
		const rows = await tx
			.select({
				returnAmount: salesReturns.returnAmount,
				returnedAt: salesReturns.returnedAt,
				reason: salesReturns.reason,
			})
			.from(salesReturns)
			.where(and(eq(salesReturns.salesInvoiceId, salesInvoiceId)))

		return (rows as Array<{ returnAmount: string; returnedAt: Date; reason: string }>).reduce(
			(sum, row) => {
				if (isRejectedReason(row.reason)) return sum
				if (row.returnedAt.getTime() <= 0) return sum
				return sum + toNumber(row.returnAmount)
			},
			0
		)
	}

	private computeProportionalVat(input: {
		invoiceNet: number
		invoiceVat: number
		returnAmount: number
	}) {
		if (input.invoiceNet <= 0 || input.invoiceVat <= 0 || input.returnAmount <= 0) return 0
		return round2((input.returnAmount / input.invoiceNet) * input.invoiceVat)
	}

	private async assertRefundBelongsToInvoice(refundId: number, salesInvoiceId: number) {
		const [refund] = await this.db
			.select({ id: refundTransactions.id, salesInvoiceId: refundTransactions.salesInvoiceId })
			.from(refundTransactions)
			.where(eq(refundTransactions.id, refundId))
			.limit(1)
		if (!refund) throw new NotFoundException(`Linked refund #${refundId} not found.`)
		if (refund.salesInvoiceId !== salesInvoiceId) {
			throw new BadRequestException("Linked refund does not belong to the original sale.")
		}
	}

	private async writeAudit(input: {
		companyId: string | null
		branchId: number | null
		userId: string | null
		action: "create" | "update" | "return" | "export"
		entityId: string
		activity: string
		note?: string
	}) {
		await this.db.insert(auditLogs).values({
			companyId: input.companyId,
			branchId: input.branchId,
			userId: input.userId,
			action: input.action,
			module: "sales-returns",
			entityName: "sales_return",
			entityId: input.entityId,
			activity: input.activity,
			newValues: input.note ? { note: input.note } : null,
			createdAt: new Date(),
		})
	}

	private async getPostingAccountId(
		tx: any,
		companyId: string,
		accountCode: string,
		purpose: string
	) {
		const [account] = await tx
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
				`Sales return posting blocked: active account ${accountCode} is required for ${purpose}.`
			)
		}
		return account.id
	}

	private async getInvoice(id: number, client: any = this.db, lock = false) {
		const query = client.select().from(salesInvoices).where(eq(salesInvoices.id, id)).limit(1)
		const [invoice] = await (lock ? query.for("update") : query)
		if (!invoice) throw new NotFoundException(`Sales invoice #${id} not found.`)
		return invoice as typeof salesInvoices.$inferSelect
	}

	private async getReturnRow(id: number, client: any = this.db, lock = false) {
		const query = client.select().from(salesReturns).where(eq(salesReturns.id, id)).limit(1)
		const [row] = await (lock ? query.for("update") : query)
		if (!row) throw new NotFoundException(`Sales return #${id} not found.`)
		return row
	}

	private async getDefaultUserId() {
		const [user] = await this.db.select({ id: users.id }).from(users).limit(1)
		return user?.id ?? null
	}
}
