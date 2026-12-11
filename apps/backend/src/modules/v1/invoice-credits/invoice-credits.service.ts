import {
	ConflictException,
	Injectable,
	NotFoundException,
	ServiceUnavailableException,
} from "@nestjs/common"
import { createHash } from "node:crypto"
import { and, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { adjustmentDocuments } from "@repo/db/schema"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"

import { renderCreditMemoPdf } from "../adjustment-documents/adjustment-document-pdf"
import { SalesReturnsService } from "../sales-returns/sales-returns.service"

const CREDIT_MEMO_JSON_FORMAT = "quanby-credit-memo-json"

function record(value: unknown): Record<string, unknown> {
	return value && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {}
}

function capturedText(value: unknown) {
	return typeof value === "string" ? value : null
}

function creditDecimal(value: unknown) {
	if (typeof value !== "string" || !/^-?\d+(?:\.\d+)?$/.test(value))
		throw new ConflictException("The posted credit memo is missing a valid captured amount.")
	const magnitude = value.replace(/^-/, "")
	return /^0+(?:\.0+)?$/.test(magnitude) ? magnitude : `-${magnitude}`
}

function memoFileName(documentNo: string, extension: "pdf" | "json") {
	return `credit-memo-${documentNo.replace(/[^a-zA-Z0-9._-]/g, "_")}.${extension}`
}

@Injectable()
export class InvoiceCreditsService {
	private readonly db = createDBClient()
	constructor(private readonly credits: SalesReturnsService) {}
	private async issuedCreditMemo(id: number, actorId: string) {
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
		return document
	}

	async creditMemoPdf(id: number, actorId: string) {
		const document = await this.issuedCreditMemo(id, actorId)
		const bytes = await renderCreditMemoPdf(document)
		const audit = await recordWorkspaceAudit(this.db, {
			companyId: document.companyId,
			branchId: document.branchId,
			terminalId: document.terminalId,
			userId: actorId,
			action: "read",
			module: "credit-memo",
			entityName: "Credit memo",
			entityId: String(document.id),
			activity: "Served a posted credit memo PDF",
			newValues: {
				documentNo: document.documentNo,
				originalInvoiceNo: document.originalDocumentNo,
				format: "pdf",
				byteSize: bytes.byteLength,
				sha256: createHash("sha256").update(bytes).digest("hex"),
			},
		}).catch(() => null)
		if (!audit)
			throw new ServiceUnavailableException(
				"The requested credit memo could not be audited. Try again."
			)
		return {
			fileName: memoFileName(document.documentNo, "pdf"),
			mimeType: "application/pdf" as const,
			base64: bytes.toString("base64"),
		}
	}

	async creditMemoJson(id: number, actorId: string) {
		const document = await this.issuedCreditMemo(id, actorId)
		if (!document.originalDocumentNo?.trim())
			throw new ConflictException("The original invoice reference is missing from the credit memo.")
		const original = record(document.originalSnapshot)
		const adjustment = record(document.adjustmentSnapshot)
		const totalCredit = creditDecimal(adjustment.adjustmentAmount)
		if (!totalCredit.startsWith("-"))
			throw new ConflictException("The posted credit memo must reduce the original invoice amount.")
		const discountReversal = adjustment.discountReversal
		const tax = record(adjustment.taxBreakdown)
		const lines: unknown[] = Array.isArray(adjustment.creditedLines) ? adjustment.creditedLines : []
		const output = {
			format: CREDIT_MEMO_JSON_FORMAT,
			version: 1,
			documentType: "credit_memo",
			documentNo: document.documentNo,
			issuedAt: document.issuedAt.toISOString(),
			currency: "PHP",
			originalInvoice: {
				id: document.originalSalesInvoiceId,
				number: document.originalDocumentNo,
				transactionDate: capturedText(original.transactionDate),
			},
			adjustmentType: capturedText(adjustment.memoKind),
			reason: capturedText(adjustment.reason),
			amounts: {
				totalCredit,
				vatReversal: creditDecimal(adjustment.vatReversal),
				discountReversal:
					discountReversal === null || discountReversal === undefined
						? null
						: creditDecimal(discountReversal),
				taxBreakdown: adjustment.taxBreakdown
					? {
							vatableSales: creditDecimal(tax.vatable),
							vat: creditDecimal(tax.vat),
							vatExemptSales: creditDecimal(tax.exempt),
							zeroRatedSales: creditDecimal(tax.zeroRated),
							total: creditDecimal(tax.total),
						}
					: null,
			},
			lineItems: lines.map(value => {
				const line = record(value)
				return {
					sourceLineNo: typeof line.lineNo === "number" ? line.lineNo : null,
					description: capturedText(line.description),
					unit: capturedText(line.unit),
					quantityAdjusted: creditDecimal(line.quantity),
					discountAmount: creditDecimal(line.discountAmount),
					outputVatAmount: creditDecimal(line.outputVatAmount),
					netAmount: creditDecimal(line.netAmount),
				}
			}),
		}
		const bytes = Buffer.from(`${JSON.stringify(output, null, 2)}\n`, "utf8")
		const audit = await recordWorkspaceAudit(this.db, {
			companyId: document.companyId,
			branchId: document.branchId,
			terminalId: document.terminalId,
			userId: actorId,
			action: "export",
			module: "credit-memo",
			entityName: "Credit memo",
			entityId: String(document.id),
			activity: "Exported a posted credit memo as JSON",
			newValues: {
				documentNo: document.documentNo,
				originalInvoiceNo: document.originalDocumentNo,
				format: CREDIT_MEMO_JSON_FORMAT,
				byteSize: bytes.byteLength,
				sha256: createHash("sha256").update(bytes).digest("hex"),
			},
		}).catch(() => null)
		if (!audit)
			throw new ServiceUnavailableException(
				"The requested credit memo could not be audited. Try again."
			)
		return { bytes, fileName: memoFileName(document.documentNo, "json") }
	}
}
