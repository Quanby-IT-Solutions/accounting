import { BadRequestException, NotFoundException } from "@nestjs/common"
import { and, eq, isNull } from "drizzle-orm"

import { DEBIT_MEMO_INCREASE_MESSAGE } from "@repo/contracts/bir-functional"
import type { AdjustmentDocumentKind } from "@repo/contracts/src/adjustment-series"
import {
	adjustmentDocuments,
	auditLogs,
	branches,
	customers,
	glJournalEntries,
	looseleafSourceDocuments,
	salesInvoiceLines,
	type salesInvoices,
} from "@repo/db/schema"

import { allocateAdjustmentSerial } from "./adjustment-serial"
import { resolveAdjustmentTerminal } from "./adjustment-terminal"

type AdjustmentDocumentType = AdjustmentDocumentKind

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
	taxBreakdown?: {
		vatable: string
		vat: string
		exempt: string
		zeroRated: string
		total: string
	}
	creditedLines?: Array<{
		lineNo: number
		description: string
		unit: string
		quantity: string
		unitPrice: string
		discountAmount: string
		outputVatAmount: string
		netAmount: string
	}>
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
	if (input.documentType === "debit_memo")
		throw new BadRequestException(DEBIT_MEMO_INCREASE_MESSAGE)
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
		resolveAdjustmentTerminal(tx, {
			companyId: input.companyId,
			branchId: input.branchId,
			terminalId: input.terminalId,
		}),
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
			? { code: terminal.code, machineIdentificationNo: terminal.machineIdentificationNo }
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
		adjustedLines: (input.creditedLines ?? invoiceLines).map((line: any) => ({
			lineNo: line.lineNo,
			description: line.description,
			quantityAdjusted: input.creditedLines
				? line.quantity
				: (input.quantityAdjusted ?? asText(line.quantity)),
		})),
		creditedLines: input.creditedLines ?? null,
		adjustmentAmount: asText(input.adjustmentAmount),
		vatReversal: asText(input.outputVatAmount),
		discountReversal: "0.00",
		refundMethod: input.refundMethod ?? null,
		creditMemoRef: input.creditMemoRef ?? null,
		resultingBalance: asText(input.resultingBalance),
		journalReference: journal?.referenceNo ?? null,
		notes: input.notes ?? null,
		taxBreakdown: input.taxBreakdown ?? taxBreakdown(input),
	}

	// The serial is allocated in this transaction, before insert, so the immutable
	// row is born with its final number. The counter row lock rolls back with the
	// insert, so a failed issue does not leave a gap.
	const allocated = await allocateAdjustmentSerial(tx, {
		companyId: input.companyId,
		branchId: input.branchId,
		documentType: input.documentType,
		invoiceNumbers: [
			originalNo,
			input.originalInvoice.invoiceNo ?? "",
			input.originalInvoice.receiptNo,
		],
	})
	const documentNo = allocated.documentNo
	const [created] = await tx
		.insert(adjustmentDocuments)
		.values({
			companyId: input.companyId,
			branchId: input.branchId,
			terminalId: terminal?.id ?? input.terminalId,
			documentNo,
			seriesCode: allocated.seriesCode,
			seriesNo: allocated.seriesNo,
			seriesScope: allocated.seriesScope,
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
		activity: `Issued ${allocated.label} ${documentNo} from the dedicated ${allocated.seriesCode} series, adjusting invoice ${originalNo}. Existing adjustment numbers were not renumbered.`,
		newValues: {
			documentNo,
			seriesCode: allocated.seriesCode,
			seriesNo: allocated.seriesNo,
			seriesScope: allocated.seriesScope,
			documentType: input.documentType,
			originalDocumentNo: originalNo,
			numbering: "dedicated-adjustment-series",
		},
		createdAt: issuedAt,
	})

	return { id: created.id, documentNo }
}

function money(value: string | number | null | undefined) {
	const amount = Number(value ?? 0)
	return (Number.isFinite(amount) ? amount : 0).toFixed(2)
}

function taxBreakdown(input: PostedAdjustmentDocumentInput) {
	const invoice = input.originalInvoice as typeof input.originalInvoice & {
		vatableAmount?: string | number | null
		vatExemptAmount?: string | number | null
		zeroRatedAmount?: string | number | null
	}
	const net = Number(invoice.netAmount ?? 0)
	const adjustment = Number(input.adjustmentAmount ?? 0)
	const full =
		input.documentType === "void" ||
		input.documentType === "cancelled_sale" ||
		(net !== 0 && Math.abs(adjustment - net) < 0.005)
	const share = !full && net !== 0 ? adjustment / net : 1
	const portion = (value: string | number | null | undefined) =>
		(Number(value ?? 0) * (full ? 1 : share)).toFixed(2)
	return {
		vatable: portion(invoice.vatableAmount),
		vat: money(input.outputVatAmount),
		exempt: portion(invoice.vatExemptAmount),
		zeroRated: portion(invoice.zeroRatedAmount),
		total: money(input.adjustmentAmount),
	}
}
