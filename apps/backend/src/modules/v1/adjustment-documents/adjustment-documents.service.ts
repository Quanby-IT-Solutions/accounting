import { Injectable, NotFoundException } from "@nestjs/common"
import { and, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { adjustmentDocuments, auditLogs, salesInvoiceLines, salesReturns } from "@repo/db/schema"

import { assertCompanyAccess } from "@/common/security/actor-policy"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type AdjustmentDocumentOutput = V1Outputs["adjustmentDocuments"]["get"]
type RecordOutputInput = V1Inputs["adjustmentDocuments"]["recordOutput"]

@Injectable()
export class AdjustmentDocumentsService {
	private readonly db = createDBClient()

	async get(id: number, actorId: string): Promise<AdjustmentDocumentOutput> {
		const [document] = await this.db
			.select()
			.from(adjustmentDocuments)
			.where(eq(adjustmentDocuments.id, id))
		if (!document) throw new NotFoundException(`Adjustment document #${id} not found.`)
		await assertCompanyAccess(actorId, document.companyId)
		return this.serialize(await this.withCreditedLines(document))
	}

	async recordOutput(
		input: RecordOutputInput,
		userId: string | null
	): Promise<AdjustmentDocumentOutput> {
		const [existing] = await this.db
			.select()
			.from(adjustmentDocuments)
			.where(eq(adjustmentDocuments.id, input.id))
		if (!existing) throw new NotFoundException(`Adjustment document #${input.id} not found.`)
		await assertCompanyAccess(userId, existing.companyId)

		const occurredAt = new Date()
		const [updated] = await this.db.transaction(async tx => {
			const [row] = await tx
				.update(adjustmentDocuments)
				.set(
					input.action === "print"
						? { lastPrintedAt: occurredAt, printCount: existing.printCount + 1 }
						: { lastExportedAt: occurredAt }
				)
				.where(eq(adjustmentDocuments.id, input.id))
				.returning()
			await tx.insert(auditLogs).values({
				companyId: existing.companyId,
				branchId: existing.branchId,
				userId,
				action: "export",
				module: "sales_adjustments",
				entityName: "adjustment_document",
				entityId: String(existing.id),
				activity: `${input.action === "print" ? "Printed" : "Exported PDF"} adjustment document ${existing.documentNo} adjusting ${existing.originalDocumentNo}`,
				newValues: {
					action: input.action,
					documentNo: existing.documentNo,
					originalDocumentNo: existing.originalDocumentNo,
				},
				createdAt: occurredAt,
			})
			return [row]
		})
		if (!updated) throw new NotFoundException(`Adjustment document #${input.id} not found.`)
		return this.serialize(await this.withCreditedLines(updated))
	}

	/** Existing credit memos stored every invoice line. Resolve the credited line at read time. */
	private async withCreditedLines(document: typeof adjustmentDocuments.$inferSelect) {
		const snapshot = { ...(document.adjustmentSnapshot as Record<string, unknown>) }
		const credited = snapshot.creditedLines
		if (document.documentType !== "sales_return" || (Array.isArray(credited) && credited.length > 0))
			return document
		const returnId = Number(document.sourceRecordId)
		if (!Number.isInteger(returnId) || returnId <= 0) return document
		const [salesReturn] = await this.db
			.select({
				lineId: salesReturns.salesInvoiceLineId,
				quantityReturned: salesReturns.quantityReturned,
				returnAmount: salesReturns.returnAmount,
				outputVatAmount: salesReturns.outputVatAmount,
			})
			.from(salesReturns)
			.where(
				and(
					eq(salesReturns.id, returnId),
					eq(salesReturns.salesInvoiceId, document.originalSalesInvoiceId)
				)
			)
			.limit(1)
		if (!salesReturn?.lineId) return document
		const [line] = await this.db
			.select({
				lineNo: salesInvoiceLines.lineNo,
				description: salesInvoiceLines.description,
				unit: salesInvoiceLines.unit,
				unitPrice: salesInvoiceLines.unitPrice,
			})
			.from(salesInvoiceLines)
			.where(eq(salesInvoiceLines.id, salesReturn.lineId))
			.limit(1)
		if (!line) return document
		return {
			...document,
			adjustmentSnapshot: {
				...snapshot,
				creditedLines: [
					{
						lineNo: line.lineNo,
						description: line.description,
						unit: line.unit,
						quantity: String(salesReturn.quantityReturned),
						unitPrice: String(line.unitPrice),
						discountAmount: "0.00",
						outputVatAmount: String(salesReturn.outputVatAmount),
						netAmount: String(salesReturn.returnAmount),
					},
				],
			},
		}
	}

	private serialize(document: typeof adjustmentDocuments.$inferSelect): AdjustmentDocumentOutput {
		return {
			id: document.id,
			documentNo: document.documentNo,
			documentType: document.documentType,
			sourceModule: document.sourceModule,
			sourceRecordId: document.sourceRecordId,
			originalSalesInvoiceId: document.originalSalesInvoiceId,
			originalDocumentNo: document.originalDocumentNo,
			originalSnapshot: document.originalSnapshot as Record<string, unknown>,
			adjustmentSnapshot: document.adjustmentSnapshot as Record<string, unknown>,
			canonicalJournalEntryId: document.canonicalJournalEntryId,
			issuedAt: document.issuedAt.toISOString(),
			lastPrintedAt: document.lastPrintedAt?.toISOString() ?? null,
			lastExportedAt: document.lastExportedAt?.toISOString() ?? null,
			printCount: document.printCount,
		}
	}
}
