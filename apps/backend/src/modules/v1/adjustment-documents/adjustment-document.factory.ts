import { BadRequestException, NotFoundException } from "@nestjs/common"
import { and, eq, isNull, sql } from "drizzle-orm"

import {
	adjustmentDocuments,
	auditLogs,
	branches,
	customers,
	glJournalEntries,
	looseleafSourceDocuments,
	posTerminals,
	salesInvoiceLines,
	type salesInvoices,
} from "@repo/db/schema"

type AdjustmentDocumentType = "cancelled_sale" | "void" | "sales_return" | "refund" | "correction"

export type PostedAdjustmentDocumentInput = {
	companyId: string
	branchId: number | null
	terminalId: number | null
	sourceModule: "void-transactions" | "refund-transactions" | "sales-returns"
	sourceRecordId: number
	documentType: AdjustmentDocumentType
	originalInvoice: typeof salesInvoices.$inferSelect
	journalEntryId: number | null
	issuedById: string | null
	reason: string
	adjustmentAmount: string | number
	outputVatAmount: string | number
	resultingBalance: string | number
	approvedById: string | null
	refundMethod?: string | null
	quantityAdjusted?: string | number | null
	creditMemoRef?: string | null
	notes?: string | null
}

const asText = (value: string | number | null | undefined) => String(value ?? "0")

function originalDocumentNo(invoice: typeof salesInvoices.$inferSelect) {
	return invoice.invoiceNo?.trim() || invoice.receiptNo
}

/**
 * Creates an immutable, print-ready BIR evidence record in the same transaction
 * as the accounting reversal. Financial values are copied from the posted source
 * so later edits to a sale, customer, or product cannot rewrite the evidence.
 */
export async function createPostedAdjustmentDocument(
	tx: any,
	input: PostedAdjustmentDocumentInput
) {
	if (
		!input.companyId ||
		input.originalInvoice.companyId !== input.companyId ||
		input.originalInvoice.branchId !== input.branchId ||
		input.originalInvoice.terminalId !== input.terminalId
	)
		throw new BadRequestException("The adjustment must belong to the original invoice workspace.")
	const journalScope = and(
		eq(glJournalEntries.companyId, input.companyId),
		input.branchId === null
			? isNull(glJournalEntries.branchId)
			: eq(glJournalEntries.branchId, input.branchId)
	)
	const bookScope = and(
		eq(looseleafSourceDocuments.companyId, input.companyId),
		input.branchId === null
			? isNull(looseleafSourceDocuments.branchId)
			: eq(looseleafSourceDocuments.branchId, input.branchId)
	)
	const [customer, branch, terminal, invoiceLines, journal] = await Promise.all([
		input.originalInvoice.customerId
			? tx
					.select({
						id: customers.id,
						name: customers.name,
						tin: customers.tin,
						address: customers.address,
					})
					.from(customers)
					.where(
						and(
							eq(customers.id, input.originalInvoice.customerId),
							eq(customers.companyId, input.companyId)
						)
					)
					.then((rows: any[]) => rows[0] ?? null)
			: Promise.resolve(null),
		tx
			.select({
				id: branches.id,
				code: branches.code,
				name: branches.name,
				address: branches.address,
			})
			.from(branches)
			.where(and(eq(branches.id, input.branchId ?? -1), eq(branches.companyId, input.companyId)))
			.then((rows: any[]) => rows[0] ?? null),
		tx
			.select({
				id: posTerminals.id,
				terminalCode: posTerminals.terminalCode,
				min: posTerminals.machineIdentificationNo,
			})
			.from(posTerminals)
			.where(
				and(
					eq(posTerminals.id, input.terminalId ?? -1),
					eq(posTerminals.branchId, input.branchId ?? -1)
				)
			)
			.then((rows: any[]) => rows[0] ?? null),
		tx
			.select({
				lineNo: salesInvoiceLines.lineNo,
				description: salesInvoiceLines.description,
				unit: salesInvoiceLines.unit,
				quantity: salesInvoiceLines.quantity,
				unitPrice: salesInvoiceLines.unitPrice,
				grossAmount: salesInvoiceLines.grossAmount,
				discountAmount: salesInvoiceLines.discountAmount,
				outputVatAmount: salesInvoiceLines.outputVatAmount,
				netAmount: salesInvoiceLines.netAmount,
			})
			.from(salesInvoiceLines)
			.where(eq(salesInvoiceLines.salesInvoiceId, input.originalInvoice.id)),
		input.journalEntryId
			? tx
					.select({
						id: glJournalEntries.id,
						referenceNo: glJournalEntries.referenceNo,
						sourceReference: glJournalEntries.sourceReference,
					})
					.from(glJournalEntries)
					.where(and(eq(glJournalEntries.id, input.journalEntryId), journalScope))
					.then((rows: any[]) => rows[0] ?? null)
			: Promise.resolve(null),
	])
	if (
		(input.originalInvoice.customerId !== null && !customer) ||
		(input.branchId !== null && !branch) ||
		(input.terminalId !== null && !terminal) ||
		(input.journalEntryId !== null && !journal)
	)
		throw new NotFoundException(
			"The adjustment evidence references an unavailable workspace record."
		)

	const originalNo = originalDocumentNo(input.originalInvoice)
	const issuedAt = new Date()
	const originalSnapshot = {
		originalDocumentType: input.originalInvoice.documentType,
		originalDocumentNo: originalNo,
		transactionNo: input.originalInvoice.transactionNo,
		transactionDate: input.originalInvoice.transactionDate.toISOString(),
		customer: customer
			? { name: customer.name, tin: customer.tin, address: customer.address }
			: { name: "Walk-in customer", tin: null, address: null },
		terminal: terminal
			? { code: terminal.terminalCode, machineIdentificationNo: terminal.min }
			: { code: null, machineIdentificationNo: null },
		branch: branch ? { code: branch.code, name: branch.name, address: branch.address } : null,
		totals: {
			grossAmount: asText(input.originalInvoice.grossAmount),
			discountAmount: asText(input.originalInvoice.discountAmount),
			outputVatAmount: asText(input.originalInvoice.outputVatAmount),
			netAmount: asText(input.originalInvoice.netAmount),
		},
		itemLines: invoiceLines.map((line: any) => ({
			...line,
			quantity: asText(line.quantity),
			unitPrice: asText(line.unitPrice),
			grossAmount: asText(line.grossAmount),
			discountAmount: asText(line.discountAmount),
			outputVatAmount: asText(line.outputVatAmount),
			netAmount: asText(line.netAmount),
		})),
		sourceJournalReference: journal?.referenceNo ?? null,
	}
	const adjustmentSnapshot = {
		sourceReference: input.sourceModule,
		reason: input.reason,
		postingDateTime: issuedAt.toISOString(),
		approvedById: input.approvedById,
		adjustedLines: invoiceLines.map((line: any) => ({
			lineNo: line.lineNo,
			description: line.description,
			quantityAdjusted: input.quantityAdjusted ?? asText(line.quantity),
		})),
		adjustmentAmount: asText(input.adjustmentAmount),
		vatReversal: asText(input.outputVatAmount),
		discountReversal: "0.00",
		refundMethod: input.refundMethod ?? null,
		creditMemoRef: input.creditMemoRef ?? null,
		resultingBalance: asText(input.resultingBalance),
		journalReference: journal?.referenceNo ?? null,
		notes: input.notes ?? null,
	}

	// Allocate the sequence before insertion so immutable evidence is born with
	// its final number. Updating an ADJ-PENDING number would violate its trigger.
	const allocation = await tx.execute(sql`
		SELECT nextval(pg_get_serial_sequence('public.adjustment_documents', 'id'))::integer AS id
	`)
	const id = Number(allocation.rows?.[0]?.id ?? allocation[0]?.id)
	if (!Number.isSafeInteger(id) || id <= 0)
		throw new Error("Unable to allocate adjustment evidence document number.")
	const documentNo = adjustmentDocumentNoFromId(id, issuedAt)
	const [created] = await tx
		.insert(adjustmentDocuments)
		.values({
			id,
			companyId: input.companyId,
			branchId: input.branchId,
			terminalId: input.terminalId,
			documentNo,
			documentType: input.documentType,
			sourceModule: input.sourceModule,
			sourceRecordId: String(input.sourceRecordId),
			originalSalesInvoiceId: input.originalInvoice.id,
			originalDocumentNo: originalNo,
			originalSnapshot,
			adjustmentSnapshot,
			canonicalJournalEntryId: input.journalEntryId,
			issuedById: input.issuedById,
			issuedAt,
			createdAt: issuedAt,
		})
		.returning({ id: adjustmentDocuments.id })
	if (!created) throw new Error("Unable to create adjustment evidence document.")

	if (input.journalEntryId) {
		await tx
			.update(glJournalEntries)
			.set({
				sourceReference: [journal?.sourceReference, documentNo, `Adjusts ${originalNo}`]
					.filter(Boolean)
					.join(" · "),
			})
			.where(and(eq(glJournalEntries.id, input.journalEntryId), journalScope))
	}
	const bookRows = await tx
		.select({ id: looseleafSourceDocuments.id, description: looseleafSourceDocuments.description })
		.from(looseleafSourceDocuments)
		.where(
			and(
				bookScope,
				eq(looseleafSourceDocuments.sourceModule, input.sourceModule),
				eq(looseleafSourceDocuments.sourceRecordId, String(input.sourceRecordId))
			)
		)
	for (const bookRow of bookRows) {
		await tx
			.update(looseleafSourceDocuments)
			.set({
				description: `${bookRow.description} · ${documentNo} adjusts ${originalNo}`,
				updatedAt: issuedAt,
			})
			.where(and(eq(looseleafSourceDocuments.id, bookRow.id), bookScope))
	}

	await tx.insert(auditLogs).values({
		companyId: input.companyId,
		branchId: input.branchId,
		userId: input.issuedById,
		action: "create",
		module: "sales_adjustments",
		entityName: "adjustment_document",
		entityId: String(created.id),
		activity: `Generated adjustment document ${documentNo} adjusting ${originalNo}`,
		newValues: { documentNo, documentType: input.documentType, originalDocumentNo: originalNo },
		createdAt: issuedAt,
	})

	return { id: created.id, documentNo }
}

export function adjustmentDocumentNoFromId(id: number, date = new Date()) {
	return `ADJ-${date.getFullYear()}-${String(id).padStart(6, "0")}`
}
