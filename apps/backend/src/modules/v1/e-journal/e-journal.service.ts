import { BadRequestException, Injectable } from "@nestjs/common"
import {
	and,
	asc,
	desc,
	eq,
	exists,
	getTableColumns,
	gte,
	inArray,
	lte,
	sql,
	type SQLWrapper,
} from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import { toAppRole } from "@repo/contracts"
import { createDBClient } from "@repo/db/client"
import {
	adjustmentDocuments,
	apPurchaseOrders,
	apSupplierInvoices,
	auditLogs,
	branches,
	companies,
	eJournalExportManifests,
	glJournalEntries,
	glJournalEntryLines,
	looseleafSourceDocuments,
	salesDiscounts,
	salesInvoices,
	salesPayments,
	users,
} from "@repo/db/schema"

import { getWorkspaceActor } from "@/common/security/workspace-context"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

import {
	businessDateKey,
	businessTimestamp,
	endOfBusinessDay,
	startOfBusinessDay,
} from "../sales-controls/business-day"
import { renderEJournalTxt, type EJournalTextRow } from "./e-journal-layout"

type ExportInput = V1Inputs["eJournal"]["export"]
type PreviewOutput = V1Outputs["eJournal"]["preview"]
type ManifestOutput = V1Outputs["eJournal"]["listManifests"][number]

const LAYOUT_VERSION = "EJOURNAL-TXT-1.0-DRAFT" as const
const SOFTWARE_NAME = "Quanby Computerized Accounting System"
const SOFTWARE_VERSION = "2026.08"

type Workspace = { companyId: string; branchId: number | null; userName: string }
type Issue = PreviewOutput["issues"][number]
type JournalRow = EJournalTextRow

function startOfDate(value: string) {
	return startOfBusinessDay(new Date(value))
}

function endOfDate(value: string) {
	return endOfBusinessDay(new Date(value))
}

function dateOnly(value: Date) {
	return businessDateKey(value)
}

function money(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	return (Number.isFinite(parsed) ? parsed : 0).toFixed(2)
}

@Injectable()
export class EJournalService {
	private readonly db = createDBClient()

	async preview(input: ExportInput, actorId: string): Promise<PreviewOutput> {
		const assembled = await this.assemble(input, actorId)
		return {
			layoutVersion: LAYOUT_VERSION,
			periodStart: input.periodStart,
			periodEnd: input.periodEnd,
			sourceCount: assembled.rows.length,
			journalLineCount: assembled.journalLineCount,
			checksum: assembled.issues.length ? null : assembled.checksum,
			fileName: assembled.issues.length ? null : assembled.fileName,
			issues: assembled.issues,
		}
	}

	async export(input: ExportInput, actorId: string): Promise<V1Outputs["eJournal"]["export"]> {
		const assembled = await this.assemble(input, actorId)
		if (assembled.issues.length) {
			throw new BadRequestException({
				message: "E-journal export is blocked until the listed source records are corrected.",
				issues: assembled.issues,
			})
		}
		const workspace = await this.workspace(actorId)
		const [created] = await this.db
			.insert(eJournalExportManifests)
			.values({
				companyId: workspace.companyId,
				branchId: assembled.branchId,
				terminalId: input.terminalId ?? null,
				periodStart: startOfDate(input.periodStart),
				periodEnd: endOfDate(input.periodEnd),
				layoutVersion: LAYOUT_VERSION,
				filters: assembled.filters,
				sourceCount: assembled.rows.length,
				journalLineCount: assembled.journalLineCount,
				checksum: assembled.checksum,
				fileName: assembled.fileName,
				generatedById: actorId,
			})
			.returning()
		if (!created) throw new BadRequestException("Unable to save the e-journal export manifest.")
		await this.db.insert(auditLogs).values({
			companyId: workspace.companyId,
			branchId: assembled.branchId,
			userId: actorId,
			userName: workspace.userName,
			action: "create",
			module: "e_journal",
			entityName: "e_journal_export_manifest",
			entityId: String(created.id),
			activity: `Generated complete e-journal TXT export ${created.fileName}`,
			newValues: {
				layoutVersion: LAYOUT_VERSION,
				checksum: created.checksum,
				sourceCount: created.sourceCount,
				journalLineCount: created.journalLineCount,
				filters: created.filters,
			},
		})
		return {
			manifest: this.mapManifest(created),
			content: assembled.content,
			mimeType: "text/plain;charset=utf-8",
		}
	}

	async listManifests(input: V1Inputs["eJournal"]["listManifests"], actorId: string) {
		const workspace = await this.workspace(actorId)
		const rows = await this.db
			.select()
			.from(eJournalExportManifests)
			.where(eq(eJournalExportManifests.companyId, workspace.companyId))
			.orderBy(desc(eJournalExportManifests.generatedAt), desc(eJournalExportManifests.id))
			.limit(input?.limit ?? 10)
		return rows.map(row => this.mapManifest(row))
	}

	private async assemble(input: ExportInput, actorId: string) {
		if (input.periodStart > input.periodEnd)
			throw new BadRequestException("Export start date must not be after the end date.")
		const workspace = await this.workspace(actorId)
		const [company, branch] = await Promise.all([
			this.company(workspace.companyId),
			this.resolveBranch(input.branchId, workspace),
		])
		const filters = {
			branchId: branch?.id ?? null,
			terminalId: input.terminalId ?? null,
			periodStart: input.periodStart,
			periodEnd: input.periodEnd,
			layoutVersion: LAYOUT_VERSION,
			layoutStatus: "DRAFT_PENDING_ACCOUNTANT_BIR_REVIEW",
		}
		const period = [
			gte(salesInvoices.transactionDate, startOfDate(input.periodStart)),
			lte(salesInvoices.transactionDate, endOfDate(input.periodEnd)),
		]
		const invoiceRows = await this.db
			.select()
			.from(salesInvoices)
			.where(
				and(
					eq(salesInvoices.companyId, workspace.companyId),
					...period,
					branch ? eq(salesInvoices.branchId, branch.id) : undefined,
					input.terminalId ? eq(salesInvoices.terminalId, input.terminalId) : undefined
				)
			)
		const includedInvoices = invoiceRows.filter(
			invoice => invoice.status !== "draft" && invoice.status !== "cancelled"
		)
		const invoiceIds = includedInvoices.map(invoice => invoice.id)
		const originalBook = alias(looseleafSourceDocuments, "export_original_purchase_book")
		const sourcePurchase = alias(apSupplierInvoices, "export_purchase_invoice")
		const sourceOrder = alias(apPurchaseOrders, "export_purchase_order")
		const purchaseIdentity = (source: {
			journalKind: SQLWrapper
			sourceModule: SQLWrapper
			sourceRecordId: SQLWrapper
		}) =>
			sql<
				number | null
			>`CASE WHEN ${source.journalKind} = 'purchases_book' AND ${source.sourceModule} IN ('accounts-payable','accounts-payable-reversal') AND ${source.sourceRecordId} ~ '^[0-9]{1,10}$' THEN ${source.sourceRecordId}::bigint ELSE NULL END`
		const [books, adjustments, discounts, payments, journalEntries] = await Promise.all([
			this.db
				.select({
					...getTableColumns(looseleafSourceDocuments),
					purchaseOrderNo: sourceOrder.poNo,
					purchaseOrderReferenceNo: sourceOrder.referenceNo,
				})
				.from(looseleafSourceDocuments)
				.leftJoin(
					originalBook,
					and(
						eq(originalBook.id, looseleafSourceDocuments.reversalOfId),
						eq(originalBook.companyId, looseleafSourceDocuments.companyId),
						sql`${originalBook.branchId} IS NOT DISTINCT FROM ${looseleafSourceDocuments.branchId}`
					)
				)
				.leftJoin(
					sourcePurchase,
					and(
						eq(sourcePurchase.companyId, looseleafSourceDocuments.companyId),
						sql`${sourcePurchase.branchId} IS NOT DISTINCT FROM ${looseleafSourceDocuments.branchId}`,
						inArray(sourcePurchase.postingStatus, ["posted", "reversed"]),
						eq(looseleafSourceDocuments.documentType, "purchase"),
						eq(looseleafSourceDocuments.journalKind, "purchases_book"),
						eq(
							sourcePurchase.id,
							sql`coalesce(${purchaseIdentity(looseleafSourceDocuments)},${purchaseIdentity(originalBook)})`
						)
					)
				)
				.leftJoin(
					sourceOrder,
					and(
						eq(sourceOrder.id, sourcePurchase.purchaseOrderId),
						eq(sourceOrder.companyId, looseleafSourceDocuments.companyId),
						sql`${sourceOrder.branchId} IS NOT DISTINCT FROM ${sourcePurchase.branchId}`
					)
				)
				.where(
					and(
						eq(looseleafSourceDocuments.companyId, workspace.companyId),
						gte(looseleafSourceDocuments.documentDate, startOfDate(input.periodStart)),
						lte(looseleafSourceDocuments.documentDate, endOfDate(input.periodEnd)),
						branch ? eq(looseleafSourceDocuments.branchId, branch.id) : undefined,
						input.terminalId
							? exists(
									this.db
										.select({ id: glJournalEntries.id })
										.from(glJournalEntries)
										.where(
											and(
												eq(glJournalEntries.id, looseleafSourceDocuments.canonicalJournalEntryId),
												eq(glJournalEntries.companyId, looseleafSourceDocuments.companyId),
												sql`${glJournalEntries.branchId} IS NOT DISTINCT FROM ${looseleafSourceDocuments.branchId}`,
												eq(glJournalEntries.terminalId, input.terminalId),
												inArray(glJournalEntries.status, ["Posted", "Reversed"])
											)
										)
								)
							: undefined,
						eq(looseleafSourceDocuments.postingStatus, "posted")
					)
				),
			this.db
				.select()
				.from(adjustmentDocuments)
				.where(
					and(
						eq(adjustmentDocuments.companyId, workspace.companyId),
						gte(adjustmentDocuments.issuedAt, startOfDate(input.periodStart)),
						lte(adjustmentDocuments.issuedAt, endOfDate(input.periodEnd)),
						branch ? eq(adjustmentDocuments.branchId, branch.id) : undefined,
						input.terminalId ? eq(adjustmentDocuments.terminalId, input.terminalId) : undefined
					)
				),
			invoiceIds.length
				? this.db
						.select({ discount: salesDiscounts, invoice: salesInvoices })
						.from(salesDiscounts)
						.innerJoin(salesInvoices, eq(salesDiscounts.salesInvoiceId, salesInvoices.id))
						.where(inArray(salesDiscounts.salesInvoiceId, invoiceIds))
				: Promise.resolve([]),
			this.db
				.select({ payment: salesPayments, invoice: salesInvoices })
				.from(salesPayments)
				.innerJoin(salesInvoices, eq(salesPayments.salesInvoiceId, salesInvoices.id))
				.where(
					and(
						eq(salesInvoices.companyId, workspace.companyId),
						gte(salesPayments.receivedAt, startOfDate(input.periodStart)),
						lte(salesPayments.receivedAt, endOfDate(input.periodEnd)),
						branch ? eq(salesInvoices.branchId, branch.id) : undefined,
						input.terminalId ? eq(salesInvoices.terminalId, input.terminalId) : undefined
					)
				),
			this.db
				.select()
				.from(glJournalEntries)
				.where(
					and(
						eq(glJournalEntries.companyId, workspace.companyId),
						inArray(glJournalEntries.status, ["Posted", "Reversed"]),
						gte(glJournalEntries.entryDate, startOfDate(input.periodStart)),
						lte(glJournalEntries.entryDate, endOfDate(input.periodEnd)),
						branch ? eq(glJournalEntries.branchId, branch.id) : undefined,
						input.terminalId ? eq(glJournalEntries.terminalId, input.terminalId) : undefined
					)
				),
		])
		const adjustmentInvoiceIds = adjustments.map(adjustment => adjustment.originalSalesInvoiceId)
		const adjustmentInvoices = adjustmentInvoiceIds.length
			? await this.db
					.select({
						id: salesInvoices.id,
						invoiceNo: salesInvoices.invoiceNo,
						receiptNo: salesInvoices.receiptNo,
					})
					.from(salesInvoices)
					.where(inArray(salesInvoices.id, adjustmentInvoiceIds))
			: []
		const adjustmentInvoiceById = new Map(adjustmentInvoices.map(invoice => [invoice.id, invoice]))
		const issues: Issue[] = []
		for (const adjustment of adjustments) {
			if (
				!adjustmentInvoiceById.has(adjustment.originalSalesInvoiceId) ||
				!adjustment.originalDocumentNo.trim()
			) {
				issues.push({
					code: "MISSING_ORIGINAL_DOCUMENT",
					recordType: "adjustment_document",
					recordId: String(adjustment.id),
					message: `${adjustment.documentNo} has no persisted original invoice/receipt.`,
				})
			}
		}
		const journalEntryIds = journalEntries.map(entry => entry.id)
		const journalLines = journalEntryIds.length
			? await this.db
					.select()
					.from(glJournalEntryLines)
					.where(inArray(glJournalEntryLines.entryId, journalEntryIds))
					.orderBy(asc(glJournalEntryLines.entryId), asc(glJournalEntryLines.lineNo))
			: []
		const linesByEntry = new Map<number, typeof journalLines>()
		for (const line of journalLines)
			linesByEntry.set(line.entryId, [...(linesByEntry.get(line.entryId) ?? []), line])
		for (const entry of journalEntries) {
			const lines = linesByEntry.get(entry.id) ?? []
			const debit = lines.reduce((sum, line) => sum + Number(line.debitAmount), 0)
			const credit = lines.reduce((sum, line) => sum + Number(line.creditAmount), 0)
			if (lines.length < 2 || Math.abs(debit - credit) > 0.005)
				issues.push({
					code: "UNBALANCED_JOURNAL",
					recordType: "gl_journal_entry",
					recordId: String(entry.id),
					message: `${entry.referenceNo} is unbalanced (debit ${money(debit)}, credit ${money(credit)}).`,
				})
		}
		const rows: JournalRow[] = [
			...includedInvoices.map(invoice => ({
				recordType: "SALE",
				sourceDocumentNo: invoice.invoiceNo ?? invoice.receiptNo,
				originalDocumentNo: "",
				journalReference: invoice.transactionNo,
				transactionAt: businessTimestamp(invoice.transactionDate),
				taxTreatment: Number(invoice.vatableAmount)
					? "vatable"
					: Number(invoice.zeroRatedAmount)
						? "zero_rated"
						: "tax_exempt",
				taxableAmount: money(invoice.vatableAmount),
				vatAmount: money(invoice.outputVatAmount),
				discountAmount: money(invoice.discountAmount),
				debit: "0.00",
				credit: "0.00",
				status: invoice.status,
				description: invoice.notes ?? "Issued sales invoice/receipt",
			})),
			...books.map(book => ({
				recordType: `BOOK_${book.journalKind.toUpperCase()}`,
				sourceDocumentNo: book.invoiceNo ?? book.referenceNo,
				originalDocumentNo: "",
				journalReference: book.referenceNo,
				transactionAt: businessTimestamp(book.documentDate),
				taxTreatment: book.taxTreatment,
				taxableAmount: money(book.grossAmount),
				vatAmount:
					book.taxTreatment === "vatable"
						? money(
								Number(book.grossAmount) - Number(book.grossAmount) / (1 + Number(book.vatRate))
							)
						: "0.00",
				discountAmount: "0.00",
				debit: "0.00",
				credit: "0.00",
				status: book.postingStatus,
				description: book.purchaseOrderNo
					? `${book.description} · PO No.: ${book.purchaseOrderNo}${book.purchaseOrderReferenceNo ? ` · PO Reference: ${book.purchaseOrderReferenceNo}` : ""}`
					: book.description,
			})),
			...adjustments.map(adjustment => {
				const snapshot = adjustment.adjustmentSnapshot as Record<string, unknown>
				return {
					recordType: `ADJUSTMENT_${adjustment.documentType.toUpperCase()}`,
					sourceDocumentNo: adjustment.documentNo,
					originalDocumentNo: adjustment.originalDocumentNo,
					journalReference: String(snapshot.journalReference ?? ""),
					transactionAt: businessTimestamp(adjustment.issuedAt),
					taxTreatment: "vatable",
					taxableAmount: money(snapshot.adjustmentAmount as string | number),
					vatAmount: money(snapshot.vatReversal as string | number),
					discountAmount: money(snapshot.discountReversal as string | number),
					debit: "0.00",
					credit: "0.00",
					status: "posted",
					description: String(snapshot.reason ?? "Adjustment document"),
				}
			}),
			...discounts
				.filter(row => row.discount.approvedById)
				.map(row => ({
					recordType: "DISCOUNT",
					sourceDocumentNo: `DISC-${String(row.discount.id).padStart(6, "0")}`,
					originalDocumentNo: row.invoice.invoiceNo ?? row.invoice.receiptNo,
					journalReference: String(row.discount.canonicalJournalEntryId ?? ""),
					transactionAt: businessTimestamp(row.discount.createdAt),
					taxTreatment: Number(row.discount.vatImpactAmount) ? "tax_exempt" : "vatable",
					taxableAmount: money(row.invoice.vatableAmount),
					vatAmount: money(row.discount.vatImpactAmount),
					discountAmount: money(row.discount.amount),
					debit: "0.00",
					credit: "0.00",
					status: "approved",
					description: `${row.discount.discountType} · ${row.discount.beneficiaryIdNo ?? ""}`,
				})),
			...payments.map(row => ({
				recordType: "PAYMENT",
				sourceDocumentNo: row.payment.referenceNo ?? `PAY-${row.payment.id}`,
				originalDocumentNo: row.invoice.invoiceNo ?? row.invoice.receiptNo,
				journalReference: String(row.payment.canonicalJournalEntryId ?? ""),
				transactionAt: businessTimestamp(row.payment.receivedAt),
				taxTreatment: "",
				taxableAmount: money(row.payment.amount),
				vatAmount: "0.00",
				discountAmount: "0.00",
				debit: "0.00",
				credit: "0.00",
				status: row.payment.status,
				description: `${row.payment.paymentMethod} payment`,
			})),
			...journalEntries.flatMap(entry =>
				(linesByEntry.get(entry.id) ?? []).map(line => ({
					recordType: "GL_LINE",
					sourceDocumentNo: entry.sourceDocumentId ?? entry.referenceNo,
					originalDocumentNo: "",
					journalReference: entry.referenceNo,
					transactionAt: businessTimestamp(entry.entryDate),
					taxTreatment: "",
					taxableAmount: "0.00",
					vatAmount: "0.00",
					discountAmount: "0.00",
					debit: money(line.debitAmount),
					credit: money(line.creditAmount),
					status: entry.status,
					description: `${entry.description}${line.remarks ? ` · ${line.remarks}` : ""}`,
				}))
			),
		].sort(
			(a, b) =>
				a.transactionAt.localeCompare(b.transactionAt) ||
				a.recordType.localeCompare(b.recordType) ||
				a.sourceDocumentNo.localeCompare(b.sourceDocumentNo)
		)
		const { checksum, content } = renderEJournalTxt({
			layoutVersion: LAYOUT_VERSION,
			softwareName: SOFTWARE_NAME,
			softwareVersion: SOFTWARE_VERSION,
			tin: company.tin,
			registeredName: company.legalName,
			periodStart: input.periodStart,
			periodEnd: input.periodEnd,
			branch: String(branch?.id ?? "ALL"),
			terminal: String(input.terminalId ?? "ALL"),
			journalLineCount: journalLines.length,
			rows,
		})
		return {
			rows,
			journalLineCount: journalLines.length,
			issues,
			checksum,
			content,
			filters,
			branchId: branch?.id ?? null,
			fileName: `e-journal-${input.periodStart}-to-${input.periodEnd}-${checksum.slice(0, 12)}.txt`,
		}
	}

	private async workspace(actorId: string): Promise<Workspace> {
		const scoped = getWorkspaceActor(actorId)
		if (scoped?.companyId)
			return {
				companyId: scoped.companyId,
				branchId:
					toAppRole(scoped.role) === "super_administrator" ? null : (scoped.branchId ?? null),
				userName: scoped.name,
			}
		const [actor] = await this.db
			.select({
				companyId: users.companyId,
				branchId: users.branchId,
				userName: users.name,
				role: users.role,
			})
			.from(users)
			.where(eq(users.id, actorId))
			.limit(1)
		if (!actor?.companyId)
			throw new BadRequestException(
				"The authenticated user is not assigned to a company workspace."
			)
		return {
			companyId: actor.companyId,
			branchId: toAppRole(actor.role) === "super_administrator" ? null : (actor.branchId ?? null),
			userName: actor.userName,
		}
	}
	private async company(companyId: string) {
		const [company] = await this.db
			.select()
			.from(companies)
			.where(eq(companies.id, companyId))
			.limit(1)
		if (!company) throw new BadRequestException("Company workspace was not found.")
		return company
	}
	private async resolveBranch(requested: number | undefined, workspace: Workspace) {
		const id = requested ?? workspace.branchId
		if (!id) return null
		const [branch] = await this.db
			.select()
			.from(branches)
			.where(and(eq(branches.id, id), eq(branches.companyId, workspace.companyId)))
			.limit(1)
		if (!branch)
			throw new BadRequestException("The selected branch does not belong to the company workspace.")
		return branch
	}
	private mapManifest(row: typeof eJournalExportManifests.$inferSelect): ManifestOutput {
		return {
			id: row.id,
			companyId: row.companyId,
			branchId: row.branchId,
			terminalId: row.terminalId,
			periodStart: dateOnly(row.periodStart),
			periodEnd: dateOnly(row.periodEnd),
			layoutVersion: LAYOUT_VERSION,
			filters: row.filters,
			sourceCount: row.sourceCount,
			journalLineCount: row.journalLineCount,
			checksum: row.checksum,
			fileName: row.fileName,
			generatedById: row.generatedById,
			generatedAt: row.generatedAt.toISOString(),
		}
	}
}
