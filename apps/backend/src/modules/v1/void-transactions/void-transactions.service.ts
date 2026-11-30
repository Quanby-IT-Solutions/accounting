import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { and, desc, eq, inArray } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	adjustmentDocuments,
	financeChartAccounts,
	glJournalEntries,
	glJournalEntryLines,
	looseleafSourceDocuments,
	salesInvoices,
	salesPayments,
	users,
	voidTransactions,
} from "@repo/db/schema"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { salesInvoiceAuditValues } from "@/common/audit/sales-invoice-audit"
import { getWorkspaceActor } from "@/common/security/workspace-context"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"
import { DocumentArchiveService } from "@/modules/document-archive/document-archive.service"
import { CanonicalPostingService } from "@/modules/v1/accounting-engine/canonical-posting.service"
import { createPostedAdjustmentDocument } from "@/modules/v1/adjustment-documents/adjustment-document.factory"
import { PaymentsService } from "@/modules/v1/payments/payments.service"

import { decideVoidPayments, type VoidPaymentFact } from "./void-cash-sale"
import { voidBranchScope, voidInvoiceMatchesWorkspace } from "./void-workspace"

type VoidOutput = V1Outputs["voidTransactions"]["list"][number]
type VoidListInput = NonNullable<V1Inputs["voidTransactions"]["list"]>
type VoidRequestInput = V1Inputs["voidTransactions"]["request"]
type VoidUpdateInput = V1Inputs["voidTransactions"]["update"]
type VoidApproveInput = V1Inputs["voidTransactions"]["approve"]
type VoidRejectInput = V1Inputs["voidTransactions"]["reject"]
type VoidPostInput = V1Inputs["voidTransactions"]["post"]

type VoidRow = typeof voidTransactions.$inferSelect

type ApprovalStatus = VoidOutput["approvalStatus"]
const REJECTED_PREFIX = "[REJECTED]"

function paymentNotes(value: string | null) {
	if (!value) return null
	try {
		const parsed = JSON.parse(value) as { notes?: unknown }
		return typeof parsed.notes === "string" ? parsed.notes : null
	} catch {
		return null
	}
}

function toNumber(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	return Number.isFinite(parsed) ? parsed : 0
}

function toMoney(value: string | number | null | undefined) {
	return toNumber(value).toFixed(2)
}

function toTimestamp(value: Date | null | undefined) {
	return value ? value.toISOString() : new Date(0).toISOString()
}

function voidNo(id: number) {
	return `VOID-${new Date().getFullYear()}-${String(id).padStart(6, "0")}`
}

function invoiceDocumentNo(invoice: { receiptNo: string; invoiceNo?: string | null }) {
	return invoice.invoiceNo?.trim() || invoice.receiptNo
}

function isRejectedReason(reason: string) {
	return reason.trim().toUpperCase().startsWith(REJECTED_PREFIX)
}

function stripRejectedPrefix(reason: string) {
	if (!isRejectedReason(reason)) return reason
	return reason.replace(/^\[REJECTED\]\s*/i, "").trim()
}

@Injectable()
export class VoidTransactionsService {
	private readonly db = createDBClient()
	constructor(
		private readonly canonicalPosting: CanonicalPostingService,
		private readonly documentArchive: DocumentArchiveService,
		private readonly payments: PaymentsService
	) {}

	async list(input: VoidListInput, actorId: string): Promise<VoidOutput[]> {
		const workspace = await this.resolveUserWorkspace(actorId)
		const invoiceRows = await this.db
			.select({ id: salesInvoices.id })
			.from(salesInvoices)
			.where(
				and(
					eq(salesInvoices.companyId, workspace.companyId),
					workspace.branchId ? eq(salesInvoices.branchId, workspace.branchId) : undefined
				)
			)
		if (invoiceRows.length === 0) return []
		const filters = [
			inArray(
				voidTransactions.salesInvoiceId,
				invoiceRows.map(invoice => invoice.id)
			),
			input.salesInvoiceId ? eq(voidTransactions.salesInvoiceId, input.salesInvoiceId) : undefined,
		].filter(Boolean)

		const rows =
			filters.length > 0
				? await this.db
						.select()
						.from(voidTransactions)
						.where(and(...filters))
						.orderBy(desc(voidTransactions.id))
				: await this.db.select().from(voidTransactions).orderBy(desc(voidTransactions.id))

		const hydrated = await this.hydrate(rows)
		const search = input.search?.trim().toLowerCase()
		return hydrated.filter(row => {
			const statusMatches = input.approvalStatus
				? row.approvalStatus === input.approvalStatus
				: true
			const terminalMatches = input.terminalId ? row.terminalId === input.terminalId : true
			const branchMatches = input.branchId ? row.branchId === input.branchId : true
			if (!statusMatches || !terminalMatches || !branchMatches) return false
			if (!search) return true

			return [row.voidNo, row.originalReceiptNo, row.originalSaleReference, row.voidReason]
				.join(" ")
				.toLowerCase()
				.includes(search)
		})
	}

	async get(id: number, actorId: string): Promise<VoidOutput> {
		const row = await this.getVoidRow(id)
		await this.assertInvoiceWorkspace(row.salesInvoiceId, actorId)
		const [result] = await this.hydrate([row])
		if (!result) throw new NotFoundException(`Void transaction #${id} not found.`)
		return result
	}

	async request(input: VoidRequestInput, actorId: string): Promise<VoidOutput> {
		if (!input.voidReason.trim()) throw new BadRequestException("Void reason is required.")
		const invoice = await this.getInvoice(input.salesInvoiceId)
		await this.assertCompany(invoice.companyId, invoice.branchId, actorId)
		await this.assertInvoiceCanBeVoided(invoice)
		await this.assertNoExistingVoid(invoice)

		const [created] = await this.db
			.insert(voidTransactions)
			.values({
				salesInvoiceId: invoice.id,
				voidNo: `VOID-REQ-${Date.now()}`,
				reason: input.voidReason.trim(),
				requestedById: input.requestedById?.trim() || null,
				approvedById: null,
				voidedAt: new Date(0),
				createdAt: new Date(),
			})
			.returning()

		if (!created) throw new BadRequestException("Failed to create void request.")

		await this.db
			.update(voidTransactions)
			.set({ voidNo: voidNo(created.id) })
			.where(eq(voidTransactions.id, created.id))

		await this.writeAudit({
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			userId: input.requestedById?.trim() || null,
			action: "create",
			entityId: String(created.id),
			activity: `Requested void ${voidNo(created.id)} for ${invoiceDocumentNo(invoice)}`,
			note: input.notes,
		})

		return this.get(created.id, actorId)
	}

	async update(input: VoidUpdateInput, actorId: string): Promise<VoidOutput> {
		const existing = await this.getVoidRow(input.id)
		await this.assertInvoiceWorkspace(existing.salesInvoiceId, actorId)
		if (
			existing.originalJournalEntryId !== null ||
			existing.voidedAt.getTime() > 0 ||
			isRejectedReason(existing.reason)
		) {
			throw new BadRequestException("Only pending void requests can be edited.")
		}

		const [updated] = await this.db
			.update(voidTransactions)
			.set({
				reason: input.voidReason?.trim() || existing.reason,
			})
			.where(eq(voidTransactions.id, input.id))
			.returning()

		if (!updated) throw new NotFoundException(`Void transaction #${input.id} not found.`)
		return this.get(updated.id, actorId)
	}

	async approve(input: VoidApproveInput, actorId: string): Promise<VoidOutput> {
		const existing = await this.getVoidRow(input.id)
		const invoice = await this.assertInvoiceWorkspace(existing.salesInvoiceId, actorId)
		if (existing.voidedAt.getTime() > 0)
			throw new BadRequestException("Void request is already posted.")
		if (existing.originalJournalEntryId !== null)
			throw new BadRequestException("Void request is already approved.")
		if (isRejectedReason(existing.reason))
			throw new BadRequestException("Rejected void request cannot be approved.")
		if (!invoice.canonicalJournalEntryId) {
			throw new BadRequestException("The posted sales invoice has no canonical journal entry.")
		}
		const approverId = actorId

		await this.db
			.update(voidTransactions)
			.set({
				approvedById: approverId,
				originalJournalEntryId: invoice.canonicalJournalEntryId,
			})
			.where(eq(voidTransactions.id, input.id))

		await this.writeAudit({
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			userId: input.approvedById?.trim() || null,
			action: "update",
			entityId: String(input.id),
			activity: `Approved void ${existing.voidNo}`,
			note: input.notes,
		})

		return this.get(input.id, actorId)
	}

	async reject(input: VoidRejectInput, actorId: string): Promise<VoidOutput> {
		const existing = await this.getVoidRow(input.id)
		const invoice = await this.assertInvoiceWorkspace(existing.salesInvoiceId, actorId)
		if (existing.voidedAt.getTime() > 0)
			throw new BadRequestException("Posted void cannot be rejected.")
		if (existing.approvedById)
			throw new BadRequestException("Approved void request cannot be rejected.")

		const rejectionReason =
			input.reason?.trim() || stripRejectedPrefix(existing.reason) || "Rejected by approver"

		await this.db
			.update(voidTransactions)
			.set({
				approvedById: null,
				originalJournalEntryId: null,
				reason: `${REJECTED_PREFIX} ${rejectionReason}`,
			})
			.where(eq(voidTransactions.id, input.id))

		await this.writeAudit({
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			userId: input.rejectedById?.trim() || null,
			action: "update",
			entityId: String(input.id),
			activity: `Rejected void ${existing.voidNo}`,
			note: input.reason,
		})

		return this.get(input.id, actorId)
	}

	async post(input: VoidPostInput, actorId: string): Promise<VoidOutput> {
		let existing = await this.getVoidRow(input.id)
		let invoice = await this.assertInvoiceWorkspace(existing.salesInvoiceId, actorId)
		if (existing.originalJournalEntryId === null) {
			throw new BadRequestException("Approval is required before posting void reversal.")
		}
		if (existing.voidedAt.getTime() > 0)
			throw new BadRequestException("Void transaction already posted.")
		if (isRejectedReason(existing.reason)) {
			throw new BadRequestException("Rejected void requests cannot be posted.")
		}

		await this.assertInvoiceCanBeVoided(invoice)

		const reversalEntryId = await this.db.transaction(async tx => {
			const current = await this.getVoidRow(input.id, tx, true)
			if (current.voidedAt.getTime() > 0) {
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
			const cashReceiptIds = await this.assertInvoiceCanBeVoided(invoice, tx)
			for (const paymentId of cashReceiptIds) {
				await this.payments.reverseWithinTransaction(
					tx,
					{
						id: paymentId,
						reason: `Reversed with void of cash sale ${invoiceDocumentNo(invoice)}`,
					},
					actorId
				)
			}

			const entryId = await this.createVoidReversalEntry(tx, invoice, existing, actorId)

			await tx
				.update(voidTransactions)
				.set({
					reversalJournalEntryId: entryId,
					voidedAt: new Date(),
				})
				.where(eq(voidTransactions.id, input.id))

			await tx
				.update(salesInvoices)
				.set({
					status: "voided",
					balanceDue: "0.00",
					updatedAt: new Date(),
				})
				.where(eq(salesInvoices.id, invoice.id))

			await createPostedAdjustmentDocument(tx, {
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				terminalId: invoice.terminalId,
				sourceModule: "void-transactions",
				sourceRecordId: existing.id,
				documentType: "void",
				originalInvoice: invoice,
				journalEntryId: entryId,
				issuedById: actorId,
				reason: existing.reason,
				adjustmentAmount: invoice.netAmount,
				outputVatAmount: invoice.outputVatAmount,
				resultingBalance: "0.00",
				approvedById: existing.approvedById,
				notes: input.notes,
			})

			await this.documentArchive.captureInvoice(tx, invoice.id, "invoice_voided", actorId)
			return entryId
		})

		await this.writeAudit({
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			terminalId: invoice.terminalId,
			userId: input.postedById?.trim() || actorId,
			action: "void",
			entityId: String(input.id),
			activity: `Posted void ${existing.voidNo} and marked ${invoiceDocumentNo(invoice)} as voided`,
			note: input.notes,
			reference: invoiceDocumentNo(invoice),
			oldValues: salesInvoiceAuditValues(invoice),
			newValues: salesInvoiceAuditValues({ ...invoice, status: "voided" }),
		})

		await this.writeAudit({
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			userId: input.postedById?.trim() || null,
			action: "export",
			entityId: String(input.id),
			activity: `Included void ${existing.voidNo} in BIR/reporting review`,
		})

		if (!reversalEntryId) throw new BadRequestException("Failed to post void reversal entry.")
		return this.get(input.id, actorId)
	}

	private async hydrate(rows: VoidRow[]): Promise<VoidOutput[]> {
		if (rows.length === 0) return []

		const invoiceIds = Array.from(new Set(rows.map(row => row.salesInvoiceId)))
		const invoices = await this.db
			.select({
				id: salesInvoices.id,
				receiptNo: salesInvoices.receiptNo,
				invoiceNo: salesInvoices.invoiceNo,
				transactionDate: salesInvoices.transactionDate,
				transactionNo: salesInvoices.transactionNo,
				terminalId: salesInvoices.terminalId,
				branchId: salesInvoices.branchId,
				customerId: salesInvoices.customerId,
				netAmount: salesInvoices.netAmount,
			})
			.from(salesInvoices)
			.where(inArray(salesInvoices.id, invoiceIds))
		const invoiceMap = new Map(invoices.map(invoice => [invoice.id, invoice]))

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
					eq(adjustmentDocuments.sourceModule, "void-transactions"),
					inArray(
						adjustmentDocuments.sourceRecordId,
						rows.map(row => String(row.id))
					)
				)
			)
		const documentMap = new Map(documents.map(document => [document.sourceRecordId, document]))

		return rows.map(row => {
			const invoice = invoiceMap.get(row.salesInvoiceId)
			if (!invoice)
				throw new NotFoundException(`Invoice ${row.salesInvoiceId} not found for void ${row.id}.`)

			let approvalStatus: ApprovalStatus = "pending"
			if (row.voidedAt.getTime() > 0) approvalStatus = "posted"
			else if (row.originalJournalEntryId !== null) approvalStatus = "approved"
			else if (isRejectedReason(row.reason)) approvalStatus = "rejected"

			return {
				id: row.id,
				voidNo: row.voidNo,
				salesInvoiceId: row.salesInvoiceId,
				originalReceiptNo: invoiceDocumentNo(invoice),
				originalInvoiceDate: toTimestamp(invoice.transactionDate),
				originalSaleReference: invoice.transactionNo,
				terminalId: invoice.terminalId,
				branchId: invoice.branchId,
				voidReason: stripRejectedPrefix(row.reason),
				requestedById: row.requestedById,
				approvedById: row.approvedById,
				approvalStatus,
				reversalJournalEntryId: row.reversalJournalEntryId,
				reversalJournalRef: row.reversalJournalEntryId
					? (reversalMap.get(row.reversalJournalEntryId) ?? null)
					: null,
				adjustmentDocumentId: documentMap.get(String(row.id))?.id ?? null,
				adjustmentDocumentNo: documentMap.get(String(row.id))?.documentNo ?? null,
				originalNetAmount: toMoney(invoice.netAmount),
				notes: approvalStatus === "rejected" ? stripRejectedPrefix(row.reason) : null,
				createdAt: toTimestamp(row.createdAt),
				voidedAt: toTimestamp(row.voidedAt),
			}
		})
	}

	private async createVoidReversalEntry(
		tx: any,
		invoice: typeof salesInvoices.$inferSelect,
		voidRow: VoidRow,
		actorId: string
	) {
		if (!invoice.canonicalJournalEntryId) {
			throw new BadRequestException("The sales invoice has no canonical journal to reverse.")
		}
		const originalLines = await tx
			.select({
				accountCode: financeChartAccounts.accountCode,
				debit: glJournalEntryLines.debitAmount,
				credit: glJournalEntryLines.creditAmount,
				memo: glJournalEntryLines.remarks,
			})
			.from(glJournalEntryLines)
			.innerJoin(financeChartAccounts, eq(financeChartAccounts.id, glJournalEntryLines.accountId))
			.where(eq(glJournalEntryLines.entryId, invoice.canonicalJournalEntryId))
			.orderBy(glJournalEntryLines.lineNo)
		if (originalLines.length === 0) {
			throw new BadRequestException("The original canonical sales journal has no lines to reverse.")
		}

		const documentNo = invoiceDocumentNo(invoice)
		const canonical = await this.canonicalPosting.postWithinTransaction(tx, {
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			terminalId: invoice.terminalId,
			customerId: invoice.customerId,
			entryDate: new Date(),
			sourceModule: "void-transactions",
			sourceDocumentType: "sales_invoice_void",
			sourceDocumentId: String(voidRow.id),
			sourceReference: voidRow.voidNo,
			description: `Void reversal for ${documentNo}`,
			postedById: actorId,
			reversesJournalEntryId: invoice.canonicalJournalEntryId,
			lines: originalLines.map(
				(line: { accountCode: string; debit: string; credit: string; memo: string | null }) => ({
					accountCode: line.accountCode,
					debit: line.credit,
					credit: line.debit,
					memo: `Reverse: ${line.memo ?? documentNo}`,
				})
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
			companyId: originalBook.companyId,
			branchId: originalBook.branchId,
			documentType: "sale",
			journalKind: "sales_book",
			documentDate: new Date(),
			partyTin: originalBook.partyTin,
			partyName: originalBook.partyName,
			partyAddress: originalBook.partyAddress,
			invoiceNo: originalBook.invoiceNo,
			referenceNo: `${originalBook.referenceNo}-VOID`,
			sourceModule: "void-transactions",
			sourceRecordId: String(voidRow.id),
			postingStatus: "posted",
			canonicalJournalEntryId: canonical.journalEntryId,
			reversalOfId: originalBook.id,
			description: `Void reversal of ${originalBook.description}`,
			taxTreatment: originalBook.taxTreatment,
			grossAmount: toMoney(-Math.abs(toNumber(originalBook.grossAmount))),
			vatRate: originalBook.vatRate,
			createdById: actorId,
		})

		return canonical.journalEntryId
	}

	private async assertInvoiceCanBeVoided(
		invoice: typeof salesInvoices.$inferSelect,
		client: any = this.db
	) {
		if (!invoice) throw new NotFoundException("Original transaction is required.")
		if (!["posted", "paid", "partially_paid"].includes(invoice.status)) {
			throw new BadRequestException(
				invoice.status === "voided"
					? "This invoice is already voided."
					: "Only a posted invoice can be voided."
			)
		}
		const rows = await client
			.select({
				id: salesPayments.id,
				amount: salesPayments.amount,
				paymentMethod: salesPayments.paymentMethod,
				referenceNo: salesPayments.referenceNo,
				status: salesPayments.status,
				reversalJournalEntryId: salesPayments.reversalJournalEntryId,
				ewalletProvider: salesPayments.ewalletProvider,
			})
			.from(salesPayments)
			.where(eq(salesPayments.salesInvoiceId, invoice.id))
		const payments: VoidPaymentFact[] = rows.map((row: typeof rows[number]) => ({
			id: row.id,
			amount: row.amount,
			paymentMethod: row.paymentMethod,
			referenceNo: row.referenceNo,
			status: row.status,
			reversalJournalEntryId: row.reversalJournalEntryId,
			notes: paymentNotes(row.ewalletProvider),
		}))
		const decision = decideVoidPayments(invoice, payments)
		if (decision.message) throw new BadRequestException(decision.message)
		return decision.cashReceiptIds
	}

	private async assertNoExistingVoid(invoice: typeof salesInvoices.$inferSelect) {
		const existing = await this.db
			.select({ id: voidTransactions.id, voidedAt: voidTransactions.voidedAt })
			.from(voidTransactions)
			.where(eq(voidTransactions.salesInvoiceId, invoice.id))
			.limit(1)
		if (existing[0]) {
			await this.writeAudit({
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				userId: null,
				action: "update",
				entityId: String(existing[0].id),
				activity: `Failed duplicate void attempt on sales invoice #${invoice.id}`,
			})
			throw new BadRequestException("Duplicate voids for the same transaction are not allowed.")
		}
	}

	private async writeAudit(input: {
		companyId: string | null
		branchId: number | null
		terminalId?: number | null
		userId: string | null
		action: "create" | "update" | "void" | "export"
		entityId: string
		activity: string
		note?: string
		reference?: string | null
		oldValues?: Record<string, unknown> | null
		newValues?: Record<string, unknown> | null
	}) {
		await recordWorkspaceAudit(this.db, {
			companyId: input.companyId,
			branchId: input.branchId,
			terminalId: input.terminalId,
			userId: input.userId,
			action: input.action,
			module: "void-transactions",
			entityName: "void_transaction",
			entityId: input.entityId,
			activity: input.activity,
			reference: input.reference,
			oldValues: input.oldValues,
			newValues: {
				...(input.newValues ?? {}),
				...(input.note ? { note: input.note } : {}),
			},
		})
	}

	private async getInvoice(id: number, client: any = this.db, lock = false) {
		const query = client.select().from(salesInvoices).where(eq(salesInvoices.id, id)).limit(1)
		const [invoice] = await (lock ? query.for("update") : query)
		if (!invoice) throw new NotFoundException(`Sales invoice #${id} not found.`)
		return invoice as typeof salesInvoices.$inferSelect
	}

	private async getVoidRow(id: number, client: any = this.db, lock = false) {
		const query = client.select().from(voidTransactions).where(eq(voidTransactions.id, id)).limit(1)
		const [row] = await (lock ? query.for("update") : query)
		if (!row) throw new NotFoundException(`Void transaction #${id} not found.`)
		return row
	}

	private async resolveUserWorkspace(actorId: string) {
		const scoped = getWorkspaceActor(actorId)
		if (scoped?.companyId)
			return {
				companyId: scoped.companyId,
				branchId: voidBranchScope(scoped.role, scoped.branchId ?? null),
			}
		const [actor] = await this.db
			.select({ companyId: users.companyId, branchId: users.branchId, role: users.role })
			.from(users)
			.where(eq(users.id, actorId))
			.limit(1)
		if (!actor?.companyId) {
			throw new BadRequestException(
				"The authenticated user is not assigned to a company workspace."
			)
		}
		return {
			companyId: actor.companyId,
			branchId: voidBranchScope(actor.role, actor.branchId ?? null),
		}
	}

	private async assertCompany(companyId: string, branchId: number | null, actorId: string) {
		const workspace = await this.resolveUserWorkspace(actorId)
		if (!voidInvoiceMatchesWorkspace(workspace, { companyId, branchId })) {
			throw new NotFoundException(
				"The requested void transaction was not found in this company and branch workspace."
			)
		}
	}

	private async assertInvoiceWorkspace(invoiceId: number, actorId: string) {
		const invoice = await this.getInvoice(invoiceId)
		await this.assertCompany(invoice.companyId, invoice.branchId, actorId)
		return invoice
	}
}
