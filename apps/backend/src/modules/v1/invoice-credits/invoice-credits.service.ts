import { Injectable, NotFoundException } from "@nestjs/common"
import { and, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { adjustmentDocuments } from "@repo/db/schema"

import { renderCreditMemoPdf } from "../adjustment-documents/adjustment-document-pdf"
import { SalesReturnsService } from "../sales-returns/sales-returns.service"

@Injectable()
export class InvoiceCreditsService {
	private readonly db = createDBClient()
	constructor(private readonly credits: SalesReturnsService) {}
	async creditMemoPdf(id: number, actorId: string) {
		// The source service applies invoice company, page, and branch visibility.
		const memo = await this.credits.get(id, actorId)
		if (memo.postingStatus !== "posted" || !memo.adjustmentDocumentId)
			throw new NotFoundException("Post the credit memo before downloading its document.")
		const [document] = await this.db
			.select()
			.from(adjustmentDocuments)
			.where(
				and(
					eq(adjustmentDocuments.id, memo.adjustmentDocumentId),
					eq(adjustmentDocuments.originalSalesInvoiceId, memo.salesInvoiceId),
					eq(adjustmentDocuments.sourceModule, "sales-returns"),
					eq(adjustmentDocuments.sourceRecordId, String(memo.id)),
					eq(adjustmentDocuments.documentType, "sales_return")
				)
			)
		if (!document) throw new NotFoundException("The issued credit memo document is unavailable.")
		const bytes = await renderCreditMemoPdf(document)
		return {
			fileName: `credit-memo-${document.documentNo.replace(/[^a-zA-Z0-9._-]/g, "_")}.pdf`,
			mimeType: "application/pdf" as const,
			base64: bytes.toString("base64"),
		}
	}
}
