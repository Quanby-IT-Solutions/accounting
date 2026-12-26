import {
	ConflictException,
	ForbiddenException,
	HttpException,
	Injectable,
	NotFoundException,
	ServiceUnavailableException,
} from "@nestjs/common"
import { createHash } from "node:crypto"
import { sql } from "drizzle-orm"

import { VatOnLocalSalesSummarySchema } from "@repo/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema"
import { recordAuditEvent } from "@repo/db/audit-log"
import { createDBClient, type DBClient } from "@repo/db/client"

import { requireBirMonitoringAccess } from "@/common/security/bir-monitoring-access"

import { sanitizedEisDocumentResults } from "../../bir-eis/eis-repository"
import { eisValidationMessage } from "../../bir-eis/eis-result-messages"
import { DocumentArchiveService } from "../../document-archive/document-archive.service"
import {
	buildInvoiceSalesData,
	InvoiceSalesDataError,
} from "../../document-archive/invoice-sales-data"
import {
	renderCreditMemoPdf,
	type CreditMemoPdfDocument,
} from "../adjustment-documents/adjustment-document-pdf"
import {
	birMonitoringIssuedInvoiceQuery,
	type IssuedInvoiceArchive,
	type IssuedInvoiceDownloadFormat,
} from "./bir-monitoring-issued-invoice"
import {
	BIR_MONITORING_MAX_PAGE,
	BIR_MONITORING_PAGE_SIZE,
	birMonitoringCreditMemoQuery,
	birMonitoringReportQuery,
	type BirMonitoringQuery,
	type BirMonitoringRecord,
} from "./bir-monitoring.query"

type MonitoringCompany = { id: string; name: string }
type PostedCreditMemo = CreditMemoPdfDocument & {
	id: number
	invoiceId: number
	branchId: number | null
	terminalId: number | null
}

function reportUnavailable() {
	return new ServiceUnavailableException(
		"The BIR monitoring report could not be read and recorded. Try again."
	)
}

@Injectable()
export class BirMonitoringService {
	private readonly db = createDBClient()
	constructor(private readonly documents: DocumentArchiveService) {}

	async companies(actorId: string) {
		try {
			const { companyIds } = await requireBirMonitoringAccess(actorId, this.db)
			if (companyIds.length === 0) return { companies: [] }
			const { rows } = await this.db.execute<MonitoringCompany>(sql`
				SELECT c.id, c.legal_name AS name
				FROM public.companies c
				WHERE c.id = ANY(${sql.param(companyIds)}::text[])
					AND c.workspace_status IN ('active','archived')
				ORDER BY c.legal_name,c.id
			`)
			return { companies: rows }
		} catch (error) {
			if (error instanceof HttpException) throw error
			throw reportUnavailable()
		}
	}

	async records(actorId: string, input: BirMonitoringQuery) {
		try {
			return await this.db.transaction(async tx => {
				const { actor, companyIds } = await requireBirMonitoringAccess(actorId, tx)
				if (!companyIds.includes(input.companyId))
					throw new ForbiddenException("This taxpayer is outside your assigned monitoring scope.")

				await tx.execute(sql`SET LOCAL statement_timeout = '6s'`)
				const {
					rows: [company],
				} = await tx.execute<MonitoringCompany>(sql`
					SELECT c.id, c.legal_name AS name
					FROM public.companies c
					WHERE c.id = ${input.companyId} AND c.workspace_status IN ('active','archived')
				`)
				if (!company) throw new NotFoundException("The authorized taxpayer is unavailable.")
				const { rows } = await tx.execute<BirMonitoringRecord>(birMonitoringReportQuery(input))
				const records = rows.slice(0, BIR_MONITORING_PAGE_SIZE).map(row => {
					if (row.salesData?.vatOnLocalSales !== undefined) {
						const { vatOnLocalSales, ...salesData } = row.salesData
						const localVat = VatOnLocalSalesSummarySchema.safeParse(vatOnLocalSales)
						return {
							...row,
							salesData: {
								...salesData,
								...(localVat.success && { vatOnLocalSales: localVat.data }),
							},
						}
					}
					const evidence = row.transmissionEvidence
					if (!evidence) return row
					return {
						...row,
						transmissionEvidence: {
							...evidence,
							rejectionMessage:
								evidence.rejectionMessage ?? eisValidationMessage(evidence.resultCode),
							documentResults: (sanitizedEisDocumentResults(evidence.documentResults) ?? []).map(
								result => ({ ...result, message: eisValidationMessage(result.code) })
							),
						},
					}
				})
				const auditId = await recordAuditEvent(tx, {
					companyId: company.id,
					userId: actor.id,
					actorRole: "bir-monitoring-officer",
					action: "read",
					module: "bir-monitoring",
					entityName: "Company monitoring report",
					entityId: company.id,
					activity: "Viewed company monitoring records",
					newValues: {
						year: input.year,
						kind: input.kind,
						page: input.page,
						recordCount: records.length,
						...(input.status ? { status: input.status } : {}),
						...(input.exerciseType ? { exerciseType: input.exerciseType } : {}),
					},
				})
				if (!auditId) throw reportUnavailable()
				return {
					company,
					year: input.year,
					kind: input.kind,
					page: input.page,
					pageSize: BIR_MONITORING_PAGE_SIZE,
					hasMore: rows.length > BIR_MONITORING_PAGE_SIZE && input.page < BIR_MONITORING_MAX_PAGE,
					...(input.exerciseType ? { exerciseType: input.exerciseType } : {}),
					records,
				}
			})
		} catch (error) {
			if (error instanceof HttpException) throw error
			throw reportUnavailable()
		}
	}

	async creditMemoPdf(actorId: string, companyId: string, adjustmentId: number) {
		try {
			return await this.db.transaction(async tx => {
				const { actor, companyIds } = await requireBirMonitoringAccess(actorId, tx)
				if (!companyIds.includes(companyId))
					throw new ForbiddenException("This taxpayer is outside your assigned monitoring scope.")
				await tx.execute(sql`SET LOCAL statement_timeout = '6s'`)
				const {
					rows: [document],
				} = await tx.execute<PostedCreditMemo>(
					birMonitoringCreditMemoQuery(companyId, adjustmentId)
				)
				if (!document)
					throw new NotFoundException("A posted credit memo is unavailable for this taxpayer.")

				const bytes = await renderCreditMemoPdf(document)
				const auditId = await recordAuditEvent(tx, {
					companyId,
					branchId: document.branchId,
					terminalId: document.terminalId,
					userId: actor.id,
					actorRole: "bir-monitoring-officer",
					action: "read",
					module: "bir-monitoring",
					entityName: "adjustment_document",
					entityId: String(document.id),
					activity: "Downloaded a posted credit memo PDF",
					newValues: {
						invoiceId: document.invoiceId,
						documentNo: document.documentNo,
						originalInvoiceNo: document.originalDocumentNo,
						format: "pdf",
						byteSize: bytes.byteLength,
						sha256: createHash("sha256").update(bytes).digest("hex"),
					},
				})
				if (!auditId) throw new Error("Credit memo download was not recorded.")
				const number = document.documentNo.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 100)
				return { bytes, fileName: `credit-memo-${number || document.id}.pdf` }
			})
		} catch (error) {
			if (error instanceof HttpException) throw error
			throw new ServiceUnavailableException(
				"The credit memo could not be read and recorded. Try again."
			)
		}
	}

	async issuedInvoice(
		actorId: string,
		companyId: string,
		invoiceId: number,
		format: IssuedInvoiceDownloadFormat
	) {
		try {
			const { document } = await this.db.transaction(tx =>
				this.readIssuedInvoice(tx, actorId, companyId, invoiceId, format === "json")
			)
			if (format === "pdf" && !document.pdfReady)
				throw new ServiceUnavailableException("The original invoice PDF is not yet available.")
			const bytes =
				format === "pdf"
					? (
							await this.documents.getContent(companyId, document.documentId, undefined, {
								originalOnly: true,
							})
						).bytes
					: buildInvoiceSalesData(document.snapshot, {
							companyId,
							documentId: document.documentId,
							documentNumber: document.documentNumber,
						})
			const digest = createHash("sha256").update(bytes).digest("hex")
			if (
				format === "pdf" &&
				(digest !== document.pdfSha256 || bytes.length !== Number(document.byteSize))
			)
				throw new ServiceUnavailableException("The original invoice PDF could not be verified.")

			// Remote storage reads can outlive an officer grant. Recheck the scope and original
			// identity before registering a delivery or returning bytes to the client.
			await this.db.transaction(async tx => {
				const { actor, document: current } = await this.readIssuedInvoice(
					tx,
					actorId,
					companyId,
					invoiceId,
					false
				)
				if (
					current.documentId !== document.documentId ||
					current.documentNumber !== document.documentNumber ||
					(format === "pdf" &&
						(!current.pdfReady ||
							current.pdfSha256 !== digest ||
							Number(current.byteSize) !== bytes.length))
				)
					throw new ServiceUnavailableException(
						"The original invoice changed while preparing the download. Retry."
					)
				const auditId = await recordAuditEvent(tx, {
					companyId,
					branchId: current.branchId,
					terminalId: current.terminalId,
					userId: actor.id,
					userName: actor.name,
					actorRole: "bir-monitoring-officer",
					action: format === "pdf" ? "read" : "export",
					module: "bir-monitoring",
					entityName: "transaction_documents",
					entityId: current.documentId,
					activity:
						format === "pdf"
							? "Downloaded an original issued invoice PDF"
							: "Downloaded issued invoice sales data JSON",
					newValues: {
						invoiceId,
						documentNo: current.documentNumber,
						archiveEvent: "invoice_posted",
						format,
						byteSize: bytes.length,
						sha256: digest,
					},
				})
				if (!auditId) throw new Error("The issued invoice download audit was not recorded.")
			})
			const number =
				document.documentNumber.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 100) || String(invoiceId)
			return {
				bytes,
				fileName: `invoice-${number}${format === "pdf" ? ".pdf" : "-sales-data.json"}`,
				digest,
			}
		} catch (error) {
			if (error instanceof InvoiceSalesDataError)
				throw new ConflictException({ code: error.code, message: error.message })
			if (error instanceof HttpException) throw error
			throw new ServiceUnavailableException(
				"The issued invoice could not be read and recorded. Try again."
			)
		}
	}

	private async readIssuedInvoice(
		tx: Pick<DBClient, "execute">,
		actorId: string,
		companyId: string,
		invoiceId: number,
		includeSnapshot: boolean
	) {
		const { actor, companyIds } = await requireBirMonitoringAccess(actorId, tx)
		if (!companyIds.includes(companyId))
			throw new ForbiddenException("This taxpayer is outside your assigned monitoring scope.")
		await tx.execute(sql`SET LOCAL statement_timeout = '6s'`)
		const {
			rows: [document],
		} = await tx.execute<IssuedInvoiceArchive>(
			birMonitoringIssuedInvoiceQuery(companyId, invoiceId, includeSnapshot)
		)
		if (!document)
			throw new NotFoundException("The original issued invoice is unavailable for this taxpayer.")
		return { actor, document }
	}
}
